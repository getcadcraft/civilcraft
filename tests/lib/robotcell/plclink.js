/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plclink.js — the cell's signals on a REAL PLC over Modbus TCP, through a pipe (0.12 EC.19). Our own Modbus TCP client codec with the write functions that
 * lib/live (read only by design) does not have, a stand-in server for the tests and the browser, and a run of the robot program against the link.
 *
 * Frames: "MODBUS Application Protocol Specification V1.1b3" (modbus.org) §4 (the MBAP header: transaction id, protocol id 0, length, unit id) and §6
 * (function 1 read coils, 3 read holding registers, 5 write single coil, 6 write single register, 15 write multiple coils, 16 write multiple registers).
 * The layouts were written from memory of that text and are checked here against the worked examples as I recall them (marked: not re-read in the document).
 *
 *   mbRequest({tid, unit, fc, address, quantity?, value?, values?}) → bytes      mbParse(bytes) → {tid, unit, fc, bits?|words?|address, quantity|value, exception?}
 *   MbFrames (stream splitter: push(bytes) → [frame])      memoryServer({coils, holding, unit}) → { handle(bytes) → bytes, coils, holding, writes }
 *   pipes: loopbackPipe(server) · studioPipe(net, {host, port}) (Studio's gated pipe cadcraftDesktop.liveNet; see the note below)
 *   new ModbusClient(pipe, {unit, timeoutMs}) → readCoils / writeCoil / writeCoils / readHolding / writeRegister (all async)
 *   linkWiring(steps, {outBase, inBase, inKind}) → [{signal, direction, fc, address, bit}] the table a person gives the PLC engineer
 *   plcServer(plc, steps, {outBase, inBase}) → a memoryServer with a soft PLC under it: robot outputs arrive in coils, the PLC's outputs come back
 *   runWithLink(prog, analysis, client, opts) → Promise<{ok, finished, time, steps, events, timeouts, writes, reads, problems}>
 *
 * Signal numbers map to addresses: robot output N is written to coil outBase+N; robot input N is read from coil (inKind 'coil') or discrete input
 * (inKind 'discrete') inBase+N. Nothing is written unless `allowWrite` is set, only to coils named by the program's own `out` statements, and the outputs
 * are put back to off when the run ends (resetOutputs, default on). A run is not real time unless `realtime: true`; the clock steps one poll at a time.
 *
 * STUDIO (0.12 EC.19, owner decision "Per device, opt-in"): the pipe's reads (function 1 and 3: the PLC's outputs into robot inputs) pass Studio's gate for every device. A write
 * (function 5, 6, 15, 16) leaves Studio only on a connection to a device the person NAMED in Studio's "Device writes" (address + port, approved in Studio's own dialog), off by default,
 * every write logged there. studioPipe checks that before sending and the Rust gate (desktop-shell live_net.rs) checks again; a refused write throws "Writes to host:port are off. In Studio
 * open "Device writes", name the device ... press "Allow writes"." and runWithLink reports it as a problem. This file never works around the gate. The panel's own "Allow writes to the PLC"
 * box is a second, separate yes for one run.
 */
import { projectFromST } from '../plc/runtime.js';
import { callbackPlant } from '../plc/bind.js';
import { SoftPLC } from '../plc/sim.js';
import { problem } from '../motion/math.js';
import { signalWiring } from './plcio.js';
import { modbusFrameIsWrite, writePermission, writesOffMessage, isWritesOff } from '../live/read.js';
import { msg } from './msgs.js';

export const FC = { readCoils: 1, readHolding: 3, writeCoil: 5, writeRegister: 6, writeCoils: 15, writeRegisters: 16 };
export const EXCEPTIONS = { 1: 'illegal function', 2: 'illegal data address', 3: 'illegal data value', 4: 'server device failure', 6: 'server device busy' };
const LIM = { bits: 2000, outBits: 1968, regs: 125 };

export class ModbusError extends Error { constructor(code, text) { super(text); this.code = code; } }

export function mbRequest({ tid = 1, unit = 1, fc, address, quantity, value, values }) {
  if (!Number.isInteger(address) || address < 0 || address > 0xffff) throw new ModbusError('address', msg('rcell.modbus.address'));
  let pdu;
  const u16 = (n) => [(n >> 8) & 255, n & 255];
  if (fc === 1 || fc === 3) {
    const max = fc === 1 ? LIM.bits : LIM.regs;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > max) throw new ModbusError('quantity', msg('rcell.modbus.read', { max }));
    pdu = [fc, ...u16(address), ...u16(quantity)];
  } else if (fc === 5) pdu = [5, ...u16(address), value ? 0xff : 0, 0];
  else if (fc === 6) { if (!Number.isInteger(value) || value < 0 || value > 0xffff) throw new ModbusError('value', msg('rcell.modbus.value')); pdu = [6, ...u16(address), ...u16(value)]; }
  else if (fc === 15) {
    const n = values && values.length; if (!n || n > LIM.outBits) throw new ModbusError('quantity', msg('rcell.modbus.coils', { max: LIM.outBits }));
    const bytes = new Array(Math.ceil(n / 8)).fill(0); values.forEach((v, i) => { if (v) bytes[i >> 3] |= 1 << (i & 7); });
    pdu = [15, ...u16(address), ...u16(n), bytes.length, ...bytes];
  } else if (fc === 16) {
    const n = values && values.length; if (!n || n > 123) throw new ModbusError('quantity', msg('rcell.modbus.regs'));
    pdu = [16, ...u16(address), ...u16(n), n * 2, ...values.flatMap(u16)];
  } else throw new ModbusError('function', msg('rcell.modbus.function', { fc }));
  if (address + (quantity || (values ? values.length : 1)) > 0x10000) throw new ModbusError('range', msg('rcell.modbus.range'));
  const len = pdu.length + 1;
  return Uint8Array.from([...u16(tid), 0, 0, ...u16(len), unit, ...pdu]);
}

/** One whole ADU → fields. `req` (optional {fc, quantity}) is used for the bit count of a coil read. */
export function mbParse(bytes, req = {}) {
  const b = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
  if (b.length < 9) throw new ModbusError('short', msg('rcell.modbus.short'));
  const tid = (b[0] << 8) | b[1], pid = (b[2] << 8) | b[3], len = (b[4] << 8) | b[5], unit = b[6], fc = b[7];
  if (pid !== 0) throw new ModbusError('protocol', msg('rcell.modbus.protocol', { pid }));
  if (len !== b.length - 6) throw new ModbusError('length', msg('rcell.modbus.length'));
  if (fc & 0x80) return { tid, unit, fc: fc & 0x7f, exception: b[8], text: EXCEPTIONS[b[8]] || msg('rcell.modbus.exception', { code: b[8] }) };
  if (fc === 1) { const n = b[8]; if (b.length !== 9 + n) throw new ModbusError('length', msg('rcell.modbus.bytecount')); const q = req.quantity || n * 8, bits = []; for (let i = 0; i < q; i++) bits.push(!!((b[9 + (i >> 3)] >> (i & 7)) & 1)); return { tid, unit, fc, bits }; }
  if (fc === 3) { const n = b[8]; if (b.length !== 9 + n || n % 2) throw new ModbusError('length', msg('rcell.modbus.bytecount')); const words = []; for (let i = 0; i < n; i += 2) words.push((b[9 + i] << 8) | b[10 + i]); return { tid, unit, fc, words }; }
  if (fc === 5 || fc === 6 || fc === 15 || fc === 16) {
    if (b.length !== 12) throw new ModbusError('length', msg('rcell.modbus.write12'));
    const address = (b[8] << 8) | b[9], x = (b[10] << 8) | b[11];
    return fc === 5 ? { tid, unit, fc, address, value: x === 0xff00 } : fc === 6 ? { tid, unit, fc, address, value: x } : { tid, unit, fc, address, quantity: x };
  }
  throw new ModbusError('function', msg('rcell.modbus.answer', { fc }));
}

/** Splits a TCP byte stream into whole ADUs (the length field says where each ends). */
export class MbFrames {
  constructor() { this.buf = new Uint8Array(0); }
  push(chunk) {
    const c = chunk instanceof Uint8Array ? chunk : Uint8Array.from(chunk), n = new Uint8Array(this.buf.length + c.length); n.set(this.buf); n.set(c, this.buf.length); this.buf = n;
    const out = [];
    for (;;) {
      if (this.buf.length < 6) break;
      const len = (this.buf[4] << 8) | this.buf[5];
      if (len < 2 || len > 254) throw new ModbusError('length', msg('rcell.modbus.frame'));
      if (this.buf.length < 6 + len) break;
      out.push(this.buf.slice(0, 6 + len)); this.buf = this.buf.slice(6 + len);
    }
    return out;
  }
}

/** A server over plain memory: coils and holding registers (65536 each). handle(bytes) answers one request ADU. */
export function memoryServer({ unit = 1, onWrite = null } = {}) {
  const coils = new Uint8Array(65536), holding = new Uint16Array(65536), writes = [];
  const exc = (tid, u, fc, code) => Uint8Array.from([(tid >> 8) & 255, tid & 255, 0, 0, 0, 3, u, fc | 0x80, code]);
  function handle(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
    const tid = (b[0] << 8) | b[1], u = b[6], fc = b[7], addr = (b[8] << 8) | b[9], q = (b[10] << 8) | b[11];
    if (u !== unit) return null;
    const reply = (pdu) => Uint8Array.from([(tid >> 8) & 255, tid & 255, 0, 0, 0, pdu.length + 1, u, ...pdu]);
    if (fc === 1) {
      if (q < 1 || q > LIM.bits) return exc(tid, u, fc, 3); if (addr + q > 65536) return exc(tid, u, fc, 2);
      const bytesOut = new Array(Math.ceil(q / 8)).fill(0); for (let i = 0; i < q; i++) if (coils[addr + i]) bytesOut[i >> 3] |= 1 << (i & 7);
      return reply([1, bytesOut.length, ...bytesOut]);
    }
    if (fc === 3) {
      if (q < 1 || q > LIM.regs) return exc(tid, u, fc, 3); if (addr + q > 65536) return exc(tid, u, fc, 2);
      const w = []; for (let i = 0; i < q; i++) w.push((holding[addr + i] >> 8) & 255, holding[addr + i] & 255);
      return reply([3, w.length, ...w]);
    }
    if (fc === 5) { const v = (b[10] << 8) | b[11]; if (v !== 0 && v !== 0xff00) return exc(tid, u, fc, 3); coils[addr] = v ? 1 : 0; writes.push({ fc, address: addr, value: !!v }); if (onWrite) onWrite({ fc, address: addr, count: 1 }); return reply([5, b[8], b[9], b[10], b[11]]); }
    if (fc === 6) { holding[addr] = (b[10] << 8) | b[11]; writes.push({ fc, address: addr, value: holding[addr] }); if (onWrite) onWrite({ fc, address: addr, count: 1 }); return reply([6, b[8], b[9], b[10], b[11]]); }
    if (fc === 15) {
      const n = b[12]; if (q < 1 || q > LIM.outBits || n !== Math.ceil(q / 8) || b.length !== 13 + n) return exc(tid, u, fc, 3); if (addr + q > 65536) return exc(tid, u, fc, 2);
      for (let i = 0; i < q; i++) coils[addr + i] = (b[13 + (i >> 3)] >> (i & 7)) & 1;
      writes.push({ fc, address: addr, count: q }); if (onWrite) onWrite({ fc, address: addr, count: q }); return reply([15, b[8], b[9], b[10], b[11]]);
    }
    if (fc === 16) {
      const n = b[12]; if (q < 1 || q > 123 || n !== q * 2 || b.length !== 13 + n) return exc(tid, u, fc, 3); if (addr + q > 65536) return exc(tid, u, fc, 2);
      for (let i = 0; i < q; i++) holding[addr + i] = (b[13 + i * 2] << 8) | b[14 + i * 2];
      writes.push({ fc, address: addr, count: q }); if (onWrite) onWrite({ fc, address: addr, count: q }); return reply([16, b[8], b[9], b[10], b[11]]);
    }
    return exc(tid, u, fc, 1);
  }
  return { handle, coils, holding, writes, unit };
}

/** A pipe whose far end is a memoryServer in this page (the stand-in for a PLC in the browser test). */
export function loopbackPipe(server, { refuseWrites = false, writeAllowed = true, host = 'standin', port = 502 } = {}) {
  const fr = new MbFrames(), queue = []; let closed = false;
  return {
    async send(bytes) {
      if (closed) throw new ModbusError('closed', msg('rcell.modbus.closed'));
      for (const f of fr.push(bytes)) {
        if (!writeAllowed && modbusFrameIsWrite(f)) throw new ModbusError('writes_off', 'writes_off: ' + writesOffMessage({ host, port }));
        if (refuseWrites && f[7] !== 1 && f[7] !== 3) throw new ModbusError('refused', msg('rcell.modbus.refused', { fc: f[7] }));
        const r = server.handle(f); if (r) queue.push(r);
      }
    },
    async recv() { return queue.length ? queue.shift() : new Uint8Array(0); },
    async close() { closed = true; },
  };
}
/**
 * Studio's gated pipe (cadcraftDesktop.liveNet: open({protocol:'modbus', host, port}) → id, send(id, bytes), recv(id, waitMs), close(id)).
 * A write frame is sent only when Studio's "Device writes" list holds this host and port; Studio checks again in Rust. `pipe.permission` says what was found when it opened.
 */
export async function studioPipe(net, { host, port } = {}) {
  if (!net || typeof net.open !== 'function') throw new ModbusError('bridge', msg('rcell.modbus.nostudio'));
  const p = port || 502, perm = await writePermission(net, { host, port: p });
  const id = await net.open({ protocol: 'modbus', host, port: p });
  const off = () => new ModbusError('writes_off', 'writes_off: ' + writesOffMessage({ host, port: p }));
  return {
    permission: perm,
    async send(b) {
      if (modbusFrameIsWrite(b) && perm.known && !(await writePermission(net, { host, port: p })).on) throw off();
      try { await net.send(id, b); } catch (e) { if (isWritesOff(e)) throw off(); throw e; }
    },
    recv: (ms = 200) => net.recv(id, ms),
    close: () => net.close(id),
  };
}

export class ModbusClient {
  constructor(pipe, { unit = 1, timeoutMs = 3000, sleep = null } = {}) { this.pipe = pipe; this.unit = unit; this.tid = 0; this.timeoutMs = timeoutMs; this.frames = new MbFrames(); this.sent = 0; this.refused = []; this.sleep = sleep; }
  async _call(req, parseReq = {}) {
    this.tid = (this.tid % 0xffff) + 1;
    const bytes = mbRequest({ ...req, tid: this.tid, unit: this.unit });
    try { await this.pipe.send(bytes); } catch (e) { this.refused.push({ fc: req.fc, text: e.message }); throw new ModbusError('refused', msg('rcell.modbus.sendfail', { fc: req.fc, reason: e.message })); }
    this.sent++;
    const until = Date.now() + this.timeoutMs;
    for (;;) {
      const got = await this.pipe.recv(Math.min(200, this.timeoutMs));
      if (got && got.length) for (const f of this.frames.push(got)) { const r = mbParse(f, parseReq); if (r.tid === this.tid) { if (r.exception) throw new ModbusError('exception', msg('rcell.modbus.plcanswer', { text: r.text, fc: req.fc })); return r; } }
      if (Date.now() > until) throw new ModbusError('timeout', msg('rcell.modbus.timeout', { fc: req.fc }));
      if (this.sleep) await this.sleep(1);
    }
  }
  async readCoils(address, quantity) { return (await this._call({ fc: 1, address, quantity }, { quantity })).bits; }
  async writeCoil(address, value) { return this._call({ fc: 5, address, value: !!value }); }
  async writeCoils(address, values) { return this._call({ fc: 15, address, values }); }
  async readHolding(address, quantity) { return (await this._call({ fc: 3, address, quantity })).words; }
  async writeRegister(address, value) { return this._call({ fc: 6, address, value }); }
  async close() { try { await this.pipe.close(); } catch { /* closing a dead pipe */ } }
}

/** The address table for the PLC engineer: which Modbus address carries which cell signal. */
export function linkWiring(steps, { outBase = 0, inBase = 0, inKind = 'coil' } = {}) {
  const outs = [...new Set(steps.filter((s) => s.op === 'out').map((s) => s.n))].sort((a, b) => a - b), ins = [...new Set(steps.filter((s) => s.op === 'waitin').map((s) => s.n))].sort((a, b) => a - b);
  return [...outs.map((n) => ({ signal: msg('rcell.signal.out', { n }), direction: msg('rcell.dir.out'), fc: 5, address: outBase + n, bit: n })), ...ins.map((n) => ({ signal: msg('rcell.signal.in', { n }), direction: msg('rcell.dir.in'), fc: inKind === 'coil' ? 1 : 2, address: inBase + n, bit: n }))];
}

/** A memory server with a soft PLC under it. advance(ms) scans the PLC for that long: it reads the robot's output coils, runs, and writes its outputs to the input coils. */
export function plcServer(plcSource, steps, { outBase = 0, inBase = 0, cycleMs = 10, unit = 1 } = {}) {
  const wiring = signalWiring(steps), srv = memoryServer({ unit }), din = {}, project = projectFromST('PROGRAM Main\n' + wiring.st + '\n' + plcSource + '\nEND_PROGRAM');
  const errs = project.problems.filter((p) => p.severity === 'error'); if (errs.length) return { server: null, problems: errs };
  const plc = new SoftPLC(project, { program: 'Main', cycleMs });
  const plant = callbackPlant({ sense: () => { const o = {}; for (const n of Object.values(wiring.sense)) o[n] = !!srv.coils[outBase + +n.slice(2)]; return o; }, command: (name, v) => { din[name] = !!v; srv.coils[inBase + +name.slice(2)] = v ? 1 : 0; } });
  plc.bind(plant, { sense: wiring.sense, command: wiring.command });
  let acc = 0;
  const advance = (ms) => { acc += ms; while (acc >= cycleMs - 1e-9) { plc.cycle(); acc -= cycleMs; } };
  return { server: srv, plc, advance, wiring, problems: [] };
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * The program's signal steps against a PLC behind `client`. Moves and waits use their planned times from the analysis; every `pollMs` the link writes the robot
 * outputs that changed and reads the robot inputs that are waited on. `tick(dtMs)` (optional) is called each poll: a stand-in server uses it to scan its PLC.
 */
export async function runWithLink(prog, analysis, client, { allowWrite = false, pollMs = 20, inBase = 0, outBase = 0, inKind = 'coil', timeout = 60, seconds = 600, realtime = false, tick = null, resetOutputs = true } = {}) {
  const problems = [], events = [], steps = [], segs = analysis.segments.filter((s) => s.op !== 'start');
  const outs = [...new Set(segs.filter((s) => s.op === 'out').map((s) => s.n))];
  if (outs.length && !allowWrite) return { ok: false, finished: false, time: 0, steps, events, timeouts: 0, writes: 0, reads: 0, problems: [problem('robotcell.link.nowrite', 'error', msg('rcell.link.nowrite'))] };
  if (inKind !== 'coil') return { ok: false, finished: false, time: 0, steps, events, timeouts: 0, writes: 0, reads: 0, problems: [problem('robotcell.link.kind', 'error', msg('rcell.link.kind'))] };
  const dt = pollMs / 1000, din = {}; let writes = 0, reads = 0, now = 0, idx = 0, elapsed = 0, waited = 0, segStart = null, timeouts = 0, finished = false;
  const level = {};
  const setOut = async (n, on, t) => { level[n] = on; await client.writeCoil(outBase + n, on); writes++; events.push({ t, signal: 'do' + n, value: on, by: 'robot' }); };
  const readIns = async (list) => { if (!list.length) return; const lo = Math.min(...list), hi = Math.max(...list); const bits = await client.readCoils(inBase + lo, hi - lo + 1); reads++; for (const n of list) { const v = bits[n - lo]; if (din[n] !== v) { din[n] = v; events.push({ t: now, signal: 'di' + n, value: v, by: 'plc' }); } } };
  try {
    const maxTicks = Math.round(seconds / dt);
    for (let tick_i = 0; tick_i < maxTicks && !finished; tick_i++) {
      if (tick) await tick(pollMs);
      if (realtime) await sleepMs(pollMs);
      const wantIn = segs[idx] && segs[idx].op === 'waitin' ? [segs[idx].n] : [];
      await readIns(wantIn);
      let rem = dt;
      while (rem > 1e-12) {
        if (idx >= segs.length) { finished = true; break; }
        const seg = segs[idx], tNow = now + (dt - rem);
        if (segStart === null) segStart = tNow;
        const done = (end) => { steps.push({ line: seg.line, label: seg.label, t0: segStart, t1: end, waited }); idx++; elapsed = 0; waited = 0; segStart = null; };
        if (seg.op === 'out') { await setOut(seg.n, seg.on, tNow); done(tNow); continue; }
        if (seg.op === 'waitin') {
          if ((din[seg.n] || false) === seg.on) { done(tNow); continue; }
          waited += rem; const limit = seg.timeout || timeout;
          if (tNow + rem - segStart > limit) { timeouts++; problems.push(problem('robotcell.link.stall', 'error', msg(seg.on ? 'rcell.plc.stall.on' : 'rcell.plc.stall.off', { line: seg.line, limit, n: seg.n }), [], { line: seg.line })); steps.push({ line: seg.line, label: seg.label, t0: segStart, t1: tNow + rem, waited, stalled: true }); finished = true; }
          rem = 0; break;
        }
        const need = seg.T, use = Math.min(rem, need - elapsed); elapsed += use; rem -= use;
        if (elapsed >= need - 1e-12) done(now + (dt - rem));
      }
      now += dt;
      if (idx >= segs.length) finished = true;
    }
    if (!finished) problems.push(problem('robotcell.link.time', 'error', msg('rcell.link.time', { seconds })));
  } catch (e) {
    problems.push(problem('robotcell.link.' + (e.code || 'error'), 'error', e.message));
  } finally {
    if (resetOutputs) for (const n of Object.keys(level)) if (level[n]) { try { await client.writeCoil(outBase + +n, false); writes++; } catch { /* the link is down: nothing more can be done from here */ } }
  }
  const last = steps.length ? steps[steps.length - 1].t1 : 0;
  return { ok: !problems.length && !timeouts, finished: finished && !timeouts && !problems.length, time: last, steps, events, timeouts, writes, reads, problems };
}
