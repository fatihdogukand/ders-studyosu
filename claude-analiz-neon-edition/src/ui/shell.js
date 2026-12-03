import { store } from '../core/store.js';
import { bus } from '../core/bus.js';
import { commands } from '../core/commands.js';
import { NE_VERSION } from '../version.js';

const FONT_URLS = {
  jakarta: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap',
  inter: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
  newsreader: 'https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;1,6..72,400&display=swap',
  lora: 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,600;1,400&display=swap',
  merriweather: 'https://fonts.googleapis.com/css2?family=Merriweather:wght@400;700&display=swap',
  atkinson: 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&display=swap',
  comic: 'https://fonts.googleapis.com/css2?family=Comic+Neue:wght@400;700&display=swap',
  mono: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap'
};

export function applyTheme(themeKey) {
  const valid = ['kenar', 'warm', 'sage', 'nordic', 'sand', 'lavender', 'sepia', 'midnight'];
  const theme = valid.includes(themeKey) ? themeKey : 'kenar';
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem('ne_theme_hint', theme); } catch {}
  const sel = document.getElementById('themeSelect');
  if (sel && sel.value !== theme) sel.value = theme;
}

export function applyFont(fontKey) {
  const font = FONT_URLS[fontKey] ? fontKey : 'jakarta';
  document.documentElement.setAttribute('data-font', font);
  try { localStorage.setItem('ne_font_hint', font); } catch {}

  let link = document.getElementById('neActiveFontLink');
  if (!link) {
    link = document.createElement('link');
    link.id = 'neActiveFontLink';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }
  const href = FONT_URLS[font];
  if (link.getAttribute('href') !== href) {
    link.setAttribute('href', href);
  }

  const sel = document.getElementById('fontSelect');
  if (sel && sel.value !== font) sel.value = font;
}

export function applyMode(modeKey) {
  const valid = ['read', 'edit', 'focus', 'a4'];
  const mode = valid.includes(modeKey) ? modeKey : 'read';
  document.body.classList.remove('focus-mode', 'a4-mode', 'edit-mode');
  if (mode === 'focus') document.body.classList.add('focus-mode');
  if (mode === 'a4') document.body.classList.add('a4-mode');
  if (mode === 'edit') document.body.classList.add('edit-mode');

  document.querySelectorAll('.seg-btn[data-mode]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.mode === mode);
  });
}

export function applySidebarCollapsed(collapsed) {
  document.body.classList.toggle('sidebar-collapsed', Boolean(collapsed));
}

let autoThemeTimerId = null;

export function applyReadingPrefs() {
  const fontSizeRaw = Number(store.getSetting('fontSizePx', 15.5));
  const fontSizePx = Number.isFinite(fontSizeRaw) ? Math.min(24, Math.max(13, fontSizeRaw)) : 15.5;
  const mathScaleRaw = Number(store.getSetting('mathScalePct', 100));
  const mathScalePct = Number.isFinite(mathScaleRaw) ? Math.min(150, Math.max(80, mathScaleRaw)) : 100;
  const zoomRaw = Number(store.getSetting('zoomPct', 100));
  const zoomPct = Number.isFinite(zoomRaw) ? Math.min(135, Math.max(85, zoomRaw)) : 100;

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--reader-font-size', `${fontSizePx}px`);
  rootStyle.setProperty('--math-scale', String(mathScalePct / 100));
  rootStyle.setProperty('--note-zoom', String(zoomPct / 100));

  document.body.classList.toggle('fit-wide', Boolean(store.getSetting('fitWideContent', false)));
  document.body.classList.toggle('sidenotes-side', store.getSetting('sideNoteLayout', 'side') === 'side');
  document.body.classList.toggle('hide-premises', Boolean(store.getSetting('hidePremises', false)));
  document.body.classList.toggle('hide-sidenotes', Boolean(store.getSetting('hideSideNotes', false)));
}

export function syncAutoThemeTimer() {
  if (autoThemeTimerId) {
    clearInterval(autoThemeTimerId);
    autoThemeTimerId = null;
  }
  if (!store.getSetting('autoTheme', false)) return;

  const applyByHour = () => {
    if (!store.getSetting('autoTheme', false)) return;
    const h = new Date().getHours();
    const dayTheme = store.getSetting('dayTheme', 'kenar');
    applyTheme(h >= 7 && h < 20 ? (dayTheme === 'midnight' ? 'kenar' : dayTheme) : 'midnight');
  };

  applyByHour();
  autoThemeTimerId = setInterval(applyByHour, 10 * 60 * 1000);
}

export function setMobileSheet(sheet) {
  document.body.classList.remove('mobile-sheet-sidebar', 'mobile-sheet-right');
  if (sheet === 'sidebar') document.body.classList.add('mobile-sheet-sidebar');
  if (sheet === 'right') document.body.classList.add('mobile-sheet-right');

  document.querySelectorAll('.mob-tab-btn').forEach((btn) => {
    const target = btn.dataset.sheet;
    if (!target) return;
    btn.classList.toggle('is-active', target === sheet || (sheet === 'none' && target === 'none'));
  });
}

export function toggleRightbar() {
  if (window.innerWidth <= 720) {
    const open = document.body.classList.contains('mobile-sheet-right');
    setMobileSheet(open ? 'none' : 'right');
  } else {
    document.body.classList.toggle('right-open');
  }
}

export function updateBreadcrumb() {
  const el = document.getElementById('topbarBreadcrumb');
  if (!el) return;
  const noteId = store.ui.activeNoteId;
  if (!noteId) {
    el.textContent = 'Kütüphane';
    return;
  }
  const chain = store.getNoteBreadcrumb(noteId);
  el.replaceChildren();
  chain.forEach((item, idx) => {
    if (idx > 0) {
      const sep = document.createElement('span');
      sep.className = 'crumb-path';
      sep.textContent = '›';
      el.appendChild(sep);
    }
    const isLast = idx === chain.length - 1;
    const node = document.createElement(isLast ? 'strong' : 'span');
    if (!isLast) node.className = 'crumb-path';
    node.textContent = item.label;
    el.appendChild(node);
  });
}

function updateHistoryButtons({ canUndo, canRedo }) {
  const u = document.getElementById('undoBtn');
  const r = document.getElementById('redoBtn');
  if (u) u.disabled = !canUndo;
  if (r) r.disabled = !canRedo;
}

function updateStatusPill(state, label) {
  const dot = document.getElementById('statusDot');
  const text = document.getElementById('statusText');
  if (dot) dot.classList.toggle('is-saving', state === 'saving');
  if (text) text.textContent = label;
}

function updateCloudPill(state) {
  if (!state) return;
  const dot = document.getElementById('cloudDot');
  const text = document.getElementById('cloudText');
  const btn = document.getElementById('cloudPillBtn');
  const badge = document.getElementById('sbCloudBadge');

  let cls = '';
  let shortLabel = 'Bulut';
  let badgeLabel = 'Kapalı';
  let tip = 'Bulut v2 Eşitleme (İzole ne_* deposu)';

  switch (state.status) {
    case 'synced':
      cls = 'is-synced';
      shortLabel = 'Bulut';
      badgeLabel = 'Eşit';
      tip = `Bulut v2 eşitlendi (${state.user?.email || ''})`;
      break;
    case 'syncing':
    case 'connecting':
      cls = 'is-syncing';
      shortLabel = 'Eşitleniyor';
      badgeLabel = 'Eşitleniyor';
      tip = 'Bulut v2 ile eşitleniyor...';
      break;
    case 'pending':
      cls = 'is-pending';
      shortLabel = `Kuyruk (${state.pendingCount})`;
      badgeLabel = `${state.pendingCount}`;
      tip = `${state.pendingCount} değişiklik gönderilmeyi bekliyor`;
      break;
    case 'offline':
      cls = 'is-offline';
      shortLabel = 'Çevrimdışı';
      badgeLabel = 'Offline';
      tip = `Çevrimdışı (${state.pendingCount} değişiklik kuyrukta)`;
      break;
    case 'rules_error':
    case 'error':
      cls = 'is-error';
      shortLabel = 'Bulut !';
      badgeLabel = 'Hata';
      tip = state.lastError || 'Bulut hatası (ayrıntılar için tıklayın)';
      break;
    default:
      shortLabel = state.pendingCount > 0 ? `Bulut (${state.pendingCount})` : 'Bulut';
      badgeLabel = state.pendingCount > 0 ? `${state.pendingCount}` : 'Kapalı';
      break;
  }

  if (dot) dot.className = `cloud-dot${cls ? ` ${cls}` : ''}`;
  if (text) text.textContent = shortLabel;
  if (btn) btn.title = tip;
  if (badge) badge.textContent = badgeLabel;
}

export function initShell() {
  const sub = document.getElementById('brandSubVer');
  if (sub) sub.textContent = `Neon Edition · NE ${NE_VERSION}`;

  applyTheme(store.getSetting('theme', 'kenar'));
  applyFont(store.getSetting('font', 'jakarta'));
  applyMode(store.getSetting('mode', 'read'));
  applySidebarCollapsed(store.getSetting('sidebarCollapsed', false));
  applyReadingPrefs();
  syncAutoThemeTimer();
  updateHistoryButtons({ canUndo: commands.canUndo(), canRedo: commands.canRedo() });
  updateBreadcrumb();

  const themeSelect = document.getElementById('themeSelect');
  if (themeSelect) {
    themeSelect.addEventListener('change', (e) => {
      const val = e.target.value;
      applyTheme(val);
      if (store.getSetting('autoTheme', false)) {
        void commands.setSetting('autoTheme', false);
      }
      if (val !== 'midnight') {
        void commands.setSetting('dayTheme', val);
      }
      void commands.setSetting('theme', val);
    });
  }

  const fontSelect = document.getElementById('fontSelect');
  if (fontSelect) {
    fontSelect.addEventListener('change', (e) => {
      const val = e.target.value;
      applyFont(val);
      void commands.setSetting('font', val);
    });
  }

  bus.on('setting:changed', ({ key, value }) => {
    if (key === 'theme' && !store.getSetting('autoTheme', false)) applyTheme(value);
    if (key === 'font') applyFont(value);
    if (key === 'mode') applyMode(value);
    if (key === 'sidebarCollapsed') applySidebarCollapsed(value);
    if (
      key === 'fontSizePx' ||
      key === 'mathScalePct' ||
      key === 'zoomPct' ||
      key === 'fitWideContent' ||
      key === 'sideNoteLayout' ||
      key === 'hidePremises' ||
      key === 'hideSideNotes'
    ) {
      applyReadingPrefs();
    }
    if (key === 'autoTheme' || key === 'dayTheme') {
      syncAutoThemeTimer();
      if (key === 'autoTheme' && !value) {
        applyTheme(store.getSetting('theme', 'kenar'));
      }
    }
  });

  bus.on('history:changed', updateHistoryButtons);
  bus.on('note:selected', updateBreadcrumb);
  bus.on('note:changed', updateBreadcrumb);
  bus.on('folder:changed', updateBreadcrumb);

  bus.on('storage:saving', () => updateStatusPill('saving', 'Kaydediliyor...'));
  bus.on('storage:saved', ({ ms }) => updateStatusPill('ready', `Kaydedildi (${ms} ms)`));
  bus.on('cloud:state', updateCloudPill);
}
