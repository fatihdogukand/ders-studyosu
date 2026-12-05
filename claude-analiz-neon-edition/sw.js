const CACHE_VERSION = '1.3.1';
const CACHE_NAME = `ne-v${CACHE_VERSION}`;

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './src/main.js',
  './src/version.js',
  './src/styles/tokens.css',
  './src/styles/base.css',
  './src/styles/layout.css',
  './src/styles/components.css',
  './src/styles/print.css',
  './src/core/actions.js',
  './src/core/bus.js',
  './src/core/commands.js',
  './src/core/ids.js',
  './src/core/schedule.js',
  './src/core/store.js',
  './src/data/assets.js',
  './src/data/db.js',
  './src/data/migrate-legacy.js',
  './src/data/repo-blocks.js',
  './src/data/repo-folders.js',
  './src/data/repo-notes.js',
  './src/data/repos.js',
  './src/data/sync/outbox.js',
  './src/data/sync/firebase-client.js',
  './src/data/sync/reconcile.js',
  './src/data/sync/assets-sync.js',
  './src/data/sync/cloud-sync.js',
  './src/data/sync/snapshots-trash.js',
  './src/ui/drag.js',
  './src/ui/icons.js',
  './src/ui/popover.js',
  './src/ui/shell.js',
  './src/ui/toast.js',
  './src/features/seed.js',
  './src/features/cloud/cloud-ui.js',
  './src/features/library/library.js',
  './src/features/palette/palette.js',
  './src/features/study/study.js',
  './src/features/study/reading-tools.js',
  './src/features/study/study-extras.js',
  './src/features/selection/selection.js',
  './src/features/transfer/transfer.js',
  './src/features/transfer/sanitize.js',
  './src/features/transfer/smart-paste.js',
  './src/features/search/search-engine.js',
  './src/features/search/in-note-search.js',
  './src/features/media/image-compress.js',
  './src/features/media/lightbox.js',
  './src/features/media/cropper.js',
  './src/features/media/dictation.js',
  './src/features/media/slide-viewer.js',
  './src/features/importers/lazy-cdn.js',
  './src/features/importers/text-formats.js',
  './src/features/importers/chatgpt-import.js',
  './src/features/importers/office-formats.js',
  './src/features/importers/import-files.js',
  './src/features/importers/incoming-bridge.js',
  './src/features/importers/bookmarklet-ui.js',
  './src/features/diagnostics/perf-panel.js',
  './src/features/export/standalone.js',
  './src/features/export/export-backup.js',
  './src/features/export/word-bridge.js',
  '../word-export/config.js',
  '../word-export/sanitizer.js',
  '../word-export/math-classifier.js',
  '../word-export/humanizer.js',
  '../word-export/omml-converter.js',
  '../word-export/docx-builder.js',
  '../word-export/clipboard-exporter.js',
  '../word-export/pipeline.js',
  '../word-export/audit-gate.js',
  '../word-export/docx-auditor.js',
  '../word-export/word-studio.css',
  '../word-export/ui-modal.js',
  '../word-export/vendor/zip-esm.js',
  '../word-export/vendor/latex-to-mathml.js',
  '../word-export/vendor/mathml-to-omml.js',
  './src/features/print/a4-print.js',
  './src/features/print/table-editor.js',
  './src/features/editor/editor.js',
  './src/features/editor/html-clean.js',
  './src/features/editor/katex-lazy.js',
  './src/features/editor/rich-box-modal.js',
  './src/features/editor/session.js',
  './src/features/editor/split.js',
  './workers/search.worker.js',
  './workers/image.worker.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('ne-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(self.registration.scope)) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))
      )
  );
});
