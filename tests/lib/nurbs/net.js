/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; its errors are codes (the app words them). */
/**
 * net.js — cc-nurbs (0.16 MW.945): a whole body (a triangle mesh) unfolded into flat pieces for paper, card or sheet. Our own method:
 *   1 vertices are welded and triangles lying in one plane are one flat face (so a quad of a cylinder or cone is one strip);
 *   2 faces are laid down one by one along shared edges, each a rigid turn of the face itself (no edge ever changes length);
 *     a face that would cover another is not taken along that edge, and what cannot be reached starts a new piece;
 *   3 the order: smooth edges before sharp ones (a curved side stays one strip); on a part curved both ways, edges across the
 *     axis first and the others near the middle height, so it falls into gores;
 *   4 each cut edge pair gets one number, one side of it glue tabs; folds are mountain or valley by the angle between the faces.
 * The stretch reported is the largest difference between a flat straight edge and the curved line on the body it stands for.
 *
 *   unfoldNet({ positions, indices }, { tabs, tabWidth, tabShape: 'trapezoid'|'triangle'|'square', numbers, bends, cut, join, flip })
 *     cut / join: edge keys forced apart or together; flip: pair keys whose tabs go to the other side
 *     → { pieces: [{ faces, box }], cut: [{ pts, closed }], fold, valley, bend: [[p, q]], texts: [{ at, h, text }],
 *         edges: [{ key, pair, a, b, state: 'fold'|'cut'|'open' }], width, height, stats }
 */
import * as C from './curve.js';

const { fail } = C;
export const NET_MAX_TRIS = 20000;
const SMOOTH = 35 * Math.PI / 180;      // faces meeting at less than this belong to one curved surface
const FLAT = 3.5e-4;                    // radians: the same plane

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const angle = (a, b) => Math.atan2(len(cross(a, b)), dot(a, b));
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Welded vertices and the triangles that have an area, wound one way round each connected part (outward where it is closed). */
function weld(positions, indices) {
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of indices) for (let k = 0; k < 3; k++) { const x = positions[i * 3 + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
  const size = len(sub(hi, lo)) || 1, tol = Math.max(size * 2e-6, 1e-6);
  const V = [], cells = new Map(), id = new Map();
  const vid = (i) => {
    if (id.has(i)) return id.get(i);
    const p = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]], c = p.map((x) => Math.floor(x / (tol * 4)));
    let found = -1;
    for (let dx = -1; dx <= 1 && found < 0; dx++) for (let dy = -1; dy <= 1 && found < 0; dy++) for (let dz = -1; dz <= 1 && found < 0; dz++) {
      for (const j of cells.get((c[0] + dx) + ',' + (c[1] + dy) + ',' + (c[2] + dz)) || []) if (len(sub(V[j], p)) <= tol) { found = j; break; }
    }
    if (found < 0) { found = V.length; V.push(p); const k = c.join(','); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(found); }
    id.set(i, found);
    return found;
  };
  const T = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const t = [vid(indices[i]), vid(indices[i + 1]), vid(indices[i + 2])];
    if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue;
    const n = cross(sub(V[t[1]], V[t[0]]), sub(V[t[2]], V[t[0]]));
    if (len(n) < size * size * 1e-12) continue;
    T.push(t);
  }
  return { V, T, size };
}

const ek = (a, b) => (a < b ? a + '-' + b : b + '-' + a);

function edgeMap(T) {
  const E = new Map();
  T.forEach((t, f) => { for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], key = ek(a, b); if (!E.has(key)) E.set(key, []); E.get(key).push({ f, a, b }); } });
  return E;
}

/** Make neighbors agree on their winding; a closed part is turned to face outward. */
function orient(V, T) {
  const E = edgeMap(T), seen = new Uint8Array(T.length);
  for (let s = 0; s < T.length; s++) {
    if (seen[s]) continue;
    const part = [s]; seen[s] = 1; let closed = true;
    for (let q = 0; q < part.length; q++) {
      const f = part[q], t = T[f];
      for (let k = 0; k < 3; k++) {
        const a = t[k], b = t[(k + 1) % 3], use = E.get(ek(a, b));
        if (use.length !== 2) { closed = false; continue; }
        const g = use[0].f === f ? use[1].f : use[0].f;
        if (seen[g]) continue;
        const u = T[g];
        for (let m = 0; m < 3; m++) if (u[m] === a && u[(m + 1) % 3] === b) { T[g] = [u[0], u[2], u[1]]; break; }
        seen[g] = 1; part.push(g);
      }
    }
    if (closed) {
      let vol = 0;
      for (const f of part) vol += dot(V[T[f][0]], cross(V[T[f][1]], V[T[f][2]]));
      if (vol < 0) for (const f of part) T[f] = [T[f][0], T[f][2], T[f][1]];
    }
  }
}

/** Flat faces, the edges between them, the curved surfaces they make, and which of those curve both ways. */
function faces(V, T, size) {
  const E = edgeMap(T), N = T.map((t) => unit(cross(sub(V[t[1]], V[t[0]]), sub(V[t[2]], V[t[0]]))));
  const F = new Int32Array(T.length).fill(-1), flats = [];
  for (let s = 0; s < T.length; s++) {
    if (F[s] >= 0) continue;
    const id = flats.length, list = [s], n = N[s], p0 = V[T[s][0]]; F[s] = id;
    for (let q = 0; q < list.length; q++) {
      const t = T[list[q]];
      for (let k = 0; k < 3; k++) {
        const use = E.get(ek(t[k], t[(k + 1) % 3]));
        if (use.length !== 2) continue;
        const g = use[0].f === list[q] ? use[1].f : use[0].f;
        if (F[g] >= 0 || angle(n, N[g]) > FLAT || T[g].some((v) => Math.abs(dot(sub(V[v], p0), n)) > size * 2e-5)) continue;
        F[g] = id; list.push(g);
      }
    }
    let area = 0; const nn = [0, 0, 0];
    for (const f of list) { const c = cross(sub(V[T[f][1]], V[T[f][0]]), sub(V[T[f][2]], V[T[f][0]])); area += len(c) / 2; for (let k = 0; k < 3; k++) nn[k] += c[k]; }
    flats.push({ tris: list, n: unit(nn), area });
  }
  // the edges between two different flat faces (and the free edges)
  const edges = [];
  for (const [key, use] of E) {
    if (use.length === 2) {
      const f = F[use[0].f], g = F[use[1].f];
      if (f === g) continue;
      const a = use[0].a, b = use[0].b, w = T[use[1].f].find((v) => v !== a && v !== b);
      const th = angle(flats[f].n, flats[g].n);
      edges.push({ key, a, b, f, g, theta: th, convex: dot(sub(V[w], V[a]), flats[f].n) < 0, smooth: th <= SMOOTH });
    } else for (const u of use) edges.push({ key, a: u.a, b: u.b, f: F[u.f], g: -1, theta: 0, smooth: false });
  }
  // curved surfaces: flat faces joined across smooth edges
  const up = flats.map((_, i) => i);
  const root = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (const e of edges) if (e.g >= 0 && e.smooth) up[root(e.f)] = root(e.g);
  flats.forEach((f, i) => { f.surface = root(i); });
  return { flats, edges, F };
}

/** Per curved surface: does it curve both ways (the angles round an inner corner do not add up to a full turn)? and the stretch. */
function curving(V, T, M) {
  const { flats, edges, F } = M, rim = new Set();
  for (const e of edges) if (e.g < 0 || !e.smooth) { rim.add(e.a); rim.add(e.b); }
  const sum = new Map(), normal = new Map(), owner = new Map();
  T.forEach((t, i) => {
    const s = flats[F[i]].surface;
    const n = cross(sub(V[t[1]], V[t[0]]), sub(V[t[2]], V[t[0]]));
    for (let k = 0; k < 3; k++) {
      const v = t[k], key = v + ':' + s;
      sum.set(v, (sum.get(v) || 0) + angle(sub(V[t[(k + 1) % 3]], V[v]), sub(V[t[(k + 2) % 3]], V[v])));
      owner.set(v, s);
      const m = normal.get(key) || [0, 0, 0];
      normal.set(key, [m[0] + n[0], m[1] + n[1], m[2] + n[2]]);
    }
  });
  const doubly = new Set();
  for (const [v, a] of sum) if (!rim.has(v) && Math.abs(2 * Math.PI - a) > 3e-4) doubly.add(owner.get(v));
  let stretch = 0;
  T.forEach((t, i) => {
    const s = flats[F[i]].surface;
    for (let k = 0; k < 3; k++) {
      const h = angle(normal.get(t[k] + ':' + s), normal.get(t[(k + 1) % 3] + ':' + s)) / 2;
      if (h > 1e-6 && h < 1.4) stretch = Math.max(stretch, h / Math.sin(h) - 1);
    }
  });
  return { doubly, stretch };
}

/** The order edges are tried in: the lower number first. */
function weights(V, M, doubly, size) {
  const { flats, edges } = M, byS = new Map();
  for (const e of edges) if (e.g >= 0 && e.smooth && doubly.has(flats[e.f].surface)) { const s = flats[e.f].surface; if (!byS.has(s)) byS.set(s, []); byS.get(s).push(e); }
  for (const e of edges) e.w = e.smooth ? 1 : 3;
  for (const list of byS.values()) {
    const dirs = list.map((e) => unit(sub(V[e.b], V[e.a])));
    let axis = 2, best = -1;
    for (let k = 0; k < 3; k++) { const n = dirs.filter((d) => Math.abs(d[k]) < 0.03).length; if (n > best) { best = n; axis = k; } }
    let lo = Infinity, hi = -Infinity;
    for (const e of list) for (const v of [e.a, e.b]) { lo = Math.min(lo, V[v][axis]); hi = Math.max(hi, V[v][axis]); }
    const mid = (lo + hi) / 2;
    list.forEach((e, i) => { e.w = Math.abs(dirs[i][axis]) < 0.03 ? 1 : 2 + Math.min(0.9, Math.abs((V[e.a][axis] + V[e.b][axis]) / 2 - mid) / size); });
  }
}

/* ---- the flat side ---- */
function local(V, T, flat) {
  const n = flat.n, o = V[T[flat.tris[0]][0]];
  const e1 = unit(sub(V[T[flat.tris[0]][1]], o)), e2 = cross(n, e1);
  const at = new Map();
  for (const f of flat.tris) for (const v of T[f]) if (!at.has(v)) { const q = sub(V[v], o); at.set(v, [dot(q, e1), dot(q, e2)]); }
  return at;
}

/** Do two triangles share more than an edge or a corner? (separating axes, with a small allowance) */
function triOverlap(p, q, eps) {
  for (const t of [p, q]) for (let i = 0; i < 3; i++) {
    const a = t[i], b = t[(i + 1) % 3], l = d2(a, b);
    if (l < 1e-12) continue;
    const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
    for (const v of p) { const s = v[0] * nx + v[1] * ny; p0 = Math.min(p0, s); p1 = Math.max(p1, s); }
    for (const v of q) { const s = v[0] * nx + v[1] * ny; q0 = Math.min(q0, s); q1 = Math.max(q1, s); }
    if (p1 <= q0 + eps || q1 <= p0 + eps) return false;
  }
  return true;
}

class Sheet {
  constructor(cell, eps) { this.cell = cell; this.eps = eps; this.cells = new Map(); this.big = []; }
  keys(t) {
    const xs = [t[0][0], t[1][0], t[2][0]], ys = [t[0][1], t[1][1], t[2][1]], c = this.cell;
    const x0 = Math.floor(Math.min(...xs) / c), x1 = Math.floor(Math.max(...xs) / c), y0 = Math.floor(Math.min(...ys) / c), y1 = Math.floor(Math.max(...ys) / c);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 200) return null;
    const out = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(x + ',' + y);
    return out;
  }
  hits(t) {
    const k = this.keys(t);
    const test = (u) => triOverlap(t, u, this.eps);
    if (this.big.some(test)) return true;
    if (!k) { for (const l of this.cells.values()) if (l.some(test)) return true; return false; }
    return k.some((key) => (this.cells.get(key) || []).some(test));
  }
  add(t) {
    const k = this.keys(t);
    if (!k) { this.big.push(t); return; }
    for (const key of k) { if (!this.cells.has(key)) this.cells.set(key, []); this.cells.get(key).push(t); }
  }
}

/** A tiny first-in, lowest-first queue. */
class Heap {
  constructor() { this.a = []; }
  less(x, y) { return x.w < y.w || (x.w === y.w && x.n < y.n); }
  push(x) { const a = this.a; a.push(x); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!this.less(a[i], a[p])) break; [a[i], a[p]] = [a[p], a[i]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < a.length && this.less(a[l], a[m])) m = l; if (r < a.length && this.less(a[r], a[m])) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } }
    return top;
  }
}

function spread(V, T, M, cut, join, size) {
  const { flats, edges } = M, locals = flats.map((f) => local(V, T, f));
  const byFace = flats.map(() => []);
  for (const e of edges) if (e.g >= 0 && !cut.has(e.key)) { byFace[e.f].push(e); byFace[e.g].push(e); }
  let total = 0, count = 0;
  for (const e of edges) { total += len(sub(V[e.a], V[e.b])); count++; }
  const cell = Math.max(total / Math.max(1, count) * 2, size / 200), eps = size * 2e-6;
  const at = new Array(flats.length).fill(null), piece = new Int32Array(flats.length).fill(-1), joined = new Set(), pieces = [];
  const order = flats.map((_, i) => i).sort((a, b) => flats[b].area - flats[a].area || a - b);
  let n = 0, splits = 0;
  for (const seed of order) {
    if (at[seed]) continue;
    const id = pieces.length, sheet = new Sheet(cell, eps), members = [], heap = new Heap();
    const put = (f, pos) => {
      at[f] = pos; piece[f] = id; members.push(f);
      for (const t of flats[f].tris) sheet.add(T[t].map((v) => pos.get(v)));
      const depth = pos.depth || 0;
      for (const e of byFace[f]) { const g = e.f === f ? e.g : e.f; if (!at[g]) heap.push({ w: join.has(e.key) ? 0 : e.w, n: (depth + 1) * 1e7 + (n++), e, from: f, to: g }); }
    };
    put(seed, new Map(locals[seed]));
    while (heap.a.length) {
      const c = heap.pop();
      if (at[c.to]) continue;
      const loc = locals[c.to], p = at[c.from], a = p.get(c.e.a), b = p.get(c.e.b), qa = loc.get(c.e.a), qb = loc.get(c.e.b);
      const turn = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(qb[1] - qa[1], qb[0] - qa[0]), co = Math.cos(turn), si = Math.sin(turn);
      const pos = new Map();
      for (const [v, q] of loc) { const x = q[0] - qa[0], y = q[1] - qa[1]; pos.set(v, [a[0] + x * co - y * si, a[1] + x * si + y * co]); }
      if (flats[c.to].tris.some((t) => sheet.hits(T[t].map((v) => pos.get(v))))) { splits++; continue; }
      pos.depth = (p.depth || 0) + 1;
      joined.add(c.e);
      put(c.to, pos);
    }
    pieces.push({ members, sheet });
  }
  return { at, piece, pieces, joined, splits };
}

/** Cut edges that carry on in one smooth line between the same two surfaces share a number. */
function pairs(V, M, joined) {
  const { flats, edges } = M, cuts = edges.filter((e) => e.g >= 0 && !joined.has(e));
  const atV = new Map();
  for (const e of cuts) for (const v of [e.a, e.b]) { if (!atV.has(v)) atV.set(v, []); atV.get(v).push(e); }
  const sig = (e) => [flats[e.f].surface, flats[e.g].surface].sort((x, y) => x - y).join('/');
  const next = (e, v) => {   // the one cut edge between the same two surfaces that carries straight on
    const u = sub(V[v], V[e.a === v ? e.b : e.a]);
    const l = atV.get(v).filter((o) => o !== e && sig(o) === sig(e) && angle(u, sub(V[o.a === v ? o.b : o.a], V[v])) < SMOOTH);
    return l.length === 1 ? l[0] : null;
  };
  const done = new Set(), chains = [];
  for (const s of cuts) {
    if (done.has(s)) continue;
    const chain = [s]; done.add(s);
    for (const [start, front] of [[s.b, false], [s.a, true]]) {
      let e = s, v = start;
      for (;;) {
        const o = next(e, v);
        if (!o || done.has(o)) break;
        done.add(o); if (front) chain.unshift(o); else chain.push(o);
        v = o.a === v ? o.b : o.a; e = o;
      }
    }
    chains.push(chain);
  }
  return chains;
}

/** Runs of a chain's flat segments on one side that join end to end. */
function runs(segs) {
  const out = [], eq = (p, q) => d2(p, q) < 1e-3;
  const left = segs.slice();
  while (left.length) {
    let run = [left.shift()], grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const s = left[i];
        if (s.piece !== run[0].piece) continue;
        if (eq(s.p, run[run.length - 1].q)) run.push(s); else if (eq(s.q, run[0].p)) run.unshift(s); else continue;
        left.splice(i, 1); grew = true; break;
      }
    }
    out.push(run);
  }
  return out;
}

/** A tab along the flat points pts (the face is on the left of them), w wide. → { outer: the cut line from first to last point, tris } */
function tabShape(pts, w, shape) {
  const n = pts.length, cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + d2(pts[i - 1], pts[i]));
  const L = cum[n - 1];
  w = Math.min(w, L * 0.6);
  const normal = (i) => { const a = pts[i], b = pts[i + 1], l = d2(a, b) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
  const along = (x) => {   // the point of the line at length x, and its normal there
    let i = 0;
    while (i < n - 2 && cum[i + 1] < x) i++;
    const f = (x - cum[i]) / ((cum[i + 1] - cum[i]) || 1), a = pts[i], b = pts[i + 1];
    return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], n: normal(i) };
  };
  const off = (x, d) => { const q = along(x); return [q.p[0] + q.n[0] * d, q.p[1] + q.n[1] * d]; };
  // the tab is the strip between the line and a height that ramps up from its ends (45 degrees, upright, or to a point)
  const inset = shape === 'triangle' ? L / 2 : shape === 'square' ? 0 : Math.min(w, L * 0.4);
  const xs = [...new Set([...cum, inset, L - inset])].sort((a, b) => a - b);
  const high = (x) => (inset > 0 ? w * Math.min(1, x / inset, (L - x) / inset) : w);
  const low = xs.map((x) => along(x).p), top = xs.map((x) => off(x, high(x)));
  const outer = [pts[0]];
  for (const p of [...top, pts[n - 1]]) if (d2(p, outer[outer.length - 1]) > 1e-9) outer.push(p);
  const tris = [], area = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
  for (let k = 0; k + 1 < xs.length; k++) for (const t of [[low[k], top[k], top[k + 1]], [low[k], top[k + 1], low[k + 1]]]) if (area(...t) > 1e-9) tris.push(t);
  return { outer, tris };
}

export function unfoldNet(mesh, { tabs = true, tabWidth = 5, tabShape: shape = 'trapezoid', numbers = true, bends = false, cut = [], join = [], flip = [], gap = 8 } = {}) {
  if (!mesh || !mesh.indices || mesh.indices.length < 3) fail('nurbs.err.net_empty');
  if (mesh.indices.length / 3 > NET_MAX_TRIS) fail('nurbs.err.net_big', { n: Math.round(mesh.indices.length / 3), max: NET_MAX_TRIS });
  const { V, T, size } = weld(mesh.positions, mesh.indices);
  if (!T.length) fail('nurbs.err.net_empty');
  orient(V, T);
  const M = faces(V, T, size), { flats, edges } = M;
  const cv = curving(V, T, M);
  weights(V, M, cv.doubly, size);
  const R = spread(V, T, M, new Set(cut), new Set(join), size);
  const chains = pairs(V, M, R.joined), flipped = new Set(flip);
  const stats = { surfaces: new Set(flats.map((f) => f.surface)).size, faces: flats.length, pieces: R.pieces.length, folds: 0, valleys: 0, bends: 0, pairs: chains.length, tabs: 0, open: 0, tabsLeftOut: 0, untabbed: 0, doubly: cv.doubly.size > 0, stretch: cv.stretch };
  const out = R.pieces.map(() => ({ cut: [], fold: [], valley: [], bend: [], texts: [], edges: [] }));
  const side = (e, f) => {   // the edge as the face f winds it: the face is on the left
    const pos = R.at[f], fwd = f === e.f;
    return { p: pos.get(fwd ? e.a : e.b), q: pos.get(fwd ? e.b : e.a), piece: R.piece[f], f };
  };
  // folds and free edges
  for (const e of edges) {
    if (e.g < 0) {
      const s = side(e, e.f); stats.open++;
      out[s.piece].cut.push([s.p, s.q]); out[s.piece].edges.push({ key: e.key, pair: null, a: s.p, b: s.q, state: 'open' });
    } else if (R.joined.has(e)) {
      const s = side(e, e.f), o = out[s.piece];
      o.edges.push({ key: e.key, pair: null, a: s.p, b: s.q, state: 'fold', smooth: e.smooth });
      if (e.smooth) { stats.bends++; if (bends) o.bend.push([s.p, s.q]); }
      else if (e.convex) { stats.folds++; o.fold.push([s.p, s.q]); }
      else { stats.folds++; stats.valleys++; o.valley.push([s.p, s.q]); }
    }
  }
  // numbers and tabs
  const th = Math.max(1.5, Math.min(4, size / 60));
  chains.forEach((chain, ci) => {
    const num = String(ci + 1), pairKey = chain.map((e) => e.key).sort()[0];
    const sides = [chain.map((e) => side(e, e.f)), chain.map((e) => side(e, e.g))];
    let tabSide = -1, tabRuns = [];
    const tabbed = new Set();
    if (tabs) {
      const order = flipped.has(pairKey) ? [1, 0] : [0, 1];
      const plan = (k) => {
        const list = [];
        let missing = 0;
        const fit = (segs) => {
          const pts = [segs[0].p, ...segs.map((s) => s.q)], sheet = R.pieces[segs[0].piece].sheet;
          for (const w of [tabWidth, tabWidth / 2, tabWidth / 4]) {
            const tb = tabShape(pts, w, shape);
            if (!tb.tris.some((t) => sheet.hits(t))) { list.push({ pts, ...tb, piece: segs[0].piece }); return true; }
          }
          return false;
        };
        for (const run of runs(sides[k])) {
          // long curved lines get several tabs, each about four widths long
          const lens = run.map((s) => d2(s.p, s.q)), L = lens.reduce((a, b) => a + b, 0);
          const parts = run.length > 1 ? Math.max(1, Math.min(run.length, Math.floor(L / (tabWidth * 4)))) : 1;
          let acc = 0, start = 0;
          for (let i = 0; i < run.length; i++) {
            acc += lens[i];
            if (i === run.length - 1 || (parts > 1 && acc >= L / parts - 1e-9)) {
              const segs = run.slice(start, i + 1);
              // where one long tab has no room, its single steps may still have
              if (!fit(segs)) { if (segs.length > 1) { for (const s of segs) if (!fit([s])) missing++; } else missing++; }
              start = i + 1; acc = 0;
            }
          }
        }
        return { list, missing };
      };
      const first = plan(order[0]);
      let chosen = { k: order[0], ...first };
      // a side asked for by a flip is kept; otherwise the side where more of the tabs have room
      if (first.missing && !flipped.has(pairKey)) { const other = plan(order[1]); if (other.missing < first.missing) chosen = { k: order[1], ...other }; }
      stats.tabsLeftOut += chosen.missing;
      tabSide = chosen.k; tabRuns = chosen.list;
      stats.untabbed += sides[tabSide].reduce((a, s) => a + d2(s.p, s.q), 0) - tabRuns.reduce((a, t) => a + t.pts.reduce((b, p, i) => b + (i ? d2(t.pts[i - 1], p) : 0), 0), 0);
      for (const t of tabRuns) {
        stats.tabs++;
        for (let i = 0; i + 1 < t.pts.length; i++) tabbed.add(tabSide + ':' + sides[tabSide].findIndex((s) => s.p === t.pts[i]));
        for (const tri of t.tris) R.pieces[t.piece].sheet.add(tri);
        const o = out[t.piece];
        for (let i = 0; i + 1 < t.outer.length; i++) if (d2(t.outer[i], t.outer[i + 1]) > 1e-9) o.cut.push([t.outer[i], t.outer[i + 1]]);
        for (let i = 0; i + 1 < t.pts.length; i++) o.fold.push([t.pts[i], t.pts[i + 1]]);
      }
    }
    sides.forEach((list, k) => {
      for (let i = 0; i < list.length; i++) {
        const s = list[i], o = out[s.piece];
        if (k !== tabSide || !tabbed.has(k + ':' + i)) o.cut.push([s.p, s.q]);
        o.edges.push({ key: chain[i].key, pair: pairKey, a: s.p, b: s.q, state: 'cut' });
      }
      if (!numbers) return;
      // one number for the pair, written just inside the face at the middle of the line
      const s = list[list.length >> 1], l = d2(s.p, s.q) || 1, h = Math.min(th, Math.max(0.8, l * 0.35));
      const nx = -(s.q[1] - s.p[1]) / l, ny = (s.q[0] - s.p[0]) / l;
      out[s.piece].texts.push({ at: [(s.p[0] + s.q[0]) / 2 + nx * h * 0.9, (s.p[1] + s.q[1]) / 2 + ny * h * 0.9], h, text: num });
    });
  });
  // the pieces side by side in rows
  const boxes = out.map((o) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const l of [...o.cut, ...o.fold, ...o.valley, ...o.bend, ...o.edges.map((e) => [e.a, e.b])]) for (const p of l) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    return [x0, y0, x1, y1];
  });
  const area = boxes.reduce((s, b) => s + (b[2] - b[0] + gap) * (b[3] - b[1] + gap), 0);
  const rowW = Math.max(Math.sqrt(area) * 1.4, ...boxes.map((b) => b[2] - b[0]));
  const res = { pieces: [], cut: [], fold: [], valley: [], bend: [], texts: [], edges: [], width: 0, height: 0, stats };
  let x = 0, y = 0, rowH = 0;
  for (const i of boxes.map((_, i) => i).sort((a, b) => (boxes[b][3] - boxes[b][1]) - (boxes[a][3] - boxes[a][1]) || a - b)) {
    const b = boxes[i], w = b[2] - b[0], h = b[3] - b[1], o = out[i];
    if (x > 0 && x + w > rowW + 1e-6) { x = 0; y += rowH + gap; rowH = 0; }
    const dx = x - b[0], dy = y - b[1], mv = (p) => [p[0] + dx, p[1] + dy];
    for (const l of chainLines(o.cut)) res.cut.push({ pts: l.pts.map(mv), closed: l.closed });
    for (const k of ['fold', 'valley', 'bend']) for (const s of o[k]) res[k].push([mv(s[0]), mv(s[1])]);
    for (const t of o.texts) res.texts.push({ ...t, at: mv(t.at) });
    for (const e of o.edges) res.edges.push({ ...e, a: mv(e.a), b: mv(e.b) });
    res.pieces.push({ faces: new Set(R.pieces[i].members.map((f) => flats[f].surface)).size, facets: R.pieces[i].members.length, box: [x, y, x + w, y + h] });
    res.width = Math.max(res.width, x + w); res.height = Math.max(res.height, y + h);
    x += w + gap; rowH = Math.max(rowH, h);
  }
  return res;
}

/** Loose segments → polylines (closed where they come back round). */
function chainLines(segs) {
  const key = (p) => Math.round(p[0] * 1e4) + ',' + Math.round(p[1] * 1e4), at = new Map(), used = new Uint8Array(segs.length);
  segs.forEach((s, i) => { for (const p of s) { const k = key(p); if (!at.has(k)) at.set(k, []); at.get(k).push(i); } });
  const out = [];
  segs.forEach((s, i) => {
    if (used[i]) return;
    used[i] = 1;
    const pts = [s[0], s[1]];
    for (let end = 0; end < 2; end++) {
      for (;;) {
        const p = pts[pts.length - 1], k = key(p), j = (at.get(k) || []).find((x) => !used[x]);
        if (j === undefined) break;
        used[j] = 1;
        pts.push(key(segs[j][0]) === k ? segs[j][1] : segs[j][0]);
      }
      pts.reverse();
    }
    const closed = pts.length > 3 && key(pts[0]) === key(pts[pts.length - 1]);
    if (closed) pts.pop();
    out.push({ pts, closed });
  });
  return out;
}
