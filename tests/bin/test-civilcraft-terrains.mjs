#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-terrains.mjs — CivilCraft 0.12 SU.2115 (suggestion #2115): proposed terrains built from feature lines
 * (terrains.js + project.js). DOM-free, in Node.
 *
 *   node bin/test-civilcraft-terrains.mjs [--build dev|x.y] [--verbose]
 *
 * Worked by hand: a terrain of feature lines lying on the plane z = 100 + 0.02x + 0.01y IS that plane; an L-shaped exterior
 * boundary gives exactly the L's area; an interior boundary takes its area out; survey points join in; laid into the proposed
 * surface on flat ground at 100 a terrain at 105 reads 105 inside, 100 outside and 100 inside its interior boundary, and the
 * fill is 5 × its area; two terrains combine; a line that runs past the boundary is cut exactly at it; the project file,
 * untrusted data, undo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const TN = await mod('terrains.js');
const PJ = await mod('project.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);
const plane = (x, y) => 100 + 0.02 * x + 0.01 * y;
let fn = 0;
const F = (xy, extra = {}, zf = plane) => ({ id: 'f' + (++fn), name: 'FL ' + fn, pts: xy.map(([x, y, z]) => ({ x, y, z: z ?? zf(x, y) })), closed: false, use: 'off', daylight: false, cut: 2, fill: 3, ...extra });
const T = (o) => ({ id: 'tn1', name: 'Terrain', on: true, features: [], points: [], boundary: null, holes: [], ...o });

section('a terrain is its feature lines triangulated');
{
  const a = F([[0, 0], [100, 0]]), b = F([[100, 0], [100, 60]]), c = F([[100, 60], [0, 60]]), d = F([[0, 60], [0, 0]]), e = F([[0, 0], [100, 60]]);
  const B = TN.buildTerrain(T({ features: [a, b, c, d, e].map((f) => f.id) }), [a, b, c, d, e], []);
  ok(B.surface && !B.problems.length, 'five lines: a surface');
  near(B.stats.area2d, 6000, 1e-9, 'its plan area: 100 × 60');
  near(B.surface.elevationAt(37, 22), plane(37, 22), 1e-12, 'it is the plane the lines lie on (37, 22)'); near(B.surface.elevationAt(80, 10), plane(80, 10), 1e-12, '(80, 10)');
  ok(B.surface.elevationAt(120, 30) === null, 'nothing outside its lines');
  near(B.stats.minZ, 100, 1e-12, 'lowest 100'); near(B.stats.maxZ, plane(100, 60), 1e-12, 'highest at (100, 60)');
  ok(B.counts.features === 5 && B.outer.length === 4, 'no boundary set: it ends at the outline round its lines');
  ok(TN.buildTerrain(T({ features: [a.id] }), [a], []).problems.length === 1, 'one straight line: no surface, said');
  ok(TN.buildTerrain(T({}), [], []).problems.length === 1, 'an empty terrain: no surface, said');
  const miss = TN.buildTerrain(T({ features: [a.id, b.id, c.id, 'f999'] }), [a, b, c], []);
  ok(miss.surface && miss.notes.length === 1, 'a line that is gone is left out with a note');
}

section('exterior and interior boundaries');
{
  const L = F([[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]], { closed: true });   // an L: 100×40 + 40×60 = 6400
  const rib = F([[10, 10], [90, 30]]), far = F([[20, 20], [200, 20]]);
  let B = TN.buildTerrain(T({ boundary: L.id, features: [rib.id] }), [L, rib], []);
  ok(B.surface && !B.problems.length, 'an L-shaped exterior boundary: a surface');
  near(B.stats.area2d, 6400, 1e-6, 'its area is the L\'s: 6,400 (not the hull\'s)');
  ok(B.surface.elevationAt(70, 70) === null && B.surface.elevationAt(20, 80) !== null, 'nothing in the notch, surface in the leg');
  near(B.surface.elevationAt(100, 20), plane(100, 20), 1e-9, 'the edge is at the boundary line\'s own elevation');
  const hole = F([[10, 50], [30, 50], [30, 70], [10, 70]], { closed: true });
  B = TN.buildTerrain(T({ boundary: L.id, features: [rib.id], holes: [hole.id] }), [L, rib, hole], []);
  near(B.stats.area2d, 6400 - 400, 1e-6, 'an interior boundary 20 × 20 takes 400 out');
  ok(B.surface.elevationAt(20, 60) === null && B.surface.elevationAt(20, 80) !== null, 'no surface inside it');
  near(B.surface.elevationAt(10, 60), plane(10, 60), 1e-9, 'its edge is in the surface');
  const open = F([[0, 0], [50, 0], [50, 50]]);
  B = TN.buildTerrain(T({ boundary: open.id, features: [rib.id, L.id] }), [L, rib, open], []);
  ok(B.notes.length === 1 && B.surface, 'an open line cannot be a boundary: noted, the terrain is built without it');
  // a line that runs past the boundary is cut exactly at it
  const runs = TN.clipRuns(far.pts, [TN.buildTerrain(T({ boundary: L.id }), [L], []).outer], (x, y) => x < 100);
  ok(runs.length === 1 && runs[0].length === 2 && runs[0][1].x === 100 && runs[0][1].y === 20, 'clipRuns: cut at x = 100 exactly');
  near(runs[0][1].z, plane(100, 20), 1e-12, 'at the line\'s own elevation there');
  const back = TN.clipRuns(far.pts, [[{ x: 100, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 40 }, { x: 100, y: 40 }]], (x, y) => !(x > 100 && x < 150), 0.05);
  ok(back.length === 2 && Math.abs(back[0][1].x - 99.95) < 1e-12 && Math.abs(back[1][0].x - 150.05) < 1e-12, 'with a setback: both stretches stop 0.05 short of the ring');
}

section('survey points in a terrain');
{
  const p = new PJ.Project();
  p.setPoints([{ n: '1', x: 0, y: 0, z: 10, d: 'A' }, { n: '2', x: 50, y: 0, z: 11, d: 'A' }, { n: '3', x: 50, y: 50, z: 12, d: 'A' }, { n: '4', x: 0, y: 50, z: 13, d: 'A' }, { n: '5', x: 25, y: 25, z: 20, d: 'A' }], 'pts');
  const B = TN.buildTerrain(T({ points: ['1', '2', '3', '4', '5', '77'] }), [], p.points);
  ok(B.surface && B.counts.points === 5 && B.notes.length === 1, 'five points make a terrain; a point that is gone is noted');
  near(B.surface.elevationAt(25, 25), 20, 1e-12, 'through the middle point'); near(B.stats.area2d, 2500, 1e-9, 'area 50 × 50');
}

function flat(z = 100) {
  const p = new PJ.Project(), pts = [];
  let n = 1;
  for (let x = -200; x <= 300; x += 20) for (let y = -200; y <= 300; y += 20) pts.push({ n: String(n++), x, y, z, d: 'G' });
  p.setPoints(pts, 'flat');
  return p;
}

section('laid into the proposed surface');
{
  const p = flat(100), at = (z) => () => z;
  const sq = F([[0, 0], [100, 0], [100, 100], [0, 100]], { closed: true }, at(105)), diag = F([[0, 0], [100, 100]], {}, at(105));
  const hole = F([[40, 40], [60, 40], [60, 60], [40, 60]], { closed: true }, at(105));
  ok(p.graded().surface === null, 'no terrain yet: no proposed surface');
  p.change('lines', (s) => { s.features.push(sq, diag, hole); });
  ok(p.graded().surface === null, 'feature lines drawn only: still none');
  p.change('terrain', (s) => { (s.terrains ||= []).push({ id: 'tn1', name: 'Pad top', on: true, features: [diag.id], points: [], boundary: sq.id, holes: [] }); });
  let g = p.graded();
  ok(g.surface && g.items.length === 1 && g.items[0].kind === 'terrain' && g.items[0].id === 'tn1' && !g.items[0].problems.length, 'a terrain that is on: one grading item of kind terrain');
  near(g.surface.elevationAt(50, 30), 105, 1e-9, 'inside the terrain: 105'); near(g.surface.elevationAt(150, 150), 100, 1e-9, 'outside it: the ground, 100');
  near(g.surface.elevationAt(100, 50), 105, 1e-9, 'on its edge: the boundary line\'s elevation');
  let v = p.volumes();
  near(v.fill, 5 * 10000, 5 * 10000 * 0.02, 'fill: 5 × 10,000 (grid method, within 2 %)'); near(v.cut, 0, 1e-6, 'no cut');
  p.change('hole', (s) => { s.terrains[0].holes = [hole.id]; });
  g = p.graded();
  near(g.surface.elevationAt(50, 50), 100, 1e-9, 'inside its interior boundary the ground shows through: 100');
  near(g.surface.elevationAt(20, 50), 105, 1e-9, 'the rest still 105');
  ok(g.items[0].holes === 1, 'the item says it has one interior boundary');
  // a second terrain beside it: they combine
  const sq2 = F([[100, 0], [180, 0], [180, 100], [100, 100]], { closed: true }, at(103));
  p.change('second', (s) => { s.features.push(sq2); s.terrains.push({ id: 'tn2', name: 'Lot', on: true, features: [], points: [], boundary: sq2.id, holes: [] }); });
  g = p.graded();
  ok(g.items.length === 2 && g.items.every((it) => !it.problems.length), 'two terrains: two items, no problems');
  near(g.surface.elevationAt(140, 50), 103, 1e-9, 'the second terrain: 103'); near(g.surface.elevationAt(20, 50), 105, 1e-9, 'the first still 105');
  // off = its own surface stays, the proposed surface loses it
  p.change('off', (s) => { s.terrains[1].on = false; });
  near(p.graded().surface.elevationAt(140, 50), 100, 1e-9, 'switched off: the ground again');
  ok(p.terrainBuilt(p.state.terrains[1]).surface !== null, 'its own surface is still there');
  // moving a line of a terrain rebuilds it
  p.change('raise', (s) => { for (const id of [sq.id, diag.id, hole.id]) { const f = s.features.find((x) => x.id === id); f.pts = f.pts.map((q) => ({ ...q, z: 107 })); } });
  near(p.graded().surface.elevationAt(100, 50), 107, 1e-9, 'its lines raised to 107: the edge follows');
  p.undo();
  near(p.graded().surface.elevationAt(100, 50), 105, 1e-9, 'undo: 105 again');
  // empty
  p.change('empty', (s) => { Object.assign(s.terrains[0], { features: [], points: [], boundary: null, holes: [] }); });
  g = p.graded();
  ok(g.surface === null || g.items[0].problems.length === 1, 'emptied: the item says it has nothing, the ground stands');
}

section('the project file');
{
  const p = flat(100);
  const noDate = (o) => JSON.stringify({ ...o, saved: '' }), before = noDate(p.toJSON());
  ok(!('terrains' in p.toJSON()), 'no terrains: the file has no terrains key');
  const sq = F([[0, 0], [100, 0], [100, 100], [0, 100]], { closed: true }, () => 105);
  p.change('t', (s) => { s.features.push(sq); (s.terrains ||= []).push({ id: 'tn1', name: 'Pond bottom', on: true, features: [sq.id], points: ['3', '4'], boundary: sq.id, holes: [] }); });
  const json = JSON.parse(JSON.stringify(p.toJSON()));
  const q = PJ.Project.fromJSON(json).project;
  ok(JSON.stringify(q.state.terrains) === JSON.stringify(p.state.terrains), 'saved and opened: the same terrains');
  near(q.graded().surface.elevationAt(50, 50), 105, 1e-9, 'and the same proposed surface');
  p.undo();
  ok(noDate(p.toJSON()) === before, 'undo: the file is what it was, byte for byte (but for the saved time)');
  json.terrains = [{ id: 'evil<script>', name: 'x\u0000y'.repeat(100), on: 'yes', features: ['f1', 'f1', 'DROP', 7, null, sq.id], points: [1, '2', {}, ''], boundary: { a: 1 }, holes: 'nope' }, null, 'junk', { id: 'tn5' }];
  const u = PJ.Project.fromJSON(json).project.state.terrains;
  ok(u.length === 2 && /^tn\d+$/.test(u[0].id) && u[0].name.length <= 120 && !/\u0000/.test(u[0].name) && u[0].on === true, 'untrusted: a bad id replaced, the name cleaned, junk rows dropped');
  ok(JSON.stringify(u[0].features) === JSON.stringify(['f1', sq.id]) && JSON.stringify(u[0].points) === '["1","2"]' && u[0].boundary === null && u[0].holes.length === 0, 'only feature line ids and point numbers are kept');
  ok(u[1].id === 'tn5' && u[1].features.length === 0, 'a bare terrain is kept, empty');
  const p2 = PJ.Project.fromJSON(JSON.parse(JSON.stringify(json))).project;
  ok(/^tn\d+$/.test(p2.nextId('tn')) && !p2.state.terrains.some((x) => x.id === p2.nextId('tn')), 'new ids do not collide with the file\'s');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
