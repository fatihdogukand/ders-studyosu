/* ==========================================================================
   SOHBET OKULU — FAZ 2C (v4.15.4): ZOOM BOX (iPadOS SCRIBBLE — KARAR 4A)
   Ekran altında geniş yazma alanı (sıfır ek pil maliyeti) -> Temiz Metin
   veya El Yazısı Stili (.handwriting-text) olarak aktif karta/imlece aktarır.
   applyKeyboardLockToDom ve editor focusout (150ms) kapatmasından muaftır.
   ========================================================================== */
(function () {
  'use strict';

  const ZB_PREFS_KEY = 'sohbet_okulu_zoombox_prefs_v1';
  let zbOpen = false;
  let zbStyle = 'clean'; // 'clean' | 'handwriting'
  let boxEl = null;
  let lastEditableEl = null;
  let lastRange = null;

  try {
    const raw = localStorage.getItem(ZB_PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && (p.style === 'clean' || p.style === 'handwriting')) zbStyle = p.style;
    }
  } catch (_) {}

  function saveZbPrefs() {
    try {
      localStorage.setItem(ZB_PREFS_KEY, JSON.stringify({ style: zbStyle }));
    } catch (_) {}
  }

  function escapeHtmlText(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function captureEditorCaret() {
    try {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      const el = node.nodeType === 1 ? node : node.parentElement;
      if (!el || el.closest('#soZoomBox')) return;
      const editable = el.closest('.card-content, .premise-text-area, .side-note-body');
      if (editable && editable.isConnected) {
        lastEditableEl = editable;
        lastRange = range.cloneRange();
      }
    } catch (_) {}
  }

  document.addEventListener('selectionchange', captureEditorCaret, { passive: true });
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (!t || (t.closest && t.closest('#soZoomBox'))) return;
    const editable = t.closest ? t.closest('.card-content, .premise-text-area, .side-note-body') : null;
    if (editable) lastEditableEl = editable;
  }, true);

  function resolveTargetEditable() {
    if (lastEditableEl && lastEditableEl.isConnected && !lastEditableEl.closest('.filtered-out')) {
      return lastEditableEl;
    }
    const focusId = typeof window.getActiveFocusBlockId === 'function' ? window.getActiveFocusBlockId() : null;
    if (focusId) {
      const cc = document.querySelector(`#row_${focusId} .card-content`);
      if (cc) return cc;
    }
    const rows = [...document.querySelectorAll('#editorContainer .block-row:not(.filtered-out)')];
    const vis = rows.find(r => {
      const rect = r.getBoundingClientRect();
      return rect.bottom > 90 && rect.top < window.innerHeight * 0.72;
    }) || rows[0];
    return vis?.querySelector('.card-content') || null;
  }

  function persistEditableContainer(targetEl) {
    if (!targetEl) return;
    const rowEl = targetEl.closest('.block-row');
    if (!rowEl) return;
    const blockId = rowEl.id ? rowEl.id.replace(/^row_/, '') : '';
    const cleanHtml = typeof window.extractCleanEditorHtml === 'function'
      ? window.extractCleanEditorHtml(targetEl)
      : targetEl.innerHTML;

    if (targetEl.classList.contains('card-content') && typeof window.saveBlockHtml === 'function') {
      window.saveBlockHtml(blockId, cleanHtml, targetEl);
    } else if (targetEl.classList.contains('premise-text-area') && typeof window.updateIndependentPremiseHtml === 'function') {
      const premBox = targetEl.closest('.independent-premise-box');
      const prId = premBox?.getAttribute('data-premise-id') || '';
      if (prId) window.updateIndependentPremiseHtml(blockId, prId, cleanHtml, targetEl);
    } else if (targetEl.classList.contains('side-note-body') && typeof window.updateSideNoteHtml === 'function') {
      const sideBox = targetEl.closest('.side-note-box');
      const idx = sideBox ? [...rowEl.querySelectorAll('.side-note-box')].indexOf(sideBox) : -1;
      const note = typeof window.getActiveNote === 'function' ? window.getActiveNote() : null;
      const blk = note?.blocks?.find(b => b.id === blockId);
      const sn = idx >= 0 ? blk?.sideNotes?.[idx] : null;
      if (sn) window.updateSideNoteHtml(blockId, sn.id, cleanHtml, targetEl);
    }
  }

  function buildInsertFragment(text) {
    const htmlStr = escapeHtmlText(text).replace(/\r\n|\r|\n/g, '<br>');
    const frag = document.createDocumentFragment();
    if (zbStyle === 'handwriting') {
      const span = document.createElement('span');
      span.className = 'handwriting-text';
      span.innerHTML = htmlStr;
      frag.appendChild(span);
    } else {
      const tmp = document.createElement('span');
      tmp.innerHTML = htmlStr;
      while (tmp.firstChild) frag.appendChild(tmp.firstChild);
    }
    return frag;
  }

  function insertNow({ appendNewline = false } = {}) {
    const inp = document.getElementById('soZoomBoxInput');
    if (!inp) return false;
    const raw = (inp.value || '').replace(/\u200B/g, '');
    const trimmed = raw.trim();
    if (!trimmed) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Zoom Box boş — önce Scribble veya klavye ile yazın.', null, null, 1800);
      }
      return false;
    }

    const targetEl = resolveTargetEditable();
    if (!targetEl) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Aktif notta metin eklenecek kart bulunamadı.', null, null, 2200);
      }
      return false;
    }

    if (typeof window.pushUndo === 'function') window.pushUndo('active');

    let insertedAtCaret = false;
    if (
      lastRange &&
      lastRange.startContainer &&
      targetEl.contains(lastRange.startContainer)
    ) {
      try {
        const r = lastRange.cloneRange();
        r.deleteContents();
        const frag = buildInsertFragment(trimmed);
        const spacer = appendNewline ? document.createElement('br') : document.createTextNode(' ');
        const marker = document.createTextNode('');
        frag.appendChild(spacer);
        frag.appendChild(marker);
        r.insertNode(frag);
        const afterRange = document.createRange();
        afterRange.setStartAfter(marker);
        afterRange.collapse(true);
        lastRange = afterRange;
        insertedAtCaret = true;
      } catch (_) {
        insertedAtCaret = false;
      }
    }

    if (!insertedAtCaret) {
      const p = document.createElement('p');
      p.appendChild(buildInsertFragment(trimmed));
      targetEl.appendChild(p);
      try {
        const afterRange = document.createRange();
        afterRange.selectNodeContents(p);
        afterRange.collapse(false);
        lastEditableEl = targetEl;
        lastRange = afterRange;
      } catch (_) {}
    }

    persistEditableContainer(targetEl);
    inp.value = '';
    try { inp.focus({ preventScroll: true }); } catch (_) {}

    if (typeof window.showStudioToast === 'function') {
      const lbl = zbStyle === 'handwriting' ? '✍️ El yazısı stiliyle' : 'Aa Temiz metin olarak';
      window.showStudioToast(`✓ ${lbl} karta aktarıldı.`, null, null, 1800);
    }
    return true;
  }

  function refreshZoomBoxButtons() {
    document.querySelectorAll('#soInkZoomBoxBtn, #topbarZoomBoxBtn').forEach(btn => {
      btn.classList.toggle('active', zbOpen);
    });
    if (boxEl) {
      boxEl.querySelectorAll('[data-zb-style]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.zbStyle === zbStyle);
      });
      const inp = boxEl.querySelector('#soZoomBoxInput');
      if (inp) {
        inp.classList.toggle('is-handwriting-preview', zbStyle === 'handwriting');
      }
    }
  }

  function ensureBoxDom() {
    if (boxEl && boxEl.isConnected) return boxEl;
    boxEl = document.createElement('section');
    boxEl.id = 'soZoomBox';
    boxEl.className = 'so-zoom-box';
    boxEl.setAttribute('aria-label', 'Zoom Box Scribble Yazma Alanı');
    boxEl.setAttribute('data-kb-exempt', '1');
    boxEl.innerHTML = `
      <div class="so-zb-head">
        <div class="so-zb-title-wrap">
          <span class="so-zb-title">🔍 Zoom Box</span>
          <span class="so-zb-sub">iPadOS Scribble</span>
        </div>
        <div class="so-zb-style-seg" role="group" aria-label="Metin aktarım stili">
          <button type="button" class="so-zb-pill" data-zb-style="clean" title="Standart temiz bilgisayar metni olarak aktar">Aa Temiz Metin</button>
          <button type="button" class="so-zb-pill" data-zb-style="handwriting" title="El yazısı görünümlü (.handwriting-text) stil ile aktar">✍️ El Yazısı Stili</button>
        </div>
        <div class="so-zb-actions">
          <button type="button" class="so-zb-btn" id="soZbClearBtn" title="Yazma alanını temizle">Temizle</button>
          <button type="button" class="so-zb-btn" id="soZbLineBtn" title="Karta aktar ve yeni satıra geç">↵ Aktar+Satır</button>
          <button type="button" class="so-zb-btn is-primary" id="soZbSendBtn" title="Aktif karta/imlece aktar (Ctrl+Enter)">✓ Karta Aktar</button>
          <button type="button" class="so-zb-btn is-close" id="soZbCloseBtn" title="Zoom Box kapat">✕</button>
        </div>
      </div>
      <div class="so-zb-body">
        <textarea
          id="soZoomBoxInput"
          class="so-zb-input"
          data-kb-exempt="1"
          inputmode="text"
          rows="2"
          autocapitalize="sentences"
          autocorrect="on"
          spellcheck="true"
          placeholder="Apple Pencil (Scribble) veya klavye ile buraya genişçe yazın..."
        ></textarea>
      </div>
    `;

    // Kart tıklama/focusout çakışmalarını engelle
    boxEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    boxEl.addEventListener('mousedown', (e) => {
      if (e.target.id !== 'soZoomBoxInput') e.preventDefault();
      e.stopPropagation();
    });

    boxEl.querySelectorAll('[data-zb-style]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        zbStyle = btn.dataset.zbStyle === 'handwriting' ? 'handwriting' : 'clean';
        saveZbPrefs();
        refreshZoomBoxButtons();
      });
    });

    boxEl.querySelector('#soZbClearBtn')?.addEventListener('click', (e) => {
      e.preventDefault();
      const inp = boxEl.querySelector('#soZoomBoxInput');
      if (inp) {
        inp.value = '';
        inp.focus({ preventScroll: true });
      }
    });
    boxEl.querySelector('#soZbLineBtn')?.addEventListener('click', (e) => {
      e.preventDefault();
      insertNow({ appendNewline: true });
    });
    boxEl.querySelector('#soZbSendBtn')?.addEventListener('click', (e) => {
      e.preventDefault();
      insertNow({ appendNewline: false });
    });
    boxEl.querySelector('#soZbCloseBtn')?.addEventListener('click', (e) => {
      e.preventDefault();
      close();
    });

    const inp = boxEl.querySelector('#soZoomBoxInput');
    inp?.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        insertNow({ appendNewline: false });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });

    document.body.appendChild(boxEl);
    refreshZoomBoxButtons();
    return boxEl;
  }

  function open() {
    ensureBoxDom();
    zbOpen = true;
    boxEl.classList.add('open');
    document.body.classList.add('zoom-box-open');
    refreshZoomBoxButtons();
    setTimeout(() => {
      const inp = document.getElementById('soZoomBoxInput');
      if (inp) {
        inp.removeAttribute('inputmode');
        inp.setAttribute('inputmode', 'text');
        try { inp.focus({ preventScroll: true }); } catch (_) {}
      }
    }, 30);
  }

  function close() {
    zbOpen = false;
    if (boxEl) boxEl.classList.remove('open');
    document.body.classList.remove('zoom-box-open');
    refreshZoomBoxButtons();
  }

  function toggle(event) {
    if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
    if (zbOpen) close();
    else open();
  }

  window.soZoomBox = {
    open,
    close,
    toggle,
    isOpen: () => zbOpen,
    insertNow,
    refreshButtons: refreshZoomBoxButtons
  };
  window.toggleZoomBox = (ev) => window.soZoomBox.toggle(ev);
})();
