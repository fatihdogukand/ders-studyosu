import { MEMORY_STORES, idbReq, runTx } from './db.js';

export async function getAllNotes() {
  return runTx(['notes'], 'readonly', async (tx) => {
    if (!tx) return [...MEMORY_STORES.notes.values()];
    return idbReq(tx.objectStore('notes').getAll());
  });
}

export async function putManyNotes(notes) {
  if (!notes.length) return;
  return runTx(['notes'], 'readwrite', async (tx) => {
    if (!tx) {
      for (const n of notes) MEMORY_STORES.notes.set(n.id, n);
      return;
    }
    const os = tx.objectStore('notes');
    for (const n of notes) os.put(n);
  });
}
