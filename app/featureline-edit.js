/* SPDX-License-Identifier: Apache-2.0 */
/**
 * featureline-edit.js — trim, extend, break, join and reverse for feature lines (0.12 SU.2115, suggestion #2115).
 * No DOM; the Node test drives it (bin/test-civilcraft-terrains.mjs). Lines and arcs are met exactly (line × line, line ×
 * circle, circle × circle in 64-bit); nothing is worked out on the arcs' drawn pieces.
 *
 *   crossings(f, g) → [{ s (station along f), i, u, x, y, z (f's elevation there), zg (g's) }]   in station order
 *   reverseFeature(f) → f'                     the same line run the other way (arcs keep their shape)
 *   breakFeature(f, s) → [f1, f2] | [f1] | null   an open line in two at station s; a closed line opened there
 *   trimFeature(f, cutter, pick) → { parts: [f…], problem }   the stretch of f under `pick` {x, y}, between the places
 *       where `cutter` crosses f (or from a crossing to f's end), is taken away: one part, or two when it was in the middle
 *   extendFeature(f, boundary, pick) → { f, problem, by }   the end of f nearer `pick` is carried on (a straight end
 *       straight on, an arc round its own circle) until it meets `boundary`; the elevation carries on at the end's grade
 *   joinFeatures(f, g, tol = 1e-3) → { f, gap, dz, problem }   two open lines made one: the nearest pair of ends is
 *       joined (g reversed when needed); ends within `tol` become one vertex, else a straight segment bridges the gap
 *   flattenElevations(f, { to, from, upTo }) → f'    a stretch of vertices at one height
 *   addElevationPoint(f, station) → { f, v, problem }   a marked height-only vertex on the line
 *   problem: null | 'none' (the lines do not cross / nothing to meet) | 'closed' | 'same' | 'short'
 */

import { arcOf, okBulge, segments, stations, insertVertex, nearestOnFeature, pointOnSeg } from './featureline.js';

const EPS = 1e-9, LEN = 1e-6, TAU = Math.PI * 2;
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const own = (f, pts, extra = {}) => { const { shared, link, ...rest } = f; return { ...rest, ...extra, pts }; };

/** How far round an arc (0…1) the point (x, y) of its circle lies, or null when it is off the arc. */
function arcFrac(A, x, y) {
  let sw = ((Math.atan2(y - A.cy, x - A.cx) - A.a0) * Math.sign(A.sweep)) % TAU;
  if (sw < 0) sw += TAU;
  const S = Math.abs(A.sweep);
  if (sw > S + 1e-9) { if (TAU - sw < 1e-9) sw = 0; else return null; }
  return Math.min(1, sw / S);
}
/** A line (through p, direction d, any length) against a circle: the parameters t along d. */
function lineCircle(p, d, c, r) {
  const fx = p.x - c.x, fy = p.y - c.y, a = d.x * d.x + d.y * d.y, b = 2 * (fx * d.x + fy * d.y), q = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * a * q;
  if (a < 1e-24) return [];
  if (disc < 0) { if (disc > -1e-9 * Math.max(1, b * b)) disc = 0; else return []; }
  const sq = Math.sqrt(disc);
  return disc === 0 ? [-b / (2 * a)] : [(-b - sq) / (2 * a), (-b + sq) / (2 * a)];
}
/** Two circles: their crossing points. */
function circleCircle(c0, r0, c1, r1) {
  const dx = c1.x - c0.x, dy = c1.y - c0.y, d = Math.hypot(dx, dy);
  if (d < 1e-12 || d > r0 + r1 + 1e-9 || d < Math.abs(r0 - r1) - 1e-9) return [];
  const along = (r0 * r0 - r1 * r1 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r0 * r0 - along * along));
  const mx = c0.x + (along * dx) / d, my = c0.y + (along * dy) / d;
  return (h < 1e-9 ? [0] : [-1, 1]).map((s) => ({ x: mx - (s * h * dy) / d, y: my + (s * h * dx) / d }));
}
/** Where two segments meet: [{ u, v (fractions along each, by length), x, y }]. A segment = { a, b, arc }. */
function meet(S, T) {
  const out = [], inside = (w) => w >= -EPS && w <= 1 + EPS, cl = (w) => Math.min(1, Math.max(0, w));
  if (!S.arc && !T.arc) {
    const dx = S.b.x - S.a.x, dy = S.b.y - S.a.y, ex = T.b.x - T.a.x, ey = T.b.y - T.a.y, den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-15) return out;
    const wx = T.a.x - S.a.x, wy = T.a.y - S.a.y, u = (wx * ey - wy * ex) / den, v = (wx * dy - wy * dx) / den;
    if (inside(u) && inside(v)) out.push({ u: cl(u), v: cl(v), x: S.a.x + cl(u) * dx, y: S.a.y + cl(u) * dy });
    return out;
  }
  if (!S.arc || !T.arc) {
    const L = S.arc ? T : S, A = S.arc ? S.arc : T.arc, d = { x: L.b.x - L.a.x, y: L.b.y - L.a.y };
    for (const w of lineCircle(L.a, d, { x: A.cx, y: A.cy }, A.r)) {
      if (!inside(w)) continue;
      const x = L.a.x + cl(w) * d.x, y = L.a.y + cl(w) * d.y, q = arcFrac(A, x, y);
      if (q !== null) out.push(S.arc ? { u: q, v: cl(w), x, y } : { u: cl(w), v: q, x, y });
    }
    return out;
  }
  for (const p of circleCircle({ x: S.arc.cx, y: S.arc.cy }, S.arc.r, { x: T.arc.cx, y: T.arc.cy }, T.arc.r)) {
    const u = arcFrac(S.arc, p.x, p.y), v = arcFrac(T.arc, p.x, p.y);
    if (u !== null && v !== null) out.push({ u, v, x: p.x, y: p.y });
  }
  return out;
}
const segsOf = (f) => segments(f).filter((s) => s.len > LEN).map((s) => ({ ...s, a: f.pts[s.i], b: f.pts[s.j] }));

/** Every place line g crosses or touches line f, in order along f. */
export function crossings(f, g) {
  const out = [], st = stations(f);
  if (!f?.pts?.length || !g?.pts?.length) return out;
  const G = segsOf(g);
  for (const S of segsOf(f)) for (const T of G) for (const m of meet(S, T)) {
    out.push({ s: st[S.i] + m.u * S.len, i: S.i, u: m.u, x: m.x, y: m.y, z: S.a.z + S.dz * m.u, zg: T.a.z + T.dz * m.v });
  }
  out.sort((p, q) => p.s - q.s);
  return out.filter((c, k) => !k || c.s - out[k - 1].s > LEN);   // a crossing at a shared vertex is found twice
}

export function reverseFeature(f) {
  const P = f.pts, n = P.length, bare = (p) => { const { b, ...q } = p; return q; };
  if (n < 2) return f;
  const idx = f.closed ? [0, ...Array.from({ length: n - 1 }, (_, k) => n - 1 - k)] : Array.from({ length: n }, (_, k) => n - 1 - k);
  const pts = idx.map((v, k) => {
    const q = bare(P[v]);
    const from = f.closed ? idx[(k + 1) % n] : k < n - 1 ? idx[k + 1] : -1;   // the old segment that starts there is the new one run backwards
    const b = from >= 0 ? okBulge(P[from].b) : 0;
    if (b) q.b = -b;
    return q;
  });
  return { ...f, pts };
}

/** A vertex at station s (a new one put on the line, or the vertex already there): { f, v } | null. */
function vertexAt(f, s) {
  const st = stations(f), sg = segments(f), n = f.pts.length;
  if (!(s >= -LEN) || !(s <= st[st.length - 1] + LEN)) return null;
  for (let i = 0; i < sg.length; i++) {
    if (s > st[i + 1] + LEN && i < sg.length - 1) continue;
    const w = s - st[i];
    if (w < LEN) return { f, v: sg[i].i };
    if (sg[i].len - w < LEN) return { f, v: sg[i].j % n === 0 && f.closed ? 0 : sg[i].j };
    const g = insertVertex(f, i, w / sg[i].len);
    return g === f ? null : { f: g, v: i + 1 };
  }
  return null;
}
/** The stretch of an OPEN line from station s0 to s1. */
function subLine(f, s0, s1) {
  const hi = vertexAt(f, s1);
  if (!hi) return null;
  const lo = vertexAt(hi.f, s0);
  if (!lo) return null;
  const v1 = hi.v + (lo.f.pts.length - hi.f.pts.length);
  if (v1 - lo.v < 1) return null;
  const pts = lo.f.pts.slice(lo.v, v1 + 1).map((p) => ({ ...p }));
  delete pts[pts.length - 1].b;
  return pts;
}
/** A CLOSED line opened at station s: it starts and ends there. */
function openAt(f, s) {
  const at = vertexAt(f, s);
  if (!at) return null;
  const P = at.f.pts, n = P.length;
  const pts = Array.from({ length: n }, (_, k) => ({ ...P[(at.v + k) % n] }));
  const { b, ...end } = pts[0];
  pts.push(end);
  return pts;
}

export function breakFeature(f, s) {
  const L = stations(f).pop();
  if (f.closed) { const pts = openAt(f, ((s % L) + L) % L); return pts ? [{ ...f, pts, closed: false }] : null; }
  if (!(s > LEN) || !(s < L - LEN)) return null;
  const a = subLine(f, 0, s), b = subLine(f, s, L);
  return a && b ? [{ ...f, pts: a }, own(f, b, { id: null })] : null;
}

export function trimFeature(f, cutter, pick) {
  if (!f || !cutter || f === cutter) return { parts: [], problem: 'same' };
  const X = crossings(f, cutter), h = nearestOnFeature(f, pick.x, pick.y), st = stations(f), L = st[st.length - 1];
  if (!X.length || !h) return { parts: [], problem: 'none' };
  const s = st[h.i] + h.u * segments(f)[h.i].len;
  if (f.closed) {
    if (X.length < 2) return { parts: [], problem: 'none' };
    // the picked stretch lies between two crossings going round; what is kept runs from the later one round to the earlier
    let j = X.findIndex((c) => c.s > s);
    if (j < 0) j = 0;
    const to = X[(j - 1 + X.length) % X.length].s, from = X[j].s;
    const open = openAt(f, from);
    if (!open) return { parts: [], problem: 'short' };
    const g = { ...f, pts: open, closed: false }, keep = (((to - from) % L) + L) % L;
    const pts = subLine(g, 0, keep);
    return pts ? { parts: [{ ...f, pts, closed: false }], problem: null } : { parts: [], problem: 'short' };
  }
  const before = X.filter((c) => c.s <= s), after = X.filter((c) => c.s > s);
  const parts = [];
  if (before.length) { const pts = before[before.length - 1].s > LEN ? subLine(f, 0, before[before.length - 1].s) : null; if (pts) parts.push(pts); }
  if (after.length) { const pts = after[0].s < L - LEN ? subLine(f, after[0].s, L) : null; if (pts) parts.push(pts); }
  if (!parts.length) return { parts: [], problem: 'short' };
  return { parts: parts.map((pts, k) => (k ? own(f, pts, { id: null }) : { ...f, pts })), problem: null };
}

/** The end of f nearer `pick` carried on to meet `boundary`. */
export function extendFeature(f, boundary, pick) {
  if (!f || !boundary || f === boundary) return { f: null, problem: 'same' };
  if (f.closed) return { f: null, problem: 'closed' };
  const n = f.pts.length, atStart = dist(pick, f.pts[0]) < dist(pick, f.pts[n - 1]);
  const g = atStart ? reverseFeature(f) : f, P = g.pts, sg = segments(g), last = sg[sg.length - 1];
  if (!last || !(last.len > LEN)) return { f: null, problem: 'short' };
  const E = P[n - 1], A0 = P[n - 2], B = segsOf(boundary);
  let best = null;
  if (!last.arc) {
    const d = { x: (E.x - A0.x) / last.len, y: (E.y - A0.y) / last.len };
    for (const T of B) {
      const hits = [];
      if (!T.arc) {
        const ex = T.b.x - T.a.x, ey = T.b.y - T.a.y, den = d.x * ey - d.y * ex;
        if (Math.abs(den) < 1e-15) continue;
        const wx = T.a.x - E.x, wy = T.a.y - E.y, t = (wx * ey - wy * ex) / den, v = (wx * d.y - wy * d.x) / den;
        if (v >= -EPS && v <= 1 + EPS) hits.push(t);
      } else for (const t of lineCircle(E, d, { x: T.arc.cx, y: T.arc.cy }, T.arc.r)) if (arcFrac(T.arc, E.x + t * d.x, E.y + t * d.y) !== null) hits.push(t);
      for (const t of hits) if (t > LEN && (!best || t < best.by)) best = { by: t, x: E.x + t * d.x, y: E.y + t * d.y };
    }
    if (!best) return { f: null, problem: 'none' };
    const pts = P.map((p) => ({ ...p }));
    pts[n - 1] = { ...pts[n - 1], x: best.x, y: best.y, z: E.z + (last.grade || 0) * best.by };
    const out = { ...g, pts };
    return { f: atStart ? reverseFeature(out) : out, problem: null, by: best.by };
  }
  const A = last.arc, sgn = Math.sign(A.sweep), room = TAU - Math.abs(A.sweep) - 1e-6, endAng = A.a0 + A.sweep;
  for (const T of B) {
    const pts = T.arc ? circleCircle({ x: A.cx, y: A.cy }, A.r, { x: T.arc.cx, y: T.arc.cy }, T.arc.r).filter((p) => arcFrac(T.arc, p.x, p.y) !== null)
      : lineCircle(T.a, { x: T.b.x - T.a.x, y: T.b.y - T.a.y }, { x: A.cx, y: A.cy }, A.r).filter((w) => w >= -EPS && w <= 1 + EPS).map((w) => ({ x: T.a.x + w * (T.b.x - T.a.x), y: T.a.y + w * (T.b.y - T.a.y) }));
    for (const p of pts) {
      let turn = ((Math.atan2(p.y - A.cy, p.x - A.cx) - endAng) * sgn) % TAU;
      if (turn < 0) turn += TAU;
      if (turn * A.r > LEN && turn < room && (!best || turn < best.turn)) best = { turn, x: p.x, y: p.y, by: turn * A.r };
    }
  }
  if (!best) return { f: null, problem: 'none' };
  const pts = P.map((p) => ({ ...p }));
  pts[n - 2] = { ...pts[n - 2], b: Math.tan((A.sweep + sgn * best.turn) / 4) };
  pts[n - 1] = { ...pts[n - 1], x: best.x, y: best.y, z: E.z + (last.grade || 0) * best.by };
  const out = { ...g, pts };
  return { f: atStart ? reverseFeature(out) : out, problem: null, by: best.by };
}

export function joinFeatures(f, g, tol = 1e-3) {
  if (!f || !g || f === g || (f.id && f.id === g.id)) return { f: null, problem: 'same' };
  if (f.closed || g.closed) return { f: null, problem: 'closed' };
  const f0 = f.pts[0], f1 = f.pts[f.pts.length - 1], g0 = g.pts[0], g1 = g.pts[g.pts.length - 1];
  const opts = [[dist(f1, g0), false, false], [dist(f1, g1), false, true], [dist(f0, g0), true, false], [dist(f0, g1), true, true]].sort((a, b) => a[0] - b[0])[0];
  const A = opts[1] ? reverseFeature(f) : f, B = opts[2] ? reverseFeature(g) : g, gap = opts[0];
  const a = A.pts.map((p) => ({ ...p })), b = B.pts.map((p) => ({ ...p })), end = a[a.length - 1], dz = b[0].z - end.z;
  if (gap <= tol) { if (b[0].b) end.b = b[0].b; b.shift(); }
  if (a.length + b.length < 2) return { f: null, problem: 'short' };
  return { f: { ...f, pts: [...a, ...b], closed: false }, gap, dz, problem: null };
}

// ---- whole-line elevations and a typed elevation point ----
/** The vertices from `from` to `upTo` (indexes; all of them when left out) set to one height: `to` = a number, 'first'
 *  (the height of the first vertex of the stretch), 'lowest' or 'highest' (of the stretch). Plan shape unchanged.
 *  The same line when nothing changes. */
export function flattenElevations(f, { to, from = 0, upTo = f.pts.length - 1 } = {}) {
  const n = f.pts.length;
  if (!Number.isInteger(from) || !Number.isInteger(upTo)) return f;
  const i = Math.max(0, Math.min(from, upTo)), j = Math.min(n - 1, Math.max(from, upTo));
  const zs = f.pts.slice(i, j + 1).map((p) => p.z);
  if (!zs.length) return f;
  const z = to === 'first' ? zs[0] : to === 'lowest' ? Math.min(...zs) : to === 'highest' ? Math.max(...zs) : to;
  if (typeof z !== 'number' || !Number.isFinite(z) || Math.abs(z) >= 1e6 || zs.every((v) => v === z)) return f;
  return { ...f, pts: f.pts.map((p, k) => (k >= i && k <= j ? { ...p, z } : p)) };
}

/** An elevation point at `station` (plan distance along the line, arcs by their true length): a vertex on the line, at
 *  the height the line has there, marked `ep`. → { f, v (its index), problem: null | 'range' | 'vertex' | 'full' } */
export function addElevationPoint(f, station) {
  const st = stations(f), L = st[st.length - 1];
  if (!(station > LEN) || !(station < L - LEN)) return { f: null, v: -1, problem: 'range' };
  if (st.some((s) => Math.abs(s - station) <= LEN)) return { f: null, v: -1, problem: 'vertex' };
  const sg = segments(f);
  let i = 0;
  while (i < sg.length - 1 && station > st[i + 1]) i++;
  const g = insertVertex(f, i, (station - st[i]) / sg[i].len);
  if (g === f) return { f: null, v: -1, problem: 'full' };
  g.pts[i + 1] = { ...g.pts[i + 1], ep: true };
  return { f: g, v: i + 1, problem: null };
}

export { arcOf, pointOnSeg };
