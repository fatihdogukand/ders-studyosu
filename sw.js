const CACHE = 'sohbet-okulu-v4.15.5';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './cloud.js',
  './js/core.js',
  './js/sidebar.js',
  './js/editor.js',
  './js/card-transfer.js',
  './js/layout-print.js',
  './js/media-tools.js',
  './js/standalone-export.js',
  './js/import-export.js',
  './js/feedback.js',
  './js/shape-snap.js',
  './js/math-widgets.js',
  './js/zoom-box.js',
  './js/ink-layer.js',
  './word-export/config.js',
  './word-export/sanitizer.js',
  './word-export/math-classifier.js',
  './word-export/humanizer.js',
  './word-export/omml-converter.js',
  './word-export/docx-builder.js',
  './word-export/clipboard-exporter.js',
  './word-export/pipeline.js',
  './word-export/audit-gate.js',
  './word-export/docx-auditor.js',
  './word-export/word-studio.css',
  './word-export/ui-modal.js',
  './word-export/vendor/zip-esm.js',
  './word-export/vendor/latex-to-mathml.js',
  './word-export/vendor/mathml-to-omml.js'
];
const CDN_ASSETS = [
  'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css',
  'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js',
  'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/mhchem.min.js',
  'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(async c => {
      await c.addAll(CORE_ASSETS);
      await Promise.allSettled(CDN_ASSETS.map(url => c.add(url)));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(
        ks
          // Güncel önbellek dışındakileri ve eski Neon Edition (ne-v*) önbelleklerini temizle
          .filter(k => k !== CACHE || k.startsWith('ne-v'))
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// İnternet varken güncel kodu çek, çevrimdışıysa önbellekten sun (yalnızca GET istekleri önbelleklenir)
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith('http')) return;

  e.respondWith(
    fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) {
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(req, clone)).catch(() => {});
      }
      return res;
    }).catch(() =>
      caches.match(req).then(cached => {
        if (cached) return cached;
        if (req.mode === 'navigate') return caches.match('./index.html');
        return new Response('', { status: 504, statusText: 'Offline' });
      })
    )
  );
});
