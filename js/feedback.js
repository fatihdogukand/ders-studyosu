/* Sohbet Okulu — Hafif Geri Bildirim & Yönetici Raporlama Modülü */
(function () {
  const MODAL_ID = 'feedbackModal';
  const CATEGORY_META = {
    bug: { label: 'Hata', tag: 'HATA', badgeClass: 'fb-badge-bug' },
    missing: { label: 'Eksik', tag: 'EKSİK', badgeClass: 'fb-badge-missing' },
    idea: { label: 'Öneri', tag: 'ÖNERİ', badgeClass: 'fb-badge-idea' }
  };

  let state = {
    isAdmin: false,
    activeTab: 'submit',
    filter: 'all',
    reports: [],
    loadingReports: false,
    reportsLoaded: false,
    submitting: false,
    pendingDeleteId: null
  };

  let escHandler = null;

  function escHtml(str) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(String(str ?? ''));
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateTR(ms) {
    if (!ms) return 'Tarih yok';
    try {
      return new Date(ms).toLocaleString('tr-TR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_) {
      return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function formatDateCompact(ms) {
    if (!ms) return 'tarih-yok';
    try {
      const d = new Date(ms);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${y}-${m}-${day} ${hh}:${mm}`;
    } catch (_) {
      return 'tarih-yok';
    }
  }

  function getCategoryInfo(cat) {
    return CATEGORY_META[cat] || CATEGORY_META.bug;
  }

  function getFilteredReports() {
    if (state.filter === 'open') return state.reports.filter(r => r.status !== 'done');
    if (state.filter === 'done') return state.reports.filter(r => r.status === 'done');
    return state.reports;
  }

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function buildMarkdownExport(list) {
    const today = new Date().toISOString().slice(0, 10);
    const filterName = state.filter === 'open' ? 'Açık' : state.filter === 'done' ? 'Çözüldü' : 'Tümü';
    const lines = [
      `# Sohbet Okulu — Geri Bildirim Görev Listesi (${today})`,
      `Filtre: ${filterName} · Toplam: ${list.length} kayıt`,
      ''
    ];
    if (!list.length) {
      lines.push('_Bu filtrede kayıt bulunmuyor._');
    } else {
      for (const r of list) {
        const mark = r.status === 'done' ? 'x' : ' ';
        const tag = getCategoryInfo(r.category).tag;
        const cleanTitle = String(r.title || '').replace(/\s+/g, ' ').trim();
        const cleanMsg = String(r.message || '').replace(/\s+/g, ' ').trim();
        const dt = formatDateCompact(r.createdAt);
        const device = [r.userAgentShort, r.viewport].filter(Boolean).join(' ').trim() || 'Bilinmeyen cihaz';
        lines.push(`- [${mark}] [${tag}] ${cleanTitle} — ${cleanMsg} (${dt}, ${device})`);
      }
    }
    return lines.join('\n') + '\n';
  }

  function closeFeedbackModal() {
    const existing = document.getElementById(MODAL_ID);
    if (existing) existing.remove();
    if (escHandler) {
      document.removeEventListener('keydown', escHandler);
      escHandler = null;
    }
    state.pendingDeleteId = null;
  }

  function setStatusNotice(text, type) {
    const el = document.getElementById('fbFormStatus');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'fb-status-msg' + (type ? ` is-${type}` : '');
  }

  async function loadReports() {
    if (!state.isAdmin || typeof window.listFeedbackReports !== 'function') return;
    state.loadingReports = true;
    renderAdminPanel();
    try {
      const items = await window.listFeedbackReports();
      state.reports = Array.isArray(items) ? items : [];
      state.reportsLoaded = true;
    } catch (err) {
      state.reports = [];
      renderAdminPanel(`Raporlar yüklenemedi: ${err?.message || 'Bağlantı hatası'}`);
      return;
    } finally {
      state.loadingReports = false;
    }
    renderAdminPanel();
  }

  function renderAdminPanel(errorText) {
    const panel = document.getElementById('fbAdminPanel');
    if (!panel || !state.isAdmin) return;

    const openCount = state.reports.filter(r => r.status !== 'done').length;
    const doneCount = state.reports.filter(r => r.status === 'done').length;
    const filtered = getFilteredReports();

    let listHtml = '';
    if (state.loadingReports) {
      listHtml = '<div class="fb-empty">Raporlar yükleniyor...</div>';
    } else if (errorText) {
      listHtml = `<div class="fb-empty fb-empty-err">${escHtml(errorText)}</div>`;
    } else if (!filtered.length) {
      listHtml = '<div class="fb-empty">Bu görünümde rapor bulunmuyor.</div>';
    } else {
      listHtml = '<ul class="fb-report-list">' + filtered.map((r) => {
        const cat = getCategoryInfo(r.category);
        const isDone = r.status === 'done';
        const isConfirming = state.pendingDeleteId === r.id;
        const metaParts = [
          formatDateTR(r.createdAt),
          r.userAgentShort || '',
          r.viewport || '',
          r.appVersion ? `v${r.appVersion}` : '',
          r.senderEmail || 'anonim'
        ].filter(Boolean);

        return `
          <li class="fb-report-item ${isDone ? 'is-done' : ''}" data-id="${escHtml(r.id)}">
            <div class="fb-report-top">
              <div class="fb-report-badges">
                <span class="fb-badge ${cat.badgeClass}">${cat.tag}</span>
                <span class="fb-status-pill ${isDone ? 'is-done' : 'is-open'}">${isDone ? 'Çözüldü' : 'Açık'}</span>
              </div>
              <div class="fb-report-actions">
                <button type="button" class="card-mini-btn fb-act-toggle" data-id="${escHtml(r.id)}" data-next="${isDone ? 'open' : 'done'}">
                  ${isDone ? '↺ Tekrar Aç' : '✓ Çözüldü'}
                </button>
                <button type="button" class="card-mini-btn fb-act-delete ${isConfirming ? 'is-confirm' : ''}" data-id="${escHtml(r.id)}">
                  ${isConfirming ? 'Emin misiniz?' : '🗑 Sil'}
                </button>
              </div>
            </div>
            <div class="fb-report-title">${escHtml(r.title)}</div>
            <div class="fb-report-msg">${escHtml(r.message)}</div>
            <div class="fb-report-meta">${escHtml(metaParts.join(' · '))}</div>
          </li>
        `;
      }).join('') + '</ul>';
    }

    panel.innerHTML = `
      <div class="fb-admin-toolbar">
        <div class="fb-filter-group" role="group" aria-label="Rapor filtresi">
          <button type="button" class="fb-filter-btn ${state.filter === 'all' ? 'active' : ''}" data-filter="all">Tümü (${state.reports.length})</button>
          <button type="button" class="fb-filter-btn ${state.filter === 'open' ? 'active' : ''}" data-filter="open">Açık (${openCount})</button>
          <button type="button" class="fb-filter-btn ${state.filter === 'done' ? 'active' : ''}" data-filter="done">Çözüldü (${doneCount})</button>
        </div>
        <button type="button" class="card-mini-btn" id="fbBtnRefresh">↻ Yenile</button>
      </div>
      <div class="fb-export-bar">
        <button type="button" class="tool-btn" id="fbBtnExportMd" ${!filtered.length ? 'disabled' : ''}>⬇️ Markdown İndir (.md)</button>
        <button type="button" class="tool-btn" id="fbBtnExportJson" ${!state.reports.length ? 'disabled' : ''}>💾 JSON Yedek İndir (.json)</button>
      </div>
      <div class="fb-list-wrap">${listHtml}</div>
    `;

    panel.querySelectorAll('.fb-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.filter = btn.dataset.filter || 'all';
        state.pendingDeleteId = null;
        renderAdminPanel();
      });
    });

    const refreshBtn = panel.querySelector('#fbBtnRefresh');
    if (refreshBtn) refreshBtn.addEventListener('click', () => loadReports());

    const mdBtn = panel.querySelector('#fbBtnExportMd');
    if (mdBtn) {
      mdBtn.addEventListener('click', () => {
        const list = getFilteredReports();
        if (!list.length) return;
        const today = new Date().toISOString().slice(0, 10);
        triggerDownload(`sohbet-okulu-raporlar-${today}.md`, buildMarkdownExport(list), 'text/markdown;charset=utf-8');
      });
    }

    const jsonBtn = panel.querySelector('#fbBtnExportJson');
    if (jsonBtn) {
      jsonBtn.addEventListener('click', () => {
        if (!state.reports.length) return;
        const today = new Date().toISOString().slice(0, 10);
        const payload = {
          exportedAt: new Date().toISOString(),
          count: state.reports.length,
          reports: state.reports
        };
        triggerDownload(`sohbet-okulu-raporlar-yedek-${today}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
      });
    }

    panel.querySelectorAll('.fb-act-toggle').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const nextStatus = btn.dataset.next === 'done' ? 'done' : 'open';
        if (!id || typeof window.updateFeedbackReportStatus !== 'function') return;
        btn.disabled = true;
        try {
          const ok = await window.updateFeedbackReportStatus(id, nextStatus);
          if (ok) {
            const target = state.reports.find(item => item.id === id);
            if (target) target.status = nextStatus;
            renderAdminPanel();
          }
        } catch (err) {
          btn.disabled = false;
          if (typeof window.showLocalNotice === 'function') {
            window.showLocalNotice('Durum güncellenemedi: ' + (err?.message || 'Hata'), { durationMs: 3200 });
          }
        }
      });
    });

    panel.querySelectorAll('.fb-act-delete').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        if (!id || typeof window.deleteFeedbackReport !== 'function') return;
        if (state.pendingDeleteId !== id) {
          state.pendingDeleteId = id;
          renderAdminPanel();
          return;
        }
        btn.disabled = true;
        try {
          const ok = await window.deleteFeedbackReport(id);
          if (ok) {
            state.reports = state.reports.filter(item => item.id !== id);
            state.pendingDeleteId = null;
            renderAdminPanel();
          }
        } catch (err) {
          btn.disabled = false;
          state.pendingDeleteId = null;
          if (typeof window.showLocalNotice === 'function') {
            window.showLocalNotice('Rapor silinemedi: ' + (err?.message || 'Hata'), { durationMs: 3200 });
          }
        }
      });
    });
  }

  function switchTab(tabName) {
    if (tabName === 'admin' && !state.isAdmin) return;
    state.activeTab = tabName;
    const modal = document.getElementById(MODAL_ID);
    if (!modal) return;

    modal.querySelectorAll('.fb-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    const submitPanel = modal.querySelector('#fbSubmitPanel');
    const adminPanel = modal.querySelector('#fbAdminPanel');
    if (submitPanel) submitPanel.style.display = tabName === 'submit' ? '' : 'none';
    if (adminPanel) adminPanel.style.display = tabName === 'admin' ? '' : 'none';

    if (tabName === 'admin' && state.isAdmin && !state.reportsLoaded && !state.loadingReports) {
      loadReports();
    }
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (state.submitting) return;
    const form = e.currentTarget;
    const category = form.querySelector('input[name="fbCategory"]:checked')?.value || 'bug';
    const titleInput = form.querySelector('#fbTitleInput');
    const msgInput = form.querySelector('#fbMessageInput');
    const submitBtn = form.querySelector('#fbSubmitBtn');

    const title = (titleInput?.value || '').trim();
    const message = (msgInput?.value || '').trim();
    if (!title || !message) {
      setStatusNotice('Lütfen kısa başlık ve detay alanlarını doldurun.', 'error');
      return;
    }
    if (typeof window.submitFeedbackReport !== 'function') {
      setStatusNotice('Bulut servisi henüz hazır değil. Lütfen birkaç saniye sonra tekrar deneyin.', 'error');
      return;
    }

    state.submitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Gönderiliyor...';
    }
    setStatusNotice('', '');

    try {
      const res = await window.submitFeedbackReport({ category, title, message });
      if (res && res.ok) {
        if (titleInput) titleInput.value = '';
        if (msgInput) msgInput.value = '';
        state.reportsLoaded = false;
        setStatusNotice('Teşekkürler! Raporunuz başarıyla iletildi.', 'success');
        if (typeof window.showLocalNotice === 'function') {
          window.showLocalNotice('🐞 Raporunuz iletildi, teşekkürler!', { durationMs: 2800 });
        }
      } else {
        setStatusNotice(res?.error || 'Rapor gönderilemedi.', 'error');
      }
    } catch (err) {
      setStatusNotice('Gönderim başarısız oldu (çevrimdışı olabilirsiniz): ' + (err?.message || 'Hata'), 'error');
    } finally {
      state.submitting = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Gönder';
      }
    }
  }

  function openFeedbackModal() {
    closeFeedbackModal();

    const isAdmin = typeof window.isCloudOwnerAccount === 'function' && Boolean(window.isCloudOwnerAccount());
    state = {
      isAdmin,
      activeTab: 'submit',
      filter: 'all',
      reports: [],
      loadingReports: false,
      reportsLoaded: false,
      submitting: false,
      pendingDeleteId: null
    };

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open fb-modal-backdrop';
    backdrop.id = MODAL_ID;
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'fbModalTitle');

    const tabsHtml = isAdmin
      ? `<div class="fb-tabs" role="tablist">
           <button type="button" class="fb-tab-btn active" data-tab="submit" role="tab">🐞 Rapor Gönder</button>
           <button type="button" class="fb-tab-btn" data-tab="admin" role="tab">📋 Raporlar (Yönetici)</button>
         </div>`
      : '';

    const adminPanelHtml = isAdmin
      ? '<div id="fbAdminPanel" class="fb-admin-panel" style="display:none;"></div>'
      : '';

    backdrop.innerHTML = `
      <div class="modal-box fb-modal-box">
        <div class="modal-head">
          <h3 id="fbModalTitle" style="margin:0;font-size:16px;font-weight:700;">🐞 Geri Bildirim &amp; Raporla</h3>
          <button type="button" class="card-mini-btn" id="fbBtnClose">✕ Kapat</button>
        </div>
        ${tabsHtml}
        <div id="fbSubmitPanel" class="fb-submit-panel">
          <form id="fbReportForm" class="fb-form" novalidate>
            <div class="fb-field">
              <span class="fb-label">Tür</span>
              <div class="fb-cat-group">
                <label class="fb-cat-pill">
                  <input type="radio" name="fbCategory" value="bug" checked>
                  <span>🐞 Hata</span>
                </label>
                <label class="fb-cat-pill">
                  <input type="radio" name="fbCategory" value="missing">
                  <span>🧩 Eksik</span>
                </label>
                <label class="fb-cat-pill">
                  <input type="radio" name="fbCategory" value="idea">
                  <span>💡 Öneri</span>
                </label>
              </div>
            </div>
            <div class="fb-field">
              <label class="fb-label" for="fbTitleInput">Kısa Başlık</label>
              <input type="text" id="fbTitleInput" class="fb-input" maxlength="160" required placeholder="Örn: Mobilde kart sürüklerken ekran kayıyor">
            </div>
            <div class="fb-field">
              <label class="fb-label" for="fbMessageInput">Detay</label>
              <textarea id="fbMessageInput" class="fb-textarea" rows="5" maxlength="4000" required placeholder="Ne yaptığınızı, ne beklediğinizi veya hangi özelliğin eksik olduğunu kısaca yazın..."></textarea>
            </div>
            <div id="fbFormStatus" class="fb-status-msg" aria-live="polite"></div>
            <div class="fb-form-actions">
              <span class="fb-privacy-hint">Sürüm ve ekran bilgisi otomatik eklenir.</span>
              <button type="submit" class="tool-btn active" id="fbSubmitBtn">Gönder</button>
            </div>
          </form>
        </div>
        ${adminPanelHtml}
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeFeedbackModal();
    });

    const closeBtn = backdrop.querySelector('#fbBtnClose');
    if (closeBtn) closeBtn.addEventListener('click', closeFeedbackModal);

    const form = backdrop.querySelector('#fbReportForm');
    if (form) form.addEventListener('submit', handleFormSubmit);

    if (isAdmin) {
      backdrop.querySelectorAll('.fb-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab || 'submit'));
      });
    }

    escHandler = (e) => {
      if (e.key === 'Escape') closeFeedbackModal();
    };
    document.addEventListener('keydown', escHandler);

    document.body.appendChild(backdrop);
    const titleEl = backdrop.querySelector('#fbTitleInput');
    if (titleEl) setTimeout(() => titleEl.focus(), 30);
  }

  window.openFeedbackModal = openFeedbackModal;
  window.closeFeedbackModal = closeFeedbackModal;
})();
