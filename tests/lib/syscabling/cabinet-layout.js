/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cabinet-layout.js — a cabinet of the model drawn with the Control panel layout engine (0.13 LVS.3; DOM-free, mm).
 *
 * The layout engine is lib/cabinet3d (layout.js: cleanCabinet, autoPlace, check, frontEnts, bodies; terminals.js: terminal strips, their checks and lists; catalog.js).
 * It is CALLED here, never copied: this file only turns the connection model into the inputs that engine takes and the engine's answers into a drawing.
 *   enclosure   the cabinet's size [w, d, h] (inside size taken as the model's size), a mounting plate 20 mm in from every side
 *   rails       horizontal rails every RAIL_PITCH_MM down the plate (a default layout pitch, your own rule; nothing here is from a standard)
 *   devices     every device whose `parent` is the cabinet, as a rail device of its size [w, d, h]; placed first fit by the engine's autoPlace (deterministic: the
 *               same model gives the same layout; positions are not stored in the IFC)
 *   strip       the cabinet's terminals as one terminal strip '-X1' (the layout engine's own model): each terminal carries the cable landed on it (side a) and the wire
 *               inside (side b); the engine's terminal checks and its CSV helper are used on it
 *   panelLayout(model, cabinetId, opts) → { cabinet, catalog, strips, unplaced, issues, stripIssues, ents, cells, boxes, itemOf, size }
 *   terminalCsv(model, cabinetId) → CSV text (terminal, cable, from, port, wire to, controller point, address, length, size)
 */
import { cleanCabinet, autoPlace, check, frontEnts, bodies } from '../cabinet3d/layout.js';
import { cleanCatalog } from '../cabinet3d/catalog.js';
import { cleanStrips, stripDevice, checks as stripChecks, toCsv, TYPES as STRIP_TYPES } from '../cabinet3d/terminals.js';
import { node } from './model.js';
import { deviceType } from './catalog.js';
import { terminalView, cabinetPorts, ioList } from './cabinet.js';

/** Distance between the centre lines of the rails of a generated layout: a default, so a 160 mm device fits on its rail with a hand's room to wire it. */
export const RAIL_PITCH_MM = 200;
const MARGIN_MM = 20;
const END_STOP_MM = STRIP_TYPES['end-stop'].w;   // the strip's left end stop: its terminals start after it (lib/cabinet3d terminals.js)
const cap = (s, n) => String(s || '').slice(0, n);

/** The smallest terminal of the layout engine's set whose conductor size (mm²) takes the biggest conductor landed on it (2.5 mm² when none). */
function stripType(mm2) {
  const sizes = [2.5, 4, 6, 10, 16];
  const want = sizes.find((s) => s >= (Number(mm2) || 0)) || 16;
  return 'feedthrough-' + want;
}

/** The cabinet's terminals as the layout engine's strip model. → { strips, rows: the terminalView rows used } */
export function stripOf(model, cabinetId) {
  const cab = node(model, cabinetId), view = terminalView(model, cabinetId).filter((r) => r.kind === 'terminal');
  const terminals = view.map((r) => {
    const wires = [];
    if (r.landing) wires.push({ side: 'a', wire: cap(r.landing.name, 30), to: r.landing.field ? cap(r.landing.field.name + ':' + r.landing.field.portName, 40) : '', mm2: r.landing.sizeMm2 ?? '' });
    if (r.wire) wires.push({ side: 'b', wire: cap(r.wire.connection, 30), to: r.wire.target ? cap(r.wire.target.name + ':' + r.wire.target.portName, 40) : cap(r.wire.to, 40), mm2: '' });
    return { num: r.name, label: r.landing && r.landing.field ? r.landing.field.name : '', type: stripType(r.landing ? r.landing.sizeMm2 : 0), potential: r.landing ? r.landing.system || 'signal' : r.wire ? 'signal' : '', jumper: false, wires };
  });
  return { strips: cleanStrips({ strips: [{ id: '-X1', name: cab ? cab.name : '', endStops: true, terminals }] }), view };
}

/** Build the layout engine's cabinet and catalogue from the model and place everything. */
export function panelLayout(model, cabinetId, opts = {}) {
  const cab0 = node(model, cabinetId);
  if (!cab0 || cab0.kind !== 'cabinet') return null;
  const pitch = Number(opts.railPitch) > 0 ? Number(opts.railPitch) : RAIL_PITCH_MM;
  const [W, D, H] = cab0.size;
  const plate = { x: MARGIN_MM, y: MARGIN_MM, w: Math.max(10, W - 2 * MARGIN_MM), h: Math.max(10, H - 2 * MARGIN_MM), offset: 0 };
  const nRails = Math.max(1, Math.floor((plate.h - 2 * MARGIN_MM) / pitch));
  const rails = [];
  for (let k = 0; k < nRails; k++) rails.push({ id: 'R' + (k + 1), x: plate.x + 10, y: plate.y + plate.h - MARGIN_MM - pitch / 2 - k * pitch, len: plate.w - 20, w: 35, h: 7.5 });
  const { strips } = stripOf(model, cabinetId);
  const strip = strips.strips[0];
  const sdev = strip.terminals.length ? stripDevice(strip) : null;
  const devs = model.devices.filter((d) => d.parent === cabinetId);
  const idOf = (d) => 'd-' + String(d.id).toLowerCase();
  const catalog = cleanCatalog({ name: cab0.name, source: 'devices of the connection model: sizes as placed, not any maker\'s data' /* i18n-ignore: catalog source note kept in the cabinet file, as written */, devices: [
    ...(sdev ? [sdev] : []),
    ...devs.map((d) => ({ id: idOf(d), name: d.name, kind: String((deviceType(d.typeId) || {}).group || 'device').toLowerCase(), mount: 'rail', w: d.size[0], h: d.size[2], d: d.size[1], loss: Number.isFinite(d.drawW) ? d.drawW : undefined, generic: true })) ] });
  const cabinet = cleanCabinet({ name: cab0.name, enclosure: { w: W, h: H, d: D }, plate, rails, items: [] });
  const wants = [...(sdev ? [{ device: sdev.id, tag: '-X1' }] : []), ...devs.map((d) => ({ device: idOf(d), tag: cap(d.tag || d.name, 40) }))];
  const placed = autoPlace(cabinet, catalog, wants);
  const itemOf = new Map();
  for (const it of placed.items) { const d = devs.find((x) => idOf(x) === it.device); itemOf.set(it.id, d ? d.id : sdev && it.device === sdev.id ? '-X1' : ''); }
  const unplaced = placed.unplaced.map((u) => { const d = devs.find((x) => idOf(x) === u.device); return { device: d ? d.id : '-X1', name: d ? d.name : strip.name || '-X1', why: u.why }; });
  const chk = check(placed.cabinet, catalog);
  const stripIssues = stripChecks(strips);

  // drawing: the engine's own front view, the tags in a size that reads, a box per device to click, one small cell per terminal
  const ents = frontEnts(placed.cabinet, catalog).filter((e) => e.type !== 'text' || e.layer !== 'PANEL-3D-TEXT');
  const boxes = [], cells = [], termPorts = cabinetPorts(model, cabinetId).filter((p) => p.kind === 'terminal');
  const railOf = new Map(placed.cabinet.rails.map((r) => [r.id, r]));
  const tagH = Math.max(10, Math.min(24, W / 36));
  for (const it of placed.items) {
    const d = catalog.devices.find((x) => x.id === it.device), r = railOf.get(it.rail);
    if (!d || !r) continue;
    const cx = r.x + it.s, cy = r.y, owner = itemOf.get(it.id);
    boxes.push({ item: it.id, device: owner, x0: cx - d.w / 2, x1: cx + d.w / 2, y0: cy - d.h / 2, y1: cy + d.h / 2 });
    ents.push({ type: 'text', layer: 'PANEL-3D-TEXT', x: cx, y: cy + d.h / 2 + tagH * 0.7, h: tagH, s: it.tag || d.name, ha: 'center' });
    if (sdev && it.device === sdev.id) {
      let x = cx - d.w / 2 + END_STOP_MM;
      strip.terminals.forEach((t, i) => {
        const w = STRIP_TYPES[t.type].w, h = STRIP_TYPES[t.type].h;
        cells.push({ ref: termPorts[i] ? cabinetId + '#' + termPorts[i].id : '', name: t.num, x0: x, x1: x + w, y0: cy - h / 2, y1: cy + h / 2 });
        x += w;
      });
    }
  }
  return { cabinet: placed.cabinet, catalog, strips, strip, unplaced, issues: chk.issues, stripIssues, weight: chk.weight, loss: chk.loss, depthUsed: chk.depthUsed, ents, cells, boxes, itemOf, size: { w: W, h: H, d: D }, bodies: bodies(placed.cabinet, catalog) };
}

/** The terminal list as CSV (formula-looking cells get a leading quote, by the layout engine's own writer). */
export function terminalCsv(model, cabinetId, header) {
  const rows = terminalView(model, cabinetId).map((r) => {
    const t = r.wire && r.wire.target, io = t && t.kind === 'controller' ? ioList(model, t.node).find((x) => x.port === t.ref) : null;
    return [r.name, r.landing ? r.landing.name : '', r.landing && r.landing.field ? r.landing.field.name : '', r.landing && r.landing.field ? r.landing.field.portName : '', t ? t.name : '', t ? t.portName : '', io ? io.address : '', r.landing ? r.landing.lengthM : '', r.landing && r.landing.sizeMm2 ? r.landing.sizeMm2 : ''];
  });
  return toCsv({ columns: header, rows });
}
