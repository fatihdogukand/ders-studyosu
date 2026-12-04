import { store } from '../../core/store.js';
import { inlineAssetsAsDataUrls } from '../../data/assets.js';
import { openMenu } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { NE_VERSION } from '../../version.js';
import { stripHtmlToText } from '../editor/html-clean.js';
import { loadJSZip } from '../importers/lazy-cdn.js';
import { buildStandaloneHtml, downloadStandaloneHtml } from './standalone.js';

function safeName(raw = 'ogesi') {
  return String(raw)
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 64) || 'not';
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function buildPortableJsonPayload() {
  const folders = store.getAllActiveFolders().map((f) => ({ ...f }));
  const notes = store.getAllActiveNotes().map((n) => ({ ...n }));
  const blocks = [];

  for (const n of notes) {
    for (const blk of store.getOrderedBlocks(n.id)) {
      const html = await inlineAssetsAsDataUrls(blk.html || '<p></p>');
      const premises = Array.isArray(blk.premises)
        ? await Promise.all(blk.premises.map(async (p) => ({ ...p, html: await inlineAssetsAsDataUrls(p.html || '') })))
        : undefined;
      const sideNotes = Array.isArray(blk.sideNotes)
        ? await Promise.all(blk.sideNotes.map(async (s) => ({ ...s, html: await inlineAssetsAsDataUrls(s.html || '') })))
        : undefined;
      blocks.push({ ...blk, html, premises, sideNotes });
    }
  }

  return {
    format: 'sohbet-okulu-neon-v1',
    version: NE_VERSION,
    exportedAt: new Date().toISOString(),
    folders,
    notes,
    blocks
  };
}

export async function exportJsonBackup() {
  showToast('JSON yedeği hazırlanıyor...', { duration: 1800 });
  const payload = await buildPortableJsonPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `SohbetOkulu_NE_Yedek_${stamp}.json`);
  showToast(`Tam JSON yedeği indirildi (${payload.notes.length} not).`, { duration: 3200 });
}

function buildFolderZipPath(note) {
  if (note.isQuickNote) return 'Hızlı Notlar';
  if (!note.folderId) return 'Kök Notlar';
  const segments = [];
  let cur = note.folderId;
  let guard = 0;
  while (cur && guard < 20) {
    const f = store.folders.get(cur);
    if (!f || f.deletedAt) break;
    segments.unshift(safeName(f.name || 'Klasör'));
    cur = f.parentId;
    guard += 1;
  }
  return segments.length ? segments.join('/') : 'Kök Notlar';
}

export async function exportZipArchive() {
  showToast('Klasör ağaçlı ZIP yedeği hazırlanıyor...', { duration: 2400 });
  const JSZip = await loadJSZip();
  const zip = new JSZip();

  const jsonPayload = await buildPortableJsonPayload();
  zip.file('yedek_ne.json', JSON.stringify(jsonPayload, null, 2));

  const notes = store.getAllActiveNotes();
  const usedPaths = new Set();

  for (const note of notes) {
    const folderPath = buildFolderZipPath(note);
    let base = safeName(note.title || 'Adsız Not');
    let candidate = `${folderPath}/${base}`;
    let counter = 2;
    while (usedPaths.has(candidate)) {
      candidate = `${folderPath}/${base} (${counter})`;
      counter += 1;
    }
    usedPaths.add(candidate);

    const blocks = store.getOrderedBlocks(note.id);
    const mdBody = [
      `# ${note.title || 'Adsız Not'}`,
      '',
      ...blocks.map((b, i) => `## Kart #${i + 1}\n\n${stripHtmlToText(b.html)}`)
    ].join('\n\n');
    zip.file(`${candidate}.md`, mdBody);

    const html = await buildStandaloneHtml(note.id);
    zip.file(`${candidate}.html`, html);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `SohbetOkulu_NE_Arsiv_${stamp}.zip`);
  showToast(`ZIP yedeği indirildi (${notes.length} not, ${Math.round(blob.size / 1024)} KB).`, { duration: 3500 });
}

export async function exportFolderZip(folderId) {
  const rootFolder = store.folders.get(folderId);
  if (!rootFolder || rootFolder.deletedAt) return;
  showToast(`"${rootFolder.name}" klasörü ZIP olarak hazırlanıyor...`, { duration: 2200 });
  const JSZip = await loadJSZip();
  const zip = new JSZip();
  const stamp = new Date().toISOString().slice(0, 10);
  const rootSafe = safeName(rootFolder.name || 'Klasor');
  const rootDir = zip.folder(`${rootSafe}_${stamp}`);

  let count = 0;
  const addBranch = async (fId, dir) => {
    for (const n of store.getNotesByFolder(fId)) {
      const base = safeName(n.title || 'Not');
      const blocks = store.getOrderedBlocks(n.id);
      const mdBody = [
        `# ${n.title || 'Adsız Not'}`,
        '',
        ...blocks.map((b, i) => `## Kart #${i + 1}\n\n${stripHtmlToText(b.html)}`)
      ].join('\n\n');
      dir.file(`${base}.md`, mdBody);
      dir.file(`${base}.html`, await buildStandaloneHtml(n.id));
      count += 1;
    }
    for (const sub of store.getActiveFolders(fId)) {
      await addBranch(sub.id, dir.folder(safeName(sub.name || 'AltKlasor')));
    }
  };

  await addBranch(folderId, rootDir);
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, `${rootSafe}_${stamp}.zip`);
  showToast(`Klasör ZIP indirildi (${count} not, ${Math.max(1, Math.round(blob.size / 1024))} KB).`, { duration: 3400 });
}

export function openExportMenu(anchorEl) {
  openMenu(anchorEl, [
    {
      label: '📘 Humanize Word & Bilimsel Denklem (.docx / Ctrl+V)',
      onClick: async () => {
        const { openNeonWordExport } = await import('./word-bridge.js');
        await openNeonWordExport({ selectedOnly: false });
      }
    },
    {
      label: '🌐 Bağımsız Paylaşım HTML (Aktif Not)',
      onClick: () => void downloadStandaloneHtml()
    },
    {
      label: '🗜 İç İçe Klasörlü ZIP Yedek',
      onClick: () => void exportZipArchive()
    },
    {
      label: '💾 Tam JSON Yedek (.json)',
      onClick: () => void exportJsonBackup()
    },
    {
      label: '🖨 A4 Yazdır / PDF',
      onClick: async () => {
        const { openPrintPopover } = await import('../print/a4-print.js');
        openPrintPopover(anchorEl);
      }
    },
    {
      label: '✨ Vurgulardan Özet Not Oluştur',
      onClick: async () => {
        const { createSummaryNoteFromHighlights } = await import('../study/study-extras.js');
        createSummaryNoteFromHighlights();
      }
    },
    {
      label: '📋 Tüm Vurguları Panoya Kopyala',
      onClick: async () => {
        const { copyAllHighlightsFromActiveNote } = await import('../study/study-extras.js');
        await copyAllHighlightsFromActiveNote();
      }
    },
    {
      label: '📽 Slayt Okuyucu Modu',
      onClick: async () => {
        const { openSlideViewer } = await import('../media/slide-viewer.js');
        openSlideViewer(0);
      }
    },
    {
      label: '🔗 Köprü & Mobil Bookmarklet',
      onClick: async () => {
        const { openBridgePanel } = await import('../importers/bookmarklet-ui.js');
        openBridgePanel();
      }
    },
    {
      label: '📊 Performans & Yayın Tanılaması',
      onClick: async () => {
        const { openPerfDiagnostics } = await import('../diagnostics/perf-panel.js');
        await openPerfDiagnostics();
      }
    }
  ]);
}
