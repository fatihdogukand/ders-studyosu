import { store } from '../../core/store.js';
import { inlineAssetsAsDataUrls } from '../../data/assets.js';
import { showToast } from '../../ui/toast.js';
import { NE_VERSION } from '../../version.js';
import { getBlockPremises, getBlockSideNotes } from '../editor/editor.js';
import { PIN_LABELS, extractBlockAllPins } from '../study/study.js';
import { escapeHtml } from '../transfer/sanitize.js';

let cachedCssText = null;

async function getLiveStyleText() {
  if (cachedCssText) return cachedCssText;
  const files = [
    './src/styles/tokens.css',
    './src/styles/base.css',
    './src/styles/components.css',
    './src/styles/print.css'
  ];
  const parts = await Promise.all(
    files.map(async (url) => {
      try {
        const res = await fetch(url);
        return res.ok ? await res.text() : '';
      } catch {
        return '';
      }
    })
  );
  cachedCssText = parts.join('\n');
  return cachedCssText;
}

function safeFileSlug(title = 'not') {
  return String(title)
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 64) || 'sohbet-okulu-not';
}

export async function buildStandaloneHtml(noteId = store.ui.activeNoteId) {
  const note = store.notes.get(noteId);
  if (!note || note.deletedAt) {
    throw new Error('Dışa aktarılacak aktif not bulunamadı.');
  }

  const theme = store.getSetting('theme', 'kenar');
  const font = store.getSetting('font', 'jakarta');
  const blocks = store.getOrderedBlocks(note.id);
  const liveCss = await getLiveStyleText();

  const serializedBlocks = [];
  const cardHtmlParts = [];
  let hasMath = false;

  for (let i = 0; i < blocks.length; i += 1) {
    const blk = blocks[i];
    const inlinedBody = await inlineAssetsAsDataUrls(blk.html || '<p></p>');
    const rawPremises = getBlockPremises(blk);
    const inlinedPremises = [];
    for (const p of rawPremises) {
      inlinedPremises.push({ id: p.id, html: await inlineAssetsAsDataUrls(p.html || '') });
    }
    const rawSides = getBlockSideNotes(blk);
    const inlinedSides = [];
    for (const s of rawSides) {
      inlinedSides.push({ id: s.id, html: await inlineAssetsAsDataUrls(s.html || '') });
    }

    const joinedText = `${inlinedBody} ${inlinedPremises.map((x) => x.html).join(' ')} ${inlinedSides.map((x) => x.html).join(' ')}`;
    if (/\$[^$]+\$|\\\(|\\\[/.test(joinedText)) hasMath = true;

    const allPins = extractBlockAllPins(blk);
    const primaryPin = allPins[0] || '';
    const v4Pin = primaryPin === 'amber' ? 'yellow' : primaryPin;

    serializedBlocks.push({
      id: blk.id,
      role: blk.kind || 'card',
      pin: v4Pin,
      pins: allPins,
      pageBreak: Boolean(blk.pageBreak),
      passed: Boolean(blk.passed),
      html: inlinedBody,
      premises: inlinedPremises.map((p) => ({ id: p.id, align: 'full', html: p.html })),
      sideNotes: inlinedSides.map((s) => ({ id: s.id, pos: 'right', html: s.html }))
    });

    const badgeItems = [`<span class="badge">#${i + 1}</span>`];
    for (const p of allPins) {
      const info = PIN_LABELS[p];
      if (info) badgeItems.push(`<span class="badge ${info.cls}">${info.text}</span>`);
    }
    if (note.progressBlockId === blk.id) {
      badgeItems.push('<span class="badge checkpoint">🚩 Kaldığım Yer</span>');
    }
    if (blk.passed) {
      badgeItems.push('<span class="badge passed">✓ Geçildi</span>');
    }

    const extraBoxes = [
      ...inlinedPremises.map((p) => `<div class="premise-box"><div class="box-head"><strong>📌 Öncül</strong></div><div class="box-body">${p.html}</div></div>`),
      ...inlinedSides.map((s) => `<div class="sidenote-box"><div class="box-head"><strong>📝 Yan Not</strong></div><div class="box-body">${s.html}</div></div>`)
    ].join('');

    const cls = [
      'study-card',
      blk.passed ? 'is-passed' : '',
      note.progressBlockId === blk.id ? 'is-checkpoint' : '',
      blk.pageBreak ? 'has-page-break' : ''
    ].filter(Boolean).join(' ');

    cardHtmlParts.push(
      `<section class="${cls}" data-block-id="${escapeHtml(blk.id)}" data-pins="${escapeHtml(allPins.join(','))}"${primaryPin ? ` data-pin="${escapeHtml(primaryPin)}"` : ''}>` +
        `<div class="card-top"><div class="card-badges">${badgeItems.join('')}</div>` +
        `<div class="sa-card-tools"><button type="button" class="card-tool-btn" data-sa-action="flag" data-block-id="${escapeHtml(blk.id)}" title="Burada kaldım">🚩</button></div></div>` +
        `<div class="card-body">${inlinedBody}</div>${extraBoxes}</section>`
    );
  }

  const payload = {
    source: 'sohbet-okulu-neon-standalone',
    version: NE_VERSION,
    exportedAt: Date.now(),
    note: {
      title: note.title || 'Adsız Not',
      tags: Array.isArray(note.tags) ? note.tags : [],
      blocks: serializedBlocks
    }
  };
  const safeJsonPayload = JSON.stringify(payload).replace(/<\/script/gi, '<\\/script');

  const mathLinks = hasMath
    ? '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />' +
      '<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>' +
      '<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/mhchem.min.js"></script>' +
      '<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"></script>'
    : '';

  const tagsHtml = (note.tags || []).map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`).join('');

  const readerScript = [
    '(function(){',
    'var root=document.documentElement;var activePins=new Set();var scale=15.5;',
    'var sel=document.getElementById("saThemeSel");if(sel){sel.value=root.getAttribute("data-theme")||"kenar";sel.addEventListener("change",function(){root.setAttribute("data-theme",sel.value);});}',
    'function applyFilters(){document.querySelectorAll(".study-card").forEach(function(c){if(!activePins.size){c.classList.remove("is-filtered-out");return;}var p=(c.getAttribute("data-pins")||"").split(",").filter(Boolean);c.classList.toggle("is-filtered-out",!p.some(function(x){return activePins.has(x);}));});}',
    'document.addEventListener("click",function(e){var t=e.target&&e.target.closest?e.target.closest("[data-sa-action]"):null;if(!t)return;var act=t.getAttribute("data-sa-action");',
    'if(act==="pin"){var pin=t.getAttribute("data-pin");if(activePins.has(pin))activePins.delete(pin);else activePins.add(pin);t.classList.toggle("is-active",activePins.has(pin));applyFilters();}',
    'else if(act==="clearPin"){activePins.clear();document.querySelectorAll("[data-sa-action=pin]").forEach(function(b){b.classList.remove("is-active");});applyFilters();}',
    'else if(act==="flag"){var bid=t.getAttribute("data-block-id");document.querySelectorAll(".study-card").forEach(function(c){c.classList.toggle("is-checkpoint",c.getAttribute("data-block-id")===bid);});}',
    'else if(act==="fontMinus"){scale=Math.max(12,scale-1);root.style.setProperty("--reader-font-size",scale+"px");}',
    'else if(act==="fontPlus"){scale=Math.min(22,scale+1);root.style.setProperty("--reader-font-size",scale+"px");}',
    'else if(act==="print"){window.print();}});',
    'window.addEventListener("load",function(){if(typeof window.renderMathInElement==="function"){try{window.renderMathInElement(document.body,{delimiters:[{left:"$$",right:"$$",display:true},{left:"\\\\[",right:"\\\\]",display:true},{left:"\\\\(",right:"\\\\)",display:false},{left:"$",right:"$",display:false}],throwOnError:false});}catch(_){}}});',
    '})();'
  ].join('');

  return `<!DOCTYPE html>
<html lang="tr" data-theme="${escapeHtml(theme)}" data-font="${escapeHtml(font)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(note.title || 'Adsız Not')} — Sohbet Okulu Paylaşım</title>
  ${mathLinks}
  <style>
${liveCss}
    body { overflow-y: auto; }
    .sa-topbar { position: sticky; top: 0; z-index: 30; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 18px; background: var(--surface); border-bottom: 1px solid var(--line); }
    .sa-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .sa-main { max-width: 760px; margin: 24px auto 72px; padding: 0 16px; }
    .sa-card-tools { display: flex; gap: 4px; }
    @media print { .sa-topbar, .sa-card-tools { display: none !important; } .sa-main { margin: 0; padding: 0; max-width: 100%; } }
  </style>
</head>
<body>
  <header class="sa-topbar">
    <div style="display:flex;align-items:center;gap:8px;">
      <strong>📚 ${escapeHtml(note.title || 'Adsız Not')}</strong>
      <span class="tag-chip">${blocks.length} kart</span>
    </div>
    <div class="sa-tools">
      <button type="button" class="study-chip pin-red" data-sa-action="pin" data-pin="red">🔴</button>
      <button type="button" class="study-chip pin-amber" data-sa-action="pin" data-pin="amber">🟡</button>
      <button type="button" class="study-chip pin-purple" data-sa-action="pin" data-pin="purple">🟣</button>
      <button type="button" class="tb-btn" data-sa-action="clearPin" title="Süzgeci temizle">Tümü</button>
      <button type="button" class="tb-btn" data-sa-action="fontMinus">A-</button>
      <button type="button" class="tb-btn" data-sa-action="fontPlus">A+</button>
      <select class="tb-select" id="saThemeSel" aria-label="Tema">
        <option value="kenar">Orman</option><option value="warm">Sıcak Kâğıt</option>
        <option value="sage">Adaçayı</option><option value="nordic">İskandinav</option>
        <option value="sand">Kum</option><option value="lavender">Lavanta</option>
        <option value="sepia">Sepya</option><option value="midnight">Gece</option>
      </select>
      <button type="button" class="tb-btn is-active" data-sa-action="print">🖨 Yazdır / PDF</button>
    </div>
  </header>
  <main class="sa-main">
    <div class="note-header">
      <h1 class="note-title">${escapeHtml(note.title || 'Adsız Not')}</h1>
      <div class="note-meta-row"><span>${blocks.length} kart</span>${tagsHtml}</div>
    </div>
    <div class="cards-stack">${cardHtmlParts.join('\n')}</div>
  </main>
  <script type="application/json" id="sohbetOkuluStandaloneData">${safeJsonPayload}</script>
  <script>${readerScript}</script>
</body>
</html>`;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadStandaloneHtml(noteId = store.ui.activeNoteId) {
  const note = store.notes.get(noteId);
  if (!note) {
    showToast('Dışa aktarılacak not seçin.', { duration: 2200 });
    return;
  }
  const html = await buildStandaloneHtml(noteId);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, `${safeFileSlug(note.title)}.html`);
  showToast(`Bağımsız paylaşım HTML indirildi (${Math.round(blob.size / 1024)} KB).`, { duration: 3200 });
}
