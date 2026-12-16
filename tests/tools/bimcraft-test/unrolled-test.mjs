/* SPDX-License-Identifier: Apache-2.0 */
/**
 * unrolled-test.mjs: the unrolled elevation (MW.762; dev/unrolled-model.js) on a real model, DOM-free:
 *   node tools/bimcraft-test/unrolled-test.mjs
 * Lengths and places are checked against figures worked by hand (a half circle of 5 m radius is 5000 π = 15707.963 mm long).
 */
import path from 'node:path';
import fs from 'node:fs';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const lib = (p) => JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor', p)).href);
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${lib('manifold-3d/current/manifold.js')}, shortCircuit: true };
  if (spec === 'proj4') return { url: ${lib('proj4/current/proj4.esm.min.js')}, shortCircuit: true };
  if (spec === 'delaunator') return { url: ${lib('delaunator/current/index.js')}, shortCircuit: true };
  if (spec === 'robust-predicates') return { url: ${lib('robust-predicates/current/index.js')}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const imp = (f) => import(path.join(APP, f));
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const own = path.join(APP, 'ifc/api.js');
const WebIFC = await import(fs.existsSync(own) ? own : path.join(ROOT, 'lib/ifc/api.js'));
const { IfcModel } = await imp('ifc-model.js');
const BM = await imp('model-beams.js');
const [N, OPS, { IfcEditor }, { ModelWriter }, U, E, VM, RS] = await Promise.all(['new-model.js', 'model-ops.js', 'ifc-edit.js', 'model-write.js', 'unrolled-model.js', 'elev-edit.js', 'views-model.js', 'res-sheets.js'].map(imp));

let bad = 0, good = 0;
const ok = (c, label, detail = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && detail !== '' ? ' (' + JSON.stringify(detail) + ')' : '')); };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const quiet = (f) => async (...a) => { const l = console.log; console.log = () => {}; try { return await f(...a); } finally { console.log = l; } };

async function building() {
  const text = N.newBuilding({ name: 'Unrolled', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'u.ifc', now: new Date('2026-12-13T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  return new IfcEditor(WebIFC, engine);
}
const writer = (ed) => new ModelWriter(WebIFC, ed.api, ed.mid);

console.log('== station words');
ok(U.stationText(0, 'mm') === '0+000' && U.stationText(1000, 'mm') === '0+001' && U.stationText(15707.963, 'mm') === '0+015.708' && U.stationText(1234000, 'm') === '1+234', 'metric: km + m', [U.stationText(0, 'mm'), U.stationText(15707.963, 'mm')]);
ok(U.stationText(999999.9999, 'mm') === '1+000', 'a rounded figure carries over', U.stationText(999999.9999, 'mm'));
ok(U.stationText(3048, 'ftin') === '0+10' && U.stationText(30480 + 304.8 * 2.5, 'ftin') === '1+02.50', 'imperial: hundreds of feet + feet', [U.stationText(3048, 'ftin'), U.stationText(30480 + 762, 'ftin')]);

console.log('== a half circle of 5 m radius with two windows');
{
  const ed = await building();
  let snap = OPS.snapshotModel(ed);
  const L1 = snap.levels[0];
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [5000, 0], b: [-5000, 0], bulge: 1 }], typeKey: 'ext-2x6', height: 3000, extSide: 'right' }));
  snap = OPS.snapshotModel(ed);
  const w = snap.walls[0];
  ed.modelChange(OPS.placeOpening({ wall: w.guid, typeKey: 'win-fixed', offset: 2000, width: 1200, height: 1100, sill: 900, face: 'left' }));
  ed.modelChange(OPS.placeOpening({ wall: w.guid, typeKey: 'win-fixed', offset: 9000, width: 900, height: 1100, sill: 900, face: 'left' }));
  snap = OPS.snapshotModel(ed);
  let made = null;
  ed.modelChange(U.saveUnrolled({ name: 'Bay', walls: [w.guid], side: 'right', spacing: 1000 }));
  const views = U.readUnrolled(writer(ed));
  made = views[0];
  ok(views.length === 1 && made.id === 'unrolled-1' && made.walls[0] === w.guid && made.spacing === 1000, 'saved in the model and read back', views);
  const g = U.unrolled(made, snap, { units: 'mm' });
  ok(g.ok && near(g.length, 5000 * Math.PI, 0.01), 'length 15.708 m', g.length);
  const ws = g.openings.slice().sort((a, b) => a.x0 - b.x0);
  ok(ws.length === 2 && near(ws[0].x0, 2000) && near(ws[0].x1 - ws[0].x0, 1200) && near(ws[1].x0, 9000) && near(ws[1].x1 - ws[1].x0, 900), 'windows at their arc place and true width', ws.map((o) => [o.x0, o.x1]));
  ok(near(ws[0].y0, 900) && near(ws[0].y1, 2000), 'sill and head', [ws[0].y0, ws[0].y1]);
  ok(g.corners.length === 0 && g.stations.length === 17 && g.stations[1].text === '0+001' && g.stations.at(-1).text === '0+015.708', 'a station every metre and the end', g.stations.map((s) => s.text));
  const left = U.unrolled({ ...made, side: 'left' }, snap, { units: 'mm' });
  const lw = left.openings.slice().sort((a, b) => a.x0 - b.x0);
  ok(near(lw[1].x1, left.length - 2000) && near(lw[1].x1 - lw[1].x0, 1200), 'seen from the left it is mirrored', lw.map((o) => [o.x0, o.x1]));
  const rev = U.unrolled({ ...made, reverse: true }, snap, { units: 'mm' });
  ok(near(Math.min(...rev.openings.map((o) => o.x0)), rev.length - 9900), 'started at the other end', rev.openings.map((o) => o.x0));
  // tags and niches
  ok(g.openings.every((o) => o.mark), 'doors and windows carry their marks', g.openings.map((o) => o.mark));
  const niche = { wall: w.id, face: 'right', offset: 6000, width: 600, height: 800, sill: 1000 };
  const nsnap = { ...snap, niches: [niche, { ...niche, face: 'left', offset: 7000 }] };
  const seen = U.unrolled(made, nsnap, { units: 'mm' }).niches, other = U.unrolled({ ...made, side: 'left' }, nsnap, { units: 'mm' }).niches;
  ok(seen.length === 1 && near(seen[0].x0, 6000) && near(seen[0].x1, 6600) && other.length === 1 && near(other[0].x1, g.length - 7000), 'a niche shows on the face looked at only', [seen, other]);
  // move a window: the view follows
  const first = snap.openings.find((o) => near(o.offset, 2000));
  ed.modelChange(OPS.changeOpening(first.guid, { offset: 3500 }));
  snap = OPS.snapshotModel(ed);
  ok(U.unrolled(made, snap, { units: 'mm' }).openings.some((o) => near(o.x0, 3500) && near(o.x1, 4700)), 'a window moved in the plan moves in the view');
  // a dimension and a note are kept for the view
  ed.modelChange(E.addViewDim({ view: 'unrolled:unrolled-1', a: [4700, 900], b: [9000, 900] }));
  const dims = E.readViewDims(writer(ed), 'unrolled:unrolled-1');
  ok(dims.length === 1 && near(dims[0].len, 4300), 'a dimension between the windows reads the distance along the wall', dims);
  // on a sheet
  ed.modelChange(VM.saveSheet({ number: 'A-501', title: 'Bay', paper: 'a3', views: [{ kind: 'unrolled', ref: 'unrolled-1', x: 210, y: 150, ratio: 50 }] }));
  const sheet = VM.readSheets(writer(ed))[0];
  ok(sheet.views.length === 1 && sheet.views[0].kind === 'unrolled' && VM.placedViewTarget(sheet, 0).key === 'unrolled:unrolled-1', 'the sheet keeps the view', sheet.views);
  const view = U.unrolledSheetView(U.unrolled(made, snap, { units: 'mm' }), { own: dims.map((d) => ({ t: 'dim', a: d.a, b: d.b, off: d.off, text: '4300' })) });
  const made2 = RS.composeSheet(sheet, { plans: [], elevations: [], sections: [], schedules: [], unrolled: [{ ref: 'unrolled-1', title: 'Bay', view }] }, { paper: 'a3', units: 'mm' });
  const words = made2.items.filter((i) => i.t === 'text').map((i) => i.s);
  ok(!made2.missing.length && words.includes('0+001') && words.includes('0+015.708') && words.includes('4300'), 'drawn on the sheet with its stations and dimension', words);
  ok(RS.setPdf([made2], { paper: 'a3', title: 'Bay' }).length > 1000, 'and saved as PDF');
  // save the file and read it again
  const engine2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine2.load(b))(ed.save ? ed.save() : ed.api.SaveModel(ed.mid));
  const again = U.readUnrolled(new ModelWriter(WebIFC, engine2.api, engine2.modelID));
  ok(again.length === 1 && again[0].name === 'Bay' && again[0].walls[0] === w.guid, 'save and reload keeps the view', again);
  ed.modelChange(U.deleteUnrolled('unrolled-1'));
  ok(!U.readUnrolled(writer(ed)).length && !VM.readSheets(writer(ed))[0].views.length, 'deleted, and off the sheet');
  ed.modelChange(U.saveUnrolled({ name: 'Again', walls: [w.guid] }));
  ok(U.readUnrolled(writer(ed))[0].id === 'unrolled-2', 'a number is not used twice');
}

console.log('== an L of two walls, and a drawn path');
{
  const ed = await building();
  let snap = OPS.snapshotModel(ed);
  const L1 = snap.levels[0];
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }], typeKey: 'ext-2x6', height: 3000, extSide: 'right' }));
  snap = OPS.snapshotModel(ed);
  const [a, b] = snap.walls;
  const run = U.chainRun([b, a]);
  ok(run && run.length === 2, 'the two walls make one run', run?.length);
  const g = U.unrolled(U.cleanUnrolled({ walls: [a.guid, b.guid], spacing: 1000 }), snap, { units: 'mm' });
  ok(g.ok && near(g.length, a.len + b.len) && near(g.length, 10000, 1), 'the length is the sum', [g.length, a.len, b.len]);
  ok(g.corners.length === 1 && near(g.corners[0], a.len) && g.stations.some((s) => s.main && s.text === U.stationText(a.len, 'mm')), 'the corner is at its station', [g.corners, a.len]);
  ok(U.chainRun([a, { ...b, a: [9000, 0], b: [9000, 4000] }]) === null, 'walls apart are not a run');
  const gone = U.unrolled(U.cleanUnrolled({ walls: [a.guid, '0000000000000000000000'] }), snap);
  ok(!gone.ok && !gone.walls.length, 'a wall gone: nothing is drawn, no fault');
  // a path drawn over the same walls, and one with an arc
  ed.modelChange(OPS.placeOpening({ wall: a.guid, typeKey: 'win-fixed', offset: 1000, width: 1200, height: 1100, sill: 900, face: 'left' }));
  snap = OPS.snapshotModel(ed);
  const p = U.unrolled(U.cleanUnrolled({ pts: [[0, 0, 0], [6000, 0, 0], [6000, 4000, 0]], level: L1.guid, side: 'right', depth: 1000 }), snap, { units: 'mm' });
  ok(p.ok && near(p.length, 10000, 0.01) && p.walls.length >= 2 && p.openings.length === 1 && near(p.openings[0].x0, 1000, 1) && near(p.openings[0].x1, 2200, 1), 'a drawn path takes the walls along it', [p.length, p.walls.map((w) => [w.x0, w.x1]), p.openings.map((o) => [o.x0, o.x1])]);
  const off = U.unrolled(U.cleanUnrolled({ pts: [[0, 3000, 0], [3000, 3000, 0]], level: L1.guid, depth: 1000 }), snap);
  ok(off.ok && !off.walls.length, 'walls beyond the depth are left out', off.walls.length);
  const arc = U.unrolled(U.cleanUnrolled({ pts: [[5000, 0, 1], [-5000, 0, 0]], level: L1.guid }), snap);
  ok(near(arc.length, 5000 * Math.PI, 0.01), 'a drawn arc is measured along the arc', arc.length);
}

console.log('== cut along the middle (MW.870)');
{
  const CUT = await imp('unrolled-cut.js');
  const ed = await building();
  let snap = OPS.snapshotModel(ed);
  const L1 = snap.levels[0];
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [5000, 0], b: [-5000, 0], bulge: 1 }], typeKey: 'ext-2x6', height: 3000, extSide: 'right' }));
  snap = OPS.snapshotModel(ed);
  const w = snap.walls[0];
  ed.modelChange(OPS.placeOpening({ wall: w.guid, typeKey: 'win-fixed', offset: 2000, width: 1200, height: 1100, sill: 900, face: 'left' }));
  snap = OPS.snapshotModel(ed);
  const view = U.cleanUnrolled({ walls: [w.guid], spacing: 1000, cut: true });
  ok(view.cut === true, 'the cut field is kept');
  ok(U.cleanUnrolled({ walls: [w.guid] }).cut === undefined && U.cleanUnrolled({ walls: [w.guid], cut: 'x' }).cut === undefined, 'no cut field unless true');
  const face = U.unrolled(U.cleanUnrolled({ walls: [w.guid], spacing: 1000 }), snap, { units: 'mm' });
  const inp = CUT.cutInput(writer(ed));
  const g = U.unrolled(view, snap, { units: 'mm', cut: inp });
  ok(g.ok && near(g.length, 5000 * Math.PI, 10) && g.stations.length === 17, 'cut: 15.708 m, a station every metre', [g.length, g.stations.length]);
  const wc = (g.cuts || []).find((c) => c.cls === 'IfcWall');
  ok(!!wc && wc.layers.some((l) => l.hatch.length), 'the wall is cut and hatched', wc && wc.layers.length);
  const xs = wc ? wc.loops.flat() : [];
  ok(xs.length && near(Math.min(...xs.map((p) => p[0])), 0, 1) && near(Math.max(...xs.map((p) => p[0])), 5000 * Math.PI, 5), 'the cut spans the whole length', xs.length);
  ok(xs.length && near(Math.min(...xs.map((p) => p[1])), 0, 1) && near(Math.max(...xs.map((p) => p[1])), 3000, 1), 'base to top', xs.length);
  const inGap = (wc ? wc.layers.flatMap((l) => l.polys) : []).filter((pl) => { const cx = pl.reduce((s, p) => s + p[0], 0) / pl.length, cy = pl.reduce((s, p) => s + p[1], 0) / pl.length; return cx > 2010 && cx < 3190 && cy > 910 && cy < 1990; });
  ok(inGap.length === 0, 'the window is a gap', inGap.length);
  const gap = g.openings.find((o) => near(o.x0, 2000, 2));
  ok(gap && near(gap.x1 - gap.x0, 1200, 2) && near(gap.y0, 900) && near(gap.y1, 2000), 'gap record: place, sill and head', gap);
  const again = U.unrolled(U.cleanUnrolled({ walls: [w.guid], spacing: 1000 }), snap, { units: 'mm', cut: inp });
  ok(!again.cuts && JSON.stringify(again) === JSON.stringify(face), 'a view without cut is unchanged');
  ed.modelChange(OPS.placeFloor({ storey: L1.guid, seed: [0, 2000], mode: 'room', kind: 'wood', loop: { poly: [[-6000, -1000], [6000, -1000], [6000, 6000], [-6000, 6000]] } }));
  ed.modelChange(BM.placeBeams({ storey: L1.guid, segs: [{ a: [0, 4000], b: [0, 6000], bulge: 0 }], width: 300, depth: 500 }));
  snap = OPS.snapshotModel(ed);
  const inp2 = CUT.cutInput(writer(ed));
  const g2 = U.unrolled(view, snap, { units: 'mm', cut: inp2 });
  const classes = (g2.cuts || []).map((c) => c.cls);
  ok(classes.includes('IfcSlab') && classes.includes('IfcBeam'), 'a floor and a beam are cut', classes);
  const bc = (g2.cuts || []).find((c) => c.cls === 'IfcBeam');
  if (bc) {
    const bx = bc.loops.flat().map((p) => p[0]), by = bc.loops.flat().map((p) => p[1]);
    ok(near((Math.min(...bx) + Math.max(...bx)) / 2, 2500 * Math.PI, 6) && near(Math.max(...bx) - Math.min(...bx), 300, 6), 'the beam is at its station, its width', [Math.min(...bx), Math.max(...bx)]);
    ok(near(Math.max(...by) - Math.min(...by), 500, 2), 'the beam is as deep as it is', [Math.min(...by), Math.max(...by)]);
  } else ok(false, 'beam cut missing');
  const fc = (g2.cuts || []).find((c) => c.cls === 'IfcSlab');
  if (fc) { const fx = fc.loops.flat().map((p) => p[0]); ok(near(Math.min(...fx), 0, 2) && near(Math.max(...fx), 5000 * Math.PI, 20), 'the floor runs the whole length', [Math.min(...fx), Math.max(...fx)]); } else ok(false, 'floor cut missing');
  const bm = BM.readBeams(writer(ed))[0];
  const bv = U.cleanUnrolled({ beam: bm.guid, pts: [[bm.a[0], bm.a[1], 0], [bm.b[0], bm.b[1], 0]], level: L1.guid });
  ok(bv.cut === true && bv.beam === bm.guid, 'a beam as the path is always cut', bv);
  const gb = U.unrolled(bv, snap, { units: 'mm', cut: inp2 });
  ok(gb.ok && near(gb.length, 2000, 2) && (gb.cuts || []).some((c) => c.cls === 'IfcBeam'), 'cut along the beam', [gb.ok, gb.length]);
  ed.modelChange(U.saveUnrolled({ name: 'Cut', walls: [w.guid], cut: true }));
  ok(U.readUnrolled(writer(ed)).some((v) => v.cut === true), 'saved in the model with the cut field');
}
console.log(`\n${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
