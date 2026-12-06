/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model.js — the connection model of the Systems cabling add-on (0.13 LVS.1, LVS.2; DOM-free, no imports but the catalogue).
 *
 * THE FILE OF RECORD IS THE IFC MODEL. This plain JSON is what `ifc.js` reads out of the model and what the checks, routing and every panel tab work on.
 * After any change the host writes the parts that changed (`takeChanges`) and reads the whole model again, so nothing lives only here.
 *
 *   model = {
 *     version: 1, uid: 'k3f9a2' (made once, keeps GlobalIds apart between models),
 *     settings: { … DEFAULT_SETTINGS … },
 *     devices:  [{ id: 'D1', guid, typeId, name, tag, storey (GlobalId of the level), at: [x, y, z] mm WORLD, parent ('' | a cabinet id: the device sits in it),
 *                  rackU (null | first rack unit, 1 = bottom), system (key of SYSTEMS), ifc, predefined, objectType, size [w, d, h] mm, color,
 *                  supplyV, vMin, drawW, standbyW, poeBudgetW, outV, outA, batteryAh, batteryV, standbyH, alarmH, ageFactor, passive, panel,
 *                  ports: [{ id: 'p1', name, kind, flow, poePse, poeClass, voltageV, maxA, at: [x, y, z] mm from the device }] }],
 *     cabinets: [{ id: 'C1', guid, typeId, name, tag, kind: 'cabinet' | 'rack', storey, at, units, ifc, predefined, objectType, size, color, ports: [...] }],
 *     carriers: [{ id: 'T1', guid, typeId, name, kind: 'conduit' | 'tray', storey, path: [[x, y, z]…] mm WORLD, innerMm, widthMm, depthMm, fillPct (null = default limit) }],
 *     cables:   [{ id: 'W1', guid, typeId, name, system, storey, a: 'D1#p1', b: 'C1#p3' (the ports at the two ends), carriers: ['T1', …] (in order),
 *                  path: [[x, y, z]…] mm WORLD, extraM (slack and terminations), lengthM (the drawn path + extraM), sizeMm2, cores, odMm, material, family }],
 *     connections: [{ id: 'X1', a: 'D1#p1', b: 'W1#A', kind: 'cable-end' | 'internal' }]   (IfcRelConnectsPorts; 'internal' = a wire or patch cord inside a cabinet)
 *   }
 * A port reference is `<node id>#<port id>`; a cable has two ports, `A` (at path[0]) and `B` (at the last point). Terminals are the ports of kind
 * 'terminal' on a cabinet (and 'jack' on a rack's patch field). Ids are stable: the IFC element carries its id in the CadCraft_Syscabling set.
 * Coordinates are millimetres in the project's world axes (Z up), in the file's own coordinates.
 *
 * Changes: every function that changes the model records what to write in `model.changes` ({ put: [ids], drop: [ids] }); `takeChanges(model)` hands
 * the list over and empties it. (`changes` is not part of the file.)
 */
import { DEVICE_TYPES, CABINET_TYPES, expandPorts, fits, familyOfPort, SYSTEMS, deviceType, cabinetType } from './catalog.js';

/* i18n-ignore-start: the sentences of these figures are the texts syscabling.setting.cite.* of lang/en.json (a test keeps them equal) */
/** Every number a result depends on that is not in the IFC elements: each is a DEFAULT the person can change; none is a code requirement. */
export const REQUIREMENTS = {
  maxDropPct: { value: 5, unit: '%', cite: 'A common design allowance for low-voltage DC runs; not a code requirement. A device\'s own lowest working voltage is checked first.', read: 'none' },
  tempC: { value: 20, unit: '°C', cite: 'Copper resistivity is quoted at 20 °C (annealed copper standard, IEC 60028). A cable in a warm ceiling runs hotter: raise it.', read: 'none' },
  standbyH: { value: 24, unit: 'h', cite: 'A starting figure for the time a system runs on its battery with no alarm. The hours the system must last differ by country and by kind of system; type yours. Not a code requirement.', read: 'none' },
  alarmH: { value: 0.5, unit: 'h', cite: 'A starting figure for the time in alarm at the end of the standby time. Differs by country and system; type yours. Not a code requirement.', read: 'none' },
  ageFactor: { value: 1.25, unit: '', cite: 'A starting figure for aging and temperature of the battery (it holds less than its label as it ages). Use your battery maker\'s figure. Not a code requirement.', read: 'none' },
  spareTargetPct: { value: 20, unit: '%', cite: 'A common planning allowance for spare ports and points; not a code requirement.', read: 'none' },
  extraM: { value: 2, unit: 'm', cite: 'Slack, service loops and terminations added to every routed cable; your own figure wins.', read: 'none' },
  poeWarnPct: { value: 90, unit: '%', cite: 'The share of a switch\'s PoE budget at which the checks start to warn; your own figure.', read: 'none' },
  dataMaxM: { value: 100, unit: 'm', cite: 'The 100 m channel length of twisted-pair Ethernet (ISO/IEC 11801 and TIA-568: 90 m permanent link plus 10 m of cords); not checked against the standards.', read: 'none' },
};
/* i18n-ignore-end */
export const DEFAULT_SETTINGS = Object.fromEntries(Object.entries(REQUIREMENTS).map(([k, v]) => [k, v.value]));

/** An error a person can read: its message is the text key (lang/en.json), `key` says so; the panel shows t(key). */
export const fail = (key) => Object.assign(new Error(key), { key });
const num = (v, d = null) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
const pos = (v, d = null) => (num(v, 0) > 0 ? Number(v) : d);
const str = (v, max = 120) => (v === null || v === undefined ? '' : String(v).slice(0, max));
const pt = (p) => (Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every((x) => Number.isFinite(Number(x))) ? [Number(p[0]), Number(p[1]), Number(p[2])] : null);
const at3 = (p) => pt(p) || [0, 0, 0];
const r1 = (v) => Math.round(v * 10) / 10;

export const portRef = (node, port) => node + '#' + port;
export function parseRef(ref) { const s = String(ref || ''), i = s.indexOf('#'); return i < 0 ? { node: s, port: '' } : { node: s.slice(0, i), port: s.slice(i + 1) }; }

export function newModel(opts = {}) {
  const uid = opts.uid || Math.random().toString(36).slice(2, 8);
  return { version: 1, uid, settings: cleanSettings(opts.settings), devices: [], cabinets: [], carriers: [], cables: [], connections: [], changes: { put: [], drop: [] } };
}
export function cleanSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}, out = {};
  for (const [k, d] of Object.entries(DEFAULT_SETTINGS)) out[k] = k === 'tempC' ? num(s[k], d) : pos(s[k], d);
  return out;
}

/** Clean ports (a port may come from a file written by an older build). */
function cleanPorts(list) {
  return (Array.isArray(list) ? list : []).map((p, i) => {
    const o = { id: str(p.id, 20) || 'p' + (i + 1), name: str(p.name, 60), kind: str(p.kind, 20) || 'terminal', flow: ['SOURCE', 'SINK', 'SOURCEANDSINK'].includes(p.flow) ? p.flow : 'SOURCEANDSINK' };
    for (const f of ['poePse', 'poeClass', 'voltageV', 'maxA']) if (num(p[f]) !== null) o[f] = Number(p[f]);
    if (pt(p.at)) o.at = pt(p.at);
    return o;
  });
}
export function cleanModel(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const m = newModel({ uid: str(r.uid, 20) || undefined, settings: r.settings });
  const common = (x, id) => ({ id: str(x.id, 20) || id, guid: str(x.guid, 30), typeId: str(x.typeId, 60), name: str(x.name, 120), tag: str(x.tag, 60), storey: str(x.storey, 40), at: at3(x.at) });
  m.devices = (Array.isArray(r.devices) ? r.devices : []).map((x, i) => ({ ...common(x, 'D' + (i + 1)), parent: str(x.parent, 20), rackU: pos(x.rackU), system: SYSTEMS[x.system] ? x.system : 'security', ifc: str(x.ifc, 60) || 'IFCBUILDINGELEMENTPROXY', predefined: str(x.predefined, 40), objectType: str(x.objectType, 60),
    size: Array.isArray(x.size) && x.size.length === 3 ? x.size.map((v) => pos(v, 100)) : [100, 100, 100], color: /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '#64748b',
    supplyV: pos(x.supplyV), vMin: pos(x.vMin), drawW: num(x.drawW), standbyW: num(x.standbyW), poeBudgetW: pos(x.poeBudgetW), outV: pos(x.outV), outA: pos(x.outA), batteryAh: num(x.batteryAh), batteryV: pos(x.batteryV),
    standbyH: pos(x.standbyH), alarmH: pos(x.alarmH), ageFactor: pos(x.ageFactor), passive: x.passive === true, panel: x.panel === true, ports: cleanPorts(x.ports) }));
  m.cabinets = (Array.isArray(r.cabinets) ? r.cabinets : []).map((x, i) => ({ ...common(x, 'C' + (i + 1)), kind: x.kind === 'rack' ? 'rack' : 'cabinet', units: Math.max(0, Math.round(num(x.units, 0))), ifc: str(x.ifc, 60) || 'IFCELECTRICDISTRIBUTIONBOARD', predefined: str(x.predefined, 40), objectType: str(x.objectType, 60),
    size: Array.isArray(x.size) && x.size.length === 3 ? x.size.map((v) => pos(v, 100)) : [600, 250, 800], color: /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '#64748b', ports: cleanPorts(x.ports) }));
  m.carriers = (Array.isArray(r.carriers) ? r.carriers : []).map((x, i) => ({ ...common(x, 'T' + (i + 1)), kind: x.kind === 'conduit' ? 'conduit' : 'tray', path: (Array.isArray(x.path) ? x.path : []).map(pt).filter(Boolean), innerMm: pos(x.innerMm), widthMm: pos(x.widthMm), depthMm: pos(x.depthMm), fillPct: pos(x.fillPct) }));
  m.cables = (Array.isArray(r.cables) ? r.cables : []).map((x, i) => ({ ...common(x, 'W' + (i + 1)), system: SYSTEMS[x.system] ? x.system : 'security', a: str(x.a, 40), b: str(x.b, 40), carriers: (Array.isArray(x.carriers) ? x.carriers : []).map((c) => str(c, 20)).filter(Boolean),
    path: (Array.isArray(x.path) ? x.path : []).map(pt).filter(Boolean), extraM: Math.max(0, num(x.extraM, 0)), lengthM: Math.max(0, num(x.lengthM, 0)), sizeMm2: pos(x.sizeMm2), cores: pos(x.cores) ? Math.round(pos(x.cores)) : null, odMm: pos(x.odMm), material: x.material === 'al' ? 'al' : 'cu',
    family: ['data', 'power', 'signal', 'audio'].includes(x.family) ? x.family : 'signal' }));
  m.connections = (Array.isArray(r.connections) ? r.connections : []).map((x, i) => ({ id: str(x.id, 20) || 'X' + (i + 1), a: str(x.a, 40), b: str(x.b, 40), kind: x.kind === 'internal' ? 'internal' : 'cable-end' })).filter((x) => x.a && x.b);
  return m;
}

// ---- recording what to write
export function touch(model, ...ids) { for (const id of ids) if (id && !model.changes.put.includes(id)) model.changes.put.push(id); }
function dropped(model, id) { model.changes.put = model.changes.put.filter((x) => x !== id); if (!model.changes.drop.includes(id)) model.changes.drop.push(id); }
export function takeChanges(model) { const c = model.changes; model.changes = { put: [], drop: [] }; return c; }

// ---- ids
const PREFIX = { device: 'D', cabinet: 'C', carrier: 'T', cable: 'W', connection: 'X' };
export function nextId(model, what) {
  const list = what === 'device' ? model.devices : what === 'cabinet' ? model.cabinets : what === 'carrier' ? model.carriers : what === 'cable' ? model.cables : model.connections;
  let n = list.reduce((a, x) => Math.max(a, Number(String(x.id).slice(1)) || 0), 0) + 1;
  while (model.changes.drop.includes(PREFIX[what] + n)) n++;   // an id dropped in this change is not handed out again before it is written
  return PREFIX[what] + n;
}

// ---- finding things
export function node(model, id) { return model.devices.find((x) => x.id === id) || model.cabinets.find((x) => x.id === id) || null; }
export const holders = (model) => [...model.cabinets, ...model.devices];
export const carrier = (model, id) => model.carriers.find((x) => x.id === id) || null;
export const cable = (model, id) => model.cables.find((x) => x.id === id) || null;
/** The port a reference names (cable ends A and B included), with its holder. → { node, port } | null */
export function portOf(model, ref) {
  const { node: nid, port } = parseRef(ref);
  const w = cable(model, nid);
  if (w) return port === 'A' || port === 'B' ? { node: w, port: { id: port, name: port, kind: 'cable', flow: 'SOURCEANDSINK' } } : null;
  const n = node(model, nid);
  const p = n && n.ports.find((x) => x.id === port);
  return p ? { node: n, port: p } : null;
}
/** The ports of a device or cabinet, with the connections each has. */
export function portsByDevice(model, id) {
  const n = node(model, id);
  if (!n) return [];
  return n.ports.map((p) => ({ ...p, ref: portRef(id, p.id), connections: model.connections.filter((c) => c.a === portRef(id, p.id) || c.b === portRef(id, p.id)) }));
}
export const isUsed = (model, ref) => model.connections.some((c) => c.a === ref || c.b === ref);
/** The ports of a node that are free (nothing connected) and take this cable family; kinds narrows to port kinds. */
export function freePorts(model, id, family = null, kinds = null) {
  const n = node(model, id);
  if (!n) return [];
  return n.ports.filter((p) => !isUsed(model, portRef(id, p.id)) && (!family || fits(family, p.kind)) && (!kinds || kinds.includes(p.kind)));
}
/**
 * The ports of a node that can still take a wire made inside a cabinet (`connectInside`): a terminal, jack or other port of a cabinet or passive device takes one
 * internal wire (a field cable may already be landed on its other side); a port of an active device must have nothing on it.
 */
export function wirablePorts(model, id) {
  const n = node(model, id);
  if (!n) return [];
  const passive = n.kind === 'cabinet' || n.kind === 'rack' || n.passive === true;
  return n.ports.filter((p) => { const ref = portRef(id, p.id); return !model.connections.some((c) => (c.a === ref || c.b === ref) && (!passive || c.kind === 'internal')); });
}
/** The cabinet a device sits in (its `parent`), or null. */
export const cabinetOf = (model, deviceId) => { const d = model.devices.find((x) => x.id === deviceId); return d && d.parent ? model.cabinets.find((x) => x.id === d.parent) || null : null; };
export const devicesIn = (model, cabinetId) => model.devices.filter((d) => d.parent === cabinetId);
/** A cabinet or rack by id, tag or name (case ignored), or the nearest to a point [x, y, z] (mm) when given a point. */
export function findCabinet(model, key) {
  if (Array.isArray(key)) {
    let best = null, bd = Infinity;
    for (const c of model.cabinets) { const d = Math.hypot(c.at[0] - key[0], c.at[1] - key[1], c.at[2] - key[2]); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  const k = String(key || '').toLowerCase();
  return model.cabinets.find((c) => c.id.toLowerCase() === k) || model.cabinets.find((c) => c.tag && c.tag.toLowerCase() === k) || model.cabinets.find((c) => c.name.toLowerCase() === k) || null;
}
/** The device a port belongs to if the node is in a cabinet: the position a cable has to reach is the cabinet's. */
export function placeOf(model, nodeId) { const n = node(model, nodeId); if (!n) return null; if (n.parent) { const c = model.cabinets.find((x) => x.id === n.parent); if (c) return c; } return n; }

// ---- adding
function spot(model, spec) {
  const parent = spec.parent ? model.cabinets.find((c) => c.id === spec.parent) : null;
  const at = pt(spec.at) || (parent ? parent.at.slice() : [0, 0, 0]);
  return { at, storey: str(spec.storey, 40) || (parent ? parent.storey : '') };
}
/** Put a device from a type (a catalogue type, or one the person made). spec = { name, tag, at, storey, parent, rackU, overrides }. → the device */
export function addDevice(model, type, spec = {}) {
  const t = typeof type === 'string' ? deviceType(type) : type;
  if (!t) throw fail('syscabling.err.unknowntype');
  const s = spot(model, spec);
  const id = nextId(model, 'device');
  const n = model.devices.filter((d) => d.typeId === t.id).length + 1;
  const d = cleanModel({ devices: [{ id, typeId: t.id, name: spec.name || (t.name || t.id) + ' ' + n, tag: spec.tag || '', storey: s.storey, at: s.at, parent: spec.parent || '', rackU: spec.rackU, system: t.system, ifc: t.ifc, predefined: t.predefined, objectType: t.objectType || '',
    size: t.size, color: t.color, supplyV: t.supplyV, vMin: t.vMin, drawW: t.drawW, standbyW: t.standbyW, poeBudgetW: t.poeBudgetW, outV: t.outV, outA: t.outA, batteryAh: t.batteryAh, batteryV: t.batteryV, passive: t.passive, panel: t.panel,
    ports: expandPorts(t), ...(spec.overrides || {}) }] }).devices[0];
  model.devices.push(d); touch(model, id);
  return d;
}
export function addCabinet(model, type, spec = {}) {
  const t = typeof type === 'string' ? cabinetType(type) : type;
  if (!t) throw fail('syscabling.err.unknowntype');
  const s = spot(model, { ...spec, parent: '' });
  const id = nextId(model, 'cabinet');
  const c = cleanModel({ cabinets: [{ id, typeId: t.id, name: spec.name || (t.name || t.id) + ' ' + (model.cabinets.length + 1), tag: spec.tag || '', storey: s.storey, at: s.at, kind: t.kind, units: t.units, ifc: t.ifc, predefined: t.predefined, objectType: t.objectType || '', size: t.size, color: t.color, ports: expandPorts(t) }] }).cabinets[0];
  model.cabinets.push(c); touch(model, id);
  return c;
}
/** A carrier (conduit or tray) along a path of points. spec = { name, kind, path, innerMm, widthMm, depthMm, fillPct, storey, typeId }. */
export function addCarrier(model, spec) {
  const id = nextId(model, 'carrier');
  const c = cleanModel({ carriers: [{ id, typeId: spec.typeId || '', name: spec.name || 'Carrier ' + (model.carriers.length + 1), kind: spec.kind, storey: spec.storey, at: [0, 0, 0], path: spec.path, innerMm: spec.innerMm, widthMm: spec.widthMm, depthMm: spec.depthMm, fillPct: spec.fillPct }] }).carriers[0];
  if (c.path.length < 2) throw fail('syscabling.err.carrier2');
  model.carriers.push(c); touch(model, id);
  return c;
}
/** Add more ports to a device or cabinet (more terminals, more jacks). → the new ports */
export function addPorts(model, id, { count = 1, kind = 'terminal', name = null, flow = 'SOURCEANDSINK', extra = {} } = {}) {
  const n = node(model, id);
  if (!n) throw fail('syscabling.err.unknownnode');
  let k = n.ports.reduce((a, p) => Math.max(a, Number(String(p.id).slice(1)) || 0), 0);
  const base = n.ports.filter((p) => p.kind === kind).length, made = [];
  for (let i = 1; i <= Math.max(1, Math.round(count)); i++) {
    k++;
    const p = { id: 'p' + k, name: String(name || (kind === 'terminal' ? 'T{n}' : kind === 'jack' ? 'J{n}' : kind + ' {n}')).replace('{n}', String(base + i)), kind, flow, ...extra };
    n.ports.push(p); made.push(p);
  }
  touch(model, id);
  return made;
}
/** Connect two ports: a record of IfcRelConnectsPorts. → the connection */
export function connect(model, a, b, kind = 'internal') {
  const c = { id: nextId(model, 'connection'), a, b, kind: kind === 'cable-end' ? 'cable-end' : 'internal' };
  model.connections.push(c);
  touch(model, parseRef(a).node, parseRef(b).node);
  return c;
}
/** A wire or patch cord inside a cabinet between two of its ports (a terminal and a switch port, a jack and a controller point). Refuses a port in use (see `busy`). */
export function connectInside(model, a, b) {
  const pa = portOf(model, a), pb = portOf(model, b);
  if (!pa || !pb) throw fail('syscabling.err.unknownport');
  // a terminal or jack has two sides (the field cable behind, the wire or patch cord in front): it takes one internal wire; a port of an active device takes one connection of any kind
  const busy = (ref, p) => model.connections.some((c) => (c.a === ref || c.b === ref) && (c.kind === 'internal' || !isPassive(model, p.node.id)));
  if (busy(a, pa) || busy(b, pb)) throw fail('syscabling.err.portinuse');
  return connect(model, a, b, 'internal');
}
export function disconnect(model, connectionId) {
  const c = model.connections.find((x) => x.id === connectionId);
  if (!c) return false;
  model.connections = model.connections.filter((x) => x !== c);
  touch(model, parseRef(c.a).node, parseRef(c.b).node);
  return true;
}
/** Take a cable out (its two connections go with it). */
export function removeCable(model, id) {
  const w = cable(model, id);
  if (!w) return false;
  const other = model.connections.filter((c) => parseRef(c.a).node === id || parseRef(c.b).node === id);
  model.connections = model.connections.filter((c) => !other.includes(c));
  model.cables = model.cables.filter((x) => x !== w);
  dropped(model, id);
  return true;
}
/** Take a device, cabinet or carrier out; the cables that end on a device or cabinet go with it. → ids removed */
export function removeNode(model, id) {
  const gone = [];
  if (cable(model, id)) { removeCable(model, id); return [id]; }
  if (carrier(model, id)) {
    model.carriers = model.carriers.filter((x) => x.id !== id);
    for (const w of model.cables) if (w.carriers.includes(id)) { w.carriers = w.carriers.filter((c) => c !== id); touch(model, w.id); }
    dropped(model, id); return [id];
  }
  const n = node(model, id);
  if (!n) return gone;
  for (const w of model.cables.slice()) if (parseRef(w.a).node === id || parseRef(w.b).node === id) { removeCable(model, w.id); gone.push(w.id); }
  for (const c of model.connections.filter((x) => parseRef(x.a).node === id || parseRef(x.b).node === id)) disconnect(model, c.id);
  for (const d of model.devices.filter((x) => x.parent === id)) { d.parent = ''; touch(model, d.id); }
  model.devices = model.devices.filter((x) => x !== n);
  model.cabinets = model.cabinets.filter((x) => x !== n);
  dropped(model, id); gone.push(id);
  return gone;
}
/** Change fields of a device, cabinet or carrier (name, tag, at, drawW, …); an `at` change moves it. */
export function setFields(model, id, fields) {
  const n = node(model, id) || carrier(model, id) || cable(model, id);
  if (!n) throw fail('syscabling.err.unknownid');
  const slot = model.devices.includes(n) ? 'devices' : model.cabinets.includes(n) ? 'cabinets' : model.carriers.includes(n) ? 'carriers' : 'cables';
  const clean = cleanModel({ [slot]: [{ ...n, ...fields }] })[slot][0];
  for (const k of Object.keys(fields)) if (k !== 'id' && k !== 'ports' && k in clean) n[k] = clean[k];
  touch(model, id);
  return n;
}

// ---- reading the connections
/** The far side of a port: the ports a connection joins it to. */
export function peers(model, ref) { const out = []; for (const c of model.connections) { if (c.a === ref) out.push(c.b); else if (c.b === ref) out.push(c.a); } return out; }
const isPassive = (model, nodeId) => { const n = node(model, nodeId); return !!n && (n.kind === 'cabinet' || n.kind === 'rack' || n.passive === true); };
/**
 * Follow a port to the active port at the end of its chain: across a cable (end A to end B), through the passive ports it lands on (terminals, jacks,
 * patch panels) by the 'internal' connections made inside the cabinet, to the first port of a device that is not passive.
 * → { peer: 'D4#p2' | null, cables: ['W1', …], lengthM, via: ['C1#p3', …] }. A chain that stops at a passive port has peer null.
 */
export function farEnd(model, ref, seen = new Set()) {
  const out = { peer: null, cables: [], lengthM: 0, via: [] };
  let here = ref;
  for (let guard = 0; guard < 40; guard++) {
    seen.add(here);
    const nexts = peers(model, here).filter((r) => !seen.has(r));
    if (!nexts.length) return out;
    let next = nexts[0];
    const { node: nid, port } = parseRef(next);
    const w = cable(model, nid);
    if (w) {   // arrived at a cable end: jump to the other end, then on to what that end connects to
      out.cables.push(w.id); out.lengthM += w.lengthM;
      const far = portRef(w.id, port === 'A' ? 'B' : 'A');
      seen.add(next); here = far; continue;
    }
    if (isPassive(model, nid)) { out.via.push(next); here = next; continue; }
    out.peer = next; return out;
  }
  return out;
}

/**
 * The connection list: one row per cable, from its two ends. (Lane C builds the schedules on this list; lane B reads the same rows.)
 * → [{ cable, name, system, typeId, family, from: { node, name, tag, port, portName, kind }, to: { … }, carriers, lengthM, sizeMm2, cores }]
 */
export function connectionList(model) {
  const end = (ref) => {
    const p = portOf(model, ref);
    return p ? { node: p.node.id, name: p.node.name, tag: p.node.tag || '', port: p.port.id, portName: p.port.name, kind: p.port.kind, ref } : { node: parseRef(ref).node, name: '', tag: '', port: parseRef(ref).port, portName: '', kind: '', ref };
  };
  return model.cables.map((w) => ({ cable: w.id, name: w.name, system: w.system, typeId: w.typeId, family: w.family, from: end(w.a), to: end(w.b), carriers: w.carriers.slice(), lengthM: r1(w.lengthM), sizeMm2: w.sizeMm2, cores: w.cores }));
}
/** The cables that end on a device or cabinet. */
export const cablesOf = (model, nodeId) => model.cables.filter((w) => parseRef(w.a).node === nodeId || parseRef(w.b).node === nodeId);
/** How many ports of each kind a node has, and how many are connected. → { kind: { total, used } } */
export function portCounts(model, nodeId) {
  const out = {};
  for (const p of portsByDevice(model, nodeId)) { const o = (out[p.kind] ||= { total: 0, used: 0 }); o.total++; if (p.connections.length) o.used++; }
  return out;
}
export { familyOfPort, DEVICE_TYPES, CABINET_TYPES };
