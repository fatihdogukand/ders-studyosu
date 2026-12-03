import { store } from '../../core/store.js';
import { bus } from '../../core/bus.js';
import { debounce } from '../../core/schedule.js';
import { foldTurkish, stripHtmlToText, unwrapTemporarySearchMarks } from '../editor/html-clean.js';
import { hydratePlaceholderById } from '../editor/editor.js';

let matches = []; // <mark class="search-hit"> elements
let activeIdx = -1;
let bound = false;

function getEls() {
  return {
    bar: document.getElementById('inNoteSearchBar'),
    input: document.getElementById('inNoteSearchInput'),
    count: document.getElementById('inNoteSearchCount')
  };
}

export function isInNoteSearchOpen() {
  return Boolean(getEls().bar?.classList.contains('is-open'));
}

function foldWithSourceMap(str) {
  let folded = '';
  const origStarts = [];
  const origEnds = [];

  for (let i = 0; i < str.length; i += 1) {
    const startIdx = i;
    const ch = str[i];
    if (ch === '\u0307') continue;

    let mapped;
    switch (ch) {
      case 'İ':
      case 'I':
      case 'ı':
        mapped = 'i';
        break;
      case 'Ğ':
      case 'ğ':
        mapped = 'g';
        break;
      case 'Ü':
      case 'ü':
        mapped = 'u';
        break;
      case 'Ş':
      case 'ş':
        mapped = 's';
        break;
      case 'Ö':
      case 'ö':
        mapped = 'o';
        break;
      case 'Ç':
      case 'ç':
        mapped = 'c';
        break;
      default:
        mapped = ch.toLowerCase();
        break;
    }

    // Consume trailing combining dot above if capital I had decomposed İ
    let end = i + 1;
    if (end < str.length && str[end] === '\u0307') {
      end += 1;
      i += 1;
    }

    for (let j = 0; j < mapped.length; j += 1) {
      folded += mapped[j];
      origStarts.push(startIdx);
      origEnds.push(end);
    }
  }
  return { folded, origStarts, origEnds };
}

export function clearInNoteHighlights() {
  const stack = document.getElementById('cardsStack');
  if (stack) unwrapTemporarySearchMarks(stack);
  matches = [];
  activeIdx = -1;
}

function updateCounter() {
  const { count } = getEls();
  if (!count) return;
  if (!matches.length) {
    count.textContent = '0/0';
  } else {
    count.textContent = `${activeIdx + 1}/${matches.length}`;
  }
}

function focusMatch(idx, { scroll = true } = {}) {
  if (!matches.length) {
    activeIdx = -1;
    updateCounter();
    return;
  }
  matches.forEach((m) => m.classList.remove('is-current'));
  activeIdx = ((idx % matches.length) + matches.length) % matches.length;
  const cur = matches[activeIdx];
  cur.classList.add('is-current');
  if (scroll) {
    cur.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  updateCounter();
}

function highlightTextNode(node, qFold) {
  const val = node.nodeValue;
  if (!val || !val.trim()) return [];
  const { folded, origStarts, origEnds } = foldWithSourceMap(val);
  const hits = [];
  let from = 0;

  while (from <= folded.length - qFold.length) {
    const pos = folded.indexOf(qFold, from);
    if (pos < 0) break;
    const origStart = origStarts[pos];
    const origEnd = origEnds[pos + qFold.length - 1];
    if (origStart !== undefined && origEnd !== undefined && origEnd > origStart) {
      hits.push({ origStart, origEnd });
    }
    from = pos + qFold.length;
  }

  if (!hits.length) return [];

  const created = [];
  // Split from end to start so earlier offsets remain accurate
  for (let i = hits.length - 1; i >= 0; i -= 1) {
    const { origStart, origEnd } = hits[i];
    if (origEnd < node.nodeValue.length) {
      node.splitText(origEnd);
    }
    const target = origStart > 0 ? node.splitText(origStart) : node;
    const mark = document.createElement('mark');
    mark.className = 'search-hit';
    mark.setAttribute('data-search-hit', '1');
    target.parentNode.insertBefore(mark, target);
    mark.appendChild(target);
    created.unshift(mark);
  }
  return created;
}

export function runInNoteSearch(rawQuery) {
  clearInNoteHighlights();
  const qFold = foldTurkish((rawQuery || '').trim());
  const noteId = store.ui.activeNoteId;
  if (!qFold || !noteId) {
    updateCounter();
    return;
  }

  // Eagerly hydrate any placeholder blocks that match the query
  const blocks = store.getOrderedBlocks(noteId);
  for (const blk of blocks) {
    const hay = foldTurkish(
      `${stripHtmlToText(blk.html)} ${stripHtmlToText(blk.premise || '')} ${stripHtmlToText(blk.sideNote || '')}`
    );
    if (hay.includes(qFold)) {
      hydratePlaceholderById(blk.id);
    }
  }

  const stack = document.getElementById('cardsStack');
  if (!stack) {
    updateCounter();
    return;
  }

  const found = [];
  const roots = stack.querySelectorAll(
    '.study-card:not(.is-filtered-out):not(.is-editing) .card-body, .study-card:not(.is-filtered-out):not(.is-editing) .box-body'
  );

  for (const root of roots) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) {
      const parent = cur.parentElement;
      if (!parent) continue;
      if (parent.closest('.katex, .katex-display, .inline-pin-head, .inline-premise-head, script, style, mark.search-hit')) {
        continue;
      }
      textNodes.push(cur);
    }

    for (const tn of textNodes) {
      const marks = highlightTextNode(tn, qFold);
      found.push(...marks);
    }
  }

  matches = found;
  if (matches.length) {
    focusMatch(0, { scroll: true });
  } else {
    updateCounter();
  }
}

export function nextInNoteMatch() {
  if (!matches.length) return;
  focusMatch(activeIdx + 1, { scroll: true });
}

export function prevInNoteMatch() {
  if (!matches.length) return;
  focusMatch(activeIdx - 1, { scroll: true });
}

export function openInNoteSearch() {
  const { bar, input } = getEls();
  if (!bar || !input) return;
  bar.classList.add('is-open');
  input.focus();
  input.select();
  if (input.value.trim()) {
    runInNoteSearch(input.value);
  } else {
    updateCounter();
  }
}

export function closeInNoteSearch() {
  const { bar, input } = getEls();
  clearInNoteHighlights();
  updateCounter();
  if (bar) bar.classList.remove('is-open');
  if (input) input.blur();
}

export function toggleInNoteSearch() {
  if (isInNoteSearchOpen()) closeInNoteSearch();
  else openInNoteSearch();
}

export function initInNoteSearch() {
  if (bound) return;
  bound = true;

  const { input } = getEls();
  if (input) {
    const debouncedRun = debounce(() => runInNoteSearch(input.value), 85);
    input.addEventListener('input', debouncedRun);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) prevInNoteMatch();
        else nextInNoteMatch();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeInNoteSearch();
      }
    });
  }

  bus.on('note:selected', () => {
    clearInNoteHighlights();
    if (isInNoteSearchOpen()) {
      const { input: inp } = getEls();
      requestAnimationFrame(() => runInNoteSearch(inp?.value || ''));
    } else {
      updateCounter();
    }
  });

  bus.on('editor:committed', () => {
    if (isInNoteSearchOpen()) {
      const { input: inp } = getEls();
      if (inp?.value?.trim()) runInNoteSearch(inp.value);
    }
  });
}
