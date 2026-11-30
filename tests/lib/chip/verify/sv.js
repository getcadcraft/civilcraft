/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sv.js — a SystemVerilog reader for the subset the formal and random checks understand (0.12 EC.16.2). Our own recursive-descent
 * parser on the add-on's tokenizer (lib/chip/hdl/verilog.js), written from the language as published. Unlike the design reader there,
 * this one keeps the full meaning of every expression and statement (the checks need it).
 *
 *   parseSv(text, { file, defines, include }) → { modules: Map, packages: Map, problems: [{ code, text, severity, line, col }] }
 *
 * Read: modules with ANSI or old-style ports and #(parameter …) lists; packages (parameters, typedefs, functions) with import pkg::*
 * and pkg::name; logic / bit / reg / wire / int / byte / integer, signed, packed dimensions (more than one: the last varies fastest),
 * unpacked arrays with constant bounds; typedef enum (explicit and counting values), typedef struct packed, typedef of a vector;
 * assign; always_ff / always_comb / always_latch / always @(posedge clk [or negedge rst]) / always @(*); if, case, casez, casex, unique,
 * priority, for with constant bounds, while with constant bounds, begin / end with labels; blocking, non-blocking and compound
 * assignment, ++ and --; functions and tasks without timing (automatic or not); generate for / if / case with genvar; module
 * instances with parameter overrides (named, ordered) and ports (named, ordered, .name, .*); concurrent and immediate assert, assume
 * and cover, named properties, sequences with ##N and ##[m:n], |-> and |=>, [*n], disable iff, $past, $rose, $fell, $stable,
 * $changed; the operators of the language, inside, casts, replication, indexed part selects, $clog2, $bits, $countones, $onehot,
 * $onehot0, $signed, $unsigned.
 * Not read (reported, never silently wrong): interfaces, classes, program blocks, clocking blocks, unions, dynamic and associative
 * arrays, strings, real numbers, delays other than in assertions, fork / join, wait, force / release, user-defined primitives,
 * liveness operators (s_eventually, until), local variables in sequences, first_match, throughout, within, intersect.
 */
import { tokenize, preprocess } from '../hdl/verilog.js';
import { msg } from '../messages.js';

const P = (code, text, severity, t) => ({ code, text, severity, line: t?.line, col: t?.col });
class Stop extends Error {}

const BINPREC = [['||'], ['&&'], ['|'], ['^', '~^', '^~'], ['&'], ['==', '!=', '===', '!==', '==?', '!=?'], ['<', '<=', '>', '>=', 'inside'], ['<<', '>>', '<<<', '>>>'], ['+', '-'], ['*', '/', '%'], ['**']];
const NETTYPES = new Set(['wire', 'reg', 'logic', 'bit', 'tri', 'supply0', 'supply1', 'var']);
const INTTYPES = { int: 32, integer: 32, byte: 8, shortint: 16, longint: 64 };

export function parseSv(text, opts = {}) {
  const file = opts.file || '', problems = [];
  const lx = tokenize(text, file); for (const p of lx.problems) problems.push(P(p.code, p.text || p.code, 'error', p));
  const toks = preprocess(lx.tokens, opts, file, []);
  let i = 0;
  const peek = (k = 0) => toks[Math.min(i + k, toks.length - 1)], at = (v, k = 0) => { const t = peek(k); return (t.t === 'op' || t.t === 'kw' || t.t === 'id' || t.t === 'dir') && t.v === v; };
  const next = () => toks[Math.min(i++, toks.length - 1)];
  const fail = (what) => { const t = peek(); problems.push(P('sv.syntax', t.t === 'eof' ? msg('chip.say.verify.sv.expected_at_end', { what }) : msg('chip.say.verify.sv.expected_near', { what, token: t.v }), 'error', t)); throw new Stop(); };
  const accept = (v) => { if (at(v)) { next(); return true; } return false; };
  const expect = (v, what) => { if (!accept(v)) fail(what || '"' + v + '"'); };
  const ident = (what = 'a name') => { const t = peek(); if (t.t !== 'id') fail(what); next(); return t.v; };
  const adjacent = (a, b) => a.line === b.line && a.col + a.v.length === b.col;
  const unsupported = (what, t = peek()) => problems.push(P('sv.unsupported', msg('chip.say.verify.sv.is_not_read_it_is_skipped', { what }), 'warning', t));
  const skipTo = (end) => { let depth = 0; while (peek().t !== 'eof') { const t = peek(); if (end === ';' && at(';') && depth === 0) { next(); return; } if (t.t === 'kw' && t.v === end && depth === 0) { next(); return; } next(); } };

  // ------------------------------------------------------------ expressions
  const implication = () => (at('|') && at('->', 1) && adjacent(peek(), peek(1))) || (at('|=') && at('>', 1) && adjacent(peek(), peek(1)));
  function primary() {
    const t = peek();
    if (t.t === 'num' && t.fill) { next(); return { k: 'fill', bit: t.fill, line: t.line }; }
    if (t.t === 'num') { next(); return { k: 'num', bits: t.bits, width: t.width, signed: !!t.signed, unsized: !!t.unsized, line: t.line }; }
    if (t.t === 'str') { next(); return { k: 'str', value: t.v }; }
    if (at("'") && /^[01xz]$/i.test(peek(1).v || '')) { next(); return { k: 'fill', bit: next().v.toLowerCase() }; }
    if (t.t === 'op' && t.v === '(') { next(); const e = expr(); expect(')'); return { k: 'par', e }; }
    if (t.t === 'op' && t.v === '{') {
      next(); const first = expr();
      if (at('{')) { next(); const parts = [expr()]; while (accept(',')) parts.push(expr()); expect('}'); expect('}'); return { k: 'rep', n: first, parts }; }
      const parts = [first]; while (accept(',')) parts.push(expr()); expect('}'); return { k: 'cat', parts };
    }
    if (t.t === 'sys') {
      next(); const args = []; if (accept('(')) { if (!at(')')) { do args.push(sysArg()); while (accept(',')); } expect(')'); }
      return { k: 'sys', name: t.v, args, line: t.line };
    }
    if (t.t === 'kw' && (t.v === 'signed' || t.v === 'unsigned') && at("'", 1)) { next(); next(); expect('('); const e = expr(); expect(')'); return { k: 'cast', type: { signed: t.v === 'signed', width: null }, e }; }
    if (t.t === 'id' || (t.t === 'kw' && (INTTYPES[t.v] || NETTYPES.has(t.v)) && at("'", 1))) {
      next(); let e;
      if (at("'") && at('(', 1)) { next(); next(); const x = expr(); expect(')'); return { k: 'cast', type: { name: t.v }, e: x }; }
      if (at('::')) { next(); const n = ident(); e = { k: 'scope', pkg: t.v, name: n, line: t.line }; }
      else if (at('(')) { next(); const args = []; if (!at(')')) do args.push(expr()); while (accept(',')); expect(')'); return { k: 'call', name: t.v, args, line: t.line }; }
      else e = { k: 'id', name: t.v, line: t.line, col: t.col };
      return e;
    }
    return fail(msg('chip.say.verify.sv.an_expression'));
  }
  function sysArg() { if (at('{') || peek().t !== 'id' || !(at(',', 1) || at(')', 1))) return expr(); return expr(); }
  function postfix() {
    let e = primary();
    for (;;) {
      if (at('[')) {
        next(); const a = expr();
        if (accept(':')) { const b = expr(); expect(']'); e = { k: 'sel', base: e, msb: a, lsb: b }; }
        else if (at('+') && at(':', 1) || at('-') && at(':', 1)) { const dir = next().v; next(); const w = expr(); expect(']'); e = { k: 'psel', base: e, start: a, width: w, dir }; }
        else if (at('+:')) { next(); const w = expr(); expect(']'); e = { k: 'psel', base: e, start: a, width: w, dir: '+' }; }
        else if (at('-:')) { next(); const w = expr(); expect(']'); e = { k: 'psel', base: e, start: a, width: w, dir: '-' }; }
        else { expect(']'); e = { k: 'idx', base: e, i: a }; }
      } else if (at('.') && peek(1).t === 'id') { next(); e = { k: 'field', base: e, name: next().v }; }
      else if (at("'") && at('(', 1) && (e.k === 'id' || e.k === 'scope')) { next(); next(); const x = expr(); expect(')'); e = { k: 'cast', type: { name: e.name }, e: x }; }
      else return e;
    }
  }
  function unary() {
    const t = peek();
    if (t.t === 'op' && ['!', '~', '-', '+', '&', '|', '^', '~&', '~|', '~^', '^~'].includes(t.v)) { next(); return { k: 'un', op: t.v, a: unary() }; }
    return postfix();
  }
  function binary(level) {
    if (level >= BINPREC.length) return unary();
    let a = binary(level + 1);
    for (;;) {
      const t = peek(); let op = null;
      if ((t.t === 'op' || t.t === 'id') && BINPREC[level].includes(t.v) && !(t.v === '|' && implication())) op = t.v;
      if (!op) return a;
      if (op === 'inside') { next(); expect('{'); const set = []; do { if (at('[')) { next(); const lo = expr(); expect(':'); const hi = expr(); expect(']'); set.push({ range: [lo, hi] }); } else set.push(expr()); } while (accept(',')); expect('}'); a = { k: 'inside', e: a, set }; continue; }
      next(); const b = binary(level + 1); a = { k: 'bin', op, a, b };
    }
  }
  function expr() {
    const c = binary(0);
    if (at('?')) { next(); const a = expr(); expect(':'); const b = expr(); return { k: 'cond', c, a, b }; }
    return c;
  }
  const range = () => { expect('['); const msb = expr(); expect(':'); const lsb = expr(); expect(']'); return { msb, lsb }; };

  // ------------------------------------------------------------ properties and sequences
  /** seq := term { ##N term | ##[m:n] term } ; a term may carry [*n]. → { steps: [{ delay: [lo, hi], e }], lead: [lo, hi] | null } */
  function sequence() {
    const steps = []; let lead = null, delay = [0, 0];
    const parseDelay = () => { expect('#'); expect('#'); if (accept('[')) { const lo = expr(); expect(':'); const hi = expr(); expect(']'); return [lo, hi]; } const n = peek().t === 'num' ? primary() : (at('(') ? postfix() : primary()); return [n, n]; };
    if (at('#') && at('#', 1)) { lead = parseDelay(); delay = lead; }
    for (;;) {
      let e = expr(), rep = null;
      if (at('[') && at('*', 1)) { next(); next(); const n = expr(); let hi = n; if (accept(':')) hi = expr(); expect(']'); rep = [n, hi]; }
      steps.push({ delay, e, rep });
      if (at('#') && at('#', 1)) { delay = parseDelay(); continue; }
      return { steps, lead };
    }
  }
  function property() {
    let disable = null, clock = null;
    if (at('@')) { next(); expect('('); const edge = at('posedge') || at('negedge') ? next().v : null; const sig = expr(); expect(')'); clock = { edge, sig }; }
    if (at('disable')) { next(); if (!accept('iff')) fail('"iff"'); expect('('); disable = expr(); expect(')'); }
    const lhs = sequence();
    if (implication()) { let overlap = true; if (at('|')) { next(); next(); } else { next(); next(); overlap = false; } const rhs = sequence(); return { clock, disable, ante: lhs, cons: rhs, overlap }; }
    return { clock, disable, ante: null, cons: lhs, overlap: true };
  }

  // ------------------------------------------------------------ types, declarations
  function typeSpec() {
    // returns { base, signed, dims: [{msb,lsb}], name?, enum?, struct? }
    const t = peek();
    if (t.t === 'kw' && t.v === 'enum') {
      next(); let base = { dims: [] }; if (!at('{')) base = typeSpec();
      expect('{'); const items = []; do { const n = ident(msg('chip.say.verify.sv.an_enum_name')); let range2 = null, val = null; if (at('[')) { next(); const a = expr(); let b = a; if (accept(':')) b = expr(); expect(']'); range2 = [a, b]; } if (accept('=')) val = expr(); items.push({ name: n, val, range: range2 }); } while (accept(',')); expect('}');
      return { ...base, enumItems: items };
    }
    if (t.t === 'kw' && t.v === 'struct') {
      next(); accept('packed'); const signed = accept('signed'); expect('{'); const fields = [];
      while (!at('}')) { const ft = typeSpec(); do { const n = ident(msg('chip.say.verify.sv.a_field_name')); fields.push({ name: n, type: ft }); } while (accept(',')); expect(';'); }
      expect('}'); return { struct: fields, signed, dims: [] };
    }
    if (t.t === 'kw' && t.v === 'union') { unsupported('A union'); skipTo('}'); return { dims: [] }; }
    let base = null, signed = false, name = null, width = null;
    if (t.t === 'kw' && NETTYPES.has(t.v)) { next(); base = t.v; }
    else if (t.t === 'kw' && INTTYPES[t.v]) { next(); base = t.v; width = INTTYPES[t.v]; signed = t.v !== 'integer' ? true : true; }
    else if (t.t === 'id' && !at('(', 1) && (peek(1).t === 'id' || at('[', 1) || (at('::', 1)))) { next(); name = t.v; if (at('::')) { next(); name = t.v + '::' + ident(); } }
    else if (t.t === 'kw' && t.v === 'signed' ) { base = 'logic'; }
    else return null;
    if (accept('signed')) signed = true; else if (accept('unsigned')) signed = false;
    const dims = []; while (at('[') && !(at('*', 1))) dims.push(range());
    return { base, signed, name, width, dims };
  }
  function declTail(ts, out, kind = 'net') {
    // names with optional unpacked dims and initial values
    do {
      const n = ident('a name'); const unp = []; while (at('[')) { next(); const a = expr(); let b = null; if (accept(':')) b = expr(); expect(']'); unp.push({ a, b }); }
      let init = null; if (accept('=')) init = expr();
      out.push({ k: 'decl', name: n, type: ts, unp, init, kind, line: peek().line });
    } while (accept(','));
  }
  function typedef(items) {
    next(); const ts = typeSpec(); if (!ts) fail('a type'); const name = ident(msg('chip.say.verify.sv.a_type_name')); expect(';');
    items.push({ k: 'typedef', name, type: ts });
  }
  function params(out, local) {
    const lp = local; next();
    // optional type
    let ts = null; if ((peek().t === 'kw' && (INTTYPES[peek().v] || NETTYPES.has(peek().v) || peek().v === 'signed')) || (peek().t === 'id' && peek(1).t === 'id')) ts = typeSpec();
    do { const n = ident(msg('chip.say.verify.sv.a_parameter_name')); let dims = []; while (at('[')) { next(); expr(); expect(']'); } expect('='); out.push({ k: 'param', name: n, e: expr(), local: lp, type: ts }); } while (accept(',') && !(at('parameter') || at('localparam')));
    return;
  }

  // ------------------------------------------------------------ statements
  function lvalue() { return postfix(); }
  function statement() {
    const t = peek();
    if (t.t === 'kw') switch (t.v) {
      case 'begin': { next(); if (accept(':')) ident(); const body = []; while (!at('end')) { if (peek().t === 'eof') fail('end'); const d = blockDecl(); if (d) body.push(...d); else body.push(statement()); } next(); if (accept(':')) ident(); return { k: 'block', body }; }
      case 'if': { next(); expect('('); const c = expr(); expect(')'); const a = statement(); let b = null; if (accept('else')) b = statement(); return { k: 'if', c, a, b, line: t.line }; }
      case 'unique': case 'priority': { next(); if (at('if')) return statement(); return statement(); }
      case 'case': case 'casez': case 'casex': {
        next(); expect('('); const sel = expr(); expect(')'); const items = []; let def = null;
        while (!at('endcase')) {
          if (peek().t === 'eof') fail('endcase');
          if (at('default')) { next(); accept(':'); def = statement(); continue; }
          const labels = []; do labels.push(expr()); while (accept(',')); expect(':'); items.push({ labels, body: statement() });
        }
        next(); return { k: 'case', kind: t.v, sel, items, def, line: t.line };
      }
      case 'for': {
        next(); expect('('); let init = null;
        if (peek().t === 'kw' && (INTTYPES[peek().v] || NETTYPES.has(peek().v))) { const ty = typeSpec(); const n = ident(); expect('='); init = { k: 'asg', lhs: { k: 'id', name: n }, rhs: expr(), nb: false, declare: ty }; }
        else init = simpleAssign();
        expect(';'); const cond = expr(); expect(';'); const step = simpleAssign(); expect(')'); const body = statement();
        return { k: 'for', init, cond, step, body, line: t.line };
      }
      case 'while': { next(); expect('('); const cond = expr(); expect(')'); return { k: 'while', cond, body: statement(), line: t.line }; }
      case 'repeat': { next(); expect('('); const n = expr(); expect(')'); return { k: 'repeat', n, body: statement() }; }
      case 'return': { next(); let e = null; if (!at(';')) e = expr(); expect(';'); return { k: 'return', e }; }
      case 'forever': case 'fork': case 'wait': case 'disable': { unsupported('"' + t.v + '"'); skipTo(';'); return { k: 'null' }; }
      default: break;
    }
    if (t.t === 'id' && t.v === 'assert' || t.t === 'id' && (t.v === 'assume' || t.v === 'cover') && at('(', 1)) {
      next(); const kind = t.v; expect('('); const c = expr(); expect(')'); let els = null; if (accept('else')) els = statement(); else expect(';');
      return { k: 'assertion', kind, c, immediate: true, line: t.line, els };
    }
    if (t.t === 'id' && at(':', 1) && peek(2).t === 'id' && (peek(2).v === 'assert' || peek(2).v === 'assume' || peek(2).v === 'cover')) { next(); next(); return statement(); }
    if (t.t === 'sys') { next(); if (accept('(')) { let d = 1; while (d && peek().t !== 'eof') { if (at('(')) d++; if (at(')')) d--; next(); } } accept(';'); return { k: 'null' }; }
    if (accept(';')) return { k: 'null' };
    if (at('#')) { unsupported(msg('chip.say.verify.sv.a_delay_in_a_statement')); next(); next(); return statement(); }
    if (at('@')) { unsupported(msg('chip.say.verify.sv.an_event_control_inside_a_statement')); skipTo(';'); return { k: 'null' }; }
    if (t.t === 'id' && at('(', 1)) { next(); next(); const args = []; if (!at(')')) do args.push(expr()); while (accept(',')); expect(')'); expect(';'); return { k: 'taskcall', name: t.v, args, line: t.line }; }
    const s = simpleAssign(); expect(';', '";" after the assignment'); return s;
  }
  function simpleAssign() {
    const t = peek(), lv = lvalue();
    if (at('++') || at('--')) { const op = next().v; return { k: 'asg', lhs: lv, rhs: { k: 'bin', op: op === '++' ? '+' : '-', a: lv, b: { k: 'num', bits: '00000000000000000000000000000001', width: 32, unsized: true } }, nb: false, line: t.line }; }
    const o = peek(); if (!(o.t === 'op' && ['=', '<=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '<<<=', '>>>='].includes(o.v))) fail('"=" or "<=" in an assignment');
    next(); if (at('#')) { next(); next(); }
    let rhs = expr();
    if (o.v !== '=' && o.v !== '<=') rhs = { k: 'bin', op: o.v.slice(0, -1), a: lv, b: rhs };
    return { k: 'asg', lhs: lv, rhs, nb: o.v === '<=', line: t.line };
  }
  function blockDecl() {
    const t = peek();
    if (t.t === 'kw' && (NETTYPES.has(t.v) || INTTYPES[t.v]) && !at("'", 1)) { const ts = typeSpec(); const out = []; declTail(ts, out, 'local'); expect(';'); return out; }
    if (t.t === 'id' && peek(1).t === 'id' && !at('(', 1) && !at('=', 1) && (at(';', 2) || at(',', 2) || at('=', 2) || at('[', 2))) { const ts = typeSpec(); if (ts) { const out = []; declTail(ts, out, 'local'); expect(';'); return out; } }
    if (t.t === 'kw' && t.v === 'typedef') { const o = []; typedef(o); return o; }
    return null;
  }

  // ------------------------------------------------------------ module items
  function funcDecl(items) {
    const kw = next().v; accept('automatic'); accept('static'); let ret = null;
    if (kw === 'function') { if (at('void')) next(); else ret = typeSpec() || (at('[') ? { base: 'logic', dims: [range()] } : null); }
    const name = ident(msg('chip.say.verify.sv.a_function_name')); const args = [];
    const addArgs = (ts, dir) => { do { const n = ident(msg('chip.say.verify.sv.an_argument_name')); args.push({ name: n, type: ts, dir }); } while (accept(',') && peek().t === 'id' && !at('input', 1)); };
    if (accept('(')) {
      if (!at(')')) { let dir = 'input', ts = { base: 'logic', dims: [] }; do { if (at('input') || at('output') || at('inout') || at('ref')) dir = next().v; const t2 = typeSpec(); if (t2) ts = t2; const n = ident(msg('chip.say.verify.sv.an_argument_name')); args.push({ name: n, type: ts, dir }); } while (accept(',')); }
      expect(')');
    }
    expect(';'); const body = [], decls = [];
    while (!at(kw === 'function' ? 'endfunction' : 'endtask')) {
      if (peek().t === 'eof') fail('end' + kw);
      if (at('input') || at('output') || at('inout')) { const dir = next().v; const ts = typeSpec() || { base: 'logic', dims: [] }; do { args.push({ name: ident(), type: ts, dir }); } while (accept(',')); expect(';'); continue; }
      const d = blockDecl(); if (d) { decls.push(...d); continue; }
      body.push(statement());
    }
    next(); if (accept(':')) ident();
    items.push({ k: 'function', name, ret, args, decls, body, task: kw === 'task' });
  }
  function item(items, inGen = false) {
    const t = peek();
    if (t.t === 'kw') switch (t.v) {
      case 'parameter': case 'localparam': { const local = t.v === 'localparam'; params(items, local); expect(';'); return; }
      case 'typedef': return typedef(items);
      case 'import': { next(); const pkg = ident(); expect('::'); const name = at('*') ? next().v : ident(); expect(';'); items.push({ k: 'import', pkg, name }); return; }
      case 'assign': { next(); do { const lhs = lvalue(); expect('='); items.push({ k: 'assign', lhs, rhs: expr(), line: t.line }); } while (accept(',')); expect(';'); return; }
      case 'always': case 'always_ff': case 'always_comb': case 'always_latch': {
        next(); let sens = null;
        if (t.v === 'always' || t.v === 'always_ff' || t.v === 'always_latch') if (at('@')) {
          next(); sens = [];
          if (at('*')) next(); else if (at('(') && at('*', 1)) { next(); next(); expect(')'); sens = null; }
          else { expect('('); do { let edge = null; if (at('posedge') || at('negedge')) edge = next().v; sens.push({ edge, sig: expr() }); } while (accept('or') || accept(',')); expect(')'); }
        }
        items.push({ k: 'always', kind: t.v, sens, body: statement(), line: t.line }); return;
      }
      case 'initial': { next(); const body = statement(); items.push({ k: 'initial', body }); return; }
      case 'function': case 'task': return funcDecl(items);
      case 'generate': { next(); while (!at('endgenerate')) { if (peek().t === 'eof') fail('endgenerate'); item(items, true); } next(); return; }
      case 'genvar': { next(); do ident(); while (accept(',')); expect(';'); return; }
      case 'for': if (inGen || true) {
        next(); expect('('); if (at('genvar')) next(); const v = ident(); expect('='); const init = expr(); expect(';'); const cond = expr(); expect(';');
        const sv = ident(); let step; if (at('++')) { next(); step = { k: 'bin', op: '+', a: { k: 'id', name: sv }, b: { k: 'num', bits: '1'.padStart(32, '0'), width: 32, unsigned: true, unsized: true } }; } else if (at('--')) { next(); step = { k: 'bin', op: '-', a: { k: 'id', name: sv }, b: { k: 'num', bits: '1'.padStart(32, '0'), width: 32, unsized: true } }; } else { const o = next().v; const r = expr(); step = o === '=' ? r : { k: 'bin', op: o.slice(0, -1), a: { k: 'id', name: sv }, b: r }; }
        expect(')'); const body = genBody(); items.push({ k: 'genfor', v, init, cond, step, body, line: t.line }); return;
      }
      case 'if': { next(); expect('('); const c = expr(); expect(')'); const a = genBody(); let b = null; if (accept('else')) b = genBody(); items.push({ k: 'genif', c, a, b }); return; }
      case 'case': { next(); expect('('); const sel = expr(); expect(')'); const cs = []; let def = null; while (!at('endcase')) { if (at('default')) { next(); accept(':'); def = genBody(); continue; } const ls = []; do ls.push(expr()); while (accept(',')); expect(':'); cs.push({ labels: ls, body: genBody() }); } next(); items.push({ k: 'gencase', sel, items: cs, def }); return; }
      case 'specify': unsupported(msg('chip.say.verify.sv.a_specify_block')); skipTo('endspecify'); return;
      case 'interface': case 'program': case 'class': case 'clocking': unsupported('A ' + t.v); skipTo('end' + t.v); return;
      case 'initial': return;
      default: break;
    }
    if (t.t === 'kw' && (NETTYPES.has(t.v) || INTTYPES[t.v] || t.v === 'signed')) { const ts = typeSpec(); const out = []; declTail(ts, out); expect(';'); items.push(...out); return; }
    if (t.t === 'id' && (t.v === 'assert' || t.v === 'assume' || t.v === 'cover' || (at(':', 1) && ['assert', 'assume', 'cover'].includes(peek(2).v)))) {
      let label = null; if (at(':', 1)) { label = next().v; next(); }
      const kind = next().v; expect('property'); expect('('); const prop = at('(') && false ? null : property(); expect(')'); let els = null; if (accept('else')) els = statement(); else expect(';');
      items.push({ k: 'assertion', kind, prop, label, line: t.line }); return;
    }
    if (t.t === 'id' && t.v === 'property' || t.t === 'kw' && t.v === 'property') {
      next(); const name = ident(); const args = []; if (accept('(')) { if (!at(')')) do { if (peek().t === 'kw' || at('input')) next(); const ts = typeSpec(); args.push(ident()); } while (accept(',')); expect(')'); } expect(';');
      const prop = property(); accept(';'); expect('endproperty'); items.push({ k: 'propdecl', name, args, prop }); return;
    }
    if (t.t === 'id' && at('::', 1) || (t.t === 'id' && peek(1).t === 'id' && at(';', 2)) || (t.t === 'id' && peek(1).t === 'id' && at('[', 2) && !at('(', 2)) || (t.t === 'id' && peek(1).t === 'id' && at('=', 2))) {
      const ts = typeSpec(); if (ts) { const out = []; declTail(ts, out); expect(';'); items.push(...out); return; }
    }
    if (t.t === 'id' && (peek(1).t === 'id' || at('#', 1))) {      // instance
      next(); const params2 = [];
      if (accept('#')) { expect('('); if (!at(')')) do { if (accept('.')) { const n = ident(); expect('('); const e = at(')') ? null : expr(); expect(')'); params2.push({ name: n, e }); } else params2.push({ name: null, e: expr() }); } while (accept(',')); expect(')'); }
      do {
        const name = ident(msg('chip.say.verify.sv.an_instance_name')); const conns = []; if (at('[')) { unsupported(msg('chip.say.verify.sv.an_instance_array'), peek()); range(); }
        expect('('); if (!at(')')) do { if (accept('.')) { if (at('*')) { next(); conns.push({ star: true }); continue; } const n = ident(); if (accept('(')) { const e = at(')') ? null : expr(); expect(')'); conns.push({ port: n, e }); } else conns.push({ port: n, e: { k: 'id', name: n } }); } else conns.push({ port: null, e: expr() }); } while (accept(',')); expect(')');
        items.push({ k: 'instance', type: t.v, name, params: params2, conns, line: t.line });
      } while (accept(','));
      expect(';'); return;
    }
    if (t.t === 'id' && at('(', 1)) { // gate primitive or unknown call
      unsupported(msg('chip.say.verify.sv.word_gate_primitive_or_unknown', { word: t.v })); skipTo(';'); return;
    }
    fail(msg('chip.say.verify.sv.a_module_item'));
  }
  function genBody() {
    const items = [];
    if (accept('begin')) { if (accept(':')) ident(); while (!at('end')) { if (peek().t === 'eof') fail('end'); item(items, true); } next(); if (accept(':')) ident(); }
    else item(items, true);
    return items;
  }

  // ------------------------------------------------------------ modules, packages
  const modules = new Map(), packages = new Map();
  function portsOld(ports) { /* old-style: names only; declarations come as items */ do ports.push({ name: ident(msg('chip.say.verify.sv.a_port_name')) }); while (accept(',')); }
  function module_() {
    const kw = next(); const name = ident(msg('chip.say.verify.sv.a_module_name')); const m = { name, line: kw.line, params: [], ports: [], items: [] };
    accept('automatic');
    while (at('import')) { const o = []; item(o); m.items.push(...o); }
    if (accept('#')) { expect('('); if (!at(')')) { do { accept('parameter'); accept('localparam'); let ts = null; if ((peek().t === 'kw' && (INTTYPES[peek().v] || NETTYPES.has(peek().v) || peek().v === 'signed')) || (peek().t === 'id' && peek(1).t === 'id')) ts = typeSpec(); const n = ident(msg('chip.say.verify.sv.a_parameter_name')); expect('='); m.params.push({ k: 'param', name: n, e: expr(), local: false, type: ts }); } while (accept(',')); } expect(')'); }
    if (accept('(')) {
      if (!at(')')) {
        if (at('input') || at('output') || at('inout') || (peek().t === 'dir')) {
          let dir = null, ts = { base: 'logic', dims: [] }, isReg = false;
          do {
            if (at('input') || at('output') || at('inout')) { dir = next().v; ts = { base: 'wire', dims: [] }; if (peek().t === 'kw' && (NETTYPES.has(peek().v) || INTTYPES[peek().v]) || at('signed') || (peek().t === 'id' && (peek(1).t === 'id' || at('[', 1) || at('::', 1)) && !at(',', 1))) { const x = typeSpec(); if (x) ts = x; } else if (at('[')) { ts = { base: 'wire', dims: [] }; while (at('[')) ts.dims.push(range()); } }
            else if (at('[') ) { ts = { ...ts, dims: [range()] }; }
            const pn = ident(msg('chip.say.verify.sv.a_port_name')); const unp = []; while (at('[')) { next(); const a = expr(); let b = null; if (accept(':')) b = expr(); expect(']'); unp.push({ a, b }); }
            let init = null; if (accept('=')) init = expr();
            m.ports.push({ name: pn, dir, type: ts, unp, init });
          } while (accept(','));
        } else portsOld(m.ports);
      }
      expect(')');
    }
    expect(';');
    while (!at('endmodule')) { if (peek().t === 'eof') fail('endmodule'); try { item(m.items); } catch (e) { if (!(e instanceof Stop)) throw e; skipTo(';'); } }
    next(); if (accept(':')) ident();
    if (modules.has(name)) problems.push(P('sv.twice', msg('chip.say.verify.sv.the_module_is_defined_twice_the', { name }), 'warning', kw));
    modules.set(name, m);
  }
  function package_() {
    next(); const name = ident(msg('chip.say.verify.sv.a_package_name')); expect(';'); const pkg = { name, items: [] };
    while (!at('endpackage')) { if (peek().t === 'eof') fail('endpackage'); try { item(pkg.items); } catch (e) { if (!(e instanceof Stop)) throw e; skipTo(';'); } }
    next(); if (accept(':')) ident(); packages.set(name, pkg);
  }
  try {
    while (peek().t !== 'eof') {
      if (at('module') || at('macromodule')) { try { module_(); } catch (e) { if (!(e instanceof Stop)) throw e; skipTo('endmodule'); } }
      else if (at('package')) { try { package_(); } catch (e) { if (!(e instanceof Stop)) throw e; skipTo('endpackage'); } }
      else if (at('typedef') || at('import') || at('parameter') || at('localparam')) { const g = packages.get('$unit') || { name: '$unit', items: [] }; packages.set('$unit', g); item(g.items); }
      else if (at('interface') || at('program') || at('class')) { const k = next().v; unsupported('A ' + k); skipTo('end' + k); }
      else if (at('primitive')) { unsupported(msg('chip.say.verify.sv.a_user_defined_primitive')); skipTo('endprimitive'); }
      else if (accept(';')) continue;
      else { fail(msg('chip.say.verify.sv.module_or_package')); }
    }
  } catch (e) { if (!(e instanceof Stop)) throw e; }
  return { modules, packages, problems };
}
