/* SPDX-License-Identifier: Apache-2.0 */
/**
 * bimcraft.js — BimCraft's circuits (0.12 FX.480, elec-circuits.js, another session's code: read, never edited) to and from the exchange format
 * (0.12 EC.5). DOM-free; no model access here: the add-on's BimCraft adapter reads the rows with FX.480's own readers and hands them in, and
 * applies the changes this file lists.
 *
 * The shapes read (elec-circuits.js header, readCircuits / checkCircuits; res-elec.js readDevices):
 *   circuit  { guid, name, number, panel (the board's GlobalId), poles, phase, volts, breakerA, material ('cu' | 'al'), size (label), lengthM, breaker, cable, devices: [guid] }
 *   checked  { guid, volts, lengthM, watts, … }   the same circuit as checkCircuits works it out (volts and the cable's route length filled in)
 *   device   { guid, kind ('board…' = a panel), tag, load (W), level }
 * Ids: the circuit, panel and load ids are the IFC GlobalIds, which BimCraft never changes; a cable's id is its cable segment's GlobalId.
 *
 *   fromBim({ circuits, checked, devices, file, at }) → the exchange doc
 *   bimChanges(doc, current) → { changes: [{ guid, name, ch: { name?, number?, poles?, phase?, breakerA?, material?, size?, lengthM? }, fields }],
 *                               onlyThere: [circuit ids the file has and the model does not], onlyHere: [guids the model has and the file does not] }
 *   BIM_FIELDS   what BimCraft's circuits carry and the calculation also holds (a circuit's voltage is the supply's there, and a load's kind is
 *                BimCraft's own word, so neither is compared), for exchange.diff(mine, theirs, BIM_FIELDS)
 */
import { clean, FORMAT, VERSION } from './exchange.js';
import { parseSize, sizeMm2, metricLabel } from './sizes.js';

export const BIM_FIELDS = { panels: ['name', 'tag'], circuits: ['panel', 'number', 'name', 'poles', 'phase', 'device.ratingA', 'loads'], cables: ['material', 'sizeMm2', 'lengthM'], loads: ['name', 'tag', 'watts'] };
const isBoard = (kind) => /^board/.test(String(kind || ''));

export function fromBim({ circuits = [], checked = [], devices = [], file = '', at = '' } = {}) {
  const byGuid = new Map(devices.map((d) => [d.guid, d])), chk = new Map(checked.map((r) => [r.guid, r]));
  const doc = { format: FORMAT, version: VERSION, origin: { app: 'bimcraft', tool: 'circuits', file, at }, sources: [], panels: [], circuits: [], cables: [], loads: [] };
  const usedLoads = new Set();
  for (const d of devices) if (isBoard(d.kind)) doc.panels.push({ id: d.guid, name: d.tag || d.kind, tag: d.tag || '', fedFrom: null, volts: null, phases: 3, ext: { bimcraft: { kind: d.kind, level: d.level || '' } } });
  for (const c of circuits) {
    const r = chk.get(c.guid) || {};
    const volts = Number(c.volts) > 0 ? Number(c.volts) : Number(r.volts) > 0 ? Number(r.volts) : null;
    const typed = Number(c.lengthM) > 0, lengthM = typed ? Number(c.lengthM) : Number(r.lengthM) > 0 ? Number(r.lengthM) : null;
    const cableId = c.cable || c.guid + ':cable', sz = parseSize(c.size);
    doc.cables.push({ id: cableId, material: c.material === 'al' ? 'al' : 'cu', insulation: 'pvc', sizeMm2: sz ? sz.mm2 : null, size: sz ? sz.label : '', peMm2: null, cores: c.poles === 3 ? 4 : c.poles === 2 ? 3 : 2, lengthM, method: '', parallel: 1,
      ext: { bimcraft: { lengthTyped: typed } } });
    const loads = (c.devices || []).filter((g) => byGuid.has(g) && !isBoard(byGuid.get(g).kind));
    loads.forEach((g) => usedLoads.add(g));
    doc.circuits.push({ id: c.guid, panel: c.panel || null, number: String(c.number ?? ''), name: c.name || '', poles: c.poles || 1, phase: c.phase || '', volts, feeds: null,
      device: { kind: 'breaker', ratingA: Number(c.breakerA) > 0 ? Number(c.breakerA) : null, curve: '' }, cable: cableId, loads, ext: { bimcraft: { breaker: c.breaker || '' } } });
  }
  for (const g of usedLoads) { const d = byGuid.get(g); doc.loads.push({ id: g, name: d.tag || d.kind, tag: d.tag || '', kind: d.kind, watts: Number(d.load) > 0 ? Number(d.load) : 0, pf: null, qty: 1 }); }
  return clean(doc);
}

const near = (a, b) => Math.abs(Number(a) - Number(b)) <= 1e-6 * Math.max(1, Math.abs(Number(a)), Math.abs(Number(b)));
/** What to change in the model so its circuits say what the file says: only circuits the model already has, only fields BimCraft's circuits carry. */
export function bimChanges(doc, current) {
  const want = clean(doc), have = clean(current), changes = [], onlyThere = [], onlyHere = [];
  const cur = new Map(have.circuits.map((c) => [c.id, c])), curCable = new Map(have.cables.map((k) => [k.id, k])), newCable = new Map(want.cables.map((k) => [k.id, k]));
  for (const c of want.circuits) {
    const m = cur.get(c.id);
    if (!m) { onlyThere.push(c.id); continue; }
    const ch = {}, fields = [];
    const set = (key, field, to) => { ch[key] = to; fields.push(field); };
    if (c.name !== m.name) set('name', 'name', c.name);
    if (c.number !== m.number && c.number) set('number', 'number', c.number);
    if (c.poles !== m.poles) set('poles', 'poles', c.poles);
    if (c.phase !== m.phase) set('phase', 'phase', c.phase);
    if (c.device.ratingA !== null && (m.device.ratingA === null || !near(c.device.ratingA, m.device.ratingA))) set('breakerA', 'device.ratingA', c.device.ratingA);
    const k = newCable.get(c.cable), mk = curCable.get(m.cable);
    if (k && mk) {
      if (k.material !== mk.material) set('material', 'cable.material', k.material);
      const a = k.sizeMm2 ?? sizeMm2(k.size);
      if (a !== null && (mk.sizeMm2 === null || !near(a, mk.sizeMm2))) set('size', 'cable.sizeMm2', k.size && sizeMm2(k.size) !== null && near(sizeMm2(k.size), a) ? k.size : metricLabel(a));
      if (k.lengthM !== null && (mk.lengthM === null || !near(k.lengthM, mk.lengthM))) set('lengthM', 'cable.lengthM', k.lengthM);
    }
    if (fields.length) changes.push({ guid: c.id, name: m.name || c.name, ch, fields });
  }
  const there = new Set(want.circuits.map((c) => c.id));
  for (const c of have.circuits) if (!there.has(c.id)) onlyHere.push(c.id);
  return { changes, onlyThere, onlyHere };
}
