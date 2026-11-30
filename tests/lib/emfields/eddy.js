/* SPDX-License-Identifier: Apache-2.0 */
/**
 * eddy.js — flat (2-D) time-harmonic eddy currents in long straight conductors, per metre of length (0.12 EC.9).
 *
 * Equation (magnetic vector potential A_z, phasors e^{jωt}, RMS values; e.g. Silvester & Ferrari, "Finite Elements for Electrical Engineers",
 * ch. 8 on eddy-current problems; Bastos & Sadowski, "Electromagnetic Modeling by Finite Element Methods", ch. 6):
 *   −∇·((1/μ)∇A) + jωσA = σE,   J = σ(E − jωA),
 * where E is the driving field along the conductor, one unknown constant per conductor, found so each conductor carries its given total
 * current (superposition of one unit solution per conductor, then a small complex system). A = 0 on the outer boundary.
 * Per metre: voltage drop of conductor c is E_c, loss is ∫|J|²/σ dS, so R_ac = P/|I|².
 *
 * Closed forms used as checks:
 *  - skin depth δ = sqrt(2/(ωμσ)); a field entering a conducting slab of thickness L decays as sinh(γ(L − x))/sinh(γL), γ = (1 + j)/δ
 *    (Ramo, Whinnery & Van Duzer, "Fields and Waves in Communication Electronics", §3.16-3.17).
 *  - a round wire of radius a: Z_int = R_dc · (ka/2) · J0(ka)/J1(ka), k = (1 − j)/δ (the same text, §4.5; Bessel functions of complex argument).
 * A calculation aid, not an approval.
 */
import { assemble, tensorMesh, polarMesh, lines, grade, triArea, gradients } from './fem.js';

export const MU0 = 4e-7 * Math.PI;
export const skinDepth = (f, sigma, mur = 1) => Math.sqrt(2 / (2 * Math.PI * f * MU0 * mur * sigma));

// complex helpers on [re, im]
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };

/** Bessel J0 and J1 of a complex argument by their power series (Abramowitz & Stegun 9.1.10); good for |z| up to about 12 in 64-bit numbers. */
export function besselJ01(z) {
  const q = cmul(z, z), m4 = [-q[0] / 4, -q[1] / 4]; let term0 = [1, 0], term1 = [1, 0], j0 = [1, 0], j1 = [1, 0];
  for (let m = 1; m < 80; m++) {
    term0 = cmul(term0, m4); term0 = [term0[0] / (m * m), term0[1] / (m * m)]; j0 = [j0[0] + term0[0], j0[1] + term0[1]];
    term1 = cmul(term1, m4); term1 = [term1[0] / (m * (m + 1)), term1[1] / (m * (m + 1))]; j1 = [j1[0] + term1[0], j1[1] + term1[1]];
    if (Math.hypot(...term0) < 1e-17 * Math.hypot(...j0) && Math.hypot(...term1) < 1e-17 * Math.hypot(...j1)) break;
  }
  return { j0, j1: cmul([z[0] / 2, z[1] / 2], j1) };
}

/** Closed form for a solid round wire: → { Rdc, Rac, ratio, Lint (H/m), delta } per metre. */
export function roundWireExact({ a, sigma, f, mur = 1 }) {
  const Rdc = 1 / (sigma * Math.PI * a * a), delta = skinDepth(f, sigma, mur);
  if (!(f > 0)) return { Rdc, Rac: Rdc, ratio: 1, Lint: MU0 * mur / (8 * Math.PI), delta: Infinity };
  const ka = [a / delta, -a / delta], { j0, j1 } = besselJ01(ka), z = cmul([ka[0] / 2, ka[1] / 2], cdiv(j0, j1));
  return { Rdc, Rac: Rdc * z[0], ratio: z[0], Lint: Rdc * z[1] / (2 * Math.PI * f), delta };
}

/**
 * The solver. mesh; nu (1/μ) per triangle; sigma per triangle; cond: conductor number per triangle (−1 = not a driven conductor);
 * currents: [[re, im] RMS amperes per conductor]; f in hertz; fixed: nodes where A = 0.
 * → { A: {re, im}, E: [[re, im]] V/m per conductor, I, loss: W/m per conductor, Z: [[re, im]] Ω/m per conductor (E/I), Jtri: |J| per triangle (A/m², RMS, centroid) }
 */
export function solveEddy(mesh, { nu, sigma, cond, currents, f, fixed }) {
  const w = 2 * Math.PI * f, nt = mesh.tris.length, nc = currents.length, area = mesh.tris.map((_, e) => Math.abs(triArea(mesh, e)));
  const c = { re: new Float64Array(nt), im: Float64Array.from(sigma, (s) => w * s) }, fx = new Map(fixed.map((i) => [i, [0, 0]]));
  const { A } = assemble(mesh, { k: nu, c, fixed: fx }); A.factor();
  // one unit solution per conductor: E = 1 V/m in conductor j
  const unit = [], n = mesh.nodes.length;
  for (let j = 0; j < nc; j++) {
    const br = new Float64Array(n);
    for (let e = 0; e < nt; e++) if (cond[e] === j) for (const i of mesh.tris[e]) br[i] += sigma[e] * area[e] / 3;
    for (const i of fixed) br[i] = 0;
    unit.push(A.solve(br, null));
  }
  // current in conductor d from unit solution j: ∫σ(δ_dj − jωA_j) dS  (A linear on the triangle: its integral is the mean of the three nodes times the area)
  const G = Array.from({ length: nc }, () => Array.from({ length: nc }, () => [0, 0]));
  for (let e = 0; e < nt; e++) { const d = cond[e]; if (d < 0) continue; const t = mesh.tris[e];
    for (let j = 0; j < nc; j++) { const ar = (unit[j].re[t[0]] + unit[j].re[t[1]] + unit[j].re[t[2]]) / 3, ai = (unit[j].im[t[0]] + unit[j].im[t[1]] + unit[j].im[t[2]]) / 3;
      G[d][j][0] += sigma[e] * area[e] * ((d === j ? 1 : 0) + w * ai); G[d][j][1] += sigma[e] * area[e] * (-w * ar); } }
  // solve G·E = I (small dense complex system, Gauss with partial pivoting)
  const M = G.map((r, i) => [...r.map((v) => v.slice()), currents[i].slice()]);
  for (let k = 0; k < nc; k++) {
    let p = k; for (let i = k + 1; i < nc; i++) if (Math.hypot(...M[i][k]) > Math.hypot(...M[p][k])) p = i;
    [M[k], M[p]] = [M[p], M[k]];
    for (let i = k + 1; i < nc; i++) { const fct = cdiv(M[i][k], M[k][k]); for (let j = k; j <= nc; j++) { const v = cmul(fct, M[k][j]); M[i][j] = [M[i][j][0] - v[0], M[i][j][1] - v[1]]; } }
  }
  const E = new Array(nc);
  for (let i = nc - 1; i >= 0; i--) { let sum = M[i][nc].slice(); for (let j = i + 1; j < nc; j++) { const v = cmul(M[i][j], E[j]); sum = [sum[0] - v[0], sum[1] - v[1]]; } E[i] = cdiv(sum, M[i][i]); }
  const Ar = new Float64Array(n), Ai = new Float64Array(n);
  for (let j = 0; j < nc; j++) for (let i = 0; i < n; i++) { Ar[i] += E[j][0] * unit[j].re[i] - E[j][1] * unit[j].im[i]; Ai[i] += E[j][0] * unit[j].im[i] + E[j][1] * unit[j].re[i]; }
  // J = σ(E − jωA) at the nodes of each conductor triangle; loss = ∫|J|²/σ with J linear: A/6·(Σ|J_i|² + Re(J1J2* + J2J3* + J1J3*))
  const loss = new Array(nc).fill(0), I = Array.from({ length: nc }, () => [0, 0]), Jtri = new Float64Array(nt);
  for (let e = 0; e < nt; e++) { const d = cond[e]; if (d < 0) continue; const t = mesh.tris[e], s = sigma[e];
    const J = t.map((i) => [s * (E[d][0] + w * Ai[i]), s * (E[d][1] - w * Ar[i])]);
    const sq = J[0][0] ** 2 + J[0][1] ** 2 + J[1][0] ** 2 + J[1][1] ** 2 + J[2][0] ** 2 + J[2][1] ** 2;
    const cross = J[0][0] * J[1][0] + J[0][1] * J[1][1] + J[1][0] * J[2][0] + J[1][1] * J[2][1] + J[0][0] * J[2][0] + J[0][1] * J[2][1];
    loss[d] += area[e] / 6 * (sq + cross) / s;
    const mr = (J[0][0] + J[1][0] + J[2][0]) / 3, mi = (J[0][1] + J[1][1] + J[2][1]) / 3; I[d][0] += mr * area[e]; I[d][1] += mi * area[e]; Jtri[e] = Math.hypot(mr, mi);
  }
  return { A: { re: Ar, im: Ai }, E, I, loss, Z: E.map((e, i) => cdiv(e, currents[i])), Jtri };
}

/** A solid round wire (radius a) alone in a round air region out to radius b, carrying I amperes RMS. Checked against roundWireExact. */
export function roundWire({ a, sigma, f, mur = 1, I = 1, b = null, rings = 28, nth = 32 }) {
  const delta = skinDepth(f || 1e-9, sigma, mur), bb = b || 6 * a;
  // rings crowded towards the surface, where the current is
  const inner = lines(0, a, rings).map((r) => a * (1 - Math.pow(1 - r / a, 1.6))), outer = []; for (let i = 1; i <= 10; i++) outer.push(a * Math.pow(bb / a, i / 10));
  // the mesh draws each circle as a polygon; stretch the radii so the polygon has the circle's area (then the DC resistance is exact)
  const th = 2 * Math.PI / nth, eq = Math.sqrt(th / Math.sin(th));
  const radii = [...inner, ...outer].map((r) => r * eq), mesh = polarMesh(radii, nth);
  const isIn = (e) => mesh.ring[e] < rings, nu = mesh.tris.map((_, e) => 1 / (MU0 * (isIn(e) ? mur : 1))), sig = mesh.tris.map((_, e) => (isIn(e) ? sigma : 0)), cond = mesh.tris.map((_, e) => (isIn(e) ? 0 : -1));
  const fixed = []; for (let k = 0; k < nth; k++) fixed.push(mesh.id(radii.length - 2, k));
  const r = solveEddy(mesh, { nu, sigma: sig, cond, currents: [[I, 0]], f: f || 0, fixed }), ex = roundWireExact({ a, sigma, f, mur });
  // the polygon the mesh draws is a little smaller than the circle: compare resistances on the meshed area
  let area = 0; mesh.tris.forEach((_, e) => { if (isIn(e)) area += Math.abs(triArea(mesh, e)); });
  const Rac = r.loss[0] / (I * I), w = 2 * Math.PI * (f || 0), profile = inner.map((rad, i) => { const nd = i === 0 ? 0 : mesh.id(i - 1, 0); return [rad, Math.hypot(sigma * (r.E[0][0] + w * r.A.im[nd]), sigma * (r.E[0][1] - w * r.A.re[nd]))]; });
  // internal inductance from the magnetic energy inside the wire: L = ∫|B|²/μ dS / |I|²  (RMS values: energy = ½·L·I_peak² = L·I_rms²)
  const gr = gradients(mesh, r.A.re), gi = gradients(mesh, r.A.im); let wm = 0;
  mesh.tris.forEach((_, e) => { if (isIn(e)) wm += nu[e] * (gr[e][0] ** 2 + gr[e][1] ** 2 + gi[e][0] ** 2 + gi[e][1] ** 2) * Math.abs(triArea(mesh, e)); });
  return { Rac, Rdc: ex.Rdc, RdcMesh: 1 / (sigma * area), ratio: Rac * sigma * area, exact: ex, delta, Lint: wm / (I * I), Z: r.Z[0], profile, nodes: mesh.nodes.length };
}

/**
 * Rectangular bars (bus bars, flat conductors) in an air box. bars: [{ x, y (centre, m), w, h, I: [re, im] A RMS }], all of conductivity sigma.
 * → { bars: [{ Rdc, Rac, ratio, loss (W/m), Z: [re, im] (Ω/m) }], delta, loopL (H/m, two bars carrying equal and opposite current), mesh, Jtri }
 */
export function bars({ bars: list, sigma, f, mur = 1, cells = 12, pad = null }) {
  const delta = skinDepth(f || 1e-9, sigma, mur);
  const minX = Math.min(...list.map((b) => b.x - b.w / 2)), maxX = Math.max(...list.map((b) => b.x + b.w / 2)), minY = Math.min(...list.map((b) => b.y - b.h / 2)), maxY = Math.max(...list.map((b) => b.y + b.h / 2));
  const span = Math.max(maxX - minX, maxY - minY), P = pad || 4 * span;
  const axis = (key, half, lo, hi) => {
    const cuts = [...new Set(list.flatMap((b) => [b[key] - b[half] / 2, b[key] + b[half] / 2]).map((v) => +v.toPrecision(12)))].sort((p, q) => p - q);
    const inside = (m) => list.some((b) => m > b[key] - b[half] / 2 && m < b[key] + b[half] / 2);
    const h0 = Math.min(...list.map((b) => b[half])) / cells;
    let out = grade(cuts[0], lo, h0, 1.35).reverse();
    for (let i = 0; i + 1 < cuts.length; i++) { const a = cuts[i], b = cuts[i + 1], m = (a + b) / 2, n = inside(m) ? cells : Math.max(3, Math.min(cells, Math.round((b - a) / h0 / 2))); out = out.concat(lines(a, b, n, true).slice(1)); }
    return out.concat(grade(cuts[cuts.length - 1], hi, h0, 1.35).slice(1));
  };
  const xs = axis('x', 'w', minX - P, maxX + P), ys = axis('y', 'h', minY - P, maxY + P), mesh = tensorMesh(xs, ys);
  const which = mesh.cell.map(([i, j]) => { const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2; return list.findIndex((b) => Math.abs(x - b.x) < b.w / 2 && Math.abs(y - b.y) < b.h / 2); });
  const nu = which.map((c) => 1 / (MU0 * (c >= 0 ? mur : 1))), sig = which.map((c) => (c >= 0 ? sigma : 0));
  const fixed = []; for (let j = 0; j < mesh.ny; j++) for (let i = 0; i < mesh.nx; i++) if (i === 0 || j === 0 || i === mesh.nx - 1 || j === mesh.ny - 1) fixed.push(j * mesh.nx + i);
  const r = solveEddy(mesh, { nu, sigma: sig, cond: which, currents: list.map((b) => b.I), f: f || 0, fixed });
  const out = list.map((b, i) => { const Rdc = 1 / (sigma * b.w * b.h), i2 = b.I[0] ** 2 + b.I[1] ** 2, Rac = i2 > 0 ? r.loss[i] / i2 : NaN; return { Rdc, Rac, ratio: Rac / Rdc, loss: r.loss[i], Z: r.Z[i] }; });
  let loopL = null, loopR = null;
  if (list.length === 2 && Math.hypot(list[0].I[0] + list[1].I[0], list[0].I[1] + list[1].I[1]) < 1e-9 * Math.hypot(...list[0].I) && f > 0) {
    // go and return: the loop voltage per metre is E1 − E2 for the current I1
    const z = cdiv([r.E[0][0] - r.E[1][0], r.E[0][1] - r.E[1][1]], list[0].I); loopR = z[0]; loopL = z[1] / (2 * Math.PI * f);
  }
  return { bars: out, delta, loopL, loopR, mesh, cond: which, Jtri: r.Jtri, nodes: mesh.nodes.length };
}

/** A field entering a conducting slab (thickness L, A = 1 on one face, 0 on the other): the solved profile and the closed form. */
export function slab({ L, sigma, f, mur = 1, n = 120 }) {
  const xs = lines(0, L, n), mesh = tensorMesh(xs, [0, L / n]), nt = mesh.tris.length, w = 2 * Math.PI * f, delta = skinDepth(f, sigma, mur);
  const fixed = new Map([[0, [1, 0]], [mesh.nx, [1, 0]], [mesh.nx - 1, [0, 0]], [2 * mesh.nx - 1, [0, 0]]]);
  const { A, br, bi } = assemble(mesh, { k: new Array(nt).fill(1 / (MU0 * mur)), c: { re: new Float64Array(nt), im: new Float64Array(nt).fill(w * sigma) }, fixed }), u = A.solve(br, bi);
  // exact: sinh(γ(L − x))/sinh(γL) with γ = (1 + j)/δ
  const csinh = (z) => [Math.sinh(z[0]) * Math.cos(z[1]), Math.cosh(z[0]) * Math.sin(z[1])], den = csinh([L / delta, L / delta]);
  const pts = xs.map((x, i) => { const ex = cdiv(csinh([(L - x) / delta, (L - x) / delta]), den); return { x, re: u.re[i], im: u.im[i], exRe: ex[0], exIm: ex[1] }; });
  return { delta, pts };
}
