const loadedScripts = new Map();

function loadScriptOnce(url, checkFn) {
  if (typeof checkFn === 'function') {
    const existing = checkFn();
    if (existing) return Promise.resolve(existing);
  }
  if (loadedScripts.has(url)) return loadedScripts.get(url);

  const p = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.addEventListener('load', () => {
      const lib = typeof checkFn === 'function' ? checkFn() : true;
      if (lib) resolve(lib);
      else reject(new Error(`Kütüphane başlatılamadı: ${url}`));
    });
    script.addEventListener('error', () => {
      loadedScripts.delete(url);
      reject(new Error(`Ağ üzerinden kütüphane yüklenemedi: ${url}`));
    });
    document.head.appendChild(script);
  });

  loadedScripts.set(url, p);
  return p;
}

export function loadJSZip() {
  return loadScriptOnce(
    'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
    () => window.JSZip
  );
}

export function loadMammoth() {
  return loadScriptOnce(
    'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js',
    () => window.mammoth
  );
}

export async function loadPdfJs() {
  const lib = await loadScriptOnce(
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
    () => window.pdfjsLib
  );
  if (lib?.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
    lib.GlobalWorkerOptions.workerSrc =
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  }
  return lib;
}
