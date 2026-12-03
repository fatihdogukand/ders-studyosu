import { NE_DB_NAME, NE_DB_VERSION } from '../version.js';

let dbPromise = null;
let memoryFallback = false;

export const MEMORY_STORES = {
  folders: new Map(),
  notes: new Map(),
  blocks: new Map(),
  assets: new Map(),
  settings: new Map(),
  outbox: new Map(),
  meta: new Map()
};

export function idbReq(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IDB request failed'));
  });
}

export function openDb() {
  if (dbPromise) return dbPromise;

  if (typeof indexedDB === 'undefined') {
    memoryFallback = true;
    dbPromise = Promise.resolve(null);
    return dbPromise;
  }

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(NE_DB_NAME, NE_DB_VERSION);

      req.onupgradeneeded = (e) => {
        const db = e.target.result;

        if (!db.objectStoreNames.contains('folders')) {
          const s = db.createObjectStore('folders', { keyPath: 'id' });
          s.createIndex('parentId', 'parentId', { unique: false });
          s.createIndex('order', 'order', { unique: false });
          s.createIndex('updatedAt', 'updatedAt', { unique: false });
        }

        if (!db.objectStoreNames.contains('notes')) {
          const s = db.createObjectStore('notes', { keyPath: 'id' });
          s.createIndex('folderId', 'folderId', { unique: false });
          s.createIndex('updatedAt', 'updatedAt', { unique: false });
          s.createIndex('deletedAt', 'deletedAt', { unique: false });
        }

        if (!db.objectStoreNames.contains('blocks')) {
          const s = db.createObjectStore('blocks', { keyPath: 'id' });
          s.createIndex('noteId', 'noteId', { unique: false });
          s.createIndex('updatedAt', 'updatedAt', { unique: false });
          s.createIndex('deletedAt', 'deletedAt', { unique: false });
        }

        if (!db.objectStoreNames.contains('assets')) {
          const s = db.createObjectStore('assets', { keyPath: 'hash' });
          s.createIndex('bytes', 'bytes', { unique: false });
        }

        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains('outbox')) {
          const s = db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
          s.createIndex('entityKey', 'entityKey', { unique: false });
        }

        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        console.warn('[NE] IndexedDB açılamadı, bellek yedeği devrede:', req.error);
        memoryFallback = true;
        resolve(null);
      };
    } catch (err) {
      console.warn('[NE] IndexedDB erişim hatası, bellek yedeği devrede:', err);
      memoryFallback = true;
      resolve(null);
    }
  });

  return dbPromise;
}

export function isMemoryMode() {
  return memoryFallback;
}

export async function runTx(storeNames, mode, fn) {
  const db = await openDb();
  if (!db) {
    return fn(null);
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;
    let settled = false;

    tx.oncomplete = () => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };
    tx.onerror = () => {
      if (!settled) {
        settled = true;
        reject(tx.error || new Error('IDB transaction error'));
      }
    };
    tx.onabort = () => {
      if (!settled) {
        settled = true;
        reject(tx.error || new Error('IDB transaction aborted'));
      }
    };

    Promise.resolve(fn(tx))
      .then((val) => {
        result = val;
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          try { tx.abort(); } catch {}
          reject(err);
        }
      });
  });
}
