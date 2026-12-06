/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ifc.js — the connection model written into the open IFC model and read back out of it (0.13 LVS.1, LVS.2). Host-free: it works on BimCraft's ModelWriter
 * (`api.model.write(label, (w) => writeChanges(w, util, spec))` and `api.model.read((w) => readModel(w, util))`; the host passes `util` = { ids, val, deleteLine }
 * from the app's ifc-util.js, because a line web-ifc has deleted stays in its lists until the app's own `ids()` filters it).
 *
 * WHAT IS IN THE FILE (IFC4 and IFC4X3 classes of buildingSMART's published schema; checked against lib/ifc/schema-ifc4*.js):
 *   device     IfcAudioVisualAppliance (camera, speaker, amplifier, recorder), IfcCommunicationsAppliance (switch, patch panel), IfcSensor, IfcActuator, IfcAlarm,
 *              IfcController, IfcUnitaryControlElement, IfcTransformer (power supply); a class the file's schema lacks is written as IfcBuildingElementProxy
 *   cabinet    IfcElectricDistributionBoard (a rack is the same class with ObjectType "Network rack")
 *   carrier    IfcCableCarrierSegment, CONDUITSEGMENT or CABLETRAYSEGMENT, one swept solid per leg
 *   cable      IfcCableSegment, CABLESEGMENT, one swept solid per leg, with IfcDistributionPort A and B at its ends
 *   ports      IfcDistributionPort (FlowDirection, PredefinedType CABLE, SystemType), nested on the element by IfcRelNests (IFC2X3: IfcRelConnectsPortToElement)
 *   joins      IfcRelConnectsPorts (Name = 'cable-end' | 'internal', Description = the connection's id)
 *   systems    IfcDistributionSystem per system key (SECURITY, DATA, COMMUNICATION, CONTROL, ELECTROACOUSTIC, AUDIOVISUAL, FIREPROTECTION, ELECTRICAL) with
 *              IfcRelAssignsToGroup (IFC4 and later; an IFC2X3 file gets none)
 *   our facts  property sets CadCraft_Syscabling (every element), CadCraft_SyscablingPort (every port), CadCraft_SyscablingSettings (on the IfcProject); the standard
 *              Pset_DistributionPortCommon (PortNumber) on ports and Pset_CableSegmentTypeConductorSegment (CrossSectionalArea, Material) +
 *              Qto_CableSegmentBaseQuantities (Length) on cables, as lib/lowvolt's BimCraft host already writes them (names as the IFC4 documentation gives them; not re-checked)
 * Positions are world millimetres in the file's own axes; each element is written relative to its storey. Cable and carrier paths are also kept as text (`Path`) so a
 * read gives back exactly the points that were written.
 */
import { IFC_CLASSES, SYSTEMS } from './catalog.js';
import { cleanModel, cleanSettings, parseRef, portRef, newModel, fail } from './model.js';

export const PSET = 'CadCraft_Syscabling', PORT_PSET = 'CadCraft_SyscablingPort', SETTINGS_PSET = 'CadCraft_SyscablingSettings';
const CLASSES = [...IFC_CLASSES, 'IFCCABLESEGMENT', 'IFCCABLECARRIERSEGMENT'];
const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
function hash32(s, seed) { let h = seed >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; } return (h ^ (h >>> 15)) >>> 0; }
/** A stable 22-character IFC GlobalId from a text key (the same element id in the same model always gets the same GlobalId). */
export function guidFor(key) {
  let n = 0n;
  for (const seed of [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b]) n = (n << 32n) | BigInt(hash32(String(key), seed));
  let out = '';
  for (let i = 0; i < 22; i++) out += B64[Number((n >> BigInt(6 * (21 - i))) & 63n)];
  return out;
}
/* i18n-ignore-start: names written into the IFC file */
export const SYSTEM_NAMES = { security: 'Security', data: 'Data network', communication: 'Communication', control: 'Control', audio: 'Sound', video: 'Video', fire: 'Fire protection', power: 'Low-voltage power' };
const CABLE_COLORS = { security: '#2f6fd8', data: '#0e7490', communication: '#7c3aed', control: '#4d7c0f', audio: '#c2410c', video: '#2f6fd8', fire: '#be123c', power: '#b45309' };
/* i18n-ignore-end */
const rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex)); const n = m ? parseInt(m[1], 16) : 0x808080; return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const bool = (v) => v === true || v === 'T' || v === 1 || v === 'true' || v === 'TRUE';
const numOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const textPath = (pts) => pts.map((p) => p.map((v) => String(Math.round(v * 1000) / 1000)).join(',')).join(';');
const parsePath = (t) => String(t || '').split(';').map((s) => s.split(',').map(Number)).filter((p) => p.length === 3 && p.every(Number.isFinite));
const poly = (r, n = 12) => Array.from({ length: n }, (_, i) => [r * Math.cos(2 * Math.PI * i / n), r * Math.sin(2 * Math.PI * i / n)]);
const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
/** An x axis for an extrusion along dir: horizontal and square to it (vertical legs: world X). */
const xAxisFor = (dir) => { const c = cross(dir, [0, 0, 1]), l = Math.hypot(...c); return l < 1e-9 ? [1, 0, 0] : [c[0] / l, c[1] / l, c[2] / l]; };

// ---- the elements of the model that carry an Id
function scanIds(w, util) {
  const out = new Map();
  for (const cls of CLASSES) {
    let list = [];
    try { list = util.ids(w.api, w.mid, cls); } catch { list = []; }
    for (const eid of list) { let ps = null; try { ps = w.readPset(eid, PSET); } catch { ps = null; } if (ps && ps.Id) out.set(String(ps.Id), { eid, ps, cls }); }
  }
  return out;
}
/** Port element ids of each element: Map(element id → [port element id]). */
function portsByElement(w, util) {
  const out = new Map(), push = (k, v) => { if (!out.has(k)) out.set(k, []); out.get(k).push(v); };
  try { for (const rid of util.ids(w.api, w.mid, 'IFCRELNESTS')) { const r = w.api.GetLine(w.mid, rid, false); const o = r.RelatingObject?.value; for (const h of r.RelatedObjects || []) if (o !== undefined) push(o, h.value); } } catch { /* none */ }
  try { for (const rid of util.ids(w.api, w.mid, 'IFCRELCONNECTSPORTTOELEMENT')) { const r = w.api.GetLine(w.mid, rid, false); push(r.RelatedElement.value, r.RelatingPort.value); } } catch { /* IFC4 has none */ }
  return out;
}
const worldAt = (w, lp) => { const M = w.api.GetWorldTransformMatrix(w.mid, lp); return [M[12] * w.unitMm, M[13] * w.unitMm, M[14] * w.unitMm]; };
function storeyOrigin(w, st) { const M = w.storeyWorld(st); return [M[12], M[13], M[14]]; }

/** The model in the open IFC file as plain JSON (see model.js). */
export function readModel(w, util) {
  const idx = scanIds(w, util), nests = portsByElement(w, util), v = util.val;
  const model = newModel({ uid: null });
  const storeyOf = new Map();
  try { for (const rid of util.ids(w.api, w.mid, 'IFCRELCONTAINEDINSPATIALSTRUCTURE')) { const r = w.api.GetLine(w.mid, rid, false); const sg = w.guidOf(r.RelatingStructure.value); for (const h of r.RelatedElements || []) storeyOf.set(h.value, sg); } } catch { /* none */ }
  const portInfo = new Map();   // port element id → { ref }
  const readPorts = (eid, owner) => {
    const list = [];
    for (const pe of nests.get(eid) || []) {
      const ps = w.readPset(pe, PORT_PSET);
      if (!ps || !ps.Id) continue;
      const p = { id: String(ps.Id), name: v(w.api.GetLine(w.mid, pe, false).Name) || '', kind: String(ps.Kind || 'terminal'), flow: String(ps.Flow || 'SOURCEANDSINK') };
      for (const f of ['PoePse', 'PoeClass', 'VoltageV', 'MaxA']) if (ps[f] !== undefined && ps[f] !== null) p[f[0].toLowerCase() + f.slice(1)] = Number(ps[f]);
      if (ps.AtMm) { const a = parsePath(ps.AtMm)[0]; if (a) p.at = a; }
      list.push({ p, no: Number(ps.No) || list.length + 1 });
      portInfo.set(pe, portRef(owner, p.id));
    }
    return list.sort((a, b) => a.no - b.no).map((x) => x.p);
  };
  const raw = { devices: [], cabinets: [], carriers: [], cables: [] };
  for (const [id, { eid, ps }] of [...idx.entries()].sort((a, b) => a[1].eid - b[1].eid)) {
    const line = w.api.GetLine(w.mid, eid, false), kind = String(ps.Kind || '');
    const base = { id, guid: w.guidOf(eid) || '', typeId: ps.TypeId || '', name: v(line.Name) || '', tag: v(line.Tag) || '', storey: storeyOf.get(eid) || '' };
    if (ps.Model && !model._uidSet) { model.uid = String(ps.Model); model._uidSet = true; }
    const size = ps.SizeMm ? parsePath(ps.SizeMm)[0] : null;
    if (kind === 'device' || kind === 'cabinet') {
      const at = line.ObjectPlacement ? worldAt(w, line.ObjectPlacement.value) : [0, 0, 0];
      const ports = readPorts(eid, id);
      if (kind === 'device') {
        raw.devices.push({ ...base, at, parent: ps.Parent || '', rackU: numOrNull(ps.RackU), system: ps.System || 'security', ifc: ps.Ifc || '', predefined: ps.Predefined || '', objectType: v(line.ObjectType) || '', size, color: ps.Color || '',
          supplyV: numOrNull(ps.SupplyV), vMin: numOrNull(ps.VMin), drawW: numOrNull(ps.DrawW), standbyW: numOrNull(ps.StandbyW), poeBudgetW: numOrNull(ps.PoeBudgetW), outV: numOrNull(ps.OutV), outA: numOrNull(ps.OutA), batteryAh: numOrNull(ps.BatteryAh), batteryV: numOrNull(ps.BatteryV),
          standbyH: numOrNull(ps.StandbyH), alarmH: numOrNull(ps.AlarmH), ageFactor: numOrNull(ps.AgeFactor), passive: bool(ps.Passive), panel: bool(ps.Panel), ports });
      } else raw.cabinets.push({ ...base, at, kind: ps.Form === 'rack' ? 'rack' : 'cabinet', units: numOrNull(ps.Units) || 0, ifc: ps.Ifc || '', predefined: ps.Predefined || '', objectType: v(line.ObjectType) || '', size, color: ps.Color || '', ports });
    } else if (kind === 'carrier') {
      raw.carriers.push({ ...base, kind: ps.Form === 'conduit' ? 'conduit' : 'tray', path: parsePath(ps.Path), innerMm: numOrNull(ps.InnerMm), widthMm: numOrNull(ps.WidthMm), depthMm: numOrNull(ps.DepthMm), fillPct: numOrNull(ps.FillPct) });
    } else if (kind === 'cable') {
      readPorts(eid, id);
      raw.cables.push({ ...base, system: ps.System || 'security', a: '', b: '', carriers: String(ps.Carriers || '').split(',').filter(Boolean), path: parsePath(ps.Path), extraM: numOrNull(ps.ExtraM) || 0, lengthM: numOrNull(ps.LengthM) || 0,
        sizeMm2: numOrNull(ps.SizeMm2), cores: numOrNull(ps.Cores), odMm: numOrNull(ps.OdMm), material: ps.Material === 'al' ? 'al' : 'cu', family: ps.Family || 'signal' });
    }
  }
  const connections = [];
  try {
    for (const rid of util.ids(w.api, w.mid, 'IFCRELCONNECTSPORTS')) {
      const r = w.api.GetLine(w.mid, rid, false), a = portInfo.get(r.RelatingPort?.value), b = portInfo.get(r.RelatedPort?.value);
      if (!a || !b) continue;
      connections.push({ id: v(r.Description) || '', a, b, kind: v(r.Name) === 'internal' ? 'internal' : 'cable-end', _rid: rid });
    }
  } catch { /* none */ }
  connections.sort((x, y) => x._rid - y._rid);
  let n = 0;
  for (const c of connections) { if (!c.id) c.id = 'X' + (++n + 100000); delete c._rid; }
  raw.connections = connections;
  // the far ends of each cable come from its two connections
  for (const wRow of raw.cables) {
    const ends = { A: null, B: null };
    for (const c of connections) { const pa = parseRef(c.a), pb = parseRef(c.b); if (pa.node === wRow.id && c.kind === 'cable-end') ends[pa.port] = c.b; else if (pb.node === wRow.id && c.kind === 'cable-end') ends[pb.port] = c.a; }
    wRow.a = ends.A || ''; wRow.b = ends.B || '';
  }
  const m = cleanModel({ ...raw, uid: model.uid });
  try { const proj = util.ids(w.api, w.mid, 'IFCPROJECT')[0]; const st = proj !== undefined ? w.readPset(proj, SETTINGS_PSET) : null; if (st) m.settings = cleanSettings(Object.fromEntries(Object.entries(st).map(([k, x]) => [k[0].toLowerCase() + k.slice(1), x]))); } catch { /* none */ }
  return JSON.parse(JSON.stringify(m));
}

// ---- writing
const deviceRows = (d) => [['Id', 'IFCLABEL', d.id], ['Kind', 'IFCLABEL', 'device'], ['TypeId', 'IFCLABEL', d.typeId], ['System', 'IFCLABEL', d.system], ['Parent', 'IFCLABEL', d.parent], ['RackU', 'IFCINTEGER', d.rackU === null ? 0 : Math.round(d.rackU)],   /* 0 = not placed: the model writer skips a null, so a unit taken away would stay in the file (lane B, 0.13 LVS.6); cleanModel reads 0 as null */
  ['Ifc', 'IFCLABEL', d.ifc], ['Predefined', 'IFCLABEL', d.predefined], ['SizeMm', 'IFCLABEL', textPath([d.size])], ['Color', 'IFCLABEL', d.color],
  ['SupplyV', 'IFCREAL', d.supplyV], ['VMin', 'IFCREAL', d.vMin], ['DrawW', 'IFCREAL', d.drawW], ['StandbyW', 'IFCREAL', d.standbyW], ['PoeBudgetW', 'IFCREAL', d.poeBudgetW], ['OutV', 'IFCREAL', d.outV], ['OutA', 'IFCREAL', d.outA],
  ['BatteryAh', 'IFCREAL', d.batteryAh], ['BatteryV', 'IFCREAL', d.batteryV], ['StandbyH', 'IFCREAL', d.standbyH], ['AlarmH', 'IFCREAL', d.alarmH], ['AgeFactor', 'IFCREAL', d.ageFactor], ['Passive', 'IFCBOOLEAN', d.passive], ['Panel', 'IFCBOOLEAN', d.panel]];
const cabinetRows = (c) => [['Id', 'IFCLABEL', c.id], ['Kind', 'IFCLABEL', 'cabinet'], ['TypeId', 'IFCLABEL', c.typeId], ['Form', 'IFCLABEL', c.kind], ['Units', 'IFCINTEGER', c.units], ['Ifc', 'IFCLABEL', c.ifc], ['Predefined', 'IFCLABEL', c.predefined], ['SizeMm', 'IFCLABEL', textPath([c.size])], ['Color', 'IFCLABEL', c.color]];
const carrierRows = (c) => [['Id', 'IFCLABEL', c.id], ['Kind', 'IFCLABEL', 'carrier'], ['TypeId', 'IFCLABEL', c.typeId], ['Form', 'IFCLABEL', c.kind], ['InnerMm', 'IFCREAL', c.innerMm], ['WidthMm', 'IFCREAL', c.widthMm], ['DepthMm', 'IFCREAL', c.depthMm], ['FillPct', 'IFCREAL', c.fillPct], ['Path', 'IFCTEXT', textPath(c.path)]];
const cableRows = (c) => [['Id', 'IFCLABEL', c.id], ['Kind', 'IFCLABEL', 'cable'], ['TypeId', 'IFCLABEL', c.typeId], ['System', 'IFCLABEL', c.system], ['Family', 'IFCLABEL', c.family], ['Carriers', 'IFCTEXT', c.carriers.join(',')], ['Path', 'IFCTEXT', textPath(c.path)],
  ['ExtraM', 'IFCREAL', c.extraM], ['LengthM', 'IFCREAL', r6(c.lengthM)], ['SizeMm2', 'IFCREAL', c.sizeMm2], ['Cores', 'IFCINTEGER', c.cores], ['OdMm', 'IFCREAL', c.odMm], ['Material', 'IFCLABEL', c.material]];
const portRows = (owner, p, no) => [['Id', 'IFCLABEL', p.id], ['Owner', 'IFCLABEL', owner], ['No', 'IFCINTEGER', no], ['Kind', 'IFCLABEL', p.kind], ['Flow', 'IFCLABEL', p.flow], ['PoePse', 'IFCINTEGER', p.poePse ?? null], ['PoeClass', 'IFCINTEGER', p.poeClass ?? null],
  ['VoltageV', 'IFCREAL', p.voltageV ?? null], ['MaxA', 'IFCREAL', p.maxA ?? null], ['AtMm', 'IFCLABEL', p.at ? textPath([p.at]) : null]];

/**
 * Write what changed. spec = { model (the model JSON: uid, devices, cabinets, carriers, cables, connections, settings), changes: { put: [ids], drop: [ids] },
 * storey (GlobalId of the level new elements go on; elements keep their own `storey` when it names a level) }. One call = one undo step. Must make the same lines from the
 * same file (BimCraft's redo runs it again), so nothing here reads a clock or a random number: GlobalIds come from the element's id.
 * → { put, dropped }
 */
export function writeChanges(w, util, spec) {
  const m = cleanModel(spec.model), ch = spec.changes || { put: [], drop: [] }, v4 = w.v4;
  const sch = typeof w.fileSchema === 'function' ? w.fileSchema() : null;
  const idx = scanIds(w, util), nests = portsByElement(w, util);
  const stDefault = (spec.storey && w.byGuid(spec.storey)) || util.ids(w.api, w.mid, 'IFCBUILDINGSTOREY')[0];
  if (stDefault === undefined) throw fail('syscabling.err.nolevel');
  const stFor = (x) => (x.storey && w.byGuid(x.storey)) || stDefault;
  const styles = new Map();
  const styleFor = (hex) => { if (!styles.has(hex)) styles.set(hex, w.surfaceStyle('Syscabling ' + hex, rgb(hex), 0)); return styles.get(hex); };
  const portEid = new Map();   // 'node#port' → port element id (every port of the file that is ours, found or made)
  const sysEnum = (key) => { const e = SYSTEMS[key] ? SYSTEMS[key].ifc : 'NOTDEFINED'; const tbl = sch && sch.table && sch.table.typ && sch.table.typ.IFCDISTRIBUTIONSYSTEMENUM; return tbl && !String(tbl[2]).split(';').includes(e) ? 'NOTDEFINED' : e; };
  let nPut = 0, nDrop = 0;

  // existing ports
  const knownPorts = (id) => { const ex = idx.get(id); const out = new Map(); if (ex) for (const pe of nests.get(ex.eid) || []) { const ps = w.readPset(pe, PORT_PSET); if (ps && ps.Id) { out.set(String(ps.Id), pe); portEid.set(portRef(id, String(ps.Id)), pe); } } return out; };
  for (const id of idx.keys()) knownPorts(id);

  // ---- drops
  const gone = [];
  for (const id of ch.drop) { const ex = idx.get(id); if (!ex) continue; gone.push(ex.eid, ...(nests.get(ex.eid) || [])); idx.delete(id); nDrop++; }
  if (gone.length) w.dropProduct(gone);

  const makePorts = (id, ownerEid, lp, ports, sysKey, o) => {
    const have = knownPorts(id), made = [];
    ports.forEach((p, i) => {
      if (have.has(p.id)) { w.upsertPset(have.get(p.id), PORT_PSET, portRows(id, p, i + 1)); return; }
      const pat = p.at || [0, 0, 0];
      const plp = w.make('IFCLOCALPLACEMENT', w.H(lp), w.H(w.axisFrame(pat.map((x, k) => x - (o ? o[k] : 0)), [0, 0, 1], [1, 0, 0])));
      const g = w.gid(guidFor(m.uid + '|' + id + '#' + p.id)), flow = p.flow, sys = sysEnum(sysKey);
      const pid = v4 ? w.make('IFCDISTRIBUTIONPORT', g, w.ownerHistory(), w.L(p.name), null, w.L(p.kind), w.H(plp), null, flow, 'CABLE', sys) : w.make('IFCDISTRIBUTIONPORT', g, w.ownerHistory(), w.L(p.name), null, w.L(p.kind), w.H(plp), null, flow);
      w.noteGuid(g, pid);
      if (!v4) w.make('IFCRELCONNECTSPORTTOELEMENT', w.guid(), w.ownerHistory(), null, null, w.H(pid), w.H(ownerEid));
      w.upsertPset(pid, PORT_PSET, portRows(id, p, i + 1));
      w.upsertPset(pid, 'Pset_DistributionPortCommon', [['PortNumber', 'IFCINTEGER', i + 1]]);
      portEid.set(portRef(id, p.id), pid); made.push(pid);
    });
    if (v4 && made.length) {   // nest the new ports on their element (one relation per element: add to it when it exists)
      let rel = null;
      for (const rid of util.ids(w.api, w.mid, 'IFCRELNESTS')) { const r = w.api.GetLine(w.mid, rid, false); if (r.RelatingObject?.value === ownerEid) { rel = rid; break; } }
      if (rel) { const l = w.touch(rel); l.RelatedObjects = [...l.RelatedObjects, ...made.map((x) => w.H(x))]; w.write(l); }
      else w.make('IFCRELNESTS', w.guid(), w.ownerHistory(), null, null, w.H(ownerEid), made.map((x) => w.H(x)));
    }
  };
  const classFor = (cls) => (sch && sch.entity(cls) ? cls : 'IFCBUILDINGELEMENTPROXY');
  const attrsAfterTag = (occ, predefined) => (occ === 'IFCBUILDINGELEMENTPROXY' ? w.occExtra(occ, null) : (w.schemaExtra ? w.schemaExtra(occ, 8, predefined) : null) || w.occExtra(occ, { ifc: { predefined } }));
  const inSystem = new Map();   // system key → [element ids to add]
  const toSystem = (key, eid) => { if (!SYSTEMS[key]) return; if (!inSystem.has(key)) inSystem.set(key, []); inSystem.get(key).push(eid); };

  const body = (id, eid, items, color) => { const style = styleFor(color); for (const it of items) w.styleItem(it, style); w.setShape(eid, [w.rep('body', 'Body', 'SweptSolid', items)]); };
  const box = (size) => { const [sx, sy, sz] = size; return w.extrudeAt(w.profile(rect(sx, sy)), w.axisFrame([0, 0, -sz / 2], [0, 0, 1], [1, 0, 0]), sz); };
  const legsOf = (pts, o) => { const out = []; for (let i = 1; i < pts.length; i++) { const a = sub(pts[i - 1], o), b = sub(pts[i], o), d = sub(b, a), len = Math.hypot(...d); if (len > 0.5) out.push({ a, dir: unit(d), len }); } return out; };

  const putNode = (n, kind) => {
    const ex = idx.get(n.id), st = stFor(n), stl = w.api.GetLine(w.mid, st, false), o = storeyOrigin(w, st);
    const local = [n.at[0] - o[0], n.at[1] - o[1], n.at[2] - o[2]];
    const occ = classFor(n.ifc), rows = kind === 'device' ? deviceRows(n) : cabinetRows(n);
    if (ex) {
      const line = w.touch(ex.eid); line.Name = w.L(n.name); line.Tag = w.L(n.tag); w.write(line);
      w.upsertPset(ex.eid, PSET, rows);
      if (line.ObjectPlacement) { const cur = worldAt(w, line.ObjectPlacement.value); if (Math.hypot(cur[0] - n.at[0], cur[1] - n.at[1], cur[2] - n.at[2]) > 0.01) w.movePlacement(line.ObjectPlacement.value, local[0], local[1], local[2], 0); }
      makePorts(n.id, ex.eid, line.ObjectPlacement.value, n.ports, n.system, null);
      nPut++; return;
    }
    const lp = w.placeAt(stl.ObjectPlacement.value, local[0], local[1], local[2], 0);
    const g = w.gid(guidFor(m.uid + '|' + n.id));
    const eid = w.make(occ, g, w.ownerHistory(), w.L(n.name), null, w.L(n.objectType || null), w.H(lp), null, w.L(n.tag), ...attrsAfterTag(occ, n.predefined));
    w.noteGuid(g, eid);
    body(n.id, eid, [box(n.size)], n.color);
    w.contain(eid, st);
    w.upsertPset(eid, PSET, [['Model', 'IFCLABEL', m.uid], ...rows]);
    makePorts(n.id, eid, lp, n.ports, n.system || 'security', null);
    idx.set(n.id, { eid, ps: {}, cls: occ });
    if (kind === 'device') toSystem(n.system, eid);   // a cabinet belongs to no single system
    nPut++;
  };
  const putLine = (x, kind) => {   // a carrier or a cable: placed at the level's origin, one solid per leg
    const ex = idx.get(x.id), st = stFor(x), stl = w.api.GetLine(w.mid, st, false), o = storeyOrigin(w, st);
    const rows = kind === 'carrier' ? carrierRows(x) : cableRows(x);
    if (ex) {
      const line = w.touch(ex.eid); line.Name = w.L(x.name); w.write(line);
      w.upsertPset(ex.eid, PSET, rows);
      nPut++; return;
    }
    const lp = w.placeAt(stl.ObjectPlacement.value, 0, 0, 0, 0);
    const g = w.gid(guidFor(m.uid + '|' + x.id));
    const cls = kind === 'carrier' ? 'IFCCABLECARRIERSEGMENT' : 'IFCCABLESEGMENT', occ = classFor(cls);
    const pre = kind === 'carrier' ? (x.kind === 'conduit' ? 'CONDUITSEGMENT' : 'CABLETRAYSEGMENT') : 'CABLESEGMENT';
    const eid = w.make(occ, g, w.ownerHistory(), w.L(x.name), null, null, w.H(lp), null, null, ...attrsAfterTag(occ, pre));
    w.noteGuid(g, eid);
    const items = [];
    for (const L of legsOf(x.path, o)) {
      const frame = w.axisFrame(L.a, L.dir, xAxisFor(L.dir));
      const prof = kind === 'carrier' ? (x.kind === 'conduit' ? poly(((x.innerMm || 20) + 6) / 2) : rect(x.widthMm || 100, x.depthMm || 50)) : poly(Math.max(x.odMm || 6, 3) / 2, 8);
      items.push(w.extrudeAt(w.profile(prof), frame, L.len));
    }
    if (!items.length) throw fail('syscabling.err.nolength');
    body(x.id, eid, items, kind === 'carrier' ? '#94a3b8' : (CABLE_COLORS[x.system] || '#64748b'));
    w.contain(eid, st);
    w.upsertPset(eid, PSET, [['Model', 'IFCLABEL', m.uid], ...rows]);
    let lenMm = 0;
    for (let i = 1; i < x.path.length; i++) lenMm += Math.hypot(...sub(x.path[i], x.path[i - 1]));
    if (kind === 'cable') {
      w.upsertPset(eid, 'Pset_CableSegmentTypeConductorSegment', [['CrossSectionalArea', 'IFCAREAMEASURE', x.sizeMm2 ? r6(x.sizeMm2 * 1e-6) : null], ['Material', 'IFCLABEL', x.material === 'al' ? 'ALUMINIUM' : 'COPPER']]);
      w.upsertQto(eid, 'Qto_CableSegmentBaseQuantities', [['Length', 'length', Math.round(x.lengthM * 1000 * 10) / 10]]);
      const first = x.path[0], last = x.path[x.path.length - 1];
      makePorts(x.id, eid, lp, [{ id: 'A', name: 'A', kind: 'cable', flow: 'SOURCEANDSINK', at: sub(first, o) }, { id: 'B', name: 'B', kind: 'cable', flow: 'SOURCEANDSINK', at: sub(last, o) }], x.system, null);
      toSystem(x.system, eid);
    } else { w.upsertQto(eid, 'Qto_CableCarrierSegmentBaseQuantities', [['Length', 'length', Math.round(lenMm * 10) / 10]]); }
    idx.set(x.id, { eid, ps: {}, cls: occ });
    nPut++;
  };

  // put: cabinets and devices first (ports must exist before cables connect to them), carriers, then cables
  const want = new Set(ch.put);
  for (const c of m.cabinets) if (want.has(c.id)) putNode(c, 'cabinet');
  for (const d of m.devices) if (want.has(d.id)) putNode(d, 'device');
  for (const c of m.carriers) if (want.has(c.id)) putLine(c, 'carrier');
  for (const c of m.cables) if (want.has(c.id)) putLine(c, 'cable');

  // ---- connections: make the missing IfcRelConnectsPorts, take away the ones the model no longer has
  const have = new Map();   // 'a|b' of port element ids (either order) → relation id
  const ours = new Set(portEid.values());
  for (const rid of util.ids(w.api, w.mid, 'IFCRELCONNECTSPORTS')) {
    const r = w.api.GetLine(w.mid, rid, false), a = r.RelatingPort?.value, b = r.RelatedPort?.value;
    if (ours.has(a) || ours.has(b)) have.set(a + '|' + b, rid);
  }
  const wanted = new Set();
  for (const c of m.connections) {
    const a = portEid.get(c.a), b = portEid.get(c.b);
    if (a === undefined || b === undefined) continue;
    wanted.add(a + '|' + b); wanted.add(b + '|' + a);
    if (!have.has(a + '|' + b) && !have.has(b + '|' + a)) { w.make('IFCRELCONNECTSPORTS', w.guid(), w.ownerHistory(), w.L(c.kind), w.L(c.id), w.H(a), w.H(b), null); have.set(a + '|' + b, -1); }
  }
  for (const [key, rid] of have) { if (rid > 0 && !wanted.has(key)) { w.touch(rid); util.deleteLine(w.api, w.mid, rid); } }

  // ---- distribution systems (IFC4 and later)
  if (v4 && inSystem.size && sch && sch.entity('IFCDISTRIBUTIONSYSTEM')) {
    for (const [key, list] of inSystem) {
      if (!list.length) continue;
      const nameKey = SYSTEM_NAMES[key], e = sysEnum(key);
      let sys = null;
      for (const sid of util.ids(w.api, w.mid, 'IFCDISTRIBUTIONSYSTEM')) { const l = w.api.GetLine(w.mid, sid, false); if (util.val(l.Name) === nameKey) { sys = sid; break; } }
      if (sys === null) { const g = w.gid(guidFor('system|' + key)); sys = w.make('IFCDISTRIBUTIONSYSTEM', g, w.ownerHistory(), w.L(nameKey), null, null, null, e); w.noteGuid(g, sys); }
      let rel = null;
      for (const rid of util.ids(w.api, w.mid, 'IFCRELASSIGNSTOGROUP')) { const r = w.api.GetLine(w.mid, rid, false); if (r.RelatingGroup?.value === sys) { rel = rid; break; } }
      if (rel) { const l = w.touch(rel); l.RelatedObjects = [...l.RelatedObjects, ...list.map((x) => w.H(x))]; w.write(l); }
      else w.make('IFCRELASSIGNSTOGROUP', w.guid(), w.ownerHistory(), null, null, list.map((x) => w.H(x)), null, w.H(sys));
    }
  }
  // ---- the settings, on the IfcProject
  if (spec.settings) {
    const proj = util.ids(w.api, w.mid, 'IFCPROJECT')[0];
    if (proj !== undefined) { const s = cleanSettings(spec.settings); w.upsertPset(proj, SETTINGS_PSET, Object.entries(s).map(([k, x]) => [k[0].toUpperCase() + k.slice(1), 'IFCREAL', x])); }
  }
  return { put: nPut, dropped: nDrop };
}
