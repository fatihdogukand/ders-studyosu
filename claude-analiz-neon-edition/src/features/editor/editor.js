import { store } from '../../core/store.js';
import { bus } from '../../core/bus.js';
import { commands } from '../../core/commands.js';
import { uid, keyBetween, compareKeys, generateInitialKeys } from '../../core/ids.js';
import { idle, cancelIdle } from '../../core/schedule.js';
import { hydrateAssetHashInElement, hydrateAssetsInElement } from '../../data/assets.js';
import { ICONS } from '../../ui/icons.js';
import { openConfirm, openMenu, openPrompt } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { enablePointerDrag } from '../../ui/drag.js';
import { editSession } from './session.js';
import { observeMath, resetMathObserver } from './katex-lazy.js';
import { openRichBoxEditor } from './rich-box-modal.js';
import {
  PIN_LABELS,
  buildStudyToolbar,
  extractBlockAllPins,
  matchesStudyFilter,
  openMultiPinPopover,
  renderStudyInspector
} from '../study/study.js';
import {
  copyBlocks,
  getClipboardCount,
  isBlockSelected,
  openSendToNotePopover,
  pasteBlocksAt
} from '../transfer/transfer.js';

const INITIAL_EAGER = 24;
const CHUNK_SIZE = 20;

let placeholderObserver = null;
let idleRenderHandle = null;
let cardDragTeardown = null;

function getNoteColumn() {
  return document.getElementById('noteColumn');
}

function getCardsStack() {
  return document.getElementById('cardsStack');
}

export function stripHtmlSummary(html = '') {
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\$[^$]+\$/g, ' [formül] ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeBoxText(text = '') {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function boxHtmlToEditable(html = '') {
  const withNl = String(html).replace(/<br\s*\/?>/gi, '\n');
  if (/<(img|table|ul|ol|div|blockquote)\b/i.test(withNl)) {
    return withNl;
  }
  const tmp = document.createElement('div');
  tmp.innerHTML = withNl;
  return (tmp.textContent || '').trim();
}

function editableToBoxHtml(val = '') {
  const trimmed = String(val).trim();
  if (!trimmed) return '';
  if (/<(img|table|ul|ol|div|blockquote|strong|em|mark|span)\b/i.test(trimmed)) {
    return trimmed;
  }
  return escapeBoxText(trimmed).replace(/\n/g, '<br>');
}

export function getBlockPremises(block) {
  if (!block) return [];
  if (Array.isArray(block.premises)) {
    return block.premises.filter((p) => p && (p.html || '').trim());
  }
  if (block.premise && String(block.premise).trim()) {
    return String(block.premise)
      .split(/<hr\s*\/?>/i)
      .map((part, i) => ({ id: `legacy_p_${i}`, html: part.trim() }))
      .filter((p) => p.html);
  }
  return [];
}

export function getBlockSideNotes(block) {
  if (!block) return [];
  if (Array.isArray(block.sideNotes)) {
    return block.sideNotes.filter((s) => s && (s.html || '').trim());
  }
  if (block.sideNote && String(block.sideNote).trim()) {
    return String(block.sideNote)
      .split(/<hr\s*\/?>/i)
      .map((part, i) => ({ id: `legacy_s_${i}`, html: part.trim() }))
      .filter((s) => s.html);
  }
  return [];
}

function savePremisesList(blockId, nextList, label = 'Öncül güncellendi') {
  const cleaned = nextList
    .filter((item) => item && (item.html || '').trim())
    .map((item) => ({ id: item.id || uid('prm'), html: item.html.trim() }));
  commands.dispatch({
    type: 'block.update',
    id: blockId,
    patch: {
      premises: cleaned,
      premise: cleaned.map((item) => item.html).join('<hr>')
    },
    label
  });
}

function saveSideNotesList(blockId, nextList, label = 'Yan not güncellendi') {
  const cleaned = nextList
    .filter((item) => item && (item.html || '').trim())
    .map((item) => ({ id: item.id || uid('sn'), html: item.html.trim() }));
  commands.dispatch({
    type: 'block.update',
    id: blockId,
    patch: {
      sideNotes: cleaned,
      sideNote: cleaned.map((item) => item.html).join('<hr>')
    },
    label
  });
}

export function addBlockPremise(blockId) {
  const blk = store.blocks.get(blockId);
  if (!blk) return;
  openRichBoxEditor({
    kind: 'premise',
    blockId,
    initialHtml: '',
    onSave: (html) => {
      if (!html) return;
      const list = [...getBlockPremises(blk), { id: uid('prm'), html }];
      savePremisesList(blockId, list, 'Öncül eklendi');
    }
  });
}

export function editBlockPremise(blockId, itemId) {
  const blk = store.blocks.get(blockId);
  if (!blk) return;
  const list = getBlockPremises(blk);
  const idx = list.findIndex((p) => p.id === itemId);
  if (idx < 0) return;

  openRichBoxEditor({
    kind: 'premise',
    blockId,
    itemId,
    initialHtml: list[idx].html,
    onSave: (html) => {
      const next = [...list];
      next[idx] = { ...next[idx], html };
      savePremisesList(blockId, next, 'Öncül güncellendi');
    },
    onDelete: () => deleteBlockPremise(blockId, itemId)
  });
}

export function deleteBlockPremise(blockId, itemId) {
  const blk = store.blocks.get(blockId);
  if (!blk) return;
  const list = getBlockPremises(blk).filter((p) => p.id !== itemId);
  savePremisesList(blockId, list, 'Öncül silindi');
  showToast('Öncül silindi.', { undoable: true, duration: 2800 });
}

export function addBlockSideNote(blockId) {
  const blk = store.blocks.get(blockId);
  if (!blk) return;
  openRichBoxEditor({
    kind: 'sidenote',
    blockId,
    initialHtml: '',
    onSave: (html) => {
      if (!html) return;
      const list = [...getBlockSideNotes(blk), { id: uid('sn'), html }];
      saveSideNotesList(blockId, list, 'Yan not eklendi');
    }
  });
}

export function editBlockSideNote(blockId, itemId) {
  const blk = store.blocks.get(blockId);
  if (!blk) return;
  const list = getBlockSideNotes(blk);
  const idx = list.findIndex((s) => s.id === itemId);
  if (idx < 0) return;

  openRichBoxEditor({
    kind: 'sidenote',
    blockId,
    itemId,
    initialHtml: list[idx].html,
    onSave: (html) => {
      const next = [...list];
      next[idx] = { ...next[idx], html };
      saveSideNotesList(blockId, next, 'Yan not güncellendi');
    },
    onDelete: () => deleteBlockSideNote(blockId, itemId)
  });
}

export function deleteBlockSideNote(blockId, itemId) {
  const blk = store.blocks.get(blockId);
  if (!blk) return;
  const list = getBlockSideNotes(blk).filter((s) => s.id !== itemId);
  saveSideNotesList(blockId, list, 'Yan not silindi');
  showToast('Yan not silindi.', { undoable: true, duration: 2800 });
}

function isBlockFilteredOut(block) {
  return !matchesStudyFilter(block);
}

function buildBadges(block, note, idx) {
  const wrap = document.createElement('div');
  wrap.className = 'card-badges';

  const indexBadge = document.createElement('span');
  indexBadge.className = 'badge';
  indexBadge.textContent = `#${idx + 1}`;
  wrap.appendChild(indexBadge);

  const allPins = extractBlockAllPins(block);
  for (const p of allPins) {
    const info = PIN_LABELS[p];
    if (!info) continue;
    const b = document.createElement('span');
    b.className = `badge ${info.cls}`;
    b.textContent = info.text;
    wrap.appendChild(b);
  }

  if (note.progressBlockId === block.id) {
    const b = document.createElement('span');
    b.className = 'badge checkpoint';
    b.textContent = '🚩 Kaldığım Yer';
    wrap.appendChild(b);
  }

  if (block.passed) {
    const b = document.createElement('span');
    b.className = 'badge passed';
    b.textContent = '✓ Geçildi';
    wrap.appendChild(b);
  }

  return wrap;
}

function buildIndependentBox(kind, item, blockId) {
  const isPremise = kind === 'premise';
  const box = document.createElement('div');
  box.className = isPremise ? 'premise-box' : 'sidenote-box';
  box.dataset.itemId = item.id;

  const head = document.createElement('div');
  head.className = 'box-head';

  const title = document.createElement('strong');
  title.textContent = isPremise ? '📌 Öncül' : '📝 Yan Not';

  const actions = document.createElement('div');
  actions.className = 'box-actions';

  const dictBtn = document.createElement('button');
  dictBtn.type = 'button';
  dictBtn.className = 'card-tool-btn';
  dictBtn.dataset.action = 'block.dictateBox';
  dictBtn.dataset.kind = kind;
  dictBtn.dataset.blockId = blockId;
  dictBtn.dataset.itemId = item.id;
  dictBtn.dataset.stopPropagation = 'true';
  dictBtn.title = isPremise ? 'Öncüle dikte et' : 'Yan nota dikte et';
  dictBtn.textContent = '🎙️';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'card-tool-btn';
  editBtn.dataset.action = isPremise ? 'block.editPremise' : 'block.editSideNote';
  editBtn.dataset.blockId = blockId;
  editBtn.dataset.itemId = item.id;
  editBtn.dataset.stopPropagation = 'true';
  editBtn.title = isPremise ? 'Öncülü düzenle' : 'Yan notu düzenle';
  editBtn.textContent = '✏️';

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'card-tool-btn';
  delBtn.dataset.action = isPremise ? 'block.deletePremise' : 'block.deleteSideNote';
  delBtn.dataset.blockId = blockId;
  delBtn.dataset.itemId = item.id;
  delBtn.dataset.stopPropagation = 'true';
  delBtn.title = isPremise ? 'Öncülü sil' : 'Yan notu sil';
  delBtn.textContent = '✕';

  actions.append(dictBtn, editBtn, delBtn);
  head.append(title, actions);

  const content = document.createElement('div');
  content.className = 'box-body';
  content.innerHTML = item.html;

  box.append(head, content);
  return box;
}

function populateCardElement(cardEl, block, note, idx) {
  const selected = isBlockSelected(block.id);
  cardEl.className = 'study-card';
  if (block.passed) cardEl.classList.add('is-passed');
  if (note.progressBlockId === block.id) cardEl.classList.add('is-checkpoint');
  if (block.pageBreak) cardEl.classList.add('has-page-break');
  if (isBlockFilteredOut(block)) cardEl.classList.add('is-filtered-out');
  if (selected) cardEl.classList.add('is-selected');

  cardEl.dataset.blockId = block.id;
  cardEl.dataset.order = block.order || '';
  const allPins = extractBlockAllPins(block);
  const primaryPin = allPins[0] || '';
  if (primaryPin) cardEl.dataset.pin = primaryPin;
  else delete cardEl.dataset.pin;

  // Top bar
  const top = document.createElement('div');
  top.className = 'card-top';
  top.appendChild(buildBadges(block, note, idx));

  const toolbar = document.createElement('div');
  toolbar.className = 'card-toolbar';
  toolbar.setAttribute('role', 'toolbar');

  const makeToolBtn = (action, html, title, extraClass = '') => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-tool-btn${extraClass ? ` ${extraClass}` : ''}`;
    btn.dataset.action = action;
    btn.dataset.blockId = block.id;
    btn.dataset.stopPropagation = 'true';
    btn.title = title;
    btn.innerHTML = html;
    return btn;
  };

  const selectBtn = makeToolBtn(
    'transfer.toggleSelect',
    selected ? '☑' : '☐',
    'Çoklu seçim (Shift ile aralık seç)',
    'card-select-btn'
  );
  selectBtn.setAttribute('aria-pressed', String(selected));

  const grip = document.createElement('span');
  grip.className = 'card-tool-btn card-drag-handle';
  grip.title = 'Sürükleyerek taşı';
  grip.innerHTML = ICONS.grip;

  const pinText = allPins.length
    ? allPins.map((p) => (p === 'red' ? '🔴' : p === 'amber' ? '🟡' : '🟣')).join('')
    : '📌';

  toolbar.append(
    selectBtn,
    grip,
    makeToolBtn('block.moveUp', ICONS.up, 'Yukarı taşı (Alt+↑)'),
    makeToolBtn('block.moveDown', ICONS.down, 'Aşağı taşı (Alt+↓)'),
    makeToolBtn('block.cyclePin', pinText, 'Pin döngüsü (🔴 / 🟡 / 🟣)'),
    makeToolBtn('block.setCheckpoint', ICONS.flag, 'Burada kaldım (🚩)'),
    makeToolBtn('block.split', ICONS.split, 'Kartı ikiye böl (✂️)'),
    makeToolBtn('block.menu', ICONS.more, 'Kart seçenekleri')
  );

  top.appendChild(toolbar);

  // Body
  const body = document.createElement('div');
  body.className = 'card-body';
  body.innerHTML = block.html || '<p></p>';

  // Independent Premises (placed above body inside .card-main) & Side Notes (parallel/rail or below)
  const premises = getBlockPremises(block);
  const sideNotes = getBlockSideNotes(block);

  const mainCol = document.createElement('div');
  mainCol.className = 'card-main';
  mainCol.appendChild(top);

  if (premises.length > 0) {
    const premisesWrap = document.createElement('div');
    premisesWrap.className = 'card-premises';
    for (const pr of premises) {
      premisesWrap.appendChild(buildIndependentBox('premise', pr, block.id));
    }
    mainCol.appendChild(premisesWrap);
  }

  mainCol.appendChild(body);

  if (sideNotes.length > 0 && block.sideNotesHidden) {
    const revealBtn = document.createElement('button');
    revealBtn.type = 'button';
    revealBtn.className = 'tb-btn sidenote-collapsed-pill';
    revealBtn.dataset.action = 'block.toggleSideNotesHidden';
    revealBtn.dataset.blockId = block.id;
    revealBtn.dataset.stopPropagation = 'true';
    revealBtn.textContent = `📝 ${sideNotes.length} yan not gizlendi — Göster`;
    mainCol.appendChild(revealBtn);
  }

  // Edit footer
  const footer = document.createElement('div');
  footer.className = 'card-edit-footer';
  const hint = document.createElement('span');
  hint.textContent = 'Tek-kart düzenleme · Ctrl+Shift+Enter: İmleçten böl · Esc: Çık';
  const btnWrap = document.createElement('div');
  btnWrap.style.cssText = 'display:flex; gap:6px;';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'tb-btn';
  cancelBtn.textContent = 'İptal';
  cancelBtn.dataset.action = 'block.cancelEdit';
  cancelBtn.dataset.stopPropagation = 'true';

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'tb-btn is-active';
  saveBtn.textContent = '✓ Kaydet';
  saveBtn.dataset.action = 'block.commitEdit';
  saveBtn.dataset.stopPropagation = 'true';

  btnWrap.append(cancelBtn, saveBtn);
  footer.append(hint, btnWrap);
  mainCol.appendChild(footer);

  if (sideNotes.length > 0 && !block.sideNotesHidden) {
    cardEl.classList.add('has-sidenotes');
    const sideWrap = document.createElement('aside');
    sideWrap.className = 'card-sidenotes';
    sideWrap.setAttribute('aria-label', 'Kart Yan Notları');
    for (const sn of sideNotes) {
      sideWrap.appendChild(buildIndependentBox('sidenote', sn, block.id));
    }
    cardEl.replaceChildren(mainCol, sideWrap);
  } else {
    cardEl.classList.remove('has-sidenotes');
    cardEl.replaceChildren(mainCol);
  }
  void hydrateAssetsInElement(cardEl);
  observeMath(cardEl);
  return cardEl;
}

function hydratePlaceholder(cardEl) {
  if (!cardEl || !cardEl.classList.contains('is-placeholder')) return false;
  const blockId = cardEl.dataset.blockId;
  const note = store.notes.get(store.ui.activeNoteId);
  const block = store.blocks.get(blockId);
  if (!note || !block || block.deletedAt) return false;
  const idx = Number(cardEl.dataset.blockIdx || 0);
  populateCardElement(cardEl, block, note, idx);
  return true;
}

export function hydratePlaceholderById(blockId) {
  const stack = getCardsStack();
  if (!stack || !blockId) return null;
  const el = stack.querySelector(`.study-card[data-block-id="${blockId}"]`);
  if (el && el.classList.contains('is-placeholder')) {
    hydratePlaceholder(el);
  }
  return el;
}

function ensurePlaceholderObserver() {
  if (placeholderObserver || typeof IntersectionObserver === 'undefined') return placeholderObserver;
  placeholderObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        placeholderObserver.unobserve(entry.target);
        hydratePlaceholder(entry.target);
      }
    },
    { rootMargin: '600px 0px' }
  );
  return placeholderObserver;
}

function scheduleRemainingHydration(placeholders) {
  cancelIdle(idleRenderHandle);
  let cursor = 0;

  const step = (deadline) => {
    let count = 0;
    while (cursor < placeholders.length && count < CHUNK_SIZE) {
      if (deadline && typeof deadline.timeRemaining === 'function' && deadline.timeRemaining() < 2 && count > 0) {
        break;
      }
      const el = placeholders[cursor];
      if (el.isConnected && el.classList.contains('is-placeholder')) {
        hydratePlaceholder(el);
      }
      cursor += 1;
      count += 1;
    }
    if (cursor < placeholders.length) {
      idleRenderHandle = idle(step, 300);
    }
  };

  idleRenderHandle = idle(step, 200);
}

function refreshStudyToolbar() {
  const existing = document.getElementById('studyToolbar');
  const note = store.notes.get(store.ui.activeNoteId);
  if (!existing || !note || note.deletedAt) return;
  const blocks = store.getOrderedBlocks(note.id);
  const fresh = buildStudyToolbar(note, blocks, {
    onJumpToBlock: (id) => scrollToBlock(id, { pulse: true })
  });
  existing.replaceWith(fresh);
}

function syncClipboardStripButton() {
  const btn = document.getElementById('pasteClipboardBtn');
  if (!btn) return;
  const count = getClipboardCount();
  btn.hidden = count === 0;
  if (count > 0) {
    btn.textContent = `📋 Kopyalananları Yapıştır (${count})`;
  }
}

export function renderActiveNote() {
  editSession.commit();
  resetMathObserver();
  if (placeholderObserver) placeholderObserver.disconnect();
  cancelIdle(idleRenderHandle);

  const col = getNoteColumn();
  if (!col) return;

  const t0 = performance.now();
  const note = store.notes.get(store.ui.activeNoteId);

  if (!note || note.deletedAt) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = '<h2>Çalışılacak not seçin veya yeni not oluşturun</h2><p>Soldaki kütüphaneden bir not açabilir ya da orijinal Sohbet Okulu verilerinizi salt-okunur içeri aktarabilirsiniz.</p>';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tb-btn is-active';
    btn.dataset.action = 'note.create';
    btn.textContent = '+ Yeni Not Oluştur';
    empty.appendChild(btn);
    col.replaceChildren(empty);
    renderInspector();
    return;
  }

  const blocks = store.getOrderedBlocks(note.id);

  // Header
  const header = document.createElement('header');
  header.className = 'note-header';

  const titleEl = document.createElement('h1');
  titleEl.className = 'note-title';
  titleEl.textContent = note.title || 'Adsız Not';
  titleEl.title = 'Başlığı düzenlemek için tıklayın';
  titleEl.addEventListener('click', () => {
    titleEl.contentEditable = 'true';
    titleEl.focus();
  });
  titleEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      titleEl.blur();
    } else if (e.key === 'Escape') {
      titleEl.textContent = note.title || 'Adsız Not';
      titleEl.contentEditable = 'false';
    }
  });
  titleEl.addEventListener('blur', () => {
    titleEl.contentEditable = 'false';
    const next = titleEl.textContent.trim();
    if (next && next !== note.title) {
      commands.dispatch({ type: 'note.update', id: note.id, patch: { title: next }, label: 'Not başlığı güncellendi' });
    }
  });

  const metaRow = document.createElement('div');
  metaRow.className = 'note-meta-row';
  const countSpan = document.createElement('span');
  countSpan.id = 'noteCardCount';
  countSpan.textContent = `${blocks.length} kart`;
  const ratioSpan = document.createElement('span');
  ratioSpan.id = 'noteProgressBadge';
  ratioSpan.textContent = `Parkur: %${Math.round((note.progressRatio || 0) * 100)}`;
  const perfSpan = document.createElement('span');
  perfSpan.id = 'notePerfBadge';
  perfSpan.className = 'tag-chip';
  metaRow.append(countSpan, ratioSpan, perfSpan);

  if (Array.isArray(note.tags)) {
    for (const t of note.tags) {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';
      chip.textContent = `#${t}`;
      metaRow.appendChild(chip);
    }
  }

  const hintRow = document.createElement('div');
  hintRow.className = 'mode-hint';
  const isLocked = Boolean(store.getSetting('mobileReadLock', false));
  const hintText = document.createElement('span');
  hintText.textContent = isLocked
    ? 'Mobil okuma kilidi açık — düzenlemek için Düzenle moduna geçin.'
    : 'Okuma modu: Tıklanan tek kart düzenlenir · Metin seçince kalem ve noktasal araçlar açılır.';
  const lockBtn = document.createElement('button');
  lockBtn.type = 'button';
  lockBtn.className = 'tb-btn';
  lockBtn.dataset.action = 'editor.toggleReadLock';
  lockBtn.textContent = isLocked ? '🔒 Okuma Kilidi: Açık' : '🔓 Okuma Kilidi: Kapalı';
  hintRow.append(hintText, lockBtn);

  header.append(titleEl, metaRow, hintRow);

  // Study Toolbar
  const studyBar = buildStudyToolbar(note, blocks, {
    onJumpToBlock: (id) => scrollToBlock(id, { pulse: true })
  });

  // Cards stack
  const stack = document.createElement('div');
  stack.className = 'cards-stack';
  stack.id = 'cardsStack';

  const frag = document.createDocumentFragment();
  const placeholders = [];
  const pObs = ensurePlaceholderObserver();

  blocks.forEach((blk, idx) => {
    const cardEl = document.createElement('section');
    if (idx < INITIAL_EAGER) {
      populateCardElement(cardEl, blk, note, idx);
    } else {
      cardEl.className = `study-card is-placeholder${isBlockFilteredOut(blk) ? ' is-filtered-out' : ''}`;
      cardEl.dataset.blockId = blk.id;
      cardEl.dataset.blockIdx = String(idx);
      cardEl.dataset.order = blk.order || '';
      const sk = document.createElement('div');
      sk.className = 'ctx-msg';
      sk.textContent = `Kart #${idx + 1} yükleniyor...`;
      cardEl.appendChild(sk);
      placeholders.push(cardEl);
      if (pObs) pObs.observe(cardEl);
    }
    frag.appendChild(cardEl);
  });

  stack.appendChild(frag);

  // Add card strip
  const addStrip = document.createElement('div');
  addStrip.className = 'add-card-strip';
  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'tb-btn is-active';
  addBtn.dataset.action = 'block.create';
  addBtn.textContent = '+ Yeni Çalışma Kartı Ekle';

  const pasteBtn = document.createElement('button');
  pasteBtn.type = 'button';
  pasteBtn.className = 'tb-btn';
  pasteBtn.id = 'pasteClipboardBtn';
  pasteBtn.dataset.action = 'transfer.pasteEnd';
  const clipCount = getClipboardCount();
  pasteBtn.hidden = clipCount === 0;
  pasteBtn.textContent = `📋 Kopyalananları Yapıştır (${clipCount})`;

  addStrip.append(addBtn, pasteBtn);

  col.replaceChildren(header, studyBar, stack, addStrip);
  bindStackInteractions(stack);

  const elapsed = Math.round((performance.now() - t0) * 10) / 10;
  store.ui.lastPerfMs = elapsed;
  perfSpan.textContent = `Çizim: ${elapsed} ms`;

  if (placeholders.length) {
    scheduleRemainingHydration(placeholders);
  }
  renderInspector();
  if (document.body.classList.contains('a4-mode')) {
    requestAnimationFrame(() => {
      void import('../print/a4-print.js').then((m) => m.refreshA4PageGuides());
    });
  }
}

function bindStackInteractions(stack) {
  if (cardDragTeardown) cardDragTeardown();

  // Preserve caret/selection in card-body when clicking the split button
  stack.addEventListener('mousedown', (e) => {
    if (e.target.closest('[data-action="block.split"]')) {
      e.preventDefault();
    }
  });

  stack.addEventListener('paste', (e) => {
    const bodyEl = e.target instanceof Element ? e.target.closest('.card-body[contenteditable="true"]') : null;
    if (!bodyEl) return;
    const cardEl = bodyEl.closest('.study-card');
    const blockId = cardEl?.dataset?.blockId;
    if (!blockId) return;

    const cd = e.clipboardData;
    if (!cd) return;

    let imageFile = null;
    if (cd.items) {
      for (const item of cd.items) {
        if (item.type?.startsWith('image/')) {
          imageFile = item.getAsFile();
          break;
        }
      }
    }
    const htmlData = cd.getData('text/html');
    const plainData = cd.getData('text/plain');
    if (!imageFile && !htmlData && !plainData) return;

    e.preventDefault();
    const sel = window.getSelection();
    const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
    void import('../transfer/smart-paste.js').then((mod) =>
      mod.applySmartPasteData({ blockId, bodyEl, range, imageFile, htmlData, plainData })
    );
  });

  stack.addEventListener('keydown', (e) => {
    const activeId = editSession.getActiveBlockId();
    if (!activeId) return;
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      void import('./split.js').then((m) => m.splitActiveEditCardAtCaret(activeId));
    }
  });

  stack.addEventListener('dblclick', (e) => {
    if (editSession.getActiveBlockId()) return;
    const target = e.target.closest('.card-body table, .card-body .math-block, .card-body .katex-display');
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();
    void import('../study/reading-tools.js').then((m) => m.openSpotlightInspector(target));
  });

  stack.addEventListener('click', (e) => {
    if (e.target.closest('[data-action], .card-toolbar, .card-edit-footer, .card-drag-handle, .box-actions, .rapid-split-banner, .rapid-split-divider')) return;
    if (e.target instanceof HTMLImageElement && !e.target.closest('.card-body[contenteditable="true"]')) {
      e.stopPropagation();
      void import('../media/lightbox.js').then((mod) => mod.openPhotoLightbox(e.target));
      return;
    }
    const cardEl = e.target.closest('.study-card');
    if (!cardEl || cardEl.classList.contains('is-rapid-split')) return;
    if (cardEl.classList.contains('is-placeholder')) hydratePlaceholder(cardEl);

    const mode = store.getSetting('mode', 'read');
    const readLock = Boolean(store.getSetting('mobileReadLock', false));
    if (readLock && mode !== 'edit') {
      showToast('Okuma kilidi açık. Düzenlemek için üstten Düzenle modunu seçin.', { duration: 2400 });
      return;
    }

    // Do not disrupt an active text selection drag inside a non-editing card
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim() && editSession.getActiveBlockId() !== cardEl.dataset.blockId) {
      return;
    }

    editSession.enter(cardEl.dataset.blockId, cardEl);
  });

  stack.addEventListener('focusout', (e) => {
    const activeId = editSession.getActiveBlockId();
    if (!activeId) return;
    const cardEl = stack.querySelector(`.study-card[data-block-id="${activeId}"]`);
    if (!cardEl) return;
    const nextFocus = e.relatedTarget;
    if (nextFocus && cardEl.contains(nextFocus)) return;
    if (nextFocus && nextFocus.closest?.('#ctxPopover, #selectionPopover, #inNoteSearchBar')) return;
    setTimeout(() => {
      if (editSession.getActiveBlockId() === activeId) {
        const currentActive = document.activeElement;
        if (!currentActive || (!cardEl.contains(currentActive) && !currentActive.closest?.('#selectionPopover'))) {
          editSession.commit();
        }
      }
    }, 60);
  });

  cardDragTeardown = enablePointerDrag(stack, {
    itemSelector: '.study-card',
    handleSelector: '.card-drag-handle',
    getDragLabel: (el) => stripHtmlSummary(el.querySelector('.card-body')?.innerHTML).slice(0, 34) || 'Çalışma Kartı',
    canDrop: (src, tgt, pos) => src !== tgt && (pos === 'before' || pos === 'after'),
    onDrop: (src, tgt, pos) => {
      const sId = src.dataset.blockId;
      const tId = tgt.dataset.blockId;
      const noteId = store.ui.activeNoteId;
      if (!sId || !tId || !noteId || sId === tId) return;

      const siblings = store.getOrderedBlocks(noteId).filter((b) => b.id !== sId);
      const tIdx = siblings.findIndex((b) => b.id === tId);
      if (tIdx < 0) return;

      const insertIdx = pos === 'before' ? tIdx : tIdx + 1;
      const prevOrder = siblings[insertIdx - 1]?.order || '';
      const nextOrder = siblings[insertIdx]?.order || '';
      const order = keyBetween(prevOrder, nextOrder);

      commands.dispatch({
        type: 'block.update',
        id: sId,
        patch: { order },
        label: 'Kart taşındı'
      });
    }
  });
}

function patchSingleBlock({ block }) {
  if (block.noteId !== store.ui.activeNoteId) return;
  const stack = getCardsStack();
  const note = store.notes.get(block.noteId);
  if (!stack || !note) return;

  const cardEl = stack.querySelector(`.study-card[data-block-id="${block.id}"]`);
  if (!cardEl) return;

  const ordered = store.getOrderedBlocks(note.id);
  const idx = ordered.findIndex((b) => b.id === block.id);
  if (idx < 0) return;

  if (editSession.getActiveBlockId() === block.id) {
    const top = cardEl.querySelector('.card-top');
    const existingBadges = top?.querySelector('.card-badges');
    if (existingBadges) existingBadges.replaceWith(buildBadges(block, note, idx));
    cardEl.classList.toggle('is-passed', Boolean(block.passed));
    cardEl.classList.toggle('is-checkpoint', note.progressBlockId === block.id);
    cardEl.classList.toggle('is-filtered-out', isBlockFilteredOut(block));
    cardEl.classList.toggle('is-selected', isBlockSelected(block.id));
  } else {
    populateCardElement(cardEl, block, note, idx);
  }
  refreshStudyToolbar();
  renderInspector();
}

function patchInsertedBlock({ block }) {
  if (block.noteId !== store.ui.activeNoteId) return;
  const stack = getCardsStack();
  const note = store.notes.get(block.noteId);
  if (!stack || !note) return;

  if (stack.querySelector(`.study-card[data-block-id="${block.id}"]`)) {
    patchSingleBlock({ block });
    return;
  }

  const ordered = store.getOrderedBlocks(note.id);
  const idx = ordered.findIndex((b) => b.id === block.id);
  const cardEl = document.createElement('section');
  populateCardElement(cardEl, block, note, Math.max(0, idx));

  const nextBlock = ordered[idx + 1];
  const nextEl = nextBlock ? stack.querySelector(`.study-card[data-block-id="${nextBlock.id}"]`) : null;
  if (nextEl) stack.insertBefore(cardEl, nextEl);
  else stack.appendChild(cardEl);

  ordered.forEach((b, i) => {
    const el = stack.querySelector(`.study-card[data-block-id="${b.id}"]`);
    const badge = el?.querySelector('.card-badges .badge');
    if (badge) badge.textContent = `#${i + 1}`;
  });

  const countEl = document.getElementById('noteCardCount');
  if (countEl) countEl.textContent = `${ordered.length} kart`;
  refreshStudyToolbar();
  renderInspector();
}

function patchDeletedBlock({ block }) {
  if (block.noteId !== store.ui.activeNoteId) return;
  const stack = getCardsStack();
  if (!stack) return;
  if (editSession.getActiveBlockId() === block.id) editSession.discard();
  stack.querySelector(`.study-card[data-block-id="${block.id}"]`)?.remove();
  const ordered = store.getOrderedBlocks(block.noteId);
  ordered.forEach((b, i) => {
    const el = stack.querySelector(`.study-card[data-block-id="${b.id}"]`);
    const badge = el?.querySelector('.card-badges .badge');
    if (badge) badge.textContent = `#${i + 1}`;
  });
  const countEl = document.getElementById('noteCardCount');
  if (countEl) countEl.textContent = `${ordered.length} kart`;
  refreshStudyToolbar();
  renderInspector();
}

function patchReorderedBlock({ block }) {
  if (block.noteId !== store.ui.activeNoteId) return;
  const stack = getCardsStack();
  const note = store.notes.get(block.noteId);
  if (!stack || !note) return;

  const cardEl = stack.querySelector(`.study-card[data-block-id="${block.id}"]`);
  if (!cardEl) return;

  const ordered = store.getOrderedBlocks(note.id);
  const idx = ordered.findIndex((b) => b.id === block.id);
  const nextBlock = ordered[idx + 1];
  const nextEl = nextBlock ? stack.querySelector(`.study-card[data-block-id="${nextBlock.id}"]`) : null;
  if (nextEl) stack.insertBefore(cardEl, nextEl);
  else stack.appendChild(cardEl);

  ordered.forEach((b, i) => {
    const el = stack.querySelector(`.study-card[data-block-id="${b.id}"]`);
    const badge = el?.querySelector('.card-badges .badge');
    if (badge) badge.textContent = `#${i + 1}`;
  });
  refreshStudyToolbar();
  renderInspector();
}

export function renderInspector() {
  const body = document.getElementById('inspectorBody');
  if (!body) return;

  const activeTab = store.getSetting('inspectorTab', 'outline');
  document.querySelectorAll('.rb-tab').forEach((tabBtn) => {
    const isSel = tabBtn.dataset.tab === activeTab;
    tabBtn.classList.toggle('is-active', isSel);
    tabBtn.setAttribute('aria-selected', String(isSel));
  });

  const note = store.notes.get(store.ui.activeNoteId);
  if (!note || note.deletedAt) {
    body.replaceChildren();
    return;
  }

  const blocks = store.getOrderedBlocks(note.id);
  renderStudyInspector(body, note, blocks, { stripHtmlSummary });
}

export function scrollToBlock(blockId, { pulse = false } = {}) {
  const stack = getCardsStack();
  if (!stack || !blockId) return;
  const el = hydratePlaceholderById(blockId);
  if (!el) return;
  if (el.classList.contains('is-filtered-out')) {
    el.classList.remove('is-filtered-out');
  }
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (pulse) {
    el.classList.add('is-pulse');
    setTimeout(() => el.classList.remove('is-pulse'), 1500);
  }
}

export function createBlockAtEnd(html = '<p>Yeni çalışma kartı...</p>') {
  const noteId = store.ui.activeNoteId;
  if (!noteId) return;
  const blocks = store.getOrderedBlocks(noteId);
  const lastOrder = blocks[blocks.length - 1]?.order || '';
  const blockId = uid('blk');

  commands.dispatch({
    type: 'block.create',
    block: {
      id: blockId,
      noteId,
      order: keyBetween(lastOrder, ''),
      kind: 'card',
      html,
      pins: [],
      premise: '',
      premises: [],
      sideNote: '',
      sideNotes: []
    },
    label: 'Kart eklendi'
  });

  requestAnimationFrame(() => {
    const el = getCardsStack()?.querySelector(`.study-card[data-block-id="${blockId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      editSession.enter(blockId, el);
    }
  });
}

export function moveBlockByStep(blockId, delta) {
  const noteId = store.ui.activeNoteId;
  if (!noteId || !blockId) return;
  const ordered = store.getOrderedBlocks(noteId);
  const idx = ordered.findIndex((b) => b.id === blockId);
  if (idx < 0) return;

  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= ordered.length) {
    showToast(delta < 0 ? 'Kart zaten en üstte.' : 'Kart zaten en altta.', { duration: 1800 });
    return;
  }

  const remaining = ordered.filter((b) => b.id !== blockId);
  const prevOrder = remaining[targetIdx - 1]?.order || '';
  const nextOrder = remaining[targetIdx]?.order || '';
  const order = keyBetween(prevOrder, nextOrder);

  commands.dispatch({
    type: 'block.update',
    id: blockId,
    patch: { order },
    label: delta < 0 ? 'Kart yukarı taşındı' : 'Kart aşağı taşındı'
  });
}

export function cycleBlockPin(blockId) {
  const blk = store.blocks.get(blockId);
  if (!blk) return;
  const cur = blk.pins?.[0] || '';
  const cycle = ['', 'red', 'amber', 'purple'];
  const next = cycle[(cycle.indexOf(cur) + 1) % cycle.length];
  commands.dispatch({
    type: 'block.update',
    id: blockId,
    patch: { pins: next ? [next] : [] },
    label: 'Pin güncellendi'
  });
}

export function setCheckpoint(blockId) {
  const noteId = store.ui.activeNoteId;
  if (!noteId) return;
  const note = store.notes.get(noteId);
  const blocks = store.getOrderedBlocks(noteId);
  const idx = blocks.findIndex((b) => b.id === blockId);
  if (!note || idx < 0) return;

  const isSame = note.progressBlockId === blockId;
  const ratio = isSame ? 0 : Math.round(((idx + 1) / Math.max(1, blocks.length)) * 100) / 100;

  commands.dispatch({
    type: 'note.update',
    id: noteId,
    patch: { progressBlockId: isSame ? null : blockId, progressRatio: ratio },
    label: isSame ? 'Parkur işareti kaldırıldı' : 'Parkur konumu işaretlendi'
  });

  syncTrackBadgeAndDom();
}

function syncTrackBadgeAndDom() {
  const noteId = store.ui.activeNoteId;
  const note = store.notes.get(noteId);
  if (!note) return;
  const ratio = Number(note.progressRatio || 0);

  getCardsStack()?.querySelectorAll('.study-card').forEach((el, i) => {
    const id = el.dataset.blockId;
    const blk = store.blocks.get(id);
    if (!blk || el.classList.contains('is-placeholder')) return;
    el.classList.toggle('is-checkpoint', note.progressBlockId === id);
    const top = el.querySelector('.card-top .card-badges');
    if (top) top.replaceWith(buildBadges(blk, note, i));
  });
  const ratioEl = document.getElementById('noteProgressBadge');
  if (ratioEl) ratioEl.textContent = `Parkur: %${Math.round(ratio * 100)}`;
  refreshStudyToolbar();
  renderInspector();
}

export function openBlockMenu(anchorEl, blockId) {
  const blk = store.blocks.get(blockId);
  if (!blk) return;

  const items = [
    {
      label: '✏️ Kartı Düzenle',
      onClick: () => {
        const cardEl = hydratePlaceholderById(blockId);
        if (cardEl) editSession.enter(blockId, cardEl);
      }
    },
    {
      label: '✂️ Kartı İkiye Böl',
      onClick: async () => {
        const { splitBlockAtSelectionOrPrompt } = await import('./split.js');
        splitBlockAtSelectionOrPrompt(blockId, anchorEl);
      }
    },
    {
      label: '⚡ Seri Makas Modu (Tek Tıkla Böl)',
      onClick: async () => {
        const { enterRapidSplitMode } = await import('./split.js');
        enterRapidSplitMode(blockId);
      }
    },
    {
      label: '📌 Pinleri Seç (Çoklu)',
      onClick: () => openMultiPinPopover(anchorEl, blockId)
    },
    {
      label: blk.passed ? '↺ Geçildi İşaretini Kaldır' : '✓ Geçildi Olarak İşaretle',
      onClick: () => {
        commands.dispatch({ type: 'block.update', id: blockId, patch: { passed: !blk.passed }, label: 'Kart durumu güncellendi' });
      }
    },
    {
      label: '➕ 📌 Bağımsız Öncül Ekle (Görsel/Dikte)',
      onClick: () => addBlockPremise(blockId, anchorEl)
    },
    {
      label: '➕ 📝 Bağımsız Yan Not Ekle (Görsel/Dikte)',
      onClick: () => addBlockSideNote(blockId, anchorEl)
    },
    ...(getBlockSideNotes(blk).length > 0
      ? [
          {
            label: blk.sideNotesHidden ? '👁 Yan Notları Göster' : '👁 Yan Notları Gizle',
            onClick: () => {
              commands.dispatch({
                type: 'block.update',
                id: blockId,
                patch: { sideNotesHidden: !blk.sideNotesHidden },
                label: 'Yan not görünürlüğü değişti'
              });
            }
          }
        ]
      : []),
    {
      label: '🎙️ Bu Karta Dikte Et',
      onClick: async () => {
        const { openDictationForTarget } = await import('../media/dictation.js');
        openDictationForTarget({ targetType: 'card', blockId });
      }
    },
    {
      label: '📊 Tablo Ekle / Düzenle',
      onClick: async () => {
        const { openTableEditor } = await import('../print/table-editor.js');
        openTableEditor(blockId);
      }
    },
    {
      label: blk.pageBreak ? '📄 Sayfa Sonunu Kaldır' : '📄 Öncesine Sayfa Sonu Ekle',
      onClick: () => {
        commands.dispatch({ type: 'block.update', id: blockId, patch: { pageBreak: !blk.pageBreak }, label: 'Sayfa sonu güncellendi' });
      }
    },
    {
      label: '📋 Kartı Panoya Kopyala',
      onClick: () => copyBlocks([blockId])
    }
  ];

  const clipCount = getClipboardCount();
  if (clipCount > 0) {
    items.push({
      label: `📋 Kopyalananları Altına Yapıştır (${clipCount})`,
      onClick: () => pasteBlocksAt(blockId)
    });
  }

  items.push(
    {
      label: '📤 Başka Nota Gönder / Taşı',
      onClick: () => openSendToNotePopover(anchorEl, [blockId])
    },
    {
      label: '📋 Kartı Çoğalt',
      onClick: () => {
        const siblings = store.getOrderedBlocks(blk.noteId);
        const idx = siblings.findIndex((b) => b.id === blockId);
        const nextOrder = siblings[idx + 1]?.order || '';
        const newOrder = keyBetween(blk.order, nextOrder);
        commands.dispatch({
          type: 'block.create',
          block: {
            id: uid('blk'),
            noteId: blk.noteId,
            order: newOrder,
            kind: blk.kind,
            html: blk.html,
            pins: [...(blk.pins || [])],
            premise: blk.premise || '',
            premises: getBlockPremises(blk).map((p) => ({ ...p, id: uid('prm') })),
            sideNote: blk.sideNote || '',
            sideNotes: getBlockSideNotes(blk).map((s) => ({ ...s, id: uid('sn') }))
          },
          label: 'Kart çoğaltıldı'
        });
        showToast('Kart çoğaltıldı.', { undoable: true });
      }
    },
    {
      label: '🗑 Kartı Sil',
      danger: true,
      onClick: () => {
        openConfirm(anchorEl, {
          title: 'Kartı Sil',
          message: 'Bu çalışma kartı silinsin mi?',
          confirmText: 'Sil',
          danger: true,
          onConfirm: () => {
            commands.dispatch({ type: 'block.delete', id: blockId, label: 'Kart silindi' });
            showToast('Kart silindi.', { undoable: true });
          }
        });
      }
    }
  );

  openMenu(anchorEl, items);
}

export function applyStudyFilterToDom() {
  const stack = getCardsStack();
  if (!stack) return;
  stack.querySelectorAll('.study-card').forEach((el) => {
    const blk = store.blocks.get(el.dataset.blockId);
    if (blk) el.classList.toggle('is-filtered-out', isBlockFilteredOut(blk));
  });
  refreshStudyToolbar();
  renderInspector();
}

export function runBenchmark200() {
  const folderId = store.ui.activeFolderId || store.getActiveFolders(null)[0]?.id || null;
  const noteId = uid('bench');
  const keys = generateInitialKeys(200);
  const ops = [
    {
      type: 'note.create',
      note: {
        id: noteId,
        folderId,
        title: '⚡ 200 Kart Performans Testi (KaTeX)',
        order: keyBetween(store.getNotesByFolder(folderId).slice(-1)[0]?.order || '', ''),
        pinned: false,
        tags: ['benchmark', '200-kart'],
        isQuickNote: false
      }
    }
  ];

  const pinCycle = [[], ['red'], ['amber'], ['purple']];
  for (let i = 0; i < 200; i += 1) {
    ops.push({
      type: 'block.create',
      block: {
        id: uid('blk'),
        noteId,
        order: keys[i],
        kind: 'card',
        html: `<h3>Soru / Madde #${i + 1}</h3><p>Elektrik akısı ve Gauss bağıntısı: $\\Phi_E = \\oint \\vec{E}\\cdot d\\vec{A} = \\frac{q_{${i + 1}}}{\\varepsilon_0}$.</p>`,
        pins: pinCycle[i % 4],
        premise: i % 10 === 0 ? 'Yalnız kapalı yüzey içindeki net yük akıyı belirler.' : '',
        sideNote: i % 15 === 0 ? '200 kart içinde tembel KaTeX ve aşamalı çizim testi.' : ''
      }
    });
  }

  const benchStart = performance.now();
  commands.batch('200 kart test notu oluşturuldu', ops, { recordHistory: false });
  store.ui.activeNoteId = noteId;
  bus.emit('note:selected', { noteId });
  bus.emit('note:changed', { noteIds: [noteId] });

  const syncRenderMs = Number(store.ui.lastPerfMs || Math.round((performance.now() - benchStart) * 10) / 10);

  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      const paintMs = Math.round((performance.now() - benchStart) * 10) / 10;
      const metrics = {
        noteId,
        cardCount: 200,
        syncRenderMs,
        paintMs,
        timestamp: Date.now()
      };
      if (typeof window !== 'undefined') {
        window.__NE_LAST_BENCH = metrics;
      }
      void commands.flushNow().then((writeMs) => {
        showToast(
          `200 kart açıldı: çizim ${syncRenderMs} ms · ilk kare ${paintMs} ms · IDB ${writeMs} ms`,
          { duration: 5000 }
        );
      });
      resolve(metrics);
    });
  });
}

export function initEditor() {
  renderActiveNote();

  bus.on('note:selected', renderActiveNote);
  bus.on('note:changed', ({ noteIds } = {}) => {
    if (!noteIds || noteIds.includes(store.ui.activeNoteId)) {
      syncTrackBadgeAndDom();
    }
  });
  bus.on('block:updated', patchSingleBlock);
  bus.on('block:created', patchInsertedBlock);
  bus.on('block:deleted', patchDeletedBlock);
  bus.on('block:reordered', patchReorderedBlock);
  bus.on('clipboard:changed', syncClipboardStripButton);
  bus.on('asset:hydrated', ({ hash } = {}) => {
    const col = document.getElementById('noteColumn');
    if (col && hash) void hydrateAssetHashInElement(col, hash);
  });
  bus.on('cloud:reconciled', () => {
    if (!editSession.getActiveBlockId()) {
      renderActiveNote();
    } else {
      renderInspector();
    }
  });
  bus.on('setting:changed', ({ key, value }) => {
    if (key === 'pinFilter' || key === 'highlightFilter') {
      applyStudyFilterToDom();
      if (document.body.classList.contains('a4-mode')) {
        void import('../print/a4-print.js').then((m) => m.refreshA4PageGuides());
      }
    }
    if (key === 'inspectorTab') renderInspector();
    if (key === 'mobileReadLock') renderActiveNote();
    if (key === 'mode') {
      if (value === 'a4') {
        requestAnimationFrame(() => {
          void import('../print/a4-print.js').then((m) => m.refreshA4PageGuides());
        });
      } else {
        document.querySelectorAll('#cardsStack .a4-page-guide').forEach((g) => g.remove());
      }
    }
  });

  void compareKeys;
}
