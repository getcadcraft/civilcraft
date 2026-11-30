/* SPDX-License-Identifier: Apache-2.0 */
/**
 * misra.js — checks against a subset of the MISRA C:2012 rules (0.12 EC.17; DOM-free).
 *
 * HONESTY, binding on everything that shows these results:
 *  - We do not hold the MISRA C:2012 document. Rule NUMBERS and their TOPICS were matched from public summaries of the rule set, not read
 *    in the standard itself: every entry carries `read: 'none'` ("not checked against the standard"). The categories are from the same
 *    public summaries and carry the same mark.
 *  - A rule is cited by its number only. The words beside it (lang/en.json `firmware.rule.*`) are OUR description of what THIS checker looks
 *    for; they are not the rule's text, which is copyrighted and is not reproduced anywhere in this add-on.
 *  - 0.12 EC.17.2 added twelve rules (2.2, 4.1, 11.4, 12.1, 13.5, 13.6, 14.3, 17.8, 20.4, 21.2, 21.11, 21.12), matched from the same kind of
 *    public summaries and marked the same way: `read: 'none'`. Still nothing is claimed as the standard's own words.
 *  - Each check is a narrow, syntactic reading: it finds the plain cases named in `looksFor` and misses others. No finding is not compliance.
 *  - Whole rule families are not looked at: see NOT_COVERED.
 *
 *   RULES                      [{ rule: '15.6', category: 'required' | 'advisory' | 'mandatory', read: 'none', key, level: 'tokens' | 'directives' | 'tree' | 'project' }]
 *   NOT_COVERED                [{ family, key }]
 *   checkTokens(file, lexed)   findings from one file's own text (comments, constants, trigraphs)
 *   checkDirectives(pp)        findings from the directives of one unit
 *   checkTree(parsed, ctx)     findings from one unit's tree; ctx = { returnsValue: Map(name → bool), defined: Set(function names of the project) }
 *   checkProject(graph)        findings that need every unit (recursion)
 *   finding = { rule, category, file, line, vars }
 */
import { walk, bare } from './cparse.js';

const R = (rule, category, level) => ({ rule, category, read: 'none', level, key: 'firmware.rule.' + rule.replace('.', '_') });
const byNumber = (a, b) => { const x = a.rule.split('.').map(Number), y = b.rule.split('.').map(Number); return x[0] - y[0] || x[1] - y[1]; };
export const RULES = Object.freeze(([
  R('2.1', 'required', 'tree'), R('2.7', 'advisory', 'tree'), R('3.1', 'required', 'tokens'), R('4.2', 'advisory', 'tokens'), R('7.1', 'required', 'tokens'), R('7.3', 'required', 'tokens'),
  R('8.2', 'required', 'tree'), R('8.4', 'required', 'tree'), R('8.14', 'required', 'tree'), R('12.3', 'advisory', 'tree'), R('13.3', 'advisory', 'tree'), R('13.4', 'advisory', 'tree'),
  R('15.1', 'advisory', 'tree'), R('15.4', 'advisory', 'tree'), R('15.5', 'advisory', 'tree'), R('15.6', 'required', 'tree'), R('15.7', 'required', 'tree'),
  R('16.3', 'required', 'tree'), R('16.4', 'required', 'tree'), R('16.5', 'required', 'tree'), R('16.6', 'required', 'tree'),
  R('17.1', 'required', 'directives'), R('17.2', 'required', 'project'), R('17.4', 'mandatory', 'tree'), R('17.7', 'required', 'tree'), R('19.2', 'advisory', 'tree'),
  R('20.5', 'advisory', 'directives'), R('20.10', 'advisory', 'directives'),
  R('2.2', 'required', 'tree'), R('4.1', 'required', 'tokens'), R('11.4', 'advisory', 'tree'), R('12.1', 'advisory', 'tree'), R('13.5', 'required', 'tree'), R('13.6', 'required', 'tree'),
  R('14.3', 'required', 'tree'), R('17.8', 'advisory', 'tree'), R('20.4', 'required', 'directives'), R('21.2', 'required', 'directives'), R('21.11', 'required', 'directives'), R('21.12', 'advisory', 'directives'),
  R('21.3', 'required', 'tree'), R('21.4', 'required', 'directives'), R('21.5', 'required', 'directives'), R('21.6', 'required', 'directives'), R('21.7', 'required', 'tree'), R('21.8', 'required', 'tree'), R('21.9', 'required', 'tree'), R('21.10', 'required', 'directives'),
]).sort(byNumber));
const CAT = Object.fromEntries(RULES.map((r) => [r.rule, r.category]));
/** Families this checker does not look at at all (it has no type system and reads one unit at a time). */
export const NOT_COVERED = Object.freeze(['1', '5', '6', '9', '10', '11', '14', '18', '22', 'dir'].map((family) => ({ family, key: 'firmware.notcovered.' + family })));

const F = (rule, file, line, vars = {}) => ({ rule, category: CAT[rule], file, line, vars });

// ---------------------------------------------------------------------------------------------------- one file's own text
export function checkTokens(file, lexed) {
  const out = [];
  for (const c of lexed.comments) {
    // 3.1: a comment opener inside a comment (`://` as in a web address is let through)
    if (c.text.includes('/*')) out.push(F('3.1', file, c.line, { what: '/*' }));
    else if (c.block && /(^|[^:])\/\//.test(c.text)) out.push(F('3.1', file, c.line, { what: '//' }));
  }
  for (const n of lexed.notes) if (n.code === 'trigraph') out.push(F('4.2', file, n.line, { what: n.detail }));
  let inLineDirective = -1;
  for (let i = 0; i < lexed.tokens.length; i++) {
    const t = lexed.tokens[i];
    if (t.bol && t.v === '#' && lexed.tokens[i + 1] && (lexed.tokens[i + 1].v === 'line' || lexed.tokens[i + 1].k === 'num')) inLineDirective = t.line;
    if (t.k === 'str' && /\\(?:x[0-9a-fA-F]+(?![0-9a-fA-F\\"])|[0-7]{1,3}(?![0-7\\"]))/.test(t.v)) out.push(F('4.1', file, t.line, { what: t.v.length > 24 ? t.v.slice(0, 24) + '...' : t.v }));
    if (t.k !== 'num' || t.line === inLineDirective) continue;
    const v = t.v;
    if (/^0[0-9]+[uUlL]*$/.test(v)) out.push(F('7.1', file, t.line, { what: v }));
    const sfx = /^0[xX]/.test(v) ? v.replace(/^0[xX][0-9a-fA-F.]*(?:[pP][+-]?\d+)?/, '') : v.replace(/^[0-9.]*(?:[eE][+-]?\d+)?/, '');
    if (/^[uUlLfF]+$/.test(sfx) && sfx.includes('l')) out.push(F('7.3', file, t.line, { what: v }));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------- directives of one unit
const HEADER_RULE = { 'stdarg.h': '17.1', 'setjmp.h': '21.4', 'signal.h': '21.5', 'stdio.h': '21.6', 'time.h': '21.10', 'tgmath.h': '21.11', 'fenv.h': '21.12' };
const C_KEYWORDS = new Set(['auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'inline', 'int', 'long', 'register', 'restrict', 'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile', 'while', '_Bool']);
const reservedName = (n) => /^__/.test(n) || /^_[A-Z]/.test(n);
export function checkDirectives(pp) {
  const out = [];
  for (const d of pp.directives) {
    if (d.name === 'undef') out.push(F('20.5', d.file, d.line, { what: d.arg }));
    if (d.name === 'define' || d.name === 'undef') {
      const m = /^\s*([A-Za-z_]\w*)/.exec(d.arg || ''); const nm = m ? m[1] : '';
      if (nm && d.name === 'define' && C_KEYWORDS.has(nm)) out.push(F('20.4', d.file, d.line, { what: nm }));
      if (nm && reservedName(nm)) out.push(F('21.2', d.file, d.line, { what: nm }));
    }
    if (d.name === 'define' && d.hash && d.hash.length) out.push(F('20.10', d.file, d.line, { what: d.arg }));
    if (d.name === 'include' && HEADER_RULE[d.arg]) out.push(F(HEADER_RULE[d.arg], d.file, d.line, { what: '<' + d.arg + '>' }));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------- one unit's tree
const BANNED = {
  malloc: '21.3', calloc: '21.3', realloc: '21.3', free: '21.3',
  setjmp: '21.4', longjmp: '21.4', signal: '21.5', raise: '21.5',
  printf: '21.6', fprintf: '21.6', sprintf: '21.6', snprintf: '21.6', scanf: '21.6', sscanf: '21.6', fscanf: '21.6', fopen: '21.6', fclose: '21.6', fread: '21.6', fwrite: '21.6', fgets: '21.6', fputs: '21.6', puts: '21.6', putchar: '21.6', getchar: '21.6', gets: '21.6', perror: '21.6',
  atof: '21.7', atoi: '21.7', atol: '21.7', atoll: '21.7',
  abort: '21.8', exit: '21.8', getenv: '21.8', system: '21.8',
  bsearch: '21.9', qsort: '21.9',
  va_start: '17.1', va_arg: '17.1', va_end: '17.1', va_copy: '17.1', __builtin_va_arg: '17.1',
  time: '21.10', clock: '21.10', difftime: '21.10', mktime: '21.10', strftime: '21.10', localtime: '21.10', gmtime: '21.10', asctime: '21.10', ctime: '21.10',
};
const JUMPS = new Set(['return', 'break', 'continue', 'goto']);
const isLabelish = (s) => s.t === 'label' || s.t === 'case' || s.t === 'default';
const constTrue = (e) => { e = bare(e); return !!e && e.t === 'num' && /^(0[xX])?0*[1-9a-fA-F]/.test(e.v); };

/** Can control reach the point just after statement s? (a plain reading, used only for the fall-off-the-end check) */
function completes(s) {
  if (!s) return true;
  switch (s.t) {
    case 'block': { let live = true; for (const it of s.items) { if (!live && isLabelish(it)) live = true; if (live) live = completes(it); } return live; }
    case 'if': return s.else ? completes(s.then) || completes(s.else) : true;
    case 'while': return constTrue(s.cond) ? breaksOut(s.body) : true;
    case 'do': return constTrue(s.cond) ? breaksOut(s.body) : true;
    case 'for': return !s.cond || constTrue(s.cond) ? breaksOut(s.body) : true;
    case 'switch': {
      if (s.body.t !== 'block') return true;
      const items = s.body.items; if (!items.some((x) => x.t === 'default')) return true;
      if (breaksOut(s.body)) return true;
      return completes(s.body);
    }
    case 'label': return completes(s.stmt);
    case 'return': case 'goto': case 'continue': case 'break': return false;
    default: return true;
  }
}
/** Does the body hold a `break` that leaves THIS loop or switch (not one nested inside it)? */
function breaksOut(s) {
  if (!s) return false;
  switch (s.t) {
    case 'break': return true;
    case 'block': return s.items.some(breaksOut);
    case 'if': return breaksOut(s.then) || breaksOut(s.else);
    case 'label': return breaksOut(s.stmt);
    default: return false;   // a nested loop or switch keeps its own breaks
  }
}
function countBreaks(s) { // breaks that end this loop, plus every goto inside it
  if (!s) return 0;
  switch (s.t) {
    case 'break': case 'goto': return 1;
    case 'block': return s.items.reduce((a, x) => a + countBreaks(x), 0);
    case 'if': return countBreaks(s.then) + countBreaks(s.else);
    case 'label': return countBreaks(s.stmt);
    case 'while': case 'do': case 'for': case 'switch': { let g = 0; walk(s.body, (n) => { if (n.t === 'goto') g++; }); return g; }
    default: return 0;
  }
}
const effectIn = (n) => { let r = false; walk(n, (x) => { if (x.t === 'assign' || x.t === 'call' || ((x.t === 'un' || x.t === 'post') && (x.op === '++' || x.op === '--'))) r = true; }); return r; };
const fullRoots = (e, out = []) => { e = bare(e); if (!e) return out; if (e.t === 'comma') { fullRoots(e.l, out); fullRoots(e.r, out); } else out.push(e); return out; };

export function checkTree(parsed, ctx = {}) {
  const out = [], returnsValue = ctx.returnsValue || new Map(), definedFns = ctx.defined || new Set();
  for (const u of parsed.uses.restrict) out.push(F('8.14', u.file, u.line));
  for (const u of parsed.uses.union) out.push(F('19.2', u.file, u.line));
  const declared = new Set();
  const proto82 = (fi, file, line, name) => {
    if (!fi) return;
    if (fi.empty) out.push(F('8.2', file, line, { name, why: 'empty' }));
    else if (fi.kr) out.push(F('8.2', file, line, { name, why: 'old' }));
    else if (fi.params.some((q) => q.unnamed)) out.push(F('8.2', file, line, { name, why: 'unnamed' }));
  };
  for (const ext of parsed.unit) {
    if (ext.t === 'decl') {
      for (const it of ext.items) {
        for (const fi of it.anyFuncs || []) proto82(fi, ext.file, it.line || ext.line, it.name);
        if (ext.typedef) continue;
        if (it.func) { declared.add(it.name); continue; }
        if (ext.storage === 'extern' && !it.init) { declared.add(it.name); continue; }
        if (ext.storage !== 'static' && it.name && !declared.has(it.name)) { out.push(F('8.4', ext.file, it.line || ext.line, { name: it.name })); declared.add(it.name); }
      }
      continue;
    }
    const fn = ext;
    proto82({ empty: fn.empty, kr: fn.kr, params: fn.params }, fn.file, fn.line, fn.name);
    if (fn.storage !== 'static' && fn.name !== 'main' && !declared.has(fn.name)) out.push(F('8.4', fn.file, fn.line, { name: fn.name }));
    declared.add(fn.name);
    // 2.7: a named parameter the body never mentions
    const used = new Set(); walk(fn.body, (n) => { if (n.t === 'id') used.add(n.v); });
    for (const q of fn.params) if (q.name && !used.has(q.name)) out.push(F('2.7', fn.file, q.line || fn.line, { name: q.name, fn: fn.name }));
    // 15.5: more than one return, or one that is not the last statement
    const rets = []; walk(fn.body, (n) => { if (n.t === 'return') rets.push(n); });
    let last = fn.body.items[fn.body.items.length - 1]; while (last && last.t === 'label') last = last.stmt;
    if (rets.length > 1 || (rets.length === 1 && rets[0] !== last)) out.push(F('15.5', fn.file, (rets.length > 1 ? rets[0] : rets[0]).line, { fn: fn.name, n: rets.length }));
    // 17.4: a function with a value that can run off its end, or returns without one
    if (!fn.retVoid && fn.name !== 'main') {
      if (completes(fn.body)) out.push(F('17.4', fn.file, fn.endLine, { fn: fn.name, why: 'end' }));
      for (const r of rets) if (!r.expr) out.push(F('17.4', fn.file, r.line, { fn: fn.name, why: 'bare' }));
    }
    const allowed = new Set();
    const paramNames = new Set(fn.params.filter((q) => q.name && !(q.chain || []).includes('ptr') && !(q.dims || []).length).map((q) => q.name));
    const ARITH = new Set(['+', '-', '*', '/', '%']), CMPS = new Set(['<', '>', '<=', '>=', '==', '!=']);
    walk(fn.body, (n) => {
      if (n.t === 'expr') { const e = bare(n.expr); if (e && !(e.t === 'cast' && e.type && e.type.isVoid) && !effectIn(e)) out.push(F('2.2', n.file, n.line)); }
      if (n.t === 'cast' && n.type) { const e = bare(n.e); if (n.type.ptr && e && e.t === 'num' && !/^(0[xX])?0+[uUlL]*$/.test(e.v)) out.push(F('11.4', n.file, n.line, { why: 'int_to_ptr' })); else if (!n.type.ptr && !n.type.isVoid && e && e.t === 'un' && e.op === '&') out.push(F('11.4', n.file, n.line, { why: 'ptr_to_int' })); }
      if (n.t === 'bin') {
        const kids = [n.l, n.r].filter((k) => k && k.t === 'bin');
        const bad = kids.some((k) => (n.op === '||' && k.op === '&&') || ((n.op === '<<' || n.op === '>>') && ARITH.has(k.op)) || (['&', '|', '^'].includes(n.op) && (CMPS.has(k.op) || ARITH.has(k.op) || k.op === '<<' || k.op === '>>')));
        if (bad) out.push(F('12.1', n.file, n.line, { op: n.op }));
        if ((n.op === '&&' || n.op === '||') && effectIn(n.r)) out.push(F('13.5', n.file, n.line, { op: n.op }));
      }
      if (n.t === 'sizeof' && n.e && effectIn(n.e)) out.push(F('13.6', n.file, n.line));
      if ((n.t === 'if' || n.t === 'while') && bare(n.cond) && bare(n.cond).t === 'num') { const v = bare(n.cond).v; if (!(n.t === 'while' && /^0*1[uUlL]*$/.test(v))) out.push(F('14.3', n.file, n.line, { what: n.t })); }
      if (n.t === 'assign' && bare(n.l) && bare(n.l).t === 'id' && paramNames.has(bare(n.l).v)) out.push(F('17.8', n.file, n.line, { name: bare(n.l).v }));
      if ((n.t === 'un' || n.t === 'post') && (n.op === '++' || n.op === '--') && bare(n.e) && bare(n.e).t === 'id' && paramNames.has(bare(n.e).v)) out.push(F('17.8', n.file, n.line, { name: bare(n.e).v }));
    });
    walk(fn.body, (n, parent) => {
      switch (n.t) {
        case 'block':
          for (let i = 0; i + 1 < n.items.length; i++) if (JUMPS.has(n.items[i].t) && !isLabelish(n.items[i + 1])) { out.push(F('2.1', n.items[i + 1].file, n.items[i + 1].line, { after: n.items[i].t })); break; }
          break;
        case 'expr': {
          for (const r of fullRoots(n.expr)) allowed.add(r);
          const e = bare(n.expr);
          if (e && e.t === 'call') { const f = bare(e.fn); if (f && f.t === 'id' && returnsValue.get(f.v) === true) out.push(F('17.7', n.file, n.line, { name: f.v })); }
          break;
        }
        case 'for':
          if (n.init && n.init.t !== 'decl') for (const r of fullRoots(n.init)) allowed.add(r);
          if (n.step) for (const r of fullRoots(n.step)) allowed.add(r);
          if (n.body.t !== 'block') out.push(F('15.6', n.file, n.line, { what: 'for' }));
          if (countBreaks(n.body) > 1) out.push(F('15.4', n.file, n.line, { what: 'for' }));
          break;
        case 'while': case 'do':
          if (n.body.t !== 'block') out.push(F('15.6', n.file, n.line, { what: n.t === 'do' ? 'do' : 'while' }));
          if (countBreaks(n.body) > 1) out.push(F('15.4', n.file, n.line, { what: n.t }));
          break;
        case 'if': {
          if (n.then.t !== 'block') out.push(F('15.6', n.file, n.line, { what: 'if' }));
          if (n.else && n.else.t !== 'block' && n.else.t !== 'if') out.push(F('15.6', n.else.file, n.else.line, { what: 'else' }));
          const chained = parent && parent.t === 'if' && parent.else === n;
          if (!chained && n.else && n.else.t === 'if') { let k = n.else; while (k.else && k.else.t === 'if') k = k.else; if (!k.else) out.push(F('15.7', k.file, k.line)); }
          break;
        }
        case 'switch': {
          if (n.body.t !== 'block') { out.push(F('15.6', n.file, n.line, { what: 'switch' })); break; }
          const items = n.body.items, labels = items.filter((x) => x.t === 'case' || x.t === 'default');
          const di = labels.findIndex((x) => x.t === 'default');
          if (di < 0) out.push(F('16.4', n.file, n.line));
          else if (di !== 0 && di !== labels.length - 1) out.push(F('16.5', labels[di].file, labels[di].line));
          let clauses = 0, cur = null, lastLabel = null;
          const close = () => { if (lastLabel && (!cur || !cur.length)) out.push(F('16.3', lastLabel.file, lastLabel.line)); else if (cur && cur.length && cur[cur.length - 1].t !== 'break') out.push(F('16.3', cur[cur.length - 1].file, cur[cur.length - 1].line)); };
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (it.t === 'case' || it.t === 'default') { if (cur && cur.length) { close(); cur = null; } if (!cur) { cur = []; } lastLabel = it; continue; }
            if (cur) { if (!cur.length) clauses++; cur.push(it); }
          }
          if (lastLabel) close();
          if (clauses < 2) out.push(F('16.6', n.file, n.line, { n: clauses }));
          break;
        }
        case 'goto': out.push(F('15.1', n.file, n.line, { name: n.name })); break;
        case 'comma': out.push(F('12.3', n.file, n.line)); break;
        case 'call': {
          const f = bare(n.fn);
          if (f && f.t === 'id' && BANNED[f.v] && !definedFns.has(f.v)) out.push(F(BANNED[f.v], n.file, n.line, { what: f.v }));
          break;
        }
        default: break;
      }
    });
    walk(fn.body, (n) => {
      if ((n.t === 'un' || n.t === 'post') && (n.op === '++' || n.op === '--') && !allowed.has(n)) out.push(F('13.3', n.file, n.line, { op: n.op }));
      if (n.t === 'assign' && !allowed.has(n)) out.push(F('13.4', n.file, n.line, { op: n.op }));
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------- the whole project
export function checkProject(graph) {
  const out = [], at = new Map(graph.nodes.map((n) => [n.name, n]));
  for (const c of graph.cycles) for (const name of c) { const n = at.get(name); out.push(F('17.2', n.file, n.line, { fn: name, cycle: c.join(', ') })); }
  return out;
}
