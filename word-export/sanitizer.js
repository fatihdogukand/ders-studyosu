/**
 * Deep Sanitizer Module
 * - Removes invisible characters ([\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD])
 * - Normalizes special/non-breaking spaces ([\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]) -> \u0020
 * - Converts raw Unicode superscripts (¹²³, U+2070-207F; NEVER ° U+00B0) & subscripts (U+2080-209F)
 *   plus plain-text caret notations (10^-2, 10^{-2}, R^2, cm^2, m^3) into native <sup>/<sub>
 * - Normalizes LaTeX delimiters (\(...\) -> $...$, \[...\] -> $$...$$)
 * - Repairs KaTeX/DOM copy-paste duplicate twins, broken multi-line formulas (Q\n/\nA),
 *   standalone display equation lines, and bare/undelimited LaTeX commands
 * - Cleans AI source badges (EXP4 Lab Manual MS.pdf + 4, [1, 2], dosya.pdf tags)
 * - Provides scanRawTextArtifacts() for instant paste-time detection banners
 * - Extracts structured Markdown from Sohbet Okulu HTML note cards (including KaTeX annotations)
 */

export const INVISIBLE_CHAR_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g;
export const SPECIAL_SPACE_RE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;

// Raw Unicode superscripts (Latin-1 ¹²³ + U+2070-207F). U+00B0 (°) is STRICTLY excluded!
export const UNICODE_SUP_MAP = {
  '\u00B9': '1',
  '\u00B2': '2',
  '\u00B3': '3',
  '\u2070': '0',
  '\u2071': 'i',
  '\u2074': '4',
  '\u2075': '5',
  '\u2076': '6',
  '\u2077': '7',
  '\u2078': '8',
  '\u2079': '9',
  '\u207A': '+',
  '\u207B': '-',
  '\u207C': '=',
  '\u207D': '(',
  '\u207E': ')',
  '\u207F': 'n'
};

// Raw Unicode subscripts (U+2080-209F)
export const UNICODE_SUB_MAP = {
  '\u2080': '0',
  '\u2081': '1',
  '\u2082': '2',
  '\u2083': '3',
  '\u2084': '4',
  '\u2085': '5',
  '\u2086': '6',
  '\u2087': '7',
  '\u2088': '8',
  '\u2089': '9',
  '\u208A': '+',
  '\u208B': '-',
  '\u208C': '=',
  '\u208D': '(',
  '\u208E': ')',
  '\u2090': 'a',
  '\u2091': 'e',
  '\u2092': 'o',
  '\u2093': 'x',
  '\u2094': 'ə',
  '\u2095': 'h',
  '\u2096': 'k',
  '\u2097': 'l',
  '\u2098': 'm',
  '\u2099': 'n',
  '\u209A': 'p',
  '\u209B': 's',
  '\u209C': 't'
};

export const UNICODE_SUP_SEQ_RE = /[\u00B9\u00B2\u00B3\u2070-\u207F]+/g;
export const UNICODE_SUB_SEQ_RE = /[\u2080-\u209F]+/g;

export function decodeUnicodeSuperscript(seq) {
  let out = '';
  for (const ch of String(seq)) {
    out += UNICODE_SUP_MAP[ch] ?? ch;
  }
  return out;
}

export function decodeUnicodeSubscript(seq) {
  let out = '';
  for (const ch of String(seq)) {
    out += UNICODE_SUB_MAP[ch] ?? ch;
  }
  return out;
}

/**
 * Scan raw pasted text before transformation to report detected invisible chars & AI artifacts.
 */
export function scanRawTextArtifacts(rawText) {
  const s = String(rawText ?? '');
  const invisibleCodes = new Map();
  let invisibleCount = 0;
  for (const m of s.matchAll(INVISIBLE_CHAR_RE)) {
    invisibleCount++;
    const code = 'U+' + m[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, '0');
    invisibleCodes.set(code, (invisibleCodes.get(code) || 0) + 1);
  }

  const specialSpaces = (s.match(SPECIAL_SPACE_RE) || []).length;
  const unicodeSups = (s.match(/[\u00B9\u00B2\u00B3\u2070-\u207F]/g) || []).length;
  const unicodeSubs = (s.match(/[\u2080-\u209F]/g) || []).length;
  const longDashes = (s.match(/[\u2014\u2015\u2012\u2E3A\u2E3B\uFE58]/g) || []).length;
  const enDashes = (s.match(/\u2013/g) || []).length;
  const smartPunct = (s.match(/[\u201C\u201D\u201E\u201F\u2018\u2019\u201A\u201B\u2026]/g) || []).length;
  const timesCount = (s.match(/\u00D7/g) || []).length;
  const minusCount = (s.match(/\u2212/g) || []).length;
  const plainCarets = (s.match(/(?:10|[A-Za-z]{1,4})\^\{?[+-]?\d+\}?/g) || []).length;

  const parts = [];
  if (invisibleCount > 0) {
    const topCodes = [...invisibleCodes.entries()].slice(0, 2).map(([c, n]) => `${n} gizli ${c}`).join(', ');
    parts.push(topCodes);
  }
  if (specialSpaces > 0) parts.push(`${specialSpaces} özel boşluk`);
  if (unicodeSups + unicodeSubs > 0) parts.push(`${unicodeSups + unicodeSubs} Unicode üs/alt`);
  if (longDashes > 0) parts.push(`${longDashes} uzun tire`);
  if (enDashes > 0) parts.push(`${enDashes} orta tire`);
  if (smartPunct > 0) parts.push(`${smartPunct} akıllı tırnak/üç nokta`);
  if (timesCount > 0) parts.push(`${timesCount} çarpı (×)`);
  if (minusCount > 0) parts.push(`${minusCount} Unicode eksi (−)`);
  if (plainCarets > 0) parts.push(`${plainCarets} düz üs (^)`);

  const total = invisibleCount + specialSpaces + unicodeSups + unicodeSubs + longDashes + enDashes + smartPunct + timesCount + minusCount;
  const summary = parts.length
    ? `Yapıştırılan metinde ${parts.join(', ')} yakalandı ve temizleniyor.`
    : '';

  return {
    total,
    invisibleCount,
    invisibleCodes: Object.fromEntries(invisibleCodes),
    specialSpaces,
    unicodeSups,
    unicodeSubs,
    longDashes,
    enDashes,
    smartPunct,
    timesCount,
    minusCount,
    plainCarets,
    summary
  };
}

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
 * Wrap bare \frac{...}{...} commands outside math delimiters in $...$.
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
 */
function repairKatexTwins(text) {
  let out = text;

  out = out.replace(/ΔP\s*\\Delta\s*P/g, '$\\Delta P$');
  out = out.replace(/(\d+(?:\.\d+)?)\s*(cm|mm|m|kg|g|mL|L|cP|mD|Pa|kPa|MPa|atm|bar|K|s|Hz|%)\s*\1\\text\{\s*\2\s*\}/g, '$$$1\\text{ $2}$');
  out = out.replace(/([A-Za-z])(\d)\s*\1\^\2\b/g, '$$$1^$2$');

  out = out.replace(/(\$\$[^$]+\$\$)\s*\1/g, '$1');
  out = out.replace(/(\$[^$\n]+\$)\s*\1/g, '$1');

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
      const skelCur = cur.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const skelNext = next
        .replace(/\\[a-zA-Z]+/g, '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toLowerCase();
      if (skelCur.length >= 2 && skelCur === skelNext) {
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
 */
function repairBrokenMultilineFormulas(text) {
  let out = text;

  out = out.replace(
    /(^|\n)[ \t]*((?:\\Delta\s*)?[A-Za-zΔμρσλθηθφψω][A-Za-z0-9_^{}\\ \t·⋅×*-]{0,24})[ \t]*\n[ \t]*\/[ \t]*\n[ \t]*((?:\\Delta\s*)?[A-Za-zΔμρσλθηθφψω0-9][A-Za-z0-9_^{}\\ \t·⋅×*-]{0,24})[ \t]*(?=\n|$)/g,
    (match, lead, num, den) => {
      const n = num.trim().replace(/Δ/g, '\\Delta ').replace(/μ/g, '\\mu ').replace(/·/g, '\\cdot ');
      const d = den.trim().replace(/Δ/g, '\\Delta ').replace(/μ/g, '\\mu ').replace(/·/g, '\\cdot ');
      return `${lead}$${n}/${d}$`;
    }
  );

  out = out.replace(
    /(^|\n)[ \t]*([A-Za-z][A-Za-z0-9_{}]{0,12}\s*=)[ \t]*\n[ \t]*(\\(?:d|t|c)?frac\{[^\n]+\})[ \t]*(?=\n|$)/g,
    '$1$$$$$2 $3$$$$'
  );

  return out;
}

/**
 * Promote standalone pure-equation lines (without $$/$) into display math $$...$$.
 * Example: standalone line `k = \frac{Q \cdot \mu \cdot L}{A \cdot \Delta P}` -> `$$k = \frac{...}{...}$$`
 */
function promoteStandaloneMathLines(text) {
  return text.split('\n').map(line => {
    const t = line.trim();
    if (!t || t.includes('$') || /^[-*+>#|`\d]/.test(t)) return line;
    // Standalone equation line must contain '=' and a strong LaTeX math command, and no long prose words
    if (
      /=/.test(t) &&
      /\\(?:frac|dfrac|tfrac|sqrt|sum|int|prod|Delta|partial|nabla|lim)\b/.test(t) &&
      !/[a-zA-ZÇĞİÖŞÜçğıöşü]{5,}\s+[a-zA-ZÇĞİÖŞÜçğıöşü]{5,}/.test(t.replace(/\\[a-zA-Z]+/g, '').replace(/\\text\{[^{}]*\}/g, ''))
    ) {
      return `$$${t}$$`;
    }
    return line;
  }).join('\n');
}

/**
 * Wrap bare LaTeX commands outside math delimiters in $...$ so classifier & OMML engine process them.
 */
function repairBareLatex(text) {
  // Pass 1: Promote standalone pure-equation lines outside existing math delimiters
  const promoted = protectMath(text, (prose) => promoteStandaloneMathLines(prose));

  // Pass 2: Wrap inline bare LaTeX commands outside all math delimiters (including newly promoted $$...$$)
  return protectMath(promoted, (innerProse) => {
    let w = wrapBareFractions(innerProse);

    // Bare scientific notation: "2.485 \times 10^{-2}" or "\times 10^{-2}"
    w = w.replace(
      /(?<!\$)(\b\d+(?:\.\d+)?\s*)?\\times\s*10\^\{?-?\d+\}?(?!\$)/g,
      (m) => `$${m.trim()}$`
    );

    // Bare "\Delta P / L" or "\Delta P"
    w = w.replace(
      /(?<!\$)\\(?:Delta|Gamma|Lambda|Sigma|Omega|alpha|beta|gamma|delta|mu|rho|sigma|tau|lambda|theta|phi|psi|eta|pi)\s*[A-Za-z0-9_{}]*(?:\s*\/\s*[A-Za-z0-9_{}\\]+)?(?!\$)/g,
      (m) => `$${m.trim()}$`
    );

    // Bare subscripted variable with braces like k_{abs} outside math
    w = w.replace(
      /(?<!\$)\b([A-Za-z])_\{([A-Za-z0-9,+\-]+)\}(?!\$)/g,
      '$$$1_{$2}$'
    );

    return w;
  });
}

/**
 * Convert raw Unicode superscripts/subscripts & plain-text caret notations outside math/code
 * into native <sup>...</sup> and <sub>...</sub> tags.
 * Strictly preserves U+00B0 (°) degree sign!
 */
export function normalizeScriptsInProse(text, { convertUnicodeScripts = true, convertPlainCarets = true } = {}) {
  let unicodeConverted = 0;
  let caretsConverted = 0;

  const out = protectMath(text, (prose) => {
    let w = prose;

    if (convertUnicodeScripts) {
      w = w.replace(UNICODE_SUP_SEQ_RE, (seq) => {
        unicodeConverted += seq.length;
        return `<sup>${decodeUnicodeSuperscript(seq)}</sup>`;
      });
      w = w.replace(UNICODE_SUB_SEQ_RE, (seq) => {
        unicodeConverted += seq.length;
        return `<sub>${decodeUnicodeSubscript(seq)}</sub>`;
      });
    }

    if (convertPlainCarets) {
      // 1) Scientific powers of 10: 10^-2, 10^{-2}, 10^+6, 10^{3}
      w = w.replace(/\b10\^\{([+-]?\d+)\}/g, (_, exp) => {
        caretsConverted++;
        return `10<sup>${exp}</sup>`;
      });
      w = w.replace(/\b10\^([+-]?\d+)\b/g, (_, exp) => {
        caretsConverted++;
        return `10<sup>${exp}</sup>`;
      });

      // 2) Coefficients & units with caret: R^2, r^2, cm^2, cm^3, m^2, m^3, mm^2, s^-1, m/s^2, g/cm^3, x^{2}
      w = w.replace(
        /\b(cm|mm|km|nm|m|s|min|h|g|kg|mol|L|mL|Pa|atm|bar|K|R|r|x|y|z|T|P|V)\^\{([+-]?\d+|[a-zA-Z])\}/g,
        (_, base, exp) => {
          caretsConverted++;
          return `${base}<sup>${exp}</sup>`;
        }
      );
      w = w.replace(
        /\b(cm|mm|km|nm|m|s|min|h|g|kg|mol|L|mL|Pa|atm|bar|K|R|r)\^([+-]?\d+)\b/g,
        (_, base, exp) => {
          caretsConverted++;
          return `${base}<sup>${exp}</sup>`;
        }
      );
    }

    return w;
  });

  return { text: out, unicodeConverted, caretsConverted };
}

/**
 * Clean AI source badges & inline citation clutter.
 */
export function cleanSourceBadges(text) {
  let removedCount = 0;
  let out = text;

  const fileBadgeRe = /(?:^|(?<=[\s.(,;:\-—]))(?:[A-Za-z0-9ÇĞİÖŞÜçğıöşü_]+(?:[ ._-][A-Za-z0-9ÇĞİÖŞÜçğıöşü_]+){0,6}\.(?:pdf|docx?|pptx?|xlsx?|txt|md|csv)(?:\s*\+\s*\d+)?)(?=$|[\s.,;:)!?\]])/gi;
  out = out.replace(fileBadgeRe, () => {
    removedCount++;
    return '';
  });

  out = out.replace(/【[^】]+】/g, () => {
    removedCount++;
    return '';
  });

  out = out.replace(/\s*\[(\d+(?:\s*[,–-]\s*\d+)*)\](?!\()/g, () => {
    removedCount++;
    return '';
  });

  out = out.replace(/[ \t]{2,}/g, ' ');
  out = out.replace(/[ \t]+([.,;:!?])/g, '$1');
  out = out.replace(/[ \t]+$/gm, '');

  return { text: out, removedCount };
}

/**
 * Main sanitizer pipeline.
 */
export function sanitizeText(rawText, options = {}) {
  const {
    cleanSources = true,
    convertUnicodeScripts = true,
    convertPlainCarets = true
  } = options;

  const stats = {
    invisibleRemoved: 0,
    nbspNormalized: 0,
    specialSpacesNormalized: 0,
    unicodeScriptsConverted: 0,
    plainCaretsConverted: 0,
    delimitersNormalized: 0,
    sourcesCleaned: 0
  };

  let text = String(rawText ?? '');
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // 1) Invisible characters (full zero-width, bidi, soft hyphen, word joiner range)
  text = text.replace(INVISIBLE_CHAR_RE, () => {
    stats.invisibleRemoved++;
    return '';
  });

  // 2) All special/non-breaking spaces -> regular ASCII space (\u0020)
  text = text.replace(SPECIAL_SPACE_RE, () => {
    stats.nbspNormalized++;
    stats.specialSpacesNormalized++;
    return ' ';
  });

  // Decode raw HTML dash & space entities if pasted from HTML source
  text = text
    .replace(/&mdash;|&#8212;|&#x2014;/gi, '—')
    .replace(/&ndash;|&#8211;|&#x2013;/gi, '–')
    .replace(/&nbsp;|&#160;|&#x0*a0;/gi, () => {
      stats.nbspNormalized++;
      stats.specialSpacesNormalized++;
      return ' ';
    });

  // 3) Protect code blocks/spans during math, script & citation repairs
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

    // Repair bare undelimited LaTeX commands & standalone equation lines
    work = repairBareLatex(work);

    // Convert raw Unicode sup/sub & plain caret notations in prose into native <sup>/<sub>
    const scriptRes = normalizeScriptsInProse(work, { convertUnicodeScripts, convertPlainCarets });
    work = scriptRes.text;
    stats.unicodeScriptsConverted += scriptRes.unicodeConverted;
    stats.plainCaretsConverted += scriptRes.caretsConverted;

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

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(`<div>${raw}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return '';
    return domNodeToMarkdown(root).replace(/\n{3,}/g, '\n\n').trim();
  }

  return raw
    .replace(/<span[^>]*class="[^"]*katex[^"]*"[^>]*>[\s\S]*?<annotation[^>]*encoding="application\/x-tex"[^>]*>([\s\S]*?)<\/annotation>[\s\S]*?<\/span>/gi, (_, tex) => `$${tex.trim()}$`)
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<sup[^>]*>([\s\S]*?)<\/sup>/gi, '<sup>$1</sup>')
    .replace(/<sub[^>]*>([\s\S]*?)<\/sub>/gi, '<sub>$1</sub>')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
    .replace(/<(?!\/?(?:sup|sub)\b)[^>]+>/gi, '')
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

  if (node.classList?.contains('katex-display')) {
    const ann = node.querySelector('annotation[encoding="application/x-tex"]');
    if (ann) return `\n\n$$${ann.textContent.trim()}$$\n\n`;
  }
  if (node.classList?.contains('katex')) {
    const ann = node.querySelector('annotation[encoding="application/x-tex"]');
    if (ann) return `$${ann.textContent.trim()}$`;
  }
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
