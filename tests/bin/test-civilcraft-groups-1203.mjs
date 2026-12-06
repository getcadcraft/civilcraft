#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-groups-1203.mjs — FX.777 (s-2408 recommendation 1): feature groups (feature-groups.js + project.js + merge). DOM-free.
 *   node bin/test-civilcraft-groups-1203.mjs [--build dev]
 * Worked by hand on flat ground z = 100 (a grid every 10 ft, x 0..200, y 0..160):
 *   - a closed line (40,40)-(80,80) at z 102 as a group's outer edge: area 1,600, two triangles, flat 102; laid in, it reads 102
 *     inside, 100 outside, and the fill is 1,600 x 2 = 3,200 cu ft;
 *   - a second group (60,60)-(100,100) at z 105 overlaps it by 20 x 20 = 400: the later group is on top (105 in the overlap), an
 *     order of -1 puts it underneath (102); the same line may be in both groups;
 *   - a clip by the second group's outline cuts the first to 1,600 - 400 = 1,200 (and the ground shows in the hole);
 *   - a square (140,100)-(180,140) at z 110 with the survey point at its middle (160,120, z 100): four triangles, 100 at the
 *     middle, 105 half way along the way out (150,120).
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
const sq = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3 });
const zAt = (p, x, y) => p.graded().surface?.elevationAt(x, y);
const grp = (id, name, lines, extra = {}) => ({ id, name, on: true, members: lines.map((l) => ({ kind: 'line', id: l })), boundary: null, ...extra });

section('One group, by hand');
{
  const p = site();
  p.change('f', (s) => s.features.push(sq('f1', 'Pad edge', 40, 40, 80, 80, 102)));
  p.change('g', (s) => { s.featureGroups = [grp('fg1', 'Parking', ['f1'], { boundary: 'f1' })]; });
  const g = p.state.featureGroups[0], B = p.groupBuilt(g);
  ok(B.surface && !B.problems.length, 'a surface from one closed line');
  // the closed line is stroked every 10 ft (the default): 4 pieces a side = 16 vertices on the edge of a convex outline = 16 - 2 = 14 triangles
  ok(near(B.stats.area2d, 1600, 1e-6) && B.stats.points === 16 && B.stats.triangles === 14, 'area 1,600; 16 edge points, 14 triangles', B.stats);
  ok(near(B.stats.minZ, 102) && near(B.stats.maxZ, 102), 'flat at 102');
  ok(near(zAt(p, 60, 60), 102, 1e-6) && near(zAt(p, 100, 60), 100, 1e-6) && near(zAt(p, 30, 60), 100, 1e-6), '102 inside, 100 outside (both sides)');
  const it = p.graded().items.find((x) => x.id === 'fg1');
  ok(it && it.kind === 'group', 'one grading item of kind group', it && it.kind);
  const v = p.volumes(0.5);
  ok(near(v.fill, 3200, 25) && near(v.cut, 0, 1e-6), 'fill is 1,600 x 2 = 3,200 cu ft (grid 0.5): ' + v.fill);
  ok(near(FG.membersOf(g).lines.length, 1) && FG.membersOf(g).points.length === 0, 'members: one line, no points');
  const out = p.mergeShape({ kind: 'group', id: 'fg1' });
  ok(out && out.length === 4, 'its outline is a merge shape (4 corners)', out);
  p.change('off', (s) => { s.featureGroups[0].on = false; });
  ok(p.graded().items.length === 0, 'switched off: it is not in the proposed surface (no grading item)');
  p.undo();
  ok(near(zAt(p, 60, 60), 102, 1e-6), 'undo: it is back');
}

section('Two groups share a line; order; clip');
{
  const p = site();
  p.change('f', (s) => { s.features.push(sq('f1', 'A', 40, 40, 80, 80, 102), sq('f2', 'B', 60, 60, 100, 100, 105));  });
  p.change('g', (s) => { s.featureGroups = [grp('fg1', 'One', ['f1'], { boundary: 'f1' }), grp('fg2', 'Two', ['f2'], { boundary: 'f2' }), grp('fg3', 'Same line again', ['f1'], { boundary: 'f1', on: false })]; });
  ok(p.state.featureGroups[2].members.some((m) => m.id === 'f1') && p.state.featureGroups[0].members.some((m) => m.id === 'f1'), 'the line f1 is in two groups');
  ok(near(p.groupBuilt(p.state.featureGroups[2]).stats.area2d, 1600, 1e-6) && near(p.groupBuilt(p.state.featureGroups[0]).stats.area2d, 1600, 1e-6), 'both build the same 1,600');
  ok(near(zAt(p, 90, 90), 105, 1e-6), 'the second group reads 105 where it is alone (90, 90)');
  ok(near(zAt(p, 70, 70), 105, 1e-6), 'the later group is on top in the overlap: 105');
  p.change('order', (s) => { s.merge = { order: { fg2: -1 }, clips: [] }; });
  ok(near(zAt(p, 70, 70), 102, 1e-6), 'an order of -1 puts the second group underneath: 102 in the overlap');
  ok(p.graded().items.map((x) => x.id).join() === 'fg2,fg1', 'graded lowest first: fg2, fg1');
  p.change('clean', (s) => { delete s.merge; s.featureGroups[1].on = false; s.featureGroups[1].members = s.featureGroups[1].members.filter((m) => m.id === 'f2'); });
  p.change('clip', (s) => { s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Cut', shape: { kind: 'group', id: 'fg2' }, mode: 'out', targets: ['fg1'] }] }; });
  const it = p.graded().items.find((x) => x.id === 'fg1');
  ok(it?.clip && near(it.clip.before, 1600, 0.5) && near(it.clip.after, 1200, 0.5), 'clipped by the other group\'s outline: 1,600 -> 1,200', it?.clip);
  ok(near(zAt(p, 70, 70), 100, 1e-6) && near(zAt(p, 50, 50), 102, 1e-6), 'the ground shows in the hole (100), the rest stays 102');
  const j = JSON.parse(JSON.stringify(p.toJSON())), q = Project.fromJSON(j).project;
  ok(q.state.merge.clips[0].shape.kind === 'group', 'a clip by a group shape survives save and reopen');
  ok(near(q.graded().surface.elevationAt(70, 70), 100, 1e-6), 'and it grades the same after reopening');
}

section('Points join a group');
{
  const p = site();
  p.change('f', (s) => s.features.push(sq('f9', 'Top', 140, 100, 180, 140, 110)));
  // survey point 285 = (160, 120), z 100 (the ground grid: n = xi * 17 + yi + 1)
  const pt = p.points.find((q) => Math.abs(q.x - 160) < 1e-9 && Math.abs(q.y - 120) < 1e-9);
  p.change('g', (s) => { s.featureGroups = [{ id: 'fg1', name: 'Mound', on: true, members: [{ kind: 'line', id: 'f9' }, { kind: 'point', id: String(pt.n) }], boundary: 'f9' }]; });
  const B = p.groupBuilt(p.state.featureGroups[0]);
  // 16 edge points (10 ft strokes) + the middle point, every edge point joined to it: 16 triangles
  ok(B.stats.points === 17 && B.stats.triangles === 16 && near(B.stats.area2d, 1600, 1e-6), 'a pyramid: 17 points, 16 triangles, area 1,600', B.stats);
  ok(near(B.surface.elevationAt(160, 120), 100, 1e-9), '100 at the point');
  ok(near(B.surface.elevationAt(150, 120), 105, 1e-9), '105 half way out (150, 120)');
  ok(near(B.surface.elevationAt(140, 120), 110, 1e-9), '110 on the edge');
  ok(B.counts.points === 1, 'one point counted');
}

section('The project file: untrusted data, old files, round trip');
{
  const c = FG.cleanGroup({ id: 'fg3', name: '  A\u0000B  ' + 'x'.repeat(300), on: false, boundary: 'f2; drop', members: [{ kind: 'line', id: 'f1' }, { kind: 'line', id: 'f1' }, { kind: 'line', id: '../x' }, { kind: 'template', id: 't1' }, { kind: 'point', id: 12 }, null, 'x'] });
  ok(c.id === 'fg3' && c.on === false && c.boundary === null, 'id kept, on false, a bad boundary dropped');
  ok(c.name.length === 120 && !/[\u0000]/.test(c.name), 'the name is cleaned and cut to 120');
  ok(JSON.stringify(c.members) === JSON.stringify([{ kind: 'line', id: 'f1' }, { kind: 'point', id: '12' }]), 'members: the duplicate, the bad id and the unknown kind are dropped', c.members);
  ok(FG.cleanGroup('x') === null && FG.cleanGroup(null) === null, 'not an object: nothing');
  const p = site();
  ok(!('featureGroups' in p.toJSON()), 'no groups: the file has no featureGroups key (an older build opens it as it was)');
  p.change('f', (s) => s.features.push(sq('f1', 'A', 40, 40, 80, 80, 102)));
  p.change('g', (s) => { s.featureGroups = [grp('fg1', 'One', ['f1'], { boundary: 'f1' })]; });
  const j = JSON.parse(JSON.stringify(p.toJSON())), q = Project.fromJSON(j).project;
  ok(JSON.stringify(q.state.featureGroups) === JSON.stringify(p.state.featureGroups), 'save and reopen: the group is the same');
  ok(near(q.graded().surface.elevationAt(60, 60), 102, 1e-6), 'and grades the same');
  j.featureGroups.push({ id: 'fg1', name: 'Dup', members: [] }, { id: 'zzz', name: 'NoId', members: [{ kind: 'line', id: 'f1' }] });
  const r = Project.fromJSON(j).project.state.featureGroups;
  ok(r.length === 2 && new Set(r.map((x) => x.id)).size === 2 && r.some((x) => /^fg\d+$/.test(x.id) && x.name === 'NoId'), 'a repeated id is dropped; a missing id gets a new one', r.map((x) => x.id));
  ok(FG.KINDS.includes('template'), 'the feature template kind is now one of the member kinds (0.13 FX.779)');
}

section('Terrain templates and the merge list');
{
  const p = site();
  p.change('f', (s) => s.features.push(sq('f1', 'A', 40, 40, 80, 80, 102)));
  p.change('g', (s) => { s.featureGroups = [grp('fg1', 'One', ['f1'], { boundary: 'f1' })]; });
  const sh = p.clipShape({ kind: 'group', id: 'fg1' });
  ok(sh && sh.length === 4, 'a terrain template can take a group\'s outline as its shape');
  ok(p.clipShape({ kind: 'group', id: 'nope' }) === undefined, 'a group that is gone: undefined (the shape is gone)');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
