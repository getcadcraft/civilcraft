#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// Offset surface (surface-offset.js), DOM-free: every z moved, x and y kept, the input untouched, cut to an outline, names, limits, a round trip
// through the project file, and the volume against the ground.   node tools/civilcraft-test/test-civilcraft-surface-offset.mjs [--verbose]
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m && spec !== 'three' ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js'), SO = await imp('surface-offset.js'), XS = await imp('extra-surfaces.js');
const { surfaceFromFaces } = await imp('tin.js'), SV = await imp('surface-volume.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 300) : '')); } };
const near = (a, b, e = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const area = (t) => t.faces.reduce((s, [a, b, c]) => { const A = t.pts[a], B = t.pts[b], C = t.pts[c]; return s + Math.abs((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x)) / 2; }, 0);
/** Every edge of the cut triangles is used at most twice (no doubled or crossed pieces). */
const manifold = (t) => { const n = new Map(); for (const f of t.faces) for (let k = 0; k < 3; k++) { const key = [f[k], f[(k + 1) % 3]].sort((a, b) => a - b).join(); n.set(key, (n.get(key) || 0) + 1); } return [...n.values()].every((v) => v <= 2); };

const X0 = 2000000, Y0 = 600000;   // map coordinates, so the cut is checked far from zero
const hill = (x, y) => 100 + 0.02 * (x - X0) + 3 * Math.sin((x - X0) / 23) * Math.cos((y - Y0) / 31);
function world() {
  const p = new Project(); p.state.units = 'ft';
  const pts = []; let n = 1;
  for (let j = 0; j <= 10; j++) for (let i = 0; i <= 10; i++) pts.push({ n: String(n++), x: X0 + i * 10, y: Y0 + j * 10, z: hill(X0 + i * 10, Y0 + j * 10), d: 'GND' });
  p.setPoints(pts, 'grid');
  return p;
}
const p = world(), eg = p.eg().surface, src = eg.toFaces(), copyOfSrc = JSON.stringify(src);

// offsetTin
const low = SO.offsetTin(src, -0.3);
ok(low.pts.length === src.pts.length && low.faces.length === src.faces.length, 'the same points and triangles');
ok(low.pts.every((q, i) => q.x === src.pts[i].x && q.y === src.pts[i].y && near(q.z, src.pts[i].z - 0.3)), 'every z moved, x and y identical');
ok(JSON.stringify(src) === copyOfSrc && low.pts !== src.pts && low.faces[0] !== src.faces[0], 'the input is untouched and the arrays are new');
const built = surfaceFromFaces(low).surface;
let worst = 0;
for (let k = 0; k < 500; k++) { const x = X0 + ((k * 37.31) % 99) + 0.4, y = Y0 + ((k * 53.77) % 99) + 0.6; worst = Math.max(worst, Math.abs(built.elevationAt(x, y) - (eg.elevationAt(x, y) - 0.3))); }
ok(worst < 1e-9, '0.30 below at 500 places, in the middle of triangles too', worst);

// clipTin: a square, an L, a crossing outline, outside, a limit
const sq = [{ x: X0 + 15, y: Y0 + 25 }, { x: X0 + 65, y: Y0 + 25 }, { x: X0 + 65, y: Y0 + 75 }, { x: X0 + 15, y: Y0 + 75 }];
const cut = SO.clipTin(src, sq);
ok(cut.faces && near(area(cut), 2500, 1e-6), 'cut to a square: the plan area is the square', cut.why || area(cut));
ok(cut.pts.every((q) => q.x >= X0 + 15 - 1e-6 && q.x <= X0 + 65 + 1e-6 && q.y >= Y0 + 25 - 1e-6 && q.y <= Y0 + 75 + 1e-6), 'nothing outside');
ok(cut.pts.every((q) => near(q.z, eg.elevationAt(q.x, q.y) ?? q.z, 1e-7)), 'its points lie on the source surface');
ok(manifold(cut), 'no edge is used three times');
ok(cut.faces.every((f) => new Set(f).size === 3) && surfaceFromFaces(cut).surface.tris.length / 3 === cut.faces.length, 'every cut triangle is good');
const L = [[5, 5], [95, 5], [95, 40], [40, 40], [40, 95], [5, 95]].map(([x, y]) => ({ x: X0 + x, y: Y0 + y }));
const cutL = SO.clipTin(src, L);
ok(cutL.faces && near(area(cutL), 90 * 35 + 35 * 55, 1e-6) && manifold(cutL), 'cut to an L-shaped outline: its area', cutL.why || area(cutL));
ok(SO.clipTin(src, [sq[0], sq[2], sq[1], sq[3]]).why === 'outline', 'an outline that crosses itself is refused');
ok(SO.clipTin(src, sq.map((q) => ({ x: q.x + 5000, y: q.y }))).why === 'empty', 'an outline off the surface: nothing');
ok(SO.clipTin(src, sq, 5).why === 'points', 'the point limit stops the cut');

// names
ok(SO.nameFor('Existing ground', -0.3, []) === 'Existing ground -0.30', 'name of a lowered copy', SO.nameFor('Existing ground', -0.3, []));
ok(SO.nameFor('EG', 1.25, []) === 'EG +1.25' && SO.nameFor('EG', -0.125, []) === 'EG -0.125', 'plus sign, three places when needed');
ok(SO.nameFor('EG', 0, [], { copy: 'copy' }) === 'EG copy', 'height 0 reads copy');
ok(SO.nameFor('EG', -0.3, ['eg -0.30', 'EG -0.30 (2)']) === 'EG -0.30 (3)', 'no two surfaces with one name');
ok(SO.nameFor('a'.repeat(200), -0.3, []).length === 120 && SO.nameFor('a'.repeat(200), -0.3, []).endsWith(' -0.30'), 'a long name keeps its height');

// limits
ok(SO.checkLimits([], 100) === null, 'within the limits');
ok(SO.checkLimits(new Array(XS.MAX_EXTRA).fill({ nPts: 3 }), 3) === 'max', 'too many surfaces');
ok(SO.checkLimits([], XS.MAX_EXTRA_POINTS + 1) === 'points', 'too many points in one');
ok(SO.checkLimits([{ nPts: XS.MAX_EXTRA_POINTS }, { nPts: XS.MAX_EXTRA_POINTS - 10 }], 100) === 'total', 'too many points in all');

// in the project: one undo step, the volume, the file
const steps = p.undoStack.length;
const ids = p.addExtraSurfaces('Offset', [{ name: 'EG -0.30', ...low, from: 'offset' }]);
ok(ids.length === 1 && p.undoStack.length === steps + 1, 'ONE undo step');
const v = p.volCompare({ base: 'eg', comp: ids[0], method: 'prism' });
ok(v.ok && near(v.cut, 100 * 100 * 0.3, 1e-4) && near(v.fill, 0, 1e-9), 'volume: cut = plan area x 0.30, fill 0', [v.cut, v.fill]);
p.undo(); ok(p.extraList().length === 0, 'Undo removes it');
p.redo(); ok(p.extraList().length === 1, 'Redo brings it back');
const q = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
ok(q.extraList()[0]?.name === 'EG -0.30' && q.extraList()[0].from === 'offset' && near(q.extraBuilt(q.extraList()[0].id).surface.elevationAt(X0 + 33.3, Y0 + 44.4), eg.elevationAt(X0 + 33.3, Y0 + 44.4) - 0.3), 'saved and reopened: there, 0.30 below');
ok(q.useExtraAsGround(q.extraList()[0].id) && near(q.eg().surface.elevationAt(X0 + 33.3, Y0 + 44.4), eg.elevationAt(X0 + 33.3, Y0 + 44.4) - 0.3), 'Use as existing ground works on it');

// the proposed ground: a copy of that moment
p.change('Pad', (s) => s.pads.push({ id: 'p1', name: 'Pad A', pts: [[30, 30], [60, 30], [60, 60], [30, 60]].map(([x, y]) => ({ x: X0 + x, y: Y0 + y })), z: 110, cut: 2, fill: 2 }));
const fg = p.volSurfaceOf('fg');
ok(!!fg, 'there is a proposed ground');
const fgCopy = SO.offsetTin(fg.toFaces(), 0.5);
const fid = p.addExtraSurfaces('Offset', [{ name: 'Proposed +0.50', ...fgCopy, from: 'offset' }])[0];
const at = () => p.extraBuilt(fid).surface.elevationAt(X0 + 45, Y0 + 45);
ok(near(at(), 110.5, 1e-9), 'the pad is in the copy, moved by the height', at());
p.change('Pad', (s) => { s.pads[0].z = 111; });
ok(near(p.volSurfaceOf('fg').elevationAt(X0 + 45, Y0 + 45), 111, 1e-9) && near(at(), 110.5, 1e-9), 'the pad changed afterwards: the copy did not');

// a ground with a boundary and a surface edit (one triangle taken out): the copy is of the ground as shown
{
  const w = world(), whole = w.eg().surface.stats().area2d;
  w.change('b', (st) => { st.surface.boundary = [[0, 0], [70, 0], [70, 100], [0, 100]].map(([x, y]) => ({ x: X0 + x, y: Y0 + y })); });
  const bounded = w.eg().surface;
  ok(bounded.stats().area2d < whole, 'the boundary cuts the ground');
  const bt = bounded.toFaces(), corners = bt.faces[30].map((i) => ({ x: bt.pts[i].x, y: bt.pts[i].y })), mx = (corners[0].x + corners[1].x + corners[2].x) / 3, my = (corners[0].y + corners[1].y + corners[2].y) / 3;
  w.change('e', (st) => { st.surface.edits = [{ k: 'tri', pts: corners }]; });
  const edited = w.eg().surface;
  ok(edited.elevationAt(mx, my) === null, 'the edit takes a triangle out', edited.stats().area2d);
  const c = SO.offsetTin(edited.toFaces(), -0.3), cid = w.addExtraSurfaces('o', [{ name: 'c', ...c, from: 'offset' }])[0], cs = w.extraBuilt(cid).surface;
  ok(near(cs.stats().area2d, edited.stats().area2d, 1e-6) && cs.elevationAt(mx, my) === null && cs.elevationAt(X0 + 85, Y0 + 50) === null, 'the copy has the hole and the boundary');
  // LandXML: the copy is written with the project's surfaces and read back
  const LX = await imp('landxml.js');
  const xml = LX.writeLandXml({ units: 'ft', surfaces: w.extraForExport().map((x) => ({ name: x.name, surface: x.surface })) });
  const back = LX.readLandXml(xml).surfaces.find((x) => x.name === 'c');
  ok(back && back.faces.length === c.faces.length, 'LandXML export and read back: the same triangles', back?.faces.length);
}
// time on a large surface (200,000 triangles), whole and cut
{
  const n = 317, pts = [], faces = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pts.push({ x: X0 + i, y: Y0 + j, z: Math.sin(i / 9) });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; faces.push([a, a + 1, a + n + 2], [a, a + n + 2, a + n + 1]); }
  let t = Date.now(); SO.offsetTin({ pts, faces }, -1); const t1 = Date.now() - t;
  const ring = Array.from({ length: 200 }, (_, k) => ({ x: X0 + 158 + 140 * Math.cos(k / 200 * 2 * Math.PI), y: Y0 + 158 + 140 * Math.sin(k / 200 * 2 * Math.PI) }));
  t = Date.now(); const r = SO.clipTin({ pts, faces }, ring); const t2 = Date.now() - t;
  console.log('  note ' + faces.length + ' triangles: offset ' + t1 + ' ms, cut to a 200-corner outline ' + t2 + ' ms (' + (r.faces?.length) + ' triangles)');
  ok(r.faces && near(area(r), 0.5 * 200 * 140 * 140 * Math.sin(2 * Math.PI / 200), 0.01) && manifold(r), 'a large cut has the right area', r.why || area(r));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
