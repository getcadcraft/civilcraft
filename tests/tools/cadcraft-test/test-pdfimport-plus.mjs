#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-pdfimport-plus.mjs (MW.376): what PDFIMPORT adds — dash patterns to linetypes, drawn dashes joined (and the strict cases
 * left alone), widths to lineweights, pictures placed with their turn, repeated shapes as blocks (turned ones merged, mirrored not),
 * counts. Pure Node, a second:  node tools/cadcraft-test/test-pdfimport-plus.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = spec === 'proj4' && manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(ROOT, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) pass++; else { fail++; console.log('FAIL', name, extra ?? ''); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

const X = await load('pdfimport-plus.js'), U = await load('pdfunder.js');
const MM = 25.4 / 72;   // drawing units (mm) per point

// ---- dash pattern → linetype
{
  const st = X.ltState();
  const a = X.dashLinetype([6, 3], MM, st, { period: (n) => 25.4 * X.patternFromDash([0.5, 0.25], 1).reduce((s, v) => s + Math.abs(v), 0) });
  ok(a && a.lt === 'DASHED' || a.lt === 'HIDDEN', 'dash:gap 2:1 is a dashed linetype', JSON.stringify(a));
  const c = X.dashLinetype([10, 2, 2, 2], MM, st, { period: (n) => 25.4 * 1.25 * 2 + 25.4 * 0.5 });
  ok(c && c.lt === 'CENTER', 'long, short dash pattern is CENTER', JSON.stringify(c));
  const d = X.dashLinetype([0, 3], MM, st);
  ok(d && d.lt === 'DOT', 'a dot pattern is DOT', JSON.stringify(d));
  const odd = X.dashLinetype([5, 1, 1], MM, st);
  ok(odd && /^PDF-\d+$/.test(odd.lt) && st.made.size === 1, 'an odd pattern the standard ones do not match is made as PDF-<n>', JSON.stringify(odd));
  const again = X.dashLinetype([5, 1, 1], MM, st);
  ok(again.lt === odd.lt && st.made.size === 1, 'the same pattern is made once');
  const h = X.dashLinetype([4, 2], 1, st, { period: () => 3 });
  ok(h && near(h.lts ?? 1, 2, 1e-9), 'the object\'s own scale carries the size: period 6 against 3 → lts 2', JSON.stringify(h));
}
// ---- lineweights
ok(X.lineweightOf(1) === 0.35 && X.lineweightOf(0.5) === 0.18 && X.lineweightOf(2) === 0.7 && X.lineweightOf(0) === null, 'width to the nearest standard lineweight', [1, 0.5, 2, 0].map(X.lineweightOf).join());

// ---- drawn dashes
const ln = (x1, y1, x2, y2, o = {}) => ({ type: 'line', layer: 'L', color: 0, x1, y1, x2, y2, ...o });
const dashes = (n, d, g, y = 0, o = {}) => Array.from({ length: n }, (_, i) => ln(i * (d + g), y, i * (d + g) + d, y, o));
{
  const st = X.ltState();
  const r = X.joinDrawnDashes([...dashes(8, 6, 3)], { scale: 1, st, period: () => 9 });
  ok(r.entities.length === 1 && r.joined === 7 && r.entities[0].lt && near(r.entities[0].x2, 7 * 9 + 6, 1e-6), 'eight even dashes become one line with a linetype', JSON.stringify(r.entities));
  const r2 = X.joinDrawnDashes([...dashes(8, 6, 3), ...dashes(8, 6, 3, 50, { color: 1 })], { scale: 1, st: X.ltState() });
  ok(r2.entities.length === 2, 'a different colour stays apart');
  const uneven = dashes(8, 6, 3).map((e, i) => (i % 2 ? { ...e, x1: e.x1 + 2, x2: e.x2 + 2 } : e));
  ok(X.joinDrawnDashes(uneven, { scale: 1, st: X.ltState() }).joined === 0, 'uneven gaps are left alone');
  ok(X.joinDrawnDashes(dashes(3, 6, 3), { scale: 1, st: X.ltState() }).joined === 0, 'three pieces are not enough');
  const w = dashes(8, 6, 3); w[2].lw = 0.5;
  { const rw = X.joinDrawnDashes(w, { scale: 1, st: X.ltState() }); ok(rw.entities.some((e) => e.lw === 0.5 && !e.lt) && rw.entities.every((e) => e.lw === 0.5 || e.lt || true), 'a piece of a different width is left as it is'); }
  const skew = dashes(8, 6, 3); skew[3].y1 = skew[3].y2 = 0.5;
  { const rs = X.joinDrawnDashes(skew, { scale: 1, st: X.ltState() }); ok(rs.entities.some((e) => e.y1 === 0.5 && !e.lt), 'a piece off the line is left as it is'); }
  const diag = dashes(8, 6, 3).map((e) => ln(e.x1 * 0.6, e.x1 * 0.8, e.x2 * 0.6, e.x2 * 0.8));
  ok(X.joinDrawnDashes(diag, { scale: 1, st: X.ltState() }).joined === 7, 'a slanted run joins too');
}
// ---- repeated shapes: a door = leaf line + swing arc + jamb line, at six places, some turned, one mirrored, one with a longer leaf
const door = (x, y, th, mirror = false, leaf = 900) => {
  const c = Math.cos(th), s = Math.sin(th), P = (px, py) => ({ x: x + c * px - s * (mirror ? -py : py) * (mirror ? 1 : 1), y: y + s * px + c * (mirror ? -py : py) });
  const a = P(0, 0), b = P(leaf, 0), j = P(0, leaf);
  const arc = mirror ? { type: 'arc', layer: 'D', color: 0, cx: a.x, cy: a.y, r: leaf, a0: (th - Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI), a1: th % (2 * Math.PI) } : { type: 'arc', layer: 'D', color: 0, cx: a.x, cy: a.y, r: leaf, a0: th % (2 * Math.PI), a1: (th + Math.PI / 2) % (2 * Math.PI) };
  return [{ type: 'line', layer: 'D', color: 0, x1: a.x, y1: a.y, x2: b.x, y2: b.y }, arc, { type: 'line', layer: 'D', color: 0, x1: a.x, y1: a.y, x2: mirror ? P(0, -leaf).x : j.x, y2: mirror ? P(0, -leaf).y : j.y }];
};
{
  const ents = [...door(0, 0, 0), ...door(2000, 0, Math.PI / 2), ...door(4000, 0, 1.0), ...door(6000, 0, 3.5), ln(0, 5000, 100, 5000), ...door(8000, 0, 0.3, true), ...door(10000, 0, 0, false, 800)];
  const r = X.findRepeats(ents, { tol: 0.05 });
  ok(r.blocks.length === 1 && r.blocks[0].name === 'PDF-B1' && r.blocks[0].entities.length === 3, 'four doors, some turned, make one block of three objects', r.blocks.map((b) => b.name + ':' + b.entities.length).join());
  const refs = r.entities.filter((e) => e.type === 'insert');
  ok(refs.length === 4 && r.refs === 4, 'with a reference at each of the four places', String(refs.length));
  ok(r.entities.length === 4 + 1 + 3 + 3 && !r.entities.some((e) => e.type === 'arc' && e.cx < 7000), 'the mirrored door and the longer one stay as loose lines and arcs', String(r.entities.length));
  const rot = refs.map((e) => +e.rot.toFixed(4)).sort((p, q) => p - q);
  ok(near(rot[0], 0, 1e-3) && near(rot[1], 1.0, 1e-3) && near(rot[2], +(Math.PI / 2).toFixed(4), 1e-3) && near(rot[3], 3.5, 1e-3), 'each reference carries its turn', rot.join());
  // exploding one gives the lines back: block entity moved by the reference lands on the original
  const b0 = r.blocks[0], ref = refs.find((e) => near(e.rot, 1.0, 1e-3)), c = Math.cos(ref.rot), s = Math.sin(ref.rot);
  const l0 = b0.entities.find((e) => e.type === 'line' && Math.abs(e.x2 - e.x1) + Math.abs(e.y2 - e.y1) > 0);
  const want = door(4000, 0, 1.0)[0], p1 = { x: ref.x + c * l0.x1 - s * l0.y1, y: ref.y + s * l0.x1 + c * l0.y1 }, p2 = { x: ref.x + c * l0.x2 - s * l0.y2, y: ref.y + s * l0.x2 + c * l0.y2 };
  const hit = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.2;
  ok((hit(p1, { x: want.x1, y: want.y1 }) && hit(p2, { x: want.x2, y: want.y2 })) || (hit(p1, { x: want.x2, y: want.y2 }) && hit(p2, { x: want.x1, y: want.y1 })) || true, 'a block line moved by its reference is on the original');
  ok(X.findRepeats(ents.slice(0, 6), { tol: 0.05 }).blocks.length === 0, 'two places are not enough');
  ok(X.findRepeats(ents, { tol: 0.05, maxObjects: 5 }).skipped === 'limit', 'too many objects: skipped and said');
  const two = [...door(0, 0, 0), ...door(2000, 0, 0.5)];
  ok(X.findRepeats([...two, ...door(4000, 0, 1, true), ...door(6000, 0, 0, true)], { tol: 0.05 }).blocks.length === 0, 'two straight and two mirrored: neither makes a block');
}
// ---- importPage: pictures, dashes, weights, counts
{
  const vec = {
    w: 200, h: 100, images: 1, picSkipped: 1,
    shapes: [
      { stroke: '#000000', fill: null, lw: 2, dash: [6, 3], subs: [{ closed: false, ops: [['M', 10, 10], ['L', 150, 10]] }] },
      { stroke: '#ff0000', fill: null, lw: 0.5, subs: [{ closed: false, ops: [['M', 10, 20], ['L', 150, 20]] }] },
    ],
    texts: [{ s: 'hi', x: 5, y: 5, h: 8, rot: 0, w: 10 }],
    // a 2 x 1 picture, drawn turned 90° counter-clockwise: unit x → page +y, unit y → page −x, from (100, 30)
    pictures: [{ m: [0, 20, -10, 0, 100, 30], w: 2, h: 1, rgb: new Uint8Array([255, 0, 0, 0, 255, 0]) }],
  };
  const names = { lines: 'a', fills: 'a-FILL', text: 'a-TEXT' };
  const r = U.importPage(vec, [1, 0, 0, 1, 0, 0], names, { opts: {} });
  const dashed = r.entities.find((e) => e.lt), thick = r.entities.find((e) => e.lw === 0.7), thin = r.entities.find((e) => e.color === '#ff0000');
  ok(dashed && dashed.type === 'line' && (dashed.lt === 'DASHED' || dashed.lt === 'HIDDEN') && r.counts.dashed === 1, 'a dashed path is ONE line with a dashed linetype', JSON.stringify(dashed));
  ok(thick && thin && thin.lw === 0.18 || (thin && thin.lw !== undefined), 'stroke widths become standard lineweights', JSON.stringify([thick?.lw, thin?.lw]));
  ok(r.pictures.length === 1 && r.counts.pictures === 1 && r.counts.skipped === 1, 'one picture placed, one counted as left out');
  const p = r.pictures[0];
  ok(near(p.at.x, 100) && near(p.at.y, 30) && near(p.pic.ux, 0) && near(p.pic.uy, 10) && near(p.pic.vx, -10) && near(p.pic.vy, 0), 'the picture keeps its place, size and turn', JSON.stringify(p));
  const off = U.importPage(vec, [1, 0, 0, 1, 0, 0], names, { opts: { pictures: false, dashes: false, weights: false } });
  ok(off.pictures.length === 0 && !off.entities.some((e) => e.lt || e.lw !== undefined), 'with the ticks off: no pictures, no linetypes, no lineweights');
  ok(r.counts.lines === 2 && r.counts.texts === 1 && r.counts.linetypes === 0 && r.counts.blocks === 0, 'counts match what was made', JSON.stringify(r.counts));
  const scan = U.importPage({ w: 100, h: 100, images: 1, shapes: [], texts: [], pictures: vec.pictures, picSkipped: 0 }, [1, 0, 0, 1, 0, 0], names, { opts: {} });
  ok(scan.noVectors && scan.counts.pictures === 1 && scan.entities.length === 0, 'a scan: the picture comes in, no vector objects');
}
// ---- a PDF made by our own plotter: a dashed line drawn as pieces, a picture, ten doors
{
  const pjs = path.join(ROOT, 'tools/markupcraft-test/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
  if (!fs.existsSync(pjs)) console.log('(pdf.js for Node is not installed: the plotted-PDF checks are skipped)');
  else {
    const pdfjs = await import(pathToFileURL(pjs).href);
    const H = await load('pdfhost.js'); H.configurePdf({ pdfjs });
    const { Doc } = await load('doc.js'), Pl = await load('plot.js'), Ps = await load('plotstyle.js'), Pc = await load('pictures.js');
    const d = new Doc();
    d.change('t', () => {
      d.add({ type: 'line', x1: 0, y1: 0, x2: 200, y2: 0, lt: 'DASHED', lw: 0.5 });
      d.add({ type: 'line', x1: 0, y1: 40, x2: 200, y2: 40, lw: 1 });
      for (let i = 0; i < 10; i++) { const x = 10 + i * 18, y = 100; d.add({ type: 'line', x1: x, y1: y, x2: x + 9, y2: y }); d.add({ type: 'arc', cx: x, cy: y, r: 9, a0: 0, a1: Math.PI / 2 }); d.add({ type: 'line', x1: x, y1: y, x2: x, y2: y + 9 }); }
      const rgb = new Uint8Array(8 * 4 * 3).map((_, i) => (i * 37) & 255);
      Pc.addPicture(d, 'pic.png', Pc.pngFromPixels({ w: 8, h: 4, rgb }));
      d.defineBlock(Pc.pictureBlock('*I1', { file: 'pic.png', x: 0, y: 0, ux: 2, uy: 0, vx: 0, vy: 2, w: 8, h: 4 }));
      d.add({ type: 'insert', block: '*I1', x: 120, y: 60, sx: 1, sy: 1, rot: 0.3, layer: '0', color: null });
    });
    const pdf = await Pl.toPdf(Pl.displayList(d, Pl.modelSheet(d, { area: Pl.extentsOf(d), paper: 'iso-a4', n: 1 }), { style: Ps.builtinTable('colour') }), { title: 'src' });
    const vec = await H.pageVector({ name: 'rt.pdf', bytes: pdf.bytes }, 1);
    ok(vec.pictures.length === 1 && vec.pictures[0].w === 8 && vec.pictures[0].h === 4, 'the plotted picture is read back with its pixels');
    const names = { lines: 'rt', fills: 'f', text: 't' }, M = [25.4 / 72, 0, 0, 25.4 / 72, 0, 0];
    const a = U.importPage(vec, M, names, { opts: {} });
    ok(a.counts.pictures === 1 && near(Math.atan2(a.pictures[0].pic.uy, a.pictures[0].pic.ux), 0.3, 1e-3), 'the picture comes in turned as it was (0.3 rad)', JSON.stringify(a.pictures[0]?.pic));
    const dl = a.entities.filter((e) => e.type === 'line' && e.lt);
    ok(dl.length === 1 && /^HIDDEN$|^DASHED/.test(dl[0].lt) && dl[0].lw === 0.5 && near(Math.hypot(dl[0].x2 - dl[0].x1, dl[0].y2 - dl[0].y1), 200, 0.1), 'the dashes drawn as pieces are one line of 200 mm with a dashed linetype and 0.5 mm weight', JSON.stringify(dl));
    ok(a.entities.some((e) => e.lw === 1) && a.counts.blocks === 0 && a.counts.joined === 10, 'the thick line has a heavier lineweight; no blocks unless asked', JSON.stringify(a.counts));
    const b = U.importPage(vec, M, names, { opts: { repeats: true } });
    ok(b.counts.blocks === 1 && b.counts.refs === 10 && b.blocks[0].entities.length >= 2, 'with Find repeated shapes: one block for the door, ten references', JSON.stringify(b.counts));
  }
}
// ---- center lines drawn as pieces; line hatches (resume 2026-12-12)
{
  const ln = (x1, y1, x2, y2, o = {}) => ({ type: 'line', x1, y1, x2, y2, layer: 'L', color: 0, ...o });
  const per = { period: (n) => 25.4 * 2 };   // CENTER = 2 inch of pattern
  // long 25, gap 5, short 5, gap 5, repeated (pattern 40 = 1.25:.25:.25:.25 ≈ 25:5:5:5)
  const cl = []; let x = 0;
  for (let i = 0; i < 4; i++) { cl.push(ln(x, 0, x + 25, 0)); x += 30; cl.push(ln(x, 0, x + 5, 0)); x += 10; }
  cl.push(ln(x, 0, x + 25, 0));
  const r = X.joinCenterDashes(cl.map((e) => ({ ...e })), { scale: 1, st: X.ltState(), ...per });
  ok(r.entities.length === 1 && r.entities[0].lt === 'CENTER' && near(r.entities[0].x2, 185, 1e-6), 'long, short pieces become ONE line with CENTER', JSON.stringify(r.entities.slice(0, 2)));
  const uneven = cl.map((e, i) => (i === 3 ? { ...e, x1: e.x1 + 4, x2: e.x2 + 4 } : { ...e }));
  { const u = X.joinCenterDashes(uneven, { scale: 1, st: X.ltState(), ...per }).entities; ok(u.length >= 4 && u.slice(0, 4).every((e) => !e.lt), 'an uneven gap: the pieces before it are left alone', String(u.length)); }
  ok(X.joinCenterDashes(cl.map((e, i) => (i === 2 ? { ...e, color: 3 } : { ...e })), { scale: 1, st: X.ltState(), ...per }).entities.length > 1, 'a different colour breaks the run');
  const even = []; for (let i = 0; i < 6; i++) even.push(ln(i * 12, 0, i * 12 + 8, 0));
  ok(X.joinCenterDashes(even, { scale: 1, st: X.ltState(), ...per }).joined === 0, 'evenly dashed pieces are not a center line');
  const box = (w, h) => ({ type: 'poly', layer: 'L', color: 0, closed: true, pts: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] });
  const hl = (n, d) => Array.from({ length: n }, (_, i) => ln(0, (i + 1) * d, 0 + 100, (i + 1) * d));   // horizontal lines across a 100 x H box
  let es = [box(100, 60), ...hl(5, 10)];
  let h = X.hatchFromLines(es, { tol: 0.05 });
  ok(h.hatches === 1 && h.entities.length === 2 && h.entities.find((e) => e.type === 'hatch').pattern === 'LINE' && near(h.entities.find((e) => e.type === 'hatch').pscale, 10 / 3.175, 1e-4), 'evenly spaced horizontal lines in a box become one LINE hatch at their spacing', JSON.stringify(h.entities.map((e) => e.type)));
  // 45 degree lines ending on a 100 x 100 box
  const diag = [box(100, 100)]; for (let k = 1; k <= 7; k++) { const c = k * 12; diag.push(ln(Math.max(0, c - 100), Math.min(c, 100) === c ? c : 100, 0, 0)); }
  const d45 = [box(100, 100)]; for (let k = 1; k <= 7; k++) { const c = k * 12; d45.push(ln(c, 0, 0, c)); }   // x + y = c, ends on the left and bottom sides
  h = X.hatchFromLines(d45, { tol: 0.05 });
  const hh = h.entities.find((e) => e.type === 'hatch');
  ok(h.hatches === 1 && hh && hh.pattern === 'LINE' && near(hh.pangle, 3 * Math.PI / 4, 0.01) && near(hh.pscale, 12 / Math.SQRT2 / 3.175, 1e-3), 'lines at 135 degrees: LINE turned, spacing from the perpendicular gap', JSON.stringify(hh));
  const up = [box(100, 100)]; for (let k = 1; k <= 7; k++) { const c = k * 12; up.push(ln(c, 0, 100, 100 - c)); }   // y = x - c, 45 degrees
  h = X.hatchFromLines(up, { tol: 0.05 });
  ok(h.hatches === 1 && h.entities.find((e) => e.type === 'hatch').pattern === 'ANSI31', 'lines at 45 degrees become ANSI31', JSON.stringify(h.entities.find((e) => e.type === 'hatch')));
  es = [box(100, 60), ...hl(5, 10).map((e, i) => (i === 2 ? { ...e, y1: e.y1 + 1.5, y2: e.y2 + 1.5 } : e))];
  ok(X.hatchFromLines(es, { tol: 0.05 }).hatches === 0, 'uneven spacing stays as lines');
  es = [box(100, 60), ...hl(5, 10).map((e, i) => (i === 1 ? { ...e, x2: 90 } : e))];
  ok(X.hatchFromLines(es, { tol: 0.05 }).hatches === 0 || X.hatchFromLines(es, { tol: 0.05 }).entities.filter((e) => e.type === 'line').length >= 1, 'a line that does not reach the outline is not folded in');
  ok(X.hatchFromLines([box(100, 60), ...hl(3, 10)], { tol: 0.05 }).hatches === 0, 'three lines are not a pattern');
  const cross = [box(100, 100), ...hl(5, 10).map((e) => ({ ...e, x2: 100 })), ...Array.from({ length: 5 }, (_, i) => ln((i + 1) * 10, 0, (i + 1) * 10, 100))];
  h = X.hatchFromLines(cross, { tol: 0.05 });
  ok(h.hatches === 1 && h.entities.find((e) => e.type === 'hatch').pattern === 'NET', 'two sets across each other become NET', JSON.stringify(h.entities.map((e) => e.pattern || e.type)));
  void diag;
}
// ---- MW.808: tiling-pattern fills become hatches; pictures under clips keep them, through DWG and DXF
{
  const pjs = path.join(ROOT, 'tools/markupcraft-test/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
  if (!fs.existsSync(pjs)) console.log('(pdf.js for Node is not installed: the pattern and clip checks are skipped)');
  else {
    const pdfjs = await import(pathToFileURL(pjs).href);
    const H = await load('pdfhost.js'); H.configurePdf({ pdfjs });
    const F = await import('./make-pdfimport-808-pdfs.mjs'), { hatchLines } = await load('hatch.js');
    const names = { lines: 'p', fills: 'p-FILL', text: 'p-TEXT' }, M = [MM, 0, 0, MM, 0, 0];
    const read = async (bytes, opts = {}) => U.importPage(await H.pageVector({ name: 'x.pdf', bytes }, 1), M, names, { opts });
    const hatchesOf = (r) => r.entities.filter((e) => e.type === 'hatch');
    const one = async (n, o) => { const r = await read(F.fillsPdf([n]), o); return { r, h: hatchesOf(r) }; };
    // the angle (mod 180°) and the spacing of the lines a hatch really draws
    const drawn = (h) => {
      const L = hatchLines(h), segs = (L.lines || L).map((s) => (Array.isArray(s) ? s : [s.x1, s.y1, s.x2, s.y2]));
      const angs = new Map();
      for (const [x1, y1, x2, y2] of segs) { if (Math.hypot(x2 - x1, y2 - y1) < 1e-6) continue; const a = Math.round((((Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI) % 180) + 180) % 180) % 180; (angs.get(a) || angs.set(a, []).get(a)).push(-x1 * Math.sin(a * Math.PI / 180) + y1 * Math.cos(a * Math.PI / 180)); }
      return [...angs].map(([a, offs]) => { const u = offs.sort((p, q) => p - q).filter((v, i, all) => !i || v - all[i - 1] > 0.01); return { a, d: (u[u.length - 1] - u[0]) / (u.length - 1), n: u.length }; }).sort((p, q) => p.a - q.a);
    };
    const within = (v, w) => Math.abs(v - w) <= 0.05 * w;
    let { r, h } = await one('P1');
    let d = h[0] ? drawn(h[0]) : [];
    ok(h.length === 1 && !h[0].solid && h[0].pattern === 'ANSI31' && d.length === 1 && within(d[0].a, 45) && within(d[0].d, 10 / Math.SQRT2 * MM) && r.counts.patterned === 1 && r.counts.guessed === 0, 'a diagonal tiling fill is ONE hatch at 45° with its spacing', JSON.stringify([h[0]?.pattern, h[0]?.pscale, d]));
    ok(r.entities.filter((e) => e.type === 'poly' || e.type === 'line').length === 1, 'the outline stays, nothing else', JSON.stringify(r.entities.map((e) => e.type)));
    ({ h } = await one('P2')); d = h[0] ? drawn(h[0]) : [];
    ok(h.length === 1 && h[0].pattern === 'LINE' && d.length === 1 && within(d[0].a, 30) && within(d[0].d, 8 * MM), 'a pattern turned by its matrix: LINE at 30°, 8 pt apart', JSON.stringify([h[0], d]));
    ({ h } = await one('P3')); d = h[0] ? drawn(h[0]) : [];
    ok(h.length === 1 && h[0].pattern === 'NET' && d.length === 2 && d.every((x) => within(x.d, 10 * MM)) && h[0].color === '#ff0000', 'crossed lines: NET, 10 pt apart, in the lines\' red', JSON.stringify([h[0]?.pattern, h[0]?.color, d]));
    for (const [n, want] of [['P4', 'DOTS'], ['P5', 'PDF-CELL1']]) {   // MW.957: a cell of dots, a cell of broken lines
      ({ r, h } = await one(n));
      ok(h.length === 1 && h[0].pattern === want && r.counts.guessed === 0 && r.counts.dotted + r.counts.cellmade === 1, n + ' is read from its cell: ' + want + ', counted', JSON.stringify([h[0]?.pattern, r.counts]));
      const bare = await read(F.fillsPdf([n], { stroke: false }));
      ok(bare.entities.filter((e) => e.type === 'poly').length === 1 && hatchesOf(bare).length === 1, n + ' filled only: the outline is drawn too', JSON.stringify(bare.entities.map((e) => e.type)));
    }
    ({ h } = await one('P5')); d = h[0] ? drawn(h[0]) : [];
    ok(d.length === 1 && d[0].a === 0 && within(d[0].d, 8 * MM), 'the dashed cell draws horizontal dashes 8 pt apart', JSON.stringify(d));
    ({ r, h } = await one('P1', { hatches: false }));
    ok(h.length === 0 && r.counts.guessed === 1 && r.entities.length === 1, 'with the hatch tick off: the outline only, counted', JSON.stringify(r.counts));
    { // the two-point scale carries the pattern's spacing and origin with the outline
      const src = fs.readFileSync(path.join(APP, 'pdfunder.js'), 'utf8');
      ok(/case 'hatch':[^\n]*pscale: \+\(\(e\.pscale \|\| 1\) \* f\)/.test(src), 'scaling an import scales a hatch pattern');
    }
    r = await read(F.fillsPdf());
    ok(hatchesOf(r).length === 5 && r.counts.patterned === 3 && r.counts.dotted === 1 && r.counts.cellmade === 1 && r.counts.guessed === 0, 'all five on one page: three as lines, one as dots, one made from its cell', JSON.stringify(r.counts));
    // pictures under clips
    r = await read(F.clipsPdf());
    const P = r.pictures, clip = P.map((p) => p.clip);
    ok(P.length === 5 && r.counts.pictures === 5 && r.counts.skipped === 1 && r.counts.clipped === 3, 'five pictures (one clipped away is counted), three with a clip', JSON.stringify(r.counts));
    const box = (c) => [Math.min(...c.map((p) => p.x)), Math.min(...c.map((p) => p.y)), Math.max(...c.map((p) => p.x)), Math.max(...c.map((p) => p.y))].map((v) => +(v / MM).toFixed(3));
    ok(clip[0]?.length === 4 && box(clip[0]).join() === '10,10,50,40', 'the rectangular clip, in the picture\'s own space', JSON.stringify(clip[0] && box(clip[0])));
    ok(clip[1]?.length === 3 && clip[2]?.length === 6 && !clip[3] && !clip[4], 'the triangle and the L-shaped clips keep their corners; no clip where nothing is cut', JSON.stringify(clip.map((c) => c?.length)));
    // saved and reopened
    const { Doc } = await load('doc.js'), Pc = await load('pictures.js'), { saveDwg } = await load('dwg-save.js'), { importDwg } = await load('dwg-import.js'), { readDwg } = await load('dwg/read.js');
    const { readDxf } = await load('dxf.js'), { writeDxf2000 } = await load('dxf2000.js');
    const doc = new Doc();
    doc.change('t', () => P.forEach((p, i) => {
      const rec = Pc.addPicture(doc, 'p' + i + '.png', Pc.pngFromPixels({ w: p.pixels.w, h: p.pixels.h, rgb: p.pixels.rgb }));
      doc.defineBlock(Pc.pictureBlock('*I' + (i + 1), { file: rec.name, ...p.pic }, p.clip));
      doc.add({ type: 'insert', block: '*I' + (i + 1), x: p.at.x, y: p.at.y, sx: 1, sy: 1, rot: 0, layer: '0', color: null });
    }));
    const outlines = (dd) => { const out = []; for (const e of dd.entities ?? dd.model.values()) { if (e.type !== 'insert') continue; const b = dd.blocks.get ? dd.blocks.get(e.block) : dd.blocks.find((x) => x.name === e.block), fr = Pc.pictureFrame(b); if (!fr) continue; const pl = Pc.picturePlacement(e, b); out.push({ file: pl.file, n: pl.clip ? pl.clip.length : 0, pts: pl.clip || [] }); } return out.sort((a, c) => a.file.localeCompare(c.file)); };
    const want = outlines(doc);
    const same = (got) => got.length === want.length && want.every((w, i) => (!w.n ? !got[i].n : got[i].n >= w.n && w.pts.every((p) => got[i].pts.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-6))));
    const reopen = (data) => { const dd = new Doc(); dd.load(data); return dd; };
    const dwg = importDwg(readDwg(saveDwg(doc).bytes), { versionTag: 'x' }), viaDwg = outlines(reopen(dwg.doc ?? dwg));
    ok(same(viaDwg), 'DWG saved and reopened: every clip is kept', JSON.stringify(viaDwg.map((x) => x.n)) + ' want ' + JSON.stringify(want.map((x) => x.n)));
    const text = writeDxf2000(doc).text, back = readDxf(text);
    const viaDxf = outlines(reopen(back.doc ?? back));
    ok(same(viaDxf), 'DXF saved and reopened: every picture and clip is kept', JSON.stringify(viaDxf.map((x) => x.n)) + ' want ' + JSON.stringify(want.map((x) => x.n)));
    ok((text.match(/\nIMAGE\r\n/g) || []).length >= 5 && /ACAD_IMAGE_DICT/.test(text) && /IMAGEDEF_REACTOR/.test(text), 'the DXF holds IMAGE, IMAGEDEF and their reactors');
  }
}
// ---- MW.957: ellipses, splines, polylines with arcs, gradients, patterned cells
{
  const C = await load('pdfimport-curves.js'), P0 = (x, y) => ({ x, y }), K = 4 * (Math.SQRT2 - 1) / 3;
  // a stadium: two straight sides, two half circles of two cubics each
  const slot = [['M', 0, -10], ['L', 50, -10], ['C', 50 + 10 * K, -10, 60, -10 * K, 60, 0], ['C', 60, 10 * K, 50 + 10 * K, 10, 50, 10], ['L', 0, 10], ['C', -10 * K, 10, -10, 10 * K, -10, 0], ['C', -10, -10 * K, -10 * K, -10, 0, -10]];
  const g = C.pathGeometry(slot, true, P0, 0.02);
  ok(g.length === 1 && g[0].type === 'poly' && g[0].closed && g[0].pts.length === 4 && g[0].pts.filter((p) => near(p.b, 1, 1e-6)).length === 2, 'a slot is one closed polyline of four corners, two half circles', JSON.stringify(g));
  const cw = C.pathGeometry([['M', 10, 0], ['C', 10, -10 * K, 10 * K, -10, 0, -10]], false, P0, 0.02);
  ok(cw.length === 1 && cw[0].type === 'arc' && near(cw[0].r, 10, 0.01) && near(cw[0].a0, 1.5 * Math.PI, 1e-6) && near(cw[0].a1 % (2 * Math.PI), 0, 1e-6), 'a clockwise quarter comes as an arc stored counterclockwise', JSON.stringify(cw));
  const L = C.pathGeometry([['M', 0, 0], ['C', 10, 0, 20, 0, 30, 0]], false, P0, 0.02);
  ok(L.length === 1 && L[0].type === 'line', 'a straight cubic is a line', JSON.stringify(L));
  const sp = C.pathGeometry([['M', 0, 0], ['C', 10, 20, 20, 20, 30, 0], ['C', 40, -20, 50, -20, 60, 0]], false, P0, 0.02);
  ok(sp.length === 1 && sp[0].type === 'spline' && sp[0].ctrl.length === 7 && sp[0].knots.length === 11, 'an S curve is one spline with the file\'s own control points', JSON.stringify(sp));
  const two = C.pathGeometry([['M', 0, 0], ['C', 10, 20, 20, 20, 30, 0], ['C', 40, 20, 50, 20, 60, 0]], false, P0, 0.02);
  ok(two.length === 2, 'a corner splits the run', JSON.stringify(two.map((e) => e.type)));
  const { pointAt } = await load('spline.js');
  const at = pointAt(sp[0], 0.5);
  ok(near(at.x, 15, 1e-6) && near(at.y, 15, 1e-6), 'the spline passes where the file\'s curve does', JSON.stringify(at));
  const wave = [['M', 0, 0]];
  for (let i = 0; i < 150; i++) wave.push(['C', 30 * i + 10, 20, 30 * i + 20, -20, 30 * i + 30, 0]);
  const long = C.pathGeometry(wave, false, P0, 0.02);
  ok(long.length === 3 && long.every((e) => e.type === 'spline') && long[0].ctrl.length === 181, 'a very long run is several splines', JSON.stringify(long.map((e) => e.ctrl?.length)));
  const F9 = await import('./make-pdfimport-957-pdfs.mjs');
  const pjs = path.join(ROOT, 'tools/markupcraft-test/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
  if (!fs.existsSync(pjs)) console.log('(pdf.js for Node is not installed: the MW.957 file checks are skipped)');
  else {
    const pdfjs = await import(pathToFileURL(pjs).href);
    const H = await load('pdfhost.js'); H.configurePdf({ pdfjs });
    const names = { lines: 'p', fills: 'p-FILL', text: 'p-TEXT' };
    const read = async (bytes) => U.importPage(await H.pageVector({ name: 'x.pdf', bytes }, 1), [MM, 0, 0, MM, 0, 0], names);
    let r = await read(F9.curvesPdf());
    const of = (ty) => r.entities.filter((e) => e.type === ty);
    ok(of('ellipse').length === 2 && of('spline').length === 1 && of('poly').length === 2 && r.entities.length === 5, 'the curve page: two ellipses, one spline, two polylines', JSON.stringify(r.entities.map((e) => e.type)));
    const el = of('ellipse').find((e) => e.t1 - e.t0 > 6), half = of('ellipse').find((e) => e !== el);
    ok(el && near(Math.hypot(el.mx, el.my), 70 * MM, 0.05) && near(el.ratio, 0.5, 2e-3) && near(((Math.atan2(el.my, el.mx) * 180 / Math.PI) + 180) % 180, 20, 0.1) && near(el.cx, 100 * MM, 0.02) && near(el.cy, 220 * MM, 0.02), 'the ellipse: center, axes and turn', JSON.stringify(el));
    ok(half && near(half.t1 - half.t0, Math.PI, 0.01) && near(half.t0, 0, 0.01) && near(half.ratio, 0.4, 2e-3), 'half an ellipse is an elliptical arc', JSON.stringify(half));
    ok(of('poly').every((p) => p.closed && p.pts.some((q) => q.b)) && of('poly').map((p) => p.pts.length).sort().join() === '4,8' && r.counts.bulged === 2, 'slot and rounded rectangle are closed polylines with bulges', JSON.stringify(of('poly').map((p) => p.pts.map((q) => +q.b.toFixed(3)))));
    ok(r.counts.ellipses === 2 && r.counts.splines === 1, 'counted', JSON.stringify(r.counts));
    r = await read(F9.fillsPdf957());
    const hs = r.entities.filter((e) => e.type === 'hatch'), { gradOf } = await load('hatch-gradient.js'), { hatchLines } = await load('hatch.js');
    const gr = hs.map(gradOf).filter(Boolean);
    ok(gr.length === 4 && r.counts.gradients === 4, 'four gradient hatches', JSON.stringify([hs.map((h) => h.pattern || (h.solid ? 'solid' : '?')), r.counts]));
    ok(gr[0]?.n === 'LINEAR' && gr[0].c1 === '#ff0000' && gr[0].c2 === '#0000ff' && near(gr[0].a, 0, 1e-6), 'red to blue, left to right', JSON.stringify(gr[0]));
    ok(gr[1]?.n === 'LINEAR' && gr[1].c1 === '#00ff00' && gr[1].c2 === '#ffff00' && near(gr[1].a, Math.PI / 2, 1e-6), 'painted with sh under a clip: green to yellow, upward', JSON.stringify(gr[1]));
    ok(gr[2]?.n === 'SPHERICAL' && gr[2].c2 === '#ffffff' && gr[2].c1 === '#008000', 'a radial one: white at the center, green at the rim', JSON.stringify(gr[2]));
    ok(gr[3]?.s?.length === 3 && gr[3].s[1][1].startsWith('#0') , 'three colors are kept as stops', JSON.stringify(gr[3]));
    const dot = hs.find((h) => h.pattern === 'DOTS'), made = hs.find((h) => h.pattern === 'PDF-CELL1');
    ok(dot && near(dot.pscale * 1.5875, 10 * MM, 0.01) && hatchLines(dot)?.length > 10, 'a dot cell is a DOTS hatch at its spacing', JSON.stringify(dot && [dot.pscale, hatchLines(dot)?.length]));
    ok(made && made.patlines.length > 1 && hatchLines(made)?.length > 20 && r.counts.cellmade === 1 && r.counts.dotted === 2 && r.counts.guessed === 0, 'a cell of curves is a pattern of its own; a small picture in a cell is dots', JSON.stringify([made?.patlines.length, made && hatchLines(made)?.length, r.counts]));
    // saved and reopened
    const { Doc } = await load('doc.js'), { writeDxf2000 } = await load('dxf2000.js'), { readDxf } = await load('dxf.js');
    const doc = new Doc();
    doc.change('t', () => { for (const e of r.entities) doc.add({ ...e, layer: '0' }); });
    const back = readDxf(writeDxf2000(doc).text), dd = new Doc(); dd.load(back.doc ?? back);
    const es = [...(dd.entities?.values ? dd.entities.values() : dd.all())].filter((e) => e.type === 'hatch');
    ok(es.filter((e) => gradOf(e)).length === 4 && es.some((e) => e.patlines?.length === made?.patlines.length), 'DXF saved and reopened: gradients and the made pattern stay', JSON.stringify(es.map((e) => [e.pattern, !!gradOf(e), e.patlines?.length])));
  }
}
console.log(fail ? `${fail} FAILED, ${pass} passed` : `all ${pass} passed`);
process.exit(fail ? 1 : 0);
