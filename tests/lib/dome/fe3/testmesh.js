/* SPDX-License-Identifier: Apache-2.0 */
/**
 * testmesh.js: small structured meshes and a one-call solver for the benchmark tests of the shell analysis (0.12 DOME.11, lane fe3). Not used by the dome itself.
 */
import { ShellSystem, drive } from './system.js';

/** A mapped grid: P(i, j) -> [x, y, z] for i in 0..ni, j in 0..nj; two triangles a cell, split along the diagonal chosen by `diag` (0: i,j to i+1,j+1; 1: the other, or 'alt'). Orientation: the cell's normal is e_i x e_j, flipped when flip. */
export function gridMesh(ni, nj, P, { diag = 0, flip = false } = {}) {
  const id = (i, j) => i * (nj + 1) + j, X = new Float64Array(3 * (ni + 1) * (nj + 1)), tris = [];
  for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) { const p = P(i, j); X.set(p, 3 * id(i, j)); }
  for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
    const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1), alt = diag === 'alt' ? (i + j) % 2 : diag;
    const q = alt ? [[a, b, d], [b, c, d]] : [[a, b, c], [a, c, d]];
    for (const t of q) tris.push(...(flip ? [t[0], t[2], t[1]] : t));
  }
  return { X, T: Int32Array.from(tris), id, N: X.length / 3 };
}
/** Build a system, factor it, solve force vectors: { sys, Us: [U per F] }. fixed: a function (node, x, y, z) -> array of 6 flags (or null). */
export function solveModel({ X, T, E = 30000, nu = 0.2, th, fixed, rep = null, springs = [] }, loads = []) {
  const N = X.length / 3, M = T.length / 3, fx = new Uint8Array(6 * N);
  for (let n = 0; n < N; n++) { const f = fixed ? fixed(n, X[3 * n], X[3 * n + 1], X[3 * n + 2]) : null; if (f) for (let c = 0; c < 6; c++) fx[6 * n + c] = f[c] ? 1 : 0; }
  const sys = new ShellSystem({ X, T, E, nu, th: typeof th === 'number' ? new Float64Array(M).fill(th) : th, fixed: fx, rep, springs });
  drive(sys.prepare()); drive(sys.factor());
  return { sys, Us: loads.map((F) => sys.solve(F)) };
}
/** Nodal forces from a uniform pressure q (N/mm2, positive along the facet's own normal) lumped to thirds of the facet area. */
export function pressureLoad(X, T, q) {
  const F = new Float64Array(X.length * 2);
  for (let e = 0; e < T.length / 3; e++) {
    const a = T[3 * e], b = T[3 * e + 1], c = T[3 * e + 2], ux = X[3 * b] - X[3 * a], uy = X[3 * b + 1] - X[3 * a + 1], uz = X[3 * b + 2] - X[3 * a + 2], vx = X[3 * c] - X[3 * a], vy = X[3 * c + 1] - X[3 * a + 1], vz = X[3 * c + 2] - X[3 * a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;   // = 2 A n
    for (const n of [a, b, c]) { F[6 * n] += (q * nx) / 6; F[6 * n + 1] += (q * ny) / 6; F[6 * n + 2] += (q * nz) / 6; }
  }
  return F;
}
