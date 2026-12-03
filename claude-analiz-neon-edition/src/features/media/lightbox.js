export function openPhotoLightbox(imgEl) {
  if (!imgEl) return;
  const cardEl = imgEl.closest('.study-card');
  const blockId = cardEl?.dataset?.blockId || null;
  const assetHash = imgEl.getAttribute('data-asset') || '';
  const initialSrc = imgEl.currentSrc || imgEl.getAttribute('src') || '';
  if (!initialSrc) return;

  let zoom = 1;
  const overlay = document.createElement('div');
  overlay.className = 'media-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', imgEl.alt || 'Görsel İnceleyici');

  const topbar = document.createElement('div');
  topbar.className = 'media-overlay-bar';

  const title = document.createElement('span');
  title.className = 'media-overlay-title';
  title.textContent = imgEl.alt || 'Çalışma Görseli';

  const actions = document.createElement('div');
  actions.className = 'media-overlay-actions';

  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'tb-btn';
  zoomOutBtn.textContent = '−';

  const zoomPctBtn = document.createElement('button');
  zoomPctBtn.type = 'button';
  zoomPctBtn.className = 'tb-btn';
  zoomPctBtn.textContent = '%100';

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'tb-btn';
  zoomInBtn.textContent = '+';

  const dlLink = document.createElement('a');
  dlLink.className = 'tb-btn';
  dlLink.href = initialSrc;
  dlLink.download = `sohbet-okulu-gorsel-${assetHash ? assetHash.slice(0, 8) : Date.now()}.jpg`;
  dlLink.textContent = '⬇ İndir';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn is-active';
  closeBtn.textContent = '✕ Kapat';

  actions.append(zoomOutBtn, zoomPctBtn, zoomInBtn);

  if (blockId) {
    const cropBtn = document.createElement('button');
    cropBtn.type = 'button';
    cropBtn.className = 'tb-btn';
    cropBtn.textContent = '✂️ Kırp';
    cropBtn.addEventListener('click', async () => {
      cleanup();
      const { openImageCropper } = await import('./cropper.js');
      openImageCropper({ imgSrc: initialSrc, blockId, assetHash });
    });
    actions.appendChild(cropBtn);
  }

  actions.append(dlLink, closeBtn);
  topbar.append(title, actions);

  const stage = document.createElement('div');
  stage.className = 'media-overlay-stage';
  const bigImg = document.createElement('img');
  bigImg.src = initialSrc;
  bigImg.alt = imgEl.alt || 'Görsel';
  bigImg.className = 'lightbox-img';
  stage.appendChild(bigImg);

  const applyZoom = (next) => {
    zoom = Math.max(0.4, Math.min(3.5, Math.round(next * 10) / 10));
    bigImg.style.transform = `scale(${zoom})`;
    zoomPctBtn.textContent = `%${Math.round(zoom * 100)}`;
  };

  zoomOutBtn.addEventListener('click', () => applyZoom(zoom - 0.25));
  zoomInBtn.addEventListener('click', () => applyZoom(zoom + 0.25));
  zoomPctBtn.addEventListener('click', () => applyZoom(1));

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup();
    } else if (e.key === '+' || e.key === '=') {
      applyZoom(zoom + 0.25);
    } else if (e.key === '-') {
      applyZoom(zoom - 0.25);
    }
  };

  function cleanup() {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  }

  closeBtn.addEventListener('click', cleanup);
  stage.addEventListener('click', (e) => {
    if (e.target === stage) cleanup();
  });
  document.addEventListener('keydown', onKey);

  overlay.append(topbar, stage);
  document.body.appendChild(overlay);
}
