/* SPDX-License-Identifier: Apache-2.0 */
/**
 * element.js: the flat facet shell triangle of the general shell analysis (0.12 DOME.11, lane fe3). Host-free, 64-bit, plain loops.
 *
 * FORMULATION (published, and written here from the papers, not from any program):
 *   - MEMBRANE: the constant-strain triangle (Turner, Clough, Martin and Topp 1956; Zienkiewicz and Taylor, The Finite Element Method, the plane stress triangle).
 *   - BENDING: the discrete Kirchhoff triangle, DKT: J.-L. Batoz, K.-J. Bathe and L.-W. Ho, "A study of three-node triangular plate bending elements",
 *     International Journal for Numerical Methods in Engineering 15 (1980) 1771-1812. Three nodes, w and the two rotations at each, the Kirchhoff condition
 *     imposed along the sides, quadratic rotation fields; the stiffness integrated at the three side midpoints (exact: the strain is linear in the area coordinates).
 *   - DRILLING: the rotation about the normal is not carried by the plane stress triangle. A small stiffness ties each node's drilling rotation to the
 *     triangle's mean in-plane rotation w = (dv/dx - du/dy) / 2 (a penalty on (theta_z - w), the rotation-tying approach: Hughes and Brezzi 1989, a small
 *     fraction GAMMA of the shear stiffness G t A). A rigid turn about the normal costs nothing; it only keeps the 6 x 6 node block non-singular where the
 *     facets meet at a very flat angle.
 *   - SHELL = AN ASSEMBLY OF FLAT FACETS in global axes, six movements a node (ux, uy, uz, rx, ry, rz): Zienkiewicz and Taylor, the chapter on shells as
 *     assemblies of flat elements. The 18 x 18 local matrix is turned into global axes by K = T' K_local T.
 *
 * Local axes of a facet: e1 along side 1-2, e3 the normal (by the right-hand rule of the node order: the caller orders the nodes so that e3 points OUT of the
 * dome), e2 = e3 x e1. Local node movements: (u, v, w, rx, ry, rz) with w along e3.
 * Sign rules (the same as bending.js): forces + tension; a moment is + when the INSIDE face (the -e3 side) is stretched; M = D (kappa - kappa0) with kappa = w,ij
 * for w along the OUTWARD normal; extreme-fibre stress = N / t + 6 M / t^2 on the inside face, N / t - 6 M / t^2 on the outside face.
 * In Batoz's own sign convention (w, theta_x = dw/dy, theta_y = -dw/dx are the node values, and the rotation field of the normal is (beta_x, beta_y) =
 * (theta_y, -theta_x) at the nodes, kappa_paper = (beta_x,x, beta_y,y, beta_x,y + beta_y,x) = -(w,xx, w,yy, 2 w,xy)); this file uses kappa_w = -kappa_paper.
 */

export const GAMMA_DRILL = 1e-3;   // fraction of G t A tying each drilling rotation to the facet's in-plane rotation (see the header; tested for its effect)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };

/** The local frame of a facet: { e1, e2, e3, x: [x1, y1, x2, y2, x3, y3], area }. */
export function frame(p1, p2, p3) {
  const a = sub(p2, p1), b = sub(p3, p1), n = cross(a, b), e1 = unit(a), e3 = unit(n), e2 = cross(e3, e1);
  return { e1, e2, e3, x: [0, 0, Math.hypot(a[0], a[1], a[2]), 0, dot(b, e1), dot(b, e2)], area: Math.hypot(n[0], n[1], n[2]) / 2 };
}

/** The DKT shape pieces at the area coordinates (xi, eta): Hx and Hy (9) and their derivatives in xi and eta, from the coefficients of the paper's appendix. */
export function hRows(xi, eta, c) {
  const z = 1 - xi - eta;
  const N = [z * (1 - 2 * xi - 2 * eta), xi * (2 * xi - 1), eta * (2 * eta - 1), 4 * xi * eta, 4 * eta * z, 4 * xi * z];
  // derivatives of N1..N6 in xi and eta
  const Nx = [-3 + 4 * (xi + eta), 4 * xi - 1, 0, 4 * eta, -4 * eta, 4 * (1 - 2 * xi - eta)];
  const Ne = [-3 + 4 * (xi + eta), 0, 4 * eta - 1, 4 * xi, 4 * (1 - xi - 2 * eta), -4 * xi];
  const { a, b, cc, d, e } = c;   // indexed 4, 5, 6 -> 0, 1, 2
  const make = (n) => {
    const [N1, N2, N3, N4, N5, N6] = n;
    const Hx = [1.5 * (a[2] * N6 - a[1] * N5), b[1] * N5 + b[2] * N6, N1 - cc[1] * N5 - cc[2] * N6,
      1.5 * (a[0] * N4 - a[2] * N6), b[0] * N4 + b[2] * N6, N2 - cc[0] * N4 - cc[2] * N6,
      1.5 * (a[1] * N5 - a[0] * N4), b[1] * N5 + b[0] * N4, N3 - cc[1] * N5 - cc[0] * N4];
    const Hy = [1.5 * (d[2] * N6 - d[1] * N5), -N1 + e[1] * N5 + e[2] * N6, -b[1] * N5 - b[2] * N6,
      1.5 * (d[0] * N4 - d[2] * N6), -N2 + e[0] * N4 + e[2] * N6, -b[0] * N4 - b[2] * N6,
      1.5 * (d[1] * N5 - d[0] * N4), -N3 + e[1] * N5 + e[0] * N4, -b[1] * N5 - b[0] * N4];
    return [Hx, Hy];
  };
  // N values are used for H itself; for the derivatives the same linear map is applied to dN (the H rows are linear in N)
  const [Hx, Hy] = make(N), [Hxx, Hyx] = make(Nx), [Hxe, Hye] = make(Ne);
  return { Hx, Hy, Hxx, Hyx, Hxe, Hye };
}
export function sideCoefs(x) {
  const X = [x[0], x[2], x[4]], Y = [x[1], x[3], x[5]], a = [], b = [], cc = [], d = [], e = [];
  // side k = 4, 5, 6 lies between nodes (2,3), (3,1), (1,2); x_ij = x_i - x_j
  [[1, 2], [2, 0], [0, 1]].forEach(([i, j], k) => {
    const xij = X[i] - X[j], yij = Y[i] - Y[j], l2 = xij * xij + yij * yij;
    a[k] = -xij / l2; b[k] = (0.75 * xij * yij) / l2; cc[k] = (0.25 * xij * xij - 0.5 * yij * yij) / l2; d[k] = -yij / l2; e[k] = (-0.5 * xij * xij + 0.25 * yij * yij) / l2;
  });
  return { a, b, cc, d, e };
}
/** B (3 x 9, kappa_w = (w,xx, w,yy, 2 w,xy) from (w1, rx1, ry1, w2, ...)) at the area coordinates (xi, eta): the DKT strain matrix of the paper, signed for kappa_w. */
export function dktB(x, xi, eta, co = sideCoefs(x)) {
  const h = hRows(xi, eta, co), x31 = x[4] - x[0], y31 = x[5] - x[1], x12 = x[0] - x[2], y12 = x[1] - x[3], A2 = x[2] * x[5];   // 2 A = x2 y3 (x1 = y1 = y2 = 0)
  const B = [new Float64Array(9), new Float64Array(9), new Float64Array(9)];
  for (let k = 0; k < 9; k++) {
    B[0][k] = -(y31 * h.Hxx[k] + y12 * h.Hxe[k]) / A2;
    B[1][k] = -(-x31 * h.Hyx[k] - x12 * h.Hye[k]) / A2;
    B[2][k] = -(-x31 * h.Hxx[k] - x12 * h.Hxe[k] + y31 * h.Hyx[k] + y12 * h.Hye[k]) / A2;
  }
  return B;
}
const MID = [[0.5, 0.5], [0, 0.5], [0.5, 0]];

/** The plane stress and plate matrices (3 x 3 as 9 numbers, row-major): C = E t / (1 - nu^2) [1 nu 0; nu 1 0; 0 0 (1 - nu) / 2], D = C t^2 / 12. */
export function material(E, nu, t) {
  const C = (E * t) / (1 - nu * nu), D = (C * t * t) / 12, s = (1 - nu) / 2;
  return { C: [C, C * nu, 0, C * nu, C, 0, 0, 0, C * s], D: [D, D * nu, 0, D * nu, D, 0, 0, 0, D * s], Cm: C, Dm: D };
}
const mul3 = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];

/** The membrane strain matrix of the constant strain triangle (3 x 6: u1 v1 u2 v2 u3 v3) and the in-plane rotation row. */
export function cstB(x) {
  const A2 = x[2] * x[5], X = [x[0], x[2], x[4]], Y = [x[1], x[3], x[5]];
  const b = [Y[1] - Y[2], Y[2] - Y[0], Y[0] - Y[1]], c = [X[2] - X[1], X[0] - X[2], X[1] - X[0]];
  const B = [new Float64Array(6), new Float64Array(6), new Float64Array(6)], om = new Float64Array(6);
  for (let i = 0; i < 3; i++) {
    B[0][2 * i] = b[i] / A2; B[1][2 * i + 1] = c[i] / A2; B[2][2 * i] = c[i] / A2; B[2][2 * i + 1] = b[i] / A2;
    om[2 * i] = -c[i] / (2 * A2); om[2 * i + 1] = b[i] / (2 * A2);
  }
  return { B, om };
}

/**
 * One facet. p = three points [x, y, z] (mm), E (MPa), nu, t (mm). → { K (18 x 18 in GLOBAL axes, row-major Float64Array(324)), fr: the frame, area, t, E, nu, Bm,
 * om, co (DKT coefficients), T (the 3 x 3 rotation rows e1, e2, e3) }.
 */
export function facet(p, E, nu, t, gamma = GAMMA_DRILL, matIn = null) {
  const fr = frame(p[0], p[1], p[2]), x = fr.x, A = fr.area, mat = matIn || material(E, nu, t), co = sideCoefs(x), { B: Bm, om } = cstB(x);
  const K = new Float64Array(324);   // local first
  const add = (i, j, v) => { K[i * 18 + j] += v; };
  // membrane: A B' C B on the dofs (u, v) of node i at 6 i, 6 i + 1
  const mi = (k) => 6 * (k >> 1) + (k & 1);
  for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
    let s = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += Bm[i][a] * mat.C[i * 3 + j] * Bm[j][b];
    add(mi(a), mi(b), s * A);
  }
  // bending: sum over the three midpoints, weight A / 3; dofs (w, rx, ry) of node i at 6 i + 2 .. 4
  const bi = (k) => 6 * Math.floor(k / 3) + 2 + (k % 3);
  for (const [xi, eta] of MID) {
    const B = dktB(x, xi, eta, co);
    for (let a = 0; a < 9; a++) for (let b = 0; b < 9; b++) {
      let s = 0;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += B[i][a] * mat.D[i * 3 + j] * B[j][b];
      add(bi(a), bi(b), (s * A) / 3);
    }
  }
  // drilling: k_d sum_i (rz_i - om . (u, v))^2, k_d = gamma G t A / 3
  const G = E / (2 * (1 + nu)), kd = (gamma * G * t * A) / 3, row = new Float64Array(18);
  for (let i = 0; i < 3; i++) {
    row.fill(0); row[6 * i + 5] = 1;
    for (let k = 0; k < 6; k++) row[mi(k)] -= om[k];
    for (let a = 0; a < 18; a++) if (row[a] !== 0) for (let b = 0; b < 18; b++) if (row[b] !== 0) add(a, b, kd * row[a] * row[b]);
  }
  // to global axes: K_g = T' K T with T = blockdiag(R, R, R, R, R, R) (R rows e1, e2, e3)
  const R = [fr.e1, fr.e2, fr.e3], Kg = new Float64Array(324);
  const tmp = new Float64Array(324);
  // tmp = K T  (columns: for each 3-block column g, tmp[:, 3g + c] = sum_r K[:, 3g + r] R[r][c])
  for (let i = 0; i < 18; i++) for (let g = 0; g < 6; g++) for (let c = 0; c < 3; c++) tmp[i * 18 + 3 * g + c] = K[i * 18 + 3 * g] * R[0][c] + K[i * 18 + 3 * g + 1] * R[1][c] + K[i * 18 + 3 * g + 2] * R[2][c];
  for (let g = 0; g < 6; g++) for (let c = 0; c < 3; c++) for (let j = 0; j < 18; j++) Kg[(3 * g + c) * 18 + j] = R[0][c] * tmp[(3 * g) * 18 + j] + R[1][c] * tmp[(3 * g + 1) * 18 + j] + R[2][c] * tmp[(3 * g + 2) * 18 + j];
  return { K: Kg, fr, area: A, t, E, nu, Bm, om, co, mat, R };
}

/** Local movements (18) from global ones (18) of a facet. */
export function toLocal(f, ug) {
  const out = new Float64Array(18), R = f.R;
  for (let g = 0; g < 6; g++) for (let r = 0; r < 3; r++) out[3 * g + r] = R[r][0] * ug[3 * g] + R[r][1] * ug[3 * g + 1] + R[r][2] * ug[3 * g + 2];
  return out;
}
/** Global vector (18) from a local one. */
export function toGlobal(f, ul) {
  const out = new Float64Array(18), R = f.R;
  for (let g = 0; g < 6; g++) for (let c = 0; c < 3; c++) out[3 * g + c] = R[0][c] * ul[3 * g] + R[1][c] * ul[3 * g + 1] + R[2][c] * ul[3 * g + 2];
  return out;
}

/** Membrane strain (3), curvature kappa_w (3, at the centre) and the node curvatures (3 x 3: at nodes 1, 2, 3) of a facet from its local movements. */
export function strains(f, ul) {
  const um = [ul[0], ul[1], ul[6], ul[7], ul[12], ul[13]], eps = [0, 0, 0];
  for (let i = 0; i < 3; i++) for (let k = 0; k < 6; k++) eps[i] += f.Bm[i][k] * um[k];
  const wd = [ul[2], ul[3], ul[4], ul[8], ul[9], ul[10], ul[14], ul[15], ul[16]];
  const kap = (xi, eta) => { const B = dktB(f.fr.x, xi, eta, f.co), k = [0, 0, 0]; for (let i = 0; i < 3; i++) for (let a = 0; a < 9; a++) k[i] += B[i][a] * wd[a]; return k; };
  return { eps, kappa: kap(1 / 3, 1 / 3), nodeKappa: [kap(0, 0), kap(1, 0), kap(0, 1)] };
}

/** The resultants of a facet in local axes from its global movements and its initial strains: { N: [Nxx, Nyy, Nxy] (N/mm), M: [Mxx, Myy, Mxy] (N), nodeM }. e0 = initial membrane strain (3), k0 = initial curvature kappa_w (3). */
export function resultants(f, ug, e0 = null, k0 = null) {
  const s = strains(f, toLocal(f, ug)), ee = e0 || [0, 0, 0], kk = k0 || [0, 0, 0];
  const N = mul3(f.mat.C, [s.eps[0] - ee[0], s.eps[1] - ee[1], s.eps[2] - ee[2]]);
  const M = mul3(f.mat.D, [s.kappa[0] - kk[0], s.kappa[1] - kk[1], s.kappa[2] - kk[2]]);
  const nodeM = s.nodeKappa.map((kn) => mul3(f.mat.D, [kn[0] - kk[0], kn[1] - kk[1], kn[2] - kk[2]]));
  return { N, M, nodeM };
}

/** Equivalent nodal forces (GLOBAL, 18) of initial strains: membrane e0 = (e, e, 0) and curvature k0 = (c, c, 0): f = A B_m' C e0 + sum (A / 3) B_b' D k0. */
export function initialLoad(f, e0, k0) {
  const fl = new Float64Array(18), mi = (k) => 6 * (k >> 1) + (k & 1), bi = (k) => 6 * Math.floor(k / 3) + 2 + (k % 3);
  if (e0) { const s = mul3(f.mat.C, e0); for (let k = 0; k < 6; k++) fl[mi(k)] += f.area * (f.Bm[0][k] * s[0] + f.Bm[1][k] * s[1] + f.Bm[2][k] * s[2]); }
  if (k0) {
    const m = mul3(f.mat.D, k0);
    for (const [xi, eta] of MID) { const B = dktB(f.fr.x, xi, eta, f.co); for (let a = 0; a < 9; a++) fl[bi(a)] += (f.area / 3) * (B[0][a] * m[0] + B[1][a] * m[1] + B[2][a] * m[2]); }
  }
  return toGlobal(f, fl);
}

/** The principal values and the angle of a symmetric 2 x 2 tensor (xx, yy, xy): { max, min, ang (radians from x to the max axis) }. */
export function principal(xx, yy, xy) {
  const m = (xx + yy) / 2, r = Math.hypot((xx - yy) / 2, xy);
  return { max: m + r, min: m - r, ang: 0.5 * Math.atan2(2 * xy, xx - yy) };
}
