/* SPDX-License-Identifier: Apache-2.0 */
/**
 * schedule.js — the connection list and the schedules built on it (0.13 LVS.4; DOM-free, no imports but the model and the catalogue).
 *
 * Everything here is READ from the model JSON, which the panel reads out of the IFC model after every change (and `ifc.js` readModel gives from a saved file): no row is
 * kept anywhere else, so a list can never be out of step with the model. Three outputs, each as rows of plain values:
 *
 *   connectionRows(model)     one row per cable, the way a person reads a link: the device and its port, where the cable lands (terminal or jack in a cabinet), the
 *                             active port at the far end (`farEnd`: across the cable and through terminals, jacks and patch panels to the first active port), the cabinet,
 *                             length and carriers. Source of truth for the other two.
 *   cableSchedule(model)      one row per cable (what a buyer and an installer need: type, size, cores, from, to, length, carriers) and totals by cable type.
 *   terminationSheets(model)  one sheet per cabinet or rack: every terminal and jack (and every cable landed straight on a device in it) with the field cable, the device
 *                             at the other end of it, the wire inside, what that wire reaches, and the status (landed, open, spare …).
 *   toCsv(head, rows)         CSV text; a cell that begins with = + - @ tab or CR gets a leading ' so a spreadsheet never runs it as a formula.
 *
 * Rows carry ids and plain text; the panel and the print view put words (lang keys) on the column heads and the status codes.
 */
import { node, portOf, parseRef, portRef, cabinetOf, devicesIn, peers, cable as cableById, farEnd } from './model.js';

const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
const idNo = (id) => Number(String(id).slice(1)) || 0;
const byId = (a, b) => idNo(a.id) - idNo(b.id) || String(a.id).localeCompare(String(b.id));

/** "Name Port" for a port reference (a cable end is "cable A"), or the node's name alone when the port is not known. */
export function portText(model, ref) {
  const p = portOf(model, ref);
  if (!p) { const { node: n } = parseRef(ref); const x = node(model, n); return x ? x.name : String(ref || ''); }
  return p.node.name + (p.port.name ? ' ' + p.port.name : '');
}
const isDeviceNode = (model, id) => model.devices.some((d) => d.id === id);
const carrierNames = (model, ids) => ids.map((id) => { const c = model.carriers.find((x) => x.id === id); return c ? c.name : id; });
const otherEnd = (ref) => { const { node: n, port } = parseRef(ref); return portRef(n, port === 'A' ? 'B' : 'A'); };

/**
 * The connection list. One row per cable, from the device end when one end is a device (an active one first), else from end A.
 * → [{ cable, cableName, system, typeId, family, sizeMm2, cores,
 *      device (node id), deviceName, deviceTag, port (port id), portName, from (text 'Cam 1 LAN'),
 *      landNode, landName, landPort, landPortName, lands (text 'Rack A J3'), cabinet (id | ''), cabinetName,
 *      far (text of the active port at the far end, '' when the chain stops at a passive port), farRef, via [texts of the passive ports passed], hops (cables in the chain),
 *      lengthM (this cable), totalM (the whole chain), carriers [names], carrierIds, status: 'wired' | 'direct' | 'open' }]
 */
export function connectionRows(model) {
  const rows = [];
  for (const w of model.cables.slice().sort(byId)) {
    let from = w.a, to = w.b;
    const fa = parseRef(w.a).node, fb = parseRef(w.b).node;
    const devA = isDeviceNode(model, fa) && !(node(model, fa) || {}).passive, devB = isDeviceNode(model, fb) && !(node(model, fb) || {}).passive;
    if (!devA && (devB || (isDeviceNode(model, fb) && !isDeviceNode(model, fa)))) { from = w.b; to = w.a; }
    const pf = portOf(model, from), pt = portOf(model, to);
    const fn = pf ? pf.node : null, tn = pt ? pt.node : null;
    // the far end of the whole chain, starting from the device side: across this cable and on
    const far = farEnd(model, from);
    const landIsCabinet = !!tn && (tn.kind === 'cabinet' || tn.kind === 'rack');
    const cab = landIsCabinet ? tn : tn && tn.parent ? cabinetOf(model, tn.id) : fn && fn.parent ? cabinetOf(model, fn.id) : null;
    const direct = !!tn && !landIsCabinet && !tn.passive;   // landed straight on a device's port (it may sit in a cabinet)
    rows.push({
      cable: w.id, cableName: w.name, system: w.system, typeId: w.typeId, family: w.family, sizeMm2: w.sizeMm2, cores: w.cores,
      device: fn ? fn.id : parseRef(from).node, deviceName: fn ? fn.name : '', deviceTag: fn ? fn.tag || '' : '', port: pf ? pf.port.id : parseRef(from).port, portName: pf ? pf.port.name : '', from: portText(model, from),
      landNode: tn ? tn.id : parseRef(to).node, landName: tn ? tn.name : '', landPort: pt ? pt.port.id : parseRef(to).port, landPortName: pt ? pt.port.name : '', lands: portText(model, to),
      cabinet: cab ? cab.id : '', cabinetName: cab ? cab.name : '',
      far: far.peer ? portText(model, far.peer) : '', farRef: far.peer || '', via: far.via.map((r) => portText(model, r)), hops: far.cables.length,
      lengthM: r1(w.lengthM), totalM: r1(far.lengthM || w.lengthM), carriers: carrierNames(model, w.carriers), carrierIds: w.carriers.slice(),
      status: direct ? 'direct' : far.peer ? 'wired' : 'open',
    });
  }
  return rows;
}

/**
 * The cable schedule: one row per cable, with totals by cable type.
 * → { rows: [{ cable, name, system, typeId, sizeMm2, cores, from, to, lengthM, carriers: [names], cabinet }], byType: [{ typeId, n, lengthM }], total: { n, lengthM } }
 */
export function cableSchedule(model) {
  const list = connectionRows(model);
  const rows = list.map((r) => ({ cable: r.cable, name: r.cableName, system: r.system, typeId: r.typeId, sizeMm2: r.sizeMm2, cores: r.cores, from: r.from, to: r.lands, lengthM: r.lengthM, carriers: r.carriers, cabinet: r.cabinetName }));
  const by = new Map();
  for (const r of rows) { const k = r.typeId || ''; const o = by.get(k) || { typeId: k, n: 0, lengthM: 0 }; o.n++; o.lengthM += r.lengthM; by.set(k, o); }
  const byType = [...by.values()].map((o) => ({ ...o, lengthM: r1(o.lengthM) })).sort((a, b) => a.typeId.localeCompare(b.typeId));
  return { rows, byType, total: { n: rows.length, lengthM: r1(rows.reduce((a, r) => a + r.lengthM, 0)) } };
}

/**
 * The termination sheets, one per cabinet or rack (sorted by name).
 * → [{ cabinet: { id, name, tag, kind }, rows: [{ point (text), ref, kind (port kind), cable, cableName, field (text of the port at the far end of the field cable: the device), via (the wire inside: text of the port it joins),
 *       lengthM, status }], counts: { points, landed, open, spare, direct } }]
 * status: 'landed' (field cable and a wire inside), 'open' (a field cable and nothing inside yet), 'inside' (a wire inside and no field cable), 'direct' (a cable on a device in the cabinet),
 * 'spare' (nothing on it). `includeSpare: false` leaves the spare points out of `rows` (they stay in `counts`).
 */
export function terminationSheets(model, { includeSpare = true } = {}) {
  const sheets = [];
  const connsOf = (ref) => model.connections.filter((c) => c.a === ref || c.b === ref);
  const peerOf = (c, ref) => (c.a === ref ? c.b : c.a);
  for (const cab of model.cabinets.slice().sort((a, b) => a.name.localeCompare(b.name) || byId(a, b))) {
    const rows = [], counts = { points: 0, landed: 0, open: 0, spare: 0, direct: 0 };
    const fieldInfo = (cableEndRef) => {   // the cable end that sits on this point → the device at its other end
      const { node: wid, port } = parseRef(cableEndRef);
      const w = cableById(model, wid);
      if (!w) return null;
      const farEndRef = portRef(w.id, port === 'A' ? 'B' : 'A');
      const landed = peers(model, farEndRef).filter((r) => r !== cableEndRef);
      return { w, field: landed.length ? portText(model, landed[0]) : '' };
    };
    for (const p of cab.ports) {
      const ref = portRef(cab.id, p.id), cs = connsOf(ref);
      const cableEnd = cs.find((c) => c.kind === 'cable-end'), wire = cs.find((c) => c.kind === 'internal');
      counts.points++;
      const row = { point: cab.name + ' ' + p.name, ref, kind: p.kind, cable: '', cableName: '', field: '', via: '', lengthM: 0, status: 'spare' };
      if (cableEnd) {
        const info = fieldInfo(peerOf(cableEnd, ref));
        if (info) { row.cable = info.w.id; row.cableName = info.w.name; row.field = info.field; row.lengthM = r1(info.w.lengthM); }
      }
      if (wire) {
        const inside = peerOf(wire, ref);
        row.via = portText(model, inside);
      }
      row.status = cableEnd && wire ? 'landed' : cableEnd ? 'open' : wire ? 'inside' : 'spare';
      if (row.status === 'landed') counts.landed++; else if (row.status === 'open') counts.open++; else if (row.status === 'spare') counts.spare++;
      if (row.status !== 'spare' || includeSpare) rows.push(row);
    }
    // cables landed straight on a device that sits in this cabinet
    for (const d of devicesIn(model, cab.id)) {
      for (const p of d.ports) {
        const ref = portRef(d.id, p.id), ce = connsOf(ref).find((c) => c.kind === 'cable-end');
        if (!ce) continue;
        const info = fieldInfo(peerOf(ce, ref));
        counts.points++; counts.direct++;
        rows.push({ point: d.name + ' ' + p.name, ref, kind: p.kind, cable: info ? info.w.id : '', cableName: info ? info.w.name : '', field: info ? info.field : '', via: '', lengthM: info ? r1(info.w.lengthM) : 0, status: 'direct' });
      }
    }
    sheets.push({ cabinet: { id: cab.id, name: cab.name, tag: cab.tag || '', kind: cab.kind }, rows, counts });
  }
  return sheets;
}

// ---- CSV
/** One CSV cell: text is quoted when it holds a comma, quote or line break; a text that begins with = + - @ tab or CR is made safe with a leading '. Numbers are written as they are. */
export function csvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // checked on the text as given: a line break at the start must not hide a formula
  s = s.replace(/\r\n|\r|\n/g, ' ');
  return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
/** CSV text with CRLF line ends: head = [text], rows = [[value]]. */
export function toCsv(head, rows) { return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
