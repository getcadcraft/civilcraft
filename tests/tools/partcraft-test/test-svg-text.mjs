#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-svg-text.mjs — 0.14 MW.543: the words and the thick strokes of an SVG drawing in a sketch (sketch-svg.js).
 *   node tools/partcraft-test/test-svg-text.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const FONTS = path.join(REPO, 'public_html/assets/vendor/liberation-fonts/current/');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const V = await import(DEV + 'sketch-svg.js');
const S = await import(DEV + 'sketch.js');
const TF = await import(DEV + 'text-font.js');
const ST = await import(DEV + 'sketch-text.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const cache = new Map();
const fonts = (fam, bold, italic) => {
  const k = `${fam}|${bold}|${italic}`;
  if (!cache.has(k)) cache.set(k, TF.parseFont(new Uint8Array(fs.readFileSync(FONTS + TF.fontFile(fam, bold, italic)))));
  return cache.get(k);
};
const doc = (body, root = 'width="100mm" height="50mm" viewBox="0 0 100 50"') => `<svg xmlns="http://www.w3.org/2000/svg" ${root}>${body}</svg>`;
const put = (text, at = [0, 0], w = null, o = {}) => { const sk = S.newSketch(), d = V.readSvg(text), r = V.addSvg(sk, d, at, w, { fonts, ...o }); return { sk, d, r }; };

section('MW.543 text: place, size, words');
{
  const { sk, d, r } = put(doc('<rect x="0" y="0" width="100" height="50"/><text x="10" y="30" font-size="10" font-family="Arial">PUMP 12</text>'));
  ok(d.texts.length === 1 && d.texts[0].text === 'PUMP 12', 'one text read: PUMP 12');
  ok(sk.texts?.length === 1 && sk.texts[0].text === 'PUMP 12', 'one sketch text PUMP 12');
  const t = sk.texts[0];
  ok(near(t.x, 10) && near(t.y, 20), `anchor at (10, 20): the baseline y 30 turned over (got ${t.x}, ${t.y})`);
  const f = fonts('sans', false, false);
  ok(near(t.size, 10 * f.capHeight / f.unitsPerEm, 1e-9), 'size = font-size × cap height of the face');
  ok(t.font === 'sans' && t.align === 'left' && t.angle === 0 && t.loops.length > 0, 'sans, left, no turn, letters baked');
  const bx = ST.textBox(t);
  ok(bx.x0 >= 10 - 0.5 && bx.y0 >= 19 && bx.y1 <= 30, 'the letters sit above the baseline, upright (y up)');
  ok(sk.entities.filter((e) => e.type === 'line').length === 4 && r.texts.length === 1, 'the rectangle is four lines, text separate');
  const pr = S.profile(sk, 64);
  ok(!pr.error && pr.loops.length > 3, 'profile finds the rectangle and the letters as loops');
  const sc = put(doc('<text x="10" y="30" font-size="10">AB</text><rect width="100" height="50" fill="none"/>'), [5, 5], 200);
  ok(near(sc.sk.texts[0].x, 25) && near(sc.sk.texts[0].y, 45), 'placed at (5,5) and scaled ×2');
  ok(near(sc.sk.texts[0].size, 2 * 10 * f.capHeight / f.unitsPerEm, 1e-9), 'size scales with the drawing');
}
section('MW.543 text: angle, anchor, bold, italic, family');
{
  const { sk } = put(doc('<text transform="rotate(-30 50 25)" x="50" y="25" font-size="8" font-weight="bold" font-style="italic" text-anchor="middle" font-family="Georgia, serif">Hi</text><rect width="100" height="50"/>'));
  const t = sk.texts[0];
  ok(near(t.angle, 30, 1e-9), 'rotate(-30) in a y-down file reads 30 degrees counter-clockwise (got ' + t.angle + ')');
  ok(t.align === 'center' && t.bold === true && t.italic === true && t.font === 'serif', 'center, bold, italic, serif');
  ok(near(t.x, 50) && near(t.y, 25), 'the turn is about its own anchor');
  const m = put(doc('<g style="font-family: Courier New; font-size: 6px"><text x="1" y="9">mono</text></g><rect width="100" height="50"/>'));
  ok(m.sk.texts[0].font === 'mono', 'font-family and size inherited from a group style attribute');
  const u = put(doc('<text x="1" y="9" font-size="4" font-family="Zapfino">odd</text><rect width="100" height="50"/>'));
  ok(u.sk.texts[0].font === 'sans' && u.d.fontsNamed[0] === 'zapfino', 'an unknown family is sans and named');
  ok(V.mapFamily('sans-serif').font === 'sans' && V.mapFamily('"Times New Roman", serif').font === 'serif' && V.mapFamily('monospace').font === 'mono', 'generic names map');
}
section('MW.543 text: lines, skipped');
{
  const { sk, d } = put(doc('<text x="5" y="20" font-size="5">one <tspan font-weight="700">two</tspan><tspan x="5" dy="6">next line</tspan><tspan x="5" y="40">third</tspan></text><rect width="100" height="50"/>'));
  ok(d.texts.length === 3 && d.texts[0].text === 'one two' && d.texts[1].text === 'next line' && d.texts[2].text === 'third', 'tspans: a line each only where y or dy moves: ' + JSON.stringify(d.texts.map((x) => x.text)));
  ok(near(d.texts[1].y - d.texts[0].y, -6) && sk.texts.length === 3, 'dy 6 goes down the sketch by 6');
  const k = V.readSvg(doc('<text transform="skewX(20)" x="5" y="20" font-size="5">skew</text><text transform="scale(2 1)" x="1" y="9" font-size="5">wide</text><text transform="scale(-1 1)" x="1" y="9" font-size="5">mirror</text><text x="1" y="9" font-size="5"><textPath href="#a">path</textPath></text><rect width="100" height="50"/>'));
  ok(k.texts.length === 0 && k.textSkipped.skew === 1 && k.textSkipped.scale === 1 && k.textSkipped.mirror === 1, 'skewed, uneven and mirrored text skipped with reasons: ' + JSON.stringify(k.textSkipped));
  ok(k.textSkipped.path >= 1, 'text on a path skipped and counted');
  const n = V.readSvg(doc('<text x="1" y="9">no size</text><rect width="100" height="50"/>'));
  ok(n.texts.length === 0 && n.textSkipped.size === 1, 'no font-size: skipped, with the reason');
  const many = V.readSvg(doc('<rect width="100" height="50"/>' + '<text x="1" y="9" font-size="2">a</text>'.repeat(250)));
  ok(many.texts.length === V.MAX_SVG_TEXTS && many.textSkipped.many === 50, 'more than 200 texts: the rest counted');
  const long = V.readSvg(doc('<rect width="100" height="50"/><text x="1" y="9" font-size="2">' + 'a'.repeat(3000) + '</text>'));
  ok(long.texts[0].text.length === V.MAX_LINE_CHARS, 'each text is cut at ' + V.MAX_LINE_CHARS + ' characters');
  const nf = put(doc('<text x="1" y="9" font-size="4">x</text><rect width="100" height="50"/>'), [0, 0], null, { fonts: null });
  ok(nf.r.texts.length === 0 && nf.r.textsLeft.font === 1, 'no font loaded: counted, nothing breaks');
  const only = V.readSvg(doc('<text x="10" y="30" font-size="10">words only</text>'));
  ok(only.curves.length === 0 && only.size.w > 0 && only.texts.length === 1, 'a file of words only still has a frame');
}
section('MW.543 text: retype and extrude');
{
  const { sk } = put(doc('<rect width="100" height="50"/><text x="10" y="30" font-size="10">PUMP 12</text>'));
  const id = sk.texts[0].id, before = sk.texts[0].loops.length;
  TF.changeText(sk, id, { text: 'PUMP 13' }, fonts('sans', false, false));
  ok(sk.texts[0].text === 'PUMP 13' && sk.texts[0].loops.length === before, 'the words can be changed');
}
section('MW.543 strokes as outlines');
{
  const area = (sk) => { const pr = S.profile(sk, 360); return pr.error ? NaN : pr.loops.map((l) => S.loopArea(l)); };
  const line = doc('<path d="M10,25 H60" stroke="black" stroke-width="2" stroke-linecap="round" fill="none"/>');
  const off = put(line);
  ok(off.sk.entities.filter((e) => e.type !== 'point').length === 1 && off.sk.entities.find((e) => e.type === 'line') && !off.r.strokes, 'without the tick: the centre line, one line');
  const on = put(line, [0, 0], null, { strokes: true });
  ok(on.r.strokes.widened === 1 && on.r.strokes.centerLine === 0, 'tick on: counted as widened');
  const pr = S.profile(on.sk, 720);
  ok(!pr.error && pr.loops.length === 1, 'a closed loop that Extrude finds');
  const A = Math.abs(S.loopArea(pr.loops[0]));
  ok(near(A, 50 * 2 + Math.PI, 0.01), 'round caps: 50 x 2 plus a disc of radius 1 (area ' + A.toFixed(4) + ')');
  ok(on.sk.entities.filter((e) => e.type === 'arc').length === 2 && on.sk.entities.filter((e) => e.type === 'line').length === 2, 'two exact arcs and two lines');
  const bb = S.bounds(on.sk);
  ok(near(bb.x1 - bb.x0, 52, 1e-6) && near(bb.y1 - bb.y0, 2, 1e-6), 'the box is 52 x 2 mm');
  const area1 = (cap, join, d, extra = '') => { const r = put(doc(`<path d="${d}" stroke="#000" stroke-width="2" stroke-linecap="${cap}" stroke-linejoin="${join}" fill="none" ${extra}/>`), [0, 0], null, { strokes: true }); const p2 = S.profile(r.sk, 720); return { r, a: p2.error ? NaN : p2.loops.reduce((s0, l) => s0 + Math.abs(S.loopArea(l)), 0), n: p2.error ? -1 : p2.loops.length }; };
  ok(near(area1('butt', 'miter', 'M10,25 H60').a, 100, 1e-6), 'butt caps: 50 x 2');
  ok(near(area1('square', 'miter', 'M10,25 H60').a, 104, 1e-6), 'square caps add 1 mm each end');
  // an L: 40 + 30 long, width 2; the outer corner square (miter), cut (bevel) or round
  const L = 'M10,10 H50 V40';
  const m = area1('butt', 'miter', L).a, bv = area1('butt', 'bevel', L).a, rd = area1('butt', 'round', L).a;
  ok(near(m, 40 * 2 + 30 * 2 + 0, 0.05) || near(m, 2 * (40 + 30) - 0, 0.1), 'miter L: area about the two bars: ' + m.toFixed(3));
  ok(m > rd && rd > bv && near(m - bv, 0.5, 1e-6) && near(rd - bv, Math.PI / 4 - 0.5, 1e-2), `miter > round > bevel by the corner (${m.toFixed(3)}, ${rd.toFixed(3)}, ${bv.toFixed(3)})`);
  ok(area1('butt', 'miter', L).n === 1, 'the L is one closed loop');
  // a sharp turn past the miter limit is bevelled
  const sharp = area1('butt', 'miter', 'M10,10 L50,12 L10,14', 'stroke-miterlimit="2"');
  const sharp4 = area1('butt', 'miter', 'M10,10 L50,12 L10,14', 'stroke-miterlimit="40"');
  ok(sharp4.a > sharp.a, 'a low miter limit cuts the sharp tip');
  // a closed shape: a ring
  const ring = put(doc('<rect x="10" y="10" width="40" height="20" stroke="#000" stroke-width="2" fill="none"/>'), [0, 0], null, { strokes: true });
  const rp = S.profile(ring.sk, 720);
  ok(ring.r.strokes.widened === 1 && !rp.error && rp.loops.length === 2 && near(Math.abs(S.loopArea(rp.loops[0])) - Math.abs(S.loopArea(rp.loops[1])), 42 * 22 - 38 * 18, 1e-6), 'a rectangle with a stroke becomes an outer and an inner loop (a ring)');
  const keep = put(doc('<rect x="10" y="10" width="40" height="20" stroke="#000" stroke-width="2" fill="#ccc"/>'), [0, 0], null, { strokes: true });
  ok(keep.sk.entities.length === 12 || keep.sk.entities.length > 8, 'with a fill the fill outline stays as well: ' + keep.sk.entities.length + ' curves');
  const circ = put(doc('<circle cx="30" cy="25" r="10" stroke="#000" stroke-width="4" fill="none"/>'), [0, 0], null, { strokes: true });
  ok(circ.sk.entities.filter((e) => e.type === 'circle').map((e) => e.r).sort((x, y) => x - y).join() === '8,12', 'a circle gives two exact circles, r 8 and 12');
  // an arc (curved centre line)
  const arc = put(doc('<path d="M10,40 A30,30 0 0 1 70,40" stroke="#000" stroke-width="4" fill="none"/>'), [0, 0], null, { strokes: true });
  const ap2 = S.profile(arc.sk, 1440);
  const exp = Math.PI * (32 ** 2 - 28 ** 2) / 2;
  ok(arc.r.strokes.widened === 1 && !ap2.error && ap2.loops.length === 1 && Math.abs(Math.abs(S.loopArea(ap2.loops[0])) - exp) / exp < 2e-3, 'a half circle stroke: the area is the half ring (' + (ap2.error || Math.abs(S.loopArea(ap2.loops[0])).toFixed(3) + ' vs ' + exp.toFixed(3)) + ')');
  // too tight a bend: a hairpin curve with a radius of 0.5 and a width of 4 keeps its centre line
  const tight = put(doc('<path d="M10,10 C30,10 30,12 10,12" stroke="#000" stroke-width="4" fill="none"/><path d="M0,40 H20" stroke="#000" stroke-width="2" fill="none"/>'), [0, 0], null, { strokes: true });
  ok(tight.r.strokes.centerLine === 1 && tight.r.strokes.widened === 1, 'a bend tighter than half the width: centre line kept and counted: ' + JSON.stringify(tight.r.strokes));
  const zero = put(doc('<path d="M10,25 H60" stroke="black" stroke-width="0" fill="none"/>'), [0, 0], null, { strokes: true });
  ok(zero.r.strokes === null && zero.sk.entities.filter((e) => e.type === 'line').length === 1, 'a stroke of width 0 is not a stroke');
  const inh = put(doc('<g stroke="#000" stroke-width="3" fill="none"><path d="M0,10 H30"/></g>'), [0, 0], null, { strokes: true });
  ok(inh.r.strokes.widened === 1, 'stroke width inherited from a group');
  const scaled = put(doc('<g transform="scale(2)"><path d="M0,10 H30" stroke="#000" stroke-width="1" fill="none"/></g>'), [0, 0], null, { strokes: true });
  ok(near(S.bounds(scaled.sk).y1 - S.bounds(scaled.sk).y0, 2, 1e-9), 'the width follows the transforms');
  // placed scaled: the outline scales with the drawing
  const big = put(line, [0, 0], 100, { strokes: true });
  ok(near(S.bounds(big.sk).y1 - S.bounds(big.sk).y0, 4, 1e-9), 'width scales with the placed size');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
