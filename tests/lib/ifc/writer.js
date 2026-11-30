/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; its problem texts are English (an app translates what it shows). */
/**
 * writer.js — a schema-aware STEP (ISO 10303-21) writer over cc-ifc's schema tables, shared by every app that writes IFC text line by line.
 * DOM-free; imports only cc-ifc files. Moved out of CivilCraft's ifc-civil.js (2026-11) unchanged.
 *
 *   new W('IFC4X3_ADD2' | 'IFC4' | 'IFC2X3')    the writer for one schema: w.add(text) / w.ent(cls, attrs) / w.one(cls, attrs) (cached) / w.pt / w.dir / w.has(cls) / w.lines
 *     w.line(cls, attrs) puts the attributes in the schema's order, writes derived ones '*', throws on a missing required one, and turns an
 *     enumeration value the schema does not have into USERDEFINED (the meaning kept in ObjectType, or attrs._ot).
 *   R(v, digits) a REAL as Part 21 text · E(name) an enumeration '.NAME.' · words(s) · fin(v) · guid(seed) a deterministic 22-character GlobalId
 *   SCHEMA_KEY  the writer's schema names → the keys of cc-ifc's schemaFor
 */

import { schemaFor } from './schema.js';
import { stepString as S, stepList as L, stepBool as B } from './step.js';

export const SCHEMA_KEY = { IFC4X3_ADD2: 'IFC4X3', IFC4: 'IFC4', IFC2X3: 'IFC2X3' };

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
export function guid(seed) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < seed.length; i++) {
    const k = seed.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067); h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213); h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067); h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213); h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  let n = 0n;
  for (const h of [h1, h2, h3, h4]) n = (n << 32n) | BigInt(h >>> 0);
  let s = B64[Number(n & 3n)];   // the first character carries only 2 bits
  n >>= 2n;
  let tail = '';
  for (let i = 0; i < 21; i++) { tail = B64[Number(n & 63n)] + tail; n >>= 6n; }
  return s + tail;
}

export const fin = (v) => typeof v === 'number' && Number.isFinite(v);
export const R = (v, d = 6) => { if (!fin(v)) return '0.'; let s = (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d).replace(/(\.\d*?)0+$/, '$1'); if (!s.includes('.')) s += '.'; return s === '-0.' ? '0.' : s; };
export const E = (v) => '.' + String(v).toUpperCase().replace(/[^A-Z0-9_]/g, '') + '.';
export const words = (s) => String(s).toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Typed property values by name (the T of a pset's [prop, value, 'len'] rows). */
export const PROP_T = {
  len: (v) => 'IFCLENGTHMEASURE(' + R(v) + ')', pos: (v) => 'IFCPOSITIVELENGTHMEASURE(' + R(Math.max(v, 1e-6)) + ')', area: (v) => 'IFCAREAMEASURE(' + R(v) + ')',
  vol: (v) => 'IFCVOLUMEMEASURE(' + R(v) + ')', ratio: (v) => 'IFCRATIOMEASURE(' + R(v, 9) + ')', label: (s) => 'IFCLABEL(' + S(String(s).slice(0, 255)) + ')', text: (s) => 'IFCTEXT(' + S(s) + ')',
  bool: (v) => 'IFCBOOLEAN(' + B(v) + ')', speed: (v) => 'IFCLINEARVELOCITYMEASURE(' + R(v, 9) + ')', int: (v) => 'IFCINTEGER(' + Math.round(v) + ')', count: (v) => 'IFCCOUNTMEASURE(' + Math.round(v) + ')', real: (v) => 'IFCREAL(' + R(v) + ')',
};

/** A pset(objs, name, [[prop, value, PROP_T key]], tag) function over a writer, a root(cls, tag, attrs) function and the counts (counts.psets). */
export const makePset = (w, root, counts) => (objs, name, props, tag) => {
  const ps = props.filter(([, v]) => v != null && v !== '' && !(typeof v === 'number' && !fin(v))).map(([k, v, f]) => w.ent('IfcPropertySingleValue', { Name: S(k), NominalValue: PROP_T[f](v) }));
  if (!ps.length || !objs.length) return null;
  const set = root('IfcPropertySet', 'pset|' + tag + '|' + name, { Name: S(name), HasProperties: L(ps) });
  counts.psets++;
  root('IfcRelDefinesByProperties', 'rdp|' + tag + '|' + name, { RelatedObjects: L(objs), RelatingPropertyDefinition: set });
  return set;
};

/** The STEP writer over one schema's table. */
export class W {
  constructor(name) {
    this.name = name; this.s = schemaFor(SCHEMA_KEY[name]);
    this.lines = []; this.n = 0; this.cache = new Map(); this.enums = new Map();
    this.x4 = name === 'IFC4X3_ADD2'; this.x2 = name === 'IFC2X3';
  }
  has(cls) { const e = this.s.entity(cls.toUpperCase()); return !!e && !e.abstract; }
  add(s) { this.n++; this.lines.push('#' + this.n + '=' + s + ';'); return '#' + this.n; }
  once(s) { if (!this.cache.has(s)) this.cache.set(s, this.add(s)); return this.cache.get(s); }
  enumValues(tname) {
    if (!this.enums.has(tname)) { const t = this.s.table.typ[tname]; this.enums.set(tname, t && t[1] === 'e' ? new Set(String(t[2]).split(';')) : null); }
    return this.enums.get(tname);
  }
  /** One entity: `a` = attribute name → Part 21 text (null / undefined = unset). `a._ot` = the ObjectType / ElementType to use when an
   *  enumeration value falls back to USERDEFINED (else the value in words). Attributes the schema does not have are left out. */
  line(cls, a = {}) {
    const up = cls.toUpperCase(), e = this.s.entity(up);
    if (!e || e.abstract) throw new Error(cls + ' is not an entity of ' + this.name);   // i18n-ignore: a programming error (tests)
    const v = { ...a };
    for (const at of e.attrs) {
      const x = v[at.name];
      if (at.t.base !== 'e' || !at.t.tname || typeof x !== 'string') continue;
      const m = /^\.([A-Z0-9_]+)\.$/.exec(x), ok = m && this.enumValues(at.t.tname);
      if (!ok || ok.has(m[1])) continue;
      if (ok.has('USERDEFINED')) {
        v[at.name] = '.USERDEFINED.';
        for (const k of ['ObjectType', 'ElementType']) if (e.index.has(k) && (v[k] == null || v[k] === '$')) v[k] = S(a._ot || words(m[1]));
      } else v[at.name] = ok.has('NOTDEFINED') ? '.NOTDEFINED.' : null;
    }
    // a USERDEFINED predefined type needs its ObjectType / ElementType (the schemas' CorrectPredefinedType rules)
    if (v.PredefinedType === '.USERDEFINED.') for (const k of ['ObjectType', 'ElementType']) if (e.index.has(k) && (v[k] == null || v[k] === '$')) v[k] = S(a._ot || v.Name?.slice?.(1, -1) || 'Element');
    const vals = e.attrs.map((at) => {
      if (e.derived.has(at.name)) return '*';
      const x = v[at.name];
      if (x == null || x === '$') { if (!at.t.opt) throw new Error(e.name + '.' + at.name + ' is required in ' + this.name); return '$'; }   // i18n-ignore: a programming error (tests)
      return x;
    });
    return up + '(' + vals.join(',') + ')';
  }
  ent(cls, a) { return this.add(this.line(cls, a)); }
  one(cls, a) { return this.once(this.line(cls, a)); }
  pt(p) { return this.one('IfcCartesianPoint', { Coordinates: L(p.map((v) => R(v))) }); }
  dir(d) { return this.one('IfcDirection', { DirectionRatios: L(d.map((v) => R(v, 12))) }); }
}
