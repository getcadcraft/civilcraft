/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stackup.js — the layer stackup of a board and the impedance of a trace on it (0.12 EC.1). DOM-free.
 *
 * A stackup is a list of layers from the top of the board to the bottom: { type: 'mask' | 'copper' | 'dielectric', name, thickness (mm), er, tand }.
 * Material numbers are the PERSON'S (from the laminate's data sheet at the frequency that matters); the examples below are round numbers for a generic
 * glass-epoxy board, not any maker's product and not from a standard.
 *
 * Closed forms (used as a check on the field solver and as a quick answer). Sources are named per function; the formulas were written from memory of the
 * cited papers as they are reproduced in standard texts and were NOT re-read in the papers in this session. They are trusted here because two unrelated
 * methods agree: the tests compare each one with the field solver (fieldsolve.js), which shares no formula with them.
 */
import { traceSection, traceSectionRefined } from './fieldsolve.js';
const ETA0 = 376.730313668;   // ohm, impedance of free space (CODATA 2018)

/** Complete elliptic integral of the first kind K(k), k the modulus, by the arithmetic-geometric mean (Abramowitz & Stegun 17.6): K = pi / (2 agm(1, sqrt(1 - k^2))). */
export function ellipK(k) { if (!(k >= 0 && k < 1)) return k === 1 ? Infinity : NaN; let a = 1, b = Math.sqrt(1 - k * k); for (let i = 0; i < 40 && Math.abs(a - b) > 1e-16 * a; i++) { const t = (a + b) / 2; b = Math.sqrt(a * b); a = t; } return Math.PI / (2 * a); }
/** K(k) / K(k') computed so that neither modulus loses its digits near 0 or 1: kc = sqrt(1 - k^2) is passed in by the caller when it is known exactly. */
const kRatio = (k, kc) => { const K = (m, mc) => { let a = 1, b = mc; for (let i = 0; i < 60 && Math.abs(a - b) > 1e-16 * a; i++) { const t = (a + b) / 2; b = Math.sqrt(a * b); a = t; } return Math.PI / (2 * a); }; return K(k, kc) / K(kc, k); };

/**
 * Microstrip, single trace. Hammerstad & Jensen, "Accurate models for microstrip computer-aided design", IEEE MTT-S Digest 1980, pp. 407-409:
 * Z01(u) of the strip in air, eps_eff(u, er), and their strip-thickness correction. u = w / h. Stated accuracy in the paper: 0.01 % (u <= 1) to 0.03 %
 * (u <= 1000) for Z01 and 0.2 % for eps_eff, zero thickness. → { z0, eeff }
 */
export function microstrip(w, h, er, t = 0) {
  const z01 = (u) => ETA0 / (2 * Math.PI) * Math.log((6 + (2 * Math.PI - 6) * Math.exp(-Math.pow(30.666 / u, 0.7528))) / u + Math.sqrt(1 + 4 / (u * u)));
  const ee = (u, e) => { const a = 1 + Math.log((u ** 4 + (u / 52) ** 2) / (u ** 4 + 0.432)) / 49 + Math.log(1 + (u / 18.1) ** 3) / 18.7, b = 0.564 * Math.pow((e - 0.9) / (e + 3), 0.053); return (e + 1) / 2 + (e - 1) / 2 * Math.pow(1 + 10 / u, -a * b); };
  const u = w / h; if (!(u > 0) || !(er >= 1)) return { z0: NaN, eeff: NaN };
  if (!(t > 0)) { const e = ee(u, er); return { z0: z01(u) / Math.sqrt(e), eeff: e }; }
  const tn = t / h, coth = 1 / Math.tanh(Math.sqrt(6.517 * u)), du1 = tn / Math.PI * Math.log(1 + 4 * Math.E / (tn * coth * coth)), dur = 0.5 * (1 + 1 / Math.cosh(Math.sqrt(er - 1))) * du1;
  const u1 = u + du1, ur = u + dur, e = ee(ur, er);
  return { z0: z01(ur) / Math.sqrt(e), eeff: e * (z01(u1) / z01(ur)) ** 2 };
}
/**
 * Stripline, single zero-thickness trace centred between two planes b apart: the exact conformal-mapping result (Cohn, "Characteristic impedance of the
 * shielded-strip transmission line", IRE Trans. MTT-2, 1954): Z0 sqrt(er) = (eta0 / 4) K(k) / K(k'), k = sech(pi w / 2b), k' = tanh(pi w / 2b). → { z0, eeff }
 */
export function stripline(w, b, er) { const x = Math.PI * w / (2 * b); return { z0: ETA0 / (4 * Math.sqrt(er)) * kRatio(1 / Math.cosh(x), Math.tanh(x)), eeff: er }; }
/**
 * Edge-coupled stripline pair, zero thickness, centred between planes b apart, gap s: exact (Cohn, "Shielded coupled-strip transmission line", IRE Trans.
 * MTT-3, 1955): Z0e,o sqrt(er) = (eta0 / 4) K(k') / K(k) with ke = tanh(pi w / 2b) tanh(pi (w + s) / 2b), ko = tanh(pi w / 2b) coth(pi (w + s) / 2b).
 */
export function coupledStripline(w, s, b, er) {
  const a = Math.tanh(Math.PI * w / (2 * b)), c = Math.tanh(Math.PI * (w + s) / (2 * b)), z = (k) => ETA0 / (4 * Math.sqrt(er)) * kRatio(Math.sqrt(1 - k * k), k);
  const zeven = z(a * c), zodd = z(a / c); return { zodd, zeven, zdiff: 2 * zodd, zcommon: zeven / 2, eeff: er };
}

/**
 * Stripline with a trace of thickness t centred between planes b apart (b measured plane to plane): Wheeler, "Transmission-line properties of a strip
 * line between parallel planes", IEEE Trans. MTT-26, 1978, pp. 866-876, as reproduced in the design handbooks. Stated accuracy about 0.5 % for
 * w' / (b - t) < 10. → { z0, eeff }
 */
export function striplineThick(w, b, t, er) {
  if (!(t > 0)) return stripline(w, b, er);
  const x = t / b, m = 2 / (1 + (2 / 3) * x / (1 - x)), dw = x / (Math.PI * (1 - x)) * (1 - 0.5 * Math.log((x / (2 - x)) ** 2 + Math.pow(0.0796 * x / (w / b + 1.1 * x), m))) * (b - t);
  const a = 8 / Math.PI * (b - t) / (w + dw);
  return { z0: 30 / Math.sqrt(er) * Math.log(1 + a / 2 * (a + Math.sqrt(a * a + 6.27))), eeff: er };
}

// ---- the stackup ------------------------------------------------------------------------------------------------------------------------
export const LAYER_TYPES = ['mask', 'copper', 'dielectric'];
/** EXAMPLES only (round numbers for generic glass-epoxy; not a maker's laminate, not from a standard): replace with your board house's stackup. */
export function exampleStackup(copper = 2, thickness = 1.6) {
  // i18n-ignore: layer names of an example stackup, stored in the saved board (shown as stored)
  const cu = 0.035, mask = { type: 'mask', name: 'Mask', thickness: 0.02, er: 3.5, tand: 0.02 }, L = [{ ...mask, name: 'Top mask' }];
  const names = copper <= 1 ? ['F.Cu'] : ['F.Cu', ...Array.from({ length: copper - 2 }, (_, i) => 'In' + (i + 1) + '.Cu'), 'B.Cu'];
  const gaps = Math.max(1, copper - 1), core = Math.max(0.05, (thickness - copper * cu) / gaps);
  names.forEach((n, i) => { L.push({ type: 'copper', name: n, thickness: cu, er: 1, tand: 0 }); if (i < names.length - 1 || copper === 1) L.push({ type: 'dielectric', name: copper === 1 ? 'Core' : 'Dielectric ' + (i + 1), thickness: +core.toFixed(4), er: 4.4, tand: 0.02 }); });
  // i18n-ignore: layer name of an example stackup, stored in the saved board
  if (copper > 1) L.push({ ...mask, name: 'Bottom mask' });
  return { name: 'Example ' + copper + '-layer', layers: L, example: true };
}
/** Untrusted stackup → { stackup, problems[] }. Bad rows are dropped and named. */
export function cleanStackup(raw) {
  const problems = [], layers = [], num = (v) => typeof v === 'number' && Number.isFinite(v);
  for (const [i, l] of (Array.isArray(raw?.layers) ? raw.layers : []).entries()) {
    if (!l || !LAYER_TYPES.includes(l.type) || !num(l.thickness) || !(l.thickness > 0) || l.thickness > 20) { problems.push({ code: 'stackup.row', row: i + 1 }); continue; }
    const er = l.type === 'copper' ? 1 : num(l.er) && l.er >= 1 && l.er <= 100 ? l.er : NaN; if (Number.isNaN(er)) { problems.push({ code: 'stackup.er', row: i + 1 }); continue; }
    layers.push({ type: l.type, name: String(l.name || l.type + ' ' + (i + 1)).slice(0, 40), thickness: l.thickness, er, tand: num(l.tand) && l.tand >= 0 && l.tand < 1 ? l.tand : 0 });
  }
  if (!layers.some((l) => l.type === 'copper')) problems.push({ code: 'stackup.nocopper' });
  return { stackup: { name: String(raw?.name || 'Stackup').slice(0, 60), layers, example: !!raw?.example }, problems };
}
export const stackupThickness = (s) => s.layers.reduce((t, l) => t + l.thickness, 0);
export const copperLayers = (s) => s.layers.filter((l) => l.type === 'copper').map((l) => l.name);

/**
 * The cross-section a trace on copper layer `name` sees. The nearest copper layer on each side is taken as a solid reference plane (the person's
 * responsibility: a trace over a split or a signal layer is not what is solved). An outer layer is a microstrip (with the mask over it when the stackup
 * has one); an inner layer is a stripline between its two neighbours. → { kind, t, below[], above[], topPlane, hBelow, hAbove, homogeneous, erBelow } | null
 */
export function sectionFor(stackup, name) {
  const L = stackup.layers, i = L.findIndex((l) => l.type === 'copper' && l.name === name); if (i < 0) return null;
  const collect = (dir) => { const out = []; let k = i + dir; for (; k >= 0 && k < L.length && L[k].type !== 'copper'; k += dir) out.push({ h: L[k].thickness, er: L[k].er, type: L[k].type, name: L[k].name }); return { out, plane: k >= 0 && k < L.length }; };
  const up = collect(-1), down = collect(1), t = L[i].thickness;
  if (!up.plane && !down.plane) return null;   // a single copper layer has no reference plane
  // "below" is towards the reference plane; for an outer layer that is the side that has one
  const ref = down.plane ? down : up, other = down.plane ? up : down, inner = up.plane && down.plane;
  const below = ref.out.slice().reverse().map(({ h, er }) => ({ h, er })), above = other.out.map(({ h, er }) => ({ h, er }));   // bottom to top as the solver wants them
  const hBelow = below.reduce((s, l) => s + l.h, 0), hAbove = above.reduce((s, l) => s + l.h, 0), ers = [...below, ...above].map((l) => l.er);
  return { kind: inner ? 'stripline' : 'microstrip', layer: name, t, below, above, topPlane: inner, hBelow, hAbove, coated: !inner && above.length > 0, homogeneous: ers.every((e) => Math.abs(e - ers[0]) < 1e-9), erBelow: below.length === 1 ? below[0].er : null };
}

/**
 * Impedance of a trace (or a pair when s > 0) on a layer of the stackup.
 * → { ok, kind, w, s, layer, solver: { z0 | zdiff, zodd, zeven, zcommon, eeff, delayPsPerMm, grid, iterations }, closed: { z0 | zdiff…, name, why } | null, diffPct, notes[] }
 * `closed` is filled only where a closed form applies to this exact geometry (see `why` otherwise); diffPct = 100 (solver - closed) / closed.
 */
export function impedance(stackup, layer, { w, s = 0, thickness = null, refine = true, n } = {}) {
  const sec = sectionFor(stackup, layer); if (!sec) return { ok: false, code: 'impedance.noplane', layer };
  if (!(w > 0)) return { ok: false, code: 'impedance.width', layer };
  const t = thickness === null ? sec.t : thickness, pair = s > 0;
  if (sec.topPlane && sec.hAbove <= 0) return { ok: false, code: 'impedance.noplane', layer };
  // an inner trace is embedded in the dielectric above it (the laminate flows round it); an outer trace sits in air under an even coat of mask
  const g = { w, t, s: pair ? s : 0, below: sec.below, above: sec.topPlane ? [{ h: t, er: sec.above[0].er }, ...sec.above].filter((l) => l.h > 0) : [], topPlane: sec.topPlane };
  if (!sec.topPlane && sec.above.length) g.coat = { h: sec.hAbove, er: sec.above[0].er };
  const r = (refine ? traceSectionRefined : traceSection)(g, n ? { n } : {}), notes = [];
  const solver = pair ? { zdiff: r.zdiff, zodd: r.odd.z0, zeven: r.even.z0, zcommon: r.zcommon, eeff: r.odd.eeff, eeffEven: r.even.eeff, delayPsPerMm: r.odd.delayPsPerMm } : { z0: r.single.z0, eeff: r.single.eeff, delayPsPerMm: r.single.delayPsPerMm, capPfPerM: r.single.capPfPerM, indNhPerMm: r.single.indNhPerMm };
  Object.assign(solver, { grid: r.grid, iterations: r.iterations, converged: r.converged });
  let closed = null, why = '';
  if (sec.kind === 'microstrip') {
    if (pair) why = 'pair-microstrip'; else if (sec.below.length !== 1) why = 'layered'; else if (sec.coated) why = 'coated';
    else closed = { name: 'hammerstad-jensen', ...microstrip(w, sec.hBelow, sec.below[0].er, t) };
    // with a mask the closed form is still shown, for the BARE trace: the difference is then the mask, not an error
    if (!closed && !pair && sec.below.length === 1) { closed = { name: 'hammerstad-jensen', bare: true, ...microstrip(w, sec.hBelow, sec.below[0].er, t) }; }
  } else {
    const b = sec.hBelow + sec.hAbove + t, sym = Math.abs(sec.hBelow - sec.hAbove) < 1e-9 * b;
    if (!sec.homogeneous) why = 'mixed'; else if (!sym) why = 'offset';
    else if (pair) { closed = { name: 'cohn-coupled', zeroThickness: true, ...coupledStripline(w, s, b, sec.below[0].er) }; }
    else closed = t > 0 ? { name: 'wheeler', ...striplineThick(w, b, t, sec.below[0].er) } : { name: 'cohn', zeroThickness: true, ...stripline(w, b, sec.below[0].er) };
  }
  const a = pair ? solver.zdiff : solver.z0, c = closed ? (pair ? closed.zdiff : closed.z0) : null;
  return { ok: true, kind: sec.kind, pair, w, s: pair ? s : 0, t, layer, hBelow: sec.hBelow, hAbove: sec.hAbove, solver, closed, why, diffPct: c ? 100 * (a - c) / c : null, notes };
}

/** The width that gives a target impedance on a layer, by root finding on the UNREFINED solver, then one refined solve at that width (the result carries the refined figure). target = Z0 (single) or Zdiff (pair with gap s). → { w, result } | { ok: false } */
export function widthFor(stackup, layer, target, { s = 0, lo = 0.05, hi = 5, n = 6 } = {}) {
  const f = (w) => { const r = impedance(stackup, layer, { w, s, refine: false, n }); return r.ok ? (s > 0 ? r.solver.zdiff : r.solver.z0) : NaN; };
  let a = lo, b = hi, fa = f(a), fb = f(b); if (!(fa >= target && fb <= target)) return { ok: false, code: 'impedance.range', lo, hi, zlo: fa, zhi: fb };
  // regula falsi with the Illinois rule on ln(w): the impedance is close to linear in ln(w), so a handful of solves is enough
  let la = Math.log(a), lb = Math.log(b), ga = fa - target, gb = fb - target, side = 0;
  for (let i = 0; i < 12 && Math.abs(lb - la) > 2e-3; i++) { const lm = (la * gb - lb * ga) / (gb - ga), gm = f(Math.exp(lm)) - target; if (Math.abs(gm) < 0.02) { la = lb = lm; break; } if (gm > 0) { la = lm; ga = gm; if (side === 1) gb /= 2; side = 1; } else { lb = lm; gb = gm; if (side === -1) ga /= 2; side = -1; } }
  a = Math.exp(la); b = Math.exp(lb);
  const w = +((a + b) / 2).toFixed(3); return { ok: true, w, result: impedance(stackup, layer, { w, s }) };
}
