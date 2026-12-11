/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lps.js — the drawn lightning protection system (MW.278; DOM-free, 64-bit): the list of drawn parts and its cleaning, reading a roof out of
 * triangles (height under a point, snapping to edges and ridges, one roof face, the building outline), even spacing round an outline, a mesh
 * over a roof face, a ring round the outline, the hand-over to the rolling sphere, the down-conductor check, the table, and the plan symbols.
 * Everything here is in millimetres of the model's own axes, z up; only terminals() answers in metres, as the sphere engine takes them.
 * The one number taken from a standard (the typical distance between down conductors, per class) comes from standards.js through lightning.js.
 */
import { downConductors } from './lightning.js';
import { CLASSES } from './standards.js';

export const KINDS = ['rod', 'roofc', 'down', 'joint', 'electrode', 'ring'];
const PREFIX = { rod: 'R', roofc: 'C', down: 'D', joint: 'T', electrode: 'E', ring: 'G' };
export const MAX_ITEMS = 600, MAX_POINTS = 200;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e10 ? v : null);
const point = (p) => (Array.isArray(p) && p.length >= 3 && [0, 1, 2].every((i) => num(p[i]) !== null) ? [p[0], p[1], p[2]] : null);

export const empty = () => ({ v: 1, level: '', ground: null, items: [] });

/** Whatever was read from a file or a store → a list that can be trusted. A part that cannot be drawn is left out. */
export function clean(raw) {
  let j = raw;
  if (typeof j === 'string') { try { j = JSON.parse(j); } catch { return empty(); } }
  const out = empty();
  if (!j || typeof j !== 'object') return out;
  if (typeof j.level === 'string') out.level = j.level.slice(0, 40);
  out.ground = num(j.ground);
  const ids = new Set();
  for (const it of Array.isArray(j.items) ? j.items : []) {
    if (out.items.length >= MAX_ITEMS) break;
    if (!it || !KINDS.includes(it.kind) || !Number.isInteger(it.id) || it.id < 1 || ids.has(it.id)) continue;
    const pts = (Array.isArray(it.pts) ? it.pts.slice(0, MAX_POINTS) : []).map(point);
    const need = it.kind === 'roofc' || it.kind === 'down' ? 2 : it.kind === 'ring' ? 3 : 1;
    if (pts.length < need || pts.some((p) => !p)) continue;
    const o = { id: it.id, kind: it.kind, pts, label: String(it.label || PREFIX[it.kind] + it.id).slice(0, 12) };
    if (it.kind === 'rod') { if (!(num(it.height) > 0)) continue; o.height = it.height; }
    if (it.kind === 'electrode') { if (!(num(it.length) > 0)) continue; o.length = it.length; }
    if (Number.isInteger(it.of)) o.of = it.of;
    ids.add(o.id); out.items.push(o);
  }
  return out;
}

/** Add a part: an id and the next label of its kind. → the part, or null when the list is full. */
export function add(data, part) {
  if (data.items.length >= MAX_ITEMS) return null;
  const id = data.items.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  const n = data.items.filter((x) => x.kind === part.kind).reduce((m, x) => Math.max(m, parseInt(x.label.slice(1), 10) || 0), 0) + 1;
  const o = { ...part, id, label: PREFIX[part.kind] + n };
  data.items.push(o);
  return o;
}
/** Move a part (and the joint and electrode that belong to it) by dx, dy, dz mm. */
export function move(data, id, dx, dy, dz = 0) {
  let n = 0;
  for (const it of data.items) if (it.id === id || it.of === id) { it.pts = it.pts.map((p) => [p[0] + dx, p[1] + dy, p[2] + dz]); n++; }
  return n;
}
/** Delete a part and what belongs to it. → how many went. */
export function remove(data, id) {
  const before = data.items.length;
  data.items = data.items.filter((it) => it.id !== id && it.of !== id);
  return before - data.items.length;
}

/** A down conductor from a point at the roof edge to the ground, with (foot) a test joint and an earth electrode. */
export function addDown(data, top, ground, { foot = true, jointHeight = 500, electrode = 2500 } = {}) {
  const d = add(data, { kind: 'down', pts: [[top[0], top[1], top[2]], [top[0], top[1], ground]] });
  if (d && foot) {
    add(data, { kind: 'joint', pts: [[top[0], top[1], ground + jointHeight]], of: d.id });
    add(data, { kind: 'electrode', pts: [[top[0], top[1], ground]], length: electrode, of: d.id });
  }
  return d;
}

// ------------------------------------------------------------------------------------------------ the sphere
/** The drawn rods and roof conductors as air terminals: segments in metres, z above the ground (mm in). */
export function terminals(data, ground = 0) {
  const out = [], seg = (a, b) => out.push({ x0: a[0] / 1000, y0: a[1] / 1000, z0: (a[2] - ground) / 1000, x1: b[0] / 1000, y1: b[1] / 1000, z1: (b[2] - ground) / 1000 });
  for (const it of data.items) {
    if (it.kind === 'rod') seg(it.pts[0], [it.pts[0][0], it.pts[0][1], it.pts[0][2] + it.height]);
    else if (it.kind === 'roofc') for (let i = 0; i + 1 < it.pts.length; i++) seg(it.pts[i], it.pts[i + 1]);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the roof, out of triangles
const key = (p) => Math.round(p[0] / 2) + ',' + Math.round(p[1] / 2) + ',' + Math.round(p[2] / 2);
const edgeKey = (a, b) => { const p = key(a), q = key(b); return p < q ? p + '|' + q : q + '|' + p; };

/** model = { positions (mm), indices, wound counter-clockwise seen from outside }. → the upward faces and their edges. Faces steeper than about 70 degrees are walls. */
export function surfaces(model) {
  const P = model.positions, I = model.indices, tris = [], edges = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const p = [0, 1, 2].map((k) => { const v = I[t + k] * 3; return [P[v], P[v + 1], P[v + 2]]; });
    const [a, b, c] = p;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const L = Math.hypot(...n);
    if (!(L > 1)) continue;
    n = [n[0] / L, n[1] / L, n[2] / L];
    if (!(n[2] > 0.34)) continue;
    const tri = { p, n, area: L * n[2] / 2, z: (a[2] + b[2] + c[2]) / 3, keys: [] };
    for (let k = 0; k < 3; k++) {
      const x = p[k], y = p[(k + 1) % 3], ek = edgeKey(x, y);
      let e = edges.get(ek);
      if (!e) { e = { a: x, b: y, tris: [] }; edges.set(ek, e); }
      e.tris.push(tri); tri.keys.push(ek);
    }
    tris.push(tri);
  }
  const same = (m, n) => m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > 0.996;
  const features = [...edges.values()].filter((e) => e.tris.length === 1 || !e.tris.every((t) => same(t.n, e.tris[0].n)));
  return { tris, edges, features };
}
function zOn(tri, x, y) {
  const [a, b, c] = tri.p, d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  if (!d) return null;
  const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, w = 1 - u - v;
  return u >= -1e-6 && v >= -1e-6 && w >= -1e-6 ? u * a[2] + v * b[2] + w * c[2] : null;
}
/** The highest upward face under (x, y): { z, tri } or null. */
export function topAt(S, x, y) {
  let best = null;
  for (const tri of S.tris) { const z = zOn(tri, x, y); if (z !== null && (!best || z > best.z)) best = { z, tri }; }
  return best;
}
function onSegment(a, b, x, y) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  const u = L2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)) : 0;
  const p = [a[0] + dx * u, a[1] + dy * u, a[2] + (b[2] - a[2]) * u];
  return { p, d: Math.hypot(p[0] - x, p[1] - y), u };
}
/**
 * Snap a plan point to the roof: a corner within tol, else the nearest point of an edge or ridge within tol, else the roof straight under it.
 * Among what is within reach the highest wins (the edges of floors and wall tops below it are not the roof). → { p: [x, y, z], on } or null (no roof there).
 */
export function snap(S, x, y, tol = 300) {
  const under = topAt(S, x, y);
  const pick = (list) => {
    if (!list.length) return null;
    const zTop = list.reduce((m, c) => Math.max(m, c.p[2]), -Infinity);
    return list.filter((c) => c.p[2] > zTop - 100).sort((a, b) => a.d - b.d)[0];
  };
  const corners = [], lines = [];
  for (const e of S.features) {
    const s = onSegment(e.a, e.b, x, y);
    if (s.d > tol) continue;
    lines.push(s);
    for (const q of [e.a, e.b]) { const d = Math.hypot(q[0] - x, q[1] - y); if (d <= tol) corners.push({ p: [q[0], q[1], q[2]], d }); }
  }
  const c = pick(corners), l = pick(lines);
  const floor = under ? under.z - 100 : -Infinity;
  if (c && c.p[2] >= floor && (!l || c.p[2] >= l.p[2] - 100)) return { p: c.p, on: 'corner' };
  if (l && l.p[2] >= floor) return { p: l.p, on: 'edge' };
  return under ? { p: [x, y, under.z], on: 'face' } : null;
}

const loopArea = (l) => l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + (p[0] * q[1] - q[0] * p[1]); }, 0) / 2;
/** The boundary of a set of faces as its largest loop, counter-clockwise, points on a straight run left out. → [[x, y, z]…] or null. */
function outerLoop(tris) {
  const used = new Map();
  for (const t of tris) for (let k = 0; k < 3; k++) { const e = used.get(t.keys[k]); if (e) e.n++; else used.set(t.keys[k], { n: 1, a: t.p[k], b: t.p[(k + 1) % 3] }); }
  const from = new Map();
  for (const e of used.values()) if (e.n === 1) { const k = key(e.a); if (!from.has(k)) from.set(k, []); from.get(k).push(e); }
  let best = null, bestArea = 0;
  for (const list of from.values()) {
    while (list.length) {
      let e = list.pop();
      const loop = [e.a], start = key(e.a);
      for (let i = 0; i < 20000 && key(e.b) !== start; i++) { loop.push(e.b); const next = from.get(key(e.b)); if (!next || !next.length) break; e = next.pop(); }
      const A = Math.abs(loopArea(loop));
      if (loop.length >= 3 && A > bestArea) { best = loop; bestArea = A; }
    }
  }
  if (!best) return null;
  if (loopArea(best) < 0) best.reverse();
  const straight = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) <= 5 * Math.hypot(vx, vy, vz); };
  for (let i = 0; i < best.length && best.length > 3;) { if (straight(best[(i + best.length - 1) % best.length], best[i], best[(i + 1) % best.length])) best.splice(i, 1); else i++; }
  return best;
}
function flood(S, seed, ok) {
  const seen = new Set([seed]), todo = [seed];
  while (todo.length) {
    const t = todo.pop();
    for (const k of t.keys) for (const o of S.edges.get(k).tris) if (!seen.has(o) && ok(o)) { seen.add(o); todo.push(o); }
  }
  return [...seen];
}
/** The one roof face under (x, y): the faces joined to it in the same plane. → { loop } or null. */
export function faceAt(S, x, y) {
  const hit = topAt(S, x, y);
  if (!hit) return null;
  const n = hit.tri.n;
  const loop = outerLoop(flood(S, hit.tri, (t) => t.n[0] * n[0] + t.n[1] * n[1] + t.n[2] * n[2] > 0.996));
  return loop ? { loop } : null;
}
/**
 * The building outline: the edge of the largest roof (joined upward faces more than `above` mm over the ground, by plan area). → [[x, y, z]…] or null.
 * Several separate roofs: only the largest is taken.
 */
export function outline(S, ground = 0, above = 1500) {
  const high = (t) => t.z > ground + above, done = new Set();
  let best = null, bestArea = 0;
  for (const t of S.tris) {
    if (done.has(t) || !high(t)) continue;
    const part = flood(S, t, high);
    let A = 0;
    for (const p of part) { done.add(p); A += p.area; }
    if (A > bestArea) { best = part; bestArea = A; }
  }
  return best ? outerLoop(best) : null;
}

// ------------------------------------------------------------------------------------------------ round and over
export const perimeter = (loop) => loop.reduce((s, p, i) => { const q = loop[(i + 1) % loop.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
/** The corner the spacing starts from: the lowest y, then the lowest x. */
const startOf = (loop) => loop.reduce((b, p, i) => (p[1] < loop[b][1] - 1 || (Math.abs(p[1] - loop[b][1]) <= 1 && p[0] < loop[b][0]) ? i : b), 0);
/** n points evenly spaced round the outline (plan distance), the first at a corner. */
export function alongOutline(loop, n) {
  const L = [...loop.slice(startOf(loop)), ...loop.slice(0, startOf(loop))], P = perimeter(L), out = [];
  let i = 0, run = 0;
  for (let k = 0; k < n; k++) {
    const s = P * k / n;
    for (;;) {
      const a = L[i % L.length], b = L[(i + 1) % L.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (s > run + d && i < L.length - 1) { run += d; i++; continue; }
      const u = d > 0 ? Math.min(1, (s - run) / d) : 0;
      out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]);
      break;
    }
  }
  return out;
}
/** How many are needed so that no two are farther apart than `spacing` (never fewer than two). */
export const countFor = (loop, spacing) => Math.max(2, Math.ceil(perimeter(loop) / spacing - 1e-9));

/** Conductors over one roof face with meshes no larger than `size`, `raise` mm above it, lined up with its longest edge. → [[[x, y, z], [x, y, z]]…] */
export function meshOver(S, loop, size, raise = 100) {
  if (!(size > 100)) return [];
  let ang = 0, longest = 0;
  loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d > longest) { longest = d; ang = Math.atan2(q[1] - p[1], q[0] - p[0]); } });
  const c = Math.cos(ang), s = Math.sin(ang), R = loop.map((p) => [p[0] * c + p[1] * s, -p[0] * s + p[1] * c]), back = (u, v) => [u * c - v * s, u * s + v * c];
  const lo = [0, 1].map((k) => Math.min(...R.map((p) => p[k]))), hi = [0, 1].map((k) => Math.max(...R.map((p) => p[k]))), out = [];
  for (const k of [0, 1]) {
    const o = 1 - k, n = Math.max(1, Math.ceil((hi[k] - lo[k]) / size - 1e-9));
    if (n > 200) return [];
    for (let i = 0; i <= n; i++) {
      const at = Math.max(lo[k] + 1, Math.min(hi[k] - 1, lo[k] + (hi[k] - lo[k]) * i / n)), cuts = [];
      R.forEach((p, j) => { const q = R[(j + 1) % R.length]; if ((p[k] > at) !== (q[k] > at)) cuts.push(p[o] + (q[o] - p[o]) * (at - p[k]) / (q[k] - p[k])); });
      cuts.sort((a, b) => a - b);
      for (let j = 0; j + 1 < cuts.length; j += 2) {
        if (cuts[j + 1] - cuts[j] < 100) continue;
        const ends = [cuts[j], cuts[j + 1]].map((v, e) => {
          const inside = v + (e ? -1 : 1), uv = k === 0 ? [at, inside] : [inside, at], q = back(uv[0], uv[1]), t = topAt(S, q[0], q[1]);
          const real = back(k === 0 ? at : v, k === 0 ? v : at);
          return t ? [real[0], real[1], t.z + raise] : null;
        });
        if (ends[0] && ends[1]) out.push(ends);
      }
    }
  }
  return out;
}
/** The outline moved `d` mm outward at height z (corners mitred): a ring electrode. */
export function ringRound(loop, d, z) {
  const n = loop.length;
  const normal = (i) => { const a = loop[i], b = loop[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; };
  return loop.map((p, i) => {
    const a = normal((i + n - 1) % n), b = normal(i), k = Math.max(0.2, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * d / k, p[1] + (a[1] + b[1]) * d / k, z];
  });
}

// ------------------------------------------------------------------------------------------------ the down-conductor check
function placeOn(loop, x, y) {
  let run = 0, best = null;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]), s = onSegment(a, b, x, y);
    if (!best || s.d < best.d) best = { d: s.d, s: run + d * s.u };
    run += d;
  }
  return best;
}
/**
 * The drawn down conductors against the class: how many the outline asks for, and every gap along the outline that is longer than the class's
 * typical distance. Lengths answer in metres. `add` = how many more would put both right.
 */
export function downCheck(data, loop, cls) {
  const c = CLASSES[cls];
  if (!c || !loop) return null;
  const P = perimeter(loop), downs = data.items.filter((x) => x.kind === 'down').map((x) => ({ label: x.label, s: placeOn(loop, x.pts[0][0], x.pts[0][1]).s })).sort((a, b) => a.s - b.s);
  const gaps = downs.map((a, i) => { const b = downs[(i + 1) % downs.length]; const d = i + 1 < downs.length ? b.s - a.s : P - a.s + b.s; return { from: a.label, to: b.label, d: d / 1000 }; });
  const need = downConductors(cls, P / 1000), long = gaps.filter((g) => g.d > c.down + 1e-6);
  const largest = gaps.reduce((m, g) => Math.max(m, g.d), 0);
  const more = Math.max(need - downs.length, long.reduce((n, g) => n + Math.ceil(g.d / c.down - 1e-9) - 1, 0), 0);
  return { n: downs.length, need, perimeter: P / 1000, dist: c.down, largest: downs.length ? largest : P / 1000, long, add: more, ok: more === 0 };
}

// ------------------------------------------------------------------------------------------------ the table
const length3 = (pts, closed) => pts.reduce((s, p, i) => { if (!i && !closed) return s; const q = pts[(i + pts.length - 1) % pts.length]; return s + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }, 0);
/** One part's length in metres (a test joint has none). */
export function lengthOf(it) {
  if (it.kind === 'rod') return it.height / 1000;
  if (it.kind === 'electrode') return it.length / 1000;
  if (it.kind === 'joint') return 0;
  return length3(it.pts, it.kind === 'ring') / 1000;
}
/** → [{ kind, count, length (m) }] for the kinds that are drawn. */
export function totals(data) {
  return KINDS.map((kind) => { const list = data.items.filter((x) => x.kind === kind); return { kind, count: list.length, length: list.reduce((s, x) => s + lengthOf(x), 0) }; }).filter((r) => r.count);
}

// ------------------------------------------------------------------------------------------------ plan symbols
// Our own simple symbols, drawn as plain lines so that every plan, sheet and export shows them. Labels are strokes too (letters of the six prefixes and digits).
const GLYPHS = {
  0: [[[0, 0], [2, 0], [2, 4], [0, 4], [0, 0]]], 1: [[[0, 3], [1, 4], [1, 0]]], 2: [[[0, 4], [2, 4], [2, 2], [0, 2], [0, 0], [2, 0]]],
  3: [[[0, 4], [2, 4], [2, 0], [0, 0]], [[0, 2], [2, 2]]], 4: [[[0, 4], [0, 2], [2, 2]], [[2, 4], [2, 0]]], 5: [[[2, 4], [0, 4], [0, 2], [2, 2], [2, 0], [0, 0]]],
  6: [[[2, 4], [0, 4], [0, 0], [2, 0], [2, 2], [0, 2]]], 7: [[[0, 4], [2, 4], [1, 0]]], 8: [[[0, 0], [2, 0], [2, 4], [0, 4], [0, 0]], [[0, 2], [2, 2]]],
  9: [[[2, 2], [0, 2], [0, 4], [2, 4], [2, 0], [0, 0]]],
  R: [[[0, 0], [0, 4], [2, 4], [2, 2], [0, 2], [2, 0]]], C: [[[2, 4], [0, 4], [0, 0], [2, 0]]], D: [[[0, 0], [0, 4], [1, 4], [2, 3], [2, 1], [1, 0], [0, 0]]],
  T: [[[0, 4], [2, 4]], [[1, 4], [1, 0]]], E: [[[2, 4], [0, 4], [0, 0], [2, 0]], [[0, 2], [1.5, 2]]], G: [[[2, 4], [0, 4], [0, 0], [2, 0], [2, 2], [1, 2]]],
};
const line = (pts, closed = false) => ({ kind: 'lines', pts, closed });
function text(s, x, y, h = 250) {
  const k = h / 4, out = [];
  [...String(s)].forEach((ch, i) => { for (const run of GLYPHS[ch] || []) out.push(line(run.map(([u, v]) => [x + (i * 3 + u) * k, y + v * k]))); });
  return out;
}
const circle = (x, y, r, n = 16) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(2 * Math.PI * i / n), y + r * Math.sin(2 * Math.PI * i / n)]);
function dashed(pts, closed, dash = 400, gap = 250) {
  const out = [], n = pts.length;
  for (let i = 0; i + (closed ? 0 : 1) < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 20) continue;
    const m = Math.max(1, Math.min(400, Math.round((L + gap) / (dash + gap)))), d = m > 1 ? (L - (m - 1) * gap) / m : L, at = (s) => [a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L];
    for (let k = 0; k < m; k++) out.push(line([at(k * (d + gap)), at(k * (d + gap) + d)]));
  }
  return out;
}
/** The plan marks of the list, in the model's x and y: [{ kind: 'lines' | 'hatch', pts, closed, pattern? }]. */
export function planMarks(data) {
  const out = [];
  for (const it of data.items) {
    const [x, y] = it.pts[0];
    if (it.kind === 'rod') out.push(line(circle(x, y, 220), true), { kind: 'hatch', pts: circle(x, y, 60, 8), closed: true, pattern: 'solid' }, ...text(it.label, x + 260, y + 130));
    else if (it.kind === 'roofc' || it.kind === 'ring') {
      out.push(...dashed(it.pts, it.kind === 'ring'));
      const a = it.pts[0], b = it.pts[1];
      out.push(...text(it.label, (a[0] + b[0]) / 2 + 60, (a[1] + b[1]) / 2 + 60));
    } else if (it.kind === 'down') out.push(line([[x - 260, y - 180], [x + 260, y - 180], [x, y + 270]], true), ...text(it.label, x - 700, y - 520));
    else if (it.kind === 'joint') out.push(line([[x + 360, y - 130], [x + 620, y - 130], [x + 620, y + 130], [x + 360, y + 130]], true), ...text(it.label, x + 340, y + 220, 180));
    else if (it.kind === 'electrode') {
      const u = x + 1000;
      out.push(line([[u, y + 220], [u, y]]), line([[u - 200, y], [u + 200, y]]), line([[u - 130, y - 100], [u + 130, y - 100]]), line([[u - 60, y - 200], [u + 60, y - 200]]), ...text(it.label, u - 100, y + 280, 180));
    }
  }
  return out;
}
/** A cross at each place the sphere can touch (points in mm, model x and y), one for each half-metre square, at most `max`. */
export function touchMarks(points, max = 150) {
  const cells = new Map();
  for (let size = 500; ; size *= 1.5) {
    cells.clear();
    for (const p of points) { const k = Math.round(p[0] / size) + ',' + Math.round(p[1] / size); if (!cells.has(k)) cells.set(k, p); }
    if (cells.size <= max) break;
  }
  return [...cells.values()].flatMap(([x, y]) => [line([[x - 200, y - 200], [x + 200, y + 200]]), line([[x - 200, y + 200], [x + 200, y - 200]])]);
}
