/* SPDX-License-Identifier: Apache-2.0 */
/**
 * route.js — the shortest way for a wire or a bundle through a set of boxes (0.12 EC.3.2). DOM-free, mm, 64-bit numbers.
 *
 * Method: every box is made `r` larger on all sides (r = the bundle's radius + the clearance kept to the model); the bundle's centre line then only has to avoid the
 * enlarged boxes. A grid search (26 neighbours, A*) finds which way round the obstacles; the path is then pulled tight (corner skipping and sliding each corner along
 * its neighbours) until it is the taut path of that route. A connector that stands inside an enlarged box (it is on the model's surface) leaves it by the shortest way
 * out, straight, before the search starts. The result is the shortest path for the boxes as given, up to the grid's choice of which side to pass when two ways are
 * nearly equal. Bodies are boxes: a curved or hollow part is as large as the cells or box it is made of, so lengths are never short of the model.
 *
 *   route(boxes, a, b, { radius, clearance, cell, maxCells }) → { ok, points, length, grid, reason }
 *   bends(points, minRadius) → [{ index, angle (deg), need (mm of straight needed each side), ok }]
 */
import { dist, pathLength, inflate, contains, segmentHitsBox } from './geom.js';

const free = (a, b, boxes) => { for (const x of boxes) if (segmentHitsBox(a, b, x)) return false; return true; };
// clear: not even touching (a hair of margin); a corner is only dropped when the shortcut is clear, so a path resting on an edge keeps its corner there
const clear = (a, b, boxes) => { for (const x of boxes) if (segmentHitsBox(a, b, x, -1e-5)) return false; return true; };

/** Out of the enlarged boxes by the shortest axis move (and a hair more, so the point is not on a face). */
function leave(p, boxes) {
  let q = p.slice(), moved = 0;
  for (let it = 0; it < 8; it++) {
    const b = boxes.find((x) => contains(x, q, 1e-9));
    if (!b) break;
    const opts = [[b.x1 - q[0], 0, +1], [q[0] - b.x0, 0, -1], [b.y1 - q[1], 1, +1], [q[1] - b.y0, 1, -1], [b.z1 - q[2], 2, +1], [q[2] - b.z0, 2, -1]].sort((u, v) => u[0] - v[0]);
    const [d, k, s] = opts[0];
    q = q.slice(); q[k] += s * d; moved += d;
  }
  return { q, moved };
}

class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

export function route(boxes, a, b, { radius = 0, clearance = 0, cell = 0, maxCells = 120000 } = {}) {
  const r = Math.max(0, radius) + Math.max(0, clearance);
  const E = boxes.map((x) => inflate(x, r));
  const A = leave(a, E), B = leave(b, E);
  const lead = (p, l) => (l.moved > 1e-12 ? [p, l.q] : [p]);
  const head = lead(a, A), tail = lead(b, B).reverse();
  const s = A.q, t = B.q;
  let mid, grid = null;
  if (free(s, t, E)) mid = [s, t];
  else {
    // the search domain: every enlarged box and both ends, with a margin of two cells
    const lo0 = [Math.min(s[0], t[0]), Math.min(s[1], t[1]), Math.min(s[2], t[2])], hi0 = [Math.max(s[0], t[0]), Math.max(s[1], t[1]), Math.max(s[2], t[2])];
    for (const x of E) { lo0[0] = Math.min(lo0[0], x.x0); lo0[1] = Math.min(lo0[1], x.y0); lo0[2] = Math.min(lo0[2], x.z0); hi0[0] = Math.max(hi0[0], x.x1); hi0[1] = Math.max(hi0[1], x.y1); hi0[2] = Math.max(hi0[2], x.z1); }
    const ext = [hi0[0] - lo0[0], hi0[1] - lo0[1], hi0[2] - lo0[2]];
    let c = Math.max(cell || 0, Math.cbrt((ext[0] * ext[1] * ext[2]) / maxCells) || 1, 1e-3), result = null;
    // a cell that touches an enlarged box at all is blocked, so a thin wall always closes its cells; if the first path still clips something (a start cell is forced free), halve the cell
    for (let attempt = 0; attempt < 3 && !(result && result.ok) && (ext[0] * ext[1] * ext[2]) / (c * c * c) <= 12 * maxCells; attempt++, c /= 2) {
      result = search(E, s, t, lo0, hi0, c);
      grid = result.grid;
      if (result.ok && result.points.every((p, i, arr) => i === 0 || free(arr[i - 1], p, E))) { mid = result.points; break; }
      result = { ok: false, reason: result.reason === 'closed' ? 'closed' : 'grid' };
    }
    if (!mid) return { ok: false, points: [], length: Infinity, grid, reason: result.reason || 'closed' };
  }
  const points = [...head, ...mid, ...tail].filter((p, i, arr) => i === 0 || dist(p, arr[i - 1]) > 1e-12);
  return { ok: true, points, length: pathLength(points), grid, reason: '' };
}

function search(E, s, t, lo0, hi0, c) {
  const lo = lo0.map((v) => v - 2 * c), hi = hi0.map((v) => v + 2 * c);
  const n = [0, 1, 2].map((k) => Math.max(1, Math.ceil((hi[k] - lo[k]) / c)));
  const grid = { cell: c, n };
  const id = (i, j, k) => (k * n[1] + j) * n[0] + i;
  const blocked = new Uint8Array(n[0] * n[1] * n[2]);
  for (const x of E) {
    const i0 = Math.max(0, Math.floor((x.x0 - lo[0]) / c)), i1 = Math.min(n[0] - 1, Math.floor((x.x1 - lo[0]) / c)), j0 = Math.max(0, Math.floor((x.y0 - lo[1]) / c)), j1 = Math.min(n[1] - 1, Math.floor((x.y1 - lo[1]) / c)), k0 = Math.max(0, Math.floor((x.z0 - lo[2]) / c)), k1 = Math.min(n[2] - 1, Math.floor((x.z1 - lo[2]) / c));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      // the cell [lo + i c, lo + (i+1) c] overlaps the box by more than a hair
      if (lo[0] + (i + 1) * c > x.x0 + 1e-9 && lo[0] + i * c < x.x1 - 1e-9 && lo[1] + (j + 1) * c > x.y0 + 1e-9 && lo[1] + j * c < x.y1 - 1e-9 && lo[2] + (k + 1) * c > x.z0 + 1e-9 && lo[2] + k * c < x.z1 - 1e-9) blocked[id(i, j, k)] = 1;
    }
  }
  const cellOf = (p) => [0, 1, 2].map((q) => Math.min(n[q] - 1, Math.max(0, Math.floor((p[q] - lo[q]) / c))));
  const si = cellOf(s), ti = cellOf(t);
  blocked[id(...si)] = 0; blocked[id(...ti)] = 0;
  const centre = (i, j, k) => [lo[0] + (i + 0.5) * c, lo[1] + (j + 0.5) * c, lo[2] + (k + 0.5) * c];
  const g = new Float64Array(blocked.length).fill(Infinity), from = new Int32Array(blocked.length).fill(-1), closed = new Uint8Array(blocked.length);
  const h = new Heap();
  const S = id(...si), T = id(...ti);
  const hf = (i, j, k) => Math.hypot(i - ti[0], j - ti[1], k - ti[2]) * c;
  g[S] = 0; h.push(hf(...si), S);
  let found = false;
  while (h.size) {
    const [, u] = h.pop();
    if (closed[u]) continue;
    closed[u] = 1;
    if (u === T) { found = true; break; }
    const i = u % n[0], j = Math.floor(u / n[0]) % n[1], k = Math.floor(u / (n[0] * n[1]));
    for (let dk = -1; dk <= 1; dk++) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj && !dk) continue;
      const ni = i + di, nj = j + dj, nk = k + dk;
      if (ni < 0 || nj < 0 || nk < 0 || ni >= n[0] || nj >= n[1] || nk >= n[2]) continue;
      const v = id(ni, nj, nk);
      if (blocked[v] || closed[v]) continue;
      const nd = g[u] + Math.hypot(di, dj, dk) * c;
      if (nd < g[v]) { g[v] = nd; from[v] = u; h.push(nd + hf(ni, nj, nk), v); }
    }
  }
  if (!found) return { ok: false, points: [], grid, reason: 'closed' };
  const cells = [];
  for (let u = T; u !== -1; u = from[u]) cells.push(u);
  cells.reverse();
  const pts = cells.map((u, q) => (q === 0 ? s : q === cells.length - 1 ? t : centre(u % n[0], Math.floor(u / n[0]) % n[1], Math.floor(u / (n[0] * n[1])))));
  return { ok: true, points: pull(pts, E, 3 * c), grid, reason: '' };
}

/** Corner skipping, then each corner slid toward the line between its neighbours as far as the boxes allow, until nothing moves; a segment left resting on a box edge gets a corner there. */
export function pull(pts, E, snap = 0) {
  let p = skip(pts.map((q) => q.slice()), E);
  for (let round = 0; round < 8; round++) {
    p = slide(p, E);
    if (!snap) break;
    const n = touches(p, E);
    p = prune(n.points, E);
    if (!n.added) break;
  }
  return dropStraight(snap > 0 ? pinToEdges(prune(p, E), E, snap) : p);
}
function skip(p, E) {
  const out = [p[0]];
  let i = 0;
  while (i < p.length - 1) { let j = p.length - 1; while (j > i + 1 && !clear(p[i], p[j], E)) j--; out.push(p[j]); i = j; }
  return out;
}
function slide(p, E) {
  p = p.map((q) => q.slice());
  for (let sweep = 0; sweep < 200; sweep++) {
    let moved = 0;
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1], b = p[i + 1], c = p[i];
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
      if (L2 < 1e-24) continue;
      const u = Math.max(0, Math.min(1, ((c[0] - a[0]) * ab[0] + (c[1] - a[1]) * ab[1] + (c[2] - a[2]) * ab[2]) / L2));
      const q = [a[0] + u * ab[0], a[1] + u * ab[1], a[2] + u * ab[2]];
      const at = (tt) => [c[0] + tt * (q[0] - c[0]), c[1] + tt * (q[1] - c[1]), c[2] + tt * (q[2] - c[2])];
      const ok = (tt) => { const m = at(tt); return free(a, m, E) && free(m, b, E); };
      let lo = 0, hi = 1;
      if (ok(1)) lo = 1; else for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
      const m = at(lo);
      moved += dist(m, c);
      p[i] = m;
    }
    for (let i = 1; i < p.length - 1;) { if (clear(p[i - 1], p[i + 1], E)) p.splice(i, 1); else i++; }
    if (moved < 1e-12) break;
  }
  return p;
}
/** A corner that rests on no edge and whose shortcut is free is not holding the path: it goes. */
function prune(p, E) {
  const q = p.map((x) => x.slice());
  const onEdge = (c) => { for (const b of E) for (const [a, d] of EDGES(b)) if (dist(nearOnSeg(c, a, d).q, c) < 1e-6) return true; return false; };
  for (let i = 1; i < q.length - 1;) { if (free(q[i - 1], q[i + 1], E) && !onEdge(q[i])) q.splice(i, 1); else i++; }
  return q;
}
function dropStraight(p) {
  const q = p.map((x) => x.slice());
  for (let i = 1; i < q.length - 1;) { if (dist(q[i - 1], q[i]) + dist(q[i], q[i + 1]) - dist(q[i - 1], q[i + 1]) < 1e-9) q.splice(i, 1); else i++; }
  return q;
}
// closest points of two segments (Ericson, Real-Time Collision Detection, 5.1.9)
export function segSeg(p1, q1, p2, q2) {
  const d1 = q1.map((v, k) => v - p1[k]), d2 = q2.map((v, k) => v - p2[k]), r = p1.map((v, k) => v - p2[k]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  let s, t;
  if (a < 1e-24 && e < 1e-24) { s = 0; t = 0; }
  else if (a < 1e-24) { s = 0; t = Math.max(0, Math.min(1, f / e)); }
  else {
    const c = dot(d1, r);
    if (e < 1e-24) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
    else {
      const b = dot(d1, d2), den = a * e - b * b;
      s = den > 1e-18 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); } else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
    }
  }
  const P = d1.map((v, k) => p1[k] + v * s), Q = d2.map((v, k) => p2[k] + v * t);
  return { d: dist(P, Q), s, t, P, Q };
}
/** A corner wherever a segment of the path rests on an edge of an enlarged box (to within a millionth of a mm). */
function touches(p, E) {
  const out = [p[0]];
  let added = 0;
  const all = []; for (const b of E) for (const e of EDGES(b)) all.push(e);
  for (let i = 0; i + 1 < p.length; i++) {
    const hits = [];
    for (const [ea, eb] of all) {
      const r = segSeg(p[i], p[i + 1], ea, eb);
      if (r.d < 1e-6 && r.s > 1e-7 && r.s < 1 - 1e-7) hits.push(r);
    }
    hits.sort((x, y) => x.s - y.s);
    for (const h of hits) if (dist(h.P, out[out.length - 1]) > 1e-7) { out.push(h.Q); added++; }
    out.push(p[i + 1]);
  }
  return { points: out, added };
}

const EDGES = (b) => {
  const v = (i) => [i & 1 ? b.x1 : b.x0, i & 2 ? b.y1 : b.y0, i & 4 ? b.z1 : b.z0];
  const out = [];
  for (let i = 0; i < 8; i++) for (const bit of [1, 2, 4]) if (!(i & bit)) out.push([v(i), v(i | bit)]);
  return out;
};
const nearOnSeg = (p, a, b) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const u = L2 < 1e-24 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / L2));
  return { u, q: [a[0] + u * d[0], a[1] + u * d[1], a[2] + u * d[2]] };
};

/**
 * The taut path of a route bends only where it rests on an obstacle's edge. Each corner is put on the nearest edge of an enlarged box (within `snap` mm), then
 * moved along that edge to where the path through it is shortest (the length is convex along an edge: a ternary search), corner after corner until nothing moves.
 * A move that would push a segment into a box is shortened by bisection. The refined path replaces the old one only if it is shorter and still clear.
 */
export function pinToEdges(p, E, snap) {
  if (p.length < 3) return p;
  const pin = [];
  for (let i = 1; i < p.length - 1; i++) {
    let best = null;
    for (const b of E) for (const [a, c] of EDGES(b)) { const r = nearOnSeg(p[i], a, c), d = dist(r.q, p[i]); if (d <= snap && (!best || d < best.d)) best = { d, a, b: c, u: r.u }; }
    pin[i] = best;
  }
  const q = p.map((x) => x.slice());
  const at = (e, u) => [e.a[0] + u * (e.b[0] - e.a[0]), e.a[1] + u * (e.b[1] - e.a[1]), e.a[2] + u * (e.b[2] - e.a[2])];
  for (let i = 1; i < q.length - 1; i++) if (pin[i]) { const x = at(pin[i], pin[i].u); if (free(q[i - 1], x, E) && free(x, q[i + 1], E)) q[i] = x; else pin[i] = null; }
  for (let sweep = 0; sweep < 300; sweep++) {
    let moved = 0;
    for (let i = 1; i < q.length - 1; i++) {
      const e = pin[i]; if (!e) continue;
      const f = (u) => { const x = at(e, u); return dist(q[i - 1], x) + dist(x, q[i + 1]); };
      let lo = 0, hi = 1;
      for (let k = 0; k < 70; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (f(m1) < f(m2)) hi = m2; else lo = m1; }
      let u1 = (lo + hi) / 2, u0 = e.u;
      const feasible = (u) => { const x = at(e, u); return free(q[i - 1], x, E) && free(x, q[i + 1], E); };
      if (!feasible(u1)) { let a = u0, b = u1; for (let k = 0; k < 50; k++) { const m = (a + b) / 2; if (feasible(m)) a = m; else b = m; } u1 = a; }
      moved += Math.abs(u1 - u0) * dist(e.a, e.b);
      e.u = u1; q[i] = at(e, u1);
    }
    if (moved < 1e-11) break;
  }
  const ok = q.every((x, i) => i === 0 || free(q[i - 1], x, E));
  return ok && pathLength(q) <= pathLength(p) + 1e-9 ? q : p;
}

/**
 * A bundle cannot turn sharper than its minimum bend radius R: a turn of angle θ (0 = straight on) takes R·tan(θ/2) of straight run before and after the corner.
 * Two neighbouring corners share the straight between them. Reports each corner and whether the runs are long enough.
 */
export function bends(points, minRadius) {
  const out = [], seg = (i) => dist(points[i], points[i + 1]);
  const need = [];
  for (let i = 1; i < points.length - 1; i++) {
    const u = points[i].map((v, k) => v - points[i - 1][k]), w = points[i + 1].map((v, k) => v - points[i][k]);
    const cos = (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / ((Math.hypot(...u) * Math.hypot(...w)) || 1);
    const th = Math.acos(Math.max(-1, Math.min(1, cos)));
    need[i] = th < 1e-9 ? 0 : minRadius * Math.tan(th / 2);
    out.push({ index: i, angle: (th * 180) / Math.PI, need: need[i], ok: true });
  }
  for (const o of out) {
    const i = o.index, before = i - 1 >= 1 ? need[i - 1] : 0, after = i + 1 <= points.length - 2 ? need[i + 1] : 0;
    o.ok = need[i] + before <= seg(i - 1) + 1e-9 && need[i] + after <= seg(i) + 1e-9;
  }
  return out;
}

/**
 * widen — turns tighter than the bend radius are given more straight run where there is room: only the corners are moved (the ends and the `fixed` points,
 * such as the points and clips a bundle is led through, stay), one at a time, along the runs beside them, outward from the turn or along an axis, and a move is
 * kept only when the shortfall of straight run gets smaller. No moved run may enter an enlarged box that it did not already enter. → the new points when every
 * turn then has its run, else null (the caller keeps the route and reports the turn).
 */
export function widen(points, E, minRadius, fixed = []) {
  if (!(minRadius > 0) || points.length < 3) return null;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const unit = (v) => { const l = Math.hypot(...v); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0]; };
  const p = points.map((q) => q.slice()), held = new Set(fixed);
  const allowed = p.slice(1).map((q, i) => new Set(E.map((b, j) => (segmentHitsBox(p[i], q, b, 1e-6) ? j : -1)).filter((j) => j >= 0)));
  const clearSeg = (i) => E.every((b, j) => allowed[i].has(j) || !segmentHitsBox(p[i], p[i + 1], b, 1e-6));
  const shortfall = () => {
    const need = new Array(p.length).fill(0);
    for (const b of bends(p, minRadius)) need[b.index] = Math.min(b.need, 1e9);
    let s = 0;
    for (let i = 0; i + 1 < p.length; i++) s += Math.max(0, need[i] + need[i + 1] - dist(p[i], p[i + 1]));
    return s;
  };
  let best = shortfall(), step = minRadius, work = 0;
  while (best > 1e-9 && step > minRadius / 256 && work < 20000) {
    let moved = false;
    for (let i = 1; i < p.length - 1; i++) {
      if (held.has(i)) continue;
      const e1 = unit(sub(p[i], p[i - 1])), e2 = unit(sub(p[i + 1], p[i])), out = unit(sub(e1, e2));
      for (const d of [out, e1, e2, [1, 0, 0], [0, 1, 0], [0, 0, 1]]) for (const s of [1, -1]) {
        const was = p[i];
        p[i] = [was[0] + d[0] * s * step, was[1] + d[1] * s * step, was[2] + d[2] * s * step];
        work++;
        const now = clearSeg(i - 1) && clearSeg(i) ? shortfall() : Infinity;
        if (now < best - 1e-9) { best = now; moved = true; } else p[i] = was;
      }
    }
    if (!moved) step /= 2;
  }
  return bends(p, minRadius).every((b) => b.ok) ? p : null;
}

/**
 * Clip sizes of our own: the inner diameter (mm) a clip holds. A person can add to the list (options.clipSizes in harness.js).
 */
export const CLIP_SIZES = [5, 8, 10, 13, 16, 20, 25, 32];

/** The box whose face carries a clip: the face plane through `at` with the given normal (an axis direction), `at` inside the face. Returns the index or -1. */
export function clipBox(boxes, at, normal, tol = 0.5) {
  const k = [0, 1, 2].reduce((m, i) => (Math.abs(normal[i]) > Math.abs(normal[m]) ? i : m), 0), s = normal[k] >= 0 ? 1 : -1;
  const lo = ['x0', 'y0', 'z0'], hi = ['x1', 'y1', 'z1'];
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (Math.abs(at[k] - (s > 0 ? b[hi[k]] : b[lo[k]])) > tol) continue;
    if ([0, 1, 2].every((j) => j === k || (at[j] >= b[lo[j]] - tol && at[j] <= b[hi[j]] + tol))) return i;
  }
  return -1;
}

/**
 * routeVia — a bundle led through points (0.14 MW.507): leg by leg, start → via 1 → … → end, each leg with the same clearance and grid, the legs joined.
 * via: [{ id, at: [x, y, z], clip?: { size, normal: [nx, ny, nz], base? } }]. A clip's point is its saddle: `at` (on the face) lifted along the normal by half the
 * bundle's diameter plus the clip's base (opts.clipBase, 1.5 mm). The part that carries the clip is kept at the radius alone (no clearance) for the legs that meet
 * the clip, so the bundle can rest on its saddle. A point inside a part, or closer than the clearance, is moved out by the shortest way and listed in `moved`.
 * With no via it is exactly route(). → { ok, points, length, grid, reason, moved: [{ id, by }], joins: [index of each via point in points], failed: leg index }
 */
export function routeVia(boxes, a, b, via, opts = {}) {
  if (!Array.isArray(via) || !via.length) return { ...route(boxes, a, b, opts), moved: [], joins: [] };
  const radius = Math.max(0, opts.radius || 0), clearance = Math.max(0, opts.clearance || 0), base = Number.isFinite(opts.clipBase) ? opts.clipBase : 1.5;
  const R = radius + clearance, E = boxes.map((x) => inflate(x, R));
  const pts = [], moved = [], held = [];
  for (const v of via) {
    let p = (v.at || [0, 0, 0]).map(Number), hb = -1;
    if (v.clip && Array.isArray(v.clip.normal)) {
      const n = v.clip.normal, len = Math.hypot(...n) || 1, nb = Number.isFinite(v.clip.base) ? v.clip.base : base;
      hb = clipBox(boxes, p, n);
      p = p.map((c, i) => c + (n[i] / len) * (radius + nb));
    }
    if (hb < 0) { const l = leave(p, E); if (l.moved > 1e-12) { moved.push({ id: v.id, by: l.moved }); p = l.q; } }
    pts.push(p); held.push(hb);
  }
  const nodes = [a, ...pts, b], out = [], joins = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const rest = [held[i - 1], held[i]].filter((x) => x !== undefined && x >= 0);
    const bx = boxes.map((x, j) => {
      if (!rest.includes(j)) return x;
      const c = Math.min(clearance, (x.x1 - x.x0) / 2 - 1e-6, (x.y1 - x.y0) / 2 - 1e-6, (x.z1 - x.z0) / 2 - 1e-6);
      return inflate(x, -Math.max(0, c));
    });
    const r = route(bx, nodes[i], nodes[i + 1], { ...opts, radius, clearance });
    if (!r.ok) return { ok: false, points: [], length: Infinity, grid: r.grid, reason: r.reason, moved, joins: [], failed: i };
    if (i > 0) joins.push(out.length - 1);
    for (const p of r.points) if (!out.length || dist(p, out[out.length - 1]) > 1e-12) out.push(p);
  }
  return { ok: true, points: out, length: pathLength(out), grid: null, reason: '', moved, joins };
}
