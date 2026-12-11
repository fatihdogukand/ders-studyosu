import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  collection,
  getDoc,
  getDocs,
  getDocsFromServer,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  onSnapshot,
  enableIndexedDbPersistence
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCNEL-GtoKv_0QX-6l7JWyE9WH0KjCE0tY",
  authDomain: "ders-studyosu.firebaseapp.com",
  projectId: "ders-studyosu",
  storageBucket: "ders-studyosu.firebasestorage.app",
  messagingSenderId: "868020492973",
  appId: "1:868020492973:web:2f080ca4be4ab38b258424",
  measurementId: "G-578FSXW1NM"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const dbCloud = getFirestore(app);
enableIndexedDbPersistence(dbCloud).catch(() => {});

const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/drive.file');

const OWNER_ADMIN_UID = 'HdgIuerxCehDTxrPrEoDaZuQBXc2';
let currentUser = null;
let driveToken = sessionStorage.getItem('drive_token') || null;
let unsubDataCol = null;
let isApplyingRemote = false;
let syncDebounceTimer = null;
let isMigratingLegacy = false;
let hasInitialServerSnapshot = false;

const POWER_PROFILE_STORAGE_KEY = 'sohbet_okulu_power_profile';
const VALID_POWER_PROFILES = new Set(['saver', 'auto', 'active']);
const AUTO_BG_PAUSE_MS = 45000;
const AUTO_IDLE_PAUSE_MS = 10 * 60 * 1000;

function readStoredPowerProfile() {
  try {
    const v = String(localStorage.getItem(POWER_PROFILE_STORAGE_KEY) || 'auto').trim();
    return VALID_POWER_PROFILES.has(v) ? v : 'auto';
  } catch (_) {
    return 'auto';
  }
}

let cloudPowerProfile = readStoredPowerProfile();
let cloudPowerState = 'DETACHED'; // DETACHED | LIVE_SUBSCRIBED | PAUSED_POWER_SAVER | PAUSED_IDLE | ONE_SHOT_SYNCING
let autoBgPauseTimer = null;
let autoIdlePauseTimer = null;
let isOneShotSyncing = false;
let lastUserActivityTouch = 0;

function isOwnerAccount() {
  return Boolean(currentUser && currentUser.uid === OWNER_ADMIN_UID);
}
window.isCloudOwnerAccount = isOwnerAccount;

const lastSyncedNoteHashes = new Map();
const lastCheckedNoteStamps = new Map();
const lastObservedNoteStamps = new Map();
let lastSyncedMetaHash = '';

/* ==========================================================================
   İÇERİK-ADRESLİ GÖRSEL BULUT SENKRONU (users/{uid}/assets)
   ========================================================================== */
const ASSET_CHUNK_CHARS = 550000;
const CLOUD_UPLOADED_ASSETS_KEY = 'cloud_uploaded_assets';
const PENDING_SYNC_IDB_KEY = 'pending_sync';
const PENDING_SYNC_LS_FALLBACK = 'so_pending_sync_v1';

let uploadedAssetHashesCache = null;
const inFlightAssetUploads = new Map();
const inFlightAssetDownloads = new Map();

async function getUploadedAssetSet() {
  if (uploadedAssetHashesCache) return uploadedAssetHashesCache;
  try {
    const saved = typeof window.idbGetStateKey === 'function'
      ? await window.idbGetStateKey(CLOUD_UPLOADED_ASSETS_KEY)
      : null;
    uploadedAssetHashesCache = new Set(Array.isArray(saved) ? saved : []);
  } catch (_) {
    uploadedAssetHashesCache = new Set();
  }
  return uploadedAssetHashesCache;
}

async function markAssetUploaded(hash) {
  if (!hash) return;
  const set = await getUploadedAssetSet();
  if (set.has(hash)) return;
  set.add(hash);
  try {
    if (typeof window.idbSetStateKey === 'function') {
      await window.idbSetStateKey(CLOUD_UPLOADED_ASSETS_KEY, [...set].slice(-2000));
    }
  } catch (_) {}
}

async function uploadAssetIfNeeded(uid, hash) {
  if (!hash || !uid || !window.soAssets) return false;
  const set = await getUploadedAssetSet();
  if (set.has(hash)) return true;
  if (inFlightAssetUploads.has(hash)) return inFlightAssetUploads.get(hash);

  const task = (async () => {
    const row = await window.soAssets.getAssetRecord(hash);
    if (!row || !row.blob) return false;

    const assetsCol = collection(dbCloud, 'users', uid, 'assets');
    const headerRef = doc(assetsCol, hash);
    const existing = await getDoc(headerRef);
    if (existing.exists()) {
      await markAssetUploaded(hash);
      return true;
    }

    const urlStr = await window.soAssets.blobToDataUrl(row.blob);
    const baseMeta = {
      hash,
      mime: row.mime || row.blob.type || 'image/jpeg',
      width: Number(row.width || 0),
      height: Number(row.height || 0),
      bytes: Number(row.bytes || row.blob.size || 0),
      createdAt: Number(row.createdAt || Date.now())
    };

    if (urlStr.length <= ASSET_CHUNK_CHARS) {
      await setDoc(headerRef, {
        ...baseMeta,
        chunkCount: 0,
        contentStr: urlStr
      });
    } else {
      const chunks = [];
      for (let i = 0; i < urlStr.length; i += ASSET_CHUNK_CHARS) {
        chunks.push(urlStr.slice(i, i + ASSET_CHUNK_CHARS));
      }
      const batch = writeBatch(dbCloud);
      batch.set(headerRef, { ...baseMeta, chunkCount: chunks.length });
      chunks.forEach((chunkStr, idx) => {
        batch.set(doc(assetsCol, `${hash}_c${idx}`), {
          assetHash: hash,
          chunkIndex: idx,
          contentStr: chunkStr
        });
      });
      await batch.commit();
    }

    await markAssetUploaded(hash);
    return true;
  })();

  inFlightAssetUploads.set(hash, task);
  try {
    return await task;
  } finally {
    inFlightAssetUploads.delete(hash);
  }
}

async function downloadAssetIfMissing(uid, hash) {
  if (!hash || !uid || !window.soAssets) return false;
  const existingLocal = await window.soAssets.getAssetRecord(hash);
  if (existingLocal && existingLocal.blob) return true;
  if (inFlightAssetDownloads.has(hash)) return inFlightAssetDownloads.get(hash);

  const task = (async () => {
    const assetsCol = collection(dbCloud, 'users', uid, 'assets');
    const headerSnap = await getDoc(doc(assetsCol, hash));
    if (!headerSnap.exists()) return false;

    const info = headerSnap.data();
    let fullUrl = info.contentStr || '';
    const chunkCount = Number(info.chunkCount || 0);

    if (!fullUrl && chunkCount > 0) {
      const chunkPromises = [];
      for (let i = 0; i < chunkCount; i++) {
        chunkPromises.push(getDoc(doc(assetsCol, `${hash}_c${i}`)));
      }
      const snaps = await Promise.all(chunkPromises);
      const parts = [];
      for (const s of snaps) {
        if (!s.exists()) return false;
        parts.push(s.data()?.contentStr || '');
      }
      fullUrl = parts.join('');
    }

    if (!fullUrl) return false;
    const blob = window.soAssets.dataUrlToBlob(fullUrl);
    if (!blob) return false;

    await window.soAssets.putAssetRecordWithHash(hash, blob, {
      mime: info.mime || blob.type,
      width: info.width,
      height: info.height,
      createdAt: info.createdAt
    });
    await markAssetUploaded(hash);
    window.hydrateAssetHashInDom?.(hash);
    return true;
  })();

  inFlightAssetDownloads.set(hash, task);
  try {
    return await task;
  } finally {
    inFlightAssetDownloads.delete(hash);
  }
}

window.downloadCloudAssetIfMissing = (hash) => {
  if (!currentUser || !hash) return Promise.resolve(false);
  return downloadAssetIfMissing(currentUser.uid, hash);
};

async function uploadAssetsForNote(uid, note) {
  if (!uid || !note || typeof window.extractAssetHashesFromNote !== 'function') return;
  const hashes = [...window.extractAssetHashesFromNote(note)];
  if (!hashes.length) return;
  const CONCURRENCY = 4;
  for (let i = 0; i < hashes.length; i += CONCURRENCY) {
    const slice = hashes.slice(i, i + CONCURRENCY);
    await Promise.all(slice.map((h) => uploadAssetIfNeeded(uid, h)));
  }
}

async function ensureLocalAssetsForNotes(uid, notes, priorityNoteId = null) {
  if (!uid || !Array.isArray(notes) || !notes.length || typeof window.extractAssetHashesFromNote !== 'function') return;
  const ordered = priorityNoteId
    ? [...notes].sort((a, b) => (a?.id === priorityNoteId ? -1 : (b?.id === priorityNoteId ? 1 : 0)))
    : notes;
  const needed = new Set();
  for (const n of ordered) {
    for (const h of window.extractAssetHashesFromNote(n)) needed.add(h);
  }
  if (!needed.size) return;
  const list = [...needed];
  const CONCURRENCY = 4;
  for (let i = 0; i < list.length; i += CONCURRENCY) {
    const slice = list.slice(i, i + CONCURRENCY);
    await Promise.all(slice.map((h) => downloadAssetIfMissing(uid, h).catch(() => false)));
  }
}

/* ==========================================================================
   ÇEVRİMDIŞI SENKRON KUYRUĞU (IndexedDB state -> pending_sync)
   ========================================================================== */
let pendingSyncQueue = { noteIds: [], deletedNoteIds: [], metaDirty: false, updatedAt: 0 };
let pendingSyncLoaded = false;
let pendingSyncSaveTimer = null;
let isDrainingPendingQueue = false;

function computeFastNoteStamp(note) {
  if (!note) return '';
  const trailSig = Array.isArray(note.folderTrail)
    ? note.folderTrail.map(t => `${t.id}:${t.name}:${t.parentId || ''}:${t.order ?? ''}`).join('>')
    : '';
  return `${note.updatedAt || 0}|${note.folderId || ''}|${note.pinned ? 1 : 0}|${note.order ?? ''}|${note.title || ''}|${note.progressBlockId || ''}|${note.progressRatio || 0}|${(note.blocks || []).length}|${trailSig}`;
}

function normalizePendingQueue(raw) {
  const noteIds = Array.isArray(raw?.noteIds) ? [...new Set(raw.noteIds.filter(Boolean).map(String))] : [];
  const deletedNoteIds = Array.isArray(raw?.deletedNoteIds) ? [...new Set(raw.deletedNoteIds.filter(Boolean).map(String))] : [];
  return {
    noteIds,
    deletedNoteIds,
    metaDirty: Boolean(raw?.metaDirty),
    updatedAt: Number(raw?.updatedAt || 0)
  };
}

async function loadPendingSyncQueue() {
  if (pendingSyncLoaded) return pendingSyncQueue;
  let stored = null;
  try {
    if (typeof window.idbGetStateKey === 'function') {
      stored = await window.idbGetStateKey(PENDING_SYNC_IDB_KEY);
    }
  } catch (_) {}
  if (!stored) {
    try {
      const rawLs = localStorage.getItem(PENDING_SYNC_LS_FALLBACK);
      if (rawLs) stored = JSON.parse(rawLs);
    } catch (_) {}
  }
  if (stored && typeof stored === 'object') {
    const loaded = normalizePendingQueue(stored);
    pendingSyncQueue = {
      noteIds: [...new Set([...loaded.noteIds, ...pendingSyncQueue.noteIds])],
      deletedNoteIds: [...new Set([...loaded.deletedNoteIds, ...pendingSyncQueue.deletedNoteIds])],
      metaDirty: Boolean(loaded.metaDirty || pendingSyncQueue.metaDirty),
      updatedAt: Math.max(loaded.updatedAt, pendingSyncQueue.updatedAt)
    };
  }
  pendingSyncLoaded = true;
  return pendingSyncQueue;
}

async function persistPendingSyncQueueNow() {
  if (pendingSyncSaveTimer) {
    clearTimeout(pendingSyncSaveTimer);
    pendingSyncSaveTimer = null;
  }
  const snapshot = normalizePendingQueue(pendingSyncQueue);
  pendingSyncQueue = snapshot;
  try {
    if (typeof window.idbSetStateKey === 'function') {
      await window.idbSetStateKey(PENDING_SYNC_IDB_KEY, snapshot);
    }
  } catch (_) {}
  try {
    if (snapshot.noteIds.length || snapshot.deletedNoteIds.length || snapshot.metaDirty) {
      localStorage.setItem(PENDING_SYNC_LS_FALLBACK, JSON.stringify(snapshot));
    } else {
      localStorage.removeItem(PENDING_SYNC_LS_FALLBACK);
    }
  } catch (_) {}
}

function schedulePersistPendingSyncQueue() {
  if (pendingSyncSaveTimer) clearTimeout(pendingSyncSaveTimer);
  pendingSyncSaveTimer = setTimeout(() => { persistPendingSyncQueueNow(); }, 120);
}

function enqueuePendingNoteId(noteId) {
  if (!noteId) return;
  const id = String(noteId);
  if (!pendingSyncQueue.noteIds.includes(id)) pendingSyncQueue.noteIds.push(id);
  pendingSyncQueue.deletedNoteIds = pendingSyncQueue.deletedNoteIds.filter(d => d !== id);
  pendingSyncQueue.metaDirty = true;
  pendingSyncQueue.updatedAt = Date.now();
}

function enqueuePendingDeletedNoteId(noteId) {
  if (!noteId) return;
  const id = String(noteId);
  if (!pendingSyncQueue.deletedNoteIds.includes(id)) pendingSyncQueue.deletedNoteIds.push(id);
  pendingSyncQueue.noteIds = pendingSyncQueue.noteIds.filter(n => n !== id);
  pendingSyncQueue.metaDirty = true;
  pendingSyncQueue.updatedAt = Date.now();
}

let observedStampsInitialized = false;

function recordLocalChangesToPendingQueue(localDb) {
  if (!localDb || !Array.isArray(localDb.notes)) return;
  const currentIds = new Set();
  const now = Date.now();
  for (const note of localDb.notes) {
    if (!note || !note.id) continue;
    currentIds.add(note.id);
    const stamp = computeFastNoteStamp(note);
    if (!observedStampsInitialized) {
      lastObservedNoteStamps.set(note.id, stamp);
      if (note.id === localDb.activeNoteId || (now - Number(note.updatedAt || 0)) < 15000) {
        enqueuePendingNoteId(note.id);
      }
    } else if (lastObservedNoteStamps.get(note.id) !== stamp) {
      lastObservedNoteStamps.set(note.id, stamp);
      enqueuePendingNoteId(note.id);
    }
  }
  observedStampsInitialized = true;
  for (const [delId] of Object.entries(localDb.deletedNoteIds || {})) {
    if (delId && !currentIds.has(delId)) {
      lastObservedNoteStamps.delete(delId);
      if (!pendingSyncQueue.deletedNoteIds.includes(delId)) {
        enqueuePendingDeletedNoteId(delId);
      }
    }
  }
  pendingSyncQueue.metaDirty = true;
  pendingSyncQueue.updatedAt = now;
  schedulePersistPendingSyncQueue();
  notifyCloudPowerState();
}

function snapshotObservedStamps(localDb) {
  if (!localDb || !Array.isArray(localDb.notes)) return;
  lastObservedNoteStamps.clear();
  for (const note of localDb.notes) {
    if (note && note.id) lastObservedNoteStamps.set(note.id, computeFastNoteStamp(note));
  }
  observedStampsInitialized = true;
}

window.getPendingSyncCount = () => {
  const noteOps = (pendingSyncQueue.noteIds?.length || 0) + (pendingSyncQueue.deletedNoteIds?.length || 0);
  if (noteOps > 0) return noteOps;
  return pendingSyncQueue.metaDirty ? 1 : 0;
};

function getCloudPowerStateSnapshot() {
  return {
    profile: cloudPowerProfile,
    state: cloudPowerState,
    pendingCount: window.getPendingSyncCount(),
    isSignedIn: Boolean(currentUser),
    isOnline: navigator.onLine,
    hasInitialServerSnapshot: Boolean(hasInitialServerSnapshot)
  };
}
window.getCloudPowerState = getCloudPowerStateSnapshot;

function notifyCloudPowerState() {
  try {
    window.onCloudPowerStateChange?.(getCloudPowerStateSnapshot());
  } catch (_) {}
}

function initPendingSyncOnReady() {
  const start = async () => {
    const initialDb = typeof window.waitForAppDbReady === 'function'
      ? await window.waitForAppDbReady()
      : window.getAppDb?.();
    await loadPendingSyncQueue();
    if (!observedStampsInitialized) snapshotObservedStamps(initialDb);
    notifyCloudPowerState();
  };
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', () => { start().catch(() => {}); }, { once: true });
  } else {
    start().catch(() => {});
  }
}
initPendingSyncOnReady();

window.addEventListener('pagehide', () => {
  if (pendingSyncSaveTimer) persistPendingSyncQueueNow();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && pendingSyncSaveTimer) persistPendingSyncQueueNow();
});

function isSeedWelcomeNote(note) {
  if (!note) return false;
  if (note.isWelcomeSeed) return true;
  return note.title === 'Sohbet Okulu · Ders Çalışma Stüdyosu'
    && Array.isArray(note.blocks)
    && note.blocks.length === 1
    && note.blocks[0]?.id === 'blk_1';
}

function isSeedOnlyDb(database) {
  const notes = Array.isArray(database?.notes) ? database.notes : [];
  return notes.length === 0 || (notes.length === 1 && isSeedWelcomeNote(notes[0]));
}

function isPlaceholderFolderName(name) {
  return /^Kurtarılan Klasör\s*\d*$/i.test(String(name || '').trim());
}

function mergeDeletedFoldersMap(...maps) {
  const merged = {};
  for (const m of maps) {
    if (!m || typeof m !== 'object') continue;
    for (const [id, ts] of Object.entries(m)) {
      const n = Number(ts || 0);
      if (id && n > (merged[id] || 0)) merged[id] = n;
    }
  }
  const keys = Object.keys(merged);
  if (keys.length > 120) {
    keys.sort((a, b) => merged[b] - merged[a]).slice(120).forEach(k => delete merged[k]);
  }
  return merged;
}

function reconcileFolders({
  localFolders = [],
  remoteFolders = [],
  legacyFolders = [],
  notes = [],
  localFoldersTs = 0,
  remoteFoldersTs = 0,
  deletedFolderIds = {},
  localWasSeedOnly = false
}) {
  const deletedMap = mergeDeletedFoldersMap(deletedFolderIds);
  const localCollapsedById = new Map();
  (localFolders || []).forEach(f => {
    if (f && f.id) localCollapsedById.set(f.id, Boolean(f.collapsed));
  });

  const remoteList = Array.isArray(remoteFolders) ? remoteFolders : [];
  const localList = Array.isArray(localFolders) ? localFolders : [];
  const remoteWins = Boolean(localWasSeedOnly) || (remoteList.length > 0 && Number(remoteFoldersTs || 0) > Number(localFoldersTs || 0));

  const fMap = new Map();
  const isDeletedAt = (id, itemTs) => {
    const delTs = deletedMap[id] || 0;
    if (!delTs) return false;
    return delTs >= Number(itemTs || 0);
  };

  const applyFolder = (f, listTs, { allowOverwrite = true, keepLocalCollapse = true } = {}) => {
    if (!f || !f.id) return;
    const itemTs = Number(f.updatedAt || listTs || 0);
    if (isDeletedAt(f.id, itemTs)) return;

    const prev = fMap.get(f.id);
    const fIsPh = isPlaceholderFolderName(f.name);
    const prevIsPh = isPlaceholderFolderName(prev?.name);

    if (prev) {
      const resolvedCollapsed = keepLocalCollapse && localCollapsedById.has(f.id)
        ? localCollapsedById.get(f.id)
        : (typeof f.collapsed === 'boolean' ? f.collapsed : Boolean(prev.collapsed));

      if (!allowOverwrite) {
        if (prevIsPh && !fIsPh) {
          fMap.set(f.id, {
            ...prev,
            name: f.name,
            parentId: f.parentId !== undefined ? (f.parentId || null) : (prev.parentId || null),
            order: Number.isFinite(Number(f.order)) ? Number(f.order) : prev.order,
            pinned: typeof f.pinned === 'boolean' ? f.pinned : Boolean(prev.pinned),
            collapsed: resolvedCollapsed
          });
        }
        return;
      }
      if (!prevIsPh && fIsPh) {
        fMap.set(f.id, { ...prev, collapsed: resolvedCollapsed });
        return;
      }
      fMap.set(f.id, {
        ...prev,
        ...f,
        parentId: f.parentId || null,
        order: Number.isFinite(Number(f.order)) ? Number(f.order) : (prev.order ?? 0),
        pinned: Boolean(f.pinned),
        updatedAt: Math.max(Number(prev.updatedAt || 0), itemTs),
        collapsed: resolvedCollapsed
      });
      return;
    }

    fMap.set(f.id, {
      ...f,
      parentId: f.parentId || null,
      order: Number.isFinite(Number(f.order)) ? Number(f.order) : fMap.size,
      pinned: Boolean(f.pinned),
      updatedAt: itemTs,
      collapsed: keepLocalCollapse && localCollapsedById.has(f.id) ? localCollapsedById.get(f.id) : Boolean(f.collapsed)
    });
  };

  if (remoteWins) {
    remoteList.forEach(f => applyFolder(f, remoteFoldersTs, { allowOverwrite: true, keepLocalCollapse: true }));
    // Yerelde çevrimdışı oluşturulmuş/güncellenmiş daha yeni klasörleri koru
    localList.forEach(f => {
      const fTs = Number(f?.updatedAt || 0);
      if (f && f.id && (!fMap.has(f.id) || fTs > Number(remoteFoldersTs || 0))) {
        applyFolder(f, localFoldersTs, { allowOverwrite: fTs > Number(remoteFoldersTs || 0), keepLocalCollapse: true });
      }
    });
  } else {
    localList.forEach(f => applyFolder(f, localFoldersTs, { allowOverwrite: true, keepLocalCollapse: true }));
    remoteList.forEach(f => {
      const fTs = Number(f?.updatedAt || remoteFoldersTs || 0);
      const existing = fMap.get(f?.id);
      const newerRemote = existing && Number(f?.updatedAt || 0) > Number(existing.updatedAt || 0);
      applyFolder(f, remoteFoldersTs, { allowOverwrite: Boolean(newerRemote), keepLocalCollapse: true });
      if (!existing && f && f.id && isDeletedAt(f.id, fTs)) {
        fMap.delete(f.id);
      }
    });
  }

  // Eksik veya "Kurtarılan Klasör" yer tutucusu olan klasörleri legacyMain ve note.folderTrail üzerinden onar (silinmişleri diriltmeden)
  (Array.isArray(legacyFolders) ? legacyFolders : []).forEach(f => applyFolder(f, 0, { allowOverwrite: false, keepLocalCollapse: true }));
  for (const n of (notes || [])) {
    if (Array.isArray(n?.folderTrail)) {
      n.folderTrail.forEach(tf => applyFolder(tf, n.updatedAt || 0, { allowOverwrite: false, keepLocalCollapse: true }));
    }
  }

  // Döngü (cycle) ve öksüz parentId temizliği
  const result = [...fMap.values()];
  const byId = new Map(result.map(f => [f.id, f]));
  result.forEach(f => {
    if (f.parentId && (!byId.has(f.parentId) || f.parentId === f.id)) {
      f.parentId = null;
      return;
    }
    const visited = new Set([f.id]);
    let cur = f.parentId ? byId.get(f.parentId) : null;
    while (cur) {
      if (visited.has(cur.id)) {
        f.parentId = null;
        break;
      }
      visited.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : null;
    }
  });

  return { folders: result, deletedFolderIds: deletedMap };
}

function mergeFoldersSafely(notes, ...folderLists) {
  return reconcileFolders({
    localFolders: folderLists[folderLists.length - 1] || [],
    remoteFolders: folderLists[folderLists.length - 2] || [],
    legacyFolders: folderLists.length >= 3 ? folderLists[0] : [],
    notes,
    localWasSeedOnly: false
  }).folders;
}

getRedirectResult(auth).then((res) => {
  const cred = res ? GoogleAuthProvider.credentialFromResult(res) : null;
  if (cred?.accessToken) {
    driveToken = cred.accessToken;
    sessionStorage.setItem('drive_token', driveToken);
  }
}).catch(() => {});

function fastHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + '_' + str.length;
}

function notifyCloudUI(msg) {
  if (typeof window.showLocalNotice === 'function') window.showLocalNotice(msg, { durationMs: 3800 });
  else if (typeof window.onCloudSyncStatus === 'function') window.onCloudSyncStatus({ type: 'info', message: msg });
}

async function loginWithGoogle() {
  try {
    const res = await signInWithPopup(auth, provider);
    const cred = GoogleAuthProvider.credentialFromResult(res);
    if (cred?.accessToken) {
      driveToken = cred.accessToken;
      sessionStorage.setItem('drive_token', driveToken);
    }
  } catch (e) {
    const code = e?.code || '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      try {
        await signInWithRedirect(auth, provider);
        return;
      } catch (re) {
        notifyCloudUI('Yönlendirme giriş hatası: ' + re.message);
        return;
      }
    }
    if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
      notifyCloudUI('Giriş hatası: ' + e.message);
    }
  }
}

function logoutGoogle() {
  const doSignOut = async () => {
    await signOut(auth);
    sessionStorage.removeItem('drive_token');
    window.setAuthUserUI?.(null);
  };
  if (typeof window.openContextualConfirm === 'function') {
    window.openContextualConfirm('Google hesabınızdan çıkış yapılsın mı?', {
      confirmText: 'Çıkış Yap',
      danger: false,
      anchorEl: document.getElementById('googleAuthBtn'),
      onConfirm: doSignOut
    });
  } else {
    doSignOut();
  }
}

window.loginWithGoogle = loginWithGoogle;
window.signInWithGoogle = loginWithGoogle;
window.logoutGoogle = logoutGoogle;
window.signOutGoogle = logoutGoogle;

function buildMetaPayload(localDb) {
  return {
    version: localDb.version || '4.15.0',
    folders: Array.isArray(localDb.folders) ? localDb.folders : [],
    foldersUpdatedAt: Number(localDb.foldersUpdatedAt || localDb.updatedAt || 0),
    deletedFolderIds: (localDb.deletedFolderIds && typeof localDb.deletedFolderIds === 'object') ? localDb.deletedFolderIds : {},
    deletedNoteIds: (localDb.deletedNoteIds && typeof localDb.deletedNoteIds === 'object') ? localDb.deletedNoteIds : {},
    activeNoteId: localDb.activeNoteId || null,
    settings: localDb.settings || {},
    noteIds: (localDb.notes || []).map(n => n.id),
    updatedAt: localDb.updatedAt || Date.now()
  };
}

async function migrateLegacyMainToPerNote(uid, legacyData) {
  if (isMigratingLegacy || !legacyData || !Array.isArray(legacyData.notes)) return;
  isMigratingLegacy = true;
  try {
    const dataCol = collection(dbCloud, 'users', uid, 'data');
    const batch = writeBatch(dbCloud);
    const metaPayload = buildMetaPayload(legacyData);
    batch.set(doc(dataCol, 'meta'), metaPayload);

    for (const note of legacyData.notes) {
      if (!note || !note.id) continue;
      const cleanNote = JSON.parse(JSON.stringify(note));
      batch.set(doc(dataCol, 'note_' + cleanNote.id), cleanNote);
      lastSyncedNoteHashes.set(cleanNote.id, fastHash(JSON.stringify(cleanNote)));
    }
    await batch.commit();
    lastSyncedMetaHash = fastHash(JSON.stringify(metaPayload));
    console.info(`Sohbet Okulu: ${legacyData.notes.length} not tekil bulut belgelerine aktarıldı (1 GB kapasite aktif).`);
  } catch (err) {
    console.warn('Bulut geçişi sırasında hata:', err);
  } finally {
    isMigratingLegacy = false;
  }
}

function computeNoteContentSigCloud(note) {
  if (!note) return '';
  const blocks = Array.isArray(note.blocks) ? note.blocks : [];
  const blkSig = blocks.map(b => {
    const pr = Array.isArray(b.premises) ? b.premises.map(p => `${p.id || ''}:${p.html || ''}`).join('|') : '';
    const sn = Array.isArray(b.sideNotes) ? b.sideNotes.map(s => `${s.id || ''}:${s.pos || ''}:${s.html || ''}`).join('|') : '';
    return `${b.id || ''}|${b.role || ''}|${b.pin || ''}|${b.html || ''}|${pr}|${sn}`;
  }).join(';;');
  return fastHash(`${note.title || ''}|${note.progressBlockId || ''}|${blkSig}`);
}

async function applyRemoteCollectionSnapshot(user, querySnap, { fromCache = false, autoDrain = true } = {}) {
  // Yerel IndexedDB yüklemesi bitmeden bulut birleştirmesi yapma (yarış durumu önlemi)
  if (typeof window.waitForAppDbReady === 'function') {
    await window.waitForAppDbReady();
  }

  if (querySnap.empty) {
    // Önbellekten boş gelmişse sunucu cevabını bekle; yeni cihazın boş karşılama notunu asla buluta yazma!
    if (fromCache) return { empty: true, skippedCache: true };
    hasInitialServerSnapshot = true;
    const local = window.getAppDb?.();
    if (autoDrain) {
      if (local && !isSeedOnlyDb(local)) {
        await window.syncToCloud?.(local, { immediate: true });
      } else {
        window.onCloudSyncStatus?.({
          type: 'info',
          message: 'Bu Google hesabında henüz bulut notu yok. PC veya diğer cihazınızdan Google ile giriş yapıp eşitleyin.'
        });
      }
    }
    return { empty: true, serverConfirmed: true };
  }

  let metaDoc = null;
  let legacyMainDoc = null;
  const remoteNotesMap = new Map();

  querySnap.forEach((docSnap) => {
    const id = docSnap.id;
    const data = docSnap.data();
    if (id === 'meta') {
      metaDoc = data;
    } else if (id === 'main') {
      legacyMainDoc = data;
    } else if (id.startsWith('note_') && data && data.id) {
      remoteNotesMap.set(data.id, data);
      lastSyncedNoteHashes.set(data.id, fastHash(JSON.stringify(data)));
    }
  });

  if (!fromCache) {
    hasInitialServerSnapshot = true;
  }

  // İlk kez v4.5.0+ yapısına geçiliyorsa eski tek parça 'main' belgesini otomatik olarak not bazlı belgelere böl
  if (!metaDoc && legacyMainDoc && Array.isArray(legacyMainDoc.notes)) {
    const local = window.getAppDb?.() || {};
    const preferRemote = isSeedOnlyDb(local) || (legacyMainDoc.updatedAt || 0) >= (local.updatedAt || 0);
    const sourceDb = preferRemote ? legacyMainDoc : local;
    isApplyingRemote = true;
    window.setAppDb?.(sourceDb);
    isApplyingRemote = false;
    if (!fromCache) {
      await migrateLegacyMainToPerNote(user.uid, sourceDb);
    }
    checkDailyDriveBackup(sourceDb);
    return { changed: true, legacyMigrated: true, serverConfirmed: !fromCache };
  }

  if (metaDoc) {
    lastSyncedMetaHash = fastHash(JSON.stringify(metaDoc));
  }

  const local = window.getAppDb?.() || { folders: [], notes: [], settings: {} };
  const localWasSeedOnly = isSeedOnlyDb(local);
  const localNotesMap = new Map((local.notes || []).map(n => [n.id, n]));
  const mergedDeletedNoteMap = mergeDeletedFoldersMap(local.deletedNoteIds, metaDoc?.deletedNoteIds);
  let changed = false;

  // Bulutta gerçek notlar varsa yeni cihazda oluşan geçici karşılama notunu temizle
  const remoteHasRealNotes = [...remoteNotesMap.values()].some(n => !isSeedWelcomeNote(n) && !(mergedDeletedNoteMap[n.id] >= (n.updatedAt || 0)));
  if (remoteHasRealNotes) {
    for (const [lid, ln] of [...localNotesMap.entries()]) {
      if (isSeedWelcomeNote(ln) && !remoteNotesMap.has(lid)) {
        localNotesMap.delete(lid);
        changed = true;
      }
    }
  }

  // 1. Uzaktan gelen yeni veya güncellenmiş notları birleştir (silinmiş notları ASLA diriltme!)
  for (const [noteId, rNote] of remoteNotesMap.entries()) {
    const delTs = Number(mergedDeletedNoteMap[noteId] || 0);
    if (delTs && delTs >= Number(rNote.updatedAt || 0)) {
      continue;
    }
    const lNote = localNotesMap.get(noteId);
    const remoteUpdated = Number(rNote.updatedAt || 0);
    if (!lNote) {
      rNote.baseSyncedAt = remoteUpdated || Date.now();
      localNotesMap.set(noteId, rNote);
      changed = true;
      continue;
    }
    const localSig = computeNoteContentSigCloud(lNote);
    const remoteSig = computeNoteContentSigCloud(rNote);
    const localUpdated = Number(lNote.updatedAt || 0);
    const baseSynced = Number(lNote.baseSyncedAt || 0);

    if (localSig === remoteSig) {
      const nextBase = Math.max(baseSynced, remoteUpdated);
      if (lNote.conflictRemote || Number(lNote.baseSyncedAt || 0) !== nextBase || remoteUpdated > localUpdated) {
        const mergedClean = remoteUpdated > localUpdated ? { ...rNote } : { ...lNote };
        delete mergedClean.conflictRemote;
        mergedClean.baseSyncedAt = nextBase || Date.now();
        localNotesMap.set(noteId, mergedClean);
        changed = true;
      }
      continue;
    }

    const inPending = pendingSyncQueue.noteIds.includes(noteId);
    const hasUnsyncedLocal = inPending || (baseSynced > 0 && localUpdated > baseSynced);
    const remoteChangedSinceBase = baseSynced > 0
      ? (remoteUpdated > baseSynced)
      : (remoteUpdated > 0 && localUpdated > 0 && inPending && Math.abs(remoteUpdated - localUpdated) > 1000);

    if (hasUnsyncedLocal && remoteChangedSinceBase) {
      const remoteSnap = {
        title: rNote.title || 'Adsız Not',
        blocks: Array.isArray(rNote.blocks) ? rNote.blocks : [],
        updatedAt: remoteUpdated || Date.now(),
        lastDevice: rNote.lastDevice || 'Diğer Cihaz',
        progressBlockId: rNote.progressBlockId || '',
        progressRatio: Number(rNote.progressRatio || 0),
        folderId: rNote.folderId || lNote.folderId || ''
      };
      const prevConflictTs = Number(lNote.conflictRemote?.updatedAt || 0);
      if (!lNote.conflictRemote || prevConflictTs !== remoteSnap.updatedAt) {
        lNote.conflictRemote = remoteSnap;
        localNotesMap.set(noteId, lNote);
        changed = true;
      }
    } else if (remoteUpdated > localUpdated && !lNote.conflictRemote) {
      rNote.baseSyncedAt = remoteUpdated || Date.now();
      localNotesMap.set(noteId, rNote);
      changed = true;
    }
  }

  // 2. Silinmiş notları yerelden de temizle
  for (const [delId, delTs] of Object.entries(mergedDeletedNoteMap)) {
    const lNote = localNotesMap.get(delId);
    if (lNote && Number(delTs) >= Number(lNote.updatedAt || lNote.createdAt || 0)) {
      localNotesMap.delete(delId);
      changed = true;
    }
  }
  if (metaDoc && Array.isArray(metaDoc.noteIds) && remoteHasRealNotes && (metaDoc.updatedAt || 0) > (local.updatedAt || 0)) {
    const validIds = new Set(metaDoc.noteIds);
    for (const localId of [...localNotesMap.keys()]) {
      const lNote = localNotesMap.get(localId);
      const lTime = lNote?.updatedAt || lNote?.createdAt || 0;
      if (!remoteNotesMap.has(localId) && !validIds.has(localId) && lTime <= (metaDoc.updatedAt || 0)) {
        localNotesMap.delete(localId);
        changed = true;
      }
    }
  }

  // 3. Klasör ağacı, sıra, silme ve ayar güncellemelerini zaman damgasına göre birleştir
  const mergedDb = { ...local, deletedNoteIds: mergedDeletedNoteMap };
  const remoteMetaTs = Number(metaDoc?.updatedAt || 0);
  const localTs = Number(local?.updatedAt || 0);
  const remoteFoldersTs = Number(metaDoc?.foldersUpdatedAt || metaDoc?.updatedAt || 0);
  const localFoldersTs = Number(local?.foldersUpdatedAt || local?.updatedAt || 0);
  const shouldApplyMeta = Boolean(metaDoc && (localWasSeedOnly || remoteMetaTs > localTs));
  const shouldApplyFolders = Boolean(metaDoc && (localWasSeedOnly || remoteFoldersTs > localFoldersTs));
  const hasPlaceholderLocally = (local.folders || []).some(f => isPlaceholderFolderName(f?.name));
  const allCurrentNotes = [...localNotesMap.values()];
  const mergedDeletedMap = mergeDeletedFoldersMap(local.deletedFolderIds, metaDoc?.deletedFolderIds);

  const reconciled = reconcileFolders({
    localFolders: local.folders,
    remoteFolders: Array.isArray(metaDoc?.folders) ? metaDoc.folders : [],
    legacyFolders: legacyMainDoc?.folders,
    notes: allCurrentNotes,
    localFoldersTs,
    remoteFoldersTs,
    deletedFolderIds: mergedDeletedMap,
    localWasSeedOnly
  });

  if (shouldApplyMeta || shouldApplyFolders || (hasPlaceholderLocally && reconciled.folders.length > 0)) {
    if (reconciled.folders.length > 0) mergedDb.folders = reconciled.folders;
    mergedDb.deletedFolderIds = reconciled.deletedFolderIds;
    if (shouldApplyFolders) {
      mergedDb.foldersUpdatedAt = Math.max(remoteFoldersTs, localFoldersTs);
    }
    if (shouldApplyMeta) {
      if (metaDoc.settings) mergedDb.settings = { ...local.settings, ...metaDoc.settings };
      // Başka cihazda farklı not açıldı diye yerel cihazdaki açık notu zorla değiştirme (yalnızca geçersiz veya başlangıç notuysa geç)
      if (metaDoc.activeNoteId && localNotesMap.has(metaDoc.activeNoteId) && (localWasSeedOnly || !local.activeNoteId || !localNotesMap.has(local.activeNoteId))) {
        mergedDb.activeNoteId = metaDoc.activeNoteId;
      }
      mergedDb.updatedAt = Math.max(remoteMetaTs, localTs, Date.now());
    }
    changed = true;
  }

  if (changed) {
    const orderedNotes = [];
    const seen = new Set();
    if (metaDoc && Array.isArray(metaDoc.noteIds)) {
      for (const id of metaDoc.noteIds) {
        if (localNotesMap.has(id)) {
          orderedNotes.push(localNotesMap.get(id));
          seen.add(id);
        }
      }
    }
    for (const [id, n] of localNotesMap.entries()) {
      if (!seen.has(id)) orderedNotes.push(n);
    }
    mergedDb.notes = orderedNotes;

    isApplyingRemote = true;
    window.setAppDb?.(mergedDb);
    isApplyingRemote = false;
    snapshotObservedStamps(window.getAppDb?.() || mergedDb);
  }

  // Uzaktan gelen notlardaki içerik-adresli görselleri arka planda indirip hydrate et
  const currentDbAfterMerge = window.getAppDb?.() || mergedDb;
  ensureLocalAssetsForNotes(user.uid, currentDbAfterMerge.notes || [], currentDbAfterMerge.activeNoteId).catch(() => {});

  // Çevrimdışıyken biriken (tarayıcı kapanıp açılsa bile IDB'de saklanan) değişiklikleri sırayla gönder
  if (autoDrain && !fromCache && navigator.onLine) {
    drainPendingSyncQueue().catch(() => {});
  }

  checkDailyDriveBackup(currentDbAfterMerge);
  return { changed, remoteCount: remoteNotesMap.size, serverConfirmed: !fromCache };
}

function clearAutoPowerTimers() {
  if (autoBgPauseTimer) { clearTimeout(autoBgPauseTimer); autoBgPauseTimer = null; }
  if (autoIdlePauseTimer) { clearTimeout(autoIdlePauseTimer); autoIdlePauseTimer = null; }
}

function scheduleAutoIdleTimer() {
  if (autoIdlePauseTimer) { clearTimeout(autoIdlePauseTimer); autoIdlePauseTimer = null; }
  if (cloudPowerProfile !== 'auto' || !unsubDataCol || !navigator.onLine) return;
  autoIdlePauseTimer = setTimeout(() => {
    autoIdlePauseTimer = null;
    if (cloudPowerProfile === 'auto' && unsubDataCol && !isOneShotSyncing) {
      detachLiveListener('PAUSED_IDLE');
    }
  }, AUTO_IDLE_PAUSE_MS);
}

function detachLiveListener(nextState = 'DETACHED') {
  clearAutoPowerTimers();
  if (syncDebounceTimer) { clearTimeout(syncDebounceTimer); syncDebounceTimer = null; }
  if (unsubDataCol) {
    try { unsubDataCol(); } catch (_) {}
    unsubDataCol = null;
  }
  hasInitialServerSnapshot = false;
  cloudPowerState = nextState;
  notifyCloudPowerState();
}

function attachLiveListener() {
  if (!currentUser) {
    detachLiveListener('DETACHED');
    return;
  }
  if (cloudPowerProfile === 'saver') {
    detachLiveListener('PAUSED_POWER_SAVER');
    return;
  }
  if (!navigator.onLine) {
    if (!unsubDataCol) {
      hasInitialServerSnapshot = false;
      cloudPowerState = 'PAUSED_IDLE';
      clearAutoPowerTimers();
      notifyCloudPowerState();
    }
    return;
  }
  if (unsubDataCol) {
    cloudPowerState = 'LIVE_SUBSCRIBED';
    scheduleAutoIdleTimer();
    notifyCloudPowerState();
    return;
  }

  const user = currentUser;
  const dataCol = collection(dbCloud, 'users', user.uid, 'data');
  hasInitialServerSnapshot = false;
  cloudPowerState = 'LIVE_SUBSCRIBED';

  unsubDataCol = onSnapshot(dataCol, { includeMetadataChanges: true }, async (querySnap) => {
    const fromCache = Boolean(querySnap.metadata?.fromCache);
    if (querySnap.metadata?.hasPendingWrites && hasInitialServerSnapshot) return;
    await applyRemoteCollectionSnapshot(user, querySnap, { fromCache, autoDrain: true });
    notifyCloudPowerState();
  });

  scheduleAutoIdleTimer();
  notifyCloudPowerState();
}

function setCloudPowerProfile(profile) {
  const next = VALID_POWER_PROFILES.has(String(profile || '').trim())
    ? String(profile).trim()
    : 'auto';
  cloudPowerProfile = next;
  try { localStorage.setItem(POWER_PROFILE_STORAGE_KEY, next); } catch (_) {}

  if (!currentUser) {
    detachLiveListener('DETACHED');
    return getCloudPowerStateSnapshot();
  }
  if (next === 'saver') {
    detachLiveListener('PAUSED_POWER_SAVER');
  } else {
    clearAutoPowerTimers();
    if (navigator.onLine) {
      attachLiveListener();
    } else {
      cloudPowerState = 'PAUSED_IDLE';
      notifyCloudPowerState();
    }
  }
  return getCloudPowerStateSnapshot();
}
window.setCloudPowerProfile = setCloudPowerProfile;

async function syncOnceFromServer() {
  if (!currentUser) {
    notifyCloudUI('Önce Google hesabınızla giriş yapın.');
    return { ok: false, reason: 'no_user' };
  }
  if (!navigator.onLine) {
    notifyCloudUI('Çevrimdışısınız; değişiklikler yerel kuyrukta güvenle saklanıyor.');
    notifyCloudPowerState();
    return { ok: false, reason: 'offline' };
  }
  if (isOneShotSyncing) {
    return { ok: false, reason: 'busy' };
  }

  isOneShotSyncing = true;
  clearAutoPowerTimers();
  if (syncDebounceTimer) { clearTimeout(syncDebounceTimer); syncDebounceTimer = null; }
  cloudPowerState = 'ONE_SHOT_SYNCING';
  notifyCloudPowerState();

  try {
    const dataCol = collection(dbCloud, 'users', currentUser.uid, 'data');
    const snap = await getDocsFromServer(dataCol);
    await applyRemoteCollectionSnapshot(currentUser, snap, { fromCache: false, autoDrain: false });

    // Sunucu doğrulaması tamamlandı -> geçici yazma kilidini aç, kuyruğu ve yerel değişiklikleri gönder
    hasInitialServerSnapshot = true;
    await drainPendingSyncQueue();
    const latestLocal = window.getAppDb?.();
    if (latestLocal) {
      await flushCloudSync(latestLocal);
    }
    return { ok: true, pendingCount: window.getPendingSyncCount() };
  } catch (err) {
    console.warn('Tek seferlik bulut eşitleme hatası:', err);
    notifyCloudUI('Bulut eşitleme tamamlanamadı: ' + (err?.message || err));
    return { ok: false, error: err?.message || String(err) };
  } finally {
    isOneShotSyncing = false;
    if (!currentUser) {
      detachLiveListener('DETACHED');
    } else if (cloudPowerProfile === 'saver') {
      // Güç Tasarrufu kilit garantisi: push biter bitmez kilidi derhal geri kapat
      hasInitialServerSnapshot = false;
      cloudPowerState = 'PAUSED_POWER_SAVER';
      notifyCloudPowerState();
    } else if (!unsubDataCol && navigator.onLine) {
      attachLiveListener();
    } else {
      cloudPowerState = unsubDataCol ? 'LIVE_SUBSCRIBED' : 'PAUSED_IDLE';
      scheduleAutoIdleTimer();
      notifyCloudPowerState();
    }
  }
}
window.syncOnceFromServer = syncOnceFromServer;

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (cloudPowerProfile === 'auto' && unsubDataCol && !isOneShotSyncing) {
      if (autoBgPauseTimer) clearTimeout(autoBgPauseTimer);
      autoBgPauseTimer = setTimeout(() => {
        autoBgPauseTimer = null;
        if (document.visibilityState === 'hidden' && cloudPowerProfile === 'auto' && !isOneShotSyncing) {
          detachLiveListener('PAUSED_IDLE');
        }
      }, AUTO_BG_PAUSE_MS);
    }
  } else {
    if (autoBgPauseTimer) { clearTimeout(autoBgPauseTimer); autoBgPauseTimer = null; }
    if (cloudPowerProfile === 'auto' && currentUser && navigator.onLine && !unsubDataCol && !isOneShotSyncing) {
      attachLiveListener();
    } else if (cloudPowerProfile === 'auto' && unsubDataCol) {
      scheduleAutoIdleTimer();
    }
  }
});

function handleAutoModeUserActivity() {
  const now = Date.now();
  if (now - lastUserActivityTouch < 15000) return;
  lastUserActivityTouch = now;
  if (cloudPowerProfile !== 'auto' || !currentUser || !navigator.onLine || isOneShotSyncing) return;
  if (cloudPowerState === 'PAUSED_IDLE' && !unsubDataCol && document.visibilityState === 'visible') {
    attachLiveListener();
  } else if (unsubDataCol) {
    scheduleAutoIdleTimer();
  }
}
window.addEventListener('pointerdown', handleAutoModeUserActivity, { passive: true });
window.addEventListener('keydown', handleAutoModeUserActivity, { passive: true });

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  detachLiveListener('DETACHED');
  lastSyncedNoteHashes.clear();
  lastCheckedNoteStamps.clear();
  lastSyncedMetaHash = '';
  hasInitialServerSnapshot = false;

  window.setAuthUserUI?.(user);

  if (!user) return;

  cloudPowerProfile = readStoredPowerProfile();
  if (cloudPowerProfile === 'saver') {
    cloudPowerState = 'PAUSED_POWER_SAVER';
    notifyCloudPowerState();
    return;
  }
  attachLiveListener();
});

async function syncSingleNoteToCloud(dataCol, uid, note, localDb) {
  if (!note || !note.id) return true;
  if (note.conflictRemote) return false;
  note.lastDevice = note.lastDevice || (window.getDeviceLabel?.() || 'Bu Cihaz');
  const uploadCopy = { ...note };
  delete uploadCopy.conflictRemote;
  uploadCopy.baseSyncedAt = Number(note.updatedAt || Date.now());
  let serializedNote = JSON.stringify(uploadCopy);
  let noteBytes = serializedNote.length > 450000 ? new Blob([serializedNote]).size : serializedNote.length;

  // 900 KB sınırına yaklaşan notlardaki data:image görsellerini otomatik olarak içerik-adresli assets deposuna ayır
  if (noteBytes >= 880 * 1024 && serializedNote.includes('data:image/') && typeof window.offloadDataImagesInNote === 'function') {
    const offRes = await window.offloadDataImagesInNote(note);
    if (offRes.changedCount > 0) {
      note.updatedAt = Date.now();
      serializedNote = JSON.stringify(note);
      noteBytes = serializedNote.length > 450000 ? new Blob([serializedNote]).size : serializedNote.length;
      if (localDb && typeof window.idbSetStateKey === 'function') {
        window.idbSetStateKey('master_db', localDb).catch(() => {});
      }
      if (localDb?.activeNoteId === note.id) {
        const ed = document.getElementById('editorContainer');
        if (ed) window.hydrateAssetsInElement?.(ed);
      }
    }
  }

  // Not içindeki içerik-adresli görselleri (data-asset) önce users/{uid}/assets altına yükle
  await uploadAssetsForNote(uid, note);

  if (noteBytes > 980 * 1024) {
    const warnMsg = `"${note.title || 'Adsız Not'}" notu metin boyutuyla 1 MB Firestore belge sınırını aşıyor (${Math.round(noteBytes / 1024)} KB) ve buluta gönderilemedi.`;
    console.warn(warnMsg);
    window.onCloudSyncStatus?.({ type: 'warn', code: 'note_too_large', noteId: note.id, message: warnMsg });
    return false;
  }

  const h = fastHash(serializedNote);
  if (lastSyncedNoteHashes.get(note.id) !== h) {
    await setDoc(doc(dataCol, 'note_' + note.id), JSON.parse(serializedNote));
    lastSyncedNoteHashes.set(note.id, h);
    note.baseSyncedAt = Number(note.updatedAt || Date.now());
  }
  const stamp = computeFastNoteStamp(note);
  lastCheckedNoteStamps.set(note.id, stamp);
  lastObservedNoteStamps.set(note.id, stamp);
  return true;
}

async function drainPendingSyncQueue() {
  if (isDrainingPendingQueue || !navigator.onLine || !currentUser || isApplyingRemote || !hasInitialServerSnapshot) return;
  await loadPendingSyncQueue();
  if (!pendingSyncQueue.noteIds.length && !pendingSyncQueue.deletedNoteIds.length && !pendingSyncQueue.metaDirty) return;

  const localDb = window.getAppDb?.();
  if (!localDb || (lastSyncedNoteHashes.size === 0 && isSeedOnlyDb(localDb))) return;

  isDrainingPendingQueue = true;
  try {
    window.ensureFolderTrailsSynced?.();
    const dataCol = collection(dbCloud, 'users', currentUser.uid, 'data');
    const notesById = new Map((localDb.notes || []).filter(n => n && n.id).map(n => [n.id, n]));

    // 1. Bekleyen notları sırayla buluta gönder
    const queuedNotes = [...pendingSyncQueue.noteIds];
    for (const noteId of queuedNotes) {
      if (!navigator.onLine) break;
      const note = notesById.get(noteId);
      if (note) {
        await syncSingleNoteToCloud(dataCol, currentUser.uid, note, localDb);
      }
      pendingSyncQueue.noteIds = pendingSyncQueue.noteIds.filter(id => id !== noteId);
      await persistPendingSyncQueueNow();
    }

    // 2. Bekleyen silme işlemlerini sırayla buluta uygula
    const queuedDeletes = [...pendingSyncQueue.deletedNoteIds];
    for (const delId of queuedDeletes) {
      if (!navigator.onLine) break;
      if (!notesById.has(delId)) {
        await deleteDoc(doc(dataCol, 'note_' + delId));
        lastSyncedNoteHashes.delete(delId);
        lastCheckedNoteStamps.delete(delId);
      }
      pendingSyncQueue.deletedNoteIds = pendingSyncQueue.deletedNoteIds.filter(id => id !== delId);
      await persistPendingSyncQueueNow();
    }

    // 3. Üst veriyi (klasörler, ayarlar, sıra) gönder
    if (pendingSyncQueue.metaDirty && navigator.onLine) {
      localDb.updatedAt = Math.max(Number(localDb.updatedAt || 0), Date.now());
      const metaPayload = buildMetaPayload(localDb);
      const metaHash = fastHash(JSON.stringify(metaPayload));
      if (lastSyncedMetaHash !== metaHash) {
        await setDoc(doc(dataCol, 'meta'), metaPayload);
        lastSyncedMetaHash = metaHash;
      }
      pendingSyncQueue.metaDirty = false;
      await persistPendingSyncQueueNow();
    }
  } catch (e) {
    console.warn('Çevrimdışı senkron kuyruğu bağlantı bekliyor:', e);
    await persistPendingSyncQueueNow();
  } finally {
    isDrainingPendingQueue = false;
    notifyCloudPowerState();
  }
}
window.flushPendingSyncQueue = drainPendingSyncQueue;

window.addEventListener('online', () => {
  notifyCloudPowerState();
  if (!currentUser) return;
  if (cloudPowerProfile === 'saver') return;
  setTimeout(() => {
    if (!navigator.onLine || !currentUser || cloudPowerProfile === 'saver') return;
    if (!unsubDataCol) {
      attachLiveListener();
    } else {
      drainPendingSyncQueue().catch(() => {});
    }
  }, 800);
});

window.addEventListener('offline', () => {
  clearAutoPowerTimers();
  if (syncDebounceTimer) { clearTimeout(syncDebounceTimer); syncDebounceTimer = null; }
  notifyCloudPowerState();
});

async function flushCloudSync(localDb) {
  if (!localDb || isApplyingRemote) return;
  await loadPendingSyncQueue();
  recordLocalChangesToPendingQueue(localDb);
  if (!navigator.onLine || !currentUser || !hasInitialServerSnapshot) {
    await persistPendingSyncQueueNow();
    return;
  }
  if (lastSyncedNoteHashes.size === 0 && isSeedOnlyDb(localDb)) return;
  try {
    window.ensureFolderTrailsSynced?.();
    const dataCol = collection(dbCloud, 'users', currentUser.uid, 'data');
    const currentNoteIds = new Set();

    // Yalnızca damgası değişen, yeni eklenen veya pending_sync kuyruğundaki notları serileştir ve gönder
    for (const note of (localDb.notes || [])) {
      if (!note || !note.id) continue;
      currentNoteIds.add(note.id);
      const stamp = computeFastNoteStamp(note);
      const inQueue = pendingSyncQueue.noteIds.includes(note.id);
      if (!inQueue && lastCheckedNoteStamps.get(note.id) === stamp && lastSyncedNoteHashes.has(note.id)) {
        continue;
      }
      await syncSingleNoteToCloud(dataCol, currentUser.uid, note, localDb);
      if (inQueue) {
        pendingSyncQueue.noteIds = pendingSyncQueue.noteIds.filter(id => id !== note.id);
      }
    }

    // Silinen notları buluttan kaldır (hem önbellekteki hem deletedNoteIds hem de pending_sync listesindeki)
    const delIdsToPurge = new Set([
      ...lastSyncedNoteHashes.keys(),
      ...Object.keys(localDb.deletedNoteIds || {}),
      ...pendingSyncQueue.deletedNoteIds
    ]);
    for (const prevId of delIdsToPurge) {
      if (!currentNoteIds.has(prevId)) {
        await deleteDoc(doc(dataCol, 'note_' + prevId)).catch(() => {});
        lastSyncedNoteHashes.delete(prevId);
        lastCheckedNoteStamps.delete(prevId);
        pendingSyncQueue.deletedNoteIds = pendingSyncQueue.deletedNoteIds.filter(id => id !== prevId);
      }
    }

    // Hafif üst veriyi (klasörler, ayarlar, not sırası) güncelle
    localDb.updatedAt = Date.now();
    const metaPayload = buildMetaPayload(localDb);
    const metaHash = fastHash(JSON.stringify(metaPayload));
    if (lastSyncedMetaHash !== metaHash) {
      await setDoc(doc(dataCol, 'meta'), metaPayload);
      lastSyncedMetaHash = metaHash;
    }
    pendingSyncQueue.metaDirty = false;
    await persistPendingSyncQueueNow();
    notifyCloudPowerState();
  } catch (e) {
    console.warn('Offline kuyruğunda bekliyor:', e);
    await persistPendingSyncQueueNow();
    notifyCloudPowerState();
  }
}

window.syncToCloud = (localDb, opts = {}) => {
  if (isApplyingRemote || !localDb) return;
  recordLocalChangesToPendingQueue(localDb);
  if (cloudPowerProfile === 'saver') {
    if (opts && opts.immediate) persistPendingSyncQueueNow();
    notifyCloudPowerState();
    return;
  }
  if (cloudPowerProfile === 'auto' && cloudPowerState === 'PAUSED_IDLE' && currentUser && navigator.onLine && !unsubDataCol && !isOneShotSyncing) {
    attachLiveListener();
    return;
  }
  if (!navigator.onLine || !currentUser || !hasInitialServerSnapshot) {
    if (opts && opts.immediate) persistPendingSyncQueueNow();
    return;
  }
  if (opts && opts.immediate) {
    if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
    return flushCloudSync(localDb);
  }
  if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
  const delayMs = (cloudPowerProfile === 'auto' && window.__soInkActive === true) ? 5000 : 1000;
  syncDebounceTimer = setTimeout(() => flushCloudSync(localDb), delayMs);
};

window.recoverCloudNotes = async () => {
  if (!currentUser) {
    notifyCloudUI('Önce Google hesabınızla giriş yapın.');
    return 0;
  }
  try {
    const dataCol = collection(dbCloud, 'users', currentUser.uid, 'data');
    let snap = null;
    try {
      snap = await getDocsFromServer(dataCol);
    } catch (_) {
      snap = await getDocs(dataCol);
    }

    const foundMap = new Map();
    let legacyMain = null;
    let remoteMeta = null;

    snap.forEach((d) => {
      const data = d.data();
      if (d.id === 'meta') remoteMeta = data;
      else if (d.id === 'main') legacyMain = data;
      else if (d.id.startsWith('note_') && data && data.id && !isSeedWelcomeNote(data)) {
        foundMap.set(data.id, data);
      }
    });

    if (legacyMain && Array.isArray(legacyMain.notes)) {
      for (const ln of legacyMain.notes) {
        if (ln && ln.id && !isSeedWelcomeNote(ln) && !foundMap.has(ln.id)) {
          foundMap.set(ln.id, ln);
        }
      }
    }

    const local = window.getAppDb?.() || { folders: [], notes: [], settings: {} };
    const mergedMap = new Map();
    for (const ln of (local.notes || [])) {
      if (ln && ln.id && !isSeedWelcomeNote(ln)) mergedMap.set(ln.id, ln);
    }
    for (const [id, rn] of foundMap.entries()) {
      const cur = mergedMap.get(id);
      if (!cur || (rn.updatedAt || 0) >= (cur.updatedAt || 0)) {
        mergedMap.set(id, rn);
      }
    }

    const restoredNotes = [...mergedMap.values()];
    if (!restoredNotes.length) {
      notifyCloudUI('Bu Google hesabının bulut veritabanında kurtarılacak eski not bulunamadı.');
      return 0;
    }

    const mergedDeletedMap = mergeDeletedFoldersMap(local.deletedFolderIds, remoteMeta?.deletedFolderIds);
    const reconciled = reconcileFolders({
      localFolders: local.folders,
      remoteFolders: Array.isArray(remoteMeta?.folders) ? remoteMeta.folders : [],
      legacyFolders: legacyMain?.folders,
      notes: restoredNotes,
      localFoldersTs: Number(local?.foldersUpdatedAt || local?.updatedAt || 0),
      remoteFoldersTs: Number(remoteMeta?.foldersUpdatedAt || remoteMeta?.updatedAt || 0),
      deletedFolderIds: mergedDeletedMap,
      localWasSeedOnly: isSeedOnlyDb(local)
    });

    const nextDb = {
      ...local,
      folders: reconciled.folders,
      deletedFolderIds: reconciled.deletedFolderIds,
      foldersUpdatedAt: Date.now(),
      notes: restoredNotes,
      activeNoteId: restoredNotes[0].id,
      updatedAt: Date.now()
    };

    isApplyingRemote = true;
    window.setAppDb?.(nextDb);
    isApplyingRemote = false;
    hasInitialServerSnapshot = true;
    ensureLocalAssetsForNotes(currentUser.uid, restoredNotes, nextDb.activeNoteId).catch(() => {});
    await flushCloudSync(window.getAppDb?.() || nextDb);

    notifyCloudUI(`Buluttan ${foundMap.size} not bulundu; toplam ${restoredNotes.length} not ve klasörleri geri yüklendi!`);
    return restoredNotes.length;
  } catch (err) {
    notifyCloudUI('Bulut kurtarma hatası: ' + (err?.message || err));
    return 0;
  }
};

/* ==========================================================================
   MANUEL TARİHLİ BULUT YEDEKLEME (PARÇA-BELGE SNAPSHOT) & YÖNETİCİ ÇÖP KUTUSU
   ========================================================================== */
const SNAPSHOT_CHUNK_CHARS = 450000;
const TRASH_SOFT_LIMIT_BYTES = Math.round(880 * 1024 * 1024);

window.createManualCloudSnapshot = async (customLabel = '') => {
  if (!currentUser) {
    notifyCloudUI('Önce Google hesabınızla giriş yapın.');
    return null;
  }
  const localDb = window.getAppDb?.();
  if (!localDb || !Array.isArray(localDb.notes)) return null;

  const ts = Date.now();
  const snapId = 'snap_' + ts;
  const notesJson = JSON.stringify(localDb.notes);
  const totalBytes = new Blob([notesJson]).size;
  const chunks = [];
  for (let i = 0; i < notesJson.length; i += SNAPSHOT_CHUNK_CHARS) {
    chunks.push(notesJson.slice(i, i + SNAPSHOT_CHUNK_CHARS));
  }
  if (!chunks.length) chunks.push('[]');

  const snapCol = collection(dbCloud, 'users', currentUser.uid, 'snapshots');
  const batch = writeBatch(dbCloud);
  const headerPayload = {
    id: snapId,
    createdAt: ts,
    label: String(customLabel || '').trim() || ('Manuel Yedek · ' + new Date(ts).toLocaleString('tr-TR')),
    noteCount: localDb.notes.length,
    folderCount: (localDb.folders || []).length,
    totalBytes,
    chunkCount: chunks.length,
    folders: JSON.parse(JSON.stringify(localDb.folders || [])),
    activeNoteId: localDb.activeNoteId || null,
    settings: JSON.parse(JSON.stringify(localDb.settings || {}))
  };
  batch.set(doc(snapCol, snapId), headerPayload);

  chunks.forEach((chunkStr, idx) => {
    batch.set(doc(snapCol, `${snapId}_c${idx}`), {
      snapshotId: snapId,
      chunkIndex: idx,
      data: chunkStr
    });
  });

  await batch.commit();
  return headerPayload;
};

window.listCloudSnapshots = async () => {
  if (!currentUser) return [];
  const snapCol = collection(dbCloud, 'users', currentUser.uid, 'snapshots');
  let snap;
  try {
    snap = await getDocsFromServer(snapCol);
  } catch (_) {
    snap = await getDocs(snapCol);
  }
  const headers = [];
  snap.forEach((d) => {
    const data = d.data();
    if (data && !data.snapshotId && data.id) {
      headers.push(data);
    }
  });
  headers.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return headers;
};

window.restoreCloudSnapshot = async (snapId) => {
  if (!currentUser || !snapId) return false;
  const snapCol = collection(dbCloud, 'users', currentUser.uid, 'snapshots');
  let snap;
  try {
    snap = await getDocsFromServer(snapCol);
  } catch (_) {
    snap = await getDocs(snapCol);
  }
  let header = null;
  const chunks = [];
  snap.forEach((d) => {
    const data = d.data();
    if (!data) return;
    if (d.id === snapId && !data.snapshotId) header = data;
    else if (data.snapshotId === snapId) chunks.push(data);
  });
  if (!header || !chunks.length) {
    notifyCloudUI('Seçilen bulut yedeğinin verisi bulunamadı.');
    return false;
  }
  chunks.sort((a, b) => (a.chunkIndex || 0) - (b.chunkIndex || 0));
  const notesJson = chunks.map(c => c.data || '').join('');
  const restoredNotes = JSON.parse(notesJson);
  const local = window.getAppDb?.() || { folders: [], notes: [], settings: {} };
  const mergedFolders = mergeFoldersSafely(restoredNotes, header.folders, local.folders);

  const nextDb = {
    ...local,
    folders: mergedFolders,
    notes: restoredNotes,
    activeNoteId: restoredNotes.some(n => n.id === header.activeNoteId) ? header.activeNoteId : (restoredNotes[0]?.id || null),
    settings: header.settings ? { ...local.settings, ...header.settings } : local.settings,
    updatedAt: Date.now()
  };

  isApplyingRemote = true;
  window.setAppDb?.(nextDb);
  isApplyingRemote = false;
  hasInitialServerSnapshot = true;
  ensureLocalAssetsForNotes(currentUser.uid, restoredNotes, nextDb.activeNoteId).catch(() => {});
  await flushCloudSync(window.getAppDb?.() || nextDb);
  return true;
};

window.deleteCloudSnapshot = async (snapId) => {
  if (!currentUser || !snapId) return;
  const snapCol = collection(dbCloud, 'users', currentUser.uid, 'snapshots');
  const snap = await getDocs(snapCol);
  const batch = writeBatch(dbCloud);
  snap.forEach((d) => {
    const data = d.data();
    if (d.id === snapId || data?.snapshotId === snapId) {
      batch.delete(doc(snapCol, d.id));
    }
  });
  await batch.commit();
};

window.deleteCloudNoteImmediately = async (note) => {
  if (!note || !note.id) return false;
  if (!currentUser || !navigator.onLine || cloudPowerProfile === 'saver' || !hasInitialServerSnapshot) {
    enqueuePendingDeletedNoteId(note.id);
    await persistPendingSyncQueueNow();
    notifyCloudPowerState();
    return false;
  }
  try {
    const dataCol = collection(dbCloud, 'users', currentUser.uid, 'data');
    lastSyncedNoteHashes.delete(note.id);
    lastCheckedNoteStamps.delete(note.id);
    lastObservedNoteStamps.delete(note.id);
    const batch = writeBatch(dbCloud);
    batch.delete(doc(dataCol, 'note_' + note.id));

    let movedToTrash = false;
    if (isOwnerAccount() && !isSeedWelcomeNote(note)) {
      const cleanNote = JSON.parse(JSON.stringify(note));
      cleanNote.deletedAt = Date.now();
      cleanNote.isTrashed = true;
      let payloadStr = JSON.stringify(cleanNote);
      if (payloadStr.length > 940000) {
        cleanNote.blocks = (cleanNote.blocks || []).map(b => ({
          ...b,
          html: String(b.html || '').replace(/<img[^>]+src=["']data:image\/[^"']+["'][^>]*>/gi, '<p><em>[Çöp kutusu boyut koruması: gömülü görsel çıkarıldı]</em></p>')
        }));
        payloadStr = JSON.stringify(cleanNote);
      }
      if (payloadStr.length <= 960000) {
        batch.set(doc(dataCol, 'trash_' + cleanNote.id), cleanNote);
        movedToTrash = true;
      }
    }

    const localDb = window.getAppDb?.();
    if (localDb) {
      localDb.updatedAt = Date.now();
      const metaPayload = buildMetaPayload(localDb);
      batch.set(doc(dataCol, 'meta'), metaPayload);
      lastSyncedMetaHash = fastHash(JSON.stringify(metaPayload));
    }
    await batch.commit();
    pendingSyncQueue.deletedNoteIds = pendingSyncQueue.deletedNoteIds.filter(id => id !== note.id);
    pendingSyncQueue.noteIds = pendingSyncQueue.noteIds.filter(id => id !== note.id);
    await persistPendingSyncQueueNow();
    return movedToTrash;
  } catch (err) {
    console.warn('Anlık not silme bulut hatası, çevrimdışı kuyruğa alındı:', err);
    enqueuePendingDeletedNoteId(note.id);
    await persistPendingSyncQueueNow();
    return false;
  }
};

window.moveNoteToCloudTrash = async (note) => {
  return window.deleteCloudNoteImmediately(note);
};

window.listCloudTrash = async () => {
  if (!isOwnerAccount()) return [];
  const dataCol = collection(dbCloud, 'users', currentUser.uid, 'data');
  let snap;
  try {
    snap = await getDocsFromServer(dataCol);
  } catch (_) {
    snap = await getDocs(dataCol);
  }
  const list = [];
  snap.forEach((d) => {
    if (d.id.startsWith('trash_')) {
      const data = d.data();
      if (data && data.id) list.push(data);
    }
  });
  list.sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  return list;
};

window.restoreCloudTrashNote = async (noteId) => {
  if (!isOwnerAccount() || !noteId) return false;
  const dataCol = collection(dbCloud, 'users', currentUser.uid, 'data');
  const snap = await getDocs(dataCol);
  let target = null;
  snap.forEach((d) => {
    if (d.id === 'trash_' + noteId) target = d.data();
  });
  if (!target) return false;
  delete target.deletedAt;
  delete target.isTrashed;
  target.updatedAt = Date.now();

  const local = window.getAppDb?.() || { folders: [], notes: [], settings: {} };
  const nextDeletedNotes = { ...(local.deletedNoteIds || {}) };
  delete nextDeletedNotes[target.id];
  const mergedFolders = mergeFoldersSafely([target], local.folders);
  const nextNotes = [target, ...(local.notes || []).filter(n => n.id !== target.id)];
  const nextDb = { ...local, deletedNoteIds: nextDeletedNotes, folders: mergedFolders, notes: nextNotes, activeNoteId: target.id, updatedAt: Date.now() };

  isApplyingRemote = true;
  window.setAppDb?.(nextDb);
  isApplyingRemote = false;
  hasInitialServerSnapshot = true;
  ensureLocalAssetsForNotes(currentUser.uid, [target], target.id).catch(() => {});
  await deleteDoc(doc(dataCol, 'trash_' + noteId));
  await flushCloudSync(window.getAppDb?.() || nextDb);
  return true;
};

window.purgeCloudTrashNote = async (noteId) => {
  if (!isOwnerAccount() || !noteId) return;
  const dataCol = collection(dbCloud, 'users', currentUser.uid, 'data');
  await deleteDoc(doc(dataCol, 'trash_' + noteId));
};

async function checkDailyDriveBackup(data) {
  if (!driveToken || !data) return;
  const today = new Date().toISOString().slice(0, 10);
  if (localStorage.getItem('last_drive_backup') === today) return;

  try {
    const q = encodeURIComponent("name='DersStudyosu_Yedekler' and mimeType='application/vnd.google-apps.folder' and trashed=false");
    const listRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}`, {
      headers: { Authorization: `Bearer ${driveToken}` }
    }).then(r => r.json());

    let folderId = listRes.files?.[0]?.id;
    if (!folderId) {
      const fRes = await fetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers: { Authorization: `Bearer ${driveToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'DersStudyosu_Yedekler', mimeType: 'application/vnd.google-apps.folder' })
      }).then(r => r.json());
      folderId = fRes.id;
    }

    const drivePayload = typeof window.inlineAssetsInDb === 'function'
      ? await window.inlineAssetsInDb(data).catch(() => data)
      : data;
    const meta = { name: `DersStudyosu_Yedek_${today}.json`, parents: [folderId] };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(drivePayload, null, 2)], { type: 'application/json' }));

    const up = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      headers: { Authorization: `Bearer ${driveToken}` },
      body: form
    });
    if (up.ok) localStorage.setItem('last_drive_backup', today);
  } catch (e) {
    console.warn('Drive yedekleme atlandı:', e);
  }
}

/* ===== KULLANICI GERİ BİLDİRİM / RAPORLAMA (feedback_reports) ===== */
const FEEDBACK_COLLECTION = 'feedback_reports';
const VALID_FEEDBACK_CATEGORIES = new Set(['bug', 'missing', 'idea']);

function getShortUserAgent() {
  const ua = navigator.userAgent || '';
  let os = 'Bilinmeyen OS';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Tarayıcı';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`;
}

function normalizeTimestampMs(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

window.submitFeedbackReport = async ({ category = 'bug', title = '', message = '' } = {}) => {
  const cleanTitle = String(title || '').trim().slice(0, 160);
  const cleanMessage = String(message || '').trim().slice(0, 4000);
  if (!cleanTitle || !cleanMessage) {
    return { ok: false, error: 'Başlık ve detay alanları zorunludur.' };
  }
  const cleanCategory = VALID_FEEDBACK_CATEGORIES.has(category) ? category : 'bug';
  const payload = {
    category: cleanCategory,
    title: cleanTitle,
    message: cleanMessage,
    status: 'open',
    createdAt: Date.now(),
    appVersion: window.getAppDb?.()?.version || '4.15.0',
    viewport: `${window.innerWidth || 0}x${window.innerHeight || 0}`,
    userAgentShort: getShortUserAgent(),
    senderEmail: currentUser?.email || 'anonim'
  };
  const colRef = collection(dbCloud, FEEDBACK_COLLECTION);
  const docRef = await addDoc(colRef, payload);
  return { ok: true, id: docRef.id };
};

window.listFeedbackReports = async () => {
  if (!isOwnerAccount()) return [];
  const colRef = collection(dbCloud, FEEDBACK_COLLECTION);
  let snap;
  try {
    snap = await getDocsFromServer(colRef);
  } catch (_) {
    snap = await getDocs(colRef);
  }
  const items = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data() || {};
    items.push({
      id: docSnap.id,
      category: VALID_FEEDBACK_CATEGORIES.has(data.category) ? data.category : 'bug',
      title: String(data.title || ''),
      message: String(data.message || ''),
      status: data.status === 'done' ? 'done' : 'open',
      createdAt: normalizeTimestampMs(data.createdAt),
      appVersion: String(data.appVersion || ''),
      viewport: String(data.viewport || ''),
      userAgentShort: String(data.userAgentShort || ''),
      senderEmail: String(data.senderEmail || 'anonim')
    });
  });
  items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return items;
};

window.updateFeedbackReportStatus = async (id, status) => {
  if (!isOwnerAccount() || !id) return false;
  const nextStatus = status === 'done' ? 'done' : 'open';
  await updateDoc(doc(dbCloud, FEEDBACK_COLLECTION, String(id)), {
    status: nextStatus,
    updatedAt: Date.now()
  });
  return true;
};

window.deleteFeedbackReport = async (id) => {
  if (!isOwnerAccount() || !id) return false;
  await deleteDoc(doc(dbCloud, FEEDBACK_COLLECTION, String(id)));
  return true;
};