/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wbg.js — loss maps of a half-bridge leg and a three-phase inverter from the person's own datasheet tables (0.12 EC.7.2). Works for wide-bandgap
 * MOSFETs (silicon carbide, gallium nitride: reverse conduction through the channel with a dead-time diode drop, no recovery charge) and for
 * IGBT + diode pairs alike. No part data ships: the person types the tables of their part.
 *
 * Method (sine-triangle PWM, the textbook averaging; Casanellas, IEE Proc. Electr. Power Appl. 141(4), 1994; Mohan, Undeland, Robbins, Power
 * Electronics 3rd ed. ch. 8; Bierhoff and Fuchs, IEEE PESC 2004 — cited from memory, every closed form is also re-derived in test-circuit2.mjs by numeric integration):
 *   leg current i(θ) = Ipk sin(θ − φ); duty d(θ) = ½ (1 + m sin θ [+ (m/6) sin 3θ for third-harmonic injection]).
 *   i > 0: the upper switch carries it for d, the lower diode (or lower channel with synchronous rectification) for 1 − d;  i < 0: mirrored.
 *   Conduction: ∫ over the cycle of (share · v(|i|, Tj) · |i|) / 2π.  Switching: once per switching period the hard-switched transistor turns on and off at |i|:
 *   Psw = fsw · (1/2π) ∮ [Eon + Eoff + Err](|i|, Tj) · (Vdc / Vref)^kv dθ  (energies in joules at Vref; kv = 1 is the usual linear rule, state it).
 *   Dead time td: both switches off for td at each edge; the current freewheels in the reverse path with its diode drop (vsd), taking a fraction ε = 2 td fsw of the period.
 *   Gate drive: Pg = Qg · ΔVg · fsw per transistor.
 * Tables are lib/em/switching.js tables ("25: 0 0, 20 0.6; 125: 0 0, 20 0.9": volts or joules against current at each junction temperature).
 * Tj of the transistor and the diode are found by fixed-point iteration Tj = Tamb + Rth · P(Tj).
 */
import { lookup } from './switching.js';

const TWO_PI = 2 * Math.PI;
/** A table from "R on" form: rds[Ω] at temperatures → volts against current v = R·i, when the person types the resistance instead of a voltage table. */
export function rdsTable(temps, ohms, currents = [0, 1000]) { return { temps: temps.slice(), i: currents.slice(), rows: ohms.map((r) => currents.map((i) => r * i)) }; }
const at = (tab, i, tj) => (tab ? lookup(tab, Math.abs(i), tj) : 0);

/**
 * One leg at one operating point. dev: { von (table volts), eon, eoff (tables, J at vref), vsd (reverse-path table volts: a diode's vf, or a MOSFET body diode),
 *   vch (table volts of the channel conducting in reverse: defaults to von), err (table, J), vref, kv = 1, sync = false, qg = 0, vg = 0, rthT (K/W), rthD (K/W; omit = same die as T), tdead = 0 }.
 * op: { vdc, ipk, m, cosphi (power factor, signed), fsw, tamb = 25, inject = false, steps = 720 }.
 * → { cond: {T, D}, sw: {T, D}, drive, total (W for the leg = both switch positions), tjT, tjD, iterations, pout (W per phase), parts }
 */
export function leg(dev, op) {
  const { vdc, ipk, m, fsw } = op, phi = Math.acos(Math.max(-1, Math.min(1, op.cosphi ?? 1))), N = op.steps || 720, tamb = op.tamb ?? 25;
  const kv = dev.kv ?? 1, vscale = Math.pow(vdc / (dev.vref || vdc), kv), eps0 = 2 * (dev.tdead || 0) * fsw, sync = !!dev.sync;
  const duty = (th) => 0.5 * (1 + m * Math.sin(th) + (op.inject ? (m / 6) * Math.sin(3 * th) : 0));
  const one = (tjT, tjD) => {
    let cT = 0, cD = 0, sT = 0, sD = 0;
    for (let k = 0; k < N; k++) {
      const th = ((k + 0.5) * TWO_PI) / N, i = ipk * Math.sin(th - phi), a = Math.abs(i), d = Math.min(Math.max(duty(th), 0), 1);
      // share of the period in which the carrying path is the transistor (forward) and the reverse path
      const fwd = i >= 0 ? d : 1 - d, rev = 1 - fwd, eps = Math.min(eps0, rev);
      cT += fwd * at(dev.von, a, tjT) * a;
      const vrev = sync ? at(dev.vch || dev.von, a, tjT) : at(dev.vsd, a, tjD);
      if (sync) { cT += (rev - eps) * vrev * a; cD += eps * at(dev.vsd, a, tjD) * a; } else cD += rev * vrev * a;
      sT += (at(dev.eon, a, tjT) + at(dev.eoff, a, tjT)) * vscale;
      sD += at(dev.err, a, tjD) * vscale;
    }
    return { cT: cT / N, cD: cD / N, sT: (sT / N) * fsw, sD: (sD / N) * fsw };
  };
  const drive = (dev.qg || 0) * (dev.vg || 0) * fsw * 2; // two transistors per leg
  let tjT = tamb, tjD = tamb, r = one(tjT, tjD), it = 0;
  const sameDie = dev.rthD === undefined || dev.rthD === null;
  for (; it < 60; it++) {
    r = one(tjT, tjD);
    // powers per device (the leg holds two of each; the two see the same average power by symmetry)
    const pT = (r.cT + r.sT) / 2, pD = (r.cD + r.sD) / 2;
    const nT = sameDie ? tamb + (dev.rthT || 0) * (pT + pD) : tamb + (dev.rthT || 0) * pT, nD = sameDie ? nT : tamb + dev.rthD * pD;
    if (Math.abs(nT - tjT) < 1e-6 && Math.abs(nD - tjD) < 1e-6) { tjT = nT; tjD = nD; break; }
    tjT = nT; tjD = nD;
  }
  const total = r.cT + r.cD + r.sT + r.sD + drive;
  return { cond: { T: r.cT, D: r.cD }, sw: { T: r.sT, D: r.sD }, drive, total, tjT, tjD, iterations: it, pout: 0.5 * (m * vdc / 2) * ipk * (op.cosphi ?? 1) * 3 / 3, parts: { vscale, eps: eps0 } };
}

/**
 * The loss map of a three-phase two-level inverter over a grid of phase-current peaks and switching frequencies.
 * → { currents, freqs, loss[i][j] (W, all six switch positions + drive), eff[i][j], tj[i][j] (hot transistor, °C), tjD[i][j], pout[i][j], over[i][j] (Tj above tjmax) }
 */
export function lossMap(dev, op, { currents, freqs, tjmax = 175, phases = 3 }) {
  const loss = [], eff = [], tj = [], tjD = [], pout = [], over = [];
  for (const ipk of currents) {
    const L = [], E = [], T = [], TD = [], P = [], O = [];
    for (const f of freqs) {
      const r = leg(dev, { ...op, ipk, fsw: f }), pl = r.total * phases, po = phases * 0.5 * (op.m * op.vdc / 2) * ipk * (op.cosphi ?? 1);
      L.push(pl); P.push(po); E.push(po > 0 ? po / (po + pl) : 0); T.push(r.tjT); TD.push(r.tjD); O.push(Math.max(r.tjT, r.tjD) > tjmax);
    }
    loss.push(L); eff.push(E); tj.push(T); tjD.push(TD); pout.push(P); over.push(O);
  }
  return { currents: currents.slice(), freqs: freqs.slice(), loss, eff, tj, tjD, pout, over };
}

/** Largest switching frequency (from the list) at which the hot junction stays below tjmax for a given current, or null. */
export function maxFrequency(dev, op, freqs, tjmax = 175) { let best = null; for (const f of [...freqs].sort((a, b) => a - b)) { const r = leg(dev, { ...op, fsw: f }); if (Math.max(r.tjT, r.tjD) <= tjmax) best = f; else break; } return best; }

// A made-up example part for the page's example button and the tests: invented numbers, not any maker's part.
export const EXAMPLE_SIC = {
  von: '25: 0 0, 100 0.8, 200 1.7; 150: 0 0, 100 1.3, 200 2.8',
  eon: '25: 0 0, 100 0.9e-3, 200 2.4e-3; 150: 0 0, 100 1.0e-3, 200 2.6e-3',
  eoff: '25: 0 0, 100 0.3e-3, 200 0.7e-3; 150: 0 0, 100 0.35e-3, 200 0.8e-3',
  vsd: '25: 0 0, 100 3.2, 200 4.0; 150: 0 0, 100 3.6, 200 4.6',
  vref: 800, qg: 0.17e-6, vg: 36, rthT: 0.2, tdead: 200e-9,
};
export const EXAMPLE_IGBT = {
  von: '25: 0 0.8, 100 1.5, 200 2.2; 150: 0 0.75, 100 1.65, 200 2.55',
  eon: '25: 0 0, 100 6e-3, 200 14e-3; 150: 0 0, 100 9e-3, 200 20e-3',
  eoff: '25: 0 0, 100 7e-3, 200 15e-3; 150: 0 0, 100 10e-3, 200 21e-3',
  vsd: '25: 0 0.7, 100 1.4, 200 2.0; 150: 0 0.65, 100 1.5, 200 2.2',
  err: '25: 0 0, 100 1.5e-3, 200 3e-3; 150: 0 0, 100 3e-3, 200 6e-3',
  vref: 600, qg: 1.2e-6, vg: 30, rthT: 0.12, rthD: 0.2, tdead: 1e-6,
};
