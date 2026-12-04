/**
 * Pure ESM Presentation MathML AST -> Microsoft Word OMML Converter
 * Strictly conforms to ECMA-376 Part 1 Section 22.1 (Office Math).
 * Zero external dependencies, works in Browser ESM, Offline PWA, and Node ESM.
 */

import { escapeXml } from './latex-to-mathml.js';

const MATH_FONT_RPR = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>';

function buildMathRun(text, { upright = false, bold = false, italic = false, isPlainText = false } = {}) {
  if (text === undefined || text === null || text === '') return '';
  let mRPr = '';
  if (isPlainText) {
    mRPr = '<m:rPr><m:nor/></m:rPr>';
  } else if (bold && italic) {
    mRPr = '<m:rPr><m:sty m:val="bi"/></m:rPr>';
  } else if (bold) {
    mRPr = '<m:rPr><m:sty m:val="b"/></m:rPr>';
  } else if (upright) {
    mRPr = '<m:rPr><m:sty m:val="p"/></m:rPr>';
  }
  const needsPreserve = /^\s|\s$/.test(text);
  const spaceAttr = needsPreserve ? ' xml:space="preserve"' : '';
  return `<m:r>${mRPr}${MATH_FONT_RPR}<m:t${spaceAttr}>${escapeXml(text)}</m:t></m:r>`;
}

function isNaryNode(node) {
  if (!node) return false;
  if (node._isNary) return true;
  if (node.tag === 'mo' && /^[∑∏∐∫∬∭∮⋃⋂⨁⨂⋁⋀]$/.test(node.text || '')) return true;
  if ((node.tag === 'munderover' || node.tag === 'munder' || node.tag === 'mover') && node.children?.[0]) {
    return isNaryNode(node.children[0]);
  }
  return false;
}

function getNaryChar(node) {
  if (!node) return '∑';
  if (node.tag === 'mo') return node.text || '∑';
  if (node.children?.[0]) return getNaryChar(node.children[0]);
  return '∑';
}

function convertChildrenList(nodes) {
  if (!Array.isArray(nodes) || !nodes.length) return '';
  const parts = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    // If an n-ary operator is followed by an operand inside the same mrow, attach the remaining integrand/summand as <m:e>
    if (isNaryNode(node)) {
      const rest = nodes.slice(i + 1);
      parts.push(convertNaryNode(node, rest));
      break;
    }
    parts.push(convertNode(node));
  }
  return parts.join('');
}

function convertNaryNode(node, operandNodes) {
  const chr = getNaryChar(node);
  let subNode = null;
  let supNode = null;
  if (node.tag === 'munderover') {
    subNode = node.children[1] || null;
    supNode = node.children[2] || null;
  } else if (node.tag === 'munder') {
    subNode = node.children[1] || null;
  } else if (node.tag === 'mover') {
    supNode = node.children[1] || null;
  }

  const isIntegral = /^[∫∬∭∮]$/.test(chr);
  const limLoc = isIntegral ? 'subSup' : 'undOvr';
  const subHide = subNode ? '0' : '1';
  const supHide = supNode ? '0' : '1';

  const naryPr = `<m:naryPr><m:chr m:val="${escapeXml(chr)}"/><m:limLoc m:val="${limLoc}"/><m:subHide m:val="${subHide}"/><m:supHide m:val="${supHide}"/></m:naryPr>`;
  const subXml = subNode ? `<m:sub>${convertNode(subNode)}</m:sub>` : '<m:sub/>';
  const supXml = supNode ? `<m:sup>${convertNode(supNode)}</m:sup>` : '<m:sup/>';
  const eInner = operandNodes && operandNodes.length ? convertChildrenList(operandNodes) : '';
  const eXml = eInner ? `<m:e>${eInner}</m:e>` : '<m:e/>';

  return `<m:nary>${naryPr}${subXml}${supXml}${eXml}</m:nary>`;
}

function convertNode(node) {
  if (!node) return '';

  switch (node.tag) {
    case 'math':
    case 'mrow':
    case 'mstyle':
    case 'mpadded':
      return convertChildrenList(node.children || []);

    case 'mn': {
      const mv = node.attrs?.mathvariant || '';
      return buildMathRun(node.text, {
        upright: mv !== 'italic' && mv !== 'bold-italic',
        bold: mv === 'bold' || mv === 'bold-italic',
        italic: mv === 'italic' || mv === 'bold-italic'
      });
    }

    case 'mi': {
      const mv = node.attrs?.mathvariant || '';
      const txt = node.text || '';
      const defaultUpright = mv === 'normal' || txt.length > 1;
      return buildMathRun(txt, {
        upright: defaultUpright || mv === 'sans-serif' || mv === 'monospace',
        bold: mv === 'bold' || mv === 'bold-italic',
        italic: mv === 'italic' || mv === 'bold-italic'
      });
    }

    case 'mo':
      if (isNaryNode(node)) {
        return convertNaryNode(node, []);
      }
      return buildMathRun(node.text, { upright: true });

    case 'mtext':
      return buildMathRun(node.text, { isPlainText: true });

    case 'mspace':
      return buildMathRun(' ', { isPlainText: true });

    case 'mfrac': {
      const [num, den] = node.children || [];
      const noBar = node.attrs?.linethickness === '0';
      const fType = noBar ? 'noBar' : 'bar';
      return `<m:f><m:fPr><m:type m:val="${fType}"/></m:fPr><m:num>${convertNode(num)}</m:num><m:den>${convertNode(den)}</m:den></m:f>`;
    }

    case 'msup': {
      const [base, sup] = node.children || [];
      return `<m:sSup><m:e>${convertNode(base)}</m:e><m:sup>${convertNode(sup)}</m:sup></m:sSup>`;
    }

    case 'msub': {
      const [base, sub] = node.children || [];
      return `<m:sSub><m:e>${convertNode(base)}</m:e><m:sub>${convertNode(sub)}</m:sub></m:sSub>`;
    }

    case 'msubsup': {
      const [base, sub, sup] = node.children || [];
      return `<m:sSubSup><m:e>${convertNode(base)}</m:e><m:sub>${convertNode(sub)}</m:sub><m:sup>${convertNode(sup)}</m:sup></m:sSubSup>`;
    }

    case 'msqrt': {
      const [body] = node.children || [];
      return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${convertNode(body)}</m:e></m:rad>`;
    }

    case 'mroot': {
      const [body, deg] = node.children || [];
      return `<m:rad><m:radPr><m:degHide m:val="0"/></m:radPr><m:deg>${convertNode(deg)}</m:deg><m:e>${convertNode(body)}</m:e></m:rad>`;
    }

    case 'mfenced': {
      const beg = node.attrs?.open ?? '(';
      const end = node.attrs?.close ?? ')';
      const dPrParts = [];
      dPrParts.push(`<m:begChr m:val="${escapeXml(beg)}"/>`);
      dPrParts.push(`<m:endChr m:val="${escapeXml(end)}"/>`);
      const inner = convertChildrenList(node.children || []);
      return `<m:d><m:dPr>${dPrParts.join('')}</m:dPr><m:e>${inner}</m:e></m:d>`;
    }

    case 'mover': {
      const [base, over] = node.children || [];
      if (node.attrs?._bar === 'top') {
        return `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>${convertNode(base)}</m:e></m:bar>`;
      }
      if (node.attrs?.accent === 'true' || node.attrs?._accChr) {
        const chr = node.attrs?._accChr || over?.text || '^';
        return `<m:acc><m:accPr><m:chr m:val="${escapeXml(chr)}"/></m:accPr><m:e>${convertNode(base)}</m:e></m:acc>`;
      }
      return `<m:limUpp><m:e>${convertNode(base)}</m:e><m:lim>${convertNode(over)}</m:lim></m:limUpp>`;
    }

    case 'munder': {
      const [base, under] = node.children || [];
      if (node.attrs?._bar === 'bot') {
        return `<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr><m:e>${convertNode(base)}</m:e></m:bar>`;
      }
      return `<m:limLow><m:e>${convertNode(base)}</m:e><m:lim>${convertNode(under)}</m:lim></m:limLow>`;
    }

    case 'munderover': {
      if (isNaryNode(node)) {
        return convertNaryNode(node, []);
      }
      const [base, under, over] = node.children || [];
      return `<m:limUpp><m:e><m:limLow><m:e>${convertNode(base)}</m:e><m:lim>${convertNode(under)}</m:lim></m:limLow></m:e><m:lim>${convertNode(over)}</m:lim></m:limUpp>`;
    }

    case 'mtable': {
      const rows = (node.children || []).map(mtr => {
        const cells = (mtr.children || []).map(mtd => `<m:e>${convertChildrenList(mtd.children || [])}</m:e>`).join('');
        return `<m:mr>${cells}</m:mr>`;
      }).join('');
      return `<m:m>${rows}</m:m>`;
    }

    default:
      return convertChildrenList(node.children || []);
  }
}

/**
 * Convert a MathML AST into inline <m:oMath> or block <m:oMathPara>.
 */
export function mathmlAstToOmml(ast, { displayMode = false } = {}) {
  const inner = convertNode(ast);
  const oMath = `<m:oMath>${inner}</m:oMath>`;
  if (displayMode) {
    return `<m:oMathPara><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr>${oMath}</m:oMathPara>`;
  }
  return oMath;
}

export default mathmlAstToOmml;
