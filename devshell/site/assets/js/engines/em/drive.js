/* SPDX-License-Identifier: Apache-2.0 */
/**
 * drive.js — ready converter models for electric vehicles (0.12 EC.7.2): a traction inverter feeding a permanent-magnet synchronous machine, and an
 * on-board charger (single-phase power-factor-correction stage + dual-active-bridge isolated stage). Steady-state operating-point models, not
 * waveform simulations: they answer "at this torque and speed, what current, voltage, loss and heating", and run over a grid for an efficiency map.
 *
 * Machine (dq frame, amplitude-invariant transform, generator-from-the-machine convention of the textbook): Vd = Rs id − ωe Lq iq, Vq = Rs iq + ωe (Ld id + ψm),
 *   T = (3/2) p [ψm iq + (Ld − Lq) id iq], ωe = p ωm, p = pole pairs = poles / 2. (Krause, Wasynczuk, Sudhoff, Analysis of Electric Machinery, 2nd ed.; Pillay and Krishnan, IEEE Trans. IA 25(2), 1989.)
 *   Operating point: for each current angle β (id = −I sin β, iq = I cos β) the current I that gives the torque is solved (Newton on a monotone function);
 *   the feasible β are those with |V| ≤ vmax = k · Vdc / √3 (k below 1 leaves a voltage margin); the answer is the feasible β of smallest I
 *   (maximum torque per ampere where the voltage allows it, field weakening beyond). Iron loss and friction are not in the model (said in the panel).
 *   Inverter loss comes from wbg.js (the person's own tables) at that current, modulation index and power factor.
 *   DC-link current by the vector-time method: for sine-triangle PWM the legs' duties sort to d1 ≥ d2 ≥ d3 and the eight switch states last d3, d2−d3, d1−d2, 1−d1
 *   of the period with a dc current equal to the sum of the currents of the legs that are up; the mean square is the time-weighted sum.
 *   Kolar and Round, IEEE Trans. Power Electron. 21(3), 2006 give the closed form of the capacitor RMS (in terms of the phase RMS current, which the comparison in test-circuit2.mjs confirms); test-circuit2.mjs compares both.
 *
 * Charger: PFC — unity power factor, line current peak √2 P/Vrms; boost duty d = 1 − |v|/Vdc; ripple Δi = |v| d / (L fsw) (peak to peak), largest at |v| = Vdc/2;
 *   the double-line-frequency ripple of the DC link ΔV = P / (2π fline C Vdc) (peak to peak). DAB: P = n V1 V2 φ (π − φ) / (2π² fs L), the inductor
 *   current is integrated piece by piece (exact), ZVS decided by the sign of the current at each bridge's edge (i < 0 at bridge 1's rising edge, i > 0 at bridge 2's).
 *   (De Doncker, Divan, Kheraluwala, IEEE Trans. IA 27(1), 1991.)
 */
import * as W from './wbg.js';

const sq = (x) => x * x;

export function machineAt(M, { torque, rpm, vdc, vmaxFrac = 0.95, iMax = Infinity }) {
  const p = M.poles / 2, we = p * (rpm * 2 * Math.PI / 60), vmax = vmaxFrac * vdc / Math.sqrt(3), wm = rpm * 2 * Math.PI / 60;
  const tq = (I, b) => { const id = -I * Math.sin(b), iq = I * Math.cos(b); return 1.5 * p * (M.psi * iq + (M.ld - M.lq) * id * iq); };
  const volts = (id, iq) => { const vd = M.rs * id - we * M.lq * iq, vq = M.rs * iq + we * (M.ld * id + M.psi); return Math.hypot(vd, vq); };
  const sign = torque >= 0 ? 1 : -1, want = Math.abs(torque);
  let best = null;
  for (let k = 0; k <= 900; k++) {
    const b = (k / 900) * (Math.PI * 0.99); // 0 … 178 degrees of current angle
    // current for this torque at angle b: bisection on a monotone-in-I function (torque grows with I at fixed b where the torque coefficient is positive)
    const c = tq(1, b); if (!(c > 1e-12)) continue;
    // torque is linear in I for the psi term and quadratic for reluctance: solve a I² + c1 I = want
    const c1 = 1.5 * p * M.psi * Math.cos(b), c2 = 1.5 * p * (M.ld - M.lq) * (-Math.sin(b)) * Math.cos(b);
    let I; if (Math.abs(c2) < 1e-12) I = want / c1; else { const disc = c1 * c1 + 4 * c2 * want; if (disc < 0) continue; const r1 = (-c1 + Math.sqrt(disc)) / (2 * c2), r2 = (-c1 - Math.sqrt(disc)) / (2 * c2); I = [r1, r2].filter((x) => x > 0).sort((a, d) => a - d)[0]; if (I === undefined) continue; }
    if (!(I > 0) && want > 0) continue;
    const id = -I * Math.sin(b), iq = I * Math.cos(b), v = volts(id, iq);
    if (v <= vmax && I <= iMax && (!best || I < best.I)) best = { I, b, id, iq, v };
  }
  if (want === 0) { const id = 0, iq = 0; return { ok: true, id, iq, ipk: 0, vpk: volts(0, 0), m: volts(0, 0) / (vdc / 2), cosphi: 1, pmech: 0, pcu: 0, pelec: 0, vlimit: vmax, speed: wm, torque: 0, weakening: false }; }
  if (!best) {
    // maximum torque available at this speed and current limit, for the message
    return { ok: false, reason: 'unreachable', vlimit: vmax };
  }
  const id = best.id, iq = sign * best.iq, vd = M.rs * id - we * M.lq * iq, vq = M.rs * iq + we * (M.ld * id + M.psi);
  const pelec = 1.5 * (vd * id + vq * iq), pcu = 1.5 * M.rs * (id * id + iq * iq), pmech = torque * wm;
  const vpk = Math.hypot(vd, vq), ipk = Math.hypot(id, iq), cosphi = pelec / (1.5 * vpk * ipk || 1);
  return { ok: true, id, iq, vd, vq, ipk, vpk, m: vpk / (vdc / 2), cosphi, pelec, pcu, pmech, weakening: Math.abs(best.b) > 1e-6 && id < -1e-9 * 1 && sq(best.b) > 0.0001, beta: best.b, vlimit: vmax, speed: wm, torque };
}

/** DC-link current of a three-phase sine-triangle PWM inverter: mean, RMS, capacitor RMS (rms of the part without the mean), by the vector-time method. */
export function dcLink({ ipk, m, cosphi, inject = false, steps = 3600 }) {
  const phi = Math.acos(Math.max(-1, Math.min(1, cosphi))); let s1 = 0, s2 = 0;
  for (let k = 0; k < steps; k++) {
    const th = ((k + 0.5) / steps) * 2 * Math.PI, d = [], i = [];
    for (let l = 0; l < 3; l++) { const a = th - (2 * Math.PI * l) / 3; d.push(0.5 * (1 + m * Math.sin(a) + (inject ? (m / 6) * Math.sin(3 * a) : 0))); i.push(ipk * Math.sin(a - phi)); }
    const idx = [0, 1, 2].sort((a, b) => d[b] - d[a]), [a, b, c] = idx;
    // states: all three up for d3, a+b up for d2−d3, only a up for d1−d2, none for 1−d1
    const ia = i[a], ib = i[b];
    const tAll = d[c], tAB = d[b] - d[c], tA = d[a] - d[b];
    s1 += tAB * (ia + ib) + tA * ia; // mean of idc (the all-up state sums to zero)
    s2 += tAB * sq(ia + ib) + tA * sq(ia);
  }
  const mean = s1 / steps, ms = s2 / steps;
  return { mean, rms: Math.sqrt(ms), cap: Math.sqrt(Math.max(ms - mean * mean, 0)), meanClosed: 0.75 * m * ipk * cosphi };
}
/** Kolar and Round's closed form of the capacitor RMS current for sine-triangle PWM (their eq. for the inverter DC link). */
export const kolarCapRms = (ipk, m, cosphi) => (ipk / Math.SQRT2) * Math.sqrt(2 * m * (Math.sqrt(3) / (4 * Math.PI) + cosphi * cosphi * (Math.sqrt(3) / Math.PI - 9 * m / 16)));

/** A full traction-drive point: machine + inverter losses (wbg tables) + DC-link. */
export function tractionPoint(M, dev, { torque, rpm, vdc, fsw, vmaxFrac = 0.95, tamb = 25, inject = false, iMax = Infinity }) {
  const r = machineAt(M, { torque, rpm, vdc, vmaxFrac, iMax });
  if (!r.ok) return r;
  if (r.ipk === 0) return { ...r, ploss: 0, tjT: tamb, tjD: tamb, eff: 0, pdc: 0, idcMean: 0, capRms: 0 };
  const leg = W.leg(dev, { vdc, ipk: r.ipk, m: Math.min(r.m, 1.2), cosphi: Math.abs(r.cosphi), fsw, tamb, inject });
  const pinv = leg.total * 3, pmechAbs = Math.abs(r.pmech), motoring = torque * r.speed >= 0;
  const link = dcLink({ ipk: r.ipk, m: Math.min(r.m, 1.2), cosphi: Math.abs(r.cosphi), inject });
  const pdc = motoring ? Math.abs(r.pelec) + pinv : Math.abs(r.pelec) - pinv;
  const effTotal = motoring ? pmechAbs / (pdc || 1) : (pdc || 0) / (pmechAbs || 1);
  return { ...r, pinv, ploss: pinv + r.pcu, leg, tjT: leg.tjT, tjD: leg.tjD, pdc, eff: effTotal, idcMean: link.mean, capRms: link.cap, motoring };
}

/** Efficiency map over a torque × speed grid (null where the point cannot be reached). */
export function efficiencyMap(M, dev, { torques, rpms, ...rest }) {
  const eff = [], ipk = [], tj = [];
  for (const T of torques) { const E = [], I = [], J = []; for (const n of rpms) { const r = tractionPoint(M, dev, { ...rest, torque: T, rpm: n }); if (!r.ok) { E.push(null); I.push(null); J.push(null); } else { E.push(r.eff); I.push(r.ipk); J.push(r.tjT); } } eff.push(E); ipk.push(I); tj.push(J); }
  return { torques: torques.slice(), rpms: rpms.slice(), eff, ipk, tj };
}

// ---------------------------------------------------------------------------------------------------------------- charger
export function pfcStage({ vrms, fline = 50, pout, vdc, fsw, l, c = 0, rds = 0, eon = 0, eoff = 0 }) {
  const vpk = Math.SQRT2 * vrms, ipk = (Math.SQRT2 * pout) / vrms, ripple = (v) => { const a = Math.min(Math.abs(v), vdc), d = 1 - a / vdc; return (a * d) / (l * fsw); };
  const N = 2000; let ccm = true, rmax = 0, psw = 0;
  for (let k = 0; k < N; k++) {
    const th = ((k + 0.5) / N) * Math.PI, v = vpk * Math.sin(th), il = ipk * Math.sin(th), r = ripple(v);
    if (r / 2 > il && il > 0) ccm = false; rmax = Math.max(rmax, r);
    psw += (eon + eoff) * il * fsw;
  }
  psw /= N;
  const pcond = rds * ipk * ipk / 2;
  return { ipk, vpk, irms: ipk / Math.SQRT2, rippleMax: rmax, rippleAtHalf: vdc / (4 * l * fsw), ccm, dcRipple: c > 0 ? pout / (2 * Math.PI * fline * c * vdc) : Infinity, pcond, psw, ploss: 4 * 0 + pcond * 2 + psw * 2, rdsLoss: pcond };
}

/** DAB with single phase shift: closed form power, and the exact waveform. V2 is already referred to side 1 (n times). */
export function dabPower(v1, v2, fs, lh, phi) { return (v1 * v2 * phi * (Math.PI - phi)) / (2 * Math.PI * Math.PI * fs * lh); }
export function dabPhase(v1, v2, fs, lh, p) { // inverse: phi(π − φ) = 2π² fs L P /(V1V2)  → φ = (π − sqrt(π² − 4a))/2
  const a = (2 * Math.PI * Math.PI * fs * lh * p) / (v1 * v2), disc = Math.PI * Math.PI - 4 * a; return disc < 0 ? null : (Math.PI - Math.sqrt(disc)) / 2;
}
export function dabWave(v1, v2, fs, lh, phi) {
  const T = 1 / fs, tp = (phi / (2 * Math.PI)) * T, h = T / 2, pts = [0, tp, h, h + tp, T];
  const v1at = (t) => (t < h ? v1 : -v1), v2at = (t) => { const u = ((t - tp) % T + T) % T; return u < h ? v2 : -v2; };
  const t = [], i = [0]; t.push(0);
  for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k], mid = (a + b) / 2, slope = (v1at(mid) - v2at(mid)) / lh; t.push(b); i.push(i[k - 1] + slope * (b - a)); }
  const mean = (() => { let s = 0; for (let k = 1; k < t.length; k++) s += 0.5 * (i[k] + i[k - 1]) * (t[k] - t[k - 1]); return s / T; })();
  const ii = i.map((x) => x - mean);
  let pw = 0, ms = 0;
  for (let k = 1; k < t.length; k++) { const a = t[k - 1], b = t[k], mid = (a + b) / 2, m1 = ii[k - 1], m2 = ii[k]; pw += v1at(mid) * 0.5 * (m1 + m2) * (b - a); ms += ((m1 * m1 + m1 * m2 + m2 * m2) / 3) * (b - a); }
  const i0 = ii[0], iphi = ii[1];
  return { t, i: ii, power: pw / T, rms: Math.sqrt(ms / T), peak: Math.max(...ii.map(Math.abs)), i0, iphi, zvs1: i0 < 0, zvs2: iphi > 0 };
}

/** On-board charger: PFC stage then DAB, with the efficiency chain given the person's own stage resistances. */
export function charger({ vrms, fline = 50, pout, vdc, fsw, l, c, vbat, n = 1, lh, fs, phiMax = Math.PI / 2, rdsPfc = 0, rLeak = 0 }) {
  const pfc = pfcStage({ vrms, fline, pout, vdc, fsw, l, c, rds: rdsPfc });
  const phi = dabPhase(vdc, n * vbat, fs, lh, pout), wave = phi === null ? null : dabWave(vdc, n * vbat, fs, lh, phi);
  const pdabCond = wave ? rLeak * wave.rms * wave.rms : 0;
  return { pfc, phi, wave, feasible: phi !== null && phi <= phiMax, pDabCond: pdabCond, ploss: pfc.ploss + pdabCond, eff: pout / (pout + pfc.ploss + pdabCond), pmaxDab: dabPower(vdc, n * vbat, fs, lh, Math.PI / 2) };
}

// Made-up machine and charger for the example button and the tests (not any vehicle's data).
export const EXAMPLE_MACHINE = { poles: 4, rs: 0.004, ld: 0.2e-3, lq: 0.6e-3, psi: 0.07 };
