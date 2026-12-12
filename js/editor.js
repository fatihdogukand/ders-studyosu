    /* ==========================================================================
       ÇOKLU FİLTRELEME MOTORU (GEZİNTİ PANELİNDE BİRDEN FAZLA SEÇİM)
       ========================================================================== */
    const BOX_PIN_META = {
      red: { icon: '🔴', label: 'Anlamadım' },
      yellow: { icon: '🟡', label: 'Tekrar Bak' },
      purple: { icon: '🟣', label: 'Önemli' }
    };
    let expandedBoxFilterBlockIds = new Set();

    function blockHasInlinePin(blk, color) {
      if (!blk?.html) return false;
      return new RegExp(`data-(?:inline|box)-pin=["']${color}["']`, 'i').test(blk.html);
    }

    function blockMatchesMultiFilter(blk) {
      if (activeMultiFilters.size === 0) return true;
      if (activeMultiFilters.has('red') && (blk.pin === 'red' || blockHasInlinePin(blk, 'red'))) return true;
      if (activeMultiFilters.has('yellow') && (blk.pin === 'yellow' || blockHasInlinePin(blk, 'yellow'))) return true;
      if (activeMultiFilters.has('purple') && (blk.pin === 'purple' || blockHasInlinePin(blk, 'purple'))) return true;
      if (activeMultiFilters.has('highlight') && /<mark\b/i.test(blk.html || '')) return true;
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
      if (key === 'all') {
        activeMultiFilters.clear();
      } else {
        if (activeMultiFilters.has(key)) activeMultiFilters.delete(key);
        else activeMultiFilters.add(key);
      }
      expandedBoxFilterBlockIds.clear();
      currentJumpCursor = -1;
      renderEditor();
    }

    function toggleTopbarPinsFilter() {
      const allPinsSelected = activeMultiFilters.has('red') && activeMultiFilters.has('yellow') && activeMultiFilters.has('purple') && !activeMultiFilters.has('highlight');
      if (allPinsSelected) {
        activeMultiFilters.clear();
      } else {
        activeMultiFilters = new Set(['red', 'yellow', 'purple']);
      }
      expandedBoxFilterBlockIds.clear();
      currentJumpCursor = -1;
      renderEditor();
    }

    function getJumpableTargetsForActiveFilters(note) {
      if (!note) return [];
      const targets = [];
      note.blocks.forEach((b, idx) => {
        if (!blockMatchesMultiFilter(b)) return;
        const inlineMatches = [];
        if (b.html && /data-inline-pin=/i.test(b.html)) {
          const re = /id=["'](ipin_[^"']+)["'][^>]*data-inline-pin=["'](red|yellow|purple)["']|data-inline-pin=["'](red|yellow|purple)["'][^>]*id=["'](ipin_[^"']+)["']/gi;
          let m;
          while ((m = re.exec(b.html)) !== null) {
            const pid = m[1] || m[4];
            const col = m[2] || m[3];
            if (activeMultiFilters.size === 0 || activeMultiFilters.has(col)) {
              inlineMatches.push({ type: 'inline', id: pid, blockId: b.id, color: col, idx });
            }
          }
        }
        if (activeMultiFilters.size === 0 || (b.pin && activeMultiFilters.has(b.pin)) || (activeMultiFilters.has('highlight') && /<mark\b/i.test(b.html || '')) || !inlineMatches.length) {
          targets.push({ type: 'block', id: b.id, blockId: b.id, color: b.pin || '', idx });
        }
        inlineMatches.forEach(im => targets.push(im));
      });
      return targets;
    }

    function jumpFilteredCard(step) {
      const note = getActiveNote();
      if (!note) return;
      const targets = getJumpableTargetsForActiveFilters(note);
      if (!targets.length) return showLocalNotice('Seçili filtrede kart veya işaretli nokta bulunamadı.');
      currentJumpCursor = (currentJumpCursor + step + targets.length) % targets.length;
      const t = targets[currentJumpCursor];
      if (t.type === 'inline') scrollToInlineElement(t.id, t.blockId);
      else scrollToBlock(t.id);
    }

    function scrollToInlineElement(elId, fallbackBlockId = null) {
      const el = document.getElementById(elId);
      if (!el) {
        if (fallbackBlockId) scrollToBlock(fallbackBlockId);
        return;
      }
      if (window.innerWidth <= TABLET_MAX_W) closeMobileDrawers();
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.style.transition = 'box-shadow 0.25s ease';
      el.style.boxShadow = '0 0 0 3px var(--accent)';
      setTimeout(() => { el.style.boxShadow = ''; }, 1300);
    }

    function scrollToBlock(blockId) {
      const row = document.getElementById('row_' + blockId);
      if (!row) return;
      if (window.innerWidth <= TABLET_MAX_W) closeMobileDrawers();
      const edScroll = document.getElementById('editorScroll');
      if (edScroll && edScroll.contains(row) && (edScroll.scrollHeight - edScroll.clientHeight > 4)) {
        const targetTop = Math.max(0, edScroll.scrollTop + row.getBoundingClientRect().top - edScroll.getBoundingClientRect().top - 12);
        edScroll.scrollTo({ top: targetTop, behavior: 'smooth' });
      } else {
        row.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      const card = row.querySelector('.lesson-card');
      if (card) {
        card.classList.add('jump-flash');
        setTimeout(() => card.classList.remove('jump-flash'), 1100);
      }
      document.querySelectorAll('.nav-outline-item').forEach(el => {
        el.classList.toggle('active-jump', el.dataset.blockId === blockId);
      });
      if (typeof updateScrollNavActiveCard === 'function') {
        setTimeout(() => updateScrollNavActiveCard(false), 320);
      }
    }

    /* ==========================================================================
       DOKUNMATİK + FARE KÖŞE BOYUTLANDIRMA TUTAMACI (PC / iPad / Android)
       ========================================================================== */
    function startTouchBoxResize(e, type, blockId, itemId) {
      e.preventDefault();
      e.stopPropagation();
      const grip = e.currentTarget;
      const box = grip.parentElement;
      if (!box) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const startW = box.getBoundingClientRect().width;
      const startH = box.getBoundingClientRect().height;
      grip.setPointerCapture(e.pointerId);

      const onMove = (ev) => {
        if ((window.visualViewport?.scale || 1) > 1.02) return;
        const nextW = Math.max(180, Math.round(startW + (ev.clientX - startX)));
        const nextH = Math.max(54, Math.round(startH + (ev.clientY - startY)));
        box.style.width = nextW + 'px';
        box.style.height = nextH + 'px';
      };

      const onUp = (ev) => {
        grip.releasePointerCapture(ev.pointerId);
        grip.removeEventListener('pointermove', onMove);
        grip.removeEventListener('pointerup', onUp);
        const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
        if (!blk) return;
        if (type === 'premise') {
          const pr = blk.premises?.find(p => p.id === itemId);
          if (pr) { pr.customW = box.style.width; pr.customH = box.style.height; saveDatabase(); }
        } else if (type === 'side') {
          const sn = blk.sideNotes?.find(s => s.id === itemId);
          if (sn) { sn.customW = box.style.width; sn.customH = box.style.height; saveDatabase(); }
        }
      };

      grip.addEventListener('pointermove', onMove);
      grip.addEventListener('pointerup', onUp);
    }

    function resetBoxAutoSize(type, blockId, itemId) {
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      if (!blk) return;
      if (type === 'premise') {
        const pr = blk.premises?.find(p => p.id === itemId);
        if (pr) { pr.customW = ''; pr.customH = ''; saveDatabase(); renderEditor(); }
      } else if (type === 'side') {
        const sn = blk.sideNotes?.find(s => s.id === itemId);
        if (sn) { sn.customW = ''; sn.customH = ''; sn.offsetTop = 0; saveDatabase(); renderEditor(); }
      }
    }

    /* ==========================================================================
       EDİTÖR, AÇILIR METİNLİ ••• MENÜSÜ, ÖNCÜLLER & YAN NOTLAR
       ========================================================================== */
    function getActiveNote() { return db.notes.find(n => n.id === db.activeNoteId) || db.notes[0] || null; }

    function setFocusTarget(type, blockId, sideNoteId = null, premiseBoxId = null) {
      activeFocusTarget = { type, blockId, sideNoteId, premiseBoxId };
    }
    window.getActiveFocusBlockId = () => activeFocusTarget?.blockId || null;

    function toggleCardDropdown(e, blockId) {
      e.stopPropagation();
      const wasOpen = openDropdownCardId === blockId;
      document.querySelectorAll('.card-dropdown-menu.open').forEach(m => m.classList.remove('open'));
      openDropdownCardId = wasOpen ? null : blockId;
      if (!wasOpen) {
        const menu = document.getElementById('cardMenu_' + blockId);
        if (menu) menu.classList.add('open');
      }
    }

    function closeAllCardDropdowns() {
      openDropdownCardId = null;
      document.querySelectorAll('.card-dropdown-menu.open').forEach(m => m.classList.remove('open'));
    }

    function editCardOptionalTag(blockId) {
      closeAllCardDropdowns();
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      if (!blk) return;
      openContextualPrompt('Kart etiketi (boş bırakırsanız kalkar):', blk.role || '', {
        placeholder: 'Örn: Önemli Teorem, Soru 4, Çıkmış Soru...',
        onSubmit: (next) => {
          blk.role = (next || '').trim();
          saveDatabase();
          renderEditor();
        }
      });
    }

    function ensureIndependentPremises(blk) {
      if (!Array.isArray(blk.premises)) {
        blk.premises = [];
        if (blk.premise?.enabled) {
          if (Array.isArray(blk.premise.items)) {
            blk.premise.items.forEach((it, idx) => {
              blk.premises.push({ id: it.id || ('pr_' + idx + '_' + Date.now()), align: blk.premise.align || 'full', customW: '', customH: '', html: it.html || '', mediaHtml: '' });
            });
          } else if (blk.premise.text) {
            blk.premise.text.split(/\r?\n/).filter(Boolean).forEach((line, idx) => {
              blk.premises.push({ id: 'pr_' + idx + '_' + Date.now(), align: blk.premise.align || 'full', customW: '', customH: '', html: escapeHtml(line), mediaHtml: '' });
            });
          }
        }
      }
      return blk.premises;
    }

    function updateBulkMoveBar() {
      const note = getActiveNote();
      if (note) {
        const validIds = new Set(note.blocks.map(b => b.id));
        for (const id of [...selectedBlockIds]) {
          if (!validIds.has(id)) selectedBlockIds.delete(id);
        }
      } else {
        selectedBlockIds.clear();
      }
      const bar = document.getElementById('bulkMoveBar');
      const count = selectedBlockIds.size;
      bar.classList.toggle('active', count > 0);
      document.getElementById('bulkSelectedLabel').innerHTML = `<strong>${count} kart</strong> seçildi`;
    }

    function toggleBlockBulkSelect(blockId) {
      const selected = !selectedBlockIds.has(blockId);
      if (selected) selectedBlockIds.add(blockId);
      else selectedBlockIds.delete(blockId);
      updateBulkMoveBar();
      const row = document.getElementById('row_' + blockId);
      const card = row?.querySelector('.lesson-card');
      const chk = row?.querySelector('.card-bulk-chk');
      if (card) card.classList.toggle('bulk-selected', selected);
      if (chk) chk.checked = selected;
    }

    function clearBlockSelection() {
      selectedBlockIds.clear();
      updateBulkMoveBar();
      document.querySelectorAll('#editorContainer .lesson-card.bulk-selected').forEach(el => el.classList.remove('bulk-selected'));
      document.querySelectorAll('#editorContainer .card-bulk-chk:checked').forEach(chk => { chk.checked = false; });
    }

    function deleteSelectedBlocks() {
      const note = getActiveNote();
      if (!note || !selectedBlockIds.size) return;
      const validIds = new Set(note.blocks.filter(b => selectedBlockIds.has(b.id)).map(b => b.id));
      const count = validIds.size;
      if (!count) { clearBlockSelection(); return; }
      const willEmptyNote = count >= note.blocks.length;
      const confirmMsg = willEmptyNote
        ? `Seçili ${count} kartın tümü silinecek (1 boş kart kalacak). Silinsin mi?`
        : `Seçili ${count} kart silinsin mi?`;
      openContextualConfirm(confirmMsg, {
        confirmText: `🗑 ${count} Kartı Sil`,
        danger: true,
        onConfirm: () => {
          pushUndo();
          note.blocks = note.blocks.filter(b => !validIds.has(b.id));
          if (!note.blocks.length) {
            note.blocks.push({
              id: uid('blk'), role: '', pin: '', pageBreak: false,
              premisesHidden: false, sideNotesHidden: false, premises: [],
              html: '<p></p>', sideNotes: []
            });
          }
          selectedBlockIds.clear();
          note.updatedAt = Date.now();
          saveDatabase();
          renderEditor();
          showStudioToast(`${count} kart silindi.`, '↩ Geri Al', () => undoLastAction(), 6000);
        }
      });
    }

    function moveSelectedBlocksGroup(direction) {
      const note = getActiveNote();
      if (!note || !selectedBlockIds.size) return;
      pushUndo();
      const blocks = note.blocks;
      if (direction === -1) {
        for (let i = 1; i < blocks.length; i++) {
          if (selectedBlockIds.has(blocks[i].id) && !selectedBlockIds.has(blocks[i - 1].id)) {
            [blocks[i - 1], blocks[i]] = [blocks[i], blocks[i - 1]];
          }
        }
      } else {
        for (let i = blocks.length - 2; i >= 0; i--) {
          if (selectedBlockIds.has(blocks[i].id) && !selectedBlockIds.has(blocks[i + 1].id)) {
            [blocks[i + 1], blocks[i]] = [blocks[i], blocks[i + 1]];
          }
        }
      }
      note.updatedAt = Date.now();
      saveDatabase(); renderEditor();
    }

    function sendSingleCardToQuickPool(blockId) {
      closeAllCardDropdowns();
      const note = getActiveNote();
      const blk = note?.blocks.find(b => b.id === blockId);
      if (!blk) return;
      const copy = cloneBlockFast(blk);
      copy.id = uid('blk');
      db.notes.unshift({
        id: 'note_' + Date.now() + '_q', folderId: db.folders[0]?.id || 'folder_general', isQuickPool: true,
        title: `⚡ ${blk.role || 'Kart'} · ${note.title}`, pinned: false, createdAt: Date.now(), updatedAt: Date.now(), blocks: [copy]
      });
      saveDatabase(); renderSidebar();
      showLocalNotice('⚡ Kart Hızlı Notlar havuzuna kopyalandı.');
    }

    function sendSelectedBlocksToQuickPool() {
      const note = getActiveNote();
      if (!note || !selectedBlockIds.size) return;
      const chosen = note.blocks.filter(b => selectedBlockIds.has(b.id)).map((b, i) => ({ ...cloneBlockFast(b), id: uid('blk') + '_' + i }));
      db.notes.unshift({
        id: 'note_' + Date.now() + '_q', folderId: db.folders[0]?.id || 'folder_general', isQuickPool: true,
        title: `⚡ ${chosen.length} Seçili Kart · ${note.title}`, pinned: false, createdAt: Date.now(), updatedAt: Date.now(), blocks: chosen
      });
      clearBlockSelection(); saveDatabase(); renderSidebar();
      showLocalNotice(`⚡ ${chosen.length} kart Hızlı Notlar havuzuna aktarıldı.`);
    }

    function getFolderBreadcrumb(folderId) {
      const parts = [];
      let cur = db.folders.find(f => f.id === folderId);
      while (cur) {
        parts.unshift(cur.name);
        cur = cur.parentId ? db.folders.find(f => f.id === cur.parentId) : null;
      }
      return parts.join(' / ') || 'Genel';
    }

    function extractCleanEditorHtml(el) {
      const clone = el.cloneNode(true);
      clone.querySelectorAll('.fit-zoom-btn, .auto-page-break-badge, .a4-page-guide, .inline-box-bar[data-ui-ephemeral="1"], .so-ink-active-canvas, .so-ink-block-bar, .so-ink-block-foot, .so-ink-sel-overlay, .so-eraser-ring').forEach(b => b.remove());
      clone.querySelectorAll('.so-ink-block, .so-ink-overlay').forEach(ink => {
        const isCollapsed = ink.getAttribute('data-ink-collapsed') === '1';
        ink.innerHTML = '';
        ink.removeAttribute('data-hydrated-hash');
        ink.classList.remove('ink-focused');
        ink.setAttribute('contenteditable', 'false');
        if (isCollapsed) ink.setAttribute('data-ink-collapsed', '1');
        else ink.removeAttribute('data-ink-collapsed');
      });
      clone.querySelectorAll('.inline-photo-card.ink-annotating').forEach(c => c.classList.remove('ink-annotating'));
      clone.querySelectorAll('mark.search-hit').forEach(m => {
        const parent = m.parentNode;
        if (parent) {
          parent.replaceChild(document.createTextNode(m.textContent), m);
          parent.normalize();
        }
      });
      clone.querySelectorAll('.table-scroll-wrap').forEach(wrap => {
        const tbl = wrap.querySelector('table');
        if (tbl) wrap.replaceWith(tbl);
        else wrap.remove();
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
      clone.querySelectorAll('img[data-asset]').forEach(img => {
        const hash = img.getAttribute('data-asset');
        const src = img.getAttribute('src') || '';
        if (hash && (src.startsWith('blob:') || src.startsWith('data:image/'))) {
          img.removeAttribute('src');
        }
      });
      return clone.innerHTML;
    }

    function getParkurStats(noteObj) {
      const blocks = Array.isArray(noteObj?.blocks) ? noteObj.blocks : [];
      const total = blocks.length;
      const doneIdx = noteObj?.progressBlockId ? blocks.findIndex(b => b.id === noteObj.progressBlockId) : -1;
      const ratio = doneIdx >= 0 ? Math.min(1, Math.max(0.05, Number(noteObj?.progressRatio || 1))) : 0;
      const doneCount = doneIdx >= 0 ? (doneIdx + 1) : 0;
      const pct = total > 0 && doneIdx >= 0 ? Math.min(100, Math.max(1, Math.round(((doneIdx + ratio) / total) * 100))) : 0;
      return { total, doneIdx, doneCount, pct, ratio };
    }

    function buildParkurBannerHtml(noteObj, celebrate = false) {
      const { total, doneIdx, doneCount, pct, ratio } = getParkurStats(noteObj);
      let msg = '🏁 Çalışma Parkuru hazır — Kartta "🚩 Buraya geldim" ya da metin seçip "🚩" ile işaretle';
      if (pct === 100) msg = `🏆 Tebrikler! Parkurun %100'ünü tamamladın!`;
      else if (pct >= 75) msg = `⚡ Son virajdasın! %${pct} tamamlandı — bitişe çok az kaldı!`;
      else if (pct >= 50) msg = `🌉 Köprüden geçtin, yarıyı devirdin! %${pct} tamamlandı!`;
      else if (pct >= 25) msg = `🪨 İlk engeli aştın! %${pct} tamamlandı — ritim harika!`;
      else if (pct > 0) msg = `👟 Harika başlangıç! Yolun %${pct}'i tamamlandı`;

      const clipW = Math.round(16 + 568 * (pct / 100));
      const runnerLeft = Math.min(96, Math.max(4, Math.round(2.5 + 95 * (pct / 100))));
      const runnerEmoji = pct === 100 ? '🏆' : pct > 0 ? '🏃' : '👟';
      const uid = 'pk_' + String(noteObj?.id || 'note').replace(/[^a-zA-Z0-9_]/g, '');
      const statusPill = total === 1
        ? `%${pct} tamam`
        : (ratio < 0.99 && doneIdx >= 0 ? `${doneCount}/${total} kart (içi %${Math.round(ratio * 100)})` : `${doneCount}/${total} kart`);
      const milestones = [
        { p: 0, icon: '🚩', left: 3, title: 'Başlangıç' },
        { p: 25, icon: '🪨', left: 26, title: '%25 Engel' },
        { p: 50, icon: '🌉', left: 50, title: '%50 Köprü' },
        { p: 75, icon: '⚡', left: 74, title: '%75 Rampa' },
        { p: 100, icon: '🏆', left: 97, title: '%100 Bitiş' }
      ];

      return `
        <div class="parkur-wrap ${celebrate ? 'celebrate' : ''}" id="noteProgressTrack">
          <div class="parkur-head">
            <span class="parkur-msg">${msg}</span>
            <span class="parkur-controls">
              <span>${statusPill}</span>
              ${doneIdx >= 0 ? `<button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="scrollToNoteProgress()" title="İşaretli konuma atla">📍 Git</button>` : ''}
              ${doneIdx >= 0 ? `<button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="clearNoteProgress()" title="Parkuru sıfırla">↺</button>` : ''}
            </span>
          </div>
          <div class="parkur-route-box" title="Kartlardaki 🚩 Buraya geldim butonuyla veya metin seçip 🚩 koyarak ilerleyin">
            <svg viewBox="0 0 600 36" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <clipPath id="${uid}_clip">
                  <rect x="0" y="0" width="${clipW}" height="36"></rect>
                </clipPath>
              </defs>
              <path d="M 16 20 C 62 6, 98 6, 138 20 C 178 33, 218 33, 258 20 C 298 6, 338 6, 378 20 C 418 33, 458 33, 498 20 C 534 9, 558 12, 584 18"
                    fill="none" stroke="var(--border-soft)" stroke-width="4.5" stroke-dasharray="7 5" stroke-linecap="round"></path>
              <path d="M 16 20 C 62 6, 98 6, 138 20 C 178 33, 218 33, 258 20 C 298 6, 338 6, 378 20 C 418 33, 458 33, 498 20 C 534 9, 558 12, 584 18"
                    fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" clip-path="url(#${uid}_clip)"></path>
            </svg>
            ${milestones.map(m => `<span class="parkur-milestone ${pct >= m.p && pct > 0 ? 'reached' : ''}" style="left:${m.left}%;" title="${m.title}">${m.icon}</span>`).join('')}
            <div class="parkur-runner" style="left:${runnerLeft}%;"><span>${runnerEmoji}</span><span>%${pct}</span></div>
          </div>
        </div>
      `;
    }

    function createProgressMarkerNode() {
      const m = document.createElement('div');
      m.className = 'so-progress-marker';
      m.setAttribute('data-so-marker', '1');
      m.setAttribute('contenteditable', 'false');
      m.innerHTML = '<span class="so-pm-flag">📍 Buraya Kadar Geldim</span><span class="so-pm-clear" onclick="event.stopPropagation();clearNoteProgress()" title="İşaretçiyi kaldır">✕</span>';
      return m;
    }

    function stripProgressMarkersFromNote(noteObj) {
      if (!noteObj || !Array.isArray(noteObj.blocks)) return;
      noteObj.blocks.forEach(b => {
        if (b && typeof b.html === 'string' && b.html.indexOf('so-progress-marker') !== -1) {
          const tmp = document.createElement('div');
          tmp.innerHTML = b.html;
          tmp.querySelectorAll('.so-progress-marker').forEach(el => el.remove());
          b.html = tmp.innerHTML;
        }
      });
    }

    let lastCelebrateNoteKey = '';
    function announceParkurProgress(note) {
      const { pct, doneCount, total } = getParkurStats(note);
      if (pct === 100) {
        showStudioToast(`🎉🏆 Tebrikler! "${note.title}" parkurunun %100'ünü tamamladın!`, null, null, 5500);
      } else if (pct >= 75) {
        showStudioToast(`⚡ Son viraj! %${pct} tamamlandı, bitişe çok az kaldı!`, null, null, 3800);
      } else if (pct >= 50) {
        showStudioToast(`🌉 Yarıyı devirdin! %${pct} tamamlandı, harika gidiyorsun!`, null, null, 3500);
      } else if (pct > 0) {
        showStudioToast(`📍 İlerleme kaydedildi: %${pct}` + (total > 1 ? ` (${doneCount}/${total} kart)` : ''), null, null, 2600);
      }
    }

    function toggleNoteProgressCheckpoint(blockId) {
      const note = getActiveNote();
      if (!note) return;
      const cardContent = document.querySelector(`#row_${blockId} .card-content`);
      const children = cardContent ? [...cardContent.children].filter(el => !el.classList.contains('so-progress-marker') && !el.classList.contains('a4-page-guide')) : [];

      // Tek kartlı veya çok bölümlü uzun kartlarda içerideki bölüm/başlık seçicisini aç (hem PC hem iPad okuma modunda çalışır)
      if (children.length > 4) {
        openCardSectionMarkerPicker(blockId, cardContent, children);
        return;
      }

      const removing = (note.progressBlockId === blockId);
      stripProgressMarkersFromNote(note);
      note.progressBlockId = removing ? null : blockId;
      note.progressRatio = removing ? 0 : 1;
      note.updatedAt = Date.now();
      lastCelebrateNoteKey = note.progressBlockId ? `${note.id}:${note.progressBlockId}` : '';
      saveDatabase();
      renderEditor();
      if (!removing) announceParkurProgress(note);
    }

    function openCardSectionMarkerPicker(blockId, cardContent, children) {
      const note = getActiveNote();
      if (!note) return;
      const body = document.getElementById('pickerModalBody');
      const blkIdx = note.blocks.findIndex(b => b.id === blockId);
      const totalBlocks = note.blocks.length || 1;
      document.getElementById('pickerModalTitle').textContent = '🚩 Bu Kartta Nereye Kadar Geldin?';

      const targets = [];
      const maxDirect = 18;
      const step = children.length > maxDirect ? Math.ceil(children.length / maxDirect) : 1;
      children.forEach((ch, idx) => {
        const txt = (ch.textContent || '').trim().replace(/\s+/g, ' ');
        if (!txt) return;
        const isHeading = /^H[1-6]$/.test(ch.tagName) || Boolean(ch.querySelector('strong, b') && txt.length <= 120);
        if (isHeading || idx % step === 0 || idx === children.length - 1) {
          const ratio = (idx + 1) / children.length;
          const totalPct = Math.min(100, Math.max(1, Math.round(((blkIdx + ratio) / totalBlocks) * 100)));
          targets.push({ idx, label: txt.slice(0, 72), isHeading, totalPct, ratio });
        }
      });

      const isThisCardActive = note.progressBlockId === blockId;
      let html = `
        <button class="picker-option-btn" style="background:var(--accent-soft);border-color:var(--accent);margin-bottom:8px;" onclick="setWholeCardAsProgress('${blockId}')">
          <span>✅ Bu Kartın Tamamını Bitirdim</span>
          <strong>%${Math.min(100, Math.round(((blkIdx + 1) / totalBlocks) * 100))}</strong>
        </button>
      `;
      if (isThisCardActive) {
        html += `
          <button class="picker-option-btn" style="color:#dc2626;margin-bottom:8px;" onclick="closeModal('pickerModal');clearNoteProgress()">
            <span>✕ Bu Nottaki İlerleme İşaretini Kaldır</span>
            <span>Sıfırla</span>
          </button>
        `;
      }
      html += `<div style="font-size:11.5px;color:var(--text-muted);margin:6px 0 6px;">Veya kart içinden tam kaldığın bölümü seç (marker eklenir; ✂️ Kes ile kartı o bölümden ikiye ayırabilirsiniz):</div>`;
      html += targets.map(t => `
        <div class="picker-option-btn" style="padding:5px 8px;" onclick="placeProgressMarkerAtChildIndex('${blockId}', ${t.idx})">
          <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${t.isHeading ? '📌 ' : '• '}${escapeHtml(t.label)}</span>
          <span style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
            ${t.idx > 0 ? `<button type="button" class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="event.stopPropagation();splitCardAtChildIndex('${blockId}', ${t.idx})" title="Kartı bu bölümün başından ikiye kes">✂️ Kes</button>` : ''}
            <small style="color:var(--accent);font-weight:700;">%${t.totalPct}</small>
          </span>
        </div>
      `).join('');

      body.innerHTML = html;
      document.getElementById('pickerModal').classList.add('open');
    }

    function setWholeCardAsProgress(blockId) {
      closeModal('pickerModal');
      const note = getActiveNote();
      if (!note) return;
      stripProgressMarkersFromNote(note);
      note.progressBlockId = blockId;
      note.progressRatio = 1;
      note.updatedAt = Date.now();
      lastCelebrateNoteKey = `${note.id}:${blockId}`;
      saveDatabase();
      renderEditor();
      announceParkurProgress(note);
    }

    function placeProgressMarkerAtChildIndex(blockId, childIdx) {
      closeModal('pickerModal');
      const note = getActiveNote();
      const blk = note?.blocks.find(b => b.id === blockId);
      const cardContent = document.querySelector(`#row_${blockId} .card-content`);
      if (!note || !blk || !cardContent) return;

      const children = [...cardContent.children].filter(el => !el.classList.contains('so-progress-marker') && !el.classList.contains('a4-page-guide'));
      const targetEl = children[childIdx];
      if (!targetEl) return setWholeCardAsProgress(blockId);

      stripProgressMarkersFromNote(note);
      cardContent.querySelectorAll('.so-progress-marker').forEach(el => el.remove());
      targetEl.parentNode.insertBefore(createProgressMarkerNode(), targetEl);
      blk.html = extractCleanEditorHtml(cardContent);

      note.progressBlockId = blockId;
      note.progressRatio = Math.min(1, Math.max(0.05, (childIdx + 1) / Math.max(1, children.length)));
      note.updatedAt = Date.now();
      lastCelebrateNoteKey = `${note.id}:${blockId}`;
      saveDatabase();
      renderEditor();
      announceParkurProgress(note);
    }

    function placeProgressMarkerAtSelection() {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const cardContent = node?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      const note = getActiveNote();
      const blk = note?.blocks.find(b => b.id === blockId);
      if (!note || !blk || !cardContent) return showLocalNotice('Lütfen işaretçi koymak için kart metni içinde bir yer seçin.');

      const children = [...cardContent.children].filter(el => !el.classList.contains('so-progress-marker') && !el.classList.contains('a4-page-guide'));
      let anchorChild = node;
      while (anchorChild && anchorChild.parentElement !== cardContent) {
        anchorChild = anchorChild.parentElement;
      }
      const idx = Math.max(0, children.indexOf(anchorChild));
      stripProgressMarkersFromNote(note);
      cardContent.querySelectorAll('.so-progress-marker').forEach(el => el.remove());

      if (anchorChild && anchorChild.parentElement === cardContent) {
        cardContent.insertBefore(createProgressMarkerNode(), anchorChild);
      } else {
        cardContent.appendChild(createProgressMarkerNode());
      }
      blk.html = extractCleanEditorHtml(cardContent);
      note.progressBlockId = blockId;
      note.progressRatio = Math.min(1, Math.max(0.05, (idx + 1) / Math.max(1, children.length)));
      note.updatedAt = Date.now();
      lastCelebrateNoteKey = `${note.id}:${blockId}`;
      if (typeof hideSelectionPopover === 'function') hideSelectionPopover(false);
      else {
        const pop = document.getElementById('selectionPopover');
        if (pop) pop.style.display = 'none';
      }
      sel.removeAllRanges();
      saveDatabase();
      renderEditor();
      announceParkurProgress(note);
    }

    function hasMeaningfulCardNode(node) {
      if (!node) return false;
      if (node.nodeType === 3) return /\S/.test(node.nodeValue || '');
      if (node.nodeType !== 1) return false;
      if (node.classList.contains('a4-page-guide') || node.classList.contains('auto-page-break-badge')) return false;
      if (/\S/.test(node.textContent || '')) return true;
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

    function extractSplitCardHalves(cardContent, { range = null, childNode = null } = {}) {
      if (!cardContent) return null;
      const rBefore = document.createRange();
      const rAfter = document.createRange();
      rBefore.setStart(cardContent, 0);
      rAfter.setEnd(cardContent, cardContent.childNodes.length);

      if (childNode && childNode.parentNode === cardContent) {
        rBefore.setEndBefore(childNode);
        rAfter.setStartBefore(childNode);
      } else if (range) {
        let sc = range.startContainer;
        let so = range.startOffset;
        const guardAncestor = (sc.nodeType === 1 ? sc : sc.parentElement)?.closest('.katex-display, .katex, .so-progress-marker, .fit-zoom-btn');
        if (guardAncestor && cardContent.contains(guardAncestor)) {
          rBefore.setEndBefore(guardAncestor);
          rAfter.setStartBefore(guardAncestor);
        } else {
          rBefore.setEnd(sc, so);
          rAfter.setStart(sc, so);
        }
      } else {
        return null;
      }

      const beforeTmp = document.createElement('div');
      const afterTmp = document.createElement('div');
      beforeTmp.appendChild(rBefore.cloneContents());
      afterTmp.appendChild(rAfter.cloneContents());
      trimSplitBoundaryNodes(beforeTmp, true);
      trimSplitBoundaryNodes(afterTmp, false);

      if (![...beforeTmp.childNodes].some(hasMeaningfulCardNode)) {
        showStudioToast('Kartın en başından kesilemez; bölmek istediğiniz bölümün başını seçin.', null, null, 3400);
        return null;
      }
      if (![...afterTmp.childNodes].some(hasMeaningfulCardNode)) {
        showStudioToast('Kartın en sonundan kesilemez; kesilen noktadan sonra içerik olmalıdır.', null, null, 3400);
        return null;
      }

      const markerInAfter = Boolean(afterTmp.querySelector('.so-progress-marker'));
      return {
        beforeHtml: extractCleanEditorHtml(beforeTmp),
        afterHtml: extractCleanEditorHtml(afterTmp),
        markerInAfter
      };
    }

    function commitCardSplit(note, blkIdx, halves) {
      if (!note || !halves || blkIdx < 0 || !note.blocks[blkIdx]) return;
      pushUndo('active');
      const blk = note.blocks[blkIdx];
      blk.html = halves.beforeHtml;
      const newBlk = {
        id: uid('blk'),
        role: '',
        pin: '',
        pageBreak: false,
        premisesHidden: false,
        sideNotesHidden: false,
        premises: [],
        html: halves.afterHtml,
        sideNotes: []
      };
      note.blocks.splice(blkIdx + 1, 0, newBlk);
      if (note.progressBlockId === blk.id && halves.markerInAfter) {
        note.progressBlockId = newBlk.id;
      }
      note.updatedAt = Date.now();
      saveDatabase();
      renderEditor();
      showStudioToast('✂️ Kart ikiye kesildi.', '↩ Geri Al', () => undoLastAction(), 4500);
      requestAnimationFrame(() => {
        document.getElementById('row_' + newBlk.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }

    function splitCardAtSelection() {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const cardContent = node?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      const note = getActiveNote();
      const blkIdx = note ? note.blocks.findIndex(b => b.id === blockId) : -1;
      if (typeof hideSelectionPopover === 'function') hideSelectionPopover(false);
      else {
        const pop = document.getElementById('selectionPopover');
        if (pop) pop.style.display = 'none';
      }
      if (!note || blkIdx < 0 || !cardContent) {
        showStudioToast('Kartı kesmek için lütfen kart metni içinden bir nokta veya bölüm seçin.', null, null, 3400);
        return;
      }
      const halves = extractSplitCardHalves(cardContent, { range });
      sel.removeAllRanges();
      if (!halves) return;
      commitCardSplit(note, blkIdx, halves);
    }

    function splitCardAtChildIndex(blockId, childIdx) {
      closeModal('pickerModal');
      const note = getActiveNote();
      const blkIdx = note ? note.blocks.findIndex(b => b.id === blockId) : -1;
      const cardContent = document.querySelector(`#row_${blockId} .card-content`);
      if (!note || blkIdx < 0 || !cardContent) return;
      const children = [...cardContent.children].filter(el => !el.classList.contains('so-progress-marker') && !el.classList.contains('a4-page-guide'));
      const targetEl = children[childIdx];
      if (!targetEl) return;
      const halves = extractSplitCardHalves(cardContent, { childNode: targetEl });
      if (!halves) return;
      commitCardSplit(note, blkIdx, halves);
    }

    function scrollToNoteProgress() {
      const marker = document.querySelector('#editorContainer .so-progress-marker');
      if (marker) {
        marker.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      const note = getActiveNote();
      if (note?.progressBlockId) scrollToBlock(note.progressBlockId);
    }

    function clearNoteProgress() {
      const note = getActiveNote();
      if (!note) return;
      stripProgressMarkersFromNote(note);
      note.progressBlockId = null;
      note.progressRatio = 0;
      note.updatedAt = Date.now();
      saveDatabase();
      renderEditor();
    }

    function renderEditor() {
      const container = document.getElementById('editorContainer');
      const note = getActiveNote();
      updateBulkMoveBar();
      updateGlobalBatteryGauge();
      applySettingsToDOM();

      const topPinBtn = document.getElementById('btnTopbarPins');
      const topPinBadge = document.getElementById('topbarPinBadge');

      if (!note) {
        editingBlockId = null;
        document.getElementById('topbarCrumb').textContent = 'Kütüphanem / Sohbet Okulu';
        if (topPinBadge) topPinBadge.textContent = '0';
        container.innerHTML = `<div style="text-align:center;padding:60px 20px;color:var(--text-muted);">Sol panelden yeni bir ders notu oluşturun.</div>`;
        renderRightDrawer();
        return;
      }

      if (editingBlockId && !note.blocks.some(b => b.id === editingBlockId)) {
        editingBlockId = null;
      }

      document.getElementById('topbarCrumb').textContent = note.isQuickPool
        ? `Kütüphanem > ⚡ Hızlı Notlar > ${note.title}`
        : `Kütüphanem > ${getFolderBreadcrumb(note.folderId)}`;

      const redCount = countNotePinTotal(note, 'red');
      const yellowCount = countNotePinTotal(note, 'yellow');
      const purpleCount = countNotePinTotal(note, 'purple');
      const hlCount = note.blocks.filter(b => /<mark\b/i.test(b.html || '')).length;
      const totalPins = redCount + yellowCount + purpleCount;
      const copiedCardsCount = getCopiedStudioCards().length;

      if (topPinBadge) topPinBadge.textContent = totalPins;
      if (topPinBtn) {
        const isAllPins = activeMultiFilters.has('red') && activeMultiFilters.has('yellow') && activeMultiFilters.has('purple') && !activeMultiFilters.has('highlight');
        topPinBtn.classList.toggle('active', isAllPins);
      }

      const noteBytes = estimateNoteBytesFast(note);
      const noteKb = Math.max(1, Math.round(noteBytes / 1024));
      const noteSizeCls = noteKb >= 920 ? 'danger' : noteKb >= 750 ? 'warn' : '';
      const filteredList = note.blocks.map((b, i) => ({ b, i })).filter(({ b }) => blockMatchesMultiFilter(b));

      const parkurStats = getParkurStats(note);
      const celebrateNow = Boolean(note.progressBlockId && lastCelebrateNoteKey === `${note.id}:${note.progressBlockId}`);
      lastCelebrateNoteKey = '';

      let html = `
        <!-- KOMPAKT NOT BAŞLIĞI + KÜÇÜK İSTATİSTİKLER & 1MB SINIR GÖSTERGESİ -->
        <header class="note-header-compact">
          <div class="note-header-title-wrap">
            <input class="note-title-input" value="${escapeAttr(note.title)}" ${isReadMode() ? 'readonly' : ''} oninput="scheduleNoteTitleSync(this.value)" onchange="updateNoteTitle(this.value)" placeholder="Ders veya Konu Başlığı..." />
            <div class="note-tiny-stats">
              <span>${new Date(note.updatedAt).toLocaleDateString('tr-TR', { day:'numeric', month:'short', year:'numeric' })}</span>
              <span>·</span>
              <span class="tiny-stat-pill">🗂️ ${note.blocks.length} kart</span>
              <span class="note-size-pill ${noteSizeCls}" title="Tekil not bulut belge boyutu (Not başı maksimum sınır: 1 MB)">${noteKb} KB / 1 MB</span>
            </div>
          </div>
          <div class="note-header-actions">
            <button class="tool-btn ${inNoteSearchOpen ? 'active' : ''}" onclick="toggleInNoteSearchBar()" title="Bu notun içinde kelime veya formül ara">🔍 Not İçi Ara</button>
            <button class="tool-btn" onclick="undoLastAction()" title="Son Değişikliği Geri Al (Ctrl+Z)">↩ Geri Al (${undoStack.length})</button>
            ${copiedCardsCount > 0 ? `<button class="tool-btn active" onclick="pasteCopiedStudioCardsAt(${note.blocks.length - 1})" title="Kopyaladığınız orijinal kartı bu nota yapıştırın">📥 Kart Yapıştır (${copiedCardsCount})</button>` : ''}
            <button class="tool-btn" onclick="openTransferModal({ target: 'active', tab: 'paste' })" title="Kopyaladığın mesajı şablonu bozmadan aktif nota ekle">📥 Mesaj Ekle</button>
            <button class="tool-btn active" onclick="addCardAtEnd()">+ Kart ekle</button>
          </div>
        </header>

        ${note.conflictRemote ? `
        <div class="conflict-warning-banner" onclick="openNoteConflictModal('${note.id}')">
          <span>⚠️ <strong>Çakışma Tespit Edildi:</strong> Bu not hem bu cihazda hem de <strong>${escapeHtml(note.conflictRemote.lastDevice || 'Diğer Cihaz')}</strong> üzerinde farklı düzenlenmiş.</span>
          <button class="tool-btn active" style="height:30px;font-size:12px;flex-shrink:0;" onclick="event.stopPropagation();openNoteConflictModal('${note.id}')">Karşılaştır ve Çöz</button>
        </div>
        ` : ''}

        <!-- NOT İÇİ CANLI ARAMA ÇUBUĞU -->
        <div class="in-note-search-bar ${inNoteSearchOpen ? 'open' : ''}" id="inNoteSearchBar">
          <input type="text" id="inNoteSearchInput" class="in-note-search-input" value="${escapeAttr(inNoteSearchQuery)}" placeholder="Bu not içinde kelime, formül ara..." oninput="runInNoteSearch(this.value)" />
          <span id="inNoteSearchCount" style="font-size:11.5px;font-weight:700;color:var(--text-muted);white-space:nowrap;">0 / 0</span>
          <button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="stepInNoteMatch(-1)" title="Önceki Eşleşme">▲</button>
          <button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="stepInNoteMatch(1)" title="Sonraki Eşleşme">▼</button>
          <button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="switchInNoteToGlobalSearch()" title="Tüm notlarda ara">📚 Tümü</button>
          <button class="card-mini-btn" onclick="closeInNoteSearchBar()" title="Aramayı Kapat">✕</button>
        </div>

        <!-- NOT TEPESİNE HIZLI GEZİNTİ, ÇOKLU SÜZGEÇ & ENGELLİ ÇALIŞMA PARKURU -->
        <div class="sticky-note-nav ${mobileNavBarExpanded ? '' : 'mob-collapsed'}" id="stickyNoteNav">
          <button class="sticky-nav-mobile-toggle" onclick="toggleMobileNavBar()">
            <span>🧭 Gezinti, Pin &amp; Parkur (%${parkurStats.pct}) ${activeMultiFilters.size > 0 ? `(${activeMultiFilters.size} süzgeç)` : ''} ${db.settings.spotlightOn ? '· ⛶ Odak' : ''}</span>
            <span>${mobileNavBarExpanded ? '▴ Kapat' : '▾ Aç'}</span>
          </button>
          <div class="sticky-nav-filters">
            <button class="multi-chip ${activeMultiFilters.size === 0 ? 'active' : ''}" onclick="toggleMultiFilterChip('all')">Tümü (${note.blocks.length})</button>
            <button class="multi-chip ${activeMultiFilters.has('red') ? 'active' : ''}" onclick="toggleMultiFilterChip('red')" title="Anlamadım">🔴 ${redCount}</button>
            <button class="multi-chip ${activeMultiFilters.has('yellow') ? 'active' : ''}" onclick="toggleMultiFilterChip('yellow')" title="Tekrar Bak">🟡 ${yellowCount}</button>
            <button class="multi-chip ${activeMultiFilters.has('purple') ? 'active' : ''}" onclick="toggleMultiFilterChip('purple')" title="Kritik">🟣 ${purpleCount}</button>
            <button class="multi-chip ${activeMultiFilters.has('highlight') ? 'active' : ''}" onclick="toggleMultiFilterChip('highlight')" title="Vurgulananlar">🖍️ ${hlCount}</button>
            <button class="multi-chip ${db.settings.spotlightOn ? 'active' : ''}" id="stickySpotlightBtn" onclick="toggleSpotlight()" title="Sadece işaretli kartları parlak bırak, araları karart">⛶ ${db.settings.spotlightOn ? 'Odak: Açık' : 'Odak'}</button>
          </div>
          <div class="sticky-nav-jump">
            <select class="nav-jump-select" onchange="if(this.value){handleNavJumpSelect(this.value);this.value='';}" title="Kart veya satır içi işaret seçerek hızlı atla">
              <option value="">☰ Karta / İşarete git (${filteredList.length})...</option>
              ${filteredList.map(({ b, i }) => {
                const prev = stripHtml(b.html).slice(0, 80).trim() || b.role || 'Boş kart';
                const pIcon = b.pin === 'red' ? '🔴 ' : b.pin === 'yellow' ? '🟡 ' : b.pin === 'purple' ? '🟣 ' : '';
                let opts = `<option value="${b.id}">#${String(i + 1).padStart(2, '0')} · ${pIcon}${escapeAttr(prev.slice(0, 42))}</option>`;
                if (b.html && /data-inline-pin=/i.test(b.html)) {
                  const tmpRe = /<div[^>]*class=["'][^"']*inline-pin-callout[^"']*["'][^>]*id=["'](ipin_[^"']+)["'][^>]*data-inline-pin=["'](red|yellow|purple)["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
                  let im;
                  while ((im = tmpRe.exec(b.html)) !== null) {
                    const ic = im[2] === 'red' ? '🔴' : im[2] === 'yellow' ? '🟡' : '🟣';
                    const txt = stripHtml(im[3]).replace(/^(🔴 Anlamadım|🟡 Tekrar|🟣 Önemli)\s*(✕\s*Kaldır)?\s*/i, '').slice(0, 38);
                    opts += `<option value="inline:${im[1]}:${b.id}">  ↳ ${ic} ${escapeAttr(txt || 'İşaretli nokta')}</option>`;
                  }
                }
                return opts;
              }).join('')}
            </select>
            <button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="jumpFilteredCard(-1)" title="Önceki Kart">▲</button>
            <button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-subtle);" onclick="jumpFilteredCard(1)" title="Sonraki Kart">▼</button>
          </div>
          ${buildParkurBannerHtml(note, celebrateNow)}
        </div>
      `;

      if (activeMultiFilters.size > 0) {
        const labels = { red: '🔴 Anlamadım', yellow: '🟡 Tekrar', purple: '🟣 Önemli', highlight: '🖍️ Vurgulu' };
        const activeNames = [...activeMultiFilters].map(k => labels[k] || k).join(' + ');
        html += `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-radius:11px;background:var(--accent-soft);margin-bottom:12px;gap:8px;flex-wrap:wrap;font-size:12px;">
            <span>🔍 Aktif çoklu süzgeç: <strong>${activeNames}</strong></span>
            <div style="display:flex;gap:6px;">
              ${activeMultiFilters.has('highlight') && hlCount > 0 ? `<button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-paper);" onclick="copyAllHighlights()">📋 Vurguları Kopyala</button>` : ''}
              <button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-paper);" onclick="toggleMultiFilterChip('all')">✕ Süzgeci Temizle</button>
            </div>
          </div>
        `;
      }

      note.blocks.forEach((blk, idx) => {
        const premises = ensureIndependentPremises(blk);
        const sideNotes = blk.sideNotes || [];
        const rightSides = sideNotes.filter(s => (s.pos || 'right') === 'right');
        const bottomSides = sideNotes.filter(s => (s.pos || 'right') === 'bottom');

        const hasPin = Boolean(blk.pin) || /data-(?:inline|box)-pin=/i.test(blk.html || '');
        const hasHl = /<mark\b/i.test(blk.html || '');
        const isBulkSel = selectedBlockIds.has(blk.id);
        const isVisible = blockMatchesMultiFilter(blk);
        const showDictationMove = blk.dictationCreatedAt && (Date.now() - blk.dictationCreatedAt < 30000);
        const remainSec = showDictationMove ? Math.max(1, Math.ceil((30000 - (Date.now() - blk.dictationCreatedAt)) / 1000)) : 0;
        const numStr = '#' + String(idx + 1).padStart(2, '0');
        const optionalRole = (blk.role || '').trim();
        const isCheckpoint = parkurStats.doneIdx === idx;
        const isPassed = parkurStats.doneIdx > idx;

        html += `
          <div class="block-row ${hasPin ? 'has-pin' : ''} ${hasHl ? 'has-highlight' : ''} ${blk.pageBreak ? 'page-break-before' : ''} ${blk.sideNotesHidden ? 'side-notes-hidden' : ''} ${!isVisible ? 'filtered-out' : ''} ${isReadMode() && editingBlockId === blk.id ? 'single-editing' : ''}" id="row_${blk.id}">
            <article class="lesson-card ${isBulkSel ? 'bulk-selected' : ''} ${isCheckpoint ? 'is-checkpoint' : isPassed ? 'is-passed' : ''}" data-pin="${blk.pin || ''}">
              <div class="card-toolbar">
                <div class="card-left-meta">
                  <input type="checkbox" class="card-bulk-chk" ${isBulkSel ? 'checked' : ''} onchange="toggleBlockBulkSelect('${blk.id}')" title="Çoklu taşımak veya aktarmak için kartı seç" />
                  <span class="card-index-num">${numStr}</span>
                  ${optionalRole ? `<span class="card-optional-tag">${escapeHtml(optionalRole)}</span>` : ''}
                  ${blk.pageBreak ? `<span class="card-optional-tag" title="PDF sayfa kesmesi aktif">📄 Sayfa Kesmesi</span>` : ''}
                </div>
                <div class="card-actions">
                  <button class="card-mini-btn card-edit-btn" onpointerdown="event.preventDefault()" onclick="toggleSingleCardEdit('${blk.id}')" title="Yalnız bu kartı düzenle">${editingBlockId === blk.id ? '✓' : '✏️'}</button>
                  ${note.blocks.length > 1 ? `
                    <button class="card-mini-btn card-move-btn" onclick="moveSingleBlock(${idx}, -1)" title="Kartı Yukarı Taşı" ${idx === 0 ? 'disabled style="opacity:0.35;"' : ''}>↑</button>
                    <button class="card-mini-btn card-move-btn" onclick="moveSingleBlock(${idx}, 1)" title="Kartı Aşağı Taşı" ${idx === note.blocks.length - 1 ? 'disabled style="opacity:0.35;"' : ''}>↓</button>
                  ` : ''}
                  ${idx > 0 ? `<button class="card-mini-btn card-merge-btn" onclick="mergeBlockWithPrevious('${blk.id}')" title="Üstteki kartla birleştir">⬆️ <span class="card-btn-lbl">Birleştir</span></button>` : ''}
                  <button class="card-mini-btn" onclick="copySingleStudioCard('${blk.id}')" title="Kartı Orijinal Yapısıyla Kopyala">📋</button>
                  <button class="card-mini-btn" onclick="openSendBlocksToNoteModal(['${blk.id}'])" title="Bu Kartı Başka Nota Gönder / Taşı">📤</button>
                  <button class="card-mini-btn parkur-btn ${isCheckpoint ? 'active-checkpoint' : isPassed ? 'passed-checkpoint' : ''}" onclick="toggleNoteProgressCheckpoint('${blk.id}')" title="Çalışma parkurunda buraya kadar geldiğini işaretle">${isCheckpoint ? '📍 <span class="parkur-btn-text">Buradayım</span>' : isPassed ? '✓ <span class="parkur-btn-text">Geçildi</span>' : '🚩 <span class="parkur-btn-text">Buraya geldim</span>'}</button>
                  <button class="card-mini-btn ${blk.pin === 'red' ? 'pin-active' : ''}" onclick="toggleBlockPin('${blk.id}', 'red')" title="Anlamadım">🔴 <span class="pin-label-text">Anlamadım</span></button>
                  <button class="card-mini-btn ${blk.pin === 'yellow' ? 'pin-active' : ''}" onclick="toggleBlockPin('${blk.id}', 'yellow')" title="Tekrar">🟡 <span class="pin-label-text">Tekrar</span></button>
                  <button class="card-mini-btn ${blk.pin === 'purple' ? 'pin-active' : ''}" onclick="toggleBlockPin('${blk.id}', 'purple')" title="Önemli">🟣 <span class="pin-label-text">Önemli</span></button>
                  <button class="card-mini-btn card-sidenote-btn" onclick="addSideNote('${blk.id}', 'right')" title="Sağa Yan Not Ekle">📝</button>
                  <button class="card-mini-btn" onclick="toggleCardDropdown(event, '${blk.id}')" title="Diğer Kart Seçenekleri">•••</button>

                  <!-- AÇILIR METİN AÇIKLAMALI KART SEÇENEKLERİ MENÜSÜ -->
                  <div class="card-dropdown-menu" id="cardMenu_${blk.id}" onclick="event.stopPropagation()">
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); copySingleStudioCard('${blk.id}')">
                      <span>📋</span><span>Kartı Kopyala (Orijinal Kart)</span>
                    </button>
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); openSendBlocksToNoteModal(['${blk.id}'])">
                      <span>📤</span><span>Başka Nota Gönder / Taşı</span>
                    </button>
                    ${copiedCardsCount > 0 ? `
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); pasteCopiedStudioCardsAt(${idx})">
                      <span>📥</span><span>Altına Kopyalanan Kartı Yapıştır (${copiedCardsCount})</span>
                    </button>
                    ` : ''}
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); openTransferModal({ target: 'after-block', afterBlockId: '${blk.id}', tab: 'paste' })">
                      <span>📥</span><span>Altına Mesaj Yapıştır</span>
                    </button>
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); openZoomInspectForBlock('${blk.id}')">
                      <span>🔍</span><span>Tam Ekran / Zoom İncele</span>
                    </button>
                    ${/<\s*table\b/i.test(blk.html || '') ? `
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); openTableEditorForCard('${blk.id}')">
                      <span>⊞</span><span>Tabloyu Düzenle (Sütun/Çizgi)</span>
                    </button>
                    ` : ''}
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); startDictationForTarget('card', '${blk.id}')">
                      <span>🎙️</span><span>Bu Karta Dikte Et</span>
                    </button>
                    <label class="dropdown-menu-item" style="cursor:pointer;">
                      <span>📷</span><span>Fotoğraf / Görsel Ekle</span>
                      <input type="file" accept="image/*" hidden onchange="closeAllCardDropdowns(); attachImageToTarget(event, 'card', '${blk.id}')" />
                    </label>
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); insertInkBlockInCard('${blk.id}')">
                      <span>🖊️</span><span>Çizim Tuvali Ekle</span>
                    </button>
                    ${idx > 0 ? `
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); mergeBlockWithPrevious('${blk.id}')">
                      <span>⬆️</span><span>Üstteki Kartla Birleştir</span>
                    </button>
                    ` : ''}
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); moveSingleBlock(${idx}, -1)">
                      <span>⬆</span><span>Kartı Yukarı Taşı</span>
                    </button>
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); moveSingleBlock(${idx}, 1)">
                      <span>⬇</span><span>Kartı Aşağı Taşı</span>
                    </button>
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); duplicateBlock('${blk.id}')">
                      <span>📑</span><span>Kartı Çoğalt</span>
                    </button>
                    <button class="dropdown-menu-item" onclick="sendSingleCardToQuickPool('${blk.id}')">
                      <span>⚡</span><span>Hızlı Notlara Kopyala</span>
                    </button>
                    <button class="dropdown-menu-item" onclick="editCardOptionalTag('${blk.id}')">
                      <span>🏷️</span><span>Kart Etiketi Yaz / Düzenle</span>
                    </button>
                    <button class="dropdown-menu-item" onclick="closeAllCardDropdowns(); togglePageBreak('${blk.id}')">
                      <span>📄</span><span>${blk.pageBreak ? 'Sayfa Kesmesini Kaldır' : 'PDF Sayfa Kesmesi Ekle'}</span>
                    </button>
                    <div class="dropdown-sep"></div>
                    <button class="dropdown-menu-item danger" onclick="closeAllCardDropdowns(); deleteBlock('${blk.id}')">
                      <span>🗑</span><span>Kartı Sil</span>
                    </button>
                  </div>
                </div>
              </div>

              ${showDictationMove ? `
                <div class="dictation-ttl-bar" id="ttl_${blk.id}">
                  <span>🎙️ Yeni dikte kartı (<strong>${remainSec} sn</strong> içinde sadece bu kartı ayırabilirsiniz)</span>
                  <button class="tool-btn active" style="height:30px;font-size:11px;padding:0 10px;" onclick="moveSingleDictationBlockToQuickPool('${blk.id}')">⚡ Hızlı Nota Taşı</button>
                </div>
              ` : ''}

              <div class="card-content" contenteditable="${isCardEditable(blk.id) ? 'true' : 'false'}"
                   onfocus="setFocusTarget('card', '${blk.id}')"
                   onpaste="handleSmartPaste(event, '${blk.id}')"
                   onblur="saveBlockHtml('${blk.id}', extractCleanEditorHtml(this), this)">${blk.html}</div>

              <!-- BAĞIMSIZ ÖNCÜL KUTULARI + DOKUNMATİK KÖŞE BOYUTLANDIRMA -->
              ${premises.length > 0 ? `
                <div class="premises-stack ${blk.premisesHidden ? 'hidden' : ''}">
                  ${premises.map((pr, pIdx) => {
                    const customStyle = `${pr.customW ? `width:${pr.customW};` : ''}${pr.customH ? `height:${pr.customH};` : ''}`;
                    return `
                      <div class="independent-premise-box align-${pr.align || 'full'}" data-premise-id="${pr.id}" style="${customStyle}">
                        <div class="premise-box-head">
                          <span>📌 Öncül ${ROMANS[pIdx] || (pIdx + 1) + '.'}</span>
                          <div style="display:flex;align-items:center;gap:2px;flex-wrap:wrap;">
                            <button class="card-mini-btn" onclick="setIndependentPremiseAlign('${blk.id}', '${pr.id}', 'left')">◧ Sol</button>
                            <button class="card-mini-btn" onclick="setIndependentPremiseAlign('${blk.id}', '${pr.id}', 'full')">↔ Tam</button>
                            <button class="card-mini-btn" onclick="setIndependentPremiseAlign('${blk.id}', '${pr.id}', 'right')">◨ Sağ</button>
                            <button class="card-mini-btn" onclick="resetBoxAutoSize('premise', '${blk.id}', '${pr.id}')" title="Otomatik Boyut">↺ Oto</button>
                            <button class="card-mini-btn premise-ink-btn" onclick="insertInkBlockInPremise('${blk.id}', '${pr.id}')" title="Öncül kutusuna çizim tuvali ekle">🖊️</button>
                            <button class="card-mini-btn" onclick="startDictationForTarget('premise', '${blk.id}', null, '${pr.id}')" title="Öncüle Dikte Et">🎙️</button>
                            <label class="card-mini-btn" style="cursor:pointer;" title="Öncüle Fotoğraf Ekle">📷<input type="file" accept="image/*" hidden onchange="attachImageToTarget(event, 'premise', '${blk.id}', null, '${pr.id}')" /></label>
                            <button class="card-mini-btn" onclick="deleteIndependentPremise('${blk.id}', '${pr.id}')" title="Öncülü Sil">✕</button>
                          </div>
                        </div>
                        <div class="premise-box-content">
                          <div class="premise-text-area" contenteditable="${isCardEditable(blk.id) ? 'true' : 'false'}"
                               onfocus="setFocusTarget('premise', '${blk.id}', null, '${pr.id}')"
                               onblur="updateIndependentPremiseHtml('${blk.id}', '${pr.id}', extractCleanEditorHtml(this), this)">${pr.html}</div>
                          ${pr.mediaHtml ? `<div class="premise-media-area">${pr.mediaHtml}</div>` : ''}
                        </div>
                        <span class="touch-resize-grip" onpointerdown="startTouchBoxResize(event, 'premise', '${blk.id}', '${pr.id}')" title="Sürükleyerek Boyutlandır">↘</span>
                      </div>
                    `;
                  }).join('')}
                </div>
              ` : ''}

              <!-- SADE KART ALT ÇUBUĞU -->
              <div class="card-bottom-bar">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <button class="card-mini-btn card-add-ink-btn" style="border:1px solid var(--border-soft);" onclick="insertInkBlockInCard('${blk.id}')" title="Bu karta sınırsız uzayan çizim tuvali ekle">🖊️ Çizim Ekle</button>
                  <button class="card-mini-btn" style="border:1px solid var(--border-soft);" onclick="addIndependentPremise('${blk.id}')">➕ Öncül Ekle (${ROMANS[premises.length] || 'Yeni'})</button>
                  ${premises.length > 0 ? `
                    <button class="card-mini-btn" onclick="togglePremisesVisibility('${blk.id}')">
                      ${blk.premisesHidden ? `👁️ Öncülleri Aç (${premises.length})` : `🙈 Öncülleri Kapa (${premises.length})`}
                    </button>
                  ` : ''}
                  ${sideNotes.length > 0 ? `
                    <button class="card-mini-btn" onclick="toggleCardSideNotesVisibility('${blk.id}')">
                      ${blk.sideNotesHidden ? `👁️ Yan Notları Aç (${sideNotes.length})` : `🙈 Yan Notları Kapa (${sideNotes.length})`}
                    </button>
                  ` : ''}
                </div>
                <button class="card-mini-btn" onclick="addSideNote('${blk.id}', 'bottom')">⬇ Alta Geniş Yan Not</button>
              </div>
            </article>

            ${rightSides.length > 0 ? `
              <div class="side-right-column side-dropzone"
                   ondragover="onSideDragOver(event)"
                   ondragleave="onSideDragLeave(event)"
                   ondrop="onSideDrop(event, '${blk.id}', 'right')">
                ${rightSides.map((sn, sIdx) => renderSingleSideNoteHtml(blk.id, sn, sIdx)).join('')}
              </div>
            ` : ''}

            ${sideNotes.length > 0 ? `
              <div class="side-bottom-row side-dropzone"
                   style="${bottomSides.length === 0 ? 'display:none;' : ''}"
                   data-has-bottom="${bottomSides.length > 0 ? '1' : '0'}"
                   ondragover="onSideDragOver(event)"
                   ondragleave="onSideDragLeave(event)"
                   ondrop="onSideDrop(event, '${blk.id}', 'bottom')">
                ${bottomSides.map((sn, sIdx) => renderSingleSideNoteHtml(blk.id, sn, sIdx)).join('')}
              </div>
            ` : ''}
          </div>
          ${isVisible ? `
            <div class="insert-strip" style="gap:8px;">
              <button class="insert-pill" onclick="insertCardAfter(${idx})">+ Araya ekle</button>
              <button class="insert-pill" onclick="insertInkCardAfter(${idx})" title="Araya yeni çizim kartı ekle">+ 🖊️ Çizim Kartı</button>
              ${copiedCardsCount > 0 ? `<button class="insert-pill" style="border-color:var(--accent);color:var(--accent);" onclick="pasteCopiedStudioCardsAt(${idx})">📥 Kopyalanan Kartı Buraya Yapıştır (${copiedCardsCount})</button>` : ''}
            </div>
          ` : ''}
        `;
      });

      if (note.isQuickPool) {
        html += `
          <div style="margin-top:18px;padding:14px 16px;border-radius:14px;background:var(--accent-soft);border:1px dashed var(--accent);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;font-size:13px;">
            <div>
              <strong>⚡ Bu bir geçici Hızlı Not</strong>
              <div style="font-size:12px;color:var(--text-muted);">Çalışmanız bittiyse kalıcı bir ders klasörüne aktarabilirsiniz:</div>
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              <select id="bottomFolderPicker" class="tool-btn">
                ${db.folders.map(f => `<option value="${f.id}">📁 ${escapeHtml(f.name)}</option>`).join('')}
              </select>
              <button class="tool-btn active" onclick="moveActiveQuickNoteToFolder(document.getElementById('bottomFolderPicker').value)">Klasöre Taşı →</button>
            </div>
          </div>
        `;
      }

      suppressBlurSaveDepth++;
      try {
        container.innerHTML = html;
      } finally {
        suppressBlurSaveDepth--;
      }
      container.querySelectorAll('.inline-photo-card').forEach(card => {
        const bar = card.querySelector('.inline-photo-bar');
        if (bar && !bar.querySelector('.photo-ink-btn') && card.id) {
          const btn = document.createElement('button');
          btn.className = 'card-mini-btn photo-ink-btn';
          btn.title = 'Görsel üzerine kalemle çiz / işaretle';
          btn.textContent = '🖊️ Üzerine Çiz';
          btn.setAttribute('onclick', `openInkOnPhoto('${card.id}')`);
          bar.insertBefore(btn, bar.firstChild);
        }
      });
      container.querySelectorAll('.inline-photo-card img').forEach(im => {
        im.style.cursor = 'zoom-in';
        im.onclick = async () => {
          const pCard = im.closest('.inline-photo-card');
          if (pCard && pCard.classList.contains('ink-annotating')) return;
          const h = im.getAttribute('data-asset');
          if (h && !im.getAttribute('src')) {
            const url = await window.soAssets?.getAssetObjectUrl?.(h, { fetchCloud: true });
            if (url) im.setAttribute('src', url);
          }
          if (im.getAttribute('src')) openPhotoLightbox(im.src);
        };
      });
      if (typeof applyKeyboardLockToDom === 'function') applyKeyboardLockToDom(container);
      renderMathInContainer(container);
      decorateInlineNoteBoxesInContainer(container);
      applyBoxPinIsolationInContainer(container, note);
      autoFitWideBlocksInContainer(container);
      requestAnimationFrame(() => {
        renderA4PageGuides();
        if (inNoteSearchOpen && inNoteSearchQuery.trim()) {
          applyInNoteSearchHighlights(false);
        }
        if (typeof updateScrollNavActiveCard === 'function') {
          updateScrollNavActiveCard(true);
        }
      });
      renderRightDrawer();
    }

    function renderSingleSideNoteHtml(blockId, sn, idx) {
      const pos = sn.pos || 'right';
      const offsetTop = Number(sn.offsetTop || 0);
      const customStyle = `${pos === 'right' && offsetTop > 0 ? `margin-top:${offsetTop}px;` : ''}${sn.customW ? `width:${sn.customW};` : ''}${sn.customH ? `height:${sn.customH};` : ''}`;
      return `
        <div class="side-note-box" style="${customStyle}" draggable="${isReadMode() ? 'false' : 'true'}"
             ondragstart="onSideDragStart(event, '${blockId}', '${sn.id}')"
             ondragend="onSideDragEnd()">
          <div class="side-note-head" title="Uzun kartın yanında istediğiniz hizaya getirin veya sağ alt köşeden çekerek boyutlandırın">
            <span>⠿ 📝 Yan Not</span>
            <div style="display:flex;align-items:center;gap:2px;flex-wrap:wrap;">
              ${pos === 'right' ? `
                <button class="card-mini-btn" onclick="nudgeSideNoteOffset('${blockId}', '${sn.id}', -36)" title="Yukarı Kaydır">▲</button>
                <button class="card-mini-btn" onclick="nudgeSideNoteOffset('${blockId}', '${sn.id}', 36)" title="Uzun Kartın Aşağısına Hizala">▼</button>
              ` : ''}
              <button class="card-mini-btn" onclick="toggleSingleSidePos('${blockId}', '${sn.id}')">${pos === 'right' ? '⬇ Alta' : '➡ Yana'}</button>
              <button class="card-mini-btn" onclick="resetBoxAutoSize('side', '${blockId}', '${sn.id}')" title="Otomatik Boyut & Üst Hiza">↺ Oto</button>
              <button class="card-mini-btn" onclick="startDictationForTarget('side', '${blockId}', '${sn.id}')" title="Yan Nota Dikte Et">🎙️</button>
              <label class="card-mini-btn" style="cursor:pointer;" title="Yan Nota Fotoğraf Ekle">📷<input type="file" accept="image/*" hidden onchange="attachImageToTarget(event, 'side', '${blockId}', '${sn.id}')" /></label>
              <button class="card-mini-btn" onclick="deleteSideNote('${blockId}', '${sn.id}')" title="Sil">✕</button>
            </div>
          </div>
          <div class="side-note-body" contenteditable="${isCardEditable(blockId) ? 'true' : 'false'}"
               onfocus="setFocusTarget('side', '${blockId}', '${sn.id}')"
               onblur="updateSideNoteHtml('${blockId}', '${sn.id}', extractCleanEditorHtml(this), this)">${sn.html ?? escapeHtml(sn.text || '')}</div>
          <span class="touch-resize-grip" onpointerdown="startTouchBoxResize(event, 'side', '${blockId}', '${sn.id}')" title="Sürükleyerek Boyutlandır">↘</span>
        </div>
      `;
    }

    function nudgeSideNoteOffset(blockId, snId, deltaPx) {
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      const sn = blk?.sideNotes?.find(s => s.id === snId);
      if (!sn) return;
      sn.offsetTop = Math.max(0, Number(sn.offsetTop || 0) + deltaPx);
      saveDatabase(); renderEditor();
    }

    function addIndependentPremise(blockId) {
      const note = getActiveNote();
      const blk = note?.blocks.find(b => b.id === blockId);
      if (!blk) return;
      ensureIndependentPremises(blk);
      blk.premisesHidden = false;
      blk.premises.push({ id: 'pr_' + Date.now(), align: 'full', customW: '', customH: '', html: 'Öncül metnini yazın veya dikte edin...', mediaHtml: '' });
      note.updatedAt = Date.now();
      saveDatabase(); renderEditor();
    }

    function togglePremisesVisibility(blockId) {
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      if (!blk) return;
      blk.premisesHidden = !blk.premisesHidden;
      saveDatabase(); renderEditor();
    }

    function setIndependentPremiseAlign(blockId, prId, align) {
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      const pr = blk?.premises?.find(p => p.id === prId);
      if (pr) { pr.align = align; pr.customW = ''; saveDatabase(); renderEditor(); }
    }

    function updateIndependentPremiseHtml(blockId, prId, html, sourceEl = null) {
      if (suppressBlurSaveDepth > 0 || (sourceEl && !sourceEl.isConnected)) return;
      const note = getActiveNote();
      const blk = note?.blocks.find(b => b.id === blockId);
      const pr = blk?.premises?.find(p => p.id === prId);
      if (pr && pr.html !== html) { pr.html = html; note.updatedAt = Date.now(); saveDatabase(); }
    }

    function deleteIndependentPremise(blockId, prId) {
      const note = getActiveNote();
      const blk = note?.blocks.find(b => b.id === blockId);
      if (!blk?.premises) return;
      blk.premises = blk.premises.filter(p => p.id !== prId);
      note.updatedAt = Date.now();
      saveDatabase(); renderEditor();
    }

    let sideDragInfo = null;
    function onSideDragStart(e, blockId, snId) {
      sideDragInfo = { blockId, snId };
      e.dataTransfer.effectAllowed = 'move';
      document.body.classList.add('is-dragging-sidenote');
      const row = document.getElementById('row_' + blockId);
      const bot = row?.querySelector('.side-bottom-row');
      if (bot) bot.style.display = 'flex';
    }
    function onSideDragEnd() {
      document.body.classList.remove('is-dragging-sidenote');
      document.querySelectorAll('.side-bottom-row[data-has-bottom="0"]').forEach(el => el.style.display = 'none');
    }
    function onSideDragOver(e) { e.preventDefault(); e.currentTarget.classList.add('active-drop'); }
    function onSideDragLeave(e) { e.currentTarget.classList.remove('active-drop'); }
    function onSideDrop(e, targetBlockId, targetPos) {
      e.preventDefault();
      e.currentTarget.classList.remove('active-drop');
      onSideDragEnd();
      if (!sideDragInfo || sideDragInfo.blockId !== targetBlockId) return;
      const blk = getActiveNote()?.blocks.find(b => b.id === targetBlockId);
      const sn = blk?.sideNotes?.find(s => s.id === sideDragInfo.snId);
      if (sn) { sn.pos = targetPos; saveDatabase(); renderEditor(); }
      sideDragInfo = null;
    }

    function toggleSingleSidePos(blockId, snId) {
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      const sn = blk?.sideNotes?.find(s => s.id === snId);
      if (!sn) return;
      sn.pos = (sn.pos || 'right') === 'right' ? 'bottom' : 'right';
      sn.customW = '';
      saveDatabase(); renderEditor();
    }

    let _katexLazyObserver = null;
    let _katexLoadRetryBound = false;

    function _fastMathHash(str) {
      const s = String(str || '');
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0).toString(36) + '_' + s.length;
    }

    function _runKatexElement(el) {
      if (!el || typeof window.renderMathInElement !== 'function') return false;
      const txt = el.textContent || '';
      if (!/\$|\\\(|\\\[/.test(txt)) return false;
      try {
        window.renderMathInElement(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '\\[', right: '\\]', display: true },
            { left: '\\(', right: '\\)', display: false },
            { left: '$', right: '$', display: false }
          ],
          throwOnError: false,
          ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code']
        });
        return true;
      } catch (e) {
        return false;
      }
    }

    function _computeRowMathHash(rowEl) {
      const areas = rowEl.querySelectorAll('.card-content, .premise-text-area, .side-note-body');
      let acc = '';
      for (let i = 0; i < areas.length; i++) {
        acc += areas[i].innerHTML + '\u0000';
      }
      return _fastMathHash(acc);
    }

    function _scheduleKatexReadyRender() {
      if (_katexLoadRetryBound) return;
      _katexLoadRetryBound = true;
      let done = false;
      let pollTimer = null;
      const runOnce = () => {
        if (done) return;
        if (typeof window.renderMathInElement !== 'function') return;
        done = true;
        _katexLoadRetryBound = false;
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        const c = document.getElementById('editorContainer');
        if (c) renderMathInContainer(c);
      };
      const autoRenderScript = document.querySelector('script[src*="auto-render"]');
      if (autoRenderScript) {
        autoRenderScript.addEventListener('load', runOnce, { once: true });
      }
      let attempts = 0;
      pollTimer = setInterval(() => {
        attempts++;
        if (typeof window.renderMathInElement === 'function') {
          runOnce();
        } else if (attempts >= 40) {
          clearInterval(pollTimer);
          pollTimer = null;
          if (!done) {
            window.addEventListener('load', () => {
              _katexLoadRetryBound = false;
              runOnce();
            }, { once: true });
          }
        }
      }, 50);
    }

    function renderMathNowForRow(rowEl, force = false) {
      if (!rowEl) return;
      // Görünür/yaklaşan karttaki içerik-adresli görselleri de otomatik hydrate et
      if (typeof window.hydrateAssetsInElement === 'function') {
        window.hydrateAssetsInElement(rowEl);
      }
      if (typeof window.renderMathInElement !== 'function') {
        _scheduleKatexReadyRender();
        return;
      }

      const preHash = _computeRowMathHash(rowEl);
      if (!force && rowEl.dataset.mathHash === preHash) return;

      const areas = rowEl.querySelectorAll('.card-content, .premise-text-area, .side-note-body');
      let renderedAny = false;
      for (let i = 0; i < areas.length; i++) {
        const area = areas[i];
        if (!force && document.activeElement && area.contains(document.activeElement)) continue;
        if (_runKatexElement(area)) renderedAny = true;
      }

      if (renderedAny && typeof autoFitWideBlocksInContainer === 'function') {
        autoFitWideBlocksInContainer(rowEl);
      }
      rowEl.dataset.mathHash = _computeRowMathHash(rowEl);
    }

    function _ensureKatexLazyObserver() {
      if (_katexLazyObserver || typeof IntersectionObserver === 'undefined') return _katexLazyObserver;
      _katexLazyObserver = new IntersectionObserver((entries) => {
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          if (!entry.isIntersecting) continue;
          const rowEl = entry.target;
          _katexLazyObserver.unobserve(rowEl);
          renderMathNowForRow(rowEl, false);
        }
      }, { rootMargin: '900px 0px' });
      return _katexLazyObserver;
    }

    function renderAllMathNow() {
      const container = document.getElementById('editorContainer');
      if (!container) return;
      if (_katexLazyObserver) _katexLazyObserver.disconnect();
      const rows = container.querySelectorAll('.block-row');
      for (let i = 0; i < rows.length; i++) {
        renderMathNowForRow(rows[i], true);
      }
      if (typeof window.hydrateAssetsInElement === 'function') {
        window.hydrateAssetsInElement(container);
      }
    }
    window.renderAllMathNow = renderAllMathNow;

    window.addEventListener('beforeprint', () => {
      renderAllMathNow();
      window.soInk?.hydrateAllInEditor?.();
    });

    function renderMathInContainer(el, opts = {}) {
      if (!el) return;
      if (el.id === 'editorContainer' && !opts.eager) {
        const rows = el.querySelectorAll('.block-row');
        if (rows.length <= 35) {
          if (_katexLazyObserver) _katexLazyObserver.disconnect();
          for (let i = 0; i < rows.length; i++) {
            renderMathNowForRow(rows[i], false);
          }
          return;
        }
        const obs = _ensureKatexLazyObserver();
        if (obs) obs.disconnect();
        const activeNote = typeof getActiveNote === 'function' ? getActiveNote() : null;
        const progressRowId = activeNote && activeNote.progressBlockId ? ('row_' + activeNote.progressBlockId) : '';
        let progressIdx = -1;
        if (progressRowId) {
          for (let i = 0; i < rows.length; i++) {
            if (rows[i].id === progressRowId) { progressIdx = i; break; }
          }
        }
        const viewH = window.innerHeight || 900;
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          let isEager = i < 18 || (progressIdx >= 0 && i >= progressIdx - 3 && i <= progressIdx + 5);
          if (!isEager) {
            const rect = row.getBoundingClientRect();
            if (rect.bottom >= -200 && rect.top <= viewH + 400) {
              isEager = true;
            }
          }
          if (isEager) {
            renderMathNowForRow(row, false);
          } else if (obs) {
            obs.observe(row);
          } else {
            renderMathNowForRow(row, false);
          }
        }
        return;
      }
      if (el.classList?.contains('block-row')) {
        renderMathNowForRow(el, Boolean(opts.force));
        return;
      }
      _runKatexElement(el);
      if (typeof window.hydrateAssetsInElement === 'function') {
        window.hydrateAssetsInElement(el);
      }
    }


    function handleNavJumpSelect(val) {
      if (!val) return;
      if (val.startsWith('inline:')) {
        const parts = val.split(':');
        scrollToInlineElement(parts[1], parts[2] || null);
      } else {
        scrollToBlock(val);
      }
    }

    function moveSingleBlock(index, dir) {
      const note = getActiveNote();
      if (!note) return;
      const next = index + dir;
      if (next < 0 || next >= note.blocks.length) return;
      pushUndo();
      const movedId = note.blocks[index].id;
      [note.blocks[index], note.blocks[next]] = [note.blocks[next], note.blocks[index]];
      note.updatedAt = Date.now();
      saveDatabase();
      renderEditor();
      requestAnimationFrame(() => {
        document.getElementById('row_' + movedId)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }

    function duplicateBlock(blockId) {
      const note = getActiveNote();
      if (!note) return;
      const idx = note.blocks.findIndex(b => b.id === blockId);
      if (idx === -1) return;
      pushUndo();
      const copy = cloneBlockFast(note.blocks[idx]);
      copy.id = uid('blk');
      note.blocks.splice(idx + 1, 0, copy);
      note.updatedAt = Date.now();
      saveDatabase();
      renderEditor();
      showLocalNotice('📑 Kart çoğaltıldı.');
    }

    function mergeBlockWithPrevious(blockId) {
      const note = getActiveNote();
      if (!note || !Array.isArray(note.blocks)) return;
      const idx = note.blocks.findIndex(b => b.id === blockId);
      if (idx <= 0) return;
      pushUndo('active');
      const prev = note.blocks[idx - 1];
      const cur = note.blocks[idx];
      const prevHtml = String(prev.html || '').trim();
      const curHtml = String(cur.html || '').trim();
      if (prevHtml && curHtml) {
        prev.html = `${prevHtml}\n${curHtml}`;
      } else if (curHtml) {
        prev.html = curHtml;
      }
      if (Array.isArray(cur.premises) && cur.premises.length > 0) {
        if (!Array.isArray(prev.premises)) prev.premises = [];
        prev.premises.push(...cur.premises);
      }
      if (Array.isArray(cur.sideNotes) && cur.sideNotes.length > 0) {
        if (!Array.isArray(prev.sideNotes)) prev.sideNotes = [];
        prev.sideNotes.push(...cur.sideNotes);
      }
      if (note.progressBlockId === cur.id) {
        note.progressBlockId = prev.id;
      }
      if (typeof selectedBlockIds !== 'undefined' && selectedBlockIds.has(cur.id)) {
        selectedBlockIds.delete(cur.id);
      }
      if (editingBlockId === cur.id) {
        editingBlockId = prev.id;
      }
      note.blocks.splice(idx, 1);
      note.updatedAt = Date.now();
      saveDatabase();
      renderEditor();
      showStudioToast('⬆️ Kart bir üstteki kartla birleştirildi.', '↩ Geri Al', () => undoLastAction(), 4500);
    }

    let noteTitleSyncTimer = null;
    function scheduleNoteTitleSync(val) {
      const note = getActiveNote();
      if (!note) return;
      const next = val.trim() || 'Adsız Not';
      if (note.title === next) return;
      note.title = next;
      note.updatedAt = Date.now();
      const rowLabel = document.querySelector(`[data-inline-note="${note.id}"] .sb-rename-label`);
      if (rowLabel) rowLabel.textContent = (note.pinned ? '☆ ' : '📄 ') + next;
      if (note.isQuickPool) refreshActiveCrumb();
      if (noteTitleSyncTimer) clearTimeout(noteTitleSyncTimer);
      noteTitleSyncTimer = setTimeout(() => { saveDatabase(); }, 400);
    }

    function updateNoteTitle(val) {
      if (noteTitleSyncTimer) { clearTimeout(noteTitleSyncTimer); noteTitleSyncTimer = null; }
      const note = getActiveNote();
      if (!note) return;
      note.title = val.trim() || 'Adsız Not'; note.updatedAt = Date.now();
      saveDatabase(); renderSidebar(); refreshActiveCrumb();
    }

    function saveBlockHtml(blockId, html, sourceEl = null) {
      if (suppressBlurSaveDepth > 0 || (sourceEl && !sourceEl.isConnected)) return;
      const note = getActiveNote();
      const blk = note?.blocks.find(b => b.id === blockId);
      if (!blk || blk.html === html) return;
      blk.html = html; note.updatedAt = Date.now();
      saveDatabase();
      const row = document.getElementById('row_' + blockId);
      if (row) {
        row.classList.toggle('has-pin', Boolean(blk.pin) || /data-(?:inline|box)-pin=/i.test(html || ''));
        row.classList.toggle('has-highlight', /<mark\b/i.test(html || ''));
        renderMathInContainer(row);
        decorateInlineNoteBoxesInContainer(row);
      }
      refreshHeaderPinBadges(note);
      const nav = document.getElementById('stickyNoteNav');
      const hlBtn = nav?.querySelector('[onclick="toggleMultiFilterChip(\'highlight\')"]');
      if (hlBtn) hlBtn.textContent = `🖍️ ${note.blocks.filter(b => /<mark\b/i.test(b.html || '')).length}`;
      renderRightDrawer();
    }

    function toggleBlockPin(blockId, pinColor) {
      const note = getActiveNote();
      const blk = note?.blocks.find(b => b.id === blockId);
      if (!blk) return;
      blk.pin = blk.pin === pinColor ? '' : pinColor;
      note.updatedAt = Date.now();
      saveDatabase();
      // Filtre veya odak modu kart görünürlüğünü etkilemiyorsa tüm notu ve KaTeX'i baştan çizmeden 0.1 ms'de güncelle
      if (activeMultiFilters.size === 0 && !db.settings.spotlightOn) {
        const row = document.getElementById('row_' + blockId);
        const card = row?.querySelector('.lesson-card');
        if (row && card) {
          row.classList.toggle('has-pin', Boolean(blk.pin));
          card.setAttribute('data-pin', blk.pin || '');
          ['red', 'yellow', 'purple'].forEach(c => {
            const btn = card.querySelector(`[onclick="toggleBlockPin('${blockId}', '${c}')"]`);
            if (btn) btn.classList.toggle('pin-active', blk.pin === c);
          });
          refreshHeaderPinBadges(note);
          return;
        }
      }
      renderEditor();
    }

    function refreshHeaderPinBadges(note) {
      if (!note) return;
      const rc = countNotePinTotal(note, 'red');
      const yc = countNotePinTotal(note, 'yellow');
      const pc = countNotePinTotal(note, 'purple');
      const topBadge = document.getElementById('topbarPinBadge');
      if (topBadge) topBadge.textContent = rc + yc + pc;
      const nav = document.getElementById('stickyNoteNav');
      if (nav) {
        const rBtn = nav.querySelector('[onclick="toggleMultiFilterChip(\'red\')"]');
        const yBtn = nav.querySelector('[onclick="toggleMultiFilterChip(\'yellow\')"]');
        const pBtn = nav.querySelector('[onclick="toggleMultiFilterChip(\'purple\')"]');
        if (rBtn) rBtn.textContent = `🔴 ${rc}`;
        if (yBtn) yBtn.textContent = `🟡 ${yc}`;
        if (pBtn) pBtn.textContent = `🟣 ${pc}`;
      }
    }

    function countNotePinTotal(note, color) {
      if (!note || !Array.isArray(note.blocks)) return 0;
      const inlineRe = new RegExp(`data-(?:inline|box)-pin=["']${color}["']`, 'gi');
      let sum = 0;
      for (const b of note.blocks) {
        if (!b) continue;
        if (b.pin === color) sum++;
        const m = (b.html || '').match(inlineRe);
        if (m) sum += m.length;
      }
      return sum;
    }

    function togglePageBreak(blockId) {
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      if (blk) { blk.pageBreak = !blk.pageBreak; saveDatabase(); renderEditor(); }
    }

    function addSideNote(blockId, pos = 'right') {
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      if (!blk) return;
      blk.sideNotes = blk.sideNotes || [];
      blk.sideNotesHidden = false;
      blk.sideNotes.push({ id: 'sn_' + Date.now(), pos, offsetTop: 0, customW: '', customH: '', html: 'Yan not...' });
      saveDatabase(); renderEditor();
    }

    function updateSideNoteHtml(blockId, snId, html, sourceEl = null) {
      if (suppressBlurSaveDepth > 0 || (sourceEl && !sourceEl.isConnected)) return;
      const note = getActiveNote();
      const blk = note?.blocks.find(b => b.id === blockId);
      const sn = blk?.sideNotes?.find(s => s.id === snId);
      if (sn && sn.html !== html) { sn.html = html; note.updatedAt = Date.now(); saveDatabase(); }
    }

    function deleteSideNote(blockId, snId) {
      const note = getActiveNote();
      const blk = note?.blocks.find(b => b.id === blockId);
      if (blk?.sideNotes) { blk.sideNotes = blk.sideNotes.filter(s => s.id !== snId); note.updatedAt = Date.now(); saveDatabase(); renderEditor(); }
    }

    function addCardAtEnd() { const note = getActiveNote(); if (note) insertCardAfter(note.blocks.length - 1); }

    function insertCardAfter(index) {
      const note = getActiveNote();
      if (!note) return;
      pushUndo();
      note.blocks.splice(index + 1, 0, {
        id: 'blk_' + Date.now(), role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: '<p>Yeni içerik...</p>', sideNotes: []
      });
      note.updatedAt = Date.now();
      saveDatabase(); renderEditor();
    }

    function deleteBlock(blockId) {
      const note = getActiveNote();
      const rowEl = document.getElementById('row_' + blockId);
      if (!note || note.blocks.length <= 1) return showLocalNotice('Notta en az bir kart kalmalıdır.', { anchorEl: rowEl });
      openContextualConfirm('Bu kart silinsin mi?', {
        confirmText: '🗑 Kartı Sil',
        danger: true,
        anchorEl: rowEl?.querySelector('.card-actions') || rowEl,
        onConfirm: () => {
          pushUndo();
          note.blocks = note.blocks.filter(b => b.id !== blockId);
          selectedBlockIds.delete(blockId);
          note.updatedAt = Date.now();
          saveDatabase();
          renderEditor();
          showStudioToast('Kart silindi.', '↩ Geri Al', () => undoLastAction(), 4500);
        }
      });
    }

    /* ==========================================================================
       SEÇİLİ METNİ YERİNDE KUTUYA AL & ÖNCÜL YAP (KATEX-GÜVENLİ + UNDO DESTEKLİ)
       ========================================================================== */
    let lastInlineBoxSelection = null; // { range, blockId }
    const INLINE_BOX_GUARD_SELECTOR = '.inline-pin-head, .inline-premise-head, .inline-premise-box-head, .inline-box-unwrap-btn, .so-progress-marker, .fit-zoom-btn';
    const INLINE_BOX_BLOCK_TAGS = new Set(['P', 'DIV', 'UL', 'OL', 'LI', 'TABLE', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR']);

    function resolveInlineBoxSelection(range) {
      if (!range || range.collapsed) return null;
      const sEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const eEl = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
      if (!sEl || !eEl) return null;
      if (sEl.closest(INLINE_BOX_GUARD_SELECTOR) || eEl.closest(INLINE_BOX_GUARD_SELECTOR)) return null;
      const sCard = sEl.closest('.card-content');
      const eCard = eEl.closest('.card-content');
      if (!sCard || sCard !== eCard) return null;
      const row = sCard.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      const note = getActiveNote();
      const blk = note?.blocks?.find(b => b.id === blockId);
      if (!note || !blk || !blockId) return null;
      return { cardContent: sCard, row, blockId, note, blk };
    }

    function finishSingleCardEdit() {
      if (!editingBlockId) return;
      const prevId = editingBlockId;
      const row = document.getElementById('row_' + prevId);
      editingBlockId = null;
      if (row) {
        const act = document.activeElement;
        if (act && row.contains(act) && typeof act.blur === 'function') {
          act.blur();
        }
        const cc = row.querySelector('.card-content');
        if (cc) {
          saveBlockHtml(prevId, extractCleanEditorHtml(cc), cc);
        }
        row.classList.remove('single-editing');
        const editable = isCardEditable(prevId) ? 'true' : 'false';
        row.querySelectorAll('.card-content, .premise-text-area, .side-note-body').forEach(el => {
          el.contentEditable = editable;
        });
        if (typeof applyKeyboardLockToDom === 'function') applyKeyboardLockToDom(row);
        const btn = row.querySelector('.card-edit-btn');
        if (btn) btn.textContent = '✏️';
      }
    }

    function toggleSingleCardEdit(blockId) {
      if (!isReadMode()) return;
      if (editingBlockId === blockId) {
        finishSingleCardEdit();
        return;
      }
      if (editingBlockId) finishSingleCardEdit();
      editingBlockId = blockId;
      const row = document.getElementById('row_' + blockId);
      if (!row) return;
      row.classList.add('single-editing');
      row.querySelectorAll('.card-content, .premise-text-area, .side-note-body').forEach(el => {
        el.contentEditable = 'true';
      });
      if (typeof applyKeyboardLockToDom === 'function') applyKeyboardLockToDom(row);
      const btn = row.querySelector('.card-edit-btn');
      if (btn) btn.textContent = '✓';
      const cc = row.querySelector('.card-content');
      if (cc) {
        cc.focus({ preventScroll: true });
        try {
          const r = document.createRange();
          r.selectNodeContents(cc);
          r.collapse(false);
          const s = window.getSelection();
          s?.removeAllRanges();
          s?.addRange(r);
        } catch (_) {}
      }
    }

    document.addEventListener('focusout', () => {
      if (!editingBlockId) return;
      const targetId = editingBlockId;
      setTimeout(() => {
        if (editingBlockId !== targetId) return;
        const row = document.getElementById('row_' + targetId);
        const active = document.activeElement;
        if (active) {
          if (row && row.contains(active)) return;
          if (active.closest('#soZoomBox, .so-zoom-box, #selectionPopover, #contextualPopover, .contextual-popover, .modal-backdrop.open, .modal-overlay, .modal, [role="dialog"], .card-dropdown-menu.open')) return;
        }
        if (document.querySelector('#soZoomBox.open, .modal-backdrop.open, .modal-overlay.open, .contextual-popover.open, [role="dialog"]')) return;
        finishSingleCardEdit();
      }, 150);
    });

    function rememberInlineBoxSelection(range) {
      if (!range) return;
      const resolved = resolveInlineBoxSelection(range);
      if (resolved) {
        lastInlineBoxSelection = { range: range.cloneRange(), blockId: resolved.blockId };
      }
    }

    function getInlineBoxSelectionContext() {
      const sel = window.getSelection();
      let range = null;
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
        range = sel.getRangeAt(0);
      } else if (
        lastInlineBoxSelection?.range &&
        lastInlineBoxSelection.range.startContainer?.isConnected &&
        lastInlineBoxSelection.range.endContainer?.isConnected
      ) {
        range = lastInlineBoxSelection.range;
      }
      if (!range) return null;
      const resolved = resolveInlineBoxSelection(range);
      if (!resolved) return null;
      return { range, sel, ...resolved };
    }

    function snapTextOffsetOutsideRawMath(textNode, offset, isStart) {
      if (!textNode || textNode.nodeType !== Node.TEXT_NODE) return offset;
      const txt = textNode.nodeValue || '';
      if (!txt || (!txt.includes('$') && !txt.includes('\\(') && !txt.includes('\\['))) return offset;
      const mathRe = /\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]+?(?<!\s)\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/g;
      let m;
      while ((m = mathRe.exec(txt)) !== null) {
        const mStart = m.index;
        const mEnd = m.index + m[0].length;
        if (offset > mStart && offset < mEnd) {
          return isStart ? mStart : mEnd;
        }
      }
      return offset;
    }

    function expandRangeForKatexSafety(rawRange, cardContent) {
      const range = rawRange.cloneRange();

      // 1) Başlangıç/bitiş düğümü bir .katex veya .katex-display içindeyse tam formülü kapsa
      const sEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const sKatex = sEl?.closest('.katex-display') || sEl?.closest('.katex');
      if (sKatex && cardContent.contains(sKatex)) {
        range.setStartBefore(sKatex);
      }

      const eEl = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
      const eKatex = eEl?.closest('.katex-display') || eEl?.closest('.katex');
      if (eKatex && cardContent.contains(eKatex)) {
        range.setEndAfter(eKatex);
      }

      // 2) TreeWalker / intersectsNode mantığıyla aralığa kısmen giren tüm KaTeX düğümlerini bütünle
      const allKatex = cardContent.querySelectorAll('.katex-display, .katex');
      for (const kn of allKatex) {
        if (kn.closest('.katex-display') && !kn.classList.contains('katex-display')) continue;
        if (typeof range.intersectsNode === 'function' && range.intersectsNode(kn)) {
          const kr = document.createRange();
          kr.selectNode(kn);
          if (range.compareBoundaryPoints(Range.START_TO_START, kr) > 0) {
            range.setStartBefore(kn);
          }
          if (range.compareBoundaryPoints(Range.END_TO_END, kr) < 0) {
            range.setEndAfter(kn);
          }
        }
      }

      // 3) Ham $...$ / $$...$$ / \(...\) / \[...\] metin düğümü sınırlarını bölme
      if (range.startContainer.nodeType === Node.TEXT_NODE) {
        const safeStart = snapTextOffsetOutsideRawMath(range.startContainer, range.startOffset, true);
        if (safeStart !== range.startOffset) range.setStart(range.startContainer, safeStart);
      }
      if (range.endContainer.nodeType === Node.TEXT_NODE) {
        const safeEnd = snapTextOffsetOutsideRawMath(range.endContainer, range.endOffset, false);
        if (safeEnd !== range.endOffset) range.setEnd(range.endContainer, safeEnd);
      }

      return range;
    }

    function hasMeaningfulFragment(frag) {
      if (!frag) return false;
      for (const node of frag.childNodes) {
        if (hasMeaningfulCardNode(node)) return true;
      }
      return false;
    }

    function insertInlineBoxAtRange(safeRange, cardContent, boxEl, bodyEl) {
      const midFrag = safeRange.extractContents();
      if (!hasMeaningfulFragment(midFrag)) return false;

      bodyEl.appendChild(midFrag);
      safeRange.insertNode(boxEl);

      // Eğer kutu <p> veya <h1>..<h6> içine düştüyse üst bloku tam o noktadan temizce ikiye ayır
      let splitHost = boxEl.parentElement?.closest('p, h1, h2, h3, h4, h5, h6');
      while (splitHost && cardContent.contains(splitHost) && splitHost !== cardContent) {
        const hostParent = splitHost.parentNode;
        if (!hostParent) break;

        const beforeRange = document.createRange();
        beforeRange.setStart(splitHost, 0);
        beforeRange.setEndBefore(boxEl);
        const beforeFrag = beforeRange.extractContents();

        const afterRange = document.createRange();
        afterRange.setStartAfter(boxEl);
        afterRange.setEnd(splitHost, splitHost.childNodes.length);
        const afterFrag = afterRange.extractContents();

        if (hasMeaningfulFragment(beforeFrag)) {
          const beforeClone = splitHost.cloneNode(false);
          beforeClone.removeAttribute('id');
          beforeClone.appendChild(beforeFrag);
          hostParent.insertBefore(beforeClone, splitHost);
        }

        hostParent.insertBefore(boxEl, splitHost);

        if (hasMeaningfulFragment(afterFrag)) {
          const afterClone = splitHost.cloneNode(false);
          afterClone.removeAttribute('id');
          afterClone.appendChild(afterFrag);
          hostParent.insertBefore(afterClone, splitHost);
        }

        splitHost.remove();
        splitHost = boxEl.parentElement?.closest('p, h1, h2, h3, h4, h5, h6');
      }

      // Seçim sonucu kutunun hemen önünde/arkasında boş kalan paragraf/etiket artığını temizle
      [boxEl.previousSibling, boxEl.nextSibling].forEach(sib => {
        if (sib && sib.nodeType === 1 && !hasMeaningfulCardNode(sib)) {
          sib.remove();
        }
      });

      return true;
    }

    function unwrapInlineContainerElement(boxEl, bodySelector, toastText) {
      const cardContent = boxEl?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      if (!boxEl || !cardContent || !blockId) return;

      pushUndo('active');
      const parent = boxEl.parentNode;
      const bodyEl = boxEl.querySelector(bodySelector);

      if (bodyEl && parent) {
        const hasBlockChild = [...bodyEl.children].some(ch => INLINE_BOX_BLOCK_TAGS.has(ch.tagName));
        if (parent === cardContent && !hasBlockChild && bodyEl.childNodes.length > 0) {
          const p = document.createElement('p');
          while (bodyEl.firstChild) p.appendChild(bodyEl.firstChild);
          parent.insertBefore(p, boxEl);
        } else {
          while (bodyEl.firstChild) parent.insertBefore(bodyEl.firstChild, boxEl);
        }
      }

      boxEl.remove();
      if (parent) parent.normalize();

      if (typeof hideSelectionPopover === 'function') hideSelectionPopover(false);
      else {
        const pop = document.getElementById('selectionPopover');
        if (pop) pop.style.display = 'none';
      }
      saveBlockHtml(blockId, extractCleanEditorHtml(cardContent));
      renderEditor();
      showStudioToast(toastText, '↩ Geri Al', () => undoLastAction(), 4000);
    }

    function wrapSelectionInInlineBox() {
      const ctx = getInlineBoxSelectionContext();
      if (!ctx) return showLocalNotice('Kutuya almak için kart içinde metin seçin.');
      const { range, sel, cardContent, blockId } = ctx;

      const sEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      if (sEl?.closest('.inline-note-box')) {
        return showLocalNotice('Seçili metin zaten bir kutu içinde.');
      }

      const safeRange = expandRangeForKatexSafety(range, cardContent);
      pushUndo('active');

      const box = document.createElement('div');
      const boxId = uid('ibox');
      box.className = 'inline-note-box';
      box.id = boxId;
      box.setAttribute('data-box-id', boxId);

      const unwrapBtn = document.createElement('button');
      unwrapBtn.type = 'button';
      unwrapBtn.className = 'inline-box-unwrap-btn';
      unwrapBtn.setAttribute('contenteditable', 'false');
      unwrapBtn.setAttribute('onclick', 'unwrapInlineNoteBox(this)');
      unwrapBtn.title = 'Kutuyu çöz (metin kalır)';
      unwrapBtn.textContent = '✕';

      const body = document.createElement('div');
      body.className = 'inline-note-box-body';

      box.appendChild(unwrapBtn);
      box.appendChild(body);

      if (!insertInlineBoxAtRange(safeRange, cardContent, box, body)) {
        return showLocalNotice('Kutuya alınacak geçerli metin bulunamadı.');
      }

      if (typeof hideSelectionPopover === 'function') hideSelectionPopover(false);
      else {
        const pop = document.getElementById('selectionPopover');
        if (pop) pop.style.display = 'none';
      }
      if (sel) sel.removeAllRanges();
      lastInlineBoxSelection = null;

      saveBlockHtml(blockId, extractCleanEditorHtml(cardContent));
      renderEditor();
      showStudioToast('📦 Seçili metin bulunduğu yerde kutuya alındı.', '↩ Geri Al', () => undoLastAction(), 4000);
    }

    function unwrapInlineNoteBox(btn) {
      const box = btn?.closest('.inline-note-box');
      if (!box) return;
      unwrapInlineContainerElement(box, '.inline-note-box-body', 'Kutu çözüldü (metin korundu).');
    }

    function decorateInlineNoteBoxesInContainer(container) {
      if (!container) return;
      const rows = container.classList?.contains('block-row')
        ? [container]
        : [...container.querySelectorAll('.block-row')];
      rows.forEach(row => {
        const blkId = row.id ? row.id.replace(/^row_/, '') : 'blk';
        const boxes = row.querySelectorAll('.card-content .inline-note-box');
        boxes.forEach((box, idx) => {
          let boxId = box.getAttribute('data-box-id') || box.id;
          if (!boxId) {
            boxId = `ibox_${blkId}_${idx + 1}`;
            box.id = boxId;
          }
          box.setAttribute('data-box-id', boxId);

          const rawPin = (box.getAttribute('data-box-pin') || '').toLowerCase();
          const pin = BOX_PIN_META[rawPin] ? rawPin : '';
          if (!pin && rawPin) box.removeAttribute('data-box-pin');

          box.querySelectorAll(':scope > .inline-box-bar[data-ui-ephemeral="1"]').forEach(n => n.remove());

          const bar = document.createElement('div');
          bar.className = 'inline-box-bar';
          bar.setAttribute('contenteditable', 'false');
          bar.setAttribute('data-ui-ephemeral', '1');
          const badgeHtml = pin
            ? `<span class="inline-box-pin-badge pin-${pin}">${BOX_PIN_META[pin].icon} ${BOX_PIN_META[pin].label}</span>`
            : `<span class="inline-box-pin-hint">📦 Kutu</span>`;
          bar.innerHTML = `
            <span class="inline-box-bar-left">${badgeHtml}</span>
            <span class="inline-box-pin-tools">
              <button type="button" class="inline-box-pin-btn ${pin === 'red' ? 'active' : ''}" onpointerdown="event.preventDefault();event.stopPropagation()" onclick="toggleInlineBoxPin(this, 'red')" title="Kutuyu Anlamadım olarak etiketle">🔴</button>
              <button type="button" class="inline-box-pin-btn ${pin === 'yellow' ? 'active' : ''}" onpointerdown="event.preventDefault();event.stopPropagation()" onclick="toggleInlineBoxPin(this, 'yellow')" title="Kutuyu Tekrar Bak olarak etiketle">🟡</button>
              <button type="button" class="inline-box-pin-btn ${pin === 'purple' ? 'active' : ''}" onpointerdown="event.preventDefault();event.stopPropagation()" onclick="toggleInlineBoxPin(this, 'purple')" title="Kutuyu Önemli olarak etiketle">🟣</button>
              ${pin ? `<button type="button" class="inline-box-pin-btn is-clear" onpointerdown="event.preventDefault();event.stopPropagation()" onclick="clearInlineBoxPin(this)" title="Kutu etiketini kaldır">✕</button>` : ''}
            </span>
          `;
          box.insertBefore(bar, box.firstChild);
        });
      });
    }

    function setInlineBoxPinElement(boxEl, color, cardContentArg = null, blockIdArg = null) {
      const cardContent = cardContentArg || boxEl?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = blockIdArg || (row?.id ? row.id.replace(/^row_/, '') : '');
      if (!boxEl || !cardContent || !blockId) return;

      pushUndo('active');
      if (!boxEl.getAttribute('data-box-id')) {
        const bid = boxEl.id || uid('ibox');
        boxEl.id = bid;
        boxEl.setAttribute('data-box-id', bid);
      }
      const cur = (boxEl.getAttribute('data-box-pin') || '').toLowerCase();
      const target = (color && BOX_PIN_META[color] && cur !== color) ? color : '';
      if (target) boxEl.setAttribute('data-box-pin', target);
      else boxEl.removeAttribute('data-box-pin');

      saveBlockHtml(blockId, extractCleanEditorHtml(cardContent));
      renderEditor();
      if (typeof showLocalNotice === 'function') {
        showLocalNotice(target ? `${BOX_PIN_META[target].icon} Kutu "${BOX_PIN_META[target].label}" olarak etiketlendi.` : 'Kutu etiketi kaldırıldı.');
      }
    }

    function toggleInlineBoxPin(btn, color) {
      const box = btn?.closest('.inline-note-box');
      if (!box) return;
      setInlineBoxPinElement(box, color);
    }

    function clearInlineBoxPin(btn) {
      const box = btn?.closest('.inline-note-box');
      if (!box) return;
      setInlineBoxPinElement(box, '');
    }

    function applyBoxPinIsolationInContainer(container, note) {
      if (!container || !note) return;
      const activePinColors = ['red', 'yellow', 'purple'].filter(c => activeMultiFilters.has(c));
      if (!activePinColors.length) return;

      const blockById = new Map((note.blocks || []).map(b => [b.id, b]));
      container.querySelectorAll(':scope > .block-row:not(.filtered-out)').forEach(row => {
        const blkId = row.id ? row.id.replace(/^row_/, '') : '';
        const blk = blockById.get(blkId);
        if (!blk) return;

        // Kartın kendisi aktif pin filtresiyle etiketliyse normal tam hâliyle görünür
        if (blk.pin && activePinColors.includes(blk.pin)) return;
        if (activeMultiFilters.has('highlight') && /<mark\b/i.test(blk.html || '')) return;

        const lessonCard = row.querySelector('.lesson-card');
        const cardContent = lessonCard?.querySelector(':scope > .card-content');
        if (!lessonCard || !cardContent) return;

        const matchingBoxes = [...cardContent.querySelectorAll('.inline-note-box')].filter(b =>
          activePinColors.includes((b.getAttribute('data-box-pin') || '').toLowerCase())
        );
        if (!matchingBoxes.length) return;

        lessonCard.querySelectorAll(':scope > .box-pin-focus-list, :scope > .box-pin-expanded-bar').forEach(n => n.remove());

        if (expandedBoxFilterBlockIds.has(blkId)) {
          lessonCard.classList.remove('box-pin-isolated');
          const expBar = document.createElement('div');
          expBar.className = 'box-pin-expanded-bar';
          expBar.innerHTML = `
            <span>📄 Tam kart açık (${matchingBoxes.length} etiketli kutu)</span>
            <button type="button" class="card-mini-btn" style="border:1px solid var(--border-soft);" onclick="toggleIsolatedCardFullView('${escapeAttr(blkId)}')">📦 Yalnız Etiketli Kutulara Dön</button>
          `;
          lessonCard.insertBefore(expBar, cardContent);
          return;
        }

        // İzole görünüm: gerçek .card-content bozulmadan CSS ile gizlenir, yalnızca eşleşen kutular gösterilir
        lessonCard.classList.add('box-pin-isolated');
        const focusList = document.createElement('div');
        focusList.className = 'box-pin-focus-list';

        matchingBoxes.forEach((srcBox) => {
          const boxId = srcBox.getAttribute('data-box-id') || srcBox.id || '';
          const pin = (srcBox.getAttribute('data-box-pin') || '').toLowerCase();
          const meta = BOX_PIN_META[pin] || BOX_PIN_META.red;

          const item = document.createElement('div');
          item.className = `box-pin-focus-item pin-${pin}`;

          const head = document.createElement('div');
          head.className = 'box-pin-focus-head';
          head.innerHTML = `
            <span class="inline-box-pin-badge pin-${pin}">${meta.icon} ${meta.label}</span>
            <span class="box-pin-focus-actions">
              <button type="button" class="box-pin-focus-btn" onclick="toggleIsolatedCardFullView('${escapeAttr(blkId)}')">📄 Tam Kartı Aç</button>
              <button type="button" class="box-pin-focus-btn is-remove" onclick="removeIsolatedBoxPin('${escapeAttr(blkId)}', '${escapeAttr(boxId)}')">✓ Etiketi Kaldır</button>
            </span>
          `;

          const bodyWrap = document.createElement('div');
          bodyWrap.className = 'box-pin-focus-body';
          const srcBody = srcBox.querySelector(':scope > .inline-note-box-body');
          if (srcBody) {
            const clonedBody = srcBody.cloneNode(true);
            clonedBody.removeAttribute('contenteditable');
            bodyWrap.appendChild(clonedBody);
          } else {
            const clonedBox = srcBox.cloneNode(true);
            clonedBox.querySelectorAll('.inline-box-bar, .inline-box-unwrap-btn').forEach(el => el.remove());
            bodyWrap.innerHTML = clonedBox.innerHTML;
          }

          item.appendChild(head);
          item.appendChild(bodyWrap);
          focusList.appendChild(item);
        });

        lessonCard.insertBefore(focusList, cardContent);
      });
    }

    function toggleIsolatedCardFullView(blockId) {
      if (!blockId) return;
      if (expandedBoxFilterBlockIds.has(blockId)) expandedBoxFilterBlockIds.delete(blockId);
      else expandedBoxFilterBlockIds.add(blockId);
      renderEditor();
    }

    function removeIsolatedBoxPin(blockId, boxId) {
      if (!blockId || !boxId) return;
      const row = document.getElementById('row_' + blockId);
      const cardContent = row?.querySelector('.card-content');
      if (!cardContent) return;
      const boxes = [...cardContent.querySelectorAll('.inline-note-box')];
      const targetBox = boxes.find(b => b.getAttribute('data-box-id') === boxId || b.id === boxId);
      if (!targetBox) return;
      setInlineBoxPinElement(targetBox, '', cardContent, blockId);
    }

    window.toggleInlineBoxPin = toggleInlineBoxPin;
    window.clearInlineBoxPin = clearInlineBoxPin;
    window.setInlineBoxPinElement = setInlineBoxPinElement;
    window.toggleIsolatedCardFullView = toggleIsolatedCardFullView;
    window.removeIsolatedBoxPin = removeIsolatedBoxPin;

    function convertSelectionToInlinePremise() {
      const ctx = getInlineBoxSelectionContext();
      if (!ctx) return showLocalNotice('Öncül yapmak için kart içinde metin seçin.');
      const { range, sel, cardContent, blockId } = ctx;

      const sEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      if (sEl?.closest('.inline-premise-box')) {
        return showLocalNotice('Seçili metin zaten bir ara öncül kutusu içinde.');
      }

      const safeRange = expandRangeForKatexSafety(range, cardContent);
      pushUndo('active');

      const box = document.createElement('div');
      box.className = 'inline-premise-box';
      box.id = uid('ipbox');

      const head = document.createElement('div');
      head.className = 'inline-premise-box-head';
      head.setAttribute('contenteditable', 'false');
      head.innerHTML = `
        <span class="inline-premise-box-title">💡 Ara Öncül</span>
        <span class="inline-premise-box-actions">
          <button type="button" class="inline-premise-promote-btn" onclick="promoteInlinePremiseToBlock(this)" title="Kartın bağımsız öncüller (block.premises) alanına taşı">⬆️ Öncüllere Taşı</button>
          <button type="button" class="inline-box-unwrap-btn" onclick="unwrapInlinePremiseBox(this)" title="Öncül kutusunu çöz (metin kalır)">✕</button>
        </span>
      `;

      const body = document.createElement('div');
      body.className = 'inline-premise-box-body';

      box.appendChild(head);
      box.appendChild(body);

      if (!insertInlineBoxAtRange(safeRange, cardContent, box, body)) {
        return showLocalNotice('Öncül yapılacak geçerli metin bulunamadı.');
      }

      if (typeof hideSelectionPopover === 'function') hideSelectionPopover(false);
      else {
        const pop = document.getElementById('selectionPopover');
        if (pop) pop.style.display = 'none';
      }
      if (sel) sel.removeAllRanges();
      lastInlineBoxSelection = null;

      saveBlockHtml(blockId, extractCleanEditorHtml(cardContent));
      renderEditor();
      showStudioToast('💡 Seçili metin ara öncül kutusuna çevrildi.', '↩ Geri Al', () => undoLastAction(), 4000);
    }

    function unwrapInlinePremiseBox(btn) {
      const box = btn?.closest('.inline-premise-box');
      if (!box) return;
      unwrapInlineContainerElement(box, '.inline-premise-box-body', 'Öncül kutusu çözüldü (metin korundu).');
    }

    function promoteInlinePremiseToBlock(btn) {
      const box = btn?.closest('.inline-premise-box');
      const cardContent = box?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      const note = getActiveNote();
      const blk = note?.blocks?.find(b => b.id === blockId);
      if (!box || !cardContent || !blk) return;

      const bodyEl = box.querySelector('.inline-premise-box-body');
      const premiseHtml = (bodyEl ? extractCleanEditorHtml(bodyEl) : '').trim();
      if (!premiseHtml) return showLocalNotice('Taşınacak öncül içeriği boş.');

      pushUndo('active');
      box.remove();
      blk.html = extractCleanEditorHtml(cardContent);
      ensureIndependentPremises(blk);
      blk.premisesHidden = false;
      blk.premises.push({
        id: 'pr_' + Date.now(),
        align: 'full',
        customW: '',
        customH: '',
        html: premiseHtml,
        mediaHtml: ''
      });
      note.updatedAt = Date.now();

      if (typeof hideSelectionPopover === 'function') hideSelectionPopover(false);
      else {
        const pop = document.getElementById('selectionPopover');
        if (pop) pop.style.display = 'none';
      }
      saveDatabase();
      renderEditor();
      showStudioToast('⬆️ Öncül kartın bağımsız öncüller alanına taşındı.', '↩ Geri Al', () => undoLastAction(), 4500);
    }

    /* ==========================================================================
       NOT ÇAKIŞMA ÇÖZÜM MODALI (v4.14.4)
       ========================================================================== */
    let activeConflictNoteId = null;
    let lastAutoOpenedConflictNoteId = null;

    function formatConflictSummary(title, blocks, updatedAt, deviceName, progressBlockId) {
      const list = Array.isArray(blocks) ? blocks : [];
      const totalChars = list.reduce((sum, b) => sum + stripHtml(b?.html || '').length, 0);
      const doneIdx = progressBlockId ? list.findIndex(b => b && b.id === progressBlockId) : -1;
      const pct = list.length > 0 && doneIdx >= 0 ? Math.round(((doneIdx + 1) / list.length) * 100) : 0;
      const dtStr = updatedAt ? new Date(updatedAt).toLocaleString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Bilinmiyor';
      const preview = list.length > 0 ? stripHtml(list[0].html || '').slice(0, 120) : '';
      return {
        title: title || 'Adsız Not',
        device: deviceName || 'Bilinmeyen Cihaz',
        dtStr,
        cardCount: list.length,
        totalChars,
        pct,
        preview
      };
    }

    function openNoteConflictModal(noteId) {
      const note = (db.notes || []).find(n => n.id === noteId) || getActiveNote();
      if (!note || !note.conflictRemote) return;
      activeConflictNoteId = note.id;
      const localInfo = formatConflictSummary(
        note.title,
        note.blocks,
        note.updatedAt,
        note.lastDevice || (typeof getDeviceLabel === 'function' ? getDeviceLabel() : 'Bu Cihaz'),
        note.progressBlockId
      );
      const remote = note.conflictRemote;
      const remoteInfo = formatConflictSummary(
        remote.title,
        remote.blocks,
        remote.updatedAt,
        remote.lastDevice || 'Diğer Cihaz',
        remote.progressBlockId
      );
      const grid = document.getElementById('noteConflictCompareGrid');
      if (grid) {
        grid.innerHTML = `
          <div class="conflict-card local">
            <div class="conflict-card-head">
              <span class="conflict-badge">📱 Bu Cihaz</span>
              <strong>${escapeHtml(localInfo.device)}</strong>
            </div>
            <div class="conflict-card-title">${escapeHtml(localInfo.title)}</div>
            <div class="conflict-card-meta">
              <span>🕒 ${escapeHtml(localInfo.dtStr)}</span>
              <span>🗂️ ${localInfo.cardCount} kart · ${localInfo.totalChars.toLocaleString('tr-TR')} karakter</span>
              <span>🚩 Parkur: %${localInfo.pct}</span>
            </div>
            ${localInfo.preview ? `<div class="conflict-card-preview">${escapeHtml(localInfo.preview)}${localInfo.preview.length >= 120 ? '...' : ''}</div>` : ''}
          </div>
          <div class="conflict-card remote">
            <div class="conflict-card-head">
              <span class="conflict-badge">☁️ Diğer Cihaz</span>
              <strong>${escapeHtml(remoteInfo.device)}</strong>
            </div>
            <div class="conflict-card-title">${escapeHtml(remoteInfo.title)}</div>
            <div class="conflict-card-meta">
              <span>🕒 ${escapeHtml(remoteInfo.dtStr)}</span>
              <span>🗂️ ${remoteInfo.cardCount} kart · ${remoteInfo.totalChars.toLocaleString('tr-TR')} karakter</span>
              <span>🚩 Parkur: %${remoteInfo.pct}</span>
            </div>
            ${remoteInfo.preview ? `<div class="conflict-card-preview">${escapeHtml(remoteInfo.preview)}${remoteInfo.preview.length >= 120 ? '...' : ''}</div>` : ''}
          </div>
        `;
      }
      document.getElementById('noteConflictModal')?.classList.add('open');
    }

    function resolveNoteConflict(choice) {
      const note = (db.notes || []).find(n => n.id === activeConflictNoteId) || getActiveNote();
      if (!note || !note.conflictRemote) {
        closeModal('noteConflictModal');
        return;
      }
      const remote = note.conflictRemote;
      const myDevice = typeof getDeviceLabel === 'function' ? getDeviceLabel() : 'Bu Cihaz';
      const now = Date.now();

      if (choice === 'local') {
        delete note.conflictRemote;
        note.updatedAt = now;
        note.lastDevice = myDevice;
        saveDatabase(true, true);
        window.syncToCloud?.(db, { immediate: true });
        showStudioToast('📱 Bu cihazdaki sürüm korundu ve bulutla eşitlendi.');
      } else if (choice === 'remote') {
        pushUndo('active');
        note.title = remote.title || note.title;
        note.blocks = Array.isArray(remote.blocks) ? remote.blocks : note.blocks;
        note.progressBlockId = remote.progressBlockId || '';
        note.progressRatio = Number(remote.progressRatio || 0);
        note.lastDevice = remote.lastDevice || 'Diğer Cihaz';
        note.updatedAt = Math.max(now, Number(remote.updatedAt || 0));
        note.baseSyncedAt = note.updatedAt;
        delete note.conflictRemote;
        saveDatabase(true, true);
        window.syncToCloud?.(db, { immediate: true });
        showStudioToast('☁️ Diğer cihazdaki sürüm yüklendi ve eşitlendi.');
      } else if (choice === 'both') {
        const copyNote = {
          id: uid('note'),
          title: `${remote.title || note.title || 'Adsız Not'} [Çakışma - ${remote.lastDevice || 'Diğer Cihaz'}]`,
          folderId: note.folderId || remote.folderId || (db.folders[0]?.id || 'f_root'),
          createdAt: now,
          updatedAt: now,
          baseSyncedAt: 0,
          lastDevice: remote.lastDevice || 'Diğer Cihaz',
          pinned: false,
          isQuickPool: Boolean(note.isQuickPool),
          progressBlockId: remote.progressBlockId || '',
          progressRatio: Number(remote.progressRatio || 0),
          blocks: Array.isArray(remote.blocks) ? remote.blocks : []
        };
        db.notes.push(copyNote);
        delete note.conflictRemote;
        note.updatedAt = now;
        note.lastDevice = myDevice;
        saveDatabase(true, true);
        window.syncToCloud?.(db, { immediate: true });
        showStudioToast('📑 İki sürüm de ayrı not olarak kaydedildi.');
      }

      activeConflictNoteId = null;
      lastAutoOpenedConflictNoteId = null;
      closeModal('noteConflictModal');
      renderAll();
    }

    /* ==========================================================================
       SAĞ HIZLI GEZİNTİ PANELİ (ÇOKLU PIN / VURGU SEÇİMİ İLE)
       ========================================================================== */
    function renderRightDrawer() {
      applySettingsToDOM();
      if (typeof decorateConflictBadgesInSidebar === 'function') decorateConflictBadgesInSidebar();
      const activeNote = getActiveNote();
      if (activeNote && activeNote.conflictRemote && lastAutoOpenedConflictNoteId !== activeNote.id) {
        lastAutoOpenedConflictNoteId = activeNote.id;
        requestAnimationFrame(() => openNoteConflictModal(activeNote.id));
      } else if (activeNote && !activeNote.conflictRemote && lastAutoOpenedConflictNoteId === activeNote.id) {
        lastAutoOpenedConflictNoteId = null;
      }
    }

