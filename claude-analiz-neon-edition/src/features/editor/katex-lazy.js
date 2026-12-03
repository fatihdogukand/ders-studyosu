let observer = null;

function hashString(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function runKatex(el) {
  if (!el || typeof window.renderMathInElement !== 'function') return;
  try {
    window.renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '\\[', right: '\\]', display: true },
        { left: '\\(', right: '\\)', display: false },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false,
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code']
    });
  } catch (err) {
    console.warn('[NE] KaTeX işleme uyarısı:', err);
  }
}

export function renderMathNow(cardEl, force = false) {
  if (!cardEl) return;
  const bodyEl = cardEl.querySelector('.card-body');
  if (!bodyEl || bodyEl.isContentEditable) return;

  const extraEls = cardEl.querySelectorAll('.premise-box, .sidenote-box');
  const key = hashString(
    bodyEl.innerHTML + [...extraEls].map((n) => n.innerHTML).join('')
  );

  if (!force && cardEl.dataset.mathHash === key) return;

  runKatex(bodyEl);
  extraEls.forEach((n) => runKatex(n));
  cardEl.dataset.mathHash = key;
}

function ensureObserver() {
  if (observer || typeof IntersectionObserver === 'undefined') return observer;
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const cardEl = entry.target;
        observer.unobserve(cardEl);
        renderMathNow(cardEl);
      }
    },
    { rootMargin: '400px 0px' }
  );
  return observer;
}

export function observeMath(cardEl) {
  if (!cardEl) return;
  if (typeof window.renderMathInElement !== 'function') {
    window.addEventListener('load', () => renderMathNow(cardEl), { once: true });
  }
  const obs = ensureObserver();
  if (obs) {
    obs.observe(cardEl);
  } else {
    renderMathNow(cardEl);
  }
}

export function resetMathObserver() {
  if (observer) observer.disconnect();
}
