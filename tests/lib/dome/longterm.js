/* SPDX-License-Identifier: Apache-2.0 */
/**
 * longterm.js — creep and cracked stiffness of the dome's concrete (0.12 DOME.7, lane forces). Host-free.
 *
 * The person types a creep coefficient and a tensile strength; both are empty by default and then nothing here runs. There is no code value in this file.
 *
 * CREEP. The effective modulus method: a long-term load acts on a concrete of modulus E / (1 + φ), φ the creep coefficient (the usual age-adjusted
 * form without the ageing factor: Bažant 1972 gives the refinement; CEB-FIP Model Code and ACI 209R write the same E / (1 + φ) for a load applied once
 * and left on). The dead load is the long-term load here; snow, wind and earthquake are short-term and use E. The dead-load case is solved again
 * with E / (1 + φ) and set beside the short-term one. Everything in this model stands on one modulus (shell, stem wall, ring beam spring), so scaling
 * it scales every movement by 1 + φ and leaves every force and moment as it was: that is what the result says, with the numbers. Creep changes forces
 * only through cracking (below), where the steel's share of the stiffness depends on the modular ratio E_s / E_c,eff.
 *
 * CRACKED STIFFNESS. Per piece of the meridian and per direction (along the meridian, round the dome) the band's section is the shell's thickness t
 * with a single mat of bars at mid-thickness (one mat each way, as quantities.js counts them), per unit width:
 *     concrete: stress E_c ε where ε < 0 (compression), zero where ε ≥ 0 (cracked, no tension carried), strain ε(y) = ε0 + κ y, y towards the inside face
 *     steel:    stress E_s ε at y = 0, area A_s = π d² / 4 / spacing per unit width
 * A band cracks when the extreme-fibre tensile stress of the uncracked state, N / t + 6 |M| / t², exceeds the tensile strength f_t. For a cracked band the
 * strain plane (ε0, κ) carrying that N and M is found by Newton iteration on the piecewise-linear section (the equilibrium N = ∫σ dy, M = ∫σ y dy), and
 * the band's stiffness becomes the diagonal of the section's tangent matrix, each entry with the other action left free (the Schur complement; bending = the cracked
 * transformed section's flexural rigidity), as factors of the uncracked E t and E t³ / 12. The remaining coupling between axial and bending is dropped. Along and round are
 * reduced separately, joined through the orthotropic law (shellfe.js / harmonic.js `stiff`: the cross term is c ν √(a b) with c = 0 in a cracked band, the plane-stress
 * factor 1 / (1 − (cν)²) with it); shear and twist take the geometric mean. Cracking is taken as the same all the way round (the shell model's stiffness cannot vary with θ), set by the worse side. A band that has cracked
 * stays cracked. The model is solved again with the new stiffness until the cracked pattern stops changing and no band's stiffness differs by more than 2 per cent of the uncracked stiffness from what its own section gives for the moments now in it
 * (a band's first step goes all the way, later steps are half and then shrink), at most 30 times or 2 seconds; if it does not settle, that is said. A floor of 1 per mille on every factor only keeps the matrix solvable, it is
 * not a property of concrete. Tension stiffening, bond slip, aggregate interlock and the steel yielding are not modelled. With no bars typed, only the places
 * where it would crack are reported and the stiffness is left alone.
 * Source for the cracked transformed section: any reinforced-concrete text (e.g. Park and Paulay, Reinforced Concrete Structures, ch. 2 and 6); the Newton
 * solution of the piecewise-linear section is our own.
 */
import { bending } from './bending.js';
import { solveAxi } from './shellfe.js';
import { solveHarm1, harmonicNodes, snowWide, axiLoads, axiBase, lateralLoads, harmonicFix, floorRings, isRingShell } from './harmonic.js';
import { floorBands } from './bending.js';

export const STIFF_FLOOR = 1e-3;   // keeps the matrix solvable; not a property of concrete
const MAX_ITER = 30, TOL = 0.02, DAMP = 0.5;

/** Tensile stress at the worst fibre of an uncracked section: force N (+ tension), moment M, thickness t (per unit width). */
export const fibreTension = (N, M, t) => N / t + (6 * Math.abs(M)) / (t * t);

/**
 * The cracked section (see the file's header). → { rho, xi (stiffness factors axial, bending), eps0, kappa, depth (compressed depth, mm), converged }.
 * t (mm), As (mm² per mm of width), Ec, Es (MPa), N (N/mm, + tension), M (N·mm/mm, + stretches the +y face).
 */
export function crackedSection({ t, As, Ec, Es, N, M }) {
  const h = t / 2;
  const state = (e0, k) => {
    // compressed interval [y1, y2] of the concrete within [−h, h]
    let y1 = 0, y2 = 0;
    if (k > 1e-300) { const y0 = -e0 / k; y1 = -h; y2 = Math.min(h, y0); if (y2 <= y1) y2 = y1; }
    else if (k < -1e-300) { const y0 = -e0 / k; y2 = h; y1 = Math.max(-h, y0); if (y1 >= y2) y1 = y2; }
    else if (e0 < 0) { y1 = -h; y2 = h; }
    const A = y2 - y1, Sy = (y2 * y2 - y1 * y1) / 2, I2 = (y2 ** 3 - y1 ** 3) / 3;
    const a = Es * As;
    return { A, Sy, I2, Nr: Ec * (e0 * A + k * Sy) + a * e0, Mr: Ec * (e0 * Sy + k * I2), K: [[Ec * A + a, Ec * Sy], [Ec * Sy, Ec * I2]] };
  };
  const nScale = Ec * t + Es * As, mScale = (Ec * t ** 3) / 12;
  let e0 = N / (Ec * t), k = (12 * M) / (Ec * t ** 3), converged = false;
  const res = (s) => Math.hypot((s.Nr - N) / nScale, (s.Mr - M) / mScale);
  let s = state(e0, k);
  for (let it = 0; it < 80; it++) {
    const rN = N - s.Nr, rM = M - s.Mr;
    if (Math.hypot(rN / nScale, rM / mScale) < 1e-10) { converged = true; break; }
    // regularised tangent: a bare tension crack with no bars has no stiffness at all
    const K = [[s.K[0][0] + 1e-9 * nScale, s.K[0][1]], [s.K[1][0], s.K[1][1] + 1e-9 * mScale]], det = K[0][0] * K[1][1] - K[0][1] * K[1][0];
    if (!(Math.abs(det) > 0)) break;
    const de = (rN * K[1][1] - rM * K[0][1]) / det, dk = (rM * K[0][0] - rN * K[1][0]) / det;
    let lam = 1, ok = false;
    for (let b = 0; b < 30; b++) { const sn = state(e0 + lam * de, k + lam * dk); if (res(sn) < res(s) * (1 - 1e-4 * lam) || res(sn) < 1e-12) { e0 += lam * de; k += lam * dk; s = sn; ok = true; break; } lam /= 2; }
    if (!ok) break;
  }
  const y0 = Math.abs(k) > 1e-300 ? -e0 / k : null;
  // the diagonal factors: the section's tangent matrix S has a coupling S12 (the compressed zone is not centred), so each factor is the stiffness with the OTHER
  // action left free to adjust (the Schur complement): bending EI = S22 − S12² / S11 is the cracked transformed section's flexural rigidity about its own neutral axis
  // (hand check: x = −a + √(a² + a t) with a = E_s A_s / E_c, EI = E_c x³ / 3 + E_s A_s (t/2 − x)²); axial EA = S11 − S12² / S22, or S11 when nothing is compressed
  const S = s.K, S11 = S[0][0], S12 = S[0][1], S22 = S[1][1], EIc = S11 > 0 ? S22 - (S12 * S12) / S11 : S22, EAc = S22 > 1e-9 * mScale ? S11 - (S12 * S12) / S22 : S11;
  return { rho: Math.max(STIFF_FLOOR, Math.min(1, EAc / (Ec * t))), xi: Math.max(STIFF_FLOOR, Math.min(1, EIc / ((Ec * t ** 3) / 12))), eps0: e0, kappa: k, depth: s.A, neutral: y0, converged };
}

/**
 * Iterate a model to a stable cracked pattern. t(e) = the piece's thickness; run(stiff) → { states(e) → { s: [{ N, M }], t: [{ N, M }] }, out } where the states
 * are every combination of force and moment that piece must be checked in (both sides of the dome for a cos θ load, the three stations of the piece).
 * → { stiff (per piece { ms, mt, bs, bt } or null while nothing has cracked), cracked: [{ s, t }], iterations, settled, first (the uncracked run's output),
 *   out (the last run's output) }.
 */
export function crackIterate({ n, t, Ec, Es, As, ft, run, maxIter = MAX_ITER, deadline = Infinity }) {
  const cracked = Array.from({ length: n }, () => ({ s: false, t: false })), fac = Array.from({ length: n }, () => ({ ms: 1, mt: 1, bs: 1, bt: 1, c: 1 }));
  let stiff = null, first = null, out = null, settled = false, it = 0, lastChange = 0, resid = 0;
  for (it = 1; it <= maxIter; it++) {
    const r = run(stiff); out = r.out; if (!first) first = r.out;
    let changed = false;
    resid = 0;
    // after the pattern has stopped growing the steps shrink (1/2, then smaller): a sequence that keeps hunting is frozen, and the true residual below says so
    const relax = DAMP / (1 + Math.max(0, it - lastChange - 3) / 3);
    for (let e = 0; e < n; e++) {
      const st = r.states(e), th = t(e);
      for (const dir of ['s', 't']) {
        let worst = null;
        for (const x of st[dir]) { const f = fibreTension(x.N, x.M, th); if (!worst || f > worst.f) worst = { ...x, f }; }
        if (!cracked[e][dir] && worst && worst.f > ft) { cracked[e][dir] = true; changed = true; }
        if (!cracked[e][dir]) continue;
        if (!(As > 0)) continue;   // no bars typed: say where, do not soften
        const sec = crackedSection({ t: th, As, Ec, Es, N: worst.N, M: worst.M }), key = dir === 's' ? ['ms', 'bs'] : ['mt', 'bt'];
        const tgt = [sec.rho, sec.xi], now = [fac[e][key[0]], fac[e][key[1]]];
        const wasUncracked = now[0] === 1 && now[1] === 1;
        // a band's first step goes the whole way to the cracked section's stiffness; after that part of a step (a full step hunts: the section's stiffness
        // depends on its moment, which depends on the stiffness)
        key.forEach((kk, i) => {
          resid = Math.max(resid, wasUncracked ? 1 : Math.abs(tgt[i] - now[i]));   // in fractions of the uncracked stiffness
          fac[e][kk] = wasUncracked ? tgt[i] : now[i] + relax * (tgt[i] - now[i]);
        });
      }
    }
    if (changed) lastChange = it;
    if (!(As > 0)) { settled = true; break; }   // the stiffness never changes: one run is the answer
    cracked.forEach((c, e) => { fac[e].c = c.s || c.t ? 0 : 1; });   // cracked concrete does not contract sideways: no Poisson coupling in a cracked band
    stiff = fac.map((f) => ({ ...f }));
    if (!changed && resid < TOL && it > 1) { settled = true; break; }
    if (Date.now() > deadline) break;
  }
  if (As > 0 && stiff) { const r = run(stiff); out = r.out; }   // the answer is a solution with the final stiffness
  return { stiff, cracked, iterations: Math.min(it, maxIter), settled, residual: resid, first, out };
}

/**
 * The dome's combinations to check, with the load factors in force: { id, gd, gl, ps, lat, ring, E, longTerm }. Lateral cases use the smaller dead factor (tension is worst with the least dead
 * load) and leave the floors' typed load out; the others take it with `gammaLive`. ctx (0.12 DOME.11) = { nodes (the harmonic mesh), floors (floors.js ring loads: floors hung on the
 * shell), up (snow only where the piece faces up) }: the floors' weight and typed load are part of the long-term (dead) load; in an earthquake their mass is a ring load at their level.
 */
export function comboList(d, hs, wide, ctx = {}) {
  const L = lateralLoads(d, hs, wide, !!ctx.up), out = [], E0 = d.modulus, creep = Number(d.creep) > 0, floors = ctx.floors || [], nodes = ctx.nodes || null;
  const gl = d.gammaLive === undefined ? 1 : d.gammaLive;
  out.push({ id: 'dead', gd: d.gammaDeadAlone, gl, ps: 0, lat: null, ring: [], E: creep ? E0 / (1 + d.creep) : E0, longTerm: creep });
  if (d.snow > 0) out.push({ id: 'snow', gd: d.gammaDead, gl, ps: d.snow * d.gammaSnow, lat: null, ring: [], E: E0 });
  if (d.wind > 0) out.push({ id: 'wind', gd: d.gammaDeadMin, gl: 0, ps: 0, lat: L.wind(d.wind * d.gammaWind), ring: [], E: E0 });
  if (d.seismic > 0) out.push({ id: 'seismic', gd: d.gammaDeadMin, gl: 0, ps: 0, lat: L.seismic(d.seismic * d.gammaSeismic), ring: nodes ? floorRings(nodes, floors, d.seismic * d.gammaSeismic) : [], E: E0 });
  if (d.snow > 0 && Number(d.snowUneven) > 0) out.push({ id: 'snowUneven', gd: d.gammaDead, gl, ps: d.snow * d.gammaSnow, lat: L.snow(d.snow * d.gammaSnow * d.snowUneven), ring: [], E: E0 });
  return out;
}

/** The solutions of one combination with a given stiffness: the same-all-round part and the cos θ part. */
function solveCombo(d, m, mesh, combo, stiff, pieces, ctx = {}) {
  const { all, nodes, cap } = mesh, hs = d.stem, wide = snowWide(d, nodes, m), AX = axiLoads(d, hs, wide, { bands: floorBands(all, ctx.floors || []), up: !!ctx.up }), nu = d.poisson, np = nodes.length - 1;
  const { fix, springs } = axiBase(d, nodes, combo.E);
  const st0 = stiff ? (all.length > nodes.length ? [...stiff, stiff[np - 1]] : stiff) : null, st1 = stiff || null;
  const load = combo.ps > 0 ? AX.snow(combo.gd, combo.ps, combo.gl) : AX.dead(combo.gd, combo.gl);
  const h0 = solveAxi({ nodes: all, E: combo.E, nu, loads: [load], fix, springs, stiff: st0 })[0];
  const h1 = combo.lat ? solveHarm1({ nodes, E: combo.E, nu, cases: [{ area: combo.lat, ring: combo.ring || [] }], fix: harmonicFix(d, nodes), cap, stiff: st1 })[0] : null;
  void pieces;
  return { h0, h1 };
}

/** Piece e's states for the crack check from the two solutions. */
function statesOf(sol, e) {
  const pos = (h) => [h.ends[e][0], h.pieces[e], h.ends[e][1]], a = pos(sol.h0), b = sol.h1 ? pos(sol.h1) : null, sg = b ? [1, -1] : [0];
  const out = { s: [], t: [] };
  for (let i = 0; i < 3; i++) for (const g of sg) {
    out.s.push({ N: a[i].Ns + (b ? g * b[i].Ns : 0), M: a[i].Ms + (b ? g * b[i].Ms : 0) });
    out.t.push({ N: a[i].Nt + (b ? g * b[i].Nt : 0), M: a[i].Mt + (b ? g * b[i].Mt : 0) });
  }
  return out;
}

const measure = (sol, nodesAll, np) => ({
  crownDrop: -sol.h0.u[isRingShell(nodesAll) ? nodesAll.findIndex((x) => x.crown) : nodesAll.length - 1][1],
  sway: sol.h1 ? sol.h1.u[isRingShell(nodesAll) ? nodesAll.findIndex((x) => x.crown) : np - 1][0] : 0,
  baseMoment: sol.h0.ends[0][0].Ms / 1000,
  baseMomentLateral: sol.h1 ? sol.h1.ends[0][0].Ms / 1000 : 0,
  maxTension: (() => { let mx = 0; for (let e = 0; e < np; e++) for (const dir of ['s', 't']) for (const x of statesOf(sol, e)[dir]) mx = Math.max(mx, fibreTension(x.N, x.M, sol.h0.pieces[e].t)); return mx; })(),
});

/** Runs of neighbouring pieces cracked in the same direction(s), as bands { from, to (mm above the floor), dir: 'along' | 'round' | 'both', n (pieces) }. */
function bands(sol, cracked) {
  const out = [];
  let prev = null;
  cracked.forEach((c, e) => {
    if (!c.s && !c.t) { prev = null; return; }
    const dir = c.s && c.t ? 'both' : c.s ? 'along' : 'round', za = sol.h0.ends[e][0].z, zb = sol.h0.ends[e][1].z, lo = Math.min(za, zb), hi = Math.max(za, zb);
    if (prev && prev.dir === dir) { prev.from = Math.min(prev.from, lo); prev.to = Math.max(prev.to, hi); prev.n++; } else { prev = { from: lo, to: hi, dir, n: 1 }; out.push(prev); }
  });
  return out;
}

/** The bars' area per unit width of one mat (mm² per mm): π d² / 4 / spacing; 0 when no bar size and spacing are typed. */
export function barArea(d) { return d.barDia > 0 && d.barSpacing > 0 ? (Math.PI * d.barDia * d.barDia) / 4 / d.barSpacing : 0; }

/**
 * Creep: the dead-load case solved again with E / (1 + φ). → null (no coefficient typed) | { creep, E, Eeff, dead: { short, long, ratio } } with each of short and long =
 * { crownDrop, baseSpread (mm), baseMoment, maxMoment (kN·m/m), basePush (kN/m), ringTension (kN) }.
 */
export function creepEffect(d, m, pieces, ring = []) {
  if (!(Number(d.creep) > 0)) return null;
  const pick = (b) => { const c = b.cases.dead; return c ? { crownDrop: c.crownDrop, baseSpread: c.baseSpread, baseMoment: c.baseMoment, maxMoment: c.maxMoment.m, basePush: c.basePush, ringTension: c.ringTension } : null; };
  const short = bending(d, m, ring), long = bending({ ...d, modulus: d.modulus / (1 + d.creep) }, m, ring);   // floors hung on the shell are part of the long-term load
  if (short.failed || long.failed || !short.cases.dead || !long.cases.dead) return { creep: d.creep, E: d.modulus, Eeff: d.modulus / (1 + d.creep), failed: true };
  const s = pick(short), l = pick(long), ratio = {};
  for (const k of Object.keys(s)) ratio[k] = Math.abs(s[k]) > 1e-12 ? l[k] / s[k] : null;
  void pieces;
  return { creep: d.creep, E: d.modulus, Eeff: d.modulus / (1 + d.creep), dead: { short: s, long: l, ratio } };
}

/**
 * Cracked stiffness of every combination. → null (no tensile strength typed) | { tensile, bars: { dia, spacing, area } | null, Es, cases: { id: { combo, longTerm, noBars,
 * count (pieces cracked in either direction), of (pieces), share (of the meridian's length), bands, settled, iterations, before { crownDrop, sway, baseMoment,
 * baseMomentLateral, maxTension (MPa) }, after (same, with the cracked stiffness; equal to before when no bars are typed), ratio } }, ms }.
 */
export function cracking(d, m, opts = {}) {
  if (!(Number(d.tensile) > 0)) return null;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const mesh = harmonicNodes(d, m, opts.pieces ?? 100), np = mesh.nodes.length - 1, wide = snowWide(d, mesh.nodes, m);
  const ctx = { nodes: mesh.nodes, floors: isRingShell(mesh.nodes) ? [] : opts.ring || [], up: !!(m && (m.torus || m.tall)) };
  const As = barArea(d), Es = d.steelModulus > 0 ? d.steelModulus : 200000, out = { tensile: d.tensile, bars: As > 0 ? { dia: d.barDia, spacing: d.barSpacing, area: As } : null, Es, cases: {}, pieces: np };
  const deadlineAt = Date.now() + (opts.budgetMs ?? 2000);
  const len = mesh.nodes.map((nd, i) => (i ? Math.hypot(nd.r - mesh.nodes[i - 1].r, nd.z - mesh.nodes[i - 1].z) : 0)), total = len.reduce((a, b) => a + b, 0);
  for (const combo of comboList(d, d.stem, wide, ctx)) {
    let r;
    try {
      r = crackIterate({
        n: np, t: (e) => mesh.nodes[e].t, Ec: combo.E, Es, As, ft: d.tensile, deadline: deadlineAt,
        run: (stiff) => { const sol = solveCombo(d, m, mesh, combo, stiff, np, ctx); return { out: sol, states: (e) => statesOf(sol, e) }; },
      });
    } catch (e) { out.cases[combo.id] = { combo: combo.id, failed: String((e && e.message) || e) }; continue; }
    const cnt = r.cracked.filter((c) => c.s || c.t).length, len2 = r.cracked.reduce((a, c, e) => a + (c.s || c.t ? len[e + 1] : 0), 0);
    const before = measure(r.first, mesh.all, np), after = measure(r.out, mesh.all, np), rt = (a, b) => (Math.abs(a) > 1e-12 ? b / a : null);
    out.cases[combo.id] = {
      combo: combo.id, longTerm: !!combo.longTerm, noBars: !(As > 0), count: cnt, of: np, share: total > 0 ? len2 / total : 0, bands: bands(r.out, r.cracked),
      settled: r.settled, iterations: r.iterations, residual: r.residual, before, after, ratio: { crownDrop: rt(before.crownDrop, after.crownDrop), sway: rt(before.sway, after.sway), baseMoment: rt(before.baseMoment, after.baseMoment) },
    };
  }
  out.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  return out;
}

/** Everything of this file for design(): { creep, cracking }. */
export function longterm(d, m) { return { creep: creepEffect(d, m), cracking: cracking(d, m) }; }
