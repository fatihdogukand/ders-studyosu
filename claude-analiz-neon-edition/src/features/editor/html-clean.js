import { dehydrateAssetsInHtml } from '../../data/assets.js';

export function foldTurkish(str = '') {
  return String(str)
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/\u0307/g, '')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

export function unwrapTemporarySearchMarks(rootEl) {
  if (!rootEl) return;
  const marks = rootEl.querySelectorAll('mark.search-hit, mark[data-search-hit]');
  if (!marks.length) return;
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    mark.remove();
    parent.normalize();
  });
}

function restoreKatexToRawTex(rootEl) {
  // First restore block math (.katex-display) so nested .katex inside it isn't double-converted
  rootEl.querySelectorAll('.katex-display').forEach((disp) => {
    const ann = disp.querySelector('annotation[encoding="application/x-tex"]');
    if (!ann) return;
    const tex = (ann.textContent || '').trim();
    disp.replaceWith(document.createTextNode(`$$${tex}$$`));
  });

  // Then restore inline .katex nodes
  rootEl.querySelectorAll('.katex').forEach((kn) => {
    const ann = kn.querySelector('annotation[encoding="application/x-tex"]');
    if (!ann) return;
    const tex = (ann.textContent || '').trim();
    kn.replaceWith(document.createTextNode(`$${tex}$`));
  });
}

export function serializeCleanCardHtml(containerEl) {
  if (!containerEl) return '<p></p>';
  const clone = containerEl.cloneNode(true);
  clone.querySelectorAll('.rapid-split-divider, .rapid-split-banner').forEach((n) => n.remove());
  unwrapTemporarySearchMarks(clone);
  restoreKatexToRawTex(clone);
  const dehydrated = dehydrateAssetsInHtml(clone.innerHTML);
  return dehydrated && dehydrated.trim() ? dehydrated : '<p></p>';
}

export function stripHtmlToText(html = '') {
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasMeaningfulContent(html = '') {
  if (!html) return false;
  if (/<img\b|<table\b|class=["'][^"']*katex/i.test(html)) return true;
  return stripHtmlToText(html).length > 0;
}
