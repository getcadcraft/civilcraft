/* SPDX-License-Identifier: Apache-2.0 */
/**
 * exchange.js — the low-voltage project to and from the electrical exchange format (0.12 EC.5, lib/elecx; DOM-free).
 * What the exchange format has no field for (the capacity table chosen, correction factors, the device's curve settings, the residual current
 * device, the drop limit) rides in `ext.lowvolt` of each object, so a file that goes out and comes back is the same project. Ids never change.
 *
 *   toExchange(project, { result, app, file, at }) → doc        result (calculate()) fills in the sizes it picked
 *   fromExchange(doc, base) → project                          base = the project to keep settings, tables and the source from
 *   LOWVOLT_FIELDS                                              what this side carries, for exchange.diff
 */
import { clean, FORMAT, VERSION } from '../elecx/exchange.js';
import { metricLabel, sizeMm2 } from '../elecx/sizes.js';
import { cleanProject } from './model.js';

export const LOWVOLT_FIELDS = { sources: ['name', 'kind', 'volts', 'phases', 'earthing', 'kva', 'ukPct'], panels: ['name', 'tag', 'fedFrom'], circuits: ['panel', 'number', 'name', 'poles', 'phase', 'feeds', 'device.kind', 'device.ratingA', 'device.curve', 'loads'],
  cables: ['material', 'insulation', 'sizeMm2', 'peMm2', 'lengthM', 'parallel'], loads: ['name', 'kind', 'watts', 'pf', 'qty'] };
const DEV_OUT = { mcb: 'mcb', relay: 'relay', table: 'other' }, DEV_IN = { mcb: 'mcb', relay: 'relay', fuse: 'table', breaker: 'mcb', other: 'table' };

export function toExchange(project, { result = null, app = '', file = '', at = '' } = {}) {
  const p = cleanProject(project), s = p.source, row = new Map(result ? result.circuits.map((r) => [r.id, r]) : []);
  const three = s.phases === 3, U0 = three ? s.volts / Math.sqrt(3) : s.volts;
  const doc = { format: FORMAT, version: VERSION, origin: { app, tool: 'lowvolt', file, at }, name: p.name,
    sources: [{ id: s.id, name: s.name, kind: s.kind, volts: s.volts, phases: s.phases, hz: s.hz, earthing: s.earthing, kva: s.kind === 'transformer' ? s.kva : null, ukPct: s.kind === 'transformer' ? s.ukPct : null, pkW: s.pkW, upstreamKA: null, ikA: s.ikMaxA, xr: s.xr,
      ext: { lowvolt: { upstreamMVA: s.upstreamMVA, ikMinA: s.ikMinA, ik1A: s.ik1A, ra: s.ra, rb: s.rb, device: s.device } } }],
    panels: p.boards.map((b) => ({ id: b.id, name: b.name, tag: b.tag, fedFrom: b.fedFrom, volts: s.volts, phases: s.phases, ext: { lowvolt: { diversity: b.diversity, equipment: b.equipment, system: b.system } } })),
    circuits: [], cables: [], loads: [], ext: { lowvolt: { routes: p.routes, systems: p.systems, wireTypes: p.wireTypes, demand: p.demand, system: s.system } } };   // the route segments ride at the top, for a live link between two Low-voltage panels (EC.5.2)
  for (const c of p.circuits) {
    const k = c.cable, r = row.get(c.id), mm2 = k.sizeMm2 || (r && r.mm2) || null, cableId = k.id || c.id + ':cable';
    doc.cables.push({ id: cableId, material: k.material, insulation: k.insulation, sizeMm2: mm2, size: mm2 ? metricLabel(mm2) : '', peMm2: k.peMm2, cores: null, lengthM: k.lengthM, method: k.method, parallel: k.parallel,
      ext: { lowvolt: { table: k.table, ambientC: k.ambientC, kGroup: k.kGroup, kOther: k.kOther, xMohmPerM: k.xMohmPerM, picked: !k.sizeMm2 && !!mm2, wireType: k.wireType, route: k.route, odMm: k.odMm, cores: k.cores, extraM: k.extraM, kFromRoute: k.kFromRoute } } });
    const d = c.device, dev = { kind: DEV_OUT[d.kind], ratingA: d.ratingA, curve: d.kind === 'table' ? '' : d.curve };
    if (d.kind === 'table' && d.points) dev.points = d.points.split(/\r?\n/).map((l) => l.split(/[,;\s]+/).map(Number)).filter((q) => q[0] > 0 && q[1] > 0).map((q) => [q[0], q[1]]);
    doc.circuits.push({ id: c.id, panel: c.board, number: c.number, name: c.name, poles: c.poles, phase: c.phase, volts: c.poles === 1 ? U0 : s.volts, feeds: c.feeds, device: dev, cable: cableId, loads: c.loads.map((l) => l.id),
      ext: { lowvolt: { final: c.final, maxDropPct: c.maxDropPct, rcdMa: c.rcdMa, device: { tms: d.tms, pickupX: d.pickupX, instX: d.instX, instS: d.instS, i2x: d.i2x, icuKA: d.icuKA, i2t: d.i2t, pointsMin: d.pointsMin, curveName: d.curveName } } } });
    for (const l of c.loads) doc.loads.push({ id: l.id, name: l.name, tag: l.tag, kind: l.kind, watts: l.watts, pf: l.pf, qty: l.qty, ext: { lowvolt: { factor: l.factor, managedW: l.managedW, harm: l.harm } } });
  }
  return clean(doc);
}

/**
 * only = { kind: [fields] } the sending side really carries (lib/elecx BIM_FIELDS for BimCraft); a field it does not carry keeps the base project's
 * value for an object the base already has. Null = the file carries everything it has.
 */
export function fromExchange(doc, base = null, only = null) {
  const d = clean(doc), b = cleanProject(base || {});
  const lv = (o) => (o && o.ext && o.ext.lowvolt) || {};
  const has = (kind, field) => !only || (Array.isArray(only[kind]) && only[kind].includes(field));
  /** theirs when the sender carries the field (or we have nothing), else ours. */
  const take = (kind, field, theirs, mine) => (mine === undefined || (has(kind, field) && theirs !== null && theirs !== undefined) ? (theirs ?? mine) : mine);
  const oldC = new Map(b.circuits.map((c) => [c.id, c])), oldB = new Map(b.boards.map((x) => [x.id, x])), oldL = new Map(b.circuits.flatMap((c) => c.loads).map((l) => [l.id, l]));
  const cables = new Map(d.cables.map((k) => [k.id, k])), loads = new Map(d.loads.map((l) => [l.id, l]));
  const s = d.sources[0], sx = lv(s);
  const source = s ? { ...b.source, id: s.id, name: s.name || b.source.name, kind: s.kind === 'generator' ? 'grid' : s.kind, volts: s.volts ?? b.source.volts, phases: s.phases, hz: s.hz ?? b.source.hz, earthing: /^TT/i.test(s.earthing) ? 'TT' : 'TN', kva: s.kva ?? b.source.kva, ukPct: s.ukPct ?? b.source.ukPct, pkW: s.pkW ?? b.source.pkW,
    ikMaxA: s.ikA ?? b.source.ikMaxA, xr: s.xr ?? b.source.xr, ...(Object.keys(sx).length ? { upstreamMVA: sx.upstreamMVA, ikMinA: sx.ikMinA, ik1A: sx.ik1A, ra: sx.ra, rb: sx.rb, device: sx.device } : {}) } : b.source;
  const ids = new Set(d.circuits.map((c) => c.id)), feedOk = (f) => !!f && (ids.has(f) || f === source.id);
  const boards = d.panels.map((p) => { const o = oldB.get(p.id) || {}, x = lv(p); return { id: p.id, name: p.name || p.tag || o.name || 'Board', tag: p.tag, fedFrom: feedOk(p.fedFrom) && (has('panels', 'fedFrom') || !feedOk(o.fedFrom)) ? p.fedFrom : feedOk(o.fedFrom) ? o.fedFrom : source.id, diversity: x.diversity ?? o.diversity ?? 1, equipment: x.equipment ?? o.equipment ?? '', system: x.system ?? o.system ?? '' }; });
  const fedBy = new Map(boards.map((p) => [p.fedFrom, p.id]));
  const LOADS = ['general', 'lighting', 'socket', 'motor', 'ev', 'heating', 'cooling', 'kitchen', 'appliance'];
  const loadKind = (k, mine) => (LOADS.includes(k) ? k : /^(luminaire|downlight)/.test(k || '') ? 'lighting' : /^socket/.test(k || '') ? 'socket' : /^evcharger/.test(k || '') ? 'ev' : /^(motor|pump|fan)/.test(k || '') ? 'motor' : (mine || 'general'));
  const circuits = d.circuits.map((c) => {
    const o = oldC.get(c.id), x = lv(c), k = cables.get(c.cable) || {}, kx = lv(k), ok = (o && o.cable) || {}, od = (o && o.device) || {}, xd = x.device || {};
    const mine = (v) => (o ? v : undefined);
    let kind = DEV_IN[c.device.kind] || 'mcb';
    if (o && !has('circuits', 'device.kind')) kind = od.kind;
    const points = c.device.points && c.device.points.length ? c.device.points : null;
    if (kind === 'table' && !points && !od.points) kind = 'mcb';
    return { id: c.id, board: c.panel, number: c.number, name: c.name, poles: c.poles, phase: c.phase, feeds: fedBy.get(c.id) || null, final: x.final ?? (o ? o.final : null), maxDropPct: x.maxDropPct ?? (o ? o.maxDropPct : null), rcdMa: x.rcdMa ?? (o ? o.rcdMa : null),
      device: { ...od, ...xd, kind, ratingA: c.device.ratingA ?? od.ratingA, curve: take('circuits', 'device.curve', c.device.curve || null, mine(od.curve)) || 'B', ...(points ? { points } : {}) },
      cable: { id: k.id || null, material: take('cables', 'material', k.material, mine(ok.material)), insulation: take('cables', 'insulation', k.insulation, mine(ok.insulation)), sizeMm2: kx.picked ? null : take('cables', 'sizeMm2', k.sizeMm2 ?? sizeMm2(k.size), mine(ok.sizeMm2)),
        peMm2: take('cables', 'peMm2', k.peMm2, mine(ok.peMm2)), lengthM: take('cables', 'lengthM', k.lengthM, mine(ok.lengthM)) ?? 0, table: kx.table ?? ok.table ?? '', ambientC: kx.ambientC ?? ok.ambientC ?? null, kGroup: kx.kGroup ?? ok.kGroup ?? 1, kOther: kx.kOther ?? ok.kOther ?? 1,
        wireType: kx.wireType ?? ok.wireType ?? '', parallel: take('cables', 'parallel', k.parallel, mine(ok.parallel)) ?? 1, xMohmPerM: kx.xMohmPerM ?? ok.xMohmPerM ?? null, method: k.method || ok.method || '',
          route: kx.route ?? ok.route ?? [], odMm: kx.odMm ?? ok.odMm ?? null, cores: kx.cores ?? ok.cores ?? null, extraM: kx.extraM ?? ok.extraM ?? 0, kFromRoute: kx.kFromRoute ?? ok.kFromRoute ?? false },
      loads: c.loads.map((id) => { const l = loads.get(id) || {}, ol = oldL.get(id), lx = lv(l), m = (v) => (ol ? v : undefined);
        return { id, name: l.name || (ol && ol.name) || '', tag: l.tag || '', kind: loadKind(l.kind, ol && ol.kind), watts: take('loads', 'watts', l.watts, m(ol && ol.watts)) ?? 0, pf: take('loads', 'pf', l.pf, m(ol && ol.pf)) ?? 1, qty: take('loads', 'qty', l.qty, m(ol && ol.qty)) ?? 1, factor: lx.factor ?? (ol ? ol.factor : 1), managedW: lx.managedW ?? (ol ? ol.managedW : null), harm: lx.harm ?? (ol ? ol.harm : '') }; }) };
  });
  // systems and wire types the file names and this project lacks come with it; a project started from the file takes its demand rules too
  const top = lv(d), more = (mine, theirs) => [...mine, ...(Array.isArray(theirs) ? theirs : []).filter((x) => x && !mine.some((y) => y.id === x.id))];
  if (!base) return cleanProject({ name: typeof d.name === 'string' && d.name ? d.name : b.name, settings: b.settings, tables: b.tables, routes: b.routes, source: { ...source, system: top.system || '' }, boards, circuits, systems: Array.isArray(top.systems) ? top.systems : [], wireTypes: top.wireTypes, demand: top.demand });
  return cleanProject({ name: b.name, settings: b.settings, tables: b.tables, routes: b.routes, source, boards, circuits, systems: more(b.systems, top.systems), wireTypes: more(b.wireTypes, top.wireTypes), demand: b.demand });
}
