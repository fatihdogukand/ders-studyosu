import { dehydrateAssetsInHtml } from '../assets.js';
import { unwrapTemporarySearchMarks } from '../../features/editor/html-clean.js';

export const SEED_FOLDER_IDS = new Set(['fld_fizik2', 'fld_elektro', 'fld_kimya']);

function cleanTransientHtml(html = '') {
  if (!html) return '';
  let out = String(html);
  if (out.includes('search-hit')) {
    const doc = new DOMParser().parseFromString(out, 'text/html');
    unwrapTemporarySearchMarks(doc.body);
    out = doc.body.innerHTML;
  }
  return dehydrateAssetsInHtml(out);
}

export function stripUndefinedDeep(val) {
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefinedDeep(item)).filter((item) => item !== undefined);
  }
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out;
  }
  return val;
}

export function isSeedOnlyStore(store) {
  let activeCount = 0;
  for (const n of store.notes.values()) {
    if (n.deletedAt) continue;
    activeCount += 1;
    if (!n.isSeed) return false;
  }
  return true;
}

export function reconcileEntity(local, remote, { preserveLocalCollapsed = false } = {}) {
  if (!remote || !remote.id) return { winner: 'local', value: local };
  if (!local) {
    const next = { ...remote };
    if (preserveLocalCollapsed) next.collapsedLocal = Boolean(remote.collapsedLocal);
    return { winner: 'remote', value: next };
  }

  const localTs = Number(local.updatedAt || 0);
  const remoteTs = Number(remote.updatedAt || 0);

  if (remoteTs > localTs) {
    const next = { ...local, ...remote };
    if (preserveLocalCollapsed) next.collapsedLocal = Boolean(local.collapsedLocal);
    return { winner: 'remote', value: next };
  }

  if (remoteTs === localTs) {
    const remoteDeleted = Boolean(remote.deletedAt);
    const localDeleted = Boolean(local.deletedAt);
    if (remoteDeleted && !localDeleted) {
      const next = { ...local, ...remote };
      if (preserveLocalCollapsed) next.collapsedLocal = Boolean(local.collapsedLocal);
      return { winner: 'remote', value: next };
    }
    if (localDeleted && !remoteDeleted) {
      return { winner: 'local', value: local };
    }
    return { winner: 'same', value: local };
  }

  return { winner: 'local', value: local };
}

export function repairFolderHierarchy(store) {
  const repaired = [];
  const folders = [...store.folders.values()];

  for (const folder of folders) {
    if (!folder || folder.deletedAt || !folder.parentId) continue;
    const parent = store.folders.get(folder.parentId);
    let invalid = !parent || Boolean(parent.deletedAt) || parent.id === folder.id;

    if (!invalid) {
      const visited = new Set([folder.id]);
      let cur = parent;
      let guard = 0;
      while (cur && guard < 40) {
        if (visited.has(cur.id)) {
          invalid = true;
          break;
        }
        visited.add(cur.id);
        cur = cur.parentId ? store.folders.get(cur.parentId) : null;
        guard += 1;
      }
    }

    if (invalid) {
      const next = { ...folder, parentId: null, updatedAt: Date.now() };
      store.putFolder(next);
      repaired.push(next);
    }
  }

  return repaired;
}

export function serializeFolderForCloud(folder) {
  return stripUndefinedDeep({
    id: folder.id,
    name: folder.name || 'Adsız Klasör',
    parentId: folder.parentId || null,
    order: folder.order || 'b00011',
    pinned: Boolean(folder.pinned),
    updatedAt: Number(folder.updatedAt || Date.now()),
    deletedAt: folder.deletedAt ?? null
  });
}

export function serializeNoteForCloud(note) {
  return stripUndefinedDeep({
    id: note.id,
    folderId: note.folderId ?? null,
    title: note.title || 'Adsız Not',
    order: note.order || 'b00011',
    pinned: Boolean(note.pinned),
    tags: Array.isArray(note.tags) ? [...note.tags] : [],
    progressBlockId: note.progressBlockId || null,
    progressRatio: Number(note.progressRatio || 0),
    isQuickNote: Boolean(note.isQuickNote),
    isSeed: false,
    updatedAt: Number(note.updatedAt || Date.now()),
    deletedAt: note.deletedAt ?? null
  });
}

export function serializeBlockForCloud(block) {
  const cleanHtml = cleanTransientHtml(block.html ?? '<p></p>') || '<p></p>';
  const cleanPremise = cleanTransientHtml(block.premise ?? '');
  const cleanSideNote = cleanTransientHtml(block.sideNote ?? '');

  const payload = {
    id: block.id,
    noteId: block.noteId,
    order: block.order || 'b00011',
    kind: block.kind || 'card',
    html: cleanHtml,
    pins: Array.isArray(block.pins) ? [...block.pins] : [],
    premise: cleanPremise,
    sideNote: cleanSideNote,
    pageBreak: Boolean(block.pageBreak),
    passed: Boolean(block.passed),
    updatedAt: Number(block.updatedAt || Date.now()),
    deletedAt: block.deletedAt ?? null
  };

  if (Array.isArray(block.premises)) {
    payload.premises = block.premises.map((p) => ({
      ...p,
      html: cleanTransientHtml(p?.html || '')
    }));
  }
  if (Array.isArray(block.sideNotes)) {
    payload.sideNotes = block.sideNotes.map((s) => ({
      ...s,
      html: cleanTransientHtml(s?.html || '')
    }));
  }

  return stripUndefinedDeep(payload);
}
