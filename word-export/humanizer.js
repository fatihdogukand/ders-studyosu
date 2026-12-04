/**
 * Humanizer & Numeric Integrity Lock Module
 * - Em-dash (—) cleanup: "smart" (context-aware ", " or ": "), "comma", "hyphen", "off"
 * - En-dash ranges (2020–2025 -> 2020-2025), curly quotes, ellipsis (… -> ...)
 * - Optional simplification of excessive bolding on list item headers
 * - Optional filtering of unnecessary parenthetical English translations of basic words
 * - Numeric Integrity Lock: compares all numeric tokens before & after transformation
 */

const BASIC_EN_PARENS_SET = new Set([
  'diameter', 'length', 'width', 'height', 'depth', 'area', 'volume', 'mass', 'weight',
  'temperature', 'pressure', 'viscosity', 'permeability', 'porosity', 'density',
  'flow rate', 'velocity', 'speed', 'time', 'distance', 'force', 'energy', 'power',
  'minor errors', 'errors', 'error', 'mistake', 'mistakes', 'experimental error',
  'result', 'results', 'conclusion', 'summary', 'introduction', 'method', 'methods',
  'procedure', 'discussion', 'analysis', 'average', 'mean', 'sample', 'samples',
  'data', 'table', 'figure', 'graph', 'slope', 'intercept', 'constant', 'variable',
  'water', 'fluid', 'liquid', 'gas', 'solid', 'core', 'rock', 'sand', 'oil',
  'environmental effects', 'surface', 'cross-sectional area', 'linear', 'nonlinear',
  'increase', 'decrease', 'change', 'difference', 'ratio', 'value', 'values',
  'high', 'low', 'small', 'large', 'true', 'false', 'positive', 'negative',
  'note', 'example', 'important', 'warning', 'step', 'steps'
]);

/**
 * Protect code blocks, inline code, and math expressions ($...$, $$...$$) from prose humanization.
 */
function protectNonProse(text, fn) {
  const slots = [];
  const hold = (m) => {
    const id = slots.length;
    slots.push(m);
    return `\uE010PROT_${id}\uE011`;
  };
  let work = text.replace(/```[\s\S]*?```/g, hold);
  work = work.replace(/`[^`\n]+`/g, hold);
  work = work.replace(/\$\$[\s\S]+?\$\$/g, hold);
  work = work.replace(/(?<!\\)\$(?!\$)(?:\\\$|[^$\n])+?(?<!\\)\$/g, hold);
  work = fn(work);
  return work.replace(/\uE010PROT_(\d+)\uE011/g, (_, idx) => slots[Number(idx)]);
}

/**
 * Clean em-dashes (U+2014) according to selected mode.
 */
function cleanEmDashes(text, mode) {
  if (mode === 'off') return { text, count: 0 };
  let count = 0;
  let out = text;

  if (mode === 'smart') {
    // 1) Paired parenthetical em-dashes on the same line: "A — ara cümle — B" -> "A, ara cümle, B"
    out = out.replace(/[ \t]*—[ \t]*([^—\n]+?)[ \t]*—[ \t]*/g, (_, inner) => {
      count += 2;
      return `, ${inner.trim()}, `;
    });

    // 2) Single remaining em-dashes: context-aware ": " (after title/label/colon-like intro) vs ", " (clause continuation)
    out = out.replace(/([^\n—]*?)[ \t]*—[ \t]*([^\n—]+)/g, (match, left, right) => {
      count += 1;
      const trimmedLeft = left.trimEnd();
      const trimmedRight = right.trimStart();
      // If left side is short heading/term (<= 38 chars and no comma/period) or ends with bold, use ": "
      const wordsLeft = trimmedLeft.replace(/[*_`#>-]/g, '').trim().split(/\s+/).filter(Boolean).length;
      const useColon = (wordsLeft <= 4 && !/[.,;!?]$/.test(trimmedLeft)) || /\*\*$/.test(trimmedLeft);
      const sep = useColon ? ': ' : ', ';
      return `${trimmedLeft}${sep}${trimmedRight}`;
    });

    // 3) Any leftover standalone em-dash (e.g. start/end of line)
    out = out.replace(/—/g, () => {
      count += 1;
      return ', ';
    });
  } else if (mode === 'comma') {
    out = out.replace(/[ \t]*—[ \t]*/g, () => {
      count += 1;
      return ', ';
    });
  } else if (mode === 'hyphen') {
    out = out.replace(/[ \t]*—[ \t]*/g, () => {
      count += 1;
      return ' - ';
    });
  }

  // Tidy accidental double punctuation like ", ," or ", ."
  out = out.replace(/,\s*,/g, ',');
  out = out.replace(/,\s*([.!?])/g, '$1');
  out = out.replace(/[ \t]{2,}/g, ' ');

  return { text: out, count };
}

/**
 * Standardize en-dash ranges, curly quotes, and ellipsis.
 */
function normalizePunctuation(text) {
  let count = 0;
  let out = text;

  // En-dash numeric/date ranges: 2020–2025 -> 2020-2025
  out = out.replace(/(\d)\s*–\s*(\d)/g, (_, a, b) => {
    count++;
    return `${a}-${b}`;
  });
  // Remaining en-dashes -> hyphen
  out = out.replace(/–/g, () => {
    count++;
    return '-';
  });
  // Curly double quotes -> straight
  out = out.replace(/[“”„‟]/g, () => {
    count++;
    return '"';
  });
  // Curly single quotes/apostrophes -> straight
  out = out.replace(/[‘’‚‛]/g, () => {
    count++;
    return "'";
  });
  // Horizontal ellipsis -> three dots
  out = out.replace(/…/g, () => {
    count++;
    return '...';
  });

  return { text: out, count };
}

/**
 * Simplify AI's excessive bold list headers: "- **Başlık:** metin" -> "- Başlık: metin"
 */
function simplifyListItemBolding(text) {
  let count = 0;
  const out = text.replace(/^([ \t]*(?:[-*+]|\d+\.)[ \t]+)\*\*([^*\n]{2,60}:?)\*\*([ \t]*:?)/gm, (m, bullet, head, afterColon) => {
    count++;
    return `${bullet}${head}${afterColon}`;
  });
  return { text: out, count };
}

/**
 * Strip unnecessary parenthetical English translations of basic words.
 * Example: "çap (diameter)" -> "çap", "küçük hatalar (minor errors)" -> "küçük hatalar"
 */
function stripBasicEnglishParens(text) {
  let count = 0;
  const out = text.replace(/[ \t]*\(([A-Za-z][A-Za-z -]{1,30})\)/g, (match, inner) => {
    const key = inner.trim().toLowerCase();
    if (BASIC_EN_PARENS_SET.has(key)) {
      count++;
      return '';
    }
    return match;
  });
  return { text: out.replace(/[ \t]+([.,;:!?])/g, '$1'), count };
}

/**
 * Extract all numeric tokens from text (integers and decimals, normalized).
 * Used for Numeric Integrity Lock verification.
 */
export function extractNumbers(text) {
  const str = String(text ?? '');
  // Match decimals and integers (not inside XML tag attributes or hex entities if plain text)
  const matches = str.match(/\d+(?:\.\d+)?/g);
  return matches ? matches : [];
}

/**
 * Compare multiset of numbers before and after processing.
 * Returns { ok, beforeCount, afterCount, missing, added }.
 */
export function verifyNumericIntegrity(beforeText, afterText) {
  const beforeNums = extractNumbers(beforeText);
  const afterNums = extractNumbers(afterText);

  const countMap = (arr) => {
    const m = new Map();
    for (const n of arr) {
      m.set(n, (m.get(n) || 0) + 1);
    }
    return m;
  };

  const bMap = countMap(beforeNums);
  const aMap = countMap(afterNums);

  const missing = [];
  const added = [];

  for (const [num, cnt] of bMap.entries()) {
    const afterCnt = aMap.get(num) || 0;
    if (afterCnt < cnt) {
      for (let i = 0; i < cnt - afterCnt; i++) missing.push(num);
    }
  }
  for (const [num, cnt] of aMap.entries()) {
    const beforeCnt = bMap.get(num) || 0;
    if (beforeCnt < cnt) {
      for (let i = 0; i < cnt - beforeCnt; i++) added.push(num);
    }
  }

  return {
    ok: missing.length === 0,
    beforeCount: beforeNums.length,
    afterCount: afterNums.length,
    missing,
    added
  };
}

/**
 * Main humanizer entry point.
 */
export function humanizeText(inputText, config = {}) {
  const {
    emDashMode = 'smart',
    normalizePunctuation: doNormPunct = true,
    simplifyListBold = false,
    stripBasicEnParens = false
  } = config;

  const stats = {
    emDashesCleaned: 0,
    punctuationNormalized: 0,
    listBoldSimplified: 0,
    enParensRemoved: 0
  };

  const result = protectNonProse(String(inputText ?? ''), (prose) => {
    let work = prose;

    const emRes = cleanEmDashes(work, emDashMode);
    work = emRes.text;
    stats.emDashesCleaned += emRes.count;

    if (doNormPunct) {
      const pRes = normalizePunctuation(work);
      work = pRes.text;
      stats.punctuationNormalized += pRes.count;
    }

    if (simplifyListBold) {
      const lbRes = simplifyListItemBolding(work);
      work = lbRes.text;
      stats.listBoldSimplified += lbRes.count;
    }

    if (stripBasicEnParens) {
      const enRes = stripBasicEnglishParens(work);
      work = enRes.text;
      stats.enParensRemoved += enRes.count;
    }

    return work;
  });

  const numericCheck = verifyNumericIntegrity(inputText, result);

  return {
    text: result,
    stats,
    numericCheck
  };
}

export default humanizeText;
