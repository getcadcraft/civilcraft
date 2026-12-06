#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-refbundle-1203c.mjs — FX.803 (s-2466), the part that was left: an alignment referenced from another project file brings that
 * file's ground and the corridors on it along, so a cross-section file needs nothing opened or rebuilt by hand. DOM-free.
 *   node bin/test-civilcraft-refbundle-1203c.mjs [--build dev]
 * Worked by hand (the sections test's numbers): flat ground z 100, a straight alignment 0..1000 at z 105, lane 12 ft at 2 %, shoulder 4 ft at 4 %,
 *   fill 3:1: every section is 218.04 sq ft of fill, no cut; sample lines every 50 ft = 21 sections; average-end volume 218.04 x 1000.
 *   The showcase road (Ridge Road, 4131 survey points, one corridor) is the second source: the referencing file must give the same cut and
 *   fill at every station as the source file itself.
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
const EN = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
const I18N = await imp('i18n.js'); I18N.init({ strings: EN });
const { Project } = await imp('project.js');
const CO = await imp('corridor-objects.js');
const RB = await imp('ref-bundle.js');
const SE = await imp('sections.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const t0 = Date.now();

const flat = (z = 100) => { const p = new Project(), pts = []; let n = 1; for (let x = -100; x <= 1100; x += 25) for (let y = -250; y <= 250; y += 25) pts.push({ n: String(n++), x, y, z, d: 'G' }); p.setPoints(pts, 'flat'); return p; };
const COR = { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 10 };
const road = (id, name, z, extra = {}) => ({ id, name, start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 1000, y: 0, r: 0 }], pvis: [{ sta: 0, z, L: 0 }, { sta: 1000, z, L: 0 }], corridor: { ...COR }, sampling: SE.cleanSampling({ step: 50, left: 60, right: 60 }), ...extra });
const roundTrip = (p) => Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
const setOf = (p, id) => p.sections(p.state.alignments.find((x) => x.id === id));
const sameSections = (a, b) => a.sections.length === b.sections.length && a.sections.every((s, i) => near(s.sta, b.sections[i].sta, 1e-9) && near(s.cut, b.sections[i].cut, 1e-6) && near(s.fill, b.sections[i].fill, 1e-6));

section('Bring the ground and the corridor along: a new empty file, nothing opened by hand');
const A = flat();
A.change('a', (s) => { s.alignments.push(road('a1', 'Main St', 105)); });
const setA = setOf(A, 'a1');
ok(setA.sections.length === 21 && setA.sections.every((s) => near(s.fill, 218.04, 1e-6) && s.cut < 1e-9), 'source: 21 sections, each 218.04 sq ft of fill (by hand)');
const B = new Project();
ok(!B.eg().surface && !B.egHasOwn(), 'the new file has no ground of its own');
const r = RB.referenceWithBundle(B, A, 'a1', 'main.civilcraft', { ground: true, corridor: true, now: '2026-12-05T10:00:00Z' });
ok(r && r.ground === 1 && B.state.alignments.length === 1, 'one reference: the alignment and 1 ground surface', r);
const b = B.state.alignments[0];
ok(b.ref.ground === true && b.ref.corridor === true && b.ref.file === 'main.civilcraft' && b.corridor?.on === true && b.corridor.lane === 12, 'the reference says what came with it; the corridor is on the copy');
ok(B.extraList().length === 1 && B.extraList()[0].ref.role === 'ground' && B.extraList()[0].ref.file === 'main.civilcraft', 'the ground is an extra surface marked as from main.civilcraft');
ok(!!B.eg().surface && B.points.length === 0, 'the file has a ground to cut though it holds no survey point');
const setB = setOf(B, b.id);
ok(setB.sections.length === 21 && sameSections(setA, setB), 'referencing file: the same 21 stations, cut and fill as the source', setB.sections.map((q) => [q.sta, +q.cut.toFixed(2), +q.fill.toFixed(2)]).filter((q, i) => !near(q[2], 218.04, 0.01)));
const at = (set, sta) => set.sections.find((q) => near(q.sta, sta, 1e-6));
ok(near(at(setB, 250).fill, 218.04, 1e-6) && near(at(setB, 750).fill, 218.04, 1e-6) && near(at(setB, 250).cut, 0, 1e-9), 'stations 250 and 750: 218.04 sq ft of fill, no cut');
ok(near(setB.totals.fill, 218.04 * 1000, 1e-3), 'average-end volume 218.04 x 1000 cu ft', setB.totals.fill);
ok(B.undoStack.length === 1, 'bringing it all is one undo step');
B.undo();
ok(B.state.alignments.length === 0 && B.extraList().length === 0 && !B.eg().surface, 'undo takes the alignment, corridor and ground away together');
B.redo();
ok(B.state.alignments.length === 1 && B.extraList().length === 1 && B.eg().surface, 'redo brings them back');

section('Without the options: only the alignment, as before');
{
  const C = new Project();
  const r2 = RB.referenceWithBundle(C, A, 'a1', 'main.civilcraft', {});
  ok(r2 && r2.ground === 0 && !C.state.alignments[0].corridor && !C.state.alignments[0].ref.ground && !C.state.alignments[0].ref.corridor && C.extraList().length === 0, 'no ground, no corridor, no flag');
  ok(!C.eg().surface, 'no ground to cut');
  ok(C.toJSON().version === 2, 'any reference writes file version 2');
}

section('The referenced corridor and ground are read-only here');
{
  const before = JSON.stringify(b.corridor);
  B.change('edit corridor', (s) => { s.alignments[0].corridor.lane = 20; });
  ok(JSON.stringify(B.state.alignments[0].corridor) === before && B.refBlocked?.length, 'a change to the corridor is put back and said (refBlocked)', B.refBlocked);
  B.change('edit sampling', (s) => { s.alignments[0].sampling.step = 100; });
  ok(setOf(B, b.id).sections.length === 11, 'the sample lines are this file\'s own: interval 100 = 11 sections');
  B.undo();
  ok(setOf(B, b.id).sections.length === 21, 'undo: 21 sections again');
}

section('Save and reopen the referencing file');
{
  const j = B.toJSON();
  ok(j.version === 2 && j.surfaces?.length === 1 && j.surfaces[0].ref.role === 'ground' && j.alignments[0].ref.ground === true && j.alignments[0].ref.corridor === true, 'file version 2, the surface with its ref, the alignment with its flags');
  const R = roundTrip(B), rb = R.state.alignments[0];
  ok(rb.ref.corridor && rb.ref.ground && R.extraList()[0].ref.file === 'main.civilcraft' && !!R.eg().surface, 'reopened: references, corridor and ground are kept');
  ok(sameSections(setA, setOf(R, rb.id)), 'reopened: the same sections as the source');
  ok(JSON.stringify(j).length < 4e6, 'file is small (a TIN of the source ground only)');
}
section('An older build refuses (it only reads version 1); this build reads 1 and 2');
{
  let e3 = null; try { Project.fromJSON({ ...JSON.parse(JSON.stringify(B.toJSON())), version: 3 }); } catch (e) { e3 = e; }
  ok(!!e3, 'version 3 is refused as newer');
  const plain = flat(); plain.change('a', (s) => { s.alignments.push(road('a1', 'Main St', 105)); });
  ok(plain.toJSON().version === 1 && !('surfaces' in plain.toJSON()), 'a file with no reference is still version 1, byte-compatible with older builds');
  const v1 = JSON.parse(JSON.stringify(plain.toJSON()));
  ok(!!Project.fromJSON(v1).project, 'a version 1 file opens');
  ok(CO.cleanRef({ file: 'f', id: 'a1', name: 'x', at: 'z', corridor: 'yes', ground: 1 }).corridor === undefined, 'untrusted flags must be true booleans');
  const junk = JSON.parse(JSON.stringify(B.toJSON())); junk.surfaces[0].ref = { file: 'x'.repeat(500), name: 7, role: 'weird' };
  const J = Project.fromJSON(junk).project, ref = J.extraList()[0].ref;
  ok(ref.file.length === 200 && ref.name === '' && ref.role === 'ground', 'an untrusted surface ref is cleaned');
}

section('The source changes: Reload refreshes the sections');
{
  const A2 = flat();   // the source again with another design level and a wider lane
  A2.change('a', (s) => { s.alignments.push(road('a1', 'Main St', 106)); s.alignments[0].corridor.lane = 14; });
  const setA2 = setOf(A2, 'a1');
  ok(!sameSections(setA, setA2) && setA2.sections[5].fill > setA.sections[5].fill, 'source after the change: more fill at every station', [setA.sections[5].fill, setA2.sections[5].fill]);
  const steps = B.undoStack.length;
  const rl = RB.reloadWithBundle(B, b.id, A2, 'main-v2.civilcraft', { now: '2026-12-06T09:00:00Z' });
  ok(rl.ok && rl.changed && rl.ground === 1, 'reload: ok and changed', rl);
  ok(B.undoStack.length === steps + 1, 'reload is one undo step');
  ok(sameSections(setA2, setOf(B, b.id)), 'the sections in the referencing file equal the changed source at every station');
  ok(B.state.alignments[0].ref.at === '2026-12-06T09:00:00Z' && B.state.alignments[0].ref.file === 'main-v2.civilcraft' && B.extraList().length === 1 && B.extraList()[0].ref.file === 'main-v2.civilcraft', 'the reference shows the new file name and date; still one ground surface');
  ok(B.state.alignments[0].corridor.lane === 14, 'the corridor on the copy is the source\'s new one');
  // ground changed in the source (flat 100 -> 99): one foot more fill everywhere
  const A3 = flat(99);
  A3.change('a', (s) => { s.alignments.push(road('a1', 'Main St', 106)); s.alignments[0].corridor.lane = 14; });
  const rl3 = RB.reloadWithBundle(B, b.id, A3, 'main-v2.civilcraft');
  ok(rl3.ok && rl3.groundChanged === true && sameSections(setOf(A3, 'a1'), setOf(B, b.id)) && at(setOf(B, b.id), 250).fill > at(setA2, 250).fill, 'a changed source ground is picked up too (groundChanged)');
  const rl4 = RB.reloadWithBundle(B, b.id, A3, 'main-v2.civilcraft');
  ok(rl4.ok && rl4.changed === false && rl4.groundChanged === false, 'reloading the same source again: no change');
  B.undo(); B.undo();
}

section('A missing source says so and keeps the last copy');
{
  const sig = JSON.stringify([B.state.alignments, B.extraList(), RB.groundSig(B)]), steps = B.undoStack.length;
  const none = RB.reloadWithBundle(B, b.id, new Project(), 'empty.civilcraft');
  ok(none.ok === false && none.why === 'missing', 'a file without that alignment: refused, why = missing');
  ok(JSON.stringify([B.state.alignments, B.extraList(), RB.groundSig(B)]) === sig && B.undoStack.length === steps, 'nothing changed: no undo step, copy, corridor and ground kept');
  ok(sameSections(setOf(B, b.id), setOf(B, b.id)) && !!B.eg().surface, 'the sections still work from the last copy');
  ok(!!EN['co.err.missing'] && /stay/.test(EN['co.err.missing2'] || ''), 'the words say the copy stays');
}

section('The real showcase road: same cut and fill at every station');
{
  const srcObj = JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/showcase/civilcraft-road-corridor.civilcraft.json'), 'utf8'));
  const S = Project.fromJSON(srcObj).project, sa = S.state.alignments[0];
  const sS = S.sections(sa);
  ok(sS?.sections?.length > 20, 'source file: ' + sS?.sections?.length + ' sections');
  const N = new Project();
  const res = RB.referenceWithBundle(N, S, sa.id, 'civilcraft-road-corridor.civilcraft.json', { ground: true, corridor: true });
  ok(res && res.ground === 1 && N.points.length === 0, 'new empty file, ground brought, no survey point');
  const sN = setOf(N, res.id);
  ok(sameSections(sS, sN), 'every station: cut and fill equal the source file (' + sN.sections.length + ' sections)');
  const pick = [Math.round(sN.sections.length * 0.25), Math.round(sN.sections.length * 0.75)];
  for (const i of pick) console.log(`       sta ${sN.sections[i].sta}: source cut ${sS.sections[i].cut.toFixed(3)} fill ${sS.sections[i].fill.toFixed(3)} | referencing cut ${sN.sections[i].cut.toFixed(3)} fill ${sN.sections[i].fill.toFixed(3)}`);
  console.log(`       totals: source cut ${sS.totals.cut.toFixed(2)} fill ${sS.totals.fill.toFixed(2)} | referencing cut ${sN.totals.cut.toFixed(2)} fill ${sN.totals.fill.toFixed(2)}`);
  ok(near(sS.totals.cut, sN.totals.cut, 1e-3) && near(sS.totals.fill, sN.totals.fill, 1e-3), 'volumes equal');
  // the source's elevation changes: raise the first profile point 1 m, reload
  S.change('raise', (s) => { s.alignments[0].pvis[0].z += 1; });
  const sS2 = S.sections(S.state.alignments[0]);
  const rl = RB.reloadWithBundle(N, res.id, S, 'civilcraft-road-corridor.civilcraft.json');
  ok(rl.ok && rl.changed && sameSections(sS2, setOf(N, res.id)) && !sameSections(sS, sS2), 'source elevation raised 1 m: after Reload the sections follow it');
  // the source's corridor gets wider
  S.change('wider', (s) => { s.alignments[0].corridor.lane = 4.5; s.alignments[0].corridor.parts.L[0].w = 4.5; s.alignments[0].corridor.parts.R[0].w = 4.5; });
  const sS3 = S.sections(S.state.alignments[0]);
  const rl2 = RB.reloadWithBundle(N, res.id, S, 'civilcraft-road-corridor.civilcraft.json');
  ok(rl2.ok && sameSections(sS3, setOf(N, res.id)) && !sameSections(sS2, sS3), 'source corridor wider: after Reload the sections follow it');
  const Rn = roundTrip(N);
  ok(sameSections(sS3, setOf(Rn, Rn.state.alignments[0].id)) && Rn.toJSON().version === 2, 'save and reopen the referencing file: same sections, version 2');
}

section('Templates the corridor names come along; a file with its own ground keeps it');
{
  const tplA = { id: 'tp1', name: 'Ditch', kind: 'corridor', points: [] };
  const other = { alignments: [{ id: 'a9', name: 'X', start: 0, pis: [{ x: 0, y: 0 }, { x: 100, y: 0 }], pvis: [], corridor: { on: true, regions: [{ from: 0, L: { uses: [{ tpl: 'tp1' }], end: null }, R: { uses: [{ tpl: 'tp1' }], end: null } }] }, sampling: null }], templates: [tplA] };
  const T = new Project(); let id = null;
  T.change('r', (s) => { id = CO.referenceAlignment(s, other, 'a9', 'x.civilcraft', (x) => T.nextId(x), undefined, { corridor: true }); }, { refOk: true });
  ok(T.state.templates?.length === 1 && T.state.templates[0].id === 'tp1' && T.state.alignments[0].corridor.regions[0].L.uses[0].tpl === 'tp1', 'the named template is copied with the corridor');
  const T2 = new Project(); T2.change('t', (s) => { s.templates = [{ id: 'tp1', name: 'Other', kind: 'corridor', points: [{ x: 1 }] }]; });
  T2.change('r', (s) => { CO.referenceAlignment(s, other, 'a9', 'x.civilcraft', (x) => T2.nextId(x), undefined, { corridor: true }); }, { refOk: true });
  const u = T2.state.alignments[0].corridor.regions[0].L.uses[0].tpl;
  ok(T2.state.templates.length === 2 && u !== 'tp1' && T2.state.templates.find((x) => x.id === u).name === 'Ditch' && T2.state.templates[0].name === 'Other', 'a different template with the same id here is kept; the copy gets a new id');
  const notes = CO.bundleNotes({ ...other, alignments: [{ ...other.alignments[0], corridor: { ...other.alignments[0].corridor, targets: [{}, {}] } }] }, 'a9');
  ok(notes.targets === 2, 'targets that stay in the source file are counted for the panel', notes);
  // own ground wins
  const O = flat(100); RB.referenceWithBundle(O, flat(90), 'none', 'x', { ground: true });
  const P2 = flat(100); const A9 = flat(90); A9.change('a', (s) => { s.alignments.push(road('a1', 'Main St', 105)); });
  RB.referenceWithBundle(P2, A9, 'a1', 'low.civilcraft', { ground: true, corridor: true });
  ok(P2.egHasOwn() && near(P2.eg().surface.elevationAt(500, 0), 100, 1e-6), 'a file with survey points of its own cuts its own ground, not the referenced one');
  ok(P2.refGroundId() && P2.extraList()[0].ref.role === 'ground', 'the referenced ground is still held, shown as an extra surface');
}

section('Words and panel');
{
  const ui = fs.readFileSync(path.join(APP, 'corridors-ui.js'), 'utf8');
  ok(/data-co-bring/.test(ui) && /data-co-refwhat/.test(ui) && /referenceWithBundle/.test(ui) && /reloadWithBundle/.test(ui), 'the Corridors panel has the choices, the what-is-referenced note and the bundle calls');
  for (const k of ['co.bring.ground', 'co.bring.corridor', 'co.what.title', 'co.what.ground', 'co.what.corridor', 'co.what.changes', 'co.what.missing']) ok(!!EN[k], 'key ' + k);
}
console.log(`\nrefbundle-1203c: ${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
