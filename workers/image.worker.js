async function compressBitmapInOffscreen(blob, { targetKb = 55, maxDim = 1400, bgColor = '#ffffff' } = {}) {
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
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bmp, 0, 0, w, h);

      for (const q of qualities) {
        const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: q });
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

self.addEventListener('message', async (e) => {
  const msg = e.data || {};
  const { reqId, blob, targetKb = 55, maxDim = 1400, bgColor = '#ffffff' } = msg;

  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    self.postMessage({ reqId, ok: false, fallback: true });
    return;
  }

  try {
    const res = await compressBitmapInOffscreen(blob, { targetKb, maxDim, bgColor });
    self.postMessage({ reqId, ok: true, ...res });
  } catch (err) {
    self.postMessage({ reqId, ok: false, fallback: true, error: err?.message || 'worker_error' });
  }
});
