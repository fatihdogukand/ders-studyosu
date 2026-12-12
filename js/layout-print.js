    /* ==========================================================================
       AKILLI EKRANA SIĞDIRMA, TAM EKRAN ZOOM İNCELEYİCİ & NOT İÇİ ARAMA
       ========================================================================== */
    let inspectZoomScale = 1;

    function autoFitWideBlocksInContainer(rootEl) {
      if (!rootEl) return;
      const tables = Array.from(rootEl.querySelectorAll('.card-content table, .premise-text-area table, .side-note-body table'));
      if (!tables.length) return;
      const tableSet = new Set(tables);
      const wrapsToCheck = [];

      // 1. Geçiş: Henüz sarılmamış tabloları temiz .table-scroll-wrap kapsayıcısına al
      for (let i = 0; i < tables.length; i++) {
        const tbl = tables[i];
        if (!tbl.isConnected || !tbl.parentNode) continue;
        let hasAncestorTable = false;
        let p = tbl.parentElement;
        while (p && p !== rootEl) {
          if (tableSet.has(p)) { hasAncestorTable = true; break; }
          p = p.parentElement;
        }
        if (hasAncestorTable) continue;

        let wrap = tbl.parentElement?.classList?.contains('table-scroll-wrap') ? tbl.parentElement : null;
        if (!wrap) {
          wrap = document.createElement('div');
          wrap.className = 'table-scroll-wrap';
          tbl.parentNode.insertBefore(wrap, tbl);
          wrap.appendChild(tbl);
        }
        if (!wrap.querySelector(':scope > .table-zoom-btn')) {
          wrapsToCheck.push({ wrap, tbl });
        }
      }

      if (!wrapsToCheck.length) return;

      // 2. Geçiş (yalnızca okuma): Karttan taşan tabloları ölç
      const wideWraps = [];
      for (let i = 0; i < wrapsToCheck.length; i++) {
        const item = wrapsToCheck[i];
        if (item.wrap.scrollWidth > item.wrap.clientWidth + 6 && item.wrap.clientWidth > 120) {
          wideWraps.push(item);
        }
      }

      // 3. Geçiş (yalnızca yazma): Taşan tablolara sağ üstte metni örtmeyen küçük 🔍 inceleme düğmesi ekle
      for (let i = 0; i < wideWraps.length; i++) {
        const { wrap, tbl } = wideWraps[i];
        if (!wrap.isConnected || wrap.querySelector(':scope > .table-zoom-btn')) continue;
        const zoomBtn = document.createElement('button');
        zoomBtn.type = 'button';
        zoomBtn.className = 'fit-zoom-btn table-zoom-btn';
        zoomBtn.textContent = '🔍';
        zoomBtn.title = 'Tam ekran tablo inceleyici';
        zoomBtn.setAttribute('aria-label', 'Tam ekran tablo inceleyici');
        zoomBtn.onclick = (ev) => {
          ev.stopPropagation();
          openZoomInspectHtml(tbl.outerHTML, 'Tablo İnceleyici');
        };
        wrap.insertBefore(zoomBtn, tbl);
      }
    }

    /* ==========================================================================
       TABLO SÜTUN, SATIR VE ÇİZGİ DÜZENLEYİCİ
       ========================================================================== */
    let currentHoveredTable = null;
    let editingTableRef = null;
    let editingTableEditableEl = null;

    function positionTableActionPill(tbl) {
      const pill = document.getElementById('tableActionPill');
      if (!pill || !tbl || !document.contains(tbl)) {
        if (pill) pill.style.display = 'none';
        return;
      }
      const rect = tbl.getBoundingClientRect();
      if (rect.width < 40 || rect.bottom < 0 || rect.top > window.innerHeight) {
        pill.style.display = 'none';
        return;
      }
      currentHoveredTable = tbl;
      pill.style.top = Math.max(8, rect.top - 28) + 'px';
      pill.style.left = Math.min(window.innerWidth - 135, Math.max(8, rect.right - 122)) + 'px';
      pill.style.display = 'inline-flex';
    }

    document.addEventListener('mouseover', (e) => {
      const tbl = e.target?.closest?.('.card-content table, .premise-text-area table, .side-note-body table');
      if (tbl) positionTableActionPill(tbl);
    });
    document.addEventListener('click', (e) => {
      if (e.target?.closest?.('#tableActionPill')) return;
      const tbl = e.target?.closest?.('.card-content table, .premise-text-area table, .side-note-body table');
      if (tbl) positionTableActionPill(tbl);
      else if (!e.target?.closest?.('#tableEditorModal')) {
        const pill = document.getElementById('tableActionPill');
        if (pill) pill.style.display = 'none';
      }
    });

    function openTableEditorForCurrent() {
      if (currentHoveredTable && document.contains(currentHoveredTable)) {
        openTableEditor(currentHoveredTable);
      }
    }

    function openTableEditorForCard(blockId) {
      const row = document.getElementById('row_' + blockId);
      const tbl = row?.querySelector('.card-content table, .premise-text-area table');
      if (!tbl) return showLocalNotice('Bu kartta düzenlenecek tablo bulunamadı.');
      openTableEditor(tbl);
    }

    function openTableEditor(tbl) {
      if (!tbl) return;
      editingTableRef = tbl;
      editingTableEditableEl = tbl.closest('.card-content, .premise-text-area, .side-note-body');
      const pill = document.getElementById('tableActionPill');
      if (pill) pill.style.display = 'none';
      renderTableEditorBody();
      document.getElementById('tableEditorModal').classList.add('open');
    }

    function getTableColCount(tbl) {
      return Math.max(1, ...[...tbl.rows].map(r => r.cells.length));
    }

    function renderTableEditorBody() {
      const body = document.getElementById('tableEditorBody');
      const tbl = editingTableRef;
      if (!body || !tbl) return;

      const has = (c) => tbl.classList.contains(c);
      const colCount = getTableColCount(tbl);
      const cols = [...tbl.querySelectorAll('colgroup col')];
      const widths = Array.from({ length: colCount }, (_, i) => {
        const m = (cols[i]?.getAttribute('style') || '').match(/width\s*:\s*(\d+(?:\.\d+)?)%/i);
        return m ? Number(m[1]) : '';
      });

      const borderMode = has('so-tbl-hlines') ? 'hlines' : has('so-tbl-bold') ? 'bold' : has('so-tbl-plain') ? 'plain' : 'grid';
      const layoutMode = has('so-tbl-fixed') ? 'fixed' : has('so-tbl-compact') ? 'compact' : 'auto';
      const padMode = has('so-tbl-tight') ? 'tight' : has('so-tbl-wide') ? 'wide' : 'normal';

      body.innerHTML = `
        <div>
          <div style="font-weight:700;margin-bottom:6px;">📐 Sütun Yerleşimi &amp; Sığdırma</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="tool-btn ${layoutMode === 'auto' ? 'active' : ''}" onclick="setTableLayoutMode('auto')">Otomatik Sığdır</button>
            <button class="tool-btn ${layoutMode === 'fixed' ? 'active' : ''}" onclick="setTableLayoutMode('fixed')">Eşit Sütunlar</button>
            <button class="tool-btn ${layoutMode === 'compact' ? 'active' : ''}" onclick="setTableLayoutMode('compact')">Kompakt</button>
          </div>
        </div>

        <div>
          <div style="font-weight:700;margin-bottom:6px;">📏 Satır &amp; Sütun Çizgileri</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="tool-btn ${borderMode === 'grid' ? 'active' : ''}" onclick="setTableBorderMode('grid')">Tam Izgara</button>
            <button class="tool-btn ${borderMode === 'hlines' ? 'active' : ''}" onclick="setTableBorderMode('hlines')">Yalnızca Yatay</button>
            <button class="tool-btn ${borderMode === 'bold' ? 'active' : ''}" onclick="setTableBorderMode('bold')">Kalın Çizgi</button>
            <button class="tool-btn ${borderMode === 'plain' ? 'active' : ''}" onclick="setTableBorderMode('plain')">Çizgisiz / Sade</button>
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:600;">
            <input type="checkbox" ${has('so-tbl-zebra') ? 'checked' : ''} onchange="toggleTableZebra(this.checked)" />
            <span>Zebra Satır Dolgusu</span>
          </label>
          <div style="display:flex;gap:5px;align-items:center;">
            <span style="font-weight:600;color:var(--text-muted);">Sıkılık:</span>
            <button class="card-mini-btn ${padMode === 'tight' ? 'pin-active' : ''}" style="border:1px solid var(--border-soft);" onclick="setTablePadMode('tight')">Sıkı</button>
            <button class="card-mini-btn ${padMode === 'normal' ? 'pin-active' : ''}" style="border:1px solid var(--border-soft);" onclick="setTablePadMode('normal')">Normal</button>
            <button class="card-mini-btn ${padMode === 'wide' ? 'pin-active' : ''}" style="border:1px solid var(--border-soft);" onclick="setTablePadMode('wide')">Geniş</button>
          </div>
        </div>

        <div style="border-top:1px solid var(--border-soft);padding-top:10px;">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
            <span style="font-weight:700;">↔ Sütun Genişlikleri (%)</span>
            <button class="card-mini-btn" style="border:1px solid var(--border-soft);" onclick="resetTableColumnWidths()">↺ Otomatik Sıfırla</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:6px;">
            ${widths.map((w, idx) => `
              <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--text-muted);">
                <span>Sütun ${idx + 1}</span>
                <input type="number" min="5" max="90" placeholder="Oto" value="${w}" class="code-box" style="padding:5px 8px;" onchange="setTableColumnWidth(${idx}, this.value)" />
              </label>
            `).join('')}
          </div>
        </div>

        <div style="border-top:1px solid var(--border-soft);padding-top:10px;display:flex;gap:6px;flex-wrap:wrap;justify-content:space-between;">
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <button class="tool-btn" onclick="mutateTableStructure('addRow')">+ Satır</button>
            <button class="tool-btn" onclick="mutateTableStructure('addCol')">+ Sütun</button>
            <button class="tool-btn" onclick="mutateTableStructure('delRow')">− Son Satır</button>
            <button class="tool-btn" onclick="mutateTableStructure('delCol')">− Son Sütun</button>
          </div>
          <button class="tool-btn active" onclick="finishTableEditing()">✓ Uygula &amp; Kapat</button>
        </div>
      `;
    }

    function commitTableChange() {
      if (editingTableEditableEl) syncEditableContainer(editingTableEditableEl);
      renderTableEditorBody();
    }
    function setTableLayoutMode(mode) {
      if (!editingTableRef) return;
      pushUndo();
      editingTableRef.classList.remove('so-tbl-fixed', 'so-tbl-compact');
      if (mode === 'fixed') editingTableRef.classList.add('so-tbl-fixed');
      if (mode === 'compact') editingTableRef.classList.add('so-tbl-compact');
      commitTableChange();
    }
    function setTableBorderMode(mode) {
      if (!editingTableRef) return;
      pushUndo();
      editingTableRef.classList.remove('so-tbl-hlines', 'so-tbl-bold', 'so-tbl-plain');
      if (mode === 'hlines') editingTableRef.classList.add('so-tbl-hlines');
      if (mode === 'bold') editingTableRef.classList.add('so-tbl-bold');
      if (mode === 'plain') editingTableRef.classList.add('so-tbl-plain');
      commitTableChange();
    }
    function toggleTableZebra(on) {
      if (!editingTableRef) return;
      pushUndo();
      editingTableRef.classList.toggle('so-tbl-zebra', Boolean(on));
      commitTableChange();
    }
    function setTablePadMode(mode) {
      if (!editingTableRef) return;
      pushUndo();
      editingTableRef.classList.remove('so-tbl-tight', 'so-tbl-wide');
      if (mode === 'tight') editingTableRef.classList.add('so-tbl-tight');
      if (mode === 'wide') editingTableRef.classList.add('so-tbl-wide');
      commitTableChange();
    }
    function setTableColumnWidth(colIdx, pctVal) {
      if (!editingTableRef) return;
      pushUndo();
      const count = getTableColCount(editingTableRef);
      let cg = editingTableRef.querySelector('colgroup');
      if (!cg) {
        cg = document.createElement('colgroup');
        editingTableRef.prepend(cg);
      }
      while (cg.children.length < count) cg.appendChild(document.createElement('col'));
      const num = parseFloat(pctVal);
      if (num >= 5 && num <= 95) {
        cg.children[colIdx].setAttribute('style', `width:${num}%`);
        editingTableRef.classList.add('so-tbl-fixed');
      } else {
        cg.children[colIdx].removeAttribute('style');
      }
      commitTableChange();
    }
    function resetTableColumnWidths() {
      if (!editingTableRef) return;
      pushUndo();
      editingTableRef.querySelector('colgroup')?.remove();
      editingTableRef.classList.remove('so-tbl-fixed');
      commitTableChange();
    }
    function mutateTableStructure(op) {
      const tbl = editingTableRef;
      if (!tbl) return;
      pushUndo();
      const colCount = getTableColCount(tbl);
      if (op === 'addRow') {
        const tbody = tbl.tBodies[0] || tbl;
        const tr = document.createElement('tr');
        for (let i = 0; i < colCount; i++) {
          const td = document.createElement('td');
          td.textContent = ' ';
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      } else if (op === 'delRow') {
        if (tbl.rows.length > 1) tbl.deleteRow(tbl.rows.length - 1);
      } else if (op === 'addCol') {
        [...tbl.rows].forEach((r, ri) => {
          const cell = document.createElement(ri === 0 && r.parentElement?.tagName === 'THEAD' ? 'th' : 'td');
          cell.textContent = ri === 0 ? `Sütun ${colCount + 1}` : ' ';
          r.appendChild(cell);
        });
      } else if (op === 'delCol' && colCount > 1) {
        [...tbl.rows].forEach(r => { if (r.cells.length > 1) r.deleteCell(r.cells.length - 1); });
        const cg = tbl.querySelector('colgroup');
        if (cg && cg.lastElementChild) cg.lastElementChild.remove();
      }
      commitTableChange();
    }
    function finishTableEditing() {
      closeModal('tableEditorModal');
      if (editingTableEditableEl) syncEditableContainer(editingTableEditableEl);
      renderEditor();
    }

    /* ==========================================================================
       AKILLI OTOMATİK A4 SAYFA BÖLME & BASKI OPTİMİZASYONU
       ========================================================================== */
    let printPreviewBadgesVisible = false;

    function clearAutoPageBreaks() {
      document.body.classList.remove('print-fit-tables', 'print-clean-book', 'print-closed-tapes', 'so-print-ink-expand', 'so-print-ink-hide');
      document.querySelectorAll('.auto-page-break').forEach(el => el.classList.remove('auto-page-break'));
      document.querySelectorAll('.allow-internal-break').forEach(el => el.classList.remove('allow-internal-break'));
      document.querySelectorAll('.print-keep-with-next').forEach(el => el.classList.remove('print-keep-with-next'));
      document.querySelectorAll('.print-atomic-card').forEach(el => el.classList.remove('print-atomic-card'));
      document.querySelectorAll('.auto-page-break-badge').forEach(el => el.remove());
      printPreviewBadgesVisible = false;
      renderA4PageGuides();
      const btn = document.getElementById('btnTogglePrintPreviewBadges');
      if (btn) btn.textContent = '👁️ Sayfa Sınırlarını Göster';
    }

    function classifyPrintElementRole(el, nextEl) {
      if (!el || el.nodeType !== 1) return { isHeading: false, isUnit: false };
      const tag = el.tagName;
      const txt = (el.textContent || '').trim().replace(/\s+/g, ' ');
      if (!txt) return { isHeading: false, isUnit: false };

      const isHtmlHeading = /^H[1-6]$/.test(tag);
      const isUnitText = /^(ÜNİTE|BÖLÜM|PART|MODÜL)\s*\d+/i.test(txt) && txt.length <= 140;
      let isPseudoHeading = false;

      if (!isHtmlHeading && (tag === 'P' || tag === 'DIV') && txt.length <= 130 && !el.querySelector('br')) {
        const firstEl = el.firstElementChild;
        const strongTxt = firstEl && (firstEl.tagName === 'STRONG' || firstEl.tagName === 'B')
          ? firstEl.textContent.trim().replace(/\s+/g, ' ')
          : '';
        if (strongTxt && strongTxt.length >= txt.length * 0.72) isPseudoHeading = true;
        else if (/^(\d+(\.\d+)+\.?(\s|$)|Soru\s*\d+|S\d+[:.)]|Kritik\s+Terimler|Özet\b)/i.test(txt)) isPseudoHeading = true;
      }

      const isQuestionStem = Boolean(nextEl && nextEl.classList?.contains('choice-line') && !el.classList?.contains('choice-line'));
      return {
        isHeading: isHtmlHeading || isPseudoHeading || isQuestionStem,
        isUnit: /^H[12]$/.test(tag) || isUnitText
      };
    }

    function computeAutoPageBreaks(strategy = 'smart-book', unitBreakOn = false) {
      const container = document.getElementById('editorContainer');
      if (!container) return { pageCount: 1, autoBreaksCount: 0, breakTargets: [], keepWithNextTargets: [], atomicCards: [], headingCount: 0 };

      const liveRows = [...container.querySelectorAll(':scope > .block-row:not(.filtered-out)')];
      if (!liveRows.length) return { pageCount: 1, autoBreaksCount: 0, breakTargets: [], keepWithNextTargets: [], atomicCards: [], headingCount: 0 };

      const sim = container.cloneNode(true);
      sim.id = '';
      sim.className = 'editor-container print-sim-stage';
      sim.querySelectorAll('.auto-page-break-badge, .a4-page-guide').forEach(b => b.remove());
      sim.querySelectorAll('.auto-page-break, .print-keep-with-next, .print-atomic-card').forEach(b => {
        b.classList.remove('auto-page-break', 'print-keep-with-next', 'print-atomic-card');
      });
      document.body.appendChild(sim);

      const PAGE_H = 980;
      const ATOMIC_MAX_H = Math.round(PAGE_H * 0.85);
      const UNIT_MIN_USED = 220; // Boş sayfa önleme eşiği: sayfa başında en az 220px içerik yoksa zorla bölme
      const simHeader = sim.querySelector('.note-header-compact');
      const simRows = [...sim.querySelectorAll(':scope > .block-row:not(.filtered-out)')];
      let pageUsed = simHeader ? simHeader.offsetHeight + 14 : 0;
      let pageCount = 1;
      const breakTargets = [];
      const keepWithNextTargets = [];
      const atomicCards = [];
      const longBoxes = [];

      const advanceFlow = (h) => {
        if (!h || h <= 0) return;
        if (pageUsed + h > PAGE_H) {
          pageCount++;
          pageUsed = h <= PAGE_H ? h : (h % PAGE_H);
        } else {
          pageUsed += h;
        }
      };

      for (let i = 0; i < liveRows.length; i++) {
        const liveRow = liveRows[i];
        const simRow = simRows[i];
        if (!simRow) continue;

        if (liveRow.classList.contains('page-break-before') && pageUsed > 40) {
          pageCount++;
          pageUsed = 0;
        }

        const liveCard = liveRow.querySelector('.lesson-card');
        const simCard = simRow.querySelector('.lesson-card');
        if (liveCard && simCard && simCard.offsetHeight <= ATOMIC_MAX_H) {
          atomicCards.push(liveCard);
        }

        const liveContent = liveRow.querySelector('.card-content');
        const simContent = simRow.querySelector('.card-content');
        const liveChildren = liveContent ? [...liveContent.children] : [];
        const simChildren = simContent ? [...simContent.children] : [];

        for (let ci = 0; ci < liveChildren.length; ci++) {
          const liveCh = liveChildren[ci];
          const simCh = simChildren[ci];
          if (!simCh) continue;

          const role = classifyPrintElementRole(liveCh, liveChildren[ci + 1]);
          if (role.isHeading) keepWithNextTargets.push(liveCh);

          if (strategy !== 'manual' && unitBreakOn && role.isUnit && pageUsed >= UNIT_MIN_USED) {
            breakTargets.push({ type: 'unit', el: liveCh, label: 'Ünite / Ana Bölüm' });
            pageCount++;
            pageUsed = 0;
          }

          if ((simCh.tagName === 'UL' || simCh.tagName === 'OL') && simCh.offsetHeight > 160) {
            for (const li of [...simCh.children]) {
              advanceFlow((li.offsetHeight || 22) + 4);
            }
          } else {
            advanceFlow((simCh.offsetHeight || 24) + 6);
          }
        }

        liveRow.querySelectorAll('.independent-premise-box').forEach((liveP, pi) => {
          const simP = simRow.querySelectorAll('.independent-premise-box')[pi];
          if (simP && simP.offsetHeight > ATOMIC_MAX_H) longBoxes.push(liveP);
          advanceFlow((simP?.offsetHeight || 60) + 8);
        });
        liveRow.querySelectorAll('.side-note-box').forEach((liveS, si) => {
          const simS = simRow.querySelectorAll('.side-note-box')[si];
          if (simS && simS.offsetHeight > ATOMIC_MAX_H) longBoxes.push(liveS);
          advanceFlow((simS?.offsetHeight || 60) + 8);
        });
        liveRow.querySelectorAll('.so-ink-block').forEach((liveI, ii) => {
          const simI = simRow.querySelectorAll('.so-ink-block')[ii];
          if (simI && simI.offsetHeight > ATOMIC_MAX_H) longBoxes.push(liveI);
        });
      }

      sim.remove();
      return {
        pageCount,
        autoBreaksCount: breakTargets.length,
        breakTargets,
        keepWithNextTargets,
        atomicCards,
        longBoxes,
        headingCount: keepWithNextTargets.length
      };
    }

    function applyComputedPrintBreaks(plan, strategy = 'smart-book', withVisualBadges = false) {
      clearAutoPageBreaks();
      if (strategy === 'smart-book') {
        document.body.classList.add('print-clean-book');
      }
      if (strategy !== 'manual') {
        plan.atomicCards.forEach(c => c?.classList.add('print-atomic-card'));
        plan.keepWithNextTargets.forEach(el => el?.classList.add('print-keep-with-next'));
      }
      (plan.longBoxes || []).forEach(b => b?.classList.add('allow-internal-break'));
      plan.breakTargets.forEach(t => {
        if (!t.el) return;
        t.el.classList.add('auto-page-break');
        if (withVisualBadges && t.el.parentNode) {
          const badge = document.createElement('div');
          badge.className = 'auto-page-break-badge';
          badge.textContent = `✂ Yeni Sayfa (${t.label})`;
          t.el.parentNode.insertBefore(badge, t.el);
        }
      });
    }

    function openPrintOptimizerModal() {
      const note = getActiveNote();
      if (!note) return showLocalNotice('Yazdırılacak aktif not bulunamadı.');
      window.soInk?.hydrateAllInEditor?.();
      document.getElementById('printOptimizerModal').classList.add('open');
      refreshPrintOptimizerSummary();
    }

    function refreshPrintOptimizerSummary() {
      const strategy = document.getElementById('printStrategySelect')?.value || 'smart-book';
      const unitBreakOn = Boolean(document.getElementById('printUnitBreakChk')?.checked);
      const plan = computeAutoPageBreaks(strategy, unitBreakOn);
      const box = document.getElementById('printSummaryBox');
      if (!box) return;
      if (strategy === 'manual') {
        box.innerHTML = `<div><strong>Tahmini Çıktı:</strong> ~${plan.pageCount} A4 sayfası</div>
           <div style="margin-top:4px;color:var(--text-muted);">Yalnızca sizin eklediğiniz manuel sayfa kesmeleri uygulanır; liste ve paragraflar tarayıcı akışıyla dolar.</div>`;
      } else {
        const modeText = strategy === 'smart-book'
          ? 'Kart çerçeveleri ve renk vurguları korunarak boşluksuz ders notu akışı uygulanır.'
          : 'Kart kutuları ve renk vurguları korunur; bir sayfadan uzun kartlar kesilmeden içeriden bölünür.';
        box.innerHTML = `<div><strong>Tahmini Çıktı:</strong> ~${plan.pageCount} A4 sayfası</div>
           <div style="margin-top:4px;color:var(--text-muted);">${modeText} <strong>${plan.headingCount}</strong> başlık/soru kökü altındaki liste ve şıklarla birleştirildi${unitBreakOn ? `, <strong>${plan.autoBreaksCount}</strong> ünite başlangıcına yeni sayfa eklendi` : ''}.</div>`;
      }
    }

    function togglePrintPreviewBadges() {
      if (printPreviewBadgesVisible) {
        clearAutoPageBreaks();
        return;
      }
      const strategy = document.getElementById('printStrategySelect')?.value || 'smart-book';
      const unitBreakOn = Boolean(document.getElementById('printUnitBreakChk')?.checked);
      const plan = computeAutoPageBreaks(strategy, unitBreakOn);
      applyComputedPrintBreaks(plan, strategy, true);
      renderA4PageGuides(true);
      printPreviewBadgesVisible = true;
      const btn = document.getElementById('btnTogglePrintPreviewBadges');
      if (btn) btn.textContent = '🙈 Sayfa Sınırlarını Gizle';
      closeModal('printOptimizerModal');
      showStudioToast(`~${plan.pageCount} A4 sayfa sınırı ekranda işaretlendi.`, '🖨️ Yazdır', () => openPrintOptimizerModal(), 6500);
    }

    function executeSmartPrint() {
      const strategy = document.getElementById('printStrategySelect')?.value || 'smart-book';
      const unitBreakOn = Boolean(document.getElementById('printUnitBreakChk')?.checked);
      const fitTables = document.getElementById('printFitTablesChk')?.checked !== false;
      const closeTapes = Boolean(document.getElementById('printClosedTapesChk')?.checked);
      const inkPrintMode = document.getElementById('soPrintInkMode')?.value || 'screen';
      const plan = computeAutoPageBreaks(strategy, unitBreakOn);
      applyComputedPrintBreaks(plan, strategy, false);
      if (fitTables) document.body.classList.add('print-fit-tables');
      if (closeTapes) document.body.classList.add('print-closed-tapes');
      if (inkPrintMode === 'expand') document.body.classList.add('so-print-ink-expand');
      else if (inkPrintMode === 'hide') document.body.classList.add('so-print-ink-hide');
      closeModal('printOptimizerModal');

      const cleanup = () => {
        window.removeEventListener('afterprint', cleanup);
        clearAutoPageBreaks();
      };
      window.addEventListener('afterprint', cleanup);
      setTimeout(() => window.print(), 40);
    }

    let nativePrintPrepared = false;
    window.addEventListener('beforeprint', () => {
      if (document.querySelector('.print-atomic-card, .allow-internal-break, .print-keep-with-next')) return;
      const container = document.getElementById('editorContainer');
      if (!container) return;
      const maxAtomicH = 830;
      container.querySelectorAll('.block-row:not(.filtered-out) .lesson-card').forEach(card => {
        if (card.offsetHeight > 0 && card.offsetHeight <= maxAtomicH) card.classList.add('print-atomic-card');
      });
      container.querySelectorAll('.block-row:not(.filtered-out) .independent-premise-box, .block-row:not(.filtered-out) .side-note-box').forEach(box => {
        if (box.offsetHeight > maxAtomicH) box.classList.add('allow-internal-break');
      });
      nativePrintPrepared = true;
    });
    window.addEventListener('afterprint', () => {
      if (!nativePrintPrepared) return;
      nativePrintPrepared = false;
      clearAutoPageBreaks();
    });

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
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      if (!blk) return;
      openZoomInspectHtml(blk.html || '', '🔍 Kart Tam Ekran İnceleme');
    }

    function setInspectZoom(nextScale) {
      inspectZoomScale = Math.min(2.6, Math.max(0.45, Math.round(nextScale * 100) / 100));
      const stage = document.getElementById('zoomInspectStage');
      const lbl = document.getElementById('inspectZoomLabel');
      if (stage) stage.style.transform = `scale(${inspectZoomScale})`;
      if (lbl) lbl.textContent = '%' + Math.round(inspectZoomScale * 100);
    }

    function fitInspectStageToModal() {
      const vp = document.getElementById('zoomInspectViewport');
      const stage = document.getElementById('zoomInspectStage');
      if (!vp || !stage) return;
      stage.style.transform = 'scale(1)';
      const availW = Math.max(200, vp.clientWidth - 28);
      const contentW = stage.scrollWidth || availW;
      const ratio = contentW > availW ? Math.max(0.45, availW / contentW) : 1;
      setInspectZoom(ratio);
    }

    /* NOT İÇİ CANLI ARAMA (DOM ÜZERİNDE GÜVENLİ EŞLEŞME VURGUSU) */
    function toggleInNoteSearchBar() {
      inNoteSearchOpen = !inNoteSearchOpen;
      if (!inNoteSearchOpen) {
        clearInNoteSearchHighlights();
        inNoteSearchQuery = '';
      }
      renderEditor();
      if (inNoteSearchOpen) {
        setTimeout(() => {
          const inp = document.getElementById('inNoteSearchInput');
          if (inp) { inp.focus(); inp.select(); }
        }, 40);
      }
    }

    function closeInNoteSearchBar() {
      inNoteSearchOpen = false;
      inNoteSearchQuery = '';
      clearInNoteSearchHighlights();
      renderEditor();
    }

    function clearInNoteSearchHighlights() {
      document.querySelectorAll('#editorContainer mark.search-hit').forEach(m => {
        const parent = m.parentNode;
        if (parent) {
          parent.replaceChild(document.createTextNode(m.textContent), m);
          parent.normalize();
        }
      });
      inNoteMatchElements = [];
      inNoteMatchIndex = -1;
    }

    function runInNoteSearch(val) {
      inNoteSearchQuery = val;
      applyInNoteSearchHighlights(true);
    }

    function applyInNoteSearchHighlights(autoJumpFirst = true) {
      clearInNoteSearchHighlights();
      const countEl = document.getElementById('inNoteSearchCount');
      const q = (inNoteSearchQuery || '').trim();
      if (!q) {
        if (countEl) countEl.textContent = '0 / 0';
        return;
      }
      const lowerQ = q.toLowerCase();
      const container = document.getElementById('editorContainer');
      if (!container) return;

      const textAreas = container.querySelectorAll('.card-content, .premise-text-area, .side-note-body');
      textAreas.forEach(area => {
        const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT, {
          acceptNode(node) {
            if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
            if (node.parentElement?.closest('.katex, script, style, .fit-zoom-btn')) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
          }
        });
        const nodes = [];
        let cur;
        while ((cur = walker.nextNode())) nodes.push(cur);

        nodes.forEach(textNode => {
          const text = textNode.nodeValue;
          const lowerText = text.toLowerCase();
          let startIdx = 0;
          let foundIdx = lowerText.indexOf(lowerQ, startIdx);
          if (foundIdx === -1) return;

          const frag = document.createDocumentFragment();
          while (foundIdx !== -1) {
            if (foundIdx > startIdx) {
              frag.appendChild(document.createTextNode(text.slice(startIdx, foundIdx)));
            }
            const mark = document.createElement('mark');
            mark.className = 'search-hit';
            mark.textContent = text.slice(foundIdx, foundIdx + q.length);
            frag.appendChild(mark);
            inNoteMatchElements.push(mark);

            startIdx = foundIdx + q.length;
            foundIdx = lowerText.indexOf(lowerQ, startIdx);
          }
          if (startIdx < text.length) {
            frag.appendChild(document.createTextNode(text.slice(startIdx)));
          }
          textNode.parentNode.replaceChild(frag, textNode);
        });
      });

      if (inNoteMatchElements.length > 0) {
        inNoteMatchIndex = 0;
        if (countEl) countEl.textContent = `1 / ${inNoteMatchElements.length}`;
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
      if (countEl) countEl.textContent = `${idx + 1} / ${inNoteMatchElements.length}`;
      const row = target.closest('.block-row');
      if (row && row.classList.contains('filtered-out')) {
        row.classList.remove('filtered-out');
      }
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function switchInNoteToGlobalSearch() {
      const q = inNoteSearchQuery;
      openSearchModal();
      const gInp = document.getElementById('globalSearchInput');
      if (gInp && q) {
        gInp.value = q;
        runGlobalSearch(q);
      }
    }

