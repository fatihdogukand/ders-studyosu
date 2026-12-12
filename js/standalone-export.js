    window.__SOHBET_CSS_FALLBACK = '';
    if (location.protocol.startsWith('http')) {
      fetch('./styles.css').then(r => r.ok ? r.text() : '').then(t => { if (t) window.__SOHBET_CSS_FALLBACK = t; }).catch(() => {});
    }
    function getLiveAppCssText() {
      if (window.__SOHBET_CSS_FALLBACK) return window.__SOHBET_CSS_FALLBACK;
      const inlineStyle = document.querySelector('head > style');
      if (inlineStyle && inlineStyle.textContent.trim()) return inlineStyle.textContent;
      let out = '';
      for (const sheet of Array.from(document.styleSheets || [])) {
        try {
          const href = sheet.href || '';
          if (href && (href.includes('fonts.googleapis') || href.includes('katex'))) continue;
          const rules = sheet.cssRules;
          if (rules) {
            for (let i = 0; i < rules.length; i++) out += rules[i].cssText + '\n';
          }
        } catch (_) {}
      }
      return out;
    }
    function buildStandaloneNoteHtml(note) {
      const APP_VER = '4.15.8';
      const safeTitle = escapeHtml(note.title || 'Ders Notu');
      const liveCss = getLiveAppCssText();
      const standaloneExtraCss = `
        .so-brand-chip {
          display: inline-flex; align-items: center; gap: 8px;
          padding: 4px 10px 4px 6px; border-radius: 10px;
          background: var(--bg-paper); border: 1px solid var(--border-soft);
          box-shadow: var(--shadow-card); flex-shrink: 0;
        }
        .so-brand-badge-icon {
          width: 24px; height: 24px; border-radius: 7px;
          background: #143528; display: grid; place-items: center; flex-shrink: 0;
        }
        .so-brand-name {
          font-family: var(--font-display); font-weight: 700; font-size: 14px;
          color: var(--text-main); letter-spacing: -0.01em; white-space: nowrap;
        }
        .so-fdd-badge {
          display: inline-flex; align-items: center; gap: 4px;
          padding: 2px 7px; border-radius: 6px;
          background: #143528; color: #d9e89c;
          font-family: var(--font-mono); font-size: 10.5px; font-weight: 700;
          letter-spacing: 0.04em; white-space: nowrap;
        }
        .so-standalone-footer {
          margin-top: 28px; padding: 14px 16px; border-radius: 14px;
          background: var(--bg-paper); border: 1px solid var(--border-soft);
          display: flex; align-items: center; justify-content: space-between;
          gap: 10px; flex-wrap: wrap; font-size: 12px; color: var(--text-muted);
        }
        .so-standalone-footer strong { color: var(--text-main); }
        .so-appearance-btn {
          background: transparent;
          border-color: var(--border-soft);
          color: var(--text-muted);
          opacity: 0.88;
        }
        .so-appearance-btn:hover,
        .so-appearance-btn.active {
          opacity: 1;
          background: var(--bg-paper);
          color: var(--text-main);
          border-color: var(--accent);
        }
        details.so-standalone-ink-drawer {
          margin: 10px 0;
          border: 1px solid var(--border-soft);
          border-radius: 12px;
          background: var(--bg-subtle);
          overflow: hidden;
        }
        details.so-standalone-ink-drawer > summary.so-standalone-ink-summary {
          list-style: none;
          cursor: pointer;
          padding: 8px 12px;
          font-size: 12.5px;
          font-weight: 700;
          color: var(--text-main);
          display: flex;
          align-items: center;
          gap: 6px;
          user-select: none;
          -webkit-user-select: none;
        }
        details.so-standalone-ink-drawer > summary.so-standalone-ink-summary::-webkit-details-marker { display: none; }
        details.so-standalone-ink-drawer > summary.so-standalone-ink-summary::before {
          content: '▸';
          font-size: 12px;
          color: var(--accent);
        }
        details.so-standalone-ink-drawer[open] > summary.so-standalone-ink-summary {
          border-bottom: 1px solid var(--border-soft);
        }
        details.so-standalone-ink-drawer[open] > summary.so-standalone-ink-summary::before {
          content: '▾';
        }
        details.so-standalone-ink-drawer > .so-ink-block {
          margin: 0 !important;
          border: none !important;
          border-radius: 0 !important;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        details.so-standalone-ink-drawer > .so-ink-block .so-ink-svg {
          display: block;
          max-width: 100%;
          height: auto;
        }
        @media (max-width: 480px) {
          .so-brand-name { display: none; }
        }
        @media print {
          .so-standalone-footer { border: none; border-top: 1px solid #ddd; border-radius: 0; margin-top: 18px; padding: 10px 0; }
          details.so-standalone-ink-drawer { border: none !important; background: transparent !important; }
          details.so-standalone-ink-drawer > summary.so-standalone-ink-summary { display: none !important; }
        }
      `;

      const wrapStandaloneInkDrawers = (rawHtml) => {
        const str = String(rawHtml || '');
        if (!str.includes('so-ink-block')) return str;
        const host = document.createElement('div');
        host.innerHTML = str;
        host.querySelectorAll('.so-ink-block').forEach(blk => {
          if (blk.closest('details.so-standalone-ink-drawer')) return;
          const isCollapsed = blk.getAttribute('data-ink-collapsed') === '1';
          const det = document.createElement('details');
          det.className = 'so-standalone-ink-drawer';
          if (!isCollapsed) det.setAttribute('open', '');
          const sum = document.createElement('summary');
          sum.className = 'so-standalone-ink-summary';
          sum.textContent = '✏️ Çizim Tuvali (Aç / Gizle)';
          blk.removeAttribute('data-ink-collapsed');
          blk.parentNode.insertBefore(det, blk);
          det.appendChild(sum);
          det.appendChild(blk);
        });
        return host.innerHTML;
      };

      const cleanNote = {
        id: String(note.id || 'shared_note'),
        title: String(note.title || 'Ders Notu'),
        progressBlockId: note.progressBlockId || null,
        progressRatio: Number(note.progressRatio || 0),
        createdAt: Number(note.createdAt || Date.now()),
        updatedAt: Number(note.updatedAt || Date.now()),
        blocks: (note.blocks || []).map((b, bi) => ({
          id: String(b.id || ('blk_' + bi)),
          role: String(b.role || ''),
          pin: ['red', 'yellow', 'purple'].includes(b.pin) ? b.pin : '',
          pageBreak: Boolean(b.pageBreak),
          premisesHidden: Boolean(b.premisesHidden),
          sideNotesHidden: Boolean(b.sideNotesHidden),
          premises: Array.isArray(b.premises) ? b.premises.map((p, pi) => ({
            id: String(p.id || ('pr_' + bi + '_' + pi)),
            align: ['left', 'full', 'right'].includes(p.align) ? p.align : 'full',
            customW: String(p.customW || ''),
            customH: String(p.customH || ''),
            html: wrapStandaloneInkDrawers(p.html || ''),
            mediaHtml: wrapStandaloneInkDrawers(p.mediaHtml || '')
          })) : [],
          html: wrapStandaloneInkDrawers(b.html || ''),
          sideNotes: Array.isArray(b.sideNotes) ? b.sideNotes.map((s, si) => ({
            id: String(s.id || ('sn_' + bi + '_' + si)),
            pos: s.pos === 'bottom' ? 'bottom' : 'right',
            offsetTop: Number(s.offsetTop || 0),
            customW: String(s.customW || ''),
            customH: String(s.customH || ''),
            html: wrapStandaloneInkDrawers(s.html ?? escapeHtml(s.text || ''))
          })) : []
        }))
      };

      const safeSettings = {
        theme: db.settings?.theme || 'kenar',
        font: db.settings?.font || 'jakarta',
        fontSizePx: Number(db.settings?.fontSizePx || 16),
        zoomPct: Number(db.settings?.zoomPct || 100),
        mathScalePct: Number(db.settings?.mathScalePct || 100),
        fitToScreen: db.settings?.fitToScreen !== false,
        a4View: Boolean(db.settings?.a4View),
        spotlightOn: Boolean(db.settings?.spotlightOn),
        dynamicMinutes: Number(db.settings?.dynamicMinutes || 0),
        viewportMode: db.settings?.viewportMode || 'auto'
      };

      const embeddedJson = JSON.stringify({
        brand: 'Sohbet Okulu',
        trademark: 'FDD',
        version: APP_VER,
        standalone: true,
        note: cleanNote,
        settings: safeSettings
      }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

      const standaloneScript = `
    const APP_VER = '${APP_VER}';
    const ROMANS = ['I.', 'II.', 'III.', 'IV.', 'V.', 'VI.'];
    const bootPayload = JSON.parse(document.getElementById('sohbetOkuluStandaloneData').textContent);
    let noteData = bootPayload.note;
    let settings = bootPayload.settings || { theme: 'kenar', font: 'jakarta', fontSizePx: 16, zoomPct: 100, mathScalePct: 100, fitToScreen: true, a4View: false, spotlightOn: false, dynamicMinutes: 0, viewportMode: 'auto' };

    let activeMultiFilters = new Set();
    let currentJumpCursor = -1;
    let selectedBlockIds = new Set();
    let openDropdownCardId = null;
    let mobileNavBarExpanded = false;
    let mobileReadOnly = window.innerWidth <= 640;
    let inNoteSearchOpen = false;
    let inNoteSearchQuery = '';
    let inNoteMatchElements = [];
    let inNoteMatchIndex = -1;
    let undoStack = [];
    let dynamicTimer = null;
    let inspectZoomScale = 1;
    let _uidSeq = 0;

    function uid(prefix = 'id') {
      _uidSeq = (_uidSeq + 1) % 10000;
      return prefix + '_' + Date.now() + '_' + _uidSeq;
    }
    function escapeHtml(str) { return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
    function escapeAttr(str) { return escapeHtml(str); }
    function stripHtml(html) {
      if (!html) return '';
      return String(html)
        .replace(/<img\\b[^>]*>/gi, ' ')
        .replace(/<(style|script)\\b[\\s\\S]*?<\\/\\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\\s+/g, ' ')
        .trim();
    }

    function isMobileUI() {
      const mode = settings.viewportMode || 'auto';
      if (mode === 'mobile') return true;
      if (mode === 'desktop') return false;
      return window.innerWidth <= 640;
    }
    function applyViewportModeClass() {
      document.body.classList.toggle('is-mobile-ui', isMobileUI());
      const sel = document.getElementById('viewportModeSelect');
      if (sel) sel.value = settings.viewportMode || 'auto';
    }
    function setViewportMode(mode) {
      settings.viewportMode = mode;
      applyViewportModeClass();
      mobileReadOnly = isMobileUI();
      if (isMobileUI()) document.getElementById('workspaceWrap')?.classList.add('right-collapsed');
      updateDrawerBackdrop();
      renderEditor();
    }
    window.addEventListener('resize', () => { applyViewportModeClass(); updateDrawerBackdrop(); });

    document.addEventListener('click', (e) => {
      if (openDropdownCardId && !e.target.closest('.card-actions')) {
        openDropdownCardId = null;
        document.querySelectorAll('.card-dropdown-menu.open').forEach(m => m.classList.remove('open'));
      }
    });

    function syncEmbeddedDataTag() {
      const el = document.getElementById('sohbetOkuluStandaloneData');
      if (!el) return;
      el.textContent = JSON.stringify({
        brand: 'Sohbet Okulu',
        trademark: 'FDD',
        version: APP_VER,
        standalone: true,
        note: noteData,
        settings
      }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
    }

    let studioToastTimer = null;
    function showStudioToast(msg, actionLabel = null, actionFn = null, durationMs = 5500) {
      const toast = document.getElementById('studioToast');
      const msgEl = document.getElementById('studioToastMsg');
      const actBtn = document.getElementById('studioToastAction');
      if (!toast || !msgEl || !actBtn) return;
      msgEl.textContent = msg;
      if (actionLabel && typeof actionFn === 'function') {
        actBtn.textContent = actionLabel;
        actBtn.style.display = 'inline-flex';
        actBtn.onclick = () => { hideStudioToast(); actionFn(); };
      } else {
        actBtn.style.display = 'none';
        actBtn.onclick = null;
      }
      toast.classList.add('open');
      if (studioToastTimer) clearTimeout(studioToastTimer);
      studioToastTimer = setTimeout(hideStudioToast, durationMs);
    }
    function hideStudioToast() {
      const toast = document.getElementById('studioToast');
      if (toast) toast.classList.remove('open');
      if (studioToastTimer) { clearTimeout(studioToastTimer); studioToastTimer = null; }
    }

    function pushUndo() {
      const snap = JSON.stringify(noteData);
      if (undoStack[undoStack.length - 1] === snap) return;
      undoStack.push(snap);
      if (undoStack.length > 30) undoStack.shift();
    }
    function undoLastAction() {
      if (!undoStack.length) return alert('Geri alınacak işlem yok.');
      noteData = JSON.parse(undoStack.pop());
      selectedBlockIds.clear();
      hideStudioToast();
      syncEmbeddedDataTag();
      renderEditor();
    }

    function applySettingsToDOM() {
      const basePx = Math.min(24, Math.max(13, Number(settings.fontSizePx || 16)));
      const zoomPct = Math.min(130, Math.max(80, Number(settings.zoomPct || 100)));
      const mathScalePct = Math.min(180, Math.max(80, Number(settings.mathScalePct || 100)));
      settings.fontSizePx = basePx;
      settings.zoomPct = zoomPct;
      settings.mathScalePct = mathScalePct;
      const effectivePx = Math.round(basePx * (zoomPct / 100) * 10) / 10;

      document.documentElement.setAttribute('data-theme', settings.theme || 'kenar');
      document.documentElement.setAttribute('data-font', settings.font || 'jakarta');
      document.documentElement.style.setProperty('--reader-font-px', effectivePx + 'px');
      document.documentElement.style.setProperty('--math-scale', String(mathScalePct / 100));

      const editorEl = document.getElementById('editorContainer');
      const spotOn = Boolean(settings.spotlightOn);
      if (editorEl) editorEl.classList.toggle('spotlight-on', spotOn);
      const spotBtn = document.getElementById('stickySpotlightBtn');
      if (spotBtn) {
        spotBtn.classList.toggle('active', spotOn);
        spotBtn.textContent = spotOn ? '⛶ Odak: Açık' : '⛶ Odak';
      }
      const fitOn = settings.fitToScreen !== false;
      const fitTag = document.getElementById('fitScreenStateTag');
      const fitRow = document.getElementById('btnFitScreenRow');
      if (fitTag) fitTag.textContent = fitOn ? 'Açık ✓' : 'Kapalı';
      if (fitRow) fitRow.classList.toggle('active-tool', fitOn);

      const a4On = Boolean(settings.a4View);
      document.body.classList.toggle('a4-view-mode', a4On);
      const a4Tag = document.getElementById('a4ViewStateTag');
      const a4Row = document.getElementById('btnA4ViewRow');
      if (a4Tag) a4Tag.textContent = a4On ? 'Açık ✓' : 'Kapalı';
      if (a4Row) a4Row.classList.toggle('active-tool', a4On);

      const lockBtn = document.getElementById('btnMobileReadLock');
      if (lockBtn) {
        lockBtn.classList.toggle('active', !mobileReadOnly);
        lockBtn.textContent = mobileReadOnly ? '📖 Okuma' : '✏️ Düzenle';
      }

      document.getElementById('themeSelect').value = settings.theme || 'kenar';
      document.getElementById('fontSelect').value = settings.font || 'jakarta';
      document.getElementById('fontSizeValueLabel').textContent = basePx + ' px';
      const zoomLbl = document.getElementById('zoomPctValueLabel');
      if (zoomLbl) zoomLbl.textContent = '%' + zoomPct;
      const mathLbl = document.getElementById('mathScaleValueLabel');
      if (mathLbl) mathLbl.textContent = 'fx %' + mathScalePct;
      document.getElementById('dynamicThemeSelect').value = String(settings.dynamicMinutes || 0);
      setupDynamicThemeTimer();
      syncEmbeddedDataTag();
    }

    function stepFontSize(delta) { settings.fontSizePx = Math.min(24, Math.max(13, Number(settings.fontSizePx || 16) + delta)); applySettingsToDOM(); }
    function stepZoomPct(delta) { settings.zoomPct = Math.min(130, Math.max(80, Number(settings.zoomPct || 100) + delta)); applySettingsToDOM(); renderEditor(); }
    function stepMathScale(delta) { settings.mathScalePct = Math.min(180, Math.max(80, Number(settings.mathScalePct || 100) + delta)); applySettingsToDOM(); renderEditor(); }
    function toggleFitToScreen() { settings.fitToScreen = !(settings.fitToScreen !== false); applySettingsToDOM(); renderEditor(); }
    function toggleA4ViewMode() { settings.a4View = !Boolean(settings.a4View); applySettingsToDOM(); renderEditor(); }
    function toggleMobileReadLock() { mobileReadOnly = !mobileReadOnly; applySettingsToDOM(); renderEditor(); }
    function setTheme(theme) { settings.theme = theme; document.documentElement.setAttribute('data-theme', theme); document.getElementById('themeSelect').value = theme; syncEmbeddedDataTag(); }
    function cycleThemeNow() { const all = ['kenar', 'warm', 'sage', 'nordic', 'sand', 'lavender', 'sepia', 'midnight']; setTheme(all[(all.indexOf(settings.theme) + 1) % all.length]); }
    function setFont(font) { settings.font = font; document.documentElement.setAttribute('data-font', font); syncEmbeddedDataTag(); }
    function setDynamicThemeInterval(mins) { settings.dynamicMinutes = Number(mins); if (settings.dynamicMinutes > 0) cycleThemeNow(); setupDynamicThemeTimer(); syncEmbeddedDataTag(); }
    function setupDynamicThemeTimer() {
      if (dynamicTimer) clearInterval(dynamicTimer);
      const mins = settings.dynamicMinutes;
      if (!mins) return;
      const dayThemes = ['kenar', 'warm', 'sage', 'nordic', 'sand', 'lavender', 'sepia'];
      dynamicTimer = setInterval(() => setTheme(dayThemes[(dayThemes.indexOf(settings.theme) + 1) % dayThemes.length]), mins * 60 * 1000);
    }

    function toggleSpotlight() {
      settings.spotlightOn = !settings.spotlightOn;
      applySettingsToDOM();
      if (settings.spotlightOn && !noteData.blocks.some(b => Boolean(b.pin) || /<mark\\b/i.test(b.html || ''))) {
        showStudioToast('Odak modu açık: pin veya vurgu eklediğiniz kartlar parlak kalır.');
      }
    }

    let studySeconds = 0, studyInterval = null;
    function toggleStudyTimer() {
      const btn = document.getElementById('studyTimerBtn');
      if (studyInterval) {
        clearInterval(studyInterval); studyInterval = null;
        if (btn) btn.textContent = '▶ Devam Et';
      } else {
        if (btn) btn.textContent = '⏸ Duraklat';
        studyInterval = setInterval(() => {
          studySeconds++;
          const m = String(Math.floor(studySeconds / 60)).padStart(2, '0');
          const s = String(studySeconds % 60).padStart(2, '0');
          const disp = document.getElementById('studyTimerDisplay');
          if (disp) disp.textContent = m + ':' + s;
        }, 1000);
      }
    }
    function resetStudyTimer() {
      if (studyInterval) { clearInterval(studyInterval); studyInterval = null; }
      studySeconds = 0;
      const disp = document.getElementById('studyTimerDisplay');
      const btn = document.getElementById('studyTimerBtn');
      if (disp) disp.textContent = '00:00';
      if (btn) btn.textContent = '▶ Başlat';
    }

    function toggleGlobalPremises() {
      const hidden = document.body.classList.toggle('hide-all-premises');
      const lbl = document.getElementById('lblGlobalPremises');
      if (lbl) lbl.textContent = hidden ? '👁️ Tüm öncülleri aç' : '🙈 Tüm öncülleri kapa';
    }
    function toggleGlobalSideNotes() {
      const hidden = document.body.classList.toggle('hide-all-sidenotes');
      const lbl = document.getElementById('lblGlobalSideNotes');
      if (lbl) lbl.textContent = hidden ? '👁️ Tüm yan notları aç' : '🙈 Tüm yan notları kapa';
    }
    function toggleCardSideNotesVisibility(blockId) {
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (!blk) return;
      blk.sideNotesHidden = !blk.sideNotesHidden;
      syncEmbeddedDataTag(); renderEditor();
    }

    function blockHasInlinePin(blk, color) {
      if (!blk?.html) return false;
      return new RegExp('data-inline-pin=["\\x27]' + color + '["\\x27]', 'i').test(blk.html);
    }
    function countStandalonePinTotal(color) {
      const re = new RegExp('data-inline-pin=["\\x27]' + color + '["\\x27]', 'gi');
      let sum = 0;
      for (const b of (noteData.blocks || [])) {
        if (!b) continue;
        if (b.pin === color) sum++;
        const m = (b.html || '').match(re);
        if (m) sum += m.length;
      }
      return sum;
    }
    function blockMatchesMultiFilter(blk) {
      if (activeMultiFilters.size === 0) return true;
      if (activeMultiFilters.has('red') && (blk.pin === 'red' || blockHasInlinePin(blk, 'red'))) return true;
      if (activeMultiFilters.has('yellow') && (blk.pin === 'yellow' || blockHasInlinePin(blk, 'yellow'))) return true;
      if (activeMultiFilters.has('purple') && (blk.pin === 'purple' || blockHasInlinePin(blk, 'purple'))) return true;
      if (activeMultiFilters.has('highlight') && /<mark\\b/i.test(blk.html || '')) return true;
      return false;
    }
    function toggleMobileNavBar() {
      mobileNavBarExpanded = !mobileNavBarExpanded;
      const nav = document.getElementById('stickyNoteNav');
      if (nav) {
        nav.classList.toggle('mob-collapsed', !mobileNavBarExpanded);
        const toggleBtn = nav.querySelector('.sticky-nav-mobile-toggle span:last-child');
        if (toggleBtn) toggleBtn.textContent = mobileNavBarExpanded ? '▴ Kapat' : '▾ Aç';
      }
    }
    function toggleMultiFilterChip(key) {
      if (key === 'all') activeMultiFilters.clear();
      else if (activeMultiFilters.has(key)) activeMultiFilters.delete(key);
      else activeMultiFilters.add(key);
      currentJumpCursor = -1;
      renderEditor();
    }
    function toggleTopbarPinsFilter() {
      const allPins = activeMultiFilters.has('red') && activeMultiFilters.has('yellow') && activeMultiFilters.has('purple') && !activeMultiFilters.has('highlight');
      activeMultiFilters = allPins ? new Set() : new Set(['red', 'yellow', 'purple']);
      currentJumpCursor = -1;
      renderEditor();
    }
    function jumpFilteredCard(step) {
      const matching = noteData.blocks.filter(b => blockMatchesMultiFilter(b));
      if (!matching.length) return showStudioToast('Seçili filtrede kart bulunamadı.');
      currentJumpCursor = (currentJumpCursor + step + matching.length) % matching.length;
      scrollToBlock(matching[currentJumpCursor].id);
    }
    function scrollToBlock(blockId) {
      const row = document.getElementById('row_' + blockId);
      if (!row) return;
      if (window.innerWidth <= 1080) closeMobileDrawers();
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const card = row.querySelector('.lesson-card');
      if (card) { card.classList.add('jump-flash'); setTimeout(() => card.classList.remove('jump-flash'), 1100); }
    }

    function startTouchBoxResize(e, type, blockId, itemId) {
      e.preventDefault(); e.stopPropagation();
      const grip = e.currentTarget;
      const box = grip.parentElement;
      if (!box) return;
      const startX = e.clientX, startY = e.clientY;
      const startW = box.getBoundingClientRect().width, startH = box.getBoundingClientRect().height;
      grip.setPointerCapture(e.pointerId);
      const onMove = (ev) => {
        box.style.width = Math.max(180, Math.round(startW + (ev.clientX - startX))) + 'px';
        box.style.height = Math.max(54, Math.round(startH + (ev.clientY - startY))) + 'px';
      };
      const onUp = (ev) => {
        grip.releasePointerCapture(ev.pointerId);
        grip.removeEventListener('pointermove', onMove);
        grip.removeEventListener('pointerup', onUp);
        const blk = noteData.blocks.find(b => b.id === blockId);
        if (!blk) return;
        if (type === 'premise') {
          const pr = blk.premises?.find(p => p.id === itemId);
          if (pr) { pr.customW = box.style.width; pr.customH = box.style.height; syncEmbeddedDataTag(); }
        } else if (type === 'side') {
          const sn = blk.sideNotes?.find(s => s.id === itemId);
          if (sn) { sn.customW = box.style.width; sn.customH = box.style.height; syncEmbeddedDataTag(); }
        }
      };
      grip.addEventListener('pointermove', onMove);
      grip.addEventListener('pointerup', onUp);
    }
    function resetBoxAutoSize(type, blockId, itemId) {
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (!blk) return;
      if (type === 'premise') {
        const pr = blk.premises?.find(p => p.id === itemId);
        if (pr) { pr.customW = ''; pr.customH = ''; syncEmbeddedDataTag(); renderEditor(); }
      } else if (type === 'side') {
        const sn = blk.sideNotes?.find(s => s.id === itemId);
        if (sn) { sn.customW = ''; sn.customH = ''; sn.offsetTop = 0; syncEmbeddedDataTag(); renderEditor(); }
      }
    }

    function toggleCardDropdown(e, blockId) {
      e.stopPropagation();
      const wasOpen = openDropdownCardId === blockId;
      document.querySelectorAll('.card-dropdown-menu.open').forEach(m => m.classList.remove('open'));
      openDropdownCardId = wasOpen ? null : blockId;
      if (!wasOpen) document.getElementById('cardMenu_' + blockId)?.classList.add('open');
    }
    function closeAllCardDropdowns() {
      openDropdownCardId = null;
      document.querySelectorAll('.card-dropdown-menu.open').forEach(m => m.classList.remove('open'));
    }
    function editCardOptionalTag(blockId) {
      closeAllCardDropdowns();
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (!blk) return;
      const next = prompt('Bu kart için kısa etiket:', blk.role || '');
      if (next !== null) { blk.role = next.trim(); syncEmbeddedDataTag(); renderEditor(); }
    }

    function updateBulkMoveBar() {
      const validIds = new Set(noteData.blocks.map(b => b.id));
      for (const id of [...selectedBlockIds]) if (!validIds.has(id)) selectedBlockIds.delete(id);
      const bar = document.getElementById('bulkMoveBar');
      const count = selectedBlockIds.size;
      bar.classList.toggle('active', count > 0);
      document.getElementById('bulkSelectedLabel').innerHTML = '<strong>' + count + ' kart</strong> seçildi';
    }
    function toggleBlockBulkSelect(blockId) { if (selectedBlockIds.has(blockId)) selectedBlockIds.delete(blockId); else selectedBlockIds.add(blockId); updateBulkMoveBar(); renderEditor(); }
    function clearBlockSelection() { selectedBlockIds.clear(); updateBulkMoveBar(); renderEditor(); }
    function moveSelectedBlocksGroup(direction) {
      if (!selectedBlockIds.size) return;
      pushUndo();
      const blocks = noteData.blocks;
      if (direction === -1) {
        for (let i = 1; i < blocks.length; i++) if (selectedBlockIds.has(blocks[i].id) && !selectedBlockIds.has(blocks[i - 1].id)) [blocks[i - 1], blocks[i]] = [blocks[i], blocks[i - 1]];
      } else {
        for (let i = blocks.length - 2; i >= 0; i--) if (selectedBlockIds.has(blocks[i].id) && !selectedBlockIds.has(blocks[i + 1].id)) [blocks[i + 1], blocks[i]] = [blocks[i], blocks[i + 1]];
      }
      noteData.updatedAt = Date.now(); syncEmbeddedDataTag(); renderEditor();
    }
    function deleteSelectedBlocks() {
      const validIds = new Set(noteData.blocks.filter(b => selectedBlockIds.has(b.id)).map(b => b.id));
      const count = validIds.size;
      if (!count) return clearBlockSelection();
      if (!confirm('Seçili ' + count + ' kart silinsin mi?')) return;
      pushUndo();
      noteData.blocks = noteData.blocks.filter(b => !validIds.has(b.id));
      if (!noteData.blocks.length) noteData.blocks.push({ id: uid('blk'), role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: '<p></p>', sideNotes: [] });
      selectedBlockIds.clear();
      noteData.updatedAt = Date.now();
      syncEmbeddedDataTag(); renderEditor();
      showStudioToast(count + ' kart silindi.', '↩ Geri Al', () => undoLastAction(), 6500);
    }

    function extractCleanEditorHtml(el) {
      const clone = el.cloneNode(true);
      clone.querySelectorAll('.fit-zoom-btn, .auto-page-break-badge, .a4-page-guide').forEach(b => b.remove());
      clone.querySelectorAll('mark.search-hit').forEach(m => {
        const parent = m.parentNode;
        if (parent) {
          parent.replaceChild(document.createTextNode(m.textContent), m);
          parent.normalize();
        }
      });
      clone.querySelectorAll('.fit-scale-wrapper').forEach(wrap => {
        const inner = wrap.querySelector('.fit-scale-inner');
        const target = inner ? inner.firstElementChild : null;
        if (target) wrap.replaceWith(target);
        else wrap.remove();
      });
      clone.querySelectorAll('.auto-page-break, .print-keep-with-next, .print-atomic-card, .allow-internal-break').forEach(n => {
        n.classList.remove('auto-page-break', 'print-keep-with-next', 'print-atomic-card', 'allow-internal-break');
      });
      clone.querySelectorAll('.katex-display').forEach(kd => {
        const ann = kd.querySelector('annotation[encoding="application/x-tex"]');
        if (ann) kd.replaceWith(document.createTextNode('$$' + ann.textContent + '$$'));
      });
      clone.querySelectorAll('.katex').forEach(k => {
        const ann = k.querySelector('annotation[encoding="application/x-tex"]');
        if (ann) k.replaceWith(document.createTextNode('$' + ann.textContent + '$'));
      });
      return clone.innerHTML;
    }

    function renderMathInContainer(el) {
      if (!el || typeof renderMathInElement !== 'function') return;
      try {
        renderMathInElement(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\\\(', right: '\\\\)', display: false },
            { left: '\\\\[', right: '\\\\]', display: true }
          ],
          throwOnError: false
        });
      } catch (e) {}
    }

    function autoFitWideBlocksInContainer(rootEl) {
      if (!rootEl) return;
      const fitEnabled = settings.fitToScreen !== false;
      const targets = rootEl.querySelectorAll('.card-content table, .card-content .katex-display, .card-content pre, .premise-text-area table, .premise-text-area .katex-display');
      targets.forEach(el => {
        if (el.closest('.fit-scale-wrapper')) return;
        const parentBox = el.parentElement;
        if (!parentBox) return;
        const availW = parentBox.clientWidth || (window.innerWidth - 48);
        const naturalW = el.scrollWidth;
        const naturalH = el.offsetHeight;
        if (naturalW > availW + 4 && availW > 120) {
          const wrap = document.createElement('div');
          wrap.className = 'fit-scale-wrapper';
          const inner = document.createElement('div');
          inner.className = 'fit-scale-inner';
          const zoomBtn = document.createElement('button');
          zoomBtn.type = 'button';
          zoomBtn.className = 'fit-zoom-btn';
          zoomBtn.textContent = '🔍 Büyüt';
          zoomBtn.onclick = (ev) => { ev.stopPropagation(); openZoomInspectHtml(el.outerHTML, el.tagName === 'TABLE' ? 'Tablo İnceleyici' : 'Formül / Blok İnceleyici'); };
          el.parentNode.insertBefore(wrap, el);
          inner.appendChild(el);
          wrap.appendChild(inner);
          wrap.appendChild(zoomBtn);
          if (fitEnabled) {
            const ratio = Math.max(0.42, Math.min(1, (availW - 4) / naturalW));
            inner.style.transform = 'scale(' + ratio + ')';
            wrap.style.height = Math.ceil((naturalH || 60) * ratio + 6) + 'px';
          } else {
            wrap.style.overflowX = 'auto';
          }
        }
      });
    }

    function openZoomInspectHtml(rawInnerHtml, title = '🔍 Yakınlaştır & İncele') {
      const stage = document.getElementById('zoomInspectStage');
      const titleEl = document.getElementById('zoomInspectTitle');
      if (!stage) return;
      if (titleEl) titleEl.textContent = title;
      stage.innerHTML = rawInnerHtml;
      stage.querySelectorAll('.fit-zoom-btn').forEach(b => b.remove());
      renderMathInContainer(stage);
      document.getElementById('zoomInspectModal').classList.add('open');
      setTimeout(() => fitInspectStageToModal(), 30);
    }
    function openZoomInspectForBlock(blockId) {
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (blk) openZoomInspectHtml(blk.html || '', '🔍 Kart Tam Ekran İnceleme');
    }
    function setInspectZoom(nextScale) {
      inspectZoomScale = Math.min(2.6, Math.max(0.45, Math.round(nextScale * 100) / 100));
      const stage = document.getElementById('zoomInspectStage');
      const lbl = document.getElementById('inspectZoomLabel');
      if (stage) stage.style.transform = 'scale(' + inspectZoomScale + ')';
      if (lbl) lbl.textContent = '%' + Math.round(inspectZoomScale * 100);
    }
    function fitInspectStageToModal() {
      const vp = document.getElementById('zoomInspectViewport');
      const stage = document.getElementById('zoomInspectStage');
      if (!vp || !stage) return;
      stage.style.transform = 'scale(1)';
      const availW = Math.max(200, vp.clientWidth - 28);
      const contentW = stage.scrollWidth || availW;
      setInspectZoom(contentW > availW ? Math.max(0.45, availW / contentW) : 1);
    }
    function openPhotoLightbox(src) {
      if (!src) return;
      document.getElementById('photoLightboxImg').src = src;
      document.getElementById('photoLightboxModal').classList.add('open');
    }

    function toggleInNoteSearchBar() {
      inNoteSearchOpen = !inNoteSearchOpen;
      if (!inNoteSearchOpen) { clearInNoteSearchHighlights(); inNoteSearchQuery = ''; }
      renderEditor();
      if (inNoteSearchOpen) setTimeout(() => { const inp = document.getElementById('inNoteSearchInput'); if (inp) { inp.focus(); inp.select(); } }, 40);
    }
    function closeInNoteSearchBar() { inNoteSearchOpen = false; inNoteSearchQuery = ''; clearInNoteSearchHighlights(); renderEditor(); }
    function clearInNoteSearchHighlights() {
      document.querySelectorAll('#editorContainer mark.search-hit').forEach(m => {
        const p = m.parentNode;
        if (p) { p.replaceChild(document.createTextNode(m.textContent), m); p.normalize(); }
      });
      inNoteMatchElements = []; inNoteMatchIndex = -1;
    }
    function runInNoteSearch(val) { inNoteSearchQuery = val; applyInNoteSearchHighlights(true); }
    function applyInNoteSearchHighlights(autoJumpFirst = true) {
      clearInNoteSearchHighlights();
      const countEl = document.getElementById('inNoteSearchCount');
      const q = (inNoteSearchQuery || '').trim();
      if (!q) { if (countEl) countEl.textContent = '0 / 0'; return; }
      const lowerQ = q.toLowerCase();
      const container = document.getElementById('editorContainer');
      if (!container) return;
      container.querySelectorAll('.card-content, .premise-text-area, .side-note-body').forEach(area => {
        const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT, {
          acceptNode(node) {
            if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
            if (node.parentElement?.closest('.katex, script, style, .fit-zoom-btn')) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
          }
        });
        const nodes = []; let cur;
        while ((cur = walker.nextNode())) nodes.push(cur);
        nodes.forEach(textNode => {
          const text = textNode.nodeValue, lowerText = text.toLowerCase();
          let startIdx = 0, foundIdx = lowerText.indexOf(lowerQ, startIdx);
          if (foundIdx === -1) return;
          const frag = document.createDocumentFragment();
          while (foundIdx !== -1) {
            if (foundIdx > startIdx) frag.appendChild(document.createTextNode(text.slice(startIdx, foundIdx)));
            const mark = document.createElement('mark');
            mark.className = 'search-hit';
            mark.textContent = text.slice(foundIdx, foundIdx + q.length);
            frag.appendChild(mark);
            inNoteMatchElements.push(mark);
            startIdx = foundIdx + q.length;
            foundIdx = lowerText.indexOf(lowerQ, startIdx);
          }
          if (startIdx < text.length) frag.appendChild(document.createTextNode(text.slice(startIdx)));
          textNode.parentNode.replaceChild(frag, textNode);
        });
      });
      if (inNoteMatchElements.length > 0) {
        inNoteMatchIndex = 0;
        if (countEl) countEl.textContent = '1 / ' + inNoteMatchElements.length;
        if (autoJumpFirst) focusInNoteMatch(0);
      } else {
        if (countEl) countEl.textContent = '0 / 0';
      }
    }
    function stepInNoteMatch(step) {
      if (!inNoteMatchElements.length) return;
      inNoteMatchIndex = (inNoteMatchIndex + step + inNoteMatchElements.length) % inNoteMatchElements.length;
      focusInNoteMatch(inNoteMatchIndex);
    }
    function focusInNoteMatch(idx) {
      inNoteMatchElements.forEach((el, i) => el.classList.toggle('search-hit-current', i === idx));
      const target = inNoteMatchElements[idx];
      if (!target) return;
      const countEl = document.getElementById('inNoteSearchCount');
      if (countEl) countEl.textContent = (idx + 1) + ' / ' + inNoteMatchElements.length;
      const row = target.closest('.block-row');
      if (row && row.classList.contains('filtered-out')) row.classList.remove('filtered-out');
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function updateNoteTitle(val) {
      noteData.title = val.trim() || 'Adsız Not';
      noteData.updatedAt = Date.now();
      document.getElementById('topbarCrumb').textContent = noteData.title;
      document.title = noteData.title + ' · Sohbet Okulu (FDD)';
      syncEmbeddedDataTag();
    }
    let suppressBlurSaveDepth = 0;
    function saveBlockHtml(blockId, html, sourceEl) {
      if (suppressBlurSaveDepth > 0 || (sourceEl && !sourceEl.isConnected)) return;
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (!blk || blk.html === html) return;
      blk.html = html; noteData.updatedAt = Date.now();
      syncEmbeddedDataTag();
      renderMathInContainer(document.getElementById('row_' + blockId));
    }
    function toggleBlockPin(blockId, pinColor) {
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (!blk) return;
      blk.pin = blk.pin === pinColor ? '' : pinColor; noteData.updatedAt = Date.now();
      syncEmbeddedDataTag(); renderEditor();
    }
    function togglePageBreak(blockId) {
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (blk) { blk.pageBreak = !blk.pageBreak; syncEmbeddedDataTag(); renderEditor(); }
    }
    function moveSingleBlock(index, dir) {
      const next = index + dir;
      if (next < 0 || next >= noteData.blocks.length) return;
      pushUndo();
      [noteData.blocks[index], noteData.blocks[next]] = [noteData.blocks[next], noteData.blocks[index]];
      noteData.updatedAt = Date.now(); syncEmbeddedDataTag(); renderEditor();
    }
    function duplicateBlock(blockId) {
      const idx = noteData.blocks.findIndex(b => b.id === blockId);
      if (idx === -1) return;
      pushUndo();
      const copy = JSON.parse(JSON.stringify(noteData.blocks[idx]));
      copy.id = uid('blk');
      noteData.blocks.splice(idx + 1, 0, copy);
      noteData.updatedAt = Date.now(); syncEmbeddedDataTag(); renderEditor();
    }
    function addCardAtEnd() { insertCardAfter(noteData.blocks.length - 1); }
    function insertCardAfter(index) {
      pushUndo();
      noteData.blocks.splice(index + 1, 0, { id: uid('blk'), role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: '<p>Yeni içerik...</p>', sideNotes: [] });
      noteData.updatedAt = Date.now(); syncEmbeddedDataTag(); renderEditor();
    }
    function deleteBlock(blockId) {
      if (noteData.blocks.length <= 1) return showStudioToast('Notta en az bir kart kalmalıdır.');
      pushUndo();
      noteData.blocks = noteData.blocks.filter(b => b.id !== blockId);
      selectedBlockIds.delete(blockId);
      syncEmbeddedDataTag(); renderEditor();
      showStudioToast('Kart silindi.', '↩ Geri Al', () => undoLastAction(), 4500);
    }

    function addIndependentPremise(blockId) {
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (!blk) return;
      blk.premises = blk.premises || [];
      blk.premisesHidden = false;
      blk.premises.push({ id: uid('pr'), align: 'full', customW: '', customH: '', html: 'Öncül metnini yazın...', mediaHtml: '' });
      syncEmbeddedDataTag(); renderEditor();
    }
    function togglePremisesVisibility(blockId) {
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (blk) { blk.premisesHidden = !blk.premisesHidden; syncEmbeddedDataTag(); renderEditor(); }
    }
    function setIndependentPremiseAlign(blockId, prId, align) {
      const pr = noteData.blocks.find(b => b.id === blockId)?.premises?.find(p => p.id === prId);
      if (pr) { pr.align = align; pr.customW = ''; syncEmbeddedDataTag(); renderEditor(); }
    }
    function updateIndependentPremiseHtml(blockId, prId, html) {
      const pr = noteData.blocks.find(b => b.id === blockId)?.premises?.find(p => p.id === prId);
      if (pr) { pr.html = html; syncEmbeddedDataTag(); }
    }
    function deleteIndependentPremise(blockId, prId) {
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (!blk?.premises) return;
      blk.premises = blk.premises.filter(p => p.id !== prId);
      syncEmbeddedDataTag(); renderEditor();
    }

    function addSideNote(blockId, pos = 'right') {
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (!blk) return;
      blk.sideNotes = blk.sideNotes || [];
      blk.sideNotesHidden = false;
      blk.sideNotes.push({ id: uid('sn'), pos, offsetTop: 0, customW: '', customH: '', html: 'Yan not...' });
      syncEmbeddedDataTag(); renderEditor();
    }
    function updateSideNoteHtml(blockId, snId, html) {
      const sn = noteData.blocks.find(b => b.id === blockId)?.sideNotes?.find(s => s.id === snId);
      if (sn) { sn.html = html; syncEmbeddedDataTag(); }
    }
    function deleteSideNote(blockId, snId) {
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (blk?.sideNotes) { blk.sideNotes = blk.sideNotes.filter(s => s.id !== snId); syncEmbeddedDataTag(); renderEditor(); }
    }
    function nudgeSideNoteOffset(blockId, snId, deltaPx) {
      const sn = noteData.blocks.find(b => b.id === blockId)?.sideNotes?.find(s => s.id === snId);
      if (sn) { sn.offsetTop = Math.max(0, Number(sn.offsetTop || 0) + deltaPx); syncEmbeddedDataTag(); renderEditor(); }
    }
    function toggleSingleSidePos(blockId, snId) {
      const sn = noteData.blocks.find(b => b.id === blockId)?.sideNotes?.find(s => s.id === snId);
      if (sn) { sn.pos = (sn.pos || 'right') === 'right' ? 'bottom' : 'right'; sn.customW = ''; syncEmbeddedDataTag(); renderEditor(); }
    }

    let sideDragInfo = null;
    function onSideDragStart(e, blockId, snId) {
      sideDragInfo = { blockId, snId };
      e.dataTransfer.effectAllowed = 'move';
      document.body.classList.add('is-dragging-sidenote');
      const bot = document.getElementById('row_' + blockId)?.querySelector('.side-bottom-row');
      if (bot) bot.style.display = 'flex';
    }
    function onSideDragEnd() {
      document.body.classList.remove('is-dragging-sidenote');
      document.querySelectorAll('.side-bottom-row[data-has-bottom="0"]').forEach(el => el.style.display = 'none');
    }
    function onSideDragOver(e) { e.preventDefault(); e.currentTarget.classList.add('active-drop'); }
    function onSideDragLeave(e) { e.currentTarget.classList.remove('active-drop'); }
    function onSideDrop(e, targetBlockId, targetPos) {
      e.preventDefault(); e.currentTarget.classList.remove('active-drop'); onSideDragEnd();
      if (!sideDragInfo || sideDragInfo.blockId !== targetBlockId) return;
      const sn = noteData.blocks.find(b => b.id === targetBlockId)?.sideNotes?.find(s => s.id === sideDragInfo.snId);
      if (sn) { sn.pos = targetPos; syncEmbeddedDataTag(); renderEditor(); }
      sideDragInfo = null;
    }

    function compressImageToTarget(imgOrCanvas, targetKb = 55) {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const rawW = imgOrCanvas.naturalWidth || imgOrCanvas.width || 800;
      const rawH = imgOrCanvas.naturalHeight || imgOrCanvas.height || 600;
      const maxChars = Math.max(12000, Math.round(targetKb * 1420));
      const renderAt = (maxDim, qStart, qMin) => {
        let w = rawW, h = rawH;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio)); h = Math.max(1, Math.round(h * ratio));
        }
        canvas.width = w; canvas.height = h;
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(imgOrCanvas, 0, 0, w, h);
        let q = qStart, out = canvas.toDataURL('image/jpeg', q);
        while (out.length > maxChars && q > qMin) { q = Math.max(qMin, +(q - 0.1).toFixed(2)); out = canvas.toDataURL('image/jpeg', q); }
        return out;
      };
      let dataUrl = renderAt(1100, 0.80, 0.30);
      if (dataUrl.length > maxChars * 1.15) dataUrl = renderAt(860, 0.68, 0.28);
      if (dataUrl.length > maxChars * 1.2) dataUrl = renderAt(640, 0.58, 0.24);
      return dataUrl;
    }
    document.addEventListener('paste', (e) => {
      const editableEl = (e.target?.nodeType === 1 ? e.target : e.target?.parentElement)?.closest('.card-content, .premise-text-area, .side-note-body');
      if (!editableEl) return;
      const items = [...(e.clipboardData?.items || [])];
      let imgFile = null;
      for (const it of items) { if (it.kind === 'file' && it.type && it.type.startsWith('image/')) { imgFile = it.getAsFile(); break; } }
      if (!imgFile) imgFile = [...(e.clipboardData?.files || [])].find(f => f && f.type && f.type.startsWith('image/')) || null;
      const htmlData = e.clipboardData?.getData('text/html');
      if (imgFile && (!htmlData || !/<(table|h[1-6]|ul|ol|p|div|strong)\b/i.test(htmlData))) {
        e.preventDefault();
        let savedRange = null;
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && editableEl.contains(sel.getRangeAt(0).commonAncestorContainer)) savedRange = sel.getRangeAt(0).cloneRange();
        const reader = new FileReader();
        reader.onload = (ev) => {
          const img = new Image();
          img.onload = () => {
            const compressed = compressImageToTarget(img, 55);
            const photoId = uid('img');
            const card = document.createElement('div');
            card.className = 'inline-photo-card'; card.id = photoId; card.setAttribute('contenteditable', 'false');
            card.innerHTML = '<div class="inline-photo-bar"><button class="card-mini-btn" onclick="rotateInlineImage(\\'' + photoId + '\\')">↻</button><button class="card-mini-btn" onclick="removeInlineImage(\\'' + photoId + '\\')">✕</button></div><img src="' + compressed + '" alt="Ders görseli" style="cursor:zoom-in;" onclick="openPhotoLightbox(this.src)" />';
            if (savedRange) { savedRange.deleteContents(); savedRange.insertNode(card); }
            else editableEl.appendChild(card);
            syncEditableContainer(editableEl);
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(imgFile);
      }
    });
    function attachImageToTarget(e, targetType, blockId, sideNoteId = null, premiseBoxId = null) {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const compressed = compressImageToTarget(img, 50);
          const photoId = uid('img');
          const photoHtml = '<div class="inline-photo-card" id="' + photoId + '" contenteditable="false"><div class="inline-photo-bar"><button class="card-mini-btn" onclick="rotateInlineImage(\\'' + photoId + '\\')">↻</button><button class="card-mini-btn" onclick="removeInlineImage(\\'' + photoId + '\\')">✕</button></div><img src="' + compressed + '" alt="Ders görseli" style="cursor:zoom-in;" onclick="openPhotoLightbox(this.src)" /></div>';
          const blk = noteData.blocks.find(b => b.id === blockId);
          if (!blk) return;
          if (targetType === 'side' && sideNoteId) {
            const sn = blk.sideNotes?.find(s => s.id === sideNoteId);
            if (sn) sn.html = (sn.html ?? escapeHtml(sn.text || '')) + photoHtml;
          } else if (targetType === 'premise' && premiseBoxId) {
            const pr = blk.premises?.find(p => p.id === premiseBoxId);
            if (pr) pr.mediaHtml = (pr.mediaHtml || '') + photoHtml;
          } else {
            blk.html = (blk.html || '') + photoHtml;
          }
          syncEmbeddedDataTag(); renderEditor();
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    }
    function rotateInlineImage(photoId) {
      const box = document.getElementById(photoId);
      const img = box?.querySelector('img');
      if (!img) return;
      const temp = new Image();
      temp.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = temp.height; canvas.height = temp.width;
        const ctx = canvas.getContext('2d');
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(temp, -temp.width / 2, -temp.height / 2);
        img.src = compressImageToTarget(canvas, 50);
        const row = box.closest('.block-row');
        const blk = noteData.blocks.find(b => b.id === row?.id?.replace('row_', ''));
        if (blk && row) {
          const sb = box.closest('.side-note-box');
          const pb = box.closest('.independent-premise-box');
          if (sb) { const idx = [...row.querySelectorAll('.side-note-box')].indexOf(sb); if (blk.sideNotes[idx]) blk.sideNotes[idx].html = extractCleanEditorHtml(sb.querySelector('.side-note-body')); }
          else if (pb) { const idx = [...row.querySelectorAll('.independent-premise-box')].indexOf(pb); if (blk.premises[idx]) blk.premises[idx].mediaHtml = pb.querySelector('.premise-media-area')?.innerHTML || ''; }
          else blk.html = extractCleanEditorHtml(row.querySelector('.card-content'));
          syncEmbeddedDataTag();
        }
      };
      temp.src = img.src;
    }
    function removeInlineImage(photoId) {
      const box = document.getElementById(photoId);
      if (!box) return;
      const row = box.closest('.block-row');
      box.remove();
      const blk = noteData.blocks.find(b => b.id === row?.id?.replace('row_', ''));
      if (blk && row) {
        blk.html = extractCleanEditorHtml(row.querySelector('.card-content'));
        row.querySelectorAll('.independent-premise-box').forEach((pb, idx) => { if (blk.premises[idx]) blk.premises[idx].mediaHtml = pb.querySelector('.premise-media-area')?.innerHTML || ''; });
        row.querySelectorAll('.side-note-box').forEach((sb, idx) => { if (blk.sideNotes[idx]) blk.sideNotes[idx].html = extractCleanEditorHtml(sb.querySelector('.side-note-body')); });
        syncEmbeddedDataTag(); renderEditor();
      }
    }

    let selDebounceTimer = null;
    document.addEventListener('mouseup', showSelectionBarIfNeeded);
    document.addEventListener('keyup', showSelectionBarIfNeeded);
    document.addEventListener('touchend', () => setTimeout(showSelectionBarIfNeeded, 110));
    document.addEventListener('selectionchange', () => { if (selDebounceTimer) clearTimeout(selDebounceTimer); selDebounceTimer = setTimeout(showSelectionBarIfNeeded, 120); });

    function showSelectionBarIfNeeded() {
      const sel = window.getSelection();
      const pop = document.getElementById('selectionPopover');
      if (!sel || sel.isCollapsed || !sel.toString().trim()) { pop.style.display = 'none'; return; }
      const range = sel.getRangeAt(0);
      const anchorNode = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
      const inMainCard = Boolean(anchorNode?.closest?.('.card-content'));
      const subRow = document.getElementById('selPopCardSubTools');
      if (subRow) subRow.style.display = inMainCard ? 'flex' : 'none';
      if (isMobileUI()) { pop.style.display = 'flex'; return; }
      const rect = range.getBoundingClientRect();
      pop.style.display = 'flex';
      const popW = pop.offsetWidth || 380;
      const popH = pop.offsetHeight || 72;
      pop.style.left = Math.min(window.innerWidth - popW - 10, Math.max(10, rect.left + rect.width / 2 - popW / 2)) + 'px';
      pop.style.top = (rect.top - popH - 10 >= 8 ? (rect.top - popH - 10) : Math.min(window.innerHeight - popH - 10, rect.bottom + 10)) + 'px';
    }
    function applyInlinePinAtSelection(color) {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const cardContent = startEl?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      if (!cardContent || !blockId) return;
      pushUndo();
      const labels = { red: '🔴 Anlamadım', yellow: '🟡 Tekrar Bak', purple: '🟣 Önemli Nokta' };
      const existingCallout = startEl?.closest('.inline-pin-callout');
      if (existingCallout && cardContent.contains(existingCallout)) {
        const curColor = existingCallout.getAttribute('data-inline-pin');
        if (curColor === color) {
          const body = existingCallout.querySelector('.inline-pin-body');
          if (body) { while (body.firstChild) existingCallout.parentNode.insertBefore(body.firstChild, existingCallout); }
          existingCallout.remove();
        } else {
          existingCallout.className = 'inline-pin-callout pin-' + color;
          existingCallout.setAttribute('data-inline-pin', color);
          const headLbl = existingCallout.querySelector('.inline-pin-head span');
          if (headLbl) headLbl.textContent = labels[color];
        }
      } else {
        const callout = document.createElement('div');
        callout.className = 'inline-pin-callout pin-' + color;
        callout.id = uid('ipin');
        callout.setAttribute('data-inline-pin', color);
        const head = document.createElement('div');
        head.className = 'inline-pin-head';
        head.setAttribute('contenteditable', 'false');
        head.innerHTML = '<span>' + labels[color] + '</span><button type="button" class="inline-pin-remove" onclick="removeInlinePinCallout(this)">✕ Kaldır</button>';
        const body = document.createElement('div');
        body.className = 'inline-pin-body';
        let topStart = startEl;
        while (topStart && topStart.parentElement && topStart.parentElement !== cardContent) topStart = topStart.parentElement;
        const endElRaw = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
        let topEnd = endElRaw;
        while (topEnd && topEnd.parentElement && topEnd.parentElement !== cardContent) topEnd = topEnd.parentElement;
        if (topStart && topStart.parentElement === cardContent && topEnd && topEnd.parentElement === cardContent) {
          cardContent.insertBefore(callout, topStart);
          let cur = topStart;
          while (cur) { const nxt = cur === topEnd ? null : cur.nextSibling; body.appendChild(cur); cur = nxt; }
        } else {
          body.appendChild(range.extractContents());
          range.insertNode(callout);
        }
        callout.appendChild(head);
        callout.appendChild(body);
      }
      document.getElementById('selectionPopover').style.display = 'none';
      sel.removeAllRanges();
      saveBlockHtml(blockId, extractCleanEditorHtml(cardContent));
      renderEditor();
    }
    function removeInlinePinCallout(btn) {
      const callout = btn?.closest('.inline-pin-callout');
      const cardContent = callout?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      if (!callout || !cardContent || !row) return;
      pushUndo();
      const body = callout.querySelector('.inline-pin-body');
      if (body) { while (body.firstChild) callout.parentNode.insertBefore(body.firstChild, callout); }
      callout.remove();
      saveBlockHtml(row.id.replace('row_', ''), extractCleanEditorHtml(cardContent));
      renderEditor();
    }
    function insertInlinePremiseAtSelection() {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const cardContent = startEl?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      if (!cardContent || !blockId) return;
      pushUndo();
      const box = document.createElement('div');
      box.className = 'inline-premise-callout';
      box.id = uid('iprem');
      box.innerHTML = '<div class="inline-premise-head" contenteditable="false"><span>📌 Öncül / Ara Not Kutusu</span><button type="button" class="inline-pin-remove" onclick="removeInlineBoxElement(this)">✕ Sil</button></div><div class="inline-premise-body"><p>Öncül veya ara notunuzu buraya yazın...</p></div>';
      let anchor = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
      while (anchor && anchor.parentElement && anchor.parentElement !== cardContent) anchor = anchor.parentElement;
      if (anchor && anchor.parentElement === cardContent) anchor.after(box);
      else cardContent.appendChild(box);
      document.getElementById('selectionPopover').style.display = 'none';
      sel.removeAllRanges();
      saveBlockHtml(blockId, extractCleanEditorHtml(cardContent));
      renderEditor();
    }
    function removeInlineBoxElement(btn) {
      const box = btn?.closest('.inline-premise-callout');
      const cardContent = box?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      if (!box || !cardContent || !row) return;
      pushUndo();
      box.remove();
      saveBlockHtml(row.id.replace('row_', ''), extractCleanEditorHtml(cardContent));
      renderEditor();
    }
    function triggerMobileHighlightAction() {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return applyHighlight('hl-yellow');
      showStudioToast('Vurgulamak istediğiniz metni parmağınızla seçtiğinizde vurgu paleti açılır.');
    }
    function syncEditableContainer(editableEl) {
      if (!editableEl) return;
      const row = editableEl.closest('.block-row');
      if (!row) return;
      const blockId = row.id.replace('row_', '');
      if (editableEl.classList.contains('card-content')) {
        saveBlockHtml(blockId, extractCleanEditorHtml(editableEl));
      } else if (editableEl.classList.contains('premise-text-area')) {
        const idx = [...row.querySelectorAll('.independent-premise-box')].indexOf(editableEl.closest('.independent-premise-box'));
        const blk = noteData.blocks.find(b => b.id === blockId);
        if (blk?.premises?.[idx]) { blk.premises[idx].html = extractCleanEditorHtml(editableEl); syncEmbeddedDataTag(); }
      } else if (editableEl.classList.contains('side-note-body')) {
        const idx = [...row.querySelectorAll('.side-note-box')].indexOf(editableEl.closest('.side-note-box'));
        const blk = noteData.blocks.find(b => b.id === blockId);
        if (blk?.sideNotes?.[idx]) { blk.sideNotes[idx].html = extractCleanEditorHtml(editableEl); syncEmbeddedDataTag(); }
      }
    }
    function applyTextStyle(cmd) {
      const sel = window.getSelection();
      const anchorEl = sel?.anchorNode ? (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement) : null;
      const editableEl = anchorEl?.closest('.card-content, .premise-text-area, .side-note-body');
      if (editableEl) pushUndo();
      document.execCommand(cmd, false, null);
      if (editableEl) syncEditableContainer(editableEl);
    }

    function toggleMathFocusSelection() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      const existing = (sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement)?.closest('.math-focus');
      if (existing) {
        const editableEl = existing.closest('.card-content, .premise-text-area, .side-note-body');
        if (editableEl) pushUndo();
        existing.replaceWith(document.createTextNode(existing.textContent));
        if (editableEl) syncEditableContainer(editableEl);
        document.getElementById('selectionPopover').style.display = 'none';
        return;
      }
      const range = sel.getRangeAt(0);
      const editableEl = (range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement)?.closest('.card-content, .premise-text-area, .side-note-body');
      if (!editableEl) return;
      pushUndo();
      const span = document.createElement('span');
      span.className = 'math-focus';
      span.appendChild(range.extractContents());
      range.insertNode(span);
      syncEditableContainer(editableEl);
      sel.removeAllRanges();
      document.getElementById('selectionPopover').style.display = 'none';
      if (Number(settings.mathScalePct || 100) === 100) {
        showStudioToast('Formül/çözüm işaretlendi. Sağ paneldeki fx+ düğmesiyle büyütebilirsiniz.');
      }
    }
    function renderA4PageGuides() {
      const container = document.getElementById('editorContainer');
      if (!container) return;
      container.querySelectorAll('.a4-page-guide').forEach(el => el.remove());
      if (!settings.a4View) return;
      const PAGE_STEP_PX = 980;
      const mkGuide = (label) => {
        const g = document.createElement('div');
        g.className = 'a4-page-guide';
        g.setAttribute('contenteditable', 'false');
        g.textContent = label;
        return g;
      };
      const relTop = (el) => el.getBoundingClientRect().top - container.getBoundingClientRect().top;
      let pageNum = 1;
      let nextCutTop = PAGE_STEP_PX;
      for (const row of [...container.querySelectorAll(':scope > .block-row:not(.filtered-out)')]) {
        if (row.classList.contains('page-break-before')) {
          pageNum++;
          row.parentNode.insertBefore(mkGuide('✂ Manuel Kesme · Sayfa ' + pageNum + ' Başı'), row);
          nextCutTop = relTop(row) + PAGE_STEP_PX;
        }
        if (relTop(row) >= nextCutTop) {
          pageNum++;
          row.parentNode.insertBefore(mkGuide('📄 A4 Sayfa ' + pageNum + ' Sınırı'), row);
          nextCutTop = relTop(row) + PAGE_STEP_PX;
        }
        const cc = row.querySelector('.card-content');
        if (cc && relTop(row) + row.offsetHeight > nextCutTop) {
          for (const ch of [...cc.children]) {
            if (ch.classList.contains('a4-page-guide')) continue;
            const chTop = relTop(ch);
            if (chTop >= nextCutTop) {
              pageNum++;
              ch.parentNode.insertBefore(mkGuide('📄 A4 Sayfa ' + pageNum + ' Sınırı'), ch);
              nextCutTop = relTop(ch) + PAGE_STEP_PX;
            } else if ((ch.tagName === 'UL' || ch.tagName === 'OL') && chTop + ch.offsetHeight > nextCutTop) {
              for (const li of [...ch.children]) {
                if (li.tagName === 'LI' && relTop(li) >= nextCutTop) {
                  pageNum++;
                  li.parentNode.insertBefore(mkGuide('📄 A4 Sayfa ' + pageNum + ' Sınırı'), li);
                  nextCutTop = relTop(li) + PAGE_STEP_PX;
                }
              }
            }
          }
        }
      }
    }

    function smartPrintStandalone() {
      const container = document.getElementById('editorContainer');
      if (!container) return window.print();
      document.querySelectorAll('.auto-page-break, .allow-internal-break, .print-keep-with-next, .print-atomic-card').forEach(el => {
        el.classList.remove('auto-page-break', 'allow-internal-break', 'print-keep-with-next', 'print-atomic-card');
      });
      const liveRows = [...container.querySelectorAll(':scope > .block-row:not(.filtered-out)')];
      const sim = container.cloneNode(true);
      sim.id = ''; sim.className = 'editor-container print-sim-stage';
      sim.querySelectorAll('.a4-page-guide').forEach(b => b.remove());
      document.body.appendChild(sim);
      const simRows = [...sim.querySelectorAll(':scope > .block-row:not(.filtered-out)')];

      for (let i = 0; i < liveRows.length; i++) {
        const lr = liveRows[i], sr = simRows[i];
        if (!sr) continue;
        const lcCard = lr.querySelector('.lesson-card'), srCard = sr.querySelector('.lesson-card');
        if (lcCard && srCard && srCard.offsetHeight <= 830) lcCard.classList.add('print-atomic-card');
        const liveBoxes = lr.querySelectorAll('.independent-premise-box, .side-note-box');
        const simBoxes = sr.querySelectorAll('.independent-premise-box, .side-note-box');
        liveBoxes.forEach((lb, bi) => {
          if (simBoxes[bi] && simBoxes[bi].offsetHeight > 830) lb.classList.add('allow-internal-break');
        });
        const lc = [...(lr.querySelector('.card-content')?.children || [])];
        for (let ci = 0; ci < lc.length; ci++) {
          const el = lc[ci], nextEl = lc[ci + 1];
          const txt = (el.textContent || '').trim().replace(/\\s+/g, ' ');
          const isH = /^H[1-6]$/.test(el.tagName);
          let isPseudo = false;
          if (!isH && (el.tagName === 'P' || el.tagName === 'DIV') && txt && txt.length <= 130 && !el.querySelector('br')) {
            const fe = el.firstElementChild;
            const st = fe && (fe.tagName === 'STRONG' || fe.tagName === 'B') ? fe.textContent.trim().replace(/\\s+/g, ' ') : '';
            if ((st && st.length >= txt.length * 0.72) || /^(\\d+(\\.\\d+)+\\.?(\\s|$)|Soru\\s*\\d+|S\\d+[:.)])/i.test(txt)) isPseudo = true;
          }
          const isQ = Boolean(nextEl && nextEl.classList?.contains('choice-line') && !el.classList?.contains('choice-line'));
          if (isH || isPseudo || isQ) el.classList.add('print-keep-with-next');
        }
      }
      sim.remove();
      document.body.classList.add('print-fit-tables');
      const done = () => {
        window.removeEventListener('afterprint', done);
        document.body.classList.remove('print-fit-tables', 'print-clean-book');
        document.querySelectorAll('.auto-page-break, .allow-internal-break, .print-keep-with-next, .print-atomic-card').forEach(el => {
          el.classList.remove('auto-page-break', 'allow-internal-break', 'print-keep-with-next', 'print-atomic-card');
        });
      };
      window.addEventListener('afterprint', done);
      setTimeout(() => window.print(), 30);
    }
    function applyHighlight(cls) {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      const editableEl = (range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest('.card-content, .premise-text-area, .side-note-body');
      if (!editableEl) return;
      pushUndo();
      const textTargets = [];
      if (range.commonAncestorContainer.nodeType === 3) {
        const tn = range.commonAncestorContainer;
        if (/\\S/.test(tn.nodeValue || '') && !tn.parentElement?.closest('.katex-mathml, .so-progress-marker')) textTargets.push(tn);
      } else {
        const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT, {
          acceptNode: (tn) => {
            if (!tn.nodeValue || !/\\S/.test(tn.nodeValue)) return NodeFilter.FILTER_REJECT;
            if (tn === range.startContainer && range.startOffset >= tn.nodeValue.length) return NodeFilter.FILTER_REJECT;
            if (tn === range.endContainer && range.endOffset === 0) return NodeFilter.FILTER_REJECT;
            if (tn.parentElement?.closest('.katex-mathml, .so-progress-marker, .fit-zoom-btn')) return NodeFilter.FILTER_REJECT;
            try { return range.intersectsNode(tn) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; } catch (_) { return NodeFilter.FILTER_REJECT; }
          }
        });
        let cur;
        while ((cur = walker.nextNode())) textTargets.push(cur);
      }
      const startNode = range.startContainer, startOff = range.startOffset, endNode = range.endContainer, endOff = range.endOffset;
      textTargets.forEach((tn) => {
        let target = tn;
        if (tn === startNode && tn === endNode) {
          if (endOff < target.nodeValue.length) target.splitText(endOff);
          if (startOff > 0) target = target.splitText(startOff);
        } else if (tn === startNode && startOff > 0 && startOff < target.nodeValue.length) target = target.splitText(startOff);
        else if (tn === endNode && endOff > 0 && endOff < target.nodeValue.length) target.splitText(endOff);
        if (!/\\S/.test(target.nodeValue || '')) return;
        const pm = target.parentElement?.closest('mark');
        if (pm && pm.textContent.trim() === target.nodeValue.trim()) pm.className = cls;
        else if (target.parentNode) {
          const m = document.createElement('mark');
          m.className = cls;
          target.parentNode.insertBefore(m, target);
          m.appendChild(target);
        }
      });
      editableEl.querySelectorAll('mark').forEach(m => { if (!m.textContent.trim()) m.remove(); });
      syncEditableContainer(editableEl);
      renderEditor();
      sel.removeAllRanges();
      document.getElementById('selectionPopover').style.display = 'none';
    }
    function removeHighlight() {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) { document.getElementById('selectionPopover').style.display = 'none'; return; }
      const range = sel.getRangeAt(0);
      const anchorEl = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
      const editableEl = anchorEl?.closest('.card-content, .premise-text-area, .side-note-body');
      const marks = [];
      const singleMark = anchorEl?.closest('mark');
      if (singleMark) marks.push(singleMark);
      if (editableEl) editableEl.querySelectorAll('mark').forEach(m => { try { if (range.intersectsNode(m) && !marks.includes(m)) marks.push(m); } catch (_) {} });
      if (marks.length && editableEl) {
        pushUndo();
        marks.forEach(m => { while (m.firstChild) m.parentNode.insertBefore(m.firstChild, m); m.remove(); });
        syncEditableContainer(editableEl);
        renderEditor();
      }
      document.getElementById('selectionPopover').style.display = 'none';
    }
    function copyAllHighlights() {
      const marks = noteData.blocks.flatMap(b => {
        const tmp = document.createElement('div'); tmp.innerHTML = b.html || '';
        return [...tmp.querySelectorAll('mark')].map(m => '• ' + m.textContent);
      });
      if (!marks.length) return alert('Bu notta henüz fosforlu vurgu bulunmuyor.');
      navigator.clipboard?.writeText(marks.join('\\n'));
      showStudioToast(marks.length + ' vurgu panoya kopyalandı.');
    }

    function saveStandaloneCopyHtml() {
      syncEmbeddedDataTag();
      const docClone = document.documentElement.cloneNode(true);
      docClone.querySelectorAll('#editorContainer, #zoomInspectStage').forEach(el => { el.innerHTML = ''; });
      docClone.querySelectorAll('.modal-backdrop').forEach(m => m.classList.remove('open'));
      docClone.querySelectorAll('#selectionPopover, #studioToast').forEach(el => { el.style.display = 'none'; el.classList.remove('open'); });
      const htmlOut = '<!DOCTYPE html>\\n' + docClone.outerHTML;
      const dateStr = new Date().toISOString().slice(0, 10);
      const safeFile = (noteData.title || 'Ders_Notu').replace(/[^\\w\\s-ğüşıöçĞÜŞİÖÇ]/g, '').trim().replace(/\\s+/g, '_') || 'Ders_Notu';
      const blob = new Blob([htmlOut], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeFile + '_' + dateStr + '.html';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    function renderSingleSideNoteHtml(blockId, sn) {
      const pos = sn.pos || 'right';
      const offsetTop = Number(sn.offsetTop || 0);
      const customStyle = (pos === 'right' && offsetTop > 0 ? 'margin-top:' + offsetTop + 'px;' : '') + (sn.customW ? 'width:' + sn.customW + ';' : '') + (sn.customH ? 'height:' + sn.customH + ';' : '');
      const ro = isMobileUI() && mobileReadOnly ? 'false' : 'true';
      return '<div class="side-note-box" style="' + customStyle + '" draggable="true" ondragstart="onSideDragStart(event, \\'' + blockId + '\\', \\'' + sn.id + '\\')" ondragend="onSideDragEnd()">' +
        '<div class="side-note-head"><span>⠿ 📝 Yan Not</span><div style="display:flex;align-items:center;gap:2px;flex-wrap:wrap;">' +
        (pos === 'right' ? '<button class="card-mini-btn" onclick="nudgeSideNoteOffset(\\'' + blockId + '\\', \\'' + sn.id + '\\', -36)" title="Yukarı">▲</button><button class="card-mini-btn" onclick="nudgeSideNoteOffset(\\'' + blockId + '\\', \\'' + sn.id + '\\', 36)" title="Aşağı">▼</button>' : '') +
        '<button class="card-mini-btn" onclick="toggleSingleSidePos(\\'' + blockId + '\\', \\'' + sn.id + '\\')">' + (pos === 'right' ? '⬇ Alta' : '➡ Yana') + '</button>' +
        '<button class="card-mini-btn" onclick="resetBoxAutoSize(\\'side\\', \\'' + blockId + '\\', \\'' + sn.id + '\\')">↺ Oto</button>' +
        '<label class="card-mini-btn" style="cursor:pointer;" title="Fotoğraf Ekle">📷<input type="file" accept="image/*" hidden onchange="attachImageToTarget(event, \\'side\\', \\'' + blockId + '\\', \\'' + sn.id + '\\')" /></label>' +
        '<button class="card-mini-btn" onclick="deleteSideNote(\\'' + blockId + '\\', \\'' + sn.id + '\\')">✕</button>' +
        '</div></div>' +
        '<div class="side-note-body" contenteditable="' + ro + '" ondblclick="if(isMobileUI()&&mobileReadOnly)toggleMobileReadLock()" onfocus="pushUndo()" onblur="updateSideNoteHtml(\\'' + blockId + '\\', \\'' + sn.id + '\\', extractCleanEditorHtml(this))">' + (sn.html || '') + '</div>' +
        '<span class="touch-resize-grip" onpointerdown="startTouchBoxResize(event, \\'side\\', \\'' + blockId + '\\', \\'' + sn.id + '\\')">↘</span></div>';
    }

    function getParkurStats(noteObj) {
      const blocks = Array.isArray(noteObj && noteObj.blocks) ? noteObj.blocks : [];
      const total = blocks.length;
      const doneIdx = noteObj && noteObj.progressBlockId ? blocks.findIndex(b => b.id === noteObj.progressBlockId) : -1;
      const ratio = doneIdx >= 0 ? Math.min(1, Math.max(0.05, Number(noteObj && noteObj.progressRatio || 1))) : 0;
      const doneCount = doneIdx >= 0 ? (doneIdx + 1) : 0;
      const pct = total > 0 && doneIdx >= 0 ? Math.min(100, Math.max(1, Math.round(((doneIdx + ratio) / total) * 100))) : 0;
      return { total, doneIdx, doneCount, pct, ratio };
    }

    function buildParkurBannerHtml(noteObj, celebrate) {
      const stats = getParkurStats(noteObj);
      const total = stats.total, doneIdx = stats.doneIdx, doneCount = stats.doneCount, pct = stats.pct;
      let msg = '🏁 Çalışma Parkuru hazır — Kartta "🚩 Buraya geldim" ya da metin seçip "🚩" ile işaretle';
      if (pct === 100) msg = '🏆 Tebrikler! Parkurun %100ünü tamamladın!';
      else if (pct >= 75) msg = '⚡ Son virajdasın! %' + pct + ' tamamlandı — bitişe çok az kaldı!';
      else if (pct >= 50) msg = '🌉 Köprüden geçtin, yarıyı devirdin! %' + pct + ' tamamlandı!';
      else if (pct >= 25) msg = '🪨 İlk engeli aştın! %' + pct + ' tamamlandı — ritim harika!';
      else if (pct > 0) msg = '👟 Harika başlangıç! Yolun %' + pct + ' tamamlandı';

      const clipW = Math.round(16 + 568 * (pct / 100));
      const runnerLeft = Math.min(96, Math.max(4, Math.round(2.5 + 95 * (pct / 100))));
      const runnerEmoji = pct === 100 ? '🏆' : pct > 0 ? '🏃' : '👟';
      const milestones = [
        { p: 0, icon: '🚩', left: 3, title: 'Başlangıç' },
        { p: 25, icon: '🪨', left: 26, title: '%25 Engel' },
        { p: 50, icon: '🌉', left: 50, title: '%50 Köprü' },
        { p: 75, icon: '⚡', left: 74, title: '%75 Rampa' },
        { p: 100, icon: '🏆', left: 97, title: '%100 Bitiş' }
      ];
      return '<div class="parkur-wrap ' + (celebrate ? 'celebrate' : '') + '" id="noteProgressTrack">' +
        '<div class="parkur-head"><span class="parkur-msg">' + msg + '</span><span class="parkur-controls">' +
        '<span>' + (total === 1 ? '%' + pct + ' tamam' : doneCount + '/' + total + ' kart') + '</span>' +
        (doneIdx >= 0 ? '<button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="scrollToNoteProgress()">📍 Git</button><button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="clearNoteProgress()">↺</button>' : '') +
        '</span></div>' +
        '<div class="parkur-route-box"><svg viewBox="0 0 600 36" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="pk_st_clip"><rect x="0" y="0" width="' + clipW + '" height="36"></rect></clipPath></defs>' +
        '<path d="M 16 20 C 62 6, 98 6, 138 20 C 178 33, 218 33, 258 20 C 298 6, 338 6, 378 20 C 418 33, 458 33, 498 20 C 534 9, 558 12, 584 18" fill="none" stroke="var(--border-soft)" stroke-width="4.5" stroke-dasharray="7 5" stroke-linecap="round"></path>' +
        '<path d="M 16 20 C 62 6, 98 6, 138 20 C 178 33, 218 33, 258 20 C 298 6, 338 6, 378 20 C 418 33, 458 33, 498 20 C 534 9, 558 12, 584 18" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" clip-path="url(#pk_st_clip)"></path></svg>' +
        milestones.map(m => '<span class="parkur-milestone ' + (pct >= m.p && pct > 0 ? 'reached' : '') + '" style="left:' + m.left + '%;" title="' + m.title + '">' + m.icon + '</span>').join('') +
        '<div class="parkur-runner" style="left:' + runnerLeft + '%;"><span>' + runnerEmoji + '</span><span>%' + pct + '</span></div></div></div>';
    }

    function stripProgressMarkers() {
      (noteData.blocks || []).forEach(b => {
        if (b && typeof b.html === 'string' && b.html.indexOf('so-progress-marker') !== -1) {
          const tmp = document.createElement('div');
          tmp.innerHTML = b.html;
          tmp.querySelectorAll('.so-progress-marker').forEach(el => el.remove());
          b.html = tmp.innerHTML;
        }
      });
    }

    let lastCelebrateKey = '';
    function toggleNoteProgressCheckpoint(blockId) {
      const removing = (noteData.progressBlockId === blockId);
      stripProgressMarkers();
      noteData.progressBlockId = removing ? null : blockId;
      noteData.progressRatio = removing ? 0 : 1;
      noteData.updatedAt = Date.now();
      lastCelebrateKey = noteData.progressBlockId || '';
      syncEmbeddedDataTag();
      renderEditor();
    }
    function placeProgressMarkerAtSelection() {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const cardContent = node?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      const blk = noteData.blocks.find(b => b.id === blockId);
      if (!blk || !cardContent) return;
      const children = [...cardContent.children].filter(el => !el.classList.contains('so-progress-marker') && !el.classList.contains('a4-page-guide'));
      let anchor = node;
      while (anchor && anchor.parentElement !== cardContent) anchor = anchor.parentElement;
      const idx = Math.max(0, children.indexOf(anchor));
      stripProgressMarkers();
      cardContent.querySelectorAll('.so-progress-marker').forEach(el => el.remove());
      const m = document.createElement('div');
      m.className = 'so-progress-marker';
      m.setAttribute('data-so-marker', '1');
      m.setAttribute('contenteditable', 'false');
      m.innerHTML = '<span class="so-pm-flag">📍 Buraya Kadar Geldim</span><span class="so-pm-clear" onclick="event.stopPropagation();clearNoteProgress()">✕</span>';
      if (anchor && anchor.parentElement === cardContent) cardContent.insertBefore(m, anchor);
      else cardContent.appendChild(m);
      blk.html = extractCleanEditorHtml(cardContent);
      noteData.progressBlockId = blockId;
      noteData.progressRatio = Math.min(1, Math.max(0.05, (idx + 1) / Math.max(1, children.length)));
      noteData.updatedAt = Date.now();
      lastCelebrateKey = blockId;
      document.getElementById('selectionPopover').style.display = 'none';
      sel.removeAllRanges();
      syncEmbeddedDataTag();
      renderEditor();
    }
    function hasMeaningfulCardNode(node) {
      if (!node) return false;
      if (node.nodeType === 3) return /\\S/.test(node.nodeValue || '');
      if (node.nodeType !== 1) return false;
      if (node.classList.contains('a4-page-guide') || node.classList.contains('auto-page-break-badge')) return false;
      if (/\\S/.test(node.textContent || '')) return true;
      return Boolean(node.querySelector('img, table, hr, .katex, .inline-photo-card, .so-progress-marker, svg, video, audio'));
    }
    function trimSplitBoundaryNodes(root, fromEnd) {
      let cur = fromEnd ? root.lastChild : root.firstChild;
      while (cur && !hasMeaningfulCardNode(cur)) {
        const next = fromEnd ? cur.previousSibling : cur.nextSibling;
        cur.remove();
        cur = next;
      }
    }
    function splitCardAtSelection() {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const cardContent = node?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      const blkIdx = noteData.blocks.findIndex(b => b.id === blockId);
      const pop = document.getElementById('selectionPopover');
      if (pop) pop.style.display = 'none';
      if (blkIdx < 0 || !cardContent) return;
      const rBefore = document.createRange(), rAfter = document.createRange();
      rBefore.setStart(cardContent, 0);
      rAfter.setEnd(cardContent, cardContent.childNodes.length);
      const guard = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest('.katex-display, .katex, .so-progress-marker, .fit-zoom-btn');
      if (guard && cardContent.contains(guard)) { rBefore.setEndBefore(guard); rAfter.setStartBefore(guard); }
      else { rBefore.setEnd(range.startContainer, range.startOffset); rAfter.setStart(range.startContainer, range.startOffset); }
      const bTmp = document.createElement('div'), aTmp = document.createElement('div');
      bTmp.appendChild(rBefore.cloneContents()); aTmp.appendChild(rAfter.cloneContents());
      trimSplitBoundaryNodes(bTmp, true); trimSplitBoundaryNodes(aTmp, false);
      sel.removeAllRanges();
      if (![...bTmp.childNodes].some(hasMeaningfulCardNode) || ![...aTmp.childNodes].some(hasMeaningfulCardNode)) {
        showStudioToast('Kartın en başından veya en sonundan kesilemez.');
        return;
      }
      pushUndo();
      const blk = noteData.blocks[blkIdx];
      const markerInAfter = Boolean(aTmp.querySelector('.so-progress-marker'));
      blk.html = extractCleanEditorHtml(bTmp);
      const newBlk = { id: 'blk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: extractCleanEditorHtml(aTmp), sideNotes: [] };
      noteData.blocks.splice(blkIdx + 1, 0, newBlk);
      if (noteData.progressBlockId === blk.id && markerInAfter) noteData.progressBlockId = newBlk.id;
      noteData.updatedAt = Date.now();
      syncEmbeddedDataTag();
      renderEditor();
      showStudioToast('✂️ Kart ikiye kesildi.');
    }
    function scrollToNoteProgress() {
      const m = document.querySelector('#editorContainer .so-progress-marker');
      if (m) { m.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (noteData.progressBlockId) scrollToBlock(noteData.progressBlockId);
    }
    function clearNoteProgress() {
      stripProgressMarkers();
      noteData.progressBlockId = null;
      noteData.progressRatio = 0;
      noteData.updatedAt = Date.now();
      syncEmbeddedDataTag();
      renderEditor();
    }

    function renderEditor() {
      const container = document.getElementById('editorContainer');
      updateBulkMoveBar();
      applySettingsToDOM();
      document.getElementById('topbarCrumb').textContent = noteData.title;
      const parkurStats = getParkurStats(noteData);
      const celebrateNow = Boolean(noteData.progressBlockId && lastCelebrateKey === noteData.progressBlockId);
      lastCelebrateKey = '';

      const redCount = countStandalonePinTotal('red');
      const yellowCount = countStandalonePinTotal('yellow');
      const purpleCount = countStandalonePinTotal('purple');
      const hlCount = noteData.blocks.filter(b => /<mark\\b/i.test(b.html || '')).length;
      const totalPins = redCount + yellowCount + purpleCount;
      const topPinBadge = document.getElementById('topbarPinBadge');
      const topPinBtn = document.getElementById('btnTopbarPins');
      if (topPinBadge) topPinBadge.textContent = totalPins;
      if (topPinBtn) topPinBtn.classList.toggle('active', activeMultiFilters.has('red') && activeMultiFilters.has('yellow') && activeMultiFilters.has('purple') && !activeMultiFilters.has('highlight'));

      const filteredList = noteData.blocks.map((b, i) => ({ b, i })).filter(({ b }) => blockMatchesMultiFilter(b));
      const ro = isMobileUI() && mobileReadOnly ? 'false' : 'true';

      let html = '<header class="note-header-compact">' +
        '<div class="note-header-title-wrap">' +
        '<input class="note-title-input" value="' + escapeAttr(noteData.title) + '" onchange="updateNoteTitle(this.value)" placeholder="Konu Başlığı..." />' +
        '<div class="note-tiny-stats"><span>' + new Date(noteData.updatedAt).toLocaleDateString('tr-TR', { day:'numeric', month:'short', year:'numeric' }) + '</span><span>·</span><span class="tiny-stat-pill">🗂️ ' + noteData.blocks.length + ' kart</span><span class="tiny-stat-pill">Sohbet Okulu · FDD</span></div>' +
        '</div>' +
        '<div class="note-header-actions">' +
        '<button class="tool-btn ' + (inNoteSearchOpen ? 'active' : '') + '" onclick="toggleInNoteSearchBar()">🔍 Not İçi Ara</button>' +
        '<button class="tool-btn" onclick="undoLastAction()">↩ Geri Al (' + undoStack.length + ')</button>' +
        '<button class="tool-btn active" onclick="addCardAtEnd()">+ Kart ekle</button>' +
        '</div></header>';

      html += '<div class="in-note-search-bar ' + (inNoteSearchOpen ? 'open' : '') + '" id="inNoteSearchBar">' +
        '<input type="text" id="inNoteSearchInput" class="in-note-search-input" value="' + escapeAttr(inNoteSearchQuery) + '" placeholder="Bu not içinde kelime, formül ara..." oninput="runInNoteSearch(this.value)" />' +
        '<span id="inNoteSearchCount" style="font-size:11.5px;font-weight:700;color:var(--text-muted);white-space:nowrap;">0 / 0</span>' +
        '<button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="stepInNoteMatch(-1)">▲</button>' +
        '<button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="stepInNoteMatch(1)">▼</button>' +
        '<button class="card-mini-btn" onclick="closeInNoteSearchBar()">✕</button></div>';

      html += '<div class="sticky-note-nav ' + (mobileNavBarExpanded ? '' : 'mob-collapsed') + '" id="stickyNoteNav">' +
        '<button class="sticky-nav-mobile-toggle" onclick="toggleMobileNavBar()">' +
        '<span>🧭 Gezinti, Pin & Odak ' + (activeMultiFilters.size > 0 ? '(' + activeMultiFilters.size + ' süzgeç)' : '') + '</span>' +
        '<span>' + (mobileNavBarExpanded ? '▴ Kapat' : '▾ Aç') + '</span></button>' +
        '<div class="sticky-nav-filters">' +
        '<button class="multi-chip ' + (activeMultiFilters.size === 0 ? 'active' : '') + '" onclick="toggleMultiFilterChip(\\'all\\')">Tümü (' + noteData.blocks.length + ')</button>' +
        '<button class="multi-chip ' + (activeMultiFilters.has('red') ? 'active' : '') + '" onclick="toggleMultiFilterChip(\\'red\\')">🔴 ' + redCount + '</button>' +
        '<button class="multi-chip ' + (activeMultiFilters.has('yellow') ? 'active' : '') + '" onclick="toggleMultiFilterChip(\\'yellow\\')">🟡 ' + yellowCount + '</button>' +
        '<button class="multi-chip ' + (activeMultiFilters.has('purple') ? 'active' : '') + '" onclick="toggleMultiFilterChip(\\'purple\\')">🟣 ' + purpleCount + '</button>' +
        '<button class="multi-chip ' + (activeMultiFilters.has('highlight') ? 'active' : '') + '" onclick="toggleMultiFilterChip(\\'highlight\\')">🖍️ ' + hlCount + '</button>' +
        '<button class="multi-chip ' + (settings.spotlightOn ? 'active' : '') + '" id="stickySpotlightBtn" onclick="toggleSpotlight()">⛶ ' + (settings.spotlightOn ? 'Odak: Açık' : 'Odak') + '</button>' +
        '</div>' +
        '<div class="sticky-nav-jump"><select class="nav-jump-select" onchange="if(this.value) scrollToBlock(this.value)"><option value="">☰ Karta git (' + filteredList.length + ')...</option>' +
        filteredList.map(({ b, i }) => {
          const prev = stripHtml(b.html).trim() || b.role || 'Boş kart';
          const pIcon = b.pin === 'red' ? '🔴 ' : b.pin === 'yellow' ? '🟡 ' : b.pin === 'purple' ? '🟣 ' : '';
          return '<option value="' + b.id + '">#' + String(i + 1).padStart(2, '0') + ' · ' + pIcon + escapeAttr(prev.slice(0, 42)) + '</option>';
        }).join('') +
        '</select><button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="jumpFilteredCard(-1)">▲</button>' +
        '<button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="jumpFilteredCard(1)">▼</button></div>' +
        buildParkurBannerHtml(noteData, celebrateNow) + '</div>';

      noteData.blocks.forEach((blk, idx) => {
        const premises = blk.premises || [];
        const sideNotes = blk.sideNotes || [];
        const rightSides = sideNotes.filter(s => (s.pos || 'right') === 'right');
        const bottomSides = sideNotes.filter(s => (s.pos || 'right') === 'bottom');
        const hasPin = Boolean(blk.pin) || /data-inline-pin=/i.test(blk.html || '');
        const hasHl = /<mark\\b/i.test(blk.html || '');
        const isBulkSel = selectedBlockIds.has(blk.id);
        const isVisible = blockMatchesMultiFilter(blk);
        const numStr = '#' + String(idx + 1).padStart(2, '0');
        const optionalRole = (blk.role || '').trim();
        const isCheckpoint = parkurStats.doneIdx === idx;
        const isPassed = parkurStats.doneIdx > idx;

        html += '<div class="block-row ' + (hasPin ? 'has-pin' : '') + ' ' + (hasHl ? 'has-highlight' : '') + ' ' + (blk.pageBreak ? 'page-break-before' : '') + ' ' + (blk.sideNotesHidden ? 'side-notes-hidden' : '') + ' ' + (!isVisible ? 'filtered-out' : '') + '" id="row_' + blk.id + '">' +
          '<article class="lesson-card ' + (isBulkSel ? 'bulk-selected' : '') + ' ' + (isCheckpoint ? 'is-checkpoint' : isPassed ? 'is-passed' : '') + '" data-pin="' + (blk.pin || '') + '">' +
          '<div class="card-toolbar"><div class="card-left-meta">' +
          '<input type="checkbox" class="card-bulk-chk" ' + (isBulkSel ? 'checked' : '') + ' onchange="toggleBlockBulkSelect(\\'' + blk.id + '\\')" />' +
          '<span class="card-index-num">' + numStr + '</span>' +
          (optionalRole ? '<span class="card-optional-tag">' + escapeHtml(optionalRole) + '</span>' : '') +
          (blk.pageBreak ? '<span class="card-optional-tag">📄 Sayfa Kesmesi</span>' : '') +
          '</div><div class="card-actions">' +
          '<button class="card-mini-btn parkur-btn ' + (isCheckpoint ? 'active-checkpoint' : isPassed ? 'passed-checkpoint' : '') + '" onclick="toggleNoteProgressCheckpoint(\\'' + blk.id + '\\')">' + (isCheckpoint ? '📍 <span class="parkur-btn-text">Buradayım</span>' : isPassed ? '✓ <span class="parkur-btn-text">Geçildi</span>' : '🚩 <span class="parkur-btn-text">Buraya geldim</span>') + '</button>' +
          '<button class="card-mini-btn ' + (blk.pin === 'red' ? 'pin-active' : '') + '" onclick="toggleBlockPin(\\'' + blk.id + '\\', \\'red\\')">🔴 <span class="pin-label-text">Anlamadım</span></button>' +
          '<button class="card-mini-btn ' + (blk.pin === 'yellow' ? 'pin-active' : '') + '" onclick="toggleBlockPin(\\'' + blk.id + '\\', \\'yellow\\')">🟡 <span class="pin-label-text">Tekrar</span></button>' +
          '<button class="card-mini-btn ' + (blk.pin === 'purple' ? 'pin-active' : '') + '" onclick="toggleBlockPin(\\'' + blk.id + '\\', \\'purple\\')">🟣 <span class="pin-label-text">Önemli</span></button>' +
          '<button class="card-mini-btn" onclick="addSideNote(\\'' + blk.id + '\\', \\'right\\')" title="Sağa Yan Not Ekle">📝</button>' +
          '<button class="card-mini-btn" onclick="toggleCardDropdown(event, \\'' + blk.id + '\\')">•••</button>' +
          '<div class="card-dropdown-menu" id="cardMenu_' + blk.id + '" onclick="event.stopPropagation()">' +
          '<button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); openZoomInspectForBlock(\\'' + blk.id + '\\')"><span>🔍</span><span>Tam Ekran / Zoom İncele</span></button>' +
          '<label class="dropdown-menu-item" style="cursor:pointer;"><span>📷</span><span>Fotoğraf Ekle</span><input type="file" accept="image/*" hidden onchange="closeAllCardDropdowns(); attachImageToTarget(event, \\'card\\', \\'' + blk.id + '\\')" /></label>' +
          '<button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); moveSingleBlock(' + idx + ', -1)"><span>⬆</span><span>Kartı Yukarı Taşı</span></button>' +
          '<button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); moveSingleBlock(' + idx + ', 1)"><span>⬇</span><span>Kartı Aşağı Taşı</span></button>' +
          '<button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); duplicateBlock(\\'' + blk.id + '\\')"><span>📑</span><span>Kartı Çoğalt</span></button>' +
          '<button class="dropdown-menu-item" onclick="editCardOptionalTag(\\'' + blk.id + '\\')"><span>🏷️</span><span>Kart Etiketi Düzenle</span></button>' +
          '<button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); togglePageBreak(\\'' + blk.id + '\\')"><span>📄</span><span>' + (blk.pageBreak ? 'Sayfa Kesmesini Kaldır' : 'PDF Sayfa Kesmesi Ekle') + '</span></button>' +
          '<div class="dropdown-sep"></div>' +
          '<button class="dropdown-menu-item danger" onclick="closeAllCardDropdowns(); deleteBlock(\\'' + blk.id + '\\')"><span>🗑</span><span>Kartı Sil</span></button>' +
          '</div></div></div>' +
          '<div class="card-content" contenteditable="' + ro + '" ondblclick="if(isMobileUI()&&mobileReadOnly)toggleMobileReadLock()" onblur="saveBlockHtml(\\'' + blk.id + '\\', extractCleanEditorHtml(this), this)">' + blk.html + '</div>' +
          (premises.length ? '<div class="premises-stack ' + (blk.premisesHidden ? 'hidden' : '') + '">' + premises.map((pr, pIdx) => {
            const cStyle = (pr.customW ? 'width:' + pr.customW + ';' : '') + (pr.customH ? 'height:' + pr.customH + ';' : '');
            return '<div class="independent-premise-box align-' + (pr.align || 'full') + '" style="' + cStyle + '">' +
              '<div class="premise-box-head"><span>📌 Öncül ' + (ROMANS[pIdx] || (pIdx + 1) + '.') + '</span><div style="display:flex;align-items:center;gap:2px;flex-wrap:wrap;">' +
              '<button class="card-mini-btn" onclick="setIndependentPremiseAlign(\\'' + blk.id + '\\', \\'' + pr.id + '\\', \\'left\\')">◧ Sol</button>' +
              '<button class="card-mini-btn" onclick="setIndependentPremiseAlign(\\'' + blk.id + '\\', \\'' + pr.id + '\\', \\'full\\')">↔ Tam</button>' +
              '<button class="card-mini-btn" onclick="setIndependentPremiseAlign(\\'' + blk.id + '\\', \\'' + pr.id + '\\', \\'right\\')">◨ Sağ</button>' +
              '<button class="card-mini-btn" onclick="resetBoxAutoSize(\\'premise\\', \\'' + blk.id + '\\', \\'' + pr.id + '\\')">↺ Oto</button>' +
              '<label class="card-mini-btn" style="cursor:pointer;">📷<input type="file" accept="image/*" hidden onchange="attachImageToTarget(event, \\'premise\\', \\'' + blk.id + '\\', null, \\'' + pr.id + '\\')" /></label>' +
              '<button class="card-mini-btn" onclick="deleteIndependentPremise(\\'' + blk.id + '\\', \\'' + pr.id + '\\')">✕</button></div></div>' +
              '<div class="premise-box-content"><div class="premise-text-area" contenteditable="' + ro + '" ondblclick="if(isMobileUI()&&mobileReadOnly)toggleMobileReadLock()" onfocus="pushUndo()" onblur="updateIndependentPremiseHtml(\\'' + blk.id + '\\', \\'' + pr.id + '\\', extractCleanEditorHtml(this))">' + (pr.html || '') + '</div>' +
              (pr.mediaHtml ? '<div class="premise-media-area">' + pr.mediaHtml + '</div>' : '') + '</div>' +
              '<span class="touch-resize-grip" onpointerdown="startTouchBoxResize(event, \\'premise\\', \\'' + blk.id + '\\', \\'' + pr.id + '\\')">↘</span></div>';
          }).join('') + '</div>' : '') +
          '<div class="card-bottom-bar"><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
          '<button class="card-mini-btn" style="border:1px solid var(--border-soft);" onclick="addIndependentPremise(\\'' + blk.id + '\\')">➕ Öncül Ekle (' + (ROMANS[premises.length] || 'Yeni') + ')</button>' +
          (premises.length ? '<button class="card-mini-btn" onclick="togglePremisesVisibility(\\'' + blk.id + '\\')">' + (blk.premisesHidden ? '👁️ Öncülleri Aç (' + premises.length + ')' : '🙈 Öncülleri Kapa (' + premises.length + ')') + '</button>' : '') +
          (sideNotes.length ? '<button class="card-mini-btn" onclick="toggleCardSideNotesVisibility(\\'' + blk.id + '\\')">' + (blk.sideNotesHidden ? '👁️ Yan Notları Aç (' + sideNotes.length + ')' : '🙈 Yan Notları Kapa (' + sideNotes.length + ')') + '</button>' : '') +
          '</div><button class="card-mini-btn" onclick="addSideNote(\\'' + blk.id + '\\', \\'bottom\\')">⬇ Alta Geniş Yan Not</button></div></article>' +
          (rightSides.length ? '<div class="side-right-column side-dropzone" ondragover="onSideDragOver(event)" ondragleave="onSideDragLeave(event)" ondrop="onSideDrop(event, \\'' + blk.id + '\\', \\'right\\')">' + rightSides.map(sn => renderSingleSideNoteHtml(blk.id, sn)).join('') + '</div>' : '') +
          (sideNotes.length ? '<div class="side-bottom-row side-dropzone" style="' + (bottomSides.length === 0 ? 'display:none;' : '') + '" data-has-bottom="' + (bottomSides.length > 0 ? '1' : '0') + '" ondragover="onSideDragOver(event)" ondragleave="onSideDragLeave(event)" ondrop="onSideDrop(event, \\'' + blk.id + '\\', \\'bottom\\')">' + bottomSides.map(sn => renderSingleSideNoteHtml(blk.id, sn)).join('') + '</div>' : '') +
          '</div>' +
          (isVisible ? '<div class="insert-strip"><button class="insert-pill" onclick="insertCardAfter(' + idx + ')">+ Araya ekle</button></div>' : '');
      });

      suppressBlurSaveDepth++;
      try {
        container.innerHTML = html;
      } finally {
        suppressBlurSaveDepth--;
      }
      container.querySelectorAll('.inline-photo-card img').forEach(im => { im.style.cursor = 'zoom-in'; im.onclick = () => openPhotoLightbox(im.src); });
      renderMathInContainer(container);
      autoFitWideBlocksInContainer(container);
      renderA4PageGuides();
      if (inNoteSearchOpen && inNoteSearchQuery.trim()) applyInNoteSearchHighlights(false);
    }

    function updateDrawerBackdrop() {
      const bd = document.getElementById('drawerBackdrop');
      const ww = document.getElementById('workspaceWrap');
      const rdOpen = Boolean(ww && !ww.classList.contains('right-collapsed'));
      const btn = document.getElementById('btnRightDrawer');
      if (btn) {
        btn.setAttribute('aria-expanded', rdOpen ? 'true' : 'false');
        btn.classList.toggle('active', rdOpen);
      }
      if (!bd) return;
      bd.classList.toggle('visible', (isMobileUI() || window.innerWidth <= 1080) && rdOpen);
    }
    function closeRightDrawer() {
      const ww = document.getElementById('workspaceWrap');
      if (!ww || ww.classList.contains('right-collapsed')) return;
      ww.classList.add('right-collapsed');
      updateDrawerBackdrop();
    }
    function closeMobileDrawers() {
      closeRightDrawer();
    }
    function toggleRightDrawer() {
      document.getElementById('workspaceWrap').classList.toggle('right-collapsed');
      applySettingsToDOM();
      updateDrawerBackdrop();
    }
    function closeModal(id) { document.getElementById(id)?.classList.remove('open'); }

    document.addEventListener('click', (e) => {
      const ww = document.getElementById('workspaceWrap');
      if (!ww || ww.classList.contains('right-collapsed')) return;
      const drawer = document.getElementById('rightDrawer');
      const toggleBtn = document.getElementById('btnRightDrawer');
      if (drawer && drawer.contains(e.target)) return;
      if (toggleBtn && toggleBtn.contains(e.target)) return;
      if (e.target.closest && e.target.closest('.mob-nav-btn')) return;
      closeRightDrawer();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const ww = document.getElementById('workspaceWrap');
        if (ww && !ww.classList.contains('right-collapsed')) {
          e.preventDefault();
          closeRightDrawer();
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (!inNoteSearchOpen) toggleInNoteSearchBar();
        else document.getElementById('inNoteSearchInput')?.focus();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.isContentEditable && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
        e.preventDefault(); undoLastAction();
      }
    });

    window.addEventListener('DOMContentLoaded', () => {
      applyViewportModeClass();
      document.getElementById('workspaceWrap')?.classList.add('right-collapsed');
      updateDrawerBackdrop();
      mobileReadOnly = isMobileUI();
      const edScroll = document.getElementById('editorScroll');
      const topFab = document.getElementById('scrollTopFab');
      if (edScroll && topFab) edScroll.addEventListener('scroll', () => topFab.classList.toggle('visible', edScroll.scrollTop > 380), { passive: true });
      renderEditor();
    });
    window.addEventListener('load', () => {
      renderMathInContainer(document.getElementById('editorContainer'));
      autoFitWideBlocksInContainer(document.getElementById('editorContainer'));
    });`;

      return `<!DOCTYPE html>
<html lang="tr" data-theme="${escapeAttr(safeSettings.theme)}" data-font="${escapeAttr(safeSettings.font)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, viewport-fit=cover" />
  <meta name="theme-color" content="#143528" />
  <title>${safeTitle} · Sohbet Okulu (FDD)</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&family=Comic+Neue:ital,wght@0,400;0,700;1,400&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Lora:ital,wght@0,400;0,600;1,400&family=Merriweather:ital,wght@0,400;0,700;1,400&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;1,6..72,400&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"><\/script>
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/mhchem.min.js"><\/script>
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"><\/script>
  <style>${liveCss}
${standaloneExtraCss}</style>
</head>
<body>
  <div class="app-shell" id="appShell">
    <div class="drawer-backdrop" id="drawerBackdrop" onclick="closeMobileDrawers()"></div>
    <main class="main-stage">
      <header class="topbar">
        <div class="topbar-left">
          <div class="so-brand-chip" title="Sohbet Okulu · FDD Çevrimdışı Çalışma Çıktısı">
            <span class="so-brand-badge-icon" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                <rect x="4" y="3" width="16" height="18" rx="3" stroke="#d9e89c" stroke-width="2.2"/>
                <path d="M8 8H16M8 12H16M8 16H12" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
              </svg>
            </span>
            <span class="so-brand-name">Sohbet Okulu</span>
            <span class="so-fdd-badge">FDD · v${APP_VER}</span>
          </div>
          <span class="topbar-note-crumb" id="topbarCrumb">${safeTitle}</span>
        </div>
        <div class="topbar-right">
          <button class="tool-btn mobile-only-btn" id="btnMobileReadLock" onclick="toggleMobileReadLock()" title="Okuma / Düzenleme kilidi">📖 Okuma</button>
          <button class="tool-btn mobile-only-btn" id="btnMobileInNoteSearch" onclick="toggleInNoteSearchBar()" title="Not içinde ara">🔍 Ara</button>
          <button class="tool-btn" id="btnTopbarPins" onclick="toggleTopbarPinsFilter()" title="Pinli kartları süz">📌 Pinler <span class="pill-mini-badge" id="topbarPinBadge">0</span></button>
          <button class="tool-btn" onclick="saveStandaloneCopyHtml()" title="Yaptığınız vurgu ve düzenlemeleri yeni HTML olarak indirin">💾 Kaydet</button>
          <button class="tool-btn so-appearance-btn" id="btnRightDrawer" onclick="toggleRightDrawer()" aria-expanded="false" aria-controls="rightDrawer" title="Görünüm ve ayarlar panelini aç/kapat">⚙️ Görünüm</button>
        </div>
      </header>

      <div class="bulk-move-bar" id="bulkMoveBar">
        <span id="bulkSelectedLabel"><strong>0 kart</strong> seçildi</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="tool-btn" onclick="moveSelectedBlocksGroup(-1)">⬆ Yukarı Taşı</button>
          <button class="tool-btn" onclick="moveSelectedBlocksGroup(1)">⬇ Aşağı Taşı</button>
          <button class="tool-btn btn-danger-soft" onclick="deleteSelectedBlocks()">🗑 Seçilenleri Sil</button>
          <button class="tool-btn" onclick="clearBlockSelection()">✕ Temizle</button>
        </div>
      </div>

      <div class="workspace-wrap right-collapsed" id="workspaceWrap">
        <div class="editor-scroll" id="editorScroll">
          <div class="editor-container" id="editorContainer"></div>
          <div class="editor-container">
            <footer class="so-standalone-footer">
              <span><strong>Sohbet Okulu</strong> · Bağımsız Çalışma Çıktısı (Salt Not Modu)</span>
              <span><strong>FDD</strong> Tasarım &amp; Eğitim Stüdyosu Tescilli Çıktısı · Sürüm <strong>v${APP_VER}</strong></span>
            </footer>
          </div>
        </div>

        <aside class="right-drawer" id="rightDrawer">
          <div class="right-panel-section">
            <div class="right-sec-title">
              <span>🎛️ Not düzeni ve araçlar</span>
              <button class="card-mini-btn" onclick="toggleRightDrawer()">✕</button>
            </div>
            <button class="reading-tool-row" onclick="saveStandaloneCopyHtml()"><span>💾 Düzenlenmiş HTML kaydet</span></button>
            <button class="reading-tool-row" onclick="toggleGlobalPremises()"><span id="lblGlobalPremises">🙈 Tüm öncülleri kapa</span></button>
            <button class="reading-tool-row" onclick="toggleGlobalSideNotes()"><span id="lblGlobalSideNotes">🙈 Tüm yan notları kapa</span></button>
            <button class="reading-tool-row" onclick="copyAllHighlights()"><span>📋 Tüm vurguları kopyala</span></button>
            <button class="reading-tool-row" id="btnA4ViewRow" onclick="toggleA4ViewMode()"><span>📄 A4 Sayfa Görünümü</span><span id="a4ViewStateTag" style="font-size:11px;font-weight:700;">Kapalı</span></button>
            <button class="reading-tool-row" onclick="smartPrintStandalone()"><span>🖨️ Akıllı Sayfa Böl &amp; A4 PDF</span></button>
            <div style="border-top:1px solid var(--border-soft);margin-top:8px;padding-top:8px;">
              <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;">
                <span>⏳ Çalışma Sayacı</span>
                <strong id="studyTimerDisplay" style="font-family:var(--font-mono);color:var(--accent);">00:00</strong>
              </div>
              <div style="display:flex;gap:5px;margin-top:6px;">
                <button class="card-mini-btn" style="flex:1;justify-content:center;border:1px solid var(--border-soft);" onclick="toggleStudyTimer()" id="studyTimerBtn">▶ Başlat</button>
                <button class="card-mini-btn" style="border:1px solid var(--border-soft);" onclick="resetStudyTimer()">↺ Sıfırla</button>
              </div>
            </div>
          </div>

          <div class="right-panel-section">
            <div class="right-sec-title"><span>🎨 Tema ve yazı tipi</span></div>
            <div class="font-stepper-box">
              <button class="stepper-btn" onclick="stepFontSize(-1)">A-</button>
              <span id="fontSizeValueLabel" style="font-size:12.5px;font-weight:700;">16 px</span>
              <button class="stepper-btn" onclick="stepFontSize(1)">A+</button>
            </div>
            <div class="font-stepper-box">
              <button class="stepper-btn" onclick="stepZoomPct(-10)">🔍-</button>
              <span id="zoomPctValueLabel" style="font-size:12.5px;font-weight:700;">%100</span>
              <button class="stepper-btn" onclick="stepZoomPct(10)">🔍+</button>
            </div>
            <div class="font-stepper-box" title="Normal metni bozmadan yalnızca formülleri ve fx çözüm bloklarını büyütür">
              <button class="stepper-btn" onclick="stepMathScale(-10)">fx-</button>
              <span id="mathScaleValueLabel" style="font-size:12.5px;font-weight:700;">fx %100</span>
              <button class="stepper-btn" onclick="stepMathScale(10)">fx+</button>
            </div>
            <button class="reading-tool-row" id="btnFitScreenRow" onclick="toggleFitToScreen()">
              <span>📐 Tablo &amp; formülleri sığdır</span>
              <span id="fitScreenStateTag" style="font-size:11px;font-weight:700;">Açık ✓</span>
            </button>
            <select id="fontSelect" class="right-select" onchange="setFont(this.value)">
              <option value="jakarta">Aa Plus Jakarta Sans</option>
              <option value="inter">Aa Inter (Net)</option>
              <option value="newsreader">Aa Newsreader (Akademik)</option>
              <option value="lora">Aa Lora (Kitap Serif)</option>
              <option value="merriweather">Aa Merriweather (Klasik)</option>
              <option value="atkinson">Aa Atkinson Hyperlegible</option>
              <option value="comic">Aa Comic Neue (El Yazısı)</option>
              <option value="mono">Aa JetBrains Mono (Teknik)</option>
            </select>
            <select id="themeSelect" class="right-select" onchange="setTheme(this.value)">
              <option value="kenar">🌲 Orman Stüdyo (Kenar)</option>
              <option value="warm">📜 Sıcak Kağıt (Warm)</option>
              <option value="sage">🌿 Adaçayı Odak (Sage)</option>
              <option value="nordic">❄️ İskandinav Günü (Nordic)</option>
              <option value="sand">🏜️ Kum &amp; Kehribar (Sand)</option>
              <option value="lavender">🪻 Lavanta Sakinliği</option>
              <option value="sepia">☕ Klasik Kitap (Sepia)</option>
              <option value="midnight">🌙 Gece Çalışması (Koyu)</option>
            </select>
            <div style="display:flex;gap:5px;margin-bottom:7px;">
              <select id="dynamicThemeSelect" class="right-select" style="margin-bottom:0;" onchange="setDynamicThemeInterval(this.value)">
                <option value="0">⏱️ Dinamik Tema: Kapalı</option>
                <option value="1">⏱️ 1 dk'da bir değiştir</option>
                <option value="30">⏱️ 30 dk'da bir değiştir</option>
                <option value="60">⏱️ 60 dk'da bir değiştir</option>
              </select>
              <button class="tool-btn" style="padding:0 10px;" onclick="cycleThemeNow()" title="Sonraki Temaya Geç">✨</button>
            </div>
            <select id="viewportModeSelect" class="right-select" style="margin-bottom:0;" onchange="setViewportMode(this.value)">
              <option value="auto">📱 Görünüm: Otomatik (Cihaza Göre)</option>
              <option value="mobile">📱 Görünüm: Mobil Arayüz</option>
              <option value="desktop">🖥️ Görünüm: Masaüstü (PC)</option>
            </select>
          </div>
        </aside>
      </div>
    </main>
  </div>

  <div class="selection-popover" id="selectionPopover" onmousedown="event.preventDefault()" ontouchstart="event.stopPropagation()">
    <div class="sel-pop-row">
      <button class="hl-swatch" style="background:#fde047;" onpointerdown="event.preventDefault();applyHighlight('hl-yellow')" title="Sarı Vurgu"></button>
      <button class="hl-swatch" style="background:#86efac;" onpointerdown="event.preventDefault();applyHighlight('hl-green')" title="Yeşil Vurgu"></button>
      <button class="hl-swatch" style="background:#f9a8d4;" onpointerdown="event.preventDefault();applyHighlight('hl-pink')" title="Pembe Vurgu"></button>
      <button class="mini-icon-btn" style="color:#fff;font-size:13px;padding:4px 7px;" onpointerdown="event.preventDefault();removeHighlight()" title="Vurguyu Temizle">✕</button>
      <span style="width:1px;height:18px;background:rgba(255,255,255,0.25);margin:0 2px;"></span>
      <button class="fmt-btn" onpointerdown="event.preventDefault();applyTextStyle('bold')" title="Kalın"><strong>B</strong></button>
      <button class="fmt-btn" onpointerdown="event.preventDefault();applyTextStyle('italic')" title="İtalik"><em>I</em></button>
      <button class="fmt-btn" onpointerdown="event.preventDefault();applyTextStyle('underline')" title="Altı Çizili"><u>U</u></button>
      <button class="fmt-btn" onpointerdown="event.preventDefault();toggleMathFocusSelection()" title="Formül / Çözüm Büyüt (fx)"><strong>fx</strong></button>
      <button class="fmt-btn" onpointerdown="event.preventDefault();placeProgressMarkerAtSelection()" title="Buraya Geldim İşaretçisi (Marker) Koy">🚩</button>
      <button class="fmt-pill-btn" onpointerdown="event.preventDefault();splitCardAtSelection()" title="Kartı Buradan Kes (İkiye Böl)">✂️ Kes</button>
    </div>
    <div class="sel-pop-row sub-tools" id="selPopCardSubTools">
      <button class="fmt-pill-btn" style="border-color:rgba(248,113,113,0.5);background:rgba(239,68,68,0.22);color:#fecaca;" onpointerdown="event.preventDefault();applyInlinePinAtSelection('red')" title="Seçili noktayı Anlamadım olarak işaretle">🔴 Anlamadım</button>
      <button class="fmt-pill-btn" style="border-color:rgba(250,204,21,0.5);background:rgba(234,179,8,0.22);color:#fef08a;" onpointerdown="event.preventDefault();applyInlinePinAtSelection('yellow')" title="Seçili noktayı Tekrar Bak olarak işaretle">🟡 Tekrar</button>
      <button class="fmt-pill-btn" style="border-color:rgba(192,132,252,0.5);background:rgba(168,85,247,0.22);color:#e9d5ff;" onpointerdown="event.preventDefault();applyInlinePinAtSelection('purple')" title="Seçili noktayı Önemli olarak işaretle">🟣 Önemli</button>
      <button class="fmt-pill-btn" style="border-color:rgba(148,163,184,0.45);background:rgba(255,255,255,0.12);color:#f1f5f9;" onpointerdown="event.preventDefault();insertInlinePremiseAtSelection()" title="Tam bu noktaya Öncül / Ara Not kutusu ekle">📌 Öncül</button>
    </div>
  </div>

  <!-- TIKLANAN YERDE AÇILAN YEREL ONAY / BİLDİRİM / GİRDİ KUTUSU -->
  <div class="contextual-popover" id="contextualPopover" onclick="event.stopPropagation()"></div>

  <button class="scroll-top-fab" id="scrollTopFab" onclick="document.getElementById('editorScroll').scrollTo({top:0,behavior:'smooth'})">↑ Başa Dön</button>

  <nav class="mobile-bottom-nav">
    <button class="mob-nav-btn" onclick="toggleInNoteSearchBar()"><span>🔍</span><span>Ara</span></button>
    <button class="mob-nav-btn" onclick="addCardAtEnd()"><span>➕</span><span>Kart</span></button>
    <button class="mob-nav-btn" onpointerdown="event.preventDefault();triggerMobileHighlightAction()"><span>🖍️</span><span>Vurgu</span></button>
    <button class="mob-nav-btn" onclick="smartPrintStandalone()"><span>🖨️</span><span>Yazdır</span></button>
    <button class="mob-nav-btn" onclick="toggleRightDrawer()"><span>⚙️</span><span>Ayarlar</span></button>
  </nav>

  <div class="modal-backdrop" id="zoomInspectModal" onclick="closeModal('zoomInspectModal')">
    <div class="modal-box" style="max-width:94vw;width:94vw;" onclick="event.stopPropagation()">
      <div class="modal-head" style="flex-wrap:wrap;gap:8px;">
        <strong id="zoomInspectTitle">🔍 Yakınlaştır &amp; İncele</strong>
        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
          <button class="tool-btn" style="height:30px;padding:0 9px;" onclick="setInspectZoom(inspectZoomScale - 0.25)">➖</button>
          <span id="inspectZoomLabel" style="font-size:12px;font-weight:700;min-width:44px;text-align:center;">%100</span>
          <button class="tool-btn" style="height:30px;padding:0 9px;" onclick="setInspectZoom(inspectZoomScale + 0.25)">➕</button>
          <button class="tool-btn" style="height:30px;padding:0 9px;" onclick="setInspectZoom(1.5)">%150</button>
          <button class="tool-btn" style="height:30px;padding:0 9px;" onclick="fitInspectStageToModal()">📐 Sığdır</button>
          <button class="card-mini-btn" onclick="closeModal('zoomInspectModal')">✕ Kapat</button>
        </div>
      </div>
      <div class="zoom-inspect-viewport" id="zoomInspectViewport"><div class="zoom-inspect-stage" id="zoomInspectStage"></div></div>
    </div>
  </div>

  <div class="modal-backdrop" id="photoLightboxModal" onclick="closeModal('photoLightboxModal')">
    <div style="position:relative;max-width:95vw;max-height:92vh;display:flex;flex-direction:column;align-items:center;gap:8px;" onclick="event.stopPropagation()">
      <img id="photoLightboxImg" src="" style="max-width:94vw;max-height:84vh;border-radius:12px;box-shadow:0 20px 50px rgba(0,0,0,0.65);background:#111;" alt="Tam ekran görsel" />
      <button class="tool-btn active" onclick="closeModal('photoLightboxModal')">✕ Kapat</button>
    </div>
  </div>

  <div class="studio-toast" id="studioToast" role="status" aria-live="polite">
    <span id="studioToastMsg"></span>
    <button class="studio-toast-btn" id="studioToastAction" style="display:none;"></button>
    <button class="mini-icon-btn" style="color:#fff;" onclick="hideStudioToast()">✕</button>
  </div>

  <script id="sohbetOkuluStandaloneData" type="application/json">${embeddedJson}<\/script>
  <script>${standaloneScript}<\/script>
</body>
</html>`;
    }
