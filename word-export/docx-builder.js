/**
 * DOCX (OOXML) Builder Module
 * Generates a valid, well-formed .docx archive from scratch using JSZip / MiniJSZip.
 * Supports: H1-H3 real Word styles, bold/italic/sup/sub, bullet & ordered lists,
 * code blocks, blockquotes, 3-line academic tables, and native OMML equations (<m:oMath> / <m:oMathPara>).
 */

import { escapeXml } from './vendor/latex-to-mathml.js';
import { getJSZipConstructor } from './vendor/zip-esm.js';
import { normalizeConfig } from './config.js';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const M_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function buildRunProps(cfg, opts = {}) {
  const font = opts.code ? 'Consolas' : cfg.fontFamily;
  const szHalf = Math.round((opts.sizePt ?? cfg.fontSizePt) * 2);
  const parts = [
    `<w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}" w:cs="${escapeXml(font)}"/>`
  ];
  if (opts.bold) parts.push('<w:b/>');
  if (opts.italic) parts.push('<w:i/>');
  if (opts.color) parts.push(`<w:color w:val="${escapeXml(opts.color)}"/>`);
  parts.push(`<w:sz w:val="${szHalf}"/>`);
  parts.push(`<w:szCs w:val="${szHalf}"/>`);
  if (opts.code) {
    parts.push('<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>');
  }
  if (opts.sup) {
    parts.push('<w:vertAlign w:val="superscript"/>');
  } else if (opts.sub) {
    parts.push('<w:vertAlign w:val="subscript"/>');
  }
  parts.push(`<w:lang w:val="${escapeXml(cfg.lang)}"/>`);
  return `<w:rPr>${parts.join('')}</w:rPr>`;
}

function buildTextRun(text, cfg, opts = {}) {
  const str = String(text ?? '');
  if (!str) return '';
  const rPr = buildRunProps(cfg, opts);
  const needsSpace = /^\s|\s$|\s{2,}/.test(str);
  const spaceAttr = needsSpace ? ' xml:space="preserve"' : '';
  return `<w:r>${rPr}<w:t${spaceAttr}>${escapeXml(str)}</w:t></w:r>`;
}

function renderInlineTokensToXml(tokens, cfg, baseStyle = {}) {
  const out = [];
  for (const tok of tokens) {
    if (tok.type === 'text') {
      out.push(buildTextRun(tok.text, cfg, {
        ...baseStyle,
        bold: baseStyle.bold || tok.bold,
        italic: baseStyle.italic || tok.italic,
        sup: tok.sup,
        sub: tok.sub,
        code: tok.code
      }));
    } else if (tok.type === 'plain_unit') {
      for (const r of tok.runs) {
        out.push(buildTextRun(r.text, cfg, {
          ...baseStyle,
          bold: baseStyle.bold || r.bold,
          italic: baseStyle.italic || r.italic,
          sup: r.sup,
          sub: r.sub
        }));
      }
    } else if (tok.type === 'inline_omml') {
      if (tok.omml) {
        out.push(tok.omml);
      } else {
        out.push(buildTextRun(tok.fallbackText || tok.raw, cfg, { ...baseStyle, code: true }));
      }
    } else if (tok.type === 'linebreak') {
      out.push('<w:r><w:br/></w:r>');
    }
  }
  return out.join('');
}

function buildParagraphXml(innerXml, cfg, opts = {}) {
  const lineVal = Math.round(cfg.lineSpacing * 240);
  const jc = opts.align || cfg.alignment;
  const pPrParts = [];

  if (opts.styleId) {
    pPrParts.push(`<w:pStyle w:val="${escapeXml(opts.styleId)}"/>`);
  }
  if (opts.numId) {
    pPrParts.push(`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${opts.numId}"/></w:numPr>`);
  }
  if (opts.pBdr) {
    pPrParts.push(opts.pBdr);
  }
  if (opts.shd) {
    pPrParts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shd}"/>`);
  }
  if (opts.ind) {
    pPrParts.push(opts.ind);
  }

  const before = opts.spaceBefore !== undefined ? ` w:before="${opts.spaceBefore}"` : '';
  const after = opts.spaceAfter !== undefined ? ` w:after="${opts.spaceAfter}"` : ' w:after="120"';
  pPrParts.push(`<w:spacing${before}${after} w:line="${lineVal}" w:lineRule="auto"/>`);

  if (jc) {
    pPrParts.push(`<w:jc w:val="${escapeXml(jc)}"/>`);
  }

  return `<w:p><w:pPr>${pPrParts.join('')}</w:pPr>${innerXml}</w:p>`;
}

/**
 * Render display math block (<m:oMathPara>).
 * When equation numbering is enabled, uses a clean borderless 3-column layout table
 * with <m:oMathPara> centered in column 2 and right-aligned (N) in column 3.
 */
function buildDisplayMathBlockXml(block, cfg) {
  if (!block.omml) {
    return buildParagraphXml(
      buildTextRun(block.fallbackText || block.raw, cfg, { code: true }),
      cfg,
      { align: 'center', spaceBefore: 120, spaceAfter: 120 }
    );
  }

  if (!cfg.equationNumbers || !block.eqNumber) {
    return buildParagraphXml(block.omml, cfg, {
      align: 'center',
      spaceBefore: 120,
      spaceAfter: 120
    });
  }

  const noBorders = [
    '<w:tblBorders>',
    '<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>',
    '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>',
    '<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>',
    '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>',
    '<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>',
    '<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>',
    '</w:tblBorders>'
  ].join('');

  const numRun = buildTextRun(`(${block.eqNumber})`, cfg, {});
  return [
    '<w:tbl>',
    `<w:tblPr><w:tblW w:w="5000" w:type="pct"/>${noBorders}</w:tblPr>`,
    '<w:tblGrid><w:gridCol w:w="1080"/><w:gridCol w:w="6866"/><w:gridCol w:w="1080"/></w:tblGrid>',
    '<w:tr>',
    '<w:tc><w:tcPr><w:tcW w:w="600" w:type="pct"/><w:vAlign w:val="center"/></w:tcPr><w:p/></w:tc>',
    `<w:tc><w:tcPr><w:tcW w:w="3800" w:type="pct"/><w:vAlign w:val="center"/></w:tcPr>${buildParagraphXml(block.omml, cfg, { align: 'center', spaceBefore: 80, spaceAfter: 80 })}</w:tc>`,
    `<w:tc><w:tcPr><w:tcW w:w="600" w:type="pct"/><w:vAlign w:val="center"/></w:tcPr>${buildParagraphXml(numRun, cfg, { align: 'right', spaceBefore: 80, spaceAfter: 80 })}</w:tc>`,
    '</w:tr>',
    '</w:tbl>'
  ].join('');
}

/**
 * Render 3-line academic (booktabs) table:
 * - Thick top rule (12 eighths pt = 1.5pt)
 * - Medium rule below header row (6 eighths pt = 0.75pt)
 * - Thick bottom rule (12 eighths pt = 1.5pt)
 * - Zero vertical borders and zero interior horizontal lines
 */
function buildAcademicTableXml(block, cfg) {
  const { headers, rows } = block;
  const colCount = Math.max(headers.length, ...rows.map(r => r.length), 1);
  const colTwips = Math.floor(9026 / colCount);

  const tblBorders = [
    '<w:tblBorders>',
    '<w:top w:val="single" w:sz="12" w:space="0" w:color="1F2937"/>',
    '<w:bottom w:val="single" w:sz="12" w:space="0" w:color="1F2937"/>',
    '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>',
    '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>',
    '<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>',
    '<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>',
    '</w:tblBorders>'
  ].join('');

  const tblCellMar = [
    '<w:tblCellMar>',
    '<w:top w:w="80" w:type="dxa"/>',
    '<w:left w:w="110" w:type="dxa"/>',
    '<w:bottom w:w="80" w:type="dxa"/>',
    '<w:right w:w="110" w:type="dxa"/>',
    '</w:tblCellMar>'
  ].join('');

  const gridCols = Array(colCount).fill(`<w:gridCol w:w="${colTwips}"/>`).join('');

  const buildRow = (cells, isHeader) => {
    const trPr = isHeader ? '<w:trPr><w:tblHeader/></w:trPr>' : '';
    const tcBorders = isHeader
      ? '<w:tcBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="1F2937"/></w:tcBorders>'
      : '';
    const cellXmls = [];
    for (let c = 0; c < colCount; c++) {
      const cellTokens = cells[c] || [];
      const content = renderInlineTokensToXml(cellTokens, cfg, {
        bold: isHeader,
        sizePt: Math.max(10, cfg.fontSizePt - 1)
      });
      const pXml = buildParagraphXml(content, cfg, {
        align: 'left',
        spaceBefore: 20,
        spaceAfter: 20
      });
      cellXmls.push(`<w:tc><w:tcPr><w:tcW w:w="${colTwips}" w:type="dxa"/>${tcBorders}</w:tcPr>${pXml}</w:tc>`);
    }
    return `<w:tr>${trPr}${cellXmls.join('')}</w:tr>`;
  };

  const allRows = [buildRow(headers, true), ...rows.map(r => buildRow(r, false))].join('');

  return [
    '<w:tbl>',
    `<w:tblPr><w:tblW w:w="5000" w:type="pct"/>${tblBorders}${tblCellMar}</w:tblPr>`,
    `<w:tblGrid>${gridCols}</w:tblGrid>`,
    allRows,
    '</w:tbl>',
    buildParagraphXml('', cfg, { spaceBefore: 0, spaceAfter: 80 })
  ].join('');
}

function buildDocumentXml(blocks, cfg) {
  const bodyParts = [];

  for (const blk of blocks) {
    switch (blk.type) {
      case 'heading': {
        const level = Math.min(3, Math.max(1, blk.level || 1));
        const sizeMap = { 1: cfg.fontSizePt + 4, 2: cfg.fontSizePt + 2, 3: cfg.fontSizePt + 1 };
        const inner = renderInlineTokensToXml(blk.tokens, cfg, {
          bold: true,
          sizePt: sizeMap[level],
          color: '143528'
        });
        bodyParts.push(buildParagraphXml(inner, cfg, {
          styleId: `Heading${level}`,
          align: 'left',
          spaceBefore: level === 1 ? 260 : 200,
          spaceAfter: 100
        }));
        break;
      }

      case 'paragraph': {
        const inner = renderInlineTokensToXml(blk.tokens, cfg);
        bodyParts.push(buildParagraphXml(inner, cfg));
        break;
      }

      case 'display_math': {
        bodyParts.push(buildDisplayMathBlockXml(blk, cfg));
        break;
      }

      case 'bullet_list': {
        for (const itemTokens of blk.items) {
          const inner = renderInlineTokensToXml(itemTokens, cfg);
          bodyParts.push(buildParagraphXml(inner, cfg, {
            numId: 1,
            spaceBefore: 20,
            spaceAfter: 60
          }));
        }
        break;
      }

      case 'ordered_list': {
        for (const itemTokens of blk.items) {
          const inner = renderInlineTokensToXml(itemTokens, cfg);
          bodyParts.push(buildParagraphXml(inner, cfg, {
            numId: 2,
            spaceBefore: 20,
            spaceAfter: 60
          }));
        }
        break;
      }

      case 'blockquote': {
        const inner = renderInlineTokensToXml(blk.tokens, cfg, { italic: true, color: '374151' });
        bodyParts.push(buildParagraphXml(inner, cfg, {
          styleId: 'Quote',
          align: 'left',
          ind: '<w:ind w:left="540" w:right="240"/>',
          pBdr: '<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="1E563F"/></w:pBdr>',
          shd: 'F4F7F5',
          spaceBefore: 80,
          spaceAfter: 100
        }));
        break;
      }

      case 'code_block': {
        const lines = String(blk.text ?? '').split('\n');
        const runs = [];
        lines.forEach((line, idx) => {
          runs.push(buildTextRun(line, cfg, { code: true, sizePt: Math.max(9.5, cfg.fontSizePt - 1.5) }));
          if (idx < lines.length - 1) runs.push('<w:r><w:br/></w:r>');
        });
        bodyParts.push(buildParagraphXml(runs.join(''), cfg, {
          styleId: 'CodeBlock',
          align: 'left',
          ind: '<w:ind w:left="240" w:right="240"/>',
          pBdr: '<w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="64748B"/></w:pBdr>',
          shd: 'F1F5F9',
          spaceBefore: 80,
          spaceAfter: 120
        }));
        break;
      }

      case 'table': {
        bodyParts.push(buildAcademicTableXml(blk, cfg));
        break;
      }

      case 'hr': {
        bodyParts.push(buildParagraphXml('', cfg, {
          pBdr: '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CBD5E1"/></w:pBdr>',
          spaceBefore: 80,
          spaceAfter: 80
        }));
        break;
      }
    }
  }

  // Standard A4 section properties (11906 x 16838 dxa, 1 inch = 1440 dxa margins)
  const sectPr = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    `<w:document xmlns:w="${W_NS}" xmlns:m="${M_NS}" xmlns:r="${R_NS}">`,
    '<w:body>',
    bodyParts.join(''),
    sectPr,
    '</w:body>',
    '</w:document>'
  ].join('');
}

function buildContentTypesXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>',
    '</Types>'
  ].join('');
}

function buildRootRelsXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>',
    '</Relationships>'
  ].join('');
}

function buildDocumentRelsXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>',
    '</Relationships>'
  ].join('');
}

function buildStylesXml(cfg) {
  const font = escapeXml(cfg.fontFamily);
  const szHalf = Math.round(cfg.fontSizePt * 2);
  const h1Half = Math.round((cfg.fontSizePt + 4) * 2);
  const h2Half = Math.round((cfg.fontSizePt + 2) * 2);
  const h3Half = Math.round((cfg.fontSizePt + 1) * 2);
  const lineVal = Math.round(cfg.lineSpacing * 240);
  const lang = escapeXml(cfg.lang);

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    `<w:styles xmlns:w="${W_NS}">`,
    '<w:docDefaults>',
    `<w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/><w:sz w:val="${szHalf}"/><w:szCs w:val="${szHalf}"/><w:lang w:val="${lang}"/></w:rPr></w:rPrDefault>`,
    `<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="${lineVal}" w:lineRule="auto"/><w:jc w:val="${escapeXml(cfg.alignment)}"/></w:pPr></w:pPrDefault>`,
    '</w:docDefaults>',
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">',
    '<w:name w:val="Normal"/><w:qFormat/>',
    '</w:style>',
    '<w:style w:type="paragraph" w:styleId="Heading1">',
    '<w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>',
    '<w:pPr><w:keepNext/><w:spacing w:before="260" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr>',
    `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/><w:b/><w:color w:val="143528"/><w:sz w:val="${h1Half}"/><w:szCs w:val="${h1Half}"/><w:lang w:val="${lang}"/></w:rPr>`,
    '</w:style>',
    '<w:style w:type="paragraph" w:styleId="Heading2">',
    '<w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>',
    '<w:pPr><w:keepNext/><w:spacing w:before="200" w:after="90"/><w:outlineLvl w:val="1"/></w:pPr>',
    `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/><w:b/><w:color w:val="143528"/><w:sz w:val="${h2Half}"/><w:szCs w:val="${h2Half}"/><w:lang w:val="${lang}"/></w:rPr>`,
    '</w:style>',
    '<w:style w:type="paragraph" w:styleId="Heading3">',
    '<w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>',
    '<w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr>',
    `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/><w:b/><w:color w:val="1E563F"/><w:sz w:val="${h3Half}"/><w:szCs w:val="${h3Half}"/><w:lang w:val="${lang}"/></w:rPr>`,
    '</w:style>',
    '<w:style w:type="paragraph" w:styleId="Quote">',
    '<w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/>',
    `<w:rPr><w:i/><w:color w:val="374151"/><w:lang w:val="${lang}"/></w:rPr>`,
    '</w:style>',
    '<w:style w:type="paragraph" w:styleId="CodeBlock">',
    '<w:name w:val="Code Block"/><w:basedOn w:val="Normal"/>',
    `<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="${lang}"/></w:rPr>`,
    '</w:style>',
    '</w:styles>'
  ].join('');
}

function buildNumberingXml(cfg) {
  const font = escapeXml(cfg.fontFamily);
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    `<w:numbering xmlns:w="${W_NS}">`,
    '<w:abstractNum w:abstractNumId="0">',
    '<w:lvl w:ilvl="0">',
    '<w:start w:val="1"/>',
    '<w:numFmt w:val="bullet"/>',
    '<w:lvlText w:val="•"/>',
    '<w:lvlJc w:val="left"/>',
    '<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>',
    `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/></w:rPr>`,
    '</w:lvl>',
    '</w:abstractNum>',
    '<w:abstractNum w:abstractNumId="1">',
    '<w:lvl w:ilvl="0">',
    '<w:start w:val="1"/>',
    '<w:numFmt w:val="decimal"/>',
    '<w:lvlText w:val="%1."/>',
    '<w:lvlJc w:val="left"/>',
    '<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>',
    `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/></w:rPr>`,
    '</w:lvl>',
    '</w:abstractNum>',
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>',
    '<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>',
    '</w:numbering>'
  ].join('');
}

/**
 * Build a complete OOXML .docx binary archive from processed AST blocks.
 */
export async function buildDocxFromAst(blocks, rawConfig = {}) {
  const cfg = normalizeConfig(rawConfig);
  const ZipCtor = getJSZipConstructor();
  const zip = new ZipCtor();

  const contentTypesXml = buildContentTypesXml();
  const rootRelsXml = buildRootRelsXml();
  const docRelsXml = buildDocumentRelsXml();
  const documentXml = buildDocumentXml(blocks, cfg);
  const stylesXml = buildStylesXml(cfg);
  const numberingXml = buildNumberingXml(cfg);

  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', rootRelsXml);
  zip.file('word/_rels/document.xml.rels', docRelsXml);
  zip.file('word/document.xml', documentXml);
  zip.file('word/styles.xml', stylesXml);
  zip.file('word/numbering.xml', numberingXml);

  const uint8 = await zip.generateAsync({
    type: 'uint8array',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });

  const blob = typeof Blob !== 'undefined'
    ? new Blob([uint8], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
    : null;

  return {
    uint8,
    blob,
    parts: {
      '[Content_Types].xml': contentTypesXml,
      '_rels/.rels': rootRelsXml,
      'word/_rels/document.xml.rels': docRelsXml,
      'word/document.xml': documentXml,
      'word/styles.xml': stylesXml,
      'word/numbering.xml': numberingXml
    },
    documentXml
  };
}

export default buildDocxFromAst;
