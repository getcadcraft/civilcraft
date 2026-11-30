/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stations.js — one test sequence run on many units at once, on several stations (0.12 EC.21.2). DOM-free.
 *
 * A station is one set of instruments (or the stand-in set). The units wait in a queue; a free station takes the next one, so with S
 * stations S units are under test at the same time. An instrument that every station has to share (one oscilloscope for the whole row)
 * is named in `shared`: each command to it is taken one at a time, in the order asked, and the waiting is counted. A command is
 * complete in itself on a shared instrument — a "configure" on one line and a "read" on the next could be split by another station's
 * command; use one line (commands joined with ";") for a pair that must stay together.
 *
 * Statistics per measured step, from the readings of all units (sample standard deviation, n − 1):
 *   Cp  = (USL − LSL) / (6 σ)                      Cpk = min(USL − μ, μ − LSL) / (3 σ)
 * (the usual process capability indices, D. C. Montgomery, Introduction to Statistical Quality Control). Reported only with two limits
 * (Cpk with one) and at least 2 readings, σ > 0.
 *
 *   runParallel({ sequence, units: [{ serial, … }], stations = 2, shared = [], makeTransports(unit, stationIndex) → { psu, dmm, scope },
 *                 wait = async (ms, ctx) => {}, onEvent, now })
 *     → { units: [{ serial, station, order, result }], stations: [{ index, units, busyEvents }], total, passed, failed, yield, maxConcurrent,
 *         sharedWaits: { instrument: n }, byStep: [{ id, name, unit, n, mean, std, min, max, low, high, cp, cpk, fails }], events: [{ n, kind, station, serial }] }
 *   capability(values, low, high) → { n, mean, std, cp, cpk }
 */
import { runSequence } from './sequence.js';

export function capability(values, low = null, high = null) {
  const v = values.filter((x) => Number.isFinite(x)), n = v.length, mean = n ? v.reduce((s, x) => s + x, 0) / n : NaN;
  const std = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : NaN;
  const L = low === null || low === '' || low === undefined ? null : Number(low), U = high === null || high === '' || high === undefined ? null : Number(high);
  let cp = null, cpk = null;
  if (n >= 2 && std > 0) {
    if (L !== null && U !== null) { cp = (U - L) / (6 * std); cpk = Math.min(U - mean, mean - L) / (3 * std); }
    else if (U !== null) cpk = (U - mean) / (3 * std); else if (L !== null) cpk = (mean - L) / (3 * std);
  }
  return { n, mean, std, cp, cpk };
}

class Mutex { constructor() { this.tail = Promise.resolve(); this.waits = 0; this.held = false; } async run(fn) { let release; const prev = this.tail; this.tail = new Promise((r) => { release = r; }); if (this.held) this.waits++; await prev; this.held = true; try { return await fn(); } finally { this.held = false; release(); } } }

export async function runParallel({ sequence, units, stations = 2, shared = [], makeTransports, wait = async () => {}, onEvent = null, now = () => new Date().toISOString() }) {
  if (!Array.isArray(units) || !units.length) throw new Error('no_units');
  const S = Math.max(1, Math.min(64, Math.floor(stations))), queue = units.map((u, i) => ({ ...u, order: i })), done = [], events = [], locks = {}, wrapped = new Map();
  for (const k of shared) locks[k] = new Mutex();
  let n = 0, running = 0, maxConcurrent = 0;
  const emit = (kind, station, serial) => { const e = { n: n++, kind, station, serial }; events.push(e); if (onEvent) onEvent(e); };
  // one transport set per shared instrument, built by the first station that asks (so every station reaches the SAME instrument)
  const sharedTransports = {};
  const transportsFor = (unit, idx) => {
    const t = { ...makeTransports(unit, idx) };
    for (const k of shared) {
      if (!sharedTransports[k]) sharedTransports[k] = t[k];
      const real = sharedTransports[k];
      t[k] = { kind: real.kind, async query(cmd) { return locks[k].run(async () => { emit('shared_in:' + k, idx, unit.serial); try { return await real.query(cmd); } finally { emit('shared_out:' + k, idx, unit.serial); } }); } };
    }
    return t;
  };
  const worker = async (idx) => {
    let count = 0;
    for (;;) {
      const unit = queue.shift(); if (!unit) break;
      running++; maxConcurrent = Math.max(maxConcurrent, running); emit('start', idx, unit.serial);
      let result;
      try { result = await runSequence({ ...sequence, unitUnderTest: unit.serial || sequence.unitUnderTest }, { transports: transportsFor(unit, idx), wait: (ms) => wait(ms, { station: idx, unit }), now }); }
      catch (e) { result = { pass: false, failed: 1, passed: 0, skipped: 0, steps: [], error: String((e && e.message) || e) }; }
      running--; count++; emit('end', idx, unit.serial);
      done.push({ serial: unit.serial, station: idx, order: unit.order, result });
    }
    return count;
  };
  const counts = await Promise.all(Array.from({ length: S }, (_, i) => worker(i)));
  done.sort((a, b) => a.order - b.order);
  const byKey = new Map();
  for (const u of done) for (const s of u.result.steps) {
    if (s.kind !== 'measure' && s.kind !== 'compute') continue;
    const key = s.id || s.name; let g = byKey.get(key); if (!g) { g = { id: s.id || '', name: s.name, unit: s.unit || '', low: s.low ?? null, high: s.high ?? null, values: [], fails: 0 }; byKey.set(key, g); }
    if (typeof s.value === 'number') g.values.push(s.value); if (s.pass === false) g.fails++;
  }
  const byStep = [...byKey.values()].map((g) => ({ id: g.id, name: g.name, unit: g.unit, low: g.low, high: g.high, fails: g.fails, ...(({ n, mean, std, cp, cpk }) => ({ n, mean, std, cp, cpk }))(capability(g.values, g.low, g.high)), min: g.values.length ? Math.min(...g.values) : null, max: g.values.length ? Math.max(...g.values) : null }));
  const passed = done.filter((u) => u.result.pass).length;
  return { units: done, stations: counts.map((c, i) => ({ index: i, units: c })), total: done.length, passed, failed: done.length - passed, yield: done.length ? passed / done.length : 0, maxConcurrent, sharedWaits: Object.fromEntries(Object.entries(locks).map(([k, m]) => [k, m.waits])), byStep, events };
}

export function summaryCsv(r) {
  const q = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const L = ['serial,station,result,failed steps'];   // i18n-ignore: header row of a CSV file
  for (const u of r.units) L.push([q(u.serial), u.station + 1, u.result.pass ? 'pass' : 'fail', u.result.steps.filter((s) => s.pass === false).map((s) => s.name).join('; ')].map((x, i) => (i === 3 ? q(x) : x)).join(','));
  return L.join('\n') + '\n';
}
