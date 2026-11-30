/* SPDX-License-Identifier: Apache-2.0 */
/**
 * langchecks.js — a first rule set for C++ and Rust sources (0.12 EC.17.2; DOM-free).
 *
 * These are OUR rules, written for this add-on: a rule names a plain, widely agreed risk in embedded code (raw memory, silent narrowing,
 * panics, unexplained `unsafe`). They are not a published standard and no published rule set is claimed: nothing here is "not checked
 * against the standard", because no standard is involved. Each rule is narrow and syntactic and misses what it cannot see. No finding
 * is not a clean bill.
 *
 *  C++    read with our C tokenizer (ctoken.js): it knows `//`, `/* *\/`, strings, numbers and C punctuation. It does NOT read raw string
 *         literals (R"(…)"), user-defined literals or the `::` and `<…>` structure of templates, so a program that leans on those can show
 *         wrong lines. The rules work on tokens and on brace-matched class bodies; they do not build a C++ tree or work out types.
 *  Rust   read with our own tokenizer below (nested block comments, raw and byte strings, lifetimes against character literals).
 *
 *   checkCpp(files) / checkRust(files) → { findings: [{ rule, file, line, vars }], functions (Rust: figures), counts }
 *   CPP_RULES, RUST_RULES   [{ rule, key, severity: 'required' | 'advisory' }]  key = 'firmware.rule.<rule with . for _>' text keys
 */
import { tokenize } from './ctoken.js';

const R = (rule, severity) => ({ rule, severity, key: 'firmware.xrule.' + rule.replace(/\./g, '_') });
export const CPP_RULES = Object.freeze([
  R('cpp.raw_new', 'required'), R('cpp.c_alloc', 'required'), R('cpp.using_namespace_header', 'required'), R('cpp.c_cast', 'advisory'), R('cpp.catch_all', 'advisory'),
  R('cpp.virtual_dtor', 'required'), R('cpp.null_macro', 'advisory'), R('cpp.goto', 'advisory'), R('cpp.explicit_ctor', 'advisory'), R('cpp.rule_of_three', 'required'),
  R('cpp.macro_constant', 'advisory'),
]);
export const RUST_RULES = Object.freeze([
  R('rust.unsafe_no_safety', 'required'), R('rust.unwrap', 'required'), R('rust.panic_macro', 'required'), R('rust.lossy_cast', 'advisory'), R('rust.static_mut', 'required'),
  R('rust.transmute', 'required'), R('rust.mem_forget', 'advisory'), R('rust.allow_attr', 'advisory'), R('rust.dbg', 'advisory'), R('rust.raw_pointer', 'advisory'),
]);
const F = (rule, file, line, vars = {}) => ({ rule, file, line, vars });
export const isCpp = (n) => /\.(cpp|cc|cxx|hpp|hh|hxx|ipp)$/i.test(n);
export const isRust = (n) => /\.rs$/i.test(n);
const isHeader = (n) => /\.(hpp|hh|hxx|h|ipp)$/i.test(n);

// ---------------------------------------------------------------------------------------------------- C++
const BUILTIN = new Set(['int', 'char', 'short', 'long', 'float', 'double', 'unsigned', 'signed', 'bool', 'void', 'size_t', 'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'int8_t', 'int16_t', 'int32_t', 'int64_t', 'intptr_t', 'uintptr_t']);
const isId = (t, v) => t && t.k === 'id' && (v === undefined || t.v === v);
const isP = (t, v) => t && t.k === 'punc' && t.v === v;
/** [{ name, kind, line, open, close }] for every `class X … {` / `struct X … {` with a body (token indexes of the braces). */
function classBodies(toks) {
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    if (!(isId(toks[i], 'class') || isId(toks[i], 'struct')) || !isId(toks[i + 1])) continue;
    if (i > 0 && isId(toks[i - 1], 'enum')) continue;
    let j = i + 2;
    while (j < toks.length && !isP(toks[j], '{') && !isP(toks[j], ';')) j++;
    if (!isP(toks[j], '{')) continue;
    let d = 0, k = j;
    for (; k < toks.length; k++) { if (isP(toks[k], '{')) d++; else if (isP(toks[k], '}')) { d--; if (d === 0) break; } }
    out.push({ name: toks[i + 1].v, kind: toks[i].v, line: toks[i].line, open: j, close: k });
  }
  return out;
}
export function checkCpp(files) {
  const findings = [];
  for (const file of Object.keys(files).filter(isCpp).sort()) {
    const lx = tokenize(files[file], file), toks = lx.tokens;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.k === 'id') {
        if (t.v === 'new' && !isP(toks[i - 1], '.') && !(isId(toks[i - 1], 'operator'))) findings.push(F('cpp.raw_new', file, t.line, { what: 'new' }));
        else if (t.v === 'delete' && !isP(toks[i - 1], '=') && !isId(toks[i - 1], 'operator')) findings.push(F('cpp.raw_new', file, t.line, { what: 'delete' }));
        else if (/^(malloc|calloc|realloc|free)$/.test(t.v) && isP(toks[i + 1], '(')) findings.push(F('cpp.c_alloc', file, t.line, { what: t.v }));
        else if (t.v === 'using' && isId(toks[i + 1], 'namespace') && isHeader(file)) findings.push(F('cpp.using_namespace_header', file, t.line));
        else if (t.v === 'catch' && isP(toks[i + 1], '(') && isP(toks[i + 2], '...')) findings.push(F('cpp.catch_all', file, t.line));
        else if (t.v === 'NULL') findings.push(F('cpp.null_macro', file, t.line));
        else if (t.v === 'goto') findings.push(F('cpp.goto', file, t.line));
      }
      // a C-style cast: ( builtin-type words [*] ) then an operand
      if (isP(t, '(') && toks[i + 1] && toks[i + 1].k === 'id' && BUILTIN.has(toks[i + 1].v) && (!isId(toks[i - 1]) || /^(return|else|case|throw|do)$/.test(toks[i - 1].v))) {
        let j = i + 1; while (isId(toks[j]) && BUILTIN.has(toks[j].v)) j++; while (isP(toks[j], '*')) j++;
        const n = toks[j + 1];
        if (isP(toks[j], ')') && n && (n.k === 'id' || n.k === 'num' || isP(n, '(') || isP(n, '-') || isP(n, '&')) && !(j === i + 2 && toks[i + 1].v === 'void')) findings.push(F('cpp.c_cast', file, t.line, { to: toks.slice(i + 1, j).map((x) => x.v).join(' ') }));
      }
      // #define NAME <number or string>
      if (t.bol && isP(t, '#') && isId(toks[i + 1], 'define') && isId(toks[i + 2]) && toks[i + 3] && toks[i + 3].line === t.line && (toks[i + 3].k === 'num' || toks[i + 3].k === 'str') && !isP(toks[i + 2 + 1], '(')) findings.push(F('cpp.macro_constant', file, t.line, { name: toks[i + 2].v }));
    }
    for (const c of classBodies(toks)) {
      const body = toks.slice(c.open + 1, c.close);
      let virt = false, virtDtor = false, hasDtor = false, copyOps = false;
      for (let i = 0; i < body.length; i++) {
        const t = body[i];
        if (isId(t, 'virtual')) { virt = true; if (isP(body[i + 1], '~')) virtDtor = true; }
        if (isP(t, '~') && isId(body[i + 1], c.name)) { const defd = isP(body[i + 4], '=') && isId(body[i + 5], 'default'); if (!defd) hasDtor = true; if (isId(body[i - 1], 'virtual') || isId(body[i - 2], 'virtual')) virtDtor = true; }
        if (isId(t, 'operator') && isP(body[i + 1], '=')) copyOps = true;
        if (isId(t, c.name) && isP(body[i + 1], '(') && isId(body[i + 2], 'const') && isId(body[i + 3], c.name)) copyOps = true;
        // a one-argument constructor that is not explicit and not a copy: `Name ( T x ) ;` or `{` or `:` straight after an access label or a member end
        if (isId(t, c.name) && isP(body[i + 1], '(') && !isP(body[i - 1], '~') && (i === 0 || isP(body[i - 1], ';') || isP(body[i - 1], '{') || isP(body[i - 1], '}') || isP(body[i - 1], ':') || isId(body[i - 1], 'inline') || isId(body[i - 1], 'constexpr'))) {
          let j = i + 2, d = 1, commas = 0, any = false, names = false;
          for (; j < body.length && d > 0; j++) { if (isP(body[j], '(')) d++; else if (isP(body[j], ')')) { d--; if (d === 0) break; } else if (isP(body[j], ',') && d === 1) commas++; else if (isP(body[j], '=') && d === 1) commas = -99; else { any = true; if (isId(body[j], c.name)) names = true; } }
          if (any && commas === 0 && !names && !isId(body[i - 1], 'explicit') && !isId(body[i - 2], 'explicit')) findings.push(F('cpp.explicit_ctor', file, t.line, { cls: c.name }));
        }
      }
      if (virt && !virtDtor) findings.push(F('cpp.virtual_dtor', file, c.line, { cls: c.name }));
      if (hasDtor && !copyOps) findings.push(F('cpp.rule_of_three', file, c.line, { cls: c.name }));
    }
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { findings, counts: counts(findings) };
}

// ---------------------------------------------------------------------------------------------------- Rust
/** Our Rust tokenizer. → { tokens: [{ k: 'id'|'num'|'str'|'chr'|'life'|'punc', v, line }], comments: [{ line, endLine, text, doc }] } */
export function rustTokenize(src) {
  const tokens = [], comments = [];
  const s = String(src).replace(/\r\n?/g, '\n'), n = s.length;
  let i = 0, line = 1;
  const P3 = ['<<=', '>>=', '...', '..='], P2 = ['::', '->', '=>', '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '^=', '&=', '|=', '<<', '>>', '..'];
  const idStart = (c) => /[A-Za-z_\u0080-￿]/.test(c), idPart = (c) => /[A-Za-z0-9_\u0080-￿]/.test(c);
  while (i < n) {
    const c = s[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t') { i++; continue; }
    if (c === '/' && s[i + 1] === '/') { let j = i; while (j < n && s[j] !== '\n') j++; comments.push({ line, endLine: line, text: s.slice(i + 2, j), doc: s[i + 2] === '/' || s[i + 2] === '!' }); i = j; continue; }
    if (c === '/' && s[i + 1] === '*') { // nested
      const l0 = line; let d = 1, j = i + 2;
      while (j < n && d > 0) { if (s[j] === '/' && s[j + 1] === '*') { d++; j += 2; } else if (s[j] === '*' && s[j + 1] === '/') { d--; j += 2; } else { if (s[j] === '\n') line++; j++; } }
      comments.push({ line: l0, endLine: line, text: s.slice(i + 2, j - 2), doc: false }); i = j; continue;
    }
    // raw strings r"…", r#"…"#, br#"…"#
    const rm = /^(?:b?r)(#*)"/.exec(s.slice(i, i + 12));
    if (rm && (i === 0 || !idPart(s[i - 1]))) {
      const close = '"' + rm[1], from = i + rm[0].length; const e = s.indexOf(close, from); const end = e < 0 ? n : e + close.length;
      const text = s.slice(i, end); tokens.push({ k: 'str', v: text, line }); for (const ch of text) if (ch === '\n') line++; i = end; continue;
    }
    if (c === '"' || (c === 'b' && s[i + 1] === '"')) {
      const l0 = line; let j = i + (c === 'b' ? 2 : 1);
      while (j < n && s[j] !== '"') { if (s[j] === '\\') j++; if (s[j] === '\n') line++; j++; }
      tokens.push({ k: 'str', v: s.slice(i, j + 1), line: l0 }); i = j + 1; continue;
    }
    if (c === "'" || (c === 'b' && s[i + 1] === "'")) {
      const st = c === 'b' ? i + 1 : i;
      // a character literal 'x' or '\n' or '\u{…}'; otherwise a lifetime 'name
      const m = /^'(?:\\(?:u\{[0-9a-fA-F_]+\}|x[0-9a-fA-F]{2}|.)|[^\\'\n])'/.exec(s.slice(st, st + 14));
      if (m) { tokens.push({ k: 'chr', v: s.slice(i, st + m[0].length), line }); i = st + m[0].length; continue; }
      let j = st + 1; while (j < n && idPart(s[j])) j++;
      tokens.push({ k: 'life', v: s.slice(st, j), line }); i = j; continue;
    }
    if (idStart(c)) { let j = i + 1; while (j < n && idPart(s[j])) j++; tokens.push({ k: 'id', v: s.slice(i, j), line }); i = j; continue; }
    if (/[0-9]/.test(c)) { let j = i + 1; while (j < n && (/[0-9a-zA-Z_]/.test(s[j]) || (s[j] === '.' && /[0-9]/.test(s[j + 1] || '')) || ((s[j] === '+' || s[j] === '-') && /[eE]/.test(s[j - 1]) && !/^0[xX]/.test(s.slice(i, j))))) j++; tokens.push({ k: 'num', v: s.slice(i, j), line }); i = j; continue; }
    const p3 = s.slice(i, i + 3), p2 = s.slice(i, i + 2);
    if (P3.includes(p3)) { tokens.push({ k: 'punc', v: p3, line }); i += 3; continue; }
    if (P2.includes(p2)) { tokens.push({ k: 'punc', v: p2, line }); i += 2; continue; }
    tokens.push({ k: 'punc', v: c, line }); i++;
  }
  return { tokens, comments };
}
const NARROW = new Set(['u8', 'i8', 'u16', 'i16', 'u32', 'i32', 'f32']);
/** Token index ranges inside items marked #[test] or #[cfg(test)]. */
function testRanges(toks) {
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    if (!(isP(toks[i], '#') && isP(toks[i + 1], '['))) continue;
    let j = i + 2, d = 1; const ids = [];
    for (; j < toks.length && d > 0; j++) { if (isP(toks[j], '[')) d++; else if (isP(toks[j], ']')) d--; else ids.push(toks[j].v); }
    const txt = ids.join(' ');
    if (!(txt === 'test' || /^cfg\s*\(\s*test\s*\)$/.test(txt.replace(/\s+/g, ' ').replace(/ \( /, '(').replace(/ \)/, ')')) || (ids[0] === 'cfg' && ids.includes('test') && !ids.includes('not')))) continue;
    let k = j; while (k < toks.length && !isP(toks[k], '{') && !isP(toks[k], ';')) k++;
    if (!isP(toks[k], '{')) continue;
    let dd = 0, e = k; for (; e < toks.length; e++) { if (isP(toks[e], '{')) dd++; else if (isP(toks[e], '}')) { dd--; if (dd === 0) break; } }
    out.push([i, e]);
  }
  return out;
}
export function checkRust(files) {
  const findings = [], functions = [];
  for (const file of Object.keys(files).filter(isRust).sort()) {
    const { tokens: toks, comments } = rustTokenize(files[file]);
    const tests = testRanges(toks), inTest = (i) => tests.some(([a, b]) => i >= a && i <= b);
    const safety = comments.filter((c) => /SAFETY\s*:/.test(c.text));
    const hasSafety = (line) => safety.some((c) => c.endLine >= line - 3 && c.line <= line);
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.k === 'id') {
        if (t.v === 'unsafe' && (isP(toks[i + 1], '{') || isId(toks[i + 1], 'fn') || isId(toks[i + 1], 'impl') || isId(toks[i + 1], 'trait'))) {
          if (!hasSafety(t.line) && !(isP(toks[i + 1], '{') && safety.some((c) => c.line >= t.line && c.line <= t.line + 2))) findings.push(F('rust.unsafe_no_safety', file, t.line, { what: isP(toks[i + 1], '{') ? 'block' : toks[i + 1].v }));
        }
        if ((t.v === 'unwrap' || t.v === 'expect') && isP(toks[i - 1], '.') && isP(toks[i + 1], '(') && !inTest(i)) findings.push(F('rust.unwrap', file, t.line, { what: t.v }));
        if (/^(panic|todo|unimplemented)$/.test(t.v) && isP(toks[i + 1], '!') && !inTest(i)) findings.push(F('rust.panic_macro', file, t.line, { what: t.v + '!' }));
        if (t.v === 'dbg' && isP(toks[i + 1], '!')) findings.push(F('rust.dbg', file, t.line));
        if (t.v === 'as' && toks[i + 1] && toks[i + 1].k === 'id' && NARROW.has(toks[i + 1].v) && !isP(toks[i - 1], '::')) findings.push(F('rust.lossy_cast', file, t.line, { to: toks[i + 1].v }));
        if (t.v === 'static' && isId(toks[i + 1], 'mut')) findings.push(F('rust.static_mut', file, t.line));
        if (t.v === 'transmute') findings.push(F('rust.transmute', file, t.line));
        if (t.v === 'forget' && isP(toks[i + 1], '(') && (isP(toks[i - 1], '::') || true) && !isId(toks[i - 1], 'fn')) findings.push(F('rust.mem_forget', file, t.line));
      }
      if (isP(t, '#') && (isP(toks[i + 1], '[') || (isP(toks[i + 1], '!') && isP(toks[i + 2], '['))) ) {
        const k = isP(toks[i + 1], '!') ? i + 3 : i + 2;
        if (isId(toks[k], 'allow')) findings.push(F('rust.allow_attr', file, t.line));
      }
      if (isP(t, '*') && (isId(toks[i + 1], 'const') || isId(toks[i + 1], 'mut')) && toks[i + 2] && (toks[i + 2].k === 'id' || isP(toks[i + 2], '(') || isP(toks[i + 2], '[') || isP(toks[i + 2], '&')) && (isP(toks[i - 1], ':') || isP(toks[i - 1], '>') || isP(toks[i - 1], '->') || isP(toks[i - 1], '(') || isP(toks[i - 1], ',') || isId(toks[i - 1], 'as'))) findings.push(F('rust.raw_pointer', file, t.line, { kind: toks[i + 1].v }));
    }
    // functions with a figure for how branchy they are (counts of if, else if, match arms, loops, && || ?)
    for (let i = 0; i < toks.length; i++) {
      if (!(isId(toks[i], 'fn') && isId(toks[i + 1]))) continue;
      let j = i + 2, d = 0; while (j < toks.length && !(isP(toks[j], '{') && d === 0) && !(isP(toks[j], ';') && d === 0)) { if (isP(toks[j], '(') || isP(toks[j], '[')) d++; else if (isP(toks[j], ')') || isP(toks[j], ']')) d--; j++; }
      if (!isP(toks[j], '{')) continue;
      let bd = 0, e = j, cx = 1;
      for (; e < toks.length; e++) {
        const x = toks[e];
        if (isP(x, '{')) bd++; else if (isP(x, '}')) { bd--; if (bd === 0) break; }
        else if (x.k === 'id' && (x.v === 'if' || x.v === 'while' || x.v === 'for' || x.v === 'loop')) cx++;
        else if (isP(x, '=>') || isP(x, '&&') || isP(x, '||') || (isP(x, '?') && !isP(toks[e - 1], '?'))) cx++;
      }
      functions.push({ name: toks[i + 1].v, file, line: toks[i].line, endLine: toks[Math.min(e, toks.length - 1)].line, complexity: cx, unsafe: isId(toks[i - 1], 'unsafe') });
    }
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { findings, functions, counts: counts(findings) };
}
function counts(findings) { const byRule = {}; for (const f of findings) byRule[f.rule] = (byRule[f.rule] || 0) + 1; return { findings: findings.length, byRule }; }
