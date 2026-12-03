import { store } from '../../core/store.js';
import { bus } from '../../core/bus.js';
import { commands } from '../../core/commands.js';
import { uid, keyBetween } from '../../core/ids.js';
import { ICONS } from '../../ui/icons.js';
import { openConfirm, openCustomPopover, openMenu } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { enablePointerDrag } from '../../ui/drag.js';
import { setMobileSheet } from '../../ui/shell.js';

let dragTeardown = null;

function getContainer() {
  return document.getElementById('libraryTreeContainer');
}

function startInlineRename(rowEl, currentValue, onSave) {
  const labelEl = rowEl.querySelector('.tree-row-label');
  if (!labelEl) return;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'tree-inline-input';
  input.value = currentValue;
  input.dataset.noDrag = 'true';

  labelEl.replaceWith(input);
  input.focus();
  input.select();

  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    const nextVal = input.value.trim();
    if (save && nextVal && nextVal !== currentValue) {
      onSave(nextVal);
    } else {
      renderLibrary();
    }
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));
}

function createNoteRow(note, group) {
  const row = document.createElement('div');
  row.className = `tree-row${store.ui.activeNoteId === note.id ? ' is-active' : ''}`;
  row.setAttribute('role', 'treeitem');
  row.setAttribute('aria-selected', String(store.ui.activeNoteId === note.id));
  row.dataset.action = 'note.select';
  row.dataset.kind = 'note';
  row.dataset.noteId = note.id;
  row.dataset.folderId = note.folderId || '';
  row.dataset.group = group;

  const left = document.createElement('div');
  left.className = 'tree-row-left';

  const icon = document.createElement('span');
  icon.innerHTML = note.pinned ? ICONS.pin : ICONS.file;
  icon.style.display = 'inline-flex';
  icon.style.opacity = '0.8';

  const label = document.createElement('span');
  label.className = 'tree-row-label';
  label.textContent = note.title || 'Adsız Not';

  left.append(icon, label);

  const actions = document.createElement('div');
  actions.className = 'tree-row-actions';

  const count = store.getBlockCount(note.id);
  const badge = document.createElement('span');
  badge.className = 'tree-count';
  badge.textContent = String(count);

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'tree-more-btn';
  moreBtn.title = 'Not seçenekleri';
  moreBtn.dataset.action = 'note.menu';
  moreBtn.dataset.noteId = note.id;
  moreBtn.dataset.stopPropagation = 'true';
  moreBtn.innerHTML = ICONS.more;

  actions.append(badge, moreBtn);
  row.append(left, actions);

  row.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    startInlineRename(row, note.title || 'Adsız Not', (nextTitle) => {
      commands.dispatch({ type: 'note.update', id: note.id, patch: { title: nextTitle }, label: 'Not yeniden adlandırıldı' });
    });
  });

  return row;
}

function createFolderNode(folder) {
  const wrap = document.createElement('div');
  wrap.className = `tree-folder${folder.collapsedLocal ? ' is-collapsed' : ''}`;
  wrap.dataset.folderWrap = folder.id;

  const row = document.createElement('div');
  row.className = `tree-row${store.ui.activeFolderId === folder.id ? ' is-active' : ''}`;
  row.setAttribute('role', 'treeitem');
  row.setAttribute('aria-expanded', String(!folder.collapsedLocal));
  row.dataset.action = 'folder.select';
  row.dataset.kind = 'folder';
  row.dataset.folderId = folder.id;
  row.dataset.parentId = folder.parentId || '';
  row.dataset.dropInside = 'true';

  const left = document.createElement('div');
  left.className = 'tree-row-left';

  const caret = document.createElement('button');
  caret.type = 'button';
  caret.className = 'tree-caret';
  caret.dataset.action = 'folder.toggleCollapse';
  caret.dataset.folderId = folder.id;
  caret.dataset.stopPropagation = 'true';
  caret.textContent = folder.collapsedLocal ? '▸' : '▾';

  const icon = document.createElement('span');
  icon.innerHTML = ICONS.folder;
  icon.style.display = 'inline-flex';

  const label = document.createElement('span');
  label.className = 'tree-row-label';
  label.textContent = folder.name || 'Klasör';

  left.append(caret, icon, label);

  const actions = document.createElement('div');
  actions.className = 'tree-row-actions';

  const childFolders = store.getActiveFolders(folder.id);
  const childNotes = store.getNotesByFolder(folder.id);

  const count = document.createElement('span');
  count.className = 'tree-count';
  count.textContent = String(childNotes.length + childFolders.length);

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'tree-more-btn';
  moreBtn.title = 'Klasör seçenekleri';
  moreBtn.dataset.action = 'folder.menu';
  moreBtn.dataset.folderId = folder.id;
  moreBtn.dataset.stopPropagation = 'true';
  moreBtn.innerHTML = ICONS.more;

  actions.append(count, moreBtn);
  row.append(left, actions);

  row.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    startInlineRename(row, folder.name || 'Klasör', (nextName) => {
      commands.dispatch({ type: 'folder.update', id: folder.id, patch: { name: nextName }, label: 'Klasör adlandırıldı' });
    });
  });

  wrap.appendChild(row);

  const children = document.createElement('div');
  children.className = 'tree-children';
  for (const sub of childFolders) {
    children.appendChild(createFolderNode(sub));
  }
  for (const note of childNotes) {
    children.appendChild(createNoteRow(note, 'folder'));
  }
  wrap.appendChild(children);
  return wrap;
}

export function renderLibrary() {
  const container = getContainer();
  if (!container) return;

  const frag = document.createDocumentFragment();

  // CTA row
  const ctaRow = document.createElement('div');
  ctaRow.className = 'sb-cta-row';

  const newNoteBtn = document.createElement('button');
  newNoteBtn.type = 'button';
  newNoteBtn.className = 'sb-cta';
  newNoteBtn.dataset.action = 'note.create';
  newNoteBtn.textContent = '+ Yeni Not';

  const newFolderBtn = document.createElement('button');
  newFolderBtn.type = 'button';
  newFolderBtn.className = 'sb-cta-sec';
  newFolderBtn.dataset.action = 'folder.create';
  newFolderBtn.textContent = '+ Klasör';

  ctaRow.append(newNoteBtn, newFolderBtn);
  frag.appendChild(ctaRow);

  // Pinned Notes
  const pinnedNotes = store.getPinnedNotes();
  if (pinnedNotes.length) {
    const sec = document.createElement('div');
    const head = document.createElement('div');
    head.className = 'sb-section-head';
    const lbl = document.createElement('span');
    lbl.className = 'sb-section-label';
    lbl.textContent = 'Sabitli';
    head.appendChild(lbl);

    const group = document.createElement('div');
    group.className = 'tree-group';
    for (const n of pinnedNotes) {
      group.appendChild(createNoteRow(n, 'pinned'));
    }
    sec.append(head, group);
    frag.appendChild(sec);
  }

  // Folders tree
  const folderSec = document.createElement('div');
  const folderHead = document.createElement('div');
  folderHead.className = 'sb-section-head';
  const fLbl = document.createElement('span');
  fLbl.className = 'sb-section-label';
  fLbl.textContent = 'Klasörler';
  const fAdd = document.createElement('button');
  fAdd.type = 'button';
  fAdd.className = 'sb-mini-btn';
  fAdd.dataset.action = 'folder.create';
  fAdd.textContent = '+ Ekle';
  folderHead.append(fLbl, fAdd);

  const folderGroup = document.createElement('div');
  folderGroup.className = 'tree-group';
  folderGroup.setAttribute('role', 'tree');
  for (const f of store.getActiveFolders(null)) {
    folderGroup.appendChild(createFolderNode(f));
  }
  // Root notes without folder
  for (const n of store.getNotesByFolder(null)) {
    folderGroup.appendChild(createNoteRow(n, 'folder'));
  }
  folderSec.append(folderHead, folderGroup);
  frag.appendChild(folderSec);

  // Quick Notes Pool
  const quickSec = document.createElement('div');
  const quickHead = document.createElement('div');
  quickHead.className = 'sb-section-head';
  const qLbl = document.createElement('span');
  qLbl.className = 'sb-section-label';
  qLbl.textContent = 'Hızlı Notlar';
  const qAdd = document.createElement('button');
  qAdd.type = 'button';
  qAdd.className = 'sb-mini-btn';
  qAdd.dataset.action = 'note.createQuick';
  qAdd.textContent = '+ Hızlı';
  quickHead.append(qLbl, qAdd);

  const quickGroup = document.createElement('div');
  quickGroup.className = 'tree-group';
  const quickNotes = store.getQuickNotes();
  if (!quickNotes.length) {
    const empty = document.createElement('div');
    empty.style.cssText = 'font-size:12px; opacity:0.65; padding:4px 8px;';
    empty.textContent = 'Hızlı not henüz yok';
    quickGroup.appendChild(empty);
  } else {
    for (const qn of quickNotes) {
      quickGroup.appendChild(createNoteRow(qn, 'quick'));
    }
  }
  quickSec.append(quickHead, quickGroup);
  frag.appendChild(quickSec);

  container.replaceChildren(frag);
}

function handleTreeDrop(sourceEl, targetEl, position) {
  const sKind = sourceEl.dataset.kind;
  const tKind = targetEl.dataset.kind;

  if (sKind === 'folder' && tKind === 'folder') {
    const sId = sourceEl.dataset.folderId;
    const tId = targetEl.dataset.folderId;
    if (!sId || !tId || sId === tId) return;
    if (store.getFolderAncestors(tId).has(sId)) return;

    const targetFolder = store.folders.get(tId);
    if (!targetFolder) return;

    if (position === 'inside') {
      const children = store.getActiveFolders(tId).filter((f) => f.id !== sId);
      const lastOrder = children[children.length - 1]?.order || '';
      const order = keyBetween(lastOrder, '');
      commands.dispatch({
        type: 'folder.update',
        id: sId,
        patch: { parentId: tId, order },
        label: 'Klasör taşındı'
      });
      return;
    }

    const newParentId = targetFolder.parentId || null;
    const siblings = store.getActiveFolders(newParentId).filter((f) => f.id !== sId);
    const tIdx = siblings.findIndex((f) => f.id === tId);
    const insertIdx = position === 'before' ? tIdx : tIdx + 1;
    const prevOrder = siblings[insertIdx - 1]?.order || '';
    const nextOrder = siblings[insertIdx]?.order || '';
    const order = keyBetween(prevOrder, nextOrder);

    commands.dispatch({
      type: 'folder.update',
      id: sId,
      patch: { parentId: newParentId, order },
      label: 'Klasör sıralandı'
    });
    return;
  }

  if (sKind === 'note') {
    const sId = sourceEl.dataset.noteId;
    if (!sId) return;

    if (tKind === 'folder') {
      const fId = targetEl.dataset.folderId;
      const siblings = store.getNotesByFolder(fId).filter((n) => n.id !== sId);
      const lastOrder = siblings[siblings.length - 1]?.order || '';
      const order = keyBetween(lastOrder, '');
      commands.dispatch({
        type: 'note.update',
        id: sId,
        patch: { folderId: fId, isQuickNote: false, order },
        label: 'Not klasöre taşındı'
      });
      return;
    }

    if (tKind === 'note') {
      const tId = targetEl.dataset.noteId;
      const targetNote = store.notes.get(tId);
      if (!targetNote || sId === tId) return;

      const tGroup = targetEl.dataset.group;
      let siblings;
      let patch = {};

      if (tGroup === 'pinned') {
        siblings = store.getPinnedNotes().filter((n) => n.id !== sId);
        patch = { pinned: true };
      } else if (tGroup === 'quick') {
        siblings = store.getQuickNotes().filter((n) => n.id !== sId);
        patch = { isQuickNote: true, folderId: null };
      } else {
        const fId = targetNote.folderId || null;
        siblings = store.getNotesByFolder(fId).filter((n) => n.id !== sId);
        patch = { folderId: fId, isQuickNote: false };
      }

      const tIdx = siblings.findIndex((n) => n.id === tId);
      const insertIdx = position === 'before' ? tIdx : tIdx + 1;
      const prevOrder = siblings[insertIdx - 1]?.order || '';
      const nextOrder = siblings[insertIdx]?.order || '';
      patch.order = keyBetween(prevOrder, nextOrder);

      commands.dispatch({
        type: 'note.update',
        id: sId,
        patch,
        label: 'Not taşındı'
      });
    }
  }
}

export function selectNote(noteId) {
  if (!noteId || !store.notes.has(noteId)) return;
  const note = store.notes.get(noteId);
  if (!note || note.deletedAt) return;
  store.ui.activeNoteId = noteId;
  if (note.folderId) store.ui.activeFolderId = note.folderId;
  bus.emit('note:selected', { noteId });
  renderLibrary();
  if (window.innerWidth <= 720) {
    setMobileSheet('none');
  }
}

export function createFolder(parentId = null) {
  const siblings = store.getActiveFolders(parentId);
  const lastOrder = siblings[siblings.length - 1]?.order || '';
  const folder = {
    id: uid('fld'),
    name: parentId ? 'Yeni Alt Klasör' : 'Yeni Klasör',
    parentId,
    order: keyBetween(lastOrder, ''),
    pinned: false,
    collapsedLocal: false
  };
  commands.dispatch({ type: 'folder.create', folder, label: 'Klasör oluşturuldu' });
  store.ui.activeFolderId = folder.id;
  renderLibrary();
  const row = getContainer()?.querySelector(`.tree-row[data-folder-id="${folder.id}"]`);
  if (row) {
    startInlineRename(row, folder.name, (nextName) => {
      commands.dispatch({ type: 'folder.update', id: folder.id, patch: { name: nextName }, label: 'Klasör adlandırıldı' });
    });
  }
}

export function createNote({ folderId = null, isQuickNote = false, title = 'Yeni Çalışma Notu' } = {}) {
  const targetFolderId = isQuickNote ? null : (folderId ?? store.ui.activeFolderId ?? store.getActiveFolders(null)[0]?.id ?? null);
  const siblings = isQuickNote ? store.getQuickNotes() : store.getNotesByFolder(targetFolderId);
  const lastOrder = siblings[siblings.length - 1]?.order || '';
  const noteId = uid('note');
  const blockId = uid('blk');

  commands.batch('Yeni not oluşturuldu', [
    {
      type: 'note.create',
      note: {
        id: noteId,
        folderId: targetFolderId,
        title,
        order: keyBetween(lastOrder, ''),
        pinned: false,
        tags: [],
        isQuickNote
      }
    },
    {
      type: 'block.create',
      block: {
        id: blockId,
        noteId,
        order: 'b00011',
        kind: 'card',
        html: '<p>Yeni çalışma kartı. Düzenlemek için tıklayın.</p>',
        pins: [],
        premise: '',
        sideNote: ''
      }
    }
  ]);

  selectNote(noteId);
}

export function openFolderMenu(anchorEl, folderId) {
  const folder = store.folders.get(folderId);
  if (!folder) return;

  openMenu(anchorEl, [
    {
      label: '📄 Bu Klasöre Not Ekle',
      onClick: () => createNote({ folderId })
    },
    {
      label: '📁 Alt Klasör Ekle',
      onClick: () => createFolder(folderId)
    },
    {
      label: '✏️ Yeniden Adlandır',
      onClick: () => {
        const row = getContainer()?.querySelector(`.tree-row[data-folder-id="${folderId}"]`);
        if (row) {
          startInlineRename(row, folder.name, (nextName) => {
            commands.dispatch({ type: 'folder.update', id: folderId, patch: { name: nextName }, label: 'Klasör adlandırıldı' });
          });
        }
      }
    },
    {
      label: '🗜 Klasörü ZIP İndir',
      onClick: async () => {
        const { exportFolderZip } = await import('../export/export-backup.js');
        await exportFolderZip(folderId);
      }
    },
    {
      label: '🗑 Klasörü Sil',
      danger: true,
      onClick: () => {
        openConfirm(anchorEl, {
          title: 'Klasörü Sil',
          message: `"${folder.name}" klasörü kaldırılsın mı?`,
          confirmText: 'Sil',
          danger: true,
          onConfirm: () => {
            const notesInFolder = store.getNotesByFolder(folderId);
            const ops = notesInFolder.map((n) => ({
              type: 'note.update',
              id: n.id,
              patch: { folderId: folder.parentId || null }
            }));
            ops.push({ type: 'folder.delete', id: folderId });
            commands.batch('Klasör silindi', ops);
            showToast('Klasör silindi.', { undoable: true });
          }
        });
      }
    }
  ]);
}

export function openNoteMenu(anchorEl, noteId) {
  const note = store.notes.get(noteId);
  if (!note) return;

  openMenu(anchorEl, [
    {
      label: note.pinned ? '📌 Sabitlemeyi Kaldır' : '📌 Notu Sabitle',
      onClick: () => {
        commands.dispatch({
          type: 'note.update',
          id: noteId,
          patch: { pinned: !note.pinned },
          label: note.pinned ? 'Sabitleme kaldırıldı' : 'Not sabitlendi'
        });
      }
    },
    note.isQuickNote
      ? {
          label: '📁 Klasöre Taşı (Normal Not)',
          onClick: () => {
            openCustomPopover(anchorEl, {
              title: '📁 Hedef Klasör Seçin',
              width: 280,
              render: (contentEl, close) => {
                const list = document.createElement('div');
                list.className = 'ctx-menu-list';
                const folders = store.getAllActiveFolders();

                const addFolderBtn = (fId, label) => {
                  const btn = document.createElement('button');
                  btn.type = 'button';
                  btn.className = 'ctx-menu-btn';
                  btn.textContent = label;
                  btn.addEventListener('click', () => {
                    const siblings = store.getNotesByFolder(fId).filter((n) => n.id !== noteId);
                    const lastOrder = siblings[siblings.length - 1]?.order || '';
                    commands.dispatch({
                      type: 'note.update',
                      id: noteId,
                      patch: { isQuickNote: false, folderId: fId, order: keyBetween(lastOrder, '') },
                      label: 'Hızlı not klasöre taşındı'
                    });
                    close();
                    showToast('Not normal klasöre taşındı.', { undoable: true });
                  });
                  list.appendChild(btn);
                };

                addFolderBtn(null, '📂 Kök (Klasörsüz)');
                for (const f of folders) {
                  addFolderBtn(f.id, `📁 ${f.name}`);
                }
                contentEl.replaceChildren(list);
              }
            });
          }
        }
      : {
          label: '⚡ Hızlı Notlara Taşı',
          onClick: () => {
            const siblings = store.getQuickNotes().filter((n) => n.id !== noteId);
            const lastOrder = siblings[siblings.length - 1]?.order || '';
            commands.dispatch({
              type: 'note.update',
              id: noteId,
              patch: { isQuickNote: true, folderId: null, order: keyBetween(lastOrder, '') },
              label: 'Not hızlı havuza taşındı'
            });
            showToast('Not hızlı notlar havuzuna taşındı.', { undoable: true });
          }
        },
    {
      label: '✏️ Yeniden Adlandır',
      onClick: () => {
        const row = getContainer()?.querySelector(`.tree-row[data-note-id="${noteId}"]`);
        if (row) {
          startInlineRename(row, note.title || 'Adsız Not', (nextTitle) => {
            commands.dispatch({ type: 'note.update', id: noteId, patch: { title: nextTitle }, label: 'Not yeniden adlandırıldı' });
          });
        }
      }
    },
    {
      label: '🗑 Notu Sil',
      danger: true,
      onClick: () => {
        openConfirm(anchorEl, {
          title: 'Notu Sil',
          message: `"${note.title}" notu silinsin mi?`,
          confirmText: 'Sil',
          danger: true,
          onConfirm: () => {
            commands.dispatch({ type: 'note.delete', id: noteId, label: 'Not silindi' });
            if (store.ui.activeNoteId === noteId) {
              const fallback = store.getAllActiveNotes()[0]?.id || null;
              store.ui.activeNoteId = fallback;
              bus.emit('note:selected', { noteId: fallback });
            }
            showToast('Not silindi.', { undoable: true });
          }
        });
      }
    }
  ]);
}

export function initLibrary() {
  renderLibrary();

  const container = getContainer();
  if (container) {
    if (dragTeardown) dragTeardown();
    dragTeardown = enablePointerDrag(container, {
      itemSelector: '.tree-row[data-kind]',
      allowInside: true,
      getDragLabel: (el) => el.querySelector('.tree-row-label')?.textContent || 'Taşınıyor',
      canDrop: (src, tgt, pos) => {
        const sKind = src.dataset.kind;
        const tKind = tgt.dataset.kind;
        if (sKind === 'folder') {
          if (tKind !== 'folder') return false;
          const sId = src.dataset.folderId;
          const tId = tgt.dataset.folderId;
          return Boolean(sId && tId && sId !== tId && !store.getFolderAncestors(tId).has(sId));
        }
        if (sKind === 'note') {
          if (tKind === 'folder') return pos === 'inside';
          return tKind === 'note' && pos !== 'inside';
        }
        return false;
      },
      onDrop: handleTreeDrop
    });
  }

  bus.on('folder:changed', renderLibrary);
  bus.on('note:changed', renderLibrary);
  bus.on('block:created', renderLibrary);
  bus.on('block:deleted', renderLibrary);
  bus.on('cloud:reconciled', renderLibrary);
}
