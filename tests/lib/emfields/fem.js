/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fem.js — the small flat (2-D) finite element kit under lib/emfields (0.12 EC.9): triangle meshes whose node order keeps the matrix banded,
 * a complex banded direct solver, and the assembly of  −∇·(k∇u) + c·u = s  with linear triangles (k real per triangle, c and s complex per
 * triangle). Electrostatics uses c = 0, u = V, k = ε; time-harmonic eddy currents use u = A_z, k = 1/μ, c = jωσ.
 *
 * Method: the standard Galerkin linear-triangle element (Silvester & Ferrari, "Finite Elements for Electrical Engineers", 3rd ed., ch. 2 and 3;
 * Zienkiewicz & Taylor, "The Finite Element Method", vol. 1): with b_i = y_j − y_k, c_i = x_k − x_j and area A,
 *   stiffness K_ij = k (b_i b_j + c_i c_j) / (4A),  mass M_ij = c A (1 + δ_ij) / 12,  load f_i = s A / 3.
 * DOM-free, 64-bit numbers. Lengths in metres.
 */

/** A complex band matrix (rows × (2·bw + 1)) solved by Gaussian elimination without pivoting: the matrices here have a positive definite real part. */
import { msg } from './msgs.js';
export class Band {
  constructor(n, bw) { this.n = n; this.bw = bw; this.w = 2 * bw + 1; this.re = new Float64Array(n * this.w); this.im = new Float64Array(n * this.w); }
  add(i, j, re, im = 0) { const k = i * this.w + (j - i + this.bw); this.re[k] += re; this.im[k] += im; }
  /** Make row i say u_i = value (a fixed node). */
  fix(i) { const o = i * this.w; for (let k = 0; k < this.w; k++) { this.re[o + k] = 0; this.im[o + k] = 0; } this.re[o + this.bw] = 1; }
  /** Factor in place (once). */
  factor() {
    const { n, bw, w, re, im } = this;
    for (let k = 0; k < n; k++) {
      const pk = k * w + bw, pr = re[pk], pi = im[pk], d = pr * pr + pi * pi;
      if (!(d > 0)) throw new Error(msg('fields.error.singular'));
      const last = Math.min(n - 1, k + bw);
      for (let i = k + 1; i <= last; i++) {
        const q = i * w + (k - i + bw), ar = re[q], ai = im[q];
        if (ar === 0 && ai === 0) continue;
        const fr = (ar * pr + ai * pi) / d, fi = (ai * pr - ar * pi) / d;
        re[q] = fr; im[q] = fi;   // keep the multiplier where the zero would be
        for (let j = k + 1; j <= last; j++) {
          const a = k * w + (j - k + bw), b = i * w + (j - i + bw);
          re[b] -= fr * re[a] - fi * im[a]; im[b] -= fr * im[a] + fi * re[a];
        }
      }
    }
    this.done = true; return this;
  }
  /** Solve for one right-hand side (after factor()). → { re, im } */
  solve(br, bi) {
    if (!this.done) this.factor();
    const { n, bw, w, re, im } = this, xr = Float64Array.from(br), xi = bi ? Float64Array.from(bi) : new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const last = Math.min(n - 1, k + bw), vr = xr[k], vi = xi[k];
      if (vr === 0 && vi === 0) continue;
      for (let i = k + 1; i <= last; i++) { const q = i * w + (k - i + bw), fr = re[q], fi = im[q]; xr[i] -= fr * vr - fi * vi; xi[i] -= fr * vi + fi * vr; }
    }
    for (let i = n - 1; i >= 0; i--) {
      let sr = xr[i], si = xi[i]; const last = Math.min(n - 1, i + bw);
      for (let j = i + 1; j <= last; j++) { const q = i * w + (j - i + bw); sr -= re[q] * xr[j] - im[q] * xi[j]; si -= re[q] * xi[j] + im[q] * xr[j]; }
      const p = i * w + bw, d = re[p] * re[p] + im[p] * im[p];
      xr[i] = (sr * re[p] + si * im[p]) / d; xi[i] = (si * re[p] - sr * im[p]) / d;
    }
    return { re: xr, im: xi };
  }
}

/** A tensor-product triangle mesh on the grid lines xs × ys (each cell split in two). Node (i, j) has index j·nx + i. */
export function tensorMesh(xs, ys) {
  const nx = xs.length, ny = ys.length, nodes = [], tris = [], cell = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) nodes.push([xs[i], ys[j]]);
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx + 1, d = a + nx;
    tris.push([a, b, c], [a, c, d]); cell.push([i, j], [i, j]);
  }
  return { nodes, tris, cell, nx, ny, xs, ys, bw: nx + 1 };
}

/** A polar mesh on the circles `radii` (first may be 0: a centre node) with nth nodes round each. Ring r, step k has index base + r·nth + k. */
export function polarMesh(radii, nth) {
  const nodes = [], tris = [], ring = [], centre = radii[0] === 0, rr = centre ? radii.slice(1) : radii;
  if (centre) nodes.push([0, 0]);
  const base = centre ? 1 : 0, id = (r, k) => base + r * nth + ((k % nth) + nth) % nth;
  for (let r = 0; r < rr.length; r++) for (let k = 0; k < nth; k++) { const a = 2 * Math.PI * k / nth; nodes.push([rr[r] * Math.cos(a), rr[r] * Math.sin(a)]); }
  if (centre) for (let k = 0; k < nth; k++) { tris.push([0, id(0, k), id(0, k + 1)]); ring.push(0); }
  for (let r = 0; r + 1 < rr.length; r++) for (let k = 0; k < nth; k++) {
    tris.push([id(r, k), id(r + 1, k), id(r + 1, k + 1)], [id(r, k), id(r + 1, k + 1), id(r, k + 1)]); ring.push(r + base, r + base);
  }
  return { nodes, tris, ring, nth, radii, base, id, bw: 2 * nth };
}

/** Grid lines from a to b in n steps, crowded towards both ends (cosine spacing) when `crowd`: for a conductor's skin. */
export function lines(a, b, n, crowd = false) {
  const out = [];
  for (let i = 0; i <= n; i++) { const s = i / n; out.push(a + (b - a) * (crowd ? (1 - Math.cos(Math.PI * s)) / 2 : s)); }
  return out;
}
/** Geometric steps from a towards b: first step h0, each next one `grow` times longer, the last one stretched to land on b. */
export function grade(a, b, h0, grow = 1.25) {
  const out = [a], dir = Math.sign(b - a) || 1; let h = Math.abs(h0), x = a;
  for (let guard = 0; guard < 10000; guard++) { if (Math.abs(b - x) <= 1.5 * h) break; x += dir * h; out.push(x); h *= grow; }
  out.push(b); return out;
}

export function triArea(mesh, e) {
  const [a, b, c] = mesh.tris[e], p = mesh.nodes[a], q = mesh.nodes[b], r = mesh.nodes[c];
  return 0.5 * ((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]));
}

/**
 * Assemble −∇·(k∇u) + c·u = s. k: number per triangle; c, s: null or { re, im } arrays per triangle. fixed: Map(node → [re, im]).
 * Returns { A (Band, not yet factored), br, bi } with the fixed rows in place.
 */
export function assemble(mesh, { k, c = null, s = null, fixed = new Map() }) {
  const n = mesh.nodes.length, A = new Band(n, mesh.bw), br = new Float64Array(n), bi = new Float64Array(n);
  for (let e = 0; e < mesh.tris.length; e++) {
    const t = mesh.tris[e], p = t.map((i) => mesh.nodes[i]);
    const b = [p[1][1] - p[2][1], p[2][1] - p[0][1], p[0][1] - p[1][1]], cc = [p[2][0] - p[1][0], p[0][0] - p[2][0], p[1][0] - p[0][0]];
    const area = 0.5 * (b[0] * cc[1] - b[1] * cc[0]), ar = Math.abs(area), kk = k[e] / (4 * ar);
    const cr = c ? c.re[e] * ar / 12 : 0, ci = c ? c.im[e] * ar / 12 : 0;
    for (let i = 0; i < 3; i++) {
      if (s) { br[t[i]] += s.re[e] * ar / 3; bi[t[i]] += s.im[e] * ar / 3; }
      for (let j = 0; j < 3; j++) A.add(t[i], t[j], kk * (b[i] * b[j] + cc[i] * cc[j]) + (i === j ? 2 : 1) * cr, (i === j ? 2 : 1) * ci);
    }
  }
  for (const [i, v] of fixed) { A.fix(i); br[i] = v[0]; bi[i] = v[1] || 0; }
  return { A, br, bi };
}

/** (K u)_i for the nodes in `at` with the stiffness of k alone (no fixed rows): the reaction at fixed nodes. Real u. */
export function reactions(mesh, k, u, at) {
  const want = new Set(at), out = new Map(at.map((i) => [i, 0]));
  for (let e = 0; e < mesh.tris.length; e++) {
    const t = mesh.tris[e]; if (!want.has(t[0]) && !want.has(t[1]) && !want.has(t[2])) continue;
    const p = t.map((i) => mesh.nodes[i]);
    const b = [p[1][1] - p[2][1], p[2][1] - p[0][1], p[0][1] - p[1][1]], cc = [p[2][0] - p[1][0], p[0][0] - p[2][0], p[1][0] - p[0][0]];
    const kk = k[e] / (4 * Math.abs(0.5 * (b[0] * cc[1] - b[1] * cc[0])));
    for (let i = 0; i < 3; i++) { if (!want.has(t[i])) continue; let sum = 0; for (let j = 0; j < 3; j++) sum += kk * (b[i] * b[j] + cc[i] * cc[j]) * u[t[j]]; out.set(t[i], out.get(t[i]) + sum); }
  }
  return out;
}

/** The gradient of a real nodal field on each triangle: [[du/dx, du/dy], …]. */
export function gradients(mesh, u) {
  return mesh.tris.map((t) => {
    const p = t.map((i) => mesh.nodes[i]);
    const b = [p[1][1] - p[2][1], p[2][1] - p[0][1], p[0][1] - p[1][1]], cc = [p[2][0] - p[1][0], p[0][0] - p[2][0], p[1][0] - p[0][0]], a2 = b[0] * cc[1] - b[1] * cc[0];
    return [(b[0] * u[t[0]] + b[1] * u[t[1]] + b[2] * u[t[2]]) / a2, (cc[0] * u[t[0]] + cc[1] * u[t[1]] + cc[2] * u[t[2]]) / a2];
  });
}
