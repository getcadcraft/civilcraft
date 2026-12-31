/* SPDX-License-Identifier: Apache-2.0 */
/**
 * revit-select.js — DOM-free selection logic from ТЗ-007 §3.7 / §5.7:
 * Tab cycling through overlapping candidates, chains of connected lines and Revit's
 * window (left→right) vs crossing (right→left) box rules.
 */

const ORDER = [
  'table', 'structure', 'pipe', 'alignment', 'feature', 'pad', 'parcel',
  'point', 'boundary', 'gis', 'water', 'river', 'area', 'mass', 'chain',
];
const orderOf = (k) => { const i = ORDER.indexOf(k); return i < 0 ? ORDER.length : i; };
const keyOf = (c) => c?.key || `${c?.kind || '?'}:${c?.id ?? c?.n ?? ''}`;

export function rankCandidates(candidates, tolPx = 10) {
  const list = (Array.isArray(candidates) ? candidates : [])
    .filter((c) => c && Number.isFinite(c.dist) && c.dist <= tolPx && !c.hidden)
    .slice();
  list.sort((a, b) => (a.dist - b.dist) || (orderOf(a.kind) - orderOf(b.kind)) || String(keyOf(a)).localeCompare(String(keyOf(b))));
  return list.map((c, i) => ({ ...c, key: keyOf(c), rank: i }));
}

export function candidateSetKey(cands) { return cands.map((c) => c.key).join('|'); }

/** Advance a Tab cycle; `state` is { key, index }. Returns { candidate, index, state }. */
export function cycleTab(state, cands, dir = 1) {
  if (!cands.length) return { candidate: null, index: -1, state: { key: '', index: -1 } };
  const key = candidateSetKey(cands);
  const start = state && state.key === key ? state.index : -1;
  const step = dir < 0 ? -1 : 1;
  const index = ((start + step) % cands.length + cands.length) % cands.length;
  return { candidate: cands[index], index, state: { key, index } };
}

/** Revit selection-set edits: Ctrl adds, Shift removes, plain click/box replaces. */
export function mergeSelection(current, keys, mode = 'replace') {
  const cur = Array.isArray(current) ? current.slice() : [];
  const add = (Array.isArray(keys) ? keys : [keys]).filter((k) => k != null && k !== '');
  if (mode === 'add') { for (const k of add) if (!cur.includes(k)) cur.push(k); return cur; }
  if (mode === 'remove') { const drop = new Set(add); return cur.filter((k) => !drop.has(k)); }
  return add.filter((k, i) => add.indexOf(k) === i);
}

export function selectionMode(e = {}) { return e.ctrl ? 'add' : e.shift ? 'remove' : 'replace'; }

/** Revit: left→right = containing window (solid), right→left = crossing window (dashed). */
export function boxMode(start, end) { return end.x >= start.x ? 'window' : 'crossing'; }

/** `bb` = {minX,minY,maxX,maxY}; `rect` = {x0,y0,x1,y1} in the same (world) units. */
export function inBox(bb, rect, mode) {
  if (!bb || !rect || !Number.isFinite(bb.minX) || !Number.isFinite(rect.x0)) return false;
  const x0 = Math.min(rect.x0, rect.x1), x1 = Math.max(rect.x0, rect.x1);
  const y0 = Math.min(rect.y0, rect.y1), y1 = Math.max(rect.y0, rect.y1);
  if (bb.maxX < x0 || bb.minX > x1 || bb.maxY < y0 || bb.minY > y1) return false;
  if (mode === 'crossing') return true;
  return bb.minX >= x0 && bb.maxX <= x1 && bb.minY >= y0 && bb.maxY <= y1;
}

/** Objects of a Revit element selection that can be translated in place (features, pads, parcels, alignments, structures). */
export function selectionObjects(state, keys) {
  const out = [];
  if (!state || !Array.isArray(keys)) return out;
  const findById = (list, id) => (Array.isArray(list) ? list.find((o) => o && String(o.id) === String(id)) : null);
  for (const key of keys) {
    const s = String(key), i = s.indexOf(':');
    if (i < 0) continue;
    const kind = s.slice(0, i), id = s.slice(i + 1);
    let obj = null;
    if (kind === 'feature') obj = findById(state.features, id);
    else if (kind === 'pad') obj = findById(state.pads, id);
    else if (kind === 'parcel') obj = findById(state.parcels, id);
    else if (kind === 'alignment') obj = findById(state.alignments, id);
    else if (kind === 'structure') obj = findById(state.network?.structures, id);
    if (obj) out.push({ key: s, kind, obj });
  }
  return out;
}

/** Translate every selected element by (dx, dy) in world units. Returns the number of moved objects. */
export function translateSelection(state, keys, dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 0;
  let n = 0;
  for (const { kind, obj } of selectionObjects(state, keys)) {
    const list = kind === 'alignment' ? obj.pis : kind === 'structure' ? [obj] : obj.pts;
    if (!Array.isArray(list)) continue;
    let moved = 0;
    for (const p of list) if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) { p.x += dx; p.y += dy; moved++; }
    if (moved) n++;
  }
  return n;
}

/** Lists in a project state that hold deletable Revit selection elements. */
const DROP_LISTS = {
  feature: (s) => s.features,
  alignment: (s) => s.alignments,
  pad: (s) => s.pads,
  parcel: (s) => s.parcels,
  ptable: (s) => s.planTables,
  table: (s) => s.planTables,
  mass: (s) => s.masses,
  swept: (s) => s.swept,
  offalign: (s) => s.offsetAlignments,
  river: (s) => s.rivers,
  catchment: (s) => s.network?.catchments,
  structure: (s) => s.network?.structures,
  pipe: (s) => s.network?.pipes,
};

export const hasDeletableRevitKeys = (keys) => (Array.isArray(keys) ? keys : []).some((k) => Object.prototype.hasOwnProperty.call(DROP_LISTS, String(k).split(':')[0]));

/**
 * Delete every supported element of a Revit selection from project state in place.
 * Returns { deleted, rest } — `rest` are keys owned by UI modules (landscape, powerlines, water, …).
 */
export function deleteSelectionKeys(state, keys) {
  let deleted = 0;
  const rest = [];
  if (!state || !Array.isArray(keys)) return { deleted, rest };
  for (const key of keys) {
    const s = String(key), i = s.indexOf(':');
    if (i < 0) continue;
    const kind = s.slice(0, i), id = s.slice(i + 1);
    const listOf = DROP_LISTS[kind];
    if (!listOf) { rest.push(s); continue; }
    const list = listOf(state);
    const j = Array.isArray(list) ? list.findIndex((o) => o && String(o.id) === String(id)) : -1;
    if (j < 0) continue;
    list.splice(j, 1);
    deleted++;
    if (kind === 'feature') {
      for (const tn of state.terrains || []) {
        tn.features = (tn.features || []).filter((x) => x !== id);
        if (tn.boundary === id) tn.boundary = null;
        tn.holes = (tn.holes || []).filter((x) => x !== id);
      }
    } else if (kind === 'alignment') {
      if (Array.isArray(state.offsetAlignments)) state.offsetAlignments = state.offsetAlignments.filter((o) => String(o.parent) !== String(id));
    } else if (kind === 'structure') {
      if (Array.isArray(state.network?.pipes)) state.network.pipes = state.network.pipes.filter((p) => p.from !== id && p['to'] !== id);
    }
  }
  return { deleted, rest };
}

/**
 * Connected chains of line-like elements sharing endpoints (within `eps`).
 * With a first element already selected, returns the partial chain between it and the hovered
 * element; the next Tab returns the whole connected component, as in Revit.
 */
export function buildChain(edges, selectedIds = [], hoveredId = null, eps = 1e-6) {
  const list = Array.isArray(edges) ? edges.filter((e) => e && e.id != null && e.a && e.b) : [];
  if (!list.length) return { full: [], partial: null };
  const nodeKey = (p) => `${Math.round(p.x / eps)}:${Math.round(p.y / eps)}`;
  const nodes = new Map();
  for (const e of list) for (const p of [e.a, e.b]) { const k = nodeKey(p); if (!nodes.has(k)) nodes.set(k, []); nodes.get(k).push(e.id); }
  const adj = new Map(list.map((e) => [e.id, new Set()]));
  for (const ids of nodes.values()) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    adj.get(ids[i])?.add(ids[j]); adj.get(ids[j])?.add(ids[i]);
  }
  const component = (start) => {
    const seen = new Set([start]), q = [start];
    for (let i = 0; i < q.length; i++) for (const n of adj.get(q[i]) || []) if (!seen.has(n)) { seen.add(n); q.push(n); }
    return list.filter((e) => seen.has(e.id)).map((e) => e.id);
  };
  if (hoveredId == null || !adj.has(hoveredId)) return { full: [], partial: null };
  const full = component(hoveredId);
  const sel = new Set(Array.isArray(selectedIds) ? selectedIds : []);
  const starts = full.filter((id) => sel.has(id));
  if (!starts.length) return { full, partial: null };
  // Shortest path between any selected element in this chain and the hovered one.
  const parent = new Map([[hoveredId, null]]), q = [hoveredId];
  let found = null;
  for (let i = 0; i < q.length && !found; i++) {
    for (const n of adj.get(q[i]) || []) if (!parent.has(n)) {
      parent.set(n, q[i]);
      if (sel.has(n)) { found = n; break; }
      q.push(n);
    }
  }
  if (!found) return { full, partial: null };
  const path = [], seen = new Set();
  for (let cur = found; cur != null && !seen.has(cur); cur = parent.get(cur)) { seen.add(cur); path.push(cur); }
  return { full, partial: path };
}
