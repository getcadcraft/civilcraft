/* SPDX-License-Identifier: Apache-2.0 */
/**
 * bmc.js — bounded model checking and k-induction on the design of elab.js, with the add-on's own SAT solver (0.12 EC.16.2). DOM-free.
 *
 *   checkProperty(design, prop, { depth = 20, induction = true, maxK = 12 }) → result
 *     assert: { status: 'fail', frame, trace } the shortest violation | 'proved' (k-induction at k, base case to depth) |
 *             'bounded' (no violation up to depth; the step did not close) ; cover: 'hit' (shortest trace) | 'miss' (not reachable within depth)
 *     trace = { frames, inputs: [{ name: value (BigInt) }], regs0: [0|1] }   replay it with traceSignals(design, trace)
 *   runFormal(design, opts) → [{ name, kind, line, ...result }]
 *   traceSignals(design, trace, names?) → { names, values: [[BigInt per frame] per name] }     traceToVcd(design, trace, names?) → text
 *   equivalent(designA, designB, { depth }) → { status: 'equal' (to depth) | 'different', trace }   (same input names; outputs compared every frame)
 *
 * The unrolling is made on demand from the property backwards (cone of influence), frame by frame; an `assume` holds in every frame.
 * Registers start at their start values (the base case) or are free (the induction step). All registers, including the history registers
 * the assertions add, are state, so the step can fail on a state that cannot be reached: then the answer is 'bounded', never 'proved'.
 */
import { Solver } from './sat.js';
import { Aig } from './aig.js';

export class Unroll {
  constructor(design, { freeInit = false } = {}) {
    this.d = design; this.aig = design.aig; this.s = new Solver(); this.freeInit = freeInit;
    this.memo = []; this.regOf = new Map(design.regs.map((r, i) => [r.cur >> 1, i]));
    this.tv = this.s.newVar(); this.s.addClause([this.tv]); this.inputVars = []; this.regVars0 = [];
  }
  frame(f) { while (this.memo.length <= f) { this.memo.push(new Map()); this.inputVars.push(new Map()); } return this.memo[f]; }
  /** SAT literal of AIG literal l in frame f */
  lit(f, l) {
    if (l >> 1 === 0) return (l & 1) ? this.tv : -this.tv;
    const stack = [[f, l >> 1]];
    while (stack.length) {
      const [ff, n] = stack[stack.length - 1], m = this.frame(ff);
      if (m.has(n)) { stack.pop(); continue; }
      const kind = this.aig.kind[n];
      if (kind === 1) {
        const ri = this.regOf.get(n);
        if (ri !== undefined) {
          if (ff === 0) { if (this.freeInit) { const v = this.s.newVar(); m.set(n, v); this.regVars0[ri] = v; } else m.set(n, this.d.regs[ri].init ? this.tv : -this.tv); stack.pop(); continue; }
          const nx = this.d.regs[ri].next, c = this.frame(ff - 1);
          if (nx >> 1 === 0) { m.set(n, (nx & 1) ? this.tv : -this.tv); stack.pop(); continue; }
          if (!c.has(nx >> 1)) { stack.push([ff - 1, nx >> 1]); continue; }
          m.set(n, (nx & 1) ? -c.get(nx >> 1) : c.get(nx >> 1)); stack.pop(); continue;
        }
        const v = this.s.newVar(); m.set(n, v); this.inputVars[ff].set(n, v); stack.pop(); continue;
      }
      const a = this.aig.a[n], b = this.aig.b[n]; let ready = true;
      for (const x of [a, b]) if (x >> 1 !== 0 && !m.has(x >> 1)) { stack.push([ff, x >> 1]); ready = false; }
      if (!ready) continue;
      const sl = (x) => (x >> 1 === 0 ? ((x & 1) ? this.tv : -this.tv) : ((x & 1) ? -m.get(x >> 1) : m.get(x >> 1)));
      const la = sl(a), lb = sl(b), z = this.s.newVar();
      this.s.addClause([-z, la]); this.s.addClause([-z, lb]); this.s.addClause([z, -la, -lb]); m.set(n, z); stack.pop();
    }
    const v = this.memo[f].get(l >> 1); return (l & 1) ? -v : v;
  }
  assumeAll(f) { for (const p of this.d.props) if (p.kind === 'assume') this.s.addClause([this.lit(f, p.ok)]); }
  trace(frames) {
    const inputs = [];
    for (let f = 0; f < frames; f++) {
      const row = {}; this.frame(f);
      for (const [name, inp] of this.d.inputs) { let v = 0n; inp.bits.forEach((l, i) => { const sv = this.inputVars[f].get(l >> 1); const bit = sv !== undefined ? this.s.value(sv) : false; if (bit) v |= 1n << BigInt(i); }); row[name] = v; }
      inputs.push(row);
    }
    const regs0 = this.d.regs.map((r, i) => (this.freeInit ? (this.regVars0[i] !== undefined ? (this.s.value(this.regVars0[i]) ? 1 : 0) : r.init) : r.init));
    return { frames, inputs, regs0 };
  }
}

export function checkProperty(design, prop, { depth = 20, induction = true, maxK = 12, maxConflicts = 2e6 } = {}) {
  const u = new Unroll(design), target = prop.kind === 'cover' ? prop.hit : prop.fail, t0 = Date.now();
  for (let f = 0; f <= depth; f++) {
    u.assumeAll(f);
    const q = u.lit(f, target), r = u.s.solve([q], { maxConflicts });
    if (r === 'unknown') return { status: 'unknown', depth: f, ms: Date.now() - t0, stats: { ...u.s.stats } };
    if (r === 'sat') return { status: prop.kind === 'cover' ? 'hit' : 'fail', frame: f, depth: f, trace: u.trace(f + 1), ms: Date.now() - t0, stats: { ...u.s.stats } };
    if (prop.kind === 'assert') u.s.addClause([-q]);
  }
  if (prop.kind === 'cover') return { status: 'miss', depth, ms: Date.now() - t0, stats: { ...u.s.stats } };
  if (induction) {
    for (let k = 1; k <= Math.min(maxK, depth + 1); k++) {
      const st = new Unroll(design, { freeInit: true });
      for (let f = 0; f <= k; f++) { st.assumeAll(f); if (f < k) st.s.addClause([-st.lit(f, prop.fail)]); }
      const r = st.s.solve([st.lit(k, prop.fail)], { maxConflicts });
      if (r === 'unsat') return { status: 'proved', k, depth, ms: Date.now() - t0, stats: { ...u.s.stats } };
      if (r === 'unknown') break;
    }
  }
  return { status: 'bounded', depth, ms: Date.now() - t0, stats: { ...u.s.stats } };
}

export function runFormal(design, opts = {}) {
  return design.props.filter((p) => p.kind !== 'assume').map((p) => ({ name: p.name, kind: p.kind, line: p.line, ...checkProperty(design, p, opts) }));
}

// ---------------------------------------------------------------- traces
export function traceSignals(design, trace, names = null) {
  const sim = design.sim(); const regs0 = trace.regs0; regs0.forEach((v, i) => { sim.state[i] = v; });
  const list = names || [...design.signals.keys()].filter((n) => !/^hist/.test(n));
  const values = list.map(() => []), failed = [];
  for (let f = 0; f < trace.frames; f++) {
    for (const [n, v] of Object.entries(trace.inputs[f])) sim.set(n, v);
    sim.eval(); list.forEach((n, i) => values[i].push(sim.get(n))); failed.push(sim.failed().map((p) => p.name));
    sim.tick();
  }
  return { names: list, values, failed };
}
export function traceToVcd(design, trace, names = null, timescale = '1 ns') {
  const t = traceSignals(design, trace, names), widths = t.names.map((n) => design.signals.get(n).width);
  const id = (i) => { let s = ''; let n = i; do { s += String.fromCharCode(33 + (n % 90)); n = Math.floor(n / 90); } while (n > 0); return s; };
  const out = ['$date generated $end', '$version CadCraft formal check $end', '$timescale ' + timescale + ' $end', '$scope module ' + design.top + ' $end'];   // i18n-ignore: VCD text written to a file
  t.names.forEach((n, i) => out.push('$var wire ' + widths[i] + ' ' + id(i) + ' ' + n.replace(/\s/g, '_') + ' $end'));   // i18n-ignore: VCD text written to a file
  out.push('$upscope $end', '$enddefinitions $end');   // i18n-ignore: VCD text written to a file
  const last = t.names.map(() => null);
  for (let f = 0; f < trace.frames; f++) {
    out.push('#' + f * 10); t.names.forEach((n, i) => { const v = t.values[i][f]; if (v === last[i]) return; last[i] = v; out.push(widths[i] === 1 ? (v ? '1' : '0') + id(i) : 'b' + v.toString(2).padStart(widths[i], '0') + ' ' + id(i)); });
  }
  out.push('#' + trace.frames * 10); return out.join('\n') + '\n';
}

/** Are two designs with the same inputs equal on every output for `depth` cycles from their start values? (a miter on one graph) */
export function equivalent(a, b, { depth = 12, maxConflicts = 2e6 } = {}) {
  // build a joint design: rebuild b's graph inside a copy of a's graph is not possible without a transform, so use two unrollers sharing input variables
  const ua = new Unroll(a), ub = new Unroll(b), s = new Solver(); ua.s = s; ub.s = s; ua.tv = s.newVar(); s.addClause([ua.tv]); ub.tv = ua.tv;
  const outs = [...a.outputs.keys()].filter((n) => b.outputs.has(n));
  for (let f = 0; f <= depth; f++) {
    // tie inputs: build both sides' frame, then equate input variables
    const diffs = [];
    for (const n of outs) { const oa = a.outputs.get(n).bits(), ob = b.outputs.get(n).bits(); for (let i = 0; i < Math.min(oa.length, ob.length); i++) { const x = ua.lit(f, oa[i]), y = ub.lit(f, ob[i]); const d = s.newVar(); s.addClause([-d, x, y]); s.addClause([-d, -x, -y]); s.addClause([d, -x, y]); s.addClause([d, x, -y]); diffs.push(d); } }
    for (const [name, inp] of a.inputs) { const ib = b.inputs.get(name); if (!ib) continue; for (let i = 0; i < Math.min(inp.bits.length, ib.bits.length); i++) { const x = ua.lit(f, inp.bits[i]), y = ub.lit(f, ib.bits[i]); s.addClause([-x, y]); s.addClause([x, -y]); } }
    ua.assumeAll(f); ub.assumeAll(f);
    const any = s.newVar(); s.addClause([-any, ...diffs]);
    const r = s.solve([any], { maxConflicts });
    if (r === 'sat') return { status: 'different', frame: f, trace: ua.trace(f + 1) };
    if (r === 'unknown') return { status: 'unknown', frame: f };
    s.addClause([-any]);
  }
  return { status: 'equal', depth };
}
