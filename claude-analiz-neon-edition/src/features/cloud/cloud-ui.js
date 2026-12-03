import { bus } from '../../core/bus.js';
import { showToast } from '../../ui/toast.js';
import { openConfirm } from '../../ui/popover.js';
import { SUGGESTED_FIRESTORE_RULES } from '../../data/sync/firebase-client.js';
import {
  forceRefreshFromCloud,
  getCloudState,
  initCloudSync,
  signInGoogle,
  signOutGoogle
} from '../../data/sync/cloud-sync.js';
import {
  createCloudSnapshot,
  deleteCloudSnapshot,
  emptyCloudTrash,
  listCloudSnapshots,
  listCloudTrash,
  purgeCloudTrashNote,
  restoreCloudSnapshot,
  restoreCloudTrashNote
} from '../../data/sync/snapshots-trash.js';

let overlayEl = null;
let unsubState = null;
let activeTab = 'sync';
let keyHandler = null;
let bodyEl = null;
let tabsEl = null;

function formatTime(ts) {
  if (!ts) return 'Henüz yok';
  try {
    return new Date(ts).toLocaleString('tr-TR');
  } catch {
    return String(ts);
  }
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function getStatusLabel(state) {
  switch (state.status) {
    case 'synced':
      return 'Eşitlendi';
    case 'syncing':
      return 'Eşitleniyor...';
    case 'connecting':
      return 'Sunucu doğrulanıyor...';
    case 'pending':
      return `Bekleyen değişiklik (${state.pendingCount})`;
    case 'offline':
      return `Çevrimdışı (${state.pendingCount} kuyrukta)`;
    case 'rules_error':
      return 'Firestore Kuralları Engelledi';
    case 'error':
      return 'Bağlantı Hatası';
    default:
      return 'Bağlı değil';
  }
}

export function closeCloudPanel() {
  if (unsubState) {
    unsubState();
    unsubState = null;
  }
  if (keyHandler) {
    window.removeEventListener('keydown', keyHandler, true);
    keyHandler = null;
  }
  if (overlayEl) {
    overlayEl.remove();
    overlayEl = null;
  }
  bodyEl = null;
  tabsEl = null;
}

function renderTabs(state) {
  if (!tabsEl) return;
  const defs = [{ id: 'sync', label: '☁️ Eşitleme' }];
  if (state.user) {
    defs.push({ id: 'snapshots', label: '📸 Anlık Görüntüler' });
  }
  if (state.user && state.isOwner) {
    defs.push({ id: 'trash', label: '🗑 Yönetici Çöp Kutusu' });
  }

  if (!defs.some((d) => d.id === activeTab)) {
    activeTab = 'sync';
  }

  tabsEl.replaceChildren();
  for (const def of defs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cloud-tab${activeTab === def.id ? ' is-active' : ''}`;
    btn.textContent = def.label;
    btn.addEventListener('click', () => {
      activeTab = def.id;
      void renderCurrentTab();
    });
    tabsEl.appendChild(btn);
  }
}

function buildRulesWarningBox() {
  const box = document.createElement('div');
  box.className = 'cloud-rules-box';

  const title = document.createElement('strong');
  title.textContent = 'Firestore Security Rules İzni Gerekli';

  const desc = document.createElement('p');
  desc.textContent =
    'Firebase projenizdeki mevcut kurallar users/{uid}/ne_* alt koleksiyonlarına erişimi engelliyor. Firebase Console > Firestore > Rules bölümüne şu kuralı ekleyin:';

  const pre = document.createElement('pre');
  pre.className = 'cloud-rules-code';
  pre.textContent = SUGGESTED_FIRESTORE_RULES;

  const row = document.createElement('div');
  row.className = 'cloud-actions';

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'tb-btn';
  copyBtn.textContent = '📋 Kuralı Kopyala';
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(SUGGESTED_FIRESTORE_RULES);
      showToast('Firestore kuralı panoya kopyalandı.');
    } catch {
      showToast('Kural kopyalanamadı.');
    }
  });

  const retryBtn = document.createElement('button');
  retryBtn.type = 'button';
  retryBtn.className = 'tb-btn is-active';
  retryBtn.textContent = '🔄 Tekrar Dene';
  retryBtn.addEventListener('click', async () => {
    try {
      await forceRefreshFromCloud();
    } catch (err) {
      showToast(err?.message || 'Yenileme başarısız.');
    }
  });

  row.append(copyBtn, retryBtn);
  box.append(title, desc, pre, row);
  return box;
}

function renderSyncTab(state) {
  if (!bodyEl) return;
  bodyEl.replaceChildren();

  if (!state.user) {
    const empty = document.createElement('div');
    empty.className = 'cloud-user-card';

    const title = document.createElement('strong');
    title.textContent = 'Google ile Çoklu Cihaz Eşitleme (İzole NE Deposu)';

    const p = document.createElement('p');
    p.textContent =
      'Neon Edition yalnızca users/{uid}/ne_* koleksiyonlarını kullanır; orijinal Sohbet Okulu (v4.9.2) verilerinize kesinlikle dokunmaz. Görseller ne_assets altında tutulduğu için 1 MB belge sınırı notları kilitlemez.';

    const statusLine = document.createElement('div');
    statusLine.className = 'cloud-status-row';
    statusLine.textContent = `Çevrimdışı bekleyen yerel değişiklik: ${state.pendingCount}`;

    const actions = document.createElement('div');
    actions.className = 'cloud-actions';

    const signInBtn = document.createElement('button');
    signInBtn.type = 'button';
    signInBtn.className = 'tb-btn is-active';
    signInBtn.textContent = 'Google ile Giriş Yap';
    signInBtn.addEventListener('click', async () => {
      signInBtn.disabled = true;
      signInBtn.textContent = 'Bağlanıyor...';
      try {
        await signInGoogle();
      } catch (err) {
        showToast(`Giriş hatası: ${err?.message || err}`, { duration: 4200 });
      } finally {
        signInBtn.disabled = false;
        signInBtn.textContent = 'Google ile Giriş Yap';
      }
    });

    actions.appendChild(signInBtn);
    empty.append(title, p, statusLine, actions);
    bodyEl.appendChild(empty);
    return;
  }

  const card = document.createElement('div');
  card.className = 'cloud-user-card';

  const userHead = document.createElement('div');
  userHead.className = 'cloud-user-head';
  const nameEl = document.createElement('strong');
  nameEl.textContent = state.user.displayName || state.user.email || state.user.uid;
  userHead.appendChild(nameEl);

  if (state.isOwner) {
    const badge = document.createElement('span');
    badge.className = 'tree-count';
    badge.textContent = '👑 Yönetici';
    userHead.appendChild(badge);
  }

  const emailEl = document.createElement('div');
  emailEl.className = 'cloud-item-meta';
  emailEl.textContent = `${state.user.email || ''} · İzole alan: users/${state.user.uid.slice(0, 8)}…/ne_*`;

  const statusRow = document.createElement('div');
  statusRow.className = 'cloud-status-row';
  const stLbl = document.createElement('span');
  stLbl.textContent = `Durum: ${getStatusLabel(state)}`;
  const syncLbl = document.createElement('span');
  syncLbl.textContent = `Son eşitleme: ${formatTime(state.lastSyncAt)}`;
  const queueLbl = document.createElement('span');
  queueLbl.textContent = `Kuyruk: ${state.pendingCount}`;
  statusRow.append(stLbl, syncLbl, queueLbl);

  if (state.lastError && !state.rulesBlocked) {
    const errEl = document.createElement('div');
    errEl.className = 'cloud-item-meta';
    errEl.style.color = 'var(--pin-red)';
    errEl.textContent = state.lastError;
    card.append(userHead, emailEl, statusRow, errEl);
  } else {
    card.append(userHead, emailEl, statusRow);
  }

  const actions = document.createElement('div');
  actions.className = 'cloud-actions';

  const syncBtn = document.createElement('button');
  syncBtn.type = 'button';
  syncBtn.className = 'tb-btn is-active';
  syncBtn.textContent = '🔄 Şimdi Eşitle';
  syncBtn.addEventListener('click', async () => {
    syncBtn.disabled = true;
    try {
      await forceRefreshFromCloud();
      showToast('Bulut eşitleme tamamlandı.');
    } catch (err) {
      showToast(err?.message || 'Eşitleme hatası', { duration: 4000 });
    } finally {
      syncBtn.disabled = false;
    }
  });

  const signOutBtn = document.createElement('button');
  signOutBtn.type = 'button';
  signOutBtn.className = 'tb-btn';
  signOutBtn.textContent = '🚪 Çıkış Yap';
  signOutBtn.addEventListener('click', (e) => {
    openConfirm(e.currentTarget, {
      title: 'Google Hesabından Çık',
      message: 'Yerel notlarınız cihazda kalır; bu cihazdaki bulut eşitlemesi durdurulsun mu?',
      confirmText: 'Çıkış Yap',
      onConfirm: async () => {
        await signOutGoogle();
        showToast('Bulut oturumu kapatıldı.');
      }
    });
  });

  actions.append(syncBtn, signOutBtn);
  card.appendChild(actions);
  bodyEl.appendChild(card);

  if (state.rulesBlocked) {
    bodyEl.appendChild(buildRulesWarningBox());
  }
}

async function renderSnapshotsTab() {
  if (!bodyEl) return;
  bodyEl.replaceChildren();

  const createRow = document.createElement('div');
  createRow.className = 'cloud-actions';

  const labelInput = document.createElement('input');
  labelInput.type = 'text';
  labelInput.className = 'ctx-input';
  labelInput.placeholder = 'İsteğe bağlı etiket (ör. Sınav öncesi)';
  labelInput.style.flex = '1';

  const createBtn = document.createElement('button');
  createBtn.type = 'button';
  createBtn.className = 'tb-btn is-active';
  createBtn.textContent = '📸 Anlık Görüntü Al';

  createRow.append(labelInput, createBtn);

  const listWrap = document.createElement('div');
  listWrap.className = 'cloud-list';
  listWrap.textContent = 'Anlık görüntüler yükleniyor...';

  bodyEl.append(createRow, listWrap);

  const reloadList = async () => {
    try {
      const snaps = await listCloudSnapshots();
      listWrap.replaceChildren();
      if (!snaps.length) {
        const empty = document.createElement('div');
        empty.className = 'cloud-empty';
        empty.textContent = 'Henüz tarihli bulut anlık görüntüsü yok.';
        listWrap.appendChild(empty);
        return;
      }

      for (const s of snaps) {
        const item = document.createElement('div');
        item.className = 'cloud-list-item';

        const info = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = s.label || s.id;
        const meta = document.createElement('div');
        meta.className = 'cloud-item-meta';
        meta.textContent = `${formatTime(s.createdAt)} · ${s.folderCount || 0} klasör · ${s.noteCount || 0} not · ${s.blockCount || 0} kart · ${formatBytes(s.totalBytes)}`;
        info.append(title, meta);

        const acts = document.createElement('div');
        acts.className = 'cloud-item-actions';

        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'tb-btn';
        restoreBtn.textContent = '↩ Geri Yükle';
        restoreBtn.addEventListener('click', (e) => {
          openConfirm(e.currentTarget, {
            title: 'Anlık Görüntüyü Geri Yükle',
            message: `"${s.label || s.id}" içindeki notlar geri yüklenip bulutla eşitlensin mi?`,
            confirmText: 'Geri Yükle',
            onConfirm: async () => {
              try {
                await restoreCloudSnapshot(s.id);
                showToast('Anlık görüntü geri yüklendi.', { duration: 3500 });
              } catch (err) {
                showToast(err?.message || 'Geri yükleme hatası', { duration: 4000 });
              }
            }
          });
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'tb-btn is-danger';
        delBtn.textContent = '🗑';
        delBtn.title = 'Anlık görüntüyü sil';
        delBtn.addEventListener('click', (e) => {
          openConfirm(e.currentTarget, {
            title: 'Anlık Görüntüyü Sil',
            message: `"${s.label || s.id}" kalıcı olarak silinsin mi?`,
            confirmText: 'Sil',
            danger: true,
            onConfirm: async () => {
              await deleteCloudSnapshot(s.id);
              showToast('Anlık görüntü silindi.');
              await reloadList();
            }
          });
        });

        acts.append(restoreBtn, delBtn);
        item.append(info, acts);
        listWrap.appendChild(item);
      }
    } catch (err) {
      listWrap.replaceChildren();
      const errBox = document.createElement('div');
      errBox.className = 'cloud-empty';
      errBox.textContent = err?.message || 'Anlık görüntüler alınamadı.';
      listWrap.appendChild(errBox);
    }
  };

  createBtn.addEventListener('click', async () => {
    createBtn.disabled = true;
    createBtn.textContent = 'Kaydediliyor...';
    try {
      await createCloudSnapshot(labelInput.value);
      labelInput.value = '';
      showToast('Tarihli bulut anlık görüntüsü oluşturuldu.');
      await reloadList();
    } catch (err) {
      showToast(err?.message || 'Anlık görüntü alınamadı.', { duration: 4000 });
    } finally {
      createBtn.disabled = false;
      createBtn.textContent = '📸 Anlık Görüntü Al';
    }
  });

  await reloadList();
}

async function renderTrashTab() {
  if (!bodyEl) return;
  bodyEl.replaceChildren();

  const headRow = document.createElement('div');
  headRow.className = 'cloud-actions';
  const noteText = document.createElement('span');
  noteText.className = 'cloud-item-meta';
  noteText.style.flex = '1';
  noteText.textContent = 'Silinen notlar burada (ne_trash) güvenle saklanır.';

  const emptyBtn = document.createElement('button');
  emptyBtn.type = 'button';
  emptyBtn.className = 'tb-btn is-danger';
  emptyBtn.textContent = '🗑 Çöp Kutusunu Boşalt';
  headRow.append(noteText, emptyBtn);

  const listWrap = document.createElement('div');
  listWrap.className = 'cloud-list';
  listWrap.textContent = 'Çöp kutusu yükleniyor...';

  bodyEl.append(headRow, listWrap);

  const reloadTrash = async () => {
    try {
      const items = await listCloudTrash();
      listWrap.replaceChildren();
      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'cloud-empty';
        empty.textContent = 'Yönetici çöp kutusu boş.';
        listWrap.appendChild(empty);
        return;
      }

      for (const t of items) {
        const item = document.createElement('div');
        item.className = 'cloud-list-item';

        const info = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = t.title || 'Adsız Not';
        const meta = document.createElement('div');
        meta.className = 'cloud-item-meta';
        meta.textContent = `Silindi: ${formatTime(t.deletedAt)} · ${t.blockCount || 0} kart`;
        info.append(title, meta);

        const acts = document.createElement('div');
        acts.className = 'cloud-item-actions';

        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'tb-btn is-active';
        restoreBtn.textContent = '↩ Kurtar';
        restoreBtn.addEventListener('click', async () => {
          restoreBtn.disabled = true;
          try {
            const ok = await restoreCloudTrashNote(t.id);
            showToast(ok ? 'Not çöp kutusundan kurtarıldı.' : 'Not bulunamadı.');
            await reloadTrash();
          } catch (err) {
            showToast(err?.message || 'Kurtarma hatası');
          } finally {
            restoreBtn.disabled = false;
          }
        });

        const purgeBtn = document.createElement('button');
        purgeBtn.type = 'button';
        purgeBtn.className = 'tb-btn is-danger';
        purgeBtn.textContent = '✕';
        purgeBtn.title = 'Kalıcı olarak sil';
        purgeBtn.addEventListener('click', (e) => {
          openConfirm(e.currentTarget, {
            title: 'Kalıcı Olarak Sil',
            message: `"${t.title || 'Adsız Not'}" çöp kutusundan kalıcı olarak silinsin mi?`,
            confirmText: 'Kalıcı Sil',
            danger: true,
            onConfirm: async () => {
              await purgeCloudTrashNote(t.id);
              showToast('Not kalıcı olarak silindi.');
              await reloadTrash();
            }
          });
        });

        acts.append(restoreBtn, purgeBtn);
        item.append(info, acts);
        listWrap.appendChild(item);
      }
    } catch (err) {
      listWrap.replaceChildren();
      const errBox = document.createElement('div');
      errBox.className = 'cloud-empty';
      errBox.textContent = err?.message || 'Çöp kutusu okunamadı.';
      listWrap.appendChild(errBox);
    }
  };

  emptyBtn.addEventListener('click', (e) => {
    openConfirm(e.currentTarget, {
      title: 'Çöp Kutusunu Boşalt',
      message: 'Çöp kutusundaki tüm notlar kalıcı olarak silinsin mi?',
      confirmText: 'Tamamını Sil',
      danger: true,
      onConfirm: async () => {
        const count = await emptyCloudTrash();
        showToast(`${count} not kalıcı olarak silindi.`);
        await reloadTrash();
      }
    });
  });

  await reloadTrash();
}

async function renderCurrentTab() {
  const state = getCloudState();
  renderTabs(state);
  if (activeTab === 'snapshots' && state.user) {
    await renderSnapshotsTab();
  } else if (activeTab === 'trash' && state.user && state.isOwner) {
    await renderTrashTab();
  } else {
    renderSyncTab(state);
  }
}

export async function openCloudPanel(initialTab = 'sync') {
  closeCloudPanel();
  activeTab = initialTab || 'sync';

  overlayEl = document.createElement('div');
  overlayEl.className = 'media-overlay cloud-overlay';
  overlayEl.setAttribute('role', 'dialog');
  overlayEl.setAttribute('aria-modal', 'true');
  overlayEl.setAttribute('aria-label', 'Bulut v2 ve Yedekleme');
  overlayEl.addEventListener('click', (e) => {
    if (e.target === overlayEl) closeCloudPanel();
  });

  const dialog = document.createElement('div');
  dialog.className = 'cloud-dialog';

  const head = document.createElement('div');
  head.className = 'cloud-head';
  const title = document.createElement('strong');
  title.textContent = '☁️ Bulut v2 (İzole NE Deposu)';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tb-btn';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closeCloudPanel);
  head.append(title, closeBtn);

  tabsEl = document.createElement('div');
  tabsEl.className = 'cloud-tabs';

  bodyEl = document.createElement('div');
  bodyEl.className = 'cloud-body';

  dialog.append(head, tabsEl, bodyEl);
  overlayEl.appendChild(dialog);
  document.body.appendChild(overlayEl);

  keyHandler = (e) => {
    if (e.key === 'Escape') {
      if (document.getElementById('ctxPopover')?.classList.contains('is-open')) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      closeCloudPanel();
    }
  };
  window.addEventListener('keydown', keyHandler, true);

  unsubState = bus.on('cloud:state', () => {
    if (activeTab === 'sync') {
      const st = getCloudState();
      renderTabs(st);
      renderSyncTab(st);
    }
  });

  await renderCurrentTab();
  void initCloudSync({ interactive: true }).then(() => {
    if (overlayEl && activeTab === 'sync') {
      const st = getCloudState();
      renderTabs(st);
      renderSyncTab(st);
    }
  });
}
