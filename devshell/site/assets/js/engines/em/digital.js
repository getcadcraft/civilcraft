/* SPDX-License-Identifier: Apache-2.0 */
/**
 * digital.js — event-driven logic joined to the analog solver at the pins (0.12 CL.2). DOM-free, 64-bit numbers.
 *
 * How the two worlds meet (a plain description of the method, written for this engine; the idea of a mixed-signal
 * simulator that reads analog node voltages at the pins and drives analog sources from logic state is the textbook one,
 * e.g. Sangiovanni-Vincentelli's mixed-mode survey and every SPICE-with-digital program; no program's code or
 * documentation was read):
 *
 *   - A logic INPUT pin is an analog node with a typed input resistance `rin` to ground. The block turns its voltage into a bit
 *     with two thresholds: low at or below `vil`, high at or above `vih`, and between them it keeps the bit it had (hysteresis).
 *   - A logic OUTPUT pin is an ideal source behind a typed output resistance `rout`. The source's value is a piecewise-linear
 *     wave that the block writes: when the logic output changes, a ramp of duration `tr` is scheduled `tpd` after the moment the
 *     change was seen (inertial delay: a change that reverses before `tpd` has passed is swallowed, as a real gate swallows a
 *     shorter glitch).
 *   - MixedCircuit.tran asks every block after each ACCEPTED step (the solver has converged; a step that was cut and redone is
 *     not shown to the blocks twice). Edge times are therefore known to the step: keep the step at most a tenth of the
 *     shortest pulse you care about.
 *   - The operating point iterates: solve, let every block read the solution and choose its output, solve again, until no
 *     block changes (parity-alternating updates break the symmetry of cross-coupled latches). Flip-flops and counters start from
 *     their typed initial state; they are not clocked by the operating point.
 *
 * Defaults (LOGIC) are GENERIC round numbers that imitate a 5 V CMOS-style family (thresholds at 30 % and 70 % of 5 V,
 * a few tens of ohms of output resistance, a 10 megohm input). They are not any maker's figure; type your own.
 */
import { Circuit, waveAt } from './circuit.js';

const isGnd = (n) => n === '0' || /^gnd$/i.test(n);

/** Generic logic levels and timing, as numbers (the parts library shows them as typed strings). Not a maker's data. */
export const LOGIC = { vhigh: 5, vlow: 0, vil: 1.5, vih: 3.5, rout: 50, rin: 1e7, tpd: 1e-8 };

/** A logic input pin: analog voltage in, bit out, with hysteresis. */
export class Reader {
  constructor(node, vil, vih) { this.node = node; this.vil = vil; this.vih = vih; this.bit = 0; }
  /** fresh = no history (the operating point): decide at the middle of the two thresholds. */
  sample(vf, fresh) {
    const v = vf(this.node);
    if (v >= this.vih) this.bit = 1; else if (v <= this.vil) this.bit = 0; else if (fresh) this.bit = v > 0.5 * (this.vil + this.vih) ? 1 : 0;
    return this.bit;
  }
}

/** A logic output pin: a source whose wave the block writes, behind `rout`. Elements are named <name>.o (source) and <name>.r (resistor). */
export class Drive {
  constructor(c, name, node, o) {
    this.vh = o.vhigh; this.vl = o.vlow; this.tpd = Math.max(o.tpd, 0); this.tr = Math.max(o.tr ?? this.tpd / 2, 1e-12); this.bit = null;
    this.wave = { pwl: [[0, this.vl]] };
    c.V(name + '.o', name + '#o', '0', this.wave); c.R(name + '.r', name + '#o', node, o.rout);
    for (const e of c.elements.slice(-2)) e.p.synth = true;
  }
  level(bit) { return bit ? this.vh : this.vl; }
  /** The operating point (and the start of a run): jump to the bit, no ramp. */
  force(bit) { this.bit = bit; this.wave.pwl.length = 0; this.wave.pwl.push([0, this.level(bit)]); }
  /** At time t a new logic value is decided; the ramp starts tpd later. A pending, not yet started change is replaced (inertial delay). */
  schedule(t, bit) {
    const p = this.wave.pwl, vt = waveAt({ pwl: p }, t), te = t + this.tpd;
    while (p.length > 1 && p[p.length - 1][0] > t) p.pop();
    while (p.length > 2 && p[1][0] <= t) p.shift();   // old history is not needed again: time only moves forward
    p.push([t, vt], [te, vt], [te + this.tr, this.level(bit)]);
    this.bit = bit;
  }
  /** Ask for the bit; true when it differs (and schedules or forces it). */
  set(bit, t, fresh) { if (this.bit === bit) return false; if (fresh || t === undefined) this.force(bit); else this.schedule(t, bit); return true; }
}

// ---- the logic blocks ------------------------------------------------------------------------------------------------------------
/** A combinational gate: fn(bits[]) → 0 | 1 on one output. */
export class Gate {
  constructor(name, ins, drv, fn) { this.name = name; this.ins = ins; this.drv = drv; this.fn = fn; this.kind = 'gate'; }
  reset() { this.drv.bit = null; }
  _bit(vf, fresh) { return this.fn(this.ins.map((r) => r.sample(vf, fresh))) ? 1 : 0; }
  settle(vf, cf, pass) { if (pass >= 6 && pass % 2 === (this.parity || 0)) return false; return this.drv.set(this._bit(vf, true), undefined, true); }
  step(t, vf) { this.drv.set(this._bit(vf, false), t, false); }
  state() { return { out: this.drv.bit }; }
}

/** An edge-triggered register block: onClock(bits) is given the data inputs sampled at the rising edge and the current state. */
export class Sequential {
  constructor(name, o) {
    Object.assign(this, { name, kind: 'seq', clk: o.clk, rst: o.rst, data: o.data, drives: o.drives, init: o.init, rstTo: o.rstTo ?? 0, next: o.next, show: o.show, q: null, prev: 0 });
  }
  reset() { this.q = null; for (const d of this.drives) d.bit = null; }
  _outs() { return this.show(this.q); }
  settle(vf, cf, pass) {
    if (this.q === null) this.q = this.init;
    const rst = this.rst ? this.rst.sample(vf, true) : 0;
    if (rst) this.q = this.rstTo;
    this.prev = this.clk.sample(vf, true); this.data.forEach((r) => r.sample(vf, true));
    const bits = this._outs(); let changed = false;
    this.drives.forEach((d, i) => { if (d.set(bits[i], undefined, true)) changed = true; });
    return changed;
  }
  step(t, vf) {
    const c = this.clk.sample(vf, false), d = this.data.map((r) => r.sample(vf, false)), rst = this.rst ? this.rst.sample(vf, false) : 0;
    let q = this.q;
    if (rst) q = this.rstTo; else if (c === 1 && this.prev === 0) q = this.next(q, d);
    this.prev = c;
    if (q !== this.q) { this.q = q; const bits = this._outs(); this.drives.forEach((dr, i) => dr.set(bits[i], t, false)); }
  }
  state() { return { q: this.q }; }
}

/** Seven-segment decoder: BCD 0..9 → segments a..g (the usual shapes: the 6 and the 9 have their tails, the 7 has three segments); 10..15 are blank. */
export const SEG7 = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
export const segments = (value) => (value >= 0 && value <= 9 ? SEG7[value] : '');

/** Reads the BCD value of a seven-segment part from the node voltages. d0 is the least significant bit. */
export class Display {
  constructor(name, ins) { this.name = name; this.ins = ins; this.kind = 'display'; this.value = 0; }
  reset() {}
  settle(vf) { this.value = this.ins.reduce((a, r, i) => a + (r.sample(vf, true) << i), 0); return false; }
  step(t, vf) { this.value = this.ins.reduce((a, r, i) => a + (r.sample(vf, false) << i), 0); }
  state() { return { value: this.value, segments: segments(this.value) }; }
}

// ---- the mixed circuit -----------------------------------------------------------------------------------------------------------
/**
 * A Circuit with blocks. Without blocks it behaves exactly like Circuit. A block has reset(), settle(vf, cf, pass) → changed, step(t, vf, cf, h)
 * and state(); vf(node) is a node voltage and cf(name) the branch current of an inductor, voltage source or E element.
 */
export class MixedCircuit extends Circuit {
  constructor(title) { super(title); this.blocks = []; }
  addBlock(b) { b.parity = this.blocks.length % 2; this.blocks.push(b); return b; }
  /** The state of a block by its part name (a lamp's value, a relay's contact, a fuse's blown flag), or undefined. */
  blockState(name) { const b = this.blocks.find((x) => x.name === name); return b && b.state(); }
  _readers(ix, x) {
    return { vf: (nd) => (isGnd(nd) ? 0 : x[ix.map.get(nd) - 1] ?? 0), cf: (nm) => (ix.br.has(nm) ? x[ix.br.get(nm)] : 0) };
  }
  op(opts = {}) {
    if (!this.blocks.length) return super.op(opts);
    for (const b of this.blocks) b.reset();
    let r;
    for (let pass = 0; pass < 40; pass++) {
      r = super.op(opts);
      if (!r.ok) return r;
      const { vf, cf } = this._readers(this._ix, this._x0);
      let changed = false;
      for (const b of this.blocks) if (b.settle(vf, cf, pass)) changed = true;
      if (!changed) break;
    }
    return r;
  }
  _newton(ix, x0, ctx) {
    const r = super._newton(ix, x0, ctx);
    if (this.blocks.length && r.ok && ctx.t !== null && ctx.t !== undefined && ctx.h > 0) {
      const { vf, cf } = this._readers(ix, r.x);
      for (const b of this.blocks) b.step(ctx.t, vf, cf, ctx.h);
    }
    return r;
  }
}
