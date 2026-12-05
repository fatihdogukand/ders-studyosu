import { showToast } from '../../ui/toast.js';
import { isPopoverOpen } from '../../ui/popover.js';
import { simulateBridgeTransfer } from './incoming-bridge.js';

const LIVE_NE_URL = 'https://fatihdogukand.github.io/ders-studyosu/claude-analiz-neon-edition/';

let panelOverlayEl = null;
let panelKeyHandler = null;

function bookmarkletRunner(targetBaseUrl) {
  if (window.__dsMobCleanup) window.__dsMobCleanup();
  const old = document.getElementById('ds-mob-bar');
  if (old) old.remove();

  const host = location.hostname;
  const isNb = /notebook(lm)?\.google\.com/i.test(host);
  const isGpt = /(^|\.)chatgpt\.com$|chat\.openai\.com$/i.test(host);
  const isClaude = /claude\.ai/i.test(host);
  const sels = isNb
    ? ['.from-user-message-card-content, .to-user-message-card-content', 'chat-message .message-text-content', 'chat-message', '.chat-message-pair', 'labs-tailwind-doc-viewer']
    : isGpt
      ? ['[data-message-author-role="user"], [data-message-author-role="assistant"]', 'article[data-testid^="conversation-turn-"]', '[data-testid^="conversation-turn-"]', '[data-turn="user"], [data-turn="assistant"]', '[data-message-id]', 'article', '.user-message-bubble-color, [class*="user-message"], .markdown, .prose', 'main section, [role="main"] section', 'main, [role="main"]']
      : isClaude
        ? ['[data-testid="user-message"], [data-testid*="message"]', '.font-claude-response, .font-claude-message, .font-user-message']
        : ['user-query, model-response', '.conversation-container', 'chat-message', '[class*="message-card"]', 'message-content'];

  function collectEls() {
    for (let i = 0; i < sels.length; i += 1) {
      const found = Array.prototype.slice.call(document.querySelectorAll(sels[i])).filter(function (e) {
        if (e.closest && e.closest('nav, aside, header, footer, form, [role="navigation"], [role="dialog"]')) return false;
        if (isGpt) {
          const r = (e.getAttribute('data-message-author-role') || '').toLowerCase();
          if (r === 'system' || r === 'tool') return false;
          if ((e.matches && e.matches('textarea, [contenteditable="true"]')) || (e.closest && e.closest('[contenteditable="true"]'))) return false;
        }
        return (e.innerText || '').trim().length > 0 || Boolean(e.querySelector('table, .katex, math, img:not([alt="User"]):not([alt="ChatGPT"])'));
      });
      const top = found.filter(function (e) {
        return !found.some(function (o) {
          return o !== e && o.contains(e);
        });
      });
      if (top.length) return top;
    }
    return [];
  }

  function getTitle() {
    const tSels = isNb
      ? ['input.notebook-title', '.notebook-title', '[data-test-id="notebook-title"]', '.project-title', 'header h1', 'header [role="heading"]']
      : isGpt
        ? ['nav a[aria-current="page"]', 'nav [data-active="true"]', '[data-testid="conversation-title"]', 'header h1', 'main h1']
        : ['[data-test-id="conversation-title"]', '.conversation-title', '.chat-title', '[aria-current="page"]', 'nav [aria-selected="true"]', 'top-bar-actions .title'];
    for (let i = 0; i < tSels.length; i += 1) {
      const el = document.querySelector(tSels[i]);
      const v = el ? (el.value || el.innerText || '').trim() : '';
      if (v && v.length > 1 && !/^(google\s*)?(gemini|notebook(lm)?|chatgpt|claude|yeni sohbet|new chat)$/i.test(v)) {
        return v.slice(0, 60);
      }
    }
    const dt = document.title
      .replace(/^ChatGPT\s*[-–—|·:]\s*|\s*[-–—|·:]\s*ChatGPT$/gi, '')
      .replace(/ - Google Gemini| - Notebook(LM)?| \| ChatGPT| - Claude/gi, '')
      .trim();
    if (dt && !/^(google\s*)?(gemini|notebook(lm)?|chatgpt|claude|yeni sohbet|new chat)$/i.test(dt)) {
      return dt.slice(0, 60);
    }
    return 'Sohbet Notu';
  }

  function serializeEls(list) {
    const cards = list
      .map(function (el) {
        const c = el.cloneNode(true);
        c.querySelectorAll('.katex-display').forEach(function (kd) {
          const t = kd.querySelector('annotation[encoding="application/x-tex"]');
          if (!t) return;
          const d = document.createElement('div');
          d.textContent = '$$' + t.textContent.replace(/\r\n/g, '\n').trim() + '$$';
          kd.replaceWith(d);
        });
        c.querySelectorAll('.katex').forEach(function (k) {
          const t = k.querySelector('annotation[encoding="application/x-tex"]');
          if (!t) return;
          const w = document.createElement('span');
          w.textContent = '$' + t.textContent.replace(/\s+/g, ' ').trim() + '$';
          k.replaceWith(w);
        });
        c.querySelectorAll('math').forEach(function (m) {
          const t = m.querySelector('annotation[encoding="application/x-tex"]');
          if (!t) return;
          const blk = (m.getAttribute('display') || '').toLowerCase() === 'block';
          const n = document.createElement(blk ? 'div' : 'span');
          n.textContent = blk ? '$$' + t.textContent.replace(/\r\n/g, '\n').trim() + '$$' : '$' + t.textContent.replace(/\s+/g, ' ').trim() + '$';
          m.replaceWith(n);
        });
        c.querySelectorAll('script,style,nav,header,footer,aside,form,textarea,[contenteditable="true"],button,mat-icon,svg,[role="button"],.sr-only,.message-actions,.response-footer,.citation-marker,.citations-container,sup.citation,mat-chip,[data-testid*="citation"],[data-testid*="turn-action"],[data-testid*="action-button"],[data-testid="webpage-citation-pill"],[data-testid*="reasoning"],[data-testid*="thought"],img[alt="User"],img[alt="ChatGPT"],img[data-testid*="avatar"]').forEach(function (b) {
          b.remove();
        });
        c.querySelectorAll('pre').forEach(function (pre) {
          const code = pre.querySelector('code');
          if (code && pre.firstElementChild !== code) {
            const fc = code.cloneNode(true);
            pre.innerHTML = '';
            pre.appendChild(fc);
          }
        });
        const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
        let tn;
        while ((tn = tw.nextNode())) {
          if (tn.nodeValue && /[\uE200-\uE20F]|【[^】]+】/.test(tn.nodeValue)) {
            tn.nodeValue = tn.nodeValue.replace(/\uE200[\s\S]*?\uE201/g, '').replace(/[\uE200-\uE20F]/g, '').replace(/【[^】]+】/g, '');
          }
        }
        c.querySelectorAll('*').forEach(function (n) {
          Array.prototype.slice.call(n.attributes).forEach(function (a) {
            if (['href', 'colspan', 'rowspan', 'src', 'alt'].indexOf(a.name) === -1) {
              n.removeAttribute(a.name);
            }
          });
        });
        const ownRole = (el.getAttribute('data-message-author-role') || el.getAttribute('data-turn') || '').toLowerCase();
        const nestedEl = !ownRole ? el.querySelector('[data-message-author-role]') : null;
        const role = ownRole || (nestedEl ? (nestedEl.getAttribute('data-message-author-role') || '').toLowerCase() : '');
        const sig = (el.tagName + ' ' + el.className + ' ' + role).toLowerCase();
        const u = role === 'user' || (!role && /user|query|human|from-user/.test(sig));
        return { u: u, html: c.innerHTML.trim(), txt: (c.innerText || c.textContent || '').trim() };
      })
      .filter(function (x) {
        return x.txt.length > 0 || /<img/i.test(x.html);
      });

    return {
      cleanHtml: cards
        .map(function (x) {
          return '<div class="card ' + (x.u ? 'user' : 'ai') + '">' + x.html + '</div>';
        })
        .join(''),
      cleanTxt: cards
        .map(function (x) {
          return (x.u ? 'Soru: ' : 'Ders Notu: ') + x.txt;
        })
        .join('\n\n---\n\n'),
      count: cards.length
    };
  }

  let els = collectEls();
  if (!els.length) {
    alert('Bu sayfada aktarılacak sohbet mesajı bulunamadı.');
    return;
  }

  const picked = new Set();
  let pickMode = false;

  function onPagePick(ev) {
    if (!pickMode || (ev.target && ev.target.closest && ev.target.closest('#ds-mob-bar'))) return;
    const cur = collectEls();
    const hit = cur.find(function (el) {
      return el === ev.target || el.contains(ev.target);
    });
    if (!hit) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (picked.has(hit)) {
      picked.delete(hit);
      hit.style.outline = '';
      hit.style.outlineOffset = '';
    } else {
      picked.add(hit);
      hit.style.outline = '3px solid #d9e89c';
      hit.style.outlineOffset = '4px';
    }
    updateButtons();
  }

  function cleanup() {
    document.removeEventListener('click', onPagePick, true);
    picked.forEach(function (el) {
      el.style.outline = '';
      el.style.outlineOffset = '';
    });
    picked.clear();
    window.__dsMobCleanup = null;
  }
  window.__dsMobCleanup = cleanup;
  document.addEventListener('click', onPagePick, true);

  async function sendPayload(list, targetMode) {
    if (!list.length) {
      alert('Gönderilecek mesaj seçilmedi.');
      return;
    }
    const data = serializeEls(list);
    const title = getTitle();
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([data.cleanHtml], { type: 'text/html' }),
          'text/plain': new Blob([data.cleanTxt], { type: 'text/plain' })
        })
      ]);
    } catch (e) {
      try {
        await navigator.clipboard.writeText(data.cleanTxt);
      } catch (e2) {}
    }

    const base = String(targetBaseUrl || '').replace(/\/?$/, '/');
    const tid = 'tr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const studioUrl = base + '?incoming=1&tid=' + encodeURIComponent(tid);
    const win = window.open(studioUrl, '_blank');
    if (win) {
      let sent = false;
      const onMsg = function (ev) {
        if (sent || ev.source !== win) return;
        const d = ev.data;
        const isReady = d === 'STUDIO_READY' || (d && d.type === 'STUDIO_READY');
        if (!isReady) return;
        if (d && d.tid && d.tid !== tid) return;
        sent = true;
        window.removeEventListener('message', onMsg);
        win.postMessage(
          {
            type: 'IMPORT_NOTE',
            transferId: tid,
            sourceUrl: location.href,
            title: title,
            html: data.cleanHtml,
            text: data.cleanTxt,
            target: targetMode
          },
          '*'
        );
      };
      window.addEventListener('message', onMsg);
      setTimeout(function () {
        if (!sent) window.removeEventListener('message', onMsg);
      }, 20000);
    }
    cleanup();
    bar.remove();
  }

  const bar = document.createElement('div');
  bar.id = 'ds-mob-bar';
  bar.style.cssText =
    'position:fixed;bottom:14px;left:10px;right:10px;z-index:2147483647;background:#143528;color:#fff;padding:10px;border-radius:14px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;box-shadow:0 10px 30px rgba(0,0,0,.45);font-family:system-ui,sans-serif';

  const bLoad = document.createElement('button');
  bLoad.style.cssText =
    'background:rgba(255,255,255,.14);color:#fff;border:none;padding:9px 10px;border-radius:9px;font-weight:600;font-size:12px;cursor:pointer';
  bLoad.textContent = '📜 Tümünü Yükle';
  bLoad.onclick = async function () {
    bLoad.disabled = true;
    bLoad.textContent = '⏳ Yükleniyor...';
    const first = collectEls()[0];
    let sc = document.scrollingElement || document.documentElement;
    let p = first ? first.parentElement : null;
    while (p && p !== document.body) {
      const st = getComputedStyle(p);
      if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && p.scrollHeight > p.clientHeight + 40) {
        sc = p;
        break;
      }
      p = p.parentElement;
    }
    let lastH = -1;
    for (let i = 0; i < 12; i += 1) {
      sc.scrollTop = 0;
      await new Promise(function (r) {
        setTimeout(r, 380);
      });
      if (sc.scrollHeight === lastH && sc.scrollTop <= 2) break;
      lastH = sc.scrollHeight;
    }
    els = collectEls();
    bLoad.textContent = '📜 Yüklendi (' + els.length + ')';
    bLoad.disabled = false;
    updateButtons();
  };

  const bPick = document.createElement('button');
  bPick.style.cssText =
    'background:rgba(255,255,255,.14);color:#fff;border:none;padding:9px 10px;border-radius:9px;font-weight:600;font-size:12px;cursor:pointer';
  bPick.onclick = function () {
    pickMode = !pickMode;
    updateButtons();
  };

  const bSendPick = document.createElement('button');
  bSendPick.style.cssText =
    'flex:1;min-width:130px;background:#fef08a;color:#143528;border:none;padding:10px;border-radius:9px;font-weight:700;font-size:12.5px;cursor:pointer;display:none';
  bSendPick.onclick = function () {
    void sendPayload(Array.from(picked), 'active');
  };

  const bAll = document.createElement('button');
  bAll.style.cssText =
    'flex:1;min-width:140px;background:#d9e89c;color:#143528;border:none;padding:10px;border-radius:9px;font-weight:700;font-size:12.5px;cursor:pointer';
  bAll.onclick = function () {
    void sendPayload(collectEls(), 'new');
  };

  const bx = document.createElement('button');
  bx.textContent = '✕';
  bx.style.cssText =
    'background:transparent;color:#9eb9ac;border:none;padding:8px;font-size:16px;cursor:pointer';
  bx.onclick = function () {
    cleanup();
    bar.remove();
  };

  function updateButtons() {
    bPick.textContent = pickMode ? '☑️ Seçim Açık' : '☑️ Mesaj Seç';
    bPick.style.background = pickMode ? '#f59e0b' : 'rgba(255,255,255,.14)';
    bPick.style.color = pickMode ? '#143528' : '#fff';
    bAll.textContent = '📥 Tümü (' + collectEls().length + ')';
    if (picked.size > 0) {
      bSendPick.style.display = 'inline-block';
      bSendPick.textContent = '📩 Nota Ekle (' + picked.size + ')';
    } else {
      bSendPick.style.display = 'none';
    }
  }

  updateButtons();
  bar.append(bLoad, bPick, bSendPick, bAll, bx);
  document.body.appendChild(bar);
}

export function buildNeonBookmarkletCode(targetBaseUrl = LIVE_NE_URL) {
  const cleanUrl = String(targetBaseUrl || LIVE_NE_URL).split('?')[0].split('#')[0];
  const normalized = cleanUrl.endsWith('/') ? cleanUrl : `${cleanUrl}/`;
  return `javascript:(${bookmarkletRunner.toString()})(${JSON.stringify(normalized)});`;
}

export function closeBridgePanel() {
  if (panelKeyHandler) {
    document.removeEventListener('keydown', panelKeyHandler);
    panelKeyHandler = null;
  }
  if (panelOverlayEl) {
    panelOverlayEl.remove();
    panelOverlayEl = null;
  }
}

async function copyTextWithFallback(text, textareaEl) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  if (textareaEl) {
    textareaEl.focus();
    textareaEl.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }
  return false;
}

export function openBridgePanel() {
  closeBridgePanel();

  const currentBase = (() => {
    try {
      const u = new URL('./', location.href);
      u.search = '';
      u.hash = '';
      return u.href;
    } catch {
      return LIVE_NE_URL;
    }
  })();

  let activeTarget = LIVE_NE_URL;

  const overlay = document.createElement('div');
  overlay.className = 'media-overlay bridge-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Köprü ve Mobil Bookmarklet');

  const dialog = document.createElement('div');
  dialog.className = 'cloud-dialog';

  const head = document.createElement('div');
  head.className = 'cloud-head';
  const titleEl = document.createElement('strong');
  titleEl.textContent = '🔗 Eklenti Köprüsü & Mobil Bookmarklet';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closeBridgePanel);
  head.append(titleEl, closeBtn);

  const body = document.createElement('div');
  body.className = 'cloud-body';

  // Section 1: Mobil Bookmarklet
  const bmCard = document.createElement('div');
  bmCard.className = 'cloud-user-card';

  const bmTitle = document.createElement('strong');
  bmTitle.textContent = '📱 Mobil Bookmarklet (iOS Safari / Android Chrome)';

  const targetRow = document.createElement('div');
  targetRow.className = 'cloud-actions';

  const btnLive = document.createElement('button');
  btnLive.type = 'button';
  btnLive.className = 'tb-btn is-active';
  btnLive.textContent = 'Canlı GitHub Pages (NE)';

  const btnHere = document.createElement('button');
  btnHere.type = 'button';
  btnHere.className = 'tb-btn';
  btnHere.textContent = 'Bu Adres (Yerel / Önizleme)';

  const codeBox = document.createElement('textarea');
  codeBox.className = 'bridge-textarea';
  codeBox.readOnly = true;
  codeBox.rows = 4;
  codeBox.setAttribute('aria-label', 'Mobil Bookmarklet Kodu');

  const refreshCode = () => {
    codeBox.value = buildNeonBookmarkletCode(activeTarget);
    btnLive.classList.toggle('is-active', activeTarget === LIVE_NE_URL);
    btnHere.classList.toggle('is-active', activeTarget === currentBase);
  };

  btnLive.addEventListener('click', () => {
    activeTarget = LIVE_NE_URL;
    refreshCode();
  });
  btnHere.addEventListener('click', () => {
    activeTarget = currentBase;
    refreshCode();
  });
  refreshCode();

  targetRow.append(btnLive, btnHere);

  const bmActions = document.createElement('div');
  bmActions.className = 'cloud-actions';
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'tb-btn is-active';
  copyBtn.textContent = '📋 Kodu Kopyala';
  copyBtn.addEventListener('click', async () => {
    const ok = await copyTextWithFallback(codeBox.value, codeBox);
    showToast(
      ok ? 'Bookmarklet kodu panoya kopyalandı!' : 'Kod seçildi — kopyalamak için Ctrl+C kullanın.',
      { duration: 3200 }
    );
  });
  bmActions.appendChild(copyBtn);

  const stepsEl = document.createElement('div');
  stepsEl.className = 'cloud-item-meta';
  stepsEl.textContent =
    'Kurulum: 1) Yukarıdaki kodu kopyalayın. 2) Telefonda herhangi bir sayfayı Yer İmlerine ekleyin. 3) Yer İmini düzenleyip URL kısmına yapıştırın; Gemini/ChatGPT/Claude/NotebookLM üzerinde çalıştırın.';

  bmCard.append(bmTitle, targetRow, codeBox, bmActions, stepsEl);

  // Section 2: Chrome Extension Protocol + Live Test
  const extCard = document.createElement('div');
  extCard.className = 'cloud-user-card';

  const extHead = document.createElement('div');
  extHead.className = 'cloud-user-head';
  const extTitle = document.createElement('strong');
  extTitle.textContent = '🧩 Chrome Eklentisi Aktarım Protokolü';
  const extBadge = document.createElement('span');
  extBadge.className = 'tree-count';
  extBadge.textContent = 'Hazır';
  extHead.append(extTitle, extBadge);

  const extDesc = document.createElement('div');
  extDesc.className = 'cloud-item-meta';
  extDesc.textContent =
    'Eklenti v4.9.1 ile üst çubuktan ⚡ Neon (varsayılan) veya 📘 Klasik hedefi seçilebilir. Gemini, NotebookLM, ChatGPT (normal sohbetler ve /s/t_ paylaşılan sayfalar) ve Claude sekmelerinde araç çubuğundaki Sohbet Okulu simgesine tıklayınca açılır. Ayrıca ChatGPT Ayarlar → Verileri Dışa Aktar çıktısını (.zip, conversations.json, chat.html) doğrudan İçe Aktar ile yükleyebilirsiniz. Eklenti güncellendikten sonra chrome://extensions üzerinden Yenile (↻) yapın.';

  const extActions = document.createElement('div');
  extActions.className = 'cloud-actions';
  const testBtn = document.createElement('button');
  testBtn.type = 'button';
  testBtn.className = 'tb-btn';
  testBtn.textContent = '🧪 Örnek Aktarım Simüle Et';
  testBtn.addEventListener('click', () => {
    closeBridgePanel();
    simulateBridgeTransfer();
  });
  extActions.appendChild(testBtn);

  extCard.append(extHead, extDesc, extActions);

  body.append(bmCard, extCard);
  dialog.append(head, body);
  overlay.appendChild(dialog);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeBridgePanel();
  });

  panelKeyHandler = (e) => {
    if (e.key === 'Escape' && !isPopoverOpen()) {
      closeBridgePanel();
    }
  };
  document.addEventListener('keydown', panelKeyHandler);

  document.body.appendChild(overlay);
  panelOverlayEl = overlay;
}
