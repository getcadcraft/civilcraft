/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: DOM-free engine; problem and note codes are words in the host's strings (wn.* keys) */
/**
 * surge.js — water hammer and surge by the method of characteristics (0.12 WN.10). DOM-free; the only imports are inside this folder.
 * The initial steady state is the HOST's solver (configure(), CivilCraft's water.js `solve`): the same network, the same pipes, pumps and
 * check valves, so the transient starts exactly where the steady run ends. Our own code from the published maths (Joukowsky 1900;
 * Allievi 1902; Korteweg 1878; the characteristic method of Streeter and Wylie, "Hydraulic Transients" 1967 and "Fluid Transients" 1978;
 * the discrete vapour cavity model of Streeter 1969); no program code was read or copied.
 *
 *   surge(water, units, cfg) → result            cfg: { duration s, mult, levels, pumpOn, segments (default 5), dt, maxCells, friction 'steady' | 'none',
 *       waveSpeed (project length / s, every pipe), material, pipes: { id: { a, material, wall (project dia units), E (Pa) } },
 *       events: [ { type: 'valve', node | pipe, end 'a' | 'b', curve [[t, τ]…] | closeTime, at, k }   a valve closing (τ is the effective flow-area ratio, 1 = open)
 *                 { type: 'pumpTrip', pump, at, inertia (kg·m², or lb·ft² in 'ft' projects), rpm, eff }
 *                 { type: 'pumpStart', pump, at, ramp (s), rpm }
 *                 { type: 'demand', node, to (× the steady demand), at, over (s) } ],
 *       devices: [ { type: 'tank' | 'chamber' | 'airvalve' | 'relief', node, … see surge-devices.js and parseSurge in surge-text.js } ],
 *       series: [node ids], pvap, patm (kPa absolute), cavitation (default true), rating (project pressure: flagged when a node exceeds it) }
 *   waveSpeed(spec) → a (m/s) by the Korteweg–Joukowsky formula        joukowsky(a, dV) = a·dV/g        MATERIALS
 *
 * Model and limits (every one is printed with the result, `notes`): quasi-steady friction (the steady Hazen–Williams gradient of the host solution,
 * no unsteady friction); no pipe–structure interaction; tanks and reservoirs hold their head; demands are fixed flows unless a valve event
 * or a demand event changes them; the pipe between two nodes is straight (no high point between them); a pump works in its normal zone with a
 * check valve (flow never reverses through it; no energy-dissipation or turbine zone) at a constant efficiency; the check valve is ideal (it
 * closes at zero flow, slam is not modelled); a pressure-reducing valve is a fixed loss at the steady flow. Vapour pressure: discrete vapour
 * cavities at pipe grid points and plain junctions (column separation as the usual first-order model, which exaggerates the spikes that follow a
 * collapse); at nodes with a pump, valve or device the head is only flagged when it falls to vapour pressure.
 * A calculation aid: an engineer checks every result.
 */
import { hydraulics, num, pos, problem, si } from './util.js';
import { surgeTank, airChamber, airValve, reliefValve, outletValve, orifice, clampn } from './surge-devices.js';

export const G = 9.80665, RHO = 998.2, K_WATER = 2.2e9, PATM = 101325, PVAP = 2340;
export const MAX_STEPS = 400000;
/** Loss coefficients (on the pipe velocity head) of a fully open gate valve and a swing check valve: the figures of lib/process/hydraulics.js K_FITTINGS (gate_open, check_swing), mirrored here because this folder imports nothing outside itself; bin/test-waternet-surge.mjs fails if they drift apart. */
export const K_VALVE_OPEN = 0.2, K_CHECK_OPEN = 2.0;
/** Starting values for the Korteweg formula: E (Pa), Poisson ratio, and D/e (diameter over wall) when no wall is typed. Typical figures, not from a standard: type your own. */
export const MATERIALS = {
  steel: { E: 200e9, nu: 0.3, dOverE: 80 }, ductile: { E: 170e9, nu: 0.28, dOverE: 60 }, cast: { E: 100e9, nu: 0.25, dOverE: 25 },
  pvc: { E: 3e9, nu: 0.4, dOverE: 21 }, hdpe: { E: 0.8e9, nu: 0.45, dOverE: 17 }, concrete: { E: 25e9, nu: 0.15, dOverE: 10 },
  ac: { E: 24e9, nu: 0.3, dOverE: 10 }, grp: { E: 20e9, nu: 0.3, dOverE: 50 }, rigid: { E: Infinity, nu: 0.3, dOverE: 1 },
};
/** Wave speed (m/s), Korteweg: a = sqrt( (K/ρ) / (1 + (K·D/(E·e))·c1) ); c1 = 1 − ν² (anchored along the pipe), 1 − ν²/2 (anchored at the upper end), 1 (expansion joints). */
export function waveSpeed({ material = 'ductile', E, wall, d, nu, anchor = 'all', a, K = K_WATER, rho = RHO } = {}) {
  if (pos(a)) return a;
  const m = MATERIALS[material] || MATERIALS.ductile;
  const Em = pos(E, m.E), v = num(nu, m.nu), D = pos(d, 0.3), e = pos(wall, D / m.dOverE);
  const c1 = anchor === 'upper' ? 1 - v * v / 2 : anchor === 'joints' ? 1 : 1 - v * v;
  return Math.sqrt((K / rho) / (1 + (Number.isFinite(Em) ? (K * D) / (Em * e) * c1 : 0)));
}
export const joukowsky = (a, dV) => a * dV / G;   // head rise (m) for an instantaneous change in velocity dV (m/s)

const curveFn = (pts) => {
  const c = (pts || []).map((r) => [Number(r[0]), Number(r[1])]).filter((r) => Number.isFinite(r[0]) && Number.isFinite(r[1])).sort((x, y) => x[0] - y[0]);
  if (!c.length) return () => 1;
  return (t) => {
    if (t <= c[0][0]) return c[0][1];
    for (let i = 1; i < c.length; i++) if (t <= c[i][0]) { const [t0, v0] = c[i - 1], [t1, v1] = c[i]; return t1 > t0 ? v0 + (v1 - v0) * (t - t0) / (t1 - t0) : v1; }
    return c[c.length - 1][1];
  };
};
const solveDense = (A, b, n) => {   // Gaussian elimination, partial pivoting; A is n×n rows, b length n
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (Math.abs(A[p][i]) < 1e-300) return null;
    if (p !== i) { [A[p], A[i]] = [A[i], A[p]]; [b[p], b[i]] = [b[i], b[p]]; }
    for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; if (f) { for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i]; }
  return x;
};

export function surge(water, units, cfg = {}) {
  const host = hydraulics(), K = si(units), lenF = K.len, diaF = K.dia, qF = K.q;
  const SI_AREA = lenF * lenF, SI_VOL = lenF * lenF * lenF;
  const pHeadM = (p) => (units === 'm' ? p / 9.80665 : p / 0.433527 * 0.3048);   // project pressure → metres of head
  const headToP = (hm) => (units === 'm' ? hm * 9.80665 : hm / 0.3048 * 0.433527);   // metres of head → project pressure
  const notes = [], problems = [];
  const events = Array.isArray(cfg.events) ? cfg.events : [], devSpecs = Array.isArray(cfg.devices) ? cfg.devices : [];
  const patm = (pos(cfg.patm, PATM / 1000)) * 1000, pvap = (num(cfg.pvap, PVAP / 1000)) * 1000;
  const Hatm = patm / (RHO * G), hvg = (pvap - patm) / (RHO * G);   // atmospheric head; the lowest gauge head water can hold (negative, m)
  const cavOn = cfg.cavitation !== false, fricOn = cfg.friction !== 'none';
  const W = host.cleanWater ? host.cleanWater(water, units) : water;

  // ---- the initial steady state is the host's
  const pumpOn = { ...(cfg.pumpOn || {}) };
  for (const e of events) if (e.type === 'pumpStart') pumpOn[e.pump] = false;
  const closedPipes = new Set();
  for (const e of events) if (e.type === 'valve' && e.pipe) { const f = curveFn(e.curve || (e.closeTime ? [[e.at || 0, 1], [(e.at || 0) + e.closeTime, 0]] : null)); if (f(0) < 1e-6) closedPipes.add(String(e.pipe)); }
  if (closedPipes.size) throw problem('valve_starts_closed', { id: [...closedPipes][0] });
  const w0 = W;
  const init = host.solve(w0, units, { mult: cfg.mult ?? 1, levels: cfg.levels, pumpOn });
  if (!init || init.ok === false) throw problem('no_steady_state');

  // ---- nodes (real ones first; virtual ones are added next to a valve or a check valve)
  const nid = new Map(), nodes = [];
  const addNode = (o) => { nodes.push(o); return nodes.length - 1; };
  for (const n of W.nodes) {
    const r = init.nodes.get(n.id);
    if (!r) continue;
    const z = (n.z == null ? 0 : n.z) * lenF;
    nid.set(n.id, addNode({ id: n.id, kind: n.kind, z, H0: r.head * lenF, d0: n.kind === 'junction' ? (r.demand || 0) * qF : 0, fixed: n.kind !== 'junction', real: true, ends: [], links: [], devs: [], vc: 0, dmult: null, cavMax: 0, vap: 0 }));
  }
  const nodeOf = (id) => { const i = nid.get(String(id)); if (i == null) throw problem('unknown_node', { id }); return i; };

  // ---- pipes, pumps, links
  const pipes = [], links = [], pumps = [];
  const cfgPipe = cfg.pipes || {};
  const valveEv = events.filter((e) => e.type === 'valve');
  for (const p of W.pipes) {
    if (p.kind === 'pump') {
      const a = nid.get(p.a), b = nid.get(p.b), r = init.pipes.get(p.id);
      if (a == null || b == null) continue;
      const pc = host.pumpCurve ? host.pumpCurve((p.curve || []).map(([q, h]) => [q * qF, h * lenF])) : null;
      if (!pc) { problems.push({ code: 'pumpcurve', id: p.id }); continue; }
      const trip = events.find((e) => e.type === 'pumpTrip' && String(e.pump) === p.id), start = events.find((e) => e.type === 'pumpStart' && String(e.pump) === p.id);
      const ev = trip || start || {};
      const inertia = num(ev.inertia, null);
      if (trip && !(inertia > 0)) throw problem('no_inertia', { id: p.id });
      const L = { type: 'pump', up: a, dn: b, id: p.id, pc, Q: 0, alpha: 0, alphaUsed: 0, alphaPrev: 0, fOld: 0, mode: 'off', eff: pos(ev.eff, 0.75), I: inertia ? inertia * (units === 'ft' ? 0.0421401 : 1) : 0, w0: (pos(ev.rpm, 1450) * 2 * Math.PI) / 60, tTrip: trip ? Number(trip.at) || 0 : Infinity, tStart: start ? Number(start.at) || 0 : Infinity, ramp: pos(start?.ramp, 10), Q0: (r?.q || 0) * qF };
      L.on0 = r && (r.status === 'open') && L.Q0 > 0 && pumpOn[p.id] !== false;
      L.mode = L.on0 ? 'on' : 'off'; L.alpha = L.on0 ? 1 : 0; L.alphaPrev = L.alpha; L.Q = L.on0 ? L.Q0 : 0;
      L.Hr0 = nodes[b].H0 - nodes[a].H0;
      links.push(L); pumps.push(L); nodes[a].links.push(L); nodes[b].links.push(L);
      continue;
    }
    if (p.kind === 'prv') {
      const a = nid.get(p.a), b = nid.get(p.b), r = init.pipes.get(p.id);
      if (a == null || b == null || !r) continue;
      const Q0 = r.q * qF, dh = nodes[a].H0 - nodes[b].H0;
      if (Math.abs(Q0) > 1e-9 && dh * Math.sign(Q0) > 1e-6) { const L = { type: 'prvloss', up: Q0 > 0 ? a : b, dn: Q0 > 0 ? b : a, id: p.id, Kc: Math.abs(Q0) * Math.sqrt(Math.abs(dh) + 1e-6) / Math.abs(dh), Q: Q0 }; links.push(L); nodes[L.up].links.push(L); nodes[L.dn].links.push(L); notes.push('prv_fixed'); }
      continue;
    }
    if (p.kind !== 'pipe' || p.status === 'closed') continue;
    const a = nid.get(p.a), b = nid.get(p.b), r = init.pipes.get(p.id);
    if (a == null || b == null || !r) continue;
    const L = (p.length ?? 0) * lenF || 0, d = (p.d || 0) * diaF;
    if (!(L > 0) || !(d > 0)) { problems.push({ code: 'nolength', id: p.id }); continue; }
    const spec = cfgPipe[p.id] || {};
    const aTyped = pos(spec.a) ? spec.a * lenF : pos(cfg.waveSpeed) ? cfg.waveSpeed * lenF : null;
    const wave = waveSpeed({ material: spec.material || cfg.material, E: spec.E || cfg.E, wall: spec.wall ? spec.wall * diaF : null, d, nu: spec.nu, anchor: spec.anchor || cfg.anchor, a: aTyped });
    pipes.push({ id: p.id, a, b, L, d, A: Math.PI * d * d / 4, c: p.c || W.settings.c || 130, wave, typed: !!aTyped, Q0: r.q * qF, check: !!p.check, src: p });
  }
  if (!pipes.length) throw problem('no_pipes');

  // ---- grid: one time step for all; each pipe gets a whole number of segments (its wave speed is adjusted to fit)
  const segs = Math.max(1, Math.round(num(cfg.segments, 5)));
  let dt = pos(cfg.dt);
  if (!dt) dt = Math.min(...pipes.map((p) => p.L / p.wave)) / segs;
  const maxCells = num(cfg.maxCells, 30000);
  let cells = pipes.reduce((s, p) => s + p.L / (p.wave * dt), 0);
  if (cells > maxCells) { dt *= cells / maxCells; notes.push('dt_raised'); }
  const dur = pos(cfg.duration) || 10 * Math.max(...pipes.map((p) => 2 * p.L / p.wave));
  const steps = Math.ceil(dur / dt - 1e-9);
  if (steps > MAX_STEPS) throw problem('too_many_steps', { steps });
  let worstAdj = 0;
  for (const p of pipes) {
    p.N = Math.max(1, Math.round(p.L / (p.wave * dt)));
    p.cw = p.L / (p.N * dt); p.adj = p.cw / p.wave - 1; worstAdj = Math.max(worstAdj, Math.abs(p.adj));
    p.dx = p.L / p.N; p.B = p.cw / (G * p.A);
  }
  if (worstAdj > 0.15) notes.push('wave_adjust');

  // ---- initial state, end links
  const ones = (n, v) => { const x = new Float64Array(n); if (v) x.fill(v); return x; };
  const chainFor = (p, end) => {
    const items = [];
    const ev = valveEv.find((e) => String(e.pipe) === p.id && (e.end || 'b') === end);
    if (ev) { const T = ev.curve || (ev.closeTime ? [[ev.at || 0, 1], [(ev.at || 0) + ev.closeTime, 0]] : [[0, 1]]); items.push({ type: 'valve', tau: curveFn(T), k: pos(ev.k, K_VALVE_OPEN) }); }
    if (end === 'b' && p.check) items.push({ type: 'check', tau: null, k: K_CHECK_OPEN });
    return items;
  };
  for (const p of pipes) {
    const Q0 = p.Q0, sg = Math.sign(Q0) || 1;
    p.heads = { a: nodes[p.a].H0, b: nodes[p.b].H0 };
    const chainA = chainFor(p, 'a'), chainB = chainFor(p, 'b');
    const all = [...chainA, ...chainB];
    for (const it of all) { const dh0 = it.k * (Q0 / p.A) ** 2 / (2 * G); it.dh0 = dh0 * sg; }
    let tot = all.reduce((s, it) => s + it.dh0, 0);
    const gross = nodes[p.a].H0 - nodes[p.b].H0;
    if (Math.abs(Q0) > 1e-9 && tot * sg > 0.8 * Math.abs(gross) * (gross * sg > 0 ? 1 : 0)) {
      const f = gross * sg > 0 ? 0.8 * Math.abs(gross) / (tot * sg) : 0;
      for (const it of all) { it.k = Math.max(it.k * f, 1e-3); it.dh0 = it.k * (Q0 / p.A) ** 2 / (2 * G) * sg; } tot = all.reduce((q, it) => q + it.dh0, 0); notes.push('valve_k_reduced');
    }
    const mkChain = (items, end) => {
      let cur = end === 'a' ? p.a : p.b;   // real node; virtual nodes go outward from the pipe end
      const seq = [cur];
      let H = nodes[cur].H0;
      // heads of the virtual nodes: from the real node toward the pipe end
      const heads = [];
      for (let k = items.length - 1; k >= 0; k--) heads.unshift(0);
      let hh = nodes[cur].H0;
      for (let k = items.length - 1; k >= 0; k--) { hh += (end === 'b' ? 1 : -1) * items[k].dh0; heads[k] = hh; }
      // virtual nodes v0 (pipe side) … vn-1; sequence from pipe end to the real node
      const vseq = items.map((_, k) => addNode({ id: '·' + p.id + end + k, kind: 'virtual', z: nodes[cur].z, H0: heads[k], d0: 0, fixed: false, real: false, ends: [], links: [], devs: [], vc: 0, cavMax: 0, vap: 0 }));
      const full = [...vseq, cur];   // pipe end … real node
      items.forEach((it, k) => {
        const upDn = end === 'b' ? [full[k], full[k + 1]] : [full[k + 1], full[k]];
        const Kc = Math.abs(Q0) > 1e-9 && Math.abs(it.dh0) > 1e-9 ? Math.abs(Q0) * Math.sqrt(Math.abs(it.dh0) + 1e-6) / Math.abs(it.dh0) : p.A * Math.sqrt(2 * G / it.k);
        const L = { type: it.type, up: upDn[0], dn: upDn[1], id: p.id, Kc, tau: it.tau, Q: Q0 };
        links.push(L); nodes[L.up].links.push(L); nodes[L.dn].links.push(L);
      });
      return full[0];   // the pipe's end node
    };
    p.endA = mkChain(chainA, 'a'); p.endB = mkChain(chainB, 'b');
    p.heads.a = nodes[p.endA].H0 !== nodes[p.a].H0 ? nodes[p.endA].H0 : nodes[p.a].H0;
    p.heads.b = nodes[p.endB].H0;
    if (p.endA === p.a) p.heads.a = nodes[p.a].H0;
    if (p.endB === p.b) p.heads.b = nodes[p.b].H0;
    // friction: the steady gradient of the host solution, valve losses taken out (minor losses stay in the pipe)
    const hf = (p.heads.a - p.heads.b);
    const hw = 10.67 / (Math.pow(p.c, 1.852) * Math.pow(p.d, 4.871));
    p.kL = !fricOn ? 0 : (Math.abs(Q0) > 1e-7 && hf * sg > 1e-9 ? hf * sg / (p.L * Math.pow(Math.abs(Q0), 1.852)) : hw);
    p.ks = p.kL * p.dx;
    const n1 = p.N + 1;
    p.H = new Float64Array(n1); p.Hn = new Float64Array(n1); p.Qu = ones(n1, Q0); p.Qd = ones(n1, Q0); p.Qun = new Float64Array(n1); p.Qdn = new Float64Array(n1);
    p.Cp = new Float64Array(n1); p.Cm = new Float64Array(n1); p.Vc = new Float64Array(n1); p.qmx = p.Q0; p.qmn = p.Q0; p.qbmn = p.Q0; p.mx = new Float64Array(n1); p.mn = new Float64Array(n1); p.zs = new Float64Array(n1); p.vapAt = new Float64Array(n1);
    const za = nodes[p.a].z, zb = nodes[p.b].z;
    for (let i = 0; i <= p.N; i++) { p.H[i] = p.heads.a + (p.heads.b - p.heads.a) * i / p.N; p.zs[i] = za + (zb - za) * i / p.N; p.mx[i] = p.H[i]; p.mn[i] = p.H[i]; }
    nodes[p.endA].ends.push({ p, end: 0 }); nodes[p.endB].ends.push({ p, end: 1 });
  }

  // ---- demand events, outlet valves, devices
  for (const e of events) {
    if (e.type === 'demand') {
      const i = nodeOf(e.node), n = nodes[i];
      if (n.kind !== 'junction') throw problem('bad_demand_node', { id: e.node });
      const at = Number(e.at) || 0, over = Math.max(0, Number(e.over) || 0), to = num(e.to, 0);
      n.dmult = (t) => (t <= at ? 1 : over <= 0 || t >= at + over ? to : 1 + (to - 1) * (t - at) / over);
    }
  }
  const devs = [];
  for (const e of valveEv) {
    if (!e.node) continue;
    const i = nodeOf(e.node), n = nodes[i];
    if (n.kind !== 'junction' || !(n.d0 > 0)) throw problem('bad_outlet_node', { id: e.node });
    const T = curveFn(e.curve || (e.closeTime ? [[e.at || 0, 1], [(e.at || 0) + e.closeTime, 0]] : [[0, 1]]));
    const tau0 = T(0); if (!(tau0 > 0)) throw problem('bad_outlet_node', { id: e.node });
    const dev = outletValve({ Q0: n.d0 / tau0, tau: T, hout: pHeadM(num(e.outletPressure, 0)) }, { node: i, H0: n.H0, z: n.z });
    if (!(dev.x0 > 0)) throw problem('bad_outlet_node', { id: e.node });
    n.dOutlet = n.d0; n.d0 = 0; n.devs.push(dev); devs.push(dev);
  }
  for (const s of devSpecs) {
    const i = nodeOf(s.node), n = nodes[i];
    const c = { node: i, H0: n.H0, z: n.z, Hatm, patm, rho: RHO };
    let dev;
    if (s.type === 'tank') {
      const orf = pos(s.orifice), area = pos(s.area);
      if (!orf || !area) throw problem('bad_device', { type: 'tank', node: s.node });
      dev = surgeTank({ area: area * SI_AREA, cdA: pos(s.cd, 0.7) * Math.PI * (orf * diaF) ** 2 / 4, oneWay: !!s.oneWay, top: s.top != null ? s.top * lenF : n.H0 + 1000, bottom: s.bottom != null ? s.bottom * lenF : n.z }, c);
      if (dev.state.Ht < (s.bottom != null ? s.bottom * lenF : n.z) - 1e-9) throw problem('tank_below_bottom', { node: s.node });
    } else if (s.type === 'chamber') {
      const orf = pos(s.orifice), V0 = pos(s.volume);
      if (!orf || !V0) throw problem('bad_device', { type: 'chamber', node: s.node });
      const elev = s.elev != null ? s.elev * lenF : n.z, a0 = Math.PI * (orf * diaF) ** 2 / 4;
      dev = airChamber({ V0: V0 * SI_VOL, total: pos(s.total, V0 * 2) * SI_VOL, m: pos(s.gamma, 1.2), cdAin: pos(s.cdIn, 0.7) * a0, cdAout: pos(s.cdOut, 0.7) * a0, elev }, c);
      if (!(n.H0 - elev + Hatm > 0)) throw problem('bad_device', { type: 'chamber', node: s.node });
    } else if (s.type === 'airvalve') {
      const di = pos(s.inflow), dout = pos(s.outflow, s.inflow);
      if (!di) throw problem('bad_device', { type: 'airvalve', node: s.node });
      const cd = pos(s.cd, 0.6);
      dev = airValve({ cdAin: cd * Math.PI * (di * diaF) ** 2 / 4, cdAout: cd * Math.PI * (dout * diaF) ** 2 / 4, m: pos(s.gamma, 1.2) }, c);
    } else if (s.type === 'relief') {
      const dd = pos(s.diameter);
      if (!dd) throw problem('bad_device', { type: 'relief', node: s.node });
      dev = reliefValve({ set: pHeadM(num(s.set, 0)), cdA: pos(s.cd, 0.6) * Math.PI * (dd * diaF) ** 2 / 4, openTime: num(s.openTime, 0), closeTime: num(s.closeTime, 0) }, c);
    } else throw problem('bad_device', { type: s.type });
    n.devs.push(dev); devs.push(dev);
  }

  // ---- components of nodes joined by links (the only places where the nodes are coupled)
  const par = nodes.map((_, i) => i), find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  for (const L of links) if (!nodes[L.up].fixed && !nodes[L.dn].fixed) par[find(L.up)] = find(L.dn);
  const compMap = new Map();
  nodes.forEach((n, i) => { n.plain = !n.fixed && !n.links.length && !n.devs.length; if (!n.fixed && !n.plain) { const r = find(i); if (!compMap.has(r)) compMap.set(r, { nodes: [], links: new Set() }); compMap.get(r).nodes.push(i); } });
  for (const L of links) { const r = !nodes[L.up].fixed ? find(L.up) : !nodes[L.dn].fixed ? find(L.dn) : -1; if (r >= 0 && compMap.has(r)) compMap.get(r).links.add(L); }
  const comps = [...compMap.values()].map((c) => ({ nodes: c.nodes, links: [...c.links] }));

  // ---- state arrays
  const nN = nodes.length;
  const Hc = new Float64Array(nN), Gn = new Float64Array(nN), Sn = new Float64Array(nN);
  nodes.forEach((n, i) => { Hc[i] = n.H0; n.mx = n.H0; n.mn = n.H0; n.tMax = 0; n.tMin = 0; });
  let t = 0;
  const Qref = Math.max(1e-6, ...pipes.map((p) => Math.abs(p.Q0)));
  const demandAt = (n) => (n.dmult ? n.d0 * n.dmult(t) : n.d0);
  const linkQ = (L, Hup, Hdn) => {
    if (L.type === 'pump') {
      const al = L.alphaUsed; if (al <= 1e-6) return 0;
      const x = (L.pc.h0 - (Hdn - Hup) / (al * al)) / L.pc.r;
      return x > 0 ? al * Math.pow(x, 1 / L.pc.n) : 0;
    }
    const dh = Hup - Hdn;
    if (L.type === 'check') return dh > 0 ? orifice(L.Kc, dh) : 0;
    const tau = L.tau ? L.tau(t) : 1;
    if (tau <= 0) return 0;
    return orifice(L.Kc * tau, dh);
  };
  const resid = (i, dtl) => {
    const n = nodes[i];
    let r = Sn[i] - Gn[i] * Hc[i] - demandAt(n);
    for (const d of n.devs) r -= d.out(Hc[i], dtl);
    for (const L of n.links) { const q = linkQ(L, Hc[L.up], Hc[L.dn]); r += L.dn === i ? q : 0; r -= L.up === i ? q : 0; }
    return r;
  };
  const tol = 1e-11 + 1e-10 * Qref;
  const solveComp = (c) => {
    const U = c.nodes, n = U.length, x = new Float64Array(n);
    const F = (xv) => { for (let k = 0; k < n; k++) Hc[U[k]] = xv[k]; const r = new Array(n); for (let k = 0; k < n; k++) r[k] = resid(U[k], dt); return r; };
    const nrm = (r) => { let m = 0; for (const v of r) m = Math.max(m, Math.abs(v)); return m; };
    for (let k = 0; k < n; k++) x[k] = Hc[U[k]];
    let ok = false;
    for (let it = 0; it < 60; it++) {
      const r = F(x), nr = nrm(r);
      if (nr < tol) { ok = true; break; }
      const J = []; for (let k = 0; k < n; k++) J.push(new Array(n).fill(0));
      for (let j = 0; j < n; j++) { const hh = 1e-6 * (1 + Math.abs(x[j])), xs = x[j]; x[j] = xs + hh; const r2 = F(x); x[j] = xs; for (let k = 0; k < n; k++) J[k][j] = (r2[k] - r[k]) / hh; }
      const dx = solveDense(J, r.map((v) => -v), n);
      if (!dx) break;
      let lam = 1, done = false;
      while (lam > 1e-4) { const xt = Array.from(x, (v, k) => v + lam * dx[k]); const rt = F(xt); if (nrm(rt) < nr * (1 - 1e-4 * lam) || nrm(rt) < tol) { for (let k = 0; k < n; k++) x[k] = xt[k]; done = true; break; } lam /= 2; }
      if (!done) break;
    }
    if (ok) { F(x); return true; }
    // fallback: node-by-node bisection sweeps (the system is monotone)
    for (let k = 0; k < n; k++) Hc[U[k]] = x[k];
    for (let sw = 0; sw < 400; sw++) {
      let ch = 0;
      for (let k = 0; k < n; k++) {
        const i = U[k], h0 = Hc[i];
        const f = (h) => { Hc[i] = h; return resid(i, dt); };
        let lo = h0 - 1, hi = h0 + 1, g = 0;
        while (f(lo) < 0 && g++ < 60) lo -= (h0 - lo);
        while (f(hi) > 0 && g++ < 120) hi += (hi - h0);
        for (let q = 0; q < 90; q++) { const m = 0.5 * (lo + hi); if (f(m) > 0) lo = m; else hi = m; }
        Hc[i] = 0.5 * (lo + hi); ch = Math.max(ch, Math.abs(Hc[i] - h0));
      }
      if (ch < 1e-10) { for (const i of U) resid(i, dt); return true; }
    }
    return false;
  };

  // ---- recording
  const sampleEvery = Math.max(1, Math.ceil(steps / 2000));
  const seriesIds = (cfg.series || []).map(String).filter((id) => nid.has(id));
  const shown = devs.filter((d) => d.type !== 'outlet');
  const series = { t: [], nodes: Object.fromEntries(seriesIds.map((id) => [id, { head: [], pressure: [] }])), pumps: Object.fromEntries(pumps.map((p) => [p.id, { speed: [], flow: [], head: [] }])), devices: shown.map((d) => ({ type: d.type, node: nodes[d.node].id, values: [] })) };
  const record = () => {
    series.t.push(t);
    for (const id of seriesIds) { const n = nodes[nid.get(id)], h = Hc[nid.get(id)]; series.nodes[id].head.push(h / lenF); series.nodes[id].pressure.push(headToP(h - n.z)); }
    for (const p of pumps) { const s = series.pumps[p.id]; s.speed.push(p.alpha); s.flow.push(p.Q / qF); s.head.push((Hc[p.dn] - Hc[p.up]) / lenF); }
    shown.forEach((d, k) => { const s = d.state; series.devices[k].values.push(d.type === 'tank' ? s.Ht / lenF : d.type === 'chamber' ? s.Vg / SI_VOL : d.type === 'airvalve' ? s.V / SI_VOL : d.type === 'relief' ? s.f : s.q / qF); });
  };
  const noteMax = (n, i) => { const h = Hc[i]; if (h > n.mx) { n.mx = h; n.tMax = t; } if (h < n.mn) { n.mn = h; n.tMin = t; } };
  record();
  let newtonFails = 0;

  // ---- the run
  for (let s = 1; s <= steps; s++) {
    t = s * dt;
    for (const d of devs) d.prep(t);
    for (const L of pumps) {
      if (L.mode === 'on' && t > L.tTrip + 1e-12) L.mode = 'free';
      if (L.mode === 'off' && t >= L.tStart - 1e-12) L.mode = 'ramp';
      if (L.mode === 'ramp') { L.alphaUsed = Math.min(1, (t - L.tStart) / L.ramp); if (L.alphaUsed >= 1) L.mode = 'on'; }
      else if (L.mode === 'free') L.alphaUsed = Math.max(0, L.alphaPrev - dt * L.fOld);
      else L.alphaUsed = L.mode === 'on' ? 1 : 0;
    }
    Gn.fill(0); Sn.fill(0);
    // characteristics and interior points
    for (const p of pipes) {
      const { N, B, ks, H, Qu, Qd, Cp, Cm, Hn, Qun, Qdn, Vc, zs } = p;
      for (let i = 1; i <= N; i++) { const q = Qd[i - 1]; Cp[i] = H[i - 1] + B * q - ks * Math.pow(Math.abs(q), 0.852) * q; }
      for (let i = 0; i < N; i++) { const q = Qu[i + 1]; Cm[i] = H[i + 1] - B * q + ks * Math.pow(Math.abs(q), 0.852) * q; }
      for (let i = 1; i < N; i++) {
        let h = (Cp[i] + Cm[i]) / 2, qu = (Cp[i] - h) / B, qd = (h - Cm[i]) / B;
        if (cavOn) {
          const hmin = zs[i] + hvg;
          if (Vc[i] > 0 || h < hmin) {
            const hq = hmin, qu2 = (Cp[i] - hq) / B, qd2 = (hq - Cm[i]) / B, vn = Vc[i] + dt * (qd2 - qu2);
            if (vn > 0) { h = hq; qu = qu2; qd = qd2; Vc[i] = vn; p.vapAt[i] = Math.max(p.vapAt[i], vn); } else Vc[i] = 0;
          }
        }
        Hn[i] = h; Qun[i] = qu; Qdn[i] = qd;
      }
    }
    for (let i = 0; i < nN; i++) {
      const n = nodes[i];
      for (const e of n.ends) { const p = e.p, B = p.B, C = e.end === 1 ? p.Cp[p.N] : p.Cm[0]; Gn[i] += 1 / B; Sn[i] += C / B; }
    }
    // nodes
    for (let i = 0; i < nN; i++) {
      const n = nodes[i];
      if (n.fixed) { Hc[i] = n.H0; continue; }
      if (n.plain) {
        if (!Gn[i]) continue;
        const d = demandAt(n);
        let h = (Sn[i] - d) / Gn[i];
        if (cavOn) {
          const hmin = n.z + hvg;
          if (n.vc > 0 || h < hmin) {
            const inflow = Sn[i] - Gn[i] * hmin - d, vn = n.vc - dt * inflow;
            if (vn > 0) { h = hmin; n.vc = vn; n.cavMax = Math.max(n.cavMax, vn); } else n.vc = 0;
          }
        }
        Hc[i] = h;
      }
    }
    for (const c of comps) if (!solveComp(c)) newtonFails++;
    // pipe ends, pumps, devices
    for (const p of pipes) {
      const { N, B } = p, ia = p.endA, ib = p.endB, Ha = Hc[ia], Hb = Hc[ib];
      p.Hn[0] = Ha; p.Hn[N] = Hb;
      p.Qdn[0] = (Ha - p.Cm[0]) / B; p.Qun[0] = p.Qdn[0];
      p.Qun[N] = (p.Cp[N] - Hb) / B; p.Qdn[N] = p.Qun[N];
      let tmp = p.H; p.H = p.Hn; p.Hn = tmp; tmp = p.Qu; p.Qu = p.Qun; p.Qun = tmp; tmp = p.Qd; p.Qd = p.Qdn; p.Qdn = tmp;
      for (let i = 0; i <= N; i++) { const h = p.H[i]; if (h > p.mx[i]) p.mx[i] = h; if (h < p.mn[i]) p.mn[i] = h; }
      for (let i = 0; i < N; i++) { const q = p.Qd[i]; if (q > p.qmx) p.qmx = q; if (q < p.qmn) p.qmn = q; }
      if (p.Qu[N] < p.qbmn) p.qbmn = p.Qu[N];
    }
    for (const L of pumps) {
      L.Q = linkQ(L, Hc[L.up], Hc[L.dn]);
      const Hr = Hc[L.dn] - Hc[L.up], al = Math.max(L.alphaUsed, 1e-3);
      const fNew = L.I > 0 && L.alphaUsed > 0 ? (RHO * G * L.Q * Math.max(Hr, 0)) / (L.eff * L.I * L.w0 * L.w0 * al) : 0;
      if (L.mode === 'free') L.alphaPrev = Math.max(0, L.alphaPrev - dt * 0.5 * (L.fOld + fNew)); else L.alphaPrev = L.alphaUsed;
      L.fOld = fNew; L.alpha = L.mode === 'free' ? L.alphaPrev : L.alphaUsed;
    }
    for (const L of links) if (L.type !== 'pump') L.Q = linkQ(L, Hc[L.up], Hc[L.dn]);
    for (const d of devs) d.commit(Hc[d.node], dt);
    for (let i = 0; i < nN; i++) {
      const n = nodes[i]; if (!n.real) continue;
      noteMax(n, i);
      if (Hc[i] - n.z <= hvg + 1e-6) { n.vap += dt; }
    }
    if (s % sampleEvery === 0 || s === steps) record();
  }
  if (newtonFails) notes.push('solver_fallback');

  // ---- results (project units)
  const L2 = (m) => m / lenF;
  const dinfo = (d) => {   // a device's summary, in project units
    const o = d.info(); o.node = nodes[d.node].id;
    for (const k of ['maxLevel', 'minLevel']) if (k in o) o[k] /= lenF;
    for (const k of ['spilledVolume', 'gasMin', 'gasMax', 'gasEnd', 'maxPocket', 'airAdmitted', 'pocketEnd', 'dischargedVolume', 'volumeOut']) if (k in o) o[k] /= SI_VOL;
    if ('peakFlow' in o) o.peakFlow /= qF;
    return o;
  };
  const nodesOut = {};
  const checks = [];
  const ratingM = cfg.rating != null ? pHeadM(Number(cfg.rating)) : null;
  for (const n of nodes) {
    if (!n.real) continue;
    const i = nid.get(n.id);
    const o = { id: n.id, kind: n.kind, z: L2(n.z), steadyHead: L2(n.H0), steadyPressure: headToP(n.H0 - n.z), maxHead: L2(n.mx), minHead: L2(n.mn), maxPressure: headToP(n.mx - n.z), minPressure: headToP(n.mn - n.z), tMax: n.tMax, tMin: n.tMin, vapourTime: n.vap, cavityVolume: n.cavMax / SI_VOL, finalHead: L2(Hc[i]) };
    o.vapour = n.vap > 0 || n.cavMax > 0;
    nodesOut[n.id] = o;
    if (!n.fixed && n.mn - n.z < 0) checks.push({ code: 'negative_pressure', id: n.id, value: o.minPressure, time: n.tMin });
    if (!n.fixed && n.mn - n.z <= hvg + 1e-6) checks.push({ code: 'vapour', id: n.id, value: o.minPressure, time: n.tMin, seconds: n.vap });
    if (ratingM != null && !n.fixed && n.mx - n.z > ratingM) checks.push({ code: 'over_rating', id: n.id, value: o.maxPressure, time: n.tMax });
  }
  const pipesOut = {};
  for (const p of pipes) {
    const xs = Array.from({ length: p.N + 1 }, (_, i) => (p.L * i) / p.N / lenF);
    const mxH = Array.from(p.mx, L2), mnH = Array.from(p.mn, L2);
    const mxP = Array.from(p.mx, (h, i) => headToP(h - p.zs[i])), mnP = Array.from(p.mn, (h, i) => headToP(h - p.zs[i]));
    let cav = 0; for (const v of p.vapAt) cav = Math.max(cav, v);
    pipesOut[p.id] = { id: p.id, a: nodes[p.a].id, b: nodes[p.b].id, length: p.L / lenF, segments: p.N, waveSpeed: p.cw / lenF, waveSpeedWanted: p.wave / lenF, waveSpeedTyped: p.typed, adjust: p.adj, steadyFlow: p.Q0 / qF, steadyVelocity: p.Q0 / p.A, maxFlow: p.qmx / qF, minFlow: p.qmn / qF, minEndFlow: p.qbmn / qF, maxVelocity: p.qmx / p.A, minVelocity: p.qmn / p.A, x: xs, maxHead: mxH, minHead: mnH, maxPressure: mxP, minPressure: mnP, cavityVolume: cav / SI_VOL, roundTrip: 2 * p.L / p.cw };
    if (cav > 0) checks.push({ code: 'column_separation', id: p.id, value: cav / SI_VOL });
    if (ratingM != null && Math.max(...p.mx.map((h, i) => h - p.zs[i])) > ratingM) checks.push({ code: 'over_rating_pipe', id: p.id, value: Math.max(...mxP) });
  }
  const pumpsOut = {};
  for (const L of pumps) pumpsOut[L.id] = { id: L.id, steadyFlow: L.Q0 / qF, speedEnd: L.alpha, mode: L.mode, reversedFlow: false };
  notes.push('aid', 'quasi_steady', 'no_column_gas');
  return { ok: true, units, dt, steps, duration: dur, cells: pipes.reduce((s, p) => s + p.N, 0), nodes: nodesOut, pipes: pipesOut, pumps: pumpsOut, series, devices: shown.map(dinfo), checks, problems, notes: [...new Set(notes)], waveAdjustWorst: worstAdj, headUnit: units === 'm' ? 'm' : 'ft', pressureUnit: units === 'm' ? 'kPa' : 'psi', flowUnit: units === 'm' ? 'L/s' : 'gpm' };
}
