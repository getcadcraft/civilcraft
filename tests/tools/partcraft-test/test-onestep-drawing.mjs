#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-onestep-drawing.mjs — 0.14 MW.252 Drawing in one step (drawing-onestep.js), on the shipped mesh kernel: the sheet and
 * scale for a small, a large and a long part; what is placed on a plate with four holes and a pocket; a new sheet that leaves
 * the first alone. test-ors4-draw-dims.mjs covers the commands it runs.   node tools/partcraft-test/test-onestep-drawing.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } if (process.argv.includes('--verbose') && c) console.log('  ok ' + m); };

const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js');
const DD = await import(DEV + 'drawing-dims.js'), G = await import(DEV + 'gdt.js'), OS = await import(DEV + 'drawing-onestep.js');
const { solveSketch } = await import(DEV + 'solver.js');
const I18N = await import(DEV + 'i18n.js');
try { I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) }); } catch { /* optional */ }
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const idOf = (x) => (typeof x === 'object' ? x.id : x);

/** A W x H x T plate from dimensioned sketches, four holes (one Hole feature) and a blind pocket. */
function plate(W, H, T, { holes = true } = {}) {
  const part = P.newPart('Plate'), a = S.newSketch(), r = S.addRect(a, [0, 0], [W, H]);
  const [bottom, right] = r.lines;
  const o = a.entities.find((e) => e.id === a.entities.find((q) => q.id === bottom).p1);
  S.addConstraint(a, 'coincident', [o.id, 'O']); S.addConstraint(a, 'distance', [bottom]); S.addConstraint(a, 'distance', [right]);
  solveSketch(a);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: T });
  if (holes) {
    const b = S.newSketch(), m = H * 0.15;
    const pts = [[m, m], [W - m, m], [m, H - m], [W - m, H - m]].map((p) => idOf(S.addPoint(b, p[0], p[1])));
    S.addConstraint(b, 'hdistance', ['O', pts[0]]); S.addConstraint(b, 'vdistance', ['O', pts[0]]);
    S.addConstraint(b, 'hdistance', [pts[0], pts[1]]); S.addConstraint(b, 'vdistance', [pts[0], pts[2]]);
    solveSketch(b);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, d: H * 0.1, through: true });
    const c = S.newSketch(), q = S.addRect(c, [W * 0.35, H * 0.3], [W * 0.65, H * 0.7]);
    S.addConstraint(c, 'distance', [q.lines[0]]); S.addConstraint(c, 'distance', [q.lines[1]]);
    solveSketch(c);
    const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: c });
    P.addFeature(part, 'extrude', { sketch: s3.id, depth: T / 2, op: 'cut' });
  }
  return part;
}

function run(part, base = null, opts = {}) {
  const regen = K.regenerate(part, M);
  const plan = OS.prepare(base);
  const data = D.meshViews(regen.mesh, { M, drawing: plan.drawing });
  const model = DD.dimModel(part, regen, D.partHoles(part, regen));
  const compose = (d, sheetId) => D.composeSheet(data, { name: part.name, date: new Date('2026-12-07T00:00:00Z'), drawing: d, annotate: G.annotationGeometry, holes: D.partHoles(part, regen), model, sheetId });
  const out = OS.fill(plan, data, model, { compose, ...opts });
  const sheets = D.composeSheets(data, { name: part.name, drawing: out.drawing, annotate: G.annotationGeometry, model });
  return { ...out, sheets, regen };
}

const main = plate(120, 80, 12);
const a = run(main);
ok([...a.regen.results.values()].every((r) => r.status === 'ok'), 'the plate builds: ' + [...a.regen.results.values()].map((r) => r.message || '').join(''));
const R = a.report;
console.log('  plate', JSON.stringify(R));
ok(!R.added && R.sheet === 's1' && D.SCALES.includes(R.scale), 'a part with no drawing gets sheet 1 at a standard scale');
ok(R.views.join() === 'front,top,right,iso' && !a.sheets[0].omitted.length, 'front, top, right and pictorial views are on the sheet');
ok(R.dimensions >= 7, 'the sketch and feature dimensions are placed: ' + R.dimensions);
ok(R.callouts === 1, 'one callout for the four holes');
ok(a.sheets[0].dims.some((q) => /^4\s?×/.test(q.text)), 'the callout says 4×: ' + a.sheets[0].dims.map((q) => q.text).join(' | '));
ok(R.marks >= 4, 'center marks: ' + R.marks);
ok(a.drawing.noOverall === true, 'the part gives all three overall sizes, so the sheet does not repeat them');
const bare = plate(100, 60, 10); bare.features[0].sketch.constraints = bare.features[0].sketch.constraints.filter((c) => c.type !== 'distance');
ok(!run(bare).drawing.noOverall, 'a part that does not dimension its outline keeps the overall dimensions');
ok(R.clashes === 0 && OS.clashes(a.sheets[0], false) === 0, 'no figure lies on another, on a view, on the title block or off the paper: ' + R.clashes);
ok(a.drawing.dims.length === R.dimensions + R.callouts && a.drawing.marks.length === R.marks, 'the drawing holds what the report counts');
ok(new Set([...a.drawing.dims, ...a.drawing.marks].map((q) => q.id)).size === a.drawing.dims.length + a.drawing.marks.length, 'ids are not used twice');
ok(JSON.stringify(P.readPart(P.toJSON(Object.assign(main, { drawing: a.drawing }))).drawing.layout) === JSON.stringify(a.drawing.layout), 'the drawing survives save and open');

const before = JSON.stringify(a.drawing);
const b = run(main, a.drawing);
console.log('  second', JSON.stringify(b.report));
ok(JSON.stringify(a.drawing) === before, 'the drawing given is not changed');
ok(b.report.added && b.drawing.sheets.length === 1 && b.report.sheet === b.drawing.sheets[0].id, 'a part with a drawing gets one more sheet');
ok(b.report.dimensions === R.dimensions && b.report.callouts === 1 && b.report.marks === R.marks, 'the new sheet is a whole drawing of its own');
ok(JSON.stringify(b.drawing.dims.slice(0, a.drawing.dims.length)) === JSON.stringify(a.drawing.dims), 'sheet 1 keeps its dimensions as they were');
ok(b.sheets.length === 2 && b.sheets[0].dims.length === a.sheets[0].dims.length && b.sheets[1].dims.length === a.sheets[0].dims.length, 'both sheets compose with their own figures: ' + b.sheets.map((s) => s.dims.length).join('/'));
ok(new Set([...b.drawing.dims, ...b.drawing.marks, ...b.drawing.views].map((q) => q.id)).size === b.drawing.dims.length + b.drawing.marks.length + b.drawing.views.length, 'ids stay unique over both sheets');

for (const [name, dims, want] of [['small', [12, 8, 2], (r) => r.size === 'a4' && r.scale >= 2], ['large', [1500, 900, 40], (r) => r.scale <= 1 / 5 && ['a3', 'a2'].includes(r.size)], ['long', [900, 30, 10], (r) => r.scale <= 1 / 2]]) {
  const r = run(plate(...dims)).report;
  console.log('  ' + name, JSON.stringify({ size: r.size, scale: r.scale, dims: r.dimensions, callouts: r.callouts, marks: r.marks, clashes: r.clashes, omitted: r.omitted, unplaced: r.unplaced.length }));
  ok(D.SCALES.includes(r.scale) && want(r), name + ' part: ' + r.size + ' at ' + D.scaleLabel(r.scale));
}
const fixed = run(plate(120, 80, 12), null, { size: 'a2', scale: 2, views: ['front', 'top'] });
ok(fixed.report.size === 'a2' && fixed.report.scale === 2 && fixed.report.views.join() === 'front,top' && Object.keys(fixed.sheets[0].maps).sort().join() === 'front,top', 'a size, a scale and views can be given');
let said = '';
try { run(main, null, { scale: 0.3 }); } catch (e) { said = e.message; }
ok(/standard scale/.test(said), 'an odd scale is refused');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
