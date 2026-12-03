import { store } from '../../core/store.js';
import { bus } from '../../core/bus.js';
import { commands } from '../../core/commands.js';
import { uid, keyBetween } from '../../core/ids.js';
import { openConfirm, openCustomPopover } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { PIN_DEFS } from '../study/study.js';
import { foldTurkish, stripHtmlToText } from '../editor/html-clean.js';

const CLIPBOARD_KEY = 'ne_card_clipboard_v1';
let memoryClipboard = [];
let lastSelectedAnchorId = null;

function loadClipboard() {
  if (memoryClipboard.length) return memoryClipboard;
  try {
    const raw = sessionStorage.getItem(CLIPBOARD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) memoryClipboard = parsed;
    }
  } catch {}
  return memoryClipboard;
}

function saveClipboard(items) {
  memoryClipboard = items;
  try {
    sessionStorage.setItem(CLIPBOARD_KEY, JSON.stringify(items));
  } catch {}
  bus.emit('clipboard:changed', { count: items.length });
}

export function getClipboardCount() {
  return loadClipboard().length;
}

export function isBlockSelected(blockId) {
  return store.ui.selectedBlockIds.has(blockId);
}

export function syncSelectionDom() {
  const selected = store.ui.selectedBlockIds;
  document.querySelectorAll('.study-card[data-block-id]').forEach((cardEl) => {
    const id = cardEl.dataset.blockId;
    const isSel = selected.has(id);
    cardEl.classList.toggle('is-selected', isSel);
    const btn = cardEl.querySelector('.card-select-btn');
    if (btn) {
      btn.textContent = isSel ? '☑' : '☐';
      btn.setAttribute('aria-pressed', String(isSel));
    }
  });

  const bar = document.getElementById('bulkActionBar');
  const countEl = document.getElementById('bulkSelectedCount');
  if (bar) {
    bar.classList.toggle('is-open', selected.size > 0);
  }
  if (countEl) {
    countEl.textContent = `${selected.size} kart seçili`;
  }
}

export function clearBlockSelection() {
  if (!store.ui.selectedBlockIds.size && !lastSelectedAnchorId) return;
  store.ui.selectedBlockIds.clear();
  lastSelectedAnchorId = null;
  syncSelectionDom();
}

export function toggleBlockSelection(blockId, shiftKey = false) {
  if (!blockId) return;
  const noteId = store.ui.activeNoteId;
  if (!noteId) return;

  if (shiftKey && lastSelectedAnchorId && lastSelectedAnchorId !== blockId) {
    const ordered = store.getOrderedBlocks(noteId);
    const aIdx = ordered.findIndex((b) => b.id === lastSelectedAnchorId);
    const bIdx = ordered.findIndex((b) => b.id === blockId);
    if (aIdx >= 0 && bIdx >= 0) {
      const [lo, hi] = aIdx < bIdx ? [aIdx, bIdx] : [bIdx, aIdx];
      for (let i = lo; i <= hi; i += 1) {
        store.ui.selectedBlockIds.add(ordered[i].id);
      }
      lastSelectedAnchorId = blockId;
      syncSelectionDom();
      return;
    }
  }

  if (store.ui.selectedBlockIds.has(blockId)) {
    store.ui.selectedBlockIds.delete(blockId);
  } else {
    store.ui.selectedBlockIds.add(blockId);
    lastSelectedAnchorId = blockId;
  }
  syncSelectionDom();
}

export function selectAllActiveBlocks() {
  const noteId = store.ui.activeNoteId;
  if (!noteId) return;
  const ordered = store.getOrderedBlocks(noteId);
  for (const b of ordered) {
    store.ui.selectedBlockIds.add(b.id);
  }
  lastSelectedAnchorId = ordered[ordered.length - 1]?.id || null;
  syncSelectionDom();
}

function serializeBlockForClipboard(blk) {
  return {
    kind: blk.kind || 'card',
    html: blk.html || '<p></p>',
    pins: Array.isArray(blk.pins) ? [...blk.pins] : [],
    premise: blk.premise || '',
    premises: Array.isArray(blk.premises) ? blk.premises.map((p) => ({ ...p })) : undefined,
    sideNote: blk.sideNote || '',
    sideNotes: Array.isArray(blk.sideNotes) ? blk.sideNotes.map((s) => ({ ...s })) : undefined,
    pageBreak: Boolean(blk.pageBreak)
  };
}

function getOrderedSelectionIds(explicitIds) {
  const noteId = store.ui.activeNoteId;
  const set = new Set(explicitIds && explicitIds.length ? explicitIds : [...store.ui.selectedBlockIds]);
  if (!set.size) return [];
  if (!noteId) return [...set];
  const ordered = store.getOrderedBlocks(noteId)
    .filter((b) => set.has(b.id))
    .map((b) => b.id);
  return ordered.length ? ordered : [...set];
}

export function copyBlocks(blockIds = null) {
  const ids = getOrderedSelectionIds(blockIds);
  if (!ids.length) {
    showToast('Kopyalanacak kart seçilmedi.', { duration: 2200 });
    return 0;
  }
  const items = [];
  for (const id of ids) {
    const blk = store.blocks.get(id);
    if (blk && !blk.deletedAt) items.push(serializeBlockForClipboard(blk));
  }
  if (!items.length) return 0;

  saveClipboard(items);
  showToast(`${items.length} kart panoya kopyalandı.`, { duration: 2400 });
  return items.length;
}

export function pasteBlocksAt(afterBlockId = null) {
  const noteId = store.ui.activeNoteId;
  if (!noteId) return 0;
  const items = loadClipboard();
  if (!items.length) {
    showToast('Kart panosu boş.', { duration: 2000 });
    return 0;
  }

  const ordered = store.getOrderedBlocks(noteId);
  let prevOrder = '';
  let nextOrder = '';

  if (afterBlockId) {
    const idx = ordered.findIndex((b) => b.id === afterBlockId);
    if (idx >= 0) {
      prevOrder = ordered[idx].order || '';
      nextOrder = ordered[idx + 1]?.order || '';
    } else {
      prevOrder = ordered[ordered.length - 1]?.order || '';
    }
  } else {
    prevOrder = ordered[ordered.length - 1]?.order || '';
  }

  const ops = [];
  let cursorOrder = prevOrder;
  const createdIds = [];
  for (const item of items) {
    const newOrder = keyBetween(cursorOrder, nextOrder);
    cursorOrder = newOrder;
    const id = uid('blk');
    createdIds.push(id);
    ops.push({
      type: 'block.create',
      block: {
        id,
        noteId,
        order: newOrder,
        kind: item.kind || 'card',
        html: item.html || '<p></p>',
        pins: Array.isArray(item.pins) ? [...item.pins] : [],
        premise: item.premise || '',
        premises: Array.isArray(item.premises) ? item.premises.map((p) => ({ ...p, id: uid('prm') })) : undefined,
        sideNote: item.sideNote || '',
        sideNotes: Array.isArray(item.sideNotes) ? item.sideNotes.map((s) => ({ ...s, id: uid('sn') })) : undefined,
        pageBreak: Boolean(item.pageBreak)
      }
    });
  }

  commands.batch(`${items.length} kart yapıştırıldı`, ops);
  requestAnimationFrame(() => {
    const firstEl = document.querySelector(`.study-card[data-block-id="${createdIds[0]}"]`);
    if (firstEl) {
      firstEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      firstEl.classList.add('is-pulse');
      setTimeout(() => firstEl.classList.remove('is-pulse'), 1400);
    }
  });
  showToast(`${items.length} kart yapıştırıldı.`, { undoable: true, duration: 3500 });
  return items.length;
}

export function openSendToNotePopover(anchorEl, blockIds = null) {
  const ids = getOrderedSelectionIds(blockIds);
  if (!ids.length) {
    showToast('Gönderilecek kart seçilmedi.', { duration: 2200 });
    return;
  }

  const sourceBlocks = ids.map((id) => store.blocks.get(id)).filter((b) => b && !b.deletedAt);
  if (!sourceBlocks.length) return;

  let mode = 'copy'; // 'copy' | 'move'
  let filterText = '';

  const transferToTargetNote = (targetNoteId, close) => {
    const targetNote = store.notes.get(targetNoteId);
    if (!targetNote || targetNote.deletedAt) return;
    const existing = store.getOrderedBlocks(targetNoteId);
    let prevOrder = existing[existing.length - 1]?.order || '';

    const ops = [];
    for (const blk of sourceBlocks) {
      const nextOrder = keyBetween(prevOrder, '');
      prevOrder = nextOrder;
      ops.push({
        type: 'block.create',
        block: {
          id: uid('blk'),
          noteId: targetNoteId,
          order: nextOrder,
          kind: blk.kind || 'card',
          html: blk.html || '<p></p>',
          pins: Array.isArray(blk.pins) ? [...blk.pins] : [],
          premise: blk.premise || '',
          premises: Array.isArray(blk.premises) ? blk.premises.map((p) => ({ ...p, id: uid('prm') })) : undefined,
          sideNote: blk.sideNote || '',
          sideNotes: Array.isArray(blk.sideNotes) ? blk.sideNotes.map((s) => ({ ...s, id: uid('sn') })) : undefined,
          pageBreak: Boolean(blk.pageBreak)
        }
      });
    }

    if (mode === 'move') {
      for (const blk of sourceBlocks) {
        ops.push({ type: 'block.delete', id: blk.id });
      }
    }

    const actionWord = mode === 'move' ? 'taşındı' : 'gönderildi';
    commands.batch(`${sourceBlocks.length} kart ${actionWord}`, ops);
    clearBlockSelection();
    close();
    showToast(`${sourceBlocks.length} kart "${targetNote.title}" notuna ${actionWord}.`, {
      undoable: true,
      duration: 4200
    });
  };

  const transferToNewNote = (isQuickNote, close) => {
    const newNoteId = uid('note');
    const folderId = isQuickNote ? null : (store.ui.activeFolderId || store.getActiveFolders(null)[0]?.id || null);
    const siblings = isQuickNote ? store.getQuickNotes() : store.getNotesByFolder(folderId);
    const noteOrder = keyBetween(siblings[siblings.length - 1]?.order || '', '');
    const firstSummary = stripHtmlToText(sourceBlocks[0]?.html || '').slice(0, 28);
    const title = isQuickNote
      ? (firstSummary ? `Hızlı: ${firstSummary}` : 'Hızlı Not')
      : (firstSummary ? `Yeni: ${firstSummary}` : 'Aktarılan Kartlar');

    const ops = [
      {
        type: 'note.create',
        note: {
          id: newNoteId,
          folderId,
          title,
          order: noteOrder,
          pinned: false,
          tags: [],
          isQuickNote
        }
      }
    ];

    let prevOrder = '';
    for (const blk of sourceBlocks) {
      const nextOrder = keyBetween(prevOrder, '');
      prevOrder = nextOrder;
      ops.push({
        type: 'block.create',
        block: {
          id: uid('blk'),
          noteId: newNoteId,
          order: nextOrder,
          kind: blk.kind || 'card',
          html: blk.html || '<p></p>',
          pins: Array.isArray(blk.pins) ? [...blk.pins] : [],
          premise: blk.premise || '',
          premises: Array.isArray(blk.premises) ? blk.premises.map((p) => ({ ...p, id: uid('prm') })) : undefined,
          sideNote: blk.sideNote || '',
          sideNotes: Array.isArray(blk.sideNotes) ? blk.sideNotes.map((s) => ({ ...s, id: uid('sn') })) : undefined,
          pageBreak: Boolean(blk.pageBreak)
        }
      });
    }

    if (mode === 'move') {
      for (const blk of sourceBlocks) {
        ops.push({ type: 'block.delete', id: blk.id });
      }
    }

    commands.batch(`Yeni nota ${mode === 'move' ? 'taşıma' : 'gönderim'}`, ops);
    clearBlockSelection();
    close();
    showToast(`${sourceBlocks.length} kart "${title}" notuna ${mode === 'move' ? 'taşındı' : 'gönderildi'}.`, {
      undoable: true,
      duration: 4200
    });
  };

  openCustomPopover(anchorEl, {
    title: `📤 ${sourceBlocks.length} Kartı Gönder / Taşı`,
    width: 324,
    render: (contentEl, close) => {
      const modeRow = document.createElement('div');
      modeRow.className = 'segmented';
      modeRow.style.width = '100%';

      const copyTab = document.createElement('button');
      copyTab.type = 'button';
      copyTab.className = 'seg-btn is-active';
      copyTab.style.flex = '1';
      copyTab.textContent = '📋 Kopyala (Gönder)';

      const moveTab = document.createElement('button');
      moveTab.type = 'button';
      moveTab.className = 'seg-btn';
      moveTab.style.flex = '1';
      moveTab.textContent = '✂️ Taşı (Buradan Sil)';

      const syncModeBtns = () => {
        copyTab.classList.toggle('is-active', mode === 'copy');
        moveTab.classList.toggle('is-active', mode === 'move');
      };
      copyTab.addEventListener('click', () => { mode = 'copy'; syncModeBtns(); });
      moveTab.addEventListener('click', () => { mode = 'move'; syncModeBtns(); });
      modeRow.append(copyTab, moveTab);

      const quickActions = document.createElement('div');
      quickActions.style.cssText = 'display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-top:8px;';
      const newQuickBtn = document.createElement('button');
      newQuickBtn.type = 'button';
      newQuickBtn.className = 'tb-btn';
      newQuickBtn.textContent = '⚡ Yeni Hızlı Not';
      newQuickBtn.addEventListener('click', () => transferToNewNote(true, close));

      const newNoteBtn = document.createElement('button');
      newNoteBtn.type = 'button';
      newNoteBtn.className = 'tb-btn';
      newNoteBtn.textContent = '➕ Yeni Not Oluştur';
      newNoteBtn.addEventListener('click', () => transferToNewNote(false, close));
      quickActions.append(newQuickBtn, newNoteBtn);

      const searchInput = document.createElement('input');
      searchInput.type = 'text';
      searchInput.className = 'ctx-input';
      searchInput.style.marginTop = '8px';
      searchInput.placeholder = 'Hedef not ara...';

      const list = document.createElement('div');
      list.className = 'ctx-menu-list';
      list.style.cssText = 'max-height:210px; overflow-y:auto; margin-top:6px;';

      const renderNotes = () => {
        const q = foldTurkish(filterText.trim());
        const notes = store.getAllActiveNotes().filter((n) => {
          if (n.id === store.ui.activeNoteId) return false;
          if (!q) return true;
          return foldTurkish(n.title || '').includes(q);
        });

        list.replaceChildren();
        if (!notes.length) {
          const empty = document.createElement('div');
          empty.className = 'ctx-msg';
          empty.textContent = 'Eşleşen başka not yok.';
          list.appendChild(empty);
          return;
        }

        for (const n of notes) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ctx-menu-btn';
          const lbl = document.createElement('span');
          lbl.textContent = `${n.isQuickNote ? '⚡' : '📄'} ${n.title || 'Adsız Not'}`;
          lbl.style.cssText = 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap;';
          const cnt = document.createElement('span');
          cnt.className = 'kbd';
          cnt.textContent = `${store.getBlockCount(n.id)} kart`;
          btn.append(lbl, cnt);
          btn.addEventListener('click', () => transferToTargetNote(n.id, close));
          list.appendChild(btn);
        }
      };

      searchInput.addEventListener('input', () => {
        filterText = searchInput.value;
        renderNotes();
      });

      contentEl.append(modeRow, quickActions, searchInput, list);
      renderNotes();
      requestAnimationFrame(() => searchInput.focus());
    }
  });
}

export function bulkPinSelectedMenu(anchorEl) {
  const ids = getOrderedSelectionIds();
  if (!ids.length) return;

  openMenu(anchorEl, [
    ...PIN_DEFS.map((def) => ({
      label: `${def.emoji} ${def.label} Pini Ekle`,
      onClick: () => {
        const ops = [];
        for (const id of ids) {
          const blk = store.blocks.get(id);
          if (!blk) continue;
          const next = new Set(Array.isArray(blk.pins) ? blk.pins : []);
          next.add(def.key);
          const orderedPins = ['red', 'amber', 'purple'].filter((k) => next.has(k));
          ops.push({ type: 'block.update', id, patch: { pins: orderedPins } });
        }
        if (ops.length) {
          commands.batch(`${ops.length} karta pin eklendi`, ops);
          showToast(`${ops.length} karta ${def.emoji} eklendi.`, { undoable: true });
        }
      }
    })),
    {
      label: '✕ Seçili Kartların Pinlerini Temizle',
      danger: true,
      onClick: () => {
        const ops = ids.map((id) => ({ type: 'block.update', id, patch: { pins: [] } }));
        commands.batch('Toplu pin temizlendi', ops);
        showToast(`${ops.length} kartın pini temizlendi.`, { undoable: true });
      }
    }
  ]);
}

export function bulkTogglePassed() {
  const ids = getOrderedSelectionIds();
  if (!ids.length) return;
  const blocks = ids.map((id) => store.blocks.get(id)).filter(Boolean);
  if (!blocks.length) return;
  const allPassed = blocks.every((b) => b.passed);
  const nextVal = !allPassed;
  const ops = blocks.map((b) => ({ type: 'block.update', id: b.id, patch: { passed: nextVal } }));
  commands.batch(nextVal ? 'Kartlar geçildi işaretlendi' : 'Geçildi işareti kaldırıldı', ops);
  showToast(`${blocks.length} kart güncellendi.`, { undoable: true });
}

export function bulkDeleteSelected(anchorEl) {
  const ids = getOrderedSelectionIds();
  if (!ids.length) return;
  openConfirm(anchorEl, {
    title: 'Seçili Kartları Sil',
    message: `${ids.length} çalışma kartı silinsin mi?`,
    confirmText: 'Sil',
    danger: true,
    onConfirm: () => {
      const ops = ids.map((id) => ({ type: 'block.delete', id }));
      commands.batch(`${ids.length} kart silindi`, ops);
      clearBlockSelection();
      showToast(`${ops.length} kart silindi.`, { undoable: true });
    }
  });
}

export function initTransfer() {
  syncSelectionDom();
  bus.on('note:selected', clearBlockSelection);
  bus.on('block:deleted', ({ block }) => {
    if (block?.id && store.ui.selectedBlockIds.has(block.id)) {
      store.ui.selectedBlockIds.delete(block.id);
      syncSelectionDom();
    }
  });
}
