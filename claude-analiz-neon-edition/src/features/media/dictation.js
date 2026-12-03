import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { keyBetween, uid } from '../../core/ids.js';
import {
  deleteAssetRecord,
  getAssetRecord,
  putAssetRecordWithHash
} from '../../data/assets.js';
import { getMeta, putMeta } from '../../data/repos.js';
import { showToast } from '../../ui/toast.js';
import { getBlockPremises, getBlockSideNotes } from '../editor/editor.js';
import { editSession } from '../editor/session.js';
import { serializeCleanCardHtml } from '../editor/html-clean.js';
import { selectNote } from '../library/library.js';
import { escapeHtml } from '../transfer/sanitize.js';

const OFFLINE_AUDIO_KEY = 'offline_audio_latest';
const OFFLINE_AUDIO_META_KEY = 'offline_audio_meta';

let barEl = null;
let recognition = null;
let mediaRecorder = null;
let mediaStream = null;
let audioChunks = [];
let listening = false;
let recording = false;
let transcriptFinal = '';
let wakeLockSentinel = null;
let wakeVisibilityHandler = null;
let audioPreviewUrl = '';
let targetSelectEl = null;
let targetCtx = {
  targetType: 'auto',
  blockId: null,
  itemId: null,
  label: '',
  onInsert: null
};

async function acquireWakeLock() {
  if (typeof navigator === 'undefined' || !navigator.wakeLock?.request) return;
  try {
    if (!wakeLockSentinel) {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener?.('release', () => {
        wakeLockSentinel = null;
      });
    }
  } catch {}
}

function releaseWakeLock() {
  if (wakeLockSentinel) {
    try {
      void wakeLockSentinel.release();
    } catch {}
    wakeLockSentinel = null;
  }
}

function bindWakeVisibilityGuard() {
  if (wakeVisibilityHandler) return;
  wakeVisibilityHandler = () => {
    if (document.visibilityState === 'visible' && (listening || recording)) {
      void acquireWakeLock();
    }
  };
  document.addEventListener('visibilitychange', wakeVisibilityHandler);
}

function unbindWakeVisibilityGuard() {
  if (wakeVisibilityHandler) {
    document.removeEventListener('visibilitychange', wakeVisibilityHandler);
    wakeVisibilityHandler = null;
  }
}

function resolveFallbackBlockId() {
  if (targetCtx.blockId && store.blocks.get(targetCtx.blockId)) {
    return targetCtx.blockId;
  }
  const activeEditId = editSession.getActiveBlockId();
  if (activeEditId && store.blocks.get(activeEditId)) return activeEditId;
  const noteId = store.ui.activeNoteId;
  if (!noteId) return null;
  const ordered = store.getOrderedBlocks(noteId);
  return ordered[ordered.length - 1]?.id || null;
}

function textToHtml(text) {
  return String(text || '')
    .trim()
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `<p>${escapeHtml(l)}</p>`)
    .join('');
}

function appendToBlockBoxList(kind, blockId, itemId, text) {
  const blk = store.blocks.get(blockId);
  if (!blk || blk.deletedAt) {
    showToast('Hedef kart bulunamadı.', { duration: 2400 });
    return false;
  }
  const htmlAdd = textToHtml(text);
  if (!htmlAdd) return false;

  const isPremise = kind === 'premise';
  const curList = isPremise ? getBlockPremises(blk) : getBlockSideNotes(blk);
  let nextList;

  if (itemId) {
    const idx = curList.findIndex((it) => it.id === itemId);
    if (idx >= 0) {
      nextList = [...curList];
      nextList[idx] = { ...nextList[idx], html: `${nextList[idx].html}${htmlAdd}` };
    } else {
      nextList = [...curList, { id: uid(isPremise ? 'prm' : 'sn'), html: htmlAdd }];
    }
  } else {
    nextList = [...curList, { id: uid(isPremise ? 'prm' : 'sn'), html: htmlAdd }];
  }

  const patch = isPremise
    ? { premises: nextList, premise: nextList.map((i) => i.html).join('<hr>') }
    : { sideNotes: nextList, sideNote: nextList.map((i) => i.html).join('<hr>'), sideNotesHidden: false };

  commands.dispatch({
    type: 'block.update',
    id: blockId,
    patch,
    label: isPremise ? 'Dikte öncüle eklendi' : 'Dikte yan nota eklendi'
  });
  showToast(isPremise ? 'Dikte öncüle eklendi.' : 'Dikte yan nota eklendi.', {
    undoable: true,
    duration: 2600
  });
  return true;
}

function insertTextBySelectedTarget(text, mode) {
  const clean = String(text || '').trim();
  if (!clean) return false;

  if (mode === 'callback' && typeof targetCtx.onInsert === 'function') {
    targetCtx.onInsert(clean);
    showToast('Dikte metni düzenleyiciye eklendi.', { duration: 2200 });
    return true;
  }

  if (mode === 'quick') {
    const quickSiblings = store.getQuickNotes();
    const noteId = uid('note');
    const noteOrder = keyBetween(quickSiblings[quickSiblings.length - 1]?.order || '', '');
    const blkId = uid('blk');
    const html = textToHtml(clean) || `<p>${escapeHtml(clean)}</p>`;
    commands.batch('Hızlı not havuzuna dikte eklendi', [
      {
        type: 'note.create',
        note: {
          id: noteId,
          folderId: null,
          title: `🎙️ Ses/Dikte Notu · ${new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`,
          order: noteOrder,
          pinned: false,
          tags: ['dikte', 'hizli'],
          isQuickNote: true
        }
      },
      {
        type: 'block.create',
        block: {
          id: blkId,
          noteId,
          order: keyBetween('', ''),
          kind: 'card',
          html,
          pins: [],
          premise: '',
          premises: [],
          sideNote: '',
          sideNotes: []
        }
      }
    ]);
    selectNote(noteId);
    showToast('Dikte Hızlı Not Havuzuna eklendi.', { undoable: true, duration: 2800 });
    return true;
  }

  if (mode === 'premise' || mode === 'sidenote') {
    const blkId = resolveFallbackBlockId();
    if (!blkId) {
      showToast('Öncül/yan not için aktif notta bir kart açın.', { duration: 2600 });
      return false;
    }
    return appendToBlockBoxList(mode, blkId, targetCtx.itemId, clean);
  }

  // mode === 'card' or 'auto'
  const specificBlockId = mode === 'card' ? resolveFallbackBlockId() : editSession.getActiveBlockId();
  if (specificBlockId) {
    const blk = store.blocks.get(specificBlockId);
    if (blk && !blk.deletedAt) {
      const cardEl = document.querySelector(`.study-card[data-block-id="${specificBlockId}"]`);
      const bodyEl = cardEl?.querySelector('.card-body');
      if (editSession.getActiveBlockId() === specificBlockId && bodyEl) {
        const p = document.createElement('p');
        p.textContent = clean;
        bodyEl.appendChild(p);
        const nextHtml = serializeCleanCardHtml(bodyEl);
        editSession.syncOriginalHtml(nextHtml);
        commands.dispatch({
          type: 'block.update',
          id: specificBlockId,
          patch: { html: nextHtml },
          label: 'Dikte metni eklendi'
        });
      } else {
        const htmlAdd = textToHtml(clean) || `<p>${escapeHtml(clean)}</p>`;
        commands.dispatch({
          type: 'block.update',
          id: specificBlockId,
          patch: { html: `${blk.html || ''}${htmlAdd}` },
          label: 'Dikte karta eklendi'
        });
      }
      showToast('Dikte karta eklendi.', { undoable: true, duration: 2400 });
      return true;
    }
  }

  const noteId = store.ui.activeNoteId;
  if (!noteId) {
    showToast('Dikteyi eklemek için önce bir not açın veya Hızlı Havuzu seçin.', { duration: 2600 });
    return false;
  }

  const ordered = store.getOrderedBlocks(noteId);
  const lastOrder = ordered[ordered.length - 1]?.order || '';
  const paragraphs = textToHtml(clean) || `<p>${escapeHtml(clean)}</p>`;

  commands.dispatch({
    type: 'block.create',
    block: {
      id: uid('blk'),
      noteId,
      order: keyBetween(lastOrder, ''),
      kind: 'card',
      html: paragraphs,
      pins: [],
      premise: '',
      premises: [],
      sideNote: '',
      sideNotes: []
    },
    label: 'Dikte kartı eklendi'
  });
  showToast('Dikte yeni kart olarak eklendi.', { undoable: true, duration: 2600 });
  return true;
}

function stopSpeech() {
  listening = false;
  if (recognition) {
    try { recognition.stop(); } catch {}
    recognition = null;
  }
  if (!recording) releaseWakeLock();
}

function stopRecorder() {
  recording = false;
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    try { mediaRecorder.stop(); } catch {}
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
  if (!listening) releaseWakeLock();
}

function pickSupportedAudioMime() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function revokeAudioPreviewUrl() {
  if (audioPreviewUrl) {
    try { URL.revokeObjectURL(audioPreviewUrl); } catch {}
    audioPreviewUrl = '';
  }
}

async function refreshAudioBox(audioWrap) {
  if (!audioWrap) return;
  revokeAudioPreviewUrl();
  audioWrap.replaceChildren();

  const rec = await getAssetRecord(OFFLINE_AUDIO_KEY);
  const meta = await getMeta(OFFLINE_AUDIO_META_KEY);
  if (!rec?.blob || rec.blob.size === 0) return;

  audioPreviewUrl = URL.createObjectURL(rec.blob);
  const box = document.createElement('div');
  box.className = 'dict-audio-box';

  const label = document.createElement('div');
  label.className = 'cloud-item-meta';
  const kb = Math.max(1, Math.round(rec.blob.size / 1024));
  const when = meta?.savedAt ? new Date(meta.savedAt).toLocaleTimeString('tr-TR') : 'Kayıtlı';
  label.textContent = `💾 Çevrimdışı Ses Kaydı (${kb} KB · ${when})`;

  const player = document.createElement('audio');
  player.controls = true;
  player.src = audioPreviewUrl;
  player.style.width = '100%';
  player.style.height = '32px';

  const row = document.createElement('div');
  row.className = 'dict-controls';

  const dlBtn = document.createElement('button');
  dlBtn.type = 'button';
  dlBtn.className = 'tb-btn';
  dlBtn.textContent = '⬇ İndir';
  dlBtn.addEventListener('click', () => {
    const ext = (rec.mime || '').includes('mp4') ? 'm4a' : 'webm';
    const a = document.createElement('a');
    a.href = audioPreviewUrl;
    a.download = `sohbet-okulu-ses-${Date.now()}.${ext}`;
    a.click();
  });

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'tb-btn is-danger';
  clearBtn.textContent = '🗑 Temizle';
  clearBtn.addEventListener('click', async () => {
    await deleteAssetRecord(OFFLINE_AUDIO_KEY);
    await putMeta(OFFLINE_AUDIO_META_KEY, null);
    revokeAudioPreviewUrl();
    audioWrap.replaceChildren();
    showToast('Kayıtlı çevrimdışı ses temizlendi.', { duration: 2200 });
  });

  row.append(dlBtn, clearBtn);
  box.append(label, player, row);
  audioWrap.appendChild(box);
}

function populateTargetSelect(sel) {
  if (!sel) return;
  sel.replaceChildren();

  const opts = [];
  if (targetCtx.targetType === 'callback' && typeof targetCtx.onInsert === 'function') {
    opts.push({ value: 'callback', label: `🎯 ${targetCtx.label || 'Açık Düzenleyici'}` });
  }
  if (targetCtx.targetType === 'card' && targetCtx.blockId) {
    opts.push({ value: 'card', label: '🎯 Hedef Karta Ekle' });
  }
  opts.push(
    { value: 'auto', label: '📝 Aktif Kart / Yeni Kart' },
    { value: 'premise', label: '📌 Öncül Olarak Ekle' },
    { value: 'sidenote', label: '💬 Yan Not Olarak Ekle' },
    { value: 'quick', label: '⚡ Hızlı Not Havuzuna Ekle' }
  );

  for (const o of opts) {
    const optEl = document.createElement('option');
    optEl.value = o.value;
    optEl.textContent = o.label;
    sel.appendChild(optEl);
  }
  sel.value = opts.some((o) => o.value === targetCtx.targetType) ? targetCtx.targetType : 'auto';
}

export function closeDictationBar() {
  stopSpeech();
  stopRecorder();
  unbindWakeVisibilityGuard();
  revokeAudioPreviewUrl();
  targetSelectEl = null;
  if (barEl) {
    barEl.remove();
    barEl = null;
  }
}

export function openDictationForTarget(opts = {}) {
  targetCtx = {
    targetType: opts.targetType || 'auto',
    blockId: opts.blockId || null,
    itemId: opts.itemId || null,
    label: opts.label || '',
    onInsert: typeof opts.onInsert === 'function' ? opts.onInsert : null
  };

  if (barEl) {
    populateTargetSelect(targetSelectEl);
    return;
  }
  openBarInternal();
}

function openBarInternal() {
  transcriptFinal = '';
  bindWakeVisibilityGuard();

  barEl = document.createElement('div');
  barEl.className = 'dictation-bar';
  barEl.id = 'dictationBar';
  barEl.setAttribute('role', 'region');
  barEl.setAttribute('aria-label', 'Kesintisiz Dikte ve Ses Kaydı');

  const head = document.createElement('div');
  head.className = 'dict-head';
  const title = document.createElement('strong');
  title.textContent = '🎙️ Kesintisiz Dikte & Çevrimdışı Ses';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closeDictationBar);
  head.append(title, closeBtn);

  const targetRow = document.createElement('div');
  targetRow.className = 'dict-controls';
  const tLbl = document.createElement('span');
  tLbl.className = 'cloud-item-meta';
  tLbl.textContent = 'Hedef:';
  targetSelectEl = document.createElement('select');
  targetSelectEl.className = 'tb-select';
  targetSelectEl.style.flex = '1';
  targetSelectEl.setAttribute('aria-label', 'Dikte hedefi');
  populateTargetSelect(targetSelectEl);
  targetRow.append(tLbl, targetSelectEl);

  const preview = document.createElement('textarea');
  preview.className = 'ctx-input ctx-textarea';
  preview.rows = 3;
  preview.placeholder = 'Konuştuğunuz metin buraya akacak veya manuel yazıp seçili hedefe ekleyebilirsiniz...';

  const status = document.createElement('div');
  status.className = 'ctx-msg';
  status.textContent = 'Hazır (tr-TR · WakeLock korumalı)';

  const controls = document.createElement('div');
  controls.className = 'dict-controls';

  const audioWrap = document.createElement('div');

  const SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const speechBtn = document.createElement('button');
  speechBtn.type = 'button';
  speechBtn.className = 'tb-btn is-active';
  speechBtn.textContent = SpeechCtor ? '🎙️ Dikteyi Başlat' : '🎙️ Dikte Yok';
  if (!SpeechCtor) speechBtn.disabled = true;

  speechBtn.addEventListener('click', () => {
    if (listening) {
      stopSpeech();
      speechBtn.textContent = '🎙️ Dikteyi Başlat';
      status.textContent = 'Dikte duraklatıldı.';
      return;
    }
    if (!SpeechCtor) return;
    transcriptFinal = preview.value ? `${preview.value.trim()} ` : '';
    const rec = new SpeechCtor();
    rec.lang = 'tr-TR';
    rec.continuous = true;
    rec.interimResults = true;
    recognition = rec;
    listening = true;
    void acquireWakeLock();
    speechBtn.textContent = '⏹ Durdur';
    status.textContent = 'Dinleniyor (tr-TR)...';

    rec.addEventListener('result', (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const piece = ev.results[i][0]?.transcript || '';
        if (ev.results[i].isFinal) transcriptFinal += `${piece.trim()} `;
        else interim += piece;
      }
      preview.value = `${transcriptFinal}${interim}`.trim();
    });

    rec.addEventListener('error', (ev) => {
      status.textContent = `Dikte uyarısı: ${ev.error || 'mikrofon erişimi'}`;
    });

    rec.addEventListener('end', () => {
      if (listening) {
        try {
          rec.start();
        } catch {
          listening = false;
          speechBtn.textContent = '🎙️ Dikteyi Başlat';
          if (!recording) releaseWakeLock();
        }
      }
    });

    try {
      rec.start();
    } catch (err) {
      listening = false;
      speechBtn.textContent = '🎙️ Dikteyi Başlat';
      if (!recording) releaseWakeLock();
      status.textContent = `Başlatılamadı: ${err.message}`;
    }
  });

  const recBtn = document.createElement('button');
  recBtn.type = 'button';
  recBtn.className = 'tb-btn';
  recBtn.textContent = '⏺ Ses Kaydet';
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    recBtn.disabled = true;
  }

  recBtn.addEventListener('click', async () => {
    if (recording) {
      stopRecorder();
      recBtn.textContent = '⏺ Ses Kaydet';
      status.textContent = 'Ses kaydı IDB üzerine kaydediliyor...';
      return;
    }
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunks = [];
      const mimeType = pickSupportedAudioMime();
      const mr = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
      mediaRecorder = mr;
      recording = true;
      void acquireWakeLock();
      recBtn.textContent = '⏹ Kaydı Bitir';
      status.textContent = 'Çevrimdışı ses kaydı alınıyor (2 sn güvence)...';

      mr.addEventListener('dataavailable', (ev) => {
        if (ev.data?.size > 0) audioChunks.push(ev.data);
      });
      mr.addEventListener('stop', async () => {
        const outMime = mr.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(audioChunks, { type: outMime });
        if (blob.size > 0) {
          await putAssetRecordWithHash(OFFLINE_AUDIO_KEY, blob, { mime: outMime });
          await putMeta(OFFLINE_AUDIO_META_KEY, {
            savedAt: Date.now(),
            bytes: blob.size,
            mime: outMime
          });
          await refreshAudioBox(audioWrap);
          status.textContent = `Ses kaydı IDB'ye kaydedildi (${Math.max(1, Math.round(blob.size / 1024))} KB).`;
        }
      });
      mr.start(2000);
    } catch (err) {
      status.textContent = `Mikrofon açılamadı: ${err.message}`;
    }
  });

  const insertBtn = document.createElement('button');
  insertBtn.type = 'button';
  insertBtn.className = 'tb-btn';
  insertBtn.textContent = '➕ Hedefe Ekle';
  insertBtn.addEventListener('click', () => {
    const mode = targetSelectEl?.value || 'auto';
    if (insertTextBySelectedTarget(preview.value, mode)) {
      preview.value = '';
      transcriptFinal = '';
    }
  });

  controls.append(speechBtn, recBtn, insertBtn);
  barEl.append(head, targetRow, preview, status, controls, audioWrap);
  document.body.appendChild(barEl);

  void refreshAudioBox(audioWrap);
}

export function toggleDictation() {
  if (barEl) {
    closeDictationBar();
    return;
  }
  targetCtx = { targetType: 'auto', blockId: null, itemId: null, label: '', onInsert: null };
  openBarInternal();
}
