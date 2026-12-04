/**
 * Client-Side .docx XML Auditor & Surgical Auto-Fixer
 * - 100% client-side, zero dependencies (uses MiniJSZip with DEFLATE + Data Descriptor support)
 * - Scans word/document.xml, word/header*.xml, word/footer*.xml, word/footnotes.xml, word/endnotes.xml
 * - STRICTLY skips <m:oMath> / <m:oMathPara> equation blocks (never touches <m:t>)
 * - Preserves all untouched parts (styles.xml, theme/*, word/media/*, _rels/*, tables, layouts) byte-for-byte
 * - Surgical <w:r> splitting for raw Unicode sup/sub (and optional plain carets 10^-2, R^2):
 *   clones parent <w:rPr> (font, size, bold, italic, color, style) verbatim and injects <w:vertAlign/>
 * - Enforces xml:space="preserve" on any <w:t> with leading/trailing/consecutive spaces
 */

import { MiniJSZip } from './vendor/zip-esm.js';
import { escapeXml } from './vendor/latex-to-mathml.js';
import {
  INVISIBLE_CHAR_RE,
  SPECIAL_SPACE_RE,
  UNICODE_SUP_MAP,
  UNICODE_SUB_MAP
} from './sanitizer.js';
import { cleanEmDashes, normalizePunctuation } from './humanizer.js';
import {
  decodeXmlEntities,
  scanTextSegmentForAudit
} from './audit-gate.js';

const TARGET_XML_RE = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i;

function getPartLabel(partName) {
  const base = partName.replace(/^word\//i, '');
  if (/^document\.xml$/i.test(base)) return 'Belge Gövdesi';
  if (/^header/i.test(base)) return `Üstbilgi (${base})`;
  if (/^footer/i.test(base)) return `Altbilgi (${base})`;
  if (/^footnotes/i.test(base)) return 'Dipnotlar';
  if (/^endnotes/i.test(base)) return 'Sonnotlar';
  return base;
}

/**
 * Find character index ranges of top-level <w:tbl>...</w:tbl> blocks in word/document.xml
 * so paragraphs inside tables are accurately tagged as "Tablo #T · Paragraf #P".
 */
function findTableRanges(xml) {
  const ranges = [];
  const tagRe = /<(\/?)w:tbl(?:\s|>|\/)/g;
  let depth = 0;
  let start = -1;
  let tblNum = 0;
  let m;
  while ((m = tagRe.exec(xml)) !== null) {
    const isClose = m[1] === '/';
    if (!isClose) {
      if (depth === 0) {
        start = m.index;
        tblNum++;
      }
      depth++;
    } else {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && start !== -1) {
        ranges.push({ start, end: tagRe.lastIndex, tableIndex: tblNum });
        start = -1;
      }
    }
  }
  return ranges;
}

/**
 * Audit a .docx ArrayBuffer / Uint8Array / Blob and return a structured report.
 */
export async function auditDocxBuffer(inputBuffer, options = {}) {
  const {
    fileName = 'belge.docx',
    timesMode = 'plain_x',
    emDashMode = 'smart',
    normalizePunctuation: doNormPunct = true
  } = options;

  const zip = await MiniJSZip.loadAsync(inputBuffer);
  const partNames = Object.keys(zip.files)
    .filter(name => !zip.files[name].dir && TARGET_XML_RE.test(name))
    .sort((a, b) => (a === 'word/document.xml' ? -1 : b === 'word/document.xml' ? 1 : a.localeCompare(b)));

  if (!partNames.length) {
    throw new Error('Geçerli bir Word (.docx) belgesi değil: word/document.xml bulunamadı.');
  }

  const counts = {
    invisible: 0,
    specialSpace: 0,
    unicodeScript: 0,
    longDash: 0,
    unicodeMinus: 0,
    smartPunct: 0,
    timesSign: 0
  };
  const findings = [];
  const scannedParts = [];
  let totalParagraphs = 0;
  let mathCount = 0;

  const checkTimesSign = timesMode === 'plain_x';
  const checkDashes = emDashMode !== 'off';
  const checkSmartPunct = doNormPunct !== false;

  for (const partName of partNames) {
    const xml = await zip.file(partName).async('string');
    const mathMatches = xml.match(/<m:oMath\b/g);
    if (mathMatches) mathCount += mathMatches.length;

    // Strip all equation blocks completely so <m:t> is NEVER audited
    const noMathXml = xml
      .replace(/<m:oMathPara\b[\s\S]*?<\/m:oMathPara>/g, '')
      .replace(/<m:oMath\b[\s\S]*?<\/m:oMath>/g, '');

    const isBody = /^word\/document\.xml$/i.test(partName);
    const tblRanges = isBody ? findTableRanges(noMathXml) : [];
    const partLabel = getPartLabel(partName);

    const pRe = /<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
    let pm;
    let pIdx = 0;
    let partFindingsBefore = findings.length;

    while ((pm = pRe.exec(noMathXml)) !== null) {
      pIdx++;
      totalParagraphs++;
      const pXml = pm[0];
      const tParts = [];
      const tRe = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g;
      let tm;
      while ((tm = tRe.exec(pXml)) !== null) {
        tParts.push(decodeXmlEntities(tm[1]));
      }
      const paraText = tParts.join('');
      if (!paraText) continue;

      let location = isBody ? `Paragraf #${pIdx}` : `${partLabel} · Paragraf #${pIdx}`;
      if (isBody && tblRanges.length) {
        const hitTbl = tblRanges.find(r => pm.index >= r.start && pm.index < r.end);
        if (hitTbl) {
          location = `Tablo #${hitTbl.tableIndex} · Paragraf #${pIdx}`;
        }
      }

      scanTextSegmentForAudit(paraText, location, counts, findings, {
        checkTimesSign,
        checkDashes,
        checkSmartPunct
      });
    }

    scannedParts.push({
      partName,
      label: partLabel,
      paragraphs: pIdx,
      findingsCount: findings.length - partFindingsBefore
    });
  }

  const totalIssues =
    counts.invisible +
    counts.specialSpace +
    counts.unicodeScript +
    counts.longDash +
    counts.unicodeMinus +
    counts.smartPunct +
    counts.timesSign;

  return {
    passed: totalIssues === 0,
    fileName,
    scannedParts,
    totalParagraphs,
    mathCount,
    totalIssues,
    counts: {
      ...counts,
      timesAndMinus: counts.timesSign + counts.unicodeMinus
    },
    findings
  };
}

/**
 * Clean a plain text string inside a single <w:t> node (preserving outer boundary spaces
 * when dashes aren't adjacent so inter-run spaces in Word paragraphs are never swallowed).
 */
function cleanRunText(rawText, options) {
  const {
    emDashMode = 'smart',
    normalizePunctuation: doNormPunct = true,
    timesMode = 'plain_x'
  } = options;

  let text = String(rawText ?? '');
  if (!text) return '';

  const hadLeadSpace = /^[\u0020\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/.test(text);
  const hadTrailSpace = /[\u0020\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]$/.test(text);

  // 1) Delete invisible characters
  text = text.replace(INVISIBLE_CHAR_RE, '');

  // 2) Normalize all special spaces to ASCII space (\u0020)
  text = text.replace(SPECIAL_SPACE_RE, ' ');

  // 3) Clean AI long dashes (preserving standalone run space boundaries)
  if (emDashMode !== 'off' && /[\u2014\u2015\u2012\u2E3A\u2E3B\uFE58]|(?<=[^\d\s])[ \t]+–[ \t]+(?=[^\d\s])/.test(text)) {
    const trimmedDashOnly = /^[\s]*[\u2014\u2015\u2012\u2E3A\u2E3B\uFE58][\s]*$/.test(text);
    if (trimmedDashOnly) {
      text = emDashMode === 'hyphen' ? ' - ' : (emDashMode === 'colon' ? ': ' : ', ');
    } else {
      text = cleanEmDashes(text, emDashMode).text;
      if (hadLeadSpace && !/^\s/.test(text) && !/^[,:;.!?]/.test(text)) text = ' ' + text;
      if (hadTrailSpace && !/\s$/.test(text)) text = text + ' ';
    }
  }

  // 4) Punctuation & en-dash & Unicode minus normalization
  if (doNormPunct !== false) {
    text = normalizePunctuation(text).text;
  }

  // 5) Multiplication sign × (U+00D7)
  if (timesMode === 'plain_x') {
    text = text.replace(/\u00D7/g, 'x');
  }

  return text;
}

/**
 * Split cleaned run text into segments with optional vertical alignment ('superscript' | 'subscript' | null)
 * for raw Unicode superscripts/subscripts (excluding ° U+00B0) and optional plain carets (10^-2, R^2, cm^2).
 */
function splitTextIntoScriptSegments(text, { convertUnicodeScripts = true, convertPlainCarets = true } = {}) {
  if (!text) return [];
  const rawSegments = [];

  const pushSeg = (str, vertAlign) => {
    if (!str) return;
    const last = rawSegments[rawSegments.length - 1];
    if (last && last.vertAlign === vertAlign) {
      last.text += str;
    } else {
      rawSegments.push({ text: str, vertAlign });
    }
  };

  // Pass 1: Unicode superscripts & subscripts character-by-character (NEVER touching U+00B0 °)
  if (convertUnicodeScripts) {
    for (const ch of text) {
      if (Object.prototype.hasOwnProperty.call(UNICODE_SUP_MAP, ch)) {
        pushSeg(UNICODE_SUP_MAP[ch], 'superscript');
      } else if (Object.prototype.hasOwnProperty.call(UNICODE_SUB_MAP, ch)) {
        pushSeg(UNICODE_SUB_MAP[ch], 'subscript');
      } else {
        pushSeg(ch, null);
      }
    }
  } else {
    pushSeg(text, null);
  }

  if (!convertPlainCarets) return rawSegments;

  // Pass 2: Plain caret notations inside normal (vertAlign === null) segments
  const caretRe = /\b(10|cm|mm|km|nm|m|s|min|h|g|kg|mol|L|mL|Pa|atm|bar|K|R|r)\^(?:\{([+-]?\d+)\}|([+-]?\d+))\b/g;
  const finalSegments = [];
  for (const seg of rawSegments) {
    if (seg.vertAlign !== null) {
      finalSegments.push(seg);
      continue;
    }
    let lastIdx = 0;
    caretRe.lastIndex = 0;
    let m;
    while ((m = caretRe.exec(seg.text)) !== null) {
      const baseEnd = m.index + m[1].length;
      if (baseEnd > lastIdx) {
        finalSegments.push({ text: seg.text.slice(lastIdx, baseEnd), vertAlign: null });
      }
      const exp = m[2] !== undefined ? m[2] : m[3];
      finalSegments.push({ text: exp, vertAlign: 'superscript' });
      lastIdx = caretRe.lastIndex;
    }
    if (lastIdx < seg.text.length) {
      finalSegments.push({ text: seg.text.slice(lastIdx), vertAlign: null });
    }
  }

  return finalSegments;
}

/**
 * Clone parent <w:rPr> verbatim and inject/replace <w:vertAlign w:val="superscript|subscript"/>.
 */
function cloneRPrWithVertAlign(rPrXml, vertAlign) {
  if (!vertAlign) return rPrXml || '';
  const alignTag = `<w:vertAlign w:val="${vertAlign}"/>`;
  if (!rPrXml) {
    return `<w:rPr>${alignTag}</w:rPr>`;
  }
  const stripped = rPrXml.replace(/<w:vertAlign\b[^>]*\/>/g, '').replace(/<w:vertAlign\b[^>]*>[\s\S]*?<\/w:vertAlign>/g, '');
  return stripped.replace(/<\/w:rPr>$/, `${alignTag}</w:rPr>`);
}

function formatWtElement(text) {
  const needsPreserve = /^\s|\s$|\s{2,}/.test(text);
  const attr = needsPreserve ? ' xml:space="preserve"' : '';
  return `<w:t${attr}>${escapeXml(text)}</w:t>`;
}

/**
 * Surgically transform a single leaf <w:r> element (guaranteed to have no nested <w:r>).
 */
function transformLeafRun(runXml, options) {
  // Fast exit: if the run has no <w:t>, preserve verbatim!
  if (!/<w:t(?:\s|>)/.test(runXml)) return runXml;

  const openMatch = runXml.match(/^<w:r\b[^>]*>/);
  if (!openMatch) return runXml;
  const rOpenTag = openMatch[0];
  const inner = runXml.slice(rOpenTag.length, runXml.length - '</w:r>'.length);

  // Extract optional leading <w:rPr>...</w:rPr>
  let rPrXml = '';
  let rest = inner;
  const rPrMatch = rest.match(/^\s*(<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>|<w:rPr\b[^>]*\/>)/);
  if (rPrMatch) {
    rPrXml = rPrMatch[1];
    rest = rest.slice(rPrMatch[0].length);
  }

  // Split remaining children into <w:t> elements vs other inline elements (<w:br/>, <w:tab/>, etc.)
  const wtRe = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g;
  const parts = [];
  let cursor = 0;
  let m;
  let changed = false;

  while ((m = wtRe.exec(rest)) !== null) {
    if (m.index > cursor) {
      parts.push({ type: 'raw', xml: rest.slice(cursor, m.index) });
    }
    const rawDecoded = decodeXmlEntities(m[1]);
    const cleaned = cleanRunText(rawDecoded, options);
    const segments = splitTextIntoScriptSegments(cleaned, {
      convertUnicodeScripts: options.convertUnicodeScripts !== false,
      convertPlainCarets: options.convertPlainCarets !== false
    });

    const isSplit = segments.length > 1 || (segments.length === 1 && segments[0].vertAlign !== null);
    const textChanged = cleaned !== rawDecoded;
    if (isSplit || textChanged || (cleaned.length === 0 && rawDecoded.length > 0)) {
      changed = true;
    }

    parts.push({ type: 'wt', segments, originalXml: m[0] });
    cursor = wtRe.lastIndex;
  }

  if (cursor < rest.length) {
    parts.push({ type: 'raw', xml: rest.slice(cursor) });
  }

  // If nothing in this run needed fixing, return original run XML byte-for-byte!
  if (!changed) return runXml;

  // Rebuild one or more <w:r> runs, cloning parent <w:rPr> verbatim onto every split run
  const outRuns = [];
  let currentInlineBuffer = '';

  const flushNormalBuffer = () => {
    if (currentInlineBuffer) {
      outRuns.push(`${rOpenTag}${rPrXml}${currentInlineBuffer}</w:r>`);
      currentInlineBuffer = '';
    }
  };

  for (const part of parts) {
    if (part.type === 'raw') {
      currentInlineBuffer += part.xml;
    } else {
      for (const seg of part.segments) {
        if (!seg.text) continue;
        if (seg.vertAlign) {
          flushNormalBuffer();
          const segRPr = cloneRPrWithVertAlign(rPrXml, seg.vertAlign);
          outRuns.push(`${rOpenTag}${segRPr}${formatWtElement(seg.text)}</w:r>`);
        } else {
          currentInlineBuffer += formatWtElement(seg.text);
        }
      }
    }
  }
  flushNormalBuffer();

  return outRuns.join('');
}

/**
 * Walk XML string finding balanced <w:r>...</w:r> elements.
 * If a <w:r> contains nested <w:r> (e.g., inside a textbox <w:drawing>), recurse inside it;
 * otherwise transform it as a leaf run.
 */
function transformRunsInXml(xml, options) {
  const out = [];
  let pos = 0;
  const openRe = /<w:r(?:\s[^>]*)?>/g;

  while (pos < xml.length) {
    openRe.lastIndex = pos;
    const m = openRe.exec(xml);
    if (!m) {
      out.push(xml.slice(pos));
      break;
    }
    const startIdx = m.index;
    const tagEnd = openRe.lastIndex;
    // Skip self-closing <w:r/>
    if (xml[tagEnd - 2] === '/') {
      out.push(xml.slice(pos, tagEnd));
      pos = tagEnd;
      continue;
    }

    // Find matching </w:r> accounting for any nested <w:r> inside drawings/textboxes
    let depth = 1;
    let scan = tagEnd;
    let hasNestedRun = false;
    const stepRe = /<(\/?)w:r(?:\s[^>]*)?(\/?)>/g;
    stepRe.lastIndex = scan;
    let sm;
    let closeEnd = -1;

    while ((sm = stepRe.exec(xml)) !== null) {
      const isClose = sm[1] === '/';
      const isSelf = sm[2] === '/';
      if (isSelf) continue;
      if (isClose) {
        depth--;
        if (depth === 0) {
          closeEnd = stepRe.lastIndex;
          break;
        }
      } else {
        depth++;
        hasNestedRun = true;
      }
    }

    if (closeEnd === -1) {
      // Unclosed edge case: leave rest untouched
      out.push(xml.slice(pos));
      break;
    }

    out.push(xml.slice(pos, startIdx));
    const fullRun = xml.slice(startIdx, closeEnd);

    if (hasNestedRun) {
      // Preserve outer wrapper, recurse on its inner XML
      const openTag = m[0];
      const innerXml = fullRun.slice(openTag.length, fullRun.length - '</w:r>'.length);
      out.push(openTag + transformRunsInXml(innerXml, options) + '</w:r>');
    } else {
      out.push(transformLeafRun(fullRun, options));
    }
    pos = closeEnd;
  }

  return out.join('');
}

/**
 * Surgically fix one Word XML part while protecting <m:oMathPara> and <m:oMath> verbatim.
 */
function fixWordXmlPart(xml, options) {
  const mathSlots = [];
  const holdMath = (match) => {
    const id = mathSlots.length;
    mathSlots.push(match);
    return `\uE020OMATH_${id}\uE021`;
  };

  let protectedXml = xml.replace(/<m:oMathPara\b[\s\S]*?<\/m:oMathPara>/g, holdMath);
  protectedXml = protectedXml.replace(/<m:oMath\b[\s\S]*?<\/m:oMath>/g, holdMath);

  const transformed = transformRunsInXml(protectedXml, options);

  return transformed.replace(/\uE020OMATH_(\d+)\uE021/g, (_, idx) => mathSlots[Number(idx)]);
}

/**
 * Surgically repair a .docx archive, re-pack cleanly preserving all untouched parts byte-for-byte,
 * and run a post-fix verification audit on the generated .docx.
 */
export async function fixDocxBuffer(inputBuffer, options = {}) {
  const normOpts = {
    fileName: options.fileName || 'belge.docx',
    emDashMode: options.emDashMode || 'smart',
    timesMode: options.timesMode || 'plain_x',
    normalizePunctuation: options.normalizePunctuation !== false,
    convertUnicodeScripts: options.convertUnicodeScripts !== false,
    convertPlainCarets: options.convertPlainCarets !== false
  };

  const beforeAudit = await auditDocxBuffer(inputBuffer, normOpts);
  const zip = await MiniJSZip.loadAsync(inputBuffer);

  const partNames = Object.keys(zip.files)
    .filter(name => !zip.files[name].dir && TARGET_XML_RE.test(name));

  const fixedParts = [];
  for (const partName of partNames) {
    const origXml = await zip.file(partName).async('string');
    const fixedXml = fixWordXmlPart(origXml, normOpts);
    if (fixedXml !== origXml) {
      zip.file(partName, fixedXml);
      fixedParts.push(partName);
    }
  }

  const uint8 = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });

  const blob = typeof Blob !== 'undefined'
    ? new Blob([uint8], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
    : null;

  const afterAudit = await auditDocxBuffer(uint8, normOpts);

  return {
    uint8,
    blob,
    beforeAudit,
    afterAudit,
    fixedParts
  };
}

export default { auditDocxBuffer, fixDocxBuffer };
