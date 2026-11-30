/* SPDX-License-Identifier: Apache-2.0 */

import { msg } from './messages.js';
/**
 * mdf4.js — MDF 4 measurement files (.mf4) read, and small ones written for round-trip tests (0.12 EC.21). DOM-free, no imports.
 * Our own reader and writer from public descriptions of the format (ASAM MDF 4.x: the block layout as documented in the standard's
 * public overview pages and in openly published format guides). We do not hold the standard itself, so the layout is NOT CHECKED
 * AGAINST THE STANDARD'S TEXT, and it was TESTED ONLY AGAINST FILES FROM OUR OWN WRITER: no file written by another program was at
 * hand. No other reader's code was read.
 *
 * The file: a 64-byte identification block ("MDF     ", version text, version number at byte 28), then blocks. Every block starts
 * on a multiple of 8 with a 24-byte header: "##" + two letters, 4 reserved bytes, the block length, the number of links; then the
 * links (file offsets, 0 = none), then the block's data. Little-endian.
 *   HD header (first data group, start time) → DG data group (record-id size, the data block) → CG channel group (number of records,
 *   bytes per record) → CN channel (name, kind, data type, byte and bit position, bit count) → CC conversion; TX / MD texts;
 *   DT the records one after another; DL a list of DT blocks.
 * READ: sorted data groups (one channel group each, no record ids); DT blocks and DL lists of DT blocks; channels of fixed length
 *   (kind 0), master (2) and virtual master (3: value = record number); whole numbers 1–64 bits at any bit offset, little- or
 *   big-endian; floats of 32 and 64 bits; fixed-length text (Latin-1, UTF-8); conversions: none, linear (a + b·x), rational
 *   ((a·x² + b·x + c) / (d·x² + e·x + f)), table with interpolation, table without; units from the channel or its conversion.
 * NOT READ (the channel or group comes back with `unsupported` and a note): compressed data (DZ blocks and HL lists), unsorted
 *   groups (record ids), variable-length data (VLSD / SD blocks), channel arrays and structures (CA / composition), text-table and
 *   algebraic conversions (the raw value is given), invalidation bits (ignored), events, attachments, sample reduction, bus-logging
 *   layouts, unfinalised files (flagged, then read as far as the block lengths allow), and MDF 3 files.
 *
 *   readMdf4(bytes) → { version, program, startTimeNs, groups: [{ name, records, channels: [{ name, unit, master, data, raw?, conversion, unsupported? }] }], notes: [code] }
 *   writeMdf4({ program?, startTimeNs?, groups: [{ name?, channels: [{ name, unit?, master?, type: 'f64' | 'f32' | 'u8' | 'u16' | 'u32' | 'i16' | 'i32' | …, bigEndian?, linear?: [a, b], data }] }] }, { dataList: n }) → Uint8Array
 */
const dec = new TextDecoder(), latin = new TextDecoder('latin1'), enc = new TextEncoder();
const WTYPES = { u8: [0, 8], u16: [0, 16], u32: [0, 32], u64: [0, 64], i8: [2, 8], i16: [2, 16], i32: [2, 32], i64: [2, 64], f32: [4, 32], f64: [4, 64] };

export function readMdf4(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input), dv = new DataView(b.buffer, b.byteOffset, b.byteLength), notes = new Set();
  if (b.length < 64 + 24 || dec.decode(b.subarray(0, 3)) !== 'MDF') throw new Error(msg('ccbench.mdf4.not_mdf'));
  const verNo = dv.getUint16(28, true);
  if (verNo < 400) throw new Error(msg('ccbench.mdf4.version3'));
  if (/^UnFinMF/.test(dec.decode(b.subarray(0, 8)))) notes.add('unfinalised');
  const u64 = (at) => Number(dv.getBigUint64(at, true));
  const block = (at, want) => {
    if (!at) return null;
    if (at % 8 || at + 24 > b.length) throw new Error(msg('ccbench.mdf4.link_outside'));
    const id = dec.decode(b.subarray(at, at + 4)), len = u64(at + 8), nl = u64(at + 16);
    if (id.slice(0, 2) !== '##' || at + len > b.length || 24 + nl * 8 > len) throw new Error(msg('ccbench.mdf4.broken_block', { at }));
    if (want && id !== '##' + want) return { id: id.slice(2), wrong: true, at };
    const links = []; for (let i = 0; i < nl; i++) links.push(u64(at + 24 + 8 * i));
    return { id: id.slice(2), at, len, links, data: at + 24 + nl * 8, end: at + len };
  };
  const text = (at) => { const t = block(at); if (!t || (t.id !== 'TX' && t.id !== 'MD')) return ''; let s = dec.decode(b.subarray(t.data, t.end)); const z = s.indexOf('\0'); if (z >= 0) s = s.slice(0, z); if (t.id === 'MD') { const m = /<TX>([\s\S]*?)<\/TX>/.exec(s); s = m ? m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : ''; } return s; };
  const hd = block(64, 'HD');
  if (!hd || hd.wrong) throw new Error(msg('ccbench.mdf4.no_header'));
  const file = { version: dec.decode(b.subarray(8, 16)).trim(), versionNumber: verNo, program: dec.decode(b.subarray(16, 24)).replace(/\0/g, '').trim(), startTimeNs: dv.getBigUint64(hd.data, true).toString(), groups: [], notes: [] };
  /** The records of a data group as one run of bytes. */
  const dataOf = (at) => {
    const d = block(at);
    if (!d) return new Uint8Array(0);
    if (d.id === 'DT') return b.subarray(d.data, d.end);
    if (d.id === 'DL') { const parts = []; for (let l = d; l; l = block(l.links[0])) { if (l.id !== 'DL') break; for (const x of l.links.slice(1)) { const p = block(x); if (!p) continue; if (p.id !== 'DT') { notes.add(p.id === 'DZ' ? 'compressed' : 'data_block_' + p.id); return null; } parts.push(b.subarray(p.data, p.end)); } } const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; }
    notes.add(d.id === 'DZ' || d.id === 'HL' ? 'compressed' : 'data_block_' + d.id);
    return null;
  };
  const conversion = (at) => {
    const c = block(at, 'CC');
    if (!c || c.wrong) return { type: 'none', f: (x) => x, unit: '' };
    const type = dv.getUint8(c.data), nv = dv.getUint16(c.data + 6, true), v = []; for (let i = 0; i < nv; i++) v.push(dv.getFloat64(c.data + 24 + 8 * i, true));
    const unit = text(c.links[1]);
    if (type === 0) return { type: 'none', f: (x) => x, unit };
    if (type === 1 && nv === 2) return { type: 'linear', values: v, f: (x) => v[0] + v[1] * x, unit };
    if (type === 2 && nv === 6) return { type: 'rational', values: v, f: (x) => (v[0] * x * x + v[1] * x + v[2]) / (v[3] * x * x + v[4] * x + v[5]), unit };
    if ((type === 4 || type === 5) && nv >= 2 && nv % 2 === 0) {
      const xs = [], ys = []; for (let i = 0; i < nv; i += 2) { xs.push(v[i]); ys.push(v[i + 1]); }
      const interp = type === 4;
      return { type: interp ? msg('ccbench.mdf4.table_interpolated') : msg('ccbench.mdf4.table'), values: v, unit, f: (x) => { if (x <= xs[0]) return ys[0]; const n = xs.length; if (x >= xs[n - 1]) return ys[n - 1]; let i = 1; while (xs[i] < x) i++; if (xs[i] === x) return ys[i]; return interp ? ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]) : (x - xs[i - 1] > xs[i] - x ? ys[i] : ys[i - 1]); } };
    }
    notes.add('conversion_' + type);
    return { type: msg('ccbench.mdf4.not_applied', { type }), f: (x) => x, unit, unsupported: true };
  };
  for (let dg = block(hd.links[0], 'DG'); dg && !dg.wrong; dg = block(dg.links[0], 'DG')) {
    const recId = dv.getUint8(dg.data), cg = block(dg.links[1], 'CG');
    if (!cg || cg.wrong) continue;
    const g = { name: text(cg.links[2]), records: u64(cg.data + 8), channels: [] }, recBytes = dv.getUint32(cg.data + 24, true), invBytes = dv.getUint32(cg.data + 28, true), size = recBytes + invBytes;
    file.groups.push(g);
    if (recId || cg.links[0]) { notes.add('unsorted'); g.unsupported = 'unsorted'; continue; }
    if (invBytes) notes.add('invalidation_bits_ignored');
    const raw = dataOf(dg.links[2]);
    if (raw === null) { g.unsupported = 'data'; }
    const n = raw ? Math.min(g.records, size ? Math.floor(raw.length / size) : 0) : 0;
    if (raw && n < g.records) notes.add('fewer_records_than_stated');
    const rv = raw ? new DataView(raw.buffer, raw.byteOffset, raw.byteLength) : null;
    for (let cn = block(cg.links[1], 'CN'); cn && !cn.wrong; cn = block(cn.links[0], 'CN')) {
      const d = cn.data, kind = dv.getUint8(d), dtype = dv.getUint8(d + 2), bitOff = dv.getUint8(d + 3), byteOff = dv.getUint32(d + 4, true), bits = dv.getUint32(d + 8, true), cc = conversion(cn.links[4]);
      const ch = { name: text(cn.links[2]), unit: text(cn.links[6]) || cc.unit, master: kind === 2 || kind === 3, data: [], conversion: cc.type };
      g.channels.push(ch);
      if (cn.links[1]) { notes.add('composition'); ch.unsupported = 'composition'; continue; }
      if (kind === 3) { for (let i = 0; i < n; i++) ch.data.push(cc.f(i)); continue; }
      if (kind !== 0 && kind !== 2) { notes.add('channel_kind_' + kind); ch.unsupported = msg('ccbench.mdf4.channel_kind', { kind }); continue; }
      if (!rv) { ch.unsupported = 'data'; continue; }
      const be = dtype === 1 || dtype === 3 || dtype === 5, nb = Math.ceil((bitOff + bits) / 8);
      if (byteOff + nb > recBytes) { notes.add('channel_outside_record'); ch.unsupported = msg('ccbench.mdf4.outside_record'); continue; }
      let get;
      if (dtype === 4 || dtype === 5) { if (bitOff || (bits !== 32 && bits !== 64)) { ch.unsupported = msg('ccbench.mdf4.float_bits', { bits }); notes.add('float_bits'); continue; } get = (p) => (bits === 32 ? rv.getFloat32(p, !be) : rv.getFloat64(p, !be)); }
      else if (dtype <= 3) {
        if (bits < 1 || bits > 64) { ch.unsupported = bits + ' bits'; continue; }
        const signed = dtype >= 2;
        get = (p) => { let v = 0n; for (let k = 0; k < nb; k++) v |= BigInt(raw[p + (be ? nb - 1 - k : k)]) << BigInt(8 * k); v = (v >> BigInt(bitOff)) & ((1n << BigInt(bits)) - 1n); return Number(signed ? BigInt.asIntN(bits, v) : v); };
      } else if (dtype === 6 || dtype === 7) { const len = bits >> 3; get = (p) => { let s = (dtype === 6 ? latin : dec).decode(raw.subarray(p, p + len)); const z = s.indexOf('\0'); return z >= 0 ? s.slice(0, z) : s; }; ch.text = true; }
      else { notes.add('data_type_' + dtype); ch.unsupported = msg('ccbench.mdf4.data_type', { type: dtype }); continue; }
      for (let i = 0; i < n; i++) { const v = get(i * size + byteOff); ch.data.push(ch.text ? v : cc.f(v)); }
      if (cc.unsupported) ch.unsupported = 'conversion';
    }
  }
  file.notes = [...notes];
  return file;
}

// ---------------------------------------------------------------- writer (small files, for round trips and samples)
export function writeMdf4({ program = 'CadCraft', startTimeNs = 0n, groups = [] }, { dataList = 0 } = {}) {
  const chunks = [];
  let size = 64;
  /** Reserve a block: returns its offset; fill(links, data) is called at the end, when every offset is known. */
  const blocks = [];
  const add = (id, nLinks, dataLen) => { const at = size, len = 24 + 8 * nLinks + dataLen; size += Math.ceil(len / 8) * 8; const bl = { id, at, len, links: new Array(nLinks).fill(0), data: new Uint8Array(dataLen) }; blocks.push(bl); return bl; };
  const tx = (s) => { const u = enc.encode(String(s) + '\0'); const bl = add('TX', 0, u.length); bl.data.set(u); return bl.at; };
  const hd = add('HD', 6, 8 + 2 + 2 + 4 + 8 + 8);
  new DataView(hd.data.buffer).setBigUint64(0, BigInt(startTimeNs), true);
  const fh = add('FH', 2, 16), md = enc.encode('<FHcomment><TX>written for a round-trip test</TX><tool_id>CadCraft</tool_id><tool_vendor>CadCraft</tool_vendor><tool_version>0.12</tool_version></FHcomment>\0'), mdb = add('MD', 0, md.length);
  mdb.data.set(md); fh.links[1] = mdb.at; hd.links[1] = fh.at;
  let prevDg = null;
  for (const g of groups) {
    const n = g.channels.length ? g.channels[0].data.length : 0;
    if (g.channels.some((c) => c.data.length !== n)) throw new Error('writeMdf4: the channels of a group must have the same length') /* i18n-ignore: developer assertion in the test-file writer */;
    const dg = add('DG', 4, 8), cg = add('CG', 6, 32);
    if (prevDg) prevDg.links[0] = dg.at; else hd.links[0] = dg.at;
    prevDg = dg; dg.links[1] = cg.at;
    if (g.name) cg.links[2] = tx(g.name);
    let off = 0, prevCn = null;
    const lay = [];
    for (const c of g.channels) {
      const [dtype, bits] = WTYPES[c.type] || [], cn = add('CN', 8, 4 + 4 + 4 + 4 + 4 + 4 + 48), v = new DataView(cn.data.buffer);
      if (bits === undefined) throw new Error('writeMdf4: cannot write type ' + c.type) /* i18n-ignore: developer assertion in the test-file writer */;
      if (prevCn) prevCn.links[0] = cn.at; else cg.links[1] = cn.at;
      prevCn = cn; cn.links[2] = tx(c.name);
      if (c.unit) cn.links[6] = tx(c.unit);
      v.setUint8(0, c.master ? 2 : 0); v.setUint8(1, c.master ? 1 : 0); v.setUint8(2, dtype + (c.bigEndian ? 1 : 0)); v.setUint8(3, 0); v.setUint32(4, off, true); v.setUint32(8, bits, true);
      if (c.linear) { const cc = add('CC', 4, 24 + 16), w = new DataView(cc.data.buffer); w.setUint8(0, 1); w.setUint16(4, 0, true); w.setUint16(6, 2, true); w.setFloat64(24, c.linear[0], true); w.setFloat64(32, c.linear[1], true); cn.links[4] = cc.at; }
      lay.push({ c, off, bits, dtype }); off += bits / 8;
    }
    const cv = new DataView(cg.data.buffer); cv.setBigUint64(8, BigInt(n), true); cv.setUint32(24, off, true);
    const rec = new Uint8Array(n * off), rv = new DataView(rec.buffer);
    for (const { c, off: o, bits, dtype } of lay) for (let i = 0; i < n; i++) {
      const p = i * off + o, le = !c.bigEndian, raw = c.linear ? (c.data[i] - c.linear[0]) / c.linear[1] : c.data[i];
      if (dtype === 4) { if (bits === 32) rv.setFloat32(p, raw, le); else rv.setFloat64(p, raw, le); }
      else if (bits === 64) { if (dtype === 2) rv.setBigInt64(p, BigInt(Math.round(raw)), le); else rv.setBigUint64(p, BigInt(Math.round(raw)), le); }
      else { const x = Math.round(raw); if (bits === 8) rv.setUint8(p, x & 255); else if (bits === 16) rv.setUint16(p, x & 0xffff, le); else rv.setUint32(p, x >>> 0, le); }
    }
    if (dataList > 1 && n >= dataList) {
      // a list of DT blocks with unequal lengths: offsets listed
      const per = Math.ceil(n / dataList), dl = add('DL', 1 + dataList, 8 + 8 * dataList), lv = new DataView(dl.data.buffer);
      lv.setUint8(0, 0); lv.setUint32(4, dataList, true);
      for (let k = 0; k < dataList; k++) { const a = Math.min(n, k * per) * off, e = Math.min(n, (k + 1) * per) * off, dt = add('DT', 0, e - a); dt.data.set(rec.subarray(a, e)); dl.links[1 + k] = dt.at; lv.setBigUint64(8 + 8 * k, BigInt(a), true); }
      dg.links[2] = dl.at;
    } else { const dt = add('DT', 0, rec.length); dt.data.set(rec); dg.links[2] = dt.at; }
  }
  const out = new Uint8Array(size), ov = new DataView(out.buffer);
  out.set(enc.encode('MDF     4.10    ' + program.padEnd(8).slice(0, 8)), 0); ov.setUint16(28, 410, true);
  for (const bl of blocks) {
    out.set(enc.encode('##' + bl.id), bl.at); ov.setBigUint64(bl.at + 8, BigInt(bl.len), true); ov.setBigUint64(bl.at + 16, BigInt(bl.links.length), true);
    bl.links.forEach((l, i) => ov.setBigUint64(bl.at + 24 + 8 * i, BigInt(l), true));
    out.set(bl.data, bl.at + 24 + 8 * bl.links.length);
  }
  void chunks;
  return out;
}
