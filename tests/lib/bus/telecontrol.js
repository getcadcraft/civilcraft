/* SPDX-License-Identifier: Apache-2.0 */
/**
 * telecontrol.js — IEC 60870-5-104 and DNP3 frames decoded (and built, for the tests and the samples) (0.12 EC.20). DOM-free.
 *
 * NOT CHECKED AGAINST THE STANDARDS: we hold neither IEC 60870-5-104 / -101 nor IEEE 1815 (DNP3). The layouts below are the ones in
 * the public descriptions of the two protocols (protocol primers, open analyser documentation, university course notes); none was
 * read by us in a standard's own text. `CHECKED_AGAINST_STANDARD` is false and the panel says so. What IS checked by the tests: the
 * DNP3 checksum against the public CRC catalogue's check value, and build-then-decode of every object type listed.
 *
 * IEC 60870-5-104 — one frame (APDU): 0x68, length (4–253), four control bytes, then the data unit.
 *   I frame  control byte 1 bit 0 = 0: send number = (c1 | c2 << 8) >> 1, receive number = (c3 | c4 << 8) >> 1, + data unit
 *   S frame  c1 = 0x01: receive number only            U frame  c1 bits 0–1 = 11: STARTDT / STOPDT / TESTFR, act or con
 *   Data unit: type, count (bit 7 = one address then a run of elements), cause (6 bits; bit 6 negative, bit 7 test) + originator,
 *   common address (2 bytes), then objects: a 3-byte object address + the element. Low byte first.
 *   Types decoded: 1 single point, 3 double point, 9 normalised value, 11 scaled value, 13 short floating point (each with quality),
 *   30 / 31 / 34 / 35 / 36 = the same five with a 7-byte time tag, 45 single command, 46 double command, 70 end of initialisation,
 *   100 interrogation command, 103 clock synchronisation. Every other type is named "type N" and left as bytes.
 *
 * DNP3 — link frame: 05 64, length (control + addresses + user data, 5–255), control, destination, source (low byte first), a 16-bit
 *   CRC; then user data in blocks of up to 16 bytes, each followed by its CRC. CRC-16/DNP: polynomial 0x3D65, reflected, start 0,
 *   inverted at the end, sent low byte first (catalogue check value 0xEA82 for "123456789": reveng.sourceforge.io/crc-catalogue).
 *   Transport byte: FIN 0x80, FIR 0x40, sequence 6 bits. Application: control (FIR 0x80, FIN 0x40, CON 0x20, UNS 0x10, sequence 4 bits),
 *   function code, and in an answer two bytes of internal indications; then object headers: group, variation, qualifier, range.
 *   Qualifiers read: 0x00 / 0x01 (start–stop, 1 / 2 bytes), 0x06 (all), 0x07 / 0x08 (count, 1 / 2 bytes), 0x17 / 0x28 (count with a
 *   1 / 2 byte index before each object). Objects decoded: g1v1 g1v2 (binary inputs), g2v1 g2v2 (binary input events), g10v2 (binary
 *   output status), g12v1 (control block), g20v1 g20v2 g20v5 (counters), g30v1–v5 (analog inputs), g32v1 g32v2 (analog input
 *   events), g40v1 g40v2 (analog output status), g41v1 g41v2 (analog output), g50v1 (time), g60v1–v4 (class data), g80v1 (indications).
 *   Not decoded: secure authentication, file transfer, data sets, octet strings, frozen counters, double-bit inputs, fragments
 *   spread over several transport segments (each link frame is decoded on its own).
 *
 *   decode104(bytes) → [frame]      build104({ kind, … }) → Uint8Array      TYPES_104, CAUSES_104
 *   crcDnp(bytes) → number      decodeDnp3(bytes) → [frame]      buildDnp3({ dest, src, control, app }) → Uint8Array      DNP_OBJECTS
 */
import { msg } from './messages.js';
export const CHECKED_AGAINST_STANDARD = false;
const le = (b, at, n) => { let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + b[at + i]; return v; };
const sle = (b, at, n) => { const v = le(b, at, n), top = 2 ** (8 * n - 1); return v >= top ? v - 2 * top : v; };
const putLe = (v, n) => { const out = []; let x = v < 0 ? v + 2 ** (8 * n) : v; for (let i = 0; i < n; i++) { out.push(x % 256); x = Math.floor(x / 256); } return out; };
const f32 = new DataView(new ArrayBuffer(4));
const getF32 = (b, at) => { for (let i = 0; i < 4; i++) f32.setUint8(i, b[at + i]); return f32.getFloat32(0, true); };
const putF32 = (v) => { f32.setFloat32(0, v, true); return [0, 1, 2, 3].map((i) => f32.getUint8(i)); };

// ================================================================================================ IEC 60870-5-104
export const TYPES_104 = {
  1: ['M_SP_NA_1', 'single point'], 3: ['M_DP_NA_1', 'double point'], 9: ['M_ME_NA_1', 'measured value, normalised'], 11: ['M_ME_NB_1', 'measured value, scaled'], 13: ['M_ME_NC_1', 'measured value, short floating point'], // i18n-ignore: protocol terms named by the standard, shown as the standard names them
  30: ['M_SP_TB_1', 'single point with time'], 31: ['M_DP_TB_1', 'double point with time'], 34: ['M_ME_TD_1', 'normalised value with time'], 35: ['M_ME_TE_1', 'scaled value with time'], 36: ['M_ME_TF_1', 'short floating point with time'], // i18n-ignore: protocol terms named by the standard, shown as the standard names them
  45: ['C_SC_NA_1', 'single command'], 46: ['C_DC_NA_1', 'double command'], 70: ['M_EI_NA_1', 'end of initialisation'], 100: ['C_IC_NA_1', 'interrogation command'], 103: ['C_CS_NA_1', 'clock synchronisation command'], // i18n-ignore: protocol terms named by the standard, shown as the standard names them
};
export const CAUSES_104 = { 1: 'periodic', 2: 'background scan', 3: 'spontaneous', 4: 'initialised', 5: 'requested', 6: 'activation', 7: 'activation confirmed', 8: 'deactivation', 9: 'deactivation confirmed', 10: 'activation ended', 20: 'answer to a station interrogation', 44: 'unknown type', 45: 'unknown cause', 46: 'unknown common address', 47: 'unknown object address' };
const U_NAMES = { 0x07: 'STARTDT act', 0x0b: 'STARTDT con', 0x13: 'STOPDT act', 0x23: 'STOPDT con', 0x43: 'TESTFR act', 0x83: 'TESTFR con' };
const quality = (q) => ({ overflow: !!(q & 0x01), blocked: !!(q & 0x10), substituted: !!(q & 0x20), notTopical: !!(q & 0x40), invalid: !!(q & 0x80) });
const DOUBLE = ['indeterminate or between', 'off', 'on', 'indeterminate']; // i18n-ignore: protocol terms named by the standard, shown as the standard names them
/** The 7-byte time tag: milliseconds (2 bytes), minute (6 bits, bit 7 = invalid), hour (5 bits, bit 7 = summer time), day (5 bits), month (4 bits), year (7 bits, 2000 +). */
export function time56(b, at) {
  const ms = le(b, at, 2), y = 2000 + (b[at + 6] & 0x7f), p = (v, n = 2) => String(v).padStart(n, '0');
  return { iso: `${y}-${p(b[at + 5] & 0x0f)}-${p(b[at + 4] & 0x1f)}T${p(b[at + 3] & 0x1f)}:${p(b[at + 2] & 0x3f)}:${p(Math.floor(ms / 1000))}.${p(ms % 1000, 3)}`, invalid: !!(b[at + 2] & 0x80), summerTime: !!(b[at + 3] & 0x80) };
}
export function putTime56({ year, month, day, hour, minute, ms }) { return [...putLe(ms, 2), minute & 0x3f, hour & 0x1f, day & 0x1f, month & 0x0f, (year - 2000) & 0x7f]; }
const ELEMENT_104 = {          // type → [element bytes, has a time tag, decode(b, at)]
  1: [1, false, (b, a) => ({ value: b[a] & 1, on: !!(b[a] & 1), quality: quality(b[a] & 0xf0) })],
  3: [1, false, (b, a) => ({ value: b[a] & 3, state: DOUBLE[b[a] & 3], quality: quality(b[a] & 0xf0) })],
  9: [3, false, (b, a) => ({ value: sle(b, a, 2) / 32768, raw: sle(b, a, 2), quality: quality(b[a + 2]) })],
  11: [3, false, (b, a) => ({ value: sle(b, a, 2), quality: quality(b[a + 2]) })],
  13: [5, false, (b, a) => ({ value: getF32(b, a), quality: quality(b[a + 4]) })],
  45: [1, false, (b, a) => ({ value: b[a] & 1, on: !!(b[a] & 1), qualifier: (b[a] >> 2) & 0x1f, select: !!(b[a] & 0x80) })],
  46: [1, false, (b, a) => ({ value: b[a] & 3, state: DOUBLE[b[a] & 3], qualifier: (b[a] >> 2) & 0x1f, select: !!(b[a] & 0x80) })],
  70: [1, false, (b, a) => ({ value: b[a] & 0x7f, afterParameterChange: !!(b[a] & 0x80) })],
  100: [1, false, (b, a) => ({ value: b[a], group: b[a] === 20 ? 'station' : b[a] >= 21 && b[a] <= 36 ? 'group ' + (b[a] - 20) : null })],
  103: [7, false, (b, a) => ({ time: time56(b, a) })],
};
for (const [timed, plain] of [[30, 1], [31, 3], [34, 9], [35, 11], [36, 13]]) ELEMENT_104[timed] = [ELEMENT_104[plain][0], true, ELEMENT_104[plain][2]];

function asdu104(b) {
  if (b.length < 6) return { error: msg('busanalysis.m.tele.data_unit_too_short') };
  const type = b[0], sq = !!(b[1] & 0x80), count = b[1] & 0x7f, t = TYPES_104[type], el = ELEMENT_104[type];
  const out = { type, typeName: t ? t[0] : 'type ' + type, typeText: t ? t[1] : null, sequence: sq, count, cause: b[2] & 0x3f, causeText: CAUSES_104[b[2] & 0x3f] || null, negative: !!(b[2] & 0x40), test: !!(b[2] & 0x80), originator: b[3], commonAddress: le(b, 4, 2), objects: [] };
  if (!el) { out.raw = b.slice(6); return out; }
  const size = el[0] + (el[1] ? 7 : 0);
  let at = 6, addr = 0;
  for (let i = 0; i < count; i++) {
    if (!sq || i === 0) { if (at + 3 > b.length) { out.error = msg('busanalysis.m.tele.cut_off_in_an_object'); break; } addr = le(b, at, 3); at += 3; } else addr++;
    if (at + size > b.length) { out.error = msg('busanalysis.m.tele.cut_off_in_object', { n: (i + 1) }); break; }
    const o = { address: addr, ...el[2](b, at) };
    if (el[1]) o.time = time56(b, at + el[0]);
    out.objects.push(o); at += size;
  }
  if (!out.error && at !== b.length) out.error = msg('busanalysis.m.tele.bytes_left_over', { n: (b.length - at) });
  return out;
}
/** Every frame in a run of bytes (frames may follow one another, as they do in a capture of the TCP stream). */
export function decode104(bytes) {
  const b = Uint8Array.from(bytes), out = [];
  let at = 0;
  while (at < b.length) {
    if (b[at] !== 0x68) { out.push({ at, error: msg('busanalysis.m.tele.a_frame_must_start_with') }); break; }
    const len = b[at + 1];
    if (len === undefined || len < 4 || len > 253 || at + 2 + len > b.length) { out.push({ at, error: msg('busanalysis.m.tele.bad_or_cut_off_length') }); break; }
    const c = b.subarray(at + 2, at + 6), f = { at, length: len };
    if ((c[0] & 1) === 0) Object.assign(f, { kind: 'I', sendNumber: (c[0] | (c[1] << 8)) >> 1, receiveNumber: (c[2] | (c[3] << 8)) >> 1, asdu: asdu104(b.subarray(at + 6, at + 2 + len)) });
    else if ((c[0] & 3) === 1) Object.assign(f, { kind: 'S', receiveNumber: (c[2] | (c[3] << 8)) >> 1 });
    else Object.assign(f, { kind: 'U', function: U_NAMES[c[0]] || 'unknown 0x' + c[0].toString(16) });
    if (f.kind !== 'I' && len !== 4) f.error = msg('busanalysis.m.tele.an_s_or_u_frame');
    out.push(f); at += 2 + len;
  }
  return out;
}
/**
 * build104({ kind: 'U', function: 'STARTDT act' }) · ({ kind: 'S', receiveNumber }) ·
 * ({ kind: 'I', sendNumber, receiveNumber, type, cause, commonAddress, originator?, sequence?, objects: [{ address, value, quality?, time? }] })
 */
export function build104(f) {
  if (f.kind === 'U') { const c = Number(Object.keys(U_NAMES).find((k) => U_NAMES[k] === f.function)); if (!c) throw new Error(msg('busanalysis.m.tele.unknown_u_function')); return Uint8Array.from([0x68, 4, c, 0, 0, 0]); }
  if (f.kind === 'S') return Uint8Array.from([0x68, 4, 1, 0, ...putLe((f.receiveNumber || 0) << 1, 2)]);
  const el = ELEMENT_104[f.type];
  if (!el) throw new Error(msg('busanalysis.m.tele.type_is_not_built', { type: f.type }));
  const body = [f.type, (f.sequence ? 0x80 : 0) | f.objects.length, (f.cause & 0x3f) | (f.negative ? 0x40 : 0), f.originator || 0, ...putLe(f.commonAddress, 2)];
  f.objects.forEach((o, i) => {
    if (!f.sequence || i === 0) body.push(...putLe(o.address, 3));
    const q = o.quality || 0, base = { 30: 1, 31: 3, 34: 9, 35: 11, 36: 13 }[f.type] || f.type;
    if (base === 1 || base === 3) body.push((o.value & (base === 1 ? 1 : 3)) | q);
    else if (base === 9) body.push(...putLe(Math.round(o.value * 32768), 2), q);
    else if (base === 11) body.push(...putLe(o.value, 2), q);
    else if (base === 13) body.push(...putF32(o.value), q);
    else if (base === 45 || base === 46) body.push((o.value & 3) | ((o.qualifier || 0) << 2) | (o.select ? 0x80 : 0));
    else if (base === 103) body.push(...putTime56(o.time));
    else body.push(o.value & 0xff);
    if (el[1]) body.push(...putTime56(o.time));
  });
  return Uint8Array.from([0x68, 4 + body.length, ...putLe((f.sendNumber || 0) << 1, 2), ...putLe((f.receiveNumber || 0) << 1, 2), ...body]);
}

// ================================================================================================ DNP3
let DNP_TABLE = null;
export function crcDnp(bytes) {
  if (!DNP_TABLE) { DNP_TABLE = new Uint16Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xa6bc : c >>> 1; DNP_TABLE[n] = c; } }   // 0xA6BC = 0x3D65 bit-reversed
  let c = 0;
  for (const x of bytes) c = (c >>> 8) ^ DNP_TABLE[(c ^ x) & 0xff];
  return ~c & 0xffff;
}
const LINK_PRIMARY = { 0: 'reset link states', 2: 'test link states', 3: 'confirmed user data', 4: 'unconfirmed user data', 9: 'request link status' }; // i18n-ignore: protocol terms named by the standard, shown as the standard names them
const LINK_SECONDARY = { 0: 'acknowledge', 1: 'not acknowledged', 11: 'link status', 15: 'not supported' }; // i18n-ignore: protocol terms named by the standard, shown as the standard names them
export const DNP_FUNCTIONS = { 0: 'confirm', 1: 'read', 2: 'write', 3: 'select', 4: 'operate', 5: 'direct operate', 6: 'direct operate, no answer', 13: 'cold restart', 14: 'warm restart', 20: 'enable unsolicited', 21: 'disable unsolicited', 23: 'delay measurement', 129: 'response', 130: 'unsolicited response' };
const flags = (v) => ({ online: !!(v & 1), restart: !!(v & 2), commLost: !!(v & 4), state: !!(v & 0x80) });
/** 'group.variation' → [name, bytes per object (0 = no data, -1 = packed bits), decode(b, at)] */
export const DNP_OBJECTS = {
  // i18n-ignore-start: protocol terms named by the standard, shown as the standard names them
  '1.1': ['binary input, packed', -1, null], '1.2': ['binary input with flags', 1, (b, a) => ({ value: (b[a] >> 7) & 1, flags: flags(b[a]) })],
  '2.1': ['binary input event', 1, (b, a) => ({ value: (b[a] >> 7) & 1, flags: flags(b[a]) })], '2.2': ['binary input event with time', 7, (b, a) => ({ value: (b[a] >> 7) & 1, flags: flags(b[a]), timeMs: le(b, a + 1, 6) })],
  '10.2': ['binary output status', 1, (b, a) => ({ value: (b[a] >> 7) & 1, flags: flags(b[a]) })],
  '12.1': ['control block', 11, (b, a) => ({ code: b[a], count: b[a + 1], onMs: le(b, a + 2, 4), offMs: le(b, a + 6, 4), status: b[a + 10] })],
  '20.1': ['counter, 32-bit with flags', 5, (b, a) => ({ value: le(b, a + 1, 4), flags: flags(b[a]) })], '20.2': ['counter, 16-bit with flags', 3, (b, a) => ({ value: le(b, a + 1, 2), flags: flags(b[a]) })], '20.5': ['counter, 32-bit', 4, (b, a) => ({ value: le(b, a, 4) })],
  '30.1': ['analog input, 32-bit with flags', 5, (b, a) => ({ value: sle(b, a + 1, 4), flags: flags(b[a]) })], '30.2': ['analog input, 16-bit with flags', 3, (b, a) => ({ value: sle(b, a + 1, 2), flags: flags(b[a]) })],
  '30.3': ['analog input, 32-bit', 4, (b, a) => ({ value: sle(b, a, 4) })], '30.4': ['analog input, 16-bit', 2, (b, a) => ({ value: sle(b, a, 2) })], '30.5': ['analog input, short floating point with flags', 5, (b, a) => ({ value: getF32(b, a + 1), flags: flags(b[a]) })],
  '32.1': ['analog input event, 32-bit', 5, (b, a) => ({ value: sle(b, a + 1, 4), flags: flags(b[a]) })], '32.2': ['analog input event, 16-bit', 3, (b, a) => ({ value: sle(b, a + 1, 2), flags: flags(b[a]) })],
  '40.1': ['analog output status, 32-bit', 5, (b, a) => ({ value: sle(b, a + 1, 4), flags: flags(b[a]) })], '40.2': ['analog output status, 16-bit', 3, (b, a) => ({ value: sle(b, a + 1, 2), flags: flags(b[a]) })],
  '41.1': ['analog output, 32-bit', 5, (b, a) => ({ value: sle(b, a, 4), status: b[a + 4] })], '41.2': ['analog output, 16-bit', 3, (b, a) => ({ value: sle(b, a, 2), status: b[a + 2] })],
  '50.1': ['time and date', 6, (b, a) => ({ timeMs: le(b, a, 6) })],
  '60.1': ['class 0 data', 0, null], '60.2': ['class 1 data', 0, null], '60.3': ['class 2 data', 0, null], '60.4': ['class 3 data', 0, null],
  '80.1': ['internal indications, packed', -1, null],
  // i18n-ignore-end
};
function objects(b, at, out) {
  while (at < b.length) {
    if (at + 3 > b.length) { out.error = msg('busanalysis.m.tele.cut_off_in_an_object_2'); return; }
    const key = b[at] + '.' + b[at + 1], q = b[at + 2], def = DNP_OBJECTS[key], h = { group: b[at], variation: b[at + 1], qualifier: q, name: def ? def[0] : null, items: [] };
    at += 3;
    let start = 0, count = 0, prefix = 0;
    if (q === 0x00 || q === 0x01) { const n = q + 1; if (at + 2 * n > b.length) { out.error = msg('busanalysis.m.tele.cut_off_in_a_range'); out.headers.push(h); return; } start = le(b, at, n); count = le(b, at + n, n) - start + 1; at += 2 * n; h.start = start; h.stop = start + count - 1; }
    else if (q === 0x06) count = 0;
    else if (q === 0x07 || q === 0x08) { const n = q - 6; count = le(b, at, n); at += n; }
    else if (q === 0x17 || q === 0x28) { const n = q === 0x17 ? 1 : 2; count = le(b, at, n); at += n; prefix = n; }
    else { h.error = msg('busanalysis.m.tele.a_qualifier_this_add_on'); out.headers.push(h); out.error = h.error; return; }
    h.count = count; out.headers.push(h);
    if (!def) { if (count && q !== 0x06 && out.withData) { h.error = msg('busanalysis.m.tele.an_object_type_this_add'); out.error = h.error; return; } continue; }
    if (!out.withData || def[1] === 0) continue;                              // a read request carries headers only
    if (def[1] === -1) { const n = Math.ceil(count / 8); if (at + n > b.length) { out.error = msg('busanalysis.m.tele.cut_off_in_packed_bits'); return; } for (let i = 0; i < count; i++) h.items.push({ index: start + i, value: (b[at + (i >> 3)] >> (i & 7)) & 1 }); at += n; continue; }
    for (let i = 0; i < count; i++) {
      let index = start + i;
      if (prefix) { if (at + prefix > b.length) { out.error = msg('busanalysis.m.tele.cut_off_in_an_index'); return; } index = le(b, at, prefix); at += prefix; }
      if (at + def[1] > b.length) { out.error = msg('busanalysis.m.tele.cut_off_in_object_of', { n: (i + 1), key }); return; }
      h.items.push({ index, ...def[2](b, at) }); at += def[1];
    }
  }
}
function appDnp(b) {
  if (b.length < 2) return { error: msg('busanalysis.m.tele.application_part_too_short') };
  const fc = b[1], response = fc >= 129, out = { first: !!(b[0] & 0x80), final: !!(b[0] & 0x40), confirm: !!(b[0] & 0x20), unsolicited: !!(b[0] & 0x10), sequence: b[0] & 15, function: fc, functionName: DNP_FUNCTIONS[fc] || null, headers: [] };
  let at = 2;
  if (response) { if (b.length < 4) return { ...out, error: msg('busanalysis.m.tele.no_internal_indications') }; out.indications = { deviceRestart: !!(b[2] & 0x80), deviceTrouble: !!(b[2] & 0x40), needTime: !!(b[2] & 0x10), class1: !!(b[2] & 0x02), class2: !!(b[2] & 0x04), class3: !!(b[2] & 0x08), noFunctionSupport: !!(b[3] & 0x01), objectUnknown: !!(b[3] & 0x02), parameterError: !!(b[3] & 0x04) }; at = 4; }
  out.withData = response || [2, 3, 4, 5, 6].includes(fc);
  objects(b, at, out);
  delete out.withData;
  return out;
}
export function decodeDnp3(bytes) {
  const b = Uint8Array.from(bytes), out = [];
  let at = 0;
  while (at < b.length) {
    if (b[at] !== 0x05 || b[at + 1] !== 0x64) { out.push({ at, error: msg('busanalysis.m.tele.a_frame_must_start_with_2') }); break; }
    if (at + 10 > b.length) { out.push({ at, error: msg('busanalysis.m.tele.cut_off_in_the_header') }); break; }
    const len = b[at + 2], ctrl = b[at + 3], prm = !!(ctrl & 0x40), fn = ctrl & 15, userLen = len - 5;
    const f = { at, length: len, fromMaster: !!(ctrl & 0x80), primary: prm, function: fn, functionName: (prm ? LINK_PRIMARY : LINK_SECONDARY)[fn] || null, destination: le(b, at + 4, 2), source: le(b, at + 6, 2), crcOk: crcDnp(b.subarray(at, at + 8)) === le(b, at + 8, 2) };
    if (prm) { f.frameCountBit = !!(ctrl & 0x20); f.frameCountValid = !!(ctrl & 0x10); } else f.flowControl = !!(ctrl & 0x10);
    if (len < 5) { f.error = msg('busanalysis.m.tele.length_below_5'); out.push(f); break; }
    const user = [];
    let p = at + 10;
    for (let left = userLen; left > 0; left -= 16) {
      const n = Math.min(16, left);
      if (p + n + 2 > b.length) { f.error = msg('busanalysis.m.tele.cut_off_in_the_user'); break; }
      if (crcDnp(b.subarray(p, p + n)) !== le(b, p + n, 2)) f.crcOk = false;
      user.push(...b.subarray(p, p + n)); p += n + 2;
    }
    if (!f.error && user.length) { f.transport = { final: !!(user[0] & 0x80), first: !!(user[0] & 0x40), sequence: user[0] & 0x3f }; if (f.transport.first) f.app = appDnp(Uint8Array.from(user.slice(1))); else f.continuation = user.slice(1); }
    out.push(f);
    if (f.error) break;
    at = p;
  }
  return out;
}
/** buildDnp3({ dest, src, control = 0xC4, app: bytes | null, transport = 0xC0 }) — a link frame with its CRCs; `app` is the application part. */
export function buildDnp3({ dest, src, control = 0xc4, app = null, transport = 0xc0 }) {
  const user = app ? [transport, ...app] : [], head = [0x05, 0x64, 5 + user.length, control, ...putLe(dest, 2), ...putLe(src, 2)], out = [...head, ...putLe(crcDnp(head), 2)];
  if (user.length > 250) throw new Error(msg('busanalysis.m.tele.more_than_250_bytes_of'));
  for (let i = 0; i < user.length; i += 16) { const blk = user.slice(i, i + 16); out.push(...blk, ...putLe(crcDnp(blk), 2)); }
  return Uint8Array.from(out);
}
