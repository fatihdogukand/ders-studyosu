import { listActions, runAction } from '../../core/actions.js';
import { store } from '../../core/store.js';
import { foldTurkish } from '../editor/html-clean.js';
import { selectNote } from '../library/library.js';
import { scrollToBlock } from '../editor/editor.js';
import { searchGlobal } from '../search/search-engine.js';

let selectedIdx = 0;
let currentResults = [];
let workerHits = [];
let lastElapsedMs = 0;
let searchSeq = 0;
let bound = false;

function getEls() {
  return {
    backdrop: document.getElementById('cmdPalette'),
    input: document.getElementById('paletteInput'),
    list: document.getElementById('paletteList')
  };
}

export function isPaletteOpen() {
  return Boolean(getEls().backdrop?.classList.contains('is-open'));
}

function buildItems(query) {
  const q = foldTurkish(query.trim());
  const items = [];

  for (const note of store.getAllActiveNotes()) {
    const title = note.title || 'Adsız Not';
    if (!q || foldTurkish(title).includes(q)) {
      items.push({
        kind: 'note',
        label: `📄 ${title}`,
        hint: note.isQuickNote ? 'Hızlı Not' : 'Notu aç',
        run: () => runAction('note.select', { dataset: { noteId: note.id } })
      });
    }
  }

  for (const act of listActions()) {
    const label = act.label || act.id;
    const group = act.group || '';
    if (!q || foldTurkish(`${label} ${group}`).includes(q)) {
      items.push({
        kind: 'action',
        label,
        hint: act.shortcut || act.hint || '',
        run: () => runAction(act.id, {})
      });
    }
  }

  const base = items.slice(0, 14);
  if (q.length >= 2 && workerHits.length > 0) {
    base.push({
      kind: 'section',
      label: `Kart İçeriği Eşleşmeleri (${workerHits.length} · ${lastElapsedMs} ms)`
    });
    for (const hit of workerHits.slice(0, 10)) {
      base.push({
        kind: 'hit',
        label: `🔎 ${hit.noteTitle}: ${hit.snippet}`,
        hint: 'Karta git',
        run: () => {
          selectNote(hit.noteId);
          requestAnimationFrame(() => scrollToBlock(hit.blockId, { pulse: true }));
        }
      });
    }
  }

  return base;
}

function renderList() {
  const { input, list } = getEls();
  if (!input || !list) return;

  currentResults = buildItems(input.value).filter((item) => item.kind !== 'section');
  const fullItems = buildItems(input.value);
  if (selectedIdx >= currentResults.length) selectedIdx = Math.max(0, currentResults.length - 1);

  list.replaceChildren();
  if (!currentResults.length) {
    const empty = document.createElement('div');
    empty.className = 'ctx-msg';
    empty.style.padding = '12px';
    empty.textContent = 'Eşleşen not, komut veya kart içeriği bulunamadı.';
    list.appendChild(empty);
    return;
  }

  let selectableIdx = 0;
  for (const item of fullItems) {
    if (item.kind === 'section') {
      const sec = document.createElement('div');
      sec.className = 'palette-section';
      sec.textContent = item.label;
      list.appendChild(sec);
      continue;
    }

    const idx = selectableIdx;
    selectableIdx += 1;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `palette-item${idx === selectedIdx ? ' is-selected' : ''}`;

    const labelEl = document.createElement('span');
    labelEl.className = 'palette-item-label';
    labelEl.textContent = item.label;
    btn.appendChild(labelEl);

    if (item.hint) {
      const hintEl = document.createElement('span');
      hintEl.className = 'kbd';
      hintEl.textContent = item.hint;
      btn.appendChild(hintEl);
    }

    btn.addEventListener('click', () => {
      closePalette();
      item.run();
    });
    list.appendChild(btn);
  }
}

async function triggerWorkerSearch(rawQuery) {
  const trimmed = rawQuery.trim();
  const seq = ++searchSeq;
  if (trimmed.length < 2) {
    workerHits = [];
    lastElapsedMs = 0;
    renderList();
    return;
  }

  const { results, elapsedMs } = await searchGlobal(trimmed, 12);
  if (seq !== searchSeq || !isPaletteOpen()) return;
  workerHits = results;
  lastElapsedMs = elapsedMs;
  renderList();
}

function bindEvents() {
  if (bound) return;
  bound = true;
  const { backdrop, input } = getEls();
  if (!backdrop || !input) return;

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closePalette();
  });

  input.addEventListener('input', () => {
    selectedIdx = 0;
    renderList();
    void triggerWorkerSearch(input.value);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentResults.length) {
        selectedIdx = (selectedIdx + 1) % currentResults.length;
        renderList();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentResults.length) {
        selectedIdx = (selectedIdx - 1 + currentResults.length) % currentResults.length;
        renderList();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = currentResults[selectedIdx];
      if (chosen) {
        closePalette();
        chosen.run();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
    }
  });
}

export function openPalette() {
  bindEvents();
  const { backdrop, input } = getEls();
  if (!backdrop || !input) return;
  selectedIdx = 0;
  workerHits = [];
  lastElapsedMs = 0;
  input.value = '';
  backdrop.classList.add('is-open');
  renderList();
  input.focus();
}

export function closePalette() {
  const { backdrop } = getEls();
  if (!backdrop) return;
  backdrop.classList.remove('is-open');
}

export function togglePalette() {
  if (isPaletteOpen()) closePalette();
  else openPalette();
}
