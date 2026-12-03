import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { uid, keyBetween } from '../../core/ids.js';
import { openCustomPopover } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { editSession } from './session.js';
import { hasMeaningfulContent, serializeCleanCardHtml, stripHtmlToText } from './html-clean.js';

function adjustOffsetOutOfLatexText(text, rawOffset) {
  let inDisplay = false;
  let inInline = false;
  let i = 0;
  const len = text.length;

  while (i < rawOffset && i < len) {
    if (text[i] === '\\' && i + 1 < len) {
      i += 2;
      continue;
    }
    if (text[i] === '$' && text[i + 1] === '$' && !inInline) {
      inDisplay = !inDisplay;
      i += 2;
      continue;
    }
    if (text[i] === '$' && !inDisplay) {
      inInline = !inInline;
      i += 1;
      continue;
    }
    i += 1;
  }

  if (!inDisplay && !inInline) return rawOffset;

  // Move forward until closing $ or $$
  while (i < len) {
    if (text[i] === '\\' && i + 1 < len) {
      i += 2;
      continue;
    }
    if (inDisplay && text[i] === '$' && text[i + 1] === '$') {
      return i + 2;
    }
    if (inInline && text[i] === '$') {
      return i + 1;
    }
    i += 1;
  }
  return len;
}

function getSafeSplitPoint(range, bodyEl) {
  const startNode = range.startContainer;
  const startEl = startNode.nodeType === Node.ELEMENT_NODE ? startNode : startNode.parentElement;

  const katexEl = startEl?.closest?.('.katex-display, .katex');
  if (katexEl && bodyEl.contains(katexEl)) {
    const safe = document.createRange();
    safe.setStartAfter(katexEl);
    safe.collapse(true);
    return safe;
  }

  if (startNode.nodeType === Node.TEXT_NODE) {
    const safeOffset = adjustOffsetOutOfLatexText(startNode.nodeValue || '', range.startOffset);
    const safe = document.createRange();
    safe.setStart(startNode, safeOffset);
    safe.collapse(true);
    return safe;
  }

  const safe = range.cloneRange();
  safe.collapse(true);
  return safe;
}

function splitBodyAtRange(bodyEl, rawRange) {
  const safe = getSafeSplitPoint(rawRange, bodyEl);

  const beforeRange = document.createRange();
  beforeRange.setStart(bodyEl, 0);
  beforeRange.setEnd(safe.startContainer, safe.startOffset);

  const afterRange = document.createRange();
  afterRange.setStart(safe.startContainer, safe.startOffset);
  afterRange.setEnd(bodyEl, bodyEl.childNodes.length);

  const d1 = document.createElement('div');
  d1.appendChild(beforeRange.cloneContents());
  const d2 = document.createElement('div');
  d2.appendChild(afterRange.cloneContents());

  return {
    firstHtml: serializeCleanCardHtml(d1),
    secondHtml: serializeCleanCardHtml(d2)
  };
}

let activeRapidSplitBlockId = null;

export function isRapidSplitActive() {
  return Boolean(activeRapidSplitBlockId);
}

export function exitRapidSplitMode() {
  const prevId = activeRapidSplitBlockId;
  activeRapidSplitBlockId = null;
  if (!prevId) return;
  const cardEl = document.querySelector(`.study-card[data-block-id="${prevId}"]`);
  if (!cardEl) return;
  cardEl.classList.remove('is-rapid-split');
  cardEl.querySelectorAll('.rapid-split-banner, .rapid-split-divider').forEach((n) => n.remove());
}

function getTopMeaningfulNodes(containerEl) {
  if (!containerEl) return [];
  return [...containerEl.childNodes].filter((n) => {
    if (n.nodeType === Node.TEXT_NODE) return Boolean((n.textContent || '').trim());
    if (n.nodeType !== Node.ELEMENT_NODE) return false;
    return !n.classList.contains('rapid-split-divider') && !n.classList.contains('rapid-split-banner');
  });
}

export function enterRapidSplitMode(blockId) {
  if (!blockId) return false;
  const block = store.blocks.get(blockId);
  if (!block || block.deletedAt) return false;

  if (editSession.getActiveBlockId()) {
    editSession.commit();
  }
  exitRapidSplitMode();

  const cardEl = document.querySelector(`.study-card[data-block-id="${blockId}"]`);
  const bodyEl = cardEl?.querySelector('.card-body');
  if (!cardEl || !bodyEl) return false;

  const nodes = getTopMeaningfulNodes(bodyEl);
  if (nodes.length < 2) {
    showToast('Seri bölme için kartta en az 2 paragraf/blok olmalıdır.', { duration: 2600 });
    return false;
  }

  activeRapidSplitBlockId = blockId;
  cardEl.classList.add('is-rapid-split');

  const banner = document.createElement('div');
  banner.className = 'rapid-split-banner';
  const msg = document.createElement('span');
  msg.textContent = '✂️ Seri Bölme Açık — Kesmek istediğiniz çizgiye tıklayın';
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'tb-btn is-active';
  doneBtn.textContent = '✓ Bitir';
  doneBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    exitRapidSplitMode();
  });
  banner.append(msg, doneBtn);
  bodyEl.before(banner);

  for (let i = 0; i < nodes.length - 1; i += 1) {
    const node = nodes[i];
    const divBtn = document.createElement('button');
    divBtn.type = 'button';
    divBtn.className = 'rapid-split-divider';
    divBtn.dataset.splitAfter = String(i);
    divBtn.textContent = '✂️ Buradan Böl';
    divBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const curNodes = getTopMeaningfulNodes(bodyEl);
      const { firstHtml, secondHtml } = splitChildNodesAtIndex(curNodes, i);
      exitRapidSplitMode();
      executeBlockSplit(block, firstHtml, secondHtml, { continueRapidSplit: true });
    });
    node.after(divBtn);
  }

  return true;
}

export function toggleRapidSplitMode(blockId) {
  if (!blockId) return false;
  if (activeRapidSplitBlockId === blockId) {
    exitRapidSplitMode();
    return false;
  }
  return enterRapidSplitMode(blockId);
}

export function executeBlockSplit(block, firstHtml, secondHtml, opts = {}) {
  if (!block || !hasMeaningfulContent(firstHtml) || !hasMeaningfulContent(secondHtml)) {
    return false;
  }

  exitRapidSplitMode();

  // Discard edit session BEFORE dispatching so blur cannot overwrite split cards with old HTML
  if (editSession.getActiveBlockId() === block.id) {
    editSession.discard();
  }

  const siblings = store.getOrderedBlocks(block.noteId);
  const idx = siblings.findIndex((b) => b.id === block.id);
  const nextSibling = idx >= 0 ? siblings[idx + 1] : null;
  const newOrder = keyBetween(block.order, nextSibling?.order || '');
  const newId = uid('blk');

  commands.batch('Kart ikiye bölündü', [
    {
      type: 'block.update',
      id: block.id,
      patch: { html: firstHtml }
    },
    {
      type: 'block.create',
      block: {
        id: newId,
        noteId: block.noteId,
        order: newOrder,
        kind: block.kind || 'card',
        html: secondHtml,
        pins: [],
        premise: '',
        premises: [],
        sideNote: '',
        sideNotes: []
      }
    }
  ]);

  requestAnimationFrame(() => {
    const newEl = document.querySelector(`.study-card[data-block-id="${newId}"]`);
    if (newEl) {
      newEl.classList.add('is-pulse');
      setTimeout(() => newEl.classList.remove('is-pulse'), 1400);

      if (opts.focusNewCard) {
        editSession.enter(newId, newEl);
        const bodyEl = newEl.querySelector('.card-body');
        if (bodyEl) {
          const r = document.createRange();
          r.selectNodeContents(bodyEl);
          r.collapse(true);
          const sel = window.getSelection();
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(r);
          }
        }
      } else if (opts.continueRapidSplit) {
        const bodyEl = newEl.querySelector('.card-body');
        if (getTopMeaningfulNodes(bodyEl).length >= 2) {
          enterRapidSplitMode(newId);
        }
      }
    }
  });

  showToast('Kart ikiye bölündü.', { undoable: true, duration: 4200 });
  return { ok: true, newId };
}

export function splitActiveEditCardAtCaret(blockId) {
  const block = store.blocks.get(blockId);
  if (!block || block.deletedAt) return false;
  const cardEl = document.querySelector(`.study-card[data-block-id="${blockId}"]`);
  const bodyEl = cardEl?.querySelector('.card-body');
  if (!bodyEl) return false;

  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) {
    showToast('Bölmek için imleci kart metninin ortasına getirin.', { duration: 2400 });
    return false;
  }
  const range = sel.getRangeAt(0);
  const startEl =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
  if (!startEl || !bodyEl.contains(startEl)) return false;

  const { firstHtml, secondHtml } = splitBodyAtRange(bodyEl, range);
  if (!hasMeaningfulContent(firstHtml) || !hasMeaningfulContent(secondHtml)) {
    showToast('İmleç kartın en başında veya en sonunda — ortadan bir yer seçin.', { duration: 2400 });
    return false;
  }
  sel.removeAllRanges();
  return executeBlockSplit(block, firstHtml, secondHtml, { focusNewCard: true });
}

function splitChildNodesAtIndex(children, splitAfterIdx) {
  const d1 = document.createElement('div');
  const d2 = document.createElement('div');
  children.forEach((node, idx) => {
    const target = idx <= splitAfterIdx ? d1 : d2;
    target.appendChild(node.cloneNode(true));
  });
  return {
    firstHtml: serializeCleanCardHtml(d1),
    secondHtml: serializeCleanCardHtml(d2)
  };
}

export function splitBlockAtSelectionOrPrompt(blockId, anchorEl = null) {
  const block = store.blocks.get(blockId);
  if (!block || block.deletedAt) return false;

  const cardEl = document.querySelector(`.study-card[data-block-id="${blockId}"]`);
  const bodyEl = cardEl?.querySelector('.card-body');

  // 1. Try current selection/caret if inside this card's body
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && bodyEl) {
    const range = sel.getRangeAt(0);
    const startEl = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
    if (startEl && bodyEl.contains(startEl)) {
      const { firstHtml, secondHtml } = splitBodyAtRange(bodyEl, range);
      if (hasMeaningfulContent(firstHtml) && hasMeaningfulContent(secondHtml)) {
        sel.removeAllRanges();
        return executeBlockSplit(block, firstHtml, secondHtml);
      }
    }
  }

  // 2. Fallback: parse raw block HTML (or live body if editing) to offer paragraph boundary split
  const temp = document.createElement('div');
  temp.innerHTML = bodyEl && editSession.getActiveBlockId() === blockId
    ? serializeCleanCardHtml(bodyEl)
    : (block.html || '<p></p>');

  const topNodes = [...temp.childNodes].filter((n) => {
    if (n.nodeType === Node.TEXT_NODE) return Boolean((n.textContent || '').trim());
    return n.nodeType === Node.ELEMENT_NODE;
  });

  if (topNodes.length < 2) {
    showToast('Kartı bölmek için imleci metnin ortasına getirin veya en az iki paragraf ekleyin.', { duration: 3200 });
    return false;
  }

  const anchor = anchorEl || cardEl?.querySelector('[data-action="block.split"]') || cardEl;
  openCustomPopover(anchor, {
    title: '✂️ Kartı Nereden Böl?',
    width: 310,
    render: (contentEl, close) => {
      const list = document.createElement('div');
      list.className = 'ctx-menu-list';

      const rapidBtn = document.createElement('button');
      rapidBtn.type = 'button';
      rapidBtn.className = 'ctx-menu-btn is-active';
      rapidBtn.textContent = '⚡ Seri Makas Modu (Tek Tıkla Böl)';
      rapidBtn.addEventListener('click', () => {
        close();
        enterRapidSplitMode(blockId);
      });
      list.appendChild(rapidBtn);

      const midIdx = Math.floor((topNodes.length - 1) / 2);
      const midBtn = document.createElement('button');
      midBtn.type = 'button';
      midBtn.className = 'ctx-menu-btn';
      midBtn.textContent = `⚡ Ortadan Böl (${midIdx + 1}. blok sonrası)`;
      midBtn.addEventListener('click', () => {
        close();
        const { firstHtml, secondHtml } = splitChildNodesAtIndex(topNodes, midIdx);
        executeBlockSplit(block, firstHtml, secondHtml);
      });
      list.appendChild(midBtn);

      for (let i = 0; i < topNodes.length - 1; i += 1) {
        const node = topNodes[i];
        const summary = stripHtmlToText(node.textContent || '').slice(0, 38) || `Bölüm ${i + 1}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ctx-menu-btn';
        btn.textContent = `${i + 1}. "${summary}" sonrası böl`;
        btn.addEventListener('click', () => {
          close();
          const { firstHtml, secondHtml } = splitChildNodesAtIndex(topNodes, i);
          executeBlockSplit(block, firstHtml, secondHtml);
        });
        list.appendChild(btn);
      }

      contentEl.replaceChildren(list);
    }
  });
  return true;
}
