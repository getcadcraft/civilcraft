/* SPDX-License-Identifier: Apache-2.0 */
/**
 * someip.js — SOME/IP and SOME/IP service discovery, built and decoded (0.12 EC.20.2). DOM-free.
 *
 * NOT CHECKED AGAINST THE STANDARD: SOME/IP is specified in AUTOSAR's protocol documents, which we did not read. The layouts below
 * are the ones in public descriptions of the protocol (open tutorials and open tool documentation); `CHECKED_AGAINST_STANDARD` is
 * false and the panel says so. Hand-worked tests prove the code does what this file describes, not that this file matches the standard.
 *
 * Header, 16 bytes, all numbers most significant byte first:
 *   message id  = service id (16) + method id (16, top bit set = an event)
 *   length (32) = bytes that follow it: 8 + payload
 *   request id  = client id (16) + session id (16)
 *   protocol version (8, 1) · interface version (8) · message type (8) · return code (8)
 * Service discovery is the message with service 0xFFFF, method 0x8100, carried on UDP (usually port 30490): flags (8) + reserved (24),
 * entries length (32), entries of 16 bytes, options length (32), options (length 16, type 8, reserved 8, …).
 *
 *   decode(bytes) → { messages: [{ service, method, event, length, client, session, protocol, interface, type, typeName, returnCode, returnName, payload, sd?, problems }], rest }
 *   build({ service, method, client, session, interface, type, returnCode, payload }) → Uint8Array
 *   buildSd({ client, session, reboot, entries, options }) → Uint8Array      decodeSd(payload) → { flags, entries, options, problems }
 */
import { concat, u16be, u32be } from './bytes.js';
import { msg } from './messages.js';

export const CHECKED_AGAINST_STANDARD = false;
export const TYPES = { 0x00: 'request', 0x01: 'request without answer', 0x02: 'notification', 0x80: 'response', 0x81: 'error', 0x20: 'request (segmented)', 0x21: 'request without answer (segmented)', 0x22: 'notification (segmented)', 0xa0: 'response (segmented)', 0xa1: 'error (segmented)' };
export const RETURN_CODES = { 0: 'ok', 1: 'not ok', 2: 'unknown service', 3: 'unknown method', 4: 'not ready', 5: 'not reachable', 6: 'timeout', 7: 'wrong protocol version', 8: 'wrong interface version', 9: 'malformed message', 10: 'wrong message type' };
export const SD_SERVICE = 0xffff, SD_METHOD = 0x8100;
export const SD_ENTRY = { 0x00: 'find service', 0x01: 'offer service', 0x06: 'subscribe event group', 0x07: 'subscribe event group acknowledge' };
export const SD_OPTION = { 0x01: 'configuration', 0x02: 'load balancing', 0x04: 'IPv4 endpoint', 0x06: 'IPv6 endpoint', 0x14: 'IPv4 multicast', 0x16: 'IPv6 multicast', 0x24: 'IPv4 SD endpoint', 0x26: 'IPv6 SD endpoint' };
const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

export function build({ service, method, client = 0, session = 1, protocol = 1, interface: iface = 1, type = 0, returnCode = 0, payload = new Uint8Array(0) }) {
  const p = payload instanceof Uint8Array ? payload : Uint8Array.from(payload);
  return concat(Uint8Array.from([...u16be(service), ...u16be(method), ...u32be(8 + p.length), ...u16be(client), ...u16be(session), protocol, iface, type, returnCode]), p);
}
export function decode(input) {
  const b = input instanceof Uint8Array ? input : Uint8Array.from(input), messages = [];
  let o = 0;
  while (b.length - o >= 16) {
    const d = dv(b), len = d.getUint32(o + 4, false);
    const problems = [];
    if (len < 8) { messages.push({ problems: [msg('busanalysis.m.someip.length_field_smaller_than_8')], offset: o }); o = b.length; break; }
    const end = o + 8 + len, truncated = end > b.length, body = b.subarray(o + 16, Math.min(end, b.length));
    const m = { offset: o, service: d.getUint16(o, false), method: d.getUint16(o + 2, false), length: len, client: d.getUint16(o + 8, false), session: d.getUint16(o + 10, false), protocol: b[o + 12], interface: b[o + 13], type: b[o + 14], returnCode: b[o + 15], payload: body, problems };
    m.event = !!(m.method & 0x8000); m.typeName = TYPES[m.type] || null; m.returnName = RETURN_CODES[m.returnCode] || null;
    if (truncated) problems.push(msg('busanalysis.m.someip.shorter_than_its_length_field'));
    if (m.protocol !== 1) problems.push(msg('busanalysis.m.someip.protocol_version_is_not_1'));
    if (m.typeName === null) problems.push(msg('busanalysis.m.someip.unknown_message_type'));
    if (m.service === SD_SERVICE && m.method === SD_METHOD) m.sd = decodeSd(body);
    messages.push(m);
    o = end;
    if (truncated) break;
  }
  return { messages, rest: b.length - o > 0 && o < b.length ? b.subarray(o) : new Uint8Array(0) };
}

export function decodeSd(p) {
  const out = { flags: null, entries: [], options: [], problems: [] };
  if (p.length < 12) { out.problems.push(msg('busanalysis.m.someip.too_short')); return out; }
  const d = dv(p); out.flags = { reboot: !!(p[0] & 0x80), unicast: !!(p[0] & 0x40) };
  const elen = d.getUint32(4, false);
  if (elen % 16 || 8 + elen + 4 > p.length) { out.problems.push(msg('busanalysis.m.someip.entries_length_does_not_fit')); return out; }
  const olenAt = 8 + elen, olen = d.getUint32(olenAt, false);
  let o = olenAt + 4; const oend = o + olen;
  if (oend > p.length) out.problems.push(msg('busanalysis.m.someip.options_length_does_not_fit'));
  while (o + 4 <= Math.min(oend, p.length)) {
    const len = d.getUint16(o, false), type = p[o + 2];
    if (o + 3 + len > p.length) { out.problems.push(msg('busanalysis.m.someip.option_runs_past_the_end')); break; }
    const opt = { type, typeName: SD_OPTION[type] || null, discardable: !!(p[o + 3] & 0x80) };
    if ((type === 0x04 || type === 0x14 || type === 0x24) && len === 9) Object.assign(opt, { address: p[o + 4] + '.' + p[o + 5] + '.' + p[o + 6] + '.' + p[o + 7], protocol: p[o + 9] === 0x06 ? 'tcp' : p[o + 9] === 0x11 ? 'udp' : p[o + 9], port: d.getUint16(o + 10, false) });
    else if (type === 0x01) opt.text = new TextDecoder().decode(p.subarray(o + 4, o + 3 + len)).replace(/\0/g, ' ').trim();
    out.options.push(opt); o += 3 + len;
  }
  for (let i = 0; i < elen / 16; i++) {
    const e = 8 + i * 16, type = p[e], first = p[e + 1], second = p[e + 2], n1 = p[e + 3] >> 4, n2 = p[e + 3] & 15;
    const ent = { type, typeName: SD_ENTRY[type] || null, service: d.getUint16(e + 4, false), instance: d.getUint16(e + 6, false), major: p[e + 8], ttl: (p[e + 9] << 16) | (p[e + 10] << 8) | p[e + 11] };
    ent.stop = ent.ttl === 0;
    if (type === 0x06 || type === 0x07) { ent.counter = p[e + 13] & 15; ent.eventgroup = d.getUint16(e + 14, false); } else ent.minor = d.getUint32(e + 12, false);
    const idx = (a, n) => out.options.slice(a, a + n);
    ent.options = [...idx(first, n1), ...idx(second, n2)];
    if (first + n1 > out.options.length || second + n2 > out.options.length) out.problems.push(msg('busanalysis.m.someip.entry_points_at_an_option', { i }));
    out.entries.push(ent);
  }
  return out;
}
/** entries: [{ type: 'offer' | 'find' | 'subscribe' | 'ack' | number, service, instance, major, ttl, minor | eventgroup, counter, options: [indexes into options] }]; options: [{ type: 'ipv4', address, protocol: 'udp' | 'tcp', port }] */
export function buildSd({ client = 0, session = 1, reboot = false, entries = [], options = [] }) {
  const ob = [];
  for (const o of options) { const a = o.address.split('.').map(Number), pr = o.protocol === 'tcp' ? 0x06 : 0x11; ob.push(...u16be(9), o.type === 'multicast' ? 0x14 : 0x04, 0, ...a, 0, pr, ...u16be(o.port)); }
  const T = { find: 0x00, offer: 0x01, subscribe: 0x06, ack: 0x07 }, eb = [];
  for (const e of entries) {
    const type = typeof e.type === 'number' ? e.type : T[e.type], opts = e.options || [], first = opts.length ? opts[0] : 0;
    eb.push(type, first, 0, (opts.length << 4) | 0, ...u16be(e.service), ...u16be(e.instance), e.major ?? 1, ...[(e.ttl ?? 3) >> 16 & 255, (e.ttl ?? 3) >> 8 & 255, (e.ttl ?? 3) & 255]);
    if (type === 0x06 || type === 0x07) eb.push(0, e.counter & 15, ...u16be(e.eventgroup ?? 1)); else eb.push(...u32be(e.minor ?? 0));
  }
  const payload = Uint8Array.from([reboot ? 0xc0 : 0x40, 0, 0, 0, ...u32be(eb.length), ...eb, ...u32be(ob.length), ...ob]);
  return build({ service: SD_SERVICE, method: SD_METHOD, client, session, interface: 1, type: 0x02, payload });
}
