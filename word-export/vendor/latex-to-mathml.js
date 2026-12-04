/**
 * Pure ESM LaTeX -> Presentation MathML AST & XML Converter
 * Produces clean Presentation MathML without <semantics> or <annotation>.
 * Zero external dependencies, works in Browser ESM, Offline PWA, and Node ESM.
 */

export class LatexParseError extends Error {
  constructor(message, pos = -1) {
    super(message);
    this.name = 'LatexParseError';
    this.pos = pos;
  }
}

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const GREEK_MAP = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', varpi: 'ϖ',
  rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ',
  phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω'
};

const OPERATOR_MAP = {
  cdot: '·', cdotp: '·', times: '×', div: '÷', pm: '±', mp: '∓',
  ast: '∗', star: '⋆', circ: '°', bullet: '•', oplus: '⊕', otimes: '⊗',
  approx: '≈', neq: '≠', ne: '≠', leq: '≤', le: '≤', geq: '≥', ge: '≥',
  ll: '≪', gg: '≫', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅',
  propto: '∝', doteq: '≐', asymp: '≍',
  to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔',
  Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', mapsto: '↦',
  longrightarrow: '⟶', longleftarrow: '⟵', uparrow: '↑', downarrow: '↓',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
  cup: '∪', cap: '∩', setminus: '∖', empty: '∅', varnothing: '∅',
  forall: '∀', exists: '∃', neg: '¬', lnot: '¬', land: '∧', lor: '∨',
  perp: '⊥', parallel: '∥', angle: '∠', triangle: '△',
  therefore: '∴', because: '∵',
  ldots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱', dots: '…',
  prime: '′', degree: '°', micro: 'μ', ohm: 'Ω', angstrom: 'Å',
  mid: '|', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉'
};

const IDENTIFIER_SYMBOLS = {
  infty: '∞', partial: '∂', nabla: '∇', hbar: 'ℏ', ell: 'ℓ',
  Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', wp: '℘', imath: 'ı', jmath: 'ȷ'
};

const NARY_OPERATORS = {
  sum: '∑', prod: '∏', coprod: '∐',
  int: '∫', iint: '∬', iiint: '∭', oint: '∮',
  bigcup: '⋃', bigcap: '⋂', bigoplus: '⨁', bigotimes: '⨂', bigvee: '⋁', bigwedge: '⋀'
};

const NAMED_FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'coth',
  'ln', 'log', 'exp', 'lim', 'limsup', 'liminf',
  'max', 'min', 'sup', 'inf', 'det', 'dim', 'gcd', 'deg', 'arg', 'mod', 'Pr', 'ker', 'hom', 'sgn'
]);

const LIMIT_FUNCTIONS = new Set(['lim', 'limsup', 'liminf', 'max', 'min', 'sup', 'inf']);

const ACCENT_MAP = {
  hat: '^', widehat: '^',
  bar: '¯',
  vec: '→', overrightarrow: '→',
  tilde: '~', widetilde: '~',
  dot: '˙', ddot: '¨',
  acute: '´', grave: '`', check: 'ˇ', breve: '˘'
};

const TEXT_COMMANDS = new Set([
  'text', 'textrm', 'textup', 'textnormal', 'mbox', 'hbox', 'unit', 'si'
]);

const FONT_COMMANDS = {
  mathrm: 'normal',
  mathbf: 'bold',
  textbf: 'bold',
  boldsymbol: 'bold-italic',
  bm: 'bold-italic',
  mathit: 'italic',
  textit: 'italic',
  mathsf: 'sans-serif',
  mathtt: 'monospace',
  mathcal: 'script',
  mathbb: 'double-struck',
  mathfrak: 'fraktur'
};

const SPACE_COMMANDS = new Set([',', ';', ':', '!', ' ', 'quad', 'qquad', 'enspace', 'thinspace', 'medspace', 'thickspace']);
const STYLE_COMMANDS = new Set(['displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle', 'limits', 'nolimits']);
const SIZE_DELIM_COMMANDS = new Set(['big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'biggl', 'biggr', 'Biggl', 'Biggr']);

const MATRIX_DELIMS = {
  pmatrix: ['(', ')'],
  bmatrix: ['[', ']'],
  Bmatrix: ['{', '}'],
  vmatrix: ['|', '|'],
  Vmatrix: ['‖', '‖'],
  cases: ['{', ''],
  matrix: ['', ''],
  smallmatrix: ['', ''],
  aligned: ['', ''],
  align: ['', ''],
  'align*': ['', ''],
  gathered: ['', ''],
  array: ['', '']
};

/**
 * Tokenize LaTeX string into structured tokens.
 */
function tokenize(src) {
  const tokens = [];
  let i = 0;
  const len = src.length;

  while (i < len) {
    const ch = src[i];

    // Whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Command starting with backslash
    if (ch === '\\') {
      const start = i;
      i++;
      if (i >= len) break;
      const next = src[i];
      if (/[a-zA-Z]/.test(next)) {
        let name = '';
        while (i < len && /[a-zA-Z]/.test(src[i])) {
          name += src[i++];
        }
        tokens.push({ type: 'cmd', value: name, pos: start });
      } else {
        // Single-char control symbol: \\, \{, \}, \%, \,, \;, \ , etc.
        i++;
        tokens.push({ type: 'cmd', value: next, pos: start });
      }
      continue;
    }

    // Structural characters
    if (ch === '{' || ch === '}' || ch === '^' || ch === '_' || ch === '&') {
      tokens.push({ type: ch, value: ch, pos: i });
      i++;
      continue;
    }

    // Numbers (including decimal points like 3.84)
    if (/[0-9]/.test(ch)) {
      const start = i;
      let num = '';
      while (i < len && /[0-9]/.test(src[i])) num += src[i++];
      if (i < len && src[i] === '.' && i + 1 < len && /[0-9]/.test(src[i + 1])) {
        num += src[i++];
        while (i < len && /[0-9]/.test(src[i])) num += src[i++];
      }
      tokens.push({ type: 'num', value: num, pos: start });
      continue;
    }

    // Single ASCII letter (math identifier) or Turkish/Unicode letter
    if (/[a-zA-Z\u00C0-\u024F\u0370-\u03FF]/.test(ch)) {
      tokens.push({ type: 'ident', value: ch, pos: i });
      i++;
      continue;
    }

    // Prime '
    if (ch === "'") {
      let primes = '';
      const start = i;
      while (i < len && src[i] === "'") {
        primes += '′';
        i++;
      }
      tokens.push({ type: 'prime', value: primes, pos: start });
      continue;
    }

    // Operators / punctuation / brackets
    tokens.push({ type: 'op', value: ch, pos: i });
    i++;
  }

  return tokens;
}

class LatexParser {
  constructor(src) {
    this.src = src;
    this.tokens = tokenize(src);
    this.pos = 0;
  }

  peek(offset = 0) {
    return this.tokens[this.pos + offset] || null;
  }

  next() {
    return this.tokens[this.pos++] || null;
  }

  parseExpression(stopFn = null) {
    const nodes = [];
    while (this.pos < this.tokens.length) {
      const tok = this.peek();
      if (stopFn && stopFn(tok)) break;
      if (tok.type === '}') {
        throw new LatexParseError('Beklenmeyen kapanış süslü parantezi "}"', tok.pos);
      }
      const node = this.parseScriptedAtom();
      if (node) nodes.push(node);
    }
    return this.wrapMrow(nodes);
  }

  wrapMrow(nodes) {
    if (!nodes || nodes.length === 0) return { tag: 'mrow', children: [] };
    if (nodes.length === 1) return nodes[0];
    return { tag: 'mrow', children: nodes };
  }

  parseScriptedAtom() {
    let base = this.parseAtom();
    if (!base) return null;

    let sub = null;
    let sup = null;

    while (this.pos < this.tokens.length) {
      const tok = this.peek();
      if (tok.type === 'prime') {
        this.next();
        const primeNode = { tag: 'mo', text: tok.value };
        sup = sup ? this.wrapMrow([sup, primeNode]) : primeNode;
      } else if (tok.type === '_') {
        this.next();
        const arg = this.parseRequiredGroupOrAtom('Alt simge (_) argümanı eksik');
        sub = sub ? this.wrapMrow([sub, arg]) : arg;
      } else if (tok.type === '^') {
        this.next();
        const arg = this.parseRequiredGroupOrAtom('Üst simge (^) argümanı eksik');
        sup = sup ? this.wrapMrow([sup, arg]) : arg;
      } else {
        break;
      }
    }

    if (!sub && !sup) return base;

    const isNary = base._isNary === true;
    const isLimitFn = base._isLimitFn === true;

    if (isNary || isLimitFn) {
      if (sub && sup) return { tag: 'munderover', children: [base, sub, sup], _isNary: isNary };
      if (sub) return { tag: 'munder', children: [base, sub], _isNary: isNary };
      if (sup) return { tag: 'mover', children: [base, sup], _isNary: isNary };
    }

    if (sub && sup) return { tag: 'msubsup', children: [base, sub, sup] };
    if (sub) return { tag: 'msub', children: [base, sub] };
    return { tag: 'msup', children: [base, sup] };
  }

  parseRequiredGroupOrAtom(errMsg) {
    const tok = this.peek();
    if (!tok || tok.type === '}') {
      throw new LatexParseError(errMsg, tok ? tok.pos : this.src.length);
    }
    if (tok.type === '{') {
      return this.parseBraceGroup();
    }
    return this.parseAtom();
  }

  parseBraceGroup() {
    const open = this.next();
    if (!open || open.type !== '{') {
      throw new LatexParseError('Açılış süslü parantezi "{" bekleniyordu', open ? open.pos : this.src.length);
    }
    const nodes = [];
    while (this.pos < this.tokens.length) {
      const tok = this.peek();
      if (tok.type === '}') {
        this.next();
        return this.wrapMrow(nodes);
      }
      const node = this.parseScriptedAtom();
      if (node) nodes.push(node);
    }
    throw new LatexParseError('Kapanmamış süslü parantez "{"', open.pos);
  }

  /**
   * Read raw text inside { ... } for \text{...} preserving internal spaces.
   */
  readRawBraceText(cmdPos) {
    // Locate the '{' in original source after cmdPos
    let idx = this.src.indexOf('{', cmdPos);
    if (idx === -1) {
      // Fallback: consume next single token
      const t = this.next();
      return t ? t.value : '';
    }
    // Sync token stream past the brace group
    const openTok = this.peek();
    if (!openTok || openTok.type !== '{') {
      const t = this.next();
      return t ? t.value : '';
    }
    const startSrcPos = openTok.pos;
    let depth = 0;
    let endSrcPos = -1;
    for (let i = startSrcPos; i < this.src.length; i++) {
      if (this.src[i] === '\\' && i + 1 < this.src.length) {
        i++;
        continue;
      }
      if (this.src[i] === '{') depth++;
      else if (this.src[i] === '}') {
        depth--;
        if (depth === 0) {
          endSrcPos = i;
          break;
        }
      }
    }
    if (endSrcPos === -1) {
      throw new LatexParseError('Kapanmamış \\text{...} bloğu', startSrcPos);
    }
    // Advance token cursor past endSrcPos
    while (this.pos < this.tokens.length && this.tokens[this.pos].pos <= endSrcPos) {
      this.pos++;
    }
    return this.src
      .slice(startSrcPos + 1, endSrcPos)
      .replace(/\\%/g, '%')
      .replace(/\\_/g, '_')
      .replace(/\\&/g, '&')
      .replace(/\\\{/g, '{')
      .replace(/\\\}/g, '}')
      .replace(/\\ /g, ' ');
  }

  parseOptionalBracketGroup() {
    const tok = this.peek();
    if (!tok || tok.type !== 'op' || tok.value !== '[') return null;
    this.next();
    const nodes = [];
    while (this.pos < this.tokens.length) {
      const t = this.peek();
      if (t.type === 'op' && t.value === ']') {
        this.next();
        return this.wrapMrow(nodes);
      }
      const n = this.parseScriptedAtom();
      if (n) nodes.push(n);
    }
    throw new LatexParseError('Kapanmamış köşeli parantez "["', tok.pos);
  }

  readDelimiter() {
    const tok = this.next();
    if (!tok) return '';
    if (tok.type === 'op') {
      if (tok.value === '.') return '';
      return tok.value;
    }
    if (tok.type === 'cmd') {
      if (tok.value === '{' || tok.value === '}') return tok.value;
      if (tok.value === '|') return '‖';
      if (tok.value === 'lbrace') return '{';
      if (tok.value === 'rbrace') return '}';
      if (OPERATOR_MAP[tok.value]) return OPERATOR_MAP[tok.value];
      return tok.value;
    }
    return tok.value;
  }

  parseAtom() {
    const tok = this.peek();
    if (!tok) return null;

    if (tok.type === '{') {
      return this.parseBraceGroup();
    }

    if (tok.type === 'num') {
      this.next();
      return { tag: 'mn', text: tok.value };
    }

    if (tok.type === 'ident') {
      this.next();
      return { tag: 'mi', text: tok.value };
    }

    if (tok.type === 'op') {
      this.next();
      let val = tok.value;
      if (val === '-') val = '−';
      return { tag: 'mo', text: val };
    }

    if (tok.type === 'prime') {
      this.next();
      return { tag: 'mo', text: tok.value };
    }

    if (tok.type === 'cmd') {
      this.next();
      return this.parseCommand(tok);
    }

    // Stray & outside environment
    this.next();
    return { tag: 'mo', text: tok.value };
  }

  parseCommand(tok) {
    const cmd = tok.value;

    // Spaces and style hints
    if (SPACE_COMMANDS.has(cmd)) {
      if (cmd === '!') return null;
      const sp = cmd === 'qquad' ? '\u2001\u2001' : (cmd === 'quad' ? '\u2001' : '\u2009');
      return { tag: 'mtext', text: sp };
    }
    if (STYLE_COMMANDS.has(cmd)) return null;
    if (SIZE_DELIM_COMMANDS.has(cmd)) {
      const d = this.readDelimiter();
      return d ? { tag: 'mo', text: d } : null;
    }

    // Escaped symbols
    if (cmd === '%' || cmd === '_' || cmd === '&' || cmd === '$' || cmd === '#' || cmd === '{' || cmd === '}') {
      return { tag: 'mo', text: cmd };
    }
    if (cmd === '|') return { tag: 'mo', text: '‖' };
    if (cmd === '\\') return { tag: 'mspace', attrs: { linebreak: 'newline' } };

    // Fractions
    if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac' || cmd === 'cfrac') {
      const num = this.parseRequiredGroupOrAtom(`\\${cmd} pay argümanı eksik`);
      const den = this.parseRequiredGroupOrAtom(`\\${cmd} payda argümanı eksik`);
      return { tag: 'mfrac', children: [num, den] };
    }

    // Binomial
    if (cmd === 'binom' || cmd === 'dbinom' || cmd === 'tbinom') {
      const top = this.parseRequiredGroupOrAtom('\\binom üst argümanı eksik');
      const bot = this.parseRequiredGroupOrAtom('\\binom alt argümanı eksik');
      return {
        tag: 'mfenced',
        attrs: { open: '(', close: ')' },
        children: [{ tag: 'mfrac', attrs: { linethickness: '0' }, children: [top, bot] }]
      };
    }

    // Square root / nth root
    if (cmd === 'sqrt') {
      const index = this.parseOptionalBracketGroup();
      const body = this.parseRequiredGroupOrAtom('\\sqrt içeriği eksik');
      if (index) return { tag: 'mroot', children: [body, index] };
      return { tag: 'msqrt', children: [body] };
    }

    // \left ... \right
    if (cmd === 'left') {
      const openDelim = this.readDelimiter();
      const innerNodes = [];
      let closed = false;
      while (this.pos < this.tokens.length) {
        const t = this.peek();
        if (t.type === 'cmd' && t.value === 'right') {
          this.next();
          const closeDelim = this.readDelimiter();
          closed = true;
          return {
            tag: 'mfenced',
            attrs: { open: openDelim, close: closeDelim },
            children: [this.wrapMrow(innerNodes)]
          };
        }
        const n = this.parseScriptedAtom();
        if (n) innerNodes.push(n);
      }
      if (!closed) {
        throw new LatexParseError('\\left için eşleşen \\right bulunamadı', tok.pos);
      }
    }

    if (cmd === 'right') {
      throw new LatexParseError('Eşleşmeyen \\right komutu', tok.pos);
    }

    // Text commands
    if (TEXT_COMMANDS.has(cmd)) {
      const rawText = this.readRawBraceText(tok.pos);
      return { tag: 'mtext', text: rawText };
    }

    // \operatorname{...}
    if (cmd === 'operatorname') {
      const rawText = this.readRawBraceText(tok.pos).trim();
      return { tag: 'mi', attrs: { mathvariant: 'normal' }, text: rawText };
    }

    // Chemistry \ce{...} basic fallback
    if (cmd === 'ce') {
      const rawText = this.readRawBraceText(tok.pos).trim();
      return { tag: 'mtext', text: rawText };
    }

    // Font variant commands (\mathrm, \mathbf, etc.)
    if (FONT_COMMANDS[cmd]) {
      const variant = FONT_COMMANDS[cmd];
      if (this.peek()?.type === '{') {
        const inner = this.parseBraceGroup();
        return this.applyVariant(inner, variant);
      }
      const atom = this.parseAtom();
      return atom ? this.applyVariant(atom, variant) : null;
    }

    // Overline / underline
    if (cmd === 'overline') {
      const body = this.parseRequiredGroupOrAtom('\\overline argümanı eksik');
      return { tag: 'mover', attrs: { _bar: 'top' }, children: [body, { tag: 'mo', text: '¯' }] };
    }
    if (cmd === 'underline') {
      const body = this.parseRequiredGroupOrAtom('\\underline argümanı eksik');
      return { tag: 'munder', attrs: { _bar: 'bot' }, children: [body, { tag: 'mo', text: '_' }] };
    }

    // Accents (\bar, \hat, \vec, \tilde, \dot, \ddot)
    if (ACCENT_MAP[cmd]) {
      const body = this.parseRequiredGroupOrAtom(`\\${cmd} argümanı eksik`);
      return {
        tag: 'mover',
        attrs: { accent: 'true', _accChr: ACCENT_MAP[cmd] },
        children: [body, { tag: 'mo', text: ACCENT_MAP[cmd] }]
      };
    }

    // \overset / \underset / \stackrel
    if (cmd === 'overset' || cmd === 'stackrel') {
      const top = this.parseRequiredGroupOrAtom(`\\${cmd} üst argümanı eksik`);
      const base = this.parseRequiredGroupOrAtom(`\\${cmd} taban argümanı eksik`);
      return { tag: 'mover', children: [base, top] };
    }
    if (cmd === 'underset') {
      const bot = this.parseRequiredGroupOrAtom('\\underset alt argümanı eksik');
      const base = this.parseRequiredGroupOrAtom('\\underset taban argümanı eksik');
      return { tag: 'munder', children: [base, bot] };
    }

    // Environments: \begin{...} ... \end{...}
    if (cmd === 'begin') {
      const envName = this.readRawBraceText(tok.pos).trim();
      return this.parseEnvironment(envName, tok.pos);
    }

    // Greek letters
    if (GREEK_MAP[cmd]) {
      const isUpper = /^[A-Z]/.test(cmd);
      return {
        tag: 'mi',
        attrs: isUpper ? { mathvariant: 'normal' } : {},
        text: GREEK_MAP[cmd]
      };
    }

    // N-ary operators (\sum, \int, \prod...)
    if (NARY_OPERATORS[cmd]) {
      return { tag: 'mo', text: NARY_OPERATORS[cmd], _isNary: true };
    }

    // Named functions (\sin, \cos, \lim, \ln, \log...)
    if (NAMED_FUNCTIONS.has(cmd)) {
      return {
        tag: 'mi',
        attrs: { mathvariant: 'normal' },
        text: cmd,
        _isLimitFn: LIMIT_FUNCTIONS.has(cmd)
      };
    }

    // Standard math operators
    if (OPERATOR_MAP[cmd]) {
      return { tag: 'mo', text: OPERATOR_MAP[cmd] };
    }

    // Identifier symbols (\infty, \partial, \nabla...)
    if (IDENTIFIER_SYMBOLS[cmd]) {
      return { tag: 'mi', attrs: { mathvariant: 'normal' }, text: IDENTIFIER_SYMBOLS[cmd] };
    }

    // \not followed by operator
    if (cmd === 'not') {
      const nextAtom = this.parseAtom();
      if (nextAtom?.text === '=') return { tag: 'mo', text: '≠' };
      if (nextAtom?.text === '∈') return { tag: 'mo', text: '∉' };
      return nextAtom || { tag: 'mo', text: '¬' };
    }

    // Unknown command -> safe upright text (do not silently drop content)
    return { tag: 'mi', attrs: { mathvariant: 'normal' }, text: cmd };
  }

  applyVariant(node, variant) {
    if (!node) return node;
    if (node.tag === 'mi' || node.tag === 'mn' || node.tag === 'mtext') {
      return { ...node, attrs: { ...(node.attrs || {}), mathvariant: variant } };
    }
    if (Array.isArray(node.children)) {
      return { ...node, children: node.children.map(c => this.applyVariant(c, variant)) };
    }
    return node;
  }

  parseEnvironment(envName, startPos) {
    // Skip column spec for array: \begin{array}{cc}
    if (envName === 'array' && this.peek()?.type === '{') {
      this.readRawBraceText(this.peek().pos);
    }

    const rows = [];
    let currentRow = [];
    let currentCell = [];

    let closed = false;
    while (this.pos < this.tokens.length) {
      const tok = this.peek();
      if (tok.type === 'cmd' && tok.value === 'end') {
        this.next();
        const endName = this.readRawBraceText(tok.pos).trim();
        if (endName !== envName) {
          throw new LatexParseError(`\\begin{${envName}} ile \\end{${endName}} eşleşmiyor`, tok.pos);
        }
        closed = true;
        break;
      }
      if (tok.type === '&') {
        this.next();
        currentRow.push(this.wrapMrow(currentCell));
        currentCell = [];
        continue;
      }
      if (tok.type === 'cmd' && tok.value === '\\') {
        this.next();
        // Optional row spacing \\[4pt]
        if (this.peek()?.type === 'op' && this.peek().value === '[') {
          this.parseOptionalBracketGroup();
        }
        currentRow.push(this.wrapMrow(currentCell));
        rows.push(currentRow);
        currentRow = [];
        currentCell = [];
        continue;
      }
      const atom = this.parseScriptedAtom();
      if (atom) currentCell.push(atom);
    }

    if (!closed) {
      throw new LatexParseError(`Kapanmamış \\begin{${envName}} ortamı`, startPos);
    }

    if (currentCell.length || currentRow.length) {
      currentRow.push(this.wrapMrow(currentCell));
      rows.push(currentRow);
    }

    const mtable = {
      tag: 'mtable',
      children: rows.map(row => ({
        tag: 'mtr',
        children: row.map(cell => ({ tag: 'mtd', children: [cell] }))
      }))
    };

    const delims = MATRIX_DELIMS[envName] || ['', ''];
    if (delims[0] || delims[1]) {
      return {
        tag: 'mfenced',
        attrs: { open: delims[0], close: delims[1] },
        children: [mtable]
      };
    }
    return mtable;
  }
}

/**
 * Serialize MathML AST node to clean Presentation MathML XML string.
 * Note: <mfenced> is rendered as standard <mrow><mo>open</mo>...<mo>close</mo></mrow>
 * for full MathML Core / browser / Word clipboard compatibility.
 */
export function serializeMathMLNode(node) {
  if (!node) return '';

  if (node.tag === 'mfenced') {
    const open = node.attrs?.open || '';
    const close = node.attrs?.close || '';
    const inner = (node.children || []).map(serializeMathMLNode).join('');
    const parts = [];
    if (open) parts.push(`<mo stretchy="true">${escapeXml(open)}</mo>`);
    parts.push(inner);
    if (close) parts.push(`<mo stretchy="true">${escapeXml(close)}</mo>`);
    return `<mrow>${parts.join('')}</mrow>`;
  }

  const attrs = [];
  if (node.attrs) {
    for (const [k, v] of Object.entries(node.attrs)) {
      if (k.startsWith('_')) continue; // internal OMML hint only
      if (v !== undefined && v !== null && v !== '') {
        attrs.push(` ${k}="${escapeXml(v)}"`);
      }
    }
  }
  const attrStr = attrs.join('');

  if (node.text !== undefined) {
    return `<${node.tag}${attrStr}>${escapeXml(node.text)}</${node.tag}>`;
  }

  const childrenXml = (node.children || []).map(serializeMathMLNode).join('');
  if (!childrenXml) {
    return `<${node.tag}${attrStr}/>`;
  }
  return `<${node.tag}${attrStr}>${childrenXml}</${node.tag}>`;
}

/**
 * Parse LaTeX into a Presentation MathML AST and pure Presentation MathML XML string.
 * Guaranteed zero <semantics> and zero <annotation> elements.
 */
export function latexToMathML(latex, { displayMode = false } = {}) {
  const cleaned = String(latex ?? '').trim();
  if (!cleaned) {
    throw new LatexParseError('Boş LaTeX ifadesi', 0);
  }
  const parser = new LatexParser(cleaned);
  const bodyAst = parser.parseExpression();
  const rootAst = {
    tag: 'math',
    attrs: {
      xmlns: 'http://www.w3.org/1998/Math/MathML',
      display: displayMode ? 'block' : 'inline'
    },
    children: [bodyAst]
  };
  const mathml = serializeMathMLNode(rootAst);
  return { ast: rootAst, mathml };
}

export default latexToMathML;
