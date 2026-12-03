import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { openCustomPopover } from '../../ui/popover.js';
import { stripHtmlToText } from '../editor/html-clean.js';

export const PIN_DEFS = [
  { key: 'red', emoji: '🔴', label: 'Anlamadım', cls: 'pin-red' },
  { key: 'amber', emoji: '🟡', label: 'Tekrar', cls: 'pin-amber' },
  { key: 'purple', emoji: '🟣', label: 'Önemli', cls: 'pin-purple' }
];

export const PIN_LABELS = {
  red: { text: '🔴 Anlamadım', cls: 'pin-red' },
  amber: { text: '🟡 Tekrar', cls: 'pin-amber' },
  purple: { text: '🟣 Önemli', cls: 'pin-purple' }
};

export const HL_DEFS = [
  { key: 'yellow', emoji: '🟨', label: 'Sarı', cls: 'hl-yellow' },
  { key: 'green', emoji: '🟩', label: 'Yeşil', cls: 'hl-green' },
  { key: 'pink', emoji: '🩷', label: 'Pembe', cls: 'hl-pink' }
];

export function extractBlockHighlights(html = '') {
  const found = [];
  if (!html) return found;
  if (/hl-yellow|data-hl=["']yellow["']/i.test(html)) found.push('yellow');
  if (/hl-green|data-hl=["']green["']/i.test(html)) found.push('green');
  if (/hl-pink|data-hl=["']pink["']/i.test(html)) found.push('pink');
  return found;
}

export function extractBlockAllPins(block) {
  const set = new Set(Array.isArray(block?.pins) ? block.pins : []);
  const html = block?.html || '';
  if (html.includes('data-inline-pin')) {
    for (const def of PIN_DEFS) {
      if (new RegExp(`data-inline-pin=["']${def.key}["']`, 'i').test(html)) {
        set.add(def.key);
      }
    }
  }
  return PIN_DEFS.map((d) => d.key).filter((k) => set.has(k));
}

export function hasActiveStudyFilter() {
  const pins = store.getSetting('pinFilter', []);
  const hls = store.getSetting('highlightFilter', []);
  return (Array.isArray(pins) && pins.length > 0) || (Array.isArray(hls) && hls.length > 0);
}

export function matchesStudyFilter(block) {
  const pinFilters = store.getSetting('pinFilter', []);
  const hlFilters = store.getSetting('highlightFilter', []);
  const hasPin = Array.isArray(pinFilters) && pinFilters.length > 0;
  const hasHl = Array.isArray(hlFilters) && hlFilters.length > 0;
  if (!hasPin && !hasHl) return true;

  if (hasPin) {
    const pins = extractBlockAllPins(block);
    if (pinFilters.some((f) => pins.includes(f))) return true;
  }
  if (hasHl) {
    const hls = extractBlockHighlights(block.html || '');
    if (hlFilters.some((f) => hls.includes(f))) return true;
  }
  return false;
}

export function toggleBlockPinColor(blockId, color) {
  const blk = store.blocks.get(blockId);
  if (!blk) return;
  const order = ['red', 'amber', 'purple'];
  const cur = new Set(Array.isArray(blk.pins) ? blk.pins : []);
  if (cur.has(color)) cur.delete(color);
  else cur.add(color);
  const next = order.filter((k) => cur.has(k));
  commands.dispatch({
    type: 'block.update',
    id: blockId,
    patch: { pins: next },
    label: 'Kart pini güncellendi'
  });
}

export function openMultiPinPopover(anchorEl, blockId) {
  openCustomPopover(anchorEl, {
    title: '📌 Kart Pinleri (Çoklu)',
    width: 256,
    render: (contentEl, close) => {
      const renderRows = () => {
        const blk = store.blocks.get(blockId);
        if (!blk) {
          close();
          return;
        }
        const active = new Set(Array.isArray(blk.pins) ? blk.pins : []);
        const list = document.createElement('div');
        list.className = 'ctx-menu-list';

        for (const def of PIN_DEFS) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `ctx-menu-btn${active.has(def.key) ? ' is-selected' : ''}`;
          const left = document.createElement('span');
          left.textContent = `${def.emoji} ${def.label}`;
          const right = document.createElement('span');
          right.className = 'kbd';
          right.textContent = active.has(def.key) ? 'Açık ✓' : 'Ekle';
          btn.append(left, right);
          btn.addEventListener('click', () => {
            toggleBlockPinColor(blockId, def.key);
            renderRows();
          });
          list.appendChild(btn);
        }

        if (active.size > 0) {
          const clr = document.createElement('button');
          clr.type = 'button';
          clr.className = 'ctx-menu-btn is-danger';
          clr.textContent = '✕ Tüm Pinleri Kaldır';
          clr.addEventListener('click', () => {
            commands.dispatch({
              type: 'block.update',
              id: blockId,
              patch: { pins: [] },
              label: 'Pinler temizlendi'
            });
            close();
          });
          list.appendChild(clr);
        }

        contentEl.replaceChildren(list);
      };
      renderRows();
    }
  });
}

export function togglePinFilter(color) {
  if (!color) return;
  const cur = new Set(store.getSetting('pinFilter', []));
  if (cur.has(color)) cur.delete(color);
  else cur.add(color);
  void commands.setSetting('pinFilter', [...cur]);
}

export function toggleHighlightFilter(color) {
  if (!color) return;
  const cur = new Set(store.getSetting('highlightFilter', []));
  if (cur.has(color)) cur.delete(color);
  else cur.add(color);
  void commands.setSetting('highlightFilter', [...cur]);
}

export function clearAllStudyFilters() {
  void commands.setSetting('pinFilter', []);
  void commands.setSetting('highlightFilter', []);
}

export function resetStudyTrack(noteId) {
  const id = noteId || store.ui.activeNoteId;
  const note = store.notes.get(id);
  if (!note) return;
  commands.dispatch({
    type: 'note.update',
    id,
    patch: { progressBlockId: null, progressRatio: 0 },
    label: 'Çalışma parkuru sıfırlandı'
  });
}

function getSectionEntries(blocks) {
  const entries = [];
  blocks.forEach((blk, idx) => {
    const html = blk.html || '';
    const headingMatch = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/i.exec(html);
    const title = headingMatch
      ? stripHtmlToText(headingMatch[2])
      : stripHtmlToText(html).slice(0, 42);
    entries.push({
      blockId: blk.id,
      idx,
      isHeading: Boolean(headingMatch),
      label: `${idx + 1}. ${title || `Kart #${idx + 1}`}`
    });
  });
  return entries;
}

export function buildStudyToolbar(note, blocks, { onJumpToBlock } = {}) {
  const bar = document.createElement('section');
  bar.className = 'study-bar';
  bar.id = 'studyToolbar';
  bar.setAttribute('aria-label', 'Çalışma Filtreleri ve Parkur');

  const countsPin = { red: 0, amber: 0, purple: 0 };
  const countsHl = { yellow: 0, green: 0, pink: 0 };
  let visibleCount = 0;

  for (const blk of blocks) {
    if (matchesStudyFilter(blk)) visibleCount += 1;
    for (const p of extractBlockAllPins(blk)) {
      if (countsPin[p] !== undefined) countsPin[p] += 1;
    }
    for (const h of extractBlockHighlights(blk.html || '')) {
      if (countsHl[h] !== undefined) countsHl[h] += 1;
    }
  }

  const filterRow = document.createElement('div');
  filterRow.className = 'study-chip-row';

  const pinFilters = store.getSetting('pinFilter', []);
  for (const def of PIN_DEFS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `study-chip ${def.cls}${pinFilters.includes(def.key) ? ' is-active' : ''}`;
    btn.dataset.action = 'study.togglePinFilter';
    btn.dataset.pin = def.key;
    btn.title = `${def.label} pinine göre süz`;
    btn.textContent = `${def.emoji} ${countsPin[def.key]}`;
    filterRow.appendChild(btn);
  }

  const hlFilters = store.getSetting('highlightFilter', []);
  for (const def of HL_DEFS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `study-chip ${def.cls}${hlFilters.includes(def.key) ? ' is-active' : ''}`;
    btn.dataset.action = 'study.toggleHighlightFilter';
    btn.dataset.hl = def.key;
    btn.title = `${def.label} fosforlu vurguya göre süz`;
    btn.textContent = `${def.emoji} ${countsHl[def.key]}`;
    filterRow.appendChild(btn);
  }

  if (hasActiveStudyFilter()) {
    const stat = document.createElement('span');
    stat.className = 'study-filter-stat';
    stat.textContent = `${visibleCount}/${blocks.length}`;

    const clr = document.createElement('button');
    clr.type = 'button';
    clr.className = 'study-chip is-clear';
    clr.dataset.action = 'study.clearFilters';
    clr.textContent = '✕ Temizle';
    filterRow.append(stat, clr);
  }

  const rightRow = document.createElement('div');
  rightRow.className = 'study-track-row';

  const pct = Math.round((note.progressRatio || 0) * 100);
  const miniTrack = document.createElement('div');
  miniTrack.className = 'study-mini-track';
  miniTrack.title = `Çalışma Parkuru: %${pct}`;
  const miniFill = document.createElement('div');
  miniFill.className = 'study-mini-fill';
  miniFill.style.width = `${pct}%`;
  miniTrack.appendChild(miniFill);

  const pctSpan = document.createElement('span');
  pctSpan.className = 'study-pct';
  pctSpan.textContent = `%${pct}`;

  rightRow.append(miniTrack, pctSpan);

  if (note.progressBlockId) {
    const flagBtn = document.createElement('button');
    flagBtn.type = 'button';
    flagBtn.className = 'study-chip is-flag';
    flagBtn.dataset.action = 'block.scrollTo';
    flagBtn.dataset.blockId = note.progressBlockId;
    flagBtn.title = 'Kaldığım yere git';
    flagBtn.textContent = '🚩 Devam Et';
    rightRow.appendChild(flagBtn);
  }

  const sections = getSectionEntries(blocks);
  if (sections.length > 1) {
    const select = document.createElement('select');
    select.className = 'study-section-select';
    select.setAttribute('aria-label', 'Bölüm seçici');

    const headOpt = document.createElement('option');
    headOpt.value = '';
    headOpt.textContent = `Bölüm Seç (${sections.filter((s) => s.isHeading).length || sections.length})`;
    select.appendChild(headOpt);

    const list = sections.some((s) => s.isHeading)
      ? sections.filter((s) => s.isHeading)
      : sections.slice(0, 60);

    for (const s of list) {
      const opt = document.createElement('option');
      opt.value = s.blockId;
      opt.textContent = s.label.slice(0, 44);
      select.appendChild(opt);
    }

    select.addEventListener('change', (e) => {
      const id = e.target.value;
      if (id && typeof onJumpToBlock === 'function') {
        onJumpToBlock(id);
      }
      e.target.value = '';
    });
    rightRow.appendChild(select);
  }

  bar.append(filterRow, rightRow);
  return bar;
}

export function renderStudyInspector(bodyEl, note, blocks, { stripHtmlSummary }) {
  const activeTab = store.getSetting('inspectorTab', 'outline');
  const panel = document.createElement('div');
  panel.className = 'rb-panel is-active';

  if (activeTab === 'outline') {
    if (!blocks.length) {
      const m = document.createElement('div');
      m.className = 'ctx-msg';
      m.textContent = 'Bu notta henüz kart yok.';
      panel.appendChild(m);
    } else {
      blocks.forEach((blk, idx) => {
        const isHeading = /<h[1-3]\b/i.test(blk.html || '');
        const filteredOut = !matchesStudyFilter(blk);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `inspector-item${note.progressBlockId === blk.id ? ' is-active' : ''}${isHeading ? ' is-heading' : ''}${filteredOut ? ' is-dim' : ''}`;
        btn.dataset.action = 'block.scrollTo';
        btn.dataset.blockId = blk.id;

        const lbl = document.createElement('span');
        lbl.className = 'inspector-item-label';
        const txt = stripHtmlSummary(blk.html) || `Kart #${idx + 1}`;
        lbl.textContent = `${idx + 1}. ${txt.slice(0, 38)}`;

        const badge = document.createElement('span');
        badge.className = 'tree-count';
        const allPins = extractBlockAllPins(blk);
        badge.textContent = note.progressBlockId === blk.id
          ? '🚩'
          : (allPins.length ? allPins.map((p) => PIN_DEFS.find((d) => d.key === p)?.emoji || '●').join('') : '');

        btn.append(lbl, badge);
        panel.appendChild(btn);
      });
    }
  } else if (activeTab === 'pins') {
    const countsPin = { red: 0, amber: 0, purple: 0 };
    const countsHl = { yellow: 0, green: 0, pink: 0 };
    for (const blk of blocks) {
      for (const p of extractBlockAllPins(blk)) {
        if (countsPin[p] !== undefined) countsPin[p] += 1;
      }
      for (const h of extractBlockHighlights(blk.html || '')) {
        if (countsHl[h] !== undefined) countsHl[h] += 1;
      }
    }

    const pinTitle = document.createElement('div');
    pinTitle.className = 'inspector-subhead';
    pinTitle.textContent = 'Kart & Satır İçi Pinleri';
    panel.appendChild(pinTitle);

    const activePins = store.getSetting('pinFilter', []);
    for (const def of PIN_DEFS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `inspector-item${activePins.includes(def.key) ? ' is-active' : ''}`;
      btn.dataset.action = 'study.togglePinFilter';
      btn.dataset.pin = def.key;

      const lbl = document.createElement('span');
      lbl.textContent = `${def.emoji} ${def.label}`;
      const cnt = document.createElement('span');
      cnt.className = 'tree-count';
      cnt.textContent = String(countsPin[def.key]);
      btn.append(lbl, cnt);
      panel.appendChild(btn);
    }

    const hlTitle = document.createElement('div');
    hlTitle.className = 'inspector-subhead';
    hlTitle.textContent = 'Fosforlu Vurgular';
    panel.appendChild(hlTitle);

    const activeHls = store.getSetting('highlightFilter', []);
    for (const def of HL_DEFS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `inspector-item${activeHls.includes(def.key) ? ' is-active' : ''}`;
      btn.dataset.action = 'study.toggleHighlightFilter';
      btn.dataset.hl = def.key;

      const lbl = document.createElement('span');
      lbl.textContent = `${def.emoji} ${def.label} Vurgu`;
      const cnt = document.createElement('span');
      cnt.className = 'tree-count';
      cnt.textContent = String(countsHl[def.key]);
      btn.append(lbl, cnt);
      panel.appendChild(btn);
    }

    if (hasActiveStudyFilter()) {
      const clr = document.createElement('button');
      clr.type = 'button';
      clr.className = 'tb-btn';
      clr.dataset.action = 'study.clearFilters';
      clr.textContent = '✕ Tüm Süzgeçleri Temizle';
      panel.appendChild(clr);
    }

    const matched = blocks
      .map((blk, idx) => ({ blk, idx }))
      .filter(({ blk }) => {
        if (hasActiveStudyFilter()) return matchesStudyFilter(blk);
        return extractBlockAllPins(blk).length > 0 || extractBlockHighlights(blk.html || '').length > 0;
      });

    const matchTitle = document.createElement('div');
    matchTitle.className = 'inspector-subhead';
    matchTitle.textContent = hasActiveStudyFilter()
      ? `Süzülen Kartlar (${matched.length})`
      : `İşaretli Kartlar (${matched.length})`;
    panel.appendChild(matchTitle);

    if (!matched.length) {
      const m = document.createElement('div');
      m.className = 'ctx-msg';
      m.textContent = 'Eşleşen işaretli kart yok.';
      panel.appendChild(m);
    } else {
      for (const { blk, idx } of matched.slice(0, 60)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'inspector-item';
        btn.dataset.action = 'block.scrollTo';
        btn.dataset.blockId = blk.id;
        const lbl = document.createElement('span');
        lbl.className = 'inspector-item-label';
        lbl.textContent = `${idx + 1}. ${stripHtmlSummary(blk.html).slice(0, 34) || `Kart #${idx + 1}`}`;
        const tag = document.createElement('span');
        tag.className = 'tree-count';
        tag.textContent = extractBlockAllPins(blk).map((p) => PIN_DEFS.find((d) => d.key === p)?.emoji || '').join('') || '🖍';
        btn.append(lbl, tag);
        panel.appendChild(btn);
      }
    }
  } else {
    const ratioPct = Math.round((note.progressRatio || 0) * 100);
    const passedCount = blocks.filter((b) => b.passed).length;

    const stat = document.createElement('div');
    stat.className = 'ctx-msg';
    stat.textContent = `Çalışma İlerlemesi: %${ratioPct} · Geçildi: ${passedCount}/${blocks.length}`;

    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = 'progress-fill';
    fill.style.width = `${ratioPct}%`;
    track.appendChild(fill);

    panel.append(stat, track);

    if (note.progressBlockId) {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'tb-btn is-active';
      jump.dataset.action = 'block.scrollTo';
      jump.dataset.blockId = note.progressBlockId;
      jump.textContent = '🚩 Kaldığım Yere Git';

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'tb-btn';
      resetBtn.dataset.action = 'study.resetTrack';
      resetBtn.textContent = '↺ Parkuru Sıfırla';

      const actRow = document.createElement('div');
      actRow.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap;';
      actRow.append(jump, resetBtn);
      panel.appendChild(actRow);
    } else {
      const tip = document.createElement('div');
      tip.className = 'ctx-msg';
      tip.textContent = 'Bir kartın üzerindeki 🚩 bayrağına tıklayarak kaldığınız yeri işaretleyin.';
      panel.appendChild(tip);
    }

    const headings = getSectionEntries(blocks).filter((s) => s.isHeading);
    if (headings.length) {
      const secHead = document.createElement('div');
      secHead.className = 'inspector-subhead';
      secHead.textContent = `Bölüm Başlıkları (${headings.length})`;
      panel.appendChild(secHead);

      for (const h of headings) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `inspector-item${note.progressBlockId === h.blockId ? ' is-active' : ''}`;
        btn.dataset.action = 'block.scrollTo';
        btn.dataset.blockId = h.blockId;
        const lbl = document.createElement('span');
        lbl.className = 'inspector-item-label';
        lbl.textContent = h.label;
        btn.appendChild(lbl);
        panel.appendChild(btn);
      }
    }
  }

  bodyEl.replaceChildren(panel);
}
