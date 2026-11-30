/* SPDX-License-Identifier: Apache-2.0 */
/**
 * exi.js — an EXI (Efficient XML Interchange, W3C Recommendation "Efficient XML Interchange (EXI) Format 1.0", public) decoder and encoder,
 * bit-packed, STRICT, schema-informed, no options document: the defaults ISO 15118 uses (0.12 EC.20.2). DOM-free, no dependencies.
 *
 * It reads its grammar from the generated tables lib/bus/v2gtab2.js (ISO 15118-2 + the supportedAppProtocol handshake) and
 * lib/bus/v2gtab20.js (ISO 15118-20), which tools/buslab/build-v2g-grammar.mjs builds from the XSD files ISO publishes at
 * https://standards.iso.org/iso/15118/ . The XSDs themselves are not kept in this repository (licence, see that script).
 *
 * WHAT IS CHECKED, AND WHAT IS NOT (CHECKED_AGAINST_STANDARD stays false until a real captured stream is decoded):
 *   - the coding rules below are written from the EXI 1.0 text (sections 4 header, 6 and 7 datatypes and string tables, 8.5 schema-informed
 *     grammars). The tests work byte streams out by hand from those rules, and round-trip every message.
 *   - NOT checked against a real car or charger capture (none with a licence that lets us keep it was found) and not against another
 *     EXI codec. Points where this file reads the spec and a different reading would change bits are marked "READING:" below and
 *     listed in docs/0.12-sessions/electro-buslab.md. The options object picks the reading; the default is the one the tests settle.
 *   - xsi:nil, namespace declarations, comments, processing instructions, DTDs, selfContained, dynamic string-table limits: not in strict
 *     V2G streams and not implemented. An options document in the header is refused with a clear message.
 *
 *   createCodec(table, setName, options?) → { decode(bytes) → { tree, problems, bits }, encode(tree) → Uint8Array, globals, grammarInfo }
 *   tree node = { name, ns, attrs: { Name: 'value' }, text, children: [node], xsiType? }   (values are canonical text: hex upper case, base64, decimal)
 *   toXml(tree) → string   (v2g.js has fromXml(text) → tree; names without namespace, the grammar finds the namespace)
 */

import { msg } from './messages.js';
export const CHECKED_AGAINST_STANDARD = false;
const XSI = 'http://www.w3.org/2001/XMLSchema-instance', XML_NS = 'http://www.w3.org/XML/1998/namespace', XS = 'http://www.w3.org/2001/XMLSchema';
export const DEFAULTS = {
  // READING: AT(xsi:type) in strict mode is added to the start state of an element grammar only when the element's type has named sub-types
  // ('subtypes'); 'always' / 'never' exist so the choice is testable.
  xsiType: 'subtypes',
  // READING: abstract elements keep their place in the productions (DocContent and substitution-group expansions). Settled by the bytes: with them the
  // ISO 15118-2 root <V2G_Message> has index 76 of 80 = 7-bit code 1001100, the 0x98 that opens every such message.
  docAbstract: true,
  // THE EVIDENCE SAYS NOT STRICT: the handshake bytes below decode only if every state reserves one more event-code value than it has
  // productions (the escape to the second-level events of non-strict grammars). So the default is strict:false, and the first part of every
  // event code is ceil(log2(productions + 1)) bits wide. Second-level events (undeclared elements, attributes, CH, ...) are not decoded.
  strict: false,
  // READING: production order in a choice is document order; substitution-group members and wildcard expansions are sorted by local-name, then namespace.
  // READING: mixed content adds CH(untyped string) after the other productions of every content state.
};
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byName = (a, b) => cmp(a.name, b.name) || cmp(a.ns, b.ns);
const width = (n) => (n <= 1 ? 0 : 32 - Math.clz32(n - 1));
const EXTRA = (o) => (o.strict ? 0 : 1);

// ---------------------------------------------------------------- bits
class Reader {
  constructor(b) { this.b = b; this.pos = 0; this.end = b.length * 8; }
  bits(n) { // n <= 32
    if (this.pos + n > this.end) throw new Error(msg('busanalysis.m.exi.the_stream_ends_inside_a', { pos: this.pos, end: this.end }));
    let v = 0;
    for (let i = 0; i < n; i++, this.pos++) v = v * 2 + ((this.b[this.pos >> 3] >> (7 - (this.pos & 7))) & 1);
    return v;
  }
  uint() { let v = 0n, s = 0n; for (let i = 0; i < 12; i++) { const o = this.bits(8); v |= BigInt(o & 0x7f) << s; if (!(o & 0x80)) return v; s += 7n; } throw new Error(msg('busanalysis.m.exi.unsigned_integer_longer_than_84')); }
  uintN() { const v = this.uint(); if (v > 0x7fffffffn) throw new Error(msg('busanalysis.m.exi.length_too_large')); return Number(v); }
}
class Writer {
  constructor() { this.b = []; this.n = 0; }
  bits(v, n) { for (let i = n - 1; i >= 0; i--) { if (!(this.n & 7)) this.b.push(0); if (Math.floor(v / 2 ** i) & 1) this.b[this.b.length - 1] |= 0x80 >> (this.n & 7); this.n++; } }
  uint(v) { v = BigInt(v); if (v < 0n) throw new Error(msg('busanalysis.m.exi.negative_unsigned_integer')); do { let o = Number(v & 0x7fn); v >>= 7n; if (v) o |= 0x80; this.bits(o, 8); } while (v); }
  done() { return Uint8Array.from(this.b); }
}
const hexOf = (u) => Array.from(u, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
const bytesOfHex = (s) => { const h = String(s).replace(/\s+/g, ''); if (h.length % 2 || /[^0-9a-fA-F]/.test(h)) throw new Error('not hexBinary: ' + s); return Uint8Array.from(h.match(/../g) || [], (x) => parseInt(x, 16)); };
const b64Of = (u) => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
const bytesOfB64 = (s) => { const t = String(s).replace(/\s+/g, ''); if (/[^A-Za-z0-9+/=]/.test(t)) throw new Error(msg('busanalysis.m.exi.not_base64binary')); return Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); };

// ---------------------------------------------------------------- the codec for one schema set
export function createCodec(table, setName, options = {}) {
  const opt = { ...DEFAULTS, ...options }, extra = EXTRA(opt), docExtra = opt.docExtra ?? extra;
  const { ELEMENTS, TYPES, SIMPLES, BUILTIN, SETS } = table;
  const nss = SETS[setName]; if (!nss) throw new Error(msg('busanalysis.m.exi.unknown_schema_set', { setName }));
  const inSet = new Set(nss);
  const globals = Object.entries(ELEMENTS).filter(([, e]) => inSet.has(e.ns)).map(([k, e]) => ({ key: k, ...e }));
  const gByKey = Object.fromEntries(globals.map((g) => [g.key, g]));
  const sorted = (list) => [...list].sort(byName);

  // ---- type lookup
  const typeKind = (ref) => (ref.startsWith('xs:') ? 'simple' : TYPES[ref] ? 'complex' : SIMPLES[ref] ? 'simple' : null);
  const simpleOf = (ref) => (ref.startsWith('xs:') ? BUILTIN[ref] : SIMPLES[ref]);
  const hasSub = (ref) => { const t = TYPES[ref] || SIMPLES[ref]; return !!(t && t.sub && t.sub.length); };

  // ---- substitution groups and wildcards (the members that are in this set)
  const substMembers = (headKey) => {
    const out = [], seen = new Set(), walk = (k) => { for (const g of globals) if (g.subst === k && !seen.has(g.key)) { seen.add(g.key); out.push(g); walk(g.key); } };
    const head = gByKey[headKey]; if (!head) throw new Error(msg('busanalysis.m.exi.element_not_in_this_schema', { headKey }));
    out.push(head);
    walk(headKey);
    return sorted(out);
  };
  const wildcard = (any) => {
    const toks = any.ns.split(/\s+/);
    return sorted(globals.filter((g) => (toks.includes('##any') || (toks.includes('##other') ? g.ns !== any.tns && g.ns !== '' : toks.some((t) => (t === '##targetNamespace' ? any.tns : t === '##local' ? '' : t) === g.ns)))));
  };

  // ---- grammar construction (EXI 8.5.4, strict)
  const memoT = new Map(), memoE = new Map();
  const same = (a, b) => a.k === b.k && a.name === b.name && a.ns === b.ns;
  const union = (...lists) => { const out = []; for (const l of lists) for (const p of l) if (!out.some((q) => same(p, q))) out.push(p); return out; };
  const State = (prods = []) => ({ prods });
  const se = (decl, next) => ({ k: 'SE', name: decl.name, ns: decl.ns, decl, next });
  const nullable = (p) => {
    if (p.min === 0) return true;
    if (p.t === 'seq') return p.items.every(nullable);
    if (p.t === 'choice') return p.items.some(nullable);
    return false;
  };
  const termNullable = (p) => (p.t === 'seq' ? p.items.every(nullable) : p.t === 'choice' ? p.items.some(nullable) : false);
  function term(p, next) {
    if (p.t === 'el') return [se(p.el, next)];
    if (p.t === 'ref') return substMembers(p.el).map((g) => se(g, next));
    if (p.t === 'any') return wildcard(p).map((g) => se(g, next));
    if (p.t === 'choice') return union(...p.items.map((a) => entries(a, next)));
    if (p.t === 'seq') { let st = next; for (let j = p.items.length - 1; j >= 0; j--) st = State(entries(p.items[j], st)); return p.items.length ? st.prods : next.prods; }
    throw new Error('particle ' + p.t);
  }
  function entries(p, cont) {
    const m = p.min, n = p.max, nl = termNullable(p);
    if (n === 0) return [...cont.prods];
    if (n === -1) {
      const L = State(); L.prods = union(term(p, L), cont.prods);
      if (m === 0 || nl) return L.prods;
      let s = L; for (let i = 0; i < m; i++) s = State(term(p, s));
      return s.prods;
    }
    let s = cont;
    for (let i = 0; i < n - m; i++) s = State(union(term(p, s), cont.prods));
    for (let i = 0; i < m; i++) s = State(term(p, s));
    return s.prods;
  }
  function typeStart(ref) {
    if (memoT.has(ref)) return memoT.get(ref);
    const end = State([{ k: 'EE' }]);
    let start;
    if (typeKind(ref) === 'simple') start = State([{ k: 'CH', v: simpleOf(ref), next: end }]);
    else {
      const t = TYPES[ref]; let cs;
      if (t.v) cs = State([{ k: 'CH', v: t.v, next: end }]);
      else if (t.particle) cs = State(entries(t.particle, end));
      else cs = end;
      if (t.mixed) { const seen = new Set(), add = (s) => { if (seen.has(s)) return; seen.add(s); for (const p of s.prods) if (p.next) add(p.next); if (!s.prods.some((p) => p.k === 'CH')) s.prods = [...s.prods, { k: 'CH', v: { t: 'string' }, mixed: true, next: s }]; }; add(cs); }
      let s = cs;
      const at = [...(t.attrs || [])].sort(byName);
      for (let j = at.length - 1; j >= 0; j--) { const a = at[j], p = { k: 'AT', name: a.name, ns: a.ns, v: a.v, next: s }; s = State(a.req ? [p] : union([p], s.prods)); }
      start = s;
    }
    memoT.set(ref, start); return start;
  }
  const wantsXsiType = (ref) => opt.xsiType === 'always' || (opt.xsiType === 'subtypes' && hasSub(ref));
  function elementStart(ref) {
    if (memoE.has(ref)) return memoE.get(ref);
    const ts = typeStart(ref), s = wantsXsiType(ref) ? State([{ k: 'XT', name: 'type', ns: XSI }, ...ts.prods]) : ts;
    memoE.set(ref, s); return s;
  }
  const docRoots = sorted(globals.filter((g) => opt.docAbstract || !g.abstract));
  const TRACE = options.trace;

  // ---- the string and name tables (EXI 7.3, 7.4)
  const uriList = ['', XML_NS, XSI, ...[...new Set([...nss, XS])].sort()];
  const localNames = (() => { // per namespace: element, attribute and type local names, sorted (used by xsi:type values only)
    const m = {}; const add = (ns, n) => { (m[ns] ||= new Set()).add(n); };
    for (const g of globals) add(g.ns, g.name);
    const walk = (p) => { if (!p) return; if (p.t === 'el') add(p.el.ns, p.el.name); (p.items || []).forEach(walk); };
    for (const [k, t] of Object.entries(TYPES)) { const ns = k.split('|')[0]; if (!inSet.has(ns)) continue; if (!k.includes('#anon')) add(ns, k.split('|')[1]); walk(t.particle); for (const a of t.attrs || []) add(a.ns, a.name); }
    for (const k of Object.keys(SIMPLES)) { const ns = k.split('|')[0]; if (inSet.has(ns) && !k.includes('#anon')) add(ns, k.split('|')[1]); }
    for (const k of Object.keys(BUILTIN)) add(XS, k.slice(3));
    add(XSI, 'nil'); add(XSI, 'type');
    return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, [...v].sort()]));
  })();

  class Tables { constructor() { this.global = []; this.local = new Map(); } loc(q) { let l = this.local.get(q); if (!l) this.local.set(q, (l = [])); return l; } }

  // ---- value coding (EXI 7: typed values; strict)
  function readValue(r, v, q, tb) {
    switch (v.t) {
      case 'bool': return r.bits(1) ? 'true' : 'false';
      case 'nbit': return (BigInt(v.lo) + BigInt(r.bits(v.bits))).toString();
      case 'uint': return r.uint().toString();
      case 'int': { const neg = r.bits(1), u = r.uint(); return (neg ? -(u + 1n) : u).toString(); }
      case 'enum': { const i = r.bits(width(v.values.length)); if (i >= v.values.length) throw new Error(msg('busanalysis.m.exi.enumeration_index_out_of_range', { i })); return v.values[i]; }
      case 'hex': case 'b64': { const n = r.uintN(), u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = r.bits(8); return v.t === 'hex' ? hexOf(u) : b64Of(u); }
      case 'string': {
        const loc = tb.loc(q), c = r.uint();
        if (c === 0n) { const i = r.bits(width(loc.length)); if (i >= loc.length) throw new Error(msg('busanalysis.m.exi.local_string_table_index_out')); return loc[i]; }
        if (c === 1n) { const i = r.bits(width(tb.global.length)); if (i >= tb.global.length) throw new Error(msg('busanalysis.m.exi.global_string_table_index_out')); const s = tb.global[i]; loc.push(s); return s; }
        const len = Number(c - 2n); if (len > 1 << 24) throw new Error(msg('busanalysis.m.exi.string_too_long'));
        const cps = []; for (let i = 0; i < len; i++) { const x = r.uint(); if (x > 0x10ffffn) throw new Error(msg('busanalysis.m.exi.bad_code_point')); cps.push(Number(x)); }
        const s = String.fromCodePoint(...cps); if (len > 0) { tb.global.push(s); loc.push(s); } return s;
      }
      default: throw new Error(msg('busanalysis.m.exi.value_type', { type: v.t }));
    }
  }
  function writeValue(w, v, val, q, tb) {
    val = String(val ?? '');
    switch (v.t) {
      case 'bool': { const t = val.trim(); if (!['true', 'false', '1', '0'].includes(t)) throw new Error(msg('busanalysis.m.exi.not_a_boolean', { val })); w.bits(t === 'true' || t === '1' ? 1 : 0, 1); return; }
      case 'nbit': { const x = parseInt0(val, v.t) - BigInt(v.lo); const top = v.hi !== undefined ? BigInt(v.hi) : BigInt(v.lo) + (1n << BigInt(v.bits)) - 1n; if (x < 0n || x > top - BigInt(v.lo)) throw new Error(msg('busanalysis.m.exi.value_outside_the_range', { val, lo: v.lo, top })); w.bits(Number(x), v.bits); return; }
      case 'uint': { const x = parseInt0(val, v.t); if (x < 0n) throw new Error(msg('busanalysis.m.exi.negative_value', { val })); w.uint(x); return; }
      case 'int': { const x = parseInt0(val, v.t); w.bits(x < 0n ? 1 : 0, 1); w.uint(x < 0n ? -x - 1n : x); return; }
      case 'enum': { const i = v.values.indexOf(val.trim()); if (i < 0) throw new Error(msg('busanalysis.m.exi.is_not_one_of', { val, values: v.values.join(', ') })); w.bits(i, width(v.values.length)); return; }
      case 'hex': case 'b64': { const u = v.t === 'hex' ? bytesOfHex(val) : bytesOfB64(val); w.uint(u.length); for (const x of u) w.bits(x, 8); return; }
      case 'string': {
        const loc = tb.loc(q), li = loc.indexOf(val);
        if (val !== '' && li >= 0) { w.uint(0); w.bits(li, width(loc.length)); return; }
        const gi = val !== '' ? tb.global.indexOf(val) : -1;
        if (gi >= 0) { w.uint(1); w.bits(gi, width(tb.global.length)); loc.push(val); return; }
        const cps = Array.from(val, (c) => c.codePointAt(0)); w.uint(cps.length + 2); for (const x of cps) w.uint(x);
        if (cps.length) { tb.global.push(val); loc.push(val); } return;
      }
      default: throw new Error(msg('busanalysis.m.exi.value_type', { type: v.t }));
    }
  }
  function parseInt0(s, t) { const x = String(s).trim().replace(/^\+/, ''); if (!/^-?\d+$/.test(x)) throw new Error(msg('busanalysis.m.exi.not_an_integer', { value: s })); return BigInt(x); }

  // ---- decode
  function decode(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes), r = new Reader(b), tb = new Tables(), problems = [];
    let o = 0; if (b.length >= 4 && b[0] === 0x24 && b[1] === 0x45 && b[2] === 0x58 && b[3] === 0x49) { o = 4; r.pos = 32; }
    if (r.bits(2) !== 2) throw new Error(msg('busanalysis.m.exi.not_an_exi_stream_the'));
    if (r.bits(1)) throw new Error(msg('busanalysis.m.exi.the_exi_header_carries_an'));
    const preview = r.bits(1); let ver = 1, g; do { g = r.bits(4); ver += g; } while (g === 15);
    if (preview || ver !== 1) throw new Error(msg(preview ? 'busanalysis.m.exi.preview_version_only_version_1' : 'busanalysis.m.exi.exi_version_only_version_1', { ver }));
    // DocContent
    const w = width(docRoots.length + docExtra), i = r.bits(w); if (i >= docRoots.length) throw new Error(msg('busanalysis.m.exi.document_root_index_of_does', { i, length: docRoots.length }));
    const root = docRoots[i];
    const tree = element(r, root, tb);
    // padding: the rest of the last byte must be zero bits (EXI: padding), nothing else may follow
    while (r.pos % 8) { if (r.bits(1)) problems.push(msg('busanalysis.m.exi.padding_bits_are_not_zero')); }
    const used = r.pos / 8; if (used < b.length - 0) problems.push((b.length - used) + ' byte(s) follow the document');
    return { tree, problems, bytes: used };
  }
  function element(r, decl, tb) {
    const node = { name: decl.name, ns: decl.ns, attrs: {}, text: '', children: [] };
    let st = elementStart(decl.type), ref = decl.type;
    for (let guard = 0; guard < 1e6; guard++) {
      const n = st.prods.length; if (!n) throw new Error('no event possible in <' + decl.name + '> (grammar error)');
      const idx = r.bits(width(n + extra)); if (idx >= n) throw new Error(msg('busanalysis.m.exi.event_code_of_in_does', { idx, n, name: decl.name }));
      const p = st.prods[idx]; if (TRACE) TRACE(decl.name, n, idx, p.k, p.name, r.pos);
      if (p.k === 'EE') return node;
      if (p.k === 'SE') { node.children.push(element(r, p.decl, tb)); st = p.next; continue; }
      if (p.k === 'AT') { node.attrs[p.name] = readValue(r, p.v, p.ns + '|' + p.name + '@', tb); st = p.next; continue; }
      if (p.k === 'CH') { node.text += readValue(r, p.v, decl.ns + '|' + decl.name, tb); st = p.next; continue; }
      if (p.k === 'XT') { // the type named by the sender replaces the declared type; names come from the uri / local-name tables
        const ub = width(uriList.length + 1), u = r.bits(ub); if (u === 0) throw new Error(msg('busanalysis.m.exi.xsi_type_in_a_namespace')); const uri = uriList[u - 1];
        const ln = localNames[uri] || [], c = r.uint(); if (c !== 0n) throw new Error(msg('busanalysis.m.exi.xsi_type_with_a_local')); const ni = r.bits(width(ln.length));
        const key = uri + '|' + ln[ni];
        if (!TYPES[key] && !SIMPLES[key]) throw new Error(msg('busanalysis.m.exi.xsi_type_names_an_unknown', { key }));
        node.xsiType = { ns: uri, name: ln[ni] }; ref = key; st = typeStart(key); continue;
      }
    }
    throw new Error(msg('busanalysis.m.exi.element_does_not_end'));
  }

  // ---- encode
  function encode(tree) {
    const w = new Writer(), tb = new Tables();
    w.bits(2, 2); w.bits(0, 1); w.bits(0, 1); w.bits(0, 4);
    const i = docRoots.findIndex((g) => g.name === tree.name && (!tree.ns || g.ns === tree.ns));
    if (i < 0) throw new Error('<' + tree.name + '> is not a document root of this schema set');
    w.bits(i, width(docRoots.length + docExtra));
    put(w, tree, docRoots[i], tb);
    return w.done();
  }
  function put(w, node, decl, tb) {
    let st = elementStart(decl.type);
    const attrs = Object.keys(node.attrs || {}).filter((k) => !/^xmlns(:|$)/.test(k) && !/^xsi:/.test(k));
    const pending = new Set(attrs), kids = node.children || []; let ci = 0, text = node.text !== undefined && String(node.text) !== '' ? String(node.text) : null, textDone = false;
    const emit = (p) => { const n = st.prods.length; w.bits(st.prods.indexOf(p), width(n + extra)); };
    if (node.xsiType) {
      const p = st.prods.find((x) => x.k === 'XT'); if (!p) throw new Error('<' + decl.name + '> may not carry xsi:type');
      emit(p); const uri = node.xsiType.ns ?? uriList.find((u) => TYPES[u + '|' + node.xsiType.name] || SIMPLES[u + '|' + node.xsiType.name]) ?? '', ui = uriList.indexOf(uri);
      const ln = localNames[uri] || [], ni = ln.indexOf(node.xsiType.name); if (ui < 0 || ni < 0) throw new Error(msg('busanalysis.m.exi.unknown_xsi_type', { name: node.xsiType.name }));
      w.bits(ui + 1, width(uriList.length + 1)); w.uint(0); w.bits(ni, width(ln.length));
      st = typeStart(uri + '|' + node.xsiType.name);
      st = st;
    }
    for (let guard = 0; guard < 1e6; guard++) {
      const prods = st.prods; let p = null;
      if (pending.size) { p = prods.find((x) => x.k === 'AT' && pending.has(x.name)); if (!p) throw new Error('attribute ' + [...pending].join(', ') + ' is not allowed in <' + decl.name + '> here'); }
      else if (!textDone && text !== null && prods.some((x) => x.k === 'CH')) p = prods.find((x) => x.k === 'CH');
      else if (ci < kids.length) { const c = kids[ci]; p = prods.find((x) => x.k === 'SE' && x.name === c.name && (!c.ns || x.ns === c.ns)); if (!p) throw new Error('<' + c.name + '> is not allowed in <' + decl.name + '> here; expected ' + expected(prods)); }
      else if (!textDone && prods.some((x) => x.k === 'CH' && !x.mixed) && !prods.some((x) => x.k === 'EE')) p = prods.find((x) => x.k === 'CH'); // a simple element with no text: the empty string
      else { p = prods.find((x) => x.k === 'EE'); if (!p) throw new Error('<' + decl.name + '> is incomplete; expected ' + expected(prods)); }
      emit(p);
      if (p.k === 'EE') { if (text !== null && !textDone) throw new Error('<' + decl.name + '> does not take text'); return; }
      if (p.k === 'AT') { writeValue(w, p.v, node.attrs[p.name], p.ns + '|' + p.name + '@', tb); pending.delete(p.name); }
      else if (p.k === 'CH') { writeValue(w, p.v, text ?? '', decl.ns + '|' + decl.name, tb); textDone = true; text = null; }
      else if (p.k === 'SE') { put(w, kids[ci++], p.decl, tb); }
      else throw new Error(msg('busanalysis.m.exi.cannot_encode_event', { k: p.k }));
      st = p.next;
    }
  }
  const expected = (prods) => prods.map((p) => (p.k === 'SE' ? '<' + p.name + '>' : p.k === 'AT' ? '@' + p.name : p.k)).join(' | ') || '(nothing)';

  // ---- sample messages: a valid minimal tree for any root, made from the grammar (required parts only, or all with { optional: true })
  const sampleValue = (v) => (v.t === 'bool' ? 'true' : v.t === 'nbit' ? v.lo : v.t === 'uint' ? '1' : v.t === 'int' ? '1' : v.t === 'enum' ? v.values[0] : v.t === 'hex' ? '0A0B0C' : v.t === 'b64' ? 'AAECAw==' : 'abc');
  function sampleNode(decl, o, depth) {
    if (depth > 24) throw new Error('sample: schema nests too deeply at <' + decl.name + '>');
    const node = { name: decl.name, ns: decl.ns, attrs: {}, text: '', children: [] };
    if (typeKind(decl.type) === 'simple') { node.text = sampleValue(simpleOf(decl.type)); return node; }
    const t = TYPES[decl.type];
    for (const a of t.attrs || []) if (a.req || o.optional) node.attrs[a.name] = sampleValue(a.v);
    if (t.v) node.text = sampleValue(t.v);
    const build = (p) => {
      if (p.min === 0 && !o.optional) return;
      if (p.t === 'el') for (let i = 0; i < Math.max(1, p.min); i++) node.children.push(sampleNode(p.el, o, depth + 1));
      else if (p.t === 'any' && (p.min === 0 || o.optional)) return; // wildcard content is not sampled
      else if (p.t === 'ref' || p.t === 'any') { const m = (p.t === 'ref' ? substMembers(p.el) : wildcard(p)).filter((g) => !g.abstract); if (m.length) for (let i = 0; i < Math.max(1, p.min); i++) node.children.push(sampleNode(m[o.pick ? o.pick % m.length : 0], o, depth + 1)); }
      else if (p.t === 'seq') p.items.forEach(build);
      else if (p.t === 'choice') { const a = p.items.find((x) => !nullable(x) && x.t !== 'any') || p.items[0]; if (a) build({ ...a, min: Math.max(1, a.min) }); }
    };
    if (t.particle) build(t.particle);
    return node;
  }
  const sample = (name, o = {}) => { const g = docRoots.find((x) => x.name === name); if (!g) throw new Error(msg('busanalysis.m.exi.no_such_root', { name })); return sampleNode(g, o, 0); };
  const members = (headName) => { const h = globals.find((g) => g.name === headName); return h ? substMembers(h.key).filter((g) => !g.abstract).map((g) => g.name) : []; };

  return {
    set: setName, decode, encode, sample, members, options: opt,
    globals: docRoots.map((g) => g.name),
    info: () => ({ roots: docRoots.length, rootBits: width(docRoots.length + docExtra), namespaces: nss.length }),
    rootIndex: (name) => docRoots.findIndex((g) => g.name === name),
  };
}

// ---------------------------------------------------------------- XML text <-> tree
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function toXml(n, indent = '') {
  const a = Object.entries(n.attrs || {}).map(([k, v]) => ' ' + k + '="' + esc(v).replace(/"/g, '&quot;') + '"').join('');
  const t = n.xsiType ? ' xsi:type="' + esc(n.xsiType.name) + '"' : '';
  if (n.children && n.children.length) return indent + '<' + n.name + a + t + '>\n' + n.children.map((c) => toXml(c, indent + '  ')).join('\n') + '\n' + indent + '</' + n.name + '>';
  return indent + '<' + n.name + a + t + (n.text !== undefined && n.text !== '' ? '>' + esc(n.text) + '</' + n.name + '>' : '/>');
}
