let activeAnchor = null;
let listenersBound = false;

function getEl() {
  return document.getElementById('ctxPopover');
}

function bindGlobalClose() {
  if (listenersBound) return;
  listenersBound = true;
  document.addEventListener(
    'pointerdown',
    (e) => {
      const pop = getEl();
      if (!pop || !pop.classList.contains('is-open')) return;
      if (pop.contains(e.target)) return;
      if (activeAnchor && activeAnchor.contains && activeAnchor.contains(e.target)) return;
      closePopover();
    },
    { capture: true }
  );
}

function positionPopover(pop, anchorEl) {
  pop.style.left = '0px';
  pop.style.top = '0px';
  pop.classList.add('is-open');

  const pad = 12;
  const rect = anchorEl?.getBoundingClientRect
    ? anchorEl.getBoundingClientRect()
    : { left: window.innerWidth / 2 - 120, right: window.innerWidth / 2, top: 80, bottom: 100 };

  const pw = pop.offsetWidth || 268;
  const ph = pop.offsetHeight || 160;

  let left = rect.left;
  if (left + pw > window.innerWidth - pad) {
    left = rect.right - pw;
  }
  if (left < pad) left = pad;
  if (left + pw > window.innerWidth - pad) {
    left = Math.max(pad, window.innerWidth - pw - pad);
  }

  let top = rect.bottom + 8;
  if (top + ph > window.innerHeight - pad) {
    top = rect.top - ph - 8;
  }
  if (top < pad) top = pad;

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

export function isPopoverOpen() {
  return Boolean(getEl()?.classList.contains('is-open'));
}

export function closePopover() {
  const pop = getEl();
  if (!pop) return;
  pop.classList.remove('is-open');
  pop.style.width = '';
  pop.replaceChildren();
  activeAnchor = null;
}

export function openConfirm(anchorEl, { title, message, confirmText = 'Onayla', cancelText = 'İptal', danger = false, onConfirm }) {
  bindGlobalClose();
  const pop = getEl();
  if (!pop) return;
  activeAnchor = anchorEl || null;
  pop.style.width = '';
  pop.replaceChildren();

  const h = document.createElement('div');
  h.className = 'ctx-title';
  h.textContent = title || 'Onay';

  const p = document.createElement('div');
  p.className = 'ctx-msg';
  p.textContent = message || '';

  const actions = document.createElement('div');
  actions.className = 'ctx-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'tb-btn';
  cancelBtn.textContent = cancelText;
  cancelBtn.addEventListener('click', closePopover);

  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = `tb-btn ${danger ? 'is-danger' : 'is-active'}`;
  okBtn.textContent = confirmText;
  okBtn.addEventListener('click', () => {
    closePopover();
    if (typeof onConfirm === 'function') onConfirm();
  });

  actions.append(cancelBtn, okBtn);
  pop.append(h, p, actions);
  positionPopover(pop, anchorEl);
  okBtn.focus();
}

export function openPrompt(anchorEl, { title, placeholder = '', value = '', confirmText = 'Kaydet', cancelText = 'İptal', multiline = false, onSubmit }) {
  bindGlobalClose();
  const pop = getEl();
  if (!pop) return;
  activeAnchor = anchorEl || null;
  pop.style.width = multiline ? '320px' : '';
  pop.replaceChildren();

  const h = document.createElement('div');
  h.className = 'ctx-title';
  h.textContent = title || 'Düzenle';

  const input = document.createElement(multiline ? 'textarea' : 'input');
  if (!multiline) input.type = 'text';
  else input.rows = 3;
  input.className = multiline ? 'ctx-input ctx-textarea' : 'ctx-input';
  input.placeholder = placeholder;
  input.value = value;

  const actions = document.createElement('div');
  actions.className = 'ctx-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'tb-btn';
  cancelBtn.textContent = cancelText;
  cancelBtn.addEventListener('click', closePopover);

  const submit = () => {
    const val = input.value;
    closePopover();
    if (typeof onSubmit === 'function') onSubmit(val);
  };

  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'tb-btn is-active';
  okBtn.textContent = confirmText;
  okBtn.addEventListener('click', submit);

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePopover();
    }
  });

  actions.append(cancelBtn, okBtn);
  pop.append(h, input, actions);
  positionPopover(pop, anchorEl);
  input.focus();
  if (!multiline) input.select();
}

export function openCustomPopover(anchorEl, { title = '', width = 300, render }) {
  bindGlobalClose();
  const pop = getEl();
  if (!pop) return;
  activeAnchor = anchorEl || null;
  pop.style.width = width ? `${width}px` : '';
  pop.replaceChildren();

  if (title) {
    const h = document.createElement('div');
    h.className = 'ctx-title';
    h.textContent = title;
    pop.appendChild(h);
  }

  const content = document.createElement('div');
  content.className = 'ctx-custom-body';
  pop.appendChild(content);

  if (typeof render === 'function') {
    render(content, closePopover);
  }
  positionPopover(pop, anchorEl);
}

export function openMenu(anchorEl, items = []) {
  bindGlobalClose();
  const pop = getEl();
  if (!pop) return;
  activeAnchor = anchorEl || null;
  pop.replaceChildren();

  const list = document.createElement('div');
  list.className = 'ctx-menu-list';

  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ctx-menu-btn${item.danger ? ' is-danger' : ''}`;

    const labelSpan = document.createElement('span');
    labelSpan.textContent = item.label;
    btn.appendChild(labelSpan);

    if (item.hint) {
      const hintSpan = document.createElement('span');
      hintSpan.className = 'kbd';
      hintSpan.textContent = item.hint;
      btn.appendChild(hintSpan);
    }

    btn.addEventListener('click', () => {
      closePopover();
      if (typeof item.onClick === 'function') item.onClick();
    });
    list.appendChild(btn);
  }

  pop.appendChild(list);
  positionPopover(pop, anchorEl);
  list.querySelector('button')?.focus();
}

export function openNotice(anchorEl, { title, message }) {
  bindGlobalClose();
  const pop = getEl();
  if (!pop) return;
  activeAnchor = anchorEl || null;
  pop.replaceChildren();

  const h = document.createElement('div');
  h.className = 'ctx-title';
  h.textContent = title || 'Bilgi';

  const p = document.createElement('div');
  p.className = 'ctx-msg';
  p.textContent = message || '';

  const actions = document.createElement('div');
  actions.className = 'ctx-actions';

  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'tb-btn is-active';
  okBtn.textContent = 'Tamam';
  okBtn.addEventListener('click', closePopover);

  actions.appendChild(okBtn);
  pop.append(h, p, actions);
  positionPopover(pop, anchorEl);
  okBtn.focus();
}
