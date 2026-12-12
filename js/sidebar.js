    /* ==========================================================================
       SOL PANEL KÜTÜPHANE, ANA/ALT KLASÖRLER & HIZLI NOTLAR
       ========================================================================== */
    function setLibraryView(view) {
      libraryView = view;
      document.getElementById('navAllNotes').classList.toggle('active', view === 'all');
      document.getElementById('navPinnedNotes').classList.toggle('active', view === 'pinned');
      document.getElementById('navQuickNotes').classList.toggle('active', view === 'quick');
      renderSidebar();
    }

    function sortItems(list) {
      const mode = document.getElementById('sortSelect')?.value || db.settings?.sortMode || 'updated';
      return [...list].sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
        if (mode === 'manual') {
          const oa = typeof a.order === 'number' ? a.order : db.notes.indexOf(a);
          const ob = typeof b.order === 'number' ? b.order : db.notes.indexOf(b);
          if (oa !== ob) return oa - ob;
          return (b.updatedAt || 0) - (a.updatedAt || 0);
        }
        if (mode === 'alpha') return (a.title || a.name || '').localeCompare(b.title || b.name || '', 'tr');
        if (mode === 'created') return (b.createdAt || 0) - (a.createdAt || 0);
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
    }

    function getNextAutoNoteTitle() {
      let maxNum = 0;
      db.notes.forEach(n => {
        const m = String(n.title || '').trim().match(/^Yeni Not\s+(\d+)$/i);
        if (m) {
          const num = parseInt(m[1], 10);
          if (num > maxNum) maxNum = num;
        }
      });
      return `Yeni Not ${maxNum + 1}`;
    }

    function getNextAutoFolderName(parentId = null) {
      const siblings = db.folders.filter(f => (f.parentId || null) === (parentId || null));
      const names = new Set(siblings.map(f => String(f.name || '').trim().toLowerCase()));
      if (!names.has('yeni klasör')) return 'Yeni Klasör';
      let idx = 2;
      while (names.has(`yeni klasör ${idx}`)) idx++;
      return `Yeni Klasör ${idx}`;
    }

    function isFolderDescendant(folderId, potentialAncestorId) {
      let cur = db.folders.find(f => f.id === folderId);
      const visited = new Set();
      while (cur && cur.parentId && !visited.has(cur.id)) {
        if (cur.parentId === potentialAncestorId) return true;
        visited.add(cur.id);
        cur = db.folders.find(f => f.id === cur.parentId);
      }
      return false;
    }

    function toggleLibrarySectionCollapse(event) {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      librarySectionCollapsed = !librarySectionCollapsed;
      renderSidebar();
    }

    function toggleFooterSectionCollapse(event) {
      if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
      footerSectionCollapsed = !footerSectionCollapsed;
      renderSidebar();
      if (!footerSectionCollapsed) {
        requestAnimationFrame(() => document.getElementById('sbFooterBody')?.scrollIntoView({ block: 'nearest' }));
      }
    }

    let _sbMenuScrollBound = false;
    function ensureSidebarMenuCloseBindings() {
      if (_sbMenuScrollBound) return;
      _sbMenuScrollBound = true;
      const treeEl = document.getElementById('sidebarTree');
      if (treeEl) {
        treeEl.addEventListener('scroll', () => {
          if (openSidebarMenuId) closeAllSidebarMenus();
        }, { passive: true });
      }
      window.addEventListener('resize', () => {
        if (openSidebarMenuId) closeAllSidebarMenus();
      }, { passive: true });
    }

    function toggleSidebarItemMenu(e, menuKey) {
      if (e) {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
      }
      if (folderSingleClickTimer) {
        clearTimeout(folderSingleClickTimer);
        folderSingleClickTimer = null;
      }
      const wasOpen = openSidebarMenuId === menuKey;
      closeAllSidebarMenus();
      if (wasOpen) return;
      ensureSidebarMenuCloseBindings();
      openSidebarMenuId = menuKey;
      const el = document.getElementById('sbMenu_' + menuKey);
      if (!el) return;
      const row = el.closest('.folder-header, .note-item');
      if (row) row.classList.add('sb-menu-active');
      el.classList.add('open');
      const trigger = (e && e.currentTarget && typeof e.currentTarget.getBoundingClientRect === 'function')
        ? e.currentTarget
        : (el.previousElementSibling || el.parentElement);
      if (trigger && typeof trigger.getBoundingClientRect === 'function') {
        const tRect = trigger.getBoundingClientRect();
        const pad = 8;
        const vw = window.innerWidth || document.documentElement.clientWidth || 360;
        const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 640;
        el.style.position = 'fixed';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.maxHeight = Math.max(140, vh - pad * 2) + 'px';
        el.style.overflowY = 'auto';
        el.style.left = '0px';
        el.style.top = '0px';
        const mRect = el.getBoundingClientRect();
        const menuW = mRect.width || 210;
        const menuH = mRect.height || 220;
        let left = tRect.right - menuW;
        if (left < pad) left = Math.min(tRect.left, vw - menuW - pad);
        left = Math.max(pad, Math.min(left, vw - menuW - pad));
        let top = tRect.bottom + 4;
        if (top + menuH > vh - pad) {
          const aboveTop = tRect.top - menuH - 4;
          if (aboveTop >= pad) {
            top = aboveTop;
            el.classList.add('open-up');
          } else {
            top = Math.max(pad, vh - menuH - pad);
          }
        }
        el.style.left = Math.round(left) + 'px';
        el.style.top = Math.round(top) + 'px';
      }
    }

    function closeAllSidebarMenus() {
      openSidebarMenuId = null;
      document.querySelectorAll('.sb-dropdown-menu.open').forEach(m => {
        m.classList.remove('open', 'open-up');
        m.style.position = '';
        m.style.left = '';
        m.style.top = '';
        m.style.right = '';
        m.style.bottom = '';
        m.style.maxHeight = '';
        m.style.overflowY = '';
      });
      document.querySelectorAll('.sb-menu-active').forEach(r => r.classList.remove('sb-menu-active'));
    }

    function exportSpecificNoteHtml(noteId) {
      const note = db.notes.find(n => n.id === noteId);
      if (!note) return;
      const dateStr = new Date().toISOString().slice(0, 10);
      const safeFile = (note.title || 'Ders_Notu').replace(/[^\w\s-ğüşıöçĞÜŞİÖÇ]/g, '').trim().replace(/\s+/g, '_') || 'Ders_Notu';
      const htmlContent = buildStandaloneNoteHtml(note);
      shareOrDownloadHtmlFile(htmlContent, `${safeFile}_${dateStr}.html`, note.title || 'Ders Notu');
    }

    function onFolderHeaderClick(e, folderId) {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      if (e.target.closest('.sb-inline-rename-wrap, .sb-inline-rename-input, .sb-inline-rename-btn, .sb-item-menu-wrap, .folder-collapse-arrow')) return;
      if (activeInlineRename && activeInlineRename.type === 'folder' && activeInlineRename.id === folderId) return;
      if (folderSingleClickTimer) clearTimeout(folderSingleClickTimer);
      folderSingleClickTimer = setTimeout(() => {
        folderSingleClickTimer = null;
        if (activeInlineRename && activeInlineRename.type === 'folder' && activeInlineRename.id === folderId) return;
        toggleFolderCollapse(folderId);
      }, 170);
    }

    function onFolderHeaderDblClick(e, folderId) {
      e.stopPropagation();
      if (e.target.closest('.folder-collapse-arrow, .sb-item-menu-wrap')) return;
      if (folderSingleClickTimer) { clearTimeout(folderSingleClickTimer); folderSingleClickTimer = null; }
      startInlineRename('folder', folderId);
    }

    function renderFolderBranch(parentId = null) {
      const folders = getSortedSiblings(parentId);

      return folders.map(folder => {
        const folderNotes = sortItems(db.notes.filter(n => !n.isQuickPool && n.folderId === folder.id));
        const subHtml = renderFolderBranch(folder.id);
        const isCurrentFolder = (activeFolderId || getActiveNote()?.folderId) === folder.id;
        return `
          <div class="folder-block ${folder.collapsed ? 'collapsed' : ''}">
            <div class="folder-header ${isCurrentFolder ? 'active-folder' : ''}" draggable="true"
                 data-inline-folder="${folder.id}"
                 ondragstart="onDragStart(event, 'folder', '${folder.id}')"
                 ondragover="onDragOver(event, 'folder', '${folder.id}')"
                 ondragleave="onDragLeave(event)"
                 ondrop="onDrop(event, 'folder', '${folder.id}')"
                 ondblclick="onFolderHeaderDblClick(event, '${folder.id}')"
                 onclick="onFolderHeaderClick(event, '${folder.id}')">
              <button type="button" class="folder-collapse-arrow" onclick="event.stopPropagation();toggleFolderCollapse('${folder.id}')" title="Klasörü Aç / Kapat">${folder.collapsed ? '▸' : '▾'}</button>
              <span class="folder-icon">${folder.pinned ? '📌' : '📁'}</span>
              <span class="sb-rename-label" style="flex:1 1 auto;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="Çift tıkla veya ••• ile adlandır">${escapeHtml(folder.name)}</span>
              <div class="sb-item-menu-wrap" onclick="event.stopPropagation()">
                <button type="button" class="mini-icon-btn" onclick="toggleSidebarItemMenu(event, 'f_${folder.id}')" title="Klasör İşlemleri">•••</button>
                <div class="sb-dropdown-menu" id="sbMenu_f_${folder.id}">
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();createNewFolder('${folder.id}')">
                    <span>📁+</span><span>Alt Klasör Aç</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();startInlineRename('folder', '${folder.id}')">
                    <span>✎</span><span>Yeniden Adlandır</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();moveFolderOrder('${folder.id}', -1)">
                    <span>⬆</span><span>Yukarı Taşı</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();moveFolderOrder('${folder.id}', 1)">
                    <span>⬇</span><span>Aşağı Taşı</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();touchMoveFolder('${folder.id}')">
                    <span>⇄</span><span>Üst Klasör / Konum Seç</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();toggleFolderPin('${folder.id}')">
                    <span>📌</span><span>${folder.pinned ? 'Sabitlemeyi Kaldır' : 'Klasörü Sabitle'}</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();exportSingleFolderZip('${folder.id}')">
                    <span>📦</span><span>ZIP Olarak İndir</span>
                  </button>
                  <div class="dropdown-sep"></div>
                  <button class="dropdown-menu-item danger" onclick="closeAllSidebarMenus();deleteFolder('${folder.id}')">
                    <span>🗑</span><span>Klasörü Sil</span>
                  </button>
                </div>
              </div>
            </div>
            <div class="folder-children">
              ${subHtml}
              ${folderNotes.map(n => `
                <div class="note-item ${n.id === db.activeNoteId ? 'active' : ''}" draggable="true"
                     data-inline-note="${n.id}"
                     ondragstart="onDragStart(event, 'note', '${n.id}')"
                     ondragover="onDragOver(event, 'note', '${n.id}')"
                     ondragleave="onDragLeave(event)"
                     ondrop="onDrop(event, 'note', '${n.id}')"
                     ondblclick="event.stopPropagation();startInlineRename('note', '${n.id}')"
                     onclick="selectNote('${n.id}')">
                  <span class="note-item-title sb-rename-label" title="Çift tıkla: doğrudan adlandır">${n.pinned ? '☆ ' : '📄 '}${escapeHtml(n.title || 'Adsız Not')}</span>
                  <div class="sb-item-menu-wrap" onclick="event.stopPropagation()">
                    <button type="button" class="mini-icon-btn" onclick="toggleSidebarItemMenu(event, 'n_${n.id}')" title="Not İşlemleri">•••</button>
                    <div class="sb-dropdown-menu" id="sbMenu_n_${n.id}">
                      <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();startInlineRename('note', '${n.id}')">
                        <span>✎</span><span>Yeniden Adlandır</span>
                      </button>
                      <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();moveNoteOrderInFolder('${n.id}', -1)">
                        <span>⬆</span><span>Yukarı Taşı</span>
                      </button>
                      <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();moveNoteOrderInFolder('${n.id}', 1)">
                        <span>⬇</span><span>Aşağı Taşı</span>
                      </button>
                      <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();toggleNotePin('${n.id}')">
                        <span>☆</span><span>${n.pinned ? 'Sabitlemeyi Kaldır' : 'Notu Sabitle'}</span>
                      </button>
                      <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();touchMoveNote('${n.id}')">
                        <span>⇄</span><span>Klasöre Taşı</span>
                      </button>
                      <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();exportSpecificNoteHtml('${n.id}')">
                        <span>📄</span><span>HTML İndir / Paylaş</span>
                      </button>
                      <div class="dropdown-sep"></div>
                      <button class="dropdown-menu-item danger" onclick="closeAllSidebarMenus();deleteNote('${n.id}')">
                        <span>🗑</span><span>Notu Sil</span>
                      </button>
                    </div>
                  </div>
                </div>
              `).join('')}
              <button class="passive-add-note-btn" onclick="event.stopPropagation();createNewNoteInFolder('${folder.id}')" title="Bu klasöre otomatik numaralı yeni not ekle">+ Yeni not ekle</button>
            </div>
          </div>
        `;
      }).join('');
    }

    function renderSidebar() {
      if (activeInlineRename && document.querySelector('.sb-inline-rename-input')) {
        deferredSidebarRender = true;
        return;
      }
      deferredSidebarRender = false;
      const tree = document.getElementById('sidebarTree');
      const allPermanent = db.notes.filter(n => !n.isQuickPool);
      const pinnedNotes = db.notes.filter(n => n.pinned);
      const quickNotes = db.notes.filter(n => n.isQuickPool);

      document.getElementById('countAllNotes').textContent = allPermanent.length;
      document.getElementById('countPinnedNotes').textContent = pinnedNotes.length;
      document.getElementById('quickCountBadge').textContent = quickNotes.length;

      const sortSel = document.getElementById('sortSelect');
      if (sortSel && db.settings?.sortMode) sortSel.value = db.settings.sortMode;

      const navList = document.getElementById('sbLibraryNavList');
      const arrow = document.getElementById('libCollapseArrow');
      if (navList) navList.classList.toggle('collapsed', librarySectionCollapsed);
      if (arrow) arrow.textContent = librarySectionCollapsed ? '▸' : '▾';

      const footerBody = document.getElementById('sbFooterBody');
      const fArrow = document.getElementById('footerCollapseArrow');
      const fStatus = document.getElementById('footerMiniStatus');
      if (footerBody) footerBody.classList.toggle('collapsed', footerSectionCollapsed);
      if (fArrow) fArrow.textContent = footerSectionCollapsed ? '▸' : '▾';
      if (fStatus) fStatus.textContent = currentUserState.isLoggedIn ? '☁️ Bağlı' : '💾 Yerel';

      const poolSwitch = document.getElementById('sidebarPoolSwitch');
      if (typeof syncDeviceDefaultFolderSelect === 'function') syncDeviceDefaultFolderSelect();
      const poolMode = typeof getSidebarPoolMode === 'function' ? getSidebarPoolMode() : 'tree';
      if (poolSwitch) {
        poolSwitch.style.display = libraryView === 'all' ? 'grid' : 'none';
        document.getElementById('sbPoolBtnTree')?.classList.toggle('active', poolMode === 'tree');
        document.getElementById('sbPoolBtnPool')?.classList.toggle('active', poolMode === 'pool');
      }

      if (libraryView === 'pinned') {
        tree.innerHTML = sortItems(pinnedNotes).map(n => `
          <div class="note-item ${n.id === db.activeNoteId ? 'active' : ''}" data-inline-note="${n.id}"
               ondblclick="event.stopPropagation();startInlineRename('note', '${n.id}')"
               onclick="selectNote('${n.id}')">
            <span class="note-item-title sb-rename-label" title="Çift tıkla: doğrudan adlandır">☆ ${escapeHtml(n.title || 'Adsız Not')}</span>
            <button class="mini-icon-btn" onclick="event.stopPropagation();toggleNotePin('${n.id}')" title="Sabitlemeyi Kaldır">✕</button>
          </div>
        `).join('') || `<div style="padding:10px;font-size:12px;color:var(--sidebar-muted);">Henüz sabitlenmiş not yok.</div>`;
        if (typeof decorateConflictBadgesInSidebar === 'function') decorateConflictBadgesInSidebar();
        return;
      }

      if (libraryView === 'quick') {
        let html = `
          <div style="background:rgba(217,232,156,0.14);border:1px solid rgba(217,232,156,0.3);border-radius:10px;padding:9px;margin-bottom:8px;font-size:11.5px;">
            <div style="font-weight:700;margin-bottom:6px;">⚡ Geçici Hızlı Not Havuzu</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;">
              <button class="folder-create-pill" onclick="createNewNote(true)">+ Hızlı Not</button>
              <button class="folder-create-pill" onclick="mergeSelectedQuickNotes()">🔗 Birleştir (${selectedQuickIds.size})</button>
            </div>
          </div>
        `;
        sortItems(quickNotes).forEach(n => {
          const checked = selectedQuickIds.has(n.id) ? 'checked' : '';
          html += `
            <div class="note-item ${n.id === db.activeNoteId ? 'active' : ''}" data-inline-note="${n.id}"
                 ondblclick="event.stopPropagation();startInlineRename('note', '${n.id}')"
                 onclick="selectNote('${n.id}')">
              <input type="checkbox" ${checked} onclick="event.stopPropagation();toggleQuickSelect('${n.id}')" />
              <span class="note-item-title sb-rename-label" title="Çift tıkla: doğrudan adlandır">${escapeHtml(n.title || 'Adsız Hızlı Not')}</span>
              <div class="sb-item-menu-wrap" onclick="event.stopPropagation()">
                <button type="button" class="mini-icon-btn" onclick="toggleSidebarItemMenu(event, 'q_${n.id}')" title="Not İşlemleri">•••</button>
                <div class="sb-dropdown-menu" id="sbMenu_q_${n.id}">
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();startInlineRename('note', '${n.id}')">
                    <span>✎</span><span>Yeniden Adlandır</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();touchMoveNote('${n.id}')">
                    <span>📁</span><span>Klasöre Taşı</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();exportSpecificNoteHtml('${n.id}')">
                    <span>📄</span><span>HTML İndir / Paylaş</span>
                  </button>
                  <div class="dropdown-sep"></div>
                  <button class="dropdown-menu-item danger" onclick="closeAllSidebarMenus();deleteNote('${n.id}')">
                    <span>🗑</span><span>Sil</span>
                  </button>
                </div>
              </div>
            </div>
          `;
        });
        tree.innerHTML = html;
        if (typeof decorateConflictBadgesInSidebar === 'function') decorateConflictBadgesInSidebar();
        return;
      }

      ensureNotesHaveValidFolders();
      if (poolMode === 'pool') {
        const folderNameById = new Map((db.folders || []).map(f => [f.id, f.name || 'Genel']));
        const flatNotes = sortItems(allPermanent);
        tree.innerHTML = flatNotes.map(n => {
          const folderName = folderNameById.get(n.folderId) || 'Genel';
          return `
            <div class="note-item note-item-pool ${n.id === db.activeNoteId ? 'active' : ''}"
                 data-inline-note="${n.id}"
                 ondblclick="event.stopPropagation();startInlineRename('note', '${n.id}')"
                 onclick="selectNote('${n.id}')">
              <div class="note-pool-main">
                <span class="note-item-title sb-rename-label" title="Çift tıkla: doğrudan adlandır">${n.pinned ? '☆ ' : '📄 '}${escapeHtml(n.title || 'Adsız Not')}</span>
                <span class="note-folder-badge" title="Klasör: ${escapeAttr(folderName)}">📁 ${escapeHtml(folderName)}</span>
              </div>
              <div class="sb-item-menu-wrap" onclick="event.stopPropagation()">
                <button type="button" class="mini-icon-btn" onclick="toggleSidebarItemMenu(event, 'p_${n.id}')" title="Not İşlemleri">•••</button>
                <div class="sb-dropdown-menu" id="sbMenu_p_${n.id}">
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();startInlineRename('note', '${n.id}')">
                    <span>✎</span><span>Yeniden Adlandır</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();toggleNotePin('${n.id}')">
                    <span>☆</span><span>${n.pinned ? 'Sabitlemeyi Kaldır' : 'Notu Sabitle'}</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();touchMoveNote('${n.id}')">
                    <span>⇄</span><span>Klasöre Taşı</span>
                  </button>
                  <button class="dropdown-menu-item" onclick="closeAllSidebarMenus();exportSpecificNoteHtml('${n.id}')">
                    <span>📄</span><span>HTML İndir / Paylaş</span>
                  </button>
                  <div class="dropdown-sep"></div>
                  <button class="dropdown-menu-item danger" onclick="closeAllSidebarMenus();deleteNote('${n.id}')">
                    <span>🗑</span><span>Notu Sil</span>
                  </button>
                </div>
              </div>
            </div>
          `;
        }).join('') || `<div style="padding:10px;font-size:12px;color:var(--sidebar-muted);">Ortak havuzda henüz not yok.</div>`;
        if (typeof decorateConflictBadgesInSidebar === 'function') decorateConflictBadgesInSidebar();
        return;
      }

      tree.innerHTML = renderFolderBranch(null);
      if (typeof decorateConflictBadgesInSidebar === 'function') decorateConflictBadgesInSidebar();
    }

    let dragPayload = null;
    function clearSidebarDragIndicators() {
      dragPayload = null;
      document.querySelectorAll('#sidebarTree .drag-top, #sidebarTree .drag-bottom, #sidebarTree .drag-inside').forEach(el => {
        el.classList.remove('drag-top', 'drag-bottom', 'drag-inside');
      });
      document.getElementById('sidebarTree')?.classList.remove('drag-root-over');
    }
    document.addEventListener('dragend', clearSidebarDragIndicators);

    function syncNeighborPinGroup(siblings, insertAt, movedItem) {
      const prev = siblings[insertAt - 1];
      const next = siblings[insertAt + 1];
      if (!movedItem.pinned && next && next.pinned) movedItem.pinned = true;
      else if (movedItem.pinned && prev && !prev.pinned) movedItem.pinned = false;
    }

    function onDragStart(e, type, id) {
      if (activeInlineRename) { e.preventDefault(); return; }
      e.stopPropagation();
      dragPayload = { type, id };
      e.dataTransfer.effectAllowed = 'move';
    }
    function onDragOver(e, targetType, targetId) {
      if (!dragPayload || dragPayload.id === targetId) return;
      if (dragPayload.type === 'folder' && targetType === 'note') {
        const tn = db.notes.find(n => n.id === targetId);
        if (!tn || tn.folderId === dragPayload.id || isFolderDescendant(tn.folderId, dragPayload.id)) return;
      }
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      const relY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
      el.classList.remove('drag-top', 'drag-bottom', 'drag-inside');
      if (targetType === 'folder' && relY > 0.34 && relY < 0.66) el.classList.add('drag-inside');
      else if (relY < 0.5) el.classList.add('drag-top');
      else el.classList.add('drag-bottom');
    }
    function onDragLeave(e) {
      if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
      e.currentTarget.classList.remove('drag-top', 'drag-bottom', 'drag-inside');
    }
    function onSidebarRootDragOver(e) {
      if (!dragPayload || dragPayload.type !== 'folder') return;
      if (e.target.closest('.folder-header, .note-item')) return;
      e.preventDefault();
      e.currentTarget.classList.add('drag-root-over');
    }
    function onSidebarRootDragLeave(e) {
      if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
      e.currentTarget.classList.remove('drag-root-over');
    }
    function onSidebarRootDrop(e) {
      e.currentTarget.classList.remove('drag-root-over');
      if (!dragPayload || dragPayload.type !== 'folder') return;
      if (e.target.closest('.folder-header, .note-item')) return;
      e.preventDefault();
      const moved = db.folders.find(f => f.id === dragPayload.id);
      clearSidebarDragIndicators();
      if (!moved || !moved.parentId) return;
      executeMoveFolderToParent(moved.id, null);
    }
    function onDrop(e, targetType, targetId) {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      const relY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
      const payload = dragPayload;
      clearSidebarDragIndicators();
      if (!payload || payload.id === targetId) return;

      let resolvedTargetType = targetType;
      let resolvedTargetId = targetId;
      let isInside = resolvedTargetType === 'folder' && relY > 0.34 && relY < 0.66;
      let isTop = !isInside && relY < 0.5;

      // Açık bir klasörün altındaki not satırına klasör bırakılırsa, o notun ait olduğu klasörün altına yerleştir
      if (payload.type === 'folder' && resolvedTargetType === 'note') {
        const tn = db.notes.find(n => n.id === resolvedTargetId);
        if (!tn || !tn.folderId || tn.folderId === payload.id) return;
        resolvedTargetType = 'folder';
        resolvedTargetId = tn.folderId;
        isInside = false;
        isTop = false;
      }

      const now = Date.now();
      if (payload.type === 'folder' && resolvedTargetType === 'folder') {
        if (isFolderDescendant(resolvedTargetId, payload.id)) return;
        const moved = db.folders.find(f => f.id === payload.id);
        const targetFolder = db.folders.find(f => f.id === resolvedTargetId);
        if (!moved || !targetFolder) return;
        pushUndo('all');
        if (isInside) {
          moved.parentId = resolvedTargetId;
          targetFolder.collapsed = false;
          const siblings = getSortedSiblings(resolvedTargetId).filter(f => f.id !== moved.id);
          siblings.push(moved);
          syncNeighborPinGroup(siblings, siblings.length - 1, moved);
          siblings.forEach((f, idx) => { f.order = idx; f.updatedAt = now; });
        } else {
          const newParentId = targetFolder.parentId || null;
          moved.parentId = newParentId;
          const siblings = getSortedSiblings(newParentId).filter(f => f.id !== moved.id);
          const targetPos = siblings.findIndex(f => f.id === targetFolder.id);
          const insertAt = targetPos < 0 ? siblings.length : (isTop ? targetPos : targetPos + 1);
          siblings.splice(insertAt, 0, moved);
          syncNeighborPinGroup(siblings, insertAt, moved);
          siblings.forEach((f, idx) => { f.order = idx; f.updatedAt = now; });
        }
      } else if (payload.type === 'note') {
        const note = db.notes.find(n => n.id === payload.id);
        if (!note) return;
        pushUndo('all');
        if (resolvedTargetType === 'folder') {
          note.folderId = resolvedTargetId;
          note.isQuickPool = false;
          note.updatedAt = now;
          const tf = db.folders.find(f => f.id === resolvedTargetId);
          if (tf) tf.collapsed = false;
        } else if (resolvedTargetType === 'note') {
          const targetNote = db.notes.find(n => n.id === resolvedTargetId);
          if (!targetNote) return;
          const targetFolderId = targetNote.folderId;
          note.folderId = targetFolderId;
          note.isQuickPool = targetNote.isQuickPool;
          const siblings = sortItems(db.notes.filter(n => !n.isQuickPool === !note.isQuickPool && n.folderId === targetFolderId && n.id !== note.id));
          const targetPos = siblings.indexOf(targetNote);
          const insertAt = targetPos < 0 ? siblings.length : (isTop ? targetPos : targetPos + 1);
          siblings.splice(insertAt, 0, note);
          syncNeighborPinGroup(siblings, insertAt, note);
          siblings.forEach((sn, idx) => { sn.order = idx; sn.updatedAt = now; });

          db.settings.sortMode = 'manual';
          const sortSel = document.getElementById('sortSelect');
          if (sortSel) sortSel.value = 'manual';

          db.notes.splice(db.notes.indexOf(note), 1);
          let toIdx = db.notes.indexOf(targetNote);
          if (!isTop) toIdx += 1;
          db.notes.splice(toIdx, 0, note);
        }
      } else {
        return;
      }
      foldersDirty = true;
      saveDatabase(true);
      renderSidebar();
      refreshActiveCrumb();
    }

    function moveFolderOrder(folderId, delta) {
      const folder = db.folders.find(f => f.id === folderId);
      if (!folder) return;
      const parentId = folder.parentId || null;
      const siblings = getSortedSiblings(parentId);
      const curIdx = siblings.indexOf(folder);
      const nextIdx = curIdx + delta;
      if (curIdx < 0 || nextIdx < 0 || nextIdx >= siblings.length) {
        showLocalNotice(delta < 0 ? 'Klasör zaten en üst sırada.' : 'Klasör zaten en alt sırada.');
        return;
      }
      pushUndo('all');
      const targetSibling = siblings[nextIdx];
      if (Boolean(targetSibling.pinned) !== Boolean(folder.pinned)) {
        folder.pinned = Boolean(targetSibling.pinned);
      }
      siblings.splice(curIdx, 1);
      siblings.splice(nextIdx, 0, folder);
      const now = Date.now();
      siblings.forEach((f, idx) => {
        f.order = idx;
        f.updatedAt = now;
      });
      foldersDirty = true;
      saveDatabase(true);
      renderSidebar();
    }

    function touchMoveFolder(folderId) {
      const folder = db.folders.find(f => f.id === folderId);
      if (!folder) return;
      const body = document.getElementById('pickerModalBody');
      document.getElementById('pickerModalTitle').textContent = `📁 "${folder.name}" Klasörünü Taşı`;
      const ordered = getOrderedFoldersForPicker().filter(({ folder: cand }) =>
        cand.id !== folderId && !isFolderDescendant(cand.id, folderId)
      );
      body.innerHTML = `
        <button class="picker-option-btn" onclick="executeMoveFolderToParent('${folder.id}', '')">
          <span>🏠 Ana Düzey (En Üst Klasör)</span>
          ${!folder.parentId ? '<small style="color:var(--text-muted)">(Mevcut)</small>' : '<span>→</span>'}
        </button>
        ${ordered.map(({ folder: f, depth }) => `
          <button class="picker-option-btn" style="padding-left:${12 + depth * 14}px;" onclick="executeMoveFolderToParent('${folder.id}', '${f.id}')">
            <span>📁 ${escapeHtml(getFolderBreadcrumb(f.id))}</span>
            ${f.id === folder.parentId ? '<small style="color:var(--text-muted)">(Mevcut Üst)</small>' : '<span>→</span>'}
          </button>
        `).join('')}
      `;
      document.getElementById('pickerModal').classList.add('open');
    }

    function executeMoveFolderToParent(folderId, parentIdRaw) {
      const folder = db.folders.find(f => f.id === folderId);
      if (!folder) return;
      const newParentId = parentIdRaw || null;
      if (newParentId && (newParentId === folderId || isFolderDescendant(newParentId, folderId))) return;
      pushUndo('all');
      folder.parentId = newParentId;
      folder.updatedAt = Date.now();
      if (newParentId) {
        const parent = db.folders.find(f => f.id === newParentId);
        if (parent) parent.collapsed = false;
      }
      normalizeSiblingOrders(newParentId, true);
      foldersDirty = true;
      closeModal('pickerModal');
      saveDatabase(true);
      renderSidebar();
      refreshActiveCrumb();
    }

    function moveNoteOrderInFolder(noteId, delta) {
      const note = db.notes.find(n => n.id === noteId);
      if (!note) return;
      const siblings = sortItems(db.notes.filter(n => !n.isQuickPool === !note.isQuickPool && n.folderId === note.folderId));
      const curIdx = siblings.indexOf(note);
      const nextIdx = curIdx + delta;
      if (curIdx < 0 || nextIdx < 0 || nextIdx >= siblings.length) {
        showLocalNotice(delta < 0 ? 'Not zaten en üst sırada.' : 'Not zaten en alt sırada.');
        return;
      }
      pushUndo('all');
      const targetSibling = siblings[nextIdx];
      if (Boolean(targetSibling.pinned) !== Boolean(note.pinned)) {
        note.pinned = Boolean(targetSibling.pinned);
      }
      siblings.splice(curIdx, 1);
      siblings.splice(nextIdx, 0, note);
      const now = Date.now();
      siblings.forEach((sn, idx) => { sn.order = idx; sn.updatedAt = now; });
      db.settings.sortMode = 'manual';
      const sortSel = document.getElementById('sortSelect');
      if (sortSel) sortSel.value = 'manual';
      saveDatabase(true);
      renderSidebar();
    }

    function startInlineRename(type, id) {
      if (folderSingleClickTimer) { clearTimeout(folderSingleClickTimer); folderSingleClickTimer = null; }
      const attr = type === 'folder' ? `[data-inline-folder="${id}"]` : `[data-inline-note="${id}"]`;
      const row = document.querySelector(attr);
      const labelEl = row ? row.querySelector('.sb-rename-label') : null;
      if (!row || !labelEl) {
        if (type === 'folder') renameFolderPromptFallback(id);
        return;
      }
      const item = type === 'folder' ? db.folders.find(f => f.id === id) : db.notes.find(n => n.id === id);
      if (!item) return;

      const startedAt = Date.now();
      activeInlineRename = { type, id, startedAt };
      row.setAttribute('draggable', 'false');

      const currentVal = type === 'folder' ? (item.name || '') : (item.title || '');
      const wrap = document.createElement('span');
      wrap.className = 'sb-inline-rename-wrap';

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'sb-inline-rename-input';
      input.value = currentVal;
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('spellcheck', 'false');

      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'sb-inline-rename-btn ok';
      okBtn.textContent = '✓';
      okBtn.title = 'Kaydet';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'sb-inline-rename-btn';
      cancelBtn.textContent = '✕';
      cancelBtn.title = 'İptal';

      const stopBubble = (ev) => ev.stopPropagation();
      [wrap, input].forEach(el => {
        el.addEventListener('click', stopBubble);
        el.addEventListener('dblclick', stopBubble);
        el.addEventListener('mousedown', stopBubble);
        el.addEventListener('pointerdown', stopBubble);
        el.addEventListener('touchstart', stopBubble, { passive: true });
      });

      let finished = false;
      let blurTimer = null;
      const commit = (save) => {
        if (finished) return;
        finished = true;
        if (blurTimer) { clearTimeout(blurTimer); blurTimer = null; }
        activeInlineRename = null;
        const nextVal = input.value.trim();
        if (save && nextVal && nextVal !== currentVal) {
          if (type === 'folder') {
            item.name = nextVal;
            item.updatedAt = Date.now();
            foldersDirty = true;
          } else {
            item.title = nextVal;
            item.updatedAt = Date.now();
            if (id === db.activeNoteId) {
              const titleInput = document.querySelector('.note-title-input');
              if (titleInput) titleInput.value = nextVal;
            }
          }
          saveDatabase(true);
          renderSidebar();
          refreshActiveCrumb();
        } else {
          renderSidebar();
        }
      };

      const keepFocusAndPreventBlur = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      okBtn.addEventListener('mousedown', keepFocusAndPreventBlur);
      okBtn.addEventListener('pointerdown', keepFocusAndPreventBlur);
      okBtn.addEventListener('click', (ev) => { ev.stopPropagation(); commit(true); });
      cancelBtn.addEventListener('mousedown', keepFocusAndPreventBlur);
      cancelBtn.addEventListener('pointerdown', keepFocusAndPreventBlur);
      cancelBtn.addEventListener('click', (ev) => { ev.stopPropagation(); commit(false); });

      input.onkeydown = (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') { ev.preventDefault(); commit(true); }
        else if (ev.key === 'Escape') { ev.preventDefault(); commit(false); }
      };
      input.onblur = () => {
        if (finished) return;
        // Mobil sanal klavye açılırken ilk 320 ms içinde oluşan sahte blur olaylarını yoksay ve odağı koru
        if (Date.now() - startedAt < 320 && document.body.contains(input)) {
          setTimeout(() => { if (!finished && document.body.contains(input)) input.focus(); }, 40);
          return;
        }
        if (blurTimer) clearTimeout(blurTimer);
        blurTimer = setTimeout(() => {
          if (!finished && document.activeElement !== input) {
            commit(true);
          }
        }, 120);
      };

      wrap.appendChild(input);
      wrap.appendChild(okBtn);
      wrap.appendChild(cancelBtn);
      labelEl.replaceWith(wrap);

      requestAnimationFrame(() => {
        if (!document.body.contains(input)) return;
        input.focus({ preventScroll: true });
        try { input.setSelectionRange(0, input.value.length); } catch (_) {}
      });
    }

    function renameFolderPromptFallback(id) {
      const f = db.folders.find(x => x.id === id);
      if (!f) return;
      openContextualPrompt('Klasör adı:', f.name, {
        placeholder: 'Klasör adı yazın...',
        onSubmit: (next) => {
          if (next && next.trim()) {
            f.name = next.trim();
            f.updatedAt = Date.now();
            foldersDirty = true;
            saveDatabase(true);
            renderSidebar();
            refreshActiveCrumb();
          }
        }
      });
    }

    function createNewFolder(parentId = null) {
      const autoName = getNextAutoFolderName(parentId);
      const newId = 'folder_' + Date.now() + '_' + Math.floor(Math.random() * 100);
      const now = Date.now();
      const sibCount = getSortedSiblings(parentId || null).length;
      db.folders.push({
        id: newId,
        parentId: parentId || null,
        name: autoName,
        pinned: false,
        collapsed: false,
        order: sibCount,
        updatedAt: now
      });
      if (parentId) {
        const parent = db.folders.find(f => f.id === parentId);
        if (parent) parent.collapsed = false;
      }
      activeFolderId = newId;
      foldersDirty = true;
      setLibraryView('all');
      saveDatabase(true); renderSidebar();
    }
    function toggleFolderCollapse(id) {
      const f = db.folders.find(x => x.id === id);
      if (f) {
        f.collapsed = !f.collapsed;
        activeFolderId = id;
        saveDatabase(false); renderSidebar();
      }
    }
    function toggleFolderPin(id) {
      const f = db.folders.find(x => x.id === id);
      if (f) {
        f.pinned = !f.pinned;
        f.updatedAt = Date.now();
        normalizeSiblingOrders(f.parentId || null, true);
        foldersDirty = true;
        saveDatabase(true);
        renderSidebar();
      }
    }
    function renameFolder(id) {
      startInlineRename('folder', id);
    }
    function deleteFolder(id) {
      const target = db.folders.find(f => f.id === id);
      if (!target) return;
      const rowEl = document.querySelector(`[data-inline-folder="${id}"]`);
      if (db.folders.filter(f => !f.parentId).length <= 1 && !target.parentId) {
        return showLocalNotice('En az bir ana klasör kalmalıdır.', { anchorEl: rowEl });
      }
      openContextualConfirm(`"${target.name}" klasörü silinsin mi? (İçindeki notlar üst/ilk klasöre taşınır)`, {
        confirmText: '🗑 Klasörü Sil',
        danger: true,
        anchorEl: rowEl,
        onConfirm: () => {
          pushUndo('all');
          const now = Date.now();
          const fallback = target.parentId || db.folders.find(f => f.id !== id).id;
          db.notes.forEach(n => {
            if (n.folderId === id) {
              n.folderId = fallback;
              n.updatedAt = now;
            }
          });
          db.folders.forEach(f => {
            if (f.parentId === id) {
              f.parentId = target.parentId || null;
              f.updatedAt = now;
            }
          });
          db.deletedFolderIds = db.deletedFolderIds || {};
          db.deletedFolderIds[id] = now;
          db.folders = db.folders.filter(f => f.id !== id);
          normalizeSiblingOrders(target.parentId || null, true);
          if (activeFolderId === id) activeFolderId = fallback;
          foldersDirty = true;
          saveDatabase(true);
          renderSidebar();
          if (typeof syncDeviceDefaultFolderSelect === 'function') syncDeviceDefaultFolderSelect();
          refreshActiveCrumb();
          showLocalNotice(`"${target.name}" klasörü silindi.`);
        }
      });
    }

    function createNewNoteInFolder(folderId) {
      const targetFolder = folderId || activeFolderId || getActiveNote()?.folderId || db.folders[0]?.id || 'folder_general';
      const f = db.folders.find(x => x.id === targetFolder);
      if (f) f.collapsed = false;
      activeFolderId = targetFolder;
      return createNewNote(false, getNextAutoNoteTitle(), null, targetFolder);
    }

    function createNewNoteInActiveFolder() {
      const curNote = getActiveNote();
      if (curNote && curNote.isQuickPool && libraryView === 'quick') {
        return createNewNote(true);
      }
      const deviceFolderId = typeof getDeviceDefaultFolderId === 'function' ? getDeviceDefaultFolderId() : '';
      const targetFolder = deviceFolderId || activeFolderId || curNote?.folderId || db.folders[0]?.id || 'folder_general';
      return createNewNoteInFolder(targetFolder);
    }

    function createNewNote(isQuick = false, customTitle = '', customBlocks = null, explicitFolderId = null, opts = {}) {
      if (!opts?.skipUndo) pushUndo('all');
      const id = 'note_' + Date.now() + '_' + Math.floor(Math.random() * 100);
      const deviceFolderId = (!isQuick && !explicitFolderId && typeof getDeviceDefaultFolderId === 'function')
        ? getDeviceDefaultFolderId()
        : '';
      const targetFolderId = explicitFolderId || deviceFolderId || activeFolderId || getActiveNote()?.folderId || db.folders[0]?.id || 'folder_general';
      const autoTitle = customTitle || (isQuick
        ? 'Hızlı Not · ' + new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
        : getNextAutoNoteTitle());
      const newNote = {
        id,
        folderId: targetFolderId,
        isQuickPool: Boolean(isQuick),
        title: autoTitle,
        pinned: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        blocks: customBlocks || [
          { id: 'blk_' + Date.now(), role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: '<p>Buraya ders notunuzu yazabilir, yapıştırabilir veya dikte edebilirsiniz...</p>', sideNotes: [] }
        ]
      };
      db.notes.unshift(newNote);
      db.activeNoteId = id;
      if (!isQuick) activeFolderId = targetFolderId;
      selectedBlockIds.clear();
      activeMultiFilters.clear();
      closeMobileDrawers();
      saveDatabase(); renderAll();
      return newNote;
    }

    function selectNote(id) {
      const changed = db.activeNoteId !== id;
      db.activeNoteId = id;
      const n = db.notes.find(x => x.id === id);
      if (n && !n.isQuickPool && n.folderId) activeFolderId = n.folderId;
      selectedBlockIds.clear();
      activeMultiFilters.clear();
      currentJumpCursor = -1;
      closeMobileDrawers();
      if (!changed) return;
      saveDatabase(false);
      // DOM'u yıkmadan yalnız aktif sınıfı güncelle (çift tıklama adlandırmasını bozmaz ve anlık tepki verir)
      document.querySelectorAll('#sidebarTree .note-item.active').forEach(el => el.classList.remove('active'));
      const noteEl = document.querySelector(`#sidebarTree [data-inline-note="${id}"]`);
      if (noteEl) noteEl.classList.add('active');
      document.querySelectorAll('#sidebarTree .folder-header.active-folder').forEach(el => el.classList.remove('active-folder'));
      if (activeFolderId) {
        const fEl = document.querySelector(`#sidebarTree [data-inline-folder="${activeFolderId}"]`);
        if (fEl) fEl.classList.add('active-folder');
      }
      renderEditor();
    }

    function toggleNotePin(id) { const n = db.notes.find(x => x.id === id); if (n) { n.pinned = !n.pinned; n.updatedAt = Date.now(); saveDatabase(true); renderSidebar(); } }

    function touchMoveNote(id) {
      const n = db.notes.find(x => x.id === id);
      if (!n) return;
      const body = document.getElementById('pickerModalBody');
      document.getElementById('pickerModalTitle').textContent = `📁 "${n.title}" Notunu Taşı`;
      body.innerHTML = getOrderedFoldersForPicker().map(({ folder: f, depth }) => `
        <button class="picker-option-btn" style="padding-left:${12 + depth * 14}px;" onclick="executeMoveNoteToFolder('${n.id}', '${f.id}')">
          <span>📁 ${escapeHtml(getFolderBreadcrumb(f.id))}</span>
          ${f.id === n.folderId && !n.isQuickPool ? '<small style="color:var(--text-muted)">(Mevcut)</small>' : '<span>→</span>'}
        </button>
      `).join('');
      document.getElementById('pickerModal').classList.add('open');
    }

    function executeMoveNoteToFolder(noteId, folderId) {
      const n = db.notes.find(x => x.id === noteId);
      if (!n) return;
      n.folderId = folderId;
      n.isQuickPool = false;
      n.updatedAt = Date.now();
      activeFolderId = folderId;
      foldersDirty = true;
      closeModal('pickerModal');
      saveDatabase(); renderSidebar(); refreshActiveCrumb();
    }

    function moveActiveQuickNoteToFolder(folderId) {
      const n = getActiveNote();
      if (!n || !folderId) return;
      n.folderId = folderId; n.isQuickPool = false; n.updatedAt = Date.now();
      activeFolderId = folderId;
      foldersDirty = true;
      setLibraryView('all'); saveDatabase(); renderAll();
    }

    function deleteNote(id) {
      const targetNote = db.notes.find(n => n.id === id);
      if (!targetNote) return;
      const rowEl = document.querySelector(`[data-inline-note="${id}"]`);
      const isOwner = Boolean(window.isCloudOwnerAccount?.());
      const msg = isOwner
        ? `"${targetNote.title || 'Adsız Not'}" silinip Çöp Kutusuna taşınsın mı?`
        : `"${targetNote.title || 'Adsız Not'}" notu silinsin mi?`;
      openContextualConfirm(msg, {
        confirmText: '🗑 Notu Sil',
        danger: true,
        anchorEl: rowEl,
        onConfirm: () => {
          pushUndo('all');
          const now = Date.now();
          db.deletedNoteIds = db.deletedNoteIds || {};
          db.deletedNoteIds[id] = now;
          db.notes = db.notes.filter(n => n.id !== id);
          selectedQuickIds.delete(id);
          const activeChanged = (db.activeNoteId === id);
          if (activeChanged) db.activeNoteId = db.notes[0]?.id || null;
          saveDatabase(true, true);
          renderSidebar();
          if (activeChanged) renderEditor();
          else updateGlobalBatteryGauge();

          if (typeof window.deleteCloudNoteImmediately === 'function') {
            window.deleteCloudNoteImmediately(targetNote).then(trashed => {
              if (trashed) showStudioToast('Not silindi ve Çöp Kutusuna taşındı.', '🗑️ Çöp Kutusu', () => openBackupModal(), 4200);
              else showLocalNotice('Not silindi.');
            });
          } else {
            showLocalNotice('Not silindi.');
          }
        }
      });
    }

    function toggleQuickSelect(id) {
      if (selectedQuickIds.has(id)) selectedQuickIds.delete(id); else selectedQuickIds.add(id);
      renderSidebar();
    }

    function mergeSelectedQuickNotes() {
      if (selectedQuickIds.size < 1) return showLocalNotice('Birleştirmek için en az 1 hızlı not seçin.');
      const targetNotes = db.notes.filter(n => !n.isQuickPool);
      if (!targetNotes.length) return showLocalNotice('Önce hedef bir ders notu oluşturun.');
      const body = document.getElementById('pickerModalBody');
      document.getElementById('pickerModalTitle').textContent = `🔗 ${selectedQuickIds.size} Hızlı Notu Birleştir`;
      body.innerHTML = `<p style="font-size:12.5px;color:var(--text-muted);margin-top:0;">Hızlı notların altına ekleneceği hedef ders notunu seçin:</p>` +
        targetNotes.map(tn => `
          <button class="picker-option-btn" onclick="executeMergeQuickNotesInto('${tn.id}')">
            <span>📄 ${escapeHtml(tn.title)}</span>
            <small style="color:var(--text-muted)">${escapeHtml(getFolderBreadcrumb(tn.folderId))}</small>
          </button>
        `).join('');
      document.getElementById('pickerModal').classList.add('open');
    }

    function executeMergeQuickNotesInto(targetNoteId) {
      const target = db.notes.find(n => n.id === targetNoteId);
      if (!target) return;
      pushUndo();
      const chosen = db.notes.filter(n => selectedQuickIds.has(n.id));
      chosen.forEach(qn => {
        qn.blocks.forEach(b => {
          target.blocks.push({ ...JSON.parse(JSON.stringify(b)), id: 'blk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), role: `⚡ ${qn.title}` });
        });
      });
      db.notes = db.notes.filter(n => !selectedQuickIds.has(n.id));
      selectedQuickIds.clear();
      target.updatedAt = Date.now();
      db.activeNoteId = target.id;
      closeModal('pickerModal');
      setLibraryView('all'); saveDatabase(); renderAll();
    }

