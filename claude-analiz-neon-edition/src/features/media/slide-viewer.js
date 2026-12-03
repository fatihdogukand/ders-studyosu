import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { hydrateAssetsInElement } from '../../data/assets.js';
import { isPopoverOpen } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { getBlockSideNotes } from '../editor/editor.js';
import { stripHtmlToText } from '../editor/html-clean.js';
import { renderMathNow } from '../editor/katex-lazy.js';
import { escapeHtml } from '../transfer/sanitize.js';

let slideOverlayEl = null;
let slideKeyHandler = null;

function htmlToPlainLines(html = '') {
  const div = document.createElement('div');
  div.innerHTML = String(html).replace(/<br\s*\/?>/gi, '\n');
  return (div.textContent || '').trim();
}

export function closeSlideViewer() {
  if (slideKeyHandler) {
    document.removeEventListener('keydown', slideKeyHandler);
    slideKeyHandler = null;
  }
  if (slideOverlayEl) {
    slideOverlayEl.remove();
    slideOverlayEl = null;
  }
}

export function openSlideViewer(startIdx = 0) {
  const note = store.notes.get(store.ui.activeNoteId);
  if (!note || note.deletedAt) {
    showToast('Slayt görünümü için önce bir not açın.', { duration: 2400 });
    return;
  }
  const blocks = store.getOrderedBlocks(note.id);
  if (!blocks.length) {
    showToast('Bu notta görüntülenecek kart yok.', { duration: 2400 });
    return;
  }

  closeSlideViewer();

  let curIdx = Math.max(0, Math.min(blocks.length - 1, Number(startIdx || 0)));

  const overlay = document.createElement('div');
  overlay.className = 'media-overlay slide-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Slayt Okuyucu');

  const dialog = document.createElement('div');
  dialog.className = 'slide-dialog';

  const head = document.createElement('div');
  head.className = 'cloud-head';

  const titleEl = document.createElement('strong');
  const countSpan = document.createElement('span');
  countSpan.className = 'tree-count';

  const navCtrl = document.createElement('div');
  navCtrl.className = 'cloud-actions';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'tb-btn';
  prevBtn.textContent = '← Önceki';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'tb-btn';
  nextBtn.textContent = 'Sonraki →';

  const copyAiBtn = document.createElement('button');
  copyAiBtn.type = 'button';
  copyAiBtn.className = 'tb-btn';
  copyAiBtn.textContent = '📋 AI İçin Kopyala';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closeSlideViewer);

  navCtrl.append(countSpan, prevBtn, nextBtn, copyAiBtn, closeBtn);
  head.append(titleEl, navCtrl);

  const stage = document.createElement('div');
  stage.className = 'slide-stage';

  const notesPane = document.createElement('div');
  notesPane.className = 'slide-notes-pane';

  const noteLbl = document.createElement('div');
  noteLbl.className = 'cloud-item-meta';
  noteLbl.textContent = '📝 Bu Slayt / Kart İçin Yan Not (otomatik karta bağlanır):';

  const noteRow = document.createElement('div');
  noteRow.className = 'dict-controls';

  const noteInput = document.createElement('textarea');
  noteInput.className = 'ctx-input ctx-textarea';
  noteInput.rows = 2;
  noteInput.style.flex = '1';
  noteInput.placeholder = 'Slayt notunuzu buraya yazın...';

  const saveNoteBtn = document.createElement('button');
  saveNoteBtn.type = 'button';
  saveNoteBtn.className = 'tb-btn is-active';
  saveNoteBtn.textContent = '💾 Notu Kaydet';

  noteRow.append(noteInput, saveNoteBtn);
  notesPane.append(noteLbl, noteRow);

  const renderSlide = () => {
    const blk = blocks[curIdx];
    const slideNoteId = `slide_sn_${blk.id}`;
    titleEl.textContent = `📽 ${note.title || 'Slayt'} · Kart #${curIdx + 1}`;
    countSpan.textContent = `${curIdx + 1} / ${blocks.length}`;
    prevBtn.disabled = curIdx <= 0;
    nextBtn.disabled = curIdx >= blocks.length - 1;

    stage.replaceChildren();
    const cardBody = document.createElement('div');
    cardBody.className = 'card-body slide-card-body';
    cardBody.innerHTML = blk.html || '<p></p>';
    stage.appendChild(cardBody);

    void hydrateAssetsInElement(stage);
    delete stage.dataset.mathHash;
    renderMathNow(stage, true);

    const sideNotes = getBlockSideNotes(blk);
    const slideNote = sideNotes.find((s) => s.id === slideNoteId) || sideNotes[0];
    noteInput.value = slideNote ? htmlToPlainLines(slideNote.html) : '';
  };

  saveNoteBtn.addEventListener('click', () => {
    const blk = blocks[curIdx];
    const latest = store.blocks.get(blk.id) || blk;
    const text = noteInput.value.trim();
    const slideNoteId = `slide_sn_${blk.id}`;
    const existing = getBlockSideNotes(latest);
    const idx = existing.findIndex((s) => s.id === slideNoteId);

    let nextList;
    if (!text) {
      nextList = existing.filter((s) => s.id !== slideNoteId);
    } else {
      const html = escapeHtml(text).replace(/\n/g, '<br>');
      if (idx >= 0) {
        nextList = [...existing];
        nextList[idx] = { id: slideNoteId, html };
      } else {
        nextList = [...existing, { id: slideNoteId, html }];
      }
    }

    commands.dispatch({
      type: 'block.update',
      id: blk.id,
      patch: {
        sideNotes: nextList,
        sideNote: nextList.map((s) => s.html).join('<hr>'),
        sideNotesHidden: false
      },
      label: 'Slayt notu kaydedildi'
    });
    blocks[curIdx] = store.blocks.get(blk.id) || blk;
    showToast(`Kart #${curIdx + 1} slayt notu kaydedildi.`, { undoable: true, duration: 2400 });
  });

  copyAiBtn.addEventListener('click', async () => {
    const lines = [`# ${note.title || 'Not'} — Slayt & Not Özeti`, ''];
    blocks.forEach((b, i) => {
      const latest = store.blocks.get(b.id) || b;
      lines.push(`## Slayt ${i + 1}`);
      lines.push(stripHtmlToText(latest.html));
      const sn = getBlockSideNotes(latest);
      if (sn.length) {
        lines.push(`Notlarım: ${sn.map((s) => stripHtmlToText(s.html)).join(' | ')}`);
      }
      lines.push('');
    });
    try {
      await navigator.clipboard.writeText(lines.join('\n').trim());
      showToast('Tüm slayt içerikleri ve notlar panoya kopyalandı.', { duration: 2800 });
    } catch {
      showToast('Panoya kopyalanamadı.', { duration: 2400 });
    }
  });

  prevBtn.addEventListener('click', () => {
    if (curIdx > 0) {
      curIdx -= 1;
      renderSlide();
    }
  });
  nextBtn.addEventListener('click', () => {
    if (curIdx < blocks.length - 1) {
      curIdx += 1;
      renderSlide();
    }
  });

  dialog.append(head, stage, notesPane);
  overlay.appendChild(dialog);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeSlideViewer();
  });

  slideKeyHandler = (e) => {
    if (document.activeElement === noteInput) {
      if (e.key === 'Escape' && !isPopoverOpen()) closeSlideViewer();
      return;
    }
    if (e.key === 'Escape' && !isPopoverOpen()) {
      closeSlideViewer();
    } else if (e.key === 'ArrowLeft' && curIdx > 0) {
      e.preventDefault();
      curIdx -= 1;
      renderSlide();
    } else if (e.key === 'ArrowRight' && curIdx < blocks.length - 1) {
      e.preventDefault();
      curIdx += 1;
      renderSlide();
    }
  };
  document.addEventListener('keydown', slideKeyHandler);

  document.body.appendChild(overlay);
  slideOverlayEl = overlay;
  renderSlide();
}
