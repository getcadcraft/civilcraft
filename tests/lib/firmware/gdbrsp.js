/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gdbrsp.js — a client for the GDB remote serial protocol (0.12 EC.17.2; DOM-free, no imports).
 * Written from the protocol's public description (the "Remote Protocol" chapter of the GDB manual: packet framing `$data#cc`, the
 * modulo-256 checksum, `}` escaping, `*` run-length coding, the `g`, `m`, `M`, `Z`, `z`, `c`, `s`, `?` packets, the stop-reply forms and
 * `qXfer:features:read` for the target description). It is what a debug probe's server (OpenOCD, pyOCD, J-Link GDB server, QEMU, a
 * board's own stub) speaks on a TCP port.
 *
 * What this file is NOT: a probe driver. It needs a transport (`{ send(Uint8Array), onData(fn) }`); a browser page has no sockets, and
 * CadCraft Studio has no TCP channel for add-ons yet, so in the page the only transport is the simulated target (gdbsim.js). Through
 * Studio the add-on instead starts the person's own GDB in batch mode (`run.js gdbSteps`) and reads its output (`parseGdbOutput`). Real
 * debug probes and real boards were not available when this was written: only the simulated target and our own checks have run it.
 *
 *   checksum(text) · frame(text) · unescapeBinary(bytes) · escapeBinary(bytes) · rleDecode(text)
 *   class PacketParser { feed(bytes) → [{ type: 'ack' | 'nack' | 'interrupt' | 'packet', data?, ok? }] }
 *   CMD   builders: supported, halt, regs, readMem(addr, len), writeMem(addr, bytes), writeReg(n, hex), insertBreak, removeBreak, cont, step, kill, detach, features
 *   parseStop(text) → { kind: 'signal' | 'exit' | 'killed' | 'output' | 'error', signal, code, regs: { n: hex }, thread, reason, text }
 *   parseSupported(text) → { packetSize, features }
 *   parseFeatures(xml) → [{ name, bits, regnum }]      the register list of a target description, in g-packet order
 *   decodeRegs(hex, regs) → { name: number | bigint }  little-endian fields cut by the register list
 *   class Session { connect(), readRegisters(), readMemory(a, n), writeMemory(a, bytes), setBreakpoint(a), clearBreakpoint(a), step(), cont(), interrupt() }
 */
const hex2 = (n) => (n & 255).toString(16).padStart(2, '0');
export const checksum = (text) => { let s = 0; for (let i = 0; i < text.length; i++) s = (s + (text.charCodeAt(i) & 255)) & 255; return s; };
export const frame = (text) => '$' + text + '#' + hex2(checksum(text));
export const toHex = (bytes) => Array.from(bytes, (b) => hex2(b)).join('');
export const fromHex = (s) => { if (s.length % 2) throw new Error('rsp_odd_hex'); const o = new Uint8Array(s.length / 2); for (let i = 0; i < o.length; i++) { const v = parseInt(s.slice(i * 2, i * 2 + 2), 16); if (Number.isNaN(v)) throw new Error('rsp_bad_hex'); o[i] = v; } return o; };
/** `}` escapes: the bytes # $ } * are sent as } then the byte XOR 0x20 (binary payloads such as X and qXfer). */
export function escapeBinary(bytes) { const o = []; for (const b of bytes) { if (b === 0x23 || b === 0x24 || b === 0x7d || b === 0x2a) o.push(0x7d, b ^ 0x20); else o.push(b); } return Uint8Array.from(o); }
export function unescapeBinary(bytes) { const o = []; for (let i = 0; i < bytes.length; i++) { if (bytes[i] === 0x7d && i + 1 < bytes.length) { o.push(bytes[i + 1] ^ 0x20); i++; } else o.push(bytes[i]); } return Uint8Array.from(o); }
/** Run-length coding: `X*n` means X followed by (n - 29) more copies of X. */
export function rleDecode(text) { let o = ''; for (let i = 0; i < text.length; i++) { if (text[i] === '*' && i > 0 && i + 1 < text.length) { o += text[o.length ? o.length - 1 : 0].repeat(text.charCodeAt(i + 1) - 29); i++; } else o += text[i]; } return o; }

export class PacketParser {
  constructor() { this.state = 'idle'; this.buf = ''; this.sum = ''; }
  /** Feed bytes (Uint8Array or string); → the events found so far. A packet with a wrong checksum has ok: false. */
  feed(chunk) {
    const out = [];
    const s = typeof chunk === 'string' ? chunk : String.fromCharCode(...chunk);
    for (const c of s) {
      if (this.state === 'idle') {
        if (c === '+') out.push({ type: 'ack' }); else if (c === '-') out.push({ type: 'nack' }); else if (c === '\x03') out.push({ type: 'interrupt' }); else if (c === '$') { this.state = 'data'; this.buf = ''; }
      } else if (this.state === 'data') {
        if (c === '#') { this.state = 'sum'; this.sum = ''; } else this.buf += c;
      } else if (this.state === 'sum') {
        this.sum += c;
        if (this.sum.length === 2) { const ok = parseInt(this.sum, 16) === checksum(this.buf); out.push({ type: 'packet', data: this.buf, ok }); this.state = 'idle'; }
      }
    }
    return out;
  }
}

export const CMD = Object.freeze({
  supported: () => 'qSupported:multiprocess+;swbreak+;hwbreak+;vContSupported+;xmlRegisters=i386',
  halt: () => '?',
  regs: () => 'g',
  readMem: (addr, len) => 'm' + BigInt(addr).toString(16) + ',' + Number(len).toString(16),
  writeMem: (addr, bytes) => 'M' + BigInt(addr).toString(16) + ',' + bytes.length.toString(16) + ':' + toHex(bytes),
  writeReg: (n, hex) => 'P' + Number(n).toString(16) + '=' + hex,
  /** kind 0 software, 1 hardware breakpoint, 2 write watch, 3 read watch, 4 access watch; size = the instruction size (2 or 4 on Arm) */
  insertBreak: (kind, addr, size = 2) => 'Z' + kind + ',' + BigInt(addr).toString(16) + ',' + size,
  removeBreak: (kind, addr, size = 2) => 'z' + kind + ',' + BigInt(addr).toString(16) + ',' + size,
  cont: () => 'c', step: () => 's', kill: () => 'k', detach: () => 'D',
  features: (offset = 0, len = 0xfff) => 'qXfer:features:read:target.xml:' + offset.toString(16) + ',' + len.toString(16),
});

export function parseSupported(text) {
  const features = {}; let packetSize = null;
  for (const part of String(text).split(';')) {
    const m = /^([A-Za-z0-9_.:-]+)=(.*)$/.exec(part), p = /^([A-Za-z0-9_.:-]+)([+-?])$/.exec(part);
    if (m) { features[m[1]] = m[2]; if (m[1] === 'PacketSize') packetSize = parseInt(m[2], 16); } else if (p) features[p[1]] = p[2];
  }
  return { packetSize, features };
}
export function parseStop(text) {
  const t = rleDecode(String(text));
  if (!t) return { kind: 'error', text: t };
  const c = t[0];
  if (c === 'S' && t.length >= 3) return { kind: 'signal', signal: parseInt(t.slice(1, 3), 16), regs: {}, thread: null, reason: null };
  if (c === 'T' && t.length >= 3) {
    const o = { kind: 'signal', signal: parseInt(t.slice(1, 3), 16), regs: {}, thread: null, reason: null };
    for (const kv of t.slice(3).split(';')) {
      const i = kv.indexOf(':'); if (i < 0) continue; const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (/^[0-9a-fA-F]+$/.test(k)) o.regs[parseInt(k, 16)] = v; else if (k === 'thread') o.thread = v; else if (k === 'swbreak' || k === 'hwbreak' || k === 'watch' || k === 'rwatch' || k === 'awatch') o.reason = k;
    }
    return o;
  }
  if (c === 'W') return { kind: 'exit', code: parseInt(t.slice(1, 3), 16) };
  if (c === 'X') return { kind: 'killed', signal: parseInt(t.slice(1, 3), 16) };
  if (c === 'O') { try { return { kind: 'output', text: new TextDecoder().decode(fromHex(t.slice(1))) }; } catch { return { kind: 'error', text: t }; } }
  if (c === 'E') return { kind: 'error', code: parseInt(t.slice(1, 3), 16), text: t };
  return { kind: 'error', text: t };
}
/** `<reg name="r0" bitsize="32" regnum="0"/>` lines of a target description, in the order the g packet carries them. */
export function parseFeatures(xml) {
  const regs = []; let next = 0;
  for (const m of String(xml).matchAll(/<reg\b([^>]*)\/?>/g)) {
    const a = {}; for (const kv of m[1].matchAll(/([A-Za-z_:-]+)\s*=\s*"([^"]*)"/g)) a[kv[1]] = kv[2];
    if (!a.name || !a.bitsize) continue;
    const regnum = a.regnum !== undefined ? parseInt(a.regnum, 10) : next; next = regnum + 1;
    regs.push({ name: a.name, bits: parseInt(a.bitsize, 10), regnum });
  }
  return regs.sort((x, y) => x.regnum - y.regnum);
}
/** The g reply cut into registers (each a little-endian field of bits/8 bytes); `x` is shown for a register the stub could not read. */
export function decodeRegs(hex, regs) {
  const out = {}; let pos = 0;
  for (const r of regs) {
    const n = (r.bits / 8) * 2; const part = hex.slice(pos, pos + n); pos += n;
    if (part.length < n) break;
    if (/x/.test(part)) { out[r.name] = null; continue; }
    const b = fromHex(part); let v = 0n; for (let i = b.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(b[i]);
    out[r.name] = r.bits <= 32 ? Number(v) : v;
  }
  return out;
}
export function encodeReg(value, bits) { let v = BigInt(value), o = ''; for (let i = 0; i < bits / 8; i++) { o += hex2(Number(v & 255n)); v >>= 8n; } return o; }

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export class Session {
  /** transport: { send(Uint8Array), onData(fn(Uint8Array | string)) }; options: { timeoutMs } */
  constructor(transport, { timeoutMs = 4000 } = {}) {
    this.t = transport; this.parser = new PacketParser(); this.timeoutMs = timeoutMs; this.noAck = false; this.pending = null; this.queue = Promise.resolve(); this.regs = null; this.supported = null; this.output = [];
    this.waitingAck = null; this.reply = null;
    transport.onData((d) => this.#data(d));
  }
  #data(d) {
    for (const ev of this.parser.feed(d)) {
      if (ev.type === 'ack') { if (this.waitingAck) { this.waitingAck.res(true); this.waitingAck = null; } }
      else if (ev.type === 'nack') { if (this.waitingAck) { this.waitingAck.res(false); this.waitingAck = null; } }
      else if (ev.type === 'packet') {
        if (!this.noAck) this.#send(ev.ok ? '+' : '-');
        if (!ev.ok) continue;
        // console output ("O…") arrives before the real reply and is collected, not returned
        if (ev.data[0] === 'O' && ev.data.length > 1 && /^O[0-9a-fA-F]*$/.test(ev.data) && this.reply) { const s = parseStop(ev.data); if (s.kind === 'output') this.output.push(s.text); continue; }
        if (this.reply) { const r = this.reply; this.reply = null; r.res(ev.data); }
      }
    }
  }
  #send(text) { this.t.send(typeof text === 'string' ? Uint8Array.from(text, (c) => c.charCodeAt(0) & 255) : text); }
  /** Send one packet and wait for the reply packet (`c` and `s` wait for the stop). Packets go one at a time. */
  request(payload, { timeoutMs = this.timeoutMs, raw = false } = {}) {
    const run = async () => {
      let tries = 0;
      for (;;) {
        const replyP = new Promise((res, rej) => { this.reply = { res, rej }; });
        const ackP = this.noAck ? Promise.resolve(true) : new Promise((res) => { this.waitingAck = { res }; });
        this.#send(raw ? payload : frame(payload));
        const acked = await Promise.race([ackP, wait(timeoutMs).then(() => 'timeout')]);
        if (acked === 'timeout') { this.reply = null; this.waitingAck = null; throw Object.assign(new Error('rsp_timeout'), { code: 'timeout' }); }
        if (acked === false) { if (++tries > 3) throw Object.assign(new Error('rsp_nack'), { code: 'nack' }); continue; }
        const r = await Promise.race([replyP, wait(timeoutMs).then(() => 'timeout')]);
        if (r === 'timeout') { this.reply = null; throw Object.assign(new Error('rsp_timeout'), { code: 'timeout' }); }
        return r;
      }
    };
    const p = this.queue.then(run, run); this.queue = p.catch(() => {}); return p;
  }
  async connect() {
    this.supported = parseSupported(await this.request(CMD.supported()));
    if (this.supported.features.QStartNoAckMode === '+') { const r = await this.request('QStartNoAckMode'); if (r === 'OK') this.noAck = true; }
    // the register list: from the target description when the stub has one, else the caller supplies `session.regList`
    this.regList = null;
    if (this.supported.features['qXfer:features:read'] === '+') {
      let xml = '', off = 0;
      for (let i = 0; i < 64; i++) { const r = await this.request(CMD.features(off, 0xfff)); if (r[0] !== 'm' && r[0] !== 'l') break; const body = r.slice(1); xml += new TextDecoder().decode(unescapeBinary(Uint8Array.from(body, (c) => c.charCodeAt(0)))); off += body.length; if (r[0] === 'l') break; }
      const regs = parseFeatures(xml); if (regs.length) this.regList = regs;
    }
    this.stop = parseStop(await this.request(CMD.halt()));
    return this.stop;
  }
  async readRegisters() { const hex = await this.request(CMD.regs()); if (/^E/.test(hex)) throw Object.assign(new Error('rsp_error ' + hex), { code: 'error' }); if (!this.regList) throw Object.assign(new Error('rsp_no_register_list'), { code: 'no_regs' }); return decodeRegs(hex, this.regList); }
  async readMemory(addr, len) {
    const out = new Uint8Array(len); let done = 0; const chunk = Math.max(16, Math.floor(((this.supported && this.supported.packetSize) || 1024) / 2) - 16);
    while (done < len) { const n = Math.min(chunk, len - done); const r = await this.request(CMD.readMem(BigInt(addr) + BigInt(done), n)); if (/^E/.test(r)) throw Object.assign(new Error('rsp_memory ' + r), { code: 'memory', at: BigInt(addr) + BigInt(done) }); out.set(fromHex(r), done); done += n; }
    return out;
  }
  async writeMemory(addr, bytes) { const r = await this.request(CMD.writeMem(addr, bytes)); if (r !== 'OK') throw Object.assign(new Error('rsp_memory_write ' + r), { code: 'memory' }); }
  async writeRegister(n, value, bits = 32) { const r = await this.request(CMD.writeReg(n, encodeReg(value, bits))); if (r !== 'OK') throw Object.assign(new Error('rsp_register_write ' + r), { code: 'error' }); }
  async setBreakpoint(addr, { hardware = false, size = 2 } = {}) { const r = await this.request(CMD.insertBreak(hardware ? 1 : 0, addr, size)); if (r !== 'OK') throw Object.assign(new Error('rsp_break ' + (r || 'unsupported')), { code: 'break' }); }
  async clearBreakpoint(addr, { hardware = false, size = 2 } = {}) { const r = await this.request(CMD.removeBreak(hardware ? 1 : 0, addr, size)); if (r !== 'OK') throw Object.assign(new Error('rsp_break ' + (r || 'unsupported')), { code: 'break' }); }
  async step() { this.stop = parseStop(await this.request(CMD.step(), { timeoutMs: 15000 })); return this.stop; }
  async cont(opts = {}) { this.stop = parseStop(await this.request(CMD.cont(), { timeoutMs: opts.timeoutMs || 60000 })); return this.stop; }
  /** Ctrl-C: the single byte 0x03, no packet frame; the stop reply of the running `c` follows. */
  interrupt() { this.#send('\x03'); }
  async detach() { return this.request(CMD.detach()); }
}

// ---------------------------------------------------------------------------------------------------- GDB's own batch output (the Studio path)
/** `#0  main () at src/main.c:12` and `#1  0x08000123 in handler (x=1) at src/x.c:40` → [{ n, address, fn, file, line }] */
export function parseBacktrace(text) {
  const out = [];
  for (const l of String(text).split(/\r?\n/)) {
    const m = /^#(\d+)\s+(?:(0x[0-9a-fA-F]+)\s+in\s+)?([A-Za-z_][\w:.<>~$]*)\s*\((.*?)\)(?:\s+at\s+(.+?):(\d+))?\s*$/.exec(l);
    if (m) out.push({ n: +m[1], address: m[2] || null, fn: m[3], args: m[4], file: m[5] || null, line: m[6] ? +m[6] : null });
  }
  return out;
}
/** `info registers` lines: `r0             0x1f                31` → { r0: { hex, value } } (value from the hex column, so it is exact up to 64 bits). */
export function parseInfoRegisters(text) {
  const out = {};
  for (const l of String(text).split(/\r?\n/)) { const m = /^([A-Za-z_][\w]*)\s+(0x[0-9a-fA-F]+)\b/.exec(l); if (m) out[m[1]] = { hex: m[2], value: BigInt(m[2]) }; }
  return out;
}
/** `x/8xb 0x20000000` dumps: `0x20000000:\t0x01\t0x02 …` or `0x20000000 <buf>:\t…` → [{ address: bigint, bytes: number[] }] (word sizes cut to bytes, little-endian). */
export function parseMemoryDump(text, unit = 1) {
  const out = [];
  for (const l of String(text).split(/\r?\n/)) {
    const m = /^(0x[0-9a-fA-F]+)(?:\s+<[^>]*>)?:\s+((?:0x[0-9a-fA-F]+\s*)+)$/.exec(l); if (!m) continue;
    const bytes = []; for (const w of m[2].trim().split(/\s+/)) { let v = BigInt(w); for (let i = 0; i < unit; i++) { bytes.push(Number(v & 255n)); v >>= 8n; } }
    out.push({ address: BigInt(m[1]), bytes });
  }
  return out;
}
