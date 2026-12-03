import { uid } from '../../core/ids.js';
import {
  escapeHtml,
  markdownToStudyHtml,
  sanitizeImportedHtml,
  splitHtmlIntoBlockChunks
} from '../transfer/sanitize.js';

function mapLegacyPin(pin) {
  if (!pin) return [];
  const p = String(pin).toLowerCase();
  if (p === 'yellow' || p === 'amber') return ['amber'];
  if (p === 'red' || p === 'purple') return [p];
  return [];
}

export function parseMarkdownToBlocks(md = '') {
  const html = markdownToStudyHtml(md);
  return splitHtmlIntoBlockChunks(html, { maxChars: 2200 }).map((chunk) => ({
    html: chunk,
    pins: [],
    premises: [],
    sideNotes: [],
    pageBreak: false
  }));
}

function extractTextFromRecord(rec) {
  if (!rec || typeof rec !== 'object') return '';
  if (typeof rec.content === 'string') return rec.content;
  if (typeof rec.text === 'string') return rec.text;
  if (Array.isArray(rec.parts)) {
    return rec.parts
      .map((p) => (typeof p === 'string' ? p : p?.text || ''))
      .filter(Boolean)
      .join('\n');
  }
  if (rec.message) return extractTextFromRecord(rec.message);
  if (Array.isArray(rec.content)) {
    return rec.content
      .map((c) => (typeof c === 'string' ? c : c?.text || ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

export function parseJsonlTranscript(text = '') {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim());
  const blocks = [];

  for (const line of lines) {
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }
    const roleRaw = rec.role || rec.sender || rec.author || rec.type || 'mesaj';
    const bodyText = extractTextFromRecord(rec);
    if (!bodyText || !bodyText.trim()) continue;

    const roleLabel =
      /user|human|soru/i.test(roleRaw)
        ? '👤 Kullanıcı'
        : /assistant|model|bot|ai|cevap/i.test(roleRaw)
          ? '🤖 Asistan'
          : `💬 ${String(roleRaw)}`;

    const html = `<h3>${escapeHtml(roleLabel)}</h3>${markdownToStudyHtml(bodyText)}`;
    blocks.push({
      html,
      pins: [],
      premises: [],
      sideNotes: [],
      pageBreak: false
    });
  }

  return blocks.length
    ? blocks
    : [{ html: '<p>Transkript içinde okunabilir mesaj bulunamadı.</p>', pins: [], premises: [], sideNotes: [] }];
}

function parseDelimitedLine(line, sep) {
  const cells = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function parseCsvToBlock(text = '', sep = ',') {
  const lines = String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.trim());
  if (!lines.length) {
    return [{ html: '<p>Boş tablo dosyası.</p>', pins: [], premises: [], sideNotes: [] }];
  }

  const rows = lines.slice(0, 200).map((l) => parseDelimitedLine(l, sep));
  const head = rows[0] || [];
  const body = rows.slice(1);
  const thHtml = head.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
  const tbHtml = body
    .map((r) => `<tr>${head.map((_, idx) => `<td>${escapeHtml(r[idx] || '')}</td>`).join('')}</tr>`)
    .join('');

  return [
    {
      html: `<table><thead><tr>${thHtml}</tr></thead><tbody>${tbHtml}</tbody></table>`,
      pins: [],
      premises: [],
      sideNotes: [],
      pageBreak: false
    }
  ];
}

export function parseIpynbToBlocks(text = '') {
  const nb = JSON.parse(text);
  const cells = Array.isArray(nb?.cells) ? nb.cells : [];
  const blocks = [];

  for (const cell of cells) {
    const src = Array.isArray(cell?.source) ? cell.source.join('') : String(cell?.source || '');
    if (!src.trim()) continue;

    if (cell.cell_type === 'markdown') {
      blocks.push({
        html: markdownToStudyHtml(src),
        pins: [],
        premises: [],
        sideNotes: [],
        pageBreak: false
      });
    } else if (cell.cell_type === 'code') {
      const parts = [`<pre><code>${escapeHtml(src)}</code></pre>`];
      if (Array.isArray(cell.outputs)) {
        for (const out of cell.outputs) {
          const png = out?.data?.['image/png'];
          if (png) {
            const b64 = Array.isArray(png) ? png.join('') : String(png);
            parts.push(`<figure class="ne-inline-figure"><img src="data:image/png;base64,${b64.trim()}" alt="Not çıktısı" /></figure>`);
          } else if (out?.text) {
            const txt = Array.isArray(out.text) ? out.text.join('') : String(out.text);
            if (txt.trim()) parts.push(`<blockquote><pre>${escapeHtml(txt.trim().slice(0, 1200))}</pre></blockquote>`);
          }
        }
      }
      blocks.push({
        html: parts.join(''),
        pins: [],
        premises: [],
        sideNotes: [],
        pageBreak: false
      });
    }
  }

  return blocks.length ? blocks : [{ html: '<p>Defter hücresi bulunamadı.</p>', pins: [], premises: [], sideNotes: [] }];
}

export function parseHtmlDocument(rawHtml = '', fileName = 'İçe Aktarılan HTML') {
  const doc = new DOMParser().parseFromString(String(rawHtml || ''), 'text/html');
  const dataEl = doc.getElementById('sohbetOkuluStandaloneData');

  if (dataEl?.textContent) {
    try {
      const payload = JSON.parse(dataEl.textContent);
      if (payload?.note && Array.isArray(payload.note.blocks) && payload.note.blocks.length) {
        const blocks = payload.note.blocks.map((b) => {
          const pins = Array.isArray(b.pins) && b.pins.length
            ? b.pins.map((p) => (p === 'yellow' ? 'amber' : p)).filter((p) => ['red', 'amber', 'purple'].includes(p))
            : mapLegacyPin(b.pin);
          const premises = Array.isArray(b.premises)
            ? b.premises
                .map((p) => ({
                  id: uid('prm'),
                  html: sanitizeImportedHtml([p?.html || '', p?.mediaHtml || ''].filter(Boolean).join('<br>'))
                }))
                .filter((p) => p.html && p.html !== '<p></p>')
            : [];
          const sideNotes = Array.isArray(b.sideNotes)
            ? b.sideNotes
                .map((s) => ({
                  id: uid('sn'),
                  html: sanitizeImportedHtml(String(s?.html ?? escapeHtml(s?.text || '')))
                }))
                .filter((s) => s.html && s.html !== '<p></p>')
            : [];

          return {
            html: sanitizeImportedHtml(String(b.html || '<p></p>')),
            pins,
            premises,
            sideNotes,
            pageBreak: Boolean(b.pageBreak),
            passed: Boolean(b.passed)
          };
        });

        return {
          title: String(payload.note.title || fileName).slice(0, 90),
          tags: Array.isArray(payload.note.tags) ? payload.note.tags.map(String) : [],
          blocks,
          isStandaloneRestore: true
        };
      }
    } catch {}
  }

  const pageTitle = doc.querySelector('title')?.textContent?.trim() || fileName.replace(/\.html?$/i, '');
  const cleanHtml = sanitizeImportedHtml(doc.body?.innerHTML || rawHtml);
  const blocks = splitHtmlIntoBlockChunks(cleanHtml, { maxChars: 2400 }).map((chunk) => ({
    html: chunk,
    pins: [],
    premises: [],
    sideNotes: [],
    pageBreak: false
  }));

  return {
    title: pageTitle.slice(0, 90),
    tags: [],
    blocks,
    isStandaloneRestore: false
  };
}
