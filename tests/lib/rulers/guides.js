/* SPDX-License-Identifier: Apache-2.0 */
/**
 * guides.js — guide lines for any drawing app (lib/rulers, VX.1). Pure data and geometry: no DOM, no app objects.
 *
 * A guide is an infinite horizontal or vertical line in a space's own coordinates (the model's drawing units, a sheet's paper units).
 * The set of all guides is one plain object that an app keeps with its drawing and saves in its file:
 *
 *   { model: [ { id, axis: 'h'|'v', at } ], sheets: { '<sheet name>': [ … ] }, locked: false, origins: { '<space>': { x, y } } }
 * (origins = where each space's rulers count zero; a space with none counts from its own 0, 0)
 *
 * Every function returns NEW data (the old object is never changed), so an app can keep the old one for undo.
 *   emptySet(), cleanSet(obj) (untrusted input → a valid set or null when empty)
 *   spaceKey(sheetName|null) → 'model' | sheet name       listOf(set, key)
 *   addGuide(set, key, axis, at) → { set, id }            moveGuide(set, id, at)        removeGuide(set, id)
 *   clearGuides(set, key?)  (no key = every space)        setLocked(set, bool)          findGuide(set, id) → { key, guide } | null
 *   hitGuide(list, p, tol) → guide | null                 snapPoints(list, p, r) → [{ kind: 'guide'|'gint', x, y, id? }]
 *   renameSheet(set, from, to)    originOf(set, key) → { x, y }    setOrigin(set, key, pt|null)
 *   toChunks(set) → [string] (a file keeps these)         fromChunks([string]) → set | null
 */
const MAX_GUIDES = 2000;
const KEY_RE = /^[^\x00-\x1f]{1,255}$/;

export const emptySet = () => ({ model: [], sheets: {}, locked: false, origins: {} });
export const spaceKey = (sheetName) => (sheetName == null || sheetName === '' ? 'model' : String(sheetName));

const cleanList = (arr) => {
  const out = [], seen = new Set();
  for (const g of Array.isArray(arr) ? arr : []) {
    if (!g || (g.axis !== 'h' && g.axis !== 'v') || !Number.isFinite(g.at) || Math.abs(g.at) > 1e15) continue;
    let id = typeof g.id === 'string' && /^g\d{1,9}$/.test(g.id) ? g.id : null;
    if (!id || seen.has(id)) id = null;
    out.push({ id, axis: g.axis, at: g.at });
    if (id) seen.add(id);
    if (out.length >= MAX_GUIDES) break;
  }
  let n = 0;
  for (const g of out) if (g.id) n = Math.max(n, +g.id.slice(1));
  for (const g of out) if (!g.id) g.id = 'g' + (++n);
  return out;
};

/** A set worth keeping from untrusted data, or null when it holds nothing (no guides and not locked). */
export function cleanSet(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const set = emptySet();
  set.model = cleanList(obj.model);
  if (obj.sheets && typeof obj.sheets === 'object') {
    for (const k of Object.keys(obj.sheets).slice(0, 500)) {
      if (!KEY_RE.test(k) || k === 'model') continue;
      const l = cleanList(obj.sheets[k]);
      if (l.length) set.sheets[k] = l;
    }
  }
  set.locked = obj.locked === true;
  if (obj.origins && typeof obj.origins === 'object') for (const k of Object.keys(obj.origins).slice(0, 500)) { const o = obj.origins[k]; if (KEY_RE.test(k) && o && Number.isFinite(o.x) && Number.isFinite(o.y) && Math.abs(o.x) < 1e15 && Math.abs(o.y) < 1e15 && (o.x || o.y)) set.origins[k] = { x: o.x, y: o.y }; }
  // ids must be unique over the whole set
  const seen = new Set(); let n = 0;
  const all = [set.model, ...Object.values(set.sheets)];
  for (const l of all) for (const g of l) n = Math.max(n, +g.id.slice(1));
  for (const l of all) for (const g of l) { if (seen.has(g.id)) g.id = 'g' + (++n); seen.add(g.id); }
  return set.model.length || Object.keys(set.sheets).length || Object.keys(set.origins).length || set.locked ? set : null;
}

const copy = (set) => ({ origins: Object.fromEntries(Object.entries(set?.origins || {}).map(([k, o]) => [k, { ...o }])), model: (set?.model || []).map((g) => ({ ...g })), sheets: Object.fromEntries(Object.entries(set?.sheets || {}).map(([k, l]) => [k, l.map((g) => ({ ...g }))])), locked: !!set?.locked });
export const listOf = (set, key) => (key === 'model' || key == null ? set?.model : set?.sheets?.[key]) || [];
const nextId = (set) => { let n = 0; for (const l of [set.model, ...Object.values(set.sheets)]) for (const g of l) n = Math.max(n, +String(g.id).slice(1) || 0); return 'g' + (n + 1); };
const listFor = (set, key) => (key === 'model' || key == null ? set.model : (set.sheets[key] ||= []));

export function addGuide(set, key, axis, at) {
  if ((axis !== 'h' && axis !== 'v') || !Number.isFinite(at)) return { set, id: null };
  const s = copy(set), l = listFor(s, key);
  if (l.length >= MAX_GUIDES) return { set, id: null };
  const id = nextId(s);
  l.push({ id, axis, at });
  return { set: s, id };
}
export function findGuide(set, id) {
  for (const [key, l] of [['model', set?.model || []], ...Object.entries(set?.sheets || {})]) { const guide = l.find((g) => g.id === id); if (guide) return { key, guide }; }
  return null;
}
export function moveGuide(set, id, at) {
  if (!Number.isFinite(at) || !findGuide(set, id)) return set;
  const s = copy(set), f = findGuide(s, id); f.guide.at = at; return s;
}
export function removeGuide(set, id) {
  if (!findGuide(set, id)) return set;
  const s = copy(set);
  s.model = s.model.filter((g) => g.id !== id);
  for (const k of Object.keys(s.sheets)) { s.sheets[k] = s.sheets[k].filter((g) => g.id !== id); if (!s.sheets[k].length) delete s.sheets[k]; }
  return s;
}
export function clearGuides(set, key) {
  const s = copy(set);
  if (key == null) { s.model = []; s.sheets = {}; } else if (key === 'model') s.model = []; else delete s.sheets[key];
  return s;
}
export function setLocked(set, locked) { const s = copy(set); s.locked = !!locked; return s; }
export function renameSheet(set, from, to) {
  if ((!set?.sheets?.[from] && !set?.origins?.[from]) || from === to) return set;
  const s = copy(set);
  if (s.sheets[from]) { s.sheets[to] = s.sheets[from]; delete s.sheets[from]; }
  if (s.origins[from]) { s.origins[to] = s.origins[from]; delete s.origins[from]; }
  return s;
}
export const originOf = (set, key) => set?.origins?.[key ?? 'model'] || { x: 0, y: 0 };
/** pt = { x, y } or null / { x: 0, y: 0 } to count from the space's own zero again. */
export function setOrigin(set, key, pt) {
  const s = copy(set), k = key ?? 'model';
  if (!pt || (!pt.x && !pt.y) || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) delete s.origins[k]; else s.origins[k] = { x: pt.x, y: pt.y };
  return s;
}

/** The guide within `tol` (world units) of point p, nearest first; null if none. */
export function hitGuide(list, p, tol) {
  let best = null, bd = tol;
  for (const g of list || []) {
    const d = Math.abs(g.axis === 'v' ? p.x - g.at : p.y - g.at);
    if (d <= bd) { best = g; bd = d; }
  }
  return best;
}

/** Snap candidates for point p within r (world units): the point on each guide, and the crossing of a horizontal and a vertical one. */
export function snapPoints(list, p, r) {
  const out = [], vs = [], hs = [];
  for (const g of list || []) {
    if (g.axis === 'v') { if (Math.abs(p.x - g.at) <= r) { out.push({ kind: 'guide', x: g.at, y: p.y, id: g.id }); } vs.push(g); }
    else { if (Math.abs(p.y - g.at) <= r) { out.push({ kind: 'guide', x: p.x, y: g.at, id: g.id }); } hs.push(g); }
  }
  for (const v of vs) for (const h of hs) if (Math.hypot(v.at - p.x, h.at - p.y) <= r) out.push({ kind: 'gint', x: v.at, y: h.at });
  return out;
}

const PAYLOAD = 'rulers-guides', CHUNK = 230, MAX_TEXT = 400_000;
const esc = (s) => s.replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
/** The set as short text pieces (a DWG / DXF file keeps text in pieces of about 230 characters), or null when it holds nothing. */
export function toChunks(set) {
  const c = cleanSet(set);
  if (!c) return null;
  const text = esc(JSON.stringify({ format: PAYLOAD, version: 1, guides: c }));
  const out = [];
  for (let i = 0; i < text.length; i += CHUNK) out.push(text.slice(i, i + CHUNK));
  return out;
}
export function fromChunks(chunks) {
  if (!Array.isArray(chunks) || !chunks.length) return null;
  const text = chunks.join('');
  if (text.length > MAX_TEXT) return null;
  try { const o = JSON.parse(text); return o && o.format === PAYLOAD && o.version === 1 ? cleanSet(o.guides) : null; } catch { return null; }
}
