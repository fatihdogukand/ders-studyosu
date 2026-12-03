/**
 * Birleşik Pointer Events (fare + dokunmatik + kalem) sürükle-bırak motoru.
 * HTML5 draggable ve dragleave yanıp sönme sorunlarını ortadan kaldırır.
 */
export function enablePointerDrag(containerEl, options) {
  const {
    itemSelector,
    handleSelector = null,
    ignoreSelector = 'button, input, textarea, select, [contenteditable="true"], [data-no-drag]',
    allowInside = false,
    getDragLabel = (el) => el.textContent?.trim().slice(0, 32) || 'Taşınıyor',
    canDrop = () => true,
    onDrop
  } = options;

  if (!containerEl) return () => {};

  let state = null;

  function clearTargetClasses() {
    containerEl
      .querySelectorAll('.drag-over-before, .drag-over-after, .drag-over-inside')
      .forEach((node) => node.classList.remove('drag-over-before', 'drag-over-after', 'drag-over-inside'));
  }

  function cleanup() {
    if (!state) return;
    clearTargetClasses();
    state.sourceEl.classList.remove('is-dragging');
    if (state.ghostEl && state.ghostEl.parentNode) {
      state.ghostEl.parentNode.removeChild(state.ghostEl);
    }
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    state = null;
  }

  function computePosition(targetEl, clientY) {
    const rect = targetEl.getBoundingClientRect();
    const ratio = (clientY - rect.top) / Math.max(1, rect.height);
    if (allowInside && targetEl.dataset.dropInside === 'true') {
      if (ratio < 0.28) return 'before';
      if (ratio > 0.72) return 'after';
      return 'inside';
    }
    return ratio < 0.5 ? 'before' : 'after';
  }

  function onPointerMove(e) {
    if (!state || e.pointerId !== state.pointerId) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;

    if (!state.active) {
      if (Math.hypot(dx, dy) < 6) return;
      state.active = true;
      state.sourceEl.classList.add('is-dragging');

      const ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      ghost.textContent = getDragLabel(state.sourceEl);
      document.body.appendChild(ghost);
      state.ghostEl = ghost;
    }

    e.preventDefault();
    if (state.ghostEl) {
      state.ghostEl.style.left = `${e.clientX + 12}px`;
      state.ghostEl.style.top = `${e.clientY + 12}px`;
    }

    clearTargetClasses();
    state.targetEl = null;
    state.position = null;

    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const candidate = hit?.closest?.(itemSelector);
    if (!candidate || !containerEl.contains(candidate) || candidate === state.sourceEl) {
      return;
    }

    const pos = computePosition(candidate, e.clientY);
    if (!canDrop(state.sourceEl, candidate, pos)) return;

    state.targetEl = candidate;
    state.position = pos;
    candidate.classList.add(`drag-over-${pos}`);
  }

  function onPointerUp(e) {
    if (!state || e.pointerId !== state.pointerId) return;
    const { active, sourceEl, targetEl, position } = state;
    cleanup();
    if (active && targetEl && position && typeof onDrop === 'function') {
      // Prevent immediate click trigger right after a drag drop
      const swallowClick = (clickEvent) => {
        clickEvent.stopPropagation();
        clickEvent.preventDefault();
      };
      containerEl.addEventListener('click', swallowClick, { capture: true, once: true });
      setTimeout(() => containerEl.removeEventListener('click', swallowClick, { capture: true }), 80);

      onDrop(sourceEl, targetEl, position);
    }
  }

  function onPointerCancel(e) {
    if (!state || e.pointerId !== state.pointerId) return;
    cleanup();
  }

  function onPointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const item = e.target instanceof Element ? e.target.closest(itemSelector) : null;
    if (!item || !containerEl.contains(item)) return;

    if (handleSelector) {
      if (!e.target.closest(handleSelector)) return;
    } else if (e.target.closest(ignoreSelector)) {
      return;
    }

    cleanup();
    state = {
      pointerId: e.pointerId,
      sourceEl: item,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
      ghostEl: null,
      targetEl: null,
      position: null
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  }

  containerEl.addEventListener('pointerdown', onPointerDown);
  return () => {
    cleanup();
    containerEl.removeEventListener('pointerdown', onPointerDown);
  };
}
