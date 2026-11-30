/* SPDX-License-Identifier: Apache-2.0 */
/**
 * doip.js — diagnostic communication over IP, built and decoded (0.12 EC.20.2). DOM-free.
 *
 * NOT CHECKED AGAINST THE STANDARD: the layouts are those of ISO 13400-2 as repeated in public descriptions and open tool
 * documentation; we do not hold the standard and did not read it. `CHECKED_AGAINST_STANDARD` is false and the panel says so.
 *
 * Header, 8 bytes, most significant byte first: protocol version (8) · its bitwise inverse (8) · payload type (16) · payload length (32).
 * Carried on UDP port 13400 (vehicle discovery) and TCP port 13400 (routing and diagnostic messages).
 *
 *   decode(bytes) → { messages: [{ version, type, typeName, length, fields, userData?, uds?, problems }], rest }
 *   build(typeName | number, fields, { version = 2 }) → Uint8Array
 */
import { concat, u16be, u32be } from './bytes.js';
import * as diag from './diag.js';
import { msg } from './messages.js';

export const CHECKED_AGAINST_STANDARD = false;
export const TYPES = { 0x0000: 'generic negative acknowledge', 0x0001: 'vehicle identification request', 0x0002: 'vehicle identification request with EID', 0x0003: 'vehicle identification request with VIN', 0x0004: 'vehicle announcement', 0x0005: 'routing activation request', 0x0006: 'routing activation response', 0x0007: 'alive check request', 0x0008: 'alive check response', 0x4001: 'entity status request', 0x4002: 'entity status response', 0x4003: 'power mode request', 0x4004: 'power mode response', 0x8001: 'diagnostic message', 0x8002: 'diagnostic message positive acknowledge', 0x8003: 'diagnostic message negative acknowledge' };
export const NACK = { 0: 'incorrect pattern', 1: 'unknown payload type', 2: 'message too large', 3: 'out of memory', 4: 'invalid payload length' };
export const ROUTING = { 0x00: 'unknown source address', 0x01: 'no free socket', 0x02: 'wrong source address for this socket', 0x03: 'source address already registered', 0x04: 'not authenticated', 0x05: 'rejected: confirmation missing', 0x06: 'unsupported activation type', 0x10: 'routing activated', 0x11: 'routing will be activated after confirmation' };
export const DIAG_NACK = { 2: 'invalid source address', 3: 'unknown target address', 4: 'diagnostic message too large', 5: 'out of memory', 6: 'target unreachable', 7: 'unknown network', 8: 'transport protocol error' };
const NUM = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, Number(k)]));
const hex2 = (n) => '0x' + n.toString(16).toUpperCase().padStart(4, '0');
const ascii = (b) => String.fromCharCode(...b);
const hex = (b) => Array.from(b, (x) => x.toString(16).toUpperCase().padStart(2, '0')).join('');
const u16 = (b, o) => (b[o] << 8) | b[o + 1];

export function build(type, f = {}, { version = 2 } = {}) {
  const t = typeof type === 'number' ? type : NUM[type];
  if (t === undefined) throw new Error(msg('busanalysis.m.doip.unknown_doip_payload_type', { type }));
  const eid = (s) => Uint8Array.from((s || '000000000000').match(/../g).map((h) => parseInt(h, 16)));
  let p = [];
  switch (t) {
    case 0x0000: p = [f.code ?? 0]; break;
    case 0x0002: p = [...eid(f.eid)]; break;
    case 0x0003: p = [...Array.from(String(f.vin || 'CADCRAFT000000001').padEnd(17, '0').slice(0, 17), (c) => c.charCodeAt(0))]; break;
    case 0x0004: p = [...Array.from(String(f.vin || 'CADCRAFT000000001').padEnd(17, '0').slice(0, 17), (c) => c.charCodeAt(0)), ...u16be(f.logicalAddress ?? 0x0e80), ...eid(f.eid), ...eid(f.gid), f.furtherAction ?? 0]; break;
    case 0x0005: p = [...u16be(f.source ?? 0x0e00), f.activationType ?? 0, 0, 0, 0, 0]; break;
    case 0x0006: p = [...u16be(f.tester ?? 0x0e00), ...u16be(f.entity ?? 0x0e80), f.code ?? 0x10, 0, 0, 0, 0]; break;
    case 0x0008: p = [...u16be(f.source ?? 0x0e00)]; break;
    case 0x4002: p = [f.nodeType ?? 0, f.maxSockets ?? 1, f.openSockets ?? 0, ...u32be(f.maxData ?? 4096)]; break;
    case 0x4004: p = [f.mode ?? 1]; break;
    case 0x8001: p = [...u16be(f.source ?? 0x0e00), ...u16be(f.target ?? 0x0e80), ...(f.data || [])]; break;
    case 0x8002: p = [...u16be(f.source ?? 0x0e80), ...u16be(f.target ?? 0x0e00), 0, ...(f.previous || [])]; break;
    case 0x8003: p = [...u16be(f.source ?? 0x0e80), ...u16be(f.target ?? 0x0e00), f.code ?? 3, ...(f.previous || [])]; break;
    default: p = [...(f.data || [])];
  }
  return concat(Uint8Array.from([version, ~version & 255, ...u16be(t), ...u32be(p.length)]), Uint8Array.from(p));
}
export function decode(input) {
  const b = input instanceof Uint8Array ? input : Uint8Array.from(input), messages = [];
  let o = 0;
  while (b.length - o >= 8) {
    const problems = [], version = b[o], inv = b[o + 1], type = u16(b, o + 2), len = ((b[o + 4] << 24) | (b[o + 5] << 16) | (b[o + 6] << 8) | b[o + 7]) >>> 0;
    if ((version ^ inv) !== 0xff) { messages.push({ offset: o, version, type, typeName: null, problems: [msg('busanalysis.m.doip.version_byte_and_its_inverse')] }); o = b.length; break; }
    const end = o + 8 + len, truncated = end > b.length, p = b.subarray(o + 8, Math.min(end, b.length));
    const m = { offset: o, version, type, typeName: TYPES[type] || null, length: len, fields: {}, problems };
    if (truncated) problems.push(msg('busanalysis.m.doip.shorter_than_its_length_field'));
    if (!m.typeName) problems.push(msg('busanalysis.m.doip.unknown_payload_type'));
    const f = m.fields, need = (n) => { if (p.length < n) { problems.push(msg('busanalysis.m.doip.payload_too_short_for_this')); return false; } return true; };
    switch (type) {
      case 0x0000: if (need(1)) { f.code = p[0]; f.reason = NACK[p[0]] || null; } break;
      case 0x0002: if (need(6)) f.eid = hex(p.subarray(0, 6)); break;
      case 0x0003: if (need(17)) f.vin = ascii(p.subarray(0, 17)); break;
      case 0x0004: if (need(32)) { f.vin = ascii(p.subarray(0, 17)); f.logicalAddress = u16(p, 17); f.eid = hex(p.subarray(19, 25)); f.gid = hex(p.subarray(25, 31)); f.furtherAction = p[31]; if (p.length > 32) f.sync = p[32]; } break;
      case 0x0005: if (need(7)) { f.source = u16(p, 0); f.activationType = p[2]; } break;
      case 0x0006: if (need(9)) { f.tester = u16(p, 0); f.entity = u16(p, 2); f.code = p[4]; f.reason = ROUTING[p[4]] || null; f.success = p[4] === 0x10 || p[4] === 0x11; } break;
      case 0x0008: if (need(2)) f.source = u16(p, 0); break;
      case 0x4002: if (need(7)) { f.nodeType = p[0]; f.maxSockets = p[1]; f.openSockets = p[2]; f.maxData = ((p[3] << 24) | (p[4] << 16) | (p[5] << 8) | p[6]) >>> 0; } break;
      case 0x4004: if (need(1)) f.mode = p[0]; break;
      case 0x8001: if (need(4)) { f.source = u16(p, 0); f.target = u16(p, 2); m.userData = p.subarray(4); if (m.userData.length) { try { m.uds = diag.decodeMessage(m.userData); } catch { /* not UDS */ } } } break;
      case 0x8002: case 0x8003: if (need(5)) { f.source = u16(p, 0); f.target = u16(p, 2); f.code = p[4]; f.previous = p.subarray(5); if (type === 0x8003) f.reason = DIAG_NACK[p[4]] || null; } break;
      default: break;
    }
    messages.push(m);
    o = end;
    if (truncated) break;
  }
  return { messages, rest: o < b.length ? b.subarray(o) : new Uint8Array(0) };
}
export const describe = (m) => (m.typeName || 'type ' + hex2(m.type)) + (m.fields.source !== undefined ? ', from ' + hex2(m.fields.source) : '') + (m.fields.target !== undefined ? ' to ' + hex2(m.fields.target) : '') + (m.fields.reason ? ', ' + m.fields.reason : '') + (m.uds ? ', ' + diag.describe(m.uds) : '') + (m.fields.vin ? ', VIN ' + m.fields.vin : '');
