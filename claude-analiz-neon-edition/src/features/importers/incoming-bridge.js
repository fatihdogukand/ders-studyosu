import { store } from '../../core/store.js';
import { bus } from '../../core/bus.js';
import { commands } from '../../core/commands.js';
import { generateInitialKeys, keyBetween, uid } from '../../core/ids.js';
import { showToast } from '../../ui/toast.js';
import { isPopoverOpen } from '../../ui/popover.js';
import { selectNote } from '../library/library.js';
import { renderActiveNote, scrollToBlock } from '../editor/editor.js';
import { stripHtmlToText } from '../editor/html-clean.js';
import { compressDataUrlToAsset } from '../media/image-compress.js';
import {
  markdownToStudyHtml,
  sanitizeImportedHtml,
  splitHtmlIntoBlockChunks
} from '../transfer/sanitize.js';

const ALLOWED_ORIGINS = new Set([
  typeof location !== 'undefined' ? location.origin : '',
  'https://fatihdogukand.github.io',
  'https://gemini.google.com',
  'https://notebook.google.com',
  'https://notebooklm.google.com',
  'https://chatgpt.com',
  'https://www.chatgpt.com',
  'https://chat.openai.com',
  'https://claude.ai'
]);

const TURN_SELECTOR =
  '.card, .study-card, .study-block, article, user-query, model-response, [data-message-author-role], .from-user-message-card-content, .to-user-message-card-content';

const processedTransferIds = new Set();

let bridgeInitialized = false;
let expectedTid = '';
let isIncomingUrl = false;
let lastSignature = '';
let lastSignatureAt = 0;
let incomingOverlayEl = null;
let incomingKeyHandler = null;

function stripIncomingQueryParams() {
  if (typeof history === 'undefined' || typeof history.replaceState !== 'function') return;
  try {
    const url = new URL(location.href);
    if (!url.searchParams.has('incoming') && !url.searchParams.has('tid')) return;
    url.searchParams.delete('incoming');
    url.searchParams.delete('tid');
    history.replaceState(null, '', url.toString());
  } catch {}
}

async function convertInlineDataImages(html = '') {
  if (!html || !html.includes('data:image')) return html || '<p></p>';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const imgs = [...doc.querySelectorAll('img[src^="data:image"]')];
  for (const img of imgs) {
    try {
      const res = await compressDataUrlToAsset(img.getAttribute('src'), { targetKb: 55 });
      if (res?.hash) {
        img.setAttribute('data-asset', res.hash);
        img.removeAttribute('src');
      }
    } catch {}
  }
  return doc.body.innerHTML || '<p></p>';
}

async function parseIncomingToBlocks(rawHtml = '', rawText = '') {
  const blocks = [];

  if (rawHtml) {
    const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
    doc.querySelectorAll('script, style').forEach((el) => el.remove());

    const rawEls = [...doc.querySelectorAll(TURN_SELECTOR)];
    const cardEls = rawEls.filter((el) => {
      if (el.parentElement && el.parentElement.closest(TURN_SELECTOR)) return false;
      const roleAttr = (el.getAttribute('data-message-author-role') || '').toLowerCase();
      if (roleAttr === 'system' || roleAttr === 'tool') return false;
      if (
        !roleAttr &&
        el.querySelector('[data-message-author-role="tool"], [data-message-author-role="system"]') &&
        !el.querySelector('[data-message-author-role="user"], [data-message-author-role="assistant"]')
      ) {
        return false;
      }
      return (el.textContent || '').trim().length > 0 || el.querySelector('img, table, .katex, math');
    });

    if (cardEls.length >= 1) {
      for (const el of cardEls) {
        const ownRole = (el.getAttribute('data-message-author-role') || el.getAttribute('data-turn') || '').toLowerCase();
        const nestedRole = !ownRole
          ? (el.querySelector('[data-message-author-role]')?.getAttribute('data-message-author-role') || '').toLowerCase()
          : '';
        const authorAttr = ownRole || nestedRole;
        const sig = `${el.tagName} ${el.className || ''} ${authorAttr}`.toLowerCase();
        const isUser = authorAttr === 'user' || (!authorAttr && /\buser\b|user-query|role-user|from-user/.test(sig));
        const contentEl =
          el.querySelector('.content, .card-body, .card-content, .message-text-content, .markdown') || el;

        let clean = sanitizeImportedHtml(contentEl.innerHTML);
        clean = await convertInlineDataImages(clean);
        if (!stripHtmlToText(clean) && !/<img\b|<table\b/i.test(clean)) continue;

        if (isUser) {
          const startsWithLabel = /^\s*<(?:h[1-6]|p>\s*<strong)\b/i.test(clean) && /(soru|kullanıcı)/i.test(clean.slice(0, 120));
          if (!startsWithLabel) {
            clean = `<p><strong>👤 Soru</strong></p>${clean}`;
          }
        }

        blocks.push({
          html: clean,
          pins: [],
          premises: [],
          sideNotes: [],
          pageBreak: false
        });
      }
      if (blocks.length) return blocks;
    }

    const sanitized = await convertInlineDataImages(sanitizeImportedHtml(rawHtml));
    const chunks = splitHtmlIntoBlockChunks(sanitized, { maxChars: 2400 });
    for (const chunk of chunks) {
      if (stripHtmlToText(chunk) || /<img\b|<table\b/i.test(chunk)) {
        blocks.push({ html: chunk, pins: [], premises: [], sideNotes: [], pageBreak: false });
      }
    }
    if (blocks.length) return blocks;
  }

  if (rawText) {
    const mdHtml = markdownToStudyHtml(rawText);
    const chunks = splitHtmlIntoBlockChunks(mdHtml, { maxChars: 2400 });
    for (const chunk of chunks) {
      if (stripHtmlToText(chunk) || /<img\b|<table\b/i.test(chunk)) {
        blocks.push({ html: chunk, pins: [], premises: [], sideNotes: [], pageBreak: false });
      }
    }
  }

  return blocks;
}

export function insertIncomingBlocks({ title, blocks, target = 'new', sourceUrl = '' }) {
  const validBlocks = (blocks || []).filter(
    (b) => b && (stripHtmlToText(b.html).length > 0 || /<img\b|<table\b/i.test(b.html || ''))
  );
  if (!validBlocks.length) return null;

  const cleanTitle = String(title || 'Sohbet Aktarımı').trim().slice(0, 80) || 'Sohbet Aktarımı';
  const activeNote = store.notes.get(store.ui.activeNoteId);

  if (target === 'active' && activeNote && !activeNote.deletedAt) {
    const existingBlocks = store.getOrderedBlocks(activeNote.id);
    let prevOrder = existingBlocks[existingBlocks.length - 1]?.order || '';
    const createdIds = [];
    const ops = validBlocks.map((b) => {
      const nextOrder = keyBetween(prevOrder, '');
      prevOrder = nextOrder;
      const blkId = uid('blk');
      createdIds.push(blkId);
      return {
        type: 'block.create',
        block: {
          id: blkId,
          noteId: activeNote.id,
          order: nextOrder,
          kind: 'card',
          html: b.html || '<p></p>',
          pins: b.pins || [],
          premise: '',
          premises: b.premises || [],
          sideNote: '',
          sideNotes: b.sideNotes || [],
          pageBreak: Boolean(b.pageBreak),
          passed: false
        }
      };
    });

    commands.batch(`Aktarımdan ${validBlocks.length} kart eklendi`, ops);
    renderActiveNote();
    const firstId = createdIds[0];
    if (firstId) {
      setTimeout(() => scrollToBlock(firstId, { pulse: true }), 80);
    }
    showToast(`${validBlocks.length} kart "${activeNote.title}" notuna eklendi.`, {
      undoable: true,
      duration: 4200
    });
    return activeNote.id;
  }

  const isQuick = target === 'quick';
  const folderId = isQuick ? null : store.ui.activeFolderId || store.getActiveFolders(null)[0]?.id || null;
  const siblings = isQuick ? store.getQuickNotes() : store.getNotesByFolder(folderId);
  const noteOrder = keyBetween(siblings[siblings.length - 1]?.order || '', '');
  const noteId = uid('note');
  const keys = generateInitialKeys(validBlocks.length);

  const ops = [
    {
      type: 'note.create',
      note: {
        id: noteId,
        folderId,
        title: cleanTitle,
        order: noteOrder,
        pinned: false,
        tags: isQuick ? ['aktarim', 'hizli'] : ['aktarim'],
        isQuickNote: isQuick,
        sourceUrl: sourceUrl || ''
      }
    }
  ];

  validBlocks.forEach((b, idx) => {
    ops.push({
      type: 'block.create',
      block: {
        id: uid('blk'),
        noteId,
        order: keys[idx],
        kind: 'card',
        html: b.html || '<p></p>',
        pins: b.pins || [],
        premise: '',
        premises: b.premises || [],
        sideNote: '',
        sideNotes: b.sideNotes || [],
        pageBreak: Boolean(b.pageBreak),
        passed: false
      }
    });
  });

  commands.batch(`Sohbet aktarıldı: ${cleanTitle}`, ops);
  selectNote(noteId);
  bus.emit('note:changed', { noteIds: [noteId] });
  showToast(`"${cleanTitle}" (${validBlocks.length} kart) aktarıldı.`, {
    undoable: true,
    duration: 4200
  });
  return noteId;
}

export function closeIncomingDialog() {
  if (incomingKeyHandler) {
    document.removeEventListener('keydown', incomingKeyHandler);
    incomingKeyHandler = null;
  }
  if (incomingOverlayEl) {
    incomingOverlayEl.remove();
    incomingOverlayEl = null;
  }
}

function formatHost(urlStr) {
  if (!urlStr) return '';
  try {
    return new URL(urlStr).hostname;
  } catch {
    return String(urlStr).slice(0, 48);
  }
}

export function openIncomingDialog({ title, blocks, sourceUrl = '' }) {
  closeIncomingDialog();

  const activeNote = store.notes.get(store.ui.activeNoteId);
  const hasActive = Boolean(activeNote && !activeNote.deletedAt);
  if (!hasActive) {
    insertIncomingBlocks({ title, blocks, target: 'new', sourceUrl });
    return;
  }

  const overlay = document.createElement('div');
  overlay.className = 'media-overlay bridge-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Gelen Sohbet Aktarımı');

  const dialog = document.createElement('div');
  dialog.className = 'cloud-dialog';

  const head = document.createElement('div');
  head.className = 'cloud-head';
  const hTitle = document.createElement('strong');
  hTitle.textContent = '📥 Gelen Sohbet Aktarımı';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closeIncomingDialog);
  head.append(hTitle, closeBtn);

  const body = document.createElement('div');
  body.className = 'cloud-body';

  const infoCard = document.createElement('div');
  infoCard.className = 'cloud-user-card';

  const titleRow = document.createElement('div');
  const titleStrong = document.createElement('strong');
  titleStrong.textContent = title;
  titleRow.appendChild(titleStrong);

  const metaRow = document.createElement('div');
  metaRow.className = 'cloud-status-row';
  const countSpan = document.createElement('span');
  countSpan.textContent = `Kart Sayısı: ${blocks.length}`;
  metaRow.appendChild(countSpan);
  const host = formatHost(sourceUrl);
  if (host) {
    const hostSpan = document.createElement('span');
    hostSpan.textContent = `Kaynak: ${host}`;
    metaRow.appendChild(hostSpan);
  }
  infoCard.append(titleRow, metaRow);

  const firstPreview = stripHtmlToText(blocks[0]?.html || '').slice(0, 160);
  if (firstPreview) {
    const prevEl = document.createElement('div');
    prevEl.className = 'bridge-preview';
    prevEl.textContent = firstPreview.length >= 160 ? `${firstPreview}...` : firstPreview;
    infoCard.appendChild(prevEl);
  }

  const actions = document.createElement('div');
  actions.className = 'cloud-actions';

  const btnActive = document.createElement('button');
  btnActive.type = 'button';
  btnActive.className = 'tb-btn is-active';
  btnActive.textContent = `➕ Aktif Nota Ekle (${(activeNote.title || 'Aktif Not').slice(0, 28)})`;
  btnActive.addEventListener('click', () => {
    closeIncomingDialog();
    insertIncomingBlocks({ title, blocks, target: 'active', sourceUrl });
  });

  const btnNew = document.createElement('button');
  btnNew.type = 'button';
  btnNew.className = 'tb-btn';
  btnNew.textContent = '📄 Yeni Not Olarak Kaydet';
  btnNew.addEventListener('click', () => {
    closeIncomingDialog();
    insertIncomingBlocks({ title, blocks, target: 'new', sourceUrl });
  });

  const btnQuick = document.createElement('button');
  btnQuick.type = 'button';
  btnQuick.className = 'tb-btn';
  btnQuick.textContent = '⚡ Hızlı Not Havuzu';
  btnQuick.addEventListener('click', () => {
    closeIncomingDialog();
    insertIncomingBlocks({ title, blocks, target: 'quick', sourceUrl });
  });

  const btnCancel = document.createElement('button');
  btnCancel.type = 'button';
  btnCancel.className = 'tb-btn';
  btnCancel.textContent = 'İptal';
  btnCancel.addEventListener('click', closeIncomingDialog);

  actions.append(btnActive, btnNew, btnQuick, btnCancel);
  body.append(infoCard, actions);
  dialog.append(head, body);
  overlay.appendChild(dialog);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeIncomingDialog();
  });

  incomingKeyHandler = (e) => {
    if (e.key === 'Escape' && !isPopoverOpen()) {
      closeIncomingDialog();
    }
  };
  document.addEventListener('keydown', incomingKeyHandler);

  document.body.appendChild(overlay);
  incomingOverlayEl = overlay;
  btnNew.focus();
}

export async function handleIncomingMessageEvent(event) {
  if (!event) return false;
  const hasOpener = Boolean(window.opener);
  const isSelf = event.origin === location.origin;
  const isTrustedOrigin = ALLOWED_ORIGINS.has(event.origin) || (hasOpener && event.source === window.opener);
  if (!isTrustedOrigin) return false;
  if (isIncomingUrl && hasOpener && event.source !== window.opener && !isSelf) return false;

  const msg = event.data;
  if (!msg || typeof msg !== 'object' || msg.type !== 'IMPORT_NOTE') return false;
  if (expectedTid && msg.transferId && msg.transferId !== expectedTid) return false;

  if (msg.transferId) {
    if (processedTransferIds.has(msg.transferId)) return false;
    processedTransferIds.add(msg.transferId);
  }

  const rawHtml = typeof msg.html === 'string' ? msg.html.trim() : '';
  const rawText = typeof msg.text === 'string' ? msg.text.trim() : '';
  if (!rawHtml && !rawText) return false;

  const title = String(msg.title || 'Sohbet Aktarımı').slice(0, 80);
  const sig = `${title}::${rawHtml.length}::${rawText.length}::${(rawHtml || rawText).slice(0, 120)}`;
  const now = Date.now();
  if (sig === lastSignature && now - lastSignatureAt < 5000) return false;
  lastSignature = sig;
  lastSignatureAt = now;

  stripIncomingQueryParams();

  const blocks = await parseIncomingToBlocks(rawHtml, rawText);
  if (!blocks.length) return false;

  const explicitTarget =
    msg.target === 'active' || msg.target === 'new' || msg.target === 'quick' ? msg.target : null;
  if (explicitTarget) {
    insertIncomingBlocks({
      title,
      blocks,
      target: explicitTarget,
      sourceUrl: msg.sourceUrl || event.origin
    });
    return true;
  }

  openIncomingDialog({
    title,
    blocks,
    sourceUrl: msg.sourceUrl || event.origin
  });
  return true;
}

export function initIncomingBridge() {
  if (bridgeInitialized) return;
  bridgeInitialized = true;

  const params = new URLSearchParams(location.search);
  isIncomingUrl = params.get('incoming') === '1';
  expectedTid = params.get('tid') || '';

  window.addEventListener('message', (event) => {
    void handleIncomingMessageEvent(event);
  });

  if (isIncomingUrl && window.opener) {
    if (expectedTid) {
      window.opener.postMessage({ type: 'STUDIO_READY', tid: expectedTid }, '*');
    } else {
      window.opener.postMessage({ type: 'STUDIO_READY' }, '*');
    }
  }
}

export function simulateBridgeTransfer() {
  initIncomingBridge();
  const tid = `sim_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const sampleHtml = [
    '<div class="card user"><p>Termodinamiğin birinci yasası kapalı bir sistem için nasıl ifade edilir?</p></div>',
    '<div class="card ai"><p>Kapalı bir sistemde iç enerji değişimi $\\Delta U = Q - W$ bağıntısıyla verilir. Adyabatik süreçte $Q = 0$ olduğundan $\\Delta U = -W$ olur.</p></div>'
  ].join('');
  window.postMessage(
    {
      type: 'IMPORT_NOTE',
      transferId: tid,
      sourceUrl: 'https://chatgpt.com/c/demo-bridge-test',
      title: 'Termodinamik 1. Yasa (Köprü Testi)',
      html: sampleHtml,
      text: 'Termodinamiğin birinci yasası: Delta U = Q - W'
    },
    location.origin
  );
  return tid;
}
