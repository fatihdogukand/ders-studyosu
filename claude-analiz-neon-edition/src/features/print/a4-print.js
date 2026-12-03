import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { openCustomPopover } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { hydratePlaceholderById } from '../editor/editor.js';
import { editSession } from '../editor/session.js';
import { renderMathNow } from '../editor/katex-lazy.js';

const A4_PAGE_CONTENT_PX = 960;

export function clearA4PageGuides() {
  document.querySelectorAll('#cardsStack .a4-page-guide').forEach((el) => el.remove());
}

export function refreshA4PageGuides() {
  clearA4PageGuides();
  if (!document.body.classList.contains('a4-mode')) return;

  const stack = document.getElementById('cardsStack');
  if (!stack) return;

  const cards = [...stack.querySelectorAll('.study-card:not(.is-filtered-out)')];
  if (!cards.length) return;

  let pageNum = 1;
  let accHeight = 0;

  for (let i = 0; i < cards.length; i += 1) {
    const card = cards[i];
    const h = (card.offsetHeight || 120) + 14;
    const forceBreakBefore = i > 0 && card.classList.contains('has-page-break');
    const overflow = i > 0 && accHeight > 100 && accHeight + h > A4_PAGE_CONTENT_PX;

    if (forceBreakBefore || overflow) {
      const guide = document.createElement('div');
      guide.className = 'a4-page-guide';
      const label = document.createElement('span');
      label.textContent = forceBreakBefore
        ? `Sayfa ${pageNum} Sonu (Manuel) · Sayfa ${pageNum + 1}`
        : `Sayfa ${pageNum} Sonu · Sayfa ${pageNum + 1}`;
      guide.appendChild(label);
      stack.insertBefore(guide, card);
      pageNum += 1;
      accHeight = h;
    } else {
      accHeight += h;
    }
  }
}

function hydrateAllCardsForPrint() {
  const noteId = store.ui.activeNoteId;
  if (!noteId) return;
  const blocks = store.getOrderedBlocks(noteId);
  for (const blk of blocks) {
    const el = hydratePlaceholderById(blk.id);
    if (el) renderMathNow(el, true);
  }
}

export function applyPrintFlowClasses() {
  const flow = store.getSetting('printFlow', 'smart-cards');
  const hideNotes = Boolean(store.getSetting('printHideNotes', false));
  document.body.classList.toggle('print-smart-book', flow === 'smart-book');
  document.body.classList.toggle('print-smart-cards', flow !== 'smart-book');
  document.body.classList.toggle('print-hide-notes', hideNotes);
}

export function openPrintPopover(anchorEl) {
  applyPrintFlowClasses();

  openCustomPopover(anchorEl, {
    title: '🖨 A4 Yazdır & PDF Düzeni',
    width: 300,
    render: (contentEl, close) => {
      const curFlow = store.getSetting('printFlow', 'smart-cards');
      const curHide = Boolean(store.getSetting('printHideNotes', false));

      const seg = document.createElement('div');
      seg.className = 'segmented';
      seg.style.width = '100%';

      const cardsBtn = document.createElement('button');
      cardsBtn.type = 'button';
      cardsBtn.className = `seg-btn${curFlow !== 'smart-book' ? ' is-active' : ''}`;
      cardsBtn.style.flex = '1';
      cardsBtn.textContent = '🃏 Akıllı Kartlar';

      const bookBtn = document.createElement('button');
      bookBtn.type = 'button';
      bookBtn.className = `seg-btn${curFlow === 'smart-book' ? ' is-active' : ''}`;
      bookBtn.style.flex = '1';
      bookBtn.textContent = '📖 Akıllı Kitap';

      cardsBtn.addEventListener('click', () => {
        void commands.setSetting('printFlow', 'smart-cards').then(applyPrintFlowClasses);
        cardsBtn.classList.add('is-active');
        bookBtn.classList.remove('is-active');
      });
      bookBtn.addEventListener('click', () => {
        void commands.setSetting('printFlow', 'smart-book').then(applyPrintFlowClasses);
        bookBtn.classList.add('is-active');
        cardsBtn.classList.remove('is-active');
      });
      seg.append(cardsBtn, bookBtn);

      const hideLabel = document.createElement('label');
      hideLabel.style.cssText = 'display:flex; align-items:center; gap:8px; font-size:12.5px; margin-top:10px; cursor:pointer;';
      const hideCb = document.createElement('input');
      hideCb.type = 'checkbox';
      hideCb.checked = curHide;
      hideCb.addEventListener('change', () => {
        void commands.setSetting('printHideNotes', hideCb.checked).then(applyPrintFlowClasses);
      });
      const hideSpan = document.createElement('span');
      hideSpan.textContent = 'Öncül ve yan notları baskıda gizle';
      hideLabel.append(hideCb, hideSpan);

      const a4Toggle = document.createElement('button');
      a4Toggle.type = 'button';
      a4Toggle.className = 'tb-btn';
      a4Toggle.style.cssText = 'width:100%; justify-content:center; margin-top:10px;';
      a4Toggle.textContent = store.getSetting('mode') === 'a4'
        ? '✓ A4 Sayfa Kılavuzları Açık'
        : '📄 Canlı A4 Sayfa Kılavuzunu Aç';
      a4Toggle.addEventListener('click', () => {
        const nextMode = store.getSetting('mode') === 'a4' ? 'read' : 'a4';
        void commands.setSetting('mode', nextMode).then(() => {
          refreshA4PageGuides();
        });
        close();
      });

      const printBtn = document.createElement('button');
      printBtn.type = 'button';
      printBtn.className = 'tb-btn is-active';
      printBtn.style.cssText = 'width:100%; justify-content:center; margin-top:8px;';
      printBtn.textContent = '🖨 Yazdır / PDF Olarak Kaydet';
      printBtn.addEventListener('click', () => {
        editSession.commit();
        applyPrintFlowClasses();
        hydrateAllCardsForPrint();
        close();
        showToast('Tüm kartlar ve formüller baskı için hazırlanıyor...', { duration: 1500 });
        setTimeout(() => window.print(), 160);
      });

      contentEl.append(seg, hideLabel, a4Toggle, printBtn);
    }
  });
}
