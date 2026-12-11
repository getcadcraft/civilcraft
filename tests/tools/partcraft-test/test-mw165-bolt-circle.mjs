#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw165-bolt-circle.mjs: bolt circles and center line settings on PartCraft drawings (MW.165), on the shipped mesh
 * kernel. Ring finding, the mark and its dimension, following the part, the settings, the PDF and DWG pens.
 *   node tools/partcraft-test/test-mw165-bolt-circle.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const [K, P, S, D, DD, AU, A, F, BC, DWG, I18N] = await Promise.all(['kernel.js', 'part.js', 'sketch.js', 'drawing.js', 'drawing-dims.js', 'drawing-dim-auto.js', 'drawing-anchors.js', 'drawing-follow.js', 'drawing-bolt-circle.js', 'drawing-dwg.js', 'i18n.js'].map((f) => import(DEV + f)));
const { solveSketch } = await import(DEV + 'solver.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol = 1e-4) => Math.abs(a - b) <= tol;

// ------------------------------------------------ ring finding
const hole = (x, y, r = 4, w = 0) => ({ uv: [x, y], r, w });
const onRing = (R, degs, r = 4, c = [10, -5]) => degs.map((a) => hole(c[0] + R * Math.cos(a * Math.PI / 180), c[1] + R * Math.sin(a * Math.PI / 180), r));
let rings = BC.findRings(onRing(30, [0, 60, 120, 180, 240, 300]));
ok(rings.length === 1 && rings[0].holes.length === 6 && near(rings[0].r, 30, 1e-9) && near(rings[0].c[0], 10, 1e-9), 'six on a 60 circle are one ring');
rings = BC.findRings(onRing(30, [0, 17, 95, 200, 333]));
ok(rings.length === 1 && rings[0].holes.length === 5, 'uneven spacing is still a ring');
rings = BC.findRings([...onRing(30, [0, 90, 180, 270], 4), ...onRing(45, [45, 135, 225, 315], 6)]);
ok(rings.length === 2 && rings.every((q) => q.holes.length === 4) && near(rings.reduce((s, q) => s + q.r, 0), 75, 1e-9), 'two rings of different hole sizes on one center');
ok(BC.findRings(onRing(30, [0, 180])).length === 0, 'two holes are never a ring');
rings = BC.findRings([hole(0, 0), hole(40, 0), hole(40, 40), hole(0, 40)]);
ok(rings.length === 1 && rings[0].holes.length === 4 && near(rings[0].r, Math.SQRT2 * 20, 1e-9), 'a four-hole square is a ring');
const six = onRing(30, [0, 60, 120, 180, 240, 300]);
six[2] = onRing(30.1, [120])[0];
rings = BC.findRings(six);
ok(rings.length === 1 && rings[0].holes.length === 5 && !rings[0].holes.includes(six[2]), 'a hole off by 0.1 mm is left out');
ok(BC.findRings([hole(0, 0), hole(10, 0), hole(20, 0)]).length === 0, 'a straight row is no ring');
ok(BC.findRings([hole(0, 0), hole(10, 0.001), hole(20, 0)]).length === 0, 'nor is a row that is almost straight');
ok(BC.findRings([...onRing(30, [0, 120]), hole(10, 25, 4, 5)]).length === 0, 'holes on another plane are not of the ring');
ok(BC.findRings(onRing(30, [0, 120], 4).concat(onRing(30, [240], 5))).length === 0, 'another size is not of the ring');

// ------------------------------------------------ a Ø90 disk, 10 thick: a Ø20 hole in the middle, six Ø8 holes on a Ø60 circle
function plate(R = 30) {
  const part = P.newPart('Round plate');
  const sk = S.newSketch(); S.addCircle(sk, [0, 0], 45);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
  const mid = S.newSketch(); S.addPoint(mid, 0, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: mid });
  P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 20, through: true });
  const hs = S.newSketch(), p = S.addPoint(hs, R + 1, 1);
  S.addConstraint(hs, 'hdistance', ['O', p], R); S.addConstraint(hs, 'vdistance', ['O', p], 0);
  solveSketch(hs);
  const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: hs });
  const h = P.addFeature(part, 'hole', { sketch: s3.id, kind: 'simple', d: 8, through: true });
  const pat = P.addFeature(part, 'cpattern', { seeds: [h.id], axis: { kind: 'world', axis: 'y' }, count: 6, angle: 360 });
  return { part, ids: { holeSketch: s3.id, hole: h.id, pattern: pat.id } };
}
const date = new Date('2026-12-07T00:00:00Z');
const build = (part, drawing) => {
  const regen = K.regenerate(part, M);
  const data = D.meshViews(regen.mesh, { M, drawing });
  const model = DD.dimModel(part, regen, D.partHoles(part, regen));
  const sheet = D.composeSheet(data, { name: 'T', date, drawing, model });
  return { regen, data, model, sheet, maps: sheet.maps };
};
const fresh = (more = {}) => ({ section: null, detail: null, notes: [], sheet: 'a2', scale: 1, ...more });

const { part, ids } = plate();
let drawing = fresh();
let b = build(part, drawing);
ok([...b.regen.results.values()].every((r) => r.status === 'ok'), 'the plate builds');
const found = AU.ringsIn(b.model, b.maps.top);
ok(found.length === 1 && found[0].holes.length === 6 && near(found[0].r, 30, 1e-6), 'the top view has one ring of six, Ø' + (found[0]?.r * 2));
const old = AU.autoMarks(JSON.parse(JSON.stringify(drawing)), b.maps, b.model, 'top');
const oldD = JSON.parse(JSON.stringify(drawing)); AU.autoMarks(oldD, b.maps, b.model, 'top');
ok(oldD.marks.every((m) => m.kind !== 'boltCircle') && oldD.marks.filter((m) => m.kind === 'center').length === 7, 'a drawing made before: separate marks, ' + old.added.length);
const newD = fresh({ rings: true }); AU.autoMarks(newD, b.maps, b.model, 'top');
ok(newD.marks.filter((m) => m.kind === 'boltCircle').length === 1 && newD.marks.filter((m) => m.kind === 'center').length === 1, 'a new drawing: one bolt circle and the middle\'s own mark ' + JSON.stringify(newD.marks.map((m) => m.kind)));
ok(AU.autoMarks(newD, b.maps, b.model, 'top').added.length === 0, 'a second run adds nothing');

// ------------------------------------------------ the mark, the dimension, following the part
const ref = AU.ringAnchor(found[0]);
drawing = fresh();
DD.addMark(drawing, { view: 'top', kind: 'boltCircle', refs: [ref] });
const dim = DD.addDim(drawing, { view: 'top', type: 'diameter', refs: [ref], off: [45, 40] });
b = build(part, drawing);
const item = () => b.sheet.dims.find((q) => q.id === dim);
ok(item().text === 'Ø60' && !item().lost, 'the diameter dimension on the bolt circle reads ' + item().text);
const roundPen = b.sheet.strokes.find((s) => s.run);
ok(roundPen && roundPen.dash.join() === '8,1.5,1.5,1.5' && roundPen.width === 0.18 && roundPen.segs.length >= 72, 'the circle is one running chain line');
const C = b.maps.top.toSheet(0, 0);
ok(roundPen.segs.every((g) => near(Math.hypot(g[0] - C[0], g[1] - C[1]), 30, 1e-6)), 'and is Ø60 on the 1:1 sheet');
ok(b.sheet.marks[0].segs.length === roundPen.segs.length + 6 + 2, 'six radial marks and a cross');
ok(b.sheet.marks[0].segs.slice(-8, -2).every((g) => near(Math.hypot(g[2] - g[0], g[3] - g[1]), 2 * (4 + 2), 1e-6)), 'each radial mark runs 2 mm past its hole');
const pdf = (await D.toPdf(b.sheet)).bytes;
ok(pdf.length > 500, 'the sheet writes a PDF');
const dwg = DWG.sheetDwgModel(b.sheet);
const chain = dwg.blocks[0].entities.filter((e) => e.layer === 'PC-CHAIN');
ok(chain.some((e) => e.type === 'LWPOLYLINE' && e.plinegen) && chain.every((e) => e.linetype === 'ByLayer'), 'DWG: on PC-CHAIN with its pattern, the circle a polyline');

const SVG = await import(DEV + 'drawing-svg.js'), DXF = await import(DEV + 'drawing-dxf.js');
const dashedPaths = SVG.sheetSvg(b.sheet).match(/<path[^>]*stroke-dasharray="8 1.5 1.5 1.5"[^>]*>/g) || [];
ok(dashedPaths.some((p) => (p.match(/L/g) || []).length >= 72 && (p.match(/M/g) || []).length === 1), 'SVG: the circle is one path, so its dashes run on');
const dxfText = DXF.sheetDxf(b.sheet);
ok(/LWPOLYLINE/.test(dxfText) && /PC-CHAIN/.test(dxfText), 'DXF: the circle on PC-CHAIN');

// the file
const saved = plate().part;
saved.drawing = P.readDrawing(drawing);
const text = P.toJSON(saved), again = P.readPart(text);
ok(JSON.parse(text).version === 18 && again.drawing.marks[0].kind === 'boltCircle' && again.drawing.marks[0].refs[0].holes.length === 6 && again.drawing.dims[0].refs[0].k === 'ring', 'saved and read again, file version ' + JSON.parse(text).version);

// the circle grows to 70
const wide = plate(35).part;
b = build(wide, drawing);
ok(item().text === 'Ø70' && !item().lost && !b.sheet.marks[0].lost, 'the holes on a 70 circle: the mark and the dimension follow, ' + item().text);
// one hole skipped
const less = plate().part;
P.featureById(less, ids.pattern).skip = [2];
b = build(less, drawing);
ok(K.regenerate(less, M).mesh && b.sheet.marks[0].lost && item().lost && item().text === 'Ø60 (?)', 'a hole gone: the mark is kept and flagged, the figure reads ' + item().text);
ok(F.checkDrawing({ drawing, data: b.data, model: b.model, sheets: [b.sheet] }).some((q) => q.kind === 'mark_lost'), 'Check drawing lists it');

// ------------------------------------------------ settings
b = build(part, drawing);
const plain = JSON.stringify(b.sheet.strokes);
ok(!('centers' in P.readDrawing(drawing)) && !('rings' in P.readDrawing(drawing)), 'defaults write nothing');
ok(JSON.stringify(build(part, { ...drawing, centers: {} }).sheet.strokes) === plain, 'empty settings change no line');
const marksOnly = fresh(); AU.autoMarks(marksOnly, b.maps, b.model);
const before = build(part, marksOnly).sheet;
const lens = (sheet) => sheet.marks.map((m) => m.segs.map((g) => Math.hypot(g[2] - g[0], g[3] - g[1])));
ok(!before.strokes.some((s) => s.run || s.center), 'a drawing with no bolt circle has the pens it had');
// the lines a drawing made before this build had, written out here as they were: nothing else may come out
const asBefore = marksOnly.marks.map((mk) => {
  const map = before.maps[mk.view], a = DD.resolveRefs(mk, b.model, map, b.data).refs[0] || mk.refs[0];
  if (mk.kind === 'center') {
    const c = map.toSheet(...map.project(a.o)), m = a.r * map.s + 2;
    return [[c[0] - m, c[1], c[0] + m, c[1]], [c[0], c[1] - m, c[0], c[1] + m]];
  }
  const [p, r] = a.ends.map((e) => map.toSheet(...map.project(e))), l = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1, u = [(r[0] - p[0]) / l, (r[1] - p[1]) / l];
  return [[p[0] - u[0] * 3, p[1] - u[1] * 3, r[0] + u[0] * 3, r[1] + u[1] * 3]];
});
ok(JSON.stringify(before.marks.map((m) => m.segs)) === JSON.stringify(asBefore), 'a drawing with no settings has the old display list, line for line');
// the fixed sizes drawings always had
const top = before.marks.find((m) => m.view === 'top');
ok(near(Math.max(...top.segs.map((g) => Math.abs(g[2] - g[0]))), 2 * (45 + 2), 1e-3), 'a center mark runs 2 mm past its circle as before');
const five = build(part, { ...marksOnly, centers: { past: 5 } }).sheet;
const grown = lens(five).flatMap((l, i) => l.map((v, k) => v - lens(before)[i][k]));
const kinds = marksOnly.marks.map((m) => m.kind);
ok(five.marks.every((m, i) => lens(five)[i].every((v, k) => near(v - lens(before)[i][k], kinds[i] === 'center' ? 6 : 4, 1e-6))) && grown.length > 4, 'Past the edge 5: every mark and line runs further');
const own = JSON.parse(JSON.stringify(marksOnly)); own.centers = { past: 5 }; own.marks[0].past = 0;
ok(near(lens(build(part, own).sheet)[0][0], lens(before)[0][0] - (kinds[0] === 'center' ? 4 : 6), 1e-6) && P.readDrawing(own).marks[0].past === 0, 'one mark overrides it');
const dashed = build(part, { ...drawing, centers: { pattern: [12, 2, 2, 2], cross: 4 } }).sheet;
const pens = dashed.strokes.filter((s) => s.run || s.center);
ok(pens.length === 2 && pens.every((s) => s.dash.join() === '12,2,2,2'), 'the pattern is the drawing\'s own');
const model2 = DWG.sheetDwgModel(dashed);
const used = model2.blocks[0].entities.filter((e) => e.layer === 'PC-CHAIN');
const layer = model2.tables.layers.find((l) => l.name === 'PC-CHAIN');
const typeOf = (e) => model2.tables.linetypes.find((l) => l.name === (e.linetype === 'ByLayer' ? layer.linetype : e.linetype));
ok(used.length && used.every((e) => typeOf(e).patternLength === 18), 'and the DWG has it, on PC-CHAIN');
ok(/PC_C(HAIN|ENTER)/.test(DXF.sheetDxf(dashed)) && SVG.sheetSvg(dashed).includes('stroke-dasharray="12 2 2 2"'), 'and the DXF and the SVG');
ok(JSON.stringify(P.readDrawing({ ...drawing, centers: { past: -1, cross: 'x', pattern: [1, 2] } }).centers) === undefined, 'settings that are not right are dropped');
let bad = false; try { P.readDrawing({ ...fresh(), marks: [{ id: 'c1', view: 'top', kind: 'boltCircle', refs: [ref.holes[0]] }] }); } catch { bad = true; }
ok(bad, 'a bolt circle that holds one circle is refused');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
