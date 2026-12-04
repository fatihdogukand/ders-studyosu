/**
 * Sanitizer Module
 * - Removes invisible characters (\u200B, \u200C, \u200D, \uFEFF, \u00AD, \u2060)
 * - Replaces NBSP (\u00A0) with regular space
 * - Normalizes LaTeX delimiters (\(...\) -> $...$, \[...\] -> $$...$$)
 * - Repairs KaTeX/DOM copy-paste duplicate twins, broken multi-line formulas (Q\n/\nA),
 *   and bare/undelimited LaTeX commands (\frac{...}{...}, \Delta P, \times 10^{-2})
 * - Cleans AI source badges (EXP4 Lab Manual MS.pdf + 4, [1, 2], dosya.pdf tags)
 * - Extracts structured Markdown from Sohbet Okulu HTML note cards (including KaTeX annotations)
 */

const INVISIBLE_RE = /[\u200B\u200C\u200D\uFEFF\u00AD\u2060]/g;

/**
 * Protect fenced code blocks and inline code spans while running text transforms.
 */
function protectCode(text, fn) {
  const placeholders = [];
  const store = (m) => {
    const idx = placeholders.length;
    placeholders.push(m);
    return `\uE000CODE_${idx}\uE001`;
  };
  let work = text.replace(/```[\s\S]*?```/g, store);
  work = work.replace(/`[^`\n]+`/g, store);
  work = fn(work);
  return work.replace(/\uE000CODE_(\d+)\uE001/g, (_, idx) => placeholders[Number(idx)]);
}

/**
 * Protect existing $...$ and $$...$$ math segments while transforming surrounding prose.
 */
function protectMath(text, fn) {
  const placeholders = [];
  const store = (m) => {
    const idx = placeholders.length;
    placeholders.push(m);
    return `\uE002MATH_${idx}\uE003`;
  };
  let work = text.replace(/\$\$[\s\S]+?\$\$/g, store);
  work = work.replace(/(?<!\\)\$(?!\$)(?:\\\$|[^$\n])+?(?<!\\)\$/g, store);
  work = fn(work);
  return work.replace(/\uE002MATH_(\d+)\uE003/g, (_, idx) => placeholders[Number(idx)]);
}

/**
 * Parse a balanced {...} group starting at index `start` (where text[start] === '{').
 * Returns index after closing '}', or -1 if unbalanced.
 */
function findBalancedBraceEnd(text, start) {
  if (text[start] !== '{') return -1;
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i++;
      continue;
    }
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/**
 * Wrap bare \frac{...}{...} commands outside math delimiters in $...$ (or $$...$$ if alone on line).
 */
function wrapBareFractions(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const m = text.slice(i).match(/^\\(?:d|t|c)?frac\s*\{/);
    if (m) {
      const firstBrace = i + m[0].length - 1;
      const afterFirst = findBalancedBraceEnd(text, firstBrace);
      if (afterFirst !== -1) {
        let j = afterFirst;
        while (j < text.length && /\s/.test(text[j])) j++;
        if (text[j] === '{') {
          const afterSecond = findBalancedBraceEnd(text, j);
          if (afterSecond !== -1) {
            // Check if preceded by simple LHS like "k = " on the same line
            const fracExpr = text.slice(i, afterSecond);
            out += `$${fracExpr}$`;
            i = afterSecond;
            continue;
          }
        }
      }
    }
    out += text[i++];
  }
  return out;
}

/**
 * Repair KaTeX / DOM copy-paste twin artifacts.
 * Examples:
 * - "3.84 cm3.84\text{ cm}" or "ΔP\Delta P" or "R2R^2"
 * - Two consecutive lines where line 1 is flattened visual math and line 2 is exact LaTeX
 */
function repairKatexTwins(text) {
  let out = text;

  // 1) Inline twin immediately before explicit LaTeX: e.g. "ΔP\Delta P", "kabs k_{abs}", "R2R^2"
  out = out.replace(/ΔP\s*\\Delta\s*P/g, '$\\Delta P$');
  out = out.replace(/(\d+(?:\.\d+)?)\s*(cm|mm|m|kg|g|mL|L|cP|mD|Pa|kPa|MPa|atm|bar|K|s|Hz|%)\s*\1\\text\{\s*\2\s*\}/g, '$$$1\\text{ $2}$');
  out = out.replace(/([A-Za-z])(\d)\s*\1\^\2\b/g, '$$$1^$2$');

  // 2) Duplicate LaTeX right after its own rendered plain-text twin inside same line:
  // e.g. "Q/A Q/A" when copied from KaTeX mathml+html spans
  out = out.replace(/(\$\$[^$]+\$\$)\s*\1/g, '$1');
  out = out.replace(/(\$[^$\n]+\$)\s*\1/g, '$1');

  // 3) Multi-line KaTeX copy artifact: line of plain symbols followed immediately by identical LaTeX line
  const lines = out.split('\n');
  const cleanedLines = [];
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i].trim();
    const next = (lines[i + 1] || '').trim();
    if (
      cur &&
      next &&
      !cur.includes('\\') &&
      /\\(?:frac|Delta|mu|cdot|times|sqrt|sum|int|text|mathrm)/.test(next)
    ) {
      // Compare stripped alphanumeric skeleton
      const skelCur = cur.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const skelNext = next
        .replace(/\\[a-zA-Z]+/g, '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toLowerCase();
      if (skelCur.length >= 2 && skelCur === skelNext) {
        // Drop the visual twin line, keep the LaTeX line
        continue;
      }
    }
    cleanedLines.push(lines[i]);
  }
  return cleanedLines.join('\n');
}

/**
 * Repair broken multi-line formulas copied from ChatGPT/PDF:
 * e.g. "Q\n/\nA" -> "$Q/A$"
 * e.g. "\Delta P\n/\nL" -> "$\Delta P / L$"
 * e.g. "ΔP\n/\nL" -> "$\Delta P / L$"
 */
function repairBrokenMultilineFormulas(text) {
  let out = text;

  // Match 3-line broken fraction: "<expr>\n/\n<expr>" where numerator & denominator are short formula tokens
  out = out.replace(
    /(^|\n)[ \t]*((?:\\Delta\s*)?[A-Za-zΔμρσλθηθφψω][A-Za-z0-9_^{}\\ \t·⋅×*-]{0,24})[ \t]*\n[ \t]*\/[ \t]*\n[ \t]*((?:\\Delta\s*)?[A-Za-zΔμρσλθηθφψω0-9][A-Za-z0-9_^{}\\ \t·⋅×*-]{0,24})[ \t]*(?=\n|$)/g,
    (match, lead, num, den) => {
      const n = num.trim().replace(/Δ/g, '\\Delta ').replace(/μ/g, '\\mu ').replace(/·/g, '\\cdot ');
      const d = den.trim().replace(/Δ/g, '\\Delta ').replace(/μ/g, '\\mu ').replace(/·/g, '\\cdot ');
      return `${lead}$${n}/${d}$`;
    }
  );

  // Match broken operator line: "k =\n\frac{...}{...}" -> "$$k = \frac{...}{...}$$"
  out = out.replace(
    /(^|\n)[ \t]*([A-Za-z][A-Za-z0-9_{}]{0,12}\s*=)[ \t]*\n[ \t]*(\\(?:d|t|c)?frac\{[^\n]+\})[ \t]*(?=\n|$)/g,
    '$1$$$$$2 $3$$$$'
  );

  return out;
}

/**
 * Wrap bare LaTeX commands outside math delimiters in $...$ so classifier & OMML engine process them.
 */
function repairBareLatex(text) {
  return protectMath(text, (prose) => {
    let out = wrapBareFractions(prose);

    // Bare scientific notation: "2.485 \times 10^{-2}" or "\times 10^{-2}"
    out = out.replace(
      /(?<!\$)(\b\d+(?:\.\d+)?\s*)?\\times\s*10\^\{?-?\d+\}?(?!\$)/g,
      (m) => `$${m.trim()}$`
    );

    // Bare "\Delta P / L" or "\Delta P"
    out = out.replace(
      /(?<!\$)\\(?:Delta|Gamma|Lambda|Sigma|Omega|alpha|beta|gamma|delta|mu|rho|sigma|tau|lambda|theta|phi|psi|eta|pi)\s*[A-Za-z0-9_{}]*(?:\s*\/\s*[A-Za-z0-9_{}\\]+)?(?!\$)/g,
      (m) => `$${m.trim()}$`
    );

    // Bare subscripted variable with braces like k_{abs} outside math
    out = out.replace(
      /(?<!\$)\b([A-Za-z])_\{([A-Za-z0-9,+\-]+)\}(?!\$)/g,
      '$$$1_{$2}$'
    );

    return out;
  });
}

/**
 * Clean AI source badges & inline citation clutter.
 * Examples:
 * - "EXP4 Lab Manual MS.pdf + 4"
 * - "Lecture_03.pdf + 2", "dosya.pdf", "Rapor.docx + 1"
 * - "[1, 2]", "[1]", "[2, 4, 6]" (when not followed by '(' markdown link)
 * - "【12†source】"
 */
export function cleanSourceBadges(text) {
  let removedCount = 0;
  let out = text;

  // 1) OpenAI/ChatGPT file citation pills: "EXP4 Lab Manual MS.pdf + 4" or "report.pdf"
  // Match multi-word or single-word filenames ending with document extensions, optionally followed by " + N"
  const fileBadgeRe = /(?:^|(?<=[\s.(,;:\-—]))(?:[A-Za-z0-9ÇĞİÖŞÜçğıöşü_]+(?:[ ._-][A-Za-z0-9ÇĞİÖŞÜçğıöşü_]+){0,6}\.(?:pdf|docx?|pptx?|xlsx?|txt|md|csv)(?:\s*\+\s*\d+)?)(?=$|[\s.,;:)!?\]])/gi;
  out = out.replace(fileBadgeRe, () => {
    removedCount++;
    return '';
  });

  // 2) OpenAI bracketed source markers: 【4:0†source】
  out = out.replace(/【[^】]+】/g, () => {
    removedCount++;
    return '';
  });

  // 3) Numeric citation brackets: [1], [1, 2], [1-3], [2, 5, 8] (NOT markdown links [1](url))
  out = out.replace(/\s*\[(\d+(?:\s*[,–-]\s*\d+)*)\](?!\()/g, () => {
    removedCount++;
    return '';
  });

  // 4) Clean trailing/double spaces left behind by badge removal (preserve line breaks)
  out = out.replace(/[ \t]{2,}/g, ' ');
  out = out.replace(/[ \t]+([.,;:!?])/g, '$1');
  out = out.replace(/[ \t]+$/gm, '');

  return { text: out, removedCount };
}

/**
 * Main sanitizer pipeline.
 */
export function sanitizeText(rawText, options = {}) {
  const { cleanSources = true } = options;
  const stats = {
    invisibleRemoved: 0,
    nbspNormalized: 0,
    delimitersNormalized: 0,
    sourcesCleaned: 0
  };

  let text = String(rawText ?? '');
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // 1) Invisible characters
  text = text.replace(INVISIBLE_RE, () => {
    stats.invisibleRemoved++;
    return '';
  });

  // 2) NBSP -> regular space & raw HTML dash entities
  text = text.replace(/\u00A0/g, () => {
    stats.nbspNormalized++;
    return ' ';
  });
  text = text
    .replace(/&mdash;|&#8212;|&#x2014;/gi, '—')
    .replace(/&ndash;|&#8211;|&#x2013;/gi, '–');

  // 3) Protect code blocks/spans during math & citation repairs
  text = protectCode(text, (body) => {
    let work = body;

    // Normalize \[ ... \] -> $$ ... $$
    work = work.replace(/\\\[([\s\S]+?)\\\]/g, (_, inner) => {
      stats.delimitersNormalized++;
      return `$$${inner.trim()}$$`;
    });

    // Normalize \( ... \) -> $ ... $
    work = work.replace(/\\\(([\s\S]+?)\\\)/g, (_, inner) => {
      stats.delimitersNormalized++;
      return `$${inner.trim()}$`;
    });

    // Repair KaTeX / DOM copy-paste twins
    work = repairKatexTwins(work);

    // Repair broken multi-line formulas (Q\n/\nA)
    work = repairBrokenMultilineFormulas(work);

    // Repair bare undelimited LaTeX commands
    work = repairBareLatex(work);

    // Clean AI source badges
    if (cleanSources) {
      const srcRes = cleanSourceBadges(work);
      work = srcRes.text;
      stats.sourcesCleaned += srcRes.removedCount;
    }

    return work;
  });

  // Collapse 3+ consecutive blank lines to 2
  text = text.replace(/\n{3,}/g, '\n\n').trim();

  return { text, stats };
}

/**
 * Extract clean Markdown (preserving headings, bold/italic, sup/sub, lists, tables,
 * blockquotes, code blocks, and KaTeX LaTeX annotations) from Sohbet Okulu card HTML.
 */
export function htmlToStructuredMarkdown(html) {
  const raw = String(html ?? '');
  if (!raw.trim()) return '';

  // Browser DOM path (accurate for nested HTML & KaTeX)
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(`<div>${raw}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return '';
    return domNodeToMarkdown(root).replace(/\n{3,}/g, '\n\n').trim();
  }

  // Fallback regex converter for Node/headless without DOMParser
  return raw
    .replace(/<span[^>]*class="[^"]*katex[^"]*"[^>]*>[\s\S]*?<annotation[^>]*encoding="application\/x-tex"[^>]*>([\s\S]*?)<\/annotation>[\s\S]*?<\/span>/gi, (_, tex) => `$${tex.trim()}$`)
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<sup[^>]*>([\s\S]*?)<\/sup>/gi, '^($1)')
    .replace(/<sub[^>]*>([\s\S]*?)<\/sub>/gi, '_($1)')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .trim();
}

function domNodeToMarkdown(node) {
  if (!node) return '';
  if (node.nodeType === 3) {
    return node.nodeValue || '';
  }
  if (node.nodeType !== 1) return '';

  const tag = node.tagName.toLowerCase();

  // KaTeX rendered span -> extract clean LaTeX from <annotation encoding="application/x-tex">
  if (node.classList?.contains('katex-display')) {
    const ann = node.querySelector('annotation[encoding="application/x-tex"]');
    if (ann) return `\n\n$$${ann.textContent.trim()}$$\n\n`;
  }
  if (node.classList?.contains('katex')) {
    const ann = node.querySelector('annotation[encoding="application/x-tex"]');
    if (ann) return `$${ann.textContent.trim()}$`;
  }
  // Skip invisible UI widgets inside cards (buttons, inline pin badges, etc.)
  if (node.classList?.contains('katex-html') || tag === 'button' || tag === 'script' || tag === 'style') {
    return '';
  }

  const childrenMd = () => Array.from(node.childNodes).map(domNodeToMarkdown).join('');

  switch (tag) {
    case 'h1': return `\n\n# ${childrenMd().trim()}\n\n`;
    case 'h2': return `\n\n## ${childrenMd().trim()}\n\n`;
    case 'h3': return `\n\n### ${childrenMd().trim()}\n\n`;
    case 'h4':
    case 'h5':
    case 'h6': return `\n\n### ${childrenMd().trim()}\n\n`;
    case 'p': {
      const inner = childrenMd().trim();
      return inner ? `\n\n${inner}\n\n` : '';
    }
    case 'br': return '\n';
    case 'hr': return '\n\n---\n\n';
    case 'strong':
    case 'b': {
      const t = childrenMd();
      return t.trim() ? `**${t}**` : '';
    }
    case 'em':
    case 'i': {
      const t = childrenMd();
      return t.trim() ? `*${t}*` : '';
    }
    case 'sup': {
      const t = childrenMd().trim();
      return t ? `<sup>${t}</sup>` : '';
    }
    case 'sub': {
      const t = childrenMd().trim();
      return t ? `<sub>${t}</sub>` : '';
    }
    case 'code': {
      if (node.parentElement?.tagName.toLowerCase() === 'pre') {
        return node.textContent || '';
      }
      return `\`${node.textContent || ''}\``;
    }
    case 'pre': {
      const code = node.textContent || '';
      return `\n\n\`\`\`\n${code.replace(/\n$/, '')}\n\`\`\`\n\n`;
    }
    case 'blockquote': {
      const lines = childrenMd().trim().split('\n').map(l => `> ${l}`).join('\n');
      return `\n\n${lines}\n\n`;
    }
    case 'ul': {
      const items = Array.from(node.children)
        .filter(c => c.tagName.toLowerCase() === 'li')
        .map(li => `- ${domNodeToMarkdown(li).replace(/\n+/g, ' ').trim()}`);
      return `\n\n${items.join('\n')}\n\n`;
    }
    case 'ol': {
      const items = Array.from(node.children)
        .filter(c => c.tagName.toLowerCase() === 'li')
        .map((li, idx) => `${idx + 1}. ${domNodeToMarkdown(li).replace(/\n+/g, ' ').trim()}`);
      return `\n\n${items.join('\n')}\n\n`;
    }
    case 'table': {
      const rows = Array.from(node.querySelectorAll('tr')).map(tr =>
        Array.from(tr.children)
          .filter(c => c.tagName.toLowerCase() === 'th' || c.tagName.toLowerCase() === 'td')
          .map(cell => domNodeToMarkdown(cell).replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim())
      ).filter(r => r.length > 0);
      if (!rows.length) return '';
      const colCount = Math.max(...rows.map(r => r.length));
      const padRow = (r) => {
        const copy = r.slice();
        while (copy.length < colCount) copy.push('');
        return `| ${copy.join(' | ')} |`;
      };
      const header = padRow(rows[0]);
      const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
      const body = rows.slice(1).map(padRow).join('\n');
      return `\n\n${header}\n${sep}${body ? '\n' + body : ''}\n\n`;
    }
    case 'div': {
      const inner = childrenMd().trim();
      return inner ? `\n${inner}\n` : '';
    }
    default:
      return childrenMd();
  }
}

/**
 * Extract combined Markdown from a Sohbet Okulu note object (all blocks or selected block IDs).
 */
export function extractNoteMarkdown(note, { selectedBlockIds = null, includePremises = true, includeSideNotes = true } = {}) {
  if (!note) return '';
  const parts = [];
  if (note.title) {
    parts.push(`# ${note.title}`);
  }
  const blocks = Array.isArray(note.blocks) ? note.blocks : [];
  const filtered = selectedBlockIds && selectedBlockIds.size
    ? blocks.filter(b => selectedBlockIds.has(b.id))
    : blocks;

  for (const blk of filtered) {
    if (includePremises && Array.isArray(blk.premises) && blk.premises.length) {
      for (const pr of blk.premises) {
        const md = htmlToStructuredMarkdown(pr.html);
        if (md) parts.push(`> **Öncül:** ${md}`);
      }
    }
    const bodyMd = htmlToStructuredMarkdown(blk.html);
    if (bodyMd) parts.push(bodyMd);

    if (includeSideNotes && Array.isArray(blk.sideNotes) && blk.sideNotes.length) {
      for (const sn of blk.sideNotes) {
        const md = htmlToStructuredMarkdown(sn.html);
        if (md) parts.push(`> *Yan Not:* ${md}`);
      }
    }
  }
  return parts.join('\n\n').trim();
}
