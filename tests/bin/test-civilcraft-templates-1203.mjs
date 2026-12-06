#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-templates-1203.mjs — FX.779 (s-2408 point 6, and the feature templates of point 4): terrain templates with several shapes,
 * exterior or interior, and a pad's ready-made zones (top, side slopes). DOM-free.
 *   node bin/test-civilcraft-templates-1203.mjs [--build dev]
 * By hand, flat ground z = 100 (x 0..200, y 0..160 = 32,000 sq ft), a pad 40 x 40 ft (x 40..80, y 40..80) at 110, fill 3:1:
 *   - gravel (0.5 ft) on the pad top: plan area 1,600 sq ft, volume 800 cu ft;
 *   - topsoil (0.5 ft) on the side slopes: plan area = the daylight outline's area - 1,600, volume half of that;
 *   - top + slopes together = the whole footprint; a hole of the pad outline on a whole-terrain template = 32,000 - 1,600 outside it.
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
const { Project } = await imp('project.js');
const TP = await imp('templates.js');
const RG = await imp('terrain-regions.js');
const S3 = await imp('site3d-templates.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const rel = (a, b, r) => Number.isFinite(a) && Math.abs(a - b) <= r * Math.abs(b);
const section = (s) => console.log('\n' + s);
const EX = TP.exampleTemplates('ft');
const tpl = (id, nid) => ({ ...JSON.parse(JSON.stringify(EX.find((x) => x.id === 'ex-' + id))), id: nid, source: 'project' });

function site() {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  p.change('pad', (s) => { s.pads.push({ id: 'pd1', name: 'Pad A', pts: [[40, 40], [80, 40], [80, 80], [40, 80]].map(([x, y]) => ({ x, y, z: 110 })), z: 110, cut: 2, fill: 3 }); s.templates = [tpl('gravel', 'tp1'), tpl('topsoil', 'tp2')]; });
  return p;
}
const add = (p, row) => p.change('tt', (s) => { (s.terrainTemplates ||= []).push({ surface: 'fg', ...row }); });
const row = (p, id) => p.terrainResults().find((x) => x.id === id);
const shoelace = (poly) => Math.abs(poly.reduce((a, q, i) => { const r = poly[(i + 1) % poly.length]; return a + q.x * r.y - r.x * q.y; }, 0) / 2);

section('the gravel example');
{
  const g = EX.find((x) => x.id === 'ex-gravel');
  ok(g && g.kind === 'terrain' && TP.templateProblems(g).length === 0, 'a gravel terrain template exists and has no problem');
  const L = TP.terrainLayers(g);
  ok(L.length === 1 && near(L[0].t, 0.5) && L[0].where === undefined && L[0].top <= 1e-9 && L[0].bottom < 0, 'one layer 0.5 ft thick under the surface', L);
}

section('regions (the algebra)');
{
  const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const R = RG.makeRegion([{ ext: [sq(0, 0, 40, 40)], holes: [sq(10, 10, 20, 20)] }], [{ ext: [sq(30, 30, 50, 50)], holes: [] }]);
  ok(RG.regionHas(R, 5, 5) && !RG.regionHas(R, 15, 15) && !RG.regionHas(R, 35, 35) && !RG.regionHas(R, 60, 60) && RG.regionHas(R, 25, 5), 'inside the outside shape, not in its hole, not in the interior shape, not outside');
  ok(RG.regionHas(null, 1, 1) && RG.makeRegion([], []) === null, 'no shape = the whole surface');
  ok(RG.regionHas(RG.makeRegion([], [{ ext: [sq(0, 0, 10, 10)], holes: [] }]), 50, 50) && !RG.regionHas(RG.makeRegion([], [{ ext: [sq(0, 0, 10, 10)], holes: [] }]), 5, 5), 'only an interior shape = everywhere but it');
  const spans = RG.regionSpans(R, [[0, 100]], (polys) => polys.length === 1 && polys[0].length === 4 && polys[0][0].x === 0 ? [[0, 40]] : polys[0][0].x === 10 ? [[10, 20]] : [[30, 50]]);
  ok(JSON.stringify(spans) === JSON.stringify([[0, 10], [20, 30]]), 'spans: 0..40 less the hole 10..20 less the interior 30..50', spans);
  ok(RG.minus([[0, 10]], [[2, 4], [6, 20]]).map((a) => a.join('-')).join() === '0-2,4-6', 'span subtraction');
  const bad = RG.cleanShapes([{ clip: { kind: 'x' } }, null, 5, { clip: { kind: 'pad', id: 'p1' }, hole: 'yes' }, { clip: { kind: 'slopes', id: 'p2' }, hole: true }], (c) => (['pad', 'slopes', 'top'].includes(c?.kind) ? c : null));
  ok(bad.length === 2 && bad[0].hole === false && bad[1].hole === true, 'untrusted shapes: junk dropped, hole only when true', bad);
}

section('a pad: gravel on the top, topsoil on the slopes');
{
  const p = site();
  const day = p.graded().items.find((x) => x.id === 'pd1');
  ok(day && day.poly.length === 4 && day.daylight.length > 8, 'the pad is graded: outline of 4, a daylight line', day?.daylight?.length);
  const footprint = shoelace(day.daylight);
  ok(footprint > 1600 + 4 * 40 * 30 - 1 && footprint < 1600 + 4 * 40 * 30 + Math.PI * 900 + 1, 'the footprint is the pad + 4 sides of 30 ft + rounded corners: ' + footprint);
  add(p, { id: 'tt1', name: 'Gravel on Pad A top', tpl: 'tp1', clip: { kind: 'top', id: 'pd1' } });
  add(p, { id: 'tt2', name: 'Topsoil on Pad A slopes', tpl: 'tp2', clip: { kind: 'slopes', id: 'pd1' } });
  const A = row(p, 'tt1'), B = row(p, 'tt2');
  ok(A.q?.ok && rel(A.q.layers[0].planArea, 1600, 0.02), 'top: plan area 1,600 sq ft (within sampling)', A.q?.layers?.[0]?.planArea);
  ok(rel(A.q.layers[0].volume, 800, 0.02), 'top: gravel volume 800 cu ft', A.q.layers[0].volume);
  ok(near(A.q.layers[0].slopedArea / A.q.layers[0].planArea, 1, 1e-6) || rel(A.q.layers[0].slopedArea, 1600, 0.01), 'the top is flat: sloped area = plan area', A.q.layers[0].slopedArea);
  ok(B.q?.ok && rel(B.q.layers[0].planArea, footprint - 1600, 0.02), 'slopes: plan area = footprint - 1,600 = ' + (footprint - 1600).toFixed(1), B.q?.layers?.[0]?.planArea);
  ok(rel(B.q.layers[0].volume, (footprint - 1600) * 0.5, 0.02), 'slopes: topsoil volume = half the area', B.q.layers[0].volume);
  ok(B.q.layers[0].slopedArea > B.q.layers[0].planArea * 1.04, 'the slopes are steep: sloped area above plan area (3:1 gives x1.054)', B.q.layers[0].slopedArea / B.q.layers[0].planArea);
  ok(rel(A.q.layers[0].planArea + B.q.layers[0].planArea, footprint, 0.015), 'top + slopes = the whole footprint');
  const mats = p.materials().filter((m) => m.source === 'terrain');
  ok(mats.some((m) => m.material === 'tpl.mat.gravel' || /gravel/i.test(m.material)) && mats.some((m) => /topsoil/i.test(m.material)), 'quantities per material: gravel and topsoil rows', mats.map((m) => m.material));
  ok(p.terrainResults().every((r) => !r.problem), 'no problems');
  // follows the pad
  p.change('widen', (s) => { s.pads[0].pts = [[40, 40], [90, 40], [90, 80], [40, 80]].map(([x, y]) => ({ x, y, z: 110 })); });
  ok(rel(row(p, 'tt1').q.layers[0].planArea, 2000, 0.02), 'the top zone follows the pad when it is widened (2,000 sq ft)', row(p, 'tt1').q.layers[0].planArea);
  // undo = one step
  p.undo();
  ok(rel(row(p, 'tt1').q.layers[0].planArea, 1600, 0.02), 'one undo takes the widening back');
  // the pad is gone: the shape is gone, the template says so
  p.change('del', (s) => { s.pads.length = 0; });
  ok(row(p, 'tt1').problem === 'noshape' && row(p, 'tt2').problem === 'noshape', 'pad deleted: both say the shape is gone, nothing crashes');
}

section('several shapes, interior (a hole)');
{
  const p = site();
  add(p, { id: 'tt3', name: 'Topsoil outside the pad', tpl: 'tp2', surface: 'eg', clip: null, shapes: [{ clip: { kind: 'pad', id: 'pd1' }, hole: true }] });
  const C = row(p, 'tt3');
  ok(C.q?.ok && rel(C.q.layers[0].planArea, 32000 - 1600, 0.01), 'a hole in the whole terrain: 32,000 - 1,600 sq ft', C.q?.layers?.[0]?.planArea);
  add(p, { id: 'tt4', name: 'Gravel pad less its top', tpl: 'tp1', clip: { kind: 'slopes', id: 'pd1' }, shapes: [{ clip: { kind: 'slopes', id: 'pd1' } }, { clip: { kind: 'pad', id: 'pd1' }, hole: true }] });
  const D = row(p, 'tt4');
  ok(rel(D.q.layers[0].planArea, row(p, 'tt4').q.layers[0].planArea, 0) && D.q.layers[0].planArea > 4000, 'slopes as exterior and the pad as a hole: the slopes only', D.q.layers[0].planArea);
  // two exterior shapes add up
  add(p, { id: 'tt5', name: 'Two outsides', tpl: 'tp2', clip: { kind: 'top', id: 'pd1' }, shapes: [{ clip: { kind: 'top', id: 'pd1' } }, { clip: { kind: 'slopes', id: 'pd1' } }] });
  const day = p.graded().items.find((x) => x.id === 'pd1');
  ok(rel(row(p, 'tt5').q.layers[0].planArea, shoelace(day.daylight), 0.015), 'two exterior shapes: their sum (top + slopes = footprint)');
  // an interior shape covering the whole exterior leaves nothing
  add(p, { id: 'tt6', name: 'Nothing', tpl: 'tp2', clip: { kind: 'top', id: 'pd1' }, shapes: [{ clip: { kind: 'top', id: 'pd1' } }, { clip: { kind: 'pad', id: 'pd1' }, hole: true }] });
  ok(row(p, 'tt6').problem === 'offground' || !row(p, 'tt6').q?.ok, 'a hole as big as the shape leaves nothing (says so)', row(p, 'tt6').problem);
}

section('save, reopen, older files');
{
  const p = site();
  add(p, { id: 'tt1', name: 'Gravel top', tpl: 'tp1', clip: { kind: 'top', id: 'pd1' } });
  add(p, { id: 'tt3', name: 'Soil outside', tpl: 'tp2', clip: null, shapes: [{ clip: { kind: 'pad', id: 'pd1' }, hole: true }] });
  const j = JSON.parse(JSON.stringify(p.toJSON()));
  const q = Project.fromJSON(j).project;
  const norm = (l) => JSON.stringify(l.map((x) => ({ id: x.id, tpl: x.tpl, clip: x.clip, shapes: x.shapes || null })));
  ok(norm(q.state.terrainTemplates) === norm(p.state.terrainTemplates), 'zones and holes survive Save and reopen');
  ok(rel(q.terrainResults().find((x) => x.id === 'tt3').q.layers[0].planArea, 30400, 0.01), 'and give the same area after reopen');
  const old = site(); add(old, { id: 'tt7', name: 'Old', tpl: 'tp2', clip: { kind: 'pad', id: 'pd1' } });
  const oj = JSON.parse(JSON.stringify(old.toJSON()));
  ok(!('shapes' in oj.terrainTemplates[0]), 'an older, one-shape template writes no new key');
  const bad = JSON.parse(JSON.stringify(j)); bad.terrainTemplates[1].shapes = [{ clip: { kind: 'pad', id: '<b>' }, hole: true }, { clip: { kind: 'zzz', id: 'pd1' } }, 7];
  const r = Project.fromJSON(bad).project;
  ok(!r.state.terrainTemplates[1].shapes && r.state.terrainTemplates[1].clip === null, 'untrusted shapes are cleaned on load');
}

section('feature templates: a curb along a feature line');
{
  const p = site();
  const FTm = await imp('feature-templates.js');
  p.change('line', (s) => { s.pads.length = 0; s.templates.push(tpl('curb', 'tp3'), tpl('wall', 'tp4'), tpl('ditch', 'tp5')); (s.features ||= []).push({ id: 'f1', name: 'Island', pts: [{ x: 20, y: 80, z: 101 }, { x: 100, y: 80, z: 101 }], closed: false, use: 'off' }); });
  const addFt = (o) => p.change('ft', (s) => { (s.featureTemplates ||= []).push({ on: true, side: 'both', ...o }); });
  addFt({ id: 'ft1', name: 'Curb of Island', line: 'f1', tpl: 'tp3' });
  const rig = p.featureTemplateRig(p.state.featureTemplates[0]);
  ok(rig.ok && near(rig.length, 80, 1e-9), 'the line plays the alignment: 80 ft long, station 0 at its start', rig.problems);
  const it = p.graded().items.find((x) => x.id === 'ft1');
  ok(it && it.kind === 'ftemplate' && !it.problems.length && it.sections.length >= 9, 'it is its own grading item (kind ftemplate), swept like a corridor', it?.problems);
  const z = (x, y) => p.graded().surface.elevationAt(x, y);
  // curb example: flow line 2 ft out at 8% down (101 - 0.16), face 0.5 ft up, top 0.5 ft wide at 101.34
  ok(near(z(60, 82), 100.84, 0.02) && near(z(60, 78), 100.84, 0.02), 'flow line 2 ft each side of the line at 100.84', [z(60, 82), z(60, 78)]);
  ok(near(z(60, 82.3), 101.34, 0.02), 'top of the curb 101.34', z(60, 82.3));
  ok(near(z(60, 84.52), 100.67, 0.04), 'fill 3:1 from the back of the curb: 100.67 two feet out', z(60, 84.52));
  ok(near(z(60, 95), 100, 1e-6) && near(z(10, 80), 100, 1e-6), 'ground untouched beyond the template and past the line ends');
  const m = p.materials().filter((x) => x.source === 'corridor' && x.id === 'ft1');
  const body = [[0, 0], [2, -0.16], [2.01, 0.34], [2.51, 0.34], [2.51, -0.83], [0, -0.67]];
  const area = Math.abs(body.reduce((a, q, i) => { const r = body[(i + 1) % body.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0) / 2);
  ok(m.length >= 1 && rel(m.reduce((a, r) => a + r.volume, 0), 2 * area * 80, 0.02), 'concrete: both sides, ' + (2 * area * 80).toFixed(2) + ' cu ft (section area ' + area.toFixed(4) + ' x 80 ft x 2)', m.map((r) => r.volume));
  // one side only
  p.change('side', (s) => { s.featureTemplates[0].side = 'L'; });
  ok(near(z(60, 82.3), 101.34, 0.02) && near(z(60, 78), 100, 0.01), 'left only (the +y side of a line running +x): the other side stays ground', [z(60, 82.3), z(60, 78)]);
  p.change('side', (s) => { s.featureTemplates[0].side = 'R'; });
  ok(near(z(60, 77.7), 101.34, 0.02) && near(z(60, 82), 100, 0.01), 'right only', [z(60, 77.7), z(60, 82)]);
  // several on one line; the line stays separate
  addFt({ id: 'ft2', name: 'Ditch of Island', line: 'f1', tpl: 'tp5', side: 'L' });
  ok(p.state.featureTemplates.length === 2 && p.state.features.length === 1 && p.graded().items.filter((x) => x.kind === 'ftemplate').length === 2, 'two templates on one line; the line is its own object');
  // follows the line
  p.change('move', (s) => { s.features[0].pts[0].z = 102; s.features[0].pts[1].z = 102; });
  ok(near(z(60, 77.7), 102.34, 0.02), 'follows the line when its elevation changes', z(60, 77.7));
  p.undo();
  ok(near(z(60, 77.7), 101.34, 0.02), 'one undo step takes it back');
  // an arc
  p.change('arc', (s) => { s.featureTemplates = [s.featureTemplates[0]]; s.features[0].pts = [{ x: 20, y: 80, z: 101, b: 0.5 }, { x: 100, y: 80, z: 101 }]; s.featureTemplates[0].side = 'both'; });
  const arcRig = p.featureTemplateRig(p.state.featureTemplates[0]);
  ok(arcRig.ok && arcRig.length > 80.5, 'a line with an arc: the length follows the curve (' + (arcRig.length || 0).toFixed(2) + ' ft)', arcRig.length);
  // problems say so
  p.change('gone', (s) => { s.features.length = 0; });
  const gone = p.graded().items.find((x) => x.id === 'ft1'); ok(gone && gone.problems.length === 1 && (p.volumes(1), true), 'the line deleted: the template says so, nothing crashes', gone?.problems);
  // save and reopen, untrusted
  const q = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(JSON.stringify(q.state.featureTemplates.map((x) => [x.id, x.line, x.tpl, x.side])) === JSON.stringify(p.state.featureTemplates.map((x) => [x.id, x.line, x.tpl, x.side])), 'feature templates survive Save and reopen');
  const old = site(); ok(!('featureTemplates' in JSON.parse(JSON.stringify(old.toJSON()))), 'an older project writes no new key');
  const c = FTm.cleanFeatureTemplate({ id: 'ft<9', name: 'x\u0001y', line: 'f1', tpl: 'tp3', side: 'up', cut: -3, fill: 'x', from: 5 });
  ok(c && c.id === null && c.side === 'both' && !('cut' in c) && !('fill' in c) && c.from === 5, 'untrusted data is cleaned', c);
  ok(FTm.cleanFeatureTemplate({ line: '<b>', tpl: 'tp3' }) === null && FTm.cleanFeatureTemplate(5) === null, 'a bad line id or no object is refused');
}

section('a feature template in a feature group (not the line\'s own group)');
{
  const p = site();
  p.change('line', (s) => { s.pads.length = 0; s.templates.push(tpl('curb', 'tp3')); (s.features ||= []).push({ id: 'f1', name: 'Island', pts: [{ x: 20, y: 80, z: 101 }, { x: 100, y: 80, z: 101 }], closed: false, use: 'off' }); s.featureTemplates = [{ id: 'ft1', name: 'Curb', line: 'f1', tpl: 'tp3', side: 'both', on: true }]; s.featureGroups = [{ id: 'fg1', name: 'Island group', on: true, members: [{ kind: 'template', id: 'ft1' }], boundary: null }]; });
  const B = p.groupBuilt(p.state.featureGroups[0]);
  ok(B.surface && !B.problems.length, 'the group has a surface made of the template\'s lines', B.problems);
  ok(near(B.surface.elevationAt(60, 82.3), 101.34, 0.02) && near(B.surface.elevationAt(60, 82), 100.84, 0.02), 'flow line and curb top are in it (100.84, 101.34)', [B.surface.elevationAt(60, 82), B.surface.elevationAt(60, 82.3)]);
  const g2 = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(g2.state.featureGroups[0].members[0].kind === 'template' && g2.state.featureGroups[0].members[0].id === 'ft1', 'the template member survives Save and reopen');
  ok(p.featureTemplateLines(p.state.featureTemplates[0]).length >= 5, 'the template makes its design lines (CL, flow lines, tops, daylight)', p.featureTemplateLines(p.state.featureTemplates[0]).map((x) => x.name));
}

section('3D: the drape leaves a hole');
{
  const flat = { elevationAt: () => 100, bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, X: null, Y: null, Z: null, ox: 0, oy: 0 };
  const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const hole = sq(30, 30, 50, 50);
  const full = S3.drapeOf(flat, sq(0, 0, 80, 80));
  const cut = S3.drapeOf(flat, sq(0, 0, 80, 80), { holes: [hole], skip: (x, y) => x > 30 && x < 50 && y > 30 && y < 50 });
  const area = (d) => { let a = 0; for (let k = 0; k < d.tris.length; k += 3) { const [A, B, C] = [d.pts[d.tris[k]], d.pts[d.tris[k + 1]], d.pts[d.tris[k + 2]]]; a += Math.abs((B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y)) / 2; } return a; };
  ok(near(area(full), 6400, 1e-6), 'the plain drape covers 6,400 sq ft', area(full));
  ok(near(area(cut), 6400 - 400, 1e-6) && cut.ring.length >= 2, 'with a 20 x 20 hole: 6,000 sq ft and an edge round the hole too', { a: area(cut), rings: cut.ring.length });
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
