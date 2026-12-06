/* SPDX-License-Identifier: Apache-2.0 */
/**
 * schedule-libitems.js — Library items that become devices (0.13 LVS.7). A generic Library item for a camera, reader, switch and so on is placed in BimCraft as an
 * ordinary element (its IFC class from the item, a type with the CadCraft_LibraryItem property set, and the item's source attributes in CadCraft_SourceAttributes).
 * The item says WHICH catalogue device type it is with one source attribute:
 *
 *     CC-SYSCABLING-TYPE = <a device type id of catalog.js>     (for example cam-ip-dome)
 *
 * and the add-on does the rest: `scanPlaced` finds such elements that are not devices yet (nor are they by name: `typeForName` knows the names of the items in
 * LIBRARY_ITEMS), `adoptWrite` gives each one its device id, its ports (IfcDistributionPort nested on the element, the same ports the catalogue type gives) and its
 * distribution system, as ONE write (one undo step), keeping the element the person placed (its position, shape and type). Nothing is created twice: an element that
 * already has a CadCraft_Syscabling Id is never scanned again.
 *
 * LIBRARY_ITEMS is also the list the seed generator (tools/library/lowvoltage-items.mjs) writes the item files from, so the names here and in the Library are the same.
 * DOM-free; works on BimCraft's ModelWriter `w` and the app's `util = { ids, val, deleteLine }` like ifc.js.
 */
import { DEVICE_TYPES, IFC_CLASSES, SYSTEMS, deviceType } from './catalog.js';
import { PSET, SYSTEM_NAMES, writeChanges, guidFor } from './ifc.js';

export const ITEM_ATTR = 'CC-SYSCABLING-TYPE';
export const SOURCE_PSET = 'CadCraft_SourceAttributes';   // the property set BimCraft writes an item's source attributes into (ifc-place.js PSETS.source)

/** The generic items (key, name, catalogue type). Names say "cabled" so a person finds them as the ones that come with ports; none names a maker. */
/* i18n-ignore-start: the names of the Library items (English, as the whole Library is) */
export const LIBRARY_ITEMS = [
  { key: 'cabled-ip-camera-dome', name: 'Generic cabled IP camera, dome', typeId: 'cam-ip-dome' },
  { key: 'cabled-ip-camera-ptz', name: 'Generic cabled IP camera, PTZ', typeId: 'cam-ip-ptz' },
  { key: 'cabled-analog-camera-bullet', name: 'Generic cabled analog camera, bullet', typeId: 'cam-analog' },
  { key: 'cabled-card-reader-door', name: 'Generic cabled card reader, door mounted', typeId: 'reader-card' },
  { key: 'cabled-door-controller-2', name: 'Generic cabled door controller, 2 doors', typeId: 'door-controller' },
  { key: 'cabled-electric-strike', name: 'Generic cabled electric strike', typeId: 'lock-strike' },
  { key: 'cabled-door-contact', name: 'Generic cabled door contact', typeId: 'contact-door' },
  { key: 'cabled-exit-button', name: 'Generic cabled exit button', typeId: 'exit-button' },
  { key: 'cabled-ip-intercom-station', name: 'Generic cabled IP intercom station', typeId: 'intercom-ip' },
  { key: 'cabled-ceiling-speaker-6in', name: 'Generic cabled ceiling speaker, 6 in', typeId: 'speaker-ceiling' },
  { key: 'cabled-amplifier-4-zone-1u', name: 'Generic cabled amplifier, 4 zone, 1U', typeId: 'amp-4ch' },
  { key: 'cabled-nvr-16-1u', name: 'Generic cabled network video recorder, 16 channel, 1U', typeId: 'nvr-16' },
  { key: 'cabled-switch-poe-24-1u', name: 'Generic cabled network switch, 24 port PoE, 1U', typeId: 'switch-poe-24' },
  { key: 'cabled-switch-poe-8', name: 'Generic cabled network switch, 8 port PoE', typeId: 'switch-poe-8' },
  { key: 'cabled-switch-24-1u', name: 'Generic cabled network switch, 24 port, 1U', typeId: 'switch-24' },
  { key: 'cabled-patch-panel-24-1u', name: 'Generic cabled patch panel, 24 port, 1U', typeId: 'patch-24' },
  { key: 'cabled-controller-24v', name: 'Generic cabled programmable controller, 24 V', typeId: 'plc-small' },
  { key: 'cabled-relay-module-8', name: 'Generic cabled relay module, 8 channel', typeId: 'relay-8' },
];
/* i18n-ignore-end */
const BY_NAME = new Map(LIBRARY_ITEMS.map((x) => [x.name.toLowerCase(), x.typeId]));
/** The device type id an item name stands for, or ''. */
export const typeForName = (name) => BY_NAME.get(String(name || '').trim().toLowerCase()) || '';
/** The device type id for an element: its CC-SYSCABLING-TYPE attribute when that names a catalogue type, else its name when it is one of ours. */
export function typeForElement(name, attrs) {
  const a = attrs && attrs[ITEM_ATTR] !== undefined && attrs[ITEM_ATTR] !== null ? String(attrs[ITEM_ATTR]).trim() : '';
  if (a && deviceType(a)) return a;
  const n = typeForName(name);
  return n && deviceType(n) ? n : '';
}

const worldAt = (w, lp) => { const M = w.api.GetWorldTransformMatrix(w.mid, lp); return [M[12] * w.unitMm, M[13] * w.unitMm, M[14] * w.unitMm]; };
const SCAN_CLASSES = [...IFC_CLASSES.filter((c) => c !== 'IFCELECTRICDISTRIBUTIONBOARD')];

/**
 * The elements of the open model that a Library item made and that are not devices yet.
 * → [{ eid, typeId, name, tag, at [x, y, z] mm world, storey (GlobalId of the level it is on), ifc (its class), via: 'attribute' | 'name' }]
 */
export function scanPlaced(w, util) {
  const storeyOf = new Map();
  try { for (const rid of util.ids(w.api, w.mid, 'IFCRELCONTAINEDINSPATIALSTRUCTURE')) { const r = w.api.GetLine(w.mid, rid, false); const sg = w.guidOf(r.RelatingStructure.value); for (const h of r.RelatedElements || []) storeyOf.set(h.value, sg); } } catch { /* none */ }
  const out = [];
  for (const cls of SCAN_CLASSES) {
    let list = [];
    try { list = util.ids(w.api, w.mid, cls); } catch { list = []; }
    for (const eid of list) {
      let ours = null;
      try { ours = w.readPset(eid, PSET); } catch { ours = null; }
      if (ours && ours.Id) continue;
      const line = w.api.GetLine(w.mid, eid, false);
      if (!line || !line.ObjectPlacement) continue;
      let attrs = null;
      try { attrs = w.readPset(eid, SOURCE_PSET); } catch { attrs = null; }
      const name = util.val(line.Name) || '', typeId = typeForElement(name, attrs);
      if (!typeId) continue;
      out.push({ eid, typeId, name, tag: util.val(line.Tag) || '', at: worldAt(w, line.ObjectPlacement.value), storey: storeyOf.get(eid) || '', ifc: cls, via: attrs && attrs[ITEM_ATTR] ? 'attribute' : 'name' });
    }
  }
  return out.sort((a, b) => a.eid - b.eid);
}

/**
 * Write the adoption. spec = { model (model JSON with the new devices already added by `addDevice`: ids, ports, positions), changes: { put, drop }, made: [{ eid, id }], storey }.
 * Inside ONE api.model.write: stamp each element with its device id, let ifc.js writeChanges finish them as it does any device it finds (name, tag, property set, ports
 * nested with their Pset_DistributionPortCommon), then add them to their distribution system. → { adopted: n }
 */
export function adoptWrite(w, util, spec) {
  const uid = spec.model.uid;
  for (const m of spec.made) w.upsertPset(m.eid, PSET, [['Id', 'IFCLABEL', m.id], ['Kind', 'IFCLABEL', 'device'], ['Model', 'IFCLABEL', uid]]);
  writeChanges(w, util, { model: spec.model, changes: spec.changes, storey: spec.storey });
  const v4 = typeof w.v4 === 'boolean' ? w.v4 : true;
  const sch = typeof w.fileSchema === 'function' ? w.fileSchema() : null;
  if (v4 && sch && sch.entity('IFCDISTRIBUTIONSYSTEM')) {
    const bySystem = new Map();
    for (const m of spec.made) { const d = spec.model.devices.find((x) => x.id === m.id); if (d && SYSTEMS[d.system]) { if (!bySystem.has(d.system)) bySystem.set(d.system, []); bySystem.get(d.system).push(m.eid); } }
    const tbl = sch.table && sch.table.typ && sch.table.typ.IFCDISTRIBUTIONSYSTEMENUM;
    for (const [key, list] of bySystem) {
      const e = SYSTEMS[key].ifc, en = tbl && !String(tbl[2]).split(';').includes(e) ? 'NOTDEFINED' : e, nameKey = SYSTEM_NAMES[key];
      let sys = null;
      for (const sid of util.ids(w.api, w.mid, 'IFCDISTRIBUTIONSYSTEM')) { const l = w.api.GetLine(w.mid, sid, false); if (util.val(l.Name) === nameKey) { sys = sid; break; } }
      if (sys === null) { const g = w.gid(guidFor('system|' + key)); sys = w.make('IFCDISTRIBUTIONSYSTEM', g, w.ownerHistory(), w.L(nameKey), null, null, null, en); w.noteGuid(g, sys); }
      let rel = null;
      for (const rid of util.ids(w.api, w.mid, 'IFCRELASSIGNSTOGROUP')) { const r = w.api.GetLine(w.mid, rid, false); if (r.RelatingGroup?.value === sys) { rel = rid; break; } }
      if (rel) { const l = w.touch(rel); l.RelatedObjects = [...l.RelatedObjects, ...list.map((x) => w.H(x))]; w.write(l); }
      else w.make('IFCRELASSIGNSTOGROUP', w.guid(), w.ownerHistory(), null, null, list.map((x) => w.H(x)), null, w.H(sys));
    }
  }
  return { adopted: spec.made.length };
}
export { DEVICE_TYPES };
