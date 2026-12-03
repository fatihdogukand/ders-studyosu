import { MEMORY_STORES, idbReq, runTx } from './db.js';

export async function getAllBlocks() {
  return runTx(['blocks'], 'readonly', async (tx) => {
    if (!tx) return [...MEMORY_STORES.blocks.values()];
    return idbReq(tx.objectStore('blocks').getAll());
  });
}

export async function getBlocksByNote(noteId) {
  return runTx(['blocks'], 'readonly', async (tx) => {
    if (!tx) {
      return [...MEMORY_STORES.blocks.values()].filter((b) => b.noteId === noteId);
    }
    const idx = tx.objectStore('blocks').index('noteId');
    return idbReq(idx.getAll(noteId));
  });
}

export async function putManyBlocks(blocks) {
  if (!blocks.length) return;
  return runTx(['blocks'], 'readwrite', async (tx) => {
    if (!tx) {
      for (const b of blocks) MEMORY_STORES.blocks.set(b.id, b);
      return;
    }
    const os = tx.objectStore('blocks');
    for (const b of blocks) os.put(b);
  });
}
