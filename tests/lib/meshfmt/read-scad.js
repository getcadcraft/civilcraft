/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-scad.js — OpenSCAD scripts (.scad), run as CSG on the manifold-3d kernel (CVT.3). A small interpreter written from the
 * public OpenSCAD language manual (our own code; no OpenSCAD source). Language: numbers, strings, booleans, vectors, ranges,
 * operators, ternary, list comprehensions (for / if / let / each), assignments, user `module` and `function` definitions (with default
 * and named arguments, children()), for / intersection_for / if / else / let, `$fn $fa $fs`, math functions, concat / len / str / norm /
 * cross / min / max / floor / round / sqrt / pow / sin / cos / atan2 ...
 * 3D: cube sphere cylinder polyhedron, union difference intersection hull, translate rotate scale mirror multmatrix, linear_extrude
 * rotate_extrude (2D: circle square polygon offset), render, group, color (not applied). Not run: include / use of other files, text,
 * minkowski (read as the union), projection, import, surface, resize, children with expressions beyond an index, rands. Said when met.
 * Units: read as millimetres.
 *   readScad(bytes, { manifold: M }) → async scene   (M = the manifold-3d module, set up)
 */
import { newScene, note, asText, u8, bad, MeshFmtError } from './core.js';

// ------------------------------------------------------------------------------------------------- lexer
const KW = new Set(['module', 'function', 'if', 'else', 'for', 'let', 'each', 'true', 'false', 'undef', 'include', 'use', 'intersection_for']);
function lex(src) {
  const t = []; let i = 0; const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c <= ' ') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '"') { let j = i + 1, s = ''; while (j < n && src[j] !== '"') { if (src[j] === '\\') { j++; s += { n: '\n', t: '\t', '\\': '\\', '"': '"' }[src[j]] ?? src[j]; } else s += src[j]; j++; } t.push({ k: 's', v: s }); i = j + 1; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1]))) { const m = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(src.slice(i, i + 40)); t.push({ k: 'n', v: parseFloat(m[0]) }); i += m[0].length; continue; }
    if (/[A-Za-z_$]/.test(c)) { let j = i + 1; while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++; const w = src.slice(i, j); t.push({ k: KW.has(w) ? 'kw' : 'id', v: w }); i = j; continue; }
    const three = src.slice(i, i + 2); if (['==', '!=', '<=', '>=', '&&', '||'].includes(three)) { t.push({ k: 'op', v: three }); i += 2; continue; }
    t.push({ k: 'op', v: c }); i++;
  }
  t.push({ k: 'eof' }); return t;
}
// ------------------------------------------------------------------------------------------------- parser
function parse(src) {
  const T = lex(src); let p = 0; const peek = () => T[p], next = () => T[p++];
  const isOp = (v) => T[p].k === 'op' && T[p].v === v; const isKw = (v) => T[p].k === 'kw' && T[p].v === v;
  const eat = (v) => { if (isOp(v)) { p++; return true; } return false; };
  const need = (v) => { if (!eat(v)) throw new MeshFmtError(`This OpenSCAD file has a syntax problem: expected "${v}" near "${T[p].v ?? T[p].k}".`); };
  const BIN = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '^': 7 };
  function expr(min = 0) {
    let l = unary();
    for (;;) {
      if (isOp('?') && min === 0) { p++; const a = expr(); need(':'); const b = expr(); l = { t: 'cond', c: l, a, b }; continue; }
      const op = T[p].k === 'op' ? T[p].v : null; const pr = op && BIN[op]; if (!pr || pr <= min - 0 && pr < min) break; if (pr < min) break; if (pr <= (min === 0 ? 0 : min - 1) && min !== 0) break;
      if (min > 0 && pr < min) break; p++; const r = expr(op === '^' ? pr : pr + 1); l = { t: 'bin', op, l, r };
    }
    return l;
  }
  function unary() {
    if (isOp('-')) { p++; return { t: 'neg', e: unary() }; } if (isOp('+')) { p++; return unary(); } if (isOp('!')) { p++; return { t: 'not', e: unary() }; }
    return postfix(primary());
  }
  function postfix(e) {
    for (;;) {
      if (isOp('[')) { p++; const i = expr(); need(']'); e = { t: 'idx', e, i }; }
      else if (isOp('.') && T[p + 1].k === 'id') { p++; e = { t: 'mem', e, n: next().v }; }
      else if (isOp('(') && (e.t === 'var' || e.t === 'call')) { p++; const a = args(); e = { t: 'call', f: e.t === 'var' ? e.n : null, fe: e, a }; }
      else break;
    }
    return e;
  }
  function args() { const a = []; while (!isOp(')')) { if (T[p].k === 'id' && T[p + 1].k === 'op' && T[p + 1].v === '=') { const n = next().v; p++; a.push({ n, e: expr() }); } else a.push({ e: expr() }); if (!eat(',')) break; } need(')'); return a; }
  function primary() {
    const x = next();
    if (x.k === 'n') return { t: 'lit', v: x.v }; if (x.k === 's') return { t: 'lit', v: x.v };
    if (x.k === 'kw') {
      if (x.v === 'true') return { t: 'lit', v: true }; if (x.v === 'false') return { t: 'lit', v: false }; if (x.v === 'undef') return { t: 'lit', v: undefined };
      if (x.v === 'let') { need('('); const a = args(); return { t: 'let', a, e: expr() }; }
      if (x.v === 'function') { need('('); const ps = params(); const e = expr(); return { t: 'lambda', ps, e }; }
    }
    if (x.k === 'id') return { t: 'var', n: x.v };
    if (x.k === 'op' && x.v === '(') { const e = expr(); need(')'); return e; }
    if (x.k === 'op' && x.v === '[') return vec();
    throw new MeshFmtError(`This OpenSCAD file has a syntax problem near "${x.v ?? x.k}".`);
  }
  function vec() {
    if (eat(']')) return { t: 'vec', items: [] };
    if (isKw('for') || isKw('let') || isKw('if') || isKw('each')) { const c = comp(); need(']'); return { t: 'vec', items: [c] }; }
    const first = expr();
    if (isOp(':')) { p++; const b = expr(); let c = null; if (eat(':')) c = expr(); need(']'); return { t: 'range', a: first, b: c ? b : b, step: c ? b : null, c: c || b, full: !!c }; }
    const items = [first]; while (eat(',')) { if (isOp(']')) break; items.push(isKw('for') || isKw('if') || isKw('let') || isKw('each') ? comp() : expr()); } need(']'); return { t: 'vec', items };
  }
  function comp() {
    if (isKw('for')) { p++; need('('); const a = args(); return { t: 'cfor', a, body: isKw('for') || isKw('if') || isKw('let') || isKw('each') ? comp() : expr() }; }
    if (isKw('if')) { p++; need('('); const c = expr(); need(')'); const a = isKw('for') || isKw('if') || isKw('let') || isKw('each') ? comp() : expr(); let b = null; if (isKw('else')) { p++; b = isKw('for') || isKw('if') || isKw('let') || isKw('each') ? comp() : expr(); } return { t: 'cif', c, a, b }; }
    if (isKw('let')) { p++; need('('); const a = args(); return { t: 'clet', a, body: isKw('for') || isKw('if') || isKw('let') || isKw('each') ? comp() : expr() }; }
    if (isKw('each')) { p++; return { t: 'ceach', e: expr() }; }
  }
  function params() { const ps = []; while (!isOp(')')) { const n = next().v; let d = null; if (eat('=')) d = expr(); ps.push({ n, d }); if (!eat(',')) break; } need(')'); return ps; }
  function stmt() {
    if (eat(';')) return null;
    if (isOp('{')) { p++; const b = []; while (!isOp('}')) { if (T[p].k === 'eof') throw new MeshFmtError('This OpenSCAD file has a "{" that is never closed.'); const s = stmt(); if (s) b.push(s); } p++; return { t: 'block', b }; }
    if (isKw('include') || isKw('use')) { const k = next().v; while (!(T[p].k === 'op' && T[p].v === '>') && T[p].k !== 'eof') p++; p++; return { t: 'inc', k }; }
    if (isKw('module')) { p++; const n = next().v; need('('); const ps = params(); const body = stmt(); return { t: 'mod', n, ps, body }; }
    if (isKw('function')) { p++; const n = next().v; need('('); const ps = params(); need('='); const e = expr(); need(';'); return { t: 'fn', n, ps, e }; }
    if (T[p].k === 'id' && T[p + 1].k === 'op' && T[p + 1].v === '=' && !(T[p + 2].k === 'op' && T[p + 2].v === '=')) { const n = next().v; p++; const e = expr(); need(';'); return { t: 'asg', n, e }; }
    if (isKw('for') || isKw('intersection_for')) { const k = next().v; need('('); const a = args(); return { t: 'for', k, a, body: stmt() }; }
    if (isKw('if')) { p++; need('('); const c = expr(); need(')'); const a = stmt(); let b = null; if (isKw('else')) { p++; b = stmt(); } return { t: 'if', c, a, b }; }
    if (isKw('let')) { p++; need('('); const a = args(); return { t: 'letS', a, body: stmt() }; }
    let mod = ''; while (T[p].k === 'op' && '*!#%'.includes(T[p].v)) mod += next().v;
    if (T[p].k === 'id') { const n = next().v; need('('); const a = args(); const c = isOp(';') ? (p++, null) : stmt(); return { t: 'inst', n, a, c, mod }; }
    throw new MeshFmtError(`This OpenSCAD file has a syntax problem near "${T[p].v ?? T[p].k}".`);
  }
  const out = []; while (T[p].k !== 'eof') { const s = stmt(); if (s) out.push(s); }
  return out;
}
// ------------------------------------------------------------------------------------------------- evaluation
const D2R = Math.PI / 180;
class Scope { constructor(parent) { this.v = new Map(); this.parent = parent; this.fns = new Map(); this.mods = new Map(); }
  get(n) { for (let s = this; s; s = s.parent) if (s.v.has(n)) return s.v.get(n); return undefined; }
  fn(n) { for (let s = this; s; s = s.parent) if (s.fns.has(n)) return s.fns.get(n); return null; }
  mod(n) { for (let s = this; s; s = s.parent) if (s.mods.has(n)) return s.mods.get(n); return null; } }
const num = (x, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const isVec = Array.isArray;

export async function readScad(input, opts = {}) {
  const S = newScene('OpenSCAD', 'z', 0.001); const M = opts.manifold; if (!M) throw bad('OpenSCAD', 'the geometry kernel was not given');
  const { Manifold, CrossSection } = M; const ast = parse(asText(u8(input)));
  const budget = { steps: 0, geo: 0 }; const tick = () => { if (++budget.steps > 3000000) throw new MeshFmtError('This OpenSCAD script runs for too long (more than 3 million steps).'); };
  const warn = (m) => note(S, m);
  const special = (sc, n, d) => { const v = sc.get(n); return v === undefined ? d : v; };
  const fragments = (sc, r) => { const fn = num(special(sc, '$fn', 0)), fa = num(special(sc, '$fa', 12)), fs = num(special(sc, '$fs', 2)); if (fn > 0) return Math.max(fn, 3); return Math.ceil(Math.max(Math.min(360 / fa, (r * 2 * Math.PI) / fs), 5)); };
  // ---- expressions
  const truthy = (v) => (isVec(v) ? v.length > 0 : v !== undefined && v !== false && v !== 0 && v !== '');
  const arith = (op, a, b) => {
    if (isVec(a) && isVec(b) && (op === '+' || op === '-')) return a.map((x, i) => arith(op, x, b[i]));
    if (isVec(a) && typeof b === 'number') return a.map((x) => arith(op, x, b)); if (typeof a === 'number' && isVec(b)) return b.map((x) => arith(op, a, x));
    if (op === '*' && isVec(a) && isVec(b)) { if (typeof a[0] === 'number' && typeof b[0] === 'number') return a.reduce((s, x, i) => s + x * b[i], 0); if (isVec(a[0])) return a.map((row) => arith('*', row, b)); }
    if (typeof a !== 'number' || typeof b !== 'number') return undefined;
    switch (op) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b; case '%': return a % b; case '^': return a ** b; } return undefined;
  };
  const callFn = (name, args, sc) => {
    const u = sc.fn(name);
    if (u) { const s2 = new Scope(u.sc); bindArgs(u.ps, args, s2, sc); return ev(u.e, s2); }
    const a = args.map((x) => x.v); const x = a[0];
    const M1 = { sin: (v) => Math.sin(v * D2R), cos: (v) => Math.cos(v * D2R), tan: (v) => Math.tan(v * D2R), asin: (v) => Math.asin(v) / D2R, acos: (v) => Math.acos(v) / D2R, atan: (v) => Math.atan(v) / D2R, sqrt: Math.sqrt, abs: Math.abs, sign: Math.sign, floor: Math.floor, ceil: Math.ceil, round: Math.round, exp: Math.exp, ln: Math.log, log: (v) => Math.log10(v) };
    if (M1[name]) return typeof x === 'number' ? M1[name](x) : undefined;
    switch (name) {
      case 'pow': return a[0] ** a[1]; case 'atan2': return Math.atan2(a[0], a[1]) / D2R;
      case 'min': case 'max': { const l = a.length === 1 && isVec(a[0]) ? a[0] : a; return name === 'min' ? Math.min(...l) : Math.max(...l); }
      case 'len': return typeof x === 'string' || isVec(x) ? x.length : undefined;
      case 'concat': return a.flatMap((v) => (isVec(v) ? v : [v]));
      case 'str': return a.map((v) => (isVec(v) ? '[' + v.join(', ') + ']' : String(v))).join('');
      case 'norm': return Math.hypot(...x); case 'cross': return [x[1] * a[1][2] - x[2] * a[1][1], x[2] * a[1][0] - x[0] * a[1][2], x[0] * a[1][1] - x[1] * a[1][0]];
      case 'is_undef': return x === undefined; case 'is_list': return isVec(x); case 'is_num': return typeof x === 'number'; case 'is_string': return typeof x === 'string'; case 'is_bool': return typeof x === 'boolean';
      case 'chr': return String.fromCharCode(x); case 'ord': return String(x).charCodeAt(0);
      case 'lookup': { const t = a[1]; if (!isVec(t) || !t.length) return undefined; if (x <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const f = (x - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return t[i - 1][1] + f * (t[i][1] - t[i - 1][1]); } return t[t.length - 1][1]; }
      case 'rands': { const [lo, hi, cnt] = a; return Array.from({ length: cnt }, () => lo + Math.random() * (hi - lo)); }
      case 'echo': case 'assert': return undefined;
    }
    warn('the function ' + name + '() is not known and returned undef'); return undefined;
  };
  function bindArgs(ps, args, s2, callerScope) {
    const pos = args.filter((x) => !x.n); let k = 0;
    for (const p of ps) { const named = args.find((x) => x.n === p.n); if (named) s2.v.set(p.n, named.v); else if (k < pos.length) s2.v.set(p.n, pos[k++].v); else s2.v.set(p.n, p.d ? ev(p.d, s2) : undefined); }
    for (const x of args) if (x.n && x.n[0] === '$') s2.v.set(x.n, x.v);
    void callerScope;
  }
  const evArgs = (a, sc) => a.map((x) => ({ n: x.n, v: ev(x.e, sc) }));
  function* range(r, sc) { const a = num(ev(r.a, sc)), c = num(ev(r.c, sc)); const st = r.full ? num(ev(r.step, sc), 1) : 1; if (!st) return; if (st > 0) for (let v = a; v <= c + 1e-9; v += st) yield v; else for (let v = a; v >= c - 1e-9; v += st) yield v; }
  const loopVals = (x) => (x && x.range ? [...x.range()] : isVec(x) ? x : x === undefined ? [] : typeof x === 'number' ? [x] : []);
  function iterate(a, sc, fn) {   // for (i = ..., j = ...)
    const rec = (k, s) => { if (k === a.length) return fn(s); const it = a[k]; const src = it.e.t === 'range' ? [...range(it.e, s)] : loopVals(ev(it.e, s)); for (const v of src) { tick(); const s2 = new Scope(s); s2.v.set(it.n, v); rec(k + 1, s2); } };
    rec(0, sc);
  }
  function comp(c, sc, out) {
    switch (c.t) {
      case 'cfor': iterate(c.a, sc, (s) => comp(c.body, s, out)); break;
      case 'cif': if (truthy(ev(c.c, sc))) comp(c.a, sc, out); else if (c.b) comp(c.b, sc, out); break;
      case 'clet': { const s2 = new Scope(sc); for (const x of c.a) s2.v.set(x.n, ev(x.e, s2)); comp(c.body, s2, out); break; }
      case 'ceach': { const v = ev(c.e, sc); for (const x of loopVals(v)) out.push(x); break; }
      default: out.push(ev(c, sc));
    }
  }
  function ev(e, sc) {
    tick();
    switch (e.t) {
      case 'lit': return e.v; case 'var': { if (e.n === 'PI') return Math.PI; const v = sc.get(e.n); if (v === undefined && !sc.fn(e.n) && ![...'$'].includes(e.n[0]) && false) warn('unknown variable ' + e.n); return v; }
      case 'neg': { const v = ev(e.e, sc); return isVec(v) ? v.map((x) => -x) : typeof v === 'number' ? -v : undefined; } case 'not': return !truthy(ev(e.e, sc));
      case 'bin': { if (e.op === '&&') return truthy(ev(e.l, sc)) && truthy(ev(e.r, sc)); if (e.op === '||') return truthy(ev(e.l, sc)) || truthy(ev(e.r, sc)); const a = ev(e.l, sc), b = ev(e.r, sc);
        switch (e.op) { case '==': return JSON.stringify(a) === JSON.stringify(b); case '!=': return JSON.stringify(a) !== JSON.stringify(b); case '<': return a < b; case '>': return a > b; case '<=': return a <= b; case '>=': return a >= b; } return arith(e.op, a, b); }
      case 'cond': return truthy(ev(e.c, sc)) ? ev(e.a, sc) : ev(e.b, sc);
      case 'vec': { const out = []; for (const it of e.items) { if (it.t === 'cfor' || it.t === 'cif' || it.t === 'clet' || it.t === 'ceach') comp(it, sc, out); else out.push(ev(it, sc)); } return out; }
      case 'range': return { range: () => range(e, sc) };
      case 'idx': { const v = ev(e.e, sc), i = ev(e.i, sc); if (isVec(v) && typeof i === 'number') return v[Math.floor(i)]; if (typeof v === 'string') return v[Math.floor(i)]; return undefined; }
      case 'mem': { const v = ev(e.e, sc); return isVec(v) ? v[{ x: 0, y: 1, z: 2 }[e.n]] : undefined; }
      case 'call': { if (e.f === null) { const f = ev(e.fe, sc); if (f && f.lambda) { const s2 = new Scope(f.sc); bindArgs(f.ps, evArgs(e.a, sc), s2, sc); return ev(f.e, s2); } return undefined; } const l = sc.get(e.f); if (l && l.lambda) { const s2 = new Scope(l.sc); bindArgs(l.ps, evArgs(e.a, sc), s2, sc); return ev(l.e, s2); } return callFn(e.f, evArgs(e.a, sc), sc); }
      case 'let': { const s2 = new Scope(sc); for (const x of e.a) s2.v.set(x.n, ev(x.e, s2)); return ev(e.e, s2); }
      case 'lambda': return { lambda: true, ps: e.ps, e: e.e, sc };
    }
    return undefined;
  }
  // ---- geometry
  // a geometry value: { d: 3, m: Manifold } | { d: 2, c: CrossSection }
  const g3 = (m) => ({ d: 3, m }), g2 = (c) => ({ d: 2, c });
  const sizeOf = (g) => (g.d === 3 ? g.m : g.c);
  function combine(list, op) {
    const l = list.filter(Boolean); if (!l.length) return null;
    const dims = new Set(l.map((x) => x.d)); let use = l; if (dims.size > 1) { warn('2D and 3D shapes were mixed in one operation: only the 3D shapes were kept'); use = l.filter((x) => x.d === 3); }
    if (use.length === 1) return use[0];
    const d = use[0].d; const parts = use.map(sizeOf);
    try {
      if (op === 'union') return d === 3 ? g3(Manifold.union(parts)) : g2(CrossSection.union(parts));
      if (op === 'intersection') return d === 3 ? g3(Manifold.intersection(parts)) : g2(CrossSection.intersection(parts));
      if (op === 'difference') return d === 3 ? g3(Manifold.difference(parts)) : g2(CrossSection.difference(parts));
      if (op === 'hull') return d === 3 ? g3(Manifold.hull(parts)) : g2(CrossSection.hull(parts));
    } catch (er) { throw new MeshFmtError('The geometry kernel refused an operation: ' + er.message); }
    return use[0];
  }
  function apply(g, f3, f2) { if (!g) return null; return g.d === 3 ? g3(f3(g.m)) : g2(f2(g.c)); }
  const vec3 = (v, d = 0) => (isVec(v) ? [num(v[0], d), num(v[1], d), num(v[2], d)] : typeof v === 'number' ? [v, v, v] : [d, d, d]);
  function argOf(args, names, pos) { for (const n of names) { const a = args.find((x) => x.n === n); if (a) return a.v; } const p = args.filter((x) => !x.n); return p[pos] ? p[pos].v : undefined; }
  function poly2(points, paths) {
    const pts = points.map((q) => [num(q[0]), num(q[1])]); const loops = paths && paths.length ? paths.map((pa) => pa.map((i) => pts[i])) : [pts];
    return CrossSection.ofPolygons ? CrossSection.ofPolygons(loops) : new CrossSection(loops, 'EvenOdd');
  }
  function builtin(name, args, kids, sc) {
    const r = (k) => k;
    switch (name) {
      case 'cube': { const s = argOf(args, ['size'], 0); const c = truthy(argOf(args, ['center'], 1)); const v = vec3(s === undefined ? 1 : s, 1); if (v.some((x) => x <= 0)) return null; return g3(Manifold.cube(v, c)); }
      case 'sphere': { let rr = argOf(args, ['r'], 0); const d = args.find((x) => x.n === 'd'); if (d) rr = d.v / 2; rr = num(rr, 1); if (rr <= 0) return null; const fn = fragments(sc, rr); return g3(Manifold.sphere(rr, fn)); }
      case 'cylinder': {
        const h = num(argOf(args, ['h'], 0), 1), find = (n) => args.find((x) => x.n === n); let r1 = find('r1') ? find('r1').v : find('d1') ? find('d1').v / 2 : undefined, r2 = find('r2') ? find('r2').v : find('d2') ? find('d2').v / 2 : undefined;
        let rr = find('r') ? find('r').v : find('d') ? find('d').v / 2 : undefined; const pos = args.filter((x) => !x.n); if (rr === undefined && pos[1] !== undefined && r1 === undefined) rr = pos[1].v; if (r1 === undefined) r1 = rr === undefined ? 1 : rr; if (r2 === undefined) r2 = rr === undefined ? r1 : rr;
        if (pos[2] !== undefined && find('r2') === undefined && find('r') === undefined) { r1 = num(pos[1].v, 1); r2 = num(pos[2].v, 1); }
        const c = truthy(argOf(args, ['center'], 3)); const fn = fragments(sc, Math.max(r1, r2)); if (h <= 0) return null; return g3(Manifold.cylinder(h, r1, r2, fn, c));
      }
      case 'polyhedron': {
        const pts = argOf(args, ['points'], 0), faces = argOf(args, ['faces', 'triangles'], 1); if (!isVec(pts) || !isVec(faces)) return null;
        const vp = new Float32Array(pts.length * 3); pts.forEach((q, i) => { vp[i * 3] = num(q[0]); vp[i * 3 + 1] = num(q[1]); vp[i * 3 + 2] = num(q[2]); });
        const tv = []; for (const f of faces) { for (let k = 1; k + 1 < f.length; k++) tv.push(f[0], f[k + 1], f[k]); }   // OpenSCAD faces are clockwise seen from outside; ours counter-clockwise
        try { return g3(new Manifold(new M.Mesh({ numProp: 3, vertProperties: vp, triVerts: Uint32Array.from(tv) }))); } catch (er) { warn('a polyhedron was not a closed solid and was left out'); return null; }
      }
      case 'circle': { let rr = argOf(args, ['r'], 0); const d = args.find((x) => x.n === 'd'); if (d) rr = d.v / 2; rr = num(rr, 1); return g2(CrossSection.circle(rr, fragments(sc, rr))); }
      case 'square': { const s = argOf(args, ['size'], 0); const c = truthy(argOf(args, ['center'], 1)); const v = isVec(s) ? [num(s[0], 1), num(s[1], 1)] : [num(s, 1), num(s, 1)]; return g2(CrossSection.square(v, c)); }
      case 'polygon': { const pts = argOf(args, ['points'], 0); const paths = argOf(args, ['paths'], 1); if (!isVec(pts)) return null; return g2(poly2(pts, paths)); }
      case 'union': case 'group': case 'render': return combine(kids, 'union');
      case 'intersection': return combine(kids, 'intersection');
      case 'difference': { const l = kids.filter(Boolean); if (!l.length) return null; return combine(l, 'difference'); }
      case 'hull': return combine(kids.length ? [combine(kids, 'union')] : [], 'union') && (() => { const u = combine(kids, 'union'); if (!u) return null; try { return u.d === 3 ? g3(u.m.hull()) : g2(u.c.hull()); } catch { return u; } })();
      case 'minkowski': warn('minkowski() was read as a union'); return combine(kids, 'union');
      case 'translate': { const v = vec3(argOf(args, ['v'], 0)); return apply(combine(kids, 'union'), (m) => m.translate(v), (c) => c.translate([v[0], v[1]])); }
      case 'scale': { const s = argOf(args, ['v'], 0); const v = isVec(s) ? [num(s[0], 1), num(s[1], 1), num(s[2], 1)] : [num(s, 1), num(s, 1), num(s, 1)]; return apply(combine(kids, 'union'), (m) => m.scale(v), (c) => c.scale([v[0], v[1]])); }
      case 'mirror': { const v = vec3(argOf(args, ['v'], 0)); const n = Math.hypot(...v) || 1; const u = v.map((x) => x / n); return apply(combine(kids, 'union'), (m) => m.mirror(u), (c) => c.mirror([u[0], u[1]])); }
      case 'rotate': {
        const a = argOf(args, ['a'], 0), v = argOf(args, ['v'], 1);
        const g = combine(kids, 'union'); if (!g) return null;
        if (isVec(a)) { const e = vec3(a); return apply(g, (m) => m.rotate(e), (c) => c.rotate(e[2])); }
        const ang = num(a); if (isVec(v)) { const ax = vec3(v); const mt = axisAngle(ax, ang * D2R); return apply(g, (m) => m.transform(mt), (c) => c.rotate(ang)); }
        return apply(g, (m) => m.rotate([0, 0, ang]), (c) => c.rotate(ang));
      }
      case 'multmatrix': { const m = argOf(args, ['m'], 0); if (!isVec(m)) return combine(kids, 'union'); const a = new Array(16).fill(0); for (let rI = 0; rI < 4; rI++) for (let c = 0; c < 4; c++) a[c * 4 + rI] = num(m[rI] && m[rI][c], rI === c ? 1 : 0); return apply(combine(kids, 'union'), (mm) => mm.transform(a), (c2) => c2); }
      case 'color': return combine(kids, 'union');
      case 'offset': { const g = combine(kids, 'union'); if (!g || g.d !== 2) return g; const rr = args.find((x) => x.n === 'r'), dd = args.find((x) => x.n === 'delta') || args.find((x) => !x.n); const chamfer = truthy(args.find((x) => x.n === 'chamfer')?.v); const d = rr ? rr.v : num(dd && dd.v); return g2(g.c.offset(d, rr ? 'Round' : (chamfer ? 'Bevel' : 'Miter'), 2, fragments(sc, Math.abs(d) || 1))); }
      case 'linear_extrude': {
        const g = combine(kids, 'union'); if (!g) return null; if (g.d !== 2) { warn('linear_extrude() needs a 2D shape'); return g; }
        const h = num(argOf(args, ['height'], 0), 1), tw = num(args.find((x) => x.n === 'twist')?.v), sl = Math.max(1, num(args.find((x) => x.n === 'slices')?.v, tw ? Math.ceil(Math.abs(tw) / 5) : 1)), sc2 = args.find((x) => x.n === 'scale')?.v; const c = truthy(args.find((x) => x.n === 'center')?.v);
        const top = isVec(sc2) ? [num(sc2[0], 1), num(sc2[1], 1)] : sc2 === undefined ? [1, 1] : [sc2, sc2];
        let m = Manifold.extrude(g.c, h, sl - (sl > 1 ? 1 : 0), -tw, top); if (c) m = m.translate([0, 0, -h / 2]); return g3(m);
      }
      case 'rotate_extrude': { const g = combine(kids, 'union'); if (!g || g.d !== 2) return g; const ang = num(args.find((x) => x.n === 'angle')?.v, 360); const bb = g.c.bounds(); const rr = Math.max(Math.abs(bb.max[0]), Math.abs(bb.min[0])); return g3(Manifold.revolve(g.c, fragments(sc, rr), ang)); }
      case 'projection': case 'text': case 'import': case 'surface': case 'resize': case 'children': break;
      default: return undefined;
    }
    warn(name + '() is not run'); return combine(kids, 'union');
  }
  function axisAngle(ax, a) { const l = Math.hypot(...ax) || 1; const [x, y, z] = ax.map((v) => v / l); const c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1]; }
  // ---- statements → geometry list
  function run(stmts, sc, children) {
    const out = [];
    for (const s of stmts) if (s.t === 'fn') sc.fns.set(s.n, { ps: s.ps, e: s.e, sc }); else if (s.t === 'mod') sc.mods.set(s.n, { ps: s.ps, body: s.body, sc });
    for (const s of stmts) { const g = exec(s, sc, children); if (g) out.push(...(Array.isArray(g) ? g : [g])); }
    return out;
  }
  function exec(s, sc, children) {
    tick();
    switch (s.t) {
      case 'asg': sc.v.set(s.n, ev(s.e, sc)); return null;
      case 'fn': case 'mod': return null;
      case 'inc': warn(s.k + ' of other files is not followed'); return null;
      case 'block': return run(s.b, new Scope(sc), children);
      case 'if': return truthy(ev(s.c, sc)) ? exec(s.a, sc, children) : s.b ? exec(s.b, sc, children) : null;
      case 'letS': { const s2 = new Scope(sc); for (const x of s.a) s2.v.set(x.n, ev(x.e, s2)); return exec(s.body, s2, children); }
      case 'for': { const outs = []; iterate(s.a, sc, (s2) => { const g = exec(s.body, s2, children); if (g) outs.push(...(Array.isArray(g) ? g : [g])); }); if (s.k === 'intersection_for') return [combine(outs, 'intersection')].filter(Boolean); return outs; }
      case 'inst': {
        if (s.mod.includes('*')) return null; if (s.mod.includes('%')) return null;
        const args = evArgs(s.a, sc);
        const kidGeo = () => { if (!s.c) return []; const g = exec(s.c, sc, children); return Array.isArray(g) ? g.filter(Boolean) : g ? [g] : []; };
        if (s.n === 'children') { if (!children) return null; const ix = args[0] ? args[0].v : undefined; return ix === undefined ? children.slice() : children[Math.floor(num(ix))] ? [children[Math.floor(num(ix))]] : null; }
        if (s.n === 'echo' || s.n === 'assert') return null;
        const um = sc.mod(s.n);
        if (um) { const s2 = new Scope(um.sc); bindArgs(um.ps, args, s2, sc); for (const [k, v] of sc.v) if (k[0] === '$' && !s2.v.has(k)) s2.v.set(k, v); const ks = kidGeo(); const r = exec(um.body, s2, ks); return r; }
        const ks = kidGeo(); const b = builtin(s.n, args, ks, sc);
        if (b === undefined) { warn('the module ' + s.n + '() is not known and was skipped'); return null; }
        return b;
      }
    }
    return null;
  }
  const root = new Scope(null); const top = run(ast, root, null).filter(Boolean);
  const result = combine(top, 'union');
  if (!result) throw bad('OpenSCAD', 'the script makes no geometry');
  let man = result.m; if (result.d === 2) { warn('the script makes only a 2D shape: it was extruded 1 mm so it can be seen'); man = Manifold.extrude(result.c, 1); }
  const mesh = man.getMesh(); const np = mesh.numProp, nv = mesh.vertProperties.length / np; const P = new Float64Array(nv * 3);
  for (let i = 0; i < nv; i++) { P[i * 3] = mesh.vertProperties[i * np]; P[i * 3 + 1] = mesh.vertProperties[i * np + 1]; P[i * 3 + 2] = mesh.vertProperties[i * np + 2]; }
  const nt = mesh.triVerts.length / 3; if (!nt) throw bad('OpenSCAD', 'the result has no faces');
  S.meshes.push({ name: 'OpenSCAD', P, counts: new Int32Array(nt).fill(3), idx: Int32Array.from(mesh.triVerts) });
  S.info.steps = budget.steps; note(S, 'color() is not applied; text() is not run');
  return S;
}
