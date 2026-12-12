/* ==========================================================================
   SOHBET OKULU — FAZ 2B.3 (v4.15.3): POPOVER KIRPILMA ONARIMI,
   8 NOKTALI PARMAK/KALEM BOYUTLANDIRMA, ŞEKLİ TAMAMLA, 3B GEOMETRİK CİSİMLER,
   KARALAMA→YENİ NOT & ÇİFT YÖNLÜ GENİŞLEME KİLİDİ
   Singleton Canvas (DPR<=2, max 2048px, 3 sn uyutma) -> Hafif SVG + IDB v2 Assets
   ========================================================================== */
(function () {
  'use strict';

  const INK_PREFS_KEY = 'sohbet_okulu_ink_prefs';
  const CUSTOM_SLOTS_KEY = 'sohbet_okulu_ink_custom_slots_v1';
  const SCRATCHPAD_IDB_KEY = 'scratchpad_draft';
  const SCRATCHPAD_LS_KEY = 'sohbet_okulu_scratchpad_draft_v1';
  const INK_MIME = 'application/vnd.sohbetokulu.ink+json';

  /* ---- 7 Akılda Kalıcı Eğitim Rengi (Gece Modu Okunabilir Ton Eşleşmeli) ---- */
  const QUICK_COLORS = [
    { hex: '#1e293b', dark: '#e2e8f0', name: 'Kömür Mürekkep' },
    { hex: '#1d4ed8', dark: '#60a5fa', name: 'Derin Lacivert' },
    { hex: '#0d9488', dark: '#2dd4bf', name: 'Turkuaz / Okyanus' },
    { hex: '#92400e', dark: '#f59e0b', name: 'Sıcak Kahverengi' },
    { hex: '#e11d48', dark: '#fb7185', name: 'Mercan Kırmızısı' },
    { hex: '#15803d', dark: '#4ade80', name: 'Adaçayı Yeşili' },
    { hex: '#7c3aed', dark: '#c084fc', name: 'Yumuşak Lavanta' }
  ];

  const LEGACY_DARK_MAP = {
    '#1e293b': '#e2e8f0',
    '#0f172a': '#f1f5f9',
    '#000000': '#f8fafc',
    '#1d4ed8': '#60a5fa',
    '#2563eb': '#60a5fa',
    '#0d9488': '#2dd4bf',
    '#92400e': '#f59e0b',
    '#e11d48': '#fb7185',
    '#dc2626': '#fb7185',
    '#15803d': '#4ade80',
    '#7c3aed': '#c084fc',
    '#9333ea': '#c084fc'
  };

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

  const ERASER_SIZES = [
    { id: 'sm', label: 'Küçük Silgi', r: 10, dot: 8 },
    { id: 'md', label: 'Orta Silgi', r: 18, dot: 12 },
    { id: 'lg', label: 'Büyük Silgi', r: 30, dot: 16 }
  ];

  const TEMPLATES = [
    { id: 'plain', label: 'Düz' },
    { id: 'lined', label: 'Çizgili' },
    { id: 'grid', label: 'Kareli' },
    { id: 'dot', label: 'Noktalı' },
    { id: 'coord', label: 'Koordinat' }
  ];

  const EXPAND_MODES = [
    { id: 'down', label: '↕️ Sadece Aşağı' },
    { id: 'right', label: '↔️ Sadece Yana' },
    { id: 'both', label: '✥ İki Yön' },
    { id: 'locked', label: '🔒 Kilitli' }
  ];

  const SEMANTIC_ROLES = [
    { id: 'h', label: 'Başlık', short: 'Başlık', defColor: '#1d4ed8' },
    { id: 't', label: 'Genel Yazı', short: 'Genel', defColor: '#1e293b' },
    { id: 'm', label: 'İşlem / Formül', short: 'İşlem', defColor: '#7c3aed' },
    { id: 's', label: 'Şekil / Çizim', short: 'Şekil', defColor: '#0d9488' },
    { id: 'g', label: 'Grafik / Tablo', short: 'Grafik', defColor: '#0284c7' },
    { id: 'a', label: 'Önemli / Vurgu', short: 'Önemli', defColor: '#e11d48' }
  ];

  const THEME_PRESETS = [
    {
      id: 'classic',
      name: 'Klasik Akademi',
      colors: { h: '#1d4ed8', t: '#1e293b', m: '#7c3aed', s: '#0d9488', g: '#0284c7', a: '#e11d48' }
    },
    {
      id: 'teal_earth',
      name: 'Turkuaz & Toprak',
      colors: { h: '#0d9488', t: '#1e293b', m: '#92400e', s: '#15803d', g: '#0369a1', a: '#d97706' }
    },
    {
      id: 'pastel',
      name: 'Pastel Odak',
      colors: { h: '#4f46e5', t: '#334155', m: '#0f766e', s: '#9333ea', g: '#0891b2', a: '#e11d48' }
    },
    {
      id: 'neon',
      name: 'Gece Neon',
      colors: { h: '#38bdf8', t: '#e2e8f0', m: '#facc15', s: '#34d399', g: '#22d3ee', a: '#fb7185' }
    },
    {
      id: 'contrast',
      name: 'Yüksek Kontrast',
      colors: { h: '#b91c1c', t: '#0f172a', m: '#1d4ed8', s: '#047857', g: '#0369a1', a: '#c2410c' }
    }
  ];

  /* ---- Net, Ayırt Edilebilir Inline SVG Araç İkonları ---- */
  const SVG_ICONS = {
    // İnce uçlu tükenmez kalem
    ballpoint: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18.5 3.5a2.1 2.1 0 0 1 3 3L9 19l-5 1.5L5.5 15.5 18.5 3.5z"/><path d="M15.5 6.5l3 3"/><circle cx="4.5" cy="19.5" r="0.8" fill="currentColor" stroke="none"/></svg>`,
    // Yarıklı kaligrafi dolma kalem ucu
    fountain: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20l7.5-7.5-4-4L8 16l-2.5 5.5L12 20z"/><path d="M15.5 8.5l2.5-2.5 3 3-2.5 2.5"/><path d="M5.5 21.5l5-5"/><circle cx="11.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/></svg>`,
    // Altıgen gövdeli kurşun kalem (silgi şeritli)
    pencil: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1.5-5L16.5 4a2.1 2.1 0 0 1 3 3L8.5 18.5 4 20z"/><path d="M14 6.5l3.5 3.5"/><path d="M6 15l3 3"/><path d="M9.5 14.5l6.5-6.5" stroke-width="1.2" opacity="0.6"/></svg>`,
    // Kalın keçeli uçlu kalem
    marker: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4.5l5 5-9.5 9.5-5.5 1.5 1.5-5.5 8.5-10.5z"/><path d="M12.5 6.5l5 5"/><path d="M5.5 15.5l3 3"/><path d="M3.5 20.5h4.5" stroke-width="2.4"/></svg>`,
    // Eğik kesik uçlu gerçek Fosforlu Kalem (kutu ikonu yok!)
    highlighter: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 3.5l5 5-8.8 8.8-5-5 8.8-8.8z"/><path d="M6.7 12.3l-2.2 4.2 3 3 4.2-2.2"/><path d="M3.2 20.8h10.5" stroke="#eab308" stroke-width="3.2" stroke-linecap="round" opacity="0.85"/><path d="M13 6l5 5"/></svg>`,
    // İki parçalı eğimli silgi bloğu
    eraser: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 19.5h13"/><path d="M4.2 14.3l8.6-8.6a2.4 2.4 0 0 1 3.4 0l4.1 4.1a2.4 2.4 0 0 1 0 3.4l-5.6 5.6a2 2 0 0 1-1.4.6H8.1a2 2 0 0 1-1.4-.6l-2.5-2.5a1.5 1.5 0 0 1 0-2z"/><path d="M9.6 8.9l6.5 6.5"/></svg>`,
    // Kesik çizgili Kement / Seçim aracı
    select: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="11" cy="10.5" rx="7.5" ry="5.5" stroke-dasharray="3.2 2.4"/><path d="M14.5 14l4.5 6.5-2.8-0.8-1.5 2.3-0.2-8z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/></svg>`,
    // Dikdörtgen alan seçimi
    rectSel: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="14" rx="2" stroke-dasharray="3.5 2.5"/></svg>`,
    // ∑ Matematik Yapısı
    math: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 5H7l6 7-6 7h11"/></svg>`,
    // Karalama Tahtası (defter + kalem)
    scratchpad: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="14" height="16" rx="2"/><path d="M8 8.5h6M8 12h4.5"/><path d="M15.5 16.5l4.8-4.8a1.4 1.4 0 0 1 2 2l-4.8 4.8-2.6.6.6-2.6z"/></svg>`,
    // Tema / Palet Güncelle
    theme: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18h1.5a2.2 2.2 0 0 0 1.6-3.7 1.8 1.8 0 0 1 1.3-3h1.6a4 4 0 0 0 4-4A8.5 8.5 0 0 0 12 3z"/><circle cx="8" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="11.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="7.5" cy="14" r="1.2" fill="currentColor" stroke="none"/></svg>`,
    // Geri Al / Yinele
    undo: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>`,
    redo: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14l5-5-5-5"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/></svg>`,
    // Ayarlar
    settings: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>`,
    // Temizle (Tuval üst çubuğu)
    clear: `<svg class="so-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18"/><path d="M5 17l5-5 7-7 2 2-7 7-5 5H5v-2z"/><path d="M12 10l2 2"/></svg>`,
    // Çöp Kutusu (Tuvali Sil)
    trash: `<svg class="so-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`,
    // Çoğalt / Kesik Çizgi / Kilit
    duplicate: `<svg class="so-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    dashed: `<svg class="so-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M3 12h4M10 12h4M17 12h4"/></svg>`,
    lock: `<svg class="so-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
    unlock: `<svg class="so-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/></svg>`,
    sparkle: `<svg class="so-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/></svg>`,
    cube3d: `<svg class="so-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>`,
    tape: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 7v10M17 7v10M10 10l4 4M14 10l-4 4" stroke-width="1.5"/></svg>`,
    zoombox: `<svg class="so-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7 14h10M7 10h6"/></svg>`
  };

  const PEN_TOOLS = [
    { id: 'ballpoint', label: 'Tükenmez' },
    { id: 'fountain', label: 'Dolma' },
    { id: 'pencil', label: 'Kurşun' },
    { id: 'marker', label: 'Keçeli' },
    { id: 'highlighter', label: 'Fosforlu' },
    { id: 'tape', label: 'Bant' },
    { id: 'eraser', label: 'Silgi' },
    { id: 'select', label: 'Seçim' }
  ];

  const DEFAULT_PREFS = {
    tool: 'ballpoint',
    lastPenTool: 'ballpoint',
    eraserMode: 'area', // 'area' (Parça Silgi) | 'stroke' (Tüm Vuruşu Sil)
    eraserSize: 'md',   // 'sm' | 'md' | 'lg'
    selectMode: 'lasso', // 'lasso' | 'rect'
    selectFilter: 'all', // 'all' | 'handwriting' | 'shapes'
    keepAspect: true,
    activeRole: 't',    // 'h' | 't' | 'm' | 's' | 'g' | 'a'
    color: '#1e293b',
    hlColor: '#fde047',
    width: 2.8,
    defaultTpl: 'grid',
    expandMode: 'down', // 'down' | 'right' | 'both' | 'locked'
    autoExpand: true,   // true = kenara çizince otomatik uzar, false = yalnız manuel butonlarla uzar
    solid3dStyle: 'dashed', // 'dashed' | 'wire' | 'shaded'
    stampTab: 'math', // 'math' | 'solid3d' | 'widget'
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
  let customSlots = loadCustomSlots();

  // Semantik tema paneli geçici çalışma durumu
  let themeDraft = {
    preset: 'classic',
    applyAllInNote: false,
    roles: {
      h: { enabled: true, color: '#1d4ed8' },
      t: { enabled: true, color: '#1e293b' },
      m: { enabled: true, color: '#7c3aed' },
      s: { enabled: true, color: '#0d9488' },
      g: { enabled: true, color: '#0284c7' },
      a: { enabled: true, color: '#e11d48' }
    }
  };

  // Bellek içi çizim belgeleri & 100 adımlı yerel undo/redo geçmişi
  const docCache = new Map();       // inkId -> doc
  const historyMap = new Map();     // inkId -> { undo: [], redo: [] }
  const saveTimers = new Map();     // inkId -> timeoutId
  const warnedSizeIds = new Set();

  let activeInkId = null;           // Son etkileşim kurulan çizim bloğu
  let activeStroke = null;          // O an devam eden vuruş / yerleştirme / kement / bant
  let pendingMathStamp = null;      // { kind: 'math'|'solid3d'|'widget', sym, style, rawMode } etkileşimli yerleştirme modu
  let pendingGraphPointTarget = null; // { inkId, blockEl, itemId } 2D grafik üstüne tek dokunuşla nokta ekleme modu
  let selectionState = null;        // { inkId, blockEl, itemIds: Set<string>, colorMenuOpen: boolean }
  let lastStageTapInfo = { time: 0, x: 0, y: 0, inkId: null };
  let activeSlotEditIdx = -1;       // Kişisel renk slotu düzenleme menüsü için indeks
  let activePopoverState = null;    // { el, anchorEl, align, prefer } açık portal popover konum önbelleği
  let floatingUiEventsBound = false;
  let floatingRepositionRaf = 0;
  let singletonCanvas = null;
  let singletonCtx = null;
  let singletonOffsetPxX = 0;
  let sleepCanvasTimer = null;
  let inkIdleFlagTimer = null;
  let scratchpadOpen = false;
  let scratchpadDoc = null;
  let scratchpadSaveTimer = null;
  let uiBootstrapped = false;
  let themeObserverBound = false;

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

  function loadCustomSlots() {
    try {
      const raw = localStorage.getItem(CUSTOM_SLOTS_KEY);
      if (!raw) return [null, null, null, null, null];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [null, null, null, null, null];
      const out = [];
      for (let i = 0; i < 5; i++) {
        const v = parsed[i];
        out.push(typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : null);
      }
      return out;
    } catch (_) {
      return [null, null, null, null, null];
    }
  }

  function saveCustomSlots() {
    try {
      localStorage.setItem(CUSTOM_SLOTS_KEY, JSON.stringify(customSlots));
    } catch (_) {}
  }

  function cloneItems(items) {
    return JSON.parse(JSON.stringify(items || []));
  }

  function isDarkThemeActive() {
    return document.documentElement.getAttribute('data-theme') === 'midnight';
  }

  function hexToRgb(hex) {
    if (typeof hex !== 'string') return null;
    const m = hex.trim().match(/^#([0-9a-fA-F]{6})$/);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbToHex(r, g, b) {
    const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }

  function liftDarkColorForNight(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) return hex;
    const r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum >= 0.34) return hex;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    const nl = Math.min(0.84, Math.max(0.68, 1 - l * 0.65));
    const ns = Math.min(0.88, s < 0.12 ? s : Math.max(0.55, s));
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = nl < 0.5 ? nl * (1 + ns) : nl + ns - nl * ns;
    const p = 2 * nl - q;
    return rgbToHex(hue2rgb(p, q, h + 1 / 3) * 255, hue2rgb(p, q, h) * 255, hue2rgb(p, q, h - 1 / 3) * 255);
  }

  function resolveDisplayColor(hex, { forceLight = false, isHighlighter = false } = {}) {
    const safe = hex || '#1e293b';
    if (forceLight || isHighlighter || !isDarkThemeActive()) return safe;
    const low = safe.toLowerCase();
    if (LEGACY_DARK_MAP[low]) return LEGACY_DARK_MAP[low];
    return liftDarkColorForNight(safe);
  }

  function getActiveColor() {
    return prefs.tool === 'highlighter' ? (prefs.hlColor || '#fde047') : (prefs.color || '#1e293b');
  }

  function getEraserDocRadius() {
    const found = ERASER_SIZES.find(s => s.id === prefs.eraserSize) || ERASER_SIZES[1];
    return found.r;
  }

  function getItemRole(item) {
    if (!item) return 't';
    if (item.k === 'tape') return null;
    if (item.r && SEMANTIC_ROLES.some(sr => sr.id === item.r)) return item.r;
    if (item.k === 'widget') return 'g';
    if (item.k === 'shape' || item.k === 'math' || item.k === 'solid3d') return 's';
    if (item.k === 'stroke' && item.t === 'highlighter') return null;
    return 't';
  }

  function matchesSelectionFilter(item, filterMode) {
    if (!item) return false;
    if (!filterMode || filterMode === 'all') return true;
    const isShapeLike = item.k === 'shape' || item.k === 'math' || item.k === 'solid3d' || item.k === 'widget' || item.r === 's' || item.r === 'g';
    if (filterMode === 'shapes') return isShapeLike;
    if (filterMode === 'handwriting') return item.k === 'stroke' && !isShapeLike;
    return true;
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function escAttr(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  function sanitizeExpandMode(mode) {
    return EXPAND_MODES.some(m => m.id === mode) ? mode : 'down';
  }

  function getBlockExpandMode(blockEl, doc) {
    if (doc && doc.expand && EXPAND_MODES.some(m => m.id === doc.expand)) return doc.expand;
    const attr = blockEl?.getAttribute?.('data-ink-expand');
    if (attr && EXPAND_MODES.some(m => m.id === attr)) return attr;
    return sanitizeExpandMode(prefs.expandMode);
  }

  function getBlockAutoExpand(blockEl, doc) {
    if (doc && typeof doc.autoExpand === 'boolean') return doc.autoExpand;
    const attr = blockEl?.getAttribute?.('data-ink-auto-expand');
    if (attr === '0') return false;
    if (attr === '1') return true;
    return prefs.autoExpand !== false;
  }

  function normalizeInkDoc(doc, fallbackW = 680, fallbackH = 400, fallbackTpl = prefs.defaultTpl || 'grid') {
    if (!doc || typeof doc !== 'object') return makeNewDoc(fallbackW, fallbackH, fallbackTpl);
    const w = Math.max(200, Math.min(12000, Math.round(Number(doc.width || doc.w || fallbackW) || 680)));
    const h = Math.max(160, Math.min(12000, Math.round(Number(doc.height || doc.h || fallbackH) || 400)));
    doc.w = w;
    doc.width = w;
    doc.h = h;
    doc.height = h;
    if (!TEMPLATES.some(t => t.id === doc.tpl)) {
      doc.tpl = TEMPLATES.some(t => t.id === fallbackTpl) ? fallbackTpl : 'grid';
    }
    if (!Array.isArray(doc.items)) doc.items = [];
    if (doc.expand && !EXPAND_MODES.some(m => m.id === doc.expand)) {
      delete doc.expand;
    }
    if (typeof doc.autoExpand !== 'boolean') {
      doc.autoExpand = prefs.autoExpand !== false;
    }
    return doc;
  }

  function makeNewDoc(w = 680, h = 400, tpl = prefs.defaultTpl || 'grid', expand = null, autoExpand = null) {
    const cleanW = Math.max(200, Math.min(12000, Math.round(Number(w) || 680)));
    const cleanH = Math.max(160, Math.min(12000, Math.round(Number(h) || 400)));
    return {
      v: 1,
      w: cleanW,
      width: cleanW,
      h: cleanH,
      height: cleanH,
      tpl: TEMPLATES.some(t => t.id === tpl) ? tpl : 'grid',
      expand: expand ? sanitizeExpandMode(expand) : sanitizeExpandMode(prefs.expandMode),
      autoExpand: typeof autoExpand === 'boolean' ? autoExpand : (prefs.autoExpand !== false),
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

  function bindSafeTap(btn, handler) {
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });
    btn.addEventListener('mousedown', (e) => {
      e.stopPropagation();
    });
    btn.addEventListener('touchstart', (e) => {
      e.stopPropagation();
    }, { passive: true });
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      handler(e);
    });
  }

  /* ========================================================================
     1. VEKTÖR DELTA KODLAYICI / ÇÖZÜCÜ & SVG OLUŞTURUCU
     ======================================================================== */
  function encodePointsToStroke(rawPoints, tool, color, baseSw, opts = {}) {
    const preserveExact = Boolean(opts.preserveExact);
    const simp = (!preserveExact && window.soShapeSnap && rawPoints.length > 4)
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

    let sw = opts.rawSw != null ? Number(opts.rawSw) : baseSw;
    let op = opts.rawOp != null ? Number(opts.rawOp) : 1;
    if (opts.rawSw == null) {
      if (tool === 'pencil') { sw = round1(baseSw * 1.05); op = 0.64; }
      else if (tool === 'marker') { sw = round1(baseSw * 2.15); op = 0.90; }
      else if (tool === 'highlighter') { sw = round1(baseSw * 5.2); op = 0.34; }
      else if (tool === 'fountain') { sw = round1(baseSw * 1.1); op = 0.98; }
    }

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

    if (opts.role) {
      item.r = opts.role;
    } else if (tool !== 'highlighter' && prefs.activeRole && prefs.activeRole !== 't') {
      item.r = prefs.activeRole;
    } else if (tool !== 'highlighter') {
      item.r = 't';
    }

    if (opts.dash) item.dash = 1;

    if (tool === 'fountain' && pts.length >= 2 && !preserveExact) {
      const wArr = [];
      let smoothW = sw * 0.95;
      for (let i = 0; i < pts.length; i++) {
        if (i > 0) {
          const dt = Math.max(4, (pts[i].t || 0) - (pts[i - 1].t || 0));
          const dd = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          const vel = dd / dt;
          const factor = Math.max(0.46, Math.min(1.48, 1.48 - vel * 0.62));
          const targetW = sw * factor;
          smoothW = smoothW * 0.68 + targetW * 0.32;
        }
        wArr.push(Math.max(4, Math.round(smoothW * 10)));
      }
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

  function renderStrokeSvg(item, { forceLight = false } = {}) {
    const pts = decodeStrokePoints(item);
    if (!pts.length) return '';
    const isHl = item.t === 'highlighter';
    const c = escAttr(resolveDisplayColor(item.c || '#1e293b', { forceLight, isHighlighter: isHl }));
    const sw = Number(item.sw || 2.4);
    const op = item.op != null ? Number(item.op) : 1;
    const idAttr = item.id ? ` data-item-id="${escAttr(item.id)}"` : '';
    const dashAttr = item.dash ? ` stroke-dasharray="${round1(Math.max(5.5, sw * 2.5))} ${round1(Math.max(4.5, sw * 1.9))}"` : '';

    if (pts.length === 1) {
      const r = round1(Math.max(0.8, sw / 2));
      return `<circle${idAttr} cx="${round1(pts[0].x)}" cy="${round1(pts[0].y)}" r="${r}" fill="${c}" opacity="${op}"/>`;
    }

    if (item.t === 'fountain' && !item.dash && Array.isArray(item.w) && item.w.length === pts.length) {
      const ribbon = buildFountainRibbonPathD(pts, item.w, sw);
      const r0 = round1(Math.max(0.5, (item.w[0] / 10) / 2));
      const rN = round1(Math.max(0.5, (item.w[item.w.length - 1] / 10) / 2));
      const last = pts[pts.length - 1];
      return `<g${idAttr} fill="${c}" opacity="${op}"><path d="${ribbon}"/><circle cx="${round1(pts[0].x)}" cy="${round1(pts[0].y)}" r="${r0}"/><circle cx="${round1(last.x)}" cy="${round1(last.y)}" r="${rN}"/></g>`;
    }

    const d = pointsToSmoothPathD(pts);
    if (item.t === 'pencil' && !item.dash) {
      const coreSw = round1(Math.max(0.9, sw * 0.58));
      return `<g${idAttr} fill="none" stroke="${c}" stroke-linecap="round" stroke-linejoin="round">` +
        `<path d="${d}" stroke-width="${sw}" opacity="${round1(op * 0.58)}"/>` +
        `<path d="${d}" stroke-width="${coreSw}" stroke-dasharray="${round1(sw * 1.1)} ${round1(sw * 0.55)}" opacity="${round1(op * 0.82)}"/>` +
        `</g>`;
    }

    return `<path${idAttr} d="${d}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"${dashAttr}/>`;
  }

  function getTapeTransformAttr(item) {
    if (!item || !Array.isArray(item.box)) return '';
    const hasTf = (item.rot && Math.abs(Number(item.rot)) > 0.01) || item.fx || item.fy;
    if (!hasTf) return '';
    const cx = round1(item.box[0] + item.box[2] / 2);
    const cy = round1(item.box[1] + item.box[3] / 2);
    const parts = [`translate(${cx} ${cy})`];
    if (item.rot) parts.push(`rotate(${round1(item.rot)})`);
    if (item.fx || item.fy) parts.push(`scale(${item.fx ? -1 : 1} ${item.fy ? -1 : 1})`);
    parts.push(`translate(${round1(-cx)} ${round1(-cy)})`);
    return ` transform="${parts.join(' ')}"`;
  }

  function renderTapeSvg(item, opts = {}) {
    if (!item || !Array.isArray(item.box) || item.box.length < 4) return '';
    const [x, y, w, h] = item.box;
    const isOpen = Boolean(item.open);
    const c = escAttr(resolveDisplayColor(item.c || '#f59e0b', { forceLight: opts.forceLight, isHighlighter: false }));
    const idAttr = item.id ? ` data-item-id="${escAttr(item.id)}" data-tape-id="${escAttr(item.id)}"` : '';
    const tfAttr = getTapeTransformAttr(item);
    const fillOp = isOpen ? '0.10' : '0.96';
    const dashAttr = isOpen ? ' stroke-dasharray="6 4"' : '';

    // Kapalı bantta ince çapraz doku şeridi
    const stripes = [];
    if (!isOpen && w > 18 && h > 10) {
      const step = 14;
      for (let sx = x - h; sx < x + w; sx += step) {
        const x1 = Math.max(x + 2, sx);
        const y1 = Math.min(y + h - 2, y + (x1 - sx));
        const x2 = Math.min(x + w - 2, sx + h);
        const y2 = Math.max(y + 2, y + h - (sx + h - x2));
        if (x2 > x1 + 1 && y1 > y2 + 1) {
          stripes.push(`M${round1(x1)} ${round1(y1)} L${round1(x2)} ${round1(y2)}`);
        }
      }
    }
    const stripeHtml = stripes.length
      ? `<path class="so-tape-stripes" d="${stripes.join(' ')}" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="2" stroke-linecap="round"/>`
      : '';
    const lblHtml = !isOpen && w >= 42 && h >= 20
      ? `<text class="so-tape-lbl" x="${round1(x + w / 2)}" y="${round1(y + h / 2 + 4)}" fill="#ffffff" fill-opacity="0.92" font-size="${Math.min(13, Math.max(10, Math.round(h * 0.42)))}" font-weight="700" text-anchor="middle">🎞️</text>`
      : '';

    return `<g${idAttr} class="so-ink-tape ${isOpen ? 'is-open' : 'is-closed'}"${tfAttr}>` +
      `<rect class="so-tape-bg" x="${round1(x)}" y="${round1(y)}" width="${round1(w)}" height="${round1(h)}" rx="6" fill="${c}" fill-opacity="${fillOp}" stroke="${c}" stroke-width="1.8"${dashAttr}/>` +
      stripeHtml + lblHtml +
      `</g>`;
  }

  function renderItemSvg(item, opts = {}) {
    if (!item) return '';
    if (item.k === 'stroke') return renderStrokeSvg(item, opts);
    if (item.k === 'tape') return renderTapeSvg(item, opts);
    if (item.k === 'widget' && window.soMathWidgets?.renderWidgetSvg) {
      const c = resolveDisplayColor(item.c || '#0284c7', opts);
      return window.soMathWidgets.renderWidgetSvg(item, c, opts);
    }
    if (item.k === 'shape' && window.soShapeSnap) {
      const c = resolveDisplayColor(item.c || '#1e293b', opts);
      return window.soShapeSnap.renderShapeSvg(item, c);
    }
    if (item.k === 'math' && window.soShapeSnap) {
      const c = resolveDisplayColor(item.c || '#1e293b', opts);
      return window.soShapeSnap.renderMathStampSvg(item, c);
    }
    if (item.k === 'solid3d' && window.soShapeSnap?.renderSolid3dSvg) {
      const c = resolveDisplayColor(item.c || '#1e293b', opts);
      return window.soShapeSnap.renderSolid3dSvg(item, c);
    }
    return '';
  }

  function renderTemplateDefsAndBg(doc, uidSuffix, isOverlay) {
    if (isOverlay || !doc.tpl || doc.tpl === 'plain') return { defs: '', bg: '' };
    const docW = Number(doc.width || doc.w || 900);
    const docH = Number(doc.h || 400);
    const gs = Number(doc.gridSize || 28);
    const pid = `soPat_${uidSuffix}`;
    if (doc.tpl === 'lined') {
      return {
        defs: `<pattern id="${pid}" width="${gs}" height="${gs}" patternUnits="userSpaceOnUse"><path d="M 0 ${gs} L ${gs} ${gs}" fill="none" stroke="currentColor" stroke-opacity="0.16" stroke-width="1"/></pattern>`,
        bg: `<rect class="so-ink-tpl-bg" x="0" y="0" width="${docW}" height="${docH}" fill="url(#${pid})"/>`
      };
    }
    if (doc.tpl === 'grid') {
      return {
        defs: `<pattern id="${pid}" width="${gs}" height="${gs}" patternUnits="userSpaceOnUse"><path d="M ${gs} 0 L 0 0 0 ${gs}" fill="none" stroke="currentColor" stroke-opacity="0.14" stroke-width="1"/></pattern>`,
        bg: `<rect class="so-ink-tpl-bg" x="0" y="0" width="${docW}" height="${docH}" fill="url(#${pid})"/>`
      };
    }
    if (doc.tpl === 'dot') {
      const half = gs / 2;
      return {
        defs: `<pattern id="${pid}" width="${gs}" height="${gs}" patternUnits="userSpaceOnUse"><circle cx="${half}" cy="${half}" r="1.4" fill="currentColor" fill-opacity="0.26"/></pattern>`,
        bg: `<rect class="so-ink-tpl-bg" x="0" y="0" width="${docW}" height="${docH}" fill="url(#${pid})"/>`
      };
    }
    if (doc.tpl === 'coord') {
      const cx = Math.round(docW / 2 / gs) * gs;
      const cy = Math.round(docH / 2 / gs) * gs;
      return {
        defs: `<pattern id="${pid}" width="${gs}" height="${gs}" patternUnits="userSpaceOnUse"><path d="M ${gs} 0 L 0 0 0 ${gs}" fill="none" stroke="currentColor" stroke-opacity="0.13" stroke-width="1"/></pattern>`,
        bg: `<rect class="so-ink-tpl-bg" x="0" y="0" width="${docW}" height="${docH}" fill="url(#${pid})"/>` +
          `<g class="so-ink-coord-axes" stroke="currentColor" stroke-opacity="0.36" stroke-width="1.4" fill="none">` +
          `<line x1="16" y1="${cy}" x2="${docW - 16}" y2="${cy}"/>` +
          `<line x1="${cx}" y1="16" x2="${cx}" y2="${docH - 16}"/>` +
          `<path d="M${docW - 24} ${cy - 5} L${docW - 16} ${cy} L${docW - 24} ${cy + 5}"/>` +
          `<path d="M${cx - 5} 24 L${cx} 16 L${cx + 5} 24"/>` +
          `</g>`
      };
    }
    return { defs: '', bg: '' };
  }

  function renderDocToSvgString(doc, { inkId = 'svg', isOverlay = false, forceLight = false } = {}) {
    const docW = Number(doc.width || doc.w || 680);
    const docH = Number(doc.height || doc.h || 400);
    const safeUid = String(inkId || 'svg').replace(/[^a-zA-Z0-9_]/g, '') + '_' + Math.random().toString(36).slice(2, 6);
    const { defs, bg } = renderTemplateDefsAndBg(doc, safeUid, isOverlay);
    const hlParts = [];
    const fgParts = [];
    const tapeParts = [];
    const items = Array.isArray(doc.items) ? doc.items : [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const markup = renderItemSvg(it, { forceLight });
      if (!markup) continue;
      if (it.k === 'tape') tapeParts.push(markup);
      else if (it.k === 'stroke' && it.t === 'highlighter') hlParts.push(markup);
      else fgParts.push(markup);
    }
    const sizeAttrs = isOverlay ? '' : ` width="${docW}" height="${docH}"`;
    return `<svg class="so-ink-svg" xmlns="http://www.w3.org/2000/svg"${sizeAttrs} viewBox="0 0 ${docW} ${docH}" preserveAspectRatio="xMidYMid meet">` +
      (defs ? `<defs>${defs}</defs>` : '') +
      bg +
      `<g class="so-ink-hl-layer">${hlParts.join('')}</g>` +
      `<g class="so-ink-fg-layer">${fgParts.join('')}</g>` +
      (tapeParts.length ? `<g class="so-ink-tape-layer">${tapeParts.join('')}</g>` : '') +
      `</svg>`;
  }

  /* ========================================================================
     2. SINGLETON AKTİF CANVAS HAVUZU (DPR <= 2, MAX 2048px, scrollLeft HİZALI)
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
    const fullCssW = Math.max(10, Math.round(rect.width));
    const fullCssH = Math.max(10, Math.round(rect.height));
    const scrollWrap = stageEl.closest('.so-ink-scroll-wrap');

    let sliceLeftCss = 0;
    let cssW = fullCssW;
    if (scrollWrap && fullCssW > 960 && scrollWrap.clientWidth > 60) {
      const sLeft = Math.max(0, scrollWrap.scrollLeft || 0);
      sliceLeftCss = Math.max(0, Math.floor(sLeft - 100));
      const sliceRightCss = Math.min(fullCssW, Math.ceil(sLeft + scrollWrap.clientWidth + 100));
      cssW = Math.max(10, Math.round(sliceRightCss - sliceLeftCss));
    }
    const cssH = fullCssH;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxPx = 2048;
    const scaleClamp = Math.min(1, maxPx / Math.max(1, cssW * dpr), maxPx / Math.max(1, cssH * dpr));
    const effDpr = dpr * scaleClamp;
    const pxW = Math.max(1, Math.round(cssW * effDpr));
    const pxH = Math.max(1, Math.round(cssH * effDpr));

    if (canvas.parentNode !== stageEl) {
      stageEl.appendChild(canvas);
    }
    canvas.style.left = sliceLeftCss + 'px';
    canvas.style.top = '0px';
    canvas.style.right = 'auto';
    canvas.style.bottom = 'auto';
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';

    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }

    const docW = Math.max(1, Number(doc.width || doc.w || fullCssW));
    const docH = Math.max(1, Number(doc.height || doc.h || fullCssH));
    const cssScaleX = fullCssW / docW;
    const docSliceW = cssW / Math.max(0.001, cssScaleX);
    const docOffsetX = sliceLeftCss / Math.max(0.001, cssScaleX);
    const scaleX = pxW / Math.max(1, docSliceW);
    const scaleY = pxH / docH;
    singletonOffsetPxX = docOffsetX * scaleX;

    singletonCtx.setTransform(1, 0, 0, 1, 0, 0);
    singletonCtx.clearRect(0, 0, pxW, pxH);
    singletonCtx.setTransform(1, 0, 0, 1, -singletonOffsetPxX, 0);
    return {
      canvas,
      ctx: singletonCtx,
      scaleX,
      scaleY
    };
  }

  function clearSingletonCanvas() {
    if (singletonCanvas && singletonCtx) {
      singletonCtx.setTransform(1, 0, 0, 1, 0, 0);
      singletonCtx.clearRect(0, 0, singletonCanvas.width, singletonCanvas.height);
      singletonCtx.setTransform(1, 0, 0, 1, -singletonOffsetPxX, 0);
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
     3. GÖRÜNÜR ALAN SİLGİSİ HALKASI & VEKTÖR PARÇA KESME (SEGMENT SPLIT)
     ======================================================================== */
  function pointToSegDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function hitTestTape(item, x, y, radius = 4) {
    if (!item || !Array.isArray(item.box) || item.box.length < 4) return false;
    const [bx, by, bw, bh] = item.box;
    let lx = x, ly = y;
    if (item.rot && Math.abs(Number(item.rot)) > 0.01) {
      const cx = bx + bw / 2, cy = by + bh / 2;
      const rad = (-Number(item.rot) * Math.PI) / 180;
      const dx = x - cx, dy = y - cy;
      lx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
      ly = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
    }
    return lx >= bx - radius && lx <= bx + bw + radius && ly >= by - radius && ly <= by + bh + radius;
  }

  function hitTestItem(item, x, y, radius) {
    if (!item) return false;
    if (item.k === 'tape') return hitTestTape(item, x, y, Math.min(8, radius));
    if (item.k === 'widget') {
      return window.soMathWidgets?.hitTestWidget ? window.soMathWidgets.hitTestWidget(item, x, y, radius) : false;
    }
    if (item.k === 'shape' || item.k === 'math' || item.k === 'solid3d') {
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

  function ensureEraserRingEl(stageEl) {
    let ring = stageEl.querySelector('.so-eraser-ring');
    if (!ring) {
      ring = document.createElement('div');
      ring.className = 'so-eraser-ring';
      ring.setAttribute('aria-hidden', 'true');
      stageEl.appendChild(ring);
    }
    return ring;
  }

  function showEraserRingAt(stageEl, doc, clientX, clientY) {
    const rect = stageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ring = ensureEraserRingEl(stageEl);
    const docR = getEraserDocRadius();
    const cssR = Math.max(7, docR * (rect.width / Math.max(1, doc.w)));
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    ring.style.width = (cssR * 2) + 'px';
    ring.style.height = (cssR * 2) + 'px';
    ring.style.transform = `translate3d(${Math.round(cx - cssR)}px, ${Math.round(cy - cssR)}px, 0)`;
    ring.classList.toggle('is-stroke-mode', prefs.eraserMode === 'stroke');
    ring.classList.add('visible');
  }

  function hideEraserRing(stageEl) {
    const ring = stageEl?.querySelector?.('.so-eraser-ring');
    if (ring) ring.classList.remove('visible');
  }

  function splitStrokeOrShapeByEraser(item, x, y, radius) {
    const tol = radius + Number(item.sw || 2.4) * 0.35;
    if (item.k === 'stroke') {
      const pts = decodeStrokePoints(item);
      if (pts.length < 2) return [];
      const pieces = window.soShapeSnap?.splitPolylineByCircle
        ? window.soShapeSnap.splitPolylineByCircle(pts, x, y, tol)
        : [];
      return pieces.map(ch => encodePointsToStroke(ch, item.t === 'fountain' ? 'ballpoint' : (item.t || 'ballpoint'), item.c || '#1e293b', Number(item.sw || 2.4), {
        preserveExact: true,
        rawSw: item.sw,
        rawOp: item.op,
        role: item.r,
        dash: item.dash
      }));
    }
    if ((item.k === 'shape' || item.k === 'math' || item.k === 'solid3d') && window.soShapeSnap?.shapeOrStampToPolylines) {
      const styledPolys = typeof window.soShapeSnap.shapeOrStampToStyledPolylines === 'function'
        ? window.soShapeSnap.shapeOrStampToStyledPolylines(item)
        : window.soShapeSnap.shapeOrStampToPolylines(item).map(pts => ({ pts, dash: Boolean(item.dash) }));
      const out = [];
      for (let i = 0; i < styledPolys.length; i++) {
        const entry = styledPolys[i];
        const pieces = window.soShapeSnap.splitPolylineByCircle(entry.pts, x, y, tol);
        for (let j = 0; j < pieces.length; j++) {
          out.push(encodePointsToStroke(pieces[j], 'ballpoint', item.c || '#1e293b', Number(item.sw || 2.4), {
            preserveExact: true,
            rawSw: item.sw,
            rawOp: item.op != null ? item.op : 1,
            role: item.r || 's',
            dash: entry.dash ? 1 : 0
          }));
        }
      }
      return out;
    }
    return [];
  }

  function applyEraserAtPoint(blockEl, doc, x, y, eraseBatch) {
    const radius = getEraserDocRadius();
    const items = doc.items || [];
    let changed = false;

    if (prefs.eraserMode === 'area') {
      const nextItems = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        // Parça silgi, grafik/tablo içine el yazısıyla yazılanları silerken alttaki grafiği/tabloyu yanlışlıkla silmesin
        if (it.k === 'widget' || !hitTestItem(it, x, y, radius)) {
          nextItems.push(it);
          continue;
        }
        changed = true;
        if (!eraseBatch.beforeSnapshot) eraseBatch.beforeSnapshot = cloneItems(items);
        const pieces = splitStrokeOrShapeByEraser(it, x, y, radius);
        for (let p = 0; p < pieces.length; p++) nextItems.push(pieces[p]);
      }
      if (changed) {
        doc.items = nextItems;
        eraseBatch.dirty = true;
        renderSvgIntoBlock(blockEl, doc);
      }
    } else {
      const remaining = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (hitTestItem(it, x, y, radius)) {
          if (!eraseBatch.beforeSnapshot) eraseBatch.beforeSnapshot = cloneItems(items);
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
     3.5. AKILLI SEÇİM / KEMENT / TAŞIMA / BOYUTLANDIRMA / ÇOĞALTMA / KESİK ÇİZGİ
     ======================================================================== */
  function getItemBounds(item) {
    if (!item) return null;
    if (item.k === 'stroke') {
      const pts = decodeStrokePoints(item);
      if (!pts.length) return null;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        if (pts[i].x < minX) minX = pts[i].x;
        if (pts[i].x > maxX) maxX = pts[i].x;
        if (pts[i].y < minY) minY = pts[i].y;
        if (pts[i].y > maxY) maxY = pts[i].y;
      }
      const pad = Math.max(3, Number(item.sw || 2.4) * 0.5);
      return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad, w: (maxX - minX) + pad * 2, h: (maxY - minY) + pad * 2 };
    }
    if (item.k === 'tape' && Array.isArray(item.box) && item.box.length >= 4) {
      const [bx, by, bw, bh] = item.box;
      if (!item.rot || Math.abs(Number(item.rot)) <= 0.01) {
        return { minX: bx, minY: by, maxX: bx + bw, maxY: by + bh, w: bw, h: bh };
      }
      const cx = bx + bw / 2, cy = by + bh / 2;
      const rad = (Number(item.rot) * Math.PI) / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const pts = [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]].map(([px, py]) => {
        const dx = px - cx, dy = py - cy;
        return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
      });
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
    }
    if (item.k === 'widget' && window.soMathWidgets?.getWidgetBounds) {
      return window.soMathWidgets.getWidgetBounds(item);
    }
    if (window.soShapeSnap?.getShapeOrStampBounds) {
      const b = window.soShapeSnap.getShapeOrStampBounds(item);
      if (!b) return null;
      const pad = Math.max(3, Number(item.sw || 2.4) * 0.5);
      return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad, w: b.w + pad * 2, h: b.h + pad * 2 };
    }
    return null;
  }

  function getSelectionBounds(doc, itemIds) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let found = false;
    const items = doc?.items || [];
    for (let i = 0; i < items.length; i++) {
      if (!itemIds.has(items[i].id)) continue;
      const b = getItemBounds(items[i]);
      if (!b) continue;
      found = true;
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    if (!found) return null;
    const pad = 6;
    const x1 = Math.max(0, minX - pad);
    const y1 = Math.max(0, minY - pad);
    const x2 = Math.min(doc.w, maxX + pad);
    const y2 = Math.min(doc.h, maxY + pad);
    return { minX: x1, minY: y1, maxX: x2, maxY: y2, w: Math.max(16, x2 - x1), h: Math.max(16, y2 - y1) };
  }

  function pointInPolygon(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function getItemSamplePoints(item) {
    if (!item) return [];
    if (item.k === 'stroke') return decodeStrokePoints(item);
    if (item.k === 'tape' || item.k === 'widget') {
      const b = getItemBounds(item);
      if (!b) return [];
      const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
      return [
        { x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY },
        { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY },
        { x: cx, y: cy }, { x: cx, y: b.minY }, { x: cx, y: b.maxY },
        { x: b.minX, y: cy }, { x: b.maxX, y: cy }
      ];
    }
    if (window.soShapeSnap?.shapeOrStampToPolylines) {
      const polys = window.soShapeSnap.shapeOrStampToPolylines(item);
      const out = [];
      for (const poly of polys) {
        for (let i = 0; i < poly.length; i++) {
          out.push(poly[i]);
          if (i + 1 < poly.length) {
            const a = poly[i], b = poly[i + 1];
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            const steps = Math.min(12, Math.floor(d / 16));
            for (let s = 1; s < steps; s++) {
              const t = s / steps;
              out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
            }
          }
        }
      }
      return out;
    }
    return [];
  }

  function itemIntersectsRect(item, rx1, ry1, rx2, ry2) {
    const b = getItemBounds(item);
    if (!b) return false;
    if (b.maxX < rx1 || b.minX > rx2 || b.maxY < ry1 || b.minY > ry2) return false;
    const pts = getItemSamplePoints(item);
    if (!pts.length) return true;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].x >= rx1 && pts[i].x <= rx2 && pts[i].y >= ry1 && pts[i].y <= ry2) return true;
    }
    // Öğe dikdörtgeni tamamen çevreliyorsa orta noktadan kontrol
    const cx = (rx1 + rx2) / 2, cy = (ry1 + ry2) / 2;
    return hitTestItem(item, cx, cy, Math.max(rx2 - rx1, ry2 - ry1) * 0.5);
  }

  function itemIntersectsLasso(item, poly) {
    if (!poly || poly.length < 3) return false;
    let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      if (poly[i].x < pMinX) pMinX = poly[i].x;
      if (poly[i].x > pMaxX) pMaxX = poly[i].x;
      if (poly[i].y < pMinY) pMinY = poly[i].y;
      if (poly[i].y > pMaxY) pMaxY = poly[i].y;
    }
    const b = getItemBounds(item);
    if (!b || b.maxX < pMinX || b.minX > pMaxX || b.maxY < pMinY || b.minY > pMaxY) return false;
    const pts = getItemSamplePoints(item);
    for (let i = 0; i < pts.length; i++) {
      if (pointInPolygon(pts[i].x, pts[i].y, poly)) return true;
    }
    return false;
  }

  function translateItem(item, dx, dy) {
    if (!item) return;
    if (item.k === 'stroke' && Array.isArray(item.o)) {
      item.o[0] = Math.round(item.o[0] + dx * 10);
      item.o[1] = Math.round(item.o[1] + dy * 10);
    } else if (item.k === 'tape' && Array.isArray(item.box)) {
      item.box[0] = round1(item.box[0] + dx);
      item.box[1] = round1(item.box[1] + dy);
    } else if (item.k === 'widget' && window.soMathWidgets?.translateWidget) {
      window.soMathWidgets.translateWidget(item, dx, dy);
    } else if (window.soShapeSnap?.translateShapeOrStamp) {
      window.soShapeSnap.translateShapeOrStamp(item, dx, dy);
    }
  }

  function scaleItemFromOrig(origItem, ox, oy, sx, sy) {
    const copy = JSON.parse(JSON.stringify(origItem));
    if (copy.k === 'stroke') {
      const pts = decodeStrokePoints(origItem);
      if (!pts.length) return copy;
      const scaled = pts.map(p => ({
        x: ox + (p.x - ox) * sx,
        y: oy + (p.y - oy) * sy
      }));
      const p0 = scaled[0];
      const nox = Math.round(p0.x * 10);
      const noy = Math.round(p0.y * 10);
      const deltas = [];
      let prevX = nox, prevY = noy;
      for (let i = 1; i < scaled.length; i++) {
        const cx = Math.round(scaled[i].x * 10);
        const cy = Math.round(scaled[i].y * 10);
        deltas.push(cx - prevX, cy - prevY);
        prevX = cx;
        prevY = cy;
      }
      copy.o = [nox, noy];
      copy.d = deltas;
      return copy;
    }
    if (copy.k === 'tape' && Array.isArray(copy.box)) {
      const [x, y, w, h] = copy.box;
      const nx1 = ox + (x - ox) * sx, ny1 = oy + (y - oy) * sy;
      const nx2 = ox + (x + w - ox) * sx, ny2 = oy + (y + h - oy) * sy;
      copy.box = [round1(Math.min(nx1, nx2)), round1(Math.min(ny1, ny2)), round1(Math.max(24, Math.abs(nx2 - nx1))), round1(Math.max(16, Math.abs(ny2 - ny1)))];
      return copy;
    }
    if (copy.k === 'widget' && window.soMathWidgets?.scaleWidget) {
      window.soMathWidgets.scaleWidget(copy, ox, oy, sx, sy);
      return copy;
    }
    if (window.soShapeSnap?.scaleShapeOrStamp) {
      window.soShapeSnap.scaleShapeOrStamp(copy, ox, oy, sx, sy);
    }
    return copy;
  }

  function reencodeStrokePtsInto(copy, pts) {
    if (!pts.length) return copy;
    const nox = Math.round(pts[0].x * 10);
    const noy = Math.round(pts[0].y * 10);
    const deltas = [];
    let prevX = nox, prevY = noy;
    for (let i = 1; i < pts.length; i++) {
      const cx = Math.round(pts[i].x * 10);
      const cy = Math.round(pts[i].y * 10);
      deltas.push(cx - prevX, cy - prevY);
      prevX = cx;
      prevY = cy;
    }
    copy.o = [nox, noy];
    copy.d = deltas;
    return copy;
  }

  function rotateItemFromOrig(origItem, cx, cy, deg) {
    const copy = JSON.parse(JSON.stringify(origItem));
    if (!deg) return copy;
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    if (copy.k === 'stroke') {
      const pts = decodeStrokePoints(origItem).map(p => {
        const dx = p.x - cx, dy = p.y - cy;
        return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
      });
      return reencodeStrokePtsInto(copy, pts);
    }
    if (copy.k === 'tape' && Array.isArray(copy.box)) {
      const icx = copy.box[0] + copy.box[2] / 2;
      const icy = copy.box[1] + copy.box[3] / 2;
      const dx = icx - cx, dy = icy - cy;
      copy.box[0] = round1(copy.box[0] + (cx + dx * cos - dy * sin - icx));
      copy.box[1] = round1(copy.box[1] + (cy + dx * sin + dy * cos - icy));
      const nr = ((Number(copy.rot || 0) + deg) % 360 + 360) % 360;
      if (Math.abs(nr) < 0.05 || Math.abs(nr - 360) < 0.05) delete copy.rot;
      else copy.rot = round1(nr);
      return copy;
    }
    if (copy.k === 'widget' && window.soMathWidgets?.rotateWidget) {
      window.soMathWidgets.rotateWidget(copy, cx, cy, deg);
      return copy;
    }
    if (window.soShapeSnap?.rotateShapeOrStamp) {
      window.soShapeSnap.rotateShapeOrStamp(copy, cx, cy, deg);
    }
    return copy;
  }

  function flipItemInPlace(item, cx, cy, axis) {
    if (!item) return;
    const isH = axis === 'x';
    if (item.k === 'stroke') {
      const pts = decodeStrokePoints(item).map(p => ({
        x: isH ? (2 * cx - p.x) : p.x,
        y: isH ? p.y : (2 * cy - p.y)
      }));
      reencodeStrokePtsInto(item, pts);
      return;
    }
    if (item.k === 'tape' && Array.isArray(item.box)) {
      const icx = item.box[0] + item.box[2] / 2;
      const icy = item.box[1] + item.box[3] / 2;
      if (isH) item.box[0] = round1((2 * cx - icx) - item.box[2] / 2);
      else item.box[1] = round1((2 * cy - icy) - item.box[3] / 2);
      if (item.rot) {
        const nr = ((-Number(item.rot)) % 360 + 360) % 360;
        if (Math.abs(nr) < 0.05 || Math.abs(nr - 360) < 0.05) delete item.rot;
        else item.rot = round1(nr);
      }
      return;
    }
    if (item.k === 'widget' && window.soMathWidgets?.flipWidget) {
      window.soMathWidgets.flipWidget(item, cx, cy, axis);
      return;
    }
    if (window.soShapeSnap?.flipShapeOrStamp) {
      window.soShapeSnap.flipShapeOrStamp(item, cx, cy, axis);
    }
  }

  /* ========================================================================
     3.4. VIEWPORT-CLAMPED BODY PORTAL KONUMLANDIRMA MOTORU (iPAD KIRPILMA ONARIMI)
     ======================================================================== */
  function getSafeViewport() {
    const vv = window.visualViewport;
    const left = vv ? vv.offsetLeft : 0;
    const top = vv ? vv.offsetTop : 0;
    const width = vv ? vv.width : window.innerWidth;
    const height = vv ? vv.height : window.innerHeight;
    return {
      left,
      top,
      right: left + width,
      bottom: top + height,
      width,
      height
    };
  }

  function ensureBodyPortalEl(id, className) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.className = className;
      el.setAttribute('contenteditable', 'false');
      document.body.appendChild(el);
    } else if (el.parentNode !== document.body) {
      document.body.appendChild(el);
    }
    return el;
  }

  function positionBodyPopover(el, anchor, { prefer = 'below', align = 'center', gap = 8, margin = 8, avoidRect = null } = {}) {
    if (!el || !anchor) return;
    if (el.parentNode !== document.body) document.body.appendChild(el);
    const vp = getSafeViewport();
    const anchorRect = (typeof anchor.getBoundingClientRect === 'function')
      ? anchor.getBoundingClientRect()
      : anchor;
    if (!anchorRect || (anchorRect.width === 0 && anchorRect.height === 0 && anchorRect.top === 0 && anchorRect.left === 0)) {
      return;
    }

    el.style.position = 'fixed';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.transform = 'none';
    el.style.maxWidth = Math.max(180, Math.floor(vp.width - margin * 2)) + 'px';
    el.style.maxHeight = Math.max(160, Math.floor(vp.height - margin * 2)) + 'px';
    el.style.left = (vp.left + margin) + 'px';
    el.style.top = (vp.top + margin) + 'px';

    const rect = el.getBoundingClientRect();
    const popW = Math.min(rect.width || el.offsetWidth || 260, vp.width - margin * 2);
    const popH = Math.min(rect.height || el.offsetHeight || 44, vp.height - margin * 2);

    let x;
    if (align === 'right') x = anchorRect.right - popW;
    else if (align === 'left') x = anchorRect.left;
    else x = anchorRect.left + (anchorRect.width / 2) - (popW / 2);
    x = Math.max(vp.left + margin, Math.min(vp.right - margin - popW, x));

    const yAbove = anchorRect.top - popH - gap;
    const yBelow = anchorRect.bottom + gap;
    const fitsAbove = yAbove >= vp.top + margin;
    const fitsBelow = (yBelow + popH) <= (vp.bottom - margin);

    const overlapsAvoid = (yTest) => {
      if (!avoidRect || avoidRect.height <= 0) return false;
      return yTest < (avoidRect.bottom + 4) && (yTest + popH) > (avoidRect.top - 4);
    };

    let y;
    if (prefer === 'above') {
      if (fitsAbove && !overlapsAvoid(yAbove)) y = yAbove;
      else if (fitsBelow && !overlapsAvoid(yBelow)) y = yBelow;
      else if (fitsAbove) y = yAbove;
      else if (fitsBelow) y = yBelow;
      else y = (anchorRect.top - vp.top) >= (vp.bottom - anchorRect.bottom) ? yAbove : yBelow;
    } else {
      if (fitsBelow && !overlapsAvoid(yBelow)) y = yBelow;
      else if (fitsAbove && !overlapsAvoid(yAbove)) y = yAbove;
      else if (fitsBelow) y = yBelow;
      else if (fitsAbove) y = yAbove;
      else y = (vp.bottom - anchorRect.bottom) >= (anchorRect.top - vp.top) ? yBelow : yAbove;
    }

    if (avoidRect && overlapsAvoid(y)) {
      const shiftedAboveAvoid = avoidRect.top - popH - 6;
      if (shiftedAboveAvoid >= vp.top + margin) {
        y = shiftedAboveAvoid;
      }
    }

    y = Math.max(vp.top + margin, Math.min(vp.bottom - margin - popH, y));
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
  }

  function resetPopoverPositionCache() {
    activePopoverState = null;
    ['soStampPopover', 'soThemePopover', 'soInkSettingsPopover', 'soInkSlotEditMenu', 'soInkSelectionBar', 'soInkSelectionStylePopover'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.style.left = '';
      el.style.top = '';
      el.style.maxWidth = '';
      el.style.maxHeight = '';
    });
  }

  function repositionFloatingSelectionUi() {
    if (activePopoverState && activePopoverState.el && activePopoverState.el.classList.contains('open') && activePopoverState.anchorEl?.isConnected) {
      positionBodyPopover(activePopoverState.el, activePopoverState.anchorEl, {
        prefer: activePopoverState.prefer || 'below',
        align: activePopoverState.align || 'right',
        gap: 8,
        margin: 8
      });
    }
    if (!selectionState || !selectionState.blockEl) return;
    const bar = document.getElementById('soInkSelectionBar');
    const box = selectionState.blockEl.querySelector('.so-ink-sel-box');
    if (!bar || !box || !box.isConnected) return;

    const vp = getSafeViewport();
    const boxRect = box.getBoundingClientRect();
    const offscreen = boxRect.bottom < vp.top + 8 || boxRect.top > vp.bottom - 8 || boxRect.right < vp.left + 8 || boxRect.left > vp.right - 8;
    if (offscreen) {
      bar.style.visibility = 'hidden';
      const sp = document.getElementById('soInkSelectionStylePopover');
      if (sp) sp.style.visibility = 'hidden';
      return;
    }
    bar.style.visibility = 'visible';

    const footRect = selectionState.blockEl.querySelector('.so-ink-block-foot')?.getBoundingClientRect() || null;
    const rotEl = box.querySelector('.so-sel-rot-handle');
    const rotRect = rotEl ? rotEl.getBoundingClientRect() : null;
    const margin = 8;

    bar.style.position = 'fixed';
    bar.style.right = 'auto';
    bar.style.bottom = 'auto';
    bar.style.transform = 'none';
    bar.style.maxWidth = Math.max(180, Math.floor(vp.width - margin * 2)) + 'px';
    bar.style.maxHeight = Math.max(160, Math.floor(vp.height - margin * 2)) + 'px';

    const barMeasure = bar.getBoundingClientRect();
    const barW = Math.min(barMeasure.width || bar.offsetWidth || 260, vp.width - margin * 2);
    const barH = Math.min(barMeasure.height || bar.offsetHeight || 42, vp.height - margin * 2);

    let barX = boxRect.left + (boxRect.width / 2) - (barW / 2);
    barX = Math.max(vp.left + margin, Math.min(vp.right - margin - barW, barX));

    // Varsayılan: seçili kutunun altına (rect.bottom + 12px); altta pay yoksa
    // üstte ama ↻ tutamacının en az 52px üstünde (ve ↻ üst kenarından en az 12px temiz boşlukla).
    const yBelow = boxRect.bottom + 12;
    const topSafeEdge = Math.min(boxRect.top - 52, rotRect ? (rotRect.top - 12) : (boxRect.top - 72));
    const yAbove = topSafeEdge - barH;
    const fitsBelow = (yBelow + barH) <= (vp.bottom - margin);
    const fitsAbove = yAbove >= (vp.top + margin);

    let barY;
    if (fitsBelow) {
      barY = yBelow;
    } else if (fitsAbove) {
      barY = yAbove;
    } else {
      barY = vp.bottom - margin - barH;
    }
    barY = Math.max(vp.top + margin, Math.min(vp.bottom - margin - barH, barY));

    // Clamp sonrası ↻ tutamacının üstüne binmeyi kesin engelle
    if (rotRect && rotRect.height > 0) {
      const rotGuardTop = rotRect.top - 6;
      const rotGuardBottom = rotRect.bottom + 6;
      if (barY < rotGuardBottom && (barY + barH) > rotGuardTop) {
        const safeBelowRot = Math.min(vp.bottom - margin - barH, Math.max(boxRect.bottom + 12, rotGuardBottom + 8));
        barY = Math.max(vp.top + margin, safeBelowRot);
      }
    }

    bar.style.left = Math.round(barX) + 'px';
    bar.style.top = Math.round(barY) + 'px';

    const stylePop = document.getElementById('soInkSelectionStylePopover');
    if (stylePop && selectionState.colorMenuOpen) {
      stylePop.style.visibility = 'visible';
      const styleBtn = bar.querySelector('[data-sel-act="style"]') || bar;
      const barRect = bar.getBoundingClientRect();
      const stylePrefer = barRect.bottom > (vp.bottom - 170) ? 'above' : 'below';
      positionBodyPopover(stylePop, styleBtn, {
        prefer: stylePrefer,
        align: 'center',
        gap: 8,
        margin: 8,
        avoidRect: footRect
      });
    }
  }

  function scheduleFloatingReposition() {
    if (floatingRepositionRaf) return;
    floatingRepositionRaf = requestAnimationFrame(() => {
      floatingRepositionRaf = 0;
      repositionFloatingSelectionUi();
    });
  }

  function bindFloatingViewportListeners() {
    if (floatingUiEventsBound) return;
    floatingUiEventsBound = true;
    window.addEventListener('resize', scheduleFloatingReposition, { passive: true });
    window.addEventListener('scroll', scheduleFloatingReposition, { passive: true, capture: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', scheduleFloatingReposition, { passive: true });
      window.visualViewport.addEventListener('scroll', scheduleFloatingReposition, { passive: true });
    }
  }

  function clearSelection() {
    if (selectionState?.blockEl) {
      selectionState.blockEl.querySelectorAll('.so-ink-sel-overlay').forEach(el => el.remove());
    }
    document.querySelectorAll('.so-ink-sel-overlay').forEach(el => el.remove());
    document.getElementById('soInkSelectionBar')?.remove();
    document.getElementById('soInkSelectionStylePopover')?.remove();
    selectionState = null;
    pendingGraphPointTarget = null;
  }

  function renderSelectionOverlay() {
    document.querySelectorAll('.so-ink-sel-overlay').forEach(el => el.remove());
    document.getElementById('soInkSelectionBar')?.remove();
    document.getElementById('soInkSelectionStylePopover')?.remove();
    if (!selectionState || !selectionState.blockEl || !selectionState.itemIds.size) {
      selectionState = null;
      return;
    }
    bindFloatingViewportListeners();
    const { blockEl, itemIds } = selectionState;
    const stageEl = blockEl.querySelector('.so-ink-stage');
    if (!stageEl) return;
    const doc = getDocForElement(blockEl);
    const bounds = getSelectionBounds(doc, itemIds);
    if (!bounds) {
      selectionState = null;
      return;
    }

    const leftPct = (bounds.minX / doc.w) * 100;
    const topPct = (bounds.minY / doc.h) * 100;
    const widthPct = (bounds.w / doc.w) * 100;
    const heightPct = (bounds.h / doc.h) * 100;

    const selectedItems = doc.items.filter(it => itemIds.has(it.id));
    const allDashed = selectedItems.length > 0 && selectedItems.every(it => Boolean(it.dash));
    const selectedSolids = selectedItems.filter(it => it.k === 'solid3d');
    const selectedTapes = selectedItems.filter(it => it.k === 'tape');
    const singleWidget = (selectedItems.length === 1 && selectedItems[0].k === 'widget') ? selectedItems[0] : null;
    const solidStyleMap = { dashed: 'Kesikli', wire: 'Tam', shaded: 'Taralı' };
    const solidStyleLbl = selectedSolids.length ? (solidStyleMap[selectedSolids[0].st || 'dashed'] || 'Kesikli') : '';

    const overlay = document.createElement('div');
    overlay.className = 'so-ink-sel-overlay';
    overlay.setAttribute('contenteditable', 'false');

    const box = document.createElement('div');
    box.className = 'so-ink-sel-box';
    box.style.left = leftPct + '%';
    box.style.top = topPct + '%';
    box.style.width = widthPct + '%';
    box.style.height = heightPct + '%';
    box.title = singleWidget
      ? 'Taşımak için sürükleyin · Düzenlemek için çift dokunun'
      : 'Taşımak için sürükleyin (parmak veya kalemle)';

    // Üst ortada saplı serbest döndürme tutamacı (↻) + canlı açı rozeti
    const rotStem = document.createElement('div');
    rotStem.className = 'so-sel-rot-stem';
    box.appendChild(rotStem);

    const rotHandle = document.createElement('div');
    rotHandle.className = 'so-sel-rot-handle';
    rotHandle.dataset.handle = 'rotate';
    rotHandle.title = 'Serbest döndür (15° mıknatıslanmalı · parmak veya kalemle)';
    rotHandle.textContent = '↻';
    box.appendChild(rotHandle);

    const angleBadge = document.createElement('div');
    angleBadge.className = 'so-sel-angle-badge';
    angleBadge.style.display = 'none';
    box.appendChild(angleBadge);

    const handleDefs = [
      { id: 'nw', title: 'Köşeden boyutlandır' },
      { id: 'n', title: 'Yukarı/aşağı dikine boyutlandır' },
      { id: 'ne', title: 'Köşeden boyutlandır' },
      { id: 'e', title: 'Sağa/sola enine boyutlandır' },
      { id: 'se', title: 'Köşeden boyutlandır' },
      { id: 's', title: 'Yukarı/aşağı dikine boyutlandır' },
      { id: 'sw', title: 'Köşeden boyutlandır' },
      { id: 'w', title: 'Sağa/sola enine boyutlandır' }
    ];
    handleDefs.forEach(({ id, title }) => {
      const h = document.createElement('div');
      const isEdge = id.length === 1;
      h.className = `so-sel-handle so-sel-${id}${isEdge ? ' so-sel-edge' : ''}`;
      h.dataset.handle = id;
      h.title = title;
      box.appendChild(h);
    });

    overlay.appendChild(box);
    stageEl.appendChild(overlay);

    // Kompakt yatay yüzer seçim kapsülü (document.body altında position:fixed — kırpılmaz)
    const bar = document.createElement('div');
    bar.id = 'soInkSelectionBar';
    bar.className = 'so-ink-sel-bar';
    bar.setAttribute('contenteditable', 'false');
    const isPtMode = Boolean(singleWidget && pendingGraphPointTarget && pendingGraphPointTarget.itemId === singleWidget.id);
    bar.innerHTML = `
      <span class="so-sel-count">${selectedItems.length}</span>
      ${singleWidget ? `<button type="button" class="so-sel-act active" data-sel-act="edit-widget" title="Grafik / Tablo parametrelerini düzenle">⚙️<span>Düzenle</span></button>` : ''}
      ${singleWidget && singleWidget.widget === 'graph2d' ? `<button type="button" class="so-sel-act ${isPtMode ? 'active' : ''}" data-sel-act="add-pt-2d" title="Grafik üstüne dokunarak doğrudan nokta ekle">📍<span>Nokta</span></button>` : ''}
      ${selectedTapes.length ? `<button type="button" class="so-sel-act" data-sel-act="toggle-tape" title="Seçili tekrar bantlarını aç veya kapat">👁️<span>${selectedTapes.every(t => t.open) ? 'Kapat' : 'Aç'}</span></button>` : ''}
      ${!singleWidget && !selectedTapes.length ? `<button type="button" class="so-sel-act" data-sel-act="complete" title="Açık uçları ve köşe boşluklarını otomatik kapat (Geri Alınabilir)">${SVG_ICONS.sparkle}<span>Tamamla</span></button>` : ''}
      ${selectedSolids.length ? `<button type="button" class="so-sel-act" data-sel-act="solid3d-style" title="3B Görünüm Stilini Değiştir (Kesikli → Tam → Taralı)">${SVG_ICONS.cube3d}<span>${solidStyleLbl}</span></button>` : ''}
      <button type="button" class="so-sel-act" data-sel-act="rot90" title="Seçimi 90° saat yönünde döndür (Geri Alınabilir)">↻<span>90°</span></button>
      <button type="button" class="so-sel-act" data-sel-act="flip-h" title="Yatay Aynala (Sol ↔ Sağ)">⇄</button>
      <button type="button" class="so-sel-act" data-sel-act="flip-v" title="Dikey Aynala (Üst ↕ Alt)">⇅</button>
      <button type="button" class="so-sel-act" data-sel-act="duplicate" title="Kopyala / Çoğalt">${SVG_ICONS.duplicate}<span>Çoğalt</span></button>
      ${!singleWidget && !selectedTapes.length ? `<button type="button" class="so-sel-act ${allDashed ? 'active' : ''}" data-sel-act="dash" title="Kesik / Düz çizgiye çevir">${SVG_ICONS.dashed}<span>Kesik</span></button>` : ''}
      <button type="button" class="so-sel-act ${selectionState.colorMenuOpen ? 'active' : ''}" data-sel-act="style" title="Renk veya Semantik Rol Değiştir">${SVG_ICONS.theme}<span>Renk/Rol</span></button>
      <button type="button" class="so-sel-act ${prefs.keepAspect ? 'active' : ''}" data-sel-act="aspect" title="${prefs.keepAspect ? 'Köşelerde Oran Kilidi Açık' : 'Köşelerde Serbest Boyutlandırma Açık'}">${prefs.keepAspect ? SVG_ICONS.lock : SVG_ICONS.unlock}</button>
      <button type="button" class="so-sel-act is-danger" data-sel-act="delete" title="Seçili Alanı Temizle">${SVG_ICONS.trash}</button>
    `;

    bar.addEventListener('pointerdown', e => e.stopPropagation());
    bar.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    bar.querySelectorAll('[data-sel-act]').forEach(btn => {
      bindSafeTap(btn, () => {
        const act = btn.dataset.selAct;
        if (act === 'edit-widget') openWidgetEditorForSelection();
        else if (act === 'add-pt-2d') toggleGraph2dPointModeForSelection();
        else if (act === 'toggle-tape') toggleSelectedTapes();
        else if (act === 'complete') completeSelectionShapes();
        else if (act === 'solid3d-style') cycleSolid3dStyleOnSelection();
        else if (act === 'rot90') rotateSelectionBy(90);
        else if (act === 'flip-h') flipSelectionAxis('x');
        else if (act === 'flip-v') flipSelectionAxis('y');
        else if (act === 'duplicate') duplicateSelection();
        else if (act === 'dash') toggleDashOnSelection();
        else if (act === 'style') {
          selectionState.colorMenuOpen = !selectionState.colorMenuOpen;
          renderSelectionOverlay();
        } else if (act === 'aspect') {
          prefs.keepAspect = !prefs.keepAspect;
          savePrefs();
          renderSelectionOverlay();
        } else if (act === 'delete') deleteSelection();
      });
    });
    document.body.appendChild(bar);

    if (selectionState.colorMenuOpen) {
      const stylePop = document.createElement('div');
      stylePop.id = 'soInkSelectionStylePopover';
      stylePop.className = 'so-sel-style-pop';
      stylePop.setAttribute('contenteditable', 'false');
      const filledSlots = customSlots.filter(Boolean);
      const swatchesHtml = QUICK_COLORS.map(c => {
        const disp = resolveDisplayColor(c.hex);
        return `<button type="button" class="so-ink-swatch" data-sel-color="${c.hex}" style="background:${disp};" title="${c.name}"></button>`;
      }).join('') + filledSlots.map(hex => {
        const disp = resolveDisplayColor(hex);
        return `<button type="button" class="so-ink-swatch" data-sel-color="${hex}" style="background:${disp};" title="Kişisel Renk (${hex})"></button>`;
      }).join('');

      const rolesHtml = SEMANTIC_ROLES.map(r => {
        const allThis = selectedItems.every(it => getItemRole(it) === r.id);
        return `<button type="button" class="so-sel-role-chip ${allThis ? 'active' : ''}" data-sel-role="${r.id}">${r.short}</button>`;
      }).join('');

      stylePop.innerHTML = `
        <div class="so-sel-style-row">
          <span class="so-sel-style-lbl">Renk:</span>
          <div class="so-sel-swatches">
            ${swatchesHtml}
            <label class="so-ink-color-picker-wrap so-sel-picker-mini" title="Özel Renk Seç">
              <input type="color" id="soSelCustomColor" value="${selectedItems[0]?.c || prefs.color}"/>
              <span>+</span>
            </label>
          </div>
        </div>
        <div class="so-sel-style-row">
          <span class="so-sel-style-lbl">Rol:</span>
          <div class="so-sel-roles">${rolesHtml}</div>
        </div>
      `;
      stylePop.addEventListener('pointerdown', e => e.stopPropagation());
      stylePop.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
      stylePop.querySelectorAll('[data-sel-color]').forEach(btn => {
        bindSafeTap(btn, () => applyColorToSelection(btn.dataset.selColor));
      });
      const customInp = stylePop.querySelector('#soSelCustomColor');
      if (customInp) {
        customInp.addEventListener('pointerdown', e => e.stopPropagation());
        customInp.addEventListener('change', (e) => applyColorToSelection(e.target.value));
      }
      stylePop.querySelectorAll('[data-sel-role]').forEach(btn => {
        bindSafeTap(btn, () => applyRoleToSelection(btn.dataset.selRole));
      });
      document.body.appendChild(stylePop);
    }

    repositionFloatingSelectionUi();

    // Kutu içinden sürükle -> Taşı; 8 tutamaçtan -> Boyutlandır; ↻ tutamacından -> Serbest Döndür
    // "Sadece Kalem" açık olsa bile parmakla da doğrudan çalışır!
    let boxLastTapTs = 0;
    box.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const rotHandleEl = e.target.closest('.so-sel-rot-handle');
      const handleEl = rotHandleEl || e.target.closest('.so-sel-handle');
      const startPt = getStageCoords(stageEl, doc, e.clientX, e.clientY);

      // 2D Grafik nokta ekleme modu aktifse doğrudan dokunulan koordinata nokta bırak
      if (!handleEl && singleWidget && pendingGraphPointTarget && pendingGraphPointTarget.itemId === singleWidget.id && window.soMathWidgets?.addPoint2dAtCanvasCoord) {
        const before = cloneItems(doc.items);
        const addedPt = window.soMathWidgets.addPoint2dAtCanvasCoord(singleWidget, startPt.x, startPt.y);
        if (addedPt) {
          pushHistory(selectionState.inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
          renderSvgIntoBlock(blockEl, doc);
          renderSelectionOverlay();
          schedulePersistBlock(blockEl);
          if (typeof window.showStudioToast === 'function') {
            window.showStudioToast(`📍 ${addedPt.lbl}(${addedPt.x}, ${addedPt.y}) noktası iz düşümüyle eklendi.`, null, null, 1800);
          }
        }
        return;
      }

      const origItems = cloneItems(doc.items);
      const startBounds = getSelectionBounds(doc, itemIds);
      if (!startBounds) return;

      const targetEl = handleEl || box;
      try { targetEl.setPointerCapture(e.pointerId); } catch (_) {}
      setInkActivityFlag(true);

      let moved = false;
      const handle = handleEl ? (handleEl.dataset.handle || handleEl.dataset.corner) : null;
      const isRotate = handle === 'rotate';
      const isHorzOnly = handle === 'e' || handle === 'w';
      const isVertOnly = handle === 'n' || handle === 's';
      const centerX = (startBounds.minX + startBounds.maxX) / 2;
      const centerY = (startBounds.minY + startBounds.maxY) / 2;
      const startRotAng = Math.atan2(startPt.y - centerY, startPt.x - centerX);
      const anchorX = handle
        ? (handle.includes('w') ? startBounds.maxX : (handle.includes('e') ? startBounds.minX : centerX))
        : startBounds.minX;
      const anchorY = handle
        ? (handle.includes('n') ? startBounds.maxY : (handle.includes('s') ? startBounds.minY : centerY))
        : startBounds.minY;

      const onMove = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        ev.preventDefault();
        ev.stopPropagation();
        const pt = getStageCoords(stageEl, doc, ev.clientX, ev.clientY);
        const dx = pt.x - startPt.x;
        const dy = pt.y - startPt.y;
        if (!moved && Math.hypot(dx, dy) < 2) return;
        moved = true;

        if (isRotate) {
          const curAng = Math.atan2(pt.y - centerY, pt.x - centerX);
          let deg = ((curAng - startRotAng) * 180) / Math.PI;
          const nearest15 = Math.round(deg / 15) * 15;
          const snapped = Math.abs(deg - nearest15) <= 3.5;
          if (snapped) deg = nearest15;
          doc.items = origItems.map(orig => itemIds.has(orig.id) ? rotateItemFromOrig(orig, centerX, centerY, deg) : orig);
          angleBadge.style.display = 'inline-flex';
          angleBadge.classList.toggle('is-snapped', snapped);
          angleBadge.textContent = `${Math.round(deg)}°`;
        } else if (!handle) {
          // Taşıma (clamped)
          const cdx = Math.max(-startBounds.minX, Math.min(doc.w - startBounds.maxX, dx));
          const cdy = Math.max(-startBounds.minY, Math.min(doc.h - startBounds.maxY, dy));
          doc.items = origItems.map(orig => {
            if (!itemIds.has(orig.id)) return orig;
            const c = JSON.parse(JSON.stringify(orig));
            translateItem(c, cdx, cdy);
            return c;
          });
        } else if (isHorzOnly) {
          const startDx = (handle === 'w' ? startBounds.minX : startBounds.maxX) - anchorX;
          const curDx = pt.x - anchorX;
          let sx = Math.abs(startDx) > 4 ? curDx / startDx : 1;
          sx = Math.max(0.15, Math.min(6, sx));
          doc.items = origItems.map(orig => itemIds.has(orig.id) ? scaleItemFromOrig(orig, anchorX, anchorY, sx, 1) : orig);
        } else if (isVertOnly) {
          const startDy = (handle === 'n' ? startBounds.minY : startBounds.maxY) - anchorY;
          const curDy = pt.y - anchorY;
          let sy = Math.abs(startDy) > 4 ? curDy / startDy : 1;
          sy = Math.max(0.15, Math.min(6, sy));
          doc.items = origItems.map(orig => itemIds.has(orig.id) ? scaleItemFromOrig(orig, anchorX, anchorY, 1, sy) : orig);
        } else {
          const startDx = (handle.includes('w') ? startBounds.minX : startBounds.maxX) - anchorX;
          const startDy = (handle.includes('n') ? startBounds.minY : startBounds.maxY) - anchorY;
          const curDx = pt.x - anchorX;
          const curDy = pt.y - anchorY;
          let sx = Math.abs(startDx) > 4 ? curDx / startDx : 1;
          let sy = Math.abs(startDy) > 4 ? curDy / startDy : 1;
          sx = Math.max(0.15, Math.min(6, sx));
          sy = Math.max(0.15, Math.min(6, sy));
          const keepAr = ev.shiftKey ? !prefs.keepAspect : prefs.keepAspect;
          if (keepAr) {
            const uni = Math.max(0.15, Math.min(6, (sx + sy) / 2));
            sx = uni;
            sy = uni;
          }
          doc.items = origItems.map(orig => itemIds.has(orig.id) ? scaleItemFromOrig(orig, anchorX, anchorY, sx, sy) : orig);
        }

        renderSvgIntoBlock(blockEl, doc);
        const nb = getSelectionBounds(doc, itemIds);
        if (nb) {
          box.style.left = ((nb.minX / doc.w) * 100) + '%';
          box.style.top = ((nb.minY / doc.h) * 100) + '%';
          box.style.width = ((nb.w / doc.w) * 100) + '%';
          box.style.height = ((nb.h / doc.h) * 100) + '%';
          repositionFloatingSelectionUi();
        }
      };

      const onEnd = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        targetEl.removeEventListener('pointermove', onMove);
        targetEl.removeEventListener('pointerup', onEnd);
        targetEl.removeEventListener('pointercancel', onEnd);
        try { targetEl.releasePointerCapture(e.pointerId); } catch (_) {}
        angleBadge.style.display = 'none';
        setInkActivityFlag(false);
        if (moved) {
          pushHistory(selectionState.inkId, {
            type: 'snapshot',
            before: origItems,
            after: cloneItems(doc.items)
          });
          schedulePersistBlock(blockEl);
          renderSelectionOverlay();
        } else if (!handle) {
          const now = Date.now();
          if (singleWidget && now - boxLastTapTs < 380) {
            boxLastTapTs = 0;
            openWidgetEditorForSelection();
          } else {
            boxLastTapTs = now;
          }
        }
      };

      targetEl.addEventListener('pointermove', onMove);
      targetEl.addEventListener('pointerup', onEnd);
      targetEl.addEventListener('pointercancel', onEnd);
    });
  }

  function rotateSelectionBy(deg) {
    if (!selectionState || !selectionState.itemIds.size) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const bounds = getSelectionBounds(doc, itemIds);
    if (!bounds) return;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const before = cloneItems(doc.items);
    doc.items = doc.items.map(it => itemIds.has(it.id) ? rotateItemFromOrig(it, cx, cy, deg) : it);
    pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
    renderSvgIntoBlock(blockEl, doc);
    renderSelectionOverlay();
    schedulePersistBlock(blockEl);
  }

  function flipSelectionAxis(axis) {
    if (!selectionState || !selectionState.itemIds.size) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const bounds = getSelectionBounds(doc, itemIds);
    if (!bounds) return;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const before = cloneItems(doc.items);
    doc.items.forEach(it => {
      if (itemIds.has(it.id)) flipItemInPlace(it, cx, cy, axis);
    });
    pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
    renderSvgIntoBlock(blockEl, doc);
    renderSelectionOverlay();
    schedulePersistBlock(blockEl);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(axis === 'x' ? '⇄ Yatay aynalandı.' : '⇅ Dikey aynalandı.', null, null, 1500);
    }
  }

  function toggleSelectedTapes() {
    if (!selectionState || !selectionState.itemIds.size) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const tapes = doc.items.filter(it => itemIds.has(it.id) && it.k === 'tape');
    if (!tapes.length) return;
    const before = cloneItems(doc.items);
    const nextOpen = !tapes.every(t => Boolean(t.open));
    tapes.forEach(t => { t.open = nextOpen; });
    pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
    renderSvgIntoBlock(blockEl, doc);
    renderSelectionOverlay();
    schedulePersistBlock(blockEl);
  }

  function openWidgetEditorForItem(blockEl, doc, item) {
    if (!blockEl || !doc || !item || item.k !== 'widget' || !window.soMathWidgets?.openEditor) return;
    const inkId = blockEl.getAttribute('data-ink-id');
    window.soMathWidgets.openEditor(item, (newCfg) => {
      const before = cloneItems(doc.items);
      const live = doc.items.find(it => it.id === item.id);
      if (!live) return;
      live.cfg = newCfg;
      pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
      renderSvgIntoBlock(blockEl, doc);
      if (selectionState && selectionState.blockEl === blockEl) renderSelectionOverlay();
      schedulePersistBlock(blockEl);
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast(`✓ ${window.soMathWidgets.getWidgetLabel(live)} güncellendi.`, null, null, 2000);
      }
    });
  }

  function openWidgetEditorForSelection() {
    if (!selectionState || selectionState.itemIds.size !== 1) return;
    const { blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const id = [...itemIds][0];
    const item = doc.items.find(it => it.id === id && it.k === 'widget');
    if (item) openWidgetEditorForItem(blockEl, doc, item);
  }

  function toggleGraph2dPointModeForSelection() {
    if (!selectionState || selectionState.itemIds.size !== 1) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const id = [...itemIds][0];
    if (pendingGraphPointTarget && pendingGraphPointTarget.itemId === id) {
      pendingGraphPointTarget = null;
    } else {
      pendingGraphPointTarget = { inkId, blockEl, itemId: id };
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('📍 Grafik üstüne dokunun: her dokunuş otomatik iz düşümlü nokta ekler.', null, null, 2600);
      }
    }
    renderSelectionOverlay();
  }

  function completeSelectionShapes() {
    if (!selectionState || !selectionState.itemIds.size || !window.soShapeSnap?.completeSelectedShapes) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const bounds = getSelectionBounds(doc, itemIds);
    if (!bounds) return;
    const before = cloneItems(doc.items);
    const res = window.soShapeSnap.completeSelectedShapes(
      doc.items,
      itemIds,
      bounds,
      decodeStrokePoints,
      (origItem, newPts) => {
        const rebuilt = encodePointsToStroke(
          newPts,
          origItem.t === 'fountain' ? 'ballpoint' : (origItem.t || 'ballpoint'),
          origItem.c || '#1e293b',
          Number(origItem.sw || 2.4),
          {
            preserveExact: true,
            rawSw: origItem.sw,
            rawOp: origItem.op != null ? origItem.op : 1,
            role: origItem.r || 's',
            dash: origItem.dash
          }
        );
        rebuilt.id = origItem.id;
        return rebuilt;
      }
    );
    if (!res || !res.changes) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Seçili çizimlerde kapatılacak açık uç veya köşe boşluğu bulunamadı.', null, null, 2200);
      }
      return;
    }
    doc.items = res.items;
    pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
    renderSvgIntoBlock(blockEl, doc);
    renderSelectionOverlay();
    schedulePersistBlock(blockEl);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(`✨ Şekil tamamlandı (${res.changes} köşe/boşluk kapatıldı · Geri Al destekli).`, null, null, 2400);
    }
  }

  function cycleSolid3dStyleOnSelection() {
    if (!selectionState || !selectionState.itemIds.size) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const solids = doc.items.filter(it => itemIds.has(it.id) && it.k === 'solid3d');
    if (!solids.length) return;
    const order = ['dashed', 'wire', 'shaded'];
    const labels = { dashed: 'Kesikli İskelet', wire: 'Tam İskelet', shaded: 'Taralı 3B' };
    const cur = solids[0].st || 'dashed';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    const before = cloneItems(doc.items);
    solids.forEach(s => { s.st = next; });
    prefs.solid3dStyle = next;
    savePrefs();
    pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
    renderSvgIntoBlock(blockEl, doc);
    renderSelectionOverlay();
    schedulePersistBlock(blockEl);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(`🧊 3B stil: ${labels[next]}`, null, null, 1800);
    }
  }

  function duplicateSelection() {
    if (!selectionState || !selectionState.itemIds.size) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const before = cloneItems(doc.items);
    const bounds = getSelectionBounds(doc, itemIds);
    const dx = bounds && bounds.maxX + 26 <= doc.w ? 24 : -24;
    const dy = bounds && bounds.maxY + 26 <= doc.h ? 24 : -24;
    const newIds = new Set();

    const clones = [];
    for (let i = 0; i < doc.items.length; i++) {
      if (!itemIds.has(doc.items[i].id)) continue;
      const copy = JSON.parse(JSON.stringify(doc.items[i]));
      copy.id = (copy.k === 'widget' ? 'w_' : copy.k === 'tape' ? 'tp_' : copy.k === 'solid3d' ? 's3_' : copy.k === 'math' ? 'm_' : copy.k === 'shape' ? 'g_' : 's_') + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
      translateItem(copy, dx, dy);
      clones.push(copy);
      newIds.add(copy.id);
    }
    if (!clones.length) return;
    doc.items.push(...clones);
    pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
    selectionState.itemIds = newIds;
    renderSvgIntoBlock(blockEl, doc);
    renderSelectionOverlay();
    schedulePersistBlock(blockEl);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(`📋 ${clones.length} öğe çoğaltıldı.`, null, null, 1800);
    }
  }

  function toggleDashOnSelection() {
    if (!selectionState || !selectionState.itemIds.size) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const before = cloneItems(doc.items);
    const selected = doc.items.filter(it => itemIds.has(it.id));
    if (!selected.length) return;
    const nextDash = !selected.every(it => Boolean(it.dash));
    selected.forEach(it => {
      if (nextDash) it.dash = 1;
      else delete it.dash;
    });
    pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
    renderSvgIntoBlock(blockEl, doc);
    renderSelectionOverlay();
    schedulePersistBlock(blockEl);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(nextDash ? '┄ Seçili çizgiler kesik çizgiye çevrildi.' : '─ Seçili çizgiler düz çizgiye çevrildi.', null, null, 1800);
    }
  }

  function applyColorToSelection(hex) {
    if (!selectionState || !selectionState.itemIds.size || !hex) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const before = cloneItems(doc.items);
    let count = 0;
    doc.items.forEach(it => {
      if (itemIds.has(it.id)) {
        it.c = hex;
        count++;
      }
    });
    if (!count) return;
    pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
    renderSvgIntoBlock(blockEl, doc);
    renderSelectionOverlay();
    schedulePersistBlock(blockEl);
  }

  function applyRoleToSelection(roleId) {
    if (!selectionState || !selectionState.itemIds.size) return;
    const roleDef = SEMANTIC_ROLES.find(r => r.id === roleId);
    if (!roleDef) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const before = cloneItems(doc.items);
    let count = 0;
    doc.items.forEach(it => {
      if (itemIds.has(it.id)) {
        it.r = roleId;
        count++;
      }
    });
    if (!count) return;
    pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
    renderSelectionOverlay();
    schedulePersistBlock(blockEl);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(`🏷️ ${count} öğeye "${roleDef.label}" rolü atandı.`, null, null, 2000);
    }
  }

  function deleteSelection() {
    if (!selectionState || !selectionState.itemIds.size) return;
    const { inkId, blockEl, itemIds } = selectionState;
    const doc = getDocForElement(blockEl);
    const before = cloneItems(doc.items);
    const next = doc.items.filter(it => !itemIds.has(it.id));
    if (next.length === doc.items.length) return;
    const removedCount = doc.items.length - next.length;
    doc.items = next;
    pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
    clearSelection();
    renderSvgIntoBlock(blockEl, doc);
    schedulePersistBlock(blockEl);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(`🗑️ ${removedCount} seçili öğe temizlendi.`, null, null, 1800);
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
      if (!scratchpadDoc) scratchpadDoc = makeNewDoc(680, 460, prefs.defaultTpl || 'grid');
      normalizeInkDoc(scratchpadDoc, 680, 460, prefs.defaultTpl || 'grid');
      docCache.set(inkId, scratchpadDoc);
      return scratchpadDoc;
    }
    if (!docCache.has(inkId)) {
      const w = Number(blockEl.getAttribute('data-ink-w') || 680);
      const h = Number(blockEl.getAttribute('data-ink-h') || 400);
      const tpl = blockEl.getAttribute('data-ink-tpl') || (isOverlayEl(blockEl) ? 'plain' : prefs.defaultTpl);
      const exp = blockEl.getAttribute('data-ink-expand') || null;
      const autoAttr = blockEl.getAttribute('data-ink-auto-expand');
      const autoExp = autoAttr === '0' ? false : (autoAttr === '1' ? true : null);
      docCache.set(inkId, makeNewDoc(w, h, tpl, exp, autoExp));
    }
    const d = docCache.get(inkId);
    normalizeInkDoc(d, 680, 400, prefs.defaultTpl || 'grid');
    return d;
  }

  function computeEffectiveStageWidth(blockEl, doc) {
    const scrollWrap = blockEl?.querySelector?.('.so-ink-scroll-wrap');
    const wrapW = (scrollWrap && scrollWrap.clientWidth > 60) ? Math.round(scrollWrap.clientWidth) : 680;
    return Math.max(Number(doc?.width || doc?.w) || 0, wrapW);
  }

  function applyStageDimensions(blockEl, stage, doc) {
    if (!stage || !doc || isOverlayEl(blockEl)) return;
    const effW = Math.min(12000, computeEffectiveStageWidth(blockEl, doc));
    const effH = Math.max(160, Math.min(12000, Math.round(Number(doc.height || doc.h) || 400)));
    doc.w = effW;
    doc.width = effW;
    doc.h = effH;
    doc.height = effH;
    stage.style.aspectRatio = '';
    stage.style.width = effW + 'px';
    stage.style.height = effH + 'px';
  }

  function updateBlockExpandUi(blockEl, doc) {
    if (!blockEl || isOverlayEl(blockEl)) return;
    const mode = getBlockExpandMode(blockEl, doc);
    const autoOn = getBlockAutoExpand(blockEl, doc);
    blockEl.setAttribute('data-ink-expand', mode);
    blockEl.setAttribute('data-ink-auto-expand', autoOn ? '1' : '0');
    const sel = blockEl.querySelector('.so-ink-expand-select');
    if (sel && sel.value !== mode) sel.value = mode;

    const autoBtn = blockEl.querySelector('.so-ink-auto-expand-btn');
    if (autoBtn) {
      const isLocked = mode === 'locked';
      autoBtn.disabled = isLocked;
      autoBtn.classList.toggle('active', !isLocked && autoOn);
      autoBtn.textContent = isLocked ? '🔒 Oto: Kilitli' : (autoOn ? '⚡ Oto Uzama: Açık' : '✋ Oto Uzama: Kapalı');
      autoBtn.title = isLocked
        ? 'Genişleme yönü kilitli olduğu için otomatik ve manuel genişleme kapalı'
        : (autoOn ? 'Kenara çizince otomatik uzar — kapatmak için dokunun (manuel + butonları açık kalır)' : 'Otomatik uzama kapalı — yalnız manuel + Aşağı / + Yana butonları büyütür');
    }

    const foot = blockEl.querySelector('.so-ink-block-foot');
    if (!foot) return;
    const allowDown = mode === 'down' || mode === 'both';
    const allowRight = mode === 'right' || mode === 'both';
    const downBtn = foot.querySelector('.so-ink-extend-down-btn');
    const rightBtn = foot.querySelector('.so-ink-extend-right-btn');
    const shrinkBtn = foot.querySelector('.so-ink-shrink-btn');
    const lockMsg = foot.querySelector('.so-ink-expand-locked-lbl');
    if (downBtn) downBtn.style.display = allowDown ? 'inline-flex' : 'none';
    if (rightBtn) rightBtn.style.display = allowRight ? 'inline-flex' : 'none';
    if (shrinkBtn) shrinkBtn.style.display = 'inline-flex';
    if (lockMsg) lockMsg.style.display = (!allowDown && !allowRight) ? 'inline-flex' : 'none';
  }

  function setBlockExpandMode(blockEl, mode) {
    if (!blockEl || isOverlayEl(blockEl)) return;
    const clean = sanitizeExpandMode(mode);
    const doc = getDocForElement(blockEl);
    doc.expand = clean;
    prefs.expandMode = clean;
    savePrefs();
    updateBlockExpandUi(blockEl, doc);
    schedulePersistBlock(blockEl);
    const def = EXPAND_MODES.find(m => m.id === clean);
    if (typeof window.showStudioToast === 'function' && def) {
      window.showStudioToast(`Genişleme yönü: ${def.label}`, null, null, 1800);
    }
  }

  function toggleBlockAutoExpand(blockEl) {
    if (!blockEl || isOverlayEl(blockEl)) return;
    const doc = getDocForElement(blockEl);
    if (getBlockExpandMode(blockEl, doc) === 'locked') return;
    const next = !getBlockAutoExpand(blockEl, doc);
    doc.autoExpand = next;
    prefs.autoExpand = next;
    savePrefs();
    updateBlockExpandUi(blockEl, doc);
    schedulePersistBlock(blockEl);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(
        next ? '⚡ Oto Uzama açıldı (kenara çizince tuval kendiliğinden büyür).' : '✋ Oto Uzama kapatıldı (yalnız manuel + Aşağı / + Yana butonları büyütür).',
        null, null, 2200
      );
    }
  }

  function renderSvgIntoBlock(blockEl, doc) {
    const stage = blockEl.querySelector('.so-ink-stage');
    if (!stage) return;
    const isOv = isOverlayEl(blockEl);
    const inkId = blockEl.getAttribute('data-ink-id') || 'ink';
    normalizeInkDoc(doc);
    if (!isOv) {
      applyStageDimensions(blockEl, stage, doc);
      blockEl.setAttribute('data-ink-w', String(doc.w));
      blockEl.setAttribute('data-ink-h', String(doc.h));
      blockEl.setAttribute('data-ink-tpl', doc.tpl || 'grid');
      if (doc.expand) blockEl.setAttribute('data-ink-expand', doc.expand);
      blockEl.setAttribute('data-ink-auto-expand', getBlockAutoExpand(blockEl, doc) ? '1' : '0');
    }
    const oldSvg = stage.querySelector('svg.so-ink-svg');
    const holder = document.createElement('div');
    holder.innerHTML = renderDocToSvgString(doc, { inkId, isOverlay: isOv });
    const newSvg = holder.firstElementChild;
    if (oldSvg) oldSvg.replaceWith(newSvg);
    else stage.insertBefore(newSvg, stage.firstChild);

    const tplBtn = blockEl.querySelector('.so-ink-tpl-btn');
    if (tplBtn) {
      const found = TEMPLATES.find(t => t.id === doc.tpl);
      tplBtn.textContent = (found ? found.label : 'Kareli') + ' ▾';
    }
    if (!isOv) updateBlockExpandUi(blockEl, doc);
  }

  function rerenderAllVisibleBlocksForTheme() {
    document.querySelectorAll('.so-ink-block, .so-ink-overlay').forEach(el => {
      if (el.querySelector('.so-ink-stage')) {
        const doc = getDocForElement(el);
        renderSvgIntoBlock(el, doc);
      }
    });
    refreshToolbarControls();
    if (selectionState) renderSelectionOverlay();
  }

  function buildBlockChrome(blockEl, doc) {
    if (blockEl.querySelector('.so-ink-stage')) return;
    const isOv = isOverlayEl(blockEl);
    const isSp = isScratchpadEl(blockEl);
    const inkId = blockEl.getAttribute('data-ink-id') || ('ink_' + Date.now());
    blockEl.setAttribute('data-ink-id', inkId);
    blockEl.setAttribute('contenteditable', 'false');
    normalizeInkDoc(doc);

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
    const expMode = getBlockExpandMode(blockEl, doc);
    const expandOptionsHtml = EXPAND_MODES.map(m =>
      `<option value="${m.id}"${m.id === expMode ? ' selected' : ''}>${m.label}</option>`
    ).join('');
    blockEl.innerHTML = '';

    const topBar = document.createElement('div');
    topBar.className = isSp ? 'so-ink-block-bar so-sp-mini-bar' : 'so-ink-block-bar';
    topBar.setAttribute('contenteditable', 'false');
    if (isSp) {
      topBar.innerHTML = `
        <span class="so-ink-block-badge">${SVG_ICONS.scratchpad}<span>Taslak Tuval</span></span>
        <div class="so-ink-block-bar-acts">
          <select class="so-ink-mini-btn so-ink-expand-select" title="Genişleme Yönü Kilidi">${expandOptionsHtml}</select>
          <button type="button" class="so-ink-mini-btn so-ink-auto-expand-btn" title="Otomatik genişlemeyi aç/kapat">⚡ Oto Uzama: Açık</button>
          <button type="button" class="so-ink-mini-btn so-ink-tpl-btn" title="Kağıt arka planını değiştir">${tplObj.label} ▾</button>
        </div>
      `;
      bindSafeTap(topBar.querySelector('.so-ink-tpl-btn'), () => cycleBlockTemplate(blockEl));
    } else {
      const isCollapsed = blockEl.getAttribute('data-ink-collapsed') === '1';
      topBar.innerHTML = `
        <div class="so-ink-bar-head">
          <button type="button" class="so-ink-collapse-btn" title="Çizim tuvalini daralt / genişlet" aria-expanded="${isCollapsed ? 'false' : 'true'}">${isCollapsed ? '▸' : '▾'}</button>
          <span class="so-ink-block-badge">${SVG_ICONS.ballpoint}<span>Çizim Tuvali</span></span>
          <button type="button" class="so-ink-collapsed-pill" title="Çizim tuvalini aç">Kapalı · Aç</button>
        </div>
        <div class="so-ink-block-bar-acts">
          <select class="so-ink-mini-btn so-ink-expand-select" title="Genişleme Yönü Kilidi">${expandOptionsHtml}</select>
          <button type="button" class="so-ink-mini-btn so-ink-auto-expand-btn" title="Otomatik genişlemeyi aç/kapat">⚡ Oto Uzama: Açık</button>
          <button type="button" class="so-ink-mini-btn so-ink-tpl-btn" title="Kağıt arka planını değiştir">${tplObj.label} ▾</button>
          <button type="button" class="so-ink-mini-btn so-ink-clear-btn" title="Bu tuvaldeki tüm çizimleri temizle">${SVG_ICONS.clear}<span>Temizle</span></button>
          <button type="button" class="so-ink-mini-btn so-ink-del-btn" title="Çizim tuvalini karttan sil">${SVG_ICONS.trash}<span>Sil</span></button>
        </div>
      `;
      bindSafeTap(topBar.querySelector('.so-ink-collapse-btn'), () => toggleInkBlockCollapsed(blockEl));
      bindSafeTap(topBar.querySelector('.so-ink-collapsed-pill'), () => toggleInkBlockCollapsed(blockEl));
      bindSafeTap(topBar.querySelector('.so-ink-tpl-btn'), () => cycleBlockTemplate(blockEl));
      bindSafeTap(topBar.querySelector('.so-ink-clear-btn'), () => clearInkBlock(blockEl));
      bindSafeTap(topBar.querySelector('.so-ink-del-btn'), () => deleteInkBlock(blockEl));
    }
    const expSel = topBar.querySelector('.so-ink-expand-select');
    if (expSel) {
      expSel.addEventListener('pointerdown', e => e.stopPropagation());
      expSel.addEventListener('change', (e) => setBlockExpandMode(blockEl, e.target.value));
    }
    bindSafeTap(topBar.querySelector('.so-ink-auto-expand-btn'), () => toggleBlockAutoExpand(blockEl));
    blockEl.appendChild(topBar);

    const scrollWrap = document.createElement('div');
    scrollWrap.className = 'so-ink-scroll-wrap';
    scrollWrap.setAttribute('contenteditable', 'false');

    const stage = document.createElement('div');
    stage.className = 'so-ink-stage';
    stage.setAttribute('contenteditable', 'false');
    scrollWrap.appendChild(stage);
    blockEl.appendChild(scrollWrap);
    applyStageDimensions(blockEl, stage, doc);

    const foot = document.createElement('div');
    foot.className = 'so-ink-block-foot';
    foot.setAttribute('contenteditable', 'false');
    foot.innerHTML = `
      <button type="button" class="so-ink-extend-btn so-ink-extend-down-btn" title="Çizim tuvalini aşağı doğru 280px uzat">+ Aşağı (+280px)</button>
      <button type="button" class="so-ink-extend-btn so-ink-extend-right-btn" title="Çizim tuvalini sağa doğru 320px genişlet">+ Yana (+320px)</button>
      <button type="button" class="so-ink-extend-btn so-ink-shrink-btn" title="Çizimleri kesmeden gereksiz sağ/alt boşluğu geri daralt (Geri Alınabilir)">↙️ Daralt</button>
      <span class="so-ink-expand-locked-lbl" style="display:none;">🔒 Genişleme kilitli</span>
    `;
    bindSafeTap(foot.querySelector('.so-ink-extend-down-btn'), () => extendCanvasHeight(blockEl, 280, false));
    bindSafeTap(foot.querySelector('.so-ink-extend-right-btn'), () => extendCanvasWidth(blockEl, 320, false));
    bindSafeTap(foot.querySelector('.so-ink-shrink-btn'), () => shrinkCanvasToFit(blockEl));
    blockEl.appendChild(foot);

    bindStageEvents(blockEl, stage);
    renderSvgIntoBlock(blockEl, doc);
  }

  function applyCollapsedUiToBlock(blockEl, collapsed) {
    if (!blockEl) return;
    if (collapsed) blockEl.setAttribute('data-ink-collapsed', '1');
    else blockEl.removeAttribute('data-ink-collapsed');
    const btn = blockEl.querySelector('.so-ink-collapse-btn');
    if (btn) {
      btn.textContent = collapsed ? '▸' : '▾';
      btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    }
  }

  function toggleInkBlockCollapsed(blockEl) {
    if (!blockEl || isOverlayEl(blockEl) || isScratchpadEl(blockEl)) return;
    const nowCollapsed = blockEl.getAttribute('data-ink-collapsed') !== '1';
    if (nowCollapsed && selectionState?.blockEl === blockEl) clearSelection();
    applyCollapsedUiToBlock(blockEl, nowCollapsed);
    const rowEl = blockEl.closest('.block-row');
    const containerEl = blockEl.closest('.card-content, .premise-text-area, .premise-media-area, .side-note-body');
    if (rowEl && containerEl) {
      syncHostContainerToModel(rowEl, containerEl);
    }
  }

  function extendCanvasHeight(blockEl, deltaPx = 280, isAuto = false) {
    if (!blockEl || isOverlayEl(blockEl)) return;
    const doc = getDocForElement(blockEl);
    if (getBlockExpandMode(blockEl, doc) === 'locked') return;
    const inkId = blockEl.getAttribute('data-ink-id');
    const prevW = Number(doc.width || doc.w || 680);
    const prevH = Number(doc.height || doc.h || 400);
    const nextH = Math.min(12000, Math.round(prevH + deltaPx));
    if (nextH === prevH) return;
    doc.h = nextH;
    doc.height = nextH;
    if (!isAuto && inkId) {
      pushHistory(inkId, { type: 'resize', before: { w: prevW, h: prevH }, after: { w: prevW, h: nextH } });
    }
    renderSvgIntoBlock(blockEl, doc);
    if (selectionState && selectionState.blockEl === blockEl) renderSelectionOverlay();
    schedulePersistBlock(blockEl);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(
        isAuto ? `↕️ Tuval alt sınıra ulaşıldı — otomatik +${deltaPx}px uzatıldı.` : `↕️ Çizim alanı aşağı +${deltaPx}px uzatıldı.`,
        null, null, 2000
      );
    }
  }

  function extendCanvasWidth(blockEl, deltaPx = 320, isAuto = false) {
    if (!blockEl || isOverlayEl(blockEl)) return;
    const doc = getDocForElement(blockEl);
    if (getBlockExpandMode(blockEl, doc) === 'locked') return;
    const inkId = blockEl.getAttribute('data-ink-id');
    const prevW = computeEffectiveStageWidth(blockEl, doc);
    const prevH = Number(doc.height || doc.h || 400);
    const nextW = Math.min(12000, Math.round(prevW + deltaPx));
    if (nextW === prevW) return;
    doc.w = nextW;
    doc.width = nextW;
    if (!isAuto && inkId) {
      pushHistory(inkId, { type: 'resize', before: { w: prevW, h: prevH }, after: { w: nextW, h: prevH } });
    }
    renderSvgIntoBlock(blockEl, doc);
    if (selectionState && selectionState.blockEl === blockEl) renderSelectionOverlay();
    schedulePersistBlock(blockEl);
    const wrap = blockEl.querySelector('.so-ink-scroll-wrap');
    if (wrap) {
      requestAnimationFrame(() => {
        const targetLeft = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
        wrap.scrollTo({ left: targetLeft, behavior: isAuto ? 'auto' : 'smooth' });
      });
    }
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(
        isAuto ? `↔️ Tuval sağ sınıra ulaşıldı — otomatik +${deltaPx}px genişletildi.` : `↔️ Çizim alanı yana +${deltaPx}px genişletildi (${nextW}px).`,
        null, null, 2000
      );
    }
  }

  function extendCanvasBoth(blockEl, deltaW = 320, deltaH = 240, isAuto = false) {
    if (!blockEl || isOverlayEl(blockEl)) return;
    const doc = getDocForElement(blockEl);
    if (getBlockExpandMode(blockEl, doc) === 'locked') return;
    const inkId = blockEl.getAttribute('data-ink-id');
    const prevW = computeEffectiveStageWidth(blockEl, doc);
    const prevH = Number(doc.height || doc.h || 400);
    const nextW = Math.min(12000, Math.round(prevW + deltaW));
    const nextH = Math.min(12000, Math.round(prevH + deltaH));
    doc.w = nextW;
    doc.width = nextW;
    doc.h = nextH;
    doc.height = nextH;
    if (!isAuto && inkId) {
      pushHistory(inkId, { type: 'resize', before: { w: prevW, h: prevH }, after: { w: nextW, h: nextH } });
    }
    renderSvgIntoBlock(blockEl, doc);
    if (selectionState && selectionState.blockEl === blockEl) renderSelectionOverlay();
    schedulePersistBlock(blockEl);
    const wrap = blockEl.querySelector('.so-ink-scroll-wrap');
    if (wrap) {
      requestAnimationFrame(() => {
        const targetLeft = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
        wrap.scrollTo({ left: targetLeft, behavior: isAuto ? 'auto' : 'smooth' });
      });
    }
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(
        isAuto ? `✥ Tuval hem aşağı (+${deltaH}px) hem yana (+${deltaW}px) otomatik genişletildi.` : `✥ Tuval iki yönde genişletildi.`,
        null, null, 2100
      );
    }
  }

  function shrinkCanvasToFit(blockEl) {
    if (!blockEl || isOverlayEl(blockEl)) return;
    const doc = getDocForElement(blockEl);
    const inkId = blockEl.getAttribute('data-ink-id');
    const scrollWrap = blockEl.querySelector('.so-ink-scroll-wrap');
    const curW = computeEffectiveStageWidth(blockEl, doc);
    const curH = Number(doc.height || doc.h || 400);
    const minW = Math.max((scrollWrap && scrollWrap.clientWidth > 60) ? Math.round(scrollWrap.clientWidth) : 680, 680);
    const minH = blockEl.closest('.independent-premise-box') ? 300 : 360;

    let maxX = 0;
    let maxY = 0;
    const items = Array.isArray(doc.items) ? doc.items : [];
    for (let i = 0; i < items.length; i++) {
      const b = getItemBounds(items[i]);
      if (!b) continue;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }

    const needW = Math.max(minW, Math.ceil(maxX + 60));
    const needH = Math.max(minH, Math.ceil(maxY + 60));
    const nextW = needW < curW ? needW : curW;
    const nextH = needH < curH ? needH : curH;

    if (nextW === curW && nextH === curH) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Tuval zaten çizimlere göre en sıkı boyutta.', null, null, 1800);
      }
      return;
    }

    doc.w = nextW;
    doc.width = nextW;
    doc.h = nextH;
    doc.height = nextH;
    if (inkId) {
      pushHistory(inkId, { type: 'resize', before: { w: curW, h: curH }, after: { w: nextW, h: nextH } });
    }
    renderSvgIntoBlock(blockEl, doc);
    if (selectionState && selectionState.blockEl === blockEl) renderSelectionOverlay();
    schedulePersistBlock(blockEl);
    if (scrollWrap && nextW <= minW) {
      scrollWrap.scrollTo({ left: 0, behavior: 'smooth' });
    }
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(`↙️ Boşluk toplandı: ${nextW}×${nextH}px (Geri Al destekli).`, null, null, 2000);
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
    if (!doc.items.length) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Tuval zaten boş.', null, null, 1500);
      }
      return;
    }
    const inkId = blockEl.getAttribute('data-ink-id');
    const doClear = () => {
      if (selectionState && selectionState.blockEl === blockEl) clearSelection();
      pushHistory(inkId, { type: 'snapshot', before: cloneItems(doc.items), after: [] });
      doc.items = [];
      renderSvgIntoBlock(blockEl, doc);
      persistBlockNow(blockEl);
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Tuval temizlendi (Geri Al ile geri getirilebilir).', null, null, 2200);
      }
    };
    if (typeof window.openContextualConfirm === 'function') {
      window.openContextualConfirm(
        'Bu çizim alanındaki tüm çizimler temizlensin mi? (Geri Al ile geri getirilebilir)',
        {
          confirmText: 'Temizle',
          danger: true,
          anchorEl: blockEl.querySelector('.so-ink-clear-btn') || blockEl,
          onConfirm: doClear
        }
      );
    } else {
      doClear();
    }
  }

  function deleteInkBlock(blockEl) {
    const doDelete = () => {
      if (selectionState && selectionState.blockEl === blockEl) clearSelection();
      const parentCard = blockEl.closest('.block-row');
      const inkId = blockEl.getAttribute('data-ink-id');
      if (saveTimers.has(inkId)) {
        clearTimeout(saveTimers.get(inkId));
        saveTimers.delete(inkId);
      }
      if (activeInkId === inkId) activeInkId = null;
      if (typeof window.pushUndo === 'function') window.pushUndo('active');
      docCache.delete(inkId);
      historyMap.delete(inkId);
      const containerRef = blockEl.closest('.card-content, .premise-text-area, .premise-media-area, .side-note-body');
      blockEl.remove();
      if (parentCard && containerRef) {
        syncHostContainerToModel(parentCard, containerRef);
      }
      refreshToolbarControls();
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Çizim tuvali karttan kaldırıldı.', null, null, 2200);
      }
    };
    if (typeof window.openContextualConfirm === 'function') {
      window.openContextualConfirm(
        'Bu çizim tuvali karttan tamamen kaldırılsın mı?',
        {
          confirmText: 'Tuvali Sil',
          danger: true,
          anchorEl: blockEl.querySelector('.so-ink-del-btn') || blockEl,
          onConfirm: doDelete
        }
      );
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
    doc.width = doc.w;
    doc.height = doc.h;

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
     5. AVUÇ İÇİ REDDİ (PALM REJECTION) & POINTER ÇİZİM / SEÇİM / ∑ YERLEŞTİRME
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
    const dispColor = resolveDisplayColor(color, { isHighlighter: tool === 'highlighter' });
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = dispColor;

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

  function drawSelectionMarqueeOnCanvas(ctx, mode, pts, scaleX, scaleY) {
    if (!ctx || !pts.length) return;
    clearSingletonCanvas();
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.strokeStyle = '#2563eb';
    ctx.fillStyle = 'rgba(37, 99, 235, 0.10)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    if (mode === 'rect') {
      const a = pts[0], b = pts[pts.length - 1];
      const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
      const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
      ctx.rect(x, y, w, h);
    } else {
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      if (pts.length > 2) ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawTapePreviewOnCanvas(ctx, p0, p1, color, scaleX, scaleY) {
    if (!ctx) return;
    clearSingletonCanvas();
    const x = Math.min(p0.x, p1.x);
    const w = Math.max(24, Math.abs(p1.x - p0.x));
    const dy = Math.abs(p1.y - p0.y);
    const h = dy < 16 ? 34 : Math.max(22, dy);
    const y = dy < 16 ? Math.max(2, (p0.y + p1.y) / 2 - h / 2) : Math.min(p0.y, p1.y);
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.fillStyle = resolveDisplayColor(color || '#f59e0b');
    ctx.globalAlpha = 0.78;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  function drawMathPlacementPreview(ctx, stampSpec, p0, p1, color, sw, scaleX, scaleY) {
    if (!ctx || !stampSpec) return;
    clearSingletonCanvas();
    const x = Math.min(p0.x, p1.x);
    const y = Math.min(p0.y, p1.y);
    const minW = stampSpec.kind === 'widget' ? 120 : 36;
    const minH = stampSpec.kind === 'widget' ? 80 : (stampSpec.kind === 'solid3d' ? 36 : 24);
    const w = Math.max(minW, Math.abs(p1.x - p0.x));
    const h = Math.max(minH, Math.abs(p1.y - p0.y));
    // Kılavuz çerçevesi
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.55)';
    ctx.fillStyle = 'rgba(37, 99, 235, 0.06)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 4]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
    if (stampSpec.kind === 'widget' && window.soMathWidgets) {
      const tempW = window.soMathWidgets.createWidget(stampSpec.sym, x + w / 2, y + h / 2, color, sw, [x, y, w, h], { rawMode: Boolean(stampSpec.rawMode) });
      window.soMathWidgets.drawWidgetPreviewOnCanvas(ctx, tempW, scaleX, scaleY, resolveDisplayColor(color));
      return;
    }
    if (!window.soShapeSnap) return;
    const tempStamp = stampSpec.kind === 'solid3d'
      ? window.soShapeSnap.createSolid3d(stampSpec.sym, x + w / 2, y + h / 2, color, sw, [x, y, w, h], stampSpec.style || prefs.solid3dStyle || 'dashed')
      : window.soShapeSnap.createMathStamp(stampSpec.sym, x + w / 2, y + h / 2, color, sw, [x, y, w, h]);
    window.soShapeSnap.drawShapePreviewOnCanvas(ctx, tempStamp, scaleX, scaleY, resolveDisplayColor(color));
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

    const onTouchPrevent = (e) => {
      if (!canDrawOnStage(blockEl)) return;
      if (e.target.closest('.so-ink-sel-bar')) return;
      const touches = e.touches || [];
      const changed = e.changedTouches || [];
      // Seçili öğe kutusu, 8 tutamaç ve ↻ döndürme kolu her zaman parmakla çalışsın
      if (e.target.closest('.so-ink-sel-box, .so-sel-handle, .so-sel-rot-handle')) {
        if (touches.length === 1) e.preventDefault();
        return;
      }
      const isSelectTool = !pendingMathStamp && prefs.tool === 'select';
      // Dokunarak çizim veya Seçim (Kement/Alan) aracında tek parmak etkileşimi aktif, 2 parmak kaydırır
      if (prefs.inputMode === 'touch-draw' || isSelectTool) {
        if (touches.length === 1) {
          e.preventDefault();
        } else if (touches.length >= 2 && activeStroke && activeStroke.pointerType === 'touch') {
          if (activeStroke.points.length <= 5 && activeStroke.pathLen < 16) {
            abortActiveStroke();
          }
        }
        return;
      }
      // Sadece Kalem (Çizim/Silgi/Yapı/Bant): parmak preventDefault() çağırmaz, yalnız stylus engeller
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
        if (hasStylus) e.preventDefault();
      }
    };

    stageEl.addEventListener('touchstart', onTouchPrevent, { passive: false });
    stageEl.addEventListener('touchmove', onTouchPrevent, { passive: false });

    // Masaüstünde veya hover destekli kalemde silgi halkasını canlı göster
    stageEl.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && prefs.inputMode === 'pen-only') return;
      if (prefs.tool === 'eraser' && !activeStroke && canDrawOnStage(blockEl)) {
        const doc = getDocForElement(blockEl);
        showEraserRingAt(stageEl, doc, e.clientX, e.clientY);
      }
    });
    stageEl.addEventListener('pointerleave', () => {
      if (!activeStroke) hideEraserRing(stageEl);
    });

    stageEl.addEventListener('pointerdown', (e) => {
      if (!canDrawOnStage(blockEl)) return;
      if (e.target.closest('.so-ink-sel-box')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.isPrimary === false) return;

      const inkIdPre = blockEl.getAttribute('data-ink-id');
      const docPre = getDocForElement(blockEl);
      const ptPre = getStageCoords(stageEl, docPre, e.clientX, e.clientY);

      // 📖 Oku / ⌨️ Metin modunda Tekrar Bandına dokununca (parmak veya kalemle) anında aç/kapa (Kalem moduna geçmeden!)
      if (!isScratchpadEl(blockEl) && !document.body.classList.contains('ink-mode')) {
        const itemsPre = docPre.items || [];
        for (let i = itemsPre.length - 1; i >= 0; i--) {
          if (itemsPre[i].k === 'tape' && hitTestTape(itemsPre[i], ptPre.x, ptPre.y, 6)) {
            e.preventDefault();
            e.stopPropagation();
            const before = cloneItems(docPre.items);
            itemsPre[i].open = !itemsPre[i].open;
            if (inkIdPre) pushHistory(inkIdPre, { type: 'snapshot', before, after: cloneItems(docPre.items) });
            renderSvgIntoBlock(blockEl, docPre);
            schedulePersistBlock(blockEl);
            return;
          }
        }
      }

      const isSelectTool = !pendingMathStamp && prefs.tool === 'select';
      if (e.pointerType === 'touch' && prefs.inputMode === 'pen-only' && !isSelectTool) return;

      if (!isScratchpadEl(blockEl) && !document.body.classList.contains('ink-mode')) {
        if (typeof window.setStudioMode === 'function') {
          window.setStudioMode('ink', { silent: true });
        }
      }

      e.stopPropagation();
      if (e.pointerType === 'pen' || prefs.inputMode === 'touch-draw' || isSelectTool) {
        e.preventDefault();
      }

      closeInkPopovers();
      clearSelection();

      const inkId = blockEl.getAttribute('data-ink-id');
      const doc = getDocForElement(blockEl);
      activeInkId = inkId;
      highlightActiveBlock(blockEl);

      const pt = getStageCoords(stageEl, doc, e.clientX, e.clientY);
      pt.t = e.timeStamp || performance.now();

      // Çift dokunuşla Grafik / Tablo düzenleyiciyi doğrudan aç (Seçim modundayken veya widget üstünde)
      const tapNow = Date.now();
      const isDoubleTap = lastStageTapInfo.inkId === inkId &&
        (tapNow - lastStageTapInfo.time) < 360 &&
        Math.hypot(pt.x - lastStageTapInfo.x, pt.y - lastStageTapInfo.y) < 26;
      lastStageTapInfo = { time: tapNow, x: pt.x, y: pt.y, inkId };
      if (isDoubleTap && !pendingMathStamp && (prefs.tool === 'select' || prefs.tool === 'tape')) {
        const items = doc.items || [];
        for (let i = items.length - 1; i >= 0; i--) {
          if (items[i].k === 'widget' && hitTestItem(items[i], pt.x, pt.y, 10)) {
            lastStageTapInfo.time = 0;
            openWidgetEditorForItem(blockEl, doc, items[i]);
            return;
          }
        }
      }

      // 1) ∑ Yapı / 🧊 3B Cisim / 📊 Grafik & Tablo Etkileşimli Yerleştirme Modu
      if (pendingMathStamp && (pendingMathStamp.kind === 'widget' ? window.soMathWidgets : window.soShapeSnap)) {
        try { stageEl.setPointerCapture(e.pointerId); } catch (_) {}
        setInkActivityFlag(true);
        const attached = attachSingletonCanvas(stageEl, doc);
        const spec = typeof pendingMathStamp === 'string'
          ? { kind: 'math', sym: pendingMathStamp }
          : { ...pendingMathStamp };
        const placeColor = spec.kind === 'widget'
          ? (themeDraft?.roles?.g?.color || '#0284c7')
          : (prefs.color || '#1e293b');
        activeStroke = {
          mode: 'place-math',
          stampSpec: spec,
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          blockEl,
          stageEl,
          doc,
          inkId,
          color: placeColor,
          baseSw: Math.max(1.8, prefs.width || 2.4),
          scaleX: attached.scaleX,
          scaleY: attached.scaleY,
          ctx: attached.ctx,
          points: [pt],
          pathLen: 0
        };
        return;
      }

      // 1.5) 🎞️ Tekrar Bandı (Tape) Aracı: sürükleyerek kapatma şeridi koy veya mevcut banda dokunup aç/kapa
      if (prefs.tool === 'tape') {
        try { stageEl.setPointerCapture(e.pointerId); } catch (_) {}
        setInkActivityFlag(true);
        const attached = attachSingletonCanvas(stageEl, doc);
        const tapeColor = (prefs.color && prefs.color !== '#1e293b') ? prefs.color : '#f59e0b';
        activeStroke = {
          mode: 'place-tape',
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          blockEl,
          stageEl,
          doc,
          inkId,
          color: tapeColor,
          scaleX: attached.scaleX,
          scaleY: attached.scaleY,
          ctx: attached.ctx,
          points: [pt],
          pathLen: 0
        };
        return;
      }

      // 2) Akıllı Seçim / Kement Modu
      if (prefs.tool === 'select') {
        try { stageEl.setPointerCapture(e.pointerId); } catch (_) {}
        setInkActivityFlag(true);
        const attached = attachSingletonCanvas(stageEl, doc);
        activeStroke = {
          mode: 'select-marquee',
          selectMode: prefs.selectMode || 'lasso',
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          blockEl,
          stageEl,
          doc,
          inkId,
          scaleX: attached.scaleX,
          scaleY: attached.scaleY,
          ctx: attached.ctx,
          points: [pt],
          pathLen: 0
        };
        return;
      }

      // 3) Görünür Alan / Vuruş Silgisi Modu
      if (prefs.tool === 'eraser') {
        try { stageEl.setPointerCapture(e.pointerId); } catch (_) {}
        setInkActivityFlag(true);
        showEraserRingAt(stageEl, doc, e.clientX, e.clientY);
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

      // 4) Yumuşak 480 KB sınırı kontrolü (çizim için)
      if (!isScratchpadEl(blockEl) && JSON.stringify(doc).length > 480000) {
        if (typeof window.showStudioToast === 'function') {
          window.showStudioToast('⚠️ Bu çizim bloğu boyut sınırına ulaştı; lütfen karta yeni bir çizim bloğu ekleyin.', null, null, 4500);
        }
        return;
      }

      try { stageEl.setPointerCapture(e.pointerId); } catch (_) {}
      setInkActivityFlag(true);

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
        maxX: pt.x,
        maxY: pt.y,
        prevWRef: { w: baseSw },
        holdTimer: null,
        holdAnchor: pt,
        snappedItem: null
      };

      drawIncrementalSegment(attached.ctx, tool, color, baseSw, pt, { x: pt.x + 0.05, y: pt.y + 0.05, t: pt.t + 1 }, attached.scaleX, attached.scaleY, activeStroke.prevWRef);
    });

    stageEl.addEventListener('pointermove', (e) => {
      if (!activeStroke || activeStroke.pointerId !== e.pointerId || activeStroke.stageEl !== stageEl) return;
      e.stopPropagation();

      if (activeStroke.mode === 'erase') {
        showEraserRingAt(stageEl, activeStroke.doc, e.clientX, e.clientY);
      }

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
        if (activeStroke.maxX != null && pt.x > activeStroke.maxX) activeStroke.maxX = pt.x;
        if (activeStroke.maxY != null && pt.y > activeStroke.maxY) activeStroke.maxY = pt.y;

        if (activeStroke.mode === 'place-tape') {
          drawTapePreviewOnCanvas(
            activeStroke.ctx,
            activeStroke.points[0],
            pt,
            activeStroke.color,
            activeStroke.scaleX,
            activeStroke.scaleY
          );
          continue;
        }

        if (activeStroke.mode === 'place-math') {
          drawMathPlacementPreview(
            activeStroke.ctx,
            activeStroke.stampSpec,
            activeStroke.points[0],
            pt,
            activeStroke.color,
            activeStroke.baseSw,
            activeStroke.scaleX,
            activeStroke.scaleY
          );
          continue;
        }

        if (activeStroke.mode === 'select-marquee') {
          drawSelectionMarqueeOnCanvas(activeStroke.ctx, activeStroke.selectMode, activeStroke.points, activeStroke.scaleX, activeStroke.scaleY);
          continue;
        }

        if (activeStroke.mode === 'erase') {
          // Hızlı silme hareketinde atlama olmaması için ara adımla tara
          const r = getEraserDocRadius();
          const steps = Math.max(1, Math.ceil(stepDist / Math.max(4, r * 0.55)));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            applyEraserAtPoint(
              activeStroke.blockEl,
              activeStroke.doc,
              prev.x + (pt.x - prev.x) * t,
              prev.y + (pt.y - prev.y) * t,
              activeStroke.eraseBatch
            );
          }
          continue;
        }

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

        // Hold-to-Snap (~400ms durgunluk takibi)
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
              recognized.r = 's'; // Şekiller otomatik Semantik 's' rolü alır
              recognized.c = strokeRef.color;
              recognized.sw = strokeRef.tool === 'marker' ? round1(strokeRef.baseSw * 2.15) : strokeRef.baseSw;
              recognized.op = strokeRef.tool === 'pencil' ? 0.68 : 1;
              strokeRef.snappedItem = recognized;
              clearSingletonCanvas();
              window.soShapeSnap.drawShapePreviewOnCanvas(
                strokeRef.ctx,
                recognized,
                strokeRef.scaleX,
                strokeRef.scaleY,
                resolveDisplayColor(recognized.c)
              );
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
        hideEraserRing(stageEl);
        if (st.eraseBatch.dirty && st.eraseBatch.beforeSnapshot) {
          pushHistory(st.inkId, {
            type: 'snapshot',
            before: st.eraseBatch.beforeSnapshot,
            after: cloneItems(st.doc.items)
          });
          schedulePersistBlock(st.blockEl);
        }
        setInkActivityFlag(false);
        return;
      }

      clearSingletonCanvas();
      scheduleCanvasSleep();
      setInkActivityFlag(false);

      if (st.mode === 'place-tape') {
        if (isCancel) return;
        const p0 = st.points[0];
        const pLast = st.points[st.points.length - 1];
        const dragDist = Math.hypot(pLast.x - p0.x, pLast.y - p0.y);
        if (dragDist < 10) {
          // Kısa dokunuş: mevcut banda dokunulduysa aç/kapa
          const items = st.doc.items || [];
          for (let i = items.length - 1; i >= 0; i--) {
            if (items[i].k === 'tape' && hitTestTape(items[i], p0.x, p0.y, 8)) {
              const before = cloneItems(st.doc.items);
              items[i].open = !items[i].open;
              pushHistory(st.inkId, { type: 'snapshot', before, after: cloneItems(st.doc.items) });
              renderSvgIntoBlock(st.blockEl, st.doc);
              schedulePersistBlock(st.blockEl);
              return;
            }
          }
          // Boş alana dokunulduysa standart tek satırlık tekrar bandı yerleştir
          const tw = 160, th = 34;
          const tx = round1(Math.max(4, Math.min(st.doc.w - tw - 4, p0.x - tw / 2)));
          const ty = round1(Math.max(4, Math.min(st.doc.h - th - 4, p0.y - th / 2)));
          const tapeItem = {
            id: 'tp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
            k: 'tape',
            c: st.color || '#f59e0b',
            box: [tx, ty, tw, th],
            open: false
          };
          st.doc.items.push(tapeItem);
          pushHistory(st.inkId, { type: 'add', item: tapeItem });
          renderSvgIntoBlock(st.blockEl, st.doc);
          schedulePersistBlock(st.blockEl);
          return;
        }
        const bx = round1(Math.min(p0.x, pLast.x));
        const bw = round1(Math.max(28, Math.abs(pLast.x - p0.x)));
        const dy = Math.abs(pLast.y - p0.y);
        const bh = round1(dy < 16 ? 34 : Math.max(22, dy));
        const by = round1(dy < 16 ? Math.max(2, (p0.y + pLast.y) / 2 - bh / 2) : Math.min(p0.y, pLast.y));
        const tapeItem = {
          id: 'tp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
          k: 'tape',
          c: st.color || '#f59e0b',
          box: [bx, by, bw, bh],
          open: false
        };
        st.doc.items.push(tapeItem);
        pushHistory(st.inkId, { type: 'add', item: tapeItem });
        renderSvgIntoBlock(st.blockEl, st.doc);
        schedulePersistBlock(st.blockEl);
        if (typeof window.showStudioToast === 'function') {
          window.showStudioToast('🎞️ Tekrar bandı eklendi (📖 Oku modunda veya bant aracıyla dokunup aç/kapa).', null, null, 2200);
        }
        return;
      }

      if (st.mode === 'place-math') {
        if (isCancel) return;
        const spec = st.stampSpec || { kind: 'math', sym: st.sym };
        const p0 = st.points[0];
        const pLast = st.points[st.points.length - 1];
        const dragDist = Math.hypot(pLast.x - p0.x, pLast.y - p0.y);
        let stamp;
        if (spec.kind === 'widget' && window.soMathWidgets) {
          if (dragDist >= 18) {
            const bx = Math.min(p0.x, pLast.x);
            const by = Math.min(p0.y, pLast.y);
            const bw = Math.max(140, Math.abs(pLast.x - p0.x));
            const bh = Math.max(100, Math.abs(pLast.y - p0.y));
            stamp = window.soMathWidgets.createWidget(spec.sym, bx + bw / 2, by + bh / 2, st.color, st.baseSw, [bx, by, bw, bh], { rawMode: Boolean(spec.rawMode) });
          } else {
            const list = window.soMathWidgets.WIDGET_LIST || [];
            const def = list.find(w => w.widget === spec.sym && w.rawMode === Boolean(spec.rawMode)) || { w: 340, h: 240 };
            const bx = Math.max(8, Math.min(Math.max(8, st.doc.w - def.w - 8), p0.x - def.w / 2));
            const by = Math.max(8, Math.min(Math.max(8, st.doc.h - def.h - 8), p0.y - def.h / 2));
            stamp = window.soMathWidgets.createWidget(spec.sym, p0.x, p0.y, st.color, st.baseSw, [bx, by, def.w, def.h], { rawMode: Boolean(spec.rawMode) });
          }
          st.doc.items.push(stamp);
          pushHistory(st.inkId, { type: 'add', item: stamp });
          cancelMathPlacement(true);
          renderSvgIntoBlock(st.blockEl, st.doc);
          selectionState = { inkId: st.inkId, blockEl: st.blockEl, itemIds: new Set([stamp.id]), colorMenuOpen: false };
          renderSelectionOverlay();
          schedulePersistBlock(st.blockEl);
          if (typeof window.showStudioToast === 'function') {
            window.showStudioToast(`📊 ${window.soMathWidgets.getWidgetLabel(stamp)} eklendi (çift dokun veya ⚙️ Düzenle ile özelleştirin).`, null, null, 2800);
          }
          return;
        }
        if (dragDist >= 14) {
          const bx = Math.min(p0.x, pLast.x);
          const by = Math.min(p0.y, pLast.y);
          const bw = Math.max(36, Math.abs(pLast.x - p0.x));
          const bh = Math.max(spec.kind === 'solid3d' ? 36 : 24, Math.abs(pLast.y - p0.y));
          stamp = spec.kind === 'solid3d'
            ? window.soShapeSnap.createSolid3d(spec.sym, bx + bw / 2, by + bh / 2, st.color, st.baseSw, [bx, by, bw, bh], spec.style || prefs.solid3dStyle || 'dashed')
            : window.soShapeSnap.createMathStamp(spec.sym, bx + bw / 2, by + bh / 2, st.color, st.baseSw, [bx, by, bw, bh]);
        } else {
          const list = spec.kind === 'solid3d'
            ? (window.soShapeSnap.SOLID3D_LIST || [])
            : (window.soShapeSnap.MATH_STAMP_LIST || []);
          const def = spec.kind === 'solid3d'
            ? (list.find(m => m.sh === spec.sym) || { w: 160, h: 160 })
            : (list.find(m => m.sym === spec.sym) || { w: 180, h: 120 });
          const bx = Math.max(8, Math.min(st.doc.w - def.w - 8, p0.x - def.w / 2));
          const by = Math.max(8, Math.min(st.doc.h - def.h - 8, p0.y - def.h / 2));
          stamp = spec.kind === 'solid3d'
            ? window.soShapeSnap.createSolid3d(spec.sym, p0.x, p0.y, st.color, st.baseSw, [bx, by, def.w, def.h], spec.style || prefs.solid3dStyle || 'dashed')
            : window.soShapeSnap.createMathStamp(spec.sym, p0.x, p0.y, st.color, st.baseSw, [bx, by, def.w, def.h]);
        }
        st.doc.items.push(stamp);
        pushHistory(st.inkId, { type: 'add', item: stamp });
        cancelMathPlacement(true);
        renderSvgIntoBlock(st.blockEl, st.doc);
        schedulePersistBlock(st.blockEl);
        if (typeof window.showStudioToast === 'function') {
          const icon = spec.kind === 'solid3d' ? '🧊' : '∑';
          window.showStudioToast(`${icon} ${window.soShapeSnap.getShapeLabel(stamp)} yerleştirildi (8 tutamaçla boyutlandırılabilir, parça silgiyle kesilebilir).`, null, null, 2500);
        }
        return;
      }

      if (st.mode === 'select-marquee') {
        if (isCancel) return;
        const matchedIds = new Set();
        const filterMode = prefs.selectFilter || 'all';
        const items = st.doc.items || [];
        const p0 = st.points[0];

        if (st.pathLen < 10) {
          // Tek dokunuşla en üstteki uygun öğeyi seç
          for (let i = items.length - 1; i >= 0; i--) {
            if (!matchesSelectionFilter(items[i], filterMode)) continue;
            if (hitTestItem(items[i], p0.x, p0.y, 14)) {
              matchedIds.add(items[i].id);
              break;
            }
          }
        } else if (st.selectMode === 'rect') {
          const pLast = st.points[st.points.length - 1];
          const rx1 = Math.min(p0.x, pLast.x), ry1 = Math.min(p0.y, pLast.y);
          const rx2 = Math.max(p0.x, pLast.x), ry2 = Math.max(p0.y, pLast.y);
          for (let i = 0; i < items.length; i++) {
            if (!matchesSelectionFilter(items[i], filterMode)) continue;
            if (itemIntersectsRect(items[i], rx1, ry1, rx2, ry2)) matchedIds.add(items[i].id);
          }
        } else {
          // Serbest Kement (polygon)
          const poly = st.points;
          for (let i = 0; i < items.length; i++) {
            if (!matchesSelectionFilter(items[i], filterMode)) continue;
            if (itemIntersectsLasso(items[i], poly)) matchedIds.add(items[i].id);
          }
        }

        if (matchedIds.size) {
          selectionState = { inkId: st.inkId, blockEl: st.blockEl, itemIds: matchedIds, colorMenuOpen: false };
          renderSelectionOverlay();
        } else {
          clearSelection();
        }
        return;
      }

      // pointercancel koruması (draw)
      if (isCancel && (st.points.length <= 3 || st.pathLen < 8 || st.pointerType !== 'pen')) {
        return;
      }

      const rawItem = encodePointsToStroke(st.points, st.tool, st.color, st.baseSw);
      if (st.snappedItem) {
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

      const expMode = getBlockExpandMode(st.blockEl, st.doc);
      const autoOn = getBlockAutoExpand(st.blockEl, st.doc);
      const canDown = !isOverlayEl(st.blockEl) && autoOn && (expMode === 'down' || expMode === 'both');
      const canRight = !isOverlayEl(st.blockEl) && autoOn && (expMode === 'right' || expMode === 'both');
      const needDown = canDown && st.maxY >= st.doc.h * 0.85;
      const needRight = canRight && st.maxX >= st.doc.w * 0.85;

      if (needDown && needRight) {
        extendCanvasBoth(st.blockEl, 320, 240, true);
      } else if (needDown) {
        extendCanvasHeight(st.blockEl, 240, true);
      } else if (needRight) {
        extendCanvasWidth(st.blockEl, 320, true);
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
    if (activeStroke.mode === 'erase') hideEraserRing(activeStroke.stageEl);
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
     6. 2 KADEMELİ GERİ AL / YİNELE (HOLD-TO-SNAP & DERİN SNAPSHOT UYUMLU)
     ======================================================================== */
  function undoInk(targetInkId = null) {
    const inkId = targetInkId || (scratchpadOpen ? 'so_scratchpad_main' : activeInkId);
    if (!inkId) return false;
    const blockEl = findBlockByInkId(inkId);
    const doc = blockEl ? getDocForElement(blockEl) : docCache.get(inkId);
    if (!blockEl || !doc) return false;
    const h = getHistory(inkId);
    if (!h.undo.length) return false;

    clearSelection();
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
      doc.items = cloneItems(step.before);
    } else if (step.type === 'resize' && step.before) {
      doc.w = doc.width = step.before.w;
      doc.h = doc.height = step.before.h;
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

    clearSelection();
    const step = h.redo.pop();
    if (step.type === 'snap-replace') {
      const idx = doc.items.findIndex(it => it.id === step.rawItem.id);
      if (idx >= 0) doc.items.splice(idx, 1, step.snappedItem);
      else doc.items.push(step.snappedItem);
    } else if (step.type === 'add') {
      doc.items.push(step.item);
    } else if (step.type === 'snapshot') {
      doc.items = cloneItems(step.after);
    } else if (step.type === 'resize' && step.after) {
      doc.w = doc.width = step.after.w;
      doc.h = doc.height = step.after.h;
    }
    h.undo.push(step);
    renderSvgIntoBlock(blockEl, doc);
    schedulePersistBlock(blockEl);
    refreshToolbarControls();
    return true;
  }

  /* ========================================================================
     7. ∑ YAPI & 🧊 3B CİSİM ETKİLEŞİMLİ YERLEŞTİRME MODU (DOKUN VEYA SÜRÜKLE)
     ======================================================================== */
  function startStampPlacement(kind, sym, style = null, opts = {}) {
    if (kind === 'widget' ? !window.soMathWidgets : !window.soShapeSnap) return;
    closeInkPopovers();
    clearSelection();

    // Ekranda hiç tuval yoksa kullanıcıya otomatik hazır bir tuval aç veya bildir
    let hasStage = scratchpadOpen || Boolean(document.querySelector('#editorContainer .so-ink-block, #editorContainer .so-ink-overlay'));
    if (!hasStage) {
      const firstRow = document.querySelector('#editorContainer .block-row:not(.filtered-out)');
      if (firstRow) {
        const blkId = firstRow.id.replace(/^row_/, '');
        insertInkBlockInCard(blkId);
        hasStage = true;
      }
    }
    if (!hasStage) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Önce bir karta Çizim Tuvali ekleyin veya Karalama Tahtasını açın.', null, null, 2800);
      }
      return;
    }

    const cleanKind = kind === 'solid3d' ? 'solid3d' : (kind === 'widget' ? 'widget' : 'math');
    pendingMathStamp = {
      kind: cleanKind,
      sym,
      style: cleanKind === 'solid3d' ? (style || prefs.solid3dStyle || 'dashed') : null,
      rawMode: Boolean(opts.rawMode)
    };
    document.body.classList.add('so-math-placing');
    refreshToolbarControls();
    let label = 'Yapı';
    if (cleanKind === 'solid3d') {
      label = (window.soShapeSnap.SOLID3D_LIST || []).find(s => s.sh === sym)?.label || '3B Cisim';
    } else if (cleanKind === 'widget') {
      label = (window.soMathWidgets.WIDGET_LIST || []).find(w => w.widget === sym && w.rawMode === Boolean(opts.rawMode))?.label || 'Grafik / Tablo';
    } else {
      label = (window.soShapeSnap.MATH_STAMP_LIST || []).find(m => m.sym === sym)?.label || 'Yapı';
    }
    const prefix = cleanKind === 'solid3d' ? '🧊' : (cleanKind === 'widget' ? '📊' : '∑');
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(`${prefix} ${label} yerleştirme açık: Tuvalde istediğiniz yere dokunun veya sürükleyip boyut çizin.`, null, null, 3200);
    }
  }

  function startMathPlacement(sym) {
    startStampPlacement('math', sym);
  }

  function cancelMathPlacement(silent = false) {
    if (!pendingMathStamp) return;
    const prevKind = pendingMathStamp.kind;
    pendingMathStamp = null;
    document.body.classList.remove('so-math-placing');
    refreshToolbarControls();
    if (!silent && typeof window.showStudioToast === 'function') {
      const msg = prevKind === 'solid3d' ? '🧊 3B şekil yerleştirme iptal edildi.' : (prevKind === 'widget' ? '📊 Grafik / tablo yerleştirme iptal edildi.' : '∑ Yapı yerleştirme iptal edildi.');
      window.showStudioToast(msg, null, null, 1400);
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
      const w = Number(el.getAttribute('data-ink-w') || 680);
      const h = Number(el.getAttribute('data-ink-h') || (isOverlayEl(el) ? 600 : 400));
      const tpl = el.getAttribute('data-ink-tpl') || (isOverlayEl(el) ? 'plain' : prefs.defaultTpl);
      const exp = el.getAttribute('data-ink-expand') || null;
      const autoAttr = el.getAttribute('data-ink-auto-expand');
      const autoExp = autoAttr === '0' ? false : (autoAttr === '1' ? true : null);
      doc = makeNewDoc(w, h, tpl, exp, autoExp);
    } else {
      normalizeInkDoc(doc, Number(el.getAttribute('data-ink-w') || 680), Number(el.getAttribute('data-ink-h') || 400), el.getAttribute('data-ink-tpl') || prefs.defaultTpl);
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
            tpl: n.getAttribute('data-ink-tpl'),
            expand: n.getAttribute('data-ink-expand'),
            autoExpand: n.getAttribute('data-ink-auto-expand'),
            collapsed: n.getAttribute('data-ink-collapsed') === '1'
          });
        });
      }
    }
    for (const t of targets) {
      const live = document.querySelector(`[data-ink-id="${t.id}"]`);
      if (!live) continue;
      if ((live.getAttribute('data-ink-collapsed') === '1') !== t.collapsed) {
        applyCollapsedUiToBlock(live, t.collapsed);
      }
      if (live.getAttribute('data-asset') !== t.hash) {
        if (t.hash) live.setAttribute('data-asset', t.hash);
        if (t.w) live.setAttribute('data-ink-w', t.w);
        if (t.h) live.setAttribute('data-ink-h', t.h);
        if (t.tpl) live.setAttribute('data-ink-tpl', t.tpl);
        if (t.expand) live.setAttribute('data-ink-expand', t.expand);
        if (t.autoExpand != null) live.setAttribute('data-ink-auto-expand', t.autoExpand);
        live.dataset.hydratedHash = '';
        await hydrateSingleInkNode(live);
      }
    }
  }

  async function exportInkBlockAsPngBlob(inkId) {
    const blockEl = findBlockByInkId(inkId);
    const doc = blockEl ? getDocForElement(blockEl) : docCache.get(inkId);
    if (!doc) return null;
    const svgStr = renderDocToSvgString(doc, { inkId, isOverlay: isOverlayEl(blockEl), forceLight: true });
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
  function createInkBlockElement({ w = 680, h = 400, tpl = prefs.defaultTpl || 'grid', hash = '', expand = null, autoExpand = null } = {}) {
    const inkId = 'ink_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const div = document.createElement('div');
    div.className = 'so-ink-block';
    div.setAttribute('data-ink-id', inkId);
    if (hash) div.setAttribute('data-asset', hash);
    div.setAttribute('data-ink-w', String(w));
    div.setAttribute('data-ink-h', String(h));
    div.setAttribute('data-ink-tpl', tpl);
    div.setAttribute('data-ink-expand', sanitizeExpandMode(expand || prefs.expandMode));
    div.setAttribute('data-ink-auto-expand', (typeof autoExpand === 'boolean' ? autoExpand : (prefs.autoExpand !== false)) ? '1' : '0');
    div.setAttribute('contenteditable', 'false');
    return div;
  }

  function insertInkBlockInCard(blockId, { docOverride = null, hash = '' } = {}) {
    const rowEl = document.getElementById('row_' + blockId);
    const contentEl = rowEl?.querySelector('.card-content');
    if (!rowEl || !contentEl) return null;
    if (typeof window.pushUndo === 'function') window.pushUndo('active');

    const fallbackW = Math.max(680, Math.round(contentEl.clientWidth) || 680);
    const w = Number(docOverride?.width || docOverride?.w || fallbackW);
    const h = Number(docOverride?.height || docOverride?.h || 400);
    const tpl = docOverride?.tpl || prefs.defaultTpl || 'grid';
    const expand = docOverride?.expand || prefs.expandMode || 'down';
    const autoExpand = typeof docOverride?.autoExpand === 'boolean' ? docOverride.autoExpand : (prefs.autoExpand !== false);
    const blockEl = createInkBlockElement({ w, h, tpl, hash, expand, autoExpand });
    const inkId = blockEl.getAttribute('data-ink-id');

    const doc = docOverride ? normalizeInkDoc(JSON.parse(JSON.stringify(docOverride)), w, h, tpl) : makeNewDoc(w, h, tpl, expand, autoExpand);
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
    const baseW = Math.max(680, Math.round(textArea.clientWidth) || 680);
    const blockEl = createInkBlockElement({ w: baseW, h: 320, tpl: prefs.defaultTpl || 'grid' });
    const inkId = blockEl.getAttribute('data-ink-id');
    const doc = makeNewDoc(baseW, 320, prefs.defaultTpl || 'grid');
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
    const exp = sanitizeExpandMode(prefs.expandMode);
    const newBlk = {
      id: 'blk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      role: 'Çizim',
      pin: null,
      premises: [],
      premisesHidden: false,
      sideNotes: [],
      sideNotesHidden: false,
      pageBreak: false,
      html: `<div class="so-ink-block" data-ink-id="${inkId}" data-ink-w="680" data-ink-h="460" data-ink-tpl="${tpl}" data-ink-expand="${exp}" data-ink-auto-expand="${prefs.autoExpand !== false ? '1' : '0'}" contenteditable="false"></div>`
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
        window.showStudioToast('Görsel üzeri çizim açık — kalemle doğrudan işaretleyebilirsiniz.', null, null, 2400);
      }
    } else {
      persistBlockNow(overlay);
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('✓ Görsel işaretlemesi kaydedildi.', null, null, 1800);
      }
    }
  }

  /* ========================================================================
     10. YEREL GEÇİCİ KARALAMA TAHTASI (BULUTA GİTMEZ, YEREL IDB)
     ======================================================================== */
  async function loadScratchpadDraft() {
    if (scratchpadDoc) return normalizeInkDoc(scratchpadDoc, 900, 480, prefs.defaultTpl || 'grid');
    try {
      if (typeof window.idbGetStateKey === 'function') {
        const rec = await window.idbGetStateKey(SCRATCHPAD_IDB_KEY);
        if (rec && Array.isArray(rec.items)) {
          scratchpadDoc = normalizeInkDoc(rec, 900, 480, prefs.defaultTpl || 'grid');
          return scratchpadDoc;
        }
      }
    } catch (_) {}
    try {
      const raw = localStorage.getItem(SCRATCHPAD_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items)) {
          scratchpadDoc = normalizeInkDoc(parsed, 900, 480, prefs.defaultTpl || 'grid');
          return scratchpadDoc;
        }
      }
    } catch (_) {}
    scratchpadDoc = makeNewDoc(900, 480, prefs.defaultTpl || 'grid');
    return scratchpadDoc;
  }

  async function saveScratchpadDraft(doc) {
    if (!doc) return;
    normalizeInkDoc(doc, 900, 480, prefs.defaultTpl || 'grid');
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
    closeInkPopovers();
    clearSelection();
    resetPopoverPositionCache();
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
    closeInkPopovers();
    clearSelection();
    resetPopoverPositionCache();
    const drawer = document.getElementById('soScratchpadDrawer');
    if (drawer) drawer.classList.remove('open');
    scratchpadOpen = false;
    document.body.classList.remove('scratchpad-open');
    if (scratchpadDoc) saveScratchpadDraft(scratchpadDoc);
    if (!document.body.classList.contains('ink-mode')) {
      showInkToolbarAndCapsule(false);
    }
    refreshToolbarControls();
  }

  function toggleScratchpadDrawer(event) {
    if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
    if (scratchpadOpen) closeScratchpadDrawer();
    else openScratchpadDrawer();
  }

  async function saveScratchpadAsNewNote() {
    const doc = await loadScratchpadDraft();
    if (!doc || !doc.items.length) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Karalama tahtası boş — önce bir şeyler çizin.', null, null, 2200);
      }
      return;
    }
    if (typeof window.createNewNote !== 'function') {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Yeni not oluşturma fonksiyonu hazır değil.', null, null, 2400);
      }
      return;
    }

    const docCopy = normalizeInkDoc(JSON.parse(JSON.stringify(doc)), 900, 480, prefs.defaultTpl || 'grid');
    let hash = '';
    if (typeof window.soAssets?.storeJsonAsset === 'function') {
      hash = await window.soAssets.storeJsonAsset(JSON.stringify(docCopy)).catch(() => '');
    }

    const monthsTr = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mmm = monthsTr[now.getMonth()];
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const noteTitle = `Karalama — ${dd} ${mmm} ${hh}:${mm}`;

    const inkId = 'ink_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    docCache.set(inkId, docCopy);

    const hashAttr = hash ? ` data-asset="${escAttr(hash)}"` : '';
    const expandAttr = ` data-ink-expand="${escAttr(docCopy.expand || prefs.expandMode || 'down')}"`;
    const firstBlock = {
      id: 'blk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      role: 'Çizim',
      pin: null,
      premises: [],
      premisesHidden: false,
      sideNotes: [],
      sideNotesHidden: false,
      pageBreak: false,
      html: `<div class="so-ink-block" data-ink-id="${inkId}"${hashAttr} data-ink-w="${docCopy.w}" data-ink-h="${docCopy.h}" data-ink-tpl="${escAttr(docCopy.tpl || 'grid')}"${expandAttr} contenteditable="false"></div>`
    };

    // Cihaz varsayılan klasörü (sohbet_okulu_device_folder_id), yoksa aktif klasör
    const deviceFolderId = typeof window.getDeviceDefaultFolderId === 'function' ? window.getDeviceDefaultFolderId() : '';
    closeScratchpadDrawer();
    window.createNewNote(false, noteTitle, [firstBlock], deviceFolderId || null);

    setTimeout(() => {
      hydrateAllInEditor();
      const liveEl = findBlockByInkId(inkId);
      if (liveEl) {
        activeInkId = inkId;
        highlightActiveBlock(liveEl);
      }
    }, 60);

    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast(`📝 "${noteTitle}" yeni not olarak kaydedildi ve açıldı!`, null, null, 2800);
    }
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
    if (!doc.items.length) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Karalama tahtası zaten boş.', null, null, 1500);
      }
      return;
    }
    clearSelection();
    pushHistory('so_scratchpad_main', { type: 'snapshot', before: cloneItems(doc.items), after: [] });
    doc.items = [];
    renderSvgIntoBlock(blockEl, doc);
    saveScratchpadDraft(doc);
    if (typeof window.showStudioToast === 'function') {
      window.showStudioToast('Karalama tahtası temizlendi (Geri Al ile geri getirilebilir).', null, null, 2000);
    }
  }

  /* ========================================================================
     11. SEMANTİK TEMA / RENK GÜNCELLEME MOTORU
     ======================================================================== */
  function getActiveTargetBlockForTheme() {
    let targetId = scratchpadOpen ? 'so_scratchpad_main' : activeInkId;
    let blockEl = targetId ? findBlockByInkId(targetId) : null;
    if (!blockEl) {
      blockEl = document.querySelector('#editorContainer .so-ink-block, #editorContainer .so-ink-overlay');
    }
    return blockEl;
  }

  function applySemanticThemeRecolor() {
    const targets = [];
    if (themeDraft.applyAllInNote && !scratchpadOpen) {
      document.querySelectorAll('#editorContainer .so-ink-block, #editorContainer .so-ink-overlay').forEach(el => targets.push(el));
    } else {
      const single = getActiveTargetBlockForTheme();
      if (single) targets.push(single);
    }
    if (!targets.length) {
      if (typeof window.showStudioToast === 'function') {
        window.showStudioToast('Renklendirilecek aktif çizim tuvali bulunamadı.', null, null, 2400);
      }
      return;
    }

    let totalUpdated = 0;
    let touchedBlocks = 0;

    for (let b = 0; b < targets.length; b++) {
      const blockEl = targets[b];
      const inkId = blockEl.getAttribute('data-ink-id');
      const doc = getDocForElement(blockEl);
      if (!doc || !doc.items.length) continue;

      const before = cloneItems(doc.items);
      let blockChanged = 0;
      for (let i = 0; i < doc.items.length; i++) {
        const it = doc.items[i];
        const role = getItemRole(it);
        if (!role) continue;
        const cfg = themeDraft.roles[role];
        if (!cfg || !cfg.enabled || !cfg.color) continue;
        if (it.c !== cfg.color) {
          it.c = cfg.color;
          blockChanged++;
        }
      }
      if (blockChanged > 0) {
        totalUpdated += blockChanged;
        touchedBlocks++;
        pushHistory(inkId, { type: 'snapshot', before, after: cloneItems(doc.items) });
        renderSvgIntoBlock(blockEl, doc);
        persistBlockNow(blockEl);
      }
    }

    closeInkPopovers();
    if (typeof window.showStudioToast === 'function') {
      if (totalUpdated > 0) {
        window.showStudioToast(`🎨 ${totalUpdated} çizim öğesi güncellendi (${touchedBlocks} tuval · Geri Al destekli).`, null, null, 2600);
      } else {
        window.showStudioToast('Seçili rollerle eşleşen veya değişecek öğe bulunamadı.', null, null, 2200);
      }
    }
  }

  /* ========================================================================
     12. TEK ŞERİT KALEM ARAÇ ÇUBUĞU, 5 KİŞİSEL SLOT, POPOVER'LAR & KAPSÜL
     ======================================================================== */
  function setInkTool(toolId) {
    if (!PEN_TOOLS.some(t => t.id === toolId)) return;
    if (pendingMathStamp) cancelMathPlacement(true);
    if (toolId !== 'select') clearSelection();
    if (toolId !== 'eraser' && toolId !== 'select' && toolId !== 'tape') prefs.lastPenTool = toolId;
    prefs.tool = toolId;
    savePrefs();
    refreshToolbarControls();
  }

  function togglePenEraserQuick() {
    if (prefs.tool === 'eraser') {
      setInkTool(prefs.lastPenTool || 'ballpoint');
    } else {
      if (prefs.tool !== 'select') prefs.lastPenTool = prefs.tool;
      setInkTool('eraser');
    }
  }

  function setInkColor(hex) {
    if (!hex) return;
    if (prefs.tool === 'highlighter') prefs.hlColor = hex;
    else prefs.color = hex;
    if (prefs.tool === 'eraser' || prefs.tool === 'select') {
      prefs.tool = prefs.lastPenTool || 'ballpoint';
      clearSelection();
    }
    savePrefs();
    refreshToolbarControls();
  }

  function setInkWidth(val) {
    prefs.width = Number(val) || 2.8;
    savePrefs();
    refreshToolbarControls();
  }

  function setEraserMode(mode) {
    prefs.eraserMode = mode === 'stroke' ? 'stroke' : 'area';
    savePrefs();
    refreshToolbarControls();
  }

  function setEraserSize(sz) {
    if (!ERASER_SIZES.some(s => s.id === sz)) return;
    prefs.eraserSize = sz;
    savePrefs();
    refreshToolbarControls();
  }

  function setSelectMode(mode) {
    prefs.selectMode = mode === 'rect' ? 'rect' : 'lasso';
    savePrefs();
    refreshToolbarControls();
  }

  function setSelectFilter(filter) {
    if (!['all', 'handwriting', 'shapes'].includes(filter)) return;
    prefs.selectFilter = filter;
    savePrefs();
    refreshToolbarControls();
  }

  function setActiveRole(roleId) {
    if (!SEMANTIC_ROLES.some(r => r.id === roleId)) return;
    prefs.activeRole = roleId;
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
          ? 'Sadece Kalem (Avuç İçi Reddi aktif — parmaklar sayfayı kaydırır)'
          : 'Dokunarak da Çiz açık (1 parmak çizer, 2 parmak sayfayı kaydırır)',
        null, null, 2800
      );
    }
  }

  function applyInputModeBodyClass() {
    const isSelectTool = !pendingMathStamp && prefs.tool === 'select';
    const isTouchDraw = prefs.inputMode === 'touch-draw';
    const isPenOnlyPan = !isTouchDraw && !isSelectTool;
    document.body.classList.toggle('ink-touch-draw', isTouchDraw);
    document.body.classList.toggle('ink-select-touch', !isTouchDraw && isSelectTool);
    document.body.classList.toggle('ink-pen-only-pan', isPenOnlyPan);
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
    document.getElementById('soStampPopover')?.classList.remove('open');
    document.getElementById('soInkSettingsPopover')?.classList.remove('open');
    document.getElementById('soThemePopover')?.classList.remove('open');
    const slotMenu = document.getElementById('soInkSlotEditMenu');
    if (slotMenu) slotMenu.classList.remove('open');
    activePopoverState = null;
    activeSlotEditIdx = -1;
  }

  function openBodyAnchoredPopover(popId, className, anchorEl, renderFn, { align = 'right', prefer = 'below' } = {}) {
    bindFloatingViewportListeners();
    const menu = ensureBodyPortalEl(popId, className);
    const wasOpen = menu.classList.contains('open');
    closeInkPopovers();
    if (wasOpen) return;
    if (typeof renderFn === 'function') renderFn(menu);
    menu.classList.add('open');
    activePopoverState = { el: menu, anchorEl, align, prefer };
    positionBodyPopover(menu, anchorEl, { prefer, align, gap: 8, margin: 8 });
  }

  function openSlotEditPopover(slotIdx, anchorEl) {
    bindFloatingViewportListeners();
    const menu = ensureBodyPortalEl('soInkSlotEditMenu', 'so-ink-popover so-ink-slot-pop');
    closeInkPopovers();
    activeSlotEditIdx = slotIdx;
    const curHex = customSlots[slotIdx] || '#0d9488';
    menu.innerHTML = `
      <div class="so-pop-title">Kişisel Slot #${slotIdx + 1}</div>
      <div class="so-slot-edit-actions">
        <label class="so-ink-mode-opt so-slot-recolor-lbl">
          <input type="color" id="soSlotEditPicker" value="${curHex}"/>
          <span>🎨 Rengi Değiştir</span>
        </label>
        <button type="button" class="so-ink-mode-opt is-danger-opt" id="soSlotResetBtn">✕ Sıfırla</button>
      </div>
    `;
    menu.classList.add('open');
    if (anchorEl) {
      activePopoverState = { el: menu, anchorEl, align: 'center', prefer: 'below' };
      positionBodyPopover(menu, anchorEl, { prefer: 'below', align: 'center', gap: 8, margin: 8 });
    }

    menu.querySelector('#soSlotEditPicker')?.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val && activeSlotEditIdx >= 0) {
        customSlots[activeSlotEditIdx] = val.toLowerCase();
        saveCustomSlots();
        setInkColor(val.toLowerCase());
        closeInkPopovers();
      }
    });
    bindSafeTap(menu.querySelector('#soSlotResetBtn'), () => {
      if (activeSlotEditIdx >= 0) {
        customSlots[activeSlotEditIdx] = null;
        saveCustomSlots();
        closeInkPopovers();
        refreshToolbarControls();
      }
    });
  }

  function ensureInkUiMounted() {
    if (uiBootstrapped) return;
    uiBootstrapped = true;
    applyInputModeBodyClass();
    bindFloatingViewportListeners();

    if (!themeObserverBound && typeof MutationObserver !== 'undefined') {
      themeObserverBound = true;
      const obs = new MutationObserver(() => rerenderAllVisibleBlocksForTheme());
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }

    // Body portal popover konteynerlerini hazırla (tuval overflow:hidden dışına çıkar)
    ensureBodyPortalEl('soStampPopover', 'so-ink-popover so-stamp-pop');
    ensureBodyPortalEl('soThemePopover', 'so-ink-popover so-ink-theme-pop');
    ensureBodyPortalEl('soInkSettingsPopover', 'so-ink-popover so-ink-settings-pop');
    ensureBodyPortalEl('soInkSlotEditMenu', 'so-ink-popover so-ink-slot-pop');

    // 1. Üst Kalem Araç Çubuğu
    const bar = document.getElementById('soInkToolbar');
    if (bar) {
      bar.innerHTML = `
        <div class="so-ink-bar-inner">
          <div class="so-ink-seg-group" id="soInkToolGroup">
            ${PEN_TOOLS.map(t => `<button type="button" class="so-ink-tb-btn" data-ink-tool="${t.id}" title="${t.label}">${SVG_ICONS[t.id] || ''}<span class="so-ink-tb-lbl">${t.label}</span></button>`).join('')}
          </div>

          <div class="so-ink-seg-group" id="soInkEraserSubGroup" style="display:none;">
            <button type="button" class="so-ink-tb-btn" data-eraser-mode="area" title="Değdiği bölümü vektörel olarak kesip böler (küp kenarı / çizgi parçası)">Parça</button>
            <button type="button" class="so-ink-tb-btn" data-eraser-mode="stroke" title="Dokunulan tüm vuruşu veya şekli tek hamlede siler">Vuruş</button>
            <span class="so-ink-mini-sep"></span>
            ${ERASER_SIZES.map(s => `<button type="button" class="so-ink-w-btn so-er-sz-btn" data-eraser-size="${s.id}" title="${s.label}"><span class="so-er-dot" style="width:${s.dot}px;height:${s.dot}px;"></span></button>`).join('')}
          </div>

          <div class="so-ink-seg-group" id="soInkSelectSubGroup" style="display:none;">
            <button type="button" class="so-ink-tb-btn" data-select-mode="lasso" title="Serbest kementle tarayarak seç">${SVG_ICONS.select}<span>Kement</span></button>
            <button type="button" class="so-ink-tb-btn" data-select-mode="rect" title="Dikdörtgen alan çizerek seç">${SVG_ICONS.rectSel}<span>Alan</span></button>
            <span class="so-ink-mini-sep"></span>
            <select id="soInkSelectFilter" class="so-ink-tpl-select so-ink-mini-select" title="Akıllı Seçim Filtresi">
              <option value="all">Filtre: Tümü</option>
              <option value="handwriting">Sadece El Yazısı</option>
              <option value="shapes">Sadece Şekiller &amp; Yapılar</option>
            </select>
          </div>

          <span class="so-ink-sep"></span>

          <div class="so-ink-palette-stack">
            <div class="so-ink-palette-row">
              <div class="so-ink-color-group" id="soInkColorGroup"></div>
              <label class="so-ink-color-picker-wrap" title="Anlık Özel Renk Seç">
                <input type="color" id="soInkCustomColor" value="${prefs.color}" aria-label="Özel renk"/>
                ${SVG_ICONS.theme}
              </label>
            </div>
            <div class="so-ink-slots-row" id="soInkCustomSlots" title="5 Kişisel Renk Slotu (Dolu slota uzun bas veya sağ tıkla düzenle)"></div>
          </div>

          <span class="so-ink-sep"></span>

          <div class="so-ink-width-group" id="soInkWidthGroup">
            ${QUICK_WIDTHS.map(w => `<button type="button" class="so-ink-w-btn" data-ink-w="${w.val}" title="${w.label} (${w.val}px)"><span style="width:${w.dot}px;height:${w.dot}px;"></span></button>`).join('')}
          </div>

          <select id="soInkRoleSelect" class="so-ink-tpl-select so-ink-role-select" title="Aktif Yazım Rolü (Semantik Tema Renklendirme)">
            ${SEMANTIC_ROLES.map(r => `<option value="${r.id}">Rol: ${r.short}</option>`).join('')}
          </select>

          <select id="soInkTplSelect" class="so-ink-tpl-select" title="Kağıt Şablonu">
            ${TEMPLATES.map(t => `<option value="${t.id}">${t.label}</option>`).join('')}
          </select>

          <button type="button" class="so-ink-tb-btn so-ink-input-toggle" id="soInkInputModeBtn" title="Tek tıkla Sadece Kalem (Avuç İçi Reddi) / Parmakla da Çiz arasında geç">🖊️ Sadece Kalem</button>

          <div class="so-ink-pop-anchor">
            <button type="button" class="so-ink-tb-btn" id="soInkMathBtn" title="Matematik yapıları, 3B Cisimler &amp; Grafik / Tablo (dokun veya sürükle)">${SVG_ICONS.math}<span class="so-ink-tb-lbl">Yapı / Grafik</span></button>
          </div>

          <div class="so-ink-pop-anchor">
            <button type="button" class="so-ink-tb-btn" id="soInkThemeBtn" title="Tema / Semantik Renk Güncelle">${SVG_ICONS.theme}<span class="so-ink-tb-lbl">Tema</span></button>
          </div>

          <button type="button" class="so-ink-tb-btn" id="soInkUndoBtn" title="Geri Al (Şekil düzeltmede 2 kademeli)">${SVG_ICONS.undo}</button>
          <button type="button" class="so-ink-tb-btn" id="soInkRedoBtn" title="Yinele">${SVG_ICONS.redo}</button>

          <button type="button" class="so-ink-tb-btn" id="soInkZoomBoxBtn" title="Zoom Box (iPadOS Scribble geniş yazma şeridi)">${SVG_ICONS.zoombox}<span class="so-ink-tb-lbl">Zoom Box</span></button>
          <button type="button" class="so-ink-tb-btn so-ink-sp-btn" id="soInkScratchpadBtn" title="Geçici Karalama Tahtasını Aç/Kapat">${SVG_ICONS.scratchpad}<span>Karalama</span></button>

          <div class="so-ink-pop-anchor">
            <button type="button" class="so-ink-tb-btn" id="soInkSettingsBtn" title="Avuç İçi Reddi ve Hold-to-Snap Ayarları">${SVG_ICONS.settings}</button>
          </div>
        </div>
        <div class="so-ink-placing-banner" id="soInkPlacingBanner" style="display:none;">
          <span id="soInkPlacingText">∑ Yapı yerleştirme aktif — tuvalde dokunun veya sürükleyip boyut çizin</span>
          <button type="button" class="so-ink-mini-btn" id="soInkCancelPlaceBtn">✕ İptal</button>
        </div>
      `;

      bar.querySelectorAll('[data-ink-tool]').forEach(btn => {
        bindSafeTap(btn, () => setInkTool(btn.dataset.inkTool));
      });
      bar.querySelectorAll('[data-eraser-mode]').forEach(btn => {
        bindSafeTap(btn, () => setEraserMode(btn.dataset.eraserMode));
      });
      bar.querySelectorAll('[data-eraser-size]').forEach(btn => {
        bindSafeTap(btn, () => setEraserSize(btn.dataset.eraserSize));
      });
      bar.querySelectorAll('[data-select-mode]').forEach(btn => {
        bindSafeTap(btn, () => setSelectMode(btn.dataset.selectMode));
      });
      bar.querySelector('#soInkSelectFilter')?.addEventListener('change', (e) => setSelectFilter(e.target.value));
      bar.querySelectorAll('[data-ink-w]').forEach(btn => {
        bindSafeTap(btn, () => setInkWidth(Number(btn.dataset.inkW)));
      });
      bar.querySelector('#soInkCustomColor')?.addEventListener('input', (e) => setInkColor(e.target.value));
      bar.querySelector('#soInkRoleSelect')?.addEventListener('change', (e) => setActiveRole(e.target.value));
      bar.querySelector('#soInkTplSelect')?.addEventListener('change', (e) => setDefaultTemplateFromToolbar(e.target.value));
      bindSafeTap(bar.querySelector('#soInkInputModeBtn'), () => {
        setInkInputMode(prefs.inputMode === 'pen-only' ? 'touch-draw' : 'pen-only');
      });
      bindSafeTap(bar.querySelector('#soInkUndoBtn'), () => undoInk());
      bindSafeTap(bar.querySelector('#soInkRedoBtn'), () => redoInk());
      bindSafeTap(bar.querySelector('#soInkZoomBoxBtn'), (e) => window.soZoomBox?.toggle?.(e));
      bindSafeTap(bar.querySelector('#soInkScratchpadBtn'), (e) => toggleScratchpadDrawer(e));
      bindSafeTap(bar.querySelector('#soInkCancelPlaceBtn'), () => cancelMathPlacement(false));

      const mathBtn = bar.querySelector('#soInkMathBtn');
      bindSafeTap(mathBtn, () => {
        openBodyAnchoredPopover('soStampPopover', 'so-ink-popover so-stamp-pop', mathBtn, renderMathPopover, { align: 'center', prefer: 'below' });
      });

      const themeBtn = bar.querySelector('#soInkThemeBtn');
      bindSafeTap(themeBtn, () => {
        openBodyAnchoredPopover('soThemePopover', 'so-ink-popover so-ink-theme-pop', themeBtn, renderThemeRecolorPopover, { align: 'right', prefer: 'below' });
      });

      const settingsBtn = bar.querySelector('#soInkSettingsBtn');
      bindSafeTap(settingsBtn, () => {
        openBodyAnchoredPopover('soInkSettingsPopover', 'so-ink-popover so-ink-settings-pop', settingsBtn, renderInkSettingsPopover, { align: 'right', prefer: 'below' });
      });
    }

    // 2. Tablet / Tuşsuz Stylus Sürüklenebilir Kenar Hızlı Kapsülü (Kalem/Silgi + Seçim + Karalama + Geri/İleri)
    const cap = document.getElementById('soInkCapsule');
    if (cap) {
      cap.innerHTML = `
        <div class="so-cap-drag" title="Parmağınızla sol/sağ kenara sürükleyin">⋮⋮</div>
        <button type="button" class="so-cap-btn" id="soCapToggleBtn" title="Kalem ↔ Silgi hızlı geçiş">${SVG_ICONS.ballpoint}</button>
        <button type="button" class="so-cap-btn" id="soCapSelectBtn" title="Seçim / Kement Aracı">${SVG_ICONS.select}</button>
        <button type="button" class="so-cap-btn" id="soCapScratchpadBtn" title="Karalama Tahtasını Aç / Kapat">${SVG_ICONS.scratchpad}</button>
        <button type="button" class="so-cap-btn" id="soCapUndoBtn" title="Geri Al">${SVG_ICONS.undo}</button>
        <button type="button" class="so-cap-btn" id="soCapRedoBtn" title="Yinele">${SVG_ICONS.redo}</button>
      `;
      bindSafeTap(cap.querySelector('#soCapToggleBtn'), () => togglePenEraserQuick());
      bindSafeTap(cap.querySelector('#soCapSelectBtn'), () => setInkTool(prefs.tool === 'select' ? (prefs.lastPenTool || 'ballpoint') : 'select'));
      bindSafeTap(cap.querySelector('#soCapScratchpadBtn'), (e) => toggleScratchpadDrawer(e));
      bindSafeTap(cap.querySelector('#soCapUndoBtn'), () => undoInk());
      bindSafeTap(cap.querySelector('#soCapRedoBtn'), () => redoInk());
      bindCapsuleDrag(cap);
      positionCapsule(cap);
    }

    // 3. Karalama Tahtası Çekmecesi butonlarını bağla
    bindSafeTap(document.getElementById('soSpAddToCardBtn'), () => appendScratchpadToActiveCard());
    bindSafeTap(document.getElementById('soSpSaveAsNoteBtn'), () => saveScratchpadAsNewNote());
    bindSafeTap(document.getElementById('soSpClearBtn'), () => clearScratchpadDrawer());
    bindSafeTap(document.getElementById('soSpCloseBtn'), () => closeScratchpadDrawer());

    document.addEventListener('click', (e) => {
      if (
        !e.target.closest('.so-ink-pop-anchor') &&
        !e.target.closest('.so-ink-popover') &&
        !e.target.closest('#soInkSlotEditMenu') &&
        !e.target.closest('#soInkCustomSlots')
      ) {
        closeInkPopovers();
      }
    });

    refreshToolbarControls();
  }

  function buildSolid3dPreviewThumb(sh, style) {
    if (!window.soShapeSnap?.renderSolid3dSvg) return '';
    const sample = { k: 'solid3d', sh, st: style || 'dashed', c: 'currentColor', sw: 2.2, op: 1, box: [6, 5, 44, 42] };
    return `<svg class="so-3d-thumb" viewBox="0 0 56 52" aria-hidden="true">${window.soShapeSnap.renderSolid3dSvg(sample, 'currentColor')}</svg>`;
  }

  function renderMathPopover(menu) {
    const mathList = window.soShapeSnap?.MATH_STAMP_LIST || [];
    const solidList = window.soShapeSnap?.SOLID3D_LIST || [];
    const widgetList = window.soMathWidgets?.WIDGET_LIST || [];
    const solidStyles = window.soShapeSnap?.SOLID3D_STYLES || [
      { id: 'dashed', label: 'Kesikli İskelet', short: 'Kesikli' },
      { id: 'wire', label: 'Tam İskelet', short: 'Tam' },
      { id: 'shaded', label: 'Taralı 3B', short: 'Taralı' }
    ];
    const activeTab = (prefs.stampTab === 'solid3d' || prefs.stampTab === 'widget') ? prefs.stampTab : 'math';
    const curStyle = prefs.solid3dStyle || 'dashed';

    let bodyHtml = '';
    if (activeTab === 'solid3d') {
      bodyHtml = `
        <div class="so-pop-hint" style="margin-bottom:6px;">Stili seçin, ardından cisme tıklayıp tuvalde dokunun veya sürükleyerek çizin.</div>
        <div class="so-ink-mode-switch" style="margin-bottom:8px;">
          ${solidStyles.map(st => `<button type="button" class="so-ink-mode-opt ${curStyle === st.id ? 'active' : ''}" data-s3-style="${st.id}" title="${st.label}">${st.label}</button>`).join('')}
        </div>
        <div class="so-solid3d-grid">
          ${solidList.map(s => {
            const isAct = pendingMathStamp && pendingMathStamp.kind === 'solid3d' && pendingMathStamp.sym === s.sh;
            return `<button type="button" class="so-math-stamp-btn so-solid3d-btn ${isAct ? 'active' : ''}" data-solid3d="${s.sh}">${buildSolid3dPreviewThumb(s.sh, curStyle)}<span>${s.label}</span></button>`;
          }).join('')}
        </div>
      `;
    } else if (activeTab === 'widget') {
      bodyHtml = `
        <div class="so-pop-hint" style="margin-bottom:8px;">Grafik veya tabloyu seçin, tuvalde dokunun veya sürükleyin. Yerleştirdikten sonra <strong>çift dokunarak</strong> ya da <strong>⚙️ Düzenle</strong> ile tüm parametreleri düzenleyebilirsiniz.</div>
        <div class="so-widget-grid">
          ${widgetList.map(w => {
            const isAct = pendingMathStamp && pendingMathStamp.kind === 'widget' && pendingMathStamp.sym === w.widget && Boolean(pendingMathStamp.rawMode) === Boolean(w.rawMode);
            return `<button type="button" class="so-math-stamp-btn so-widget-card-btn ${isAct ? 'active' : ''}" data-widget-type="${w.widget}" data-widget-raw="${w.rawMode ? '1' : '0'}"><strong>${w.icon} ${w.label}</strong><span>${w.desc}</span></button>`;
          }).join('')}
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="so-pop-hint" style="margin-bottom:8px;">Yapıyı seçin, ardından tuvalde istediğiniz yere dokunun veya sürükleyerek boyutunu çizin.</div>
        <div class="so-math-grid">
          ${mathList.map(m => {
            const isAct = pendingMathStamp && pendingMathStamp.kind === 'math' && pendingMathStamp.sym === m.sym;
            return `<button type="button" class="so-math-stamp-btn ${isAct ? 'active' : ''}" data-sym="${m.sym}"><strong>${m.short}</strong><span>${m.label.replace(m.short, '').trim()}</span></button>`;
          }).join('')}
        </div>
      `;
    }

    menu.innerHTML = `
      <div class="so-stamp-tabs">
        <button type="button" class="so-ink-mode-opt ${activeTab === 'math' ? 'active' : ''}" data-stamp-tab="math">∑ Matematik</button>
        <button type="button" class="so-ink-mode-opt ${activeTab === 'solid3d' ? 'active' : ''}" data-stamp-tab="solid3d">🧊 3B Şekiller</button>
        <button type="button" class="so-ink-mode-opt ${activeTab === 'widget' ? 'active' : ''}" data-stamp-tab="widget">📊 Grafik &amp; Tablo</button>
      </div>
      ${bodyHtml}
    `;

    menu.querySelectorAll('[data-stamp-tab]').forEach(btn => {
      bindSafeTap(btn, () => {
        const nextTab = btn.dataset.stampTab;
        prefs.stampTab = (nextTab === 'solid3d' || nextTab === 'widget') ? nextTab : 'math';
        savePrefs();
        renderMathPopover(menu);
        if (activePopoverState?.el === menu && activePopoverState.anchorEl) {
          positionBodyPopover(menu, activePopoverState.anchorEl, { prefer: 'below', align: 'center', gap: 8, margin: 8 });
        }
      });
    });

    menu.querySelectorAll('[data-s3-style]').forEach(btn => {
      bindSafeTap(btn, () => {
        prefs.solid3dStyle = btn.dataset.s3Style;
        savePrefs();
        renderMathPopover(menu);
      });
    });

    menu.querySelectorAll('[data-sym]').forEach(btn => {
      bindSafeTap(btn, () => startStampPlacement('math', btn.dataset.sym));
    });

    menu.querySelectorAll('[data-solid3d]').forEach(btn => {
      bindSafeTap(btn, () => startStampPlacement('solid3d', btn.dataset.solid3d, prefs.solid3dStyle || 'dashed'));
    });

    menu.querySelectorAll('[data-widget-type]').forEach(btn => {
      bindSafeTap(btn, () => startStampPlacement('widget', btn.dataset.widgetType, null, { rawMode: btn.dataset.widgetRaw === '1' }));
    });
  }

  function renderThemeRecolorPopover(menu) {
    // Aktif tuvaldeki rol sayımlarını hesapla
    const counts = {};
    SEMANTIC_ROLES.forEach(r => { counts[r.id] = 0; });
    const blocks = themeDraft.applyAllInNote && !scratchpadOpen
      ? [...document.querySelectorAll('#editorContainer .so-ink-block, #editorContainer .so-ink-overlay')]
      : [getActiveTargetBlockForTheme()].filter(Boolean);

    blocks.forEach(b => {
      const doc = getDocForElement(b);
      (doc?.items || []).forEach(it => {
        const r = getItemRole(it);
        if (r && counts[r] != null) counts[r]++;
      });
    });

    menu.innerHTML = `
      <div class="so-pop-title">🎨 Tema / Semantik Renk Güncelle</div>
      <div class="so-theme-preset-grid">
        ${THEME_PRESETS.map(p => `
          <button type="button" class="so-theme-preset-btn ${themeDraft.preset === p.id ? 'active' : ''}" data-preset="${p.id}">
            <span class="so-preset-dots">
              ${SEMANTIC_ROLES.map(r => `<i style="background:${p.colors[r.id]};"></i>`).join('')}
            </span>
            <span>${p.name}</span>
          </button>
        `).join('')}
      </div>

      <div class="so-pop-sep"></div>
      <div class="so-theme-role-head">
        <span class="so-pop-title" style="margin:0;">Rol Bazlı Seçim</span>
        <div class="so-theme-role-quick">
          <button type="button" class="so-link-mini" id="soThemeCheckAll">Tümü</button>
          <button type="button" class="so-link-mini" id="soThemeCheckNone">Hiçbiri</button>
        </div>
      </div>

      <div class="so-theme-role-list">
        ${SEMANTIC_ROLES.map(r => {
          const cfg = themeDraft.roles[r.id];
          return `
            <div class="so-theme-role-row">
              <label class="so-theme-role-chk">
                <input type="checkbox" data-role-chk="${r.id}" ${cfg.enabled ? 'checked' : ''}/>
                <span>${r.label}</span>
                <em class="so-role-cnt">${counts[r.id]}</em>
              </label>
              <label class="so-theme-color-pill" style="background:${cfg.color};" title="${r.label} rengini bağımsız seç">
                <input type="color" data-role-col="${r.id}" value="${cfg.color}"/>
              </label>
            </div>
          `;
        }).join('')}
      </div>

      ${!scratchpadOpen ? `
        <label class="so-pop-check-row" style="margin-top:8px;">
          <input type="checkbox" id="soThemeApplyAllChk" ${themeDraft.applyAllInNote ? 'checked' : ''}/>
          <span>Aktif nottaki tüm tuvallere uygula</span>
        </label>
      ` : ''}

      <div class="so-theme-apply-row">
        <button type="button" class="tool-btn active" id="soThemeApplyBtn" style="width:100%;justify-content:center;height:34px;">✓ Tuvale Uygula (Geri Alınabilir)</button>
      </div>
    `;

    menu.querySelectorAll('[data-preset]').forEach(btn => {
      bindSafeTap(btn, () => {
        const preset = THEME_PRESETS.find(p => p.id === btn.dataset.preset);
        if (!preset) return;
        themeDraft.preset = preset.id;
        SEMANTIC_ROLES.forEach(r => {
          themeDraft.roles[r.id].color = preset.colors[r.id];
        });
        renderThemeRecolorPopover(menu);
      });
    });

    menu.querySelectorAll('[data-role-chk]').forEach(chk => {
      chk.addEventListener('change', () => {
        themeDraft.roles[chk.dataset.roleChk].enabled = Boolean(chk.checked);
      });
    });

    menu.querySelectorAll('[data-role-col]').forEach(inp => {
      inp.addEventListener('input', () => {
        const rid = inp.dataset.roleCol;
        themeDraft.roles[rid].color = inp.value;
        themeDraft.roles[rid].enabled = true;
        themeDraft.preset = 'custom';
        const pill = inp.closest('.so-theme-color-pill');
        if (pill) pill.style.background = inp.value;
        const chk = menu.querySelector(`[data-role-chk="${rid}"]`);
        if (chk) chk.checked = true;
      });
    });

    bindSafeTap(menu.querySelector('#soThemeCheckAll'), () => {
      SEMANTIC_ROLES.forEach(r => { themeDraft.roles[r.id].enabled = true; });
      renderThemeRecolorPopover(menu);
    });
    bindSafeTap(menu.querySelector('#soThemeCheckNone'), () => {
      SEMANTIC_ROLES.forEach(r => { themeDraft.roles[r.id].enabled = false; });
      renderThemeRecolorPopover(menu);
    });

    menu.querySelector('#soThemeApplyAllChk')?.addEventListener('change', (e) => {
      themeDraft.applyAllInNote = Boolean(e.target.checked);
      renderThemeRecolorPopover(menu);
    });

    bindSafeTap(menu.querySelector('#soThemeApplyBtn'), () => applySemanticThemeRecolor());
    scheduleFloatingReposition();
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
      <div class="so-pop-title">Giriş &amp; Avuç İçi Reddi</div>
      <div class="so-ink-mode-switch">
        <button type="button" class="so-ink-mode-opt ${prefs.inputMode === 'pen-only' ? 'active' : ''}" data-imode="pen-only">Sadece Kalem</button>
        <button type="button" class="so-ink-mode-opt ${prefs.inputMode === 'touch-draw' ? 'active' : ''}" data-imode="touch-draw">Dokunarak Çiz</button>
      </div>
      <div class="so-pop-hint">${prefs.inputMode === 'pen-only' ? 'Kalem çizer, tek/iki parmak sayfayı kaydırır (Scribble kapalı).' : 'Pasif stylus/parmakla 1 parmak çizer, 2 parmak sayfayı kaydırır.'}</div>

      <div class="so-pop-sep"></div>
      <label class="so-pop-check-row strong">
        <input type="checkbox" id="soSnapMasterChk" ${prefs.holdSnap ? 'checked' : ''}/>
        <span>✨ Hold-to-Snap (~400ms beklet)</span>
      </label>
      <div class="so-pop-hint">Normal el yazısı değiştirilmez; yalnız vuruş sonunda ~400ms sabit tutulursa düzeltir (şekiller otomatik 'Şekil' rolü alır).</div>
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
      bindSafeTap(btn, () => {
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
      chk.addEventListener('change', () => {
        prefs.snapCategories[chk.dataset.snapCat] = Boolean(chk.checked);
        savePrefs();
      });
    });

    menu.querySelectorAll('[data-cap-pos]').forEach(btn => {
      bindSafeTap(btn, () => {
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
    scheduleFloatingReposition();
  }

  function renderCustomSlotsRow() {
    const wrap = document.getElementById('soInkCustomSlots');
    if (!wrap) return;
    const isHl = prefs.tool === 'highlighter';
    const curColor = getActiveColor().toLowerCase();

    wrap.innerHTML = `<span class="so-slots-lbl">Özel:</span>` + customSlots.map((hex, idx) => {
      if (!hex) {
        return `<label class="so-ink-slot is-empty" data-slot-idx="${idx}" title="Kişisel renk slotu #${idx + 1} — renk kaydetmek için dokunun">` +
          `<input type="color" class="so-slot-native-picker" data-slot-add="${idx}" value="#0d9488" aria-label="Kişisel renk slotu ${idx + 1}"/>` +
          `<span>+</span>` +
          `</label>`;
      }
      const disp = resolveDisplayColor(hex, { isHighlighter: isHl });
      const active = curColor === hex.toLowerCase();
      return `<button type="button" class="so-ink-slot is-filled ${active ? 'active' : ''}" data-slot-filled="${idx}" style="background:${disp};" title="Kişisel Slot #${idx + 1} (${hex}) · Uzun bas veya sağ tıkla düzenle/sıfırla"></button>`;
    }).join('');

    // Boş slot: doğrudan native renk seçici açılır (iPad Safari tam uyumlu)
    wrap.querySelectorAll('[data-slot-add]').forEach(inp => {
      inp.addEventListener('pointerdown', e => e.stopPropagation());
      inp.addEventListener('change', (e) => {
        const idx = Number(inp.dataset.slotAdd);
        const val = e.target.value;
        if (val && idx >= 0 && idx < 5) {
          customSlots[idx] = val.toLowerCase();
          saveCustomSlots();
          setInkColor(val.toLowerCase());
        }
      });
    });

    // Dolu slot: kısa tık seçer, uzun basma (~480ms) veya sağ tık düzenle/sıfırla menüsünü açar
    wrap.querySelectorAll('[data-slot-filled]').forEach(btn => {
      const idx = Number(btn.dataset.slotFilled);
      let pressTimer = null;
      let longPressed = false;
      let startX = 0, startY = 0;

      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        longPressed = false;
        startX = e.clientX;
        startY = e.clientY;
        pressTimer = setTimeout(() => {
          longPressed = true;
          openSlotEditPopover(idx, btn);
        }, 480);
      });
      btn.addEventListener('pointermove', (e) => {
        if (pressTimer && Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
      });
      const clearPress = () => {
        if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
      };
      btn.addEventListener('pointerup', clearPress);
      btn.addEventListener('pointercancel', clearPress);
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        clearPress();
        openSlotEditPopover(idx, btn);
      });
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (longPressed) { longPressed = false; return; }
        const hex = customSlots[idx];
        if (hex) setInkColor(hex);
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
      const nextY = Math.max(108, Math.min(window.innerHeight - 250, origTop + (e.clientY - startY)));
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
    const maxY = Math.max(112, window.innerHeight - 260);
    const y = Math.max(108, Math.min(maxY, Number(prefs.capsuleY || 220)));
    cap.style.top = y + 'px';
    cap.classList.toggle('side-left', prefs.handSide === 'left');
    cap.classList.toggle('side-right', prefs.handSide !== 'left');
  }

  function refreshToolbarControls() {
    applyInputModeBodyClass();
    const bar = document.getElementById('soInkToolbar');
    if (bar) {
      bar.querySelectorAll('[data-ink-tool]').forEach(btn => {
        btn.classList.toggle('active', !pendingMathStamp && btn.dataset.inkTool === prefs.tool);
      });

      const eSub = document.getElementById('soInkEraserSubGroup');
      if (eSub) {
        eSub.style.display = (!pendingMathStamp && prefs.tool === 'eraser') ? 'inline-flex' : 'none';
        eSub.querySelectorAll('[data-eraser-mode]').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.eraserMode === prefs.eraserMode);
        });
        eSub.querySelectorAll('[data-eraser-size]').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.eraserSize === prefs.eraserSize);
        });
      }

      const sSub = document.getElementById('soInkSelectSubGroup');
      if (sSub) {
        sSub.style.display = (!pendingMathStamp && prefs.tool === 'select') ? 'inline-flex' : 'none';
        sSub.querySelectorAll('[data-select-mode]').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.selectMode === prefs.selectMode);
        });
        const fSel = document.getElementById('soInkSelectFilter');
        if (fSel) fSel.value = prefs.selectFilter || 'all';
      }

      const colorGroup = document.getElementById('soInkColorGroup');
      if (colorGroup) {
        const isHl = prefs.tool === 'highlighter';
        const palette = isHl ? HL_COLORS : QUICK_COLORS;
        const curColor = getActiveColor().toLowerCase();
        colorGroup.innerHTML = palette.map(c => {
          const disp = resolveDisplayColor(c.hex, { isHighlighter: isHl });
          return `<button type="button" class="so-ink-swatch ${curColor === c.hex.toLowerCase() ? 'active' : ''}" data-c="${c.hex}" style="background:${disp};" title="${c.name}" aria-label="${c.name}"></button>`;
        }).join('');
        colorGroup.querySelectorAll('[data-c]').forEach(btn => {
          bindSafeTap(btn, () => setInkColor(btn.dataset.c));
        });
      }

      renderCustomSlotsRow();

      const customInp = document.getElementById('soInkCustomColor');
      if (customInp) customInp.value = getActiveColor();

      bar.querySelectorAll('[data-ink-w]').forEach(btn => {
        btn.classList.toggle('active', Math.abs(Number(btn.dataset.inkW) - prefs.width) < 0.2);
      });

      const roleSel = document.getElementById('soInkRoleSelect');
      if (roleSel) roleSel.value = prefs.activeRole || 't';

      const tplSel = document.getElementById('soInkTplSelect');
      if (tplSel) tplSel.value = prefs.defaultTpl || 'grid';

      const inputBtn = document.getElementById('soInkInputModeBtn');
      if (inputBtn) {
        const isTouch = prefs.inputMode === 'touch-draw';
        inputBtn.textContent = isTouch ? '👆 Parmakla da' : '🖊️ Sadece Kalem';
        inputBtn.classList.toggle('active', isTouch);
        inputBtn.title = isTouch
          ? 'Parmakla da Çiz aktif (1 parmak çizer, 2 parmak kaydırır — Sadece Kalem moduna geçmek için dokunun)'
          : 'Sadece Kalem aktif (Avuç içi reddi açık, parmak sayfayı kaydırır — Parmakla da çizmek için dokunun)';
      }

      const mathBtn = document.getElementById('soInkMathBtn');
      if (mathBtn) mathBtn.classList.toggle('active', Boolean(pendingMathStamp));

      const placeBanner = document.getElementById('soInkPlacingBanner');
      if (placeBanner) {
        placeBanner.style.display = pendingMathStamp ? 'flex' : 'none';
        if (pendingMathStamp) {
          const k = pendingMathStamp.kind;
          let label = 'Yapı';
          if (k === 'solid3d' && window.soShapeSnap) {
            label = (window.soShapeSnap.SOLID3D_LIST || []).find(s => s.sh === pendingMathStamp.sym)?.label || '3B Cisim';
          } else if (k === 'widget' && window.soMathWidgets) {
            label = (window.soMathWidgets.WIDGET_LIST || []).find(w => w.widget === pendingMathStamp.sym && Boolean(w.rawMode) === Boolean(pendingMathStamp.rawMode))?.label || 'Grafik / Tablo';
          } else if (window.soShapeSnap) {
            label = (window.soShapeSnap.MATH_STAMP_LIST || []).find(m => m.sym === pendingMathStamp.sym)?.label || 'Yapı';
          }
          const icon = k === 'solid3d' ? '🧊' : (k === 'widget' ? '📊' : '∑');
          const txt = document.getElementById('soInkPlacingText');
          if (txt) {
            txt.textContent = `${icon} ${label} yerleştirme aktif — tuvalde istediğiniz noktaya dokunun veya sürükleyip boyut çizin`;
          }
        }
      }

      const spBtn = document.getElementById('soInkScratchpadBtn');
      if (spBtn) spBtn.classList.toggle('active', scratchpadOpen);
      window.soZoomBox?.refreshButtons?.();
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
      capBtn.innerHTML = isEr ? SVG_ICONS.eraser : (SVG_ICONS[prefs.lastPenTool] || SVG_ICONS.ballpoint);
      capBtn.classList.toggle('eraser-active', isEr);
      capBtn.title = isEr ? 'Silgi aktif — Kaleme geçmek için dokun' : 'Kalem aktif — Silgiye geçmek için dokun';
    }
    const capSelBtn = document.getElementById('soCapSelectBtn');
    if (capSelBtn) capSelBtn.classList.toggle('cap-active', prefs.tool === 'select');

    const capSpBtn = document.getElementById('soCapScratchpadBtn');
    if (capSpBtn) capSpBtn.classList.toggle('cap-active', scratchpadOpen);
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
    if (!show) {
      closeInkPopovers();
      clearSelection();
      cancelMathPlacement(true);
    }
  }

  function onEnterInkMode() {
    ensureInkUiMounted();
    showInkToolbarAndCapsule(true);
    hydrateAllInEditor();
  }

  function onLeaveInkMode() {
    abortActiveStroke();
    clearSelection();
    cancelMathPlacement(true);
    document.querySelectorAll('.inline-photo-card.ink-annotating').forEach(c => c.classList.remove('ink-annotating'));
    if (!scratchpadOpen) {
      showInkToolbarAndCapsule(false);
    }
  }

  // Global kısa yollar (Ctrl+Z, Ctrl+Y, Esc, Delete/Backspace, Ctrl+D)
  document.addEventListener('keydown', (e) => {
    if (!document.body.classList.contains('ink-mode') && !scratchpadOpen) return;
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) return;

    if (e.key === 'Escape') {
      if (pendingMathStamp) { cancelMathPlacement(false); e.preventDefault(); return; }
      if (selectionState) { clearSelection(); e.preventDefault(); return; }
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectionState && selectionState.itemIds.size) {
      deleteSelection();
      e.preventDefault();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selectionState && selectionState.itemIds.size) {
      duplicateSelection();
      e.preventDefault();
      return;
    }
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
    saveScratchpadAsNewNote,
    clearScratchpadDrawer,
    completeSelectionShapes,
    startStampPlacement,
    shrinkCanvasToFit,
    rotateSelectionBy,
    flipSelectionAxis,
    undoInk,
    redoInk,
    onEnterInkMode,
    onLeaveInkMode,
    rerenderAllVisibleBlocksForTheme,
    getPrefs: () => ({ ...prefs })
  };

  window.insertInkBlockInCard = (blockId) => window.soInk.insertInkBlockInCard(blockId);
  window.insertInkBlockInPremise = (blockId, prId) => window.soInk.insertInkBlockInPremise(blockId, prId);
  window.insertInkCardAfter = (idx) => window.soInk.insertInkCardAfter(idx);
  window.openInkOnPhoto = (photoId) => window.soInk.openInkOnPhoto(photoId);
  window.toggleScratchpadDrawer = (ev) => window.soInk.toggleScratchpadDrawer(ev);
})();
