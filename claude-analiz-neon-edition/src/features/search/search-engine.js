import { store } from '../../core/store.js';
import { bus } from '../../core/bus.js';
import { idle } from '../../core/schedule.js';
import { foldTurkish, stripHtmlToText } from '../editor/html-clean.js';

let worker = null;
let reqSeq = 0;
const pending = new Map();
let fallbackDocs = new Map();
let initialized = false;

function buildBlockSearchText(blk) {
  const parts = [stripHtmlToText(blk.html || '')];
  if (Array.isArray(blk.premises)) {
    for (const p of blk.premises) {
      if (p?.html) parts.push(stripHtmlToText(p.html));
    }
  } else if (blk.premise) {
    parts.push(stripHtmlToText(blk.premise));
  }
  if (Array.isArray(blk.sideNotes)) {
    for (const s of blk.sideNotes) {
      if (s?.html) parts.push(stripHtmlToText(s.html));
    }
  } else if (blk.sideNote) {
    parts.push(stripHtmlToText(blk.sideNote));
  }
  return parts.filter(Boolean).join(' · ');
}

function blockToDoc(blk) {
  if (!blk || blk.deletedAt) return null;
  const note = store.notes.get(blk.noteId);
  if (!note || note.deletedAt) return null;
  return {
    id: blk.id,
    noteId: note.id,
    blockId: blk.id,
    noteTitle: note.title || 'Adsız Not',
    text: buildBlockSearchText(blk)
  };
}

function fallbackSearch(query, limit) {
  const t0 = performance.now();
  const q = foldTurkish(query.trim());
  if (!q) return { results: [], elapsedMs: 0 };

  const out = [];
  for (const doc of fallbackDocs.values()) {
    const ft = foldTurkish(doc.text);
    const ftitle = foldTurkish(doc.noteTitle);
    const idx = ft.indexOf(q);
    const inTitle = ftitle.includes(q);
    if (idx < 0 && !inTitle) continue;
    const start = Math.max(0, (idx >= 0 ? idx : 0) - 24);
    out.push({
      id: doc.id,
      noteId: doc.noteId,
      blockId: doc.blockId,
      noteTitle: doc.noteTitle,
      snippet: (start > 0 ? '...' : '') + doc.text.slice(start, start + 92),
      score: (inTitle ? 40 : 0) + (idx >= 0 ? 20 : 0)
    });
  }
  out.sort((a, b) => b.score - a.score);
  return { results: out.slice(0, limit), elapsedMs: Math.round((performance.now() - t0) * 10) / 10 };
}

function ensureWorker() {
  if (worker || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('../../../workers/search.worker.js', import.meta.url));
    worker.addEventListener('message', (e) => {
      const msg = e.data;
      if (msg?.type !== 'result') return;
      const resolver = pending.get(msg.reqId);
      if (resolver) {
        pending.delete(msg.reqId);
        resolver({ results: msg.results || [], elapsedMs: msg.elapsedMs || 0 });
      }
    });
    worker.addEventListener('error', () => {
      worker = null;
      for (const [, res] of pending) res({ results: [], elapsedMs: 0 });
      pending.clear();
    });
  } catch {
    worker = null;
  }
  return worker;
}

function pushFullIndex() {
  const docs = [];
  fallbackDocs.clear();
  for (const blk of store.blocks.values()) {
    const doc = blockToDoc(blk);
    if (!doc) continue;
    docs.push(doc);
    fallbackDocs.set(doc.id, doc);
  }
  const w = ensureWorker();
  if (w) w.postMessage({ type: 'index:full', docs });
}

function upsertBlockDoc(blk) {
  const doc = blockToDoc(blk);
  if (!doc) {
    removeBlockDocs([blk?.id].filter(Boolean));
    return;
  }
  fallbackDocs.set(doc.id, doc);
  if (worker) worker.postMessage({ type: 'index:upsert', docs: [doc] });
}

function removeBlockDocs(ids) {
  if (!ids.length) return;
  for (const id of ids) fallbackDocs.delete(id);
  if (worker) worker.postMessage({ type: 'index:remove', ids });
}

export function initSearchIndex() {
  if (initialized) return;
  initialized = true;

  idle(() => pushFullIndex(), 400);

  bus.on('block:created', ({ block }) => {
    if (block) upsertBlockDoc(block);
  });
  bus.on('block:updated', ({ block }) => {
    if (block) upsertBlockDoc(block);
  });
  bus.on('block:deleted', ({ block }) => {
    if (block?.id) removeBlockDocs([block.id]);
  });
  bus.on('note:changed', ({ noteIds } = {}) => {
    if (!Array.isArray(noteIds) || !noteIds.length) {
      pushFullIndex();
      return;
    }
    const upsert = [];
    const remove = [];
    for (const nId of noteIds) {
      const note = store.notes.get(nId);
      const idSet = store.noteBlocksIndex.get(nId);
      if (!idSet) continue;
      for (const blkId of idSet) {
        const blk = store.blocks.get(blkId);
        if (!note || note.deletedAt || !blk || blk.deletedAt) {
          remove.push(blkId);
          fallbackDocs.delete(blkId);
        } else {
          const doc = blockToDoc(blk);
          if (doc) {
            upsert.push(doc);
            fallbackDocs.set(doc.id, doc);
          }
        }
      }
    }
    if (worker) {
      if (upsert.length) worker.postMessage({ type: 'index:upsert', docs: upsert });
      if (remove.length) worker.postMessage({ type: 'index:remove', ids: remove });
    }
  });
  bus.on('cloud:reconciled', () => {
    idle(() => pushFullIndex(), 200);
  });
}

export function searchGlobal(query, limit = 16) {
  const q = String(query || '').trim();
  if (!q) return Promise.resolve({ results: [], elapsedMs: 0 });

  const w = ensureWorker();
  if (!w) return Promise.resolve(fallbackSearch(q, limit));

  reqSeq += 1;
  const id = reqSeq;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        resolve(fallbackSearch(q, limit));
      }
    }, 500);
    pending.set(id, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
    w.postMessage({ type: 'query', reqId: id, query: q, limit });
  });
}
