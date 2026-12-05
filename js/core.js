    /* ==========================================================================
       SOHBET OKULU v4.12.1 — HİBRİT DEPOLAMA (LOCALSTORAGE + INDEXEDDB) & MODEL
       ========================================================================== */
    const DB_KEY = 'ders_studyosu_db_v1';
    const IDB_NAME = 'SohbetOkuluMasterIDB';
    let _uidSeq = 0;
    function uid(prefix = 'id') {
      _uidSeq = (_uidSeq + 1) % 10000;
      return `${prefix}_${Date.now()}_${_uidSeq}_${Math.random().toString(36).slice(2, 6)}`;
    }
    const DEFAULT_QUICK_TOOLS = [
      { id: 'dictate', icon: '🎙️', label: 'Kesintisiz Dikte' },
      { id: 'offline_rec', icon: '⏺️', label: 'Ses Kaydı İndir' },
      { id: 'smart_paste', icon: '📋', label: 'Akıllı Yapıştır' },
      { id: 'add_card', icon: '➕', label: 'Yeni Kart' },
      { id: 'print_pdf', icon: '🖨️', label: 'A4 PDF / Yazdır' }
    ];
    const ROMANS = ['I.', 'II.', 'III.', 'IV.', 'V.', 'VI.'];

    let db = {
      version: '4.12.1',
      folders: [],
      deletedFolderIds: {},
      deletedNoteIds: {},
      foldersUpdatedAt: 0,
      updatedAt: 0,
      notes: [],
      activeNoteId: null,
      settings: {
        theme: 'kenar',
        font: 'jakarta',
        fontSizePx: 16,
        dynamicMinutes: 0,
        spotlightOn: false,
        sortMode: 'updated',
        a4View: false,
        quickTools: DEFAULT_QUICK_TOOLS
      }
    };

    let currentUserState = { isLoggedIn: false, name: 'Misafir Kullanıcı', email: '' };
    let libraryView = 'all';
    let activeFolderId = null;
    let activeMultiFilters = new Set(); // Çoklu seçim: 'red' | 'yellow' | 'purple' | 'highlight'
    let currentJumpCursor = -1;
    let selectedQuickIds = new Set();
    let selectedBlockIds = new Set();
    let openDropdownCardId = null;
    let openSidebarMenuId = null;
    let activeInlineRename = null;
    let deferredSidebarRender = false;
    let folderSingleClickTimer = null;
    let mobileNavBarExpanded = false;
    let librarySectionCollapsed = window.innerWidth <= 640;
    let footerSectionCollapsed = window.innerWidth <= 640;
    let mobileReadOnly = window.innerWidth <= 640;
    let inNoteSearchOpen = false;
    let inNoteSearchQuery = '';
    let inNoteMatchElements = [];
    let inNoteMatchIndex = -1;
    let undoStack = [];
    let dynamicTimer = null;
    let activeFocusTarget = { type: 'card', blockId: null, sideNoteId: null, premiseBoxId: null };
    let suppressBlurSaveDepth = 0;
    let typingUndoArmedKey = '';
    let lastPointerPos = { x: Math.round(window.innerWidth / 2), y: 120 };
    let ctxPopoverTimer = null;

    document.addEventListener('pointerdown', (e) => {
      if (typeof e.clientX === 'number' && (e.clientX > 0 || e.clientY > 0)) {
        lastPointerPos = { x: e.clientX, y: e.clientY };
      }
      const pop = document.getElementById('contextualPopover');
      if (pop && pop.classList.contains('open') && !pop.contains(e.target)) {
        closeContextualPopover();
      }
    }, { capture: true, passive: true });

    document.addEventListener('beforeinput', (e) => {
      const ed = (e.target?.nodeType === 1 ? e.target : e.target?.parentElement)?.closest('.card-content, .premise-text-area, .side-note-body');
      if (!ed) return;
      const rowId = ed.closest('.block-row')?.id || 'ed';
      const key = `${db.activeNoteId || ''}:${rowId}`;
      if (typingUndoArmedKey !== key) {
        typingUndoArmedKey = key;
        pushUndo('active');
      }
    }, { capture: true });

    function closeContextualPopover() {
      const pop = document.getElementById('contextualPopover');
      if (pop) {
        pop.classList.remove('open', 'notice-only');
        pop.innerHTML = '';
      }
      if (ctxPopoverTimer) { clearTimeout(ctxPopoverTimer); ctxPopoverTimer = null; }
    }

    function positionContextualPopover(pop, anchorEl = null) {
      let ax = lastPointerPos.x || Math.round(window.innerWidth / 2);
      let ay = lastPointerPos.y || 120;
      if (anchorEl && anchorEl.getBoundingClientRect) {
        const r = anchorEl.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) {
          ax = r.left + Math.min(r.width / 2, 110);
          ay = r.bottom + 6;
        }
      }
      pop.style.left = '10px';
      pop.style.top = '10px';
      pop.classList.add('open');
      const pw = pop.offsetWidth || 260;
      const ph = pop.offsetHeight || 64;
      const left = Math.min(window.innerWidth - pw - 12, Math.max(10, Math.round(ax - pw / 2)));
      let top = Math.round(ay + 10);
      if (top + ph > window.innerHeight - 12) {
        top = Math.max(10, Math.round(ay - ph - 12));
      }
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
    }

    function showLocalNotice(msg, { anchorEl = null, durationMs = 2400 } = {}) {
      const pop = document.getElementById('contextualPopover');
      if (!pop) return showStudioToast(msg, null, null, durationMs);
      if (ctxPopoverTimer) clearTimeout(ctxPopoverTimer);
      pop.className = 'contextual-popover notice-only';
      pop.textContent = msg;
      positionContextualPopover(pop, anchorEl);
      ctxPopoverTimer = setTimeout(closeContextualPopover, durationMs);
    }

    function openContextualConfirm(msg, { confirmText = 'Evet, Onayla', danger = true, anchorEl = null, onConfirm = null } = {}) {
      const pop = document.getElementById('contextualPopover');
      if (!pop) return;
      if (ctxPopoverTimer) { clearTimeout(ctxPopoverTimer); ctxPopoverTimer = null; }
      pop.className = 'contextual-popover';
      pop.innerHTML = `
        <div style="font-weight:600;">${escapeHtml(msg)}</div>
        <div class="ctx-pop-actions">
          <button type="button" class="card-mini-btn" style="border:1px solid var(--border-soft);padding:5px 10px;" id="ctxCancelBtn">Vazgeç</button>
          <button type="button" class="card-mini-btn" style="padding:5px 11px;font-weight:700;background:${danger ? '#dc2626' : 'var(--accent)'};color:#fff;" id="ctxConfirmBtn">${escapeHtml(confirmText)}</button>
        </div>
      `;
      positionContextualPopover(pop, anchorEl);
      const okBtn = document.getElementById('ctxConfirmBtn');
      const cancelBtn = document.getElementById('ctxCancelBtn');
      cancelBtn.onclick = () => closeContextualPopover();
      okBtn.onclick = () => {
        closeContextualPopover();
        if (typeof onConfirm === 'function') onConfirm();
      };
      okBtn.onkeydown = (ev) => {
        if (ev.key === 'Escape') { ev.preventDefault(); closeContextualPopover(); }
      };
      requestAnimationFrame(() => okBtn.focus({ preventScroll: true }));
    }

    function openContextualPrompt(msg, defaultVal = '', { placeholder = '', confirmText = 'Kaydet', anchorEl = null, onSubmit = null } = {}) {
      const pop = document.getElementById('contextualPopover');
      if (!pop) return;
      if (ctxPopoverTimer) { clearTimeout(ctxPopoverTimer); ctxPopoverTimer = null; }
      pop.className = 'contextual-popover';
      pop.innerHTML = `
        <div style="font-weight:600;">${escapeHtml(msg)}</div>
        <input type="text" class="ctx-pop-input" id="ctxPromptInput" value="${escapeAttr(defaultVal)}" placeholder="${escapeAttr(placeholder)}" />
        <div class="ctx-pop-actions">
          <button type="button" class="card-mini-btn" style="border:1px solid var(--border-soft);padding:5px 10px;" id="ctxPromptCancel">Vazgeç</button>
          <button type="button" class="card-mini-btn" style="padding:5px 11px;font-weight:700;background:var(--accent);color:#fff;" id="ctxPromptOk">${escapeHtml(confirmText)}</button>
        </div>
      `;
      positionContextualPopover(pop, anchorEl);
      const inp = document.getElementById('ctxPromptInput');
      const finish = (save) => {
        const val = inp ? inp.value : '';
        closeContextualPopover();
        if (save && typeof onSubmit === 'function') onSubmit(val);
      };
      document.getElementById('ctxPromptCancel').onclick = () => finish(false);
      document.getElementById('ctxPromptOk').onclick = () => finish(true);
      inp.onkeydown = (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
        else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
      };
      requestAnimationFrame(() => { inp.focus({ preventScroll: true }); inp.select(); });
    }
    window.showLocalNotice = showLocalNotice;
    window.openContextualConfirm = openContextualConfirm;
    window.openContextualPrompt = openContextualPrompt;

    function isMobileUI() {
      const mode = db.settings?.viewportMode || 'auto';
      if (mode === 'mobile') return true;
      if (mode === 'desktop') return false;
      return window.innerWidth <= 640;
    }

    function applyViewportModeClass() {
      const mob = isMobileUI();
      document.body.classList.toggle('is-mobile-ui', mob);
      const sel = document.getElementById('viewportModeSelect');
      if (sel) sel.value = db.settings?.viewportMode || 'auto';
    }

    function setViewportMode(mode) {
      db.settings.viewportMode = mode;
      applyViewportModeClass();
      if (isMobileUI()) {
        librarySectionCollapsed = true;
        footerSectionCollapsed = true;
        mobileReadOnly = true;
        document.getElementById('workspaceWrap')?.classList.add('right-collapsed');
      } else {
        librarySectionCollapsed = false;
        footerSectionCollapsed = false;
        mobileReadOnly = false;
        document.getElementById('appShell')?.classList.remove('sidebar-collapsed');
      }
      updateDrawerBackdrop();
      saveDatabase();
      renderAll();
    }

    let resizeUiTimer = null;
    window.addEventListener('resize', () => {
      if (resizeUiTimer) clearTimeout(resizeUiTimer);
      resizeUiTimer = setTimeout(() => {
        applyViewportModeClass();
        updateDrawerBackdrop();
      }, 90);
    }, { passive: true });

    /* Açık ••• menülerini dışarı tıklayınca kapat */
    document.addEventListener('click', (e) => {
      if (openDropdownCardId && !e.target.closest('.card-actions')) {
        openDropdownCardId = null;
        document.querySelectorAll('.card-dropdown-menu.open').forEach(m => m.classList.remove('open'));
      }
      if (openSidebarMenuId && !e.target.closest('.sb-item-menu-wrap')) {
        openSidebarMenuId = null;
        document.querySelectorAll('.sb-dropdown-menu.open').forEach(m => m.classList.remove('open'));
      }
    });

    /* Çevrimiçi / Çevrimdışı Durum Takibi */
    function updateNetworkBadge() {
      const pill = document.getElementById('netStatusPill');
      const drawerNet = document.getElementById('drawerNetStatusText');
      if (navigator.onLine) {
        if (pill) { pill.classList.remove('offline'); pill.textContent = '🌐 Çevrimiçi'; }
        if (drawerNet) drawerNet.textContent = '🌐 Çevrimiçi (Bulut Hazır)';
      } else {
        if (pill) { pill.classList.add('offline'); pill.textContent = '📴 Çevrimdışı Hazır'; }
        if (drawerNet) drawerNet.textContent = '📴 Çevrimdışı (Yerel Kayıt)';
      }
    }
    window.addEventListener('online', updateNetworkBadge);
    window.addEventListener('offline', updateNetworkBadge);

    /* IndexedDB Hibrit Yedekleme Motoru (Önbellekli tek bağlantı + 5 MB localStorage kilidi yok) */
    let cachedIdbPromise = null;
    function getMasterIdb() {
      if (cachedIdbPromise) return cachedIdbPromise;
      cachedIdbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(IDB_NAME, 1);
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains('state')) req.result.createObjectStore('state');
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => { cachedIdbPromise = null; resolve(null); };
        } catch (e) { cachedIdbPromise = null; resolve(null); }
      });
      return cachedIdbPromise;
    }

    function writeMasterToIndexedDB(payload, onComplete = null) {
      getMasterIdb().then((idb) => {
        if (!idb) return;
        try {
          const tx = idb.transaction('state', 'readwrite');
          tx.objectStore('state').put(payload, 'master_db');
          if (typeof onComplete === 'function') tx.oncomplete = onComplete;
        } catch (e) {}
      });
    }

    function readMasterFromIndexedDB() {
      return getMasterIdb().then((idb) => new Promise((resolve) => {
        if (!idb) return resolve(null);
        try {
          const tx = idb.transaction('state', 'readonly');
          const getReq = tx.objectStore('state').get('master_db');
          getReq.onsuccess = () => resolve(getReq.result || null);
          getReq.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      }));
    }

    /* Google Giriş & Misafir Durumu Yönetimi */
    function updateAuthUI(user) {
      const dot = document.getElementById('userStatusDot');
      const nameEl = document.getElementById('userNameText');
      const subEl = document.getElementById('userRoleSub');
      const btn = document.getElementById('googleAuthBtn');
      if (user && (user.email || user.displayName)) {
        currentUserState = { isLoggedIn: true, name: user.displayName || user.email, email: user.email || '' };
        dot.classList.add('online');
        nameEl.textContent = currentUserState.name;
        subEl.textContent = 'Google Bulut · 1 GB Kapasite';
        btn.textContent = 'Çıkış';
      } else {
        currentUserState = { isLoggedIn: false, name: 'Misafir Kullanıcı', email: '' };
        dot.classList.remove('online');
        nameEl.textContent = 'Misafir Kullanıcı';
        subEl.textContent = 'Yerel IndexedDB · 50 MB';
        btn.textContent = 'Google Giriş';
      }
      updateGlobalBatteryGauge();
      if (document.getElementById('backupModal')?.classList.contains('open')) {
        refreshCloudSnapshotsUI();
        refreshOwnerCloudTrashUI();
      }
    }
    window.setAuthUserUI = updateAuthUI;

    function handleGoogleAuthClick() {
      if (currentUserState.isLoggedIn) {
        if (typeof window.logoutGoogle === 'function') window.logoutGoogle();
        else if (typeof window.signOutGoogle === 'function') window.signOutGoogle();
        else updateAuthUI(null);
      } else {
        if (typeof window.loginWithGoogle === 'function') window.loginWithGoogle();
        else if (typeof window.signInWithGoogle === 'function') window.signInWithGoogle();
        else showLocalNotice('Google girişi için sayfanın https:// üzerinden açık olduğundan emin olun.');
      }
    }

    let resolveAppDbReady = null;
    const appDbReadyPromise = new Promise(res => { resolveAppDbReady = res; });
    window.waitForAppDbReady = () => appDbReadyPromise;

    function getFolderTrailForId(folders, folderId) {
      const byId = new Map((folders || []).map(f => [f.id, f]));
      const trail = [];
      const seen = new Set();
      let cur = byId.get(folderId);
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        trail.unshift({
          id: cur.id,
          name: cur.name,
          parentId: cur.parentId || null,
          pinned: Boolean(cur.pinned),
          order: Number(cur.order || 0)
        });
        cur = cur.parentId ? byId.get(cur.parentId) : null;
      }
      return trail;
    }

    let foldersDirty = true;
    function attachFolderTrailsToNotes() {
      const byId = new Map((db.folders || []).map(f => [f.id, f]));
      (db.notes || []).forEach(n => {
        if (!n || n.isQuickPool || !n.folderId) return;
        const folder = byId.get(n.folderId);
        if (folder) {
          n.folderTrail = getFolderTrailForId(db.folders, n.folderId);
        }
      });
    }
    window.ensureFolderTrailsSynced = () => {
      if (foldersDirty) {
        attachFolderTrailsToNotes();
        foldersDirty = false;
      }
    };

    function getSortedSiblings(parentId = null) {
      return (db.folders || [])
        .filter(f => (f.parentId || null) === (parentId || null))
        .sort((a, b) => {
          if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
          const oa = Number.isFinite(Number(a.order)) ? Number(a.order) : 999999;
          const ob = Number.isFinite(Number(b.order)) ? Number(b.order) : 999999;
          if (oa !== ob) return oa - ob;
          return String(a.name || '').localeCompare(String(b.name || ''), 'tr');
        });
    }

    function normalizeSiblingOrders(parentId = null, touchTs = false) {
      const sibs = getSortedSiblings(parentId);
      const now = Date.now();
      sibs.forEach((f, idx) => {
        f.order = idx;
        if (touchTs) f.updatedAt = now;
      });
    }

    function getOrderedFoldersForPicker() {
      const ordered = [];
      const walk = (parentId, depth) => {
        getSortedSiblings(parentId).forEach(f => {
          ordered.push({ folder: f, depth });
          walk(f.id, depth + 1);
        });
      };
      walk(null, 0);
      return ordered;
    }

    function refreshActiveCrumb() {
      const crumb = document.getElementById('topbarCrumb');
      if (!crumb) return;
      const note = getActiveNote();
      if (!note) {
        crumb.textContent = 'Kütüphanem / Sohbet Okulu';
      } else {
        crumb.textContent = note.isQuickPool
          ? `Kütüphanem > ⚡ Hızlı Notlar > ${note.title}`
          : `Kütüphanem > ${getFolderBreadcrumb(note.folderId)}`;
      }
    }

    function ensureNotesHaveValidFolders() {
      if (!Array.isArray(db.folders)) db.folders = [];
      if (!db.deletedFolderIds || typeof db.deletedFolderIds !== 'object') db.deletedFolderIds = {};
      if (!db.folders.length) {
        db.folders.push({ id: 'folder_general', parentId: null, name: 'Genel Dersler', pinned: false, collapsed: false, order: 0, updatedAt: Date.now() });
      }
      const folderMap = new Map(db.folders.map(f => [f.id, f]));
      const isPh = (s) => /^Kurtarılan Klasör\s*\d*$/i.test(String(s || '').trim());
      const isDeletedFolder = (fid, ts) => {
        const delTs = Number(db.deletedFolderIds?.[fid] || 0);
        return Boolean(delTs && delTs >= Number(ts || 0));
      };
      // Notlarda gömülü folderTrail varsa yalnızca eksik/gerçek adları tamamla; silinmiş klasörleri diriltme ve mevcut collapsed durumunu ASLA sıfırlama!
      (db.notes || []).forEach(n => {
        if (!n || !Array.isArray(n.folderTrail)) return;
        n.folderTrail.forEach(tf => {
          if (!tf || !tf.id || !tf.name || isDeletedFolder(tf.id, n.updatedAt || 0)) return;
          const existing = folderMap.get(tf.id);
          if (!existing) {
            const restored = {
              id: tf.id,
              parentId: tf.parentId || null,
              name: tf.name,
              pinned: Boolean(tf.pinned),
              collapsed: false,
              order: Number.isFinite(Number(tf.order)) ? Number(tf.order) : db.folders.length,
              updatedAt: Number(n.updatedAt || 0)
            };
            db.folders.push(restored);
            folderMap.set(tf.id, restored);
          } else if (isPh(existing.name) && !isPh(tf.name)) {
            existing.name = tf.name;
            if (tf.parentId && !existing.parentId) existing.parentId = tf.parentId;
            if (Number.isFinite(Number(tf.order))) existing.order = Number(tf.order);
          }
        });
      });
      const folderIds = new Set(db.folders.map(f => f.id));
      // Döngü (cycle) ve üst klasörü silinmiş alt klasörleri ana düzeye çıkar
      db.folders.forEach(f => {
        if (f.parentId && (!folderIds.has(f.parentId) || f.parentId === f.id)) {
          f.parentId = null;
          return;
        }
        const seen = new Set([f.id]);
        let cur = f.parentId ? folderMap.get(f.parentId) : null;
        while (cur) {
          if (seen.has(cur.id)) { f.parentId = null; break; }
          seen.add(cur.id);
          cur = cur.parentId ? folderMap.get(cur.parentId) : null;
        }
      });
      let orphanIdx = 0;
      (db.notes || []).forEach(n => {
        if (!n || n.isQuickPool) return;
        if (!n.folderId || (!folderIds.has(n.folderId) && isDeletedFolder(n.folderId, n.updatedAt || 0))) {
          n.folderId = db.folders[0].id;
        } else if (!folderIds.has(n.folderId)) {
          orphanIdx++;
          const rescued = {
            id: n.folderId,
            parentId: null,
            name: 'Kurtarılan Klasör ' + orphanIdx,
            pinned: false,
            collapsed: false,
            order: db.folders.length,
            updatedAt: Number(n.updatedAt || 0)
          };
          db.folders.push(rescued);
          folderIds.add(n.folderId);
        }
      });
    }

    function getDbFreshnessStamp(candidate) {
      if (!candidate || typeof candidate !== 'object') return -1;
      let maxTs = Math.max(Number(candidate.updatedAt || 0), Number(candidate.foldersUpdatedAt || 0));
      if (Array.isArray(candidate.notes)) {
        for (let i = 0; i < candidate.notes.length; i++) {
          const nt = Number(candidate.notes[i]?.updatedAt || 0);
          if (nt > maxTs) maxTs = nt;
        }
      }
      if (Array.isArray(candidate.folders)) {
        for (let i = 0; i < candidate.folders.length; i++) {
          const ft = Number(candidate.folders[i]?.updatedAt || 0);
          if (ft > maxTs) maxTs = ft;
        }
      }
      return maxTs;
    }

    async function loadDatabase() {
      let lsParsed = null;
      try {
        const raw = localStorage.getItem(DB_KEY);
        if (raw) lsParsed = JSON.parse(raw);
      } catch (e) {}

      const idbParsed = await readMasterFromIndexedDB();
      let parsed = idbParsed || lsParsed;
      if (idbParsed && lsParsed) {
        parsed = getDbFreshnessStamp(idbParsed) >= getDbFreshnessStamp(lsParsed) ? idbParsed : lsParsed;
      }

      if (parsed) {
        db = {
          version: '4.12.1',
          folders: Array.isArray(parsed.folders) ? parsed.folders : [],
          deletedFolderIds: (parsed.deletedFolderIds && typeof parsed.deletedFolderIds === 'object') ? parsed.deletedFolderIds : {},
          deletedNoteIds: (parsed.deletedNoteIds && typeof parsed.deletedNoteIds === 'object') ? parsed.deletedNoteIds : {},
          foldersUpdatedAt: Number(parsed.foldersUpdatedAt || parsed.updatedAt || 0),
          updatedAt: Number(parsed.updatedAt || 0),
          notes: Array.isArray(parsed.notes) ? parsed.notes : [],
          activeNoteId: parsed.activeNoteId || null,
          settings: {
            theme: parsed.settings?.theme || 'kenar',
            font: parsed.settings?.font || 'jakarta',
            fontSizePx: Number(parsed.settings?.fontSizePx || 16),
            dynamicMinutes: Number(parsed.settings?.dynamicMinutes || 0),
            spotlightOn: Boolean(parsed.settings?.spotlightOn),
            sortMode: parsed.settings?.sortMode || 'updated',
            viewportMode: parsed.settings?.viewportMode || 'auto',
            zoomPct: Number(parsed.settings?.zoomPct || 100),
            mathScalePct: Number(parsed.settings?.mathScalePct || 100),
            fitToScreen: parsed.settings?.fitToScreen !== false,
            a4View: Boolean(parsed.settings?.a4View),
            quickTools: Array.isArray(parsed.settings?.quickTools) && parsed.settings.quickTools.length
              ? parsed.settings.quickTools : DEFAULT_QUICK_TOOLS
          }
        };
      }

      if (!db.folders.length) {
        db.folders.push({ id: 'folder_general', parentId: null, name: 'Genel Dersler', pinned: false, collapsed: false, order: 0, updatedAt: Date.now() });
      }
      if (!db.notes.length) {
        const welcomeId = 'note_' + Date.now();
        db.notes.push({
          id: welcomeId,
          folderId: db.folders[0].id,
          isQuickPool: false,
          isWelcomeSeed: true,
          title: 'Sohbet Okulu · Ders Çalışma Stüdyosu',
          pinned: true,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          blocks: [
            {
              id: 'blk_1',
              role: '',
              pin: 'yellow',
              pageBreak: false,
              premisesHidden: false,
              sideNotesHidden: false,
              premises: [
                { id: 'pr_1', align: 'full', customW: '', customH: '', html: 'Sıcaklık artarsa endotermik tepkimede denge ürünler yönüne kayar.', mediaHtml: '' },
                { id: 'pr_2', align: 'full', customW: '', customH: '', html: 'Katalizör yalnızca aktivasyon enerjisini düşürür; $K_c$ değerini değiştirmez.', mediaHtml: '' }
              ],
              html: '<p><strong>Sohbet Okulu</strong> çalışma stüdyosuna hoş geldiniz! Not başlığının altında tarih, kart ve boyut sayacını takip edebilir; <strong>Gezinti &amp; Süzgeç</strong> çubuğundan çoklu pin/vurgu süzebilir, kartları kesip bölebilir (<code>✂️ Kes</code>), kopyalayıp başka nota gönderebilir (<code>📋/📤</code>) ve metin seçerek satır içi pin/öncül/görsel ekleyebilirsiniz.</p>',
              sideNotes: [
                { id: 'sn_1', pos: 'right', offsetTop: 0, customW: '', customH: '', html: 'Sağ alt köşedeki ↘ tutamacını sürükleyerek bu kutuyu hem PC hem tablet/telefonda büyütebilirsiniz.' }
              ]
            }
          ]
        });
        db.activeNoteId = welcomeId;
      }

      window.getAppDb = () => db;
      window.setAppDb = (remoteDb) => {
        if (remoteDb && Array.isArray(remoteDb.notes)) {
          const prevActiveNote = getActiveNote();
          const mergedSettings = { ...db.settings, ...(remoteDb.settings || {}) };
          const validFolders = Array.isArray(remoteDb.folders) && remoteDb.folders.length ? remoteDb.folders : db.folders;
          db = {
            ...db,
            ...remoteDb,
            folders: validFolders,
            deletedFolderIds: remoteDb.deletedFolderIds || db.deletedFolderIds || {},
            deletedNoteIds: remoteDb.deletedNoteIds || db.deletedNoteIds || {},
            foldersUpdatedAt: Number(remoteDb.foldersUpdatedAt || db.foldersUpdatedAt || 0),
            updatedAt: Number(remoteDb.updatedAt || db.updatedAt || Date.now()),
            settings: mergedSettings
          };
          ensureNotesHaveValidFolders();
          if (!db.notes.some(n => n.id === db.activeNoteId)) {
            db.activeNoteId = db.notes[0]?.id || null;
          }
          saveDatabase(false);
          const nextActiveNote = getActiveNote();
          const isEditingBody = Boolean(document.activeElement?.closest('#editorContainer'));
          const activeNoteUnchanged = Boolean(prevActiveNote && nextActiveNote && prevActiveNote.id === nextActiveNote.id && (prevActiveNote.updatedAt || 0) === (nextActiveNote.updatedAt || 0));

          if (activeInlineRename && document.querySelector('.sb-inline-rename-input')) {
            deferredSidebarRender = true;
          } else {
            renderSidebar();
          }

          if (isEditingBody && activeNoteUnchanged) {
            applySettingsToDOM();
            refreshActiveCrumb();
          } else {
            renderEditor();
          }
        }
      };
      window.onCloudSyncStatus = (info) => {
        if (!info?.message) return;
        if (info.code === 'note_too_large') {
          showStudioToast(info.message, '🗜️ Şimdi Sıkıştır', () => compressBloatedNotesAndSync({ force: true, silent: false }), 9000);
        } else {
          showStudioToast(info.message, null, null, 6000);
        }
      };

      ensureNotesHaveValidFolders();
      applySettingsToDOM();
      saveDatabase(false);
      if (resolveAppDbReady) { resolveAppDbReady(db); resolveAppDbReady = null; }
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
        actBtn.onclick = () => {
          hideStudioToast();
          actionFn();
        };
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

    function triggerManualCloudSync() {
      flushLocalPersistNow();
      window.ensureFolderTrailsSynced?.();
      if (typeof window.syncToCloud === 'function') {
        window.syncToCloud(db, { immediate: true });
        showStudioToast('Bulut eşitleme tamamlandı.', null, null, 2800);
      }
      updateGlobalBatteryGauge();
      if (document.getElementById('backupModal')?.classList.contains('open')) {
        refreshCloudSnapshotsUI();
        refreshOwnerCloudTrashUI();
      }
    }

    async function triggerCloudRecovery() {
      if (typeof window.recoverCloudNotes === 'function') {
        await window.recoverCloudNotes();
      } else {
        showLocalNotice('Bulut kurtarma modülü (cloud.js) henüz yüklenmedi. Sayfanın https:// üzerinden açık olduğundan ve Google ile giriş yaptığınızdan emin olun.');
      }
    }

    async function handleCreateManualCloudSnapshot() {
      if (typeof window.createManualCloudSnapshot !== 'function') {
        return showLocalNotice('Bulut yedekleme modülü hazır değil.');
      }
      if (!currentUserState.isLoggedIn) {
        return showLocalNotice('Buluta tarihli yedek alabilmek için önce Google ile giriş yapın.');
      }
      const btn = document.getElementById('btnManualCloudSnapshot');
      const labelEl = document.getElementById('snapshotLabelInput');
      const customLabel = labelEl ? labelEl.value.trim() : '';
      if (btn) { btn.disabled = true; btn.textContent = '⏳ Yedekleniyor...'; }
      try {
        flushLocalPersistNow();
        const res = await window.createManualCloudSnapshot(customLabel);
        if (res) {
          if (labelEl) labelEl.value = '';
          showStudioToast(`Bulut yedeği alındı (${res.noteCount} not, ${formatBytesHuman(res.totalBytes)}).`, null, null, 4500);
          await refreshCloudSnapshotsUI();
        }
      } catch (err) {
        showLocalNotice('Bulut yedeği alınamadı: ' + (err?.message || err));
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '☁️ Buluta Yedekle'; }
      }
    }

    async function refreshCloudSnapshotsUI() {
      const listEl = document.getElementById('cloudSnapshotsList');
      if (!listEl) return;
      if (!currentUserState.isLoggedIn || typeof window.listCloudSnapshots !== 'function') {
        listEl.innerHTML = `<div style="color:var(--text-muted);font-size:12px;">Tarihli bulut yedeklerinizi görmek ve geri yüklemek için Google hesabınızla bağlanın.</div>`;
        return;
      }
      listEl.innerHTML = `<div style="color:var(--text-muted);font-size:12px;">⏳ Bulut yedekleri yükleniyor...</div>`;
      try {
        const items = await window.listCloudSnapshots();
        if (!items.length) {
          listEl.innerHTML = `<div style="color:var(--text-muted);font-size:12px;">Henüz manuel alınmış tarihli bulut yedeğiniz yok. Yukarıdaki <strong>☁️ Buluta Yedekle</strong> butonundan oluşturabilirsiniz.</div>`;
          return;
        }
        listEl.innerHTML = items.map(s => {
          const dt = new Date(s.createdAt || Date.now()).toLocaleString('tr-TR', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
          return `
            <div class="snapshot-row">
              <div class="snapshot-row-meta">
                <div class="snapshot-row-title">${escapeHtml(s.label || 'Bulut Yedeği')}</div>
                <div class="snapshot-row-sub">${dt} · ${s.noteCount || 0} not · ${formatBytesHuman(s.totalBytes || 0)}</div>
              </div>
              <div style="display:flex;gap:5px;flex-shrink:0;">
                <button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--accent-soft);color:var(--accent);" onclick="handleRestoreCloudSnapshot('${s.id}')">↩️ Yükle</button>
                <button class="card-mini-btn" style="border:1px solid var(--border-soft);color:#dc2626;" onclick="handleDeleteCloudSnapshot('${s.id}')" title="Bu yedeği sil">🗑</button>
              </div>
            </div>
          `;
        }).join('');
      } catch (err) {
        listEl.innerHTML = `<div style="color:#dc2626;font-size:12px;">Yedek listesi alınamadı: ${escapeHtml(err?.message || '')}</div>`;
      }
    }

    function handleRestoreCloudSnapshot(snapId) {
      openContextualConfirm('Seçili tarihteki bulut yedeği aktif kütüphanenizin yerine yüklensin mi?', {
        confirmText: '↩️ Yedeği Yükle',
        danger: false,
        onConfirm: async () => {
          try {
            const ok = await window.restoreCloudSnapshot?.(snapId);
            if (ok) {
              closeModal('backupModal');
              showStudioToast('Seçilen tarihli bulut yedeği başarıyla geri yüklendi.', null, null, 5000);
            }
          } catch (err) {
            showLocalNotice('Yedek geri yüklenemedi: ' + (err?.message || err));
          }
        }
      });
    }

    function handleDeleteCloudSnapshot(snapId) {
      openContextualConfirm('Bu tarihli bulut yedeği silinsin mi?', {
        confirmText: '🗑 Yedeği Sil',
        danger: true,
        onConfirm: async () => {
          try {
            await window.deleteCloudSnapshot?.(snapId);
            await refreshCloudSnapshotsUI();
          } catch (err) {
            showLocalNotice('Silinemedi: ' + (err?.message || err));
          }
        }
      });
    }

    async function refreshOwnerCloudTrashUI() {
      const sec = document.getElementById('ownerTrashSection');
      const listEl = document.getElementById('ownerTrashList');
      if (!sec || !listEl) return;
      const isOwner = Boolean(window.isCloudOwnerAccount?.());
      sec.style.display = isOwner ? 'block' : 'none';
      if (!isOwner) return;

      listEl.innerHTML = `<div style="color:var(--text-muted);font-size:12px;">⏳ Çöp kutusu kontrol ediliyor...</div>`;
      try {
        const items = await window.listCloudTrash();
        if (!items.length) {
          listEl.innerHTML = `<div style="color:var(--text-muted);font-size:12px;">Çöp kutusu boş. Sildiğiniz notlar bulut kapasitesi sınıra yaklaşana kadar burada tutulur.</div>`;
          return;
        }
        listEl.innerHTML = items.map(n => {
          const dt = new Date(n.deletedAt || Date.now()).toLocaleString('tr-TR', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
          return `
            <div class="snapshot-row">
              <div class="snapshot-row-meta">
                <div class="snapshot-row-title">📄 ${escapeHtml(n.title || 'Adsız Not')}</div>
                <div class="snapshot-row-sub">Silinme: ${dt} · ${(n.blocks || []).length} kart</div>
              </div>
              <div style="display:flex;gap:5px;flex-shrink:0;">
                <button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--accent-soft);color:var(--accent);" onclick="handleRestoreTrashNote('${n.id}')">♻️ Kurtar</button>
                <button class="card-mini-btn" style="border:1px solid var(--border-soft);color:#dc2626;" onclick="handlePurgeTrashNote('${n.id}')" title="Kalıcı sil">✕</button>
              </div>
            </div>
          `;
        }).join('');
      } catch (err) {
        listEl.innerHTML = `<div style="color:#dc2626;font-size:12px;">Çöp kutusu yüklenemedi: ${escapeHtml(err?.message || '')}</div>`;
      }
    }

    async function handleRestoreTrashNote(noteId) {
      const ok = await window.restoreCloudTrashNote?.(noteId);
      if (ok) {
        showStudioToast('Silinen not çöp kutusundan geri kurtarıldı.', null, null, 4500);
        await refreshOwnerCloudTrashUI();
      }
    }

    function handlePurgeTrashNote(noteId) {
      openContextualConfirm('Bu not çöp kutusundan kalıcı olarak silinsin mi?', {
        confirmText: '✕ Kalıcı Sil',
        danger: true,
        onConfirm: async () => {
          await window.purgeCloudTrashNote?.(noteId);
          await refreshOwnerCloudTrashUI();
        }
      });
    }

    function cloneBlockFast(b) {
      return {
        ...b,
        premises: Array.isArray(b.premises) ? b.premises.map(p => ({ ...p })) : [],
        sideNotes: Array.isArray(b.sideNotes) ? b.sideNotes.map(s => ({ ...s })) : []
      };
    }

    function cloneNoteFast(n) {
      return {
        ...n,
        folderTrail: Array.isArray(n.folderTrail) ? n.folderTrail.map(t => ({ ...t })) : undefined,
        blocks: Array.isArray(n.blocks) ? n.blocks.map(cloneBlockFast) : []
      };
    }

    function estimateNoteBytesFast(note) {
      if (!note) return 0;
      let chars = (note.title ? note.title.length : 0) + 180;
      const blocks = note.blocks || [];
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (!b) continue;
        chars += (b.html ? b.html.length : 0) + (b.role ? b.role.length : 0) + 96;
        const prs = b.premises || [];
        for (let j = 0; j < prs.length; j++) {
          const p = prs[j];
          chars += (p?.html ? p.html.length : 0) + (p?.mediaHtml ? p.mediaHtml.length : 0) + 64;
        }
        const sns = b.sideNotes || [];
        for (let k = 0; k < sns.length; k++) {
          const s = sns[k];
          chars += (s?.html ? s.html.length : (s?.text ? s.text.length : 0)) + 64;
        }
      }
      return chars;
    }

    function estimateDbBytesFast(database) {
      if (!database) return 0;
      let total = ((database.folders || []).length * 140) + 512;
      const notes = database.notes || [];
      for (let i = 0; i < notes.length; i++) {
        total += estimateNoteBytesFast(notes[i]);
      }
      return total;
    }

    function pushUndo(scope = 'active') {
      typingUndoArmedKey = '';
      const active = getActiveNote();
      let snap;
      if (scope === 'active' && active) {
        snap = { type: 'note', noteId: active.id, data: cloneNoteFast(active) };
      } else {
        snap = {
          type: 'all',
          data: (db.notes || []).map(cloneNoteFast),
          folders: (db.folders || []).map(f => ({ ...f })),
          deletedFolderIds: { ...(db.deletedFolderIds || {}) },
          deletedNoteIds: { ...(db.deletedNoteIds || {}) }
        };
      }
      undoStack.push(snap);
      if (undoStack.length > 30) undoStack.shift();
      const undoBtns = document.querySelectorAll('[onclick="undoLastAction()"]');
      undoBtns.forEach(btn => { if (btn.textContent.includes('Geri Al')) btn.textContent = `↩ Geri Al (${undoStack.length})`; });
    }

    function undoLastAction() {
      if (!undoStack.length) return showLocalNotice('Geri alınacak işlem yok.');
      const rawEntry = undoStack.pop();
      const entry = typeof rawEntry === 'string' ? JSON.parse(rawEntry) : rawEntry;
      typingUndoArmedKey = '';
      if (entry && entry.type === 'note' && entry.noteId && entry.data) {
        const restored = cloneNoteFast(entry.data);
        restored.updatedAt = Date.now();
        const idx = db.notes.findIndex(n => n.id === entry.noteId);
        if (idx >= 0) db.notes[idx] = restored;
        else db.notes.unshift(restored);
        if (db.deletedNoteIds) delete db.deletedNoteIds[restored.id];
      } else if (entry && entry.type === 'all' && Array.isArray(entry.data)) {
        db.notes = entry.data.map(cloneNoteFast);
        if (Array.isArray(entry.folders) && entry.folders.length) {
          db.folders = entry.folders.map(f => ({ ...f }));
          db.deletedFolderIds = { ...(entry.deletedFolderIds || {}) };
          foldersDirty = true;
        }
        db.deletedNoteIds = { ...(entry.deletedNoteIds || {}) };
      } else if (Array.isArray(entry)) {
        db.notes = entry.map(cloneNoteFast);
      }
      selectedBlockIds.clear();
      if (!db.notes.some(n => n.id === db.activeNoteId)) {
        db.activeNoteId = db.notes[0]?.id || null;
      }
      hideStudioToast();
      saveDatabase(true);
      renderAll();
      showLocalNotice('↩ Son işlem geri alındı.');
    }

    let localPersistTimer = null;
    let persistPending = false;
    let lastDbByteEstimate = 0;

    function flushLocalPersistNow() {
      if (localPersistTimer) {
        clearTimeout(localPersistTimer);
        localPersistTimer = null;
      }
      if (!persistPending) return;
      persistPending = false;
      if (foldersDirty) {
        attachFolderTrailsToNotes();
        foldersDirty = false;
      }
      lastDbByteEstimate = estimateDbBytesFast(db);

      // Ana iş parçacığını (main thread) ASLA JSON.stringify(db) ile kilitleme; IndexedDB yapısal klonlamayı arka planda yapar
      writeMasterToIndexedDB(db, () => {
        if (lastDbByteEstimate < 420000) {
          const idleFn = window.requestIdleCallback || ((cb) => setTimeout(cb, 60));
          idleFn(() => {
            try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (_) {}
          });
        } else {
          try { localStorage.removeItem(DB_KEY); } catch (_) {}
        }
      });
      updateGlobalBatteryGauge(lastDbByteEstimate);
    }

    window.addEventListener('pagehide', flushLocalPersistNow);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushLocalPersistNow();
    });

    function saveDatabase(triggerCloud = true, immediatePersist = false) {
      db.version = '4.12.1';
      if (triggerCloud) {
        db.updatedAt = Date.now();
        if (foldersDirty) {
          db.foldersUpdatedAt = db.updatedAt;
          attachFolderTrailsToNotes();
          foldersDirty = false;
        }
      }
      persistPending = true;

      if (immediatePersist) {
        flushLocalPersistNow();
      } else {
        if (localPersistTimer) clearTimeout(localPersistTimer);
        localPersistTimer = setTimeout(flushLocalPersistNow, 280);
      }

      if (triggerCloud && typeof window.syncToCloud === 'function') {
        window.syncToCloud(db);
      }
    }

    /* KAPASİTE PİL GÖSTERGESİ (IndexedDB 50 MB Yerel / 1 GB Bulut) */
    function formatBytesHuman(bytes) {
      if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
      if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
      return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    }

    function updateGlobalBatteryGauge(precomputedBytes = null) {
      const pill = document.getElementById('globalBatteryPill');
      const fill = document.getElementById('globalBatteryFill');
      const pctEl = document.getElementById('globalBatteryPct');
      const detailEl = document.getElementById('globalBatteryDetail');
      if (!pill || !fill || !pctEl) return;

      const usedBytes = typeof precomputedBytes === 'number' && precomputedBytes > 0
        ? precomputedBytes
        : (lastDbByteEstimate > 0 ? lastDbByteEstimate : estimateDbBytesFast(db));
      lastDbByteEstimate = usedBytes;
      const maxBytes = currentUserState.isLoggedIn ? (1024 * 1024 * 1024) : (50 * 1024 * 1024);
      const maxLabel = currentUserState.isLoggedIn ? '1 GB' : '50 MB';
      const rawPct = (usedBytes / maxBytes) * 100;
      const displayPct = rawPct < 1 ? Number(rawPct.toFixed(1)) : Math.min(100, Math.round(rawPct));
      const barWidth = Math.min(100, Math.max(4, Math.round(rawPct)));

      fill.style.width = barWidth + '%';
      pctEl.textContent = '%' + displayPct;
      if (detailEl) detailEl.textContent = `${formatBytesHuman(usedBytes)} / ${maxLabel}`;

      pill.classList.remove('warn', 'danger');
      if (rawPct >= 88) pill.classList.add('danger');
      else if (rawPct >= 72) pill.classList.add('warn');
      pill.title = currentUserState.isLoggedIn
        ? `Not Bazlı Bulut Depolama: ${formatBytesHuman(usedBytes)} / 1 GB (Her not ayrı belge, tekil not sınırı 1 MB)`
        : `Yerel IndexedDB Depolama: ${formatBytesHuman(usedBytes)} / 50 MB`;

      const dText = document.getElementById('drawerBatteryText');
      const dFill = document.getElementById('drawerBatteryFill');
      if (dText) dText.textContent = `%${displayPct} · ${formatBytesHuman(usedBytes)} / ${maxLabel}`;
      if (dFill) {
        dFill.style.width = barWidth + '%';
        dFill.style.background = rawPct >= 88 ? '#ef4444' : rawPct >= 72 ? '#f59e0b' : '#16a34a';
      }
    }

    /* ==========================================================================
       GERÇEK YAZI BOYUTU, ODAK MODU, 8 TEMA & 8 YAZI TİPİ
       ========================================================================== */
    function applySettingsToDOM() {
      const basePx = Math.min(24, Math.max(13, Number(db.settings.fontSizePx || 16)));
      const zoomPct = Math.min(130, Math.max(80, Number(db.settings.zoomPct || 100)));
      const mathScalePct = Math.min(180, Math.max(80, Number(db.settings.mathScalePct || 100)));
      db.settings.fontSizePx = basePx;
      db.settings.zoomPct = zoomPct;
      db.settings.mathScalePct = mathScalePct;
      const effectivePx = Math.round(basePx * (zoomPct / 100) * 10) / 10;

      document.documentElement.setAttribute('data-theme', db.settings.theme);
      document.documentElement.setAttribute('data-font', db.settings.font);
      document.documentElement.style.setProperty('--reader-font-px', effectivePx + 'px');
      document.documentElement.style.setProperty('--math-scale', String(mathScalePct / 100));

      const editorEl = document.getElementById('editorContainer');
      const spotOn = Boolean(db.settings.spotlightOn);
      if (editorEl) editorEl.classList.toggle('spotlight-on', spotOn);
      const spotBtn = document.getElementById('stickySpotlightBtn');
      if (spotBtn) {
        spotBtn.classList.toggle('active', spotOn);
        spotBtn.textContent = spotOn ? '⛶ Odak: Açık' : '⛶ Odak';
      }

      const fitOn = db.settings.fitToScreen !== false;
      const fitTag = document.getElementById('fitScreenStateTag');
      const fitRow = document.getElementById('btnFitScreenRow');
      if (fitTag) fitTag.textContent = fitOn ? 'Açık ✓' : 'Kapalı';
      if (fitRow) fitRow.classList.toggle('active-tool', fitOn);

      const a4On = Boolean(db.settings.a4View);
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

      document.getElementById('themeSelect').value = db.settings.theme;
      document.getElementById('fontSelect').value = db.settings.font;
      document.getElementById('fontSizeValueLabel').textContent = basePx + ' px';
      const zoomLbl = document.getElementById('zoomPctValueLabel');
      if (zoomLbl) zoomLbl.textContent = '%' + zoomPct;
      const mathLbl = document.getElementById('mathScaleValueLabel');
      if (mathLbl) mathLbl.textContent = 'fx %' + mathScalePct;
      document.getElementById('dynamicThemeSelect').value = String(db.settings.dynamicMinutes || 0);
      const sortSel = document.getElementById('sortSelect');
      if (sortSel && db.settings.sortMode) sortSel.value = db.settings.sortMode;
      setupDynamicThemeTimer();
    }

    function setSortMode(mode) {
      db.settings.sortMode = mode || 'updated';
      saveDatabase(true);
      renderSidebar();
    }

    function stepMathScale(delta) {
      db.settings.mathScalePct = Math.min(180, Math.max(80, Number(db.settings.mathScalePct || 100) + delta));
      applySettingsToDOM();
      saveDatabase();
      renderEditor();
    }

    function stepZoomPct(delta) {
      db.settings.zoomPct = Math.min(130, Math.max(80, Number(db.settings.zoomPct || 100) + delta));
      applySettingsToDOM();
      saveDatabase();
      renderEditor();
    }

    function toggleFitToScreen() {
      db.settings.fitToScreen = !(db.settings.fitToScreen !== false);
      applySettingsToDOM();
      saveDatabase();
      renderEditor();
    }

    function toggleA4ViewMode() {
      db.settings.a4View = !Boolean(db.settings.a4View);
      applySettingsToDOM();
      saveDatabase();
      renderEditor();
    }

    function renderA4PageGuides(forceShow = false) {
      const container = document.getElementById('editorContainer');
      if (!container) return;
      container.querySelectorAll('.a4-page-guide').forEach(el => el.remove());
      const showGuides = Boolean(forceShow || db.settings.a4View);
      if (!showGuides) return;

      const PAGE_STEP_PX = 980;
      const createGuideEl = (label) => {
        const g = document.createElement('div');
        g.className = 'a4-page-guide';
        g.setAttribute('contenteditable', 'false');
        g.textContent = label;
        return g;
      };
      const relTop = (el) => el.getBoundingClientRect().top - container.getBoundingClientRect().top;

      let pageNum = 1;
      let nextCutTop = PAGE_STEP_PX;
      const rows = [...container.querySelectorAll(':scope > .block-row:not(.filtered-out)')];

      for (const row of rows) {
        if (row.classList.contains('page-break-before')) {
          pageNum++;
          row.parentNode.insertBefore(createGuideEl(`✂ Manuel Kesme · Sayfa ${pageNum} Başı`), row);
          nextCutTop = relTop(row) + PAGE_STEP_PX;
        }
        const rowTop = relTop(row);
        if (rowTop >= nextCutTop) {
          pageNum++;
          row.parentNode.insertBefore(createGuideEl(`📄 A4 Sayfa ${pageNum} Sınırı (~${pageNum - 1}. sayfa sonu)`), row);
          nextCutTop = relTop(row) + PAGE_STEP_PX;
        }

        // Uzun tek kartların içinde başlık/paragraf sınırlarından canlı A4 kılavuzu göster
        const cardContent = row.querySelector('.card-content');
        if (cardContent && relTop(row) + row.offsetHeight > nextCutTop) {
          const children = [...cardContent.children];
          for (const ch of children) {
            if (ch.classList.contains('a4-page-guide')) continue;
            const chTop = relTop(ch);
            if (chTop >= nextCutTop) {
              pageNum++;
              ch.parentNode.insertBefore(createGuideEl(`📄 A4 Sayfa ${pageNum} Sınırı`), ch);
              nextCutTop = relTop(ch) + PAGE_STEP_PX;
            } else if ((ch.tagName === 'UL' || ch.tagName === 'OL') && chTop + ch.offsetHeight > nextCutTop) {
              for (const li of [...ch.children]) {
                if (li.tagName !== 'LI') continue;
                const liTop = relTop(li);
                if (liTop >= nextCutTop) {
                  pageNum++;
                  li.parentNode.insertBefore(createGuideEl(`📄 A4 Sayfa ${pageNum} Sınırı`), li);
                  nextCutTop = relTop(li) + PAGE_STEP_PX;
                }
              }
            }
          }
        }
      }
    }

    function toggleMobileReadLock() {
      mobileReadOnly = !mobileReadOnly;
      applySettingsToDOM();
      renderEditor();
    }

    function toggleSpotlight() {
      db.settings.spotlightOn = !db.settings.spotlightOn;
      applySettingsToDOM();
      saveDatabase();
      if (db.settings.spotlightOn) {
        const note = getActiveNote();
        const hasAnyMark = note?.blocks.some(b => Boolean(b.pin) || /<mark\b|data-inline-pin=/i.test(b.html || ''));
        if (!hasAnyMark) {
          showLocalNotice('Odak modu açıldı! Kartlara pin, satır içi işaret veya vurgu eklediğinizde yalnız o bölümler parlak kalır.', { durationMs: 3600 });
        }
      }
    }

    function stepFontSize(delta) {
      db.settings.fontSizePx = Math.min(24, Math.max(13, Number(db.settings.fontSizePx || 16) + delta));
      applySettingsToDOM();
      saveDatabase();
    }

    function setTheme(theme) {
      db.settings.theme = theme;
      document.documentElement.setAttribute('data-theme', theme);
      document.getElementById('themeSelect').value = theme;
      saveDatabase();
    }

    function cycleThemeNow() {
      const allThemes = ['kenar', 'warm', 'sage', 'nordic', 'sand', 'lavender', 'sepia', 'midnight'];
      setTheme(allThemes[(allThemes.indexOf(db.settings.theme) + 1) % allThemes.length]);
    }

    function setFont(font) {
      db.settings.font = font;
      document.documentElement.setAttribute('data-font', font);
      saveDatabase();
    }

    function setDynamicThemeInterval(mins) {
      db.settings.dynamicMinutes = Number(mins);
      if (db.settings.dynamicMinutes > 0) cycleThemeNow();
      setupDynamicThemeTimer();
      saveDatabase();
    }

    let lastDynamicTimerMins = -1;
    function setupDynamicThemeTimer() {
      const mins = Number(db.settings.dynamicMinutes || 0);
      if (mins === lastDynamicTimerMins && (mins === 0 || dynamicTimer)) return;
      lastDynamicTimerMins = mins;
      if (dynamicTimer) { clearInterval(dynamicTimer); dynamicTimer = null; }
      if (!mins) return;
      const dayThemes = ['kenar', 'warm', 'sage', 'nordic', 'sand', 'lavender', 'sepia'];
      dynamicTimer = setInterval(() => {
        setTheme(dayThemes[(dayThemes.indexOf(db.settings.theme) + 1) % dayThemes.length]);
      }, mins * 60 * 1000);
    }

    /* Çalışma Oturumu Kronometresi */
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
          if (disp) disp.textContent = `${m}:${s}`;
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

    /* ==========================================================================
       GENEL & KART BAZLI ÖNCÜL / YAN NOT GİZLE-GÖSTER
       ========================================================================== */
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
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      if (!blk) return;
      blk.sideNotesHidden = !blk.sideNotesHidden;
      saveDatabase(); renderEditor();
    }


    /* Sanal Klavye & Odak Durumu Algılama (Mobilde Alt Bar Çakışmasını Önler) */
    document.addEventListener('focusin', (e) => {
      if (window.innerWidth <= 840 && (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))) {
        document.body.classList.add('kb-open');
      }
    });
    document.addEventListener('focusout', () => {
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || (!active.isContentEditable && !['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName))) {
          document.body.classList.remove('kb-open');
        }
      }, 120);
    });

    /* Klavye Kısayolları: Ctrl+K Arama & Ctrl+Z Geri Al */
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearchModal();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.isContentEditable && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
        e.preventDefault();
        undoLastAction();
      }
    });

    function openSearchModal() { document.getElementById('searchModal').classList.add('open'); const inp = document.getElementById('globalSearchInput'); inp.value = ''; inp.focus(); runGlobalSearch(''); }

    function jumpToNoteAndQuery(noteId, query) {
      selectNote(noteId);
      closeModal('searchModal');
      if (query && query.trim()) {
        inNoteSearchOpen = true;
        inNoteSearchQuery = query.trim();
        renderEditor();
      }
    }

    function runGlobalSearch(q) {
      const resBox = document.getElementById('globalSearchResults');
      const rawQ = q.trim();
      const query = rawQ.toLowerCase();
      if (!query) { resBox.innerHTML = `<div style="color:var(--text-muted);font-size:12.5px;">Aramak istediğiniz kelimeyi yazın...</div>`; return; }
      const results = [];
      db.notes.forEach(n => {
        const fullHay = [
          n.title,
          ...n.blocks.map(b => stripHtml(b.html)),
          ...n.blocks.flatMap(b => (b.premises || []).map(p => stripHtml(p.html))),
          ...n.blocks.flatMap(b => (b.sideNotes || []).map(s => stripHtml(s.html || s.text || '')))
        ].join(' · ');
        const idx = fullHay.toLowerCase().indexOf(query);
        if (idx !== -1) {
          const start = Math.max(0, idx - 36);
          const end = Math.min(fullHay.length, idx + rawQ.length + 54);
          const snippet = (start > 0 ? '...' : '') + fullHay.slice(start, end) + (end < fullHay.length ? '...' : '');
          results.push({ note: n, snippet });
        }
      });
      resBox.innerHTML = results.length ? results.map(({ note: n, snippet }) => `
        <div style="padding:10px 12px;border-radius:10px;border:1px solid var(--border-soft);background:var(--bg-paper);margin-bottom:7px;cursor:pointer;" onclick="jumpToNoteAndQuery('${n.id}', '${escapeAttr(rawQ)}')">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <strong>${escapeHtml(n.title)}</strong>
            <small style="color:var(--text-muted);">${escapeHtml(getFolderBreadcrumb(n.folderId))}</small>
          </div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px;line-height:1.4;">${escapeHtml(snippet)}</div>
        </div>
      `).join('') : `<div style="color:var(--text-muted);">Eşleşen sonuç bulunamadı.</div>`;
    }

    /* Mobil & Tablet Çekmece Kontrolü */
    function updateDrawerBackdrop() {
      const bd = document.getElementById('drawerBackdrop');
      if (!bd) return;
      const isMobile = isMobileUI();
      const isTablet = window.innerWidth <= 1080;
      const sbOpen = !document.getElementById('appShell').classList.contains('sidebar-collapsed');
      const rdOpen = !document.getElementById('workspaceWrap').classList.contains('right-collapsed');
      bd.classList.toggle('visible', (isMobile && sbOpen) || ((isMobile || isTablet) && rdOpen));
    }

    function closeMobileDrawers() {
      if (isMobileUI()) document.getElementById('appShell').classList.add('sidebar-collapsed');
      if (isMobileUI() || window.innerWidth <= 1080) document.getElementById('workspaceWrap').classList.add('right-collapsed');
      updateDrawerBackdrop();
    }

    function toggleSidebar() {
      document.getElementById('appShell').classList.toggle('sidebar-collapsed');
      if (isMobileUI() && !document.getElementById('appShell').classList.contains('sidebar-collapsed')) {
        document.getElementById('workspaceWrap').classList.add('right-collapsed');
      }
      updateDrawerBackdrop();
    }

    function toggleRightDrawer() {
      document.getElementById('workspaceWrap').classList.toggle('right-collapsed');
      if (isMobileUI() && !document.getElementById('workspaceWrap').classList.contains('right-collapsed')) {
        document.getElementById('appShell').classList.add('sidebar-collapsed');
      }
      renderRightDrawer();
      updateDrawerBackdrop();
    }

    function openBackupModal() {
      document.getElementById('backupModal').classList.add('open');
      refreshCloudSnapshotsUI();
      refreshOwnerCloudTrashUI();
    }
    function closeModal(id) { document.getElementById(id).classList.remove('open'); }

    function escapeHtml(str) { return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
    function escapeAttr(str) { return escapeHtml(str); }
    function stripHtml(html) {
      if (!html) return '';
      return String(html)
        .replace(/<img\b[^>]*>/gi, ' ')
        .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();
    }

    function renderAll() { renderSidebar(); renderEditor(); }

