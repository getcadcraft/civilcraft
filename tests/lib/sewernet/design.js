/* SPDX-License-Identifier: Apache-2.0 */
/**
 * design.js — gravity sewer design (WaterWorks sewer, WN.18). DOM-free; CivilCraft's sewer.js is called (through configure) for the peak sanitary flow.
 *
 *   sanitaryFlow({ pop | dwellings, perDwelling, area }, sewer, units) → { pop, pf, qAvg, qPeak, qInfil, Q }   peaking by CivilCraft sewer.js (Harmon or Babbitt)
 *   minSlope(D, n, vMin, units)         the slope at which the pipe running full has the velocity vMin: S = (vMin n / (k R^(2/3)))²
 *   slopeForVelocity(sec, Q, n, v, units, range) → slope at which the part-full velocity at Q equals v (null if none in range)
 *   checkPipe({ D, S, n, Q, shape }, rules, units) → { Qfull, Vfull, ratio, yD, V, ok, flags[] }   Manning part-full: depth ratio, velocity, capacity
 *   designPipe(Q, S0, rules, units, { minDia, sizes }) → { dia, S, yD, V, ratio, flags[] }  smallest standard size (not below minDia) that carries Q within the fill and velocity rules at slope S0 held between the
 *       self-cleansing minimum and the maximum-velocity slope
 *   designRun(net, loads, rules, units, { rimOf }) → { pipes: [{ id, dia, invUp, invDn, slope, len, Q, yD, V, coverUp, coverDn, drop }], problems[] }
 *       net: CivilCraft's network { structures[{id,x,y,rim}], pipes[{id,from,to,mat}] }; loads: Map(pipe id → design Q); runs from the top down: the run's first invert at the minimum cover, each
 *       pipe follows the ground when it can (slope held in the allowed band), a structure with a larger pipe leaving matches crowns (or 80 % depth) and drops at least minDrop; a pipe never gets
 *       smaller going down. Problems: cover, fill, velocity, no-fall, loop.
 * rules = { n, vMin, vMax, maxFill (depth ratio y/D), minCover, minDrop, minDia, match: 'crown' | 'eighty' | 'invert', maxSlope }
 */
import { section, manningQ, fullFlow, normalDepth, K_MANNING } from './geom.js';
import { hostOf } from './util.js';

export const SIZES = { ft: [8, 10, 12, 15, 18, 21, 24, 27, 30, 36, 42, 48, 54, 60, 66, 72], m: [200, 250, 300, 375, 450, 525, 600, 675, 750, 900, 1050, 1200, 1350, 1500, 1650, 1800] };
export const RULES = (units) => (units === 'm'
  ? { n: 0.013, vMin: 0.6, vMax: 3.5, maxFill: 0.75, minCover: 0.9, minDrop: 0.03, minDia: 200, match: 'crown', maxSlope: 0.15 }
  : { n: 0.013, vMin: 2, vMax: 10, maxFill: 0.75, minCover: 3, minDrop: 0.1, minDia: 8, match: 'crown', maxSlope: 0.15 });
const per = (units) => (units === 'm' ? 1000 : 12);

export function sanitaryFlow(o, sewer, units = 'ft') {
  const { sewer: sw, pipes } = hostOf();
  const cfg = sw.cleanSewer(sewer, units);
  const pop = o.pop != null ? o.pop : (o.dwellings || 0) * (o.perDwelling ?? 3);
  const pf = sw.peakingFactor(pop, cfg);
  // average flow in project flow units: feet projects use US gallons a day, metre projects litres a day (sewer.js)
  const qAvg = units === 'm' ? (pop * cfg.perCap) / 1000 / 86400 : (pop * cfg.perCap * sw.GAL_FT3) / 86400;
  const qInfil = units === 'm' ? ((o.area || 0) * cfg.infil) / 1000 : ((o.area || 0) * cfg.infil * sw.GAL_FT3) / 86400;
  return { pop, pf, qAvg, qPeak: qAvg * pf, qInfil, Q: qAvg * pf + qInfil, sewer: cfg };
}

export function minSlope(D, n, vMin, units = 'ft') {
  const R = D / 4, k = K_MANNING[units];
  return Math.pow((vMin * n) / (k * Math.pow(R, 2 / 3)), 2);
}
export function slopeForVelocity(sec, Q, n, v, units = 'ft', [lo0, hi0] = [1e-6, 0.5]) {
  const vel = (S) => { const y = normalDepth(sec, Q, S, n, units); if (y == null) return null; const A = sec.area(y); return A > 0 ? Q / A : null; };
  // velocity grows with slope: bisect on log slope
  let lo = Math.log(lo0), hi = Math.log(hi0);
  const vh = vel(Math.exp(hi)); if (vh == null || vh < v) return null;
  const vl = vel(Math.exp(lo)); if (vl != null && vl >= v) return Math.exp(lo);
  for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2, vm = vel(Math.exp(m)); if (vm == null || vm < v) lo = m; else hi = m; }
  return Math.exp(hi);
}

export function checkPipe({ D, S, n, Q, shape = 'CIRCULAR' }, rules, units = 'ft') {
  const sec = section(shape, D), ff = fullFlow(sec, S, n, units), flags = [];
  const out = { Qfull: ff.Q, Vfull: ff.V, ratio: ff.Q > 0 ? Q / ff.Q : null, yD: null, V: null, ok: true, flags };
  if (!(S > 0)) { flags.push('flat'); out.ok = false; return out; }
  const y = Q > 0 ? normalDepth(sec, Q, S, n, units) : 0;
  if (y == null) { flags.push('over'); out.ok = false; out.yD = 1; return out; }
  out.yD = y / D; out.V = Q > 0 ? Q / sec.area(y) : 0;
  if (out.yD > rules.maxFill + 1e-9) { flags.push('fill'); out.ok = false; }
  if (Q > 0 && out.V < rules.vMin - 1e-9) { flags.push('slow'); out.ok = false; }
  if (Q > 0 && out.V > rules.vMax + 1e-9) { flags.push('fast'); out.ok = false; }
  return out;
}

export function designPipe(Q, S0, rules, units = 'ft', { minDia = rules.minDia, sizes = SIZES[units === 'm' ? 'm' : 'ft'] } = {}) {
  let last = null;
  for (const d of sizes) {
    if (d < minDia) continue;
    const D = d / per(units), sec = section('CIRCULAR', D), sMin = minSlope(D, rules.n, rules.vMin, units);
    // the slope band for this size: at least self-cleansing at the design flow, at most the maximum velocity
    let sLo = sMin;
    const sv = Q > 0 ? slopeForVelocity(sec, Q, rules.n, rules.vMin, units) : null;
    if (sv != null) sLo = sv;   // the part-full velocity at the peak governs when the pipe runs part full
    sLo = Math.max(sLo, 1e-6);
    let sHi = Q > 0 ? slopeForVelocity(sec, Q, rules.n, rules.vMax, units, [sLo, 0.5]) : null;
    sHi = Math.min(sHi == null ? rules.maxSlope : sHi, rules.maxSlope);
    let S = Math.min(Math.max(S0 ?? sLo, sLo), Math.max(sHi, sLo));
    const c = checkPipe({ D, S, n: rules.n, Q }, rules, units);
    last = { dia: d, S, yD: c.yD, V: c.V, ratio: c.ratio, flags: c.flags, sLo, sHi };
    if (c.ok) return last;
    // too fast at a steeper ground slope: use the flatter band slope and drop at the next manhole
    if (c.flags.includes('fast') && sHi >= sLo) { const c2 = checkPipe({ D, S: sHi, n: rules.n, Q }, rules, units); if (c2.ok) return { ...last, S: sHi, yD: c2.yD, V: c2.V, ratio: c2.ratio, flags: [] }; }
  }
  return { ...last, flags: [...(last?.flags || []), 'nosize'] };
}

export function designRun(net, loads, rules, units = 'ft', { rimOf = (s) => s.rim } = {}) {
  const { pipes: P } = hostOf();
  const R = { ...RULES(units), ...rules }, problems = [], out = new Map();
  const order = P.flowOrder(net);
  if (!order) return { pipes: [], problems: [{ id: null, kind: 'loop' }] };
  const sById = new Map(net.structures.map((s) => [s.id, s]));
  const into = new Map(); for (const p of net.pipes) { if (!into.has(p.to)) into.set(p.to, []); into.get(p.to).push(p); }
  const pp = per(units);
  for (const p of order) {
    const a = sById.get(p.from), b = sById.get(p.to); if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y), Q = loads.get(p.id) ?? 0;
    const ra = rimOf(a), rb = rimOf(b);
    const sGround = Number.isFinite(ra) && Number.isFinite(rb) && len > 0 ? (ra - rb) / len : null;
    const ins = (into.get(p.from) || []).map((q) => out.get(q.id)).filter(Boolean);
    const minD = Math.max(R.minDia, ...ins.map((q) => q.dia));
    const d = designPipe(Q, sGround != null && sGround > 0 ? sGround : null, R, units, { minDia: minD });
    const D = d.dia / pp;
    // upstream invert
    let invUp;
    if (ins.length) {
      const dn = Math.min(...ins.map((q) => q.invDn));
      if (R.match === 'crown') invUp = Math.min(dn - R.minDrop, Math.min(...ins.map((q) => q.invDn + q.dia / pp)) - D);
      else if (R.match === 'eighty') invUp = Math.min(dn - R.minDrop, Math.min(...ins.map((q) => q.invDn + 0.8 * q.dia / pp)) - 0.8 * D);
      else invUp = dn - R.minDrop;
    } else invUp = Number.isFinite(ra) ? ra - R.minCover - D : 0;
    const invDn = invUp - d.S * len;
    const coverUp = Number.isFinite(ra) ? ra - (invUp + D) : null, coverDn = Number.isFinite(rb) ? rb - (invDn + D) : null;
    const rec = { id: p.id, name: p.name, dia: d.dia, invUp, invDn, slope: d.S, len, Q, yD: d.yD, V: d.V, ratio: d.ratio, coverUp, coverDn, drop: ins.length ? Math.min(...ins.map((q) => q.invDn)) - invUp : null, flags: d.flags.slice() };
    if (!(len > 0)) { rec.flags.push('nolength'); }
    if (coverUp != null && coverUp < R.minCover - 1e-9) rec.flags.push('cover');
    if (coverDn != null && coverDn < R.minCover - 1e-9) rec.flags.push('cover');
    for (const f of rec.flags) problems.push({ id: p.id, kind: f });
    out.set(p.id, rec);
  }
  return { pipes: order.map((p) => out.get(p.id)).filter(Boolean), problems, rules: R };
}

/** Write a design back as a new pipe list (diameters in inches | millimetres, inverts in project units). */
export function applyDesign(net, design) {
  const m = new Map(design.pipes.map((d) => [d.id, d]));
  return net.pipes.map((p) => { const d = m.get(p.id); return d ? { ...p, dia: d.dia, invUp: +d.invUp.toFixed(3), invDn: +d.invDn.toFixed(3) } : p; });
}
