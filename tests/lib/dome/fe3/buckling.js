/* SPDX-License-Identifier: Apache-2.0 */
/**
 * buckling.js: linear (eigenvalue) buckling of the dome on its real shape and mesh (0.12.1 DOME.13, lane fe3-nonlinear). Host-free, 64-bit, plain loops.
 *
 * WHAT IT SOLVES. The shell analysis (analysis.js) gives the membrane forces N of a chosen load case on every facet. The geometric (initial-stress) stiffness K_g(N) of the
 * facet shell is built from them, and the load factors lambda at which (K + lambda K_g) loses its stiffness are the buckling loads of the PERFECT, linear-elastic shell:
 *        (K + lambda K_g) phi = 0        i.e.        K^-1 (-K_g) phi = (1 / lambda) phi.
 * lambda is a factor on the loads in force in that case (lambda = 1 means the shell buckles under the load it carries). This is the textbook linear stability problem
 * (Zienkiewicz and Taylor, The Finite Element Method, vol. 2, the chapter on stability of structures: K_sigma = integral of G' S G dA, S the stress matrix and G the derivatives
 * of the displacement field; Cook, Malkus, Plesha and Witt, Concepts and Applications of Finite Element Analysis, 4th ed., ch. 17 "Buckling": the stress stiffness and the
 * eigenproblem (K + lambda K_sigma) phi = 0). It is NOT a collapse analysis: imperfections, creep, cracking, plasticity and large movements before buckling are not in it.
 *
 * THE STRESS STIFFNESS OF THE FACET (written here from that formulation). The facet carries a constant membrane force N = [Nxx, Nyy, Nxy] (N/mm, tension +), in its own axes.
 *   - in-plane movements u and v: K_sigma = A (grad N_i)' [[Nxx, Nxy], [Nxy, Nyy]] (grad N_j), the constant-strain triangle's gradients, for u and for v;
 *   - the movement w along the normal: the same quadratic form on the slopes (w,x, w,y), which for the discrete Kirchhoff triangle are the rotation field it interpolates,
 *     w,x = -beta_x and w,y = -beta_y with (beta_x, beta_y) = (Hx, Hy)' q of Batoz, Bathe and Ho 1980 (the nine movements q = w, rx, ry of the three nodes). The product is a
 *     polynomial of degree 4, integrated exactly by the 7-point rule of degree 5 (Radon 1948; Cowper 1973). The rotations take part through the slopes, so the matrix is the
 *     stress stiffness of the same element that gives K.
 *   - the drilling rotation and the bending moments of the pre-buckling state carry no stress stiffness here (the moments of a thin shell's membrane state are small).
 *   - assembled in global axes by K = T' K_local T, ties and holds as the stiffness has them.
 * The pressure is taken as "dead" (not following the surface): the load stiffness of a following pressure is of the order t / R of the figure for the modes that matter
 * (wavelengths of a few sqrt(R t)), and is left out; the proofs below show the effect where it could be seen (a sphere under pressure).
 *
 * THE EIGENSOLVER. A = K^-1 (-K_g) is self-adjoint in the inner product x' K y, and its eigenvalues are 1 / lambda. The Lanczos method with full re-orthogonalisation in that inner product
 * (Lanczos 1950; Parlett, The Symmetric Eigenvalue Problem, ch. 13; Bathe, Finite Element Procedures, ch. 11) runs on the Cholesky factor the solver already has: K is factored ONCE and
 * a step is one back substitution plus one product with K_g and one with K. The largest positive Ritz values theta = 1 / lambda are the buckling loads; the tridiagonal matrix is
 * diagonalised by Jacobi rotations. A Ritz pair is "converged" when its residual in the K-norm is below `tol` of theta (the eigenvalue then has the error of the residual squared over
 * the gap to its neighbour). Negative theta are buckling under the REVERSED load and are not reported. The start vector depends on the node positions only, so renumbering the mesh
 * does not change what is found. For a shell with many modes of nearly the same load (a sphere), the lowest value converges first and the others follow slowly: all the Ritz pairs are
 * reported with their residuals.
 *
 * WHAT THE FIGURE IS NOT: the perfect shell's linear figure. Real shells buckle far below it (the reduction is the person's `knockdown`, shown beside it; with none typed no margin is printed).
 */
import { frame, hRows } from './element.js';
import { msg } from '../words.js';
import { meshDome } from './mesh.js';
import { ShellSystem, drive } from './system.js';
import { unitCases, geometry, totals } from './loads.js';
import { combinations } from './results.js';
import { supports } from './analysis.js';
import { pressureStiffness, sumMatrices } from './follow.js';
import { layerMatFn } from './layers.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// the 7-point rule of degree 5 on the triangle (Radon 1948): barycentric points and weights (sum 1)
const S15 = Math.sqrt(15);
const RULE7 = (() => {
  const a1 = (6 - S15) / 21, b1 = (9 + 2 * S15) / 21, w1 = (155 - S15) / 1200, a2 = (6 + S15) / 21, b2 = (9 - 2 * S15) / 21, w2 = (155 + S15) / 1200;
  return [[1 / 3, 1 / 3, 9 / 40], [a1, a1, w1], [a1, b1, w1], [b1, a1, w1], [a2, a2, w2], [a2, b2, w2], [b2, a2, w2]].map(([xi, eta, w]) => ({ xi, eta, w }));
})();

/**
 * The stress stiffness of one facet (GLOBAL axes, 18 x 18 row-major) for the membrane force Nl = [Nxx, Nyy, Nxy] (N/mm, tension +, the facet's own axes, as sys.recover gives).
 * f = element.js facet(). It is linear in Nl.
 */
export function geometricStiffness(f, Nl) { return rotateToGlobal(geometricStiffnessLocal(f, Nl), f.R); }

/** The same in the facet's OWN axes (before the turn to global ones): linear in Nl, so a stepping run keeps the three unit ones and turns their sum with the current frame (nonlin.js). */
export function geometricStiffnessLocal(f, Nl) {
  const x = f.fr.x, A = f.area, K = new Float64Array(324), nxx = Nl[0], nyy = Nl[1], nxy = Nl[2];
  const quad = (ax, ay, bx, by) => nxx * ax * bx + nxy * (ax * by + ay * bx) + nyy * ay * by;
  // in-plane: gradients of the three linear shape functions (cstB of element.js: dN/dx = b / 2A, dN/dy = c / 2A)
  const A2 = x[2] * x[5], X = [x[0], x[2], x[4]], Y = [x[1], x[3], x[5]], gx = [], gy = [];
  for (let i = 0; i < 3; i++) { const j = (i + 1) % 3, k = (i + 2) % 3; gx[i] = (Y[j] - Y[k]) / A2; gy[i] = (X[k] - X[j]) / A2; }
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const v = A * quad(gx[i], gy[i], gx[j], gy[j]);
    K[(6 * i) * 18 + 6 * j] += v; K[(6 * i + 1) * 18 + 6 * j + 1] += v;
  }
  // out of plane: the slopes of the Kirchhoff rotation field, integrated with the 7-point rule
  const bi = (k) => 6 * Math.floor(k / 3) + 2 + (k % 3);
  for (const { xi, eta, w } of RULE7) {
    const h = hRows(xi, eta, f.co), Hx = h.Hx, Hy = h.Hy;
    for (let a = 0; a < 9; a++) for (let b = 0; b < 9; b++) K[bi(a) * 18 + bi(b)] += w * A * quad(Hx[a], Hy[a], Hx[b], Hy[b]);
  }
  return K;
}

/** An 18 x 18 matrix in a facet's own axes to global ones: K_g = T' K T, T = blockdiag(R x 6), R with the rows e1, e2, e3 (arrays of 3). */
export function rotateToGlobal(K, R) {
  const tmp = new Float64Array(324), Kg = new Float64Array(324);
  for (let i = 0; i < 18; i++) for (let g = 0; g < 6; g++) for (let c = 0; c < 3; c++) tmp[i * 18 + 3 * g + c] = K[i * 18 + 3 * g] * R[0][c] + K[i * 18 + 3 * g + 1] * R[1][c] + K[i * 18 + 3 * g + 2] * R[2][c];
  for (let g = 0; g < 6; g++) for (let c = 0; c < 3; c++) for (let j = 0; j < 18; j++) Kg[(3 * g + c) * 18 + j] = R[0][c] * tmp[(3 * g) * 18 + j] + R[1][c] * tmp[(3 * g + 1) * 18 + j] + R[2][c] * tmp[(3 * g + 2) * 18 + j];
  return Kg;
}

/** The stress stiffness of every facet for the per-facet membrane forces N (Float64Array 3 M, local axes). → Array of Float64Array(324). */
export function stressStiffness(sys, N) {
  const out = new Array(sys.M);
  for (let e = 0; e < sys.M; e++) out[e] = geometricStiffness(sys.facets[e], [N[3 * e], N[3 * e + 1], N[3 * e + 2]]);
  return out;
}

/** The operators on reduced vectors (length sys.n): K x, expand to nodes, K_g x. Plain loops. */
export function operators(sys, Kg) {
  const { n, N, M, dof, rep, Ap, Ai, Ax } = sys, T = sys.m.T, U = new Float64Array(6 * N), Q = new Float64Array(6 * N), ug = new Float64Array(18);
  const expand = (x, out = new Float64Array(6 * N)) => {
    for (let nd = 0; nd < N; nd++) for (let c = 0; c < 6; c++) {
      let v = 0; const r = rep[nd];
      if (r) { for (let i = 0; i < r.length; i++) { const d = dof[6 * r[i][0] + c]; if (d >= 0) v += r[i][1] * x[d]; } } else { const d = dof[6 * nd + c]; if (d >= 0) v = x[d]; }
      out[6 * nd + c] = v;
    }
    return out;
  };
  const Kmul = (x, y) => {
    y.fill(0);
    for (let j = 0; j < n; j++) { const xj = x[j]; let s = 0; for (let p = Ap[j]; p < Ap[j + 1]; p++) { const i = Ai[p], a = Ax[p]; if (i === j) { y[j] += a * xj; } else { y[i] += a * xj; s += a * x[i]; } } y[j] += s; }
    return y;
  };
  const KgMul = (x, y) => {   // y = reduce(Kg expand(x))
    expand(x, U); Q.fill(0);
    for (let e = 0; e < M; e++) {
      for (let k = 0; k < 3; k++) for (let c = 0; c < 6; c++) ug[6 * k + c] = U[6 * T[3 * e + k] + c];
      const K = Kg[e];
      for (let a = 0; a < 18; a++) { let s = 0; for (let b = 0; b < 18; b++) s += K[a * 18 + b] * ug[b]; Q[6 * T[3 * e + ((a / 6) | 0)] + (a % 6)] += s; }
    }
    const r = sys.reduce(Q); y.set(r); return y;
  };
  return { expand, Kmul, KgMul };
}

/** Eigenvalues (descending) and vectors (columns of V as V[i][k]) of a symmetric matrix given as rows, by cyclic Jacobi rotations. */
function jacobi(Ain) {
  const m = Ain.length, A = Ain.map((r) => Float64Array.from(r)), V = Array.from({ length: m }, (_, i) => { const r = new Float64Array(m); r[i] = 1; return r; });
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0; for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) off += A[i][j] * A[i][j];
    if (off < 1e-30) break;
    for (let p = 0; p < m - 1; p++) for (let q = p + 1; q < m; q++) {
      const apq = A[p][q]; if (Math.abs(apq) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * apq), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < m; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < m; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < m; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  const idx = Array.from({ length: m }, (_, i) => i).sort((a, b) => A[b][b] - A[a][a]);
  return { values: idx.map((i) => A[i][i]), vectors: idx.map((i) => Float64Array.from(V.map((r) => r[i]))) };
}

/** A start vector in reduced coordinates that depends on the node POSITIONS only (so renumbering does not change what is found). */
function startVector(sys) {
  const x = new Float64Array(sys.n), X = sys.m.X;
  for (let nd = 0; nd < sys.N; nd++) {
    if (sys.rep[nd]) continue;
    for (let c = 0; c < 6; c++) {
      const d = sys.dof[6 * nd + c]; if (d < 0) continue;
      // a deterministic hash of the position and component, in [-1, 1]
      const s = Math.sin(X[3 * nd] * 12.9898e-3 + X[3 * nd + 1] * 78.233e-3 + X[3 * nd + 2] * 37.719e-3 + (c + 1) * 4.1414) * 43758.5453;
      x[d] = 2 * (s - Math.floor(s)) - 1;
    }
  }
  return x;
}

/**
 * Generator: the lowest buckling load factors of a factored ShellSystem and the stress stiffness Kg (stressStiffness()). Yields { stage: 'buckling', frac, step }.
 * Returns { lambdas: [..] ascending (positive only, the first `modes`), pairs: [{ lambda, theta, residual (relative), converged, y (reduced vector, K-orthonormal) }], steps, converged, positive (how many positive Ritz values),
 *   ops }. opt: { modes = 3, maxSteps = 200, tol = 1e-5, check = 10 }.
 */
export function* bucklingEigen(sys, Kg, opt = {}) {
  const modes = opt.modes || 3, maxSteps = Math.min(opt.maxSteps || 200, sys.n), tol = opt.tol || 1e-5, check = opt.check || 10, n = sys.n;
  const ops = operators(sys, Kg), Q = [], KQ = [], al = [], be = [];
  const dotK = (a, Kb) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * Kb[i]; return s; };
  let q = startVector(sys), Kq = ops.Kmul(q, new Float64Array(n)), nrm = Math.sqrt(dotK(q, Kq));
  if (!(nrm > 0)) return { lambdas: [], pairs: [], steps: 0, converged: true, positive: 0, ops };
  for (let i = 0; i < n; i++) { q[i] /= nrm; Kq[i] /= nrm; }
  Q.push(q); KQ.push(Kq);
  const w = new Float64Array(n), z = new Float64Array(n);
  let result = null, steps = 0;
  const ritz = (m, beta) => {
    const Tm = Array.from({ length: m }, (_, i) => { const r = new Float64Array(m); r[i] = al[i]; if (i > 0) r[i - 1] = be[i - 1]; if (i < m - 1) r[i + 1] = be[i]; return r; });
    const eg = jacobi(Tm), pairs = [];
    for (let k = 0; k < m; k++) {
      const th = eg.values[k]; if (!(th > 0)) break;
      const res = Math.abs(beta * eg.vectors[k][m - 1]) / th;
      pairs.push({ theta: th, lambda: 1 / th, residual: res, s: eg.vectors[k] });
    }
    return pairs;
  };
  for (let j = 0; j < maxSteps; j++) {
    // w = K^-1 (-Kg q_j)
    ops.KgMul(Q[j], z); for (let i = 0; i < n; i++) z[i] = -z[i];
    w.set(z); sys.F.solve(w);
    const alpha = dotK(w, KQ[j]); al.push(alpha);
    for (let i = 0; i < n; i++) w[i] -= alpha * Q[j][i] + (j > 0 ? be[j - 1] * Q[j - 1][i] : 0);
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k <= j; k++) { const c = dotK(w, KQ[k]); if (c !== 0) for (let i = 0; i < n; i++) w[i] -= c * Q[k][i]; }
    const Kw = ops.Kmul(w, new Float64Array(n)), beta = Math.sqrt(Math.max(0, dotK(w, Kw)));
    steps = j + 1;
    const m = j + 1, last = m === maxSteps || !(beta > 1e-12 * Math.abs(alpha || 1));
    if (m >= modes && (m % check === 0 || last)) {
      const pr = ritz(m, beta), top = pr.slice(0, modes);
      const done = top.length >= modes && top.every((p) => p.residual < tol);
      if (done || last) { result = { pairs: pr, m, beta, done }; break; }
      yield { stage: 'buckling', frac: Math.min(0.95, m / maxSteps), step: m, lambda: top.length ? top[0].lambda : null };
    } else if (last) { result = { pairs: ritz(m, beta), m, beta, done: false }; break; }
    if (!(beta > 0)) break;
    be.push(beta);
    const qn = new Float64Array(n); for (let i = 0; i < n; i++) qn[i] = w[i] / beta;
    for (let i = 0; i < n; i++) Kw[i] /= beta;
    Q.push(qn); KQ.push(Kw);
    if (j % 5 === 0) yield { stage: 'buckling', frac: Math.min(0.95, (j + 1) / maxSteps), step: j + 1 };
  }
  if (!result) { const m = al.length; result = { pairs: ritz(m, be[m - 1] || 0), m, beta: be[m - 1] || 0, done: false }; }
  // Ritz vectors: y = Q s
  const m = result.m, out = [];
  for (const p of result.pairs.slice(0, Math.max(modes, 1))) {
    const y = new Float64Array(n); for (let k = 0; k < m; k++) { const s = p.s[k]; if (s !== 0) for (let i = 0; i < n; i++) y[i] += s * Q[k][i]; }
    out.push({ lambda: p.lambda, theta: p.theta, residual: p.residual, converged: p.residual < tol, y });
  }
  return { lambdas: out.map((p) => p.lambda), pairs: out, steps, converged: result.done && out.length >= modes, positive: result.pairs.length, ops, tol };
}

/** The outward-ish node normals (area weighted from the facets round the node) for the signed mode field. */
export function nodeNormals(mesh) {
  const nn = new Float64Array(3 * mesh.N), T = mesh.T, X = mesh.X;
  for (let e = 0; e < mesh.M; e++) {
    const a = T[3 * e], b = T[3 * e + 1], c = T[3 * e + 2];
    const ux = X[3 * b] - X[3 * a], uy = X[3 * b + 1] - X[3 * a + 1], uz = X[3 * b + 2] - X[3 * a + 2], vx = X[3 * c] - X[3 * a], vy = X[3 * c + 1] - X[3 * a + 1], vz = X[3 * c + 2] - X[3 * a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { nn[3 * k] += nx; nn[3 * k + 1] += ny; nn[3 * k + 2] += nz; }
  }
  for (let k = 0; k < mesh.N; k++) { const l = Math.hypot(nn[3 * k], nn[3 * k + 1], nn[3 * k + 2]) || 1; nn[3 * k] /= l; nn[3 * k + 1] /= l; nn[3 * k + 2] /= l; }
  return nn;
}

/** Per-node fields of a mode (expanded movements U, 6 N): the signed movement along the surface normal and the size of the translation, both scaled so the largest size is 1. */
export function modeFields(mesh, U, normals = nodeNormals(mesh)) {
  const sgn = new Float64Array(mesh.N), mag = new Float64Array(mesh.N); let mx = 0;
  for (let k = 0; k < mesh.N; k++) { if (!mesh.used[k]) continue; mx = Math.max(mx, Math.hypot(U[6 * k], U[6 * k + 1], U[6 * k + 2])); }
  mx = mx || 1;
  for (let k = 0; k < mesh.N; k++) { const ux = U[6 * k] / mx, uy = U[6 * k + 1] / mx, uz = U[6 * k + 2] / mx; mag[k] = Math.hypot(ux, uy, uz); sgn[k] = ux * normals[3 * k] + uy * normals[3 * k + 1] + uz * normals[3 * k + 2]; }
  return { normal: sgn, size: mag };
}

// ---------------------------------------------------------------------------------------------------------------- the shell set-up shared with cracked.js
/**
 * Generator: mesh, supports, system (prepared and factored) and the unit cases of a design, as analysis.js does it. opt as analysisSteps (+ `E` override, `mesh`). Yields { stage, frac }.
 * Returns { mesh, sup, sys, geo, uc, E, nu, tMesh }.
 */
export function* shellSetup(d, opt = {}) {
  const t0 = now(), E = opt.E || d.modulus, nu = d.poisson;
  yield { stage: 'mesh', frac: 0 };
  const mesh = opt.mesh || meshDome(d, opt), tMesh = now() - t0;
  if (!mesh.M) throw new Error(msg('dome.lib.fe.empty'));
  const sup = supports(mesh, d, E, opt.baseFix || d.baseFix, opt.footing || 'beam', opt);
  const sys = new ShellSystem({ X: mesh.X, T: mesh.T, th: mesh.th, E, nu, rep: mesh.rep, fixed: sup.fixed, springs: sup.springs, beams: sup.beams, matFn: opt.noLayers ? null : layerMatFn(mesh, d, { ...opt, E }) });
  yield* sys.prepare();
  yield* sys.factor();
  const geo = geometry(mesh), uc = unitCases(mesh, d, opt, geo);
  return { mesh, sup, sys, geo, uc, E, nu, tMesh };
}

/** Solve one unit case of a set-up: { U, N, M, nodeM, applied }. */
export function solveUnit(ctx, id) {
  const { sys, uc, mesh } = ctx, c = uc.cases[id];
  const F = c.F || sys.initialForces(c.e0 || null, c.k0 || null), U = sys.solve(F), rc = sys.recover(U, c.e0 || null, c.k0 || null);
  return { U, N: rc.N, M: rc.M, nodeM: rc.nodeM, applied: totals(mesh, F), F, e0: !!c.e0 || !!c.k0 };
}

/** The wind pressure of a combination per facet (N/mm2 along the outward normal, factors in), null when the combination has no wind term. */
export function windPressure(ctx, cb) {
  const w = ctx.uc.cases.wind; if (!w || !w.q) return null;
  let f = 0; for (let k = 0; k < cb.terms.length; k++) if (cb.terms[k][0] === 'wind') f += cb.terms[k][1];
  if (f === 0) return null;
  const q = new Float64Array(w.q.length); for (let i = 0; i < q.length; i++) q[i] = f * w.q[i];
  return q;
}

/**
 * The pressure of a combination that FOLLOWS the shell, per facet (N/mm2 along the outward normal, factors in): the wind's when the person asked for it (`windFollows`), and always the earth's (a
 * soil pressure stays normal to the shell: DOME.33 second pass); snow and own weight are gravity and never follow. null when none. `ids` lists the unit-case ids it took over from the dead-load force.
 */
export function followingPressure(ctx, cb, windFollows) {
  let q = null; const ids = [];
  for (const id of ['wind', 'earth']) {
    if (id === 'wind' && !windFollows) continue;
    const c = ctx.uc.cases[id]; if (!c || !c.q) continue;
    let f = 0; for (let k = 0; k < cb.terms.length; k++) if (cb.terms[k][0] === id) f += cb.terms[k][1];
    if (f === 0) continue;
    if (!q) q = new Float64Array(c.q.length);
    for (let i = 0; i < q.length; i++) q[i] += f * c.q[i];
    ids.push(id);
  }
  return q ? { q, ids } : null;
}

/** The combination record for an id ('dead', 'snow', 'wind', 'combo:...', ...) of a design; null when it does not exist. The default for buckling is the governing gravity case: snow when there is snow, else dead. */
export function pickCombination(d, opt, id = null) {
  const list = combinations(d, opt);
  if (!id) id = list.some((c) => c.id === 'snow') ? 'snow' : 'dead';
  return list.find((c) => c.id === id) || null;
}

/**
 * Generator: the buckling analysis of a design. opt: as analysisSteps, plus `case` (a combination id: default the governing gravity case), `modes` (3), `maxSteps` (200), `tol`, and
 * `prestress` (tests: a function (x, y, z) -> [Sxx, Syy, Szz, Sxy, Syz, Szx] in N/mm, the membrane force tensor in GLOBAL axes, used INSTEAD of the case's forces), `ctx` (a ready set-up).
 * Returns { kind: 'buckling', case, label, load { vertical (kN), plan (m2), surface (m2) }, modes: [{ n, lambda, residual, converged, pressurePlan (kPa), pressureSurface (kPa) }], knockdown, converged, steps,
 *   positive, fields: { mode1, mode2, mode3 (signed movement along the normal, scaled), size1.. }, mesh, stats, timing, notes }.
 */
export function* bucklingSteps(d, opt = {}) {
  const t0 = now();
  const ctx = opt.ctx || (yield* shellSetup(d, opt)), { mesh, sys, geo } = ctx;
  const notes = [];
  let Nf, cb = null, load = { vertical: 0 };
  if (opt.prestress) {
    Nf = new Float64Array(3 * mesh.M);
    for (let e = 0; e < mesh.M; e++) {
      const S = opt.prestress(geo.cen[3 * e], geo.cen[3 * e + 1], geo.cen[3 * e + 2]), R = sys.facets[e].R, g = [[S[0], S[3], S[5]], [S[3], S[1], S[4]], [S[5], S[4], S[2]]];
      const ten = (a, b) => { let s = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += R[a][i] * g[i][j] * R[b][j]; return s; };
      Nf[3 * e] = ten(0, 0); Nf[3 * e + 1] = ten(1, 1); Nf[3 * e + 2] = ten(0, 1);
    }
  } else {
    cb = pickCombination(d, opt, opt.case);
    if (!cb) throw new Error(msg('dome.lib.fe.nocase', { id: opt.case }));
    Nf = new Float64Array(3 * mesh.M); let fz = 0;
    yield { stage: 'solve', frac: 0 };
    const ids = [...new Set(cb.terms.map(([id]) => id))], sol = {};
    for (let k = 0; k < ids.length; k++) { sol[ids[k]] = solveUnit(ctx, ids[k]); yield { stage: 'solve', frac: (k + 1) / ids.length }; }
    for (const [id, f] of cb.terms) { const u = sol[id]; if (!u || f === 0) continue; for (let i = 0; i < Nf.length; i++) Nf[i] += f * u.N[i]; fz += f * u.applied.fz; }
    load.vertical = -fz / 1000;
  }
  let plan = 0, surface = 0; for (let e = 0; e < mesh.M; e++) { surface += geo.area[e]; if (geo.nrm[3 * e + 2] > 0) plan += geo.area[e] * geo.nrm[3 * e + 2]; }
  load.plan = plan / 1e6; load.surface = surface / 1e6;
  let compressive = false; for (let e = 0; e < mesh.M; e++) if (Nf[3 * e] + Nf[3 * e + 1] < 0) { compressive = true; break; }
  if (!compressive) notes.push({ code: 'fe3.buck.nocomp' });
  yield { stage: 'buckling', frac: 0 };
  const tK = now();
  let Kg = stressStiffness(sys, Nf), followed = false;
  // 0.12.1 (DOME.33): a wind pressure that stays normal to the shell adds its load stiffness (follow.js); gravity loads do not follow, so only the wind terms of the case
  if (cb) {
    const fp = followingPressure(ctx, cb, !!opt.following);
    if (fp) { Kg = sumMatrices(Kg, pressureStiffness(mesh.X, mesh.T, fp.q)); followed = true; } else if (opt.following) notes.push({ code: 'fe3.buck.nofollow' });
  }
  const eig = yield* bucklingEigen(sys, Kg, { modes: opt.modes || 3, maxSteps: opt.maxSteps || 200, tol: opt.tol || 1e-5 });
  const kd = Number(d.knockdown) > 0 ? Number(d.knockdown) : null;
  const normals = nodeNormals(mesh), fields = {}, modes = [];
  const pairs = eig.pairs.slice(0, opt.modes || 3);
  for (let k = 0; k < pairs.length; k++) {
    const p = pairs[k], Ue = eig.ops.expand(p.y), mf = modeFields(mesh, Ue, normals);
    fields['mode' + (k + 1)] = mf.normal; fields['size' + (k + 1)] = mf.size;
    // the factored load in force x lambda: the equivalent pressure where it has a meaning (the vertical load of the case spread on the plan and on the surface)
    modes.push({ n: k + 1, lambda: p.lambda, residual: p.residual, converged: p.converged, reduced: kd ? p.lambda * kd : null, pressurePlan: load.plan > 0 && load.vertical > 0 ? (p.lambda * load.vertical) / load.plan : null, pressureSurface: load.surface > 0 && load.vertical > 0 ? (p.lambda * load.vertical) / load.surface : null });
  }
  if (!pairs.length && compressive) notes.push({ code: 'fe3.buck.none' });
  const res = {
    kind: 'buckling', following: followed, case: cb ? cb.id : 'given', label: cb ? cb.label : null, terms: cb ? cb.terms : null, load, modes, knockdown: kd, converged: !!eig.converged, steps: eig.steps, positive: eig.positive, tol: eig.tol,
    fields, mesh: { N: mesh.N, M: mesh.M, X: mesh.X, T: mesh.T, th: mesh.th, kind: mesh.kind }, notes,
    stats: { ...sys.stats, ...(mesh.stats || {}), elements: mesh.M, nodes: mesh.N, hmin: mesh.h0, hmax: mesh.hmax },
    timing: { meshMs: ctx.tMesh || 0, factorMs: sys.stats.factorMs, eigenMs: now() - tK, totalMs: now() - t0 },
  };
  if (opt.keepSystem) { res.sys = sys; res.ctx = ctx; res.eig = eig; res.Kg = Kg; res.N = Nf; }
  return res;
}

/** Run the buckling analysis at once (a worker, Node). */
export function runBuckling(d, opt = {}, onProgress = null) { return drive(bucklingSteps(d, opt), onProgress); }
