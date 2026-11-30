/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rtbus.js — frames of two industrial real-time Ethernet buses read from a capture: the EtherCAT frame (Ethernet type 0x88A4) and the
 * PROFINET real-time frame (Ethernet type 0x8892) (0.12 EC.20.2). DOM-free.
 *
 * NOT CHECKED AGAINST THE STANDARDS: IEC 61158 / IEC 61784 are not held by us. The layouts are from public descriptions (open
 * protocol-analyzer documentation and the buses' public introductions). `CHECKED_AGAINST_STANDARD` is false and the panel says so.
 * Only what can be read from a capture is built; nothing here sends a frame.
 *
 * EtherCAT frame: header (16 bits, little endian: length in bits 0–10, type in bits 12–15, 1 = datagrams), then datagrams:
 *   command (8) · index (8) · address (32) · length (11 bits) + circulating (bit 14) + more follows (bit 15) (16, little endian) · interrupt (16) · data · working counter (16, little endian).
 * PROFINET real-time frame: frame id (16, most significant byte first), then
 *   cyclic data (ids 0x8000–0xFBFF): the data, then a 4-byte trailer: cycle counter (16, most significant byte first, one step = 31.25 µs) · data status (8) · transfer status (8);
 *   data status bits: 0 state (primary), 1 redundancy, 2 data valid, 4 provider state (run), 5 no station problem; bits 3, 6, 7 ignored.
 *   other ids: alarms 0xFC01 (high) and 0xFE01 (low), discovery and configuration 0xFEFC–0xFEFF.
 *
 *   decodeEthercat(payload) → { length, type, datagrams: [{ command, commandName, index, address, length, circulating, more, interrupt, data, workingCounter }], problems }
 *   buildEthercat(datagrams) → Uint8Array      decodeProfinet(payload) → { frameId, kind, … }      buildProfinetCyclic({ frameId, data, cycleCounter, dataStatus, transferStatus })
 */
import { msg } from './messages.js';
export const CHECKED_AGAINST_STANDARD = false;
export const ETHERCAT_COMMANDS = ['no operation', 'auto-increment read', 'auto-increment write', 'auto-increment read and write', 'configured-address read', 'configured-address write', 'configured-address read and write', 'broadcast read', 'broadcast write', 'broadcast read and write', 'logical read', 'logical write', 'logical read and write', 'auto-increment read, multiple write', 'configured-address read, multiple write'];

export function decodeEthercat(p) {
  const out = { length: 0, type: 0, datagrams: [], problems: [] };
  if (p.length < 2) { out.problems.push(msg('busanalysis.m.rtbus.too_short')); return out; }
  const head = p[0] | (p[1] << 8); out.length = head & 0x7ff; out.type = head >> 12;
  if (out.type !== 1) { out.problems.push(msg('busanalysis.m.rtbus.frame_type_only_type_1', { type: out.type })); return out; }
  let o = 2; const end = Math.min(p.length, 2 + out.length);
  if (2 + out.length > p.length) out.problems.push(msg('busanalysis.m.rtbus.frame_shorter_than_its_length'));
  while (o + 12 <= end) {
    const lf = p[o + 6] | (p[o + 7] << 8), len = lf & 0x7ff;
    if (o + 12 + len > end) { out.problems.push(msg('busanalysis.m.rtbus.datagram_runs_past_the_frame')); break; }
    out.datagrams.push({ command: p[o], commandName: ETHERCAT_COMMANDS[p[o]] || null, index: p[o + 1], address: (p[o + 2] | (p[o + 3] << 8) | (p[o + 4] << 16) | (p[o + 5] << 24)) >>> 0, length: len, circulating: !!(lf & 0x4000), more: !!(lf & 0x8000), interrupt: p[o + 8] | (p[o + 9] << 8), data: p.subarray(o + 10, o + 10 + len), workingCounter: p[o + 10 + len] | (p[o + 11 + len] << 8) });
    o += 12 + len;
    if (!(lf & 0x8000)) break;
  }
  if (!out.datagrams.length && !out.problems.length) out.problems.push(msg('busanalysis.m.rtbus.no_datagram'));
  return out;
}
export function buildEthercat(datagrams) {
  const parts = [];
  datagrams.forEach((d, i) => {
    const data = Uint8Array.from(d.data || []), more = i < datagrams.length - 1, lf = data.length | (d.circulating ? 0x4000 : 0) | (more ? 0x8000 : 0), a = d.address >>> 0;
    parts.push(Uint8Array.from([d.command, d.index || 0, a & 255, (a >>> 8) & 255, (a >>> 16) & 255, (a >>> 24) & 255, lf & 255, lf >> 8, (d.interrupt || 0) & 255, (d.interrupt || 0) >> 8]), data, Uint8Array.from([(d.workingCounter || 0) & 255, (d.workingCounter || 0) >> 8]));
  });
  const n = parts.reduce((s, x) => s + x.length, 0), out = new Uint8Array(2 + n), head = (n & 0x7ff) | (1 << 12);
  out[0] = head & 255; out[1] = head >> 8; let o = 2; for (const x of parts) { out.set(x, o); o += x.length; }
  return out;
}

export const PROFINET_FIXED = { 0xfc01: 'alarm (high priority)', 0xfe01: 'alarm (low priority)', 0xfefc: 'discovery: hello', 0xfefd: 'discovery: get or set', 0xfefe: 'discovery: identify request', 0xfeff: 'discovery: identify response' };
export function decodeProfinet(p) {
  if (p.length < 2) return { frameId: null, kind: 'short', problems: [msg('busanalysis.m.rtbus.too_short')] };
  const frameId = (p[0] << 8) | p[1];
  if (PROFINET_FIXED[frameId]) return { frameId, kind: 'acyclic', name: PROFINET_FIXED[frameId], problems: [] };
  if (frameId >= 0x8000 && frameId <= 0xfbff) {
    if (p.length < 6) return { frameId, kind: 'cyclic', problems: [msg('busanalysis.m.rtbus.too_short_for_the_trailer')] };
    const t = p.length - 4, ds = p[t + 2];
    return { frameId, kind: 'cyclic', data: p.subarray(2, t), cycleCounter: (p[t] << 8) | p[t + 1], dataStatus: ds, status: { primary: !!(ds & 1), redundancy: !!(ds & 2), dataValid: !!(ds & 4), run: !!(ds & 16), noProblem: !!(ds & 32) }, transferStatus: p[t + 3], problems: [] };
  }
  return { frameId, kind: 'other', problems: [] };
}
/** The Ethernet payload is at least 46 bytes: the trailer sits at the END of the padded frame, so the builder pads the DATA, never the trailer. */
export function buildProfinetCyclic({ frameId = 0x8000, data = [], cycleCounter = 0, dataStatus = 0x35, transferStatus = 0, minPayload = 46 }) {
  const d = Uint8Array.from(data), need = Math.max(d.length, minPayload - 2 - 4), out = new Uint8Array(2 + need + 4);
  out[0] = frameId >> 8; out[1] = frameId & 255; out.set(d, 2); const t = 2 + need;
  out[t] = cycleCounter >> 8; out[t + 1] = cycleCounter & 255; out[t + 2] = dataStatus; out[t + 3] = transferStatus;
  return out;
}
