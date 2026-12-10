(() => {
  if (window.__sohbetOkuluExtCleanup) {
    try { window.__sohbetOkuluExtCleanup(); } catch (e) {}
  }

  const STUDIO_ORIGIN = 'https://fatihdogukand.github.io';
  const STUDIO_URL = `${STUDIO_ORIGIN}/ders-studyosu/`;

  const escapeHtml = (str) => String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  /* ============================================================================
     AKILLI GÖRSEL TESPİTİ, SHADOW DOM TARAMASI VE CANVAS JPEG SIKIŞTIRMA
     ============================================================================ */
  const IMG_MIN_PX = 48;
  const IMG_MAX_WIDTH = 1400;
  const IMG_MAX_HEIGHT = 2800;
  const IMG_INIT_QUALITY = 0.78;
  const IMG_TARGET_MAX_BYTES = 120 * 1024;
  const liveImgBySrc = new Map();
  const processedImageCache = new Map();

  const getBestImageSrc = (img) => {
    if (!img) return '';
    const raw = (img.currentSrc || img.src || img.getAttribute('src') || img.getAttribute('data-src') || '').trim();
    if (!raw) return '';
    if (/^(javascript|vbscript|data:text\/html)/i.test(raw.replace(/\s+/g, ''))) return '';
    return raw;
  };

  const isContentImage = (img) => {
    if (!img || img.tagName !== 'IMG') return false;
    const src = getBestImageSrc(img);
    if (!src) return false;

    if (img.closest(
      'nav, header, footer, aside, [data-sohbet-okulu-ui], ' +
      '.message-actions, .response-footer, .feedback-buttons, .citation-marker, .citations-container, ' +
      '[data-testid*="avatar"], [data-testid*="favicon"], [class*="avatar"], [class*="profile-pic"], [class*="profile-photo"], [class*="favicon"], ' +
      'button[aria-label*="profil" i], button[aria-label*="avatar" i], button[aria-label*="hesap" i], button[aria-label*="account" i]'
    )) {
      return false;
    }

    const alt = (img.getAttribute('alt') || '').trim();
    const metaSig = `${img.className || ''} ${img.id || ''} ${img.getAttribute('data-testid') || ''} ${img.getAttribute('aria-label') || ''}`;
    if (/^(user|chatgpt|gemini|claude|assistant|avatar|profile|profil|logo|icon|bot|model)$/i.test(alt)) return false;
    if (/avatar|profile[\s_-]?(pic|photo|img|image)|profil[\s_-]?foto|favicon/i.test(alt)) return false;
    if (/avatar|profile[-_]?(pic|photo|img|image)|user[-_]?icon|favicon|brand[-_]?logo|model[-_]?icon|sparkle[-_]?icon/i.test(metaSig)) return false;
    if (/gravatar\.com|\/s2\/favicons|favicon\.ico|lh\d+\.googleusercontent\.com\/a(?:-)?\/|googleusercontent\.com\/ogw\/|googleusercontent\.com\/-\//i.test(src)) {
      return false;
    }

    try {
      const st = getComputedStyle(img);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
    } catch (e) {}

    const rect = img.getBoundingClientRect ? img.getBoundingClientRect() : { width: 0, height: 0 };
    const nw = img.naturalWidth || 0;
    const nh = img.naturalHeight || 0;
    const attrW = parseFloat(img.getAttribute('width') || '0') || 0;
    const attrH = parseFloat(img.getAttribute('height') || '0') || 0;

    if ((rect.width > 0 || rect.height > 0) && (rect.width < IMG_MIN_PX || rect.height < IMG_MIN_PX)) return false;
    if ((nw > 0 || nh > 0) && (nw < IMG_MIN_PX || nh < IMG_MIN_PX)) return false;
    if (rect.width === 0 && rect.height === 0 && nw === 0 && nh === 0 && (attrW > 0 || attrH > 0) && (attrW < IMG_MIN_PX || attrH < IMG_MIN_PX)) {
      return false;
    }
    return true;
  };

  const collectShadowImages = (shadowRoot, out = []) => {
    if (!shadowRoot) return out;
    const nodes = shadowRoot.querySelectorAll('*');
    for (const n of nodes) {
      if (n.tagName === 'IMG') out.push(n);
      if (n.shadowRoot) collectShadowImages(n.shadowRoot, out);
    }
    return out;
  };

  const hasShadowContentImage = (root) => {
    if (!root) return false;
    const nodes = [root, ...root.querySelectorAll('*')];
    for (const n of nodes) {
      if (n.shadowRoot) {
        const imgs = collectShadowImages(n.shadowRoot);
        if (imgs.some(isContentImage)) return true;
      }
    }
    return false;
  };

  const estimateDataUrlBytes = (dataUrl) => {
    const comma = dataUrl.indexOf(',');
    const b64Len = comma >= 0 ? dataUrl.length - comma - 1 : dataUrl.length;
    return Math.round(b64Len * 0.75);
  };

  const compressLoadedImageToJpeg = (img) => {
    const nw = img.naturalWidth || img.width || 0;
    const nh = img.naturalHeight || img.height || 0;
    if (nw < IMG_MIN_PX || nh < IMG_MIN_PX) {
      return { ok: false, reason: 'too-small' };
    }

    const encodeAt = (w, h, quality) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/jpeg', quality);
    };

    let targetW = nw;
    let targetH = nh;
    if (targetW > IMG_MAX_WIDTH) {
      targetH = Math.max(1, Math.round(targetH * (IMG_MAX_WIDTH / targetW)));
      targetW = IMG_MAX_WIDTH;
    }
    if (targetH > IMG_MAX_HEIGHT) {
      targetW = Math.max(1, Math.round(targetW * (IMG_MAX_HEIGHT / targetH)));
      targetH = IMG_MAX_HEIGHT;
    }

    let dataUrl;
    try {
      dataUrl = encodeAt(targetW, targetH, IMG_INIT_QUALITY);
    } catch (err) {
      if (err && (err.name === 'SecurityError' || /tainted|cross-origin/i.test(String(err.message || '')))) {
        return { ok: false, tainted: true };
      }
      throw err;
    }

    if (estimateDataUrlBytes(dataUrl) > IMG_TARGET_MAX_BYTES) {
      for (const q of [0.68, 0.58, 0.48, 0.40]) {
        dataUrl = encodeAt(targetW, targetH, q);
        if (estimateDataUrlBytes(dataUrl) <= IMG_TARGET_MAX_BYTES) break;
      }
    }

    if (estimateDataUrlBytes(dataUrl) > 150 * 1024 && targetW > 960) {
      const smallW = 960;
      const smallH = Math.max(1, Math.round(targetH * (smallW / targetW)));
      for (const q of [0.64, 0.52, 0.42]) {
        dataUrl = encodeAt(smallW, smallH, q);
        if (estimateDataUrlBytes(dataUrl) <= IMG_TARGET_MAX_BYTES) break;
      }
    }

    return { ok: true, dataUrl };
  };

  const loadImageElement = (src, crossOrigin = null) => new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = crossOrigin;
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Görsel yükleme zaman aşımı'));
    }, 15000);
    const cleanup = () => {
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
    };
    img.onload = () => {
      cleanup();
      resolve(img);
    };
    img.onerror = () => {
      cleanup();
      reject(new Error('Görsel yüklenemedi'));
    };
    img.src = src;
  });

  const fetchBlobAsDataUrlInPage = async (blobUrl) => {
    const resp = await fetch(blobUrl);
    if (!resp.ok) throw new Error(`Blob HTTP ${resp.status}`);
    const blob = await resp.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Blob okunamadı'));
      reader.readAsDataURL(blob);
    });
  };

  const fetchImageViaBackground = (url) => new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type: 'FETCH_IMAGE_DATA_URL', url }, (resp) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message || 'Arka plan iletişim hatası' });
          return;
        }
        resolve(resp || { ok: false, error: 'Boş arka plan yanıtı' });
      });
    } catch (err) {
      resolve({ ok: false, error: String(err && err.message ? err.message : err) });
    }
  });

  const resolveImageToCompressedJpeg = async (src) => {
    if (!src) return null;
    if (processedImageCache.has(src)) return processedImageCache.get(src);

    try {
      // 1. data:image/... doğrudan canvas sıkıştırmasına gider
      if (/^data:image\//i.test(src)) {
        const loaded = await loadImageElement(src);
        const res = compressLoadedImageToJpeg(loaded);
        if (res.ok) {
          processedImageCache.set(src, res.dataUrl);
          return res.dataUrl;
        }
        return null;
      }

      // 2. blob: URL'leri sayfa içinde doğrudan veya fetch ile sıkıştır
      if (/^blob:/i.test(src)) {
        const live = liveImgBySrc.get(src);
        if (live && live.complete && live.naturalWidth >= IMG_MIN_PX && live.naturalHeight >= IMG_MIN_PX) {
          const res = compressLoadedImageToJpeg(live);
          if (res.ok) {
            processedImageCache.set(src, res.dataUrl);
            return res.dataUrl;
          }
          if (res.reason === 'too-small') return null;
        }
        const blobDataUrl = await fetchBlobAsDataUrlInPage(src);
        const loaded = await loadImageElement(blobDataUrl);
        const res = compressLoadedImageToJpeg(loaded);
        if (res.ok) {
          processedImageCache.set(src, res.dataUrl);
          return res.dataUrl;
        }
        return null;
      }

      // 3. http(s) görseller: önce canlı DOM / aynı köken dene, tainted ise background.js ile çek
      let sameOrigin = false;
      try {
        sameOrigin = new URL(src, location.href).origin === location.origin;
      } catch (e) {}

      const live = liveImgBySrc.get(src);
      if (live && live.complete && live.naturalWidth > 0 && live.naturalHeight > 0) {
        const res = compressLoadedImageToJpeg(live);
        if (res.ok) {
          processedImageCache.set(src, res.dataUrl);
          return res.dataUrl;
        }
        if (res.reason === 'too-small') return null;
        // res.tainted === true ise aşağıda background.js köprüsüne düşer
      }

      if (sameOrigin) {
        try {
          const loaded = await loadImageElement(src);
          const res = compressLoadedImageToJpeg(loaded);
          if (res.ok) {
            processedImageCache.set(src, res.dataUrl);
            return res.dataUrl;
          }
          if (res.reason === 'too-small') return null;
        } catch (e) {}
      }

      const bgRes = await fetchImageViaBackground(src);
      if (bgRes && bgRes.ok && bgRes.dataUrl) {
        const loaded = await loadImageElement(bgRes.dataUrl);
        const res = compressLoadedImageToJpeg(loaded);
        if (res.ok) {
          processedImageCache.set(src, res.dataUrl);
          return res.dataUrl;
        }
        return null;
      }

      // Son çare: host_permissions dışında ama CORS'a açık CDN görselleri için anonymous yükleme dene
      try {
        const loaded = await loadImageElement(src, 'anonymous');
        const res = compressLoadedImageToJpeg(loaded);
        if (res.ok) {
          processedImageCache.set(src, res.dataUrl);
          return res.dataUrl;
        }
        return null;
      } catch (anonErr) {
        console.warn('[Sohbet Okulu] Görsel indirilemedi, atlanıyor:', src, bgRes?.error || anonErr);
        return null;
      }
    } catch (err) {
      console.warn('[Sohbet Okulu] Görsel işlenemedi, atlanıyor:', src, err);
      return null;
    }
  };

  const processImagesInCards = async (cards, onProgress) => {
    const parsed = cards.map(card => {
      const container = document.createElement('div');
      container.innerHTML = card.html;
      const imgs = [...container.querySelectorAll('img')].filter(im => Boolean((im.getAttribute('src') || '').trim()));
      return { card, container, imgs };
    });

    const allTasks = [];
    parsed.forEach(item => {
      item.imgs.forEach(im => allTasks.push({ im, src: (im.getAttribute('src') || '').trim() }));
    });

    const total = allTasks.length;
    if (total === 0) return { cards, total: 0, skipped: 0 };

    let skipped = 0;
    for (let i = 0; i < total; i++) {
      const { im, src } = allTasks[i];
      if (typeof onProgress === 'function') onProgress(i + 1, total);
      const jpegDataUrl = await resolveImageToCompressedJpeg(src);
      if (jpegDataUrl) {
        im.setAttribute('src', jpegDataUrl);
        im.removeAttribute('srcset');
      } else {
        skipped++;
        im.remove();
      }
    }

    const updatedCards = parsed.map(({ card, container }) => ({
      ...card,
      html: container.innerHTML.trim()
    }));
    return { cards: updatedCards, total, skipped };
  };

  const getHostType = () => {
    const h = location.hostname;
    if (/notebook(lm)?\.google\.com/i.test(h)) return 'notebooklm';
    if (/(^|\.)chatgpt\.com$|chat\.openai\.com$/i.test(h)) return 'chatgpt';
    if (/claude\.ai/i.test(h)) return 'claude';
    return 'gemini';
  };

  const getTurnSelectors = () => {
    const kind = getHostType();
    if (kind === 'notebooklm') {
      return [
        '.from-user-message-card-content, .to-user-message-card-content',
        'chat-message .message-text-content',
        'chat-message',
        '.chat-message-pair',
        'labs-tailwind-doc-viewer',
        '.note-content, .studio-panel-content'
      ];
    }
    if (kind === 'chatgpt') {
      return [
        '[data-message-author-role="user"], [data-message-author-role="assistant"]',
        'article[data-testid^="conversation-turn-"]',
        '[data-testid^="conversation-turn-"]',
        '[data-turn="user"], [data-turn="assistant"]',
        '[data-message-id]',
        'article',
        '.user-message-bubble-color, [class*="user-message"], .markdown, .prose',
        'main section, [role="main"] section',
        'main, [role="main"]'
      ];
    }
    if (kind === 'claude') {
      return [
        '[data-testid="user-message"], [data-testid*="message"]',
        '.font-claude-response, .font-claude-message, .font-user-message'
      ];
    }
    return [
      'user-query, model-response',
      '[data-test-id="user-query"], [data-test-id="model-response"]',
      'user-query-content, model-response-content',
      '.conversation-container',
      'chat-message',
      '[class*="message-card"]',
      'message-content'
    ];
  };

  const ATOMIC_TURN_SEL = [
    'user-query',
    'model-response',
    '[data-test-id="user-query"]',
    '[data-test-id="model-response"]',
    '[data-message-author-role="user"]',
    '[data-message-author-role="assistant"]',
    '[data-testid="user-message"]',
    '[data-testid="assistant-message"]',
    '.from-user-message-card-content',
    '.to-user-message-card-content'
  ].join(', ');

  const expandCompositeTurns = (nodes, isChatGpt) => {
    const out = [];
    const seen = new Set();
    const pushUnique = (el) => {
      if (!el || seen.has(el)) return;
      seen.add(el);
      out.push(el);
    };
    for (const el of nodes) {
      if (!el) continue;
      if (el.matches && el.matches(ATOMIC_TURN_SEL)) {
        pushUnique(el);
        continue;
      }
      const innerRaw = [...el.querySelectorAll(ATOMIC_TURN_SEL)].filter(child => {
        if (child.closest('#sohbet-okulu-ext-bar, [data-sohbet-okulu-ui="1"]')) return false;
        if (child.closest('nav, aside, header, footer, form, [role="navigation"], [role="dialog"]')) return false;
        if (isChatGpt) {
          const r = (child.getAttribute('data-message-author-role') || '').toLowerCase();
          if (r === 'system' || r === 'tool') return false;
          if (child.matches('textarea, [contenteditable="true"]') || child.closest('[contenteditable="true"]')) return false;
        }
        const txt = (child.innerText || child.textContent || '').trim();
        const hasMedia = Boolean(child.querySelector('table, .katex, math, img:not([alt="User"]):not([alt="ChatGPT"]):not([data-testid*="avatar"])')) || hasShadowContentImage(child);
        return txt.length > 0 || hasMedia;
      });
      const innerTop = innerRaw.filter(c => !innerRaw.some(o => o !== c && o.contains(c)));
      if (innerTop.length > 0) {
        innerTop.forEach(pushUnique);
      } else {
        pushUnique(el);
      }
    }
    return out;
  };

  const getTurnElements = () => {
    const selectors = getTurnSelectors();
    const isChatGpt = getHostType() === 'chatgpt';
    for (const sel of selectors) {
      const raw = [...document.querySelectorAll(sel)].filter(el => {
        if (el.closest('#sohbet-okulu-ext-bar, [data-sohbet-okulu-ui="1"]')) return false;
        if (el.closest('nav, aside, header, footer, form, [role="navigation"], [role="dialog"]')) return false;
        if (isChatGpt) {
          const role = (el.getAttribute('data-message-author-role') || '').toLowerCase();
          if (role === 'system' || role === 'tool') return false;
          if (!role && el.querySelector('[data-message-author-role="tool"], [data-message-author-role="system"]') && !el.querySelector('[data-message-author-role="user"], [data-message-author-role="assistant"]')) {
            return false;
          }
          if (el.matches('textarea, [contenteditable="true"]') || el.closest('[contenteditable="true"]')) return false;
        }
        const txt = (el.innerText || el.textContent || '').trim();
        const hasRealMedia = Boolean(el.querySelector('table, .katex, math, img:not([alt="User"]):not([alt="ChatGPT"]):not([data-testid*="avatar"])')) || hasShadowContentImage(el);
        return txt.length > 0 || hasRealMedia;
      });
      const topLevel = raw.filter(el => !raw.some(other => other !== el && other.contains(el)));
      if (topLevel.length > 0) return expandCompositeTurns(topLevel, isChatGpt);
    }
    if (isChatGpt) {
      // Son çare: ChatGPT /s/t_ veya yeni DOM yapılarında metin içeren ana belge kapsayıcısını bul
      const richNodes = [...document.querySelectorAll('p, li, h1, h2, h3, pre, table')].filter(n =>
        !n.closest('#sohbet-okulu-ext-bar, [data-sohbet-okulu-ui="1"], nav, aside, header, footer, form, [role="navigation"], [role="dialog"]') &&
        (n.innerText || n.textContent || '').trim().length > 15
      );
      if (richNodes.length > 0) {
        let ancestor = richNodes[0].parentElement;
        while (ancestor && ancestor !== document.body && !richNodes.every(n => ancestor.contains(n))) {
          ancestor = ancestor.parentElement;
        }
        if (ancestor && ancestor !== document.documentElement) return [ancestor];
      }
    }
    return [];
  };

  const findScrollContainer = (sampleEl) => {
    let cur = sampleEl ? sampleEl.parentElement : null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const st = getComputedStyle(cur);
      if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && cur.scrollHeight > cur.clientHeight + 40) {
        return cur;
      }
      cur = cur.parentElement;
    }
    const direct = document.querySelector('infinite-scroller, [data-test-id*="chat-history"], .chat-history, [data-scroll-root], main');
    if (direct && direct.scrollHeight > direct.clientHeight + 40) return direct;
    return document.scrollingElement || document.documentElement;
  };

  const getSmartTitleAndFile = (cardsOrEls) => {
    const kind = getHostType();
    const titleSels = kind === 'notebooklm'
      ? [
          'input.notebook-title',
          '.notebook-title',
          '[data-test-id="notebook-title"]',
          '.project-title',
          'header h1',
          'header [role="heading"]'
        ]
      : kind === 'chatgpt'
        ? [
            'nav a[aria-current="page"]',
            'nav [data-active="true"]',
            'nav [aria-current="page"]',
            '[data-testid="conversation-title"]',
            'header h1',
            'main h1'
          ]
        : kind === 'claude'
          ? ['nav [aria-current="page"]', 'header h1', 'main h1', '[data-testid="conversation-title"]']
          : [
              '[data-test-id="conversation-title"]',
              '.conversation-title',
              '.chat-title',
              '[aria-current="page"]',
              'nav [aria-selected="true"]',
              'top-bar-actions .title'
            ];

    let raw = '';
    for (const s of titleSels) {
      const el = document.querySelector(s);
      const val = el ? (el.value || el.innerText || '').trim() : '';
      if (val && val.length > 1 && !/^(google\s*)?(gemini|notebook(lm)?|chatgpt|claude|yeni sohbet|new chat)$/i.test(val)) {
        raw = val;
        break;
      }
    }
    if (!raw) {
      const dt = document.title
        .replace(/^ChatGPT\s*[-–—|·:]\s*|\s*[-–—|·:]\s*ChatGPT$/gi, '')
        .replace(/ - Google Gemini| - Notebook(LM)?| \| ChatGPT| - Claude/gi, '')
        .trim();
      if (dt && !/^(google\s*)?(gemini|notebook(lm)?|chatgpt|claude|yeni sohbet|new chat)$/i.test(dt)) {
        raw = dt;
      }
    }
    if (!raw && cardsOrEls && cardsOrEls.length) {
      const first = cardsOrEls[0];
      const txt = first.txt || (first.innerText || first.textContent || '');
      raw = txt.replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
    }

    const cleanTitle = (raw || 'Sohbet Notu').slice(0, 65).trim();
    const dateStr = new Date().toISOString().slice(0, 10);
    const safeSlug = cleanTitle
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 50) || 'Sohbet_Notu';
    return { cleanTitle, fileName: `${safeSlug}_${dateStr}.html` };
  };

  const formatChoicesInHtml = (html) => {
    let out = html.replace(/([?.:!]|<\/[^>]+>)(?:&nbsp;|\s)*((?:<[^>]+>)*[A-E][\)](?:&nbsp;|\s)+)/g, '$1<br>$2');
    out = out.replace(/([^\n>(])(?:&nbsp;|\s)+((?:<[^>]+>)*[A-E][\)](?:&nbsp;|\s)+)/g, '$1<br>$2');
    return out;
  };

  const extractCardFromElement = (el) => {
    const origNodes = [el, ...el.querySelectorAll('*')];
    const clone = el.cloneNode(true);
    const cloneNodes = [clone, ...clone.querySelectorAll('*')];

    // Başlık/kalın vurgu ipuçları + içerik görselleri (light DOM ve shadow DOM) işaretleme
    origNodes.forEach((orig, i) => {
      const cNode = cloneNodes[i];
      if (!cNode) return;

      if (orig.tagName === 'IMG') {
        if (isContentImage(orig)) {
          const bestSrc = getBestImageSrc(orig);
          cNode.setAttribute('src', bestSrc);
          cNode.setAttribute('data-so-keep-img', '1');
          if (orig.complete && orig.naturalWidth >= IMG_MIN_PX && orig.naturalHeight >= IMG_MIN_PX) {
            liveImgBySrc.set(bestSrc, orig);
          }
        } else {
          cNode.setAttribute('data-so-drop-img', '1');
        }
        return;
      }

      if (orig.shadowRoot) {
        const shadowImgs = collectShadowImages(orig.shadowRoot);
        shadowImgs.forEach(sImg => {
          if (!isContentImage(sImg)) return;
          const bestSrc = getBestImageSrc(sImg);
          const injected = document.createElement('img');
          injected.setAttribute('src', bestSrc);
          const sAlt = (sImg.getAttribute('alt') || '').trim();
          if (sAlt) injected.setAttribute('alt', sAlt);
          injected.setAttribute('data-so-keep-img', '1');
          if (sImg.complete && sImg.naturalWidth >= IMG_MIN_PX && sImg.naturalHeight >= IMG_MIN_PX) {
            liveImgBySrc.set(bestSrc, sImg);
          }
          cNode.appendChild(injected);
        });
      }

      if (orig.closest('.katex, mjx-container, math, [class*="math"], .sr-only, pre, code, button, svg')) return;
      const st = getComputedStyle(orig);
      const fs = parseFloat(st.fontSize);
      const fw = parseInt(st.fontWeight, 10) || 400;
      const isBlock = st.display === 'block' || /^H[1-6]$/.test(orig.tagName);
      if (isBlock && fs >= 17 && fw >= 600 && !/^H[1-6]$/.test(orig.tagName)) {
        cNode.setAttribute('data-so-heading', '1');
      } else if (fw >= 600 && orig.children.length === 0 && orig.textContent.trim().length > 0 && !/^(STRONG|B|H[1-6])$/.test(orig.tagName)) {
        cNode.setAttribute('data-so-bold', '1');
      }
    });

    // 1. Display formülleri ($$...$$) satır içi .katex'ten önce LaTeX'e çevir
    clone.querySelectorAll('.katex-display').forEach(kd => {
      const tex = kd.querySelector('annotation[encoding="application/x-tex"]');
      if (!tex) return;
      const cleanTex = tex.textContent.replace(/\r\n/g, '\n').trim();
      const wrapper = document.createElement('div');
      wrapper.textContent = `$$${cleanTex}$$`;
      kd.replaceWith(wrapper);
    });

    clone.querySelectorAll('.katex').forEach(k => {
      const tex = k.querySelector('annotation[encoding="application/x-tex"]');
      if (!tex) return;
      const cleanTex = tex.textContent.replace(/\s+/g, ' ').trim();
      const wrapper = document.createElement('span');
      wrapper.textContent = `$${cleanTex}$`;
      k.replaceWith(wrapper);
    });

    clone.querySelectorAll('math').forEach(m => {
      const tex = m.querySelector('annotation[encoding="application/x-tex"]');
      if (!tex) return;
      const isBlock = (m.getAttribute('display') || '').toLowerCase() === 'block';
      const cleanTex = isBlock
        ? tex.textContent.replace(/\r\n/g, '\n').trim()
        : tex.textContent.replace(/\s+/g, ' ').trim();
      const wrapper = document.createElement(isBlock ? 'div' : 'span');
      wrapper.textContent = isBlock ? `$$${cleanTex}$$` : `$${cleanTex}$`;
      m.replaceWith(wrapper);
    });

    // 2. Eklenti arayüzü, platform butonları, ekran okuyucu başlıkları, SVG ve atıf rozetlerini temizle
    clone.querySelectorAll('[data-so-drop-img="1"]').forEach(im => im.remove());

    // Gemini vb. platformlarda içerik görselleri tıklanabilir <button> / [role="button"] içine sarılabiliyor: görseli kurtar
    clone.querySelectorAll('button, [role="button"]').forEach(btn => {
      const keptImgs = [...btn.querySelectorAll('img[data-so-keep-img="1"]')];
      if (keptImgs.length) {
        const frag = document.createDocumentFragment();
        keptImgs.forEach(im => frag.appendChild(im));
        btn.replaceWith(frag);
      } else {
        btn.remove();
      }
    });

    clone.querySelectorAll(
      '[data-sohbet-okulu-ui], script, style, nav, header, footer, aside, form, textarea, [contenteditable="true"], mat-icon, svg, ' +
      '.sr-only, .message-actions, .response-footer, .feedback-buttons, .copy-button, .copy-btn, ' +
      '.citation-marker, .citations-container, sup.citation, mat-chip, ' +
      '[data-testid*="copy"], [data-testid*="citation"], [data-testid="webpage-citation-pill"], ' +
      '[data-testid*="turn-action"], [data-testid*="action-button"], [data-testid*="footnote"], ' +
      '[data-testid*="reasoning"], [data-testid*="thought"], ' +
      'img[alt="User"], img[alt="ChatGPT"], img[data-testid*="avatar"], img[src*="gravatar.com"]'
    ).forEach(b => b.remove());

    // 2b. ChatGPT / Claude / Gemini kod bloklarındaki üst dil başlığı çubuğunu ayıkla
    clone.querySelectorAll('pre').forEach(pre => {
      const code = pre.querySelector('code');
      if (code && pre.firstElementChild !== code) {
        const freshCode = code.cloneNode(true);
        pre.innerHTML = '';
        pre.appendChild(freshCode);
      }
    });

    // 2c. OpenAI PUA gizli kaynak işaretlerini (\uE200...\uE201, 【1†source】) temizle
    const tw = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    let tn;
    while ((tn = tw.nextNode())) {
      if (tn.nodeValue && /[\uE200-\uE20F]|【[^】]+】/.test(tn.nodeValue)) {
        tn.nodeValue = tn.nodeValue
          .replace(/\uE200[\s\S]*?\uE201/g, '')
          .replace(/[\uE200-\uE20F]/g, '')
          .replace(/【[^】]+】/g, '');
      }
    }

    // 3. Semantik başlık / kalın dönüşümü + masaüstü width/stil sızıntı temizliği
    clone.querySelectorAll('[data-so-heading="1"]').forEach(n => {
      const h3 = document.createElement('h3');
      h3.innerHTML = n.innerHTML;
      n.replaceWith(h3);
    });
    clone.querySelectorAll('[data-so-bold="1"]').forEach(n => {
      const strong = document.createElement('strong');
      strong.innerHTML = n.innerHTML;
      n.replaceWith(strong);
    });

    clone.querySelectorAll('*').forEach(n => {
      const cls = (n.className || '').toString();
      const keepCls = [];
      if (/hl-yellow/.test(cls)) keepCls.push('hl-yellow');
      if (/hl-green/.test(cls)) keepCls.push('hl-green');
      if (/hl-pink/.test(cls)) keepCls.push('hl-pink');
      if (/choice-line/.test(cls)) keepCls.push('choice-line');

      [...n.attributes].forEach(attr => {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (!['href', 'src', 'alt', 'colspan', 'rowspan'].includes(name)) {
          n.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'src') && /^(javascript|vbscript|data:text\/html)/i.test(val.replace(/\s+/g, ''))) {
          n.removeAttribute(attr.name);
        }
      });
      if (keepCls.length) n.className = keepCls.join(' ');
      if (n.tagName === 'A' && n.getAttribute('href')) {
        n.setAttribute('target', '_blank');
        n.setAttribute('rel', 'noopener noreferrer');
      }
      if ((n.tagName === 'P' || n.tagName === 'DIV') && !n.querySelector('p, div, table, ul, ol')) {
        const t = (n.textContent || '').trim();
        if (/^[A-E][\)\.]\s+/.test(t)) n.classList.add('choice-line');
      }
    });

    const rawTxt = (clone.innerText || clone.textContent || '').trim();
    let html = clone.innerHTML.trim();
    if (!html || (!rawTxt && !/<img/i.test(html))) return null;

    html = formatChoicesInHtml(html);

    const ownRole = (el.getAttribute('data-message-author-role') || el.getAttribute('data-turn') || '').toLowerCase();
    const nestedRoleEl = !ownRole ? el.querySelector('[data-message-author-role]') : null;
    const authorAttr = ownRole || (nestedRoleEl?.getAttribute('data-message-author-role') || '').toLowerCase();
    const sig = `${el.tagName} ${el.className || ''} ${authorAttr}`.toLowerCase();
    const isUser = authorAttr === 'user' || (!authorAttr && /\buser\b|user-query|role-user|from-user|human/.test(sig));
    const turnKey = el.getAttribute('data-message-id')
      || el.getAttribute('data-turn-id')
      || el.getAttribute('data-testid')
      || el.id
      || `${isUser ? 'u' : 'a'}:${rawTxt.slice(0, 90)}:${rawTxt.length}`;

    return { key: turnKey, isUser, html, txt: rawTxt, el };
  };

  const buildStandaloneHtml = (cards, cleanTitle) => {
    const safeTitleHtml = escapeHtml(cleanTitle);
    const todayTr = new Date().toLocaleDateString('tr-TR');
    return `<!DOCTYPE html>
<html lang="tr" data-theme="kenar">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitleHtml} · Sohbet Okulu</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <script src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"><\/script>
  <script src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/mhchem.min.js"><\/script>
  <script src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"><\/script>
  <style>
    :root[data-theme="kenar"] {
      --bg: #f6f6f0; --paper: #ffffff; --text: #18241e; --muted: #5a6b62;
      --accent: #1e563f; --accent-soft: #eef1ea; --heading: #143528;
      --border: rgba(24, 36, 30, 0.12); --user-bg: #f2f5ee; --user-border: #1e563f;
      --table-head: #eef1ea; --code-bg: #eef1ea;
    }
    :root[data-theme="warm"] {
      --bg: #f4efe4; --paper: #fdfbf7; --text: #221f1a; --muted: #686054;
      --accent: #b45309; --accent-soft: #f3ecdd; --heading: #262019;
      --border: #e2dfd7; --user-bg: #f7f1e6; --user-border: #b45309;
      --table-head: #ece4d4; --code-bg: #f4efe4;
    }
    :root[data-theme="clean"] {
      --bg: #f3f4f6; --paper: #ffffff; --text: #1f2937; --muted: #6b7280;
      --accent: #1d4ed8; --accent-soft: #eff6ff; --heading: #111827;
      --border: #e5e7eb; --user-bg: #f8fafc; --user-border: #2563eb;
      --table-head: #f8fafc; --code-bg: #f8fafc;
    }
    :root[data-theme="dark"] {
      --bg: #0f131a; --paper: #161b24; --text: #e6ebf2; --muted: #98a4b5;
      --accent: #60a5fa; --accent-soft: #1c232f; --heading: #f8fafc;
      --border: rgba(255, 255, 255, 0.12); --user-bg: #1c232f; --user-border: #60a5fa;
      --table-head: #232b3a; --code-bg: #131822;
    }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg); color: var(--text); margin: 0; padding: 16px;
      line-height: 1.72; font-size: 15.5px; transition: background 0.2s, color 0.2s;
    }
    .toolbar {
      position: sticky; top: 10px; z-index: 100; max-width: 960px; margin: 0 auto 18px;
      background: #143528; color: #eef5f0; padding: 10px 14px; border-radius: 12px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22); display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
    }
    .toolbar input {
      flex: 1; min-width: 150px; padding: 7px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2);
      background: rgba(0,0,0,0.25); color: #fff; font-size: 13.5px; outline: none;
    }
    .toolbar .group { display: flex; gap: 4px; align-items: center; padding-left: 6px; border-left: 1px solid rgba(255,255,255,0.16); }
    .toolbar button, .toolbar select {
      background: rgba(255,255,255,0.12); color: #eef5f0; border: none; padding: 6px 10px; border-radius: 7px;
      font-size: 12.5px; font-weight: 600; cursor: pointer;
    }
    .toolbar button:hover { background: rgba(255,255,255,0.22); }
    .toolbar button:disabled { opacity: 0.4; cursor: not-allowed; }
    .toolbar .btn-danger { background: #991b1b; }
    .toolbar .btn-print { background: #d9e89c; color: #143528; }
    .toolbar .btn-save { background: #1e563f; }
    .hl-btn { width: 22px; height: 22px; padding: 0 !important; border-radius: 50% !important; border: 2px solid #fff !important; }

    .page {
      max-width: 880px; margin: 0 auto; background: var(--paper); padding: 32px 38px;
      border-radius: 16px; box-shadow: 0 4px 20px rgba(0,0,0,0.06); border: 1px solid var(--border);
    }
    .doc-header { border-bottom: 2px solid var(--accent); padding-bottom: 12px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; }
    #mainTitle { margin: 0; font-size: 24px; color: var(--heading); letter-spacing: -0.02em; }
    .doc-date { font-size: 12.5px; color: var(--muted); font-weight: 600; white-space: nowrap; }

    .card {
      position: relative; padding: 16px 20px; margin-bottom: 14px;
      border: 1px solid var(--border); border-radius: 14px; background: var(--paper);
      overflow-wrap: break-word; word-break: break-word;
    }
    .card.user { background: var(--user-bg); border-left: 4px solid var(--user-border); }
    .card.custom-note { background: var(--accent-soft); border-left: 4px solid var(--accent); }
    .card.selected { border: 2px dashed #dc2626 !important; opacity: 0.72; }
    .card.page-break-before { margin-top: 28px; }
    .card.page-break-before::before {
      content: "✂ BURADAN YENİ A4 SAYFASI BAŞLAR";
      display: block; text-align: center; font-size: 11px; font-weight: 700; color: var(--accent);
      border-top: 2px dashed var(--accent); padding-top: 4px; margin: -26px 0 12px 0;
    }
    .card-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .card-left { display: flex; align-items: center; gap: 8px; }
    .card-chk { width: 16px; height: 16px; cursor: pointer; accent-color: #dc2626; }
    .card-badge { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
    .card.user .card-badge { color: var(--user-border); }
    .card-actions { display: flex; gap: 6px; opacity: 0.7; }
    .card:hover .card-actions { opacity: 1; }
    .card-actions button { border: none; padding: 4px 8px; border-radius: 6px; font-size: 11.5px; font-weight: 600; cursor: pointer; }
    .pb-btn { background: var(--accent-soft); color: var(--accent); }
    .del-btn { background: rgba(220,38,38,0.12); color: #dc2626; }

    .content { outline: none; width: 100%; max-width: 100%; overflow-wrap: break-word; }
    .content * { max-width: 100% !important; box-sizing: border-box; }
    .content img { max-width: 100%; height: auto; border-radius: 8px; margin: 8px 0; display: block; }
    .content p { margin: 0 0 10px 0; }
    .content p:last-child { margin-bottom: 0; }
    .content h1, .content h2, .content h3, .content h4 { color: var(--heading); margin: 14px 0 7px; line-height: 1.32; }
    .content ul, .content ol { margin: 6px 0 12px; padding-left: 22px; }
    .content li { margin-bottom: 5px; }
    .content .choice-line { display: block; margin: 4px 0; padding-left: 4px; }
    .content blockquote { margin: 10px 0; padding: 9px 13px; border-left: 3.5px solid var(--accent); background: var(--accent-soft); border-radius: 0 10px 10px 0; }
    .katex { font-size: 1.04em; }
    .katex-display { margin: 10px 0; padding: 8px; background: var(--code-bg); border-radius: 8px; overflow-x: auto; }
    table { display: block; overflow-x: auto; width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 0.93em; }
    th, td { border: 1px solid var(--border); padding: 8px 10px; text-align: left; }
    th { background: var(--table-head); font-weight: 700; color: var(--heading); }
    pre { background: var(--code-bg); border: 1px solid var(--border); padding: 11px; border-radius: 9px; overflow-x: auto; white-space: pre-wrap; word-break: break-word; font-size: 0.9em; }
    mark.hl-yellow { background: rgba(253, 224, 71, 0.55); padding: 1px 3px; border-radius: 4px; }
    mark.hl-green { background: rgba(134, 239, 172, 0.52); padding: 1px 3px; border-radius: 4px; }
    mark.hl-pink { background: rgba(249, 168, 212, 0.55); padding: 1px 3px; border-radius: 4px; }

    @media (max-width: 720px) {
      body { padding: 10px; }
      .page { padding: 18px 14px; }
      .toolbar { flex-wrap: nowrap; overflow-x: auto; }
    }
    @media print {
      @page { size: A4; margin: 14mm; }
      body { background: #fff !important; padding: 0; color: #111827 !important; }
      .toolbar, .card-top { display: none !important; }
      .page { max-width: 100%; box-shadow: none; border: none; padding: 0; }
      .card { border: none !important; border-bottom: 1px solid #e5e7eb !important; border-radius: 0; padding: 10px 0; margin-bottom: 10px; }
      .card.page-break-before { break-before: page; page-break-before: always; margin-top: 0; }
      .card.page-break-before::before { display: none !important; }
      tr, pre, blockquote, img, .katex-display { break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <input type="text" id="titleInput" value="${safeTitleHtml}" placeholder="Ders / Konu Başlığı..." oninput="document.getElementById('mainTitle').textContent=this.value||'Sohbet Notu'" />
    <div class="group">
      <select onchange="document.documentElement.setAttribute('data-theme', this.value)">
        <option value="kenar">Orman Stüdyo (Sohbet Okulu)</option>
        <option value="warm">Sıcak Kağıt</option>
        <option value="clean">Klasik Beyaz</option>
        <option value="dark">Gece Modu</option>
      </select>
    </div>
    <div class="group">
      <button onclick="changeFont(-1)">A-</button>
      <button onclick="changeFont(1)">A+</button>
    </div>
    <div class="group">
      <button class="hl-btn" style="background:#fde047" onclick="highlight('hl-yellow')" title="Sarı İşaretle"></button>
      <button class="hl-btn" style="background:#86efac" onclick="highlight('hl-green')" title="Yeşil İşaretle"></button>
      <button class="hl-btn" style="background:#f9a8d4" onclick="highlight('hl-pink')" title="Pembe İşaretle"></button>
    </div>
    <div class="group">
      <button onclick="addCustomNote()">+ Not</button>
      <button id="delSelBtn" class="btn-danger" onclick="deleteSelected()" disabled>Seçilenleri Sil (0)</button>
    </div>
    <div class="group">
      <button id="undoBtn" onclick="undo()" disabled>↶ Geri Al</button>
      <button class="btn-save" onclick="saveHtml()">Kaydet</button>
      <button class="btn-print" onclick="window.print()">PDF Al</button>
    </div>
  </div>

  <div class="page" id="page">
    <div class="doc-header">
      <h1 id="mainTitle">${safeTitleHtml}</h1>
      <span class="doc-date">Sohbet Okulu · ${todayTr}</span>
    </div>
    <div id="cardsRoot">
      ${cards.map(c => `
        <div class="card ${c.isUser ? 'user' : 'model'}">
          <div class="card-top">
            <div class="card-left">
              <input type="checkbox" class="card-chk" onchange="toggleSelect(this)" />
              <span class="card-badge">${c.isUser ? 'Benim Sorum' : 'Ders Notu'}</span>
            </div>
            <div class="card-actions">
              <button class="pb-btn" onclick="togglePageBreak(this)">✂ Yeni Sayfa</button>
              <button class="del-btn" onclick="deleteCard(this)">Sil</button>
            </div>
          </div>
          <div class="content" contenteditable="true">${c.html}</div>
        </div>`).join('')}
    </div>
  </div>

  <script>
    if (typeof renderMathInElement === 'function') {
      renderMathInElement(document.body, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\\\(', right: '\\\\)', display: false },
          { left: '\\\\[', right: '\\\\]', display: true }
        ],
        throwOnError: false
      });
    }
    const root = document.getElementById('cardsRoot');
    const undoBtn = document.getElementById('undoBtn');
    const delSelBtn = document.getElementById('delSelBtn');
    const undoStack = [];
    let currentSize = 15.5;
    function updateUI() {
      undoBtn.disabled = undoStack.length === 0;
      undoBtn.textContent = undoStack.length ? '↶ Geri Al (' + undoStack.length + ')' : '↶ Geri Al';
      const selCount = root.querySelectorAll('.card-chk:checked').length;
      delSelBtn.disabled = selCount === 0;
      delSelBtn.textContent = 'Seçilenleri Sil (' + selCount + ')';
    }
    function saveState() {
      if (undoStack[undoStack.length - 1] === root.innerHTML) return;
      undoStack.push(root.innerHTML);
      if (undoStack.length > 30) undoStack.shift();
      updateUI();
    }
    root.addEventListener('focusin', (e) => { if (e.target.isContentEditable) saveState(); });
    function toggleSelect(chk) { chk.closest('.card').classList.toggle('selected', chk.checked); updateUI(); }
    function deleteSelected() {
      const checked = root.querySelectorAll('.card-chk:checked');
      if (!checked.length) return;
      if (confirm(checked.length + ' seçili kart silinsin mi?')) {
        saveState();
        checked.forEach(c => c.closest('.card').remove());
        updateUI();
      }
    }
    function togglePageBreak(btn) { saveState(); btn.closest('.card').classList.toggle('page-break-before'); }
    function undo() { if (!undoStack.length) return; root.innerHTML = undoStack.pop(); updateUI(); }
    function deleteCard(btn) { saveState(); btn.closest('.card').remove(); updateUI(); }
    function changeFont(delta) { currentSize = Math.max(12, Math.min(22, currentSize + delta)); document.body.style.fontSize = currentSize + 'px'; }
    function addCustomNote() {
      saveState();
      const div = document.createElement('div');
      div.className = 'card custom-note';
      div.innerHTML = '<div class="card-top"><div class="card-left"><input type="checkbox" class="card-chk" onchange="toggleSelect(this)"><span class="card-badge">Kendi Notum</span></div><div class="card-actions"><button class="pb-btn" onclick="togglePageBreak(this)">✂ Yeni Sayfa</button><button class="del-btn" onclick="deleteCard(this)">Sil</button></div></div><div class="content" contenteditable="true"><p><strong>Önemli Hatırlatma:</strong> Buraya kendi notunuzu yazabilirsiniz...</p></div>';
      root.prepend(div);
      updateUI();
    }
    function highlight(cls) {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      saveState();
      const range = sel.getRangeAt(0);
      const mark = document.createElement('mark');
      mark.className = cls;
      mark.appendChild(range.extractContents());
      range.insertNode(mark);
      sel.removeAllRanges();
    }
    function saveHtml() {
      const blob = new Blob(['<!DOCTYPE html>' + document.documentElement.outerHTML], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const rawName = (document.getElementById('mainTitle').textContent || 'Sohbet_Notu').trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\\s+/g, '_');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.download = (rawName.includes(dateStr) ? rawName : rawName + '_' + dateStr) + '.html';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
  <\/script>
</body>
</html>`;
  };

  /* ============================================================================
     DURUM YÖNETİMİ: SPA URL TAKİBİ, UZUN SOHBET ÖNBELLEĞİ & SEÇİLİ MESAJLAR
     ============================================================================ */
  let boundUrl = location.href;
  let pickMode = false;
  let isLoadingAll = false;
  let isProcessingImages = false;
  let stopLoadingFlag = false;
  let cachedCards = [];
  const cachedKeySet = new Set();
  const selectedKeys = new Set();
  const selectedElements = new Map();
  let activeTransferCleanup = null;

  const mergeCardsIntoCache = (els, prependMode = false) => {
    const fresh = [];
    for (const el of els) {
      const card = extractCardFromElement(el);
      if (!card) continue;
      if (!cachedKeySet.has(card.key)) {
        cachedKeySet.add(card.key);
        fresh.push(card);
      } else {
        const idx = cachedCards.findIndex(c => c.key === card.key);
        if (idx !== -1) cachedCards[idx] = card;
      }
    }
    if (fresh.length) {
      if (prependMode) cachedCards = [...fresh, ...cachedCards];
      else cachedCards = [...cachedCards, ...fresh];
    }
  };

  const resetForRouteChange = () => {
    boundUrl = location.href;
    cachedCards = [];
    cachedKeySet.clear();
    selectedKeys.clear();
    selectedElements.forEach(el => {
      el.style.outline = '';
      el.style.outlineOffset = '';
    });
    selectedElements.clear();
    liveImgBySrc.clear();
    processedImageCache.clear();
    pickMode = false;
    isLoadingAll = false;
    stopLoadingFlag = true;
  };

  const ensureFreshRoute = () => {
    if (location.href !== boundUrl) {
      resetForRouteChange();
      return true;
    }
    return false;
  };

  const getAllCardsLive = () => {
    ensureFreshRoute();
    const els = getTurnElements();
    if (cachedCards.length > 0) {
      mergeCardsIntoCache(els, false);
      return cachedCards;
    }
    return els.map(extractCardFromElement).filter(Boolean);
  };

  const getSelectedCardsLive = () => {
    ensureFreshRoute();
    if (!selectedKeys.size) return [];
    const all = getAllCardsLive();
    const byKey = new Map(all.map(c => [c.key, c]));
    const picked = [];
    selectedKeys.forEach(k => {
      if (byKey.has(k)) {
        picked.push(byKey.get(k));
      } else if (selectedElements.has(k) && document.contains(selectedElements.get(k))) {
        const c = extractCardFromElement(selectedElements.get(k));
        if (c) picked.push(c);
      }
    });
    return picked;
  };

  const triggerHtmlDownload = async (cards, suffix = '') => {
    if (isProcessingImages) return;
    if (!cards.length) return alert('İndirilecek mesaj bulunamadı.');
    isProcessingImages = true;
    btnSend.disabled = true;
    btnDownload.disabled = true;
    try {
      const { cards: finalCards, skipped } = await processImagesInCards(cards, (cur, tot) => {
        statusEl.textContent = `Görseller işleniyor ${cur}/${tot}...`;
      });
      const { cleanTitle, fileName } = getSmartTitleAndFile(finalCards);
      const finalName = suffix ? fileName.replace(/\.html$/i, `_${suffix}.html`) : fileName;
      const html = buildStandaloneHtml(finalCards, cleanTitle);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = finalName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      if (skipped > 0) {
        statusEl.textContent = `HTML indirildi (${skipped} görsel atlandı)`;
        setTimeout(() => { if (!isProcessingImages) refreshBarUI(); }, 3000);
      }
    } finally {
      isProcessingImages = false;
      btnSend.disabled = false;
      btnDownload.disabled = false;
      if (!/atlandı/.test(statusEl.textContent || '')) refreshBarUI();
    }
  };

  const sendCardsToStudio = async (cards, targetMode = null) => {
    if (isProcessingImages) return;
    if (!cards.length) return alert('Gönderilecek mesaj bulunamadı.');
    if (activeTransferCleanup) {
      try { activeTransferCleanup(); } catch (e) {}
    }

    const { cleanTitle } = getSmartTitleAndFile(cards);
    const tid = 'ext_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const params = new URLSearchParams({ incoming: '1', tid });
    // Açılır pencere engelleyicisine takılmamak için sekmeyi tıklama anında senkron aç
    const studioWin = window.open(`${STUDIO_URL}?${params.toString()}`, '_blank');
    if (!studioWin) {
      alert('Açılır pencere tarayıcı tarafından engellendi. Bu site için açılır pencerelere izin verin.');
      return;
    }

    let sent = false;
    let studioReadyReceived = false;
    let preparedPayload = null;
    let expireTimer = null;
    const expectedUrl = location.href;

    const cleanupMsg = () => {
      window.removeEventListener('message', onStudioMessage);
      if (expireTimer) clearTimeout(expireTimer);
      activeTransferCleanup = null;
    };

    const tryFlushPayload = () => {
      if (sent || !studioReadyReceived || !preparedPayload) return;
      if (studioWin.closed) {
        cleanupMsg();
        return;
      }
      sent = true;
      studioWin.postMessage(preparedPayload, STUDIO_ORIGIN);
      cleanupMsg();
    };

    const onStudioMessage = (e) => {
      if (sent) return;
      if (e.source !== studioWin) return;
      if (e.origin && e.origin !== STUDIO_ORIGIN) return;
      const d = e.data;
      const isReady = d === 'STUDIO_READY' || (d && d.type === 'STUDIO_READY');
      if (!isReady) return;
      if (d && typeof d === 'object' && d.tid && d.tid !== tid) return;

      studioReadyReceived = true;
      tryFlushPayload();
    };

    activeTransferCleanup = cleanupMsg;
    window.addEventListener('message', onStudioMessage);

    isProcessingImages = true;
    btnSend.disabled = true;
    btnDownload.disabled = true;
    let skippedCount = 0;
    try {
      const { cards: finalCards, skipped } = await processImagesInCards(cards, (cur, tot) => {
        statusEl.textContent = `Görseller işleniyor ${cur}/${tot}...`;
      });
      skippedCount = skipped;
      const studioHtml = finalCards.map(c =>
        `<div class="card ${c.isUser ? 'user' : 'ai'}"><div class="content">${c.html}</div></div>`
      ).join('');
      const plainText = finalCards.map(c => `${c.isUser ? 'Soru' : 'Ders Notu'}: ${c.txt}`).join('\n\n---\n\n');

      preparedPayload = {
        type: 'IMPORT_NOTE',
        transferId: tid,
        sourceUrl: expectedUrl,
        title: cleanTitle,
        html: studioHtml,
        text: plainText,
        cards: finalCards.map(c => ({ role: c.isUser ? 'Benim Sorum' : '', html: c.html }))
      };
      if (targetMode) preparedPayload.target = targetMode;

      tryFlushPayload();
      if (!sent) {
        expireTimer = setTimeout(() => {
          if (!sent) cleanupMsg();
        }, 25000);
      }
    } finally {
      isProcessingImages = false;
      btnSend.disabled = false;
      btnDownload.disabled = false;
      if (skippedCount > 0) {
        statusEl.textContent = `Gönderildi (${skippedCount} görsel atlandı)`;
        setTimeout(() => { if (!isProcessingImages) refreshBarUI(); }, 3000);
      } else {
        refreshBarUI();
      }
    }
  };

  /* ============================================================================
     SOHBET OKULU YÜZEN EKLENTİ PANELİ & LOGO TASARIMI
     ============================================================================ */
  const styleId = 'sohbet-okulu-ext-style';
  if (!document.getElementById(styleId)) {
    const st = document.createElement('style');
    st.id = styleId;
    st.textContent = `
      #sohbet-okulu-ext-bar {
        position: fixed; bottom: 18px; right: 18px; z-index: 2147483647;
        max-width: min(680px, calc(100vw - 24px));
        background: rgba(20, 53, 40, 0.95);
        backdrop-filter: blur(12px);
        color: #eef5f0;
        border: 1px solid rgba(217, 232, 156, 0.28);
        border-radius: 16px;
        padding: 10px 12px;
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.36);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        display: flex; flex-direction: column; gap: 8px;
        transition: transform 160ms ease, opacity 160ms ease;
      }
      #sohbet-okulu-ext-bar .so-row-top {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
      }
      #sohbet-okulu-ext-bar .so-brand {
        display: flex; align-items: center; gap: 8px; min-width: 0;
      }
      #sohbet-okulu-ext-bar .so-title-wrap {
        display: flex; flex-direction: column; min-width: 0;
      }
      #sohbet-okulu-ext-bar .so-name {
        font-size: 13px; font-weight: 700; color: #ffffff; line-height: 1.15;
      }
      #sohbet-okulu-ext-bar .so-sub {
        font-size: 11px; color: #b7d0c3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 340px;
      }
      #sohbet-okulu-ext-bar .so-actions {
        display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
      }
      #sohbet-okulu-ext-bar button.so-btn {
        border: 1px solid rgba(255,255,255,0.16);
        background: rgba(255,255,255,0.1);
        color: #eef5f0;
        height: 34px; padding: 0 11px; border-radius: 10px;
        font-family: inherit; font-size: 12.5px; font-weight: 600;
        cursor: pointer; display: inline-flex; align-items: center; gap: 5px;
        transition: background 140ms ease, transform 100ms ease, border-color 140ms ease;
      }
      #sohbet-okulu-ext-bar button.so-btn:hover {
        background: rgba(255,255,255,0.2); border-color: rgba(217, 232, 156, 0.5);
      }
      #sohbet-okulu-ext-bar button.so-btn:active { transform: scale(0.97); }
      #sohbet-okulu-ext-bar button.so-btn.primary {
        background: #d9e89c; color: #143528; border-color: #d9e89c; font-weight: 700;
      }
      #sohbet-okulu-ext-bar button.so-btn.primary:hover { background: #e5f1b5; }
      #sohbet-okulu-ext-bar button.so-btn.accent {
        background: #1e563f; color: #ffffff; border-color: rgba(217, 232, 156, 0.45);
      }
      #sohbet-okulu-ext-bar button.so-btn.accent:hover { background: #266b4f; }
      #sohbet-okulu-ext-bar button.so-btn.warn {
        background: #f59e0b; color: #143528; border-color: #fbbf24; font-weight: 700;
      }
      #sohbet-okulu-ext-bar button.so-icon-btn {
        border: 1px solid rgba(255,255,255,0.14);
        background: rgba(255,255,255,0.08); color: #cbd5e1;
        width: 28px; height: 28px; border-radius: 8px; cursor: pointer;
        display: inline-grid; place-items: center; font-size: 13px;
      }
      #sohbet-okulu-ext-bar button.so-icon-btn:hover { background: rgba(255,255,255,0.2); color: #fff; }
      #sohbet-okulu-ext-bar.minimized .so-actions { display: none; }
    `;
    document.head.appendChild(st);
  }

  const bar = document.createElement('div');
  bar.id = 'sohbet-okulu-ext-bar';
  bar.setAttribute('data-sohbet-okulu-ui', '1');

  bar.innerHTML = `
    <div class="so-row-top">
      <div class="so-brand">
        <div style="width:30px;height:30px;border-radius:9px;background:rgba(255,255,255,0.12);border:1px solid rgba(217,232,156,0.35);display:grid;place-items:center;flex-shrink:0;">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="4" y="3" width="16" height="18" rx="3" stroke="#d9e89c" stroke-width="2.1"/>
            <path d="M8 8H16M8 12H16M8 16H12" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round"/>
          </svg>
        </div>
        <div class="so-title-wrap">
          <span class="so-name">Sohbet Okulu</span>
          <span class="so-sub" id="soExtStatus">Sohbet taranıyor...</span>
        </div>
      </div>
      <div style="display:flex;gap:5px;align-items:center;">
        <button class="so-icon-btn" id="soBtnMin" title="Küçült / Genişlet">▾</button>
        <button class="so-icon-btn" id="soBtnClose" title="Kapat">✕</button>
      </div>
    </div>
    <div class="so-actions">
      <button class="so-btn" id="soBtnLoadAll" title="Uzun sohbetlerde yukarıdaki eski mesajları da yükle ve önbelleğe al">📜 Tümünü Yükle</button>
      <button class="so-btn" id="soBtnPick" title="Sayfada istediğin mesajlara tıklayarak yalnızca seçtiklerini aktar">☑️ Mesaj Seç</button>
      <button class="so-btn" id="soBtnLast" title="Son mesajı/cevabı hızlıca seç">🎯 Son Mesaj</button>
      <button class="so-btn" id="soBtnWordCopy" title="Seçili metni, seçili mesajları veya son mesajı gizli karakter &amp; AI izi olmadan Word için panoya kopyala">📘 Zero-Trace Word</button>
      <button class="so-btn primary" id="soBtnSend" title="Sohbet Okulu uygulamasına gönder">🚀 Stüdyoya Gönder</button>
      <button class="so-btn accent" id="soBtnDownload" title="Bağımsız Sohbet Okulu uyumlu HTML olarak indir">📥 HTML İndir</button>
    </div>
  `;

  const statusEl = bar.querySelector('#soExtStatus');
  const btnMin = bar.querySelector('#soBtnMin');
  const btnClose = bar.querySelector('#soBtnClose');
  const btnLoadAll = bar.querySelector('#soBtnLoadAll');
  const btnPick = bar.querySelector('#soBtnPick');
  const btnLast = bar.querySelector('#soBtnLast');
  const btnWordCopy = bar.querySelector('#soBtnWordCopy');
  const btnSend = bar.querySelector('#soBtnSend');
  const btnDownload = bar.querySelector('#soBtnDownload');

  const refreshBarUI = () => {
    ensureFreshRoute();
    const allCards = getAllCardsLive();
    const selCards = getSelectedCardsLive();
    const { cleanTitle } = getSmartTitleAndFile(allCards);

    const sc = findScrollContainer(getTurnElements()[0]);
    const hasHiddenAbove = sc && (sc.scrollTop > 80 || sc.scrollHeight > sc.clientHeight * 1.6);

    if (isProcessingImages) {
      // Görseller işlenirken ilerleme metnini ezme
    } else if (isLoadingAll) {
      statusEl.textContent = `Eski mesajlar yükleniyor... (${allCards.length} mesaj)`;
    } else if (selCards.length > 0) {
      statusEl.textContent = `${cleanTitle} · ${selCards.length} mesaj seçili (toplam ${allCards.length})`;
    } else if (hasHiddenAbove && cachedCards.length === 0) {
      statusEl.textContent = `${cleanTitle} · ${allCards.length} mesaj (eski mesajlar için Tümünü Yükle)`;
    } else {
      statusEl.textContent = `${cleanTitle} · ${allCards.length} mesaj hazır`;
    }

    btnLoadAll.textContent = isLoadingAll ? '⏹ Durdur' : (cachedCards.length ? `✓ Tümü Yüklendi (${allCards.length})` : '📜 Tümünü Yükle');
    btnLoadAll.classList.toggle('warn', isLoadingAll);

    btnPick.textContent = pickMode ? `☑️ Seçim Açık (${selCards.length})` : (selCards.length ? `☑️ Seçili (${selCards.length})` : '☑️ Mesaj Seç');
    btnPick.classList.toggle('warn', pickMode);

    if (selCards.length > 0) {
      btnSend.textContent = `📩 Stüdyoya Ekle (${selCards.length})`;
      btnDownload.textContent = `📥 Seçileni İndir (${selCards.length})`;
    } else {
      btnSend.textContent = `🚀 Stüdyoya Gönder (${allCards.length})`;
      btnDownload.textContent = `📥 HTML İndir (${allCards.length})`;
    }
    btnSend.title = `Sohbet Okulu (${STUDIO_URL}) uygulamasına gönder`;
  };

  const toggleTurnSelection = (el) => {
    const card = extractCardFromElement(el);
    if (!card) return;
    if (selectedKeys.has(card.key)) {
      selectedKeys.delete(card.key);
      const prevEl = selectedElements.get(card.key);
      if (prevEl) {
        prevEl.style.outline = '';
        prevEl.style.outlineOffset = '';
      }
      selectedElements.delete(card.key);
    } else {
      selectedKeys.add(card.key);
      selectedElements.set(card.key, el);
      el.style.outline = '3px solid #d9e89c';
      el.style.outlineOffset = '4px';
    }
    refreshBarUI();
  };

  const onPageClickForPick = (ev) => {
    if (!pickMode) return;
    if (ev.target.closest('#sohbet-okulu-ext-bar, [data-sohbet-okulu-ui]')) return;
    const els = getTurnElements();
    const hit = els.find(el => el === ev.target || el.contains(ev.target));
    if (!hit) return;
    ev.preventDefault();
    ev.stopPropagation();
    toggleTurnSelection(hit);
  };
  document.addEventListener('click', onPageClickForPick, true);

  btnMin.onclick = () => {
    const min = bar.classList.toggle('minimized');
    btnMin.textContent = min ? '▴' : '▾';
  };

  btnPick.onclick = () => {
    ensureFreshRoute();
    pickMode = !pickMode;
    refreshBarUI();
  };

  btnLast.onclick = () => {
    ensureFreshRoute();
    const els = getTurnElements();
    if (!els.length) return alert('Mesaj bulunamadı.');
    const lastEl = els[els.length - 1];
    const card = extractCardFromElement(lastEl);
    if (!card) return;
    if (!selectedKeys.has(card.key)) {
      toggleTurnSelection(lastEl);
    } else {
      refreshBarUI();
    }
    lastEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  btnLoadAll.onclick = async () => {
    if (isProcessingImages) return;
    if (isLoadingAll) {
      stopLoadingFlag = true;
      return;
    }
    ensureFreshRoute();
    const firstEls = getTurnElements();
    if (!firstEls.length) return alert('Yüklenecek sohbet bulunamadı.');

    const sc = findScrollContainer(firstEls[0]);
    const origTop = sc.scrollTop;
    isLoadingAll = true;
    stopLoadingFlag = false;
    cachedCards = [];
    cachedKeySet.clear();
    refreshBarUI();

    // 1. Aşama: Yukarı kaydırarak lazy-loaded eski mesajları DOM'a getir
    let stableCount = 0;
    let prevHeight = sc.scrollHeight;
    for (let step = 0; step < 30; step++) {
      if (stopLoadingFlag || location.href !== boundUrl) break;
      sc.scrollTop = 0;
      await new Promise(r => setTimeout(r, 420));
      mergeCardsIntoCache(getTurnElements(), true);
      refreshBarUI();
      if (sc.scrollTop <= 2 && sc.scrollHeight === prevHeight) {
        stableCount++;
        if (stableCount >= 2) break;
      } else {
        stableCount = 0;
      }
      prevHeight = sc.scrollHeight;
    }

    // 2. Aşama: Sanallaştırmaya karşı yukarıdan aşağıya tarayarak tüm mesajları sırayla yakala
    const jumpPx = Math.max(380, Math.round((sc.clientHeight || 600) * 0.72));
    cachedCards = [];
    cachedKeySet.clear();
    for (let pos = 0; pos <= sc.scrollHeight; pos += jumpPx) {
      if (stopLoadingFlag || location.href !== boundUrl) break;
      sc.scrollTop = pos;
      await new Promise(r => setTimeout(r, 180));
      mergeCardsIntoCache(getTurnElements(), false);
      refreshBarUI();
      if (pos + (sc.clientHeight || 600) >= sc.scrollHeight) break;
    }

    sc.scrollTop = origTop;
    isLoadingAll = false;
    stopLoadingFlag = false;
    refreshBarUI();
  };

  const zeroTraceCleanForWord = (raw) => {
    const supMap = { '\u00B9':'1','\u00B2':'2','\u00B3':'3','\u2070':'0','\u2071':'i','\u2074':'4','\u2075':'5','\u2076':'6','\u2077':'7','\u2078':'8','\u2079':'9','\u207A':'+','\u207B':'-','\u207C':'=','\u207D':'(','\u207E':')','\u207F':'n' };
    const subMap = { '\u2080':'0','\u2081':'1','\u2082':'2','\u2083':'3','\u2084':'4','\u2085':'5','\u2086':'6','\u2087':'7','\u2088':'8','\u2089':'9','\u208A':'+','\u208B':'-','\u208C':'=','\u208D':'(','\u208E':')' };
    let text = String(raw || '')
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g, '')
      .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
      .replace(/[ \t]*[\u2014\u2015\u2012\u2E3A\u2E3B\uFE58][ \t]*/g, ', ')
      .replace(/(\d)\s*\u2013\s*(\d)/g, '$1-$2')
      .replace(/\u2013/g, '-')
      .replace(/\u2212/g, '-')
      .replace(/[“”„‟]/g, '"')
      .replace(/[‘’‚‛]/g, "'")
      .replace(/…/g, '...')
      .replace(/\u00D7/g, 'x')
      .replace(/【[^】]+】/g, '')
      .replace(/[ \t]+([.,;:!?])/g, '$1')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
    const toHtmlLine = (line) => escapeHtml(line)
      .replace(/[\u00B9\u00B2\u00B3\u2070-\u207F]+/g, m => `<sup>${[...m].map(c => supMap[c] || c).join('')}</sup>`)
      .replace(/[\u2080-\u208E]+/g, m => `<sub>${[...m].map(c => subMap[c] || c).join('')}</sub>`)
      .replace(/\b(10|cm|mm|m|s|R|r)\^([+-]?\d+)\b/g, '$1<sup>$2</sup>');
    const paras = text.split(/\n{2,}/).filter(Boolean);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/></head><body style="font-family:'Times New Roman',serif;font-size:12pt;line-height:1.15;color:#111827;">${paras.map(p => `<p style="margin:0 0 8pt 0;">${p.split('\n').map(toHtmlLine).join('<br/>')}</p>`).join('')}</body></html>`;
    const plain = text
      .replace(/[\u00B9\u00B2\u00B3\u2070-\u207F]/g, c => supMap[c] || c)
      .replace(/[\u2080-\u208E]/g, c => subMap[c] || c);
    return { html, plain };
  };

  btnWordCopy.onclick = async () => {
    ensureFreshRoute();
    const userSel = (window.getSelection ? window.getSelection().toString() : '').trim();
    let rawText = userSel;
    let srcLabel = 'Seçili metin';
    if (!rawText) {
      const sel = getSelectedCardsLive();
      if (sel.length > 0) {
        rawText = sel.map(c => c.txt || '').filter(Boolean).join('\n\n');
        srcLabel = `${sel.length} seçili mesaj`;
      } else {
        const els = getTurnElements();
        const lastEl = els[els.length - 1];
        rawText = lastEl ? (lastEl.innerText || lastEl.textContent || '').trim() : '';
        srcLabel = 'Son mesaj';
      }
    }
    if (!rawText) {
      statusEl.textContent = 'Kopyalanacak metin bulunamadı.';
      return;
    }
    const { html, plain } = zeroTraceCleanForWord(rawText);
    let copied = false;
    try {
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' })
        })]);
        copied = true;
      }
    } catch (e) {}
    if (!copied) {
      try {
        await navigator.clipboard.writeText(plain);
        copied = true;
      } catch (e) {}
    }
    statusEl.textContent = copied
      ? `✅ ${srcLabel} Zero-Trace Word olarak panoya kopyalandı!`
      : '⚠️ Pano erişimi engellendi; Stüdyoya Gönder seçeneğini kullanın.';
  };

  btnSend.onclick = () => {
    if (ensureFreshRoute()) {
      refreshBarUI();
      alert('Farklı bir sohbete geçildiği için liste güncel sohbete göre yenilendi. Lütfen tekrar tıklayın.');
      return;
    }
    const sel = getSelectedCardsLive();
    if (sel.length > 0) {
      sendCardsToStudio(sel, 'active');
    } else {
      sendCardsToStudio(getAllCardsLive(), null);
    }
  };

  btnDownload.onclick = () => {
    if (ensureFreshRoute()) {
      refreshBarUI();
      alert('Farklı bir sohbete geçildiği için liste güncel sohbete göre yenilendi. Lütfen tekrar tıklayın.');
      return;
    }
    const sel = getSelectedCardsLive();
    if (sel.length > 0) {
      triggerHtmlDownload(sel, 'Secili');
    } else {
      triggerHtmlDownload(getAllCardsLive());
    }
  };

  const urlWatchTimer = setInterval(() => {
    if (ensureFreshRoute()) refreshBarUI();
  }, 650);

  const fullCleanup = () => {
    stopLoadingFlag = true;
    clearInterval(urlWatchTimer);
    document.removeEventListener('click', onPageClickForPick, true);
    selectedElements.forEach(el => {
      el.style.outline = '';
      el.style.outlineOffset = '';
    });
    selectedElements.clear();
    liveImgBySrc.clear();
    processedImageCache.clear();
    if (activeTransferCleanup) {
      try { activeTransferCleanup(); } catch (e) {}
    }
    bar.remove();
    window.__sohbetOkuluExtCleanup = null;
  };
  window.__sohbetOkuluExtCleanup = fullCleanup;
  btnClose.onclick = fullCleanup;

  document.body.appendChild(bar);
  const initialEls = getTurnElements();
  if (!initialEls.length) {
    fullCleanup();
    alert('Bu sayfada aktarılacak sohbet bloğu bulunamadı.');
    return;
  }
  refreshBarUI();
})();
