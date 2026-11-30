/* SPDX-License-Identifier: Apache-2.0 */
/**
 * random.js — constrained-random stimulus, functional coverage and a self-checking run loop for the designs of elab.js (0.12 EC.16.2). DOM-free.
 *
 *   const r = new RandSession([{ name, width, signed? }], ['a + b < 100', 'a != 0', 'c inside {[1:3], 7}'], { seed })
 *   r.next(fixed = {}) → { name: BigInt } | null       a value for every variable that satisfies every constraint (null: none exists)
 *   r.count(limit) never; r.satisfiable() → boolean
 *
 * Constraints are SystemVerilog expressions over the variable names (the same reader and the same arithmetic as the design: inside,
 * ternary, shifts, signed compare, $countones, $onehot, …). They are turned into clauses and solved with the add-on's SAT solver, so a
 * draw is always legal, and a constraint nobody can meet is told as such. Each draw fixes the bits one at a time in a random order,
 * to a random value when that still leaves a solution, so values spread over the legal space (not uniform: the method is stated).
 *
 *   new Coverage() .point(name, { signal | fn, bins: { auto: n } | [{ name, values: [..] } | { name, range: [lo, hi] }] }) .cross(name, [p1, p2])
 *       .toggle(signalNames) .sample(sim) .report() → { percent, points: [{ name, bins: [{ name, hits }], percent }], crosses, toggles }
 *   runRandom(design, { cycles, seed, stimulus: { input: { constraints?, hold? } }, constraints: [], reset: { signal, active, cycles },
 *                       points, toggle: true, check?(sim, cycle) → string | null, keepTrace: 64 })
 *     → { cycles, failures: [{ name, cycle }], covers: [{ name, hits, first }], coverage, assumeViolations, trace, seed }
 */
import { elaborate } from './elab.js';
import { Unroll } from './bmc.js';
import { msg as say } from '../messages.js';

const bigOf = (v) => BigInt.asUintN(64, BigInt(v));

export class RandSession {
  constructor(vars, constraints, { seed = 1 } = {}) {
    this.vars = vars; this.seed = seed >>> 0 || 1;
    const decl = vars.map((v) => `input logic${v.signed ? ' signed' : ''} [${Math.max(v.width, 1) - 1}:0] ${v.name}`).join(', ');   // i18n-ignore: generated SystemVerilog text
    const ok = constraints.length ? constraints.map((c) => '(' + c + ')').join(' && ') : '1';
    const src = `module _rand (${decl || 'input logic _dummy'}, output logic _ok); assign _ok = ${ok}; endmodule`;   // i18n-ignore: generated SystemVerilog text
    this.design = elaborate(src, '_rand');
    this.u = new Unroll(this.design); this.u.frame(0);
    this.u.s.rng = this.seed; this.u.s.randomPhase = true; this.u.s.randomFreq = 0.02;
    this.okLit = this.u.lit(0, this.design.outputs.get('_ok').bits()[0]); this.u.s.addClause([this.okLit]);
    this.bitLits = new Map(); for (const v of vars) this.bitLits.set(v.name, this.design.inputs.get(v.name).bits.map((l) => this.u.lit(0, l)));
    this.rng = this.seed;
  }
  _rand() { let x = this.rng; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.rng = x; return x / 4294967296; }
  satisfiable(fixed = {}) { return this._solve(this._fixedAssumptions(fixed)) === 'sat'; }
  _fixedAssumptions(fixed) { const a = []; for (const [n, val] of Object.entries(fixed)) { const bits = this.bitLits.get(n); if (!bits) continue; const v = BigInt.asUintN(bits.length, BigInt(val)); bits.forEach((l, i) => a.push((v >> BigInt(i)) & 1n ? l : -l)); } return a; }
  _solve(a) { return this.u.s.solve(a, { maxConflicts: 200000 }); }
  next(fixed = {}) {
    const ass = this._fixedAssumptions(fixed);
    if (this._solve(ass) !== 'sat') return null;
    const free = []; for (const v of this.vars) if (!(v.name in fixed)) this.bitLits.get(v.name).forEach((l, i) => free.push({ name: v.name, i, l }));
    for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(this._rand() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
    const cur = ass.slice();
    for (const f of free) { const want = this._rand() < 0.5 ? f.l : -f.l; if (this._solve([...cur, want]) === 'sat') cur.push(want); else cur.push(-want); }
    const out = {}; for (const v of this.vars) { const bits = this.bitLits.get(v.name); let x = 0n; bits.forEach((l, i) => { if (cur.includes(l)) x |= 1n << BigInt(i); }); out[v.name] = x; }
    return out;
  }
}

export class Coverage {
  constructor() { this.points = []; this.crosses = []; this.toggles = null; this.samples = 0; }
  point(name, { signal = null, fn = null, bins = { auto: 8 }, width = 8 } = {}) {
    const p = { name, signal, fn, bins: [], width }; this.points.push(p);
    if (Array.isArray(bins)) for (const b of bins) p.bins.push({ name: b.name, values: b.values ? b.values.map(bigOf) : null, range: b.range ? [BigInt(b.range[0]), BigInt(b.range[1])] : null, hits: 0 });
    else { const n = bins.auto || 8, max = 1n << BigInt(width), step = max / BigInt(n) || 1n; for (let i = 0; i < n; i++) { const lo = BigInt(i) * step, hi = i === n - 1 ? max - 1n : lo + step - 1n; p.bins.push({ name: '[' + lo + ':' + hi + ']', range: [lo, hi], values: null, hits: 0 }); } }
    return this;
  }
  cross(name, [a, b]) { this.crosses.push({ name, a, b, cells: new Map() }); return this; }
  toggle(names) { this.toggles = { names, seen: new Map(), last: new Map() }; return this; }
  _bin(p, v) { return p.bins.findIndex((b) => (b.values && b.values.some((x) => x === v)) || (b.range && v >= b.range[0] && v <= b.range[1])); }
  sample(sim) {
    this.samples++; const idx = new Map();
    for (const p of this.points) { const v = p.fn ? BigInt(p.fn(sim)) : sim.get(p.signal); const i = this._bin(p, BigInt.asUintN(64, v)); idx.set(p.name, i); if (i >= 0) p.bins[i].hits++; }
    for (const c of this.crosses) { const x = idx.get(c.a), y = idx.get(c.b); if (x >= 0 && y >= 0) c.cells.set(x + ',' + y, (c.cells.get(x + ',' + y) || 0) + 1); }
    if (this.toggles) for (const n of this.toggles.names) {
      const v = sim.get(n), last = this.toggles.last.get(n); if (last !== undefined) { const d = v ^ last; const t = this.toggles.seen.get(n) || { rise: 0n, fall: 0n }; t.rise |= d & v; t.fall |= d & last; this.toggles.seen.set(n, t); }
      this.toggles.last.set(n, v);
    }
  }
  report(design = null) {
    const pts = this.points.map((p) => { const hit = p.bins.filter((b) => b.hits > 0).length; return { name: p.name, bins: p.bins.map((b) => ({ name: b.name, hits: b.hits })), hit, total: p.bins.length, percent: p.bins.length ? 100 * hit / p.bins.length : 100 }; });
    const crs = this.crosses.map((c) => { const pa = this.points.find((p) => p.name === c.a), pb = this.points.find((p) => p.name === c.b); const total = pa.bins.length * pb.bins.length; return { name: c.name, hit: c.cells.size, total, percent: total ? 100 * c.cells.size / total : 100 }; });
    const tg = []; if (this.toggles && design) for (const n of this.toggles.names) { const w = design.signals.get(n).width, t = this.toggles.seen.get(n) || { rise: 0n, fall: 0n }; let r = 0, f = 0; for (let i = 0; i < w; i++) { if ((t.rise >> BigInt(i)) & 1n) r++; if ((t.fall >> BigInt(i)) & 1n) f++; } tg.push({ name: n, bits: w, rise: r, fall: f, percent: w ? 100 * (r + f) / (2 * w) : 100 }); }
    const parts = [...pts, ...crs, ...tg]; const percent = parts.length ? parts.reduce((m, p) => m + p.percent, 0) / parts.length : 100;
    return { percent, points: pts, crosses: crs, toggles: tg, samples: this.samples };
  }
}

export function runRandom(design, o = {}) {
  const sim = design.sim(), cycles = o.cycles ?? 200, seed = o.seed ?? 1, stim = o.stimulus || {}, cov = new Coverage();
  const vars = [...design.inputs.keys()].filter((n) => n !== (o.reset && o.reset.signal) && n !== design.clock && !(stim[n] && stim[n].hold !== undefined)).map((n) => ({ name: n, width: design.inputs.get(n).width, signed: design.inputs.get(n).signed }));
  const cons = [...(o.constraints || []), ...vars.flatMap((v) => (stim[v.name] && stim[v.name].constraints) || [])];
  const rs = new RandSession(vars, cons, { seed });
  if (!rs.satisfiable()) return { error: say('chip.say.verify.random.the_constraints_cannot_all_be_met'), cycles: 0, failures: [], covers: [], seed };
  for (const p of o.points || []) cov.point(p.name, p);
  for (const c of o.crosses || []) cov.cross(c.name, c.of);
  if (o.toggle) cov.toggle(o.toggle === true ? [...design.signals.keys()].filter((n) => !/^hist/.test(n) && design.signals.get(n).width <= 64 && !design.signals.get(n).mem).slice(0, 200) : o.toggle);
  const failures = [], coverHits = new Map(), trace = { frames: 0, inputs: [], regs0: design.regs.map((r) => r.init) }; let assumeViolations = 0, checkFails = 0;
  for (const [n, s] of Object.entries(stim)) if (s.hold !== undefined && design.inputs.has(n)) sim.set(n, s.hold);
  for (let c = 0; c < cycles; c++) {
    const rst = o.reset && c < (o.reset.cycles ?? 2), row = {};
    if (o.reset) { sim.set(o.reset.signal, rst ? (o.reset.active ?? 1) : 1 - (o.reset.active ?? 1)); row[o.reset.signal] = BigInt(rst ? (o.reset.active ?? 1) : 1 - (o.reset.active ?? 1)); }
    const draw = vars.length ? rs.next() : {}; if (draw) for (const [n, v] of Object.entries(draw)) { sim.set(n, v); row[n] = v; }
    for (const [n, s] of Object.entries(stim)) if (s.hold !== undefined && design.inputs.has(n)) row[n] = BigInt(s.hold);
    sim.eval();
    for (const f of sim.failed()) if (!rst) failures.push({ name: f.name, cycle: c });
    if (sim.assumptionsOk().length) assumeViolations++;
    for (const v of sim.covered()) { const h = coverHits.get(v.name) || { name: v.name, hits: 0, first: c }; h.hits++; coverHits.set(v.name, h); }
    if (o.check) { const msg = o.check(sim, c); if (msg) { failures.push({ name: msg, cycle: c, check: true }); checkFails++; } }
    cov.sample(sim);
    if (trace.frames < (o.keepTrace ?? 64)) { trace.inputs.push(row); trace.frames++; }
    sim.tick();
  }
  const first = new Map(); for (const f of failures) if (!first.has(f.name)) first.set(f.name, f);
  return { cycles, failures, firstFailures: [...first.values()], covers: design.props.filter((p) => p.kind === 'cover').map((p) => coverHits.get(p.name) || { name: p.name, hits: 0, first: null }), coverage: cov.report(design), assumeViolations, trace, seed, checkFails };
}
