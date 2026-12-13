/* SPDX-License-Identifier: Apache-2.0 */
/**
 * connectors.js — connectors on a block or library item, and the pull that brings two of them together (0.14 MW.447, lane 1). DOM-free.
 * CANONICAL COPY in lib/paramblock/; hosts carry byte-identical copies (node tools/paramblock/sync.mjs <host>). It imports only ./paramblock.js (valueOf).
 *
 * A connector sits in the item's own coordinates (millimetres, degrees, counter-clockwise, 0 = +X):
 *   { name, x, y, z?, dir, up?, kind, mode }
 *     dir   the way it points in plan (degrees); up (optional): true = it also points up
 *     kind  a short word (letters, digits, - _); two connectors match when the kinds are equal, or one of them is 'any'
 *     mode  'end' (faces its match, end to end: the two directions are opposite) or 'side' (sits beside it, side by side: dir runs
 *           ALONG the shared edge and is the same for both, so the second item takes the first one's turn). Match only in the same mode.
 * A placement is { x, y, rot, z? }: the item's origin in the plan, its turn (degrees), and its height when it has one.
 *
 *   cleanConnectors(raw)            → [connector] sound ones only (untrusted data); at most LIMITS.connectors
 *   connectorsOf(item)              → cleaned list of item.connectors ([] for an item without)
 *   kindsMatch(a, b) / matches(c1, c2)
 *   worldConnector(c, placement)    → { x, y, z|null, dir } in the plan
 *   pull(moving, placementOf, others, reach, taken?) → { connector, to: {item, connector}, placement, distance } | null
 *        moving { item, connectors, placement }; others [{ item, connectors, placement }]; reach in mm (0 = off); taken: Set of 'item#name' in use
 *        the nearest matching free pair within reach wins; placement is where the moving item goes so that the pair meets (and turns)
 *   joinKey / isFree / addJoin / rowOf / release / dropItem / moveRow / cleanJoins   the join list: [{ a: {item, connector}, b: {item, connector} }]
 *   resolveConnectors(raw, values)  → [connector] numbers from a definition whose x, y, z and dir may be formulas over the block's values (a Map name → number)
 *   readyConnectors(uuid)           → the connectors we give a first set of starter blocks (formulas), or null
 *   joinsToText / joinsFromText     the join list as the text a placed item keeps in the model file (and back; untrusted data)
 *   Errors are codes (the app words them): 'reach', 'kind', 'name', 'taken', 'self', 'dir'.
 */
import { valueOf } from './paramblock.js';

export const LIMITS = Object.freeze({ connectors: 24, joins: 100000, name: 40, kind: 24 });
export const MODES = ['end', 'side'];
export const DEFAULT_REACH = 350;
const NAME_RE = /^[^\u0000-\u001f\u007f]{1,40}$/;
const KIND_RE = /^[A-Za-z0-9_-]{1,24}$/;
const fin = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e9;
const RAD = Math.PI / 180;

/** Degrees folded into (-180, 180]. */
export function normDeg(d) {
  let r = d % 360;
  if (r > 180) r -= 360; else if (r <= -180) r += 360;
  return Object.is(r, -0) ? 0 : r;
}
const cosSin = (deg) => {   // exact at the quarter turns, so a turned desk meets its neighbour without a 1e-16 gap
  const q = ((deg % 360) + 360) % 360;
  if (q === 0) return [1, 0];
  if (q === 90) return [0, 1];
  if (q === 180) return [-1, 0];
  if (q === 270) return [0, -1];
  return [Math.cos(deg * RAD), Math.sin(deg * RAD)];
};
const rotate = (x, y, deg) => { const [c, s] = cosSin(deg); return [x * c - y * s, x * s + y * c]; };

export function cleanConnectors(raw) {
  const out = [], seen = new Set();
  for (const c of (Array.isArray(raw) ? raw : []).slice(0, 200)) {
    if (out.length >= LIMITS.connectors) break;
    if (!c || typeof c !== 'object' || typeof c.name !== 'string') continue;
    const name = c.name.trim();
    if (!NAME_RE.test(name) || seen.has(name.toLowerCase())) continue;
    if (!fin(c.x) || !fin(c.y) || !fin(c.dir)) continue;
    const kind = typeof c.kind === 'string' && KIND_RE.test(c.kind.trim()) ? c.kind.trim() : null;
    if (!kind) continue;
    const o = { name, x: c.x, y: c.y, dir: normDeg(c.dir), kind, mode: MODES.includes(c.mode) ? c.mode : 'end' };
    if (c.z !== undefined && c.z !== null) { if (!fin(c.z)) continue; o.z = c.z; }
    if (c.up === true) o.up = true;
    seen.add(name.toLowerCase()); out.push(o);
  }
  return out;
}
export const connectorsOf = (item) => cleanConnectors(item?.connectors);

export const kindsMatch = (a, b) => a === b || a === 'any' || b === 'any';
export const matches = (c1, c2) => c1.mode === c2.mode && kindsMatch(c1.kind, c2.kind);

export function worldConnector(c, p) {
  const [rx, ry] = rotate(c.x, c.y, p.rot || 0);
  return { x: p.x + rx, y: p.y + ry, z: fin(c.z) && fin(p.z ?? 0) ? (p.z || 0) + c.z : null, dir: normDeg(c.dir + (p.rot || 0)) };
}

/** Where item `c` (moving) must sit so that its connector `mine` meets `theirs` (placed at `tp`). Null when the modes differ. */
export function meet(mine, theirs, tp) {
  const w = worldConnector(theirs, tp);
  const rot = normDeg(mine.mode === 'end' ? w.dir + 180 - mine.dir : w.dir - mine.dir);
  const [rx, ry] = rotate(mine.x, mine.y, rot);
  const pl = { x: w.x - rx, y: w.y - ry, rot };
  if (w.z !== null && fin(mine.z)) pl.z = w.z - mine.z;   // both have a height: the item takes it
  return pl;
}

export const joinKey = (item, connector) => item + '#' + connector;
export function takenSet(joins) {
  const s = new Set();
  for (const j of joins || []) { s.add(joinKey(j.a.item, j.a.connector)); s.add(joinKey(j.b.item, j.b.connector)); }
  return s;
}
export const isFree = (joins, item, connector) => !takenSet(joins).has(joinKey(item, connector));

export function pull(moving, others, reach = DEFAULT_REACH, taken = new Set()) {
  if (!fin(reach) || reach <= 0) return null;
  const mine = cleanConnectors(moving.connectors);
  let best = null;
  for (const c of mine) {
    if (taken.has(joinKey(moving.item, c.name))) continue;
    const w = worldConnector(c, moving.placement);
    for (const o of others || []) {
      if (o.item === moving.item) continue;
      for (const t of cleanConnectors(o.connectors)) {
        if (taken.has(joinKey(o.item, t.name)) || !matches(c, t)) continue;
        const tw = worldConnector(t, o.placement), d = Math.hypot(tw.x - w.x, tw.y - w.y);
        if (d > reach || (best && d >= best.distance)) continue;
        best = { connector: c.name, to: { item: o.item, connector: t.name }, distance: d, _c: c, _t: t, _p: o.placement };
      }
    }
  }
  if (!best) return null;
  const placement = meet(best._c, best._t, best._p);
  return { connector: best.connector, to: best.to, placement, distance: best.distance };
}

/** Add a join (the pull's result): { ok, joins, error }. The list is not changed in place. */
export function addJoin(joins, item, connector, other, otherConnector) {
  if (item === other) return { ok: false, error: 'self', joins };
  const t = takenSet(joins);
  if (t.has(joinKey(item, connector)) || t.has(joinKey(other, otherConnector))) return { ok: false, error: 'taken', joins };
  return { ok: true, joins: [...joins, { a: { item, connector }, b: { item: other, connector: otherConnector } }] };
}
/** Every item joined, directly or through others, to `item` (itself first). */
export function rowOf(joins, item) {
  const seen = [item], set = new Set(seen);
  for (let i = 0; i < seen.length; i++) {
    for (const j of joins || []) {
      const n = j.a.item === seen[i] ? j.b.item : j.b.item === seen[i] ? j.a.item : null;
      if (n !== null && !set.has(n)) { set.add(n); seen.push(n); }
    }
  }
  return seen;
}
/** Release: the picked item leaves its row (its joins go); its neighbours' connectors are free again. */
export const release = (joins, item) => (joins || []).filter((j) => j.a.item !== item && j.b.item !== item);
/** Deleting an item does the same. */
export const dropItem = release;

/** Move and turn a row rigidly: `by` { dx, dy, dRot (degrees, about `about` {x,y}) }; placements { item: {x, y, rot, z?} } → the new ones. */
export function moveRow(placements, items, by, about = { x: 0, y: 0 }) {
  const out = {}, d = by.dRot || 0;
  for (const id of items) {
    const p = placements[id];
    if (!p) continue;
    const [rx, ry] = rotate(p.x - about.x, p.y - about.y, d);
    out[id] = { ...p, x: about.x + rx + (by.dx || 0), y: about.y + ry + (by.dy || 0), rot: normDeg((p.rot || 0) + d) };
  }
  return out;
}

/** Joins read from a file: those that name items present and connectors those items have; no connector twice; the rest dropped. */
export function cleanJoins(raw, connectorsByItem) {
  const out = [], t = new Set();
  for (const j of (Array.isArray(raw) ? raw : []).slice(0, LIMITS.joins)) {
    const a = j?.a, b = j?.b;
    if (!a || !b || a.item === b.item) continue;
    const ca = connectorsByItem[a.item], cb = connectorsByItem[b.item];
    if (!ca || !cb || !ca.some((c) => c.name === a.connector) || !cb.some((c) => c.name === b.connector)) continue;
    const ka = joinKey(a.item, a.connector), kb = joinKey(b.item, b.connector);
    if (t.has(ka) || t.has(kb)) continue;
    t.add(ka); t.add(kb);
    out.push({ a: { item: a.item, connector: a.connector }, b: { item: b.item, connector: b.connector } });
  }
  return out;
}

/** A definition's numbers may be formulas over the block's values (Width / 2); what has no value drops that connector. */
export function resolveConnectors(raw, values = new Map()) {
  const out = [];
  for (const c of (Array.isArray(raw) ? raw : []).slice(0, 200)) {
    if (!c || typeof c !== 'object') continue;
    const f = (v) => (typeof v === 'string' ? valueOf(v, values) : v);
    const o = { ...c, x: f(c.x), y: f(c.y), dir: f(c.dir) };
    if (c.z !== undefined && c.z !== null) o.z = f(c.z);
    out.push(o);
  }
  return cleanConnectors(out);
}

/** The starter blocks that carry connectors (our own: desks, tables, casework runs). Keyed by the block's uuid; numbers are formulas over its parameters. */
const READY = {
  // Parametric table, rectangular: both short ends
  '4d0806c2-c7f4-572a-8de5-660bc07d57a3': [
    { name: 'East', x: 'Width', y: 'Depth / 2', dir: 0, kind: 'desk', mode: 'end', z: 720 },
    { name: 'West', x: '0', y: 'Depth / 2', dir: 180, kind: 'desk', mode: 'end', z: 720 }],
  // Parametric desk, L-shaped: the free end of the desk and the end of the return (Left mirrors the desk about its middle)
  '72d29df4-ab78-51b5-9284-e75ac78f7f08': [
    { name: 'Desk end', x: 'Left * Width', y: 'Depth / 2', dir: '180 - 180 * Left', kind: 'desk', mode: 'end', z: 720 },   // i18n-ignore: connector names are stored keys of joins, and formulas
    { name: 'Return end', x: 'Width - ReturnWidth / 2 - Left * (Width - ReturnWidth)', y: '-ReturnLength', dir: '270', kind: 'desk-return', mode: 'end', z: 720 }],   // i18n-ignore: connector name (a stored key) and a formula
  // Conference table: both ends
  '27615369-5eef-5f15-b960-3da42dc6957e': [
    { name: 'East', x: 'Length', y: 'Width / 2', dir: 0, kind: 'desk', mode: 'end', z: 740 },
    { name: 'West', x: '0', y: 'Width / 2', dir: 180, kind: 'desk', mode: 'end', z: 740 }],
  // Cabinet run: both ends of the run
  'e30144c8-d424-5d01-94f6-af8957afa164': [
    { name: 'East', x: 'Units * UnitWidth', y: '-Depth / 2', dir: 0, kind: 'run', mode: 'end', z: 900 },   // i18n-ignore: a formula
    { name: 'West', x: '0', y: '-Depth / 2', dir: 180, kind: 'run', mode: 'end', z: 900 }],
};
const READY_NAMES = { 'Parametric table, rectangular': '4d0806c2-c7f4-572a-8de5-660bc07d57a3', 'Parametric desk, L-shaped': '72d29df4-ab78-51b5-9284-e75ac78f7f08',   // i18n-ignore: Library item names, lookup keys
  'Parametric conference table with chairs': '27615369-5eef-5f15-b960-3da42dc6957e', 'Parametric base cabinet run': 'e30144c8-d424-5d01-94f6-af8957afa164' };   // i18n-ignore: Library item names, lookup keys
/** The starter connectors for an item: by its uuid, or by the starter block's name (the Library gives each published copy its own uuid). Accepts a uuid text or the item. */
export function readyConnectors(item) {
  const uuid = typeof item === 'string' ? item : item?.uuid, name = typeof item === 'string' ? '' : item?.name;
  const key = typeof uuid === 'string' && Object.prototype.hasOwnProperty.call(READY, uuid) ? uuid : typeof name === 'string' && Object.prototype.hasOwnProperty.call(READY_NAMES, name) ? READY_NAMES[name] : null;
  return key ? READY[key] : null;
}
export const READY_UUIDS = Object.freeze(Object.keys(READY));

/** The join list as text: "item#name~item#name;…" is ambiguous with names, so JSON. A placed item keeps the joins it takes part in. */
export function joinsToText(joins) { return JSON.stringify((joins || []).map((j) => [j.a.item, j.a.connector, j.b.item, j.b.connector])); }
export function joinsFromText(text) {
  let raw;
  try { raw = JSON.parse(String(text || '[]')); } catch { return []; }
  const out = [];
  for (const r of (Array.isArray(raw) ? raw : []).slice(0, LIMITS.joins)) {
    if (!Array.isArray(r) || r.length !== 4 || !r.every((x) => typeof x === 'string' && x.length > 0 && x.length < 200)) continue;
    out.push({ a: { item: r[0], connector: r[1] }, b: { item: r[2], connector: r[3] } });
  }
  return out;
}
