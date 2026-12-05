import { store } from '../../core/store.js';
import { bus } from '../../core/bus.js';
import { commands } from '../../core/commands.js';
import { uid, generateInitialKeys, keyBetween } from '../../core/ids.js';
import { storeAssetBlob } from '../../data/assets.js';
import { showToast } from '../../ui/toast.js';
import { selectNote } from '../library/library.js';
import { compressDataUrlToAsset, compressImageToTarget } from '../media/image-compress.js';
import {
  parseCsvToBlock,
  parseHtmlDocument,
  parseIpynbToBlocks,
  parseJsonlTranscript,
  parseMarkdownToBlocks
} from './text-formats.js';
import {
  extractChatGptConversationsFromJson,
  extractChatGptJsonFromHtml,
  openChatGptImportDialog,
  readZipFileGeneric
} from './chatgpt-import.js';

async function convertInlineDataImagesInHtml(html = '') {
  if (!html || !html.includes('data:image')) return html || '<p></p>';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const imgs = [...doc.querySelectorAll('img[src^="data:image"]')];
  for (const img of imgs) {
    try {
      const res = await compressDataUrlToAsset(img.getAttribute('src'), { targetKb: 55 });
      if (res?.hash) {
        img.setAttribute('data-asset', res.hash);
        img.removeAttribute('src');
      }
    } catch {}
  }
  return doc.body.innerHTML;
}

async function normalizeImportedBlocks(rawBlocks) {
  const normalized = [];
  for (const b of rawBlocks) {
    const html = await convertInlineDataImagesInHtml(b.html || '<p></p>');
    const premises = [];
    for (const p of Array.isArray(b.premises) ? b.premises : []) {
      const pHtml = await convertInlineDataImagesInHtml(p.html || '');
      if (pHtml.trim()) premises.push({ id: p.id || uid('prm'), html: pHtml });
    }
    const sideNotes = [];
    for (const s of Array.isArray(b.sideNotes) ? b.sideNotes : []) {
      const sHtml = await convertInlineDataImagesInHtml(s.html || '');
      if (sHtml.trim()) sideNotes.push({ id: s.id || uid('sn'), html: sHtml });
    }
    normalized.push({
      html,
      pins: Array.isArray(b.pins) ? b.pins : [],
      premises,
      premise: premises.map((p) => p.html).join('<hr>'),
      sideNotes,
      sideNote: sideNotes.map((s) => s.html).join('<hr>'),
      pageBreak: Boolean(b.pageBreak),
      passed: Boolean(b.passed)
    });
  }
  return normalized;
}

function createNoteFromBlocks({ title, tags = [], blocks }) {
  const folderId = store.ui.activeFolderId || store.getActiveFolders(null)[0]?.id || null;
  const siblings = store.getNotesByFolder(folderId);
  const noteOrder = keyBetween(siblings[siblings.length - 1]?.order || '', '');
  const noteId = uid('note');
  const keys = generateInitialKeys(Math.max(1, blocks.length));

  const ops = [
    {
      type: 'note.create',
      note: {
        id: noteId,
        folderId,
        title: title || 'İçe Aktarılan Not',
        order: noteOrder,
        pinned: false,
        tags,
        isQuickNote: false
      }
    }
  ];

  blocks.forEach((b, idx) => {
    ops.push({
      type: 'block.create',
      block: {
        id: uid('blk'),
        noteId,
        order: keys[idx],
        kind: 'card',
        html: b.html || '<p></p>',
        pins: b.pins || [],
        premise: b.premise || '',
        premises: b.premises || [],
        sideNote: b.sideNote || '',
        sideNotes: b.sideNotes || [],
        pageBreak: Boolean(b.pageBreak),
        passed: Boolean(b.passed)
      }
    });
  });

  commands.batch(`Belge içe aktarıldı: ${title}`, ops);
  return noteId;
}

export async function importDocumentsFromFiles(fileList) {
  const files = [...(fileList || [])];
  if (!files.length) return 0;

  let importedNotes = 0;
  let lastNoteId = null;

  for (const file of files) {
    const name = file.name || 'belge';
    const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
    const baseTitle = name.replace(/\.[^.]+$/, '');

    try {
      if (ext === 'json') {
        const raw = JSON.parse(await file.text());
        const payload = raw?.db ? raw.db : raw;
        const isLegacyBackup = Boolean(payload && typeof payload === 'object' && Array.isArray(payload.notes) && Array.isArray(payload.folders));
        if (!isLegacyBackup) {
          const gptConvs = extractChatGptConversationsFromJson(raw, name);
          if (gptConvs.length) {
            openChatGptImportDialog(gptConvs, name);
            continue;
          }
        }
        const { convertLegacyPayload, persistMigratedData } = await import('../../data/migrate-legacy.js');
        const converted = await convertLegacyPayload(payload);
        for (const f of converted.folders) store.putFolder(f);
        for (const n of converted.notes) store.putNote(n);
        for (const b of converted.blocks) store.putBlock(b);
        await persistMigratedData(converted);
        importedNotes += converted.notes.length;
        lastNoteId = converted.notes[0]?.id || lastNoteId;
        bus.emit('folder:changed', {});
        bus.emit('note:changed', { noteIds: converted.notes.map((n) => n.id) });
        continue;
      }

      if (ext === 'zip') {
        showToast(`ZIP arşivi açılıyor: ${name}...`, { duration: 2200 });
        const zip = await readZipFileGeneric(file);
        const names = Object.keys(zip.files || {});
        const backupEntry = names.find((k) => /(^|\/)sohbet_okulu_tam_yedek\.json$/i.test(k));
        const convEntry = names.find((k) => /(^|\/)conversations\.json$/i.test(k));
        const chatHtmlEntry = names.find((k) => /(^|\/)chat\.html$/i.test(k));
        if (backupEntry) {
          const raw = JSON.parse(await zip.files[backupEntry].async('string'));
          const payload = raw?.db ? raw.db : raw;
          const { convertLegacyPayload, persistMigratedData } = await import('../../data/migrate-legacy.js');
          const converted = await convertLegacyPayload(payload);
          for (const f of converted.folders) store.putFolder(f);
          for (const n of converted.notes) store.putNote(n);
          for (const b of converted.blocks) store.putBlock(b);
          await persistMigratedData(converted);
          importedNotes += converted.notes.length;
          lastNoteId = converted.notes[0]?.id || lastNoteId;
          bus.emit('folder:changed', {});
          bus.emit('note:changed', { noteIds: converted.notes.map((n) => n.id) });
        } else if (convEntry) {
          const parsed = JSON.parse(await zip.files[convEntry].async('string'));
          const gptConvs = extractChatGptConversationsFromJson(parsed, name);
          openChatGptImportDialog(gptConvs, name);
        } else if (chatHtmlEntry) {
          const htmlStr = await zip.files[chatHtmlEntry].async('string');
          const gptConvs = extractChatGptJsonFromHtml(htmlStr) || [];
          openChatGptImportDialog(gptConvs, name);
        } else {
          showToast(`"${name}" içinde ChatGPT (conversations.json / chat.html) veya Sohbet Okulu yedeği bulunamadı.`, { duration: 4000 });
        }
        continue;
      }

      let title = baseTitle;
      let tags = [ext || 'dosya'];
      let rawBlocks = [];

      if (ext === 'md' || ext === 'txt') {
        rawBlocks = parseMarkdownToBlocks(await file.text());
      } else if (ext === 'jsonl') {
        rawBlocks = parseJsonlTranscript(await file.text());
        tags = ['jsonl', 'sohbet'];
      } else if (ext === 'csv' || ext === 'tsv') {
        rawBlocks = parseCsvToBlock(await file.text(), ext === 'tsv' ? '\t' : ',');
      } else if (ext === 'ipynb') {
        rawBlocks = parseIpynbToBlocks(await file.text());
      } else if (ext === 'html' || ext === 'htm') {
        const htmlRaw = await file.text();
        const res = parseHtmlDocument(htmlRaw, name);
        if (!res.isStandaloneRestore) {
          const gptConvs = extractChatGptJsonFromHtml(htmlRaw);
          if (gptConvs && gptConvs.length) {
            openChatGptImportDialog(gptConvs, name);
            continue;
          }
        }
        title = res.title || baseTitle;
        tags = res.tags.length ? res.tags : ['html'];
        rawBlocks = res.blocks;
      } else if (ext === 'docx') {
        showToast(`Word belgesi işleniyor: ${name}...`, { duration: 2200 });
        const { parseDocxFile } = await import('./office-formats.js');
        rawBlocks = await parseDocxFile(file);
      } else if (ext === 'pdf') {
        showToast(`PDF belgesi okunuyor: ${name}...`, { duration: 2400 });
        const { parsePdfFile } = await import('./office-formats.js');
        rawBlocks = await parsePdfFile(file);
      } else if (ext === 'pptx') {
        showToast(`Sunum slaytları ayrıştırılıyor: ${name}...`, { duration: 2400 });
        const { parsePptxFile } = await import('./office-formats.js');
        rawBlocks = await parsePptxFile(file);
      } else if (ext === 'epub') {
        showToast(`EPUB kitap okunuyor: ${name}...`, { duration: 2400 });
        const { parseEpubFile } = await import('./office-formats.js');
        rawBlocks = await parseEpubFile(file);
      } else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
        const compressed = await compressImageToTarget(file, { targetKb: 55 });
        const hash = await storeAssetBlob(compressed.blob, {
          mime: compressed.blob.type || 'image/jpeg',
          width: compressed.width,
          height: compressed.height
        });
        rawBlocks = [
          {
            html: `<figure class="ne-inline-figure"><img data-asset="${hash}" alt="${name}" /></figure>`,
            pins: [],
            premises: [],
            sideNotes: []
          }
        ];
      } else {
        rawBlocks = parseMarkdownToBlocks(await file.text());
      }

      const normalized = await normalizeImportedBlocks(rawBlocks);
      lastNoteId = createNoteFromBlocks({ title, tags, blocks: normalized });
      importedNotes += 1;
    } catch (err) {
      showToast(`"${name}" içe aktarılamadı: ${err.message}`, { duration: 4000 });
    }
  }

  if (lastNoteId) {
    selectNote(lastNoteId);
  }
  if (importedNotes > 0) {
    showToast(`${importedNotes} belge/not başarıyla içe aktarıldı.`, { duration: 3600 });
  }
  return importedNotes;
}
