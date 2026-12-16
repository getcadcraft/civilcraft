#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-drawing-cross.mjs — 0.15 MW.752: removed and revolved cross-sections (drawing-cross.js): only the cut shape the line
 * reaches, free placement, a revolved one on its parent at the cut with the lines under it broken, following the part,
 * the file, the DXF and SVG.
 *   node tools/partcraft-test/test-drawing-cross.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const pc = (f) => import(pathToFileURL(DEV + f).href);

const I18N = await pc('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const DV = await pc('drawing-views.js'), DM = await pc('drawing-model.js'), P = await pc('part.js'), D = await pc('drawing.js');
const K = await pc('kernel.js'), S = await pc('sketch.js'), X = await pc('drawing-cross.js');
const { sheetDxf } = await pc('drawing-dxf.js'), { sheetSvg } = await pc('drawing-svg.js');
const { solveSketch } = await pc('solver.js');
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

const { default: Module } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await Module(); M.setup();

// a ribbed bar (a flat of 30 x 6 with a rib of 6 standing on it); with `shelf`, a flat beside it that a short line misses
function bar(rib, shelf = false) {
  const part = P.newPart('Bar');
  const slab = (a, b, depth, op) => {
    const sk = S.newSketch(); S.addRect(sk, a, b); solveSketch(sk);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth, ...(op ? { op } : {}) });
  };
  slab([0, 0], [100, 30], 6);
  slab([0, 12], [100, 18], rib);
  if (shelf) slab([0, 60], [100, 80], 4);
  return part;
}
const area = (segs) => Math.abs(X.crossLoops(segs).reduce((sum, l) => sum + (l.outer ? 1 : -1) * Math.abs(l.pts.reduce((a, p, i) => { const q = l.pts[(i + 1) % l.pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2), 0));
const build = (part, drawing) => {
  const regen = K.regenerate(part, M);
  const data = D.meshViews(regen.mesh, { M, drawing });
  return { data, sheet: D.composeSheet(data, { name: 'Bar', date: new Date('2026-12-13T00:00:00Z'), drawing }) };
};
const line = [[50, -5], [50, 35]];
const base = () => ({ section: null, detail: null, notes: [], sheet: 'a2', scale: 1 });
const make = (cross, extra = {}) => { const d = base(); const id = DM.addView(d, { type: 'section', of: 'front', line, ...(cross ? { cross } : {}), ...extra }); return { d, id }; };

const part = bar(30);
const bb = K.regenerate(part, M).mesh;
let top = -Infinity; for (let i = 1; i < bb.positions.length; i += 3) top = Math.max(top, bb.positions[i]);
ok(near(top, 30), 'the bar with its rib is 30 high: ' + top);

const whole = make(null), rem = make('removed'), rev = make('revolved');
const w = build(part, whole.d), r = build(part, rem.d), v = build(part, rev.d);
const rv = r.data.views[rem.id];
ok(rv && !rv.visible.length && !r.data.missing.length, 'a removed section has the cut outline only');
ok(near(area(rv.cut), 30 * 6 + 6 * 24, 1e-3), 'the cut shape is the ribbed bar: ' + (rv && area(rv.cut)));
ok(w.data.views[whole.id].visible.length > 0, 'the whole section also shows what is behind');
ok(DM.defaultAlign(rem.d, rem.id) === null && DM.parentOf(rem.d, rem.id) === 'front', 'a removed section is placed freely and belongs to its view');
ok(r.sheet.texts.some((t) => t.text === 'Section C-C') && r.sheet.texts.filter((t) => t.text === 'C' && t.bold).length === 2, 'it is named and its line has the letters');

// revolved: on the front view at the cut
const pm = v.sheet.maps.front, cm = v.sheet.maps[rev.id];
ok(!!cm && near(cm.s, pm.s), 'the revolved section is on the sheet at the parent\'s scale');
ok(near(cm.x + cm.w / 2, pm.toSheet(50, 0)[0]) && near(cm.y, pm.toSheet(50, 0)[1]) && near(cm.y + cm.h, pm.toSheet(50, 30)[1]), 'centred on the cutting line and level with the bar: ' + JSON.stringify([cm.x, cm.y, cm.w, cm.h]));
ok(!v.sheet.texts.some((t) => /Section/.test(t.text) || (t.text === 'C' && t.bold)), 'no name and no letters');
const inGap = (sheet) => { const x = pm.toSheet(50, 0)[0]; return sheet.strokes.filter((s) => s.width === 0.5).flatMap((s) => s.segs).filter((g) => near(g[1], g[3]) && near(g[1], pm.toSheet(0, 6)[1]) && Math.min(g[0], g[2]) < x - 16 && Math.max(g[0], g[2]) > x + 16).length; };
const keep = make('revolved', { keepLines: true }), k = build(part, keep.d);
ok(inGap(v.sheet) === 0 && inGap(k.sheet) > 0, 'the front view\'s lines are broken under it, or kept when asked: ' + [inGap(v.sheet), inGap(k.sheet)]);
ok(DM.viewSheet({ sheets: [{ id: 's2' }], layout: { [rev.id]: { sheet: 's2' } }, views: rev.d.views }, rev.id) === 's1', 'it stays on its parent\'s sheet');

// the part changes: both follow
const taller = bar(40), shape = (d, id) => build(taller, d).data.views[id];
ok(near(area(shape(rem.d, rem.id).cut), 30 * 6 + 6 * 34, 1e-3) && near(build(taller, rev.d).sheet.maps[rev.id].h, 40 * cm.s), 'a taller rib shows in both');

// the file, and the exports
part.drawing = P.readDrawing(JSON.parse(JSON.stringify(keep.d)));
const back = P.readPart(JSON.parse(P.toJSON(part))).drawing.views[0];
ok(back.cross === 'revolved' && back.keepLines === true && back.line.length === 2, 'saved and read back');
const bad = (m) => { const x = JSON.parse(JSON.stringify(rem.d)); m(x.views[0]); try { P.readDrawing(x); return false; } catch { return true; } };
ok(bad((q) => { q.cross = 'sideways'; }) && bad((q) => { q.line = [[0, 0]]; }), 'a damaged cross-section is refused');
for (const [name, built, base_] of [['removed', r, make(null)], ['revolved', v, make(null)]]) {
  const none = build(bar(30), base());
  const count = (s) => (s.match(/^LINE$/gm) || []).length;
  const dxf = sheetDxf(built.sheet);
  ok(count(dxf.replace(/\r/g, '').replace(/^ +/gm, '')) > count(sheetDxf(none.sheet).replace(/\r/g, '').replace(/^ +/gm, '')) && sheetSvg(built.sheet).length > sheetSvg(none.sheet).length, name + ' section is in the DXF and SVG');
}
// only the outlines the line reaches: seen from above, a short line takes the bar and a long one the shelf beside it too
const fromTop = (y1) => { const d = base(); const id = DM.addView(d, { type: 'section', of: 'top', line: [[50, -5], [50, y1]], cross: 'removed' }); return area(build(bar(30, true), d).data.views[id].cut); };
ok(near(fromTop(35), 30 * 6 + 6 * 24, 1e-3) && near(fromTop(90), 30 * 6 + 6 * 24 + 20 * 4, 1e-3), 'the short line leaves the shelf out: ' + [fromTop(35), fromTop(90)]);

// ------------------------------------------------ MW.803: stepped and aligned lines
// a plate 100 × 60 × 10 with a hole at (20, 15) and one at (80, 45); `slot` opens it where a stepped line steps
function plate(slot, holes = [[20, 15], [80, 45]]) {
  const part = P.newPart('Plate');
  const add = (make, depth, op, at = 'top') => {
    const sk = S.newSketch(); make(sk); solveSketch(sk);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: at }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth, ...(op ? { op, reverse: true } : {}) });   // a cut runs the other way unless told
  };
  add((sk) => S.addRect(sk, [0, 0], [100, 60]), 10);
  for (const c of holes) add((sk) => S.addCircle(sk, c, 4), 10, 'cut');
  if (slot) add((sk) => S.addRect(sk, [44, 5], [56, 55]), 10, 'cut');
  return part;
}
{
  // drawn on the top view, whose v is the other way round from the sketch plane's y: take the holes' places from the view
  const top = build(plate(false), base()).data.views.top;
  const hv = (u) => { const pts = top.visible.filter((g) => Math.abs((g[0] + g[2]) / 2 - u) < 4.5).flatMap((g) => [g[1], g[3]]).filter((v) => v > top.box.v0 + 1 && v < top.box.v1 - 1); return (Math.min(...pts) + Math.max(...pts)) / 2; };
  const v1 = hv(20), v2 = hv(80);
  ok(near(Math.abs(v2 - v1), 30, 0.05), 'the two holes are 30 apart in the top view: ' + [v1, v2]);
  const stepped = [[-5, v1], [50, v1], [50, v2], [105, v2]];
  const sec = (part, line_, cross, extra = {}) => { const d = base(); const id = DM.addView(d, { type: 'section', of: 'top', line: line_, ...(cross ? { cross } : {}), ...extra }); return { d, id, ...build(part, d) }; };
  const full = sec(plate(false), stepped), cut = sec(plate(false), stepped, 'removed');
  const fv = full.data.views[full.id], cv = cut.data.views[cut.id];
  ok(cv && !cv.visible.length && !cut.data.missing.length, 'stepped, removed: the cut shapes only');
  // the cut at each leg goes across one hole: the 100 long plate less 8 for each hole, 10 thick
  ok(near(area(cv.cut), (100 - 16) * 10, 0.5) && near(area(cv.cut), area(fv.cut), 1e-6), 'the same cut faces as the whole stepped section: ' + [cv && area(cv.cut), area(fv.cut)]);
  const upright = (segs, u) => segs.filter((g) => near(g[0], u, 1e-4) && near(g[2], u, 1e-4)).length;
  ok(upright(cv.cut, 50) === 0 && upright(fv.cut, 50) === 0, 'no line where the two legs meet at the step: ' + upright(cv.cut, 50));
  ok(cut.sheet.texts.filter((t) => t.text === 'C' && t.bold).length === 2, 'with letters at the stepped line');
  const rv = sec(plate(false), stepped, 'revolved');
  ok(rv.data.refused[rv.id] === 'corner' && rv.data.missing.includes(rv.id) && !rv.sheet.maps[rv.id], 'stepped, revolved through solid material: refused');
  // with a slot where it steps, each leg's shape lies on its own leg
  const s = sec(plate(true), stepped, 'revolved'), sv = s.data.views[s.id], pm = s.sheet.maps.top, m = s.sheet.maps[s.id];
  ok(sv && sv.onView.length === 2 && m && near(m.s, pm.s) && !Object.keys(s.data.refused).length, 'stepped, revolved with the step in a slot: two shapes on the view');
  ok(sv && near((sv.onView[0].boxes[0].w[0] + sv.onView[0].boxes[0].w[1]) / 2, sv.onView[0].w, 1e-6) && near((sv.onView[1].boxes[0].w[0] + sv.onView[1].boxes[0].w[1]) / 2, sv.onView[1].w, 1e-6), 'each centred on its leg');
  ok(sv && near(m.y, Math.min(pm.toSheet(0, v1 - 5)[1], pm.toSheet(0, v1 + 5)[1], pm.toSheet(0, v2 - 5)[1], pm.toSheet(0, v2 + 5)[1]), 1e-6) && near(m.h, 40 * pm.s, 1e-6), 'from 5 past one leg to 5 past the other: ' + (m && [m.y, m.h]));
  ok(s.sheet.strokes.length && !s.sheet.texts.some((t) => t.text === 'C' && t.bold), 'no letters');
  // flipped: the shapes mirror but stay on their legs
  const f = sec(plate(true), stepped, 'revolved', { flip: true });
  ok(f.data.views[f.id] && near(area(f.data.views[f.id].cut), area(sv.cut), 1e-3) && near(f.sheet.maps[f.id].y, m.y, 1e-6), 'looked at the other way, in the same place');

  // an angled line: bent at a hole in the middle, out through a second hole at 30 degrees
  const a = Math.PI / 6, mid = [50, 30], far = [50 + 30 * Math.cos(a), 30 + 30 * Math.sin(a)];
  const holes = [[25, 30], mid, far];
  const ap = plate(false, holes);
  const t2 = build(ap, base()).data.views.top;
  // the top view's v for the sketch's y
  const flipV = near(Math.abs(hv(20) - t2.box.v0), 15, 0.05) ? (y) => t2.box.v0 + y : (y) => t2.box.v1 - y;
  const bend = [[-5, flipV(30)], [50, flipV(30)], [50 + 45 * Math.cos(a), flipV(30 + 45 * Math.sin(a))]];
  const aFull = sec(ap, bend), aCut = sec(ap, bend, 'removed'), aRev = sec(ap, bend, 'revolved');
  const av = aCut.data.views[aCut.id];
  ok(av && !av.visible.length && near(area(av.cut), area(aFull.data.views[aFull.id].cut), 1e-6), 'angled, removed: the cut faces of the whole section, the second leg turned: ' + (av && area(av.cut)));
  ok(av && near(av.box.u1 - av.box.u0, 50 + 50 / Math.cos(a), 0.05), 'at true length: 50 along the first leg and the reached outline whole along the second: ' + (av && (av.box.u1 - av.box.u0)));
  const g = aRev.data.views[aRev.id];
  ok(g && g.onView.length === 2 && !aRev.data.refused[aRev.id] && !!aRev.sheet.maps[aRev.id], 'angled, revolved with the bend in a hole: placed');
  if (g) {
    const p1 = g.onView[1];
    ok(near(Math.abs(p1.along[0]), Math.cos(a), 1e-9) && near(Math.abs(p1.along[1]), Math.sin(a), 1e-9), 'the second shape lies along the second leg: ' + p1.along);
    const off = p1.boxes.map((b) => (b.w[0] + b.w[1]) / 2 - p1.w);
    ok(off.every((q) => near(q, 0, 1e-6)), 'and is centred on it: ' + off);
  }
  const solid = sec(plate(false, [[25, 30]]), bend, 'revolved');
  ok(solid.data.refused[solid.id] === 'corner', 'bent in solid material: refused');
  // two deep shapes close to a sharp bend would lie on each other: refused; further from it they are placed
  const square = (x0, x1, h) => [[x0, 0, x1, 0], [x1, 0, x1, h], [x1, h, x0, h], [x0, h, x0, 0]];
  const span = { axis: [1, 0], from: 0, to: 100, ats: [50] }, elbow = [[0, 0], [50, 0], [50 + 40 * Math.cos(1.4), 40 * Math.sin(1.4)]];
  const at = (gap) => X.revolveLegs(elbow, false, span, [square(10, 50 - gap, 40), square(50 + gap, 90, 40)]);
  ok(at(2).problem === 'overlap' && at(25).parts?.length === 2, 'shapes that would lie on each other are refused: ' + [at(2).problem, at(25).problem]);
  // the file, and the exports
  const part2 = plate(true); part2.drawing = P.readDrawing(JSON.parse(JSON.stringify(s.d)));
  const again = P.readPart(JSON.parse(P.toJSON(part2))).drawing.views[0];
  ok(again.cross === 'revolved' && again.line.length === 4, 'a stepped cross-section is saved and read back');
  const lines = (sheet) => (sheetDxf(sheet).replace(/\r/g, '').replace(/^ +/gm, '').match(/^LINE$/gm) || []).length;
  const none = build(plate(false), base());
  ok(lines(cut.sheet) > lines(none.sheet) && lines(s.sheet) > lines(build(plate(true), base()).sheet) && lines(aCut.sheet) > lines(none.sheet) && sheetSvg(aRev.sheet).length > sheetSvg(none.sheet).length, 'in the DXF and SVG');
}

// ------------------------------------------------ MW.803: an aligned line on the exact kernel
{
  const dir = path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current');
  const { default: load } = await import(pathToFileURL(path.join(dir, 'replicad_single.js')).href);
  const oc = await load({ locateFile: (f) => path.join(dir, f), print: () => {}, printErr: () => {} });
  const BD = await pc('brep-draw.js');
  const a = Math.PI / 6, p = plate(false, [[25, 30], [50, 30], [50 + 30 * Math.cos(a), 30 + 30 * Math.sin(a)]]);
  const top = build(p, base()).data.views.top;
  const holeV = top.visible.filter((g) => Math.abs((g[0] + g[2]) / 2 - 25) < 4.5).flatMap((g) => [g[1], g[3]]).filter((v) => v > top.box.v0 + 1 && v < top.box.v1 - 1);
  const at25 = (Math.min(...holeV) + Math.max(...holeV)) / 2, flip = Math.abs(at25 - top.box.v0 - 30) > 1 || Math.abs(top.box.v1 - at25 - 30) > 1 ? null : 30;
  ok(flip === 30, 'the holes are half way up the top view: ' + at25);
  const up = build(p, base()).data.views.top.visible.some((g) => Math.abs(g[1] - (top.box.v0 + 45)) < 4.5 && g[0] > 70) ? 1 : -1;
  const line_ = [[-5, at25], [50, at25], [50 + 45 * Math.cos(a), at25 + up * 45 * Math.sin(a)]];
  for (const cross of ['removed', 'revolved']) {
    const d = base(); const id = DM.addView(d, { type: 'section', of: 'top', line: line_, cross });
    const ex = BD.drawingViews(p, oc, d), ms = build(p, d).data, e = ex.views[id], m = ms.views[id];
    ok(e && m && !ex.missing.length && !e.visible.length && near(area(e.cut), area(m.cut), area(m.cut) * 3e-3) && near(e.box.u1 - e.box.u0, m.box.u1 - m.box.u0, 0.05) && near(e.box.v1 - e.box.v0, m.box.v1 - m.box.v0, 0.05),
      `exact kernel, angled, ${cross}: the mesh kernel's shape (${e && area(e.cut).toFixed(1)} against ${m && area(m.cut).toFixed(1)})`);
    if (cross === 'revolved') ok(e?.onView?.length === 2, 'two legs on the view');
  }
}

console.log(`test-drawing-cross: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
