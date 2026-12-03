const registry = new Map();
let delegated = false;

export function registerAction(id, spec) {
  registry.set(id, { id, ...spec });
}

export function runAction(id, ctx = {}) {
  const entry = registry.get(id);
  if (!entry) return false;
  if (typeof entry.when === 'function' && !entry.when(ctx)) return false;
  entry.run(ctx);
  return true;
}

export function listActions() {
  return [...registry.values()].filter((item) => !item.hidden);
}

export function initActionDelegation() {
  if (delegated) return;
  delegated = true;

  document.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target.closest('[data-action]') : null;
    if (!target) return;

    const actionId = target.getAttribute('data-action');
    if (!actionId) return;

    if (target.closest('[data-stop-propagation]')) {
      e.stopPropagation();
    }

    runAction(actionId, { event: e, el: target, dataset: target.dataset });
  });

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    if (mod && key === 'k') {
      e.preventDefault();
      runAction('palette.toggle', { event: e });
      return;
    }

    if (mod && key === 'f') {
      e.preventDefault();
      runAction('search.openInNote', { event: e });
      return;
    }

    const active = document.activeElement;
    const inEditable = Boolean(
      active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
    );

    if (mod && !e.shiftKey && key === 'z' && !inEditable) {
      e.preventDefault();
      runAction('history.undo', { event: e });
      return;
    }

    if (mod && ((e.shiftKey && key === 'z') || key === 'y') && !inEditable) {
      e.preventDefault();
      runAction('history.redo', { event: e });
      return;
    }

    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const card = active?.closest?.('.study-card') || document.querySelector('.study-card.is-editing');
      if (card) {
        e.preventDefault();
        runAction(e.key === 'ArrowUp' ? 'block.moveUp' : 'block.moveDown', {
          event: e,
          el: card,
          dataset: { blockId: card.dataset.blockId }
        });
      }
      return;
    }

    if (e.key === 'Escape') {
      runAction('ui.escape', { event: e });
    }
  });
}
