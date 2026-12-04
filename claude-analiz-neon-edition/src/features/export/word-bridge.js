import { store } from '../../core/store.js';
import { showToast } from '../../ui/toast.js';

export async function openNeonWordExport({ selectedOnly = false, tab = 'note' } = {}) {
  try {
    const { openWordExportModal } = await import('../../../../word-export/ui-modal.js');
    const noteId = store.ui.activeNoteId;
    const rawNote = noteId ? store.notes.get(noteId) : null;
    const activeNote = rawNote
      ? {
          ...rawNote,
          blocks: store.getOrderedBlocks(rawNote.id)
        }
      : null;

    openWordExportModal({
      edition: 'neon',
      tab: activeNote || tab === 'audit' ? tab : 'paste',
      note: activeNote,
      selectedBlockIds: new Set(store.ui.selectedBlockIds || []),
      selectedOnly: Boolean(selectedOnly && store.ui.selectedBlockIds?.size),
      notify: (msg) => showToast(msg, { duration: 3800 })
    });
  } catch (err) {
    showToast(`Word / OMML modülü yüklenemedi: ${err?.message || err}`, { duration: 4500 });
  }
}
