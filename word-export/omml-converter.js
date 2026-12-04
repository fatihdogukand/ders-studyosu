/**
 * OMML Converter Module
 * Pipeline: LaTeX -> Pure Presentation MathML (zero <annotation>) -> Microsoft Word OMML (<m:oMath> / <m:oMathPara>)
 * Safely catches malformed LaTeX formulas without crashing and returns structured error info.
 */

import { latexToMathML } from './vendor/latex-to-mathml.js';
import { mathmlAstToOmml } from './vendor/mathml-to-omml.js';

/**
 * Extract readable plain text from MathML AST (for plain-text clipboard & numeric verification).
 */
export function extractAstPlainText(node) {
  if (!node) return '';
  if (node.text !== undefined) return node.text;
  if (node.tag === 'mfrac' && node.children?.length === 2) {
    return `(${extractAstPlainText(node.children[0])})/(${extractAstPlainText(node.children[1])})`;
  }
  if (node.tag === 'msup' && node.children?.length === 2) {
    return `${extractAstPlainText(node.children[0])}^${extractAstPlainText(node.children[1])}`;
  }
  if (node.tag === 'msub' && node.children?.length === 2) {
    return `${extractAstPlainText(node.children[0])}_${extractAstPlainText(node.children[1])}`;
  }
  if (node.tag === 'msubsup' && node.children?.length === 3) {
    return `${extractAstPlainText(node.children[0])}_${extractAstPlainText(node.children[1])}^${extractAstPlainText(node.children[2])}`;
  }
  if (node.tag === 'msqrt' && node.children?.length === 1) {
    return `√(${extractAstPlainText(node.children[0])})`;
  }
  if (node.tag === 'mfenced') {
    const open = node.attrs?.open || '';
    const close = node.attrs?.close || '';
    const inner = (node.children || []).map(extractAstPlainText).join('');
    return `${open}${inner}${close}`;
  }
  return (node.children || []).map(extractAstPlainText).join('');
}

/**
 * Convert LaTeX to both clean Presentation MathML (no <annotation>) and Word OMML.
 * Never throws; returns { ok, omml, mathml, plainText, error }.
 */
export function convertLatexToOmml(latex, { displayMode = false } = {}) {
  const source = String(latex ?? '').trim();
  if (!source) {
    return {
      ok: false,
      omml: null,
      mathml: null,
      plainText: '',
      error: 'Boş denklem ifadesi.'
    };
  }

  try {
    const { ast, mathml } = latexToMathML(source, { displayMode });

    // Defensive safety check: ensure zero <annotation> or <semantics> tags ever leak into MathML
    if (/<annotation\b|<semantics\b/i.test(mathml)) {
      throw new Error('MathML çıktısında yasaklı annotation/semantics etiketi tespit edildi.');
    }

    const omml = mathmlAstToOmml(ast, { displayMode });
    const plainText = extractAstPlainText(ast);

    return {
      ok: true,
      omml,
      mathml,
      plainText,
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      omml: null,
      mathml: null,
      plainText: source,
      error: err?.message || String(err)
    };
  }
}

export default convertLatexToOmml;
