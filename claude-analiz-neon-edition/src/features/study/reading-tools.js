import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { isPopoverOpen, openCustomPopover } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';

let spotlightOverlayEl = null;
let spotlightKeyHandler = null;

function clamp(num, min, max) {
  return Math.min(max, Math.max(min, num));
}

function createStepperRow({ label, getValueText, onStep, onReset }) {
  const row = document.createElement('div');
  row.className = 'appearance-row';

  const lbl = document.createElement('span');
  lbl.textContent = label;

  const ctrl = document.createElement('div');
  ctrl.className = 'appearance-ctrl';

  const minusBtn = document.createElement('button');
  minusBtn.type = 'button';
  minusBtn.className = 'tb-btn';
  minusBtn.textContent = '−';

  const valEl = document.createElement('span');
  valEl.className = 'appearance-val';
  valEl.textContent = getValueText();

  const plusBtn = document.createElement('button');
  plusBtn.type = 'button';
  plusBtn.className = 'tb-btn';
  plusBtn.textContent = '+';

  minusBtn.addEventListener('click', () => {
    onStep(-1);
    valEl.textContent = getValueText();
  });
  plusBtn.addEventListener('click', () => {
    onStep(1);
    valEl.textContent = getValueText();
  });

  ctrl.append(minusBtn, valEl, plusBtn);

  if (onReset) {
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'tb-btn';
    resetBtn.title = 'Sıfırla';
    resetBtn.textContent = '↺';
    resetBtn.addEventListener('click', () => {
      onReset();
      valEl.textContent = getValueText();
    });
    ctrl.appendChild(resetBtn);
  }

  row.append(lbl, ctrl);
  return row;
}

export function openAppearancePopover(anchorEl) {
  openCustomPopover(anchorEl, {
    title: 'Aa Görünüm & Okuma',
    width: 318,
    render: (contentEl) => {
      const wrap = document.createElement('div');
      wrap.className = 'appearance-wrap';

      wrap.appendChild(
        createStepperRow({
          label: 'Yazı Boyutu',
          getValueText: () => `${Number(store.getSetting('fontSizePx', 15.5)).toFixed(1).replace(/\.0$/, '')}px`,
          onStep: (dir) => {
            const cur = Number(store.getSetting('fontSizePx', 15.5));
            const next = clamp(Math.round((cur + dir * 1) * 10) / 10, 13, 24);
            void commands.setSetting('fontSizePx', next);
          }
        })
      );

      wrap.appendChild(
        createStepperRow({
          label: 'Formül Ölçeği',
          getValueText: () => `%${Math.round(Number(store.getSetting('mathScalePct', 100)))}`,
          onStep: (dir) => {
            const cur = Number(store.getSetting('mathScalePct', 100));
            const next = clamp(cur + dir * 10, 80, 150);
            void commands.setSetting('mathScalePct', next);
          }
        })
      );

      wrap.appendChild(
        createStepperRow({
          label: 'Sayfa Zoom',
          getValueText: () => `%${Math.round(Number(store.getSetting('zoomPct', 100)))}`,
          onStep: (dir) => {
            const cur = Number(store.getSetting('zoomPct', 100));
            const next = clamp(cur + dir * 5, 85, 135);
            void commands.setSetting('zoomPct', next);
          },
          onReset: () => {
            void commands.setSetting('zoomPct', 100);
          }
        })
      );

      // Side-note layout switcher
      const layoutRow = document.createElement('div');
      layoutRow.className = 'appearance-row';
      const layoutLbl = document.createElement('span');
      layoutLbl.textContent = 'Yan Not Konumu';
      const layoutCtrl = document.createElement('div');
      layoutCtrl.className = 'appearance-ctrl';

      const btnSide = document.createElement('button');
      btnSide.type = 'button';
      btnSide.className = 'tb-btn';
      btnSide.textContent = 'Sağ Kenar';

      const btnBelow = document.createElement('button');
      btnBelow.type = 'button';
      btnBelow.className = 'tb-btn';
      btnBelow.textContent = 'Kart Altı';

      const syncLayoutBtns = () => {
        const cur = store.getSetting('sideNoteLayout', 'side');
        btnSide.classList.toggle('is-active', cur === 'side');
        btnBelow.classList.toggle('is-active', cur === 'below');
      };
      btnSide.addEventListener('click', () => {
        void commands.setSetting('sideNoteLayout', 'side');
        syncLayoutBtns();
      });
      btnBelow.addEventListener('click', () => {
        void commands.setSetting('sideNoteLayout', 'below');
        syncLayoutBtns();
      });
      syncLayoutBtns();
      layoutCtrl.append(btnSide, btnBelow);
      layoutRow.append(layoutLbl, layoutCtrl);
      wrap.appendChild(layoutRow);

      const toggles = document.createElement('div');
      toggles.className = 'ctx-menu-list';

      const makeToggle = (settingKey, onLabel, offLabel) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ctx-menu-btn';
        const refresh = () => {
          const on = Boolean(store.getSetting(settingKey, false));
          btn.textContent = on ? onLabel : offLabel;
          btn.classList.toggle('is-active', on);
        };
        refresh();
        btn.addEventListener('click', () => {
          const next = !Boolean(store.getSetting(settingKey, false));
          void commands.setSetting(settingKey, next);
          refresh();
        });
        return btn;
      };

      toggles.append(
        makeToggle('hidePremises', '📌 Öncüller: Gizli (Aç)', '📌 Öncülleri Göster / Gizle'),
        makeToggle('hideSideNotes', '📝 Yan Notlar: Gizli (Aç)', '📝 Yan Notları Göster / Gizle'),
        makeToggle('fitWideContent', '↔ Geniş Tabloları Sığdır: Açık', '↔ Geniş Tabloları Sığdır'),
        makeToggle('autoTheme', '🌗 Saatlik Otomatik Tema: Açık', '🌗 Saatlik Otomatik Tema')
      );

      wrap.appendChild(toggles);
      contentEl.replaceChildren(wrap);
    }
  });
}

export function closeSpotlightInspector() {
  if (spotlightKeyHandler) {
    document.removeEventListener('keydown', spotlightKeyHandler);
    spotlightKeyHandler = null;
  }
  if (spotlightOverlayEl) {
    spotlightOverlayEl.remove();
    spotlightOverlayEl = null;
  }
}

export function openSpotlightInspector(sourceEl) {
  if (!sourceEl) {
    showToast('Yakınlaştırmak için not içinde bir tabloya veya formüle çift tıklayın.', { duration: 2800 });
    return;
  }
  closeSpotlightInspector();

  let scale = 1.15;
  const overlay = document.createElement('div');
  overlay.className = 'media-overlay spotlight-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Tablo ve Formül Spotlight İnceleyici');

  const dialog = document.createElement('div');
  dialog.className = 'spotlight-dialog';

  const head = document.createElement('div');
  head.className = 'cloud-head';
  const title = document.createElement('strong');
  title.textContent = sourceEl.tagName === 'TABLE' ? '📊 Tablo Spotlight' : '∑ Formül Spotlight';

  const tools = document.createElement('div');
  tools.className = 'cloud-actions';

  const btnOut = document.createElement('button');
  btnOut.type = 'button';
  btnOut.className = 'tb-btn';
  btnOut.textContent = '−';

  const pctEl = document.createElement('span');
  pctEl.className = 'tree-count';
  pctEl.textContent = `%${Math.round(scale * 100)}`;

  const btnReset = document.createElement('button');
  btnReset.type = 'button';
  btnReset.className = 'tb-btn';
  btnReset.textContent = '%100';

  const btnIn = document.createElement('button');
  btnIn.type = 'button';
  btnIn.className = 'tb-btn';
  btnIn.textContent = '+';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closeSpotlightInspector);

  tools.append(btnOut, pctEl, btnReset, btnIn, closeBtn);
  head.append(title, tools);

  const stage = document.createElement('div');
  stage.className = 'spotlight-stage';

  const inner = document.createElement('div');
  inner.className = 'spotlight-inner';
  inner.appendChild(sourceEl.cloneNode(true));
  stage.appendChild(inner);

  const applyScale = () => {
    inner.style.transform = `scale(${scale})`;
    inner.style.transformOrigin = 'top left';
    pctEl.textContent = `%${Math.round(scale * 100)}`;
  };
  applyScale();

  btnOut.addEventListener('click', () => {
    scale = clamp(Math.round((scale - 0.25) * 100) / 100, 0.75, 2.5);
    applyScale();
  });
  btnIn.addEventListener('click', () => {
    scale = clamp(Math.round((scale + 0.25) * 100) / 100, 0.75, 2.5);
    applyScale();
  });
  btnReset.addEventListener('click', () => {
    scale = 1;
    applyScale();
  });

  dialog.append(head, stage);
  overlay.appendChild(dialog);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeSpotlightInspector();
  });

  spotlightKeyHandler = (e) => {
    if (e.key === 'Escape' && !isPopoverOpen()) {
      closeSpotlightInspector();
    }
  };
  document.addEventListener('keydown', spotlightKeyHandler);

  document.body.appendChild(overlay);
  spotlightOverlayEl = overlay;
}
