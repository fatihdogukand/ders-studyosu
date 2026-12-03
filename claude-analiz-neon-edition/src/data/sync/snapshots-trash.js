import { NE_VERSION } from '../../version.js';
import { store } from '../../core/store.js';
import { bus } from '../../core/bus.js';
import { flushEntities, putMeta } from '../repos.js';
import { NE_COLLECTIONS } from './firebase-client.js';
import { ensureLocalAssetsForBlocks, uploadAssetIfNeeded } from './assets-sync.js';
import { drainOutbox, getActiveCloudContext } from './cloud-sync.js';
import { enqueueOutboxItems, extractAssetHashesFromBlock } from './outbox.js';
import {
  repairFolderHierarchy,
  serializeBlockForCloud,
  serializeFolderForCloud,
  serializeNoteForCloud
} from './reconcile.js';

const SNAPSHOT_CHUNK_CHARS = 450000;

async function fetchCollectionServerFirst(fsMod, colRef) {
  try {
    return await fsMod.getDocsFromServer(colRef);
  } catch {
    return fsMod.getDocs(colRef);
  }
}

export async function createCloudSnapshot(customLabel = '') {
  const { fsCtx, user } = await getActiveCloudContext();
  const { firestore, fsMod } = fsCtx;

  const folders = store.getAllActiveFolders().map((f) => serializeFolderForCloud(f));
  const notes = store
    .getAllActiveNotes()
    .filter((n) => !n.isSeed)
    .map((n) => serializeNoteForCloud(n));

  const validNoteIds = new Set(notes.map((n) => n.id));
  const rawBlocks = [...store.blocks.values()].filter((b) => !b.deletedAt && validNoteIds.has(b.noteId));

  const neededAssets = new Set();
  for (const blk of rawBlocks) {
    for (const h of extractAssetHashesFromBlock(blk)) {
      neededAssets.add(h);
    }
  }
  for (const h of neededAssets) {
    await uploadAssetIfNeeded(fsCtx, user.uid, h);
  }

  const blocks = rawBlocks.map((b) => serializeBlockForCloud(b));
  const ts = Date.now();
  const snapId = `snap_${ts}`;
  const payloadStr = JSON.stringify({
    format: 'sohbet-okulu-ne-snapshot-v1',
    version: NE_VERSION,
    createdAt: ts,
    folders,
    notes,
    blocks
  });

  const totalBytes = new Blob([payloadStr]).size;
  const chunks = [];
  for (let i = 0; i < payloadStr.length; i += SNAPSHOT_CHUNK_CHARS) {
    chunks.push(payloadStr.slice(i, i + SNAPSHOT_CHUNK_CHARS));
  }
  if (!chunks.length) chunks.push('{}');

  const snapCol = fsMod.collection(firestore, 'users', user.uid, NE_COLLECTIONS.snapshots);
  const headerPayload = {
    id: snapId,
    createdAt: ts,
    label: String(customLabel || '').trim() || `Anlık Görüntü · ${new Date(ts).toLocaleString('tr-TR')}`,
    folderCount: folders.length,
    noteCount: notes.length,
    blockCount: blocks.length,
    totalBytes,
    chunkCount: chunks.length
  };

  const batch = fsMod.writeBatch(firestore);
  batch.set(fsMod.doc(snapCol, snapId), headerPayload);
  chunks.forEach((chunkStr, idx) => {
    batch.set(fsMod.doc(snapCol, `${snapId}_c${idx}`), {
      snapshotId: snapId,
      chunkIndex: idx,
      dataStr: chunkStr
    });
  });
  await batch.commit();

  return headerPayload;
}

export async function listCloudSnapshots() {
  const { fsCtx, user } = await getActiveCloudContext();
  const { firestore, fsMod } = fsCtx;
  const snapCol = fsMod.collection(firestore, 'users', user.uid, NE_COLLECTIONS.snapshots);
  const snap = await fetchCollectionServerFirst(fsMod, snapCol);

  const headers = [];
  snap.forEach((d) => {
    const row = d.data();
    if (row && !row.snapshotId && row.id) {
      headers.push(row);
    }
  });
  headers.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  return headers;
}

export async function restoreCloudSnapshot(snapId) {
  if (!snapId) return false;
  const { fsCtx, user } = await getActiveCloudContext();
  const { firestore, fsMod } = fsCtx;
  const snapCol = fsMod.collection(firestore, 'users', user.uid, NE_COLLECTIONS.snapshots);
  const snap = await fetchCollectionServerFirst(fsMod, snapCol);

  let header = null;
  const chunks = [];
  snap.forEach((d) => {
    const row = d.data();
    if (!row) return;
    if (d.id === snapId && !row.snapshotId) header = row;
    else if (row.snapshotId === snapId) chunks.push(row);
  });

  if (!header || !chunks.length) {
    throw new Error('Seçilen anlık görüntünün parçaları bulunamadı.');
  }

  chunks.sort((a, b) => Number(a.chunkIndex || 0) - Number(b.chunkIndex || 0));
  const rawStr = chunks.map((c) => c.dataStr || '').join('');
  const parsed = JSON.parse(rawStr);

  const now = Date.now();
  const folders = (parsed.folders || []).map((f) => ({
    ...f,
    collapsedLocal: Boolean(store.folders.get(f.id)?.collapsedLocal),
    deletedAt: null,
    updatedAt: now
  }));
  const notes = (parsed.notes || []).map((n) => ({
    ...n,
    isSeed: false,
    deletedAt: null,
    updatedAt: now
  }));
  const blocks = (parsed.blocks || []).map((b) => ({
    ...b,
    deletedAt: null,
    updatedAt: now
  }));

  for (const f of folders) store.putFolder(f);
  for (const n of notes) store.putNote(n);
  for (const b of blocks) store.putBlock(b);
  const repaired = repairFolderHierarchy(store);

  await flushEntities({ folders: [...folders, ...repaired], notes, blocks });

  const outboxItems = [
    ...folders.map((f) => ({ entityType: 'folder', entityId: f.id, updatedAt: now })),
    ...repaired.map((f) => ({ entityType: 'folder', entityId: f.id, updatedAt: now })),
    ...notes.map((n) => ({ entityType: 'note', entityId: n.id, updatedAt: now })),
    ...blocks.map((b) => ({ entityType: 'block', entityId: b.id, updatedAt: now }))
  ];
  await enqueueOutboxItems(outboxItems);

  if (notes[0]?.id) {
    store.ui.activeNoteId = notes[0].id;
    await putMeta('lastActiveNoteId', notes[0].id);
  }

  bus.emit('cloud:reconciled', { fullReload: true });
  void ensureLocalAssetsForBlocks(fsCtx, user.uid, blocks);
  void drainOutbox();
  return true;
}

export async function deleteCloudSnapshot(snapId) {
  if (!snapId) return;
  const { fsCtx, user } = await getActiveCloudContext();
  const { firestore, fsMod } = fsCtx;
  const snapCol = fsMod.collection(firestore, 'users', user.uid, NE_COLLECTIONS.snapshots);
  const snap = await fsMod.getDocs(snapCol);
  const batch = fsMod.writeBatch(firestore);
  snap.forEach((d) => {
    const row = d.data();
    if (d.id === snapId || row?.snapshotId === snapId) {
      batch.delete(fsMod.doc(snapCol, d.id));
    }
  });
  await batch.commit();
}

export async function listCloudTrash() {
  const { fsCtx, user, isOwner } = await getActiveCloudContext();
  if (!isOwner) return [];
  const { firestore, fsMod } = fsCtx;
  const trashCol = fsMod.collection(firestore, 'users', user.uid, NE_COLLECTIONS.trash);
  const snap = await fetchCollectionServerFirst(fsMod, trashCol);

  const items = [];
  snap.forEach((d) => {
    const row = d.data();
    if (row && row.id) items.push(row);
  });
  items.sort((a, b) => Number(b.deletedAt || 0) - Number(a.deletedAt || 0));
  return items;
}

export async function restoreCloudTrashNote(noteId) {
  if (!noteId) return false;
  const { fsCtx, user, isOwner } = await getActiveCloudContext();
  if (!isOwner) throw new Error('Çöp kutusu yalnızca yönetici hesabına açıktır.');

  const { firestore, fsMod } = fsCtx;
  const trashRef = fsMod.doc(firestore, 'users', user.uid, NE_COLLECTIONS.trash, noteId);
  const snap = await fsMod.getDoc(trashRef);
  if (!snap.exists()) return false;

  const row = snap.data();
  const now = Date.now();
  const note = {
    ...(row.note || { id: noteId, title: row.title || 'Kurtarılan Not' }),
    id: noteId,
    isSeed: false,
    deletedAt: null,
    updatedAt: now
  };
  if (note.folderId && (!store.folders.get(note.folderId) || store.folders.get(note.folderId).deletedAt)) {
    note.folderId = null;
  }

  const blocks = (Array.isArray(row.blocks) ? row.blocks : []).map((b) => ({
    ...b,
    noteId,
    deletedAt: null,
    updatedAt: now
  }));

  store.putNote(note);
  for (const b of blocks) store.putBlock(b);
  await flushEntities({ notes: [note], blocks });

  await enqueueOutboxItems([
    { entityType: 'note', entityId: note.id, updatedAt: now },
    ...blocks.map((b) => ({ entityType: 'block', entityId: b.id, updatedAt: now }))
  ]);

  await fsMod.deleteDoc(trashRef);

  store.ui.activeNoteId = note.id;
  await putMeta('lastActiveNoteId', note.id);
  bus.emit('cloud:reconciled', { restoredNoteId: note.id });
  void ensureLocalAssetsForBlocks(fsCtx, user.uid, blocks);
  void drainOutbox();
  return true;
}

export async function purgeCloudTrashNote(noteId) {
  if (!noteId) return;
  const { fsCtx, user, isOwner } = await getActiveCloudContext();
  if (!isOwner) return;
  const { firestore, fsMod } = fsCtx;
  await fsMod.deleteDoc(fsMod.doc(firestore, 'users', user.uid, NE_COLLECTIONS.trash, noteId));
}

export async function emptyCloudTrash() {
  const { fsCtx, user, isOwner } = await getActiveCloudContext();
  if (!isOwner) return 0;
  const { firestore, fsMod } = fsCtx;
  const trashCol = fsMod.collection(firestore, 'users', user.uid, NE_COLLECTIONS.trash);
  const snap = await fsMod.getDocs(trashCol);
  if (snap.empty) return 0;
  const batch = fsMod.writeBatch(firestore);
  let count = 0;
  snap.forEach((d) => {
    batch.delete(fsMod.doc(trashCol, d.id));
    count += 1;
  });
  await batch.commit();
  return count;
}
