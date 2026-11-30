/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; its problem texts are English (an app translates what it shows). */
/**
 * conform.js — does an IFC file match its own schema? The check every IFC writer in the suite is tested with (IFC 4.3 across the suite, 0.11).
 * DOM-free. Reads the file with cc-ifc and compares each line with the generated schema table of the schema the file names:
 *   - the class exists in that schema and is not abstract
 *   - the number of attributes is exactly the schema's (derived ones written '*' or $)
 *   - a required attribute is not unset; an enumeration value is one the schema lists; an integer attribute holds an integer
 *   - every #reference points at a line that exists
 *
 *   conform(bytes | IfcFile, { max = 200 }) → { schema, lines, ok: bool, errors: [{ id, cls, code, text }], counts: { <code>: n } }
 *
 * It is not a replacement for IfcOpenShell's validator (the tests run that too, where it is installed); it is the fast check that needs
 * nothing but this library, so an app's own Node test can call it.
 */

import { IfcFile } from './model.js';

const isRef = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'ref' in v;

export function conform(input, { max = 200 } = {}) {
  const m = input instanceof IfcFile ? input : IfcFile.open(input);
  const s = m.schema, errors = [], counts = {};
  const err = (id, cls, code, text) => { counts[code] = (counts[code] || 0) + 1; if (errors.length < max) errors.push({ id, cls, code, text }); };
  let lines = 0;
  const enums = new Map();
  const enumSet = (t) => { if (!enums.has(t)) { const e = s.table.typ[t]; enums.set(t, e && e[1] === 'e' ? new Set(String(e[2]).split(';')) : null); } return enums.get(t); };
  const walk = (id, cls, v, at, path) => {
    if (Array.isArray(v)) { v.forEach((x, k) => walk(id, cls, x, at, path + '/' + k)); return; }
    if (isRef(v)) { if (!m.has(v.ref)) err(id, cls, 'ref', cls + '.' + at.name + ' points at #' + v.ref + ', which is not in the file'); return; }
    if (v && typeof v === 'object' && v.enum && at.t.base === 'e' && at.t.tname) {
      const ok = enumSet(at.t.tname);
      if (ok && !ok.has(v.enum)) err(id, cls, 'enum', cls + '.' + at.name + ' .' + v.enum + '. is not a value of ' + at.t.tname);
    }
    if (typeof v === 'number' && at.t.base === 'i' && !Number.isInteger(v)) err(id, cls, 'integer', cls + '.' + at.name + ' ' + v + ' is not an integer');
  };
  for (const id of m.ids()) {
    const up = m.type(id);
    if (up === '' || up === null) continue;   // a complex instance
    lines++;
    const e = s.entity(up);
    if (!e) { err(id, up, 'class', up + ' is not a class of ' + m.schemaName); continue; }
    if (e.abstract) { err(id, e.name, 'abstract', e.name + ' is abstract'); continue; }
    const p = m.params(id);
    if (!p) continue;
    if (p.length !== e.attrs.length) { err(id, e.name, 'count', e.name + ' has ' + p.length + ' attributes, the schema has ' + e.attrs.length); continue; }
    e.attrs.forEach((at, k) => {
      const v = p[k];
      if ((v === null || v === undefined) && !at.t.opt && !e.derived.has(at.name)) { err(id, e.name, 'required', e.name + '.' + at.name + ' is required'); return; }
      if (v != null) walk(id, e.name, v, at, '');
    });
  }
  return { schema: m.schemaName, lines, ok: errors.length === 0, errors, counts };
}
