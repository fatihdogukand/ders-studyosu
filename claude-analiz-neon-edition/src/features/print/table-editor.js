import { store } from '../../core/store.js';
import { commands } from '../../core/commands.js';
import { showToast } from '../../ui/toast.js';
import { editSession } from '../editor/session.js';
import { escapeHtml } from '../transfer/sanitize.js';

function parseExistingTable(blockHtml) {
  const doc = new DOMParser().parseFromString(blockHtml || '<p></p>', 'text/html');
  const tbl = doc.querySelector('table');
  if (!tbl) {
    return {
      hasHeader: true,
      rows: [
        ['Kavram', 'Açıklama', 'Örnek'],
        ['', '', ''],
        ['', '', '']
      ]
    };
  }
  const hasHeader = Boolean(tbl.querySelector('thead tr, th'));
  const rows = [...tbl.querySelectorAll('tr')].map((tr) =>
    [...tr.querySelectorAll('th, td')].map((cell) => (cell.textContent || '').trim())
  );
  const maxCols = Math.max(1, ...rows.map((r) => r.length));
  const normalized = rows.map((r) => {
    const copy = [...r];
    while (copy.length < maxCols) copy.push('');
    return copy;
  });
  return {
    hasHeader,
    rows: normalized.length ? normalized : [['Sütun 1', 'Sütun 2'], ['', '']]
  };
}

function buildTableHtml(rows, hasHeader) {
  if (!rows.length) return '';
  const bodyStart = hasHeader ? 1 : 0;
  const theadHtml = hasHeader
    ? `<thead><tr>${rows[0].map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>`
    : '';
  const tbodyRows = rows
    .slice(bodyStart)
    .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
    .join('');
  return `<table>${theadHtml}<tbody>${tbodyRows}</tbody></table>`;
}

export function openTableEditor(blockId) {
  const block = store.blocks.get(blockId);
  if (!block) return;

  if (editSession.getActiveBlockId() === blockId) {
    editSession.commit();
  }

  const state = parseExistingTable(store.blocks.get(blockId)?.html || block.html);

  const overlay = document.createElement('div');
  overlay.className = 'media-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Tablo Düzenleyici');

  const dialog = document.createElement('div');
  dialog.className = 'table-editor-dialog';

  const head = document.createElement('div');
  head.className = 'te-head';
  const title = document.createElement('strong');
  title.textContent = '📊 Tablo Düzenleyici';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn';
  closeBtn.textContent = '✕';
  head.append(title, closeBtn);

  const controls = document.createElement('div');
  controls.className = 'te-controls';

  const makeBtn = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tb-btn';
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  };

  const gridWrap = document.createElement('div');
  gridWrap.className = 'te-grid-wrap';

  const renderGrid = () => {
    const tbl = document.createElement('table');
    tbl.className = 'te-grid';
    state.rows.forEach((row, rIdx) => {
      const tr = document.createElement('tr');
      if (state.hasHeader && rIdx === 0) tr.className = 'is-header-row';
      row.forEach((cellVal, cIdx) => {
        const td = document.createElement(state.hasHeader && rIdx === 0 ? 'th' : 'td');
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'te-cell-input';
        inp.value = cellVal;
        inp.placeholder = state.hasHeader && rIdx === 0 ? `Başlık ${cIdx + 1}` : '...';
        inp.addEventListener('input', () => {
          state.rows[rIdx][cIdx] = inp.value;
        });
        td.appendChild(inp);
        tr.appendChild(td);
      });
      tbl.appendChild(tr);
    });
    gridWrap.replaceChildren(tbl);
  };

  controls.append(
    makeBtn('+ Satır', () => {
      const cols = state.rows[0]?.length || 2;
      state.rows.push(new Array(cols).fill(''));
      renderGrid();
    }),
    makeBtn('− Satır', () => {
      if (state.rows.length > 1) {
        state.rows.pop();
        renderGrid();
      }
    }),
    makeBtn('+ Sütun', () => {
      state.rows.forEach((r) => r.push(''));
      renderGrid();
    }),
    makeBtn('− Sütun', () => {
      if ((state.rows[0]?.length || 0) > 1) {
        state.rows.forEach((r) => r.pop());
        renderGrid();
      }
    }),
    makeBtn('Başlık Satırı Aç/Kapat', () => {
      state.hasHeader = !state.hasHeader;
      renderGrid();
    })
  );

  const foot = document.createElement('div');
  foot.className = 'te-foot';
  const cancelBtn = makeBtn('İptal', cleanup);
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'tb-btn is-active';
  saveBtn.textContent = '✓ Karta Uygula';
  saveBtn.addEventListener('click', () => {
    const freshBlock = store.blocks.get(blockId);
    if (!freshBlock) {
      cleanup();
      return;
    }
    const tableHtml = buildTableHtml(state.rows, state.hasHeader);
    const doc = new DOMParser().parseFromString(freshBlock.html || '<p></p>', 'text/html');
    const existing = doc.querySelector('table');
    const holder = document.createElement('div');
    holder.innerHTML = tableHtml;
    const newTable = holder.firstElementChild;
    if (existing && newTable) existing.replaceWith(newTable);
    else if (newTable) doc.body.appendChild(newTable);

    commands.dispatch({
      type: 'block.update',
      id: blockId,
      patch: { html: doc.body.innerHTML },
      label: 'Tablo güncellendi'
    });
    showToast('Tablo karta uygulandı.', { undoable: true });
    cleanup();
  });

  foot.append(cancelBtn, saveBtn);
  dialog.append(head, controls, gridWrap, foot);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);
  renderGrid();

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup();
    }
  };
  function cleanup() {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  }
  closeBtn.addEventListener('click', cleanup);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) cleanup();
  });
  document.addEventListener('keydown', onKey);
}
