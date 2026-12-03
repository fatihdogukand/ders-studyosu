import { store } from '../../core/store.js';
import { getOutboxCount } from '../../data/sync/outbox.js';
import { isPopoverOpen } from '../../ui/popover.js';
import { showToast } from '../../ui/toast.js';
import { runBenchmark200 } from '../editor/editor.js';
import { editSession } from '../editor/session.js';
import { NE_VERSION } from '../../version.js';

let perfOverlayEl = null;
let perfKeyHandler = null;
let lastTypingProbe = null;

function round1(val) {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val * 10) / 10 : null;
}

export async function collectDiagnosticsSnapshot() {
  const navEntry = performance.getEntriesByType?.('navigation')?.[0] || null;
  const paintEntries = performance.getEntriesByType?.('paint') || [];
  const fcpEntry = paintEntries.find((e) => e.name === 'first-contentful-paint');
  const resources = performance.getEntriesByType?.('resource') || [];
  const heavyPattern = /gstatic\.com\/firebasejs|firebase-(?:app|auth|firestore)\.js|jszip|pdf(\.min)?\.js|pdf\.worker|pdfjs|mammoth/i;
  const bootHeavyLibs = resources
    .map((r) => r.name || '')
    .filter((name) => heavyPattern.test(name));

  let outboxCount = 0;
  try {
    outboxCount = await getOutboxCount();
  } catch {}

  const heapBytes = performance?.memory?.usedJSHeapSize || null;
  const swCtrl = typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null;

  return {
    version: NE_VERSION,
    bootMs: typeof window !== 'undefined' && typeof window.__NE_BOOT_MS === 'number' ? window.__NE_BOOT_MS : null,
    fcpMs: round1(fcpEntry?.startTime),
    domLoadedMs: round1(navEntry?.domContentLoadedEventEnd),
    bootHeavyLibs,
    heapMb: heapBytes ? round1(heapBytes / (1024 * 1024)) : null,
    entityCounts: {
      folders: store.getAllActiveFolders().length,
      notes: store.getAllActiveNotes().length,
      blocks: [...store.blocks.values()].filter((b) => !b.deletedAt).length,
      outbox: outboxCount
    },
    swActive: Boolean(swCtrl),
    swScriptUrl: swCtrl?.scriptURL || '',
    originHref: typeof location !== 'undefined' ? location.href : '',
    lastBench: (typeof window !== 'undefined' && window.__NE_LAST_BENCH) || null,
    typingProbe: lastTypingProbe
  };
}

async function runTypingLatencyProbe() {
  const firstCard = document.querySelector('#cardsStack .study-card');
  const blockId = firstCard?.dataset?.blockId;
  if (!blockId || !firstCard) {
    showToast('Tuş gecikmesi ölçümü için aktif notta en az 1 kart olmalıdır.', { duration: 3000 });
    return null;
  }

  editSession.enter(blockId, firstCard);
  const bodyEl = firstCard.querySelector('.card-body');
  if (!bodyEl) return null;

  const probeSpan = document.createElement('span');
  probeSpan.setAttribute('data-ne-probe', '1');
  bodyEl.appendChild(probeSpan);

  const deltas = [];
  for (let i = 0; i < 10; i += 1) {
    const t0 = performance.now();
    probeSpan.textContent = `test_${i}`;
    bodyEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: String(i) }));
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    deltas.push(Math.round((performance.now() - t0) * 10) / 10);
  }

  probeSpan.remove();
  editSession.cancel();

  const sorted = [...deltas].sort((a, b) => a - b);
  const medianMs = sorted[Math.floor(sorted.length / 2)] || 0;
  const maxMs = sorted[sorted.length - 1] || 0;
  lastTypingProbe = { medianMs, maxMs, samples: deltas.length, timestamp: Date.now() };
  if (typeof window !== 'undefined') {
    window.__NE_TYPING_PROBE = lastTypingProbe;
  }
  return lastTypingProbe;
}

export function closePerfDiagnostics() {
  if (perfKeyHandler) {
    document.removeEventListener('keydown', perfKeyHandler);
    perfKeyHandler = null;
  }
  if (perfOverlayEl) {
    perfOverlayEl.remove();
    perfOverlayEl = null;
  }
}

function makePerfCard(label, valueText, statusKind, subText = '') {
  const card = document.createElement('div');
  card.className = 'perf-card';

  const lbl = document.createElement('div');
  lbl.className = 'cloud-item-meta';
  lbl.textContent = label;

  const val = document.createElement('div');
  val.className = `perf-val ${statusKind === 'ok' ? 'perf-ok' : statusKind === 'warn' ? 'perf-warn' : ''}`;
  val.textContent = valueText;

  card.append(lbl, val);
  if (subText) {
    const sub = document.createElement('div');
    sub.className = 'cloud-item-meta';
    sub.textContent = subText;
    card.appendChild(sub);
  }
  return card;
}

async function renderPerfBody(bodyEl) {
  const snap = await collectDiagnosticsSnapshot();
  bodyEl.replaceChildren();

  const grid = document.createElement('div');
  grid.className = 'perf-grid';

  grid.appendChild(
    makePerfCard(
      'Açılış Süresi (Boot)',
      snap.bootMs !== null ? `${snap.bootMs} ms` : 'Ölçülmedi',
      snap.bootMs !== null && snap.bootMs < 500 ? 'ok' : 'warn',
      snap.domLoadedMs !== null ? `DOM Loaded: ${snap.domLoadedMs} ms` : ''
    )
  );

  grid.appendChild(
    makePerfCard(
      'First Contentful Paint (FCP)',
      snap.fcpMs !== null ? `${snap.fcpMs} ms` : 'Tarayıcı desteklemiyor',
      snap.fcpMs !== null && snap.fcpMs < 1000 ? 'ok' : '',
      snap.heapMb !== null ? `JS Heap: ${snap.heapMb} MB` : 'Heap bilgisi kapalı'
    )
  );

  const bench = snap.lastBench;
  grid.appendChild(
    makePerfCard(
      '200 Kart Açılışı (<150 ms)',
      bench ? `${bench.syncRenderMs} ms` : 'Test edilmedi',
      bench ? (bench.syncRenderMs < 150 ? 'ok' : 'warn') : '',
      bench ? `İlk kare boyama: ${bench.paintMs} ms` : 'Aşağıdan 200 kart testini başlatın'
    )
  );

  const tp = snap.typingProbe;
  grid.appendChild(
    makePerfCard(
      'Tuş Gecikmesi (<16 ms)',
      tp ? `Ortanca ${tp.medianMs} ms` : 'Ölçülmedi',
      tp ? (tp.medianMs < 16 ? 'ok' : 'warn') : '',
      tp ? `En yüksek: ${tp.maxMs} ms (${tp.samples} kare)` : '10 kare canlı giriş ölçümü'
    )
  );

  grid.appendChild(
    makePerfCard(
      'Açılış Ağ İzolasyonu',
      `${snap.bootHeavyLibs.length} ağır SDK`,
      snap.bootHeavyLibs.length === 0 ? 'ok' : 'warn',
      snap.bootHeavyLibs.length === 0
        ? 'Firebase / JSZip / PDF.js açılışta yok'
        : snap.bootHeavyLibs.slice(0, 2).join(', ')
    )
  );

  grid.appendChild(
    makePerfCard(
      'PWA / Alt Yol Hazırlığı',
      snap.swActive ? 'SW Aktif' : 'SW Bekliyor / Kayıtlı',
      snap.swActive ? 'ok' : '',
      `${snap.entityCounts.notes} not · ${snap.entityCounts.blocks} kart · kuyruk ${snap.entityCounts.outbox}`
    )
  );

  bodyEl.appendChild(grid);

  const actions = document.createElement('div');
  actions.className = 'cloud-actions';

  const benchBtn = document.createElement('button');
  benchBtn.type = 'button';
  benchBtn.className = 'tb-btn is-active';
  benchBtn.textContent = '⚡ 200 Kart Testini Çalıştır ve Ölç';
  benchBtn.addEventListener('click', async () => {
    benchBtn.disabled = true;
    await runBenchmark200();
    await renderPerfBody(bodyEl);
  });

  const typeBtn = document.createElement('button');
  typeBtn.type = 'button';
  typeBtn.className = 'tb-btn';
  typeBtn.textContent = '⌨️ Tuş Gecikmesi Ölç (10 Kare)';
  typeBtn.addEventListener('click', async () => {
    typeBtn.disabled = true;
    await runTypingLatencyProbe();
    await renderPerfBody(bodyEl);
  });

  actions.append(benchBtn, typeBtn);
  bodyEl.appendChild(actions);

  const pathMeta = document.createElement('div');
  pathMeta.className = 'cloud-item-meta';
  pathMeta.textContent = `Sürüm: NE ${snap.version} · Konum: ${snap.originHref}`;
  bodyEl.appendChild(pathMeta);
}

export async function openPerfDiagnostics() {
  closePerfDiagnostics();

  const overlay = document.createElement('div');
  overlay.className = 'media-overlay bridge-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Performans ve Yayın Tanılaması');

  const dialog = document.createElement('div');
  dialog.className = 'cloud-dialog';

  const head = document.createElement('div');
  head.className = 'cloud-head';
  const title = document.createElement('strong');
  title.textContent = '📊 Performans & Yayın Tanılaması';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closePerfDiagnostics);
  head.append(title, closeBtn);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'cloud-body';
  dialog.append(head, bodyEl);
  overlay.appendChild(dialog);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closePerfDiagnostics();
  });

  perfKeyHandler = (e) => {
    if (e.key === 'Escape' && !isPopoverOpen()) {
      closePerfDiagnostics();
    }
  };
  document.addEventListener('keydown', perfKeyHandler);

  document.body.appendChild(overlay);
  perfOverlayEl = overlay;

  await renderPerfBody(bodyEl);
}
