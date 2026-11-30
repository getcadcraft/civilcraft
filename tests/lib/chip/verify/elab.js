/* SPDX-License-Identifier: Apache-2.0 */
/**
 * elab.js — turns the SystemVerilog the reader (sv.js) understands into a bit-level transition system (0.12 EC.16.2): registers with
 * next-state functions on an and-inverter graph (aig.js), plus the properties (assert, assume, cover) as literals. The same object
 * is then simulated cycle by cycle (the random and coverage checks) and unrolled into SAT (bmc.js, the formal checks).
 *
 *   elaborate(source, top, { params, defines }) → Design | throws { code, text }
 *   Design = { aig, regs: [{ name, cur, next, init }], inputs: Map(name → { bits, width }), signals: Map(name → { bits(), width, signed }),
 *              props: [{ kind: 'assert' | 'assume' | 'cover', name, line, fail | ok | hit (literal), span }], problems, top, clock, resets, stats,
 *              sim() }
 *   design.sim() → { set(name, value), get(name) → BigInt, eval(), tick(), cycle, failed(): [prop], state }
 *
 * One clock: every always_ff / always @(posedge …) block is one tick of one global clock whatever its clock signal is called; blocks on
 * a second clock signal are reported (sv.multiclock) and treated as the same tick. An asynchronous reset in the sensitivity list is
 * read as a reset that acts at the tick (the code in the branch is what runs). Registers start at their declared initial value, or at
 * 0. 2-state: x and z in a number read as 0 (they are reported where they are not in a casez / casex pattern). Division by zero is all
 * ones (see aig.js). A combinational loop, a register written in two blocks, and a latch are reported.
 * Assertions: concurrent assert / assume / cover with @(posedge clk), disable iff, sequences with ##N, ##[m:n], [*n], |-> and |=>, $past,
 * $rose, $fell, $stable, $changed, and immediate assert inside always blocks (checked when the block's path is taken). Each is turned into a safety
 * monitor over delayed copies of the signals (shift registers with a "has enough history" flag). Property `fail` is true in the
 * cycle in which the property is known to be violated; `disable iff` silences a failure when the disable condition held in any cycle of
 * the property's window. Properties that need to look arbitrarily far ahead (s_eventually, until) are not read.
 */
import { Aig, TRUE, FALSE } from './aig.js';
import { parseSv } from './sv.js';
import { msg } from '../messages.js';

const Err = (code, text, line) => Object.assign(new Error(text), { code, text, line });
const big = (v) => (typeof v === 'bigint' ? v : BigInt(v));
const LIMIT_LOOP = 4096, LIMIT_MEM = 1 << 16;
const ARITH = new Set(['+', '-', '*', '/', '%', '&', '|', '^', '~^', '^~']);
const CMP = new Set(['==', '!=', '===', '!==', '==?', '!=?', '<', '<=', '>', '>=', '&&', '||']);
const SHIFT = new Set(['<<', '>>', '<<<', '>>>', '**']);

class Scope {
  constructor(parent, mod, prefix) { this.parent = parent; this.mod = mod; this.prefix = prefix; this.vars = new Map(); this.imports = parent ? parent.imports : []; this.root = parent ? parent.root : this; }
  lookup(name) { for (let s = this; s; s = s.parent) { const v = s.vars.get(name); if (v) return v; } return null; }
}

export function elaborate(source, top, opts = {}) {
  const parsed = typeof source === 'string' ? parseSv(source, { file: opts.file || '', defines: opts.defines }) : source;
  const problems = parsed.problems.slice(), P = (code, text, severity = 'warning', line) => problems.push({ code, text, severity, line });
  const mod = parsed.modules.get(top); if (!mod) throw Err('sv.notop', msg('chip.say.verify.elab.there_is_no_module_called', { top }));
  const aig = new Aig(), regs = [], props = [], signals = new Map(), inputs = new Map(), clocks = new Set(), resets = new Set();
  const delayCache = new Map();
  let propN = 0;

  // ---------------------------------------------------------------- helpers on words
  const W = (n, v = 0) => aig.konst(v, n);
  const fit = (w, n, s = w.s) => (w.b.length === n ? w : aig.ext(w, n, s));
  const boolOf = (w) => aig.orAll(w.b);
  const bitW = (l) => ({ b: [l], s: false });

  // ---------------------------------------------------------------- types
  const typeCache = new Map();
  function resolveType(ts, sc) {
    if (!ts) return { width: 1, signed: false, dims: [] };
    let base;
    if (ts.struct) {
      let off = 0; const fields = [];
      for (const f of ts.struct.slice().reverse()) { const ft = resolveType(f.type, sc); fields.push({ name: f.name, lsb: off, width: ft.width, type: ft }); off += ft.width; }
      base = { width: off, signed: !!ts.signed, struct: fields, dims: [] };
    } else if (ts.enumItems) {
      const bt = ts.name || ts.base || ts.width || (ts.dims && ts.dims.length) ? resolveType({ ...ts, enumItems: undefined }, sc) : { width: 32, signed: true, dims: [] };
      base = { ...bt, enumNames: ts.enumItems.map((x) => x.name), enumItems: ts.enumItems };
    } else if (ts.name) {
      const key = ts.name; const t = sc.lookup(key) || (key.includes('::') ? null : null);
      let found = t && t.k === 'type' ? t.t : null;
      if (!found) for (const im of sc.imports) { const p = parsed.packages.get(im.pkg); const pe = p && p.scope && p.scope.vars.get(key); if (pe && pe.k === 'type' && (im.name === '*' || im.name === key)) found = pe.t; }
      if (!found && key.includes('::')) { const [pk, nm] = key.split('::'); const p = parsed.packages.get(pk); const pe = p && p.scope && p.scope.vars.get(nm); if (pe && pe.k === 'type') found = pe.t; }
      if (!found) throw Err('sv.type', msg('chip.say.verify.elab.the_type_is_not_defined', { key }));
      base = { ...found, dims: [] };
    } else {
      const w = ts.width || 1; base = { width: w, signed: !!ts.signed, dims: [] };
    }
    if (ts.dims && ts.dims.length) {
      const ds = ts.dims.map((d) => { const a = Number(constEval(d.msb, sc)), b = Number(constEval(d.lsb, sc)); return { msb: a, lsb: b, n: Math.abs(a - b) + 1 }; });
      const total = ds.reduce((m, d) => m * d.n, 1) * base.width;
      return { ...base, width: total, dims: ds, elem: base.width, signed: ts.signed ?? base.signed };
    }
    if (ts.signed !== undefined && ts.signed !== null && !ts.struct && !ts.enumItems) base.signed = !!ts.signed || base.signed;
    return base;
  }

  // ---------------------------------------------------------------- nets and lookups
  function makeNet(sc, name, ty, extra = {}) {
    const net = { name: sc.prefix + name, local: name, width: ty.width, signed: ty.signed, dims: ty.dims || [], elem: ty.elem, struct: ty.struct, enumNames: ty.enumNames, drivers: new Array(ty.width).fill(null), bits: null, regs: false, ...extra };
    return net;
  }
  function netBits(net) {
    if (net.bits) return net.bits;
    if (net.visiting) throw Err('sv.loop', msg('chip.say.verify.elab.a_combinational_loop_goes_through', { name: net.name }));
    net.visiting = true;
    const out = [];
    try {
      for (let i = 0; i < net.width; i++) { const d = net.drivers[i]; if (d) out.push(d()); else { if (!net.undrivenSaid) { net.undrivenSaid = true; P('sv.undriven', msg('chip.say.verify.elab.is_never_driven_it_is_read', { name: net.name }), 'warning'); } out.push(FALSE); } }
    } finally { net.visiting = false; }
    net.bits = out; return out;
  }
  function registerSignal(net) { signals.set(net.name, { bits: () => netBits(net), width: net.width, signed: net.signed }); }
  const pow = (n) => 2n ** BigInt(n);

  // ---------------------------------------------------------------- expression widths and signedness
  function lookupName(sc, st, name) {
    if (st && st.locals.has(name)) return { k: 'local', name };
    const e = sc.lookup(name); if (e) return e;
    for (const im of sc.imports) { const p = parsed.packages.get(im.pkg); const pe = p && p.scope && p.scope.vars.get(name); if (pe && (im.name === '*' || im.name === name)) return pe; }
    const u = parsed.packages.get('$unit'); const ue = u && u.scope && u.scope.vars.get(name); if (ue) return ue;
    return null;
  }
  function info(e, sc, st) {          // → { w, s } self-determined
    switch (e.k) {
      case 'num': return { w: e.width, s: !!e.signed || (e.unsized && !/[xz]/.test(e.bits)) };
      case 'fill': return { w: 1, s: false, fill: true };
      case 'par': return info(e.e, sc, st);
      case 'str': return { w: 8 * e.value.length, s: false };
      case 'id': case 'scope': {
        const r = e.k === 'id' ? lookupName(sc, st, e.name) : scopeLookup(e);
        if (!r) throw Err('sv.undeclared', msg('chip.say.verify.elab.the_name_is_not_declared', { name: e.name }), e.line);
        if (r.k === 'param') return { w: r.w, s: r.s }; if (r.k === 'net') return { w: r.net.width, s: r.net.signed };
        if (r.k === 'local') { const l = st.locals.get(r.name); return { w: l.word.b.length, s: l.word.s }; }
        throw Err('sv.notvalue', msg('chip.say.verify.elab.the_name_is_not_a_value', { name: e.name }), e.line);
      }
      case 'un': return ['!', '&', '|', '^', '~&', '~|', '~^', '^~'].includes(e.op) ? { w: 1, s: false } : info(e.a, sc, st);
      case 'bin': {
        if (CMP.has(e.op)) return { w: 1, s: false };
        const a = info(e.a, sc, st);
        if (SHIFT.has(e.op)) return a;
        const b = info(e.b, sc, st); return { w: Math.max(a.w, b.w), s: a.s && b.s };
      }
      case 'cond': { const a = info(e.a, sc, st), b = info(e.b, sc, st); return { w: Math.max(a.w, b.w), s: a.s && b.s }; }
      case 'cat': return { w: e.parts.reduce((m, p) => m + info(p, sc, st).w, 0), s: false };
      case 'rep': return { w: Number(constEval(e.n, sc, st)) * e.parts.reduce((m, p) => m + info(p, sc, st).w, 0), s: false };
      case 'idx': {
        const b = baseInfo(e.base, sc, st); if (b.mem) return { w: b.mem.width, s: b.mem.signed }; if (b.dims && b.dims.length > 1) return { w: b.elem * b.dims.slice(2).reduce((m, d) => m * d.n, 1), s: false };
        return { w: 1, s: false };
      }
      case 'sel': { const a = Number(constEval(e.msb, sc, st)), b = Number(constEval(e.lsb, sc, st)); return { w: Math.abs(a - b) + 1, s: false }; }
      case 'psel': return { w: Number(constEval(e.width, sc, st)), s: false };
      case 'field': { const b = baseInfo(e.base, sc, st); const f = b.struct && b.struct.find((x) => x.name === e.name); if (!f) throw Err('sv.field', msg('chip.say.verify.elab.there_is_no_field', { name: e.name }), e.line); return { w: f.width, s: false }; }
      case 'inside': return { w: 1, s: false };
      case 'cast': { if (e.type.name) { const t = resolveType({ name: e.type.name, dims: [] }, sc); return { w: t.width, s: t.signed }; } if (e.type.width) return { w: e.type.width, s: !!e.type.signed }; const a = info(e.e, sc, st); return { w: a.w, s: !!e.type.signed }; }
      case 'sys': {
        const n = e.name;
        if (['$clog2', '$bits', '$countones', '$size', '$high', '$low', '$left', '$right', '$unsigned_const'].includes(n)) return { w: 32, s: n !== '$bits' && n !== '$clog2' ? false : false };
        if (['$onehot', '$onehot0', '$isunknown', '$rose', '$fell', '$stable', '$changed'].includes(n)) return { w: 1, s: false };
        if (n === '$signed') return { w: info(e.args[0], sc, st).w, s: true }; if (n === '$unsigned') return { w: info(e.args[0], sc, st).w, s: false };
        if (n === '$past') return info(e.args[0], sc, st);
        throw Err('sv.system', msg('chip.say.verify.elab.the_system_function_is_not_read', { n }), e.line);
      }
      case 'call': { const f = lookupName(sc, st, e.name); if (!f || f.k !== 'func') throw Err('sv.call', msg('chip.say.verify.elab.the_function_is_not_defined', { name: e.name }), e.line); const t = f.f.ret ? resolveType(f.f.ret, f.scope) : { width: 1, signed: false }; return { w: t.width, s: t.signed }; }
      default: throw Err('sv.expr', msg('chip.say.verify.elab.an_expression_of_kind_is_not', { k: e.k }));
    }
  }
  function scopeLookup(e) { const p = parsed.packages.get(e.pkg); const r = p && p.scope && p.scope.vars.get(e.name); return r || null; }
  function baseInfo(b, sc, st) {      // info about the thing being indexed: { net?, mem?, dims, elem, struct, w }
    if (b.k === 'par') return baseInfo(b.e, sc, st);
    if (b.k === 'id') {
      const r = lookupName(sc, st, b.name); if (!r) throw Err('sv.undeclared', msg('chip.say.verify.elab.the_name_is_not_declared', { name: b.name }), b.line);
      if (r.k === 'net') { if (r.net.unp) return { mem: { width: r.net.width, signed: r.net.signed, net: r.net }, w: r.net.width }; return { net: r.net, dims: r.net.dims, elem: r.net.elem, struct: r.net.struct, w: r.net.width }; }
      if (r.k === 'local') { const l = st.locals.get(r.name); return { w: l.word.b.length, dims: l.dims || [], elem: l.elem, struct: l.struct }; }
    }
    if (b.k === 'field') { const bb = baseInfo(b.base, sc, st), f = bb.struct && bb.struct.find((x) => x.name === b.name); if (f) return { w: f.width, struct: f.type.struct, dims: f.type.dims, elem: f.type.elem }; }
    if (b.k === 'idx') { const bb = baseInfo(b.base, sc, st); if (bb.mem) return { w: bb.mem.width }; if (bb.dims && bb.dims.length > 1) { const inner = bb.dims.slice(1); return { w: info(b, sc, st).w, dims: inner, elem: bb.elem }; } }
    return { w: info(b, sc, st).w };
  }

  // ---------------------------------------------------------------- expression evaluation
  function constEval(e, sc, st = null) {
    const i = info(e, sc, st), w = ev(e, Math.max(i.w, 1), sc, st || newSt('init', sc));
    if (!aig.isConstWord(w)) throw Err('sv.const', msg('chip.say.verify.elab.a_constant_is_needed_here'), e.line);
    return aig.valueOf({ b: w.b, s: i.s });
  }
  function delay(l, k) {            // l delayed by k cycles (shift register, starts at 0)
    if (k <= 0) return l; const key = l + ':' + k; const c = delayCache.get(key); if (c !== undefined) return c;
    const prev = delay(l, k - 1); const cur = aig.input('hist'); regs.push({ name: 'hist_' + regs.length, cur, next: prev, init: 0, hidden: true }); delayCache.set(key, cur); return cur;
  }
  const valid = (k) => delay(TRUE, k);      // true once at least k cycles have passed

  // Verilog's rule (IEEE 1364, 5.5.1): the type of an expression is made from its context-determined operands together (unsigned if any is),
  // and then pushed down to them, so `sg` is the signedness decided higher up; self-determined operands start afresh (evSelf).
  function ev(e, wd, sc, st, sg) {
    const inf = info(e, sc, st), es = sg === undefined ? inf.s : sg, raw = evRaw(e, Math.max(wd, inf.w), sc, st, { ...inf, s: es });
    return fit(raw, wd, es);
  }
  const evAs = (e, wd, sc, st, sgn) => ev(e, wd, sc, st, sgn);
  function evSelf(e, sc, st) { const i = info(e, sc, st); return ev(e, i.w, sc, st); }

  function readTarget(t, sc, st) {
    if (t.local) return st.locals.get(t.local).word;
    const net = t.net; if (st.cur.has(net)) return st.cur.get(net);
    return { b: netBits(net), s: net.signed };
  }
  function evRaw(e, wd, sc, st, inf) {
    switch (e.k) {
      case 'num': { if (/[xz]/.test(e.bits)) { if (!st.xOk) P('sv.xz', msg('chip.say.verify.elab.an_x_or_z_in_a'), 'note', e.line); } return aig.fromBits(e.bits.replace(/[xz]/g, '0'), inf.s); }
      case 'fill': return e.bit === '1' ? { b: Array(wd).fill(TRUE), s: false } : { b: Array(wd).fill(FALSE), s: false };
      case 'par': return ev(e.e, wd, sc, st);
      case 'str': { let bits = ''; for (const c of e.value) bits += c.charCodeAt(0).toString(2).padStart(8, '0'); return aig.fromBits(bits); }
      case 'id': case 'scope': {
        const r = e.k === 'id' ? lookupName(sc, st, e.name) : scopeLookup(e);
        if (r.k === 'param') return { b: aig.konst(r.v, r.w).b, s: r.s };
        if (r.k === 'net') { if (r.net.unp) throw Err('sv.array', msg('chip.say.verify.elab.the_array_needs_an_index', { name: e.name }), e.line); return readTarget({ net: r.net }, sc, st); }
        if (r.k === 'local') return st.locals.get(r.name).word;
        throw Err('sv.notvalue', msg('chip.say.verify.elab.is_not_a_value', { name: e.name }), e.line);
      }
      case 'un': {
        const a = e.a;
        if (['~', '-', '+'].includes(e.op)) { const x = ev(a, wd, sc, st, inf.s); return e.op === '~' ? aig.bnot(x) : e.op === '-' ? aig.neg(x) : x; }
        const x = evSelf(a, sc, st), r = e.op === '!' ? aig.orAll(x.b) ^ 1 : e.op === '&' ? aig.andAll(x.b) : e.op === '|' ? aig.orAll(x.b) : e.op === '^' ? aig.b2x(x.b) : e.op === '~&' ? aig.andAll(x.b) ^ 1 : e.op === '~|' ? aig.orAll(x.b) ^ 1 : aig.b2x(x.b) ^ 1;
        return bitW(r);
      }
      case 'bin': return evBin(e, wd, sc, st, inf);
      case 'cond': {
        const c = boolOf(evSelf(e.c, sc, st)); const a = ev(e.a, wd, sc, st, inf.s), b = ev(e.b, wd, sc, st, inf.s); return aig.mux2(c, a, b);
      }
      case 'cat': { const parts = e.parts.map((p) => evSelf(p, sc, st)); const b = []; for (let i = parts.length - 1; i >= 0; i--) b.push(...parts[i].b); return { b, s: false }; }
      case 'rep': { const n = Number(constEval(e.n, sc, st)); const parts = e.parts.map((p) => evSelf(p, sc, st)); const one = []; for (let i = parts.length - 1; i >= 0; i--) one.push(...parts[i].b); const b = []; for (let k = 0; k < n; k++) b.push(...one); return { b, s: false }; }
      case 'idx': return evIdx(e, sc, st);
      case 'sel': case 'psel': case 'field': return evSlice(e, sc, st);
      case 'inside': return bitW(evInside(e, sc, st));
      case 'cast': {
        if (e.type.name) { const t = resolveType({ name: e.type.name, dims: [] }, sc); return fit(ev(e.e, Math.max(info(e.e, sc, st).w, t.width), sc, st), t.width, info(e.e, sc, st).s); }
        const i = info(e.e, sc, st); return { b: ev(e.e, Math.max(wd, i.w), sc, st).b, s: !!e.type.signed };
      }
      case 'sys': return evSys(e, wd, sc, st);
      case 'call': return callFunction(e, sc, st);
      default: throw Err('sv.expr', msg('chip.say.verify.elab.cannot_read_an_expression_of_kind', { k: e.k }));
    }
  }
  function evBin(e, wd, sc, st, inf) {
    const op = e.op, ai = info(e.a, sc, st), bi = info(e.b, sc, st);
    if (op === '&&' || op === '||') { const a = boolOf(evSelf(e.a, sc, st)), b = boolOf(evSelf(e.b, sc, st)); return bitW(op === '&&' ? aig.and(a, b) : aig.or(a, b)); }
    if (CMP.has(op)) {
      const w = Math.max(ai.w, bi.w), sg = ai.s && bi.s, a = evAs(e.a, w, sc, st, sg), b = evAs(e.b, w, sc, st, sg);
      let r;
      if (op === '==' || op === '===' || op === '==?') r = aig.eq(a, b); else if (op === '!=' || op === '!==' || op === '!=?') r = aig.eq(a, b) ^ 1;
      else if (op === '<') r = aig.lt(a, b, sg); else if (op === '>') r = aig.lt(b, a, sg); else if (op === '<=') r = aig.lt(b, a, sg) ^ 1; else r = aig.lt(a, b, sg) ^ 1;
      return bitW(r);
    }
    if (SHIFT.has(op)) {
      const a = ev(e.a, wd, sc, st, inf.s), amtInfo = bi, amt = ev(e.b, Math.min(Math.max(amtInfo.w, 1), 32), sc, st);
      if (op === '**') {
        const bw = ai.w; if (!aig.isConstWord(amt)) throw Err('sv.power', msg('chip.say.verify.elab.the_exponent_of_must_be_constant'), e.line);
        const n = Number(aig.valueOf({ b: amt.b, s: false })); let r = W(wd, 1); for (let i = 0; i < n; i++) r = aig.mul(r, fit(ev(e.a, wd, sc, st, inf.s), wd)); return { b: r.b, s: inf.s };
      }
      return aig.shift(op === '<<' || op === '<<<' ? 'l' : op === '>>>' && a.s ? 'a' : 'r', a, { b: amt.b, s: false });
    }
    const sg = inf.s, a = evAs(e.a, wd, sc, st, sg), b = evAs(e.b, wd, sc, st, sg);
    switch (op) {
      case '+': return { b: aig.add(a, b).b, s: sg }; case '-': return { b: aig.sub(a, b).b, s: sg }; case '*': return { b: aig.mul(a, b).b, s: sg };
      case '/': return { b: aig.divmod(a, b, sg).q.b, s: sg }; case '%': return { b: aig.divmod(a, b, sg).r.b, s: sg };
      case '&': case '|': case '^': return { b: aig.bitop(op, a, b).b, s: sg };
      default: return { b: aig.bitop('~^', a, b).b, s: sg };
    }
  }
  function evInside(e, sc, st) {
    const iv = info(e.e, sc, st); let w = iv.w; const items = e.set.map((x) => (x.range ? [info(x.range[0], sc, st), info(x.range[1], sc, st)] : [info(x, sc, st)]));
    for (const it of items) for (const i of it) w = Math.max(w, i.w);
    const v = evAs(e.e, w, sc, st, iv.s); let r = FALSE;
    for (const x of e.set) {
      if (x.range) { const lo = ev(x.range[0], w, sc, st), hi = ev(x.range[1], w, sc, st), sg = iv.s; r = aig.or(r, aig.and(aig.lt(v, lo, sg) ^ 1, aig.lt(hi, v, sg) ^ 1)); }
      else r = aig.or(r, aig.eq(v, ev(x, w, sc, st)));
    }
    return r;
  }
  // bit / element select
  function evIdx(e, sc, st) {
    const bb = baseInfo(e.base, sc, st);
    if (bb.mem) {
      const net = bb.mem.net, idx = evSelf(e.i, sc, st);
      const elems = net.unp.elems; let out = null;
      for (let k = 0; k < elems.length; k++) { const val = readTarget({ net: elems[k] }, sc, st), hit = aig.eq(fit(idx, 33, false), W(33, net.unp.lo + k * net.unp.dir)); out = out ? aig.mux2(hit, val, out) : val; }
      if (aig.isConstWord(idx) || true) return out;
    }
    const base = evSelf(e.base, sc, st), idx = evSelf(e.i, sc, st);
    const dims = bb.dims || [], elemW = dims.length > 1 ? bb.elem * dims.slice(2).reduce((m, d) => m * d.n, 1) : 1, d0 = dims.length ? dims[0] : { msb: base.b.length - 1, lsb: 0, n: base.b.length };
    const count = dims.length > 1 ? dims[1 - 1].n : base.b.length;
    const pos = (j) => { const k = d0.msb >= d0.lsb ? d0.lsb + j : d0.lsb - j; return k; };
    const n = dims.length > 1 ? d0.n : base.b.length;
    if (aig.isConstWord(idx)) { const v = Number(aig.valueOf({ b: idx.b, s: false })); const j = d0.msb >= d0.lsb ? v - d0.lsb : d0.lsb - v; if (j < 0 || j >= n) { P('sv.range', msg('chip.say.verify.elab.an_index_is_out_of_range'), 'warning', e.line); return W(elemW); } return { b: base.b.slice(j * elemW, (j + 1) * elemW), s: false }; }
    let out = W(elemW);
    for (let j = 0; j < n; j++) { const hit = aig.eq(fit(idx, 33, false), W(33, pos(j))); out = aig.mux2(hit, { b: base.b.slice(j * elemW, (j + 1) * elemW), s: false }, out); }
    return out;
  }
  function evSlice(e, sc, st) {
    if (e.k === 'field') {
      const bb = baseInfo(e.base, sc, st), f = bb.struct.find((x) => x.name === e.name), base = evSelf(e.base, sc, st); return { b: base.b.slice(f.lsb, f.lsb + f.width), s: false };
    }
    const base = evSelf(e.base, sc, st), bb = baseInfo(e.base, sc, st), d0 = bb.dims && bb.dims.length ? bb.dims[0] : null;
    if (e.k === 'sel') {
      const a = Number(constEval(e.msb, sc, st)), b = Number(constEval(e.lsb, sc, st)), hi = Math.max(a, b), lo = Math.min(a, b);
      const off = d0 ? Math.min(d0.msb, d0.lsb) : 0;
      if (hi - off >= base.b.length || lo - off < 0) { P('sv.range', msg('chip.say.verify.elab.a_part_select_is_out_of'), 'warning', e.line); }
      const bits = []; for (let k = lo; k <= hi; k++) { const j = k - off; bits.push(j >= 0 && j < base.b.length ? base.b[j] : FALSE); } return { b: bits, s: false };
    }
    const w = Number(constEval(e.width, sc, st)), st0 = evSelf(e.start, sc, st), off = d0 ? Math.min(d0.msb, d0.lsb) : 0;
    const pickAt = (s0) => { const bits = []; for (let k = 0; k < w; k++) { const j = (e.dir === '+' ? s0 + k : s0 - w + 1 + k) - off; bits.push(j >= 0 && j < base.b.length ? base.b[j] : FALSE); } return bits; };
    if (aig.isConstWord(st0)) return { b: pickAt(Number(aig.valueOf({ b: st0.b, s: false }))), s: false };
    let out = W(w);
    for (let s0 = off; s0 < off + base.b.length; s0++) out = aig.mux2(aig.eq(fit(st0, 33, false), W(33, s0)), { b: pickAt(s0), s: false }, out);
    return out;
  }
  function evSys(e, wd, sc, st) {
    const n = e.name, a0 = e.args[0];
    if (n === '$clog2') { const v = constEval(a0, sc, st); let r = 0n, x = v - 1n; while (x > 0n) { r++; x >>= 1n; } return aig.konst(v <= 1n ? 0n : r, 32, true); }
    if (n === '$bits') { if (a0.k === 'id') { const r = lookupName(sc, st, a0.name); if (r && r.k === 'type') return aig.konst(r.t.width, 32); } return aig.konst(info(a0, sc, st).w, 32); }
    if (n === '$size' || n === '$high' || n === '$low') { const bb = baseInfo(a0, sc, st); const d = bb.dims && bb.dims[0]; const nn = d ? d.n : (bb.mem ? bb.mem.net.unp.count : info(a0, sc, st).w); return aig.konst(n === '$size' ? nn : n === '$high' ? nn - 1 : 0, 32); }
    if (n === '$countones') return aig.popcount(evSelf(a0, sc, st), 32);
    if (n === '$onehot') { const x = evSelf(a0, sc, st); let one = FALSE, none = TRUE; for (const l of x.b) { one = aig.or(aig.and(one, l ^ 1), aig.and(none, l)); none = aig.and(none, l ^ 1); } return bitW(one); }
    if (n === '$onehot0') { const x = evSelf(a0, sc, st); let seen = FALSE, bad = FALSE; for (const l of x.b) { bad = aig.or(bad, aig.and(seen, l)); seen = aig.or(seen, l); } return bitW(bad ^ 1); }
    if (n === '$isunknown') return bitW(FALSE);
    if (n === '$signed') return { b: evSelf(a0, sc, st).b, s: true }; if (n === '$unsigned') return { b: evSelf(a0, sc, st).b, s: false };
    if (['$past', '$rose', '$fell', '$stable', '$changed'].includes(n)) {
      const x = evSelf(a0, sc, st), k = n === '$past' && e.args[1] ? Number(constEval(e.args[1], sc, st)) : 1;
      const past = { b: x.b.map((l) => delay(l, k)), s: x.s };
      if (n === '$past') return past;
      if (n === '$rose') return bitW(aig.and(x.b[0], past.b[0] ^ 1)); if (n === '$fell') return bitW(aig.and(x.b[0] ^ 1, past.b[0]));
      const same = aig.eq(x, past); return bitW(n === '$stable' ? same : same ^ 1);
    }
    throw Err('sv.system', msg('chip.say.verify.elab.the_system_function_is_not_read', { n }), e.line);
  }
  function callFunction(e, sc, st) {
    const r = lookupName(sc, st, e.name); const f = r.f, fsc = r.scope;
    const nst = newSt('fn', fsc); nst.cur = st.cur; nst.xOk = st.xOk; nst.depth = (st.depth || 0) + 1;
    if (nst.depth > 64) throw Err('sv.recursion', msg('chip.say.verify.elab.the_function_calls_itself_too_deeply', { name: e.name }), e.line);
    const ins = f.args.filter((a) => a.dir !== 'output');
    f.args.forEach((a, i) => { const t = resolveType(a.type, fsc); const v = e.args[i] ? ev(e.args[i], Math.max(t.width, info(e.args[i], sc, st).w), sc, st) : W(t.width); nst.locals.set(a.name, { word: fit(v, t.width, info(e.args[i] || { k: 'num', bits: '0', width: 1 }, sc, st).s), dims: t.dims, elem: t.elem, struct: t.struct, signed: t.signed }); if (t.signed) nst.locals.get(a.name).word.s = true; });
    const rt = f.ret ? resolveType(f.ret, fsc) : { width: 1, signed: false };
    nst.locals.set(f.name, { word: W(rt.width), ret: true }); nst.locals.get(f.name).word.s = rt.signed;
    for (const d of f.decls) declareLocal(d, nst, fsc);
    nst.retFlag = FALSE; nst.fnName = f.name; nst.retLen = rt.width; nst.path = TRUE;
    for (const s of f.body) exec(s, nst, fsc);
    const out = nst.locals.get(f.name).word; return { b: out.b, s: rt.signed };
  }

  // ---------------------------------------------------------------- procedural execution
  function newSt(kind, sc) { return { kind, cur: new Map(), nxt: new Map(), def: new Map(), path: TRUE, locals: new Map(), scope: sc, xOk: false }; }
  function declareLocal(d, st, sc) {
    const t = resolveType(d.type, sc);
    let word = d.init ? fit(ev(d.init, Math.max(t.width, info(d.init, sc, st).w), sc, st), t.width, info(d.init, sc, st).s) : W(t.width);
    word = { b: word.b, s: t.signed }; st.locals.set(d.name, { word, dims: t.dims, elem: t.elem, struct: t.struct });
  }
  function cloneSt(st) { const c = { ...st }; c.cur = new Map(st.cur); c.nxt = new Map(st.nxt); c.def = new Map(st.def); c.locals = new Map([...st.locals].map(([k, v]) => [k, { ...v }])); return c; }
  function holdWord(net, st) { return { b: netBitsHold(net), s: net.signed }; }
  const netBitsHold = (net) => netBits(net);
  function mergeSt(c, a, b, st) {       // st := c ? a : b
    const keys = (m1, m2) => new Set([...m1.keys(), ...m2.keys()]);
    for (const k of keys(a.cur, b.cur)) { const va = a.cur.has(k) ? a.cur.get(k) : { b: netBitsOf(k), s: k.signed }, vb = b.cur.has(k) ? b.cur.get(k) : { b: netBitsOf(k), s: k.signed }; st.cur.set(k, aig.mux2(c, va, vb)); }
    for (const k of keys(a.nxt, b.nxt)) { const hold = () => ({ b: netBitsOf(k), s: k.signed }), va = a.nxt.has(k) ? a.nxt.get(k) : hold(), vb = b.nxt.has(k) ? b.nxt.get(k) : hold(); st.nxt.set(k, aig.mux2(c, va, vb)); }
    for (const k of keys(a.def, b.def)) { const z = { b: Array(k.width).fill(FALSE), s: false }; const va = a.def.get(k) || z, vb = b.def.get(k) || z; st.def.set(k, aig.mux2(c, va, vb)); }
    for (const k of new Set([...a.locals.keys(), ...b.locals.keys()])) { const la = a.locals.get(k), lb = b.locals.get(k); if (la && lb && st.locals.has(k)) st.locals.get(k).word = aig.mux2(c, la.word, lb.word); }
    if (a.retFlag !== undefined) st.retFlag = aig.mux(c, a.retFlag, b.retFlag);
  }
  const netBitsOf = (net) => (net.regs ? (net.stateBits || netBits(net)) : Array(net.width).fill(FALSE));   // value before a block assigns it: a register keeps its state, a combinational net starts unassigned

  function exec(s, st, sc) {
    switch (s.k) {
      case 'null': return;
      case 'block': { for (const x of s.body) { if (x.k === 'decl') declareLocal(x, st, sc); else if (x.k === 'typedef') defineType(x, sc); else exec(x, st, sc); } return; }
      case 'asg': return assign(s, st, sc);
      case 'if': {
        const c = boolOf(evSelf(s.c, sc, st));
        if (c === TRUE) return exec(s.a, st, sc); if (c === FALSE) return s.b ? exec(s.b, st, sc) : undefined;
        const ta = cloneSt(st), tb = cloneSt(st); ta.path = aig.and(st.path, c); tb.path = aig.and(st.path, c ^ 1);
        exec(s.a, ta, sc); if (s.b) exec(s.b, tb, sc); mergeSt(c, ta, tb, st); return;
      }
      case 'case': {
        const sw = evSelf(s.sel, sc, st), si = info(s.sel, sc, st); let wmax = si.w; for (const it of s.items) for (const l of it.labels) wmax = Math.max(wmax, info(l, sc, st).w);
        const selw = fit(sw, wmax, si.s);
        const conds = s.items.map((it) => aig.orAll(it.labels.map((l) => {
          if (l.k === 'num' && /[xz?]/.test(l.bits) && s.kind !== 'case') { const bits = l.bits.padStart(wmax, '0'); const terms = []; for (let i = 0; i < wmax; i++) { const ch = bits[wmax - 1 - i]; if (ch === 'x' || ch === 'z' || ch === '?') continue; terms.push(ch === '1' ? selw.b[i] : selw.b[i] ^ 1); } return aig.andAll(terms); }
          st.xOk = false; return aig.eq(selw, ev(l, wmax, sc, st));
        })));
        // build the chain from the last item up
        const run = (idx, cur) => {
          if (idx >= s.items.length) { if (s.def) exec(s.def, cur, sc); return; }
          const c = conds[idx];
          if (c === TRUE) return exec(s.items[idx].body, cur, sc); if (c === FALSE) return run(idx + 1, cur);
          const ta = cloneSt(cur), tb = cloneSt(cur); ta.path = aig.and(cur.path, c); tb.path = aig.and(cur.path, c ^ 1);
          exec(s.items[idx].body, ta, sc); run(idx + 1, tb); mergeSt(c, ta, tb, cur);
        };
        return run(0, st);
      }
      case 'for': {
        const lst = st; const hadVar = s.init.declare;
        if (hadVar) { lst.locals.set(s.init.lhs.name, { word: aig.konst(0, 32, true) }); }
        assign(s.init, st, sc);
        for (let n = 0; ; n++) {
          if (n > LIMIT_LOOP) throw Err('sv.loop.bound', msg('chip.say.verify.elab.a_for_loop_runs_more_than', { limit_loop: LIMIT_LOOP }), s.line);
          const c = boolOf(evSelf(s.cond, sc, st)); if (c === FALSE) break; if (c !== TRUE) throw Err('sv.loop.const', msg('chip.say.verify.elab.the_bound_of_a_for_loop'), s.line);
          exec(s.body, st, sc); assign(s.step, st, sc);
        }
        if (hadVar) st.locals.delete(s.init.lhs.name); return;
      }
      case 'while': { for (let n = 0; ; n++) { if (n > LIMIT_LOOP) throw Err('sv.loop.bound', msg('chip.say.verify.elab.a_while_loop_runs_more_than', { limit_loop: LIMIT_LOOP }), s.line); const c = boolOf(evSelf(s.cond, sc, st)); if (c === FALSE) break; if (c !== TRUE) throw Err('sv.loop.const', msg('chip.say.verify.elab.the_condition_of_a_while_loop'), s.line); exec(s.body, st, sc); } return; }
      case 'repeat': { const n = Number(constEval(s.n, sc, st)); for (let i = 0; i < n; i++) exec(s.body, st, sc); return; }
      case 'return': { if (s.e && st.fnName) { const f = st.locals.get(st.fnName); const v = fit(ev(s.e, Math.max(st.retLen, info(s.e, sc, st).w), sc, st), st.retLen, info(s.e, sc, st).s); f.word = { b: v.b, s: f.word.s }; } return; }
      case 'assertion': {
        const c = boolOf(evSelf(s.c, sc, st));
        props.push(s.kind === 'assert' ? { kind: 'assert', name: 'assert@' + s.line, line: s.line, fail: aig.and(st.path, c ^ 1), span: 0, immediate: true } : s.kind === 'assume' ? { kind: 'assume', name: 'assume@' + s.line, line: s.line, ok: aig.or(st.path ^ 1, c), immediate: true } : { kind: 'cover', name: 'cover@' + s.line, line: s.line, hit: aig.and(st.path, c), immediate: true });
        return;
      }
      case 'taskcall': P('sv.task', msg('chip.say.verify.elab.the_task_is_not_run_tasks', { name: s.name }), 'warning', s.line); return;
      default: throw Err('sv.stmt', msg('chip.say.verify.elab.a_statement_of_kind_is_not', { k: s.k }));
    }
  }

  // assignments
  function lvTargets(lv, st, sc, wRhs) {
    // → [{ target: { net | local }, lo, w, cond }] each of equal width
    while (lv.k === 'par') lv = lv.e;
    const out = [];
    const baseOf = (b) => { while (b.k === 'par') b = b.e; if (b.k !== 'id') return null; const r = lookupName(sc, st, b.name); if (!r) throw Err('sv.undeclared', msg('chip.say.verify.elab.the_name_is_not_declared', { name: b.name }), b.line); return r; };
    if (lv.k === 'id') { const r = baseOf(lv); if (r.k === 'local') return [{ target: { local: r.name }, lo: 0, w: st.locals.get(r.name).word.b.length, cond: TRUE }]; if (r.k !== 'net') throw Err('sv.lvalue', msg('chip.say.verify.elab.cannot_be_assigned', { name: lv.name }), lv.line); return [{ target: { net: r.net }, lo: 0, w: r.net.width, cond: TRUE }]; }
    if (lv.k === 'field') { const bb = baseInfo(lv.base, sc, st), f = bb.struct.find((x) => x.name === lv.name); const inner = lvTargets(lv.base, st, sc); return inner.map((t) => ({ ...t, lo: t.lo + f.lsb, w: f.width })); }
    if (lv.k === 'idx') {
      const bb = baseInfo(lv.base, sc, st);
      if (bb.mem) { const net = bb.mem.net, idx = evSelf(lv.i, sc, st); return net.unp.elems.map((el, k) => ({ target: { net: el }, lo: 0, w: el.width, cond: aig.eq(fit(idx, 33, false), W(33, net.unp.lo + k * net.unp.dir)) })).filter((t) => t.cond !== FALSE); }
      const inner = lvTargets(lv.base, st, sc), idx = evSelf(lv.i, sc, st), dims = bb.dims || [], elemW = dims.length > 1 ? bb.elem * dims.slice(2).reduce((m, d) => m * d.n, 1) : 1, d0 = dims.length ? dims[0] : null;
      const n = d0 ? d0.n : inner[0].w, res = [];
      for (const t of inner) for (let j = 0; j < n; j++) { const pos = d0 ? (d0.msb >= d0.lsb ? d0.lsb + j : d0.lsb - j) : j; const c = aig.eq(fit(idx, 33, false), W(33, pos)); if (c !== FALSE) res.push({ target: t.target, lo: t.lo + j * elemW, w: elemW, cond: aig.and(t.cond, c) }); }
      return res;
    }
    if (lv.k === 'sel') { const a = Number(constEval(lv.msb, sc, st)), b = Number(constEval(lv.lsb, sc, st)); const bb = baseInfo(lv.base, sc, st), off = bb.dims && bb.dims.length ? Math.min(bb.dims[0].msb, bb.dims[0].lsb) : 0; return lvTargets(lv.base, st, sc).map((t) => ({ ...t, lo: t.lo + Math.min(a, b) - off, w: Math.abs(a - b) + 1 })); }
    if (lv.k === 'psel') {
      const w = Number(constEval(lv.width, sc, st)), s0 = evSelf(lv.start, sc, st), inner = lvTargets(lv.base, st, sc), res = [], bb = baseInfo(lv.base, sc, st), off = bb.dims && bb.dims.length ? Math.min(bb.dims[0].msb, bb.dims[0].lsb) : 0;
      for (const t of inner) for (let p = 0; p + w <= t.w; p++) { const start = lv.dir === '+' ? p + off : p + off + w - 1; const c = aig.eq(fit(s0, 33, false), W(33, start)); if (c !== FALSE) res.push({ target: t.target, lo: t.lo + p, w, cond: aig.and(t.cond, c) }); }
      return res;
    }
    if (lv.k === 'cat') return null;
    throw Err('sv.lvalue', msg('chip.say.verify.elab.this_cannot_be_assigned_to'), lv.line);
  }
  function lvWidth(lv, st, sc) {
    while (lv.k === 'par') lv = lv.e;
    if (lv.k === 'cat') return lv.parts.reduce((m, p) => m + lvWidth(p, st, sc), 0);
    const t = lvTargets(lv, st, sc); if (!t.length) throw Err('sv.lvalue', msg('chip.say.verify.elab.the_index_is_out_of_range'), lv.line); return t[0].w;
  }
  function assign(s, st, sc) {
    let lv = s.lhs; while (lv.k === 'par') lv = lv.e;
    const wl = lvWidth(lv, st, sc), ri = info(s.rhs, sc, st), rhs = ev(s.rhs, Math.max(wl, ri.w), sc, st);
    return writeLv(lv, fit(rhs, wl, ri.s), st, sc, s.nb, s.line);
  }
  function writeLv(lv, val, st, sc, nb, line) {
    while (lv.k === 'par') lv = lv.e;
    if (lv.k === 'cat') { let off = 0; for (let i = lv.parts.length - 1; i >= 0; i--) { const w = lvWidth(lv.parts[i], st, sc); writeLv(lv.parts[i], { b: val.b.slice(off, off + w), s: false }, st, sc, nb, line); off += w; } return; }
    for (const t of lvTargets(lv, st, sc)) {
      const newBits = (old) => { const b = old.b.slice(); for (let k = 0; k < t.w; k++) b[t.lo + k] = aig.mux(t.cond, val.b[k], old.b[t.lo + k]); return { b, s: old.s }; };
      if (t.target.local) { const l = st.locals.get(t.target.local); l.word = newBits(l.word); continue; }
      const net = t.target.net;
      if (st.kind === 'fn') throw Err('sv.fn.side', msg('chip.say.verify.elab.a_function_may_not_assign_to', { name: net.name }), line);
      if (!net.writable) throw Err('sv.input.write', msg('chip.say.verify.elab.the_input_cannot_be_assigned', { name: net.name }), line);
      const seq = st.kind === 'ff' || st.kind === 'init';
      if (seq && !net.regs) throw Err('sv.ff.target', msg('chip.say.verify.elab.is_assigned_in_a_clocked_block', { name: net.name }), line);
      if (!seq && net.regs) throw Err('sv.comb.target', msg('chip.say.verify.elab.is_a_register_assigned_in_a', { name: net.name }), line);
      if (seq) {
        const view = st.cur.has(net) ? st.cur.get(net) : { b: net.stateBits || netBits(net), s: net.signed };
        const nview = st.nxt.has(net) ? st.nxt.get(net) : { b: net.stateBits, s: net.signed };
        st.nxt.set(net, newBits(nview)); if (!nb) st.cur.set(net, newBits(view));
      } else {
        const base = st.cur.has(net) ? st.cur.get(net) : { b: Array(net.width).fill(FALSE), s: net.signed };
        st.cur.set(net, newBits(base));
        const d0 = st.def.get(net) || { b: Array(net.width).fill(FALSE), s: false }, nd = d0.b.slice(); for (let k = 0; k < t.w; k++) nd[t.lo + k] = aig.mux(t.cond, TRUE, d0.b[t.lo + k]); st.def.set(net, { b: nd, s: false });
      }
    }
  }

  // ---------------------------------------------------------------- types and declarations
  function defineType(d, sc) { const t = resolveType(d.type, sc); sc.vars.set(d.name, { k: 'type', t }); registerEnum(d.type, t, sc); }
  function registerEnum(ts, t, sc) {
    if (!ts.enumItems) return; let next = 0n;
    for (const it of ts.enumItems) {
      if (it.range) { const a = Number(constEval(it.range[0], sc)), b = Number(constEval(it.range[1], sc)); for (let k = Math.min(a, b); k <= Math.max(a, b); k++) { sc.vars.set(it.name + k, { k: 'param', v: next, w: t.width, s: t.signed, enumOf: t }); next++; } continue; }
      if (it.val) next = constEval(it.val, sc);
      sc.vars.set(it.name, { k: 'param', v: BigInt.asUintN(t.width, next), w: t.width, s: t.signed, enumOf: t }); next++;
    }
  }
  function declareParam(p, sc, override) {
    let v, w, s;
    if (override !== undefined && override !== null) { const i = info(override.e, override.sc, null), val = constEval(override.e, override.sc); v = val; w = i.w; s = i.s; }
    else { const i = info(p.e, sc, null); v = constEval(p.e, sc); w = i.w; s = i.s; }
    if (p.type) { const t = resolveType(p.type, sc); if (!(t.width === 1 && !p.type.dims.length && !p.type.base && !p.type.name)) { w = t.width; s = t.signed; } else if (p.type.base) { w = t.width; s = t.signed; } v = BigInt.asIntN(Math.max(w, 1) + (s ? 0 : 1), v); if (!s) v = BigInt.asUintN(w, v); }
    sc.vars.set(p.name, { k: 'param', v, w, s });
  }
  const regPending = [];            // { net, scope } registers whose next-state comes from a block
  function declareNet(d, sc, { port = null } = {}) {
    const t = resolveType(d.type, sc);
    registerEnum(d.type, t, sc);
    if (d.unp && d.unp.length) {
      const a = Number(constEval(d.unp[0].a, sc)), b = d.unp[0].b ? Number(constEval(d.unp[0].b, sc)) : null;
      const lo = b === null ? 0 : a, count = b === null ? a : Math.abs(a - b) + 1, dir = b !== null && b < a ? -1 : 1;
      if (count > LIMIT_MEM) throw Err('sv.mem.size', msg('chip.say.verify.elab.the_array_is_too_large_words', { name: d.name, count }));
      const holder = makeNet(sc, d.name, { ...t, width: t.width }, { unp: { lo, count, dir, elems: [] } });
      for (let k = 0; k < count; k++) { const el = makeNet(sc, d.name + '[' + (lo + k * dir) + ']', t, { mem: true }); holder.unp.elems.push(el); }
      sc.vars.set(d.name, { k: 'net', net: holder }); for (const el of holder.unp.elems) { el.pendingDecl = d; sc.vars.set('$' + el.name, { k: 'net', net: el }); allNets.push(el); }
      return holder;
    }
    const net = makeNet(sc, d.name, t); net.initExpr = d.type && d.type.base === 'wire' && !port ? null : d.init; net.declScope = sc; sc.vars.set(d.name, { k: 'net', net }); allNets.push(net); return net;
  }
  const allNets = [];

  // ---------------------------------------------------------------- module elaboration
  const blocks = [];                 // { item, scope } of always blocks, run after all drivers are known
  const comboOutputs = new Set();
  function elabModule(m, sc, paramOverrides, portConns, parentScope) {
    sc.mod = m;
    // package imports and unit items
    for (const it of m.items) if (it.k === 'import') sc.imports.push({ pkg: it.pkg, name: it.name });
    // parameters (header, then body)
    for (const p of m.params) declareParam(p, sc, paramOverrides && paramOverrides.get(p.name));
    for (const it of m.items) if (it.k === 'param') declareParam(it, sc, it.local ? null : paramOverrides && paramOverrides.get(it.name));
    // types
    for (const it of m.items) if (it.k === 'typedef') defineType(it, sc);
    // ports
    const portNets = new Map();
    for (const p of m.ports) {
      const decl = m.items.find((x) => x.k === 'decl' && x.name === p.name);
      const dir = p.dir || (decl && decl.dir) || null;
      const ts = p.type && (p.dir || p.type.dims.length || p.type.name || p.type.base !== 'wire') ? p.type : (decl ? decl.type : p.type);
      const net = declareNet({ name: p.name, type: ts || { base: 'logic', dims: [] }, unp: p.unp || [], init: p.init }, sc);
      portNets.set(p.name, { net, dir });
    }
    for (const it of m.items) if (it.k === 'decl' && !sc.vars.has(it.name)) declareNet(it, sc);
    return { portNets };
  }

  function elabItems(items, sc, m) {
    for (const it of items) {
      switch (it.k) {
        case 'param': case 'typedef': case 'import': break;
        case 'decl': { if (!sc.vars.has(it.name)) declareNet(it, sc); if (it.init && it.type && it.type.base === 'wire' && !(it.unp && it.unp.length)) assignItem({ k: 'assign', lhs: { k: 'id', name: it.name }, rhs: it.init, line: it.line }, sc); break; }
        case 'assign': assignItem(it, sc); break;
        case 'always': blocks.push({ item: it, scope: sc }); break;
        case 'initial': blocks.push({ item: { ...it, kind: 'initial' }, scope: sc }); break;
        case 'function': sc.vars.set(it.name, { k: 'func', f: it, scope: sc }); break;
        case 'propdecl': sc.vars.set(it.name, { k: 'prop', p: it, scope: sc }); break;
        case 'assertion': blocks.push({ item: it, scope: sc }); break;
        case 'instance': instance(it, sc); break;
        case 'genfor': {
          const lv = it.v; let i = constEval(it.init, sc); let n = 0;
          for (;;) {
            const gs = new Scope(sc, sc.mod, sc.prefix + 'g' + lv + i + '.'); gs.vars.set(lv, { k: 'param', v: BigInt(i), w: 32, s: true });
            const c = constEval(it.cond, gs); if (!c) break; if (++n > LIMIT_LOOP) throw Err('sv.gen.bound', msg('chip.say.verify.elab.a_generate_loop_runs_too_long'), it.line);
            declareGen(it.body, gs); elabItems(it.body, gs, m);
            const nx = new Scope(sc, sc.mod, sc.prefix); nx.vars.set(lv, { k: 'param', v: BigInt(i), w: 32, s: true }); i = constEval(it.step, nx);
          }
          break;
        }
        case 'genif': { const c = constEval(it.c, sc), body = c ? it.a : it.b; if (body) { const gs = new Scope(sc, sc.mod, sc.prefix + 'g.'); declareGen(body, gs); elabItems(body, gs, m); } break; }
        case 'gencase': { const v = constEval(it.sel, sc); let body = it.def; for (const cs of it.items) if (cs.labels.some((l) => constEval(l, sc) === v)) { body = cs.body; break; } if (body) { const gs = new Scope(sc, sc.mod, sc.prefix + 'g.'); declareGen(body, gs); elabItems(body, gs, m); } break; }
        default: throw Err('sv.item', msg('chip.say.verify.elab.an_item_of_kind_is_not', { k: it.k }));
      }
    }
  }
  function declareGen(items, gs) {
    for (const it of items) if (it.k === 'param') declareParam(it, gs, null); else if (it.k === 'typedef') defineType(it, gs);
    for (const it of items) if (it.k === 'decl') declareNet(it, gs);
  }
  // continuous assignment: per-bit drivers
  function assignItem(it, sc) {
    const st = newSt('comb', sc); let cache = null;
    const lv = it.lhs;
    const run = () => { if (!cache) { const wl = lvWidth(lv, st, sc), ri = info(it.rhs, sc, st); cache = fit(ev(it.rhs, Math.max(wl, ri.w), sc, st), wl, ri.s); } return cache; };
    const targets = (function split(l, off0) {
      while (l.k === 'par') l = l.e;
      if (l.k === 'cat') { const out = []; let off = off0; for (let i = l.parts.length - 1; i >= 0; i--) { const w = lvWidth(l.parts[i], st, sc); out.push(...split(l.parts[i], off)); off += w; } return out; }
      return lvTargets(l, st, sc).map((t) => ({ ...t, valOff: off0 }));
    })(lv, 0);
    for (const t of targets) {
      if (!t.target.net) throw Err('sv.assign.target', msg('chip.say.verify.elab.a_continuous_assignment_must_drive_a'), it.line);
      const net = t.target.net; if (net.regs) throw Err('sv.assign.reg', msg('chip.say.verify.elab.is_a_register_and_cannot_be', { name: net.name }), it.line);
      for (let k = 0; k < t.w; k++) { if (net.drivers[t.lo + k]) throw Err('sv.multidriven', msg('chip.say.verify.elab.is_driven_twice', { name: net.name, value: t.lo + k }), it.line); const kk = k; net.drivers[t.lo + k] = () => run().b[t.valOff + kk]; }
      net.driven = true; net.writable = true;
    }
  }
  function instance(it, sc) {
    const cm = parsed.modules.get(it.type); if (!cm) throw Err('sv.module', msg('chip.say.verify.elab.the_module_instance_is_not_in', { type: it.type, name: it.name }), it.line);
    const overrides = new Map(); cm.params.forEach((p, i) => { }); const pnames = [...cm.params, ...cm.items.filter((x) => x.k === 'param' && !x.local)];
    it.params.forEach((p, i) => { const name = p.name || (pnames[i] && pnames[i].name); if (name && p.e) overrides.set(name, { e: p.e, sc }); });
    const csc = new Scope(sc.root, cm, sc.prefix + it.name + '.'); csc.imports = []; csc.parentScope = sc; csc.root = sc.root;
    if ((sc.depth || 0) > 24) throw Err('sv.instance.depth', msg('chip.say.verify.elab.instances_nest_more_than_24_deep'), it.line);
    csc.depth = (sc.depth || 0) + 1;
    const { portNets } = elabModule(cm, csc, overrides);
    // connections
    const conn = new Map(); let pos = 0;
    for (const c of it.conns) { if (c.star) { for (const [pn] of portNets) if (!it.conns.some((x) => x.port === pn) && sc.lookup(pn)) conn.set(pn, { k: 'id', name: pn }); continue; } if (c.port) conn.set(c.port, c.e); else { const pn = cm.ports[pos++]; if (pn) conn.set(pn.name, c.e); } }
    for (const [pn, { net, dir }] of portNets) {
      const e = conn.get(pn);
      if (dir === 'input' || dir === null && e) {
        if (!e) { P('sv.port.open', msg('chip.say.verify.elab.the_input_of_is_not_connected', { pn, name: it.name }), 'warning', it.line); net.drivers.fill(() => FALSE); net.writable = true; continue; }
        let cache = null; const st = newSt('comb', sc);
        const run = () => { if (!cache) { const ri = info(e, sc, st); cache = fit(ev(e, Math.max(net.width, ri.w), sc, st), net.width, ri.s); } return cache; };
        for (let k = 0; k < net.width; k++) { const kk = k; net.drivers[k] = () => run().b[kk]; } net.writable = true; net.driven = true;
      } else if (dir === 'output') {
        net.outPort = true; net.writable = true; if (!e) continue;
        const st = newSt('comb', sc);
        const lv = e; let tg; try { tg = (function split(l, off0) { while (l.k === 'par') l = l.e; if (l.k === 'cat') { const out = []; let off = off0; for (let i = l.parts.length - 1; i >= 0; i--) { const w = lvWidth(l.parts[i], st, sc); out.push(...split(l.parts[i], off)); off += w; } return out; } return lvTargets(l, st, sc).map((t) => ({ ...t, valOff: off0 })); })(lv, 0); } catch (err) { throw Err('sv.port.out', msg('chip.say.verify.elab.the_output_of_must_connect_to', { pn, name: it.name }), it.line); }
        for (const t of tg) { const pnet = t.target.net; if (!pnet) continue; for (let k = 0; k < t.w; k++) { if (pnet.drivers[t.lo + k]) throw Err('sv.multidriven', msg('chip.say.verify.elab.is_driven_twice_2', { name: pnet.name }), it.line); const kk = k + t.valOff; pnet.drivers[t.lo + k] = () => netBits(net)[kk] ?? FALSE; } pnet.driven = true; pnet.writable = true; }
      } else if (dir === 'inout') P('sv.inout', msg('chip.say.verify.elab.the_inout_port_of_is_treated', { pn, name: it.name }), 'warning', it.line);
    }
    elabItems(cm.items, csc, cm);
  }

  // ---------------------------------------------------------------- run the blocks
  function runBlocks() {
    // 1. which nets are registers: assigned (anywhere) in a clocked block
    const writes = (s, out) => { if (!s || typeof s !== 'object') return; if (Array.isArray(s)) { for (const x of s) writes(x, out); return; } if (s.k === 'asg') { let l = s.lhs; const base = (x) => { while (x && (x.k === 'par' || x.k === 'idx' || x.k === 'sel' || x.k === 'psel' || x.k === 'field')) x = x.k === 'par' ? x.e : x.base; return x; }; const collect = (x) => { x = base(x); if (!x) return; if (x.k === 'cat') x.parts.forEach(collect); else if (x.k === 'id') out.add(x.name); }; collect(l); } for (const k of ['body', 'a', 'b', 'def']) if (s[k]) writes(s[k], out); if (s.items) for (const it of s.items) writes(it.body, out); };
    const seqBlocks = blocks.filter((b) => b.item.k === 'always' && (b.item.kind === 'always_ff' || (b.item.kind === 'always' && b.item.sens && b.item.sens.some((x) => x.edge))));
    for (const b of seqBlocks) {
      const names = new Set(); writes(b.item.body, names);
      for (const nm of names) { const r = b.scope.lookup(nm) || lookupName(b.scope, null, nm); if (!r || r.k !== 'net') continue; const nets = r.net.unp ? r.net.unp.elems : [r.net]; for (const net of nets) { if (net.driven && !net.regs) throw Err('sv.multidriven', msg('chip.say.verify.elab.is_driven_by_assign_and_by', { name: net.name }), b.item.line); net.regs = true; net.writable = true; } }
    }
    for (const net of allNets) if (net.regs) { net.stateBits = net.bits = Array.from({ length: net.width }, (_, i) => aig.input(net.name + '[' + i + ']')); }
    for (const net of allNets) if (net.regs) registerSignal(net);
    // 2. combinational blocks: lazy drivers
    const combBlocks = blocks.filter((b) => b.item.k === 'always' && !seqBlocks.includes(b));
    for (const b of combBlocks) {
      const it = b.item, sc = b.scope, names = new Set(); writes(it.body, names);
      if (it.kind === 'always' && it.sens && !it.sens.every((x) => !x.edge)) continue;
      let ran = false; const st = newSt('comb', sc);
      const run = () => {
        if (ran) return; if (st.running) throw Err('sv.loop', msg('chip.say.verify.elab.a_combinational_loop_goes_through_the', { line: it.line }), it.line);
        st.running = true; try { exec(it.body, st, sc); } finally { st.running = false; } ran = true;
        for (const [net, d] of st.def) if (!d.b.every((l) => l === TRUE)) P('sv.latch', msg('chip.say.verify.elab.is_not_assigned_on_every_path', { name: net.name, line: it.line }), 'warning', it.line);
      };
      b.combRun = run;
      for (const nm of names) { const r = lookupName(sc, null, nm); if (!r || r.k !== 'net') continue; const nets = r.net.unp ? r.net.unp.elems : [r.net]; for (const net of nets) { for (let k = 0; k < net.width; k++) { if (net.drivers[k]) throw Err('sv.multidriven', msg('chip.say.verify.elab.is_driven_twice_3', { name: net.name, k }), it.line); const kk = k; net.drivers[k] = () => { run(); const w = st.cur.get(net); return w ? w.b[kk] : FALSE; }; } net.driven = true; net.writable = true; } }
    }
    // 3. sequential blocks: next-state
    const nextOf = new Map();
    for (const b of seqBlocks) {
      const it = b.item, sc = b.scope, st = newSt('ff', sc);
      if (it.sens) { const edges = it.sens.filter((x) => x.edge); const clk = edges[0]; const nm = clk && clk.sig.k === 'id' ? clk.sig.name : null; if (nm) { clocks.add(nm); for (const x of edges.slice(1)) if (x.sig.k === 'id') resets.add(x.sig.name); } if (edges.some((x) => x.edge === 'negedge' && x.sig === clk.sig)) P('sv.negedge', msg('chip.say.verify.elab.a_negative_edge_clock_is_treated'), 'warning', it.line); }
      exec(it.body, st, sc);
      for (const [net, w] of st.nxt) { if (nextOf.has(net)) throw Err('sv.multidriven', msg('chip.say.verify.elab.is_assigned_in_two_clocked_blocks', { name: net.name }), it.line); nextOf.set(net, w); }
    }
    if (clocks.size > 1) P('sv.multiclock', msg('chip.say.verify.elab.clocked_blocks_use_clock_signals_they', { count: clocks.size, list: [...clocks].join(', ') }), 'warning');
    for (const net of allNets) if (net.regs) {
      const nx = nextOf.get(net); let init = net.initExpr ? aig.valueOf(fit(ev(net.initExpr, Math.max(net.width, info(net.initExpr, net.declScope, null).w), net.declScope, newSt('init', net.declScope)), net.width)) : 0n; init = BigInt.asUintN(net.width, init);
      net.initValue = init;
      for (let i = 0; i < net.width; i++) regs.push({ name: net.name + '[' + i + ']', cur: net.stateBits[i], next: nx ? nx.b[i] : net.stateBits[i], init: Number((init >> BigInt(i)) & 1n) });
    }
    // 4. initial blocks (constant assignments to register start values)
    for (const b of blocks.filter((x) => x.item.kind === 'initial')) {
      const st = newSt('init', b.scope); st.xOk = true; st.initial = true; exec(b.item.body, st, b.scope);
      for (const [net, w] of st.nxt) { if (!aig.isConstWord(w)) { P('sv.init', msg('chip.say.verify.elab.an_initial_block_gives_a_value', { name: net.name }), 'warning'); continue; } for (let i = 0; i < net.width; i++) { const r = regs.find((x) => x.cur === net.stateBits[i]); if (r) r.init = w.b[i] === TRUE ? 1 : 0; } }
    }
    // 5. immediate assertions in combinational blocks must be evaluated even when no output is read
    for (const b of combBlocks) if (b.combRun) b.combRun();
    // 6. concurrent assertions
    for (const b of blocks.filter((x) => x.item.k === 'assertion')) compileAssertion(b.item, b.scope);
    // 7. signals and inputs of the top
    for (const net of allNets) if (!net.mem) registerSignal(net);
  }

  // ---------------------------------------------------------------- concurrent assertions
  const seqAlts = (seq, sc, st, depthMax = 64) => {
    // → [{ terms: [{ off, lit }], len }] : off = cycles before the END of the sequence
    let alts = [{ terms: [], len: 0, first: true }];
    for (const step of seq.steps) {
      const cv = (x) => (typeof x === 'number' ? x : Number(constEval(x, sc, st))), lo = cv(step.delay[0]), hi = cv(step.delay[1]), lit = boolOf(evSelf(step.e, sc, st));
      const reps = step.rep ? [Number(constEval(step.rep[0], sc, st)), Number(constEval(step.rep[1], sc, st))] : [1, 1];
      const next = [];
      for (const a of alts) for (let d = lo; d <= hi; d++) for (let r = reps[0]; r <= reps[1]; r++) {
        const terms = a.terms.map((t) => ({ ...t })); let len = a.len + (a.first ? d : d);
        // shift existing terms: new step ends later by d + (r - 1)
        const shift = d + (r - 1); for (const t of terms) t.off += shift;
        for (let k = 0; k < r; k++) terms.push({ off: r - 1 - k, lit });
        next.push({ terms, len: a.len + shift, first: false });
        if (next.length > depthMax) throw Err('sv.seq.size', msg('chip.say.verify.elab.a_sequence_expands_to_more_than', { depthMax }));
      }
      alts = next;
    }
    return alts;
  };
  const termsLit = (terms, extra) => aig.andAll(terms.map((t) => delay(t.lit, t.off + extra)));
  function compileAssertion(it, sc) {
    const prop = it.prop.prop ? it.prop.prop : it.prop; let p = prop;
    if (p.ante === undefined && p.cons === undefined) throw Err('sv.property', msg('chip.say.verify.elab.the_property_is_not_read'), it.line);
    const st = newSt('comb', sc); st.xOk = true;
    const dis = p.disable ? boolOf(evSelf(p.disable, sc, st)) : FALSE;
    const consAlts = seqAlts(p.cons, sc, st), anteAlts = p.ante ? seqAlts(p.ante, sc, st) : [{ terms: [], len: 0 }];
    const lmaxC = Math.max(...consAlts.map((a) => a.len)), s = p.ante ? (p.overlap ? 0 : 1) : 0;
    const startShift = p.cons.lead && p.ante ? 0 : 0;
    let fail = FALSE, maxOff = 0;
    for (const a of anteAlts) {
      const aOff = s + lmaxC, aTerms = a.terms.map((t) => ({ ...t, off: t.off + aOff })), aLen = a.len;
      const consOk = aig.orAll(consAlts.map((c) => { const extra = lmaxC - c.len; return aig.andAll(c.terms.map((t) => delay(t.lit, t.off + extra))); }));
      const anteOk = aig.andAll(aTerms.map((t) => delay(t.lit, t.off)));
      const span = Math.max(...aTerms.map((t) => t.off), ...consAlts.flatMap((c) => c.terms.map((t) => t.off + lmaxC - c.len)), 0); maxOff = Math.max(maxOff, span);
      fail = aig.or(fail, aig.and(anteOk, consOk ^ 1));
    }
    if (it.kind === 'cover') {
      // cover: the sequence (antecedent and consequent as one sequence) matches ending now
      const all = p.ante ? anteAlts : consAlts; const hit = aig.orAll(all.map((a) => termsLit(a.terms, 0))); const span = Math.max(0, ...all.flatMap((a) => a.terms.map((t) => t.off)));
      props.push({ kind: 'cover', name: it.label || 'cover@' + it.line, line: it.line, hit: aig.and(hit, valid(span)), span }); return;
    }
    // silence: disable iff held in any cycle of the window; and enough history
    let off = FALSE; for (let j = 0; j <= maxOff; j++) off = aig.or(off, delay(dis, j));
    const active = aig.and(valid(maxOff), off ^ 1);
    if (it.kind === 'assume') props.push({ kind: 'assume', name: it.label || 'assume@' + it.line, line: it.line, ok: aig.or(aig.and(fail, active) ^ 1, FALSE), span: maxOff });
    else props.push({ kind: 'assert', name: it.label || 'assert@' + it.line, line: it.line, fail: aig.and(fail, active), span: maxOff });
  }

  // ---------------------------------------------------------------- go
  const root = new Scope(null, mod, ''); root.root = root; root.imports = [];
  // packages and compilation-unit items
  for (const [name, pkg] of parsed.packages) {
    const ps = new Scope(null, null, name + '::'); ps.root = ps; ps.imports = []; pkg.scope = ps;
    for (const it of pkg.items) if (it.k === 'import') ps.imports.push({ pkg: it.pkg, name: it.name });
    for (const it of pkg.items) { if (it.k === 'param') declareParam(it, ps, null); else if (it.k === 'typedef') defineType(it, ps); else if (it.k === 'function') ps.vars.set(it.name, { k: 'func', f: it, scope: ps }); }
  }
  const overrides = new Map(); for (const [k, v] of Object.entries(opts.params || {})) overrides.set(k, { e: { k: 'num', bits: BigInt.asUintN(64, big(v)).toString(2).padStart(64, '0'), width: 64, unsized: true, signed: true }, sc: root });
  const { portNets } = elabModule(mod, root, overrides);
  for (const [pn, { net, dir }] of portNets) {
    if (dir === 'input' || dir === null) { net.bits = Array.from({ length: net.width }, (_, i) => aig.input(pn + '[' + i + ']')); inputs.set(pn, { bits: net.bits, width: net.width, signed: net.signed }); net.driven = true; net.writable = false; net.isInput = true; }
    else net.writable = true;
  }
  elabItems(mod.items, root, mod);
  runBlocks();
  // outputs
  const outputs = new Map(); for (const [pn, { net, dir }] of portNets) if (dir === 'output') outputs.set(pn, { bits: () => netBits(net), width: net.width, signed: net.signed });
  for (const [pn, { net }] of portNets) if (!signals.has(net.name)) registerSignal(net);
  for (const net of allNets) for (const b of []) { }
  // force every net to be built once so loops and undriven nets are found now
  for (const net of allNets) { if (net.mem) { netBits(net); continue; } netBits(net); }

  const design = { aig, regs, inputs, outputs, signals, props, problems, top, clock: [...clocks][0] || null, resets: [...resets], stats: { nodes: aig.nodes, regs: regs.filter((r) => !r.hidden).length, historyRegs: regs.filter((r) => r.hidden).length, inputs: aig.inputs.length - regs.length, props: props.length } };
  design.sim = () => makeSim(design);
  design.stats.inputBits = [...inputs.values()].reduce((m, i) => m + i.width, 0);
  return design;
}

// -------------------------------------------------------------------- simulation
export function makeSim(design) {
  const { aig, regs, inputs, signals, props } = design;
  const val = new Uint8Array(aig.nodes); const state = new Uint8Array(regs.length); regs.forEach((r, i) => { state[i] = r.init; });
  const cycle = { n: 0 }; let dirty = true;
  const setLit = (l, v) => { val[l >> 1] = v ^ (l & 1); };
  const sim = {
    get cycle() { return cycle.n; }, state,
    set(name, value) { const inp = inputs.get(name); if (!inp) throw new Error(msg('chip.say.verify.elab.no_input_called', { name })); const v = BigInt.asUintN(inp.width, BigInt(value)); inp.bits.forEach((l, i) => setLit(l, Number((v >> BigInt(i)) & 1n))); dirty = true; },
    eval() { regs.forEach((r, i) => setLit(r.cur, state[i])); aig.evalAll(val); dirty = false; },
    get(name) { if (dirty) sim.eval(); const sg = signals.get(name); if (!sg) throw new Error(msg('chip.say.verify.elab.no_signal_called', { name })); const bits = sg.bits(); let v = 0n; for (let i = bits.length - 1; i >= 0; i--) v = (v << 1n) | BigInt(aig.lv(val, bits[i])); return v; },
    lit(l) { if (dirty) sim.eval(); return aig.lv(val, l); },
    tick() { if (dirty) sim.eval(); const nx = regs.map((r) => aig.lv(val, r.next)); nx.forEach((v, i) => { state[i] = v; }); cycle.n++; dirty = true; },
    failed() { if (dirty) sim.eval(); return props.filter((p) => p.kind === 'assert' && aig.lv(val, p.fail)); },
    assumptionsOk() { if (dirty) sim.eval(); return props.filter((p) => p.kind === 'assume' && !aig.lv(val, p.ok)); },
    covered() { if (dirty) sim.eval(); return props.filter((p) => p.kind === 'cover' && aig.lv(val, p.hit)); },
    names() { return [...signals.keys()]; },
  };
  sim.eval(); return sim;
}
