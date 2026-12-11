#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-terrains-1203.mjs — FX.778 (s-2408 recommendation 2): terrains made of design objects, terrains-only proposed surface, export. DOM-free.
 *   node bin/test-civilcraft-groups-1203.mjs [--build dev]
 * Worked by hand on flat ground z = 100 (a grid every 10 ft, x 0..200, y 0..160):
 *   - a pad 40 x 40 ft (x 40..80, y 40..80) at z 110, fill 3:1: its terrain is 110 on the top, 105 half way down a side slope
 *     ((25, 60): 15 ft out of 30), 100 at the daylight line (10, 60) and nothing outside; top area 1,600 sq ft;
 *   - the terrain follows the pad: lift it to 112 and the terrain reads 112;
 *   - in design-objects mode the terrain is not laid in twice (volumes unchanged); in terrains-only mode the pad is in the proposed
 *     surface only through its terrain on (110 at the centre), and with the terrain off the ground (100) shows again; the same fill;
 *   - a filter "object is Pad A" picks the pad, never the other pad; Update picks up a second pad called Pad A2 once made (contains);
 *   - LandXML round trip: the terrain written as a Surface reads back with the same faces, area and boundary; DXF: one 3DFACE per triangle.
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

section('A terrain from a pad');
{
  const p = site();
  p.change('pad', (s) => s.pads.push(pad('pd1', 'Pad A', 40, 40, 80, 80, 110)));
  const before = { fill: p.volumes(0.5).fill, z: zg(p, 60, 60) };
  ok(p.designObjects().some((o) => o.kind === 'pad' && o.id === 'pd1' && o.name === 'Pad A'), 'the pad is a design object a terrain can be made of');
  mk(p);
  const tn = p.state.terrains[0], B = p.terrainBuilt(tn);
  ok(B.surface && !B.problems.length, 'the terrain has a surface');
  const z = (x, y) => B.surface.elevationAt(x, y);
  ok(near(z(60, 60), 110, 1e-6), 'top: 110 at the centre', z(60, 60));
  ok(near(z(25, 60), 105, 1e-6), 'side slope 3:1: 105 half way down (25, 60)', z(25, 60));
  ok(near(z(60, 25), 105, 1e-6), 'the same on the south side (60, 25)', z(60, 25));
  ok(near(z(10, 60), 100, 1e-6), 'daylight line: 100 at (10, 60)', z(10, 60));
  ok(z(5, 60) === null && z(150, 150) === null, 'nothing outside the daylight line');
  const area = Math.abs(TO.joinParts ? B.stats.area2d : 0);
  ok(area > 1600 + 4 * 40 * 30 - 1e-6 && area <= 10000 + 1e-6, 'plan area = top 1,600 + 4 sides 4,800 + rounded corners: ' + area, area);
  ok(near(z(60, 60), 110) && B.counts.features > 0, 'its figures come from the object (breaklines counted)', B.counts);
  // objects mode: not laid in twice
  ok(near(p.volumes(0.5).fill, before.fill, 1e-6) && near(zg(p, 60, 60), before.z), 'design-objects mode: the terrain is not laid in a second time (fill ' + before.fill + ' unchanged)');
  ok(!p.graded().items.some((x) => x.id === 'tn1'), 'no grading item for a terrain of one object in this mode');
  // follows edits
  p.change('lift', (s) => { s.pads[0].z = 112; s.pads[0].pts.forEach((q) => { q.z = 112; }); });
  ok(near(p.terrainBuilt(p.state.terrains[0]).surface.elevationAt(60, 60), 112, 1e-6), 'lift the pad to 112: the terrain reads 112 (it follows every edit)');
  p.undo();
  ok(near(p.terrainBuilt(p.state.terrains[0]).surface.elevationAt(60, 60), 110, 1e-6), 'undo: 110 again');
  ok(p.terrainsOfObject('pad', 'pd1').length === 1, 'terrainsOfObject finds it');
}

section('Terrains only');
{
  const p = site();
  p.change('pad', (s) => s.pads.push(pad('pd1', 'Pad A', 40, 40, 80, 80, 110)));
  const fillObjects = p.volumes(0.5).fill;
  mk(p);
  p.change('mode', (s) => { s.proposedFrom = 'terrains'; });
  ok(near(zg(p, 60, 60), 110, 1e-6) && near(zg(p, 25, 60), 105, 1e-6) && near(zg(p, 150, 100), 100, 1e-6), 'terrains only: the pad is in the proposed surface through its terrain (110, 105, ground 100 beyond)');
  ok(p.graded().items.some((x) => x.id === 'pd1'), 'the pad still works out its own figures (item kept)');
  ok(p.graded().items.some((x) => x.id === 'tn1' && x.kind === 'terrain'), 'the terrain is the grading item');
  ok(near(p.volumes(0.5).fill, fillObjects, 20), 'fill equals the design-objects mode: ' + p.volumes(0.5).fill + ' vs ' + fillObjects);
  ok(p.objectsOutsideTerrains().length === 0, 'no object outside a terrain');
  p.change('off', (s) => { s.terrains[0].on = false; });
  ok(near(zg(p, 60, 60), 100, 1e-6), 'terrain off: the ground (100) shows again; the pad is not in the proposed surface');
  ok(p.objectsOutsideTerrains().map((o) => o.id).join() === 'pd1', 'the explorer lists the pad as outside every terrain');
  p.change('another', (s) => s.pads.push(pad('pd2', 'Pad B', 120, 100, 150, 130, 108)));
  ok(p.objectsOutsideTerrains().length === 2 && near(zg(p, 135, 115), 100, 1e-6), 'a new pad in no terrain is not in the surface (100)');
  p.change('back', (s) => { delete s.proposedFrom; });
  ok(near(zg(p, 135, 115), 108, 1e-6) && near(zg(p, 60, 60), 110, 1e-6), 'back to design objects: both pads are in again (108, 110)');
  // saved and reopened
  p.change('mode', (s) => { s.proposedFrom = 'terrains'; s.terrains[0].on = true; });
  const q = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(q.state.proposedFrom === 'terrains' && q.state.terrains[0].objects[0].id === 'pd1', 'saved and reopened: the setting and the terrain\'s object are kept');
  ok(near((q.graded().surface || q.eg().surface).elevationAt(60, 60), 110, 1e-6), 'reopened it reads the same (110)');
  const old = site(); old.change('p', (s) => s.pads.push(pad('pd1', 'Pad A', 40, 40, 80, 80, 110)));
  ok(!('proposedFrom' in JSON.parse(JSON.stringify(old.toJSON()))), 'an old project writes no new key');
  const bad = Project.fromJSON({ ...JSON.parse(JSON.stringify(old.toJSON())), proposedFrom: 'junk', terrains: [{ id: 'tn1', name: 'x', objects: [{ kind: 'pad', id: '<b>' }, { kind: 'nope', id: 'pd1' }, { kind: 'pad', id: 'pd1' }, 5] }] }).project;
  ok(bad.state.proposedFrom === undefined && bad.state.terrains[0].objects.length === 1 && bad.state.terrains[0].objects[0].id === 'pd1', 'untrusted data cleaned: a bad setting dropped, bad objects dropped');
}

section('Filter: object is <name>');
{
  const p = site();
  p.change('pads', (s) => s.pads.push(pad('pd1', 'Pad A', 40, 40, 80, 80, 110), pad('pd2', 'Pad B', 120, 100, 150, 130, 108)));
  p.change('t', (s) => { s.terrains = [{ id: 'tn1', name: 'T', on: true, features: [], points: [], boundary: null, holes: [], filters: [] }]; s.terrainFilters = [{ id: 'tf1', name: 'Pad A', match: TF.cleanMatch({ object: { kind: 'pad', name: 'Pad A', exact: true } }) }]; });
  const objs = () => p.designObjects();
  ok(TF.matchingObjects(p.state.terrainFilters[0].match, objs()).map((o) => o.id).join() === 'pd1', 'exact name picks Pad A and not Pad B');
  ok(TF.matchingObjects(TF.cleanMatch({ object: { kind: 'pad', name: 'pad' } }), objs()).length === 2, 'contains "pad" picks both pads, any case');
  ok(TF.matchingObjects(TF.cleanMatch({ object: { kind: 'group', name: '' } }), objs()).length === 0, 'kind group picks none here');
  ok(TF.hasConditions(p.state.terrainFilters[0].match) && !TF.hasLineConditions(p.state.terrainFilters[0].match), 'an object filter is a filter with no line condition');
  ok(TF.describeMatch(p.state.terrainFilters[0].match, I18N.t).includes('Pad A'), 'its description names the object: ' + TF.describeMatch(p.state.terrainFilters[0].match, I18N.t));
  let r; p.change('add', (s) => { r = TF.addByFilters(s, 'tn1', ['tf1'], objs()); });
  ok(r.added.length === 1 && p.state.terrains[0].objects.length === 1 && p.state.terrains[0].filters.includes('tf1'), 'Add filter to terrain puts the pad into the terrain and remembers the filter');
  ok(near(p.terrainBuilt(p.state.terrains[0]).surface.elevationAt(60, 60), 110, 1e-6), 'the terrain now holds the pad (110)');
  p.change('wide', (s) => { s.terrainFilters[0].match = TF.cleanMatch({ object: { kind: 'pad', name: 'Pad' } }); });
  p.change('upd', (s) => { r = TF.updateTerrain(s, 'tn1', objs()); });
  ok(r.added.length === 1 && p.state.terrains[0].objects.length === 2, 'Update picks up the pad made since (the second one)');
  const B = p.terrainBuilt(p.state.terrains[0]);
  ok(B.parts.length === 2 && near(B.surface.elevationAt(60, 60), 110, 1e-6) && near(B.surface.elevationAt(135, 115), 108, 1e-6), 'two pads in one terrain: 110 and 108, two parts');
  p.change('item', (s) => { s.proposedFrom = 'terrains'; });
  ok(near(zg(p, 135, 115), 108, 1e-6) && near(zg(p, 60, 60), 110, 1e-6) && near(zg(p, 180, 20), 100, 1e-6), 'terrains only: both parts laid in (108, 110) with ground between (100)', [zg(p, 135, 115), zg(p, 60, 60), zg(p, 180, 20)]);
  const imp = TF.importFilters(TF.exportFilters([{ name: 'x', match: { ...p.state.terrainFilters[0].match, object: { kind: 'pad', name: 'Pad', exact: false, id: 'pd1' } } }]), []);
  ok(imp.filters[0].match.object.id === null && imp.filters[0].match.object.name === 'Pad', 'an imported filter keeps the name, never the other project\'s id');
}

section('Export');
{
  const p = site();
  p.change('pad', (s) => s.pads.push(pad('pd1', 'Pad A', 40, 40, 80, 80, 110)));
  mk(p);
  const tn = p.state.terrains[0], B = p.terrainBuilt(tn);
  const xml = OWN.terrainLandXml(p, tn).string();
  ok(/<Surface name="Pad A"/.test(xml) && /<Boundary /.test(xml) && /<Breakline /.test(xml), 'LandXML: one Surface with breaklines and its boundary');
  const back = LX.readLandXml(xml, { fast: false });
  const s0 = back.surfaces[0];
  ok(back.surfaces.length === 1 && s0.faces.length === B.stats.triangles, 'round trip: same number of faces ' + s0.faces.length + ' / ' + B.stats.triangles, [s0.faces.length, B.stats.triangles]);
  ok(s0.boundary && s0.boundary.length >= 4, 'round trip: the daylight line is the boundary', s0.boundary && s0.boundary.length);
  const az = (pts, f) => { const [a, b, c] = f.map((i) => pts[i]); return Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2; };
  const A = s0.faces.reduce((n, f) => n + az(s0.pts, f), 0);
  ok(near(A, B.stats.area2d, 1e-3), 'round trip: the same plan area ' + A.toFixed(3) + ' / ' + B.stats.area2d.toFixed(3));
  const zs = s0.pts.filter(Boolean).map((q) => q.z);
  ok(near(Math.max(...zs), 110) && near(Math.min(...zs), 100), 'round trip: elevations 100 to 110');
  const dxf = OWN.terrainDxf(p, tn);
  ok(dxf && (dxf.text.match(/\n3DFACE\r/g) || []).length === B.stats.triangles && dxf.report.counts.face3d === B.stats.triangles, 'DXF: one 3DFACE per triangle (' + B.stats.triangles + ')');
  ok(OWN.terrainDxf(p, { ...tn, id: 'zz', objects: [{ kind: 'pad', id: 'gone' }] }) === null, 'a terrain with nothing in it exports nothing');
}

section('A terrain from a corridor');
{
  const p = site();
  p.change('al', (s) => { s.alignments.push({ id: 'a1', name: 'Main', start: 0, pis: [{ x: 20, y: 80, r: 0 }, { x: 180, y: 80, r: 0 }], pvis: [{ sta: 0, z: 103, L: 0 }, { sta: 160, z: 103, L: 0 }], corridor: { on: true, lane: 3.5, laneSlope: 0.02, shoulder: 1, shoulderSlope: 0.04, cut: 2, fill: 3, step: 5 } }); });
  const ob = p.designObjects().find((o) => o.kind === 'corridor');
  ok(ob && ob.id === 'a1' && ob.name === 'Main', 'the corridor is a design object (named after its alignment)');
  const zRoad = zg(p, 100, 80), zShoulder = zg(p, 100, 80 + 3.5 * 1 + 0.5);
  p.change('t', (s) => { s.terrains = [{ id: 'tn1', name: 'Main', on: true, features: [], points: [], boundary: null, holes: [], objects: [{ kind: 'corridor', id: 'a1' }] }]; });
  const B = p.terrainBuilt(p.state.terrains[0]);
  ok(B.surface && !B.problems.length, 'the corridor\'s terrain has a surface', B.problems);
  ok(near(B.surface.elevationAt(100, 80), zRoad, 1e-6) && near(B.surface.elevationAt(100, 80), 103, 1e-6), 'on the centreline it reads the design level 103, as the proposed surface does', [B.surface.elevationAt(100, 80), zRoad]);
  ok(near(B.surface.elevationAt(100, 84.5), zShoulder, 0.03), 'on the shoulder it reads what the proposed surface reads, within 0.03 (the triangles run between sections differently)', [B.surface.elevationAt(100, 84.5), zShoulder]);
  const w = B.stats.area2d;
  ok(w > 120 * 7 && w < 200 * 40, 'its plan area is the road and its side slopes: ' + w.toFixed(0));
  p.change('mode', (s) => { s.proposedFrom = 'terrains'; });
  ok(near(zg(p, 100, 80), 103, 1e-6) && near(zg(p, 100, 140), 100, 1e-6), 'terrains only: the corridor is in through its terrain (103; ground 100 away from it)');
  ok(p.graded().items.some((x) => x.kind === 'corridor' && x.id === 'a1' && x.sections?.length), 'its sections are still worked out (for Properties and the profile)');
  p.change('off', (s) => { s.terrains[0].on = false; });
  ok(near(zg(p, 100, 80), 100, 1e-6), 'terrain off: the road is not in the proposed surface');
}

section('A feature group and a missing object');
{
  const p = site();
  p.change('f', (s) => { s.features.push({ id: 'f1', name: 'Edge', pts: [[40, 40], [80, 40], [80, 80], [40, 80]].map(([x, y]) => ({ x, y, z: 102 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3 }); s.featureGroups = [{ id: 'fg1', name: 'Lot', on: true, members: [{ kind: 'line', id: 'f1' }], boundary: 'f1' }]; });
  p.change('t', (s) => { s.terrains = [{ id: 'tn1', name: 'Lot', on: true, features: [], points: [], boundary: null, holes: [], objects: [{ kind: 'group', id: 'fg1' }] }]; });
  const B = p.terrainBuilt(p.state.terrains[0]);
  ok(B.surface && near(B.stats.area2d, 1600, 1e-6) && near(B.surface.elevationAt(60, 60), 102, 1e-6), 'a terrain of a feature group: its surface (1,600 sq ft, 102)');
  p.change('del', (s) => { s.featureGroups = []; delete s.featureGroups; });
  const B2 = p.terrainBuilt(p.state.terrains[0]);
  ok(!B2.surface && B2.problems.length, 'the group deleted: the terrain says it is empty, no crash', B2.problems);
  ok(typeof p.graded === 'function' && (p.graded(), true), 'the proposed surface still builds');
}

section('Overlapping terrain pads');
{
  const { overlappingPads } = await import(pathToFileURL(path.join(REPO, 'fixtures/terrain/overlapping-pads.mjs')).href);
  const { ground, earlier, later } = overlappingPads();
  const p = new Project();
  p.setPoints(ground, 'ground');
  p.change('Pad A', (s) => { s.pads.push(earlier); s.proposedFrom = 'terrains'; });
  mk(p);
  ok(near(zg(p, 45, 60), 110), 'Pad A alone reads 110 on its top');
  p.change('Pad B after Pad A', (s) => {
    s.pads.push(later);
    s.terrains[0].objects.push({ kind: 'pad', id: 'pd2' });
  });
  const terrainZ = p.terrainBuilt(p.state.terrains[0]).surface?.elevationAt(45, 60);
  ok(near(terrainZ, 110) && near(zg(p, 45, 60), 110), 'Pad A stays at 110 where Pad B does not reach', [terrainZ, zg(p, 45, 60)]);
  // At y=60 Pad B's 3:1 slope starts at x=52. The earlier top holds just west of the join.
  const probes = [[25, 105], [51.979, 110], [52.001, 100 + 0.001 / 3], [61, 103], [75, 106], [150, 100]];
  ok(probes.every(([x, z]) => near(zg(p, x, 60), z) && near(p.eg().surface.elevationAt(x, 60), 100)),
    'the join preserves Pad B precedence, the earlier slopes, and existing ground', probes.map(([x]) => [x, zg(p, x, 60)]));

  p.change('raise Pad B beyond a possible tie', (s) => {
    s.pads[1].z = 180;
    s.pads[1].pts.forEach((q) => { q.z = 180; });
  });
  ok(p.terrainBuilt(p.state.terrains[0]).parts.length === 1 && near(zg(p, 45, 60), 110),
    'an untied later pad leaves the earlier terrain in place');
}

section('Terrain faces and an authored design line');
{
  const p = site();
  const outline = { id: 'f1', name: 'Warped outline', closed: true, use: 'off',
    pts: [[20, 20, 104], [90, 20, 122], [90, 90, 104], [20, 90, 118]].map(([x, y, z]) => ({ x, y, z })) };
  p.change('outline', (s) => { s.features.push(outline); s.proposedFrom = 'terrains'; });
  mk(p, { objects: [], features: ['f1'], boundary: 'f1' });
  const original = p.terrainBuilt(p.state.terrains[0]).surface;
  p.change('overlap', (s) => { s.pads.push(pad('pd2', 'Pad B', 70, 40, 110, 80, 106)); });
  mk(p, { id: 'tn2', name: 'Pad B', objects: [{ kind: 'pad', id: 'pd2' }] });
  const earlierFaces = [35, 50].map((x) => [original.elevationAt(x, 55), zg(p, x, 55)]);
  ok(earlierFaces.every(([before, after]) => near(before, after)) && near(zg(p, 75, 55), 106),
    'overlap preserves the earlier face elevations and the later top', earlierFaces);

  p.change('authored line', (s) => {
    delete s.proposedFrom;
    s.pads = [];
    s.terrains.pop();
    s.features.push({ id: 'f2', name: 'Open design line', closed: false, use: 'design',
      pts: [{ x: 30, y: 49.34, z: 125 }, { x: 70, y: 74.88, z: 125 }] });
  });
  const line = Array.from({ length: 101 }, (_, i) => zg(p, 30 + 40 * i / 100, 49.34 + 25.54 * i / 100));
  ok(line.every((z) => near(z, 125)), 'an authored line keeps its elevation through terrain face edges', line.slice(0, 5));
}

section('Acute joins and a clipped opening');
{
  const p = site();
  const shape = (id, z, coordinates) => ({ id, name: id, closed: true, use: 'off', pts: coordinates.map(([x, y]) => ({ x, y, z })) });
  p.change('two outlines', (s) => {
    s.proposedFrom = 'terrains';
    s.features.push(shape('f1', 110, [[10, 10], [180, 10], [180, 150], [10, 150]]),
      shape('f2', 106, [[20, 60], [90, 54], [90, 66]]));
  });
  mk(p, { name: 'Earlier platform', features: ['f1'], boundary: 'f1', objects: [] });
  mk(p, { id: 'tn2', name: 'Acute platform', features: ['f2'], boundary: 'f2', objects: [] });
  const outside = [zg(p, 40, 50), zg(p, 40, 70)];
  ok(outside.every((z) => near(z, 110)) && near(zg(p, 40, 60), 106), 'an acute outer join holds both sides of the earlier top', outside);

  p.change('acute opening', (s) => {
    s.features.push(shape('f3', 106, [[14, 35], [100, 35], [100, 85], [14, 85]]));
    s.terrains[1].features = ['f3'];
    s.terrains[1].boundary = 'f3';
    s.terrains[1].holes = ['f2'];
  });
  ok(near(zg(p, 40, 60), 110) && near(zg(p, 60, 60), 110) && near(zg(p, 40, 50), 106),
    'an acute opening exposes the earlier top', [zg(p, 40, 60), zg(p, 60, 60), zg(p, 40, 50)]);
  p.change('clip only the later terrain', (s) => {
    s.parcels = [{ id: 'r1', name: 'Work limit', pts: [[0, 0], [96, 0], [96, 160], [0, 160]].map(([x, y]) => ({ x, y })) }];
    s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Work limit', shape: { kind: 'parcel', id: 'r1' }, mode: 'in', targets: ['tn2'] }] };
  });
  ok(near(zg(p, 40, 60), 110) && near(zg(p, 94, 55), 106) && near(zg(p, 98, 55), 110),
    'clipping the later terrain preserves its opening and the previous surface beyond the work limit', [zg(p, 40, 60), zg(p, 94, 55), zg(p, 98, 55)]);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
