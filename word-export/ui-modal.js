/**
 * Word Stüdyosu (Zero-Trace OMML) — 3-Tab Dual-Edition Modal UI
 * Shared core for both Klasik Sürüm and Neon Edition.
 * Tabs:
 *   1) note  — Not / Kart Aktar (Active note / selected cards + Deep Sanitizer + Pre-Flight Audit)
 *   2) paste — Serbest Metin & Çeviri (Paste & Convert + instant artifact banner + Live Preview)
 *   3) audit — Son Kontrol / Word Denetle (.docx Audit & Surgical Auto-Fix)
 */

import {
  PROFILES,
  loadConfig,
  saveConfig,
  applyProfile
} from './config.js';
import {
  extractNoteMarkdown,
  scanRawTextArtifacts
} from './sanitizer.js';
import {
  processTextForWord,
  exportTextToDocx,
  copyDocumentForWord
} from './pipeline.js';
import {
  auditDocxBuffer,
  fixDocxBuffer
} from './docx-auditor.js';

const DEMO_SAMPLE_TEXT = `# Deney 4: Sıvı Geçirgenliği Ölçümü

These values\u200B\u200Bare 7.4, 8.5\u00A0and 9.6 mL. Çekirdek örneğinin çapı $3.84\\text{ cm}$, uzunluğu $7.50\\text{ cm}$, ortam sıcaklığı 25 °C ve viskozite $0.891\\text{ cP}$ olarak kaydedilmiştir. EXP4 Lab Manual MS.pdf + 4

Darcy yasasına göre mutlak geçirgenlik $k_{abs}$ değeri, akış hızı $Q/A$ ile basınç gradyanı $\\Delta P / L$ arasındaki doğrusal ilişkiden hesaplanır:

$$k = \\frac{Q \\cdot \\mu \\cdot L}{A \\cdot \\Delta P}$$

| Ölçüm | Debi $Q$ (mL/s) | Basınç Farkı $\\Delta P$ (atm) |
| --- | --- | --- |
| 1 | 2.88 | 7.4 |
| 2 | 3.31 | 8.5 |
| 3 | 3.80 | 9.6 |

Regresyon analizinde R² = 0.9939 elde edilmiş, ortalama geçirgenlik 24.85 mD (2.485 × 10⁻² Darcy, H₂O) ve 10^-2 faktörü bulunmuştur [1, 2].

Küçük hatalar — çevresel etkiler (minor errors) — nedeniyle gözlemlenmiştir.

- **Önemli Sonuç:** Deney 2020–2025 standartlarına uygun olarak tamamlanmıştır…`;

let currentConfig = loadConfig();
let activeTab = 'note'; // 'note' | 'paste' | 'audit'
let useSelectedCardsOnly = false;
let passedSelectedBlockIds = new Set();
let passedNote = null;
let passedNotifyFn = null;
let passedEdition = null;
let pasteRawText = '';
let lastPasteBannerText = '';
let lastProcessed = null;
let debounceTimer = null;

// Tab 3 (.docx Audit & Auto-Fix) state
let loadedDocxBuffer = null;
let loadedDocxName = '';
let lastDocxAudit = null;
let lastDocxFixNote = '';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function detectEdition() {
  if (passedEdition === 'neon' || passedEdition === 'classic') return passedEdition;
  try {
    if (typeof location !== 'undefined' && /neon-edition/i.test(location.pathname)) return 'neon';
    if (typeof document !== 'undefined') {
      if (/Neon Edition/i.test(document.title)) return 'neon';
      const brandMark = document.querySelector('.brand-mark');
      if (brandMark && brandMark.textContent.trim() === 'NE') return 'neon';
    }
  } catch (_) {}
  return 'classic';
}

function ensureStudioStylesheet() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('wordStudioStylesheet')) return;
  const link = document.createElement('link');
  link.id = 'wordStudioStylesheet';
  link.rel = 'stylesheet';
  link.href = new URL('./word-studio.css', import.meta.url).href;
  document.head.appendChild(link);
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
  if (activeTab === 'paste') {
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
  const status = document.getElementById('weStatusMsg');
  if (status) {
    status.textContent = msg;
    setTimeout(() => { if (status.textContent === msg) status.textContent = ''; }, 4200);
  }
  if (typeof passedNotifyFn === 'function') {
    passedNotifyFn(msg);
    return;
  }
  if (typeof window.showStudioToast === 'function') {
    window.showStudioToast(msg, null, null, 3800);
  }
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function ensureModalDom() {
  ensureStudioStylesheet();
  let backdrop = document.getElementById('wordExportModal');
  if (backdrop) return backdrop;

  const quickProfiles = Object.values(PROFILES).filter(p => p.quickBar);

  backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.id = 'wordExportModal';
  backdrop.setAttribute('data-ws-edition', detectEdition());
  backdrop.innerHTML = `
    <div class="modal-box ws-modal-box" role="dialog" aria-modal="true" aria-label="Word Stüdyosu (Zero-Trace OMML)">
      <div class="ws-head">
        <div class="ws-title-group">
          <strong class="ws-title-main">📘 Word Stüdyosu (Zero-Trace OMML)</strong>
          <span class="ws-edition-chip" id="wsEditionChip">Klasik Sürüm</span>
        </div>
        <div class="ws-head-actions">
          <button type="button" class="ws-mini-btn" id="weToggleSettingsBtn">⚙ İnce Ayarlar ▾</button>
          <button type="button" class="ws-mini-btn" id="weCloseBtn">✕ Kapat</button>
        </div>
      </div>

      <div class="ws-tabs" role="tablist">
        <button type="button" class="ws-tab-btn active" role="tab" data-tab="note" id="weTabNote">📄 Not / Kart Aktar</button>
        <button type="button" class="ws-tab-btn" role="tab" data-tab="paste" id="weTabPaste">📋 Serbest Metin &amp; Çeviri</button>
        <button type="button" class="ws-tab-btn" role="tab" data-tab="audit" id="weTabAudit">🔍 Son Kontrol / Word Denetle (.docx)</button>
      </div>

      <!-- Ortak Profil & Hızlı Dil Çubuğu (Sekme 1 & 2) -->
      <div class="ws-profile-bar" id="wsProfileBar">
        <div class="ws-profile-pills" id="weProfilePills">
          <span class="ws-bar-label">Profil:</span>
          ${quickProfiles.map(p =>
            `<button type="button" class="ws-pill" data-profile="${p.id}" title="${escapeHtml(p.description)}">${escapeHtml(p.label)}</button>`
          ).join('')}
        </div>
        <div class="ws-bar-right">
          <span class="ws-bar-label">Dil:</span>
          <div class="ws-lang-switch" role="group" aria-label="Belge Dili">
            <button type="button" class="ws-lang-btn" data-lang="tr-TR" id="wsLangTr">TR</button>
            <button type="button" class="ws-lang-btn" data-lang="en-US" id="wsLangEn">EN</button>
          </div>
        </div>
      </div>

      <!-- İnce Ayarlar Paneli -->
      <div class="ws-settings-grid" id="weSettingsPanel" style="display:none;">
        <div class="ws-field-col">
          <span>Yazı Tipi</span>
          <select id="weOptFont">
            <option value="Times New Roman">Times New Roman</option>
            <option value="Calibri">Calibri</option>
            <option value="Cambria">Cambria</option>
            <option value="Arial">Arial</option>
          </select>
        </div>
        <div class="ws-field-col">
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
        <div class="ws-field-col">
          <span>Uzun Tire (—) Modu</span>
          <select id="weOptEmDash">
            <option value="smart">Akıllı (, / :)</option>
            <option value="comma">Virgül (, )</option>
            <option value="colon">İki Nokta (: )</option>
            <option value="hyphen">Kısa Tire (-)</option>
            <option value="off">Dokunma</option>
          </select>
        </div>
        <div class="ws-field-col">
          <span>Çarpı (×) İşareti</span>
          <select id="weOptTimesMode">
            <option value="plain_x">Düz x (Zero-Trace)</option>
            <option value="omml">Word Denklem (OMML)</option>
            <option value="symbol">Sembol (×)</option>
          </select>
        </div>
        <div class="ws-field-col">
          <span>Hizalama</span>
          <select id="weOptAlign">
            <option value="both">İki Yana Yaslı</option>
            <option value="left">Sola Hizalı</option>
          </select>
        </div>
        <label><input type="checkbox" id="weOptPlainUnits" /> Birimleri düz metne indir ($3.84 cm$)</label>
        <label><input type="checkbox" id="weOptPlainSci" /> Bilimsel üst simge ($10^{-2}$, $R^2$)</label>
        <label><input type="checkbox" id="weOptUnicodeScripts" /> Ham Unicode üs/alt dönüştür (R², H₂O)</label>
        <label><input type="checkbox" id="weOptPlainCarets" /> Düz üs notasyonu (10^-2, cm^2)</label>
        <label><input type="checkbox" id="weOptEqNums" /> Blok denklem numarası (1), (2)</label>
        <label><input type="checkbox" id="weOptSources" /> AI kaynak rozetlerini temizle</label>
        <label><input type="checkbox" id="weOptListBold" /> Madde başı aşırı kalınlığı sadeleştir</label>
        <label><input type="checkbox" id="weOptEnParens" /> Parantez içi basit İngilizceyi sil</label>
      </div>

      <!-- ANA GÖVDE -->
      <div class="ws-body">
        <!-- SEKME 1 & 2: 2 Sütunlu Aktar & Dönüştür Görünümü -->
        <div class="ws-grid-2col" id="wsConvertWorkspace">
          <!-- Sol Sütun: Kaynak -->
          <div class="ws-col">
            <!-- Sekme 1: Not / Kart Aktar -->
            <div class="ws-panel-card" id="weSourceNoteBox">
              <div class="ws-panel-head">
                <span class="ws-panel-title">Aktif Sohbet Okulu Notu</span>
              </div>
              <div class="ws-note-meta">
                <div>
                  <strong id="weActiveNoteTitle">Aktif Not</strong>
                  <span id="weActiveNoteMeta" style="color:var(--ws-muted);margin-left:6px;font-size:11.5px;"></span>
                </div>
                <div class="ws-note-checks">
                  <label id="weSelectedOnlyWrap" style="display:none;font-weight:700;color:var(--ws-accent);">
                    <input type="checkbox" id="weChkSelectedOnly" /> <span id="weSelectedOnlyLbl">Yalnız seçili kartlar</span>
                  </label>
                  <label><input type="checkbox" id="weChkPremises" /> Öncüller</label>
                  <label><input type="checkbox" id="weChkSideNotes" /> Yan notlar</label>
                </div>
              </div>
            </div>

            <!-- Sekme 2: Serbest Metin & Çeviri -->
            <div class="ws-panel-card" id="weSourcePasteBox" style="display:none;">
              <div class="ws-panel-head">
                <span class="ws-panel-title">DeepL / Çeviri / PDF / AI Ham Metin Girişi</span>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="ws-mini-btn" id="weLoadDemoBtn">🧪 Örnek Metin</button>
                  <button type="button" class="ws-mini-btn" id="weClearPasteBtn">🧹 Temizle</button>
                </div>
              </div>
              <div class="ws-paste-banner" id="wsPasteBanner" style="display:none;"></div>
              <textarea class="ws-textarea" id="wePasteInput" placeholder="DeepL, Google Translate, ChatGPT, Claude veya PDF'ten kopyalanmış metni buraya yapıştırın... Yapıştırıldığı anda gizli karakterler, Unicode üs/alt simgeler ve uzun tireler otomatik yakalanıp temizlenir."></textarea>
            </div>

            <!-- Canlı İstatistik Rozetleri -->
            <div class="ws-stats-bar" id="weStatsBar"></div>

            <!-- Uyarı Kutusu -->
            <div class="ws-warnings-box" id="weWarningsBox" style="display:none;"></div>
          </div>

          <!-- Sağ Sütun: Pre-Flight Audit + Canlı Word Önizleme -->
          <div class="ws-col">
            <div class="ws-audit-banner" id="wsAuditGateBanner">
              <span id="wsAuditGateText">Pre-Flight Denetim: İçerik bekleniyor...</span>
              <button type="button" class="ws-mini-btn danger-btn" id="wsForceCleanBtn" style="display:none;">⚡ Zorla Temizle</button>
            </div>
            <div class="ws-panel-card" style="padding:10px 12px;">
              <div class="ws-panel-head">
                <span class="ws-panel-title">Canlı Word Önizleme (Yerel Üs/Alt &amp; Saf MathML)</span>
                <span class="ws-status-msg" id="weStatusMsg"></span>
              </div>
              <div class="ws-preview-wrap" id="wePreviewArea"></div>
            </div>
          </div>
        </div>

        <!-- SEKME 3: Son Kontrol / Word Denetle (.docx Audit & Auto-Fix) -->
        <div class="ws-grid-2col" id="wsAuditWorkspace" style="display:none;">
          <!-- Sol Sütun: Dosya Yükleme & Onarım Ayarları -->
          <div class="ws-col">
            <div class="ws-panel-card">
              <div class="ws-panel-head">
                <span class="ws-panel-title">Word (.docx) Belgesi Yükle (%100 Çevrimdışı / Yerel)</span>
                <span class="ws-edition-chip" id="wsAuditFileChip" style="display:none;"></span>
              </div>
              <div class="ws-dropzone" id="wsDocxDropzone" tabindex="0" role="button" aria-label=".docx dosyası yükle">
                <div class="ws-dropzone-icon">📄</div>
                <div class="ws-dropzone-title">.docx dosyasını buraya sürükleyip bırakın veya seçin</div>
                <div class="ws-dropzone-sub">Hiçbir veri sunucuya gönderilmez · Stiller, tablolar, görseller ve &lt;m:oMath&gt; denklemleri korunur</div>
                <input type="file" id="wsDocxFileInput" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" style="display:none;" />
              </div>
            </div>

            <div class="ws-panel-card">
              <div class="ws-panel-head">
                <span class="ws-panel-title">Cerrahi Onarım (Auto-Fix) Seçenekleri</span>
              </div>
              <div class="ws-settings-grid" style="padding:0;border:none;background:transparent;">
                <div class="ws-field-col">
                  <span>Uzun Tire Onarımı</span>
                  <select id="wsAuditEmDash">
                    <option value="smart">Akıllı (, / :)</option>
                    <option value="comma">Virgül (, )</option>
                    <option value="colon">İki Nokta (: )</option>
                    <option value="hyphen">Kısa Tire (-)</option>
                    <option value="off">Dokunma</option>
                  </select>
                </div>
                <div class="ws-field-col">
                  <span>Çarpı (×) Onarımı</span>
                  <select id="wsAuditTimesMode">
                    <option value="plain_x">Düz x Yap (Zero-Trace)</option>
                    <option value="symbol">× Koru</option>
                  </select>
                </div>
                <label><input type="checkbox" id="wsAuditPlainCarets" checked /> Düz 10^-2 / R^2 ifadelerini üst simge yap</label>
              </div>
              <div id="wsAuditPartsSummary" style="font-size:11.5px;color:var(--ws-muted);"></div>
            </div>
          </div>

          <!-- Sağ Sütun: Denetim Özeti & Bulgu Listesi -->
          <div class="ws-col">
            <div class="ws-audit-banner" id="wsDocxAuditBanner">
              <span id="wsDocxAuditBannerText">Denetim için bir .docx dosyası yükleyin.</span>
            </div>

            <div class="ws-counters-grid" id="wsDocxCounters">
              <div class="ws-counter-card"><span class="ws-counter-val">-</span><span class="ws-counter-lbl">Gizli Karakter</span></div>
              <div class="ws-counter-card"><span class="ws-counter-val">-</span><span class="ws-counter-lbl">Kırılmaz/Garip Boşluk</span></div>
              <div class="ws-counter-card"><span class="ws-counter-val">-</span><span class="ws-counter-lbl">Ham Unicode Üs/Alt</span></div>
              <div class="ws-counter-card"><span class="ws-counter-val">-</span><span class="ws-counter-lbl">Uzun/Orta Tire</span></div>
              <div class="ws-counter-card"><span class="ws-counter-val">-</span><span class="ws-counter-lbl">Akıllı Tırnak/Üç Nokta</span></div>
              <div class="ws-counter-card"><span class="ws-counter-val">-</span><span class="ws-counter-lbl">Çarpı (×) / Eksi (−)</span></div>
            </div>

            <div class="ws-panel-card">
              <div class="ws-panel-head">
                <span class="ws-panel-title" id="wsFindingsTitle">Detaylı Denetim Bulguları</span>
                <span class="ws-status-msg" id="wsAuditStatusMsg"></span>
              </div>
              <div class="ws-findings-list" id="wsDocxFindingsList">
                <div style="font-size:12px;color:var(--ws-muted);">Belge yüklendiğinde word/document.xml, üstbilgi, altbilgi ve dipnotlardaki tüm görünmez karakterler, Unicode üs/alt simgeler ve AI izleri konumlarıyla listelenir.</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ALT EYLEM ÇUBUĞU -->
      <div class="ws-footer">
        <span class="ws-footer-meta">%100 istemci taraflı · Zero-Trace OMML · Gerçek DEFLATE .docx motoru</span>
        <div class="ws-actions" id="wsConvertActions">
          <button type="button" class="ws-action-btn" id="weCopyWordBtn">📋 Doğrudan Word'e Kopyala</button>
          <button type="button" class="ws-action-btn primary" id="weDownloadDocxBtn">📥 .docx İndir</button>
        </div>
        <div class="ws-actions" id="wsAuditActions" style="display:none;">
          <button type="button" class="ws-action-btn primary" id="wsFixAndDownloadBtn" disabled>🛠️ Otomatik Düzelt &amp; Temiz .docx İndir</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);

  // Backdrop click & Escape key
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeWordExportModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && backdrop.classList.contains('open')) {
      closeWordExportModal();
    }
  });

  backdrop.querySelector('#weCloseBtn').addEventListener('click', closeWordExportModal);

  // Tabs
  backdrop.querySelectorAll('.ws-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      syncUiFromState();
      if (activeTab !== 'audit') refreshPreview();
    });
  });

  // Profiles
  backdrop.querySelectorAll('.ws-pill[data-profile]').forEach(btn => {
    btn.addEventListener('click', () => {
      currentConfig = saveConfig(applyProfile(btn.dataset.profile, currentConfig));
      syncUiFromState();
      refreshPreview();
    });
  });

  // Quick Lang Switch (TR / EN)
  backdrop.querySelectorAll('.ws-lang-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentConfig = saveConfig({ ...currentConfig, lang: btn.dataset.lang });
      syncUiFromState();
      refreshPreview();
    });
  });

  // Toggle fine settings panel
  backdrop.querySelector('#weToggleSettingsBtn').addEventListener('click', () => {
    const panel = backdrop.querySelector('#weSettingsPanel');
    const isOpen = panel.style.display !== 'none';
    panel.style.display = isOpen ? 'none' : 'grid';
  });

  // Fine settings bindings
  const bindOpt = (id, key, transform = v => v) => {
    const el = backdrop.querySelector(`#${id}`);
    if (!el) return;
    el.addEventListener('change', () => {
      const val = el.type === 'checkbox' ? el.checked : transform(el.value);
      currentConfig = saveConfig({ ...currentConfig, [key]: val });
      syncUiFromState();
      refreshPreview();
    });
  };
  bindOpt('weOptFont', 'fontFamily');
  bindOpt('weOptSize', 'fontSizePt', Number);
  bindOpt('weOptSpacing', 'lineSpacing', Number);
  bindOpt('weOptEmDash', 'emDashMode');
  bindOpt('weOptTimesMode', 'timesMode');
  bindOpt('weOptAlign', 'alignment');
  bindOpt('weOptPlainUnits', 'plainUnits');
  bindOpt('weOptPlainSci', 'plainSciNotation');
  bindOpt('weOptUnicodeScripts', 'convertUnicodeScripts');
  bindOpt('weOptPlainCarets', 'convertPlainCarets');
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

  // Tab 2: Paste textarea with instant paste detection banner
  const pasteEl = backdrop.querySelector('#wePasteInput');
  pasteEl.addEventListener('paste', (e) => {
    const pasted = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    if (pasted) {
      const scan = scanRawTextArtifacts(pasted);
      lastPasteBannerText = scan.summary || 'Yapıştırılan metin tarandı: Gizli karakter veya AI izi bulunmadı.';
    }
    setTimeout(() => {
      pasteRawText = pasteEl.value;
      updatePasteBanner();
      refreshPreview();
    }, 0);
  });

  pasteEl.addEventListener('input', () => {
    pasteRawText = pasteEl.value;
    if (!pasteRawText.trim()) {
      lastPasteBannerText = '';
      updatePasteBanner();
    }
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(refreshPreview, 90);
  });

  backdrop.querySelector('#weLoadDemoBtn').addEventListener('click', () => {
    pasteRawText = DEMO_SAMPLE_TEXT;
    pasteEl.value = DEMO_SAMPLE_TEXT;
    const scan = scanRawTextArtifacts(DEMO_SAMPLE_TEXT);
    lastPasteBannerText = scan.summary;
    updatePasteBanner();
    refreshPreview();
  });

  backdrop.querySelector('#weClearPasteBtn').addEventListener('click', () => {
    pasteRawText = '';
    pasteEl.value = '';
    lastPasteBannerText = '';
    updatePasteBanner();
    refreshPreview();
  });

  // Force Clean button when Audit Gate warns
  backdrop.querySelector('#wsForceCleanBtn').addEventListener('click', () => {
    currentConfig = saveConfig({
      ...currentConfig,
      emDashMode: 'smart',
      normalizePunctuation: true,
      timesMode: 'plain_x',
      convertUnicodeScripts: true,
      convertPlainCarets: true,
      plainUnits: true,
      plainSciNotation: true,
      cleanSources: true
    });
    syncUiFromState();
    refreshPreview();
    notifyUser('⚡ Sıfır İz (Zero-Trace) temizlik kuralları zorla uygulandı.');
  });

  // Copy for Word button
  backdrop.querySelector('#weCopyWordBtn').addEventListener('click', async () => {
    if (!lastProcessed || !lastProcessed.blocks.length) {
      notifyUser('Kopyalanacak içerik bulunamadı.');
      return;
    }
    const res = await copyDocumentForWord(lastProcessed.blocks, currentConfig);
    if (res.ok) {
      const gateNote = lastProcessed.audit?.passed ? 'Denetim Geçti (0 iz)' : `Uyarı: ${lastProcessed.audit?.totalIssues} bulgu`;
      notifyUser(`✅ Word için panoya kopyalandı (${gateNote})! Word'de Ctrl+V yapabilirsiniz.`);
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
      const baseTitle = activeTab === 'note' && note?.title
        ? note.title
        : 'Sohbet_Okulu_ZeroTrace';
      const safeName = baseTitle.replace(/[^\w\s-ğüşıöçĞÜŞİÖÇ]/g, '').trim().replace(/\s+/g, '_') || 'Rapor';
      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = `${safeName}_${dateStr}.docx`;

      triggerBlobDownload(result.blob, filename);
      const gateTag = result.audit?.passed ? 'Pre-Flight: 0 iz' : `Uyarı: ${result.audit?.totalIssues} bulgu`;
      notifyUser(`✅ "${filename}" indirildi (${result.stats.totalOmmlCount} OMML · ${gateTag}).`);
    } catch (err) {
      notifyUser(`⚠️ .docx oluşturulamadı: ${err?.message || err}`);
    }
  });

  // Tab 3: .docx Dropzone & File Picker
  const dropzone = backdrop.querySelector('#wsDocxDropzone');
  const fileInput = backdrop.querySelector('#wsDocxFileInput');

  const handleDocxFile = async (file) => {
    if (!file) return;
    if (!/\.docx$/i.test(file.name)) {
      notifyUser('⚠️ Lütfen geçerli bir .docx dosyası seçin.');
      return;
    }
    try {
      loadedDocxName = file.name;
      loadedDocxBuffer = await file.arrayBuffer();
      lastDocxFixNote = '';
      await runLoadedDocxAudit();
    } catch (err) {
      notifyUser(`⚠️ .docx okunamadı: ${err?.message || err}`);
    }
  };

  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const f = e.dataTransfer?.files?.[0];
    if (f) handleDocxFile(f);
  });
  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    if (f) handleDocxFile(f);
    fileInput.value = '';
  });

  // Tab 3 option changes re-run audit on loaded file
  ['#wsAuditEmDash', '#wsAuditTimesMode', '#wsAuditPlainCarets'].forEach(sel => {
    backdrop.querySelector(sel).addEventListener('change', () => {
      if (loadedDocxBuffer) runLoadedDocxAudit();
    });
  });

  // Tab 3: Single-click Auto-Fix & Download Clean .docx
  backdrop.querySelector('#wsFixAndDownloadBtn').addEventListener('click', async () => {
    if (!loadedDocxBuffer) return;
    const opts = getAuditTabOptions();
    try {
      const fixed = await fixDocxBuffer(loadedDocxBuffer, {
        ...opts,
        fileName: loadedDocxName
      });
      const outName = loadedDocxName.replace(/\.docx$/i, '') + '-temiz.docx';
      triggerBlobDownload(fixed.blob, outName);

      loadedDocxBuffer = fixed.uint8.buffer.slice(fixed.uint8.byteOffset, fixed.uint8.byteOffset + fixed.uint8.byteLength);
      lastDocxAudit = fixed.afterAudit;
      lastDocxFixNote = `✅ Onarım tamamlandı (${fixed.beforeAudit.totalIssues} bulgu -> ${fixed.afterAudit.totalIssues} kaldı) · "${outName}" indirildi.`;
      renderDocxAuditReport();
      notifyUser(lastDocxFixNote);
    } catch (err) {
      notifyUser(`⚠️ .docx onarılamadı: ${err?.message || err}`);
    }
  });

  return backdrop;
}

function getAuditTabOptions() {
  const modal = document.getElementById('wordExportModal');
  if (!modal) return { emDashMode: 'smart', timesMode: 'plain_x', convertPlainCarets: true };
  return {
    emDashMode: modal.querySelector('#wsAuditEmDash')?.value || 'smart',
    timesMode: modal.querySelector('#wsAuditTimesMode')?.value || 'plain_x',
    convertPlainCarets: modal.querySelector('#wsAuditPlainCarets')?.checked !== false,
    convertUnicodeScripts: true,
    normalizePunctuation: true
  };
}

async function runLoadedDocxAudit() {
  if (!loadedDocxBuffer) return;
  const opts = getAuditTabOptions();
  try {
    lastDocxAudit = await auditDocxBuffer(loadedDocxBuffer, {
      ...opts,
      fileName: loadedDocxName
    });
    renderDocxAuditReport();
  } catch (err) {
    const banner = document.getElementById('wsDocxAuditBanner');
    const txt = document.getElementById('wsDocxAuditBannerText');
    if (banner && txt) {
      banner.className = 'ws-audit-banner fail';
      txt.textContent = `⚠️ Dosya denetlenemedi: ${err?.message || err}`;
    }
  }
}

function renderDocxAuditReport() {
  const modal = document.getElementById('wordExportModal');
  if (!modal) return;

  const chip = modal.querySelector('#wsAuditFileChip');
  const banner = modal.querySelector('#wsDocxAuditBanner');
  const bannerTxt = modal.querySelector('#wsDocxAuditBannerText');
  const countersEl = modal.querySelector('#wsDocxCounters');
  const findingsEl = modal.querySelector('#wsDocxFindingsList');
  const partsEl = modal.querySelector('#wsAuditPartsSummary');
  const statusEl = modal.querySelector('#wsAuditStatusMsg');
  const fixBtn = modal.querySelector('#wsFixAndDownloadBtn');

  if (!lastDocxAudit) {
    chip.style.display = 'none';
    fixBtn.disabled = true;
    return;
  }

  const r = lastDocxAudit;
  chip.style.display = 'inline-block';
  chip.textContent = r.fileName;
  fixBtn.disabled = false;
  statusEl.textContent = lastDocxFixNote;

  if (r.passed) {
    banner.className = 'ws-audit-banner pass';
    bannerTxt.textContent = `✅ Denetim Geçti: 0 Gizli Karakter | 0 Unicode Üs/Alt | 0 Uzun Tire | 0 Garip Boşluk (${r.totalParagraphs} paragraf · ${r.mathCount} <m:oMath> korundu)`;
  } else {
    banner.className = 'ws-audit-banner fail';
    bannerTxt.textContent = `⚠️ ${r.totalIssues} sorun tespit edildi (${r.totalParagraphs} paragraf tarandı · ${r.mathCount} <m:oMath> denklemi dokunulmadan korundu)`;
  }

  partsEl.textContent = `Taranan parçalar: ${r.scannedParts.map(p => `${p.label} (${p.paragraphs}p)`).join(' · ')}`;

  const cardSpecs = [
    ['Gizli Karakter', r.counts.invisible],
    ['Kırılmaz/Garip Boşluk', r.counts.specialSpace],
    ['Ham Unicode Üs/Alt', r.counts.unicodeScript],
    ['Uzun/Orta Tire', r.counts.longDash],
    ['Akıllı Tırnak/Üç Nokta', r.counts.smartPunct],
    ['Çarpı (×) / Eksi (−)', r.counts.timesAndMinus]
  ];

  countersEl.innerHTML = cardSpecs.map(([label, val]) => `
    <div class="ws-counter-card ${val === 0 ? 'clean' : 'dirty'}">
      <span class="ws-counter-val">${val}</span>
      <span class="ws-counter-lbl">${escapeHtml(label)}</span>
    </div>
  `).join('');

  if (!r.findings.length) {
    findingsEl.innerHTML = `<div style="font-size:12.5px;font-weight:650;color:var(--ws-pass);">🎉 Belgede hiçbir görünmez karakter, kırılmaz boşluk, ham Unicode üs/alt simge veya AI izi bulunmadı.</div>`;
  } else {
    findingsEl.innerHTML = r.findings.map(f => `
      <div class="ws-finding-row">
        <div class="ws-finding-meta">
          <span class="ws-code-pill">${escapeHtml(f.codePoint)}</span>
          <span class="ws-loc-pill">${escapeHtml(f.location)}</span>
          <span class="ws-cat-pill">· ${escapeHtml(f.categoryLabel)}</span>
        </div>
        <div class="ws-finding-ctx">${escapeHtml(f.contextBefore)}<mark class="ws-audit-hit">${escapeHtml(f.contextMatch)}</mark>${escapeHtml(f.contextAfter)}</div>
      </div>
    `).join('');
  }
}

function updatePasteBanner() {
  const el = document.getElementById('wsPasteBanner');
  if (!el) return;
  if (lastPasteBannerText && activeTab === 'paste') {
    el.style.display = 'block';
    el.textContent = `⚡ ${lastPasteBannerText}`;
  } else {
    el.style.display = 'none';
  }
}

function syncUiFromState() {
  const modal = document.getElementById('wordExportModal');
  if (!modal) return;

  // Edition badge & theme surface attribute
  const edition = detectEdition();
  modal.setAttribute('data-ws-edition', edition);
  const chip = modal.querySelector('#wsEditionChip');
  if (chip) chip.textContent = edition === 'neon' ? '⚡ Neon Edition' : '📘 Klasik Sürüm';

  // Tabs
  modal.querySelector('#weTabNote').classList.toggle('active', activeTab === 'note');
  modal.querySelector('#weTabPaste').classList.toggle('active', activeTab === 'paste');
  modal.querySelector('#weTabAudit').classList.toggle('active', activeTab === 'audit');

  const isAudit = activeTab === 'audit';
  modal.querySelector('#wsProfileBar').style.display = isAudit ? 'none' : 'flex';
  modal.querySelector('#wsConvertWorkspace').style.display = isAudit ? 'none' : 'grid';
  modal.querySelector('#wsAuditWorkspace').style.display = isAudit ? 'grid' : 'none';
  modal.querySelector('#wsConvertActions').style.display = isAudit ? 'none' : 'flex';
  modal.querySelector('#wsAuditActions').style.display = isAudit ? 'flex' : 'none';

  modal.querySelector('#weSourceNoteBox').style.display = activeTab === 'note' ? 'flex' : 'none';
  modal.querySelector('#weSourcePasteBox').style.display = activeTab === 'paste' ? 'flex' : 'none';
  if (isAudit) modal.querySelector('#weSettingsPanel').style.display = 'none';

  updatePasteBanner();

  // Profile pills
  modal.querySelectorAll('.ws-pill[data-profile]').forEach(p => {
    p.classList.toggle('active', p.dataset.profile === currentConfig.profile);
  });

  // Lang toggle
  modal.querySelector('#wsLangTr').classList.toggle('active', currentConfig.lang.toLowerCase().startsWith('tr'));
  modal.querySelector('#wsLangEn').classList.toggle('active', currentConfig.lang.toLowerCase().startsWith('en'));

  // Fine settings inputs
  modal.querySelector('#weOptFont').value = currentConfig.fontFamily;
  modal.querySelector('#weOptSize').value = String(currentConfig.fontSizePt);
  modal.querySelector('#weOptSpacing').value = String(currentConfig.lineSpacing);
  modal.querySelector('#weOptEmDash').value = currentConfig.emDashMode;
  modal.querySelector('#weOptTimesMode').value = currentConfig.timesMode;
  modal.querySelector('#weOptAlign').value = currentConfig.alignment;
  modal.querySelector('#weOptPlainUnits').checked = !!currentConfig.plainUnits;
  modal.querySelector('#weOptPlainSci').checked = !!currentConfig.plainSciNotation;
  modal.querySelector('#weOptUnicodeScripts').checked = !!currentConfig.convertUnicodeScripts;
  modal.querySelector('#weOptPlainCarets').checked = !!currentConfig.convertPlainCarets;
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
  if (!modal || activeTab === 'audit') return;

  const raw = getCurrentSourceText();
  const statsBar = modal.querySelector('#weStatsBar');
  const warnBox = modal.querySelector('#weWarningsBox');
  const previewArea = modal.querySelector('#wePreviewArea');
  const gateBanner = modal.querySelector('#wsAuditGateBanner');
  const gateText = modal.querySelector('#wsAuditGateText');
  const forceBtn = modal.querySelector('#wsForceCleanBtn');

  if (!raw.trim()) {
    lastProcessed = null;
    statsBar.innerHTML = `<span class="ws-stat-badge">İçerik bekleniyor...</span>`;
    warnBox.style.display = 'none';
    gateBanner.className = 'ws-audit-banner';
    gateText.textContent = 'Pre-Flight Denetim: Dönüştürülecek metin bekleniyor.';
    forceBtn.style.display = 'none';
    previewArea.innerHTML = `<p style="color:#64748b;font-size:13px;margin:0;">Önizleme için aktif bir not seçin veya "Serbest Metin &amp; Çeviri" sekmesine metin yapıştırın.</p>`;
    return;
  }

  const res = processTextForWord(raw, currentConfig);
  lastProcessed = res;

  // Pre-Flight Audit Gate banner
  if (res.audit.passed) {
    gateBanner.className = 'ws-audit-banner pass';
    gateText.textContent = `✅ ${res.audit.badgeText}`;
    forceBtn.style.display = 'none';
  } else {
    gateBanner.className = 'ws-audit-banner fail';
    gateText.textContent = `⚠️ ${res.audit.badgeText}`;
    forceBtn.style.display = 'inline-flex';
  }

  const numOk = res.numericCheck.ok;
  const numBadge = numOk
    ? `<span class="ws-stat-badge ok">✅ Sayısal doğrulama: Tam (${res.numericCheck.afterCount} değer)</span>`
    : `<span class="ws-stat-badge warn">⚠️ Sayısal doğrulama: Eksik (${escapeHtml(res.numericCheck.missing.join(', '))})</span>`;

  const dashBadge = res.stats.remainingLongDashes === 0
    ? `<span class="ws-stat-badge ok">✂️ ${res.stats.emDashesCleaned} uzun tire (0 kaldı)</span>`
    : `<span class="ws-stat-badge warn">⚠️ ${res.stats.remainingLongDashes} uzun tire kaldı</span>`;

  statsBar.innerHTML = [
    dashBadge,
    res.stats.invisibleRemoved > 0 ? `<span class="ws-stat-badge ok">👻 ${res.stats.invisibleRemoved} gizli karakter silindi</span>` : '',
    res.stats.unicodeScriptsConverted + res.stats.plainCaretsConverted > 0
      ? `<span class="ws-stat-badge ok">x² ${res.stats.unicodeScriptsConverted + res.stats.plainCaretsConverted} yerel üs/alt</span>`
      : '',
    `<span class="ws-stat-badge">📏 ${res.stats.unitsFlattened} birim düz metin</span>`,
    `<span class="ws-stat-badge">∑ ${res.stats.totalOmmlCount} OMML denklem</span>`,
    res.stats.sourcesCleaned > 0 ? `<span class="ws-stat-badge">🧹 ${res.stats.sourcesCleaned} kaynak silindi</span>` : '',
    numBadge
  ].filter(Boolean).join('');

  if (res.warnings.length > 0) {
    warnBox.style.display = 'block';
    warnBox.innerHTML = `<strong>Uyarılar:</strong><ul style="margin:4px 0 0 18px;padding:0;">${res.warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('')}</ul>`;
  } else {
    warnBox.style.display = 'none';
  }

  previewArea.innerHTML = res.previewHtml;
}

export function openWordExportModal(options = {}) {
  passedEdition = options.edition || null;
  const modal = ensureModalDom();
  passedNote = options.note || null;
  passedNotifyFn = typeof options.notify === 'function' ? options.notify : null;
  passedSelectedBlockIds = options.selectedBlockIds instanceof Set
    ? new Set(options.selectedBlockIds)
    : (Array.isArray(options.selectedBlockIds) ? new Set(options.selectedBlockIds) : new Set());
  const { selectedIds } = getActiveNoteContext();

  if (options.tab === 'paste' || options.tab === 'note' || options.tab === 'audit') {
    activeTab = options.tab;
  }

  if (options.selectedOnly && selectedIds.size > 0) {
    activeTab = 'note';
    useSelectedCardsOnly = true;
  } else if (options.selectedOnly === false) {
    useSelectedCardsOnly = false;
  }

  if (typeof options.initialText === 'string') {
    activeTab = 'paste';
    pasteRawText = options.initialText;
    const pasteEl = modal.querySelector('#wePasteInput');
    if (pasteEl) pasteEl.value = pasteRawText;
    const scan = scanRawTextArtifacts(pasteRawText);
    lastPasteBannerText = scan.summary;
  }

  syncUiFromState();
  if (activeTab !== 'audit') refreshPreview();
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
