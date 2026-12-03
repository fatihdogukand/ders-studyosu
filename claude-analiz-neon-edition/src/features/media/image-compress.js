import { storeAssetBlob } from '../../data/assets.js';

let imgWorker = null;
let imgReqSeq = 0;
const imgPending = new Map();

function ensureImageWorker() {
  if (imgWorker || typeof Worker === 'undefined') return imgWorker;
  try {
    imgWorker = new Worker(new URL('../../../workers/image.worker.js', import.meta.url));
    imgWorker.addEventListener('message', (e) => {
      const msg = e.data || {};
      const res = imgPending.get(msg.reqId);
      if (!res) return;
      imgPending.delete(msg.reqId);
      res(msg);
    });
    imgWorker.addEventListener('error', () => {
      imgWorker = null;
      for (const [, res] of imgPending) res({ ok: false, fallback: true });
      imgPending.clear();
    });
  } catch {
    imgWorker = null;
  }
  return imgWorker;
}

async function compressOnMainThread(blob, { targetKb = 55, maxDim = 1400, bgColor = '#ffffff' } = {}) {
  const bmp = await createImageBitmap(blob);
  const targetBytes = Math.max(12 * 1024, Number(targetKb) * 1024);
  const scaleFactors = [1, 0.72, 0.5];
  const qualities = [0.84, 0.72, 0.60, 0.48, 0.36, 0.28];

  let bestBlob = null;
  let bestW = bmp.width;
  let bestH = bmp.height;

  try {
    for (const sFactor of scaleFactors) {
      const baseScale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height)) * sFactor;
      const w = Math.max(1, Math.round(bmp.width * baseScale));
      const h = Math.max(1, Math.round(bmp.height * baseScale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bmp, 0, 0, w, h);

      for (const q of qualities) {
        const out = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
        if (!out) continue;
        bestBlob = out;
        bestW = w;
        bestH = h;
        if (out.size <= targetBytes) {
          return { blob: out, width: w, height: h, bytes: out.size };
        }
      }
    }
  } finally {
    bmp.close?.();
  }

  return {
    blob: bestBlob || blob,
    width: bestW,
    height: bestH,
    bytes: bestBlob ? bestBlob.size : blob.size
  };
}

export async function compressImageToTarget(fileOrBlob, opts = {}) {
  const { targetKb = 55, maxDim = 1400, bgColor = '#ffffff' } = opts;
  if (!fileOrBlob) throw new Error('Geçersiz görsel dosyası');

  // Small SVG or tiny JPEG already below target stays compact as-is unless transparency flattening needed
  if (fileOrBlob.type === 'image/jpeg' && fileOrBlob.size <= targetKb * 1024) {
    try {
      const bmp = await createImageBitmap(fileOrBlob);
      const dims = { width: bmp.width, height: bmp.height };
      bmp.close?.();
      return { blob: fileOrBlob, width: dims.width, height: dims.height, bytes: fileOrBlob.size };
    } catch {}
  }

  const w = ensureImageWorker();
  if (w) {
    imgReqSeq += 1;
    const reqId = imgReqSeq;
    const workerRes = await new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (imgPending.has(reqId)) {
          imgPending.delete(reqId);
          resolve({ ok: false, fallback: true });
        }
      }, 6000);
      imgPending.set(reqId, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      w.postMessage({ reqId, blob: fileOrBlob, targetKb, maxDim, bgColor });
    });

    if (workerRes?.ok && workerRes.blob) {
      return {
        blob: workerRes.blob,
        width: workerRes.width,
        height: workerRes.height,
        bytes: workerRes.bytes
      };
    }
  }

  try {
    return await compressOnMainThread(fileOrBlob, { targetKb, maxDim, bgColor });
  } catch {
    return { blob: fileOrBlob, width: 0, height: 0, bytes: fileOrBlob.size || 0 };
  }
}

export async function dataUrlToBlob(dataUrl) {
  const match = /^data:([^;,]+)?(?:;base64)?,(.*)$/i.exec(dataUrl || '');
  if (!match) return null;
  const mime = match[1] || 'image/png';
  const isBase64 = /;base64,/i.test(dataUrl);
  let bytes;
  if (isBase64) {
    const bin = atob(match[2]);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  } else {
    bytes = new TextEncoder().encode(decodeURIComponent(match[2]));
  }
  return new Blob([bytes], { type: mime });
}

export async function compressDataUrlToAsset(dataUrl, opts = {}) {
  const rawBlob = await dataUrlToBlob(dataUrl);
  if (!rawBlob) return null;
  const compressed = await compressImageToTarget(rawBlob, opts);
  const hash = await storeAssetBlob(compressed.blob, {
    mime: compressed.blob.type || 'image/jpeg',
    width: compressed.width,
    height: compressed.height
  });
  return { hash, ...compressed };
}
