import { NE_VERSION } from '../../version.js';
import { store } from '../../core/store.js';
import { bus } from '../../core/bus.js';
import { deleteEntitiesFromIdb, flushEntities, putMeta } from '../repos.js';
import {
  NE_COLLECTIONS,
  ensureFirebase,
  isOfflineOrNetworkError,
  isOwnerUid,
  isPermissionDeniedError
} from './firebase-client.js';
import {
  SEED_FOLDER_IDS,
  isSeedOnlyStore,
  reconcileEntity,
  repairFolderHierarchy,
  serializeBlockForCloud,
  serializeFolderForCloud,
  serializeNoteForCloud
} from './reconcile.js';
import { ensureLocalAssetsForBlocks, uploadAssetIfNeeded } from './assets-sync.js';
import {
  enqueueOutboxItems,
  extractAssetHashesFromBlock,
  getOutboxCount,
  getPendingOutbox,
  removeOutboxSeqs
} from './outbox.js';

const BATCH_WRITE_LIMIT = 280;

let initialized = false;
let initPromise = null;
let firebaseCtx = null;
let currentAuthUser = null;
let unsubAuth = null;
let unsubSnapshots = [];
let draining = false;
let drainRequestedAgain = false;
let drainTimer = null;

const cloudState = {
  initialized: false,
  user: null,
  isOwner: false,
  status: 'signed_out',
  pendingCount: 0,
  lastSyncAt: 0,
  lastError: '',
  hasInitialServerSnapshot: false,
  rulesBlocked: false
};

function emitState() {
  bus.emit('cloud:state', getCloudState());
}

export function getCloudState() {
  return {
    ...cloudState,
    user: cloudState.user ? { ...cloudState.user } : null
  };
}

async function refreshPendingCount() {
  try {
    cloudState.pendingCount = await getOutboxCount();
  } catch {
    cloudState.pendingCount = 0;
  }
}

function clearRealtimeListeners() {
  for (const unsub of unsubSnapshots) {
    try {
      unsub();
    } catch {}
  }
  unsubSnapshots = [];
}

function scheduleDrain(delayMs = 500) {
  void refreshPendingCount().then(() => {
    if (cloudState.user && cloudState.pendingCount > 0 && cloudState.status === 'synced') {
      cloudState.status = 'pending';
    }
    emitState();
  });

  if (!cloudState.user || !cloudState.hasInitialServerSnapshot || cloudState.rulesBlocked) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    cloudState.status = 'offline';
    emitState();
    return;
  }

  if (drainTimer) clearTimeout(drainTimer);
  drainTimer = setTimeout(() => {
    drainTimer = null;
    void drainOutbox();
  }, delayMs);
}

function handleError(err, fallbackMsg = 'Bulut eşitleme hatası') {
  if (isPermissionDeniedError(err)) {
    cloudState.rulesBlocked = true;
    cloudState.status = 'rules_error';
    cloudState.lastError = 'Firestore kuralları users/{uid}/ne_* koleksiyonlarına izin vermiyor.';
    emitState();
    return;
  }
  if (isOfflineOrNetworkError(err)) {
    cloudState.status = 'offline';
    cloudState.lastError = '';
    emitState();
    return;
  }
  cloudState.status = 'error';
  cloudState.lastError = err?.message || fallbackMsg;
  emitState();
}

function attachRealtimeListeners(uid, fsCtx) {
  clearRealtimeListeners();
  const { firestore, fsMod } = fsCtx;

  const listenCollection = (colName, applyFn) => {
    const colRef = fsMod.collection(firestore, 'users', uid, colName);
    const unsub = fsMod.onSnapshot(
      colRef,
      { includeMetadataChanges: true },
      async (snap) => {
        if (snap.metadata?.hasPendingWrites) return;
        const changes = snap.docChanges();
        if (!changes.length) return;
        await applyFn(changes);
      },
      (err) => {
        handleError(err, `${colName} dinleme hatası`);
      }
    );
    unsubSnapshots.push(unsub);
  };

  listenCollection(NE_COLLECTIONS.folders, async (changes) => {
    const applied = [];
    for (const ch of changes) {
      if (ch.type === 'removed') continue;
      const remote = ch.doc.data();
      if (!remote || !remote.id) continue;
      const { winner, value } = reconcileEntity(store.folders.get(remote.id), remote, { preserveLocalCollapsed: true });
      if (winner === 'remote') {
        store.putFolder(value);
        applied.push(value);
      }
    }
    if (!applied.length) return;
    const repaired = repairFolderHierarchy(store);
    await flushEntities({ folders: [...applied, ...repaired] });
    cloudState.lastSyncAt = Date.now();
    emitState();
    bus.emit('cloud:reconciled', { folders: applied.length });
  });

  listenCollection(NE_COLLECTIONS.notes, async (changes) => {
    const applied = [];
    for (const ch of changes) {
      if (ch.type === 'removed') continue;
      const remote = ch.doc.data();
      if (!remote || !remote.id) continue;
      const { winner, value } = reconcileEntity(store.notes.get(remote.id), remote);
      if (winner === 'remote') {
        store.putNote(value);
        applied.push(value);
      }
    }
    if (!applied.length) return;
    await flushEntities({ notes: applied });
    const curActive = store.notes.get(store.ui.activeNoteId);
    if (!curActive || curActive.deletedAt) {
      const nextActive = store.getAllActiveNotes()[0]?.id || null;
      store.ui.activeNoteId = nextActive;
      await putMeta('lastActiveNoteId', nextActive);
    }
    cloudState.lastSyncAt = Date.now();
    emitState();
    bus.emit('cloud:reconciled', { notes: applied.length });
  });

  listenCollection(NE_COLLECTIONS.blocks, async (changes) => {
    const applied = [];
    const activeBlocks = [];
    for (const ch of changes) {
      if (ch.type === 'removed') continue;
      const remote = ch.doc.data();
      if (!remote || !remote.id) continue;
      const { winner, value } = reconcileEntity(store.blocks.get(remote.id), remote);
      if (winner === 'remote') {
        store.putBlock(value);
        applied.push(value);
        if (!value.deletedAt) activeBlocks.push(value);
      }
    }
    if (!applied.length) return;
    await flushEntities({ blocks: applied });
    cloudState.lastSyncAt = Date.now();
    emitState();
    bus.emit('cloud:reconciled', { blocks: applied.length });
    if (activeBlocks.length) {
      void ensureLocalAssetsForBlocks(fsCtx, uid, activeBlocks);
    }
  });
}

async function pullAndReconcileFromServer(user) {
  if (!user || !firebaseCtx) return false;
  const { firestore, fsMod } = firebaseCtx;
  const uid = user.uid;

  cloudState.status = 'connecting';
  cloudState.rulesBlocked = false;
  cloudState.lastError = '';
  emitState();

  const foldersCol = fsMod.collection(firestore, 'users', uid, NE_COLLECTIONS.folders);
  const notesCol = fsMod.collection(firestore, 'users', uid, NE_COLLECTIONS.notes);
  const blocksCol = fsMod.collection(firestore, 'users', uid, NE_COLLECTIONS.blocks);

  let fSnap;
  let nSnap;
  let bSnap;
  try {
    [fSnap, nSnap, bSnap] = await Promise.all([
      fsMod.getDocsFromServer(foldersCol),
      fsMod.getDocsFromServer(notesCol),
      fsMod.getDocsFromServer(blocksCol)
    ]);
  } catch (err) {
    handleError(err, 'İlk bulut oturumu doğrulaması başarısız');
    return false;
  }

  const remoteFolders = [];
  const remoteNotes = [];
  const remoteBlocks = [];
  fSnap.forEach((d) => {
    const row = d.data();
    if (row && row.id) remoteFolders.push(row);
  });
  nSnap.forEach((d) => {
    const row = d.data();
    if (row && row.id) remoteNotes.push(row);
  });
  bSnap.forEach((d) => {
    const row = d.data();
    if (row && row.id) remoteBlocks.push(row);
  });

  const remoteHasRealData =
    remoteNotes.some((n) => !n.deletedAt) || remoteFolders.some((f) => !f.deletedAt);
  const localWasSeedOnly = isSeedOnlyStore(store);

  if (localWasSeedOnly && remoteHasRealData) {
    const seedFolderIds = [...store.folders.keys()];
    const seedNoteIds = [...store.notes.keys()];
    const seedBlockIds = [...store.blocks.keys()];
    store.folders.clear();
    store.notes.clear();
    store.blocks.clear();
    store.noteBlocksIndex.clear();
    await deleteEntitiesFromIdb({
      folderIds: seedFolderIds,
      noteIds: seedNoteIds,
      blockIds: seedBlockIds
    });
  }

  const remoteFolderMap = new Map(remoteFolders.map((f) => [f.id, f]));
  const remoteNoteMap = new Map(remoteNotes.map((n) => [n.id, n]));
  const remoteBlockMap = new Map(remoteBlocks.map((b) => [b.id, b]));

  const remoteAppliedFolders = [];
  const remoteAppliedNotes = [];
  const remoteAppliedBlocks = [];

  for (const rf of remoteFolders) {
    const { winner, value } = reconcileEntity(store.folders.get(rf.id), rf, {
      preserveLocalCollapsed: true
    });
    if (winner === 'remote') {
      store.putFolder(value);
      remoteAppliedFolders.push(value);
    }
  }
  for (const rn of remoteNotes) {
    const { winner, value } = reconcileEntity(store.notes.get(rn.id), rn);
    if (winner === 'remote') {
      store.putNote(value);
      remoteAppliedNotes.push(value);
    }
  }
  for (const rb of remoteBlocks) {
    const { winner, value } = reconcileEntity(store.blocks.get(rb.id), rb);
    if (winner === 'remote') {
      store.putBlock(value);
      remoteAppliedBlocks.push(value);
    }
  }

  const toPush = [];
  if (!(localWasSeedOnly && !remoteHasRealData)) {
    for (const lf of store.folders.values()) {
      if (localWasSeedOnly && SEED_FOLDER_IDS.has(lf.id) && !lf.deletedAt) continue;
      const rf = remoteFolderMap.get(lf.id);
      const localNewer =
        !rf ||
        Number(lf.updatedAt || 0) > Number(rf.updatedAt || 0) ||
        (Number(lf.updatedAt || 0) === Number(rf.updatedAt || 0) && Boolean(lf.deletedAt) && !rf.deletedAt);
      if (localNewer) {
        toPush.push({ entityType: 'folder', entityId: lf.id, updatedAt: lf.updatedAt });
      }
    }

    for (const ln of store.notes.values()) {
      if (ln.isSeed && !ln.deletedAt) continue;
      const rn = remoteNoteMap.get(ln.id);
      const localNewer =
        !rn ||
        Number(ln.updatedAt || 0) > Number(rn.updatedAt || 0) ||
        (Number(ln.updatedAt || 0) === Number(rn.updatedAt || 0) && Boolean(ln.deletedAt) && !rn.deletedAt);
      if (localNewer) {
        toPush.push({ entityType: 'note', entityId: ln.id, updatedAt: ln.updatedAt });
      }
    }

    for (const lb of store.blocks.values()) {
      const parentNote = store.notes.get(lb.noteId);
      if (parentNote?.isSeed && !parentNote?.deletedAt) continue;
      const rb = remoteBlockMap.get(lb.id);
      const localNewer =
        !rb ||
        Number(lb.updatedAt || 0) > Number(rb.updatedAt || 0) ||
        (Number(lb.updatedAt || 0) === Number(rb.updatedAt || 0) && Boolean(lb.deletedAt) && !rb.deletedAt);
      if (localNewer) {
        toPush.push({ entityType: 'block', entityId: lb.id, updatedAt: lb.updatedAt });
      }
    }
  }

  const repairedFolders = repairFolderHierarchy(store);
  if (repairedFolders.length) {
    remoteAppliedFolders.push(...repairedFolders);
    if (!localWasSeedOnly || remoteHasRealData) {
      for (const rf of repairedFolders) {
        toPush.push({ entityType: 'folder', entityId: rf.id, updatedAt: rf.updatedAt });
      }
    }
  }

  await flushEntities({
    folders: remoteAppliedFolders,
    notes: remoteAppliedNotes,
    blocks: remoteAppliedBlocks
  });

  if (toPush.length) {
    await enqueueOutboxItems(toPush);
  }

  const curActive = store.notes.get(store.ui.activeNoteId);
  if (!curActive || curActive.deletedAt) {
    const nextActive = store.getAllActiveNotes()[0]?.id || null;
    store.ui.activeNoteId = nextActive;
    await putMeta('lastActiveNoteId', nextActive);
  }

  cloudState.hasInitialServerSnapshot = true;
  await refreshPendingCount();

  const totalApplied = remoteAppliedFolders.length + remoteAppliedNotes.length + remoteAppliedBlocks.length;
  if (totalApplied > 0 || (localWasSeedOnly && remoteHasRealData)) {
    bus.emit('cloud:reconciled', {
      folders: remoteAppliedFolders.length,
      notes: remoteAppliedNotes.length,
      blocks: remoteAppliedBlocks.length
    });
  }

  const allActiveBlocks = [...store.blocks.values()].filter((b) => !b.deletedAt);
  if (allActiveBlocks.length) {
    void ensureLocalAssetsForBlocks(firebaseCtx, uid, allActiveBlocks);
  }

  attachRealtimeListeners(uid, firebaseCtx);

  if (cloudState.pendingCount > 0) {
    await drainOutbox();
  } else {
    cloudState.status = 'synced';
    cloudState.lastSyncAt = Date.now();
    emitState();
  }
  return true;
}

async function handleAuthChange(user) {
  clearRealtimeListeners();
  currentAuthUser = user || null;
  cloudState.hasInitialServerSnapshot = false;
  cloudState.rulesBlocked = false;
  cloudState.lastError = '';
  cloudState.user = user
    ? {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || '',
        photoURL: user.photoURL || ''
      }
    : null;
  cloudState.isOwner = isOwnerUid(user?.uid);
  await refreshPendingCount();

  if (!user) {
    cloudState.status = 'signed_out';
    emitState();
    return;
  }

  try {
    localStorage.setItem('ne_cloud_hint', '1');
  } catch {}

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    cloudState.status = 'offline';
    emitState();
    return;
  }

  await pullAndReconcileFromServer(user);
}

export async function initCloudSync({ interactive = false } = {}) {
  if (initPromise) return initPromise;

  let shouldLoad = interactive;
  try {
    if (!shouldLoad && localStorage.getItem('ne_cloud_hint') === '1') shouldLoad = true;
  } catch {}

  if (!shouldLoad && typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
    try {
      const dbs = await indexedDB.databases();
      if (Array.isArray(dbs) && dbs.some((d) => d.name === 'firebaseLocalStorageDb')) {
        shouldLoad = true;
      }
    } catch {}
  }

  if (!shouldLoad) {
    await refreshPendingCount();
    emitState();
    return getCloudState();
  }

  initPromise = (async () => {
    try {
      firebaseCtx = await ensureFirebase();
      const { auth, authMod } = firebaseCtx;

      if (!initialized) {
        initialized = true;
        cloudState.initialized = true;

        bus.on('outbox:changed', () => {
          scheduleDrain(450);
        });

        window.addEventListener('online', () => {
          if (!currentAuthUser) return;
          if (!cloudState.hasInitialServerSnapshot) {
            void pullAndReconcileFromServer(currentAuthUser);
          } else {
            scheduleDrain(250);
          }
        });

        window.addEventListener('offline', () => {
          if (currentAuthUser) {
            cloudState.status = 'offline';
            emitState();
          }
        });

        await new Promise((resolve) => {
          let settled = false;
          unsubAuth = authMod.onAuthStateChanged(auth, async (user) => {
            await handleAuthChange(user);
            if (!settled) {
              settled = true;
              resolve();
            }
          });
        });
      }

      return getCloudState();
    } catch (err) {
      initPromise = null;
      handleError(err, 'Firebase başlatılamadı');
      return getCloudState();
    }
  })();

  return initPromise;
}

export async function getActiveCloudContext() {
  await initCloudSync({ interactive: true });
  if (!firebaseCtx || !currentAuthUser) {
    throw new Error('Önce Google hesabınızla giriş yapmalısınız.');
  }
  return {
    fsCtx: firebaseCtx,
    user: currentAuthUser,
    isOwner: isOwnerUid(currentAuthUser.uid)
  };
}

export async function signInGoogle() {
  try {
    localStorage.setItem('ne_cloud_hint', '1');
  } catch {}

  if (!firebaseCtx) {
    initPromise = null;
    await initCloudSync({ interactive: true });
  }
  if (!firebaseCtx) throw new Error('Bulut altyapısı yüklenemedi.');

  const { auth, authMod, provider } = firebaseCtx;
  try {
    await authMod.signInWithPopup(auth, provider);
  } catch (err) {
    const code = err?.code || '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await authMod.signInWithRedirect(auth, provider);
      return;
    }
    if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
      throw err;
    }
  }
}

export async function signOutGoogle() {
  clearRealtimeListeners();
  cloudState.hasInitialServerSnapshot = false;
  cloudState.rulesBlocked = false;
  cloudState.lastError = '';
  try {
    localStorage.removeItem('ne_cloud_hint');
  } catch {}
  if (firebaseCtx) {
    await firebaseCtx.authMod.signOut(firebaseCtx.auth);
  }
  currentAuthUser = null;
  cloudState.user = null;
  cloudState.isOwner = false;
  cloudState.status = 'signed_out';
  emitState();
}

export async function drainOutbox() {
  if (!currentAuthUser || !firebaseCtx || !cloudState.hasInitialServerSnapshot || cloudState.rulesBlocked) {
    return 0;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    cloudState.status = 'offline';
    emitState();
    return 0;
  }
  if (draining) {
    drainRequestedAgain = true;
    return 0;
  }

  draining = true;
  let totalDrained = 0;

  try {
    const { firestore, fsMod } = firebaseCtx;
    const uid = currentAuthUser.uid;
    const owner = isOwnerUid(uid);
    const seedOnly = isSeedOnlyStore(store);

    const foldersCol = fsMod.collection(firestore, 'users', uid, NE_COLLECTIONS.folders);
    const notesCol = fsMod.collection(firestore, 'users', uid, NE_COLLECTIONS.notes);
    const blocksCol = fsMod.collection(firestore, 'users', uid, NE_COLLECTIONS.blocks);
    const trashCol = fsMod.collection(firestore, 'users', uid, NE_COLLECTIONS.trash);
    const metaCol = fsMod.collection(firestore, 'users', uid, NE_COLLECTIONS.meta);

    while (true) {
      const pending = await getPendingOutbox();
      if (!pending.length) break;

      cloudState.status = 'syncing';
      cloudState.pendingCount = pending.length;
      emitState();

      const slice = pending.slice(0, BATCH_WRITE_LIMIT);
      const batch = fsMod.writeBatch(firestore);
      const handledSeqs = [];
      let batchOps = 0;

      for (const item of slice) {
        if (item.entityType === 'asset') {
          await uploadAssetIfNeeded(firebaseCtx, uid, item.entityId);
          handledSeqs.push(item.seq);
          continue;
        }

        if (item.entityType === 'folder') {
          const folder = store.folders.get(item.entityId);
          if (!folder || (seedOnly && SEED_FOLDER_IDS.has(folder.id) && !folder.deletedAt)) {
            handledSeqs.push(item.seq);
            continue;
          }
          batch.set(fsMod.doc(foldersCol, folder.id), serializeFolderForCloud(folder));
          batchOps += 1;
          handledSeqs.push(item.seq);
          continue;
        }

        if (item.entityType === 'block') {
          const blk = store.blocks.get(item.entityId);
          const parentNote = blk ? store.notes.get(blk.noteId) : null;
          if (!blk || (parentNote?.isSeed && !parentNote?.deletedAt)) {
            handledSeqs.push(item.seq);
            continue;
          }
          if (!blk.deletedAt) {
            const assetHashes = extractAssetHashesFromBlock(blk);
            for (const h of assetHashes) {
              await uploadAssetIfNeeded(firebaseCtx, uid, h);
            }
          }
          batch.set(fsMod.doc(blocksCol, blk.id), serializeBlockForCloud(blk));
          batchOps += 1;
          handledSeqs.push(item.seq);
          continue;
        }

        if (item.entityType === 'note') {
          const note = store.notes.get(item.entityId);
          if (!note || (note.isSeed && !note.deletedAt)) {
            handledSeqs.push(item.seq);
            continue;
          }
          batch.set(fsMod.doc(notesCol, note.id), serializeNoteForCloud(note));
          batchOps += 1;

          if (owner) {
            if (note.deletedAt && !note.isSeed) {
              const idSet = store.noteBlocksIndex.get(note.id) || new Set();
              const noteBlocks = [];
              for (const bid of idSet) {
                const blk = store.blocks.get(bid);
                if (blk) {
                  noteBlocks.push(blk);
                  for (const h of extractAssetHashesFromBlock(blk)) {
                    await uploadAssetIfNeeded(firebaseCtx, uid, h);
                  }
                }
              }
              batch.set(fsMod.doc(trashCol, note.id), {
                id: note.id,
                title: note.title || 'Adsız Not',
                deletedAt: Number(note.deletedAt || Date.now()),
                blockCount: noteBlocks.length,
                note: serializeNoteForCloud(note),
                blocks: noteBlocks.map((b) => serializeBlockForCloud(b))
              });
              batchOps += 1;
            } else if (!note.deletedAt) {
              batch.delete(fsMod.doc(trashCol, note.id));
              batchOps += 1;
            }
          }

          handledSeqs.push(item.seq);
          continue;
        }

        handledSeqs.push(item.seq);
      }

      if (batchOps > 0) {
        batch.set(fsMod.doc(metaCol, 'state'), {
          version: NE_VERSION,
          updatedAt: Date.now()
        });
        await batch.commit();
      }

      await removeOutboxSeqs(handledSeqs);
      totalDrained += handledSeqs.length;
    }

    await refreshPendingCount();
    cloudState.status = cloudState.pendingCount > 0 ? 'pending' : 'synced';
    cloudState.lastSyncAt = Date.now();
    cloudState.lastError = '';
    emitState();
  } catch (err) {
    await refreshPendingCount();
    handleError(err, 'Bulut kuyruğu gönderilemedi');
  } finally {
    draining = false;
    if (drainRequestedAgain) {
      drainRequestedAgain = false;
      void drainOutbox();
    }
  }

  return totalDrained;
}

export async function forceRefreshFromCloud() {
  if (!firebaseCtx) {
    initPromise = null;
    await initCloudSync({ interactive: true });
  }
  if (!currentAuthUser) {
    throw new Error('Önce Google hesabınızla giriş yapın.');
  }
  const ok = await pullAndReconcileFromServer(currentAuthUser);
  if (ok) {
    await drainOutbox();
  }
  return getCloudState();
}

export function disposeCloudListeners() {
  clearRealtimeListeners();
  if (typeof unsubAuth === 'function') {
    try { unsubAuth(); } catch {}
    unsubAuth = null;
  }
}
