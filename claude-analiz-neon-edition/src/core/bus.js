const target = new EventTarget();

export const bus = {
  emit(type, detail = {}) {
    target.dispatchEvent(new CustomEvent(type, { detail }));
  },
  on(type, handler) {
    const listener = (e) => handler(e.detail, e);
    target.addEventListener(type, listener);
    return () => target.removeEventListener(type, listener);
  },
  once(type, handler) {
    const listener = (e) => handler(e.detail, e);
    target.addEventListener(type, listener, { once: true });
  }
};
