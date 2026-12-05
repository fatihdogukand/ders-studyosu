import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { uid, generateInitialKeys, keyBetween } from '../../core/ids.js';
import { showToast } from '../../ui/toast.js';
import { isPopoverOpen } from '../../ui/popover.js';
import { selectNote } from '../library/library.js';
import { stripHtmlToText } from '../editor/html-clean.js';
import { escapeHtml, markdownToStudyHtml } from '../transfer/sanitize.js';

export function cleanChatGptText(raw = '') {
  return String(raw || '')
    .replace(/\uE200[\s\S]*?\uE201/g, '')
    .replace(/[\uE200-\uE20F]/g, '')
    .replace(/【\d+†[^】]+】/g, '')
    .replace(/【[^】]*source[^】]*】/gi, '')
    .replace(/\r\n/g, '\n');
}

function extractOpenAiMappingMessages(conv) {
  const mapping = conv && typeof conv.mapping === 'object' ? conv.mapping : null;
  if (!mapping) return [];
  const nodes = [];
  const visited = new Set();

  if (conv.current_node && mapping[conv.current_node]) {
    let curId = conv.current_node;
    while (curId && mapping[curId] && !visited.has(curId)) {
      visited.add(curId);
      nodes.push(mapping[curId]);
      curId = mapping[curId].parent;
    }
    nodes.reverse();
  } else {
    const allIds = Object.keys(mapping);
    const rootId = allIds.find((id) => !mapping[id]?.parent || !mapping[mapping[id].parent]) || allIds[0];
    let curId = rootId;
    while (curId && mapping[curId] && !visited.has(curId)) {
      visited.add(curId);
      const n = mapping[curId];
      nodes.push(n);
      const children = Array.isArray(n.children)
        ? n.children.filter((c) => mapping[c] && !visited.has(c))
        : [];
      curId = children.length ? children[children.length - 1] : null;
    }
  }

  const skipContentTypes = new Set([
    'thoughts',
    'reasoning_recap',
    'tether_browsing_display',
    'tether_quote',
    'system_error',
    'user_editable_context',
    'model_editable_context',
    'sonic_webpage'
  ]);
  const messages = [];

  for (const node of nodes) {
    const msg = node?.message;
    if (!msg || typeof msg !== 'object') continue;
    const role = String(msg.author?.role || '').toLowerCase();
    if (role !== 'user' && role !== 'assistant') continue;
    const meta = msg.metadata || {};
    if (meta.is_visually_hidden_from_conversation || meta.is_user_system_message) continue;
    if (msg.recipient && msg.recipient !== 'all') continue;

    const content = msg.content || {};
    const cType = String(content.content_type || 'text').toLowerCase();
    if (skipContentTypes.has(cType)) continue;

    let rawText = '';
    if (Array.isArray(content.parts)) {
      rawText = content.parts
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object') {
            if (typeof part.text === 'string') return part.text;
            if (part.content_type === 'image_asset_pointer' || part.asset_pointer) {
              return '*(Görsel eki)*';
            }
          }
          return '';
        })
        .filter(Boolean)
        .join('\n\n');
    } else if (cType === 'code' && typeof content.text === 'string') {
      rawText = `\`\`\`\n${content.text.trim()}\n\`\`\``;
    } else if (typeof content.text === 'string') {
      rawText = content.text;
    }

    const cleaned = cleanChatGptText(rawText).trim();
    if (!cleaned) continue;
    messages.push({ role, text: cleaned });
  }
  return messages;
}

function extractSimpleChatMessages(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const m of arr) {
    if (!m || typeof m !== 'object') continue;
    const rawRole = String(m.role || m.author?.role || m.author || m.sender || '').toLowerCase();
    if (!/^(user|human|assistant|chatgpt|gpt|ai|model)$/.test(rawRole)) continue;
    const role = /^(user|human)$/.test(rawRole) ? 'user' : 'assistant';
    let txt = '';
    if (typeof m.content === 'string') txt = m.content;
    else if (typeof m.text === 'string') txt = m.text;
    else if (Array.isArray(m.parts)) {
      txt = m.parts.map((p) => (typeof p === 'string' ? p : p?.text || '')).filter(Boolean).join('\n');
    } else if (Array.isArray(m.content)) {
      txt = m.content.map((c) => (typeof c === 'string' ? c : c?.text || '')).filter(Boolean).join('\n');
    } else if (m.content && typeof m.content === 'object' && Array.isArray(m.content.parts)) {
      txt = m.content.parts.map((p) => (typeof p === 'string' ? p : p?.text || '')).filter(Boolean).join('\n');
    }
    const cleaned = cleanChatGptText(txt).trim();
    if (!cleaned) continue;
    out.push({ role, text: cleaned });
  }
  return out;
}

function buildConversationRecord(title, messages, meta = {}, idx = 0) {
  if (!messages || !messages.length) return null;
  const blocks = messages
    .map((m) => {
      const bodyHtml = markdownToStudyHtml(m.text);
      const html = m.role === 'user' ? `<p><strong>👤 Soru</strong></p>${bodyHtml}` : bodyHtml;
      return {
        html,
        pins: [],
        premises: [],
        sideNotes: [],
        pageBreak: false
      };
    })
    .filter((b) => stripHtmlToText(b.html).trim().length > 0);
  if (!blocks.length) return null;

  const fallbackTitle = (messages[0]?.text || 'ChatGPT Sohbeti').replace(/\s+/g, ' ').slice(0, 60).trim();
  const safeTitle = String(title || fallbackTitle || 'ChatGPT Sohbeti').trim().slice(0, 80);
  const preview = (messages.find((m) => m.role === 'assistant')?.text || messages[0]?.text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
  const rawTs = Number(meta.update_time || meta.create_time || 0);
  const tsMs = rawTs > 0 ? (rawTs < 1e12 ? rawTs * 1000 : rawTs) : 0;

  return {
    id: String(meta.id || meta.conversation_id || `gpt_${idx}_${Date.now()}`),
    title: safeTitle,
    updatedAt: tsMs,
    messageCount: blocks.length,
    preview,
    blocks
  };
}

export function extractChatGptConversationsFromJson(parsed, fallbackFileName = 'ChatGPT Sohbeti') {
  const conversations = [];
  if (!parsed || typeof parsed !== 'object') return conversations;

  if (Array.isArray(parsed)) {
    const hasMapping = parsed.some((it) => it && typeof it === 'object' && it.mapping && typeof it.mapping === 'object');
    if (hasMapping) {
      parsed.forEach((conv, idx) => {
        const msgs = extractOpenAiMappingMessages(conv);
        const rec = buildConversationRecord(conv?.title, msgs, conv || {}, idx);
        if (rec) conversations.push(rec);
      });
    } else if (parsed.some((it) => it && typeof it === 'object' && Array.isArray(it.messages || it.conversation))) {
      parsed.forEach((conv, idx) => {
        const msgs = extractSimpleChatMessages(conv?.messages || conv?.conversation);
        const rec = buildConversationRecord(conv?.title, msgs, conv || {}, idx);
        if (rec) conversations.push(rec);
      });
    } else {
      const msgs = extractSimpleChatMessages(parsed);
      const rec = buildConversationRecord(fallbackFileName.replace(/\.[^.]+$/, ''), msgs, {}, 0);
      if (rec) conversations.push(rec);
    }
  } else if (parsed.mapping && typeof parsed.mapping === 'object') {
    const msgs = extractOpenAiMappingMessages(parsed);
    const rec = buildConversationRecord(parsed.title || fallbackFileName.replace(/\.[^.]+$/, ''), msgs, parsed, 0);
    if (rec) conversations.push(rec);
  } else if (Array.isArray(parsed.messages || parsed.conversation)) {
    const msgs = extractSimpleChatMessages(parsed.messages || parsed.conversation);
    const rec = buildConversationRecord(parsed.title || fallbackFileName.replace(/\.[^.]+$/, ''), msgs, parsed, 0);
    if (rec) conversations.push(rec);
  }

  conversations.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return conversations;
}

export function extractChatGptJsonFromHtml(rawHtml = '') {
  const src = String(rawHtml || '');
  const marker = src.match(/(?:var|let|const|window\.)\s*jsonData\s*=\s*\[/);
  if (!marker) return null;
  const startIdx = src.indexOf('[', marker.index);
  if (startIdx === -1) return null;

  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = startIdx; i < src.length; i += 1) {
    const ch = src[i];
    if (inStr) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(src.slice(startIdx, i + 1));
          return extractChatGptConversationsFromJson(parsed, 'ChatGPT Sohbeti');
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export async function readZipFileGeneric(file) {
  const buf = await file.arrayBuffer();
  try {
    const { MiniJSZip } = await import('../../../../word-export/vendor/zip-esm.js');
    if (MiniJSZip?.loadAsync) {
      return await MiniJSZip.loadAsync(buf);
    }
  } catch {}
  const { loadJSZip } = await import('./lazy-cdn.js');
  const JSZip = await loadJSZip();
  return await JSZip.loadAsync(buf);
}

export function commitChatGptConversations(selectedList, { useArchiveFolder = true } = {}) {
  if (!selectedList || !selectedList.length) return null;
  const ops = [];
  let targetFolderId = store.ui.activeFolderId || store.getActiveFolders(null)[0]?.id || null;

  if (useArchiveFolder) {
    const existing = store
      .getActiveFolders(null)
      .find((f) => /chatgpt\s*arşivi/i.test(f.name || ''));
    if (existing) {
      targetFolderId = existing.id;
    } else {
      const rootFolders = store.getActiveFolders(null);
      const nextOrder = keyBetween(rootFolders[rootFolders.length - 1]?.order || '', '');
      targetFolderId = uid('fld');
      ops.push({
        type: 'folder.create',
        folder: {
          id: targetFolderId,
          name: '💬 ChatGPT Arşivi',
          parentId: null,
          order: nextOrder,
          pinned: false,
          collapsedLocal: false
        }
      });
    }
  }

  const existingNotes = store.getNotesByFolder(targetFolderId);
  let prevNoteOrder = existingNotes[existingNotes.length - 1]?.order || '';
  let lastNoteId = null;

  for (const conv of selectedList) {
    const noteId = uid('note');
    const noteOrder = keyBetween(prevNoteOrder, '');
    prevNoteOrder = noteOrder;
    lastNoteId = noteId;

    ops.push({
      type: 'note.create',
      note: {
        id: noteId,
        folderId: targetFolderId,
        title: conv.title,
        order: noteOrder,
        pinned: false,
        tags: ['chatgpt', 'sohbet'],
        isQuickNote: false
      }
    });

    const blkKeys = generateInitialKeys(Math.max(1, conv.blocks.length));
    conv.blocks.forEach((b, idx) => {
      ops.push({
        type: 'block.create',
        block: {
          id: uid('blk'),
          noteId,
          order: blkKeys[idx],
          kind: 'card',
          html: b.html || '<p></p>',
          pins: [],
          premise: '',
          premises: [],
          sideNote: '',
          sideNotes: [],
          pageBreak: false,
          passed: false
        }
      });
    });
  }

  const label =
    selectedList.length === 1
      ? `ChatGPT sohbeti içe aktarıldı: ${selectedList[0].title}`
      : `${selectedList.length} ChatGPT sohbeti içe aktarıldı`;
  commands.batch(label, ops);

  if (lastNoteId) selectNote(lastNoteId);
  showToast(
    selectedList.length === 1
      ? `"${selectedList[0].title}" (${selectedList[0].messageCount} kart) içe aktarıldı.`
      : `${selectedList.length} ChatGPT sohbeti içe aktarıldı.`,
    { undo: true, duration: 4200 }
  );
  return lastNoteId;
}

let pickerOverlayEl = null;
let pickerKeyHandler = null;

export function closeChatGptImportDialog() {
  if (pickerKeyHandler) {
    document.removeEventListener('keydown', pickerKeyHandler);
    pickerKeyHandler = null;
  }
  if (pickerOverlayEl) {
    pickerOverlayEl.remove();
    pickerOverlayEl = null;
  }
}

export function openChatGptImportDialog(conversations, sourceName = 'ChatGPT') {
  closeChatGptImportDialog();

  if (!conversations || !conversations.length) {
    showToast(`"${sourceName}" içinde aktarılacak ChatGPT sohbeti bulunamadı.`, { duration: 3600 });
    return 0;
  }

  if (conversations.length === 1) {
    commitChatGptConversations(conversations, { useArchiveFolder: false });
    return 1;
  }

  const selectedIds = new Set(conversations.slice(0, Math.min(20, conversations.length)).map((c) => c.id));
  let query = '';

  const overlay = document.createElement('div');
  overlay.className = 'media-overlay bridge-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'ChatGPT Sohbet Seçici');

  const dialog = document.createElement('div');
  dialog.className = 'cloud-dialog';
  dialog.style.maxWidth = '640px';

  const head = document.createElement('div');
  head.className = 'cloud-head';
  const titleEl = document.createElement('strong');
  titleEl.textContent = `💬 ChatGPT Sohbet Seçici (${conversations.length} sohbet)`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closeChatGptImportDialog);
  head.append(titleEl, closeBtn);

  const body = document.createElement('div');
  body.className = 'cloud-body';

  const subMeta = document.createElement('div');
  subMeta.className = 'cloud-item-meta';
  subMeta.textContent = `${sourceName} · Aktarmak istediğiniz sohbetleri seçin`;

  const toolRow = document.createElement('div');
  toolRow.className = 'cloud-actions';
  toolRow.style.alignItems = 'center';

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.placeholder = 'Sohbet başlığı veya içerikte ara...';
  searchInput.style.cssText =
    'flex:1;min-width:180px;padding:7px 10px;border-radius:8px;border:1px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;font-size:13px;';

  const btnSelectAll = document.createElement('button');
  btnSelectAll.type = 'button';
  btnSelectAll.className = 'tb-btn';
  btnSelectAll.textContent = 'Tümünü Seç';

  const btnClearAll = document.createElement('button');
  btnClearAll.type = 'button';
  btnClearAll.className = 'tb-btn';
  btnClearAll.textContent = 'Temizle';

  toolRow.append(searchInput, btnSelectAll, btnClearAll);

  const listWrap = document.createElement('div');
  listWrap.style.cssText =
    'max-height:44vh;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:6px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2, var(--surface));';

  const folderLabel = document.createElement('label');
  folderLabel.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;';
  const folderChk = document.createElement('input');
  folderChk.type = 'checkbox';
  folderChk.checked = true;
  const folderSpan = document.createElement('span');
  folderSpan.innerHTML = 'Seçilen sohbetleri ayrı <strong>💬 ChatGPT Arşivi</strong> klasörüne aktar';
  folderLabel.append(folderChk, folderSpan);

  const footerActions = document.createElement('div');
  footerActions.className = 'cloud-actions';
  footerActions.style.justifyContent = 'flex-end';

  const btnCancel = document.createElement('button');
  btnCancel.type = 'button';
  btnCancel.className = 'tb-btn';
  btnCancel.textContent = 'İptal';
  btnCancel.addEventListener('click', closeChatGptImportDialog);

  const btnConfirm = document.createElement('button');
  btnConfirm.type = 'button';
  btnConfirm.className = 'tb-btn is-active';

  const getFiltered = () => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) => c.title.toLowerCase().includes(q) || (c.preview || '').toLowerCase().includes(q)
    );
  };

  const updateConfirmBtn = () => {
    btnConfirm.textContent = `📥 Seçilenleri Aktar (${selectedIds.size})`;
    btnConfirm.disabled = selectedIds.size === 0;
  };

  const renderList = () => {
    const items = getFiltered();
    updateConfirmBtn();
    listWrap.innerHTML = '';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'cloud-item-meta';
      empty.style.cssText = 'padding:18px;text-align:center;';
      empty.textContent = 'Aramayla eşleşen sohbet bulunamadı.';
      listWrap.appendChild(empty);
      return;
    }

    for (const conv of items) {
      const row = document.createElement('label');
      row.className = 'cloud-user-card';
      row.style.cssText = 'display:flex;flex-direction:row;align-items:flex-start;gap:10px;padding:8px 10px;margin:0;cursor:pointer;';

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = selectedIds.has(conv.id);
      chk.style.marginTop = '3px';
      chk.addEventListener('change', () => {
        if (chk.checked) selectedIds.add(conv.id);
        else selectedIds.delete(conv.id);
        updateConfirmBtn();
      });

      const info = document.createElement('div');
      info.style.cssText = 'flex:1;min-width:0;';
      const dateTxt = conv.updatedAt ? new Date(conv.updatedAt).toLocaleDateString('tr-TR') : '';
      info.innerHTML = `
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline;">
          <strong style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(conv.title)}</strong>
          <span class="cloud-item-meta" style="white-space:nowrap;">${conv.messageCount} kart${dateTxt ? ' · ' + dateTxt : ''}</span>
        </div>
        ${conv.preview ? `<div class="cloud-item-meta" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${escapeHtml(conv.preview)}</div>` : ''}
      `;
      row.append(chk, info);
      listWrap.appendChild(row);
    }
  };

  searchInput.addEventListener('input', () => {
    query = searchInput.value;
    renderList();
  });
  btnSelectAll.addEventListener('click', () => {
    getFiltered().forEach((c) => selectedIds.add(c.id));
    renderList();
  });
  btnClearAll.addEventListener('click', () => {
    getFiltered().forEach((c) => selectedIds.delete(c.id));
    renderList();
  });
  btnConfirm.addEventListener('click', () => {
    const picked = conversations.filter((c) => selectedIds.has(c.id));
    closeChatGptImportDialog();
    commitChatGptConversations(picked, { useArchiveFolder: folderChk.checked });
  });

  footerActions.append(btnCancel, btnConfirm);
  body.append(subMeta, toolRow, listWrap, folderLabel, footerActions);
  dialog.append(head, body);
  overlay.appendChild(dialog);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeChatGptImportDialog();
  });
  pickerKeyHandler = (e) => {
    if (e.key === 'Escape' && !isPopoverOpen()) closeChatGptImportDialog();
  };
  document.addEventListener('keydown', pickerKeyHandler);

  document.body.appendChild(overlay);
  pickerOverlayEl = overlay;
  renderList();
  searchInput.focus();
  return conversations.length;
}
