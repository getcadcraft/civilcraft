/* SPDX-License-Identifier: Apache-2.0 */
/**
 * system.js: assembly, constraints and solution of the shell model (0.12 DOME.11, lane fe3). Host-free, 64-bit. Own code over element.js and sparse.js.
 *
 * Model in: { X (3 N positions, mm), T (3 M node ids per facet, ordered so the facet normal points out), th (M thicknesses), E, nu, rep, fixed, springs }
 *   rep[n] = null for a free node, else [[master, weight], ...]: a TIED node moves as the weighted sum of its masters (all six movements): this joins two
 *   meshes that meet along a seam or a stem-to-dome ring without matching nodes. The slave's position must already lie on the masters' weighted point.
 *   fixed[6 n + c] = 1 holds movement c of node n (zero). springs: [{ node, dir: [x, y, z], k }] elastic support along a direction (N/mm).
 * Equations are the free movements of the free nodes in minimum-degree order; the stiffness is the sum of the facets' K = element.js facet().
 */
import { facet, resultants, initialLoad } from './element.js';
import { minDegree, cholesky } from './sparse.js';
import { beamForces } from './beam.js';

export class ShellSystem {
  constructor(m) {
    this.m = m; this.N = m.X.length / 3; this.M = m.T.length / 3;
    this.rep = m.rep || new Array(this.N).fill(null);
    this.fixed = m.fixed || new Uint8Array(6 * this.N);
    this.springs = m.springs || [];
    this.beams = m.beams || [];   // edge beams (beam.js): [{ a, b, K (144, global, nodes a then b) }]
    this.facets = new Array(this.M);
  }
  /** Generator: builds the facets, the ordering, the pattern and the matrix. Yields { stage, frac }. */
  *prepare() {
    const { N, M, m, rep } = this, T = m.T, X = m.X;
    const t0 = now();
    // facets
    for (let e = 0; e < M; e++) {
      const a = T[3 * e], b = T[3 * e + 1], c = T[3 * e + 2];
      this.facets[e] = m.facetFn ? m.facetFn(e) : facet([[X[3 * a], X[3 * a + 1], X[3 * a + 2]], [X[3 * b], X[3 * b + 1], X[3 * b + 2]], [X[3 * c], X[3 * c + 1], X[3 * c + 2]]], m.E, m.nu, m.th[e], undefined, m.matFn ? m.matFn(e) : null);   // 0.12.1: matFn = the layered section (layers.js); DOME.33 second pass: facetFn(e) = { K } handed in ready (a stepping tangent rotates its reference matrices, nonlin.js)
      if (e % 400 === 0) yield { stage: 'elements', frac: e / M };
    }
    // the terms of every node: [[master, weight]]
    const terms = (n) => rep[n] || [[n, 1]];
    // which masters have a free movement, which are used
    const used = new Uint8Array(N);
    for (let e = 0; e < M; e++) for (let k = 0; k < 3; k++) for (const [mm] of terms(T[3 * e + k])) used[mm] = 1;
    for (const bm of this.beams) for (const n of [bm.a, bm.b]) for (const [mm] of terms(n)) used[mm] = 1;
    for (let n = 0; n < N; n++) if (!used[n]) for (let c = 0; c < 6; c++) this.fixed[6 * n + c] = 1;   // a node no facet reaches carries nothing: held, so the matrix stays regular
    // DOME.33 second pass: `m.sym` (an object the caller keeps) holds the ordering and the pattern after the first prepare, so a later system on the same connectivity (a stepping tangent) only assembles
    const sym = m.sym && m.sym.Ap ? m.sym : null;
    let Ap, Ai;
    if (sym) { this.dof = sym.dof; this.n = sym.n; Ap = sym.Ap; Ai = sym.Ai; } else {
    const active = [], aidx = new Int32Array(N).fill(-1);
    for (let n = 0; n < N; n++) { if (rep[n]) continue; let free = 0; for (let c = 0; c < 6; c++) if (!this.fixed[6 * n + c]) free++; if (free) { aidx[n] = active.length; active.push(n); } }
    // the graph of active masters
    const adjSets = active.map(() => new Set());
    for (let e = 0; e < M; e++) {
      const ms = [];
      for (let k = 0; k < 3; k++) for (const [mm] of terms(T[3 * e + k])) { const q = aidx[mm]; if (q >= 0 && !ms.includes(q)) ms.push(q); }
      for (let i = 0; i < ms.length; i++) for (let j = 0; j < ms.length; j++) if (i !== j) adjSets[ms[i]].add(ms[j]);
    }
    for (const bm of this.beams) {
      const ms = []; for (const n of [bm.a, bm.b]) for (const [mm] of terms(n)) { const q = aidx[mm]; if (q >= 0 && !ms.includes(q)) ms.push(q); }
      for (let i = 0; i < ms.length; i++) for (let j = 0; j < ms.length; j++) if (i !== j) adjSets[ms[i]].add(ms[j]);
    }
    yield { stage: 'order', frac: 0 };
    const order = minDegree(active.length, adjSets.map((s) => [...s]));
    const opos = new Int32Array(active.length);
    for (let k = 0; k < order.length; k++) opos[order[k]] = k;
    this.dof = new Int32Array(6 * N).fill(-1);
    let nd = 0;
    const firstDof = new Int32Array(active.length + 1);
    for (let k = 0; k < order.length; k++) {
      const n = active[order[k]]; firstDof[k] = nd;
      for (let c = 0; c < 6; c++) if (!this.fixed[6 * n + c]) this.dof[6 * n + c] = nd++;
    }
    firstDof[order.length] = nd;
    this.n = nd;
    // pattern: column of dof k (node at order position p, component c): every dof of neighbours earlier in the order, and of its own earlier components
    const nbrsEarlier = Array.from(order, (v, p) => { const out = []; for (const q of adjSets[v]) if (opos[q] < p) out.push(opos[q]); out.sort((a, b) => a - b); return out; });
    Ap = new Int32Array(nd + 1);
    for (let p = 0; p < order.length; p++) {
      const n = active[order[p]]; let before = 0;
      for (const q of nbrsEarlier[p]) before += firstDof[q + 1] - firstDof[q];
      let own = 0;
      for (let c = 0; c < 6; c++) { const d = this.dof[6 * n + c]; if (d < 0) continue; Ap[d + 1] = before + own + 1; own++; }
    }
    for (let k = 0; k < nd; k++) Ap[k + 1] += Ap[k];
    Ai = new Int32Array(Ap[nd]);
    for (let p = 0; p < order.length; p++) {
      const n = active[order[p]];
      for (let c = 0; c < 6; c++) {
        const d = this.dof[6 * n + c]; if (d < 0) continue;
        let w = Ap[d];
        for (const q of nbrsEarlier[p]) for (let r = firstDof[q]; r < firstDof[q + 1]; r++) Ai[w++] = r;
        for (let r = firstDof[p]; r <= d; r++) Ai[w++] = r;
      }
    }
    if (m.sym) { m.sym.dof = this.dof; m.sym.n = nd; m.sym.Ap = Ap; m.sym.Ai = Ai; }
    }
    const nd = this.n, Ax = new Float64Array(Ap[nd]);
    yield { stage: 'pattern', frac: 1 };
    // assembly
    const find = (row, col) => { let lo = Ap[col], hi = Ap[col + 1] - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (Ai[mid] < row) lo = mid + 1; else hi = mid; } return lo; };
    const list = new Array(18);
    for (let e = 0; e < M; e++) {
      const K = this.facets[e].K;
      for (let a = 0; a < 18; a++) {
        const node = T[3 * e + ((a / 6) | 0)], c = a % 6;
        const tt = terms(node), l = [];
        for (const [mm, w] of tt) { const d = this.dof[6 * mm + c]; if (d >= 0) l.push(d, w); }
        list[a] = l;
      }
      for (let a = 0; a < 18; a++) {
        const la = list[a]; if (!la.length) continue;
        for (let b = 0; b < 18; b++) {
          const lb = list[b]; if (!lb.length) continue;
          const kab = K[a * 18 + b]; if (kab === 0) continue;
          for (let i = 0; i < la.length; i += 2) for (let j = 0; j < lb.length; j += 2) {
            const di = la[i], dj = lb[j]; if (di > dj) continue;
            Ax[find(di, dj)] += kab * la[i + 1] * lb[j + 1];
          }
        }
      }
      if (e % 300 === 0) yield { stage: 'assemble', frac: e / M };
    }
    for (const bm of this.beams) {   // edge beams: 12 movements, the same scatter as a facet's 18
      const nodes = [bm.a, bm.b], K = bm.K, lst = new Array(12);
      for (let a = 0; a < 12; a++) { const tt = terms(nodes[a < 6 ? 0 : 1]), c = a % 6, l = []; for (const [mm, w] of tt) { const d = this.dof[6 * mm + c]; if (d >= 0) l.push(d, w); } lst[a] = l; }
      for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) {
        const la = lst[a], lb = lst[b]; if (!la.length || !lb.length) continue;
        const kab = K[a * 12 + b]; if (kab === 0) continue;
        for (let i = 0; i < la.length; i += 2) for (let j = 0; j < lb.length; j += 2) { const di = la[i], dj = lb[j]; if (di > dj) continue; Ax[find(di, dj)] += kab * la[i + 1] * lb[j + 1]; }
      }
    }
    for (const s of this.springs) {
      const n = s.node, dr = s.dir;
      for (let a = 0; a < 3; a++) for (let b = a; b < 3; b++) { const da = this.dof[6 * n + a], db = this.dof[6 * n + b]; if (da < 0 || db < 0) continue; Ax[find(Math.min(da, db), Math.max(da, db))] += s.k * dr[a] * dr[b]; }
    }
    this.Ap = Ap; this.Ai = Ai; this.Ax = Ax;
    this.stats = { nodes: N, facets: M, equations: nd, nnzA: Ap[nd], prepareMs: now() - t0 };
  }
  /** Generator: the Cholesky factor. */
  *factor() {
    const t0 = now();
    this.F = cholesky(this.n, this.Ap, this.Ai, this.Ax);
    this.stats.nnzL = this.F.nnz;
    for (const f of this.F.steps()) yield { stage: 'factor', frac: f };
    this.stats.factorMs = now() - t0; this.stats.flops = this.F.flops;
  }
  /** The nodal force vector F (6 N, GLOBAL, applied at the nodes) as the right-hand side in equation order. */
  reduce(F) {
    const b = new Float64Array(this.n);
    for (let n = 0; n < this.N; n++) for (let c = 0; c < 6; c++) {
      const v = F[6 * n + c]; if (v === 0) continue;
      for (const [mm, w] of (this.rep[n] || [[n, 1]])) { const d = this.dof[6 * mm + c]; if (d >= 0) b[d] += w * v; }
    }
    return b;
  }
  /** Solve for one force vector. → U (6 N: every node's movements, ties expanded). */
  solve(F) {
    const b = this.reduce(F); this.F.solve(b);
    const U = new Float64Array(6 * this.N);
    for (let n = 0; n < this.N; n++) for (let c = 0; c < 6; c++) {
      let v = 0;
      for (const [mm, w] of (this.rep[n] || [[n, 1]])) { const d = this.dof[6 * mm + c]; if (d >= 0) v += w * b[d]; }
      U[6 * n + c] = v;
    }
    return U;
  }
  /** The internal force of the facets minus the applied force, moved onto the masters: at a held movement this is the reaction (N, N mm). Spring reactions separately. */
  reactions(U, F) {
    const Q = new Float64Array(6 * this.N), T = this.m.T, ug = new Float64Array(18), R = new Float64Array(6 * this.N);
    for (let e = 0; e < this.M; e++) {
      for (let k = 0; k < 3; k++) for (let c = 0; c < 6; c++) ug[6 * k + c] = U[6 * T[3 * e + k] + c];
      const K = this.facets[e].K;
      for (let a = 0; a < 18; a++) { let s = 0; for (let b = 0; b < 18; b++) s += K[a * 18 + b] * ug[b]; Q[6 * T[3 * e + ((a / 6) | 0)] + (a % 6)] += s; }
    }
    for (const bm of this.beams) {
      const u12 = new Float64Array(12); for (let c = 0; c < 6; c++) { u12[c] = U[6 * bm.a + c]; u12[6 + c] = U[6 * bm.b + c]; }
      for (let a = 0; a < 12; a++) { let v = 0; for (let b = 0; b < 12; b++) v += bm.K[a * 12 + b] * u12[b]; Q[6 * (a < 6 ? bm.a : bm.b) + (a % 6)] += v; }
    }
    for (const s of this.springs) { const n = s.node; let du = 0; for (let a = 0; a < 3; a++) du += s.dir[a] * U[6 * n + a]; for (let a = 0; a < 3; a++) Q[6 * n + a] += s.k * s.dir[a] * du; }
    // the springs' own reaction on the ground (what holds them): kept apart for the statics line
    const springR = [];
    for (const s of this.springs) { let du = 0; for (let a = 0; a < 3; a++) du += s.dir[a] * U[6 * s.node + a]; springR.push({ node: s.node, force: s.dir.map((v) => -s.k * v * du) }); }
    for (let n = 0; n < this.N; n++) for (let c = 0; c < 6; c++) {
      const v = Q[6 * n + c] - F[6 * n + c]; if (v === 0) continue;
      for (const [mm, w] of (this.rep[n] || [[n, 1]])) if (this.fixed[6 * mm + c]) R[6 * mm + c] += w * v;
    }
    return { R, springR };
  }
  /** The forces of the edge beams for a movement vector U: Float64Array(8 per beam) = N (tension +), Vy, Vz, T, My and Mz at end a, My and Mz at end b (N, N mm). Linear in U, so combinations may sum them. */
  beamForces(U) {
    const out = new Float64Array(8 * this.beams.length), u12 = new Float64Array(12);
    for (let k = 0; k < this.beams.length; k++) {
      const bm = this.beams[k]; for (let c = 0; c < 6; c++) { u12[c] = U[6 * bm.a + c]; u12[6 + c] = U[6 * bm.b + c]; }
      const f = beamForces(bm.bk, u12); out.set([f.N, f.Vy, f.Vz, f.T, f.Mya, f.Mza, f.Myb, f.Mzb], 8 * k);
    }
    return out;
  }
  /** Resultants of every facet for a movement vector, in local axes: { N: Float64Array(3 M), M: Float64Array(3 M), nodeM: Float64Array(9 M) }. e0 / k0: per facet initial strains (arrays of 3 numbers per facet) or null. */
  recover(U, e0 = null, k0 = null) {
    const T = this.m.T, N = new Float64Array(3 * this.M), Mo = new Float64Array(3 * this.M), nodeM = new Float64Array(9 * this.M), ug = new Float64Array(18);
    for (let e = 0; e < this.M; e++) {
      for (let k = 0; k < 3; k++) for (let c = 0; c < 6; c++) ug[6 * k + c] = U[6 * T[3 * e + k] + c];
      const r = resultants(this.facets[e], ug, e0 ? e0[e] : null, k0 ? k0[e] : null);
      for (let i = 0; i < 3; i++) { N[3 * e + i] = r.N[i]; Mo[3 * e + i] = r.M[i]; for (let k = 0; k < 3; k++) nodeM[9 * e + 3 * k + i] = r.nodeM[k][i]; }
    }
    return { N, M: Mo, nodeM };
  }
  /** Equivalent nodal forces (6 N) of per-facet initial strains. */
  initialForces(e0, k0) {
    const F = new Float64Array(6 * this.N), T = this.m.T;
    for (let e = 0; e < this.M; e++) {
      const f = initialLoad(this.facets[e], e0 ? e0[e] : null, k0 ? k0[e] : null);
      for (let a = 0; a < 18; a++) F[6 * T[3 * e + ((a / 6) | 0)] + (a % 6)] += f[a];
    }
    return F;
  }
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** Drive a generator to the end, calling onProgress with each yielded value (a worker, Node). */
export function drive(gen, onProgress = null) { for (;;) { const r = gen.next(); if (r.done) return r.value; if (onProgress) onProgress(r.value); } }
