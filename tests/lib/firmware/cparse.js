/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cparse.js — our own C parser for the Firmware add-on (0.12 EC.17; DOM-free, no imports). A recursive-descent parser written from the
 * C99 grammar (ISO/IEC 9899:1999 Annex A), with the embedded extensions firmware sources use. It reads the tokens of ONE unit after
 * cpp.js and gives a tree the checks and figures walk. It is a reader for checks, not a compiler: it does not work out types or values.
 *
 *   parse(tokens, { typedefs }) → { unit: [external…], problems: [{ code, file, line, vars }], assumed: [type names it had to guess], uses,
 *                                    macroCalls: [{ name, file, line }] (`NAME(…);` at file level with no type: a macro of a header that was not opened) }
 *   external  { t: 'func', name, line, endLine, file, storage, inline, retVoid, params: [{ name, line, unnamed }], proto, variadic, body }
 *             { t: 'decl', line, file, storage, typedef, items: [{ name, line, func (declares a function), funcInfo, ptr, init, retVoid }], tag }
 *   statement { t: 'block' | 'if' | 'while' | 'do' | 'for' | 'switch' | 'case' | 'default' | 'label' | 'goto' | 'break' | 'continue' |
 *               'return' | 'expr' | 'empty' | 'decl' | 'asm', line, endLine, … }
 *   expression{ t: 'id' | 'num' | 'str' | 'chr' | 'bin' | 'assign' | 'un' | 'post' | 'call' | 'index' | 'member' | 'cond' | 'comma' | 'cast' |
 *               'sizeof' | 'init' | 'compound' | 'stmtexpr', line, … }
 *   uses      { restrict: [{file, line}], union: […], extension: [{ file, line, name }] }
 * Extensions read (and passed over): __attribute__((…)), __declspec(…), __asm / __asm__ / asm (labels, statements, blocks),
 * __extension__, __inline / __inline__, __volatile__, __const, __restrict, __packed, __weak, __interrupt, __irq, __naked, __noreturn,
 * __typeof__ / typeof, _Static_assert, `@ address` after a declarator, statement expressions ({ … }), case ranges (a ... b), 0b literals.
 * A type name that no file in the unit defines (a header that was not opened) is taken as a type when it stands where only a type can
 * (`name other;`), and is listed in `assumed`. A syntax error becomes a problem with its file and line; the parser skips to the next
 * `;` or `}` and goes on.
 */

import { msg } from './messages.js';
const TYPE_KW = new Set(['void', 'char', 'short', 'int', 'long', 'float', 'double', 'signed', 'unsigned', '_Bool', '_Complex', '_Imaginary', '__int128', '__signed__', '__signed']);
const STORAGE = new Set(['typedef', 'extern', 'static', 'auto', 'register']);
const QUAL = new Set(['const', 'volatile', 'restrict', '__restrict', '__restrict__', '__const', '__const__', '__volatile__', '__volatile', '_Atomic']);
const FSPEC = new Set(['inline', '__inline', '__inline__', '_Noreturn', '__forceinline']);
const EXT_WORD = new Set(['__extension__', '__packed', '__weak', '__interrupt', '__irq', '__naked', '__noreturn', '__ramfunc', '__root', '__no_init', '__near', '__far', '__huge', '__data', '__idata', '__xdata', '__code', '__reentrant', '__task', '__fiq', '__nounwind', '__stdcall', '__cdecl', '__fastcall']);
const EXT_CALL = new Set(['__attribute__', '__attribute', '__declspec', '__asm__', '__asm', '__section', '__at', '__aligned', '__alignof__']);
const KEYWORDS = new Set(['break', 'case', 'continue', 'default', 'do', 'else', 'for', 'goto', 'if', 'return', 'sizeof', 'switch', 'while', 'struct', 'union', 'enum', ...TYPE_KW, ...STORAGE, ...QUAL, ...FSPEC]);
/** Types the usual headers define; taken as known because those headers are normally not among the opened files. */
export const KNOWN_TYPES = ['int8_t', 'int16_t', 'int32_t', 'int64_t', 'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'intptr_t', 'uintptr_t', 'intmax_t', 'uintmax_t', 'int_least8_t', 'uint_least8_t', 'int_least16_t', 'uint_least16_t', 'int_least32_t', 'uint_least32_t', 'int_fast8_t', 'uint_fast8_t', 'int_fast16_t', 'uint_fast16_t', 'int_fast32_t', 'uint_fast32_t',
  'size_t', 'ssize_t', 'ptrdiff_t', 'wchar_t', 'bool', 'FILE', 'va_list', '__builtin_va_list', 'jmp_buf', 'time_t', 'clock_t', 'sig_atomic_t', 'float32_t', 'float64_t', 'div_t', 'ldiv_t', 'fpos_t', 'off_t'];

class Halt extends Error {}

export function parse(tokens, { typedefs = KNOWN_TYPES } = {}) {
  const problems = [], assumed = new Set(), macroCalls = [], uses = { restrict: [], union: [], extension: [] };
  const toks = tokens; let p = 0;
  const scopes = [new Map()]; for (const n of typedefs) scopes[0].set(n, true);
  const isType = (n) => { for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(n)) return scopes[i].get(n); return false; };
  const declare = (n, td) => { if (n) scopes[scopes.length - 1].set(n, !!td); };
  const EOFT = { k: 'eof', v: '<end>', line: toks.length ? toks[toks.length - 1].line : 1, file: toks.length ? toks[toks.length - 1].file : '' };
  const tk = (o = 0) => toks[p + o] || EOFT;
  const is = (v, o = 0) => { const t = tk(o); return (t.k === 'punc' || t.k === 'id') && t.v === v; };
  const isP = (v, o = 0) => { const t = tk(o); return t.k === 'punc' && t.v === v; };
  const fail = (what) => { const t = tk(); const e = new Halt(what); e.tok = t; e.what = what; throw e; };
  const eat = (v) => { if (!is(v)) fail(v); return toks[p++]; };
  const opt = (v) => (is(v) ? (p++, true) : false);
  const at = (t, o = {}) => ({ ...o, line: t.line, file: t.file });

  function skipParens() { // at '(' → past its ')'
    eat('('); let d = 1; while (d > 0) { const t = tk(); if (t.k === 'eof') fail(')'); if (isP('(')) d++; else if (isP(')')) d--; p++; }
  }
  function extensions() { // attribute-like things that may stand almost anywhere in a declaration
    let any = false;
    for (;;) {
      const t = tk();
      if (t.k !== 'id') break;
      if (EXT_CALL.has(t.v) && isP('(', 1)) { uses.extension.push({ file: t.file, line: t.line, name: t.v }); p++; skipParens(); any = true; continue; }
      if (EXT_WORD.has(t.v)) { if (t.v !== '__extension__') uses.extension.push({ file: t.file, line: t.line, name: t.v }); p++; any = true; continue; }
      if (t.v === 'asm' && isP('(', 1)) { uses.extension.push({ file: t.file, line: t.line, name: 'asm' }); p++; skipParens(); any = true; continue; }
      break;
    }
    return any;
  }

  // ------------------------------------------------------------------------------------------------ declarations
  const startsType = (o = 0) => {
    const t = tk(o); if (t.k !== 'id') return false;
    return TYPE_KW.has(t.v) || QUAL.has(t.v) || t.v === 'struct' || t.v === 'union' || t.v === 'enum' || t.v === '__typeof__' || t.v === 'typeof' || t.v === '__typeof' || t.v === '__extension__' || isType(t.v);
  };
  const startsDecl = () => {
    const t = tk(); if (t.k !== 'id') return false;
    if (STORAGE.has(t.v) || FSPEC.has(t.v) || t.v === '_Static_assert' || EXT_WORD.has(t.v) || (EXT_CALL.has(t.v) && t.v.startsWith('__attribute') ) || t.v === '__declspec') return true;
    if (startsType()) return !(isType(t.v) && isP(':', 1));
    // a name no opened file defines, standing where only a type can: `name other` or `name *other;` is left as an expression
    if (!KEYWORDS.has(t.v) && tk(1).k === 'id' && !KEYWORDS.has(tk(1).v) && !EXT_CALL.has(tk(1).v)) { assumed.add(t.v); return true; }
    return false;
  };

  function specifiers(mode = 'block') {
    const s = { storage: null, typedef: false, inline: false, words: [], quals: [], tag: null, line: tk().line, file: tk().file, seenType: false };
    for (;;) {
      if (extensions()) continue;
      const t = tk(); if (t.k !== 'id') break;
      if (STORAGE.has(t.v)) { if (t.v === 'typedef') s.typedef = true; else s.storage = t.v; p++; continue; }
      if (QUAL.has(t.v)) { if (/restrict/.test(t.v)) uses.restrict.push({ file: t.file, line: t.line }); s.quals.push(t.v); p++; continue; }
      if (FSPEC.has(t.v)) { s.inline = true; p++; continue; }
      if (TYPE_KW.has(t.v)) { s.words.push(t.v); s.seenType = true; p++; continue; }
      if (t.v === 'struct' || t.v === 'union') { s.tag = structSpec(); s.seenType = true; s.words.push(t.v); continue; }
      if (t.v === 'enum') { s.tag = enumSpec(); s.seenType = true; s.words.push('enum'); continue; }
      if (t.v === '__typeof__' || t.v === 'typeof' || t.v === '__typeof') { p++; skipParens(); s.seenType = true; s.words.push('typeof'); continue; }
      if (!s.seenType && (isType(t.v) || assumed.has(t.v)) ) { s.words.push(t.v); s.seenType = true; p++; continue; }
      // a name no opened file defines, standing where only a type can
      if (!s.seenType && !KEYWORDS.has(t.v) && !EXT_CALL.has(t.v) && ((tk(1).k === 'id' && !KEYWORDS.has(tk(1).v)) || (mode !== 'block' && isP('*', 1)) || (mode === 'param' && (isP(',', 1) || isP(')', 1)) && s.words.length === 0 && false))) { assumed.add(t.v); s.words.push(t.v); s.seenType = true; p++; continue; }
      break;
    }
    return s;
  }
  function structSpec() {
    const t = toks[p++]; if (t.v === 'union') uses.union.push({ file: t.file, line: t.line });
    extensions();
    const o = { kind: t.v, name: null, line: t.line, fields: null };
    if (tk().k === 'id' && !isP('{') && !KEYWORDS.has(tk().v)) o.name = toks[p++].v;
    extensions();
    if (opt('{')) {
      o.fields = [];
      while (!isP('}')) {
        if (tk().k === 'eof') fail('}');
        if (opt(';')) continue;
        if (is('_Static_assert')) { p++; skipParens(); opt(';'); continue; }
        const s = specifiers();
        if (!isP(';')) for (;;) {
          let name = null, ln = tk().line, fd = null;
          if (!isP(':')) { const d = declarator(false); fd = d; name = d.name; ln = d.line || ln; }
          if (opt(':')) condExpr();
          extensions();
          o.fields.push({ name, line: ln, words: s.words, tag: s.tag, ptr: !!(fd && fd.chain.includes('ptr')), dims: (fd && fd.dims) || [] });
          if (!opt(',')) break;
        }
        eat(';');
      }
      eat('}'); extensions();
    }
    return o;
  }
  function enumSpec() {
    const t = toks[p++]; extensions();
    const o = { kind: 'enum', name: null, line: t.line, items: null };
    if (tk().k === 'id' && !isP('{')) o.name = toks[p++].v;
    if (opt('{')) {
      o.items = [];
      while (!isP('}')) { if (tk().k !== 'id') fail('a name'); const n = toks[p++]; declare(n.v, false); extensions(); let v = null; if (opt('=')) v = condExpr(); o.items.push({ name: n.v, line: n.line, value: v }); if (!opt(',')) break; }
      eat('}'); extensions();
    }
    return o;
  }
  /** → { name, line, chain: ['ptr' | 'arr' | { func: { params, variadic, empty, kr } }] } from the name outwards. `abstract`: the name may be absent. */
  function declarator(abstract) {
    let ptr = 0;
    for (;;) { extensions(); if (isP('*') || isP('^')) { p++; ptr++; while (tk().k === 'id' && QUAL.has(tk().v)) { if (/restrict/.test(tk().v)) uses.restrict.push({ file: tk().file, line: tk().line }); p++; } continue; } break; }
    let d;
    extensions();
    const t = tk();
    if (t.k === 'id' && !KEYWORDS.has(t.v) && !(abstract && isType(t.v) && false)) { p++; d = { name: t.v, line: t.line, chain: [] }; }
    else if (isP('(') && (isP('*', 1) || isP('(', 1) || isP('[', 1) || isP('^', 1) || (tk(1).k === 'id' && (EXT_WORD.has(tk(1).v) || EXT_CALL.has(tk(1).v))) || (!abstract && tk(1).k === 'id' && !startsType(1)))) { p++; d = declarator(abstract); eat(')'); }
    else if (abstract) d = { name: null, line: t.line, chain: [] };
    else fail('a name');
    for (;;) {
      if (isP('[')) { // the size expression is kept (d.dims, EC.17.2: the run-time error proof needs it) when it parses as one expression and a ']' follows
        p++; const mark = p; let dim = null;
        if (!isP(']')) { try { dim = condExpr(); if (!isP(']')) { dim = null; p = mark; } } catch (e) { if (!(e instanceof Halt)) throw e; dim = null; p = mark; } }
        if (dim === null) { let dd = 1; while (dd > 0) { if (tk().k === 'eof') fail(']'); if (isP('[')) dd++; else if (isP(']')) dd--; p++; } } else p++;
        (d.dims || (d.dims = [])).push(dim); d.chain.push('arr'); continue;
      }
      if (isP('(')) { d.chain.push({ func: paramList() }); continue; }
      break;
    }
    for (let i = 0; i < ptr; i++) d.chain.push('ptr');
    if (isP('@')) { p++; uses.extension.push({ file: tk().file, line: tk().line, name: '@' }); condExpr(); }
    extensions();
    return d;
  }
  function paramList() {
    eat('(');
    const f = { params: [], variadic: false, empty: false, kr: false };
    if (opt(')')) { f.empty = true; return f; }
    if (is('void') && isP(')', 1)) { p += 2; return f; }
    if (tk().k === 'id' && !startsType() && !STORAGE.has(tk().v) && !EXT_WORD.has(tk().v) && !EXT_CALL.has(tk().v) && (isP(',', 1) || isP(')', 1))) {
      f.kr = true; for (;;) { const n = toks[p++]; f.params.push({ name: n.v, line: n.line, unnamed: false }); if (!opt(',')) break; } eat(')'); return f;
    }
    for (;;) {
      if (opt('...')) { f.variadic = true; break; }
      const s = specifiers('param'); if (!s.seenType && !s.storage) fail(msg('firmware.say.cparse.a_parameter_type'));
      const d = declarator(true);
      f.params.push({ name: d.name, line: d.line || s.line, unnamed: !d.name, chain: d.chain, words: s.words, tag: s.tag, quals: s.quals, dims: d.dims || [] });
      if (!opt(',')) break;
    }
    eat(')'); return f;
  }
  const retVoidOf = (s, d) => s.words.length === 1 && s.words[0] === 'void' && d.chain.length === 1;
  const funcOf = (d) => (d.chain.length && typeof d.chain[0] === 'object' ? d.chain[0].func : null);

  function typeName() { // inside a cast, sizeof or compound literal
    const s = specifiers(); const d = declarator(true);
    return { words: s.words, isVoid: s.words.length === 1 && s.words[0] === 'void' && d.chain.length === 0, ptr: d.chain.includes('ptr'), line: s.line };
  }

  function initializer() {
    if (isP('{')) {
      const t = toks[p++], items = [];
      while (!isP('}')) {
        if (tk().k === 'eof') fail('}');
        let des = false;
        while (isP('.') || isP('[')) { des = true; if (opt('.')) { p++; } else { p++; condExpr(); if (opt('...')) condExpr(); eat(']'); } }
        if (des) eat('=');
        items.push(initializer());
        if (!opt(',')) break;
      }
      eat('}'); return at(t, { t: 'init', items });
    }
    return assignExpr();
  }

  /** A declaration at file or block level (the specifiers are already known to start here). → 'func' or 'decl' node. */
  function declaration(top) {
    const first = tk();
    if (is('_Static_assert')) { p++; skipParens(); eat(';'); return at(first, { t: 'decl', storage: null, typedef: false, items: [], tag: null, endLine: first.line }); }
    const s = specifiers(top ? 'top' : 'block');
    const node = at(first, { t: 'decl', storage: s.storage, typedef: s.typedef, items: [], tag: s.tag, words: s.words, quals: s.quals });
    if (opt(';')) { node.endLine = toks[p - 1].line; return node; }
    if (!s.seenType && !s.storage && !s.typedef && !s.inline) { if (top && tk().k === 'id' && (isP('(', 1))) { /* implicit int: f() {…} */ } else fail('a declaration'); }
    for (let n = 0; ; n++) {
      const d = declarator(false), fn = funcOf(d);
      if (n === 0 && fn && top && (isP('{') || (fn.kr && startsDecl()))) {
        // a function definition (K&R parameter declarations, when present, are read and dropped)
        if (fn.kr) while (!isP('{')) { if (tk().k === 'eof') fail('{'); const ks = specifiers(); void ks; if (!isP(';')) for (;;) { declarator(false); if (!opt(',')) break; } eat(';'); }
        declare(d.name, false);
        scopes.push(new Map()); for (const q of fn.params) declare(q.name, false);
        let body; try { body = block(); } finally { scopes.pop(); }
        return at(first, { t: 'func', name: d.name, nameLine: d.line, endLine: body.endLine, storage: s.storage, inline: s.inline, retVoid: retVoidOf(s, d), retWords: s.words, params: fn.params, proto: !fn.empty && !fn.kr, empty: fn.empty, kr: fn.kr, variadic: fn.variadic, body });
      }
      declare(d.name, s.typedef);
      const item = { name: d.name, line: d.line, func: !!fn && !s.typedef, funcInfo: fn, anyFuncs: d.chain.filter((c) => typeof c === 'object').map((c) => c.func), ptr: d.chain.includes('ptr'), dims: d.dims || [], chain: d.chain, retVoid: fn ? retVoidOf(s, d) : false, init: null };
      if (opt('=')) item.init = initializer();
      node.items.push(item);
      if (!opt(',')) break;
    }
    node.endLine = eat(';').line;
    return node;
  }

  // ------------------------------------------------------------------------------------------------ statements
  function block() {
    const open = eat('{'); const items = [];
    scopes.push(new Map());
    try {
      while (!isP('}')) {
        if (tk().k === 'eof') fail('}');
        const mark = p;
        try { items.push(statement()); } catch (e) { if (!(e instanceof Halt)) throw e; report(e); if (p === mark) p++; recover(false); }
      }
    } finally { scopes.pop(); }
    const close = eat('}');
    return at(open, { t: 'block', items, endLine: close.line });
  }
  function recover(top) { // skip to after the next `;` at this level, or stop before a `}` that closes the block we are in
    let d = 0;
    for (;;) {
      const t = tk(); if (t.k === 'eof') return;
      if (isP('{')) { d++; p++; continue; }
      if (isP('}')) { if (d === 0) { if (top) p++; return; } d--; p++; if (d === 0 && top) return; continue; }
      if (isP(';') && d === 0) { p++; return; }
      p++;
    }
  }
  function report(e) { problems.push({ code: 'parse.expected', file: e.tok.file, line: e.tok.line, vars: { want: e.what, got: e.tok.v } }); }
  const paren = () => { eat('('); const e = expr(); eat(')'); return e; };
  function statement() {
    const t = tk();
    if (isP('{')) return block();
    if (isP(';')) { p++; return at(t, { t: 'empty', endLine: t.line }); }
    if (t.k === 'id') {
      switch (t.v) {
        case 'if': { p++; const cond = paren(), then = statement(); let els = null; if (is('else')) { p++; els = statement(); } return at(t, { t: 'if', cond, then, else: els, endLine: (els || then).endLine }); }
        case 'while': { p++; const cond = paren(), body = statement(); return at(t, { t: 'while', cond, body, endLine: body.endLine }); }
        case 'do': { p++; const body = statement(); eat('while'); const cond = paren(); const e = eat(';'); return at(t, { t: 'do', cond, body, endLine: e.line }); }
        case 'for': {
          p++; eat('('); let init = null, cond = null, step = null;
          scopes.push(new Map());
          try {
            if (!opt(';')) { if (startsDecl()) init = declaration(false); else { init = expr(); eat(';'); } }
            if (!isP(';')) cond = expr(); eat(';');
            if (!isP(')')) step = expr(); eat(')');
            const body = statement();
            return at(t, { t: 'for', init, cond, step, body, endLine: body.endLine });
          } finally { scopes.pop(); }
        }
        case 'switch': { p++; const cond = paren(), body = statement(); return at(t, { t: 'switch', cond, body, endLine: body.endLine }); }
        case 'case': { p++; const e = condExpr(); if (opt('...')) condExpr(); eat(':'); return at(t, { t: 'case', expr: e, endLine: t.line }); }
        case 'default': if (isP(':', 1)) { p += 2; return at(t, { t: 'default', endLine: t.line }); } break;
        case 'goto': { p++; if (isP('*')) { p++; expr(); eat(';'); return at(t, { t: 'goto', name: '*', endLine: t.line }); } const n = toks[p++]; const e = eat(';'); return at(t, { t: 'goto', name: n.v, endLine: e.line }); }
        case 'break': { p++; const e = eat(';'); return at(t, { t: 'break', endLine: e.line }); }
        case 'continue': { p++; const e = eat(';'); return at(t, { t: 'continue', endLine: e.line }); }
        case 'return': { p++; let e = null; if (!isP(';')) e = expr(); const s = eat(';'); return at(t, { t: 'return', expr: e, endLine: s.line }); }
        case 'asm': case '__asm': case '__asm__': {
          uses.extension.push({ file: t.file, line: t.line, name: t.v }); p++;
          while (tk().k === 'id' && (QUAL.has(tk().v) || tk().v === 'goto' || tk().v === 'inline')) p++;
          if (isP('(')) { skipParens(); const e = tk(); opt(';'); return at(t, { t: 'asm', endLine: e.line }); }
          if (isP('{')) { let d = 0; do { if (tk().k === 'eof') fail('}'); if (isP('{')) d++; if (isP('}')) d--; p++; } while (d > 0); return at(t, { t: 'asm', endLine: toks[p - 1].line }); }
          fail('( or {');
        }
        // falls through to an expression only for `default` used as a name (never in C)
      }
      if (isP(':', 1) && !KEYWORDS.has(t.v)) { p += 2; extensions(); if (isP('}')) return at(t, { t: 'label', name: t.v, stmt: at(t, { t: 'empty', endLine: t.line }), endLine: t.line }); const s = statement(); return at(t, { t: 'label', name: t.v, stmt: s, endLine: s.endLine }); }
      if (startsDecl()) return declaration(false);
    }
    const e = expr(); const s = eat(';');
    return at(t, { t: 'expr', expr: e, endLine: s.line });
  }

  // ------------------------------------------------------------------------------------------------ expressions (C99 § 6.5, lowest first)
  function expr() { let l = assignExpr(); while (isP(',')) { const t = toks[p++]; l = at(t, { t: 'comma', l, r: assignExpr() }); } return l; }
  const ASSIGN = new Set(['=', '*=', '/=', '%=', '+=', '-=', '<<=', '>>=', '&=', '^=', '|=']);
  function assignExpr() {
    const l = condExpr();
    if (tk().k === 'punc' && ASSIGN.has(tk().v)) { const t = toks[p++]; return at(t, { t: 'assign', op: t.v, l, r: assignExpr() }); }
    return l;
  }
  function condExpr() {
    const c = binExpr(0);
    if (isP('?')) { const t = toks[p++]; const a = isP(':') ? c : expr(); eat(':'); const b = condExpr(); return at(t, { t: 'cond', c, a, b }); }
    return c;
  }
  const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  function binExpr(l) {
    if (l >= LEVELS.length) return castExpr();
    let a = binExpr(l + 1);
    while (tk().k === 'punc' && LEVELS[l].includes(tk().v)) { const t = toks[p++]; a = at(t, { t: 'bin', op: t.v, l: a, r: binExpr(l + 1) }); }
    return a;
  }
  const typeAhead = () => isP('(') && startsType(1) && !(tk(1).k === 'id' && isType(tk(1).v) && !TYPE_KW.has(tk(1).v) && false);
  function castExpr() {
    if (typeAhead()) {
      const t = toks[p++]; const ty = typeName(); eat(')');
      if (isP('{')) { const init = initializer(); return postfixTail(at(t, { t: 'compound', type: ty, init })); }
      return at(t, { t: 'cast', type: ty, e: castExpr() });
    }
    return unaryExpr();
  }
  function unaryExpr() {
    const t = tk();
    if (t.k === 'punc') {
      if (t.v === '++' || t.v === '--') { p++; return at(t, { t: 'un', op: t.v, e: unaryExpr() }); }
      if ('&*+-~!'.includes(t.v) && t.v.length === 1) { p++; return at(t, { t: 'un', op: t.v, e: castExpr() }); }
      if (t.v === '&&' && tk(1).k === 'id') { p += 2; return at(t, { t: 'id', v: tk(-1).v, labelAddr: true }); }   // GNU: the address of a label
    }
    if (t.k === 'id' && (t.v === 'sizeof' || t.v === '__alignof__' || t.v === '_Alignof' || t.v === '__alignof')) {
      p++;
      if (typeAhead()) { p++; const ty = typeName(); eat(')'); if (isP('{')) { const init = initializer(); return at(t, { t: 'sizeof', e: at(t, { t: 'compound', type: ty, init }) }); } return at(t, { t: 'sizeof', type: ty }); }
      return at(t, { t: 'sizeof', e: unaryExpr() });
    }
    if (t.k === 'id' && t.v === '__extension__') { p++; return castExpr(); }
    return postfixTail(primary());
  }
  function primary() {
    const t = tk();
    if (t.k === 'num') { p++; return at(t, { t: 'num', v: t.v }); }
    if (t.k === 'chr') { p++; return at(t, { t: 'chr', v: t.v }); }
    if (t.k === 'str') { p++; let v = t.v; while (tk().k === 'str') v += toks[p++].v; return at(t, { t: 'str', v }); }
    if (t.k === 'id' && !KEYWORDS.has(t.v)) {
      if (t.v === '__builtin_va_arg' || t.v === 'va_arg' || t.v === '__builtin_offsetof' || t.v === 'offsetof') { // a type stands as an argument
        p++; if (!isP('(')) return at(t, { t: 'id', v: t.v }); skipParens(); return at(t, { t: 'call', fn: at(t, { t: 'id', v: t.v }), args: [], builtinType: true });
      }
      p++; return at(t, { t: 'id', v: t.v });
    }
    if (isP('(')) {
      p++;
      // i18n-ignore: the name of a language extension in the parse record (like asm or __packed); no panel shows it
      if (isP('{')) { uses.extension.push({ file: t.file, line: t.line, name: 'statement expression' }); const b = block(); eat(')'); return at(t, { t: 'stmtexpr', body: b }); }
      const e = expr(); eat(')'); return at(t, { t: 'paren', e });
    }
    return fail(msg('firmware.say.cparse.an_expression'));
  }
  function postfixTail(e) {
    for (;;) {
      const t = tk(); if (t.k !== 'punc') return e;
      if (t.v === '(') { p++; const args = []; if (!isP(')')) for (;;) { args.push(assignExpr()); if (!opt(',')) break; } eat(')'); e = at(t, { t: 'call', fn: e, args, line: e.line }); e.line = t.line; continue; }
      if (t.v === '[') { p++; const i = expr(); eat(']'); e = at(t, { t: 'index', e, i }); continue; }
      if (t.v === '.' || t.v === '->') { p++; const n = toks[p++] || EOFT; e = at(t, { t: 'member', op: t.v, e, name: n.v }); continue; }
      if (t.v === '++' || t.v === '--') { p++; e = at(t, { t: 'post', op: t.v, e }); continue; }
      return e;
    }
  }

  // ------------------------------------------------------------------------------------------------ the unit
  const unit = [];
  while (tk().k !== 'eof') {
    if (opt(';')) continue;
    const mark = p;
    try {
      if ((is('asm') || is('__asm__') || is('__asm')) && isP('(', 1)) { p++; skipParens(); opt(';'); continue; }
      // `NAME(…);` or `NAME(…)` alone at file level, with no type before it: a macro of a header that was not opened. Passed over and listed.
      { const t = tk(); if (t.k === 'id' && !KEYWORDS.has(t.v) && !isType(t.v) && !assumed.has(t.v) && !EXT_WORD.has(t.v) && !EXT_CALL.has(t.v) && isP('(', 1)) {
        let d = 0, j = p + 1; for (; j < toks.length; j++) { if (toks[j].k === 'punc' && toks[j].v === '(') d++; else if (toks[j].k === 'punc' && toks[j].v === ')') { d--; if (d === 0) break; } }
        const after = toks[j + 1]; if (j < toks.length && !(after && after.k === 'punc' && after.v === '{')) { macroCalls.push({ name: t.v, file: t.file, line: t.line }); p = j + 1; opt(';'); continue; }
      } }
      unit.push(declaration(true));
    } catch (e) { if (!(e instanceof Halt)) throw e; report(e); if (p === mark) p++; recover(true); }
  }
  return { unit, problems, assumed: [...assumed], uses, macroCalls };
}

/** Walk every node of a statement or expression tree: fn(node, parent, role). Returning false from fn skips the node's children. */
export function walk(node, fn, parent = null, role = '') {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) walk(n, fn, parent, role); return; }
  if (!node.t) return;
  if (fn(node, parent, role) === false) return;
  switch (node.t) {
    case 'func': walk(node.body, fn, node, 'body'); break;
    case 'block': walk(node.items, fn, node, 'item'); break;
    case 'if': walk(node.cond, fn, node, 'cond'); walk(node.then, fn, node, 'then'); walk(node.else, fn, node, 'else'); break;
    case 'while': case 'do': case 'switch': walk(node.cond, fn, node, 'cond'); walk(node.body, fn, node, 'body'); break;
    case 'for': walk(node.init, fn, node, 'init'); walk(node.cond, fn, node, 'cond'); walk(node.step, fn, node, 'step'); walk(node.body, fn, node, 'body'); break;
    case 'case': walk(node.expr, fn, node, 'expr'); break;
    case 'label': walk(node.stmt, fn, node, 'stmt'); break;
    case 'return': case 'expr': walk(node.expr, fn, node, 'expr'); break;
    case 'decl': for (const it of node.items) walk(it.init, fn, node, 'init'); break;
    case 'bin': case 'assign': case 'comma': walk(node.l, fn, node, 'l'); walk(node.r, fn, node, 'r'); break;
    case 'un': case 'post': case 'cast': case 'paren': walk(node.e, fn, node, 'e'); break;
    case 'sizeof': walk(node.e, fn, node, 'e'); break;
    case 'call': walk(node.fn, fn, node, 'fn'); walk(node.args, fn, node, 'arg'); break;
    case 'index': walk(node.e, fn, node, 'e'); walk(node.i, fn, node, 'i'); break;
    case 'member': walk(node.e, fn, node, 'e'); break;
    case 'cond': walk(node.c, fn, node, 'c'); walk(node.a, fn, node, 'a'); walk(node.b, fn, node, 'b'); break;
    case 'init': walk(node.items, fn, node, 'item'); break;
    case 'compound': walk(node.init, fn, node, 'init'); break;
    case 'stmtexpr': walk(node.body, fn, node, 'body'); break;
    default: break;
  }
}
/** The expression inside any brackets. */
export const bare = (e) => { while (e && e.t === 'paren') e = e.e; return e; };
