/* SPDX-License-Identifier: Apache-2.0 */

import { msg } from './messages.js';
/**
 * scpi.js — SCPI program messages parsed, and three simulated instruments that answer them (0.12 EC.21). DOM-free, no imports.
 *
 * Syntax (SCPI-99 Volume 1 "Syntax and Style", ch. 6 and 7, with IEEE 488.2 for the common commands and the block format; SCPI-99 is
 * free from the IVI Foundation, read there):
 *   - a program message is commands separated by ';'. A command is a header (mnemonics joined by ':'), then parameters separated by ','.
 *   - a mnemonic has a long and a short form (VOLTage = VOLT); either may be sent, in any letter case, nothing in between.
 *   - a header ending in '?' is a query. A leading ':' starts from the root; without it a later command in the same message starts
 *     at the level the one before left off (so "VOLT 5;CURR 1" after "SOUR:" style paths works as the standard says).
 *   - common commands start with '*' (*IDN?, *RST, *CLS, *OPC, *OPC?, *ESR?, *STB?) and do not change the level.
 *   - a pattern node in [brackets] is optional: "[SOURce:]VOLTage[:LEVel]".
 *   - errors go to a queue read with SYSTem:ERRor? ("0,\"No error\"" when empty). Numbers used, from SCPI-99 Volume 2 ch. 21:
 *     -113 Undefined header, -109 Missing parameter, -108 Parameter not allowed, -222 Data out of range, -224 Illegal parameter value.
 *   - a definite-length block answer is '#', one digit n, n digits of byte count, then the bytes (IEEE 488.2 § 8.7.9).
 * The three instruments' command sets are GENERIC: built from the standard's measurement and source subsystems (MEASure, CONFigure,
 * SOURce, OUTPut) and, for the scope, a plain WAVeform subsystem of our own. They are no maker's command set; a real instrument's
 * manual decides what it accepts.
 *
 *   parseProgram(text) → [{ header: [mnemonic…], query, common, args: [text…], fromRoot }]
 *   matchHeader(pattern, mnemonics) → { ok, suffixes: [n…] }      numberArg(text, { min, max, def }) → number | 'MIN' | 'MAX' | NaN
 *   createInstrument({ idn, commands: { pattern: fn(args, ctx) }, reset }) → { execute(text) → string | Uint8Array | null, errors }
 *   block(bytes) → Uint8Array      parseBlock(bytes | string) → Uint8Array
 *   createBench({ loadOhms, seed }) → { psu, dmm, scope, state, tick(ms) }     three instruments wired together (see below)
 *   simTransport(instrument) → { kind: 'sim', query(cmd) → Promise<string | Uint8Array | null> }
 */
const RE_MNEM = /^([A-Za-z][A-Za-z_]*)(\d*)$/;

export function parseProgram(text) {
  const out = [];
  // split on ';' outside quotes
  const parts = []; let cur = '', q = null;
  for (const c of String(text).trim()) { if (q) { cur += c; if (c === q) q = null; } else if (c === '"' || c === "'") { q = c; cur += c; } else if (c === ';') { parts.push(cur); cur = ''; } else cur += c; }
  parts.push(cur);
  for (const p0 of parts) {
    const p = p0.trim();
    if (!p) continue;
    const sp = p.search(/\s/), head = sp < 0 ? p : p.slice(0, sp), rest = sp < 0 ? '' : p.slice(sp + 1).trim();
    const query = head.endsWith('?'), h = query ? head.slice(0, -1) : head, common = h.startsWith('*'), fromRoot = h.startsWith(':');
    const args = []; let a = '', aq = null;
    for (const c of rest) { if (aq) { a += c; if (c === aq) aq = null; } else if (c === '"' || c === "'") { aq = c; a += c; } else if (c === ',') { args.push(a.trim()); a = ''; } else a += c; }
    if (a.trim() || args.length) args.push(a.trim());
    out.push({ header: common ? [h.toUpperCase()] : h.replace(/^:/, '').split(':'), query, common, args, fromRoot });
  }
  return out;
}
/** "[SOURce:]VOLTage[:LEVel]" → [{ long, short, optional, suffix }] */
function patternNodes(pattern) {
  const nodes = []; let opt = false, cur = '';
  const push = () => { if (cur) { const m = /^([A-Za-z_]+?)(<n>)?$/.exec(cur); nodes.push({ long: m[1].toUpperCase(), short: m[1].replace(/[a-z]/g, ''), optional: opt, suffix: !!m[2] }); cur = ''; } };
  for (const c of pattern) { if (c === '[') { push(); opt = true; } else if (c === ']') { push(); opt = false; } else if (c === ':') push(); else cur += c; }
  push();
  return nodes;
}
const PATTERNS = new Map();
export function matchHeader(pattern, mnemonics) {
  let nodes = PATTERNS.get(pattern);
  if (!nodes) PATTERNS.set(pattern, (nodes = patternNodes(pattern)));
  const suffixes = [];
  let i = 0;
  for (const n of nodes) {
    const m = i < mnemonics.length ? RE_MNEM.exec(mnemonics[i]) : null, name = m ? m[1].toUpperCase() : null;
    if (m && (name === n.long || name === n.short) && (n.suffix || !m[2])) { if (n.suffix) suffixes.push(m[2] ? Number(m[2]) : 1); i++; } else if (!n.optional) return { ok: false, suffixes };
  }
  return { ok: i === mnemonics.length, suffixes };
}
const UNIT = { '': 1, V: 1, A: 1, S: 1, HZ: 1, OHM: 1, MV: 1e-3, MA: 1e-3, MS: 1e-3, KHZ: 1e3, KOHM: 1e3, UV: 1e-6, UA: 1e-6, US: 1e-6, MHZ: 1e6, MOHM: 1e6, NS: 1e-9 };
export function numberArg(text) {
  const s = String(text || '').trim().toUpperCase();
  if (s === 'MIN' || s === 'MINIMUM') return 'MIN';
  if (s === 'MAX' || s === 'MAXIMUM') return 'MAX';
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?)\s*([A-Z]*)$/.exec(s);
  return m && UNIT[m[2]] !== undefined ? Number(m[1]) * UNIT[m[2]] : NaN;
}
/** SCPI-99 Volume 1 § 7.2: numbers go out as NR3-style text; six significant digits after the point here. */
export const nr3 = (v) => { const s = Number(v).toExponential(6).toUpperCase(); return (v >= 0 ? '+' : '') + s.replace(/E([+-])(\d)$/, 'E$10$2'); };
export function block(bytes) { const len = String(bytes.length), out = new Uint8Array(2 + len.length + bytes.length); out[0] = 0x23; out[1] = 0x30 + len.length; for (let i = 0; i < len.length; i++) out[2 + i] = len.charCodeAt(i); out.set(bytes, 2 + len.length); return out; }
export function parseBlock(b) {
  const x = typeof b === 'string' ? Uint8Array.from(b, (c) => c.charCodeAt(0) & 255) : b;
  if (x[0] !== 0x23) throw new Error(msg('ccbench.scpi.not_block'));
  const n = x[1] - 0x30, len = Number(String.fromCharCode(...x.subarray(2, 2 + n)));
  if (!(n >= 1 && n <= 9) || 2 + n + len > x.length) throw new Error(msg('ccbench.scpi.bad_block_length'));
  return x.slice(2 + n, 2 + n + len);
}

export const ERR = { header: [-113, 'Undefined header'], missing: [-109, 'Missing parameter'], extra: [-108, 'Parameter not allowed'], range: [-222, 'Data out of range'], illegal: [-224, 'Illegal parameter value'] };
class ScpiError extends Error { constructor(kind) { super(kind); this.kind = kind; } }
export const fail = (kind) => { throw new ScpiError(kind); };

export function createInstrument({ idn, commands, reset = () => {} }) {
  const errors = [], list = Object.entries(commands);
  let esr = 0;
  const std = {
    '*IDN': (a, c) => (c.query ? idn : fail('header')), '*RST': () => { reset(); return null; }, '*CLS': () => { errors.length = 0; esr = 0; return null; },
    '*OPC': (a, c) => (c.query ? '1' : ((esr |= 1), null)), '*ESR': (a, c) => { if (!c.query) fail('header'); const v = esr; esr = 0; return String(v); }, '*STB': (a, c) => (c.query ? String(errors.length ? 4 : 0) : fail('header')),
  };
  return {
    idn, errors,
    /** One program message in, the answer out: text (several answers joined by ';'), a block, or null when nothing was asked. */
    execute(text) {
      const answers = []; let level = [], blockOut = null;
      for (const cmd of parseProgram(text)) {
        try {
          let r;
          if (cmd.common) { const f = std[cmd.header[0]]; if (!f) fail('header'); r = f(cmd.args, cmd); }
          else {
            const path = cmd.fromRoot ? cmd.header : [...level, ...cmd.header];
            let hit = null, m = null;
            for (const [pat, fn] of list) { m = matchHeader(pat, path); if (m.ok) { hit = fn; break; } }
            if (!hit && !cmd.fromRoot && level.length) for (const [pat, fn] of list) { m = matchHeader(pat, cmd.header); if (m.ok) { hit = fn; break; } }
            if (!hit) { if (/^SYST(EM)?:ERR(OR)?(:NEXT)?$/i.test(path.join(':')) && cmd.query) { const e = errors.shift(); answers.push(e ? e[0] + ',"' + e[1] + '"' : '0,"No error"'   /* i18n-ignore: the SCPI standard's reply text */); continue; } fail('header'); }
            level = path.slice(0, -1);
            r = hit(cmd.args, { query: cmd.query, suffixes: m.suffixes });
          }
          if (cmd.query && r === null) fail('header');
          if (r instanceof Uint8Array) blockOut = r; else if (r !== null && r !== undefined) answers.push(String(r));
        } catch (e) {
          if (!(e instanceof ScpiError)) throw e;
          errors.push(ERR[e.kind] || ERR.header); esr |= e.kind === 'header' || e.kind === 'missing' || e.kind === 'extra' ? 32 : 16;   // command error / execution error bits
          if (errors.length > 20) errors.shift();
        }
      }
      return blockOut || (answers.length ? answers.join(';') : null);
    },
  };
}

/** A small seeded generator (mulberry32, public domain) so a simulated reading repeats in a test. */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const num = (args, { min = -Infinity, max = Infinity } = {}) => { if (!args.length) fail('missing'); if (args.length > 1) fail('extra'); const v = numberArg(args[0]); if (v === 'MIN') return min; if (v === 'MAX') return max; if (Number.isNaN(v)) fail('illegal'); if (v < min || v > max) fail('range'); return v; };
const onOff = (args) => { if (!args.length) fail('missing'); const s = args[0].toUpperCase(); if (s === 'ON' || s === '1') return true; if (s === 'OFF' || s === '0') return false; return fail('illegal'); };
const none = (args) => { if (args.length) fail('extra'); };

/**
 * Three instruments on one simulated bench:
 *   psu    a 30 V / 3 A supply driving a resistive load (state.loadOhms). Constant voltage while V / R ≤ the current limit,
 *          else constant current: I = limit, V = limit × R (Ohm's law). Output off = 0 V, 0 A.
 *   dmm    a multimeter across that load: volts = the supply's output voltage, amps = its current, ohms = the load. `noise` adds a
 *          seeded error (a fraction of the reading), 0 by default so a test reads exact values.
 *   scope  a two-channel scope: channel 1 looks at its own built-in signal source (SOURce:FUNCtion SIN | SQU, :FREQuency, :VOLTage =
 *          amplitude, :VOLTage:OFFSet), channel 2 at the supply's output (a flat line). WAVeform:DATA? gives ACQuire:POINts samples over
 *          10 divisions of TIMebase:SCALe, as ASCII numbers or as a signed 8-bit block scaled by WAVeform:PREamble?
 *          (points, x increment, x origin, y increment, y origin: volts = byte × y increment + y origin).
 */
export function createBench({ loadOhms = 10, seed = 1, noise = 0 } = {}) {
  const state = { loadOhms, noise, timeS: 0 }, rand = rng(seed);
  const P = { volt: 0, curr: 1, on: false }, D = { fn: 'VOLT' }, S = { fn: 'SIN', freq: 1000, ampl: 1, offs: 0, tscale: 1e-3, points: 1000, src: 1, fmt: 'ASC', scale: [1, 1] };
  const out = () => { if (!P.on) return { v: 0, i: 0, mode: 'OFF' }; const i = P.volt / state.loadOhms; return i <= P.curr ? { v: P.volt, i, mode: 'CV' } : { v: P.curr * state.loadOhms, i: P.curr, mode: 'CC' }; };
  const jitter = (v) => (state.noise ? v * (1 + state.noise * (rand() * 2 - 1)) : v);
  const psu = createInstrument({ idn: 'CadCraft,Simulated power supply,PSU0001,1.0'   /* i18n-ignore: *IDN? reply of the simulated instrument */, reset: () => { P.volt = 0; P.curr = 1; P.on = false; }, commands: {
    '[SOURce:]VOLTage[:LEVel][:IMMediate][:AMPLitude]': (a, c) => (c.query ? nr3(P.volt) : ((P.volt = num(a, { min: 0, max: 30 })), null)),
    '[SOURce:]CURRent[:LEVel][:IMMediate][:AMPLitude]': (a, c) => (c.query ? nr3(P.curr) : ((P.curr = num(a, { min: 0, max: 3 })), null)),
    'OUTPut[:STATe]': (a, c) => (c.query ? (P.on ? '1' : '0') : ((P.on = onOff(a)), null)),
    'OUTPut:MODE': (a, c) => (c.query ? out().mode : fail('header')),
    'MEASure[:SCALar]:VOLTage[:DC]': (a, c) => (c.query ? nr3(jitter(out().v)) : fail('header')),
    'MEASure[:SCALar]:CURRent[:DC]': (a, c) => (c.query ? nr3(jitter(out().i)) : fail('header')),
  } });
  const read = () => jitter(D.fn === 'VOLT' ? out().v : D.fn === 'CURR' ? out().i : state.loadOhms);
  const dmm = createInstrument({ idn: 'CadCraft,Simulated multimeter,DMM0001,1.0', reset: () => { D.fn = 'VOLT'; }, commands: {
    'CONFigure[:SCALar]:VOLTage[:DC]': (a, c) => (c.query ? fail('header') : ((D.fn = 'VOLT'), null)), 'CONFigure[:SCALar]:CURRent[:DC]': (a, c) => (c.query ? fail('header') : ((D.fn = 'CURR'), null)), 'CONFigure[:SCALar]:RESistance': (a, c) => (c.query ? fail('header') : ((D.fn = 'RES'), null)),
    'CONFigure': (a, c) => (c.query ? '"' + D.fn + '"' : fail('missing')),
    'MEASure[:SCALar]:VOLTage[:DC]': (a, c) => (c.query ? ((D.fn = 'VOLT'), nr3(read())) : fail('header')), 'MEASure[:SCALar]:CURRent[:DC]': (a, c) => (c.query ? ((D.fn = 'CURR'), nr3(read())) : fail('header')), 'MEASure[:SCALar]:RESistance': (a, c) => (c.query ? ((D.fn = 'RES'), nr3(read())) : fail('header')),
    'READ': (a, c) => (c.query ? nr3(read()) : fail('header')), 'FETCh': (a, c) => (c.query ? nr3(read()) : fail('header')),
  } });
  /** The scope's samples for a channel: volts at t = k × (10 × time per division / points). */
  const wave = (ch) => {
    const n = S.points, dt = (10 * S.tscale) / n, y = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const t = k * dt;
      if (ch === 2) y[k] = out().v;
      else { const ph = S.freq * t; y[k] = S.offs + (S.fn === 'SQU' ? (ph - Math.floor(ph) < 0.5 ? S.ampl : -S.ampl) : S.ampl * Math.sin(2 * Math.PI * ph)); }
      if (state.noise) y[k] += state.noise * S.ampl * (rand() * 2 - 1);
    }
    return { y, dt };
  };
  const preamble = (ch) => { const w = wave(ch); let lo = Infinity, hi = -Infinity; for (const v of w.y) { if (v < lo) lo = v; if (v > hi) hi = v; } const span = hi - lo || 1; return { points: S.points, xinc: w.dt, xorg: 0, yinc: span / 254, yorg: (hi + lo) / 2, w }; };
  const scope = createInstrument({ idn: 'CadCraft,Simulated oscilloscope,SCP0001,1.0', reset: () => Object.assign(S, { fn: 'SIN', freq: 1000, ampl: 1, offs: 0, tscale: 1e-3, points: 1000, src: 1, fmt: 'ASC', scale: [1, 1] }), commands: {
    'SOURce:FUNCtion[:SHAPe]': (a, c) => { if (c.query) return S.fn; if (!a.length) fail('missing'); const s = a[0].toUpperCase(); if (/^SIN(USOID)?$/.test(s)) S.fn = 'SIN'; else if (/^SQU(ARE)?$/.test(s)) S.fn = 'SQU'; else fail('illegal'); return null; },
    'SOURce:FREQuency': (a, c) => (c.query ? nr3(S.freq) : ((S.freq = num(a, { min: 1e-3, max: 1e8 })), null)),
    'SOURce:VOLTage:OFFSet': (a, c) => (c.query ? nr3(S.offs) : ((S.offs = num(a, { min: -10, max: 10 })), null)),
    'SOURce:VOLTage[:LEVel][:AMPLitude]': (a, c) => (c.query ? nr3(S.ampl) : ((S.ampl = num(a, { min: 0, max: 10 })), null)),
    'TIMebase:SCALe': (a, c) => (c.query ? nr3(S.tscale) : ((S.tscale = num(a, { min: 1e-9, max: 100 })), null)),
    'CHANnel<n>:SCALe': (a, c) => { const ch = c.suffixes[0]; if (ch < 1 || ch > 2) fail('header'); return c.query ? nr3(S.scale[ch - 1]) : ((S.scale[ch - 1] = num(a, { min: 1e-3, max: 100 })), null); },
    'ACQuire:POINts': (a, c) => (c.query ? String(S.points) : ((S.points = Math.round(num(a, { min: 10, max: 100000 }))), null)),
    'WAVeform:SOURce': (a, c) => { if (c.query) return 'CHAN' + S.src; if (!a.length) fail('missing'); const m = /^CHAN(?:NEL)?([12])$/i.exec(a[0]); if (!m) fail('illegal'); S.src = Number(m[1]); return null; },
    'WAVeform:FORMat': (a, c) => { if (c.query) return S.fmt; if (!a.length) fail('missing'); const s = a[0].toUpperCase(); if (/^ASC(II)?$/.test(s)) S.fmt = 'ASC'; else if (s === 'BYTE') S.fmt = 'BYTE'; else fail('illegal'); return null; },
    'WAVeform:PREamble': (a, c) => { if (!c.query) fail('header'); const p = preamble(S.src); return [p.points, nr3(p.xinc), nr3(p.xorg), nr3(p.yinc), nr3(p.yorg)].join(','); },
    'WAVeform:DATA': (a, c) => { if (!c.query) fail('header'); const p = preamble(S.src); if (S.fmt === 'ASC') return Array.from(p.w.y, (v) => v.toExponential(5)).join(','); return block(Uint8Array.from(p.w.y, (v) => Math.max(-127, Math.min(127, Math.round((v - p.yorg) / p.yinc))) & 255)); },
    'MEASure:FREQuency': (a, c) => (c.query ? nr3(S.src === 1 ? S.freq : 0) : fail('header')),
    'MEASure:VPP': (a, c) => { if (!c.query) fail('header'); const y = wave(S.src).y; let lo = Infinity, hi = -Infinity; for (const v of y) { if (v < lo) lo = v; if (v > hi) hi = v; } return nr3(hi - lo); },
    'MEASure:VRMS': (a, c) => { if (!c.query) fail('header'); const y = wave(S.src).y; let s = 0; for (const v of y) s += v * v; return nr3(Math.sqrt(s / y.length)); },
  } });
  void none;
  return { psu, dmm, scope, state, output: out, tick(ms) { state.timeS += ms / 1000; } };
}
export function simTransport(instrument) { return { kind: 'sim', async query(cmd) { return instrument.execute(cmd); } }; }
/** A real instrument through CadCraft Studio (lib/buslab/runner.js): one batch per call. Not run by us against a real instrument. */
export function studioTransport(runner, script, { host, port = 5025, timeoutMs = 3000, allowPublic = false }) {
  return { kind: 'studio', async query(cmd) {
    const r = await runner.run({ kind: 'scpi', host, port, timeoutMs, allowPublic, commands: [cmd] }, script);
    if (!r.ok) throw new Error(r.error || 'failed');
    const a = r.answers[0] || {};
    if (a.error) throw new Error(a.error);
    return a.block !== undefined ? Uint8Array.from(atob(a.block), (c) => c.charCodeAt(0)) : a.answer;
  } };
}
/** Scope answers → { t: [], y: [] }. ASCII list, or a signed 8-bit block with the preamble text. */
export function waveformOf(data, preambleText) {
  const p = String(preambleText).split(',').map(Number), [points, xinc, xorg, yinc, yorg] = p;
  const y = typeof data === 'string' ? data.split(',').map(Number) : Array.from(parseBlock(data), (b) => (b > 127 ? b - 256 : b) * yinc + yorg);
  return { t: y.map((_, k) => xorg + k * xinc), y, points };
}
