import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { generateInitialKeys, keyBetween, uid } from '../../core/ids.js';
import { openCustomPopover } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { selectNote } from '../library/library.js';
import { escapeHtml } from '../transfer/sanitize.js';

const TIMER_KEY = 'ne_study_timer_v1';

let timerState = {
  mode: 'stopwatch', // 'stopwatch' | 'pomodoro'
  running: false,
  elapsedSec: 0,
  pomodoroSec: 25 * 60
};
let timerIntervalId = null;

function formatClock(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

function saveTimerState() {
  try {
    sessionStorage.setItem(TIMER_KEY, JSON.stringify({ ...timerState, running: false }));
  } catch {}
}

function updateTimerDom() {
  const pillText = document.getElementById('timerPillText');
  const pillBtn = document.getElementById('timerPillBtn');
  const sec = timerState.mode === 'pomodoro' ? timerState.pomodoroSec : timerState.elapsedSec;
  const icon = timerState.mode === 'pomodoro' ? '🍅' : '⏱';
  if (pillText) pillText.textContent = `${icon} ${formatClock(sec)}`;
  if (pillBtn) pillBtn.classList.toggle('is-active', timerState.running);
}

function startTimerInterval() {
  if (timerIntervalId) return;
  timerIntervalId = setInterval(() => {
    if (!timerState.running) return;
    if (timerState.mode === 'pomodoro') {
      if (timerState.pomodoroSec > 0) {
        timerState.pomodoroSec -= 1;
      } else {
        timerState.running = false;
        clearInterval(timerIntervalId);
        timerIntervalId = null;
        showToast('🍅 Pomodoro (25 dk) tamamlandı! Kısa bir mola zamanı.', { duration: 5000 });
      }
    } else {
      timerState.elapsedSec += 1;
    }
    saveTimerState();
    updateTimerDom();
  }, 1000);
}

export function initStudyTimer() {
  try {
    const raw = sessionStorage.getItem(TIMER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        timerState.mode = parsed.mode === 'pomodoro' ? 'pomodoro' : 'stopwatch';
        timerState.elapsedSec = Math.max(0, Number(parsed.elapsedSec || 0));
        timerState.pomodoroSec = Math.max(0, Number(parsed.pomodoroSec ?? 25 * 60));
      }
    }
  } catch {}
  updateTimerDom();
}

export function toggleStudyTimer() {
  timerState.running = !timerState.running;
  if (timerState.running) {
    if (timerState.mode === 'pomodoro' && timerState.pomodoroSec <= 0) {
      timerState.pomodoroSec = 25 * 60;
    }
    startTimerInterval();
  } else if (timerIntervalId) {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
  }
  saveTimerState();
  updateTimerDom();
  return timerState.running;
}

export function openTimerPopover(anchorEl) {
  openCustomPopover(anchorEl, {
    title: '⏱ Çalışma Sayacı',
    width: 268,
    render: (contentEl) => {
      const wrap = document.createElement('div');
      wrap.className = 'appearance-wrap';

      const readout = document.createElement('div');
      readout.className = 'perf-val';
      readout.style.textAlign = 'center';

      const btnRow = document.createElement('div');
      btnRow.className = 'ctx-actions';
      btnRow.style.justifyContent = 'center';

      const btnStart = document.createElement('button');
      btnStart.type = 'button';
      btnStart.className = 'tb-btn is-active';

      const btnModeSw = document.createElement('button');
      btnModeSw.type = 'button';
      btnModeSw.className = 'tb-btn';
      btnModeSw.textContent = '⏱ Kronometre';

      const btnModePom = document.createElement('button');
      btnModePom.type = 'button';
      btnModePom.className = 'tb-btn';
      btnModePom.textContent = '🍅 Pomodoro';

      const btnReset = document.createElement('button');
      btnReset.type = 'button';
      btnReset.className = 'tb-btn';
      btnReset.textContent = '↺ Sıfırla';

      const syncUi = () => {
        const sec = timerState.mode === 'pomodoro' ? timerState.pomodoroSec : timerState.elapsedSec;
        const prefix = timerState.mode === 'pomodoro' ? '🍅' : '⏱';
        readout.textContent = `${prefix} ${formatClock(sec)}`;
        btnStart.textContent = timerState.running ? '⏸ Duraklat' : '▶ Başlat';
        btnModeSw.classList.toggle('is-active', timerState.mode === 'stopwatch');
        btnModePom.classList.toggle('is-active', timerState.mode === 'pomodoro');
      };
      syncUi();

      btnStart.addEventListener('click', () => {
        toggleStudyTimer();
        syncUi();
      });
      btnModeSw.addEventListener('click', () => {
        timerState.mode = 'stopwatch';
        timerState.running = false;
        saveTimerState();
        updateTimerDom();
        syncUi();
      });
      btnModePom.addEventListener('click', () => {
        timerState.mode = 'pomodoro';
        timerState.running = false;
        if (timerState.pomodoroSec <= 0) timerState.pomodoroSec = 25 * 60;
        saveTimerState();
        updateTimerDom();
        syncUi();
      });
      btnReset.addEventListener('click', () => {
        timerState.running = false;
        if (timerState.mode === 'pomodoro') timerState.pomodoroSec = 25 * 60;
        else timerState.elapsedSec = 0;
        saveTimerState();
        updateTimerDom();
        syncUi();
      });

      const modeRow = document.createElement('div');
      modeRow.className = 'appearance-ctrl';
      modeRow.style.justifyContent = 'center';
      modeRow.append(btnModeSw, btnModePom);

      btnRow.append(btnStart, btnReset);
      wrap.append(readout, modeRow, btnRow);
      contentEl.replaceChildren(wrap);
    }
  });
}

const HL_GROUP_NAMES = {
  yellow: '🟨 Sarı Vurgular',
  green: '🟩 Yeşil Vurgular',
  pink: '🩷 Pembe Vurgular'
};

export function extractActiveNoteHighlights() {
  const note = store.notes.get(store.ui.activeNoteId);
  if (!note || note.deletedAt) return null;

  const blocks = store.getOrderedBlocks(note.id);
  const groups = {
    yellow: [],
    green: [],
    pink: [],
    pins: []
  };

  blocks.forEach((blk, idx) => {
    const html = blk.html || '';
    if (
      !html.includes('ne-hl') &&
      !html.includes('data-hl') &&
      !html.includes('hl-yellow') &&
      !html.includes('hl-green') &&
      !html.includes('hl-pink') &&
      !html.includes('inline-pin-callout')
    ) {
      return;
    }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('mark.ne-hl, mark[data-hl], mark.hl-yellow, mark.hl-green, mark.hl-pink').forEach((m) => {
      const txt = (m.textContent || '').trim();
      if (!txt) return;
      const color =
        m.getAttribute('data-hl') ||
        (m.classList.contains('hl-green') ? 'green' : m.classList.contains('hl-pink') ? 'pink' : 'yellow');
      const bucket = groups[color] || groups.yellow;
      bucket.push({ cardIndex: idx + 1, blockId: blk.id, text: txt });
    });

    doc.querySelectorAll('.inline-pin-callout, [data-inline-pin]').forEach((p) => {
      const txt = (p.textContent || '').trim();
      if (!txt) return;
      const pinType = p.getAttribute('data-inline-pin') || 'red';
      const icon = pinType === 'red' ? '🔴' : pinType === 'amber' ? '🟡' : '🟣';
      groups.pins.push({ cardIndex: idx + 1, blockId: blk.id, text: `${icon} ${txt}` });
    });
  });

  const totalCount = groups.yellow.length + groups.green.length + groups.pink.length + groups.pins.length;
  return { note, groups, totalCount };
}

export async function copyAllHighlightsFromActiveNote() {
  const res = extractActiveNoteHighlights();
  if (!res || res.totalCount === 0) {
    showToast('Bu notta kopyalanacak fosforlu vurgu veya satır içi pin bulunamadı.', { duration: 2800 });
    return false;
  }

  const lines = [`# ${res.note.title} — Vurgu Özeti (${res.totalCount})`, ''];
  for (const key of ['yellow', 'green', 'pink']) {
    const list = res.groups[key];
    if (!list.length) continue;
    lines.push(`## ${HL_GROUP_NAMES[key]}`);
    for (const it of list) {
      lines.push(`- [Kart #${it.cardIndex}] ${it.text}`);
    }
    lines.push('');
  }
  if (res.groups.pins.length) {
    lines.push('## 📌 Satır İçi Pinler');
    for (const it of res.groups.pins) {
      lines.push(`- [Kart #${it.cardIndex}] ${it.text}`);
    }
  }

  const out = lines.join('\n').trim();
  try {
    await navigator.clipboard.writeText(out);
    showToast(`${res.totalCount} vurgu panoya kopyalandı.`, { duration: 2800 });
    return true;
  } catch {
    showToast('Panoya kopyalama tarayıcı tarafından engellendi.', { duration: 2600 });
    return false;
  }
}

export function createSummaryNoteFromHighlights() {
  const res = extractActiveNoteHighlights();
  if (!res || res.totalCount === 0) {
    showToast('Özet not oluşturmak için notta en az bir fosforlu vurgu veya satır içi pin olmalıdır.', { duration: 3000 });
    return null;
  }

  const blocksSpec = [];
  for (const key of ['yellow', 'green', 'pink']) {
    const list = res.groups[key];
    if (!list.length) continue;
    const liHtml = list
      .map((it) => `<li><strong>[Kart #${it.cardIndex}]</strong> ${escapeHtml(it.text)}</li>`)
      .join('');
    blocksSpec.push({
      html: `<h3>${escapeHtml(HL_GROUP_NAMES[key])}</h3><ul>${liHtml}</ul>`,
      pins: key === 'yellow' ? ['amber'] : []
    });
  }
  if (res.groups.pins.length) {
    const liHtml = res.groups.pins
      .map((it) => `<li><strong>[Kart #${it.cardIndex}]</strong> ${escapeHtml(it.text)}</li>`)
      .join('');
    blocksSpec.push({
      html: `<h3>📌 Satır İçi Pin Notları</h3><ul>${liHtml}</ul>`,
      pins: ['purple']
    });
  }

  const folderId = res.note.isQuickNote ? null : res.note.folderId;
  const siblings = res.note.isQuickNote ? store.getQuickNotes() : store.getNotesByFolder(folderId);
  const noteOrder = keyBetween(siblings[siblings.length - 1]?.order || '', '');
  const noteId = uid('note');
  const keys = generateInitialKeys(blocksSpec.length);
  const summaryTitle = `✨ Vurgu Özeti — ${(res.note.title || 'Not').slice(0, 48)}`;

  const ops = [
    {
      type: 'note.create',
      note: {
        id: noteId,
        folderId,
        title: summaryTitle,
        order: noteOrder,
        pinned: false,
        tags: ['ozet', 'vurgu'],
        isQuickNote: Boolean(res.note.isQuickNote)
      }
    }
  ];

  blocksSpec.forEach((b, idx) => {
    ops.push({
      type: 'block.create',
      block: {
        id: uid('blk'),
        noteId,
        order: keys[idx],
        kind: 'card',
        html: b.html,
        pins: b.pins || [],
        premise: '',
        premises: [],
        sideNote: '',
        sideNotes: []
      }
    });
  });

  commands.batch(`Vurgu özeti oluşturuldu: ${summaryTitle}`, ops);
  selectNote(noteId);
  showToast(`"${summaryTitle}" (${res.totalCount} vurgu) oluşturuldu.`, {
    undoable: true,
    duration: 4000
  });
  return noteId;
}
