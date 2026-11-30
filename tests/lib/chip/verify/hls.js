/* SPDX-License-Identifier: Apache-2.0 */
/**
 * hls.js — a first high-level synthesis: a function in a small C subset becomes synthesizable Verilog (0.12 EC.16.2). DOM-free.
 *
 *   parseC(text) → { functions: Map, problems }                                  (own reader; no preprocessor beyond `#define NAME number`)
 *   runC(program, name, args) → BigInt                                          (an interpreter of the same C, the reference)
 *   synthesize(program, name, { mode: 'comb' | 'seq', budget = 4, limits: { mul = 1, div = 1 }, delays?, module? })
 *       → { verilog, latency, cycles, schedule: [{ cycle, ops }], units: { mul, div }, regBits, ops, inputs, output, report, problems }
 *
 * The C subset: int, unsigned, short, char, long (32 bits as on the common 32-bit targets: a stated choice), the fixed-width types of
 * <stdint.h>, bool; scalar parameters and one scalar result; local scalars and local arrays (initialised or not); the operators + - * / %
 * & | ^ ~ ! << >> == != < <= > >= && || ?: and casts; assignment and the compound forms, ++ and --; if / else; for loops whose bounds are
 * constant once the loop variable is known (they are unrolled); calls of other functions in the same file (inlined; no recursion);
 * return anywhere. Not read: pointers, structs, switch, break, continue, while and do loops with data-dependent conditions, floating
 * point, global variables, goto, variable-length arrays. Array indexes that are not constant become multiplexers over the elements.
 * The integer rules are C's: operands narrower than int promote to int; with an unsigned operand of the wider or equal width the
 * result is unsigned; division truncates toward zero; shifts take the left operand's type.
 *
 * How it works: the function is executed symbolically into a graph of operations (if-conversion: both sides of an if are built and
 * merged with multiplexers; loops are unrolled), then scheduled: list scheduling in cycles of a delay budget, with operations
 * chained inside a cycle while the budget allows, at most `limits.mul` multipliers and `limits.div` dividers per cycle (an operation
 * longer than a cycle holds its unit for as many cycles as it needs), and the multipliers and dividers shared between cycles through
 * input multiplexers (operations of the same width and signedness share a unit). Mode 'comb' gives one combinational function
 * (no clock). Mode 'seq' gives clk, rst, start, the inputs, done and the result: inputs are taken when start is high in the idle
 * state, done is high for one cycle when the result is valid (and the result holds until the next start).
 * The delay numbers are abstract units (an adder is 1), settable in `delays`; they are not a technology's.
 */
import { msg } from '../messages.js';
const KEY = new Set(['if', 'else', 'for', 'return', 'while', 'do', 'switch', 'break', 'continue', 'struct', 'typedef', 'goto', 'static', 'const', 'unsigned', 'signed', 'int', 'short', 'long', 'char', 'void', 'bool', '_Bool']);
const FIXED = { uint8_t: [8, false], int8_t: [8, true], uint16_t: [16, false], int16_t: [16, true], uint32_t: [32, false], int32_t: [32, true], uint64_t: [64, false], int64_t: [64, true], bool: [1, false], _Bool: [1, false] };
const P = (code, text, severity = 'error', line) => ({ code, text, severity, line });

// ------------------------------------------------------------------ tokens
function lex(text, problems) {
  const out = []; let i = 0, line = 1; const defines = new Map();
  const src = String(text);
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; } if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); const body = e < 0 ? src.slice(i) : src.slice(i, e + 2); line += (body.match(/\n/g) || []).length; i += body.length; continue; }
    if (c === '#') { let j = i; while (j < src.length && src[j] !== '\n') j++; const ln = src.slice(i, j); const m = /^#\s*define\s+(\w+)\s+(-?(?:0x[0-9a-fA-F]+|\d+))[uUlL]*\s*$/.exec(ln); if (m) defines.set(m[1], m[2]); else if (!/^#\s*include/.test(ln)) problems.push(P('c.preproc', msg('chip.say.verify.hls.the_line_is_not_read', { line: ln.slice(0, 40) }), 'warning', line)); i = j; continue; }
    const num = /^(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+)([uUlL]*)/.exec(src.slice(i, i + 40));
    if (num) { const v = num[1].toLowerCase().startsWith('0b') ? BigInt('0b' + num[1].slice(2)) : BigInt(num[1].length > 1 && num[1][0] === '0' && !/^0[xX]/.test(num[1]) ? '0o' + num[1].slice(1) : num[1]); out.push({ t: 'num', v, unsigned: /u/i.test(num[2]), long: /l/i.test(num[2]), line }); i += num[0].length; continue; }
    const id = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 80));
    if (id) { const nm = id[0]; if (defines.has(nm)) out.push({ t: 'num', v: BigInt(defines.get(nm)), line }); else out.push({ t: KEY.has(nm) ? 'kw' : 'id', v: nm, line }); i += nm.length; continue; }
    const op = ['<<=', '>>=', '&&', '||', '==', '!=', '<=', '>=', '<<', '>>', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '->'].find((o) => src.startsWith(o, i)) || c;
    out.push({ t: 'op', v: op, line }); i += op.length;
  }
  out.push({ t: 'eof', v: '', line }); return out;
}

// ------------------------------------------------------------------ parser
export function parseC(text) {
  const problems = [], toks = lex(text, problems); let i = 0;
  const peek = (k = 0) => toks[Math.min(i + k, toks.length - 1)], at = (v, k = 0) => peek(k).v === v && peek(k).t !== 'num';
  const fail = (what) => { throw Object.assign(new Error(msg('chip.say.verify.hls.expected_near_line', { what, token: peek().v, line: peek().line })), { code: 'c.syntax', line: peek().line }); };
  const accept = (v) => { if (at(v)) { i++; return true; } return false; }, expect = (v) => { if (!accept(v)) fail('"' + v + '"'); };
  const isType = (k = 0) => { const t = peek(k); return (t.t === 'kw' && ['unsigned', 'signed', 'int', 'short', 'long', 'char', 'void', 'bool', '_Bool', 'const', 'static'].includes(t.v)) || (t.t === 'id' && FIXED[t.v]); };
  function type() {
    let w = 32, s = true, void_ = false; let any = false;
    for (;;) {
      const t = peek();
      if (t.v === 'const' || t.v === 'static') { i++; continue; }
      if (t.t === 'id' && FIXED[t.v]) { [w, s] = FIXED[t.v]; i++; any = true; continue; }
      if (t.t !== 'kw') break;
      if (t.v === 'unsigned') { s = false; i++; any = true; } else if (t.v === 'signed') { s = true; i++; any = true; } else if (t.v === 'int') { i++; any = true; } else if (t.v === 'short') { w = 16; i++; any = true; } else if (t.v === 'char') { w = 8; i++; any = true; } else if (t.v === 'long') { w = at('long', 1) ? 64 : 32; i++; if (at('long')) i++; any = true; } else if (t.v === 'void') { void_ = true; i++; any = true; } else if (t.v === 'bool' || t.v === '_Bool') { w = 1; s = false; i++; any = true; } else break;
    }
    if (!any) fail('a type'); if (at('*')) fail(msg('chip.say.verify.hls.a_type_without_a_pointer_pointers'));
    return { w, s, void: void_ };
  }
  const BIN = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '<=', '>', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  function primary() {
    const t = peek();
    if (t.t === 'num') { i++; return { k: 'num', v: t.v, unsigned: t.unsigned, long: t.long }; }
    if (at('(')) { if (isType(1)) { i++; const ty = type(); expect(')'); return { k: 'cast', ty, e: unary() }; } i++; const e = expr(); expect(')'); return e; }
    if (t.t === 'id') { i++; if (at('(')) { i++; const args = []; if (!at(')')) do args.push(expr()); while (accept(',')); expect(')'); return { k: 'call', name: t.v, args, line: t.line }; } let e = { k: 'var', name: t.v, line: t.line }; while (at('[')) { i++; const ix = expr(); expect(']'); e = { k: 'index', base: e, i: ix }; } return e; }
    return fail(msg('chip.say.verify.hls.an_expression'));
  }
  function unary() { const t = peek(); if (t.t === 'op' && ['-', '~', '!', '+'].includes(t.v)) { i++; return { k: 'un', op: t.v, a: unary() }; } return primary(); }
  function bin(l) { if (l >= BIN.length) return unary(); let a = bin(l + 1); while (peek().t === 'op' && BIN[l].includes(peek().v)) { const op = peek().v; i++; a = { k: 'bin', op, a, b: bin(l + 1) }; } return a; }
  function expr() { const c = bin(0); if (accept('?')) { const a = expr(); expect(':'); return { k: 'cond', c, a, b: expr() }; } return c; }
  function lvalue() { const t = peek(); if (t.t !== 'id') fail('a variable'); i++; let e = { k: 'var', name: t.v, line: t.line }; while (at('[')) { i++; const ix = expr(); expect(']'); e = { k: 'index', base: e, i: ix }; } return e; }
  function simple() {
    const t = peek(), lv = lvalue();
    if (at('++') || at('--')) { const op = peek().v === '++' ? '+' : '-'; i++; return { k: 'asg', lhs: lv, rhs: { k: 'bin', op, a: lv, b: { k: 'num', v: 1n } }, line: t.line }; }
    const o = peek().v; if (!['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(o)) fail(msg('chip.say.verify.hls.an_assignment')); i++;
    let rhs = expr(); if (o !== '=') rhs = { k: 'bin', op: o.slice(0, -1), a: lv, b: rhs }; return { k: 'asg', lhs: lv, rhs, line: t.line };
  }
  function statement() {
    const t = peek();
    if (at('{')) { i++; const body = []; while (!at('}')) { if (peek().t === 'eof') fail('}'); body.push(statement()); } i++; return { k: 'block', body }; }
    if (at('if')) { i++; expect('('); const c = expr(); expect(')'); const a = statement(); let b = null; if (accept('else')) b = statement(); return { k: 'if', c, a, b }; }
    if (at('for')) { i++; expect('('); const init = isType() ? decl(false) : simple(); expect(';'); const cond = expr(); expect(';'); const step = simple(); expect(')'); return { k: 'for', init, cond, step, body: statement(), line: t.line }; }
    if (at('return')) { i++; let e = null; if (!at(';')) e = expr(); expect(';'); return { k: 'return', e, line: t.line }; }
    if (t.t === 'kw' && ['while', 'do', 'switch', 'break', 'continue', 'goto', 'struct', 'typedef'].includes(t.v)) throw Object.assign(new Error(msg('chip.say.verify.hls.word_is_not_read_line', { word: t.v, line: t.line })), { code: 'c.unsupported', line: t.line });
    if (isType()) { const d = decl(true); return d; }
    if (accept(';')) return { k: 'block', body: [] };
    const s = simple(); expect(';'); return s;
  }
  function decl(semi) {
    const ty = type(), items = [];
    do {
      const nt = peek(); if (nt.t !== 'id') fail('a name'); i++; let n = null;
      if (accept('[')) { const e = expr(); expect(']'); n = e; }
      let init = null; if (accept('=')) { if (accept('{')) { init = []; if (!at('}')) do init.push(expr()); while (accept(',')); expect('}'); } else init = expr(); }
      items.push({ name: nt.v, size: n, init, line: nt.line });
    } while (accept(','));
    if (semi) expect(';');
    return { k: 'decl', ty, items };
  }
  const functions = new Map();
  try {
    while (peek().t !== 'eof') {
      const ret = type(); const nt = peek(); if (nt.t !== 'id') fail(msg('chip.say.verify.hls.a_function_name')); i++; expect('('); const params = [];
      if (!at(')') && !(at('void') && at(')', 1))) do { const ty = type(); const p = peek(); if (p.t !== 'id') fail(msg('chip.say.verify.hls.a_parameter_name')); i++; if (at('[')) fail(msg('chip.say.verify.hls.a_scalar_parameter_array_parameters_are')); params.push({ name: p.v, ty }); } while (accept(',')); else if (at('void')) i++;
      expect(')'); expect('{'); const body = []; while (!at('}')) { if (peek().t === 'eof') fail('}'); body.push(statement()); } i++;
      functions.set(nt.v, { name: nt.v, ret, params, body });
    }
  } catch (e) { if (e.code && e.code.startsWith('c.')) problems.push(P(e.code, e.message, 'error', e.line)); else throw e; }
  return { functions, problems };
}

// ------------------------------------------------------------------ typing and integer arithmetic (shared by the interpreter and the graph)
const wrap = (v, w, s) => (s ? BigInt.asIntN(w, v) : BigInt.asUintN(w, v));
const promote = (t) => (t.w < 32 ? { w: 32, s: true } : { w: t.w, s: t.s });
function usual(a, b) {
  a = promote(a); b = promote(b);
  if (a.w === b.w) return { w: a.w, s: a.s && b.s };
  return a.w > b.w ? { w: a.w, s: a.s } : { w: b.w, s: b.s };
}
function litType(e) { let w = 32, s = !e.unsigned; if (e.long || e.v > 0x7fffffffn || e.v < -0x80000000n) { w = 64; } if (e.v > 0xffffffffn && !e.long) { w = 64; } if (!e.unsigned && e.v > 0x7fffffffn && e.v <= 0xffffffffn) { s = false; w = 32; } return { w, s }; }

// ------------------------------------------------------------------ interpreter (the reference)
export function runC(program, name, args) {
  const fn = program.functions.get(name); if (!fn) throw new Error(msg('chip.say.verify.hls.no_function', { name }));
  const call = (f, argv, depth) => {
    if (depth > 32) throw new Error('recursion');
    const env = new Map(); f.params.forEach((p, i) => env.set(p.name, { ty: p.ty, v: wrap(BigInt(argv[i]), p.ty.w, p.ty.s) }));
    let ret = null;
    const val = (e) => {
      switch (e.k) {
        case 'num': { const t = litType(e); return { v: wrap(e.v, t.w, t.s), ...t }; }
        case 'var': { const x = env.get(e.name); if (!x) throw new Error('undeclared ' + e.name); if (x.arr) throw new Error(msg('chip.say.verify.hls.array_without_index')); return { v: x.v, ...x.ty }; }
        case 'index': { const x = env.get(e.base.name), ix = Number(val(e.i).v); if (ix < 0 || ix >= x.arr.length) throw new Error(msg('chip.say.verify.hls.index_out_of_range')); return { v: x.arr[ix], ...x.ty }; }
        case 'cast': { const a = val(e.e); return { v: wrap(a.v, e.ty.w, e.ty.s), w: e.ty.w, s: e.ty.s }; }
        case 'un': { const a = val(e.a); if (e.op === '!') return { v: a.v === 0n ? 1n : 0n, w: 32, s: true }; const t = promote(a), x = wrap(a.v, t.w, t.s); return { v: wrap(e.op === '-' ? -x : e.op === '~' ? ~x : x, t.w, t.s), ...t }; }
        case 'cond': { const c = val(e.c); const a = val(e.a), b = val(e.b), t = usual(a, b); const x = c.v !== 0n ? a : b; return { v: wrap(x.v, t.w, t.s), ...t }; }
        case 'call': { const g = program.functions.get(e.name); if (!g) throw new Error(msg('chip.say.verify.hls.unknown_function', { name: e.name })); return call(g, e.args.map((a) => val(a).v), depth + 1); }
        case 'bin': {
          const op = e.op;
          if (op === '&&') { return { v: val(e.a).v !== 0n && val(e.b).v !== 0n ? 1n : 0n, w: 32, s: true }; } if (op === '||') { return { v: val(e.a).v !== 0n || val(e.b).v !== 0n ? 1n : 0n, w: 32, s: true }; }
          const a = val(e.a), b = val(e.b);
          if (op === '<<' || op === '>>') { const t = promote(a), x = wrap(a.v, t.w, t.s), n = Number(wrap(b.v, 32, false)); const r = n >= t.w ? (op === '>>' && t.s && x < 0n ? -1n : 0n) : op === '<<' ? x << BigInt(n) : x >> BigInt(n); return { v: wrap(r, t.w, t.s), ...t }; }
          const t = usual(a, b), x = wrap(a.v, t.w, t.s), y = wrap(b.v, t.w, t.s);
          if (['==', '!=', '<', '<=', '>', '>='].includes(op)) { const r = op === '==' ? x === y : op === '!=' ? x !== y : op === '<' ? x < y : op === '<=' ? x <= y : op === '>' ? x > y : x >= y; return { v: r ? 1n : 0n, w: 32, s: true }; }
          let r; switch (op) { case '+': r = x + y; break; case '-': r = x - y; break; case '*': r = x * y; break; case '/': r = y === 0n ? (1n << BigInt(t.w)) - 1n : x / y; break; case '%': r = y === 0n ? x : x % y; break; case '&': r = x & y; break; case '|': r = x | y; break; default: r = x ^ y; }
          return { v: wrap(r, t.w, t.s), ...t };
        }
        default: throw new Error('expression ' + e.k);
      }
    };
    const store = (lhs, v) => { if (lhs.k === 'var') { const x = env.get(lhs.name); if (!x) throw new Error('undeclared ' + lhs.name); x.v = wrap(v.v, x.ty.w, x.ty.s); } else { const x = env.get(lhs.base.name), ix = Number(val(lhs.i).v); if (ix < 0 || ix >= x.arr.length) throw new Error(msg('chip.say.verify.hls.index_out_of_range')); x.arr[ix] = wrap(v.v, x.ty.w, x.ty.s); } };
    const exec = (s) => {
      if (ret) return;
      switch (s.k) {
        case 'block': for (const x of s.body) exec(x); return;
        case 'decl': for (const d of s.items) { if (d.size) { const n = Number(val(d.size).v); const arr = Array.from({ length: n }, (_, k) => (d.init && d.init[k] ? wrap(val(d.init[k]).v, s.ty.w, s.ty.s) : 0n)); env.set(d.name, { ty: s.ty, arr }); } else env.set(d.name, { ty: s.ty, v: d.init ? wrap(val(d.init).v, s.ty.w, s.ty.s) : 0n }); } return;
        case 'asg': store(s.lhs, val(s.rhs)); return;
        case 'if': if (val(s.c).v !== 0n) exec(s.a); else if (s.b) exec(s.b); return;
        case 'for': { exec(s.init); for (let n = 0; val(s.cond).v !== 0n; n++) { if (n > 100000) throw new Error(msg('chip.say.verify.hls.loop_too_long')); exec(s.body); if (ret) return; exec(s.step); } return; }
        case 'return': ret = s.e ? val(s.e) : { v: 0n }; return;
        default: throw new Error('statement ' + s.k);
      }
    };
    for (const s of f.body) exec(s);
    if (!ret) return { v: 0n, ...f.ret };
    return { v: wrap(ret.v, f.ret.w, f.ret.s), w: f.ret.w, s: f.ret.s };
  };
  const r = call(fn, args, 0); return r.v;
}

// ------------------------------------------------------------------ the operation graph
export function synthesize(program, name, opts = {}) {
  const fn = program.functions.get(name), problems = [];
  if (!fn) throw Object.assign(new Error(msg('chip.say.verify.hls.the_function_is_not_in_the', { name })), { code: 'hls.nofunc' });
  const mode = opts.mode || 'seq', budget = mode === 'comb' ? Infinity : (opts.budget ?? 4), limits = { mul: 1, div: 1, ...(opts.limits || {}) };
  const D = { logic: 0.2, mux: 0.3, add: 1, cmp: 1, mul: 3, div: 6, shift: 0.5, ...(opts.delays || {}) };
  const nodes = []; const node = (op, args, w, s, extra = {}) => { const n = { id: nodes.length, op, args, w, s, ...extra }; nodes.push(n); return n; };
  const konst = (v, w, s) => node('const', [], w, s, { value: wrap(BigInt(v), w, s) });
  const cast = (n, w, s) => { if (n.w === w && n.s === s) return n; if (n.op === 'const') return konst(n.value, w, s); return node('cast', [n], w, s); };
  const isC = (n) => n.op === 'const', cv = (n) => n.value;
  const bool = (n) => (isC(n) ? konst(cv(n) !== 0n ? 1n : 0n, 1, false) : node('ne0', [n], 1, false));
  const mkBin = (op, a, b, w, s) => {
    if (isC(a) && isC(b)) { const x = cv(a), y = cv(b); let r; switch (op) { case '+': r = x + y; break; case '-': r = x - y; break; case '*': r = x * y; break; case '/': r = y === 0n ? -1n : x / y; break; case '%': r = y === 0n ? x : x % y; break; case '&': r = x & y; break; case '|': r = x | y; break; case '^': r = x ^ y; break; case '==': r = x === y ? 1n : 0n; break; case '!=': r = x !== y ? 1n : 0n; break; case '<': r = x < y ? 1n : 0n; break; case '<=': r = x <= y ? 1n : 0n; break; case '>': r = x > y ? 1n : 0n; break; case '>=': r = x >= y ? 1n : 0n; break; default: throw new Error(op); } return konst(r, w, s); }
    return node(op, [a, b], w, s);
  };
  const mux = (c, a, b, w, s) => { if (isC(c)) return cv(c) !== 0n ? cast(a, w, s) : cast(b, w, s); if (a === b) return cast(a, w, s); return node('mux', [bool(c), cast(a, w, s), cast(b, w, s)], w, s); };
  const andb = (a, b) => { if (isC(a)) return cv(a) !== 0n ? b : a; if (isC(b)) return cv(b) !== 0n ? a : b; return node('and1', [a, b], 1, false); };
  const orb = (a, b) => { if (isC(a)) return cv(a) !== 0n ? a : b; if (isC(b)) return cv(b) !== 0n ? b : a; return node('or1', [a, b], 1, false); };
  const notb = (a) => (isC(a) ? konst(cv(a) !== 0n ? 0n : 1n, 1, false) : node('not1', [a], 1, false));
  const TRUE = () => konst(1n, 1, false), FALSE = () => konst(0n, 1, false);

  const inputs = fn.params.map((p) => ({ name: p.name, w: p.ty.w, s: p.ty.s }));
  let depthCalls = 0;
  function evalFunction(f, argNodes, act0) {
    if (++depthCalls > 2000) throw Object.assign(new Error(msg('chip.say.verify.hls.too_many_calls_recursion_is_not')), { code: 'hls.recursion' });
    const env = new Map(); f.params.forEach((p, i) => env.set(p.name, { ty: p.ty, v: cast(argNodes[i], p.ty.w, p.ty.s) }));
    const st = { act: act0, ret: null, retDone: FALSE() };
    const val = (e) => {
      switch (e.k) {
        case 'num': { const t = litType(e); return konst(e.v, t.w, t.s); }
        case 'var': { const x = env.get(e.name); if (!x) throw Object.assign(new Error(msg('chip.say.verify.hls.the_name_is_not_declared_line', { name: e.name, line: e.line })), { code: 'c.undeclared' }); if (x.arr) throw new Error(msg('chip.say.verify.hls.the_array_needs_an_index', { name: e.name })); return x.v; }
        case 'index': {
          const x = env.get(e.base.name), ix = val(e.i);
          if (isC(ix)) { const k = Number(cv(ix)); if (k < 0 || k >= x.arr.length) throw Object.assign(new Error(msg('chip.say.verify.hls.an_index_is_out_of_range', { k, count: x.arr.length })), { code: 'hls.range' }); return x.arr[k]; }
          let out = x.arr[0]; for (let k = 1; k < x.arr.length; k++) out = mux(mkBin('==', cast(ix, 64, true), konst(k, 64, true), 1, false), x.arr[k], out, x.ty.w, x.ty.s); return out;
        }
        case 'cast': return cast(val(e.e), e.ty.w, e.ty.s);
        case 'un': {
          const a = val(e.a); if (e.op === '!') return notb(bool(a));
          const t = promote(a), x = cast(a, t.w, t.s); if (e.op === '+') return x;
          if (isC(x)) return konst(e.op === '-' ? -cv(x) : ~cv(x), t.w, t.s); return node(e.op === '-' ? 'neg' : 'not', [x], t.w, t.s);
        }
        case 'cond': { const c = bool(val(e.c)), a = val(e.a), b = val(e.b), t = usual(a, b); return mux(c, cast(a, t.w, t.s), cast(b, t.w, t.s), t.w, t.s); }
        case 'call': { const g = program.functions.get(e.name); if (!g) throw Object.assign(new Error(msg('chip.say.verify.hls.the_function_is_not_defined', { name: e.name })), { code: 'c.undeclared' }); const r = evalFunction(g, e.args.map(val), TRUE()); return r; }
        case 'bin': {
          const op = e.op;
          if (op === '&&') { const a = bool(val(e.a)), b = bool(val(e.b)); return cast(andb(a, b), 32, true); } if (op === '||') { const a = bool(val(e.a)), b = bool(val(e.b)); return cast(orb(a, b), 32, true); }
          const a = val(e.a), b = val(e.b);
          if (op === '<<' || op === '>>') { const t = promote(a), x = cast(a, t.w, t.s), n = cast(b, 32, false); if (isC(x) && isC(n)) { const k = Number(cv(n)); return konst(k >= t.w ? (op === '>>' && t.s && cv(x) < 0n ? -1n : 0n) : op === '<<' ? cv(x) << BigInt(k) : cv(x) >> BigInt(k), t.w, t.s); } return node(op === '<<' ? 'shl' : 'shr', [x, n], t.w, t.s); }
          const t = usual(a, b), x = cast(a, t.w, t.s), y = cast(b, t.w, t.s);
          if (['==', '!=', '<', '<=', '>', '>='].includes(op)) return cast(mkBin(op, x, y, 1, false), 32, true);
          return mkBin(op, x, y, t.w, t.s);
        }
        default: throw new Error('expression ' + e.k);
      }
    };
    const lvInfo = (lhs) => { const nm = lhs.k === 'var' ? lhs.name : lhs.base.name, x = env.get(nm); if (!x) throw Object.assign(new Error(msg('chip.say.verify.hls.the_name_is_not_declared', { nm })), { code: 'c.undeclared' }); return x; };
    const store = (lhs, v) => {
      const x = lvInfo(lhs), nv = cast(v, x.ty.w, x.ty.s);
      if (lhs.k === 'var') { x.v = mux(st.act, nv, x.v, x.ty.w, x.ty.s); return; }
      const ix = val(lhs.i);
      if (isC(ix)) { const k = Number(cv(ix)); if (k < 0 || k >= x.arr.length) throw Object.assign(new Error(msg('chip.say.verify.hls.an_index_is_out_of_range_2')), { code: 'hls.range' }); x.arr[k] = mux(st.act, nv, x.arr[k], x.ty.w, x.ty.s); return; }
      for (let k = 0; k < x.arr.length; k++) x.arr[k] = mux(andb(st.act, mkBin('==', cast(ix, 64, true), konst(k, 64, true), 1, false)), nv, x.arr[k], x.ty.w, x.ty.s);
    };
    const snapshot = () => ({ vars: [...env].map(([k, x]) => [k, x.arr ? x.arr.slice() : x.v]), act: st.act, ret: st.ret, retDone: st.retDone });
    const restore = (sn) => { for (const [k, v] of sn.vars) { const x = env.get(k); if (!x) continue; if (x.arr) x.arr = v.slice(); else x.v = v; } st.act = sn.act; st.ret = sn.ret; st.retDone = sn.retDone; };
    const exec = (s) => {
      switch (s.k) {
        case 'block': { const declared = []; for (const x of s.body) { exec(x); if (x.k === 'decl') declared.push(...x.items.map((d) => d.name)); } return; }
        case 'decl': for (const d of s.items) {
          if (d.size) { const n = Number(cv(val(d.size))); const arr = Array.from({ length: n }, (_, k) => (d.init && d.init[k] ? cast(val(d.init[k]), s.ty.w, s.ty.s) : konst(0, s.ty.w, s.ty.s))); env.set(d.name, { ty: s.ty, arr }); }
          else env.set(d.name, { ty: s.ty, v: d.init ? cast(val(d.init), s.ty.w, s.ty.s) : konst(0, s.ty.w, s.ty.s) });
        } return;
        case 'asg': store(s.lhs, val(s.rhs)); return;
        case 'if': {
          const c = bool(val(s.c));
          if (isC(c)) { if (cv(c) !== 0n) exec(s.a); else if (s.b) exec(s.b); return; }
          const base = snapshot(), act0 = st.act, entryA = andb(act0, c);
          st.act = entryA; exec(s.a); const afterA = snapshot(), actA = st.act, aRet = actA !== entryA;
          restore(base); const entryB = andb(act0, notb(c)); st.act = entryB; if (s.b) exec(s.b); const actB = st.act, bRet = actB !== entryB;
          // merge: variables take afterA's value where the then-branch ran, else the else-branch value (already in env)
          for (const [k, v] of afterA.vars) { const x = env.get(k); if (!x) continue; if (x.arr) x.arr = x.arr.map((e, j) => mux(c, v[j], e, x.ty.w, x.ty.s)); else x.v = mux(c, v, x.v, x.ty.w, x.ty.s); }
          st.ret = st.ret === afterA.ret ? st.ret : (afterA.ret && st.ret ? mux(c, afterA.ret, st.ret, fn.ret.w, fn.ret.s) : (afterA.ret || st.ret));
          st.act = !aRet && !bRet ? act0 : orb(actA, actB); return;
        }
        case 'for': {
          exec(s.init);
          for (let n = 0; ; n++) {
            const c = bool(val(s.cond)); if (!isC(c)) throw Object.assign(new Error(msg('chip.say.verify.hls.the_bound_of_a_for_loop', { line: s.line })), { code: 'hls.loop' });
            if (cv(c) === 0n) break; if (n > 4096) throw Object.assign(new Error(msg('chip.say.verify.hls.a_for_loop_runs_more_than', { line: s.line })), { code: 'hls.loop' });
            exec(s.body); exec(s.step);
          }
          return;
        }
        case 'return': {
          const v = s.e ? cast(val(s.e), f.ret.w, f.ret.s) : konst(0, f.ret.w, f.ret.s);
          st.ret = st.ret ? mux(st.act, v, st.ret, f.ret.w, f.ret.s) : mux(st.act, v, konst(0, f.ret.w, f.ret.s), f.ret.w, f.ret.s); st.act = FALSE(); return;
        }
        default: throw new Error('statement ' + s.k);
      }
    };
    for (const s of f.body) exec(s);
    return st.ret || konst(0, f.ret.w, f.ret.s);
  }
  const inNodes = inputs.map((p, i) => node('input', [], p.w, p.s, { name: p.name }));
  let result = evalFunction(fn, inNodes, TRUE());
  const out = { w: fn.ret.w, s: fn.ret.s }; result = cast(result, out.w, out.s);
  const resultNode = result;

  // ---- live nodes (reachable from the result), in creation order (arguments always come first)
  const live = new Set(); const stack = [resultNode.id]; while (stack.length) { const id = stack.pop(); if (live.has(id)) continue; live.add(id); for (const a of nodes[id].args) stack.push(a.id); }
  const ops = nodes.filter((n) => live.has(n.id) && n.op !== 'const' && n.op !== 'input');
  const klass = (n) => (n.op === '*' ? 'mul' : n.op === '/' || n.op === '%' ? 'div' : ['+', '-', '==', '!=', '<', '<=', '>', '>=', 'neg'].includes(n.op) ? (['+', '-', 'neg'].includes(n.op) ? 'add' : 'cmp') : n.op === 'mux' ? 'mux' : n.op === 'shl' || n.op === 'shr' ? 'shift' : 'logic');
  const delayOf = (n) => (['const', 'input', 'cast'].includes(n.op) ? 0 : D[klass(n)] * (['add', 'cmp'].includes(klass(n)) ? Math.max(1, Math.log2(Math.max(2, n.args[0] ? n.args[0].w : n.w)) / 3) : 1));

  // ---- schedule
  // sched: { cycle: the cycle the operation starts in, span: cycles it holds, long: operands come from registers and it runs in `span` cycles }
  // a chained operation produces its value (a wire) in its own cycle; a long one in cycle + span - 1. finish = when a consumer may read it.
  const sched = new Map(), usage = new Map(), finish = new Map();
  for (const n of nodes) if (n.op === 'const') finish.set(n.id, { cycle: 1, t: 0, ready0: true }); else if (n.op === 'input') finish.set(n.id, { cycle: 1, t: 0, input: true });
  const useAt = (c) => usage.get(c) || usage.set(c, { mul: 0, div: 0 }).get(c);
  for (const n of nodes) {
    if (!live.has(n.id) || ['const', 'input'].includes(n.op)) continue;
    const d = delayOf(n), cls = klass(n), long = mode === 'seq' && d > budget, span = long ? Math.ceil(d / budget) : 1;
    let c = 1, t = 0;
    for (const a of n.args) { const f = finish.get(a.id); if (!f || f.ready0) continue; const startC = long ? (f.t === 0 ? f.cycle : f.cycle + 1) : f.cycle, startT = long ? 0 : f.t; if (startC > c || (startC === c && startT > t)) { c = startC; t = startT; } }
    for (;;) {
      if (!long && t > 0 && t + d > budget + 1e-9) { c++; t = 0; continue; }
      if (cls === 'mul' || cls === 'div') { let free = true; for (let k = 0; k < span; k++) if (useAt(c + k)[cls] >= limits[cls]) { free = false; break; } if (!free) { c++; t = 0; continue; } for (let k = 0; k < span; k++) useAt(c + k)[cls]++; }
      break;
    }
    if (long) { sched.set(n.id, { cycle: c, span, long: true }); finish.set(n.id, { cycle: c + span, t: 0 }); }
    else { sched.set(n.id, { cycle: c, span: 1, long: false }); finish.set(n.id, { cycle: c, t: t + d }); }
  }
  const producedAt = (n) => { const s = sched.get(n.id); return s ? (s.long ? s.cycle + s.span - 1 : s.cycle) : 1; };
  const L = mode === 'comb' ? 1 : Math.max(1, ...nodes.filter((n) => sched.has(n.id)).map(producedAt));

  // ---- binding of multipliers and dividers: units by (class, width, signedness)
  const units = []; const unitOf = new Map();
  const byClass = (cls) => ops.filter((n) => live.has(n.id) && klass(n) === cls && ['*', '/', '%'].includes(n.op));
  if (mode === 'seq') for (const cls of ['mul', 'div']) {
    const groups = new Map(); for (const n of byClass(cls)) { const key = n.args[0].w + (n.args[0].s ? 's' : 'u') + '_' + (cls === 'div' ? (n.op === '/' ? 'd' : 'm') : 'x'); (groups.get(key) || groups.set(key, []).get(key)).push(n); }
    for (const [key, list] of groups) {
      const busy = []; // unit → set of cycles
      for (const n of list.sort((a, b) => sched.get(a.id).cycle - sched.get(b.id).cycle)) {
        const s = sched.get(n.id); let u = busy.findIndex((cs) => { for (let k = 0; k < s.span; k++) if (cs.has(s.cycle + k)) return false; return true; });
        if (u < 0) { busy.push(new Set()); u = busy.length - 1; units.push({ cls, key, idx: u, w: n.args[0].w, s: n.args[0].s, op: n.op, ops: [], name: (cls + '_' + key + '_' + u).replace(/[^A-Za-z0-9_]/g, '') }); }
        for (let k = 0; k < s.span; k++) busy[u].add(s.cycle + k); const un = units.find((x) => x.key === key && x.cls === cls && x.idx === u); un.ops.push(n.id); unitOf.set(n.id, un);
      }
    }
  }

  // ---- emit Verilog
  const mod = opts.module || name, sg = (n) => (n.s ? 'signed ' : ''), rng = (w) => (w > 1 ? '[' + (w - 1) + ':0] ' : '');
  const W_ = (n) => 'n' + n.id, R_ = (n) => 'r' + n.id;
  // which nodes need a register: used in a later cycle than they are finished/available
  const needReg = new Set();
  const refAt = (a, cycle) => {            // expression for node a as read in `cycle`
    if (a.op === 'const') return a.w + "'" + (a.s ? 's' : '') + 'd' + (cv(a) < 0n ? '0 - ' + (-cv(a)) : cv(a));
    if (a.op === 'input') return mode === 'comb' ? a.name : 'in_' + a.name;
    if (mode === 'comb') return W_(a);
    if (cycle > producedAt(a)) { needReg.add(a.id); return R_(a); }
    return W_(a);
  };
  const lines = [];
  const decl = [];
  const unitInputs = (u) => { // operand multiplexers
    const a = [], b = []; for (const id of u.ops) { const n = nodes[id], c = sched.get(id).cycle; a.push([c, n.args[0]]); b.push([c, n.args[1]]); } return { a, b };
  };
  const expr = (n, cycle) => {
    const A = (i) => '(' + refAt(n.args[i], cycle) + ')';
    switch (n.op) {
      case 'cast': { const a = n.args[0]; return n.w < a.w ? A(0) + '[' + (n.w - 1) + ':0]' : (a.s ? '$signed(' + A(0) + ')' : A(0)); }
      case 'not': return '~' + A(0); case 'neg': return '-' + A(0); case 'not1': return '~' + A(0); case 'and1': return A(0) + ' & ' + A(1); case 'or1': return A(0) + ' | ' + A(1);
      case 'ne0': return '(' + A(0) + ' != 0)';
      case 'mux': return A(0) + ' ? ' + A(1) + ' : ' + A(2);
      case 'shl': return A(0) + ' << ' + A(1); case 'shr': return n.s ? A(0) + ' >>> ' + A(1) : A(0) + ' >> ' + A(1);
      case '/': case '%': { const u = unitOf.get(n.id); if (u) return u.name + (n.op === '/' ? '_q' : '_r'); return 'div_by_zero_safe(' + A(0) + ', ' + A(1) + ')'; }
      case '*': { const u = unitOf.get(n.id); if (u) return u.name + '_p'; return A(0) + ' * ' + A(1); }
      default: return A(0) + ' ' + n.op + ' ' + A(1);
    }
  };
  // node declarations
  const body = [];
  for (const n of nodes) {
    if (!live.has(n.id) || ['const', 'input'].includes(n.op)) continue;
    const s = sched.get(n.id); const c = s.cycle;
    if (['/', '%'].includes(n.op) && !unitOf.get(n.id)) {
      // combinational divide with the stated convention for zero
      body.push('  wire ' + sg(n) + rng(n.w) + W_(n) + ' = (' + refAt(n.args[1], c) + ' == 0) ? ' + (n.op === '/' ? (n.s ? '$signed(' : '(') + "{" + n.w + "{1'b1}})" : refAt(n.args[0], c)) + ' : (' + refAt(n.args[0], c) + (n.op === '/' ? ' / ' : ' % ') + refAt(n.args[1], c) + ');');
      continue;
    }
    if (unitOf.get(n.id)) { body.push('  wire ' + sg(n) + rng(n.w) + W_(n) + ' = ' + (n.op === '*' ? unitOf.get(n.id).name + '_p' : n.op === '/' ? unitOf.get(n.id).name + '_q' : unitOf.get(n.id).name + '_r') + ';'); continue; }
    if (n.op === 'cast' && n.args[0].op === 'const') { body.push('  wire ' + sg(n) + rng(n.w) + W_(n) + ' = ' + refAt(n.args[0], c) + ';'); continue; }
    body.push('  wire ' + sg(n) + rng(n.w) + W_(n) + ' = ' + expr(n, c) + ';');
  }
  // shared units: operands come from registers (or inputs, constants) in each cycle the unit is busy
  const unitText = [];
  for (const u of units) {
    const term = (idx) => u.ops.map((id) => { const n = nodes[id], sc = sched.get(id), cyc = Array.from({ length: sc.span }, (_, j) => 'state == ' + (sc.cycle + j)).join(' || '); return '((' + cyc + ') ? ' + refAt(n.args[idx], sc.cycle) + ' : ' + u.w + "'d0)"; }).join(' | ');
    unitText.push('  wire ' + (u.s ? 'signed ' : '') + rng(u.w) + u.name + '_a = ' + term(0) + ';');
    unitText.push('  wire ' + (u.s ? 'signed ' : '') + rng(u.w) + u.name + '_b = ' + term(1) + ';');
    if (u.cls === 'mul') unitText.push('  wire ' + (u.s ? 'signed ' : '') + rng(u.w) + u.name + '_p = ' + u.name + '_a * ' + u.name + '_b;');
    else { unitText.push('  wire ' + (u.s ? 'signed ' : '') + rng(u.w) + u.name + '_q = (' + u.name + "_b == 0) ? " + (u.s ? '$signed(' : '(') + "{" + u.w + "{1'b1}}) : (" + u.name + '_a / ' + u.name + '_b);'); unitText.push('  wire ' + (u.s ? 'signed ' : '') + rng(u.w) + u.name + '_r = (' + u.name + '_b == 0) ? ' + u.name + '_a : (' + u.name + '_a % ' + u.name + '_b);'); }
  }
  // results of units are registered in the cycle they finish (multi-cycle ones are read from registers the cycle after)
  let verilog;
  const header = '// Generated by CadCraft Chip design (high-level synthesis, first form) from the C function ' + name + '.\n// Delays are abstract units (adder = 1); not a technology\'s. Registers: see the comments.\n';
  if (mode === 'comb') {
    const portsIn = inputs.map((p) => '  input ' + sg(p) + rng(p.w) + p.name);
    verilog = header + 'module ' + mod + ' (\n' + portsIn.join(',\n') + ',\n  output ' + sg(out) + rng(out.w) + 'result\n);\n' + body.join('\n') + '\n  assign result = ' + (resultNode.op === 'const' ? refAt(resultNode, 1) : resultNode.op === 'input' ? resultNode.name : W_(resultNode)) + ';\nendmodule\n';
  } else {
    // register declarations: after the body is built, needReg is filled; build the clocked part now
    const resExpr = resultNode.op === 'const' ? refAt(resultNode, 1) : resultNode.op === 'input' ? 'in_' + resultNode.name : refAt(resultNode, L);
    const regs = new Map(); // id → the cycle that loads it
    for (const id of needReg) regs.set(id, producedAt(nodes[id]));
    // second pass: the clocked part may need registers for the result too
    const resultReady = resultNode.op === 'const' ? null : resultNode;
    const clocked = []; for (let c = 1; c <= L; c++) { const stmts = []; for (const [id, lc] of regs) if (lc === c) stmts.push('        ' + R_(nodes[id]) + ' <= ' + W_(nodes[id]) + ';'); clocked.push({ c, stmts }); }
    // the result register is loaded in the last cycle
    const regDecl = [...regs.keys()].map((id) => '  reg ' + sg(nodes[id]) + rng(nodes[id].w) + R_(nodes[id]) + ';');
    const inRegs = inputs.map((p) => '  reg ' + sg(p) + rng(p.w) + 'in_' + p.name + ';');
    const sb = Math.max(1, Math.ceil(Math.log2(L + 2)));
    const portsIn = inputs.map((p) => '  input ' + sg(p) + rng(p.w) + p.name);
    // the clocked statements of each cycle also include loading the result register in cycle L
    verilog = header + 'module ' + mod + ' (\n  input clk,\n  input rst,\n  input start,\n' + portsIn.join(',\n') + (portsIn.length ? ',' : '') + '\n  output reg done,\n  output reg ' + sg(out) + rng(out.w) + 'result\n);\n' +   // i18n-ignore: generated Verilog text
      '  reg [' + (sb - 1) + ':0] state;\n' + inRegs.join('\n') + '\n' + regDecl.join('\n') + '\n' + body.join('\n').replace(/^/, '') + '\n' + unitText.join('\n') + '\n' +
      '  always @(posedge clk) begin\n    if (rst) begin\n      state <= 0; done <= 0; result <= 0;\n    end else begin\n      done <= 0;\n      case (state)\n        0: if (start) begin\n' + inputs.map((p) => '          in_' + p.name + ' <= ' + p.name + ';').join('\n') + '\n          state <= 1;\n        end\n' +
      clocked.map(({ c, stmts }) => '        ' + c + ': begin\n' + stmts.join('\n') + (c === L ? '\n          result <= ' + resExpr + ';\n          done <= 1;\n          state <= 0;' : '\n          state <= ' + (c + 1) + ';') + '\n        end').join('\n') + '\n        default: state <= 0;\n      endcase\n    end\n  end\nendmodule\n';
  }
  // schedule table and report
  const table = []; for (let c = 1; c <= L; c++) table.push({ cycle: c, ops: nodes.filter((n) => sched.get(n.id) && sched.get(n.id).cycle <= c && producedAt(n) >= c).map((n) => (n.op === 'mux' ? 'mux' : n.op) + ' (' + n.w + ')') });
  const regBits = mode === 'comb' ? 0 : [...new Set(needReg)].reduce((m, id) => m + nodes[id].w, 0) + inputs.reduce((m, p) => m + p.w, 0) + out.w;
  const counts = {}; for (const n of ops) counts[klass(n)] = (counts[klass(n)] || 0) + 1;
  return { verilog, mode, latency: mode === 'comb' ? 0 : L + 1, cycles: L, schedule: table, units: { mul: units.filter((u) => u.cls === 'mul').length, div: units.filter((u) => u.cls === 'div').length }, regBits, ops: counts, opCount: ops.length, inputs, output: { name: 'result', ...out }, module: mod, problems,
    report: ['Function ' + name + ': ' + ops.length + ' operations (' + Object.entries(counts).map(([k, v]) => v + ' ' + k).join(', ') + ')', mode === 'comb' ? msg('chip.say.verify.hls.combinational_no_clock_no_registers') : msg('chip.say.verify.hls.scheduled_in_cycles_of_a_unit', { L, budget, value: L + 1 }), msg('chip.say.verify.hls.multipliers_limit_dividers_limit_register_bits', { count: units.filter((u) => u.cls === 'mul').length, mul: limits.mul, count2: units.filter((u) => u.cls === 'div').length, div: limits.div, regBits })].join('\n') };
}
