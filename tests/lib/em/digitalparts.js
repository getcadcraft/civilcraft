/* SPDX-License-Identifier: Apache-2.0 */
/**
 * digitalparts.js — the models of the Circuit lab parts (0.12 CL.2): logic parts (gates, flip-flops, counter, clock, logic switch and lamp, seven-segment
 * display) and learner parts (potentiometer, battery, lamp, fuse, relay, transformer, Zener diode, timer circuit, DC motor, push button, buzzer).
 * Each builder adds solver elements (and blocks, see digital.js) to a MixedCircuit: build[TYPE](c, tag, N, v) with N(pin id) → node name and v = the typed
 * values as numbers (a yes/no value is a boolean). Parts made of several elements name them <tag>.<role>, internal nodes <tag>#<role>. Every model's source
 * is in the comment above it. Generic defaults only: no figure here is a maker's.
 *
 * The part definitions (pins, symbols, typed values and defaults) are in the add-on's core/parts.js; the rules live here so the engine is DOM-free and
 * host-independent.
 */
import { Reader, Drive, Gate, Sequential, Display, LOGIC } from './digital.js';
import { msg } from './messages.js';

const mark = (c, n) => { for (const e of c.elements.slice(-n)) e.p.synth = true; };   // parts of a logic part: not written to a SPICE deck
const last = (c) => c.elements[c.elements.length - 1];

/** A block that only reads: its state is a function of the node voltages (lamp brightness, buzzer, motor speed). */
class Probe {
  constructor(name, fn) { this.name = name; this.fn = fn; this.kind = 'probe'; this.s = {}; }
  reset() { this.s = {}; }
  settle(vf, cf) { this.s = this.fn(vf, cf); return false; }
  step(t, vf, cf) { this.s = this.fn(vf, cf); }
  state() { return this.s; }
}

// ---- logic ----------------------------------------------------------------------------------------------------------------------------
const inputPin = (c, tag, N, pin, v) => { c.R(tag + '.i' + pin, N(pin), '0', v.rin); mark(c, 1); return new Reader(N(pin), v.vil, v.vih); };
const outOpts = (v) => ({ vhigh: v.vhigh, vlow: v.vlow, rout: v.rout, tpd: v.tpd, tr: v.tr });

/** Combinational gates. Truth tables are the Boolean functions themselves. */
const gate = (fn, pins) => (c, tag, N, v) => {
  const ins = pins.map((p) => inputPin(c, tag, N, p, v));
  c.addBlock(new Gate(tag, ins, new Drive(c, tag, N('y'), outOpts(v)), fn));
};
export const GATE_FN = {
  AND: (b) => b[0] & b[1], OR: (b) => b[0] | b[1], NOT: (b) => 1 - b[0], NAND: (b) => 1 - (b[0] & b[1]), NOR: (b) => 1 - (b[0] | b[1]), XOR: (b) => b[0] ^ b[1],
};

/** Edge-triggered registers. D flip-flop: Q takes D at the rising clock edge. JK: 00 hold, 01 reset, 10 set, 11 toggle (the textbook characteristic table). Counter: 4-bit binary, up, rising edge. A high on rst clears at once. */
const seq = (pins, next, show, outs, initOf) => (c, tag, N, v) => {
  const clk = inputPin(c, tag, N, 'clk', v), rst = inputPin(c, tag, N, 'rst', v), data = pins.map((p) => inputPin(c, tag, N, p, v));
  const drives = outs.map((p) => new Drive(c, tag + '.' + p, N(p), outOpts(v)));
  c.addBlock(new Sequential(tag, { clk, rst, data, drives, init: initOf(v), next, show }));
};
export const DFF_NEXT = (q, [d]) => d;
export const JK_NEXT = (q, [j, k]) => (j && k ? 1 - q : j ? 1 : k ? 0 : q);
export const CNT_NEXT = (q) => (q + 1) & 15;

/** Clock: a pulse source with a typed frequency and duty (the 50 % points), behind the output resistance. The edge time is typed. */
function clock(c, tag, N, v) {
  const per = 1 / v.freq, pw = v.duty * per - v.tr;
  if (!(v.duty > 0 && v.duty < 1) || !(pw > 0) || v.tr + pw + v.tr > per) throw new Error(msg('ccem.digital.pulse_fit'));
  c.V(tag + '.o', tag + '#o', '0', { pulse: { v1: v.vlow, v2: v.vhigh, td: 0, tr: v.tr, tf: v.tr, pw, per } }); c.R(tag + '.r', tag + '#o', N('out'), v.rout); mark(c, 2);
}

/** Logic switch: a level source (vhigh when on, vlow when off) behind the output resistance. */
function logicSwitch(c, tag, N, v) { c.V(tag + '.o', tag + '#o', '0', { dc: v.state ? v.vhigh : v.vlow }); c.R(tag + '.r', tag + '#o', N('out'), v.rout); mark(c, 2); }

/** Logic lamp: lit while its pin reads high (thresholds as an input pin). */
function logicLamp(c, tag, N, v) {
  const r = inputPin(c, tag, N, 'in', v);
  c.addBlock(new Probe(tag, (vf) => ({ lit: r.sample(vf, true) === 1 })));
}

/** Seven-segment display with its decoder: four BCD inputs, d0 the least significant. */
function sevenSegment(c, tag, N, v) { c.addBlock(new Display(tag, [0, 1, 2, 3].map((k) => inputPin(c, tag, N, 'd' + k, v)))); }

// ---- learner parts ----------------------------------------------------------------------------------------------------------------------
/** Potentiometer: two resistors that always sum to the track value, R(a,w) = value·pos, R(w,b) = value·(1 − pos), linear taper. The ends keep one millionth of the track. */
function pot(c, tag, N, v) {
  const f = Math.min(Math.max(v.pos, 1e-6), 1 - 1e-6);
  c.R(tag + '.aw', N('a'), N('w'), v.value * f); c.R(tag + '.wb', N('w'), N('b'), v.value * (1 - f));
}

/** Battery: an ideal source (the open-circuit voltage) behind an internal resistance (the Thevenin form of any real cell, circuit-theory text). */
function battery(c, tag, N, v) {
  if (v.rint > 0) { c.V(tag + '.e', tag + '#e', N('n'), { dc: v.emf }); c.R(tag + '.ri', N('p'), tag + '#e', v.rint); } else c.V(tag + '.e', N('p'), N('n'), { dc: v.emf });
}

/** Lamp: constant resistance at its rating, R = V²/P (P = V²/R). It does not model the cold filament's lower resistance or the heating. */
function lamp(c, tag, N, v) {
  const r = v.vr * v.vr / v.pr; c.R(tag, N('a'), N('b'), r);
  c.addBlock(new Probe(tag, (vf) => { const u = vf(N('a')) - vf(N('b')), p = u * u / r; return { power: p, brightness: Math.min(p / v.pr, 1), rated: p / v.pr }; }));
}

/** Fuse: a small resistance until the melting integral ∫ i² dt (trapezoid rule on the accepted steps) reaches the typed I²t, then an open circuit. The operating point never blows it. */
class Fuse {
  constructor(name, e, o) { this.name = name; this.e = e; this.o = o; this.kind = 'fuse'; this.reset(); }
  reset() { this.blown = false; this.acc = 0; this.prev = 0; this.e.p.value = this.o.rcold; }
  _i(vf) { return (vf(this.e.nodes[0]) - vf(this.e.nodes[1])) / this.e.p.value; }
  settle(vf) { this.prev = this._i(vf); return false; }
  step(t, vf, cf, h) {
    if (this.blown) return;
    const i = this._i(vf); this.acc += 0.5 * (this.prev * this.prev + i * i) * h; this.prev = i;
    if (this.acc >= this.o.i2t) { this.blown = true; this.e.p.value = this.o.ropen; this.at = t; }
  }
  state() { return { blown: this.blown, i2t: this.acc, at: this.at }; }
}
function fuse(c, tag, N, v) { c.R(tag, N('a'), N('b'), v.rcold); c.addBlock(new Fuse(tag, last(c), v)); }

/** Relay: a coil (resistance in series with inductance) and one changeover contact. Pulls in when the coil current reaches `pull` × nominal current (vnom / rcoil)
 *  and drops out at or below `drop` × nominal (a smaller fraction: relays release at a lower current than they operate; the two fractions are typed, generic). Switching is immediate on the step. */
class Relay {
  constructor(name, no, nc, o) { this.name = name; this.no = no; this.nc = nc; this.o = o; this.kind = 'relay'; this.reset(); }
  _apply() { this.no.p.value = this.on ? this.o.ron : this.o.roff; this.nc.p.value = this.on ? this.o.roff : this.o.ron; }
  reset() { this.on = false; this._apply(); }
  _look(cf) {
    const i = Math.abs(cf(this.name + '.L')), ip = this.o.pull * this.o.vnom / this.o.rcoil, id = this.o.drop * this.o.vnom / this.o.rcoil, was = this.on;
    if (!this.on && i >= ip) this.on = true; else if (this.on && i <= id) this.on = false;
    if (this.on !== was) { this._apply(); return true; }
    return false;
  }
  settle(vf, cf) { return this._look(cf); }
  step(t, vf, cf) { this._look(cf); }
  state() { return { energized: this.on }; }
}
function relay(c, tag, N, v) {
  if (!(v.drop < v.pull)) throw new Error('drop-out must be below pull-in');
  c.R(tag + '.rc', N('c1'), tag + '#m', v.rcoil); c.L(tag + '.L', tag + '#m', N('c2'), v.lcoil);
  c.R(tag + '.no', N('com'), N('no'), v.roff); const no = last(c); c.R(tag + '.nc', N('com'), N('nc'), v.ron); const nc = last(c);
  c.addBlock(new Relay(tag, no, nc, v));
}

/** Transformer: two inductors, L1 = l1 and L2 = l1·n² (n = secondary turns ÷ primary turns), coupled with coefficient k (M = k·sqrt(L1 L2); Circuit.K). Optional winding resistances. Dots at p1 and s1. */
function transformer(c, tag, N, v) {
  if (!(v.k > 0 && v.k < 1)) throw new Error(msg('ccem.digital.coupling_range'));
  let pin = N('p1'), sin = N('s1');
  if (v.rpri > 0) { c.R(tag + '.rp', pin, tag + '#p', v.rpri); pin = tag + '#p'; }
  if (v.rsec > 0) { c.R(tag + '.rs', sin, tag + '#s', v.rsec); sin = tag + '#s'; }
  c.L(tag + '.l1', pin, N('p2'), v.l1); c.L(tag + '.l2', sin, N('s2'), v.l1 * v.n * v.n); c.K(tag + '.l1', tag + '.l2', v.k);
}

/** Zener diode: the solver's diode with reverse breakdown (bv, knee current ibv): reverse current ibv·exp(−(v + bv)/Vt) on top of the junction's own (lib/em circuit.js). */
function zener(c, tag, N, v) {
  const m = { Is: v.Is, n: v.n, bv: v.bv }; if (v.ibv > 0) m.ibv = v.ibv; if (v.rs > 0) m.rs = v.rs;
  c.D(tag, N('a'), N('k'), m);
}

/** Timer circuit: the classic arrangement built from our own primitives, no vendor model. Three equal resistors from vcc to gnd give the 2/3 level (at ctl) and the 1/3 level.
 *  The threshold comparator (thr above the ctl level) resets a flip-flop; the trigger comparator (trig below the 1/3 level) sets it; a low on rst also resets it. Where both
 *  comparators ask at once this model lets reset win (parts differ). The flip-flop drives an output stage (to vcc when set, to gnd when reset, through rout) and a discharge
 *  switch (dis to gnd through rdis while reset). Comparators have no offsets or delays. The three divider resistors are a real load on the supply. */
class Timer {
  constructor(name, N, e, o) { this.name = name; this.N = N; this.e = e; this.o = o; this.kind = 'timer'; this.reset(); }
  _apply() {
    const { up, dn, dis } = this.e, o = this.o;
    up.p.value = this.q ? o.rout : 1e9; dn.p.value = this.q ? 1e9 : o.rout; dis.p.value = this.q ? 1e9 : o.rdis;
  }
  reset() { this.q = this.o.init ? 1 : 0; this._apply(); }
  _decide(vf, q) {
    const g = vf(this.N('gnd')), rel = (p) => vf(this.N(p)) - g;
    if (rel('rst') < this.o.vrst || rel('thr') > rel('ctl')) return 0;
    if (rel('trig') < vf(this.name + '#mid') - g) return 1;
    return q;
  }
  settle(vf) { const g = vf(this.N('gnd')); if (this.q && vf(this.N('rst')) - g < this.o.vrst) { this.q = 0; this._apply(); return true; } return false; }
  step(t, vf) { const q = this._decide(vf, this.q); if (q !== this.q) { this.q = q; this._apply(); } }
  state() { return { q: this.q, out: this.q ? 1 : 0 }; }
}
function timer(c, tag, N, v) {
  const mid = tag + '#mid';
  c.R(tag + '.r1', N('vcc'), N('ctl'), v.rdiv); c.R(tag + '.r2', N('ctl'), mid, v.rdiv); c.R(tag + '.r3', mid, N('gnd'), v.rdiv);
  c.R(tag + '.itrig', N('trig'), N('gnd'), v.rin); c.R(tag + '.ithr', N('thr'), N('gnd'), v.rin); c.R(tag + '.rrst', N('rst'), N('vcc'), v.rrst);
  c.R(tag + '.ou', N('out'), N('vcc'), 1e9); const up = last(c);
  c.R(tag + '.od', N('out'), N('gnd'), 1e9); const dn = last(c);
  c.R(tag + '.dis', N('dis'), N('gnd'), 1e9); const dis = last(c);
  c.addBlock(new Timer(tag, N, { up, dn, dis }, v));
}

/** DC motor, permanent magnet, SI units. Electrical: v = Ra·i + La·di/dt + Ke·ω. Mechanical: J·dω/dt = Kt·i − B·ω − Tload. With Kt = Ke (the same number in SI units, which is
 *  what conserves energy), the mechanics are built from the same solver as an electrical analogy: the shaft speed ω (rad/s) is the voltage of the internal node tag#w, J is a
 *  capacitor from it to ground, B a resistor of 1/B, the torque Kt·i a current into it (a VCCS sensing the voltage across Ra) and the load torque a current out of it. The EMF is a VCVS
 *  of ω. (Textbook model: e.g. Krause, Wasynczuk and Sudhoff, Analysis of Electric Machinery; any motor-control text.) */
function motor(c, tag, N, v) {
  const w = tag + '#w', a = tag + '#a';
  c.R(tag + '.ra', N('m1'), a, v.ra);
  let b = a;
  if (v.la > 0) { b = tag + '#b'; c.L(tag + '.la', a, b, v.la); }
  c.E(tag + '.e', b, N('m2'), w, '0', v.kt);
  c.G(tag + '.t', '0', w, N('m1'), a, v.kt / v.ra);
  c.C(tag + '.j', w, '0', v.j); c.R(tag + '.b', w, '0', 1 / v.b);
  if (v.tl) c.I(tag + '.tl', w, '0', { dc: v.tl });
  c.addBlock(new Probe(tag, (vf) => { const om = vf(w); return { speed: om, rpm: om * 60 / (2 * Math.PI), current: (vf(N('m1')) - vf(a)) / v.ra }; }));
}

/** Push button: a contact that is closed while pressed (normally open) or while not pressed (normally closed). */
function push(c, tag, N, v) { c.R(tag, N('a'), N('b'), v.pressed !== v.nc ? v.ron : v.roff); }

/** Buzzer: a resistive load that is sounding while the voltage across it is at least von (either polarity: a magnetic buzzer's coil model). */
function buzzer(c, tag, N, v) {
  c.R(tag, N('a'), N('b'), v.r);
  c.addBlock(new Probe(tag, (vf) => { const u = Math.abs(vf(N('a')) - vf(N('b'))); return { volts: u, sounding: u >= v.von }; }));
}

export const build = {
  AND: gate(GATE_FN.AND, ['a', 'b']), OR: gate(GATE_FN.OR, ['a', 'b']), NAND: gate(GATE_FN.NAND, ['a', 'b']), NOR: gate(GATE_FN.NOR, ['a', 'b']),
  XOR: gate(GATE_FN.XOR, ['a', 'b']), NOT: gate(GATE_FN.NOT, ['a']),
  DFF: seq(['d'], DFF_NEXT, (q) => [q, 1 - q], ['q', 'qn'], (v) => (v.init ? 1 : 0)),
  JKFF: seq(['j', 'k'], JK_NEXT, (q) => [q, 1 - q], ['q', 'qn'], (v) => (v.init ? 1 : 0)),
  CNT4: seq([], CNT_NEXT, (q) => [q & 1, (q >> 1) & 1, (q >> 2) & 1, (q >> 3) & 1], ['q0', 'q1', 'q2', 'q3'], (v) => Math.round(v.init) & 15),
  CLOCK: clock, LSW: logicSwitch, LLAMP: logicLamp, SEG7: sevenSegment,
  POT: pot, BAT: battery, LAMP: lamp, FUSE: fuse, RELAY: relay, XFMR: transformer, ZENER: zener, TIMER: timer, MOTOR: motor, PUSH: push, BUZZER: buzzer,
};

export { LOGIC };
