/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cracked.js: cracking with the typed bars, and creep, in the shell analysis (0.12.1 DOME.13, lane fe3-nonlinear). Host-free, 64-bit, plain loops.
 *
 * THE SAME IDEA AS longterm.js (which does it on the axisymmetric solver), now per facet on any shape. Nothing here is a code value: the tensile strength, the creep
 * coefficient, the bars and the steel's stiffness are the person's. With no tensile strength and no creep typed nothing runs.
 *
 * CREEP: the effective modulus E / (1 + phi) (CEB-FIP Model Code, ACI 209R; Bazant 1972 gives the age-adjusted refinement, not used). It is a property of the LONG-TERM load, so
 * it is applied to the whole run only when every load of the chosen combination is sustained (dead load, floors, shrinkage: the default "long-term" combination); a combination with snow, wind,
 * earthquake or temperature in it runs at the short-term E (said). Everything in the model stands on one modulus, so for loads (weight) the movements are (1 + phi) times the short-term
 * ones and the forces are unchanged; for an imposed strain (shrinkage) the movements are unchanged and the forces fall by 1 / (1 + phi). The short-term figures printed beside are
 * those scaled exactly, so no second factorisation is paid.
 *
 * CRACKING (smeared, fixed crack direction, no tension stiffening). Per facet the check is the one longterm.js makes: the extreme-fibre tension of the uncracked section,
 * N / t + 6 |M| / t^2 on either face, from the facet's membrane forces and moments (values at the facet's centre), against the typed strength f_t. A facet whose principal
 * tension stress exceeds f_t cracks across that principal direction (the crack normal n is kept for the rest of the run: a fixed crack). Once cracked, the stress along the crack
 * and across it is checked in the crack's own axes: a second, orthogonal crack opens where the tension along the first crack passes f_t too. A cracked facet stays cracked.
 * Cracked section per crack normal: the SAME section as longterm.js `crackedSection` (the shell's thickness, ONE mat of bars at mid-thickness, concrete takes no tension, strain
 * plane found by Newton iteration for the facet's N and M in that direction), whose axial and flexural factors rho and xi give, in the crack's axes (n, t):
 *     membrane: concrete  diag( (rho - E_s A_n / (E_c t)) E_c t,  E_c t,  beta G t ) in (n, t, shear), no Poisson coupling in a cracked direction, beta = sqrt(rho_n rho_t) (the geometric mean as longterm.js);
 *               plus the bars: each of the two mats (along the slope and round, the two directions the typed bars have: one mat each way, as quantities.js counts them) adds E_s A v v' with
 *               v = (cos^2 a, sin^2 a, cos a sin a) for its angle a to the crack normal (so a crack not square to the bars is carried by their projection, A_n = A (cos^4 + sin^4));
 *     bending:  diag( xi D_0, D_0, sqrt(xi) G t^3 / 12 ) with D_0 = E_c t^3 / 12;
 *     turned into the facet's axes by the strain rotation (engineering shear) C = T' C_nt T.
 * Uncracked facets keep the plain plane-stress and plate matrices (the bars are counted where the concrete has cracked, as in longterm.js). The coupling between axial force and
 * bending in a cracked section (the neutral axis is off the middle) is dropped, as in longterm.js; so a section's stiffness is the diagonal one, with the other action free.
 * With no bars typed it only reports WHERE it would crack (one pass: nothing softens). Not modelled: tension stiffening, bond slip, aggregate interlock, the steel yielding, a
 * crack that closes again, cracks that rotate.
 *
 * THE ITERATION. Pass k: solve with the current stiffness; check every facet; move each cracked facet's factors (rho_c, xi) toward what its own section gives for the forces now in it.
 * A facet's first step goes all the way; later steps are a fraction `relax`, which starts at 1/2, is multiplied by 0.6 (down to 0.1) whenever the largest change did not fall by at least
 * 5 % since the last pass and is raised by 10 % (up to 0.7) when it did. longterm.js hunted at very low strengths because the section's stiffness depends on its moment and the
 * moment on the stiffness; the fall of the step is what settles it. Settled = at most 0.2 % of the cracked facets (one at least) opened a crack in each of the last two passes AND the two figures the person reads (the movement at the top and the moment along the
 * base) moved by less than OUT_TOL (0.5 %) in the last pass AND the area-weighted mean change of the factors is under MEAN_TOL (2 % of the uncracked stiffness). The largest single change
 * and the share of cracked facets that moved by more than TOL (2 %) are reported but do not decide it: a handful of facets near the line between "all tension" and "partly compressed" hunt
 * between two states for ever without moving anything the person reads (measured: at f_t = 0.03 MPa on the 10 m dome the largest change stays near 30 % while both figures are steady to 0.1 %). At the cap of passes or the time budget the run stops and SAYS so, with the largest remaining change and the share of the cracked facets still moving.
 * Each pass changes K, so each pass refactors: the ordering and the pattern are reused (only the changed facets are re-scattered into the matrix), the Cholesky factor is paid again.
 */
import { facet, strains, toLocal, principal, GAMMA_DRILL } from './element.js';
import { drive } from './system.js';
import { msg } from '../words.js';
import { crackedSection, STIFF_FLOOR } from '../longterm.js';
import { shellSetup, solveUnit, pickCombination } from './buckling.js';
import { nodeField } from './results.js';
import { barField, barsAtCrack } from './barfield.js';
import { layerIncrements } from './layers.js';
import { design as designOf } from '../index.js';   // the bar layout is made again in the run (the worker has the design, not the page's closures)

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
export const MAX_PASSES = 20, TOL = 0.02, MEAN_TOL = 0.02, OUT_TOL = 0.005, RELAX0 = 0.5;
const KN = 1e-3;

/** The bars' area per unit width of one mat (mm2 per mm): pi d^2 / 4 / spacing; 0 when none typed. */
export const barArea = (d) => (d.barDia > 0 && d.barSpacing > 0 ? (Math.PI * d.barDia * d.barDia) / 4 / d.barSpacing : 0);

// ---------------------------------------------------------------------------------------------------------------- the drawn bars and tension stiffening (0.12.1 DOME.33)
/**
 * The cracked section with bars at their own heights (DOME.33): the same plane-section analysis as longterm.js crackedSection (concrete takes no tension, strain plane by Newton iteration for
 * the forces N and M of the section, rho and xi from the Schur complements) with a LIST of bar layers [{ y (mm from mid-thickness, + toward the +y fibre), A (mm2 per mm) }]. With the one layer
 * { y: 0, A: As } it is crackedSection exactly (tested). Textbook: the cracked transformed section, e.g. Ghali, Favre and Elbadry, Concrete Structures: Stresses and Deformations, ch. 2.
 */
export function crackedSectionBars({ t, bars, Ec, Es, N, M }) {
  const h = t / 2, list = bars.filter((b) => b.A > 0);
  const state = (e0, k) => {
    let y1 = 0, y2 = 0;
    if (k > 1e-300) { const y0 = -e0 / k; y1 = -h; y2 = Math.min(h, y0); if (y2 <= y1) y2 = y1; }
    else if (k < -1e-300) { const y0 = -e0 / k; y2 = h; y1 = Math.max(-h, y0); if (y1 >= y2) y1 = y2; }
    else if (e0 < 0) { y1 = -h; y2 = h; }
    const A = y2 - y1, Sy = (y2 * y2 - y1 * y1) / 2, I2 = (y2 ** 3 - y1 ** 3) / 3;
    let Nr = Ec * (e0 * A + k * Sy), Mr = Ec * (e0 * Sy + k * I2), k11 = Ec * A, k12 = Ec * Sy, k22 = Ec * I2;
    for (let i = 0; i < list.length; i++) { const a = Es * list[i].A, y = list[i].y; Nr += a * (e0 + k * y); Mr += a * y * (e0 + k * y); k11 += a; k12 += a * y; k22 += a * y * y; }
    return { A, Nr, Mr, K: [[k11, k12], [k12, k22]] };
  };
  let sa = 0; for (let i = 0; i < list.length; i++) sa += Es * list[i].A;
  const nScale = Ec * t + sa, mScale = (Ec * t ** 3) / 12;
  let e0 = N / (Ec * t), k = (12 * M) / (Ec * t ** 3), converged = false;
  const res = (s) => Math.hypot((s.Nr - N) / nScale, (s.Mr - M) / mScale);
  let s = state(e0, k);
  for (let it = 0; it < 80; it++) {
    const rN = N - s.Nr, rM = M - s.Mr;
    if (Math.hypot(rN / nScale, rM / mScale) < 1e-10) { converged = true; break; }
    const K = [[s.K[0][0] + 1e-9 * nScale, s.K[0][1]], [s.K[1][0], s.K[1][1] + 1e-9 * mScale]], det = K[0][0] * K[1][1] - K[0][1] * K[1][0];
    if (!(Math.abs(det) > 0)) break;
    const de = (rN * K[1][1] - rM * K[0][1]) / det, dk = (rM * K[0][0] - rN * K[1][0]) / det;
    let lam = 1, ok = false;
    for (let b = 0; b < 30; b++) { const sn = state(e0 + lam * de, k + lam * dk); if (res(sn) < res(s) * (1 - 1e-4 * lam) || res(sn) < 1e-12) { e0 += lam * de; k += lam * dk; s = sn; ok = true; break; } lam /= 2; }
    if (!ok) break;
  }
  const S = s.K, S11 = S[0][0], S12 = S[0][1], S22 = S[1][1], EIc = S11 > 0 ? S22 - (S12 * S12) / S11 : S22, EAc = S22 > 1e-9 * mScale ? S11 - (S12 * S12) / S22 : S11;
  return { rho: Math.max(STIFF_FLOOR, Math.min(1, EAc / (Ec * t))), xi: Math.max(STIFF_FLOOR, Math.min(1, EIc / ((Ec * t ** 3) / 12))), eps0: e0, kappa: k, converged };
}

/** The bar layers of a section: one mat at mid-thickness (as before) or two mats, each a cover plus one bar size in from its face (hoops cover + dia / 2, meridians cover + 1.5 dia: their mean). A (mm2 per mm) is the bars' area per direction in all. */
export function barLayers(t, A, mats, cover, dia) {
  const yb = t / 2 - (cover > 0 ? cover : 0) - (dia > 0 ? dia : 0);
  if (mats === 2 && yb > 0) return [{ y: -yb, A: A / 2 }, { y: yb, A: A / 2 }];
  return [{ y: 0, A }];
}

/**
 * TENSION STIFFENING by the distribution coefficient of Eurocode 2 (EN 1992-1-1 eq. 7.19 and 7.18, which follow the CEB-FIP Model Code and Branson's interpolation between the uncracked and the
 * cracked state): zeta = 1 - beta (sigma_cr / sigma)^2 with sigma the extreme-fibre tension of the uncracked section in this direction now and sigma_cr = the tensile strength typed (the cracking
 * stress); the stiffness is  zeta x (cracked) + (1 - zeta) x (uncracked). beta is the person's (empty or 0 = no stiffening, as before; the starting figure offered is 0.5, OURS, "not from a standard":
 * the Eurocode's own 0.5 / 1.0 are for sustained / short loads and are left for the person to type).
 */
export function stiffening(beta, ft, sigma) {
  if (!(beta > 0) || !(sigma > ft) || !(ft > 0)) return 1;
  return Math.min(1, Math.max(0, 1 - beta * (ft / sigma) ** 2));
}

// ---------------------------------------------------------------------------------------------------------------- constitutive matrices
/** The strain rotation T (3 x 3, row-major, engineering shear) from facet axes to axes turned by th. */
const rotT = (th) => { const c = Math.cos(th), s = Math.sin(th); return [c * c, s * s, c * s, s * s, c * c, -c * s, -2 * c * s, 2 * c * s, c * c - s * s]; };
/** T' A T for a diagonal A = (a, b, g) in the turned axes → 3 x 3 in the facet's axes. */
function turnDiag(a, b, g, th) {
  const T = rotT(th), out = new Array(9).fill(0), w = [a, b, g];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += T[k * 3 + i] * w[k] * T[k * 3 + j]; out[i * 3 + j] = s; }
  return out;
}
/**
 * The matrices of a cracked facet: st = { th (crack normal's angle from the facet's x axis), c1, c2, n: { rc, xi }, t: { rc, xi } } (rc = the concrete's share of the axial stiffness left in that direction, xi = the
 * flexural factor). → { C, D, Cm, Dm } as element.js facet() takes them.
 */
export function crackedMaterial(E, nu, t, st, Es, As, psi, extra = null) {
  const Et = E * t, G = E / (2 * (1 + nu)), D0 = (E * t ** 3) / 12, rn = st.c1 ? st.n.rc : 1, rt = st.c2 ? st.t.rc : 1, xn = st.c1 ? st.n.xi : 1, xt = st.c2 ? st.t.xi : 1;
  const C = turnDiag(rn * Et, rt * Et, Math.sqrt(rn * rt) * G * t, st.th), D = turnDiag(xn * D0, xt * D0, Math.sqrt(xn * xt) * G * t ** 3 / 12, st.th);
  if (extra && extra.drawn) { if (extra.cbar) for (let i = 0; i < 9; i++) C[i] += Es * extra.cbar[i]; }   // the drawn bars of this facet (barfield.js), each at its own angle: none in a facet the layout leaves bare
  else if (As > 0) for (const a of [psi, psi + Math.PI / 2]) {
    const c = Math.cos(a), s = Math.sin(a), v = [c * c, s * s, c * s], k = Es * As;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] += k * v[i] * v[j];
  }
  if (extra && extra.dC) { for (let i = 0; i < 9; i++) { C[i] += extra.dC[i]; D[i] += extra.dD[i]; } }   // foam and membrane do not crack: they stay in parallel with the cracked concrete (layers.js layerIncrements)
  return { C, D, Cm: C[0], Dm: D[0] };
}

/** Per facet: psi = the angle (radians, in the facet's own axes) of the bars "along the slope" (steepest ascent in the facet's plane; at a flat top, away from the dome's centre), and the same direction's components. */
export function barAxes(mesh, sys, geo) {
  const M = mesh.M, psi = new Float64Array(M), a1 = new Float64Array(M), a2 = new Float64Array(M), up = [0, 0, 1], u0 = mesh.units[0];
  for (let e = 0; e < M; e++) {
    const fr = sys.facets[e].fr, n = fr.e3;
    let a = [up[0] - n[0] * n[2], up[1] - n[1] * n[2], up[2] - n[2] * n[2]], al = Math.hypot(a[0], a[1], a[2]);
    if (al < 0.03) { const cx = geo.cen[3 * e] - u0.cx, cy = geo.cen[3 * e + 1] - u0.cy, dd = cx * n[0] + cy * n[1]; a = [cx - n[0] * dd, cy - n[1] * dd, -n[2] * dd]; al = Math.hypot(a[0], a[1], a[2]) || 1; }
    a = [a[0] / al, a[1] / al, a[2] / al];
    a1[e] = a[0] * fr.e1[0] + a[1] * fr.e1[1] + a[2] * fr.e1[2]; a2[e] = a[0] * fr.e2[0] + a[1] * fr.e2[1] + a[2] * fr.e2[2]; psi[e] = Math.atan2(a2[e], a1[e]);
  }
  return { psi, a1, a2 };
}

// ---------------------------------------------------------------------------------------------------------------- the matrix updated in place
/** Add (Knew - the facet's current K) of facet e to the assembled matrix (the same scatter as ShellSystem.prepare), and make Knew the facet's. */
function replaceFacet(sys, e, fnew) {
  const { Ap, Ai, Ax, dof, rep } = sys, T = sys.m.T, Kold = sys.facets[e].K, Knew = fnew.K;
  const find = (row, col) => { let lo = Ap[col], hi = Ap[col + 1] - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (Ai[mid] < row) lo = mid + 1; else hi = mid; } return lo; };
  const list = new Array(18);
  for (let a = 0; a < 18; a++) {
    const node = T[3 * e + ((a / 6) | 0)], c = a % 6, tt = rep[node] || [[node, 1]], l = [];
    for (const [mm, w] of tt) { const d = dof[6 * mm + c]; if (d >= 0) l.push(d, w); }
    list[a] = l;
  }
  for (let a = 0; a < 18; a++) {
    const la = list[a]; if (!la.length) continue;
    for (let b = 0; b < 18; b++) {
      const lb = list[b]; if (!lb.length) continue;
      const kab = Knew[a * 18 + b] - Kold[a * 18 + b]; if (kab === 0) continue;
      for (let i = 0; i < la.length; i += 2) for (let j = 0; j < lb.length; j += 2) { const di = la[i], dj = lb[j]; if (di > dj) continue; Ax[find(di, dj)] += kab * la[i + 1] * lb[j + 1]; }
    }
  }
  sys.facets[e] = fnew;
}

// ---------------------------------------------------------------------------------------------------------------- solutions and summaries
/** Solve the terms [{ id, factor, ctx-case }] on the system as it is now: { U, N, M, nodeM } the factor-weighted sums (and the unit solutions when keep). */
function solveTerms(ctx, terms, keep = false) {
  const { sys, mesh } = ctx, M = mesh.M, nn = mesh.N, out = { U: new Float64Array(6 * nn), N: new Float64Array(3 * M), M: new Float64Array(3 * M), nodeM: new Float64Array(9 * M), units: keep ? {} : null };
  for (let k = 0; k < terms.length; k++) {
    const tm = terms[k]; if (tm.factor === 0) continue;
    const s = solveUnit(ctx, tm.id);
    if (keep) out.units[tm.id] = s;
    const f = tm.factor;
    for (let i = 0; i < out.U.length; i++) out.U[i] += f * s.U[i];
    for (let i = 0; i < out.N.length; i++) { out.N[i] += f * s.N[i]; out.M[i] += f * s.M[i]; }
    for (let i = 0; i < out.nodeM.length; i++) out.nodeM[i] += f * s.nodeM[i];
  }
  return out;
}
/** The same sums from solutions made at the creep modulus, turned into the short-term ones exactly: a load's movements / (1 + phi); a strain's forces x (1 + phi). */
function shortFromLong(units, terms, phi, nU, nM) {
  const out = { U: new Float64Array(nU), N: new Float64Array(nM), M: new Float64Array(nM), nodeM: new Float64Array(3 * nM) };
  for (const tm of terms) {
    const s = units[tm.id]; if (!s || tm.factor === 0) continue;
    const f = tm.factor, su = s.e0 ? 1 : 1 / (1 + phi), sf = s.e0 ? 1 + phi : 1;
    for (let i = 0; i < nU; i++) out.U[i] += f * su * s.U[i];
    for (let i = 0; i < nM; i++) { out.N[i] += f * sf * s.N[i]; out.M[i] += f * sf * s.M[i]; }
    for (let i = 0; i < 3 * nM; i++) out.nodeM[i] += f * sf * s.nodeM[i];
  }
  return out;
}

/** The figures of one solution: movements, moment along at the base nodes, the largest moment and the largest fibre tension (the uncracked-section formula). */
export function summarize(ctx, sol, ax) {
  const { mesh } = ctx, M = mesh.M, nn = mesh.N, U = sol.U;
  let dm = 0, dn = -1, zTop = -Infinity, top = -1;
  for (let n = 0; n < nn; n++) { if (!mesh.used[n]) continue; const v = Math.hypot(U[6 * n], U[6 * n + 1], U[6 * n + 2]); if (v > dm) { dm = v; dn = n; } if (mesh.X[3 * n + 2] > zTop) { zTop = mesh.X[3 * n + 2]; top = n; } }
  const nodeFacets = new Array(nn).fill(null);
  for (let e = 0; e < M; e++) for (let k = 0; k < 3; k++) { const n = mesh.T[3 * e + k]; (nodeFacets[n] || (nodeFacets[n] = [])).push(e); }
  let bmS = 0, bmN = 0, bmMax = 0;
  for (const n of mesh.base) for (const e of nodeFacets[n] || []) {
    const k = [mesh.T[3 * e], mesh.T[3 * e + 1], mesh.T[3 * e + 2]].indexOf(n), mx = sol.nodeM[9 * e + 3 * k], my = sol.nodeM[9 * e + 3 * k + 1], mxy = sol.nodeM[9 * e + 3 * k + 2], a1 = ax.a1[e], a2 = ax.a2[e];
    const ma = (mx * a1 * a1 + my * a2 * a2 + 2 * mxy * a1 * a2) * KN; bmS += ma; bmN++; if (Math.abs(ma) > Math.abs(bmMax)) bmMax = ma;
  }
  let mM = 0, ten = 0;
  for (let e = 0; e < M; e++) {
    const t = mesh.th[e], p = principal(sol.M[3 * e], sol.M[3 * e + 1], sol.M[3 * e + 2]); mM = Math.max(mM, Math.abs(p.max), Math.abs(p.min));
    const s6 = 6 / (t * t), a = principal(sol.N[3 * e] / t + s6 * sol.M[3 * e], sol.N[3 * e + 1] / t + s6 * sol.M[3 * e + 1], sol.N[3 * e + 2] / t + s6 * sol.M[3 * e + 2]), b = principal(sol.N[3 * e] / t - s6 * sol.M[3 * e], sol.N[3 * e + 1] / t - s6 * sol.M[3 * e + 1], sol.N[3 * e + 2] / t - s6 * sol.M[3 * e + 2]);
    ten = Math.max(ten, a.max, b.max);
  }
  return {
    maxMovement: { mm: dm, x: dn >= 0 ? mesh.X[3 * dn] : 0, y: dn >= 0 ? mesh.X[3 * dn + 1] : 0, z: dn >= 0 ? mesh.X[3 * dn + 2] : 0 },
    topMovement: top >= 0 ? { mm: Math.hypot(U[6 * top], U[6 * top + 1], U[6 * top + 2]), down: -U[6 * top + 2], z: zTop } : null,
    baseMoment: bmN ? bmS / bmN : 0, baseMomentMax: bmMax, maxMoment: mM * KN, maxTension: ten,
  };
}

// ---------------------------------------------------------------------------------------------------------------- the iteration
/**
 * Generator: the cracking iteration on a prepared and factored system. ctx = { sys, mesh (X, T, th, N, M, base, used, units), geo }; p = { terms: [{ id, factor }] (ctx.uc.cases has each id),
 * ft (MPa, > 0), Es, As (mm2 / mm of one mat; 0 = report only), phi (creep coefficient the system already carries, only to scale the short-term figures), maxPasses, budgetMs, tol, ax (barAxes) }.
 * Returns { passes, settled, maxChange, moving (share of the cracked facets still moving), newCracks, history, state (per facet: null | { th, c1, c2, n, t }), first (the uncracked solution), last (the final one), units (the uncracked unit solutions) }.
 */
export function* crackIterate(ctx, p) {
  const { sys, mesh } = ctx, M = mesh.M, E = sys.m.E, nu = sys.m.nu, ft = p.ft, Es = p.Es, As = p.As, tol = p.tol || TOL, maxPasses = p.maxPasses || MAX_PASSES, ax = p.ax, t0 = now(), budget = p.budgetMs || Infinity;
  const state = new Array(M).fill(null), history = [], nm = p.mats === 2 ? 2 : 1, cover = p.cover || 0, dia = p.dia || 0, beta = Number(p.beta) > 0 ? Number(p.beta) : 0, Adir = As * nm;
  const drawn = Array.isArray(p.bars), inc = p.layerInc || null;   // DOME.33 second pass: `bars` = barField().layers (per facet, the steel that lies in it); layerInc(e) = { dC, dD } of the foam and membrane
  let first = null, units = null, last = null, settled = false, maxChange = 0, meanChange = 0, moving = 0, newCracks = 0, pass = 0;
  const tstate = (e) => state[e] || (state[e] = { th: 0, c1: false, c2: false, n: { rc: 1, xi: 1, relax: RELAX0 }, t: { rc: 1, xi: 1, relax: RELAX0 } });
  for (pass = 1; pass <= maxPasses; pass++) {
    const sol = solveTerms(ctx, p.terms, pass === 1);
    if (pass === 1) { first = sol; units = sol.units; }
    last = sol;
    // the check and the new factors
    newCracks = 0; maxChange = 0; let cracked = 0, movingN = 0, wA = 0, wC = 0; const changed = [];
    const ec = E;   // the modulus the system stands on (the creep modulus when creep applies)
    for (let e = 0; e < M; e++) {
      const t = mesh.th[e], N = [sol.N[3 * e], sol.N[3 * e + 1], sol.N[3 * e + 2]], Mo = [sol.M[3 * e], sol.M[3 * e + 1], sol.M[3 * e + 2]], s6 = 6 / (t * t);
      let st = state[e], dirty = false;
      if (!st) {
        const pin = principal(N[0] / t + s6 * Mo[0], N[1] / t + s6 * Mo[1], N[2] / t + s6 * Mo[2]), pout = principal(N[0] / t - s6 * Mo[0], N[1] / t - s6 * Mo[1], N[2] / t - s6 * Mo[2]);
        const g = pin.max >= pout.max ? pin : pout;
        if (g.max > ft) { st = tstate(e); st.th = g.ang; st.c1 = true; newCracks++; dirty = true; }
      } else if (st.c1 && !st.c2) {
        // across the first crack: the tension along it
        const c = Math.cos(st.th), s = Math.sin(st.th), tt = [s * s, c * c, -2 * c * s];   // stress rotation to the t axis
        const nt = tt[0] * (N[0] / t + s6 * Mo[0]) + tt[1] * (N[1] / t + s6 * Mo[1]) + tt[2] * (N[2] / t + s6 * Mo[2]), no = tt[0] * (N[0] / t - s6 * Mo[0]) + tt[1] * (N[1] / t - s6 * Mo[1]) + tt[2] * (N[2] / t - s6 * Mo[2]);
        if (Math.max(nt, no) > ft) { st.c2 = true; newCracks++; dirty = true; }
      }
      if (!st || !st.c1) continue;
      cracked++;
      if (drawn || As > 0) {
        const c = Math.cos(st.th), s = Math.sin(st.th), Nn = c * c * N[0] + s * s * N[1] + 2 * c * s * N[2], Mn = c * c * Mo[0] + s * s * Mo[1] + 2 * c * s * Mo[2];
        const Nt = s * s * N[0] + c * c * N[1] - 2 * c * s * N[2], Mt = s * s * Mo[0] + c * c * Mo[1] - 2 * c * s * Mo[2];
        let layersN, layersT, shareN, shareT;
        if (drawn) {   // the bars of the layout: each direction sees the steel's area across (n) or along (t) the crack, layer by layer
          const bc = barsAtCrack(p.bars[e], st.th); layersN = bc.n; layersT = bc.t; shareN = (Es * bc.an) / (ec * t); shareT = (Es * bc.at) / (ec * t); st.cbar = bc.total;
        } else {
          const ca = Math.cos(ax.psi[e] - st.th), sa = Math.sin(ax.psi[e] - st.th), Aeff = Adir * (ca ** 4 + sa ** 4);
          shareN = shareT = (Es * Aeff) / (ec * t); layersN = layersT = barLayers(t, Aeff, nm, cover, dia);
        }
        const dirs = [['n', Nn, Mn, true, layersN, shareN], ['t', Nt, Mt, st.c2, layersT, shareT]];
        let ch = 0;
        for (const [key, Nd, Md, on, layers, steelShare] of dirs) {
          if (!on) continue;
          const sec = crackedSectionBars({ t, bars: layers, Ec: ec, Es, N: Nd, M: Md }), cur = st[key];
          // tension stiffening: between the cracked state and the uncracked one by zeta (stiffening() above); the uncracked section's extreme-fibre tension in this direction now
          const zeta = beta > 0 ? stiffening(beta, ft, Math.max(Nd / t + (6 * Math.abs(Md)) / (t * t), Nd / t - (6 * Math.abs(Md)) / (t * t))) : 1;
          const tr = zeta * Math.max(0, sec.rho - steelShare) + (1 - zeta), tx = zeta * sec.xi + (1 - zeta);
          const fresh = cur.rc === 1 && cur.xi === 1;   // a direction's first step goes all the way
          const dr = tr - cur.rc, dx = tx - cur.xi;
          ch = Math.max(ch, fresh ? 1 : Math.max(Math.abs(dr), Math.abs(dx)));
          // this facet's own step: halved (down to 2 %) each time its change turns round (it is hunting between two states), grown by 20 % (up to 0.7) while it keeps one way
          if (cur.dr !== undefined && (dr * cur.dr < 0 || dx * cur.dx < 0)) cur.relax = Math.max(0.02, cur.relax * 0.5); else if (cur.dr !== undefined) cur.relax = Math.min(0.7, cur.relax * 1.2);
          cur.dr = dr; cur.dx = dx;
          const rr = fresh ? 1 : cur.relax;
          const nr = cur.rc + rr * dr, nx = cur.xi + rr * dx;
          if (Math.abs(nr - cur.rc) > 1e-9 || Math.abs(nx - cur.xi) > 1e-9) { cur.rc = nr; cur.xi = nx; dirty = true; }
        }
        maxChange = Math.max(maxChange, ch); if (ch > tol) movingN++; wA += ctx.geo.area[e]; wC += ctx.geo.area[e] * ch;
      }
      if (dirty) changed.push(e);
    }
    moving = cracked ? movingN / cracked : 0;
    meanChange = wA > 0 ? wC / wA : 0;   // the area-weighted mean change: a few facets hunting between two states move the maximum, not the structure
    const sm = summarize(ctx, sol, ax);
    history.push({ pass, cracked, newCracks, maxChange, meanChange, moving, changed: changed.length, ms: now() - t0, top: sm.topMovement ? sm.topMovement.mm : 0, baseMoment: sm.baseMoment });
    yield { stage: 'crack', frac: Math.min(0.95, pass / maxPasses), pass, cracked };
    if (!(drawn || As > 0) || cracked === 0) { settled = true; break; }   // nothing softens (no bars) or nothing cracks: one solution is the answer
    const prev = history.length > 1 ? history[history.length - 2] : null, hh = history[history.length - 1];
    hh.outChange = prev ? Math.max(Math.abs(hh.top - prev.top) / Math.max(1e-12, Math.abs(hh.top)), Math.abs(hh.baseMoment - prev.baseMoment) / Math.max(1e-12, Math.abs(hh.baseMoment))) : 1;
    const few = (k) => k <= Math.max(1, 0.002 * cracked);   // a lone facet opening late is not a pattern still growing
    if (few(newCracks) && prev && few(prev.newCracks) && hh.outChange <= OUT_TOL && meanChange <= MEAN_TOL) { settled = true; break; }
    if (pass === maxPasses || now() - t0 > budget) break;
    // new matrices for the changed facets, then the factor again
    const keep = sys.F && sys.stats ? { factorMs: sys.stats.factorMs, flops: sys.stats.flops } : null;
    for (const e of changed) {
      const a = mesh.T[3 * e], b = mesh.T[3 * e + 1], c = mesh.T[3 * e + 2], X = mesh.X;
      const mat = crackedMaterial(ec, nu, mesh.th[e], state[e], Es, Adir, ax.psi[e], drawn || inc ? { drawn, cbar: drawn ? state[e].cbar || null : null, ...(inc ? inc(e) : {}) } : null);
      replaceFacet(sys, e, facet([[X[3 * a], X[3 * a + 1], X[3 * a + 2]], [X[3 * b], X[3 * b + 1], X[3 * b + 2]], [X[3 * c], X[3 * c + 1], X[3 * c + 2]]], ec, nu, mesh.th[e], GAMMA_DRILL, mat));
    }
    const tf = now(); yield* sys.factor(); history[history.length - 1].factorMs = now() - tf;
    if (keep) { sys.stats.firstFactorMs = keep.factorMs; }
  }
  if (pass > maxPasses) pass = maxPasses;
  return { passes: Math.min(pass, maxPasses), settled, maxChange, meanChange, moving, newCracks, history, state, first, last, units };
}

// ---------------------------------------------------------------------------------------------------------------- the whole analysis of a design
const SUSTAINED = new Set(['dead', 'floors', 'shrink', 'earth']);
/**
 * The terms of the cracking run: the long-term combination (dead load, floors, and shrinkage when typed) or a named combination of the design.
 * → { id, label, terms, sustained, shrink }
 */
export function crackTerms(d, opt, id = null) {
  if (id && id !== 'longterm') { const cb = pickCombination(d, opt, id); if (!cb) throw new Error(msg('dome.lib.fe.nocase', { id })); return { id: cb.id, label: cb.label, terms: cb.terms.map(([i, f]) => ({ id: i, factor: f })), sustained: cb.terms.every(([i]) => SUSTAINED.has(i)) }; }
  const dead = pickCombination(d, { ...opt, combos: [] }, 'dead'), terms = dead.terms.map(([i, f]) => ({ id: i, factor: f })), sh = Number(opt.shrinkage) || 0, gS = opt.gammaShrink === undefined || opt.gammaShrink === null || opt.gammaShrink === '' ? 1 : Number(opt.gammaShrink);
  if (sh !== 0) terms.push({ id: 'shrink', factor: -sh * gS });
  return { id: 'longterm', label: { dead: d.gammaDeadAlone, shrink: sh !== 0 ? gS : null }, terms, sustained: true };
}

/**
 * Generator: cracking and creep of a design. opt: as analysisSteps (detail, windDir, floors, ...), plus tensile (MPa), creep (phi), steelModulus (MPa), crackCase ('longterm' (default) or a combination id),
 * maxPasses, budgetMs, crackCase, ctx (a ready set-up, made with the right E: tests). Returns the result (see the top of this file and `summary`): { kind: 'cracked', ... }.
 */
export function* crackedSteps(d, opt = {}) {
  const t0 = now(), ft = Number(opt.tensile ?? d.tensile) || 0, phi = Number(opt.creep ?? d.creep) || 0, Es = Number(opt.steelModulus ?? d.steelModulus) > 0 ? Number(opt.steelModulus ?? d.steelModulus) : 200000, As = barArea(d);
  const notes = [];
  if (!(ft > 0) && !(phi > 0)) return { kind: 'cracked', skipped: true, notes: [{ code: 'fe3.crack.nothing' }] };
  const ct = crackTerms(d, opt, opt.crackCase), applyCreep = phi > 0 && ct.sustained, E0 = d.modulus, Eeff = applyCreep ? E0 / (1 + phi) : E0;
  if (phi > 0 && !ct.sustained) notes.push({ code: 'fe3.crack.creepshort' });
  const ctx = opt.ctx || (yield* shellSetup(d, { ...opt, E: Eeff })), { mesh, sys, geo } = ctx;   // DOME.33 second pass: the foam and membrane layers stay in (they were left out before)
  const ax = barAxes(mesh, sys, geo);
  // the bars of the layout (second pass): made again from the raw input, then laid on the mesh facet by facet; not possible (no raw input, no layout) = the typed size and spacing, said
  let field = null, fieldNote = null;
  if (opt.barsFrom === 'layout' && opt.raw && d.barDia > 0 && d.barSpacing > 0) {
    yield { stage: 'bars', frac: 0 };
    try {
      const full = designOf(opt.raw, opt.spec || null, { keepPieces: true, grid: 'fine', layBars: true });
      const pcs = full.rebar && full.rebar.applicable ? full.rebar.pieces : null;
      if (pcs && pcs.length) { field = barField(pcs, mesh, geo, sys); field.pieces = pcs.length; } else fieldNote = { code: 'fe3.crack.barsTyped', vars: { why: full.rebar ? full.rebar.why || 'none' : 'none' } };
    } catch (err) { fieldNote = { code: 'fe3.crack.barsTyped', vars: { why: String((err && err.message) || err) } }; }
    if (fieldNote) notes.push(fieldNote);
  }
  const inc = opt.layers ? layerIncrements(mesh, d, { ...opt, E: Eeff }) : null;
  const drawn = !!field, hasBars = drawn || As > 0;
  yield { stage: 'solve', frac: 0 };
  let it;
  if (ft > 0) it = yield* crackIterate(ctx, { terms: ct.terms, ft, Es, As, maxPasses: opt.maxPasses, budgetMs: opt.budgetMs ?? 45000, ax, mats: opt.barMats === 'two' ? 2 : 1, cover: d.cover, dia: d.barDia, beta: opt.tsBeta, bars: drawn ? field.layers : undefined, layerInc: inc });
  else { const sol = solveTerms(ctx, ct.terms, true); it = { passes: 1, settled: true, maxChange: 0, moving: 0, newCracks: 0, history: [], state: new Array(mesh.M).fill(null), first: sol, last: sol, units: sol.units }; }
  // the figures
  const nU = 6 * mesh.N, nM = 3 * mesh.M;
  const before = applyCreep ? summarize(ctx, shortFromLong(it.units, ct.terms, phi, nU, nM), ax) : summarize(ctx, it.first, ax);
  const creepOnly = applyCreep ? summarize(ctx, it.first, ax) : null;
  const after = summarize(ctx, it.last, ax);
  // the cracked pattern, the stiffness lost, the steel stress
  const st = it.state, M = mesh.M, cr = new Float64Array(M), loss = new Float64Array(M), steel = new Float64Array(M), loseB = new Float64Array(M);
  let aAll = 0, aCr = 0, one = 0, two = 0, lossM = 0, lossB = 0, sMax = 0, sAt = -1, over = 0, nCr = 0;
  const allow = Number(d.steelStress) > 0 ? Number(d.steelStress) : 0, zlo = Math.min(...Array.from(mesh.base, (n) => mesh.X[3 * n + 2]), Infinity);
  void zlo;
  const ec = sys.m.E, nu = sys.m.nu;
  for (let e = 0; e < M; e++) {
    const A = geo.area[e], t = mesh.th[e]; aAll += A;
    const s = st[e]; if (!s || !s.c1) continue;
    nCr++; aCr += A; cr[e] = s.c2 ? 2 : 1; if (s.c2) two++; else one++;
    if (hasBars) {
      const mat = sys.facets[e].mat, C0 = (ec * t) / (1 - nu * nu), D0 = (C0 * t * t) / 12, li = inc ? inc(e) : null, trC = mat.C[0] + mat.C[4] - (li ? li.dC[0] + li.dC[4] : 0), trD = mat.D[0] + mat.D[4] - (li ? li.dD[0] + li.dD[4] : 0);
      loss[e] = Math.max(0, 1 - trC / (2 * C0)); loseB[e] = Math.max(0, 1 - trD / (2 * D0)); lossM += A * loss[e]; lossB += A * loseB[e];
      // the steel's strain at mid-thickness along each mat, from the facet's membrane strain
      const ug = new Float64Array(18), T = mesh.T; for (let k = 0; k < 3; k++) for (let c = 0; c < 6; c++) ug[6 * k + c] = it.last.U[6 * T[3 * e + k] + c];
      const eps = strains(sys.facets[e], toLocal(sys.facets[e], ug)).eps;
      let w = 0; if (drawn && !field.layers[e]) continue; for (const a of [ax.psi[e], ax.psi[e] + Math.PI / 2]) { const c = Math.cos(a), si = Math.sin(a), v = Es * (eps[0] * c * c + eps[1] * si * si + eps[2] * c * si); if (Math.abs(v) > Math.abs(w)) w = v; }
      steel[e] = w; if (Math.abs(w) > sMax) { sMax = Math.abs(w); sAt = e; } if (allow > 0 && Math.abs(w) > allow) over++;
    }
  }
  const fields = { crack: nodeField(mesh, geo, cr), loss: nodeField(mesh, geo, loss), steel: nodeField(mesh, geo, steel) };
  // the cracked share by height (eight bands over the shell's height)
  let zmin = Infinity, zmax = -Infinity; for (let e = 0; e < M; e++) { const z = geo.cen[3 * e + 2]; zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); }
  const nb = 8, bands = Array.from({ length: nb }, (_, i) => ({ z0: zmin + ((zmax - zmin) * i) / nb, z1: zmin + ((zmax - zmin) * (i + 1)) / nb, area: 0, cracked: 0 }));
  for (let e = 0; e < M; e++) { const b = bands[Math.min(nb - 1, Math.floor(((geo.cen[3 * e + 2] - zmin) / Math.max(1e-9, zmax - zmin)) * nb))]; b.area += geo.area[e]; if (st[e] && st[e].c1) b.cracked += geo.area[e]; }
  let zc0 = Infinity, zc1 = -Infinity; for (let e = 0; e < M; e++) if (st[e] && st[e].c1) { zc0 = Math.min(zc0, geo.cen[3 * e + 2]); zc1 = Math.max(zc1, geo.cen[3 * e + 2]); }
  const rt = (a, b) => (Math.abs(a) > 1e-12 ? b / a : null);
  const res = {
    kind: 'cracked', case: ct.id, label: ct.label, terms: ct.terms, tensile: ft || null, creep: phi > 0 ? { phi, E: E0, Eeff, applied: applyCreep } : null,
    bars: hasBars ? { dia: d.barDia, spacing: d.barSpacing, area: As, Es, mats: opt.barMats === 'two' ? 2 : 1, cover: d.cover, drawn: true, source: drawn ? 'layout' : 'typed', stiffening: Number(opt.tsBeta) > 0 ? Number(opt.tsBeta) : null, ...(drawn ? { pieces: field.pieces, length: field.stats.length, matched: field.stats.share, facets: field.stats.facets, sets: field.stats.sets } : {}) } : null, layers: opt.layers ? { foam: !!opt.layers.foam, membrane: !!opt.layers.membrane } : null, noBars: !hasBars && ft > 0,
    passes: it.passes, settled: it.settled, maxChange: it.maxChange, meanChange: it.meanChange, moving: it.moving, newCracks: it.newCracks, history: it.history,
    cracked: ft > 0 ? { facets: nCr, of: M, areaShare: aAll > 0 ? aCr / aAll : 0, one, two, z0: nCr ? zc0 : null, z1: nCr ? zc1 : null, bands: bands.map((b) => ({ z0: b.z0, z1: b.z1, share: b.area > 0 ? b.cracked / b.area : 0 })) } : null,
    stiffness: hasBars && nCr ? { membraneLoss: aAll > 0 ? lossM / aAll : 0, bendingLoss: aAll > 0 ? lossB / aAll : 0, inCrackedMembrane: aCr > 0 ? lossM / aCr : 0, inCrackedBending: aCr > 0 ? lossB / aCr : 0 } : null,
    before, creepOnly, after, ratio: { movement: rt(before.maxMovement.mm, after.maxMovement.mm), top: before.topMovement && after.topMovement ? rt(before.topMovement.mm, after.topMovement.mm) : null, baseMoment: rt(before.baseMoment, after.baseMoment), maxMoment: rt(before.maxMoment, after.maxMoment) },
    steel: hasBars && nCr ? { max: sMax, x: sAt >= 0 ? geo.cen[3 * sAt] : 0, y: sAt >= 0 ? geo.cen[3 * sAt + 1] : 0, z: sAt >= 0 ? geo.cen[3 * sAt + 2] : 0, allowable: allow || null, over, ratio: allow > 0 ? sMax / allow : null } : null,
    fields, mesh: { N: mesh.N, M: mesh.M, X: mesh.X, T: mesh.T, th: mesh.th, kind: mesh.kind }, notes,
    stats: { ...sys.stats, ...(mesh.stats || {}), elements: mesh.M, nodes: mesh.N, hmin: mesh.h0, hmax: mesh.hmax },
    timing: { meshMs: ctx.tMesh || 0, passes: it.passes, passMs: it.history.length ? it.history[it.history.length - 1].ms / it.history.length : 0, totalMs: now() - t0 },
  };
  if (ft > 0 && hasBars && !it.settled) notes.push({ code: 'fe3.crack.unsettled', vars: { passes: it.passes, change: Math.round(it.maxChange * 1000) / 10, moving: Math.round(it.moving * 1000) / 10 } });
  if (ft > 0 && !hasBars) notes.push({ code: 'fe3.crack.nobars' });
  if (ft > 0 && !nCr) notes.push({ code: 'fe3.crack.none' });
  if (opt.keepSystem) { res.sys = sys; res.ctx = ctx; res.iterate = it; res.ax = ax; }
  return res;
}

/** Run the cracking analysis at once (a worker, Node). */
export function runCracked(d, opt = {}, onProgress = null) { return drive(crackedSteps(d, opt), onProgress); }
