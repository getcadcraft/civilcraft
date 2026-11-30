/* SPDX-License-Identifier: Apache-2.0 */
/**
 * xcp.js — XCP packets on CAN: the standard commands built, the answers decoded, and a simulated slave with a small memory to talk
 * to (0.12 EC.20). DOM-free.
 *
 * NOT CHECKED AGAINST THE STANDARD: XCP is the ASAM MCD-1 XCP standard, which we do not hold. The packet identifiers, layouts and
 * error codes below are the ones in the public descriptions of the protocol (the freely available reference book on XCP and tool
 * documentation); none was read by us in the standard's own text. `CHECKED_AGAINST_STANDARD` is false and the panel says so.
 *
 * On CAN one packet is one frame: byte 0 is the packet identifier. Master to slave: a command (0xC0–0xFF). Slave to master: 0xFF
 * positive answer, 0xFE error (+ code), 0xFD event, 0xFC service request, below that measurement data. Multi-byte numbers follow the
 * slave's byte order, which the answer to CONNECT gives (bit 0 of the communication-mode byte: 1 = most significant byte first).
 * Built here: CONNECT, DISCONNECT, GET_STATUS, SYNCH, GET_COMM_MODE_INFO, GET_ID, SET_MTA, UPLOAD, SHORT_UPLOAD, DOWNLOAD.
 * Not built: measurement lists (DAQ / STIM), calibration page switching, flash programming, seed and key, the block transfer modes.
 *
 *   COMMANDS, ERRORS      build(name, fields, { msbFirst }) → Uint8Array      decodeCommand(bytes, { msbFirst }) → { name, … }
 *   decodeAnswer(bytes, commandName, { msbFirst }) → { kind: 'positive' | 'error' | 'event' | 'service' | 'data', … }
 *   createSlave({ memory: { address: Uint8Array }, msbFirst, maxCto }) → { answer(commandBytes) → answerBytes, read(address, n) }
 */
import { msg } from './messages.js';
export const CHECKED_AGAINST_STANDARD = false;
export const COMMANDS = { CONNECT: 0xff, DISCONNECT: 0xfe, GET_STATUS: 0xfd, SYNCH: 0xfc, GET_COMM_MODE_INFO: 0xfb, GET_ID: 0xfa, SET_MTA: 0xf6, UPLOAD: 0xf5, SHORT_UPLOAD: 0xf4, DOWNLOAD: 0xf0 };
export const ERRORS = {
  // i18n-ignore-start: protocol terms named by the standard, shown as the standard names them
  0x00: 'command processor synchronised', 0x10: 'command was not executed, the slave is busy', 0x11: 'measurement is running', 0x12: 'programming is running', 0x20: 'unknown command',
  0x21: 'command syntax not valid', 0x22: 'parameter out of range', 0x23: 'the memory is write protected', 0x24: 'access denied', 0x25: 'access locked, a key is needed', 0x26: 'page not valid',
  0x27: 'mode not valid', 0x28: 'segment not valid', 0x29: 'sequence error', 0x2a: 'measurement configuration not valid', 0x30: 'memory overflow', 0x31: 'generic error', 0x32: 'verification failed',
  // i18n-ignore-end
};
const NAME = Object.fromEntries(Object.entries(COMMANDS).map(([k, v]) => [v, k]));
const put = (v, n, msb) => { const out = []; for (let i = 0; i < n; i++) out.push((v / 2 ** (8 * (msb ? n - 1 - i : i))) & 255); return out; };
const get = (b, at, n, msb) => { let v = 0; for (let i = 0; i < n; i++) v += b[at + i] * 2 ** (8 * (msb ? n - 1 - i : i)); return v; };

export function build(name, f = {}, { msbFirst = false } = {}) {
  const pid = COMMANDS[name];
  if (pid === undefined) throw new Error(msg('busanalysis.m.xcp.unknown_command', { name }));
  switch (name) {
    case 'CONNECT': return Uint8Array.from([pid, f.mode ?? 0]);
    case 'GET_ID': return Uint8Array.from([pid, f.type ?? 1]);
    case 'SET_MTA': return Uint8Array.from([pid, 0, 0, f.extension ?? 0, ...put(f.address ?? 0, 4, msbFirst)]);
    case 'UPLOAD': return Uint8Array.from([pid, f.count ?? 1]);
    case 'SHORT_UPLOAD': return Uint8Array.from([pid, f.count ?? 1, 0, f.extension ?? 0, ...put(f.address ?? 0, 4, msbFirst)]);
    case 'DOWNLOAD': { const d = Array.from(f.data || []); if (d.length > 6) throw new Error(msg('busanalysis.m.xcp.download_carries_at_most_6')); return Uint8Array.from([pid, d.length, ...d]); }
    default: return Uint8Array.from([pid]);
  }
}
export function decodeCommand(bytes, { msbFirst = false } = {}) {
  const b = Uint8Array.from(bytes), name = NAME[b[0]];
  if (!name) return { name: null, pid: b[0], error: b[0] >= 0xc0 ? msg('busanalysis.m.xcp.a_command_this_add_on') : msg('busanalysis.m.xcp.not_a_command_packet') };
  const out = { name, pid: b[0] };
  if (name === 'CONNECT') out.mode = b[1] ?? 0;
  else if (name === 'GET_ID') out.type = b[1];
  else if (name === 'SET_MTA') { out.extension = b[3]; out.address = get(b, 4, 4, msbFirst); }
  else if (name === 'UPLOAD') out.count = b[1];
  else if (name === 'SHORT_UPLOAD') { out.count = b[1]; out.extension = b[3]; out.address = get(b, 4, 4, msbFirst); }
  else if (name === 'DOWNLOAD') { out.count = b[1]; out.data = b.slice(2, 2 + b[1]); }
  return out;
}
export function decodeAnswer(bytes, command = null, { msbFirst = false } = {}) {
  const b = Uint8Array.from(bytes);
  if (!b.length) return { kind: 'empty', error: msg('busanalysis.m.xcp.no_bytes') };
  if (b[0] === 0xfe) return { kind: 'error', code: b[1], reason: ERRORS[b[1]] || null };
  if (b[0] === 0xfd) return { kind: 'event', code: b[1] };
  if (b[0] === 0xfc) return { kind: 'service', code: b[1] };
  if (b[0] !== 0xff) return { kind: 'data', pid: b[0], data: b.slice(1) };
  const out = { kind: 'positive', command };
  if (command === 'CONNECT' && b.length >= 8) { const msb = !!(b[2] & 1); Object.assign(out, { resources: { calibration: !!(b[1] & 1), measurement: !!(b[1] & 4), stimulation: !!(b[1] & 8), programming: !!(b[1] & 16) }, msbFirst: msb, addressGranularity: 1 << ((b[2] >> 1) & 3), maxCto: b[3], maxDto: get(b, 4, 2, msb), protocolVersion: b[6], transportVersion: b[7] }); }
  else if (command === 'GET_STATUS' && b.length >= 6) Object.assign(out, { sessionStatus: b[1], protection: b[2], configId: get(b, 4, 2, msbFirst) });
  else if (command === 'GET_COMM_MODE_INFO' && b.length >= 8) Object.assign(out, { optional: b[2], maxBlockSize: b[4], minSeparation: b[5], queueSize: b[6], driverVersion: b[7] });
  else if (command === 'GET_ID' && b.length >= 8) Object.assign(out, { mode: b[1], length: get(b, 4, 4, msbFirst) });
  else if (command === 'UPLOAD' || command === 'SHORT_UPLOAD') out.data = b.slice(1);
  return out;
}

export function createSlave({ memory = {}, msbFirst = false, maxCto = 8, id = 'CC-XCP-SIM' } = {}) {
  const mem = new Map();
  for (const [a, bytes] of Object.entries(memory)) Array.from(bytes).forEach((v, i) => mem.set(Number(a) + i, v));
  let connected = false, mta = 0;
  const err = (c) => Uint8Array.from([0xfe, c]), ok = (rest = []) => Uint8Array.from([0xff, ...rest]);
  const readAt = (a, n) => { const out = []; for (let i = 0; i < n; i++) { if (!mem.has(a + i)) return null; out.push(mem.get(a + i)); } return out; };
  return {
    read: (a, n) => readAt(a, n),
    get connected() { return connected; },
    answer(cmd) {
      const c = decodeCommand(cmd, { msbFirst });
      if (!c.name) return err(0x20);
      if (c.name === 'CONNECT') { connected = true; return ok([0x05, msbFirst ? 1 : 0, maxCto, ...put(8, 2, msbFirst), 1, 1]); }
      if (!connected) return err(0x29);
      switch (c.name) {
        case 'DISCONNECT': connected = false; return ok();
        case 'GET_STATUS': return ok([0, 0, 0, ...put(0, 2, msbFirst)]);
        case 'SYNCH': return err(0x00);
        case 'GET_COMM_MODE_INFO': return ok([0, 0, 0, 0, 0, 0, 1]);
        case 'GET_ID': { const bytes = Array.from(id, (ch) => ch.charCodeAt(0)); mta = 0xf0000000; bytes.forEach((v, i) => mem.set(mta + i, v)); return ok([0, 0, 0, ...put(bytes.length, 4, msbFirst)]); }
        case 'SET_MTA': mta = c.address; return ok();
        case 'UPLOAD': case 'SHORT_UPLOAD': {
          if (c.count < 1 || c.count > maxCto - 1) return err(0x22);
          const a = c.name === 'UPLOAD' ? mta : c.address, d = readAt(a, c.count);
          if (!d) return err(0x24);
          mta = a + c.count; return ok(d);
        }
        case 'DOWNLOAD': {
          if (cmd.length < 2 + c.count || c.count < 1) return err(0x21);
          if (readAt(mta, c.count) === null) return err(0x23);
          Array.from(c.data).forEach((v, i) => mem.set(mta + i, v)); mta += c.count; return ok();
        }
        default: return err(0x20);
      }
    },
  };
}
