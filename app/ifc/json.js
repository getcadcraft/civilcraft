/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; its errors are codes an app translates, its output is an exchange file. */
/**
 * json.js — an IFC model as JSON (the ifcJSON conventions) and back, by the schema tables (schema.js). Written from the public
 * ifcJSON description: one object per instance with "type", attribute names in camel case, "globalId", and {"type", "ref"} objects
 * where an attribute holds another instance. DOM-free.
 *
 *   ifcJsonChunks(bytes, { name }, stats) → pieces of the JSON text, one at a time (streaming write); stats is filled at the end
 *   stepToIfcJson(bytes, { name })        → { data (UTF-8 bytes), schema, entities, issues: [{ code, what, n }] }
 *   ifcJsonToStep(text | object, { name })→ { text (STEP), schema, entities, issues }              throws { code: 'ifcjson.err.…' }
 *
 * Flat form: every instance is in "data", in file order. A rooted instance is referred to by its globalId (the 22 characters IFC
 * writes); any other instance gets "globalId": "i<number>" as its handle. Unset attributes are left out. A typed value inside a
 * select is {"type": "IfcLabel", "value": …}. The reader also takes instances nested where they are used and 36-character GUIDs.
 */
import { scanStep, parseParams, DERIVED, formatReal, formatString } from './step.js';
import { schemaFor } from './schema.js';

export const MAX_JSON_CHARS = 500 * 1024 * 1024;
const fail = (code, vars) => { throw Object.assign(new Error(code), { code, vars }); };
const camel = (n) => n.charAt(0).toLowerCase() + n.slice(1);
const issueBag = () => {
  const m = new Map();
  return { add(code, what) { const k = code + '|' + what; const o = m.get(k) || { code, what, n: 0 }; o.n++; m.set(k, o); }, list: () => [...m.values()] };
};

// ---- writing ----

export function* ifcJsonChunks(bytes, { name = 'model' } = {}, stats = {}) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const ix = scanStep(b);
  const fileSchema = String(ix.header.schema?.[0] || ix.schema || '').toUpperCase();
  const S = schemaFor(fileSchema);
  const issues = issueBag();
  const tag = (up) => S.pretty(up) || up;

  // every instance's handle: the globalId of a rooted one (once), otherwise "i<number>"
  const handle = new Map(), typeOf = new Map(), seen = new Set(), shared = new Set();
  const params = (i) => { try { return parseParams(b, ix.starts[i], ix.ends[i]); } catch (e) { return null; } };
  for (let i = 0; i < ix.count; i++) {
    const id = ix.ids[i], up = ix.names[ix.types[i]];
    const e = up ? S.entity(up) : null;
    if (!e || e.abstract) continue;
    typeOf.set(id, up);
    let h = 'i' + id;
    if (e.attrs[0]?.name === 'GlobalId') {
      const g = params(i)?.[0];
      if (typeof g === 'string' && g) { if (seen.has(g)) shared.add(id); else { seen.add(g); h = g; } }
    }
    handle.set(id, h);
  }

  const word = (v, base) => {
    if (typeof v === 'number' || typeof v === 'string') return v;
    if (v && v.enum !== undefined) return base === 'b' || base === 'l' ? (v.enum === 'T' ? true : v.enum === 'F' ? false : 'UNKNOWN') : v.enum;
    if (v && v.bin !== undefined) return v.bin;
    return undefined;
  };
  const value = (v, base, where) => {
    if (v === null || v === undefined || v === DERIVED) return null;
    if (Array.isArray(v)) return v.map((w) => value(w, base, where));
    if (v.ref !== undefined) {
      const up = typeOf.get(v.ref);
      if (!up) { issues.add('ref', where); return null; }
      return { type: tag(up), ref: handle.get(v.ref) };
    }
    if (v.typed !== undefined) {
      const code = S.typeCode(v.typed) || 's';
      return { type: tag(v.typed), value: value(v.value, code.replace(/^\[+/, '').charAt(0), where) };
    }
    const w = word(v, base);
    if (w === undefined) { issues.add('value', where); return null; }
    return w;
  };

  const h = ix.header.raw || {};
  const fn = h.FILE_NAME || [], fd = h.FILE_DESCRIPTION || [];
  const texts = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : typeof v === 'string' && v ? [v] : []);
  const top = {
    type: 'ifcJSON', version: '0.0.1', schemaIdentifier: fileSchema || 'IFC4', name: name + '.ifc',
    timeStamp: typeof fn[1] === 'string' && fn[1] ? fn[1] : new Date().toISOString().slice(0, 19),
    originatingSystem: typeof fn[5] === 'string' && fn[5] ? fn[5] : 'BimCraft', preprocessorVersion: typeof fn[4] === 'string' && fn[4] ? fn[4] : 'BimCraft',
    description: texts(fd[0]), author: texts(fn[2]), organization: texts(fn[3]), authorization: typeof fn[6] === 'string' ? fn[6] : '',
  };
  yield JSON.stringify(top).slice(0, -1) + ',"data":[\n';

  let entities = 0, buf = '';
  for (let i = 0; i < ix.count; i++) {
    const id = ix.ids[i], up = ix.names[ix.types[i]];
    const e = up ? S.entity(up) : null;
    if (!e || e.abstract) { issues.add('entity', up || 'complex'); continue; }
    const p = params(i);
    if (!p) { issues.add('broken', e.name); continue; }
    const o = { type: e.name };
    if (e.attrs[0]?.name !== 'GlobalId') o.globalId = handle.get(id);
    for (let k = 0; k < e.attrs.length; k++) {
      const a = e.attrs[k], v = p[k];
      if (v === null || v === undefined || v === DERIVED || e.derived.has(a.name)) continue;
      const w = value(v, a.t.base, e.name + '.' + a.name);
      if (w !== null) o[camel(a.name)] = w;
    }
    if (shared.has(id)) o.instance = handle.get(id);   // a globalId the file uses twice: references take this handle
    buf += (entities ? ',\n' : '') + JSON.stringify(o);
    entities++;
    if (buf.length > 1 << 18) { yield buf; buf = ''; }
  }
  if (!entities) fail('ifcjson.err.empty');
  Object.assign(stats, { schema: fileSchema, entities, issues: issues.list() });
  yield buf + '\n]}\n';
}

export function stepToIfcJson(bytes, opts = {}) {
  const enc = new TextEncoder(), stats = {}, parts = [];
  for (const s of ifcJsonChunks(bytes, opts, stats)) parts.push(enc.encode(s));
  const data = new Uint8Array(parts.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of parts) { data.set(c, at); at += c.length; }
  return { data, ...stats };
}

// ---- reading ----

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
/** A 36-character GUID as the 22 characters IFC writes; anything else as it is. */
export function compressGuid(s) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return s;
  let n = BigInt('0x' + s.replace(/-/g, ''));
  let out = '';
  for (let k = 0; k < 22; k++) { out = B64[Number(n & 63n)] + out; n >>= 6n; }
  return out;
}

export function ifcJsonToStep(src, { name = 'ifcJSON' } = {}) {
  let root = src;
  if (typeof src === 'string') {
    if (src.length > MAX_JSON_CHARS) fail('ifcjson.err.big');
    try { root = JSON.parse(src.charCodeAt(0) === 0xFEFF ? src.slice(1) : src); } catch (e) { fail('ifcjson.err.json', { why: e.message }); }
  }
  if (!root || typeof root !== 'object' || String(root.type).toLowerCase() !== 'ifcjson' || !Array.isArray(root.data)) fail('ifcjson.err.root');
  const schemaName = String(root.schemaIdentifier || 'IFC4').toUpperCase().replace(/[^A-Z0-9_]/g, '') || 'IFC4';
  if (!/^IFC(2X3|4)/.test(schemaName)) fail('ifcjson.err.schema', { schema: schemaName });
  const S = schemaFor(schemaName);
  const issues = issueBag();
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const upOf = (o) => String(o.type || '').toUpperCase();
  const entityOf = (o) => { const e = S.has(upOf(o)) ? S.entity(upOf(o)) : null; return e && !e.abstract ? e : null; };

  const nums = new Map();   // handle → instance number
  const recs = [];
  const queue = [];
  const add = (o, e) => {
    const n = recs.length + 1;
    recs.push(null);
    const h = o.instance ?? o.globalId;
    if (typeof h === 'string' && h && !nums.has(h)) nums.set(h, n);
    queue.push([o, e, n]);
    return n;
  };
  for (const o of root.data) {
    const e = isObj(o) ? entityOf(o) : null;
    if (!e) { issues.add('entity', isObj(o) ? String(o.type).slice(0, 60) : typeof o); continue; }
    add(o, e);
  }

  const real = (v) => (typeof v === 'number' && Number.isFinite(v) ? formatReal(v) : null);
  const enumLit = (v) => '.' + String(v).toUpperCase().replace(/[^A-Z0-9_]/g, '_') + '.';
  const logical = (v) => (v === true ? '.T.' : v === false ? '.F.' : '.U.');
  /** A plain value by its schema kind. */
  const scalar = (v, base, where) => {
    let out = null;
    if (base === 'r' || base === 'n') out = real(v);
    else if (base === 'i') out = Number.isFinite(v) ? String(Math.round(v)) : null;
    else if (base === 'b' || base === 'l') out = typeof v === 'boolean' || v === 'UNKNOWN' ? logical(v) : null;
    else if (base === 'x') out = typeof v === 'string' ? '"' + v.replace(/[^0-9A-Fa-f]/g, '') + '"' : null;
    else if (base === 'e') out = typeof v === 'string' ? enumLit(v) : null;
    else if (typeof v === 'string') out = formatString(v);
    else if (typeof v === 'number') out = base === 'S' && Number.isInteger(v) ? String(v) : real(v);
    else if (typeof v === 'boolean') out = logical(v);
    if (out === null) { issues.add('value', where); return '$'; }
    return out;
  };
  let depth = 0;
  const value = (v, base, where) => {
    if (v === null || v === undefined) return '$';
    if (++depth > 64) fail('ifcjson.err.deep');
    try {
      if (Array.isArray(v)) return '(' + v.map((w) => value(w, base, where)).join(',') + ')';
      if (isObj(v)) {
        if (v.ref !== undefined) {
          const n = nums.get(v.ref) ?? nums.get(compressGuid(String(v.ref)));
          if (!n) { issues.add('ref', where); return '$'; }
          return '#' + n;
        }
        const e = entityOf(v);
        if (e) return '#' + (nums.get(v.globalId) ?? add(v, e));   // nested where it is used
        const tn = upOf(v), code = S.typeCode(tn);
        if (code && v.value !== undefined) return tn + '(' + value(v.value, code.replace(/^\[+/, '').charAt(0), where) + ')';
        issues.add('unknown', where);
        return '$';
      }
      return scalar(v, base, where);
    } finally { depth--; }
  };

  for (let q = 0; q < queue.length; q++) {   // the queue grows as nested instances are met
    const [o, e, n] = queue[q];
    const index = new Map(e.attrs.map((a, k) => [camel(a.name), k]));
    const vals = e.attrs.map((a) => (e.derived.has(a.name) ? '*' : '$'));
    for (const [key, v] of Object.entries(o)) {
      if (key === 'type' || key === 'instance') continue;
      const k = index.get(key) ?? e.index.get(key);
      if (k === undefined) { if (key !== 'globalId') issues.add('attr', e.name + '.' + key.slice(0, 60)); continue; }
      const a = e.attrs[k];
      if (e.derived.has(a.name)) continue;
      vals[k] = value(a.name === 'GlobalId' && typeof v === 'string' ? compressGuid(v) : v, a.t.base, e.name + '.' + a.name);
    }
    recs[n - 1] = '#' + n + '=' + upOf(o) + '(' + vals.join(',') + ');';
  }
  if (!recs.length) fail('ifcjson.err.empty');

  const s = (v) => formatString(typeof v === 'string' ? v : '');
  const list = (v) => '(' + (Array.isArray(v) && v.length ? v : ['']).map(s).join(',') + ')';
  const head = 'ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(' + list(root.description) + ",'2;1');\nFILE_NAME(" + [s(typeof root.name === 'string' ? root.name : name + '.ifc'), s(root.timeStamp), list(root.author), list(root.organization), s(root.preprocessorVersion), s(root.originatingSystem), s(root.authorization)].join(',')
    + ');\nFILE_SCHEMA((' + formatString(schemaName) + '));\nENDSEC;\nDATA;\n';
  return { text: head + recs.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n', schema: schemaName, entities: recs.length, issues: issues.list() };
}
