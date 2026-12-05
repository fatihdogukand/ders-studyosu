import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  collection,
  getDocs,
  getDocsFromServer,
  setDoc,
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

function isOwnerAccount() {
  return Boolean(currentUser && currentUser.uid === OWNER_ADMIN_UID);
}
window.isCloudOwnerAccount = isOwnerAccount;

const lastSyncedNoteHashes = new Map();
const lastCheckedNoteStamps = new Map();
let lastSyncedMetaHash = '';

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
    version: localDb.version || '4.12.1',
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

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (unsubDataCol) { unsubDataCol(); unsubDataCol = null; }
  lastSyncedNoteHashes.clear();
  lastCheckedNoteStamps.clear();
  lastSyncedMetaHash = '';
  hasInitialServerSnapshot = false;

  window.setAuthUserUI?.(user);

  if (!user) return;

  const dataCol = collection(dbCloud, 'users', user.uid, 'data');

  unsubDataCol = onSnapshot(dataCol, { includeMetadataChanges: true }, async (querySnap) => {
    // Yerel IndexedDB yüklemesi bitmeden bulut birleştirmesi yapma (yarış durumu önlemi)
    if (typeof window.waitForAppDbReady === 'function') {
      await window.waitForAppDbReady();
    }

    const fromCache = Boolean(querySnap.metadata?.fromCache);
    if (querySnap.metadata?.hasPendingWrites && hasInitialServerSnapshot) return;

    if (querySnap.empty) {
      // Önbellekten boş gelmişse sunucu cevabını bekle; yeni cihazın boş karşılama notunu asla buluta yazma!
      if (fromCache) return;
      hasInitialServerSnapshot = true;
      const local = window.getAppDb?.();
      if (local && !isSeedOnlyDb(local)) {
        await window.syncToCloud?.(local, { immediate: true });
      } else {
        window.onCloudSyncStatus?.({
          type: 'info',
          message: 'Bu Google hesabında henüz bulut notu yok. PC veya diğer cihazınızdan Google ile giriş yapıp eşitleyin.'
        });
      }
      return;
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
      return;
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
      if (!lNote || (rNote.updatedAt || 0) > (lNote.updatedAt || 0)) {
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
    }

    checkDailyDriveBackup(window.getAppDb?.() || mergedDb);
  });
});

async function flushCloudSync(localDb) {
  if (!currentUser || isApplyingRemote || !localDb || !hasInitialServerSnapshot) return;
  if (lastSyncedNoteHashes.size === 0 && isSeedOnlyDb(localDb)) return;
  try {
    window.ensureFolderTrailsSynced?.();
    const dataCol = collection(dbCloud, 'users', currentUser.uid, 'data');
    const currentNoteIds = new Set();

    // Yalnızca damgası değişen veya yeni eklenen notları serileştir ve buluta gönder (sıfır gereksiz CPU yükü)
    for (const note of (localDb.notes || [])) {
      if (!note || !note.id) continue;
      currentNoteIds.add(note.id);
      const trailSig = Array.isArray(note.folderTrail)
        ? note.folderTrail.map(t => `${t.id}:${t.name}:${t.parentId || ''}:${t.order ?? ''}`).join('>')
        : '';
      const stamp = `${note.updatedAt || 0}|${note.folderId || ''}|${note.pinned ? 1 : 0}|${note.order ?? ''}|${note.title || ''}|${note.progressBlockId || ''}|${note.progressRatio || 0}|${trailSig}`;
      if (lastCheckedNoteStamps.get(note.id) === stamp && lastSyncedNoteHashes.has(note.id)) {
        continue;
      }

      const serializedNote = JSON.stringify(note);
      const noteBytes = serializedNote.length > 450000 ? new Blob([serializedNote]).size : serializedNote.length;

      if (noteBytes > 980 * 1024) {
        const warnMsg = `"${note.title || 'Adsız Not'}" notu 1 MB Firestore belge sınırına ulaştı (${Math.round(noteBytes / 1024)} KB) ve buluta gönderilemedi.`;
        console.warn(warnMsg);
        window.onCloudSyncStatus?.({ type: 'warn', code: 'note_too_large', noteId: note.id, message: warnMsg });
        continue;
      }

      const h = fastHash(serializedNote);
      if (lastSyncedNoteHashes.get(note.id) !== h) {
        await setDoc(doc(dataCol, 'note_' + note.id), JSON.parse(serializedNote));
        lastSyncedNoteHashes.set(note.id, h);
      }
      lastCheckedNoteStamps.set(note.id, stamp);
    }

    // Silinen notları buluttan kaldır (hem önbellekteki hem deletedNoteIds listesindeki)
    const delIdsToPurge = new Set([...lastSyncedNoteHashes.keys(), ...Object.keys(localDb.deletedNoteIds || {})]);
    for (const prevId of delIdsToPurge) {
      if (!currentNoteIds.has(prevId)) {
        await deleteDoc(doc(dataCol, 'note_' + prevId)).catch(() => {});
        lastSyncedNoteHashes.delete(prevId);
        lastCheckedNoteStamps.delete(prevId);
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
  } catch (e) {
    console.warn('Offline kuyruğunda bekliyor:', e);
  }
}

window.syncToCloud = (localDb, opts = {}) => {
  if (!currentUser || isApplyingRemote || !localDb || !hasInitialServerSnapshot) return;
  if (opts && opts.immediate) {
    if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
    return flushCloudSync(localDb);
  }
  if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => flushCloudSync(localDb), 1000);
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
  if (!currentUser || !note || !note.id) return false;
  try {
    const dataCol = collection(dbCloud, 'users', currentUser.uid, 'data');
    lastSyncedNoteHashes.delete(note.id);
    lastCheckedNoteStamps.delete(note.id);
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
    return movedToTrash;
  } catch (err) {
    console.warn('Anlık not silme bulut hatası:', err);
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

    const meta = { name: `DersStudyosu_Yedek_${today}.json`, parents: [folderId] };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));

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