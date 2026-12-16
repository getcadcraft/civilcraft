/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model.js — the low-voltage project as plain data (0.12 EC.12; DOM-free): one source, boards in a tree, circuits with a device, a cable and loads.
 *
 *   project  { name, settings, source, tables: [{ id, name, cite, refC, text }], boards: [{ id, name, tag, fedFrom (the source's id | a circuit's id), diversity, equipment }],
 *              circuits: [{ id, board, number, name, poles (1 | 2 | 3), phase, feeds (a board id | null), final (true | false | null = worked out), maxDropPct, rcdMa,
 *                           device: { kind: 'mcb' | 'relay' | 'table', ratingA, curve, tms, pickupX, instX, instS, points, i2x, icuKA, i2t (the maker's let-through energy, A²s) },
 *                           cable:  { material, insulation, sizeMm2 (null = pick one), peMm2 (null = as the phase conductor), lengthM, table (a table id | ''), ambientC, kGroup, kOther, parallel, xMohmPerM },
 *                           loads:  [{ id, name, kind: 'general' | 'lighting' | 'socket' | 'motor' | 'ev', watts (each), pf, qty, factor, managedW }] }] }
 *   project also: systems, wireTypes (systems.js), demand (demand.js); source.system and each board's system name one of the systems; cable.wireType one of the wire types or ''
 *   source   { id, name, kind: 'transformer' | 'grid', volts (line to line; line to neutral for a single-phase supply), phases (3 | 1), hz, earthing: 'TN' | 'TT',
 *              kva, ukPct, pkW, upstreamMVA (the fault level in front of the transformer; null = stiff), ikMaxA, ikMinA, ik1A (earth-fault current at the origin), xr, ra, rb, device }
 *
 * REQUIREMENTS: every limit that comes from a standard, with its clause and whether it was read there. None was: each is a default the person can change.
 */
import { newId } from '../elecx/exchange.js';
import { cleanRoutes } from './trayfill.js';
import { msg } from './words.js';
import { cleanSystem, cleanWireType, supplyVolts, systemFits } from './systems.js';
import { cleanDemand } from './demand.js';

export const REQUIREMENTS = {
  // i18n-ignore: citation, as written
  cMax: { value: 1.05, unit: '', cite: 'IEC 60909-0, Table 1 (voltage factor for the highest short-circuit current, low voltage)', read: 'none' },
  // i18n-ignore: citation, as written
  cMin: { value: 0.95, unit: '', cite: 'IEC 60909-0, Table 1 (voltage factor for the lowest short-circuit current, low voltage)', read: 'none' },
  // i18n-ignore: citation, as written
  maxDropPct: { value: 5, unit: '%', cite: 'IEC 60364-5-52, Annex G (informative): 3 % for lighting, 5 % for other uses', read: 'none' },
  tFinalS: { value: 0.4, unit: 's', cite: 'IEC 60364-4-41, Table 41.1 (TN system, 120 V < U0 ≤ 230 V, final circuits)', read: 'none' },
  tDistS: { value: 5, unit: 's', cite: 'IEC 60364-4-41, 411.3.2.3 (TN system, distribution circuits)', read: 'none' },
  ttFinalS: { value: 0.2, unit: 's', cite: 'IEC 60364-4-41, Table 41.1 (TT system, 120 V < U0 ≤ 230 V, final circuits)', read: 'none' },
  ttDistS: { value: 1, unit: 's', cite: 'IEC 60364-4-41, 411.3.2.4 (TT system, distribution circuits)', read: 'none' },
  finalMaxA: { value: 32, unit: 'A', cite: 'IEC 60364-4-41, 411.3.2.2 (which final circuits the table applies to)', read: 'none' },
  // i18n-ignore: citation, as written
  evFactor: { value: 1, unit: '', cite: 'IEC 60364-7-722, 722.311 (each charging point at its rated current unless load control is used)', read: 'none' },
  // i18n-ignore: citation, as written
  arcDistanceMm: { value: 455, unit: 'mm', cite: 'Inshaw and Wilson (2004), section VI: 18 inches for low-voltage locations', read: 'secondary' },
  // i18n-ignore: citation, as written
  arcMaxS: { value: 2, unit: 's', cite: 'IEEE Std 1584 (a person moves away from an arc within about two seconds)', read: 'none' },
  // 0.12 EC.12.2
  loadFactor: { value: 1, unit: '', cite: 'A multiplier on the design current for the device and cable (1 = none). A rules pack may set it, for example 1.25 for continuous loads where the rules in force ask for it; no standard was read for the default', read: 'none' },
  // i18n-ignore: citation, as written
  thdVLimitPct: { value: 8, unit: '%', cite: 'EN 50160 (voltage characteristics of public supply: total harmonic distortion of the supply voltage up to the 40th harmonic, 8 %) and IEC 61000-2-2 compatibility level', read: 'none' },
};
export const DEFAULT_SETTINGS = { cMax: 1.05, cMin: 0.95, maxDropPct: 5, tableRefC: 30, ambientC: 30, tFinalS: 0.4, tDistS: 5, finalMaxA: 32, marginS: 0, rcdS: 0.3, ttFinalS: 0.2, ttDistS: 1,
  arcEquipment: 'panel', arcDistanceMm: 455, arcMaxS: 2, arcGrounded: true, loadFactor: 1, thdVLimitPct: 8 };
export const LOAD_KINDS = ['general', 'lighting', 'socket', 'motor', 'ev', 'heating', 'cooling', 'kitchen', 'appliance'];
export const DEVICE_KINDS = ['mcb', 'relay', 'table'];

const num = (v, d) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
const pos = (v, d) => (num(v, 0) > 0 ? Number(v) : d);
const str = (v, max = 120) => (v === null || v === undefined ? '' : String(v).slice(0, max));

export function cleanDevice(d0) {
  const d = d0 && typeof d0 === 'object' ? d0 : {};
  return { kind: DEVICE_KINDS.includes(d.kind) ? d.kind : 'mcb', ratingA: pos(d.ratingA, null), curve: str(d.curve || 'B', 4).toUpperCase(), tms: pos(d.tms, 0.1), pickupX: pos(d.pickupX, 1), instX: pos(d.instX, null), instS: pos(d.instS, 0.05),
    points: typeof d.points === 'string' ? d.points.slice(0, 4000) : Array.isArray(d.points) ? d.points.map((p) => p.join(', ')).join('\n') : '', i2x: pos(d.i2x, null), icuKA: pos(d.icuKA, null), i2t: pos(d.i2t, null),
    pointsMin: typeof d.pointsMin === 'string' ? d.pointsMin.slice(0, 4000) : Array.isArray(d.pointsMin) ? d.pointsMin.map((p) => p.join(', ')).join('\n') : '', curveName: str(d.curveName, 80) };
}
export function cleanCable(k0) {
  const k = k0 && typeof k0 === 'object' ? k0 : {};
  return { id: str(k.id) || null, material: k.material === 'al' ? 'al' : 'cu', insulation: k.insulation === 'xlpe' ? 'xlpe' : 'pvc', sizeMm2: pos(k.sizeMm2, null), peMm2: pos(k.peMm2, null), lengthM: Math.max(0, num(k.lengthM, 0)), table: str(k.table, 60),
    ambientC: num(k.ambientC, null), kGroup: pos(k.kGroup, 1), kOther: pos(k.kOther, 1), parallel: Math.max(1, Math.round(pos(k.parallel, 1))), xMohmPerM: num(k.xMohmPerM, null), method: str(k.method, 20),
    route: (Array.isArray(k.route) ? k.route : []).map((x) => str(x, 40)).filter(Boolean).slice(0, 60), odMm: pos(k.odMm, null), cores: pos(k.cores, null) ? Math.round(pos(k.cores, null)) : null, extraM: Math.max(0, num(k.extraM, 0)), kFromRoute: k.kFromRoute === true, wireType: str(k.wireType, 60) };
}
export function cleanLoad(l0) {
  const l = l0 && typeof l0 === 'object' ? l0 : {};
  return { id: str(l.id) || newId('lv'), name: str(l.name), kind: LOAD_KINDS.includes(l.kind) ? l.kind : 'general', watts: Math.max(0, num(l.watts, 0)), pf: Math.min(1, pos(l.pf, 1)), qty: Math.max(0, num(l.qty, 1)), factor: Math.min(1, pos(l.factor, 1)), managedW: pos(l.managedW, null), tag: str(l.tag, 60), harm: str(l.harm, 800) };
}
const unique = (list) => list.filter((x, i) => list.findIndex((y) => y.id === x.id) === i);
/**
 * The supply's voltage, phases and earthing are those of one system of the list. When they were typed or read from a file and no longer match
 * the system the supply names, a matching system is taken (or made), and the boards that were on the old one go with the supply.
 */
function placeSystems(systems, source, boards) {
  const old = systems.find((x) => x.id === source.system);
  if (!systemFits(old, source)) {
    let next = systems.find((x) => systemFits(x, source));
    if (!next) {
      let n = 1; while (systems.some((x) => x.id === 'sys-' + n)) n++;
      next = cleanSystem({ id: 'sys-' + n, phases: source.phases, earthing: source.earthing, [source.phases === 3 ? 'voltsLL' : 'voltsLN']: source.volts, from: 'supply' });
      systems.push(next);
    }
    if (old) {
      for (const b of boards) if (b.system === old.id) b.system = next.id;
      if (old.from === 'supply' && !boards.some((b) => b.system === old.id)) systems.splice(systems.indexOf(old), 1);
    }
    source.system = next.id;
  }
  source.volts = supplyVolts(systems.find((x) => x.id === source.system));
  for (const b of boards) if (!systems.some((x) => x.id === b.system)) b.system = source.system;
}
export function cleanProject(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const s = r.source && typeof r.source === 'object' ? r.source : {}, st = r.settings && typeof r.settings === 'object' ? r.settings : {};
  const settings = {};
  for (const [k, d] of Object.entries(DEFAULT_SETTINGS)) settings[k] = typeof d === 'number' ? (k === 'marginS' ? Math.max(0, num(st[k], d)) : (k === 'ambientC' || k === 'tableRefC' ? num(st[k], d) : pos(st[k], d))) : typeof d === 'boolean' ? (st[k] === undefined ? d : !!st[k]) : (st[k] ? String(st[k]) : d);
  const source = { id: str(s.id) || 'lv-source', name: str(s.name) || 'Supply', kind: s.kind === 'grid' ? 'grid' : 'transformer', volts: pos(s.volts, 400), phases: Number(s.phases) === 1 ? 1 : 3, hz: pos(s.hz, 50), earthing: s.earthing === 'TT' ? 'TT' : 'TN',
    kva: pos(s.kva, 630), ukPct: pos(s.ukPct, 4), pkW: pos(s.pkW, null), upstreamMVA: pos(s.upstreamMVA, null), ikMaxA: pos(s.ikMaxA, null), ikMinA: pos(s.ikMinA, null), ik1A: pos(s.ik1A, null), xr: pos(s.xr, null), ra: Math.max(0, num(s.ra, 0)), rb: Math.max(0, num(s.rb, 0)),
    device: s.device ? cleanDevice(s.device) : null };
  if (source.phases === 1) source.kind = 'grid';
  const tables = (Array.isArray(r.tables) ? r.tables : []).map((t) => ({ id: str(t.id) || newId('lv'), name: str(t.name) || 'Table', cite: str(t.cite, 300), refC: num(t.refC, settings.tableRefC), text: str(t.text, 8000) }));
  const boards = (Array.isArray(r.boards) ? r.boards : []).map((b) => ({ id: str(b.id) || newId('lv'), name: str(b.name) || 'Board', tag: str(b.tag, 60), fedFrom: b.fedFrom ? String(b.fedFrom) : source.id, diversity: Math.min(1, pos(b.diversity, 1)), equipment: str(b.equipment, 20), system: str(b.system, 60) }));
  const circuits = (Array.isArray(r.circuits) ? r.circuits : []).map((c) => ({ id: str(c.id) || newId('lv'), board: str(c.board), number: str(c.number, 20), name: str(c.name), poles: [1, 2, 3].includes(Number(c.poles)) ? Number(c.poles) : 1, phase: str(c.phase, 3).toUpperCase(),
    feeds: c.feeds ? String(c.feeds) : null, final: c.final === true || c.final === false ? c.final : null, maxDropPct: pos(c.maxDropPct, null), rcdMa: pos(c.rcdMa, null), device: cleanDevice(c.device), cable: cleanCable(c.cable), loads: (Array.isArray(c.loads) ? c.loads : []).map(cleanLoad) }));
  for (const c of circuits) if (!c.cable.id) c.cable.id = c.id + ':cable';
  // every board takes its system from the list; an older project's one voltage is read as the first system
  const systems = unique((Array.isArray(r.systems) ? r.systems : []).slice(0, 40).map(cleanSystem));
  source.system = str(s.system, 60);
  placeSystems(systems, source, boards);
  const wireTypes = unique((Array.isArray(r.wireTypes) ? r.wireTypes : []).slice(0, 40).map(cleanWireType));
  for (const c of circuits) {
    const w = wireTypes.find((x) => x.id === c.cable.wireType);
    if (w) { c.cable.material = w.material; c.cable.insulation = w.insulation; } else c.cable.wireType = '';
  }
  return { name: str(r.name) || msg('lowvolt.lib.project'), settings, source, tables, boards, circuits, routes: cleanRoutes(r.routes), systems, wireTypes, demand: cleanDemand(r.demand) };
}

/** A small plant to start from: a transformer, a main board, a sub-board, a motor, sockets, lighting and four vehicle charging points. Sizes are typed; no capacity table is included. */
export function sampleProject() {
  return cleanProject({ name: msg('lowvolt.sample.project'), source: { id: 'lv-source', name: msg('lowvolt.sample.source'), kind: 'transformer', volts: 400, phases: 3, kva: 630, ukPct: 4, pkW: 6.5, upstreamMVA: 500, earthing: 'TN', device: { kind: 'relay', ratingA: 1000, curve: 'NI', tms: 0.3, instX: 8, instS: 0.1 } },
    boards: [{ id: 'lv-main', name: msg('lowvolt.sample.main'), tag: 'MDB', fedFrom: 'lv-source', equipment: 'switchgear' }, { id: 'lv-sub1', name: msg('lowvolt.sample.workshop'), tag: 'DB1', fedFrom: 'lv-c1', equipment: 'panel' }],
    circuits: [
      { id: 'lv-c1', board: 'lv-main', number: '1', name: msg('lowvolt.sample.feeder'), poles: 3, phase: 'ABC', feeds: 'lv-sub1', device: { kind: 'relay', ratingA: 160, curve: 'VI', tms: 0.2, instX: 10, instS: 0.05 }, cable: { material: 'cu', insulation: 'xlpe', sizeMm2: 70, peMm2: 35, lengthM: 60 } },
      { id: 'lv-c2', board: 'lv-main', number: '2', name: msg('lowvolt.sample.charging'), poles: 3, phase: 'ABC', device: { kind: 'mcb', ratingA: 63, curve: 'C' }, cable: { material: 'cu', insulation: 'xlpe', sizeMm2: 16, peMm2: 16, lengthM: 40 }, loads: [{ id: 'lv-l1', name: msg('lowvolt.sample.chargepoints'), kind: 'ev', watts: 11000, pf: 0.99, qty: 4, factor: 1, managedW: 33000 }] },
      { id: 'lv-c3', board: 'lv-sub1', number: '1', name: msg('lowvolt.sample.compressor'), poles: 3, phase: 'ABC', device: { kind: 'mcb', ratingA: 32, curve: 'C' }, cable: { material: 'cu', insulation: 'pvc', sizeMm2: 6, peMm2: 6, lengthM: 25 }, loads: [{ id: 'lv-l2', name: msg('lowvolt.sample.compmotor'), kind: 'motor', watts: 11000, pf: 0.85 }] },
      { id: 'lv-c4', board: 'lv-sub1', number: '2', name: msg('lowvolt.sample.sockets'), poles: 1, phase: 'A', rcdMa: 30, device: { kind: 'mcb', ratingA: 16, curve: 'B' }, cable: { material: 'cu', insulation: 'pvc', sizeMm2: 2.5, peMm2: 2.5, lengthM: 30 }, loads: [{ id: 'lv-l3', name: msg('lowvolt.sample.outlets'), kind: 'socket', watts: 2300, pf: 1 }] },
      { id: 'lv-c5', board: 'lv-sub1', number: '3', name: msg('lowvolt.sample.lighting'), poles: 1, phase: 'B', maxDropPct: 3, device: { kind: 'mcb', ratingA: 10, curve: 'B' }, cable: { material: 'cu', insulation: 'pvc', sizeMm2: 1.5, peMm2: 1.5, lengthM: 45 }, loads: [{ id: 'lv-l4', name: msg('lowvolt.sample.luminaires'), kind: 'lighting', watts: 60, pf: 0.95, qty: 20 }] },
    ] });
}
