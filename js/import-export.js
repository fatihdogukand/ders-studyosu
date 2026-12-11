    /* ==========================================================================
       TEMBEL CDN KÜTÜPHANE YÜKLEYİCİ (JSZip / PDF.js / Mammoth)
       ========================================================================== */
    const _lazyLibPromises = new Map();
    const LAZY_CDN_REGISTRY = {
      jszip: {
        url: 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
        check: () => window.JSZip
      },
      pdfjs: {
        url: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
        workerUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
        check: () => window.pdfjsLib
      },
      mammoth: {
        url: 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js',
        check: () => window.mammoth
      }
    };

    function _loadLazyScriptOnce(url, checkFn) {
      if (typeof checkFn === 'function') {
        const existing = checkFn();
        if (existing) return Promise.resolve(existing);
      }
      if (_lazyLibPromises.has(url)) return _lazyLibPromises.get(url);

      const p = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = url;
        script.async = true;
        script.addEventListener('load', () => {
          const lib = typeof checkFn === 'function' ? checkFn() : true;
          if (lib) resolve(lib);
          else {
            _lazyLibPromises.delete(url);
            reject(new Error(`Kütüphane başlatılamadı: ${url}`));
          }
        });
        script.addEventListener('error', () => {
          _lazyLibPromises.delete(url);
          reject(new Error(`Kütüphane yüklenemedi (internet bağlantınızı kontrol edin): ${url}`));
        });
        document.head.appendChild(script);
      });

      _lazyLibPromises.set(url, p);
      return p;
    }

    async function ensureLazyLib(name) {
      const raw = String(name || '').trim().toLowerCase();
      const key = (raw === 'pdf' || raw === 'pdf.js' || raw === 'pdfjslib')
        ? 'pdfjs'
        : (raw === 'docx' ? 'mammoth' : (raw === 'zip' ? 'jszip' : raw));
      const entry = LAZY_CDN_REGISTRY[key];
      if (!entry) throw new Error(`Bilinmeyen tembel kütüphane: ${name}`);
      const lib = await _loadLazyScriptOnce(entry.url, entry.check);
      if (key === 'pdfjs' && lib?.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
        lib.GlobalWorkerOptions.workerSrc = entry.workerUrl;
      }
      return lib;
    }
    window.ensureLazyLib = ensureLazyLib;

    /* ==========================================================================
       HIZLI ERİŞİM PANELİ, GPT HTML AKTARIMI & YEDEKLEME
       ========================================================================== */
    let quickEditMode = false;
    function toggleQuickPanel() { document.getElementById('quickPanel').classList.toggle('open'); renderQuickPanel(); }
    function toggleQuickEditMode() { quickEditMode = !quickEditMode; renderQuickPanel(); }

    function saveInstantQuickMemo() {
      const inp = document.getElementById('instantQuickMemoInput');
      const txt = inp?.value?.trim();
      if (!txt) return;
      const prevActive = db.activeNoteId;
      createNewNote(true, 'Hızlı Not · ' + new Date().toLocaleTimeString('tr-TR', {hour:'2-digit', minute:'2-digit'}), [
        { id: 'blk_' + Date.now(), role: 'Hızlı Kayıt', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: `<p>${escapeHtml(txt)}</p>`, sideNotes: [] }
      ]);
      if (prevActive) db.activeNoteId = prevActive;
      inp.value = ''; saveDatabase(); renderAll();
    }

    function renderQuickPanel() {
      const normal = document.getElementById('quickPanelNormal');
      const editor = document.getElementById('quickPanelEditor');
      const tools = db.settings.quickTools;
      normal.style.display = quickEditMode ? 'none' : 'grid';
      editor.style.display = quickEditMode ? 'block' : 'none';
      normal.innerHTML = tools.map(t => `<button class="quick-action-tile" onclick="runQuickTool('${t.id}')"><span>${t.icon}</span><span>${escapeHtml(t.label)}</span></button>`).join('');
      if (quickEditMode) {
        editor.innerHTML = DEFAULT_QUICK_TOOLS.map(def => {
          const active = tools.some(x => x.id === def.id);
          return `<label style="display:flex;align-items:center;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border-soft);"><span>${def.icon} ${def.label}</span><input type="checkbox" ${active ? 'checked' : ''} onchange="toggleQuickToolItem('${def.id}')" /></label>`;
        }).join('');
      }
    }

    function toggleQuickToolItem(id) {
      const exists = db.settings.quickTools.some(x => x.id === id);
      if (exists) db.settings.quickTools = db.settings.quickTools.filter(x => x.id !== id);
      else { const found = DEFAULT_QUICK_TOOLS.find(x => x.id === id); if (found) db.settings.quickTools.push(found); }
      saveDatabase(); renderQuickPanel();
    }

    function runQuickTool(id) {
      toggleQuickPanel();
      if (id === 'dictate') startSmartDictation(true);
      else if (id === 'offline_rec') startOfflineAudioRecording();
      else if (id === 'smart_paste') { openTransferModal(); showTransferTab('paste'); }
      else if (id === 'add_card') addCardAtEnd();
      else if (id === 'print_pdf') openPrintOptimizerModal();
    }

    let transferOptions = { target: 'new', afterBlockId: null };
    function openTransferModal(opts = {}) {
      transferOptions = {
        target: opts.target || 'new',
        afterBlockId: opts.afterBlockId || null
      };
      document.getElementById('transferModal').classList.add('open');
      showTransferTab(opts.tab || 'paste');
    }

    function openPasteAfterBlock(blockId) {
      openTransferModal({ target: 'after-block', afterBlockId: blockId, tab: 'paste' });
    }

    function __sohbetOkuluBookmarklet() {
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
            : ['user-query, model-response', '[data-test-id="user-query"], [data-test-id="model-response"]', '.conversation-container', 'chat-message', '[class*="message-card"]', 'message-content'];
      const atomicSel = 'user-query, model-response, [data-test-id="user-query"], [data-test-id="model-response"], [data-message-author-role="user"], [data-message-author-role="assistant"], [data-testid="user-message"], [data-testid="assistant-message"], .from-user-message-card-content, .to-user-message-card-content';
      function collectEls() {
        for (const s of sels) {
          const found = [...document.querySelectorAll(s)].filter(e => {
            if (e.closest('nav, aside, header, footer, form, [role="navigation"], [role="dialog"]')) return false;
            if (isGpt) {
              const r = (e.getAttribute('data-message-author-role') || '').toLowerCase();
              if (r === 'system' || r === 'tool') return false;
              if (e.matches('textarea, [contenteditable="true"]') || e.closest('[contenteditable="true"]')) return false;
            }
            return (e.innerText || '').trim().length > 0 || Boolean(e.querySelector('table, .katex, math, img:not([alt="User"]):not([alt="ChatGPT"])'));
          });
          const top = found.filter(e => !found.some(o => o !== e && o.contains(e)));
          if (top.length) {
            const out = [];
            for (const el of top) {
              if (el.matches && el.matches(atomicSel)) { out.push(el); continue; }
              const inner = [...el.querySelectorAll(atomicSel)].filter(c => (c.innerText || '').trim().length > 0 || Boolean(c.querySelector('table, .katex, math, img')));
              const innerTop = inner.filter(c => !inner.some(o => o !== c && o.contains(c)));
              if (innerTop.length) out.push(...innerTop);
              else out.push(el);
            }
            return out;
          }
        }
        return [];
      }
      function getTitle() {
        const tSels = isNb
          ? ['input.notebook-title', '.notebook-title', '[data-test-id="notebook-title"]', '.project-title', 'header h1', 'header [role="heading"]']
          : isGpt
            ? ['nav a[aria-current="page"]', 'nav [data-active="true"]', '[data-testid="conversation-title"]', 'header h1', 'main h1']
            : ['[data-test-id="conversation-title"]', '.conversation-title', '.chat-title', '[aria-current="page"]', 'nav [aria-selected="true"]', 'top-bar-actions .title'];
        for (const s of tSels) {
          const el = document.querySelector(s);
          const v = el ? (el.value || el.innerText || '').trim() : '';
          if (v && v.length > 1 && !/^(google\s*)?(gemini|notebook(lm)?|chatgpt|claude|yeni sohbet|new chat)$/i.test(v)) return v.slice(0, 60);
        }
        const dt = document.title
          .replace(/^ChatGPT\s*[-–—|·:]\s*|\s*[-–—|·:]\s*ChatGPT$/gi, '')
          .replace(/ - Google Gemini| - Notebook(LM)?| \| ChatGPT| - Claude/gi, '')
          .trim();
        if (dt && !/^(google\s*)?(gemini|notebook(lm)?|chatgpt|claude|yeni sohbet|new chat)$/i.test(dt)) return dt.slice(0, 60);
        return 'Sohbet Notu';
      }
      function serializeEls(list) {
        const cards = list.map(el => {
          const c = el.cloneNode(true);
          c.querySelectorAll('.katex-display').forEach(kd => {
            const t = kd.querySelector('annotation[encoding="application/x-tex"]');
            if (!t) return;
            const d = document.createElement('div');
            d.textContent = '$$' + t.textContent.replace(/\r\n/g, '\n').trim() + '$$';
            kd.replaceWith(d);
          });
          c.querySelectorAll('.katex').forEach(k => {
            const t = k.querySelector('annotation[encoding="application/x-tex"]');
            if (!t) return;
            const w = document.createElement('span');
            w.textContent = '$' + t.textContent.replace(/\s+/g, ' ').trim() + '$';
            k.replaceWith(w);
          });
          c.querySelectorAll('math').forEach(m => {
            const t = m.querySelector('annotation[encoding="application/x-tex"]');
            if (!t) return;
            const blk = (m.getAttribute('display') || '').toLowerCase() === 'block';
            const n = document.createElement(blk ? 'div' : 'span');
            n.textContent = blk ? '$$' + t.textContent.replace(/\r\n/g, '\n').trim() + '$$' : '$' + t.textContent.replace(/\s+/g, ' ').trim() + '$';
            m.replaceWith(n);
          });
          c.querySelectorAll('script,style,nav,header,footer,aside,form,textarea,[contenteditable="true"],button,mat-icon,svg,[role="button"],.sr-only,.message-actions,.response-footer,.citation-marker,.citations-container,sup.citation,mat-chip,[data-testid*="citation"],[data-testid*="turn-action"],[data-testid*="action-button"],[data-testid="webpage-citation-pill"],[data-testid*="reasoning"],[data-testid*="thought"],img[alt="User"],img[alt="ChatGPT"],img[data-testid*="avatar"]').forEach(b => b.remove());
          c.querySelectorAll('pre').forEach(pre => {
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
          c.querySelectorAll('*').forEach(n => {
            [...n.attributes].forEach(a => {
              if (!['href', 'colspan', 'rowspan', 'src', 'alt'].includes(a.name)) n.removeAttribute(a.name);
            });
          });
          const ownRole = (el.getAttribute('data-message-author-role') || el.getAttribute('data-turn') || '').toLowerCase();
          const nestedRole = !ownRole ? (el.querySelector('[data-message-author-role]')?.getAttribute('data-message-author-role') || '').toLowerCase() : '';
          const role = ownRole || nestedRole;
          const sig = (el.tagName + ' ' + el.className + ' ' + role).toLowerCase();
          const u = role === 'user' || (!role && /user|query|human|from-user/.test(sig));
          return { u, html: c.innerHTML.trim(), txt: (c.innerText || c.textContent || '').trim() };
        }).filter(x => x.txt.length > 0 || /<img/i.test(x.html));
        return {
          cleanHtml: cards.map(x => '<div class="card ' + (x.u ? 'user' : 'ai') + '">' + x.html + '</div>').join(''),
          cleanTxt: cards.map(x => (x.u ? 'Soru: ' : 'Ders Notu: ') + x.txt).join('\n\n---\n\n'),
          count: cards.length
        };
      }
      let els = collectEls();
      if (!els.length) return alert('Sohbet bulunamadı.');
      const picked = new Set();
      let pickMode = false;
      function cleanup() {
        document.removeEventListener('click', onPagePick, true);
        picked.forEach(el => { el.style.outline = ''; el.style.outlineOffset = ''; });
        picked.clear();
        window.__dsMobCleanup = null;
      }
      window.__dsMobCleanup = cleanup;
      function onPagePick(ev) {
        if (!pickMode || ev.target.closest('#ds-mob-bar')) return;
        const cur = collectEls();
        const hit = cur.find(el => el === ev.target || el.contains(ev.target));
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
      document.addEventListener('click', onPagePick, true);
      async function sendPayload(list, targetMode) {
        if (!list.length) return alert('Gönderilecek mesaj seçilmedi.');
        const data = serializeEls(list);
        const title = getTitle();
        try {
          await navigator.clipboard.write([new ClipboardItem({
            'text/html': new Blob([data.cleanHtml], { type: 'text/html' }),
            'text/plain': new Blob([data.cleanTxt], { type: 'text/plain' })
          })]);
        } catch (e) {
          try { await navigator.clipboard.writeText(data.cleanTxt); } catch (e2) {}
        }
        const tid = 'tr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        const studioUrl = 'https://fatihdogukand.github.io/ders-studyosu/?incoming=1&tid=' + encodeURIComponent(tid);
        const win = window.open(studioUrl, '_blank');
        if (win) {
          let sent = false;
          const onMsg = (ev) => {
            if (sent || ev.source !== win) return;
            const d = ev.data;
            const isReady = d === 'STUDIO_READY' || (d && d.type === 'STUDIO_READY');
            if (!isReady) return;
            if (d && d.tid && d.tid !== tid) return;
            sent = true;
            window.removeEventListener('message', onMsg);
            win.postMessage({
              type: 'IMPORT_NOTE',
              transferId: tid,
              sourceUrl: location.href,
              title,
              html: data.cleanHtml,
              text: data.cleanTxt,
              target: targetMode
            }, '*');
          };
          window.addEventListener('message', onMsg);
          setTimeout(() => { if (!sent) window.removeEventListener('message', onMsg); }, 20000);
        }
        cleanup();
        bar.remove();
      }
      const bar = document.createElement('div');
      bar.id = 'ds-mob-bar';
      bar.style.cssText = 'position:fixed;bottom:14px;left:10px;right:10px;z-index:2147483647;background:#143528;color:#fff;padding:10px;border-radius:14px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;box-shadow:0 10px 30px rgba(0,0,0,.45);font-family:system-ui,sans-serif';
      const bLoad = document.createElement('button');
      bLoad.style.cssText = 'background:rgba(255,255,255,.14);color:#fff;border:none;padding:9px 10px;border-radius:9px;font-weight:600;font-size:12px;cursor:pointer';
      bLoad.textContent = '📜 Tümünü Yükle';
      bLoad.onclick = async () => {
        bLoad.disabled = true;
        bLoad.textContent = '⏳ Yükleniyor...';
        const first = collectEls()[0];
        let sc = document.scrollingElement || document.documentElement;
        let p = first ? first.parentElement : null;
        while (p && p !== document.body) {
          const st = getComputedStyle(p);
          if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && p.scrollHeight > p.clientHeight + 40) { sc = p; break; }
          p = p.parentElement;
        }
        let lastH = -1;
        for (let i = 0; i < 12; i++) {
          sc.scrollTop = 0;
          await new Promise(r => setTimeout(r, 380));
          if (sc.scrollHeight === lastH && sc.scrollTop <= 2) break;
          lastH = sc.scrollHeight;
        }
        els = collectEls();
        bLoad.textContent = '📜 Yüklendi (' + els.length + ')';
        bLoad.disabled = false;
        updateButtons();
      };
      const bPick = document.createElement('button');
      bPick.style.cssText = 'background:rgba(255,255,255,.14);color:#fff;border:none;padding:9px 10px;border-radius:9px;font-weight:600;font-size:12px;cursor:pointer';
      bPick.onclick = () => { pickMode = !pickMode; updateButtons(); };
      const bSendPick = document.createElement('button');
      bSendPick.style.cssText = 'flex:1;min-width:130px;background:#fef08a;color:#143528;border:none;padding:10px;border-radius:9px;font-weight:700;font-size:12.5px;cursor:pointer;display:none';
      bSendPick.onclick = () => sendPayload([...picked], 'active');
      const bAll = document.createElement('button');
      bAll.style.cssText = 'flex:1;min-width:140px;background:#d9e89c;color:#143528;border:none;padding:10px;border-radius:9px;font-weight:700;font-size:12.5px;cursor:pointer';
      bAll.onclick = () => sendPayload(collectEls(), 'new');
      const bx = document.createElement('button');
      bx.textContent = '✕';
      bx.style.cssText = 'background:transparent;color:#9eb9ac;border:none;padding:8px;font-size:16px;cursor:pointer';
      bx.onclick = () => { cleanup(); bar.remove(); };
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
    const MOB_BOOKMARKLET_CODE = 'javascript:(' + __sohbetOkuluBookmarklet.toString() + ')();';

    function showTransferTab(tab) {
      ['tabBtnPaste', 'tabBtnFiles', 'tabBtnBookmarklet', 'tabBtnGuide'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove('active');
      });
      const map = { paste: 'tabBtnPaste', files: 'tabBtnFiles', bookmarklet: 'tabBtnBookmarklet', guide: 'tabBtnGuide' };
      const activeBtn = document.getElementById(map[tab]);
      if (activeBtn) activeBtn.classList.add('active');

      const box = document.getElementById('transferTabContent');
      if (tab === 'paste') {
        const activeNote = getActiveNote();
        const isAfterMode = transferOptions.target === 'after-block' && transferOptions.afterBlockId;
        const targetBanner = isAfterMode
          ? `Seçili kartın hemen altına yeni kart(lar) olarak eklenecek (mevcut şablon korunur).`
          : `İstediğiniz mesajı yapıştırıp mevcut <strong>"${escapeHtml(activeNote?.title || 'Aktif Not')}"</strong> içine doğrudan kart olarak ekleyebilir veya yeni not oluşturabilirsiniz.`;
        box.innerHTML = `
          <p style="font-size:12.5px;color:var(--text-muted);margin-top:0;">${targetBanner} Başlıklar, tablolar, <code>A–E</code> şıkları ve KaTeX formülleri korunur.</p>
          <div id="smartPasteRichZone" class="rich-paste-box" contenteditable="true"></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;flex-wrap:wrap;">
            ${activeNote ? `<button class="tool-btn ${transferOptions.target !== 'new' ? 'active' : ''}" onclick="processRichPasteZone('${isAfterMode ? 'after-block' : 'active'}')">➕ ${isAfterMode ? 'Kartın Altına Ekle' : 'Aktif Nota Ekle'}</button>` : ''}
            <button class="tool-btn" onclick="processRichPasteZone('quick')">⚡ Hızlı Notlara Aktar</button>
            <button class="tool-btn ${!activeNote || transferOptions.target === 'new' ? 'active' : ''}" onclick="processRichPasteZone('new')">📥 Yeni Not Oluştur</button>
          </div>
        `;
        setTimeout(() => document.getElementById('smartPasteRichZone')?.focus(), 60);
      } else if (tab === 'files') {
        box.innerHTML = `
          <p style="font-size:12.5px;color:var(--text-muted);margin-top:0;">
            Desteklenen tüm biçimler: <strong>.html, .pdf, .pptx, .docx, .md, .jsonl (Antigravity), .json / .zip (ChatGPT &amp; Sohbet Okulu yedeği), .csv, .tsv, .ipynb, .py, .m, .sql, .epub, .txt</strong> ve <strong>tahta fotoğrafları (.png/.jpg/.webp)</strong>
          </p>
          <div style="padding:9px 11px;border-radius:10px;background:var(--bg-subtle);font-size:12px;line-height:1.5;margin-bottom:8px;">
            <strong>💬 ChatGPT Sohbeti İçe Aktarma:</strong> ChatGPT'de <em>Ayarlar → Veri Kontrolleri → Verileri Dışa Aktar</em> ile indirdiğiniz <strong>.zip</strong> arşivini, içindeki <code>conversations.json</code> ya da <code>chat.html</code> dosyasını (veya tekil ChatGPT <code>.json</code> sohbetini) doğrudan seçebilirsiniz. Birden fazla sohbet varsa seçim ekranı açılır.
          </div>
          <div style="padding:9px 11px;border-radius:10px;background:var(--bg-subtle);font-size:12px;line-height:1.5;margin-bottom:10px;">
            <strong>🤖 Antigravity Sohbeti Taşıma:</strong> Antigravity'deki bir sohbetin tam kaydını almak için dosya seçicide şu yoldaki en güncel klasörü açıp <code>.system_generated\\logs\\transcript_full.jsonl</code> dosyasını seçebilirsiniz:
            <div style="display:flex;align-items:center;gap:6px;margin-top:5px;flex-wrap:wrap;">
              <code style="font-size:11px;padding:3px 6px;border-radius:6px;background:var(--bg-paper);">%USERPROFILE%\\.gemini\\antigravity\\brain</code>
              <button class="card-mini-btn" style="border:1px solid var(--border-soft);background:var(--bg-paper);" onclick="navigator.clipboard?.writeText('%USERPROFILE%\\\\.gemini\\\\antigravity\\\\brain');showStudioToast('Antigravity klasör yolu kopyalandı!')">📋 Yolu Kopyala</button>
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:7px;font-size:12.5px;margin-bottom:10px;cursor:pointer;">
            <input type="checkbox" id="openAsSlidesChk" checked />
            <span><strong>PDF ve PowerPoint (.pptx)</strong> dosyalarını Slayt-Slayt Okuyucu + Hoca Uyarısı modunda aç</span>
          </label>
          <input type="file" multiple accept=".html,.htm,.pdf,.pptx,.docx,.csv,.tsv,.ipynb,.py,.m,.sql,.js,.epub,.txt,.md,.json,.jsonl,.zip,.png,.jpg,.jpeg,.webp" onchange="handleMultiFileImport(event)" />
        `;
      } else if (tab === 'bookmarklet') {
        box.innerHTML = `
          <p style="font-size:12.5px;color:var(--text-muted);margin-top:0;">Mobil Chrome veya iPad Safari'de herhangi bir sayfayı yer imlerine <strong>NotGonder</strong> adıyla kaydedip URL kısmına aşağıdaki kodu yapıştırın. Gemini, NotebookLM, ChatGPT veya Claude açıkken adres çubuğuna <code>NotGonder</code> yazıp yıldızlı öneriye dokunun (uzun sohbet yükleme ve tekil mesaj seçimi desteklidir):</p>
          <textarea id="bmCodeBox" class="code-box" rows="4" readonly></textarea>
          <div style="display:flex;justify-content:flex-end;margin-top:8px;">
            <button class="tool-btn active" onclick="navigator.clipboard?.writeText(document.getElementById('bmCodeBox').value);showLocalNotice('📋 Bookmarklet kodu panoya kopyalandı!')">📋 Kodu Kopyala</button>
          </div>
        `;
        const bmBox = document.getElementById('bmCodeBox');
        if (bmBox) bmBox.value = MOB_BOOKMARKLET_CODE;
      } else {
        box.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;line-height:1.55;">
            <div class="changelog-item"><strong>1. Sabit Gezinti & Odak Modu:</strong> Not başlığının altındaki yapışkan çubuktan kırmızı/sarı/mor pinleri veya vurguları çoklu seçebilir, <strong>⛶ Odak</strong> ile aradaki normal kartları karartıp sadece işaretli yerlere çalışabilirsiniz.</div>
            <div class="changelog-item"><strong>2. Mesajı Doğrudan Nota Ekleme:</strong> Üstteki <strong>📥 Mesaj Ekle</strong> veya kart menüsündeki <strong>••• → Altına Mesaj Yapıştır</strong> ile seçtiğiniz mesajı şablonu, formülleri ve şıkları bozmadan doğrudan mevcut notunuza ekleyebilirsiniz.</div>
            <div class="changelog-item"><strong>3. Çoklu Yan Not, Öncül & Tahta Fotoğrafı:</strong> Kartların sağındaki <strong>📝</strong> ile sağ sütuna sınırsız yan not, altındaki <strong>➕ Öncül Ekle</strong> ile aşamalı öncüller açabilirsiniz. Fotoğraflara tıklayınca tam ekran büyür; ↻ ile döndürüp ✂️ ile kırpabilirsiniz.</div>
            <div class="changelog-item"><strong>4. Kesintisiz Dikte & Arka Plan Ses Kaydı:</strong> İnternet varken <strong>🎙️ Dikte</strong> hoca duraksasa bile kapanmaz, siz <strong>Durdur</strong> diyene kadar dinler. İnternet yoksa 5 saniyede bir yerel hafızaya yedeklenen <strong>Offline Ses Kaydı</strong> başlar.</div>
            <div class="changelog-item"><strong>5. Hızlı Notlar & Klasör Yönetimi:</strong> Sol menüdeki <strong>⚡ Hızlı notlar</strong> geçici çalışma havuzudur; işiniz bitince tek tıkla kalıcı ders klasörüne aktarabilir, klasör yanındaki <strong>📦</strong> ile o dersi tarihli ZIP olarak indirebilirsiniz.</div>
          </div>
        `;
      }
    }

    function insertImportedBlocksToNote(blocks, opts = {}) {
      const cleanBlocks = (blocks || []).filter(b => b && (stripHtml(b.html).trim().length > 0 || /<img/i.test(b.html)));
      if (!cleanBlocks.length) return false;
      const targetMode = opts.target || 'new';
      const activeNote = getActiveNote();

      if ((targetMode === 'active' || targetMode === 'after-block') && activeNote) {
        pushUndo();
        let insertIdx = activeNote.blocks.length;
        if (targetMode === 'after-block' && opts.afterBlockId) {
          const foundIdx = activeNote.blocks.findIndex(b => b.id === opts.afterBlockId);
          if (foundIdx !== -1) insertIdx = foundIdx + 1;
        }
        const prepared = cleanBlocks.map((b, i) => ({
          ...b,
          id: uid('blk') + '_' + i
        }));
        activeNote.blocks.splice(insertIdx, 0, ...prepared);
        activeNote.updatedAt = Date.now();
        saveDatabase();
        renderEditor();
        const firstId = prepared[0]?.id;
        if (firstId) setTimeout(() => scrollToBlock(firstId), 60);
        showStudioToast(`${prepared.length} kart "${activeNote.title}" notuna eklendi.`, '↩ Geri Al', () => undoLastAction());
        return true;
      }

      const toQuick = targetMode === 'quick';
      createNewNote(toQuick, opts.customTitle || ('Aktarılan Sohbet · ' + new Date().toLocaleDateString('tr-TR')), cleanBlocks);
      return true;
    }

    function looksLikeMarkdown(txt) {
      const s = String(txt || '');
      return /(^|\n)\s{0,3}(#{1,4}\s+|[-*+]\s+|\d+\.\s+|>\s+|```)|(\*\*[^*\n]+\*\*)|(^|\n)\s*\|.+\|\s*\n\s*\|?[\s:-]{3,}|\\\[[\s\S]+?\\\]|\\\([^\n]+?\\\)/m.test(s);
    }

    function cleanChatGptText(raw) {
      return String(raw || '')
        .replace(/\uE200[\s\S]*?\uE201/g, '')
        .replace(/[\uE200-\uE20F]/g, '')
        .replace(/【\d+†[^】]+】/g, '')
        .replace(/【[^】]*source[^】]*】/gi, '')
        .replace(/\r\n/g, '\n');
    }

    function markdownToStudyHtml(mdText) {
      let src = cleanChatGptText(mdText);
      const codeBlocks = [];
      const inlineCodes = [];
      const mathBlocks = [];
      const displayMathBlocks = [];

      src = src.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, body) => {
        const idx = codeBlocks.length;
        codeBlocks.push(`<pre><code>${escapeHtml(body.replace(/\n$/, ''))}</code></pre>`);
        return `\n@@SO_CODE_${idx}@@\n`;
      });

      src = src.replace(/`([^`\n]+)`/g, (_, code) => {
        const idx = inlineCodes.length;
        inlineCodes.push(`<code>${escapeHtml(code)}</code>`);
        return `@@SO_ICODE_${idx}@@`;
      });

      // Çok satırlı display math bloklarını ($$...$$ ve ChatGPT \[...\]) bütün blok olarak koru
      src = src.replace(/(?:^|\n)\s*\$\$([\s\S]+?)\$\$\s*(?=\n|$)/g, (_, inner) => {
        const idx = displayMathBlocks.length;
        displayMathBlocks.push(`<div class="math-block">$$${escapeHtml(inner.trim())}$$</div>`);
        return `\n@@SO_DMATH_${idx}@@\n`;
      });

      src = src.replace(/(?:^|\n)\s*\\\[([\s\S]+?)\\\]\s*(?=\n|$)/g, (_, inner) => {
        const idx = displayMathBlocks.length;
        displayMathBlocks.push(`<div class="math-block">$$${escapeHtml(inner.trim())}$$</div>`);
        return `\n@@SO_DMATH_${idx}@@\n`;
      });

      src = src.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (full, dInner, bInner) => {
        const idx = mathBlocks.length;
        const inner = (dInner !== undefined ? dInner : bInner).trim();
        mathBlocks.push(escapeHtml(`$$${inner}$$`));
        return `@@SO_MATH_${idx}@@`;
      });

      src = src.replace(/(^|[^\\])\$([^\n$]+?)\$|\\\(([^\n]+?)\\\)/g, (full, prefix, dMath, pMath) => {
        const lead = pMath !== undefined ? '' : (prefix || '');
        const mathBody = pMath !== undefined ? `$${pMath.trim()}$` : full.slice(lead.length);
        const idx = mathBlocks.length;
        mathBlocks.push(escapeHtml(mathBody));
        return `${lead}@@SO_MATH_${idx}@@`;
      });

      const formatInline = (line) => {
        let out = escapeHtml(line);
        out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`);
        out = out.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
        out = out.replace(/__([^_\n]+?)__/g, '<strong>$1</strong>');
        out = out.replace(/(^|[^\w])\*([^*\n]+?)\*(?=[^\w]|$)/g, '$1<em>$2</em>');
        out = out.replace(/@@SO_ICODE_(\d+)@@/g, (_, i) => inlineCodes[Number(i)] || '');
        out = out.replace(/@@SO_MATH_(\d+)@@/g, (_, i) => mathBlocks[Number(i)] || '');
        return out;
      };

      const splitTableRow = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      const isTableSep = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);

      const lines = src.split('\n');
      const out = [];
      let i = 0;

      while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        if (!trimmed) { i++; continue; }

        const cbMatch = trimmed.match(/^@@SO_CODE_(\d+)@@$/);
        if (cbMatch) {
          out.push(codeBlocks[Number(cbMatch[1])] || '');
          i++; continue;
        }

        const dmMatch = trimmed.match(/^@@SO_DMATH_(\d+)@@$/);
        if (dmMatch) {
          out.push(displayMathBlocks[Number(dmMatch[1])] || '');
          i++; continue;
        }

        if (/^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
          out.push('<hr>');
          i++; continue;
        }

        const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
        if (hMatch) {
          const lvl = hMatch[1].length;
          out.push(`<h${lvl}>${formatInline(hMatch[2])}</h${lvl}>`);
          i++; continue;
        }

        if (trimmed.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
          const headers = splitTableRow(trimmed);
          i += 2;
          const bodyRows = [];
          while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim()) {
            bodyRows.push(splitTableRow(lines[i]));
            i++;
          }
          const th = '<thead><tr>' + headers.map(c => `<th>${formatInline(c)}</th>`).join('') + '</tr></thead>';
          const tb = '<tbody>' + bodyRows.map(r => '<tr>' + headers.map((_, ci) => `<td>${formatInline(r[ci] || '')}</td>`).join('') + '</tr>').join('') + '</tbody>';
          out.push(`<table>${th}${tb}</table>`);
          continue;
        }

        if (/^>\s?/.test(trimmed)) {
          const qLines = [];
          while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
            qLines.push(lines[i].replace(/^\s*>\s?/, ''));
            i++;
          }
          out.push(`<blockquote>${qLines.map(ql => `<p>${formatInline(ql)}</p>`).join('')}</blockquote>`);
          continue;
        }

        if (/^[-*+]\s+/.test(trimmed)) {
          const items = [];
          while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
            items.push(`<li>${formatInline(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
            i++;
          }
          out.push(`<ul>${items.join('')}</ul>`);
          continue;
        }

        if (/^\d+\.\s+/.test(trimmed)) {
          const items = [];
          while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
            items.push(`<li>${formatInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
            i++;
          }
          out.push(`<ol>${items.join('')}</ol>`);
          continue;
        }

        const pLines = [];
        while (
          i < lines.length &&
          lines[i].trim() &&
          !/^@@SO_(?:CODE|DMATH)_\d+@@$/.test(lines[i].trim()) &&
          !/^(\*{3,}|-{3,}|_{3,})$/.test(lines[i].trim()) &&
          !/^(#{1,4})\s+/.test(lines[i].trim()) &&
          !/^\s*([-*+]|\d+\.|>)\s+/.test(lines[i]) &&
          !(lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))
        ) {
          pLines.push(lines[i].trim());
          i++;
        }
        pLines.forEach(pl => {
          out.push(/^[A-E][\)\.]\s+/.test(pl)
            ? `<p class="choice-line">${formatInline(pl)}</p>`
            : `<p>${formatInline(pl)}</p>`);
        });
      }

      return out.join('');
    }

    function parseAntigravityTranscriptJsonl(rawJsonl) {
      const lines = String(rawJsonl || '').split(/\r?\n/).filter(Boolean);
      const blocks = [];
      let derivedTitle = '';

      for (const line of lines) {
        let obj;
        try { obj = JSON.parse(line); } catch (e) { continue; }
        if (!obj || typeof obj !== 'object') continue;

        if (obj.type === 'USER_INPUT' && typeof obj.content === 'string') {
          let uText = obj.content;
          const reqMatch = uText.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
          if (reqMatch) {
            uText = reqMatch[1];
          } else {
            uText = uText
              .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/g, '')
              .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/g, '');
          }
          uText = uText.trim();
          if (!uText) continue;
          if (!derivedTitle) {
            derivedTitle = uText.replace(/\s+/g, ' ').slice(0, 55).trim();
          }
          blocks.push({
            id: uid('blk'),
            role: 'Benim Sorum',
            pin: '',
            pageBreak: false,
            premisesHidden: false,
            sideNotesHidden: false,
            premises: [],
            html: markdownToStudyHtml(uText),
            sideNotes: []
          });
        } else if (obj.type === 'PLANNER_RESPONSE' && typeof obj.content === 'string' && obj.content.trim()) {
          blocks.push({
            id: uid('blk'),
            role: '',
            pin: '',
            pageBreak: false,
            premisesHidden: false,
            sideNotesHidden: false,
            premises: [],
            html: markdownToStudyHtml(obj.content.trim()),
            sideNotes: []
          });
        }
      }

      return {
        title: derivedTitle ? `Antigravity · ${derivedTitle}` : `Antigravity Sohbeti · ${new Date().toLocaleDateString('tr-TR')}`,
        blocks
      };
    }

    function extractOpenAiMappingMessages(conv) {
      const mapping = conv && typeof conv.mapping === 'object' ? conv.mapping : null;
      if (!mapping) return [];
      const nodes = [];
      const visited = new Set();

      if (conv.current_node && mapping[conv.current_node]) {
        let curId = conv.current_node;
        while (curId && mapping[curId] && !visited.has(curId)) {
          visited.add(curId);
          nodes.push(mapping[curId]);
          curId = mapping[curId].parent;
        }
        nodes.reverse();
      } else {
        const allIds = Object.keys(mapping);
        const rootId = allIds.find(id => !mapping[id]?.parent || !mapping[mapping[id].parent]) || allIds[0];
        let curId = rootId;
        while (curId && mapping[curId] && !visited.has(curId)) {
          visited.add(curId);
          const n = mapping[curId];
          nodes.push(n);
          const children = Array.isArray(n.children) ? n.children.filter(c => mapping[c] && !visited.has(c)) : [];
          curId = children.length ? children[children.length - 1] : null;
        }
      }

      const skipContentTypes = new Set([
        'thoughts', 'reasoning_recap', 'tether_browsing_display', 'tether_quote',
        'system_error', 'user_editable_context', 'model_editable_context', 'sonic_webpage'
      ]);
      const messages = [];

      for (const node of nodes) {
        const msg = node?.message;
        if (!msg || typeof msg !== 'object') continue;
        const role = String(msg.author?.role || '').toLowerCase();
        if (role !== 'user' && role !== 'assistant') continue;
        const meta = msg.metadata || {};
        if (meta.is_visually_hidden_from_conversation || meta.is_user_system_message) continue;
        if (msg.recipient && msg.recipient !== 'all') continue;

        const content = msg.content || {};
        const cType = String(content.content_type || 'text').toLowerCase();
        if (skipContentTypes.has(cType)) continue;

        let rawText = '';
        if (Array.isArray(content.parts)) {
          rawText = content.parts.map(part => {
            if (typeof part === 'string') return part;
            if (part && typeof part === 'object') {
              if (typeof part.text === 'string') return part.text;
              if (part.content_type === 'image_asset_pointer' || part.asset_pointer) return '*(Görsel eki)*';
            }
            return '';
          }).filter(Boolean).join('\n\n');
        } else if (cType === 'code' && typeof content.text === 'string') {
          rawText = '```\n' + content.text.trim() + '\n```';
        } else if (typeof content.text === 'string') {
          rawText = content.text;
        }

        const cleaned = cleanChatGptText(rawText).trim();
        if (!cleaned) continue;
        messages.push({ role, text: cleaned });
      }
      return messages;
    }

    function extractSimpleChatMessages(arr) {
      if (!Array.isArray(arr)) return [];
      const out = [];
      for (const m of arr) {
        if (!m || typeof m !== 'object') continue;
        const rawRole = String(m.role || m.author?.role || m.author || m.sender || '').toLowerCase();
        if (!/^(user|human|assistant|chatgpt|gpt|ai|model)$/.test(rawRole)) continue;
        const role = /^(user|human)$/.test(rawRole) ? 'user' : 'assistant';
        let txt = '';
        if (typeof m.content === 'string') txt = m.content;
        else if (typeof m.text === 'string') txt = m.text;
        else if (Array.isArray(m.parts)) txt = m.parts.map(p => (typeof p === 'string' ? p : p?.text || '')).filter(Boolean).join('\n');
        else if (Array.isArray(m.content)) txt = m.content.map(c => (typeof c === 'string' ? c : c?.text || '')).filter(Boolean).join('\n');
        else if (m.content && typeof m.content === 'object' && Array.isArray(m.content.parts)) {
          txt = m.content.parts.map(p => (typeof p === 'string' ? p : p?.text || '')).filter(Boolean).join('\n');
        }
        const cleaned = cleanChatGptText(txt).trim();
        if (!cleaned) continue;
        out.push({ role, text: cleaned });
      }
      return out;
    }

    function buildChatGptConversationRecord(title, messages, meta = {}, idx = 0) {
      if (!messages || !messages.length) return null;
      const blocks = messages.map((m, mi) => ({
        id: uid('blk') + '_' + idx + '_' + mi,
        role: m.role === 'user' ? 'Benim Sorum' : '',
        pin: '',
        pageBreak: false,
        premisesHidden: false,
        sideNotesHidden: false,
        premises: [],
        html: markdownToStudyHtml(m.text),
        sideNotes: []
      })).filter(b => stripHtml(b.html).trim().length > 0);
      if (!blocks.length) return null;

      const fallbackTitle = (messages[0]?.text || 'ChatGPT Sohbeti').replace(/\s+/g, ' ').slice(0, 60).trim();
      const safeTitle = String(title || fallbackTitle || 'ChatGPT Sohbeti').trim().slice(0, 80);
      const preview = (messages.find(m => m.role === 'assistant')?.text || messages[0]?.text || '')
        .replace(/\s+/g, ' ').trim().slice(0, 110);
      const rawTs = Number(meta.update_time || meta.create_time || 0);
      const tsMs = rawTs > 0 ? (rawTs < 1e12 ? rawTs * 1000 : rawTs) : 0;

      return {
        id: String(meta.id || meta.conversation_id || `gpt_${idx}_${Date.now()}`),
        title: safeTitle,
        updatedAt: tsMs,
        messageCount: blocks.length,
        preview,
        blocks
      };
    }

    function extractChatGptConversationsFromJson(parsed, fallbackFileName = 'ChatGPT Sohbeti') {
      const conversations = [];
      if (!parsed || typeof parsed !== 'object') return conversations;

      if (Array.isArray(parsed)) {
        const hasMapping = parsed.some(it => it && typeof it === 'object' && it.mapping && typeof it.mapping === 'object');
        if (hasMapping) {
          parsed.forEach((conv, idx) => {
            const msgs = extractOpenAiMappingMessages(conv);
            const rec = buildChatGptConversationRecord(conv?.title, msgs, conv || {}, idx);
            if (rec) conversations.push(rec);
          });
        } else if (parsed.some(it => it && typeof it === 'object' && Array.isArray(it.messages || it.conversation))) {
          parsed.forEach((conv, idx) => {
            const msgs = extractSimpleChatMessages(conv?.messages || conv?.conversation);
            const rec = buildChatGptConversationRecord(conv?.title, msgs, conv || {}, idx);
            if (rec) conversations.push(rec);
          });
        } else {
          const msgs = extractSimpleChatMessages(parsed);
          const rec = buildChatGptConversationRecord(fallbackFileName.replace(/\.[^.]+$/, ''), msgs, {}, 0);
          if (rec) conversations.push(rec);
        }
      } else if (parsed.mapping && typeof parsed.mapping === 'object') {
        const msgs = extractOpenAiMappingMessages(parsed);
        const rec = buildChatGptConversationRecord(parsed.title || fallbackFileName.replace(/\.[^.]+$/, ''), msgs, parsed, 0);
        if (rec) conversations.push(rec);
      } else if (Array.isArray(parsed.messages || parsed.conversation)) {
        const msgs = extractSimpleChatMessages(parsed.messages || parsed.conversation);
        const rec = buildChatGptConversationRecord(parsed.title || fallbackFileName.replace(/\.[^.]+$/, ''), msgs, parsed, 0);
        if (rec) conversations.push(rec);
      }

      conversations.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      return conversations;
    }

    function extractChatGptJsonFromHtml(rawHtml) {
      const src = String(rawHtml || '');
      const marker = src.match(/(?:var|let|const|window\.)\s*jsonData\s*=\s*\[/);
      if (!marker) return null;
      const startIdx = src.indexOf('[', marker.index);
      if (startIdx === -1) return null;

      let depth = 0;
      let inStr = false;
      let escaped = false;
      for (let i = startIdx; i < src.length; i++) {
        const ch = src[i];
        if (inStr) {
          if (escaped) { escaped = false; continue; }
          if (ch === '\\') { escaped = true; continue; }
          if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') { inStr = true; continue; }
        if (ch === '[') depth++;
        else if (ch === ']') {
          depth--;
          if (depth === 0) {
            try {
              const parsed = JSON.parse(src.slice(startIdx, i + 1));
              return extractChatGptConversationsFromJson(parsed, 'ChatGPT Sohbeti');
            } catch (err) {
              return null;
            }
          }
        }
      }
      return null;
    }

    function ensureChatGptArchiveFolder() {
      const existing = db.folders.find(f => !f.parentId && /chatgpt\s*arşivi/i.test(f.name || ''));
      if (existing) return existing.id;
      const newId = 'folder_chatgpt_' + Date.now();
      db.folders.push({
        id: newId,
        parentId: null,
        name: '💬 ChatGPT Arşivi',
        pinned: false,
        collapsed: false,
        order: db.folders.filter(f => !f.parentId).length,
        updatedAt: Date.now()
      });
      foldersDirty = true;
      return newId;
    }

    function commitChatGptConversations(selectedList, useArchiveFolder = true) {
      if (!selectedList || !selectedList.length) return;
      pushUndo('all');
      const targetFolderId = useArchiveFolder
        ? ensureChatGptArchiveFolder()
        : (activeFolderId || getActiveNote()?.folderId || db.folders[0]?.id || 'folder_general');

      let lastCreated = null;
      const now = Date.now();
      for (let i = selectedList.length - 1; i >= 0; i--) {
        const conv = selectedList[i];
        const noteId = 'note_' + now + '_' + i + '_' + Math.floor(Math.random() * 1000);
        const createdTs = conv.updatedAt || now;
        const newNote = {
          id: noteId,
          folderId: targetFolderId,
          isQuickPool: false,
          title: conv.title,
          pinned: false,
          createdAt: createdTs,
          updatedAt: now,
          blocks: conv.blocks.map((b, bi) => ({ ...b, id: uid('blk') + '_' + i + '_' + bi }))
        };
        db.notes.unshift(newNote);
        lastCreated = newNote;
      }

      if (lastCreated) {
        db.activeNoteId = lastCreated.id;
        activeFolderId = targetFolderId;
      }
      selectedBlockIds.clear();
      activeMultiFilters.clear();
      closeMobileDrawers();
      saveDatabase(true);
      renderAll();
      showStudioToast(
        `${selectedList.length} ChatGPT sohbeti içe aktarıldı.`,
        '↩ Geri Al',
        () => undoLastAction()
      );
    }

    function openChatGptImportPickerModal(conversations, sourceName = 'ChatGPT') {
      if (!conversations || !conversations.length) {
        showLocalNotice(`"${sourceName}" içinde aktarılacak ChatGPT sohbeti bulunamadı.`);
        return;
      }
      if (conversations.length === 1) {
        const c = conversations[0];
        createNewNote(false, c.title, c.blocks);
        showStudioToast(`"${c.title}" (${c.messageCount} kart) içe aktarıldı.`);
        return;
      }

      const old = document.getElementById('chatGptPickerModal');
      if (old) old.remove();

      const selectedIds = new Set(conversations.slice(0, Math.min(20, conversations.length)).map(c => c.id));
      let query = '';

      const backdrop = document.createElement('div');
      backdrop.id = 'chatGptPickerModal';
      backdrop.className = 'modal-backdrop open';
      backdrop.innerHTML = `
        <div class="modal-card" style="max-width:640px;width:94vw;max-height:84vh;display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div>
              <strong>💬 ChatGPT Sohbet Seçici (${conversations.length} sohbet)</strong>
              <div style="font-size:12px;color:var(--text-muted);">${escapeHtml(sourceName)} · Aktarmak istediğiniz sohbetleri seçin</div>
            </div>
            <button type="button" class="card-mini-btn" id="gptPickerClose">✕ Kapat</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" id="gptPickerSearch" placeholder="Sohbet başlığı veya içerikte ara..." style="flex:1;min-width:180px;padding:7px 10px;border-radius:8px;border:1px solid var(--border-soft);background:var(--bg-paper);color:var(--text-main);" />
            <button type="button" class="tool-btn" id="gptPickerSelectAll">Tümünü Seç</button>
            <button type="button" class="tool-btn" id="gptPickerClearAll">Temizle</button>
          </div>
          <div id="gptPickerList" style="flex:1;min-height:180px;max-height:46vh;overflow-y:auto;border:1px solid var(--border-soft);border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:4px;"></div>
          <label style="display:flex;align-items:center;gap:7px;font-size:12.5px;cursor:pointer;">
            <input type="checkbox" id="gptPickerArchiveFolder" checked />
            <span>Seçilen sohbetleri ayrı <strong>💬 ChatGPT Arşivi</strong> klasörüne aktar</span>
          </label>
          <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
            <button type="button" class="tool-btn" id="gptPickerCancel">İptal</button>
            <button type="button" class="tool-btn active" id="gptPickerConfirm">📥 Seçilenleri Aktar</button>
          </div>
        </div>
      `;

      const closePicker = () => backdrop.remove();
      backdrop.addEventListener('click', (ev) => { if (ev.target === backdrop) closePicker(); });
      backdrop.querySelector('#gptPickerClose').addEventListener('click', closePicker);
      backdrop.querySelector('#gptPickerCancel').addEventListener('click', closePicker);

      const listEl = backdrop.querySelector('#gptPickerList');
      const searchEl = backdrop.querySelector('#gptPickerSearch');
      const confirmBtn = backdrop.querySelector('#gptPickerConfirm');
      const archiveChk = backdrop.querySelector('#gptPickerArchiveFolder');

      const getFiltered = () => {
        const q = query.trim().toLowerCase();
        if (!q) return conversations;
        return conversations.filter(c =>
          c.title.toLowerCase().includes(q) || (c.preview || '').toLowerCase().includes(q)
        );
      };

      const renderList = () => {
        const items = getFiltered();
        confirmBtn.textContent = `📥 Seçilenleri Aktar (${selectedIds.size})`;
        confirmBtn.disabled = selectedIds.size === 0;
        listEl.innerHTML = '';
        if (!items.length) {
          listEl.innerHTML = `<div style="padding:18px;text-align:center;color:var(--text-muted);font-size:12.5px;">Aramayla eşleşen sohbet bulunamadı.</div>`;
          return;
        }
        items.forEach(conv => {
          const row = document.createElement('label');
          row.style.cssText = 'display:flex;align-items:flex-start;gap:9px;padding:8px 10px;border-radius:8px;border:1px solid var(--border-soft);background:var(--bg-subtle);cursor:pointer;';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = selectedIds.has(conv.id);
          chk.style.marginTop = '3px';
          chk.addEventListener('change', () => {
            if (chk.checked) selectedIds.add(conv.id);
            else selectedIds.delete(conv.id);
            confirmBtn.textContent = `📥 Seçilenleri Aktar (${selectedIds.size})`;
            confirmBtn.disabled = selectedIds.size === 0;
          });
          const info = document.createElement('div');
          info.style.cssText = 'flex:1;min-width:0;';
          const dateTxt = conv.updatedAt ? new Date(conv.updatedAt).toLocaleDateString('tr-TR') : '';
          info.innerHTML = `
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline;">
              <strong style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(conv.title)}</strong>
              <span style="font-size:11px;color:var(--text-muted);white-space:nowrap;">${conv.messageCount} kart${dateTxt ? ' · ' + dateTxt : ''}</span>
            </div>
            ${conv.preview ? `<div style="font-size:11.5px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${escapeHtml(conv.preview)}</div>` : ''}
          `;
          row.append(chk, info);
          listEl.appendChild(row);
        });
      };

      searchEl.addEventListener('input', () => { query = searchEl.value; renderList(); });
      backdrop.querySelector('#gptPickerSelectAll').addEventListener('click', () => {
        getFiltered().forEach(c => selectedIds.add(c.id));
        renderList();
      });
      backdrop.querySelector('#gptPickerClearAll').addEventListener('click', () => {
        getFiltered().forEach(c => selectedIds.delete(c.id));
        renderList();
      });
      confirmBtn.addEventListener('click', () => {
        const picked = conversations.filter(c => selectedIds.has(c.id));
        closePicker();
        commitChatGptConversations(picked, archiveChk.checked);
      });

      document.body.appendChild(backdrop);
      renderList();
      searchEl.focus();
    }

    function parseImportedChatHtmlToBlocks(rawHtml) {
      if (!rawHtml || typeof rawHtml !== 'string') return [];
      const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
      doc.querySelectorAll('script, style').forEach(el => el.remove());
      const atomicSel = [
        '.card',
        '.study-card',
        '.study-block',
        'user-query',
        'model-response',
        '[data-test-id="user-query"]',
        '[data-test-id="model-response"]',
        '[data-message-author-role="user"]',
        '[data-message-author-role="assistant"]',
        '.from-user-message-card-content',
        '.to-user-message-card-content',
        '[data-testid="user-message"]',
        '[data-testid="assistant-message"]',
        '.font-claude-response',
        '.font-claude-message',
        '.font-user-message'
      ].join(', ');
      const rawAtomic = [...doc.querySelectorAll(atomicSel)].filter(el => {
        const roleAttr = (el.getAttribute('data-message-author-role') || '').toLowerCase();
        if (roleAttr === 'system' || roleAttr === 'tool') return false;
        return (el.textContent || '').trim().length > 0 || Boolean(el.querySelector('img, table, .katex, math'));
      });
      const atomicTop = rawAtomic.filter(el => !rawAtomic.some(other => other !== el && other.contains(el)));
      if (atomicTop.length >= 1) {
        const blocks = atomicTop.map((el, i) => {
          const ownRole = (el.getAttribute('data-message-author-role') || el.getAttribute('data-turn') || '').toLowerCase();
          const nestedRole = !ownRole ? (el.querySelector('[data-message-author-role]')?.getAttribute('data-message-author-role') || '').toLowerCase() : '';
          const authorAttr = ownRole || nestedRole;
          const sig = `${el.tagName} ${el.className || ''} ${el.getAttribute('data-test-id') || ''} ${el.getAttribute('data-testid') || ''} ${authorAttr}`.toLowerCase();
          const isUser = authorAttr === 'user' || (!authorAttr && /\buser\b|user-query|role-user|from-user|user-message/.test(sig));
          const isCustomNote = el.classList.contains('custom-note');
          const contentEl = el.querySelector('.content, .card-body, .card-content, .message-text-content, .markdown') || el;
          return {
            id: uid('blk') + '_' + i,
            role: isUser ? 'Benim Sorum' : (isCustomNote ? 'Kendi Notum' : ''),
            pin: '',
            pageBreak: false,
            premisesHidden: false,
            sideNotesHidden: false,
            premises: [],
            html: sanitizeImportedHtml(contentEl.innerHTML),
            sideNotes: []
          };
        }).filter(b => stripHtml(b.html).trim().length > 0 || /<img/i.test(b.html));
        if (blocks.length >= 1) return blocks;
      }
      return parseImportedHtmlToBlocks(rawHtml);
    }

    async function processRichPasteZone(mode = 'new') {
      const zone = document.getElementById('smartPasteRichZone');
      if (!zone) return;
      const rawText = zone.innerText.trim();
      if (!rawText && !/<img/i.test(zone.innerHTML)) return showLocalNotice('Önce yapıştırılacak metni kutuya yapıştırın.');
      await compressEmbeddedImagesInContainer(zone, 55, { wrapBareImages: false, offloadToAssets: false });
      const rawHtml = zone.innerHTML.trim();
      const normalizedMode = mode === true ? 'quick' : (mode === false ? 'new' : mode);
      const hasSemanticHtml = /<(table|h[1-6]|ul|ol|blockquote|pre|img|user-query|model-response)\b/i.test(rawHtml) || /class=["'][^"']*(card|katex|conversation-container)/i.test(rawHtml);
      const blocks = (!hasSemanticHtml && looksLikeMarkdown(rawText))
        ? [{ id: uid('blk'), role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: markdownToStudyHtml(rawText), sideNotes: [] }]
        : parseImportedChatHtmlToBlocks(rawHtml);
      if (typeof window.offloadDataImagesInBlocks === 'function') {
        await window.offloadDataImagesInBlocks(blocks);
      }
      insertImportedBlocksToNote(blocks, {
        target: normalizedMode,
        afterBlockId: transferOptions.afterBlockId,
        customTitle: 'Aktarılan Sohbet · ' + new Date().toLocaleDateString('tr-TR')
      });
      closeModal('transferModal');
    }

    function rawTextToBlocks(rawText) {
      const chunks = String(rawText || '').split(/\n{2,}/).filter(Boolean);
      return chunks.map((chunk, i) => ({
        id: uid('blk') + '_' + i, role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [],
        html: chunk.split(/\r?\n/).map(line => { const t = line.trim(); return /^[A-E][\)\.]\s+/.test(t) ? `<p class="choice-line">${escapeHtml(t)}</p>` : `<p>${escapeHtml(t)}</p>`; }).join(''),
        sideNotes: []
      }));
    }

    function importRawTextAsNote(rawText, toQuickPool = false, customTitle = '') {
      if (!rawText || !rawText.trim()) return showLocalNotice('İçe aktarılacak metin boş.');
      const blocks = rawTextToBlocks(rawText);
      createNewNote(toQuickPool, customTitle || 'Aktarılan Sohbet · ' + new Date().toLocaleDateString('tr-TR'), blocks);
      closeModal('transferModal');
    }

    function csvToHtmlTable(rawCsv, sep = ',') {
      const rows = rawCsv.trim().split(/\r?\n/).filter(Boolean).map(r => r.split(sep));
      if (!rows.length) return '<p></p>';
      const head = '<thead><tr>' + rows[0].map(c => `<th>${escapeHtml(c.trim())}</th>`).join('') + '</tr></thead>';
      const body = '<tbody>' + rows.slice(1).map(r => '<tr>' + r.map(c => `<td>${escapeHtml(c.trim())}</td>`).join('') + '</tr>').join('') + '</tbody>';
      return `<table>${head}${body}</table>`;
    }

    /* Slayt-Slayt PDF / PPTX Okuyucu Durumu */
    let slideState = { mode: 'pdf', pdfDoc: null, pptxSlides: [], page: 1, notes: {}, title: '' };

    async function openFileInSlideViewer(file, ext) {
      if (ext === 'pdf') {
        try { await ensureLazyLib('pdfjs'); } catch (_) {
          return showLocalNotice('PDF okuyucu kütüphanesi (PDF.js) yüklenemedi. İnternet bağlantısını kontrol edip tekrar deneyin.');
        }
      }
      if (ext === 'pptx') {
        try { await ensureLazyLib('jszip'); } catch (_) {
          return showLocalNotice('PowerPoint okuyucu kütüphanesi (JSZip) yüklenemedi. İnternet bağlantısını kontrol edip tekrar deneyin.');
        }
      }
      const buf = await file.arrayBuffer();
      slideState = { mode: ext, pdfDoc: null, pptxSlides: [], page: 1, notes: {}, title: file.name.replace(/\.(pdf|pptx)$/i, '') };
      const panel = document.getElementById('slideViewerPanel');
      const canvas = document.getElementById('slidePdfCanvas');
      const pptxBox = document.getElementById('slidePptxBox');

      if (ext === 'pdf') {
        slideState.pdfDoc = await pdfjsLib.getDocument({ data: buf }).promise;
        canvas.style.display = 'block';
        pptxBox.style.display = 'none';
        panel.classList.add('active');
        await renderCurrentSlide();
      } else if (ext === 'pptx') {
        const zip = await JSZip.loadAsync(buf);
        const slideFiles = Object.keys(zip.files)
          .filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k))
          .sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
        for (const sf of slideFiles) {
          const xml = await zip.files[sf].async('text');
          const texts = [...xml.matchAll(/<a:t[^>]*>([^<]+)<\/a:t>/g)].map(m => m[1]).filter(Boolean);
          slideState.pptxSlides.push(texts.length ? texts.map(t => `<p>${escapeHtml(t)}</p>`).join('') : '<p><i>(Bu slaytta metin bulunmuyor)</i></p>');
        }
        if (!slideState.pptxSlides.length) return showLocalNotice('Slayt içeriği bulunamadı.');
        canvas.style.display = 'none';
        pptxBox.style.display = 'block';
        panel.classList.add('active');
        await renderCurrentSlide();
      }
    }

    async function renderCurrentSlide() {
      const badge = document.getElementById('slidePageBadge');
      const inp = document.getElementById('slideNoteInput');
      if (slideState.mode === 'pptx') {
        document.getElementById('slidePptxBox').innerHTML = `<h3 style="margin-top:0;color:var(--accent)">Slayt ${slideState.page}</h3>` + slideState.pptxSlides[slideState.page - 1];
        badge.textContent = `Slayt ${slideState.page} / ${slideState.pptxSlides.length}`;
      } else if (slideState.pdfDoc) {
        const page = await slideState.pdfDoc.getPage(slideState.page);
        const vp = page.getViewport({ scale: 1.35 });
        const canvas = document.getElementById('slidePdfCanvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        badge.textContent = `Sayfa ${slideState.page} / ${slideState.pdfDoc.numPages}`;
      }
      inp.value = slideState.notes[slideState.page] || '';
    }

    function changeSlidePage(delta) {
      const max = slideState.mode === 'pptx' ? slideState.pptxSlides.length : (slideState.pdfDoc ? slideState.pdfDoc.numPages : 0);
      const next = slideState.page + delta;
      if (next >= 1 && next <= max) { slideState.page = next; renderCurrentSlide(); }
    }
    function saveCurrentSlideNote() { slideState.notes[slideState.page] = document.getElementById('slideNoteInput').value; }
    function closeSlideViewer() { document.getElementById('slideViewerPanel').classList.remove('active'); }

    function appendSlideNotesToActiveNote() {
      const entries = Object.entries(slideState.notes).filter(([, v]) => v.trim());
      if (!entries.length) return showLocalNotice('Henüz slayt notu yazmadınız.');
      const note = getActiveNote();
      if (!note) return;
      pushUndo();
      const listHtml = `<h3>📌 ${escapeHtml(slideState.title)} · Slayt Notları</h3><ul>` +
        entries.map(([p, t]) => `<li><strong>Sayfa ${p}:</strong> ${escapeHtml(t)}</li>`).join('') + '</ul>';
      note.blocks.push({
        id: 'blk_' + Date.now(), role: 'Slayt Notları', pin: 'purple', pageBreak: false,
        premisesHidden: false, sideNotesHidden: false, premises: [], html: listHtml, sideNotes: []
      });
      note.updatedAt = Date.now();
      closeSlideViewer(); saveDatabase(); renderEditor();
    }

    function copyAllSlideNotesForAi() {
      const entries = Object.entries(slideState.notes).filter(([, v]) => v.trim());
      if (!entries.length) return showLocalNotice('Henüz slayt notu yazmadınız.');
      const txt = `"${slideState.title}" sunumunu takip ederken aldığım şu sayfa bazlı hoca uyarılarını ders notuma entegre edebilir misin?\n\n` +
        entries.map(([p, t]) => `- Sayfa ${p}: ${t}`).join('\n');
      navigator.clipboard?.writeText(txt);
      showLocalNotice('📋 Tüm slayt notları yapay zekaya aktarmak üzere panoya kopyalandı!');
    }

    async function handleMultiFileImport(e) {
      const files = [...(e.target.files || [])];
      const asSlides = document.getElementById('openAsSlidesChk')?.checked;
      for (const file of files) {
        const ext = file.name.split('.').pop().toLowerCase();
        try {
          if (ext === 'txt') {
            importRawTextAsNote(await file.text(), false, file.name.replace(/\.txt$/i, ''));
          } else if (ext === 'md') {
            const mdTxt = await file.text();
            createNewNote(false, file.name.replace(/\.md$/i, ''), [{
              id: uid('blk'), role: '', pin: '', pageBreak: false,
              premisesHidden: false, sideNotesHidden: false, premises: [],
              html: markdownToStudyHtml(mdTxt), sideNotes: []
            }]);
          } else if (ext === 'jsonl') {
            const res = parseAntigravityTranscriptJsonl(await file.text());
            if (!res.blocks.length) {
              showLocalNotice(`"${file.name}" içinde aktarılacak Antigravity sohbet mesajı bulunamadı.`);
              continue;
            }
            createNewNote(false, res.title, res.blocks);
          } else if (ext === 'html' || ext === 'htm') {
            const rawHtml = await file.text();
            let restored = false;
            try {
              const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
              const dataEl = doc.getElementById('sohbetOkuluStandaloneData');
              if (dataEl && dataEl.textContent) {
                const payload = JSON.parse(dataEl.textContent);
                if (payload?.note && Array.isArray(payload.note.blocks) && payload.note.blocks.length) {
                  const blocks = payload.note.blocks.map((b, i) => ({
                    id: uid('blk') + '_' + i,
                    role: String(b.role || ''),
                    pin: ['red', 'yellow', 'purple'].includes(b.pin) ? b.pin : '',
                    pageBreak: Boolean(b.pageBreak),
                    premisesHidden: Boolean(b.premisesHidden),
                    sideNotesHidden: Boolean(b.sideNotesHidden),
                    premises: Array.isArray(b.premises) ? b.premises.map((p, pi) => ({
                      id: uid('pr') + '_' + pi,
                      align: ['left', 'full', 'right'].includes(p.align) ? p.align : 'full',
                      customW: String(p.customW || ''),
                      customH: String(p.customH || ''),
                      html: sanitizeImportedHtml(String(p.html || '')),
                      mediaHtml: p.mediaHtml ? sanitizeImportedHtml(String(p.mediaHtml)) : ''
                    })) : [],
                    html: sanitizeImportedHtml(String(b.html || '')),
                    sideNotes: Array.isArray(b.sideNotes) ? b.sideNotes.map((s, si) => ({
                      id: uid('sn') + '_' + si,
                      pos: s.pos === 'bottom' ? 'bottom' : 'right',
                      offsetTop: Number(s.offsetTop || 0),
                      customW: String(s.customW || ''),
                      customH: String(s.customH || ''),
                      html: sanitizeImportedHtml(String(s.html ?? escapeHtml(s.text || '')))
                    })) : []
                  }));
                  createNewNote(false, String(payload.note.title || file.name.replace(/\.html?$/i, '')).slice(0, 80), blocks);
                  restored = true;
                }
              }
            } catch (err) {}
            if (!restored) {
              const gptFromHtml = extractChatGptJsonFromHtml(rawHtml);
              if (gptFromHtml && gptFromHtml.length) {
                openChatGptImportPickerModal(gptFromHtml, file.name);
              } else {
                const blocks = parseImportedChatHtmlToBlocks(rawHtml);
                createNewNote(false, file.name.replace(/\.html?$/i, ''), blocks);
              }
            }
          } else if (ext === 'csv' || ext === 'tsv') {
            const tbl = csvToHtmlTable(await file.text(), ext === 'tsv' ? '\t' : ',');
            createNewNote(false, file.name.replace(/\.(csv|tsv)$/i, ''), [{
              id: uid('blk'), role: 'Veri Tablosu', pin: '', pageBreak: false,
              premisesHidden: false, sideNotesHidden: false, premises: [], html: tbl, sideNotes: []
            }]);
          } else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
            const dataUrl = await new Promise((res) => { const r = new FileReader(); r.onload = ev => res(ev.target.result); r.readAsDataURL(file); });
            const img = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.src = dataUrl; });
            const compressed = compressImageToTarget(img, 50);
            const assetHash = typeof window.soAssets?.storeAssetDataUrl === 'function'
              ? await window.soAssets.storeAssetDataUrl(compressed).catch(() => '')
              : '';
            const photoId = uid('img');
            const imgAttr = assetHash ? `data-asset="${assetHash}"` : `src="${compressed}"`;
            const photoHtml = `<div class="inline-photo-card" id="${photoId}" contenteditable="false"><div class="inline-photo-bar"><button class="card-mini-btn" onclick="rotateInlineImage('${photoId}')">↻</button><button class="card-mini-btn" onclick="openCropModalForInline('${photoId}')">✂️</button><button class="card-mini-btn" onclick="removeInlineImage('${photoId}')">✕</button></div><img ${imgAttr} data-rot="0" alt="${escapeAttr(file.name)}" style="cursor:zoom-in;" onclick="openPhotoLightbox(this.src)" /></div>`;
            createNewNote(false, file.name.replace(/\.[^.]+$/, ''), [{
              id: uid('blk'), role: 'Tahta Görseli', pin: 'purple', pageBreak: false,
              premisesHidden: false, sideNotesHidden: false, premises: [], html: photoHtml, sideNotes: []
            }]);
          } else if (ext === 'ipynb') {
            const nb = JSON.parse(await file.text());
            const cells = Array.isArray(nb.cells) ? nb.cells : [];
            const blocks = cells.map((c, i) => {
              const srcTxt = Array.isArray(c.source) ? c.source.join('') : String(c.source || '');
              const cellHtml = c.cell_type === 'code'
                ? `<pre><code>${escapeHtml(srcTxt)}</code></pre>`
                : srcTxt.split(/\n{2,}/).map(p => `<p>${escapeHtml(p)}</p>`).join('');
              return { id: uid('blk') + '_' + i, role: c.cell_type === 'code' ? 'Kod Hücresi' : '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: cellHtml, sideNotes: [] };
            }).filter(b => stripHtml(b.html).trim().length > 0);
            if (blocks.length) createNewNote(false, file.name.replace(/\.ipynb$/i, ''), blocks);
          } else if (['py', 'm', 'sql', 'js'].includes(ext)) {
            const codeTxt = await file.text();
            createNewNote(false, file.name, [{
              id: uid('blk'), role: ext.toUpperCase() + ' Kodu', pin: '', pageBreak: false,
              premisesHidden: false, sideNotesHidden: false, premises: [], html: `<pre><code>${escapeHtml(codeTxt)}</code></pre>`, sideNotes: []
            }]);
          } else if (ext === 'json') {
            const parsed = JSON.parse(await file.text());
            if (parsed && Array.isArray(parsed.notes) && Array.isArray(parsed.folders)) {
              openContextualConfirm(`${parsed.notes.length} not içeren Sohbet Okulu yedeği geri yüklensin mi?`, {
                confirmText: '↩️ Yedeği Yükle',
                danger: false,
                onConfirm: () => applyValidatedBackup(parsed)
              });
            } else {
              const gptConvs = extractChatGptConversationsFromJson(parsed, file.name);
              if (gptConvs.length) {
                openChatGptImportPickerModal(gptConvs, file.name);
              } else {
                createNewNote(false, file.name, [{
                  id: uid('blk'), role: 'JSON Veri', pin: '', pageBreak: false,
                  premisesHidden: false, sideNotesHidden: false, premises: [], html: `<pre><code>${escapeHtml(JSON.stringify(parsed, null, 2))}</code></pre>`, sideNotes: []
                }]);
              }
            }
          } else if (ext === 'zip') {
            const JSZipLib = await ensureLazyLib('jszip');
            const zip = await JSZipLib.loadAsync(await file.arrayBuffer());
            const names = Object.keys(zip.files);
            const backupEntry = names.find(k => /(^|\/)sohbet_okulu_tam_yedek\.json$/i.test(k));
            const convEntry = names.find(k => /(^|\/)conversations\.json$/i.test(k));
            const chatHtmlEntry = names.find(k => /(^|\/)chat\.html$/i.test(k));
            if (backupEntry) {
              const parsed = JSON.parse(await zip.files[backupEntry].async('text'));
              if (parsed && Array.isArray(parsed.notes) && Array.isArray(parsed.folders)) {
                openContextualConfirm(`${parsed.notes.length} not içeren Sohbet Okulu ZIP yedeği geri yüklensin mi?`, {
                  confirmText: '↩️ Yedeği Yükle',
                  danger: false,
                  onConfirm: () => applyValidatedBackup(parsed)
                });
              }
            } else if (convEntry) {
              const parsed = JSON.parse(await zip.files[convEntry].async('text'));
              const gptConvs = extractChatGptConversationsFromJson(parsed, file.name);
              openChatGptImportPickerModal(gptConvs, file.name);
            } else if (chatHtmlEntry) {
              const htmlStr = await zip.files[chatHtmlEntry].async('text');
              const gptConvs = extractChatGptJsonFromHtml(htmlStr);
              openChatGptImportPickerModal(gptConvs || [], file.name);
            } else {
              showLocalNotice(`"${file.name}" içinde tanınan ChatGPT (conversations.json / chat.html) veya Sohbet Okulu yedeği bulunamadı.`);
            }
          } else if (ext === 'epub') {
            const JSZipLib = await ensureLazyLib('jszip');
            const zip = await JSZipLib.loadAsync(await file.arrayBuffer());
            const xhtmlFiles = Object.keys(zip.files).filter(k => /\.(xhtml|html|htm)$/i.test(k)).sort();
            const blocks = [];
            for (let i = 0; i < xhtmlFiles.length; i++) {
              const raw = await zip.files[xhtmlFiles[i]].async('text');
              const clean = sanitizeImportedHtml(raw);
              if (stripHtml(clean).trim().length > 20) {
                blocks.push({ id: uid('blk') + '_' + i, role: `Bölüm ${blocks.length + 1}`, pin: '', pageBreak: true, premisesHidden: false, sideNotesHidden: false, premises: [], html: clean, sideNotes: [] });
              }
            }
            if (blocks.length) createNewNote(false, file.name.replace(/\.epub$/i, ''), blocks);
          } else if (ext === 'docx') {
            const mammothLib = await ensureLazyLib('mammoth');
            const res = await mammothLib.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
            const docxBlocks = [{ id: uid('blk'), role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: sanitizeImportedHtml(res.value), sideNotes: [] }];
            if (typeof window.offloadDataImagesInBlocks === 'function') {
              await window.offloadDataImagesInBlocks(docxBlocks);
            }
            createNewNote(false, file.name.replace(/\.docx$/i, ''), docxBlocks);
          } else if (ext === 'pdf') {
            const pdfLib = await ensureLazyLib('pdfjs');
            if (asSlides) {
              await openFileInSlideViewer(file, 'pdf');
            } else {
              const pdf = await pdfLib.getDocument({ data: await file.arrayBuffer() }).promise;
              let fullText = '';
              for (let p = 1; p <= pdf.numPages; p++) {
                const page = await pdf.getPage(p);
                const tc = await page.getTextContent();
                fullText += tc.items.map(it => it.str).join(' ') + '\n\n';
              }
              importRawTextAsNote(fullText, false, file.name.replace(/\.pdf$/i, ''));
            }
          } else if (ext === 'pptx') {
            const JSZipLib = await ensureLazyLib('jszip');
            if (asSlides) {
              await openFileInSlideViewer(file, 'pptx');
            } else {
              const zip = await JSZipLib.loadAsync(await file.arrayBuffer());
              const slideFiles = Object.keys(zip.files).filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort();
              let slidesText = '';
              for (const sf of slideFiles) {
                const xml = await zip.files[sf].async('text');
                slidesText += [...xml.matchAll(/<a:t[^>]*>([^<]+)<\/a:t>/g)].map(m => m[1]).join(' ') + '\n\n';
              }
              importRawTextAsNote(slidesText, false, file.name.replace(/\.pptx$/i, ''));
            }
          }
        } catch (err) {
          showLocalNotice(`"${file.name}" içe aktarılırken hata oluştu: ${err.message}`);
        }
      }
      closeModal('transferModal');
    }

    let pendingIncomingPayload = null;
    function dismissIncomingBridgeModal() {
      pendingIncomingPayload = null;
      closeModal('incomingBridgeModal');
    }

    function applyPendingIncoming(mode) {
      if (!pendingIncomingPayload) return closeModal('incomingBridgeModal');
      const p = pendingIncomingPayload;
      pendingIncomingPayload = null;
      closeModal('incomingBridgeModal');
      insertImportedBlocksToNote(p.blocks, { target: mode, customTitle: p.title });
    }

    function initIncomingBridge() {
      const allowedOrigins = new Set([
        location.origin,
        'https://fatihdogukand.github.io',
        'https://gemini.google.com',
        'https://notebook.google.com',
        'https://notebooklm.google.com',
        'https://chatgpt.com',
        'https://www.chatgpt.com',
        'https://chat.openai.com',
        'https://claude.ai'
      ]);
      const params = new URLSearchParams(location.search);
      const isIncoming = params.get('incoming') === '1';
      const expectedTid = params.get('tid') || '';
      const processedTransferIds = new Set();
      let lastSignature = '';
      let lastSignatureAt = 0;

      if (isIncoming && window.opener) {
        if (expectedTid) {
          window.opener.postMessage({ type: 'STUDIO_READY', tid: expectedTid }, '*');
        } else {
          window.opener.postMessage({ type: 'STUDIO_READY' }, '*');
        }
      }

      window.addEventListener('message', (event) => {
        const hasOpener = Boolean(window.opener);
        const isTrustedOrigin = allowedOrigins.has(event.origin) || (hasOpener && event.source === window.opener);
        if (!isTrustedOrigin) return;
        if (isIncoming && hasOpener && event.source !== window.opener) return;

        const msg = event.data;
        if (!msg || typeof msg !== 'object' || msg.type !== 'IMPORT_NOTE') return;
        if (expectedTid && msg.transferId && msg.transferId !== expectedTid) return;

        if (msg.transferId) {
          if (processedTransferIds.has(msg.transferId)) return;
          processedTransferIds.add(msg.transferId);
        }

        const rawHtml = typeof msg.html === 'string' ? msg.html.trim() : '';
        const rawText = typeof msg.text === 'string' ? msg.text.trim() : '';
        if (!rawHtml && !rawText) return;

        const title = String(msg.title || 'Sohbet Aktarımı').slice(0, 80);
        const sig = `${title}::${rawHtml.length}::${rawText.length}::${(rawHtml || rawText).slice(0, 120)}`;
        const now = Date.now();
        if (sig === lastSignature && now - lastSignatureAt < 5000) return;
        lastSignature = sig;
        lastSignatureAt = now;

        const incomingCards = Array.isArray(msg.cards) ? msg.cards.filter(c => c && typeof c.html === 'string' && (stripHtml(c.html).trim().length > 0 || /<img/i.test(c.html))) : [];
        const blocks = incomingCards.length > 0
          ? incomingCards.map((c, i) => ({
              id: uid('blk') + '_' + i,
              role: typeof c.role === 'string' ? c.role : '',
              pin: '',
              pageBreak: false,
              premisesHidden: false,
              sideNotesHidden: false,
              premises: [],
              html: sanitizeImportedHtml(c.html),
              sideNotes: []
            }))
          : (rawHtml ? parseImportedChatHtmlToBlocks(rawHtml) : rawTextToBlocks(rawText));
        if (!blocks.length) return;

        const explicitTarget = msg.target === 'active' || msg.target === 'new' || msg.target === 'quick' ? msg.target : null;
        if (explicitTarget) {
          insertImportedBlocksToNote(blocks, { target: explicitTarget, customTitle: title });
          return;
        }

        const activeNote = getActiveNote();
        if (!activeNote) {
          insertImportedBlocksToNote(blocks, { target: 'new', customTitle: title });
          return;
        }

        pendingIncomingPayload = { title, blocks, sourceUrl: msg.sourceUrl || event.origin };
        const infoEl = document.getElementById('incomingBridgeInfo');
        const activeBtn = document.getElementById('btnIncomingAppendActive');
        if (infoEl) {
          const preview = stripHtml(blocks[0].html || '').trim().slice(0, 140);
          infoEl.innerHTML = `
            <div><strong>Başlık:</strong> ${escapeHtml(title)}</div>
            <div><strong>Kart Sayısı:</strong> ${blocks.length} kart</div>
            ${preview ? `<div style="margin-top:6px;padding:8px 10px;border-radius:8px;background:var(--bg-subtle);font-size:12px;color:var(--text-muted);">${escapeHtml(preview)}${preview.length >= 140 ? '...' : ''}</div>` : ''}
          `;
        }
        if (activeBtn) {
          activeBtn.textContent = `➕ Aktif Nota Ekle (${activeNote.title.slice(0, 32)})`;
        }
        document.getElementById('incomingBridgeModal').classList.add('open');
      });
    }

    async function exportSingleFolderZip(folderId) {
      const rootFolder = db.folders.find(f => f.id === folderId);
      if (!rootFolder) return;
      let JSZipLib;
      try {
        JSZipLib = await ensureLazyLib('jszip');
      } catch (_) {
        return showLocalNotice('ZIP kütüphanesi (JSZip) yüklenemedi. İnternet bağlantısını kontrol edip tekrar deneyin.');
      }
      window.renderAllMathNow?.();
      const zip = new JSZipLib();
      const dateStr = new Date().toISOString().slice(0, 10);
      const safeRoot = rootFolder.name.replace(/[^\w\s-ğüşıöçĞÜŞİÖÇ]/g, '').trim() || 'Klasor';
      const rootDir = zip.folder(`${safeRoot}_${dateStr}`);

      const addBranch = async (fId, dir) => {
        const folderNotes = db.notes.filter(n => !n.isQuickPool && n.folderId === fId);
        for (const n of folderNotes) {
          const safeTitle = (n.title || 'Not').replace(/[^\w\s-ğüşıöçĞÜŞİÖÇ]/g, '').trim() || 'Not';
          const inlined = typeof window.inlineAssetsInNote === 'function' ? await window.inlineAssetsInNote(n) : n;
          dir.file(`${safeTitle}.html`, buildStandaloneNoteHtml(inlined));
        }
        const subFolders = db.folders.filter(sub => (sub.parentId || null) === fId);
        for (const sub of subFolders) {
          const subName = sub.name.replace(/[^\w\s-ğüşıöçĞÜŞİÖÇ]/g, '').trim() || 'AltKlasor';
          await addBranch(sub.id, dir.folder(subName));
        }
      };

      await addBranch(folderId, rootDir);
      downloadBlob(await zip.generateAsync({ type: 'blob' }), `${safeRoot}_${dateStr}.zip`);
    }

    async function exportZipBackup() {
      let JSZipLib;
      try {
        JSZipLib = await ensureLazyLib('jszip');
      } catch (_) {
        return exportJsonBackup();
      }
      window.renderAllMathNow?.();
      attachFolderTrailsToNotes();
      const exportDb = typeof window.inlineAssetsInDb === 'function' ? await window.inlineAssetsInDb(db) : db;
      const zip = new JSZipLib();
      const dateStr = new Date().toISOString().slice(0, 10);
      const root = zip.folder(`SohbetOkulu_Yedek_${dateStr}`);
      root.file('sohbet_okulu_tam_yedek.json', JSON.stringify(exportDb, null, 2));

      const sanitizeName = (s, fallback) => String(s || '').replace(/[^\w\s-ğüşıöçĞÜŞİÖÇ]/g, '').trim() || fallback;
      const usedFolders = new Set();
      const addFolderTree = (parentId, dir) => {
        const children = (exportDb.folders || []).filter(f => (f.parentId || null) === parentId);
        children.forEach(f => {
          usedFolders.add(f.id);
          const subDir = dir.folder(sanitizeName(f.name, 'Klasor'));
          exportDb.notes.filter(n => !n.isQuickPool && n.folderId === f.id).forEach(n => {
            subDir.file(`${sanitizeName(n.title, 'Not')}_${dateStr}.html`, buildStandaloneNoteHtml(n));
          });
          addFolderTree(f.id, subDir);
        });
      };
      addFolderTree(null, root);

      // Hızlı notlar ve eşleşmeyen kalan notları da kaybetmeden ekle
      const quickNotes = exportDb.notes.filter(n => n.isQuickPool || !usedFolders.has(n.folderId));
      if (quickNotes.length) {
        const qDir = root.folder('Hizli_ve_Diger_Notlar');
        quickNotes.forEach(n => {
          qDir.file(`${sanitizeName(n.title, 'Not')}_${dateStr}.html`, buildStandaloneNoteHtml(n));
        });
      }
      downloadBlob(await zip.generateAsync({ type: 'blob' }), `SohbetOkulu_Yedek_${dateStr}.zip`);
    }



    async function shareOrDownloadHtmlFile(htmlContent, filename, shareTitle) {
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      if (isMobileUI() && navigator.share && navigator.canShare) {
        try {
          const file = new File([blob], filename, { type: 'text/html' });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ title: shareTitle, files: [file] });
            return;
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      downloadBlob(blob, filename);
    }

    async function exportActiveNoteHtml() {
      const note = getActiveNote();
      if (!note) return showLocalNotice('Dışa aktarılacak aktif not bulunamadı.');
      window.renderAllMathNow?.();
      const exportNote = typeof window.inlineAssetsInNote === 'function' ? await window.inlineAssetsInNote(note, { renderInkSvg: true }) : note;
      const dateStr = new Date().toISOString().slice(0, 10);
      const safeFile = (exportNote.title || 'Ders_Notu').replace(/[^\w\s-ğüşıöçĞÜŞİÖÇ]/g, '').trim().replace(/\s+/g, '_') || 'Ders_Notu';
      const htmlContent = buildStandaloneNoteHtml(exportNote);
      shareOrDownloadHtmlFile(htmlContent, `${safeFile}_${dateStr}.html`, exportNote.title || 'Ders Notu');
    }

    function openWordExportModal(opts = {}) {
      window.renderAllMathNow?.();
      const merged = { ...opts, selectedBlockIds: new Set(selectedBlockIds) };
      if (typeof window.__wordExportOpen === 'function') {
        window.__wordExportOpen(merged);
      } else {
        import('./word-export/ui-modal.js')
          .then(m => m.openWordExportModal(merged))
          .catch(err => showLocalNotice('Word dışa aktarma modülü yüklenemedi: ' + (err?.message || err)));
      }
    }

    async function exportJsonBackup() {
      window.renderAllMathNow?.();
      const exportDb = typeof window.inlineAssetsInDb === 'function' ? await window.inlineAssetsInDb(db) : db;
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadBlob(new Blob([JSON.stringify(exportDb, null, 2)], { type: 'application/json' }), `SohbetOkulu_Yedek_${dateStr}.json`);
    }

    async function applyValidatedBackup(parsed) {
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.notes)) {
        showLocalNotice('Geçersiz veya bozuk yedek dosyası.');
        return;
      }
      if (!Array.isArray(parsed.folders) || !parsed.folders.length) {
        parsed.folders = [{ id: 'folder_general', parentId: null, name: 'Genel Dersler', pinned: false, collapsed: false, order: 0 }];
      }
      if (typeof window.soAssets?.restoreInlinedInkAssetsInDb === 'function') {
        await window.soAssets.restoreInlinedInkAssetsInDb(parsed).catch(() => {});
      }
      parsed.settings = { ...db.settings, ...(parsed.settings || {}) };
      db = parsed;
      ensureNotesHaveValidFolders();
      foldersDirty = true;
      saveDatabase(true, true);
      renderAll();
      showStudioToast(`✅ ${db.notes.length} adet not ve ${db.folders.length} klasör yapısı geri yüklendi.`, null, null, 4500);
    }

    async function importBackupFile(e) {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        if (file.name.endsWith('.json')) {
          applyValidatedBackup(JSON.parse(await file.text()));
        } else if (file.name.endsWith('.zip')) {
          let JSZipLib;
          try {
            JSZipLib = await ensureLazyLib('jszip');
          } catch (_) {
            showLocalNotice('ZIP kütüphanesi (JSZip) yüklenemedi. İnternet bağlantısını kontrol edip tekrar deneyin.');
            return;
          }
          const zip = await JSZipLib.loadAsync(await file.arrayBuffer());
          const jsonEntry = Object.values(zip.files).find(f => f.name.endsWith('.json'));
          if (jsonEntry) applyValidatedBackup(JSON.parse(await jsonEntry.async('text')));
          else showLocalNotice('ZIP arşivinde yedek JSON dosyası bulunamadı.');
        }
      } catch (err) {
        showLocalNotice('Yedek dosyası okunamadı: ' + err.message);
      }
      closeModal('backupModal');
    }

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    /* Offline Ses Kaydı IndexedDB Temizlik & Çökme Kurtarma */
    function clearSavedAudioChunks() {
      try {
        const req = indexedDB.open('SohbetOkuluAudioDB', 1);
        req.onsuccess = () => {
          if (req.result.objectStoreNames.contains('chunks')) {
            req.result.transaction('chunks', 'readwrite').objectStore('chunks').clear();
          }
        };
      } catch (e) {}
    }

    function checkInterruptedAudioRecovery() {
      try {
        const req = indexedDB.open('SohbetOkuluAudioDB', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('chunks');
        req.onsuccess = () => {
          const store = req.result.transaction('chunks', 'readonly').objectStore('chunks');
          const getAllReq = store.getAll();
          getAllReq.onsuccess = () => {
            const chunks = getAllReq.result || [];
            if (chunks.length > 0) {
              showStudioToast(`Önceki oturumdan yarım kalmış ${chunks.length} parçalık ses kaydı bulundu.`, '⬇️ İndir', () => {
                const blob = new Blob(chunks, { type: chunks[0].type || 'audio/webm' });
                downloadBlob(blob, `SohbetOkulu_Kurtarilan_Ses_${new Date().toISOString().slice(0, 10)}.webm`);
                clearSavedAudioChunks();
              }, 12000);
            }
          };
        };
      } catch (e) {}
    }


    /* Yalnızca HTTP/HTTPS ortamında Service Worker & Manifest bağla (yerel file:// hatalarını önler) */
    if (location.protocol.startsWith('http')) {
      const mf = document.createElement('link');
      mf.rel = 'manifest'; mf.href = './manifest.json';
      document.head.appendChild(mf);
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    window.addEventListener('DOMContentLoaded', async () => {
      await loadDatabase();
      applyViewportModeClass();
      updateNetworkBadge();
      if (isMobileUI() || window.innerWidth <= TABLET_MAX_W) {
        document.getElementById('workspaceWrap').classList.add('right-collapsed');
      }
      if (isMobileUI()) {
        librarySectionCollapsed = true;
        footerSectionCollapsed = true;
        document.getElementById('appShell').classList.add('sidebar-collapsed');
      }
      const edScroll = document.getElementById('editorScroll');
      const topFab = document.getElementById('scrollTopFab');
      if (edScroll && topFab) {
        edScroll.addEventListener('scroll', () => {
          topFab.classList.toggle('visible', edScroll.scrollTop > 380);
        }, { passive: true });
      }
      initIncomingBridge();
      checkInterruptedAudioRecovery();
      renderAll();
      setTimeout(() => { compressBloatedNotesAndSync({ force: false, silent: true }); }, 750);
    });

    window.addEventListener('load', () => {
      renderMathInContainer(document.getElementById('editorContainer'));
      autoFitWideBlocksInContainer(document.getElementById('editorContainer'));
    });
