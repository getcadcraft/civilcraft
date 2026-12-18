/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: a library; it returns codes and the file's own words (the app words them). */
/**
 * pmi.js — the callouts a .sldprt stores beside its shapes, in the stream Contents/PMISemanticDataDB. Worked out from the bytes of
 * real files (the notes are in NOTES-pmi.md): the stream is a key-value file (the page and cell layout UnQLite, a public domain
 * store, publishes) whose values are MessagePack maps, one per dimension or symbol, under a 36 character id.
 *
 *   readRecords(bytes) → { records: [map], unread: n }
 *   callouts(records) → { dims: [{ type: 'diameter'|'radius'|'distance'|'angle', value (mm or degrees), plus?, minus?, text }],
 *                         shown: [text], unread: n }
 * Untrusted input: every offset and length is checked, depth and counts are capped.
 */
export const STREAM = 'Contents/PMISemanticDataDB';
const MAX_RECORDS = 4000, MAX_ITEMS = 20000, MAX_BYTES = 32 * 1048576;
const KEY_LEN = 36, CELL_HEAD = 26;   // hash 4, key length 4, data length 8, next cell 2, overflow page 8

const utf8 = new TextDecoder();

/** One MessagePack value at o → [value, end]; throws on anything that does not fit. */
function unpack(b, o, depth, left) {
  if (o >= b.length || depth > 16 || --left.n < 0) throw new Error('bad');
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength), c = b[o++];
  const need = (n) => { if (o + n > b.length) throw new Error('short'); };
  const str = (n) => { need(n); return [utf8.decode(b.subarray(o, o + n)), o + n]; };
  const arr = (n) => { const out = []; for (let i = 0; i < n; i++) { const [v, e] = unpack(b, o, depth + 1, left); out.push(v); o = e; } return [out, o]; };
  const map = (n) => { const out = Object.create(null); for (let i = 0; i < n; i++) { const [k, e] = unpack(b, o, depth + 1, left); o = e; const [v, f] = unpack(b, o, depth + 1, left); o = f; out[String(k)] = v; } return [out, o]; };
  const num = (size, get) => { need(size); return [get(), o + size]; };
  if (c < 0x80) return [c, o];
  if (c < 0x90) return map(c & 15);
  if (c < 0xa0) return arr(c & 15);
  if (c < 0xc0) return str(c & 31);
  if (c >= 0xe0) return [c - 256, o];
  switch (c) {
    case 0xc0: return [null, o];
    case 0xc2: return [false, o];
    case 0xc3: return [true, o];
    case 0xc4: { need(1); const n = b[o++]; need(n); return [null, o + n]; }
    case 0xca: return num(4, () => view.getFloat32(o));
    case 0xcb: return num(8, () => view.getFloat64(o));
    case 0xcc: return num(1, () => view.getUint8(o));
    case 0xcd: return num(2, () => view.getUint16(o));
    case 0xce: return num(4, () => view.getUint32(o));
    case 0xcf: return num(8, () => Number(view.getBigUint64(o)));
    case 0xd0: return num(1, () => view.getInt8(o));
    case 0xd1: return num(2, () => view.getInt16(o));
    case 0xd2: return num(4, () => view.getInt32(o));
    case 0xd3: return num(8, () => Number(view.getBigInt64(o)));
    case 0xd9: { need(1); const n = b[o++]; return str(n); }
    case 0xda: { need(2); const n = view.getUint16(o); o += 2; return str(n); }
    case 0xdb: { need(4); const n = view.getUint32(o); o += 4; return str(n); }
    case 0xdc: { need(2); const n = view.getUint16(o); o += 2; return arr(n); }
    case 0xdd: { need(4); const n = view.getUint32(o); o += 4; return arr(n); }
    case 0xde: { need(2); const n = view.getUint16(o); o += 2; return map(n); }
    case 0xdf: { need(4); const n = view.getUint32(o); o += 4; return map(n); }
    default: throw new Error('type');
  }
}

const isId = (b, o) => { for (let i = 0; i < KEY_LEN; i++) { const c = b[o + i]; if (i === 8 || i === 13 || i === 18 || i === 23 ? c !== 0x2d : !((c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x66) || (c >= 0x41 && c <= 0x46))) return false; } return true; };

export function readRecords(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input || []);
  const out = { records: [], unread: 0 };
  if (b.length < 64 || b.length > MAX_BYTES || utf8.decode(b.subarray(0, 7)) !== 'unqlite') return out;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const page = view.getUint32(19);
  if (page < 512 || page > 65536) return out;
  const seen = new Set();
  const take = (id, data) => {
    if (seen.has(id) || out.records.length >= MAX_RECORDS) return;
    seen.add(id);
    try { const [v] = unpack(data, 0, 0, { n: MAX_ITEMS }); if (v && typeof v === 'object' && !Array.isArray(v)) out.records.push(v); else out.unread++; } catch { out.unread++; }
  };
  /** A cell at `at` whose data length and overflow page are plausible. */
  const cell = (at) => {
    if (view.getUint32(at + 4) !== KEY_LEN) return null;
    const len = view.getBigUint64(at + 8), over = view.getBigUint64(at + 18);
    return len > 0n && len < BigInt(b.length) && over < BigInt(Math.ceil(b.length / page)) ? { len: Number(len), over: Number(over) } : null;
  };
  for (let at = 0; at + CELL_HEAD <= b.length; at++) {
    const c = cell(at);
    if (!c) continue;
    if (!c.over) {
      const k = at + CELL_HEAD;
      if (k + KEY_LEN + c.len <= b.length && isId(b, k)) take(utf8.decode(b.subarray(k, k + KEY_LEN)), b.subarray(k + KEY_LEN, k + KEY_LEN + c.len));
      continue;
    }
    // the key and the data run through a chain of pages: 8 bytes of "next page" each, 10 more on the first
    const buf = new Uint8Array(KEY_LEN + c.len);
    let n = 0, p = c.over, first = true;
    for (let hops = 0; p && n < buf.length && hops < b.length / page; hops++) {
      const s = p * page, from = s + (first ? 18 : 8), to = Math.min(s + page, b.length);
      if (from >= to) break;
      const piece = b.subarray(from, Math.min(to, from + buf.length - n));
      buf.set(piece, n); n += piece.length;
      p = Number(view.getBigUint64(s)); first = false;
    }
    if (n === buf.length && isId(buf, 0)) take(utf8.decode(buf.subarray(0, KEY_LEN)), buf.subarray(KEY_LEN));
  }
  return out;
}

const clean = (s) => (typeof s === 'string' ? s.replace(/<MOD-DIAM>/g, '⌀').replace(/<MOD-DEG>/g, '°').replace(/<MOD-PM>/g, '±').replace(/<[^<>]{0,40}>/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '');
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function callouts(records) {
  const out = { dims: [], symbols: [], plain: 0, unread: 0 };
  for (const r of records) {
    const items = Array.isArray(r.dimItems) ? r.dimItems.filter((x) => x && typeof x === 'object') : [];
    const shown = clean(r.dispListText);
    let seen = false;
    for (const x of items) {
      if (x.class !== 'DimSemData' || !fin(x.value) || Math.abs(x.value) > 1e5) continue;
      seen = true;
      const kind = String(x.dimSubType || '');
      const type = /diam/i.test(kind) ? 'diameter' : /radi/i.test(kind) ? 'radius' : /angl/i.test(kind) ? 'angle' : kind ? 'distance' : 'count';
      const k = type === 'angle' ? 180 / Math.PI : type === 'count' ? 1 : 1000;   // the file keeps meters and radians
      const hi = fin(x.maxVariation) ? x.maxVariation * k : 0, lo = fin(x.minVariation) ? x.minVariation * k : 0;
      const tol = x.tolType && (hi || lo) ? { hi: +hi.toFixed(6), lo: +lo.toFixed(6), tolType: x.tolType } : null;
      const basic = x.isBasic === true || x.tolType === 1, reference = x.isReferenceOnly === true, inspection = x.isInspection === true;
      // a callout is a dimension the designer toleranced, marked or made for the part's tolerances; the others are sizes the model was built from
      if (!tol && !basic && !reference && !inspection && r.dimXpertAnnotation !== true) { out.plain++; continue; }
      out.dims.push({ type, value: +(x.value * k).toFixed(6), tol, basic, reference, name: clean(r.cadText) });
    }
    if (seen) continue;
    const rough = [r.roughnessValue1, r.roughnessValue2, r.roughnessValue3].map(clean).filter(Boolean).join(' ');
    if (r.sfSymType !== undefined) out.symbols.push({ kind: 'finish', text: rough || shown });
    else if (shown) out.symbols.push({ kind: 'other', text: shown });
    else out.unread++;
  }
  return out;
}
