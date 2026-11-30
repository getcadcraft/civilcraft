/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: DOM-free engine; problem codes are words in the host's strings (wn.* keys) */
/**
 * leaks.js — finding a leak from readings (0.12 WN.14). DOM-free.
 *
 *   zoneNightFlow(water, units, aligned, compare, zone, { window: [from, to], smoothBins, meterAcc, legitUncert }) → { zone, inlets, nights: [{ day, from, to, bins, mnf, legit, leak, leakMedian, unc }], problems, latest }
 *   leakAtPressure(q, pFrom, pTo, n1 = 1.15) → the same leak at another pressure (leak ∝ P^N1, N1 about 0.5 for rigid pipes up to 1.5 for plastic)
 *   locateLeak(water, units, aligned, compare, { from, to, only, probe, amplitude, mu0, maxTimes, skipTags, top }) → { rows, top, ssr0, sensors, samples, probe }
 *   rankLeakRows(rows, top) → rows sorted best first, with rank
 *
 * MINIMUM NIGHT FLOW. A zone (a district metered area) is the pipes named as its inlets (positive = into the zone) and the junctions it feeds. Zone inflow =
 * Σ sign · metered flow. At night customers use little, so what the meters show above the model's own customer demand is mostly leakage:
 *   leak ≈ inflow − Σ demand of the zone's junctions × the pattern value of that hour      (the model's night demand is what you believe about customers: its error goes
 *   straight into the answer; the demand table is a placeholder until the utility's own is used).
 * Per night, in the window (default 02:00–04:00 by the readings' clock): `mnf` = the lowest average inflow over `smoothBins` (default 1 bin), `leak` = mnf − the demand
 * over those same bins, `leakMedian` = the median of (inflow − demand) over the whole window. ± `unc` = √((meterAcc·mnf)² + (legitUncert·demand)²), defaults 2 % and
 * 15 %. A tank inside a zone is not handled: put tanks outside, or meter their pipe as an inlet.
 *
 * WHERE. For every candidate junction a leak (a draw of `probe` flow) is put there in the model, in the state of the hour (tank levels, pumps as read), and the change
 * in each pressure, head and flow sensor is the sensitivity of that sensor to a leak at that node. The residuals (reading − model, minus each sensor's own median in the
 * baseline) after the change started are fitted with a · sensitivity: a = the leak flow that fits best (never negative; or fixed with `amplitude`), the misfit is the sum of
 * squares in units of each sensor's sigma. Candidates are ranked by misfit; the amplitude is solved again at its own size (the answer is not linear). The rank is a
 * SHORTLIST of where to look, not a position: nodes next to each other, and nodes no sensor feels, cannot be told apart.
 */
import { hydraulics, num, pos, si } from './util.js';
import { solveState } from './control.js';

const median = (a) => { if (!a.length) return NaN; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
export const leakAtPressure = (q, pFrom, pTo, n1 = 1.15) => (pFrom > 0 && pTo > 0 ? q * Math.pow(pTo / pFrom, n1) : null);

export function zoneNightFlow(water, units, al, cmp, zone, opts = {}) {
  const W = cmp.W, problems = [];
  const nodes = (zone.nodes && zone.nodes.length ? zone.nodes : W.nodes.filter((n) => n.kind === 'junction').map((n) => n.id));
  const isJ = new Set(W.nodes.filter((n) => n.kind === 'junction').map((n) => n.id));
  const demand = nodes.filter((id) => isJ.has(id)).reduce((s, id) => s + (W.nodes.find((n) => n.id === id).demand || 0), 0);
  const inlets = [];
  for (const inl of zone.inlets) {
    const s = [...al.series.values()].find((x) => x.kind === 'flow' && x.id === inl.pipe);
    if (!s) { problems.push({ code: 'inlet_unmetered', pipe: inl.pipe }); continue; }
    inlets.push({ ...inl, tag: s.tag, values: s.values });
  }
  if (inlets.length < zone.inlets.length) return { zone: zone.id, inlets: inlets.map((i) => i.tag), nights: [], problems, latest: null, demand };
  const nb = al.times.length;
  const inflow = al.times.map((_, i) => (inlets.some((x) => x.values[i] == null) ? null : inlets.reduce((s, x) => s + x.sign * x.values[i], 0)));
  const legit = al.times.map((_, i) => demand * (cmp.mult[i] ?? 1));
  const [w0, w1] = zone.night || opts.window || [2, 4];
  const hourOf = (t) => ((al.clock0 * 3600 + t) % 86400) / 3600, dayOf = (t) => Math.floor((al.clock0 * 3600 + t) / 86400);
  const smooth = Math.max(1, opts.smoothBins ?? 1), acc = num(opts.meterAcc, 0.02), lu = num(opts.legitUncert, 0.15);
  const byDay = new Map();
  for (let i = 0; i < nb; i++) { const h = hourOf(al.times[i]); if (h >= w0 - 1e-9 && h < w1 - 1e-9) { const d = dayOf(al.times[i]); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(i); } }
  const nights = [];
  for (const [day, ix] of byDay) {
    const ok = ix.filter((i) => inflow[i] != null);
    if (ok.length < Math.max(1, Math.ceil(ix.length / 2)) || ok.length < smooth) { problems.push({ code: 'night_gap', day }); continue; }
    let best = null;
    for (let a = 0; a + smooth <= ok.length; a++) {
      const seg = ok.slice(a, a + smooth); if (seg[seg.length - 1] - seg[0] !== smooth - 1) continue;   // the bins of one average must be neighbours
      const m = seg.reduce((s, i) => s + inflow[i], 0) / smooth, l = seg.reduce((s, i) => s + legit[i], 0) / smooth;
      if (!best || m < best.m) best = { m, l, seg };
    }
    if (!best) { problems.push({ code: 'night_gap', day }); continue; }
    nights.push({ day, from: al.times[ix[0]], to: al.times[ix[ix.length - 1]] + al.step, bins: ok.length, mnf: best.m, legit: best.l, leak: best.m - best.l, leakMedian: median(ok.map((i) => inflow[i] - legit[i])),
      unc: Math.sqrt((acc * best.m) ** 2 + (lu * best.l) ** 2), atT: al.times[best.seg[0]] });
  }
  nights.sort((a, b) => a.day - b.day);
  return { zone: zone.id, inlets: inlets.map((i) => i.tag), nights, problems, latest: nights[nights.length - 1] || null, demand, inflow, legit };
}

export function locateLeak(water, units, al, cmp, opts = {}) {
  const hyd = hydraulics(), W = cmp.W;
  const from = num(opts.from, 0), to = num(opts.to, al.times[al.times.length - 1]);
  const skip = new Set(opts.skipTags || []);
  const sensors = [...cmp.sensors.values()].filter((s) => (s.kind === 'pressure' || s.kind === 'head' || s.kind === 'flow') && !skip.has(s.tag));
  let ix = al.times.map((_, i) => i).filter((i) => al.times[i] >= from - 1e-9 && al.times[i] <= to + 1e-9 && cmp.states[i] !== undefined && sensors.some((s) => s.resid[i] != null));
  const maxT = opts.maxTimes || 12;
  if (ix.length > maxT) ix = Array.from({ length: maxT }, (_, k) => ix[Math.round(k * (ix.length - 1) / (maxT - 1))]);
  const solve = (i, extra) => {
    const st = cmp.states[i] || { mult: cmp.mult[i] ?? 1, levels: Object.fromEntries(Object.entries(cmp.run.rows.find((r) => r.t === al.times[i])?.tanks || {}).map(([k, v]) => [k, v.level])), valves: undefined };
    return solveState(W, units, { ...st, extra });
  };
  const val = (r, s) => (s.kind === 'flow' ? r.pipes.get(s.id)?.q : s.kind === 'head' ? r.nodes.get(s.id)?.head : r.nodes.get(s.id)?.pressure);
  const mu0 = opts.mu0 instanceof Map ? opts.mu0 : new Map();
  // the residual vector: one entry per (sample time, sensor) with a reading
  const entries = []; for (const i of ix) for (const s of sensors) if (s.resid[i] != null) entries.push({ i, s, r: s.resid[i] - (mu0.get(s.tag) ?? 0), w: 1 / s.sigma });
  const ssr0 = entries.reduce((a, e) => a + (e.w * e.r) ** 2, 0);
  const bases = new Map(ix.map((i) => [i, solve(i, undefined)]));
  const demandSum = W.nodes.filter((n) => n.kind === 'junction').reduce((s, n) => s + (n.demand || 0), 0);
  const q0 = pos(opts.probe, Math.max(units === 'm' ? 0.05 : 1, 0.05 * demandSum * (cmp.mult[ix[0]] ?? 1)));
  const cands = (opts.only || W.nodes.filter((n) => n.kind === 'junction').map((n) => n.id)).filter((id) => W.nodes.some((n) => n.id === id && n.kind === 'junction'));
  const delta = (id, q) => { const per = new Map(); for (const i of ix) { const r = solve(i, { [id]: q }), b = bases.get(i); per.set(i, (s) => { const a = val(r, s), c = val(b, s); return Number.isFinite(a) && Number.isFinite(c) ? a - c : 0; }); } return entries.map((e) => per.get(e.i)(e.s)); };
  const fit = (d, q) => {   // d = response to a draw of q; amplitude a (flow) minimising Σ w²(r − (a/q)·d)²
    let sd = 0, sdd = 0; entries.forEach((e, k) => { sd += e.w * e.w * d[k] * e.r; sdd += e.w * e.w * d[k] * d[k]; });
    const g = sdd > 0 ? Math.max(0, sd / sdd) : 0;
    return { a: g * q, ssr: entries.reduce((s, e, k) => s + (e.w * (e.r - g * d[k])) ** 2, 0) };
  };
  const fixed = num(opts.amplitude);
  const rows = cands.map((id) => {
    let a, ssr;
    if (fixed != null && fixed > 0) { const d = delta(id, fixed); a = fixed; ssr = entries.reduce((s, e, k) => s + (e.w * (e.r - d[k])) ** 2, 0); }
    else {
      let f = fit(delta(id, q0), q0);
      for (let k = 0; k < 2 && f.a > 1e-9; k++) f = fit(delta(id, f.a), f.a);   // solved again at its own size
      a = f.a; ssr = f.ssr;
    }
    const n = W.nodes.find((x) => x.id === id);
    return { id, name: n.name || id, x: n.x, y: n.y, amplitude: a, ssr, explained: ssr0 > 0 ? 1 - ssr / ssr0 : 0 };
  });
  const out = { rows, ssr0, sensors: sensors.map((s) => s.tag), samples: ix.map((i) => al.times[i]), probe: q0, entries: entries.length };
  out.top = rankLeakRows(rows, opts.top || 5);
  return out;
}
export function rankLeakRows(rows, top = 5) {
  return rows.slice().sort((a, b) => a.ssr - b.ssr).slice(0, top).map((r, i) => ({ ...r, rank: i + 1 }));
}
