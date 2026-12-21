#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * floor-adopt-test.mjs — MW.1097: imported flat floors made editable (dev/floor-adopt.js). DOM-free:
 *   nice -n 10 timeout 120 node tools/bimcraft-test/floor-adopt-test.mjs
 * Our own file only (floor-adopt-fixture.mjs): not tried on files of other programs.
 */
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { floorFixture, GUID } from './floor-adopt-fixture.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  const m = { 'manifold-3d': 'manifold-3d/current/manifold.js', proj4: 'proj4/current/proj4.esm.min.js', delaunator: 'delaunator/current/index.js', 'robust-predicates': 'robust-predicates/current/index.js' };
  if (m[spec]) return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/')).href)} + m[spec], shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js');
const { IfcEditor } = await imp('ifc-edit.js');
const { ModelWriter } = await imp('model-write.js');
const { productTriangles } = await imp('ifc-util.js');
const F = await imp('floor-adopt.js'), FL = await imp('model-floors.js'), MW = await imp('model-walls.js'), EDIT = await imp('model-floor-edit.js');
const { receipt } = await imp('open-receipt.js');
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; console.error = e; } };

let bad = 0;
const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const load = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };

/** Solid volume (mm3) and bounds of an element, from the triangles the viewer would draw. */
function measure(ed, no) {
  const w = new ModelWriter(WebIFC, ed.api, ed.mid), t = productTriangles(ed.api, ed.mid, w.productByGuid(GUID(no)), w.unitMm), P = t.positions, I = t.indices;
  const p3 = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], lo = [1e12, 1e12, 1e12], hi = [-1e12, -1e12, -1e12];
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  let v = 0;
  const n = I ? I.length : P.length / 3;
  for (let k = 0; k < n; k += 3) { const [a, b, c] = I ? [p3(I[k]), p3(I[k + 1]), p3(I[k + 2])] : [p3(k), p3(k + 1), p3(k + 2)]; v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  return { vol: Math.abs(v / 6), box: [...lo, ...hi] };
}
const sameM = (a, b) => near(a.vol, b.vol, Math.max(1, a.vol * 1e-6)) && a.box.every((x, i) => near(x, b.box[i], 1));
const sameRing = (a, b) => a.length === b.length && a.every((p) => b.some((q) => near(p[0], q[0], 1) && near(p[1], q[1], 1)));

for (const metres of [false, true]) {
  console.log('== ' + (metres ? 'file in metres' : 'file in millimeters'));
  const ed = await load(new TextEncoder().encode(floorFixture({ metres })));
  (await imp('element-numbers.js')).numberOnOpen(ed);   // the app numbers every element on open: that must not make a slab count as ours
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const taken = [51, 52, 54, 55], left = { 61: 'sloped', 62: 'curved', 63: 'opening', 64: 'kind', 65: 'clipSolid', 66: 'noBody', 67: 'mismatch', 68: 'level', 69: 'parts', 70: 'faceted' };
  const guids = [...taken, ...Object.keys(left).map(Number)].map(GUID);
  const state = () => JSON.stringify([FL.readDrawnFloors(W()).length, [...taken, ...Object.keys(left).map(Number)].map((n) => measure(ed, n)), W().readPset(W().productByGuid(GUID(51)), 'Pset_SlabCommon')]);
  const before = state(), vols = Object.fromEntries([...taken, 61, 62].map((n) => [n, measure(ed, n)]));
  ok(FL.readDrawnFloors(W()).length === 0, 'no slab is a floor of ours');
  const plan = F.floorAdoptPlan(W(), guids);
  ok(plan.convert.length === 4 && plan.refused.length === 10, 'plan: 4 convert, 10 refused', { c: plan.convert.length, r: plan.refused.length });
  for (const [no, why] of Object.entries(left)) ok(plan.refused.find((x) => x.guid === GUID(+no))?.reason === why, 'refused ' + no + ': ' + why, plan.refused.find((x) => x.guid === GUID(+no)));
  ok(state() === before, 'planning writes nothing');
  ok(F.floorAdoptable(W(), GUID(51)).ok && F.floorAdoptable(W(), GUID(61)).reason === 'sloped' && F.floorAdoptable(W(), GUID(8)).reason === 'missing', 'floorAdoptable() says the same');
  const lv = W().guidOf(W().storeyOf().get(W().productByGuid(GUID(51))));
  ok(F.fixedFloorsOn(W(), lv).length === 12 && F.fixedFloorsAll(W()).length === 12, 'the fixed floors of the level: every slab of floor kind on it', F.fixedFloorsOn(W(), lv).length);
  // the pinned one
  {
    const ep = await load(new TextEncoder().encode(floorFixture({ metres }))), wp = new ModelWriter(WebIFC, ep.api, ep.mid);
    wp.run((x) => x.upsertPset(x.productByGuid(GUID(55)), 'CadCraft_Pin', [['Pinned', 'IFCBOOLEAN', true]]));
    ok(F.floorAdoptable(new ModelWriter(WebIFC, ep.api, ep.mid), GUID(55)).reason === 'pinned', 'a pinned slab is left alone');
  }

  console.log('== the write');
  const marks = [51, 52, 54, 55].map((n) => W().readPset(W().productByGuid(GUID(n)), 'Maker_Data')?.Mark);
  const r = ed.modelChange(F.adoptFloors(guids), { label: 'Make editable' });
  ok(r.converted.length === 4 && r.refused.length === 10, 'four converted, ten left', [r.converted.length, r.refused.length]);
  const fl = FL.readDrawnFloors(W()), by = (n) => fl.find((x) => x.guid === GUID(n));
  ok(fl.length === 4, 'readDrawnFloors reads four floors', fl.length);
  ok(sameRing(by(51).points, [[0, 0], [6000, 0], [6000, 4000], [0, 4000]]) && near(by(51).thickness, 300) && near(by(51).offset, 0), 'rectangle: corners, thickness 300, top at the level', by(51));
  ok(sameRing(by(52).points, [[20000, 0], [20000, 6000], [17000, 6000], [17000, 3000], [14000, 3000], [14000, 0]]) && near(by(52).thickness, 250), 'L: the outline carried through the turned placement', by(52).points);
  ok(by(52).openings.length === 1 && sameRing(by(52).openings[0].points, [[19500, 500], [19500, 1500], [18500, 1500], [18500, 500]]), 'L: its hole is one hole of the floor', by(52).openings);
  ok(by(54).openings.length === 1 && sameRing(by(54).openings[0].points, [[31500, 1500], [32500, 1500], [32500, 2500], [31500, 2500]]) && near(by(54).thickness, 250) && near(by(54).offset, 0), 'pushed down, profile with a void: the void is a hole', by(54));
  ok(near(by(55).offset, 0) && near(by(55).thickness, 200) && by(55).points.length === 4, 'base slab');
  for (const n of [51, 52, 54, 55]) ok(sameM(measure(ed, n), vols[n]), 'slab ' + n + ': the same solid within 1 mm (volume and bounds)', [measure(ed, n), vols[n]]);
  for (const n of [61, 62]) ok(sameM(measure(ed, n), vols[n]), 'left alone ' + n + ' is unchanged');
  ok(JSON.stringify([51, 52, 54, 55].map((n) => W().readPset(W().productByGuid(GUID(n)), 'Maker_Data')?.Mark)) === JSON.stringify(marks) && W().readPset(W().productByGuid(GUID(55)), 'Pset_SlabCommon')?.Reference === 'Shared', 'property sets kept');
  ok(W().readPset(W().productByGuid(GUID(61)), 'Pset_SlabCommon')?.Reference === 'Shared' && !W().readPset(W().productByGuid(GUID(61)), 'CadCraft_DrawnFloor'), 'the slabs left alone share their sets, unmarked');
  ok(new ModelWriter(WebIFC, ed.api, ed.mid).guidOf(W().productByGuid(GUID(52))) === GUID(52) && new TextDecoder().decode(ed.api.SaveModel(ed.mid)).includes("'S-L'"), 'GlobalId and name kept');
  ok(F.floorAdoptPlan(W(), guids).already.length === 4, 'a second plan finds four already done');

  console.log('== the floor edits');
  const L = by(52), moved = L.points.map((p) => (Math.abs(p[0] - 20000) < 1 && Math.abs(p[1] - 6000) < 1 ? [p[0] + 500, p[1]] : p));
  const afterAdopt = state();
  ed.modelChange(EDIT.reshapeDrawnFloor(GUID(52), moved), { label: 'Corner' });
  const L2 = FL.readDrawnFloors(W()).find((x) => x.guid === GUID(52));
  ok(L2.points.some((p) => near(p[0], 20500) && near(p[1], 6000)) && L2.openings.length === 1 && near(L2.thickness, 250), 'one corner dragged 500 mm: the outline changes, the hole stays', L2.points);
  const m2 = measure(ed, 52);
  ok(m2.vol > vols[52].vol, 'the body follows (more volume)', [m2.vol, vols[52].vol]);
  ed.undo();
  ok(state() === afterAdopt, 'undo of the drag');

  console.log('== one undo, redo, save and reopen');
  ed.undo();
  ok(state() === before && FL.readDrawnFloors(W()).length === 0, 'one undo puts every slab back as it was');
  ed.redo();
  ok(FL.readDrawnFloors(W()).length === 4, 'redo');
  const bytes = ed.api.SaveModel(ed.mid), ed2 = await load(bytes), w2 = new ModelWriter(WebIFC, ed2.api, ed2.mid);
  const back = FL.readDrawnFloors(w2);
  ok(back.length === 4 && back.every((f) => [51, 52, 54, 55].map(GUID).includes(f.guid)) && w2.readPset(w2.productByGuid(GUID(52)), 'Maker_Data')?.Mark === marks[1], 'reopened: floors with their GlobalIds and property sets');
  ok(F.floorAdoptPlan(w2, [51, 52, 54, 55].map(GUID)).already.length === 4 && !F.fixedFloorsAll(w2).some((g) => [51, 52, 54, 55].map(GUID).includes(g)), 'reopened: no offer for them');
  ok(sameM(measure(ed2, 52), measure(ed, 52)), 'reopened: the same solid');
  const text = new TextDecoder().decode(bytes);
  const have = new Set([...text.matchAll(/^#(\d+)\s*=/gm)].map((m) => m[1]));
  const dangling = [...text.replace(/'(?:[^']|'')*'/g, "''").matchAll(/(?<=[(,=]\s*)#(\d+)/g)].map((m) => m[1]).filter((x) => !have.has(x));
  ok(!dangling.length, 'the saved file has no reference to a line that is gone', dangling.slice(0, 5));

  console.log('== walls and floors in one step');
  const e3 = await load(new TextEncoder().encode(floorFixture({ metres })));
  const W3 = () => new ModelWriter(WebIFC, e3.api, e3.mid);
  const wg = [1, 2, 3].map(GUID), b3 = JSON.stringify([[1, 2, 3].map((n) => measure(e3, n)), FL.readDrawnFloors(W3()).length]);
  const res = e3.modelChange(F.adoptBoth(wg, [51, 52, 54, 55, 61].map(GUID)), { label: 'Make editable' });
  ok(MW.readWalls(W3()).length === (metres ? 0 : 2) && FL.readDrawnFloors(W3()).length === 4 && res.convertedFloors.length === 4, 'the walls (none in the metres file: its wall numbers are millimeters) and four floors', [MW.readWalls(W3()).length, res.convertedFloors.length]);
  ok(res.refused.some((x) => x.kind === 'wall' && (metres || x.reason === 'clipSolid')) && res.refused.some((x) => x.kind === 'floor' && x.reason === 'sloped'), 'refused carry their kind and reason');
  e3.undo();
  ok(MW.readWalls(W3()).length === 0 && FL.readDrawnFloors(W3()).length === 0 && JSON.stringify([[1, 2, 3].map((n) => measure(e3, n)), 0]) === b3, 'ONE undo puts every wall and floor back');
  const rc = receipt(ed2.api, ed2.mid, { batches: [] });
  ok(rc.foreign === true || rc.foreign === false, 'the receipt still counts');
}
console.log(bad ? '\n' + bad + ' FAILED' : '\nall ok');
process.exit(bad ? 1 : 0);
