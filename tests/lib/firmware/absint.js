/* SPDX-License-Identifier: Apache-2.0 */
/**
 * absint.js — a proof that a small subset of C has no run-time errors, by abstract interpretation (0.12 EC.17.2; DOM-free).
 *
 * Method (textbook, Cousot and Cousot 1977, "Abstract interpretation: a unified lattice model for static analysis of programs"): every
 * integer variable holds an INTERVAL [lo, hi] of the values it can have; the program is run on intervals instead of numbers; at a loop
 * the head state is widened (to the next constant that appears in the program, then to the type's own limit) until it stops changing,
 * then narrowed twice; a condition cuts the intervals of the variables it compares. Every integer type's range is its own
 * (C99 § 6.2.5, § 6.3.1.8 usual arithmetic conversions, § 6.3.1.1 promotions); bounds are BigInt, so 64-bit types are exact.
 *
 * What it proves, operation by operation (each one is counted):
 *   div_zero   a divisor that can be zero (/, %, /=, %=)
 *   overflow   signed + - * unary - ++ -- / (type minimum divided by -1) << whose result leaves the type (C99 § 6.5 p5: undefined behavior)
 *   shift      a shift count outside 0 .. width-1 of the promoted left operand, or a left shift of a negative value (C99 § 6.5.7)
 *   bounds     an array index outside 0 .. size-1 (C99 § 6.5.2.1, § J.2), including a call that passes an array shorter than the one declared
 * Each check ends as `safe` (proved for every value the intervals allow), `possible` (the intervals allow a failing value: this can be a
 * real error or a loss of precision), or `definite` (every value the intervals allow fails).
 *
 * The subset, and what the proof does NOT cover (the panel shows `assumptions` and `notes` with every result; no alarm is NOT a proof for
 * code outside the subset):
 *  - integer and character scalars, arrays of them (one summary interval per array, any index), `if`/`while`/`do`/`for`/`switch`/`break`/
 *    `continue`/`return`, calls to functions in the files (inlined with the call's own intervals, up to depth 8; recursion is not followed).
 *  - float and double are not tracked (values unknown). Pointers are not tracked, except that an array passed as an argument is seen
 *    through the callee's pointer or array parameter. Structure and union members are not tracked: a read gives the full range of int and
 *    a store through a pointer forgets every variable whose address is taken. `goto` and inline assembly end the analysis of that function.
 *  - Globals are one range each for the whole program (every value ever stored, found by repeating the runs until it stops changing).
 *    Interrupts and threads are not modelled. A `volatile` object can hold any value of its type at any read.
 *  - A function that is not in the files is assumed to change nothing except the arrays handed to it.
 *  - Narrowing a value to a smaller type wraps modulo 2^width (the usual two's complement behavior; C99 calls it implementation-defined).
 *  - `char` is signed unless `charSigned: false`. Widths: ILP32 by default (`model: 'lp64'` for 64-bit long and pointers).
 *
 *   proveNoRuntimeErrors(files, { defines, model, charSigned, entries, ranges, budget }) → {
 *     functions  [{ name, file, line, entry, status: 'proved' | 'alarms' | 'partial' | 'notrun', checks, safe, possible, definite, notes }]
 *     alarms     [{ kind, status: 'possible' | 'definite', file, line, fn, detail }]
 *     notes      [{ what, arg, fn, file, line }]  what was passed over: `what` is a code (pointer, member, lvalue, size, sizeof, unknown_name, construct, statement, asm, indirect,
 *                                                  external_fn, recursion, param_size, not_analysed, budget), `arg` a name or word that goes with it
 *     counts     { functions, entries, checks, safe, possible, definite, byKind }
 *     assumptions [string keys]   problems [{ code, file, line, vars }]
 *   }
 *   ranges: { fnName: { param: [lo, hi] } } narrows an entry function's parameters; entries: names to start from (default: every function
 *   that is not static, plus static ones nobody calls).
 */
import { tokenize, intValue, charValue } from './ctoken.js';
import { preprocess } from './cpp.js';
import { parse, walk, bare } from './cparse.js';
import { msg } from './messages.js';

const MODELS = { ilp32: { short: 16, int: 32, long: 32, llong: 64, ptr: 32 }, lp64: { short: 16, int: 32, long: 64, llong: 64, ptr: 64 } };
const ORDER = { safe: 0, possible: 1, definite: 2 };
const CMP = new Set(['<', '<=', '>', '>=', '==', '!=']);
const hasEffect = (n) => { let r = false; walk(n, (x) => { if (x.t === 'assign' || x.t === 'call' || ((x.t === 'un' || x.t === 'post') && (x.op === '++' || x.op === '--'))) r = true; }); return r; };
const bigMin = (a, b) => (a < b ? a : b), bigMax = (a, b) => (a > b ? a : b);
const sgn = (a) => (a < 0n ? -1n : a > 0n ? 1n : 0n);
class Unsupported extends Error {}
class Budget extends Error {}

export function proveNoRuntimeErrors(files, opts = {}) {
  const M = MODELS[opts.model] || MODELS.ilp32, charSigned = opts.charSigned !== false;
  let budget = opts.budget || 4_000_000;
  // ------------------------------------------------------------------------------------------------ integer types
  const tyCache = new Map();
  const mkTy = (bits, signed, bool = false) => {
    const k = bits + (signed ? 's' : 'u') + (bool ? 'b' : ''); if (tyCache.has(k)) return tyCache.get(k);
    const b = BigInt(bits), t = { bits, signed, bool, min: signed ? -(1n << (b - 1n)) : 0n, max: signed ? (1n << (b - 1n)) - 1n : (1n << b) - 1n, size: 1n << b };
    tyCache.set(k, t); return t;
  };
  const INT = mkTy(M.int, true), FLOAT = { float: true };
  const TOP = () => ({ t: INT, lo: INT.min, hi: INT.max, unk: true });   // unk: the value is not known at all; a check made on it is never reported as safe
  let UNK = false;
  const OPAQUE = { t: null };
  const isInt = (v) => v.t && !v.t.float;
  const promote = (t) => (t.bool || t.bits < M.int ? INT : t);
  const common = (a, b) => {
    a = promote(a); b = promote(b);
    if (a === b) return a;
    if (a.signed === b.signed) return a.bits >= b.bits ? a : b;
    const u = a.signed ? b : a, s = a.signed ? a : b;
    return s.bits > u.bits ? s : u;
  };
  const wrapTo = (t, lo, hi) => {
    if (t.bool) { if (lo === 0n && hi === 0n) return [0n, 0n]; if (lo > 0n || hi < 0n) return [1n, 1n]; return [0n, 1n]; }
    if (lo >= t.min && hi <= t.max) return [lo, hi];
    if (hi - lo >= t.size) return [t.min, t.max];
    const mod = (x) => { const r = (x - t.min) % t.size; return (r < 0n ? r + t.size : r) + t.min; };
    const l = mod(lo), h = l + (hi - lo);
    return h > t.max ? [t.min, t.max] : [l, h];
  };
  const conv = (v, t) => {
    if (!t) return OPAQUE;
    if (t.float) return { t: FLOAT };
    if (!isInt(v)) return { t, lo: t.bool ? 0n : t.min, hi: t.max, unk: true };
    const [lo, hi] = wrapTo(t, v.lo, v.hi); return v.unk ? { t, lo, hi, unk: true } : { t, lo, hi };
  };
  const top = (t) => ({ t, lo: t.bool ? 0n : t.min, hi: t.max });
  const SPEC = { int8_t: [8, true], uint8_t: [8, false], int16_t: [16, true], uint16_t: [16, false], int32_t: [32, true], uint32_t: [32, false], int64_t: [64, true], uint64_t: [64, false],
    int_least8_t: [8, true], uint_least8_t: [8, false], int_least16_t: [16, true], uint_least16_t: [16, false], int_least32_t: [32, true], uint_least32_t: [32, false], int_least64_t: [64, true], uint_least64_t: [64, false],
    int_fast8_t: [8, true], uint_fast8_t: [8, false], int_fast16_t: [16, true], uint_fast16_t: [16, false], int_fast32_t: [32, true], uint_fast32_t: [32, false], int_fast64_t: [64, true], uint_fast64_t: [64, false],
    intmax_t: [64, true], uintmax_t: [64, false], intptr_t: [M.ptr, true], uintptr_t: [M.ptr, false], size_t: [M.ptr, false], ssize_t: [M.ptr, true], ptrdiff_t: [M.ptr, true], wchar_t: [32, true], sig_atomic_t: [32, true] };
  const typedefs = new Map();
  /** words of a declaration → an integer type, FLOAT, or null (a structure, union, void or anything not tracked). */
  function typeOfWords(words, depth = 0) {
    if (!words || !words.length) return INT;
    let un = false, sg = false, ch = false, sh = false, longs = 0, fl = false, bool = false, other = false, name = null;
    for (const w of words) {
      if (w === 'unsigned') un = true; else if (w === 'signed' || w === '__signed__' || w === '__signed') sg = true; else if (w === 'char') ch = true; else if (w === 'short') sh = true;
      else if (w === 'long') longs++; else if (w === 'int') { /* default */ } else if (w === 'float' || w === 'double') fl = true; else if (w === '_Bool') bool = true;
      else if (w === 'enum') { /* an int */ } else if (w === 'void' || w === 'struct' || w === 'union' || w === 'typeof' || w === '_Complex' || w === '_Imaginary' || w === '__int128') other = true;
      else name = w;
    }
    if (name) {
      if (name === 'bool') return mkTy(8, false, true);
      if (SPEC[name]) return mkTy(SPEC[name][0], SPEC[name][1]);
      if (typedefs.has(name) && depth < 8) { const td = typedefs.get(name); return td.ptr || td.dims.length ? null : typeOfWords(td.words, depth + 1); }
      return null;
    }
    if (other) return null;
    if (fl) return FLOAT;
    if (bool) return mkTy(8, false, true);
    if (ch) return mkTy(8, un ? false : !sg ? charSigned : true);
    if (sh) return mkTy(M.short, !un);
    if (longs >= 2) return mkTy(M.llong, !un);
    if (longs === 1) return mkTy(M.long, !un);
    return mkTy(M.int, !un);
  }
  const bytesOf = (t) => BigInt(t.bool ? 1 : t.bits / 8);

  // ------------------------------------------------------------------------------------------------ the program: every unit, parsed
  const problems = [], units = [];
  const cache = new Map();
  for (const name of Object.keys(files).filter((n) => /\.c$/i.test(n)).sort()) {
    const pp = preprocess(files, name, { defines: opts.defines || {}, cache });
    const parsed = parse(pp.tokens);
    for (const pr of [...pp.problems, ...parsed.problems]) problems.push(pr);
    units.push(parsed);
  }
  const fns = new Map(), globalDecls = [], enums = new Map(), declIds = new WeakMap(), structs = new Map();
  let declCounter = 0;
  const declId = (n) => { if (!declIds.has(n)) declIds.set(n, ++declCounter); return declIds.get(n); };
  const nodeIds = new WeakMap(); let nodeCounter = 0;
  const nodeId = (n) => { if (!nodeIds.has(n)) nodeIds.set(n, ++nodeCounter); return nodeIds.get(n); };
  const thresholds = new Set([0n, 1n, -1n]);
  const defined = new Set();
  const pendingEnums = [];
  const collectEnum = (decl) => { if (decl.tag && decl.tag.kind === 'enum' && decl.tag.items) pendingEnums.push(decl); };
  const evalEnum = (decl) => {   // run from initGlobals: the evaluator's helpers do not exist yet while the units are scanned
    const tag = decl.tag;
    let next = 0n;
    for (const it of tag.items) {
      if (it.value) { const v = evConstQuiet(it.value); if (v && isInt(v) && v.lo === v.hi) next = v.lo; }
      enums.set(it.name, next); thresholds.add(next); thresholds.add(next + 1n); thresholds.add(next - 1n); next += 1n;
    }
  };
  // the typedef and enum tables first (a unit's types may use each other in file order)
  const evConstQuiet = (n) => { const save = [ST, ENV, REC]; try { ST = newState(); ENV = null; REC = 0; return ev(n); } catch (e) { if (e instanceof Unsupported) return null; throw e; } finally { [ST, ENV, REC] = save; } };
  let ST = null, ENV = null, REC = 0, FR = null;
  const newState = () => ({ m: new Map(), dead: false });
  for (const u of units) {
    for (const ext of u.unit) {
      if (ext.t === 'func') { if (!fns.has(ext.name)) fns.set(ext.name, ext); defined.add(ext.name); walk(ext.body, (n) => { if (n.t === 'decl') { for (const it of n.items) if (n.typedef) typedefs.set(it.name, { words: n.words, ptr: it.ptr, dims: it.dims || [], tag: n.tag }); if (n.tag && n.tag.fields && n.tag.name) structs.set(n.tag.name, n.tag); collectEnum(n); } if (n.t === 'num') { const v = intValue(n.v); if (Number.isFinite(v)) { thresholds.add(BigInt(v)); thresholds.add(BigInt(v) + 1n); thresholds.add(BigInt(v) - 1n); } } }); continue; }
      for (const it of ext.items) if (ext.typedef) typedefs.set(it.name, { words: ext.words, ptr: it.ptr, dims: it.dims || [], tag: ext.tag });
      if (ext.tag && ext.tag.fields && ext.tag.name) structs.set(ext.tag.name, ext.tag);
      collectEnum(ext);
      if (!ext.typedef) globalDecls.push(ext);
      for (const it of ext.items) walk(it.init, (n) => { if (n.t === 'num') { const v = intValue(n.v); if (Number.isFinite(v)) thresholds.add(BigInt(v)); } });
    }
  }
  for (const u of units) for (const ext of u.unit) if (ext.t === 'func') walk(ext.body, (n) => { if (n.t === 'call') { const f = bare(n.fn); if (f && f.t === 'id') defined.add('\0call:' + f.v); } });
  let sortedTh = [...thresholds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  // ------------------------------------------------------------------------------------------------ environments and states
  // binding: { id, ty (int type | FLOAT | null), arr: bool, size (BigInt | null), global, volatile, name }
  const types = new Map();            // id → element type, for widening
  const globalEnv = { vars: new Map(), parent: null };
  const lookup = (name) => { for (let e = ENV; e; e = e.parent) if (e.vars.has(name)) return e.vars.get(name); return globalEnv.vars.get(name) || null; };
  const copyState = (s) => ({ m: new Map(s.m), dead: s.dead });
  const nzOf = (v) => !!v.nz || v.lo > 0n || v.hi < 0n;   // an interval that is known not to hold 0 (`nz`: with 0 cut out of the inside)
  const hull = (a, b) => { const r = { lo: bigMin(a.lo, b.lo), hi: bigMax(a.hi, b.hi) }; if (nzOf(a) && nzOf(b)) r.nz = true; if (a.unk || b.unk) r.unk = true; return r; };
  const joinS = (a, b) => {
    if (a.dead) return b; if (b.dead) return a;
    const m = new Map(a.m);
    for (const [k, v] of b.m) m.set(k, m.has(k) ? hull(m.get(k), v) : v);
    return { m, dead: false };
  };
  const eqS = (a, b) => { if (a.dead !== b.dead) return false; if (a.m.size !== b.m.size) return false; for (const [k, v] of a.m) { const w = b.m.get(k); if (!w || w.lo !== v.lo || w.hi !== v.hi || !!w.nz !== !!v.nz || !!w.unk !== !!v.unk) return false; } return true; };
  const widenIv = (id, o, n) => {
    const t = types.get(id) || INT; let lo = n.lo, hi = n.hi;
    if (n.lo < o.lo) { lo = t.min; for (let i = sortedTh.length - 1; i >= 0; i--) if (sortedTh[i] <= n.lo) { lo = bigMax(sortedTh[i], t.min); break; } }
    if (n.hi > o.hi) { hi = t.max; for (const x of sortedTh) if (x >= n.hi) { hi = bigMin(x, t.max); break; } }
    const r = { lo, hi }; if (nzOf(o) && nzOf(n)) r.nz = true; if (o.unk || n.unk) r.unk = true; return r;
  };
  const widenS = (o, n) => { if (o.dead) return n; if (n.dead) return o; const m = new Map(n.m); for (const [k, v] of n.m) { const w = o.m.get(k); if (w) m.set(k, widenIv(k, w, v)); } return { m, dead: false }; };
  const subsetS = (a, b) => { if (a.dead) return true; if (b.dead) return false; for (const [k, v] of a.m) { const w = b.m.get(k); if (w && (v.lo < w.lo || v.hi > w.hi || (w.nz && !nzOf(v)))) return false; } return true; };

  // ------------------------------------------------------------------------------------------------ results
  const checks = new Map(), notes = new Map();
  let curFn = '', curFile = '';
  const rec = (node, kind, status, detail = '') => {
    if (REC <= 0) return;
    if (UNK && status === 'safe') { status = 'possible'; detail = msg('firmware.say.absint.unknown_value'); }
    const k = kind + '@' + nodeId(node), old = checks.get(k);
    if (!old) checks.set(k, { kind, status, file: node.file || curFile, line: node.line, fn: curFn, detail });
    else if (ORDER[status] > ORDER[old.status]) { old.status = status; old.detail = detail; }
  };
  const note = (what, node, arg = '') => { const k = what + '|' + arg + '|' + curFn; if (!notes.has(k)) notes.set(k, { what, arg, fn: curFn, file: (node && node.file) || curFile, line: node ? node.line : 0 }); };
  function tick() { if (--budget < 0) throw new Budget('budget'); }

  // ------------------------------------------------------------------------------------------------ globals and the entry state
  const ginv = new Map(), ginvNext = new Map();
  const gOut = (b, iv) => { if (b.global) { const o = ginvNext.get(b.id); ginvNext.set(b.id, o ? hull(o, iv) : iv); } };
  const staticInit = [];
  function declareVar(it, decl, scopeEnv, isGlobal, fnName) {
    const td = null; void td;
    const ty = it.ptr ? null : typeOfWords(decl.words);
    const isArr = !!(it.dims && it.dims.length) && !it.ptr;
    const id = (isGlobal ? 'g:' : fnName + ':') + it.name + ':' + (it.line || 0) + ':' + declId(it);
    const b = { id, name: it.name, ty, arr: isArr, size: null, global: isGlobal, volatile: (decl.quals || []).some((q) => /volatile/.test(q)), dims: [], elemTy: ty, words: decl.words, tag: decl.tag, isPtr: !!it.ptr };
    if (isArr) {
      b.dims = it.dims.map((d) => { if (!d) return null; const v = evConstQuiet(d); return v && isInt(v) && v.lo === v.hi && v.lo >= 0n ? v.lo : null; });
      b.size = b.dims[0];
    }
    if (ty && !ty.float) types.set(id, ty);
    scopeEnv.vars.set(it.name, b);
    return b;
  }
  const initOf = (b, it) => { // the abstract content a declaration starts with
    const t = b.elemTy;
    if (!t || t.float) return null;
    if (b.arr) {
      let iv = null; const items = []; const flat = (x) => { if (x && x.t === 'init') x.items.forEach(flat); else if (x) items.push(x); };
      if (it.init) flat(it.init);
      if (it.init && it.init.t !== 'init') return top(t);
      for (const x of items) { const v = ev(x); if (!isInt(v)) return top(t); const c = conv(v, t); iv = iv ? hull(iv, c) : c; }
      const total = b.dims.every((d) => d !== null) ? b.dims.reduce((a, d) => a * d, 1n) : null;
      if (b.global || b.static) { const z = { lo: 0n, hi: 0n }; if (!iv) iv = z; else if (total === null || BigInt(items.length) < total) iv = hull(iv, z); }
      return iv || top(t);
    }
    if (it.init) { const v = ev(it.init); if (!isInt(v)) return top(t); const c = conv(v, t); return { lo: c.lo, hi: c.hi }; }
    return b.global || b.static ? { lo: 0n, hi: 0n } : top(t);
  };
  // ------------------------------------------------------------------------------------------------ expression values
  const lit = (n) => {
    const s = n.v;
    const isHex = /^0[xX]/.test(s);
    if ((!isHex && /[.eE]/.test(s)) || (isHex && /[.pP]/.test(s))) return { t: FLOAT };
    const sfx = s.replace(/^(0[xX][0-9a-fA-F]+|0[bB][01]+|[0-9]+)/, '').toLowerCase();
    let val; try { val = BigInt(/^0[xX]/.test(s) || /^0[bB]/.test(s) ? s.replace(/[uUlL]+$/, '') : /^0[0-7]+[uUlL]*$/.test(s) ? '0o' + s.replace(/[uUlL]+$/, '').slice(1) : s.replace(/[uUlL]+$/, '')); } catch { return TOP(); }
    const dec = !isHex && !/^0/.test(s) || s === '0'; const u = sfx.includes('u'), l = (sfx.match(/l/g) || []).length;
    const cands = [];
    const add = (b, sg) => cands.push(mkTy(b, sg));
    if (u) { if (l === 0) add(M.int, false); if (l <= 1) add(M.long, false); add(M.llong, false); }
    else if (dec) { if (l === 0) add(M.int, true); if (l <= 1) add(M.long, true); add(M.llong, true); }
    else { if (l === 0) { add(M.int, true); add(M.int, false); } if (l <= 1) { add(M.long, true); add(M.long, false); } add(M.llong, true); add(M.llong, false); }
    const t = cands.find((c) => val >= c.min && val <= c.max) || cands[cands.length - 1];
    return { t, lo: val, hi: val };
  };
  const cmpV = (lo, hi) => ({ t: INT, lo, hi });
  const bool01 = (v) => { if (!isInt(v)) return cmpV(0n, 1n); if (v.lo === 0n && v.hi === 0n) return cmpV(0n, 0n); if (v.lo > 0n || v.hi < 0n) return cmpV(1n, 1n); return cmpV(0n, 1n); };
  const checkRange = (node, ct, lo, hi) => { // signed overflow check; unsigned wraps
    if (!ct.signed) { const w = wrapTo(ct, lo, hi); return { t: ct, lo: w[0], hi: w[1] }; }
    if (lo >= ct.min && hi <= ct.max) { rec(node, 'overflow', 'safe'); return { t: ct, lo, hi }; }
    rec(node, 'overflow', hi < ct.min || lo > ct.max ? 'definite' : 'possible', ct.bits + '');
    return top(ct);
  };
  const bitLen = (x) => { let n = 0n; while (x > 0n) { n++; x >>= 1n; } return n; };
  function arith(op, a, b, node) {
    const save = UNK; UNK = !!((a && a.unk) || (b && b.unk));
    try { const r = arith0(op, a, b, node); if (UNK && r && r.t && !r.t.float && !r.unk) return { ...r, unk: true }; return r; } finally { UNK = save; }
  }
  function arith0(op, a, b, node) {
    if (!isInt(a) || !isInt(b)) { if (CMP.has(op) || op === '&&' || op === '||') return cmpV(0n, 1n); if ((a.t && a.t.float) || (b.t && b.t.float)) return { t: FLOAT }; return OPAQUE; }
    if (op === '<<' || op === '>>') return shift(op, a, b, node);
    const ct = common(a.t, b.t); const x = conv(a, ct), y = conv(b, ct);
    switch (op) {
      case '+': return checkRange(node, ct, x.lo + y.lo, x.hi + y.hi);
      case '-': return checkRange(node, ct, x.lo - y.hi, x.hi - y.lo);
      case '*': { const c = [x.lo * y.lo, x.lo * y.hi, x.hi * y.lo, x.hi * y.hi]; return checkRange(node, ct, c.reduce(bigMin), c.reduce(bigMax)); }
      case '/': case '%': {
        const zero = y.lo <= 0n && y.hi >= 0n && !(b.nz && ct.bits >= b.t.bits);
        rec(node, 'div_zero', zero ? (y.lo === 0n && y.hi === 0n ? 'definite' : 'possible') : 'safe');
        if (op === '/' && ct.signed) { const o = x.lo === ct.min && y.lo <= -1n && y.hi >= -1n; rec(node, 'overflow', o ? (x.hi === ct.min && y.lo === -1n && y.hi === -1n ? 'definite' : 'possible') : 'safe', 'min/-1'); }
        if (y.lo === 0n && y.hi === 0n) return top(ct);
        const parts = []; if (y.lo < 0n) parts.push([y.lo, bigMin(y.hi, -1n)]); if (y.hi > 0n) parts.push([bigMax(y.lo, 1n), y.hi]);
        let lo = null, hi = null;
        for (const [dl, dh] of parts) {
          let rl, rh;
          if (op === '/') { const c = [x.lo / dl, x.lo / dh, x.hi / dl, x.hi / dh]; rl = c.reduce(bigMin); rh = c.reduce(bigMax); }
          else { const m = bigMax(dl < 0n ? -dl : dl, dh < 0n ? -dh : dh) - 1n; rl = x.lo >= 0n ? 0n : bigMax(x.lo, -m); rh = x.hi <= 0n ? 0n : bigMin(x.hi, m); }
          lo = lo === null ? rl : bigMin(lo, rl); hi = hi === null ? rh : bigMax(hi, rh);
        }
        const w = wrapTo(ct, lo, hi); return { t: ct, lo: w[0], hi: w[1] };
      }
      case '&': case '|': case '^': {
        const nn = (v) => v.lo >= 0n;
        if (op === '&' && (nn(x) || nn(y))) { const m = nn(x) && nn(y) ? bigMin(x.hi, y.hi) : nn(x) ? x.hi : y.hi; return { t: ct, lo: 0n, hi: m }; }
        if (nn(x) && nn(y)) { const m = (1n << bitLen(bigMax(x.hi, y.hi))) - 1n; return { t: ct, lo: op === '|' ? bigMax(x.lo, y.lo) : 0n, hi: bigMin(m, ct.max) }; }
        return top(ct);
      }
      case '<': return x.hi < y.lo ? cmpV(1n, 1n) : x.lo >= y.hi ? cmpV(0n, 0n) : cmpV(0n, 1n);
      case '<=': return x.hi <= y.lo ? cmpV(1n, 1n) : x.lo > y.hi ? cmpV(0n, 0n) : cmpV(0n, 1n);
      case '>': return x.lo > y.hi ? cmpV(1n, 1n) : x.hi <= y.lo ? cmpV(0n, 0n) : cmpV(0n, 1n);
      case '>=': return x.lo >= y.hi ? cmpV(1n, 1n) : x.hi < y.lo ? cmpV(0n, 0n) : cmpV(0n, 1n);
      case '==': return x.hi < y.lo || y.hi < x.lo ? cmpV(0n, 0n) : x.lo === x.hi && y.lo === y.hi && x.lo === y.lo ? cmpV(1n, 1n) : cmpV(0n, 1n);
      case '!=': return x.hi < y.lo || y.hi < x.lo ? cmpV(1n, 1n) : x.lo === x.hi && y.lo === y.hi && x.lo === y.lo ? cmpV(0n, 0n) : cmpV(0n, 1n);
      default: return top(ct);
    }
  }
  function shift(op, a, b, node) {
    const lt = promote(a.t), rt = promote(b.t); const x = conv(a, lt), y = conv(b, rt), W = BigInt(lt.bits);
    const bad = y.lo < 0n || y.hi >= W;
    rec(node, 'shift', bad ? (y.hi < 0n || y.lo >= W ? 'definite' : 'possible') : 'safe', 'count');
    if (op === '<<' && lt.signed) rec(node, 'shift', x.lo < 0n ? (x.hi < 0n ? 'definite' : 'possible') : 'safe', 'negative');
    const nl = bigMax(y.lo, 0n), nh = bigMin(y.hi, W - 1n);
    if (nl > nh) return top(lt);
    if (op === '>>') return { t: lt, lo: x.lo < 0n ? x.lo >> nl : x.lo >> nh, hi: x.hi < 0n ? x.hi >> nh : x.hi >> nl };
    const lo = x.lo < 0n ? x.lo << nh : x.lo << nl, hi = x.hi < 0n ? x.hi << nl : x.hi << nh;
    return checkRange(node, lt, lo, hi);
  }

  // arrays: the chain of index nodes of `a[i][j]` and its base
  const flatIndex = (n) => { const idx = []; let e = bare(n); while (e && e.t === 'index') { idx.unshift(e.i); e = bare(e.e); } return { base: e, idx }; };
  function arrayAccess(n) { // checks the indices; → binding, or null when the base is not an array we know
    const { base, idx } = flatIndex(n);
    const vals = idx.map((i) => ev(i));
    let b = base && base.t === 'id' ? lookup(base.v) : null;
    if (!b && base && base.t === 'member') b = memberArray(base);
    if (!b || !b.arr) { note('pointer', n); return null; }
    vals.forEach((v, k) => {
      const saveU = UNK; UNK = !!v.unk;
      try {
      const dim = b.dims[k] !== undefined ? b.dims[k] : null;
      if (!isInt(v)) return;
      if (dim === null) { if (k === 0 || b.dims.length) note('size', n); return; }
      const bad = v.lo < 0n || v.hi >= dim;
      rec(n, 'bounds', bad ? (v.hi < 0n || v.lo >= dim ? 'definite' : 'possible') : 'safe', 'index ' + k);
      if (bad) { const ix = bare(idx[k]); const bb = ix && ix.t === 'id' ? lookup(ix.v) : null; if (bb && !bb.arr && bb.ty && !bb.ty.float && ST.m.has(bb.id)) { const cur = ST.m.get(bb.id), lo = bigMax(cur.lo, 0n), hi = bigMin(cur.hi, dim - 1n); if (lo <= hi) ST.m.set(bb.id, cur.unk ? { lo, hi, unk: true } : { lo, hi }); } }
      } finally { UNK = saveU; }
    });
    return b;
  }
  const readVar = (b) => {
    if (!b.ty) return OPAQUE; if (b.ty.float) return { t: FLOAT };
    if (b.volatile) return top(b.ty);
    const iv = ST.m.get(b.id); return iv ? { t: b.ty, lo: iv.lo, hi: iv.hi, nz: iv.nz, unk: iv.unk } : top(b.ty);
  };
  const addrTaken = new Set();
  walk([...fns.values()].map((f) => f.body), (n) => { if (n.t === 'un' && n.op === '&') { const e = bare(n.e); if (e && e.t === 'id') addrTaken.add(e.v); } });
  const havocTaken = () => { for (const nm of addrTaken) { const b = lookup(nm); if (b && b.ty && !b.ty.float && !b.volatile) { const t = b.elemTy; if (ST.m.has(b.id)) { ST.m.set(b.id, top(t)); gOut(b, top(t)); } } } };
  const havocGlobals = () => { for (const b of globalEnv.vars.values()) if (b.ty && !b.ty.float && ST.m.has(b.id)) { ST.m.set(b.id, top(b.elemTy)); gOut(b, top(b.elemTy)); } };
  function store(b, v, node, weak) {
    if (!b.ty || b.ty.float) return;
    if (b.volatile) { gOut(b, top(b.ty)); return; }
    const c = isInt(v) ? conv(v, b.ty) : top(b.ty); const iv = { lo: c.lo, hi: c.hi }; if (isInt(v) && v.nz && b.ty.bits >= v.t.bits) iv.nz = true; if (isInt(v) && v.unk) iv.unk = true;
    if (b.fieldish) return;   // a structure member is not tracked: a read gives any value of its type
    const next = weak && ST.m.has(b.id) ? hull(ST.m.get(b.id), iv) : iv;
    ST.m.set(b.id, next); gOut(b, iv); void node;
  }
  function incdec(n, post) {
    const e = bare(n.e), one = { t: INT, lo: 1n, hi: 1n };
    if (e.t === 'id') {
      const b = lookup(e.v); if (!b || b.arr || !b.ty) { ev(e); note('lvalue', n); return TOP(); }
      const old = readVar(b); if (!isInt(old)) return old;
      const r = arith(n.op === '++' ? '+' : '-', old, one, n); store(b, r, n, false); return post ? old : conv(r, b.ty);
    }
    if (e.t === 'index') { const b = arrayAccess(e); if (!b) { havocTaken(); return TOP(); } const old = b.ty && !b.ty.float ? { t: b.ty, ...(ST.m.get(b.id) || top(b.ty)) } : { t: FLOAT }; if (!isInt(old)) return old; const r = arith(n.op === '++' ? '+' : '-', old, one, n); store(b, r, n, true); return post ? old : conv(r, b.ty); }
    if (e.t === 'member') { const r = resolveMember(e); if (r && r.ty && !r.ty.float && !r.field.dims.length) { const old = top(r.ty); const rr = arith(n.op === '++' ? '+' : '-', old, one, n); return post ? old : conv(rr, r.ty); } }
    ev(e); havocTaken(); note('lvalue', n); return TOP();
  }

  // ---- structure members: the declared type of a member is known, its value is not tracked (a read gives any value of that type)
  const structOf = (b) => {
    let tag = b.tag; if (tag && !tag.fields && tag.name) tag = structs.get(tag.name) || null;
    if (!tag) for (const w of b.words || []) if (typedefs.has(w)) { let td = typedefs.get(w), g = 0; while (td && !td.tag && g++ < 8) { const w2 = (td.words || []).find((x) => typedefs.has(x)); td = w2 ? typedefs.get(w2) : null; } if (td && td.tag) { tag = td.tag; if (!tag.fields && tag.name) tag = structs.get(tag.name) || null; } break; }
    return tag && tag.fields ? tag : null;
  };
  const resolveMember = (n) => {   // `v.f` or `p->f` with v or p a name whose structure is declared in the files → { tag, field, ty } | null
    const e = bare(n.e); if (!e || e.t !== 'id') return null;
    const b = lookup(e.v); if (!b) return null; const tag = structOf(b); if (!tag) return null;
    const field = tag.fields.find((x) => x.name === n.name); if (!field) return null;
    const ty = field.ptr ? null : typeOfWords(field.words);
    return { tag, field, ty };
  };
  const memberArray = (n) => {
    const r = resolveMember(n); if (!r || r.field.ptr || !r.field.dims.length || r.ty === null) return null;
    const dims = r.field.dims.map((d) => { if (!d) return null; const v = evConstQuiet(d); return v && isInt(v) && v.lo === v.hi && v.lo >= 0n ? v.lo : null; });
    return { id: 'field:' + (r.tag.name || '?') + '.' + n.name, name: n.name, arr: true, dims, size: dims[0], ty: r.ty, elemTy: r.ty, fieldish: true, global: false, volatile: false };
  };
  function ev(n) {
    tick();
    switch (n.t) {
      case 'num': return lit(n);
      case 'chr': return { t: INT, lo: BigInt(charValue(n.v)), hi: BigInt(charValue(n.v)) };
      case 'str': return OPAQUE;
      case 'paren': return ev(n.e);
      case 'id': {
        if (n.labelAddr) return OPAQUE;
        const b = ENV || globalEnv.vars.size ? lookup(n.v) : null;
        if (b) return b.arr ? OPAQUE : readVar(b);
        if (enums.has(n.v)) { const v = enums.get(n.v); return { t: INT, lo: v, hi: v }; }
        if (fns.has(n.v)) return OPAQUE;
        note('unknown_name', n, n.v); return TOP();
      }
      case 'cast': {
        const v = ev(n.e);
        if (n.type.isVoid) return { t: VOIDT };
        if (n.type.ptr) return OPAQUE;
        const t = typeOfWords(n.type.words); return t === null ? OPAQUE : conv(v, t);
      }
      case 'sizeof': {
        const T = mkTy(M.ptr, false);
        if (n.type) { if (n.type.ptr) return { t: T, lo: BigInt(M.ptr / 8), hi: BigInt(M.ptr / 8) }; const t = typeOfWords(n.type.words); if (t && !t.float) return { t: T, lo: bytesOf(t), hi: bytesOf(t) }; if (t && t.float) return { t: T, lo: 4n, hi: 8n }; note('sizeof', n); return { t: T, lo: 1n, hi: T.max }; }
        const e = bare(n.e);
        if (e && e.t === 'id') { const b = lookup(e.v); if (b && b.ty && !b.ty.float) { if (b.arr && b.dims.every((d) => d !== null)) { const sz = b.dims.reduce((a, d) => a * d, 1n) * bytesOf(b.ty); return { t: T, lo: sz, hi: sz }; } if (!b.arr) return { t: T, lo: bytesOf(b.ty), hi: bytesOf(b.ty) }; } }
        note('sizeof', n); return { t: T, lo: 1n, hi: T.max };
      }
      case 'un': return unary(n);
      case 'post': return incdec(n, true);
      case 'bin': return binary(n);
      case 'assign': return assign(n);
      case 'cond': {
        const c = ev(n.c); void c;
        const s0 = copyState(ST); let a, b; const sa = copyState(s0), sb = copyState(s0);
        ST = sa; refine(n.c, true); let va = null, sat = ST; if (!ST.dead) va = ev(n.a); sat = ST;
        ST = sb; refine(n.c, false); let vb = null; if (!ST.dead) vb = ev(n.b); const sbt = ST;
        ST.m = joinS(sat, sbt).m; ST.dead = joinS(sat, sbt).dead; ST = joinS(sat, sbt); a = va; b = vb;
        if (!a) return b || TOP(); if (!b) return a;
        if (!isInt(a) || !isInt(b)) return isInt(a) ? b : a;
        const ct = common(a.t, b.t), x = conv(a, ct), y = conv(b, ct); const rr = { t: ct, lo: bigMin(x.lo, y.lo), hi: bigMax(x.hi, y.hi) }; if (a.unk || b.unk) rr.unk = true; return rr;
      }
      case 'comma': ev(n.l); return ev(n.r);
      case 'call': return call(n);
      case 'index': { const b = arrayAccess(n); if (!b) return b === null && true ? TOP() : TOP(); if (!b.ty) return OPAQUE; if (b.ty.float) return { t: FLOAT }; if (b.volatile) return top(b.ty); const iv = ST.m.get(b.id); return iv ? { t: b.ty, ...iv } : top(b.ty); }
      case 'member': { const r = resolveMember(n); if (r) { if (r.field.dims.length || r.ty === null) return OPAQUE; return r.ty.float ? { t: FLOAT } : top(r.ty); } ev(n.e); note('member', n); return TOP(); }
      default: note('construct', n, n.t); return TOP();
    }
  }
  const VOIDT = { float: false, isVoid: true };
  function unary(n) {
    switch (n.op) {
      case '++': case '--': { const v = incdec(n, false); return v; }
      case '&': { const e = bare(n.e); if (e.t === 'index') arrayAccess(e); else if (e.t !== 'id') ev(e); return OPAQUE; }
      case '*': ev(n.e); note('pointer', n); return TOP();
      case '!': { const v = ev(n.e); if (!isInt(v)) return cmpV(0n, 1n); return v.lo === 0n && v.hi === 0n ? cmpV(1n, 1n) : v.lo > 0n || v.hi < 0n ? cmpV(0n, 0n) : cmpV(0n, 1n); }
      case '-': { const v = ev(n.e); if (!isInt(v)) return v; const t = promote(v.t), x = conv(v, t); const save = UNK; UNK = !!v.unk; try { const r = checkRange(n, t, -x.hi, -x.lo); return v.unk ? { ...r, unk: true } : r; } finally { UNK = save; } }
      case '+': { const v = ev(n.e); return isInt(v) ? conv(v, promote(v.t)) : v; }
      case '~': { const v = ev(n.e); if (!isInt(v)) return v; const t = promote(v.t), x = conv(v, t); return t.signed ? { t, lo: -x.hi - 1n, hi: -x.lo - 1n } : { t, lo: t.max - x.hi, hi: t.max - x.lo }; }
      default: return TOP();
    }
  }
  function binary(n) {
    if (n.op === '&&' || n.op === '||') {
      const l = ev(n.l); const and = n.op === '&&';
      const s0 = copyState(ST), sShort = copyState(ST);
      ST = s0; refine(n.l, and); let r = null; if (!ST.dead) r = ev(n.r);
      const sLong = ST; ST = sShort; refine(n.l, !and); const sh = ST;
      ST = joinS(sLong, sh);
      const lb = bool01(l); if (!r) return and ? cmpV(0n, 0n) : cmpV(1n, 1n);
      const rb = bool01(r);
      if (and) return lb.hi === 0n ? cmpV(0n, 0n) : lb.lo === 1n && rb.lo === 1n ? cmpV(1n, 1n) : lb.lo === 1n && rb.hi === 0n ? cmpV(0n, 0n) : cmpV(0n, 1n);
      return lb.lo === 1n ? cmpV(1n, 1n) : lb.hi === 0n && rb.hi === 0n ? cmpV(0n, 0n) : lb.hi === 0n && rb.lo === 1n ? cmpV(1n, 1n) : cmpV(0n, 1n);
    }
    const a = ev(n.l), b = ev(n.r);
    return arith(n.op, a, b, n);
  }
  function assign(n) {
    const l = bare(n.l), op = n.op === '=' ? null : n.op.slice(0, -1);
    if (l.t === 'id') {
      const b = lookup(l.v);
      if (!b || b.arr || b.ty === null) { ev(n.r); if (b && !b.arr) { /* a pointer or structure assigned: nothing tracked */ } else note('lvalue', n); return OPAQUE; }
      if (b.ty.float) { ev(n.r); return { t: FLOAT }; }
      let v;
      if (!op) v = ev(n.r); else { const cur = readVar(b), r = ev(n.r); v = arith(op, cur, r, n); }
      const c = conv(v, b.ty); store(b, v, n, false); return c;
    }
    if (l.t === 'index') {
      const rv = ev(n.r); const b = arrayAccess(l);
      if (!b || !b.ty) { havocTaken(); return rv; }
      if (b.ty.float) return { t: FLOAT };
      let v = rv;
      if (op) { const cur = ST.m.get(b.id) ? { t: b.ty, ...ST.m.get(b.id) } : top(b.ty); v = arith(op, cur, rv, n); }
      store(b, v, n, true); return conv(v, b.ty);
    }
    if (l.t === 'member') { const r = resolveMember(l); if (r && r.ty && !r.ty.float && !r.field.dims.length) { let v = ev(n.r); if (op) v = arith(op, top(r.ty), v, n); return conv(v, r.ty); } if (r) { ev(n.r); return OPAQUE; } }
    ev(n.r); if (l.t === 'un' && l.op === '*') ev(l.e); else if (l.t === 'member') ev(l.e); havocTaken(); note(l.t === 'member' ? 'member' : 'pointer', n); return TOP();
  }

  // ------------------------------------------------------------------------------------------------ conditions: cut the intervals
  const peek = (n) => { const save = ST; ST = copyState(ST); const r0 = REC; REC = 0; try { return ev(n); } finally { ST = save; REC = r0; } };
  const refinable = (e) => { e = bare(e); if (e && e.t === 'id') { const b = lookup(e.v); if (b && !b.arr && b.ty && !b.ty.float && !b.volatile && ST.m.has(b.id)) return b; } return null; };
  const NEG = { '<': '>=', '<=': '>', '>': '<=', '>=': '<', '==': '!=', '!=': '==' }, FLIP = { '<': '>', '<=': '>=', '>': '<', '>=': '<=', '==': '==', '!=': '!=' };
  function cut(b, op, other) { // the variable b satisfies `b op other`
    const cur = ST.m.get(b.id); let { lo, hi } = cur;
    switch (op) {
      case '<': hi = bigMin(hi, other.hi - 1n); break; case '<=': hi = bigMin(hi, other.hi); break;
      case '>': lo = bigMax(lo, other.lo + 1n); break; case '>=': lo = bigMax(lo, other.lo); break;
      case '==': lo = bigMax(lo, other.lo); hi = bigMin(hi, other.hi); break;
      case '!=': if (other.lo === other.hi) { if (lo === other.lo) lo += 1n; if (hi === other.lo) hi -= 1n; if (other.lo === 0n && lo < 0n && hi > 0n) { if (lo > hi) { ST.dead = true; return; } ST.m.set(b.id, cur.unk ? { lo, hi, nz: true, unk: true } : { lo, hi, nz: true }); return; } } break;
      default: break;
    }
    if (lo > hi) { ST.dead = true; return; }
    const nu = nzOf(cur) && lo <= hi ? { lo, hi, nz: true } : { lo, hi }; if (cur.unk) nu.unk = true; ST.m.set(b.id, nu);
  }
  function refine(n, truth) {
    if (ST.dead) return;
    n = bare(n); if (!n) return;
    if (n.t === 'un' && n.op === '!') return refine(n.e, !truth);
    if (n.t === 'bin' && (n.op === '&&' || n.op === '||')) {
      const and = n.op === '&&';
      if (truth === and) { refine(n.l, truth); refine(n.r, truth); return; }
      const s0 = copyState(ST); refine(n.l, truth); const a = ST; ST = s0; refine(n.l, !truth); refine(n.r, truth); ST = joinS(a, ST); return;
    }
    if (hasEffect(n)) return;
    if (n.t === 'bin' && CMP.has(n.op)) {
      const op = truth ? n.op : NEG[n.op];
      const a = peek(n.l), c = peek(n.r);
      if (!isInt(a) || !isInt(c)) return;
      const ct = common(a.t, c.t);
      if (!ct.signed && (a.lo < 0n || c.lo < 0n)) return;
      const x = conv(a, ct), y = conv(c, ct);
      if (op === '<' && x.lo >= y.hi) { ST.dead = true; return; } if (op === '<=' && x.lo > y.hi) { ST.dead = true; return; }
      if (op === '>' && x.hi <= y.lo) { ST.dead = true; return; } if (op === '>=' && x.hi < y.lo) { ST.dead = true; return; }
      if (op === '==' && (x.hi < y.lo || y.hi < x.lo)) { ST.dead = true; return; }
      if (op === '!=' && x.lo === x.hi && y.lo === y.hi && x.lo === y.lo) { ST.dead = true; return; }
      const lb = refinable(n.l), rb = refinable(n.r);
      if (lb && lb.ty.bits >= ct.bits - 0 && lb.ty === ct || lb && ct === promote(lb.ty)) cut(lb, op, y);
      if (!ST.dead && rb && (rb.ty === ct || ct === promote(rb.ty))) cut(rb, FLIP[op], x);
      return;
    }
    const v = peek(n); if (!isInt(v)) return;
    if (truth && v.lo === 0n && v.hi === 0n) { ST.dead = true; return; }
    if (!truth && (v.lo > 0n || v.hi < 0n)) { ST.dead = true; return; }
    const b = refinable(n);
    if (b) { if (truth) cut(b, '!=', { lo: 0n, hi: 0n }); else ST.m.set(b.id, { lo: 0n, hi: 0n }); }
  }

  // ------------------------------------------------------------------------------------------------ statements
  let LOOPS = [];   // { breaks: state[], conts: state[] }
  function exec(n) {
    if (!n) return;
    tick();
    if (ST.dead && n.t !== 'label' && n.t !== 'case' && n.t !== 'default') return;
    curFile = n.file || curFile;
    switch (n.t) {
      case 'empty': return;
      case 'expr': ev(n.expr); return;
      case 'block': { const saved = ENV; ENV = { vars: new Map(), parent: ENV }; try { for (const it of n.items) exec(it); } finally { ENV = saved; } return; }
      case 'decl': return execDecl(n);
      case 'if': {
        ev(n.cond);
        const s0 = ST, a = copyState(s0), b = copyState(s0);
        ST = a; refine(n.cond, true); exec(n.then); const sa = ST;
        ST = b; refine(n.cond, false); if (n.else) exec(n.else); const sb = ST;
        ST = joinS(sa, sb); return;
      }
      case 'while': case 'for': case 'do': return loop(n);
      case 'switch': return doSwitch(n);
      case 'case': case 'default': return;
      case 'label': return exec(n.stmt);
      case 'break': { const l = LOOPS[LOOPS.length - 1]; if (l) l.breaks.push(copyState(ST)); ST = { m: ST.m, dead: true }; return; }
      case 'continue': { const l = [...LOOPS].reverse().find((x) => x.loop); if (l) l.conts.push(copyState(ST)); ST = { m: ST.m, dead: true }; return; }
      case 'return': {
        let v = null; if (n.expr) v = ev(n.expr);
        if (v && FR.retTy && !FR.retTy.float) FR.ret = FR.ret ? hull(FR.ret, isInt(v) ? conv(v, FR.retTy) : top(FR.retTy)) : (isInt(v) ? conv(v, FR.retTy) : top(FR.retTy));
        FR.exits.push(copyState(ST)); ST = { m: ST.m, dead: true }; return;
      }
      case 'goto': throw new Unsupported('goto');
      case 'asm': havocTaken(); havocGlobals(); note('asm', n); throw new Unsupported('asm');
      default: note('statement', n, n.t); return;
    }
  }
  function execDecl(n) {
    if (n.typedef) return;
    for (const it of n.items) {
      if (it.func || !it.name) continue;
      const isStatic = n.storage === 'static', isExtern = n.storage === 'extern';
      const b = declareVar(it, n, ENV, isStatic, curFn); b.static = isStatic;
      if (isExtern) { const g = globalEnv.vars.get(it.name); if (g) ENV.vars.set(it.name, g); continue; }
      if (b.ty === null || (b.ty && b.ty.float)) { if (it.init) ev(it.init); continue; }
      if (isStatic) { b.global = true; if (!ginv.has(b.id)) { try { const iv = initOf(b, it); if (iv) ginv.set(b.id, iv); } catch (e) { if (!(e instanceof Unsupported)) throw e; ginv.set(b.id, top(b.elemTy)); } } if (!ST.m.has(b.id)) ST.m.set(b.id, ginv.get(b.id) || top(b.elemTy)); continue; }
      if (b.arr && !b.dims.length) continue;
      const iv = initOf(b, it); if (iv) ST.m.set(b.id, { lo: iv.lo, hi: iv.hi }); FR.locals.push(b.id);
    }
  }
  const isNeverFalse = (c) => { if (!c) return true; const v = peek(c); return isInt(v) && (v.lo > 0n || v.hi < 0n); };
  function loop(n) {
    const savedEnv = ENV; ENV = { vars: new Map(), parent: ENV };
    try {
      if (n.t === 'for' && n.init) { if (n.init.t === 'decl') execDecl(n.init); else ev(n.init); }
      if (ST.dead) return;
      const cond = n.t === 'for' ? n.cond : n.cond, step = n.t === 'for' ? n.step : null, isDo = n.t === 'do';
      const entry = copyState(ST);
      const iter = (head) => { // one pass from the head state → { back, exit, breaks }
        ST = copyState(head);
        const ctx = { breaks: [], conts: [], loop: true }; LOOPS.push(ctx);
        let exitS;
        try {
          if (isDo) {
            exec(n.body); let s = ST; for (const c of ctx.conts) s = joinS(s, c); ST = s;
            if (cond) { if (!ST.dead) ev(cond); const t = copyState(ST); ST = t; refine(cond, false); exitS = ST; ST = copyState(t); refine(cond, true); }
            else exitS = { m: new Map(), dead: true };
          } else {
            if (cond) { ev(cond); const t = copyState(ST); ST = copyState(t); refine(cond, false); exitS = ST; ST = t; refine(cond, true); }
            else exitS = { m: new Map(), dead: true };
            exec(n.body); let s = ST; for (const c of ctx.conts) s = joinS(s, c); ST = s;
            if (step && !ST.dead) ev(step);
          }
        } finally { LOOPS.pop(); }
        let ex = exitS; for (const b of ctx.breaks) ex = joinS(ex, b);
        return { back: ST, exit: ex };
      };
      const rec0 = REC; REC = 0;
      let head = entry, it = 0;
      try {
        for (;;) {
          const r = iter(head); let nh = joinS(entry, r.back);
          if (it >= 2) nh = widenS(head, nh);
          if (eqS(nh, head)) break;
          head = nh; if (++it > 60) { head = { m: new Map([...head.m].map(([k, v]) => [k, top(types.get(k) || INT)])), dead: false }; break; }
        }
        for (let k = 0; k < 2; k++) { const r = iter(head); const nh = joinS(entry, r.back); if (!eqS(nh, head) && subsetS(nh, head)) head = nh; else break; }
      } finally { REC = rec0; }
      const fin = iter(head);
      ST = fin.exit;
    } finally { ENV = savedEnv; }
  }
  function doSwitch(n) {
    ev(n.cond);
    const entry = copyState(ST), ctx = { breaks: [], conts: [], loop: false }; LOOPS.push(ctx);
    let hasDefault = false;
    try {
      if (n.body.t !== 'block') { exec(n.body); }
      else {
        const saved = ENV; ENV = { vars: new Map(), parent: ENV };
        try {
          let fall = { m: new Map(), dead: true };
          const matched = []; // state of each case value cut out of the entry
          for (const it of n.body.items) {
            if (it.t === 'case' || it.t === 'default') {
              let s;
              if (it.t === 'default') { hasDefault = true; s = copyState(entry); }
              else {
                s = copyState(entry); ST = s; const cv = peek(it.expr);
                if (isInt(cv)) { const cb = refinable(n.cond); const pc = peek(n.cond); if (cb && isInt(pc)) cut(cb, '==', { lo: cv.lo, hi: cv.hi }); else if (isInt(pc) && (cv.hi < pc.lo || cv.lo > pc.hi)) ST.dead = true; }
                s = ST; matched.push(cv);
              }
              ST = joinS(fall, s); continue;
            }
            if (ST.dead && it.t !== 'label') { continue; }
            exec(it);
            fall = ST;
          }
          void fall;
        } finally { ENV = saved; }
      }
    } finally { LOOPS.pop(); }
    let out = ST; for (const b of ctx.breaks) out = joinS(out, b);
    if (!hasDefault) out = joinS(out, copyState(entry));
    ST = out;
  }

  // ------------------------------------------------------------------------------------------------ calls
  const stack = [];
  function call(n) {
    const f = bare(n.fn);
    const args = n.args.map((a) => ({ node: a, v: ev(a) }));
    if (n.builtinType || !f || f.t !== 'id') { havocTaken(); note('indirect', n); return TOP(); }
    const def = fns.get(f.v);
    if (!def) {
      // not in the files: changes only the arrays it is handed (assumed)
      for (const a of args) { const e = bare(a.node); const b = e && e.t === 'id' ? lookup(e.v) : null; if (b && b.arr && b.ty && !b.ty.float && ST.m.has(b.id)) { ST.m.set(b.id, top(b.ty)); gOut(b, top(b.ty)); } }
      if (/^(abort|exit|_Exit|_exit|__builtin_trap|__builtin_unreachable)$/.test(f.v)) { ST = { m: ST.m, dead: true }; return TOP(); }
      note('external_fn', n, f.v); return TOP();
    }
    if (stack.includes(def) || stack.length >= 8) { havocGlobals(); havocTaken(); note('recursion', n, f.v); const rt = def.retVoid ? null : typeOfWords(def.retWords); return rt && !rt.float ? top(rt) : (rt ? { t: FLOAT } : OPAQUE); }
    return callWithScope(def, args, n, null);
  }
  function callFn(def, args, callNode, entryRanges = null) {
    const savedEnv = ENV, savedFR = FR, savedFn = curFn, savedFile = curFile, savedLoops = LOOPS;
    const env = { vars: new Map(), parent: null };
    const retTy = def.retVoid ? null : typeOfWords(def.retWords);
    FR = { ret: null, retTy: retTy && !retTy.float ? retTy : null, exits: [], locals: [] };
    curFn = def.name; curFile = def.file; LOOPS = []; stack.push(def);
    try {
      ENV = env;
      def.params.forEach((q, k) => {
        if (!q.name) return;
        const elem0 = typeOfWords(q.words);
        const isArrParam = !!elem0 && !elem0.float && ((q.dims && q.dims.length) || (q.chain || []).includes('ptr'));
        const ty = (q.chain || []).includes('ptr') ? null : typeOfWords(q.words);
        const a = args && args[k] ? args[k] : null;
        const b = { id: def.name + ':' + q.name + ':' + (q.line || 0) + ':p' + k, name: q.name, ty: null, arr: false, size: null, dims: [], global: false, volatile: false, elemTy: null, words: q.words, tag: q.tag, isPtr: (q.chain || []).includes('ptr') };
        if (isArrParam) {
          const elem = typeOfWords(q.words); b.elemTy = elem; b.ty = elem; b.arr = true;
          const ae = a ? bare(a.node) : null; const src = ae && ae.t === 'id' ? lookupIn(callerEnv, ae.v) : null;
          const pd = (q.dims || []).map((d) => { if (!d) return null; const v = evConstQuiet(d); return v && isInt(v) && v.lo === v.hi ? v.lo : null; });
          if (src && src.arr) {
            b.id = src.id; b.dims = src.dims.length ? [...src.dims] : pd; b.global = src.global; b.volatile = src.volatile;
            if (pd[0] != null && src.dims[0] != null && src.dims[0] < pd[0]) rec(callNode, 'bounds', 'definite', msg('firmware.say.absint.array_shorter_than_parameter', { name: q.name }));
            else if (pd[0] != null) rec(callNode, 'bounds', 'safe', msg('firmware.say.absint.array_shorter_than_parameter', { name: q.name }));
            b.size = b.dims[0] ?? null; b.ty = src.ty; b.elemTy = src.elemTy;
          } else {
            b.dims = pd.length ? pd : []; b.size = pd[0] ?? null;
            if (elem && !elem.float) { types.set(b.id, elem); ST.m.set(b.id, top(elem)); }
            if (!pd.length || pd[0] == null) note('param_size', callNode || def, q.name);
            b.dims = pd.length ? pd : [null];
          }
        } else if (ty && !ty.float) {
          b.ty = ty; b.elemTy = ty; types.set(b.id, ty);
          let iv = top(ty);
          if (a && isInt(a.v)) { const c = conv(a.v, ty); iv = { lo: c.lo, hi: c.hi }; }
          const r = entryRanges && entryRanges[q.name]; if (r) iv = { lo: bigMax(iv.lo, BigInt(r[0])), hi: bigMin(iv.hi, BigInt(r[1])) };
          ST.m.set(b.id, iv); FR.locals.push(b.id);
        } else if (ty && ty.float) b.ty = FLOAT;
        env.vars.set(q.name, b);
      });
      try { exec(def.body); } catch (e) { if (e instanceof Unsupported) { ST = { m: ST.m, dead: false }; FR.partial = e.message; note('not_analysed', def, e.message); } else throw e; }
      let end = ST; for (const s of FR.exits) end = joinS(end, s);
      if (end.dead) end = { m: ST.m, dead: true };
      for (const id of FR.locals) end.m.delete(id);
      ST = end.dead ? { m: end.m, dead: false } : end;
      if (end.dead) { /* the function never returns: the caller continues with the state at its last point */ }
      const r = FR.retTy ? (FR.ret ? { t: FR.retTy, lo: FR.ret.lo, hi: FR.ret.hi } : top(FR.retTy)) : (def.retVoid ? { t: VOIDT } : OPAQUE);
      return r;
    } finally { stack.pop(); ENV = savedEnv; FR = savedFR; curFn = savedFn; curFile = savedFile; LOOPS = savedLoops; callerEnv = savedEnv; }
  }
  let callerEnv = null;
  const lookupIn = (env, name) => { for (let e = env; e; e = e.parent) if (e.vars.has(name)) return e.vars.get(name); return globalEnv.vars.get(name) || null; };
  // the call's caller scope is needed while binding parameters: callFn is entered with ENV still the caller's
  const callFnWrap = callFn;
  // (callFn reads `callerEnv` for the argument arrays: set it just before)
  const callWithScope = (def, args, node, ranges) => { callerEnv = ENV; return callFnWrap(def, args, node, ranges); };

  // file-level objects (run once, after everything below is defined)
  const initGlobals = () => {
    for (const d of pendingEnums) evalEnum(d);
    sortedTh = [...thresholds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const save = [ST, ENV, REC]; ST = newState(); ENV = globalEnv; REC = 0;
    for (const d of globalDecls) for (const it of d.items) {
      if (it.func || !it.name) continue;
      const old = globalEnv.vars.get(it.name);
      if (old && !(it.init && !old.hasInit)) continue;
      const b = declareVar(it, d, globalEnv, true, '');
      b.hasInit = !!it.init; b.extern = d.storage === 'extern' && !it.init;
      globalEnv.vars.set(it.name, b);
    }
    // initial values after every global is known (an initializer may use an enum or another constant)
    for (const d of globalDecls) for (const it of d.items) {
      const b = globalEnv.vars.get(it.name); if (!b || b.ty === null || (b.ty && b.ty.float) || it.func) continue;
      if (b.initDone) continue; b.initDone = true;
      if (b.volatile || b.extern) { ginv.set(b.id, top(b.elemTy)); continue; }
      try { const iv = initOf(b, it); if (iv) ginv.set(b.id, iv); } catch (e) { if (!(e instanceof Unsupported)) throw e; ginv.set(b.id, top(b.elemTy)); }
    }
    [ST, ENV, REC] = save;
  };

  // ------------------------------------------------------------------------------------------------ the run
  const called = new Set([...defined].filter((x) => x.startsWith('\0call:')).map((x) => x.slice(6)));
  let entries = (opts.entries && opts.entries.length) ? opts.entries.filter((e) => fns.has(e)) : [...fns.values()].filter((f) => f.storage !== 'static' || !called.has(f.name)).map((f) => f.name);
  if (!entries.length) entries = [...fns.keys()];
  const aborted = new Set(), ran = new Set();
  const runAll = (record) => {
    ginvNext.clear(); for (const [k, v] of ginv) ginvNext.set(k, v);
    for (const name of entries) {
      const def = fns.get(name);
      ST = newState(); for (const [k, v] of ginv) ST.m.set(k, v);
      ENV = null; LOOPS = []; stack.length = 0; FR = null; REC = record ? 1 : 0; curFn = name; curFile = def.file;
      try { callWithScope(def, null, def, (opts.ranges || {})[name] || null); ran.add(name); }
      catch (e) { if (e instanceof Budget) { aborted.add(name); note('budget', def); } else if (e instanceof Unsupported) { note('not_analysed', def, e.message); } else throw e; }
    }
  };
  // (callFn's own call path for nested calls goes through `call`, which must also set the caller scope)
  const origCall = call;
  void origCall;
  try {
    initGlobals();
    for (let round = 0; round < 8; round++) {
      runAll(false);
      let changed = false;
      for (const [k, v] of ginvNext) { const o = ginv.get(k); if (!o) { ginv.set(k, v); changed = true; continue; } if (v.lo < o.lo || v.hi > o.hi) { ginv.set(k, round >= 3 ? widenIv(k, o, hull(o, v)) : hull(o, v)); changed = true; } }
      if (!changed) break;
      if (round === 7) for (const [k] of ginv) ginv.set(k, top(types.get(k) || INT));
    }
    runAll(true);
  } catch (e) { if (!(e instanceof Budget)) throw e; note('budget', null); }

  // ------------------------------------------------------------------------------------------------ the report
  const per = new Map();
  for (const f of fns.values()) per.set(f.name, { name: f.name, file: f.file, line: f.line, entry: entries.includes(f.name), status: 'notrun', checks: 0, safe: 0, possible: 0, definite: 0, notes: [] });
  const alarms = [], byKind = {};
  for (const c of checks.values()) {
    const r = per.get(c.fn); if (!r) continue;
    r.checks++; r[c.status]++;
    byKind[c.kind] = byKind[c.kind] || { checks: 0, safe: 0, possible: 0, definite: 0 }; byKind[c.kind].checks++; byKind[c.kind][c.status]++;
    if (c.status !== 'safe') alarms.push({ kind: c.kind, status: c.status, file: c.file, line: c.line, fn: c.fn, detail: c.detail });
  }
  alarms.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.kind.localeCompare(b.kind));
  const noteList = [...notes.values()];
  for (const nt of noteList) { const r = per.get(nt.fn); if (r) r.notes.push(nt.what + (nt.arg ? ':' + nt.arg : '')); }
  for (const r of per.values()) { if (!ran.has(r.name) && !r.checks) { r.status = called.has(r.name) && !r.entry ? 'notrun' : 'notrun'; if (r.checks === 0 && !r.entry) r.status = r.notes.length ? 'partial' : 'notrun'; } else r.status = r.possible + r.definite > 0 ? 'alarms' : r.notes.length || aborted.has(r.name) ? 'partial' : 'proved'; }
  // a function reached only through callers has its checks recorded under its own name: its status is what its own operations show
  const total = { checks: 0, safe: 0, possible: 0, definite: 0 };
  for (const r of per.values()) for (const k of Object.keys(total)) total[k] += r[k];
  return {
    functions: [...per.values()].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line), alarms, notes: noteList, problems,
    counts: { functions: per.size, entries: entries.length, ...total, byKind },
    assumptions: ['firmware.absint.assume.model', 'firmware.absint.assume.globals', 'firmware.absint.assume.unknown', 'firmware.absint.assume.pointers', 'firmware.absint.assume.wrap'],
  };
}

/**
 * The ranges box of the panel: one line per parameter, `function.param = lo..hi` (also `lo, hi` or `lo to hi`); a line starting with # is a comment.
 * → { ranges: { fn: { param: [lo, hi] } }, errors: [{ line, text }] }   (numbers may be decimal or 0x hex; lo <= hi)
 */
export function parseRanges(text) {
  const ranges = {}, errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const l = raw.trim(); if (!l || l.startsWith('#')) return;
    const m = /^([A-Za-z_]\w*)\s*\.\s*([A-Za-z_]\w*)\s*=\s*(-?(?:0[xX][0-9a-fA-F]+|\d+))\s*(?:\.\.|,|to)\s*(-?(?:0[xX][0-9a-fA-F]+|\d+))$/.exec(l);
    if (!m) { errors.push({ line: i + 1, text: l }); return; }
    const num = (v) => (v[0] === '-' ? -Number(v.slice(1)) : Number(v));
    const lo = num(m[3]), hi = num(m[4]);
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi) { errors.push({ line: i + 1, text: l }); return; }
    (ranges[m[1]] = ranges[m[1]] || {})[m[2]] = [lo, hi];
  });
  return { ranges, errors };
}
