import { escapeHtml, sanitizeImportedHtml, splitHtmlIntoBlockChunks } from '../transfer/sanitize.js';
import { loadJSZip, loadMammoth, loadPdfJs } from './lazy-cdn.js';

export async function parseDocxFile(file) {
  const mammoth = await loadMammoth();
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const cleanHtml = sanitizeImportedHtml(result?.value || '<p></p>');
  return splitHtmlIntoBlockChunks(cleanHtml, { maxChars: 2400 }).map((chunk) => ({
    html: chunk,
    pins: [],
    premises: [],
    sideNotes: [],
    pageBreak: false
  }));
}

export async function parsePdfFile(file) {
  const pdfjsLib = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const blocks = [];

  for (let p = 1; p <= pdf.numPages; p += 1) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const lines = [];
    let curLine = '';
    let lastY = null;

    for (const item of tc.items || []) {
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
        if (curLine.trim()) lines.push(curLine.trim());
        curLine = '';
      }
      curLine += (curLine && !curLine.endsWith(' ') ? ' ' : '') + (item.str || '');
      if (y !== null) lastY = y;
    }
    if (curLine.trim()) lines.push(curLine.trim());

    const bodyHtml = lines.length
      ? lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')
      : '<p><em>(Metin katmanı bulunamadı / taranmış sayfa)</em></p>';

    blocks.push({
      html: `<h3>Sayfa ${p}</h3>${bodyHtml}`,
      pins: [],
      premises: [],
      sideNotes: [],
      pageBreak: p > 1
    });
  }

  return blocks.length ? blocks : [{ html: '<p>PDF sayfası okunamadı.</p>', pins: [], premises: [], sideNotes: [] }];
}

export async function parsePptxFile(file) {
  const JSZip = await loadJSZip();
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slideNames = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(/slide(\d+)\.xml/i.exec(a)?.[1] || 0);
      const nb = Number(/slide(\d+)\.xml/i.exec(b)?.[1] || 0);
      return na - nb;
    });

  const blocks = [];
  for (let i = 0; i < slideNames.length; i += 1) {
    const xmlStr = await zip.files[slideNames[i]].async('string');
    const xmlDoc = new DOMParser().parseFromString(xmlStr, 'application/xml');
    const paras = [...xmlDoc.getElementsByTagName('a:p')];
    const pTexts = paras
      .map((p) => [...p.getElementsByTagName('a:t')].map((t) => t.textContent || '').join('').trim())
      .filter(Boolean);

    if (!pTexts.length) continue;
    const title = pTexts[0];
    const rest = pTexts.slice(1).map((t) => `<p>${escapeHtml(t)}</p>`).join('');
    blocks.push({
      html: `<h3>Slayt ${i + 1}: ${escapeHtml(title)}</h3>${rest}`,
      pins: [],
      premises: [],
      sideNotes: [],
      pageBreak: i > 0
    });
  }

  return blocks.length ? blocks : [{ html: '<p>PPTX içinde slayt metni bulunamadı.</p>', pins: [], premises: [], sideNotes: [] }];
}

export async function parseEpubFile(file) {
  const JSZip = await loadJSZip();
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) {
    throw new Error('Geçersiz EPUB arşivi (container.xml yok).');
  }

  const containerXml = new DOMParser().parseFromString(await containerFile.async('string'), 'application/xml');
  const opfPath = containerXml.querySelector('rootfile')?.getAttribute('full-path');
  if (!opfPath || !zip.file(opfPath)) {
    throw new Error('EPUB OPF paketi bulunamadı.');
  }

  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const opfDoc = new DOMParser().parseFromString(await zip.file(opfPath).async('string'), 'application/xml');

  const manifestMap = new Map();
  opfDoc.querySelectorAll('manifest > item').forEach((item) => {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) manifestMap.set(id, decodeURIComponent(href));
  });

  const spineIds = [...opfDoc.querySelectorAll('spine > itemref')]
    .map((ref) => ref.getAttribute('idref'))
    .filter(Boolean);

  const blocks = [];
  for (const idref of spineIds) {
    const href = manifestMap.get(idref);
    if (!href) continue;
    const entryPath = `${opfDir}${href}`.replace(/^\//, '');
    const entry = zip.file(entryPath);
    if (!entry) continue;

    const xhtml = await entry.async('string');
    const parsed = new DOMParser().parseFromString(xhtml, 'text/html');
    const clean = sanitizeImportedHtml(parsed.body?.innerHTML || '');
    for (const chunk of splitHtmlIntoBlockChunks(clean, { maxChars: 2600 })) {
      blocks.push({ html: chunk, pins: [], premises: [], sideNotes: [], pageBreak: false });
    }
  }

  return blocks.length ? blocks : [{ html: '<p>EPUB bölüm içeriği okunamadı.</p>', pins: [], premises: [], sideNotes: [] }];
}
