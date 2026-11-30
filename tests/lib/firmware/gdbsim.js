/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gdbsim.js — a SIMULATED target that speaks the GDB remote protocol (0.12 EC.17.2; DOM-free).
 * It is a toy: a 32-bit core with registers r0..r12, sp, lr, pc and xpsr, flash and RAM regions, and a nine-instruction program format of
 * our own (see `assemble`). It exists so the Firmware panel's debugger session and the protocol client (gdbrsp.js) can be shown and
 * tested with no device. It is NOT an Arm core and says nothing about real silicon, timing or peripherals.
 *
 *   assemble(text, { origin }) → { bytes: Uint8Array, labels, listing: [{ addr, text }], origin }
 *       movs rN,#i · adds rN,#i · subs rN,#i · cmp rN,#i · bne L · b L · str rN,@addr · bkpt · nop       (`L:` labels, `;` comments, i 0..255)
 *       one instruction = 2 bytes: (op << 12) | (reg << 8) | arg, arg = the immediate, a halfword offset from the next instruction, or
 *       (str) the index of a 4-byte slot at RAM origin
 *   class SimTarget { transport(), registers, memory, step(), run(maxSteps) }
 *   makeLink(target) → a transport for gdbrsp.Session: { send, onData }
 */
import { frame, PacketParser, toHex, fromHex, unescapeBinary, escapeBinary } from './gdbrsp.js';

const OPS = { movs: 1, adds: 2, subs: 3, cmp: 4, bne: 5, b: 6, str: 7, bkpt: 8, nop: 9 };
const OPNAME = Object.fromEntries(Object.entries(OPS).map(([k, v]) => [v, k]));
export function assemble(text, { origin = 0x08000000 } = {}) {
  const lines = [], labels = {};
  let addr = origin;
  for (const raw of String(text).split(/\r?\n/)) {
    let l = raw.replace(/;.*$/, '').trim(); if (!l) continue;
    const m = /^([A-Za-z_]\w*):\s*(.*)$/.exec(l); if (m) { labels[m[1]] = addr; l = m[2].trim(); if (!l) continue; }
    lines.push({ addr, text: l }); addr += 2;
  }
  const bytes = new Uint8Array(lines.length * 2);
  lines.forEach((ln, i) => {
    const mm = /^([a-z]+)\s*(.*)$/.exec(ln.text); const op = mm && OPS[mm[1]]; if (!op) throw new Error('sim_unknown_instruction ' + ln.text);
    const args = mm[2].split(',').map((x) => x.trim()).filter(Boolean); let reg = 0, arg = 0;
    const R = (s) => { const r = /^r(\d{1,2})$/.exec(s || ''); if (!r || +r[1] > 12) throw new Error('sim_bad_register ' + ln.text); return +r[1]; };
    const I = (s) => { const v = /^#(\d+)$/.exec(s || ''); if (!v || +v[1] > 255) throw new Error('sim_bad_immediate ' + ln.text); return +v[1]; };
    if (op <= 4) { reg = R(args[0]); arg = I(args[1]); }
    else if (op === 5 || op === 6) { if (!(args[0] in labels)) throw new Error('sim_unknown_label ' + ln.text); arg = ((labels[args[0]] - (ln.addr + 2)) / 2) & 255; }
    else if (op === 7) { reg = R(args[0]); const a = /^@(\d+)$/.exec(args[1] || ''); if (!a) throw new Error('sim_bad_address ' + ln.text); arg = +a[1]; }
    const w = (op << 12) | (reg << 8) | arg; bytes[i * 2] = w & 255; bytes[i * 2 + 1] = w >> 8;
  });
  return { bytes, labels, listing: lines, origin };
}

const REG_NAMES = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10', 'r11', 'r12', 'sp', 'lr', 'pc', 'xpsr'];
export const TARGET_XML = '<?xml version="1.0"?>\n<target version="1.0">\n<feature name="org.gnu.gdb.arm.core">\n' + REG_NAMES.map((n, i) => '<reg name="' + n + '" bitsize="32" regnum="' + i + '"/>').join('\n') + '\n</feature>\n</target>\n';

export class SimTarget {
  constructor({ program = null, flashOrigin = 0x08000000, ramOrigin = 0x20000000, ramSize = 4096 } = {}) {
    this.flashOrigin = flashOrigin; this.ramOrigin = ramOrigin;
    this.flash = program ? program.bytes.slice() : new Uint8Array(0);
    this.ram = new Uint8Array(ramSize);
    this.registers = new Array(17).fill(0); this.registers[13] = ramOrigin + ramSize; this.registers[15] = flashOrigin; this.registers[16] = 0x01000000;
    this.zero = false; this.breakpoints = new Set(); this.halted = true; this.steps = 0;
  }
  get pc() { return this.registers[15]; }
  #region(addr, len) {
    if (addr >= this.flashOrigin && addr + len <= this.flashOrigin + this.flash.length) return [this.flash, addr - this.flashOrigin, false];
    if (addr >= this.ramOrigin && addr + len <= this.ramOrigin + this.ram.length) return [this.ram, addr - this.ramOrigin, true];
    return null;
  }
  read(addr, len) { const r = this.#region(addr, len); return r ? r[0].slice(r[1], r[1] + len) : null; }
  write(addr, bytes) { const r = this.#region(addr, bytes.length); if (!r || !r[2]) return false; r[0].set(bytes, r[1]); return true; }
  /** Run one instruction. → 'ok' | 'bkpt' | 'fault' (pc outside flash) */
  step() {
    const f = this.read(this.pc, 2); if (!f) return 'fault';
    const w = f[0] | (f[1] << 8), op = w >> 12, reg = (w >> 8) & 15, arg = w & 255;
    let next = this.pc + 2; this.steps++;
    const rs = this.registers;
    switch (OPNAME[op]) {
      case 'movs': rs[reg] = arg; this.zero = arg === 0; break;
      case 'adds': rs[reg] = (rs[reg] + arg) >>> 0; this.zero = rs[reg] === 0; break;
      case 'subs': rs[reg] = (rs[reg] - arg) >>> 0; this.zero = rs[reg] === 0; break;
      case 'cmp': this.zero = rs[reg] === arg; break;
      case 'bne': if (!this.zero) next += ((arg << 24) >> 24) * 2; break;
      case 'b': next += ((arg << 24) >> 24) * 2; break;
      case 'str': { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, rs[reg], true); this.write(this.ramOrigin + arg * 4, b); break; }
      case 'bkpt': this.registers[15] = next; return 'bkpt';
      default: break;
    }
    this.registers[15] = next >>> 0;
    return 'ok';
  }
}
const regHex = (v) => { let s = ''; let x = v >>> 0; for (let i = 0; i < 4; i++) { s += (x & 255).toString(16).padStart(2, '0'); x >>>= 8; } return s; };

/** A transport for gdbrsp.Session wired to a SimTarget (answers every packet; `c` runs in slices so the 0x03 interrupt can land). */
export function makeLink(target, { noAck = false } = {}) {
  let cb = null, ack = true, running = null, interrupt = false;
  const parser = new PacketParser();
  const out = (text) => { if (cb) Promise.resolve().then(() => cb(text)); };
  const reply = (data) => out(frame(data));
  const stopReply = (sig, why) => `T${sig.toString(16).padStart(2, '0')}0f:${regHex(target.registers[15])};0d:${regHex(target.registers[13])};thread:1;${why ? why + ':;' : ''}`;
  function handle(p) {
    if (p === 'qSupported' || p.startsWith('qSupported:')) return reply('PacketSize=4000;swbreak+;hwbreak+;QStartNoAckMode+;qXfer:features:read+');
    if (p === 'QStartNoAckMode') { reply('OK'); ack = false; return undefined; }
    if (p.startsWith('qXfer:features:read:target.xml:')) { const [o, l] = p.split(':')[4].split(',').map((x) => parseInt(x, 16)); const chunk = TARGET_XML.slice(o, o + l); const esc = new TextDecoder('latin1').decode(escapeBinary(Uint8Array.from(chunk, (c) => c.charCodeAt(0)))); return reply((o + l >= TARGET_XML.length ? 'l' : 'm') + esc); }
    if (p === '?') return reply(stopReply(5));
    if (p === 'g') return reply(target.registers.map(regHex).join(''));
    if (p[0] === 'P') { const [n, v] = p.slice(1).split('='); const i = parseInt(n, 16); if (i >= 17) return reply('E01'); const b = fromHex(v); target.registers[i] = (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0; return reply('OK'); }
    if (p[0] === 'm') { const [a, l] = p.slice(1).split(','); const d = target.read(parseInt(a, 16), parseInt(l, 16)); return reply(d ? toHex(d) : 'E14'); }
    if (p[0] === 'M') { const [h, d] = p.slice(1).split(':'); const [a] = h.split(','); return reply(target.write(parseInt(a, 16), fromHex(d)) ? 'OK' : 'E14'); }
    if (p[0] === 'X') { const i = p.indexOf(':'); const [a] = p.slice(1, i).split(','); const raw = unescapeBinary(Uint8Array.from(p.slice(i + 1), (c) => c.charCodeAt(0))); return reply(target.write(parseInt(a, 16), raw) ? 'OK' : 'E14'); }
    if (p[0] === 'Z' || p[0] === 'z') { const [k, a] = p.slice(1).split(','); if (k !== '0' && k !== '1') return reply(''); const ad = parseInt(a, 16); if (p[0] === 'Z') target.breakpoints.add(ad); else target.breakpoints.delete(ad); return reply('OK'); }
    if (p === 's') { const r = target.step(); return reply(r === 'fault' ? stopReply(11) : stopReply(5)); }
    if (p === 'c') {
      interrupt = false;
      const slice = () => {
        for (let i = 0; i < 2000; i++) {
          if (interrupt) { running = null; return reply(stopReply(2)); }
          const r = target.step();
          if (r === 'fault') { running = null; return reply(stopReply(11)); }
          if (r === 'bkpt') { running = null; return reply(stopReply(5)); }
          if (target.breakpoints.has(target.pc)) { running = null; return reply(stopReply(5, 'swbreak')); }
        }
        running = setTimeout(slice, 0);
      };
      running = setTimeout(slice, 0); return undefined;
    }
    if (p === 'D') return reply('OK');
    if (p === 'k') return undefined;
    return reply('');   // not supported: the protocol's empty reply
  }
  return {
    send(bytes) {
      for (const ev of parser.feed(bytes)) {
        if (ev.type === 'interrupt') { interrupt = true; continue; }
        if (ev.type !== 'packet') continue;
        if (ack && !noAck) out(ev.ok ? '+' : '-');
        if (ev.ok) handle(ev.data);
      }
    },
    onData(fn) { cb = fn; },
    stop() { if (running) clearTimeout(running); },
  };
}
