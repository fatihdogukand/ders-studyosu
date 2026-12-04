/**
 * Word Clipboard Exporter (Ctrl+V Ready)
 * Produces clean Word-compatible HTML containing pure Presentation MathML
 * (<math xmlns="http://www.w3.org/1998/Math/MathML"> with ZERO <annotation> tags)
 * plus a clean plain-text fallback, and writes both MIME types via ClipboardItem.
 */

import { escapeXml } from './vendor/latex-to-mathml.js';
import { normalizeConfig } from './config.js';

function renderInlineTokensToHtml(tokens) {
  return tokens.map(tok => {
    if (tok.type === 'text') {
      let content = escapeXml(tok.text);
      if (tok.code) content = `<code style="font-family:Consolas,monospace;background:#f1f5f9;padding:1px 4px;border-radius:3px;">${content}</code>`;
      if (tok.sup) content = `<sup>${content}</sup>`;
      if (tok.sub) content = `<sub>${content}</sub>`;
      if (tok.italic) content = `<em>${content}</em>`;
      if (tok.bold) content = `<strong>${content}</strong>`;
      return content;
    }
    if (tok.type === 'plain_unit') {
      return tok.runs.map(r => {
        let s = escapeXml(r.text);
        if (r.sup) s = `<sup>${s}</sup>`;
        if (r.sub) s = `<sub>${s}</sub>`;
        if (r.italic) s = `<em>${s}</em>`;
        if (r.bold) s = `<strong>${s}</strong>`;
        return s;
      }).join('');
    }
    if (tok.type === 'inline_omml') {
      if (tok.mathml) return tok.mathml;
      return `<code>${escapeXml(tok.fallbackText || tok.raw)}</code>`;
    }
    if (tok.type === 'linebreak') return '<br/>';
    return '';
  }).join('');
}

function renderInlineTokensToPlain(tokens) {
  return tokens.map(tok => {
    if (tok.type === 'text') return tok.text;
    if (tok.type === 'plain_unit') return tok.runs.map(r => r.text).join('');
    if (tok.type === 'inline_omml') return tok.plainText || tok.raw;
    if (tok.type === 'linebreak') return '\n';
    return '';
  }).join('');
}

/**
 * Build Word-friendly HTML (pure MathML, zero <annotation>) and plain-text from processed AST.
 */
export function buildClipboardPayload(blocks, rawConfig = {}) {
  const cfg = normalizeConfig(rawConfig);
  const alignCss = cfg.alignment === 'both' ? 'justify' : 'left';
  const baseStyle = `font-family:'${cfg.fontFamily}',serif;font-size:${cfg.fontSizePt}pt;line-height:${cfg.lineSpacing};text-align:${alignCss};color:#111827;`;

  const htmlParts = [];
  const plainParts = [];

  for (const blk of blocks) {
    switch (blk.type) {
      case 'heading': {
        const tag = `h${Math.min(3, Math.max(1, blk.level || 1))}`;
        const sz = blk.level === 1 ? cfg.fontSizePt + 4 : (blk.level === 2 ? cfg.fontSizePt + 2 : cfg.fontSizePt + 1);
        htmlParts.push(`<${tag} style="font-family:'${cfg.fontFamily}',serif;font-size:${sz}pt;font-weight:700;color:#143528;margin:14pt 0 6pt 0;text-align:left;">${renderInlineTokensToHtml(blk.tokens)}</${tag}>`);
        plainParts.push(`${'#'.repeat(blk.level || 1)} ${renderInlineTokensToPlain(blk.tokens)}`);
        break;
      }

      case 'paragraph': {
        htmlParts.push(`<p style="${baseStyle}margin:0 0 8pt 0;">${renderInlineTokensToHtml(blk.tokens)}</p>`);
        plainParts.push(renderInlineTokensToPlain(blk.tokens));
        break;
      }

      case 'display_math': {
        const eqInner = blk.mathml || `<code>${escapeXml(blk.fallbackText || blk.raw)}</code>`;
        if (cfg.equationNumbers && blk.eqNumber) {
          htmlParts.push(
            `<table style="width:100%;border-collapse:collapse;border:none;margin:10pt 0;"><tr>` +
            `<td style="width:12%;border:none;"></td>` +
            `<td style="width:76%;border:none;text-align:center;">${eqInner}</td>` +
            `<td style="width:12%;border:none;text-align:right;font-family:'${cfg.fontFamily}',serif;font-size:${cfg.fontSizePt}pt;">(${blk.eqNumber})</td>` +
            `</tr></table>`
          );
          plainParts.push(`${blk.plainText || blk.raw}   (${blk.eqNumber})`);
        } else {
          htmlParts.push(`<p style="text-align:center;margin:10pt 0;">${eqInner}</p>`);
          plainParts.push(blk.plainText || blk.raw);
        }
        break;
      }

      case 'bullet_list': {
        const items = blk.items.map(it => `<li style="${baseStyle}margin:0 0 4pt 0;">${renderInlineTokensToHtml(it)}</li>`).join('');
        htmlParts.push(`<ul style="margin:4pt 0 8pt 18pt;">${items}</ul>`);
        plainParts.push(blk.items.map(it => `- ${renderInlineTokensToPlain(it)}`).join('\n'));
        break;
      }

      case 'ordered_list': {
        const items = blk.items.map(it => `<li style="${baseStyle}margin:0 0 4pt 0;">${renderInlineTokensToHtml(it)}</li>`).join('');
        htmlParts.push(`<ol style="margin:4pt 0 8pt 18pt;">${items}</ol>`);
        plainParts.push(blk.items.map((it, idx) => `${idx + 1}. ${renderInlineTokensToPlain(it)}`).join('\n'));
        break;
      }

      case 'blockquote': {
        htmlParts.push(`<blockquote style="margin:6pt 0 8pt 12pt;padding:6pt 10pt;border-left:3pt solid #1e563f;background:#f4f7f5;font-style:italic;color:#374151;font-family:'${cfg.fontFamily}',serif;font-size:${cfg.fontSizePt}pt;line-height:${cfg.lineSpacing};">${renderInlineTokensToHtml(blk.tokens)}</blockquote>`);
        plainParts.push(`> ${renderInlineTokensToPlain(blk.tokens)}`);
        break;
      }

      case 'code_block': {
        htmlParts.push(`<pre style="margin:6pt 0 8pt 0;padding:8pt 10pt;background:#f1f5f9;border-left:2.5pt solid #64748b;font-family:Consolas,monospace;font-size:${Math.max(9.5, cfg.fontSizePt - 1.5)}pt;white-space:pre-wrap;">${escapeXml(blk.text)}</pre>`);
        plainParts.push(blk.text);
        break;
      }

      case 'table': {
        const ths = blk.headers.map(c =>
          `<th style="border-top:1.5pt solid #1f2937;border-bottom:0.75pt solid #1f2937;border-left:none;border-right:none;padding:5pt 7pt;text-align:left;font-weight:700;">${renderInlineTokensToHtml(c)}</th>`
        ).join('');
        const trs = blk.rows.map((row, rIdx) => {
          const isLast = rIdx === blk.rows.length - 1;
          const btm = isLast ? 'border-bottom:1.5pt solid #1f2937;' : 'border-bottom:none;';
          const tds = row.map(c =>
            `<td style="${btm}border-top:none;border-left:none;border-right:none;padding:4.5pt 7pt;text-align:left;">${renderInlineTokensToHtml(c)}</td>`
          ).join('');
          return `<tr>${tds}</tr>`;
        }).join('');
        htmlParts.push(
          `<table style="width:100%;border-collapse:collapse;margin:8pt 0 10pt 0;font-family:'${cfg.fontFamily}',serif;font-size:${Math.max(10, cfg.fontSizePt - 1)}pt;">` +
          `<thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`
        );
        const pHead = blk.headers.map(renderInlineTokensToPlain).join('\t');
        const pRows = blk.rows.map(r => r.map(renderInlineTokensToPlain).join('\t')).join('\n');
        plainParts.push(`${pHead}\n${pRows}`);
        break;
      }

      case 'hr': {
        htmlParts.push('<hr style="border:none;border-top:1pt solid #cbd5e1;margin:8pt 0;"/>');
        plainParts.push('---');
        break;
      }
    }
  }

  const fragmentHtml = htmlParts.join('\n');
  const fullHtml = `<!DOCTYPE html><html lang="${escapeXml(cfg.lang)}"><head><meta charset="utf-8"/></head><body style="${baseStyle}">${fragmentHtml}</body></html>`;
  const plainText = plainParts.join('\n\n');

  return {
    html: fullHtml,
    fragmentHtml,
    plainText
  };
}

/**
 * Copy processed document to system clipboard as both text/html (with pure MathML) and text/plain.
 */
export async function copyDocumentForWord(blocks, config = {}) {
  const payload = buildClipboardPayload(blocks, config);

  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([payload.html], { type: 'text/html' }),
        'text/plain': new Blob([payload.plainText], { type: 'text/plain' })
      });
      await navigator.clipboard.write([item]);
      return { ok: true, method: 'ClipboardItem', ...payload };
    } catch (_) {
      // Fall through to execCommand fallback
    }
  }

  // Fallback for non-HTTPS / restricted clipboard contexts
  if (typeof document !== 'undefined') {
    const host = document.createElement('div');
    host.contentEditable = 'true';
    host.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none;';
    host.innerHTML = payload.fragmentHtml;
    document.body.appendChild(host);
    try {
      const range = document.createRange();
      range.selectNodeContents(host);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      const copied = document.execCommand('copy');
      sel.removeAllRanges();
      return { ok: copied, method: 'execCommand', ...payload };
    } finally {
      document.body.removeChild(host);
    }
  }

  return { ok: false, method: 'none', ...payload };
}

export default copyDocumentForWord;
