import { dataUrlToAssetHash } from './assets.js';
import { flushEntities, putMeta } from './repos.js';

const LEGACY_IDB_NAME = 'SohbetOkuluMasterIDB';
const LEGACY_LS_KEY = 'ders_studyosu_db_v1';

const PIN_MAP = {
  red: 'red',
  yellow: 'amber',
  amber: 'amber',
  purple: 'purple'
};

function mapPin(pin) {
  if (!pin) return [];
  const mapped = PIN_MAP[String(pin).toLowerCase()];
  return mapped ? [mapped] : [];
}

function makeOrderKey(index) {
  const n = (index + 1).toString(36).padStart(4, '0');
  return `m${n}1`;
}

async function readLegacyIdbReadOnly() {
  if (typeof indexedDB === 'undefined') return null;

  if (typeof indexedDB.databases === 'function') {
    try {
      const list = await indexedDB.databases();
      const exists = list.some((item) => item && item.name === LEGACY_IDB_NAME);
      if (!exists) return null;
    } catch {
      return null;
    }
  } else {
    return null;
  }

  return new Promise((resolve) => {
    let abortedUpgrade = false;
    try {
      const req = indexedDB.open(LEGACY_IDB_NAME);
      req.onupgradeneeded = (e) => {
        abortedUpgrade = true;
        try {
          e.target.transaction.abort();
        } catch {}
      };
      req.onsuccess = (e) => {
        const db = e.target.result;
        if (abortedUpgrade || !db.objectStoreNames.contains('state')) {
          try { db.close(); } catch {}
          resolve(null);
          return;
        }
        try {
          const tx = db.transaction(['state'], 'readonly');
          const getReq = tx.objectStore('state').get('master_db');
          getReq.onsuccess = () => {
            const val = getReq.result || null;
            try { db.close(); } catch {}
            resolve(val);
          };
          getReq.onerror = () => {
            try { db.close(); } catch {}
            resolve(null);
          };
        } catch {
          try { db.close(); } catch {}
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLegacyLocalStorage() {
  try {
    const raw = localStorage.getItem(LEGACY_LS_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function detectLegacySources() {
  const [idbPayload, lsPayload] = await Promise.all([
    readLegacyIdbReadOnly(),
    Promise.resolve(readLegacyLocalStorage())
  ]);

  if (!idbPayload && !lsPayload) return null;
  if (idbPayload && !lsPayload) return { source: 'SohbetOkuluMasterIDB', payload: idbPayload };
  if (!idbPayload && lsPayload) return { source: 'localStorage', payload: lsPayload };

  const idbTs = Number(idbPayload.updatedAt || 0);
  const lsTs = Number(lsPayload.updatedAt || 0);
  return idbTs >= lsTs
    ? { source: 'SohbetOkuluMasterIDB', payload: idbPayload }
    : { source: 'localStorage', payload: lsPayload };
}

async function extractDataImagesToAssets(html, stats) {
  if (!html || !html.includes('data:image')) return html || '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const imgs = [...doc.querySelectorAll('img[src^="data:image"]')];
  if (!imgs.length) return html;

  for (const img of imgs) {
    const src = img.getAttribute('src');
    try {
      const hash = await dataUrlToAssetHash(src);
      if (hash) {
        img.setAttribute('data-asset', hash);
        img.removeAttribute('src');
        stats.assets += 1;
      }
    } catch {
      // Keep original src if extraction fails
    }
  }
  return doc.body.innerHTML;
}

export async function convertLegacyPayload(rawPayload) {
  // Accept Neon Edition native backup format directly
  if (rawPayload && rawPayload.format === 'sohbet-okulu-neon-v1') {
    const stats = { folders: 0, notes: 0, blocks: 0, assets: 0 };
    const folders = [];
    for (const f of Array.isArray(rawPayload.folders) ? rawPayload.folders : []) {
      if (!f || f.deletedAt) continue;
      folders.push({ ...f, deletedAt: null });
      stats.folders += 1;
    }
    const notes = [];
    for (const n of Array.isArray(rawPayload.notes) ? rawPayload.notes : []) {
      if (!n || n.deletedAt) continue;
      notes.push({ ...n, deletedAt: null });
      stats.notes += 1;
    }
    const blocks = [];
    for (const b of Array.isArray(rawPayload.blocks) ? rawPayload.blocks : []) {
      if (!b || b.deletedAt) continue;
      const cleanHtml = await extractDataImagesToAssets(b.html || '<p></p>', stats);
      const cleanPremises = [];
      for (const p of Array.isArray(b.premises) ? b.premises : []) {
        if (!p) continue;
        cleanPremises.push({ ...p, html: await extractDataImagesToAssets(p.html || '', stats) });
      }
      const cleanSides = [];
      for (const s of Array.isArray(b.sideNotes) ? b.sideNotes : []) {
        if (!s) continue;
        cleanSides.push({ ...s, html: await extractDataImagesToAssets(s.html || '', stats) });
      }
      blocks.push({
        ...b,
        html: cleanHtml,
        premises: Array.isArray(b.premises) ? cleanPremises : b.premises,
        sideNotes: Array.isArray(b.sideNotes) ? cleanSides : b.sideNotes,
        deletedAt: null
      });
      stats.blocks += 1;
    }
    return { folders, notes, blocks, stats };
  }

  const legacyDb = rawPayload;
  if (!legacyDb || !Array.isArray(legacyDb.notes)) {
    throw new Error('Geçerli Sohbet Okulu verisi bulunamadı.');
  }

  const deletedFolders = legacyDb.deletedFolderIds || {};
  const deletedNotes = legacyDb.deletedNoteIds || {};
  const stats = { folders: 0, notes: 0, blocks: 0, assets: 0 };

  const rawFolders = Array.isArray(legacyDb.folders) ? legacyDb.folders : [];
  const validFolderSet = new Set();
  const sortedFolders = [...rawFolders]
    .filter((f) => f && f.id && !deletedFolders[f.id])
    .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));

  const folders = sortedFolders.map((f, idx) => {
    validFolderSet.add(f.id);
    stats.folders += 1;
    return {
      id: f.id,
      name: f.name || 'Klasör',
      parentId: f.parentId && !deletedFolders[f.parentId] ? f.parentId : null,
      order: makeOrderKey(idx),
      pinned: Boolean(f.pinned),
      collapsedLocal: Boolean(f.collapsed),
      updatedAt: Number(f.updatedAt || Date.now()),
      deletedAt: null
    };
  });

  // Fix dangling parentId
  for (const f of folders) {
    if (f.parentId && !validFolderSet.has(f.parentId)) {
      f.parentId = null;
    }
  }

  const rawNotes = legacyDb.notes.filter((n) => n && n.id && !deletedNotes[n.id]);
  const notes = [];
  const blocks = [];

  for (let ni = 0; ni < rawNotes.length; ni += 1) {
    const n = rawNotes[ni];
    const folderId = n.isQuickPool ? null : (n.folderId && validFolderSet.has(n.folderId) ? n.folderId : null);
    const noteUpdated = Number(n.updatedAt || n.createdAt || Date.now());
    const rawBlocks = Array.isArray(n.blocks) ? n.blocks : [];

    notes.push({
      id: n.id,
      folderId,
      title: n.title || 'Adsız Not',
      order: makeOrderKey(ni),
      pinned: Boolean(n.pinned),
      tags: Array.isArray(n.tags) ? [...n.tags] : [],
      progressBlockId: n.progressBlockId || null,
      progressRatio: Number(n.progressRatio || 0),
      isQuickNote: Boolean(n.isQuickPool),
      isSeed: Boolean(n.isWelcomeSeed),
      updatedAt: noteUpdated,
      deletedAt: null
    });
    stats.notes += 1;

    for (let bi = 0; bi < rawBlocks.length; bi += 1) {
      const b = rawBlocks[bi];
      if (!b) continue;
      const cleanHtml = await extractDataImagesToAssets(b.html || '<p></p>', stats);

      const legacyPremises = Array.isArray(b.premises) ? b.premises : [];
      const premiseParts = [];
      const premisesArr = [];
      for (let pi = 0; pi < legacyPremises.length; pi += 1) {
        const pr = legacyPremises[pi];
        if (!pr) continue;
        const pHtml = await extractDataImagesToAssets(pr.html || '', stats);
        const mHtml = pr.mediaHtml ? await extractDataImagesToAssets(pr.mediaHtml, stats) : '';
        const combined = [pHtml, mHtml].filter(Boolean).join('<br>');
        if (combined) {
          premiseParts.push(combined);
          premisesArr.push({ id: pr.id || `prem_mig_${ni}_${bi}_${pi}`, html: combined });
        }
      }

      const legacySides = Array.isArray(b.sideNotes) ? b.sideNotes : [];
      const sideParts = [];
      const sideNotesArr = [];
      for (let si = 0; si < legacySides.length; si += 1) {
        const sn = legacySides[si];
        if (!sn) continue;
        const sHtml = await extractDataImagesToAssets(sn.html || '', stats);
        if (sHtml) {
          sideParts.push(sHtml);
          sideNotesArr.push({ id: sn.id || `side_mig_${ni}_${bi}_${si}`, html: sHtml });
        }
      }

      blocks.push({
        id: b.id || `blk_mig_${ni}_${bi}_${Date.now().toString(36)}`,
        noteId: n.id,
        order: makeOrderKey(bi),
        kind: b.role || 'card',
        html: cleanHtml,
        pins: mapPin(b.pin),
        premise: premiseParts.join('<hr>'),
        premises: premisesArr,
        sideNote: sideParts.join('<hr>'),
        sideNotes: sideNotesArr,
        pageBreak: Boolean(b.pageBreak),
        passed: Boolean(b.passed),
        updatedAt: noteUpdated,
        deletedAt: null
      });
      stats.blocks += 1;
    }
  }

  return { folders, notes, blocks, stats };
}

export async function persistMigratedData({ folders, notes, blocks }) {
  await flushEntities({ folders, notes, blocks });
  await putMeta('lastLegacyImportAt', Date.now());
}

export async function readLegacyJsonFile(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  return parsed && parsed.db ? parsed.db : parsed;
}
