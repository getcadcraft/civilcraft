/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sc is a standalone library; its errors are codes (the app words them). */
/**
 * cdt.js — cc-sc: a constrained Delaunay triangulation in the plane (incremental insertion with edge flips, boundary
 * segments recovered by flips, the inside found by crossing parity from outside). Exact predicates, so collinear and
 * co-circular points (the rule on a CAD face's straight and round edges) cannot fold it.
 */
import { orient, incircle } from './predicates.js';
import { fail } from './eval.js';

export class CDT {
  /** box: [minx, miny, maxx, maxy] of everything that will be inserted. */
  constructor(box) {
    const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, r = Math.max(box[2] - box[0], box[3] - box[1], 1e-9) * 64;
    this.x = [cx - r, cx + r, cx]; this.y = [cy - r, cy - r, cy + r];
    this.V = [0, 1, 2];                 // 3 vertices per triangle, counter-clockwise
    this.N = [-1, -1, -1];              // N[3t+k]: the triangle across the edge opposite vertex k
    this.C = [0, 0, 0];                 // times that edge is a boundary segment
    this.inside = [0];
    this.fine = [0];                    // set by a caller that found the triangle good enough; cleared when it changes
    this.vt = [0, 0, 0];                // a triangle of each vertex
    this.last = 0;
    this.box = box;
    this.hint = new Int32Array(64 * 64).fill(-1);   // a triangle near each cell: walks stay short
  }
  get count() { return this.V.length / 3; }

  set(t, a, b, c, na, nb, nc, ca, cb, cc, inside) {
    const o = 3 * t;
    this.V[o] = a; this.V[o + 1] = b; this.V[o + 2] = c;
    this.N[o] = na; this.N[o + 1] = nb; this.N[o + 2] = nc;
    this.C[o] = ca; this.C[o + 1] = cb; this.C[o + 2] = cc;
    this.inside[t] = inside;
    this.fine[t] = 0;
    this.vt[a] = t; this.vt[b] = t; this.vt[c] = t;
  }
  alloc() { const t = this.count; this.V.push(0, 0, 0); this.N.push(-1, -1, -1); this.C.push(0, 0, 0); this.inside.push(0); this.fine.push(0); return t; }
  /** In triangle n, point the link that went to `from` at `to`. */
  relink(n, from, to) { if (n < 0) return; for (let k = 0; k < 3; k++) if (this.N[3 * n + k] === from) { this.N[3 * n + k] = to; return; } }
  slot(t, v) { const o = 3 * t; return this.V[o] === v ? 0 : this.V[o + 1] === v ? 1 : this.V[o + 2] === v ? 2 : -1; }
  o(a, b, c) { const { x, y } = this; return orient(x[a], y[a], x[b], y[b], x[c], y[c]); }

  /** The triangle holding (px, py): { t, edge: -1 inside | k on the edge opposite k, vertex: -1 | existing vertex }. */
  locate(px, py) {
    const { x, y, V } = this;
    const [x0, y0, x1, y1] = this.box;
    const cell = Math.max(0, Math.min(63, Math.floor((px - x0) / ((x1 - x0) || 1) * 64))) * 64 + Math.max(0, Math.min(63, Math.floor((py - y0) / ((y1 - y0) || 1) * 64)));
    let t = this.hint[cell] >= 0 ? this.hint[cell] : this.last < this.count ? this.last : 0;
    for (let steps = 0, limit = 4 * this.count + 64; steps < limit; steps++) {
      let moved = false, on = -1, ons = 0;
      for (let j = 0; j < 3; j++) {
        const k = (j + steps) % 3, a = V[3 * t + (k + 1) % 3], b = V[3 * t + (k + 2) % 3];
        const s = orient(x[a], y[a], x[b], y[b], px, py);
        if (s < 0) { const n = this.N[3 * t + k]; if (n < 0) fail('ccsc.err.triangulate', { why: 'outside' }); t = n; moved = true; break; }
        if (s === 0) { on = k; ons++; }
      }
      if (moved) continue;
      this.last = t;
      this.hint[cell] = t;
      for (let k = 0; k < 3; k++) { const v = V[3 * t + k]; if (x[v] === px && y[v] === py) return { t, edge: -1, vertex: v }; }
      return { t, edge: ons === 1 ? on : -1, vertex: -1 };
    }
    return fail('ccsc.err.triangulate', { why: 'walk' });
  }

  /** Insert a point; an existing one at the same place is answered instead. → vertex index */
  insert(px, py) {
    const at = this.locate(px, py);
    if (at.vertex >= 0) return at.vertex;
    const p = this.x.length;
    this.x.push(px); this.y.push(py); this.vt.push(0);
    const stack = [];
    if (at.edge < 0) {
      const t = at.t, o = 3 * t, [a, b, c] = [this.V[o], this.V[o + 1], this.V[o + 2]], [na, nb, nc] = [this.N[o], this.N[o + 1], this.N[o + 2]], [ca, cb, cc] = [this.C[o], this.C[o + 1], this.C[o + 2]], ins = this.inside[t];
      const t1 = this.alloc(), t2 = this.alloc();
      this.set(t, p, b, c, na, t1, t2, ca, 0, 0, ins);
      this.set(t1, p, c, a, nb, t2, t, cb, 0, 0, ins);
      this.set(t2, p, a, b, nc, t, t1, cc, 0, 0, ins);
      this.relink(nb, t, t1); this.relink(nc, t, t2);
      stack.push(t, t1, t2);
    } else {
      // split the edge: the two triangles beside it become four
      const t = at.t, k = at.edge, o = 3 * t;
      const a = this.V[o + k], b = this.V[o + (k + 1) % 3], c = this.V[o + (k + 2) % 3];
      const u = this.N[o + k], con = this.C[o + k];
      const nab = this.N[o + (k + 2) % 3], cab = this.C[o + (k + 2) % 3], nca = this.N[o + (k + 1) % 3], cca = this.C[o + (k + 1) % 3];
      const ins = this.inside[t];
      if (u < 0) fail('ccsc.err.triangulate', { why: 'hull' });
      let j = 0; while (j < 3 && this.N[3 * u + j] !== t) j++;
      const q = 3 * u, d = this.V[q + j];
      const nbd = this.N[q + (j + 1) % 3], cbd = this.C[q + (j + 1) % 3], ndc = this.N[q + (j + 2) % 3], cdc = this.C[q + (j + 2) % 3];
      // u = (d, c, b): the edge opposite its vertex c is b–d, opposite b is d–c
      const insU = this.inside[u];
      const t1 = this.alloc(), u1 = this.alloc();
      this.set(t, p, a, b, nab, u1, t1, cab, con, 0, ins);
      this.set(t1, p, c, a, nca, t, u, cca, 0, con, ins);
      this.set(u, p, d, c, ndc, t1, u1, cdc, con, 0, insU);
      this.set(u1, p, b, d, nbd, u, t, cbd, 0, con, insU);
      this.relink(nca, t, t1); this.relink(nbd, u, u1);
      stack.push(t, t1, u, u1);
    }
    this.legalize(p, stack);
    return p;
  }

  /** Flip edges opposite p while their other side's point is inside the circle (never a boundary segment). */
  legalize(p, stack) {
    let guard = 0;
    while (stack.length) {
      const t = stack.pop(), k = this.slot(t, p);
      if (k < 0) continue;
      const u = this.N[3 * t + k];
      if (u < 0 || this.C[3 * t + k]) continue;
      let j = 0; while (j < 3 && this.N[3 * u + j] !== t) j++;
      const d = this.V[3 * u + j], a = this.V[3 * t], b = this.V[3 * t + 1], c = this.V[3 * t + 2], { x, y } = this;
      if (incircle(x[a], y[a], x[b], y[b], x[c], y[c], x[d], y[d]) > 0) {
        if (++guard > 100000) return;
        this.flip(t, k);
        stack.push(t, u);
      }
    }
  }

  /** Flip the edge of t opposite its vertex k. With t = (p, a, b) and u across it holding d: t = (p, a, d), u = (p, d, b). */
  flip(t, k) {
    const o = 3 * t, u = this.N[o + k];
    let j = 0; while (j < 3 && this.N[3 * u + j] !== t) j++;
    const q = 3 * u;
    const p = this.V[o + k], a = this.V[o + (k + 1) % 3], b = this.V[o + (k + 2) % 3], d = this.V[q + j];
    const npb = this.N[o + (k + 1) % 3], cpb = this.C[o + (k + 1) % 3], npa = this.N[o + (k + 2) % 3], cpa = this.C[o + (k + 2) % 3];
    // u = (d, b, a)
    const nua = this.N[q + (j + 1) % 3], cua = this.C[q + (j + 1) % 3], nub = this.N[q + (j + 2) % 3], cub = this.C[q + (j + 2) % 3];
    // nua is across the edge opposite b in u, which is a–d; nub opposite a, which is d–b
    const ins = this.inside[t];
    this.set(t, p, a, d, nua, u, npa, cua, 0, cpa, ins);
    this.set(u, p, d, b, nub, npb, t, cub, cpb, 0, ins);
    this.relink(nua, u, t); this.relink(npb, t, u);
  }

  /** The triangles around vertex a. */
  around(a) {
    const out = [], start = this.vt[a];
    let t = start;
    do { out.push(t); const k = this.slot(t, a); t = this.N[3 * t + (k + 1) % 3]; } while (t >= 0 && t !== start && out.length < 100000);
    if (t < 0) { let s = start; for (;;) { const k = this.slot(s, a); s = this.N[3 * s + (k + 2) % 3]; if (s < 0 || out.length > 100000) break; out.push(s); } }
    return out;
  }
  /** The triangle and edge slot of edge a–b, or null. */
  findEdge(a, b) {
    for (const t of this.around(a)) {
      const i = this.slot(t, a), j = this.slot(t, b);
      if (j >= 0) return [t, 3 - i - j];
    }
    return null;
  }
  mark(t, k) {
    this.C[3 * t + k]++;
    const u = this.N[3 * t + k];
    if (u >= 0) for (let j = 0; j < 3; j++) if (this.N[3 * u + j] === t) this.C[3 * u + j]++;
  }

  /** Make a–b an edge and count it as a boundary segment. */
  constrain(a, b) {
    if (a === b) return;
    const have = this.findEdge(a, b);
    if (have) { this.mark(have[0], have[1]); return; }
    // the edges the segment crosses, found by walking from a
    const { x, y, V } = this;
    const crosses = (c, d) => this.o(a, b, c) * this.o(a, b, d) < 0 && this.o(c, d, a) * this.o(c, d, b) < 0;
    let cur = null;
    for (const t of this.around(a)) {
      const i = this.slot(t, a), c = V[3 * t + (i + 1) % 3], d = V[3 * t + (i + 2) % 3];
      if (crosses(c, d)) { cur = [t, i]; break; }
      for (const m of [c, d]) {
        if (this.o(a, b, m) === 0 && (x[m] - x[a]) * (x[b] - x[a]) + (y[m] - y[a]) * (y[b] - y[a]) > 0
          && (x[m] - x[b]) * (x[a] - x[b]) + (y[m] - y[b]) * (y[a] - y[b]) > 0) fail('ccsc.err.triangulate', { why: 'point-on-boundary' });
      }
    }
    if (!cur) fail('ccsc.err.triangulate', { why: 'segment' });
    const queue = [];
    for (let guard = 0; guard < 100000; guard++) {
      const [t, k] = cur;
      const c = V[3 * t + (k + 1) % 3], d = V[3 * t + (k + 2) % 3];
      if (this.C[3 * t + k]) fail('ccsc.err.triangulate', { why: 'boundary-crosses' });
      queue.push([c, d]);
      const u = this.N[3 * t + k];
      let j = 0; while (j < 3 && this.N[3 * u + j] !== t) j++;
      const e = V[3 * u + j];
      if (e === b) break;
      if (this.o(a, b, e) === 0) fail('ccsc.err.triangulate', { why: 'point-on-boundary' });
      // the next crossed edge of u is the one from e to whichever of c, d lies across the segment
      const other = this.o(a, b, e) * this.o(a, b, c) < 0 ? c : d;
      const keep = other === c ? d : c;
      cur = [u, this.slot(u, keep)];
    }
    for (let guard = 0; queue.length; guard++) {
      if (guard > 200000) fail('ccsc.err.triangulate', { why: 'flips' });
      const [c, d] = queue.shift();
      const at = this.findEdge(c, d);
      if (!at) continue;
      const [t, k] = at, u = this.N[3 * t + k];
      let j = 0; while (j < 3 && this.N[3 * u + j] !== t) j++;
      const p = V[3 * t + k], q = V[3 * u + j];
      const p1 = V[3 * t + (k + 1) % 3], p2 = V[3 * t + (k + 2) % 3];
      if (this.o(p, p1, q) <= 0 || this.o(p, q, p2) <= 0) { queue.push([c, d]); continue; }   // not a convex quad yet
      this.flip(t, k);
      if ((p !== a && p !== b || q !== a && q !== b) && crosses(p, q)) queue.push([p, q]);
    }
    const done = this.findEdge(a, b);
    if (!done) fail('ccsc.err.triangulate', { why: 'segment' });
    this.mark(done[0], done[1]);
  }

  /** Restore the Delaunay property on every edge that is not a boundary segment. */
  relax() {
    for (let pass = 0; pass < 20; pass++) {
      let flipped = 0;
      for (let t = 0; t < this.count; t++) {
        for (let k = 0; k < 3; k++) {
          const u = this.N[3 * t + k];
          if (u < 0 || u < t || this.C[3 * t + k] || this.inside[t] !== this.inside[u]) continue;
          let j = 0; while (j < 3 && this.N[3 * u + j] !== t) j++;
          const d = this.V[3 * u + j], a = this.V[3 * t], b = this.V[3 * t + 1], c = this.V[3 * t + 2], { x, y } = this;
          if (incircle(x[a], y[a], x[b], y[b], x[c], y[c], x[d], y[d]) > 0) { this.flip(t, k); flipped++; break; }
        }
      }
      if (!flipped) return;
    }
  }

  /** Mark each triangle inside (1) or outside (0) by the number of boundary segments crossed from outside. */
  classify() {
    const state = new Int8Array(this.count).fill(-1);
    let start = -1;
    for (let t = 0; t < this.count && start < 0; t++) if (this.V[3 * t] < 3 || this.V[3 * t + 1] < 3 || this.V[3 * t + 2] < 3) start = t;
    state[start] = 0;
    const stack = [start];
    while (stack.length) {
      const t = stack.pop();
      for (let k = 0; k < 3; k++) {
        const u = this.N[3 * t + k];
        if (u < 0 || state[u] >= 0) continue;
        state[u] = state[t] ^ (this.C[3 * t + k] & 1);
        stack.push(u);
      }
    }
    for (let t = 0; t < this.count; t++) this.inside[t] = state[t] === 1 ? 1 : 0;
  }
}
