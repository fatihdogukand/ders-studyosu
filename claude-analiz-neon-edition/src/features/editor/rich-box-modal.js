import { hydrateAssetsInElement, storeAssetBlob } from '../../data/assets.js';
import { isPopoverOpen } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { compressDataUrlToAsset, compressImageToTarget } from '../media/image-compress.js';
import { sanitizeImportedHtml } from '../transfer/sanitize.js';
import { serializeCleanCardHtml } from './html-clean.js';

let richOverlayEl = null;
let richKeyHandler = null;

export function closeRichBoxEditor() {
  if (richKeyHandler) {
    document.removeEventListener('keydown', richKeyHandler);
    richKeyHandler = null;
  }
  if (richOverlayEl) {
    richOverlayEl.remove();
    richOverlayEl = null;
  }
}

async function insertImageFileIntoRichEditor(file, editorEl) {
  if (!file || !editorEl) return;
  try {
    const compressed = await compressImageToTarget(file, { targetKb: 55 });
    const hash = await storeAssetBlob(compressed.blob, {
      mime: compressed.blob.type || 'image/jpeg',
      width: compressed.width,
      height: compressed.height
    });
    const fig = document.createElement('figure');
    fig.className = 'ne-inline-figure';
    const img = document.createElement('img');
    img.setAttribute('data-asset', hash);
    img.alt = file.name || 'Ekli görsel';
    fig.appendChild(img);

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorEl.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      const range = sel.getRangeAt(0);
      range.collapse(false);
      range.insertNode(fig);
    } else {
      editorEl.appendChild(fig);
    }
    await hydrateAssetsInElement(editorEl);
    showToast('Görsel sıkıştırılıp eklendi.', { duration: 2200 });
  } catch (err) {
    showToast(`Görsel eklenemedi: ${err.message}`, { duration: 3000 });
  }
}

export function openRichBoxEditor({
  kind = 'premise',
  blockId,
  itemId = null,
  initialHtml = '',
  onSave,
  onDelete
}) {
  closeRichBoxEditor();

  const isPremise = kind === 'premise';
  const overlay = document.createElement('div');
  overlay.className = 'media-overlay bridge-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', isPremise ? 'Öncül Düzenleyici' : 'Yan Not Düzenleyici');

  const dialog = document.createElement('div');
  dialog.className = 'cloud-dialog';

  const head = document.createElement('div');
  head.className = 'cloud-head';
  const titleEl = document.createElement('strong');
  titleEl.textContent = isPremise
    ? itemId ? '📌 Öncülü Düzenle (Zengin İçerik)' : '📌 Bağımsız Öncül Ekle'
    : itemId ? '📝 Yan Notu Düzenle (Zengin İçerik)' : '📝 Bağımsız Yan Not Ekle';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closeRichBoxEditor);
  head.append(titleEl, closeBtn);

  const body = document.createElement('div');
  body.className = 'cloud-body';

  const toolbar = document.createElement('div');
  toolbar.className = 'rich-box-toolbar';

  const editorEl = document.createElement('div');
  editorEl.className = 'rich-box-editor';
  editorEl.contentEditable = 'true';
  editorEl.setAttribute(
    'aria-label',
    isPremise ? 'Öncül metni ve görselleri' : 'Yan not metni ve görselleri'
  );
  editorEl.innerHTML = initialHtml && initialHtml.trim() ? initialHtml : '<p></p>';
  void hydrateAssetsInElement(editorEl);

  const makeFmtBtn = (label, title, onClick) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tb-btn';
    btn.title = title;
    btn.innerHTML = label;
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', onClick);
    return btn;
  };

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.hidden = true;
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    fileInput.value = '';
    if (file) await insertImageFileIntoRichEditor(file, editorEl);
  });

  const btnBold = makeFmtBtn('<strong>B</strong>', 'Kalın', () => {
    document.execCommand('bold');
    editorEl.focus();
  });
  const btnItalic = makeFmtBtn('<em>I</em>', 'İtalik', () => {
    document.execCommand('italic');
    editorEl.focus();
  });
  const btnFx = makeFmtBtn('fx', 'Seçimi $...$ formülüne çevir', () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorEl.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      const txt = sel.toString().trim();
      if (txt) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(document.createTextNode(txt.startsWith('$') ? txt : `$${txt}$`));
      }
    }
    editorEl.focus();
  });
  const btnImg = makeFmtBtn('🖼️ Görsel', 'Öncül/yan not içine görsel ekle', () => {
    fileInput.click();
  });
  const btnDictate = makeFmtBtn('🎙️ Dikte', 'Bu kutunun içine dikte et', async () => {
    const { openDictationForTarget } = await import('../media/dictation.js');
    openDictationForTarget({
      targetType: 'callback',
      blockId,
      itemId,
      label: isPremise ? 'Öncül Düzenleyici' : 'Yan Not Düzenleyici',
      onInsert: (text) => {
        const p = document.createElement('p');
        p.textContent = text;
        editorEl.appendChild(p);
        editorEl.focus();
      }
    });
  });

  toolbar.append(btnBold, btnItalic, btnFx, btnImg, btnDictate, fileInput);

  editorEl.addEventListener('paste', async (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    let imageFile = cd.files && cd.files[0]?.type?.startsWith('image/') ? cd.files[0] : null;
    if (!imageFile && cd.items) {
      for (const item of cd.items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          imageFile = item.getAsFile();
          break;
        }
      }
    }
    if (imageFile) {
      e.preventDefault();
      await insertImageFileIntoRichEditor(imageFile, editorEl);
      return;
    }

    const htmlData = cd.getData('text/html');
    if (htmlData && /<[a-z]/i.test(htmlData)) {
      e.preventDefault();
      let clean = sanitizeImportedHtml(htmlData);
      if (clean.includes('data:image')) {
        const tmp = document.createElement('div');
        tmp.innerHTML = clean;
        for (const img of tmp.querySelectorAll('img[src^="data:image"]')) {
          try {
            const res = await compressDataUrlToAsset(img.getAttribute('src'), { targetKb: 55 });
            if (res?.hash) {
              img.setAttribute('data-asset', res.hash);
              img.removeAttribute('src');
            }
          } catch {}
        }
        clean = tmp.innerHTML;
      }
      const tpl = document.createElement('template');
      tpl.innerHTML = clean;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && editorEl.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(tpl.content);
      } else {
        editorEl.appendChild(tpl.content);
      }
      await hydrateAssetsInElement(editorEl);
    }
  });

  const hint = document.createElement('div');
  hint.className = 'cloud-item-meta';
  hint.textContent = 'Görsel yapıştırabilir (Ctrl+V), LaTeX ($...$) yazabilir veya 🎙️ ile sesle doldurabilirsiniz. Kaydetmek için Ctrl+Enter.';

  const actions = document.createElement('div');
  actions.className = 'cloud-actions';
  actions.style.justifyContent = 'flex-end';

  const commitSave = () => {
    const cleanHtml = serializeCleanCardHtml(editorEl);
    const hasImg = /<img\b/i.test(cleanHtml);
    const plain = editorEl.textContent?.trim() || '';
    closeRichBoxEditor();
    if (!hasImg && !plain) {
      if (itemId && typeof onDelete === 'function') onDelete();
      return;
    }
    if (typeof onSave === 'function') onSave(cleanHtml);
  };

  editorEl.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      commitSave();
    }
  });

  if (itemId && typeof onDelete === 'function') {
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'tb-btn is-danger';
    delBtn.textContent = '🗑 Sil';
    delBtn.style.marginRight = 'auto';
    delBtn.addEventListener('click', () => {
      closeRichBoxEditor();
      onDelete();
    });
    actions.appendChild(delBtn);
  }

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'tb-btn';
  cancelBtn.textContent = 'İptal';
  cancelBtn.addEventListener('click', closeRichBoxEditor);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'tb-btn is-active';
  saveBtn.textContent = '✓ Kaydet';
  saveBtn.addEventListener('click', commitSave);

  actions.append(cancelBtn, saveBtn);
  body.append(toolbar, editorEl, hint, actions);
  dialog.append(head, body);
  overlay.appendChild(dialog);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeRichBoxEditor();
  });

  richKeyHandler = (e) => {
    if (e.key === 'Escape' && !isPopoverOpen()) {
      closeRichBoxEditor();
    }
  };
  document.addEventListener('keydown', richKeyHandler);

  document.body.appendChild(overlay);
  richOverlayEl = overlay;
  editorEl.focus();
}
