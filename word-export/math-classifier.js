/**
 * 3-Level Smart Math Classifier
 *
 * Level 1 — PLAIN_UNIT:
 *   Numbers + units wrapped needlessly in LaTeX ($3.84\text{ cm}$, $25\ ^\circ\text{C}$,
 *   $0.891\text{ cP}$, $24.85\text{ mD}$, $100\%$) -> plain body text (no <m:oMath>).
 *   Scientific notation ($2.485 \times 10^{-2}$) and simple coefficients ($R^2 = 0.9939$)
 *   when plainSciNotation is enabled -> plain body font + native Word superscript runs.
 *
 * Level 2 — INLINE_OMML:
 *   Inline equations/formulas with fractions, ratios ($Q/A$, $\Delta P / L$), Greek + vars,
 *   subscripted vars ($k_{abs}$) -> native Word <m:oMath>.
 *
 * Level 3 — DISPLAY_OMML:
 *   Block math ($$...$$) -> centered <m:oMathPara> (with optional right-aligned (1), (2)).
 */

export const MATH_LEVEL = {
  PLAIN_UNIT: 'PLAIN_UNIT',
  INLINE_OMML: 'INLINE_OMML',
  DISPLAY_OMML: 'DISPLAY_OMML'
};

// Common scientific/engineering unit tokens
const UNIT_ATOM_RE = /^(?:cm|mm|km|nm|μm|µm|m|kg|mg|μg|µg|g|mL|ml|L|l|cP|mPa·s|Pa·s|mD|D|Pa|kPa|MPa|GPa|atm|bar|mbar|psi|mmHg|Torr|K|°C|°F|C|F|s|ms|min|h|hr|Hz|kHz|MHz|GHz|N|kN|J|kJ|MJ|W|kW|MW|V|mV|A|mA|Ω|ohm|mol|mmol|M|mM|ppm|ppb|%|°|rad|rpm|cc|ft|in|lb|gal|BTU|cal|kcal|eV)(?:\/(?:s|min|h|cm|m|mL|L|g|kg|mol|K|°C))?$/;

/**
 * Clean common LaTeX unit wrappers (\text{...}, \mathrm{...}, \unit{...}, \, , \ )
 */
function unwrapLatexUnitText(str) {
  let s = String(str ?? '').trim();
  // Remove spacing commands
  s = s.replace(/\\[,;:! ]/g, ' ');
  s = s.replace(/\\(?:quad|qquad|thinspace|enspace)/g, ' ');
  // Convert degree forms: ^\circ, ^{\circ}, \degree, \circ
  s = s.replace(/\^\s*\{\s*\\circ\s*\}/g, '°');
  s = s.replace(/\^\s*\\circ/g, '°');
  s = s.replace(/\\degree\b/g, '°');
  s = s.replace(/\\circ\b/g, '°');
  // Convert escaped percent
  s = s.replace(/\\%/g, '%');
  // Convert \mu for micro units
  s = s.replace(/\\mu\b/g, 'μ');
  // Convert \Omega
  s = s.replace(/\\Omega\b/g, 'Ω');
  // Convert \cdot inside units (e.g., Pa\cdot s -> Pa·s)
  s = s.replace(/\\cdot\b/g, '·');
  // Unwrap \text{...}, \mathrm{...}, \textrm{...}, \unit{...}, \si{...}
  s = s.replace(/\\(?:text|mathrm|textrm|textup|mbox|unit|si)\{([^{}]+)\}/g, '$1');
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Try to classify as PLAIN_UNIT (number + unit, degree temperature, percentage, plain number, or simple unit power).
 * Returns { runs, kind } or null.
 */
function matchPlainUnit(latex) {
  const raw = latex.trim();

  // Never flatten expressions containing fractions, roots, integrals, sums, relations (other than handled sci/coeff), or Greek variables like \Delta
  if (/\\(?:frac|dfrac|tfrac|sqrt|sum|int|prod|lim|Delta|alpha|beta|gamma|delta|rho|sigma|tau|lambda|theta|phi|psi|eta|pi|approx|neq|leq|geq|to|rightarrow|partial|nabla|begin)\b/.test(raw)) {
    return null;
  }

  // Case A: Simple number + optional space + degree + C/F: e.g. "25\ ^\circ\text{C}", "25^\circ C", "25\,^\circ\mathrm{C}"
  const degMatch = raw.match(
    /^([+-]?\d+(?:[.,]\d+)?)\s*(?:\\[,;:! ]\s*)?(?:\^\s*\{?\s*\\circ\s*\}?|\\degree|°)\s*(?:\\(?:text|mathrm|textrm)\{\s*([CFK])\s*\}|([CFK]))?$/
  );
  if (degMatch) {
    const num = degMatch[1];
    const scale = degMatch[2] || degMatch[3] || '';
    const text = scale ? `${num} °${scale}` : `${num}°`;
    return { kind: 'unit', runs: [{ text }] };
  }

  // Case B: Number + percentage: "100\%", "0.16\%", "100 %"
  const pctMatch = raw.match(/^([+-]?\d+(?:[.,]\d+)?)\s*(?:\\[,;:! ]\s*)?(?:\\%|%)$/);
  if (pctMatch) {
    return { kind: 'unit', runs: [{ text: `${pctMatch[1]}%` }] };
  }

  // Case C: Number + \text{unit} or \mathrm{unit} with optional trailing power like ^2 or ^{-1}
  // e.g. "3.84\text{ cm}", "0.891\text{ cP}", "24.85\text{ mD}", "12.5\text{ cm}^2", "9.81\text{ m/s}^2"
  const numUnitPowMatch = raw.match(
    /^([+-]?\d+(?:[.,]\d+)?)\s*(?:\\[,;:! ]\s*)?\\(?:text|mathrm|textrm|unit|si)\{([^{}]+)\}(?:\^\{?([+-]?\d+)\}?)?$/
  );
  if (numUnitPowMatch) {
    const num = numUnitPowMatch[1];
    const unit = numUnitPowMatch[2].trim();
    const exp = numUnitPowMatch[3];
    if (unit && !/[=<>]/.test(unit) && unit.length <= 16) {
      const sep = unit.startsWith('%') || unit.startsWith('°') ? '' : ' ';
      const runs = [{ text: `${num}${sep}${unit}` }];
      if (exp) runs.push({ text: exp, sup: true });
      return { kind: 'unit', runs };
    }
  }

  // Case D: Number + bare known unit (after unwrapping), e.g. "3.84 cm", "24.85\,mD"
  const unwrapped = unwrapLatexUnitText(raw);
  const bareUnitMatch = unwrapped.match(/^([+-]?\d+(?:[.,]\d+)?)\s*([A-Za-z°%μµΩ/·]+)(?:\^\{?([+-]?\d+)\}?)?$/);
  if (bareUnitMatch) {
    const [, num, unit, exp] = bareUnitMatch;
    if (UNIT_ATOM_RE.test(unit)) {
      const sep = unit.startsWith('%') || unit.startsWith('°') ? '' : ' ';
      const runs = [{ text: `${num}${sep}${unit}` }];
      if (exp) runs.push({ text: exp, sup: true });
      return { kind: 'unit', runs };
    }
  }

  // Case E: Pure plain number wrapped unnecessarily in $...$: "$24.89$", "$0.9939$"
  if (/^[+-]?\d+(?:[.,]\d+)?$/.test(raw)) {
    return { kind: 'unit', runs: [{ text: raw }] };
  }

  // Case F: +/- error with unit: "$24.85 \pm 0.16\text{ mD}$"
  const pmUnitMatch = raw.match(
    /^([+-]?\d+(?:[.,]\d+)?)\s*\\pm\s*(\d+(?:[.,]\d+)?)\s*(?:\\[,;:! ]\s*)?(?:\\(?:text|mathrm|textrm)\{([^{}]+)\}|(\\%|%))?$/
  );
  if (pmUnitMatch) {
    const [, a, b, u1, u2] = pmUnitMatch;
    const unit = (u1 || (u2 ? '%' : '')).trim();
    const suffix = unit ? (unit === '%' ? '%' : ` ${unit}`) : '';
    return { kind: 'unit', runs: [{ text: `${a} ± ${b}${suffix}` }] };
  }

  return null;
}

/**
 * Try to classify as scientific notation or simple superscript coefficient (when plainSciNotation is true).
 * Examples:
 * - "$2.485 \times 10^{-2}$" -> [{ text: '2.485 × 10' }, { text: '-2', sup: true }]
 * - "$2.485 \times 10^{-2}\text{ cm}^2$" -> with unit + sup
 * - "$10^{-3}$" -> [{ text: '10' }, { text: '-3', sup: true }]
 * - "$R^2 = 0.9939$" -> [{ text: 'R', italic: true }, { text: '2', sup: true }, { text: ' = 0.9939' }]
 * - "$r^2 = 0.985$" -> [{ text: 'r', italic: true }, { text: '2', sup: true }, { text: ' = 0.985' }]
 */
function matchPlainSciOrCoeff(latex, timesMode = 'symbol') {
  const raw = latex.trim();

  // Case 1: Scientific notation: "2.485 \times 10^{-2}" (optional trailing unit)
  const sciMatch = raw.match(
    /^([+-]?\d+(?:[.,]\d+)?)\s*(?:\\times|\\cdot|×)\s*10\^\{?([+-]?\d+)\}?(?:\s*(?:\\[,;:! ]\s*)?\\(?:text|mathrm|textrm)\{([^{}]+)\}(?:\^\{?([+-]?\d+)\}?)?)?$/
  );
  if (sciMatch) {
    // If user explicitly requests OMML for multiplication signs, route to native Word <m:oMath>
    if (timesMode === 'omml') return null;
    const [, mantissa, exp, unit, unitExp] = sciMatch;
    const multChar = timesMode === 'plain_x' ? 'x' : '×';
    const runs = [
      { text: `${mantissa} ${multChar} 10` },
      { text: exp, sup: true }
    ];
    if (unit && unit.trim()) {
      runs.push({ text: ` ${unit.trim()}` });
      if (unitExp) runs.push({ text: unitExp, sup: true });
    }
    return { kind: 'sci', runs };
  }

  // Case 2: Pure power of 10: "10^{-2}", "10^6"
  const pow10Match = raw.match(/^10\^\{?([+-]?\d+)\}?$/);
  if (pow10Match) {
    return {
      kind: 'sci',
      runs: [{ text: '10' }, { text: pow10Match[1], sup: true }]
    };
  }

  // Case 3: Simple coefficient with superscript: "R^2 = 0.9939", "R^{2} = 0.9939", "r^2 = 0.98"
  const coeffMatch = raw.match(
    /^([A-Za-z])\^\{?([+-]?\d+)\}?\s*(=|≈|\\approx)\s*([+-]?\d+(?:[.,]\d+)?)(?:\s*(\\%|%))?$/
  );
  if (coeffMatch) {
    const [, sym, exp, op, val, pct] = coeffMatch;
    const opText = op === '\\approx' ? '≈' : op;
    const runs = [
      { text: sym, italic: true },
      { text: exp, sup: true },
      { text: ` ${opText} ${val}${pct ? '%' : ''}` }
    ];
    return { kind: 'coeff', runs };
  }

  // Case 4: Standalone R^2 or cm^2 / m^3
  const standaloneCoeff = raw.match(/^([Rr])\^\{?2\}?$/);
  if (standaloneCoeff) {
    return {
      kind: 'coeff',
      runs: [{ text: standaloneCoeff[1], italic: true }, { text: '2', sup: true }]
    };
  }

  return null;
}

/**
 * Classify a LaTeX expression into one of 3 levels.
 */
export function classifyMath(latex, { isDisplay = false, plainUnits = true, plainSciNotation = true, timesMode = 'symbol' } = {}) {
  const cleaned = String(latex ?? '').trim();

  if (isDisplay) {
    return {
      level: MATH_LEVEL.DISPLAY_OMML,
      raw: cleaned,
      runs: null
    };
  }

  if (plainUnits) {
    const unitRes = matchPlainUnit(cleaned);
    if (unitRes) {
      return {
        level: MATH_LEVEL.PLAIN_UNIT,
        subkind: unitRes.kind,
        raw: cleaned,
        runs: unitRes.runs
      };
    }
  }

  if (plainSciNotation) {
    const sciRes = matchPlainSciOrCoeff(cleaned, timesMode);
    if (sciRes) {
      return {
        level: MATH_LEVEL.PLAIN_UNIT,
        subkind: sciRes.kind,
        raw: cleaned,
        runs: sciRes.runs
      };
    }
  }

  return {
    level: MATH_LEVEL.INLINE_OMML,
    raw: cleaned,
    runs: null
  };
}

export default classifyMath;
