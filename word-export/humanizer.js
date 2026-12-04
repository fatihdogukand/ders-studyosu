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

// All Unicode long-dash lookalikes used by LLMs / PDFs / Word:
// U+2014 (— em dash), U+2015 (― horizontal bar), U+2012 (‒ figure dash),
// U+2E3A (⸺ two-em dash), U+2E3B (⸻ three-em dash), U+FE58 (﹘ small em dash)
const LONG_DASH_RE = /[\u2014\u2015\u2012\u2E3A\u2E3B\uFE58]/g;

/**
 * Count any surviving long-dash characters or spaced prose en-dashes in final text.
 */
export function countRemainingLongDashes(text) {
  const s = String(text ?? '');
  const m1 = s.match(/[\u2014\u2015\u2012\u2E3A\u2E3B\uFE58]/g) || [];
  const m2 = s.match(/(?<!\d)[ \t]+–[ \t]+(?!\d)/g) || [];
  return m1.length + m2.length;
}

/**
 * Clean all AI long dashes (—, ―, ‒, ⸺, ⸻, spaced en-dash " – ", spaced "--", prose " − ")
 * according to selected mode so zero teacher-detectable AI dashes remain.
 */
export function cleanEmDashes(text, mode) {
  if (mode === 'off') return { text, count: 0 };
  let count = 0;
  let out = text;

  // Normalize all long-dash variants & spaced prose dashes into canonical U+2014 first
  out = out.replace(LONG_DASH_RE, '—');
  // Spaced en-dash between words/clauses (e.g. "hata – etki – sonuç", NOT numeric range "2020–2025")
  out = out.replace(/(?<=[^\d\s])[ \t]+–[ \t]+(?=[^\d\s])/g, ' — ');
  // Spaced en-dash right after bold/paren/punctuation before word, or between word and number/formula
  out = out.replace(/[ \t]+–[ \t]+(?=[A-Za-zÇĞİÖŞÜçğıöşü*"'(\uE010])/g, ' — ');
  out = out.replace(/(?<=[A-Za-zÇĞİÖŞÜçğıöşü*)"'\uE011])[ \t]+–[ \t]+/g, ' — ');
  // Spaced double hyphen in prose (not markdown horizontal rule "---" or table "| --- |")
  out = out.replace(/(?<=[^\s|-])[ \t]+--[ \t]+(?=[^\s|-])/g, ' — ');
  // Spaced mathematical minus U+2212 misused as prose dash between words
  out = out.replace(/(?<=[A-Za-zÇĞİÖŞÜçğıöşü)\]])[ \t]+−[ \t]+(?=[A-Za-zÇĞİÖŞÜçğıöşü(\[])/g, ' — ');

  if (mode === 'smart') {
    // 0) Leading dash at line start -> standard bullet
    out = out.replace(/^([ \t]*)—[ \t]+/gm, (_, ind) => {
      count += 1;
      return `${ind}- `;
    });

    // 1) Paired parenthetical dashes on the same line (loop for multiple pairs):
    //    "A — ara cümle — B" -> "A, ara cümle, B"
    const pairRe = /[ \t]*—[ \t]*([^—\n]+?)[ \t]*—[ \t]*/;
    while (pairRe.test(out)) {
      out = out.replace(pairRe, (_, inner) => {
        count += 2;
        return `, ${inner.trim()}, `;
      });
    }

    // 2) Trailing dash at end of line -> remove cleanly
    out = out.replace(/[ \t]*—[ \t]*(?=\n|$)/g, () => {
      count += 1;
      return '';
    });

    // 3) Single remaining mid-line dashes: context-aware ": " vs ", "
    const singleRe = /([^\n—]+?)[ \t]*—[ \t]*([^\n—]+)/;
    while (singleRe.test(out)) {
      out = out.replace(singleRe, (match, left, right) => {
        count += 1;
        const trimmedLeft = left.trimEnd();
        const trimmedRight = right.trimStart();
        const cleanLeft = trimmedLeft.replace(/[*_`#>-]/g, '').trim();
        const wordsLeft = cleanLeft.split(/\s+/).filter(Boolean).length;
        const useColon =
          (wordsLeft > 0 && wordsLeft <= 5 && !/[.,;!?]$/.test(cleanLeft)) ||
          /\*\*$/.test(trimmedLeft);
        const sep = useColon ? ': ' : ', ';
        return `${trimmedLeft}${sep}${trimmedRight}`;
      });
    }

    // 4) Final defensive sweep: guarantee zero surviving U+2014
    out = out.replace(/—/g, () => {
      count += 1;
      return ', ';
    });
  } else if (mode === 'comma') {
    out = out.replace(/[ \t]*—[ \t]*/g, () => {
      count += 1;
      return ', ';
    });
  } else if (mode === 'colon') {
    out = out.replace(/[ \t]*—[ \t]*/g, () => {
      count += 1;
      return ': ';
    });
  } else if (mode === 'hyphen') {
    out = out.replace(/[ \t]*—[ \t]*/g, () => {
      count += 1;
      return ' - ';
    });
  }

  // Tidy accidental punctuation artifacts
  out = out.replace(/,\s*,/g, ',');
  out = out.replace(/,\s*([.!?])/g, '$1');
  out = out.replace(/:\s*:/g, ':');
  out = out.replace(/[ \t]+([.,;:!?])/g, '$1');
  out = out.replace(/[ \t]{2,}/g, ' ');

  return { text: out, count };
}

/**
 * Standardize en-dash ranges, curly quotes, and ellipsis.
 */
export function normalizePunctuation(text) {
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
  // Unicode mathematical minus U+2212 -> ASCII hyphen-minus
  out = out.replace(/\u2212/g, () => {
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
 * Normalize Unicode multiplication sign × (U+00D7) according to timesMode:
 * - 'plain_x': converts × -> plain ASCII 'x'
 * - 'omml': wraps scientific/numeric multiplication into inline LaTeX ($... \times ...$) for native Word OMML
 * - 'symbol': preserves ×
 */
export function normalizeTimesSign(text, timesMode = 'symbol') {
  if (timesMode === 'symbol') return { text, count: 0 };
  let count = 0;
  let out = text;

  if (timesMode === 'plain_x') {
    out = out.replace(/\u00D7/g, () => {
      count++;
      return 'x';
    });
  } else if (timesMode === 'omml') {
    // Convert "2.485 × 10<sup>-2</sup>" -> "$2.485 \times 10^{-2}$"
    out = out.replace(/(\d+(?:[.,]\d+)?)\s*\u00D7\s*10<sup>([+-]?\d+)<\/sup>/g, (_, m, exp) => {
      count++;
      return `$${m} \\times 10^{${exp}}$`;
    });
    // Convert "a × b" -> "$a \times b$"
    out = out.replace(/([A-Za-z0-9.]+)\s*\u00D7\s*([A-Za-z0-9.]+)/g, (_, a, b) => {
      count++;
      return `$${a} \\times ${b}$`;
    });
    // Any remaining standalone × -> $\times$
    out = out.replace(/\u00D7/g, () => {
      count++;
      return '$\\times$';
    });
  }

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
    timesMode = 'symbol',
    normalizePunctuation: doNormPunct = true,
    simplifyListBold = false,
    stripBasicEnParens = false
  } = config;

  const stats = {
    emDashesCleaned: 0,
    punctuationNormalized: 0,
    timesNormalized: 0,
    listBoldSimplified: 0,
    enParensRemoved: 0
  };

  let result = protectNonProse(String(inputText ?? ''), (prose) => {
    let work = prose;

    const emRes = cleanEmDashes(work, emDashMode);
    work = emRes.text;
    stats.emDashesCleaned += emRes.count;

    if (doNormPunct) {
      const pRes = normalizePunctuation(work);
      work = pRes.text;
      stats.punctuationNormalized += pRes.count;
    }

    const tRes = normalizeTimesSign(work, timesMode);
    work = tRes.text;
    stats.timesNormalized += tRes.count;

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

  // Also clean any stray long dashes inside \text{...} inside math segments when emDashMode !== 'off'
  if (emDashMode !== 'off' && LONG_DASH_RE.test(result)) {
    result = result.replace(/\\text\{([^{}]+)\}/g, (m, inner) => {
      if (!/[\u2014\u2015\u2012\u2E3A\u2E3B\uFE58]/.test(inner)) return m;
      const cleanedInner = inner.replace(/[ \t]*[\u2014\u2015\u2012\u2E3A\u2E3B\uFE58][ \t]*/g, () => {
        stats.emDashesCleaned++;
        return emDashMode === 'hyphen' ? ' - ' : ', ';
      });
      return `\\text{${cleanedInner}}`;
    });
  }

  const numericCheck = verifyNumericIntegrity(inputText, result);
  const remainingLongDashes = countRemainingLongDashes(result);

  return {
    text: result,
    stats: {
      ...stats,
      remainingLongDashes
    },
    numericCheck
  };
}

export default humanizeText;
