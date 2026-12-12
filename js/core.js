    /* ==========================================================================
       SOHBET OKULU v4.15.8 — HİBRİT DEPOLAMA (LOCALSTORAGE + INDEXEDDB) & MODEL
       ========================================================================== */
    const MOBILE_MAX_W = 720, TABLET_MAX_W = 1180;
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
      version: '4.15.8',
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
        readModeTouch: true,
        readModeDesktop: false,
        readingWidth: 'normal',
        studyLog: [],
        timerConfig: { mode: 'pomodoro', customFocusMins: 25, customBreakMins: 5, autoSwitch: true },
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
    let librarySectionCollapsed = window.innerWidth <= MOBILE_MAX_W;
    let footerSectionCollapsed = window.innerWidth <= MOBILE_MAX_W;
    let editingBlockId = null;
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
      if (msg && typeof msg === 'object') {
        const opts = msg;
        msg = opts.message || opts.title || 'İşlemi onaylıyor musunuz?';
        confirmText = opts.confirmText || opts.confirmLabel || confirmText;
        if (typeof opts.danger === 'boolean') danger = opts.danger;
        if (opts.anchorEl) anchorEl = opts.anchorEl;
        if (typeof opts.onConfirm === 'function') onConfirm = opts.onConfirm;
      }
      const pop = document.getElementById('contextualPopover');
      if (!pop) return;
      if (ctxPopoverTimer) { clearTimeout(ctxPopoverTimer); ctxPopoverTimer = null; }
      pop.className = 'contextual-popover';
      pop.innerHTML = `
        <div style="font-weight:600;">${escapeHtml(String(msg ?? ''))}</div>
        <div class="ctx-pop-actions">
          <button type="button" class="card-mini-btn" style="border:1px solid var(--border-soft);padding:5px 10px;" id="ctxCancelBtn">Vazgeç</button>
          <button type="button" class="card-mini-btn" style="padding:5px 11px;font-weight:700;background:${danger ? '#dc2626' : 'var(--accent)'};color:#fff;" id="ctxConfirmBtn">${escapeHtml(String(confirmText || 'Evet, Onayla'))}</button>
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
      return window.innerWidth <= MOBILE_MAX_W;
    }

    function isTouchDeviceClass() {
      return isMobileUI() || (db.settings?.viewportMode !== 'desktop' && (window.innerWidth <= TABLET_MAX_W || window.matchMedia('(pointer: coarse)').matches));
    }

    let studioInkMode = false;

    function isReadMode() {
      if (studioInkMode) return true;
      return isTouchDeviceClass() ? db.settings?.readModeTouch !== false : db.settings?.readModeDesktop === true;
    }

    function getStudioMode() {
      if (studioInkMode) return 'ink';
      return isReadMode() ? 'read' : 'text';
    }

    function isCardEditable(blockId) {
      return !isReadMode() || (Boolean(blockId) && editingBlockId === blockId);
    }

    function isSidebarOverlay() {
      return document.body.classList.contains('sidebar-overlay');
    }

    function applyViewportModeClass() {
      const mob = isMobileUI();
      const mode = db.settings?.viewportMode || 'auto';
      const w = window.innerWidth;
      const isTablet = !mob && mode !== 'desktop' && w > MOBILE_MAX_W && w <= TABLET_MAX_W;
      const isCoarse = window.matchMedia('(pointer: coarse)').matches;
      const wasOverlay = document.body.classList.contains('sidebar-overlay');
      const isKbOpen = document.body.classList.contains('kb-open');
      const nextOverlay = mob || (isTablet && (isKbOpen ? wasOverlay : window.innerHeight > w));
      document.body.classList.toggle('is-mobile-ui', mob);
      document.body.classList.toggle('is-tablet-ui', isTablet);
      document.body.classList.toggle('touch-ui', isCoarse);
      document.body.classList.toggle('sidebar-overlay', nextOverlay);
      if (!wasOverlay && nextOverlay) {
        document.getElementById('appShell')?.classList.add('sidebar-collapsed');
      }
      const sel = document.getElementById('viewportModeSelect');
      if (sel) sel.value = mode;
    }

    function setViewportMode(mode) {
      db.settings.viewportMode = mode;
      applyViewportModeClass();
      if (isMobileUI()) {
        librarySectionCollapsed = true;
        footerSectionCollapsed = true;
        document.getElementById('workspaceWrap')?.classList.add('right-collapsed');
      } else {
        librarySectionCollapsed = false;
        footerSectionCollapsed = false;
        if (!isSidebarOverlay()) {
          document.getElementById('appShell')?.classList.remove('sidebar-collapsed');
        }
      }
      updateDrawerBackdrop();
      saveDatabase();
      renderAll();
    }

    let resizeUiTimer = null;
    window.addEventListener('resize', () => {
      if (resizeUiTimer) clearTimeout(resizeUiTimer);
      resizeUiTimer = setTimeout(() => {
        const prevRead = isReadMode();
        applyViewportModeClass();
        updateDrawerBackdrop();
        if (isReadMode() !== prevRead) {
          applySettingsToDOM();
          applyReadModeToDom();
        }
      }, 90);
    }, { passive: true });

    /* Açık ••• menülerini dışarı tıklayınca kapat */
    document.addEventListener('click', (e) => {
      if (openDropdownCardId && !e.target.closest('.card-actions')) {
        openDropdownCardId = null;
        document.querySelectorAll('.card-dropdown-menu.open').forEach(m => m.classList.remove('open'));
      }
      if (openSidebarMenuId && !e.target.closest('.sb-item-menu-wrap')) {
        if (typeof closeAllSidebarMenus === 'function') {
          closeAllSidebarMenus();
        } else {
          openSidebarMenuId = null;
          document.querySelectorAll('.sb-dropdown-menu.open').forEach(m => m.classList.remove('open', 'open-up'));
        }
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
      if (typeof updatePowerSyncBadgeUI === 'function') updatePowerSyncBadgeUI();
    }
    window.addEventListener('online', updateNetworkBadge);
    window.addEventListener('offline', updateNetworkBadge);

    /* IndexedDB Hibrit Yedekleme Motoru (v2: state + içerik-adresli assets deposu) */
    const IDB_VERSION = 2;
    let cachedIdbPromise = null;
    function getMasterIdb() {
      if (cachedIdbPromise) return cachedIdbPromise;
      cachedIdbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(IDB_NAME, IDB_VERSION);
          req.onupgradeneeded = () => {
            const idb = req.result;
            if (!idb.objectStoreNames.contains('state')) idb.createObjectStore('state');
            if (!idb.objectStoreNames.contains('assets')) idb.createObjectStore('assets', { keyPath: 'hash' });
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => { cachedIdbPromise = null; resolve(null); };
        } catch (e) { cachedIdbPromise = null; resolve(null); }
      });
      return cachedIdbPromise;
    }

    function idbGetStateKey(key) {
      return getMasterIdb().then((idb) => new Promise((resolve) => {
        if (!idb) return resolve(null);
        try {
          const tx = idb.transaction('state', 'readonly');
          const getReq = tx.objectStore('state').get(key);
          getReq.onsuccess = () => resolve(getReq.result !== undefined ? getReq.result : null);
          getReq.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      }));
    }

    function idbSetStateKey(key, value) {
      return getMasterIdb().then((idb) => new Promise((resolve) => {
        if (!idb) return resolve(false);
        try {
          const tx = idb.transaction('state', 'readwrite');
          tx.objectStore('state').put(value, key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (e) { resolve(false); }
      }));
    }
    window.idbGetStateKey = idbGetStateKey;
    window.idbSetStateKey = idbSetStateKey;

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
      return idbGetStateKey('master_db');
    }

    /* ==========================================================================
       İÇERİK-ADRESLİ GÖRSEL DEPOSU (SHA-256 + IndexedDB assets + Otomatik Hydrate)
       ========================================================================== */
    const _memAssetStore = new Map();
    const _assetObjectUrlCache = new Map();
    const _assetCloudFetchInFlight = new Map();

    function _fallbackAssetHashHex(bytes) {
      let h1 = 0x811c9dc5;
      let h2 = 0xdeadbeef;
      for (let i = 0; i < bytes.length; i++) {
        h1 ^= bytes[i];
        h1 = Math.imul(h1, 0x01000193);
        h2 ^= bytes[i] + i;
        h2 = Math.imul(h2, 0x85ebca6b);
      }
      const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
      const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
      return `fnv_${p1}${p2}_${bytes.length.toString(16)}`;
    }

    async function sha256Hex(arrayBuffer) {
      if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
        try {
          const digest = await crypto.subtle.digest('SHA-256', arrayBuffer);
          const view = new Uint8Array(digest);
          let hex = '';
          for (let i = 0; i < view.length; i++) {
            hex += view[i].toString(16).padStart(2, '0');
          }
          return hex;
        } catch (_) {}
      }
      return _fallbackAssetHashHex(new Uint8Array(arrayBuffer));
    }

    function dataUrlToBlob(dataUrl) {
      const match = /^data:([^;,]+)?(?:;base64)?,(.*)$/i.exec(dataUrl || '');
      if (!match) return null;
      const mime = match[1] || 'application/octet-stream';
      const isBase64 = /;base64,/i.test(dataUrl);
      let bytes;
      try {
        if (isBase64) {
          const bin = atob(match[2]);
          bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        } else {
          const decoded = decodeURIComponent(match[2]);
          bytes = new TextEncoder().encode(decoded);
        }
      } catch (_) {
        return null;
      }
      return new Blob([bytes], { type: mime });
    }

    function blobToDataUrl(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('Blob okunamadı'));
        reader.readAsDataURL(blob);
      });
    }

    async function putAssetRecordWithHash(hash, blob, meta = {}) {
      if (!hash || !blob) return null;
      const record = {
        hash,
        blob,
        mime: blob.type || meta.mime || 'image/jpeg',
        width: Number(meta.width || 0),
        height: Number(meta.height || 0),
        bytes: Number(blob.size || meta.bytes || 0),
        createdAt: Number(meta.createdAt || Date.now())
      };
      _memAssetStore.set(hash, record);
      const idb = await getMasterIdb();
      if (idb && idb.objectStoreNames.contains('assets')) {
        await new Promise((resolve) => {
          try {
            const tx = idb.transaction('assets', 'readwrite');
            const os = tx.objectStore('assets');
            const getReq = os.get(hash);
            getReq.onsuccess = () => {
              if (!getReq.result) os.put(record);
            };
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
          } catch (_) { resolve(false); }
        });
      }
      if (!_assetObjectUrlCache.has(hash)) {
        _assetObjectUrlCache.set(hash, URL.createObjectURL(blob));
      }
      return hash;
    }

    async function storeAssetBlob(blob, meta = {}) {
      if (!blob) return null;
      const buf = await blob.arrayBuffer();
      const hash = await sha256Hex(buf);
      return putAssetRecordWithHash(hash, blob, meta);
    }

    async function storeAssetDataUrl(dataUrl, meta = {}) {
      if (!dataUrl || typeof dataUrl !== 'string' || !/^data:image\//i.test(dataUrl) || /^data:image\/svg\+xml/i.test(dataUrl)) {
        return null;
      }
      const blob = dataUrlToBlob(dataUrl);
      if (!blob) return null;
      return storeAssetBlob(blob, { ...meta, mime: blob.type });
    }

    async function getAssetRecord(hash) {
      if (!hash) return null;
      if (_memAssetStore.has(hash)) return _memAssetStore.get(hash);
      const idb = await getMasterIdb();
      if (!idb || !idb.objectStoreNames.contains('assets')) return null;
      return new Promise((resolve) => {
        try {
          const tx = idb.transaction('assets', 'readonly');
          const req = tx.objectStore('assets').get(hash);
          req.onsuccess = () => {
            const row = req.result || null;
            if (row && row.blob) _memAssetStore.set(hash, row);
            resolve(row);
          };
          req.onerror = () => resolve(null);
        } catch (_) { resolve(null); }
      });
    }

    async function getAssetObjectUrl(hash, { fetchCloud = false } = {}) {
      if (!hash) return '';
      if (_assetObjectUrlCache.has(hash)) return _assetObjectUrlCache.get(hash);
      let row = await getAssetRecord(hash);
      if ((!row || !row.blob) && fetchCloud && typeof window.downloadCloudAssetIfMissing === 'function') {
        if (!_assetCloudFetchInFlight.has(hash)) {
          _assetCloudFetchInFlight.set(hash, window.downloadCloudAssetIfMissing(hash).catch(() => false).finally(() => {
            _assetCloudFetchInFlight.delete(hash);
          }));
        }
        await _assetCloudFetchInFlight.get(hash);
        if (_assetObjectUrlCache.has(hash)) return _assetObjectUrlCache.get(hash);
        row = await getAssetRecord(hash);
      }
      if (!row || !row.blob) return '';
      const url = URL.createObjectURL(row.blob);
      _assetObjectUrlCache.set(hash, url);
      return url;
    }

    async function getAssetDataUrl(hash, { fetchCloud = true } = {}) {
      if (!hash) return '';
      let row = await getAssetRecord(hash);
      if ((!row || !row.blob) && fetchCloud && typeof window.downloadCloudAssetIfMissing === 'function') {
        await window.downloadCloudAssetIfMissing(hash).catch(() => false);
        row = await getAssetRecord(hash);
      }
      if (!row || !row.blob) return '';
      return blobToDataUrl(row.blob);
    }

    const INK_ASSET_MIME = 'application/vnd.sohbetokulu.ink+json';

    async function storeJsonAsset(jsonOrObj) {
      const str = typeof jsonOrObj === 'string' ? jsonOrObj : JSON.stringify(jsonOrObj || {});
      const blob = new Blob([str], { type: INK_ASSET_MIME });
      return storeAssetBlob(blob);
    }

    async function getJsonAsset(hash, { fetchCloud = true } = {}) {
      if (!hash) return null;
      let row = await getAssetRecord(hash);
      if ((!row || !row.blob) && fetchCloud && typeof window.downloadCloudAssetIfMissing === 'function') {
        await window.downloadCloudAssetIfMissing(hash).catch(() => false);
        row = await getAssetRecord(hash);
      }
      if (!row || !row.blob) return null;
      try {
        const text = await row.blob.text();
        return JSON.parse(text);
      } catch (_) {
        return null;
      }
    }

    function extractAssetHashesFromHtml(html) {
      const out = new Set();
      if (!html || typeof html !== 'string' || html.indexOf('data-asset') === -1) return out;
      const re = /data-asset\s*=\s*["']([a-zA-Z0-9_-]{8,128})["']/gi;
      let m;
      while ((m = re.exec(html)) !== null) {
        if (m[1]) out.add(m[1]);
      }
      return out;
    }

    function extractAssetHashesFromNote(note) {
      const out = new Set();
      if (!note || !Array.isArray(note.blocks)) return out;
      for (const blk of note.blocks) {
        if (!blk) continue;
        for (const h of extractAssetHashesFromHtml(blk.html)) out.add(h);
        if (Array.isArray(blk.premises)) {
          for (const pr of blk.premises) {
            if (!pr) continue;
            for (const h of extractAssetHashesFromHtml(pr.html)) out.add(h);
            for (const h of extractAssetHashesFromHtml(pr.mediaHtml)) out.add(h);
          }
        }
        if (Array.isArray(blk.sideNotes)) {
          for (const sn of blk.sideNotes) {
            if (!sn) continue;
            for (const h of extractAssetHashesFromHtml(sn.html)) out.add(h);
          }
        }
      }
      return out;
    }

    function dehydrateAssetsInHtml(html) {
      if (!html || typeof html !== 'string') return html || '';
      if (html.indexOf('data-asset') === -1 && html.indexOf('so-ink-') === -1) return html;
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('img[data-asset]').forEach((img) => {
        const hash = img.getAttribute('data-asset');
        const src = img.getAttribute('src') || '';
        if (hash && (src.startsWith('blob:') || src.startsWith('data:image/'))) {
          img.removeAttribute('src');
        }
      });
      doc.querySelectorAll('.so-ink-block, .so-ink-overlay').forEach((ink) => {
        ink.innerHTML = '';
        ink.removeAttribute('data-hydrated-hash');
        ink.classList.remove('ink-focused');
        ink.setAttribute('contenteditable', 'false');
      });
      return doc.body.innerHTML;
    }

    async function hydrateAssetsInElement(rootEl) {
      if (!rootEl) return;
      const imgs = rootEl.querySelectorAll('img[data-asset]');
      if (imgs.length) {
        await Promise.all([...imgs].map(async (img) => {
          const hash = img.getAttribute('data-asset');
          if (!hash) return;
          const curSrc = img.getAttribute('src') || '';
          if (curSrc && (curSrc.startsWith('blob:') || curSrc.startsWith('data:image/'))) return;
          const url = await getAssetObjectUrl(hash, { fetchCloud: true });
          if (url && img.getAttribute('src') !== url) {
            img.setAttribute('src', url);
          }
        }));
      }
      if (rootEl.querySelector('.so-ink-block, .so-ink-overlay')) {
        await window.soInk?.hydrateElement?.(rootEl);
      }
    }

    async function hydrateAssetHashInDom(hash) {
      if (!hash) return;
      const safeHash = String(hash).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!safeHash) return;
      const imgs = document.querySelectorAll(`img[data-asset="${safeHash}"]`);
      if (imgs.length) {
        const url = await getAssetObjectUrl(safeHash, { fetchCloud: false });
        if (url) {
          imgs.forEach((img) => {
            if (img.getAttribute('src') !== url) img.setAttribute('src', url);
          });
        }
      }
      if (document.querySelector(`.so-ink-block[data-asset="${safeHash}"], .so-ink-overlay[data-asset="${safeHash}"]`)) {
        await window.soInk?.hydrateHash?.(safeHash);
      }
    }

    async function inlineAssetsInHtml(html, opts = {}) {
      if (!html || typeof html !== 'string' || html.indexOf('data-asset') === -1) return html || '';
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const imgs = [...doc.querySelectorAll('img[data-asset]')];
      const inks = [...doc.querySelectorAll('.so-ink-block[data-asset], .so-ink-overlay[data-asset]')];
      if (!imgs.length && !inks.length) return html;
      await Promise.all([
        ...imgs.map(async (img) => {
          const hash = img.getAttribute('data-asset');
          if (!hash) return;
          const curSrc = img.getAttribute('src') || '';
          if (curSrc.startsWith('data:image/')) return;
          const dataUrl = await getAssetDataUrl(hash, { fetchCloud: true });
          if (dataUrl) {
            img.setAttribute('src', dataUrl);
          }
        }),
        ...inks.map(async (ink) => {
          const hash = ink.getAttribute('data-asset');
          if (!hash) return;
          if (opts.renderInkSvg && typeof window.soInk?.renderDocToSvgString === 'function') {
            const inkDoc = await getJsonAsset(hash, { fetchCloud: true });
            if (inkDoc && Array.isArray(inkDoc.items)) {
              const isOv = ink.classList.contains('so-ink-overlay');
              const inkId = ink.getAttribute('data-ink-id') || 'svg';
              const docW = Number(inkDoc.width || inkDoc.w || 680);
              const docH = Number(inkDoc.height || inkDoc.h || 400);
              const sizeStyle = isOv ? '' : `width:${docW}px;height:${docH}px;`;
              const stageHtml = `<div class="so-ink-stage${isOv ? ' so-ink-overlay-stage' : ''}" style="${sizeStyle}">${window.soInk.renderDocToSvgString(inkDoc, { inkId, isOverlay: isOv })}</div>`;
              ink.innerHTML = isOv ? stageHtml : `<div class="so-ink-scroll-wrap">${stageHtml}</div>`;
            }
          } else {
            const dataUrl = await getAssetDataUrl(hash, { fetchCloud: true });
            if (dataUrl) {
              ink.setAttribute('data-ink-inline', dataUrl);
            }
          }
        })
      ]);
      return doc.body.innerHTML;
    }

    async function inlineAssetsInNote(note, opts = {}) {
      if (!note) return note;
      const copy = cloneNoteFast(note);
      for (const blk of (copy.blocks || [])) {
        if (!blk) continue;
        if (blk.html && blk.html.includes('data-asset')) blk.html = await inlineAssetsInHtml(blk.html, opts);
        if (Array.isArray(blk.premises)) {
          for (const pr of blk.premises) {
            if (!pr) continue;
            if (pr.html && pr.html.includes('data-asset')) pr.html = await inlineAssetsInHtml(pr.html, opts);
            if (pr.mediaHtml && pr.mediaHtml.includes('data-asset')) pr.mediaHtml = await inlineAssetsInHtml(pr.mediaHtml, opts);
          }
        }
        if (Array.isArray(blk.sideNotes)) {
          for (const sn of blk.sideNotes) {
            if (!sn) continue;
            if (sn.html && sn.html.includes('data-asset')) sn.html = await inlineAssetsInHtml(sn.html, opts);
          }
        }
      }
      return copy;
    }

    async function restoreInlinedInkAssetsInHtml(html) {
      if (!html || typeof html !== 'string' || html.indexOf('data-ink-inline') === -1) return html || '';
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const nodes = [...doc.querySelectorAll('[data-ink-inline]')];
      if (!nodes.length) return html;
      for (const node of nodes) {
        const dataUrl = node.getAttribute('data-ink-inline') || '';
        if (dataUrl.startsWith('data:')) {
          const hash = await storeAssetDataUrl(dataUrl).catch(() => '');
          if (hash) node.setAttribute('data-asset', hash);
        }
        node.removeAttribute('data-ink-inline');
        node.innerHTML = '';
      }
      return doc.body.innerHTML;
    }

    async function restoreInlinedInkAssetsInDb(database) {
      if (!database || !Array.isArray(database.notes)) return;
      for (const note of database.notes) {
        for (const blk of (note?.blocks || [])) {
          if (!blk) continue;
          if (blk.html && blk.html.includes('data-ink-inline')) blk.html = await restoreInlinedInkAssetsInHtml(blk.html);
          for (const pr of (blk.premises || [])) {
            if (pr?.html && pr.html.includes('data-ink-inline')) pr.html = await restoreInlinedInkAssetsInHtml(pr.html);
            if (pr?.mediaHtml && pr.mediaHtml.includes('data-ink-inline')) pr.mediaHtml = await restoreInlinedInkAssetsInHtml(pr.mediaHtml);
          }
          for (const sn of (blk.sideNotes || [])) {
            if (sn?.html && sn.html.includes('data-ink-inline')) sn.html = await restoreInlinedInkAssetsInHtml(sn.html);
          }
        }
      }
    }

    async function inlineAssetsInDb(database) {
      if (!database) return database;
      const notes = await Promise.all((database.notes || []).map((n) => {
        const hasAsset = (n?.blocks || []).some((b) =>
          (b?.html && b.html.includes('data-asset')) ||
          (b?.premises || []).some(p => (p?.html && p.html.includes('data-asset')) || (p?.mediaHtml && p.mediaHtml.includes('data-asset'))) ||
          (b?.sideNotes || []).some(s => s?.html && s.html.includes('data-asset'))
        );
        return hasAsset ? inlineAssetsInNote(n) : cloneNoteFast(n);
      }));
      return {
        ...database,
        folders: (database.folders || []).map(f => ({ ...f })),
        notes
      };
    }

    async function offloadDataImagesInHtml(html) {
      if (!html || typeof html !== 'string' || html.indexOf('data:image/') === -1) {
        return { html: html || '', hashes: [], count: 0 };
      }
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const imgs = [...doc.querySelectorAll('img[src^="data:image/"]')];
      if (!imgs.length) return { html, hashes: [], count: 0 };
      const hashes = [];
      let count = 0;
      for (const img of imgs) {
        const src = img.getAttribute('src') || '';
        if (!src || /^data:image\/svg\+xml/i.test(src)) continue;
        const hash = await storeAssetDataUrl(src);
        if (hash) {
          img.setAttribute('data-asset', hash);
          img.removeAttribute('src');
          hashes.push(hash);
          count++;
        }
      }
      return { html: count > 0 ? doc.body.innerHTML : html, hashes, count };
    }

    async function offloadDataImagesInBlocks(blocks) {
      const allHashes = new Set();
      let changedCount = 0;
      if (!Array.isArray(blocks)) return { changedCount: 0, hashes: [] };
      for (const blk of blocks) {
        if (!blk) continue;
        if (blk.html && blk.html.includes('data:image/')) {
          const r = await offloadDataImagesInHtml(blk.html);
          if (r.count > 0) { blk.html = r.html; changedCount += r.count; r.hashes.forEach(h => allHashes.add(h)); }
        }
        if (Array.isArray(blk.premises)) {
          for (const pr of blk.premises) {
            if (!pr) continue;
            if (pr.html && pr.html.includes('data:image/')) {
              const r = await offloadDataImagesInHtml(pr.html);
              if (r.count > 0) { pr.html = r.html; changedCount += r.count; r.hashes.forEach(h => allHashes.add(h)); }
            }
            if (pr.mediaHtml && pr.mediaHtml.includes('data:image/')) {
              const r = await offloadDataImagesInHtml(pr.mediaHtml);
              if (r.count > 0) { pr.mediaHtml = r.html; changedCount += r.count; r.hashes.forEach(h => allHashes.add(h)); }
            }
          }
        }
        if (Array.isArray(blk.sideNotes)) {
          for (const sn of blk.sideNotes) {
            if (!sn) continue;
            if (sn.html && sn.html.includes('data:image/')) {
              const r = await offloadDataImagesInHtml(sn.html);
              if (r.count > 0) { sn.html = r.html; changedCount += r.count; r.hashes.forEach(h => allHashes.add(h)); }
            }
          }
        }
      }
      return { changedCount, hashes: [...allHashes] };
    }

    async function offloadDataImagesInNote(note) {
      if (!note || !Array.isArray(note.blocks)) return { changedCount: 0, hashes: [] };
      return offloadDataImagesInBlocks(note.blocks);
    }

    window.soAssets = {
      sha256Hex,
      dataUrlToBlob,
      blobToDataUrl,
      putAssetRecordWithHash,
      storeAssetBlob,
      storeAssetDataUrl,
      getAssetRecord,
      getAssetObjectUrl,
      getAssetDataUrl,
      storeJsonAsset,
      getJsonAsset,
      restoreInlinedInkAssetsInDb,
      extractAssetHashesFromHtml,
      extractAssetHashesFromNote,
      dehydrateAssetsInHtml,
      hydrateAssetsInElement,
      hydrateAssetHashInDom,
      inlineAssetsInHtml,
      inlineAssetsInNote,
      inlineAssetsInDb,
      offloadDataImagesInHtml,
      offloadDataImagesInBlocks,
      offloadDataImagesInNote
    };
    window.hydrateAssetsInElement = hydrateAssetsInElement;
    window.hydrateAssetHashInDom = hydrateAssetHashInDom;
    window.dehydrateAssetsInHtml = dehydrateAssetsInHtml;
    window.inlineAssetsInNote = inlineAssetsInNote;
    window.inlineAssetsInDb = inlineAssetsInDb;
    window.offloadDataImagesInBlocks = offloadDataImagesInBlocks;
    window.offloadDataImagesInNote = offloadDataImagesInNote;
    window.extractAssetHashesFromNote = extractAssetHashesFromNote;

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
      if (typeof updatePowerSyncBadgeUI === 'function') updatePowerSyncBadgeUI();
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
          version: '4.15.8',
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
            readModeTouch: parsed.settings?.readModeTouch !== false,
            readModeDesktop: Boolean(parsed.settings?.readModeDesktop),
            readingWidth: ['narrow', 'normal', 'full'].includes(parsed.settings?.readingWidth) ? parsed.settings.readingWidth : 'normal',
            studyLog: Array.isArray(parsed.settings?.studyLog) ? parsed.settings.studyLog.slice(-150) : [],
            timerConfig: {
              mode: ['stopwatch', 'pomodoro', 'deep', 'sprint', 'custom'].includes(parsed.settings?.timerConfig?.mode) ? parsed.settings.timerConfig.mode : 'pomodoro',
              customFocusMins: Math.min(180, Math.max(1, Number(parsed.settings?.timerConfig?.customFocusMins || 25))),
              customBreakMins: Math.min(60, Math.max(1, Number(parsed.settings?.timerConfig?.customBreakMins || 5))),
              autoSwitch: parsed.settings?.timerConfig?.autoSwitch !== false
            },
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

      function _hashSigStep(h, str) {
        const s = str == null ? '' : String(str);
        for (let i = 0; i < s.length; i++) {
          h ^= s.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        h ^= 31;
        return Math.imul(h, 16777619);
      }

      function computeNoteContentSignature(note) {
        if (!note) return '';
        let h = 2166136261;
        h = _hashSigStep(h, note.id || '');
        h = _hashSigStep(h, note.title || '');
        h = _hashSigStep(h, note.progressBlockId || '');
        const blocks = Array.isArray(note.blocks) ? note.blocks : [];
        h = _hashSigStep(h, blocks.length);
        for (let i = 0; i < blocks.length; i++) {
          const b = blocks[i] || {};
          h = _hashSigStep(h, b.id || '');
          h = _hashSigStep(h, b.html || '');
          h = _hashSigStep(h, b.pin ? (typeof b.pin === 'string' ? b.pin : '1') : '');
          h = _hashSigStep(h, b.passed ? '1' : '');
          h = _hashSigStep(h, b.pageBreak ? '1' : '');
          h = _hashSigStep(h, Array.isArray(b.premises) && b.premises.length ? JSON.stringify(b.premises) : '');
          h = _hashSigStep(h, Array.isArray(b.sideNotes) && b.sideNotes.length ? JSON.stringify(b.sideNotes) : '');
        }
        return (h >>> 0).toString(36) + '_' + blocks.length;
      }

      function _maskInkAssetAttrs(str) {
        if (!str || str.indexOf('so-ink-') === -1) return str || '';
        return str.replace(/(<div\b[^>]*class="[^"]*so-ink-(?:block|overlay)[^"]*"[^>]*?)\sdata-asset="[^"]*"/gi, '$1')
                  .replace(/(<div\b[^>]*class="[^"]*so-ink-(?:block|overlay)[^"]*"[^>]*?)\sdata-ink-[wh]="[^"]*"/gi, '$1');
      }

      function computeNoteNonInkSignature(note) {
        if (!note) return '';
        let h = 2166136261;
        h = _hashSigStep(h, note.id || '');
        h = _hashSigStep(h, note.title || '');
        h = _hashSigStep(h, note.progressBlockId || '');
        const blocks = Array.isArray(note.blocks) ? note.blocks : [];
        h = _hashSigStep(h, blocks.length);
        for (let i = 0; i < blocks.length; i++) {
          const b = blocks[i] || {};
          h = _hashSigStep(h, b.id || '');
          h = _hashSigStep(h, _maskInkAssetAttrs(b.html || ''));
          h = _hashSigStep(h, b.pin ? (typeof b.pin === 'string' ? b.pin : '1') : '');
          h = _hashSigStep(h, b.passed ? '1' : '');
          h = _hashSigStep(h, b.pageBreak ? '1' : '');
          h = _hashSigStep(h, Array.isArray(b.premises) && b.premises.length ? _maskInkAssetAttrs(JSON.stringify(b.premises)) : '');
          h = _hashSigStep(h, Array.isArray(b.sideNotes) && b.sideNotes.length ? _maskInkAssetAttrs(JSON.stringify(b.sideNotes)) : '');
        }
        return (h >>> 0).toString(36) + '_' + blocks.length;
      }

      window.getAppDb = () => db;
      window.setAppDb = (remoteDb) => {
        if (remoteDb && Array.isArray(remoteDb.notes)) {
          const prevActiveNote = getActiveNote();
          const prevActiveSig = prevActiveNote ? computeNoteContentSignature(prevActiveNote) : '';
          const prevNonInkSig = prevActiveNote ? computeNoteNonInkSignature(prevActiveNote) : '';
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
          const nextActiveSig = nextActiveNote ? computeNoteContentSignature(nextActiveNote) : '';
          const nextNonInkSig = nextActiveNote ? computeNoteNonInkSignature(nextActiveNote) : '';
          const editorEl = document.getElementById('editorContainer');
          const activeNoteUnchanged = Boolean(
            prevActiveNote && nextActiveNote &&
            prevActiveNote.id === nextActiveNote.id &&
            prevActiveSig === nextActiveSig &&
            Boolean(prevActiveNote.conflictRemote) === Boolean(nextActiveNote.conflictRemote) &&
            editorEl && editorEl.children.length > 0
          );
          const onlyInkHashesChanged = Boolean(
            !activeNoteUnchanged &&
            prevActiveNote && nextActiveNote &&
            prevActiveNote.id === nextActiveNote.id &&
            prevNonInkSig === nextNonInkSig &&
            Boolean(prevActiveNote.conflictRemote) === Boolean(nextActiveNote.conflictRemote) &&
            editorEl && editorEl.children.length > 0 &&
            typeof window.soInk?.patchInkHashesInDom === 'function'
          );

          if (activeInlineRename && document.querySelector('.sb-inline-rename-input')) {
            deferredSidebarRender = true;
          } else {
            renderSidebar();
            decorateConflictBadgesInSidebar();
          }

          if (activeNoteUnchanged) {
            applySettingsToDOM();
            refreshActiveCrumb();
          } else if (onlyInkHashesChanged) {
            applySettingsToDOM();
            refreshActiveCrumb();
            window.soInk.patchInkHashesInDom(nextActiveNote);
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

    async function triggerManualCloudSync() {
      flushLocalPersistNow();
      window.ensureFolderTrailsSynced?.();
      const cloudState = window.getCloudPowerState?.();
      const needsOneShot = typeof window.syncOnceFromServer === 'function'
        && (getPowerProfile() === 'saver' || !cloudState?.hasInitialServerSnapshot || cloudState?.state === 'PAUSED_IDLE');
      if (needsOneShot) {
        const res = await window.syncOnceFromServer();
        if (res?.ok) {
          const msg = getPowerProfile() === 'saver'
            ? '✅ Bulut eşitleme tamamlandı (Güç Tasarrufu korundu).'
            : '✅ Bulut eşitleme tamamlandı.';
          showStudioToast(msg, null, null, 3000);
        }
      } else if (typeof window.syncToCloud === 'function') {
        await window.syncToCloud(db, { immediate: true });
        showStudioToast('Bulut eşitleme tamamlandı.', null, null, 2800);
      }
      updateGlobalBatteryGauge();
      updatePowerSyncBadgeUI();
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
      editingBlockId = null;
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

    const DEVICE_LABEL_STORAGE_KEY = 'sohbet_okulu_device_label';

    function detectDefaultDeviceLabel() {
      const ua = navigator.userAgent || '';
      const platform = navigator.platform || '';
      const maxTouch = Number(navigator.maxTouchPoints || 0);
      if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouch > 1)) return 'iPad';
      if (/iPhone|iPod/i.test(ua)) return 'iPhone';
      if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android Telefon' : 'Android Tablet';
      if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) return 'Mac';
      return 'Masaüstü PC';
    }

    function getDeviceLabel() {
      try {
        const stored = (localStorage.getItem(DEVICE_LABEL_STORAGE_KEY) || '').trim();
        if (stored) return stored;
        const detected = detectDefaultDeviceLabel();
        localStorage.setItem(DEVICE_LABEL_STORAGE_KEY, detected);
        return detected;
      } catch (_) {
        return detectDefaultDeviceLabel();
      }
    }

    function setDeviceLabel(rawVal) {
      const clean = String(rawVal || '').trim().slice(0, 40) || detectDefaultDeviceLabel();
      try {
        localStorage.setItem(DEVICE_LABEL_STORAGE_KEY, clean);
      } catch (_) {}
      syncDeviceLabelInputs();
      showStudioToast(`📱 Cihaz adı kaydedildi: ${clean}`, null, null, 2800);
    }

    function syncDeviceLabelInputs() {
      const label = getDeviceLabel();
      const ids = ['deviceLabelInput', 'backupDeviceLabelInput'];
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (el && document.activeElement !== el) el.value = label;
      });
    }

    function decorateConflictBadgesInSidebar() {
      if (!db || !Array.isArray(db.notes)) return;
      const conflictIds = new Set(db.notes.filter(n => n && n.conflictRemote).map(n => n.id));
      document.querySelectorAll('.note-item').forEach(item => {
        const oldBadge = item.querySelector('.note-conflict-badge');
        const onclickAttr = item.getAttribute('onclick') || '';
        const m = onclickAttr.match(/selectNote\('([^']+)'\)/);
        const nid = m ? m[1] : '';
        if (nid && conflictIds.has(nid)) {
          if (!oldBadge) {
            const badge = document.createElement('span');
            badge.className = 'note-conflict-badge';
            badge.title = 'İki cihazda farklı düzenleme tespit edildi';
            badge.textContent = '⚠️ Çakışma';
            item.appendChild(badge);
          }
        } else if (oldBadge) {
          oldBadge.remove();
        }
      });
    }

    window.getDeviceLabel = getDeviceLabel;
    window.setDeviceLabel = setDeviceLabel;
    window.decorateConflictBadgesInSidebar = decorateConflictBadgesInSidebar;

    /* ==========================================================================
       CİHAZ-ÖZEL GÜÇ PROFİLİ, TABLET / KALEM MODU, VARSAYILAN KLASÖR & ORTAK HAVUZ
       (Firestore db.settings içine ASLA yazılmaz; yalnızca bu cihazda localStorage)
       ========================================================================== */
    const POWER_PROFILE_KEY = 'sohbet_okulu_power_profile';
    const TABLET_MODE_KEY = 'sohbet_okulu_tablet_mode';
    const TABLET_BANNER_DISMISSED_KEY = 'sohbet_okulu_tablet_banner_dismissed';
    const DEVICE_FOLDER_KEY = 'sohbet_okulu_device_folder_id';
    const SIDEBAR_POOL_MODE_KEY = 'sohbet_okulu_sidebar_pool_mode';

    function isIpadDevice() {
      const ua = navigator.userAgent || '';
      const maxTouch = Number(navigator.maxTouchPoints || 0);
      return /iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouch > 1);
    }

    function getPowerProfile() {
      try {
        const val = String(localStorage.getItem(POWER_PROFILE_KEY) || 'auto').trim();
        return (val === 'saver' || val === 'auto' || val === 'active') ? val : 'auto';
      } catch (_) {
        return 'auto';
      }
    }

    function applyPowerProfileToDom() {
      const profile = getPowerProfile();
      document.body.classList.toggle('power-saver', profile === 'saver');
      document.body.dataset.powerProfile = profile;
      document.getElementById('powerBtnSaver')?.classList.toggle('active', profile === 'saver');
      document.getElementById('powerBtnAuto')?.classList.toggle('active', profile === 'auto');
      document.getElementById('powerBtnActive')?.classList.toggle('active', profile === 'active');

      const hintEl = document.getElementById('powerProfileHint');
      if (hintEl) {
        if (profile === 'saver') {
          hintEl.textContent = 'Canlı bulut dinleyici, bulanıklık ve animasyonlar kapalı. Değişiklikler yerelde birikir, "Şimdi Eşitle" ile gider.';
        } else if (profile === 'active') {
          hintEl.textContent = 'Canlı bulut eşitlemesi ve görsel efektler kesintisiz açık (PC / prizde çalışma için).';
        } else {
          hintEl.textContent = 'Akıllı denge: arka planda (45 sn) veya 10 dk hareketsizlikte bulut dinleyiciyi otomatik uyutur.';
        }
      }
      setupDynamicThemeTimer();
      updatePowerSyncBadgeUI();
    }

    function setPowerProfile(profile) {
      const next = (profile === 'saver' || profile === 'auto' || profile === 'active') ? profile : 'auto';
      try { localStorage.setItem(POWER_PROFILE_KEY, next); } catch (_) {}
      applyPowerProfileToDom();
      window.setCloudPowerProfile?.(next);
      const msgs = {
        saver: '🔋 Güç Tasarrufu açıldı — canlı bulut akışı ve ağır efektler kapatıldı.',
        auto: '⚡ Oto Güç Modu aktif — arka planda pil tasarrufu yapar.',
        active: '🚀 Aktif Mod açıldı — tam zamanlı canlı bulut eşitlemesi aktif.'
      };
      showStudioToast(msgs[next], null, null, 3000);
    }

    function getTabletPenMode() {
      try { return localStorage.getItem(TABLET_MODE_KEY) === '1'; } catch (_) { return false; }
    }

    function applyTabletPenModeToDom() {
      const on = getTabletPenMode();
      document.body.classList.toggle('tablet-pen-mode', on);
      const row = document.getElementById('btnTabletModeRow');
      const tag = document.getElementById('tabletModeStateTag');
      if (row) row.classList.toggle('active-tool', on);
      if (tag) tag.textContent = on ? 'Açık ✓' : 'Kapalı';
      if (on) {
        const banner = document.getElementById('ipadSuggestBanner');
        if (banner) banner.style.display = 'none';
      }
    }

    function setTabletPenMode(enabled, { silent = false } = {}) {
      const on = Boolean(enabled);
      try {
        localStorage.setItem(TABLET_MODE_KEY, on ? '1' : '0');
        if (on) localStorage.setItem(TABLET_BANNER_DISMISSED_KEY, '1');
      } catch (_) {}
      applyTabletPenModeToDom();
      if (!silent) {
        showStudioToast(
          on ? '✏️ Tablet / Kalem Modu açıldı — ferah dokunma hedefleri aktif.' : 'Tablet / Kalem Modu kapatıldı.',
          null, null, 2800
        );
      }
    }

    function toggleTabletPenMode(event) {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      setTabletPenMode(!getTabletPenMode());
    }

    function maybeShowIpadSuggestBanner() {
      const banner = document.getElementById('ipadSuggestBanner');
      if (!banner) return;
      let dismissed = false;
      try { dismissed = localStorage.getItem(TABLET_BANNER_DISMISSED_KEY) === '1'; } catch (_) {}
      const shouldShow = isIpadDevice() && !getTabletPenMode() && !dismissed;
      banner.style.display = shouldShow ? 'flex' : 'none';
    }

    function dismissIpadSuggestBanner() {
      try { localStorage.setItem(TABLET_BANNER_DISMISSED_KEY, '1'); } catch (_) {}
      const banner = document.getElementById('ipadSuggestBanner');
      if (banner) banner.style.display = 'none';
    }

    function acceptIpadSuggestBanner() {
      setTabletPenMode(true);
      dismissIpadSuggestBanner();
    }

    function getDeviceDefaultFolderId() {
      let stored = '';
      try { stored = String(localStorage.getItem(DEVICE_FOLDER_KEY) || '').trim(); } catch (_) { stored = ''; }
      if (!stored) return '';
      if (db && Array.isArray(db.folders) && db.folders.length > 0) {
        const exists = db.folders.some(f => f && f.id === stored);
        if (!exists) {
          try { localStorage.removeItem(DEVICE_FOLDER_KEY); } catch (_) {}
          return '';
        }
      }
      return stored;
    }

    function setDeviceDefaultFolderId(folderId) {
      const clean = String(folderId || '').trim();
      try {
        if (clean) localStorage.setItem(DEVICE_FOLDER_KEY, clean);
        else localStorage.removeItem(DEVICE_FOLDER_KEY);
      } catch (_) {}
      syncDeviceDefaultFolderSelect();
      if (clean) {
        const folder = (db?.folders || []).find(f => f.id === clean);
        showStudioToast(`📁 Bu cihazın yeni not klasörü: ${folder?.name || 'Seçili klasör'}`, null, null, 2800);
      } else {
        showStudioToast('📁 Varsayılan cihaz klasörü kaldırıldı (aktif klasör kullanılır).', null, null, 2600);
      }
    }

    function buildFlatFolderOptionsList(parentId = null, depth = 0, out = [], visited = new Set()) {
      const children = (db?.folders || [])
        .filter(f => f && (f.parentId || null) === (parentId || null) && !visited.has(f.id))
        .sort((a, b) => {
          if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
          return Number(a.order || 0) - Number(b.order || 0);
        });
      for (const f of children) {
        visited.add(f.id);
        out.push({ id: f.id, name: f.name || 'Adsız Klasör', depth });
        buildFlatFolderOptionsList(f.id, depth + 1, out, visited);
      }
      return out;
    }

    function syncDeviceDefaultFolderSelect() {
      const sel = document.getElementById('deviceDefaultFolderSelect');
      if (!sel || !db) return;
      const currentVal = getDeviceDefaultFolderId();
      const flat = buildFlatFolderOptionsList(null, 0, [], new Set());
      const optionsHtml = ['<option value="">Otomatik (Aktif klasöre aç)</option>'];
      flat.forEach(item => {
        const prefix = item.depth > 0 ? '↳ '.padStart(item.depth * 2 + 2, '\u00A0') : '';
        optionsHtml.push(`<option value="${escapeAttr(item.id)}">${escapeHtml(prefix + item.name)}</option>`);
      });
      sel.innerHTML = optionsHtml.join('');
      sel.value = currentVal;
    }

    function getSidebarPoolMode() {
      try {
        return localStorage.getItem(SIDEBAR_POOL_MODE_KEY) === 'pool' ? 'pool' : 'tree';
      } catch (_) {
        return 'tree';
      }
    }

    function setSidebarPoolMode(mode) {
      const next = mode === 'pool' ? 'pool' : 'tree';
      try { localStorage.setItem(SIDEBAR_POOL_MODE_KEY, next); } catch (_) {}
      if (typeof renderSidebar === 'function') renderSidebar();
    }

    function updatePowerSyncBadgeUI(cloudState = null) {
      const st = cloudState || window.getCloudPowerState?.() || {
        profile: getPowerProfile(),
        state: 'DETACHED',
        pendingCount: typeof window.getPendingSyncCount === 'function' ? window.getPendingSyncCount() : 0,
        isSignedIn: Boolean(currentUserState?.isLoggedIn),
        isOnline: navigator.onLine
      };
      const profile = st.profile || getPowerProfile();
      const pending = Math.max(0, Number(st.pendingCount || 0));
      const isSyncing = st.state === 'ONE_SHOT_SYNCING';
      const isSaver = profile === 'saver';

      const pill = document.getElementById('powerSyncPill');
      if (pill) {
        const showPill = isSyncing || isSaver || (pending > 0 && st.isSignedIn && (!st.isOnline || st.state === 'PAUSED_IDLE'));
        pill.style.display = showPill ? 'inline-flex' : 'none';
        pill.disabled = isSyncing;
        pill.classList.toggle('is-syncing', isSyncing);
        pill.classList.toggle('has-pending', pending > 0);
        if (isSyncing) {
          pill.textContent = '⏳ Eşitleniyor...';
          pill.title = 'Sunucudan çekilip yerel değişiklikler gönderiliyor...';
        } else if (!st.isOnline && pending > 0) {
          pill.textContent = `📴 ${pending} bekliyor`;
          pill.title = 'Çevrimdışısınız — bağlantı gelince eşitlenebilir';
        } else if (isSaver) {
          if (!st.isSignedIn) {
            pill.textContent = '🔋 Tasarruf';
            pill.title = 'Güç Tasarrufu açık (yerel mod).';
          } else {
            pill.textContent = pending > 0 ? `🔋 ${pending} bekliyor · Eşitle` : '🔋 Tasarruf · Eşitle';
            pill.title = pending > 0
              ? `Güç Tasarrufu: ${pending} değişiklik yerel kuyrukta. Bulutla eşitlemek için dokunun.`
              : 'Güç Tasarrufu açık. Sunucuyla manuel eşitlemek için dokunun.';
          }
        } else if (pending > 0) {
          pill.textContent = `☁️ ${pending} bekliyor · Eşitle`;
          pill.title = `${pending} değişiklik eşitlenmeyi bekliyor.`;
        }
      }

      const drawerStatus = document.getElementById('drawerPowerSyncStatus');
      const drawerBtn = document.getElementById('drawerPowerSyncBtn');
      if (drawerStatus) {
        if (!st.isSignedIn) {
          drawerStatus.textContent = '💾 Misafir mod (yalnız yerel kayıt)';
        } else if (isSyncing) {
          drawerStatus.textContent = '⏳ Sunucuyla eşitleniyor...';
        } else if (!st.isOnline) {
          drawerStatus.textContent = pending > 0
            ? `📴 Çevrimdışı · ${pending} değişiklik kuyrukta`
            : '📴 Çevrimdışı · Yerel kayıt aktif';
        } else if (isSaver) {
          drawerStatus.textContent = pending > 0
            ? `🔋 ${pending} değişiklik bekliyor`
            : '🔋 Güç Tasarrufu · Bulut beklemede';
        } else if (st.state === 'PAUSED_IDLE') {
          drawerStatus.textContent = pending > 0
            ? `💤 Uyku · ${pending} değişiklik bekliyor`
            : '💤 Oto Mod (uykuda · dokununca uyanır)';
        } else {
          drawerStatus.textContent = pending > 0
            ? `☁️ ${pending} değişiklik gönderiliyor...`
            : '☁️ Canlı bulut bağlı';
        }
      }
      if (drawerBtn) {
        drawerBtn.disabled = isSyncing;
        drawerBtn.textContent = isSyncing ? '⏳ Eşitleniyor...' : '🔄 Şimdi Eşitle';
      }
    }

    window.getPowerProfile = getPowerProfile;
    window.setPowerProfile = setPowerProfile;
    window.getTabletPenMode = getTabletPenMode;
    window.setTabletPenMode = setTabletPenMode;
    window.toggleTabletPenMode = toggleTabletPenMode;
    window.dismissIpadSuggestBanner = dismissIpadSuggestBanner;
    window.acceptIpadSuggestBanner = acceptIpadSuggestBanner;
    window.getDeviceDefaultFolderId = getDeviceDefaultFolderId;
    window.setDeviceDefaultFolderId = setDeviceDefaultFolderId;
    window.getSidebarPoolMode = getSidebarPoolMode;
    window.setSidebarPoolMode = setSidebarPoolMode;
    window.onCloudPowerStateChange = (st) => updatePowerSyncBadgeUI(st);

    function saveDatabase(triggerCloud = true, immediatePersist = false) {
      db.version = '4.15.8';
      if (triggerCloud) {
        db.updatedAt = Date.now();
        const activeNote = getActiveNote();
        if (activeNote && !activeNote.conflictRemote) {
          activeNote.lastDevice = getDeviceLabel();
          if (typeof activeNote.baseSyncedAt !== 'number') {
            activeNote.baseSyncedAt = Number(activeNote.baseSyncedAt || 0);
          }
        }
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
      syncDeviceLabelInputs();
      syncQuickDarkModeBtn();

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

      const readOn = isReadMode();
      const curMode = getStudioMode();
      document.body.classList.toggle('read-mode', readOn);
      document.body.classList.toggle('ink-mode', studioInkMode);
      const btnRead = document.getElementById('modeBtnRead');
      const btnText = document.getElementById('modeBtnText');
      const btnInk = document.getElementById('modeBtnInk');
      if (btnRead) { btnRead.classList.toggle('active', curMode === 'read'); btnRead.setAttribute('aria-pressed', curMode === 'read' ? 'true' : 'false'); }
      if (btnText) { btnText.classList.toggle('active', curMode === 'text'); btnText.setAttribute('aria-pressed', curMode === 'text' ? 'true' : 'false'); }
      if (btnInk) { btnInk.classList.toggle('active', curMode === 'ink'); btnInk.setAttribute('aria-pressed', curMode === 'ink' ? 'true' : 'false'); }

      const rw = ['narrow', 'normal', 'full'].includes(db.settings.readingWidth) ? db.settings.readingWidth : 'normal';
      document.body.dataset.readWidth = rw;
      document.getElementById('readWidthNarrowBtn')?.classList.toggle('active', rw === 'narrow');
      document.getElementById('readWidthNormalBtn')?.classList.toggle('active', rw === 'normal');
      document.getElementById('readWidthFullBtn')?.classList.toggle('active', rw === 'full');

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
      applyPowerProfileToDom();
      applyTabletPenModeToDom();
      syncDeviceDefaultFolderSelect();
      maybeShowIpadSuggestBanner();
      applyKeyboardLockToDom();
      syncTimerConfigFromDb();
      renderStudyTimerUI();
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

    function applyReadModeToDom() {
      const readOn = isReadMode();
      const container = document.getElementById('editorContainer');
      if (container) {
        container.querySelectorAll('.block-row').forEach(row => {
          const rowBlockId = row.id ? row.id.replace(/^row_/, '') : '';
          const editable = isCardEditable(rowBlockId);
          row.classList.toggle('single-editing', readOn && Boolean(rowBlockId) && editingBlockId === rowBlockId);
          row.querySelectorAll('.card-content, .premise-text-area, .side-note-body').forEach(el => {
            el.contentEditable = editable ? 'true' : 'false';
          });
          row.querySelectorAll('.side-note-box').forEach(el => {
            el.draggable = !readOn;
          });
          const editBtn = row.querySelector('.card-edit-btn');
          if (editBtn) editBtn.textContent = (readOn && editingBlockId === rowBlockId) ? '✓' : '✏️';
        });
        const titleInp = container.querySelector('.note-title-input');
        if (titleInp) titleInp.readOnly = readOn;
      }
      applyKeyboardLockToDom(container || document);
    }

    /* ==========================================================================
       MOBİL KLAVYE KİLİDİ (DÜZENLEME MODUNDA SANAL KLAVYEYİ ENGELLE)
       ========================================================================== */
    const KB_LOCK_KEY = 'sohbet_okulu_kb_locked';
    let keyboardLocked = false;
    try { keyboardLocked = localStorage.getItem(KB_LOCK_KEY) === '1'; } catch (_) { keyboardLocked = false; }

    function applyKeyboardLockToDom(rootEl = document) {
      document.body.classList.toggle('kb-locked', keyboardLocked);
      const btn = document.getElementById('btnMobileKbLock');
      const lbl = document.getElementById('btnMobileKbLockLbl');
      if (btn) {
        btn.classList.toggle('kb-locked-active', keyboardLocked);
        btn.setAttribute('aria-pressed', keyboardLocked ? 'true' : 'false');
        btn.title = keyboardLocked
          ? 'Klavye kilidi açık (sanal klavye açılmaz) — kapatmak için dokun'
          : 'Klavyeyi kilitle (düzenleme modunda sanal klavyeyi engelle)';
      }
      if (lbl) lbl.textContent = keyboardLocked ? 'Kapalı' : 'Klavye';

      const scope = (rootEl && typeof rootEl.querySelectorAll === 'function') ? rootEl : document;
      scope.querySelectorAll('[contenteditable="true"], .card-content, .premise-text-area, .side-note-body').forEach(el => {
        if (el.closest('#soZoomBox, [data-kb-exempt="1"]')) return;
        if (keyboardLocked && el.contentEditable === 'true') {
          el.setAttribute('inputmode', 'none');
        } else {
          el.removeAttribute('inputmode');
        }
      });
    }

    function toggleMobileKeyboardLock(event) {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      let savedRange = null;
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount && !sel.isCollapsed) {
          savedRange = sel.getRangeAt(0).cloneRange();
        }
      } catch (_) {}

      keyboardLocked = !keyboardLocked;
      try { localStorage.setItem(KB_LOCK_KEY, keyboardLocked ? '1' : '0'); } catch (_) {}
      applyKeyboardLockToDom(document);

      if (keyboardLocked) {
        try {
          if (document.activeElement && typeof document.activeElement.blur === 'function') {
            document.activeElement.blur();
          }
        } catch (_) {}
        document.body.classList.remove('kb-open');
        if (savedRange) {
          setTimeout(() => {
            try {
              const s = window.getSelection();
              s?.removeAllRanges();
              s?.addRange(savedRange);
            } catch (_) {}
          }, 20);
        }
        showStudioToast('⌨️ Klavye kilidi açıldı — metne dokununca sanal klavye açılmaz.', null, null, 2400);
      } else {
        showStudioToast('⌨️ Klavye kilidi kapatıldı — sanal klavye normal açılır.', null, null, 2200);
      }
    }
    window.applyKeyboardLockToDom = applyKeyboardLockToDom;
    window.toggleMobileKeyboardLock = toggleMobileKeyboardLock;

    function setStudioMode(mode, { silent = false } = {}) {
      if (!['read', 'text', 'ink'].includes(mode)) return;
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      editingBlockId = null;
      const pop = document.getElementById('selectionPopover');
      if (pop) pop.style.display = 'none';
      const trig = document.getElementById('selToolsTrigger');
      if (trig) trig.classList.remove('open');

      const wasInk = studioInkMode;
      if (mode === 'ink') {
        studioInkMode = true;
        if (typeof selectedBlockIds !== 'undefined' && selectedBlockIds.size > 0 && typeof clearBlockSelection === 'function') {
          clearBlockSelection();
        }
        applySettingsToDOM();
        applyReadModeToDom();
        window.soInk?.onEnterInkMode?.();
        if (!silent && !wasInk) {
          showStudioToast('🖊️ Kalem modu açık — tuvalde Scribble kapalı, parmaklar sayfayı kaydırır.', null, null, 2400);
        }
      } else {
        studioInkMode = false;
        if (wasInk) window.soInk?.onLeaveInkMode?.();
        if (isTouchDeviceClass()) {
          db.settings.readModeTouch = (mode === 'read');
        } else {
          db.settings.readModeDesktop = (mode === 'read');
        }
        saveDatabase();
        applySettingsToDOM();
        applyReadModeToDom();
      }
    }
    window.setStudioMode = setStudioMode;
    window.getStudioMode = getStudioMode;

    function toggleReadMode() {
      setStudioMode(getStudioMode() === 'text' ? 'read' : 'text');
    }
    const toggleMobileReadLock = toggleReadMode;

    function setReadingWidth(mode) {
      if (!['narrow', 'normal', 'full'].includes(mode)) return;
      db.settings.readingWidth = mode;
      saveDatabase();
      applySettingsToDOM();
      renderEditor();
    }

    function toggleSpotlight() {
      db.settings.spotlightOn = !db.settings.spotlightOn;
      applySettingsToDOM();
      saveDatabase();
      if (db.settings.spotlightOn) {
        const note = getActiveNote();
        const hasAnyMark = note?.blocks.some(b => Boolean(b.pin) || /<mark\b|data-(?:inline|box)-pin=/i.test(b.html || ''));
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

    const VALID_THEMES = ['kenar', 'warm', 'sage', 'nordic', 'sand', 'lavender', 'sepia', 'midnight'];

    function syncQuickDarkModeBtn() {
      const btn = document.getElementById('btnMobileQuickDark');
      if (!btn) return;
      const isDark = db.settings.theme === 'midnight';
      btn.textContent = isDark ? '☀️' : '🌙';
      btn.title = isDark ? 'Açık temaya geç' : 'Gece moduna geç';
      btn.classList.toggle('active', isDark);
    }

    function setTheme(theme) {
      const safeTheme = VALID_THEMES.includes(theme) ? theme : 'kenar';
      db.settings.theme = safeTheme;
      if (safeTheme !== 'midnight') db.settings.lastLightTheme = safeTheme;
      document.documentElement.setAttribute('data-theme', safeTheme);
      const sel = document.getElementById('themeSelect');
      if (sel) sel.value = safeTheme;
      syncQuickDarkModeBtn();
      saveDatabase();
    }

    function toggleQuickDarkMode(event) {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      const cur = db.settings.theme || document.documentElement.getAttribute('data-theme') || 'kenar';
      if (cur === 'midnight') {
        const prevLight = (db.settings.lastLightTheme && db.settings.lastLightTheme !== 'midnight' && VALID_THEMES.includes(db.settings.lastLightTheme))
          ? db.settings.lastLightTheme
          : 'kenar';
        setTheme(prevLight);
      } else {
        db.settings.lastLightTheme = VALID_THEMES.includes(cur) ? cur : 'kenar';
        setTheme('midnight');
      }
    }
    window.setTheme = setTheme;
    window.toggleQuickDarkMode = toggleQuickDarkMode;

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
      if (getPowerProfile() === 'saver') {
        if (dynamicTimer) { clearInterval(dynamicTimer); dynamicTimer = null; }
        lastDynamicTimerMins = -1;
        return;
      }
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

    /* ==========================================================================
       ÇALIŞMA SAYACI, POMODORO METOTLARI & SEANS İSTATİSTİK MOTORU
       ========================================================================== */
    const STUDY_TIMER_PRESETS = {
      stopwatch: { label: 'İleri Sayım', short: 'Kronometre', focus: 0, brk: 0, icon: '⏱' },
      pomodoro: { label: 'Pomodoro 25/5', short: 'Pomodoro', focus: 25, brk: 5, icon: '🍅' },
      deep: { label: 'Derin Odak 50/10', short: 'Derin 50/10', focus: 50, brk: 10, icon: '🧠' },
      sprint: { label: 'Sprint 15/3', short: 'Sprint 15/3', focus: 15, brk: 3, icon: '⚡' },
      custom: { label: 'Özel Süre', short: 'Özel', focus: 25, brk: 5, icon: '🎛️' }
    };

    let studySeconds = 0;
    let studyInterval = null;
    const studyTimerState = {
      mode: 'pomodoro',
      phase: 'focus', // 'focus' | 'break'
      running: false,
      startedAny: false,
      elapsedSec: 0,
      remainingSec: 25 * 60,
      lastTickMs: 0
    };

    function ensureStudySettings() {
      if (!db.settings) db.settings = {};
      if (!Array.isArray(db.settings.studyLog)) db.settings.studyLog = [];
      if (db.settings.studyLog.length > 150) db.settings.studyLog = db.settings.studyLog.slice(-150);
      if (!db.settings.timerConfig || typeof db.settings.timerConfig !== 'object') {
        db.settings.timerConfig = { mode: 'pomodoro', customFocusMins: 25, customBreakMins: 5, autoSwitch: true };
      }
      const cfg = db.settings.timerConfig;
      if (!STUDY_TIMER_PRESETS[cfg.mode]) cfg.mode = 'pomodoro';
      cfg.customFocusMins = Math.min(180, Math.max(1, Number(cfg.customFocusMins || 25)));
      cfg.customBreakMins = Math.min(60, Math.max(1, Number(cfg.customBreakMins || 5)));
      if (typeof cfg.autoSwitch !== 'boolean') cfg.autoSwitch = true;
      return cfg;
    }

    function getTimerPhaseDurationSec(mode, phase) {
      const cfg = ensureStudySettings();
      if (mode === 'stopwatch') return 0;
      if (mode === 'custom') {
        return (phase === 'break' ? cfg.customBreakMins : cfg.customFocusMins) * 60;
      }
      const p = STUDY_TIMER_PRESETS[mode] || STUDY_TIMER_PRESETS.pomodoro;
      return (phase === 'break' ? p.brk : p.focus) * 60;
    }

    function syncTimerConfigFromDb() {
      const cfg = ensureStudySettings();
      if (!studyTimerState.running && !studyTimerState.startedAny) {
        studyTimerState.mode = cfg.mode;
        studyTimerState.phase = 'focus';
        studyTimerState.elapsedSec = 0;
        studyTimerState.remainingSec = getTimerPhaseDurationSec(cfg.mode, 'focus');
        studySeconds = 0;
      }
    }

    function formatTimerClock(totalSec) {
      const safe = Math.max(0, Math.floor(Number(totalSec) || 0));
      const h = Math.floor(safe / 3600);
      const m = Math.floor((safe % 3600) / 60);
      const s = safe % 60;
      const mm = String(m).padStart(2, '0');
      const ss = String(s).padStart(2, '0');
      return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
    }

    function formatStudyMinutes(mins) {
      const m = Math.max(0, Math.round(Number(mins) || 0));
      if (m < 60) return `${m} dk`;
      const h = Math.floor(m / 60);
      const rem = m % 60;
      return rem > 0 ? `${h} sa ${rem} dk` : `${h} sa`;
    }

    function getLocalDateKey(ts) {
      const d = new Date(ts);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function playStudyTimerChime(finishedPhase) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const notes = finishedPhase === 'focus' ? [659.25, 880] : [523.25, 659.25];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const start = ctx.currentTime + idx * 0.18;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.32);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + 0.34);
        });
        setTimeout(() => { try { ctx.close(); } catch (_) {} }, 900);
      } catch (_) {}
    }

    function recordStudySession(type, mode, mins) {
      const cleanMins = Math.round(Number(mins) || 0);
      if (cleanMins < 1) return false;
      ensureStudySettings();
      const note = typeof getActiveNote === 'function' ? getActiveNote() : null;
      db.settings.studyLog.push({
        ts: Date.now(),
        type: type === 'break' ? 'break' : 'focus',
        mode: STUDY_TIMER_PRESETS[mode] ? mode : 'pomodoro',
        mins: cleanMins,
        noteId: note?.id || '',
        noteTitle: String(note?.title || 'Genel Çalışma').slice(0, 80)
      });
      if (db.settings.studyLog.length > 150) {
        db.settings.studyLog = db.settings.studyLog.slice(-150);
      }
      saveDatabase();
      return true;
    }

    function computeStudyStats() {
      ensureStudySettings();
      const log = db.settings.studyLog;
      const now = Date.now();
      const todayKey = getLocalDateKey(now);
      const dayMap = new Map();

      log.forEach(item => {
        if (!item || !item.ts) return;
        const k = getLocalDateKey(item.ts);
        if (!dayMap.has(k)) dayMap.set(k, { focusMins: 0, breakMins: 0, focusCount: 0 });
        const d = dayMap.get(k);
        const mins = Math.max(0, Number(item.mins) || 0);
        if (item.type === 'break') {
          d.breakMins += mins;
        } else {
          d.focusMins += mins;
          d.focusCount += 1;
        }
      });

      const todayData = dayMap.get(todayKey) || { focusMins: 0, breakMins: 0, focusCount: 0 };

      // Günlük Seri (Streak): bugün odak varsa bugünden, yoksa dünden geriye ardışık günler
      let streak = 0;
      const cursor = new Date(now);
      cursor.setHours(12, 0, 0, 0);
      if (!(dayMap.get(todayKey)?.focusMins > 0)) {
        cursor.setDate(cursor.getDate() - 1);
      }
      while (true) {
        const k = getLocalDateKey(cursor.getTime());
        if (dayMap.get(k)?.focusMins > 0) {
          streak++;
          cursor.setDate(cursor.getDate() - 1);
        } else {
          break;
        }
      }

      // Son 7 gün
      const last7 = [];
      let maxDayMins = 30;
      for (let i = 6; i >= 0; i--) {
        const dt = new Date(now);
        dt.setHours(12, 0, 0, 0);
        dt.setDate(dt.getDate() - i);
        const k = getLocalDateKey(dt.getTime());
        const d = dayMap.get(k) || { focusMins: 0, breakMins: 0, focusCount: 0 };
        if (d.focusMins > maxDayMins) maxDayMins = d.focusMins;
        last7.push({
          key: k,
          isToday: k === todayKey,
          label: k === todayKey
            ? 'Bugün'
            : dt.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''),
          focusMins: d.focusMins,
          breakMins: d.breakMins,
          focusCount: d.focusCount
        });
      }

      const recent = [...log].reverse().slice(0, 20);
      return {
        todayFocusMins: todayData.focusMins,
        todayFocusSessions: todayData.focusCount,
        streak,
        last7,
        maxDayMins,
        recent
      };
    }

    function getCurrentTimerDisplaySec() {
      if (studyTimerState.mode === 'stopwatch') return studyTimerState.elapsedSec;
      return studyTimerState.remainingSec;
    }

    function renderStudyTimerUI() {
      const cfg = ensureStudySettings();
      const st = studyTimerState;
      const isStopwatch = st.mode === 'stopwatch';
      const isLiveOrPaused = st.running || st.startedAny || (isStopwatch && st.elapsedSec > 0);
      const clockStr = formatTimerClock(getCurrentTimerDisplaySec());

      document.body.classList.toggle('timer-running', isLiveOrPaused);

      // 1. Üst Çubuk Kapsülü
      const pill = document.getElementById('topbarTimerPill');
      const pillTxt = document.getElementById('topbarTimerText');
      if (pill && pillTxt) {
        if (!isLiveOrPaused) {
          pillTxt.textContent = '⏱';
          pill.classList.remove('is-active', 'is-break', 'is-paused');
          pill.title = 'Çalışma sayacı, Pomodoro ve istatistikler';
        } else {
          const icon = isStopwatch ? '⏱' : (st.phase === 'break' ? '☕' : '🍅');
          pillTxt.textContent = `${icon} ${clockStr}`;
          pill.classList.toggle('is-active', st.running && st.phase !== 'break');
          pill.classList.toggle('is-break', !isStopwatch && st.phase === 'break');
          pill.classList.toggle('is-paused', !st.running);
          pill.title = `${STUDY_TIMER_PRESETS[st.mode]?.label || 'Sayaç'} · ${st.running ? 'Çalışıyor' : 'Duraklatıldı'} (Detaylar için tıkla)`;
        }
      }

      // 2. Sağ Çekmece Özeti
      const drawerDisp = document.getElementById('studyTimerDisplay');
      const drawerBtn = document.getElementById('studyTimerBtn');
      const drawerSummary = document.getElementById('drawerStudySummary');
      if (drawerDisp) {
        drawerDisp.textContent = isLiveOrPaused ? clockStr : (isStopwatch ? '00:00' : formatTimerClock(getTimerPhaseDurationSec(st.mode, 'focus')));
      }
      if (drawerBtn) {
        drawerBtn.textContent = st.running ? '⏸ Duraklat' : (isLiveOrPaused ? '▶ Devam Et' : '▶ Başlat');
      }
      const stats = computeStudyStats();
      if (drawerSummary) {
        drawerSummary.textContent = `Bugün: ${formatStudyMinutes(stats.todayFocusMins)} · ${stats.todayFocusSessions} seans${stats.streak > 0 ? ` · 🔥 ${stats.streak} gün` : ''}`;
      }

      // 3. Detay Modalı açıksa canlı güncelle
      const modal = document.getElementById('studyTimerModal');
      if (modal && modal.classList.contains('open')) {
        renderStudyTimerModal(stats, cfg);
      }
    }

    function renderStudyTimerModal(statsArg = null, cfgArg = null) {
      const cfg = cfgArg || ensureStudySettings();
      const stats = statsArg || computeStudyStats();
      const st = studyTimerState;
      const isStopwatch = st.mode === 'stopwatch';
      const isLiveOrPaused = st.running || st.startedAny || (isStopwatch && st.elapsedSec > 0);
      const preset = STUDY_TIMER_PRESETS[st.mode] || STUDY_TIMER_PRESETS.pomodoro;

      const phaseBadge = document.getElementById('stModalPhaseBadge');
      if (phaseBadge) {
        phaseBadge.classList.toggle('is-break', !isStopwatch && st.phase === 'break');
        if (isStopwatch) {
          phaseBadge.textContent = `⏱ İleri Sayım${st.running ? ' · Aktif' : (isLiveOrPaused ? ' · Duraklatıldı' : '')}`;
        } else {
          phaseBadge.textContent = st.phase === 'break'
            ? `☕ Mola Zamanı (${preset.short})`
            : `${preset.icon} Odak Oturumu (${preset.short})`;
        }
      }

      const activeNoteEl = document.getElementById('stModalActiveNote');
      if (activeNoteEl) {
        const note = typeof getActiveNote === 'function' ? getActiveNote() : null;
        activeNoteEl.textContent = note?.title ? `📘 ${note.title}` : '📘 Genel Çalışma';
      }

      const clockEl = document.getElementById('stModalClock');
      if (clockEl) clockEl.textContent = formatTimerClock(getCurrentTimerDisplaySec());

      const toggleBtn = document.getElementById('stModalToggleBtn');
      if (toggleBtn) toggleBtn.textContent = st.running ? '⏸ Duraklat' : (isLiveOrPaused ? '▶ Devam Et' : '▶ Başlat');

      const finishBtn = document.getElementById('stModalFinishBtn');
      if (finishBtn) finishBtn.style.display = isLiveOrPaused ? 'inline-flex' : 'none';

      const phaseBtn = document.getElementById('stModalPhaseSwitchBtn');
      if (phaseBtn) {
        phaseBtn.style.display = isStopwatch ? 'none' : 'inline-flex';
        phaseBtn.textContent = st.phase === 'break' ? '⏭ Odağa Geç' : '⏭ Molaya Geç';
      }

      document.querySelectorAll('#stModeGrid .st-mode-chip').forEach(ch => {
        ch.classList.toggle('active', ch.dataset.mode === st.mode);
      });

      const customRow = document.getElementById('stCustomRow');
      if (customRow) customRow.style.display = st.mode === 'custom' ? 'grid' : 'none';
      const customF = document.getElementById('stCustomFocusInput');
      const customB = document.getElementById('stCustomBreakInput');
      if (customF && document.activeElement !== customF) customF.value = String(cfg.customFocusMins);
      if (customB && document.activeElement !== customB) customB.value = String(cfg.customBreakMins);

      const autoWrap = document.getElementById('stAutoSwitchWrap');
      if (autoWrap) autoWrap.style.display = isStopwatch ? 'none' : 'flex';
      const autoChk = document.getElementById('stAutoSwitchChk');
      if (autoChk) autoChk.checked = cfg.autoSwitch !== false;

      const kpiMins = document.getElementById('stKpiTodayMins');
      const kpiSess = document.getElementById('stKpiTodaySessions');
      const kpiStreak = document.getElementById('stKpiStreak');
      if (kpiMins) kpiMins.textContent = formatStudyMinutes(stats.todayFocusMins);
      if (kpiSess) kpiSess.textContent = String(stats.todayFocusSessions);
      if (kpiStreak) kpiStreak.textContent = stats.streak > 0 ? `🔥 ${stats.streak} gün` : '0 gün';

      const weekEl = document.getElementById('stWeekTable');
      if (weekEl) {
        weekEl.innerHTML = stats.last7.map(day => {
          const pct = day.focusMins > 0 ? Math.max(6, Math.min(100, Math.round((day.focusMins / stats.maxDayMins) * 100))) : 0;
          return `
            <div class="st-week-row">
              <span class="st-week-day ${day.isToday ? 'is-today' : ''}">${escapeHtml(day.label)}</span>
              <div class="st-week-bar-track"><div class="st-week-bar-fill" style="width:${pct}%"></div></div>
              <span class="st-week-nums">${day.focusMins} dk${day.breakMins > 0 ? ` <small>/ ${day.breakMins}m</small>` : ''}</span>
            </div>
          `;
        }).join('');
      }

      const histEl = document.getElementById('stHistoryList');
      if (histEl) {
        if (!stats.recent.length) {
          histEl.innerHTML = `<div style="font-size:12px;color:var(--text-muted);text-align:center;padding:10px 4px;">Henüz kaydedilmiş çalışma seansı yok. Bir Pomodoro tamamlayın veya kronometrede en az 1 dk çalışıp kaydedin.</div>`;
        } else {
          histEl.innerHTML = stats.recent.map(item => {
            const dt = new Date(item.ts);
            const timeStr = dt.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
            const dateStr = dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
            const pInfo = STUDY_TIMER_PRESETS[item.mode] || STUDY_TIMER_PRESETS.pomodoro;
            const isBrk = item.type === 'break';
            const badge = isBrk ? '☕ Mola' : `${pInfo.icon} ${pInfo.short}`;
            return `
              <div class="st-history-item">
                <div class="st-history-left">
                  <span class="st-history-title">${escapeHtml(item.noteTitle || 'Genel Çalışma')}</span>
                  <span class="st-history-meta">${dateStr} · ${timeStr} · ${badge}</span>
                </div>
                <span class="st-history-mins ${isBrk ? 'is-break' : ''}">+${item.mins} dk</span>
              </div>
            `;
          }).join('');
        }
      }
    }

    function openStudyTimerModal(event) {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      closeMobileDrawers();
      const modal = document.getElementById('studyTimerModal');
      if (!modal) return;
      modal.classList.add('open');
      if (typeof syncOverlayUiFlags === 'function') syncOverlayUiFlags();
      renderStudyTimerModal();
    }

    function stopStudyIntervalOnly() {
      if (studyInterval) {
        clearInterval(studyInterval);
        studyInterval = null;
      }
      studyTimerState.running = false;
    }

    function handleCountdownPhaseComplete() {
      const cfg = ensureStudySettings();
      const finishedPhase = studyTimerState.phase;
      const plannedMins = Math.max(1, Math.round(getTimerPhaseDurationSec(studyTimerState.mode, finishedPhase) / 60));

      recordStudySession(finishedPhase, studyTimerState.mode, plannedMins);
      playStudyTimerChime(finishedPhase);

      const nextPhase = finishedPhase === 'focus' ? 'break' : 'focus';
      studyTimerState.phase = nextPhase;
      studyTimerState.elapsedSec = 0;
      studyTimerState.remainingSec = getTimerPhaseDurationSec(studyTimerState.mode, nextPhase);
      studyTimerState.lastTickMs = Date.now();

      if (cfg.autoSwitch) {
        studyTimerState.startedAny = true;
        showStudioToast(
          finishedPhase === 'focus'
            ? `🍅 ${plannedMins} dk odak tamamlandı! ☕ Mola başladı.`
            : `☕ ${plannedMins} dk mola bitti! 🍅 Yeni odak başladı.`,
          '📊 İstatistik',
          () => openStudyTimerModal(),
          4500
        );
      } else {
        stopStudyIntervalOnly();
        studyTimerState.startedAny = true;
        showStudioToast(
          finishedPhase === 'focus'
            ? `🍅 ${plannedMins} dk odak kaydedildi! Molayı başlatmaya hazır.`
            : `☕ ${plannedMins} dk mola bitti! Yeni odağa hazır.`,
          '▶ Başlat',
          () => toggleStudyTimer(),
          5000
        );
      }
      renderStudyTimerUI();
    }

    function tickStudyTimer() {
      if (!studyTimerState.running) return;
      const now = Date.now();
      const deltaSec = Math.max(1, Math.floor((now - (studyTimerState.lastTickMs || now)) / 1000));
      studyTimerState.lastTickMs = now;

      if (studyTimerState.mode === 'stopwatch') {
        studyTimerState.elapsedSec += deltaSec;
        studySeconds = studyTimerState.elapsedSec;
        renderStudyTimerUI();
        return;
      }

      studyTimerState.elapsedSec += deltaSec;
      studyTimerState.remainingSec = Math.max(0, studyTimerState.remainingSec - deltaSec);
      studySeconds = studyTimerState.elapsedSec;
      if (studyTimerState.remainingSec <= 0) {
        handleCountdownPhaseComplete();
      } else {
        renderStudyTimerUI();
      }
    }

    function toggleStudyTimer() {
      ensureStudySettings();
      if (studyTimerState.running) {
        stopStudyIntervalOnly();
        renderStudyTimerUI();
        return;
      }
      if (!studyTimerState.startedAny && studyTimerState.mode !== 'stopwatch') {
        studyTimerState.remainingSec = getTimerPhaseDurationSec(studyTimerState.mode, studyTimerState.phase);
      }
      studyTimerState.running = true;
      studyTimerState.startedAny = true;
      studyTimerState.lastTickMs = Date.now();
      if (studyInterval) clearInterval(studyInterval);
      studyInterval = setInterval(tickStudyTimer, 1000);
      renderStudyTimerUI();
    }

    function finishAndSaveStudySession() {
      const wasElapsed = studyTimerState.elapsedSec;
      const type = studyTimerState.mode === 'stopwatch' ? 'focus' : studyTimerState.phase;
      const mode = studyTimerState.mode;
      stopStudyIntervalOnly();

      let saved = false;
      if (wasElapsed >= 60) {
        const mins = Math.max(1, Math.round(wasElapsed / 60));
        saved = recordStudySession(type, mode, mins);
        if (saved) {
          showStudioToast(`✅ ${mins} dk ${type === 'break' ? 'mola' : 'odak'} seansı kaydedildi.`, null, null, 3000);
        }
      } else {
        showStudioToast('ℹ️ Seans kaydı için en az 1 dakika çalışma gerekir.', null, null, 2600);
      }

      studyTimerState.phase = 'focus';
      studyTimerState.startedAny = false;
      studyTimerState.elapsedSec = 0;
      studyTimerState.remainingSec = getTimerPhaseDurationSec(studyTimerState.mode, 'focus');
      studySeconds = 0;
      renderStudyTimerUI();
    }

    function resetStudyTimer() {
      const wasElapsed = studyTimerState.elapsedSec;
      const wasMode = studyTimerState.mode;
      const wasPhase = studyTimerState.phase;
      stopStudyIntervalOnly();

      if (wasMode === 'stopwatch' && wasElapsed >= 60) {
        const mins = Math.max(1, Math.round(wasElapsed / 60));
        if (recordStudySession('focus', 'stopwatch', mins)) {
          showStudioToast(`✅ Kronometre sıfırlandı ve ${mins} dk çalışma kaydedildi.`, null, null, 3200);
        }
      } else if (wasMode !== 'stopwatch' && wasPhase === 'focus' && wasElapsed >= 60) {
        const mins = Math.max(1, Math.round(wasElapsed / 60));
        if (recordStudySession('focus', wasMode, mins)) {
          showStudioToast(`✅ Sayaç sıfırlandı ve tamamlanan ${mins} dk odak kaydedildi.`, null, null, 3200);
        }
      }

      studyTimerState.phase = 'focus';
      studyTimerState.startedAny = false;
      studyTimerState.elapsedSec = 0;
      studyTimerState.remainingSec = getTimerPhaseDurationSec(studyTimerState.mode, 'focus');
      studySeconds = 0;
      renderStudyTimerUI();
    }

    function selectStudyTimerMode(mode) {
      if (!STUDY_TIMER_PRESETS[mode]) return;
      const cfg = ensureStudySettings();
      stopStudyIntervalOnly();
      cfg.mode = mode;
      studyTimerState.mode = mode;
      studyTimerState.phase = 'focus';
      studyTimerState.startedAny = false;
      studyTimerState.elapsedSec = 0;
      studyTimerState.remainingSec = getTimerPhaseDurationSec(mode, 'focus');
      studySeconds = 0;
      saveDatabase();
      renderStudyTimerUI();
    }

    function updateCustomTimerMinutes() {
      const cfg = ensureStudySettings();
      const fInp = document.getElementById('stCustomFocusInput');
      const bInp = document.getElementById('stCustomBreakInput');
      cfg.customFocusMins = Math.min(180, Math.max(1, Number(fInp?.value || 25)));
      cfg.customBreakMins = Math.min(60, Math.max(1, Number(bInp?.value || 5)));
      if (fInp) fInp.value = String(cfg.customFocusMins);
      if (bInp) bInp.value = String(cfg.customBreakMins);
      if (studyTimerState.mode === 'custom' && !studyTimerState.running) {
        studyTimerState.startedAny = false;
        studyTimerState.elapsedSec = 0;
        studyTimerState.remainingSec = getTimerPhaseDurationSec('custom', studyTimerState.phase);
      }
      saveDatabase();
      renderStudyTimerUI();
    }

    function toggleStudyAutoSwitch(checked) {
      const cfg = ensureStudySettings();
      cfg.autoSwitch = Boolean(checked);
      saveDatabase();
    }

    function switchStudyTimerPhase(forcePhase = null) {
      if (studyTimerState.mode === 'stopwatch') return;
      const wasRunning = studyTimerState.running;
      stopStudyIntervalOnly();
      studyTimerState.phase = forcePhase || (studyTimerState.phase === 'focus' ? 'break' : 'focus');
      studyTimerState.elapsedSec = 0;
      studyTimerState.remainingSec = getTimerPhaseDurationSec(studyTimerState.mode, studyTimerState.phase);
      studyTimerState.startedAny = wasRunning;
      studySeconds = 0;
      if (wasRunning) {
        studyTimerState.running = true;
        studyTimerState.lastTickMs = Date.now();
        studyInterval = setInterval(tickStudyTimer, 1000);
      }
      renderStudyTimerUI();
    }

    function clearStudyLogConfirm(event) {
      openContextualConfirm(
        'Kaydedilmiş tüm çalışma ve mola seansları silinsin mi?',
        {
          confirmText: 'Temizle',
          danger: true,
          anchorEl: event?.currentTarget || null,
          onConfirm: () => {
            ensureStudySettings();
            db.settings.studyLog = [];
            saveDatabase();
            renderStudyTimerUI();
            showStudioToast('🗑 Çalışma geçmişi temizlendi.', null, null, 2400);
          }
        }
      );
    }

    window.openStudyTimerModal = openStudyTimerModal;
    window.toggleStudyTimer = toggleStudyTimer;
    window.resetStudyTimer = resetStudyTimer;
    window.finishAndSaveStudySession = finishAndSaveStudySession;
    window.selectStudyTimerMode = selectStudyTimerMode;
    window.updateCustomTimerMinutes = updateCustomTimerMinutes;
    window.toggleStudyAutoSwitch = toggleStudyAutoSwitch;
    window.switchStudyTimerPhase = switchStudyTimerPhase;
    window.clearStudyLogConfirm = clearStudyLogConfirm;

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


    /* Görsel Viewport (Sanal Klavye + İki Parmak Zoom Yüksekliği — Yalnızca Dokunmatik/Mobil) */
    (function initVisualViewportMetrics() {
      const vv = window.visualViewport;
      if (!vv) return;
      let vvRaf = 0;
      let lastVvH = -1;
      let lastVvKb = -1;
      const isTouchOrMobile = () => document.body.classList.contains('touch-ui') || document.body.classList.contains('is-mobile-ui');
      const syncVv = () => {
        vvRaf = 0;
        if (!isTouchOrMobile()) {
          if (lastVvH !== -1 || lastVvKb !== -1) {
            document.documentElement.style.removeProperty('--vv-kb');
            document.documentElement.style.removeProperty('--vv-h');
            lastVvH = -1;
            lastVvKb = -1;
          }
          return;
        }
        const nextKb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        const nextH = Math.round(vv.height);
        if (lastVvKb === -1 || Math.abs(nextKb - lastVvKb) >= 2) {
          lastVvKb = nextKb;
          document.documentElement.style.setProperty('--vv-kb', nextKb + 'px');
        }
        if (lastVvH === -1 || Math.abs(nextH - lastVvH) >= 2) {
          lastVvH = nextH;
          document.documentElement.style.setProperty('--vv-h', nextH + 'px');
        }
      };
      const scheduleVv = () => {
        if (!isTouchOrMobile()) return;
        if (!vvRaf) vvRaf = requestAnimationFrame(syncVv);
      };
      vv.addEventListener('resize', scheduleVv, { passive: true });
      vv.addEventListener('scroll', scheduleVv, { passive: true });
      syncVv();
    })();

    /* Sanal Klavye & Odak Durumu Algılama (Mobilde Alt Bar Çakışmasını Önler) */
    document.addEventListener('focusin', (e) => {
      if (window.innerWidth <= TABLET_MAX_W && (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))) {
        if (e.target.isContentEditable && ((isReadMode() && !editingBlockId) || keyboardLocked)) return;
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

    /* Mobil & Tablet Çekmece & Overlay Gizleme Kontrolü */
    function syncOverlayUiFlags() {
      const isMobile = isMobileUI();
      const isTablet = window.innerWidth <= TABLET_MAX_W;
      const shell = document.getElementById('appShell');
      const wrap = document.getElementById('workspaceWrap');
      const sbOpen = Boolean(shell && !shell.classList.contains('sidebar-collapsed'));
      const rdOpen = Boolean(wrap && !wrap.classList.contains('right-collapsed'));
      const drawerOverlayOpen = (isSidebarOverlay() && sbOpen) || ((isMobile || isTablet) && rdOpen);
      const anyModalOpen = Boolean(document.querySelector('.modal-backdrop.open'));

      document.body.classList.toggle('any-drawer-open', drawerOverlayOpen);
      document.body.classList.toggle('any-modal-open', anyModalOpen);

      const bd = document.getElementById('drawerBackdrop');
      if (bd) bd.classList.toggle('visible', drawerOverlayOpen);
      if (drawerOverlayOpen || anyModalOpen) {
        closeScrollNavJumpMenu();
      }
    }

    function updateDrawerBackdrop() {
      syncOverlayUiFlags();
    }

    function closeMobileDrawers(event) {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      if (isSidebarOverlay()) document.getElementById('appShell')?.classList.add('sidebar-collapsed');
      if (isMobileUI() || window.innerWidth <= TABLET_MAX_W) document.getElementById('workspaceWrap')?.classList.add('right-collapsed');
      updateDrawerBackdrop();
    }

    function toggleSidebar(event) {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      const shell = document.getElementById('appShell');
      if (!shell) return;
      shell.classList.toggle('sidebar-collapsed');
      if (!shell.classList.contains('sidebar-collapsed')) {
        closeScrollNavJumpMenu();
        if (typeof hideSelectionPopover === 'function') hideSelectionPopover(false);
      }
      if (isSidebarOverlay() && !shell.classList.contains('sidebar-collapsed')) {
        document.getElementById('workspaceWrap')?.classList.add('right-collapsed');
      }
      updateDrawerBackdrop();
    }

    function toggleRightDrawer(event) {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      const wrap = document.getElementById('workspaceWrap');
      if (!wrap) return;
      const willOpen = wrap.classList.contains('right-collapsed');
      wrap.classList.toggle('right-collapsed', !willOpen);
      if (willOpen && (isSidebarOverlay() || isMobileUI())) {
        document.getElementById('appShell')?.classList.add('sidebar-collapsed');
      }
      if (willOpen) {
        syncDeviceDefaultFolderSelect();
        updatePowerSyncBadgeUI();
        closeScrollNavJumpMenu();
        if (typeof hideSelectionPopover === 'function') hideSelectionPopover(false);
        else {
          const selPop = document.getElementById('selectionPopover');
          if (selPop) selPop.style.display = 'none';
        }
      }
      if (typeof renderRightDrawer === 'function') renderRightDrawer();
      updateDrawerBackdrop();
    }

    function openBackupModal() {
      document.getElementById('backupModal').classList.add('open');
      syncOverlayUiFlags();
      syncDeviceLabelInputs();
      refreshCloudSnapshotsUI();
      refreshOwnerCloudTrashUI();
    }
    function closeModal(id) {
      document.getElementById(id)?.classList.remove('open');
      syncOverlayUiFlags();
    }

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

    /* ==========================================================================
       SAĞ ALT BUZLU CAM HIZLI GEZİNME & KART ATLAMA KAPSÜLÜ (▲ | #aktif/toplam | ▼)
       ========================================================================== */
    let _scrollNavRafId = 0;
    let _scrollNavBound = false;
    let _scrollNavLastLabel = '';
    let _scrollNavIdleTimer = null;
    let _scrollNavMenuFilter = 'all';

    function closeScrollNavJumpMenu() {
      const menu = document.getElementById('scrollNavJumpMenu');
      if (menu) menu.classList.remove('open');
      document.body.classList.remove('scroll-nav-menu-open');
    }

    function getActiveEditorScroller() {
      const edScroll = document.getElementById('editorScroll');
      if (edScroll && (edScroll.scrollHeight - edScroll.clientHeight > 4)) return edScroll;
      const mainStage = document.querySelector('.main-stage');
      if (mainStage && (mainStage.scrollHeight - mainStage.clientHeight > 4)) return mainStage;
      return document.scrollingElement || document.documentElement;
    }

    function scrollEditorToEdge(edge, event) {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      closeScrollNavJumpMenu();
      const scroller = getActiveEditorScroller();
      if (!scroller) return;
      const targetTop = edge === 'bottom' ? scroller.scrollHeight : 0;
      if (scroller === document.scrollingElement || scroller === document.documentElement || scroller === document.body) {
        window.scrollTo({ top: targetTop, behavior: 'smooth' });
      } else {
        scroller.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
    }

    function jumpToCardFromCapsule(targetId) {
      closeScrollNavJumpMenu();
      if (targetId === '__progress__') {
        if (typeof scrollToNoteProgress === 'function') scrollToNoteProgress();
        return;
      }
      if (typeof scrollToBlock === 'function') scrollToBlock(targetId);
    }

    function getVisibleEditorRows() {
      const container = document.getElementById('editorContainer');
      if (!container) return [];
      return [...container.querySelectorAll(':scope > .block-row:not(.filtered-out)')];
    }

    function getBlockPinColorsSet(blk) {
      const set = new Set();
      if (!blk) return set;
      if (['red', 'yellow', 'purple'].includes(blk.pin)) set.add(blk.pin);
      const html = blk.html || '';
      if (/data-(?:inline|box)-pin=["']red["']/i.test(html)) set.add('red');
      if (/data-(?:inline|box)-pin=["']yellow["']/i.test(html)) set.add('yellow');
      if (/data-(?:inline|box)-pin=["']purple["']/i.test(html)) set.add('purple');
      return set;
    }

    function computeActiveCardIndex(edScroll, rows) {
      if (!rows.length) return -1;
      const scroller = edScroll || getActiveEditorScroller();
      if (!scroller) return 0;
      const isDoc = (scroller === document.scrollingElement || scroller === document.documentElement || scroller === document.body);
      const scrollTop = isDoc ? (window.scrollY || scroller.scrollTop) : scroller.scrollTop;
      const clientH = isDoc ? window.innerHeight : scroller.clientHeight;
      if (scroller.scrollHeight - (scrollTop + clientH) <= 24 && scrollTop > 0) {
        return rows.length - 1;
      }
      const refTop = (isDoc ? 56 : scroller.getBoundingClientRect().top) + 96;
      let activeIdx = 0;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].getBoundingClientRect().top <= refTop) activeIdx = i;
        else break;
      }
      return activeIdx;
    }

    function updateScrollProgressVar(capsule, scrollerArg = null) {
      if (!capsule) return;
      const scroller = scrollerArg || getActiveEditorScroller();
      if (!scroller) return;
      const isDoc = (scroller === document.scrollingElement || scroller === document.documentElement || scroller === document.body);
      const scrollTop = isDoc ? (window.scrollY || scroller.scrollTop) : scroller.scrollTop;
      const clientH = isDoc ? window.innerHeight : scroller.clientHeight;
      const maxScroll = Math.max(0, scroller.scrollHeight - clientH);
      const pct = maxScroll > 2 ? Math.min(100, Math.max(0, Math.round((scrollTop / maxScroll) * 100))) : 0;
      capsule.style.setProperty('--scroll-pct', pct + '%');
    }

    function bindScrollNavListenerIfNeeded() {
      if (_scrollNavBound) return;
      const edScroll = document.getElementById('editorScroll');
      if (!edScroll) return;
      _scrollNavBound = true;
      const onAnyScroll = () => {
        const cap = document.getElementById('scrollTopFab');
        if (cap) {
          cap.classList.add('is-scrolling');
          if (_scrollNavIdleTimer) clearTimeout(_scrollNavIdleTimer);
          _scrollNavIdleTimer = setTimeout(() => cap.classList.remove('is-scrolling'), 900);
        }
        if (_scrollNavRafId) return;
        _scrollNavRafId = requestAnimationFrame(() => {
          _scrollNavRafId = 0;
          updateScrollNavActiveCard(false);
        });
      };
      edScroll.addEventListener('scroll', onAnyScroll, { passive: true });
      window.addEventListener('scroll', onAnyScroll, { passive: true });
      document.addEventListener('click', (e) => {
        if (!e.target || !e.target.closest || !e.target.closest('#scrollTopFab, #scrollNavJumpMenu')) {
          closeScrollNavJumpMenu();
        }
      });
    }

    function updateScrollNavActiveCard(closeMenu = false) {
      bindScrollNavListenerIfNeeded();
      if (closeMenu) closeScrollNavJumpMenu();
      const capsule = document.getElementById('scrollTopFab');
      const counterBtn = document.getElementById('scrollNavCounterBtn');
      const edScroll = document.getElementById('editorScroll');
      if (!capsule || !counterBtn) return;

      updateScrollProgressVar(capsule, edScroll);
      const rows = getVisibleEditorRows();
      const total = rows.length;
      capsule.classList.toggle('nav-active', total >= 2);
      if (total === 0) {
        if (_scrollNavLastLabel !== '#00/00') {
          counterBtn.textContent = '#00/00';
          _scrollNavLastLabel = '#00/00';
        }
        closeScrollNavJumpMenu();
        return;
      }
      const activeIdx = Math.max(0, computeActiveCardIndex(edScroll, rows));
      const pad = (n) => String(n).padStart(2, '0');
      const label = `#${pad(activeIdx + 1)}/${pad(total)}`;
      if (label !== _scrollNavLastLabel) {
        counterBtn.textContent = label;
        _scrollNavLastLabel = label;
      }
    }

    function setScrollNavMenuFilter(filter, event) {
      if (event) {
        if (typeof event.preventDefault === 'function') event.preventDefault();
        if (typeof event.stopPropagation === 'function') event.stopPropagation();
      }
      _scrollNavMenuFilter = ['all', 'red', 'yellow', 'purple'].includes(filter) ? filter : 'all';
      renderScrollNavJumpMenuContent();
    }

    function renderScrollNavJumpMenuContent() {
      const menu = document.getElementById('scrollNavJumpMenu');
      const note = typeof getActiveNote === 'function' ? getActiveNote() : null;
      const rows = getVisibleEditorRows();
      if (!menu || !note || !rows.length) return;

      const edScroll = document.getElementById('editorScroll');
      const activeIdx = Math.max(0, computeActiveCardIndex(edScroll, rows));
      const activeRowId = rows[activeIdx]?.id?.replace(/^row_/, '') || '';
      const blockMap = new Map((note.blocks || []).map((b, i) => [b.id, { blk: b, origIdx: i }]));

      const hasProgress = Boolean(note.progressBlockId && blockMap.has(note.progressBlockId));
      let cRed = 0, cYellow = 0, cPurple = 0;
      const rowEntries = [];
      rows.forEach((row) => {
        const blkId = row.id ? row.id.replace(/^row_/, '') : '';
        const entry = blockMap.get(blkId);
        if (!entry) return;
        const pinSet = getBlockPinColorsSet(entry.blk);
        if (pinSet.has('red')) cRed++;
        if (pinSet.has('yellow')) cYellow++;
        if (pinSet.has('purple')) cPurple++;
        rowEntries.push({ blkId, entry, pinSet });
      });

      const filterBarHtml = `
        <div class="scroll-nav-filter-bar">
          <button type="button" class="scroll-nav-filter-chip ${_scrollNavMenuFilter === 'all' ? 'active' : ''}" onclick="setScrollNavMenuFilter('all', event)">Tümü (${rowEntries.length})</button>
          ${hasProgress ? `<button type="button" class="scroll-nav-filter-chip is-progress-chip" onclick="jumpToCardFromCapsule('__progress__')" title="Kaldığım yere git">🚩 Kaldığım</button>` : ''}
          <button type="button" class="scroll-nav-filter-chip ${_scrollNavMenuFilter === 'red' ? 'active' : ''}" onclick="setScrollNavMenuFilter('red', event)" title="Anlamadım">🔴 ${cRed}</button>
          <button type="button" class="scroll-nav-filter-chip ${_scrollNavMenuFilter === 'yellow' ? 'active' : ''}" onclick="setScrollNavMenuFilter('yellow', event)" title="Tekrar Bak">🟡 ${cYellow}</button>
          <button type="button" class="scroll-nav-filter-chip ${_scrollNavMenuFilter === 'purple' ? 'active' : ''}" onclick="setScrollNavMenuFilter('purple', event)" title="Önemli">🟣 ${cPurple}</button>
        </div>
      `;

      const filtered = _scrollNavMenuFilter === 'all'
        ? rowEntries
        : rowEntries.filter(r => r.pinSet.has(_scrollNavMenuFilter));

      const items = [];
      if (!filtered.length) {
        items.push(`<div style="font-size:12px;color:var(--text-muted);text-align:center;padding:12px 6px;">Bu renkte etiketli kart veya kutu bulunmuyor.</div>`);
      } else {
        filtered.forEach(({ blkId, entry, pinSet }) => {
          const num = '#' + String(entry.origIdx + 1).padStart(2, '0');
          const rawText = stripHtml(entry.blk.html || '');
          const preview = rawText
            ? (rawText.length > 38 ? rawText.slice(0, 38) + '…' : rawText)
            : (/<img\b/i.test(entry.blk.html || '') ? '(Görsel)' : '(Boş kart)');
          const isActive = blkId === activeRowId;
          const pinDots = `${pinSet.has('red') ? '🔴' : ''}${pinSet.has('yellow') ? '🟡' : ''}${pinSet.has('purple') ? '🟣' : ''}`;
          items.push(`
            <button type="button" class="scroll-nav-jump-item ${isActive ? 'active' : ''}" onclick="jumpToCardFromCapsule('${escapeAttr(blkId)}')">
              <span class="jump-num">${num}</span>
              <span class="jump-txt">${escapeHtml(preview)}</span>
              ${pinDots ? `<span class="jump-pins">${pinDots}</span>` : ''}
            </button>
          `);
        });
      }

      menu.innerHTML = filterBarHtml + items.join('');
    }

    function toggleScrollNavJumpMenu(event) {
      if (event) {
        if (typeof event.preventDefault === 'function') event.preventDefault();
        if (typeof event.stopPropagation === 'function') event.stopPropagation();
      }
      bindScrollNavListenerIfNeeded();
      const menu = document.getElementById('scrollNavJumpMenu');
      if (!menu) return;
      if (menu.classList.contains('open')) {
        closeScrollNavJumpMenu();
        return;
      }
      const note = typeof getActiveNote === 'function' ? getActiveNote() : null;
      const rows = getVisibleEditorRows();
      if (!note || !rows.length) return;

      _scrollNavMenuFilter = 'all';
      renderScrollNavJumpMenuContent();
      menu.classList.add('open');
      document.body.classList.add('scroll-nav-menu-open');
      const activeEl = menu.querySelector('.scroll-nav-jump-item.active');
      if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
    }
    window.scrollEditorToEdge = scrollEditorToEdge;
    window.toggleScrollNavJumpMenu = toggleScrollNavJumpMenu;
    window.setScrollNavMenuFilter = setScrollNavMenuFilter;
    window.jumpToCardFromCapsule = jumpToCardFromCapsule;
    window.closeScrollNavJumpMenu = closeScrollNavJumpMenu;
    window.syncOverlayUiFlags = syncOverlayUiFlags;

    function renderAll() { renderSidebar(); decorateConflictBadgesInSidebar(); syncDeviceDefaultFolderSelect(); renderEditor(); }

