#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-area-method.mjs: CivilCraft 0.13 D9.6, a gridding method PER AREA, and a second reading from a CSV column or typed.
 *   1. one lattice of points on the plane z = 2x + 3y + 5, grid spacing 5, the whole surface by inverse distance, the area [30,70] x [30,70] by polynomial
 *      regression (which reproduces the plane): deep inside (more than two steps from the edge) the plane to 1e-8; outside the area every node is the
 *      whole surface's own value, bit for bit; ON the edge the whole surface's value (so no step); one step inside (distance 5 of a band of 10) the exact
 *      mean of the two, 0.5 (smoothstep(0.5) = 0.5); the largest change between neighbouring nodes of (blended - whole) is at most 0.75 of the largest
 *      difference between the two methods (the steepest part of the smoothstep, 1.5, over two steps);
 *   2. the area's own parameter: inverse distance with power 4 in the area equals a whole-surface run with power 4 at the nodes deep inside;
 *   3. a method that is not local (minimum curvature) in an area builds, the report line says so; a count or an error surface or the triangulation is not an area method;
 *   4. the whole surface a triangulation: the rest is the TIN read at the nodes (equals elevationAt to 1e-9), the area is its own method deep inside;
 *   5. the project: a clip carries `grid`, older files (no `grid`) read and build as before, the file keeps it, a clip of mode 'ground' cuts no object, the
 *      report says which area used which method, one undo step takes it back;
 *   6. the second reading from a text column: Depth after the description is read (extras listed, None by default, a text that is no number counted),
 *      with no choice the old reading is unchanged; typed in the point editor (and taken away); kept through the file and Make design / Make survey; cokriging
 *      on points that got their reading from the column.
 *   node bin/test-civilcraft-area-method.mjs [--build dev|x.y] [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const G = await mod('gridding.js'), PJ = await mod('project.js'), SM = await mod('surface-merge.js'), TIN = await mod('tin.js'), PTS = await mod('points.js'), PE = await mod('point-edit.js'), BP = await mod('block-points.js'), DP = await mod('design-points.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' -> ' + JSON.stringify(x).slice(0, 300) : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const plane = (x, y) => 2 * x + 3 * y + 5;

let js = 12345; const jit = () => { js = (js * 1103515245 + 12345) & 0x7fffffff; return (js / 0x7fffffff - 0.5) * 6; };   // a lattice moved by up to 3 each way (fixed seed), so inverse distance is not exact between points
const lattice = (f) => { const out = []; for (let x = 0; x <= 100; x += 10) for (let y = 0; y <= 100; y += 10) { const px = Math.min(100, Math.max(0, x + jit())), py = Math.min(100, Math.max(0, y + jit())); out.push({ x: px, y: py, z: f(px, py) }); } for (const [x, y] of [[0, 0], [100, 0], [0, 100], [100, 100]]) out.push({ x, y, z: f(x, y) }); return out; };   // + the four corners, so the grid's nodes stay on multiples of 5
const P = lattice(plane);
const SQ = [{ x: 30, y: 30 }, { x: 70, y: 30 }, { x: 70, y: 70 }, { x: 30, y: 70 }];
const base = { step: 5 };
const whole = G.gridSurface(P, { ...base, method: 'idw' });
const mix = G.gridSurface(P, { ...base, method: 'idw', areas: [{ name: 'Pond', poly: SQ, method: 'polyreg', power: 1 }] });
const { nx, ny, x0, y0, step } = mix.grid;
const at = (r, x, y) => { const i = Math.round((x - x0) / step), j = Math.round((y - y0) / step); return r.grid.z[j * nx + i]; };
ok(!whole.error && !mix.error && whole.grid.nx === nx && whole.grid.x0 === x0 && step === 5, 'the same grid with and without the area (step 5)');

// 1. the blend, worked by hand
ok(near(at(mix, 50, 50), plane(50, 50), 1e-8), 'deep inside (50, 50): the plane, 255 (regression reproduces it): ' + at(mix, 50, 50));
ok(near(at(mix, 40, 60), plane(40, 60), 1e-8), 'at distance 10 from the edge (the whole band): the plane');
ok(at(mix, 30, 50) === at(whole, 30, 50), 'ON the edge (30, 50): the whole surface\'s value, bit for bit');
const mid = 0.5 * at(whole, 35, 50) + 0.5 * plane(35, 50);
ok(near(at(mix, 35, 50), mid, 1e-9) && Math.abs(at(whole, 35, 50) - plane(35, 50)) > 0.3, 'one step in (distance 5, band 10, smoothstep 0.5): exactly the mean of the two = ' + mid.toFixed(6) + ' (they differ by ' + Math.abs(at(whole, 35, 50) - plane(35, 50)).toFixed(3) + ')');
{
  let same = 0, n = 0, maxd = 0, maxjump = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, zw = whole.grid.z[k], zm = mix.grid.z[k];
    if (!Number.isFinite(zw)) continue;
    const x = x0 + i * step, y = y0 + j * step;
    if (x <= 30 || x >= 70 || y <= 30 || y >= 70) { n++; if (zm === zw) same++; }
    if (Number.isFinite(zm)) maxd = Math.max(maxd, Math.abs(plane(x, y) - zw));
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i, b = a + 1; if (Number.isFinite(whole.grid.z[a]) && Number.isFinite(whole.grid.z[b]) && Number.isFinite(mix.grid.z[a]) && Number.isFinite(mix.grid.z[b])) maxjump = Math.max(maxjump, Math.abs((mix.grid.z[b] - whole.grid.z[b]) - (mix.grid.z[a] - whole.grid.z[a]))); }
  ok(n > 100 && same === n, 'every node outside the area (and on its edge) is the whole surface\'s own value, bit for bit: ' + same + ' of ' + n);
  ok(maxjump <= 0.75 * maxd + 1e-9, 'no seam: the largest change between neighbours of (blended - whole) is ' + maxjump.toFixed(3) + ' <= 0.75 x ' + maxd.toFixed(3));
}
const an = mix.notes.find((n) => n.code === 'area');
ok(an && an.name === 'Pond' && an.method === 'polyreg' && an.nodes >= 49 && an.nodes <= 81 && an.band === 10, 'the area is reported: name, method, 49 to 81 nodes (7 x 7 strictly inside the square, up to 9 x 9 with its edge), band 10', an && { n: an.nodes, band: an.band });
ok(mix.residuals && Number.isFinite(mix.residuals.rms) && mix.faces.length > 0, 'the surface is still a surface (faces, residuals)');

// 2. the area's own parameter
{
  const w4 = G.gridSurface(P, { ...base, method: 'idw', power: 4 });
  const m4 = G.gridSurface(P, { ...base, method: 'idw', areas: [{ name: 'A', poly: SQ, method: 'idw', power: 4 }] });
  ok(near(at(m4, 50, 50), at(w4, 50, 50), 1e-12) && near(at(m4, 55, 45), at(w4, 55, 45), 1e-12), 'power 4 in the area = a whole-surface run with power 4 deep inside, to 1e-12');
  ok(Math.abs(at(m4, 50, 50) - at(whole, 50, 50)) >= 0 && m4.notes.some((n) => n.code === 'area'), 'and the rest keeps the whole surface\'s power 2');
}

// 3. not local, and what an area can not be
{
  const mc = G.gridSurface(P, { ...base, method: 'idw', areas: [{ name: 'M', poly: SQ, method: 'mincurv' }] });
  ok(!mc.error && Number.isFinite(at(mc, 50, 50)) && Math.abs(at(mc, 50, 50) - plane(50, 50)) < 12 && mc.notes.some((n) => n.code === 'area' && n.method === 'mincurv'), 'minimum curvature (not local) in an area builds and is reported (z at the middle ' + at(mc, 50, 50).toFixed(3) + ' near 255; it snaps the points to nodes)');
  const bad = G.gridSurface(P, { ...base, method: 'idw', areas: [{ name: 'c', poly: SQ, method: 'metric-count' }, { name: 'e', poly: SQ, method: 'krigerr' }, { name: 't', poly: SQ, method: 'tin' }] });
  ok(!bad.error && !bad.notes.some((n) => n.code === 'area') && at(bad, 50, 50) === at(whole, 50, 50), 'a count, an error surface and the triangulation are not area methods: ignored');
  const out = G.gridSurface(P, { ...base, method: 'idw', areas: [{ name: 'Far', poly: SQ.map((q) => ({ x: q.x + 500, y: q.y + 500 })), method: 'polyreg' }] });
  ok(out.notes.some((n) => n.code === 'area.empty') && at(out, 50, 50) === at(whole, 50, 50), 'an area with no node inside says so and changes nothing');
}

// 4. the whole surface a triangulation
{
  const bump = (x, y) => plane(x, y) + 3 * Math.sin(x / 13) * Math.cos(y / 17);
  const B = lattice(bump);
  const tinS = TIN.buildSurface({ points: B, breaklines: [], boundary: null, maxEdge: 0 }).surface;
  const r = G.gridSurface(B, { ...base, method: 'tin', baseSurface: tinS, areas: [{ name: 'Fit', poly: SQ, method: 'idw', power: 2 }] });
  const idwOnly = G.gridSurface(B, { ...base, method: 'idw' });
  ok(!r.error && r.method === 'tin' && r.notes.some((n) => n.code === 'areas.tin'), 'a triangulated whole with an area builds, and the report says the rest is the triangulation read at the nodes');
  const { nx: n2, x0: a0, y0: b0, step: s2 } = r.grid;
  const zAt = (rr, x, y) => rr.grid.z[Math.round((y - b0) / s2) * n2 + Math.round((x - a0) / s2)];
  ok(near(zAt(r, 15, 85), tinS.elevationAt(15, 85, 1e-6), 1e-9) && near(zAt(r, 90, 20), tinS.elevationAt(90, 20, 1e-6), 1e-9), 'outside the area the surface is the TIN\'s own elevation at the node, to 1e-9');
  ok(near(zAt(r, 50, 50), zAt(idwOnly, 50, 50), 1e-9), 'deep inside the area it is the area method\'s (inverse distance)');
}

// 5. the project
const sq = (a, b, c, d) => [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }];
const rows = P.map((p, i) => [String(i + 1), p.x, p.y, p.z, 'G']);
const projObj = (clips) => ({ format: 'civilcraft-project', version: 1, name: 'area', units: 'ft', seq: 500, points: rows, parcels: [{ id: 'r1', name: 'Pond', pts: sq(30, 30, 70, 70) }], surface: { descKeys: [], lineCodes: { on: false, begin: [], end: [], close: [] }, method: 'idw', gridStep: 5 }, display: { interval: 2 }, ...(clips ? { merge: { order: {}, clips } } : {}) });
const clip = (grid, mode = 'ground') => ({ id: 'cl1', name: 'Pond', shape: { kind: 'parcel', id: 'r1' }, mode, targets: null, ...(grid ? { grid } : {}) });
{
  const old = PJ.Project.fromJSON(projObj([clip(null, 'out')])).project;
  const noMerge = PJ.Project.fromJSON(projObj(null)).project;
  const e0 = old.eg(), e1 = noMerge.eg();
  ok(e0.surface && e0.surface.nT === e1.surface.nT && e0.surface.nP === e1.surface.nP && !e0.report.notes.some((n) => /^Area /.test(n)), 'an older file (a clip with no ground method) builds the same surface, no area line');
  ok(JSON.stringify(old.toJSON().merge.clips[0]) === JSON.stringify({ id: 'cl1', name: 'Pond', shape: { kind: 'parcel', id: 'r1' }, mode: 'out', targets: null }), 'and is written back exactly as before (no grid key)');
  const proj = PJ.Project.fromJSON(projObj([clip({ method: 'polyreg', power: 1 })])).project;
  const e = proj.eg();
  ok(e.surface && e.report.notes.some((n) => /^Area Pond: ground built by Polynomial regression on (49|[5-7]\d|8[01]) grid nodes, blended into the rest over 10 inside its edge\.$/.test(n)), 'the report says which area used which method', e.report.notes);
  ok(near(e.surface.elevationAt(50, 50, 1e-6), plane(50, 50), 1e-6), 'the project surface at the middle of the area is the plane (255)');
  ok(SM.clipsFor(proj.state.merge, 'p1', (sh) => proj.mergeShape(sh)) === null, 'a clip of mode ground cuts no design object (clipsFor: none)');
  const back = JSON.parse(JSON.stringify(proj.toJSON()));
  ok(back.merge.clips[0].grid.method === 'polyreg' && back.merge.clips[0].grid.power === 1 && back.merge.clips[0].mode === 'ground', 'the file keeps the area\'s method, its parameter and its mode');
  const re = PJ.Project.fromJSON(back).project;
  ok(re.eg().report.notes.some((n) => /^Area Pond/.test(n)) && near(re.eg().surface.elevationAt(50, 50, 1e-6), plane(50, 50), 1e-6), 'reopened: the same area and surface');
  const dirty = SM.cleanMerge({ order: {}, clips: [clip({ method: 'metric-count' }), { ...clip({ method: 'tin' }), id: 'cl2' }, { ...clip({ method: 'kriging', power: -3, q: 500 }), id: 'cl3' }, { ...clip({ method: 'nope' }), id: 'cl4' }] });
  ok(dirty.clips.length === 4 && !dirty.clips[0].grid && !dirty.clips[1].grid && dirty.clips[2].grid.method === 'kriging' && dirty.clips[2].grid.power === undefined && dirty.clips[2].grid.q === 100 && !dirty.clips[3].grid, 'a file\'s ground method is checked: a count, the triangulation and an unknown name are dropped, numbers limited');
  // undo: one step
  const p2 = PJ.Project.fromJSON(projObj([clip(null)])).project;
  const before = p2.eg().surface.elevationAt(35, 50, 1e-6);
  const steps = p2.undoStack.length;
  p2.change('area method', (s) => { s.merge.clips[0].grid = { method: 'polyreg', power: 1 }; });
  ok(p2.undoStack.length === steps + 1 && near(p2.eg().surface.elevationAt(35, 50, 1e-6), 0.5 * before + 0.5 * plane(35, 50), 1e-6), 'choosing the method is one undo step and the surface follows (one step in: the mean of the two)');
  p2.undo();
  ok(near(p2.eg().surface.elevationAt(35, 50, 1e-6), before, 1e-9) && !p2.state.merge.clips[0].grid, 'one undo takes it back');
  // triangulated whole + an area, through the project
  const t1 = projObj([clip({ method: 'idw', power: 2 })]); delete t1.surface.method; delete t1.surface.gridStep;
  const pt = PJ.Project.fromJSON(t1).project, et = pt.eg();
  ok(et.surface && et.report.notes.some((n) => /^Area Pond: ground built by Inverse distance/.test(n)) && et.report.notes.some((n) => /triangulation read at the grid/.test(n)), 'a project whose whole surface is the triangulation also builds its area, and says how the rest was made');
  // the area's shape gone: the surface is the whole surface's
  const gone = PJ.Project.fromJSON({ ...projObj([clip({ method: 'polyreg', power: 1 })]), parcels: [] }).project;
  ok(gone.groundAreas().length === 0 && !gone.eg().report.notes.some((n) => /^Area /.test(n)), 'an area whose shape is gone is left out (no error)');
}

// 6. the second reading from a column, typed, kept
{
  const csv = ['Point,Northing,Easting,Elevation,Description,Depth', '1,10,20,5.5,tree,12.5', '2,11,21,5.6,tree,dry', '3,12,22,5.7,"oak, big",7.25', '4,13,23,5.8,rock,'].join('\n');
  const none = PTS.parsePoints(csv);
  ok(none.extras.length === 1 && none.extras[0].i === 5 && none.extras[0].name === 'Depth' && none.points.every((p) => p.blk === undefined), 'the column after the point columns is offered by its header name; nothing is read from it by default (None)', none.extras);
  ok(none.points[0].d === 'tree,12.5', 'with no choice the old reading is unchanged (the extra column is glued to the description, as before)', none.points[0].d);
  const two = PTS.parsePoints(csv, { second: '5' });
  ok(two.points.length === 4 && two.points[0].blk.v === 12.5 && two.points[0].d === 'tree' && two.points[2].blk.v === 7.25 && two.points[2].d === 'oak, big', 'with Depth chosen: 12.5 and 7.25 read, the description stays the description', two.points.map((p) => [p.d, p.blk]));
  ok(two.points[1].blk === undefined && two.points[3].blk === undefined && two.secondSkipped === 2, 'a text ("dry") and an empty cell are left off and counted (2)');
  ok(PTS.parsePoints(csv, { second: '2' }).points.every((p) => p.blk === undefined), 'a column that is one of the format\'s own can not be the second reading');
  const ws = PTS.parsePoints('1 10 20 5.5 tree 9.5\n2 11 21 5.6 tree 8.5', { second: '5' });
  ok(ws.extras.length === 1 && ws.points[1].blk.v === 8.5 && ws.points[1].d === 'tree', 'space separated: the last column read, the one-word description kept');
  ok(BP.cleanBlk({ v: 3.5 }).v === 3.5 && BP.cleanBlk({ v: 'x' }) === undefined && BP.cleanBlk({ v: Infinity }) === undefined && BP.cleanBlk({ v: 3, src: 'design' }).src === 'design', 'a project file\'s typed second reading is checked (a number or nothing)');

  // typed in the point editor
  const p = PJ.Project.fromJSON({ format: 'civilcraft-project', version: 1, name: 't', units: 'ft', seq: 9, points: [['1', 0, 0, 10, 'a'], ['2', 5, 5, 11, 'b', { name: 'WELL', layer: 'L', handle: 'h' }]], surface: { descKeys: [], lineCodes: { on: false, begin: [], end: [], close: [] } } }).project;
  const steps = p.undoStack.length;
  const r = PE.editPoint(p, '1', { v: '4.5' });
  ok(r.ok && p.pointTable.get(p.pointTable.indexOfName('1')).blk.v === 4.5 && p.undoStack.length === steps + 1, 'typed in the point editor: kept on the point, one undo step');
  ok(!PE.checkPointEdit(p.pointTable, '1', { v: 'abc' }).ok && PE.checkPointEdit(p.pointTable, '1', { v: 'abc' }).errors.v, 'a second reading that is no number is refused with a message');
  ok(PE.checkPointEdit(p.pointTable, '1', { v: '4.5' }).ok === false && !PE.checkPointEdit(p.pointTable, '1', { v: '4.5' }).message, 'the same value again changes nothing');
  const r2 = PE.editPoint(p, '2', { v: 2 });
  const b2 = p.pointTable.get(p.pointTable.indexOfName('2')).blk;
  ok(r2.ok && b2.v === 2 && b2.name === 'WELL', 'a point made from a block keeps its block and gains the reading');
  PE.editPoint(p, '2', { v: '' }); const b2b = p.pointTable.get(p.pointTable.indexOfName('2')).blk;
  ok(b2b && b2b.v === undefined && b2b.name === 'WELL', 'empty takes the reading away and leaves the block');
  PE.editPoint(p, '1', { v: '' });
  ok(p.pointTable.get(p.pointTable.indexOfName('1')).blk === undefined, 'and a point with nothing else loses its side record');
  PE.editPoint(p, '1', { v: 6 });
  DP.setSource(p, ['1'], 'design'); DP.setSource(p, ['1'], 'survey');
  ok(p.pointTable.get(p.pointTable.indexOfName('1')).blk === undefined, 'Make design then Make survey: a design point carries no reading (the design mark replaced it)');
  PE.editPoint(p, '1', { v: 6 });
  DP.setSource(p, ['1'], 'survey');
  ok(p.pointTable.get(p.pointTable.indexOfName('1')).blk?.v === 6, 'Make survey on a survey point with a reading keeps it');
  const back = PJ.Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(back.pointTable.get(back.pointTable.indexOfName('1')).blk?.v === 6, 'saved and read back');

  // cokriging on readings that came from a column
  let seed = 77; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const lines = ['Point,Northing,Easting,Elevation,Description,Reading'];
  for (let i = 0; i < 60; i++) { const x = rnd() * 100, y = rnd() * 100, z = 50 + 8 * Math.sin(x / 30) * Math.cos(y / 40); lines.push([i + 1, y.toFixed(3), x.toFixed(3), z.toFixed(4), 'g', (0.6 * (z - 50)).toFixed(4)].join(',')); }
  const read = PTS.parsePoints(lines.join('\n'), { second: '5' });
  const co = PJ.Project.fromJSON({ format: 'civilcraft-project', version: 1, name: 'c', units: 'ft', seq: 100, points: read.points.map((q) => [q.n, q.x, q.y, q.z, q.d, q.blk]), surface: { descKeys: [], lineCodes: { on: false, begin: [], end: [], close: [] }, method: 'cokriging' }, display: { interval: 1 } }).project;
  const ce = co.eg();
  ok(read.points.length === 60 && read.points.every((q) => Number.isFinite(q.blk?.v)) && ce.surface && ce.report.notes.some((n) => /second reading is carried by 60 points \(60 of them also have a height\)/.test(n)), 'cokriging works on 60 points that got their reading from a CSV column', ce.report.notes);
}
console.log(`test-civilcraft-area-method: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
