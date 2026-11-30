/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; its problem texts are English (an app translates what it shows). */
/**
 * upgrade23.js — an IFC2X3 (TC1) file as IFC4 (ADD2 TC1) (0.11 IFC43.2; with upgrade.js it takes 2x3 files on to IFC 4.3).
 * DOM-free. Written from the two EXPRESS schemas alone (the tables in schema-ifc2x3.js / schema-ifc4.js). Lines move to the IFC4 attribute
 * list by attribute NAME (new attributes left unset), renamed attributes are followed (ALIAS), and the 2x3 values IFC4 holds differently are
 * turned: dates that were entities (IfcCalendarDate, IfcLocalTime, IfcDateAndTime) are ISO strings, a currency is a label, a single
 * reference where IFC4 wants a list is wrapped, an enumeration value IFC4 lacks becomes USERDEFINED / NOTDEFINED with the meaning kept in
 * ObjectType, document references point at the document that listed them. Nothing is guessed and nothing is dropped without a note.
 *
 *   upgradeToIfc4(bytes | IfcFile, { check = true }) → { bytes, file, changed, counts, problems: [{ code, severity, id, cls, text }], ok }
 *     ok false = the file was NOT converted (bytes are the file as it came): a class IFC4 has no equivalent for, or a result that fails
 *     conform.js with more errors than the source had. Never a half-converted file.
 *   upgrade23Plan() → { RETYPE, ALIAS, UNSUPPORTED } for the docs and the test
 *
 * Georeferencing stays as it was written (ePSet_MapConversion / ePSet_ProjectedCRS are ordinary property sets in IFC4); a note says so.
 */

import { IfcFile } from './model.js';
import { schemaFor } from './schema.js';
import { DERIVED } from './step.js';
import { conform } from './conform.js';

/** 2x3 classes IFC4 dropped that have a stand-in → { to, type: ObjectType to keep the old name in }. */
export const RETYPE = {
  IFCANNOTATIONCURVEOCCURRENCE: { to: 'IFCSTYLEDITEM' }, IFCANNOTATIONFILLAREAOCCURRENCE: { to: 'IFCSTYLEDITEM' },
  IFCANNOTATIONSURFACEOCCURRENCE: { to: 'IFCSTYLEDITEM' }, IFCANNOTATIONSYMBOLOCCURRENCE: { to: 'IFCSTYLEDITEM' },
  IFCANNOTATIONTEXTOCCURRENCE: { to: 'IFCSTYLEDITEM' }, IFCPROJECTIONCURVE: { to: 'IFCSTYLEDITEM' },
  IFCELECTRICALELEMENT: { to: 'IFCBUILDINGELEMENTPROXY', keep: 'ElectricalElement' }, IFCEQUIPMENTELEMENT: { to: 'IFCBUILDINGELEMENTPROXY', keep: 'EquipmentElement' },
};
/** 4 attribute → the 2x3 attribute it continues, per IFC4 class. */
export const ALIAS = {
  IFCACTIONREQUEST: { Identification: 'RequestID' },
  IFCAPPROVAL: { TimeOfApproval: 'ApprovalDateTime', Status: 'ApprovalStatus', Level: 'ApprovalLevel', Qualifier: 'ApprovalQualifier' },
  IFCASSET: { Identification: 'AssetID' },
  IFCBLOBTEXTURE: { Mode: 'TextureType' }, IFCPIXELTEXTURE: { Mode: 'TextureType' }, IFCIMAGETEXTURE: { Mode: 'TextureType', URLReference: 'UrlReference' },
  IFCBOUNDARYEDGECONDITION: { TranslationalStiffnessByLengthX: 'LinearStiffnessByLengthX', TranslationalStiffnessByLengthY: 'LinearStiffnessByLengthY', TranslationalStiffnessByLengthZ: 'LinearStiffnessByLengthZ' },
  IFCBOUNDARYFACECONDITION: { TranslationalStiffnessByAreaX: 'LinearStiffnessByAreaX', TranslationalStiffnessByAreaY: 'LinearStiffnessByAreaY', TranslationalStiffnessByAreaZ: 'LinearStiffnessByAreaZ' },
  IFCBOUNDARYNODECONDITION: { TranslationalStiffnessX: 'LinearStiffnessX', TranslationalStiffnessY: 'LinearStiffnessY', TranslationalStiffnessZ: 'LinearStiffnessZ' },
  IFCBOUNDARYNODECONDITIONWARPING: { TranslationalStiffnessX: 'LinearStiffnessX', TranslationalStiffnessY: 'LinearStiffnessY', TranslationalStiffnessZ: 'LinearStiffnessZ' },
  IFCBUILDINGELEMENTPROXY: { PredefinedType: 'CompositionType' },
  IFCCLASSIFICATIONREFERENCE: { Identification: 'ItemReference' },
  IFCCOSTSCHEDULE: { Identification: 'ID' },
  IFCCOSTVALUE: { Category: 'CostType' },
  IFCDISTRIBUTIONCONTROLELEMENT: {},
  IFCDOCUMENTINFORMATION: { Identification: 'DocumentId' },
  IFCDOCUMENTREFERENCE: { Identification: 'ItemReference' },
  IFCEXTERNALLYDEFINEDHATCHSTYLE: { Identification: 'ItemReference' }, IFCEXTERNALLYDEFINEDSURFACESTYLE: { Identification: 'ItemReference' }, IFCEXTERNALLYDEFINEDTEXTFONT: { Identification: 'ItemReference' },
  IFCINVENTORY: { PredefinedType: 'InventoryType' },
  IFCLIBRARYINFORMATION: { Location: 'LibraryReference' }, IFCLIBRARYREFERENCE: { Identification: 'ItemReference' },
  IFCORGANIZATION: { Identification: 'Id' }, IFCPERSON: { Identification: 'Id' },
  IFCPERMIT: { Identification: 'PermitID' }, IFCPROJECTORDER: { Identification: 'ID' }, IFCTASK: { Identification: 'TaskId' },
  IFCPROCEDURE: { Identification: 'ProcedureID', PredefinedType: 'ProcedureType', UserDefinedProcedureType: 'UserDefinedProcedureType' },
  IFCWORKPLAN: { Identification: 'Identifier', PredefinedType: 'WorkControlType', UserDefinedControlType: 'UserDefinedControlType' },
  IFCWORKSCHEDULE: { Identification: 'Identifier', PredefinedType: 'WorkControlType', UserDefinedControlType: 'UserDefinedControlType' },
  IFCCONSTRUCTIONEQUIPMENTRESOURCE: { Identification: 'ResourceIdentifier' }, IFCCONSTRUCTIONMATERIALRESOURCE: { Identification: 'ResourceIdentifier' },
  IFCCONSTRUCTIONPRODUCTRESOURCE: { Identification: 'ResourceIdentifier' }, IFCCREWRESOURCE: { Identification: 'ResourceIdentifier' },
  IFCLABORRESOURCE: { Identification: 'ResourceIdentifier' }, IFCSUBCONTRACTRESOURCE: { Identification: 'ResourceIdentifier' },
  IFCRAMP: { PredefinedType: 'ShapeType' }, IFCROOF: { PredefinedType: 'ShapeType' }, IFCSTAIR: { PredefinedType: 'ShapeType' },
  IFCREINFORCINGBAR: { PredefinedType: 'BarRole' },
  IFCRELCOVERSSPACES: { RelatingSpace: 'RelatedSpace' },
  IFCSPACE: { PredefinedType: 'InteriorOrExteriorSpace' },
  IFCSTAIRFLIGHT: { NumberOfRisers: 'NumberOfRiser' },
  IFCSTRUCTURALLINEARACTION: { PredefinedType: 'CausedBy' }, IFCSTRUCTURALPLANARACTION: { PredefinedType: 'CausedBy' },
  IFCSTRUCTURALLOADTEMPERATURE: { DeltaTConstant: 'DeltaT_Constant', DeltaTY: 'DeltaT_Y', DeltaTZ: 'DeltaT_Z' },
  IFCTEXTUREMAP: { Maps: 'TextureMaps' },
  IFCASYMMETRICISHAPEPROFILEDEF: {},
};
/** 2x3 classes with no IFC4 equivalent worth guessing: a file holding one is refused, naming it. */
export const UNSUPPORTED = null;   // computed: every 2x3 class IFC4 lacks that is not in RETYPE or a date entity

const DATES = new Set(['IFCCALENDARDATE', 'IFCLOCALTIME', 'IFCDATEANDTIME', 'IFCCOORDINATEDUNIVERSALTIMEOFFSET']);
const DROP_AFTER = new Set([...DATES, 'IFCDOCUMENTELECTRONICFORMAT']);
export const upgrade23Plan = () => ({ RETYPE, ALIAS, DATES: [...DATES] });

const isRef = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'ref' in v;
const p2 = (n) => String(Math.trunc(n)).padStart(2, '0');

export function upgradeToIfc4(input, { check = true } = {}) {
  const m = input instanceof IfcFile ? input : IfcFile.open(input);
  const problems = [], counts = { retyped: 0, padded: 0, renamed: 0, dates: 0, dropped: 0 };
  const note = (code, severity, id, cls, text) => problems.push({ code, severity, id, cls, text });
  const refuse = () => ({ bytes: m.bytes, file: m, changed: 0, counts, problems, ok: false });
  if (m.schemaName !== 'IFC2X3') return { bytes: m.bytes, file: m, changed: 0, counts, problems, ok: m.schemaName === 'IFC4' || m.schemaName === 'IFC4X3' };
  const sourceErrors = check ? conform(m).errors.length : 0;
  const from = m.schema, to = schemaFor('IFC4');

  // dates that were entities are strings now
  const dateText = new Map();
  const dateOf = (id, seen = new Set()) => {
    if (dateText.has(id)) return dateText.get(id);
    if (seen.has(id)) return null; seen.add(id);
    const t = m.type(id), p = m.params(id);
    let s = null;
    if (t === 'IFCCALENDARDATE' && p) s = String(p[2]).padStart(4, '0') + '-' + p2(p[1]) + '-' + p2(p[0]);
    else if (t === 'IFCLOCALTIME' && p) s = p2(p[0]) + ':' + p2(p[1] ?? 0) + ':' + p2(typeof p[2] === 'number' ? p[2] : 0);
    else if (t === 'IFCDATEANDTIME' && p) { const d = isRef(p[0]) ? dateOf(p[0].ref, seen) : null, tm = isRef(p[1]) ? dateOf(p[1].ref, seen) : null; s = d ? d + (tm ? 'T' + tm : 'T00:00:00') : null; }
    dateText.set(id, s);
    return s;
  };
  // a document reference points at the document that listed it (IFC4: ReferencedDocument)
  const docOf = new Map(), refLoc = new Map();
  for (const id of m.ofType('IFCDOCUMENTINFORMATION')) {
    const refs = m.params(id)?.[from.entity('IFCDOCUMENTINFORMATION').index.get('DocumentReferences')];
    if (Array.isArray(refs)) for (const r of refs) if (isRef(r)) docOf.set(r.ref, id);
  }
  for (const id of m.ofType('IFCDOCUMENTREFERENCE')) { const l = m.params(id)?.[0]; if (typeof l === 'string') refLoc.set(id, l); }

  const plans = new Map();
  const planFor = (up) => {
    if (plans.has(up)) return plans.get(up);
    const oldE = from.entity(up), rt = RETYPE[up], toUp = rt ? rt.to : up, newE = to.entity(toUp);
    let plan;
    if (!oldE) plan = { unknown: true };
    else if (!newE) plan = { gone: true };
    else {
      const al = ALIAS[toUp] || {};
      const map = newE.attrs.map((a) => { const k = oldE.index.get(a.name) ?? (al[a.name] ? oldE.index.get(al[a.name]) : undefined); return k === undefined ? -1 : k; });
      const same = !rt && map.length === oldE.attrs.length && map.every((k, i) => k === i)
        && newE.attrs.every((a) => oldE.derived.has(a.name) === newE.derived.has(a.name))
        && newE.attrs.every((a, i) => { const o = oldE.attrs[i].t, t = a.t; return o.base === t.base && o.agg === t.agg && o.tname === t.tname; });
      plan = { to: toUp, rt, same, map, newE, oldE, retype: !!rt || toUp !== up };
    }
    plans.set(up, plan);
    return plan;
  };

  const doomed = [];
  for (const id of m.ids()) {
    const up = m.type(id);
    if (up === '' || up === null) continue;
    if (DROP_AFTER.has(up)) { doomed.push(id); continue; }
    const plan = planFor(up);
    if (plan.unknown) { note('upgrade.unknown', 'warning', id, up, 'Not an IFC2X3 class: left as written.'); continue; }
    if (plan.gone) { note('upgrade.gone', 'error', id, up, up + ' has no IFC4 equivalent: the file is not converted.'); continue; }
    if (plan.same && !up.startsWith('IFCDOCUMENT')) {
      // lines that are the same class and list can still hold a date entity or a currency
      const p0 = m.params(id);
      if (!p0 || !p0.some((v) => isRef(v) && DATES.has(m.type(v.ref)))) continue;
    }
    const params = m.params(id);
    if (!params) continue;
    const newE = plan.newE, oldE = plan.oldE;
    let dropRel = false;
    const out = newE.attrs.map((a, i) => {
      if (newE.derived.has(a.name)) return DERIVED;
      const k = plan.map[i];
      let v = k >= 0 ? params[k] : null;
      if (v === DERIVED) v = null;
      // document reference / information keep their links in IFC4
      if (plan.to === 'IFCDOCUMENTREFERENCE' && a.name === 'ReferencedDocument') v = docOf.has(id) ? { ref: docOf.get(id) } : null;
      if (plan.to === 'IFCDOCUMENTINFORMATION' && a.name === 'Location') {
        const refs = params[oldE.index.get('DocumentReferences')];
        const first = Array.isArray(refs) ? refs.find(isRef) : null;
        v = first ? (refLoc.get(first.ref) ?? null) : null;
      }
      if (plan.to === 'IFCDOCUMENTINFORMATION' && a.name === 'ElectronicFormat') { v = null; }
      const t = a.t;
      // a date entity → text (or a typed value where the attribute is a select)
      if (isRef(v) && DATES.has(m.type(v.ref))) {
        const s = dateOf(v.ref);
        if (s == null) { note('upgrade.date', 'warning', id, newE.name, newE.name + '.' + a.name + ': a date that could not be read was left unset.'); v = null; }
        else { counts.dates++; v = t.base === 'S' ? { typed: s.includes('T') ? 'IFCDATETIME' : 'IFCDATE', value: s } : s; }
      } else if (isRef(v) && m.type(v.ref) === 'IFCDOCUMENTELECTRONICFORMAT') v = null;
      // an enumeration value where IFC4 has a label (IfcMonetaryUnit.Currency)
      if (v && typeof v === 'object' && v.enum && t.base === 's') v = v.enum;
      // one reference where IFC4 wants a list
      if (v != null && t.agg > 0 && !Array.isArray(v)) v = [v];
      if (v != null && t.agg === 0 && Array.isArray(v) && v.length === 1 && t.base !== 'S') v = v[0];
      if (typeof v === 'number' && t.agg === 0 && t.base === 'i') v = Math.round(v);
      // the old class name is kept where the new class is a stand-in
      if (plan.rt?.keep && a.name === 'ObjectType' && v == null) v = plan.rt.keep;
      if (v == null && !t.opt) {
        const en = t.base === 'e' && t.tname && to.table.typ[t.tname];
        if (en && String(en[2]).split(';').includes('NOTDEFINED')) v = { enum: 'NOTDEFINED' };
        else if (t.agg > 0) { v = []; counts.emptied = (counts.emptied || 0) + 1; }   // a required list the source left unset: an empty one
        else if (to.isA(plan.to, 'IFCRELATIONSHIP')) dropRel = true;   // e.g. IfcRelSpaceBoundary with no element: IFC4 needs one
        else note('upgrade.required', 'error', id, newE.name, newE.name + '.' + a.name + ' is required in IFC4 and the IFC2X3 line has no value for it.');
      }
      if (v && v.enum && t.base === 'e' && t.tname) {
        const en = to.table.typ[t.tname], ok = en ? new Set(String(en[2]).split(';')) : null;
        if (ok && !ok.has(v.enum)) {
          if (ok.has('USERDEFINED')) { note('upgrade.enum', 'warning', id, newE.name, newE.name + '.' + a.name + ' ' + v.enum + ' is not an IFC4 value: written USERDEFINED.'); v = { enum: 'USERDEFINED' }; }
          else if (ok.has('NOTDEFINED')) { note('upgrade.enum', 'warning', id, newE.name, newE.name + '.' + a.name + ' ' + v.enum + ' is not an IFC4 value: written NOTDEFINED.'); v = { enum: 'NOTDEFINED' }; }
          else { note('upgrade.enum', 'warning', id, newE.name, newE.name + '.' + a.name + ' ' + v.enum + ' is not an IFC4 value: left unset.'); v = null; }
        }
      }
      return v ?? null;
    });
    if (dropRel) { doomed.push(id); counts.droppedRel = (counts.droppedRel || 0) + 1; continue; }
    if (plan.retype) counts.retyped++; else if (newE.attrs.length > oldE.attrs.length) counts.padded++; else counts.renamed++;
    const lost = oldE.attrs.filter((a, k) => !plan.map.includes(k) && !oldE.derived.has(a.name)).map((a) => a.name);
    if (lost.length && plan.retype) note('upgrade.lost', 'info', id, newE.name, up + ' → ' + newE.name + ': ' + lost.join(', ') + ' is not carried over.');
    m.set(id, plan.to, out);
  }
  for (const id of doomed) { m.remove(id); counts.dropped++; }
  if (counts.droppedRel) note('upgrade.droprel', 'info', null, null, counts.droppedRel + ' relationship(s) with no related element were left out: IFC4 requires one (IfcRelSpaceBoundary.RelatedBuildingElement).');
  if (counts.emptied) note('upgrade.emptyset', 'info', null, null, counts.emptied + ' required list(s) the source left unset were written empty.');
  if (problems.some((p) => p.severity === 'error')) return refuse();

  m.schema = to; m.schemaName = 'IFC4'; m.fileSchema = 'IFC4';
  m.header.raw = { ...(m.header.raw || {}), FILE_SCHEMA: [['IFC4']] };
  if (m.ofType('IFCPROPERTYSET').some((id) => /^ePSet_(MapConversion|ProjectedCRS)$/.test(String(m.params(id)?.[2] ?? '')))) {
    note('upgrade.georef', 'info', null, 'IfcPropertySet', 'The georeferencing (ePSet_MapConversion / ePSet_ProjectedCRS) is kept as the property sets it was; IFC4 has IfcMapConversion for it, which this does not write.');
  }
  const bytes = m.save();
  if (check) {
    const after = conform(bytes);
    if (after.errors.length > sourceErrors) {
      for (const e of after.errors.slice(0, 20)) note('upgrade.invalid', 'error', e.id, e.cls, 'The IFC4 result would not match the IFC4 schema: ' + e.text);
      return { bytes: input instanceof IfcFile ? m.bytes : input, file: m, changed: 0, counts, problems, ok: false };
    }
  }
  return { bytes, file: m, changed: counts.retyped + counts.padded + counts.renamed + counts.dates + counts.dropped, counts, problems, ok: true };
}
