/**
 * Humanize Word & Scientific Equation (OMML) Modal UI
 * Theme-aware (uses Sohbet Okulu CSS variables), self-contained, zero-touch on core styles.
 */

import {
  PROFILES,
  loadConfig,
  saveConfig,
  applyProfile
} from './config.js';
import { extractNoteMarkdown } from './sanitizer.js';
import {
  processTextForWord,
  exportTextToDocx,
  copyDocumentForWord
} from './pipeline.js';

const DEMO_SAMPLE_TEXT = `# Deney 4: Sıvı Geçirgenliği Ölçümü

Bu çalışmada silindirik çekirdek örneğinin çapı $3.84\\text{ cm}$ ve uzunluğu $7.50\\text{ cm}$ olarak ölçülmüştür. Deney sırasında ortam sıcaklığı $25\\ ^\\circ\\text{C}$ ve su viskozitesi $0.891\\text{ cP}$ olarak kaydedilmiştir. EXP4 Lab Manual MS.pdf + 4

Darcy yasasına göre mutlak geçirgenlik $k_{abs}$ değeri, akış hızı $Q/A$ ile basınç gradyanı $\\Delta P / L$ arasındaki doğrusal ilişkiden hesaplanır:

$$k = \\frac{Q \\cdot \\mu \\cdot L}{A \\cdot \\Delta P}$$

| Ölçüm | Debi $Q$ (mL/s) | Basınç Farkı $\\Delta P$ (atm) |
| --- | --- | --- |
| 1 | 2.88 | 7.4 |
| 2 | 3.31 | 8.5 |
| 3 | 3.80 | 9.6 |

Regresyon analizinde $R^2 = 0.9939$ elde edilmiş, ortalama geçirgenlik $24.85\\text{ mD}$ (teorik değer $24.89\\text{ mD}$, bağıl hata $0.16\\%$) ve eşdeğer katsayı $2.485 \\times 10^{-2}$ olarak bulunmuştur [1, 2].

Küçük hatalar — çevresel etkiler (minor errors) — nedeniyle gözlemlenmiştir.

- **Önemli Sonuç:** Deney 2020–2025 standartlarına uygun olarak tamamlanmıştır…`;

let currentConfig = loadConfig();
let activeSourceTab = 'note'; // 'note' | 'paste'
let useSelectedCardsOnly = false;
let passedSelectedBlockIds = new Set();
let passedNote = null;
let passedNotifyFn = null;
let pasteRawText = '';
let lastProcessed = null;
let debounceTimer = null;

function injectModalStyles() {
  if (document.getElementById('wordExportModalStyles')) return;
  const style = document.createElement('style');
  style.id = 'wordExportModalStyles';
  style.textContent = `
    #wordExportModal {
      --we-paper: var(--bg-paper, var(--surface, #ffffff));
      --we-subtle: var(--bg-subtle, var(--surface-2, #eef1ea));
      --we-text: var(--text-main, var(--ink, #18241e));
      --we-muted: var(--text-muted, var(--ink-soft, #5a6b62));
      --we-border: var(--border-soft, var(--line, rgba(24, 36, 30, 0.12)));
      --we-accent: var(--accent, #1e563f);
      --we-accent-soft: var(--accent-soft, rgba(30, 86, 63, 0.11));
      position: fixed;
      inset: 0;
      z-index: 9999;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 14px;
      background: rgba(15, 18, 24, 0.58);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      box-sizing: border-box;
      font-family: var(--font-body, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif);
      color: var(--we-text);
    }
    #wordExportModal.open {
      display: flex;
    }
    #wordExportModal .we-modal-box {
      max-width: 920px;
      width: 96vw;
      max-height: 90vh;
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 18px 20px;
      overflow: hidden;
      background: var(--we-paper);
      color: var(--we-text);
      border: 1px solid var(--we-border);
      border-radius: 16px;
      box-shadow: 0 18px 48px rgba(15, 23, 42, 0.24);
      box-sizing: border-box;
    }
    #wordExportModal .we-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    #wordExportModal .we-mini-btn {
      padding: 5px 10px;
      border-radius: 8px;
      border: 1px solid var(--we-border);
      background: var(--we-subtle);
      color: var(--we-text);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    #wordExportModal .we-mini-btn:hover {
      border-color: var(--we-accent);
    }
    #wordExportModal .we-action-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 36px;
      padding: 0 14px;
      border-radius: 10px;
      border: 1px solid var(--we-border);
      background: var(--we-subtle);
      color: var(--we-text);
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    #wordExportModal .we-action-btn:hover {
      border-color: var(--we-accent);
    }
    .we-scroll-body {
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding-right: 4px;
    }
    .we-tabs {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      border-bottom: 1px solid var(--we-border);
      padding-bottom: 8px;
    }
    .we-tab-btn {
      padding: 7px 13px;
      border-radius: 9px;
      border: 1px solid var(--we-border);
      background: var(--we-subtle);
      color: var(--we-text);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 150ms ease;
    }
    .we-tab-btn.active {
      background: var(--we-accent);
      color: #fff;
      border-color: var(--we-accent);
    }
    .we-profile-bar {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      background: var(--we-subtle);
      padding: 9px 12px;
      border-radius: 11px;
    }
    .we-profile-pills {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      align-items: center;
    }
    .we-pill {
      padding: 5px 11px;
      border-radius: 99px;
      border: 1px solid var(--we-border);
      background: var(--we-paper);
      color: var(--we-text);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .we-pill.active {
      background: var(--we-accent);
      color: #fff;
      border-color: var(--we-accent);
    }
    .we-settings-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 8px 12px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--we-subtle);
      font-size: 12px;
    }
    .we-settings-grid label {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      color: var(--we-text);
    }
    .we-settings-grid select,
    .we-settings-grid input[type="number"] {
      background: var(--we-paper);
      color: var(--we-text);
      border: 1px solid var(--we-border);
      border-radius: 7px;
      padding: 4px 7px;
      font-size: 12px;
      font-family: inherit;
    }
    .we-field-col {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .we-field-col span {
      font-weight: 600;
      color: var(--we-muted);
      font-size: 11px;
    }
    .we-source-box {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .we-note-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      padding: 9px 12px;
      border-radius: 10px;
      background: var(--we-subtle);
      font-size: 12.5px;
    }
    .we-textarea {
      width: 100%;
      min-height: 135px;
      max-height: 240px;
      resize: vertical;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--we-border);
      background: var(--we-paper);
      color: var(--we-text);
      font-family: var(--font-mono, monospace);
      font-size: 12.5px;
      line-height: 1.5;
      box-sizing: border-box;
    }
    .we-stats-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
    }
    .we-stat-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 99px;
      font-size: 11.5px;
      font-weight: 600;
      background: var(--we-accent-soft);
      color: var(--we-accent);
      border: 1px solid var(--we-border);
    }
    .we-stat-badge.ok {
      background: rgba(22, 163, 74, 0.13);
      color: #15803d;
    }
    .we-stat-badge.warn {
      background: rgba(217, 119, 6, 0.16);
      color: #b45309;
    }
    .we-warnings-box {
      padding: 8px 11px;
      border-radius: 9px;
      background: rgba(217, 119, 6, 0.12);
      border: 1px solid rgba(217, 119, 6, 0.3);
      color: #92400e;
      font-size: 12px;
      line-height: 1.45;
    }
    .we-preview-wrap {
      border: 1px solid var(--we-border);
      border-radius: 11px;
      background: #ffffff;
      color: #111827;
      padding: 16px 20px;
      min-height: 150px;
      max-height: 280px;
      overflow-y: auto;
      box-shadow: inset 0 1px 4px rgba(0, 0, 0, 0.04);
    }
    .we-preview-wrap math {
      font-family: 'Cambria Math', 'STIX Two Math', 'Times New Roman', serif;
      font-size: 1.04em;
    }
    .we-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--we-border);
    }
    .we-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .we-btn-primary {
      background: var(--we-accent) !important;
      color: #fff !important;
      border-color: var(--we-accent) !important;
      font-weight: 700;
    }
    @media (max-width: 640px) {
      #wordExportModal .we-modal-box {
        padding: 12px 13px;
        max-height: 94vh;
      }
      .we-footer {
        flex-direction: column;
        align-items: stretch;
      }
      .we-actions button {
        flex: 1;
        justify-content: center;
      }
    }
  `;
  document.head.appendChild(style);
}

function getActiveNoteContext() {
  if (passedNote) {
    return { note: passedNote, selectedIds: new Set(passedSelectedBlockIds) };
  }
  try {
    const appDb = typeof window.getAppDb === 'function' ? window.getAppDb() : null;
    if (!appDb || !Array.isArray(appDb.notes) || !appDb.notes.length) {
      return { note: null, selectedIds: new Set() };
    }
    const note = appDb.notes.find(n => n.id === appDb.activeNoteId) || appDb.notes[0];
    let selectedIds = new Set(passedSelectedBlockIds);
    if (!selectedIds.size) {
      try {
        if (typeof selectedBlockIds !== 'undefined' && selectedBlockIds instanceof Set) {
          selectedIds = new Set(selectedBlockIds);
        }
      } catch (_) {}
    }
    return { note, selectedIds };
  } catch (_) {
    return { note: null, selectedIds: new Set() };
  }
}

function getCurrentSourceText() {
  if (activeSourceTab === 'paste') {
    return pasteRawText;
  }
  const { note, selectedIds } = getActiveNoteContext();
  if (!note) return '';
  return extractNoteMarkdown(note, {
    selectedBlockIds: useSelectedCardsOnly && selectedIds.size ? selectedIds : null,
    includePremises: currentConfig.includePremises,
    includeSideNotes: currentConfig.includeSideNotes
  });
}

function notifyUser(msg) {
  if (typeof passedNotifyFn === 'function') {
    passedNotifyFn(msg);
    return;
  }
  if (typeof window.showStudioToast === 'function') {
    window.showStudioToast(msg, null, null, 3800);
  } else {
    const status = document.getElementById('weStatusMsg');
    if (status) {
      status.textContent = msg;
      setTimeout(() => { if (status.textContent === msg) status.textContent = ''; }, 3800);
    }
  }
}

function ensureModalDom() {
  injectModalStyles();
  let backdrop = document.getElementById('wordExportModal');
  if (backdrop) return backdrop;

  backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.id = 'wordExportModal';
  backdrop.innerHTML = `
    <div class="modal-box we-modal-box" role="dialog" aria-modal="true" aria-label="Word ve Bilimsel Denklem Dışa Aktarma">
      <div class="modal-head we-head" style="margin-bottom:0;">
        <strong style="font-size:15px;">📘 Humanize Word &amp; Bilimsel Denklem (OMML)</strong>
        <button type="button" class="card-mini-btn we-mini-btn" id="weCloseBtn">✕ Kapat</button>
      </div>

      <div class="we-tabs">
        <button type="button" class="we-tab-btn active" data-tab="note" id="weTabNote">📄 Mevcut Not / Seçili Kartlar</button>
        <button type="button" class="we-tab-btn" data-tab="paste" id="weTabPaste">📋 Serbest Bozuk Metin Yapıştır</button>
      </div>

      <div class="we-scroll-body">
        <!-- Profil & Ayarlar -->
        <div class="we-profile-bar">
          <div class="we-profile-pills" id="weProfilePills">
            <span style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-right:2px;">Profil:</span>
            ${Object.values(PROFILES).map(p =>
              `<button type="button" class="we-pill" data-profile="${p.id}" title="${p.description}">${p.label}</button>`
            ).join('')}
          </div>
          <button type="button" class="card-mini-btn we-mini-btn" id="weToggleSettingsBtn">⚙ İnce Ayarlar ▾</button>
        </div>

        <div class="we-settings-grid" id="weSettingsPanel" style="display:none;">
          <div class="we-field-col">
            <span>Yazı Tipi</span>
            <select id="weOptFont">
              <option value="Times New Roman">Times New Roman</option>
              <option value="Calibri">Calibri</option>
            </select>
          </div>
          <div class="we-field-col">
            <span>Punto / Satır Aralığı</span>
            <div style="display:flex;gap:5px;">
              <input type="number" id="weOptSize" min="9" max="16" step="1" style="width:62px;" />
              <select id="weOptSpacing" style="flex:1;">
                <option value="1.0">1.0</option>
                <option value="1.15">1.15</option>
                <option value="1.5">1.5</option>
                <option value="2.0">2.0</option>
              </select>
            </div>
          </div>
          <div class="we-field-col">
            <span>Uzun Tire (—) Temizliği</span>
            <select id="weOptEmDash">
              <option value="smart">Akıllı (, / :)</option>
              <option value="comma">Virgül (, )</option>
              <option value="hyphen">Kısa Tire (-)</option>
              <option value="off">Dokunma</option>
            </select>
          </div>
          <div class="we-field-col">
            <span>Hizalama</span>
            <select id="weOptAlign">
              <option value="both">İki Yana Yaslı</option>
              <option value="left">Sola Hizalı</option>
            </select>
          </div>
          <label><input type="checkbox" id="weOptPlainUnits" /> Birimleri düz metne indir ($3.84 cm$)</label>
          <label><input type="checkbox" id="weOptPlainSci" /> Bilimsel üst simge ($10^{-2}$, $R^2$)</label>
          <label><input type="checkbox" id="weOptEqNums" /> Blok denklem numarası (1), (2)</label>
          <label><input type="checkbox" id="weOptSources" /> AI kaynak rozetlerini temizle</label>
          <label><input type="checkbox" id="weOptListBold" /> Madde başı aşırı kalınlığı sadeleştir</label>
          <label><input type="checkbox" id="weOptEnParens" /> Parantez içi basit İngilizceyi sil</label>
        </div>

        <!-- Kaynak Sekme 1: Mevcut Not -->
        <div class="we-source-box" id="weSourceNoteBox">
          <div class="we-note-meta">
            <div>
              <strong id="weActiveNoteTitle">Aktif Not</strong>
              <span id="weActiveNoteMeta" style="color:var(--text-muted);margin-left:6px;font-size:11.5px;"></span>
            </div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;font-size:12px;">
              <label id="weSelectedOnlyWrap" style="display:none;align-items:center;gap:5px;cursor:pointer;font-weight:600;color:var(--accent);">
                <input type="checkbox" id="weChkSelectedOnly" /> <span id="weSelectedOnlyLbl">Yalnız seçili kartlar</span>
              </label>
              <label style="display:flex;align-items:center;gap:4px;cursor:pointer;">
                <input type="checkbox" id="weChkPremises" /> Öncüller
              </label>
              <label style="display:flex;align-items:center;gap:4px;cursor:pointer;">
                <input type="checkbox" id="weChkSideNotes" /> Yan notlar
              </label>
            </div>
          </div>
        </div>

        <!-- Kaynak Sekme 2: Serbest Metin -->
        <div class="we-source-box" id="weSourcePasteBox" style="display:none;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:12px;color:var(--text-muted);">ChatGPT / Claude / Gemini veya PDF'ten kopyalanmış bozuk metni doğrudan yapıştırın:</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="card-mini-btn we-mini-btn" id="weLoadDemoBtn">🧪 Örnek Lab Metni Yükle</button>
              <button type="button" class="card-mini-btn we-mini-btn" id="weClearPasteBtn">🧹 Temizle</button>
            </div>
          </div>
          <textarea class="we-textarea" id="wePasteInput" placeholder="Örn: Çapı $3.84\text{ cm}$, sıcaklık $25\ ^\circ\text{C}$... $$k = \frac{Q \cdot \mu \cdot L}{A \cdot \Delta P}$$"></textarea>
        </div>

        <!-- Canlı İstatistik Rozetleri -->
        <div class="we-stats-bar" id="weStatsBar"></div>

        <!-- Uyarı Kutusu -->
        <div class="we-warnings-box" id="weWarningsBox" style="display:none;"></div>

        <!-- Önizleme -->
        <div style="display:flex;flex-direction:column;gap:5px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:12px;color:var(--text-muted);">Word Önizleme (Saf MathML &amp; Akademik Düzen)</strong>
            <span id="weStatusMsg" style="font-size:12px;font-weight:600;color:var(--accent);"></span>
          </div>
          <div class="we-preview-wrap" id="wePreviewArea"></div>
        </div>
      </div>

      <div class="we-footer">
        <span style="font-size:11.5px;color:var(--we-muted);">%100 istemci taraflı · Sunucusuz · Gerçek düzenlenebilir OMML denklemler</span>
        <div class="we-actions">
          <button type="button" class="tool-btn we-action-btn" id="weCopyWordBtn">📋 Word İçin Kopyala (Ctrl+V)</button>
          <button type="button" class="tool-btn we-action-btn we-btn-primary" id="weDownloadDocxBtn">📥 .docx Olarak İndir</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);

  // Backdrop click & Escape key to close
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeWordExportModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && backdrop.classList.contains('open')) {
      closeWordExportModal();
    }
  });

  // Close button
  backdrop.querySelector('#weCloseBtn').addEventListener('click', closeWordExportModal);

  // Tabs
  backdrop.querySelectorAll('.we-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeSourceTab = btn.dataset.tab;
      syncUiFromState();
      refreshPreview();
    });
  });

  // Profiles
  backdrop.querySelectorAll('.we-pill[data-profile]').forEach(btn => {
    btn.addEventListener('click', () => {
      currentConfig = saveConfig(applyProfile(btn.dataset.profile, currentConfig));
      syncUiFromState();
      refreshPreview();
    });
  });

  // Toggle settings panel
  backdrop.querySelector('#weToggleSettingsBtn').addEventListener('click', () => {
    const panel = backdrop.querySelector('#weSettingsPanel');
    const isOpen = panel.style.display !== 'none';
    panel.style.display = isOpen ? 'none' : 'grid';
  });

  // Settings change listeners
  const bindOpt = (id, key, transform = v => v) => {
    const el = backdrop.querySelector(`#${id}`);
    if (!el) return;
    el.addEventListener('change', () => {
      const val = el.type === 'checkbox' ? el.checked : transform(el.value);
      currentConfig = saveConfig({ ...currentConfig, [key]: val });
      refreshPreview();
    });
  };
  bindOpt('weOptFont', 'fontFamily');
  bindOpt('weOptSize', 'fontSizePt', Number);
  bindOpt('weOptSpacing', 'lineSpacing', Number);
  bindOpt('weOptEmDash', 'emDashMode');
  bindOpt('weOptAlign', 'alignment');
  bindOpt('weOptPlainUnits', 'plainUnits');
  bindOpt('weOptPlainSci', 'plainSciNotation');
  bindOpt('weOptEqNums', 'equationNumbers');
  bindOpt('weOptSources', 'cleanSources');
  bindOpt('weOptListBold', 'simplifyListBold');
  bindOpt('weOptEnParens', 'stripBasicEnParens');
  bindOpt('weChkPremises', 'includePremises');
  bindOpt('weChkSideNotes', 'includeSideNotes');

  backdrop.querySelector('#weChkSelectedOnly').addEventListener('change', (e) => {
    useSelectedCardsOnly = e.target.checked;
    refreshPreview();
  });

  // Paste textarea
  const pasteEl = backdrop.querySelector('#wePasteInput');
  pasteEl.addEventListener('input', () => {
    pasteRawText = pasteEl.value;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(refreshPreview, 120);
  });

  backdrop.querySelector('#weLoadDemoBtn').addEventListener('click', () => {
    pasteRawText = DEMO_SAMPLE_TEXT;
    pasteEl.value = DEMO_SAMPLE_TEXT;
    refreshPreview();
  });

  backdrop.querySelector('#weClearPasteBtn').addEventListener('click', () => {
    pasteRawText = '';
    pasteEl.value = '';
    refreshPreview();
  });

  // Copy for Word button
  backdrop.querySelector('#weCopyWordBtn').addEventListener('click', async () => {
    if (!lastProcessed || !lastProcessed.blocks.length) {
      notifyUser('Kopyalanacak içerik bulunamadı.');
      return;
    }
    const res = await copyDocumentForWord(lastProcessed.blocks, currentConfig);
    if (res.ok) {
      notifyUser('✅ Word için panoya kopyalandı! Microsoft Word içinde doğrudan Ctrl+V yapabilirsiniz.');
    } else {
      notifyUser('⚠️ Pano erişimi engellendi; .docx olarak indirebilirsiniz.');
    }
  });

  // Download .docx button
  backdrop.querySelector('#weDownloadDocxBtn').addEventListener('click', async () => {
    const raw = getCurrentSourceText();
    if (!raw.trim()) {
      notifyUser('İndirilecek içerik bulunamadı.');
      return;
    }
    try {
      const result = await exportTextToDocx(raw, currentConfig);
      const { note } = getActiveNoteContext();
      const baseTitle = activeSourceTab === 'note' && note?.title
        ? note.title
        : 'Sohbet_Okulu_Rapor';
      const safeName = baseTitle.replace(/[^\w\s-ğüşıöçĞÜŞİÖÇ]/g, '').trim().replace(/\s+/g, '_') || 'Rapor';
      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = `${safeName}_${dateStr}.docx`;

      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      notifyUser(`✅ "${filename}" oluşturuldu (${result.stats.totalOmmlCount} OMML denklem).`);
    } catch (err) {
      notifyUser(`⚠️ .docx oluşturulamadı: ${err?.message || err}`);
    }
  });

  return backdrop;
}

function syncUiFromState() {
  const modal = document.getElementById('wordExportModal');
  if (!modal) return;

  // Tabs
  modal.querySelector('#weTabNote').classList.toggle('active', activeSourceTab === 'note');
  modal.querySelector('#weTabPaste').classList.toggle('active', activeSourceTab === 'paste');
  modal.querySelector('#weSourceNoteBox').style.display = activeSourceTab === 'note' ? 'flex' : 'none';
  modal.querySelector('#weSourcePasteBox').style.display = activeSourceTab === 'paste' ? 'flex' : 'none';

  // Profile pills
  modal.querySelectorAll('.we-pill[data-profile]').forEach(p => {
    p.classList.toggle('active', p.dataset.profile === currentConfig.profile);
  });

  // Settings inputs
  modal.querySelector('#weOptFont').value = currentConfig.fontFamily;
  modal.querySelector('#weOptSize').value = String(currentConfig.fontSizePt);
  modal.querySelector('#weOptSpacing').value = String(currentConfig.lineSpacing);
  modal.querySelector('#weOptEmDash').value = currentConfig.emDashMode;
  modal.querySelector('#weOptAlign').value = currentConfig.alignment;
  modal.querySelector('#weOptPlainUnits').checked = !!currentConfig.plainUnits;
  modal.querySelector('#weOptPlainSci').checked = !!currentConfig.plainSciNotation;
  modal.querySelector('#weOptEqNums').checked = !!currentConfig.equationNumbers;
  modal.querySelector('#weOptSources').checked = !!currentConfig.cleanSources;
  modal.querySelector('#weOptListBold').checked = !!currentConfig.simplifyListBold;
  modal.querySelector('#weOptEnParens').checked = !!currentConfig.stripBasicEnParens;
  modal.querySelector('#weChkPremises').checked = !!currentConfig.includePremises;
  modal.querySelector('#weChkSideNotes').checked = !!currentConfig.includeSideNotes;

  // Active note metadata
  const { note, selectedIds } = getActiveNoteContext();
  const titleEl = modal.querySelector('#weActiveNoteTitle');
  const metaEl = modal.querySelector('#weActiveNoteMeta');
  const selWrap = modal.querySelector('#weSelectedOnlyWrap');
  const selChk = modal.querySelector('#weChkSelectedOnly');
  const selLbl = modal.querySelector('#weSelectedOnlyLbl');

  if (note) {
    titleEl.textContent = note.title || 'İsimsiz Not';
    metaEl.textContent = `(${Array.isArray(note.blocks) ? note.blocks.length : 0} kart)`;
  } else {
    titleEl.textContent = 'Aktif not bulunamadı';
    metaEl.textContent = '';
  }

  if (selectedIds.size > 0) {
    selWrap.style.display = 'inline-flex';
    selChk.checked = useSelectedCardsOnly;
    selLbl.textContent = `Yalnız seçili kartlar (${selectedIds.size})`;
  } else {
    selWrap.style.display = 'none';
    useSelectedCardsOnly = false;
  }
}

function refreshPreview() {
  const modal = document.getElementById('wordExportModal');
  if (!modal) return;

  const raw = getCurrentSourceText();
  const statsBar = modal.querySelector('#weStatsBar');
  const warnBox = modal.querySelector('#weWarningsBox');
  const previewArea = modal.querySelector('#wePreviewArea');

  if (!raw.trim()) {
    lastProcessed = null;
    statsBar.innerHTML = `<span class="we-stat-badge">İçerik bekleniyor...</span>`;
    warnBox.style.display = 'none';
    previewArea.innerHTML = `<p style="color:#64748b;font-size:13px;margin:0;">Önizleme için aktif bir not seçin veya "Serbest Bozuk Metin Yapıştır" sekmesine metin yapıştırın.</p>`;
    return;
  }

  const res = processTextForWord(raw, currentConfig);
  lastProcessed = res;

  const numOk = res.numericCheck.ok;
  const numBadge = numOk
    ? `<span class="we-stat-badge ok">✅ Sayısal doğrulama: Tam (${res.numericCheck.afterCount} değer)</span>`
    : `<span class="we-stat-badge warn">⚠️ Sayısal doğrulama: Eksik (${res.numericCheck.missing.join(', ')})</span>`;

  const dashBadge = res.stats.remainingLongDashes === 0
    ? `<span class="we-stat-badge ok">✂️ ${res.stats.emDashesCleaned} uzun tire temizlendi (0 kaldı)</span>`
    : `<span class="we-stat-badge warn">⚠️ ${res.stats.remainingLongDashes} uzun tire kaldı (Tire modu: ${currentConfig.emDashMode})</span>`;

  statsBar.innerHTML = [
    dashBadge,
    `<span class="we-stat-badge">📏 ${res.stats.unitsFlattened} birim düz metne indirildi</span>`,
    `<span class="we-stat-badge">∑ ${res.stats.totalOmmlCount} denklem Word OMML'e çevrildi</span>`,
    res.stats.sourcesCleaned > 0 ? `<span class="we-stat-badge">🧹 ${res.stats.sourcesCleaned} AI kaynak etiketi silindi</span>` : '',
    numBadge
  ].filter(Boolean).join('');

  if (res.warnings.length > 0) {
    warnBox.style.display = 'block';
    warnBox.innerHTML = `<strong>Uyarılar:</strong><ul style="margin:4px 0 0 18px;padding:0;">${res.warnings.map(w => `<li>${w}</li>`).join('')}</ul>`;
  } else {
    warnBox.style.display = 'none';
  }

  previewArea.innerHTML = res.previewHtml;
}

export function openWordExportModal(options = {}) {
  const modal = ensureModalDom();
  passedNote = options.note || null;
  passedNotifyFn = typeof options.notify === 'function' ? options.notify : null;
  passedSelectedBlockIds = options.selectedBlockIds instanceof Set
    ? new Set(options.selectedBlockIds)
    : (Array.isArray(options.selectedBlockIds) ? new Set(options.selectedBlockIds) : new Set());
  const { selectedIds } = getActiveNoteContext();

  if (options.tab === 'paste') {
    activeSourceTab = 'paste';
  } else if (options.tab === 'note') {
    activeSourceTab = 'note';
  }

  if (options.selectedOnly && selectedIds.size > 0) {
    activeSourceTab = 'note';
    useSelectedCardsOnly = true;
  } else if (options.selectedOnly === false) {
    useSelectedCardsOnly = false;
  }

  if (typeof options.initialText === 'string') {
    activeSourceTab = 'paste';
    pasteRawText = options.initialText;
    const pasteEl = modal.querySelector('#wePasteInput');
    if (pasteEl) pasteEl.value = pasteRawText;
  }

  syncUiFromState();
  refreshPreview();
  modal.classList.add('open');
}

export function closeWordExportModal() {
  const modal = document.getElementById('wordExportModal');
  if (modal) modal.classList.remove('open');
}

// Register global hook for minimal onclick integration
if (typeof window !== 'undefined') {
  window.__wordExportOpen = openWordExportModal;
  window.closeWordExportModal = closeWordExportModal;
}
