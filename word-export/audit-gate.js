/**
 * Independent Pre-Flight Audit Gate (Zero-Trace Verifier)
 * Scans final generated OOXML (<w:t> strictly outside <m:oMath>/<m:oMathPara>)
 * and/or clipboard HTML (text strictly outside <math>, plus <annotation> leak check)
 * before copying or downloading.
 */

export const AUDIT_PATTERNS = {
  invisible: /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g,
  specialSpace: /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g,
  // Explicitly excludes U+00B0 (°) degree sign!
  unicodeScript: /[\u00B2\u00B3\u00B9\u2070-\u209F]/g,
  longDash: /[\u2014\u2013\u2012\u2015\u2E3A\u2E3B\uFE58]/g,
  unicodeMinus: /\u2212/g,
  smartPunct: /[\u201C\u201D\u201E\u201F\u2018\u2019\u201A\u201B\u2026]/g,
  timesSign: /\u00D7/g
};

export const AUDIT_CATEGORY_LABELS = {
  invisible: 'Gizli Karakter',
  specialSpace: 'Özel / Kırılmaz Boşluk',
  unicodeScript: 'Ham Unicode Üs/Alt Simge',
  longDash: 'Uzun / Orta Tire',
  unicodeMinus: 'Unicode Eksi (−)',
  smartPunct: 'Akıllı Tırnak / Üç Nokta',
  timesSign: 'Klavye Dışı Çarpı (×)',
  numericLoss: 'Sayısal Bütünlük Kaybı',
  annotationLeak: 'MathML <annotation> Sızıntısı'
};

export function formatCodePoint(ch) {
  if (!ch) return '';
  const cp = ch.codePointAt(0);
  return 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');
}

export function decodeXmlEntities(str) {
  return String(str ?? '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&nbsp;/gi, '\u00A0')
    .replace(/&mdash;/gi, '\u2014')
    .replace(/&ndash;/gi, '\u2013')
    .replace(/&times;/gi, '\u00D7')
    .replace(/&minus;/gi, '\u2212')
    .replace(/&hellip;/gi, '\u2026')
    .replace(/&ldquo;/gi, '\u201C')
    .replace(/&rdquo;/gi, '\u201D')
    .replace(/&lsquo;/gi, '\u2018')
    .replace(/&rsquo;/gi, '\u2019')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function makeVisibleChar(ch, category) {
  if (category === 'invisible') return `[${formatCodePoint(ch)}]`;
  if (category === 'specialSpace') return `[${formatCodePoint(ch)}]`;
  return ch;
}

function buildContext(text, index, len, category) {
  const start = Math.max(0, index - 28);
  const end = Math.min(text.length, index + len + 28);
  const rawMatch = text.slice(index, index + len);
  const prefix = (start > 0 ? '...' : '') + text.slice(start, index).replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g, '');
  const suffix = text.slice(index + len, end).replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g, '') + (end < text.length ? '...' : '');
  return {
    contextBefore: prefix,
    contextMatch: makeVisibleChar(rawMatch, category),
    contextAfter: suffix
  };
}

/**
 * Scan a plain text segment (already extracted outside <m:oMath> / <math>)
 * and append findings & update counts.
 */
export function scanTextSegmentForAudit(text, location, counts, findings, options = {}) {
  const {
    checkTimesSign = true,
    checkDashes = true,
    checkSmartPunct = true,
    maxFindings = 250
  } = options;

  const s = String(text ?? '');
  if (!s) return;

  const rules = [
    ['invisible', AUDIT_PATTERNS.invisible, true],
    ['specialSpace', AUDIT_PATTERNS.specialSpace, true],
    ['unicodeScript', AUDIT_PATTERNS.unicodeScript, true],
    ['longDash', AUDIT_PATTERNS.longDash, checkDashes],
    ['unicodeMinus', AUDIT_PATTERNS.unicodeMinus, checkDashes],
    ['smartPunct', AUDIT_PATTERNS.smartPunct, checkSmartPunct],
    ['timesSign', AUDIT_PATTERNS.timesSign, checkTimesSign]
  ];

  for (const [category, re, enabled] of rules) {
    if (!enabled) continue;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s)) !== null) {
      counts[category] = (counts[category] || 0) + 1;
      if (findings.length < maxFindings) {
        const ch = m[0];
        const ctx = buildContext(s, m.index, ch.length, category);
        findings.push({
          category,
          categoryLabel: AUDIT_CATEGORY_LABELS[category],
          codePoint: formatCodePoint(ch),
          char: ch,
          charDisplay: makeVisibleChar(ch, category),
          location,
          ...ctx
        });
      }
    }
  }
}

/**
 * Extract <w:t> text paragraphs from Word XML while strictly skipping <m:oMathPara> and <m:oMath>.
 */
export function extractNonMathWordXmlParagraphs(xmlStr) {
  const cleaned = String(xmlStr ?? '')
    .replace(/<m:oMathPara\b[\s\S]*?<\/m:oMathPara>/g, '')
    .replace(/<m:oMath\b[\s\S]*?<\/m:oMath>/g, '');

  const paragraphs = [];
  const pRe = /<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
  let pm;
  let pIdx = 0;
  while ((pm = pRe.exec(cleaned)) !== null) {
    pIdx++;
    const pXml = pm[0];
    const tParts = [];
    const tRe = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g;
    let tm;
    while ((tm = tRe.exec(pXml)) !== null) {
      tParts.push(decodeXmlEntities(tm[1]));
    }
    const text = tParts.join('');
    if (text.length > 0) {
      paragraphs.push({ index: pIdx, text });
    }
  }
  return paragraphs;
}

/**
 * Extract visible text blocks from clipboard/preview HTML while strictly skipping <math> blocks.
 */
export function extractNonMathHtmlBlocks(htmlStr) {
  const s = String(htmlStr ?? '');
  const hasAnnotationLeak = /<annotation\b|<semantics\b/i.test(s);
  // Remove <head>, <style>, <script>, and <math> blocks completely
  const noMath = s
    .replace(/<head\b[\s\S]*?<\/head>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<math\b[\s\S]*?<\/math>/gi, '');

  // Split by block boundaries for meaningful location/context
  const chunks = noMath
    .split(/<\/(?:p|h[1-6]|li|tr|blockquote|pre|div)>/gi)
    .map(c => decodeXmlEntities(c.replace(/<[^>]+>/g, '')))
    .filter(t => t.length > 0);

  return { chunks, hasAnnotationLeak };
}

/**
 * Run the independent Pre-Flight Audit Gate over final generated XML and/or HTML.
 */
export function runPreFlightAudit({ documentXml = null, html = null, numericCheck = null, config = {} } = {}) {
  const timesMode = config.timesMode || 'plain_x';
  const checkTimesSign = timesMode === 'plain_x';
  const checkDashes = config.emDashMode !== 'off';
  const checkSmartPunct = config.normalizePunctuation !== false;

  const counts = {
    invisible: 0,
    specialSpace: 0,
    unicodeScript: 0,
    longDash: 0,
    unicodeMinus: 0,
    smartPunct: 0,
    timesSign: 0,
    numericLoss: 0,
    annotationLeak: 0
  };
  const findings = [];

  if (typeof documentXml === 'string' && documentXml.length > 0) {
    const paras = extractNonMathWordXmlParagraphs(documentXml);
    for (const p of paras) {
      scanTextSegmentForAudit(p.text, `XML Paragraf #${p.index}`, counts, findings, {
        checkTimesSign,
        checkDashes,
        checkSmartPunct
      });
    }
  } else if (typeof html === 'string' && html.length > 0) {
    const { chunks, hasAnnotationLeak } = extractNonMathHtmlBlocks(html);
    if (hasAnnotationLeak) {
      counts.annotationLeak++;
      findings.push({
        category: 'annotationLeak',
        categoryLabel: AUDIT_CATEGORY_LABELS.annotationLeak,
        codePoint: 'HTML',
        char: '<annotation>',
        charDisplay: '<annotation>',
        location: 'Pano HTML',
        contextBefore: '',
        contextMatch: '<annotation>',
        contextAfter: 'MathML içinde yasaklı etiket tespit edildi'
      });
    }
    chunks.forEach((chunk, idx) => {
      scanTextSegmentForAudit(chunk, `HTML Blok #${idx + 1}`, counts, findings, {
        checkTimesSign,
        checkDashes,
        checkSmartPunct
      });
    });
  }

  // If BOTH documentXml and html are provided, still verify HTML has no <annotation> leak
  if (typeof documentXml === 'string' && documentXml.length > 0 && typeof html === 'string' && html.length > 0) {
    if (/<annotation\b|<semantics\b/i.test(html)) {
      counts.annotationLeak++;
      findings.push({
        category: 'annotationLeak',
        categoryLabel: AUDIT_CATEGORY_LABELS.annotationLeak,
        codePoint: 'HTML',
        char: '<annotation>',
        charDisplay: '<annotation>',
        location: 'Pano HTML',
        contextBefore: '',
        contextMatch: '<annotation>',
        contextAfter: 'MathML içinde yasaklı etiket tespit edildi'
      });
    }
  }

  if (numericCheck && numericCheck.ok === false) {
    counts.numericLoss = (numericCheck.missing || []).length || 1;
    findings.push({
      category: 'numericLoss',
      categoryLabel: AUDIT_CATEGORY_LABELS.numericLoss,
      codePoint: 'NUM',
      char: (numericCheck.missing || []).join(', '),
      charDisplay: (numericCheck.missing || []).join(', '),
      location: 'Sayısal Bütünlük',
      contextBefore: 'Eksik sayısal değerler: ',
      contextMatch: (numericCheck.missing || []).join(', '),
      contextAfter: ''
    });
  }

  const totalIssues =
    counts.invisible +
    counts.specialSpace +
    counts.unicodeScript +
    counts.longDash +
    counts.unicodeMinus +
    counts.smartPunct +
    counts.timesSign +
    counts.numericLoss +
    counts.annotationLeak;

  const passed = totalIssues === 0;
  const dashTotal = counts.longDash + counts.unicodeMinus;

  const badgeText = passed
    ? 'Denetim Geçti: 0 Gizli Karakter | 0 Unicode Üs/Alt | 0 Uzun Tire | 0 Garip Boşluk'
    : `Denetim Uyarısı (${totalIssues} bulgu): ${counts.invisible} Gizli | ${counts.unicodeScript} Unicode Üs/Alt | ${dashTotal} Tire/Eksi | ${counts.specialSpace} Boşluk${counts.timesSign ? ` | ${counts.timesSign} ×` : ''}${counts.smartPunct ? ` | ${counts.smartPunct} Tırnak` : ''}`;

  return {
    passed,
    totalIssues,
    counts,
    findings,
    badgeText
  };
}

/**
 * Highlight any surviving audit violations directly inside preview HTML (strictly skipping <math> blocks).
 */
export function highlightAuditIssuesInHtml(fragmentHtml, config = {}) {
  const s = String(fragmentHtml ?? '');
  if (!s) return s;

  const timesMode = config.timesMode || 'plain_x';
  const checkTimesSign = timesMode === 'plain_x';
  const checkDashes = config.emDashMode !== 'off';
  const checkSmartPunct = config.normalizePunctuation !== false;

  // Protect <math>...</math> completely
  const mathSlots = [];
  const protectedHtml = s.replace(/<math\b[\s\S]*?<\/math>/gi, (m) => {
    const id = mathSlots.length;
    mathSlots.push(m);
    return `\uE030M_${id}\uE031`;
  });

  // Build combined regex for active audit rules
  const charClasses = [
    '\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\uFEFF\\u00AD',
    '\\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000',
    '\\u00B2\\u00B3\\u00B9\\u2070-\\u209F'
  ];
  if (checkDashes) charClasses.push('\\u2014\\u2013\\u2012\\u2015\\u2E3A\\u2E3B\\uFE58\\u2212');
  if (checkSmartPunct) charClasses.push('\\u201C\\u201D\\u201E\\u201F\\u2018\\u2019\\u201A\\u201B\\u2026');
  if (checkTimesSign) charClasses.push('\\u00D7');
  const combinedRe = new RegExp(`[${charClasses.join('')}]`, 'g');

  // Replace only in text segments outside HTML tags
  const highlighted = protectedHtml.replace(/(<[^>]+>)|([^<]+)/g, (m, tag, text) => {
    if (tag) return tag;
    return text.replace(combinedRe, (ch) => {
      const code = formatCodePoint(ch);
      const isHidden = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/.test(ch);
      const display = isHidden ? `[${code}]` : ch;
      return `<mark class="ws-audit-hit" title="Denetim Uyarısı: ${code}">${display}</mark>`;
    });
  });

  return highlighted.replace(/\uE030M_(\d+)\uE031/g, (_, idx) => mathSlots[Number(idx)]);
}

export default runPreFlightAudit;
