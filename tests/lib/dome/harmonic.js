/* SPDX-License-Identifier: Apache-2.0 */
/**
 * harmonic.js — bending in a shell of revolution under loads that vary round it as cos θ: wind, earthquake and uneven snow (0.12 DOME.7, lane forces).
 * Host-free. shellfe.js solves the loads that are the same all the way round (harmonic 0); this is the next term of the Fourier series.
 *
 * METHOD. The classic semi-analytical finite element method for a shell of revolution under a load that is not the same all the way round: the load
 * and the movements are written as a Fourier series in the angle θ, the harmonics do not couple (the shell is the same all the way round), and each
 * harmonic is one small finite element problem along the meridian. Grafton and Strome, "Analysis of axisymmetric shells by the direct stiffness
 * method", AIAA Journal 1 (1963); Percy, Pian, Klein and Navaratna, "Application of matrix displacement method to linear elastic analysis of shells
 * of revolution", AIAA Journal 3 (1965); Zienkiewicz, The Finite Element Method, the chapter on axisymmetric shells with non-symmetric load. The
 * closed forms the strain rows are checked against are Flügge, Stresses in Shells (the cylinder and the cone).
 *
 * THE ELEMENT. A conical frustum between two nodes of the meridian, s along it (e_s = (cos α, sin α) in the (r, z) plane, nodes running from the
 * floor to the crown as in shellfe.js), the normal n = (−sin α, cos α) (on the inside of the dome), θ round. With the load symmetric about the
 * plane θ = 0 the first harmonic of the movements is
 *     u_s = U(s) cos θ      u_θ = V(s) sin θ      u_n = W(s) cos θ       (and the turn of the normal β = dW/ds)
 * four movements at a node: along the meridian, round the dome, normal, and the meridian's turn. Along a piece U and V are linear and W is the cubic
 * with the nodal W and β (as in shellfe.js). Writing ca = cos α, sa = sin α, r the radius of the parallel, a prime d/ds, the strains that follow
 * from the surface geometry (derived in docs/0.12-sessions/dome7-forces.md from X(s,θ) = r e_r + z e_z, e_s, e_θ, n: the membrane strains are
 * X_i · ∂U/∂x_j, the bending strains are the change of the second fundamental form, U_i · n_j + X_i · (δn)_j):
 *     ε_s  = U'                                   cos θ
 *     ε_θ  = (U ca + V − W sa) / r                cos θ
 *     γ    = V' − V ca / r − U / r                sin θ
 *     κ_s  = −W''                                 cos θ
 *     κ_θ  = (−sa ca U − 2 sa V + (1 + sa²) W − r ca W') / r²      cos θ
 *     κ_sθ = (W' − sa V' + ca (sa V − W) / r) / r                  sin θ
 * Forces and moments, with C = E t / (1 − ν²), D = E t³ / 12 (1 − ν²):
 *     N_s = C (ε_s + ν ε_θ)   N_θ = C (ε_θ + ν ε_s)   N_sθ = C (1 − ν) γ / 2
 *     M_s = D (κ_s + ν κ_θ)   M_θ = D (κ_θ + ν κ_s)   M_sθ = D (1 − ν) κ_sθ
 * and the energy of a piece is π ∫ (ε·Cε + κ·Dκ) r ds / 2 (π, not 2π: ∫ cos² dθ = ∫ sin² dθ = π). Signs as in shellfe.js: forces + tension,
 * moments + when the inside face is stretched. The six strains are zero for the two rigid movements the harmonic can carry (a sideways translation
 * and a turn about a horizontal axis), exactly, not just in the limit: the tests check that.
 *
 * THE CROWN. At r = 0 the first harmonic is a rigid cap: a sideways translation a and a turn Ω about a horizontal axis, no more (anything else is
 * not single-valued on the axis). The strain rows divide by r and r², so the last piece does not end on the axis: the mesh stops at the first node
 * off the axis (about half a percent of the radius out) and that node moves as the rigid cap: U = a cos α, V = −a, W = −a sin α for a, and
 * u_r = 0, V = 0, w_z = −Ω r, β = −Ω for Ω. The disc left out carries a load of 3 parts in 100,000 of the dome's.
 *
 * LIMITS. Linear, elastic. At a sharp corner of the meridian (a flat dome on a stem wall) the turn about the meridian is not carried across the
 * corner, as in every method of this family; the convergence test shows the effect on the moments is small. Loads act on the mid-surface. The
 * ring beam is taken as moving with the ground (all movements held; free to turn when the base is pinned or a ring).
 */
import { shellNodes, DOME_PIECES, floorBands } from './bending.js';
import { solveAxi } from './shellfe.js';
import { msg } from './words.js';
import { G } from './membrane.js';

/** Gauss–Legendre points and weights, 6 points, on [0, 1]: x from Newton on the Legendre polynomial (Abramowitz and Stegun 25.4.29), w = 2 / ((1 − x²) P'(x)²) halved for [0, 1]. */
const GP = (() => {
  const n = 6, out = [];
  for (let i = 0; i < n; i++) {
    let x = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5)), dp = 1;
    for (let k = 0; k < 100; k++) {
      let p0 = 1, p1 = x;
      for (let j = 2; j <= n; j++) { const p2 = ((2 * j - 1) * x * p1 - (j - 1) * p0) / j; p0 = p1; p1 = p2; }
      dp = (n * (x * p1 - p0)) / (x * x - 1);
      const dx = p1 / dp; x -= dx; if (Math.abs(dx) < 1e-15) break;
    }
    out.push([(1 + x) / 2, 1 / ((1 - x * x) * dp * dp)]);
  }
  return out;
})();

const NDOF = 4;   // per node: u (radial, global), v (round), w (up, global), β (turn of the normal)

/** The six strain rows [ε_s, ε_θ, γ, κ_s, κ_θ, κ_sθ] × the eight local movements [U_i, V_i, W_i, β_i, U_j, V_j, W_j, β_j] at ξ along a piece. */
export function strainRows(xi, L, r, ca, sa) {
  const H = [1 - 3 * xi * xi + 2 * xi ** 3, (xi - 2 * xi * xi + xi ** 3) * L, 3 * xi * xi - 2 * xi ** 3, (-xi * xi + xi ** 3) * L];
  const dH = [(-6 * xi + 6 * xi * xi) / L, 1 - 4 * xi + 3 * xi * xi, (6 * xi - 6 * xi * xi) / L, -2 * xi + 3 * xi * xi];
  const ddH = [(-6 + 12 * xi) / (L * L), (-4 + 6 * xi) / L, (6 - 12 * xi) / (L * L), (-2 + 6 * xi) / L];
  const N1 = 1 - xi, N2 = xi, r2 = r * r, B = Array.from({ length: 6 }, () => new Float64Array(8));
  // linear parts: U and V at node i (0, 1) and node j (4, 5)
  B[0][0] = -1 / L; B[0][4] = 1 / L;
  B[1][0] = (N1 * ca) / r; B[1][1] = N1 / r; B[1][4] = (N2 * ca) / r; B[1][5] = N2 / r;
  B[2][0] = -N1 / r; B[2][1] = -1 / L - (ca * N1) / r; B[2][4] = -N2 / r; B[2][5] = 1 / L - (ca * N2) / r;
  B[4][0] = (-sa * ca * N1) / r2; B[4][1] = (-2 * sa * N1) / r2; B[4][4] = (-sa * ca * N2) / r2; B[4][5] = (-2 * sa * N2) / r2;
  B[5][1] = (sa / L + (ca * sa * N1) / r) / r; B[5][5] = (-sa / L + (ca * sa * N2) / r) / r;
  // cubic part: W and β at node i (2, 3) and node j (6, 7)
  [2, 3, 6, 7].forEach((col, k) => {
    B[1][col] = (-H[k] * sa) / r;
    B[3][col] = -ddH[k];
    B[4][col] = ((1 + sa * sa) * H[k] - r * ca * dH[k]) / r2;
    B[5][col] = (dH[k] - (ca * H[k]) / r) / r;
  });
  return B;
}
/** The rigid first-harmonic movements of a node as [u, v, w, β] per unit a (sideways) and per unit Ω (turn about the horizontal axis through the node's ring centre). */
export function rigidModes(r) { return { a: [1, -1, 0, 0], omega: [0, 0, -r, -1] }; }

/** Elasticity of a piece: membrane 3×3 and bending 3×3 for the strain order above; f = { ms, mt, bs, bt, c? } scale the stiffness along (s) and round (t): orthotropic when cracked; c scales ν (0 where cracked: no sideways contraction). */
function elasticity(E, nu, t, f) {
  const nuE = f && f.c !== undefined ? nu * f.c : nu, C = (E * t) / (1 - nuE * nuE), D = (E * t ** 3) / (12 * (1 - nuE * nuE));
  const ms = f ? f.ms : 1, mt = f ? f.mt : 1, bs = f ? f.bs : 1, bt = f ? f.bt : 1;
  const cs = Math.sqrt(ms * mt), cb = Math.sqrt(bs * bt);
  return {
    C: [[C * ms, C * nuE * cs, 0], [C * nuE * cs, C * mt, 0], [0, 0, (C * (1 - nuE) * cs) / 2]],
    D: [[D * bs, D * nuE * cb, 0], [D * nuE * cb, D * bt, 0], [0, 0, 2 * D * (1 - nuE) * cb]],
  };
}

/**
 * Solve the first harmonic of a shell of revolution.
 *   nodes: [{ r, z, t }] along the meridian, floor to crown (mm). cap: true = the last node is the rigid cap described above (a node ON the axis is
 *   refused: drop it and set cap).
 *   E (MPa), nu.
 *   cases: [{ area?: (r, z, ca, sa, t) → [f_r, f_θ, f_z] amplitudes in N/mm² (radial and upward with cos θ, round with sin θ),
 *             ring?: [{ node, qr, qt, qz }] line loads on the parallel through a node, N/mm, same amplitudes }]
 *   fix: { [node]: { u?, v?, w?, b? } } movements held.   stiff: optional [{ ms, mt, bs, bt }] per piece.
 * → one result per case: { u: [[u, v, w, β] per node, the amplitudes], pieces: [{ r, z, t, Ns, Nt, Nst, Ms, Mt, Mst }] at the middle of each piece,
 *   ends: [[at node i, at node j]] per piece, reactions: { [node]: [R_u, R_v, R_w, R_β] per unit length of the ring (N/mm, N/mm, N/mm, N) },
 *   loadShear, loadMoment: the whole load's sideways force (N) and its moment about the first node's ring centre (N·mm) }.
 */
export function solveHarm1({ nodes, E, nu = 0.2, cases, fix = {}, cap = true, stiff = null }) {
  const n = nodes.length, dof = NDOF * n, hb = 2 * NDOF - 1;
  if (nodes.some((nd) => nd.r < 1e-9)) throw new Error('harmonic: a node on the axis'); // i18n-ignore: a developer assertion, no person sees it
  const K = new Float64Array(dof * (hb + 1));
  const kAdd = (i, j, v) => { if (j > i) return; K[i * (hb + 1) + (i - j)] += v; };
  const F = cases.map(() => new Float64Array(dof)), el = [];
  const loadShear = cases.map(() => 0), loadMoment = cases.map(() => 0);
  const rc = nodes[0].r, z0 = nodes[0].z;
  // the matrix P of an element: its eight global movements from the reduced ones (identity, but for the cap node)
  const P = (e) => {
    const m = Array.from({ length: 8 }, (_, i) => Float64Array.from({ length: 8 }, (__, j) => (i === j ? 1 : 0)));
    if (cap && e + 1 === n - 1) {
      const { a, omega } = rigidModes(nodes[n - 1].r);
      for (let k = 0; k < 4; k++) { m[4 + k][4] = a[k]; m[4 + k][5] = omega[k]; m[4 + k][6] = 0; m[4 + k][7] = 0; }
    }
    return m;
  };
  for (let e = 0; e < n - 1; e++) {
    const a = nodes[e], b = nodes[e + 1], L = Math.hypot(b.r - a.r, b.z - a.z), ca = (b.r - a.r) / L, sa = (b.z - a.z) / L;
    el.push({ L, ca, sa });
    const ke = Array.from({ length: 8 }, () => new Float64Array(8)), fe = cases.map(() => new Float64Array(8));
    for (const [xi, wt] of GP) {
      const r = a.r + xi * (b.r - a.r), z = a.z + xi * (b.z - a.z), t = a.t + xi * (b.t - a.t), B = strainRows(xi, L, r, ca, sa), w = wt * L * Math.PI * r;
      const { C, D } = elasticity(E, nu, t, stiff ? stiff[e] : null);
      // Dm B  (6 × 8), then B' (Dm B)
      const DB = Array.from({ length: 6 }, () => new Float64Array(8));
      for (let q = 0; q < 8; q++) for (let i = 0; i < 3; i++) {
        let sm = 0, sb = 0;
        for (let j = 0; j < 3; j++) { sm += C[i][j] * B[j][q]; sb += D[i][j] * B[3 + j][q]; }
        DB[i][q] = sm; DB[3 + i][q] = sb;
      }
      for (let p = 0; p < 8; p++) for (let q = 0; q <= p; q++) { let s = 0; for (let k = 0; k < 6; k++) s += B[k][p] * DB[k][q]; ke[p][q] += s * w; }
      const H = [1 - 3 * xi * xi + 2 * xi ** 3, (xi - 2 * xi * xi + xi ** 3) * L, 3 * xi * xi - 2 * xi ** 3, (-xi * xi + xi ** 3) * L];
      // a plain loop with the load read into numbers first: with cases.forEach and a destructured call here, Node 24's mid-tier compiler was seen (2026-11-25, about one
      // run in three of bin/test-dome.mjs, never with --no-maglev) to give one case another case's load function
      for (let c = 0; c < cases.length; c++) {
        const cs = cases[c], areaFn = cs.area;
        if (!cs.load && typeof areaFn !== 'function') continue;
        const f3 = cs.load ? loadAt(cs.load, r, z, ca, sa, t) : areaFn(r, z, ca, sa, t), fr = +f3[0], ft = +f3[1], fz = +f3[2], ps = fr * ca + fz * sa, pn = -fr * sa + fz * ca;
        fe[c][0] += (1 - xi) * ps * w; fe[c][4] += xi * ps * w; fe[c][1] += (1 - xi) * ft * w; fe[c][5] += xi * ft * w;
        fe[c][2] += H[0] * pn * w; fe[c][3] += H[1] * pn * w; fe[c][6] += H[2] * pn * w; fe[c][7] += H[3] * pn * w;
        loadShear[c] += Math.PI * r * (fr - ft) * wt * L;                                   // F_x = π ∫ r (f_r − f_θ) ds
        loadMoment[c] += Math.PI * r * ((z - z0) * (fr - ft) - r * fz) * wt * L;           // M_y about the base: π ∫ r ((z − z0)(f_r − f_θ) − r f_z) ds
      }
    }
    for (let p = 0; p < 8; p++) for (let q = p + 1; q < 8; q++) ke[p][q] = ke[q][p];
    // global → local on the two (u, w) pairs; K_g = Tᵀ K_l T; then through P
    const T = Array.from({ length: 8 }, () => new Float64Array(8));
    for (const o of [0, 4]) { T[o][o] = ca; T[o][o + 2] = sa; T[o + 1][o + 1] = 1; T[o + 2][o] = -sa; T[o + 2][o + 2] = ca; T[o + 3][o + 3] = 1; }
    const Pm = P(e), TP = Array.from({ length: 8 }, () => new Float64Array(8));
    for (let p = 0; p < 8; p++) for (let q = 0; q < 8; q++) { let s = 0; for (let m = 0; m < 8; m++) s += T[p][m] * Pm[m][q]; TP[p][q] = s; }   // local from reduced
    const kt = Array.from({ length: 8 }, () => new Float64Array(8));
    for (let p = 0; p < 8; p++) for (let q = 0; q < 8; q++) { let s = 0; for (let m = 0; m < 8; m++) s += ke[p][m] * TP[m][q]; kt[p][q] = s; }
    for (let p = 0; p < 8; p++) for (let q = 0; q < 8; q++) { let s = 0; for (let m = 0; m < 8; m++) s += TP[m][p] * kt[m][q]; kAdd(NDOF * e + p, NDOF * e + q, s); }
    // a plain loop over the cases and their ring loads (see the note at solveCases: never a callback that is handed the case index)
    for (let c = 0; c < cases.length; c++) {
      const rls = cases[c].ring || [];
      for (let q = 0; q < rls.length; q++) {   // a ring load belongs to a node, not to a piece: added once, with the piece that starts at it (or the last piece for the last node)
        const rl = rls[q];
        if (rl.node !== e && !(e === n - 2 && rl.node === n - 1)) continue;
        const k = rl.node === e ? 0 : 4, nd = nodes[rl.node], f = Math.PI * nd.r, loc = [rl.qr * ca + rl.qz * sa, rl.qt, -rl.qr * sa + rl.qz * ca, 0];
        const g = new Float64Array(8); for (let m = 0; m < 4; m++) g[k + m] = f * loc[m];
        for (let p = 0; p < 8; p++) { let s = 0; for (let m = 0; m < 8; m++) s += TP[m][p] * g[m]; F[c][NDOF * e + p] += s; }
        loadShear[c] += f * (rl.qr - rl.qt);
        loadMoment[c] += f * ((nd.z - z0) * (rl.qr - rl.qt) - nd.r * rl.qz);
      }
      for (let p = 0; p < 8; p++) { let s = 0; for (let m = 0; m < 8; m++) s += TP[m][p] * fe[c][m]; F[c][NDOF * e + p] += s; }
    }
  }
  // held movements: the cap's own v and β slots carry nothing (they are in a and Ω), and whatever the caller fixes
  const held = new Uint8Array(dof);
  if (cap) { held[NDOF * (n - 1) + 2] = 1; held[NDOF * (n - 1) + 3] = 1; }
  for (const [i, f] of Object.entries(fix)) { if (f.u) held[NDOF * i] = 1; if (f.v) held[NDOF * i + 1] = 1; if (f.w) held[NDOF * i + 2] = 1; if (f.b) held[NDOF * i + 3] = 1; }
  const Lb = Float64Array.from(K);
  for (let i = 0; i < dof; i++) if (held[i]) {
    for (let j = Math.max(0, i - hb); j <= Math.min(dof - 1, i + hb); j++) { if (j <= i) Lb[i * (hb + 1) + (i - j)] = 0; else Lb[j * (hb + 1) + (j - i)] = 0; }
    Lb[i * (hb + 1)] = 1;
  }
  for (let i = 0; i < dof; i++) {
    for (let j = Math.max(0, i - hb); j <= i; j++) {
      let s = Lb[i * (hb + 1) + (i - j)];
      for (let k = Math.max(0, i - hb, j - hb); k < j; k++) s -= Lb[i * (hb + 1) + (i - k)] * Lb[j * (hb + 1) + (j - k)];
      if (i === j) { if (!(s > 0)) throw new Error(msg('dome.lib.fe.notheld')); Lb[i * (hb + 1)] = Math.sqrt(s); } else Lb[i * (hb + 1) + (i - j)] = s / Lb[j * (hb + 1)];
    }
  }
  return cases.map((_, c) => {
    const x = Float64Array.from(F[c]);
    for (let i = 0; i < dof; i++) if (held[i]) x[i] = 0;
    for (let i = 0; i < dof; i++) { let s = x[i]; for (let k = Math.max(0, i - hb); k < i; k++) s -= Lb[i * (hb + 1) + (i - k)] * x[k]; x[i] = s / Lb[i * (hb + 1)]; }
    for (let i = dof - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k <= Math.min(dof - 1, i + hb); k++) s -= Lb[k * (hb + 1) + (k - i)] * x[k]; x[i] = s / Lb[i * (hb + 1)]; }
    const reactions = {};
    for (const idx of Object.keys(fix)) {
      const nd = Number(idx), R = [0, 0, 0, 0];
      for (let m = 0; m < 4; m++) {
        const i = NDOF * nd + m; if (!held[i]) continue;
        let s = -F[c][i];
        for (let j = Math.max(0, i - hb); j <= Math.min(dof - 1, i + hb); j++) s += (j <= i ? K[i * (hb + 1) + (i - j)] : K[j * (hb + 1) + (j - i)]) * x[j];
        R[m] = s / (Math.PI * nodes[nd].r);
      }
      reactions[nd] = R;
    }
    // the full movements of every node (the cap node from a and Ω)
    const full = Float64Array.from(x);
    if (cap) { const { a, omega } = rigidModes(nodes[n - 1].r), o = NDOF * (n - 1); for (let k = 0; k < 4; k++) full[o + k] = a[k] * x[o] + omega[k] * x[o + 1]; }
    const at = (e, xi) => {
      const a = nodes[e], b = nodes[e + 1], { L, ca, sa } = el[e], r = a.r + xi * (b.r - a.r), t = a.t + xi * (b.t - a.t);
      const g = [...full.slice(NDOF * e, NDOF * e + 8)], d = [g[0] * ca + g[2] * sa, g[1], -g[0] * sa + g[2] * ca, g[3], g[4] * ca + g[6] * sa, g[5], -g[4] * sa + g[6] * ca, g[7]];
      const B = strainRows(xi, L, r, ca, sa), s = B.map((row) => row.reduce((acc, v, k) => acc + v * d[k], 0)), { C, D } = elasticity(E, nu, t, stiff ? stiff[e] : null);
      const Nn = [0, 1, 2].map((i) => C[i][0] * s[0] + C[i][1] * s[1] + C[i][2] * s[2]), Mm = [0, 1, 2].map((i) => D[i][0] * s[3] + D[i][1] * s[4] + D[i][2] * s[5]);
      return { r, z: a.z + xi * (b.z - a.z), t, Ns: Nn[0], Nt: Nn[1], Nst: Nn[2], Ms: Mm[0], Mt: Mm[1], Mst: Mm[2] / 2, strain: s };   // Mm[2] = 2 D (1 − ν) κ_sθ: the twisting moment is half
    };
    const pieces = [], ends = [];
    for (let e = 0; e < n - 1; e++) { pieces.push(at(e, 0.5)); ends.push([at(e, 0), at(e, 1)]); }
    return { u: Array.from({ length: n }, (_, i) => [full[NDOF * i], full[NDOF * i + 1], full[NDOF * i + 2], full[NDOF * i + 3]]), pieces, ends, reactions, loadShear: loadShear[c], loadMoment: loadMoment[c] };
  });
}

/**
 * The stiffness matrix's action on a rigid movement, for the tests: the relative size of K x for a sideways translation and a turn, against the
 * size of K x for a movement that does strain the shell. → { translation, rotation } ratios (zero up to rounding when the element is right).
 */
export function rigidCheck(nodes, E = 30000, nu = 0.2) {
  const n = nodes.length, energy = (modes) => {
    // energy of a movement through the pieces: Σ π ∫ (ε·Cε + κ·Dκ) r ds / 2 with the strains of that movement
    let sum = 0;
    for (let e = 0; e < n - 1; e++) {
      const a = nodes[e], b = nodes[e + 1], L = Math.hypot(b.r - a.r, b.z - a.z), ca = (b.r - a.r) / L, sa = (b.z - a.z) / L;
      const g = [...modes[e], ...modes[e + 1]], d = [g[0] * ca + g[2] * sa, g[1], -g[0] * sa + g[2] * ca, g[3], g[4] * ca + g[6] * sa, g[5], -g[4] * sa + g[6] * ca, g[7]];
      for (const [xi, wt] of GP) {
        const r = a.r + xi * (b.r - a.r), t = a.t + xi * (b.t - a.t), B = strainRows(xi, L, r, ca, sa), s = B.map((row) => row.reduce((acc, v, k) => acc + v * d[k], 0)), { C, D } = elasticity(E, nu, t, null);
        let w = 0;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) w += s[i] * C[i][j] * s[j] + s[3 + i] * D[i][j] * s[3 + j];
        sum += (w * wt * L * Math.PI * r) / 2;
      }
    }
    return sum;
  };
  const z0 = nodes[0].z;
  const slide = nodes.map(() => [1, -1, 0, 0]);
  const turn = nodes.map((nd) => [nd.z - z0, -(nd.z - z0), -nd.r, -1]);
  const bend = nodes.map((nd) => [nd.r * 0.001, 0, 0, 0]);   // a plain radial movement, which does strain the shell
  const eb = energy(bend);
  return { translation: energy(slide) / eb, rotation: energy(turn) / eb, strained: eb };
}

// ================= the dome =================

/** Weight of the shell per area of mid-surface, N/mm², the same as bending.js. */
const own = (d, t) => d.density * G * 1e-9 * t + d.finishLoad * 1e-3;

/** The loads of the harmonic cases, amplitudes in N/mm² at a piece: wind (the pattern membrane.js uses), earthquake (a share of the weight, sideways), uneven snow. */
/**
 * A lateral load as plain data, { kind: 'wind' | 'seismic' | 'snow', p, own0, own1, hs, wide } → [f_r, f_θ, f_z] in N/mm² at a point. The same formulas as
 * lateralLoads() below; harmonic() hands the solver these records instead of one function per case (see the note there).
 */
export function loadAt(ld, r, z, ca, sa, t) {
  if (ld.kind === 'wind') return [-ld.p * 1e-3 * sa * sa, 0, ld.p * 1e-3 * sa * ca];
  if (ld.kind === 'seismic') { const q = ld.p * (ld.own1 * t + ld.own0); return [q, -q, 0]; }
  if (ld.kind === 'snow') return [0, 0, z > ld.hs && (!ld.up || ca < 0) ? -ld.p * 1e-3 * Math.abs(ca) * ld.wide : 0];   // up: a torus or a tall sphere: snow lies only where the piece faces up
  return [0, 0, 0];
}
export function lateralLoads(d, hs, wide, up = false) {
  return {
    // wind: pressure p sin φ cos θ pressing inward; the outward normal is (sa, −ca), so f_r = −p sa², f_z = p sa ca (membrane.js: fr = −p sin², fz = −p sin cos).
    // sa keeps its sign, so on the inner half of a ring (the normal leans toward the axis) the same pattern is the suction of the lee side: the pressure follows the normal's
    // horizontal part, which is all the pattern says. Nothing here shelters the inner half.
    wind: (p) => (r, z, ca, sa, t) => [-p * 1e-3 * sa * sa, 0, p * 1e-3 * sa * ca],
    // earthquake: a horizontal body force of `share` × the weight per area, along +x: f_r = s q cos θ, f_θ = −s q sin θ (membrane.js)
    seismic: (share) => (r, z, ca, sa, t) => [share * own(d, t), -share * own(d, t), 0],
    // uneven snow: the part of the snow that moves from one side to the other, p × share × cos θ per area of plan; per area of shell × |cos α|
    snow: (p) => (r, z, ca, sa, t) => [0, 0, z > hs && (!up || ca < 0) ? -p * 1e-3 * Math.abs(ca) * wide : 0],
  };
}

/** The nodes of the harmonic mesh: bending.js's, without the node on the axis (the rigid cap takes its place). A ring-shaped dome has no node on the axis: its mesh is bending.js's whole, both footings held. */
export function harmonicNodes(d, m, pieces = DOME_PIECES) {
  const all = shellNodes(d, m, pieces);
  return { all, nodes: all[all.length - 1].r < 1e-9 ? all.slice(0, -1) : all, cap: all[all.length - 1].r < 1e-9 };
}
/** A node list that runs over a crown CIRCLE (a ring-shaped dome): bending.js marks the node at the top of the arch. */
export const isRingShell = (nodes) => nodes.some((x) => x.crown);

/** Snow lies on the form, which is a little wider than the mid-surface: the same carry-down factor bending.js uses (a torus: the plan area of the tube over the arch's own). */
export function snowWide(d, nodes, m = null) {
  const first = nodes.find((x) => x.part === 'dome') || nodes[0];
  if (m && m.torus) { const dome = nodes.filter((x) => x.part === 'dome'), a = d.diameter / 2; return (a * a - (a - 2 * m.A) ** 2) / (first.r ** 2 - dome[dome.length - 1].r ** 2); }
  if (m && m.tall) return (m.R / Math.max(...nodes.filter((x) => x.part === 'dome').map((x) => x.r))) ** 2;
  return (d.diameter / 2 / first.r) ** 2;
}

/**
 * The same-all-round loads (harmonic 0) as bending.js writes them: own weight × gd, and own weight × gd + snow ps (kPa already factored) on the plan. N/mm².
 * ctx (0.12 DOME.11, all optional): { bands (floorBands of the mesh: floors hung on the shell), up (snow only where the piece faces up) }. The floors' weight takes gd, their typed
 * load the factor gl handed in per call (0 = left out). With no ctx the result is what it always was.
 */
export function axiLoads(d, hs, wide, ctx = {}) {
  const bands = ctx.bands || [], up = !!ctx.up;
  const rings = (gd, gl, z) => bands.reduce((t, b) => (z > b.zlo && z < b.zhi ? t + (gd * b.Nw + gl * b.Nl) / b.area : t), 0);
  const snowAt = (z, ca, ps) => (z > hs && (!up || ca < 0) ? ps * 1e-3 * Math.abs(ca) * wide : 0);
  return {
    dead: (gd, gl = 0) => (r, z, ca, sa, t) => [0, -(gd * own(d, t) + (bands.length ? rings(gd, gl, z) : 0))],
    snow: (gd, ps, gl = 0) => (r, z, ca, sa, t) => [0, -(gd * own(d, t) + snowAt(z, ca, ps) + (bands.length ? rings(gd, gl, z) : 0))],
  };
}
/** The base of the same-all-round solution as bending.js holds it, and the ring beam's spring (a ring-shaped dome: at both footings). */
export function axiBase(d, nodes, E) {
  const held = d.baseFix === 'fixed' ? { u: true, w: true, b: true } : d.baseFix === 'pinned' ? { u: true, w: true } : { w: true }, two = isRingShell(nodes), last = nodes.length - 1;
  const A = d.footingWidth * d.footingDepth;
  return {
    fix: { 0: held, ...(two ? { [last]: held } : {}) },
    springs: d.baseFix === 'ring' ? [{ node: 0, u: (2 * Math.PI * E * A) / nodes[0].r }, ...(two ? [{ node: last, u: (2 * Math.PI * E * A) / nodes[last].r }] : [])] : [],
  };
}

/** The base fixity used for the first harmonic: a fixed base stays fixed; pinned and ring are held against every movement and free to turn. */
export function baseHeld(d) { return d.baseFix === 'fixed' ? { u: true, v: true, w: true, b: true } : { u: true, v: true, w: true }; }
/** The held movements of the first harmonic: the first node, and for a ring-shaped dome the last as well. */
export function harmonicFix(d, nodes) { const h = baseHeld(d); return isRingShell(nodes) ? { 0: h, [nodes.length - 1]: h } : { 0: h }; }

/**
 * A floor hung on the shell, pushed sideways by an earthquake: its mass (weight + typed load, kN, from floors.js) × `share` (the earthquake's share of the weight, already
 * with its factor) as a first-harmonic RING LOAD at its level. The level falls between two nodes; the load is shared between them by linear interpolation in height, so the
 * total sideways force and its moment about the base are exactly the floor's (Σ w z = z of the level). → [{ node, qr, qt, qz }] in N/mm, the solver's ring loads
 * (q_r = q, q_θ = −q: a horizontal force along x of 2π r q).
 */
export function floorRings(nodes, floors, share) {
  const out = [];
  for (let i = 0; i < floors.length; i++) {
    const f = floors[i], H = share * (f.weight + f.load) * 1000;   // N
    if (!(H > 0)) continue;
    let e = 0;
    for (let j = 0; j < nodes.length - 1; j++) if (nodes[j].z <= f.level && f.level < nodes[j + 1].z) { e = j; break; }
    const a = nodes[e], b = nodes[e + 1], xi = (f.level - a.z) / (b.z - a.z), parts = [[e, 1 - xi], [e + 1, xi]];
    for (let k = 0; k < 2; k++) {
      const nd = parts[k][0], w = parts[k][1];
      if (!(w > 0)) continue;
      const q = (H * w) / (2 * Math.PI * nodes[nd].r);
      out.push({ node: nd, qr: q, qt: -q, qz: 0 });
    }
  }
  return out;
}

/**
 * The first-harmonic cases of a dome. opts = { pieces, stiff (per piece), E (override), cases: ['wind', 'seismic', 'snowUneven'], ring (floors.js ring loads: floors hung on the shell) }.
 * → { base, held ('fixed' | 'free to turn'), pieces, cases: { wind?, seismic?, snowUneven? }, ms (the time it took), notes, torus }.
 * A case = { label, factor, stations [{ z, t, nAlong, nRound, nShear (kN/m amplitudes), mAlong, mRound (kN·m/m amplitudes), side? }], baseMoment, maxMoment { m, z, dir },
 *   maxShear { n, z }, maxTension { stress (MPa), z, dir, face, theta } | null, maxCompression { stress, z, dir, face, theta }, baseShear (kN), overturning (kN·m),
 *   baseVertical (kN/m amplitude), sway (mm, the crown's sideways movement), loadShear, loadMoment (kN, kN·m: the load's own, to check the reactions against),
 *   supportShear, supportMoment (kN, kN·m, signed: all the held rings together, they cancel the load), withDead: true | false, inner? (a ring-shaped dome: the inner footing's
 *   { baseMoment, baseShear, baseVertical }), sol (the solution, for longterm.js) }. All forces and moments carry the load factors in force.
 * Floors hung on the shell (0.12 DOME.11): their weight and typed load are part of the same-all-round dead state the cos θ stresses are added to (weight × the dead factor in use, the
 * typed load × `gammaLive`; where own weight is taken at its SMALLER factor the typed load is left out, a live load cannot be relied on to hold the shell down); in an earthquake
 * their mass is a sideways ring load at their level (floorRings). A ring-shaped dome's floors are not hung on the shell (floors.js), so nothing is added.
 */
export function harmonic(d, m, opts = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const hs = d.stem, E = opts.E || d.modulus, nu = d.poisson, share = Number(d.snowUneven) || 0;
  const { all, nodes, cap } = harmonicNodes(d, m, opts.pieces);
  const torus = isRingShell(nodes), up = !!(m && (m.torus || m.tall)), wide = snowWide(d, nodes, m), floors = torus ? [] : opts.ring || [];
  const gl = d.gammaLive === undefined ? 1 : d.gammaLive;
  const L = lateralLoads(d, hs, wide, up), want = opts.cases || ['wind', 'seismic', 'snowUneven'];
  const list = [];
  const lo = [d.gammaDeadMin, 0], hi = [d.gammaDead, gl];   // the dead state's (own weight, floor load) factors, where tension is worst and where compression is
  if (want.includes('wind') && d.wind > 0) list.push({ id: 'wind', factor: d.gammaWind, area: L.wind(d.wind * d.gammaWind), load: { kind: 'wind', p: d.wind * d.gammaWind }, ring: [], dead: [lo, hi], snow: 0 });
  if (want.includes('seismic') && d.seismic > 0) list.push({ id: 'seismic', factor: d.gammaSeismic, area: L.seismic(d.seismic * d.gammaSeismic), load: { kind: 'seismic', p: d.seismic * d.gammaSeismic, own1: d.density * G * 1e-9, own0: d.finishLoad * 1e-3 }, ring: floorRings(nodes, floors, d.seismic * d.gammaSeismic), dead: [lo, hi], snow: 0 });
  if (want.includes('snowUneven') && d.snow > 0 && share > 0) list.push({ id: 'snowUneven', factor: d.gammaSnow, area: L.snow(d.snow * d.gammaSnow * share), load: { kind: 'snow', p: d.snow * d.gammaSnow * share, hs, wide, up }, ring: [], dead: [[d.gammaDead, gl], [d.gammaDead, gl]], snow: d.snow * d.gammaSnow });
  const out = { base: d.baseFix, held: d.baseFix === 'fixed' ? 'fixed' : 'free to turn', /* i18n-ignore: a value token, the panel does not print it */ pieces: nodes.length - 1, cases: {}, notes: [], torus, floors: floors.length };
  if (!list.length) { out.ms = 0; return out; }
  let sols;
  // Each case's load total is summed here a second time, on its own, and the solver's total must equal it; a case that does not match is solved again
  // alone, and if it still does not match no figure is given. Reason (lead, 2026-11-25): about one run in three of bin/test-dome.mjs under Node 24.19
  // the WIND case came back holding the EARTHQUAKE case's results (same inputs, gone when the call was repeated, never seen with --no-maglev). The
  // cause was the per-case assembly below written as list.forEach((c, k) => …): the engine's mid-tier compiler handed the callback the wrong k. As a
  // plain for loop it has not happened in 30 runs. Loads go to the solver as data (loadAt) and the case loops are plain loops for the same reason.
  const ownTotal = (fn, rings) => {
    let s = 0;
    for (let e = 0; e + 1 < nodes.length; e++) {
      const a = nodes[e], b = nodes[e + 1], Le = Math.hypot(b.r - a.r, b.z - a.z), ca = (b.r - a.r) / Le, sa = (b.z - a.z) / Le;
      for (let g = 0; g < GP.length; g++) { const xi = GP[g][0], f = fn(a.r + xi * (b.r - a.r), a.z + xi * (b.z - a.z), ca, sa, a.t + xi * (b.t - a.t)); s += Math.PI * (a.r + xi * (b.r - a.r)) * (f[0] - f[1]) * GP[g][1] * Le; }
    }
    for (let q = 0; q < rings.length; q++) s += Math.PI * nodes[rings[q].node].r * (rings[q].qr - rings[q].qt);
    return s;
  };
  const sameTotal = (sol, want) => Math.abs(sol.loadShear - want) <= 1e-9 * Math.max(Math.abs(want), 1e-12);
  const fixH = harmonicFix(d, nodes);
  const solveCases = (cs) => solveHarm1({ nodes, E, nu, cases: cs.map((c) => ({ load: c.load, ring: c.ring })), fix: fixH, cap, stiff: opts.stiff || null });
  try {
    sols = solveCases(list);
    for (let k = 0; k < list.length; k++) {
      const ld = list[k].load, want = ownTotal((r, z, ca, sa, t) => loadAt(ld, r, z, ca, sa, t), list[k].ring);
      if (sameTotal(sols[k], want)) continue;
      sols[k] = solveCases([list[k]])[0];
      if (!sameTotal(sols[k], want)) throw new Error('harmonic: the load of case ' + list[k].id + ' did not add up'); // i18n-ignore: a developer assertion, no person sees it
      out.resolved = (out.resolved || 0) + 1;
    }
  } catch (e) { out.failed = String((e && e.message) || e); out.ms = 0; return out; }
  // the same-all-round part under the dead load (and the snow, for uneven snow), on the same pieces: the stress at θ = 0 and θ = π is that part ± this one
  const bands = floorBands(all, floors), AX = axiLoads(d, hs, wide, { bands, up }), deadLoads = [];
  for (const c of list) for (const [gd, glv] of c.dead) deadLoads.push(c.id === 'snowUneven' ? AX.snow(gd, c.snow, glv) : AX.dead(gd, glv));
  const { fix: fix0, springs } = axiBase(d, nodes, E), r0 = nodes[0].r, z0 = nodes[0].z;
  let dead0 = null;
  try { dead0 = solveAxi({ nodes: all, E, nu, loads: deadLoads, fix: fix0, springs, stiff: opts.stiff0 || opts.stiff || null }); } catch { dead0 = null; }
  const np = nodes.length - 1, nB = all.length - 1, lastN = nodes.length - 1;
  // stations: a dome's nine run floor to crown; a ring-shaped dome's run over the arch (outer springline, crown, inner springline)
  const archA = torus ? nodes.findIndex((x) => x.part === 'dome') : 0, archB = torus ? nodes.length - 1 - [...nodes].reverse().findIndex((x) => x.part === 'dome') : 0;
  const idx = (j) => (torus ? Math.min(archB - 1, archA + Math.round((j * (archB - archA - 1)) / 8)) : Math.min(np - 1, Math.round((j * (nB - 1)) / 8)));
  // a plain loop on purpose: see the note above solveCases (the case index must not be left to a callback the engine's compiler may get wrong)
  for (let k = 0; k < list.length; k++) {
    const c = list[k];
    const s = sols[k], k2 = (x) => x / 1000;
    const rowOf = (p, j) => ({ z: p.z, t: p.t, nAlong: p.Ns, nRound: p.Nt, nShear: p.Nst, mAlong: k2(p.Ms), mRound: k2(p.Mt), ...(torus ? { side: nodes[Math.min(nodes.length - 1, j)].side } : {}) });
    let maxM = { m: 0, z: 0, dir: 'along' }, maxS = { n: 0, z: 0 }, maxT = null, maxC = null;
    const lo0 = dead0 ? dead0[2 * k] : null, hi0 = dead0 ? dead0[2 * k + 1] : null;   // dead at the smaller factor, at the larger
    for (let e = 0; e < np; e++) for (let end = 0; end < 2; end++) {
      const p = s.ends[e][end], dl = lo0 ? lo0.ends[e][end] : null, dh = hi0 ? hi0.ends[e][end] : null;
      if (Math.abs(p.Nst) > Math.abs(maxS.n)) maxS = { n: p.Nst, z: p.z };
      for (const [dir, N, M] of [['along', p.Ns, p.Ms], ['round', p.Nt, p.Mt]]) {
        if (Math.abs(M) / 1000 > Math.abs(maxM.m)) maxM = { m: M / 1000, z: p.z, dir };
        for (const theta of [0, 180]) {
          const sg = theta === 0 ? 1 : -1;
          for (const [face, fs] of [['inside', 1], ['outside', -1]]) {
            // tension is worst with the smaller dead load, compression with the larger
            const nl = dl ? dl[dir === 'along' ? 'Ns' : 'Nt'] : 0, ml = dl ? dl[dir === 'along' ? 'Ms' : 'Mt'] : 0, nh = dh ? dh[dir === 'along' ? 'Ns' : 'Nt'] : 0, mh = dh ? dh[dir === 'along' ? 'Ms' : 'Mt'] : 0;
            const stT = (nl + sg * N) / p.t + (fs * 6 * (ml + sg * M)) / (p.t * p.t), stC = (nh + sg * N) / p.t + (fs * 6 * (mh + sg * M)) / (p.t * p.t);
            if (stT > 0 && (!maxT || stT > maxT.stress)) maxT = { stress: stT, z: p.z, dir, face, theta };
            if (!maxC || stC < -maxC.stress) maxC = { stress: -stC, z: p.z, dir, face, theta };
          }
        }
      }
    }
    // the reactions of every held ring together: sideways force and moment about the first node's ring centre (they cancel the load's own)
    let shear = 0, moment = 0;
    const held = Object.keys(s.reactions);
    for (let q = 0; q < held.length; q++) {
      const nd = nodes[Number(held[q])], R = s.reactions[held[q]];
      shear += Math.PI * nd.r * (R[0] - R[1]);
      moment += Math.PI * nd.r * ((nd.z - z0) * (R[0] - R[1]) - nd.r * R[2] - R[3]);
    }
    const R = s.reactions[0] || [0, 0, 0, 0], base = s.ends[0][0];
    const inner = torus ? (() => { const Ri = s.reactions[lastN] || [0, 0, 0, 0], ni = nodes[lastN]; return { baseMoment: k2(s.ends[np - 1][1].Ms), baseShear: Math.abs(Math.PI * ni.r * (Ri[0] - Ri[1])) / 1000, baseVertical: Math.abs(Ri[2]) }; })() : null;
    const crownNode = torus ? nodes.findIndex((x) => x.crown) : nodes.length - 1;
    out.cases[c.id] = {
      label: c.id === 'snowUneven' ? { dead: d.gammaDead, snow: d.gammaSnow, ...(floors.length ? { live: gl } : {}) } : { dead: d.gammaDead, deadMin: d.gammaDeadMin, [c.id]: c.factor, ...(floors.length ? { live: gl } : {}) },
      factor: c.factor, withDead: !!dead0,
      stations: Array.from({ length: 9 }, (_, j) => rowOf(s.pieces[idx(j)], idx(j))),
      baseMoment: k2(base.Ms), maxMoment: maxM, maxShear: maxS, maxTension: maxT, maxCompression: maxC,
      baseShear: torus ? Math.abs(Math.PI * r0 * (R[0] - R[1])) / 1000 : Math.abs(shear) / 1000,
      overturning: torus ? Math.abs(Math.PI * r0 * (r0 * R[2] + R[3])) / 1e6 : Math.abs(moment) / 1e6,
      baseVertical: Math.abs(R[2]),
      sway: s.u[crownNode][0],
      loadShear: Math.abs(s.loadShear) / 1000, loadMoment: Math.abs(s.loadMoment) / 1e6,
      supportShear: shear / 1000, supportMoment: moment / 1e6,
      ...(inner ? { inner, totalShear: Math.abs(shear) / 1000, totalOverturning: Math.abs(moment) / 1e6 } : {}),
      sol: s, caseIndex: k,
    };
  }
  if (d.baseFix === 'ring') out.notes.push('ring');
  out.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  return out;
}
