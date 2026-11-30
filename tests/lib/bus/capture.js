/* SPDX-License-Identifier: Apache-2.0 */
/**
 * capture.js — one pass over a capture file: every packet decoded down to the protocols of lib/bus, as a list of events the check suites
 * (conform.js) and the panel read; and a made-up capture to try it on (0.12 EC.20.2). DOM-free.
 *
 *   analyseCapture(bytes | capture, { doipPorts = [13400], someipPorts = [30490], maxPackets = 500000 }) → { capture, events, counts, can, problems }
 *     events: [{ t, proto: 'someip' | 'doip' | 'v2g' | 'ethercat' | 'profinet' | 'other', src, dst, sport, dport, transport, msg | frame, bad? }] in capture order
 *   demoCapture({ seconds = 2 }) → Uint8Array (a pcap file): service discovery + subscribe + notifications + request / response on SOME/IP, a DoIP
 *     session with a routing activation and a UDS read, 1 ms-class cyclic EtherCAT and 4 ms-class cyclic PROFINET frames, and one fault of each kind
 */
import { readCapture, decodeEthernet, socketcanFrames, writePcap, buildEthernet, buildIpv4, buildUdp, buildTcp } from './pcap.js';
import * as someip from './someip.js';
import * as doip from './doip.js';
import * as v2g from './v2g.js';
import * as rt from './rtbus.js';
import { msg as say } from './messages.js';

const looksSomeip = (b) => {
  if (b.length < 16 || b[12] !== 1) return false;
  const len = ((b[4] << 24) | (b[5] << 16) | (b[6] << 8) | b[7]) >>> 0;
  return len >= 8 && len <= b.length - 8 + 0 && len === b.length - 8 && someip.TYPES[b[14]] !== undefined;
};

export function analyseCapture(input, { doipPorts = [13400], someipPorts = [30490], v2gPorts = [15118], maxPackets = 500000 } = {}) {
  const capture = input && input.packets ? input : readCapture(input), events = [], counts = { packets: 0, ethernet: 0, ipv4: 0, ipv6: 0, udp: 0, tcp: 0, someip: 0, doip: 0, v2g: 0, ethercat: 0, profinet: 0, other: 0 }, problems = [];
  const flows = new Map();                                   // direction key → { next, buf }
  const note = (m) => { if (problems.length < 50) problems.push(m); };
  const cut = capture.packets.length > maxPackets; if (cut) note('capture_cut');
  const feedStream = (t, f, handler) => {
    const key = f.ip.src + ':' + f.tcp.srcPort + '>' + f.ip.dst + ':' + f.tcp.dstPort;
    let s = flows.get(key); if (!s) { s = { next: null, buf: new Uint8Array(0) }; flows.set(key, s); }
    const pl = f.tcp.payload, seq = f.tcp.seq + (f.tcp.flags.syn ? 1 : 0);
    if (f.tcp.flags.syn) { s.next = seq; return; }
    if (!pl.length) return;
    let add = pl;
    if (s.next !== null) { const diff = (seq - s.next) | 0; if (diff < 0) { if (-diff >= pl.length) return; add = pl.subarray(-diff); } else if (diff > 0) { s.buf = new Uint8Array(0); } }
    s.next = (seq + pl.length) >>> 0;
    const joined = new Uint8Array(s.buf.length + add.length); joined.set(s.buf); joined.set(add, s.buf.length); s.buf = joined;
    s.buf = handler(s.buf) || s.buf;
  };
  const list = cut ? capture.packets.slice(0, maxPackets) : capture.packets;
  for (const p of list) {
    counts.packets++;
    if (capture.linktype !== 1) continue;
    const f = decodeEthernet(p.data); p.frame = f; counts.ethernet++;
    const base = { t: p.t, srcMac: f.src, dstMac: f.dst };
    if (f.type === 0x88a4) { const frame = rt.decodeEthercat(f.payload); counts.ethercat++; events.push({ ...base, proto: 'ethercat', src: f.src, dst: f.dst, frame }); continue; }
    if (f.type === 0x8892) { const frame = rt.decodeProfinet(f.payload); counts.profinet++; events.push({ ...base, proto: 'profinet', src: f.src, dst: f.dst, frame }); continue; }
    if (!f.ip) { counts.other++; continue; }
    counts[f.ip.version === 6 ? 'ipv6' : 'ipv4']++;
    const common = { ...base, srcIp: f.ip.src, dstIp: f.ip.dst, src: f.ip.src, dst: f.ip.dst, ipChecksumOk: f.ip.checksumOk };
    if (f.udp) {
      counts.udp++;
      const u = f.udp, c = { ...common, sport: u.srcPort, dport: u.dstPort, transport: 'udp' }, port = (list2) => list2.includes(u.srcPort) || list2.includes(u.dstPort);
      if (port(doipPorts)) { const r = doip.decode(u.payload); for (const m of r.messages) { counts.doip++; events.push({ ...c, proto: 'doip', msg: m }); } continue; }
      if (port(v2gPorts) || (u.payload[0] === 1 && u.payload[1] === 0xfe)) { const r = v2g.decodeV2gtp(u.payload); if (r.messages.length && !r.messages[0].problems.includes(say('busanalysis.m.v2g.not_a_v2g_transfer_protocol'))) { for (const m of r.messages) { counts.v2g++; events.push({ ...c, proto: 'v2g', msg: m }); } continue; } }
      if (port(someipPorts) || looksSomeip(u.payload)) { const r = someip.decode(u.payload); for (const m of r.messages) { counts.someip++; events.push({ ...c, proto: 'someip', msg: m }); } continue; }
      counts.other++;
    } else if (f.tcp) {
      counts.tcp++;
      const tc = f.tcp, c = { ...common, sport: tc.srcPort, dport: tc.dstPort, transport: 'tcp' };
      if (doipPorts.includes(tc.srcPort) || doipPorts.includes(tc.dstPort)) {
        feedStream(p.t, f, (buf) => { let rest = buf; for (;;) { if (rest.length < 8) break; const len = ((rest[4] << 24) | (rest[5] << 16) | (rest[6] << 8) | rest[7]) >>> 0; if (rest.length < 8 + len) break; const r = doip.decode(rest.subarray(0, 8 + len)); for (const m of r.messages) { counts.doip++; events.push({ ...c, proto: 'doip', msg: m }); } rest = rest.subarray(8 + len); } return rest; });
      } else if (v2gPorts.includes(tc.srcPort) || v2gPorts.includes(tc.dstPort)) {
        feedStream(p.t, f, (buf) => { let rest = buf; for (;;) { if (rest.length < 8) break; const len = ((rest[4] << 24) | (rest[5] << 16) | (rest[6] << 8) | rest[7]) >>> 0; if (rest.length < 8 + len) break; const r = v2g.decodeV2gtp(rest.subarray(0, 8 + len)); for (const m of r.messages) { counts.v2g++; events.push({ ...c, proto: 'v2g', msg: m }); } rest = rest.subarray(8 + len); } return rest; });
      } else if (tc.payload.length >= 16 && looksSomeipPrefix(tc.payload)) {
        feedStream(p.t, f, (buf) => { let rest = buf; for (;;) { if (rest.length < 16) break; const len = ((rest[4] << 24) | (rest[5] << 16) | (rest[6] << 8) | rest[7]) >>> 0; if (len < 8 || len > 1e6) return new Uint8Array(0); if (rest.length < 8 + len) break; const r = someip.decode(rest.subarray(0, 8 + len)); for (const m of r.messages) { counts.someip++; events.push({ ...c, proto: 'someip', msg: m }); } rest = rest.subarray(8 + len); } return rest; });
      } else counts.other++;
    } else counts.other++;
  }
  const can = socketcanFrames(capture);
  return { capture, events, counts, can, problems };
}
const looksSomeipPrefix = (b) => b[12] === 1 && someip.TYPES[b[14]] !== undefined && ((b[4] << 24) | (b[5] << 16) | (b[6] << 8) | b[7]) >= 8;

/** A made-up capture, one fault of each kind planted so the check suites have something to find (the panel says it is made up). */
export function demoCapture({ seconds = 2 } = {}) {
  const pk = [], eth = (o) => buildEthernet(o);
  const A = '02:00:00:00:00:01', B = '02:00:00:00:00:02', MC = '01:00:5e:76:00:01', M1 = '02:aa:00:00:00:10', M2 = '02:aa:00:00:00:20';
  const udp = (t, srcMac, dstMac, srcIp, dstIp, sp, dp, payload) => { const ip = { src: srcIp, dst: dstIp }; pk.push({ t, data: eth({ dst: dstMac, src: srcMac, type: 0x0800, payload: buildIpv4({ ...ip, proto: 17, payload: buildUdp({ srcPort: sp, dstPort: dp, payload, ip }) }) }) }); };
  const tcp = (t, srcMac, dstMac, srcIp, dstIp, sp, dp, seq, ack, payload, flags) => { const ip = { src: srcIp, dst: dstIp }; pk.push({ t, data: eth({ dst: dstMac, src: srcMac, type: 0x0800, payload: buildIpv4({ ...ip, proto: 6, payload: buildTcp({ srcPort: sp, dstPort: dp, seq, ack, payload, flags, ip }) }) }) }); };
  const ecu = '192.168.0.10', cli = '192.168.0.20', tester = '192.168.0.30';
  // --- SOME/IP: offers with a TTL of 1 s at 0, 0.5 and 1.7 s (the third one late), subscribe + acknowledge, notifications every 100 ms, a request answered, a request not answered
  const offer = (t, s) => udp(t, A, MC, ecu, '224.224.224.245', 30490, 30490, someip.buildSd({ client: 0, session: s, reboot: s === 1, entries: [{ type: 'offer', service: 0x1234, instance: 1, major: 1, ttl: 1, minor: 0, options: [0] }], options: [{ type: 'ipv4', address: ecu, protocol: 'udp', port: 30501 }] }));
  offer(0.0, 1); offer(0.5, 3); offer(1.7, 4);
  udp(0.2, B, A, cli, ecu, 30490, 30490, someip.buildSd({ client: 0, session: 1, entries: [{ type: 'subscribe', service: 0x1234, instance: 1, major: 1, ttl: 3, eventgroup: 1, counter: 0, options: [0] }], options: [{ type: 'ipv4', address: cli, protocol: 'udp', port: 40000 }] }));
  udp(0.21, A, B, ecu, cli, 30490, 30490, someip.buildSd({ client: 0, session: 2, entries: [{ type: 'ack', service: 0x1234, instance: 1, major: 1, ttl: 3, eventgroup: 1, counter: 0 }] }));
  let ns = 1;
  for (let t = 0.3; t < seconds; t += 0.1) udp(t, A, B, ecu, cli, 30501, 40000, someip.build({ service: 0x1234, method: 0x8001, client: 0, session: ns++, type: 0x02, interface: 1, payload: [Math.round(t * 10) & 255, 0, 0, 1] }));
  udp(0.4, B, A, cli, ecu, 40001, 30501, someip.build({ service: 0x1234, method: 0x0001, client: 0x0100, session: 1, type: 0x00, payload: [1, 2] }));
  udp(0.405, A, B, ecu, cli, 30501, 40001, someip.build({ service: 0x1234, method: 0x0001, client: 0x0100, session: 1, type: 0x80, payload: [3] }));
  udp(0.6, B, A, cli, ecu, 40001, 30501, someip.build({ service: 0x1234, method: 0x0002, client: 0x0100, session: 2, type: 0x00, payload: [] }));       // never answered
  udp(0.7, B, A, cli, ecu, 40001, 30501, someip.build({ service: 0x1234, method: 0x0003, client: 0x0100, session: 5, type: 0x00, payload: [] }));       // session jumps from 2 to 5
  udp(0.705, A, B, ecu, cli, 30501, 40001, someip.build({ service: 0x1234, method: 0x0003, client: 0x0100, session: 5, type: 0x81, returnCode: 3, payload: [] }));
  // --- DoIP: announcement, routing activation, one UDS read answered after an acknowledge, a second diagnostic message never acknowledged
  udp(0.1, A, 'ff:ff:ff:ff:ff:ff', ecu, '255.255.255.255', 13400, 13400, doip.build('vehicle announcement', { vin: 'CADCRAFTDEMO00001', logicalAddress: 0x0e80, eid: '020000000001', gid: '020000000001' })); // i18n-ignore: protocol names that select a DoIP payload builder
  let ts = 1000, es = 5000;
  const send = (t, bytes) => { tcp(t, M2, A, tester, ecu, 50000, 13400, ts, es, bytes, { ack: true, psh: true }); ts += bytes.length; };
  const recv = (t, bytes) => { tcp(t, A, M2, ecu, tester, 13400, 50000, es, ts, bytes, { ack: true, psh: true }); es += bytes.length; };
  send(0.30, doip.build('routing activation request', { source: 0x0e00 })); // i18n-ignore: protocol names that select a DoIP payload builder
  recv(0.302, doip.build('routing activation response', { tester: 0x0e00, entity: 0x0e80, code: 0x10 })); // i18n-ignore: protocol names that select a DoIP payload builder
  send(0.50, doip.build('diagnostic message', { source: 0x0e00, target: 0x0e80, data: [0x22, 0xf1, 0x90] })); // i18n-ignore: protocol names that select a DoIP payload builder
  recv(0.502, doip.build('diagnostic message positive acknowledge', { source: 0x0e80, target: 0x0e00, previous: [0x22] })); // i18n-ignore: protocol names that select a DoIP payload builder
  recv(0.510, doip.build('diagnostic message', { source: 0x0e80, target: 0x0e00, data: [0x62, 0xf1, 0x90, 0x43, 0x41, 0x44] })); // i18n-ignore: protocol names that select a DoIP payload builder
  send(0.90, doip.build('diagnostic message', { source: 0x0e00, target: 0x0e80, data: [0x3e, 0x00] }));       // no acknowledge // i18n-ignore: protocol names that select a DoIP payload builder
  // --- EtherCAT: 1 ms cycle logical read-write, the working counter drops to 2 for one frame; PROFINET: 4 ms cycle, one cycle counter jump, one frame with data not valid
  const n = Math.floor(seconds * 1000);
  for (let i = 0; i < n; i++) {
    const t = 0.05 + i * 0.001 + (i % 50 === 7 ? 0.0001 : 0), wkc = i === 700 ? 2 : 3;
    pk.push({ t, data: eth({ dst: 'ff:ff:ff:ff:ff:ff', src: M1, type: 0x88a4, payload: rt.buildEthercat([{ command: 12, index: i & 255, address: 0x10000, data: [i & 255, 1, 2, 3, 4, 5, 6, 7], workingCounter: wkc }]) }) });
  }
  const m = Math.floor(seconds * 250);
  let cc = 0;
  for (let i = 0; i < m; i++) {
    const t = 0.05 + i * 0.004; cc = (cc + 128) & 0xffff;                                         // 128 steps of 31.25 µs = 4 ms
    if (i === 300) cc = (cc + 128 * 3) & 0xffff;                                                   // three cycles lost
    pk.push({ t, data: eth({ dst: M2, src: M1, type: 0x8892, payload: rt.buildProfinetCyclic({ frameId: 0xc000, data: [i & 255, 0, 0, 0], cycleCounter: cc, dataStatus: i === 400 ? 0x31 : 0x35 }) }) });
  }
  pk.sort((a, b) => a.t - b.t);
  return writePcap(pk, { linktype: 1 });
}
