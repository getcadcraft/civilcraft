/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model.js — the Grid study add-on's network as plain tables, and its translation into what each cc-network solver takes (0.12 EC.11; DOM-free).
 *
 *   net = { format: 'cadcraft-grid-study', version: 1, name, baseMVA, hz, lv: 'lv6' | 'lv10',
 *     buses:    [{ id, name, kV, type: 'slack' | 'pv' | 'pq', V (pu set point), Pd (MW), Qd (MVAr), Gs (MW at 1 pu), Bs (MVAr at 1 pu), x?, y? (drawing, mm) }],
 *     branches: [{ id, kind: 'line' | 'transformer', from, to, unit: 'pu' | 'ohm' | 'plate', off?,
 *                  r, x, b          line: pu on baseMVA, or Ω Ω µS in total ('ohm');  r0, x0 the same for the zero sequence
 *                  Sr, uk, ur       transformer nameplate ('plate'): MVA, %, %;  UrHV, UrLV (kV; the buses' kV when empty);  tap, shift (deg);
 *                  vector: 'Dyn' | 'YNd' | 'YNyn' | '' (where zero-sequence current can flow),  x0r (X0/X1, 1 when empty),  rating (MVA) }],
 *     gens:     [{ id, bus, kind: 'gen' | 'feeder', P (MW), Qmin, Qmax (MVAr), Sr (MVA), Ur (kV), xd2, xd1 (pu on Sr), H (s on Sr), cosphi,
 *                  Sk (feeder short-circuit power, MVA), rx (feeder R/X), z0r (feeder or machine Z0/Z1; empty = no earth path) }] }
 *   A transformer's "from" side is its high-voltage side; that is where the tap sits (power.js).
 *
 *   validate(net) → problems [{ code, severity, key, vars }]
 *   loadFlowSystem(net) → sys for power.js loadFlow          faultSystem(net, at, opts) → { sys, c, base, meshed } for shortcircuit.js
 *   machinesOf(net) → machines for stability.js              runLoadFlow / runFaults / runStability: the three studies with results in MW, kV, kA
 *   netFromCdf(case) → net                                   EXAMPLES: the networks the panel offers
 */
import { loadFlow, zBase } from '../network/power.js';
import { buildZbus } from '../network/shortcircuit.js';
import { transientStability, criticalClearingTime } from '../network/stability.js';
import { cFactor, feederZ, transformerZ, generatorZ, iecFault } from '../network/iec60909.js';
import { readCdf, ieee14 } from '../network/cdf.js';

export const FORMAT = 'cadcraft-grid-study';
const P = (code, severity, vars = {}) => ({ code, severity, key: 'gridstudy.' + code, vars });
const live = (net) => (net.branches || []).filter((l) => !l.off);
const N = (v, d = 0) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);

export function emptyNet(name = '') { return { format: FORMAT, version: 1, name, baseMVA: 100, hz: 50, lv: 'lv6', buses: [], branches: [], gens: [] }; }

export function cleanNet(raw) {
  const net = emptyNet(String((raw && raw.name) || '').slice(0, 120));
  if (!raw || typeof raw !== 'object') return net;
  if (N(raw.baseMVA) > 0) net.baseMVA = N(raw.baseMVA); if (N(raw.hz) === 60) net.hz = 60; if (raw.lv === 'lv10') net.lv = 'lv10';
  const id = (v) => String(v ?? '').trim().slice(0, 40);
  for (const b of Array.isArray(raw.buses) ? raw.buses.slice(0, 2000) : []) { if (!b || !id(b.id)) continue; const o = { id: id(b.id), name: String(b.name ?? '').slice(0, 80), kV: N(b.kV), type: ['slack', 'pv', 'pq'].includes(b.type) ? b.type : 'pq', V: N(b.V, 1) || 1, Pd: N(b.Pd), Qd: N(b.Qd), Gs: N(b.Gs), Bs: N(b.Bs) }; if (Number.isFinite(Number(b.x)) && Number.isFinite(Number(b.y)) && b.x !== null && b.x !== '') { o.x = N(b.x); o.y = N(b.y); } net.buses.push(o); }
  for (const l of Array.isArray(raw.branches) ? raw.branches.slice(0, 5000) : []) {
    if (!l || !id(l.id)) continue; const kind = l.kind === 'transformer' ? 'transformer' : 'line';
    const o = { id: id(l.id), kind, from: id(l.from), to: id(l.to), unit: ['pu', 'ohm', 'plate'].includes(l.unit) ? l.unit : 'pu', r: N(l.r), x: N(l.x), b: N(l.b) };
    if (kind === 'line' && o.unit === 'plate') o.unit = 'pu';
    for (const k of ['r0', 'x0', 'Sr', 'uk', 'ur', 'UrHV', 'UrLV', 'tap', 'shift', 'x0r', 'rating']) if (l[k] !== undefined && l[k] !== '' && l[k] !== null && Number.isFinite(Number(l[k]))) o[k] = Number(l[k]);
    if (['Dyn', 'YNd', 'YNyn'].includes(l.vector)) o.vector = l.vector; if (l.off) o.off = true;
    net.branches.push(o);
  }
  for (const g of Array.isArray(raw.gens) ? raw.gens.slice(0, 2000) : []) {
    if (!g || !id(g.id)) continue; const o = { id: id(g.id), bus: id(g.bus), kind: g.kind === 'feeder' ? 'feeder' : 'gen', P: N(g.P) };
    for (const k of ['Qmin', 'Qmax', 'Sr', 'Ur', 'xd2', 'xd1', 'H', 'cosphi', 'Sk', 'rx', 'z0r']) if (g[k] !== undefined && g[k] !== '' && g[k] !== null && Number.isFinite(Number(g[k]))) o[k] = Number(g[k]);
    net.gens.push(o);
  }
  for (const k of ['relays', 'plant', 'study']) if (raw[k] && typeof raw[k] === 'object') net[k] = JSON.parse(JSON.stringify(raw[k]));
  return net;
}

export function validate(net) {
  const out = [], ids = new Set();
  if (!net.buses.length) { out.push(P('net.empty', 'error')); return out; }
  for (const b of net.buses) { if (ids.has(b.id)) out.push(P('net.dupbus', 'error', { id: b.id })); ids.add(b.id); }
  const seen = new Set();
  for (const l of net.branches) {
    if (seen.has(l.id)) out.push(P('net.dupbranch', 'error', { id: l.id })); seen.add(l.id);
    if (!ids.has(l.from) || !ids.has(l.to)) { out.push(P('net.branchbus', 'error', { id: l.id })); continue; }
    if (l.from === l.to) out.push(P('net.loop', 'error', { id: l.id }));
    if (l.unit === 'plate' ? !(l.Sr > 0 && l.uk > 0) : !(Math.hypot(l.r, l.x) > 0)) out.push(P('net.zeroz', 'error', { id: l.id }));
    const bf = net.buses.find((b) => b.id === l.from);
    if (l.unit === 'ohm' && !(bf && bf.kV > 0)) out.push(P('net.needkv', 'error', { id: l.id }));
  }
  for (const g of net.gens) if (!ids.has(g.bus)) out.push(P('net.genbus', 'error', { id: g.id }));
  const slack = net.buses.filter((b) => b.type === 'slack');
  if (slack.length !== 1) out.push(P(slack.length ? 'net.slackmany' : 'net.slacknone', 'error', { n: slack.length }));
  // islands
  const adj = new Map(net.buses.map((b) => [b.id, []]));
  for (const l of live(net)) if (adj.has(l.from) && adj.has(l.to)) { adj.get(l.from).push(l.to); adj.get(l.to).push(l.from); }
  const start = (slack[0] || net.buses[0]).id, reach = new Set([start]), q = [start];
  while (q.length) for (const n of adj.get(q.pop())) if (!reach.has(n)) { reach.add(n); q.push(n); }
  const cut = net.buses.filter((b) => !reach.has(b.id));
  if (cut.length) out.push(P('net.island', 'error', { n: cut.length, list: cut.slice(0, 8).map((b) => b.id).join(', ') }));
  return out;
}

const busMap = (net) => new Map(net.buses.map((b) => [b.id, b]));
/** A transformer's pu impedance on the system base and its off-nominal ratio on the from side. */
function trafoPu(l, net, bm) {
  const kf = bm.get(l.from).kV, kt = bm.get(l.to).kV;
  if (l.unit !== 'plate') return { r: l.r, x: l.x, tap: N(l.tap, 1) || 1 };
  const k = net.baseMVA / l.Sr, ur = N(l.ur), x = Math.sqrt(Math.max(0, l.uk * l.uk - ur * ur)) / 100 * k;
  const off = kf > 0 && kt > 0 && l.UrHV > 0 && l.UrLV > 0 ? (l.UrHV / kf) / (l.UrLV / kt) : 1, ref = kt > 0 && l.UrLV > 0 ? (l.UrLV / kt) ** 2 : 1;
  return { r: ur / 100 * k * ref, x: x * ref, tap: (N(l.tap, 1) || 1) * off };
}
export function loadFlowSystem(net) {
  const bm = busMap(net), S = net.baseMVA, gen = new Map();
  for (const g of net.gens) { const a = gen.get(g.bus) || { P: 0, Qmin: 0, Qmax: 0, lim: true }; a.P += N(g.P); if (g.Qmin == null || g.Qmax == null) a.lim = false; a.Qmin += N(g.Qmin); a.Qmax += N(g.Qmax); gen.set(g.bus, a); }
  const buses = net.buses.map((b) => { const g = gen.get(b.id), o = { id: b.id, type: b.type, V: b.V || 1, Pd: b.Pd / S, Qd: b.Qd / S, Pg: g ? g.P / S : 0, Gs: b.Gs / S, Bs: b.Bs / S }; if (g && g.lim && b.type === 'pv') { o.Qmin = g.Qmin / S; o.Qmax = g.Qmax / S; } return o; });
  const branches = live(net).map((l) => {
    if (l.kind === 'transformer') { const t = trafoPu(l, net, bm); return { id: l.id, from: l.from, to: l.to, r: t.r, x: t.x, b: 0, tap: t.tap, shift: N(l.shift), rating: l.rating }; }
    const zb = l.unit === 'ohm' ? zBase(bm.get(l.from).kV, S) : 1;
    return { id: l.id, from: l.from, to: l.to, r: l.r / zb, x: l.x / zb, b: l.unit === 'ohm' ? l.b * 1e-6 * zb : l.b, rating: l.rating };
  });
  return { baseMVA: S, buses, branches };
}

export function runLoadFlow(net, opts = {}) {
  const problems = validate(net); if (problems.some((p) => p.severity === 'error')) return { ok: false, problems };
  const sys = loadFlowSystem(net), r = loadFlow(sys, { vMin: opts.vMin ?? 0.95, vMax: opts.vMax ?? 1.05 }), S = net.baseMVA, bm = busMap(net);
  const out = { ok: r.ok, iterations: r.iterations, mismatch: r.mismatch, sys, lf: r, buses: [], branches: [], problems: [...problems], engine: r.problems, switched: r.switched || [] };
  if (!r.ok) { out.problems.push(P('lf.failed', 'error', { code: (r.problems[0] || {}).code || '' })); return out; }
  for (const b of net.buses) { const x = r.buses[b.id]; out.buses.push({ id: b.id, name: b.name, V: x.V, kV: b.kV > 0 ? x.V * b.kV : null, theta: x.theta, P: x.P * S, Q: x.Q * S, Pg: (x.P + b.Pd / S) * S, Qg: (x.Q + b.Qd / S) * S, type: x.type, low: x.V < (opts.vMin ?? 0.95), high: x.V > (opts.vMax ?? 1.05) }); }
  for (const l of live(net)) { const x = r.branches[l.id], kV = bm.get(l.from).kV; out.branches.push({ id: l.id, from: l.from, to: l.to, Pf: x.Pf * S, Qf: x.Qf * S, Pt: x.Pt * S, Qt: x.Qt * S, S: Math.max(x.Sf, x.St), loss: x.loss * S, I: kV > 0 ? x.If * S / (Math.sqrt(3) * kV) : null, loading: l.rating > 0 ? Math.max(x.Sf, x.St) / l.rating : null }); }
  out.slack = { P: r.slack.P * S, Q: r.slack.Q * S }; out.loss = { P: r.loss.P * S, Q: r.loss.Q * S };
  out.load = { P: net.buses.reduce((a, b) => a + b.Pd, 0), Q: net.buses.reduce((a, b) => a + b.Qd, 0) };
  for (const b of out.buses) if (b.low || b.high) out.problems.push(P('lf.voltage', 'warning', { id: b.id, V: b.V.toFixed(3) }));
  for (const l of out.branches) if (l.loading > 1) out.problems.push(P('lf.overload', 'warning', { id: l.id, pct: (l.loading * 100).toFixed(0) }));
  for (const s of out.switched) out.problems.push(P('lf.qlimit', 'info', { id: s.bus }));
  return out;
}

/**
 * The network as shortcircuit.js takes it for a fault at `at`: every voltage level referred to the fault bus through the transformers' rated
 * ratios (as IEC 60909-0 does), sources and transformers with their correction factors. Loads and line charging are left out (IEC 60909-0).
 */
export function faultSystem(net, at, { which = 'max', correct = true, c: cGiven } = {}) {
  const bm = busMap(net), S = net.baseMVA, here = bm.get(at); if (!here) return null;
  const hasKv = net.buses.every((b) => b.kV > 0);
  const base = new Map();   // bus → base kV on the fault bus's scale
  if (hasKv) {
    base.set(at, here.kV); const q = [at];
    while (q.length) { const u = q.shift(); for (const l of live(net)) { if (l.from !== u && l.to !== u) continue; const v = l.from === u ? l.to : l.from; if (base.has(v)) continue;
      let ratio = 1; if (l.kind === 'transformer') { const hv = l.UrHV > 0 ? l.UrHV : bm.get(l.from).kV, lv = l.UrLV > 0 ? l.UrLV : bm.get(l.to).kV; ratio = l.from === u ? lv / hv : hv / lv; }
      base.set(v, base.get(u) * ratio); q.push(v); } }
    for (const b of net.buses) if (!base.has(b.id)) base.set(b.id, b.kV);
  }
  const lvKey = net.lv || 'lv6', cOf = (kV) => (cGiven != null ? cGiven : hasKv ? cFactor(kV, { lv: lvKey, which }) : 1), cmaxOf = (kV) => (hasKv ? cFactor(kV, { lv: lvKey, which: 'max' }) : 1.1);
  const zb = (id) => (hasKv ? base.get(id) ** 2 / S : 1), pu = (z, id) => [z[0] / zb(id), z[1] / zb(id)];
  const buses = net.buses.map((b) => ({ id: b.id, kV: hasKv ? base.get(b.id) : undefined })), branches = [], sources = [], g0 = new Map();
  for (const l of live(net)) {
    if (l.kind === 'transformer') {
      let z1, kt = 1;
      if (l.unit === 'plate' && hasKv) { const hv = l.UrHV > 0 ? l.UrHV : bm.get(l.from).kV, t = transformerZ({ Ur: hv, Sr: l.Sr, uk: l.uk, ur: N(l.ur), cmax: cmaxOf(bm.get(l.to).kV), correct }); kt = t.KT; z1 = [t.Z[0] / zb(l.from), t.Z[1] / zb(l.from)]; }
      else if (l.unit === 'plate') { const k = S / l.Sr, ur = N(l.ur); z1 = [ur / 100 * k, Math.sqrt(Math.max(0, l.uk * l.uk - ur * ur)) / 100 * k]; }
      else { z1 = [l.r, l.x]; if (hasKv) { const k = (bm.get(l.from).kV / base.get(l.from)) ** 2; z1 = [z1[0] * k, z1[1] * k]; } if (correct && l.Sr > 0) { kt = 0.95 * cmaxOf(bm.get(l.to).kV) / (1 + 0.6 * l.x * l.Sr / S); z1 = [z1[0] * kt, z1[1] * kt]; } }
      const z0 = [z1[0], z1[1] * (l.x0r > 0 ? l.x0r : 1)], br = { id: l.id, from: l.from, to: l.to, z1, kt };
      if (l.vector === 'YNyn') br.z0 = z0; else if (l.vector === 'Dyn') g0.set(l.to, [...(g0.get(l.to) || []), z0]); else if (l.vector === 'YNd') g0.set(l.from, [...(g0.get(l.from) || []), z0]);
      branches.push(br);
    } else {
      const k = l.unit === 'ohm' ? 1 / zb(l.from) : hasKv ? (bm.get(l.from).kV / base.get(l.from)) ** 2 : 1;
      const br = { id: l.id, from: l.from, to: l.to, z1: [l.r * k, l.x * k] }; if (l.r0 != null || l.x0 != null) br.z0 = [N(l.r0) * k, N(l.x0) * k];
      branches.push(br);
    }
  }
  for (const g of net.gens) {
    const b = bm.get(g.bus); if (!b) continue; let z, kg = 1;
    if (g.kind === 'feeder') {
      if (!(g.Sk > 0)) continue; const rx = g.rx ?? 0.1;
      if (hasKv) z = pu(feederZ({ Un: b.kV, Sk: g.Sk, c: cmaxOf(b.kV), rx }), g.bus);   // ohms at the feeder's own level, on the base referred to the fault bus
      else { const Z = 1.1 * S / g.Sk, X = Z / Math.sqrt(1 + rx * rx); z = [rx * X, X]; }
    } else {
      if (!(g.xd2 > 0 && g.Sr > 0)) continue;
      if (hasKv) { const t = generatorZ({ Un: b.kV, Ur: g.Ur > 0 ? g.Ur : b.kV, Sr: g.Sr, xd2: g.xd2, cosphi: g.cosphi ?? 0.8, cmax: cmaxOf(b.kV), correct }); kg = t.KG; z = pu(t.Z, g.bus); }
      else z = [0, g.xd2 * S / g.Sr];
    }
    const s = { bus: g.bus, z1: z, id: g.id, kg }; if (g.z0r > 0) s.z0 = [z[0] * g.z0r, z[1] * g.z0r]; sources.push(s);
  }
  for (const [id, list] of g0) { let y = [0, 0]; for (const z of list) { const d = z[0] * z[0] + z[1] * z[1]; y = [y[0] + z[0] / d, y[1] - z[1] / d]; } const d = y[0] * y[0] + y[1] * y[1]; buses.find((b) => b.id === id).g0 = [y[0] / d, -y[1] / d]; }
  if (g0.size || branches.some((x) => x.z0) || sources.some((x) => x.z0)) for (const b of buses) if (!b.g0) b.g0 = [1e9, 0];   // a bus with no zero-sequence path stays solvable and reads as "no earth fault current"
  const meshed = !(sources.length === 1 && branches.length === net.buses.length - 1);
  return { sys: { baseMVA: S, buses, branches, sources }, c: cOf(here.kV), base, meshed, hasKv };
}

/** IEC 60909 fault table: every listed bus and fault type. rows = [{ bus, type, Ik (kA or pu), ip, Ib, Ith, Sk, kappa, rx, c }] */
export function runFaults(net, { buses, types = ['3ph'], which = 'max', Tk = 1, correct = true, c } = {}) {
  const problems = validate(net).filter((p) => p.code !== 'net.slacknone' && p.code !== 'net.slackmany'); if (problems.some((p) => p.severity === 'error')) return { ok: false, problems, rows: [] };
  const rows = []; let any = false;
  for (const b of net.buses) {
    if (buses && !buses.includes(b.id)) continue;
    const fs = faultSystem(net, b.id, { which, correct, c }); if (!fs.sys.sources.length) { problems.push(P('sc.nosource', 'error')); return { ok: false, problems, rows }; }
    let zb; try { zb = buildZbus(fs.sys); } catch { zb = null; }
    if (!zb || !zb.Z1) { problems.push(P('sc.singular', 'error', { id: b.id })); continue; }
    for (const type of types) {
      const r = iecFault(fs.sys, zb, { type, at: b.id, c: fs.c, meshed: fs.meshed, Tk, f: net.hz });
      if (!r.ok) { rows.push({ bus: b.id, type, none: true }); continue; }
      any = true;
      rows.push({ bus: b.id, type, pu: !fs.hasKv, Ik: fs.hasKv ? r.Ik2 : r.Ik_pu, ip: fs.hasKv ? r.ip : r.ipPu, Ib: fs.hasKv ? r.Ib : r.Ik_pu, Ith: fs.hasKv ? r.Ith : r.Ik_pu * Math.sqrt(r.m + 1), Sk: fs.hasKv ? r.Sk : r.Ik_pu * net.baseMVA, kappa: r.kappa, rx: r.rx, c: fs.c, meshed: fs.meshed, Zk: r.Zk, zbOhm: fs.hasKv ? b.kV * b.kV / net.baseMVA : null, phases: [r.pu.Ia, r.pu.Ib, r.pu.Ic].map((v) => Math.hypot(v[0], v[1])) });
    }
  }
  return { ok: any, rows, problems };
}

export function machinesOf(net) {
  const S = net.baseMVA;
  return net.gens.map((g) => (g.kind === 'feeder'
    ? { id: g.id, bus: g.bus, infinite: true, xd1: g.Sk > 0 ? S / g.Sk : 1e-4 }
    : { id: g.id, bus: g.bus, H: N(g.H) * N(g.Sr) / S, xd1: N(g.xd1) * S / (N(g.Sr) || S) }));
}
export function runStability(net, { fault, tEnd = 3, dt = 0.005, cct = false } = {}) {
  const lfr = runLoadFlow(net); if (!lfr.ok) return { ok: false, problems: lfr.problems };
  const machines = machinesOf(net), missing = net.gens.filter((g) => g.kind !== 'feeder' && !(g.H > 0 && g.xd1 > 0 && g.Sr > 0));
  if (missing.length) return { ok: false, problems: [P('stab.data', 'error', { list: missing.slice(0, 8).map((g) => g.id).join(', ') })] };
  if (machines.length < 2) return { ok: false, problems: [P('stab.two', 'error')] };
  const opts = { machines, f: net.hz, fault, tEnd, dt }, r = transientStability(lfr.sys, lfr.lf, opts);
  if (!r.ok) return { ok: false, problems: [P('stab.failed', 'error', { code: (r.problems[0] || {}).code || '' })], engine: r.problems };
  const out = { ok: true, ...r, problems: r.stable ? [] : [P('stab.lost', 'warning', { t: r.tLost.toFixed(2) })] };
  if (cct && fault) { const c = criticalClearingTime(lfr.sys, lfr.lf, { ...opts, tEnd: Math.max(tEnd, 3) }, { hi: 2, tol: 1e-3 }); out.cct = c.ok ? c.cct : undefined; out.cctNone = c.ok && c.cct === null; }
  return out;
}

export function netFromCdf(c, name) {
  const net = emptyNet(name || c.title.replace(/\s+/g, ' ').trim()), S = c.baseMVA; net.baseMVA = S;
  for (const b of c.sys.buses) net.buses.push({ id: b.id, name: (c.names[b.id] || '').replace(/\s+/g, ' '), kV: c.kV[b.id] > 0 ? c.kV[b.id] : 0, type: b.type, V: b.V || 1, Pd: b.Pd * S, Qd: b.Qd * S, Gs: (b.Gs || 0) * S, Bs: (b.Bs || 0) * S });
  for (const l of c.sys.branches) { const o = { id: l.id, kind: l.tap ? 'transformer' : 'line', from: l.from, to: l.to, unit: 'pu', r: l.r, x: l.x, b: l.b || 0 }; if (l.tap) o.tap = l.tap; if (l.shift) o.shift = l.shift; if (l.rating) o.rating = l.rating; net.branches.push(o); }
  for (const b of c.sys.buses) if (b.type !== 'pq') { const g = { id: 'G' + b.id, bus: b.id, kind: 'gen', P: b.Pg * S }; if (b.Qmax != null) { g.Qmax = b.Qmax * S; g.Qmin = b.Qmin * S; } net.gens.push(g); }
  return net;
}
export const netFromCdfText = (text, name) => { const c = readCdf(text); return c.ok ? { ok: true, net: netFromCdf(c, name), published: c.published } : { ok: false, error: c.error }; };

/**
 * The networks the panel offers. "ieee14" is the published test case; its machine data (Sr, x"d, x'd, H) is NOT part of the case: the
 * figures here are round example values so that the short-circuit and stability tabs have something to run, and the panel says so.
 * "feeder" is the network of the worked example of IEC TR 60909-4:2000 clause 3 as far as a public source reproduces it (docs/0.12-sessions/electro-grids.md).
 */
export const EXAMPLES = {
  // `tr(key, English)` words the example's names (the panel passes t); the default keeps English for Node and the tests.
  ieee14(tr = (k, d) => d) { const net = netFromCdf(ieee14(), tr('gridstudy.example.ieee14', 'IEEE 14-bus test case')); // i18n-ignore: English fallback of the key
    net.gens.forEach((g, i) => { Object.assign(g, [{ Sr: 600, xd2: 0.2, xd1: 0.3, H: 5 }, { Sr: 100, xd2: 0.2, xd1: 0.3, H: 4 }, { Sr: 100, xd2: 0.2, xd1: 0.3, H: 3 }, { Sr: 50, xd2: 0.2, xd1: 0.3, H: 3 }, { Sr: 50, xd2: 0.2, xd1: 0.3, H: 3 }][i] || {}); }); net.example = 'ieee14'; return net; },
  feeder(tr = (k, d) => d) {
    // i18n-ignore-start: the English argument of tr() is the fallback of the key before it
    const net = emptyNet(tr('gridstudy.example.feeder', 'Feeder, transformer and cable')); net.baseMVA = 1;
    net.buses.push({ id: 'Q', name: tr('gridstudy.example.feeder.bus.q', 'Network 20 kV'), kV: 20, type: 'slack', V: 1, Pd: 0, Qd: 0, Gs: 0, Bs: 0 }, { id: 'T', name: tr('gridstudy.example.feeder.bus.t', 'Transformer 400 V'), kV: 0.4, type: 'pq', V: 1, Pd: 0, Qd: 0, Gs: 0, Bs: 0 }, { id: 'F1', name: tr('gridstudy.example.feeder.bus.f1', 'Board F1'), kV: 0.4, type: 'pq', V: 1, Pd: 0.3, Qd: 0.1, Gs: 0, Bs: 0 });
    net.branches.push({ id: 'T1', kind: 'transformer', from: 'Q', to: 'T', unit: 'plate', r: 0, x: 0, b: 0, Sr: 0.63, uk: 4, ur: 6.5 / 630 * 100, UrHV: 20, UrLV: 0.41, vector: 'Dyn', rating: 0.63 }, { id: 'L1', kind: 'line', from: 'T', to: 'F1', unit: 'ohm', r: 0.077 * 0.01 / 2, x: 0.079 * 0.01 / 2, b: 0 });
    net.gens.push({ id: 'Q1', bus: 'Q', kind: 'feeder', P: 0, Sk: Math.sqrt(3) * 20 * 10, rx: 0.1 });
    // i18n-ignore-end
    net.example = 'feeder'; return net;
  },
};
