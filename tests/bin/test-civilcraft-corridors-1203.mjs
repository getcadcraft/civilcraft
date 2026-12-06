#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-corridors-1203.mjs — FX.780 (s-2408 recommendation 5): corridors as objects of their own and alignments referenced
 * from another project file (corridor-objects.js + project.js). DOM-free.
 *   node bin/test-civilcraft-corridors-1203.mjs [--build dev]
 * Worked by hand: flat ground z = 100, a straight alignment 0..1000 at z = 103, lane 12 ft at 2 %, shoulder 4 ft at 4 %, fill 3:1.
 *   edge of lane 103 - 0.24 = 102.76, edge of shoulder 102.76 - 0.16 = 102.60 (2.60 above the ground), daylight 7.8 ft further out.
 *   half cross-section: (3 + 2.76)/2 x 12 + (2.76 + 2.60)/2 x 4 + 2.60 x 7.8 / 2 = 34.56 + 10.72 + 10.14 = 55.42 sq ft; both sides 110.84;
 *   x 1,000 ft = 110,840 cu ft of fill (the sections are 10 ft apart: within 1 %). Two corridors, 0..500 and 500..1000, add up to it.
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

const CO = await imp('corridor-objects.js');
const ground = () => { const p = new Project(), pts = []; let n = 1; for (let x = -100; x <= 1100; x += 25) for (let y = -100; y <= 100; y += 25) pts.push({ n: String(n++), x, y, z: 100, d: 'G' }); p.setPoints(pts, 'ground'); return p; };
const al = (id, name, y, z, corridor) => ({ id, name, start: 0, pis: [{ x: 0, y, r: 0 }, { x: 1000, y, r: 0 }], pvis: [{ sta: 0, z, L: 0 }, { sta: 1000, z, L: 0 }], sampling: null, corridor });
const asm = { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 10 };
const roundTrip = (p) => Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const fillOf = (p) => p.volumes(1).fill;

section('Old projects: one corridor per alignment, nothing new written');
let p = ground();
p.change('a', (s) => { s.alignments.push(al('a1', 'Main St', 0, 103, { ...asm })); });
{
  const j0 = JSON.stringify(p.toJSON().alignments);
  const list = CO.corridorObjects(p.state);
  ok(list.length === 1 && list[0].key === 'a1' && list[0].main && list[0].name === 'Main St' && list[0].on, 'one corridor object for the alignment, named after it', list);
  ok(!j0.includes('"ref"') && !j0.includes('"name":"') || !/"corridor":\{[^}]*"name"/.test(j0), 'saved as before: no ref, no corridor name');
  const it = p.graded().items.find((x) => x.id === 'a1');
  ok(it && it.kind === 'corridor' && it.name === 'Main St corridor', 'its graded item keeps its old name', it && it.name);
  const f = fillOf(p);
  ok(Math.abs(f - 110840) / 110840 < 0.01, 'fill 110,840 cu ft by hand, got ' + f.toFixed(0));
  var whole = f;
}

section('Several corridors on one alignment (stations)');
{
  p.change('split', (s) => { s.alignments[0].corridor.to = 500; });
  let key = null;
  p.change('add', (s) => { key = CO.addCorridor(s, 'a1', (x) => p.nextId(x), { end: 1000, name: 'Second half' }); });
  const list = CO.corridorObjects(p.state);
  ok(list.length === 2 && key && list[1].from === 500 && list[1].to === 1000 && list[1].name === 'Second half', 'a second corridor 500..1000', list);
  const f = fillOf(p);
  ok(Math.abs(f - whole) / whole < 0.01, 'two corridors add up to the one: ' + f.toFixed(0) + ' vs ' + whole.toFixed(0));
  ok(p.graded().items.filter((x) => x.kind === 'corridor').length === 2, 'two grading items');
  var k2 = key;
  p.change('rn', (s) => { CO.renameCorridor(s, 'a1', 'West half'); CO.renameCorridor(s, k2, 'East half'); });
  const names = p.graded().items.filter((x) => x.kind === 'corridor').map((x) => x.name);
  ok(names.includes('West half') && names.some((n) => n.includes('East half')), 'renamed: main and other', names);
  p.change('rn2', (s) => { CO.renameCorridor(s, 'a1', ''); });
  ok(CO.corridorObjects(p.state)[0].name === 'Main St' && !('name' in p.state.alignments[0].corridor), 'an empty name goes back to the alignment name');
  ok(CO.setCorridorRange(p.state, k2, 600, 1000) && CO.corridorObjects(p.state)[1].from === 600, 'range changes');
  ok(!CO.setCorridorRange(p.state, k2, 900, 800) && CO.corridorObjects(p.state)[1].from === 600, 'a backwards range is refused');
  CO.setCorridorRange(p.state, k2, 500, 1000);
  const q = roundTrip(p);
  ok(canon(q.state.alignments[0].corridors) === canon(p.state.alignments[0].corridors), 'save and reopen keep both');
  ok(q.state.alignments[0].corridor.to === 500, 'the first one keeps its end');
}

section('Merge order, removing, re-linking');
{
  p.change('al2', (s) => { s.alignments.push(al('a2', 'Side St', 60, 103, { ...asm, on: false })); });
  p.change('ord', (s) => { s.merge = { order: { a1: 1, [k2]: -1 }, clips: [{ id: 'c1', targets: [k2], kind: 'x' }] }; });
  let moved = null;
  p.change('mv', (s) => { moved = CO.moveCorridor(s, k2, 'a2', (x) => p.nextId(x)); });
  ok(moved === k2 && p.state.alignments[1].corridors?.[0]?.id === k2 && !p.state.alignments[0].corridors, 'a corridor linked to another alignment keeps its id and order');
  let nid = null;
  p.change('mv2', (s) => { nid = CO.moveCorridor(s, 'a1', 'a2', (x) => p.nextId(x)); });
  ok(nid && nid !== 'a1' && p.state.alignments[0].corridor === null && p.state.alignments[1].corridors.length === 2, 'the alignment\'s own corridor moved: new id', nid);
  ok(p.state.merge.order[nid] === 1 && !('a1' in p.state.merge.order), 'its place in the merge order moved with it');
  p.change('rm', (s) => { CO.removeCorridor(s, k2); });
  ok(!('' + k2 in p.state.merge.order) && p.state.merge.clips[0].targets === null, 'removing it takes its order and clip target away');
  ok(CO.corridorObjects(p.state).length === 2 && p.state.alignments[1].corridors.length === 1, 'the others stay');
  p.undo?.();
  ok(CO.corridorObjects(p.state).length === 3, 'undo brings it back (one step)');
}

section('An alignment from another file');
{
  const src = ground();
  src.change('al', (s) => { s.alignments.push(al('a7', 'Highway 10 mile', 0, 103, null), al('a8', 'Other', 50, 104, null)); });
  const srcJson = JSON.stringify(src.toJSON());
  const other = Project.fromJSON(JSON.parse(srcJson)).project.state;
  ok(CO.alignmentsOf(other).length === 2, 'the other file lists two alignments');
  const mine = ground();
  let id = null;
  mine.change('ref', (s) => { id = CO.referenceAlignment(s, other, 'a7', 'highway.civilcraft', (x) => mine.nextId(x), '2026-12-03T10:00:00Z'); }, { refOk: true });
  const a = mine.state.alignments[0];
  ok(id && a.id === id && a.name === 'Highway 10 mile' && a.ref.file === 'highway.civilcraft' && a.ref.id === 'a7' && a.corridor === null, 'copied with its source named', a.ref);
  ok(JSON.stringify(a.pis) === JSON.stringify(other.alignments[0].pis) && a.pvis.length === 2, 'same plan and profile');
  mine.change('cor', (s) => { s.alignments[0].corridor = { ...asm, from: 0, to: 500 }; });
  ok(mine.state.alignments[0].corridor.to === 500, 'a corridor on it is this file\'s own');
  const f1 = fillOf(mine);
  ok(Math.abs(f1 - 110840 / 2) / 110840 * 2 < 0.02, 'half the road: ' + f1.toFixed(0));
  // read-only
  let said = null; mine.onRefBlocked = (n) => { said = n; };
  mine.change('edit', (s) => { s.alignments[0].pis[1].x = 2000; });
  ok(mine.state.alignments[0].pis[1].x === 1000 && said?.[0] === 'Highway 10 mile', 'moving a PI is put back and said', said);
  mine.change('edit2', (s) => { s.alignments[0].pvis.push({ sta: 500, z: 110, L: 0 }); s.alignments[0].name = 'Mine'; });
  ok(mine.state.alignments[0].pvis.length === 2 && mine.state.alignments[0].name === 'Mine', 'the profile is put back, the name stays editable');
  ok(Math.abs(fillOf(mine) - f1) < 1, 'nothing changed in the surface');
  // save and reopen
  const back = roundTrip(mine);
  ok(back.state.alignments[0].ref?.file === 'highway.civilcraft' && back.state.alignments[0].corridor.to === 500, 'save and reopen keep the reference and the corridor');
  ok(Math.abs(fillOf(back) - f1) < 1, 'and the same surface (opens without the source file)');
  // reload after the source changed
  src.change('moved', (s) => { s.alignments[0].pvis = [{ sta: 0, z: 105, L: 0 }, { sta: 1000, z: 105, L: 0 }]; });
  const other2 = Project.fromJSON(JSON.parse(JSON.stringify(src.toJSON()))).project.state;
  let r = null, steps = mine.stack?.length;
  mine.change('reload', (s) => { r = CO.reloadReference(s, id, other2, '2026-12-04T00:00:00Z'); }, { refOk: true });
  ok(r.ok && r.changed && mine.state.alignments[0].pvis[0].z === 105 && mine.state.alignments[0].ref.at.startsWith('2026-12-04'), 'Reload picks up the new profile', r);
  ok(mine.state.alignments[0].corridor.to === 500 && fillOf(mine) > f1, 'its corridor stays and now builds higher: ' + fillOf(mine).toFixed(0));
  r = null; mine.change('again', (s) => { r = CO.reloadReference(s, id, other2); }, { refOk: true });
  ok(r.ok && !r.changed, 'reloading the same file changes nothing');
  r = CO.reloadReference(mine.state, id, { alignments: [] });
  ok(!r.ok && r.why === 'missing', 'a source without the alignment says so and keeps the copy');
  mine.undo?.();
  // untrusted
  const bad = JSON.parse(JSON.stringify(mine.toJSON()));
  bad.alignments[0].ref = { file: 'x'.repeat(500), id: 5, name: 'N\u0001ame', at: {} };
  bad.alignments[0].corridor.name = 'A\u0000B' + 'z'.repeat(200);
  const u = Project.fromJSON(bad).project.state.alignments[0];
  ok(u.ref.file.length === 200 && u.ref.id === '' && !/[\u0000-\u001f]/.test(u.ref.name) && u.ref.at === '', 'untrusted reference is cleaned', u.ref);
  ok(u.corridor.name.length === 80 && !/[\u0000-\u001f]/.test(u.corridor.name), 'untrusted corridor name is cleaned');
  bad.alignments[0].ref = 'x';
  ok(!('ref' in Project.fromJSON(bad).project.state.alignments[0]), 'a reference that is not an object is dropped');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
