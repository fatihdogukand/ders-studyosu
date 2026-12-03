import { compareKeys } from './ids.js';

const DEFAULT_SETTINGS = {
  theme: 'kenar',
  font: 'jakarta',
  mode: 'read',
  sidebarCollapsed: false,
  inspectorTab: 'outline',
  pinFilter: [],
  highlightFilter: [],
  mobileReadLock: typeof window !== 'undefined' ? window.innerWidth <= 720 : false,
  fontSizePx: 15.5,
  mathScalePct: 100,
  zoomPct: 100,
  fitWideContent: false,
  sideNoteLayout: 'side',
  hidePremises: false,
  hideSideNotes: false,
  autoTheme: false,
  dayTheme: 'kenar'
};

class Store {
  constructor() {
    this.folders = new Map();
    this.notes = new Map();
    this.blocks = new Map();
    this.noteBlocksIndex = new Map();
    this.settings = new Map(Object.entries(DEFAULT_SETTINGS));
    this.meta = new Map();

    this.ui = {
      activeNoteId: null,
      activeFolderId: null,
      editingBlockId: null,
      selectedBlockIds: new Set(),
      lastPerfMs: null,
      lastWriteMs: null
    };
  }

  hydrate({ folders = [], notes = [], blocks = [], settings = [], meta = [] } = {}) {
    this.folders.clear();
    this.notes.clear();
    this.blocks.clear();
    this.noteBlocksIndex.clear();
    this.settings = new Map(Object.entries(DEFAULT_SETTINGS));
    this.meta.clear();

    for (const f of folders) {
      if (f && f.id) this.folders.set(f.id, f);
    }
    for (const n of notes) {
      if (n && n.id) this.notes.set(n.id, n);
    }
    for (const b of blocks) {
      if (b && b.id) this.putBlock(b);
    }
    for (const s of settings) {
      if (s && s.key !== undefined) this.settings.set(s.key, s.value);
    }
    for (const m of meta) {
      if (m && m.key !== undefined) this.meta.set(m.key, m.value);
    }
  }

  putFolder(folder) {
    this.folders.set(folder.id, folder);
  }

  putNote(note) {
    this.notes.set(note.id, note);
  }

  putBlock(block) {
    const prev = this.blocks.get(block.id);
    if (prev && prev.noteId !== block.noteId) {
      this.noteBlocksIndex.get(prev.noteId)?.delete(block.id);
    }
    this.blocks.set(block.id, block);
    if (!this.noteBlocksIndex.has(block.noteId)) {
      this.noteBlocksIndex.set(block.noteId, new Set());
    }
    this.noteBlocksIndex.get(block.noteId).add(block.id);
  }

  getSetting(key, fallback) {
    return this.settings.has(key) ? this.settings.get(key) : fallback;
  }

  setSetting(key, value) {
    this.settings.set(key, value);
  }

  getActiveFolders(parentId = null) {
    const list = [];
    for (const f of this.folders.values()) {
      if (f.deletedAt) continue;
      if ((f.parentId || null) === (parentId || null)) {
        list.push(f);
      }
    }
    list.sort((a, b) => compareKeys(a.order || '', b.order || '') || (a.updatedAt || 0) - (b.updatedAt || 0));
    return list;
  }

  getAllActiveFolders() {
    const list = [];
    for (const f of this.folders.values()) {
      if (!f.deletedAt) list.push(f);
    }
    list.sort((a, b) => compareKeys(a.order || '', b.order || '') || (a.updatedAt || 0) - (b.updatedAt || 0));
    return list;
  }

  getAllActiveNotes() {
    const list = [];
    for (const n of this.notes.values()) {
      if (!n.deletedAt) list.push(n);
    }
    list.sort((a, b) => compareKeys(a.order || '', b.order || '') || (a.updatedAt || 0) - (b.updatedAt || 0));
    return list;
  }

  getNotesByFolder(folderId, { includePinned = true } = {}) {
    const list = [];
    for (const n of this.notes.values()) {
      if (n.deletedAt || n.isQuickNote) continue;
      if ((n.folderId || null) !== (folderId || null)) continue;
      if (!includePinned && n.pinned) continue;
      list.push(n);
    }
    list.sort((a, b) => compareKeys(a.order || '', b.order || '') || (a.updatedAt || 0) - (b.updatedAt || 0));
    return list;
  }

  getPinnedNotes() {
    const list = [];
    for (const n of this.notes.values()) {
      if (!n.deletedAt && n.pinned) list.push(n);
    }
    list.sort((a, b) => compareKeys(a.order || '', b.order || '') || (a.updatedAt || 0) - (b.updatedAt || 0));
    return list;
  }

  getQuickNotes() {
    const list = [];
    for (const n of this.notes.values()) {
      if (!n.deletedAt && n.isQuickNote) list.push(n);
    }
    list.sort((a, b) => compareKeys(a.order || '', b.order || '') || (a.updatedAt || 0) - (b.updatedAt || 0));
    return list;
  }

  getOrderedBlocks(noteId) {
    const idSet = this.noteBlocksIndex.get(noteId);
    if (!idSet || !idSet.size) return [];
    const list = [];
    for (const id of idSet) {
      const blk = this.blocks.get(id);
      if (blk && !blk.deletedAt) list.push(blk);
    }
    list.sort((a, b) => compareKeys(a.order || '', b.order || '') || (a.updatedAt || 0) - (b.updatedAt || 0));
    return list;
  }

  getBlockCount(noteId) {
    const idSet = this.noteBlocksIndex.get(noteId);
    if (!idSet) return 0;
    let count = 0;
    for (const id of idSet) {
      const blk = this.blocks.get(id);
      if (blk && !blk.deletedAt) count += 1;
    }
    return count;
  }

  getFolderAncestors(folderId) {
    const ancestors = new Set();
    let cur = folderId;
    let guard = 0;
    while (cur && guard < 40) {
      ancestors.add(cur);
      const f = this.folders.get(cur);
      cur = f ? f.parentId : null;
      guard += 1;
    }
    return ancestors;
  }

  getNoteBreadcrumb(noteId) {
    const note = this.notes.get(noteId);
    if (!note) return [];
    const chain = [];
    if (note.isQuickNote) {
      chain.push({ type: 'quick', label: 'Hızlı Notlar' });
    } else if (note.folderId) {
      const fChain = [];
      let cur = note.folderId;
      let guard = 0;
      while (cur && guard < 20) {
        const f = this.folders.get(cur);
        if (!f || f.deletedAt) break;
        fChain.unshift({ type: 'folder', id: f.id, label: f.name });
        cur = f.parentId;
        guard += 1;
      }
      chain.push(...fChain);
    }
    chain.push({ type: 'note', id: note.id, label: note.title || 'Adsız Not' });
    return chain;
  }
}

export const store = new Store();
