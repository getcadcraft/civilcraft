/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sim.js — a simulated bus that plays the other nodes from the database (0.12 EC.20). DOM-free. Virtual time: the same setup gives the
 * same frames every time, so a test can count them.
 *
 * Every message whose sender is a simulated node is sent on its cycle (the database attribute GenMsgCycleTime in ms — a convention of
 * common tools — or the rule's own `cycleMs`, else 100 ms). Each signal follows a rule:
 *   { kind: 'const', value }                     a fixed physical value (default: 0, or the attribute GenSigStartValue as a raw value)
 *   { kind: 'counter', step = 1 }                counts up each time the message is sent and wraps at the signal's bit length
 *   { kind: 'checksum', fn = 'xor8', … }         filled last, from the other payload bytes, by a function from the registry below
 *   { kind: 'sine', mean, amplitude, periodS }   { kind: 'ramp', from, to, periodS }   { kind: 'mux', values: [0, 1, …] } (multiplexer walks the list)
 * guessRules(db) proposes counters and checksums from signal names (…Counter / …Alive / …Cnt, …Checksum / …CRC / …Chk); a guess is a
 * starting point the person changes — a real checksum is whatever the maker defined.
 *
 * Checksum registry (each takes the payload with the checksum's own byte left out, and the rule):
 *   xor8      exclusive-or of the bytes                         sum8     sum of the bytes modulo 256
 *   crc8      CRC-8 with the rule's own poly / init / xorOut / reflect (bitwise, MSB first unless reflect)
 *   crc8-j1850   poly 0x1D init 0xFF xorOut 0xFF   (catalogue "CRC-8/SAE-J1850", check value 0x4B for "123456789")
 *   crc8-2f      poly 0x2F init 0xFF xorOut 0xFF   (catalogue "CRC-8/AUTOSAR", check value 0xDF)
 *   The two parameter sets and check values are from the public "Catalogue of parametrised CRC algorithms" (reveng.sourceforge.io);
 *   the test checks our code against those check values. registerChecksum(name, fn) adds your own.
 *
 *   crc8(bytes, { poly, init, xorOut, reflect }) → number      CHECKSUMS      registerChecksum(name, fn)
 *   guessRules(db) → { 'Message.Signal': rule }
 *   createBus(db, { simulate: [node names] | null (all), rules, channel }) → { step(untilS) → frames, run(seconds) → frames, plan, timeS }
 *   checkLog(db, frames, rules) → { counters: [{ key, frames, jumps }], checksums: [{ key, frames, bad }] }
 */
import { cycleMs, encodeFrame, isFd, attr } from './dbc.js';
import { rawGet, rawSet } from './signal.js';
import { msg as say } from './messages.js';

export function crc8(bytes, { poly = 0x1d, init = 0xff, xorOut = 0xff, reflect = false } = {}) {
  let c = init & 0xff;
  if (reflect) { let rp = 0; for (let i = 0; i < 8; i++) if (poly & (1 << i)) rp |= 0x80 >> i; for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ rp : c >>> 1; } return (c ^ xorOut) & 0xff; }
  for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ poly) & 0xff : (c << 1) & 0xff; }
  return (c ^ xorOut) & 0xff;
}
export const CHECKSUMS = {
  xor8: (bytes) => bytes.reduce((a, b) => a ^ b, 0),
  sum8: (bytes) => bytes.reduce((a, b) => (a + b) & 0xff, 0),
  crc8: (bytes, rule) => crc8(bytes, rule),
  'crc8-j1850': (bytes) => crc8(bytes, { poly: 0x1d, init: 0xff, xorOut: 0xff }),
  'crc8-2f': (bytes) => crc8(bytes, { poly: 0x2f, init: 0xff, xorOut: 0xff }),
};
export function registerChecksum(name, fn) { if (!/^[a-z0-9-]{2,24}$/.test(name) || typeof fn !== 'function') throw new Error('registerChecksum: a short name and a function'); CHECKSUMS[name] = fn; }

export function guessRules(db) {
  const out = {};
  for (const m of db.messages) for (const s of m.signals) {
    const k = m.name + '.' + s.name;
    if (s.mux === 'M') out[k] = { kind: 'mux', values: [...new Set(m.signals.filter((x) => typeof x.mux === 'number').map((x) => x.mux))].sort((a, b) => a - b) };
    else if (/(counter|alive|cnt|rolling)/i.test(s.name)) out[k] = { kind: 'counter', step: 1 };
    else if (/(checksum|crc|chk)/i.test(s.name) && s.length === 8 && s.start % 8 === 0) out[k] = { kind: 'checksum', fn: 'xor8' };
  }
  return out;
}
/** The checksum of a payload for one 8-bit, byte-aligned signal: every other byte, in order. */
export function checksumOf(sig, data, rule) {
  const at = sig.littleEndian ? sig.start >> 3 : sig.start >> 3, fn = CHECKSUMS[rule.fn || 'xor8'];
  if (!fn) throw new Error(say('busanalysis.m.sim.unknown_checksum_function', { fn: rule.fn }));
  return fn(Array.from(data).filter((_, i) => i !== at), rule) & 0xff;
}

export function createBus(db, { simulate = null, rules = null, channel = 'sim0' } = {}) {
  const R = rules || guessRules(db), sim = new Set(simulate || db.nodes);
  const plan = db.messages.filter((m) => sim.has(m.sender)).map((m) => ({ msg: m, cycle: (R[m.name] && R[m.name].cycleMs) || cycleMs(db, m) || 100, next: 0, sent: 0, state: {} }));
  let now = 0;
  function build(p, tS) {
    const m = p.msg, values = {}, late = [];
    let mux = null;
    for (const s of m.signals) {
      const k = m.name + '.' + s.name, r = R[k] || { kind: 'const' };
      if (r.kind === 'mux') { const list = r.values && r.values.length ? r.values : [0]; mux = list[p.sent % list.length]; }
      else if (r.kind === 'counter') { const mod = 2 ** Math.min(s.length, 32); values[s.name] = (((p.sent * (r.step || 1)) % mod) * s.factor) + s.offset; }
      else if (r.kind === 'checksum') late.push([s, r]);
      else if (r.kind === 'sine') values[s.name] = (r.mean || 0) + (r.amplitude ?? 1) * Math.sin((2 * Math.PI * tS) / (r.periodS || 1));
      else if (r.kind === 'ramp') { const ph = (tS % (r.periodS || 1)) / (r.periodS || 1); values[s.name] = (r.from || 0) + ((r.to ?? 1) - (r.from || 0)) * ph; }
      else { const start = attr(db, 'GenSigStartValue', s); values[s.name] = r.value !== undefined ? r.value : typeof start === 'number' ? start * s.factor + s.offset : s.offset <= 0 && 0 >= s.min ? 0 : s.min; }
    }
    const { data } = encodeFrame(db, m, values, mux);
    for (const [s, r] of late) rawSet(data, s.start, s.length, s.littleEndian, BigInt(checksumOf(s, data, r)));
    return { t: tS, channel, id: m.id, extended: !!m.extended, fd: isFd(db, m), brs: false, rtr: false, dir: 'Rx', data };
  }
  return {
    plan: plan.map((p) => ({ message: p.msg.name, sender: p.msg.sender, cycleMs: p.cycle })),
    get timeS() { return now / 1000; },
    /** Advance virtual time to `untilS` and return the frames sent, in time order (ties: database order). */
    step(untilS) {
      const until = untilS * 1000, out = [];
      for (;;) {
        let best = null;
        for (const p of plan) if (p.next < until && (!best || p.next < best.next)) best = p;
        if (!best) break;
        out.push(build(best, best.next / 1000)); best.sent++; best.next += best.cycle;
      }
      now = until;
      return out;
    },
    run(seconds) { return this.step(now / 1000 + seconds); },
  };
}

/** Counters that jump and checksums that do not match, in a log. */
export function checkLog(db, frames, rules = null) {
  const R = rules || guessRules(db), counters = {}, checksums = {};
  for (const f of frames) {
    const m = db.messages.find((x) => x.id === f.id && !!x.extended === !!f.extended);
    if (!m) continue;
    for (const s of m.signals) {
      const k = m.name + '.' + s.name, r = R[k];
      if (!r) continue;
      if (r.kind === 'counter') {
        const c = (counters[k] ||= { key: k, frames: 0, jumps: 0, last: null }), v = Number(rawGet(f.data, s.start, s.length, s.littleEndian)), mod = 2 ** Math.min(s.length, 32);
        if (c.last !== null && v !== (c.last + (r.step || 1)) % mod) c.jumps++;
        c.last = v; c.frames++;
      } else if (r.kind === 'checksum') {
        const c = (checksums[k] ||= { key: k, frames: 0, bad: 0 });
        if (Number(rawGet(f.data, s.start, s.length, s.littleEndian)) !== checksumOf(s, f.data, r)) c.bad++;
        c.frames++;
      }
    }
  }
  return { counters: Object.values(counters).map(({ last, ...c }) => c), checksums: Object.values(checksums) };
}
