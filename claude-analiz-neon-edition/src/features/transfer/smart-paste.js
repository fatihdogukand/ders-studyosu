import { commands } from '../../core/commands.js';
import { hydrateAssetsInElement, storeAssetBlob } from '../../data/assets.js';
import { showToast } from '../../ui/toast.js';
import { editSession } from '../editor/session.js';
import { serializeCleanCardHtml } from '../editor/html-clean.js';
import { renderMathNow } from '../editor/katex-lazy.js';
import { compressDataUrlToAsset, compressImageToTarget } from '../media/image-compress.js';
import { escapeHtml, looksLikeMarkdown, markdownToStudyHtml, sanitizeImportedHtml } from './sanitize.js';

function plainTextToStudyHtml(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const html = lines
    .map((line) => {
      const t = line.trim();
      if (!t) return '';
      return /^[A-E][).]\s+/.test(t) ? `<p class="choice-line">${escapeHtml(t)}</p>` : `<p>${escapeHtml(t)}</p>`;
    })
    .filter(Boolean)
    .join('');
  return html || `<p>${escapeHtml(text)}</p>`;
}

function insertHtmlFragmentAtRange(bodyEl, range, cleanHtml) {
  const tpl = document.createElement('template');
  tpl.innerHTML = cleanHtml;
  const frag = tpl.content;
  const lastInserted = frag.lastChild;

  if (range && bodyEl.contains(range.commonAncestorContainer)) {
    range.deleteContents();
    range.insertNode(frag);
    if (lastInserted) {
      const nextRange = document.createRange();
      nextRange.setStartAfter(lastInserted);
      nextRange.collapse(true);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(nextRange);
      }
    }
  } else {
    bodyEl.appendChild(frag);
  }
}

export async function applySmartPasteData({ blockId, bodyEl, range, imageFile, htmlData, plainData }) {
  if (!blockId || !bodyEl) return;
  const cardEl = bodyEl.closest('.study-card');

  // 1. Image-only paste
  if (imageFile && (!htmlData || !/<(table|h[1-6]|ul|ol|p|div|strong|blockquote|pre)\b/i.test(htmlData))) {
    try {
      const compressed = await compressImageToTarget(imageFile, { targetKb: 55 });
      const hash = await storeAssetBlob(compressed.blob, {
        mime: compressed.blob.type || 'image/jpeg',
        width: compressed.width,
        height: compressed.height
      });
      insertHtmlFragmentAtRange(
        bodyEl,
        range,
        `<figure class="ne-inline-figure"><img data-asset="${hash}" alt="Yapıştırılan görsel" /></figure>`
      );
      await hydrateAssetsInElement(bodyEl);
      const cleanHtml = serializeCleanCardHtml(bodyEl);
      editSession.syncOriginalHtml(cleanHtml);
      commands.dispatch({
        type: 'block.update',
        id: blockId,
        patch: { html: cleanHtml },
        label: 'Görsel yapıştırıldı'
      });
      showToast('Görsel (~55 KB hedefiyle) sıkıştırılıp yapıştırıldı.', { undoable: true, duration: 2800 });
    } catch (err) {
      showToast(`Görsel yapıştırılamadı: ${err.message}`, { duration: 3000 });
    }
    return;
  }

  if (!htmlData && !plainData) return;

  // 2. HTML / Markdown / Plain text paste
  let cleanHtml = '';
  if (htmlData && /<(table|h[1-6]|ul|ol|blockquote|pre|strong|em|mark|img)\b/i.test(htmlData)) {
    cleanHtml = sanitizeImportedHtml(htmlData);
  } else if (plainData && looksLikeMarkdown(plainData)) {
    cleanHtml = markdownToStudyHtml(plainData);
  } else if (htmlData) {
    cleanHtml = sanitizeImportedHtml(htmlData);
  } else {
    cleanHtml = plainTextToStudyHtml(plainData);
  }

  // Extract any embedded data:image URIs into content-addressed assets store before inserting
  let convertedImages = 0;
  if (cleanHtml.includes('data:image')) {
    const tmp = document.createElement('div');
    tmp.innerHTML = cleanHtml;
    const imgs = [...tmp.querySelectorAll('img[src^="data:image"]')];
    for (const img of imgs) {
      try {
        const res = await compressDataUrlToAsset(img.getAttribute('src'), { targetKb: 55 });
        if (res?.hash) {
          img.setAttribute('data-asset', res.hash);
          img.removeAttribute('src');
          convertedImages += 1;
        }
      } catch {}
    }
    cleanHtml = tmp.innerHTML;
  }

  insertHtmlFragmentAtRange(bodyEl, range, cleanHtml);
  await hydrateAssetsInElement(bodyEl);

  const nextBlockHtml = serializeCleanCardHtml(bodyEl);
  editSession.syncOriginalHtml(nextBlockHtml);
  commands.dispatch({
    type: 'block.update',
    id: blockId,
    patch: { html: nextBlockHtml },
    label: 'Akıllı yapıştırma'
  });

  if (cardEl && editSession.getActiveBlockId() !== blockId) {
    delete cardEl.dataset.mathHash;
    renderMathNow(cardEl, true);
  }

  if (convertedImages > 0) {
    showToast(`Yapıştırılan ${convertedImages} görsel sıkıştırılarak kaydedildi.`, { undoable: true, duration: 2800 });
  }
}
