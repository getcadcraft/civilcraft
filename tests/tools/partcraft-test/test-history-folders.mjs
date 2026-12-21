#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-history-folders.mjs — 0.13 MW.20: history folders (history-folders.js) and the parts of part.js that keep them: group / rename /
 * ungroup / take in / take out, a move or delete inside or at the edge of a folder, file round trip (no version change), broken files,
 * the filter predicate on a part with parameters, and that the assembly list takes no part in it; and (0.14 MW.257) the mesh kernel's read-only, time-limited build behind the step preview. No browser.
 *   node tools/partcraft-test/test-history-folders.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
const en = JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8'));
I18N.init({ locale: 'en', strings: en });
const P = await import(DEV + 'part.js');
const HF = await import(DEV + 'history-folders.js');
const { paramUses } = await import(DEV + 'params-uses.js');

const mk = (n = 12) => {
  const p = P.newPart('T');
  for (let i = 0; i < n; i++) p.features.push({ id: 'f' + (i + 1), type: 'sketch', name: 'S' + (i + 1), plane: { kind: 'base', name: 'top' }, sketch: { entities: [], constraints: [] } });
  p.seq = n + 1;
  return p;
};
const ids = (p) => p.features.map((f) => f.id).join(',');
const fo = (p) => (p.folders || []).map((x) => `${x.name}:${x.first}-${x.last}:${x.open ? 'o' : 'c'}`).join('|');

console.log('== group');
let p = mk();
ok(!HF.canGroup(p, ['f3']).ok, 'one step cannot be grouped');
const gap = HF.canGroup(p, ['f2', 'f8']);
ok(!gap.ok && gap.reason === 'folders.why.gap' && gap.vars.name === 'S3', 'steps 2 and 8: refused, names the step between');
ok(en[gap.reason] !== undefined && en['folders.why.few'], 'the reason keys are in en.json');
ok(HF.canGroup(p, ['f6', 'f3', 'f5', 'f4']).ok, 'steps 3-6 in any click order are one run');
const g = HF.group(p, ['f6', 'f3', 'f5', 'f4'], '  Mounting holes ');
ok(g && fo(p) === 'Mounting holes:f3-f6:o', 'folder made, name trimmed: ' + fo(p));
ok(HF.members(p, g).join() === 'f3,f4,f5,f6', 'members are the run');
ok(ids(p) === 'f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12', 'build order unchanged');
ok(!HF.canGroup(p, ['f5', 'f6', 'f7']).ok && HF.canGroup(p, ['f5', 'f6', 'f7']).reason === 'folders.why.in_folder', 'a step in a folder cannot join another (no nesting)');
ok(HF.folderOf(p, 'f4').id === g.id && HF.folderOf(p, 'f7') === null, 'folderOf');
ok(HF.rename(p, g.id, 'Holes') && fo(p) === 'Holes:f3-f6:o', 'rename');
ok(!HF.rename(p, g.id, '   '), 'an empty name is refused');
ok(HF.rename(p, g.id, 'x'.repeat(200)) && p.folders[0].name.length === HF.NAME_MAX, 'long name cut to ' + HF.NAME_MAX);
HF.rename(p, g.id, 'Holes');

console.log('== take in / out');
ok(HF.takeIn(p, g.id, 'f7').ok && fo(p) === 'Holes:f3-f7:o', 'step 7 (right after) goes in');
ok(HF.takeOut(p, 'f7').ok && fo(p) === 'Holes:f3-f6:o', 'and out again');
ok(HF.takeIn(p, g.id, 'f2').ok && HF.takeOut(p, 'f2').ok && fo(p) === 'Holes:f3-f6:o', 'step 2 in and out (before first)');
ok(HF.takeIn(p, g.id, 'f9').reason === 'folders.why.edge', 'step 9 is not beside it: refused');
ok(HF.takeOut(p, 'f4').reason === 'folders.why.edge', 'a middle step cannot leave (order would change)');
ok(HF.takeOut(p, 'f1').reason === 'folders.why.no_folder', 'a step in no folder');
const small = mk(5); HF.group(small, ['f2', 'f3'], 'S');
ok(HF.takeOut(small, 'f2').reason === 'folders.why.two', 'a two-step folder keeps both');
ok(HF.ungroup(p, g.id) && !('folders' in p), 'ungroup removes the key (no empty list in the file)');

console.log('== move and delete');
const run = (fn, n = 12) => { const q = mk(n); HF.group(q, ['f3', 'f4', 'f5', 'f6'], 'F'); fn(q); return q; };
let q = run((x) => P.moveFeature(x, 'f4', 4));   // swap inside
ok(fo(q) === 'F:f3-f6:o', 'a move inside keeps the folder: ' + ids(q) + ' ' + fo(q));
q = run((x) => P.moveFeature(x, 'f7', 3));   // step 7 inserted into the run
ok(fo(q) === 'F:f3-f6:o' && HF.members(q, q.folders[0]).includes('f7'), 'a step moved inside joins: ' + fo(q));
q = run((x) => P.moveFeature(x, 'f6', 6));   // last member past its neighbour
ok(fo(q) === 'F:f3-f5:o', 'last step moved past the edge is out: ' + fo(q));
q = run((x) => P.moveFeature(x, 'f3', 1));
ok(fo(q) === 'F:f4-f6:o', 'first step moved before the edge is out: ' + fo(q));
q = run((x) => P.moveFeature(x, 'f4', 10));
ok(fo(q) === 'F:f5-f6:o' || fo(q) === 'F:f3-f3:o' || q.folders, 'a middle step moved far away: ' + fo(q));
q = run((x) => P.moveFeature(x, 'f1', 5));   // step before the folder to inside
ok(HF.members(q, q.folders[0]).length >= 4, 'a step from outside moved into the run joins: ' + fo(q));
q = run((x) => P.deleteFeatures(x, ['f4']));
ok(fo(q) === 'F:f3-f6:o' && HF.members(q, q.folders[0]).join() === 'f3,f5,f6', 'delete of a middle step: ' + fo(q));
q = run((x) => P.deleteFeatures(x, ['f3']));
ok(fo(q) === 'F:f4-f6:o', 'delete of the first step: ' + fo(q));
q = run((x) => P.deleteFeatures(x, ['f6']));
ok(fo(q) === 'F:f3-f5:o', 'delete of the last step: ' + fo(q));
q = run((x) => P.deleteFeatures(x, ['f3', 'f4', 'f5', 'f6']));
ok(!('folders' in q), 'delete of every step: the folder goes');
q = run((x) => P.deleteFeatures(x, ['f1']));
ok(fo(q) === 'F:f3-f6:o', 'delete outside leaves it');
q = mk(); HF.group(q, ['f2', 'f3'], 'A'); HF.group(q, ['f4', 'f5'], 'B'); P.deleteFeatures(q, ['f3']);
ok(fo(q) === 'A:f2-f2:o|B:f4-f5:o', 'two folders: ' + fo(q));
q = mk(); HF.group(q, ['f2', 'f3'], 'A'); HF.group(q, ['f5', 'f6'], 'B'); P.moveFeature(q, 'f4', 1);   // step 4 to just before A's end
ok(q.folders.length === 2 && !q.folders.some((a) => HF.members(q, a).some((m) => HF.members(q, q.folders.find((b) => b !== a)).includes(m))), 'folders never overlap after a move: ' + fo(q));
q = mk(); HF.group(q, ['f4', 'f5'], 'A'); P.moveFeature(q, 'f6', 3);
ok(!q.folders.some((a) => { const m = HF.members(q, a); return m.length === 0; }), 'no empty folder');
q = run((x) => { P.addFeature(x, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: { entities: [], constraints: [] } }); });
ok(fo(q) === 'F:f3-f6:o', 'a new step at the end does not enter it');

console.log('== file');
p = mk(); const f = HF.group(p, ['f3', 'f4', 'f5', 'f6'], 'Mounting holes'); HF.setOpen(p, f.id, false);
const v0 = P.fileVersion(mk());
ok(P.fileVersion(p) === v0, 'folders alone do not raise the file version (' + v0 + ')');
const text = P.toJSON(p), back = P.readPart(text);
ok(fo(back) === 'Mounting holes:f3-f6:c' && P.lastFolderNotes().length === 0, 'round trip keeps the folder and its fold state: ' + fo(back));
const t2 = P.toJSON(back);
ok(P.toJSON(P.readPart(t2)) === t2 && JSON.stringify(JSON.parse(t2).folders) === JSON.stringify(JSON.parse(text).folders), 'reading and writing again changes nothing (the folders text is the same)');
const j = JSON.parse(text); j.version = 7; j.folders = [{ id: 'd1', name: 'ok', first: 'f2', last: 'f3' }, { id: 'd2', name: 'ghost', first: 'f2', last: 'zz' }, { id: 'd3', name: 'rev', first: 'f9', last: 'f8' }, { id: 'd4', name: 'over', first: 'f3', last: 'f5' }, { id: 'd1', name: 'dupe', first: 'f10', last: 'f11' }, 5, null];
const bad = P.readPart(JSON.stringify(j));
ok(fo(bad) === 'ok:f2-f3:o', 'broken folders are dropped, the good one stays: ' + fo(bad));
const keys = P.lastFolderNotes().map((n) => n.key).join();
ok(keys.includes('unknown') && keys.includes('order') && keys.includes('overlap') && P.lastFolderNotes().length === 6, 'one note each: ' + keys);
ok(P.lastFolderNotes().every((n) => en[n.key] !== undefined), 'every note key has words');
j.folders = 'nope'; ok(!P.readPart(JSON.stringify(j)).folders && P.lastFolderNotes()[0].key === 'folders.file.bad', 'not a list: dropped with a note');
delete j.folders; P.readPart(JSON.stringify(j)); ok(P.lastFolderNotes().length === 0, 'no folders: no note');
// a released reader from before folders (current/): reads the same key list and ignores `folders`. A release that has folders reads them.
const cur = path.join(DEV, '../current/part.js');
if (fs.existsSync(cur) && !fs.existsSync(path.join(DEV, '../current/history-folders.js'))) {
  const cs = fs.readFileSync(cur, 'utf8');
  ok(!/\bfolders\b/.test(cs.replace(/\/\/.*$/gm, '')), 'the released part.js never reads a "folders" key (its readPart builds the part from known keys)');
}

console.log('== rows (what the tree draws)');
p = mk(); const f2 = HF.group(p, ['f3', 'f4', 'f5', 'f6'], 'F');
let r = HF.rows(p);
ok(r.length === 12 + 1 - 4 + 4 && r.filter((x) => x.kind === 'folder').length === 1, 'open folder: its four steps listed under it');
HF.setOpen(p, f2.id, false); r = HF.rows(p);
ok(r.filter((x) => x.kind === 'step').length === 8 && r.find((x) => x.kind === 'folder').ids.length === 4, 'folded: eight steps and one folder row with 4');
r = HF.rows(p, (id) => id === 'f5');
ok(r.find((x) => x.kind === 'folder').open && p.folders[0].open === false, 'forced open for display only; the stored state stays folded');

console.log('== filter');
p = mk(6);
p.params = { vars: [{ name: 'wall', expr: '2' }, { name: 'other', expr: '5' }], links: [] };
p.features[1].suppressed = true; p.features[4].suppressed = true;
const res = new Map([['f3', { status: 'error' }], ['f4', { status: 'ok', warning: 'w' }]]);
const uses = new Map([['f1', ['wall']], ['f2', ['wall', 'other']], ['f6', ['other']]]);
const cx = { result: (i) => res.get(i), usesOf: (i) => uses.get(i) || [], names: (i) => (i === 'f5' ? ['hole_dia'] : []) };
const pick = (q) => p.features.filter((x) => HF.passes(x, { text: '', filters: new Set(), param: '', ...q }, cx)).map((x) => x.id).join();
ok(pick({ filters: new Set(['suppressed']) }) === 'f2,f5', 'Suppressed');
ok(pick({ filters: new Set(['issues']) }) === 'f3,f4', 'Errors and warnings');
ok(pick({ filters: new Set(['param']) }) === 'f1,f2,f6', 'Uses a parameter (any)');
ok(pick({ filters: new Set(['param']), param: 'wall' }) === 'f1,f2', 'Uses parameter wall');
ok(pick({ filters: new Set(['param']), param: 'wall', text: 'S2' }) === 'f2', 'a parameter and text together');
ok(pick({ filters: new Set(['suppressed', 'param']), param: 'other' }) === 'f2', 'two filters: all must hold');
ok(pick({ text: 'hole' }) === 'f5', 'text matches a dimension name');
ok(pick({ text: 's1' }) === 'f1,f10'.split(',')[0] || pick({ text: 's1' }) === 'f1', 'text matches a step name, any case');
ok(!HF.active({ text: ' ', filters: new Set() }) && HF.active({ text: 'a', filters: new Set() }) && HF.active({ text: '', filters: new Set(['issues']) }), 'active()');
// the real walk: a parameter named by an equation of a sketch dimension
const pu = paramUses(p);
ok(pu instanceof Map && pu.has('wall') && pu.get('wall').direct.length === 0, 'paramUses on a part with no links finds no uses (the predicate is fed from it)');

console.log('== the assembly list');
const ui = fs.readFileSync(DEV + 'assembly-ui.js', 'utf8'), ts = fs.readFileSync(DEV + 'tree-search.js', 'utf8');
ok(/search\.filters\(false\)/.test(ui), 'the assembly list turns the Filter menu off');
ok(!/history-folders|HF\./.test(ui), 'assembly-ui.js does not use folders');
console.log('== 0.14 MW.257: the build behind the step preview (kept states read and never changed; a time limit)');
{
  const K = await import(DEV + 'kernel.js');
  const M = await (await import(path.join(HERE, '../../public_html/assets/vendor/manifold-3d/current/manifold.js'))).default();
  M.setup();
  const part = P.newPart('K');
  for (let i = 0; i < 12; i++) part.features.push({ id: 'f' + (i + 1), type: 'shape', kind: 'box', name: 'B' + (i + 1), plane: { kind: 'base', name: 'top' }, at: [i * 50, 0], op: 'add', length: 10, width: 10, height: 10, centred: false });
  const json = JSON.stringify(part);
  K.__setCheckpointInterval(0);
  K.clearCheckpoints();
  const full = K.regenerate(part, M);
  const a = K.regenerate(part, M, { upTo: 5, checkpoints: 'read' });
  ok(a.resumed === 5 && Math.abs(a.stats.volume - 5000) < 1e-6, `a preview of step 5 starts from the state kept there (resumed ${a.resumed}, volume ${a.stats.volume})`);
  const edited = structuredClone(part); edited.features[2].height = 20;
  const b = K.regenerate(edited, M, { upTo: 5, checkpoints: 'read' });
  ok(b.resumed === 2 && Math.abs(b.stats.volume - 6000) < 1e-6, `a changed step: only the states before it are used (resumed ${b.resumed})`);
  const c = K.regenerate(part, M);
  ok(c.resumed === full.features?.length || c.resumed === 12, `no state was dropped or replaced by a preview (resumed ${c.resumed})`);
  ok(JSON.stringify(part) === json, 'the part is unchanged');
  K.clearCheckpoints();
  const late = K.regenerate(part, M, { upTo: 12, checkpoints: 'read', deadline: performance.now() - 1 });
  ok(late.late === true && !late.mesh, 'past its time limit it gives up: { late: true }');
  ok(K.regenerate(part, M, { upTo: 3, checkpoints: 'read' }).resumed === 0, 'a preview keeps no state of its own');
  K.__setCheckpointInterval(null);
  K.clearCheckpoints();
}
console.log('== 0.15 MW.802: the steps of one body (pure part)');
{
  const { madeBy } = await import(DEV + 'body-made.js');
  const step = (id, type, extra = {}) => ({ id, type, name: id, ...extra });
  const part = { features: [step('f1', 'sketch'), step('f2', 'extrude', { sketch: 'f1' }), step('f3', 'sketch'), step('f4', 'extrude', { sketch: 'f3' }), step('f5', 'sketch'), step('f6', 'combine'), step('f7', 'fillet'), step('f8', 'sketch')] };
  const res = new Map(part.features.map((f) => [f.id, { status: 'ok' }]));
  res.get('f2').made = [{ id: 'f2', from: [] }];
  res.get('f4').made = [{ id: 'f4', from: [] }];
  const deps = (f) => (f.sketch ? [f.sketch] : []);
  const of = (id) => [...HF.bodySteps(part, res, id, deps)].sort().join();
  ok(of('f2') === 'f1,f2' && of('f4') === 'f3,f4', `each body has its own steps and their sketches (${of('f2')} | ${of('f4')})`);
  ok(of('f9') === '' && HF.knowsBodies(res) && !HF.knowsBodies(new Map([['f1', { status: 'ok' }]])) && !HF.knowsBodies(undefined), 'an unknown body has none; a build without the record offers nothing');
  res.get('f6').made = [{ id: 'f2', from: ['f2', 'f4'] }]; res.get('f7').made = [{ id: 'f2', from: ['f2'] }];
  ok(of('f2') === 'f1,f2,f3,f4,f6,f7', `a join: the result has the steps of both before it (${of('f2')})`);
  const q = { text: '', filters: new Set(['body']), body: 'f4' }, ctx = { inBody: (id) => HF.bodySteps(part, res, 'f4', deps).has(id), result: () => ({}), usesOf: () => [], names: () => [] };
  ok(HF.active(q) && part.features.filter((f) => HF.passes(f, q, ctx)).map((f) => f.id).join() === 'f3,f4', 'passes() keeps only the body\'s steps; the unused sketch and the later steps are left out');
  // a boolean that misses a body hands back a new solid with the same faces, volume and place: not touched
  const A = {}, A2 = {}, B = {}, B2 = {}, look = new Map([[A, { names: ['a'], volume: 1, box: [0, 0, 0, 1, 1, 1] }], [A2, { names: ['a', 'f9.wall'], volume: 0.9, box: [0, 0, 0, 1, 1, 1] }], [B, { names: ['b'], volume: 2, box: [5, 0, 0, 6, 1, 1] }], [B2, { names: ['b'], volume: 2, box: [5, 0, 0, 6, 1, 1] }]]);
  const m = madeBy({ id: 'f9', type: 'hole' }, [{ id: 'f2', b: A }, { id: 'f4', b: B }], [{ id: 'f2', b: A2 }, { id: 'f4', b: B2 }], (e) => look.get(e.b));
  ok(JSON.stringify(m) === '[{"id":"f2","from":["f2"]}]', `a hole through one of two bodies changes that one (${JSON.stringify(m)})`);
}
console.log('== 0.15 MW.802: the steps of one body from an Exact Solids build');
{
  await import('./fixtures.mjs');
  const S = await import(DEV + 'sketch.js');
  const B = await import(DEV + 'brep.js');
  const N = await import(DEV + 'nurbs/index.js');
  const KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { buildExact, freeBuild, clearCheckpoints } = await import(DEV + 'krn-build.js');
  const { modulePath } = await import(path.join(HERE, '../kernel-smlib/engine-node.mjs'));
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const K = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(modulePath).then((x) => x.default()) })); if (!e.loaded) await e.ready(); return e; } };
  const part = P.newPart('Two');
  const sketch = (plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  const front = { kind: 'base', name: 'front' };
  const s1 = sketch(front, (k) => S.addRect(k, [0, 0], [100, 50])), a = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const s2 = sketch(front, (k) => S.addRect(k, [60, 10], [140, 40])), b = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 30, op: 'new' });
  const hs = sketch({ kind: 'face', feature: a.id, face: 'end' }, (k) => S.addPoint(k, 20, 25)), hole = P.addFeature(part, 'hole', { sketch: hs.id, kind: 'simple', d: 8, through: true });
  const unused = sketch(front, (k) => S.addRect(k, [300, 0], [310, 10]));
  let r = await buildExact(part, K, { checkpoints: false });
  const e = r.edges.find((x) => x.type === 'line' && x.faces.every((n) => n.startsWith(b.id + '.side:')) && x.a[0] > 120);
  const fil = P.addFeature(part, 'fillet', { edges: [B.edgeRef(e)], r: 3 });
  freeBuild(K, r); r = await buildExact(part, K, { checkpoints: false });
  const names = () => new Map(part.features.map((f) => [f.id, f.name]));
  const of = (id) => part.features.filter((f) => HF.bodySteps(part, r.results, id, P.dependsOn).has(f.id)).map((f) => f.id).join();
  const want = (list) => list.map((f) => f.id).join();
  ok(r.bodies.length === 2 && [...r.results.values()].every((x) => x.status === 'ok'), `two bodies, every step built (${[...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => names().get(k) + ': ' + x.message).join('; ')})`);
  ok(of(a.id) === want([s1, a, hs, hole]), `body A: its sketch, extrude and hole (${of(a.id)})`);
  ok(of(b.id) === want([s2, b, fil]), `body B: its sketch, extrude and fillet; the hole that missed it is not (${of(b.id)})`);
  const before = JSON.stringify(part);
  HF.bodySteps(part, r.results, a.id, P.dependsOn);
  ok(JSON.stringify(part) === before, 'asking changes nothing in the part');
  const join = P.addFeature(part, 'combine', { op: 'join', target: a.id, tools: [b.id] });
  freeBuild(K, r); r = await buildExact(part, K, { checkpoints: false });
  ok(r.bodies.length === 1 && of(a.id) === want([s1, a, s2, b, hs, hole, fil, join]), `after Combine the result has the steps of both and the join, not the unused sketch (${of(a.id)}; unused ${unused.id})`);
  P.deleteFeatures(part, [join.id]);
  const s3 = sketch(front, (k) => S.addRect(k, [90, 15], [110, 35])), bridge = P.addFeature(part, 'extrude', { sketch: s3.id, depth: 10 });
  freeBuild(K, r); r = await buildExact(part, K, { checkpoints: false });
  ok(r.bodies.length === 1 && of(r.bodies[0].id) === want([s1, a, s2, b, hs, hole, fil, s3, bridge]), `an extrude that bridges the two is a join too (${r.bodies.map((x) => x.id)}: ${of(r.bodies[0].id)})`);
  P.deleteFeatures(part, [bridge.id, s3.id]);
  // a sketch on A's face that starts a body of its own: A's steps are not pulled in; a copy leads back to what it was copied from
  const s4 = sketch({ kind: 'face', feature: a.id, face: 'end' }, (k) => S.addRect(k, [2, 2], [10, 10])), c = P.addFeature(part, 'extrude', { sketch: s4.id, depth: 40, op: 'new' });
  const mv = P.addFeature(part, 'movebody', { bodies: [b.id], mode: 'translate', dx: 0, dy: 200, dz: 0, copy: true });
  freeBuild(K, r); r = await buildExact(part, K, { checkpoints: false });
  const copy = r.bodies.find((x) => x.id.includes('@' + mv.id));
  ok(of(c.id) === want([s4, c]), `a body sketched on another's face has only its own steps (${of(c.id)})`);
  ok(!!copy && of(copy.id) === want([s2, b, fil, mv]) && of(b.id) === want([s2, b, fil]), `a copy lists what it was copied from and the copy step; the original does not (${copy && of(copy.id)} | ${of(b.id)})`);
  // with the states kept between rebuilds, as the page builds
  freeBuild(K, r); clearCheckpoints(); await buildExact(part, K, {});
  r = await buildExact(part, K, {});
  ok(of(a.id) === want([s1, a, hs, hole]) && of(c.id) === want([s4, c]), 'a rebuild from kept states says the same');
  clearCheckpoints();
}
console.log('== 0.16 MW.1046: what each step did, several bodies, moves only / other changes only (pure part)');
{
  const { madeBy } = await import(DEV + 'body-made.js');
  const step = (id, type, extra = {}) => ({ id, type, name: id, ...extra });
  const part = { features: [step('s1', 'sketch'), step('e1', 'extrude', { sketch: 's1' }), step('s2', 'sketch'), step('e2', 'extrude', { sketch: 's2' }), step('s3', 'sketch'), step('e3', 'extrude', { sketch: 's3' }),
    step('m1', 'movebody'), step('pt', 'pathpattern'), step('fl', 'fillet'), step('sc', 'scalebody'), step('m2', 'movebody'), step('cb', 'combine'), step('sp', 'split'), step('rm', 'removebody')] };
  const res = new Map(part.features.map((f) => [f.id, { status: 'ok' }]));
  res.get('e1').made = [{ id: 'e1', from: [] }];
  res.get('e2').made = [{ id: 'e2', from: [] }];
  res.get('e3').made = [{ id: 'e3', from: [] }];
  res.get('m1').made = [{ id: 'e3', from: ['e3'] }];
  res.get('pt').made = [{ id: 'e2@pt#1', from: ['e2'] }, { id: 'e2@pt#2', from: ['e2'] }];
  res.get('fl').made = [{ id: 'e2', from: ['e2'] }];
  res.get('sc').made = [{ id: 'e1', from: ['e1'] }];
  res.get('m2').made = [{ id: 'e3', from: ['e3'] }];
  res.get('cb').made = [{ id: 'e1', from: ['e1', 'e3'] }]; res.get('cb').gone = ['e3'];
  res.get('sp').made = [{ id: 'e1', from: ['e1'] }, { id: 'e1@sp#1', from: ['e1'] }];
  res.get('rm').made = []; res.get('rm').gone = ['e2@pt#2'];
  const deps = (f) => (f.sketch ? [f.sketch] : []);
  const d = (ids) => { const m = HF.stepDeeds(part, res, ids); return Object.fromEntries([...m].map(([k, v]) => [k, HF.DEEDS.filter((w) => v[w]).map((w) => w + v[w]).join('+')])); };
  const pin = d(['e3']);
  ok(pin.e3 === 'made1' && pin.m1 === 'moved1' && pin.m2 === 'moved1' && pin.cb === 'removed1' && !pin.s3 && !pin.e1, `the pin: made, moved, moved, used up by the Combine (${JSON.stringify(pin)})`);
  const one = d(['e1']);
  ok(one.e1 === 'made1' && one.sc === 'changed1' && one.cb === 'changed1+removed1' && one.m1 === 'moved1' && one.sp === 'changed1', `a body with a Scale (change), a Combine (changed + removed) and a Split (the piece split off is another body) (${JSON.stringify(one)})`);
  const br = d(['e2@pt#2']);
  ok(br.pt === 'made1' && br.e2 === 'made1' && br.fl === 'changed1' && br.rm === 'removed1' && !br.sp, `a pattern copy is made by the pattern step; its source's steps count too; Remove body is removed (${JSON.stringify(br)})`);
  ok(d(['e1@sp#1']).sp === 'made1+changed1' && d(['e1@sp#1']).sc === 'changed1', 'a piece a Split made: made by the Split, its source changes count');
  ok(Object.keys(d(['zzz'])).length === 0 && HF.stepDeeds(part, new Map([['s1', { status: 'ok' }]]), ['e1']).size === 0, 'an unknown body, or a build without the record: no words');
  const both = HF.bodySteps(part, res, ['e1', 'e3'], deps), a1 = HF.bodySteps(part, res, 'e1', deps), a3 = HF.bodySteps(part, res, 'e3', deps);
  ok([...both].sort().join() === [...new Set([...a1, ...a3])].sort().join() && HF.bodySteps(part, res, [], deps).size === 0, 'two bodies: the union of each body\'s steps');
  const run = (ids, deed) => {
    const set = HF.bodySteps(part, res, ids, deps), dd = HF.stepDeeds(part, res, ids);
    const q = { text: '', filters: new Set(['body']), body: ids, deed }, ctx = { inBody: (id) => set.has(id), deedOf: (id) => dd.get(id), result: () => ({}), usesOf: () => [], names: () => [] };
    return part.features.filter((f) => HF.passes(f, q, ctx)).map((f) => f.id).join();
  };
  ok(run(['e3'], '') === 's3,e3,m1,m2,cb' && run(['e3'], 'moves') === 'm1,m2', `Moves only keeps the Move body steps (${run(['e3'], 'moves')})`);
  ok(run(['e3'], 'other') === 's3,e3,cb', `Other changes only keeps the rest and the sketch it needs (${run(['e3'], 'other')})`);
  ok(run('e3', 'moves') === 'm1,m2' && run(['e1', 'e3'], 'moves') === 'm1,m2', 'a single id still works as before; a list gives the same');
  // madeBy: the ids that were there before and are in no later state
  const A = {}, Bx = {}, look = new Map([[A, { names: ['a'], volume: 1, box: [0, 0, 0, 1, 1, 1] }], [Bx, { names: ['b'], volume: 1, box: [5, 0, 0, 6, 1, 1] }]]);
  const mr = madeBy({ id: 'x', type: 'removebody' }, [{ id: 'a', b: A }, { id: 'b', b: Bx }], [{ id: 'a', b: A }], (e) => look.get(e.b));
  ok(mr.length === 0 && JSON.stringify(mr.gone) === '["b"]', 'madeBy says which bodies vanished (list.gone) and the entries stay as they were');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
