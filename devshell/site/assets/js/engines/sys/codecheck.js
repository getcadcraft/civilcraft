/* SPDX-License-Identifier: Apache-2.0 */
/**
 * codecheck.js — code-rule checks on the C that the add-on generates (0.12 EC.14.2; DOM-free, no imports).
 *
 * WHAT IT IS: nine small rules of our own, read off the generated text with a plain tokenizer, that say whether the generated code keeps to
 * habits safety-minded C usually asks for (no heap, no goto, braces on every branch, a default in every switch, fixed-width integer types,
 * no equality test on a floating-point constant, one return at the end of each function, no recursion, every local variable set where it is
 * declared), plus figures per function (lines, branches). It tells you the generated code is tidy in these ways.
 *
 * WHAT IT IS NOT: code generation "to a certified standard". Certification needs a qualified code generator and a certification body, which
 * we are not; no standard's rule numbers are claimed here. For the MISRA C:2012 subset (matched from public summaries, not checked
 * against the document) and a proof of no run-time errors, the Firmware add-on reads the same files.
 *
 *   RULES                      [{ rule, key }]     text keys `blockdiagram.code.rule.<id>` / `blockdiagram.code.find.<id>`
 *   checkCode(files, { maxBranches }) → { findings: [{ rule, file, line, vars }], functions: [{ name, file, line, lines, branches, returns }], over: [{ fn, file, line, branches, limit }], ok }
 */
export const RULES = Object.freeze(['heap', 'goto', 'braces', 'switch_default', 'fixed_width', 'float_equal', 'single_return', 'recursion', 'uninit_decl'].map((rule) => ({ rule, key: 'blockdiagram.code.rule.' + rule })));

function tokens(src) {
  const out = []; const s = String(src).replace(/\r\n?/g, '\n'); let i = 0, line = 1; const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t') { i++; continue; }
    if (c === '/' && s[i + 1] === '*') { let j = i + 2; while (j < n && !(s[j] === '*' && s[j + 1] === '/')) { if (s[j] === '\n') line++; j++; } i = j + 2; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < n && s[i] !== '\n') i++; continue; }
    if (c === '#') { while (i < n && s[i] !== '\n') { if (s[i] === '\\' && s[i + 1] === '\n') { line++; i++; } i++; } continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < n && s[j] !== c) { if (s[j] === '\\') j++; j++; } out.push({ k: 's', v: s.slice(i, j + 1), line }); i = j + 1; continue; }
    if (/[A-Za-z_]/.test(c)) { let j = i + 1; while (j < n && /[A-Za-z0-9_]/.test(s[j])) j++; out.push({ k: 'i', v: s.slice(i, j), line }); i = j; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] || ''))) { let j = i + 1; while (j < n && (/[0-9A-Za-z_.]/.test(s[j]) || ((s[j] === '+' || s[j] === '-') && /[eE]/.test(s[j - 1]) && !/^0[xX]/.test(s.slice(i, j))))) j++; out.push({ k: 'n', v: s.slice(i, j), line }); i = j; continue; }
    const two = s.slice(i, i + 2); if (['==', '!=', '<=', '>=', '&&', '||', '++', '--', '->', '<<', '>>', '+=', '-=', '*=', '/='].includes(two)) { out.push({ k: 'p', v: two, line }); i += 2; continue; }
    out.push({ k: 'p', v: c, line }); i++;
  }
  return out;
}
const TYPES = /^(?:u?int(?:8|16|32|64)_t|bool|double|float|size_t|[A-Za-z_][A-Za-z0-9_]*_t)$/;
const BRANCH = new Set(['if', 'for', 'while', 'case', '&&', '||', '?']);

export function checkCode(files, { maxBranches = 0 } = {}) {
  const findings = [], functions = [], over = [], F = (rule, file, line, vars = {}) => findings.push({ rule, file, line, vars });
  const calls = new Map();
  for (const file of Object.keys(files).filter((n) => /\.c$/i.test(n)).sort()) {
    const t = tokens(files[file]);
    const is = (i, v) => t[i] && t[i].v === v && t[i].k !== 's';
    // functions: `name ( … ) {` at brace depth 0, the previous token a name or a star
    let depth = 0;
    for (let i = 0; i < t.length; i++) {
      if (is(i, '{')) depth++; else if (is(i, '}')) depth--;
      if (depth !== 0 || t[i].k !== 'i' || !is(i + 1, '(') || ['if', 'for', 'while', 'switch', 'return', 'sizeof'].includes(t[i].v)) continue;
      let j = i + 2, d = 1; while (j < t.length && d > 0) { if (is(j, '(')) d++; else if (is(j, ')')) d--; j++; }
      if (!is(j, '{')) continue;
      let k = j, bd = 0; for (; k < t.length; k++) { if (is(k, '{')) bd++; else if (is(k, '}')) { bd--; if (bd === 0) break; } }
      const name = t[i].v, body = t.slice(j, k + 1);
      let returns = 0, branches = 0; const callees = new Set();
      body.forEach((x, q) => { if (x.k === 'i' && x.v === 'return') returns++; if (BRANCH.has(x.v) && x.k !== 's') branches++; if (x.k === 'i' && body[q + 1] && body[q + 1].v === '(' && !['if', 'for', 'while', 'switch', 'return', 'sizeof'].includes(x.v) && !(q > 0 && body[q - 1].v === '.')) callees.add(x.v); });
      const lastIsReturn = (() => { let q = body.length - 2; if (q < 0) return false; if (body[q].v !== ';') return false; q--; while (q >= 0 && body[q].v !== ';' && body[q].v !== '{' && body[q].v !== '}') q--; return body[q + 1] && body[q + 1].v === 'return'; })();
      if (returns > 1 || (returns === 1 && !lastIsReturn)) F('single_return', file, t[i].line, { fn: name, n: returns });
      functions.push({ name, file, line: t[i].line, lines: t[k].line - t[i].line + 1, branches: branches + 1, returns });
      calls.set(name, { callees, file, line: t[i].line });
      if (maxBranches > 0 && branches + 1 > maxBranches) over.push({ fn: name, file, line: t[i].line, branches: branches + 1, limit: maxBranches });
      i = k;
    }
    for (let i = 0; i < t.length; i++) {
      const x = t[i]; if (x.k === 's') continue;
      if (x.k === 'i') {
        if (/^(malloc|calloc|realloc|free)$/.test(x.v) && is(i + 1, '(')) F('heap', file, x.line, { what: x.v });
        if (x.v === 'goto') F('goto', file, x.line);
        if (/^(int|long|short|unsigned|signed|char)$/.test(x.v) && !(is(i - 1, '(') && is(i + 1, ')') && false)) F('fixed_width', file, x.line, { what: x.v });
        if ((x.v === 'if' || x.v === 'for' || x.v === 'while') && is(i + 1, '(')) {
          let j = i + 2, d = 1; while (j < t.length && d > 0) { if (is(j, '(')) d++; else if (is(j, ')')) d--; j++; }
          if (!is(j, '{') && !(x.v === 'while' && is(j, ';') && t[i - 1] && t[i - 1].v === '}')) F('braces', file, x.line, { what: x.v });
        }
        if (x.v === 'else' && !is(i + 1, '{') && !is(i + 1, 'if')) F('braces', file, x.line, { what: 'else' });
        if (x.v === 'switch') {
          let j = i + 1; while (j < t.length && !is(j, '{')) j++;
          let d = 0, k = j, has = false; for (; k < t.length; k++) { if (is(k, '{')) d++; else if (is(k, '}')) { d--; if (d === 0) break; } else if (d === 1 && t[k].v === 'default' && t[k].k === 'i') has = true; }
          if (!has) F('switch_default', file, x.line);
        }
        // a local variable declared without a value: `type name ;` right after a `;` `{` or `}`
        if (TYPES.test(x.v) && t[i + 1] && t[i + 1].k === 'i' && is(i + 2, ';') && (i === 0 || ['{', ';', '}'].includes(t[i - 1].v)) && !/^(typedef|extern)$/.test(t[i - 1] ? t[i - 1].v : '')) {
          // only inside a function body (depth > 0): count braces up to here
          let d = 0; for (let q = 0; q < i; q++) { if (is(q, '{')) d++; else if (is(q, '}')) d--; }
          if (d > 0) F('uninit_decl', file, x.line, { name: t[i + 1].v });
        }
      }
      if ((is(i, '==') || is(i, '!=')) && ((t[i - 1] && t[i - 1].k === 'n' && /[.eE]/.test(t[i - 1].v) && !/^0[xX]/.test(t[i - 1].v)) || (t[i + 1] && t[i + 1].k === 'n' && /[.eE]/.test(t[i + 1].v) && !/^0[xX]/.test(t[i + 1].v)))) F('float_equal', file, x.line);
    }
  }
  // recursion: a cycle in the calls between functions of the files
  const names = new Set(calls.keys()); const color = new Map(); const reported = new Set();
  const dfs = (n, stack) => { color.set(n, 1); for (const c of calls.get(n).callees) { if (!names.has(c)) continue; if (color.get(c) === 1) { const at = calls.get(c); const key = c; if (!reported.has(key)) { reported.add(key); F('recursion', at.file, at.line, { fn: c, cycle: [...stack.slice(stack.indexOf(c)), c].join(', ') }); } } else if (!color.has(c)) dfs(c, [...stack, c]); } color.set(n, 2); };
  for (const n of names) if (!color.has(n)) dfs(n, [n]);
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { ok: findings.length === 0, findings, functions, over };
}
