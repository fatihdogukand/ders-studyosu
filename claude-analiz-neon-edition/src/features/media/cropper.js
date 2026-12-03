import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { getAssetDataUrl, storeAssetBlob } from '../../data/assets.js';
import { showToast } from '../../ui/toast.js';
import { editSession } from '../editor/session.js';
import { compressImageToTarget } from './image-compress.js';

export async function openImageCropper({ imgSrc, blockId, assetHash }) {
  const block = store.blocks.get(blockId);
  if (!block) return;

  let resolvedSrc = imgSrc;
  if ((!resolvedSrc || resolvedSrc.startsWith('blob:')) && assetHash) {
    const dataUrl = await getAssetDataUrl(assetHash);
    if (dataUrl) resolvedSrc = dataUrl;
  }
  if (!resolvedSrc) return;

  const overlay = document.createElement('div');
  overlay.className = 'media-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Görsel Kırp');

  const bar = document.createElement('div');
  bar.className = 'media-overlay-bar';
  const title = document.createElement('span');
  title.className = 'media-overlay-title';
  title.textContent = '✂️ Görsel Kırp (Kırpmak istediğiniz alanı sürükleyip seçin)';

  const actions = document.createElement('div');
  actions.className = 'media-overlay-actions';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'tb-btn';
  resetBtn.textContent = '↺ Tamamını Seç';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'tb-btn';
  cancelBtn.textContent = 'İptal';

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'tb-btn is-active';
  saveBtn.textContent = '✓ Kırp ve Kaydet';

  actions.append(resetBtn, cancelBtn, saveBtn);
  bar.append(title, actions);

  const stageWrap = document.createElement('div');
  stageWrap.className = 'media-overlay-stage';

  const stage = document.createElement('div');
  stage.className = 'crop-stage';

  const img = document.createElement('img');
  img.src = resolvedSrc;
  img.alt = 'Kırpılacak görsel';
  img.draggable = false;

  const selBox = document.createElement('div');
  selBox.className = 'crop-box';

  stage.append(img, selBox);
  stageWrap.appendChild(stage);
  overlay.append(bar, stageWrap);
  document.body.appendChild(overlay);

  // Crop rectangle normalized in [0..1] image coordinates
  let rectNorm = { x: 0.08, y: 0.08, w: 0.84, h: 0.84 };
  let dragStart = null;

  const renderCropBox = () => {
    const iw = img.clientWidth;
    const ih = img.clientHeight;
    if (!iw || !ih) return;
    selBox.style.left = `${Math.round(rectNorm.x * iw)}px`;
    selBox.style.top = `${Math.round(rectNorm.y * ih)}px`;
    selBox.style.width = `${Math.max(16, Math.round(rectNorm.w * iw))}px`;
    selBox.style.height = `${Math.max(16, Math.round(rectNorm.h * ih))}px`;
  };

  img.addEventListener('load', renderCropBox);
  window.addEventListener('resize', renderCropBox);

  stage.addEventListener('pointerdown', (e) => {
    const bounds = img.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    const sx = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
    const sy = Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height));
    dragStart = { sx, sy };
  });

  stage.addEventListener('pointermove', (e) => {
    if (!dragStart) return;
    const bounds = img.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const cx = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
    const cy = Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height));
    const x = Math.min(dragStart.sx, cx);
    const y = Math.min(dragStart.sy, cy);
    const w = Math.max(0.04, Math.abs(cx - dragStart.sx));
    const h = Math.max(0.04, Math.abs(cy - dragStart.sy));
    rectNorm = { x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) };
    renderCropBox();
  });

  stage.addEventListener('pointerup', () => {
    dragStart = null;
  });

  resetBtn.addEventListener('click', () => {
    rectNorm = { x: 0, y: 0, w: 1, h: 1 };
    renderCropBox();
  });

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup();
    }
  };

  function cleanup() {
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', renderCropBox);
    overlay.remove();
  }

  cancelBtn.addEventListener('click', cleanup);
  document.addEventListener('keydown', onKey);

  saveBtn.addEventListener('click', async () => {
    const nw = img.naturalWidth || 0;
    const nh = img.naturalHeight || 0;
    if (!nw || !nh) {
      cleanup();
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'İşleniyor...';
    try {
      const sx = Math.round(rectNorm.x * nw);
      const sy = Math.round(rectNorm.y * nh);
      const sw = Math.max(12, Math.round(rectNorm.w * nw));
      const sh = Math.max(12, Math.round(rectNorm.h * nh));

      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sw, sh);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

      const rawBlob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
      const compressed = await compressImageToTarget(rawBlob, { targetKb: 55 });
      const newHash = await storeAssetBlob(compressed.blob, {
        mime: compressed.blob.type || 'image/jpeg',
        width: compressed.width,
        height: compressed.height
      });

      const curBlock = store.blocks.get(blockId);
      if (curBlock) {
        if (editSession.getActiveBlockId() === blockId) {
          editSession.commit();
        }
        const doc = new DOMParser().parseFromString(curBlock.html || '<p></p>', 'text/html');
        let replaced = false;
        if (assetHash) {
          doc.querySelectorAll(`img[data-asset="${assetHash}"]`).forEach((im) => {
            im.setAttribute('data-asset', newHash);
            im.removeAttribute('src');
            replaced = true;
          });
        }
        if (!replaced) {
          const firstImg = doc.querySelector('img');
          if (firstImg) {
            firstImg.setAttribute('data-asset', newHash);
            firstImg.removeAttribute('src');
          }
        }
        commands.dispatch({
          type: 'block.update',
          id: blockId,
          patch: { html: doc.body.innerHTML },
          label: 'Görsel kırpıldı'
        });
        showToast(`Görsel kırpıldı (${Math.round((compressed.bytes || 0) / 1024)} KB).`, { undoable: true });
      }
      cleanup();
    } catch (err) {
      saveBtn.disabled = false;
      saveBtn.textContent = '✓ Kırp ve Kaydet';
      showToast(`Kırpma hatası: ${err.message}`, { duration: 3200 });
    }
  });
}
