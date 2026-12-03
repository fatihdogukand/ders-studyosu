function foldTurkish(str) {
  return String(str || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/\u0307/g, '')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

function tokenize(folded) {
  return folded.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
}

const docs = new Map();       // docId -> { id, noteId, blockId, noteTitle, text, foldedTitle, foldedText, tokens }
const tokenIndex = new Map(); // token -> Set<docId>

function removeDoc(id) {
  const prev = docs.get(id);
  if (!prev) return;
  for (const tok of prev.tokens) {
    const bucket = tokenIndex.get(tok);
    if (!bucket) continue;
    bucket.delete(id);
    if (bucket.size === 0) tokenIndex.delete(tok);
  }
  docs.delete(id);
}

function upsertDoc(raw) {
  if (!raw || !raw.id) return;
  removeDoc(raw.id);

  const noteTitle = String(raw.noteTitle || 'Adsız Not');
  const text = String(raw.text || '');
  const foldedTitle = foldTurkish(noteTitle);
  const foldedText = foldTurkish(text);
  const tokens = new Set(tokenize(`${foldedTitle} ${foldedText}`));

  const doc = {
    id: raw.id,
    noteId: raw.noteId,
    blockId: raw.blockId,
    noteTitle,
    text,
    foldedTitle,
    foldedText,
    tokens
  };
  docs.set(doc.id, doc);

  for (const tok of tokens) {
    let bucket = tokenIndex.get(tok);
    if (!bucket) {
      bucket = new Set();
      tokenIndex.set(tok, bucket);
    }
    bucket.add(doc.id);
  }
}

function buildSnippet(text, foldedText, qFold) {
  if (!text) return '';
  const idx = foldedText.indexOf(qFold);
  if (idx < 0) {
    const firstTok = tokenize(qFold)[0];
    const tIdx = firstTok ? foldedText.indexOf(firstTok) : -1;
    if (tIdx < 0) return text.slice(0, 96);
    const start = Math.max(0, tIdx - 28);
    return (start > 0 ? '...' : '') + text.slice(start, start + 96) + (start + 96 < text.length ? '...' : '');
  }
  const start = Math.max(0, idx - 28);
  return (start > 0 ? '...' : '') + text.slice(start, start + 96) + (start + 96 < text.length ? '...' : '');
}

function runQuery(rawQuery, limit) {
  const t0 = performance.now();
  const qFold = foldTurkish((rawQuery || '').trim());
  if (!qFold) return { results: [], elapsedMs: 0 };

  const qTokens = tokenize(qFold);
  let candidates = null;

  if (qTokens.length > 0) {
    for (const qt of qTokens) {
      const matchedIds = new Set();
      for (const [tok, bucket] of tokenIndex.entries()) {
        if (tok.startsWith(qt)) {
          for (const docId of bucket) matchedIds.add(docId);
        }
      }
      if (candidates === null) {
        candidates = matchedIds;
      } else {
        const next = new Set();
        for (const id of candidates) {
          if (matchedIds.has(id)) next.add(id);
        }
        candidates = next;
      }
      if (candidates.size === 0) break;
    }
  }

  const scored = [];
  const seen = new Set();
  const evaluateDoc = (doc) => {
    if (!doc || seen.has(doc.id)) return;
    seen.add(doc.id);

    let score = 0;
    if (doc.foldedTitle.includes(qFold)) score += 45;
    if (doc.foldedText.includes(qFold)) score += 30;
    for (const qt of qTokens) {
      if (doc.foldedTitle.includes(qt)) score += 12;
      if (doc.foldedText.includes(qt)) score += 6;
    }
    if (score <= 0) return;

    scored.push({
      id: doc.id,
      noteId: doc.noteId,
      blockId: doc.blockId,
      noteTitle: doc.noteTitle,
      snippet: buildSnippet(doc.text, doc.foldedText, qFold),
      score
    });
  };

  if (candidates) {
    for (const id of candidates) evaluateDoc(docs.get(id));
  }

  // Fallback substring scan for short / non-prefix hits
  if (scored.length < limit) {
    for (const doc of docs.values()) {
      if (seen.has(doc.id)) continue;
      if (doc.foldedText.includes(qFold) || doc.foldedTitle.includes(qFold)) {
        evaluateDoc(doc);
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const elapsedMs = Math.round((performance.now() - t0) * 10) / 10;
  return { results: scored.slice(0, limit), elapsedMs };
}

self.addEventListener('message', (e) => {
  const msg = e.data || {};
  switch (msg.type) {
    case 'index:full': {
      docs.clear();
      tokenIndex.clear();
      const list = Array.isArray(msg.docs) ? msg.docs : [];
      for (const d of list) upsertDoc(d);
      break;
    }
    case 'index:upsert': {
      const list = Array.isArray(msg.docs) ? msg.docs : [];
      for (const d of list) upsertDoc(d);
      break;
    }
    case 'index:remove': {
      const ids = Array.isArray(msg.ids) ? msg.ids : [];
      for (const id of ids) removeDoc(id);
      break;
    }
    case 'query': {
      const out = runQuery(msg.query, msg.limit || 16);
      self.postMessage({ type: 'result', reqId: msg.reqId, ...out });
      break;
    }
    default:
      break;
  }
});
