/* SPDX-License-Identifier: Apache-2.0 */
/**
 * follow.js: the load stiffness of a pressure that stays normal to the deformed shell (0.12.1 DOME.33). Host-free, 64-bit, plain `for` loops.
 * A pressure p that stays normal to the deformed facet is the load  F_k = q a / 3  on each node k, a = the facet's vector area (1/2) (x2 - x1) x (x3 - x1),
 * q the pressure along the outward normal (inward pressure: q < 0). Its derivative gives the LOAD STIFFNESS K_p = -dF/dx: the block (k, i) is
 * -(q / 6) S(x_{i+2} - x_{i+1}) with S(v) d = v x d. The element matrix is not symmetric; its symmetric part (K + K')/2 is used (exact for a pressure on a surface held
 * closed by its supports, the usual practice: Hibbitt, "Some follower forces and load stiffness", IJNME 14 (1979) 937-941; Bathe, Finite Element Procedures, sec. 6.5;
 * Zienkiewicz and Taylor vol. 2, pressure loads). It is added to the stress stiffness K_g, so (K + lambda (K_g + K_p)) phi = 0 is the buckling problem of a following
 * pressure. Textbook test: a ring under external pressure, dead 4 D / R^3 (n = 2), following 3 D / R^3 (Timoshenko and Gere, Theory of Elastic Stability, 2nd ed., sec. 7.2).
 */
const skewBlock = (v, s, out, r0, c0, stride) => {
  // adds s * S(v) to the 3 x 3 block at (r0, c0) of a matrix with `stride` columns
  out[r0 * stride + c0 + 1] -= s * v[2]; out[r0 * stride + c0 + 2] += s * v[1];
  out[(r0 + 1) * stride + c0] += s * v[2]; out[(r0 + 1) * stride + c0 + 2] -= s * v[0];
  out[(r0 + 2) * stride + c0] -= s * v[1]; out[(r0 + 2) * stride + c0 + 1] += s * v[0];
};

/**
 * The symmetric load stiffness of a pressure q (per facet, N/mm2 along the facet's normal, + outward) at the positions X: Array(M) of Float64Array(324) (18 x 18, global axes,
 * only the translations used). Linear in q.
 */
export function pressureStiffness(X, T, q) {
  const M = T.length / 3, out = new Array(M), B = new Float64Array(324);
  for (let e = 0; e < M; e++) {
    const K = new Float64Array(324); out[e] = K;
    const qe = q[e]; if (!qe) continue;
    B.fill(0);
    const x = [[], [], []];
    for (let k = 0; k < 3; k++) { const n = T[3 * e + k]; x[k] = [X[3 * n], X[3 * n + 1], X[3 * n + 2]]; }
    // B(k, i) = -(q / 6) S(x_{i+2} - x_{i+1}) for every k (6 x 6 node blocks of the 18 x 18, translations at 6 k .. 6 k + 2)
    for (let i = 0; i < 3; i++) {
      const a = x[(i + 2) % 3], b = x[(i + 1) % 3], v = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      for (let k = 0; k < 3; k++) skewBlock(v, -qe / 6, B, 6 * k, 6 * i, 18);
    }
    for (let r = 0; r < 18; r++) for (let c = 0; c < 18; c++) K[r * 18 + c] = 0.5 * (B[r * 18 + c] + B[c * 18 + r]);
  }
  return out;
}

/** The nodal forces (6 N) of a following pressure q on the geometry X: q a / 3 on each node of a facet. */
export function followForces(X, T, q, N) {
  const F = new Float64Array(6 * N), M = T.length / 3;
  for (let e = 0; e < M; e++) {
    const qe = q[e]; if (!qe) continue;
    const a = T[3 * e], b = T[3 * e + 1], c = T[3 * e + 2];
    const ux = X[3 * b] - X[3 * a], uy = X[3 * b + 1] - X[3 * a + 1], uz = X[3 * b + 2] - X[3 * a + 2], vx = X[3 * c] - X[3 * a], vy = X[3 * c + 1] - X[3 * a + 1], vz = X[3 * c + 2] - X[3 * a + 2];
    const ax = (uy * vz - uz * vy) / 2, ay = (uz * vx - ux * vz) / 2, az = (ux * vy - uy * vx) / 2;
    for (let k = 0; k < 3; k++) { const n = T[3 * e + k]; F[6 * n] += (qe * ax) / 3; F[6 * n + 1] += (qe * ay) / 3; F[6 * n + 2] += (qe * az) / 3; }
  }
  return F;
}

/** Add element matrices (18 x 18 global, one per facet) into the assembled matrix of a prepared system (the scatter of ShellSystem.prepare). */
export function addElementMatrices(sys, list) {
  const { Ap, Ai, Ax, dof, rep } = sys, T = sys.m.T, M = sys.M;
  const find = (row, col) => { let lo = Ap[col], hi = Ap[col + 1] - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (Ai[mid] < row) lo = mid + 1; else hi = mid; } return lo; };
  const lst = new Array(18);
  for (let e = 0; e < M; e++) {
    const K = list[e]; if (!K) continue;
    for (let a = 0; a < 18; a++) {
      const node = T[3 * e + ((a / 6) | 0)], c = a % 6, tt = rep[node] || [[node, 1]], l = [];
      for (let t = 0; t < tt.length; t++) { const d = dof[6 * tt[t][0] + c]; if (d >= 0) l.push(d, tt[t][1]); }
      lst[a] = l;
    }
    for (let a = 0; a < 18; a++) {
      const la = lst[a]; if (!la.length) continue;
      for (let b = 0; b < 18; b++) {
        const lb = lst[b]; if (!lb.length) continue;
        const kab = K[a * 18 + b]; if (kab === 0) continue;
        for (let i = 0; i < la.length; i += 2) for (let j = 0; j < lb.length; j += 2) { const di = la[i], dj = lb[j]; if (di > dj) continue; Ax[find(di, dj)] += kab * la[i + 1] * lb[j + 1]; }
      }
    }
  }
}

/** Sum of two lists of 18 x 18 matrices (plain loops). */
export function sumMatrices(A, B) {
  const out = new Array(A.length);
  for (let e = 0; e < A.length; e++) { const K = Float64Array.from(A[e]); if (B && B[e]) for (let i = 0; i < 324; i++) K[i] += B[e][i]; out[e] = K; }
  return out;
}

