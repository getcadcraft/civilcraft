/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rack.js — rack elevation and the patch-panel and switch-port schedules, all from the connection model (0.13 LVS.6; DOM-free, mm).
 *
 * RACK UNITS. A rack unit (1 U) is 44.45 mm (1.75 in) and the mounting width is 482.6 mm (19 in), the figures of the 19-inch rack standard (EIA-310, IEC 60297);
 * quoted from public summaries, NOT checked against the standard's text. A device is as many units tall as its height (size[2]) comes to in whole units, at least 1.
 * A rack has `units` (its height in U); a device in a rack has `parent` = the rack and `rackU` = the lowest unit it takes (1 = the bottom unit, null = not placed yet).
 *
 *   unitsOf(device) · rackLayout(model, rackId) → { rack, units, slots, free, unplaced, overlaps, beyond, usedU, freeU, loadW, loadUnknown }
 *   placeInRack(model, deviceId, rackId, u) · removeFromRack(model, deviceId) · autoRack(model, rackId) → { placed, failed }   (all through the model's own setFields)
 *   rackEnts(model, rackId, { t }) → neutral entities of the front elevation (see cabinet-draw.js: SVG and DXF)
 *   patchSchedule(model, rackId?) → rows per jack of every patch panel (a passive device with jacks, or the rack's own jacks): rear cable and field device, front patch cord and port
 *   switchPorts(model, switchId, checks?) → rows per switch port: what it feeds across patch panels, cable length, PoE type and the PoE run's figures from runChecks
 *   switches(model, rackId?) · scheduleCsv(columns, rows)
 */
import { node, portRef, parseRef, fail, setFields, portOf, cable } from './model.js';
import { deviceType } from './catalog.js';
import { follow, classify } from './cabinet.js';
import { toCsv } from '../cabinet3d/terminals.js';

export const U_MM = 44.45;
export const RACK_W_MM = 482.6;
export const unitsOf = (d) => Math.max(1, Math.round((Number(d.size && d.size[2]) || U_MM) / U_MM));
const r1 = (v) => Math.round(v * 10) / 10;
const connsOf = (model, ref) => model.connections.filter((c) => c.a === ref || c.b === ref);
const isRack = (n) => !!n && n.kind === 'rack';

export function rackLayout(model, rackId) {
  const rack = node(model, rackId);
  if (!isRack(rack)) return null;
  const inRack = model.devices.filter((d) => d.parent === rackId);
  const slots = [], unplaced = [], beyond = [], overlaps = [];
  for (const d of inRack) {
    if (!d.rackU) { unplaced.push(d); continue; }
    const h = unitsOf(d), s = { device: d, id: d.id, name: d.name, tag: d.tag, u0: d.rackU, u1: d.rackU + h - 1, height: h, color: d.color };
    slots.push(s);
    if (s.u1 > rack.units) beyond.push(d);
  }
  slots.sort((a, b) => a.u0 - b.u0);
  for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) if (slots[j].u0 <= slots[i].u1 && slots[i].u0 <= slots[j].u1) overlaps.push([slots[i].device, slots[j].device]);
  const taken = new Array(rack.units + 2).fill(false);
  for (const s of slots) for (let u = s.u0; u <= Math.min(s.u1, rack.units); u++) taken[u] = true;
  const free = [];
  for (let u = 1; u <= rack.units; u++) if (!taken[u]) { const last = free[free.length - 1]; if (last && last.u1 === u - 1) last.u1 = u; else free.push({ u0: u, u1: u }); }
  const usedU = taken.slice(1, rack.units + 1).filter(Boolean).length;
  const placedDraw = slots.map((s) => s.device.drawW);
  return { rack, units: rack.units, slots, free, unplaced, overlaps, beyond, usedU, freeU: rack.units - usedU, loadW: r1(placedDraw.filter(Number.isFinite).reduce((a, v) => a + v, 0)), loadUnknown: placedDraw.filter((v) => !Number.isFinite(v)).length };
}

/** Put a device into a rack with its lowest unit at `u` (1 = bottom). Refuses a unit that is off the rack or already taken. */
export function placeInRack(model, deviceId, rackId, u) {
  const d = model.devices.find((x) => x.id === deviceId), rack = node(model, rackId);
  if (!d) throw fail('syscabling.err.unknownid');
  if (!isRack(rack)) throw fail('syscabling.err.notrack');
  const at = Math.round(Number(u));
  if (!(at >= 1)) throw fail('syscabling.err.racku');
  const h = unitsOf(d);
  if (at + h - 1 > rack.units) throw fail('syscabling.err.rackbeyond');
  for (const o of model.devices) if (o.id !== d.id && o.parent === rackId && o.rackU && o.rackU <= at + h - 1 && at <= o.rackU + unitsOf(o) - 1) throw fail('syscabling.err.rackoverlap');
  setFields(model, d.id, { parent: rackId, rackU: at });
  return d;
}
/** Take a device out of its unit (it stays in the rack, not placed). */
export function removeFromRack(model, deviceId) {
  const d = model.devices.find((x) => x.id === deviceId);
  if (!d) throw fail('syscabling.err.unknownid');
  setFields(model, d.id, { rackU: null });
  return d;
}

/** The order a first fill goes in, bottom to top (a default practice, not a rule): power supplies, recorders and amplifiers, switches, patch panels. */
const rank = (d) => (d.ifc === 'IFCTRANSFORMER' || /^psu|ups/i.test(d.typeId) ? 0 : d.passive ? 4 : d.poeBudgetW > 0 || /switch/i.test(d.typeId) ? 3 : 1);
/** Give every device of the rack that has no unit the first free spot from the bottom that fits, in the order above. → { placed: [ids], failed: [ids] } */
export function autoRack(model, rackId) {
  const L = rackLayout(model, rackId);
  if (!L) throw fail('syscabling.err.notrack');
  const placed = [], failed = [];
  for (const d of L.unplaced.slice().sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id, 'en', { numeric: true }))) {
    const h = unitsOf(d), now = rackLayout(model, rackId);
    const spot = now.free.map((r) => ({ r, len: r.u1 - r.u0 + 1 })).find((x) => x.len >= h);
    if (spot) { setFields(model, d.id, { rackU: spot.r.u0 }); placed.push(d.id); } else failed.push(d.id);
  }
  return { placed, failed };
}

const mix = (hex, k) => { const n = parseInt(String(hex).slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * k)); return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join(''); };
// i18n-ignore: the English of the language keys syscabling.rack.kind.<kind> (used when no t is given: Node tests); RJ45 and SFP are protocol terms
const KIND_WORD = { rj45: 'RJ45', sfp: 'SFP', jack: 'jack', 'dc-in': 'DC in', 'dc-out': 'DC out', 'ac-in': 'AC in' };
const WORDED = new Set(['jack', 'dc-in', 'dc-out', 'ac-in']);
const kindWord = (k, t) => (t && WORDED.has(k) ? t('syscabling.rack.kind.' + k) : KIND_WORD[k] || k);

/**
 * The front elevation as neutral entities: the rack's two posts and frame, a number on every unit, free units outlined, each placed device as a box over its units
 * (a device that overlaps another or runs past the top is drawn red) with its name and a short port summary, and the rack's name above.
 * The box of a device carries `data-sc-dev` = its id for a click.
 */
export function rackEnts(model, rackId, { t } = {}) {
  const L = rackLayout(model, rackId);
  if (!L) return [];
  const ents = [], top = L.units * U_MM, X0 = 0, X1 = RACK_W_MM, post = 40;
  const R = (layer, x0, y0, x1, y1, extra = {}) => ents.push({ type: 'rect', layer, x0, y0, x1, y1, ...extra });
  R('RACK-FRAME', X0 - post, -20, X1 + post, top + 20);
  R('RACK-FRAME', X0, 0, X1, top);
  for (let u = 1; u <= L.units; u++) {
    const y = (u - 1) * U_MM;
    ents.push({ type: 'line', layer: 'RACK-UNIT', x1: X0 - post, y1: y, x2: X0, y2: y }, { type: 'line', layer: 'RACK-UNIT', x1: X1, y1: y, x2: X1 + post, y2: y });
    ents.push({ type: 'text', layer: 'RACK-TEXT', x: X0 - post - 8, y: y + U_MM / 2, h: 20, s: String(u), ha: 'right' });
  }
  ents.push({ type: 'line', layer: 'RACK-UNIT', x1: X0 - post, y1: top, x2: X0, y2: top }, { type: 'line', layer: 'RACK-UNIT', x1: X1, y1: top, x2: X1 + post, y2: top });
  for (const r of L.free) R('RACK-FREE', X0 + 2, (r.u0 - 1) * U_MM + 2, X1 - 2, r.u1 * U_MM - 2);
  const bad = new Set([...L.overlaps.flat().map((d) => d.id), ...L.beyond.map((d) => d.id)]);
  for (const s of L.slots) {
    const y0 = (s.u0 - 1) * U_MM + 1, y1 = Math.min(s.u1, L.units + s.height) * U_MM - 1;
    R('RACK-DEVICE', X0 + 2, y0, X1 - 2, y1, { fill: bad.has(s.id) ? '#fecaca' : mix(s.color, 0.75), attrs: { 'data-sc-dev': s.id } });
    const mid = (y0 + y1) / 2, kinds = {};
    for (const p of s.device.ports) kinds[p.kind] = (kinds[p.kind] || 0) + 1;
    const sum = Object.entries(kinds).filter(([k]) => k !== 'ac-in' && k !== 'dc-in').map(([k, n]) => n + ' ' + kindWord(k, t)).slice(0, 2).join(', ');
    const label = s.name + (s.tag ? ' (' + s.tag + ')' : '');
    if (s.height > 1) {
      ents.push({ type: 'text', layer: 'RACK-TEXT', x: X0 + 14, y: y1 - 18, h: 24, s: label, ha: 'left' });
      if (sum) ents.push({ type: 'text', layer: 'RACK-TEXT', x: X0 + 14, y: y0 + 16, h: 15, s: sum, ha: 'left' });
    } else {
      ents.push({ type: 'text', layer: 'RACK-TEXT', x: X0 + 14, y: mid, h: 24, s: label, ha: 'left' });
      if (sum && label.length <= 22) ents.push({ type: 'text', layer: 'RACK-TEXT', x: X1 - 14, y: mid, h: 15, s: sum, ha: 'right' });
    }
  }
  ents.push({ type: 'text', layer: 'RACK-TEXT', x: X0, y: top + 20 + 24, h: 28, s: L.rack.name + ' (' + L.units + ' U)', ha: 'left' });
  return ents;
}

// ---------------------------------------------------------------- schedules
const endOf = (model, ref) => { const p = ref ? portOf(model, ref) : null; return p ? { ref, node: p.node.id, name: p.node.name, tag: p.node.tag || '', guid: p.node.guid || '', port: p.port.id, portName: p.port.name } : null; };

/** The rows of every patch field (a passive device with jacks in the rack, and the rack's own jacks). */
export function patchSchedule(model, rackId = null) {
  const holders = [];
  for (const c of model.cabinets) if (c.kind === 'rack' && (!rackId || c.id === rackId) && c.ports.some((p) => p.kind === 'jack')) holders.push({ n: c, rack: c });
  for (const d of model.devices) if (d.passive && d.ports.some((p) => p.kind === 'jack')) { const rack = d.parent ? node(model, d.parent) : null; if (!rackId || d.parent === rackId) holders.push({ n: d, rack }); }
  const rows = [];
  for (const { n, rack } of holders) for (const p of n.ports.filter((q) => q.kind === 'jack')) {
    const ref = portRef(n.id, p.id), cs = connsOf(model, ref), rearC = cs.find((c) => c.kind === 'cable-end'), frontC = cs.find((c) => c.kind === 'internal');
    const rf = rearC ? follow(model, ref, rearC.id) : null, ff = frontC ? follow(model, ref, frontC.id) : null;
    const w = rf && rf.cables.length ? cable(model, rf.cables[0]) : null;
    const front = ff && ff.peer ? classify(model, ff.peer) : null;
    rows.push({ rack: rack ? rack.id : '', rackName: rack ? rack.name : '', panel: n.id, panelName: n.name, panelU: n.rackU || null, jack: ref, jackName: p.name,
      rear: rf ? { cable: w ? w.id : '', name: w ? w.name : '', lengthM: w ? r1(w.lengthM) : 0, field: rf.peer ? endOf(model, rf.peer) : null } : null,
      front: ff ? { target: front, cords: ff.cables, via: ff.via } : null,
      state: rf && ff ? 'complete' : rf ? 'rear' : ff ? 'front' : 'free' });
  }
  return rows;
}

/** Network devices that have ports for a switch-port schedule: not passive, at least four RJ45 / SFP ports, and not a powered end device. */
export function switches(model, rackId = null) {
  return model.devices.filter((d) => !d.passive && (!rackId || d.parent === rackId) && d.ports.filter((p) => p.kind === 'rj45' || p.kind === 'sfp').length >= 4 && !d.ports.some((p) => p.poeClass !== undefined && p.poeClass !== null));
}

/** The schedule of one switch's ports. `checks` = runChecks(model) gives the PoE figures of each powered port. */
export function switchPorts(model, switchId, checks = null) {
  const d = model.devices.find((x) => x.id === switchId);
  if (!d) return [];
  const runs = checks ? checks.poeRuns.filter((r) => r.switch === switchId) : [];
  return d.ports.filter((p) => p.kind === 'rj45' || p.kind === 'sfp').map((p) => {
    const ref = portRef(d.id, p.id), cs = connsOf(model, ref);
    const f = cs.length ? follow(model, ref) : null;
    const run = runs.find((r) => r.switchPort === p.id) || null;
    const w = f && f.cables.length ? cable(model, f.cables[0]) : null;
    return { switch: d.id, switchName: d.name, port: ref, portId: p.id, portName: p.name, kind: p.kind, poePse: p.poePse || 0, state: cs.length ? (f && f.peer ? 'linked' : 'open') : 'free',
      to: f && f.peer ? endOf(model, f.peer) : null, via: f ? f.via.map((v) => endOf(model, v)) : [], cables: f ? f.cables : [], cableName: w ? w.name : '', lengthM: f ? r1(f.lengthM) : 0,
      poe: run ? { class: run.class, type: run.type, allocW: run.allocW, vPd: run.vPd, severity: run.severity, device: run.device } : null };
  });
}

/** Rows as CSV with the layout engine's writer (a cell that looks like a formula gets a leading quote). */
export const scheduleCsv = (columns, rows) => toCsv({ columns, rows });
export { parseRef };
