/**
 * Unified Word Export Pipeline Orchestrator
 * Coordinates: Sanitizer -> Humanizer -> Markdown/Math Parser -> 3-Level Classifier
 * -> OMML Converter -> Numeric Integrity Lock -> DOCX Builder & Clipboard Exporter.
 */

import { normalizeConfig } from './config.js';
import { sanitizeText } from './sanitizer.js';
import { humanizeText, verifyNumericIntegrity, countRemainingLongDashes } from './humanizer.js';
import { classifyMath, MATH_LEVEL } from './math-classifier.js';
import { convertLatexToOmml } from './omml-converter.js';
import { buildDocxFromAst } from './docx-builder.js';
import { buildClipboardPayload, copyDocumentForWord } from './clipboard-exporter.js';
import { runPreFlightAudit, highlightAuditIssuesInHtml } from './audit-gate.js';

/**
 * Parse inline Markdown + $...$ math + <sup>/<sub> into typed inline tokens.
 */
function parseInline(text, cfg, stats, warnings) {
  const tokens = [];
  const src = String(text ?? '');
  let i = 0;

  // Regex matching next special inline construct
  const tokenRe = /(\$\$[\s\S]+?\$\$)|((?<!\\)\$(?!\$)(?:\\\$|[^$\n])+?(?<!\\)\$)|(`[^`\n]+`)|(\*\*\*[^*\n]+?\*\*\*)|(\*\*[^*\n]+?\*\*)|(\*[^*\n]+?\*)|(<sup>[^<]+<\/sup>)|(<sub>[^<]+<\/sub>)/g;
  let lastIdx = 0;
  let m;

  while ((m = tokenRe.exec(src)) !== null) {
    if (m.index > lastIdx) {
      tokens.push({ type: 'text', text: src.slice(lastIdx, m.index) });
    }

    if (m[1]) {
      // Inline $$...$$ treated as inline OMML
      const rawLatex = m[1].slice(2, -2).trim();
      const conv = convertLatexToOmml(rawLatex, { displayMode: false });
      if (conv.ok) {
        stats.inlineOmmlCount++;
        tokens.push({
          type: 'inline_omml',
          raw: rawLatex,
          omml: conv.omml,
          mathml: conv.mathml,
          plainText: conv.plainText
        });
      } else {
        warnings.push(`Satır içi denklem dönüştürülemedi ("${rawLatex}"): ${conv.error}`);
        tokens.push({ type: 'inline_omml', raw: rawLatex, omml: null, mathml: null, fallbackText: rawLatex, plainText: rawLatex });
      }
    } else if (m[2]) {
      const rawLatex = m[2].slice(1, -1).trim();
      const cls = classifyMath(rawLatex, {
        isDisplay: false,
        plainUnits: cfg.plainUnits,
        plainSciNotation: cfg.plainSciNotation,
        timesMode: cfg.timesMode
      });

      if (cls.level === MATH_LEVEL.PLAIN_UNIT) {
        stats.unitsFlattened++;
        if (cls.subkind === 'sci' || cls.subkind === 'coeff') {
          stats.sciSupConverted++;
        }
        tokens.push({
          type: 'plain_unit',
          subkind: cls.subkind,
          raw: rawLatex,
          runs: cls.runs
        });
      } else {
        const conv = convertLatexToOmml(rawLatex, { displayMode: false });
        if (conv.ok) {
          stats.inlineOmmlCount++;
          tokens.push({
            type: 'inline_omml',
            raw: rawLatex,
            omml: conv.omml,
            mathml: conv.mathml,
            plainText: conv.plainText
          });
        } else {
          warnings.push(`Satır içi denklem dönüştürülemedi ("${rawLatex}"): ${conv.error}`);
          tokens.push({ type: 'inline_omml', raw: rawLatex, omml: null, mathml: null, fallbackText: rawLatex, plainText: rawLatex });
        }
      }
    } else if (m[3]) {
      tokens.push({ type: 'text', text: m[3].slice(1, -1), code: true });
    } else if (m[4]) {
      tokens.push({ type: 'text', text: m[4].slice(3, -3), bold: true, italic: true });
    } else if (m[5]) {
      // Allow nested math inside bold **...**
      const inner = parseInline(m[5].slice(2, -2), cfg, stats, warnings);
      for (const t of inner) {
        if (t.type === 'text') tokens.push({ ...t, bold: true });
        else tokens.push(t);
      }
    } else if (m[6]) {
      const inner = parseInline(m[6].slice(1, -1), cfg, stats, warnings);
      for (const t of inner) {
        if (t.type === 'text') tokens.push({ ...t, italic: true });
        else tokens.push(t);
      }
    } else if (m[7]) {
      tokens.push({ type: 'text', text: m[7].slice(5, -6), sup: true });
    } else if (m[8]) {
      tokens.push({ type: 'text', text: m[8].slice(5, -6), sub: true });
    }

    lastIdx = m.index + m[0].length;
    i = lastIdx;
  }

  if (lastIdx < src.length) {
    tokens.push({ type: 'text', text: src.slice(lastIdx) });
  }

  return tokens;
}

function isTableSeparatorLine(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map(c => c.replace(/\\\|/g, '|').trim());
}

/**
 * Parse sanitized & humanized Markdown into block AST with classified math & OMML.
 */
function parseBlocks(text, cfg, stats, warnings) {
  const lines = String(text ?? '').split('\n');
  const blocks = [];
  let eqCounter = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // 1) Fenced code block
    if (/^```/.test(trimmed)) {
      const codeLines = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      blocks.push({ type: 'code_block', text: codeLines.join('\n') });
      continue;
    }

    // 2) Display math block: single-line $$...$$ or multi-line $$ ... $$
    if (/^\$\$/.test(trimmed)) {
      let mathRaw = '';
      if (/^\$\$[\s\S]+\$\$$/.test(trimmed) && trimmed.length > 4) {
        mathRaw = trimmed.slice(2, -2).trim();
        i++;
      } else {
        const buf = [trimmed.slice(2)];
        i++;
        while (i < lines.length) {
          const cur = lines[i];
          const closeIdx = cur.indexOf('$$');
          if (closeIdx !== -1) {
            buf.push(cur.slice(0, closeIdx));
            i++;
            break;
          }
          buf.push(cur);
          i++;
        }
        mathRaw = buf.join('\n').trim();
      }

      if (mathRaw) {
        const conv = convertLatexToOmml(mathRaw, { displayMode: true });
        eqCounter++;
        if (conv.ok) {
          stats.displayOmmlCount++;
          blocks.push({
            type: 'display_math',
            raw: mathRaw,
            omml: conv.omml,
            mathml: conv.mathml,
            plainText: conv.plainText,
            eqNumber: cfg.equationNumbers ? eqCounter : null
          });
        } else {
          warnings.push(`Blok denklem dönüştürülemedi ("${mathRaw}"): ${conv.error}`);
          blocks.push({
            type: 'display_math',
            raw: mathRaw,
            omml: null,
            mathml: null,
            fallbackText: mathRaw,
            plainText: mathRaw,
            eqNumber: cfg.equationNumbers ? eqCounter : null
          });
        }
      }
      continue;
    }

    // 3) Heading (#, ##, ###)
    const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      blocks.push({
        type: 'heading',
        level: hMatch[1].length,
        tokens: parseInline(hMatch[2].trim(), cfg, stats, warnings)
      });
      i++;
      continue;
    }

    // 4) Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // 5) Markdown Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const headerCells = splitTableRow(trimmed).map(c => parseInline(c, cfg, stats, warnings));
      i += 2; // skip header & separator
      const dataRows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        dataRows.push(splitTableRow(lines[i]).map(c => parseInline(c, cfg, stats, warnings)));
        i++;
      }
      blocks.push({ type: 'table', headers: headerCells, rows: dataRows });
      continue;
    }

    // 6) Blockquote
    if (/^>\s?/.test(trimmed)) {
      const qLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({
        type: 'blockquote',
        tokens: parseInline(qLines.join(' '), cfg, stats, warnings)
      });
      continue;
    }

    // 7) Bullet list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const itemText = lines[i].trim().replace(/^[-*+]\s+/, '');
        items.push(parseInline(itemText, cfg, stats, warnings));
        i++;
      }
      blocks.push({ type: 'bullet_list', items });
      continue;
    }

    // 8) Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const itemText = lines[i].trim().replace(/^\d+\.\s+/, '');
        items.push(parseInline(itemText, cfg, stats, warnings));
        i++;
      }
      blocks.push({ type: 'ordered_list', items });
      continue;
    }

    // 9) Paragraph (collect consecutive plain lines until next block construct)
    const pLines = [trimmed];
    i++;
    while (i < lines.length) {
      const nxt = lines[i].trim();
      if (
        !nxt ||
        /^```/.test(nxt) ||
        /^\$\$/.test(nxt) ||
        /^#{1,3}\s+/.test(nxt) ||
        /^>\s?/.test(nxt) ||
        /^[-*+]\s+/.test(nxt) ||
        /^\d+\.\s+/.test(nxt) ||
        /^(?:---+|\*\*\*+|___+)$/.test(nxt) ||
        (nxt.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      pLines.push(nxt);
      i++;
    }

    blocks.push({
      type: 'paragraph',
      tokens: parseInline(pLines.join(' '), cfg, stats, warnings)
    });
  }

  return blocks;
}

/**
 * Process raw input text through the complete Humanize + OMML pipeline.
 */
export function processTextForWord(rawText, rawConfig = {}) {
  const cfg = normalizeConfig(rawConfig);
  const warnings = [];

  // Step 1: Sanitize (invisible chars, special spaces, Unicode scripts/carets, delimiters, KaTeX twins, bare LaTeX, AI source badges)
  const sanitized = sanitizeText(rawText, {
    cleanSources: cfg.cleanSources,
    convertUnicodeScripts: cfg.convertUnicodeScripts,
    convertPlainCarets: cfg.convertPlainCarets
  });

  // Step 2: Humanize prose (em-dashes, punctuation, times sign, list bold, optional EN parens)
  const humanized = humanizeText(sanitized.text, cfg);

  // Step 3: Parse AST & classify/convert math
  const mathStats = {
    unitsFlattened: 0,
    sciSupConverted: 0,
    inlineOmmlCount: 0,
    displayOmmlCount: 0
  };
  const blocks = parseBlocks(humanized.text, cfg, mathStats, warnings);

  // Step 4: Build clipboard/preview HTML & plain text
  const preview = buildClipboardPayload(blocks, cfg);

  // Step 5: Numeric Integrity Lock (compare source-cleaned baseline vs final plain output)
  const numericCheck = verifyNumericIntegrity(sanitized.text, preview.plainText);
  if (!numericCheck.ok) {
    warnings.push(`Sayısal bütünlük uyarısı: Eksik sayılar tespit edildi (${numericCheck.missing.join(', ')})`);
  }

  // Step 6: Independent Pre-Flight Audit Gate over final HTML output
  const audit = runPreFlightAudit({
    html: preview.html,
    numericCheck,
    config: cfg
  });
  const highlightedPreviewHtml = audit.passed
    ? preview.fragmentHtml
    : highlightAuditIssuesInHtml(preview.fragmentHtml, cfg);

  const stats = {
    ...sanitized.stats,
    ...humanized.stats,
    ...mathStats,
    totalOmmlCount: mathStats.inlineOmmlCount + mathStats.displayOmmlCount,
    remainingLongDashes: countRemainingLongDashes(preview.plainText)
  };

  return {
    config: cfg,
    sanitizedText: sanitized.text,
    humanizedText: humanized.text,
    blocks,
    previewHtml: highlightedPreviewHtml,
    cleanPreviewHtml: preview.fragmentHtml,
    clipboardHtml: preview.html,
    plainText: preview.plainText,
    stats,
    numericCheck,
    audit,
    warnings
  };
}

/**
 * Process raw text and generate a complete .docx archive + independent XML Pre-Flight Audit.
 */
export async function exportTextToDocx(rawText, rawConfig = {}) {
  const processed = processTextForWord(rawText, rawConfig);
  const docx = await buildDocxFromAst(processed.blocks, processed.config);
  const xmlAudit = runPreFlightAudit({
    documentXml: docx.documentXml,
    html: processed.clipboardHtml,
    numericCheck: processed.numericCheck,
    config: processed.config
  });
  return {
    ...processed,
    ...docx,
    audit: xmlAudit
  };
}

export { buildDocxFromAst, buildClipboardPayload, copyDocumentForWord };
