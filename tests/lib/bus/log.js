/* SPDX-License-Identifier: Apache-2.0 */
/**
 * log.js — CAN and CAN FD log files in ASCII, read and written, and decoded to signal series (0.12 EC.20). DOM-free.
 *
 * Exactly these text forms are read:
 *   'candump-log'      the compact log form of the Linux can-utils `candump -l` / `-L`:   (1700000000.123456) can0 123#DEADBEEF
 *                      3 hex digits = 11-bit id, 8 = 29-bit id; `#R` a remote frame; `##<flags>` a CAN FD frame (flag bit 0 = bit-rate
 *                      switch, bit 1 = error state indicator). Described in the can-utils usage text (cansend / candump help), public.
 *   'candump-console'  the screen form of `candump` with or without `-t`:   (0.010000)  can0  123   [8]  DE AD BE EF 00 00 00 00
 *   'asc'              the ASCII log form with the .asc ending that many CAN tools write:   0.010000 1  123  Rx  d 8 DE AD BE EF 00 00 00 00
 *                      an id ending in x is 29-bit; `base hex` / `base dec` in the header is honoured; CAN FD lines
 *                      (`<time> CANFD <channel> <dir> <id> [<name>] <brs> <esi> <dlc> <length> <bytes>`) are read too. Written from public
 *                      descriptions and examples of the form; not checked against a file from the maker's own program.
 * Written: 'candump-log' and 'asc'. Binary log forms (BLF, MF4 bus logging, TRC) are not read.
 * Frame: { t (seconds), channel, id, extended, fd, brs, rtr, dir: 'Rx' | 'Tx', data: Uint8Array }.
 *
 *   detectFormat(text) → name | null      parseLog(text, format?) → { format, frames, skipped }
 *   writeCandump(frames, iface?) → text      writeAsc(frames) → text
 *   decodeLog(db, frames) → { series: { 'Message.Signal': { t: [], v: [], unit } }, unknown: { idKey: count }, decoded }
 *   idStats(frames) → [{ key, id, extended, count, meanMs, minMs, maxMs }]
 *   FD_LENGTHS, dlcOf(length), lengthOf(dlc)   (CAN FD data length codes 9–15 = 12, 16, 20, 24, 32, 48, 64 bytes; ISO 11898-1:2015, the
 *   table is quoted in every CAN FD primer; not read by us in the standard itself)
 */
import { decodeFrame } from './dbc.js';

export const FD_LENGTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 20, 24, 32, 48, 64];
export const lengthOf = (dlc) => FD_LENGTHS[dlc] ?? 0;
export const dlcOf = (len) => { const i = FD_LENGTHS.findIndex((n) => n >= len); return i < 0 ? 15 : i; };
const hexBytes = (s) => { const out = new Uint8Array(s.length >> 1); for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16); return out; };
const hx = (b) => b.toString(16).toUpperCase().padStart(2, '0');

const RE_LOG = /^\((\d+(?:\.\d+)?)\)\s+(\S+)\s+([0-9A-Fa-f]{3}|[0-9A-Fa-f]{8})(##?)(\S*)\s*$/;
const RE_CON = /^(?:\(\s*(\d+(?:\.\d+)?)\)\s+)?(\S+)\s+([0-9A-Fa-f]{3}|[0-9A-Fa-f]{8})\s+\[\s*(\d+)\]\s*((?:[0-9A-Fa-f]{2}\s*)*|remote request)\s*$/;

export function detectFormat(text) {
  for (const l of String(text).split(/\r?\n/).slice(0, 200)) {
    const s = l.trim();
    if (!s) continue;
    if (RE_LOG.test(s)) return 'candump-log';
    if (/^(date |base (hex|dec))/i.test(s) || /^\d+\.\d+\s+(CANFD\s+)?\d+\s+/.test(s)) return 'asc';
    if (RE_CON.test(s)) return 'candump-console';
  }
  return null;
}

function parseCandumpLog(lines) {
  const frames = []; let skipped = 0;
  for (const l of lines) {
    const m = RE_LOG.exec(l.trim());
    if (!m) { if (l.trim()) skipped++; continue; }
    const f = { t: Number(m[1]), channel: m[2], id: parseInt(m[3], 16), extended: m[3].length === 8, fd: m[4] === '##', brs: false, rtr: false, dir: 'Rx', data: new Uint8Array(0) };
    let body = m[5];
    if (f.fd) { const flags = parseInt(body[0] || '0', 16); f.brs = !!(flags & 1); f.esi = !!(flags & 2); body = body.slice(1); }
    if (/^R/i.test(body)) f.rtr = true; else { body = body.replace(/\./g, ''); if (!/^([0-9A-Fa-f]{2})*$/.test(body)) { skipped++; continue; } f.data = hexBytes(body); }
    frames.push(f);
  }
  return { frames, skipped };
}
function parseCandumpConsole(lines) {
  const frames = []; let skipped = 0, n = 0;
  for (const l of lines) {
    const m = RE_CON.exec(l.trim());
    if (!m) { if (l.trim()) skipped++; continue; }
    const rtr = /remote/.test(m[5]), data = rtr ? new Uint8Array(0) : hexBytes(m[5].replace(/\s+/g, ''));
    frames.push({ t: m[1] !== undefined ? Number(m[1]) : n * 0.001, channel: m[2], id: parseInt(m[3], 16), extended: m[3].length === 8, fd: data.length > 8, brs: false, rtr, dir: 'Rx', data });
    n++;
  }
  return { frames, skipped };
}
function parseAsc(lines) {
  const frames = []; let skipped = 0, base = 16;
  for (const l of lines) {
    const s = l.trim();
    if (!s) continue;
    const b = /^base\s+(hex|dec)/i.exec(s);
    if (b) { base = b[1].toLowerCase() === 'hex' ? 16 : 10; continue; }
    const t = s.split(/\s+/);
    if (!/^\d+(\.\d+)?$/.test(t[0])) continue;                                    // header and trigger-block lines
    const idOf = (w) => { const ext = /x$/i.test(w), v = parseInt(w.replace(/x$/i, ''), base); return Number.isFinite(v) ? { id: v, extended: ext } : null; };
    if (t[1] === 'CANFD') {
      const id = idOf(t[4] || '');
      let i = 5;
      if (!id || !/^(Rx|Tx)$/i.test(t[3] || '')) { skipped++; continue; }
      if (!/^[01]$/.test(t[i] || '') || !/^[01]$/.test(t[i + 1] || '')) i++;      // an optional symbolic name
      const brs = t[i] === '1', len = parseInt(t[i + 3], 10), bytes = t.slice(i + 4, i + 4 + len);
      if (!Number.isFinite(len) || bytes.length !== len || bytes.some((x) => !Number.isFinite(parseInt(x, base)))) { skipped++; continue; }
      frames.push({ t: Number(t[0]), channel: t[2], ...id, fd: true, brs, esi: t[i + 1] === '1', rtr: false, dir: /tx/i.test(t[3]) ? 'Tx' : 'Rx', data: Uint8Array.from(bytes, (x) => parseInt(x, base)) });
      continue;
    }
    const id = idOf(t[2] || '');
    if (!/^\d+$/.test(t[1] || '') || !id || !/^(Rx|Tx)$/i.test(t[3] || '') || !/^[dr]$/i.test(t[4] || '')) { skipped++; continue; }   // statistics, error frames, events
    const rtr = /r/i.test(t[4]), len = rtr ? 0 : parseInt(t[5], 16), bytes = t.slice(6, 6 + len);
    if (!rtr && (bytes.length !== len || bytes.some((x) => !Number.isFinite(parseInt(x, base))))) { skipped++; continue; }
    frames.push({ t: Number(t[0]), channel: t[1], ...id, fd: false, brs: false, rtr, dir: /tx/i.test(t[3]) ? 'Tx' : 'Rx', data: Uint8Array.from(bytes, (x) => parseInt(x, base)) });
  }
  return { frames, skipped };
}
export function parseLog(text, format = null) {
  const fmt = format || detectFormat(text);
  if (!fmt) return { format: null, frames: [], skipped: 0 };
  const lines = String(text).split(/\r?\n/);
  return { format: fmt, ...(fmt === 'candump-log' ? parseCandumpLog(lines) : fmt === 'asc' ? parseAsc(lines) : parseCandumpConsole(lines)) };
}

const idText = (f) => f.id.toString(16).toUpperCase().padStart(f.extended ? 8 : 3, '0');
export function writeCandump(frames, iface = null) {
  return frames.map((f) => `(${f.t.toFixed(6)}) ${iface || f.channel || 'can0'} ${idText(f)}${f.fd ? '##' + ((f.brs ? 1 : 0) | (f.esi ? 2 : 0)).toString(16) : '#'}${f.rtr ? 'R' : Array.from(f.data, hx).join('')}`).join('\n') + '\n';
}
export function writeAsc(frames) {
  const L = ['date Thu Jan 1 00:00:00 am 1970', 'base hex  timestamps absolute', 'internal events logged', 'Begin Triggerblock']; // i18n-ignore: text written into a Vector ASC file
  for (const f of frames) {
    const id = f.id.toString(16).toUpperCase() + (f.extended ? 'x' : ''), ch = /^\d+$/.test(String(f.channel)) ? f.channel : 1, bytes = Array.from(f.data, hx).join(' ');
    if (f.fd) L.push(`${f.t.toFixed(6).padStart(11)} CANFD ${String(ch).padStart(3)} ${f.dir || 'Rx'}   ${id.padEnd(9)} ${f.brs ? 1 : 0} ${f.esi ? 1 : 0} ${dlcOf(f.data.length).toString(16)} ${String(f.data.length).padStart(2)} ${bytes}`); // i18n-ignore: text written into a Vector ASC file
    else L.push(`${f.t.toFixed(6).padStart(11)} ${ch}  ${id.padEnd(15)} ${f.dir || 'Rx'}   ${f.rtr ? 'r' : 'd ' + f.data.length.toString(16) + ' ' + bytes}`);
  }
  L.push('End TriggerBlock');
  return L.join('\n') + '\n';
}

export const idKey = (f) => (f.extended ? 'x' : '') + f.id.toString(16).toUpperCase();
export function decodeLog(db, frames) {
  const series = {}, unknown = {};
  let decoded = 0;
  for (const f of frames) {
    if (f.rtr) continue;
    const d = decodeFrame(db, f);
    if (!d) { unknown[idKey(f)] = (unknown[idKey(f)] || 0) + 1; continue; }
    decoded++;
    for (const [name, s] of Object.entries(d.signals)) {
      const k = d.message.name + '.' + name, row = (series[k] ||= { t: [], v: [], unit: s.unit });
      row.t.push(f.t); row.v.push(s.value);
    }
  }
  return { series, unknown, decoded };
}
export function idStats(frames) {
  const m = new Map();
  for (const f of frames) { const k = idKey(f); let r = m.get(k); if (!r) m.set(k, (r = { key: k, id: f.id, extended: !!f.extended, count: 0, last: null, sum: 0, minMs: Infinity, maxMs: 0 })); if (r.last !== null) { const d = (f.t - r.last) * 1000; r.sum += d; if (d < r.minMs) r.minMs = d; if (d > r.maxMs) r.maxMs = d; } r.last = f.t; r.count++; }
  return [...m.values()].map((r) => ({ key: r.key, id: r.id, extended: r.extended, count: r.count, meanMs: r.count > 1 ? r.sum / (r.count - 1) : null, minMs: r.count > 1 ? r.minMs : null, maxMs: r.count > 1 ? r.maxMs : null }));
}
