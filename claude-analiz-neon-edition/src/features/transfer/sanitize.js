export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function looksLikeMarkdown(text = '') {
  const s = String(text || '');
  return (
    /^#{1,4}\s+/m.test(s) ||
    /```[\s\S]*?```/.test(s) ||
    /^\s*[-*+]\s+/m.test(s) ||
    /^\s*\d+\.\s+/m.test(s) ||
    /^\s*>\s+/m.test(s) ||
    /\|.+\|\s*\n\s*\|[-:| ]+\|/m.test(s) ||
    /\*\*[^*\n]+\*\*/.test(s) ||
    /\\\[[\s\S]+?\\\]/.test(s) ||
    /\\\([^\n]+?\\\)/.test(s)
  );
}

function stripChatGptPuaArtifacts(raw = '') {
  return String(raw || '')
    .replace(/\uE200[\s\S]*?\uE201/g, '')
    .replace(/[\uE200-\uE20F]/g, '')
    .replace(/【\d+†[^】]+】/g, '')
    .replace(/【[^】]*source[^】]*】/gi, '');
}

function formatInlineMarkdown(raw) {
  const mathTokens = [];
  let text = stripChatGptPuaArtifacts(raw).replace(
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\n])+\$)/g,
    (m) => {
      const idx = mathTokens.length;
      let normalized = m;
      if (m.startsWith('\\[') && m.endsWith('\\]')) {
        normalized = `$$${m.slice(2, -2).trim()}$$`;
      } else if (m.startsWith('\\(') && m.endsWith('\\)')) {
        normalized = `$${m.slice(2, -2).trim()}$`;
      }
      mathTokens.push(normalized);
      return `\uE000MATH${idx}\uE001`;
    }
  );

  const codeTokens = [];
  text = text.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\uE000CODE${idx}\uE001`;
  });

  text = escapeHtml(text);

  text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, lbl, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${lbl}</a>`;
  });
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');

  text = text.replace(/\uE000CODE(\d+)\uE001/g, (_, i) => codeTokens[Number(i)] || '');
  text = text.replace(/\uE000MATH(\d+)\uE001/g, (_, i) => escapeHtml(mathTokens[Number(i)] || ''));
  return text;
}

export function markdownToStudyHtml(md = '') {
  const lines = stripChatGptPuaArtifacts(md).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (/^\s*```/.test(line)) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Display math block $$...$$ on its own lines
    if (/^\s*\$\$/.test(line) && !/^\s*\$\$.+\$\$\s*$/.test(line)) {
      const mLines = [line];
      i += 1;
      while (i < lines.length) {
        mLines.push(lines[i]);
        if (/\$\$\s*$/.test(lines[i])) {
          i += 1;
          break;
        }
        i += 1;
      }
      out.push(`<div class="math-block">${escapeHtml(mLines.join('\n'))}</div>`);
      continue;
    }

    // Display math block \[...\] (ChatGPT standard LaTeX delimiters, multi-line or single-line)
    if (/^\s*\\\[/.test(line)) {
      const single = /^\s*\\\[([\s\S]+?)\\\]\s*$/.exec(line);
      if (single) {
        out.push(`<div class="math-block">$$${escapeHtml(single[1].trim())}$$</div>`);
        i += 1;
        continue;
      }
      const mLines = [line.replace(/^\s*\\\[/, '')];
      i += 1;
      while (i < lines.length) {
        if (/\\\]\s*$/.test(lines[i])) {
          mLines.push(lines[i].replace(/\\\]\s*$/, ''));
          i += 1;
          break;
        }
        mLines.push(lines[i]);
        i += 1;
      }
      out.push(`<div class="math-block">$$${escapeHtml(mLines.join('\n').trim())}$$</div>`);
      continue;
    }

    // Markdown Table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const parseCells = (row) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => formatInlineMarkdown(c.trim()));

      const headers = parseCells(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        bodyRows.push(parseCells(lines[i]));
        i += 1;
      }
      const thHtml = headers.map((h) => `<th>${h}</th>`).join('');
      const tbHtml = bodyRows
        .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
        .join('');
      out.push(`<table><thead><tr>${thHtml}</tr></thead><tbody>${tbHtml}</tbody></table>`);
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      out.push('<hr>');
      i += 1;
      continue;
    }

    // Headings
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(line);
    if (hMatch) {
      const level = Math.min(4, Math.max(1, hMatch[1].length));
      out.push(`<h${level}>${formatInlineMarkdown(hMatch[2].trim())}</h${level}>`);
      i += 1;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const bqLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        bqLines.push(formatInlineMarkdown(lines[i].replace(/^\s*>\s?/, '')));
        i += 1;
      }
      out.push(`<blockquote><p>${bqLines.join('<br>')}</p></blockquote>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${formatInlineMarkdown(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
        i += 1;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(`<li>${formatInlineMarkdown(lines[i].replace(/^\s*\d+[.)]\s+/, ''))}</li>`);
        i += 1;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Choice line A) ... E. ...
    const trimmed = line.trim();
    if (/^[A-E][).]\s+/.test(trimmed)) {
      out.push(`<p class="choice-line">${formatInlineMarkdown(trimmed)}</p>`);
      i += 1;
      continue;
    }

    out.push(`<p>${formatInlineMarkdown(trimmed)}</p>`);
    i += 1;
  }

  return out.length ? out.join('') : '<p></p>';
}

const ALLOWED_TAGS = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'pre', 'code', 'blockquote',
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'sub', 'sup',
  'br', 'hr', 'mark', 'img', 'figure', 'figcaption', 'a', 'span', 'div'
]);

const STRIP_WHOLE_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'canvas',
  'form', 'input', 'textarea', 'select', 'button', 'nav', 'header', 'footer', 'noscript'
]);

const ALLOWED_CLASS_PATTERNS = [
  /^choice-line$/,
  /^math-block$/,
  /^ne-hl$/,
  /^hl-(yellow|green|pink)$/,
  /^fx-math-hl$/,
  /^inline-pin-callout$/,
  /^pin-(red|amber|purple|yellow)$/,
  /^inline-pin-(head|label|body)$/,
  /^inline-premise-(callout|head|body)$/,
  /^ne-inline-figure$/
];

function sanitizeClasses(classAttr = '') {
  return String(classAttr)
    .split(/\s+/)
    .filter((cls) => ALLOWED_CLASS_PATTERNS.some((re) => re.test(cls)))
    .map((cls) => (cls === 'pin-yellow' ? 'pin-amber' : cls));
}

function isSafeMediaUrl(url = '', allowDataImage = false) {
  const s = String(url || '').trim();
  if (!s) return false;
  if (/^(https?:|blob:)/i.test(s)) return true;
  if (allowDataImage && /^data:image\/(png|jpe?g|webp|gif|svg\+xml);/i.test(s)) return true;
  return false;
}

function cleanNodeInto(srcNode, outDoc, outParent) {
  if (srcNode.nodeType === Node.TEXT_NODE) {
    const cleanedText = stripChatGptPuaArtifacts(srcNode.nodeValue || '');
    if (cleanedText) outParent.appendChild(outDoc.createTextNode(cleanedText));
    return;
  }
  if (srcNode.nodeType !== Node.ELEMENT_NODE) return;

  const tag = srcNode.tagName.toLowerCase();
  if (STRIP_WHOLE_TAGS.has(tag)) return;

  // Skip ChatGPT / Gemini / Claude UI chrome, screen-reader prefixes, citations & avatars
  const clsStr = (srcNode.getAttribute('class') || '').toLowerCase();
  const testId = (srcNode.getAttribute('data-testid') || '').toLowerCase();
  if (
    /\b(sr-only|message-actions|response-footer|feedback-buttons|copy-btn|copy-button|citation-marker|citations-container)\b/.test(clsStr) ||
    /(citation|turn-action|action-button|webpage-citation|footnote|reasoning|thought|\bcopy\b)/.test(testId) ||
    srcNode.getAttribute('role') === 'button' ||
    tag === 'mat-icon' ||
    tag === 'mat-chip'
  ) {
    return;
  }
  if (tag === 'img') {
    const alt = (srcNode.getAttribute('alt') || '').trim();
    const imgSrc = (srcNode.getAttribute('src') || '').toLowerCase();
    if (/^(user|chatgpt)$/i.test(alt) || /avatar/.test(testId) || imgSrc.includes('gravatar.com')) {
      return;
    }
  }

  // Restore rendered KaTeX / MathML back to TeX delimiters before sanitizing
  if (srcNode.classList?.contains('katex-display')) {
    const ann = srcNode.querySelector('annotation[encoding="application/x-tex"]');
    if (ann) {
      const div = outDoc.createElement('div');
      div.className = 'math-block';
      div.textContent = `$$${(ann.textContent || '').replace(/\r\n/g, '\n').trim()}$$`;
      outParent.appendChild(div);
      return;
    }
  }
  if (srcNode.classList?.contains('katex')) {
    const ann = srcNode.querySelector('annotation[encoding="application/x-tex"]');
    if (ann) {
      outParent.appendChild(outDoc.createTextNode(`$${(ann.textContent || '').replace(/\s+/g, ' ').trim()}$`));
      return;
    }
  }
  if (tag === 'math') {
    const ann = srcNode.querySelector('annotation[encoding="application/x-tex"]');
    if (ann) {
      const isBlock = (srcNode.getAttribute('display') || '').toLowerCase() === 'block';
      if (isBlock) {
        const div = outDoc.createElement('div');
        div.className = 'math-block';
        div.textContent = `$$${(ann.textContent || '').replace(/\r\n/g, '\n').trim()}$$`;
        outParent.appendChild(div);
      } else {
        outParent.appendChild(outDoc.createTextNode(`$${(ann.textContent || '').replace(/\s+/g, ' ').trim()}$`));
      }
      return;
    }
  }

  // Normalize ChatGPT / Claude code blocks that wrap <code> with a header bar inside <pre>
  if (tag === 'pre') {
    const innerCode = srcNode.querySelector('code');
    if (innerCode && srcNode.firstElementChild !== innerCode) {
      const preEl = outDoc.createElement('pre');
      const codeEl = outDoc.createElement('code');
      codeEl.textContent = innerCode.textContent || '';
      preEl.appendChild(codeEl);
      outParent.appendChild(preEl);
      return;
    }
  }

  if (!ALLOWED_TAGS.has(tag)) {
    for (const child of srcNode.childNodes) {
      cleanNodeInto(child, outDoc, outParent);
    }
    return;
  }

  const safeClasses = sanitizeClasses(srcNode.getAttribute('class') || '');

  // Unwrap redundant generic div/span containers when they have no preserved semantic class/attrs
  if ((tag === 'div' || tag === 'span') && safeClasses.length === 0 && !srcNode.hasAttribute('data-inline-pin')) {
    const hasBlockKids = [...srcNode.children].some((c) =>
      /^(P|DIV|H[1-6]|UL|OL|TABLE|PRE|BLOCKQUOTE|FIGURE|HR)$/.test(c.tagName)
    );
    if (tag === 'span' || hasBlockKids) {
      for (const child of srcNode.childNodes) {
        cleanNodeInto(child, outDoc, outParent);
      }
      return;
    }
  }

  const el = outDoc.createElement(tag === 'b' ? 'strong' : tag === 'i' ? 'em' : tag);
  if (safeClasses.length) el.className = safeClasses.join(' ');

  if (tag === 'img') {
    const asset = srcNode.getAttribute('data-asset');
    const src = srcNode.getAttribute('src');
    if (asset) el.setAttribute('data-asset', asset);
    if (isSafeMediaUrl(src, true)) el.setAttribute('src', src);
    else if (!asset) return;
    el.setAttribute('alt', srcNode.getAttribute('alt') || 'Görsel');
  } else if (tag === 'a') {
    const href = srcNode.getAttribute('href');
    if (isSafeMediaUrl(href, false)) {
      el.setAttribute('href', href);
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    }
  } else if (tag === 'td' || tag === 'th') {
    const cs = Number(srcNode.getAttribute('colspan') || 1);
    const rs = Number(srcNode.getAttribute('rowspan') || 1);
    if (cs > 1 && cs <= 24) el.setAttribute('colspan', String(cs));
    if (rs > 1 && rs <= 24) el.setAttribute('rowspan', String(rs));
  } else if (tag === 'mark') {
    const hl = srcNode.getAttribute('data-hl');
    if (['yellow', 'green', 'pink'].includes(hl)) {
      el.setAttribute('data-hl', hl);
      if (!el.classList.contains('ne-hl')) el.classList.add('ne-hl', `hl-${hl}`);
    } else if (!safeClasses.length) {
      el.className = 'ne-hl hl-yellow';
      el.setAttribute('data-hl', 'yellow');
    }
  } else if (srcNode.hasAttribute('data-inline-pin')) {
    const rawPin = srcNode.getAttribute('data-inline-pin');
    const pin = rawPin === 'yellow' ? 'amber' : rawPin;
    if (['red', 'amber', 'purple'].includes(pin)) {
      el.setAttribute('data-inline-pin', pin);
    }
  }

  for (const child of srcNode.childNodes) {
    cleanNodeInto(child, outDoc, el);
  }

  // Mark choice lines like "A) ..." inside <p> or <div>
  if ((tag === 'p' || tag === 'div') && !el.classList.contains('choice-line')) {
    const txt = (el.textContent || '').trim();
    if (/^[A-E][).]\s+/.test(txt)) {
      el.classList.add('choice-line');
    }
  }

  outParent.appendChild(el);
}

export function sanitizeImportedHtml(rawHtml = '') {
  if (!rawHtml || !String(rawHtml).trim()) return '<p></p>';
  const parsed = new DOMParser().parseFromString(String(rawHtml), 'text/html');
  const outDoc = document.implementation.createHTMLDocument('');

  for (const child of parsed.body.childNodes) {
    cleanNodeInto(child, outDoc, outDoc.body);
  }

  const res = outDoc.body.innerHTML.trim();
  return res || '<p></p>';
}

export function splitHtmlIntoBlockChunks(cleanHtml = '', { maxChars = 2200 } = {}) {
  const parsed = new DOMParser().parseFromString(cleanHtml || '<p></p>', 'text/html');
  const nodes = [...parsed.body.childNodes].filter((n) => {
    if (n.nodeType === Node.TEXT_NODE) return Boolean((n.textContent || '').trim());
    return n.nodeType === Node.ELEMENT_NODE;
  });
  if (!nodes.length) return ['<p></p>'];

  const chunks = [];
  let bucket = [];
  let bucketLen = 0;

  const flushBucket = () => {
    if (!bucket.length) return;
    const div = document.createElement('div');
    for (const n of bucket) div.appendChild(n.cloneNode(true));
    const html = div.innerHTML.trim();
    if (html) chunks.push(html);
    bucket = [];
    bucketLen = 0;
  };

  for (const n of nodes) {
    const isHr = n.nodeType === Node.ELEMENT_NODE && n.tagName === 'HR';
    if (isHr) {
      flushBucket();
      continue;
    }

    const isHeading = n.nodeType === Node.ELEMENT_NODE && /^H[1-3]$/.test(n.tagName);
    const len = (n.textContent || '').length + (n.nodeType === Node.ELEMENT_NODE && n.querySelector?.('img') ? 400 : 0);

    if (bucket.length > 0 && ((isHeading && bucketLen >= 220) || bucketLen + len > maxChars)) {
      flushBucket();
    }
    bucket.push(n);
    bucketLen += len;
  }
  flushBucket();

  return chunks.length ? chunks : ['<p></p>'];
}
