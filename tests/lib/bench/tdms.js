/* SPDX-License-Identifier: Apache-2.0 */

import { msg } from './messages.js';
/**
 * tdms.js — TDMS measurement files read, and small ones written for round-trip tests (0.12 EC.21). DOM-free, no imports.
 * Our own reader and writer from the public description of the format ("TDMS File Format Internal Structure", published by the
 * format's maker). No other reader's code was read. TESTED ONLY AGAINST FILES FROM OUR OWN WRITER: no file written by the maker's
 * programs was at hand, so reading such a file is untested.
 *
 * The file is a run of segments. Each: a 28-byte lead-in ("TDSm", a table-of-contents bit mask, version 4713, the length of the rest
 * of the segment, the length of its meta data), then meta data, then raw data.
 *   Meta data: the number of objects; per object its path ("/" the file, "/'Group'", "/'Group'/'Channel'"; a quote inside a name is
 *   doubled), a raw-data index (FFFFFFFF = no data in this segment; 00000000 = same as in the segment before; else: data type, array
 *   dimension 1, number of values, and for text the total byte size), then its properties (name, type, value).
 *   Raw data: each channel's values one channel after another ("contiguous"), or sample by sample ("interleaved", ToC bit 5). When
 *   the raw part is longer than one such chunk, the chunk repeats. A segment with no "new object list" bit (bit 2) keeps the
 *   channel list of the segment before it and may change only the objects it names.
 * READ: several segments; appended raw-only segments; "same as before" indexes; repeated chunks; interleaved numeric data; an
 *   unfinished last segment (length FFFF…: read to the end of the file); little- and big-endian segments (ToC bit 6); properties;
 *   data types: signed and unsigned whole numbers of 8 to 64 bits, single and double floats, text, true/false, time stamps
 *   (seconds since 1904-01-01 UTC as a signed 64-bit number plus a 64-bit fraction). 64-bit whole numbers become doubles (exact to 2^53).
 * NOT READ (the channel comes back with `unsupported` set and no data): DAQmx raw data (ToC bit 7, scaler-coded buffers),
 *   extended-precision floats, floats with unit, complex numbers, fixed-point; interleaved text; the separate .tdms_index file (not
 *   needed); scaling properties are shown as properties and not applied.
 *
 *   readTdms(bytes) → { properties, groups: [{ name, properties, channels: [{ name, type, data, properties, unsupported? }] }], segments, notes: [code] }
 *   writeTdms({ properties, groups }, { split: n, interleaved, bigEndian }) → Uint8Array       TYPES
 *   waveformTiming(channel) → { dt, t0 } | null      (the wf_increment / wf_start_offset properties, a convention of the format's maker)
 */
export const TYPES = { i8: 1, i16: 2, i32: 3, i64: 4, u8: 5, u16: 6, u32: 7, u64: 8, f32: 9, f64: 10, string: 0x20, bool: 0x21, time: 0x44 };
const NAME = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k]));
const SIZE = { i8: 1, i16: 2, i32: 4, i64: 8, u8: 1, u16: 2, u32: 4, u64: 8, f32: 4, f64: 8, bool: 1, time: 16 };
const UNSUPPORTED = { 0: 'ccbench.tdms.void', 11: 'ccbench.tdms.extended_float', 12: 'ccbench.tdms.extended_float_unit', 0x19: 'ccbench.tdms.single_float_unit', 0x1a: 'ccbench.tdms.double_float_unit', 0x1b: 'ccbench.tdms.extended_float_unit', 0x4f: 'ccbench.tdms.fixed_point', 0x08000c: 'ccbench.tdms.complex_single', 0x10000d: 'ccbench.tdms.complex_double', 0xffffffff: 'ccbench.tdms.daqmx' };
const TOC = { meta: 1 << 1, newList: 1 << 2, raw: 1 << 3, interleaved: 1 << 5, bigEndian: 1 << 6, daqmx: 1 << 7 };
const EPOCH_1904 = -2082844800;                   // seconds from 1970-01-01 back to 1904-01-01 (66 years, 17 of them leap years: 24107 days × 86400)
const dec = new TextDecoder(), enc = new TextEncoder();

const pathOf = (...names) => (names.length ? names.map((n) => "/'" + String(n).replace(/'/g, "''") + "'").join('') : '/');
function splitPath(p) {
  if (p === '/') return [];
  const out = []; let i = 0;
  while (i < p.length) { if (p[i] !== '/' || p[i + 1] !== "'") throw new Error(msg('ccbench.tdms.bad_path')); i += 2; let s = ''; for (;;) { if (i >= p.length) throw new Error(msg('ccbench.tdms.bad_path')); if (p[i] === "'") { if (p[i + 1] === "'") { s += "'"; i += 2; continue; } i++; break; } s += p[i++]; } out.push(s); }
  return out;
}
function getValue(dv, at, type, le) {
  switch (type) {
    case 'i8': return dv.getInt8(at); case 'u8': return dv.getUint8(at); case 'i16': return dv.getInt16(at, le); case 'u16': return dv.getUint16(at, le); case 'i32': return dv.getInt32(at, le); case 'u32': return dv.getUint32(at, le);
    case 'i64': return Number(dv.getBigInt64(at, le)); case 'u64': return Number(dv.getBigUint64(at, le)); case 'f32': return dv.getFloat32(at, le); case 'f64': return dv.getFloat64(at, le); case 'bool': return dv.getUint8(at) !== 0;
    case 'time': { const frac = le ? dv.getBigUint64(at, true) : dv.getBigUint64(at + 8, false), sec = le ? dv.getBigInt64(at + 8, true) : dv.getBigInt64(at, false); return (Number(sec) + EPOCH_1904) * 1000 + (Number(frac) / 2 ** 64) * 1000; }   // → ms since 1970
    default: throw new Error('type');
  }
}

export function readTdms(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const objects = new Map(), notes = new Set();                  // path → { path, type, typeCode, count, bytes, properties, chunks: [] }
  let order = [], at = 0, segments = 0;
  while (at + 28 <= b.length) {
    if (dec.decode(b.subarray(at, at + 4)) !== 'TDSm') { if (!segments) throw new Error(msg('ccbench.tdms.not_tdms')); notes.add('trailing_bytes'); break; }
    const toc = dv.getUint32(at + 4, true), le = !(toc & TOC.bigEndian), version = dv.getUint32(at + 8, le);
    let next = dv.getBigUint64(at + 12, le);
    const rawOff = Number(dv.getBigUint64(at + 20, le)), body = at + 28;
    if (version !== 4713 && version !== 4712) notes.add('version_' + version);
    let end = next === 0xffffffffffffffffn ? b.length : body + Number(next);
    if (next === 0xffffffffffffffffn) notes.add('unfinished_segment');
    if (end > b.length) { notes.add('cut_off'); end = b.length; }
    segments++;
    if (toc & TOC.newList) order = [];
    if (toc & TOC.meta) {
      let p = body;
      const u32 = () => { const v = dv.getUint32(p, le); p += 4; return v; }, str = () => { const n = u32(), s = dec.decode(b.subarray(p, p + n)); p += n; return s; };
      const nObj = u32();
      for (let i = 0; i < nObj; i++) {
        const path = str();
        let o = objects.get(path);
        if (!o) objects.set(path, (o = { path, type: null, typeCode: null, count: 0, bytes: 0, properties: {}, chunks: [], hasData: false }));
        const idx = u32();
        if (idx === 0xffffffff) o.hasData = false;
        else if (idx === 0) { if (o.type === null && o.typeCode === null) notes.add('index_without_before'); o.hasData = o.typeCode !== null; }
        else if (idx === 0x1269 || idx === 0x1369 || idx === 0x69120000 || idx === 0x69130000) { o.typeCode = 0xffffffff; o.type = null; o.hasData = true; o.daqmx = true; notes.add('daqmx'); p = end; break; }   // scaler-coded buffers: the rest of this meta data cannot be walked
        else { o.typeCode = u32(); o.type = NAME[o.typeCode] || null; u32(); o.count = Number(dv.getBigUint64(p, le)); p += 8; o.bytes = 0; if (o.type === 'string') { o.bytes = Number(dv.getBigUint64(p, le)); p += 8; } o.hasData = true; }
        if (o.hasData && !order.includes(o)) order.push(o);
        if (!o.hasData && order.includes(o)) order = order.filter((x) => x !== o);
        const nProp = u32();
        for (let k = 0; k < nProp; k++) { const name = str(), tc = u32(), tn = NAME[tc]; if (tn === 'string') o.properties[name] = str(); else if (tn) { o.properties[name] = getValue(dv, p, tn, le); p += SIZE[tn]; } else { notes.add('property_type_' + tc); p = end; break; } }
        if (p >= end && i < nObj - 1) break;
      }
    }
    if (toc & TOC.raw) {
      const start = body + rawOff, live = order.filter((o) => o.hasData);
      if (toc & TOC.daqmx || live.some((o) => !o.type)) { for (const o of live) if (!o.type) notes.add('unsupported_type'); if (toc & TOC.daqmx) notes.add('daqmx'); }
      else {
        const sizeOf = (o) => (o.type === 'string' ? o.bytes : o.count * SIZE[o.type]), chunk = live.reduce((s, o) => s + sizeOf(o), 0), total = end - start;
        const reps = chunk > 0 ? Math.floor(total / chunk) : 0;
        if (chunk > 0 && total % chunk) notes.add('partial_chunk');
        let p = start;
        for (let r = 0; r < reps; r++) {
          if (toc & TOC.interleaved) {
            if (live.some((o) => o.type === 'string')) { notes.add('interleaved_text'); break; }
            const n = live[0].count, outs = live.map((o) => new Array(o.count));
            for (let k = 0; k < n; k++) for (let c = 0; c < live.length; c++) { if (k < live[c].count) outs[c][k] = getValue(dv, p, live[c].type, le); p += SIZE[live[c].type]; }
            live.forEach((o, c) => o.chunks.push(outs[c]));
          } else for (const o of live) {
            if (o.type === 'string') { const vals = []; let prev = 0; const base = p + 4 * o.count; for (let k = 0; k < o.count; k++) { const e = dv.getUint32(p + 4 * k, le); vals.push(dec.decode(b.subarray(base + prev, base + e))); prev = e; } o.chunks.push(vals); p += o.bytes; }
            else { const vals = new Array(o.count), sz = SIZE[o.type]; for (let k = 0; k < o.count; k++) vals[k] = getValue(dv, p + k * sz, o.type, le); o.chunks.push(vals); p += o.count * sz; }
          }
        }
      }
    }
    at = end;
  }
  if (!segments) throw new Error(msg('ccbench.tdms.not_tdms'));
  const file = { properties: (objects.get('/') || { properties: {} }).properties, groups: [], segments, notes: [...notes] }, groups = new Map();
  const group = (name) => { if (!groups.has(name)) { const g = { name, properties: (objects.get(pathOf(name)) || { properties: {} }).properties, channels: [] }; groups.set(name, g); file.groups.push(g); } return groups.get(name); };
  for (const o of objects.values()) {
    const parts = splitPath(o.path);
    if (parts.length === 1) group(parts[0]);
    if (parts.length !== 2) continue;
    const ch = { name: parts[1], type: o.type, data: [].concat(...o.chunks), properties: o.properties };
    if (o.typeCode !== null && !o.type) ch.unsupported = UNSUPPORTED[o.typeCode] ? msg(UNSUPPORTED[o.typeCode]) : msg('ccbench.tdms.type', { type: o.typeCode });
    group(parts[0]).channels.push(ch);
  }
  return file;
}
export function waveformTiming(ch) { const dt = Number(ch.properties && ch.properties.wf_increment); return Number.isFinite(dt) && dt > 0 ? { dt, t0: Number(ch.properties.wf_start_offset) || 0 } : null; }

// ---------------------------------------------------------------- writer (small files, for round trips and samples)
class Out {
  constructor(le) { this.le = le; this.parts = []; this.length = 0; }
  push(u8) { this.parts.push(u8); this.length += u8.length; }
  num(type, v) {
    const a = new Uint8Array(SIZE[type] || 4), dv = new DataView(a.buffer), le = this.le;
    switch (type) {
      case 'i8': dv.setInt8(0, v); break; case 'u8': dv.setUint8(0, v); break; case 'i16': dv.setInt16(0, v, le); break; case 'u16': dv.setUint16(0, v, le); break; case 'i32': dv.setInt32(0, v, le); break; case 'u32': dv.setUint32(0, v, le); break;
      case 'i64': dv.setBigInt64(0, BigInt(v), le); break; case 'u64': dv.setBigUint64(0, BigInt(v), le); break; case 'f32': dv.setFloat32(0, v, le); break; case 'f64': dv.setFloat64(0, v, le); break; case 'bool': dv.setUint8(0, v ? 1 : 0); break;
      case 'time': { const s = Math.floor(v / 1000), frac = BigInt(Math.round(((v / 1000 - s) * 2 ** 32))) << 32n, sec = BigInt(s - EPOCH_1904); if (le) { dv.setBigUint64(0, frac, true); dv.setBigInt64(8, sec, true); } else { dv.setBigInt64(0, sec, false); dv.setBigUint64(8, frac, false); } break; }
      default: throw new Error('cannot write type ' + type); /* i18n-ignore: developer assertion in the test-file writer */
    }
    this.push(a);
  }
  str(s) { const u = enc.encode(s); this.num('u32', u.length); this.push(u); }
  bytes() { const out = new Uint8Array(this.length); let o = 0; for (const p of this.parts) { out.set(p, o); o += p.length; } return out; }
}
const propType = (v) => (typeof v === 'string' ? 'string' : typeof v === 'boolean' ? 'bool' : Number.isInteger(v) && Math.abs(v) < 2 ** 31 ? 'i32' : 'f64');
/**
 * groups: [{ name, properties?, channels: [{ name, type (a key of TYPES), data: [], properties? }] }].
 * split: n > 1 writes the data in n segments — the first with the full meta data, the second raw-only (same list, same counts), any
 * further ones with meta data whose indexes say "same as before" — so the reader's segment rules are exercised.
 */
export function writeTdms({ properties = {}, groups = [] }, { split = 1, interleaved = false, bigEndian = false } = {}) {
  const le = !bigEndian, file = new Out(true), chans = groups.flatMap((g) => g.channels.map((c) => ({ g, c })));
  const props = (o, p) => { const e = Object.entries(p || {}); o.num('u32', e.length); for (const [k, v] of e) { const t = propType(v); o.str(k); o.num('u32', TYPES[t]); if (t === 'string') o.str(v); else o.num(t, v); } };
  const n = Math.max(1, Math.min(split, ...chans.map(({ c }) => Math.max(1, c.data.length))));
  // equal parts, so a raw-only segment and a "same as before" index are true statements (the last part takes any remainder)
  const part = (c, s) => { const per = Math.floor(c.data.length / n); return s < n - 1 ? c.data.slice(s * per, (s + 1) * per) : c.data.slice(s * per); };
  const even = chans.every(({ c }) => c.data.length % n === 0);
  if (n > 1 && !even) throw new Error('writeTdms: with split, every channel length must divide by the number of segments') /* i18n-ignore: developer assertion in the test-file writer */;
  for (let s = 0; s < n; s++) {
    const meta = new Out(le), raw = new Out(le), withMeta = s !== 1;
    if (withMeta) {
      const list = s === 0 ? [{ path: '/', p: properties }, ...groups.flatMap((g) => [{ path: pathOf(g.name), p: g.properties }, ...g.channels.map((c) => ({ path: pathOf(g.name, c.name), p: c.properties, c }))])] : chans.map(({ g, c }) => ({ path: pathOf(g.name, c.name), c, same: true }));
      meta.num('u32', list.length);
      for (const o of list) {
        meta.str(o.path);
        if (!o.c) meta.num('u32', 0xffffffff);
        else if (o.same) meta.num('u32', 0);
        else { const d = part(o.c, s), isStr = o.c.type === 'string'; meta.num('u32', isStr ? 28 : 20); meta.num('u32', TYPES[o.c.type]); meta.num('u32', 1); meta.num('u64', d.length); if (isStr) meta.num('u64', 4 * d.length + d.reduce((a, x) => a + enc.encode(x).length, 0)); }
        props(meta, o.same ? {} : o.p);
      }
    }
    if (interleaved) { const len = part(chans[0].c, s).length; for (let k = 0; k < len; k++) for (const { c } of chans) raw.num(c.type, part(c, s)[k]); }
    else for (const { c } of chans) {
      const d = part(c, s);
      if (c.type === 'string') { const u = d.map((x) => enc.encode(x)); let e = 0; for (const x of u) { e += x.length; raw.num('u32', e); } for (const x of u) raw.push(x); } else for (const v of d) raw.num(c.type, v);
    }
    const m = meta.bytes(), r = raw.bytes(), lead = new Out(le);
    file.push(enc.encode('TDSm'));
    file.num('u32', (withMeta ? TOC.meta : 0) | (s === 0 ? TOC.newList : 0) | (r.length ? TOC.raw : 0) | (interleaved ? TOC.interleaved : 0) | (bigEndian ? TOC.bigEndian : 0));   // the ToC mask itself is always little-endian
    lead.num('u32', 4713); lead.num('u64', m.length + r.length); lead.num('u64', m.length);
    file.push(lead.bytes()); file.push(m); file.push(r);
  }
  return file.bytes();
}
