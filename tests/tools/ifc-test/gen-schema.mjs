#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gen-schema.mjs — builds cc-ifc's schema tables (lib/ifc/schema/<name>.js) from buildingSMART's EXPRESS schemas
 * (ISO 10303-11 text). Only what a reader and writer need: each entity's supertype, whether it is abstract, and its
 * explicit attributes in file order with a short type code; each defined type's underlying kind. WHERE rules,
 * functions and derived values are not used.
 *
 *   node tools/ifc-test/gen-schema.mjs [--src /var/www/CADCRAFT/refs/ifc-spec] [--check]
 *
 * Sources (outside git; see docs/0.4-sessions/ifc.md): IFC2X3_TC1.exp, IFC4_ADD2_TC1.exp, IFC4X3_ADD2.exp when present,
 * else IFC4x3_RC4_43c3555.exp. --check fails when a generated file differs from what is in lib/ifc/.
 *
 * Attribute type code: one "[" per aggregate level (LIST/SET/BAG/ARRAY), then
 *   E entity  S select  e enumeration  s string  r real  i integer  n number  b boolean  l logical  x binary
 * then ":<DEFINED TYPE NAME>" when the leaf is a defined type (values are wrapped with that name, as IFCLABEL), and a
 * trailing "?" when OPTIONAL. Types: name → the same code for its underlying type (defined types over aggregates keep
 * their "[").
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const SRC = args.includes('--src') ? args[args.indexOf('--src') + 1] : '/var/www/CADCRAFT/refs/ifc-spec';
const CHECK = args.includes('--check');
const OUT = path.join(ROOT, 'lib/ifc');

const SOURCES = [
  { out: 'ifc2x3', files: ['IFC2X3_TC1.exp'] },
  { out: 'ifc4', files: ['IFC4_ADD2_TC1.exp'] },
  { out: 'ifc4x3', files: ['IFC4X3_ADD2.exp', 'IFC4x3_ADD2.exp', 'IFC4x3_RC4_43c3555.exp'] },
];

function parseExpress(text) {
  // drop comments (* … *) and line comments --
  text = text.replace(/\(\*[\s\S]*?\*\)/g, ' ').replace(/--[^\n]*/g, ' ');
  const schema = (text.match(/SCHEMA\s+(\w+)\s*;/) || [])[1];
  const types = new Map(), entities = new Map();
  for (const m of text.matchAll(/\bTYPE\s+(\w+)\s*=\s*([\s\S]*?);[\s\S]*?END_TYPE\s*;/g)) {
    const name = m[1], body = m[2].trim();
    if (/^(EXTENSIBLE\s+)?(GENERIC_ENTITY\s+)?SELECT\b/.test(body)) {
      const list = (body.match(/\(([\s\S]*)\)/) || [, ''])[1].split(',').map((s) => s.trim()).filter(Boolean);
      types.set(name, { kind: 'select', list });
    } else if (/^ENUMERATION\s+OF/.test(body)) {
      const list = (body.match(/\(([\s\S]*)\)/) || [, ''])[1].split(',').map((s) => s.trim()).filter(Boolean);
      types.set(name, { kind: 'enum', list });
    } else types.set(name, { kind: 'alias', of: body });
  }
  for (const m of text.matchAll(/\bENTITY\s+(\w+)([\s\S]*?)END_ENTITY\s*;/g)) {
    const name = m[1], body = m[2];
    const head = body.slice(0, body.indexOf(';') + 1);
    const abstract = /\bABSTRACT\b/.test(head);
    const sup = (head.match(/SUBTYPE\s+OF\s*\(\s*(\w+)\s*\)/) || [])[1] || null;
    let rest = body.slice(body.indexOf(';') + 1);
    const stop = rest.search(/\n\s*(DERIVE|INVERSE|WHERE|UNIQUE)\b/);
    const derive = stop >= 0 && /^\s*DERIVE/.test(rest.slice(stop)) ? rest.slice(stop).split(/\n\s*(?:INVERSE|WHERE|UNIQUE)\b/)[0] : '';
    if (stop >= 0) rest = rest.slice(0, stop);
    const attrs = [];
    for (const decl of rest.split(';')) {
      const d = decl.trim();
      if (!d) continue;
      const k = d.indexOf(':');
      const names = d.slice(0, k).split(',').map((s) => s.trim());
      const spec = d.slice(k + 1).trim();
      for (const n of names) attrs.push({ name: n, spec, ent: name });
    }
    // attributes of a supertype redeclared as derived here are written as * in this entity's instances
    const derived = [...derive.matchAll(/SELF\\(\w+)\.(\w+)\s*:/g)].map((x) => x[2]);
    entities.set(name, { name, abstract, sup, attrs, derived });
  }
  return { schema, types, entities };
}

function build(src) {
  const { schema, types, entities } = src;
  const T = new Map([...types].map(([k, v]) => [k.toUpperCase(), { ...v, name: k }]));
  const E = new Map([...entities].map(([k, v]) => [k.toUpperCase(), v]));

  const memo = new Map();
  function typeCode(spec, depth = 0) {
    let s = spec.replace(/\bUNIQUE\b/g, '').trim();
    let opt = '';
    if (/^OPTIONAL\b/.test(s)) { opt = '?'; s = s.replace(/^OPTIONAL\s*/, ''); }
    let agg = '';
    for (;;) {
      const m = s.match(/^(LIST|SET|BAG|ARRAY)\s*(\[[^\]]*\])?\s*OF\s+(.*)$/s);
      if (!m) break;
      agg += '[';
      s = m[3].replace(/^(OPTIONAL|UNIQUE)\s+/, '').trim();
    }
    return agg + leaf(s) + opt;
  }
  function leaf(s) {
    s = s.trim();
    if (/^STRING\b/.test(s)) return 's';
    if (/^REAL\b/.test(s)) return 'r';
    if (/^INTEGER\b/.test(s)) return 'i';
    if (/^NUMBER\b/.test(s)) return 'n';
    if (/^BOOLEAN\b/.test(s)) return 'b';
    if (/^LOGICAL\b/.test(s)) return 'l';
    if (/^BINARY\b/.test(s)) return 'x';
    const id = s.toUpperCase();
    if (E.has(id)) return 'E';
    if (T.has(id)) {
      const t = T.get(id);
      if (t.kind === 'select') return 'S';
      if (t.kind === 'enum') return 'e:' + id;
      const base = resolve(id);
      // a defined type over an aggregate keeps its own name on the aggregate (IfcComplexNumber((1.,2.)))
      return base.replace(/^(\[*)([a-zA-Z])(?::\w+)?/, (m0, a, k) => a + k) + ':' + id;
    }
    throw new Error('Unknown type ' + s);
  }
  function resolve(id) {
    if (memo.has(id)) return memo.get(id);
    const t = T.get(id);
    let code;
    if (t.kind === 'select') code = 'S';
    else if (t.kind === 'enum') code = 'e';
    else code = typeCode(t.of).replace(/:\w+$/, '');
    memo.set(id, code);
    return code;
  }

  const ent = {};
  for (const [up, e] of [...E].sort((a, b) => a[0].localeCompare(b[0]))) {
    ent[up] = [e.name, e.sup ? e.sup.toUpperCase() : '', e.abstract ? 1 : 0, e.attrs.map((a) => { try { return a.name + '|' + typeCode(a.spec); } catch (err) { throw new Error(e.name + '.' + a.name + ' [' + a.spec + ']: ' + err.message); } }).join(';'), e.derived.join(';')];
  }
  const typ = {};
  for (const [up] of [...T].sort((a, b) => a[0].localeCompare(b[0]))) {
    const t = T.get(up);
    typ[up] = [t.name, resolve(up), t.kind === 'select' ? t.list.map((x) => x.toUpperCase()).join(';') : t.kind === 'enum' ? t.list.join(';') : ''];
  }
  return { schema, ent, typ };
}

const ATTRIB = 'Generated from the EXPRESS schema published by buildingSMART International Limited (© 1996-2020 buildingSMART ' +
  'International Limited; used in software development with attribution, as its license allows).';

let failed = false;
fs.mkdirSync(OUT, { recursive: true });
const allNames = new Set(['FILE_DESCRIPTION', 'FILE_NAME', 'FILE_SCHEMA']);
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (str) => { let c = 0xFFFFFFFF; for (let i = 0; i < str.length; i++) c = CRC[(c ^ str.charCodeAt(i)) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
for (const s of SOURCES) {
  const file = s.files.map((f) => path.join(SRC, f)).find((f) => fs.existsSync(f));
  if (!file) { console.error('missing source for ' + s.out + ': ' + s.files.join(' | ')); failed = true; continue; }
  const r = build(parseExpress(fs.readFileSync(file, 'latin1')));
  for (const k of [...Object.keys(r.ent), ...Object.keys(r.typ)]) allNames.add(k);
  const body = `/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: generated schema table. */
/**
 * schema-${s.out}.js — cc-ifc schema table for ${r.schema}. ${ATTRIB}
 * Source: ${path.basename(file)}. Do not edit: node tools/ifc-test/gen-schema.mjs
 * ent: NAME → [Name, SUPERTYPE, abstract, "attr|code;…" (own explicit attributes, file order), "derived;…"]
 * typ: NAME → [Name, code, "select members;…" | "enum values;…" | ""]   (codes: tools/ifc-test/gen-schema.mjs)
 */
export default ${JSON.stringify({ schema: r.schema, source: path.basename(file), ent: r.ent, typ: r.typ })};
`;
  const out = path.join(OUT, 'schema-' + s.out + '.js');
  if (CHECK) {
    const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    if (cur !== body) { console.error(out + ' is out of date'); failed = true; } else console.log(out + ' ok');
  } else {
    fs.writeFileSync(out, body);
    console.log(out, r.schema, Object.keys(r.ent).length + ' entities', Object.keys(r.typ).length + ' types', (body.length / 1024).toFixed(0) + ' KB');
  }
}
{
  const names = [...allNames].sort();
  const body = `/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: generated constants. */
/**
 * constants.js — a numeric code for every entity and type name of IFC2X3, IFC4 and IFC4X3 (CRC-32 of the upper-case
 * name, the numbers the web-ifc API uses for its constants) and for the header entities. ${ATTRIB}
 * Do not edit: node tools/ifc-test/gen-schema.mjs
 */
${names.map((n) => 'export const ' + n + ' = ' + crc32(n) + ';').join('\n')}
`;
  const out = path.join(ROOT, 'lib/ifc/constants.js');
  if (CHECK) { const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : ''; if (cur !== body) { console.error(out + ' is out of date'); failed = true; } else console.log(out + ' ok'); }
  else { fs.writeFileSync(out, body); console.log(out, names.length + ' names'); }
}
process.exit(failed ? 1 : 0);
