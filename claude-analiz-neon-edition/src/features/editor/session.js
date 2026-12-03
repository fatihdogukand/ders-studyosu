import { store } from '../../core/store.js';
import { bus } from '../../core/bus.js';
import { commands } from '../../core/commands.js';
import { hydrateAssetsInElement } from '../../data/assets.js';
import { serializeCleanCardHtml, unwrapTemporarySearchMarks } from './html-clean.js';
import { renderMathNow } from './katex-lazy.js';

class EditSession {
  constructor() {
    this.activeBlockId = null;
    this.activeCardEl = null;
    this.originalHtml = '';
  }

  getActiveBlockId() {
    return this.activeBlockId;
  }

  getActiveCardEl() {
    return this.activeCardEl;
  }

  syncOriginalHtml(html) {
    if (this.activeBlockId) {
      this.originalHtml = html;
    }
  }

  enter(blockId, cardEl) {
    if (!blockId || !cardEl) return;
    if (this.activeBlockId === blockId) return;

    if (this.activeBlockId) {
      this.commit();
    }

    const block = store.blocks.get(blockId);
    if (!block || block.deletedAt) return;

    const bodyEl = cardEl.querySelector('.card-body');
    if (!bodyEl) return;

    unwrapTemporarySearchMarks(cardEl);

    this.activeBlockId = blockId;
    this.activeCardEl = cardEl;
    this.originalHtml = block.html || '<p></p>';
    store.ui.editingBlockId = blockId;

    bodyEl.innerHTML = this.originalHtml;
    void hydrateAssetsInElement(bodyEl);
    bodyEl.contentEditable = 'true';
    cardEl.classList.add('is-editing');
    bodyEl.focus();
  }

  commit() {
    if (!this.activeBlockId || !this.activeCardEl) return false;

    const blockId = this.activeBlockId;
    const cardEl = this.activeCardEl;
    const prevHtml = this.originalHtml;
    const bodyEl = cardEl.querySelector('.card-body');

    this.activeBlockId = null;
    this.activeCardEl = null;
    this.originalHtml = '';
    store.ui.editingBlockId = null;

    if (!bodyEl) return false;
    bodyEl.contentEditable = 'false';
    cardEl.classList.remove('is-editing');

    const nextHtml = serializeCleanCardHtml(bodyEl);
    if (nextHtml !== prevHtml) {
      commands.dispatch({
        type: 'block.update',
        id: blockId,
        patch: { html: nextHtml },
        label: 'Kart içeriği güncellendi'
      });
    }

    delete cardEl.dataset.mathHash;
    renderMathNow(cardEl, true);
    bus.emit('editor:committed', { blockId });
    return true;
  }

  cancel() {
    if (!this.activeBlockId || !this.activeCardEl) return false;

    const blockId = this.activeBlockId;
    const cardEl = this.activeCardEl;
    const prevHtml = this.originalHtml;
    const bodyEl = cardEl.querySelector('.card-body');

    this.activeBlockId = null;
    this.activeCardEl = null;
    this.originalHtml = '';
    store.ui.editingBlockId = null;

    if (bodyEl) {
      bodyEl.contentEditable = 'false';
      bodyEl.innerHTML = prevHtml;
      void hydrateAssetsInElement(bodyEl);
    }
    cardEl.classList.remove('is-editing');
    delete cardEl.dataset.mathHash;
    renderMathNow(cardEl, true);
    bus.emit('editor:committed', { blockId });
    return true;
  }

  discard() {
    if (!this.activeBlockId || !this.activeCardEl) return false;

    const cardEl = this.activeCardEl;
    const bodyEl = cardEl.querySelector('.card-body');

    this.activeBlockId = null;
    this.activeCardEl = null;
    this.originalHtml = '';
    store.ui.editingBlockId = null;

    if (bodyEl) {
      bodyEl.contentEditable = 'false';
    }
    cardEl.classList.remove('is-editing');
    return true;
  }
}

export const editSession = new EditSession();
