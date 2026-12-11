    /* ==========================================================================
       FOTOĞRAF EKLEME / KIRPMA
       ========================================================================== */
    function compressImageToTarget(imgOrCanvas, targetKb = 55) {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const rawW = imgOrCanvas.naturalWidth || imgOrCanvas.width || 800;
      const rawH = imgOrCanvas.naturalHeight || imgOrCanvas.height || 600;
      const maxChars = Math.max(12000, Math.round(targetKb * 1420));

      const renderAtScale = (maxDim, qStart, qMin) => {
        let w = rawW, h = rawH;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        canvas.width = w;
        canvas.height = h;
        // Şeffaf PNG ekran görüntülerinde JPEG dönüşümünün siyah arka plan üretmesini önle
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(imgOrCanvas, 0, 0, w, h);
        let quality = qStart;
        let out = canvas.toDataURL('image/jpeg', quality);
        while (out.length > maxChars && quality > qMin) {
          quality = Math.max(qMin, +(quality - 0.1).toFixed(2));
          out = canvas.toDataURL('image/jpeg', quality);
        }
        return out;
      };

      let dataUrl = renderAtScale(1100, 0.80, 0.30);
      if (dataUrl.length > maxChars * 1.15) {
        dataUrl = renderAtScale(860, 0.68, 0.28);
      }
      if (dataUrl.length > maxChars * 1.2) {
        dataUrl = renderAtScale(640, 0.58, 0.24);
      }
      return dataUrl;
    }

    function getClipboardImageFile(clipboardData) {
      if (!clipboardData) return null;
      const items = [...(clipboardData.items || [])];
      for (const item of items) {
        if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) return f;
        }
      }
      const files = [...(clipboardData.files || [])];
      return files.find(f => f && f.type && f.type.startsWith('image/')) || null;
    }

    function buildInlinePhotoCardElement(src, assetHash = '') {
      const photoId = uid('img');
      const wrap = document.createElement('div');
      wrap.className = 'inline-photo-card';
      wrap.id = photoId;
      wrap.setAttribute('contenteditable', 'false');
      const assetAttr = assetHash ? ` data-asset="${assetHash}"` : '';
      const srcAttr = src ? ` src="${src}"` : '';
      wrap.innerHTML = `
        <div class="inline-photo-bar">
          <button class="card-mini-btn photo-ink-btn" onclick="openInkOnPhoto('${photoId}')" title="Görsel üzerine kalemle çiz / işaretle">🖊️ Üzerine Çiz</button>
          <button class="card-mini-btn" onclick="rotateInlineImage('${photoId}')">↻</button>
          <button class="card-mini-btn" onclick="openCropModalForInline('${photoId}')">✂️</button>
          <button class="card-mini-btn" onclick="removeInlineImage('${photoId}')">✕</button>
        </div>
        <div class="inline-photo-stage">
          <img${assetAttr}${srcAttr} data-rot="0" alt="Ders görseli" style="cursor:zoom-in;" onclick="openPhotoLightbox(this.src)" title="Tam ekran büyütmek için dokun" />
        </div>
      `;
      return wrap;
    }

    async function storeCompressedImageAsAsset(dataUrl) {
      if (!dataUrl || typeof window.soAssets?.storeAssetDataUrl !== 'function') {
        return { hash: '', src: dataUrl };
      }
      try {
        const hash = await window.soAssets.storeAssetDataUrl(dataUrl);
        if (!hash) return { hash: '', src: dataUrl };
        const objUrl = await window.soAssets.getAssetObjectUrl(hash, { fetchCloud: false });
        return { hash, src: objUrl || dataUrl };
      } catch (_) {
        return { hash: '', src: dataUrl };
      }
    }

    function compressImageSourceToTarget(srcOrBlob, targetKb = 55) {
      return new Promise((resolve) => {
        const finishFromUrl = (url) => {
          if (!url || /^data:image\/svg\+xml/i.test(url)) return resolve(typeof srcOrBlob === 'string' ? srcOrBlob : null);
          const img = new Image();
          img.onload = () => {
            try {
              const out = compressImageToTarget(img, targetKb);
              if (typeof srcOrBlob === 'string' && out.length >= srcOrBlob.length) resolve(srcOrBlob);
              else resolve(out);
            } catch (_) {
              resolve(typeof srcOrBlob === 'string' ? srcOrBlob : url);
            }
          };
          img.onerror = () => resolve(typeof srcOrBlob === 'string' ? srcOrBlob : null);
          img.src = url;
        };
        if (typeof srcOrBlob === 'string') {
          finishFromUrl(srcOrBlob);
        } else if (srcOrBlob instanceof Blob) {
          const reader = new FileReader();
          reader.onload = (ev) => finishFromUrl(ev.target?.result || null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(srcOrBlob);
        } else {
          resolve(null);
        }
      });
    }

    async function compressEmbeddedImagesInContainer(rootEl, targetKb = 55, { wrapBareImages = false, forceAllNonJpeg = false, offloadToAssets = null } = {}) {
      if (!rootEl) return 0;
      const shouldOffload = offloadToAssets === null
        ? Boolean(window.soAssets && !rootEl.matches('#smartPasteRichZone'))
        : Boolean(offloadToAssets && window.soAssets);
      const imgs = [...rootEl.querySelectorAll('img[src^="data:image/"]')];
      let changedCount = 0;
      const sizeLimitChars = Math.round(targetKb * 1550);
      for (const img of imgs) {
        const src = img.getAttribute('src') || '';
        if (!src || /^data:image\/svg\+xml/i.test(src)) continue;
        const needsCompress = src.length > sizeLimitChars || (forceAllNonJpeg && !/^data:image\/jpeg/i.test(src)) || /^data:image\/(png|bmp|tiff|webp)/i.test(src) && src.length > 70000;
        let finalSrc = src;
        if (needsCompress) {
          const compressed = await compressImageSourceToTarget(src, targetKb);
          if (compressed && compressed.length < src.length) {
            finalSrc = compressed;
            img.setAttribute('src', compressed);
            changedCount++;
          }
        }
        let assetHash = '';
        if (shouldOffload) {
          const stored = await storeCompressedImageAsAsset(finalSrc);
          if (stored.hash) {
            assetHash = stored.hash;
            img.setAttribute('data-asset', assetHash);
            img.setAttribute('src', stored.src);
            changedCount++;
          }
        }
        if (wrapBareImages && !img.closest('.inline-photo-card') && !rootEl.matches('#smartPasteRichZone')) {
          const displaySrc = img.getAttribute('src') || finalSrc;
          const cardEl = buildInlinePhotoCardElement(displaySrc, assetHash);
          img.replaceWith(cardEl);
        }
      }
      return changedCount;
    }

    async function pasteCompressedImageIntoEditable(editableEl, imgFile) {
      if (!editableEl || !imgFile) return;
      let savedRange = null;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        if (editableEl.contains(r.commonAncestorContainer)) savedRange = r.cloneRange();
      }
      const compressed = await compressImageSourceToTarget(imgFile, 55);
      if (!compressed) return;
      pushUndo();
      if (editableEl.id === 'smartPasteRichZone') {
        const img = document.createElement('img');
        img.src = compressed;
        img.alt = 'Yapıştırılan görsel';
        img.style.maxWidth = '100%';
        if (savedRange) {
          savedRange.deleteContents();
          savedRange.insertNode(img);
        } else {
          editableEl.appendChild(img);
        }
        showStudioToast(`🗜️ Görsel sıkıştırıldı (${Math.max(1, Math.round(compressed.length * 0.75 / 1024))} KB).`, null, null, 2400);
        return;
      }
      const stored = await storeCompressedImageAsAsset(compressed);
      const cardEl = buildInlinePhotoCardElement(stored.src, stored.hash);
      if (savedRange) {
        savedRange.deleteContents();
        savedRange.insertNode(cardEl);
        savedRange.setStartAfter(cardEl);
        savedRange.collapse(true);
        const curSel = window.getSelection();
        if (curSel) { curSel.removeAllRanges(); curSel.addRange(savedRange); }
      } else {
        editableEl.appendChild(cardEl);
      }
      syncEditableContainer(editableEl);
      showStudioToast(`🗜️ Ekran görüntüsü sıkıştırıldı (${Math.max(1, Math.round(compressed.length * 0.75 / 1024))} KB).`, null, null, 2600);
    }

    document.addEventListener('paste', (e) => {
      const targetEl = (e.target?.nodeType === 1 ? e.target : e.target?.parentElement)?.closest('.premise-text-area, .side-note-body, #smartPasteRichZone');
      if (!targetEl) return;
      const imgFile = getClipboardImageFile(e.clipboardData);
      const htmlData = e.clipboardData?.getData('text/html');
      if (imgFile && (!htmlData || !/<(table|h[1-6]|ul|ol|p|div|strong|blockquote|pre)\b/i.test(htmlData))) {
        e.preventDefault();
        pasteCompressedImageIntoEditable(targetEl, imgFile);
        return;
      }
      if (htmlData && /data:image\//i.test(htmlData)) {
        setTimeout(async () => {
          const count = await compressEmbeddedImagesInContainer(targetEl, 55, { wrapBareImages: targetEl.id !== 'smartPasteRichZone' });
          if (count > 0 && targetEl.id !== 'smartPasteRichZone') {
            syncEditableContainer(targetEl);
            showStudioToast(`🗜️ Yapıştırılan ${count} görsel sıkıştırıldı.`, null, null, 2600);
          }
        }, 40);
      }
    });

    let isCompressingBloatedNotes = false;
    async function compressBloatedNotesAndSync({ force = false, silent = false } = {}) {
      if (isCompressingBloatedNotes || !Array.isArray(db?.notes)) return { notes: 0, images: 0, savedBytes: 0 };
      isCompressingBloatedNotes = true;
      let compressedNotes = 0;
      let compressedImages = 0;
      let totalSavedBytes = 0;
      const activeId = db.activeNoteId;
      let activeNoteTouched = false;

      try {
        for (const note of db.notes) {
          if (!note || !Array.isArray(note.blocks)) continue;
          const beforeStr = JSON.stringify(note);
          const beforeLen = beforeStr.length;
          const rawImgMatches = beforeStr.match(/data:image\/[^"'\s>]+/gi) || [];
          if (!rawImgMatches.length) continue;

          const shouldOffloadNote = beforeLen >= 850000 || force;
          const hasOversizedImg = rawImgMatches.some(u => !/^data:image\/svg\+xml/i.test(u) && (u.length > 95000 || (/^data:image\/png/i.test(u) && u.length > 55000)));
          if (!force && beforeLen < 720000 && !hasOversizedImg) continue;
          if (force && beforeLen < 350000 && !hasOversizedImg && !rawImgMatches.length) continue;

          const sumImgChars = rawImgMatches.reduce((acc, u) => acc + u.length, 0);
          const nonImgChars = Math.max(0, beforeLen - sumImgChars);
          const largeImgCount = rawImgMatches.filter(u => !/^data:image\/svg\+xml/i.test(u) && u.length > 45000).length || rawImgMatches.length;
          const availableChars = Math.max(95000, 780000 - nonImgChars);
          const minKb = largeImgCount > 25 ? 8 : 16;
          const targetKb = shouldOffloadNote
            ? 55
            : Math.max(minKb, Math.min(58, Math.floor((availableChars / Math.max(1, largeImgCount)) / 1420)));

          let noteImgChanged = 0;
          const processHtmlField = async (html) => {
            if (!html || typeof html !== 'string' || html.indexOf('data:image/') === -1) return html;
            const holder = document.createElement('div');
            holder.innerHTML = html;
            const c = await compressEmbeddedImagesInContainer(holder, targetKb, {
              wrapBareImages: false,
              forceAllNonJpeg: beforeLen > 700000,
              offloadToAssets: shouldOffloadNote
            });
            noteImgChanged += c;
            if (c <= 0) return html;
            return shouldOffloadNote && typeof window.dehydrateAssetsInHtml === 'function'
              ? window.dehydrateAssetsInHtml(holder.innerHTML)
              : holder.innerHTML;
          };

          for (const blk of note.blocks) {
            if (!blk) continue;
            blk.html = await processHtmlField(blk.html);
            if (Array.isArray(blk.premises)) {
              for (const pr of blk.premises) {
                if (!pr) continue;
                pr.html = await processHtmlField(pr.html);
                pr.mediaHtml = await processHtmlField(pr.mediaHtml);
              }
            }
            if (Array.isArray(blk.sideNotes)) {
              for (const sn of blk.sideNotes) {
                if (!sn) continue;
                sn.html = await processHtmlField(sn.html);
              }
            }
          }

          if (noteImgChanged > 0) {
            const afterLen = JSON.stringify(note).length;
            if (afterLen < beforeLen) {
              note.updatedAt = Date.now();
              compressedNotes++;
              compressedImages += noteImgChanged;
              totalSavedBytes += Math.max(0, Math.round((beforeLen - afterLen) * 0.85));
              if (note.id === activeId) activeNoteTouched = true;
            }
          }
        }

        if (compressedNotes > 0) {
          saveDatabase(true, true);
          if (activeNoteTouched) renderEditor();
          else updateGlobalBatteryGauge();
          window.syncToCloud?.(db, { immediate: true });
          showStudioToast(`🗜️ ${compressedNotes} nottaki ${compressedImages} görsel sıkıştırıldı (${formatBytesHuman(totalSavedBytes)} tasarruf) ve buluta eşitlendi.`, null, null, 6000);
        } else if (!silent) {
          showStudioToast('✅ Sıkıştırılacak aşırı büyük görsel bulunamadı; notlarınız bulut sınırına uygun.', null, null, 3500);
        }
      } finally {
        isCompressingBloatedNotes = false;
      }
      return { notes: compressedNotes, images: compressedImages, savedBytes: totalSavedBytes };
    }

    let lastSavedCardCaret = null; // { blockId, range }

    function rememberCardCaretIfAny() {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      const node = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
      const cardContent = node?.closest?.('.card-content');
      const row = cardContent?.closest?.('.block-row');
      if (cardContent && row) {
        lastSavedCardCaret = {
          blockId: row.id.replace('row_', ''),
          range: r.cloneRange()
        };
      }
    }

    function attachImageToTarget(e, targetType, blockId, sideNoteId = null, premiseBoxId = null) {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = '';
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = async () => {
          const compressed = compressImageToTarget(img, 55);
          const stored = await storeCompressedImageAsAsset(compressed);
          const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
          if (!blk) return;
          pushUndo('active');
          const storedPhotoHtml = (el) => (stored.hash && typeof window.dehydrateAssetsInHtml === 'function')
            ? window.dehydrateAssetsInHtml(el.outerHTML)
            : el.outerHTML;
          if (targetType === 'side' && sideNoteId) {
            const photoEl = buildInlinePhotoCardElement(stored.src, stored.hash);
            const sn = blk.sideNotes?.find(s => s.id === sideNoteId);
            if (sn) sn.html = (sn.html ?? escapeHtml(sn.text || '')) + storedPhotoHtml(photoEl);
          } else if (targetType === 'premise' && premiseBoxId) {
            const photoEl = buildInlinePhotoCardElement(stored.src, stored.hash);
            const pr = blk.premises?.find(p => p.id === premiseBoxId);
            if (pr) pr.mediaHtml = (pr.mediaHtml || '') + storedPhotoHtml(photoEl);
          } else {
            const cardContent = document.querySelector(`#row_${blockId} .card-content`);
            const photoEl = buildInlinePhotoCardElement(stored.src, stored.hash);
            if (cardContent && lastSavedCardCaret && lastSavedCardCaret.blockId === blockId && cardContent.contains(lastSavedCardCaret.range.commonAncestorContainer)) {
              const r = lastSavedCardCaret.range;
              r.collapse(false);
              r.insertNode(photoEl);
              blk.html = extractCleanEditorHtml(cardContent);
            } else {
              blk.html = (blk.html || '') + storedPhotoHtml(photoEl);
            }
          }
          const activeNote = getActiveNote();
          if (activeNote) activeNote.updatedAt = Date.now();
          saveDatabase();
          renderEditor();
          showLocalNotice('📷 Görsel sıkıştırılarak eklendi.');
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    }

    function syncCardDomAfterImageEdit(photoEl) {
      const row = photoEl.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
      if (!blk) return;
      const sideBox = photoEl.closest('.side-note-box');
      const premBox = photoEl.closest('.independent-premise-box');
      if (sideBox) {
        const idx = [...row.querySelectorAll('.side-note-box')].indexOf(sideBox);
        if (blk.sideNotes[idx]) blk.sideNotes[idx].html = extractCleanEditorHtml(sideBox.querySelector('.side-note-body'));
      } else if (premBox && blk.premises) {
        const idx = [...row.querySelectorAll('.independent-premise-box')].indexOf(premBox);
        const mediaEl = premBox.querySelector('.premise-media-area');
        const rawMedia = mediaEl ? mediaEl.innerHTML : '';
        if (blk.premises[idx]) blk.premises[idx].mediaHtml = typeof window.dehydrateAssetsInHtml === 'function' ? window.dehydrateAssetsInHtml(rawMedia) : rawMedia;
      } else {
        blk.html = extractCleanEditorHtml(row.querySelector('.card-content'));
      }
      const activeNote = getActiveNote();
      if (activeNote) activeNote.updatedAt = Date.now();
      saveDatabase();
    }

    function _runRotateInlineImage(photoId) {
      const box = document.getElementById(photoId);
      const img = box?.querySelector('img');
      if (!img) return;
      const ov = box.querySelector('.so-ink-overlay');
      if (ov) ov.remove();
      box.classList.remove('ink-annotating');
      const temp = new Image();
      temp.onload = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = temp.height;
        canvas.height = temp.width;
        const ctx = canvas.getContext('2d');
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(temp, -temp.width / 2, -temp.height / 2);
        const rotatedDataUrl = compressImageToTarget(canvas, 50);
        const stored = await storeCompressedImageAsAsset(rotatedDataUrl);
        if (stored.hash) img.setAttribute('data-asset', stored.hash);
        else img.removeAttribute('data-asset');
        img.src = stored.src;
        img.style.transform = '';
        syncCardDomAfterImageEdit(box);
      };
      temp.src = img.src;
    }

    function rotateInlineImage(photoId) {
      const box = document.getElementById(photoId);
      if (!box) return;
      const ov = box.querySelector('.so-ink-overlay[data-asset]');
      if (ov && typeof openContextualConfirm === 'function') {
        openContextualConfirm({
          title: 'Görsel Döndürülsün mü?',
          message: 'Bu görselde kalem işaretlemeleri var; döndürme işlemi işaretlemeleri temizleyecek. Devam edilsin mi?',
          confirmLabel: '↻ Döndür',
          danger: true,
          anchorEl: box.querySelector('.inline-photo-bar') || box,
          onConfirm: () => _runRotateInlineImage(photoId)
        });
        return;
      }
      _runRotateInlineImage(photoId);
    }

    function removeInlineImage(photoId) {
      const box = document.getElementById(photoId);
      if (!box) return;
      const row = box.closest('.block-row');
      box.remove();
      if (row) {
        const blk = getActiveNote()?.blocks.find(b => b.id === row.id.replace('row_', ''));
        if (blk) {
          blk.html = extractCleanEditorHtml(row.querySelector('.card-content'));
          row.querySelectorAll('.independent-premise-box').forEach((pb, idx) => {
            const rawM = pb.querySelector('.premise-media-area')?.innerHTML || '';
            if (blk.premises[idx]) blk.premises[idx].mediaHtml = typeof window.dehydrateAssetsInHtml === 'function' ? window.dehydrateAssetsInHtml(rawM) : rawM;
          });
          row.querySelectorAll('.side-note-box').forEach((sb, idx) => {
            if (blk.sideNotes[idx]) blk.sideNotes[idx].html = extractCleanEditorHtml(sb.querySelector('.side-note-body'));
          });
          const activeNote = getActiveNote();
          if (activeNote) activeNote.updatedAt = Date.now();
          saveDatabase(); renderEditor();
        }
      }
    }

    let cropPhotoId = null, cropRect = null, cropImgObj = null, isDraggingCrop = false;
    function _launchCropModalForInline(photoId) {
      const box = document.getElementById(photoId);
      const img = box?.querySelector('img');
      if (!img) return;
      cropPhotoId = photoId;
      const canvas = document.getElementById('cropCanvas');
      const ctx = canvas.getContext('2d');
      cropImgObj = new Image();
      cropImgObj.onload = async () => {
        canvas.width = cropImgObj.width; canvas.height = cropImgObj.height;
        ctx.drawImage(cropImgObj, 0, 0);
        cropRect = { x: 0, y: 0, w: canvas.width, h: canvas.height };
        let sizeKb = Math.round((img.src || '').length / 1024);
        const assetHash = img.getAttribute('data-asset');
        if (assetHash && typeof window.soAssets?.getAssetRecord === 'function') {
          const rec = await window.soAssets.getAssetRecord(assetHash).catch(() => null);
          if (rec?.bytes) sizeKb = Math.max(1, Math.round(rec.bytes / 1024));
        }
        document.getElementById('cropSizeInfo').textContent = `Mevcut: ${sizeKb} KB`;
        document.getElementById('cropModal').classList.add('open');
      };
      cropImgObj.src = img.src;
      canvas.onpointerdown = (ev) => {
        const r = canvas.getBoundingClientRect();
        isDraggingCrop = true;
        cropRect = { x: (ev.clientX - r.left) * (canvas.width / r.width), y: (ev.clientY - r.top) * (canvas.height / r.height), w: 0, h: 0 };
      };
      canvas.onpointermove = (ev) => {
        if (!isDraggingCrop) return;
        const r = canvas.getBoundingClientRect();
        cropRect.w = (ev.clientX - r.left) * (canvas.width / r.width) - cropRect.x;
        cropRect.h = (ev.clientY - r.top) * (canvas.height / r.height) - cropRect.y;
        ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(cropImgObj, 0, 0);
        ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3; ctx.strokeRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
      };
      canvas.onpointerup = () => { isDraggingCrop = false; };
    }

    function openCropModalForInline(photoId) {
      const box = document.getElementById(photoId);
      if (!box) return;
      const ov = box.querySelector('.so-ink-overlay[data-asset]');
      if (ov && typeof openContextualConfirm === 'function') {
        openContextualConfirm({
          title: 'Görsel Kırpılsın mı?',
          message: 'Bu görselde kalem işaretlemeleri var; kırpma işlemi işaretlemeleri temizleyecek. Devam edilsin mi?',
          confirmLabel: '✂️ Kırp',
          danger: true,
          anchorEl: box.querySelector('.inline-photo-bar') || box,
          onConfirm: () => _launchCropModalForInline(photoId)
        });
        return;
      }
      _launchCropModalForInline(photoId);
    }

    async function applyCanvasCrop() {
      if (!cropPhotoId || !cropImgObj || !cropRect) return;
      const sx = Math.min(cropRect.x, cropRect.x + cropRect.w), sy = Math.min(cropRect.y, cropRect.y + cropRect.h);
      const sw = Math.abs(cropRect.w), sh = Math.abs(cropRect.h);
      if (sw < 20 || sh < 20) return showLocalNotice('Lütfen kırpılacak alanı seçin.');
      const out = document.createElement('canvas');
      out.width = sw; out.height = sh;
      out.getContext('2d').drawImage(cropImgObj, sx, sy, sw, sh, 0, 0, sw, sh);
      const box = document.getElementById(cropPhotoId);
      const img = box?.querySelector('img');
      if (img) {
        const ov = box.querySelector('.so-ink-overlay');
        if (ov) ov.remove();
        box.classList.remove('ink-annotating');
        const croppedDataUrl = compressImageToTarget(out, 50);
        const stored = await storeCompressedImageAsAsset(croppedDataUrl);
        if (stored.hash) img.setAttribute('data-asset', stored.hash);
        else img.removeAttribute('data-asset');
        img.src = stored.src;
        syncCardDomAfterImageEdit(box);
      }
      closeModal('cropModal');
    }

    /* ==========================================================================
       KALIN, İTALİK, ALTI ÇİZİLİ + MOBİL UYUMLU FOSFORLU KALEM MOTORU
       ========================================================================== */
    let selDebounceTimer = null;
    let lastToolRange = null;
    let suppressedSelectionSig = null;
    let selToolsExpanded = false;
    let lastShownSelectionSig = '';

    function getCurrentSelectionSig(sel) {
      if (!sel || sel.isCollapsed || !sel.rangeCount) return '';
      const txt = sel.toString().trim();
      if (!txt) return '';
      try {
        const r = sel.getRangeAt(0);
        return `${txt.slice(0, 120)}|${txt.length}|${r.startOffset}|${r.endOffset}`;
      } catch {
        return `${txt.slice(0, 120)}|${txt.length}`;
      }
    }

    function scheduleSelectionBar(delay = 0) {
      if (selDebounceTimer) clearTimeout(selDebounceTimer);
      selDebounceTimer = setTimeout(showSelectionBarIfNeeded, delay);
    }
    document.addEventListener('mouseup', (e) => {
      if (e.target && e.target.closest && e.target.closest('#selectionPopover, #selToolsTrigger')) return;
      scheduleSelectionBar(0);
    });
    document.addEventListener('keyup', (e) => {
      if (e.target && e.target.closest && e.target.closest('#selectionPopover, #selToolsTrigger')) return;
      scheduleSelectionBar(0);
    });
    document.addEventListener('touchend', (e) => {
      if (e.target && e.target.closest && e.target.closest('#selectionPopover, #selToolsTrigger')) return;
      scheduleSelectionBar(110);
    }, { passive: true });
    document.addEventListener('selectionchange', () => scheduleSelectionBar(120));

    function hideSelectionPopover(suppressCurrent = false) {
      if (selDebounceTimer) {
        clearTimeout(selDebounceTimer);
        selDebounceTimer = null;
      }
      if (suppressCurrent) {
        const sig = getCurrentSelectionSig(window.getSelection());
        suppressedSelectionSig = sig || '__suppressed__';
      }
      selToolsExpanded = false;
      const pop = document.getElementById('selectionPopover');
      if (pop) pop.style.display = 'none';
      const trigger = document.getElementById('selToolsTrigger');
      if (trigger) trigger.style.display = 'none';
      document.body.classList.remove('sel-pop-open');
    }

    function expandSelectionTools(event) {
      if (event) {
        if (typeof event.preventDefault === 'function') event.preventDefault();
        if (typeof event.stopPropagation === 'function') event.stopPropagation();
      }
      selToolsExpanded = true;
      suppressedSelectionSig = null;
      const trigger = document.getElementById('selToolsTrigger');
      if (trigger) trigger.style.display = 'none';
      const pop = document.getElementById('selectionPopover');
      if (pop) pop.style.display = 'flex';
      document.body.classList.add('sel-pop-open');
      if (typeof closeScrollNavJumpMenu === 'function') closeScrollNavJumpMenu();
    }
    window.hideSelectionPopover = hideSelectionPopover;
    window.expandSelectionTools = expandSelectionTools;

    function showSelectionBarIfNeeded() {
      rememberCardCaretIfAny();
      const sel = window.getSelection();
      const pop = document.getElementById('selectionPopover');
      const trigger = document.getElementById('selToolsTrigger');
      if (!pop) return;
      if (!sel || sel.isCollapsed || !sel.toString().trim()) {
        suppressedSelectionSig = null;
        selToolsExpanded = false;
        lastShownSelectionSig = '';
        pop.style.display = 'none';
        if (trigger) trigger.style.display = 'none';
        document.body.classList.remove('sel-pop-open');
        return;
      }
      const sig = getCurrentSelectionSig(sel);
      if (suppressedSelectionSig && sig === suppressedSelectionSig) {
        pop.style.display = 'none';
        if (trigger) trigger.style.display = 'none';
        document.body.classList.remove('sel-pop-open');
        return;
      }
      if (sig !== lastShownSelectionSig) {
        suppressedSelectionSig = null;
        selToolsExpanded = false;
        lastShownSelectionSig = sig;
      }
      const range = sel.getRangeAt(0);
      const anchorNode = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
      const editorArea = anchorNode?.closest?.('.card-content, .premise-text-area, .side-note-body');
      if (!editorArea) {
        pop.style.display = 'none';
        if (trigger) trigger.style.display = 'none';
        document.body.classList.remove('sel-pop-open');
        return;
      }
      lastToolRange = range.cloneRange();
      if (typeof rememberInlineBoxSelection === 'function') rememberInlineBoxSelection(range);
      const inEditable = Boolean(anchorNode?.closest?.('[contenteditable="true"]'));
      pop.classList.toggle('in-editable', inEditable);

      const inMainCard = Boolean(anchorNode?.closest?.('.card-content'));
      const subRow = document.getElementById('selPopCardSubTools');
      if (subRow) subRow.style.display = inMainCard ? 'flex' : 'none';

      if (isMobileUI() || document.body.classList.contains('touch-ui')) {
        const isKbOpen = document.body.classList.contains('kb-open');
        if ((inEditable || isKbOpen) && !selToolsExpanded) {
          pop.style.display = 'none';
          if (trigger) trigger.style.display = 'inline-flex';
          document.body.classList.remove('sel-pop-open');
          return;
        }
        if (trigger) trigger.style.display = 'none';
        pop.style.display = 'flex';
        document.body.classList.add('sel-pop-open');
        if (typeof closeScrollNavJumpMenu === 'function') closeScrollNavJumpMenu();
        return;
      }
      if (trigger) trigger.style.display = 'none';
      const rect = range.getBoundingClientRect();
      pop.style.display = 'flex';
      document.body.classList.add('sel-pop-open');
      if (typeof closeScrollNavJumpMenu === 'function') closeScrollNavJumpMenu();
      const popW = pop.offsetWidth || 380;
      const popH = pop.offsetHeight || 72;
      const left = Math.min(window.innerWidth - popW - 10, Math.max(10, rect.left + rect.width / 2 - popW / 2));
      const top = rect.top - popH - 10 >= 8 ? (rect.top - popH - 10) : Math.min(window.innerHeight - popH - 10, rect.bottom + 10);
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
    }

    /* TEK KARTLIK UZUN NOTLAR İÇİN NOKTASAL PIN / ÖNCÜL / GÖRSEL ARAÇLARI */
    function applyInlinePinAtSelection(color) {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const cardContent = startEl?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      const note = getActiveNote();
      if (!note || !cardContent || !blockId) return;

      // Seçim bir "Kutuya Al" (.inline-note-box) kutusu içindeyse yalnızca o kutuyu etiketle
      const parentNoteBox = startEl?.closest('.inline-note-box');
      if (parentNoteBox && cardContent.contains(parentNoteBox)) {
        if (typeof setInlineBoxPinElement === 'function') {
          setInlineBoxPinElement(parentNoteBox, color, cardContent, blockId);
        }
        hideSelectionPopover(false);
        sel.removeAllRanges();
        return;
      }

      pushUndo('active');
      const labels = { red: '🔴 Anlamadım', yellow: '🟡 Tekrar Bak', purple: '🟣 Önemli Nokta' };
      const existingCallout = startEl?.closest('.inline-pin-callout');

      if (existingCallout && cardContent.contains(existingCallout)) {
        const curColor = existingCallout.getAttribute('data-inline-pin');
        if (curColor === color) {
          // Aynı renge tekrar basıldıysa kutuyu kaldırıp iç metni bırak
          const body = existingCallout.querySelector('.inline-pin-body');
          if (body) {
            while (body.firstChild) existingCallout.parentNode.insertBefore(body.firstChild, existingCallout);
          }
          existingCallout.remove();
        } else {
          existingCallout.className = `inline-pin-callout pin-${color}`;
          existingCallout.setAttribute('data-inline-pin', color);
          const headLbl = existingCallout.querySelector('.inline-pin-head span');
          if (headLbl) headLbl.textContent = labels[color];
        }
      } else {
        // Seçimin başladığı doğrudan blok elemanını (veya çoklu blok seçimini) temiz biçimde kutuya al
        const callout = document.createElement('div');
        callout.className = `inline-pin-callout pin-${color}`;
        callout.id = uid('ipin');
        callout.setAttribute('data-inline-pin', color);
        const head = document.createElement('div');
        head.className = 'inline-pin-head';
        head.setAttribute('contenteditable', 'false');
        head.innerHTML = `<span>${labels[color]}</span><button type="button" class="inline-pin-remove" onclick="removeInlinePinCallout(this)">✕ Kaldır</button>`;
        const body = document.createElement('div');
        body.className = 'inline-pin-body';

        let topStart = startEl;
        while (topStart && topStart.parentElement && topStart.parentElement !== cardContent) topStart = topStart.parentElement;
        const endElRaw = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
        let topEnd = endElRaw;
        while (topEnd && topEnd.parentElement && topEnd.parentElement !== cardContent) topEnd = topEnd.parentElement;

        if (topStart && topStart.parentElement === cardContent && topEnd && topEnd.parentElement === cardContent) {
          cardContent.insertBefore(callout, topStart);
          let cur = topStart;
          while (cur) {
            const nxt = cur === topEnd ? null : cur.nextSibling;
            body.appendChild(cur);
            cur = nxt;
          }
        } else {
          const frag = range.extractContents();
          body.appendChild(frag);
          range.insertNode(callout);
        }
        callout.appendChild(head);
        callout.appendChild(body);
      }

      hideSelectionPopover(false);
      sel.removeAllRanges();
      saveBlockHtml(blockId, extractCleanEditorHtml(cardContent));
      renderEditor();
      showLocalNotice(`${labels[color]} işareti eklendi.`);
    }

    function removeInlinePinCallout(btn) {
      const callout = btn?.closest('.inline-pin-callout');
      const cardContent = callout?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      if (!callout || !cardContent || !row) return;
      pushUndo('active');
      const body = callout.querySelector('.inline-pin-body');
      if (body) {
        while (body.firstChild) callout.parentNode.insertBefore(body.firstChild, callout);
      }
      callout.remove();
      saveBlockHtml(row.id.replace('row_', ''), extractCleanEditorHtml(cardContent));
      renderEditor();
    }

    function insertInlinePremiseAtSelection() {
      const sel = window.getSelection();
      const range = (sel && sel.rangeCount) ? sel.getRangeAt(0) : lastSavedCardCaret?.range;
      if (!range) return;
      const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const cardContent = startEl?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      const blockId = row?.id?.replace('row_', '');
      if (!cardContent || !blockId) return;

      pushUndo('active');
      const boxId = uid('iprem');
      const box = document.createElement('div');
      box.className = 'inline-premise-callout';
      box.id = boxId;
      box.innerHTML = `
        <div class="inline-premise-head" contenteditable="false">
          <span>📌 Öncül / Ara Not Kutusu</span>
          <button type="button" class="inline-pin-remove" onclick="removeInlineBoxElement(this)">✕ Sil</button>
        </div>
        <div class="inline-premise-body"><p>Öncül veya ara notunuzu buraya yazın...</p></div>
      `;

      let anchor = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
      while (anchor && anchor.parentElement && anchor.parentElement !== cardContent) anchor = anchor.parentElement;
      if (anchor && anchor.parentElement === cardContent) {
        anchor.after(box);
      } else {
        cardContent.appendChild(box);
      }

      hideSelectionPopover(false);
      if (sel) sel.removeAllRanges();
      if (typeof isReadMode === 'function' && isReadMode()) editingBlockId = blockId;
      saveBlockHtml(blockId, extractCleanEditorHtml(cardContent));
      renderEditor();
      requestAnimationFrame(() => {
        const created = document.getElementById(boxId)?.querySelector('.inline-premise-body');
        if (created) {
          created.focus();
          const r = document.createRange();
          r.selectNodeContents(created);
          const s = window.getSelection();
          s?.removeAllRanges();
          s?.addRange(r);
        }
      });
    }

    function removeInlineBoxElement(btn) {
      const box = btn?.closest('.inline-premise-callout');
      const cardContent = box?.closest('.card-content');
      const row = cardContent?.closest('.block-row');
      if (!box || !cardContent || !row) return;
      pushUndo('active');
      box.remove();
      saveBlockHtml(row.id.replace('row_', ''), extractCleanEditorHtml(cardContent));
      renderEditor();
    }

    function triggerInlineImageAtSelection() {
      rememberCardCaretIfAny();
      hideSelectionPopover(false);
      const inp = document.getElementById('inlineSelectionImageInput');
      if (inp) inp.click();
    }

    function handleInlineSelectionImageUpload(e) {
      const targetBlockId = lastSavedCardCaret?.blockId || activeFocusTarget.blockId || getActiveNote()?.blocks?.[0]?.id;
      if (!targetBlockId) return;
      attachImageToTarget(e, 'card', targetBlockId);
    }

    function triggerMobileHighlightAction() {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) {
        applyHighlight('hl-yellow');
        return;
      }
      showLocalNotice('Metnin üzerine basılı tutup seçtiğinizde vurgu paleti açılır.', { durationMs: 3200 });
    }

    function applyTextStyle(cmd) {
      const sel = window.getSelection();
      const anchorEl = sel?.anchorNode ? (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement) : null;
      const editableEl = anchorEl?.closest('.card-content, .premise-text-area, .side-note-body');
      if (editableEl) pushUndo();
      document.execCommand(cmd, false, null);
      if (editableEl) syncEditableContainer(editableEl);
    }

    function toggleMathFocusSelection() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      const existing = (sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement)?.closest('.math-focus');
      if (existing) {
        const editableEl = existing.closest('.card-content, .premise-text-area, .side-note-body');
        if (editableEl) pushUndo();
        existing.replaceWith(document.createTextNode(existing.textContent));
        if (editableEl) syncEditableContainer(editableEl);
        hideSelectionPopover(false);
        return;
      }
      const range = sel.getRangeAt(0);
      const editableEl = (range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement)?.closest('.card-content, .premise-text-area, .side-note-body');
      if (!editableEl) return;
      pushUndo();
      const span = document.createElement('span');
      span.className = 'math-focus';
      span.appendChild(range.extractContents());
      range.insertNode(span);
      syncEditableContainer(editableEl);
      sel.removeAllRanges();
      hideSelectionPopover(false);
      if (Number(db.settings.mathScalePct || 100) === 100) {
        showStudioToast('Formül/çözüm işaretlendi. Sağ paneldeki fx+ düğmesiyle büyütebilirsiniz.');
      }
    }

    function syncEditableContainer(editableEl) {
      if (!editableEl) return;
      const row = editableEl.closest('.block-row');
      if (!row) return;
      const blockId = row.id.replace('row_', '');
      if (editableEl.classList.contains('card-content')) {
        saveBlockHtml(blockId, extractCleanEditorHtml(editableEl));
      } else if (editableEl.classList.contains('premise-text-area')) {
        const premBox = editableEl.closest('.independent-premise-box');
        const idx = [...row.querySelectorAll('.independent-premise-box')].indexOf(premBox);
        const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
        if (blk?.premises?.[idx]) { blk.premises[idx].html = extractCleanEditorHtml(editableEl); saveDatabase(); }
      } else if (editableEl.classList.contains('side-note-body')) {
        const sideBox = editableEl.closest('.side-note-box');
        const idx = [...row.querySelectorAll('.side-note-box')].indexOf(sideBox);
        const blk = getActiveNote()?.blocks.find(b => b.id === blockId);
        if (blk?.sideNotes?.[idx]) { blk.sideNotes[idx].html = extractCleanEditorHtml(editableEl); saveDatabase(); }
      }
    }

    function applyHighlight(cls) {
      const sel = window.getSelection();
      let range = null;
      if (sel && !sel.isCollapsed && sel.rangeCount) {
        range = sel.getRangeAt(0);
      } else if (lastToolRange && lastToolRange.startContainer?.isConnected && lastToolRange.endContainer?.isConnected) {
        range = lastToolRange.cloneRange();
        try { sel?.removeAllRanges(); sel?.addRange(range); } catch (_) {}
      }
      if (!range || range.collapsed) return;
      const editableEl = (range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement)?.closest('.card-content, .premise-text-area, .side-note-body');
      if (!editableEl) return;

      pushUndo();

      // Tek metin düğümü içinde seçimse hızlı böl-sar; çoklu başlık/paragraf seçiminde blok yapısını bozmadan yalnız metin düğümlerini boya
      const textTargets = [];
      const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT, {
        acceptNode: (tn) => {
          if (!tn.nodeValue || !/\S/.test(tn.nodeValue)) return NodeFilter.FILTER_REJECT;
          if (tn === range.startContainer && range.startOffset >= tn.nodeValue.length) return NodeFilter.FILTER_REJECT;
          if (tn === range.endContainer && range.endOffset === 0) return NodeFilter.FILTER_REJECT;
          if (tn.parentElement?.closest('.katex-mathml, .so-progress-marker, .fit-zoom-btn')) return NodeFilter.FILTER_REJECT;
          try { return range.intersectsNode(tn) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; } catch (_) { return NodeFilter.FILTER_REJECT; }
        }
      });

      if (range.commonAncestorContainer.nodeType === 3) {
        const tn = range.commonAncestorContainer;
        if (/\S/.test(tn.nodeValue || '') && !tn.parentElement?.closest('.katex-mathml, .so-progress-marker')) {
          textTargets.push(tn);
        }
      } else {
        let cur;
        while ((cur = walker.nextNode())) textTargets.push(cur);
      }

      const startNode = range.startContainer;
      const startOff = range.startOffset;
      const endNode = range.endContainer;
      const endOff = range.endOffset;

      textTargets.forEach((tn) => {
        let target = tn;
        if (tn === startNode && tn === endNode) {
          if (endOff < target.nodeValue.length) target.splitText(endOff);
          if (startOff > 0) target = target.splitText(startOff);
        } else if (tn === startNode && startOff > 0 && startOff < target.nodeValue.length) {
          target = target.splitText(startOff);
        } else if (tn === endNode && endOff > 0 && endOff < target.nodeValue.length) {
          target.splitText(endOff);
        }
        if (!/\S/.test(target.nodeValue || '')) return;
        const parentMark = target.parentElement?.closest('mark');
        if (parentMark && parentMark.textContent.trim() === target.nodeValue.trim()) {
          parentMark.className = cls;
        } else if (target.parentNode) {
          const m = document.createElement('mark');
          m.className = cls;
          target.parentNode.insertBefore(m, target);
          m.appendChild(target);
        }
      });

      editableEl.querySelectorAll('mark').forEach(m => { if (!m.textContent.trim()) m.remove(); });
      syncEditableContainer(editableEl);
      if (activeMultiFilters.size || db.settings.spotlightOn) renderEditor();
      lastToolRange = null;
      sel?.removeAllRanges();
      hideSelectionPopover(false);
    }

    function removeHighlight() {
      const sel = window.getSelection();
      let range = null;
      if (sel && sel.rangeCount && !sel.isCollapsed) {
        range = sel.getRangeAt(0);
      } else if (lastToolRange && lastToolRange.startContainer?.isConnected && lastToolRange.endContainer?.isConnected) {
        range = lastToolRange.cloneRange();
      } else if (sel && sel.rangeCount) {
        range = sel.getRangeAt(0);
      }
      if (!range) {
        hideSelectionPopover(false);
        return;
      }
      const anchorEl = (range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement);
      const editableEl = anchorEl?.closest('.card-content, .premise-text-area, .side-note-body');
      const marks = [];
      const singleMark = anchorEl?.closest('mark');
      if (singleMark) marks.push(singleMark);
      if (editableEl) {
        editableEl.querySelectorAll('mark').forEach(m => {
          try { if (range.intersectsNode(m) && !marks.includes(m)) marks.push(m); } catch (_) {}
        });
      }
      if (marks.length && editableEl) {
        pushUndo();
        marks.forEach(m => {
          while (m.firstChild) m.parentNode.insertBefore(m.firstChild, m);
          m.remove();
        });
        syncEditableContainer(editableEl);
        if (activeMultiFilters.size || db.settings.spotlightOn) renderEditor();
      }
      lastToolRange = null;
      hideSelectionPopover(false);
    }

    function copyAllHighlights() {
      const note = getActiveNote();
      if (!note) return;
      const marks = note.blocks.flatMap(b => {
        const tmp = document.createElement('div'); tmp.innerHTML = b.html || '';
        return [...tmp.querySelectorAll('mark:not(.search-hit)')].map(m => '• ' + m.textContent);
      });
      navigator.clipboard?.writeText(marks.join('\n'));
      showLocalNotice('📋 Tüm vurgular panoya kopyalandı.');
    }

    function createSummaryFromHighlights() {
      const note = getActiveNote();
      if (!note) return;
      const marks = note.blocks.flatMap(b => {
        const tmp = document.createElement('div'); tmp.innerHTML = b.html || '';
        return [...tmp.querySelectorAll('mark:not(.search-hit)')].map(m => `<p>• ${escapeHtml(m.textContent)}</p>`);
      }).join('');
      if (marks) createNewNote(false, `Vurgu Özeti · ${note.title}`, [{ id: 'blk_' + Date.now(), role: 'Vurgu Özeti', pin: 'yellow', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: marks, sideNotes: [] }]);
      else showLocalNotice('Bu notta henüz fosforlu vurgu bulunmuyor.');
    }

    /* ==========================================================================
       KESİNTİSİZ DİKTE (DURDURANA KADAR ASLA KAPANMAZ) + EKRAN KİLİDİ KORUMASI
       ========================================================================== */
    let recognition = null;
    let shouldKeepDictating = false;
    let restartRecTimer = null;
    let latestInterimText = '';
    let dictationTtlTimer = null;
    let mediaRecorder = null;
    let audioChunks = [];
    let wakeLock = null;
    let wakeKeepAliveInterval = null;

    async function requestScreenWakeLock() {
      try {
        if ('wakeLock' in navigator && !wakeLock) {
          wakeLock = await navigator.wakeLock.request('screen');
          wakeLock.addEventListener('release', () => { wakeLock = null; });
        }
      } catch (e) {}
    }

    function startWakeLockGuard() {
      requestScreenWakeLock();
      if (wakeKeepAliveInterval) clearInterval(wakeKeepAliveInterval);
      wakeKeepAliveInterval = setInterval(() => {
        if (shouldKeepDictating || (mediaRecorder && mediaRecorder.state === 'recording')) {
          requestScreenWakeLock();
        }
      }, 15000);
    }

    function stopWakeLockGuard() {
      if (wakeKeepAliveInterval) { clearInterval(wakeKeepAliveInterval); wakeKeepAliveInterval = null; }
      if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && (shouldKeepDictating || (mediaRecorder && mediaRecorder.state === 'recording'))) {
        requestScreenWakeLock();
      }
    });

    function startDictationForTarget(targetType, blockId, sideNoteId = null, premiseBoxId = null) {
      setFocusTarget(targetType, blockId, sideNoteId, premiseBoxId);
      startSmartDictation(false);
    }

    function switchToOfflineAudioFromBanner() {
      stopAllRecording();
      startOfflineAudioRecording();
    }

    function launchSpeechEngineInstance() {
      if (!shouldKeepDictating) return;
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) return;

      try {
        recognition = new SpeechRec();
        recognition.lang = 'tr-TR';
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onresult = (event) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const text = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              latestInterimText = '';
              appendDictationToTarget(text);
            } else {
              interim += text;
            }
          }
          latestInterimText = interim;
          const interimEl = document.getElementById('dictationInterim');
          if (interimEl) interimEl.textContent = interim;
        };

        recognition.onerror = (ev) => {
          if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
            shouldKeepDictating = false;
            stopWakeLockGuard();
            document.getElementById('dictationBanner').classList.remove('active');
            showLocalNotice('Mikrofon izni reddedildi. Tarayıcı ayarlarından mikrofon izni verin.', { durationMs: 4200 });
          }
        };

        recognition.onend = () => {
          if (shouldKeepDictating) {
            if (restartRecTimer) clearTimeout(restartRecTimer);
            restartRecTimer = setTimeout(() => {
              if (shouldKeepDictating) launchSpeechEngineInstance();
            }, 180);
          }
        };

        recognition.start();
      } catch (err) {
        if (shouldKeepDictating) {
          if (restartRecTimer) clearTimeout(restartRecTimer);
          restartRecTimer = setTimeout(() => {
            if (shouldKeepDictating) launchSpeechEngineInstance();
          }, 350);
        }
      }
    }

    function startSmartDictation(createFreshDictationCard = true) {
      if (!navigator.onLine) return startOfflineAudioRecording();
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) return startOfflineAudioRecording();

      if (shouldKeepDictating) return;

      startWakeLockGuard();
      const note = getActiveNote();

      if (createFreshDictationCard && note && !note.isQuickPool) {
        const newBlkId = 'blk_' + Date.now();
        note.blocks.push({
          id: newBlkId, role: '🎙️ Dikte', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [],
          dictationCreatedAt: Date.now(), html: '<p></p>', sideNotes: []
        });
        setFocusTarget('card', newBlkId, null, null);
        saveDatabase(); renderEditor();

        if (dictationTtlTimer) clearInterval(dictationTtlTimer);
        dictationTtlTimer = setInterval(() => {
          const b = getActiveNote()?.blocks.find(x => x.id === newBlkId);
          if (!b || !b.dictationCreatedAt || Date.now() - b.dictationCreatedAt >= 30000) {
            if (b) delete b.dictationCreatedAt;
            clearInterval(dictationTtlTimer); renderEditor();
          } else {
            const bar = document.getElementById('ttl_' + newBlkId);
            const rem = Math.ceil((30000 - (Date.now() - b.dictationCreatedAt)) / 1000);
            if (bar) bar.querySelector('strong').textContent = `${rem} sn`;
          }
        }, 1000);
      }

      shouldKeepDictating = true;
      latestInterimText = '';
      const badge = document.getElementById('dictModeBadge');
      badge.className = 'dict-mode-badge';
      badge.textContent = '🌐 Kesintisiz Canlı Dikte';
      document.getElementById('dictationBanner').classList.add('active');
      document.getElementById('dictationStatusText').textContent =
        activeFocusTarget.type === 'side' ? 'Hedef: Yan Not (Durdurana dek açık)' :
        activeFocusTarget.type === 'premise' ? 'Hedef: Öncül (Durdurana dek açık)' : 'Hedef: Ana Kart (Durdurana dek açık)';

      launchSpeechEngineInstance();
    }

    function appendDictationToTarget(text) {
      if (!text || !text.trim()) return;
      const note = getActiveNote();
      if (!note) return;
      const blk = note.blocks.find(b => b.id === activeFocusTarget.blockId) || note.blocks[note.blocks.length - 1];
      if (!blk) return;
      const cleanSpan = ` <span>${escapeHtml(text.trim())}</span>`;
      const row = document.getElementById('row_' + blk.id);

      if (activeFocusTarget.type === 'side' && activeFocusTarget.sideNoteId) {
        const sn = blk.sideNotes?.find(s => s.id === activeFocusTarget.sideNoteId);
        if (sn) {
          sn.html = (sn.html ?? escapeHtml(sn.text || '')) + cleanSpan;
          const idx = (blk.sideNotes || []).indexOf(sn);
          const bodyEl = row?.querySelectorAll('.side-note-body')?.[idx];
          if (bodyEl) bodyEl.insertAdjacentHTML('beforeend', cleanSpan);
          else renderEditor();
        }
      } else if (activeFocusTarget.type === 'premise' && activeFocusTarget.premiseBoxId) {
        const pr = blk.premises?.find(p => p.id === activeFocusTarget.premiseBoxId);
        if (pr) {
          pr.html = (pr.html || '') + cleanSpan;
          const idx = (blk.premises || []).indexOf(pr);
          const premEl = row?.querySelectorAll('.premise-text-area')?.[idx];
          if (premEl) premEl.insertAdjacentHTML('beforeend', cleanSpan);
          else renderEditor();
        }
      } else {
        blk.html = (blk.html || '') + cleanSpan;
        const contentEl = row?.querySelector('.card-content');
        if (contentEl) {
          contentEl.insertAdjacentHTML('beforeend', cleanSpan);
          renderMathInContainer(contentEl);
        } else {
          renderEditor();
        }
      }
      note.updatedAt = Date.now();
      saveDatabase();
    }

    function moveSingleDictationBlockToQuickPool(blockId) {
      const note = getActiveNote();
      if (!note) return;
      const idx = note.blocks.findIndex(b => b.id === blockId);
      if (idx === -1) return;
      pushUndo();
      const [extractedBlock] = note.blocks.splice(idx, 1);
      delete extractedBlock.dictationCreatedAt;
      if (!note.blocks.length) {
        note.blocks.push({ id: 'blk_' + Date.now(), role: '', pin: '', pageBreak: false, premisesHidden: false, sideNotesHidden: false, premises: [], html: '<p></p>', sideNotes: [] });
      }
      db.notes.unshift({
        id: 'note_' + Date.now() + '_q', folderId: db.folders[0]?.id || 'folder_general', isQuickPool: true,
        title: 'Hızlı Dikte · ' + new Date().toLocaleTimeString('tr-TR', {hour:'2-digit', minute:'2-digit'}),
        pinned: false, createdAt: Date.now(), updatedAt: Date.now(), blocks: [extractedBlock]
      });
      saveDatabase(); renderAll();
    }

    async function startOfflineAudioRecording() {
      try {
        startWakeLockGuard();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunks = [];
        const preferMp4 = MediaRecorder.isTypeSupported('audio/mp4');
        const mime = preferMp4 ? 'audio/mp4' : 'audio/webm';
        const ext = preferMp4 ? 'm4a' : 'webm';

        mediaRecorder = new MediaRecorder(stream, { mimeType: mime });
        const badge = document.getElementById('dictModeBadge');
        badge.className = 'dict-mode-badge offline';
        badge.textContent = `📴 Tek Parça Ses Kaydı (.${ext} İndirilecek)`;
        document.getElementById('dictationBanner').classList.add('active');
        document.getElementById('dictationStatusText').textContent = 'Durdur dediğinizde tek bütün dosya iner...';

        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) {
            audioChunks.push(e.data);
            try {
              const req = indexedDB.open('SohbetOkuluAudioDB', 1);
              req.onupgradeneeded = () => req.result.createObjectStore('chunks');
              req.onsuccess = () => req.result.transaction('chunks', 'readwrite').objectStore('chunks').put(e.data, 'chunk_' + audioChunks.length);
            } catch (err) {}
          }
        };
        mediaRecorder.onstop = () => {
          const blob = new Blob(audioChunks, { type: mime });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          const d = new Date();
          const gunler = ['Pazar', 'Pazartesi', 'Sali', 'Carsamba', 'Persembe', 'Cuma', 'Cumartesi'];
          a.href = url;
          a.download = `SohbetOkulu_Ses_${d.toISOString().slice(0,10)}_${gunler[d.getDay()]}_${d.getHours()}-${d.getMinutes()}.${ext}`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          stream.getTracks().forEach(t => t.stop());
          clearSavedAudioChunks();
        };
        mediaRecorder.start(5000);
      } catch (err) { showLocalNotice('Mikrofon erişimi alınamadı: ' + err.message, { durationMs: 4000 }); }
    }

    function stopAllRecording() {
      shouldKeepDictating = false;
      if (restartRecTimer) { clearTimeout(restartRecTimer); restartRecTimer = null; }
      if (latestInterimText.trim()) {
        appendDictationToTarget(latestInterimText);
        latestInterimText = '';
      }
      if (recognition) { try { recognition.stop(); } catch (e) {} recognition = null; }
      if (mediaRecorder && mediaRecorder.state !== 'inactive') { mediaRecorder.stop(); mediaRecorder = null; }
      stopWakeLockGuard();
      document.getElementById('dictationInterim').textContent = '';
      document.getElementById('dictationBanner').classList.remove('active');
    }

