import { bus } from '../../core/bus.js';
import { blobToDataUrl, dataUrlToBlob, getAssetRecord, putAssetRecordWithHash } from '../assets.js';
import { getMeta, putMeta } from '../repos.js';
import { NE_COLLECTIONS } from './firebase-client.js';
import { extractAssetHashesFromBlock } from './outbox.js';

const ASSET_CHUNK_CHARS = 550000;
const META_CACHE_KEY = 'cloud_uploaded_assets';

let uploadedHashesCache = null;
const inFlightDownloads = new Map();
const inFlightUploads = new Map();

async function getUploadedSet() {
  if (uploadedHashesCache) return uploadedHashesCache;
  try {
    const saved = await getMeta(META_CACHE_KEY);
    uploadedHashesCache = new Set(Array.isArray(saved) ? saved : []);
  } catch {
    uploadedHashesCache = new Set();
  }
  return uploadedHashesCache;
}

async function markAssetUploaded(hash) {
  const set = await getUploadedSet();
  set.add(hash);
  try {
    await putMeta(META_CACHE_KEY, [...set].slice(-2000));
  } catch {}
}

export async function uploadAssetIfNeeded(fsCtx, uid, hash) {
  if (!hash || !uid || !fsCtx) return false;
  const set = await getUploadedSet();
  if (set.has(hash)) return true;
  if (inFlightUploads.has(hash)) return inFlightUploads.get(hash);

  const task = (async () => {
    const row = await getAssetRecord(hash);
    if (!row || !row.blob) return false;

    const { firestore, fsMod } = fsCtx;
    const assetsCol = fsMod.collection(firestore, 'users', uid, NE_COLLECTIONS.assets);
    const headerRef = fsMod.doc(assetsCol, hash);

    const existing = await fsMod.getDoc(headerRef);
    if (existing.exists()) {
      await markAssetUploaded(hash);
      return true;
    }

    const urlStr = await blobToDataUrl(row.blob);
    const baseMeta = {
      hash,
      mime: row.mime || row.blob.type || 'image/jpeg',
      width: Number(row.width || 0),
      height: Number(row.height || 0),
      bytes: Number(row.bytes || row.blob.size || 0),
      createdAt: Number(row.createdAt || Date.now())
    };

    if (urlStr.length <= ASSET_CHUNK_CHARS) {
      await fsMod.setDoc(headerRef, {
        ...baseMeta,
        chunkCount: 0,
        contentStr: urlStr
      });
    } else {
      const chunks = [];
      for (let i = 0; i < urlStr.length; i += ASSET_CHUNK_CHARS) {
        chunks.push(urlStr.slice(i, i + ASSET_CHUNK_CHARS));
      }
      const batch = fsMod.writeBatch(firestore);
      batch.set(headerRef, {
        ...baseMeta,
        chunkCount: chunks.length
      });
      chunks.forEach((chunkStr, idx) => {
        batch.set(fsMod.doc(assetsCol, `${hash}_c${idx}`), {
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

  inFlightUploads.set(hash, task);
  try {
    return await task;
  } finally {
    inFlightUploads.delete(hash);
  }
}

export async function downloadAssetIfMissing(fsCtx, uid, hash) {
  if (!hash || !uid || !fsCtx) return false;
  const existingLocal = await getAssetRecord(hash);
  if (existingLocal && existingLocal.blob) return true;
  if (inFlightDownloads.has(hash)) return inFlightDownloads.get(hash);

  const task = (async () => {
    const { firestore, fsMod } = fsCtx;
    const assetsCol = fsMod.collection(firestore, 'users', uid, NE_COLLECTIONS.assets);
    const headerSnap = await fsMod.getDoc(fsMod.doc(assetsCol, hash));
    if (!headerSnap.exists()) return false;

    const info = headerSnap.data();
    let fullUrl = info.contentStr || '';
    const chunkCount = Number(info.chunkCount || 0);

    if (!fullUrl && chunkCount > 0) {
      const chunkRefs = [];
      for (let i = 0; i < chunkCount; i += 1) {
        chunkRefs.push(fsMod.getDoc(fsMod.doc(assetsCol, `${hash}_c${i}`)));
      }
      const snaps = await Promise.all(chunkRefs);
      const parts = [];
      for (const s of snaps) {
        if (!s.exists()) return false;
        parts.push(s.data()?.contentStr || '');
      }
      fullUrl = parts.join('');
    }

    if (!fullUrl) return false;
    const blob = dataUrlToBlob(fullUrl);
    if (!blob) return false;

    await putAssetRecordWithHash(hash, blob, {
      mime: info.mime || blob.type,
      width: info.width,
      height: info.height,
      createdAt: info.createdAt
    });
    await markAssetUploaded(hash);
    bus.emit('asset:hydrated', { hash });
    return true;
  })();

  inFlightDownloads.set(hash, task);
  try {
    return await task;
  } finally {
    inFlightDownloads.delete(hash);
  }
}

export async function ensureLocalAssetsForBlocks(fsCtx, uid, blocks = []) {
  if (!fsCtx || !uid || !Array.isArray(blocks) || !blocks.length) return 0;
  const needed = new Set();
  for (const blk of blocks) {
    for (const h of extractAssetHashesFromBlock(blk)) {
      needed.add(h);
    }
  }
  if (!needed.size) return 0;

  const list = [...needed];
  const CONCURRENCY = 4;
  let downloaded = 0;
  for (let i = 0; i < list.length; i += CONCURRENCY) {
    const slice = list.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      slice.map((h) => downloadAssetIfMissing(fsCtx, uid, h).catch(() => false))
    );
    for (const ok of results) {
      if (ok) downloaded += 1;
    }
  }
  return downloaded;
}
