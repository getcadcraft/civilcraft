/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pcap.js — capture files: classic pcap and pcapng read and written, and the packet layers inside an Ethernet frame (0.12 EC.20.2). DOM-free.
 *
 * Formats, from their public descriptions (the pcap file format notes and the pcapng draft of the IETF's opsawg group; neither read
 * as a standard document by us, and neither is a standard we hold):
 *   classic pcap   global header 24 bytes: magic (a1b2c3d4 = microsecond stamps, a1b23c4d = nanosecond; written the other way round
 *                  when the file is in the other byte order), version 2.4, thiszone, sigfigs, snaplen, linktype; then records of
 *                  16 bytes (seconds, fraction, captured length, original length) + the bytes.
 *   pcapng         blocks of: type (4), total length (4), body, total length again (4). Section header (0x0A0D0D0A, byte-order magic
 *                  0x1A2B3C4D), interface description (1; option 9 if_tsresol), enhanced packet (6), simple packet (3). Others skipped.
 * Link types handled: 1 Ethernet, 227 SocketCAN (a CAN frame as the kernel hands it out: id in network order, length, flags, data).
 *
 *   readCapture(bytes) → { format, linktype, packets: [{ t (seconds), data, orig, iface }], notes: [] } | throws 'not a capture file'
 *   writePcap(packets, { linktype = 1, nano = false }) → Uint8Array         writePcapng(packets, { linktype = 1 }) → Uint8Array
 *   decodeEthernet(data) → { dst, src, type, vlans: [{ id, pcp }], payload, ip?, udp?, tcp? }      internetChecksum(bytes)
 *   buildEthernet({ dst, src, type, vlan? , payload }), buildIpv4({ src, dst, proto, payload, id, ttl }), buildUdp({ srcPort, dstPort, payload, ip: { src, dst } }), buildTcp(...)
 *   socketcanFrames(capture) → [{ t, id, extended, data, fd }] the shape lib/bus/log.js produces
 */
import { msg } from './messages.js';
const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
export const mac = (b, o = 0) => Array.from(b.subarray(o, o + 6), (x) => x.toString(16).padStart(2, '0')).join(':');
export const parseMac = (s) => Uint8Array.from(String(s).split(':').map((h) => parseInt(h, 16)));
export const ip4 = (b, o = 0) => b[o] + '.' + b[o + 1] + '.' + b[o + 2] + '.' + b[o + 3];
export const parseIp4 = (s) => Uint8Array.from(String(s).split('.').map(Number));

export function readCapture(input) {
  const b = input instanceof Uint8Array ? input : Uint8Array.from(input);
  if (b.length < 24) throw new Error(msg('busanalysis.m.pcap.not_a_capture_file'));
  const m = dv(b).getUint32(0, false);
  if (m === 0x0a0d0d0a) return readPcapng(b);
  const kinds = { 0xa1b2c3d4: [false, false], 0xd4c3b2a1: [true, false], 0xa1b23c4d: [false, true], 0x4d3cb2a1: [true, true] };
  if (!kinds[m]) throw new Error(msg('busanalysis.m.pcap.not_a_capture_file'));
  const [le, nano] = kinds[m], d = dv(b), linktype = d.getUint32(20, le), packets = [], notes = [];
  let o = 24;
  while (o + 16 <= b.length) {
    const sec = d.getUint32(o, le), frac = d.getUint32(o + 4, le), cap = d.getUint32(o + 8, le), orig = d.getUint32(o + 12, le);
    if (cap > 0x1000000 || o + 16 + cap > b.length) { notes.push('truncated'); break; }
    packets.push({ t: sec + frac / (nano ? 1e9 : 1e6), data: b.slice(o + 16, o + 16 + cap), orig, iface: 0 });
    o += 16 + cap;
  }
  return { format: 'pcap', linktype, packets, notes, nano };
}
function readPcapng(b) {
  const packets = [], notes = [], ifaces = [];
  let o = 0, le = true;
  while (o + 12 <= b.length) {
    // the byte order is set by the section header: look at its magic first
    const probe = dv(b);
    if (probe.getUint32(o, false) === 0x0a0d0d0a) { le = probe.getUint32(o + 8, true) === 0x1a2b3c4d; if (!le && probe.getUint32(o + 8, false) !== 0x1a2b3c4d) throw new Error(msg('busanalysis.m.pcap.not_a_capture_file')); ifaces.length = 0; }
    const d = dv(b), type = d.getUint32(o, le), len = d.getUint32(o + 4, le);
    if (len < 12 || len % 4 || o + len > b.length) { notes.push('truncated'); break; }
    if (type === 1) {
      const linktype = d.getUint16(o + 8, le); let res = 1e-6, p = o + 16;
      while (p + 4 <= o + len - 4) { const code = d.getUint16(p, le), ol = d.getUint16(p + 2, le); if (code === 0) break; if (code === 9 && ol >= 1) { const v = b[p + 4]; res = v & 0x80 ? 2 ** -(v & 0x7f) : 10 ** -v; } p += 4 + Math.ceil(ol / 4) * 4; }
      ifaces.push({ linktype, res });
    } else if (type === 6) {
      const id = d.getUint32(o + 8, le), hi = d.getUint32(o + 12, le), lo = d.getUint32(o + 16, le), cap = d.getUint32(o + 20, le), orig = d.getUint32(o + 24, le), it = ifaces[id] || { res: 1e-6, linktype: 1 };
      if (28 + cap > len - 4) { notes.push('truncated'); break; }
      packets.push({ t: (hi * 4294967296 + lo) * it.res, data: b.slice(o + 28, o + 28 + cap), orig, iface: id });
    } else if (type === 3) {
      const orig = d.getUint32(o + 8, le), cap = Math.min(orig, len - 16);
      packets.push({ t: 0, data: b.slice(o + 12, o + 12 + cap), orig, iface: 0 });
    }
    o += len;
  }
  return { format: 'pcapng', linktype: ifaces.length ? ifaces[0].linktype : 1, packets, notes, interfaces: ifaces.length };
}

export function writePcap(packets, { linktype = 1, nano = false } = {}) {
  const parts = [], g = new Uint8Array(24), d = dv(g);
  d.setUint32(0, nano ? 0xa1b23c4d : 0xa1b2c3d4, true); d.setUint16(4, 2, true); d.setUint16(6, 4, true); d.setUint32(16, 65535, true); d.setUint32(20, linktype, true);
  parts.push(g);
  for (const p of packets) {
    const h = new Uint8Array(16), x = dv(h), sec = Math.floor(p.t), frac = Math.round((p.t - sec) * (nano ? 1e9 : 1e6));
    x.setUint32(0, sec, true); x.setUint32(4, frac, true); x.setUint32(8, p.data.length, true); x.setUint32(12, p.orig || p.data.length, true);
    parts.push(h, p.data);
  }
  return cat(parts);
}
export function writePcapng(packets, { linktype = 1 } = {}) {
  const block = (type, body) => { const pad = (4 - (body.length % 4)) % 4, len = 12 + body.length + pad, out = new Uint8Array(len), d = dv(out); d.setUint32(0, type, true); d.setUint32(4, len, true); out.set(body, 8); d.setUint32(len - 4, len, true); return out; };
  const shb = new Uint8Array(16), s = dv(shb); s.setUint32(0, 0x1a2b3c4d, true); s.setUint16(4, 1, true); s.setUint32(8, 0xffffffff, true); s.setUint32(12, 0xffffffff, true);
  const idb = new Uint8Array(8 + 8 + 4), i = dv(idb); i.setUint16(0, linktype, true); i.setUint32(4, 65535, true); i.setUint16(8, 9, true); i.setUint16(10, 1, true); idb[12] = 6;   // if_tsresol = 10^-6
  const parts = [block(0x0a0d0d0a, shb), block(1, idb)];
  for (const p of packets) {
    const t = Math.round(p.t * 1e6), body = new Uint8Array(20 + p.data.length), d = dv(body);
    d.setUint32(0, 0, true); d.setUint32(4, Math.floor(t / 4294967296), true); d.setUint32(8, t % 4294967296, true); d.setUint32(12, p.data.length, true); d.setUint32(16, p.orig || p.data.length, true); body.set(p.data, 20);
    parts.push(block(6, body));
  }
  return cat(parts);
}
const cat = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

/** The Internet checksum (RFC 1071): the 16-bit one's complement of the one's complement sum of the 16-bit words. */
export function internetChecksum(bytes) {
  let s = 0;
  for (let i = 0; i + 1 < bytes.length; i += 2) s += (bytes[i] << 8) | bytes[i + 1];
  if (bytes.length % 2) s += bytes[bytes.length - 1] << 8;
  while (s > 0xffff) s = (s & 0xffff) + (s >>> 16);
  return ~s & 0xffff;
}

export function decodeEthernet(data) {
  if (data.length < 14) return { error: msg('busanalysis.m.pcap.too_short_for_an_ethernet'), payload: new Uint8Array(0) };
  const out = { dst: mac(data, 0), src: mac(data, 6), vlans: [] };
  let o = 12, type = (data[o] << 8) | data[o + 1];
  while ((type === 0x8100 || type === 0x88a8) && o + 4 < data.length) { const tci = (data[o + 2] << 8) | data[o + 3]; out.vlans.push({ id: tci & 0xfff, pcp: tci >> 13 }); o += 4; type = (data[o] << 8) | data[o + 1]; }
  out.type = type; out.payload = data.subarray(o + 2);
  if (type === 0x0800) decodeIpv4(out);
  else if (type === 0x86dd) decodeIpv6(out);
  return out;
}
function decodeIpv4(f) {
  const p = f.payload;
  if (p.length < 20 || p[0] >> 4 !== 4) { f.ipError = msg('busanalysis.m.pcap.not_an_ipv4_header'); return; }
  const ihl = (p[0] & 15) * 4, total = (p[2] << 8) | p[3], flagsFrag = (p[6] << 8) | p[7];
  if (ihl < 20 || p.length < ihl) { f.ipError = msg('busanalysis.m.pcap.bad_header_length'); return; }
  const ip = { version: 4, ihl, tos: p[1], total, id: (p[4] << 8) | p[5], flags: flagsFrag >> 13, fragment: flagsFrag & 0x1fff, ttl: p[8], proto: p[9], checksum: (p[10] << 8) | p[11], src: ip4(p, 12), dst: ip4(p, 16), checksumOk: internetChecksum(p.subarray(0, ihl)) === 0 };
  f.ip = ip;
  const end = Math.min(p.length, total || p.length), body = p.subarray(ihl, end);
  ip.payload = body;
  if (ip.fragment !== 0 || (ip.flags & 1)) { ip.fragmented = true; return; }
  if (ip.proto === 17 && body.length >= 8) { const len = (body[4] << 8) | body[5]; f.udp = { srcPort: (body[0] << 8) | body[1], dstPort: (body[2] << 8) | body[3], length: len, checksum: (body[6] << 8) | body[7], payload: body.subarray(8, Math.max(8, Math.min(body.length, len))) }; }
  else if (ip.proto === 6 && body.length >= 20) { const off = (body[12] >> 4) * 4, fl = body[13]; f.tcp = { srcPort: (body[0] << 8) | body[1], dstPort: (body[2] << 8) | body[3], seq: ((body[4] << 24) | (body[5] << 16) | (body[6] << 8) | body[7]) >>> 0, ack: ((body[8] << 24) | (body[9] << 16) | (body[10] << 8) | body[11]) >>> 0, flags: { fin: !!(fl & 1), syn: !!(fl & 2), rst: !!(fl & 4), psh: !!(fl & 8), ack: !!(fl & 16) }, window: (body[14] << 8) | body[15], payload: body.subarray(Math.min(off, body.length)) }; }
}
function decodeIpv6(f) {
  const p = f.payload;
  if (p.length < 40) { f.ipError = msg('busanalysis.m.pcap.too_short'); return; }
  const hex = (o) => { const w = []; for (let i = 0; i < 8; i++) w.push(((p[o + 2 * i] << 8) | p[o + 2 * i + 1]).toString(16)); return w.join(':'); };
  const ip = { version: 6, next: p[6], hop: p[7], payloadLength: (p[4] << 8) | p[5], src: hex(8), dst: hex(24) };
  f.ip = ip; const body = p.subarray(40, 40 + ip.payloadLength || p.length); ip.payload = body; ip.proto = ip.next;
  if (ip.next === 17 && body.length >= 8) f.udp = { srcPort: (body[0] << 8) | body[1], dstPort: (body[2] << 8) | body[3], length: (body[4] << 8) | body[5], payload: body.subarray(8) };
  else if (ip.next === 6 && body.length >= 20) { const off = (body[12] >> 4) * 4; f.tcp = { srcPort: (body[0] << 8) | body[1], dstPort: (body[2] << 8) | body[3], seq: ((body[4] << 24) | (body[5] << 16) | (body[6] << 8) | body[7]) >>> 0, flags: { fin: !!(body[13] & 1), syn: !!(body[13] & 2), rst: !!(body[13] & 4), psh: !!(body[13] & 8), ack: !!(body[13] & 16) }, payload: body.subarray(Math.min(off, body.length)) }; }
}

export function buildEthernet({ dst, src, type, vlan = null, payload }) {
  const head = [...parseMac(dst), ...parseMac(src)];
  if (vlan !== null && vlan !== undefined) head.push(0x81, 0x00, ((vlan.pcp || 0) << 5) | ((vlan.id >> 8) & 15), vlan.id & 255);
  head.push(type >> 8, type & 255);
  const body = payload instanceof Uint8Array ? payload : Uint8Array.from(payload), pad = Math.max(0, 60 - head.length - body.length);
  return cat([Uint8Array.from(head), body, new Uint8Array(pad)]);
}
export function buildIpv4({ src, dst, proto, payload, id = 0, ttl = 64 }) {
  const body = payload instanceof Uint8Array ? payload : Uint8Array.from(payload), h = new Uint8Array(20), total = 20 + body.length;
  h[0] = 0x45; h[2] = total >> 8; h[3] = total & 255; h[4] = id >> 8; h[5] = id & 255; h[8] = ttl; h[9] = proto; h.set(parseIp4(src), 12); h.set(parseIp4(dst), 16);
  const c = internetChecksum(h); h[10] = c >> 8; h[11] = c & 255;
  return cat([h, body]);
}
const pseudo = (ip, proto, len) => Uint8Array.from([...parseIp4(ip.src), ...parseIp4(ip.dst), 0, proto, len >> 8, len & 255]);
export function buildUdp({ srcPort, dstPort, payload, ip = null }) {
  const body = payload instanceof Uint8Array ? payload : Uint8Array.from(payload), len = 8 + body.length, h = new Uint8Array(8);
  h[0] = srcPort >> 8; h[1] = srcPort & 255; h[2] = dstPort >> 8; h[3] = dstPort & 255; h[4] = len >> 8; h[5] = len & 255;
  if (ip) { let c = internetChecksum(cat([pseudo(ip, 17, len), h, body])); if (c === 0) c = 0xffff; h[6] = c >> 8; h[7] = c & 255; }
  return cat([h, body]);
}
export function buildTcp({ srcPort, dstPort, seq = 0, ack = 0, flags = { ack: true, psh: true }, payload = new Uint8Array(0), ip = null }) {
  const body = payload instanceof Uint8Array ? payload : Uint8Array.from(payload), h = new Uint8Array(20);
  h[0] = srcPort >> 8; h[1] = srcPort & 255; h[2] = dstPort >> 8; h[3] = dstPort & 255;
  for (let i = 0; i < 4; i++) { h[4 + i] = (seq >>> (24 - 8 * i)) & 255; h[8 + i] = (ack >>> (24 - 8 * i)) & 255; }
  h[12] = 0x50; h[13] = (flags.fin ? 1 : 0) | (flags.syn ? 2 : 0) | (flags.rst ? 4 : 0) | (flags.psh ? 8 : 0) | (flags.ack ? 16 : 0); h[14] = 0xff; h[15] = 0xff;
  if (ip) { const c = internetChecksum(cat([pseudo(ip, 6, 20 + body.length), h, body])); h[16] = c >> 8; h[17] = c & 255; }
  return cat([h, body]);
}

export function socketcanFrames(cap) {
  if (cap.linktype !== 227) return [];
  const out = [];
  for (const p of cap.packets) {
    const b = p.data; if (b.length < 8) continue;
    const raw = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0, len = b[4], extended = !!(raw & 0x80000000), fd = !!(b[5] & 1) || b.length > 16;
    if (raw & 0x40000000 || raw & 0x20000000) continue;     // remote request or error frame: not a data frame
    out.push({ t: p.t, id: extended ? raw & 0x1fffffff : raw & 0x7ff, extended, fd, brs: !!(b[5] & 2), rtr: false, data: b.slice(8, 8 + Math.min(len, b.length - 8)) });
  }
  return out;
}
export function buildSocketcan({ id, extended = false, data }) {
  const raw = (extended ? 0x80000000 : 0) | id, out = new Uint8Array(16);
  out[0] = (raw >>> 24) & 255; out[1] = (raw >>> 16) & 255; out[2] = (raw >>> 8) & 255; out[3] = raw & 255; out[4] = data.length; out.set(data, 8);
  return out;
}

/**
 * TCP streams in capture order: segments of one direction of one connection joined by sequence number (a segment that repeats bytes
 * already seen is trimmed; a gap is closed and counted — no waiting for a missing segment, a capture is read after the fact).
 * → [{ key, src, dst, sport, dport, t0, bytes, gaps }]
 */
export function tcpStreams(packets) {
  const flows = new Map();
  for (const p of packets) {
    const f = p.frame; if (!f || !f.tcp || !f.ip) continue;
    const key = f.ip.src + ':' + f.tcp.srcPort + '>' + f.ip.dst + ':' + f.tcp.dstPort;
    let s = flows.get(key); if (!s) { s = { key, src: f.ip.src, dst: f.ip.dst, sport: f.tcp.srcPort, dport: f.tcp.dstPort, t0: p.t, parts: [], next: null, gaps: 0 }; flows.set(key, s); }
    const pl = f.tcp.payload, seq = f.tcp.seq + (f.tcp.flags.syn ? 1 : 0);
    if (f.tcp.flags.syn && s.next === null) { s.next = seq; }
    if (!pl.length) continue;
    if (s.next === null) s.next = seq;
    const diff = (seq - s.next) | 0;
    if (diff < 0) { const skip = -diff; if (skip >= pl.length) continue; s.parts.push(pl.subarray(skip)); s.next = (s.next + pl.length - skip) >>> 0; }
    else { if (diff > 0) s.gaps++; s.parts.push(pl); s.next = (seq + pl.length) >>> 0; }
  }
  return [...flows.values()].map((s) => ({ key: s.key, src: s.src, dst: s.dst, sport: s.sport, dport: s.dport, t0: s.t0, bytes: cat(s.parts), gaps: s.gaps }));
}
