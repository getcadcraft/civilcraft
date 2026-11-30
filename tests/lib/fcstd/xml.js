/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-fcstd is a standalone library; its errors are codes (the app words them). */
/**
 * xml.js — just enough XML for an .FCStd's Document.xml and GuiDocument.xml: elements and attributes (text content is
 * not kept: both files carry their values in attributes). DOM-free, so the same code runs in Node and in a worker.
 * The input is untrusted: no document type, no entities but the five named ones and numbers, bounded size and depth.
 *
 *   parseXml(text) → { tag, a: { name: value }, kids: [element] }   (the root element)
 *   kid(el, tag) · kidsOf(el, tag) · find(el, tag) (first at any depth)
 */
import { FcError } from './brep.js';

const MAX_ELEMENTS = 2e6;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => (s.includes('&') ? s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]{2,4});/g, (all, e) => {
  if (e[0] !== '#') return NAMED[e] ?? all;
  const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
}) : s);

export function parseXml(text) {
  const bad = () => { throw new FcError('ccfc.err.xml_bad'); };
  const top = { tag: '', a: {}, kids: [] };
  const stack = [top];
  const L = text.length;
  let i = 0, count = 0;
  const tagRe = /<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
  const attrRe = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  while (i < L) {
    const lt = text.indexOf('<', i);
    if (lt < 0) break;
    const c = text[lt + 1];
    if (c === '?') { const e = text.indexOf('?>', lt); if (e < 0) bad(); i = e + 2; continue; }
    if (c === '!') {
      const close = text.startsWith('<!--', lt) ? '-->' : text.startsWith('<![CDATA[', lt) ? ']]>' : null;
      if (!close) bad();   // a document type or an entity declaration: never in these files
      const e = text.indexOf(close, lt); if (e < 0) bad(); i = e + close.length; continue;
    }
    if (c === '/') {
      const e = text.indexOf('>', lt); if (e < 0) bad();
      if (stack.length < 2 || stack.pop().tag !== text.slice(lt + 2, e).trim()) bad();
      i = e + 1; continue;
    }
    tagRe.lastIndex = lt;
    const m = tagRe.exec(text);
    if (!m) bad();
    const el = { tag: m[1], a: Object.create(null), kids: [] };
    for (const q of m[2].matchAll(attrRe)) el.a[q[1]] = decode(q[2] ?? q[3]);
    stack[stack.length - 1].kids.push(el);
    if (++count > MAX_ELEMENTS) bad();
    if (!m[3]) { stack.push(el); if (stack.length > 64) bad(); }
    i = tagRe.lastIndex;
  }
  if (stack.length !== 1 || !top.kids.length) bad();
  return top.kids[0];
}

export const kid = (el, tag) => (el ? el.kids.find((k) => k.tag === tag) || null : null);
export const kidsOf = (el, tag) => (el ? el.kids.filter((k) => k.tag === tag) : []);
export function find(el, tag) {
  if (!el) return null;
  for (const k of el.kids) { if (k.tag === tag) return k; const d = find(k, tag); if (d) return d; }
  return null;
}
