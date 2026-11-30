/* SPDX-License-Identifier: Apache-2.0 */
/**
 * a2l.js — an ECU description file (the text format of the ASAM MCD-2 MC family, file ending .a2l) read, and the values it describes
 * measured and calibrated through the XCP packets of xcp.js (0.12 EC.20.2). DOM-free.
 *
 * NOT CHECKED AGAINST THE STANDARD: ASAM MCD-2 MC is not held by us. The block names and the order of their parameters are from public
 * descriptions (open description-file tools' documentation); `CHECKED_AGAINST_STANDARD` is false. Two points are the ones most worth
 * checking by a person who has the standard, and the panel says so:
 *   - rational-function conversions: read here as  internal = (a·p² + b·p + c) / (d·p² + e·p + f)  of the physical value p, and only the
 *     case a = d = 0 (the usual one: a straight ratio) is turned back into a physical value; others are listed as not supported.
 *   - byte order comes from MOD_COMMON (BYTE_ORDER MSB_LAST = least significant byte first).
 * Read: PROJECT / MODULE, MOD_COMMON, MEASUREMENT, CHARACTERISTIC (scalars, value blocks and strings; curves and maps are listed, their
 * axes are not followed), COMPU_METHOD (identical, linear, rational function, verbal table, table with and without interpolation;
 * formula conversions are listed as not supported), COMPU_VTAB, COMPU_TAB, RECORD_LAYOUT. Everything else is kept as text and ignored.
 *
 *   parseA2l(text) → { project, module, byteOrder, measurements, characteristics, methods, vtabs, tabs, layouts, problems }
 *   toPhysical(a2l, conversionName, raw) → { value, text?, unsupported? }      toRaw(a2l, conversionName, physical | text) → raw
 *   decodeRaw(bytes, datatype, { msbFirst, bitMask }) → number | bigint        encodeRaw(value, datatype, { msbFirst }) → bytes
 *   readMeasurement(a2l, name, send) → { name, raw, value, unit, text, address, size }        send(bytes) → Promise<bytes> | bytes   (a slave's .answer, or the Studio path)
 *   writeCharacteristic(a2l, name, physical, send) → { name, raw, written, readBack }         range-checked against the file's own limits
 *   sampleA2l() · memoryImage(a2l, { name: physical }) → { address: bytes }
 */
import * as xcp from './xcp.js';
import { msg } from './messages.js';

export const CHECKED_AGAINST_STANDARD = false;
export const SIZES = { UBYTE: 1, SBYTE: 1, UWORD: 2, SWORD: 2, ULONG: 4, SLONG: 4, A_UINT64: 8, A_INT64: 8, FLOAT32_IEEE: 4, FLOAT64_IEEE: 8 };

// ---------------------------------------------------------------- reading the text
function tokenize(text) {
  const out = [], s = String(text);
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c <= ' ') { i++; continue; }
    if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 2; continue; }
    if (c === '/' && s[i + 1] === '/') { const e = s.indexOf('\n', i); i = e < 0 ? s.length : e + 1; continue; }
    if (c === '"') { let j = i + 1, v = ''; for (;;) { if (j >= s.length) break; if (s[j] === '"') { if (s[j + 1] === '"') { v += '"'; j += 2; continue; } break; } v += s[j++]; } out.push({ s: v, str: true }); i = j + 1; continue; }
    let j = i; while (j < s.length && s[j] > ' ' && !(s[j] === '"')) j++;
    out.push({ s: s.slice(i, j) }); i = j;
  }
  return out;
}
function blocks(tokens) {
  const root = { kind: 'ROOT', raw: [], children: [] }, stack = [root];
  for (const t of tokens) {
    const top = stack[stack.length - 1];
    if (!t.str && t.s === '/begin') { top._begin = true; continue; }
    if (top._begin) { top._begin = false; const n = { kind: t.s, raw: [], children: [] }; top.children.push(n); stack.push(n); continue; }
    if (!t.str && t.s === '/end') { top._end = true; continue; }
    if (top._end) { top._end = false; if (stack.length > 1) stack.pop(); continue; }
    top.raw.push(t);
  }
  return root;
}
const num = (t) => { if (t === undefined) return null; const s = t.s; const v = /^0x/i.test(s) ? parseInt(s, 16) : Number(s); return Number.isFinite(v) ? v : null; };
const kw = (raw, name, n = 1) => { const i = raw.findIndex((t) => !t.str && t.s === name); return i < 0 ? null : raw.slice(i + 1, i + 1 + n); };

export function parseA2l(text) {
  const a = { project: '', module: '', byteOrder: 'MSB_LAST', measurements: [], characteristics: [], methods: {}, vtabs: {}, tabs: {}, layouts: {}, problems: [] };
  const root = blocks(tokenize(text));
  const walk = (n) => {
    const r = n.raw;
    switch (n.kind) {
      case 'PROJECT': a.project = r[0] ? r[0].s : ''; break;
      case 'MODULE': a.module = r[0] ? r[0].s : ''; break;
      case 'MOD_COMMON': { const b = kw(r, 'BYTE_ORDER'); if (b) a.byteOrder = b[0].s; break; }
      case 'MEASUREMENT': {
        if (r.length < 8) { a.problems.push(msg('busanalysis.m.a2l.measurement_too_few_parameters', { name: (r[0] ? r[0].s : '?') })); break; }
        const ad = kw(r, 'ECU_ADDRESS'), bm = kw(r, 'BIT_MASK'), unit = kw(r, 'PHYS_UNIT'), arr = kw(r, 'ARRAY_SIZE');
        a.measurements.push({ name: r[0].s, description: r[1].s, datatype: r[2].s, conversion: r[3].s, resolution: num(r[4]), accuracy: num(r[5]), lower: num(r[6]), upper: num(r[7]), address: ad ? num(ad[0]) : null, bitMask: bm ? num(bm[0]) : null, unit: unit ? unit[0].s : '', arraySize: arr ? num(arr[0]) : 1 });
        break;
      }
      case 'CHARACTERISTIC': {
        if (r.length < 9) { a.problems.push(msg('busanalysis.m.a2l.characteristic_too_few_parameters', { name: (r[0] ? r[0].s : '?') })); break; }
        const bm = kw(r, 'BIT_MASK'), nb = kw(r, 'NUMBER');
        a.characteristics.push({ name: r[0].s, description: r[1].s, type: r[2].s, address: num(r[3]), layout: r[4].s, maxDiff: num(r[5]), conversion: r[6].s, lower: num(r[7]), upper: num(r[8]), bitMask: bm ? num(bm[0]) : null, number: nb ? num(nb[0]) : null });
        break;
      }
      case 'COMPU_METHOD': {
        if (r.length < 5) { a.problems.push(msg('busanalysis.m.a2l.compu_method_too_few_parameters', { name: (r[0] ? r[0].s : '?') })); break; }
        const m = { name: r[0].s, description: r[1].s, type: r[2].s, format: r[3].s, unit: r[4].s };
        const c = kw(r, 'COEFFS', 6), cl = kw(r, 'COEFFS_LINEAR', 2), tr = kw(r, 'COMPU_TAB_REF');
        if (c && c.length === 6) m.coeffs = c.map(num); if (cl && cl.length === 2) m.linear = cl.map(num); if (tr) m.tabRef = tr[0].s;
        a.methods[m.name] = m; break;
      }
      case 'COMPU_VTAB': {
        const cnt = num(r[3]) || 0, pairs = [];
        for (let i = 0; i < cnt; i++) pairs.push({ value: num(r[4 + 2 * i]), text: (r[5 + 2 * i] || {}).s || '' });
        a.vtabs[r[0].s] = { name: r[0].s, pairs }; break;
      }
      case 'COMPU_TAB': {
        const cnt = num(r[3]) || 0, pairs = [];
        for (let i = 0; i < cnt; i++) pairs.push({ in: num(r[4 + 2 * i]), out: num(r[5 + 2 * i]) });
        a.tabs[r[0].s] = { name: r[0].s, type: r[2].s, pairs }; break;
      }
      case 'RECORD_LAYOUT': { const f = kw(r, 'FNC_VALUES', 4); a.layouts[r[0].s] = { name: r[0].s, datatype: f ? f[1].s : null }; break; }
      default: break;
    }
    n.children.forEach(walk);
  };
  walk(root);
  for (const m of a.measurements) { if (!SIZES[m.datatype]) a.problems.push(msg('busanalysis.m.a2l.measurement_data_type_not_known', { name: m.name, datatype: m.datatype })); if (m.address === null) a.problems.push(msg('busanalysis.m.a2l.measurement_no_ecu_address', { name: m.name })); }
  return a;
}

// ---------------------------------------------------------------- numbers
export function decodeRaw(bytes, datatype, { msbFirst = false, bitMask = null } = {}) {
  const n = SIZES[datatype]; if (!n) throw new Error(msg('busanalysis.m.a2l.data_type', { datatype }));
  const b = Uint8Array.from(bytes).slice(0, n); if (b.length < n) throw new Error(msg('busanalysis.m.a2l.too_few_bytes'));
  const o = msbFirst ? b : b.slice().reverse(), d = new DataView(o.buffer);                       // DataView big-endian reading on most-significant-first bytes
  let v;
  switch (datatype) {
    case 'UBYTE': v = d.getUint8(0); break; case 'SBYTE': v = d.getInt8(0); break;
    case 'UWORD': v = d.getUint16(0); break; case 'SWORD': v = d.getInt16(0); break;
    case 'ULONG': v = d.getUint32(0); break; case 'SLONG': v = d.getInt32(0); break;
    case 'A_UINT64': v = d.getBigUint64(0); if (v <= BigInt(Number.MAX_SAFE_INTEGER)) v = Number(v); break;
    case 'A_INT64': v = d.getBigInt64(0); if (v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER)) v = Number(v); break;
    case 'FLOAT32_IEEE': v = d.getFloat32(0); break; case 'FLOAT64_IEEE': v = d.getFloat64(0); break;
    default: throw new Error(msg('busanalysis.m.a2l.data_type', { datatype }));
  }
  if (bitMask !== null && bitMask !== undefined && typeof v === 'number' && !/FLOAT/.test(datatype)) { v = (v & bitMask) >>> 0; let m = bitMask; while (m && !(m & 1)) { m >>>= 1; v = Math.floor(v / 2); } }
  return v;
}
export function encodeRaw(value, datatype, { msbFirst = false } = {}) {
  const n = SIZES[datatype]; if (!n) throw new Error(msg('busanalysis.m.a2l.data_type', { datatype }));
  const o = new Uint8Array(n), d = new DataView(o.buffer);
  switch (datatype) {
    case 'UBYTE': d.setUint8(0, value); break; case 'SBYTE': d.setInt8(0, value); break;
    case 'UWORD': d.setUint16(0, value); break; case 'SWORD': d.setInt16(0, value); break;
    case 'ULONG': d.setUint32(0, value); break; case 'SLONG': d.setInt32(0, value); break;
    case 'A_UINT64': d.setBigUint64(0, BigInt(value)); break; case 'A_INT64': d.setBigInt64(0, BigInt(value)); break;
    case 'FLOAT32_IEEE': d.setFloat32(0, value); break; case 'FLOAT64_IEEE': d.setFloat64(0, value); break;
    default: throw new Error(msg('busanalysis.m.a2l.data_type', { datatype }));
  }
  return msbFirst ? o : o.reverse();
}
const RANGE = { UBYTE: [0, 255], SBYTE: [-128, 127], UWORD: [0, 65535], SWORD: [-32768, 32767], ULONG: [0, 4294967295], SLONG: [-2147483648, 2147483647] };

export function toPhysical(a, conv, raw) {
  const m = a.methods[conv];
  if (!m || m.type === 'IDENTICAL') return { value: Number(raw) };
  const x = Number(raw);
  if (m.type === 'LINEAR') { const [A, B] = m.linear || [1, 0]; return { value: A * x + B }; }
  if (m.type === 'RAT_FUNC' && m.coeffs) {
    const [A, B, C, D, E, F] = m.coeffs;
    if (A !== 0 || D !== 0) return { value: NaN, unsupported: 'rational_quadratic' };
    const den = B - E * x; if (den === 0) return { value: NaN, unsupported: 'rational_pole' };
    return { value: (F * x - C) / den };
  }
  if (m.type === 'TAB_VERB') { const t = a.vtabs[m.tabRef]; const hit = t && t.pairs.find((p) => p.value === x); return { value: x, text: hit ? hit.text : null }; }
  if (m.type === 'TAB_INTP' || m.type === 'TAB_NOINTP') {
    const t = a.tabs[m.tabRef]; if (!t || !t.pairs.length) return { value: NaN, unsupported: 'table_missing' };
    const p = t.pairs; if (x <= p[0].in) return { value: p[0].out }; if (x >= p[p.length - 1].in) return { value: p[p.length - 1].out };
    for (let i = 1; i < p.length; i++) if (x <= p[i].in) { if (m.type === 'TAB_NOINTP') return { value: x - p[i - 1].in <= p[i].in - x ? p[i - 1].out : p[i].out }; const f = (x - p[i - 1].in) / (p[i].in - p[i - 1].in); return { value: p[i - 1].out + f * (p[i].out - p[i - 1].out) }; }
  }
  return { value: NaN, unsupported: String(m.type).toLowerCase() };
}
export function toRaw(a, conv, physical) {
  const m = a.methods[conv];
  if (!m || m.type === 'IDENTICAL') return Number(physical);
  const p = Number(physical);
  if (m.type === 'LINEAR') { const [A, B] = m.linear || [1, 0]; if (A === 0) throw new Error('conversion_not_invertible'); return (p - B) / A; }
  if (m.type === 'RAT_FUNC' && m.coeffs) { const [A, B, C, D, E, F] = m.coeffs; if (A !== 0 || D !== 0) throw new Error('rational_quadratic'); const den = E * p + F; if (den === 0) throw new Error('conversion_not_invertible'); return (B * p + C) / den; }
  if (m.type === 'TAB_VERB') { const t = a.vtabs[m.tabRef], hit = t && t.pairs.find((q) => q.text === String(physical)); if (hit) return hit.value; const v = Number(physical); if (Number.isFinite(v)) return v; throw new Error('text_not_in_table'); }
  throw new Error('conversion_not_supported');
}

// ---------------------------------------------------------------- through XCP
const msbOf = (a) => a.byteOrder === 'MSB_FIRST';
async function upload(a, send, address, size) {
  const msbFirst = msbOf(a), out = [];
  const ask = async (bytes, name) => { const ans = await send(bytes), d = xcp.decodeAnswer(ans, name, { msbFirst }); if (d.kind === 'error') throw Object.assign(new Error('xcp_' + d.code.toString(16)), { code: d.code, reason: d.reason }); return d; };
  if (size <= 7) { const d = await ask(xcp.build('SHORT_UPLOAD', { address, count: size }, { msbFirst }), 'SHORT_UPLOAD'); return Array.from(d.data).slice(0, size); }
  await ask(xcp.build('SET_MTA', { address }, { msbFirst }));
  while (out.length < size) { const n = Math.min(7, size - out.length), d = await ask(xcp.build('UPLOAD', { count: n }, { msbFirst }), 'UPLOAD'); out.push(...d.data.slice(0, n)); }
  return out;
}
async function download(a, send, address, bytes) {
  const msbFirst = msbOf(a);
  const ask = async (b) => { const d = xcp.decodeAnswer(await send(b), null, { msbFirst }); if (d.kind === 'error') throw Object.assign(new Error('xcp_' + d.code.toString(16)), { code: d.code, reason: d.reason }); };
  await ask(xcp.build('SET_MTA', { address }, { msbFirst }));
  for (let i = 0; i < bytes.length; i += 6) await ask(xcp.build('DOWNLOAD', { data: bytes.slice(i, i + 6) }, { msbFirst }));
}
export async function readMeasurement(a, name, send) {
  const m = a.measurements.find((x) => x.name === name); if (!m) throw new Error('not_in_file');
  if (m.address === null) throw new Error('no_address');
  const size = SIZES[m.datatype] * Math.max(1, m.arraySize || 1), bytes = await upload(a, send, m.address, size), step = SIZES[m.datatype];
  const one = (i) => decodeRaw(bytes.slice(i * step, (i + 1) * step), m.datatype, { msbFirst: msbOf(a), bitMask: m.bitMask });
  const raw = one(0), p = toPhysical(a, m.conversion, raw), cm = a.methods[m.conversion];
  return { name, raw, value: p.value, text: p.text || null, unsupported: p.unsupported || null, unit: m.unit || (cm && cm.unit) || '', address: m.address, size, values: m.arraySize > 1 ? Array.from({ length: m.arraySize }, (_, i) => toPhysical(a, m.conversion, one(i)).value) : null };
}
export async function writeCharacteristic(a, name, physical, send) {
  const c = a.characteristics.find((x) => x.name === name); if (!c) throw new Error('not_in_file');
  if (c.type !== 'VALUE') throw new Error('only_scalars');
  const dt = (a.layouts[c.layout] || {}).datatype; if (!dt || !SIZES[dt]) throw new Error('layout_unknown');
  const text = typeof physical === 'string' && !Number.isFinite(Number(physical));
  if (!text) { const v = Number(physical); if (!Number.isFinite(v)) throw new Error('not_a_number'); if ((c.lower !== null && c.upper !== null && !(c.lower === 0 && c.upper === 0)) && (v < c.lower || v > c.upper)) throw Object.assign(new Error('outside_limits'), { lower: c.lower, upper: c.upper }); }
  let raw = toRaw(a, c.conversion, physical);
  if (RANGE[dt]) { raw = Math.round(raw); if (raw < RANGE[dt][0] || raw > RANGE[dt][1]) throw Object.assign(new Error('outside_type'), { range: RANGE[dt] }); }
  const bytes = encodeRaw(raw, dt, { msbFirst: msbOf(a) });
  await download(a, send, c.address, Array.from(bytes));
  const back = decodeRaw(await upload(a, send, c.address, bytes.length), dt, { msbFirst: msbOf(a) });
  return { name, raw, written: toPhysical(a, c.conversion, raw).value, readBack: toPhysical(a, c.conversion, back).value, address: c.address, datatype: dt };
}
/** { address: bytes } for the physical values given (by name); anything not given reads 0. For the stand-in slave and the tests. */
export function memoryImage(a, values = {}) {
  const mem = {};
  for (const m of a.measurements) {
    if (m.address === null || !SIZES[m.datatype]) continue;
    const phys = values[m.name] ?? 0; let raw = 0;
    try { raw = toRaw(a, m.conversion, phys); } catch { raw = 0; }
    if (RANGE[m.datatype]) raw = Math.max(RANGE[m.datatype][0], Math.min(RANGE[m.datatype][1], Math.round(raw)));
    mem[m.address] = encodeRaw(raw, m.datatype, { msbFirst: msbOf(a) });
  }
  for (const c of a.characteristics) {
    const dt = (a.layouts[c.layout] || {}).datatype; if (c.address === null || !SIZES[dt] || c.type !== 'VALUE') continue;
    const phys = values[c.name] ?? c.lower ?? 0; let raw = 0; try { raw = toRaw(a, c.conversion, phys); } catch { raw = 0; }
    if (RANGE[dt]) raw = Math.max(RANGE[dt][0], Math.min(RANGE[dt][1], Math.round(raw)));
    mem[c.address] = encodeRaw(raw, dt, { msbFirst: msbOf(a) });
  }
  return mem;
}

export function sampleA2l() {
  return `/* A made-up description file for trying this tool out. The names, addresses and ranges are ours, not a maker's. */
ASAP2_VERSION 1 71
/begin PROJECT CadCraftDemo "Demo project"
  /begin MODULE DemoEcu "A made-up control unit"
    /begin MOD_COMMON "common"
      BYTE_ORDER MSB_LAST
    /end MOD_COMMON
    /begin COMPU_METHOD Rpm.Conv "engine speed" LINEAR "%6.1f" "rpm"
      COEFFS_LINEAR 0.25 0
    /end COMPU_METHOD
    /begin COMPU_METHOD Temp.Conv "temperature" LINEAR "%5.1f" "degC"
      COEFFS_LINEAR 1 -40
    /end COMPU_METHOD
    /begin COMPU_METHOD Pedal.Conv "pedal position, a ratio" RAT_FUNC "%5.1f" "%"
      COEFFS 0 1 0 0 0 0.01
    /end COMPU_METHOD
    /begin COMPU_METHOD Gear.Conv "gear" TAB_VERB "%2.0f" ""
      COMPU_TAB_REF Gear.Tab
    /end COMPU_METHOD
    /begin COMPU_VTAB Gear.Tab "gear names" TAB_VERB 4
      0 "neutral" 1 "first" 2 "second" 3 "third"
    /end COMPU_VTAB
    /begin COMPU_METHOD Same "no conversion" IDENTICAL "%8.3f" "V"
    /end COMPU_METHOD
    /begin RECORD_LAYOUT Layout.UWord
      FNC_VALUES 1 UWORD COLUMN_DIR DIRECT
    /end RECORD_LAYOUT
    /begin RECORD_LAYOUT Layout.UByte
      FNC_VALUES 1 UBYTE COLUMN_DIR DIRECT
    /end RECORD_LAYOUT
    /begin MEASUREMENT EngineSpeed "engine speed" UWORD Rpm.Conv 1 0.5 0 16383.75
      ECU_ADDRESS 0x1000
      PHYS_UNIT "rpm"
    /end MEASUREMENT
    /begin MEASUREMENT CoolantTemp "coolant temperature" UBYTE Temp.Conv 1 1 -40 215
      ECU_ADDRESS 0x1002
    /end MEASUREMENT
    /begin MEASUREMENT PedalPosition "pedal position" UWORD Pedal.Conv 1 1 0 100
      ECU_ADDRESS 0x1004
    /end MEASUREMENT
    /begin MEASUREMENT GearState "selected gear" UBYTE Gear.Conv 1 0 0 3
      ECU_ADDRESS 0x1006
    /end MEASUREMENT
    /begin MEASUREMENT BatteryVoltage "supply voltage" FLOAT32_IEEE Same 1 0 0 20
      ECU_ADDRESS 0x1008
    /end MEASUREMENT
    /begin CHARACTERISTIC IdleSpeed "idle speed target" VALUE 0x2000 Layout.UWord 0 Rpm.Conv 600 1200
    /end CHARACTERISTIC
    /begin CHARACTERISTIC FanOnTemp "fan switch-on temperature" VALUE 0x2002 Layout.UByte 0 Temp.Conv 80 110
    /end CHARACTERISTIC
  /end MODULE
/end PROJECT
`;
}
