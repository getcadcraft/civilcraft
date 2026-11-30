/* SPDX-License-Identifier: Apache-2.0 */
/**
 * route.js — flow routing on a link-node sewer or storm network (WaterWorks sewer, WN.18). DOM-free; imports only geom.js, hydrology.js and rdii.js.
 *
 *   simulate(model, opts?) → results                  opts { routing, onProgress(fraction) → false to stop }
 *
 * model (project units: ft | m, seconds, flows ft³/s | m³/s — the SWMM importer converts):
 *   units 'ft'|'m'
 *   options { routing 'STEADY'|'KINWAVE'|'DYNWAVE', routingStep s, reportStep s, wetStep s, duration s, inertial 'NONE'|'PARTIAL'|'FULL',
 *             normalLimited 'NONE'|'FROUDE', variableStep 0 (fixed) | 0..1 (Courant factor), minStep s, minSurfArea, maxTrials, headTol, allowPonding, theta (kinematic time weight, 0.6) }
 *   nodes [{ id, type 'junction'|'storage'|'outfall', invert, maxDepth, surcharge (extra depth allowed above maxDepth), ponded (area), initDepth,
 *            storage: { a0, a1, a2 } (area = a0 + a1·d^a2) | { table: [[depth, area]] },  outfall: { kind 'free'|'normal'|'fixed'|'timeseries', stage, series: [[s, stage]] },
 *            inflows: [{ kind 'flow', series: [[s, q]] | value, scale } | { kind 'dwf', avg, pattern } | { kind 'rdii', area, rtk: [{R,T,K}], gage }] }]
 *   links [{ id, type 'conduit'|'pump', from, to, length, n, shape, g: [g1..g4], barrels, offUp, offDn (heights above the node inverts), kEntry, kExit, kAvg, flap, initQ,
 *            pump: { kind 'fixed'|'volume-step'|'depth-step'|'depth'|'head', q, curve: [[x, y]], on, off, status } }]
 *   subcatch [{ id, gage, outlet, area, imperv, width, slope, nImp, nPerv, sImp, sPerv, pctZero, infil: { f0, fmin, decay, dry } }]
 *   gages { id: { series: [[s, intensity in/h | mm/h]] } }
 *
 * Methods (written from the published equations; EPA SWMM 5 is the oracle in the tests, none of its code is here):
 *   STEADY   each step the inflows pass down the conduits as uniform flow; no storage, no lag. Flow above a conduit's full flow is lost at its upstream node (flooding).
 *   KINWAVE  kinematic wave, Preissmann four-point box in each conduit (one reach), time weight θ; flow above the full flow is lost at the upstream node. No backwater, no surcharge.
 *   DYNWAVE  Saint-Venant momentum in each conduit, continuity at each node (storage = the node plus half of every conduit's water surface), solved by Picard iteration with a Newton
 *            node update and under-relaxation 0.5 (the EXTRAN approach, Roesner et al. 1984), so conduits surcharge, back water up, reverse, and nodes flood.
 *   Flow above a node's rim is lost (flooding) unless the node has a ponded area and ponding is allowed.
 * results { times, nodes: { id: { depth, head, inflow, lateral, flooding, volume } }, links: { id: { flow, depth, velocity, capacity } }, subcatch: { id: { rain, runoff } },
 *           summary: { nodes: [...], links: [...], system: {...} }, problems, steps, routing }
 */
import { section, manningQ, fullFlow, normalDepth, criticalDepth, GRAVITY, K_MANNING } from './geom.js';
import { runoff, interp, stepValue } from './hydrology.js';
import { rdiiSeries, dwfAt } from './rdii.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const FUDGE = 1e-4;
const W_CAP = 0.96;   // a closed conduit's surface width is taken at no more than this share of full depth

export const DEFAULT_OPTIONS = (units) => ({
  routing: 'DYNWAVE', routingStep: 20, reportStep: 900, wetStep: 900, duration: 86400, inertial: 'PARTIAL', normalLimited: 'FROUDE', variableStep: 0.75, minStep: 0.5,
  minSurfArea: units === 'm' ? 1.167 : 12.566, maxTrials: 8, headTol: units === 'm' ? 0.0015 : 0.005, allowPonding: false, theta: 0.6,
});

/** The pump's flow from its state at the start of a step. */
function pumpFlow(pm, depth, volume, headDiff) {
  const c = pm.curve || [];
  // stepped curves: the flow of the first step whose upper limit is at or above the value (EPA SWMM pump types 1 and 2); above the last limit the last flow
  const stepLookup = (x) => { for (const [cx, cy] of c) if (x <= cx) return cy; return c.length ? c[c.length - 1][1] : 0; };
  switch (pm.kind) {
    case 'volume-step': return stepLookup(volume);
    case 'depth-step': return stepLookup(depth);
    case 'depth': return interp(c, depth);
    case 'head': return Math.max(0, interp(c, headDiff));
    default: return pm.q || 0;
  }
}

export function prepare(model) {
  const units = model.units === 'm' ? 'm' : 'ft';
  const o = { ...DEFAULT_OPTIONS(units), ...(model.options || {}) };
  const problems = [], G = GRAVITY[units], KM = K_MANNING[units];
  const nodes = (model.nodes || []).map((n, i) => ({ ...n, i, type: n.type || 'junction', inv: n.invert || 0, ymax: n.maxDepth > 0 ? n.maxDepth : (n.type === 'outfall' ? 1e6 : 1e6), sur: n.surcharge || 0, links: [] }));
  const nid = new Map(nodes.map((n) => [n.id, n]));
  const links = [];
  for (const l of model.links || []) {
    const a = nid.get(l.from), b = nid.get(l.to);
    if (!a || !b) { problems.push({ id: l.id, kind: 'link', code: 'noNode' }); continue; }
    const k = { ...l, i: links.length, a, b, type: l.type || 'conduit', nb: Math.max(1, l.barrels || 1) };
    if (k.type === 'conduit') {
      k.sec = section(l.shape || 'CIRCULAR', ...(l.g || [1, 0, 0, 0]));
      k.z1 = a.inv + (l.offUp || 0); k.z2 = b.inv + (l.offDn || 0);
      k.len = Math.max(l.length || 1, 1e-3); k.S0 = (k.z1 - k.z2) / k.len; k.nm = l.n > 0 ? l.n : 0.013;
      k.loss = (l.kEntry || 0) + (l.kExit || 0) + (l.kAvg || 0);
      const ff = fullFlow(k.sec, Math.abs(k.S0) > 1e-9 ? Math.abs(k.S0) : 1e-9, k.nm, units); k.qFull = ff.Q * k.nb; k.vFull = ff.V;
      if (!(k.sec.aFull > 0)) problems.push({ id: l.id, kind: 'link', code: 'noSize' });
      if (o.routing !== 'DYNWAVE' && !(k.S0 > 0)) problems.push({ id: l.id, kind: 'link', code: 'flat' });
      // kinematic table: area → flow, rising branch up to the full flow
      if (o.routing !== 'DYNWAVE' && k.S0 > 0) {
        const M = 120, Yf = k.sec.yFull, tab = [[0, 0]];
        for (let m = 1; m <= M; m++) { const y = (Yf * m) / M, q = manningQ(k.sec, y, k.S0, k.nm, units); if (q >= k.qFull / k.nb) { tab.push([k.sec.aFull, k.qFull / k.nb]); break; } if (q > tab[tab.length - 1][1]) tab.push([k.sec.area(y), q]); }
        if (tab[tab.length - 1][0] < k.sec.aFull * (1 - 1e-12)) tab.push([k.sec.aFull, Math.max(k.qFull / k.nb, tab[tab.length - 1][1])]);
        k.tab = tab;
      }
    }
    a.links.push(k); b.links.push(k); links.push(k);
  }
  // inflow sources
  const gages = model.gages || {};
  const end = o.duration;
  const subs = (model.subcatch || []).map((sc) => {
    const gg = gages[sc.gage]; const rain = gg ? gg.series : [];
    return { sc, gage: sc.gage, rain, run: runoff(sc, rain, { units, step: o.wetStep, end }) };
  });
  for (const s of subs) { const nd = nid.get(s.sc.outlet); if (nd) (nd.runoffs || (nd.runoffs = [])).push(s); else problems.push({ id: s.sc.id, kind: 'subcatch', code: 'noOutlet' }); }
  for (const n of nodes) {
    n.rd = [];
    for (const f of n.inflows || []) if (f.kind === 'rdii') n.rd.push(rdiiSeries({ area: f.area, rtk: f.rtk }, gages[f.gage]?.series || [], { units, dt: 300, end }));
  }
  return { units, o, G, KM, nodes, links, nid, subs, problems, model };
}

/** Lateral (external) inflow of a node at time t. */
function lateral(n, t) {
  let q = 0;
  for (const f of n.inflows || []) {
    if (f.kind === 'flow') q += (f.series ? interp(f.series, t) : f.value || 0) * (f.scale ?? 1);
    else if (f.kind === 'dwf') q += dwfAt(f, t);
  }
  for (const r of n.rd) q += interp(r, t);
  for (const s of n.runoffs || []) q += interp(s.run.t.map((x, i) => [x, s.run.q[i]]), t);
  return q;
}

export function simulate(model, opts = {}) {
  const t0 = Date.now();
  const P = prepare(model);
  const { units, o, G, nodes, links } = P;
  const routing = (opts.routing || o.routing).toUpperCase();
  const T = o.duration;
  const N = nodes.length, L = links.length;
  // runoff series as arrays once
  for (const s of P.subs) s.pts = s.run.t.map((x, i) => [x, s.run.q[i]]);
  const latAt = (n, t) => {
    let q = 0;
    for (const f of n.inflows || []) {
      if (f.kind === 'flow') q += (f.series ? interp(f.series, t) : f.value || 0) * (f.scale ?? 1);
      else if (f.kind === 'dwf') q += dwfAt(f, t);
    }
    for (const r of n.rd) q += interp(r, t);
    for (const s of n.runoffs || []) q += interp(s.pts, t);
    return q;
  };
  // ----- state
  const H = new Float64Array(N), Hold = new Float64Array(N), qL = new Float64Array(L), qOld = new Float64Array(L), aMidOld = new Float64Array(L);
  const surfArea = new Float64Array(N), lat = new Float64Array(N), flood = new Float64Array(N), inflowTot = new Float64Array(N), vol = new Float64Array(N);
  const pumpOn = new Uint8Array(L);
  const stor = (n, d) => {
    const s = n.storage; if (!s) return 0;
    if (s.table) { let a = s.table[0][1]; for (let k = 0; k < s.table.length; k++) { if (d >= s.table[k][0]) a = s.table[k][1]; } const tb = s.table; return tb.length > 1 ? interp(tb, d) : a; }
    return (s.a0 || 0) + (s.a1 || 0) * Math.pow(Math.max(d, 0), s.a2 || 0);
  };
  const storVol = (n, d) => { if (!n.storage) return 0; const m = 40; let v = 0; for (let k = 0; k < m; k++) v += stor(n, ((k + 0.5) * d) / m) * (d / m); return v; };
  const nodeVol = (n, d) => (n.type === 'storage' ? storVol(n, d) : Math.min(d, n.ymax) * Math.max(0, n.own || 0));
  for (const n of nodes) { H[n.i] = n.inv + (n.initDepth || 0); Hold[n.i] = H[n.i]; n.out = n.links.filter((k) => k.a === n); }
  for (const k of links) { qL[k.i] = k.initQ || 0; if (k.type === 'pump') pumpOn[k.i] = k.pump && k.pump.status === 'off' ? 0 : 1; }
  const problems = P.problems.slice();
  const times = [], rec = { nodes: {}, links: {}, subcatch: {} };
  for (const n of nodes) rec.nodes[n.id] = { depth: [], head: [], inflow: [], lateral: [], flooding: [], volume: [] };
  for (const k of links) rec.links[k.id] = { flow: [], depth: [], velocity: [], capacity: [] };
  for (const s of P.subs) rec.subcatch[s.sc.id] = { rain: [], runoff: [] };
  // per-step accumulators for the summary
  const ns = nodes.map(() => ({ maxDepth: 0, maxHead: -Infinity, tMax: 0, floodT: 0, floodV: 0, maxFlood: 0, surchT: 0, maxInflow: 0, tInflow: 0, ymaxCrown: 0 }));
  const ls = links.map(() => ({ maxQ: 0, tQ: 0, maxV: 0, maxCap: 0, maxRatio: 0, fullT: 0, surchT: 0 }));
  // a node's crown: the highest conduit top meeting it, above its invert (above it a junction is surcharged)
  for (const n of nodes) n.crown = Math.max(0, ...n.links.filter((k) => k.type === 'conduit').map((k) => (k.a === n ? k.z1 : k.z2) - n.inv + k.sec.yFull));
  for (const n of nodes) ns[n.i].crown = Math.max(0, ...n.links.filter((k) => k.type === 'conduit').map((k) => (k.a === n ? k.z1 : k.z2) - n.inv + k.sec.yFull));
  let volIn = 0, volOut = 0, volFlood = 0, volPump = 0, stored0 = 0;
  const outfallVol = new Float64Array(N);
  const crownOf = (k) => k.sec.yFull;

  // flow order for STEADY / KINWAVE (upstream first)
  let order = null;
  if (routing !== 'DYNWAVE') {
    const indeg = new Map(nodes.map((n) => [n.id, 0]));
    for (const k of links) indeg.set(k.b.id, indeg.get(k.b.id) + 1);
    const q = nodes.filter((n) => indeg.get(n.id) === 0), nord = [];
    while (q.length) { const n = q.shift(); nord.push(n); for (const k of n.out) { indeg.set(k.b.id, indeg.get(k.b.id) - 1); if (indeg.get(k.b.id) === 0) q.push(k.b); } }
    if (nord.length < N) { problems.push({ id: null, kind: 'network', code: 'loop' }); }
    order = nord;
    for (const n of nodes) if (n.out.length > 1 && n.type !== 'storage') problems.push({ id: n.id, kind: 'node', code: 'split' });
  }

  // ---- link state snapshot helpers
  const linkEnds = (k) => {
    const y1 = clamp(H[k.a.i] - k.z1, 0, k.sec.yFull), y2 = clamp(H[k.b.i] - k.z2, 0, k.sec.yFull);
    return [y1, y2];
  };
  const snapState = () => {
    const S = { t: 0, nd: new Float64Array(N * 6), lk: new Float64Array(L * 4) };
    return S;
  };
  let Sold = snapState(), Snew = snapState();
  const fillState = (S, t) => {
    S.t = t;
    for (const n of nodes) {
      const i = n.i, d = Math.max(0, H[i] - n.inv);
      S.nd[i * 6] = d; S.nd[i * 6 + 1] = H[i]; S.nd[i * 6 + 2] = inflowTot[i]; S.nd[i * 6 + 3] = lat[i]; S.nd[i * 6 + 4] = flood[i]; S.nd[i * 6 + 5] = vol[i];
    }
    for (const k of links) {
      const i = k.i;
      if (k.type === 'conduit') {
        let y1, y2;
        if (routing === 'DYNWAVE') [y1, y2] = linkEnds(k); else { y1 = k.yUp ?? 0; y2 = k.yDn ?? 0; }
        const ym = (y1 + y2) / 2, A = k.sec.area(ym) * k.nb;
        S.lk[i * 4] = qL[i]; S.lk[i * 4 + 1] = ym; S.lk[i * 4 + 2] = A > 1e-9 ? qL[i] / A : 0; S.lk[i * 4 + 3] = ym / k.sec.yFull;
      } else { S.lk[i * 4] = qL[i]; S.lk[i * 4 + 1] = 0; S.lk[i * 4 + 2] = 0; S.lk[i * 4 + 3] = pumpOn[i] ? 1 : 0; }
    }
  };
  const emit = (t, f) => {
    times.push(t);
    for (const n of nodes) { const r = rec.nodes[n.id], i = n.i; for (let m = 0; m < 6; m++) { const key = ['depth', 'head', 'inflow', 'lateral', 'flooding', 'volume'][m]; r[key].push(Sold.nd[i * 6 + m] + f * (Snew.nd[i * 6 + m] - Sold.nd[i * 6 + m])); } }
    for (const k of links) { const r = rec.links[k.id], i = k.i; ['flow', 'depth', 'velocity', 'capacity'].forEach((key, m) => r[key].push(Sold.lk[i * 4 + m] + f * (Snew.lk[i * 4 + m] - Sold.lk[i * 4 + m]))); }
    for (const s of P.subs) { const r = rec.subcatch[s.sc.id]; r.rain.push(stepValue(s.rain, t)); r.runoff.push(interp(s.pts, t)); }
  };
  const accumulate = (t, dt) => {
    for (const n of nodes) {
      const i = n.i, d = Math.max(0, H[i] - n.inv), a = ns[i];
      if (d > a.maxDepth) { a.maxDepth = d; a.maxHead = H[i]; a.tMax = t; }
      if (flood[i] > 1e-9) { a.floodT += dt; a.floodV += flood[i] * dt; if (flood[i] > a.maxFlood) a.maxFlood = flood[i]; }
      if (n.type !== 'outfall' && d > a.crown + 1e-9 && a.crown > 0) a.surchT += dt;
      if (inflowTot[i] > a.maxInflow) { a.maxInflow = inflowTot[i]; a.tInflow = t; }
      volFlood += flood[i] * dt; volIn += lat[i] * dt;
      if (n.type === 'outfall') volOut += inflowTot[i] * dt;
    }
    for (const k of links) {
      const a = ls[k.i], q = qL[k.i];
      if (Math.abs(q) > Math.abs(a.maxQ)) { a.maxQ = q; a.tQ = t; }
      if (k.type !== 'conduit') continue;
      const [y1, y2] = routing === 'DYNWAVE' ? linkEnds(k) : [k.yUp ?? 0, k.yDn ?? 0];
      const ym = (y1 + y2) / 2, A = k.sec.area(ym) * k.nb, v = A > 1e-9 ? Math.abs(q) / A : 0;
      if (v > a.maxV) a.maxV = v;
      if (ym / k.sec.yFull > a.maxCap) a.maxCap = ym / k.sec.yFull;
      if (k.qFull > 0 && Math.abs(q) / k.qFull > a.maxRatio) a.maxRatio = Math.abs(q) / k.qFull;
      if (ym >= k.sec.yFull * 0.9999 && k.sec.closed) a.fullT += dt;
      if (routing === 'DYNWAVE' && k.sec.closed && H[k.a.i] > k.z1 + k.sec.yFull && H[k.b.i] > k.z2 + k.sec.yFull) a.surchT += dt;
    }
  };

  // ============ STEADY and KINWAVE ============
  const kinStep = (dt, tNew) => {
    const th = o.theta;
    for (const n of nodes) { lat[n.i] = latAt(n, tNew); inflowTot[n.i] = lat[n.i]; flood[n.i] = 0; }
    const outflow = (n) => {   // pumps and conduits leaving a node: how much the node passes on this step
      return null;
    };
    for (const n of order) {
      const i = n.i;
      // node balance: inflow from links already routed
      let qin = lat[i];
      for (const k of n.links) if (k.b === n) qin += qL[k.i];
      inflowTot[i] = qin;
      if (n.type === 'outfall') {
        const k = n.links.find((x) => x.b === n && x.type === 'conduit');
        if (k) { const d = k.sec.closed ? Math.min(k.sec.yFull, Math.max(0, normalDepth(k.sec, Math.abs(qL[k.i]) / k.nb, Math.max(k.S0, 1e-9), k.nm, units) ?? k.sec.yFull)) : (normalDepth(k.sec, Math.abs(qL[k.i]) / k.nb, Math.max(k.S0, 1e-9), k.nm, units) ?? k.sec.yFull); H[i] = n.inv + Math.max(0, d - (k.offDn || 0)); } else H[i] = n.inv;
        continue;
      }
      if (n.type === 'storage') {
        // explicit storage: water in the node, pumps and conduits draw on what is there
        const v0 = vol[i];
        let avail = Math.max(0, v0 / dt + qin), take = 0;
        for (const k of n.out) {
          let q;
          if (k.type === 'pump') {
            const d = Math.max(0, H[i] - n.inv);
            if (k.pump.on != null) { if (d >= k.pump.on) pumpOn[k.i] = 1; else if (d <= (k.pump.off ?? 0)) pumpOn[k.i] = 0; }
            q = pumpOn[k.i] ? pumpFlow(k.pump, d, v0, 0) : 0;
          } else q = Math.min(avail, k.qFull);
          q = Math.max(0, Math.min(q, avail - take)); take += q; k.nextIn = q;
        }
        let v1 = v0 + (qin - take) * dt;
        if (v1 < 0) v1 = 0;
        const vmax = storVol(n, Math.min(n.ymax, 1e5));
        if (n.ymax < 1e5 && v1 > vmax) { flood[i] = (v1 - vmax) / dt; v1 = vmax; }
        vol[i] = v1;
        // depth from volume by bisection
        let lo = 0, hi = Math.min(n.ymax, 1e3);
        for (let it = 0; it < 50; it++) { const m = (lo + hi) / 2; if (storVol(n, m) < v1) lo = m; else hi = m; }
        H[i] = n.inv + (lo + hi) / 2;
        continue;
      }
      // junction: no storage, everything passes on; what the conduit cannot carry floods
      let rest = qin;
      for (const k of n.out) {
        const share = n.out.length > 1 ? (k.qFull || 1) / n.out.reduce((s, x) => s + (x.qFull || 1), 0) : 1;
        k.nextIn = rest * share;
      }
      for (const k of n.out) if (k.type === 'conduit' && k.nextIn > k.qFull) { flood[i] += k.nextIn - k.qFull; k.nextIn = k.qFull; }
      // depth of the junction: the normal depth of its outgoing conduit, from the node invert
      const k0 = n.out.find((x) => x.type === 'conduit');
      if (k0) { const yn = normalDepth(k0.sec, k0.nextIn / k0.nb, Math.max(k0.S0, 1e-9), k0.nm, units); H[i] = n.inv + (k0.offUp || 0) + (yn == null ? k0.sec.yFull : yn); } else H[i] = n.inv;
      if (flood[i] > 0) H[i] = n.inv + n.ymax;
    }
    // route every link with its inflow
    for (const k of links) {
      const qin = k.nextIn || 0;
      if (k.type === 'pump') { k.yUp = 0; k.yDn = 0; qL[k.i] = qin; continue; }
      const ent = k.tab;
      if (routing === 'STEADY' || !ent || !(k.len > 0)) { qL[k.i] = qin; k.yUp = k.yDn = normalDepth(k.sec, qin / k.nb, Math.max(k.S0, 1e-9), k.nm, units) ?? k.sec.yFull; k.qin0 = qin; k.a2 = 0; continue; }
      const qb = qin / k.nb;
      // the table gives flow from area; invert for the upstream area
      const area = (q) => { let lo = 0, hi = ent.length - 1; if (q >= ent[hi][1]) return ent[hi][0]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ent[m][1] <= q) lo = m; else hi = m; } const f = (q - ent[lo][1]) / (ent[hi][1] - ent[lo][1] || 1); return ent[lo][0] + f * (ent[hi][0] - ent[lo][0]); };
      const flowOf = (a) => { let lo = 0, hi = ent.length - 1; if (a >= ent[hi][0]) return ent[hi][1]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ent[m][0] <= a) lo = m; else hi = m; } const f = (a - ent[lo][0]) / (ent[hi][0] - ent[lo][0] || 1); return ent[lo][1] + f * (ent[hi][1] - ent[lo][1]); };
      const a1n = area(qb), a1o = k.a1 ?? 0, a2o = k.a2 ?? 0, q1o = k.q1 ?? 0, q2o = qL[k.i] / k.nb;
      const g = (a2) => (a1n + a2 - a1o - a2o) / (2 * dt) + (th * (flowOf(a2) - qb) + (1 - th) * (q2o - q1o)) / k.len;
      let lo = 0, hi = k.sec.aFull, a2n;
      if (g(hi) <= 0) a2n = hi; else if (g(lo) >= 0) a2n = 0; else { for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; if (g(m) < 0) lo = m; else hi = m; } a2n = (lo + hi) / 2; }
      k.a1 = a1n; k.a2 = a2n; k.q1 = qb; qL[k.i] = flowOf(a2n) * k.nb;
      const ydepth = (a) => { let l = 0, h = k.sec.yFull; for (let it = 0; it < 40; it++) { const m = (l + h) / 2; if (k.sec.area(m) < a) l = m; else h = m; } return (l + h) / 2; };
      k.yUp = ydepth(a1n); k.yDn = ydepth(a2n);
    }
    // depth of a junction or outfall: the greatest of the water in the conduits meeting there, each from its own offset
    for (const n of nodes) {
      if (n.type === 'storage') continue;
      let d = 0;
      for (const k of n.links) {
        if (k.type !== 'conduit') continue;
        if (k.a === n) d = Math.max(d, (k.offUp || 0) + (k.yUp ?? 0)); else d = Math.max(d, (k.offDn || 0) + (k.yDn ?? 0));
      }
      if (flood[n.i] > 0) d = n.ymax;
      H[n.i] = n.inv + Math.min(d, n.ymax);
    }
  };

  // ============ DYNWAVE ============
  const sigmaOf = (fr) => (o.inertial === 'FULL' ? 0 : o.inertial === 'PARTIAL' ? (fr < 0.5 ? 1 : fr < 1 ? 2 * (1 - fr) : 0) : 1);
  const lkq = new Float64Array(L), lkdq = new Float64Array(L), lkSurf = new Float64Array(L), lkSurf2 = new Float64Array(L), lkAm = new Float64Array(L);
  const conduitFlow = (k, dt) => {
    const sec = k.sec, Yf = sec.yFull;
    let h2 = H[k.b.i];
    const h1 = H[k.a.i];
    // a closed conduit's end is at most full: above that the pressure is in the head, not in the area, radius or mid depth
    let y1 = Math.max(0, h1 - k.z1), y2 = Math.max(0, h2 - k.z2);
    if (sec.closed) { y1 = Math.min(y1, Yf); y2 = Math.min(y2, Yf); }
    if (y1 < FUDGE && y2 < FUDGE) { lkq[k.i] = 0; lkdq[k.i] = 0; lkSurf[k.i] = 0; lkSurf2[k.i] = 0; lkAm[k.i] = 0; return; }
    if (k.flap && h2 > h1) { lkq[k.i] = 0; lkdq[k.i] = 0; lkSurf[k.i] = 0; lkSurf2[k.i] = 0; lkAm[k.i] = 0; return; }
    // free fall into the downstream node: the end runs at the smaller of critical and normal depth for the flow (k.yEnd, set once a step), and the head there is that depth's;
    // the downstream node's storage still takes its own depth (yNode), so the volume it counts is the volume it holds
    const yNode = y2;
    if (k.yEnd > 0 && y1 > FUDGE && y2 < k.yEnd) { y2 = k.yEnd; h2 = k.z2 + k.yEnd; }
    const ym = 0.5 * (y1 + y2);
    const A1 = sec.area(y1), A2 = sec.area(y2), Am = sec.area(ym);
    const q0 = qOld[k.i] / k.nb;
    const v = Am > 1e-9 ? q0 / Am : 0;
    const Tm = sec.top(ym);
    const fr = Tm > 0 && Am > 1e-9 ? Math.abs(v) / Math.sqrt((G * Am) / Tm) : 0;
    const sg = sigmaOf(fr);
    // area and radius for the pressure and friction terms: from the upstream end (by flow direction) to the middle, weighted by the Froude number (all middle below Fr 0.5, all upstream end at Fr 1)
    const sw = fr < 0.5 ? 1 : fr < 1 ? 2 * (1 - fr) : 0;
    const up = q0 >= 0, Au = up ? A1 : A2, Ru = sec.hyd(up ? y1 : y2), Rm = sec.hyd(ym);
    const Aw = Au + (Am - Au) * sw, Rw = Ru + (Rm - Ru) * sw;
    const rr = Math.max(Rw, 1e-4);
    const dq1 = (dt * G * k.nm * k.nm * Math.abs(v)) / (K_MANNING[units] * K_MANNING[units] * Math.pow(rr, 4 / 3));
    const dLoss = (dt * k.loss * Math.abs(v)) / (2 * k.len);
    const dq2 = (dt * G * Aw * (h2 - h1)) / k.len;
    const dq3 = sg * (2 * v * (Am - aMidOld[k.i] / k.nb) + (dt * v * v * (A2 - A1)) / k.len);
    let q = (q0 + dq3 - dq2) / (1 + dq1 + dLoss);
    let dqdh = (dt * G * Aw) / (k.len * (1 + dq1 + dLoss));
    // flow out of a node that has no water over the conduit's invert cannot be positive, and the same the other way
    if ((q > 0 && y1 < FUDGE) || (q < 0 && y2 < FUDGE)) { q = 0; dqdh = 0; }
    // supercritical at the upstream end: no more than the normal flow at that depth
    if (o.normalLimited !== 'NONE' && q > 0 && y1 < Yf && A1 > 1e-9 && k.S0 > 0) {
      const T1 = sec.top(y1), fr1 = T1 > 0 ? (q / A1) / Math.sqrt((G * A1) / T1) : 0;
      if (fr1 >= 1) { const qn = manningQ(sec, y1, k.S0, k.nm, units); if (q > qn) { q = qn; dqdh = 0; } }
    }
    // surface width at each end for the node storage; a closed conduit's width is never taken above 0.96 of full depth, so it does not drop to zero before the node itself surcharges
    const wc = (y) => sec.top(sec.closed ? Math.min(y, W_CAP * Yf) : y);
    lkq[k.i] = q * k.nb; lkdq[k.i] = dqdh * k.nb; lkSurf[k.i] = wc(y1) * k.len * k.nb / 2; lkSurf2[k.i] = wc(yNode) * k.len * k.nb / 2; lkAm[k.i] = Am * k.nb;
  };
  // once a step (the old flow does not change within the step): the depth a conduit's downstream end runs at in a free fall, min(critical, normal), by bisection
  const endDepths = () => {
    for (const k of links) {
      if (k.type !== 'conduit') continue;
      const qq = qOld[k.i] / k.nb;
      if (!(qq > 0)) { k.yEnd = 0; continue; }
      const sec = k.sec, Yf = sec.yFull, target = (qq * qq) / G;
      const f = (y) => { const Tw = sec.top(y); return Tw > 0 ? Math.pow(sec.area(y), 3) / Tw : Infinity; };
      let lo = 0, hi = Yf * (sec.closed ? 0.999 : 1), yc = Yf;
      if (f(hi) >= target) { for (let it = 0; it < 40; it++) { const m = 0.5 * (lo + hi); if (f(m) < target) lo = m; else hi = m; } yc = 0.5 * (lo + hi); }
      let ye = yc;
      // normal depth only matters when it is below the critical depth (a steep conduit): then the flow at yc already exceeds qq
      if (k.S0 > 0 && manningQ(sec, yc, k.S0, k.nm, units) > qq) { lo = 0; hi = yc; for (let it = 0; it < 40; it++) { const m = 0.5 * (lo + hi); if (manningQ(sec, m, k.S0, k.nm, units) < qq) lo = m; else hi = m; } ye = 0.5 * (lo + hi); }
      k.yEnd = ye;
    }
  };
  const pumpState = (k, dt) => {
    const n = k.a, d = Math.max(0, Hold[n.i] - n.inv);
    const pm = k.pump || {};
    if (pm.on != null || pm.off != null) { if (!pumpOn[k.i] && d >= (pm.on ?? 0) && d > 0) pumpOn[k.i] = 1; else if (pumpOn[k.i] && d <= (pm.off ?? 0)) pumpOn[k.i] = 0; }
  };
  const dynStep = (dt, tNew) => {
    const w = 0.5;
    for (const n of nodes) { Hold[n.i] = H[n.i]; lat[n.i] = latAt(n, tNew); }
    for (const k of links) { qOld[k.i] = qL[k.i]; }
    endDepths();
    for (const k of links) if (k.type === 'pump') pumpState(k, dt);
    // pumps: explicit from the state at the start of the step, limited to what the well can give
    const pq = new Float64Array(L);
    for (const k of links) if (k.type === 'pump') {
      const n = k.a, d = Math.max(0, Hold[n.i] - n.inv);
      // a volume curve on a junction wet well (not a storage node): the well is taken as a prism whose full volume is the curve's last volume, so the volume is depth x that / full depth (SWMM's rule for a Type 1 pump off a junction)
      const c = k.pump.curve || [];
      const vWell = n.type !== 'storage' && k.pump.kind === 'volume-step' && c.length && n.ymax > 0 && n.ymax < 1e5 ? (d * c[c.length - 1][0]) / n.ymax : vol[n.i];
      const q = pumpOn[k.i] ? pumpFlow(k.pump, d, vWell, Hold[k.b.i] - Hold[n.i]) : 0;
      pq[k.i] = Math.max(0, q);
    }
    let converged = false;
    for (let trial = 0; trial < o.maxTrials; trial++) {
      for (const k of links) {
        if (k.type === 'pump') { lkq[k.i] = pq[k.i]; lkdq[k.i] = 0; lkSurf[k.i] = 0; lkSurf2[k.i] = 0; continue; }
        conduitFlow(k, dt);
      }
      for (const k of links) {
        if (k.type === 'pump') { qL[k.i] = pq[k.i]; continue; }
        qL[k.i] = trial === 0 ? lkq[k.i] : (1 - w) * qL[k.i] + w * lkq[k.i];
      }
      // node continuity
      for (const n of nodes) { surfArea[n.i] = 0; inflowTot[n.i] = 0; }
      const net = new Float64Array(N), sdq = new Float64Array(N), sSurf = new Float64Array(N);
      for (const k of links) {
        const q = qL[k.i];
        net[k.b.i] += q; net[k.a.i] -= q;
        sdq[k.a.i] += lkdq[k.i]; sdq[k.b.i] += lkdq[k.i];
        sSurf[k.a.i] += lkSurf[k.i]; sSurf[k.b.i] += lkSurf2[k.i];
      }
      // pump flow cannot take more than the well holds
      for (const k of links) if (k.type === 'pump') {
        const n = k.a, avail = Math.max(0, vol[n.i] / dt + lat[n.i] + Math.max(0, net[n.i] + qL[k.i]));
        if (qL[k.i] > avail) { net[n.i] += qL[k.i] - avail; net[k.b.i] -= qL[k.i] - avail; qL[k.i] = avail; }
      }
      let maxd = 0;
      for (const n of nodes) {
        const i = n.i;
        if (n.type === 'outfall') {
          let hn = H[i];
          const ob = n.outfall || { kind: 'free' };
          if (ob.kind === 'fixed') hn = ob.stage;
          else if (ob.kind === 'timeseries') hn = interp(ob.series, tNew);
          else {
            let ymx = 0;
            for (const k of n.links) if (k.b === n && k.type === 'conduit') {
              const qq = Math.abs(qL[k.i]) / k.nb;
              if (qq > 0) {
                const yn = normalDepth(k.sec, qq, Math.max(k.S0, 1e-6), k.nm, units) ?? k.sec.yFull;
                const yc = ob.kind === 'normal' ? yn : criticalDepth(k.sec, qq, units);
                ymx = Math.max(ymx, Math.max(0, (k.z2 - n.inv)) + Math.min(yn, yc));
              }
            }
            hn = n.inv + ymx;
          }
          maxd = Math.max(maxd, Math.abs(hn - H[i])); H[i] = hn;
          inflowTot[i] = 0; continue;
        }
        const own = n.type === 'storage' ? stor(n, Math.max(0, H[i] - n.inv)) : (n.own || 0);
        const As = Math.max(o.minSurfArea, own + sSurf[i]);
        const q = net[i] + lat[i];
        const yl = H[i] - n.inv, yc = n.crown, junc = n.type !== 'storage' && yc > 0;
        // a junction holds no water above its crown, so the storage change counts only the part of the step below it (otherwise a node coming down out of surcharge
        // would release water it never stored)
        const Hb = junc ? Math.min(Hold[i], n.inv + yc) : Hold[i];
        let hn;
        if (junc && yl > yc) {
          // surcharged junction (above the top of every conduit meeting it): no storage, the head moves until the flows balance, dH = sum(Q) / sum(dQ/dH)
          // (less what the node still had to fill up to its crown this step); between 1 and 1.25 times the crown depth the storage term fades out as
          // exp(-15 (y - yCrown) / yCrown), so the switch is smooth
          let den = sdq[i];
          if (yl < 1.25 * yc) den += (As / dt - sdq[i]) * Math.exp((-15 * (yl - yc)) / yc);
          const qe = q - (As * (n.inv + yc - Hb)) / dt;
          hn = den > 0 ? H[i] + qe / den : H[i];
          if (hn < n.inv + yc) hn = n.inv + yc - FUDGE;
        } else {
          hn = H[i] + (q - (As * (H[i] - Hb)) / dt) / (As / dt + sdq[i]);
          // the area is the one at the last iterate: one trial may not carry a junction from below its crown to above it (a dry start would leap with the bare manhole area);
          // it stops at the crown and the next trial goes on with the surface it has there
          if (junc && hn > n.inv + yc) hn = n.inv + yc + FUDGE;
        }
        hn = trial === 0 ? hn : (1 - w) * H[i] + w * hn;
        if (hn < n.inv) hn = n.inv;
        const hmax = n.inv + n.ymax + n.sur;
        if (hn > hmax && !(o.allowPonding && n.ponded > 0)) hn = hmax;
        maxd = Math.max(maxd, Math.abs(hn - H[i]));
        H[i] = hn; surfArea[i] = As;
      }
      if (maxd < o.headTol && trial > 0) { converged = true; break; }
    }
    // final bookkeeping: flooding, node inflows
    const net = new Float64Array(N);
    for (const k of links) { net[k.b.i] += qL[k.i]; net[k.a.i] -= qL[k.i]; inflowTot[k.b.i] += Math.max(0, qL[k.i]); }
    for (const n of nodes) {
      const i = n.i; flood[i] = 0;
      inflowTot[i] += lat[i];
      if (n.type === 'outfall') { inflowTot[i] = net[i] + lat[i]; continue; }   // signed: water can enter from a high tail water
      const As = surfArea[i] || o.minSurfArea;
      const hmax = n.inv + n.ymax + n.sur;
      if (H[i] >= hmax - 1e-9) flood[i] = Math.max(0, net[i] + lat[i] - (As * (H[i] - Hold[i])) / dt);
      else if (o.allowPonding && n.ponded > 0 && H[i] > n.inv + n.ymax) flood[i] = 0;
      vol[i] = n.type === 'storage' ? storVol(n, Math.max(0, H[i] - n.inv)) : Math.max(0, H[i] - n.inv) * As;
    }
    for (const k of links) { aMidOld[k.i] = lkAm[k.i]; }
    return converged;
  };

  // pump wet wells (junction nodes feeding a pump) get a volume from their depth for the "available" limit
  for (const n of nodes) if (n.type === 'junction' && n.links.some((k) => k.type === 'pump' && k.a === n)) n.own = Math.max(n.own || 0, o.minSurfArea);

  // ============ time loop ============
  let t = 0, steps = 0, nonConv = 0;
  const rStep = o.reportStep;
  // water in the system at the start (initial depths in the nodes, initial flow is not counted)
  for (const n of nodes) { if (n.type === 'storage') { vol[n.i] = storVol(n, n.initDepth || 0); stored0 += vol[n.i]; } }
  fillState(Sold, 0); Snew = snapState(); Snew.t = 0; Snew.nd.set(Sold.nd); Snew.lk.set(Sold.lk);
  emit(0, 0);
  let nextRep = rStep;
  while (t < T - 1e-9) {
    let dt = o.routingStep;
    if (routing === 'DYNWAVE' && o.variableStep > 0) {
      let m = Infinity;
      for (const k of links) {
        if (k.type !== 'conduit') continue;
        const [y1, y2] = linkEnds(k), ym = (y1 + y2) / 2;
        if (ym < FUDGE || ym >= k.sec.yFull * 0.999) continue;
        const A = k.sec.area(ym), Tw = k.sec.top(ym), v = Math.abs(qL[k.i]) / (A * k.nb || 1), c = Tw > 0 ? Math.sqrt((G * A) / Tw) : 0;
        m = Math.min(m, k.len / (v + c));
      }
      dt = clamp(o.variableStep * m, o.minStep, o.routingStep);
    }
    dt = Math.min(dt, T - t);
    let tNew = t + dt;
    // land on report times
    if (tNew > nextRep + 1e-9 && t < nextRep - 1e-9 && routing === 'DYNWAVE' && o.variableStep > 0) { dt = nextRep - t; tNew = nextRep; }
    if (routing === 'DYNWAVE') { const ok = dynStep(dt, tNew); if (!ok) nonConv++; } else kinStep(dt, tNew);
    steps++;
    Sold.t = Snew.t; Sold.nd.set(Snew.nd); Sold.lk.set(Snew.lk);
    fillState(Snew, tNew);
    accumulate(tNew, dt);
    while (nextRep <= tNew + 1e-9 && nextRep <= T + 1e-9) { emit(nextRep, tNew > t ? (nextRep - t) / (tNew - t) : 1); nextRep += rStep; }
    t = tNew;
    if (opts.onProgress && steps % 200 === 0 && opts.onProgress(t / T) === false) break;
  }
  // ----- summary
  let stored = 0;
  for (const n of nodes) stored += n.type === 'storage' ? vol[n.i] : 0;
  for (const k of links) if (k.type === 'conduit') stored += routing === 'DYNWAVE' ? (aMidOld[k.i] * k.len) : (k.a2 != null ? (k.sec.area(k.yUp ?? 0) + k.sec.area(k.yDn ?? 0)) / 2 * k.len * k.nb : 0);
  if (routing === 'STEADY') stored = 0;
  const summary = {
    nodes: nodes.map((n) => { const a = ns[n.i]; return { id: n.id, type: n.type, maxDepth: a.maxDepth, maxHead: a.maxHead, tMax: a.tMax, hoursFlooded: a.floodT / 3600, floodVolume: a.floodV, maxFlooding: a.maxFlood, hoursSurcharged: a.surchT / 3600, maxInflow: a.maxInflow, rim: n.inv + n.ymax }; }),
    links: links.map((k) => { const a = ls[k.i]; return { id: k.id, type: k.type, maxFlow: a.maxQ, tMax: a.tQ, maxVelocity: a.maxV, maxFill: a.maxCap, capacityRatio: a.maxRatio, hoursFull: a.fullT / 3600, hoursSurcharged: a.surchT / 3600, fullFlow: k.qFull || null }; }),
    system: { inflow: volIn, outflow: volOut, flooding: volFlood, stored, steps, notConverged: nonConv },
  };
  const rain = P.subs.reduce((s, x) => s + x.run.vol, 0);
  summary.system.runoff = rain;
  summary.system.initialStored = stored0;
  summary.system.continuityError = volIn + stored0 > 0 ? ((volIn + stored0 - volOut - volFlood - stored) / (volIn + stored0)) * 100 : 0;
  if (nonConv > 0 && routing === 'DYNWAVE') problems.push({ id: null, kind: 'network', code: 'noConverge', n: nonConv });
  for (const s of summary.nodes) if (s.hoursFlooded > 0) problems.push({ id: s.id, kind: 'node', code: 'flood', hours: s.hoursFlooded, volume: s.floodVolume });
  return { units, routing, options: o, times, nodes: rec.nodes, links: rec.links, subcatch: rec.subcatch, summary, problems, steps, wallMs: Date.now() - t0 };
}
