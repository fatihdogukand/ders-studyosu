import { NE_VERSION } from './version.js';
import { store } from './core/store.js';
import { bus } from './core/bus.js';
import { commands } from './core/commands.js';
import { initActionDelegation, registerAction } from './core/actions.js';
import { loadInitialData, putMeta } from './data/repos.js';
import { initShell, setMobileSheet, toggleRightbar } from './ui/shell.js';
import { showToast } from './ui/toast.js';
import { closePopover, isPopoverOpen, openConfirm, openNotice } from './ui/popover.js';
import {
  createFolder,
  createNote,
  initLibrary,
  openFolderMenu,
  openNoteMenu,
  renderLibrary,
  selectNote
} from './features/library/library.js';
import {
  addBlockPremise,
  addBlockSideNote,
  createBlockAtEnd,
  cycleBlockPin,
  deleteBlockPremise,
  deleteBlockSideNote,
  editBlockPremise,
  editBlockSideNote,
  initEditor,
  moveBlockByStep,
  openBlockMenu,
  renderActiveNote,
  runBenchmark200,
  scrollToBlock,
  setCheckpoint
} from './features/editor/editor.js';
import { editSession } from './features/editor/session.js';
import {
  clearAllStudyFilters,
  resetStudyTrack,
  toggleHighlightFilter,
  togglePinFilter
} from './features/study/study.js';
import {
  applySelectionFormat,
  applySelectionFx,
  applySelectionHighlight,
  clearSelectionHighlights,
  hideSelectionToolbar,
  initSelectionToolbar,
  insertInlinePremiseAtSelection,
  isSelectionToolbarOpen,
  openInlinePinMenu,
  removeInlinePinElement,
  removeInlinePremiseElement,
  splitAtSavedSelection,
  triggerInlineImageAtSelection
} from './features/selection/selection.js';
import {
  bulkDeleteSelected,
  bulkPinSelectedMenu,
  bulkTogglePassed,
  clearBlockSelection,
  copyBlocks,
  initTransfer,
  openSendToNotePopover,
  pasteBlocksAt,
  selectAllActiveBlocks,
  toggleBlockSelection
} from './features/transfer/transfer.js';
import { initSearchIndex } from './features/search/search-engine.js';
import { enqueueOutboxItems } from './data/sync/outbox.js';

let loadedCloudSync = null;

async function applyConvertedLegacyData(converted) {
  const { folders, notes, blocks, stats } = converted;

  for (const f of folders) {
    const existing = store.folders.get(f.id);
    if (!existing || (f.updatedAt || 0) >= (existing.updatedAt || 0)) {
      store.putFolder(f);
    }
  }
  for (const n of notes) {
    const existing = store.notes.get(n.id);
    if (!existing || (n.updatedAt || 0) >= (existing.updatedAt || 0)) {
      store.putNote(n);
    }
  }
  for (const b of blocks) {
    const existing = store.blocks.get(b.id);
    if (!existing || (b.updatedAt || 0) >= (existing.updatedAt || 0)) {
      store.putBlock(b);
    }
  }

  const { persistMigratedData } = await import('./data/migrate-legacy.js');
  await persistMigratedData({ folders, notes, blocks });

  const outboxItems = [
    ...folders.map((f) => ({ entityType: 'folder', entityId: f.id, updatedAt: f.updatedAt })),
    ...notes.filter((n) => !n.isSeed).map((n) => ({ entityType: 'note', entityId: n.id, updatedAt: n.updatedAt })),
    ...blocks.map((b) => ({ entityType: 'block', entityId: b.id, updatedAt: b.updatedAt }))
  ];
  if (outboxItems.length) {
    await enqueueOutboxItems(outboxItems);
    bus.emit('outbox:changed', { added: outboxItems.length });
  }

  const firstImported = notes.find((n) => !n.isSeed) || notes[0];
  if (firstImported) {
    store.ui.activeNoteId = firstImported.id;
    await putMeta('lastActiveNoteId', firstImported.id);
  }

  renderLibrary();
  renderActiveNote();
  bus.emit('note:changed', { noteIds: notes.map((n) => n.id) });
  showToast(
    `İçe aktarıldı: ${stats.folders} klasör, ${stats.notes} not, ${stats.blocks} kart, ${stats.assets} görsel`,
    { duration: 5000 }
  );
}

function registerCoreActions() {
  registerAction('ui.toggleSidebar', {
    label: 'Kenar Çubuğunu Aç / Daralt',
    group: 'Görünüm',
    run: () => {
      const cur = Boolean(store.getSetting('sidebarCollapsed', false));
      void commands.setSetting('sidebarCollapsed', !cur);
    }
  });

  registerAction('ui.toggleRightbar', {
    label: 'Sağ Denetçiyi Aç / Kapat',
    group: 'Görünüm',
    run: () => toggleRightbar()
  });

  registerAction('ui.closeSheets', {
    hidden: true,
    run: () => {
      setMobileSheet('none');
      document.body.classList.remove('right-open');
    }
  });

  registerAction('mobile.sheet', {
    hidden: true,
    run: ({ dataset }) => {
      const target = dataset?.sheet || 'none';
      if (target === 'none') {
        setMobileSheet('none');
        return;
      }
      const cls = target === 'sidebar' ? 'mobile-sheet-sidebar' : 'mobile-sheet-right';
      const isOpen = document.body.classList.contains(cls);
      setMobileSheet(isOpen ? 'none' : target);
    }
  });

  registerAction('ui.escape', {
    hidden: true,
    run: async () => {
      if (isPopoverOpen()) {
        closePopover();
        return;
      }
      if (document.querySelector('.slide-overlay') || document.querySelector('.spotlight-overlay')) {
        const [{ closeSlideViewer }, { closeSpotlightInspector }] = await Promise.all([
          import('./features/media/slide-viewer.js'),
          import('./features/study/reading-tools.js')
        ]);
        closeSlideViewer();
        closeSpotlightInspector();
        return;
      }
      if (document.querySelector('.bridge-overlay')) {
        const [
          { closeIncomingDialog },
          { closeBridgePanel },
          { closePerfDiagnostics },
          { closeRichBoxEditor }
        ] = await Promise.all([
          import('./features/importers/incoming-bridge.js'),
          import('./features/importers/bookmarklet-ui.js'),
          import('./features/diagnostics/perf-panel.js'),
          import('./features/editor/rich-box-modal.js')
        ]);
        closeIncomingDialog();
        closeBridgePanel();
        closePerfDiagnostics();
        closeRichBoxEditor();
        return;
      }
      if (document.querySelector('.cloud-overlay')) {
        const { closeCloudPanel } = await import('./features/cloud/cloud-ui.js');
        closeCloudPanel();
        return;
      }
      if (document.querySelector('.media-overlay')) {
        return;
      }
      if (document.querySelector('.study-card.is-rapid-split')) {
        const { exitRapidSplitMode } = await import('./features/editor/split.js');
        exitRapidSplitMode();
        return;
      }
      if (document.getElementById('cmdPalette')?.classList.contains('is-open')) {
        const { closePalette } = await import('./features/palette/palette.js');
        closePalette();
        return;
      }
      if (document.getElementById('inNoteSearchBar')?.classList.contains('is-open')) {
        const { closeInNoteSearch } = await import('./features/search/in-note-search.js');
        closeInNoteSearch();
        return;
      }
      if (isSelectionToolbarOpen()) {
        hideSelectionToolbar();
        return;
      }
      if (document.body.classList.contains('mobile-sheet-sidebar') || document.body.classList.contains('mobile-sheet-right')) {
        setMobileSheet('none');
        return;
      }
      if (store.ui.selectedBlockIds.size > 0) {
        clearBlockSelection();
        return;
      }
      if (editSession.getActiveBlockId()) {
        editSession.commit();
        return;
      }
      if (document.body.classList.contains('focus-mode')) {
        void commands.setSetting('mode', 'read');
      }
    }
  });

  registerAction('palette.open', {
    label: 'Komut Paletini Aç',
    shortcut: 'Ctrl+K',
    group: 'Gezinti',
    run: async () => {
      const { openPalette } = await import('./features/palette/palette.js');
      openPalette();
    }
  });

  registerAction('palette.toggle', {
    hidden: true,
    run: async () => {
      const { togglePalette } = await import('./features/palette/palette.js');
      togglePalette();
    }
  });

  registerAction('mode.set', {
    hidden: true,
    run: ({ dataset }) => {
      const mode = dataset?.mode || 'read';
      if (mode === 'edit') {
        void commands.setSetting('mobileReadLock', false);
      }
      void commands.setSetting('mode', mode);
    }
  });

  registerAction('mode.focus', {
    label: 'Odak Moduna Geç',
    group: 'Görünüm',
    run: () => void commands.setSetting('mode', store.getSetting('mode') === 'focus' ? 'read' : 'focus')
  });

  registerAction('mode.a4', {
    label: 'A4 Sayfa Görünümünü Aç / Kapat',
    group: 'Görünüm',
    run: () => void commands.setSetting('mode', store.getSetting('mode') === 'a4' ? 'read' : 'a4')
  });

  registerAction('theme.midnight', {
    label: 'Gece (Midnight) Temasını Aç / Kapat',
    group: 'Tema',
    run: () => {
      const cur = store.getSetting('theme', 'kenar');
      void commands.setSetting('theme', cur === 'midnight' ? 'kenar' : 'midnight');
    }
  });

  registerAction('history.undo', {
    label: 'Son İşlemi Geri Al',
    shortcut: 'Ctrl+Z',
    group: 'Düzen',
    run: () => {
      if (commands.undo()) showToast('İşlem geri alındı.', { duration: 2000 });
    }
  });

  registerAction('history.redo', {
    label: 'Geri Alınan İşlemi Yinele',
    shortcut: 'Ctrl+Y',
    group: 'Düzen',
    run: () => {
      if (commands.redo()) showToast('İşlem yinelendi.', { duration: 2000 });
    }
  });

  registerAction('folder.create', {
    label: 'Yeni Klasör Oluştur',
    group: 'Kütüphane',
    run: () => createFolder(null)
  });

  registerAction('folder.select', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.folderId) {
        store.ui.activeFolderId = dataset.folderId;
        renderLibrary();
      }
    }
  });

  registerAction('folder.toggleCollapse', {
    hidden: true,
    run: ({ dataset }) => {
      const id = dataset?.folderId;
      const folder = store.folders.get(id);
      if (!folder) return;
      commands.dispatch(
        {
          type: 'folder.update',
          id,
          patch: { collapsedLocal: !folder.collapsedLocal },
          label: 'Klasör görünümü değişti'
        },
        { recordHistory: false }
      );
    }
  });

  registerAction('folder.menu', {
    hidden: true,
    run: ({ el, dataset }) => {
      if (dataset?.folderId) openFolderMenu(el, dataset.folderId);
    }
  });

  registerAction('note.create', {
    label: 'Yeni Çalışma Notu Oluştur',
    group: 'Kütüphane',
    run: () => createNote({})
  });

  registerAction('note.createQuick', {
    label: 'Yeni Hızlı Not Oluştur',
    group: 'Kütüphane',
    run: () => createNote({ isQuickNote: true, title: 'Hızlı Not' })
  });

  registerAction('note.select', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.noteId) {
        selectNote(dataset.noteId);
        void putMeta('lastActiveNoteId', dataset.noteId);
      }
    }
  });

  registerAction('note.menu', {
    hidden: true,
    run: ({ el, dataset }) => {
      if (dataset?.noteId) openNoteMenu(el, dataset.noteId);
    }
  });

  registerAction('block.create', {
    label: 'Aktif Nota Yeni Kart Ekle',
    group: 'Editör',
    run: () => createBlockAtEnd()
  });

  registerAction('block.commitEdit', {
    hidden: true,
    run: () => editSession.commit()
  });

  registerAction('block.cancelEdit', {
    hidden: true,
    run: () => editSession.cancel()
  });

  registerAction('block.moveUp', {
    hidden: true,
    run: ({ dataset }) => moveBlockByStep(dataset?.blockId, -1)
  });

  registerAction('block.moveDown', {
    hidden: true,
    run: ({ dataset }) => moveBlockByStep(dataset?.blockId, 1)
  });

  registerAction('block.cyclePin', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.blockId) cycleBlockPin(dataset.blockId);
    }
  });

  registerAction('block.setCheckpoint', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.blockId) setCheckpoint(dataset.blockId);
    }
  });

  registerAction('block.split', {
    hidden: true,
    run: async ({ el, dataset }) => {
      if (!dataset?.blockId) return;
      const { splitBlockAtSelectionOrPrompt } = await import('./features/editor/split.js');
      splitBlockAtSelectionOrPrompt(dataset.blockId, el);
    }
  });

  registerAction('block.rapidSplit', {
    label: 'Seri Makas Modu (Kartı Tek Tıkla Böl)',
    group: 'Düzenleme',
    run: async ({ dataset }) => {
      const targetId = dataset?.blockId || editSession.getActiveBlockId() || document.querySelector('#cardsStack .study-card')?.dataset?.blockId;
      if (!targetId) return;
      const { toggleRapidSplitMode } = await import('./features/editor/split.js');
      toggleRapidSplitMode(targetId);
    }
  });

  registerAction('block.toggleSideNotesHidden', {
    hidden: true,
    run: ({ dataset }) => {
      const blk = store.blocks.get(dataset?.blockId);
      if (!blk) return;
      commands.dispatch({
        type: 'block.update',
        id: blk.id,
        patch: { sideNotesHidden: !blk.sideNotesHidden },
        label: 'Yan not görünürlüğü değişti'
      });
    }
  });

  registerAction('block.dictate', {
    hidden: true,
    run: async ({ dataset }) => {
      if (!dataset?.blockId) return;
      const { openDictationForTarget } = await import('./features/media/dictation.js');
      openDictationForTarget({ targetType: 'card', blockId: dataset.blockId });
    }
  });

  registerAction('block.dictateBox', {
    hidden: true,
    run: async ({ dataset }) => {
      if (!dataset?.blockId) return;
      const kind = dataset.kind === 'premise' ? 'premise' : 'sidenote';
      const { openDictationForTarget } = await import('./features/media/dictation.js');
      openDictationForTarget({
        targetType: kind,
        blockId: dataset.blockId,
        itemId: dataset.itemId || null
      });
    }
  });

  registerAction('block.addPremise', {
    hidden: true,
    run: ({ el, dataset }) => {
      if (dataset?.blockId) addBlockPremise(dataset.blockId, el);
    }
  });

  registerAction('block.editPremise', {
    hidden: true,
    run: ({ el, dataset }) => {
      if (dataset?.blockId && dataset?.itemId) editBlockPremise(dataset.blockId, dataset.itemId, el);
    }
  });

  registerAction('block.deletePremise', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.blockId && dataset?.itemId) deleteBlockPremise(dataset.blockId, dataset.itemId);
    }
  });

  registerAction('block.addSideNote', {
    hidden: true,
    run: ({ el, dataset }) => {
      if (dataset?.blockId) addBlockSideNote(dataset.blockId, el);
    }
  });

  registerAction('block.editSideNote', {
    hidden: true,
    run: ({ el, dataset }) => {
      if (dataset?.blockId && dataset?.itemId) editBlockSideNote(dataset.blockId, dataset.itemId, el);
    }
  });

  registerAction('block.deleteSideNote', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.blockId && dataset?.itemId) deleteBlockSideNote(dataset.blockId, dataset.itemId);
    }
  });

  registerAction('block.menu', {
    hidden: true,
    run: ({ el, dataset }) => {
      if (dataset?.blockId) openBlockMenu(el, dataset.blockId);
    }
  });

  registerAction('block.scrollTo', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.blockId) scrollToBlock(dataset.blockId, { pulse: true });
      if (window.innerWidth <= 720) setMobileSheet('none');
    }
  });

  registerAction('inspector.tab', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.tab) void commands.setSetting('inspectorTab', dataset.tab);
    }
  });

  registerAction('study.togglePinFilter', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.pin) togglePinFilter(dataset.pin);
    }
  });

  registerAction('study.toggleHighlightFilter', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.hl) toggleHighlightFilter(dataset.hl);
    }
  });

  registerAction('study.clearFilters', {
    label: 'Çalışma Süzgeçlerini Temizle',
    group: 'Çalışma',
    run: () => clearAllStudyFilters()
  });

  registerAction('study.clearPinFilter', {
    hidden: true,
    run: () => clearAllStudyFilters()
  });

  registerAction('study.resetTrack', {
    label: 'Çalışma Parkurunu Sıfırla',
    group: 'Çalışma',
    run: () => resetStudyTrack()
  });

  registerAction('selection.format', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.fmt) applySelectionFormat(dataset.fmt);
    }
  });

  registerAction('selection.highlight', {
    hidden: true,
    run: ({ dataset }) => {
      applySelectionHighlight(dataset?.color || 'yellow');
    }
  });

  registerAction('selection.clearHighlight', {
    hidden: true,
    run: () => clearSelectionHighlights()
  });

  registerAction('selection.fx', {
    hidden: true,
    run: () => applySelectionFx()
  });

  registerAction('selection.inlinePinMenu', {
    hidden: true,
    run: ({ el }) => openInlinePinMenu(el)
  });

  registerAction('selection.inlinePremise', {
    hidden: true,
    run: () => insertInlinePremiseAtSelection()
  });

  registerAction('selection.inlineImage', {
    hidden: true,
    run: () => triggerInlineImageAtSelection()
  });

  registerAction('selection.splitHere', {
    hidden: true,
    run: () => splitAtSavedSelection()
  });

  registerAction('selection.removeInlinePin', {
    hidden: true,
    run: ({ el }) => removeInlinePinElement(el)
  });

  registerAction('selection.removeInlinePremise', {
    hidden: true,
    run: ({ el }) => removeInlinePremiseElement(el)
  });

  registerAction('transfer.toggleSelect', {
    hidden: true,
    run: ({ event, dataset }) => {
      if (dataset?.blockId) toggleBlockSelection(dataset.blockId, Boolean(event?.shiftKey));
    }
  });

  registerAction('transfer.selectAll', {
    label: 'Tüm Kartları Seç',
    group: 'Kart İşlemleri',
    run: () => selectAllActiveBlocks()
  });

  registerAction('transfer.clearSelection', {
    hidden: true,
    run: () => clearBlockSelection()
  });

  registerAction('transfer.copySingle', {
    hidden: true,
    run: ({ dataset }) => {
      if (dataset?.blockId) copyBlocks([dataset.blockId]);
    }
  });

  registerAction('transfer.pasteEnd', {
    label: 'Panodaki Kartları Yapıştır',
    group: 'Kart İşlemleri',
    run: () => pasteBlocksAt(null)
  });

  registerAction('transfer.openSendPopover', {
    hidden: true,
    run: ({ el, dataset }) => {
      if (dataset?.blockId) openSendToNotePopover(el, [dataset.blockId]);
    }
  });

  registerAction('transfer.bulkCopy', {
    hidden: true,
    run: () => copyBlocks()
  });

  registerAction('transfer.bulkSend', {
    hidden: true,
    run: ({ el }) => openSendToNotePopover(el)
  });

  registerAction('transfer.bulkPin', {
    hidden: true,
    run: ({ el }) => bulkPinSelectedMenu(el)
  });

  registerAction('transfer.bulkPassed', {
    hidden: true,
    run: () => bulkTogglePassed()
  });

  registerAction('transfer.bulkDelete', {
    hidden: true,
    run: ({ el }) => bulkDeleteSelected(el)
  });

  registerAction('search.openInNote', {
    label: 'Not İçinde Canlı Ara',
    shortcut: 'Ctrl+F',
    group: 'Arama',
    run: async () => {
      const mod = await import('./features/search/in-note-search.js');
      mod.initInNoteSearch();
      mod.openInNoteSearch();
    }
  });

  registerAction('search.closeInNote', {
    hidden: true,
    run: async () => {
      const mod = await import('./features/search/in-note-search.js');
      mod.closeInNoteSearch();
    }
  });

  registerAction('search.toggleInNote', {
    hidden: true,
    run: async () => {
      const mod = await import('./features/search/in-note-search.js');
      mod.initInNoteSearch();
      mod.toggleInNoteSearch();
    }
  });

  registerAction('search.next', {
    hidden: true,
    run: async () => {
      const mod = await import('./features/search/in-note-search.js');
      mod.nextInNoteMatch();
    }
  });

  registerAction('search.prev', {
    hidden: true,
    run: async () => {
      const mod = await import('./features/search/in-note-search.js');
      mod.prevInNoteMatch();
    }
  });

  registerAction('editor.toggleReadLock', {
    label: 'Mobil Okuma Kilidini Aç / Kapat',
    group: 'Editör',
    run: () => {
      const cur = Boolean(store.getSetting('mobileReadLock', false));
      void commands.setSetting('mobileReadLock', !cur);
    }
  });

  registerAction('migrate.legacy', {
    label: 'Orijinal Sohbet Okulu Verisini İçe Aktar (Salt-Okunur)',
    group: 'Göç',
    run: async ({ el }) => {
      const anchor = el || document.querySelector('[data-action="migrate.legacy"]');
      const { detectLegacySources, convertLegacyPayload } = await import('./data/migrate-legacy.js');
      const detected = await detectLegacySources();
      if (!detected) {
        openNotice(anchor, {
          title: 'Yerel Orijinal Veri Bulunamadı',
          message: 'Bu tarayıcıda SohbetOkuluMasterIDB veya ders_studyosu_db_v1 kaydı yok. "JSON Yedeğinden Al" ile dışa aktardığınız .json yedeğini yükleyebilirsiniz.'
        });
        return;
      }

      const noteCount = Array.isArray(detected.payload.notes) ? detected.payload.notes.length : 0;
      openConfirm(anchor, {
        title: 'Orijinal Veriden Salt-Okunur Göç',
        message: `${detected.source} kaynağında ${noteCount} not bulundu. Orijinal veriye yazılmadan Neon Edition deposuna aktarılsın mı?`,
        confirmText: 'İçe Aktar',
        onConfirm: async () => {
          const converted = await convertLegacyPayload(detected.payload);
          await applyConvertedLegacyData(converted);
        }
      });
    }
  });

  registerAction('migrate.jsonFile', {
    label: 'JSON Yedeğinden İçe Aktar',
    group: 'Göç',
    run: () => {
      const input = document.getElementById('legacyJsonInput');
      if (input) {
        input.value = '';
        input.click();
      }
    }
  });

  registerAction('perf.benchmark200', {
    label: '200 Kart Performans Testi Oluştur',
    group: 'Tanılama',
    run: () => runBenchmark200()
  });

  registerAction('perf.diagnostics', {
    label: 'Performans & Yayın Tanılaması',
    group: 'Tanılama',
    run: async () => {
      const { openPerfDiagnostics } = await import('./features/diagnostics/perf-panel.js');
      await openPerfDiagnostics();
    }
  });

  registerAction('bridge.open', {
    label: 'Köprü & Mobil Bookmarklet',
    group: 'İçe / Dışa Aktarma',
    run: async () => {
      const { openBridgePanel } = await import('./features/importers/bookmarklet-ui.js');
      openBridgePanel();
    }
  });

  registerAction('import.openFiles', {
    label: 'Belge İçe Aktar (MD, JSONL, DOCX, PDF, PPTX, EPUB, HTML, CSV, IPYNB)',
    group: 'İçe / Dışa Aktarma',
    run: () => {
      const inp = document.getElementById('docImportInput');
      if (inp) {
        inp.value = '';
        inp.click();
      }
    }
  });

  registerAction('export.menu', {
    hidden: true,
    run: async ({ el }) => {
      const { openExportMenu } = await import('./features/export/export-backup.js');
      openExportMenu(el);
    }
  });

  registerAction('export.word', {
    label: 'Humanize Word & Bilimsel Denklem (.docx / Ctrl+V)',
    group: 'İçe / Dışa Aktarma',
    run: async () => {
      const { openNeonWordExport } = await import('./features/export/word-bridge.js');
      await openNeonWordExport({ selectedOnly: false });
    }
  });

  registerAction('export.wordSelected', {
    hidden: true,
    run: async () => {
      const { openNeonWordExport } = await import('./features/export/word-bridge.js');
      await openNeonWordExport({ selectedOnly: true });
    }
  });

  registerAction('export.standalone', {
    label: 'Aktif Notu Bağımsız HTML Olarak Dışa Aktar',
    group: 'İçe / Dışa Aktarma',
    run: async () => {
      const { downloadStandaloneHtml } = await import('./features/export/standalone.js');
      await downloadStandaloneHtml();
    }
  });

  registerAction('export.zip', {
    label: 'İç İçe Klasörlü ZIP Yedeği İndir',
    group: 'İçe / Dışa Aktarma',
    run: async () => {
      const { exportZipArchive } = await import('./features/export/export-backup.js');
      await exportZipArchive();
    }
  });

  registerAction('export.json', {
    label: 'Tam JSON Yedeği İndir',
    group: 'İçe / Dışa Aktarma',
    run: async () => {
      const { exportJsonBackup } = await import('./features/export/export-backup.js');
      await exportJsonBackup();
    }
  });

  registerAction('print.menu', {
    label: 'A4 Yazdır / PDF Ayarları',
    group: 'Baskı',
    run: async ({ el }) => {
      const { openPrintPopover } = await import('./features/print/a4-print.js');
      openPrintPopover(el || document.querySelector('[data-action="print.menu"]'));
    }
  });

  registerAction('media.dictate', {
    label: 'Kesintisiz Dikte / Ses Kaydı Panelini Aç',
    group: 'Medya',
    run: async () => {
      const { toggleDictation } = await import('./features/media/dictation.js');
      toggleDictation();
    }
  });

  registerAction('reading.appearance', {
    label: 'Görünüm, Yazı Boyutu & Yan Not Düzeni',
    group: 'Görünüm',
    run: async ({ el }) => {
      const { openAppearancePopover } = await import('./features/study/reading-tools.js');
      openAppearancePopover(el || document.querySelector('[data-action="reading.appearance"]'));
    }
  });

  registerAction('reading.togglePremises', {
    label: 'Tüm Öncülleri Göster / Gizle',
    group: 'Görünüm',
    run: () => {
      void commands.setSetting('hidePremises', !Boolean(store.getSetting('hidePremises', false)));
    }
  });

  registerAction('reading.toggleSideNotes', {
    label: 'Tüm Yan Notları Göster / Gizle',
    group: 'Görünüm',
    run: () => {
      void commands.setSetting('hideSideNotes', !Boolean(store.getSetting('hideSideNotes', false)));
    }
  });

  registerAction('reading.toggleSideNoteLayout', {
    label: 'Yan Not Konumu: Sağ Kenar / Kart Altı',
    group: 'Görünüm',
    run: () => {
      const cur = store.getSetting('sideNoteLayout', 'side');
      void commands.setSetting('sideNoteLayout', cur === 'side' ? 'below' : 'side');
    }
  });

  registerAction('reading.toggleFitWide', {
    label: 'Geniş Tablo & İçeriği Ekrana Sığdır',
    group: 'Görünüm',
    run: () => {
      void commands.setSetting('fitWideContent', !Boolean(store.getSetting('fitWideContent', false)));
    }
  });

  registerAction('study.copyHighlights', {
    label: 'Aktif Nottaki Tüm Vurguları Kopyala',
    group: 'Çalışma',
    run: async () => {
      const { copyAllHighlightsFromActiveNote } = await import('./features/study/study-extras.js');
      await copyAllHighlightsFromActiveNote();
    }
  });

  registerAction('study.summaryFromHighlights', {
    label: 'Vurgulardan Özet Not Oluştur',
    group: 'Çalışma',
    run: async () => {
      const { createSummaryNoteFromHighlights } = await import('./features/study/study-extras.js');
      createSummaryNoteFromHighlights();
    }
  });

  registerAction('timer.menu', {
    label: 'Çalışma Sayacı / Pomodoro',
    group: 'Çalışma',
    run: async ({ el }) => {
      const { openTimerPopover } = await import('./features/study/study-extras.js');
      openTimerPopover(el || document.getElementById('timerPillBtn'));
    }
  });

  registerAction('timer.toggle', {
    label: 'Çalışma Sayacını Başlat / Durdur',
    group: 'Çalışma',
    run: async () => {
      const { toggleStudyTimer } = await import('./features/study/study-extras.js');
      toggleStudyTimer();
    }
  });

  registerAction('slides.open', {
    label: 'Slayt Okuyucu Modunu Aç',
    group: 'Görünüm',
    run: async () => {
      const { openSlideViewer } = await import('./features/media/slide-viewer.js');
      openSlideViewer(0);
    }
  });

  registerAction('folder.exportZip', {
    hidden: true,
    run: async ({ dataset }) => {
      if (!dataset?.folderId) return;
      const { exportFolderZip } = await import('./features/export/export-backup.js');
      await exportFolderZip(dataset.folderId);
    }
  });

  registerAction('block.tableEditor', {
    hidden: true,
    run: async ({ dataset }) => {
      if (!dataset?.blockId) return;
      const { openTableEditor } = await import('./features/print/table-editor.js');
      openTableEditor(dataset.blockId);
    }
  });

  registerAction('block.togglePageBreak', {
    hidden: true,
    run: ({ dataset }) => {
      const blk = store.blocks.get(dataset?.blockId);
      if (!blk) return;
      commands.dispatch({
        type: 'block.update',
        id: blk.id,
        patch: { pageBreak: !blk.pageBreak },
        label: 'Sayfa sonu güncellendi'
      });
    }
  });

  registerAction('cloud.open', {
    label: 'Bulut v2 Panelini Aç',
    group: 'Bulut',
    run: async () => {
      const { openCloudPanel } = await import('./features/cloud/cloud-ui.js');
      await openCloudPanel('sync');
    }
  });

  registerAction('cloud.snapshots', {
    label: 'Bulut Anlık Görüntüleri',
    group: 'Bulut',
    run: async () => {
      const { openCloudPanel } = await import('./features/cloud/cloud-ui.js');
      await openCloudPanel('snapshots');
    }
  });

  registerAction('cloud.syncNow', {
    label: 'Bulutla Şimdi Eşitle',
    group: 'Bulut',
    run: async () => {
      const mod = loadedCloudSync || (await import('./data/sync/cloud-sync.js'));
      loadedCloudSync = mod;
      await mod.initCloudSync({ interactive: true });
      const st = mod.getCloudState();
      if (!st.user) {
        const { openCloudPanel } = await import('./features/cloud/cloud-ui.js');
        await openCloudPanel('sync');
        return;
      }
      await mod.forceRefreshFromCloud();
      showToast('Bulut eşitleme tamamlandı.');
    }
  });

  registerAction('cloud.signIn', {
    label: 'Google ile Buluta Giriş Yap',
    group: 'Bulut',
    run: async () => {
      const mod = loadedCloudSync || (await import('./data/sync/cloud-sync.js'));
      loadedCloudSync = mod;
      await mod.signInGoogle();
    }
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  navigator.serviceWorker.register('./sw.js').catch((err) => {
    console.warn('[NE] Service worker kaydı atlandı:', err);
  });
}

function bindLifecycleFlush() {
  const flushOnExit = () => {
    editSession.commit();
    void commands.flushNow().then(() => {
      if (loadedCloudSync && loadedCloudSync.getCloudState().user) {
        void loadedCloudSync.drainOutbox();
      }
    });
  };
  window.addEventListener('pagehide', flushOnExit);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushOnExit();
  });

  const jsonInput = document.getElementById('legacyJsonInput');
  if (jsonInput) {
    jsonInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const { readLegacyJsonFile, convertLegacyPayload } = await import('./data/migrate-legacy.js');
        const rawDb = await readLegacyJsonFile(file);
        const converted = await convertLegacyPayload(rawDb);
        await applyConvertedLegacyData(converted);
      } catch (err) {
        showToast(`JSON okuma hatası: ${err.message}`, { duration: 4200 });
      }
    });
  }

  const docInput = document.getElementById('docImportInput');
  if (docInput) {
    docInput.addEventListener('change', async (e) => {
      const files = e.target.files;
      if (!files || !files.length) return;
      const { importDocumentsFromFiles } = await import('./features/importers/import-files.js');
      await importDocumentsFromFiles(files);
    });
  }
}

async function boot() {
  const bootStart = performance.now();
  const initial = await loadInitialData();
  store.hydrate(initial);

  if (store.notes.size === 0 && store.folders.size === 0) {
    const { ensureSeedData } = await import('./features/seed.js');
    await ensureSeedData();
  }

  const lastNoteId = store.meta.get('lastActiveNoteId');
  const activeNotes = store.getAllActiveNotes();
  if (lastNoteId && store.notes.get(lastNoteId) && !store.notes.get(lastNoteId).deletedAt) {
    store.ui.activeNoteId = lastNoteId;
  } else {
    store.ui.activeNoteId = activeNotes[0]?.id || null;
  }

  registerCoreActions();
  initActionDelegation();
  initShell();
  initLibrary();
  initEditor();
  initSelectionToolbar();
  initTransfer();
  initSearchIndex();
  bindLifecycleFlush();
  registerServiceWorker();
  void import('./features/study/study-extras.js').then((m) => m.initStudyTimer());

  const searchParams = new URLSearchParams(location.search);
  if (searchParams.get('incoming') === '1') {
    const { initIncomingBridge } = await import('./features/importers/incoming-bridge.js');
    initIncomingBridge();
  } else {
    const passiveBridgeListener = async (event) => {
      if (!event?.data || event.data.type !== 'IMPORT_NOTE') return;
      window.removeEventListener('message', passiveBridgeListener);
      const { initIncomingBridge, handleIncomingMessageEvent } = await import(
        './features/importers/incoming-bridge.js'
      );
      initIncomingBridge();
      await handleIncomingMessageEvent(event);
    };
    window.addEventListener('message', passiveBridgeListener);
  }

  if ((location.protocol === 'http:' || location.protocol === 'https:') && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    const startIdleCloud = () => {
      void import('./data/sync/cloud-sync.js')
        .then((mod) => {
          loadedCloudSync = mod;
          return mod.initCloudSync({ interactive: false });
        })
        .catch((err) => console.warn('[NE] Bulut modülü arka planda başlatılamadı:', err));
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(startIdleCloud, { timeout: 2000 });
    } else {
      setTimeout(startIdleCloud, 1200);
    }
  }

  window.__NE_BOOT_MS = Math.round((performance.now() - bootStart) * 10) / 10;
  console.info(`[Sohbet Okulu · Neon Edition] v${NE_VERSION} hazır (${activeNotes.length} not, ${window.__NE_BOOT_MS} ms)`);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    void boot();
  });
} else {
  void boot();
}
