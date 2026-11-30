/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sldprt is a standalone library; its errors are codes (the app words them). */
/**
 * xml.js — just enough XML for the XML streams of a .sldprt / .sldasm: elements, attributes and text. DOM-free. The input
 * is untrusted: no document type or entity declarations, only the five named entities and numbers, bounded size and depth.
 *
 *   parseXml(text) → { tag, a: { name: value }, kids: [element], text } | null (not XML we can read)
 */
const MAX_ELEMENTS = 200000, MAX_CHARS = 20 * 1048576;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => (s.includes('&') ? s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]{2,4});/g, (all, e) => {
  if (e[0] !== '#') return NAMED[e] ?? all;
  const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
}) : s);

export function parseXml(text) {
  if (typeof text !== 'string' || text.length > MAX_CHARS) return null;
  const top = { tag: '', a: {}, kids: [], text: '' };
  const stack = [top];
  const tagRe = /<([^\s/>!?<]+)((?:\s+[^\s=/><]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
  const attrRe = /([^\s=/><]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let i = 0, count = 0;
  while (i < text.length) {
    const lt = text.indexOf('<', i);
    if (lt < 0) break;
    const open = stack[stack.length - 1];
    if (lt > i && stack.length > 1 && open.text.length < 4000) open.text += decode(text.slice(i, lt));
    const c = text[lt + 1];
    if (c === '?') { const e = text.indexOf('?>', lt); if (e < 0) return null; i = e + 2; continue; }
    if (c === '!') {
      if (!text.startsWith('<!--', lt)) return null;
      const e = text.indexOf('-->', lt); if (e < 0) return null; i = e + 3; continue;
    }
    if (c === '/') {
      const e = text.indexOf('>', lt);
      if (e < 0 || stack.length < 2 || stack.pop().tag !== text.slice(lt + 2, e).trim()) return null;
      i = e + 1; continue;
    }
    tagRe.lastIndex = lt;
    const m = tagRe.exec(text);
    if (!m) return null;
    const el = { tag: m[1], a: Object.create(null), kids: [], text: '' };
    for (const q of m[2].matchAll(attrRe)) el.a[q[1]] = decode(q[2] ?? q[3]);
    open.kids.push(el);
    if (++count > MAX_ELEMENTS) return null;
    if (!m[3]) { stack.push(el); if (stack.length > 64) return null; }
    i = tagRe.lastIndex;
  }
  return stack.length === 1 && top.kids.length ? top.kids[0] : null;
}

export const kid = (el, tag) => el?.kids.find((k) => k.tag === tag) || null;
export const kidsOf = (el, tag) => el?.kids.filter((k) => k.tag === tag) || [];
