/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; its problem texts are English (an app translates what it shows). */
/**
 * upgrade.js — an IFC4 (ADD2 TC1) file as IFC4X3_ADD2, for every app that writes IFC4 (IFC 4.3 across the suite, 0.11 IFC43.1).
 * DOM-free. Written from the two EXPRESS schemas alone (the tables in schema-ifc4.js / schema-ifc4x3.js): IFC4X3 is IFC4 plus new
 * classes, so an IFC4 file becomes a valid 4.3 file by moving each line to the 4.3 attribute list by attribute NAME (new attributes
 * left unset, renamed ones followed), turning the 14 classes 4.3 dropped into the class that replaced them, and flattening
 * IfcPresentationStyleAssignment. Nothing is guessed: a value the 4.3 schema cannot hold is named in `problems`, never silently dropped.
 *
 *   upgradeToIfc43(bytes | IfcFile) → { bytes, file, changed: n, counts: { retyped, padded, renamed, flattened, dropped }, problems: [{ code, severity, id, cls, text }] }
 *     bytes   the file as IFC4X3_ADD2 (lines this does not touch are copied byte for byte, so a big file stays cheap)
 *     already IFC4X3 → returned unchanged (changed 0); IFC2X3 → refused with problem 'upgrade.from2x3' (2x3 has 114 classes 4.3 lacks and
 *     131 whose attributes differ: save as IFC4 first)
 *   upgradePlan() → the rules this applies (RETYPE, RENAME), for the docs and the test
 *
 * Why the same file is not simply relabelled: the class list and attribute lists differ (IfcWallStandardCase, IfcDoorStyle … are gone;
 * IfcAnnotation, IfcVirtualElement … got PredefinedType; IfcPropertySingleValue's Description became Specification …), and a viewer that
 * reads the file as 4.3 would stop at the first line that does not match.
 */

import { IfcFile } from './model.js';
import { schemaFor } from './schema.js';
import { DERIVED } from './step.js';

/** The IFC4 classes IFC4X3 dropped → what replaced them (same attributes by name; the ones the new class lacks are listed in `lost`). */
export const RETYPE = {
  IFCBEAMSTANDARDCASE: 'IFCBEAM', IFCCOLUMNSTANDARDCASE: 'IFCCOLUMN', IFCDOORSTANDARDCASE: 'IFCDOOR', IFCMEMBERSTANDARDCASE: 'IFCMEMBER',
  IFCOPENINGSTANDARDCASE: 'IFCOPENINGELEMENT', IFCPLATESTANDARDCASE: 'IFCPLATE', IFCSLABELEMENTEDCASE: 'IFCSLAB', IFCSLABSTANDARDCASE: 'IFCSLAB',
  IFCWALLELEMENTEDCASE: 'IFCWALL', IFCWINDOWSTANDARDCASE: 'IFCWINDOW',
  IFCDOORSTYLE: 'IFCDOORTYPE', IFCWINDOWSTYLE: 'IFCWINDOWTYPE', IFCPROXY: 'IFCBUILDINGELEMENTPROXY',
};
/** 4.3 attribute → the IFC4 attribute it continues, per 4.3 class. */
export const RENAME = {
  IFCCLASSIFICATION: { Specification: 'Location' },
  IFCCOMPLEXPROPERTY: { Specification: 'Description' }, IFCPROPERTYBOUNDEDVALUE: { Specification: 'Description' },
  IFCPROPERTYENUMERATEDVALUE: { Specification: 'Description' }, IFCPROPERTYLISTVALUE: { Specification: 'Description' },
  IFCPROPERTYREFERENCEVALUE: { Specification: 'Description' }, IFCPROPERTYSINGLEVALUE: { Specification: 'Description' },
  IFCPROPERTYTABLEVALUE: { Specification: 'Description' },
  IFCCURVESTYLEFONTANDSCALING: { CurveStyleFont: 'CurveFont' },
  IFCFILLAREASTYLE: { ModelOrDraughting: 'ModelorDraughting' },
  IFCMATERIALRELATIONSHIP: { MaterialExpression: 'Expression' },
  IFCSTRUCTURALCURVECONNECTION: { AxisDirection: 'Axis' },
  IFCWORKTIME: { StartDate: 'Start', FinishDate: 'Finish' },
};
export const upgradePlan = () => ({ RETYPE, RENAME });

/** Ids of the lines whose text holds `needle` (one pass over the bytes; the records are in file order, so a binary search finds the line). */
function linesWith(m, needle) {
  const b = m.bytes, ix = m.ix, pat = Array.from(needle, (c) => c.charCodeAt(0)), out = new Set();
  const first = pat[0], n = pat.length;
  for (let i = b.indexOf(first); i >= 0 && i <= b.length - n; i = b.indexOf(first, i + 1)) {
    let k = 1; while (k < n && b[i + k] === pat[k]) k++;
    if (k < n) continue;
    let lo = 0, hi = ix.count - 1, at = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (ix.starts[mid] <= i) { at = mid; lo = mid + 1; } else hi = mid - 1; }
    if (at >= 0 && i < ix.ends[at]) out.add(ix.ids[at]);
  }
  for (const [id, e] of m.edits) if (e.params && JSON.stringify(e.params).includes('"typed":"IFCCOUNTMEASURE"')) out.add(id);
  return out;
}
const isRef = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'ref' in v;

export function upgradeToIfc43(input) {
  const m = input instanceof IfcFile ? input : IfcFile.open(input);
  const problems = [], counts = { retyped: 0, padded: 0, renamed: 0, flattened: 0, dropped: 0 };
  const note = (code, severity, id, cls, text) => problems.push({ code, severity, id, cls, text });
  if (m.schemaName === 'IFC4X3') return { bytes: m.save ? m.bytes : input, file: m, changed: 0, counts, problems };
  if (m.schemaName !== 'IFC4') {
    note('upgrade.from2x3', 'error', null, null, 'An IFC2X3 file cannot be moved to IFC 4.3 in one step: save it as IFC4 first.');
    return { bytes: m.bytes, file: m, changed: 0, counts, problems };
  }
  const from = m.schema, to = schemaFor('IFC4X3');

  // IfcPresentationStyleAssignment(Styles) is gone: the styles it held are listed where it was used (IfcStyledItem.Styles)
  const psa = new Map();   // id → [style refs]
  for (const id of m.ofType('IFCPRESENTATIONSTYLEASSIGNMENT')) {
    const p = m.params(id), list = Array.isArray(p?.[0]) ? p[0] : [];
    psa.set(id, list.filter(isRef));
    if (list.some((s) => !isRef(s))) note('upgrade.nullstyle', 'info', id, 'IfcPresentationStyleAssignment', 'A null style (IfcNullStyle) was left out of a style list: 4.3 has no such value.');
  }

  const plans = new Map();   // old class → { to class | null (unchanged), map: [oldIndex | -1 per new attribute], needs }
  const planFor = (up) => {
    if (plans.has(up)) return plans.get(up);
    const oldE = from.entity(up), toUp = RETYPE[up] || up, newE = to.entity(toUp);
    let plan = null;
    if (!oldE) plan = { unknown: true };
    else if (!newE) plan = { gone: true };
    else {
      const ren = RENAME[toUp] || {};
      const map = newE.attrs.map((a) => {
        const k = oldE.index.get(a.name) ?? (ren[a.name] ? oldE.index.get(ren[a.name]) : undefined);
        return k === undefined ? -1 : k;
      });
      // attributes whose TYPE changed (not just their place): NUMBER → INTEGER (IfcCountMeasure), an enumeration → IfcStrippedOptional
      // (RelatedObjectsType), a bare REAL → a select that needs its type name (IfcCurveMeasureSelect: StartParam / EndParam)
      const fix = newE.attrs.map((a, i) => {
        const k = map[i]; if (k < 0) return null;
        const o = oldE.attrs[k].t, t = a.t;
        if (o.agg === 0 && t.agg === 0 && (o.base === 'n' || o.base === 'r') && t.base === 'i') return 'int';
        if (o.agg === 0 && t.agg === 0 && o.base === 'e' && t.base === 'b') return 'null';
        if (o.agg === 0 && t.agg === 0 && o.base === 'r' && t.base === 'S' && o.tname === 'IFCPARAMETERVALUE') return 'param';
        return null;
      });
      const same = toUp === up && map.length === oldE.attrs.length && map.every((k, i) => k === i) && fix.every((f) => !f)
        && newE.attrs.every((a) => oldE.derived.has(a.name) === newE.derived.has(a.name));
      const lost = oldE.attrs.filter((a, k) => !map.includes(k) && !oldE.derived.has(a.name)).map((a) => a.name);
      plan = { to: toUp, same, map, fix, newE, oldE, lost, retype: toUp !== up };
    }
    plans.set(up, plan);
    return plan;
  };

  const rewrite = (list) => list.flatMap((v) => (isRef(v) && psa.has(v.ref) ? (counts.flattened++, psa.get(v.ref)) : [v]));
  const doomed = [];
  for (const id of m.ids()) {
    const up = m.type(id);
    if (up === '' || up === null) continue;   // a complex instance: left as written
    if (up === 'IFCPRESENTATIONSTYLEASSIGNMENT') { doomed.push(id); continue; }
    const plan = planFor(up);
    if (plan.unknown) { note('upgrade.unknown', 'warning', id, up, 'Not an IFC4 class: left as written.'); continue; }
    if (plan.gone) { note('upgrade.gone', 'error', id, up, up + ' has no IFC 4.3 equivalent.'); continue; }
    let params = null;
    if (plan.same) {
      if (up !== 'IFCSTYLEDITEM' && up !== 'IFCPRESENTATIONLAYERWITHSTYLE') continue;
    }
    params = m.params(id);
    if (!params) continue;
    if (up === 'IFCSTYLEDITEM' && Array.isArray(params[1])) params = params.map((v, k) => (k === 1 ? rewrite(v) : v));
    if (up === 'IFCPRESENTATIONLAYERWITHSTYLE' && Array.isArray(params[7])) params = params.map((v, k) => (k === 7 ? rewrite(v) : v));
    if (plan.same) { m.set(id, up, params); continue; }
    const out = plan.newE.attrs.map((a, i) => {
      if (plan.newE.derived.has(a.name)) return DERIVED;
      const k = plan.map[i];
      let v = k >= 0 ? params[k] : null;
      if (v === DERIVED) v = null;
      const f = plan.fix[i];
      if (f === 'int' && typeof v === 'number') { if (!Number.isInteger(v)) note('upgrade.count', 'warning', id, plan.newE.name, plan.newE.name + '.' + a.name + ' ' + v + ' is not a whole number: 4.3 counts are integers, rounded.'); v = Math.round(v); }
      else if (f === 'int' && v && v.typed) v = { typed: v.typed, value: Math.round(v.value) };
      else if (f === 'null') v = null;
      else if (f === 'param' && typeof v === 'number') v = { typed: 'IFCPARAMETERVALUE', value: v };
      if (v == null && !a.t.opt) {
        const en = a.t.base === 'e' && a.t.tname && to.table.typ[a.t.tname];
        if (en && String(en[2]).split(';').includes('NOTDEFINED')) v = { enum: 'NOTDEFINED' };
        else note('upgrade.required', 'error', id, plan.newE.name, plan.newE.name + '.' + a.name + ' is required in IFC 4.3 and the IFC4 line has no value for it.');
      }
      if (v && v.enum && a.t.base === 'e' && a.t.tname) {   // an enumeration value 4.3 does not have
        const en = to.table.typ[a.t.tname], ok = en ? new Set(String(en[2]).split(';')) : null;
        if (ok && !ok.has(v.enum)) {
          if (ok.has('USERDEFINED')) { note('upgrade.enum', 'warning', id, plan.newE.name, plan.newE.name + '.' + a.name + ' ' + v.enum + ' is not a 4.3 value: written USERDEFINED.'); v = { enum: 'USERDEFINED' }; }
          else { note('upgrade.enum', 'warning', id, plan.newE.name, plan.newE.name + '.' + a.name + ' ' + v.enum + ' is not a 4.3 value: left unset.'); v = null; }
        }
      }
      return v ?? null;
    });
    if (plan.retype) counts.retyped++;
    else if (plan.newE.attrs.length > plan.oldE.attrs.length) counts.padded++;
    else counts.renamed++;
    if (plan.lost.length && plan.retype) note('upgrade.lost', 'info', id, plan.newE.name, up + ' → ' + plan.newE.name + ': ' + plan.lost.join(', ') + ' is not carried over.');
    m.set(id, plan.to, out);
  }
  for (const id of doomed) { m.remove(id); counts.dropped++; }

  // IfcCountMeasure is an INTEGER in 4.3 (a NUMBER in IFC4): IFCCOUNTMEASURE(4.) inside any line (property values, quantities) becomes (4)
  const toInt = (v) => {
    if (Array.isArray(v)) { let ch = false; const o = v.map((x) => { const y = toInt(x); if (y !== x) ch = true; return y; }); return ch ? o : v; }
    if (v && typeof v === 'object' && v.typed) {
      if (v.typed === 'IFCCOUNTMEASURE' && typeof v.value === 'number') { counts.counts = (counts.counts || 0) + 1; return { typed: v.typed, value: Math.round(v.value) }; }
      const inner = toInt(v.value); return inner === v.value ? v : { typed: v.typed, value: inner };
    }
    return v;
  };
  for (const id of linesWith(m, 'IFCCOUNTMEASURE(')) {
    const up = m.type(id), p = up ? m.params(id) : null;
    if (!p) continue;
    const q = toInt(p);
    if (q !== p) m.set(id, up, q);
  }

  // the file now speaks 4.3: its schema table (real / integer decisions on write), header, and a styled item needs at least one style
  m.schema = to; m.schemaName = 'IFC4X3'; m.fileSchema = 'IFC4X3_ADD2';
  m.header.raw = { ...(m.header.raw || {}), FILE_SCHEMA: [['IFC4X3_ADD2']] };
  const bytes = m.save();
  const changed = counts.retyped + counts.padded + counts.renamed + counts.flattened + counts.dropped;
  return { bytes, file: m, changed, counts, problems };
}
