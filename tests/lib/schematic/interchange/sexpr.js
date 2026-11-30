/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sexpr.js — the S-expression text of a PCB schematic file (0.12 CL.7). The syntax is the one in the project's developer documentation ("S-Expression Format"):
 * lists in parentheses, atoms, and double-quoted strings with backslash escapes. DOM-free, no imports.
 * parse(text) → list. Every list is an array of atoms/strings/lists with `.start` and `.end` (offsets into the text), so an item can be kept word for word.
 */
export function parse(text) {
  const s = String(text); let i = 0;
  const n = s.length, stack = []; let cur = null, root = null;
  while (i < n) {
    const c = s[i];
    if (c === '(') { const l = []; l.start = i; if (cur) cur.push(l); else if (root === null) root = l; stack.push(cur); cur = l; i++; }
    else if (c === ')') { if (!cur) throw new Error('unbalanced )'); cur.end = i + 1; cur = stack.pop(); i++; if (stack.length > 4000) throw new Error('too deep'); }   // i18n-ignore: parser errors are never shown; the caller reports files.kicad.notsexpr
    else if (c === '"') {
      let j = i + 1, out = '';
      while (j < n && s[j] !== '"') { if (s[j] === '\\' && j + 1 < n) { const e = s[j + 1]; out += e === 'n' ? '\n' : e; j += 2; } else out += s[j++]; }
      if (j >= n) throw new Error('unterminated string');   // i18n-ignore: parser errors are never shown; the caller reports files.kicad.notsexpr
      if (cur) cur.push(out); i = j + 1;
    } else if (/\s/.test(c)) i++;
    else { let j = i; while (j < n && !/[\s()"]/.test(s[j])) j++; if (cur) cur.push(s.slice(i, j)); i = j; }
    if (stack.length > 4000) throw new Error('too deep');   // i18n-ignore: parser errors are never shown; the caller reports files.kicad.notsexpr
  }
  if (cur) throw new Error('unbalanced (');
  return root;
}

export const q = (v) => '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';
export const head = (l) => (Array.isArray(l) ? l[0] : undefined);
export const kids = (l, name) => (Array.isArray(l) ? l.slice(1).filter((x) => Array.isArray(x) && x[0] === name) : []);
export const kid = (l, name) => kids(l, name)[0];
export const num = (v, d = 0) => { const x = parseFloat(v); return Number.isFinite(x) ? x : d; };
