import { MEMORY_STORES, idbReq, runTx } from './db.js';

const objectUrlCache = new Map();

function fallbackHashHex(bytes) {
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i] + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `fnv_${p1}${p2}_${bytes.length.toString(16)}`;
}

export async function sha256Hex(arrayBuffer) {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const digest = await crypto.subtle.digest('SHA-256', arrayBuffer);
    const view = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < view.length; i += 1) {
      hex += view[i].toString(16).padStart(2, '0');
    }
    return hex;
  }
  return fallbackHashHex(new Uint8Array(arrayBuffer));
}

export async function putAssetRecordWithHash(hash, blob, meta = {}) {
  if (!hash || !blob) return null;
  const record = {
    hash,
    blob,
    mime: blob.type || meta.mime || 'image/jpeg',
    width: Number(meta.width || 0),
    height: Number(meta.height || 0),
    bytes: blob.size,
    createdAt: Number(meta.createdAt || Date.now())
  };

  await runTx(['assets'], 'readwrite', async (tx) => {
    if (!tx) {
      if (!MEMORY_STORES.assets.has(hash)) MEMORY_STORES.assets.set(hash, record);
      return;
    }
    const os = tx.objectStore('assets');
    const existing = await idbReq(os.get(hash));
    if (!existing) os.put(record);
  });

  if (!objectUrlCache.has(hash)) {
    objectUrlCache.set(hash, URL.createObjectURL(blob));
  }
  return hash;
}

export async function storeAssetBlob(blob, meta = {}) {
  const buf = await blob.arrayBuffer();
  const hash = await sha256Hex(buf);
  return putAssetRecordWithHash(hash, blob, meta);
}

export function dataUrlToBlob(dataUrl) {
  const match = /^data:([^;,]+)?(?:;base64)?,(.*)$/i.exec(dataUrl || '');
  if (!match) return null;
  const mime = match[1] || 'application/octet-stream';
  const isBase64 = /;base64,/i.test(dataUrl);
  let bytes;
  if (isBase64) {
    const bin = atob(match[2]);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  } else {
    const decoded = decodeURIComponent(match[2]);
    bytes = new TextEncoder().encode(decoded);
  }
  return new Blob([bytes], { type: mime });
}

export async function dataUrlToAssetHash(dataUrl) {
  const blob = dataUrlToBlob(dataUrl);
  if (!blob) return null;
  return storeAssetBlob(blob, { mime: blob.type });
}

export async function getAssetRecord(hash) {
  if (!hash) return null;
  return runTx(['assets'], 'readonly', async (tx) => {
    if (!tx) return MEMORY_STORES.assets.get(hash) || null;
    return (await idbReq(tx.objectStore('assets').get(hash))) || null;
  });
}

export async function deleteAssetRecord(hash) {
  if (!hash) return false;
  const cached = objectUrlCache.get(hash);
  if (cached) {
    try { URL.revokeObjectURL(cached); } catch {}
    objectUrlCache.delete(hash);
  }
  await runTx(['assets'], 'readwrite', async (tx) => {
    if (!tx) {
      MEMORY_STORES.assets.delete(hash);
      return;
    }
    tx.objectStore('assets').delete(hash);
  });
  return true;
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Blob okunamadı'));
    reader.readAsDataURL(blob);
  });
}

export async function getAssetDataUrl(hash) {
  const row = await getAssetRecord(hash);
  if (!row || !row.blob) return '';
  return blobToDataUrl(row.blob);
}

export async function inlineAssetsAsDataUrls(html) {
  if (!html || !html.includes('data-asset')) return html || '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const imgs = [...doc.querySelectorAll('img[data-asset]')];
  if (!imgs.length) return html;
  await Promise.all(
    imgs.map(async (img) => {
      const hash = img.getAttribute('data-asset');
      if (!hash) return;
      const dataUrl = await getAssetDataUrl(hash);
      if (dataUrl) {
        img.setAttribute('src', dataUrl);
      }
    })
  );
  return doc.body.innerHTML;
}

export async function getAssetObjectUrl(hash) {
  if (!hash) return '';
  if (objectUrlCache.has(hash)) return objectUrlCache.get(hash);

  const row = await getAssetRecord(hash);
  if (!row || !row.blob) return '';
  const url = URL.createObjectURL(row.blob);
  objectUrlCache.set(hash, url);
  return url;
}

export async function hydrateAssetsInElement(rootEl) {
  if (!rootEl) return;
  const imgs = rootEl.querySelectorAll('img[data-asset]');
  if (!imgs.length) return;
  await Promise.all(
    [...imgs].map(async (img) => {
      const hash = img.getAttribute('data-asset');
      if (!hash) return;
      const url = await getAssetObjectUrl(hash);
      if (url && img.getAttribute('src') !== url) {
        img.setAttribute('src', url);
      }
    })
  );
}

export async function hydrateAssetHashInElement(rootEl, hash) {
  if (!rootEl || !hash) return;
  const imgs = rootEl.querySelectorAll(`img[data-asset="${hash}"]`);
  if (!imgs.length) return;
  const url = await getAssetObjectUrl(hash);
  if (!url) return;
  imgs.forEach((img) => {
    if (img.getAttribute('src') !== url) {
      img.setAttribute('src', url);
    }
  });
}

export function dehydrateAssetsInHtml(html) {
  if (!html || !html.includes('data-asset')) return html || '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('img[data-asset]').forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (src.startsWith('blob:')) {
      img.removeAttribute('src');
    }
  });
  return doc.body.innerHTML;
}
