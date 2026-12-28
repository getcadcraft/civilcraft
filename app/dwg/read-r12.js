/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-r12.js — readR12(bytes) → Model, for the DWG files of AutoCAD R10 / R11 / R12 (version strings AC1006 and AC1009).
 * cc-dwg (Apache-2.0). CLEAN ROOM: the ODA "Open Design Specification for .dwg files" v5.4.1 does not describe these
 * versions, so the layout here comes from the bytes of the files themselves, read against the ODA File Converter's DXF of
 * the same file (a black box) and the DXF reference's names and group codes. Nothing of any other program's source was
 * read. The findings are written up in docs/DWG-R12-LAYOUT.md (every "found by experiment" fact, with the files it was
 * checked on). Whatever this reader cannot place is counted in report.unknown / report.notes, never guessed.
 *
 *   readR12(bytes, opts) → Model (model.js)
 *
 * Layout, short (all numbers little-endian; "ent" = an entity record):
 *   0x00  6-byte version, 0x14 address of the main entity area, 0x18 its end, 0x1C address of the block entity area, 0x24 its end
 *   0x2C  the table descriptors (10 bytes: record size, count, flags, address) of BLOCK, LAYER, STYLE, LTYPE, VIEW; the
 *         other tables (UCS, VPORT, APPID, DIMSTYLE, VX) are described by a copy of the header at the end of the file
 *   0x5E  the header variables (INSBASE, EXTMIN, …: fixed offsets, see HEADER below)
 *   main entities (model space, then the paper space ones flagged 0x40/A&4), table records, the block area (BLOCK … ENDBLK per block).
 *   ent   type(1) flags(1) size(2, the whole record) layer(2) mode(2) [color(1)] [linetype(2)] [A(1) [EED size(2) EED]] [handle]
 *         [paper(2)] data… crc(2)
 */

import { newModel, handleHex } from './model.js';
import { msg } from './messages.js';
import { codepageDecoder } from './bits-read.js';
import { UnsupportedDwg } from './container-util.js';

export const R12_VERSIONS = { AC1006: 'R10', AC1009: 'R12' };

const dvOf = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

// ---------------------------------------------------------------------------------------------- byte cursor
class Cur {
  constructor(b, p, end, decode) { this.b = b; this.d = dvOf(b); this.p = p; this.end = end; this.decode = decode; }
  u8() { if (this.p + 1 > this.end) throw new RangeError('past end'); return this.b[this.p++]; }
  u16() { if (this.p + 2 > this.end) throw new RangeError('past end'); const v = this.d.getUint16(this.p, true); this.p += 2; return v; }
  i16() { if (this.p + 2 > this.end) throw new RangeError('past end'); const v = this.d.getInt16(this.p, true); this.p += 2; return v; }
  u32() { if (this.p + 4 > this.end) throw new RangeError('past end'); const v = this.d.getUint32(this.p, true); this.p += 4; return v; }
  f64() { if (this.p + 8 > this.end) throw new RangeError('past end'); const v = this.d.getFloat64(this.p, true); this.p += 8; return v; }
  pt2() { const x = this.f64(), y = this.f64(); return { x, y, z: 0 }; }
  pt3() { const x = this.f64(), y = this.f64(), z = this.f64(); return { x, y, z }; }
  bytes(n) { if (this.p + n > this.end) throw new RangeError('past end'); const v = this.b.subarray(this.p, this.p + n); this.p += n; return v; }
  /** A string stored as a short length and the characters. */
  str() { const n = this.u16(); return this.decode(this.bytes(n)); }
}

/** A fixed-width, NUL-padded name field. */
function nameField(b, at, n, decode) {
  let e = at;
  while (e < at + n && b[e]) e++;
  return decode(b.subarray(at, e));
}

// ---------------------------------------------------------------------------------------------- header variables
// Offsets from the start of the file, found by experiment (docs/DWG-R12-LAYOUT.md § Header variables); the doubles and
// shorts are checked against the ODA File Converter's DXF of the public R12 / R10 files.
const HEADER_AC1009 = null;   // filled by readHeader (offsets are relative to the variable area: see below)

// ---------------------------------------------------------------------------------------------- the reader
export function readR12(bytes, opts = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
  const version = String.fromCharCode(...bytes.subarray(0, 6));
  if (!R12_VERSIONS[version]) throw new UnsupportedDwg(msg('ccdwg.open.version', { version }));
  const model = newModel(version);
  const rep = model.report, notes = rep.notes;
  const cp = codepageDecoder(30);   // ANSI_1252 (the code page is a header variable; see readHeader)
  const v9 = version === 'AC1009';
  const ctx = { stat: opts.r12Stat, v9, crcLen: v9 ? 2 : 0, b: bytes, d: dvOf(bytes), decode: cp.decode, notes, version, anomalies: {}, eedUnknown: 0 };
  const anomaly = (k) => { ctx.anomalies[k] = (ctx.anomalies[k] || 0) + 1; };
  ctx.anomaly = anomaly;
  model.codepage = cp.name;
  if (bytes.length < 0x80) throw new UnsupportedDwg(msg('ccdwg.open.too_short', { n: bytes.length }));

  const d = ctx.d;
  const entStart = d.getUint32(0x14, true), entEnd = d.getUint32(0x18, true);
  const blkStart = d.getUint32(0x1C, true), blkEndAt = d.getUint32(0x24, true);
  // Many real R12 files leave the block area's end (0x24) at 0. The long at 0x20 is the size of its records (low 30 bits; in the
  // files that have both, start + size is 0x24, less the 32 bytes of padding in R12), so the end is worked out from that.
  const blkSize = d.getUint32(0x20, true) & 0x3FFFFFFF;
  const noEnd = blkEndAt === 0 && blkStart + blkSize <= bytes.length;
  const blkEnd = noEnd ? blkStart + blkSize : blkEndAt;
  if (blkEndAt === 0 && !noEnd) anomaly('no end of the block area');
  if (!(entStart >= 0x5E && entStart <= entEnd && entEnd <= bytes.length && blkStart >= entEnd && blkEnd <= bytes.length)) {
    throw new Error(msg('ccdwg.open.r12_header'));
  }

  // ---- table descriptors: the five in the first header, the rest in the copy at the end
  const tables = readTableDescriptors(ctx, blkEnd, entStart, entEnd, blkStart, blkEndAt);
  const T = model.tables;

  // ---- LAYER, LTYPE, STYLE (names, then everything that refers to them)
  const rec = (t, i) => { const q = tables[t]; return q.addr + i * q.size; };
  const each = (t, fn) => { const q = tables[t]; if (!q) return; for (let i = 0; i < q.count; i++) { const at = q.addr + i * q.size; if (at + q.size > bytes.length) { anomaly('table ' + t + ' past end'); break; } fn(at, i, q.size); } };
  const hexOf = (n) => handleHex(n);
  let nextHandle = 1;   // handles of the table records and of entities that carry none (kept unique, hex)
  const newHandle = () => hexOf(nextHandle++);

  const ltypeNames = [];   // index → name
  each('LTYPE', (at, i) => {
    const flag = bytes[at];
    const name = nameField(bytes, at + 1, 32, ctx.decode);
    const o9 = ctx.v9 ? 2 : 0;
    const desc = nameField(bytes, at + 33 + o9, 48, ctx.decode);
    const c = new Cur(bytes, at + 81 + o9, at + 81 + o9 + 10 + 8 * 12, ctx.decode);
    const align = c.u8(), n = c.u8(), total = c.f64();
    const elements = [];
    for (let k = 0; k < Math.min(n, 12); k++) elements.push({ length: c.f64() });
    ltypeNames.push(name);
    T.linetypes.push({ handle: newHandle(), name, flags: flag & 0x70 ? (flag & 16 ? 16 : 0) : 0, description: desc, patternLength: total, alignment: align, elements });
  });
  const ltHandle = new Map(T.linetypes.map((l) => [l.name.toUpperCase(), l.handle]));
  const layerNames = [];
  each('LAYER', (at, i) => {
    const flag = bytes[at];
    const name = nameField(bytes, at + 1, 32, ctx.decode);
    const o9 = ctx.v9 ? 2 : 0;
    const color = ctx.d.getInt16(at + 33 + o9, true), lt = ctx.d.getUint16(at + 35 + o9, true);
    layerNames.push(name);
    const ltName = ltypeNames[lt];
    T.layers.push({
      handle: newHandle(), name, flags: (flag & 1 ? 1 : 0) | (flag & 4 ? 4 : 0) | (flag & 16 ? 16 : 0) | (flag & 64 ? 64 : 0),
      color: { index: Math.abs(color) || 7 }, linetype: ltName ? ltHandle.get(ltName.toUpperCase()) : undefined, linetypeName: ltName,
      lineweight: -3, plot: true, off: color < 0, frozen: !!(flag & 1), locked: !!(flag & 4), frozenInNewViewports: false,
    });
  });
  const styleNames = [];
  each('STYLE', (at, i, size) => {
    const flag = bytes[at];
    const name = nameField(bytes, at + 1, 32, ctx.decode);
    const c = new Cur(bytes, at + 33 + (ctx.v9 ? 2 : 0), at + size, ctx.decode);
    const height = c.f64(), width = c.f64(), oblique = c.f64(), gen = c.u8(), last = c.f64();
    const font = nameField(bytes, c.p, 64, ctx.decode), big = nameField(bytes, c.p + 64, 64, ctx.decode);
    styleNames.push(name);
    T.styles.push({
      handle: newHandle(), name, flags: (flag & 1 ? 1 : 0) | (flag & 4 ? 4 : 0) | (flag & 16 ? 16 : 0) | (flag & 64 ? 64 : 0),
      height, widthFactor: width, oblique, generation: gen, lastHeight: last, font, bigFont: big, shapeFile: !!(flag & 1),
    });
  });
  const appNames = [];
  each('APPID', (at) => {
    const flag = bytes[at];
    const name = nameField(bytes, at + 1, 32, ctx.decode);
    appNames.push(name);
    T.appids.push({ handle: newHandle(), name, flags: (flag & 16 ? 16 : 0) | (flag & 64 ? 64 : 0) });
  });
  each('UCS', (at, i, size) => {
    const name = nameField(bytes, at + 1, 32, ctx.decode);
    const c = new Cur(bytes, at + 33 + (ctx.v9 ? 2 : 0), at + size, ctx.decode);
    T.ucs.push({ handle: newHandle(), name, flags: bytes[at] & 80, origin: c.pt3(), xAxis: c.pt3(), yAxis: c.pt3() });
  });
  each('VIEW', (at, i, size) => {
    const name = nameField(bytes, at + 1, 32, ctx.decode);
    T.views.push({ handle: newHandle(), name, flags: bytes[at] & 80 });
  });
  each('VPORT', (at, i, size) => {
    const name = nameField(bytes, at + 1, 32, ctx.decode);
    T.vports.push({ handle: newHandle(), name, flags: bytes[at] & 80 });
  });
  each('DIMSTYLE', (at) => {
    const name = nameField(bytes, at + 1, 32, ctx.decode);
    T.dimstyles.push({ handle: newHandle(), name, flags: bytes[at] & 80, vars: {} });
  });

  // ---- header variables
  model.header = readHeader(ctx, entStart, styleNames, layerNames, ltypeNames);
  model.header.ACADVER = version;
  model.header.DWGCODEPAGE = cp.name;

  // ---- block table: names, and where each block's BLOCK … ENDBLK sit in the block area
  const blocks = [];
  each('BLOCK', (at) => {
    const flag = bytes[at];
    const addr = d.getUint32(at + 33 + (ctx.v9 ? 2 : 0), true) & 0x00FFFFFF;
    blocks.push({ flag, addr, nameFromTable: nameField(bytes, at + 1, 32, ctx.decode) });
  });

  const ctxE = { ...ctx, layerNames, ltypeNames, styleNames, appNames, blocks, T, newHandle, model };
  // ---- entities
  const main = walkEntities(ctxE, entStart, entEnd);
  const blk = walkEntities(ctxE, blkStart, v9 && !noEnd ? blkEnd - 0x20 : Math.max(blkStart, blkEnd));
  const out = assemble(ctxE, main, blk);
  model.blocks = out.blocks;
  T.blockRecords = out.records;
  rep.counts = out.counts;
  rep.unknown = out.unknown;
  for (const [k, n] of Object.entries(ctx.anomalies)) notes.push(msg('ccdwg.read.r12_anomaly', { n, what: k }));
  rep.r12 = { version, anomalies: ctx.anomalies, entities: main.list.length + blk.list.length };
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  rep.ms = Math.round(t1 - t0);
  rep.objects = main.list.length + blk.list.length;
  return model;
}

// ---------------------------------------------------------------------------------------------- tables
const TABLE_IDS = { 1: 'BLOCK', 2: 'LAYER', 3: 'STYLE', 5: 'LTYPE', 6: 'VIEW', 7: 'UCS', 8: 'VPORT', 9: 'APPID', 10: 'DIMSTYLE', 11: 'VX' };
function readTableDescriptors(ctx, blkEnd, entStart, entEnd, blkStart, blkEndAt = blkEnd) {
  const { b, d } = ctx;
  const out = {};
  // the first header: BLOCK, LAYER, STYLE, LTYPE, VIEW (10 bytes each: size, count, flags, address)
  const first = ['BLOCK', 'LAYER', 'STYLE', 'LTYPE', 'VIEW'];
  first.forEach((n, i) => {
    const p = 0x2C + i * 10;
    out[n] = { size: d.getUint16(p, true), count: d.getUint16(p + 2, true), addr: d.getUint32(p + 6, true) };
  });
  // the copy at the end of the file: the same four longs, ten zero bytes, a count and (id, size, count, address) entries
  let q = -1;
  for (let p = blkEnd; p + 16 <= b.length; p++) {
    if (d.getUint32(p, true) === entStart && d.getUint32(p + 4, true) === entEnd && d.getUint32(p + 8, true) === blkStart && [blkEndAt, blkEnd, blkEnd + 0x20].includes(d.getUint32(p + 12, true))) { q = p; break; }   // + 0x20: a worked-out end has not R12's padding in it
  }
  if (q >= 0) {
    const n = d.getUint16(q + 26, true);
    for (let i = 0; i < n && q + 28 + (i + 1) * 10 <= b.length; i++) {
      const p = q + 28 + i * 10;
      const name = TABLE_IDS[d.getUint16(p, true)];
      if (!name) { ctx.anomaly('table id ' + d.getUint16(p, true)); continue; }
      out[name] = { size: d.getUint16(p + 2, true), count: d.getUint16(p + 4, true), addr: d.getUint32(p + 6, true) };
    }
  } else if (ctx.v9) ctx.anomaly('no table list at the end');
  for (const n of ['UCS', 'VPORT', 'APPID', 'DIMSTYLE', 'VX']) if (!out[n]) out[n] = { size: 0, count: 0, addr: 0 };
  for (const [n, t] of Object.entries(out)) {
    if (t.count && (t.addr < 0x5E || t.addr + t.size * t.count > b.length)) { ctx.anomaly('table ' + n + ' outside the file'); t.count = 0; }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- header variables
function readHeader(ctx, entStart, styleNames, layerNames, ltypeNames) {
  const { d } = ctx;
  const H = {};
  const lim = entStart;
  const f64 = (at) => (at + 8 <= lim ? d.getFloat64(at, true) : undefined);
  const i16 = (at) => (at + 2 <= lim ? d.getInt16(at, true) : undefined);
  const u8 = (at) => (at + 1 <= lim ? ctx.b[at] : undefined);
  const pt = (at) => ({ x: d.getFloat64(at, true), y: d.getFloat64(at + 8, true), z: d.getFloat64(at + 16, true) });
  const p2 = (at) => ({ x: d.getFloat64(at, true), y: d.getFloat64(at + 8, true) });
  if (lim >= 0xC8) { H.INSBASE = pt(0x5E); H.EXTMIN = pt(0x78); H.EXTMAX = pt(0x90); H.LIMMIN = p2(0xA8); H.LIMMAX = p2(0xB8); }
  const set = (name, v) => { if (v !== undefined && Number.isFinite(v)) H[name] = v; };
  // Offsets (from the start of the file) found by experiment: each value was located at one offset in all five public R12 / R10 files
  // against the ODA File Converter's DXF (docs/DWG-R12-LAYOUT.md § Header variables); the byte variables were checked the same way.
  for (const [n, at] of [['ORTHOMODE', 0x128], ['REGENMODE', 0x12A], ['FILLMODE', 0x12C], ['QTEXTMODE', 0x12E], ['LUNITS', 0x164], ['LUPREC', 0x166],
    ['AUNITS', 0x18A], ['AUPREC', 0x18C], ['USERI1', 0x36F], ['USERI2', 0x371], ['SPLINESEGS', 0x3D5], ['MAXACTVP', 0x6A9]]) set(n, i16(at));
  for (const [n, at] of [['LTSCALE', 0x132], ['TEXTSIZE', 0x13A], ['TRACEWID', 0x142], ['SKETCHINC', 0x17A], ['FILLETRAD', 0x182],
    ['DIMSCALE', 0x1A3], ['DIMASZ', 0x1AB], ['DIMEXO', 0x1B3], ['DIMDLI', 0x1BB], ['DIMEXE', 0x1C3], ['DIMTP', 0x1CB], ['DIMTM', 0x1D3],
    ['DIMTXT', 0x1DB], ['DIMCEN', 0x1E3], ['DIMTSZ', 0x1EB], ['DIMALTF', 0x3C5], ['USERR1', 0x379], ['PEXTMIN_X', 0x637], ['PEXTMAX_X', 0x64F]]) set(n, f64(at));
  for (const [n, at] of [['DIMTOL', 0x1F3], ['DIMLIM', 0x1F4], ['DIMTIH', 0x1F5], ['DIMTOH', 0x1F6], ['DIMSE1', 0x1F7], ['DIMSE2', 0x1F8], ['DIMTAD', 0x1F9]]) set(n, u8(at));
  if (H.PEXTMIN_X !== undefined) { delete H.PEXTMIN_X; delete H.PEXTMAX_X; }
  return H;
}

// ---------------------------------------------------------------------------------------------- entities
/** Types where flag 0x04 means "2D: no z" instead of "an elevation follows". */
const FLAT_IS_4 = new Set([1, 2, 22]);
/** Types whose mode bit 1 is not an extrusion. */
const B1_OTHER = new Set([7, 15, 16, 4, 14, 19, 20, 23, 24, 22, 12, 13, 17]);
const TYPE_NAMES = {
  1: 'LINE', 2: 'POINT', 3: 'CIRCLE', 4: 'SHAPE', 7: 'TEXT', 8: 'ARC', 9: 'TRACE', 11: 'SOLID', 12: 'BLOCK', 13: 'ENDBLK',
  14: 'INSERT', 15: 'ATTDEF', 16: 'ATTRIB', 17: 'SEQEND', 19: 'POLYLINE', 20: 'VERTEX', 21: 'LINE', 22: '3DFACE', 23: 'DIMENSION', 24: 'VIEWPORT',
};

/** Walk the records from `from` to `to`: [{ at, type, flags, size }] in file order. */
function walkEntities(ctx, from, to) {
  const { b, d } = ctx;
  const list = [];
  let p = from;
  while (p + 4 <= to) {
    const type = b[p], flags = b[p + 1], size = d.getUint16(p + 2, true);
    if (size < 8 || p + size > to || !type) { ctx.anomaly('record frame at the end of an area'); break; }
    list.push({ at: p, type, flags, size });
    p += size;
  }
  if (p !== to) ctx.anomaly('area not walked to its end');
  return { list, end: p };
}

// ---------------------------------------------------------------------------------------------- EED
const EED_POINT = new Set([10, 11, 12, 13]);
/** Extended entity data: [1][appid short] then items (type byte + value). → [{ app, items:[[code, value]] }] */
function readEed(ctx, c, end) {
  const groups = [];
  let g = null;
  try {
    while (c.p < end) {
      const t = c.u8();
      if (t === 1) { const idx = c.u16(); g = { app: ctx.appNames[idx] ?? ('APP' + idx), items: [] }; groups.push(g); continue; }
      if (!g) { ctx.anomaly('eed before an application'); break; }
      if (t === 0) { const n = c.u8(); g.items.push([1000, ctx.decode(c.bytes(n))]); }
      else if (t === 2) g.items.push([1002, c.u8() ? '}' : '{']);
      else if (t === 3) g.items.push([1003, c.u16()]);   // layer, by index: kept as the number
      else if (t === 4) { const n = c.u8(); g.items.push([1004, Array.from(c.bytes(n)).map((x) => x.toString(16).padStart(2, '0')).join('')]); }
      else if (t === 5) g.items.push([1005, Array.from(c.bytes(8)).map((x) => x.toString(16).padStart(2, '0')).join('')]);
      else if (EED_POINT.has(t)) g.items.push([1000 + t, c.pt3()]);
      else if (t === 40 || t === 41 || t === 42) g.items.push([1000 + t, c.f64()]);
      else if (t === 70) g.items.push([1070, c.i16()]);
      else if (t === 71) { const v = c.u32(); g.items.push([1071, v | 0]); }
      else { ctx.anomaly('eed item type ' + t); break; }
    }
  } catch { ctx.anomaly('eed cut short'); }
  return groups;
}
const eedToX = (groups) => {
  if (!groups.length) return undefined;
  const x = {};
  for (const g of groups) (x[g.app] ||= []).push(...g.items);
  return x;
};
function mview(items) {
  const k = items.findIndex((g) => g[0] === 1000 && g[1] === 'MVIEW');
  if (k < 0) return {};
  const v = items.slice(k + 3).map((g) => g[1]);
  const pt = (p) => (p && typeof p === 'object' ? p : { x: 0, y: 0, z: 0 });
  return {
    viewTarget: pt(v[0]), viewDirection: pt(v[1]), twist: v[2], viewHeight: v[3], viewCenter: { x: v[4], y: v[5] },
    lensLength: v[6], frontClip: v[7], backClip: v[8], viewMode: v[9], circleZoom: v[10], snapAngle: v[17],
    snapBase: { x: v[18], y: v[19] }, snapSpacing: { x: v[20], y: v[21] }, gridSpacing: { x: v[22], y: v[23] },
  };
}

// ---------------------------------------------------------------------------------------------- one record
/**
 * Decode one record into { type, fields, sub } (fields = the Model's entity fields). Common part:
 *   layer(2) mode(2) [color(1) if flags&1] [linetype(2) if flags&2] [A(1) if flags&0x40: A&2 → EED size(2) + EED; A&4 → paper space]
 *   [handle: length(1) + big-endian bytes, if flags&0x20] [paper(2) if A&4]
 */
function decodeRecord(ctx, r) {
  const { b } = ctx;
  const c = new Cur(b, r.at + 4, r.at + r.size - ctx.crcLen, ctx.decode);
  const f = r.flags;
  const e = { typeNum: r.type, at: r.at };
  e.layerIdx = c.u16();
  const B = c.u16();
  e.mode = B;
  let A = 0;
  if (f & 0x40) {
    A = c.u8();
    if (A & 2) { const n = c.u16(); const eed = readEed(ctx, new Cur(b, c.p, c.p + n, ctx.decode), c.p + n); c.p += n; e.xdata = eedToX(eed); }
  }
  if (f & 1) e.colorByte = c.u8();
  if (f & 2) e.ltypeIdx = ctx.v9 ? c.u16() : c.u8();   // R10: one byte (0xFF = by block)
  // flag 0x04 on everything but LINE / POINT / VERTEX: an elevation (one double) comes first; 0x08: thickness; 0x10: extrusion (found by experiment on size)
  if ((f & 4) && !FLAT_IS_4.has(r.type)) e.elevation = c.f64();
  if (f & 8) e.thickness = c.f64();
  if (f & 0x10) e.extrusion = c.pt3();
  if (f & 0x20) { const n = c.u8(); let h = 0; for (let i = 0; i < n; i++) h = h * 256 + c.u8(); e.handleNum = h; }
  if (A & 4) { e.paper = true; e.paperShort = c.u16(); }
  if (A & ~6) ctx.anomaly('A bits ' + (A & ~6).toString(16));
  // found by experiment: a BLOCK record without a name or path (mode 0) is x, y and nothing else (no check word)
  if (r.type === 12 && !(B & 6) && ctx.crcLen) c.end = r.at + r.size;
  if (ctx.stat) ctx.stat(r.type, f, B, A, c.end - c.p);   // test hook: the bytes the type's own data has to fill
  decodeBody(ctx, r, c, e, f, B);
  if (c.p !== c.end) ctx.anomaly('layout ' + r.type + ':' + f.toString(16) + ':' + B.toString(16) + ' ' + (c.p - c.end));
  return e;
}

function decodeBody(ctx, r, c, e, f, B) {
  const t = r.type;
  const th = () => {};
  const ex = () => { if (B & 1 && !B1_OTHER.has(t)) e.extrusion = c.pt3(); };
  try {
    switch (t) {
      case 1: {   // LINE
        e.type = 'LINE';
        if (f & 4) { e.start = c.pt2(); e.end = c.pt2(); } else { e.start = c.pt3(); e.end = c.pt3(); }
        th(); ex(); break;
      }
      case 21: {  // 3D LINE
        e.type = 'LINE';
        e.start = c.pt3(); e.end = c.pt3(); th(); ex(); break;
      }
      case 2: {   // POINT
        e.type = 'POINT';
        e.position = f & 4 ? c.pt2() : c.pt3();
        th(); ex();
        if (B & 2) e.xAxisAngle = c.f64();
        break;
      }
      case 3: { e.type = 'CIRCLE'; e.center = c.pt2(); e.radius = c.f64(); th(); ex(); break; }
      case 8: { e.type = 'ARC'; e.center = c.pt2(); e.radius = c.f64(); e.startAngle = c.f64(); e.endAngle = c.f64(); th(); ex(); break; }
      case 9: case 11: {   // TRACE, SOLID
        e.type = t === 9 ? 'TRACE' : 'SOLID';
        e.points = [c.pt2(), c.pt2(), c.pt2(), c.pt2()];
        th(); ex(); break;
      }
      case 22: {  // 3DFACE
        e.type = '3DFACE';
        e.points = f & 4 ? [c.pt2(), c.pt2(), c.pt2(), c.pt2()] : [c.pt3(), c.pt3(), c.pt3(), c.pt3()];
        e.invisibleEdges = B & 1 ? c.u16() : 0;
        break;
      }
      case 7: case 15: case 16: {   // TEXT, ATTDEF, ATTRIB
        e.type = t === 7 ? 'TEXT' : t === 15 ? 'ATTDEF' : 'ATTRIB';
        e.insert = c.pt2(); e.height = c.f64();
        e.value = c.str();
        if (t === 15) e.prompt = c.str();
        if (t !== 7) e.tag = c.str();
        if (B & 1) e.rotation = c.f64();
        if (B & 2) e.widthFactor = c.f64();
        if (B & 4) e.oblique = c.f64();
        if (B & 8) e.styleIdx = c.u8();
        if (B & 0x10) e.generation = c.u8();
        if (B & 0x80) { if (t === 7) e.extrusion = c.pt3(); else e.attFlags = c.u8(); }   // TEXT: 0x80 is an extrusion (24 bytes); ATTDEF / ATTRIB: a flags byte
        if (B & 0x40) {
          // DXF 72 is 0 to 5. Real files also hold records with any other byte here and a meaningless point after it (never
          // cleared memory): both are dropped, so the text stands at its insertion point.
          const just = c.u8(), align = c.pt2();
          if (just <= 5 && Math.abs(align.x) < 1e20 && Math.abs(align.y) < 1e20) { e.justByte = just; e.align = align; }
        }
        if (B & 0x100 && t !== 7) e.extrusion = c.pt3();
        th(); ex();
        break;
      }
      case 4: {   // SHAPE
        e.type = 'SHAPE'; e.insert = c.pt2(); e.size = c.f64(); e.shapeNumber = c.u16();
        if (B & 1) e.rotation = c.f64();
        if (B & 2) e.widthFactor = c.f64();
        if (B & 4) e.oblique = c.f64();
        th(); ex(); break;
      }
      case 14: {   // INSERT
        e.type = 'INSERT';
        e.blockIdx = c.u16(); e.insert = c.pt2();
        if (B & 1) e.sx = c.f64();
        if (B & 2) e.sy = c.f64();
        if (B & 4) e.rotation = c.f64();
        if (B & 8) e.sz = c.f64();
        if (B & 0x10) e.cols = c.u16();
        if (B & 0x20) e.rows = c.u16();
        if (B & 0x40) e.colSpacing = c.f64();
        if (B & 0x80) e.rowSpacing = c.f64();
        if (B & 0x100) e.extrusion = c.pt3();
        break;
      }
      case 12: {   // BLOCK
        e.type = 'BLOCK'; e.base = c.pt2(); if (B & 4) e.name = c.str(); if (B & 2) e.xrefPath = c.str(); break;
      }
      case 13: e.type = 'ENDBLK'; break;
      case 17: { e.type = 'SEQEND'; e.parent = c.u32(); break; }
      case 19: {   // POLYLINE
        e.type = 'POLYLINE';
        e.pflags = B & 1 ? c.u8() : 0;
        if (B & 2) e.startWidth = c.f64();
        if (B & 4) e.endWidth = c.f64();
        if (B & 8) e.elevPt = c.pt3();
        if (B & 0x10) e.m = c.u16();
        if (B & 0x20) e.n = c.u16();
        if (B & 0x40) e.mDensity = c.u16();
        if (B & 0x80) e.nDensity = c.u16();
        if (B & 0x100) e.curveType = c.u16();
        break;
      }
      case 20: {   // VERTEX
        e.type = 'VERTEX';
        if (!(B & 0x4000)) e.p = c.pt2();   // a polyface face record (0x4000) has no point, only vertex numbers
        if (B & 1) e.startWidth = c.f64();
        if (B & 2) e.endWidth = c.f64();
        if (B & 4) e.bulge = c.f64();
        if (B & 8) e.vflags = c.u8();
        if (B & 0x10) e.tangent = c.f64();
        if (B & 0x20) (e.faceIdx ||= []).push(c.i16());
        if (B & 0x40) (e.faceIdx ||= []).push(c.i16());
        if (B & 0x80) (e.faceIdx ||= []).push(c.i16());
        if (B & 0x100) (e.faceIdx ||= []).push(c.i16());
        if (B & 0x4000) e.isFace = true;
        break;
      }
      case 24: {   // VIEWPORT
        e.type = 'VIEWPORT'; e.center = c.pt3(); e.width = c.f64(); e.height = c.f64(); e.id = c.u16(); break;
      }
      case 23: { e.type = 'DIMENSION'; decodeDim(ctx, c, e, f, B); break; }
      default: e.type = 'UNKNOWN'; ctx.anomaly('type ' + t);
    }
    const z = e.elevation;
    if (e.type === 'VERTEX' && e.p && z !== undefined) e.p = { ...e.p, z };
    if (z) { for (const k of ['center', 'insert', 'align']) if (e[k]) e[k] = { ...e[k], z }; if (e.points) e.points = e.points.map((p) => ({ ...p, z })); }
  } catch (err) { ctx.anomaly('cut short ' + t); e.type = e.type || 'UNKNOWN'; }
}

/**
 * DIMENSION: block index(2), definition point (3 doubles), text middle (2), insertion point (2), then by mode bit:
 * 0x02 type byte (DXF 70, low bits the kind, 0x80 text placed by hand), 0x04 text (length + chars), 0x01 nothing, 0x08 / 0x10 / 0x20 the
 * points DXF 13 / 14 / 15 (3 doubles), 0x40 the point DXF 16 (2 doubles), 0x80 leader length, 0x100 angle, 0x200 oblique angle,
 * 0x400 text rotation. Found by experiment (bits up to 0x100 against the ODA File Converter's DXF; 0x80, 0x200, 0x400 by size only).
 */
function decodeDim(ctx, c, e, f, B) {
  e.blockIdx = c.u16(); e.defPoint = c.pt3(); e.textMid = c.pt2();
  if (ctx.v9) e.insertPt = c.pt2();   // R10 has no insertion point
  e.dimTypeByte = B & 2 ? c.u8() : 0;
  e.text = B & 4 ? c.str() : '';
  if (B & 8) e.xline1 = c.pt3();
  if (B & 0x10) e.xline2 = c.pt3();
  if (B & 0x20) e.center = c.pt3();
  if (B & 0x40) e.arcPoint = c.pt2();
  if (B & 0x80) e.leaderLen = c.f64();
  if (B & 0x100) e.angle = c.f64();
  if (B & 0x200) e.obliqueAngle = c.f64();
  if (B & 0x400) e.textRotation = c.f64();
  if (B & ~0x7FF) ctx.anomaly('dimension mode bits ' + (B & ~0x7FF).toString(16));
}

// ---------------------------------------------------------------------------------------------- the Model
function assemble(ctx, main, blk) {
  const { b, T, blocks: tblocks, layerNames, ltypeNames, styleNames, newHandle, model } = ctx;
  const counts = {}, unknown = {};
  const layerOf = (i) => layerNames[i] ?? '0';
  const ltOf = (e) => (e.ltypeIdx === undefined ? 'ByLayer' : e.ltypeIdx === 0x7ffe || e.ltypeIdx === 0xff ? 'ByBlock' : ltypeNames[e.ltypeIdx] ?? 'ByLayer');
  const handles = new Set();
  const handleOf = (e) => {
    let h;
    if (e.handleNum) { h = handleHex(e.handleNum); if (handles.has(h)) h = newHandle(); } else h = newHandle();
    handles.add(h);
    return h;
  };
  const common = (e, owner) => {
    const o = {
      handle: handleOf(e), type: e.type, owner, layer: layerOf(e.layerIdx), linetype: ltOf(e),
      color: e.colorByte === undefined ? { index: 256 } : { index: e.colorByte }, lineweight: -1, ltscale: 1, invisible: false,
    };
    if (e.xdata) o.xdata = e.xdata;
    return o;
  };
  const decoded = (list) => list.list.map((r) => { try { return decodeRecord(ctx, r); } catch (err) { ctx.anomaly('record ' + r.type + ' unreadable: ' + err.message); return { typeNum: r.type, type: 'UNKNOWN', at: r.at, layerIdx: 0 }; } });
  const mainE = decoded(main), blkE = decoded(blk);

  // blocks from the block area
  const msH = newHandle(), psH = newHandle();
  const records = [];
  const blocks = [];
  const mk = (name, record, handle) => ({ name, handle, record, base: { x: 0, y: 0, z: 0 }, flags: 0, xrefPath: '', description: '', entities: [] });
  const ms = mk('*Model_Space', msH, newHandle()), ps = mk('*Paper_Space', psH, newHandle());
  blocks.push(ms, ps);
  records.push({ handle: msH, name: '*Model_Space', flags: 0 }, { handle: psH, name: '*Paper_Space', flags: 0 });

  const named = [];   // user blocks in table order
  let cur = null, bi = -1;
  const blockSpans = [];
  for (const e of blkE) {
    if (e.type === 'BLOCK') {
      bi++;
      const tb = tblocks[bi];
      let name = e.name || tb?.nameFromTable || '';
      if (/^\*[A-Za-z]$/.test(name)) name = name + bi;
      const rec = newHandle();
      const blk2 = mk(name, rec, newHandle());
      blk2.base = { x: e.base.x, y: e.base.y, z: 0 };
      blk2.flags = ((tb?.flag ?? 0) & 1 ? 1 : 0) | ((tb?.flag ?? 0) & 2 ? 2 : 0) | ((tb?.flag ?? 0) & 4 ? 4 : 0);
      if (/^\*/.test(e.name || '')) blk2.flags |= 1;
      named.push(blk2); cur = blk2; blockSpans.push(blk2);
      records.push({ handle: rec, name, flags: blk2.flags, base: blk2.base });
      continue;
    }
    if (e.type === 'ENDBLK') { cur = null; continue; }
    if (cur) cur._raw = (cur._raw || []).concat(e);
  }
  blocks.push(...named);
  const blockByIdx = (i) => named[i];

  // fold sub-entities and build model entities
  const build = (list, ownerBlock, paperBlock) => {
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const target = paperBlock && e.paper ? paperBlock : ownerBlock;
      const o = common(e, target.record);
      if (e.type === 'SEQEND' || e.type === 'VERTEX') { ctx.anomaly('stray ' + e.type); continue; }
      if (e.type === 'POLYLINE') {
        const verts = [];
        let j = i + 1;
        while (j < list.length && list[j].type === 'VERTEX') { verts.push(list[j]); j++; }
        if (j < list.length && list[j].type === 'SEQEND') j++;
        else ctx.anomaly('polyline without seqend');
        i = j - 1;
        polyline(ctx, o, e, verts);
      } else if (e.type === 'INSERT' && e.insert) {
        const atts = [];
        let j = i + 1;
        if (e.hasSub !== false) while (j < list.length && list[j].type === 'ATTRIB') { atts.push(list[j]); j++; }
        if (atts.length && j < list.length && list[j].type === 'SEQEND') j++;
        i = j - 1;
        insertFields(ctx, o, e, blockByIdx, atts, common, target);
      } else {
        fields(ctx, o, e);
      }
      if (o._blockIdx !== undefined) { o.block = blockByIdx(o._blockIdx)?.name ?? ''; o.blockRecord = blockByIdx(o._blockIdx)?.record ?? ''; delete o._blockIdx; }
      if (e.type === 'UNKNOWN') { unknown[e.typeNum] = (unknown[e.typeNum] || 0) + 1; }
      const key = o.type;
      counts[key] = (counts[key] || 0) + 1;
      if (!o._skip) target.entities.push(o);
      delete o._skip;
      if (paperBlock && e.paper) o.space = 'paper'; else if (target === ms) o.space = 'model';
    }
  };
  build(mainE, ms, ps);
  for (const bk of named) { const raw = bk._raw || []; delete bk._raw; build(raw, bk, null); }
  return { blocks, records, counts, unknown };
}

function fields(ctx, o, e) {
  for (const k of ['start', 'end', 'position', 'center', 'radius', 'startAngle', 'endAngle', 'points', 'insert', 'height', 'value', 'tag', 'prompt', 'thickness', 'extrusion', 'invisibleEdges', 'size', 'shapeNumber', 'width', 'widthFactor', 'oblique', 'rotation', 'align']) {
    if (e[k] !== undefined) o[k] = e[k];
  }
  if (o.type === 'TEXT' || o.type === 'ATTRIB' || o.type === 'ATTDEF') {
    o.style = ctx.styleNames[e.styleIdx ?? 0] ?? 'STANDARD';
    o.rotation ??= 0; o.widthFactor ??= 1; o.oblique ??= 0; o.generation = e.generation ?? 0;
    o.hAlign = 0; o.vAlign = 0;
    if (e.justByte !== undefined) { o.hAlign = e.justByte; o.vAlign = 0; }
    if (e.attFlags !== undefined) o.flags = e.attFlags;
  }
  if (o.type === 'SHAPE') o.style = ctx.styleNames[0];
  if (o.type === 'VIEWPORT') { o.center = e.center; o.width = e.width; o.height = e.height; if (e.xdata?.ACAD) Object.assign(o, mview(e.xdata.ACAD)); }
  if (o.type === 'DIMENSION') {
    const base = e.dimTypeByte & 7;
    o.type = ['DIMENSION_LINEAR', 'DIMENSION_ALIGNED', 'DIMENSION_ANG2LN', 'DIMENSION_DIAMETER', 'DIMENSION_RADIUS', 'DIMENSION_ANG3PT', 'DIMENSION_ORDINATE'][base] || 'DIMENSION_LINEAR';
    o.dimType = base; o.flags = e.dimTypeByte | 32;
    o.defPoint = e.defPoint; o.textMid = { x: e.textMid.x, y: e.textMid.y, z: 0 };
    if (e.insertPt) o.insert = { x: e.insertPt.x, y: e.insertPt.y, z: 0 };
    for (const k of ['xline1', 'xline2', 'center', 'arcPoint', 'leaderLen', 'angle', 'obliqueAngle', 'textRotation']) if (e[k] !== undefined) o[k] = e[k];
    o.text = e.text; o.style = 'Standard'; o._blockIdx = e.blockIdx;
  }
}
function polyline(ctx, o, e, verts) {
  const pf = e.pflags || 0;
  o.flags = pf; o.closed = !!(pf & 1);
  o.elevation = e.elevPt ? e.elevPt.z : 0;
  if (e.m !== undefined) { o.m = e.m; o.n = e.n; o.mDensity = e.mDensity; o.nDensity = e.nDensity; }
  o.type = pf & 64 ? 'POLYLINE_PFACE' : pf & 16 ? 'POLYLINE_MESH' : pf & 8 ? 'POLYLINE_3D' : 'POLYLINE_2D';
  o.startWidth = e.startWidth ?? 0; o.endWidth = e.endWidth ?? 0; o.curveType = e.curveType ?? 0;
  if (o.type === 'POLYLINE_PFACE') {
    o.numVertices = e.m ?? 0; o.numFaces = e.n ?? 0;
    o.faces = verts.filter((v) => v.isFace).map((v) => { const f = (v.faceIdx || []).slice(0, 4); while (f.length < 4) f.push(0); return f; });
  }
  o.vertices = verts.filter((v) => v.p).map((v) => ({ x: v.p.x, y: v.p.y, z: v.elevation !== undefined ? v.elevation : o.type === 'POLYLINE_2D' ? o.elevation : 0, flags: v.vflags ?? 0, startWidth: v.startWidth ?? 0, endWidth: v.endWidth ?? 0, bulge: v.bulge ?? 0, tangent: v.tangent ?? 0 }));
}
function insertFields(ctx, o, e, blockByIdx, atts, common, target) {
  const b = blockByIdx(e.blockIdx);
  o.block = b ? b.name : '';
  o.blockRecord = b ? b.record : '';
  o.insert = { x: e.insert.x, y: e.insert.y, z: 0 };
  const sx = e.sx ?? 1;
  o.scale = { x: sx, y: e.sy ?? 1, z: e.sz ?? 1 };
  o.rotation = e.rotation ?? 0;
  if (e.cols || e.rows) { o.type = 'MINSERT'; o.cols = e.cols || 1; o.rows = e.rows || 1; o.colSpacing = e.colSpacing || 0; o.rowSpacing = e.rowSpacing || 0; }
  o.attribs = atts.map((a) => { const x = common(a, target.record); fields(ctx, x, a); return x; });
}
