/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ctoken.js — our own C tokenizer for the Firmware add-on (0.12 EC.17; DOM-free, no imports). Written from the C99 grammar
 * (ISO/IEC 9899:1999 § 6.4 lexical elements; translation phases 1 to 3 of § 5.1.1.2), not from any other tool's source.
 *
 *   tokenize(text, file) → { tokens, comments, notes }
 *     tokens   [{ k: 'id' | 'num' | 'str' | 'chr' | 'punc', v, line, file, bol, sp }]   bol = first token on its line, sp = white space before it
 *     comments [{ line, endLine, block, text }]
 *     notes    [{ code, line, detail }]   'trigraph' (a ??x sequence, anywhere), 'at_address' (`@` placement, an embedded extension),
 *                                         'binary_literal' (0b…, an extension), 'dollar' ($ in a name), 'stray' (a character C does not have)
 * Line splices (backslash + new line) are joined and the line numbers stay those of the file. Trigraphs are reported, never replaced.
 * Embedded extensions are ordinary tokens here; the parser (cparse.js) knows which names are extension keywords.
 */

const PUNCS = ['%:%:', '...', '<<=', '>>=', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '*=', '/=', '%=', '+=', '-=', '&=', '^=', '|=', '##', '<:', ':>', '<%', '%>', '%:',
  '[', ']', '(', ')', '{', '}', '.', '&', '*', '+', '-', '~', '!', '/', '%', '<', '>', '^', '|', '?', ':', ';', '=', ',', '#', '@'];
const DIGRAPH = { '<:': '[', ':>': ']', '<%': '{', '%>': '}', '%:': '#', '%:%:': '##' };
const TRIGRAPH = /\?\?[=/'()!<>-]/g;
const isIdStart = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c === '$' || c > '\x7f';
const isDigit = (c) => c >= '0' && c <= '9';

export function tokenize(text, file = '') {
  const tokens = [], comments = [], notes = [];
  const src0 = String(text).replace(/\r\n?/g, '\n');
  // trigraphs: reported with their line, the text is left as it is
  { let m; TRIGRAPH.lastIndex = 0; while ((m = TRIGRAPH.exec(src0))) { let ln = 1; for (let i = 0; i < m.index; i++) if (src0.charCodeAt(i) === 10) ln++; notes.push({ code: 'trigraph', line: ln, detail: m[0] }); } }
  // phase 2: join spliced lines, remembering where, so line numbers stay true
  const splices = []; let src = '';
  for (let i = 0; i < src0.length; i++) {
    if (src0[i] === '\\' && src0[i + 1] === '\n') { splices.push(src.length); i++; continue; }
    src += src0[i];
  }
  let i = 0, line = 1, sp = 0, bol = true, sidx = 0;
  const n = src.length;
  const sync = () => { while (sidx < splices.length && splices[sidx] <= i) { line++; sidx++; } };
  const push = (k, v, ln) => { tokens.push({ k, v, line: ln, file, bol, sp: !!sp }); bol = false; sp = 0; };
  while (i < n) {
    sync();
    const c = src[i];
    if (c === '\n') { line++; i++; bol = true; sp = 0; continue; }
    if (c === ' ' || c === '\t' || c === '\f' || c === '\v') { i++; sp = 1; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const l0 = line; let j = i + 2;
      while (j < n && !(src[j] === '*' && src[j + 1] === '/')) { if (src[j] === '\n') line++; j++; while (sidx < splices.length && splices[sidx] <= j) { line++; sidx++; } }
      comments.push({ line: l0, endLine: line, block: true, text: src.slice(i + 2, j) });
      if (j >= n) notes.push({ code: 'open_comment', line: l0, detail: '' });
      i = Math.min(n, j + 2); sp = 1; continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      const l0 = line; let j = i + 2;
      while (j < n && src[j] !== '\n') { j++; while (sidx < splices.length && splices[sidx] <= j) { line++; sidx++; } }
      comments.push({ line: l0, endLine: line, block: false, text: src.slice(i + 2, j) });
      i = j; sp = 1; continue;
    }
    if (isIdStart(c)) {
      // wide and prefixed literals: L"…", L'…'
      if (c === 'L' && (src[i + 1] === '"' || src[i + 1] === "'")) { const r = quoted(i + 1); push(src[i + 1] === '"' ? 'str' : 'chr', src.slice(i, r), line); i = r; continue; }
      let j = i + 1; while (j < n && (isIdStart(src[j]) || isDigit(src[j]))) j++;
      const v = src.slice(i, j);
      if (v.includes('$')) notes.push({ code: 'dollar', line, detail: v });
      push('id', v, line); i = j; continue;
    }
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] || ''))) {
      // a preprocessing number (C99 § 6.4.8): digits, letters, dots, and a sign after e, E, p or P
      let j = i + 1;
      while (j < n) { const d = src[j]; if ((d === '+' || d === '-') && /[eEpP]/.test(src[j - 1]) && !/^0[xX]/.test(src.slice(i, j)) ) { j++; continue; } if ((d === '+' || d === '-') && /[pP]/.test(src[j - 1])) { j++; continue; } if (isDigit(d) || isIdStart(d) || d === '.') { j++; continue; } break; }
      const v = src.slice(i, j);
      if (/^0[bB]/.test(v)) notes.push({ code: 'binary_literal', line, detail: v });
      push('num', v, line); i = j; continue;
    }
    if (c === '"' || c === "'") { const r = quoted(i); push(c === '"' ? 'str' : 'chr', src.slice(i, r), line); i = r; continue; }
    let p = null; for (const q of PUNCS) if (src.startsWith(q, i)) { p = q; break; }
    if (p) { if (p === '@') notes.push({ code: 'at_address', line, detail: '' }); push('punc', DIGRAPH[p] || p, line); i += p.length; continue; }
    notes.push({ code: 'stray', line, detail: c }); i++;
  }
  return { tokens, comments, notes };

  function quoted(start) {
    const q = src[start]; let j = start + 1;
    while (j < n && src[j] !== q && src[j] !== '\n') { if (src[j] === '\\') j++; j++; }
    if (src[j] !== q) notes.push({ code: 'open_literal', line, detail: q });
    return Math.min(n, j + 1);
  }
}

/** The value of an integer constant token (decimal, octal, hex, 0b), suffixes dropped; NaN for anything else. Used by #if. */
export function intValue(v) {
  const s = String(v).replace(/[uUlL]+$/, '');
  if (/^0[xX][0-9a-fA-F]+$/.test(s)) return parseInt(s.slice(2), 16);
  if (/^0[bB][01]+$/.test(s)) return parseInt(s.slice(2), 2);
  if (/^0[0-7]*$/.test(s)) return parseInt(s, 8) || 0;
  if (/^[1-9][0-9]*$/.test(s)) return parseInt(s, 10);
  return NaN;
}
/** The value of a character constant token ('a', '\n', '\x41', '\101'). */
export function charValue(v) {
  const s = String(v).replace(/^L/, '').slice(1, -1);
  if (s[0] !== '\\') return s.codePointAt(0) || 0;
  const e = s[1], M = { n: 10, t: 9, r: 13, 0: 0, a: 7, b: 8, f: 12, v: 11, '\\': 92, "'": 39, '"': 34, '?': 63 };
  if (e === 'x') return parseInt(s.slice(2), 16) || 0;
  if (/[0-7]/.test(e)) return parseInt(s.slice(1), 8) || 0;
  return M[e] ?? e.codePointAt(0);
}
