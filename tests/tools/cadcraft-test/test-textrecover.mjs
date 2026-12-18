#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// test-textrecover.mjs — MW.868 TXTRECOVER's engine (textrecover.js, textrecover-refs.js) in Node.  node tools/cadcraft-test/test-textrecover.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(DEV, f)).href);
const { recognize } = await load('textrecover.js');
const { fontRefs, teachLetter, taughtRefs } = await load('textrecover-refs.js');
const { readTtf } = await load('pdf-font.js');

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const ttf = (p) => readTtf(new Uint8Array(fs.readFileSync(path.join(REPO, 'public_html/assets/vendor', p))), { name: 'F', family: 'F' });
const lib = fontRefs(ttf('liberation-sans/current/LiberationSans-Regular.ttf'));
const dejavu = fontRefs(ttf('rtl-sans/current/DejaVuSans.ttf'));
const refs = [...lib, ...dejavu];
const std = new Map(lib.map((r) => [r.ch, r]));
const glyphPaths = new Map();
for (const r of lib) glyphPaths.set(r.ch, r);

/** Outline lettering as loose objects: each contour one polyline, or every segment its own line. */
const { glyphOutline } = await load('dwf.js');
const font = ttf('liberation-sans/current/LiberationSans-Regular.ttf');
const cap = Math.max(...glyphOutline(font, font.glyph(72)).flatMap((c) => c.map((p) => p[1])));
function contourPath(c, k) {
  const pts = c.map(([x, y, on]) => ({ x: x * k, y: y * k, on }));
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: 1 });
  let st = pts.findIndex((q) => q.on); const seq = [];
  if (st < 0) { seq.push(mid(pts[0], pts[1])); st = 1; }
  for (let i = 0; i < pts.length; i++) seq.push(pts[(st + i) % pts.length]);
  const out = [[seq[0].x, seq[0].y]]; let cur = seq[0];
  for (let i = 1; i <= seq.length; i++) {
    const q = seq[i % seq.length];
    if (q.on) { if (seq[i - 1].on) { out.push([q.x, q.y]); cur = q; } continue; }
    const nx = seq[(i + 1) % seq.length], e = nx.on ? nx : mid(q, nx);
    for (let s = 1; s <= 5; s++) { const t = s / 5, u = 1 - t; out.push([u * u * cur.x + 2 * u * t * q.x + t * t * e.x, u * u * cur.y + 2 * u * t * q.y + t * t * e.y]); }
    cur = e; if (nx.on) i++;
  }
  return out;
}
let nextId = 1;
const place = (paths, x, y, ang) => paths.map((p) => p.map(([u, v]) => [x + u * Math.cos(ang) - v * Math.sin(ang), y + u * Math.sin(ang) + v * Math.cos(ang)]));
function outlineText(text, { x = 0, y = 0, h = 10, ang = 0, lines = true } = {}) {
  const items = []; let pen = 0; const k = h / cap;
  for (const ch of text) {
    const g = font.glyph(ch.codePointAt(0));
    for (const c of glyphOutline(font, g)) {
      const p = contourPath(c, k).map(([u, v]) => [u + pen, v]);
      const [q] = place([p], x, y, ang);
      if (lines) { for (let i = 1; i < q.length; i++) if (Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]) > 1e-9) items.push({ id: nextId++, paths: [[q[i - 1], q[i]]] }); }
      else items.push({ id: nextId++, paths: [q] });
    }
    pen += font.advance(g) * k;
  }
  return items;
}
const said = (r) => r.words.map((w) => w.text).join(' | ');
const near = (a, b, e) => Math.abs(a - b) <= e;

console.log('== outlines, level and turned');
for (const [deg, lines] of [[0, true], [0, false], [30, true], [30, false], [90, true], [-45, false], [180, true], [137, false]]) {
  const items = outlineText('ROOM 101', { x: 500, y: -300, h: 2.5, ang: deg * Math.PI / 180, lines });
  const t0 = Date.now(), r = recognize(items, refs), w = r.words[0];
  ok(r.words.length === 1 && w.text === 'ROOM 101', `${deg}° ${lines ? 'lines' : 'polylines'}: ROOM 101`, said(r) + ` (${Date.now() - t0} ms)`);
  if (w) ok(near(w.h, 2.5, 0.125) && near(w.x, 500, 0.15) && near(w.y, -300, 0.15) && near(Math.cos(w.rot - deg * Math.PI / 180), 1, 2e-4) && r.used.size === items.length,
    `${deg}°: height, place, angle, every object used`, JSON.stringify({ h: w.h, x: w.x, y: w.y, rot: w.rot * 180 / Math.PI, used: r.used.size, of: items.length }));
}

console.log('== other words');
for (const t of ['Office 6, wing B', 'PLAN 9 WM 69', 'Kitchen (first floor) 3.45 m', "O'Brien's O0o", 'ij: Äé!? 100% A=B+2', 'the quick brown fox', 'JUMPS OVER THE LAZY DOG']) {
  const items = outlineText(t, { h: 5, lines: false });
  const t0 = Date.now(), r = recognize(items, refs);
  ok(said(r) === t, 'reads "' + t + '"', JSON.stringify(said(r)) + ` ${Date.now() - t0} ms`);
}

for (const deg of [15, 200, -90]) {
  const r = recognize(outlineText('PLAN 9 WM 69', { h: 3, ang: deg * Math.PI / 180, x: 1234567.5, y: 7654321.25, lines: deg > 0 }), refs);
  ok(said(r) === 'PLAN 9 WM 69' && near(r.words[0].x, 1234567.5, 0.2) && near(r.words[0].y, 7654321.25, 0.2), `6, 9, W and M at ${deg}°, far from the origin`, said(r) + ' ' + JSON.stringify(r.words[0] && [r.words[0].x, r.words[0].y]));
}
console.log('== a leader that touches a letter');
{
  const text = outlineText('NOTE 7', { h: 3, lines: true });
  for (const [name, to] of [['a short', [-3.5, -2.5]], ['a long', [-20, -12]]]) {
    const at = text.flatMap((i) => i.paths[0]).reduce((b, p) => (p[0] + p[1] < b[0] + b[1] ? p : b));
    const r = recognize([...text, { id: 'leader', paths: [[at, to]] }], refs);
    ok(said(r) === 'NOTE 7' && !r.used.has('leader'), name + ' leader stays, the text is read', said(r) + ' ' + r.used.has('leader'));
  }
}
console.log('== two lines and two sizes');
{
  const items = [...outlineText('FIRST LINE', { h: 4, y: 0 }), ...outlineText('SECOND ONE', { h: 4, y: -7 }), ...outlineText('TITLE', { h: 14, y: 20 })];
  const r = recognize(items, refs);
  ok(['TITLE', 'FIRST LINE', 'SECOND ONE'].every((t) => r.words.some((w) => w.text === t)) && r.words.length === 3, 'two lines and a larger heading', said(r));
}

console.log('== a rectangle, a circle, a leader and a dimension line are left alone');
{
  const text = outlineText('ROOM 101', { h: 3, lines: true });
  const rect = [[60, 0], [80, 0], [80, 10], [60, 10], [60, 0]], circ = (cx, cy, r) => Array.from({ length: 65 }, (_, i) => [cx + r * Math.cos(i / 32 * Math.PI), cy + r * Math.sin(i / 32 * Math.PI)]);
  const others = [
    ...[0, 1, 2, 3].map((i) => ({ id: 'r' + i, paths: [[rect[i], rect[i + 1]]] })),
    { id: 'circle', paths: [circ(95, 5, 5)] },
    { id: 'leader', paths: [[[0, 0], [-20, -15]]] },
    { id: 'dim', paths: [[[0, -1.5], [22, -1.5]]] },
  ];
  const r = recognize([...text, ...others], refs);
  ok(r.words.length === 1 && r.words[0].text === 'ROOM 101', 'one text', said(r));
  ok(others.every((o) => !r.used.has(o.id)) && r.used.size === text.length, 'the other objects are not used', [...r.used].filter((i) => typeof i === 'string').join());
  const only = recognize(others, refs);
  ok(!only.words.length && !only.used.size, 'shapes alone give nothing', said(only));
  const small = recognize([{ id: 'a', paths: [circ(0, 0, 1)] }, { id: 'b', paths: [[[4, -1], [6, -1], [6, 1], [4, 1], [4, -1]]] }], refs);
  ok(!small.words.length, 'a lone small ring and square give nothing', said(small));
}

{
  const text = outlineText('ROOM 101', { h: 3, lines: true });
  const rect = [[30, -2], [44, -2], [44, 6], [30, 6], [30, -2]];
  const ring = Array.from({ length: 65 }, (_, i) => [52 + 4 * Math.cos(i / 32 * Math.PI), 2 + 4 * Math.sin(i / 32 * Math.PI)]);
  const others = [...[0, 1, 2, 3].map((i) => ({ id: 'q' + i, paths: [[rect[i], rect[i + 1]]] })), { id: 'ring', paths: [ring] }];
  const r = recognize([...text, ...others], refs);
  ok(r.words.length === 1 && r.words[0].text === 'ROOM 101' && others.every((o) => !r.used.has(o.id)), 'a larger rectangle and ring beside the text are not read as a letter', said(r));
}

console.log('== taught single-line letters');
{
  // a hand-drawn set, strokes in a 0.6 × 1 box
  const HAND = { E: [[[0.55, 1], [0, 1], [0, 0], [0.55, 0]], [[0, 0.52], [0.4, 0.52]]], X: [[[0, 0], [0.6, 1]], [[0, 1], [0.6, 0]]], T: [[[0, 1], [0.65, 1]], [[0.32, 1], [0.32, 0]]] };
  let seed = 7; const jit = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.025;
  const word = (t, x, y, h, ang = 0) => { const items = []; let pen = 0; for (const ch of t) { if (ch !== ' ') for (const s of HAND[ch]) { const p = s.map(([u, v]) => [(u + jit()) * h + pen, (v + jit()) * h]); items.push({ id: nextId++, paths: place([p], x, y, ang) }); } pen += 0.85 * h; } return items; };
  const taught = ['E', 'X', 'T'].map((ch) => teachLetter(ch, word(ch, 100, 100, 8).flatMap((i) => i.paths), std.get(ch)));
  const mine = taughtRefs(taught);
  ok(mine.length === 3, 'three letters taught');
  for (const deg of [0, 30]) {
    const items = word('EXT TEXT', 0, 0, 3, deg * Math.PI / 180);
    const r = recognize(items, [...mine, ...refs]), w = r.words[0];
    ok(r.words.length === 1 && w.text === 'EXT TEXT' && near(w.h, 3, 0.15) && r.used.size === items.length, `the others are found at ${deg}°`, said(r) + ' ' + w?.h);
  }
}

console.log('== an SHX font you loaded (our own test font: block capitals)');
{
  const { parseShx, textStrokes } = await load('shx.js');
  const { shxRefs } = await load('textrecover-refs.js');
  const shx = parseShx(new Uint8Array(fs.readFileSync(path.join(REPO, 'fixtures/shx/cc-block.shx'))));
  const mine = shxRefs(shx);
  ok(mine.length >= 8, 'its letters are references', mine.map((r) => r.ch).join(''));
  const items = textStrokes(shx, 'SOLO MOPS', 4).strokes.map((s) => { const p = []; for (let i = 0; i < s.length; i += 2) p.push([s[i] + 10, s[i + 1] + 20]); return { id: nextId++, paths: [p] }; });
  const r = recognize(items, [...mine, ...refs]);
  ok(said(r) === 'SOLO MOPS' && near(r.words[0].h, 4, 0.2), 'read back', said(r) + ' ' + r.words[0]?.h);
}

console.log('== limits');
{
  const items = outlineText('AB', { h: 3 });
  const r = recognize(items, refs, { max: 5 });
  ok(r.capped && r.looked === 5, 'the cap is reported');
  ok(recognize([], refs).words.length === 0 && recognize(items, []).words.length === 0, 'nothing to read, nothing to compare with');
  const bad = recognize([{ id: 1, paths: [[[NaN, 0], [1, 1]]] }], refs);
  ok(!bad.words.length, 'a broken object is skipped');
  const big = []; for (let i = 0; i < 40; i++) big.push(...outlineText('LEVEL ' + i, { h: 3, y: -6 * i, lines: false }));
  const t0 = Date.now(), rb = recognize(big, refs);
  ok(rb.words.length === 40 && rb.words.every((w) => /^LEVEL \d+$/.test(w.text)), 'forty lines, ' + big.length + ' objects, ' + (Date.now() - t0) + ' ms', rb.words.length + ': ' + said(rb).slice(0, 200));
}
console.log('== text recognition as the second reader (MW.958)');
{
  const { textLines, letteringCount } = await load('textrecover.js');
  const { ocrPass, stitch, linePicture, isWeak, CAP_PX } = await load('textrecover-ocr.js');
  const deg = Math.PI / 180;
  for (const ang of [0, 30, 90, -45]) {
    const items = outlineText('ROOM 101', { x: 50, y: 20, h: 4, ang: ang * deg });
    const lines = textLines(items);
    ok(lines.length === 1 && lines[0].ids.length === items.length && Math.abs(lines[0].theta - ang * deg) < 0.02, 'one line at ' + ang + ' degrees', lines.map((l) => l.theta / deg + ':' + l.ids.length).join(' '));
    // the reader is a stand-in here: it says what a perfect engine would
    const out = await ocrPass(recognize(items, []), items, { read: async (pic) => ({ text: 'ROOM 101', conf: pic.flip ? 30 : 92, symbols: [] }), refs: lib });
    const w = out.words[0];
    ok(out.words.length === 1 && w.by === 'ocr' && w.text === 'ROOM 101' && w.ids.length === items.length, 'the recognized line is one marked word', JSON.stringify(out.words.map((q) => q.text)));
    ok(w && Math.abs(w.h - 4) < 0.2 && Math.abs(w.x - 50) < 0.4 && Math.abs(w.y - 20) < 0.4 && Math.abs(Math.cos(w.rot - ang * deg) - 1) < 3e-4, 'its place, height and angle at ' + ang + ' degrees', w && JSON.stringify([w.x, w.y, w.h, w.rot / deg]));
  }
  const two = [...outlineText('FIRST LINE', { h: 3, y: 0 }), ...outlineText('SECOND LINE', { h: 3, y: -5 })];
  ok(textLines(two).length === 2, 'two lines stay two', textLines(two).length);
  const exact = outlineText('KITCHEN', { h: 3 });
  ok(!isWeak(textLines(exact)[0], recognize(exact, refs).words), 'a line the letter shapes read surely is not sent on');
  let asked = 0;
  const same = await ocrPass(recognize(exact, refs), exact, { read: async () => { asked++; return { text: 'XXXXXXX', conf: 99 }; }, refs: lib });
  ok(!asked && same.words[0].text === 'KITCHEN' && !same.words[0].by, 'and its reading stays');
  const junk = await ocrPass(recognize(exact, []), exact, { read: async () => ({ text: '~~ |', conf: 90 }), refs: lib });
  ok(!junk.words.length, 'marks and dashes are not taken for a word');
  const unsure = await ocrPass(recognize(exact, []), exact, { read: async () => ({ text: 'KITCHEN', conf: 20 }), refs: lib });
  ok(!unsure.words.length, 'nor is an unsure reading');
  const st = stitch([[[0, 0], [1, 0]], [[1, 1], [1, 0]], [[1, 1], [0, 0]], [[5, 5], [6, 5]]], 1e-3);
  ok(st.closed.length === 1 && st.open.length === 1, 'loose segments are joined into outlines', st.closed.length + '/' + st.open.length);
  const l = textLines(exact)[0], pic = linePicture(l.parts, l.H);
  ok(pic.fills.length >= 7 && !pic.strokes.length && Math.abs(pic.scale * l.H - CAP_PX) < 1e-9 && pic.h < 2.5 * CAP_PX, 'the picture: filled outlines at a fixed height', pic.fills.length + '/' + pic.strokes.length);
  const rule = [...outlineText('NOTES', { h: 3, x: 0, y: 20 }), { id: 9000, paths: [[[0, 0], [532, 0]]] }];
  const rr = recognize(rule, refs);
  ok(rr.words.length === 1 && rr.words[0].text === 'NOTES' && !rr.used.has(9000), 'a long rule under the notes is not read as a slash', said(rr));
  ok(letteringCount(outlineText('GENERAL NOTES AND KEY', { h: 3, lines: false })) >= 12, 'outlines standing in lines look like lettering');
  const circles = Array.from({ length: 30 }, (_, i) => ({ id: 1000 + i, paths: [Array.from({ length: 13 }, (_, k) => [20 * (i % 6) + Math.cos(k * Math.PI / 6), 20 * Math.floor(i / 6) + Math.sin(k * Math.PI / 6)])] }));
  ok(letteringCount(circles) === 0, 'shapes set apart do not', letteringCount(circles));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
