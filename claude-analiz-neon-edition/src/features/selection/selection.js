import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { debounce } from '../../core/schedule.js';
import { hydrateAssetsInElement, storeAssetBlob } from '../../data/assets.js';
import { openMenu } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { editSession } from '../editor/session.js';
import { serializeCleanCardHtml } from '../editor/html-clean.js';

const INLINE_PIN_LABELS = {
  red: '🔴 Anlamadım',
  amber: '🟡 Tekrar Bak',
  purple: '🟣 Önemli Nokta'
};

let savedSelection = null; // { range, blockId }
let pendingImageTarget = null; // { blockId, anchorEl }
let bound = false;

function getPopoverEl() {
  return document.getElementById('selectionPopover');
}

export function hideSelectionToolbar() {
  const pop = getPopoverEl();
  if (pop) {
    pop.classList.remove('is-open');
  }
}

export function isSelectionToolbarOpen() {
  return Boolean(getPopoverEl()?.classList.contains('is-open'));
}

function resolveBodyFromRange(range) {
  if (!range) return null;
  const sEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  const eEl = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
  if (!sEl || !eEl) return null;
  if (sEl.closest('.inline-pin-head, .inline-premise-head, .card-toolbar, .card-edit-footer')) return null;

  const sBody = sEl.closest('.study-card .card-body');
  const eBody = eEl.closest('.study-card .card-body');
  if (!sBody || sBody !== eBody) return null;

  const cardEl = sBody.closest('.study-card');
  const blockId = cardEl?.dataset?.blockId;
  if (!blockId) return null;

  return { bodyEl: sBody, cardEl, blockId };
}

function positionToolbar(pop, rect) {
  pop.classList.add('is-open');
  const pw = pop.offsetWidth || 340;
  const ph = pop.offsetHeight || 40;
  const pad = 10;

  let left = rect.left + rect.width / 2 - pw / 2;
  left = Math.max(pad, Math.min(left, window.innerWidth - pw - pad));

  let top = rect.top - ph - 10;
  if (top < pad) {
    top = rect.bottom + 10;
  }
  if (top + ph > window.innerHeight - pad) {
    top = Math.max(pad, window.innerHeight - ph - pad);
  }

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function inspectSelection() {
  const pop = getPopoverEl();
  if (!pop) return;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !sel.toString().trim()) {
    hideSelectionToolbar();
    return;
  }

  const range = sel.getRangeAt(0);
  const resolved = resolveBodyFromRange(range);
  if (!resolved) {
    hideSelectionToolbar();
    return;
  }

  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) {
    hideSelectionToolbar();
    return;
  }

  savedSelection = { range: range.cloneRange(), blockId: resolved.blockId };
  positionToolbar(pop, rect);
}

function getActiveContext() {
  const sel = window.getSelection();
  let range = null;
  if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
    range = sel.getRangeAt(0);
  } else if (savedSelection?.range) {
    range = savedSelection.range;
  }
  if (!range) return null;

  const resolved = resolveBodyFromRange(range);
  if (!resolved) return null;
  return { range, sel, ...resolved };
}

function commitCardMutation(blockId, bodyEl, label) {
  const nextHtml = serializeCleanCardHtml(bodyEl);
  if (editSession.getActiveBlockId() === blockId) {
    editSession.syncOriginalHtml(nextHtml);
  }
  commands.dispatch({
    type: 'block.update',
    id: blockId,
    patch: { html: nextHtml },
    label
  });
}

function collectRangeTargets(range, bodyEl, { includeKatex = true } = {}) {
  const katexTargets = [];
  if (includeKatex) {
    const allKatex = bodyEl.querySelectorAll('.katex-display, .katex');
    for (const kn of allKatex) {
      if (kn.closest('.katex-display') && !kn.classList.contains('katex-display')) continue;
      if (typeof range.intersectsNode === 'function' && range.intersectsNode(kn)) {
        katexTargets.push(kn);
      }
    }
  }

  const textTargets = [];
  const collectNode = (node) => {
    const parentEl = node.parentElement;
    if (!parentEl || !bodyEl.contains(parentEl)) return;
    if (parentEl.closest('.katex, .katex-display, .inline-pin-head, .inline-premise-head, script, style')) return;

    let startOffset = 0;
    let endOffset = node.nodeValue.length;
    if (node === range.startContainer) startOffset = range.startOffset;
    if (node === range.endContainer) endOffset = range.endOffset;
    if (endOffset <= startOffset) return;

    const slice = node.nodeValue.slice(startOffset, endOffset);
    if (!slice.trim()) return;
    textTargets.push({ node, startOffset, endOffset });
  };

  if (range.commonAncestorContainer.nodeType === Node.TEXT_NODE) {
    collectNode(range.commonAncestorContainer);
  } else {
    const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
    let cur;
    while ((cur = walker.nextNode())) {
      if (typeof range.intersectsNode === 'function' && !range.intersectsNode(cur)) continue;
      collectNode(cur);
    }
  }

  return { katexTargets, textTargets };
}

function wrapTextTargetsAndKatex(ctx, makeWrapper, label, { includeKatex = true } = {}) {
  const { range, sel, bodyEl, blockId } = ctx;
  const { katexTargets, textTargets } = collectRangeTargets(range, bodyEl, { includeKatex });

  if (!katexTargets.length && !textTargets.length) {
    showToast('Biçimlendirilecek metin seçin.', { duration: 1800 });
    return false;
  }

  for (const kn of katexTargets) {
    if (!kn.parentNode) continue;
    const wrapper = makeWrapper();
    kn.parentNode.insertBefore(wrapper, kn);
    wrapper.appendChild(kn);
  }

  for (const item of textTargets) {
    let targetNode = item.node;
    if (item.endOffset < targetNode.nodeValue.length) {
      targetNode.splitText(item.endOffset);
    }
    if (item.startOffset > 0) {
      targetNode = targetNode.splitText(item.startOffset);
    }
    const wrapper = makeWrapper();
    targetNode.parentNode.insertBefore(wrapper, targetNode);
    wrapper.appendChild(targetNode);
  }

  if (sel) sel.removeAllRanges();
  savedSelection = null;
  hideSelectionToolbar();
  commitCardMutation(blockId, bodyEl, label);
  return true;
}

export function applySelectionFormat(fmt) {
  const ctx = getActiveContext();
  if (!ctx) return;

  const tagMap = { bold: 'strong', italic: 'em', underline: 'u' };
  const tag = tagMap[fmt];
  if (!tag) return;

  wrapTextTargetsAndKatex(
    ctx,
    () => document.createElement(tag),
    `Metin biçimi (${fmt})`,
    { includeKatex: false }
  );
}

export function applySelectionHighlight(color = 'yellow') {
  const ctx = getActiveContext();
  if (!ctx) return;

  wrapTextTargetsAndKatex(
    ctx,
    () => {
      const m = document.createElement('mark');
      m.className = `ne-hl hl-${color}`;
      m.setAttribute('data-hl', color);
      return m;
    },
    'Fosforlu vurgu eklendi',
    { includeKatex: true }
  );
}

export function applySelectionFx() {
  const ctx = getActiveContext();
  if (!ctx) return;

  wrapTextTargetsAndKatex(
    ctx,
    () => {
      const sp = document.createElement('span');
      sp.className = 'fx-math-hl';
      return sp;
    },
    'Formül vurgusu (fx) eklendi',
    { includeKatex: true }
  );
}

export function clearSelectionHighlights() {
  const ctx = getActiveContext();
  if (!ctx) return;
  const { range, sel, bodyEl, blockId } = ctx;

  const targets = new Set();
  const sEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  const direct = sEl?.closest?.('.ne-hl, mark[data-hl], .fx-math-hl');
  if (direct && bodyEl.contains(direct)) targets.add(direct);

  bodyEl.querySelectorAll('.ne-hl, mark[data-hl], .fx-math-hl').forEach((el) => {
    if (typeof range.intersectsNode === 'function' && range.intersectsNode(el)) {
      targets.add(el);
    }
  });

  if (!targets.size) {
    showToast('Seçimde temizlenecek vurgu yok.', { duration: 1800 });
    return;
  }

  for (const el of targets) {
    const parent = el.parentNode;
    if (!parent) continue;
    while (el.firstChild) parent.insertBefore(el.firstChild, el);
    el.remove();
    parent.normalize();
  }

  if (sel) sel.removeAllRanges();
  savedSelection = null;
  hideSelectionToolbar();
  commitCardMutation(blockId, bodyEl, 'Vurgu temizlendi');
  showToast('Vurgu kaldırıldı.', { undoable: true, duration: 2400 });
}

function unwrapCallout(callout) {
  const body = callout.querySelector('.inline-pin-body');
  if (body) {
    while (body.firstChild) {
      callout.parentNode.insertBefore(body.firstChild, callout);
    }
  }
  callout.remove();
}

export function applyInlinePinAtSelection(color) {
  const ctx = getActiveContext();
  if (!ctx) return;
  const { range, sel, bodyEl, blockId } = ctx;

  const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  const existing = startEl?.closest?.('.inline-pin-callout');

  if (existing && bodyEl.contains(existing)) {
    const curColor = existing.getAttribute('data-inline-pin');
    if (curColor === color) {
      unwrapCallout(existing);
    } else {
      existing.className = `inline-pin-callout pin-${color}`;
      existing.setAttribute('data-inline-pin', color);
      const lbl = existing.querySelector('.inline-pin-label');
      if (lbl) lbl.textContent = INLINE_PIN_LABELS[color] || INLINE_PIN_LABELS.red;
    }
  } else {
    let topStart = startEl;
    while (topStart && topStart.parentElement && topStart.parentElement !== bodyEl) {
      topStart = topStart.parentElement;
    }
    const endElRaw = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
    let topEnd = endElRaw;
    while (topEnd && topEnd.parentElement && topEnd.parentElement !== bodyEl) {
      topEnd = topEnd.parentElement;
    }

    const callout = document.createElement('div');
    callout.className = `inline-pin-callout pin-${color}`;
    callout.setAttribute('data-inline-pin', color);

    const head = document.createElement('div');
    head.className = 'inline-pin-head';
    head.setAttribute('contenteditable', 'false');

    const lbl = document.createElement('span');
    lbl.className = 'inline-pin-label';
    lbl.textContent = INLINE_PIN_LABELS[color] || INLINE_PIN_LABELS.red;

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'inline-pin-remove';
    rmBtn.dataset.action = 'selection.removeInlinePin';
    rmBtn.dataset.stopPropagation = 'true';
    rmBtn.textContent = '✕ Kaldır';
    head.append(lbl, rmBtn);

    const innerBody = document.createElement('div');
    innerBody.className = 'inline-pin-body';

    if (topStart && topStart.parentElement === bodyEl && topEnd && topEnd.parentElement === bodyEl) {
      bodyEl.insertBefore(callout, topStart);
      let cur = topStart;
      while (cur) {
        const nxt = cur === topEnd ? null : cur.nextSibling;
        innerBody.appendChild(cur);
        cur = nxt;
      }
    } else {
      innerBody.appendChild(range.extractContents());
      range.insertNode(callout);
    }

    callout.append(head, innerBody);
  }

  if (sel) sel.removeAllRanges();
  savedSelection = null;
  hideSelectionToolbar();
  commitCardMutation(blockId, bodyEl, 'Satır içi pin güncellendi');
  showToast('Satır içi pin işaretlendi.', { undoable: true, duration: 2600 });
}

export function openInlinePinMenu(anchorEl) {
  openMenu(anchorEl, [
    { label: '🔴 Anlamadım Kutusu', onClick: () => applyInlinePinAtSelection('red') },
    { label: '🟡 Tekrar Bak Kutusu', onClick: () => applyInlinePinAtSelection('amber') },
    { label: '🟣 Önemli Nokta Kutusu', onClick: () => applyInlinePinAtSelection('purple') }
  ]);
}

export function removeInlinePinElement(btnEl) {
  const callout = btnEl?.closest?.('.inline-pin-callout');
  const bodyEl = callout?.closest?.('.card-body');
  const cardEl = bodyEl?.closest?.('.study-card');
  const blockId = cardEl?.dataset?.blockId;
  if (!callout || !bodyEl || !blockId) return;

  unwrapCallout(callout);
  commitCardMutation(blockId, bodyEl, 'Satır içi pin kaldırıldı');
  showToast('Satır içi pin kaldırıldı.', { undoable: true, duration: 2400 });
}

export function insertInlinePremiseAtSelection() {
  const ctx = getActiveContext();
  if (!ctx) return;
  const { range, sel, bodyEl, blockId } = ctx;

  const box = document.createElement('div');
  box.className = 'inline-premise-callout';

  const head = document.createElement('div');
  head.className = 'inline-premise-head';
  head.setAttribute('contenteditable', 'false');

  const lbl = document.createElement('span');
  lbl.textContent = '📌 Ara Öncül / Not';

  const rmBtn = document.createElement('button');
  rmBtn.type = 'button';
  rmBtn.className = 'inline-pin-remove';
  rmBtn.dataset.action = 'selection.removeInlinePremise';
  rmBtn.dataset.stopPropagation = 'true';
  rmBtn.textContent = '✕ Sil';
  head.append(lbl, rmBtn);

  const innerBody = document.createElement('div');
  innerBody.className = 'inline-premise-body';
  innerBody.innerHTML = '<p>Ara öncül veya açıklamanızı buraya yazın...</p>';

  box.append(head, innerBody);

  let anchor = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
  while (anchor && anchor.parentElement && anchor.parentElement !== bodyEl) {
    anchor = anchor.parentElement;
  }
  if (anchor && anchor.parentElement === bodyEl) {
    anchor.after(box);
  } else {
    bodyEl.appendChild(box);
  }

  if (sel) sel.removeAllRanges();
  savedSelection = null;
  hideSelectionToolbar();
  commitCardMutation(blockId, bodyEl, 'Satır içi ara öncül eklendi');
  showToast('Satır içi ara öncül eklendi (kart içine tıklayıp düzenleyebilirsiniz).', { undoable: true, duration: 3000 });
}

export function removeInlinePremiseElement(btnEl) {
  const box = btnEl?.closest?.('.inline-premise-callout');
  const bodyEl = box?.closest?.('.card-body');
  const cardEl = bodyEl?.closest?.('.study-card');
  const blockId = cardEl?.dataset?.blockId;
  if (!box || !bodyEl || !blockId) return;

  box.remove();
  commitCardMutation(blockId, bodyEl, 'Satır içi ara öncül silindi');
  showToast('Ara öncül kutusu silindi.', { undoable: true, duration: 2400 });
}

export function triggerInlineImageAtSelection() {
  const ctx = getActiveContext();
  if (ctx) {
    let anchor = ctx.range.endContainer.nodeType === 1 ? ctx.range.endContainer : ctx.range.endContainer.parentElement;
    while (anchor && anchor.parentElement && anchor.parentElement !== ctx.bodyEl) {
      anchor = anchor.parentElement;
    }
    pendingImageTarget = { blockId: ctx.blockId, anchorEl: anchor };
  } else {
    const activeNoteId = store.ui.activeNoteId;
    const fallbackId = editSession.getActiveBlockId() || store.getOrderedBlocks(activeNoteId)[0]?.id;
    pendingImageTarget = fallbackId ? { blockId: fallbackId, anchorEl: null } : null;
  }

  hideSelectionToolbar();
  const inp = document.getElementById('inlineImageInput');
  if (inp) {
    inp.value = '';
    inp.click();
  }
}

export async function splitAtSavedSelection() {
  const ctx = getActiveContext();
  if (!ctx) return;
  const sel = window.getSelection();
  if (sel) {
    sel.removeAllRanges();
    sel.addRange(ctx.range);
  }
  hideSelectionToolbar();
  const { splitBlockAtSelectionOrPrompt } = await import('../editor/split.js');
  splitBlockAtSelectionOrPrompt(ctx.blockId, ctx.cardEl);
}

export function initSelectionToolbar() {
  if (bound) return;
  bound = true;

  const pop = getPopoverEl();
  if (pop) {
    pop.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });
  }

  const checkDelayed = debounce(inspectSelection, 60);
  document.addEventListener('mouseup', () => setTimeout(inspectSelection, 20));
  document.addEventListener('keyup', (e) => {
    if (e.shiftKey || e.key.startsWith('Arrow')) checkDelayed();
  });
  document.addEventListener('selectionchange', checkDelayed);

  document.addEventListener(
    'pointerdown',
    (e) => {
      const p = getPopoverEl();
      if (!p || !p.classList.contains('is-open')) return;
      if (p.contains(e.target) || e.target.closest?.('#ctxPopover')) return;
      // Wait for mouseup if user is starting a new selection inside card-body
      if (!e.target.closest?.('.card-body')) {
        hideSelectionToolbar();
      }
    },
    { capture: true }
  );

  const imgInput = document.getElementById('inlineImageInput');
  if (imgInput) {
    imgInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      const target = pendingImageTarget;
      pendingImageTarget = null;
      if (!file || !target?.blockId) return;

      const cardEl = document.querySelector(`.study-card[data-block-id="${target.blockId}"]`);
      const bodyEl = cardEl?.querySelector('.card-body');
      if (!bodyEl) return;

      try {
        const { compressImageToTarget } = await import('../media/image-compress.js');
        const processed = await compressImageToTarget(file, { targetKb: 55 });
        const hash = await storeAssetBlob(processed.blob, {
          mime: processed.blob.type || 'image/jpeg',
          width: processed.width,
          height: processed.height
        });
        const fig = document.createElement('figure');
        fig.className = 'ne-inline-figure';
        const img = document.createElement('img');
        img.setAttribute('data-asset', hash);
        img.alt = file.name || 'Kart görseli';
        fig.appendChild(img);

        if (target.anchorEl && target.anchorEl.parentElement === bodyEl) {
          target.anchorEl.after(fig);
        } else {
          bodyEl.appendChild(fig);
        }

        await hydrateAssetsInElement(fig);
        commitCardMutation(target.blockId, bodyEl, 'Kart içi görsel eklendi');
        showToast('Görsel içerik deposuna eklendi.', { undoable: true, duration: 2800 });
      } catch (err) {
        showToast(`Görsel eklenemedi: ${err.message}`, { duration: 3000 });
      }
    });
  }
}
