import { store } from './store.js';
import { bus } from './bus.js';
import { debounce } from './schedule.js';
import { flushEntities, putSetting } from '../data/repos.js';
import { enqueueOutboxItems } from '../data/sync/outbox.js';

const MAX_UNDO = 100;

class CommandManager {
  constructor() {
    this.undoStack = [];
    this.redoStack = [];
    this.dirtyFolders = new Set();
    this.dirtySyncFolders = new Set();
    this.dirtyNotes = new Set();
    this.dirtyBlocks = new Set();

    this.debouncedFlush = debounce(() => {
      void this.flushNow();
    }, 300);
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  dispatch(op, { recordHistory = true } = {}) {
    const result = this.#applySingle(op);
    if (!result) return null;

    if (recordHistory) {
      this.undoStack.push({ label: op.label || op.type, ops: [result] });
      if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
      this.redoStack.length = 0;
    }

    this.#emitForOps([result]);
    this.debouncedFlush();
    bus.emit('history:changed', { canUndo: this.canUndo(), canRedo: this.canRedo() });
    return result.forward;
  }

  batch(label, ops, { recordHistory = true } = {}) {
    if (!Array.isArray(ops) || !ops.length) return [];
    const applied = [];
    for (const op of ops) {
      const res = this.#applySingle(op);
      if (res) applied.push(res);
    }
    if (!applied.length) return [];

    if (recordHistory) {
      this.undoStack.push({ label, ops: applied });
      if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
      this.redoStack.length = 0;
    }

    this.#emitForOps(applied);
    this.debouncedFlush();
    bus.emit('history:changed', { canUndo: this.canUndo(), canRedo: this.canRedo() });
    return applied.map((r) => r.forward);
  }

  undo() {
    const entry = this.undoStack.pop();
    if (!entry) return false;
    const reversed = [];
    for (let i = entry.ops.length - 1; i >= 0; i -= 1) {
      const item = entry.ops[i];
      const res = this.#applySingle(item.inverse);
      if (res) reversed.push(res);
    }
    this.redoStack.push({ label: entry.label, ops: reversed.reverse() });
    this.#emitForOps(reversed);
    this.debouncedFlush();
    bus.emit('history:changed', { canUndo: this.canUndo(), canRedo: this.canRedo() });
    return true;
  }

  redo() {
    const entry = this.redoStack.pop();
    if (!entry) return false;
    const reapplied = [];
    for (let i = entry.ops.length - 1; i >= 0; i -= 1) {
      const item = entry.ops[i];
      const res = this.#applySingle(item.inverse);
      if (res) reapplied.push(res);
    }
    this.undoStack.push({ label: entry.label, ops: reapplied.reverse() });
    this.#emitForOps(reapplied);
    this.debouncedFlush();
    bus.emit('history:changed', { canUndo: this.canUndo(), canRedo: this.canRedo() });
    return true;
  }

  async setSetting(key, value) {
    store.setSetting(key, value);
    bus.emit('setting:changed', { key, value });
    try {
      await putSetting(key, value);
    } catch (err) {
      console.warn('[NE] Ayar kaydı başarısız:', err);
    }
  }

  async flushNow() {
    this.debouncedFlush.cancel();
    if (!this.dirtyFolders.size && !this.dirtyNotes.size && !this.dirtyBlocks.size) {
      return 0;
    }

    const syncFolderIds = new Set(this.dirtySyncFolders);
    const folders = [];
    const notes = [];
    const blocks = [];

    for (const id of this.dirtyFolders) {
      const f = store.folders.get(id);
      if (f) folders.push(f);
    }
    for (const id of this.dirtyNotes) {
      const n = store.notes.get(id);
      if (n) notes.push(n);
    }
    for (const id of this.dirtyBlocks) {
      const b = store.blocks.get(id);
      if (b) blocks.push(b);
    }

    this.dirtyFolders.clear();
    this.dirtySyncFolders.clear();
    this.dirtyNotes.clear();
    this.dirtyBlocks.clear();

    bus.emit('storage:saving', { count: folders.length + notes.length + blocks.length });
    const ms = await flushEntities({ folders, notes, blocks });
    store.ui.lastWriteMs = ms;

    const outboxItems = [];
    for (const f of folders) {
      if (syncFolderIds.has(f.id)) {
        outboxItems.push({ entityType: 'folder', entityId: f.id, updatedAt: f.updatedAt });
      }
    }
    for (const n of notes) {
      if (!(n.isSeed && !n.deletedAt)) {
        outboxItems.push({ entityType: 'note', entityId: n.id, updatedAt: n.updatedAt });
      }
    }
    for (const b of blocks) {
      const parentNote = store.notes.get(b.noteId);
      if (!(parentNote?.isSeed && !parentNote?.deletedAt)) {
        outboxItems.push({ entityType: 'block', entityId: b.id, updatedAt: b.updatedAt });
      }
    }
    if (outboxItems.length) {
      try {
        await enqueueOutboxItems(outboxItems);
        bus.emit('outbox:changed', { added: outboxItems.length });
      } catch (err) {
        console.warn('[NE] Outbox kaydı başarısız:', err);
      }
    }

    bus.emit('storage:saved', { ms, count: folders.length + notes.length + blocks.length });
    return ms;
  }

  #applySingle(op) {
    const now = Date.now();

    switch (op.type) {
      case 'folder.create': {
        const folder = {
          id: op.folder.id,
          name: op.folder.name || 'Yeni Klasör',
          parentId: op.folder.parentId || null,
          order: op.folder.order || 'b00011',
          pinned: Boolean(op.folder.pinned),
          collapsedLocal: Boolean(op.folder.collapsedLocal),
          updatedAt: now,
          deletedAt: null
        };
        store.putFolder(folder);
        this.dirtyFolders.add(folder.id);
        this.dirtySyncFolders.add(folder.id);
        return {
          forward: { ...op, folder },
          inverse: { type: 'folder.delete', id: folder.id, hard: false }
        };
      }

      case 'folder.update': {
        const prev = store.folders.get(op.id);
        if (!prev) return null;
        const undoPatch = {};
        for (const k of Object.keys(op.patch)) undoPatch[k] = prev[k];
        const syncRelevant = Object.keys(op.patch).some((k) => k !== 'collapsedLocal');
        const next = { ...prev, ...op.patch, updatedAt: syncRelevant ? now : prev.updatedAt };
        store.putFolder(next);
        this.dirtyFolders.add(next.id);
        if (syncRelevant) this.dirtySyncFolders.add(next.id);
        return {
          forward: { ...op, entity: next },
          inverse: { type: 'folder.update', id: op.id, patch: undoPatch }
        };
      }

      case 'folder.delete': {
        const prev = store.folders.get(op.id);
        if (!prev) return null;
        const next = { ...prev, deletedAt: now, updatedAt: now };
        store.putFolder(next);
        this.dirtyFolders.add(next.id);
        this.dirtySyncFolders.add(next.id);
        return {
          forward: { ...op, entity: next },
          inverse: { type: 'folder.restore', id: op.id, prevDeletedAt: prev.deletedAt || null }
        };
      }

      case 'folder.restore': {
        const prev = store.folders.get(op.id);
        if (!prev) return null;
        const next = { ...prev, deletedAt: op.prevDeletedAt ?? null, updatedAt: now };
        store.putFolder(next);
        this.dirtyFolders.add(next.id);
        this.dirtySyncFolders.add(next.id);
        return {
          forward: { ...op, entity: next },
          inverse: { type: 'folder.delete', id: op.id }
        };
      }

      case 'note.create': {
        const note = {
          id: op.note.id,
          folderId: op.note.folderId ?? null,
          title: op.note.title || 'Yeni Not',
          order: op.note.order || 'b00011',
          pinned: Boolean(op.note.pinned),
          tags: Array.isArray(op.note.tags) ? [...op.note.tags] : [],
          progressBlockId: op.note.progressBlockId || null,
          progressRatio: Number(op.note.progressRatio || 0),
          isQuickNote: Boolean(op.note.isQuickNote),
          isSeed: Boolean(op.note.isSeed),
          updatedAt: now,
          deletedAt: null
        };
        store.putNote(note);
        this.dirtyNotes.add(note.id);
        return {
          forward: { ...op, note },
          inverse: { type: 'note.delete', id: note.id }
        };
      }

      case 'note.update': {
        const prev = store.notes.get(op.id);
        if (!prev) return null;
        const undoPatch = {};
        for (const k of Object.keys(op.patch)) {
          undoPatch[k] = Array.isArray(prev[k]) ? [...prev[k]] : prev[k];
        }
        const next = { ...prev, ...op.patch, updatedAt: now };
        if (prev.isSeed && !('isSeed' in op.patch)) {
          next.isSeed = false;
          undoPatch.isSeed = true;
        }
        store.putNote(next);
        this.dirtyNotes.add(next.id);
        return {
          forward: { ...op, entity: next },
          inverse: { type: 'note.update', id: op.id, patch: undoPatch }
        };
      }

      case 'note.delete': {
        const prev = store.notes.get(op.id);
        if (!prev) return null;
        const next = { ...prev, deletedAt: now, updatedAt: now };
        store.putNote(next);
        this.dirtyNotes.add(next.id);
        return {
          forward: { ...op, entity: next },
          inverse: { type: 'note.restore', id: op.id, prevDeletedAt: prev.deletedAt || null }
        };
      }

      case 'note.restore': {
        const prev = store.notes.get(op.id);
        if (!prev) return null;
        const next = { ...prev, deletedAt: op.prevDeletedAt ?? null, updatedAt: now };
        store.putNote(next);
        this.dirtyNotes.add(next.id);
        return {
          forward: { ...op, entity: next },
          inverse: { type: 'note.delete', id: op.id }
        };
      }

      case 'block.create': {
        const blk = {
          id: op.block.id,
          noteId: op.block.noteId,
          order: op.block.order || 'b00011',
          kind: op.block.kind || 'card',
          html: op.block.html ?? '<p></p>',
          pins: Array.isArray(op.block.pins) ? [...op.block.pins] : [],
          premise: op.block.premise ?? '',
          premises: Array.isArray(op.block.premises)
            ? op.block.premises.map((p) => (p && typeof p === 'object' ? { ...p } : p))
            : undefined,
          sideNote: op.block.sideNote ?? '',
          sideNotes: Array.isArray(op.block.sideNotes)
            ? op.block.sideNotes.map((s) => (s && typeof s === 'object' ? { ...s } : s))
            : undefined,
          pageBreak: Boolean(op.block.pageBreak),
          passed: Boolean(op.block.passed),
          updatedAt: now,
          deletedAt: null
        };
        store.putBlock(blk);
        this.dirtyBlocks.add(blk.id);
        this.#touchNote(blk.noteId, now);
        return {
          forward: { ...op, block: blk },
          inverse: { type: 'block.delete', id: blk.id }
        };
      }

      case 'block.update': {
        const prev = store.blocks.get(op.id);
        if (!prev) return null;
        const undoPatch = {};
        for (const k of Object.keys(op.patch)) {
          undoPatch[k] = Array.isArray(prev[k])
            ? prev[k].map((x) => (x && typeof x === 'object' ? { ...x } : x))
            : prev[k];
        }
        const next = { ...prev, ...op.patch, updatedAt: now };
        store.putBlock(next);
        this.dirtyBlocks.add(next.id);
        this.#touchNote(next.noteId, now);
        return {
          forward: { ...op, entity: next, prevOrder: prev.order },
          inverse: { type: 'block.update', id: op.id, patch: undoPatch }
        };
      }

      case 'block.delete': {
        const prev = store.blocks.get(op.id);
        if (!prev) return null;
        const next = { ...prev, deletedAt: now, updatedAt: now };
        store.putBlock(next);
        this.dirtyBlocks.add(next.id);
        this.#touchNote(next.noteId, now);
        return {
          forward: { ...op, entity: next },
          inverse: { type: 'block.restore', id: op.id, prevDeletedAt: prev.deletedAt || null }
        };
      }

      case 'block.restore': {
        const prev = store.blocks.get(op.id);
        if (!prev) return null;
        const next = { ...prev, deletedAt: op.prevDeletedAt ?? null, updatedAt: now };
        store.putBlock(next);
        this.dirtyBlocks.add(next.id);
        this.#touchNote(next.noteId, now);
        return {
          forward: { ...op, entity: next },
          inverse: { type: 'block.delete', id: op.id }
        };
      }

      default:
        return null;
    }
  }

  #touchNote(noteId, now) {
    const note = store.notes.get(noteId);
    if (note && !note.deletedAt) {
      store.putNote({ ...note, isSeed: false, updatedAt: now });
      this.dirtyNotes.add(noteId);
    }
  }

  #emitForOps(applied) {
    let folderChanged = false;
    let noteChanged = false;
    const touchedNoteIds = new Set();

    for (const item of applied) {
      const f = item.forward;
      if (f.type.startsWith('folder.')) folderChanged = true;
      if (f.type.startsWith('note.')) {
        noteChanged = true;
        const id = f.note?.id || f.id;
        if (id) touchedNoteIds.add(id);
      }
      if (f.type === 'block.create') {
        bus.emit('block:created', { block: f.block });
        touchedNoteIds.add(f.block.noteId);
      } else if (f.type === 'block.update') {
        const blk = f.entity;
        const reordered = f.patch && 'order' in f.patch && f.prevOrder !== blk.order;
        bus.emit(reordered ? 'block:reordered' : 'block:updated', { block: blk, patch: f.patch });
        touchedNoteIds.add(blk.noteId);
      } else if (f.type === 'block.delete') {
        bus.emit('block:deleted', { block: f.entity });
        touchedNoteIds.add(f.entity.noteId);
      } else if (f.type === 'block.restore') {
        bus.emit('block:created', { block: f.entity });
        touchedNoteIds.add(f.entity.noteId);
      }
    }

    if (folderChanged) bus.emit('folder:changed', {});
    if (noteChanged) bus.emit('note:changed', { noteIds: [...touchedNoteIds] });
  }
}

export const commands = new CommandManager();
