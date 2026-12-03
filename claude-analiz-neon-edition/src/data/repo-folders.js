import { MEMORY_STORES, idbReq, runTx } from './db.js';

export async function getAllFolders() {
  return runTx(['folders'], 'readonly', async (tx) => {
    if (!tx) return [...MEMORY_STORES.folders.values()];
    return idbReq(tx.objectStore('folders').getAll());
  });
}

export async function putManyFolders(folders) {
  if (!folders.length) return;
  return runTx(['folders'], 'readwrite', async (tx) => {
    if (!tx) {
      for (const f of folders) MEMORY_STORES.folders.set(f.id, f);
      return;
    }
    const os = tx.objectStore('folders');
    for (const f of folders) os.put(f);
  });
}
