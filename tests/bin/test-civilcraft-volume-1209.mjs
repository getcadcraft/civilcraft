#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-volume-1209.mjs — MW.284 Volume between two surfaces, DOM-free, in Node.
 *   node bin/test-civilcraft-volume-1209.mjs [--build dev] [--verbose]
 *
 * Hand-calculable cases (tolerance 1e-9 for the exact method, a stated one for the grid):
 *   two planes   base z = 0 on 10 x 10, comparison z = 0.1 x − 0.5: fill 12.5, cut 12.5, net 0, each over 50 area, largest 0.5; a different diagonal gives the same
 *   pyramid      apex 3 over a flat 10 x 10 base: fill 100 (1/3 · base · height). Base lowered by 1: the zero line is a square of half side 3.75:
 *                fill 56.25, cut 56.25 − 100/3 = 22.91666…
 *   outlines     a rectangle (convex) and an L (not convex) of known area for a constant difference of 1
 *   grid         cell 0.1: within 0.02 of the planes; the same cut and fill as the Earthwork block's own grid (grading.js gridVolume)
 *   factors      shrink and swell change usable / loose and never cut and fill
 *   swap         base and comparison swapped swaps cut and fill
 *   far away     the same shapes 5,000,000 away: the same volumes (1e-6)
 *   project      choices, one undo step, saved and reopened, a file with none has no key, junk cleaned, updates when a surface changes, the proposed ground
 *                against the existing ground within 2% of the grid method, the CSV read back
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const { surfaceFromFaces } = await imp('tin.js');
const SV = await imp('surface-volume.js');
const { gridVolume } = await imp('grading.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);

const surf = (pts, faces) => surfaceFromFaces({ pts: pts.map(([x, y, z]) => ({ x, y, z })), faces }).surface;
/** A 10 x 10 square at (ox, oy) as two triangles, heights from f(x, y) at the corners; diag flips the diagonal. */
const square = (f, { ox = 0, oy = 0, diag = 0, size = 10 } = {}) => {
  const c = [[0, 0], [size, 0], [size, size], [0, size]].map(([x, y]) => [x + ox, y + oy, f(x, y)]);
  return surf(c, diag ? [[0, 1, 3], [1, 2, 3]] : [[0, 1, 2], [0, 2, 3]]);
};
const pyramid = (apex, base, { ox = 0, oy = 0 } = {}) => surf([[ox, oy, base], [ox + 10, oy, base], [ox + 10, oy + 10, base], [ox, oy + 10, base], [ox + 5, oy + 5, apex]], [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]);
const flat = (z, o) => square(() => z, o);

section('Two planes');
{
  const base = flat(0), comp = square((x) => 0.1 * x - 0.5);
  const r = SV.compareSurfaces(base, comp);
  ok(r.ok && r.method === 'prism', 'worked out by triangle prisms');
  ok(near(r.fill, 12.5) && near(r.cut, 12.5), 'fill and cut are 12.5 each', [r.fill, r.cut]);
  ok(near(r.net, 0), 'net is 0');
  ok(near(r.fillArea, 50) && near(r.cutArea, 50) && near(r.area, 100), 'areas of cut and fill are 50 each', [r.cutArea, r.fillArea]);
  ok(near(r.maxCut, 0.5) && near(r.maxFill, 0.5), 'largest depth of cut and fill are 0.5');
  ok(r.zero.length >= 1 && r.zero.every(([a, , b]) => near(a, 5, 1e-9) && near(b, 5, 1e-9)), 'the line of no cut and no fill runs along x = 5', r.zero.slice(0, 3));
  const r2 = SV.compareSurfaces(square(() => 0, { diag: 1 }), square((x) => 0.1 * x - 0.5, { diag: 0 }));
  ok(near(r2.fill, 12.5) && near(r2.cut, 12.5), 'the other diagonal on the base gives the same');
  ok(r.pieces.length > 0 && r.pieces.every((p) => p.d.every((v) => Math.abs(v) <= 0.5 + 1e-12)), 'pieces carry the depth at their corners');
}

section('Pyramid');
{
  const r = SV.compareSurfaces(flat(0), pyramid(3, 0));
  ok(near(r.fill, 100) && near(r.cut, 0), 'a pyramid over a flat base is 100 fill and no cut', [r.fill, r.cut]);
  ok(near(r.maxFill, 3), 'its highest point is 3');
  const r2 = SV.compareSurfaces(flat(0), pyramid(3, -1));
  ok(near(r2.fill, 56.25) && near(r2.cut, 56.25 - 100 / 3), 'with the base lowered by 1: fill 56.25, cut 22.9167', [r2.fill, r2.cut]);
  ok(near(r2.net, 100 / 3), 'net is 33.33 (the volume above the plane at −1, less the 100 of the box)');
  const r3 = SV.compareSurfaces(pyramid(3, -1), flat(0));
  ok(near(r3.cut, r2.fill) && near(r3.fill, r2.cut), 'swapping base and comparison swaps cut and fill');
}

section('Outlines');
{
  const base = flat(0), comp = square((x) => 0.1 * x - 0.5);
  const rect = [{ x: 2, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 10 }, { x: 2, y: 10 }];
  const r = SV.compareSurfaces(base, comp, { region: [rect] });
  ok(near(r.fill, 4.5) && near(r.cut, 4.5), 'inside a rectangle: 4.5 and 4.5', [r.fill, r.cut]);
  const r0 = SV.compareSurfaces(base, comp, { region: [rect.slice().reverse()] });
  ok(near(r0.fill, 4.5), 'an outline drawn clockwise gives the same');
  const up = square(() => 1), L = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 4 }, { x: 4, y: 4 }, { x: 4, y: 10 }, { x: 0, y: 10 }];
  const rl = SV.compareSurfaces(base, up, { region: [L] });
  ok(near(rl.fill, 64) && near(rl.fillArea, 64) && near(rl.cut, 0), 'an L-shaped outline (not convex): 64 over 64 of area', [rl.fill, rl.fillArea]);
  const bow = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }];
  ok(SV.compareSurfaces(base, up, { region: [bow] }).why === 'outline', 'an outline that crosses itself is refused');
  ok(SV.compareSurfaces(base, up, { region: [[{ x: 50, y: 50 }, { x: 60, y: 50 }, { x: 60, y: 60 }]] }).why === 'empty', 'an outline off both surfaces says there is nothing');
  const far = square(() => 1, { ox: 20 });
  ok(SV.compareSurfaces(base, far).why === 'empty', 'surfaces that do not overlap say so');
  const half = square(() => 1, { ox: 5 });
  const rh = SV.compareSurfaces(base, half);
  ok(near(rh.fill, 50) && near(rh.area, 50), 'only where both exist is counted (the overlap of 5 x 10)', [rh.fill, rh.area]);
}

section('Grid cells');
{
  const base = flat(0), comp = square((x) => 0.1 * x - 0.5);
  const g = SV.compareSurfaces(base, comp, { method: 'grid', cell: 0.1 });
  ok(g.method === 'grid' && near(g.cell, 0.1) && g.cells === 10000, 'a typed cell size is used and says how many cells', [g.cell, g.cells]);
  ok(near(g.cut, 12.5, 0.02) && near(g.fill, 12.5, 0.02), 'close to the exact numbers', [g.cut, g.fill]);
  const gp = SV.compareSurfaces(flat(0), pyramid(3, 0), { method: 'grid', cell: 0.05 });
  ok(near(gp.fill, 100, 1), 'a pyramid by grid is within 1 of 100', gp.fill);
  const auto = SV.compareSurfaces(base, comp, { method: 'grid' });
  ok(auto.cell > 0 && auto.cells > 1000, 'with no cell size one is chosen', [auto.cell, auto.cells]);
  const gv = gridVolume(base, comp, { cell: 0.1 });
  ok(near(g.cut, gv.cut, 1e-9) && near(g.fill, gv.fill, 1e-9) && g.cells === gv.cells, 'the same cut and fill as the Earthwork grid', [g.cut, gv.cut]);
  const huge = SV.compareSurfaces(base, comp, { method: 'grid', cell: 0.0001, keep: false });
  ok(huge.raised === true && huge.cell > 0.0001, 'a cell size that would need too many cells is raised and says so');
}

section('Shrink and swell');
{
  const r = SV.compareSurfaces(flat(0), pyramid(3, -1), { shrink: 10, swell: 25 });
  ok(near(r.cut, 56.25 - 100 / 3) && near(r.fill, 56.25), 'cut and fill in place do not change');
  ok(near(r.usable, 0.9 * r.cut) && near(r.loose, 1.25 * r.cut), 'usable after shrink 10% and loose after swell 25%');
  ok(near(r.netAfterShrink, r.usable - r.fill), 'net after shrink is usable cut minus fill');
  const z = SV.compareSurfaces(flat(0), pyramid(3, -1));
  ok(z.shrink === 0 && z.swell === 0 && near(z.usable, z.cut) && near(z.loose, z.cut), 'no factors: nothing changes');
  const bad = SV.compareSurfaces(flat(0), pyramid(3, -1), { shrink: -5, swell: 'x' });
  ok(bad.shrink === 0 && bad.swell === 0, 'junk factors are taken as none');
}

section('Far from the origin');
{
  const o = { ox: 5000000, oy: 4000000 };
  const r = SV.compareSurfaces(square(() => 0, o), square((x) => 0.1 * x - 0.5, o));
  ok(near(r.fill, 12.5, 1e-6) && near(r.cut, 12.5, 1e-6), 'a state-plane position gives the same volumes', [r.fill, r.cut]);
  const p = SV.compareSurfaces(flat(0, o), pyramid(3, -1, o));
  ok(near(p.fill, 56.25, 1e-6) && near(p.cut, 56.25 - 100 / 3, 1e-6), 'and the pyramid', [p.fill, p.cut]);
  const gz = SV.compareSurfaces(flat(0, o), square((x) => 0.1 * x - 0.5, o), { method: 'grid', cell: 0.1 });
  ok(near(gz.cut, 12.5, 0.02), 'and by grid');
}

section('Triangles of different shapes');
{
  // two irregular TINs of the same plane pair: any triangulation of planes gives the same volume
  const f = (x, y) => 0.03 * x - 0.02 * y + 1, h = (x, y) => 0.01 * x + 0.04 * y + 0.5;
  const P = [[0, 0], [10, 0], [10, 10], [0, 10], [3, 4], [7, 6], [5, 5], [2, 8], [8, 2]];
  const A = surf(P.map(([x, y]) => [x, y, f(x, y)]), [[0, 1, 8], [1, 2, 5], [2, 3, 7], [3, 0, 4], [0, 8, 4], [8, 1, 5], [4, 8, 6], [8, 5, 6], [5, 2, 7], [5, 7, 6], [7, 3, 4], [4, 6, 7]]);
  const B = square(h, { diag: 1 });
  const r = SV.compareSurfaces(A, B);
  // exact: d = h − f is a plane over the square; integrate by the corners' formula on the two sides of its zero line, with a fine grid as the reference
  const ref = SV.compareSurfaces(A, B, { method: 'grid', cell: 0.02, keep: false });
  ok(near(r.fill, ref.fill, 0.05) && near(r.cut, ref.cut, 0.05), 'an irregular base against a square comparison agrees with a fine grid', [r.fill, ref.fill, r.cut, ref.cut]);
  ok(near(r.fill - r.cut, ((h(0, 0) + h(10, 0) + h(10, 10) + h(0, 10)) / 4 - (f(0, 0) + f(10, 0) + f(10, 10) + f(0, 10)) / 4) * 100, 1e-9), 'net equals the mean difference of the planes × the area (exact)', [r.fill - r.cut]);
}

section('Depth bands');
{
  const b = SV.bands(3, 3);
  ok(b.step === 1 && b.edges.join() === '-3,-2,-1,0,1,2,3', 'a tidy step reaches the largest depth', b);
  ok(SV.bandOf(b, -0.2) === -1 && SV.bandOf(b, 0.2) === 0 && SV.bandOf(b, 2.9) === 2 && SV.bandOf(b, 99) === 2 && SV.bandOf(b, -99) === -3, 'a depth finds its band');
  const c = SV.bands(0, 0.4);
  ok(c.step === 0.1 && c.nc === 1 && c.nf === 4, 'only fill: one cut band is kept for the legend', c);
}

section('The table as CSV');
{
  const r = SV.compareSurfaces(flat(0), pyramid(3, -1), { shrink: 10, swell: 25 });
  const csv = SV.volumeCsv(r, { title: 'Test, "quoted"', base: 'Existing ground', comp: 'Survey = 2', outline: 'None', method: 'Triangle prisms', unitLen: 'ft', unitVol: 'cu ft', unitArea: 'sq ft', date: '2026-12-09' });
  const rows = SV.parseCsv(csv), get = (k) => rows.find((x) => x[0] === k);
  ok(rows[0].join('|') === 'Item|Value|Unit', 'a header row');
  ok(get('Title')[1] === 'Test, "quoted"', 'a comma and quotes in a name survive', get('Title'));
  ok(near(Number(get('Cut')[1]), r.cut, 5e-5) && near(Number(get('Fill')[1]), r.fill, 5e-5) && near(Number(get('Net (fill minus cut)')[1]), r.net, 5e-5), 'cut, fill and net read back to 4 decimals');
  ok(get('Cut')[2] === 'cu ft' && get('Cut area')[2] === 'sq ft' && get('Largest depth of cut')[2] === 'ft', 'units in their own column');
  ok(near(Number(get('Shrink')[1]), 10) && near(Number(get('Loose cut after swell')[1]), r.loose, 5e-5), 'shrink and swell are in the table');
  ok(rows.every((x) => x.length === 3), 'every row has three cells');
  ok(SV.parseCsv(SV.volumeCsv(r, { title: '=1+1', base: 'a', comp: 'b', outline: '', method: 'm', unitLen: 'ft', unitVol: 'v', unitArea: 'a' })).find((x) => x[0] === 'Title')[1] === "'=1+1", 'a name that looks like a formula is read back with the guard in front (quoted in the file)');
  ok(/'=1\+1/.test(SV.volumeCsv(r, { title: '=1+1', base: 'a', comp: 'b', outline: '', method: 'm', unitLen: 'ft', unitVol: 'v', unitArea: 'a' })), 'and carries the formula guard in the file');
}

section('In a project');
const plane = (x, y) => 100 + 0.02 * x + 0.01 * y;
function world() {
  const p = new Project();
  const pts = []; let n = 1;
  for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) pts.push({ n: String(n++), x: i * 10, y: j * 10, z: plane(i * 10, j * 10), d: 'GND' });
  p.setPoints(pts, 'grid');
  return p;
}
const reopen = (p) => Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
{
  const p = world();
  ok(!('volSurfaces' in p.toJSON()), 'a project with none writes no volSurfaces key');
  ok(p.volChoices().map((c) => c.key).join() === 'eg', 'only the existing ground to start with');
  // a survey of another date: the same ground 0.5 lower, as a TIN
  const g = p.eg().surface.toFaces();
  const ids = p.addExtraSurfaces('Add survey', [{ name: 'Survey 2', pts: g.pts.map((q) => ({ ...q, z: q.z - 0.5 })), faces: g.faces }]);
  ok(ids.length === 1 && p.volChoices().map((c) => c.key).join() === 'eg,' + ids[0], 'an extra surface is a choice', p.volChoices());
  const r = p.volCompare({ base: 'eg', comp: ids[0], method: 'prism' });
  ok(r.ok && near(r.cut, 0.5 * 80 * 80, 1e-6) && near(r.fill, 0), 'a survey 0.5 lower over 80 x 80: cut 3200', [r.cut, r.fill]);
  const steps = p.undoStack.length;
  const id = p.addVolSurface('Keep volume surface', { name: 'EG to Survey 2', base: 'eg', comp: ids[0], method: 'prism', shrink: 5 });
  ok(/^vs\d+$/.test(id) && p.volSurfaces().length === 1, 'kept with an id');
  ok(p.undoStack.length === steps + 1, 'ONE undo step');
  ok(near(p.volResult(id).usable, 0.95 * 3200, 1e-6), 'its result carries the shrink');
  const q = reopen(p);
  ok(q.volSurfaces().length === 1 && q.volSurfaces()[0].shrink === 5 && q.volSurfaces()[0].name === 'EG to Survey 2', 'kept through Save and reopen');
  ok(near(q.volResult(id).cut, 3200, 1e-6), 'and worked out again on the reopened project');
  ok(JSON.stringify(Object.keys(p.toJSON().volSurfaces[0]).sort()) === JSON.stringify(['base', 'comp', 'id', 'method', 'name', 'shrink', 'show'].sort()), 'only the definition is written, never triangles', Object.keys(p.toJSON().volSurfaces[0]));
  // a change in either surface updates the result
  const g2 = p.eg().surface.toFaces();
  p.addExtraSurfaces('Add another', [{ name: 'Lower', pts: g2.pts.map((q2) => ({ ...q2, z: q2.z - 1 })), faces: g2.faces }]);
  p.setVolSurface('Compare', id, { comp: p.volChoices().at(-1).key });
  ok(near(p.volResult(id).cut, 1.0 * 6400, 1e-6), 'compared with another surface: cut 6400');
  p.undo();
  ok(near(p.volResult(id).cut, 3200, 1e-6), 'undo puts the old comparison back');
  const cnt = p.volSurfaces().length;
  p.setVolSurface('Hide', id, { show: false });
  ok(p.volSurfaces()[0].show === false && reopen(p).volSurfaces()[0].show === false, 'hidden stays hidden through Save and reopen');
  p.removeVolSurface('Remove', id);
  ok(cnt === 1 && p.volSurfaces().length === 0 && !('volSurfaces' in p.toJSON()), 'removed, and the key is gone');
  p.undo();
  ok(p.volSurfaces().length === 1, 'a removal is one undo step');
  // the ground changes: the result follows
  const base0 = p.volResult(id).cut;
  p.setPoints(p.points.map((pt) => ({ ...pt, z: pt.z + 1 })), 'grid');
  ok(near(p.volResult(id).cut, base0 + 80 * 80 * 1, 1e-6), 'when the base ground changes the volume surface is worked out again', [base0, p.volResult(id).cut]);
  // a surface that is gone
  p.removeExtraSurface(ids[0]);
  ok(p.volResult(id)?.why === 'nosurface', 'a comparison with a surface that was removed says so, and keeps the definition', p.volResult(id));
  ok(p.volSurfaces().length === 1, 'the definition stays');
}
{
  const p = world();
  // outlines
  p.change('Parcel', (s) => { (s.parcels || (s.parcels = [])).push({ id: 'pc7', name: 'Lot 7', pts: [{ x: 10, y: 10 }, { x: 40, y: 10 }, { x: 40, y: 40 }, { x: 10, y: 40 }] }); });
  const g = p.eg().surface.toFaces();
  const ids = p.addExtraSurfaces('Add survey', [{ name: 'S', pts: g.pts.map((q) => ({ ...q, z: q.z + 2 })), faces: g.faces }]);
  const o = p.volOutlines();
  ok(o.some((x) => x.key === 'pcpc7' && x.name === 'Lot 7'), 'a parcel is an outline', o.map((x) => x.key));
  const r = p.volCompare({ base: 'eg', comp: ids[0], method: 'prism', outline: 'pcpc7' });
  ok(near(r.fill, 2 * 900, 1e-6) && near(r.fillArea, 900, 1e-6), 'inside the parcel: fill 1800 over 900', [r.fill, r.fillArea]);
  ok(p.volCompare({ base: 'eg', comp: ids[0], method: 'prism', outline: 'pcgone' }).why === 'nooutline', 'an outline that is gone says so');
  // the proposed ground against the existing ground, prism against grid
  p.change('Pad', (s) => s.pads.push({ id: 'p1', name: 'Pad A', pts: [{ x: 20, y: 20 }, { x: 40, y: 20 }, { x: 40, y: 40 }, { x: 20, y: 40 }], z: 100.9, cut: 2, fill: 3 }));
  ok(p.volChoices().some((c) => c.key === 'fg'), 'the proposed ground is a choice once something grades');
  const e = p.volCompare({ base: 'eg', comp: 'fg', method: 'prism' });
  const v = p.volumes(0.2);
  ok(e.ok && e.cut > 0 && e.fill > 0, 'cut and fill between the existing and the proposed ground', [e.cut, e.fill]);
  ok(Math.abs(e.cut - v.cut) / v.cut < 0.02 && Math.abs(e.fill - v.fill) / v.fill < 0.02, 'within 2% of the Earthwork block (grid 0.2)', [e.cut, v.cut, e.fill, v.fill]);
  // junk
  const j = JSON.parse(JSON.stringify(p.toJSON()));
  j.volSurfaces = [{ id: 'vs1', name: 'ok\u0000x', base: 'eg', comp: 'fg', method: 'grid', cell: -3, shrink: 1e9, outline: '<script>' }, { id: 'zz', base: 'eg', comp: 'fg' }, { id: 'vs2', base: 'eg', comp: 'eg' }, { id: 'vs3', base: 'eg', comp: 'sf1', swell: 20, show: false, spots: true }, null, 5, { id: 'vs1', base: 'eg', comp: 'fg' }];
  const q = Project.fromJSON(j).project, vs = q.volSurfaces();
  ok(vs.length === 2 && vs[0].id === 'vs1' && vs[1].id === 'vs3', 'junk and repeats are left out', vs);
  ok(vs[0].method === 'grid' && !('cell' in vs[0]) && !('shrink' in vs[0]) && !('outline' in vs[0]) && !/\u0000/.test(vs[0].name), 'bad numbers and a bad outline are cleaned', vs[0]);
  ok(vs[1].swell === 20 && vs[1].show === false && vs[1].spots === true, 'good values are kept', vs[1]);
  // old file, no key
  const old = JSON.parse(JSON.stringify(world().toJSON())); delete old.volSurfaces;
  ok(Project.fromJSON(old).project.volSurfaces().length === 0, 'an old file opens with none');
}

section('FX.1205: cut area + fill area never exceed the overlap of the two surfaces; volumes match a fine hand sum');
{
  // two rolling grids of different extent and offset: base 0..300 x 0..200, comparison 60..420 x 40..260 -> overlap 240 x 160 = 38,400
  const grid = (x0, y0, w, h, nx, ny, f) => {
    const pts = [], faces = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (w * i) / nx, y = y0 + (h * j) / ny; pts.push([x, y, f(x, y)]); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; faces.push([a, b, d], [a, d, c]); }
    return surf(pts, faces);
  };
  const fb = (x, y) => 10 + 0.02 * x + 1.5 * Math.sin(x / 37) * Math.cos(y / 41);
  const fc = (x, y) => 10 + 0.02 * x + 1.5 * Math.sin(x / 37) * Math.cos(y / 41) + 0.8 * Math.sin((x + y) / 53) - 0.3;
  const base = grid(0, 0, 300, 200, 60, 40, fb), comp = grid(60, 40, 360, 220, 72, 44, fc);
  const overlap = 240 * 160;
  const r = SV.compareSurfaces(base, comp, { method: 'prism' });
  ok(r.ok && r.cutArea + r.fillArea <= overlap + 1e-6 && near(r.cutArea + r.fillArea, overlap, 1e-4), 'cut area + fill area = the overlap, not more', [r.cutArea, r.fillArea, overlap]);
  ok(r.cutArea < overlap && r.fillArea < overlap && r.cutArea > 0 && r.fillArea > 0, 'each on its own is less than the overlap', [r.cutArea, r.fillArea]);
  // an independent sum: bilinear-free midpoint sampling of the true height difference on a fine grid (both surfaces are piecewise-planar, so the
  // difference of the node-interpolated heights is what is sampled via compareSurfaces grid method at a fine cell)
  const g = SV.compareSurfaces(base, comp, { method: 'grid', cell: 1 });
  ok(near(g.cut, r.cut, r.cut * 0.01) && near(g.fill, r.fill, r.fill * 0.01), 'the grid method at cell 1 agrees within 1%', [g.cut, r.cut, g.fill, r.fill]);
  ok(near(g.cutArea + g.fillArea, overlap, overlap * 0.02), 'the grid areas add to the overlap within 2%', [g.cutArea, g.fillArea]);
  // a site outline smaller than the overlap bounds every area by the site
  const site = [{ x: 100, y: 60 }, { x: 300, y: 60 }, { x: 300, y: 180 }, { x: 100, y: 180 }];
  const rs = SV.compareSurfaces(base, comp, { method: 'prism', region: [site] });
  ok(rs.ok && near(rs.cutArea + rs.fillArea, 200 * 120, 1e-4), 'inside a site outline of 24,000 the areas add to 24,000', [rs.cutArea, rs.fillArea]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
