import { MEMORY_STORES, idbReq, runTx } from '../db.js';

let memSeq = 1;

export function extractAssetHashesFromBlock(block) {
  const hashes = new Set();
  if (!block || block.deletedAt) return hashes;

  const scan = (str) => {
    if (!str || !str.includes('data-asset')) return;
    const re = /data-asset=["']([a-zA-Z0-9_-]+)["']/g;
    let m;
    while ((m = re.exec(str))) {
      if (m[1]) hashes.add(m[1]);
    }
  };

  scan(block.html);
  scan(block.premise);
  scan(block.sideNote);
  if (Array.isArray(block.premises)) {
    for (const p of block.premises) scan(p?.html);
  }
  if (Array.isArray(block.sideNotes)) {
    for (const s of block.sideNotes) scan(s?.html);
  }
  return hashes;
}

function deleteByEntityKeyInTx(index, entityKey) {
  return new Promise((resolve, reject) => {
    const req = index.openCursor(IDBKeyRange.only(entityKey));
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (!cursor) {
        resolve();
        return;
      }
      cursor.delete();
      cursor.continue();
    };
    req.onerror = () => reject(req.error || new Error('Outbox cursor error'));
  });
}

export async function enqueueOutboxItems(items = []) {
  const deduped = new Map();
  for (const item of items) {
    if (!item || !item.entityType || !item.entityId) continue;
    const key = `${item.entityType}:${item.entityId}`;
    deduped.set(key, {
      entityKey: key,
      entityType: item.entityType,
      entityId: String(item.entityId),
      updatedAt: Number(item.updatedAt || Date.now()),
      queuedAt: Date.now()
    });
  }
  if (!deduped.size) return 0;

  await runTx(['outbox'], 'readwrite', async (tx) => {
    if (!tx) {
      for (const [key, row] of deduped) {
        for (const [seq, prev] of MEMORY_STORES.outbox.entries()) {
          if (prev.entityKey === key) MEMORY_STORES.outbox.delete(seq);
        }
        const seq = memSeq++;
        MEMORY_STORES.outbox.set(seq, { ...row, seq });
      }
      return;
    }

    const os = tx.objectStore('outbox');
    const idx = os.index('entityKey');
    for (const [key, row] of deduped) {
      await deleteByEntityKeyInTx(idx, key);
      os.add(row);
    }
  });

  return deduped.size;
}

export async function getPendingOutbox() {
  const rows = await runTx(['outbox'], 'readonly', async (tx) => {
    if (!tx) return [...MEMORY_STORES.outbox.values()];
    return idbReq(tx.objectStore('outbox').getAll());
  });
  rows.sort((a, b) => Number(a.seq || 0) - Number(b.seq || 0));
  return rows;
}

export async function getOutboxCount() {
  return runTx(['outbox'], 'readonly', async (tx) => {
    if (!tx) return MEMORY_STORES.outbox.size;
    return idbReq(tx.objectStore('outbox').count());
  });
}

export async function removeOutboxSeqs(seqs = []) {
  if (!seqs.length) return;
  await runTx(['outbox'], 'readwrite', async (tx) => {
    if (!tx) {
      for (const seq of seqs) MEMORY_STORES.outbox.delete(seq);
      return;
    }
    const os = tx.objectStore('outbox');
    for (const seq of seqs) os.delete(seq);
  });
}

export async function clearOutbox() {
  await runTx(['outbox'], 'readwrite', async (tx) => {
    if (!tx) {
      MEMORY_STORES.outbox.clear();
      return;
    }
    tx.objectStore('outbox').clear();
  });
}
