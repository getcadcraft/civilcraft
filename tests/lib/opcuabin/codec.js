/* SPDX-License-Identifier: Apache-2.0 */
/**
 * codec.js — OPC UA binary encoding and the TCP message layer, written from the public OPC UA specification (0.12 EC.19).
 * Source: OPC Foundation, "OPC UA Part 6: Mappings", reference.opcfoundation.org/Core/Part6 (5.2 built-in types, 6.7 UA Secure Conversation,
 * 7.1 UA TCP), "Part 4: Services" (request / response layouts). Numeric ids of the request / response types: Opc.Ua.NodeIds.csv of the public
 * UA-Nodeset (checked 2026-11-25: OpenSecureChannelRequest 446 / Response 449, CloseSecureChannelRequest 452, CreateSessionRequest 461 / 464,
 * ActivateSessionRequest 467 / 470, CloseSessionRequest 473 / 476, BrowseRequest 527 / 530, ReadRequest 631 / 634, WriteRequest 673 / 676,
 * ServiceFault 397, AnonymousIdentityToken 321). SecurityPolicy None only: no signing, no encryption, no certificates; one chunk per message.
 *
 * Little-endian throughout. Int64 / UInt64 / DateTime are BigInt (64-bit, never a double). A String is an Int32 byte length (-1 = null) and UTF-8.
 * NodeId: the smallest of two-byte (0x00, id <= 255, namespace 0), four-byte (0x01, namespace <= 255, id <= 65535), numeric (0x02), string (0x03),
 * guid (0x04), opaque (0x05). Guid: Data1 UInt32, Data2 UInt16, Data3 UInt16 (little-endian), Data4 eight bytes in order.
 *
 *   Writer / Reader                    the stream classes
 *   parseNodeId('ns=2;s=Cell/Temp'), nodeIdString(id)     NodeId as { ns, type: 'numeric'|'string'|'guid'|'opaque', id }
 *   frame(type, body) / UaFrames       'HEL' 'ACK' 'ERR' 'OPN' 'MSG' 'CLO' + 'F' + size (UInt32), and the stream splitter
 *   encodeVariant / decodeVariant      scalars and arrays of Boolean … ByteString;  encodeDataValue / decodeDataValue
 *   requestHeader / responseHeader, the service bodies (see the end of the file)
 */
import { msg } from './msgs.js';
export class UaError extends Error { constructor(code, text, status) { super(text); this.code = code; if (status !== undefined) this.status = status; } }

export const ID = {
  OpenSecureChannelRequest: 446, OpenSecureChannelResponse: 449, CloseSecureChannelRequest: 452,
  CreateSessionRequest: 461, CreateSessionResponse: 464, ActivateSessionRequest: 467, ActivateSessionResponse: 470, CloseSessionRequest: 473, CloseSessionResponse: 476,
  BrowseRequest: 527, BrowseResponse: 530, ReadRequest: 631, ReadResponse: 634, WriteRequest: 673, WriteResponse: 676, ServiceFault: 397, AnonymousIdentityToken: 321,
  GetEndpointsRequest: 428, FindServersRequest: 422, BrowseNextRequest: 533, TranslateBrowsePathsRequest: 554, CallRequest: 712,
};
export const POLICY_NONE = 'http://opcfoundation.org/UA/SecurityPolicy#None';
export const TICKS_1601_TO_1970_MS = 11644473600000n;

/** Status codes used here (Part 6 Annex A / StatusCodes.csv). */
export const STATUS = {
  Good: 0, BadUnexpectedError: 0x80010000, BadInternalError: 0x80020000, BadTimeout: 0x800A0000, BadServiceUnsupported: 0x800B0000, BadSecurityChecksFailed: 0x80130000,
  BadIdentityTokenInvalid: 0x80200000, BadUserAccessDenied: 0x801F0000, BadSessionIdInvalid: 0x80250000, BadSessionNotActivated: 0x80270000, BadNodeIdUnknown: 0x80340000,
  BadAttributeIdInvalid: 0x80350000, BadNotWritable: 0x803B0000, BadTypeMismatch: 0x80740000, BadTcpMessageTypeInvalid: 0x807E0000, BadSecurityPolicyRejected: 0x80550000,
};
const STATUS_NAME = Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [v, k]));
export const statusText = (c) => (STATUS_NAME[c >>> 0] || '0x' + (c >>> 0).toString(16).toUpperCase().padStart(8, '0'));
export const isGood = (c) => ((c >>> 0) & 0xc0000000) === 0;

const BUILTIN = { Boolean: 1, SByte: 2, Byte: 3, Int16: 4, UInt16: 5, Int32: 6, UInt32: 7, Int64: 8, UInt64: 9, Float: 10, Double: 11, String: 12, DateTime: 13, Guid: 14, ByteString: 15 };
export const BUILTIN_NAME = Object.fromEntries(Object.entries(BUILTIN).map(([k, v]) => [v, k]));
const te = new TextEncoder(), td = new TextDecoder('utf-8', { fatal: false });

export class Writer {
  constructor() { this.buf = new Uint8Array(256); this.n = 0; this.dv = new DataView(this.buf.buffer); }
  _need(k) { if (this.n + k > this.buf.length) { const b = new Uint8Array(Math.max(this.buf.length * 2, this.n + k)); b.set(this.buf.subarray(0, this.n)); this.buf = b; this.dv = new DataView(b.buffer); } }
  u8(v) { this._need(1); this.buf[this.n++] = v & 255; return this; }
  u16(v) { this._need(2); this.dv.setUint16(this.n, v, true); this.n += 2; return this; }
  u32(v) { this._need(4); this.dv.setUint32(this.n, v >>> 0, true); this.n += 4; return this; }
  i32(v) { this._need(4); this.dv.setInt32(this.n, v, true); this.n += 4; return this; }
  i64(v) { this._need(8); this.dv.setBigInt64(this.n, BigInt(v), true); this.n += 8; return this; }
  u64(v) { this._need(8); this.dv.setBigUint64(this.n, BigInt(v), true); this.n += 8; return this; }
  f32(v) { this._need(4); this.dv.setFloat32(this.n, v, true); this.n += 4; return this; }
  f64(v) { this._need(8); this.dv.setFloat64(this.n, v, true); this.n += 8; return this; }
  raw(b) { this._need(b.length); this.buf.set(b, this.n); this.n += b.length; return this; }
  str(s) { if (s === null || s === undefined) return this.i32(-1); const b = te.encode(String(s)); this.i32(b.length); return this.raw(b); }
  bytes(b) { if (b === null || b === undefined) return this.i32(-1); this.i32(b.length); return this.raw(b); }
  bool(v) { return this.u8(v ? 1 : 0); }
  guid(g) { const h = String(g).replace(/-/g, ''); if (!/^[0-9a-fA-F]{32}$/.test(h)) throw new UaError('guid', msg('ccopcua.codec.guid', { value: g })); const B = []; for (let i = 0; i < 16; i++) B.push(parseInt(h.substr(i * 2, 2), 16)); this.raw(Uint8Array.from([B[3], B[2], B[1], B[0], B[5], B[4], B[7], B[6], ...B.slice(8)])); return this; }
  dateTime(t) { return this.i64(t); }
  nodeId(n) {
    const { ns, type, id } = typeof n === 'string' ? parseNodeId(n) : n;
    if (type === 'numeric') {
      if (ns === 0 && id <= 255) return this.u8(0).u8(id);
      if (ns <= 255 && id <= 65535) return this.u8(1).u8(ns).u16(id);
      return this.u8(2).u16(ns).u32(id);
    }
    if (type === 'string') return this.u8(3).u16(ns).str(id);
    if (type === 'guid') return this.u8(4).u16(ns).guid(id);
    return this.u8(5).u16(ns).bytes(id);
  }
  localizedText(t) { const text = typeof t === 'string' ? t : t && t.text, locale = t && typeof t === 'object' ? t.locale : null; let m = 0; if (locale) m |= 1; if (text) m |= 2; this.u8(m); if (m & 1) this.str(locale); if (m & 2) this.str(text); return this; }
  qualifiedName(ns, name) { return this.u16(ns).str(name); }
  array(items, fn) { if (items === null || items === undefined) return this.i32(-1); this.i32(items.length); for (const x of items) fn(this, x); return this; }
  out() { return this.buf.slice(0, this.n); }
}

export class Reader {
  constructor(b, o = 0) { this.b = b; this.o = o; this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  get left() { return this.b.length - this.o; }
  _t(k) { if (this.o + k > this.b.length) throw new UaError('short', msg('ccopcua.codec.short')); }
  u8() { this._t(1); return this.b[this.o++]; }
  u16() { this._t(2); const v = this.dv.getUint16(this.o, true); this.o += 2; return v; }
  u32() { this._t(4); const v = this.dv.getUint32(this.o, true); this.o += 4; return v; }
  i32() { this._t(4); const v = this.dv.getInt32(this.o, true); this.o += 4; return v; }
  i64() { this._t(8); const v = this.dv.getBigInt64(this.o, true); this.o += 8; return v; }
  u64() { this._t(8); const v = this.dv.getBigUint64(this.o, true); this.o += 8; return v; }
  f32() { this._t(4); const v = this.dv.getFloat32(this.o, true); this.o += 4; return v; }
  f64() { this._t(8); const v = this.dv.getFloat64(this.o, true); this.o += 8; return v; }
  take(n) { this._t(n); const v = this.b.slice(this.o, this.o + n); this.o += n; return v; }
  bool() { return this.u8() !== 0; }
  str() { const n = this.i32(); if (n < 0) return null; return td.decode(this.take(n)); }
  bytes() { const n = this.i32(); if (n < 0) return null; return this.take(n); }
  guid() { const b = this.take(16), h = (x) => x.toString(16).padStart(2, '0'); return ([b[3], b[2], b[1], b[0]].map(h).join('') + '-' + [b[5], b[4]].map(h).join('') + '-' + [b[7], b[6]].map(h).join('') + '-' + [b[8], b[9]].map(h).join('') + '-' + [...b.slice(10)].map(h).join('')).toUpperCase(); }
  /** A NodeId; with `expanded` the namespace-uri and server-index flags are read as well (ExpandedNodeId). */
  nodeId(expanded = false) {
    const e = this.u8(), k = e & 0x3f; let r;
    if (k === 0) r = { ns: 0, type: 'numeric', id: this.u8() };
    else if (k === 1) { const ns = this.u8(); r = { ns, type: 'numeric', id: this.u16() }; }
    else if (k === 2) { const ns = this.u16(); r = { ns, type: 'numeric', id: this.u32() }; }
    else if (k === 3) { const ns = this.u16(); r = { ns, type: 'string', id: this.str() }; }
    else if (k === 4) { const ns = this.u16(); r = { ns, type: 'guid', id: this.guid() }; }
    else if (k === 5) { const ns = this.u16(); r = { ns, type: 'opaque', id: this.bytes() }; }
    else throw new UaError('nodeid', msg('ccopcua.codec.nodeid.encoding', { encoding: e }));
    if (expanded) { if (e & 0x80) r.uri = this.str(); if (e & 0x40) r.server = this.u32(); }
    return r;
  }
  localizedText() { const m = this.u8(); let locale = null, text = null; if (m & 1) locale = this.str(); if (m & 2) text = this.str(); return { locale, text }; }
  qualifiedName() { const ns = this.u16(); return { ns, name: this.str() }; }
  array(fn) { const n = this.i32(); if (n < 0) return null; if (n > this.left) throw new UaError('short', msg('ccopcua.codec.array')); const out = []; for (let i = 0; i < n; i++) out.push(fn(this)); return out; }
}

/** 'i=85', 'ns=2;s=Cell/Temp', 'ns=1;i=1025', 'ns=3;g=72962B91-FA75-4AE6-8D28-B404DC7DAF63' → NodeId. */
export function parseNodeId(text) {
  if (typeof text === 'object' && text) return text;
  const m = /^(?:ns=(\d+);)?([isgb])=(.*)$/s.exec(String(text)); if (!m) throw new UaError('nodeid', msg('ccopcua.codec.nodeid.bad', { text }));
  const ns = m[1] ? +m[1] : 0; if (ns > 65535) throw new UaError('nodeid', msg('ccopcua.codec.nodeid.namespace'));
  if (m[2] === 'i') { const id = Number(m[3]); if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) throw new UaError('nodeid', msg('ccopcua.codec.nodeid.numeric')); return { ns, type: 'numeric', id }; }
  if (m[2] === 's') return { ns, type: 'string', id: m[3] };
  if (m[2] === 'g') return { ns, type: 'guid', id: m[3].toUpperCase() };
  const raw = atob(m[3]); return { ns, type: 'opaque', id: Uint8Array.from(raw, (c) => c.charCodeAt(0)) };
}
export function nodeIdString(n) {
  const p = n.ns ? 'ns=' + n.ns + ';' : '';
  return n.type === 'numeric' ? p + 'i=' + n.id : n.type === 'string' ? p + 's=' + n.id : n.type === 'guid' ? p + 'g=' + n.id : p + 'b=' + btoa(String.fromCharCode(...n.id));
}

/** DateTime ticks (100 ns since 1601-01-01 UTC) from Unix milliseconds, and back (milliseconds as a Number). */
export const ticksFromMs = (ms) => (BigInt(Math.round(ms)) + TICKS_1601_TO_1970_MS) * 10000n;
export const msFromTicks = (t) => Number(BigInt(t) / 10000n - TICKS_1601_TO_1970_MS);

// ---- Variant, DataValue ----------------------------------------------------------------------------------------------------------
function putScalar(w, type, v) {
  switch (type) {
    case 'Boolean': return w.bool(v); case 'SByte': return w.u8(v); case 'Byte': return w.u8(v);
    case 'Int16': return w.u16(v & 0xffff); case 'UInt16': return w.u16(v); case 'Int32': return w.i32(v); case 'UInt32': return w.u32(v);
    case 'Int64': return w.i64(v); case 'UInt64': return w.u64(v); case 'Float': return w.f32(v); case 'Double': return w.f64(v);
    case 'String': return w.str(v); case 'DateTime': return w.dateTime(v); case 'Guid': return w.guid(v); case 'ByteString': return w.bytes(v);
    default: throw new UaError('type', msg('ccopcua.codec.type.write', { type }));
  }
}
function getScalar(r, id) {
  switch (id) {
    case 1: return r.bool(); case 2: { const v = r.u8(); return v > 127 ? v - 256 : v; } case 3: return r.u8();
    case 4: { const v = r.u16(); return v > 32767 ? v - 65536 : v; } case 5: return r.u16(); case 6: return r.i32(); case 7: return r.u32();
    case 8: return r.i64(); case 9: return r.u64(); case 10: return r.f32(); case 11: return r.f64(); case 12: return r.str(); case 13: return r.i64();
    case 14: return r.guid(); case 15: return r.bytes();
    case 17: return r.nodeId(); case 19: return r.u32(); case 20: return r.qualifiedName(); case 21: return r.localizedText();
    default: throw new UaError('type', msg('ccopcua.codec.type.read', { id }));
  }
}
const RANGE = { SByte: [-128, 127], Byte: [0, 255], Int16: [-32768, 32767], UInt16: [0, 65535], Int32: [-2147483648, 2147483647], UInt32: [0, 4294967295] };
/** { type: 'Double', value: 1.5 } (or `array: true` with an array value) → Variant bytes. Whole numbers are range-checked: nothing wraps silently. */
export function encodeVariant(w, { type, value, array = false }) {
  const id = BUILTIN[type]; if (!id) throw new UaError('type', msg('ccopcua.codec.type.unknown', { type }));
  const chk = (v) => { if (RANGE[type] && (!Number.isInteger(v) || v < RANGE[type][0] || v > RANGE[type][1])) throw new UaError('range', msg('ccopcua.codec.range', { type, min: RANGE[type][0], max: RANGE[type][1], value: v })); if ((type === 'Int64' || type === 'UInt64') && typeof v === 'number' && !Number.isSafeInteger(v)) throw new UaError('range', msg('ccopcua.codec.bigint')); return v; };
  if (array) { w.u8(id | 0x80); w.i32(value.length); for (const v of value) putScalar(w, type, chk(v)); } else { w.u8(id); putScalar(w, type, chk(value)); }
  return w;
}
export function decodeVariant(r) {
  const m = r.u8(), id = m & 0x3f;
  if (id === 0) return { type: 'Null', value: null };
  const one = () => getScalar(r, id), type = BUILTIN_NAME[id] || ({ 17: 'NodeId', 19: 'StatusCode', 20: 'QualifiedName', 21: 'LocalizedText' }[id]) || 'Type' + id;
  if (m & 0x80) { const n = r.i32(); const value = []; if (n > r.left) throw new UaError('short', msg('ccopcua.codec.array')); for (let i = 0; i < Math.max(n, 0); i++) value.push(one()); if (m & 0x40) r.array((q) => q.i32()); return { type, array: true, value }; }
  return { type, value: one() };
}
/** DataValue: mask 0x01 value, 0x02 status, 0x04 source timestamp, 0x08 server timestamp (picoseconds 0x10 / 0x20 read and dropped). */
export function encodeDataValue(w, dv) {
  let m = 0; if (dv.variant) m |= 1; if (dv.status) m |= 2; if (dv.sourceTimestamp !== undefined) m |= 4; if (dv.serverTimestamp !== undefined) m |= 8;
  w.u8(m); if (m & 1) encodeVariant(w, dv.variant); if (m & 2) w.u32(dv.status); if (m & 4) w.dateTime(dv.sourceTimestamp); if (m & 8) w.dateTime(dv.serverTimestamp); return w;
}
export function decodeDataValue(r) {
  const m = r.u8(), out = { status: 0 };
  if (m & 1) { const v = decodeVariant(r); out.type = v.type; out.value = v.value; if (v.array) out.array = true; }
  if (m & 2) out.status = r.u32();
  if (m & 4) out.sourceTimestamp = r.i64(); if (m & 0x10) r.u16(); if (m & 8) out.serverTimestamp = r.i64(); if (m & 0x20) r.u16();
  return out;
}
/** DiagnosticInfo: read and dropped (nothing here uses it). */
export function skipDiagnostic(r) {
  const m = r.u8(); if (m & 1) r.i32(); if (m & 2) r.i32(); if (m & 4) r.i32(); if (m & 8) r.i32(); if (m & 0x10) r.str(); if (m & 0x20) r.u32(); if (m & 0x40) skipDiagnostic(r);
}

// ---- the TCP message layer (Part 6 7.1.2) ----------------------------------------------------------------------------------------
const TYPES = ['HEL', 'ACK', 'ERR', 'RHE', 'OPN', 'CLO', 'MSG'];
/** type ('HEL'…) + body → the whole message, chunk type 'F'. */
export function frame(type, body) {
  if (!TYPES.includes(type)) throw new UaError('type', msg('ccopcua.codec.message.type', { type }));
  const w = new Writer(); w.raw(te.encode(type)).u8(0x46).u32(body.length + 8).raw(body); return w.out();
}
export const MAX_MESSAGE = 1 << 20;
/** Splits a TCP byte stream into whole messages { type, chunk, body }. The size field says where each ends. */
export class UaFrames {
  constructor() { this.buf = new Uint8Array(0); }
  push(chunk) {
    const c = chunk instanceof Uint8Array ? chunk : Uint8Array.from(chunk), n = new Uint8Array(this.buf.length + c.length); n.set(this.buf); n.set(c, this.buf.length); this.buf = n;
    const out = [];
    for (;;) {
      if (this.buf.length < 8) break;
      const type = String.fromCharCode(this.buf[0], this.buf[1], this.buf[2]), size = new DataView(this.buf.buffer, this.buf.byteOffset).getUint32(4, true);
      if (!TYPES.includes(type) || size < 8 || size > MAX_MESSAGE) throw new UaError('frame', msg('ccopcua.codec.frame', { type, size }));
      if (this.buf.length < size) break;
      out.push({ type, chunk: String.fromCharCode(this.buf[3]), body: this.buf.slice(8, size) }); this.buf = this.buf.slice(size);
    }
    return out;
  }
}

// ---- headers and services (Part 4 7.33 RequestHeader, 7.34 ResponseHeader; services 5.5 to 5.10) -----------------------------------
/** RequestHeader: AuthenticationToken, Timestamp, RequestHandle, ReturnDiagnostics (0), AuditEntryId (null), TimeoutHint, AdditionalHeader (empty ExtensionObject). */
export function requestHeader(w, { token = { ns: 0, type: 'numeric', id: 0 }, handle = 1, timeoutHint = 0, now = 0n } = {}) {
  w.nodeId(token).dateTime(now).u32(handle).u32(0).str(null).u32(timeoutHint).nodeId({ ns: 0, type: 'numeric', id: 0 }).u8(0); return w;
}
export function readRequestHeader(r) {
  const token = r.nodeId(), timestamp = r.i64(), handle = r.u32(), diag = r.u32(), audit = r.str(), timeoutHint = r.u32(); r.nodeId(); const enc = r.u8(); if (enc === 1 || enc === 2) r.bytes();
  return { token, timestamp, handle, diag, audit, timeoutHint };
}
/** ResponseHeader: Timestamp, RequestHandle, ServiceResult, ServiceDiagnostics (empty), StringTable (empty), AdditionalHeader (empty). */
export function responseHeader(w, { handle = 0, result = 0, now = 0n } = {}) {
  w.dateTime(now).u32(handle).u32(result).u8(0).i32(-1).nodeId({ ns: 0, type: 'numeric', id: 0 }).u8(0); return w;
}
export function readResponseHeader(r) {
  const timestamp = r.i64(), handle = r.u32(), result = r.u32(); skipDiagnostic(r); r.array((q) => q.str()); r.nodeId(); const enc = r.u8(); if (enc === 1 || enc === 2) r.bytes();
  return { timestamp, handle, result };
}

/** A secure-channel message: MSG / CLO carry channel id, token id, sequence number, request id, then the type id and the service. */
export function secureMessage(type, { channelId, tokenId, seq, requestId, typeId, body }) {
  const w = new Writer(); w.u32(channelId).u32(tokenId).u32(seq).u32(requestId).nodeId({ ns: 0, type: 'numeric', id: typeId }).raw(body); return frame(type, w.out());
}
export function readSecureMessage(body) {
  const r = new Reader(body); const channelId = r.u32(), tokenId = r.u32(), seq = r.u32(), requestId = r.u32(), t = r.nodeId();
  return { channelId, tokenId, seq, requestId, typeId: t.ns === 0 && t.type === 'numeric' ? t.id : -1, r };
}
export function openMessage(type, { channelId = 0, policy = POLICY_NONE, seq, requestId, typeId, body }) {
  const w = new Writer(); w.u32(channelId).str(policy).bytes(null).bytes(null).u32(seq).u32(requestId).nodeId({ ns: 0, type: 'numeric', id: typeId }).raw(body); return frame(type, w.out());
}
export function readOpenMessage(body) {
  const r = new Reader(body); const channelId = r.u32(), policy = r.str(); r.bytes(); r.bytes(); const seq = r.u32(), requestId = r.u32(), t = r.nodeId();
  return { channelId, policy, seq, requestId, typeId: t.ns === 0 && t.type === 'numeric' ? t.id : -1, r };
}

export function hello(endpointUrl, { receive = 65536, send = 65536 } = {}) {
  const w = new Writer(); w.u32(0).u32(receive).u32(send).u32(0).u32(0).str(endpointUrl); return frame('HEL', w.out());
}
export function readAck(body) { const r = new Reader(body); return { version: r.u32(), receive: r.u32(), send: r.u32(), maxMessage: r.u32(), maxChunks: r.u32() }; }
export function ack({ receive = 65536, send = 65536 } = {}) { const w = new Writer(); w.u32(0).u32(receive).u32(send).u32(0).u32(0); return frame('ACK', w.out()); }
export function errMessage(status, reason) { const w = new Writer(); w.u32(status).str(reason); return frame('ERR', w.out()); }
export function readErr(body) { const r = new Reader(body); const status = r.u32(); return { status, reason: r.str() }; }

// OpenSecureChannel (6.7.2 / Part 4 5.5.2)
export function openChannelRequest(h, { lifetime = 600000 } = {}) { const w = new Writer(); requestHeader(w, h); w.u32(0).u32(0).u32(1).bytes(null).u32(lifetime); return w.out(); }   // client version 0, Issue, mode None, no nonce
export function readOpenChannelRequest(r) { const header = readRequestHeader(r); return { header, requestType: (r.u32(), r.u32()), mode: r.u32(), nonce: r.bytes(), lifetime: r.u32() }; }
export function openChannelResponse(h, { channelId, tokenId, lifetime, now = 0n }) { const w = new Writer(); responseHeader(w, h); w.u32(0).u32(channelId).u32(tokenId).dateTime(now).u32(lifetime).bytes(null); return w.out(); }
export function readOpenChannelResponse(r) { const header = readResponseHeader(r); r.u32(); return { header, channelId: r.u32(), tokenId: r.u32(), createdAt: r.i64(), lifetime: r.u32(), nonce: r.bytes() }; }

// CreateSession / ActivateSession / CloseSession (Part 4 5.6)
const nullNode = { ns: 0, type: 'numeric', id: 0 };
function appDescription(w, d) { w.str(d.uri).str(d.product).localizedText(d.name).u32(d.type).str(null).str(null).i32(-1); }
function readAppDescription(r) { const a = { uri: r.str(), product: r.str(), name: r.localizedText().text, type: (r.u32()) }; r.str(); r.str(); r.array((q) => q.str()); return a; }
export function createSessionRequest(h, { endpointUrl, name = 'CadCraft session', timeoutMs = 60000, clientUri = 'urn:cadcraft:client' }) {
  const w = new Writer(); requestHeader(w, h);
  appDescription(w, { uri: clientUri, product: 'urn:cadcraft:studio', name: 'CadCraft', type: 1 });   // ApplicationType Client = 1
  w.str(null).str(endpointUrl).str(name).bytes(te.encode('cadcraft-nonce-0123456789abcdef')).bytes(null).f64(timeoutMs).u32(0);
  return w.out();
}
export function readCreateSessionRequest(r) {
  const header = readRequestHeader(r); const client = readAppDescription(r), serverUri = r.str(), endpointUrl = r.str(), name = r.str(), nonce = r.bytes(), cert = r.bytes(), timeout = r.f64(), maxResponse = r.u32();
  return { header, client, serverUri, endpointUrl, name, nonce, cert, timeout, maxResponse };
}
export function createSessionResponse(h, { sessionId, token, timeoutMs, endpoints }) {
  const w = new Writer(); responseHeader(w, h); w.nodeId(sessionId).nodeId(token).f64(timeoutMs).bytes(te.encode('server-nonce-0123456789abcdef-xx')).bytes(null);
  w.array(endpoints, (q, e) => {
    q.str(e.url); appDescription(q, { uri: e.serverUri, product: e.serverUri, name: e.serverName, type: 0 }); q.bytes(null).u32(1).str(POLICY_NONE);   // SecurityMode None = 1
    q.array(e.tokens, (t, p) => t.str(p.id).u32(p.type).str(null).str(null).str(null)); q.str('http://opcfoundation.org/UA-Profile/Transport/uatcp-uasc-uabinary').u8(0);
  });
  w.i32(0); w.str(null).bytes(null); w.u32(0);   // no software certificates, empty ServerSignature, MaxRequestMessageSize 0 = no limit
  return w.out();
}
export function readCreateSessionResponse(r) {
  const header = readResponseHeader(r); const sessionId = r.nodeId(), token = r.nodeId(), timeoutMs = r.f64(); r.bytes(); r.bytes();
  const endpoints = r.array((q) => { const e = { url: q.str() }; e.server = readAppDescription(q); q.bytes(); e.mode = q.u32(); e.policy = q.str(); e.tokens = q.array((t) => { const p = { id: t.str(), type: t.u32() }; t.str(); t.str(); t.str(); return p; }) || []; q.str(); e.level = q.u8(); return e; }) || [];
  return { header, sessionId, token, timeoutMs, endpoints };
}
/** ActivateSession with an AnonymousIdentityToken (type id 321 = 0x0141, binary body: PolicyId). */
export function activateSessionRequest(h, { policyId }) {
  const w = new Writer(); requestHeader(w, h); w.str(null).bytes(null).i32(-1).i32(-1);
  const body = new Writer(); body.str(policyId);
  w.nodeId({ ns: 0, type: 'numeric', id: ID.AnonymousIdentityToken }).u8(1).bytes(body.out()); w.str(null).bytes(null);
  return w.out();
}
export function readActivateSessionRequest(r) {
  const header = readRequestHeader(r); r.str(); r.bytes(); r.array((q) => q.bytes()); r.array((q) => q.str());
  const t = r.nodeId(), enc = r.u8(); let policyId = null; if (enc === 1) { const b = r.bytes(); policyId = new Reader(b).str(); }
  r.str(); r.bytes();
  return { header, tokenType: t.ns === 0 && t.type === 'numeric' ? t.id : -1, policyId };
}
export function activateSessionResponse(h) { const w = new Writer(); responseHeader(w, h); w.bytes(null).i32(-1).i32(-1); return w.out(); }
export function readActivateSessionResponse(r) { const header = readResponseHeader(r); r.bytes(); const results = r.array((q) => q.u32()) || []; return { header, results }; }
export function closeSessionRequest(h) { const w = new Writer(); requestHeader(w, h); w.bool(true); return w.out(); }
export function closeSessionResponse(h) { const w = new Writer(); responseHeader(w, h); return w.out(); }

// Browse (Part 4 5.8.2). NodeClass: 1 Object, 2 Variable, 4 Method, 8 ObjectType, 16 VariableType, 32 ReferenceType, 64 DataType, 128 View.
export const NODE_CLASS = { 1: 'Object', 2: 'Variable', 4: 'Method', 8: 'ObjectType', 16: 'VariableType', 32: 'ReferenceType', 64: 'DataType', 128: 'View' };
export function browseRequest(h, { nodes, maxRefs = 0 }) {
  const w = new Writer(); requestHeader(w, h); w.nodeId(nullNode).dateTime(0n).u32(0).u32(maxRefs);
  w.array(nodes, (q, n) => { q.nodeId(n).u32(0).nodeId({ ns: 0, type: 'numeric', id: 33 }).bool(true).u32(0).u32(0x3f); });   // forward, HierarchicalReferences and subtypes, all result fields
  return w.out();
}
export function readBrowseRequest(r) {
  const header = readRequestHeader(r); r.nodeId(); r.i64(); r.u32(); const maxRefs = r.u32();
  const nodes = r.array((q) => { const n = q.nodeId(); const dir = q.u32(), ref = q.nodeId(), sub = q.bool(), mask = q.u32(), res = q.u32(); return { node: n, dir, ref, sub, mask, res }; }) || [];
  return { header, maxRefs, nodes };
}
export function browseResponse(h, results) {
  const w = new Writer(); responseHeader(w, h);
  w.array(results, (q, res) => { q.u32(res.status).bytes(null); q.array(res.refs, (x, f) => { x.nodeId(f.refType).bool(true).nodeId(f.node).qualifiedName(f.browseNs, f.browseName).localizedText(f.displayName).u32(f.nodeClass).nodeId(f.typeDef); }); });
  w.i32(-1); return w.out();
}
export function readBrowseResponse(r) {
  const header = readResponseHeader(r);
  const results = r.array((q) => { const status = q.u32(); q.bytes(); const refs = q.array((x) => { const refType = x.nodeId(), fwd = x.bool(), node = x.nodeId(true), bn = x.qualifiedName(), dn = x.localizedText(), nc = x.u32(), td2 = x.nodeId(true); return { refType, forward: fwd, nodeId: nodeIdString(node), browseName: bn.name, displayName: dn.text, nodeClass: NODE_CLASS[nc] || String(nc), typeDefinition: nodeIdString(td2) }; }) || []; return { status, refs }; }) || [];
  return { header, results };
}

// Read (5.10.2) and Write (5.10.4). Attribute ids: 1 NodeId, 2 NodeClass, 3 BrowseName, 4 DisplayName, 13 Value, 14 DataType.
export const ATTR = { NodeId: 1, NodeClass: 2, BrowseName: 3, DisplayName: 4, Value: 13, DataType: 14 };
export function readRequest(h, { items }) {
  const w = new Writer(); requestHeader(w, h); w.f64(0).u32(3);   // MaxAge 0, TimestampsToReturn Neither (3)
  w.array(items, (q, it) => { q.nodeId(it.node).u32(it.attr).str(null).qualifiedName(0, null); }); return w.out();
}
export function readReadRequest(r) { const header = readRequestHeader(r); r.f64(); const ts = r.u32(); const items = r.array((q) => { const node = q.nodeId(), attr = q.u32(); q.str(); q.qualifiedName(); return { node, attr }; }) || []; return { header, ts, items }; }
export function readResponse(h, values) { const w = new Writer(); responseHeader(w, h); w.array(values, (q, v) => encodeDataValue(q, v)); w.i32(-1); return w.out(); }
export function readReadResponse(r) { const header = readResponseHeader(r); const values = r.array((q) => decodeDataValue(q)) || []; return { header, values }; }
export function writeRequest(h, { items }) {
  const w = new Writer(); requestHeader(w, h);
  w.array(items, (q, it) => { q.nodeId(it.node).u32(it.attr || ATTR.Value).str(null); encodeDataValue(q, { variant: { type: it.type, value: it.value, array: it.array } }); }); return w.out();
}
export function readWriteRequest(r) { const header = readRequestHeader(r); const items = r.array((q) => { const node = q.nodeId(), attr = q.u32(); q.str(); const v = decodeDataValue(q); return { node, attr, value: v }; }) || []; return { header, items }; }
export function writeResponse(h, results) { const w = new Writer(); responseHeader(w, h); w.array(results, (q, s) => q.u32(s)); w.i32(-1); return w.out(); }
export function readWriteResponse(r) { const header = readResponseHeader(r); const results = r.array((q) => q.u32()) || []; return { header, results }; }
export function serviceFault(h) { const w = new Writer(); responseHeader(w, h); return w.out(); }
export function closeChannelRequest(h) { const w = new Writer(); requestHeader(w, h); return w.out(); }
