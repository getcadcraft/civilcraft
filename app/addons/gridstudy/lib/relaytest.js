/* SPDX-License-Identifier: Apache-2.0 */
/**
 * relaytest.js — relay test plans and test files for the Grid study add-on (0.12 EC.11.2; DOM-free, 64-bit). Written plans only: nothing here
 * talks to a relay or a test set, and field testing of secondary equipment is not part of this add-on.
 *
 * plan(relays, opts): for each overcurrent relay in the study (the shapes of tcc.js), test points at multiples of the pickup current: the expected
 * operating time from the curve (network/protection.js relayTime: IEC 60255-151 and IEEE C37.112 inverse-time formulas), a tolerance band the person sets
 * (the maker's stated accuracy; the default 5 % + 30 ms is a placeholder, NOT taken from the standard) and the current to inject (secondary amps
 * through the CT ratio). Also a pickup-and-drop-out check (95 % and 105 % of pickup).
 * planCsv / planJson: the plan as a CSV file and a `cadcraft-relay-test-plan` JSON file.
 * comtrade(...): a fault current record in the ASCII COMTRADE format (cfg + dat), written from the public description of the format (IEEE C37.111
 * 1999 layout); read back by `readComtrade` in the same file. Not yet opened in another program: that is the hand check (docs/community-tests/EC.11-HAND.md).
 */
import { relayTime } from '../network/protection.js';

export const MULTIPLES = [1.5, 2, 3, 5, 10, 20];
export function plan(relays, { ctPrimary = 1, ctSecondary = 5, tolPct = 5, tolMs = 30, multiples = MULTIPLES } = {}) {
  const rows = [], problems = [];
  const k = ctSecondary / ctPrimary;
  for (const r of relays) {
    if (!(r.pickup > 0)) { problems.push({ id: r.id, code: 'relay.pickup' }); continue; }
    const rel = { ...r, standard: r.standard === 'ieee' ? 'ieee' : 'iec' };
    rows.push({ relay: r.id, test: 'pickup', multiple: 1.05, primaryA: 1.05 * r.pickup, secondaryA: 1.05 * r.pickup * k, expect: 'operate', t: null, lo: null, hi: null });
    rows.push({ relay: r.id, test: 'dropout', multiple: 0.95, primaryA: 0.95 * r.pickup, secondaryA: 0.95 * r.pickup * k, expect: 'no operate', t: null, lo: null, hi: null });   // i18n-ignore: cell and header text of the relay test CSV
    for (const m of multiples) {
      const I = m * r.pickup; let t; try { t = relayTime(rel, I); } catch { problems.push({ id: r.id, code: 'relay.curve' }); break; }
      if (!Number.isFinite(t)) continue;
      const tol = t * tolPct / 100 + tolMs / 1000;
      rows.push({ relay: r.id, test: 'time', multiple: m, primaryA: I, secondaryA: I * k, expect: 'operate', t, lo: Math.max(0, t - tol), hi: t + tol });
    }
  }
  return { rows, problems, ctPrimary, ctSecondary, tolPct, tolMs };
}
export function planCsv(p) {
  const head = ['relay', 'test', 'multiple of pickup', 'primary A', 'secondary A', 'expect', 'time s', 'min s', 'max s'];   // i18n-ignore: cell and header text of the relay test CSV
  const f = (v, d = 3) => (v === null ? '' : Number(v).toFixed(d));
  return [head.join(','), ...p.rows.map((r) => [JSON.stringify(r.relay), r.test, f(r.multiple, 2), f(r.primaryA, 1), f(r.secondaryA, 3), r.expect, f(r.t), f(r.lo), f(r.hi)].join(','))].join('\r\n') + '\r\n';
}
export const PLAN_FORMAT = 'cadcraft-relay-test-plan';
export function planJson(p) { return JSON.stringify({ format: PLAN_FORMAT, version: 1, ctPrimary: p.ctPrimary, ctSecondary: p.ctSecondary, tolerancePct: p.tolPct, toleranceMs: p.tolMs, points: p.rows }, null, 1); }

/** Fault record: three phase currents (A rms, primary), power frequency f, prefault cycles, fault cycles, decaying DC offset on phase A with time constant tauDc (s; 0 = none). */
export function comtrade({ station = 'CadCraft', device = 'Fault record', f = 50, I = 1000, Ipre = 100, preCycles = 3, faultCycles = 6, rate = 3200, tauDc = 0.05, faultPhases = 'abc' } = {}) {
  const dt = 1 / rate, n = Math.round((preCycles + faultCycles) / f * rate), nPre = Math.round(preCycles / f * rate), w = 2 * Math.PI * f, ch = ['Ia', 'Ib', 'Ic'], shift = [0, -2 * Math.PI / 3, 2 * Math.PI / 3];
  const peak = (I) => Math.SQRT2 * I, rows = [];
  for (let s = 0; s < n; s++) {
    const t = s * dt, faulted = s >= nPre, tf = t - nPre * dt, v = ch.map((_, k) => {
      const on = faulted && faultPhases.includes('abc'[k]), a = on ? peak(I) : peak(Ipre);
      let x = a * Math.sin(w * t + shift[k]);
      if (on && tauDc > 0 && k === 0) x += -a * Math.sin(shift[k]) * Math.exp(-tf / tauDc);   // offset so the current is continuous at the instant of the fault
      return x;
    });
    rows.push([s + 1, Math.round(t * 1e6), ...v.map((x) => Math.round(x * 100) / 100)]);
  }
  const cfg = [`${station},${device},1999`, '3,3A,0D', ...ch.map((c, k) => `${k + 1},${c},${'abc'[k].toUpperCase()},,A,0.01,0,0,-32767,32767,1,1,P`), String(f), '1', `${rate},${n}`, '01/01/2026,00:00:00.000000', '01/01/2026,00:00:00.000000', 'ASCII', '1'].join('\r\n') + '\r\n';
  // channel values are integers in units of 0.01 A (a = 0.01): store round(x / 0.01)
  const dat = rows.map((r) => [r[0], r[1], ...r.slice(2).map((x) => Math.round(x / 0.01))].join(',')).join('\r\n') + '\r\n';
  return { cfg, dat, samples: n, rate, nPre };
}
export function readComtrade(cfg, dat) {
  const lines = cfg.split(/\r?\n/).filter((l) => l.length), head = lines[0].split(','), counts = lines[1].split(','), nA = parseInt(counts[1], 10), nD = parseInt(counts[2], 10);
  const chans = []; for (let k = 0; k < nA; k++) { const c = lines[2 + k].split(','); chans.push({ id: c[1], phase: c[2], unit: c[4], a: Number(c[5]), b: Number(c[6]) }); }
  const base = 2 + nA + nD, f = Number(lines[base]), rate = Number(lines[base + 2].split(',')[0]), type = lines[base + 5];
  const samples = dat.split(/\r?\n/).filter((l) => l.length).map((l) => l.split(',').map(Number));
  const series = chans.map((c, k) => samples.map((s) => c.a * s[2 + k] + c.b)), t = samples.map((s) => s[1] * 1e-6);
  return { station: head[0], device: head[1], year: head[2], channels: chans, f, rate, type, t, series };
}
export function rms(x, from, to) { let s = 0; for (let i = from; i < to; i++) s += x[i] * x[i]; return Math.sqrt(s / (to - from)); }
