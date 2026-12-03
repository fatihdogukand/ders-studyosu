import { commands } from '../core/commands.js';

let toastTimer = null;
let boundUndo = false;

export function showToast(message, { undoable = false, duration = 4200 } = {}) {
  const toastEl = document.getElementById('neToast');
  const msgEl = document.getElementById('neToastMsg');
  const undoBtn = document.getElementById('neToastUndo');
  if (!toastEl || !msgEl || !undoBtn) return;

  if (!boundUndo) {
    boundUndo = true;
    undoBtn.addEventListener('click', () => {
      if (commands.undo()) {
        toastEl.classList.remove('is-open');
        showToast('İşlem geri alındı.', { duration: 2200 });
      }
    });
  }

  msgEl.textContent = message;
  undoBtn.hidden = !(undoable && commands.canUndo());
  toastEl.classList.add('is-open');

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('is-open');
  }, duration);
}
