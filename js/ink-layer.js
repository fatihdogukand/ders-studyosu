/* ==========================================================================
   SOHBET OKULU — FAZ 2B: GERÇEK VEKTÖR KALEM MOTORU & KARALAMA TAHTASI
   Singleton Canvas (DPR<=2, max 2048px, 3 sn uyutma) -> Hafif SVG + IDB v2 Assets
   ========================================================================== */
(function () {
  'use strict';

  const INK_PREFS_KEY = 'sohbet_okulu_ink_prefs';
  const SCRATCHPAD_IDB_KEY = 'scratchpad_draft';
  const SCRATCHPAD_LS_KEY = 'sohbet_okulu_scratchpad_draft_v1';
  const INK_MIME = 'application/vnd.sohbetokulu.ink+json';

  const QUICK_COLORS = [
    { hex: '#1e293b', name: 'Mürekkep Siyahı' },
    { hex: '#2563eb', name: 'Kobalt Mavi' },
    { hex: '#dc2626', name: 'Kırmızı' },
    { hex: '#15803d', name: 'Zümrüt Yeşil' },
    { hex: '#9333ea', name: 'Mor' }
  ];

  const HL_COLORS = [
    { hex: '#fde047', name: 'Sarı Fosforlu' },
    { hex: '#86efac', name: 'Yeşil Fosforlu' },
    { hex: '#f9a8d4', name: 'Pembe Fosforlu' },
    { hex: '#93c5fd', name: 'Mavi Fosforlu' },
    { hex: '#fdba74', name: 'Turuncu Fosforlu' }
  ];

  const QUICK_WIDTHS = [
    { val: 1.8, label: 'İnce', dot: 6 },
    { val: 2.8, label: 'Orta', dot: 9 },
    { val: 4.8, label: 'Kalın', dot: 13 }
  ];

  const TEMPLATES = [
    { id: 'plain', label: 'Düz' },
    { id: 'lined', label: 'Çizgili' },
    { id: 'grid', label: 'Kareli' },
    { id: 'dot', label: 'Noktalı' },
    { id: 'coord', label: 'Koordinat' }
  ];

  const PEN_TOOLS = [
    { id: 'ballpoint', icon: '✒️', label: 'Tükenmez' },
    { id: 'fountain', icon: '🖋️', label: 'Dolma' },
    { id: 'pencil', icon: '✏️', label: 'Kurşun' },
    { id: 'marker', icon: '🖍️', label: 'Keçeli' },
    { id: 'highlighter', icon: '🟨', label: 'Fosforlu' },
    { id: 'eraser', icon: '🧹', label: 'Silgi' }
  ];

  const DEFAULT_PREFS = {
    tool: 'ballpoint',
    lastPenTool: 'ballpoint',
    eraserMode: 'stroke', // 'stroke' | 'area'
    color: '#1e293b',
    hlColor: '#fde047',
    width: 2.8,
    defaultTpl: 'grid',
    inputMode: 'pen-only', // 'pen-only' | 'touch-draw'
    handSide: 'right',
    capsuleY: 220,
    capsuleHidden: false,
    holdSnap: true,
    snapCategories: {
      line: true,
      arrow: true,
      rect: true,
      triangle: true,
      ellipse: true,
      axes: true,
      mathExperimental: false
    }
  };

  let prefs = loadPrefs();

  // Bellek içi çizim belgeleri & 100 adımlı yerel undo/redo geçmişi
  const docCache = new Map();       // inkId -> doc
  const historyMap = new Map();     // inkId -> { undo: [], redo: [] }
  const saveTimers = new Map();     // inkId -> timeoutId
  const warnedSizeIds = new Set();

  let activeInkId = null;           // Son etkileşim kurulan çizim bloğu
  let activeStroke = null;          // O an devam eden vuruş
  let singletonCanvas = null;
  let singletonCtx = null;
  let sleepCanvasTimer = null;
  let inkIdleFlagTimer = null;
  let scratchpadOpen = false;
  let scratchpadDoc = null;
  let scratchpadSaveTimer = null;
  let uiBootstrapped = false;

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(INK_PREFS_KEY);
      if (!raw) return cloneDefaultPrefs();
      const parsed = JSON.parse(raw);
      return {
        ...cloneDefaultPrefs(),
        ...parsed,
        snapCategories: {
          ...DEFAULT_PREFS.snapCategories,
          ...(parsed.snapCategories || {})
        }
      };
    } catch (_) {
      return cloneDefaultPrefs();
    }
  }

  function cloneDefaultPrefs() {
    return {
      ...DEFAULT_PREFS,
      snapCategories: { ...DEFAULT_PREFS.snapCategories }
    };
  }

  function savePrefs() {
    try {
      localStorage.setItem(INK_PREFS_KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  function getActiveColor() {
    return prefs.tool === 'highlighter' ? (prefs.hlColor || '#fde047') : (prefs.color || '#1e293b');
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function escAttr(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  function makeNewDoc(w = 900, h = 400, tpl = prefs.defaultTpl || 'grid') {
    return {
      v: 1,
      w: Math.max(200, Math.round(Number(w) || 900)),
      h: Math.max(160, Math.round(Number(h) || 400)),
      tpl: TEMPLATES.some(t => t.id === tpl) ? tpl : 'grid',
      gridSize: 28,
      bg: 'transparent',
      items: []
    };
  }

  function getHistory(inkId) {
    if (!historyMap.has(inkId)) {
      historyMap.set(inkId, { undo: [], redo: [] });
    }
    return historyMap.get(inkId);
  }

  function pushHistory(inkId, entry) {
    const h = getHistory(inkId);
    h.undo.push(entry);
    if (h.undo.length > 100) h.undo.shift();
    h.redo.length = 0;
    refreshToolbarControls();
  }

  /* ========================================================================
     1. VEKTÖR DELTA KODLAYICI / ÇÖZÜCÜ & SVG OLUŞTURUCU
     ======================================================================== */
  function encodePointsToStroke(rawPoints, tool, color, baseSw) {
    const simp = (window.soShapeSnap && rawPoints.length > 4)
      ? window.soShapeSnap.rdpSimplify(rawPoints, tool === 'fountain' ? 0.55 : 0.65)
      : rawPoints.slice();

    const pts = simp.length ? simp : rawPoints;
    const p0 = pts[0];
    const ox = Math.round(p0.x * 10);
    const oy = Math.round(p0.y * 10);
    const deltas = [];
    let prevX = ox;
    let prevY = oy;
    for (let i = 1; i < pts.length; i++) {
      const cx = Math.round(pts[i].x * 10);
      const cy = Math.round(pts[i].y * 10);
      deltas.push(cx - prevX, cy - prevY);
      prevX = cx;
      prevY = cy;
    }

    let sw = baseSw;
    let op = 1;
    if (tool === 'pencil') { sw = round1(baseSw * 1.05); op = 0.64; }
    else if (tool === 'marker') { sw = round1(baseSw * 2.15); op = 0.90; }
    else if (tool === 'highlighter') { sw = round1(baseSw * 5.2); op = 0.34; }
    else if (tool === 'fountain') { sw = round1(baseSw * 1.1); op = 0.98; }

    const item = {
      id: 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      k: 'stroke',
      t: tool,
      c: color,
      sw,
      op,
      o: [ox, oy],
      d: deltas
    };

    if (tool === 'fountain' && pts.length >= 2) {
      // Hız tabanlı akıcı kalınlık (3. parti tuşsuz stylus uyumlu)
      const wArr = [];
      let smoothW = sw * 0.95;
      for (let i = 0; i < pts.length; i++) {
        if (i > 0) {
          const dt = Math.max(4, (pts[i].t || 0) - (pts[i - 1].t || 0));
          const dd = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          const vel = dd / dt; // px / ms
          const factor = Math.max(0.46, Math.min(1.48, 1.48 - vel * 0.62));
          const targetW = sw * factor;
          smoothW = smoothW * 0.68 + targetW * 0.32;
        }
        wArr.push(Math.max(4, Math.round(smoothW * 10)));
      }
      // Başlangıç ve bitişte doğal incelme
      if (wArr.length >= 3) {
        wArr[0] = Math.max(4, Math.round(wArr[0] * 0.72));
        wArr[wArr.length - 1] = Math.max(4, Math.round(wArr[wArr.length - 1] * 0.65));
      }
      item.w = wArr;
    }

    return item;
  }

  function decodeStrokePoints(item) {
    if (!item || !Array.isArray(item.o)) return [];
    let x = item.o[0];
    let y = item.o[1];
    const pts = [{ x: x / 10, y: y / 10 }];
    const d = item.d || [];
    for (let i = 0; i + 1 < d.length; i += 2) {
      x += d[i];
      y += d[i + 1];
      pts.push({ x: x / 10, y: y / 10 });
    }
    return pts;
  }

  function pointsToSmoothPathD(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) {
      const p = pts[0];
      return `M${round1(p.x)} ${round1(p.y)} L${round1(p.x + 0.1)} ${round1(p.y + 0.1)}`;
    }
    if (pts.length === 2) {
      return `M${round1(pts[0].x)} ${round1(pts[0].y)} L${round1(pts[1].x)} ${round1(pts[1].y)}`;
    }
    let d = `M${round1(pts[0].x)} ${round1(pts[0].y)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = round1((pts[i].x + pts[i + 1].x) / 2);
      const my = round1((pts[i].y + pts[i + 1].y) / 2);
      d += ` Q${round1(pts[i].x)} ${round1(pts[i].y)} ${mx} ${my}`;
    }
    const last = pts[pts.length - 1];
    d += ` L${round1(last.x)} ${round1(last.y)}`;
    return d;
  }

  function buildFountainRibbonPathD(pts, widthsTenths, fallbackSw) {
    if (pts.length < 2) return '';
    const left = [];
    const right = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      const nx = -ty;
      const ny = tx;
      const w = (Array.isArray(widthsTenths) && widthsTenths[i] != null) ? (widthsTenths[i] / 10) : fallbackSw;
      const r = Math.max(0.4, w / 2);
      left.push({ x: round1(p.x + nx * r), y: round1(p.y + ny * r) });
      right.push({ x: round1(p.x - nx * r), y: round1(p.y - ny * r) });
    }
    let d = `M${left[0].x} ${left[0].y}`;
    for (let i = 1; i < left.length; i++) {
      d += ` L${left[i].x} ${left[i].y}`;
    }
    for (let i = right.length - 1; i >= 0; i--) {
      d += ` L${right[i].x} ${right[i].y}`;
    }
    d += ' Z';
    return d;
  }

  function renderStrokeSvg(item) {
    const pts = decodeStrokePoints(item);
    if (!pts.length) return '';
    const c = escAttr(item.c || '#1e293b');
    const sw = Number(item.sw || 2.4);
    const op = item.op != null ? Number(item.op) : 1;
    const idAttr = item.id ? ` data-item-id="${escAttr(item.id)}"` : '';

    if (pts.length === 1) {
      const r = round1(Math.max(0.8, sw / 2));
      return `<circle${idAttr} cx="${round1(pts[0].x)}" cy="${round1(pts[0].y)}" r="${r}" fill="${c}" opacity="${op}"/>`;
    }

    if (item.t === 'fountain' && Array.isArray(item.w) && item.w.length === pts.length) {
      const ribbon = buildFountainRibbonPathD(pts, item.w, sw);
      const r0 = round1(Math.max(0.5, (item.w[0] / 10) / 2));
      const rN = round1(Math.max(0.5, (item.w[item.w.length - 1] / 10) / 2));
      const last = pts[pts.length - 1];
      return `<g${idAttr} fill="${c}" opacity="${op}"><path d="${ribbon}"/><circle cx="${round1(pts[0].x)}" cy="${round1(pts[0].y)}" r="${r0}"/><circle cx="${round1(last.x)}" cy="${round1(last.y)}" r="${rN}"/></g>`;
    }

    const d = pointsToSmoothPathD(pts);
    if (item.t === 'pencil') {
      // Hafif grafit doku hissi — GPU blur/filter kullanmadan çift ince geçit
      const coreSw = round1(Math.max(0.9, sw * 0.58));
      return `<g${idAttr} fill="none" stroke="${c}" stroke-linecap="round" stroke-linejoin="round">` +
        `<path d="${d}" stroke-width="${sw}" opacity="${round1(op * 0.58)}"/>` +
        `<path d="${d}" stroke-width="${coreSw}" stroke-dasharray="${round1(sw * 1.1)} ${round1(sw * 0.55)}" opacity="${round1(op * 0.82)}"/>` +
        `</g>`;
    }

    return `<path${idAttr} d="${d}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
  }

  function renderItemSvg(item) {
    if (!item) return '';
    if (item.k === 'stroke') return renderStrokeSvg(item);
    if (item.k === 'shape' && window.soShapeSnap) return window.soShapeSnap.renderShapeSvg(item);
    if (item.k === 'math' && window.soShapeSnap) return window.soShapeSnap.renderMathStampSvg(item);
    return '';
  }

  function renderTemplateDefsAndBg(doc, uidSuffix, isOverlay) {
    if (isOverlay || !doc.tpl || doc.tpl === 'plain') return { defs: '', bg: '' };
    const gs = Number(doc.gridSize || 28);
    const pid = `soPat_${uidSuffix}`;
    if (doc.tpl === 'lined') {
      return {
        defs: `<pattern id="${pid}" width="${gs}" height="${gs}" patternUnits="userSpaceOnUse"><path d="M 0 ${gs} L ${gs} ${gs}" fill="none" stroke="currentColor" stroke-opacity="0.16" stroke-width="1"/></pattern>`,
        bg: `<rect class="so-ink-tpl-bg" x="0" y="0" width="${doc.w}" height="${doc.h}" fill="url(#${pid})"/>`
      };
    }
    if (doc.tpl === 'grid') {
      return {
        defs: `<pattern id="${pid}" width="${gs}" height="${gs}" patternUnits="userSpaceOnUse"><path d="M ${gs} 0 L 0 0 0 ${gs}" fill="none" stroke="currentColor" stroke-opacity="0.14" stroke-width="1"/></pattern>`,
        bg: `<rect class="so-ink-tpl-bg" x="0" y="0" width="${doc.w}" height="${doc.h}" fill="url(#${pid})"/>`
      };
    }
    if (doc.tpl === 'dot') {
      const half = gs / 2;
      return {
        defs: `<pattern id="${pid}" width="${gs}" height="${gs}" patternUnits="userSpaceOnUse"><circle cx="${half}" cy="${half}" r="1.4" fill="currentColor" fill-opacity="0.26"/></pattern>`,
        bg: `<rect class="so-ink-tpl-bg" x="0" y="0" width="${doc.w}" height="${doc.h}" fill="url(#${pid})"/>`
      };
    }
    if (doc.tpl === 'coord') {
      const cx = Math.round(doc.w / 2 / gs) * gs;
      const cy = Math.round(doc.h / 2 / gs) * gs;
      return {
        defs: `<pattern id="${pid}" width="${gs}" height="${gs}" patternUnits="userSpaceOnUse"><path d="M ${gs} 0 L 0 0 0 ${gs}" fill="none" stroke="currentColor" stroke-opacity="0.13" stroke-width="1"/></pattern>`,
        bg: `<rect class="so-ink-tpl-bg" x="0" y="0" width="${doc.w}" height="${doc.h}" fill="url(#${pid})"/>` +
          `<g class="so-ink-coord-axes" stroke="currentColor" stroke-opacity="0.36" stroke-width="1.4" fill="none">` +
          `<line x1="16" y1="${cy}" x2="${doc.w - 16}" y2="${cy}"/>` +
          `<line x1="${cx}" y1="16" x2="${cx}" y2="${doc.h - 16}"/>` +
          `<path d="M${doc.w - 24} ${cy - 5} L${doc.w - 16} ${cy} L${doc.w - 24} ${cy + 5}"/>` +
          `<path d="M${cx - 5} 24 L${cx} 16 L${cx + 5} 24"/>` +
          `</g>`
      };
    }
    return { defs: '', bg: '' };
  }

  function renderDocToSvgString(doc, { inkId = 'svg', isOverlay = false } = {}) {
    const safeUid = String(inkId || 'svg').replace(/[^a-zA-Z0-9_]/g, '') + '_' + Math.random().toString(36).slice(2, 6);
    const { defs, bg } = renderTemplateDefsAndBg(doc, safeUid, isOverlay);
    const hlParts = [];
    const fgParts = [];
    const items = Array.isArray(doc.items) ? doc.items : [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const markup = renderItemSvg(it);
      if (!markup) continue;
      if (it.k === 'stroke' && it.t === 'highlighter') hlParts.push(markup);
      else fgParts.push(markup);
    }
    return `<svg class="so-ink-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${doc.w} ${doc.h}" preserveAspectRatio="xMidYMid meet">` +
      (defs ? `<defs>${defs}</defs>` : '') +
      bg +
      `<g class="so-ink-hl-layer">${hlParts.join('')}</g>` +
      `<g class="so-ink-fg-layer">${fgParts.join('')}</g>` +
      `</svg>`;
  }

  /* ========================================================================
     2. SINGLETON AKTİF CANVAS HAVUZU (DPR <= 2, MAX 2048px, 3 SN UYUTMA)
     ======================================================================== */
  function ensureSingletonCanvas() {
    if (!singletonCanvas) {
      singletonCanvas = document.createElement('canvas');
      singletonCanvas.className = 'so-ink-active-canvas';
      singletonCanvas.width = 1;
      singletonCanvas.height = 1;
      singletonCtx = singletonCanvas.getContext('2d');
    }
    return singletonCanvas;
  }

  function attachSingletonCanvas(stageEl, doc) {
    if (sleepCanvasTimer) {
      clearTimeout(sleepCanvasTimer);
      sleepCanvasTimer = null;
    }
    const canvas = ensureSingletonCanvas();
    const rect = stageEl.getBoundingClientRect();
    const cssW = Math.max(10, Math.round(rect.width));
    const cssH = Math.max(10, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxPx = 2048;
    const scaleClamp = Math.min(1, maxPx / Math.max(1, cssW * dpr), maxPx / Math.max(1, cssH * dpr));
    const effDpr = dpr * scaleClamp;
    const pxW = Math.max(1, Math.round(cssW * effDpr));
    const pxH = Math.max(1, Math.round(cssH * effDpr));

    if (canvas.parentNode !== stageEl) {
      stageEl.appendChild(canvas);
    }
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    singletonCtx.setTransform(1, 0, 0, 1, 0, 0);
    singletonCtx.clearRect(0, 0, pxW, pxH);
    return {
      canvas,
      ctx: singletonCtx,
      scaleX: pxW / Math.max(1, doc.w),
      scaleY: pxH / Math.max(1, doc.h)
    };
  }

  function clearSingletonCanvas() {
    if (singletonCanvas && singletonCtx) {
      singletonCtx.setTransform(1, 0, 0, 1, 0, 0);
      singletonCtx.clearRect(0, 0, singletonCanvas.width, singletonCanvas.height);
    }
  }

  function scheduleCanvasSleep() {
    if (sleepCanvasTimer) clearTimeout(sleepCanvasTimer);
    sleepCanvasTimer = setTimeout(() => {
      if (activeStroke) return;
      if (singletonCanvas) {
        singletonCanvas.width = 1;
        singletonCanvas.height = 1;
        if (singletonCanvas.parentNode) singletonCanvas.parentNode.removeChild(singletonCanvas);
      }
      sleepCanvasTimer = null;
    }, 3000);
  }

  function setInkActivityFlag(active) {
    if (inkIdleFlagTimer) {
      clearTimeout(inkIdleFlagTimer);
      inkIdleFlagTimer = null;
    }
    if (active) {
      window.__soInkActive = true;
      document.body.classList.add('ink-active');
    } else {
      inkIdleFlagTimer = setTimeout(() => {
        if (activeStroke) return;
        window.__soInkActive = false;
        document.body.classList.remove('ink-active');
      }, 1500);
    }
  }

  /* ========================================================================
     3. SİLGİ (VURUŞ SİLGİSİ + ALAN SİLGİSİ) YARDIMCILARI
     ======================================================================== */
  function pointToSegDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function hitTestItem(item, x, y, radius) {
    if (!item) return false;
    if (item.k === 'shape' || item.k === 'math') {
      return window.soShapeSnap ? window.soShapeSnap.hitTestShapeOrStamp(item, x, y, radius) : false;
    }
    if (item.k === 'stroke') {
      const pts = decodeStrokePoints(item);
      if (!pts.length) return false;
      const tol = radius + Number(item.sw || 2.4) * 0.55;
      if (pts.length === 1) {
        return Math.hypot(x - pts[0].x, y - pts[0].y) <= tol;
      }
      for (let i = 1; i < pts.length; i++) {
        if (pointToSegDist(x, y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= tol) {
          return true;
        }
      }
    }
    return false;
  }

  function splitStrokeByEraser(item, x, y, radius) {
    const pts = decodeStrokePoints(item);
    if (pts.length <= 2) return [];
    const tol = radius + Number(item.sw || 2.4) * 0.4;
    const chunks = [];
    let current = [];
    for (let i = 0; i < pts.length; i++) {
      const hit = Math.hypot(pts[i].x - x, pts[i].y - y) <= tol;
      if (hit) {
        if (current.length >= 2) chunks.push(current);
        current = [];
      } else {
        current.push({ x: pts[i].x, y: pts[i].y, t: i * 10 });
      }
    }
    if (current.length >= 2) chunks.push(current);
    return chunks.map(ch => {
      const re = encodePointsToStroke(ch, item.t || 'ballpoint', item.c || '#1e293b', Number(item.sw || 2.4));
      re.sw = item.sw;
      re.op = item.op;
      return re;
    });
  }

  function applyEraserAtPoint(blockEl, doc, x, y, eraseBatch) {
    const radius = Math.max(12, prefs.width * 5.2);
    const items = doc.items || [];
    let changed = false;

    if (prefs.eraserMode === 'area') {
      const nextItems = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!hitTestItem(it, x, y, radius)) {
          nextItems.push(it);
          continue;
        }
        changed = true;
        if (it.k === 'stroke') {
          const pieces = splitStrokeByEraser(it, x, y, radius);
          for (const pc of pieces) nextItems.push(pc);
        }
      }
      if (changed) {
        if (!eraseBatch.beforeSnapshot) eraseBatch.beforeSnapshot = items.slice();
        doc.items = nextItems;
        eraseBatch.dirty = true;
        renderSvgIntoBlock(blockEl, doc);
      }
    } else {
      // Vuruş Silgisi: dokunulan öğeyi tek hamlede siler
      const remaining = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (hitTestItem(it, x, y, radius)) {
          if (!eraseBatch.beforeSnapshot) eraseBatch.beforeSnapshot = items.slice();
          changed = true;
        } else {
          remaining.push(it);
        }
      }
      if (changed) {
        doc.items = remaining;
        eraseBatch.dirty = true;
        renderSvgIntoBlock(blockEl, doc);
      }
    }
  }

  /* ========================================================================
     4. BLOK DOM YAŞAM DÖNGÜSÜ, OTOMATİK UZAMA & PERSİSTANS
     ======================================================================== */
  function isOverlayEl(el) {
    return Boolean(el && el.classList && el.classList.contains('so-ink-overlay'));
  }

  function isScratchpadEl(el) {
    return Boolean(el && el.id === 'soScratchpadBlock');
  }

  function getDocForElement(blockEl) {
    const inkId = blockEl.getAttribute('data-ink-id') || ('ink_' + Date.now());
    if (!blockEl.getAttribute('data-ink-id')) blockEl.setAttribute('data-ink-id', inkId);
    if (isScratchpadEl(blockEl)) {
      if (!scratchpadDoc) scratchpadDoc = makeNewDoc(900, 460, prefs.defaultTpl || 'grid');
      docCache.set(inkId, scratchpadDoc);
      return scratchpadDoc;
    }
    if (!docCache.has(inkId)) {
      const w = Number(blockEl.getAttribute('data-ink-w') || 900);
      const h = Number(blockEl.getAttribute('data-ink-h') || 400);
      const tpl = blockEl.getAttribute('data-ink-tpl') || (isOverlayEl(blockEl) ? 'plain' : prefs.defaultTpl);
      docCache.set(inkId, makeNewDoc(w, h, tpl));
    }
    return docCache.get(inkId);
  }

  function renderSvgIntoBlock(blockEl, doc) {
    const stage = blockEl.querySelector('.so-ink-stage');
    if (!stage) return;
    const isOv = isOverlayEl(blockEl);
    const inkId = blockEl.getAttribute('data-ink-id') || 'ink';
    if (!isOv) {
      stage.style.aspectRatio = `${doc.w} / ${doc.h}`;
      blockEl.setAttribute('data-ink-w', String(doc.w));
      blockEl.setAttribute('data-ink-h', String(doc.h));
      blockEl.setAttribute('data-ink-tpl', doc.tpl || 'grid');
    }
    const oldSvg = stage.querySelector('svg.so-ink-svg');
    const holder = document.createElement('div');
    holder.innerHTML = renderDocToSvgString(doc, { inkId, isOverlay: isOv });
    const newSvg = holder.firstElementChild;
    if (oldSvg) oldSvg.replaceWith(newSvg);
    else stage.insertBefore(newSvg, stage.firstChild);

    // Şablon etiketini güncelle
    const tplBtn = blockEl.querySelector('.so-ink-tpl-btn');
    if (tplBtn) {
      const found = TEMPLATES.find(t => t.id === doc.tpl);
      tplBtn.textContent = (found ? found.label : 'Kareli') + ' ▾';
    }
  }

  function buildBlockChrome(blockEl, doc) {
    if (blockEl.querySelector('.so-ink-stage')) return;
    const isOv = isOverlayEl(blockEl);
    const isSp = isScratchpadEl(blockEl);
    const inkId = blockEl.getAttribute('data-ink-id') || ('ink_' + Date.now());
    blockEl.setAttribute('data-ink-id', inkId);
    blockEl.setAttribute('contenteditable', 'false');

    if (isOv) {
      const stage = document.createElement('div');
      stage.className = 'so-ink-stage so-ink-overlay-stage';
      stage.setAttribute('contenteditable', 'false');
      blockEl.innerHTML = '';
      blockEl.appendChild(stage);
      bindStageEvents(blockEl, stage);
      renderSvgIntoBlock(blockEl, doc);
      return;
    }

    const tplObj = TEMPLATES.find(t => t.id === doc.tpl) || TEMPLATES[2];
    blockEl.innerHTML = '';

    if (!isSp) {
      const topBar = document.createElement('div');
      topBar.className = 'so-ink-block-bar';
      topBar.setAttribute('contenteditable', 'false');
      topBar.innerHTML = `
        <span class="so-ink-block-badge">🖊️ Çizim Tuvali</span>
        <div class="so-ink-block-bar-acts">
          <button type="button" class="so-ink-mini-btn so-ink-tpl-btn" title="Kağıt arka planını değiştir">${tplObj.label} ▾</button>
          <button type="button" class="so-ink-mini-btn so-ink-clear-btn" title="Bu tuvali temizle">🧹 Temizle</button>
          <button type="button" class="so-ink-mini-btn so-ink-del-btn" title="Çizim bloğunu sil">🗑</button>
        </div>
      `;
      topBar.querySelector('.so-ink-tpl-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        cycleBlockTemplate(blockEl);
      });
      topBar.querySelector('.so-ink-clear-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        clearInkBlock(blockEl);
      });
      topBar.querySelector('.so-ink-del-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        deleteInkBlock(blockEl);
      });
      blockEl.appendChild(topBar);
    }

    const stage = document.createElement('div');
    stage.className = 'so-ink-stage';
    stage.setAttribute('contenteditable', 'false');
    stage.style.aspectRatio = `${doc.w} / ${doc.h}`;
    blockEl.appendChild(stage);

    const foot = document.createElement('div');
    foot.className = 'so-ink-block-foot';
    foot.setAttribute('contenteditable', 'false');
    foot.innerHTML = `
      <button type="button" class="so-ink-extend-btn" title="Çizim tuvalini aşağı doğru 280px uzat">+ Alan Uzat (+280px)</button>
    `;
    foot.querySelector('.so-ink-extend-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      extendCanvasHeight(blockEl, 280, false);
    });
    blockEl.appendChild(foot);

    bindStageEvents(blockEl, stage);
    renderSvgIntoBlock(blockEl, doc);
  }

  function extendCanvasHeight(blockEl, deltaPx = 280, isAuto = false) {
    if (!blockEl || isOverlayEl(blockEl)) return;
    const doc = getDocForElement(blockEl);
    doc.h = Math.min(12000, Math.round(doc.h + deltaPx));
    renderSvgIntoBlock(blockEl, doc);
    schedulePersistBlock(blockEl);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(
        isAuto ? `↕️ Tuval alt sınıra ulaşıldı — otomatik +${deltaPx}px uzatıldı.` : `↕️ Çizim alanı +${deltaPx}px uzatıldı.`,
        null, null, 2000
      );
    }
  }

  function cycleBlockTemplate(blockEl) {
    const doc = getDocForElement(blockEl);
    const idx = TEMPLATES.findIndex(t => t.id === doc.tpl);
    const next = TEMPLATES[(idx + 1) % TEMPLATES.length];
    doc.tpl = next.id;
    prefs.defaultTpl = next.id;
    savePrefs();
    renderSvgIntoBlock(blockEl, doc);
    refreshToolbarControls();
    schedulePersistBlock(blockEl);
  }

  function clearInkBlock(blockEl) {
    const doc = getDocForElement(blockEl);
    if (!doc.items.length) return;
    const inkId = blockEl.getAttribute('data-ink-id');
    const doClear = () => {
      pushHistory(inkId, { type: 'snapshot', before: doc.items.slice(), after: [] });
      doc.items = [];
      renderSvgIntoBlock(blockEl, doc);
      schedulePersistBlock(blockEl);
    };
    if (typeof window.openContextualConfirm === 'function') {
      window.openContextualConfirm({
        title: 'Tuval Temizlensin mi?',
        message: 'Bu çizim alanındaki tüm vuruşlar temizlenecek (Geri Al ile geri getirilebilir).',
        confirmLabel: '🧹 Temizle',
        danger: true,
        anchorEl: blockEl.querySelector('.so-ink-clear-btn') || blockEl,
        onConfirm: doClear
      });
    } else {
      doClear();
    }
  }

  function deleteInkBlock(blockEl) {
    const doDelete = () => {
      const parentCard = blockEl.closest('.block-row');
      const inkId = blockEl.getAttribute('data-ink-id');
      if (typeof window.pushUndo === 'function') window.pushUndo('active');
      docCache.delete(inkId);
      historyMap.delete(inkId);
      const containerRef = blockEl.closest('.card-content, .premise-text-area, .premise-media-area, .side-note-body');
      blockEl.remove();
      if (parentCard && containerRef) {
        syncHostContainerToModel(parentCard, containerRef);
      }
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('🗑 Çizim bloğu silindi.', null, null, 2200);
      }
    };
    if (typeof window.openContextualConfirm === 'function') {
      window.openContextualConfirm({
        title: 'Çizim Bloğu Silinsin mi?',
        message: 'Bu çizim bloğu karttan kaldırılacak.',
        confirmLabel: '🗑 Sil',
        danger: true,
        anchorEl: blockEl.querySelector('.so-ink-del-btn') || blockEl,
        onConfirm: doDelete
      });
    } else {
      doDelete();
    }
  }

  function syncHostContainerToModel(rowEl, containerEl) {
    if (!rowEl || !containerEl) return;
    const blockId = rowEl.id ? rowEl.id.replace(/^row_/, '') : '';
    const note = typeof window.getActiveNote === 'function' ? window.getActiveNote() : null;
    const blk = note?.blocks?.find(b => b.id === blockId);
    if (!blk) return;

    const cleanFn = typeof window.extractCleanEditorHtml === 'function'
      ? window.extractCleanEditorHtml
      : (el) => el.innerHTML;

    if (containerEl.classList.contains('card-content')) {
      blk.html = cleanFn(containerEl);
    } else if (containerEl.classList.contains('premise-text-area')) {
      const premBox = containerEl.closest('.independent-premise-box');
      const prId = premBox?.getAttribute('data-premise-id');
      let pr = prId ? blk.premises?.find(p => p.id === prId) : null;
      if (!pr && premBox) {
        const idx = [...rowEl.querySelectorAll('.independent-premise-box')].indexOf(premBox);
        pr = blk.premises?.[idx];
      }
      if (pr) pr.html = cleanFn(containerEl);
    } else if (containerEl.classList.contains('premise-media-area')) {
      const premBox = containerEl.closest('.independent-premise-box');
      const prId = premBox?.getAttribute('data-premise-id');
      let pr = prId ? blk.premises?.find(p => p.id === prId) : null;
      if (!pr && premBox) {
        const idx = [...rowEl.querySelectorAll('.independent-premise-box')].indexOf(premBox);
        pr = blk.premises?.[idx];
      }
      if (pr) {
        const raw = cleanFn(containerEl);
        pr.mediaHtml = typeof window.dehydrateAssetsInHtml === 'function' ? window.dehydrateAssetsInHtml(raw) : raw;
      }
    } else if (containerEl.classList.contains('side-note-body')) {
      const sideBox = containerEl.closest('.side-note-box');
      const idx = sideBox ? [...rowEl.querySelectorAll('.side-note-box')].indexOf(sideBox) : -1;
      if (idx >= 0 && blk.sideNotes?.[idx]) {
        blk.sideNotes[idx].html = cleanFn(containerEl);
      }
    }
    note.updatedAt = Date.now();
    if (typeof window.saveDatabase === 'function') {
      window.saveDatabase(true);
    }
  }

  async function persistBlockNow(blockEl) {
    if (!blockEl || !blockEl.isConnected) return;
    const inkId = blockEl.getAttribute('data-ink-id');
    const doc = getDocForElement(blockEl);

    if (isScratchpadEl(blockEl)) {
      await saveScratchpadDraft(doc);
      return;
    }

    const jsonStr = JSON.stringify(doc);
    const byteLen = jsonStr.length;
    if (byteLen > 180000 && !warnedSizeIds.has(inkId)) {
      warnedSizeIds.add(inkId);
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('⚠️ Bu çizim bloğu çok doldu; daha hızlı performans için yeni çizim bloğu açmanız önerilir.', null, null, 5000);
      }
    }

    if (typeof window.soAssets?.storeJsonAsset === 'function') {
      const hash = await window.soAssets.storeJsonAsset(jsonStr).catch(() => '');
      if (hash) {
        blockEl.setAttribute('data-asset', hash);
      }
    }

    const rowEl = blockEl.closest('.block-row');
    const containerEl = blockEl.closest('.card-content, .premise-text-area, .premise-media-area, .side-note-body');
    if (rowEl && containerEl) {
      syncHostContainerToModel(rowEl, containerEl);
    }
  }

  function schedulePersistBlock(blockEl) {
    const inkId = blockEl.getAttribute('data-ink-id') || 'sp';
    if (isScratchpadEl(blockEl)) {
      if (scratchpadSaveTimer) clearTimeout(scratchpadSaveTimer);
      scratchpadSaveTimer = setTimeout(() => {
        scratchpadSaveTimer = null;
        persistBlockNow(blockEl);
      }, 450);
      return;
    }
    if (saveTimers.has(inkId)) clearTimeout(saveTimers.get(inkId));
    saveTimers.set(inkId, setTimeout(() => {
      saveTimers.delete(inkId);
      persistBlockNow(blockEl);
    }, 650));
  }

  /* ========================================================================
     5. AVUÇ İÇİ REDDİ (PALM REJECTION) & POINTER ÇİZİM MOTORU
     ======================================================================== */
  function getStageCoords(stageEl, doc, clientX, clientY) {
    const rect = stageEl.getBoundingClientRect();
    const rx = (clientX - rect.left) / Math.max(1, rect.width);
    const ry = (clientY - rect.top) / Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(doc.w, rx * doc.w)),
      y: Math.max(0, Math.min(doc.h, ry * doc.h))
    };
  }

  function drawIncrementalSegment(ctx, tool, color, baseSw, pPrev, pCur, scaleX, scaleY, prevWRef) {
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;

    let sw = baseSw;
    let op = 1;
    if (tool === 'pencil') { sw = baseSw * 1.05; op = 0.62; }
    else if (tool === 'marker') { sw = baseSw * 2.15; op = 0.90; }
    else if (tool === 'highlighter') { sw = baseSw * 5.2; op = 0.34; }
    else if (tool === 'fountain') {
      const dt = Math.max(4, (pCur.t || 0) - (pPrev.t || 0));
      const dd = Math.hypot(pCur.x - pPrev.x, pCur.y - pPrev.y);
      const vel = dd / dt;
      const target = baseSw * 1.1 * Math.max(0.46, Math.min(1.48, 1.48 - vel * 0.62));
      sw = (prevWRef.w || target) * 0.68 + target * 0.32;
      prevWRef.w = sw;
      op = 0.98;
    }

    ctx.lineWidth = sw;
    ctx.globalAlpha = op;
    ctx.beginPath();
    ctx.moveTo(pPrev.x, pPrev.y);
    ctx.lineTo(pCur.x, pCur.y);
    ctx.stroke();
    ctx.restore();
  }

  function canDrawOnStage(blockEl) {
    if (isScratchpadEl(blockEl)) return true;
    if (isOverlayEl(blockEl)) {
      const photoCard = blockEl.closest('.inline-photo-card');
      return document.body.classList.contains('ink-mode') || Boolean(photoCard && photoCard.classList.contains('ink-annotating'));
    }
    return true;
  }

  function bindStageEvents(blockEl, stageEl) {
    if (stageEl.dataset.inkBound === '1') return;
    stageEl.dataset.inkBound = '1';

    // iPadOS Safari / WebKit Avuç İçi Reddi (passive: false)
    const onTouchPrevent = (e) => {
      if (!canDrawOnStage(blockEl)) return;
      const touches = e.touches || [];
      const changed = e.changedTouches || [];
      if (prefs.inputMode === 'pen-only') {
        let hasStylus = false;
        for (let i = 0; i < touches.length; i++) {
          if (touches[i].touchType === 'stylus') { hasStylus = true; break; }
        }
        if (!hasStylus) {
          for (let i = 0; i < changed.length; i++) {
            if (changed[i].touchType === 'stylus') { hasStylus = true; break; }
          }
        }
        if (hasStylus) {
          e.preventDefault();
        }
      } else {
        // Dokunarak da Çiz: 1 parmak çizer, 2+ parmak sayfayı kaydırır/yakınlaştırır!
        if (touches.length === 1) {
          e.preventDefault();
        } else if (touches.length >= 2 && activeStroke && activeStroke.pointerType === 'touch') {
          if (activeStroke.points.length <= 5 && activeStroke.pathLen < 16) {
            abortActiveStroke();
          }
        }
      }
    };

    stageEl.addEventListener('touchstart', onTouchPrevent, { passive: false });
    stageEl.addEventListener('touchmove', onTouchPrevent, { passive: false });

    stageEl.addEventListener('pointerdown', (e) => {
      if (!canDrawOnStage(blockEl)) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.pointerType === 'touch' && prefs.inputMode === 'pen-only') return;
      if (e.isPrimary === false) return;

      // Eğer kullanıcı Oku/Metin modunda doğrudan bir çizim bloğuna kalemle dokunduysa Kalem moduna geçir
      if (!isScratchpadEl(blockEl) && !document.body.classList.contains('ink-mode')) {
        if (typeof window.setStudioMode === 'function') {
          window.setStudioMode('ink', { silent: true });
        }
      }

      e.stopPropagation();
      if (e.pointerType === 'pen' || prefs.inputMode === 'touch-draw') {
        e.preventDefault();
      }

      const inkId = blockEl.getAttribute('data-ink-id');
      const doc = getDocForElement(blockEl);
      activeInkId = inkId;
      highlightActiveBlock(blockEl);

      // Yumuşak 480 KB sınırı kontrolü
      if (!isScratchpadEl(blockEl) && prefs.tool !== 'eraser' && JSON.stringify(doc).length > 480000) {
        if (typeof window.showStudioToast === 'function') {
          window.showStudioToast('⚠️ Bu çizim bloğu boyut sınırına ulaştı; lütfen karta yeni bir çizim bloğu ekleyin.', null, null, 4500);
        }
        return;
      }

      try { stageEl.setPointerCapture(e.pointerId); } catch (_) {}
      setInkActivityFlag(true);

      const pt = getStageCoords(stageEl, doc, e.clientX, e.clientY);
      pt.t = e.timeStamp || performance.now();

      if (prefs.tool === 'eraser') {
        const eraseBatch = { beforeSnapshot: null, dirty: false };
        activeStroke = {
          mode: 'erase',
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          blockEl,
          stageEl,
          doc,
          inkId,
          points: [pt],
          pathLen: 0,
          eraseBatch
        };
        applyEraserAtPoint(blockEl, doc, pt.x, pt.y, eraseBatch);
        return;
      }

      const attached = attachSingletonCanvas(stageEl, doc);
      const color = getActiveColor();
      const tool = prefs.tool;
      const baseSw = prefs.width;

      activeStroke = {
        mode: 'draw',
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        blockEl,
        stageEl,
        doc,
        inkId,
        tool,
        color,
        baseSw,
        scaleX: attached.scaleX,
        scaleY: attached.scaleY,
        ctx: attached.ctx,
        points: [pt],
        pathLen: 0,
        maxY: pt.y,
        prevWRef: { w: baseSw },
        holdTimer: null,
        holdAnchor: pt,
        snappedItem: null
      };

      // Başlangıç noktası
      drawIncrementalSegment(attached.ctx, tool, color, baseSw, pt, { x: pt.x + 0.05, y: pt.y + 0.05, t: pt.t + 1 }, attached.scaleX, attached.scaleY, activeStroke.prevWRef);
    });

    stageEl.addEventListener('pointermove', (e) => {
      if (!activeStroke || activeStroke.pointerId !== e.pointerId || activeStroke.stageEl !== stageEl) return;
      e.stopPropagation();

      const events = (typeof e.getCoalescedEvents === 'function') ? e.getCoalescedEvents() : [e];
      const list = events && events.length ? events : [e];

      for (let i = 0; i < list.length; i++) {
        const ev = list[i];
        const pt = getStageCoords(stageEl, activeStroke.doc, ev.clientX, ev.clientY);
        pt.t = ev.timeStamp || performance.now();
        const prev = activeStroke.points[activeStroke.points.length - 1];
        const stepDist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
        if (stepDist < 0.7) continue;

        activeStroke.points.push(pt);
        activeStroke.pathLen += stepDist;
        if (pt.y > activeStroke.maxY) activeStroke.maxY = pt.y;

        if (activeStroke.mode === 'erase') {
          applyEraserAtPoint(activeStroke.blockEl, activeStroke.doc, pt.x, pt.y, activeStroke.eraseBatch);
          continue;
        }

        // Eğer önceden Hold-to-Snap önizlemesi aktifse ve kullanıcı belirgin biçimde devam ederse iptal et
        if (activeStroke.snappedItem) {
          const drift = Math.hypot(pt.x - activeStroke.holdAnchor.x, pt.y - activeStroke.holdAnchor.y);
          if (drift > 14) {
            activeStroke.snappedItem = null;
            redrawRawStrokeOnCanvas(activeStroke);
          } else {
            continue;
          }
        }

        drawIncrementalSegment(
          activeStroke.ctx,
          activeStroke.tool,
          activeStroke.color,
          activeStroke.baseSw,
          prev,
          pt,
          activeStroke.scaleX,
          activeStroke.scaleY,
          activeStroke.prevWRef
        );

        // Hold-to-Snap (~400ms durgunluk takibi — yalnızca düz kalemlerde, fosforlu/silgide değil)
        if (prefs.holdSnap && activeStroke.tool !== 'highlighter' && window.soShapeSnap) {
          const distFromAnchor = Math.hypot(pt.x - activeStroke.holdAnchor.x, pt.y - activeStroke.holdAnchor.y);
          if (distFromAnchor > 7) {
            activeStroke.holdAnchor = pt;
            if (activeStroke.holdTimer) clearTimeout(activeStroke.holdTimer);
            const strokeRef = activeStroke;
            strokeRef.holdTimer = setTimeout(() => {
              if (activeStroke !== strokeRef || strokeRef.snappedItem) return;
              const recognized = window.soShapeSnap.recognizeShape(strokeRef.points, prefs.snapCategories);
              if (!recognized) return;
              recognized.id = 'g_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
              recognized.c = strokeRef.color;
              recognized.sw = strokeRef.tool === 'marker' ? round1(strokeRef.baseSw * 2.15) : strokeRef.baseSw;
              recognized.op = strokeRef.tool === 'pencil' ? 0.68 : 1;
              strokeRef.snappedItem = recognized;
              clearSingletonCanvas();
              window.soShapeSnap.drawShapePreviewOnCanvas(strokeRef.ctx, recognized, strokeRef.scaleX, strokeRef.scaleY);
              stageEl.classList.add('so-snap-flash');
              setTimeout(() => stageEl.classList.remove('so-snap-flash'), 340);
            }, 400);
          }
        }
      }
    });

    const finishPointer = (e, isCancel) => {
      if (!activeStroke || activeStroke.pointerId !== e.pointerId || activeStroke.stageEl !== stageEl) return;
      const st = activeStroke;
      activeStroke = null;
      if (st.holdTimer) clearTimeout(st.holdTimer);
      try { stageEl.releasePointerCapture(e.pointerId); } catch (_) {}

      if (st.mode === 'erase') {
        if (st.eraseBatch.dirty && st.eraseBatch.beforeSnapshot) {
          pushHistory(st.inkId, {
            type: 'snapshot',
            before: st.eraseBatch.beforeSnapshot,
            after: st.doc.items.slice()
          });
          schedulePersistBlock(st.blockEl);
        }
        setInkActivityFlag(false);
        return;
      }

      clearSingletonCanvas();
      scheduleCanvasSleep();
      setInkActivityFlag(false);

      // pointercancel koruması: kısa/avuç içi vuruşsa çöpe at, gerçek uzun kalem vuruşuysa kurtar
      if (isCancel && (st.points.length <= 3 || st.pathLen < 8 || st.pointerType !== 'pen')) {
        return;
      }

      const rawItem = encodePointsToStroke(st.points, st.tool, st.color, st.baseSw);
      if (st.snappedItem) {
        // 2 KADEMELİ GERİ AL:
        // 1. Geri Al -> yalnız Hold-to-Snap'ı iptal edip ham el yazısı çizgisine döner
        // 2. Geri Al -> ham vuruşu siler
        st.doc.items.push(st.snappedItem);
        pushHistory(st.inkId, { type: 'add', item: rawItem });
        pushHistory(st.inkId, {
          type: 'snap-replace',
          rawItem,
          snappedItem: st.snappedItem
        });
        if (typeof window.showStudioToast === 'function') {
          const lbl = window.soShapeSnap?.getShapeLabel?.(st.snappedItem) || 'Şekil';
          window.showStudioToast(`✨ ${lbl} düzeltildi (1× Geri Al = ham çizime dön)`, null, null, 2200);
        }
      } else {
        st.doc.items.push(rawItem);
        pushHistory(st.inkId, { type: 'add', item: rawItem });
      }

      // Alt %15 bandına çizildiyse tuvali otomatik +240px uzat (sabit oranlı görsel katmanı hariç)
      if (!isOverlayEl(st.blockEl) && st.maxY >= st.doc.h * 0.85) {
        extendCanvasHeight(st.blockEl, 240, true);
      } else {
        renderSvgIntoBlock(st.blockEl, st.doc);
        schedulePersistBlock(st.blockEl);
      }
      refreshToolbarControls();
    };

    stageEl.addEventListener('pointerup', (e) => finishPointer(e, false));
    stageEl.addEventListener('pointercancel', (e) => finishPointer(e, true));
  }

  function redrawRawStrokeOnCanvas(st) {
    clearSingletonCanvas();
    const wRef = { w: st.baseSw };
    for (let i = 1; i < st.points.length; i++) {
      drawIncrementalSegment(st.ctx, st.tool, st.color, st.baseSw, st.points[i - 1], st.points[i], st.scaleX, st.scaleY, wRef);
    }
  }

  function abortActiveStroke() {
    if (!activeStroke) return;
    if (activeStroke.holdTimer) clearTimeout(activeStroke.holdTimer);
    try { activeStroke.stageEl.releasePointerCapture(activeStroke.pointerId); } catch (_) {}
    activeStroke = null;
    clearSingletonCanvas();
    scheduleCanvasSleep();
    setInkActivityFlag(false);
  }

  function highlightActiveBlock(blockEl) {
    document.querySelectorAll('.so-ink-block.ink-focused').forEach(el => {
      if (el !== blockEl) el.classList.remove('ink-focused');
    });
    if (blockEl && blockEl.classList.contains('so-ink-block')) {
      blockEl.classList.add('ink-focused');
    }
  }

  function findBlockByInkId(inkId) {
    if (!inkId) return null;
    return document.querySelector(`[data-ink-id="${inkId}"]`);
  }

  /* ========================================================================
     6. 2 KADEMELİ GERİ AL / YİNELE (HOLD-TO-SNAP UYUMLU)
     ======================================================================== */
  function undoInk(targetInkId = null) {
    const inkId = targetInkId || (scratchpadOpen ? 'so_scratchpad_main' : activeInkId);
    if (!inkId) return false;
    const blockEl = findBlockByInkId(inkId);
    const doc = blockEl ? getDocForElement(blockEl) : docCache.get(inkId);
    if (!blockEl || !doc) return false;
    const h = getHistory(inkId);
    if (!h.undo.length) return false;

    const step = h.undo.pop();
    if (step.type === 'snap-replace') {
      const idx = doc.items.findIndex(it => it.id === step.snappedItem.id);
      if (idx >= 0) doc.items.splice(idx, 1, step.rawItem);
      else doc.items.push(step.rawItem);
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('↩️ Şekil düzeltme geri alındı — ham çizime dönüldü.', null, null, 2000);
      }
    } else if (step.type === 'add') {
      const idx = doc.items.findIndex(it => it.id === step.item.id);
      if (idx >= 0) doc.items.splice(idx, 1);
    } else if (step.type === 'snapshot') {
      doc.items = step.before.slice();
    }
    h.redo.push(step);
    renderSvgIntoBlock(blockEl, doc);
    schedulePersistBlock(blockEl);
    refreshToolbarControls();
    return true;
  }

  function redoInk(targetInkId = null) {
    const inkId = targetInkId || (scratchpadOpen ? 'so_scratchpad_main' : activeInkId);
    if (!inkId) return false;
    const blockEl = findBlockByInkId(inkId);
    const doc = blockEl ? getDocForElement(blockEl) : docCache.get(inkId);
    if (!blockEl || !doc) return false;
    const h = getHistory(inkId);
    if (!h.redo.length) return false;

    const step = h.redo.pop();
    if (step.type === 'snap-replace') {
      const idx = doc.items.findIndex(it => it.id === step.rawItem.id);
      if (idx >= 0) doc.items.splice(idx, 1, step.snappedItem);
      else doc.items.push(step.snappedItem);
    } else if (step.type === 'add') {
      doc.items.push(step.item);
    } else if (step.type === 'snapshot') {
      doc.items = step.after.slice();
    }
    h.undo.push(step);
    renderSvgIntoBlock(blockEl, doc);
    schedulePersistBlock(blockEl);
    refreshToolbarControls();
    return true;
  }

  /* ========================================================================
     7. ∑ YAPI PARAMETRİK DAMGA EKLEME
     ======================================================================== */
  function insertMathStampIntoActive(sym) {
    if (!window.soShapeSnap) return;
    let targetId = scratchpadOpen ? 'so_scratchpad_main' : activeInkId;
    let blockEl = targetId ? findBlockByInkId(targetId) : null;
    if (!blockEl) {
      blockEl = document.querySelector('#editorContainer .so-ink-block');
      if (blockEl) targetId = blockEl.getAttribute('data-ink-id');
    }
    if (!blockEl) {
      // Aktif notta henüz çizim bloğu yoksa ilk karta veya aktif karta otomatik ekle
      const firstRow = document.querySelector('#editorContainer .block-row:not(.filtered-out)');
      if (firstRow) {
        const blkId = firstRow.id.replace(/^row_/, '');
        blockEl = insertInkBlockInCard(blkId);
        targetId = blockEl?.getAttribute('data-ink-id');
      }
    }
    if (!blockEl) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Önce bir karta 🖊️ Çizim Tuvali ekleyin veya Karalama Tahtasını açın.', null, null, 2800);
      }
      return;
    }

    const doc = getDocForElement(blockEl);
    // Damgayı görünür orta bölgeye yerleştir (üst üste binmesin diye hafif kaydır)
    const countMath = doc.items.filter(it => it.k === 'math').length;
    const offset = (countMath % 4) * 24;
    const cx = Math.min(doc.w - 110, Math.max(110, doc.w * 0.5 + offset - 36));
    const cy = Math.min(doc.h - 90, Math.max(90, Math.min(doc.h * 0.45, 220) + offset));
    const stamp = window.soShapeSnap.createMathStamp(sym, cx, cy, prefs.color || '#1e293b', prefs.width || 2.6);

    doc.items.push(stamp);
    pushHistory(targetId, { type: 'add', item: stamp });
    renderSvgIntoBlock(blockEl, doc);
    schedulePersistBlock(blockEl);
    closeInkPopovers();
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(`∑ ${window.soShapeSnap.getShapeLabel(stamp)} damgası eklendi.`, null, null, 1800);
    }
  }

  /* ========================================================================
     8. HYDRATION, BULUT YAMASI & STANDALONE / PNG DIŞA AKTARIM
     ======================================================================== */
  async function hydrateSingleInkNode(el) {
    if (!el || !el.isConnected) return;
    let inkId = el.getAttribute('data-ink-id');
    if (!inkId) {
      inkId = 'ink_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
      el.setAttribute('data-ink-id', inkId);
    }
    const hash = el.getAttribute('data-asset') || '';
    const alreadyHash = el.dataset.hydratedHash || '';
    const hasStage = Boolean(el.querySelector('.so-ink-stage'));

    if (hasStage && hash === alreadyHash) return;

    let doc = null;
    if (hash && typeof window.soAssets?.getJsonAsset === 'function') {
      doc = await window.soAssets.getJsonAsset(hash, { fetchCloud: true }).catch(() => null);
    }
    if (!doc || typeof doc !== 'object' || !Array.isArray(doc.items)) {
      const w = Number(el.getAttribute('data-ink-w') || 900);
      const h = Number(el.getAttribute('data-ink-h') || (isOverlayEl(el) ? 600 : 400));
      const tpl = el.getAttribute('data-ink-tpl') || (isOverlayEl(el) ? 'plain' : prefs.defaultTpl);
      doc = makeNewDoc(w, h, tpl);
    }
    docCache.set(inkId, doc);
    el.dataset.hydratedHash = hash;
    buildBlockChrome(el, doc);
    renderSvgIntoBlock(el, doc);
  }

  async function hydrateElement(rootEl) {
    const scope = rootEl && typeof rootEl.querySelectorAll === 'function' ? rootEl : document;
    const nodes = [...scope.querySelectorAll('.so-ink-block, .so-ink-overlay')];
    if (!nodes.length) return;
    await Promise.all(nodes.map(n => hydrateSingleInkNode(n)));
  }

  async function hydrateHash(hash) {
    if (!hash) return;
    const safeHash = String(hash).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeHash) return;
    const nodes = [...document.querySelectorAll(`.so-ink-block[data-asset="${safeHash}"], .so-ink-overlay[data-asset="${safeHash}"]`)];
    if (!nodes.length) return;
    await Promise.all(nodes.map(n => hydrateSingleInkNode(n)));
  }

  async function hydrateAllInEditor() {
    const ed = document.getElementById('editorContainer');
    if (ed) await hydrateElement(ed);
  }

  async function patchInkHashesInDom(note) {
    if (!note || !Array.isArray(note.blocks)) return;
    const parser = new DOMParser();
    const targets = [];
    for (const blk of note.blocks) {
      if (!blk) continue;
      const htmls = [blk.html || ''];
      (blk.premises || []).forEach(p => { if (p?.html) htmls.push(p.html); if (p?.mediaHtml) htmls.push(p.mediaHtml); });
      (blk.sideNotes || []).forEach(s => { if (s?.html) htmls.push(s.html); });
      for (const h of htmls) {
        if (!h.includes('data-ink-id')) continue;
        const d = parser.parseFromString(h, 'text/html');
        d.querySelectorAll('.so-ink-block[data-ink-id], .so-ink-overlay[data-ink-id]').forEach(n => {
          targets.push({
            id: n.getAttribute('data-ink-id'),
            hash: n.getAttribute('data-asset') || '',
            w: n.getAttribute('data-ink-w'),
            h: n.getAttribute('data-ink-h'),
            tpl: n.getAttribute('data-ink-tpl')
          });
        });
      }
    }
    for (const t of targets) {
      const live = document.querySelector(`[data-ink-id="${t.id}"]`);
      if (!live) continue;
      if (live.getAttribute('data-asset') !== t.hash) {
        if (t.hash) live.setAttribute('data-asset', t.hash);
        if (t.w) live.setAttribute('data-ink-w', t.w);
        if (t.h) live.setAttribute('data-ink-h', t.h);
        if (t.tpl) live.setAttribute('data-ink-tpl', t.tpl);
        live.dataset.hydratedHash = '';
        await hydrateSingleInkNode(live);
      }
    }
  }

  // Faz 3 Hazırlık Kancası: Çizim bloğunu PNG Blob olarak dışa aktarır
  async function exportInkBlockAsPngBlob(inkId) {
    const blockEl = findBlockByInkId(inkId);
    const doc = blockEl ? getDocForElement(blockEl) : docCache.get(inkId);
    if (!doc) return null;
    const svgStr = renderDocToSvgString(doc, { inkId, isOverlay: isOverlayEl(blockEl) });
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    try {
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = url;
      });
      const c = document.createElement('canvas');
      c.width = Math.min(2048, doc.w * 2);
      c.height = Math.min(2048, Math.round(c.width * (doc.h / Math.max(1, doc.w))));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return await new Promise(res => c.toBlob(res, 'image/png'));
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /* ========================================================================
     9. KART, ÖNCÜL KARTI & GÖRSEL ÜZERİ ÇİZİM EKLEME KANCALARI
     ======================================================================== */
  function createInkBlockElement({ w = 900, h = 400, tpl = prefs.defaultTpl || 'grid', hash = '' } = {}) {
    const inkId = 'ink_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const div = document.createElement('div');
    div.className = 'so-ink-block';
    div.setAttribute('data-ink-id', inkId);
    if (hash) div.setAttribute('data-asset', hash);
    div.setAttribute('data-ink-w', String(w));
    div.setAttribute('data-ink-h', String(h));
    div.setAttribute('data-ink-tpl', tpl);
    div.setAttribute('contenteditable', 'false');
    return div;
  }

  function insertInkBlockInCard(blockId, { docOverride = null, hash = '' } = {}) {
    const rowEl = document.getElementById('row_' + blockId);
    const contentEl = rowEl?.querySelector('.card-content');
    if (!rowEl || !contentEl) return null;
    if (typeof window.pushUndo === 'function') window.pushUndo('active');

    const w = docOverride?.w || 900;
    const h = docOverride?.h || 400;
    const tpl = docOverride?.tpl || prefs.defaultTpl || 'grid';
    const blockEl = createInkBlockElement({ w, h, tpl, hash });
    const inkId = blockEl.getAttribute('data-ink-id');

    const doc = docOverride ? JSON.parse(JSON.stringify(docOverride)) : makeNewDoc(w, h, tpl);
    docCache.set(inkId, doc);
    contentEl.appendChild(blockEl);
    buildBlockChrome(blockEl, doc);
    activeInkId = inkId;
    highlightActiveBlock(blockEl);

    if (typeof window.setStudioMode === 'function' && !document.body.classList.contains('ink-mode')) {
      window.setStudioMode('ink', { silent: true });
    }
    persistBlockNow(blockEl);
    blockEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return blockEl;
  }

  function insertInkBlockInPremise(blockId, prId) {
    const rowEl = document.getElementById('row_' + blockId);
    if (!rowEl) return null;
    let premBox = rowEl.querySelector(`.independent-premise-box[data-premise-id="${prId}"]`);
    if (!premBox) premBox = rowEl.querySelector('.independent-premise-box');
    const textArea = premBox?.querySelector('.premise-text-area');
    if (!premBox || !textArea) return null;

    if (typeof window.pushUndo === 'function') window.pushUndo('active');
    const blockEl = createInkBlockElement({ w: 900, h: 320, tpl: prefs.defaultTpl || 'grid' });
    const inkId = blockEl.getAttribute('data-ink-id');
    const doc = makeNewDoc(900, 320, prefs.defaultTpl || 'grid');
    docCache.set(inkId, doc);
    textArea.appendChild(blockEl);
    buildBlockChrome(blockEl, doc);
    activeInkId = inkId;
    highlightActiveBlock(blockEl);

    if (typeof window.setStudioMode === 'function' && !document.body.classList.contains('ink-mode')) {
      window.setStudioMode('ink', { silent: true });
    }
    persistBlockNow(blockEl);
    blockEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return blockEl;
  }

  function insertInkCardAfter(idx) {
    const note = typeof window.getActiveNote === 'function' ? window.getActiveNote() : null;
    if (!note) return;
    if (typeof window.pushUndo === 'function') window.pushUndo('active');
    const inkId = 'ink_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const tpl = prefs.defaultTpl || 'grid';
    const newBlk = {
      id: 'blk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      role: 'Çizim',
      pin: null,
      premises: [],
      premisesHidden: false,
      sideNotes: [],
      sideNotesHidden: false,
      pageBreak: false,
      html: `<div class="so-ink-block" data-ink-id="${inkId}" data-ink-w="900" data-ink-h="460" data-ink-tpl="${tpl}" contenteditable="false"></div>`
    };
    const pos = Math.max(0, Math.min(note.blocks.length, Number(idx) + 1));
    note.blocks.splice(pos, 0, newBlk);
    note.updatedAt = Date.now();
    if (typeof window.saveDatabase === 'function') window.saveDatabase(true);
    if (typeof window.renderEditor === 'function') window.renderEditor();
    if (typeof window.setStudioMode === 'function') window.setStudioMode('ink', { silent: true });
    setTimeout(() => {
      const el = findBlockByInkId(inkId);
      if (el) {
        activeInkId = inkId;
        highlightActiveBlock(el);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
  }

  function openInkOnPhoto(photoId) {
    const card = document.getElementById(photoId);
    if (!card) return;
    const img = card.querySelector('img');
    if (!img) return;

    // Eski notlardaki çıplak <img> yapısını geriye dönük uyumlu .inline-photo-stage içine sar
    let stageWrap = card.querySelector('.inline-photo-stage');
    if (!stageWrap) {
      stageWrap = document.createElement('div');
      stageWrap.className = 'inline-photo-stage';
      img.parentNode.insertBefore(stageWrap, img);
      stageWrap.appendChild(img);
    }

    let overlay = stageWrap.querySelector('.so-ink-overlay');
    const natW = img.naturalWidth || Math.max(400, Math.round(img.clientWidth * 2)) || 1000;
    const natH = img.naturalHeight || Math.max(300, Math.round(img.clientHeight * 2)) || 700;

    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'so-ink-overlay';
      overlay.setAttribute('data-ink-id', 'ovl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6));
      overlay.setAttribute('data-ink-w', String(natW));
      overlay.setAttribute('data-ink-h', String(natH));
      overlay.setAttribute('contenteditable', 'false');
      stageWrap.appendChild(overlay);
    }

    const isAlreadyAnnotating = card.classList.contains('ink-annotating');
    document.querySelectorAll('.inline-photo-card.ink-annotating').forEach(c => c.classList.remove('ink-annotating'));

    if (!isAlreadyAnnotating) {
      card.classList.add('ink-annotating');
      const doc = getDocForElement(overlay);
      doc.w = Number(overlay.getAttribute('data-ink-w') || natW);
      doc.h = Number(overlay.getAttribute('data-ink-h') || natH);
      doc.tpl = 'plain';
      buildBlockChrome(overlay, doc);
      activeInkId = overlay.getAttribute('data-ink-id');

      if (typeof window.setStudioMode === 'function' && !document.body.classList.contains('ink-mode')) {
        window.setStudioMode('ink', { silent: true });
      }
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('🖊️ Görsel üzeri çizim açık — kalemle doğrudan işaretleyebilirsiniz.', null, null, 2400);
      }
    } else {
      persistBlockNow(overlay);
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('✓ Görsel işaretlemesi kaydedildi.', null, null, 1800);
      }
    }
  }

  /* ========================================================================
     10. YEREL GEÇİCİ KARALAMA TAHTASI (KARAR 5B — BULUTA GİTMEZ, YEREL IDB)
     ======================================================================== */
  async function loadScratchpadDraft() {
    if (scratchpadDoc) return scratchpadDoc;
    try {
      if (typeof window.idbGetStateKey === 'function') {
        const rec = await window.idbGetStateKey(SCRATCHPAD_IDB_KEY);
        if (rec && Array.isArray(rec.items)) {
          scratchpadDoc = rec;
          return scratchpadDoc;
        }
      }
    } catch (_) {}
    try {
      const raw = localStorage.getItem(SCRATCHPAD_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items)) {
          scratchpadDoc = parsed;
          return scratchpadDoc;
        }
      }
    } catch (_) {}
    scratchpadDoc = makeNewDoc(900, 480, prefs.defaultTpl || 'grid');
    return scratchpadDoc;
  }

  async function saveScratchpadDraft(doc) {
    if (!doc) return;
    scratchpadDoc = doc;
    try {
      if (typeof window.idbSetStateKey === 'function') {
        await window.idbSetStateKey(SCRATCHPAD_IDB_KEY, doc);
      }
    } catch (_) {}
    try {
      const s = JSON.stringify(doc);
      if (s.length < 350000) localStorage.setItem(SCRATCHPAD_LS_KEY, s);
    } catch (_) {}
  }

  async function openScratchpadDrawer() {
    ensureInkUiMounted();
    const drawer = document.getElementById('soScratchpadDrawer');
    if (!drawer) return;
    scratchpadOpen = true;
    drawer.classList.add('open');
    document.body.classList.add('scratchpad-open');

    const blockEl = document.getElementById('soScratchpadBlock');
    const doc = await loadScratchpadDraft();
    docCache.set('so_scratchpad_main', doc);
    if (blockEl) {
      blockEl.setAttribute('data-ink-id', 'so_scratchpad_main');
      buildBlockChrome(blockEl, doc);
      renderSvgIntoBlock(blockEl, doc);
    }
    activeInkId = 'so_scratchpad_main';
    showInkToolbarAndCapsule(true);
    refreshToolbarControls();
  }

  function closeScratchpadDrawer() {
    const drawer = document.getElementById('soScratchpadDrawer');
    if (drawer) drawer.classList.remove('open');
    scratchpadOpen = false;
    document.body.classList.remove('scratchpad-open');
    if (scratchpadDoc) saveScratchpadDraft(scratchpadDoc);
    if (!document.body.classList.contains('ink-mode')) {
      showInkToolbarAndCapsule(false);
    }
  }

  function toggleScratchpadDrawer(event) {
    if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
    if (scratchpadOpen) closeScratchpadDrawer();
    else openScratchpadDrawer();
  }

  async function appendScratchpadToActiveCard() {
    const doc = await loadScratchpadDraft();
    if (!doc || !doc.items.length) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Karalama tahtası boş — önce bir şeyler çizin.', null, null, 2200);
      }
      return;
    }
    const note = typeof window.getActiveNote === 'function' ? window.getActiveNote() : null;
    if (!note || !Array.isArray(note.blocks) || !note.blocks.length) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Aktif notta hedef kart bulunamadı.', null, null, 2400);
      }
      return;
    }

    // Son odaklanılan veya ekranda görünür kartı hedefle
    let targetBlockId = typeof window.getActiveFocusBlockId === 'function' ? window.getActiveFocusBlockId() : null;
    if (!targetBlockId || !note.blocks.some(b => b.id === targetBlockId)) {
      const rows = [...document.querySelectorAll('#editorContainer .block-row:not(.filtered-out)')];
      const vis = rows.find(r => {
        const rect = r.getBoundingClientRect();
        return rect.bottom > 100 && rect.top < window.innerHeight * 0.7;
      }) || rows[rows.length - 1];
      targetBlockId = vis ? vis.id.replace(/^row_/, '') : note.blocks[note.blocks.length - 1].id;
    }

    let hash = '';
    if (typeof window.soAssets?.storeJsonAsset === 'function') {
      hash = await window.soAssets.storeJsonAsset(JSON.stringify(doc)).catch(() => '');
    }

    closeScratchpadDrawer();
    insertInkBlockInCard(targetBlockId, { docOverride: doc, hash });
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast('📌 Karalama tahtası aktif karta eklendi!', null, null, 2600);
    }
  }

  function clearScratchpadDrawer() {
    const blockEl = document.getElementById('soScratchpadBlock');
    if (!blockEl) return;
    const doc = getDocForElement(blockEl);
    if (!doc.items.length) return;
    pushHistory('so_scratchpad_main', { type: 'snapshot', before: doc.items.slice(), after: [] });
    doc.items = [];
    renderSvgIntoBlock(blockEl, doc);
    saveScratchpadDraft(doc);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast('🧹 Karalama tahtası temizlendi.', null, null, 1800);
    }
  }

  /* ========================================================================
     11. TEK ŞERİT KALEM ARAÇ ÇUBUĞU, AYAR POPOVER'I & SÜRÜKLENEBİLİR KAPSÜL
     ======================================================================== */
  function setInkTool(toolId) {
    if (!PEN_TOOLS.some(t => t.id === toolId)) return;
    if (toolId !== 'eraser') prefs.lastPenTool = toolId;
    prefs.tool = toolId;
    savePrefs();
    refreshToolbarControls();
  }

  function togglePenEraserQuick() {
    if (prefs.tool === 'eraser') {
      setInkTool(prefs.lastPenTool || 'ballpoint');
    } else {
      prefs.lastPenTool = prefs.tool;
      setInkTool('eraser');
    }
  }

  function setInkColor(hex) {
    if (prefs.tool === 'highlighter') prefs.hlColor = hex;
    else prefs.color = hex;
    if (prefs.tool === 'eraser') prefs.tool = prefs.lastPenTool || 'ballpoint';
    savePrefs();
    refreshToolbarControls();
  }

  function setInkWidth(val) {
    prefs.width = Number(val) || 2.8;
    savePrefs();
    refreshToolbarControls();
  }

  function setEraserMode(mode) {
    prefs.eraserMode = mode === 'area' ? 'area' : 'stroke';
    savePrefs();
    refreshToolbarControls();
  }

  function setInkInputMode(mode) {
    prefs.inputMode = mode === 'touch-draw' ? 'touch-draw' : 'pen-only';
    savePrefs();
    applyInputModeBodyClass();
    refreshToolbarControls();
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(
        prefs.inputMode === 'pen-only'
          ? '🖊️ Sadece Kalem (Avuç İçi Reddi aktif — parmaklar sayfayı kaydırır)'
          : '👆 Dokunarak da Çiz açık (1 parmak çizer, 2 parmak sayfayı kaydırır)',
        null, null, 2800
      );
    }
  }

  function applyInputModeBodyClass() {
    document.body.classList.toggle('ink-touch-draw', prefs.inputMode === 'touch-draw');
  }

  function setDefaultTemplateFromToolbar(tplId) {
    if (!TEMPLATES.some(t => t.id === tplId)) return;
    prefs.defaultTpl = tplId;
    savePrefs();
    const targetId = scratchpadOpen ? 'so_scratchpad_main' : activeInkId;
    const blockEl = targetId ? findBlockByInkId(targetId) : null;
    if (blockEl && !isOverlayEl(blockEl)) {
      const doc = getDocForElement(blockEl);
      doc.tpl = tplId;
      renderSvgIntoBlock(blockEl, doc);
      schedulePersistBlock(blockEl);
    }
    refreshToolbarControls();
  }

  function closeInkPopovers() {
    document.getElementById('soInkMathMenu')?.classList.remove('open');
    document.getElementById('soInkSettingsMenu')?.classList.remove('open');
  }

  function ensureInkUiMounted() {
    if (uiBootstrapped) return;
    uiBootstrapped = true;
    applyInputModeBodyClass();

    // 1. Üst Tek Şerit Kalem Araç Çubuğu
    const bar = document.getElementById('soInkToolbar');
    if (bar) {
      bar.innerHTML = `
        <div class="so-ink-bar-inner">
          <div class="so-ink-seg-group" id="soInkToolGroup">
            ${PEN_TOOLS.map(t => `<button type="button" class="so-ink-tb-btn" data-ink-tool="${t.id}" title="${t.label}"><span>${t.icon}</span><span class="so-ink-tb-lbl">${t.label}</span></button>`).join('')}
          </div>

          <div class="so-ink-seg-group" id="soInkEraserSubGroup" style="display:none;">
            <button type="button" class="so-ink-tb-btn" data-eraser-mode="stroke" title="Dokunulan çizgiyi tek hamlede siler">Vuruş</button>
            <button type="button" class="so-ink-tb-btn" data-eraser-mode="area" title="Geçilen alanı parçalayarak siler">Alan</button>
          </div>

          <span class="so-ink-sep"></span>

          <div class="so-ink-color-group" id="soInkColorGroup"></div>
          <label class="so-ink-color-picker-wrap" title="Özel Renk Seç">
            <input type="color" id="soInkCustomColor" value="${prefs.color}" aria-label="Özel renk"/>
            <span>🎨</span>
          </label>

          <span class="so-ink-sep"></span>

          <div class="so-ink-width-group" id="soInkWidthGroup">
            ${QUICK_WIDTHS.map(w => `<button type="button" class="so-ink-w-btn" data-ink-w="${w.val}" title="${w.label} (${w.val}px)"><span style="width:${w.dot}px;height:${w.dot}px;"></span></button>`).join('')}
          </div>

          <span class="so-ink-sep"></span>

          <select id="soInkTplSelect" class="so-ink-tpl-select" title="Kağıt Şablonu">
            ${TEMPLATES.map(t => `<option value="${t.id}">${t.label}</option>`).join('')}
          </select>

          <div class="so-ink-pop-anchor">
            <button type="button" class="so-ink-tb-btn" id="soInkMathBtn" title="Tek dokunuşlu parametrik matematik yapıları">∑ <span class="so-ink-tb-lbl">Yapı</span></button>
            <div class="so-ink-popover" id="soInkMathMenu"></div>
          </div>

          <button type="button" class="so-ink-tb-btn" id="soInkUndoBtn" title="Geri Al (Şekil düzeltmede 2 kademeli)">↩️</button>
          <button type="button" class="so-ink-tb-btn" id="soInkRedoBtn" title="Yinele">↪️</button>

          <button type="button" class="so-ink-tb-btn" id="soInkScratchpadBtn" title="Geçici Karalama Tahtasını Aç/Kapat">📝 <span class="so-ink-tb-lbl">Karalama</span></button>

          <div class="so-ink-pop-anchor">
            <button type="button" class="so-ink-tb-btn" id="soInkSettingsBtn" title="Avuç İçi Reddi ve Hold-to-Snap Ayarları">⚙️</button>
            <div class="so-ink-popover so-ink-settings-pop" id="soInkSettingsMenu"></div>
          </div>
        </div>
      `;

      bar.querySelectorAll('[data-ink-tool]').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); setInkTool(btn.dataset.inkTool); });
      });
      bar.querySelectorAll('[data-eraser-mode]').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); setEraserMode(btn.dataset.eraserMode); });
      });
      bar.querySelectorAll('[data-ink-w]').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); setInkWidth(Number(btn.dataset.inkW)); });
      });
      bar.querySelector('#soInkCustomColor')?.addEventListener('input', (e) => setInkColor(e.target.value));
      bar.querySelector('#soInkTplSelect')?.addEventListener('change', (e) => setDefaultTemplateFromToolbar(e.target.value));
      bar.querySelector('#soInkUndoBtn')?.addEventListener('click', (e) => { e.stopPropagation(); undoInk(); });
      bar.querySelector('#soInkRedoBtn')?.addEventListener('click', (e) => { e.stopPropagation(); redoInk(); });
      bar.querySelector('#soInkScratchpadBtn')?.addEventListener('click', (e) => { e.stopPropagation(); toggleScratchpadDrawer(e); });

      bar.querySelector('#soInkMathBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const menu = document.getElementById('soInkMathMenu');
        const wasOpen = menu?.classList.contains('open');
        closeInkPopovers();
        if (menu && !wasOpen) {
          renderMathPopover(menu);
          menu.classList.add('open');
        }
      });

      bar.querySelector('#soInkSettingsBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const menu = document.getElementById('soInkSettingsMenu');
        const wasOpen = menu?.classList.contains('open');
        closeInkPopovers();
        if (menu && !wasOpen) {
          renderInkSettingsPopover(menu);
          menu.classList.add('open');
        }
      });
    }

    // 2. Tuşsuz 3. Parti Stylus İçin Sürüklenebilir Kenar Kapsülü
    const cap = document.getElementById('soInkCapsule');
    if (cap) {
      cap.innerHTML = `
        <div class="so-cap-drag" title="Parmağınızla sol/sağ kenara sürükleyin">⋮⋮</div>
        <button type="button" class="so-cap-btn" id="soCapToggleBtn" title="Kalem ↔ Silgi hızlı geçiş">🖊️</button>
        <button type="button" class="so-cap-btn" id="soCapUndoBtn" title="Geri Al">↩️</button>
        <button type="button" class="so-cap-btn" id="soCapRedoBtn" title="Yinele">↪️</button>
      `;
      cap.querySelector('#soCapToggleBtn')?.addEventListener('click', (e) => { e.stopPropagation(); togglePenEraserQuick(); });
      cap.querySelector('#soCapUndoBtn')?.addEventListener('click', (e) => { e.stopPropagation(); undoInk(); });
      cap.querySelector('#soCapRedoBtn')?.addEventListener('click', (e) => { e.stopPropagation(); redoInk(); });
      bindCapsuleDrag(cap);
      positionCapsule(cap);
    }

    // 3. Karalama Tahtası Çekmecesi butonlarını bağla
    document.getElementById('soSpAddToCardBtn')?.addEventListener('click', () => appendScratchpadToActiveCard());
    document.getElementById('soSpClearBtn')?.addEventListener('click', () => clearScratchpadDrawer());
    document.getElementById('soSpCloseBtn')?.addEventListener('click', () => closeScratchpadDrawer());

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.so-ink-pop-anchor')) closeInkPopovers();
    });

    refreshToolbarControls();
  }

  function renderMathPopover(menu) {
    const list = window.soShapeSnap?.MATH_STAMP_LIST || [];
    menu.innerHTML = `
      <div class="so-pop-title">∑ Tek-Dokunuş Yapılar</div>
      <div class="so-math-grid">
        ${list.map(m => `<button type="button" class="so-math-stamp-btn" data-sym="${m.sym}"><strong>${m.short}</strong><span>${m.label.replace(m.short, '').trim()}</span></button>`).join('')}
      </div>
    `;
    menu.querySelectorAll('[data-sym]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        insertMathStampIntoActive(btn.dataset.sym);
      });
    });
  }

  function renderInkSettingsPopover(menu) {
    const cats = prefs.snapCategories || {};
    const catDefs = [
      { key: 'line', lbl: 'Düz Çizgi' },
      { key: 'arrow', lbl: 'Ok' },
      { key: 'rect', lbl: 'Dikdörtgen / Kare' },
      { key: 'triangle', lbl: 'Üçgen' },
      { key: 'ellipse', lbl: 'Daire / Elips' },
      { key: 'axes', lbl: 'X–Y Ekseni' },
      { key: 'mathExperimental', lbl: 'Kök Sembolü (Deneysel)' }
    ];
    menu.innerHTML = `
      <div class="so-pop-title">🖊️ Giriş &amp; Avuç İçi Reddi</div>
      <div class="so-ink-mode-switch">
        <button type="button" class="so-ink-mode-opt ${prefs.inputMode === 'pen-only' ? 'active' : ''}" data-imode="pen-only">🖊️ Sadece Kalem</button>
        <button type="button" class="so-ink-mode-opt ${prefs.inputMode === 'touch-draw' ? 'active' : ''}" data-imode="touch-draw">👆 Dokunarak da Çiz</button>
      </div>
      <div class="so-pop-hint">${prefs.inputMode === 'pen-only' ? 'Kalem çizer, tek/iki parmak sayfayı kaydırır (Scribble kapalı).' : 'Pasif stylus/parmakla 1 parmak çizer, 2 parmak sayfayı kaydırır.'}</div>

      <div class="so-pop-sep"></div>
      <label class="so-pop-check-row strong">
        <input type="checkbox" id="soSnapMasterChk" ${prefs.holdSnap ? 'checked' : ''}/>
        <span>✨ Hold-to-Snap (~400ms beklet)</span>
      </label>
      <div class="so-pop-hint">Normal el yazısı ve matris rakamları ASLA değiştirilmez; yalnız vuruş sonunda ~400ms sabit tutulursa düzeltir.</div>
      <div class="so-snap-cat-list ${prefs.holdSnap ? '' : 'disabled'}">
        ${catDefs.map(c => `
          <label class="so-pop-check-row">
            <input type="checkbox" data-snap-cat="${c.key}" ${cats[c.key] ? 'checked' : ''} ${prefs.holdSnap ? '' : 'disabled'}/>
            <span>${c.lbl}</span>
          </label>
        `).join('')}
      </div>

      <div class="so-pop-sep"></div>
      <div class="so-pop-title">Kenar Hızlı Kapsülü</div>
      <div class="so-ink-mode-switch">
        <button type="button" class="so-ink-mode-opt ${!prefs.capsuleHidden && prefs.handSide === 'left' ? 'active' : ''}" data-cap-pos="left">◧ Sol</button>
        <button type="button" class="so-ink-mode-opt ${!prefs.capsuleHidden && prefs.handSide === 'right' ? 'active' : ''}" data-cap-pos="right">◨ Sağ</button>
        <button type="button" class="so-ink-mode-opt ${prefs.capsuleHidden ? 'active' : ''}" data-cap-pos="hide">Gizle</button>
      </div>
    `;

    menu.querySelectorAll('[data-imode]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setInkInputMode(btn.dataset.imode);
        renderInkSettingsPopover(menu);
      });
    });

    menu.querySelector('#soSnapMasterChk')?.addEventListener('change', (e) => {
      prefs.holdSnap = Boolean(e.target.checked);
      savePrefs();
      renderInkSettingsPopover(menu);
    });

    menu.querySelectorAll('[data-snap-cat]').forEach(chk => {
      chk.addEventListener('change', (e) => {
        prefs.snapCategories[chk.dataset.snapCat] = Boolean(e.target.checked);
        savePrefs();
      });
    });

    menu.querySelectorAll('[data-cap-pos]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const v = btn.dataset.capPos;
        if (v === 'hide') {
          prefs.capsuleHidden = true;
        } else {
          prefs.capsuleHidden = false;
          prefs.handSide = v;
        }
        savePrefs();
        positionCapsule(document.getElementById('soInkCapsule'));
        showInkToolbarAndCapsule(document.body.classList.contains('ink-mode') || scratchpadOpen);
        renderInkSettingsPopover(menu);
      });
    });
  }

  function bindCapsuleDrag(cap) {
    const handle = cap.querySelector('.so-cap-drag');
    if (!handle) return;
    let dragging = false;
    let startY = 0;
    let origTop = 220;

    handle.addEventListener('pointerdown', (e) => {
      dragging = true;
      startY = e.clientY;
      origTop = cap.getBoundingClientRect().top;
      try { handle.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
      e.stopPropagation();
    });
    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const nextY = Math.max(108, Math.min(window.innerHeight - 200, origTop + (e.clientY - startY)));
      prefs.capsuleY = Math.round(nextY);
      prefs.handSide = (e.clientX < window.innerWidth / 2) ? 'left' : 'right';
      positionCapsule(cap);
    });
    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
      savePrefs();
    };
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
  }

  function positionCapsule(cap) {
    if (!cap) return;
    const maxY = Math.max(112, window.innerHeight - 210);
    const y = Math.max(108, Math.min(maxY, Number(prefs.capsuleY || 220)));
    cap.style.top = y + 'px';
    cap.classList.toggle('side-left', prefs.handSide === 'left');
    cap.classList.toggle('side-right', prefs.handSide !== 'left');
  }

  function refreshToolbarControls() {
    const bar = document.getElementById('soInkToolbar');
    if (bar) {
      bar.querySelectorAll('[data-ink-tool]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.inkTool === prefs.tool);
      });
      const eSub = document.getElementById('soInkEraserSubGroup');
      if (eSub) {
        eSub.style.display = prefs.tool === 'eraser' ? 'inline-flex' : 'none';
        eSub.querySelectorAll('[data-eraser-mode]').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.eraserMode === prefs.eraserMode);
        });
      }
      const colorGroup = document.getElementById('soInkColorGroup');
      if (colorGroup) {
        const palette = prefs.tool === 'highlighter' ? HL_COLORS : QUICK_COLORS;
        const curColor = getActiveColor().toLowerCase();
        colorGroup.innerHTML = palette.map(c =>
          `<button type="button" class="so-ink-swatch ${curColor === c.hex.toLowerCase() ? 'active' : ''}" data-c="${c.hex}" style="background:${c.hex};" title="${c.name}" aria-label="${c.name}"></button>`
        ).join('');
        colorGroup.querySelectorAll('[data-c]').forEach(btn => {
          btn.addEventListener('click', (e) => { e.stopPropagation(); setInkColor(btn.dataset.c); });
        });
      }
      const customInp = document.getElementById('soInkCustomColor');
      if (customInp) customInp.value = getActiveColor();
      bar.querySelectorAll('[data-ink-w]').forEach(btn => {
        btn.classList.toggle('active', Math.abs(Number(btn.dataset.inkW) - prefs.width) < 0.2);
      });
      const tplSel = document.getElementById('soInkTplSelect');
      if (tplSel) tplSel.value = prefs.defaultTpl || 'grid';
    }

    const targetId = scratchpadOpen ? 'so_scratchpad_main' : activeInkId;
    const h = targetId ? historyMap.get(targetId) : null;
    const canUndo = Boolean(h && h.undo.length > 0);
    const canRedo = Boolean(h && h.redo.length > 0);

    const setDisabled = (id, disabled) => {
      const el = document.getElementById(id);
      if (el) el.disabled = disabled;
    };
    setDisabled('soInkUndoBtn', !canUndo);
    setDisabled('soInkRedoBtn', !canRedo);
    setDisabled('soCapUndoBtn', !canUndo);
    setDisabled('soCapRedoBtn', !canRedo);

    const capBtn = document.getElementById('soCapToggleBtn');
    if (capBtn) {
      const isEr = prefs.tool === 'eraser';
      capBtn.textContent = isEr ? '🧹' : '🖊️';
      capBtn.classList.toggle('eraser-active', isEr);
      capBtn.title = isEr ? 'Silgi aktif — Kaleme geçmek için dokun' : 'Kalem aktif — Silgiye geçmek için dokun';
    }
  }

  function showInkToolbarAndCapsule(show) {
    ensureInkUiMounted();
    const bar = document.getElementById('soInkToolbar');
    const cap = document.getElementById('soInkCapsule');
    if (bar) bar.classList.toggle('open', Boolean(show));
    if (cap) {
      cap.classList.toggle('open', Boolean(show) && !prefs.capsuleHidden);
      if (show) positionCapsule(cap);
    }
    if (!show) closeInkPopovers();
  }

  function onEnterInkMode() {
    ensureInkUiMounted();
    showInkToolbarAndCapsule(true);
    hydrateAllInEditor();
  }

  function onLeaveInkMode() {
    abortActiveStroke();
    document.querySelectorAll('.inline-photo-card.ink-annotating').forEach(c => c.classList.remove('ink-annotating'));
    if (!scratchpadOpen) {
      showInkToolbarAndCapsule(false);
    }
  }

  // Global kısa yollar (Ctrl+Z / Ctrl+Y kalem modundayken aktif çizimde çalışsın)
  document.addEventListener('keydown', (e) => {
    if (!document.body.classList.contains('ink-mode') && !scratchpadOpen) return;
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      if (undoInk()) e.preventDefault();
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
      if (redoInk()) e.preventDefault();
    }
  });

  window.soInk = {
    INK_MIME,
    renderDocToSvgString,
    hydrateElement,
    hydrateHash,
    hydrateAllInEditor,
    patchInkHashesInDom,
    exportInkBlockAsPngBlob,
    insertInkBlockInCard,
    insertInkBlockInPremise,
    insertInkCardAfter,
    openInkOnPhoto,
    openScratchpadDrawer,
    closeScratchpadDrawer,
    toggleScratchpadDrawer,
    appendScratchpadToActiveCard,
    clearScratchpadDrawer,
    undoInk,
    redoInk,
    onEnterInkMode,
    onLeaveInkMode,
    getPrefs: () => ({ ...prefs })
  };

  // HTML inline onclick handler uyumluluğu için global köprüler
  window.insertInkBlockInCard = (blockId) => window.soInk.insertInkBlockInCard(blockId);
  window.insertInkBlockInPremise = (blockId, prId) => window.soInk.insertInkBlockInPremise(blockId, prId);
  window.insertInkCardAfter = (idx) => window.soInk.insertInkCardAfter(idx);
  window.openInkOnPhoto = (photoId) => window.soInk.openInkOnPhoto(photoId);
  window.toggleScratchpadDrawer = (ev) => window.soInk.toggleScratchpadDrawer(ev);
})();
