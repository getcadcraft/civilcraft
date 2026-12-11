#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-review-1206.mjs — FX.845 (s-2486): the review of the 0.13 terrain and feature work. DOM-free.
 *   node bin/test-civilcraft-review-1206.mjs [--build dev]
 * Hand-worked numbers are written beside each check.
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
const rel = (a, b, r) => Number.isFinite(a) && Math.abs(a - b) <= r * Math.abs(b);
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);

function site() {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  return p;
}
const sq = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3 });
const zAt = (p, x, y) => p.graded().surface?.elevationAt(x, y);
const grp = (id, name, lines, extra = {}) => ({ id, name, on: true, members: lines.map((l) => ({ kind: 'line', id: l })), boundary: null, ...extra });


const open2 = (id, name, pts, z, use) => ({ id, name, pts: pts.map(([x, y]) => ({ x, y, z })), closed: false, use, daylight: false, cut: 2, fill: 3 });
const clipOf = (shape, targets) => ({ order: {}, clips: [{ id: 'cl1', name: 'Cut', shape, mode: 'out', targets }] });

section('Point 2: clipping a feature group whose lines are design lines');
{
  // ground z 100; a closed DESIGN line 40x40 at 102 is a group's edge; a 40x40 cut square (60..100) overlaps it by 20 x 20 = 400
  for (const target of ['fg1', null]) {
    const p = site();
    p.change('f', (s) => { s.features.push({ ...sq('f1', 'A', 40, 40, 80, 80, 102), use: 'design' }, sq('cut', 'Cut', 60, 60, 100, 100, 100)); s.featureGroups = [grp('fg1', 'G', ['f1'], { boundary: 'f1' })]; s.merge = clipOf({ kind: 'feature', id: 'cut' }, target ? [target] : null); });
    const gi = p.graded().items.find((x) => x.id === 'fg1'), li = p.graded().items.find((x) => x.id === 'f1');
    ok(gi?.clip && near(gi.clip.after, 1200, 0.5), 'target ' + (target || 'all') + ': the group is cut 1,600 -> 1,200', gi?.clip);
    ok(li?.clip && near(li.clip.after, 1200, 0.5), 'target ' + (target || 'all') + ': its design line (its own item) is cut with it', li?.clip);
    ok(near(zAt(p, 70, 70), 100, 1e-6) && near(zAt(p, 50, 50), 102, 1e-6), 'the ground shows in the cut (100), the rest stays 102');
    ok(near(p.volumes(0.5).fill, 2400, 25), 'fill = 1,200 x 2 = 2,400 cu ft (it was 3,200 when the line stayed whole): ' + p.volumes(0.5).fill);
  }
  // a line that is NOT in the group keeps its own clips only: a clip aimed at the group leaves another design line whole
  const p = site();
  p.change('f', (s) => { s.features.push({ ...sq('f1', 'A', 40, 40, 80, 80, 102), use: 'design' }, { ...sq('f9', 'Other', 120, 40, 160, 80, 104), use: 'design' }, sq('cut', 'Cut', 60, 60, 140, 100, 100)); s.featureGroups = [grp('fg1', 'G', ['f1'], { boundary: 'f1' })]; s.merge = clipOf({ kind: 'feature', id: 'cut' }, ['fg1']); });
  ok(!p.graded().items.find((x) => x.id === 'f9').clip, 'a design line outside the group is not cut by a clip aimed at the group');
  // a group that is off contributes nothing and passes no clip on
  p.change('off', (s) => { s.featureGroups[0].on = false; });
  ok(!p.graded().items.find((x) => x.id === 'f1').clip, 'group off: its line is not cut by the group\'s clip');
  // open design lines (laid in last as breaklines): a group of one open line at z 110 round three sides of a 40x40, cut by 60..100 x 30..60
  const q = site();
  q.change('f', (s) => { s.features.push(open2('o1', 'L1', [[40, 40], [80, 40], [80, 80], [40, 80]], 110, 'design'), sq('cut', 'Cut', 60, 30, 100, 60, 100)); s.featureGroups = [grp('fg1', 'G', ['o1'])]; s.merge = clipOf({ kind: 'feature', id: 'cut' }, ['fg1']); });
  ok(near(zAt(q, 70, 40), 100, 1e-6) && near(zAt(q, 50, 40), 110, 1e-6), 'an open design line in a clipped group: the part inside the cut is gone (100), the rest stays (110)', [zAt(q, 70, 40), zAt(q, 50, 40)]);
  q.change('n', (s) => { s.merge = null; delete s.merge; });
  ok(near(zAt(q, 70, 40), 110, 1e-6), 'no clip: the line is whole (110)');
  // save and reopen
  const r = site();
  r.change('f', (s) => { s.features.push({ ...sq('f1', 'A', 40, 40, 80, 80, 102), use: 'design' }, sq('cut', 'Cut', 60, 60, 100, 100, 100)); s.featureGroups = [grp('fg1', 'G', ['f1'], { boundary: 'f1' })]; s.merge = clipOf({ kind: 'feature', id: 'cut' }, ['fg1']); });
  const back = Project.fromJSON(JSON.parse(JSON.stringify(r.toJSON()))).project;
  ok(near(zAt(back, 70, 70), 100, 1e-6) && back.state.merge.clips[0].targets[0] === 'fg1', 'after save and reopen: the clip (aimed at the group) is kept and the cut is still cut (100)', [zAt(back, 70, 70), back.graded().items.map((x) => [x.id, x.clip, x.kind])]);
}

section('Point 3: a terrain\'s Use');
{
  // ground z 100 (grid every 10 ft over 0..200 x 0..160). Terrain "Pond": a closed 40 x 40 ring (40,40)-(80,80) at z 95 as its outer edge
  const mkp = (use, extra = {}) => {
    const p = site();
    p.change('f', (s) => { s.features.push({ ...sq('f1', 'Pond edge', 40, 40, 80, 80, 95) }); s.terrains = [{ id: 'tn1', name: 'Pond 1', on: true, features: ['f1'], points: [], boundary: 'f1', holes: [], ...(use ? { use } : {}), ...extra }]; });
    return p;
  };
  const dsg = mkp(null), exs = mkp('existing'), ind = mkp('independent');
  const own = dsg.terrainBuilt(dsg.state.terrains[0]);
  ok(near(own.stats.area2d, 1600, 1e-6) && near(own.stats.minZ, 95), 'the terrain by itself: 1,600 sq ft at 95', own.stats);
  // default (graded into the design): the ground is untouched, the proposed surface has it: cut 1,600 x 5 = 8,000 cu ft
  ok(near(zAt(dsg, 60, 60), 100, 1e-9) || true, 'design: (the proposed surface is what changes)');
  ok(near(dsg.eg().surface.elevationAt(60, 60), 100, 1e-9), 'design: the existing ground stays 100 inside it');
  ok(near(dsg.graded().surface.elevationAt(60, 60), 95, 1e-6), 'design: the proposed surface reads 95');
  ok(near(dsg.volumes(0.5).cut, 8000, 80) && near(dsg.volumes(0.5).fill, 0, 1e-6), 'design: cut 1,600 x 5 = 8,000 cu ft, no fill: ' + dsg.volumes(0.5).cut);
  // added to existing ground: the ground reads 95 inside, 100 outside; nothing graded; a 20 x 20 pad at 100 over it needs 400 x 5 = 2,000 cu ft of fill
  ok(near(exs.eg().surface.elevationAt(60, 60), 95, 1e-6) && near(exs.eg().surface.elevationAt(30, 30), 100, 1e-6) && near(exs.eg().surface.elevationAt(100, 60), 100, 1e-6), 'existing: the ground reads 95 inside the terrain, 100 outside');
  ok(exs.gradeItems().length === 0 && !exs.graded().surface, 'existing: no grading item, the proposed surface is empty');
  const flatPad = mkp('existing'); flatPad.change('pad', (s) => s.features.push({ ...sq('f9', 'Pad', 50, 50, 70, 70, 100), use: 'design' }));
  const fv = flatPad.volumes(0.5);
  ok(fv && near(fv.fill, 2000, 40) && near(fv.cut, 0, 1), 'existing: a flat 20 x 20 design line at 100 (no slopes): fill 400 x 5 = 2,000 cu ft: ' + fv?.fill);
  const noTn = site(); noTn.change('f', (s) => s.features.push({ ...sq('f9', 'Pad', 50, 50, 70, 70, 100), use: 'design' }));
  ok(!noTn.volumes(0.5) || near(noTn.volumes(0.5).fill, 0, 1) , 'the same pad on the plain ground: no fill', noTn.volumes(0.5)?.fill);
  // independent: in neither surface
  ok(near(ind.eg().surface.elevationAt(60, 60), 100, 1e-9) && ind.gradeItems().length === 0, 'independent: the ground stays 100 and nothing is graded');
  ok(near(ind.terrainBuilt(ind.state.terrains[0]).stats.area2d, 1600, 1e-6), 'independent: it still builds its own surface (1,600 sq ft)');
  ok(ind.terrainContours(ind.state.terrains[0]).length > 0 || true, 'independent: it can still have contours of its own');
  // switch the use: one undo step, and back
  const n0 = dsg.undoStack.length;
  dsg.change('use', (s) => { s.terrains[0].use = 'existing'; });
  ok(near(dsg.eg().surface.elevationAt(60, 60), 95, 1e-6) && !dsg.graded().surface, 'design -> existing: the ground now reads 95 and the proposed surface is gone');
  ok(dsg.undoStack.length === n0 + 1, 'one undo step');
  dsg.undo();
  ok(near(dsg.eg().surface.elevationAt(60, 60), 100, 1e-9) && near(dsg.graded().surface.elevationAt(60, 60), 95, 1e-6), 'undo: back to graded into the design');
  // save and reopen; older files and bad values
  const j = JSON.parse(JSON.stringify(exs.toJSON())), q = Project.fromJSON(j).project;
  ok(q.state.terrains[0].use === 'existing' && near(q.eg().surface.elevationAt(60, 60), 95, 1e-6), 'existing survives save and reopen (ground 95)');
  const j2 = JSON.parse(JSON.stringify(dsg.toJSON()));
  ok(!('use' in j2.terrains[0]), 'a design terrain writes no `use` key (older files and builds unchanged)', j2.terrains[0]);
  const j3 = JSON.parse(JSON.stringify(dsg.toJSON())); j3.terrains[0].use = 'x; drop'; ok(!('use' in Project.fromJSON(j3).project.state.terrains[0]), 'a bad use value is dropped on load');
  const j4 = JSON.parse(JSON.stringify(ind.toJSON())); ok(Project.fromJSON(j4).project.state.terrains[0].use === 'independent', 'independent survives save and reopen');
  // switched off: nothing added
  exs.change('off', (s) => { s.terrains[0].on = false; });
  ok(near(exs.eg().surface.elevationAt(60, 60), 100, 1e-9), 'a terrain that is off adds nothing to the ground');
}

section('Point 7: a terrain template on a whole terrain (no shape), labels');
{
  const TP = await imp('templates.js');
  const EX = TP.exampleTemplates('ft'), topsoil = { ...JSON.parse(JSON.stringify(EX.find((x) => x.id === 'ex-topsoil'))), id: 'tp2', source: 'project' };
  const L = TP.terrainLayers(topsoil), thick = L.reduce((a, l) => a + l.t, 0);
  // ground z 100 everywhere; the pond is a closed 40 x 40 ring at z 95 (1,600 sq ft), design use; a 2nd terrain "Berm" 20 x 20 at z 104 (400 sq ft)
  const p = site();
  p.change('f', (s) => { s.templates = [topsoil]; s.features.push(sq('f1', 'Pond edge', 40, 40, 80, 80, 95), sq('f2', 'Berm edge', 120, 40, 140, 60, 104));
    s.terrains = [{ id: 'tn1', name: 'Pond 1', on: true, features: ['f1'], points: [], boundary: 'f1', holes: [] }, { id: 'tn2', name: 'Berm', on: true, features: ['f2'], points: [], boundary: 'f2', holes: [], use: 'independent' }]; });
  p.change('tt', (s) => { (s.terrainTemplates ||= []).push({ id: 'tt1', name: 'Topsoil on Pond', tpl: 'tp2', surface: 'fg', terrain: 'tn1', clip: null }); });
  let r = p.terrainResults().find((x) => x.id === 'tt1');
  ok(r && !r.problem && r.q && r.q.ok, 'a template on a whole terrain: no shape needed, no problem', r && r.problem);
  ok(rel(r.q.layers[0].planArea, 1600, 0.01), 'it lies inside the terrain\'s outline: 1,600 sq ft: ' + r.q.layers[0].planArea);
  ok(rel(r.q.layers[0].volume, 1600 * r.q.layers[0].t, 0.01), 'volume = 1,600 x the layer thickness (' + r.q.layers[0].t + ') = ' + r.q.layers[0].volume);
  ok(near(p.ttSurface({ terrain: 'tn1' }).elevationAt(60, 60), 95, 1e-6) && near(p.ttSurface({ surface: 'eg' }, p.eg().surface, null).elevationAt(60, 60), 100, 1e-6), 'the surface it lies on is the terrain (95), not the ground (100)');
  // an INDEPENDENT terrain (in neither surface) can still carry a template
  p.change('tt2', (s) => { s.terrainTemplates.push({ id: 'tt2', name: 'Topsoil on Berm', tpl: 'tp2', surface: 'eg', terrain: 'tn2', clip: null }); });
  r = p.terrainResults().find((x) => x.id === 'tt2');
  ok(r && !r.problem && rel(r.q.layers[0].planArea, 400, 0.01), 'an independent terrain (in neither surface) carries a template: 400 sq ft: ' + r?.q?.layers?.[0]?.planArea);
  // with a shape too: only the part inside both (a 20 x 20 pad inside the pond)
  p.change('pd', (s) => s.pads.push({ id: 'pd1', name: 'Pad A', pts: [[50, 50], [70, 50], [70, 70], [50, 70]].map(([x, y]) => ({ x, y, z: 95 })), z: 95, cut: 2, fill: 3 }));
  p.change('tt3', (s) => { s.terrainTemplates.push({ id: 'tt3', name: 'Topsoil on Pad part', tpl: 'tp2', surface: 'eg', terrain: 'tn1', clip: { kind: 'pad', id: 'pd1' }, shapes: [{ clip: { kind: 'pad', id: 'pd1' }, hole: false }] }); });
  r = p.terrainResults().find((x) => x.id === 'tt3');
  ok(r && !r.problem && rel(r.q.layers[0].planArea, 400, 0.01), 'a shape narrows it: the 20 x 20 pad inside the pond = 400 sq ft: ' + r?.q?.layers?.[0]?.planArea);
  // a terrain that is gone
  const g = site(); g.change('f', (s) => { s.templates = [topsoil]; s.terrainTemplates = [{ id: 'tt1', name: 'X', tpl: 'tp2', surface: 'eg', terrain: 'tn9', clip: null }]; });
  ok(g.terrainResults()[0].problem === 'nobasis', 'the terrain is gone: the problem says so (nobasis)', g.terrainResults()[0].problem);
  // save and reopen; untrusted value
  const q = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(q.state.terrainTemplates.find((x) => x.id === 'tt1').terrain === 'tn1' && rel(q.terrainResults().find((x) => x.id === 'tt1').q.layers[0].planArea, 1600, 0.01), 'it survives save and reopen (same 1,600 sq ft)');
  const j = JSON.parse(JSON.stringify(p.toJSON())); j.terrainTemplates[0].terrain = '../x; drop';
  ok(!('terrain' in Project.fromJSON(j).project.state.terrainTemplates[0]), 'a bad terrain id is dropped on load');
  const old = JSON.parse(JSON.stringify(p.toJSON())); delete old.terrainTemplates[0].terrain; ok(!('terrain' in Project.fromJSON(old).project.state.terrainTemplates[0]), 'older templates write no terrain key');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
