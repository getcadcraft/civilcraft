/* SPDX-License-Identifier: Apache-2.0 */
/**
 * network.js — CivilCraft's pipe network (project.state.network) to the routing model and back (WaterWorks sewer, WN.18). DOM-free; CivilCraft's solvers are called through configure().
 *
 *   fromNetwork(net, units, opts) → { model, notes[] }
 *     structures → junctions (outfalls where no pipe leaves: free, or fixed at hydro.tailwater); invert = the lowest pipe invert at the structure (minus its sump); depth to rim;
 *       manhole area from the structure diameter; pipes → circular conduits (length from the plan, Manning n from hydro.js nOf, offsets from the node invert);
 *     opts.kind 'storm' | 'sanitary' | 'both'
 *       storm: every catchment gives its runoff hydrograph at its structure — CivilCraft's catchmentHydrograph (storm-route.js) under the design storm: opts.storm = { type 'idf'|'constant'|'chicago'|'series',
 *              minutes, intensity, steps, r } (default the IDF at the longest time of concentration, rain.js alternatingBlock)
 *       sanitary: each structure's sew load gives a dry-weather flow (people × per-capita flow, peaked when opts.peak), plus infiltration; opts.rdii: [{ node, area, rtk, gage }] with opts.gages
 *     opts.options → routing options; opts.rimOf(structure) for structures without a rim
 */
import { hostOf } from './util.js';
import { chicagoStorm } from './hydrology.js';

const per = (u) => (u === 'm' ? 1000 : 12);

export function fromNetwork(net, units = 'ft', opts = {}) {
  const H = hostOf(), notes = [], pp = per(units);
  const hy = H.hydro.cleanHydro(net.hydro, units);
  const sw = H.sewer.cleanSewer(net.sewer, units);
  const rimOf = opts.rimOf || ((s) => s.rim);
  const sBy = new Map(net.structures.map((s) => [s.id, s]));
  const outs = new Map(), ins = new Map();
  for (const p of net.pipes) { (outs.get(p.from) || outs.set(p.from, []).get(p.from)).push(p); (ins.get(p.to) || ins.set(p.to, []).get(p.to)).push(p); }
  const nodes = [];
  for (const s of net.structures) {
    const invs = [...(outs.get(s.id) || []).map((p) => p.invUp), ...(ins.get(s.id) || []).map((p) => p.invDn)].filter(Number.isFinite);
    if (!invs.length) { notes.push({ id: s.id, code: 'unconnected' }); continue; }
    const inv = Math.min(...invs) - (Number(s.sumpDepth) || 0);
    const rim = rimOf(s);
    const isOut = !(outs.get(s.id) || []).length;
    const dia = (Number(s.dia) || (units === 'm' ? 1200 : 48)) / pp;
    const n = { id: s.id, name: s.name, x: s.x, y: s.y, type: isOut ? 'outfall' : 'junction', invert: inv, maxDepth: Number.isFinite(rim) ? Math.max(0.1, rim - inv) : 0, own: Math.PI * dia * dia / 4, inflows: [], surcharge: 0 };
    if (!Number.isFinite(rim)) { n.maxDepth = 1e6; notes.push({ id: s.id, code: 'norim' }); }
    if (isOut) n.outfall = Number.isFinite(hy.tailwater) ? { kind: 'fixed', stage: hy.tailwater } : { kind: 'free' };
    nodes.push(n);
  }
  const nById = new Map(nodes.map((n) => [n.id, n]));
  const links = [];
  for (const p of net.pipes) {
    const a = nById.get(p.from), b = nById.get(p.to), sa = sBy.get(p.from), sb = sBy.get(p.to);
    if (!a || !b || !Number.isFinite(p.invUp) || !Number.isFinite(p.invDn)) { notes.push({ id: p.id, code: 'noinvert' }); continue; }
    const len = Math.hypot(sb.x - sa.x, sb.y - sa.y);
    const D = (Number(p.dia) || (units === 'm' ? 300 : 12)) / pp;
    links.push({ id: p.id, name: p.name, type: 'conduit', from: p.from, to: p.to, length: len, n: (H.hydro.nOf ? H.hydro.nOf(p, net.sewer && opts.kind === 'sanitary' ? { ...hy, n: sw.n } : hy) : hy.n) || 0.013,
      shape: 'CIRCULAR', g: [D, 0, 0, 0], barrels: 1, offUp: Math.max(0, p.invUp - a.invert), offDn: Math.max(0, p.invDn - b.invert), kEntry: 0, kExit: 0, kAvg: 0 });
  }
  const kind = opts.kind || 'storm', model = { units, title: net.name || 'Network', options: { routing: 'DYNWAVE', ...(opts.options || {}) }, nodes, links, subcatch: [], gages: opts.gages || {} };
  const dur = model.options.duration || 3 * 3600;
  if (kind === 'storm' || kind === 'both') {
    const cs = (net.catchments || []).filter((c) => nById.has(c.to));
    if (cs.length) {
      const st = opts.storm || { type: 'idf' };
      const tcMax = Math.max(hy.minTc, ...cs.map((c) => c.tc));
      const minutes = st.minutes || Math.max(tcMax, 10);
      let steps;                                                     // [[min, intensity]]
      if (st.type === 'constant') steps = [[0, st.intensity], [minutes, 0]];
      else if (st.type === 'series') steps = st.steps;
      else if (st.type === 'chicago') steps = chicagoStorm(hy.idf, minutes, st.step || 5, st.r ?? 0.4);
      else { const ab = H.rain.alternatingBlock((t) => H.hydro.idf(t, hy), minutes, st.step || 5); steps = [...ab.map((x) => [x.t, x.i]), [minutes, 0]]; }
      const dt = 60;                                                 // seconds on the hydrograph grid (one minute)
      const endMin = Math.max(minutes + tcMax * 2 + 10, dur / 60);
      const nsteps = Math.ceil(endMin) + 1;
      for (const c of cs) {
        // CivilCraft's time-area hydrograph (storm-route.js catchmentHydrograph) is for one constant intensity: each block of the storm is run through it and the blocks are added, shifted to where they start
        const CA = c.C * H.hydro.catchmentArea(c.pts, units), tc = Math.max(c.tc, 1), q = new Array(nsteps).fill(0);
        for (let k = 0; k < steps.length - 1; k++) {
          const i = steps[k][1], t0 = steps[k][0], len = steps[k + 1][0] - t0;
          if (!(i > 0) || !(len > 0)) continue;
          const h = H.stormRoute.catchmentHydrograph({ CA, tc, i, duration: len, dt: 1, steps: nsteps, units });
          for (let j = 0; j + t0 < nsteps; j++) q[Math.round(j + t0)] += h[j];
        }
        model.nodes.find((n) => n.id === c.to).inflows.push({ kind: 'flow', series: q.map((v, j) => [j * dt, v]) });
      }
      model.options.duration = Math.max(dur, endMin * 60);
    } else notes.push({ code: 'nocatchments' });
  }
  if (kind === 'sanitary' || kind === 'both') {
    for (const s of net.structures) {
      const l = H.sewer.cleanSewLoad(s.sew), n = nById.get(s.id); if (!l || !n) continue;
      const qAvg = units === 'm' ? (l.pop * sw.perCap) / 1000 / 86400 : (l.pop * sw.perCap * H.sewer.GAL_FT3) / 86400;
      const qInf = units === 'm' ? (l.area * sw.infil) / 1000 : (l.area * sw.infil * H.sewer.GAL_FT3) / 86400;
      const pf = opts.peak ? H.sewer.peakingFactor(l.pop, sw) : 1;
      n.inflows.push({ kind: 'dwf', avg: qAvg * pf + qInf, pattern: opts.peak ? null : (opts.pattern || null) });
    }
    for (const r of opts.rdii || []) { const n = nById.get(r.node); if (n) n.inflows.push({ kind: 'rdii', gage: r.gage, area: r.area, rtk: r.rtk }); }
  }
  return { model, notes };
}
