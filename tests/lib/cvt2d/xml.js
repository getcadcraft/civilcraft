/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * xml.js — a small, safe XML reader for the 2D / electronics readers (DOM-free, no DOCTYPE entity expansion).
 *   parseXml(text) → { name, attrs, children, text }  (names without their namespace prefix; attribute names too)
 *   all(node, name) → every descendant element called name;  kids(node, name) → direct children;  num(v, d) → number
 */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
const unesc = (s) => (s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m)));
const local = (n) => n.replace(/^.*:/, '');
export const MAX_NODES = 3_000_000;

export function parseXml(text) {
  const root = { name: '#root', attrs: {}, children: [], text: '' }, stack = [root];
  const n = text.length; let i = 0, nodes = 0;
  while (i < n) {
    const lt = text.indexOf('<', i);
    if (lt < 0) break;
    if (lt > i) { const t = text.slice(i, lt); if (t.trim()) stack[stack.length - 1].text += unesc(t); }
    if (text.startsWith('<!--', lt)) { const e = text.indexOf('-->', lt + 4); i = e < 0 ? n : e + 3; continue; }
    if (text.startsWith('<![CDATA[', lt)) { const e = text.indexOf(']]>', lt); stack[stack.length - 1].text += text.slice(lt + 9, e < 0 ? n : e); i = e < 0 ? n : e + 3; continue; }
    if (text[lt + 1] === '?') { const e = text.indexOf('?>', lt); i = e < 0 ? n : e + 2; continue; }
    if (text[lt + 1] === '!') { let d = 0, j = lt; for (; j < n; j++) { if (text[j] === '<') d++; else if (text[j] === '>') { d--; if (d === 0) break; } } i = j + 1; continue; }
    if (text[lt + 1] === '/') { const e = text.indexOf('>', lt); if (stack.length > 1) stack.pop(); i = e < 0 ? n : e + 1; continue; }
    // start tag: read to the closing '>' outside quotes
    let j = lt + 1, q = null;
    for (; j < n; j++) { const c = text[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === '\'') q = c; else if (c === '>') break; }
    let body = text.slice(lt + 1, j); const self = body.endsWith('/'); if (self) body = body.slice(0, -1);
    const m = /^([^\s/>]+)/.exec(body); const name = local(m ? m[1] : '');
    const attrs = {}; const re = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let a; const rest = body.slice(m ? m[0].length : 0);
    while ((a = re.exec(rest))) attrs[local(a[1])] = unesc(a[2] ?? a[3]);
    const node = { name, attrs, children: [], text: '' };
    if (++nodes > MAX_NODES) throw new Error('xml.big');
    stack[stack.length - 1].children.push(node);
    if (!self) stack.push(node);
    i = j + 1;
  }
  return root.children.length === 1 ? root.children[0] : root;
}
export function all(node, name, out = []) { for (const c of node.children) { if (c.name === name) out.push(c); all(c, name, out); } return out; }
export const kids = (node, name) => node.children.filter((c) => c.name === name);
export const kid = (node, name) => node.children.find((c) => c.name === name);
export const num = (v, d = 0) => { const x = parseFloat(v); return Number.isFinite(x) ? x : d; };
