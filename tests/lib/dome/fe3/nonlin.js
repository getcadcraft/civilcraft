/* SPDX-License-Identifier: Apache-2.0 */
/**
 * nonlin.js: buckling with imperfections and with a pressure that follows the shell (0.12.1 DOME.33, row DOME.15 lane shell). Host-free, 64-bit, plain `for` loops only
 * (Node 24 gave a wrong index in a forEach assembly loop once: no callback loops in assembly code here).
 *
 * 1. FOLLOWING PRESSURE (load stiffness). A pressure p that stays normal to the deformed facet is the load  F_k = q a / 3  on each node k, a = the facet's vector area
 *    (1/2) (x2 - x1) x (x3 - x1) = (1/2) (x1 x x2 + x2 x x3 + x3 x x1), q the pressure along the outward normal (inward pressure: q < 0). Its derivative gives the LOAD STIFFNESS
 *    K_p = -dF/dx:  the block (k, i) is  -(q / 6) S(x_{i+2} - x_{i+1})  with S(v) d = v x d (so d a / d x_i d = (1/2) (x_{i+2} - x_{i+1}) x d). The element matrix is not
 *    symmetric; its symmetric part  (K + K')/2  is used (exact for a pressure on a surface held closed by its supports, the usual practice: Hibbitt, "Some follower forces and load
 *    stiffness", IJNME 14 (1979) 937-941; Bathe, Finite Element Procedures, sec. 6.5; Zienkiewicz and Taylor vol. 2, pressure loads). It is added to the stress stiffness K_g, so
 *    (K + lambda (K_g + K_p)) phi = 0 is the buckling problem of a following pressure. Textbook test: a ring under external pressure, dead 4 D / R^3 (n = 2), following 3 D / R^3
 *    (Timoshenko and Gere, Theory of Elastic Stability, 2nd ed., sec. 7.2).
 *
 * 2. IMPERFECT SHELL, LIMIT LOAD. The imperfection has the shape of the first buckling mode (translations, scaled so its largest movement along the normal is `amp` mm: the person
 *    types it, the starting figure is the shell thickness / 2, OURS, not from a standard). The load is then raised in steps (updated Lagrangian, small steps): each step builds the
 *    tangent stiffness K_T = K + K_g(N now) + K_p of the CURRENT geometry (translations added to the node positions, membrane forces carried as global tensors and turned into each
 *    facet's new axes), solves for the increment and updates both. The limit load is the last load at which K_T is still positive definite (the Cholesky factor fails at the limit or
 *    at a bifurcation); a failing step is halved down to 1/400 of the clean figure. The knock-down is that limit over the clean linear figure. For the PERFECT shell (amp = 0)
 *    the stepping must find the linear figure again: that is the textbook check (Zoelly's hemisphere, Timoshenko and Gere sec. 11.2). The method is the incremental-iterative
 *    tracing of an equilibrium path (Riks / Crisfield, Non-linear Finite Element Analysis of Solids and Structures vol. 1, ch. 9) reduced to its simplest form: no equilibrium
 *    iterations inside a step, so many small steps; the figure is for ONE imperfection shape, not the worst one.
 */
import { ShellSystem, drive } from './system.js';
import { facet, frame, toLocal, toGlobal, strains } from './element.js';
import { stressStiffness, geometricStiffnessLocal, rotateToGlobal, bucklingEigen, nodeNormals, shellSetup, pickCombination, windPressure, followingPressure } from './buckling.js';
import { msg } from '../words.js';
import { pressureStiffness, followForces, addElementMatrices, sumMatrices } from './follow.js';
export { pressureStiffness, followForces, addElementMatrices, sumMatrices };

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Membrane force tensors: local [Nxx, Nyy, Nxy] of facet axes R (rows e1, e2) -> global 6 numbers (xx, yy, zz, xy, yz, zx) and back. */
const toGlobalTensor = (R, Nl, out, o) => {
  const e1 = R[0], e2 = R[1];
  out[o] = Nl[0] * e1[0] * e1[0] + Nl[1] * e2[0] * e2[0] + 2 * Nl[2] * e1[0] * e2[0];
  out[o + 1] = Nl[0] * e1[1] * e1[1] + Nl[1] * e2[1] * e2[1] + 2 * Nl[2] * e1[1] * e2[1];
  out[o + 2] = Nl[0] * e1[2] * e1[2] + Nl[1] * e2[2] * e2[2] + 2 * Nl[2] * e1[2] * e2[2];
  out[o + 3] = Nl[0] * e1[0] * e1[1] + Nl[1] * e2[0] * e2[1] + Nl[2] * (e1[0] * e2[1] + e1[1] * e2[0]);
  out[o + 4] = Nl[0] * e1[1] * e1[2] + Nl[1] * e2[1] * e2[2] + Nl[2] * (e1[1] * e2[2] + e1[2] * e2[1]);
  out[o + 5] = Nl[0] * e1[2] * e1[0] + Nl[1] * e2[2] * e2[0] + Nl[2] * (e1[2] * e2[0] + e1[0] * e2[2]);
};
const toLocalTensor = (R, G, o) => {
  const g = [[G[o], G[o + 3], G[o + 5]], [G[o + 3], G[o + 1], G[o + 4]], [G[o + 5], G[o + 4], G[o + 2]]];
  const ten = (a, b) => { let s = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += R[a][i] * g[i][j] * R[b][j]; return s; };
  return [ten(0, 0), ten(1, 1), ten(0, 1)];
};


/** The rotation vector of a rotation matrix (9, row-major): the axis times the angle (exact; the small-angle skew part is used below 1e-8). */
export function rotVec(R) {
  const tr = R[0] + R[4] + R[8], v = [R[7] - R[5], R[2] - R[6], R[3] - R[1]], s = Math.hypot(v[0], v[1], v[2]) / 2;
  if (s < 1e-8) return [v[0] / 2, v[1] / 2, v[2] / 2];
  const th = Math.atan2(s, (tr - 1) / 2), k = th / (2 * s);
  if (tr - 1 < -1.999999) { // near a half turn: from the diagonal
    const a = [Math.sqrt(Math.max(0, (R[0] + 1) / 2)), Math.sqrt(Math.max(0, (R[4] + 1) / 2)), Math.sqrt(Math.max(0, (R[8] + 1) / 2))];
    return [a[0] * th, (v[1] >= 0 ? 1 : -1) * a[1] * th, (v[2] >= 0 ? 1 : -1) * a[2] * th];
  }
  return [v[0] * k, v[1] * k, v[2] * k];
}
/** Rn[n] <- exp([w]) Rn[n] (Rodrigues), w the global rotation increment of node n. */
export function composeRot(Rn, n, wx, wy, wz) {
  const th = Math.hypot(wx, wy, wz); if (th < 1e-300) return;
  const o = 9 * n, a = Math.sin(th) / th, b = (1 - Math.cos(th)) / (th * th);
  const W = [0, -wz, wy, wz, 0, -wx, -wy, wx, 0], E = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let w2 = 0; for (let m = 0; m < 3; m++) w2 += W[3 * i + m] * W[3 * m + j]; E[3 * i + j] = (i === j ? 1 : 0) + a * W[3 * i + j] + b * w2; }
  const out = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s2 = 0; for (let m = 0; m < 3; m++) s2 += E[3 * i + m] * Rn[o + 3 * m + j]; out[3 * i + j] = s2; }
  for (let i = 0; i < 9; i++) Rn[o + i] = out[i];
}

const buildSystem = (m, X) => new ShellSystem({ X, T: m.T, th: m.th, E: m.E, nu: m.nu, rep: m.rep, fixed: m.fixed, springs: m.springs || [], beams: m.beams || [], matFn: m.matFn || null });

/**
 * Generator: the clean buckling load and the limit load of the imperfect shell. model = { X (mm), T, th, E, nu, rep, fixed, springs, beams, F (6 N fixed forces for load factor 1, or null), q (Float64Array M, a following pressure for
 * factor 1, or null) }; opt = { amp (mm: 0 = the perfect shell), steps (default 16), maxFactor (default 1.3: stop when the load passes this times the clean figure), minStepShare (1/400), maxMs }.
 * Returns { clean (lambda of the linear problem), limit (load factor at the limit), knockdown (limit / clean), limited (true when the K_T lost positive definiteness), path: [{ lambda, share, move }], steps, imperfection { amp, shape: 'mode 1' }, timing }.
 */
export function* limitLoad(model, opt = {}) {
  const t0 = now(), N = model.X.length / 3, M = model.T.length / 3, amp = Number(opt.amp) || 0, nSteps = opt.steps || 16, maxF = opt.maxFactor || 1.3, minShare = opt.minStepShare || 1 / 400;
  const q = model.q || null, Ffix = model.F || new Float64Array(6 * N);
  const scaled = (qq, f) => { const o = new Float64Array(qq.length); for (let i = 0; i < o.length; i++) o[i] = qq[i] * f; return o; };
  const loadAt = (X) => { const F = Float64Array.from(Ffix); if (q) { const f = followForces(X, model.T, q, N); for (let i = 0; i < F.length; i++) F[i] += f[i]; } return F; };
  // the clean figure: the linear solution at load factor 1, the stress stiffness plus the load stiffness
  yield { stage: 'imperfect', frac: 0 };
  const sys0 = buildSystem(model, model.X); yield* sys0.prepare(); yield* sys0.factor();
  const U0 = sys0.solve(loadAt(model.X)), rc0 = sys0.recover(U0);
  let Kg0 = stressStiffness(sys0, rc0.N); if (q) Kg0 = sumMatrices(Kg0, pressureStiffness(model.X, model.T, q));
  const eig = yield* bucklingEigen(sys0, Kg0, { modes: 1, maxSteps: opt.eigSteps || 120 });
  if (!eig.pairs.length) return { clean: null, limit: null, knockdown: null, limited: false, path: [], steps: 0, imperfection: { amp, shape: 'mode 1' }, note: 'nomode', timing: { totalMs: now() - t0 } };
  const clean = eig.pairs[0].lambda;
  // the imperfect geometry: the first mode's translations, the largest one along the normal = amp
  const Xk = Float64Array.from(model.X);
  if (amp !== 0) {
    const ph = eig.ops.expand(eig.pairs[0].y), nn = nodeNormals({ N, M, T: model.T, X: model.X });
    let mx = 0; for (let n = 0; n < N; n++) { const v = Math.abs(ph[6 * n] * nn[3 * n] + ph[6 * n + 1] * nn[3 * n + 1] + ph[6 * n + 2] * nn[3 * n + 2]); if (v > mx) mx = v; }
    const sc = mx > 0 ? amp / mx : 0;
    for (let n = 0; n < N; n++) { Xk[3 * n] += sc * ph[6 * n]; Xk[3 * n + 1] += sc * ph[6 * n + 1]; Xk[3 * n + 2] += sc * ph[6 * n + 2]; }
  }
  const path = [], dl0 = clean / nSteps, dlMin = clean * minShare;
  // THE STEPPING WITH EQUILIBRIUM ITERATIONS (0.12.1, second version). The imperfect shape is the stress-free reference. The internal force of the shell in its current geometry is the
  // COROTATIONAL one (Crisfield, Non-linear Finite Element Analysis of Solids and Structures vol. 1 ch. 7 and vol. 2 ch. 24; Rankin and Brogan 1986): each facet's rigid movement is taken out by its
  // own frame (e1 along its first side), the node triads carry the rotations (composed, not added), the deformation left is the local movement against the reference facet and the force is the
  // constant reference stiffness times it, turned back to the current axes. The membrane forces for K_g come from the same local movement. Each load step is solved by Newton-Raphson with
  // the tangent K_T of the step's start (a modified Newton: one factorisation a step); the residual is the reduced out-of-balance force, converged when its size is at most `tol` (default 1e-4)
  // of the reduced load; no convergence in `maxIt` (default 15) iterations, or a tangent that is not positive definite at the converged state, halves the step; at the smallest step the load is the limit.
  const Xref = Float64Array.from(Xk), Rn = new Float64Array(9 * N), tol = opt.tol || 1e-4, maxIt = opt.maxIt || 15;
  for (let n = 0; n < N; n++) { Rn[9 * n] = 1; Rn[9 * n + 4] = 1; Rn[9 * n + 8] = 1; }
  const refF = new Array(M), refC = new Float64Array(3 * M);
  for (let e = 0; e < M; e++) {
    const ids = [model.T[3 * e], model.T[3 * e + 1], model.T[3 * e + 2]], p = ids.map((n) => [Xref[3 * n], Xref[3 * n + 1], Xref[3 * n + 2]]);
    refF[e] = facet(p, model.E, model.nu, model.th[e], undefined, model.matFn ? model.matFn(e) : null);
    for (let c = 0; c < 3; c++) refC[3 * e + c] = (p[0][c] + p[1][c] + p[2][c]) / 3;
  }
  const internal = (Xc, Rc3, Utot) => {
    const f = new Float64Array(6 * N), Nl = new Float64Array(3 * M), ul = new Float64Array(18), fg = new Float64Array(18), out = new Float64Array(18), T = model.T;
    for (let e = 0; e < M; e++) {
      const fr0 = refF[e], R0 = fr0.R, ids = [T[3 * e], T[3 * e + 1], T[3 * e + 2]];
      const p = ids.map((n) => [Xc[3 * n], Xc[3 * n + 1], Xc[3 * n + 2]]), fr = frame(p[0], p[1], p[2]), R1 = [fr.e1, fr.e2, fr.e3];
      const cc = [(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3, (p[0][2] + p[1][2] + p[2][2]) / 3];
      for (let k = 0; k < 3; k++) {
        const n = ids[k], d1 = [p[k][0] - cc[0], p[k][1] - cc[1], p[k][2] - cc[2]], d0 = [Xref[3 * n] - refC[3 * e], Xref[3 * n + 1] - refC[3 * e + 1], Xref[3 * n + 2] - refC[3 * e + 2]];
        for (let c = 0; c < 3; c++) ul[6 * k + c] = R1[c][0] * d1[0] + R1[c][1] * d1[1] + R1[c][2] * d1[2] - (R0[c][0] * d0[0] + R0[c][1] * d0[1] + R0[c][2] * d0[2]);
        // the node triad relative to the facet frames: Rel = R1 Rn R0'
        const Q = Rc3, o = 9 * n, rel = new Float64Array(9), tmp = new Float64Array(9);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s2 = 0; for (let m = 0; m < 3; m++) s2 += R1[i][m] * Q[o + 3 * m + j]; tmp[3 * i + j] = s2; }
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s2 = 0; for (let m = 0; m < 3; m++) s2 += tmp[3 * i + m] * R0[j][m]; rel[3 * i + j] = s2; }
        const th = rotVec(rel); ul[6 * k + 3] = th[0]; ul[6 * k + 4] = th[1]; ul[6 * k + 5] = th[2];
      }
      // force in the reference frame, then in the current axes
      const ug = toGlobal(fr0, ul), K = fr0.K;
      for (let a = 0; a < 18; a++) { let s2 = 0; for (let b2 = 0; b2 < 18; b2++) s2 += K[a * 18 + b2] * ug[b2]; fg[a] = s2; }
      const fl = toLocal(fr0, fg);
      for (let g = 0; g < 6; g++) for (let c = 0; c < 3; c++) out[3 * g + c] = R1[0][c] * fl[3 * g] + R1[1][c] * fl[3 * g + 1] + R1[2][c] * fl[3 * g + 2];
      for (let k = 0; k < 3; k++) for (let c = 0; c < 6; c++) f[6 * ids[k] + c] += out[6 * k + c];
      const eps = strains(fr0, ul).eps, C = fr0.mat.C;
      Nl[3 * e] = C[0] * eps[0] + C[1] * eps[1] + C[2] * eps[2]; Nl[3 * e + 1] = C[3] * eps[0] + C[4] * eps[1] + C[5] * eps[2]; Nl[3 * e + 2] = C[6] * eps[0] + C[7] * eps[1] + C[8] * eps[2];
    }
    // springs and edge beams: linear in the total movement (their rotations are the node triads')
    for (let i = 0; i < (model.springs || []).length; i++) { const sp = model.springs[i], n = sp.node; let du = 0; for (let a = 0; a < 3; a++) du += sp.dir[a] * (Xc[3 * n + a] - Xref[3 * n + a]); for (let a = 0; a < 3; a++) f[6 * n + a] += sp.k * sp.dir[a] * du; }
    for (let i = 0; i < (model.beams || []).length; i++) {
      const bm = model.beams[i], u12 = new Float64Array(12);
      for (let k = 0; k < 2; k++) { const n = k ? bm.b : bm.a, th = rotVec(Rc3.subarray(9 * n, 9 * n + 9)); for (let c = 0; c < 3; c++) { u12[6 * k + c] = Xc[3 * n + c] - Xref[3 * n + c]; u12[6 * k + 3 + c] = th[c]; } }
      for (let a = 0; a < 12; a++) { let v = 0; for (let b2 = 0; b2 < 12; b2++) v += bm.K[a * 12 + b2] * u12[b2]; f[6 * (a < 6 ? bm.a : bm.b) + (a % 6)] += v; }
    }
    return { f, Nl };
  };
  const norm2 = (v) => { let s2 = 0; for (let i = 0; i < v.length; i++) s2 += v[i] * v[i]; return Math.sqrt(s2); };
  // THE TANGENT (second pass, 2026-11-29: the time on the page). It is built from the REFERENCE facets turned to the current facet frame, the way the internal force is (one matrix per facet kept in the facet's own axes:
  // the elastic one and the three unit membrane-force ones of the stress stiffness, which is linear in N), so no facet is made again and no geometry is looked at; the ordering and pattern of the equations are made once
  // (`sym`), each tangent only assembles and factors. The same matrix as before to the accuracy of the facet's shape change (the old one made new facets at the current positions).
  const Rt3 = (R) => [[R[0][0], R[1][0], R[2][0]], [R[0][1], R[1][1], R[2][1]], [R[0][2], R[1][2], R[2][2]]];
  const loc = new Array(M), unitN = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let e = 0; e < M; e++) {
    const fr0 = refF[e], gl = unitN.map((u) => geometricStiffnessLocal(fr0, u));
    loc[e] = { K: rotateToGlobal(fr0.K, Rt3(fr0.R)), G: gl };
  }
  const sym = {};
  const tangent = function* (Xc, Nl, lamNow) {   // the factored tangent K + K_g(N) + K_p at a state; throws when not positive definite
    const T3 = model.T, Ks = new Array(M);
    for (let e = 0; e < M; e++) {
      const a = T3[3 * e], b2 = T3[3 * e + 1], c2 = T3[3 * e + 2], fr = frame([Xc[3 * a], Xc[3 * a + 1], Xc[3 * a + 2]], [Xc[3 * b2], Xc[3 * b2 + 1], Xc[3 * b2 + 2]], [Xc[3 * c2], Xc[3 * c2 + 1], Xc[3 * c2 + 2]]);
      const l = loc[e], n0 = Nl[3 * e], n1 = Nl[3 * e + 1], n2 = Nl[3 * e + 2], G = l.G, Kl = Float64Array.from(l.K);
      for (let i = 0; i < 324; i++) Kl[i] += n0 * G[0][i] + n1 * G[1][i] + n2 * G[2][i];
      Ks[e] = rotateToGlobal(Kl, [fr.e1, fr.e2, fr.e3]);
    }
    const sy = new ShellSystem({ X: Xc, T: model.T, th: model.th, E: model.E, nu: model.nu, rep: model.rep, fixed: model.fixed, springs: model.springs || [], beams: model.beams || [], facetFn: (e) => ({ K: Ks[e] }), sym });
    yield* sy.prepare();
    if (q) addElementMatrices(sy, pressureStiffness(Xc, model.T, scaled(q, lamNow)));
    yield* sy.factor(); return sy;
  };
  let lam = 0, step = opt.guess > 0 && opt.guess < 1 ? Math.max(dl0, 0.85 * opt.guess * clean) : dl0, failedAt = Infinity, limited = false, steps = 0, move = 0, guard = 0, iters = 0, halvings = 0, refreshes = 0, budget = false, sys = null, Ncur = new Float64Array(3 * M);
  const X0 = model.X;
  try { sys = yield* tangent(Xk, Ncur, 0); } catch (err) { limited = true; }
  while (!limited && lam < maxF * clean - 1e-12 && guard++ < 600) {
    if (opt.maxMs && now() - t0 > opt.maxMs) { budget = true; break; }
    const dl = Math.min(step, maxF * clean - lam), target = lam + dl, Xt = Float64Array.from(Xk), Rt = Float64Array.from(Rn);
    let conv = false, res = null, sysIt = sys, prevRn = Infinity;
    for (let it = 0; it <= maxIt; it++) {
      res = internal(Xt, Rt);
      const fext = followForces(Xt, model.T, q || new Float64Array(M), N); for (let i = 0; i < fext.length; i++) fext[i] = target * (Ffix[i] + (q ? fext[i] : 0));
      const r = new Float64Array(fext.length); for (let i = 0; i < r.length; i++) r[i] = fext[i] - res.f[i];
      const rn = norm2(sys.reduce(r)), fn = Math.max(norm2(sys.reduce(fext)), 1e-30);
      if (opt.trace) { let wn = -1, wv = 0; for (let n = 0; n < N; n++) { if (model.rep && model.rep[n]) continue; for (let c = 0; c < 6; c++) { const dd = sys.dof[6 * n + c]; if (dd >= 0 && Math.abs(r[6 * n + c]) > wv) { wv = Math.abs(r[6 * n + c]); wn = 6 * n + c; } } } opt.trace.push({ share: target / clean, it, rel: rn / fn, worst: wn, v: wv, slaves: model.rep ? model.rep.filter(Boolean).length : 0 }); }
      if (rn <= tol * fn) { conv = true; break; }
      if (it === maxIt) break;
      // a tangent that no longer contracts the residual (not halved since the last pass) is renewed at the state now: a full Newton step
      if (it > 0 && rn > (opt.refreshAt || 0.9) * prevRn) { try { sysIt = yield* tangent(Xt, res.Nl, target); refreshes++; } catch (err) { break; } }
      prevRn = rn;
      const dU = sysIt.solve(r); iters++;
      let bad = false; for (let i = 0; i < dU.length; i++) if (!Number.isFinite(dU[i])) { bad = true; break; }
      if (bad) break;
      for (let n = 0; n < N; n++) { Xt[3 * n] += dU[6 * n]; Xt[3 * n + 1] += dU[6 * n + 1]; Xt[3 * n + 2] += dU[6 * n + 2]; composeRot(Rt, n, dU[6 * n + 3], dU[6 * n + 4], dU[6 * n + 5]); }
    }
    let sysN = null;
    if (conv) { try { sysN = yield* tangent(Xt, res.Nl, target); } catch (err) { sysN = null; } }
    if (opt.trace) opt.trace.push({ share: target / clean, conv, pd: !!sysN });
    if (!sysN) {   // no convergence, or the tangent is not positive definite at the converged state: the limit lies between the last good load and this one; bisect from the same state
      failedAt = Math.min(failedAt, target); halvings++;
      if (failedAt - lam <= dlMin * 1.0001) { limited = true; break; }
      step = (failedAt - lam) / 2; continue;
    }
    Xk.set(Xt); Rn.set(Rt); Ncur = res.Nl; lam = target; steps++; sys = sysN;
    let mv = 0; for (let n = 0; n < N; n++) { const d = Math.hypot(Xk[3 * n] - X0[3 * n], Xk[3 * n + 1] - X0[3 * n + 1], Xk[3 * n + 2] - X0[3 * n + 2]); if (d > mv) mv = d; }
    move = mv; path.push({ lambda: lam, share: lam / clean, move: mv });
    if (steps % 2 === 0) yield { stage: 'imperfect', frac: Math.min(0.95, lam / (maxF * clean)), lambda: lam / clean };
    step = failedAt < Infinity ? Math.min(step, (failedAt - lam) / 2) : Math.min(dl0, step * 1.5);   // after a failure the step only bisects the bracket [lam, failedAt]: no more growing back into the failure
    if (failedAt < Infinity && failedAt - lam <= dlMin * 1.0001) { limited = true; break; }
  }
  const limit = lam;
  return { clean, limit, upper: failedAt < Infinity ? failedAt : null, knockdown: clean > 0 ? limit / clean : null, limited, path, steps, move, iterations: iters, halvings, refreshes, budget, tol, maxIt, imperfection: { amp, shape: 'mode 1' }, followed: !!q, timing: { totalMs: now() - t0 } };
}

export function runLimitLoad(model, opt = {}, onProgress = null) { return drive(limitLoad(model, opt), onProgress); }

/**
 * Generator: imperfect buckling of a design (the dome's own shell analysis mesh). opt: as bucklingSteps (case, detail ...), `imperfection` (mm, the amplitude of the first-mode shape: the person's figure;
 * default shell thickness / 2, OURS, not from a standard; 0 = the perfect shell), `following` (the wind pressure follows the shell), `steps`, `maxFactor`, `maxMs` (default 90 s).
 * Returns { kind: 'imperfect', case, label, clean, limit, knockdown, limited, amp, ampFrom, following, path, steps, notes, stats, timing }.
 */
export function* imperfectSteps(d, opt = {}) {
  const t0 = now(), notes = [];
  const ctx = opt.ctx || (yield* shellSetup(d, opt)), { mesh } = ctx;
  const cb = pickCombination(d, opt, opt.case); if (!cb) throw new Error(msg('dome.lib.fe.nocase', { id: opt.case }));
  const fp = followingPressure(ctx, cb, !!opt.following), q = fp ? fp.q : null, tookOver = fp ? fp.ids : [];
  if (opt.following && !(fp && fp.ids.includes('wind'))) notes.push({ code: 'fe3.follow.none' });
  const F = new Float64Array(6 * mesh.N);
  for (let k = 0; k < cb.terms.length; k++) {
    const id = cb.terms[k][0], f = cb.terms[k][1], c = ctx.uc.cases[id];
    if (!c || !c.F || f === 0 || tookOver.includes(id)) continue;
    for (let i = 0; i < F.length; i++) F[i] += f * c.F[i];
  }
  const typed = Number(opt.imperfection), amp = Number.isFinite(typed) && opt.imperfection !== undefined && opt.imperfection !== null && opt.imperfection !== '' ? typed : d.shell / 2;
  const model = { X: Float64Array.from(mesh.X), T: mesh.T, th: mesh.th, E: ctx.E, nu: ctx.nu, rep: mesh.rep, fixed: ctx.sup.fixed, springs: ctx.sup.springs, beams: ctx.sup.beams, matFn: ctx.sys.m.matFn || null, F, q };
  yield { stage: 'imperfect', frac: 0 };
  const r = yield* limitLoad(model, { amp, steps: opt.steps || 14, maxFactor: opt.maxFactor || 1.2, maxMs: opt.maxMs || 120000, eigSteps: opt.eigSteps || 100, minStepShare: 1 / 200, guess: opt.guess, trace: opt.trace, tol: opt.tol, maxIt: opt.maxIt, refreshAt: opt.refreshAt });
  notes.push({ code: 'fe3.imp.one' });
  if (r.budget) notes.push({ code: 'fe3.imp.budget' }); else if (r.limited === false && r.limit && r.clean) notes.push({ code: 'fe3.imp.nolimit' });
  return { kind: 'imperfect', case: cb.id, label: cb.label, terms: cb.terms, clean: r.clean, limit: r.limit, upper: r.upper, knockdown: r.knockdown, limited: r.limited, amp, ampFrom: opt.imperfection === undefined || opt.imperfection === null || opt.imperfection === '' ? 'start' : 'yours', following: !!q, path: r.path, steps: r.steps, move: r.move, followsEarth: tookOver.includes('earth'), budget: r.budget, iterations: r.iterations, halvings: r.halvings, refreshes: r.refreshes, tol: r.tol, notes,
    mesh: { N: mesh.N, M: mesh.M }, stats: { ...ctx.sys.stats, elements: mesh.M, nodes: mesh.N }, timing: { meshMs: ctx.tMesh || 0, totalMs: now() - t0, stepMs: r.timing.totalMs } };
}
export function runImperfect(d, opt = {}, onProgress = null) { return drive(imperfectSteps(d, opt), onProgress); }

// ------------------------------------------------------------------------------------------------------------ the knock-down against the mesh (DOME.33, second pass 2026-11-29)
/** Settle rule for a knock-down read on a ladder of meshes: the last change is at most this share of the last value (3 %: OURS, not from a standard; the person types over it). */
export const SETTLE_TOL = 0.03;
/**
 * The trend of a sequence of figures read on finer and finer meshes (coarse first). Returns { changes (relative to the later value), last (the last relative change), settled (last <= tol),
 * monotone, ratio (the last change over the one before: below 1 = the steps are shrinking), extrapolated (Aitken's delta-squared on the last three, Aitken 1926, only when the sequence moves one way and
 * its steps shrink; else null), verdict: 'settled' | 'extrapolated' | 'unsettled' }.
 */
export function meshTrend(values, tol = SETTLE_TOL) {
  const v = values.filter((x) => Number.isFinite(x)), n = v.length, changes = [];
  for (let i = 1; i < n; i++) changes.push((v[i] - v[i - 1]) / Math.max(Math.abs(v[i]), 1e-30));
  const last = n > 1 ? Math.abs(changes[n - 2]) : null, settled = last !== null && last <= tol;
  let ratio = null, ext = null, monotone = n > 2;
  for (let i = 2; i < n; i++) if (!((v[i] - v[i - 1]) * (v[i - 1] - v[i - 2]) > 0)) monotone = false;
  if (n >= 3) {
    const d1 = v[n - 2] - v[n - 3], d2 = v[n - 1] - v[n - 2];
    if (d1 !== 0) ratio = d2 / d1;
    if (d1 * d2 > 0 && Math.abs(d2) < Math.abs(d1) && Math.abs(d2 - d1) > 1e-12 * Math.max(Math.abs(v[n - 1]), 1e-30)) { const x = v[n - 1] - (d2 * d2) / (d2 - d1); if (Number.isFinite(x)) ext = x; }
  }
  return { changes, last, settled, monotone, ratio, extrapolated: ext, tol, verdict: settled ? 'settled' : ext !== null ? 'extrapolated' : 'unsettled' };
}
/** The ladder of mesh fineness factors of a convergence run: each step 4/3 finer than the one before (smaller factor = finer mesh; the nodes grow about 1.5 times a step). */
export function meshLadder(base, count = 4) { const out = []; let f = base; for (let i = 0; i < count; i++) { out.push(Math.round(f * 1000) / 1000); f *= 0.75; } return out; }

/**
 * Generator: the imperfect-buckling knock-down on 3 to 4 meshes, each finer than the one before, with the trend and an extrapolated figure. opt: as imperfectSteps (case, imperfection, following ...), plus
 * `base` (the fineness factor of the first mesh, default 2.4), `levels` (4: the fourth is skipped when its estimated time would pass `maxMs`, default 420 s: ours), `settle` (the settle rule, default 3 %), `maxNodes` (9000).
 * Returns { kind: 'imperfectConv', case, label, amp, ampFrom, levels: [{ detail, nodes, clean, limit, upper, knockdown, steps, iterations, ms, budget }], trend (of the knock-down), limitTrend (of the limit load),
 *   knockdown (the last), extrapolated (or null), verdict, settled, skipped, notes, timing }.
 */
export function* imperfectConverge(d, opt = {}) {
  const t0 = now(), ladder = meshLadder(opt.base || 2.4, Math.min(4, Math.max(3, opt.levels || 4))), maxMs = opt.maxMs || 420000, rows = [], notes = [];
  let skipped = 0, head = null;
  for (let i = 0; i < ladder.length; i++) {
    const spent = now() - t0, prev = rows[rows.length - 1];
    if (i >= 3 && prev) {   // the fourth mesh only when the time left allows (a mesh 4/3 finer costs about 2 times the time)
      const est = prev.ms * 2 * 1.2;
      if (spent + est > maxMs) { skipped = ladder.length - i; notes.push({ code: 'fe3.conv.skipped' }); break; }
    }
    const inner = (p) => ({ ...p, stage: 'imperfect', frac: Math.min(0.99, (i + (p.frac || 0)) / ladder.length), level: i + 1, levels: ladder.length, detail: ladder[i] });
    const gen = imperfectSteps(d, { ...opt, detail: ladder[i], maxNodes: opt.maxNodes || 9000, ctx: undefined, guess: undefined, maxMs: Math.max(30000, maxMs - spent) });   // no jump from the finer-mesh guess: a big first step can land past the fold on the far branch (measured: knock-down 0.79 instead of 0.57), so every mesh is stepped from zero
    let r; for (;;) { const x = gen.next(); if (x.done) { r = x.value; break; } yield inner(x.value); }
    if (!head) head = r;
    if (r.clean === null || r.clean === undefined) { notes.push({ code: 'fe3.imp.none' }); break; }
    rows.push({ detail: ladder[i], nodes: r.mesh.N, clean: r.clean, limit: r.limit, upper: r.upper === undefined ? null : r.upper, knockdown: r.knockdown, steps: r.steps, iterations: r.iterations, ms: r.timing.totalMs, budget: !!r.budget });
    if (r.budget) { notes.push({ code: 'fe3.imp.budget' }); break; }
  }
  const tol = Number(opt.settle) > 0 ? Number(opt.settle) : SETTLE_TOL, kd = rows.map((x) => x.knockdown), tr = meshTrend(kd, tol), lt = meshTrend(rows.map((x) => x.limit), tol);
  if (rows.length < 3) notes.push({ code: 'fe3.conv.few' });
  return { kind: 'imperfectConv', case: head ? head.case : opt.case, label: head ? head.label : '', amp: head ? head.amp : null, ampFrom: head ? head.ampFrom : 'start', following: head ? head.following : false, levels: rows, trend: tr, limitTrend: lt,
    knockdown: kd.length ? kd[kd.length - 1] : null, extrapolated: tr.extrapolated, verdict: rows.length < 3 ? 'unsettled' : tr.verdict, settled: tr.settled, skipped, notes, timing: { totalMs: now() - t0 } };
}
export function runImperfectConverge(d, opt = {}, onProgress = null) { return drive(imperfectConverge(d, opt), onProgress); }
