    /* ==========================================================================
       ORİJİNAL KART KOPYALA / YAPIŞTIR & BAŞKA NOTA GÖNDER / TAŞI MOTORU
       ========================================================================== */
    const COPIED_CARDS_KEY = 'sohbet_copied_cards_v1';
    let copiedStudioCardsMem = null;
    let pendingSendBlockIds = [];
    let pendingSendMode = 'copy'; // 'copy' | 'move'
    let pendingSendPosition = 'end'; // 'end' | 'start'

    function getCopiedStudioCards() {
      if (Array.isArray(copiedStudioCardsMem)) return copiedStudioCardsMem;
      try {
        const raw = sessionStorage.getItem(COPIED_CARDS_KEY);
        copiedStudioCardsMem = raw ? JSON.parse(raw) : [];
      } catch (_) {
        copiedStudioCardsMem = [];
      }
      return Array.isArray(copiedStudioCardsMem) ? copiedStudioCardsMem : [];
    }

    function setCopiedStudioCards(cards) {
      copiedStudioCardsMem = Array.isArray(cards) ? cards : [];
      try {
        if (copiedStudioCardsMem.length) sessionStorage.setItem(COPIED_CARDS_KEY, JSON.stringify(copiedStudioCardsMem));
        else sessionStorage.removeItem(COPIED_CARDS_KEY);
      } catch (_) {}
    }

    function copyStudioCardsByIds(blockIds) {
      const note = getActiveNote();
      if (!note || !Array.isArray(blockIds) || !blockIds.length) return;
      const idSet = new Set(blockIds);
      const cards = note.blocks.filter(b => idSet.has(b.id)).map(cloneBlockFast);
      if (!cards.length) return;
      setCopiedStudioCards(cards);

      // Sistem panosuna da hem zengin HTML hem özel kart yükü koy (başka notta Ctrl+V yapınca da orijinal kart olarak yapışsın!)
      try {
        const encoded = encodeURIComponent(JSON.stringify(cards));
        const richHtml = `<div data-sohbet-cards-payload="${encoded}">` + cards.map(c => c.html || '').join('<hr/>') + `</div>`;
        const plainTxt = cards.map(c => stripHtml(c.html || '')).join('\n\n');
        if (navigator.clipboard && window.ClipboardItem) {
          navigator.clipboard.write([
            new ClipboardItem({
              'text/html': new Blob([richHtml], { type: 'text/html' }),
              'text/plain': new Blob([plainTxt], { type: 'text/plain' })
            })
          ]).catch(() => {});
        }
      } catch (_) {}

      renderEditor();
      showLocalNotice(`📋 ${cards.length} kart orijinal yapısıyla kopyalandı! İstediğiniz nota gidip "📥 Kart Yapıştır" veya Ctrl+V yapabilirsiniz.`, { durationMs: 3200 });
    }

    function copySingleStudioCard(blockId) {
      copyStudioCardsByIds([blockId]);
    }

    function copySelectedStudioCards() {
      if (!selectedBlockIds.size) return;
      copyStudioCardsByIds([...selectedBlockIds]);
    }

    function instantiateClonedCards(cards) {
      return (cards || []).map((b, i) => ({
        ...cloneBlockFast(b),
        id: uid('blk') + '_' + i,
        premises: Array.isArray(b.premises) ? b.premises.map((p, pi) => ({ ...p, id: uid('pr') + '_' + pi })) : [],
        sideNotes: Array.isArray(b.sideNotes) ? b.sideNotes.map((s, si) => ({ ...s, id: uid('sn') + '_' + si })) : []
      }));
    }

    function pasteCopiedStudioCardsAt(afterIndex = -1) {
      const note = getActiveNote();
      const cards = getCopiedStudioCards();
      if (!note || !cards.length) return showLocalNotice('Panoda kopyalanmış kart bulunamadı.');
      pushUndo('active');
      const freshCards = instantiateClonedCards(cards);
      const insertPos = (typeof afterIndex === 'number' && afterIndex >= 0 && afterIndex < note.blocks.length)
        ? afterIndex + 1
        : note.blocks.length;
      note.blocks.splice(insertPos, 0, ...freshCards);
      note.updatedAt = Date.now();
      saveDatabase();
      renderEditor();
      showLocalNotice(`📥 ${freshCards.length} orijinal kart eklendi (↑/↓ ile yerini değiştirebilirsiniz).`);
      requestAnimationFrame(() => {
        document.getElementById('row_' + freshCards[0].id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }

    function openSendBlocksToNoteModal(blockIds) {
      const note = getActiveNote();
      if (!note || !Array.isArray(blockIds) || !blockIds.length) return;
      pendingSendBlockIds = [...blockIds];
      pendingSendMode = 'copy';
      pendingSendPosition = 'end';

      const body = document.getElementById('pickerModalBody');
      document.getElementById('pickerModalTitle').textContent = `📤 ${blockIds.length} Kartı Başka Nota Gönder`;
      body.innerHTML = `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <div style="display:flex;gap:4px;background:var(--bg-subtle);padding:3px;border-radius:9px;flex:1;min-width:190px;">
            <button type="button" id="sendModeCopyBtn" class="card-mini-btn" style="flex:1;background:var(--accent);color:#fff;font-weight:700;" onclick="setSendBlocksOption('mode','copy')">📑 Kopyasını Gönder</button>
            <button type="button" id="sendModeMoveBtn" class="card-mini-btn" style="flex:1;" onclick="setSendBlocksOption('mode','move')">✂️ Buradan Taşı</button>
          </div>
          <div style="display:flex;gap:4px;background:var(--bg-subtle);padding:3px;border-radius:9px;flex:1;min-width:170px;">
            <button type="button" id="sendPosEndBtn" class="card-mini-btn" style="flex:1;background:var(--accent);color:#fff;font-weight:700;" onclick="setSendBlocksOption('pos','end')">⬇ En Alta</button>
            <button type="button" id="sendPosStartBtn" class="card-mini-btn" style="flex:1;" onclick="setSendBlocksOption('pos','start')">⬆ En Üste</button>
          </div>
        </div>
        <input type="text" id="sendNoteFilterInput" class="code-box" style="font-family:inherit;height:36px;margin-bottom:8px;" placeholder="🔍 Hedef ders notu ara..." oninput="filterSendNotePickerList(this.value)" />
        <button type="button" class="picker-option-btn" style="border-color:var(--accent);background:var(--accent-soft);color:var(--accent);" onclick="executeSendBlocksToNewNote()">
          <span>➕ Yeni Not Oluştur ve Oraya Gönder</span>
          <span>→</span>
        </button>
        <div id="sendNoteTargetsContainer" style="max-height:46vh;overflow-y:auto;"></div>
      `;
      filterSendNotePickerList('');
      document.getElementById('pickerModal').classList.add('open');
      setTimeout(() => document.getElementById('sendNoteFilterInput')?.focus(), 40);
    }

    function setSendBlocksOption(kind, val) {
      if (kind === 'mode') {
        pendingSendMode = val;
        const cBtn = document.getElementById('sendModeCopyBtn');
        const mBtn = document.getElementById('sendModeMoveBtn');
        if (cBtn) { cBtn.style.background = val === 'copy' ? 'var(--accent)' : 'transparent'; cBtn.style.color = val === 'copy' ? '#fff' : 'var(--text-main)'; cBtn.style.fontWeight = val === 'copy' ? '700' : '500'; }
        if (mBtn) { mBtn.style.background = val === 'move' ? 'var(--accent)' : 'transparent'; mBtn.style.color = val === 'move' ? '#fff' : 'var(--text-main)'; mBtn.style.fontWeight = val === 'move' ? '700' : '500'; }
      } else {
        pendingSendPosition = val;
        const eBtn = document.getElementById('sendPosEndBtn');
        const sBtn = document.getElementById('sendPosStartBtn');
        if (eBtn) { eBtn.style.background = val === 'end' ? 'var(--accent)' : 'transparent'; eBtn.style.color = val === 'end' ? '#fff' : 'var(--text-main)'; eBtn.style.fontWeight = val === 'end' ? '700' : '500'; }
        if (sBtn) { sBtn.style.background = val === 'start' ? 'var(--accent)' : 'transparent'; sBtn.style.color = val === 'start' ? '#fff' : 'var(--text-main)'; sBtn.style.fontWeight = val === 'start' ? '700' : '500'; }
      }
    }

    function filterSendNotePickerList(query = '') {
      const box = document.getElementById('sendNoteTargetsContainer');
      if (!box) return;
      const curNote = getActiveNote();
      const q = (query || '').trim().toLowerCase();
      const candidates = db.notes.filter(n => n.id !== curNote?.id && (!q || (n.title || '').toLowerCase().includes(q) || getFolderBreadcrumb(n.folderId).toLowerCase().includes(q)));
      if (!candidates.length) {
        box.innerHTML = `<div style="padding:10px;color:var(--text-muted);font-size:12.5px;">Eşleşen başka not bulunamadı; yukarıdan yeni not oluşturabilirsiniz.</div>`;
        return;
      }
      box.innerHTML = candidates.map(n => `
        <button type="button" class="picker-option-btn" onclick="executeSendBlocksToNote('${n.id}')">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${n.isQuickPool ? '⚡ ' : '📄 '}${escapeHtml(n.title || 'Adsız Not')}</span>
          <small style="color:var(--text-muted);flex-shrink:0;">${escapeHtml(n.isQuickPool ? 'Hızlı Notlar' : getFolderBreadcrumb(n.folderId))}</small>
        </button>
      `).join('');
    }

    function executeSendBlocksToNewNote() {
      const srcNote = getActiveNote();
      if (!srcNote || !pendingSendBlockIds.length) return;
      const idSet = new Set(pendingSendBlockIds);
      const chosen = srcNote.blocks.filter(b => idSet.has(b.id));
      if (!chosen.length) return;
      pushUndo('all');
      const freshCards = instantiateClonedCards(chosen);
      if (pendingSendMode === 'move') {
        srcNote.blocks = srcNote.blocks.filter(b => !idSet.has(b.id));
        if (!srcNote.blocks.length) {
          srcNote.blocks.push({ id: uid('blk'), role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: '<p></p>', sideNotes: [] });
        }
        srcNote.updatedAt = Date.now();
      }
      selectedBlockIds.clear();
      closeModal('pickerModal');
      const newN = createNewNote(false, `${srcNote.title} · Seçili Kartlar`, freshCards, srcNote.folderId, { skipUndo: true });
      showLocalNotice(`📤 ${freshCards.length} kart yeni nota aktarıldı.`);
      return newN;
    }

    function executeSendBlocksToNote(targetNoteId) {
      const srcNote = getActiveNote();
      const targetNote = db.notes.find(n => n.id === targetNoteId);
      if (!srcNote || !targetNote || !pendingSendBlockIds.length) return;
      const idSet = new Set(pendingSendBlockIds);
      const chosen = srcNote.blocks.filter(b => idSet.has(b.id));
      if (!chosen.length) return;

      pushUndo('all');
      const freshCards = instantiateClonedCards(chosen);
      if (pendingSendPosition === 'start') {
        targetNote.blocks.unshift(...freshCards);
      } else {
        targetNote.blocks.push(...freshCards);
      }
      targetNote.updatedAt = Date.now();

      if (pendingSendMode === 'move') {
        srcNote.blocks = srcNote.blocks.filter(b => !idSet.has(b.id));
        if (!srcNote.blocks.length) {
          srcNote.blocks.push({ id: uid('blk'), role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: '<p></p>', sideNotes: [] });
        }
        srcNote.updatedAt = Date.now();
      }
      selectedBlockIds.clear();
      pendingSendBlockIds = [];
      closeModal('pickerModal');
      saveDatabase(true);
      renderSidebar();
      renderEditor();
      showStudioToast(
        `📤 ${freshCards.length} kart "${targetNote.title}" notuna ${pendingSendMode === 'move' ? 'taşındı' : 'gönderildi'}.`,
        'Nota Git →',
        () => {
          selectNote(targetNote.id);
          requestAnimationFrame(() => {
            document.getElementById('row_' + freshCards[0].id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        },
        6000
      );
    }

    /* Normal fareyle seçip Ctrl+C yapıldığında KaTeX ve kart biçimini bozulmadan temiz kopyala */
    document.addEventListener('copy', (e) => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      const ed = (range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest('#editorContainer');
      if (!ed || !e.clipboardData) return;
      const holder = document.createElement('div');
      holder.appendChild(range.cloneContents());
      if (!holder.querySelector('.katex, mark, .choice-line, .inline-photo-card, .inline-pin-callout, .inline-premise-callout, table')) return;
      const cleanHtml = extractCleanEditorHtml(holder);
      const plainTxt = stripHtml(cleanHtml);
      e.clipboardData.setData('text/html', `<div data-sohbet-fragment="1">${cleanHtml}</div>`);
      e.clipboardData.setData('text/plain', plainTxt);
      e.preventDefault();
    });

    function sanitizeImportedHtml(rawHtml) {
      const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
      doc.querySelectorAll(
        'script, style, iframe, object, embed, applet, form, input, textarea, select, button, meta, link, base, mat-icon, svg, nav, header, footer, ' +
        '.toolbar, .card-top, .no-print, .copy-btn, .copy-button, .sr-only, .message-actions, .response-footer, .feedback-buttons, ' +
        '.citation-marker, .citations-container, sup.citation, mat-chip, ' +
        '[data-testid*="copy"], [data-testid*="citation"], [data-testid="webpage-citation-pill"], ' +
        '[data-testid*="turn-action"], [data-testid*="action-button"], [data-testid*="footnote"], ' +
        '[data-testid*="reasoning"], [data-testid*="thought"], ' +
        'img[alt="User"], img[alt="ChatGPT"], img[data-testid*="avatar"], img[src*="gravatar.com"]'
      ).forEach(el => el.remove());
      // Display formülleri ($$...$$) önce dönüştür ki satır içi .katex ile bölünmesin
      doc.querySelectorAll('.katex-display').forEach(kd => {
        const tex = kd.querySelector('annotation[encoding="application/x-tex"]');
        if (!tex) return;
        const div = doc.createElement('div');
        div.textContent = '$$' + tex.textContent.replace(/\r\n/g, '\n').trim() + '$$';
        kd.replaceWith(div);
      });
      doc.querySelectorAll('.katex').forEach(k => {
        const tex = k.querySelector('annotation[encoding="application/x-tex"]');
        if (!tex) return;
        const span = doc.createElement('span');
        span.textContent = '$' + tex.textContent.replace(/\s+/g, ' ').trim() + '$';
        k.replaceWith(span);
      });
      doc.querySelectorAll('math').forEach(m => {
        const tex = m.querySelector('annotation[encoding="application/x-tex"]');
        if (!tex) return;
        const isBlock = (m.getAttribute('display') || '').toLowerCase() === 'block';
        const node = doc.createElement(isBlock ? 'div' : 'span');
        node.textContent = isBlock
          ? '$$' + tex.textContent.replace(/\r\n/g, '\n').trim() + '$$'
          : '$' + tex.textContent.replace(/\s+/g, ' ').trim() + '$';
        m.replaceWith(node);
      });
      // ChatGPT / Claude / Gemini kod bloklarındaki üst dil başlığı çubuğunu ayıkla
      doc.querySelectorAll('pre').forEach(pre => {
        const code = pre.querySelector('code');
        if (code && pre.firstElementChild !== code) {
          const freshCode = code.cloneNode(true);
          pre.innerHTML = '';
          pre.appendChild(freshCode);
        }
      });
      // OpenAI PUA gizli atıf belirteçlerini temizle
      const tw = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      let tn;
      while ((tn = tw.nextNode())) {
        if (tn.nodeValue && /[\uE200-\uE20F]|【[^】]+】/.test(tn.nodeValue)) {
          tn.nodeValue = tn.nodeValue
            .replace(/\uE200[\s\S]*?\uE201/g, '')
            .replace(/[\uE200-\uE20F]/g, '')
            .replace(/【[^】]+】/g, '');
        }
      }
      doc.querySelectorAll('*').forEach(el => {
        const cls = (el.className || '').toString();
        const keepClasses = [];
        if (/hl-yellow/.test(cls)) keepClasses.push('hl-yellow');
        if (/hl-green/.test(cls)) keepClasses.push('hl-green');
        if (/hl-pink/.test(cls)) keepClasses.push('hl-pink');
        if (/choice-line/.test(cls)) keepClasses.push('choice-line');
        if (/math-focus/.test(cls)) keepClasses.push('math-focus');
        if (/so-progress-marker/.test(cls)) keepClasses.push('so-progress-marker');
        if (/so-pm-flag/.test(cls)) keepClasses.push('so-pm-flag');
        if (/so-pm-clear/.test(cls)) keepClasses.push('so-pm-clear');
        if (/inline-photo-card/.test(cls)) keepClasses.push('inline-photo-card');
        if (/inline-photo-bar/.test(cls)) keepClasses.push('inline-photo-bar');
        if (/inline-pin-callout/.test(cls)) keepClasses.push('inline-pin-callout');
        if (/\bpin-(red|yellow|purple)\b/.test(cls)) keepClasses.push(cls.match(/\bpin-(red|yellow|purple)\b/)[0]);
        if (/inline-pin-head/.test(cls)) keepClasses.push('inline-pin-head');
        if (/inline-pin-body/.test(cls)) keepClasses.push('inline-pin-body');
        if (/inline-pin-remove/.test(cls)) keepClasses.push('inline-pin-remove');
        if (/inline-premise-callout/.test(cls)) keepClasses.push('inline-premise-callout');
        if (/inline-premise-head/.test(cls)) keepClasses.push('inline-premise-head');
        if (/inline-premise-body/.test(cls)) keepClasses.push('inline-premise-body');
        if (el.tagName === 'TABLE') {
          cls.split(/\s+/).filter(c => /^so-tbl-[a-z-]+$/.test(c)).forEach(c => keepClasses.push(c));
        }
        const safeColWidth = /^(?:COL|TH|TD)$/.test(el.tagName)
          ? (el.getAttribute('style') || '').match(/width\s*:\s*(\d+(?:\.\d+)?%)/i)
          : null;
        const safeInlinePin = el.getAttribute('data-inline-pin');
        const safeId = /^(ipin_|iprem_|img_)[a-zA-Z0-9_]+$/.test(el.getAttribute('id') || '') ? el.getAttribute('id') : null;
        [...el.attributes].forEach(attr => {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          if (name.startsWith('on') || !['href', 'src', 'alt', 'colspan', 'rowspan'].includes(name)) {
            el.removeAttribute(attr.name);
          } else if ((name === 'href' || name === 'src') && /^(javascript|vbscript|data:text\/html)/i.test(val.replace(/\s+/g, ''))) {
            el.removeAttribute(attr.name);
          }
        });
        if (safeColWidth) el.setAttribute('style', `width:${safeColWidth[1]}`);
        if (safeInlinePin && ['red', 'yellow', 'purple'].includes(safeInlinePin)) el.setAttribute('data-inline-pin', safeInlinePin);
        if (safeId) el.setAttribute('id', safeId);
        if (keepClasses.length) el.className = [...new Set(keepClasses)].join(' ');
        if (el.tagName === 'A' && el.getAttribute('href')) {
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        }
        if ((el.tagName === 'P' || el.tagName === 'DIV') && !el.querySelector('p, div, table, ul, ol')) {
          const t = (el.textContent || '').trim();
          if (/^[A-E][\)\.]\s+/.test(t)) el.classList.add('choice-line');
        }
      });

      // Temizlenen iç Sohbet Okulu bileşenlerinin (satır içi pin, öncül ve fotoğraf kartı) güvenli kontrol düğmelerini geri kur
      const pinLabels = { red: '🔴 Anlamadım', yellow: '🟡 Tekrar Bak', purple: '🟣 Önemli Nokta' };
      doc.querySelectorAll('.inline-pin-callout').forEach(call => {
        const col = ['red', 'yellow', 'purple'].includes(call.getAttribute('data-inline-pin')) ? call.getAttribute('data-inline-pin') : 'yellow';
        call.setAttribute('data-inline-pin', col);
        call.className = `inline-pin-callout pin-${col}`;
        if (!call.id) call.id = uid('ipin');
        let head = call.querySelector(':scope > .inline-pin-head');
        if (!head) {
          head = doc.createElement('div');
          head.className = 'inline-pin-head';
          call.prepend(head);
        }
        head.setAttribute('contenteditable', 'false');
        head.innerHTML = `<span>${pinLabels[col]}</span><button type="button" class="inline-pin-remove" onclick="removeInlinePinCallout(this)">✕ Kaldır</button>`;
      });
      doc.querySelectorAll('.inline-premise-callout').forEach(box => {
        if (!box.id) box.id = uid('iprem');
        let head = box.querySelector(':scope > .inline-premise-head');
        if (!head) {
          head = doc.createElement('div');
          head.className = 'inline-premise-head';
          box.prepend(head);
        }
        head.setAttribute('contenteditable', 'false');
        head.innerHTML = `<span>📌 Öncül / Ara Not Kutusu</span><button type="button" class="inline-pin-remove" onclick="removeInlineBoxElement(this)">✕ Sil</button>`;
      });
      doc.querySelectorAll('.inline-photo-card').forEach(card => {
        const img = card.querySelector('img');
        if (!img) return;
        const pid = card.id || uid('img');
        card.id = pid;
        card.setAttribute('contenteditable', 'false');
        let bar = card.querySelector(':scope > .inline-photo-bar');
        if (!bar) {
          bar = doc.createElement('div');
          bar.className = 'inline-photo-bar';
          card.prepend(bar);
        }
        bar.innerHTML = `<button class="card-mini-btn" onclick="rotateInlineImage('${pid}')">↻</button><button class="card-mini-btn" onclick="openCropModalForInline('${pid}')">✂️</button><button class="card-mini-btn" onclick="removeInlineImage('${pid}')">✕</button>`;
        img.setAttribute('style', 'cursor:zoom-in;');
        img.setAttribute('onclick', 'openPhotoLightbox(this.src)');
      });

      return doc.body.innerHTML;
    }

    function openPhotoLightbox(src) {
      if (!src) return;
      document.getElementById('photoLightboxImg').src = src;
      document.getElementById('photoLightboxModal').classList.add('open');
    }

    function parseImportedHtmlToBlocks(rawHtml) {
      const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
      doc.querySelectorAll('script, style').forEach(el => el.remove());
      const turnSelector = '.card, .study-card, .study-block, article, user-query, model-response, [data-message-author-role], .from-user-message-card-content, .to-user-message-card-content';
      const rawEls = [...doc.querySelectorAll(turnSelector)];
      const cardEls = rawEls.filter(el => {
        const hasAncestor = el.parentElement && el.parentElement.closest(turnSelector);
        if (hasAncestor) return false;
        const roleAttr = (el.getAttribute('data-message-author-role') || '').toLowerCase();
        if (roleAttr === 'system' || roleAttr === 'tool') return false;
        if (
          !roleAttr &&
          el.querySelector('[data-message-author-role="tool"], [data-message-author-role="system"]') &&
          !el.querySelector('[data-message-author-role="user"], [data-message-author-role="assistant"]')
        ) {
          return false;
        }
        return (el.textContent || '').trim().length > 0 || el.querySelector('img, table, .katex, math');
      });
      if (cardEls.length >= 1) {
        return cardEls.map((el, i) => {
          const ownRole = (el.getAttribute('data-message-author-role') || el.getAttribute('data-turn') || '').toLowerCase();
          const nestedRole = !ownRole ? (el.querySelector('[data-message-author-role]')?.getAttribute('data-message-author-role') || '').toLowerCase() : '';
          const authorAttr = ownRole || nestedRole;
          const sig = (el.tagName + ' ' + (el.className || '') + ' ' + authorAttr).toLowerCase();
          const isUser = authorAttr === 'user' || (!authorAttr && /\buser\b|user-query|role-user|from-user/.test(sig));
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
      }
      const clean = sanitizeImportedHtml(rawHtml);
      return [{
        id: uid('blk'), role: '', pin: '', pageBreak: false,
        premisesHidden: false, sideNotesHidden: false, premises: [], html: clean, sideNotes: []
      }];
    }

    function handleSmartPaste(e, blockId) {
      const imgFile = getClipboardImageFile(e.clipboardData);
      const htmlData = e.clipboardData?.getData('text/html');
      const plainData = e.clipboardData?.getData('text/plain');

      // "📋 Kartı Kopyala" ile kopyalanmış tam kart verisi varsa doğrudan bağımsız orijinal kart olarak ekle
      if (htmlData && htmlData.includes('data-sohbet-cards-payload=')) {
        const m = htmlData.match(/data-sohbet-cards-payload=["']([^"']+)["']/);
        if (m && m[1]) {
          try {
            const decodedCards = JSON.parse(decodeURIComponent(m[1]));
            if (Array.isArray(decodedCards) && decodedCards.length) {
              e.preventDefault();
              setCopiedStudioCards(decodedCards);
              const note = getActiveNote();
              const curIdx = note ? note.blocks.findIndex(b => b.id === blockId) : -1;
              pasteCopiedStudioCardsAt(curIdx);
              return;
            }
          } catch (_) {}
        }
      }
      if (imgFile && (!htmlData || !/<(table|h[1-6]|ul|ol|p|div|strong|blockquote|pre)\b/i.test(htmlData))) {
        e.preventDefault();
        pasteCompressedImageIntoEditable(e.currentTarget, imgFile);
        return;
      }
      if (!htmlData && !plainData) return;
      e.preventDefault();
      let cleanHtml = '';
      if (htmlData && /<(table|h[1-6]|ul|ol|blockquote|pre|strong|em|mark|img)\b/i.test(htmlData)) {
        cleanHtml = sanitizeImportedHtml(htmlData);
      } else if (plainData && looksLikeMarkdown(plainData)) {
        cleanHtml = markdownToStudyHtml(plainData);
      } else if (htmlData) {
        cleanHtml = sanitizeImportedHtml(htmlData);
      } else {
        cleanHtml = plainData.split(/\r?\n/).map(line => {
          const t = line.trim();
          return /^[A-E][\)\.]\s+/.test(t) ? `<p class="choice-line">${escapeHtml(t)}</p>` : (t ? `<p>${escapeHtml(t)}</p>` : '');
        }).join('');
      }
      document.execCommand('insertHTML', false, cleanHtml);
      const targetEl = e.currentTarget;
      setTimeout(async () => {
        if (!targetEl) return;
        const compressedCount = await compressEmbeddedImagesInContainer(targetEl, 55, { wrapBareImages: true });
        saveBlockHtml(blockId, extractCleanEditorHtml(targetEl));
        const row = document.getElementById('row_' + blockId);
        if (row) {
          renderMathInContainer(row);
          autoFitWideBlocksInContainer(row);
        }
        if (compressedCount > 0) {
          showStudioToast(`🗜️ Yapıştırılan ${compressedCount} görsel sıkıştırılarak nota eklendi.`, null, null, 2800);
        }
      }, 0);
    }

