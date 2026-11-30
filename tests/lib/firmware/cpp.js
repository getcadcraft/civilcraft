/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cpp.js — a C preprocessor for the Firmware add-on's checks (0.12 EC.17; DOM-free). Our own code from C99 § 6.10. It does enough to
 * follow a project's own headers and its simple macros, and it SAYS what it did not do (`notHandled`), so a finding is never silently
 * missed because a macro was not understood.
 *
 *   preprocess(files, entry, { defines }) → { tokens, notHandled, directives, includes, macros, problems }
 *     files      { 'src/main.c': text, 'inc/motor.h': text, … }   the files the person opened
 *     tokens     the unit after inclusion and macro replacement (ctoken.js tokens; each keeps the file and line it came from; `macro` names
 *                the macro a token came out of)
 *     directives [{ name, file, line, arg, system?, hash? }]   every directive that was in an active branch (the rule checks read these)
 *     notHandled [{ code, file, line, detail }]  codes:
 *        system_header    #include <…> of a header that is not among the files (the usual case: the compiler's own headers are not read)
 *        include_missing  #include "…" of a file that is not among the files
 *        hash_ops         a macro whose body uses # or ##: its uses are left as written
 *        variadic         a macro with `...`: its uses are left as written
 *        pragma           #pragma (passed over), _Pragma
 *        has_include      __has_include (taken as 0)
 *        include_macro    #include with a macro for the name
 *        include_next, line, ident, assert, unknown   other directives passed over
 *        if_expr          an #if expression that could not be worked out (taken as 0)
 *        include_depth    includes nested deeper than 40 (a loop)
 *        macro_call       (added by analyze.js from the parser) `NAME(…);` at file level whose macro no opened file defines
 * Handled: #include "…" (the including file's folder, then the whole file map, then the bare file name), include guards, object-like
 * macros, function-like macros with fixed parameters (arguments are fully replaced first, a macro is not replaced inside itself),
 * #undef, #if / #ifdef / #ifndef / #elif / #else / #endif with integer expressions and `defined`, #error in an active branch (a problem).
 * Not a compiler's preprocessor: predefined macros are only __STDC__, __STDC_VERSION__, __FILE__, __LINE__ and what `defines` gives.
 */
import { tokenize, intValue, charValue } from './ctoken.js';

const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const norm = (p) => { const out = []; for (const s of p.replace(/\\/g, '/').split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };

/** Find an included file in the map: beside the includer, as written, or by bare name (only when exactly one file has it). */
export function resolveInclude(files, name, from) {
  const a = norm((dirOf(from) ? dirOf(from) + '/' : '') + name); if (a in files) return a;
  const b = norm(name); if (b in files) return b;
  const tail = Object.keys(files).filter((k) => k === b || k.endsWith('/' + b));
  if (tail.length === 1) return tail[0];
  const base = b.split('/').pop(), byBase = Object.keys(files).filter((k) => k.split('/').pop() === base);
  return byBase.length === 1 ? byBase[0] : null;
}

export function preprocess(files, entry, { defines = {}, cache = null } = {}) {
  const out = [], notHandled = [], directives = [], includes = [], problems = [], macros = new Map();
  const seenNH = new Set();
  const nh = (code, file, line, detail = '') => { const k = code + '|' + detail; if (seenNH.has(k)) return; seenNH.add(k); notHandled.push({ code, file, line, detail }); };
  const lex = (name) => { if (cache && cache.has(name)) return cache.get(name); const r = tokenize(files[name], name); if (cache) cache.set(name, r); return r; };
  const T = (k, v) => ({ k, v, line: 0, file: '', bol: false, sp: true });
  for (const [k, v] of Object.entries({ __STDC__: '1', __STDC_VERSION__: '199901L', ...defines })) macros.set(k, { name: k, fn: false, body: tokenize(String(v), '').tokens });

  // ---- macro replacement (C99 § 6.10.3): a token carries the names it must not be replaced by again (`hide`)
  function expand(list, depth = 0) {
    const toks = list.slice(); let i = 0, guard = 0;
    const res = [];
    while (i < toks.length) {
      const t = toks[i];
      if (++guard > 400000) { res.push(...toks.slice(i)); break; }
      if (t.k !== 'id') { res.push(t); i++; continue; }
      if (t.v === '__LINE__') { res.push({ ...t, k: 'num', v: String(t.line) }); i++; continue; }
      if (t.v === '__FILE__') { res.push({ ...t, k: 'str', v: JSON.stringify(t.file) }); i++; continue; }
      if (t.v === '_Pragma') nh('pragma', t.file, t.line, '_Pragma');
      const m = macros.get(t.v);
      if (!m || (t.hide && t.hide.has(t.v)) || m.skip) { res.push(t); i++; continue; }
      const hide = new Set(t.hide || []); hide.add(m.name);
      const stamp = (b) => ({ ...b, line: t.line, file: t.file, hide: new Set([...hide, ...(b.hide || [])]), macro: m.name, bol: false });
      if (!m.fn) { toks.splice(i, 1, ...m.body.map(stamp)); continue; }
      if (!toks[i + 1] || toks[i + 1].v !== '(' || toks[i + 1].k !== 'punc') { res.push(t); i++; continue; }
      // collect the arguments
      let j = i + 2, d = 0, cur = []; const args = [];
      for (; j < toks.length; j++) {
        const u = toks[j];
        if (u.k === 'punc' && u.v === '(') d++;
        if (u.k === 'punc' && u.v === ')') { if (d === 0) break; d--; }
        if (u.k === 'punc' && u.v === ',' && d === 0) { args.push(cur); cur = []; continue; }
        cur.push(u);
      }
      if (j >= toks.length) { res.push(t); i++; continue; }           // no closing bracket in this stretch: leave it
      if (cur.length || args.length) args.push(cur);
      if (m.params.length === 1 && args.length === 0) args.push([]);
      if (args.length !== m.params.length) { problems.push({ code: 'cpp.args', file: t.file, line: t.line, vars: { name: m.name, want: m.params.length, got: args.length } }); res.push(t); i++; continue; }
      const full = args.map((a) => (depth < 60 ? expand(a, depth + 1) : a));
      const body = [];
      for (const b of m.body) { const pi = b.k === 'id' ? m.params.indexOf(b.v) : -1; if (pi >= 0) body.push(...full[pi].map((x) => ({ ...x, line: t.line, file: t.file, macro: m.name, hide: new Set([...hide, ...(x.hide || [])]) }))); else body.push(stamp(b)); }
      toks.splice(i, j - i + 1, ...body);
    }
    return res;
  }

  // ---- #if expressions (C99 § 6.10.1): integers only, every name left after replacement is 0
  function evalIf(line, file, ln) {
    const pre = [];
    for (let i = 0; i < line.length; i++) {
      const t = line[i];
      if (t.k === 'id' && t.v === 'defined') {
        let name = null;
        if (line[i + 1] && line[i + 1].v === '(' && line[i + 2] && line[i + 3] && line[i + 3].v === ')') { name = line[i + 2].v; i += 3; }
        else if (line[i + 1] && line[i + 1].k === 'id') { name = line[i + 1].v; i += 1; }
        pre.push({ ...t, k: 'num', v: name !== null && macros.has(name) ? '1' : '0' }); continue;
      }
      if (t.k === 'id' && (t.v === '__has_include' || t.v === '__has_include_next')) { nh('has_include', file, ln); let d = 0, j = i + 1; for (; j < line.length; j++) { if (line[j].v === '(') d++; if (line[j].v === ')') { d--; if (d === 0) break; } } i = j; pre.push({ ...t, k: 'num', v: '0' }); continue; }
      pre.push(t);
    }
    const toks = expand(pre); let p = 0;
    const peek = () => (toks[p] ? toks[p].v : undefined), next = () => toks[p++];
    const bad = () => { throw new Error('expr'); };
    function prim() {
      const t = next(); if (!t) bad();
      if (t.k === 'num') { const v = intValue(t.v); if (Number.isNaN(v)) bad(); return v; }
      if (t.k === 'chr') return charValue(t.v);
      if (t.k === 'id') return 0;
      if (t.v === '(') { const v = cond(); if (!next() || toks[p - 1].v !== ')') bad(); return v; }
      if (t.v === '!') return prim() ? 0 : 1;
      if (t.v === '-') return -prim();
      if (t.v === '+') return prim();
      if (t.v === '~') return ~prim();
      return bad();
    }
    const LV = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
    function bin(l) {
      if (l >= LV.length) return prim();
      let a = bin(l + 1);
      while (toks[p] && toks[p].k === 'punc' && LV[l].includes(peek())) {
        const op = next().v, b = bin(l + 1);
        a = op === '||' ? (a || b ? 1 : 0) : op === '&&' ? (a && b ? 1 : 0) : op === '|' ? a | b : op === '^' ? a ^ b : op === '&' ? a & b : op === '==' ? +(a === b) : op === '!=' ? +(a !== b)
          : op === '<' ? +(a < b) : op === '>' ? +(a > b) : op === '<=' ? +(a <= b) : op === '>=' ? +(a >= b) : op === '<<' ? a * 2 ** b : op === '>>' ? Math.floor(a / 2 ** b) : op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b
          : b === 0 ? bad() : op === '/' ? Math.trunc(a / b) : a % b;
      }
      return a;
    }
    function cond() { const c = bin(0); if (peek() === '?') { next(); const a = cond(); if (!next() || toks[p - 1].v !== ':') bad(); const b = cond(); return c ? a : b; } return c; }
    try { const v = cond(); if (p < toks.length) bad(); return v !== 0; } catch { nh('if_expr', file, ln, line.map((t) => t.v).join(' ').slice(0, 80)); return false; }
  }

  function run(name, depth) {
    const { tokens } = lex(name);
    // split into lines of tokens
    const lines = []; for (const t of tokens) { if (t.bol || !lines.length) lines.push([]); lines[lines.length - 1].push(t); }
    const st = [];   // conditional stack: { live (this branch is read), taken (a branch was read), outer (the enclosing state) }
    const live = () => st.every((s) => s.live);
    let run_ = [];   // text tokens waiting for replacement (a macro call may span lines)
    const flush = () => { if (run_.length) { out.push(...expand(run_)); run_ = []; } };
    for (const L of lines) {
      if (!(L[0].k === 'punc' && L[0].v === '#')) { if (live()) run_.push(...L); continue; }
      const d = L[1], dn = d ? d.v : '', rest = L.slice(2), ln = L[0].line;
      if (dn === 'if' || dn === 'ifdef' || dn === 'ifndef') {
        const outer = live(); let v = false;
        if (outer) { flush(); v = dn === 'if' ? evalIf(rest, name, ln) : (rest[0] ? macros.has(rest[0].v) : false) === (dn === 'ifdef'); directives.push({ name: dn, file: name, line: ln, arg: rest.map((t) => t.v).join(' ') }); }
        st.push({ live: outer && v, taken: v, outer }); continue;
      }
      if (dn === 'elif') { const s = st[st.length - 1]; if (!s) { problems.push({ code: 'cpp.stray', file: name, line: ln, vars: { name: dn } }); continue; } if (s.outer) flush(); const v = s.outer && !s.taken && evalIf(rest, name, ln); s.live = v; if (v) s.taken = true; continue; }
      if (dn === 'else') { const s = st[st.length - 1]; if (!s) { problems.push({ code: 'cpp.stray', file: name, line: ln, vars: { name: dn } }); continue; } if (s.outer) flush(); s.live = s.outer && !s.taken; s.taken = true; continue; }
      if (dn === 'endif') { if (!st.length) { problems.push({ code: 'cpp.stray', file: name, line: ln, vars: { name: dn } }); continue; } if (st[st.length - 1].outer) flush(); st.pop(); continue; }
      if (!live()) continue;
      flush();
      if (!d) continue;   // the null directive
      if (dn === 'include') {
        const first = rest[0];
        if (first && first.k === 'str') {
          const inc = first.v.slice(1, -1), hit = resolveInclude(files, inc, name);
          directives.push({ name: 'include', file: name, line: ln, arg: inc, system: false, found: !!hit });
          if (!hit) nh('include_missing', name, ln, inc);
          else if (depth >= 40) nh('include_depth', name, ln, inc);
          else { includes.push({ from: name, file: hit, line: ln }); run(hit, depth + 1); }
        } else if (first && first.v === '<') {
          const inc = rest.slice(1, rest.findIndex((t) => t.v === '>')).map((t) => t.v).join('');
          const hit = resolveInclude(files, inc, name);
          directives.push({ name: 'include', file: name, line: ln, arg: inc, system: true, found: !!hit });
          if (hit && depth < 40) { includes.push({ from: name, file: hit, line: ln }); run(hit, depth + 1); } else nh('system_header', name, ln, inc);
        } else { directives.push({ name: 'include', file: name, line: ln, arg: rest.map((t) => t.v).join(''), system: false, found: false }); nh('include_macro', name, ln, rest.map((t) => t.v).join('')); }
        continue;
      }
      if (dn === 'define') {
        const nm = rest[0]; if (!nm || nm.k !== 'id') { problems.push({ code: 'cpp.define', file: name, line: ln, vars: {} }); continue; }
        const m = { name: nm.v, fn: false, params: [], body: [], file: name, line: ln };
        let k = 1;
        if (rest[1] && rest[1].v === '(' && !rest[1].sp) {
          m.fn = true; k = 2;
          for (; k < rest.length && rest[k].v !== ')'; k++) { if (rest[k].v === ',') continue; if (rest[k].v === '...') { m.variadic = true; continue; } m.params.push(rest[k].v); if (rest[k + 1] && rest[k + 1].v === '...') m.variadic = true; }
          k++;
        }
        m.body = rest.slice(k).map((t) => ({ ...t, bol: false }));
        const hash = m.body.filter((t) => t.k === 'punc' && (t.v === '#' || t.v === '##')).map((t) => t.v);
        if (hash.length) { m.skip = true; nh('hash_ops', name, ln, m.name); }
        if (m.variadic) { m.skip = true; nh('variadic', name, ln, m.name); }
        macros.set(m.name, m);
        directives.push({ name: 'define', file: name, line: ln, arg: m.name, hash: [...new Set(hash)], fn: m.fn });
        continue;
      }
      if (dn === 'undef') { if (rest[0]) macros.delete(rest[0].v); directives.push({ name: 'undef', file: name, line: ln, arg: rest[0] ? rest[0].v : '' }); continue; }
      if (dn === 'error') { problems.push({ code: 'cpp.error', file: name, line: ln, vars: { text: rest.map((t) => t.v).join(' ').slice(0, 200) } }); directives.push({ name: 'error', file: name, line: ln, arg: '' }); continue; }
      if (dn === 'pragma') { directives.push({ name: 'pragma', file: name, line: ln, arg: rest.map((t) => t.v).join(' ') }); nh('pragma', name, ln, rest.map((t) => t.v).join(' ').slice(0, 60)); continue; }
      if (dn === 'warning') { directives.push({ name: 'warning', file: name, line: ln, arg: '' }); continue; }
      const code = ['include_next', 'line', 'ident', 'assert'].includes(dn) ? dn : 'unknown';
      directives.push({ name: dn, file: name, line: ln, arg: '' }); nh(code, name, ln, dn);
    }
    flush();
    if (st.length) problems.push({ code: 'cpp.open_if', file: name, line: lines.length ? lines[lines.length - 1][0].line : 1, vars: {} });
  }
  if (!(entry in files)) { problems.push({ code: 'cpp.nofile', file: entry, line: 0, vars: {} }); return { tokens: out, notHandled, directives, includes, macros, problems }; }
  run(entry, 0);
  return { tokens: out, notHandled, directives, includes, macros, problems };
}
