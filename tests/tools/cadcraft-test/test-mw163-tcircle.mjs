#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw163-tcircle.mjs — TCIRCLE (0.14 MW.163, tcircle-cmd.js): the frame geometry, the command through the registry with
 * typed answers, one undo step, what is skipped, and the frames after a DXF save and reopen.
 *
 *   node tools/cadcraft-test/test-mw163-tcircle.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const EN = (k, v) => I18n.t(k, v);
const G = await load('geom.js');
const { Doc } = await load('doc.js');
const { Engine, commandList } = await load('commands.js');
const { readDxf, writeDxf } = await load('dxf.js');
const { writeDxf2000 } = await load('dxf2000.js');
const T = await load('tcircle-cmd.js');

let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + name + (extra !== '' ? ' — ' + extra : '')); } };
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

const text = (s, o = {}) => ({ type: 'text', layer: '0', color: null, x: 0, y: 0, h: 10, rot: 0, s, ha: 'left', va: 'baseline', ...o });
/** Corners of the text itself (no gap), in the world. */
const corners = (e) => G.textCorners(e);
/** Is p inside (or on) the closed polyline with arcs? Ray test over a fine polyline of it. */
function inside(poly, p) {
  const ring = [];
  for (const q of G.prims(poly)) {
    if (q.k === 'L') ring.push({ x: q.x1, y: q.y1 }, { x: q.x2, y: q.y2 });
    else { const pts = []; for (let i = 0; i <= 90; i++) pts.push(G.primPoint(q, i / 90)); const s = ring[ring.length - 1]; if (s && Math.hypot(pts[0].x - s.x, pts[0].y - s.y) > Math.hypot(pts[90].x - s.x, pts[90].y - s.y)) pts.reverse(); ring.push(...pts); }
  }
  let n = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) n = !n;
  }
  return n;
}

// ---- geometry ----
{
  const e = text('ITEM 12', { x: 5, y: 7 });
  const lay = G.textLayout(e).box, b = T.frameBox(e, 0.35);
  ok(near(b.w, lay.w + 7) && near(b.h, lay.h + 7), 'the box is the text box grown by factor × height on every side', JSON.stringify([b, lay]));
  ok(near(b.cx, 5 + lay.x + lay.w / 2) && near(b.cy, 7 + lay.y + lay.h / 2), 'and centered on it');
  const c = T.frameEntity(b, 'C');
  ok(c.type === 'circle' && near(c.r * 2, Math.hypot(lay.w + 7, lay.h + 7)) && near(c.cx, b.cx) && near(c.cy, b.cy), 'circle: diameter = diagonal of the grown box');
  ok(corners(e).every((p) => Math.hypot(p.x - c.cx, p.y - c.cy) < c.r - 3.4), 'every corner of the text is a gap inside the circle');

  const r = T.frameEntity(b, 'R');
  ok(r.type === 'poly' && r.closed && r.pts.length === 4 && r.pts.every((p) => p.b === 0) && near(r.pts[1].x - r.pts[0].x, b.w) && near(r.pts[2].y - r.pts[1].y, b.h), 'rectangle: a closed polyline the size of the grown box');

  const s = T.frameEntity(b, 'S');
  ok(s.closed && s.pts.map((p) => p.b).join() === '0,1,0,1', 'slot: two bulges of 1 on the short sides', s.pts.map((p) => p.b).join());
  const xs = G.prims(s).flatMap((q) => (q.k === 'L' ? [q.x1, q.x2] : [0, 0.5, 1].map((u) => G.primPoint(q, u).x)));
  ok(near(Math.max(...xs) - Math.min(...xs), b.w + b.h), 'slot: the half circles go outward, one on each end', Math.max(...xs) - Math.min(...xs));
  ok(corners(e).every((p) => inside(s, p)), 'slot: the text is inside it');

  const tall = T.frameEntity(T.frameBox(text('1'), 0.35), 'S');
  ok(tall.pts.map((p) => p.b).join() === '1,0,1,0', 'a box taller than wide has its round ends top and bottom');
  ok(corners(text('1')).every((p) => inside(tall, p)), 'and the text is inside it');
}
{
  const a = Math.PI / 6, e = text('TURNED TEXT', { rot: a, x: 30, y: 40 });
  const s = T.frameEntity(T.frameBox(e, 0.35), 'S');
  const dir = Math.atan2(s.pts[1].y - s.pts[0].y, s.pts[1].x - s.pts[0].x);
  ok(near(dir, a), 'a text turned 30° has its slot turned 30°', dir);
  ok(corners(e).every((p) => inside(s, p)), 'turned: the text is inside');
  const c = T.frameEntity(T.frameBox(e, 0), 'C');
  ok(corners(e).every((p) => near(Math.hypot(p.x - c.cx, p.y - c.cy), c.r)), 'turned, no gap: the circle passes through the text box corners');
}
{
  const three = text('SHORT\nA LONGER LINE\nMID', { ww: 500, va: 'top' });
  const one = text('A LONGER LINE', { va: 'top' });
  const b3 = T.frameBox(three, 0), b1 = T.frameBox(one, 0);
  ok(near(b3.w, b1.w) && b3.w < 500, 'multi-line: as wide as its longest line, not its frame', b3.w);
  ok(near(b3.h, 10 + 2 * 10 * G.LINE_SPACING), 'multi-line: as tall as its three lines', b3.h);
}
{
  const boxes = ['A', 'LONGEST OF ALL', 'MID ONE'].map((s, i) => T.frameBox(text(s, { y: i * 30, h: i === 0 ? 20 : 10 }), 0.35));
  const w = Math.max(...boxes.map((b) => b.w)), h = Math.max(...boxes.map((b) => b.h));
  const both = T.constantBoxes(boxes, 'R', 'B');
  ok(both.every((b) => b.w === w && b.h === h) && both.every((b, i) => b.cx === boxes[i].cx && b.cy === boxes[i].cy), 'constant Both: one size, own centers');
  ok(T.constantBoxes(boxes, 'R', 'W').every((b, i) => b.w === w && b.h === boxes[i].h), 'constant Width: heights stay');
  ok(T.constantBoxes(boxes, 'S', 'H').every((b, i) => b.h === h && b.w === boxes[i].w), 'constant Height: widths stay');
  const rs = T.constantBoxes(boxes, 'C').map((b) => T.frameEntity(b, 'C').r);
  ok(rs.every((r) => r === Math.max(...boxes.map((b) => Math.hypot(b.w, b.h))) / 2), 'constant circles: the largest diameter');
}

// ---- the command ----
function harness() {
  const doc = new Doc(), log = [];
  const host = {
    cursor: { x: 0, y: 0 }, selection: new Set(), shift: false,
    print: (s) => log.push(s), prompt: () => {}, setSelection: (s) => { host.selection = new Set(s); }, preview: () => {},
    pickAt: () => null, pickWindow: () => [], zoomExtents: () => {}, zoomWindow: () => {},
  };
  const eng = new Engine(doc, host);
  const type = async (...lines) => { for (const l of lines) { eng.text(l); await new Promise((r) => setTimeout(r, 0)); } };
  return { doc, host, eng, log, type };
}
function drawing() {
  const h = harness();
  h.doc.change('t', () => {
    h.doc.add(text('1', { layer: 'NOTES', color: 1 }));
    h.doc.add(text('ITEM 22', { y: 40, rot: Math.PI / 6 }));
    h.doc.add(text('A LONG ITEM NUMBER 333', { y: 80, z: 12 }));
    h.doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 5, y2: 5 });
    h.doc.add(text('   ', { y: 120 }));
    h.doc.add(text('zero', { y: 140, h: 0 }));
    h.doc.add(text('TAG', { y: 160, attdef: { tag: 'TAG', def: '', prompt: '' } }));
  });
  h.all = [...h.doc.model.values()];
  h.frames = () => [...h.doc.model.values()].filter((e) => !h.all.some((a) => a.id === e.id));
  h.pick = (...i) => { h.host.selection = new Set(i.map((k) => h.all[k].id)); };
  return h;
}
{
  const h = drawing();
  h.pick(0, 1, 2);
  const steps = h.doc.undoStack.length;
  await h.type('TCIRCLE', '', '', '');
  const f = h.frames();
  ok(f.length === 3 && f.every((e) => e.type === 'circle' && e.color === null && !('lt' in e) && !('lw' in e)), 'Enter through the defaults: three circles, ByLayer', JSON.stringify(f));
  ok(f[0].layer === 'NOTES' && f[1].layer === '0' && f[2].z === 12 && !('z' in f[0]), 'each on its text’s layer, at its elevation');
  ok(near(f[0].r, Math.hypot(T.frameBox(h.all[0]).w, T.frameBox(h.all[0]).h) / 2), 'the starting offset factor is 0.35');
  ok(h.doc.undoStack.length === steps + 1, 'one undo step', h.doc.undoStack.length - steps);
  ok(h.log.includes(EN('tcircle.done', { n: 3 })) && !h.eng.running, 'says how many were made', h.log.join(' | '));
  h.doc.undo();
  ok(h.frames().length === 0 && h.doc.count() === 7, 'one Undo removes all three');
}
{
  const h = drawing();
  h.pick(3, 1);
  await h.type('TCIRCLE', '', '', '');
  ok(h.frames().length === 1 && h.log.includes(EN('tcircle.nottext', { n: 1 })), 'a line and a text: one frame, one object was not text', h.log.join(' | '));
}
{
  const h = drawing();
  h.pick(4, 5, 6);
  await h.type('TCIRCLE', '', 'S', 'V');
  ok(h.frames().length === 1 && h.frames()[0].type === 'poly' && h.log.includes(EN('tcircle.empty', { n: 2 })), 'empty and zero-height text skipped and counted; an attribute definition is framed', h.log.join(' | '));
}
{
  const h = drawing();
  h.pick(0, 1, 2);
  await h.type('TCIRCLE', '9', '1', 'R', 'C', '');
  const f = h.frames();
  const size = (p) => [Math.hypot(p.pts[1].x - p.pts[0].x, p.pts[1].y - p.pts[0].y), Math.hypot(p.pts[2].x - p.pts[1].x, p.pts[2].y - p.pts[1].y)];
  const want = T.frameBox(h.all[2], 1);
  ok(h.log.includes(EN('tcircle.badoffset')), 'a factor over 5 is refused and asked again');
  ok(f.length === 3 && f.every((p) => near(size(p)[0], want.w) && near(size(p)[1], want.h)), 'Rectangles, Constant, Both: all the size of the longest text', JSON.stringify(f.map(size)));
}
{
  const h = drawing();
  h.pick(0, 1, 2);
  await h.type('TCIRCLE', '', 'Slots', 'Constant', 'Width');
  ok(h.frames().length === 3 && h.frames().every((p) => p.type === 'poly' && p.pts.some((q) => q.b === 1)), 'the choices take their whole words too');
  for (const [name, back] of [['DXF R12', () => readDxf(writeDxf(h.doc).text)], ['DXF 2000', () => readDxf(writeDxf2000(h.doc).text)]]) {
    const d = new Doc(); d.load(back());
    const polys = [...d.model.values()].filter((e) => e.type === 'poly');
    ok(polys.length === 3 && polys.every((p) => p.closed && p.pts.filter((q) => near(q.b, 1, 1e-6)).length === 2) && polys.map((p) => p.layer).sort().join() === '0,0,NOTES', name + ': saved and reopened as closed polylines on the texts’ layers', JSON.stringify(polys.map((p) => [p.layer, p.pts.map((q) => q.b)])));
  }
}
{
  const h = drawing();
  h.pick(0);
  await h.type('TCIRCLE', '', '', '');
  const d = new Doc(); d.load(readDxf(writeDxf2000(h.doc).text));
  const c = [...d.model.values()].filter((e) => e.type === 'circle');
  ok(c.length === 1 && c[0].layer === 'NOTES' && near(c[0].r, h.frames()[0].r, 1e-6), 'a circle comes back from DXF as a circle on its layer');
}
{
  const h = drawing();
  h.pick(3);
  await h.type('TCIRCLE');
  ok(h.frames().length === 0 && h.log.includes(EN('tcircle.none')) && !h.eng.running, 'nothing to frame: says so and ends');
}
ok(commandList().some((c) => c.name === 'TCIRCLE' && c.help === EN('tcircle.help')), 'TCIRCLE is in the command list with its help line');

console.log(`test-mw163-tcircle: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
