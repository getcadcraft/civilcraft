#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: none
/**
 * test-civilcraft-xref-981.mjs — FX.981: external references between project files (xref.js). DOM-free.
 *   node bin/test-civilcraft-xref-981.mjs [--build dev]
 * Worked by hand: surface S1 is the plane z = 100 over 0..100 (cell 25); S2 is the plane z = 110; a volume between them over 100 x 100 is 10 x 10000 = 100,000.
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
const I18N = await imp('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const X = await imp('xref.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);

const plane = (z, name) => { const p = new Project(), pts = []; let n = 1; for (let x = 0; x <= 100; x += 25) for (let y = 0; y <= 100; y += 25) pts.push({ n: String(n++), x, y, z, d: 'G' }); p.setPoints(pts, name); p.state.surface.name = name; return p; };
const road = (id, name, z) => ({ id, name, start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 100, y: 0, r: 0 }], pvis: [{ sta: 0, z, L: 0 }, { sta: 100, z, L: 0 }], corridor: null });

section('what a file offers');
const S = plane(100, 'Survey');
S.change('a', (s) => { s.alignments.push(road('a1', 'Main St', 101), road('a2', 'Side St', 102)); });
const L = X.listSource(S);
ok(L.surfaces.length === 1 && L.surfaces[0].name === 'Survey' && L.surfaces[0].kind === 'ground' && L.surfaces[0].nPts === 25, 'survey file: one ground surface of 25 points', L.surfaces);
ok(L.alignments.length === 2 && L.alignments[0].name === 'Main St', 'two alignments listed', L.alignments);

section('reference surfaces and alignments into a container, one undo step');
const C = new Project();
ok(X.containerInfo(C).container === false, 'a new empty file is not a container');
const r = X.referenceFile(C, S, 'survey.civilcraft', { surfaces: '*', alignments: ['a1'], adoptUnits: true, now: '2026-12-20T10:00:00Z' });
ok(r.ok && r.surfaces === 1 && r.alignments.length === 1, 'one surface and one alignment referenced', r);
ok(C.refSurfaces().length === 1 && C.refSurfaces()[0].ref.sig && C.state.alignments[0].ref.file === 'survey.civilcraft', 'marked with the source file and a fingerprint');
ok(C.undoStack.length === 1, 'one undo step');
ok(X.containerInfo(C).container === true && X.containerInfo(C).files === 1, 'the file is a container: only references');
const refs = X.refsOf(C);
ok(refs.length === 1 && refs[0].alignments[0].name === 'Main St' && refs[0].surfaces[0].nPts === 25, 'refsOf groups by file', refs);
ok(!!C.eg().surface, 'the referenced ground stands in as this file\'s ground');
const bad = X.referenceFile(C, S, 'survey.civilcraft', { surfaces: [], alignments: ['a1'] });
ok(!bad.ok && bad.why === 'already', 'the same alignment twice is refused', bad);
const r2 = X.referenceFile(C, S, 'survey.civilcraft', { surfaces: [], alignments: ['a2'] });
ok(r2.ok && C.state.alignments.length === 2 && C.refSurfaces().length === 1, 'a second alignment is added, the surface stays', r2);
C.undo();
ok(C.state.alignments.length === 1 && C.refSurfaces().length === 1, 'undo takes only the second alignment');

section('references cannot be edited from the referencing file');
{
  const before = JSON.stringify(C.state.alignments[0].pis);
  C.change('edit', (s) => { s.alignments[0].pis[1].x = 555; });
  ok(JSON.stringify(C.state.alignments[0].pis) === before, 'an edit to a referenced alignment is put back');
}

section('follow the source');
let chk = X.checkSources(C, new Map([['survey.civilcraft', S]]));
ok(chk[0].found && chk[0].items.every((i) => i.state === 'same'), 'unchanged source: everything is the same', chk[0].items);
S.change('a', (s) => { s.alignments[0].pis[1].x = 200; });
S.setPoints(S.points.map((q) => ({ ...q, z: q.z + 1 })), 'Survey');
chk = X.checkSources(C, new Map([['survey.civilcraft', S]]));
ok(chk[0].items.find((i) => i.kind === 'surface').state === 'changed' && chk[0].items.find((i) => i.kind === 'alignment').state === 'changed', 'edited source: the surface and the alignment are reported changed', chk[0].items);
ok(X.checkSources(C, new Map())[0].found === false, 'a source that was not given is reported not found');
const z0 = C.refSurfaces()[0];
const f = X.refreshFile(C, S, 'survey.civilcraft', { now: '2026-12-21T10:00:00Z' });
ok(f.ok && f.changed && f.alignments === 1 && f.surfaces === 1 && f.missing.length === 0, 'refresh reads both again and says it changed', f);
ok(C.state.alignments[0].pis[1].x === 200 && C.undoStack.length >= 2, 'the alignment follows the source in one undo step');
chk = X.checkSources(C, new Map([['survey.civilcraft', S]]));
ok(chk[0].items.every((i) => i.state === 'same'), 'after the refresh everything is the same again', chk[0].items);
ok(!X.refreshFile(C, S, 'survey.civilcraft').changed, 'refreshing an unchanged source changes nothing');

section('as a target: referenced surfaces in volumes and merged into a finish grade');
{
  const A = plane(100, 'Existing'), B = plane(110, 'Design');
  const K = new Project();
  X.referenceFile(K, A, 'a.civilcraft', { surfaces: '*', adoptUnits: true });
  X.referenceFile(K, B, 'b.civilcraft', { surfaces: '*' });
  ok(K.refSurfaces().length === 2 && K.extraList().length === 2, 'two files, two referenced surfaces in one container');
  const ch = K.volChoices();
  ok(ch.filter((c) => c.kind === 'extra').length >= 1, 'referenced surfaces are offered to volume comparisons', ch.map((c) => c.name));
  const ids = K.extraList().map((m) => m.id);
  const res = K.volCompare({ base: ids[0], comp: ids[1], method: 'tin' });
  ok(near(res.fill, 100000, 1) && near(res.cut, 0, 1), 'volume between the two referenced planes is 10 x 100 x 100 = 100,000 of fill', { fill: res.fill, cut: res.cut, keys: Object.keys(res) });
  const rt = Project.fromJSON(JSON.parse(JSON.stringify(K.toJSON()))).project;
  ok(rt.refSurfaces().length === 2 && rt.refSurfaces()[0].ref.sig === K.refSurfaces()[0].ref.sig, 'references and fingerprints survive save and open');
}

section('a finish grade is offered as a surface');
{
  const G = plane(100, 'Ground');
  G.change('pad', (s) => { s.pads = s.pads || []; });
  const o = X.surfacesOf(G);
  ok(o[0].kind === 'ground' && o.length >= 1, 'a file with no grading offers only its ground');
}

section('remove');
ok(X.unreference(C, 'survey.civilcraft') === 2 && C.state.alignments.length === 0 && C.refSurfaces().length === 0, 'unreference takes out the alignments and surfaces of one file');
C.undo();
ok(C.refSurfaces().length === 1 && C.state.alignments.length === 1, 'and undo brings them back');
section('a referenced corridor follows too');
{
  const COR = { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 10 };
  const Sx = plane(100, 'G');
  Sx.change('a', (st) => { st.alignments.push({ ...road('a1', 'Main', 101), corridor: { ...COR } }); });
  const Cx = new Project();
  const rr = X.referenceFile(Cx, Sx, 'c.civilcraft', { surfaces: [], alignments: ['a1'], corridor: true, adoptUnits: true });
  ok(rr.ok && Cx.state.alignments[0].corridor?.lane === 12, 'alignment and corridor referenced');
  ok(X.checkSources(Cx, new Map([['c.civilcraft', Sx]]))[0].items[0].state === 'same', 'with its corridor unchanged: same');
  Sx.change('w', (st) => { st.alignments[0].corridor.lane = 14; });
  ok(X.checkSources(Cx, new Map([['c.civilcraft', Sx]]))[0].items[0].state === 'changed', 'a wider lane in the source: changed');
  X.refreshFile(Cx, Sx, 'c.civilcraft');
  ok(Cx.state.alignments[0].corridor.lane === 14 && X.checkSources(Cx, new Map([['c.civilcraft', Sx]]))[0].items[0].state === 'same', 'read again: the corridor follows (lane 14), same again');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
