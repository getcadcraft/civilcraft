/* SPDX-License-Identifier: Apache-2.0 */

import { msg } from './messages.js';
/**
 * xml.js — a small XML reader and writer for the Grid study add-on (0.12 EC.11): enough of XML 1.0 for IEC 61850 SCL files. DOM-free, no imports.
 * Written from the XML 1.0 recommendation (W3C, fifth edition): elements, attributes, text, CDATA, comments, processing instructions, the five
 * predefined entities and numeric character references. A DOCTYPE is refused (no entity expansion: an SCL file never needs one).
 *
 *   parseXml(text) → { ok, root, prolog: [node], error?: { message, line, col } }
 *       node = { type: 'el', name, attrs: [[name, value]], kids: [node], line } | { type: 'text', text } | { type: 'cdata', text }
 *            | { type: 'comment', text } | { type: 'pi', target, text }
 *   writeXml(root, { prolog?, indent? }) → text     keeps child order and attribute order; text is escaped; mixed content is not re-indented
 *   nsOf(el, scope) / local(name)                   namespace of an element name from the xmlns declarations in scope
 */
export const MAX_XML = 64e6;
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export function unescapeXml(s) {
  return s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z]+);/g, (m, e) => {
    if (e[0] === '#') { const cp = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m; }
    return Object.prototype.hasOwnProperty.call(ENT, e) ? ENT[e] : m;
  });
}
export const escapeText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escapeAttr = (s) => escapeText(s).replace(/"/g, '&quot;').replace(/\t/g, '&#9;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;');
export const local = (name) => { const i = name.indexOf(':'); return i < 0 ? name : name.slice(i + 1); };
export const prefixOf = (name) => { const i = name.indexOf(':'); return i < 0 ? '' : name.slice(0, i); };

export function parseXml(text) {
  if (typeof text !== 'string' || !text.length) return { ok: false, error: { message: msg('ccgrid.xml.empty'), line: 1, col: 1 } };
  if (text.length > MAX_XML) return { ok: false, error: { message: msg('ccgrid.xml.too_large'), line: 1, col: 1 } };
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let i = 0; const n = text.length;
  const where = (at) => { let line = 1, last = -1; for (let k = 0; k < at && k < n; k++) if (text.charCodeAt(k) === 10) { line++; last = k; } return { line, col: at - last }; };
  const fail = (message, at = i) => ({ ok: false, error: { message, ...where(at) } });
  const NAME = /[A-Za-z_:À-￿][-A-Za-z0-9_:.·À-￿]*/y;
  const name = () => { NAME.lastIndex = i; const m = NAME.exec(text); if (!m) return null; i += m[0].length; return m[0]; };
  const ws = () => { while (i < n) { const c = text.charCodeAt(i); if (c === 32 || c === 9 || c === 10 || c === 13) i++; else break; } };
  const prolog = [], stack = [];
  let root = null, line = 1, lineAt = 0;
  const lineOf = (at) => { for (; lineAt < at; lineAt++) if (text.charCodeAt(lineAt) === 10) line++; return line; };
  const push = (node) => { if (stack.length) stack[stack.length - 1].kids.push(node); else if (node.type !== 'text') prolog.push(node); else if (node.text.trim()) return false; return true; };
  while (i < n) {
    if (text.charCodeAt(i) !== 60) {
      const j = text.indexOf('<', i), end = j < 0 ? n : j, raw = text.slice(i, end);
      if (!stack.length && raw.trim()) return fail(msg('ccgrid.xml.text_outside_root'));
      if (stack.length) stack[stack.length - 1].kids.push({ type: 'text', text: unescapeXml(raw) });
      i = end; continue;
    }
    if (text.startsWith('<!--', i)) { const j = text.indexOf('-->', i + 4); if (j < 0) return fail(msg('ccgrid.xml.comment_open')); push({ type: 'comment', text: text.slice(i + 4, j) }); i = j + 3; continue; }
    if (text.startsWith('<![CDATA[', i)) { const j = text.indexOf(']]>', i + 9); if (j < 0 || !stack.length) return fail(msg('ccgrid.xml.cdata')); stack[stack.length - 1].kids.push({ type: 'cdata', text: text.slice(i + 9, j) }); i = j + 3; continue; }
    if (text.startsWith('<?', i)) { const j = text.indexOf('?>', i + 2); if (j < 0) return fail(msg('ccgrid.xml.pi_open')); const body = text.slice(i + 2, j), sp = body.search(/\s/); push({ type: 'pi', target: sp < 0 ? body : body.slice(0, sp), text: sp < 0 ? '' : body.slice(sp + 1) }); i = j + 2; continue; }
    if (text.startsWith('<!', i)) return fail(msg('ccgrid.xml.doctype'));
    if (text.charCodeAt(i + 1) === 47) {
      const at = i; i += 2; const nm = name(); ws();
      if (text.charCodeAt(i) !== 62) return fail(msg('ccgrid.xml.end_tag'), at); i++;
      const top = stack.pop(); if (!top || top.name !== nm) return fail(msg('ccgrid.xml.end_tag_mismatch', { name: nm, open: top ? top.name : '' }), at);
      if (!stack.length) root = top;
      continue;
    }
    if (root) return fail(msg('ccgrid.xml.second_root'));
    const at = i; i++; const nm = name(); if (!nm) return fail(msg('ccgrid.xml.element_name'), at);
    const el = { type: 'el', name: nm, attrs: [], kids: [], line: lineOf(at) };
    for (;;) {
      ws(); const c = text.charCodeAt(i);
      if (c === 62) { i++; if (stack.length) stack[stack.length - 1].kids.push(el); stack.push(el); break; }
      if (c === 47 && text.charCodeAt(i + 1) === 62) { i += 2; if (stack.length) stack[stack.length - 1].kids.push(el); else root = el; break; }
      const an = name(); if (!an) return fail(msg('ccgrid.xml.attr_name', { element: nm }));
      ws(); if (text.charCodeAt(i) !== 61) return fail(msg('ccgrid.xml.attr_no_value', { name: an })); i++; ws();
      const q = text[i]; if (q !== '"' && q !== "'") return fail(msg('ccgrid.xml.attr_not_quoted', { name: an }));
      const j = text.indexOf(q, i + 1); if (j < 0) return fail(msg('ccgrid.xml.attr_not_closed', { name: an }));
      const raw = text.slice(i + 1, j); if (raw.indexOf('<') >= 0) return fail(msg('ccgrid.xml.lt_in_value', { name: an }));
      if (el.attrs.some((a) => a[0] === an)) return fail(msg('ccgrid.xml.attr_twice', { name: an, element: nm }));
      el.attrs.push([an, unescapeXml(raw.replace(/[\t\n\r]/g, ' '))]); i = j + 1;
    }
  }
  if (stack.length) return fail(msg('ccgrid.xml.element_open', { name: stack[stack.length - 1].name }));
  if (!root) return fail(msg('ccgrid.xml.no_root'));
  return { ok: true, root, prolog };
}

export const attr = (el, name) => { for (const a of el.attrs) if (a[0] === name) return a[1]; return undefined; };
export const setAttr = (el, name, value) => { const a = el.attrs.find((x) => x[0] === name); if (a) a[1] = String(value); else el.attrs.push([name, String(value)]); return el; };
export const elems = (el, name) => el.kids.filter((k) => k.type === 'el' && (name === undefined || local(k.name) === name));
export const textOf = (el) => el.kids.filter((k) => k.type === 'text' || k.type === 'cdata').map((k) => k.text).join('');
export const E = (name, attrs = {}, ...kids) => ({ type: 'el', name, attrs: Object.entries(attrs).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]), kids: kids.flat().filter((k) => k !== null && k !== undefined && k !== false).map((k) => (typeof k === 'string' ? { type: 'text', text: k } : k)) });

/** The namespace map in scope at each element: walk(root, fn(el, ns: Map prefix → uri, parent)). */
export function walk(root, fn, ns = new Map([['xml', 'http://www.w3.org/XML/1998/namespace']]), parent = null) {
  let scope = ns;
  for (const [k, v] of root.attrs) if (k === 'xmlns' || k.startsWith('xmlns:')) { if (scope === ns) scope = new Map(ns); scope.set(k === 'xmlns' ? '' : k.slice(6), v); }
  if (fn(root, scope, parent) === false) return;
  for (const k of root.kids) if (k.type === 'el') walk(k, fn, scope, root);
}
export const nsOf = (name, scope) => scope.get(prefixOf(name)) || '';

export function writeXml(root, { prolog = [{ type: 'pi', target: 'xml', text: 'version="1.0" encoding="UTF-8"' }], indent = '  ' } = {}) {
  const out = [];
  const one = (node, depth) => {
    const pad = indent ? '\n' + indent.repeat(depth) : '';
    if (node.type === 'text') return escapeText(node.text);
    if (node.type === 'cdata') return '<![CDATA[' + node.text + ']]>';
    if (node.type === 'comment') return '<!--' + node.text + '-->';
    if (node.type === 'pi') return '<?' + node.target + (node.text ? ' ' + node.text : '') + '?>';
    const open = '<' + node.name + node.attrs.map(([k, v]) => ' ' + k + '="' + escapeAttr(v) + '"').join('');
    if (!node.kids.length) return open + '/>';
    const mixed = node.kids.some((k) => (k.type === 'text' && k.text.trim()) || k.type === 'cdata');
    if (mixed) return open + '>' + node.kids.map((k) => one(k, depth + 1)).join('') + '</' + node.name + '>';
    const kids = node.kids.filter((k) => k.type !== 'text');
    return open + '>' + kids.map((k) => pad + indent + one(k, depth + 1)).join('') + pad + '</' + node.name + '>';
  };
  for (const p of prolog) out.push(one(p, 0));
  out.push(one(root, 0).replace(/^\n/, ''));
  return out.join('\n') + '\n';
}
