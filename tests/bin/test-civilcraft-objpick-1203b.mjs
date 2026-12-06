#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-objpick-1203b.mjs — FX.799 (s-2458): tick design objects in a terrain filter; a terrain fed by them holds each object's surface and keeps its clips. DOM-free.
 *   node bin/test-civilcraft-objpick-1203b.mjs [--build dev]
 * Worked by hand on flat ground z = 100 (a grid every 10 ft, x 0..200, y 0..160):
 *   - pad A 40 x 40 at z 110 and pad B 20 x 40 (x 140..160) at z 105, fill 3:1 (daylight 30 ft and 15 ft out, so they do not touch);
 *     a filter with both ticked fills a terrain with both: plan area = A alone + B alone (4 x 40 x 30 + 1,600 + corners for A), 110 on A, 105 on B;
 *   - a rename keeps the filter's pick (by id); a deleted pad just stops matching; a filter with nothing ticked picks nothing;
 *   - a clip boundary (a 10 x 10 ft square cut OUT of the top of pad C, z 102) leaves a hole: plan area = whole - 100, no surface inside, 102 beside it;
 *   - the same for a feature group (1,600 sq ft at 102): 1,500 with the hole.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const FG = await imp('feature-groups.js');
const { Project } = await imp('project.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);


function site() {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  return p;
}
const pad = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), z, cut: 2, fill: 3 });
const zg = (p, x, y) => (p.graded().surface || p.eg().surface)?.elevationAt(x, y);
const mk = (p, extra = {}) => p.change('t', (s) => { (s.terrains ||= []).push({ id: 'tn1', name: 'Pad A', on: true, features: [], points: [], boundary: null, holes: [], objects: [{ kind: 'pad', id: 'pd1' }], ...extra }); });
const TF = await imp('terrain-filters.js');
const OWN = await imp('terrain-own.js');
const LX = await imp('landxml.js');
const TO = await imp('terrain-objects.js');


const hasT = (p, id) => p.state.terrains.find((x) => x.id === id);
const keyOf = (o) => o.kind + ':' + o.id;

section('Two ticked objects fill one terrain');
{
  const p = site();
  p.change('pads', (s) => { s.pads.push(pad('pd1', 'Pad A', 40, 40, 80, 80, 110), pad('pd2', 'Pad B', 140, 40, 160, 80, 105)); });
  const objs = p.designObjects();
  ok(objs.filter((o) => o.kind === 'pad').length === 2, 'the list holds both pads (kind + name)', objs);
  const areaOf = (id) => { p.change('t', (s) => { s.terrains = [{ id: 'tx', name: 'x', on: true, features: [], points: [], boundary: null, holes: [], objects: [{ kind: 'pad', id }] }]; }); return p.terrainBuilt(p.state.terrains[0]).stats.area2d; };
  const aA = areaOf('pd1'), aB = areaOf('pd2');
  ok(aA > 1600 + 4800 - 1e-6 && aB > 800 + 2 * 40 * 15 + 2 * 20 * 15 - 1e-6, 'each pad alone: A ' + aA.toFixed(1) + ', B ' + aB.toFixed(1));
  p.change('t', (s) => { s.terrains = [{ id: 'tn1', name: 'Pads', on: true, features: [], points: [], boundary: null, holes: [], objects: [] }]; s.terrainFilters = [{ id: 'tf1', name: 'Ticked', match: TF.cleanMatch({ object: { kind: '', name: '', exact: false, id: null, ids: ['pad:pd1', 'pad:pd2'] } }) }]; });
  ok(TF.hasConditions(p.state.terrainFilters[0].match) && p.state.terrainFilters[0].match.object.ids.length === 2, 'a filter that only has ticked objects counts as a filter with a condition');
  ok(TF.matchingObjects(p.state.terrainFilters[0].match, objs).length === 2, 'it picks both pads');
  p.change('add', (s) => { TF.addByFilters(s, 'tn1', ['tf1'], objs); });
  const tn = hasT(p, 'tn1'), B = p.terrainBuilt(tn);
  ok(tn.objects.length === 2 && tn.filters?.includes('tf1'), 'the terrain holds both objects and remembers the filter', tn.objects);
  ok(B.surface && Math.abs(B.stats.area2d - (aA + aB)) < 1e-6, 'terrain plan area = A + B = ' + (aA + aB).toFixed(2) + ' (got ' + B.stats.area2d.toFixed(2) + ')');
  ok(near(B.surface.elevationAt(60, 60), 110, 1e-6) && near(B.surface.elevationAt(150, 60), 105, 1e-6), '110 on pad A, 105 on pad B');
  ok(B.surface.elevationAt(118, 60) === null, 'nothing between the two daylight lines');
  const tris = B.stats.triangles;
  p.undo();
  ok(!hasT(p, 'tn1').objects.length, 'one undo step takes both out again');
  p.redo?.();
  // rename follows, delete does not crash
  p.change('rename', (s) => { s.pads[0].name = 'North Pad'; });
  const d = TF.describeMatch(p.state.terrainFilters[0].match, (k, a) => I18N.t(k, a), String, p.designObjects());
  ok(d.includes('North Pad') && d.includes('Pad B'), 'renamed: the filter row names the object by its new name: ' + d);
  ok(TF.matchingObjects(p.state.terrainFilters[0].match, p.designObjects()).length === 2, 'still both picked after the rename');
  p.change('del', (s) => { s.pads = s.pads.filter((x) => x.id !== 'pd2'); });
  ok(TF.matchingObjects(p.state.terrainFilters[0].match, p.designObjects()).length === 1, 'pad B deleted: the filter picks pad A only, no crash');
  void tris;
  const q0 = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(q0.state.terrainFilters[0].match.object.ids.join() === 'pad:pd1,pad:pd2', 'save and reopen: the ticked objects are kept by id');
  // cleaning and import
  const bad = TF.cleanMatch({ object: { ids: ['pad:pd1', 'pad:pd1', 'evil:../x', 'group:fg3', 7] } });
  ok(bad.object.ids.length === 2 && bad.object.ids[1] === 'group:fg3', 'untrusted ticks are cleaned (duplicates, bad keys, non-strings dropped)', bad.object);
  ok(!TF.hasConditions(TF.cleanMatch({ object: { ids: [] } })), 'nothing ticked picks nothing');
  const imp2 = TF.importFilters(TF.exportFilters(p.state.terrainFilters), []);
  ok(imp2.filters.length === 0, 'ticks mean nothing in another project: an imported filter with only ticks is skipped');
}

section('A clipped pad keeps its hole');
{
  const p = site();
  p.change('pad', (s) => { s.pads.push(pad('pd1', 'Pad C', 40, 40, 80, 80, 102)); (s.parcels ||= []).push({ id: 'r1', name: 'Hole', pts: [[55, 55], [65, 55], [65, 65], [55, 65]].map(([x, y]) => ({ x, y })) }); });
  const whole = (() => { p.change('t', (s) => { s.terrains = [{ id: 'tn1', name: 'C', on: true, features: [], points: [], boundary: null, holes: [], objects: [{ kind: 'pad', id: 'pd1' }] }]; }); return p.terrainBuilt(p.state.terrains[0]).stats.area2d; })();
  p.change('clip', (s) => { s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Hole', shape: { kind: 'parcel', id: 'r1' }, mode: 'out', targets: ['pd1'] }] }; });
  const B = p.terrainBuilt(p.state.terrains[0]);
  ok(B.surface && !B.problems.length, 'the clipped pad still has a surface', B.problems);
  ok(Math.abs(B.stats.area2d - (whole - 100)) < 0.01, 'plan area = whole ' + whole.toFixed(2) + ' - 100 (the 10 x 10 cut-out) = ' + (whole - 100).toFixed(2) + ' (got ' + B.stats.area2d.toFixed(2) + ')');
  ok(B.surface.elevationAt(60, 60) === null, 'the hole stays: no surface at its centre (60, 60)');
  ok(near(B.surface.elevationAt(50, 50), 102, 1e-6) && near(B.surface.elevationAt(70, 70), 102, 1e-6), '102 beside the hole');
  ok(B.holes.length === 1, 'the build reports one interior opening', B.holes.length);
  const g = p.graded().items.find((x) => x.id === 'pd1');
  ok(g?.clip && Math.abs(g.clip.after - B.stats.area2d) < 0.01, 'same area as the proposed surface works out for the clipped pad (' + g?.clip?.after?.toFixed(2) + ')');
  // a clip that cuts a corner off (parcel over the north-east): one piece, area as the proposed surface has it
  p.change('clip2', (s) => { s.parcels[0].pts = [[60, 60], [100, 60], [100, 100], [60, 100]].map(([x, y]) => ({ x, y })); });
  const B2 = p.terrainBuilt(p.state.terrains[0]), g2 = p.graded().items.find((x) => x.id === 'pd1');
  ok(B2.surface && Math.abs(B2.stats.area2d - g2.clip.after) < 0.05 && B2.surface.elevationAt(70, 70) === null && near(B2.surface.elevationAt(50, 50), 102, 1e-6), 'corner cut off: area ' + B2.stats.area2d.toFixed(2) + ' = the proposed surface\'s ' + g2.clip.after.toFixed(2) + '; nothing in the cut corner, 102 outside it');
  // a clip that removes it all
  p.change('clip3', (s) => { s.parcels[0].pts = [[0, 0], [200, 0], [200, 160], [0, 160]].map(([x, y]) => ({ x, y })); });
  const B3 = p.terrainBuilt(p.state.terrains[0]);
  ok(!B3.surface && B3.problems.length, 'clipped away entirely: a clear message, no crash', B3.problems);
  p.change('rm', (s) => { delete s.merge; });
  ok(Math.abs(p.terrainBuilt(p.state.terrains[0]).stats.area2d - whole) < 1e-6, 'clip removed: the whole pad is back');
  // save and reopen
  p.change('clip', (s) => { s.parcels[0].pts = [[55, 55], [65, 55], [65, 65], [55, 65]].map(([x, y]) => ({ x, y })); s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Hole', shape: { kind: 'parcel', id: 'r1' }, mode: 'out', targets: ['pd1'] }] }; });
  const q = Project.fromJSON ? Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project : null;
  if (q) ok(Math.abs(q.terrainBuilt(q.state.terrains[0]).stats.area2d - (whole - 100)) < 0.01, 'save and reopen: the hole is still there');
}

section('A clipped feature group keeps its hole');
{
  const p = site();
  p.change('f', (s) => { s.features.push({ id: 'f1', name: 'Edge', pts: [[40, 40], [80, 40], [80, 80], [40, 80]].map(([x, y]) => ({ x, y, z: 102 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3 }); s.featureGroups = [{ id: 'fg1', name: 'Lot', on: true, members: [{ kind: 'line', id: 'f1' }], boundary: 'f1' }]; (s.parcels ||= []).push({ id: 'r1', name: 'Hole', pts: [[50, 50], [60, 50], [60, 60], [50, 60]].map(([x, y]) => ({ x, y })) }); s.terrains = [{ id: 'tn1', name: 'Lot', on: true, features: [], points: [], boundary: null, holes: [], objects: [{ kind: 'group', id: 'fg1' }] }]; });
  ok(near(p.terrainBuilt(p.state.terrains[0]).stats.area2d, 1600, 1e-6), 'unclipped: 1,600 sq ft');
  p.change('clip', (s) => { s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Hole', shape: { kind: 'parcel', id: 'r1' }, mode: 'out', targets: ['fg1'] }] }; });
  const B = p.terrainBuilt(p.state.terrains[0]);
  ok(B.surface && near(B.stats.area2d, 1500, 0.01) && B.surface.elevationAt(55, 55) === null && near(B.surface.elevationAt(70, 70), 102, 1e-6), 'clipped group: 1,500 sq ft, hole open at (55, 55), 102 elsewhere', B.stats?.area2d);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
