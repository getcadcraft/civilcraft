#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pdf-tree-read.mjs (MW.834): reads a plotted PDF back by walking its objects from the cross-reference table: the structure tree,
 * the user properties of each block element, the parent tree and the marked content. Used by bin/test-cadcraft-vector-out.mjs
 * and browser-plot-blockprops.mjs. ok(condition, name, extra) collects the checks.
 */
import { inflateSync } from 'node:zlib';

export function readPdf(bytes) {
  const s = Buffer.from(bytes).toString('latin1');
  const xref = +/startxref\n(\d+)/.exec(s)[1], offs = [...s.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map((m) => +m[1]);
  const obj = (n) => {
    const at = offs[n - 1];
    if (!s.startsWith(n + ' 0 obj\n', at)) throw new Error('xref does not point at object ' + n);
    return s.slice(at + (n + ' 0 obj\n').length, s.indexOf('\nendobj', at));
  };
  const stream = (n) => { const o = obj(n), i = o.indexOf('stream\n'), len = +/\/Length (\d+)/.exec(o)[1], raw = Buffer.from(o.slice(i + 7, i + 7 + len), 'latin1'); return (/FlateDecode/.test(o.slice(0, i)) ? inflateSync(raw) : raw).toString('latin1'); };
  const refs = (t) => [...t.matchAll(/(\d+) 0 R/g)].map((m) => +m[1]);
  const catalog = obj(1), pages = refs(/\/Kids \[([^\]]*)\]/.exec(obj(2))[1]);
  const forms = offs.map((_, i) => i + 1).filter((n) => /\/Subtype \/Form/.test(obj(n).slice(0, 200)));
  return { s, obj, stream, refs, catalog, pages, forms, content: (p) => stream(+/\/Contents (\d+) 0 R/.exec(obj(pages[p]))[1]) };
}
export const decode = (tok) => {
  if (tok[0] === '<') { const b = Buffer.from(tok.slice(1, -1), 'hex'); return b.subarray(2).swap16().toString('utf16le'); }
  return tok.slice(1, -1).replace(/\\([0-7]{3}|.)/g, (_, c) => (c.length === 3 ? String.fromCharCode(parseInt(c, 8)) : { n: '\n', r: '\r', t: '\t' }[c] || c));
};
const STR = '(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-F]+>)';
/** The structure tree → the block elements with their properties and marked content, plus the parent tree checked both ways. */
export function readTree(P, ok = () => {}) {
  const root = +/\/StructTreeRoot (\d+) 0 R/.exec(P.catalog)[1], R = P.obj(root), blocks = [];
  const visit = (n, parent) => {
    const o = P.obj(n);
    ok(+/\/P (\d+) 0 R/.exec(o)[1] === parent, 'element ' + n + ' names its parent');
    const k = /\/K \[((?:<<[^>]*>>|[^\]])*)\]/.exec(o)[1], pg = +(/\/Pg (\d+) 0 R/.exec(o.replace(/<<\s*\/Type \/MCR[^>]*>>/g, '')) || [])[1];
    const marks = [], kids = [];
    let rest = k.replace(/<< \/Type \/MCR \/Pg (\d+) 0 R \/MCID (\d+) >>/g, (_, p, m) => { marks.push({ page: P.pages.indexOf(+p), mcid: +m }); return ''; });
    rest = rest.replace(/(\d+) 0 R/g, (_, c) => { kids.push(+c); return ''; });
    for (const m of rest.trim().split(/\s+/).filter(Boolean)) marks.push({ page: P.pages.indexOf(pg), mcid: +m });
    const own = /\/O \/UserProperties \/P \[(.*)\] >>/.exec(o);
    if (own) blocks.push({ n, parent, marks, kids, props: [...own[1].matchAll(new RegExp('<< /N ' + STR + ' /V ' + STR + ' >>', 'g'))].map((m) => [decode(m[1]), decode(m[2])]) });
    for (const c of kids) visit(c, n);
  };
  const top = P.refs(/\/K \[([^\]]*)\]/.exec(R)[1]);
  for (const n of top) visit(n, root);
  const parentTree = new Map();
  const nums = (n, depth) => {
    const o = P.obj(n), kids = /\/Kids \[([^\]]*)\]/.exec(o);
    if (kids) { for (const c of P.refs(kids[1])) nums(c, depth + 1); return; }
    for (const m of /\/Nums \[(.*)\] >>/.exec(o)[1].matchAll(/(\d+) \[([^\]]*)\]/g)) parentTree.set(+m[1], P.refs(m[2]));
  };
  nums(+/\/ParentTree (\d+) 0 R/.exec(R)[1], 0);
  return { top, blocks, parentTree };
}
/** Marked content of one content stream: balanced, never across another, ids once. → { ids, deepest } or null. */
export function marksOf(text) {
  const stack = [], ids = [];
  for (const line of text.split('\n')) {
    if (/ BDC$/.test(line)) { const m = /^\/Figure <<\/MCID (\d+)>> BDC$/.exec(line); if (m) ids.push(+m[1]); else if (!/^\/OC \/OC\d+ BDC$/.test(line)) return null; if (m && stack.includes('F')) return null; if (!m && stack.length) return null; stack.push(m ? 'F' : 'OC'); }
    else if (line === 'EMC') { if (!stack.pop()) return null; }
    else if ((line === 'Q' || line === 'q') && stack.includes('F') && line === 'Q' && !/^q /.test(line)) return null;
  }
  return stack.length ? null : { ids };
}
export function checkFile(bytes, label, ok) {
  const P = readPdf(bytes), T = readTree(P, ok);
  ok(/\/MarkInfo << \/Marked true \/UserProperties true >>/.test(P.catalog), label + ': the catalog says marked, with user properties');
  P.pages.forEach((no, i) => {
    const m = marksOf(P.content(i));
    ok(m && m.ids.length === new Set(m.ids).size && m.ids.every((v, k) => v === k), label + ': page ' + (i + 1) + ' marks balanced, ids once', m ? m.ids.length + ' ids' : 'unbalanced');
    const sp = /\/StructParents (\d+)/.exec(P.obj(no));
    ok(!!sp === !!(m && m.ids.length), label + ': StructParents on a page with marks');
    if (!sp) return;
    const arr = T.parentTree.get(+sp[1]);
    ok(arr && arr.length === m.ids.length && arr.every((el, id) => T.blocks.some((b) => b.n === el && b.marks.some((k) => k.page === i && k.mcid === id))), label + ': the parent tree ties each id of page ' + (i + 1) + ' to its element');
  });
  for (const f of P.forms) { const m = marksOf(P.stream(f)); ok(m && !m.ids.length, label + ': shared block drawing ' + f + ' has no unbalanced or own marks'); }
  for (const b of T.blocks) ok(b.marks.length + b.kids.length > 0 && b.marks.every((k) => k.page >= 0), label + ': element ' + b.n + ' points at marked content');
  return { P, T };
}
