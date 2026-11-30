/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: DOM-free engine; problem codes are words in the host's strings (wn.* keys) */
/**
 * anomaly.js — readings against the rule-stepped model, and what the gaps say (0.12 WN.14). DOM-free.
 *
 *   compareToModel(water, units, aligned, { rules, valves, pattern, patternStep, levels, pin, pumpOnQ }) → { run, sensors: Map tag → { tag, kind, id, sigma, t, obs, model, resid, stats }, states, mult, pinned, problems }
 *   findAnomalies(compare, { baselineHours, k, h, spikeZ, clip, floorFrac, groupHours }) → { params, sensors: Map tag → { mu0, sigma, alarms, spikes, first, n }, events: [{ t, since, tags, dir }], first }
 *
 * THE MODEL RUN. The rules (parseRules text or a list) step the model through the same clock as the readings (control.js `simulate`). Where the field has a
 * tank level sensor, the model's tank is set to the MEASURED level at every step, and where a pump has a flow sensor its on/off follows the reading (above
 * `pumpOnQ`), so a leak does not make the model's tank and pump wander off and every difference after it is about the pipes. Without those sensors the run
 * is the model alone. A tank level sensor itself is compared with the model's own level (so it shows drift). Residual = reading − model.
 *
 * THE DETECTOR (stated, nothing hidden). Per sensor, on the residuals: the reference is the median of a baseline stretch (the first `baselineHours`,
 * else the whole record) and the scale σ = max(1.4826 · MAD of the baseline, floorFrac · the sensor's stated sigma). z = (residual − median) / σ.
 *   spike  |z| ≥ spikeZ (default 4): one reading far out; listed, and never enough on its own to raise a shift.
 *   shift  two-sided CUSUM (Page): S+ = max(0, S+ + z − k), S− = max(0, S− − z − k) with z limited to ±clip (default 4) so one wild reading cannot raise it,
 *          alarm when S reaches h. Defaults k = 0.5, h = 8: with independent normal residuals about one false alarm per 19,000 readings per sensor per
 *          direction (Siegmund's approximation); real residuals are not independent, so see `confirmed` below. `since` = the last time S was zero before the alarm = the best guess of when the change began.
 * Tank level sensors are left out of the detector (they are what the model is pinned to). Alarms on different sensors within `groupHours` (default 6) are one event, and an event is `confirmed` only when at least `minSensors` (default 2) sensors raised it
 * (a zone's total inflow counts as a sensor of its own); a lone sensor is listed, not believed. On Net1 with noise this gave 0 confirmed events in 20 clean runs (docs/0.12-sessions/waterworks-live.md). A change that was already there for the whole baseline is not a change, and a
 * model that is wrong the same amount all the time raises nothing: this finds things that CHANGE against the model, it does not prove the model right.
 */
import { hydraulics, num, pos, problem } from './util.js';
import { parseRules, simulate, solveState } from './control.js';

const sigmaOf = (s, units) => num(s.sigma) ?? (s.kind === 'flow' ? (units === 'm' ? 0.5 : 5) : s.kind === 'level' ? (units === 'm' ? 0.05 : 0.15) : (units === 'm' ? 7 : 1));
const median = (a) => { if (!a.length) return NaN; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const mad = (a, m) => median(a.map((v) => Math.abs(v - m)));

export function compareToModel(water, units, al, opts = {}) {
  const hyd = hydraulics();
  const W = hyd.cleanWater ? hyd.cleanWater(water, units) : water;
  const problems = [];
  const nodeIds = new Set(W.nodes.map((n) => n.id)), pipeIds = new Set(W.pipes.map((p) => p.id)), tankIds = new Set(W.nodes.filter((n) => n.kind === 'tank').map((n) => n.id));
  const sens = [];
  for (const s of al.series.values()) {
    const ok = s.kind === 'flow' ? pipeIds.has(s.id) : s.kind === 'level' ? tankIds.has(s.id) : nodeIds.has(s.id);
    if (!ok) { problems.push({ code: 'unknown_id', tag: s.tag, id: s.id }); continue; }
    sens.push(s);
  }
  const rules = typeof opts.rules === 'string' ? parseRules(opts.rules).rules : (opts.rules || []);
  const levels0 = { ...(opts.levels || {}) };
  for (const s of sens) if (s.kind === 'level' && levels0[s.id] == null) { const v = s.values.find((x) => x != null); if (v != null) levels0[s.id] = v; }
  const run = simulate(W, units, { hours: al.hours, step: al.step, reportStep: al.step, patternStep: opts.patternStep, pattern: opts.pattern, rules, valves: opts.valves, levels: levels0, clockStart: al.clock0 });
  const byT = new Map(run.rows.map((r) => [r.t, r]));
  const pump = (id) => W.pipes.find((p) => p.id === id && p.kind === 'pump');
  const pumpQ = new Map(sens.filter((s) => s.kind === 'flow' && pump(s.id)).map((s) => [s.id, s]));
  const levelS = new Map(sens.filter((s) => s.kind === 'level').map((s) => [s.id, s]));
  const pin = opts.pin !== false && (levelS.size > 0 || pumpQ.size > 0);
  const onQ = pos(opts.pumpOnQ, units === 'm' ? 0.03 : 0.5);
  const states = [], mult = [];
  const sol = al.times.map((t, i) => {
    const row = byT.get(t) || run.rows.reduce((b, r) => (Math.abs(r.t - t) < Math.abs(b.t - t) ? r : b), run.rows[0]);
    mult.push(row?.mult ?? 1);
    if (!row) { states.push(null); return { row, r: null, levels: {} }; }
    const levels = Object.fromEntries(Object.entries(row.tanks).map(([k, v]) => [k, v.level]));
    if (pin) for (const [id, s] of levelS) if (s.values[i] != null) levels[id] = s.values[i];
    const pumpOn = {}, closed = new Set();
    for (const p of W.pipes) {
      const st = row.status.get(p.id);
      if (p.kind === 'pump') { const q = pumpQ.get(p.id)?.values[i]; pumpOn[p.id] = pin && q != null ? q > Math.max(onQ, 3 * sigmaOf(pumpQ.get(p.id), units)) : st === 'open'; } else if (st === 'closed') closed.add(p.id);
    }
    const st = { mult: row.mult, levels, pumpOn, closed, valves: opts.valves };
    states.push(st);
    return { row, r: pin ? solveState(W, units, st) : { nodes: row.nodes, pipes: row.pipes }, levels };
  });
  const out = new Map();
  for (const s of sens) {
    const o = { tag: s.tag, kind: s.kind, id: s.id, sigma: sigmaOf(s, units), t: al.times, obs: s.values, model: [], resid: [] };
    al.times.forEach((_, i) => {
      const q = sol[i];
      let m = null;
      if (s.kind === 'level') m = q.row?.tanks[s.id]?.level ?? null;
      else if (q.r) m = s.kind === 'flow' ? q.r.pipes.get(s.id)?.q : s.kind === 'head' ? q.r.nodes.get(s.id)?.head : q.r.nodes.get(s.id)?.pressure;
      m = Number.isFinite(m) ? m : null;
      o.model.push(m); o.resid.push(m != null && s.values[i] != null ? s.values[i] - m : null);
    });
    const rs = o.resid.filter((v) => v != null), med = median(rs);
    o.stats = { n: rs.length, bias: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null, rmse: rs.length ? Math.sqrt(rs.reduce((a, b) => a + b * b, 0) / rs.length) : null, median: rs.length ? med : null, mad: rs.length ? mad(rs, med) : null };
    out.set(s.tag, o);
  }
  return { run, sensors: out, states, mult, pinned: pin, problems, W };
}

export const ANOMALY_DEFAULTS = { k: 0.5, h: 8, spikeZ: 4, clip: 4, floorFrac: 0.5, groupHours: 6, minSensors: 2 };

export function findAnomalies(cmp, opts = {}) {
  const P = { ...ANOMALY_DEFAULTS }; for (const k of Object.keys(P)) if (num(opts[k]) != null) P[k] = Number(opts[k]);
  const baseS = num(opts.baselineHours) != null ? opts.baselineHours * 3600 : null;
  const sensors = new Map(), all = [];
  for (const o of cmp.sensors.values()) {
    if (o.kind === 'level' && !opts.levels) continue;   // a tank level is an INPUT to the pinned model (and drifts by itself): shown in the residual table, never tested
    const idx = o.t.map((_, i) => i).filter((i) => o.resid[i] != null);
    let base = baseS != null ? idx.filter((i) => o.t[i] < baseS) : idx;
    if (base.length < 8) base = idx;
    if (idx.length < 8) { sensors.set(o.tag, { mu0: null, sigma: null, alarms: [], spikes: [], first: null, n: idx.length, short: true }); continue; }
    const rb = base.map((i) => o.resid[i]), mu0 = median(rb), sigma = Math.max(1.4826 * mad(rb, mu0), P.floorFrac * o.sigma, 1e-9);
    let sp = 0, sn = 0, zp = null, zn = null; const alarms = [], spikes = [];
    for (const i of idx) {
      const z = (o.resid[i] - mu0) / sigma, t = o.t[i];
      if (Math.abs(z) >= P.spikeZ) spikes.push({ tag: o.tag, t, z });
      const c = Math.max(-P.clip, Math.min(P.clip, z));
      const np = Math.max(0, sp + c - P.k), nn = Math.max(0, sn - c - P.k);
      if (sp === 0 && np > 0) zp = t; if (np === 0) zp = null;
      if (sn === 0 && nn > 0) zn = t; if (nn === 0) zn = null;
      sp = np; sn = nn;
      if (sp >= P.h) { alarms.push({ tag: o.tag, t, dir: 1, since: zp ?? t, score: sp }); sp = 0; zp = null; }
      if (sn >= P.h) { alarms.push({ tag: o.tag, t, dir: -1, since: zn ?? t, score: sn }); sn = 0; zn = null; }
    }
    sensors.set(o.tag, { mu0, sigma, alarms, spikes, first: alarms[0] || null, n: idx.length });
    all.push(...alarms);
  }
  all.sort((a, b) => a.t - b.t);
  const events = [];
  for (const a of all) {
    const e = events[events.length - 1];
    if (e && a.t - e.last <= P.groupHours * 3600) { e.last = a.t; e.since = Math.min(e.since, a.since); if (!e.tags.includes(a.tag)) e.tags.push(a.tag); } else events.push({ t: a.t, last: a.t, since: a.since, tags: [a.tag], dir: a.dir });
  }
  for (const e of events) e.confirmed = e.tags.length >= P.minSensors;
  return { params: P, sensors, events, confirmed: events.filter((e) => e.confirmed), first: all[0] || null };
}
