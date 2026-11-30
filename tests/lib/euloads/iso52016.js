/* SPDX-License-Identifier: Apache-2.0 */
/**
 * iso52016.js — an hourly thermal zone after the EN ISO 52016-1 hourly method (0.12 SU.1979). Host-free, 64-bit (Float64Array, direct LU solve).
 * The method's heat balance in our own code: every construction is a chain of nodes (five for an opaque element, two for glazing), the room's air is
 * one node, the surfaces exchange long-wave radiation with each other and convection with the air, and the heating or cooling need of an hour is the
 * power that holds the set-point. What this file does NOT take from the standard is listed in `ASSUMED` and repeated in the report.
 *
 *   buildZone({ area, volume, elements, hTb = 0, cInt? }) → model
 *     elements: [{ name, kind: 'opaque' | 'window' | 'internal' | 'ground', area m², u W/m²K (surface to surface resistances included, as U-values are
 *       quoted), tilt ° (0 = a roof facing up, 90 = upright, 180 = a floor facing down), kappa J/m²K (areal heat capacity; glazing 0), mass: 'I' | 'E' |
 *       'IE' | 'D' | 'M' (where the capacity sits: inside, outside, both, spread, middle), kappaNodes? [5] (overrides kappa + mass), aSol (solar
 *       absorptance of the outside face, opaque only), hGround W/m²K (ground only: from the element's outer node to the virtual ground temperature) }]
 *     Resistance of a construction itself R_c = 1/U − 1/(h_ci + h_ri) − 1/(h_ce + h_re), cut as R_c/6, R_c/3, R_c/3, R_c/6 between its five nodes
 *     (glazing: one resistance R_c between two nodes). R_c is what is left of 1/U after the conventional surface resistances. The room's air meets a
 *     surface by convection only and the surfaces meet each other by radiation, so a room heated through its air alone loses a little LESS than
 *     U · A · Δθ (its surfaces are cooler than its air): that is the method's own behaviour, and bin/test-eu-loads.mjs works one case by hand.
 *   simulate(model, drivers, { warm, repeat, control, fIntC, fSolC, fHcC, init }) → { phi, heat, cool, tAir, tOp, vent, cond, sol, int: Float64Array(n) }
 *     drivers: { n, te[] °C, hve[] W/K (outside air: infiltration + ventilation after heat recovery), tSup[]? (default te), phiInt[] W (sensible gains
 *       from people, lights and equipment), setH[], setC[] °C (NaN = that hour has none), maxH, maxC W (Infinity = unlimited),
 *       el: [{ irr?: W/m² on the outside face (opaque: absorbed × aSol), trans?: W let through (window, after its glass, frame and blind),
 *              tVirt?: °C (ground) }] in the order of the model's elements, dSky K (sky is colder than the air by this much, default 11) }
 *     phi[t] > 0 = heating power, < 0 = cooling power (W, sensible, mean of the hour). cond = heat entering through outside elements at their inside
 *     surface, vent = heat brought by outside air; sol and int are the gains as given. What is left of the balance went into or out of the fabric.
 *   latent({ n, tAir[], p[], xOut[] kg/kg, mVe[] kg/s of outside air, gInt[] kg/s of moisture from people, volume, rhMin, rhMax }) →
 *     { hum, dehum: Float64Array(n) W, x[] }   the room air's own moisture balance, no storage in the fabric: latent heat 2 501 000 J/kg
 *   Heat-transfer coefficients (W/m²K): inside convection 5.0 upward, 2.5 sideways, 0.7 downward; inside radiation 5.13; outside convection 20;
 *   outside radiation 4.14. Air and furniture 10 000 J/K per m² of floor. Convective share of internal gains 0.40, of solar gains 0.10, of the
 *   heating and cooling 0.40. These are the method's conventional figures as widely published; each is an option of simulate() / buildZone().
 */
import { msg } from './msg.js';

export const HC = Object.freeze({ ciUp: 5.0, ciSide: 2.5, ciDown: 0.7, ri: 5.13, ce: 20, re: 4.14 });
export const C_INT = 10000;       // J/(K·m² of floor)
export const DT = 3600;           // s
export const H_FG = 2501000;      // J/kg
export const RHO_C = 1.2 * 1005;  // J/(m³K) of air in the hourly model
export const ASSUMED = Object.freeze(['zone-per-room', 'adjacent-same-temperature', 'ground-slab-only', 'no-moisture-storage', 'shading-own-reveal-none']);

const ciOf = (tilt) => (tilt < 60 ? HC.ciUp : tilt > 120 ? HC.ciDown : HC.ciSide);
function nodeKappa(e) {
  if (e.kind === 'window') return [0, 0];
  if (Array.isArray(e.kappaNodes) && e.kappaNodes.length === 5) return e.kappaNodes.map(Number);
  const k = Math.max(0, Number(e.kappa) || 0);
  switch (e.mass) {
    case 'E': return [k, 0, 0, 0, 0];
    case 'I': return [0, 0, 0, 0, k];
    case 'IE': return [k / 2, 0, 0, 0, k / 2];
    case 'M': return [0, 0, k, 0, 0];
    default: return [k / 8, k / 4, k / 4, k / 4, k / 8];
  }
}

function luFactor(M, n) {
  const a = Float64Array.from(M), piv = new Int32Array(n);
  for (let k = 0; k < n; k++) {
    let p = k, best = Math.abs(a[k * n + k]);
    for (let i = k + 1; i < n; i++) { const v = Math.abs(a[i * n + k]); if (v > best) { best = v; p = i; } }
    if (!(best > 0)) throw new Error(msg('eul.err.singular'));
    piv[k] = p;
    if (p !== k) for (let j = 0; j < n; j++) { const t = a[k * n + j]; a[k * n + j] = a[p * n + j]; a[p * n + j] = t; }
    const d = a[k * n + k];
    for (let i = k + 1; i < n; i++) {
      const f = a[i * n + k] / d;
      if (f === 0) continue;
      a[i * n + k] = f;
      for (let j = k + 1; j < n; j++) a[i * n + j] -= f * a[k * n + j];
    }
  }
  return { a, piv };
}
function luSolve(lu, n, b, x) {
  const { a, piv } = lu;
  for (let i = 0; i < n; i++) x[i] = b[i];
  for (let k = 0; k < n; k++) { const p = piv[k]; if (p !== k) { const t = x[k]; x[k] = x[p]; x[p] = t; } const xk = x[k]; if (xk !== 0) for (let i = k + 1; i < n; i++) x[i] -= a[i * n + k] * xk; }
  for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let j = i + 1; j < n; j++) s -= a[i * n + j] * x[j]; x[i] = s / a[i * n + i]; }
  return x;
}

export function buildZone({ area, volume, elements, hTb = 0, cInt = null }) {
  const els = elements.filter((e) => e.area > 0).map((e) => {
    const ci = ciOf(e.kind === 'ground' ? 180 : Number.isFinite(e.tilt) ? e.tilt : 90);
    const rsi = 1 / (ci + HC.ri), rse = e.kind === 'ground' ? 0 : 1 / (HC.ce + HC.re);
    const rc = Math.max(1e-4, 1 / e.u - rsi - rse);
    const kap = nodeKappa(e), nn = kap.length;
    const h = nn === 2 ? [1 / rc] : [6 / rc, 3 / rc, 3 / rc, 6 / rc];
    return { ...e, ci, rc, kap, nn, h, first: 0 };
  });
  let n = 1;
  for (const e of els) { e.first = n; n += e.nn; }
  const aTot = els.reduce((s, e) => s + e.area, 0);
  const C = (cInt ?? C_INT * area);
  const M = new Float64Array(n * n);
  const add = (i, j, v) => { M[i * n + j] += v; };
  add(0, 0, C / DT + hTb);
  for (const e of els) {
    const s = e.first + e.nn - 1;   // the inside surface node
    add(0, 0, e.area * e.ci); add(0, s, -e.area * e.ci);
    // the inside surface (per m²)
    add(s, s, e.kap[e.nn - 1] / DT + e.ci + HC.ri + e.h[e.nn - 2]); add(s, s - 1, -e.h[e.nn - 2]); add(s, 0, -e.ci);
    for (const j of els) add(s, j.first + j.nn - 1, -(j.area / aTot) * HC.ri);
    // inner nodes
    for (let k = 1; k < e.nn - 1; k++) { const i = e.first + k; add(i, i, e.kap[k] / DT + e.h[k - 1] + e.h[k]); add(i, i - 1, -e.h[k - 1]); add(i, i + 1, -e.h[k]); }
    // the outside node
    const o = e.first;
    const hOut = e.kind === 'internal' ? 0 : e.kind === 'ground' ? Math.max(0, Number(e.hGround) || 0) : HC.ce + HC.re;
    add(o, o, e.kap[0] / DT + hOut + e.h[0]); add(o, o + 1, -e.h[0]);
    e.hOut = hOut;
  }
  return { n, M, els, aTot, C, hTb, area, volume, cache: new Map() };
}

function factorFor(model, hve, fHcC) {
  const key = hve + '|' + fHcC;
  let f = model.cache.get(key);
  if (f) return f;
  const { n } = model, M = Float64Array.from(model.M);
  M[0] += hve;
  const lu = luFactor(M, n), b = new Float64Array(n), r = new Float64Array(n);
  b[0] = fHcC;
  for (const e of model.els) b[e.first + e.nn - 1] = (1 - fHcC) / model.aTot;
  luSolve(lu, n, b, r);
  f = { lu, r };
  if (model.cache.size > 256) model.cache.clear();
  model.cache.set(key, f);
  return f;
}

export function simulate(model, d, { warm = 0, repeat = false, control = 'operative', fIntC = 0.4, fSolC = 0.1, fHcC = 0.4, init = null, maxPasses = 400 } = {}) {
  const { n, els, aTot, C } = model, N = d.n, w = control === 'air' ? 1 : 0.5;
  const out = { phi: new Float64Array(N), heat: new Float64Array(N), cool: new Float64Array(N), tAir: new Float64Array(N), tOp: new Float64Array(N), vent: new Float64Array(N), cond: new Float64Array(N), sol: new Float64Array(N), int: new Float64Array(N) };
  let x = new Float64Array(n), x0 = new Float64Array(n);
  const b = new Float64Array(n);
  x.fill(Number.isFinite(init) ? init : (Number.isFinite(d.setH?.[0]) ? d.setH[0] : 20));
  const dSky = Number.isFinite(d.dSky) ? d.dSky : 11, maxH = d.maxH ?? Infinity, maxC = d.maxC ?? Infinity;
  const ctrl = (v) => { let m = 0; for (const e of els) m += e.area * v[e.first + e.nn - 1]; return w * v[0] + (1 - w) * (m / aTot); };
  const step = (t, rec) => {
    const te = d.te[t], hve = d.hve[t], tSup = d.tSup ? d.tSup[t] : te, pInt = d.phiInt ? d.phiInt[t] : 0;
    let pSol = 0;
    for (let k = 0; k < els.length; k++) if (els[k].kind === 'window' && d.el[k]?.trans) pSol += d.el[k].trans[t];
    const rad = ((1 - fIntC) * pInt + (1 - fSolC) * pSol) / aTot;
    b[0] = (C / DT) * x[0] + hve * tSup + model.hTb * te + fIntC * pInt + fSolC * pSol;
    for (let k = 0; k < els.length; k++) {
      const e = els[k], dk = d.el[k] || {};
      for (let q = 0; q < e.nn; q++) b[e.first + q] = (e.kap[q] / DT) * x[e.first + q];
      b[e.first + e.nn - 1] += rad;
      if (e.kind === 'ground') b[e.first] += e.hOut * (dk.tVirt ? dk.tVirt[t] : te);
      else if (e.kind !== 'internal') {
        const tilt = Number.isFinite(e.tilt) ? e.tilt : 90, fSky = (1 + Math.cos((tilt * Math.PI) / 180)) / 2;
        b[e.first] += e.hOut * te - fSky * HC.re * dSky + (e.kind === 'opaque' && dk.irr ? (e.aSol ?? 0.6) * dk.irr[t] : 0);
      }
    }
    const f = factorFor(model, hve, fHcC);
    luSolve(f.lu, n, b, x0);
    const c0 = ctrl(x0), cr = ctrl(f.r), sH = d.setH ? d.setH[t] : NaN, sC = d.setC ? d.setC[t] : NaN;
    let phi = 0;
    if (Number.isFinite(sH) && c0 < sH) phi = Math.min((sH - c0) / cr, maxH);
    else if (Number.isFinite(sC) && c0 > sC) phi = Math.max((sC - c0) / cr, -maxC);
    for (let i = 0; i < n; i++) x[i] = x0[i] + phi * f.r[i];
    if (!rec) return;
    let m = 0, cond = 0;
    for (const e of els) { const s = e.first + e.nn - 1; m += e.area * x[s]; if (e.kind !== 'internal') cond += e.area * e.h[e.nn - 2] * (x[s - 1] - x[s]); }
    out.phi[t] = phi; out.heat[t] = phi > 0 ? phi : 0; out.cool[t] = phi < 0 ? -phi : 0;
    out.tAir[t] = x[0]; out.tOp[t] = 0.5 * (x[0] + m / aTot);
    out.vent[t] = hve * (tSup - x[0]) + model.hTb * (te - x[0]); out.cond[t] = cond; out.sol[t] = pSol; out.int[t] = pInt;
  };
  if (repeat) {
    const prev = new Float64Array(n);
    let passes = 0;
    for (; passes < maxPasses; passes++) {
      prev.set(x);
      for (let t = 0; t < N; t++) step(t, false);
      let diff = 0;
      for (let i = 0; i < n; i++) diff = Math.max(diff, Math.abs(x[i] - prev[i]));
      if (diff < 1e-5) break;
    }
    out.passes = passes + 1;
  } else for (let i = Math.min(warm, N); i > 0; i--) step(N - i, false);
  for (let t = 0; t < N; t++) step(t, true);
  return out;
}

const satP = (t) => 610.94 * Math.exp((17.625 * t) / (t + 243.04));
export function latent({ n, tAir, p, xOut, mVe, gInt, volume, rhMin = null, rhMax = null }) {
  const hum = new Float64Array(n), dehum = new Float64Array(n), x = new Float64Array(n), mAir = 1.2 * volume;
  const lim = (rh, t, pr) => { const pw = (rh / 100) * satP(t); return (0.621945 * pw) / (pr - pw); };
  let prev = Number.isFinite(xOut[0]) ? xOut[0] : 0.006;
  // one settling pass over the first day, then the series
  for (let pass = 0; pass < 2; pass++) {
    const stop = pass === 0 ? Math.min(24, n) : n;
    for (let t = 0; t < stop; t++) {
      const m = mVe[t], den = mAir / DT + m;
      let xx = (mAir / DT * prev + m * xOut[t] + (gInt ? gInt[t] : 0)) / den, h = 0, dh = 0;
      if (rhMax !== null) { const hi = lim(rhMax, tAir[t], p[t]); if (xx > hi) { dh = den * (xx - hi) * H_FG; xx = hi; } }
      if (rhMin !== null) { const lo = lim(rhMin, tAir[t], p[t]); if (xx < lo) { h = den * (lo - xx) * H_FG; xx = lo; } }
      prev = xx;
      if (pass === 1) { x[t] = xx; hum[t] = h; dehum[t] = dh; }
    }
  }
  return { hum, dehum, x };
}
