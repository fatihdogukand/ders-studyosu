import { MEMORY_STORES, idbReq, runTx } from './db.js';
import { getAllFolders, putManyFolders } from './repo-folders.js';
import { getAllNotes, putManyNotes } from './repo-notes.js';
import { getAllBlocks, getBlocksByNote, putManyBlocks } from './repo-blocks.js';

export { getAllFolders, putManyFolders, getAllNotes, putManyNotes, getAllBlocks, getBlocksByNote, putManyBlocks };

export async function getSettingAll() {
  return runTx(['settings'], 'readonly', async (tx) => {
    if (!tx) return [...MEMORY_STORES.settings.values()];
    return idbReq(tx.objectStore('settings').getAll());
  });
}

export async function putSetting(key, value) {
  const row = { key, value, updatedAt: Date.now() };
  return runTx(['settings'], 'readwrite', async (tx) => {
    if (!tx) {
      MEMORY_STORES.settings.set(key, row);
      return;
    }
    tx.objectStore('settings').put(row);
  });
}

export async function getMetaAll() {
  return runTx(['meta'], 'readonly', async (tx) => {
    if (!tx) return [...MEMORY_STORES.meta.values()];
    return idbReq(tx.objectStore('meta').getAll());
  });
}

export async function getMeta(key) {
  return runTx(['meta'], 'readonly', async (tx) => {
    if (!tx) return MEMORY_STORES.meta.get(key)?.value;
    const row = await idbReq(tx.objectStore('meta').get(key));
    return row ? row.value : undefined;
  });
}

export async function putMeta(key, value) {
  const row = { key, value, updatedAt: Date.now() };
  return runTx(['meta'], 'readwrite', async (tx) => {
    if (!tx) {
      MEMORY_STORES.meta.set(key, row);
      return;
    }
    tx.objectStore('meta').put(row);
  });
}

export async function loadInitialData() {
  const [folders, notes, blocks, settings, meta] = await Promise.all([
    getAllFolders(),
    getAllNotes(),
    getAllBlocks(),
    getSettingAll(),
    getMetaAll()
  ]);
  return { folders, notes, blocks, settings, meta };
}

export async function flushEntities({ folders = [], notes = [], blocks = [] } = {}) {
  const storeNames = [];
  if (folders.length) storeNames.push('folders');
  if (notes.length) storeNames.push('notes');
  if (blocks.length) storeNames.push('blocks');
  if (!storeNames.length) return 0;

  const t0 = performance.now();
  await runTx(storeNames, 'readwrite', async (tx) => {
    if (!tx) {
      for (const f of folders) MEMORY_STORES.folders.set(f.id, f);
      for (const n of notes) MEMORY_STORES.notes.set(n.id, n);
      for (const b of blocks) MEMORY_STORES.blocks.set(b.id, b);
      return;
    }
    if (folders.length) {
      const os = tx.objectStore('folders');
      for (const f of folders) os.put(f);
    }
    if (notes.length) {
      const os = tx.objectStore('notes');
      for (const n of notes) os.put(n);
    }
    if (blocks.length) {
      const os = tx.objectStore('blocks');
      for (const b of blocks) os.put(b);
    }
  });
  return Math.round((performance.now() - t0) * 10) / 10;
}

export async function deleteEntitiesFromIdb({ folderIds = [], noteIds = [], blockIds = [] } = {}) {
  const storeNames = [];
  if (folderIds.length) storeNames.push('folders');
  if (noteIds.length) storeNames.push('notes');
  if (blockIds.length) storeNames.push('blocks');
  if (!storeNames.length) return;

  await runTx(storeNames, 'readwrite', async (tx) => {
    if (!tx) {
      for (const id of folderIds) MEMORY_STORES.folders.delete(id);
      for (const id of noteIds) MEMORY_STORES.notes.delete(id);
      for (const id of blockIds) MEMORY_STORES.blocks.delete(id);
      return;
    }
    if (folderIds.length) {
      const os = tx.objectStore('folders');
      for (const id of folderIds) os.delete(id);
    }
    if (noteIds.length) {
      const os = tx.objectStore('notes');
      for (const id of noteIds) os.delete(id);
    }
    if (blockIds.length) {
      const os = tx.objectStore('blocks');
      for (const id of blockIds) os.delete(id);
    }
  });
}
