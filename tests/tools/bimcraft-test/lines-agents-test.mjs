/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lines-agents-test.mjs — 0.15 MW.603: lines_describe, lines_trim_extend and lines_align (line-agents.js) through host.js's dispatcher,
 * on a real IFC model, DOM-free. `node tools/bimcraft-test/lines-agents-test.mjs [--build dev]`. Millimetres.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bi = process.argv.indexOf('--build');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft', bi > 0 ? process.argv[bi + 1] : 'dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const require = createRequire(path.join(ROOT, 'tools/bimcraft-test/package.json'));
let WebIFC;
try { WebIFC = require('web-ifc'); } catch (e) { WebIFC = await import(path.join(ROOT, 'lib/ifc/api.js')); }
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn; console.log = console.warn = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; } };
let bad = 0, good = 0;
const ok = (c, label, detail) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && detail !== undefined ? ' (' + JSON.stringify(detail).slice(0, 300) + ')' : '')); };
const near = (a, b, e = 0.2) => Math.abs(a - b) <= e;

const { IfcModel } = await load('ifc-model.js'), { IfcEditor } = await load('ifc-edit.js'), { ModelWriter } = await load('model-write.js');
const OPS = await load('model-ops.js'), N = await load('new-model.js'), AG = await load('agents.js'), { createDispatcher } = await load('host.js');
const B = await load('model-beams.js'), M = await load('mep-model.js'), R = await load('res-railing.js'), PIN = await load('pin.js');

const bytes = new TextEncoder().encode(N.newBuilding({ name: 'Lines', levels: N.stackLevels(2, 3000, (i) => 'L' + (i + 1)), fileName: 'l.ifc', now: new Date('2026-12-11T12:00:00Z') }));
const eng = await quiet(IfcModel.create)(WebIFC, null);
await quiet((b) => eng.load(b))(bytes);
const ed = new IfcEditor(WebIFC, eng);
const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
const L = OPS.snapshotModel(ed).levels;
const d = createDispatcher({ server: { name: 'bimcraft', title: 'BimCraft', version: 'test' }, allowed: () => ['read', 'edit'] });
for (const def of AG.modelTools({ ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label: 'Assistant: ' + label }) })) d.tool(def);
const call = async (n, a = {}) => { const r = await d.call(n, a); if (r.isError) throw new Error(n + ': ' + (r.content?.[0]?.text || 'error')); return r.structuredContent; };
const err = async (n, a = {}) => { const r = await d.call(n, a); return r.isError ? (r.content?.[0]?.text || 'error') : ''; };
const steps = () => ed.changes.length;
const list = async () => (await call('lines_describe', {})).elements;
const get = async (guid) => (await list()).find((e) => e.guid === guid);

console.log('== tools are offered');
ok(AG.modelTools({ ed: () => ed, apply: async () => ({}) }).filter((x) => /^lines_/.test(x.name)).length === 3, 'three lines_ tools');

// a wall x = 6000 (type int-2x4, 100 thick?), a beam from (0,2000) to (5400,2000), a duct run crossing, three railings
await call('walls_add', { level: L[0].guid, points: [[6000, 0], [6000, 8000]], type: 'int-2x4' });
const rb = await call('beams_add', { level: L[0].guid, segments: [{ a: [0, 2000], b: [5400, 2000] }], width: 300, depth: 500 });
const beam = rb.beams[0];
let all = await list();
const wall = all.find((e) => e.kind === 'wall');
ok(!!wall && !!all.find((e) => e.guid === beam), 'describe lists the wall and the beam', all.map((e) => e.kind));

console.log('== 1. a beam 600 mm short of a wall is extended to its center line; one Undo puts it back');
const n0 = steps();
let r = await call('lines_trim_extend', { guid: beam, to: wall.guid, end: 'b' });
let b1 = await get(beam);
ok(r.changed && r.end === 'b' && near(b1.b[0], 6000) && near(b1.a[0], 0) && near(b1.b[1], 2000), 'beam now ends at x = 6000', b1);
ok(r.changes?.[0]?.from?.b?.[0] === 5400 && r.changes[0].to.b[0] === 6000 && r.action === 'extended' && near(r.by_mm, 600), 'answer: old and new ends, 600 mm', r);
ok(steps() === n0 + 1, 'one undo step', steps() - n0);
await ed.undo();
ok(near((await get(beam)).b[0], 5400), 'Undo gives the beam back');
r = await call('lines_trim_extend', { guid: beam, to: wall.guid, near: [5300, 2000] });
ok(r.end === 'b' && near((await get(beam)).b[0], 6000), 'a point near the end picks the end');
await ed.undo();
r = await call('lines_trim_extend', { guid: beam, line: [[6000, 0], [6000, 100]] });
ok(r.changed && near((await get(beam)).b[0], 6000), 'a line by two points (it runs on past them)');
await ed.undo();
ok(/same|Same|itself/i.test(await err('lines_trim_extend', { guid: beam, to: beam })), 'itself refused');
ok(/parallel|never meet/i.test(await err('lines_trim_extend', { guid: beam, line: [[0, 5000], [100, 5000]] })), 'parallel refused');

console.log('== 2. a duct run crossing a beam line is trimmed there, heights kept');
const run = await call('mep_run_add', { level: L[0].guid, kind: 'duct', points: [[3000, 0, 2600], [3000, 4000, 2600]], system: 'supply' }).catch((e) => ({ error: e.message }));
const runGuid = run.run;
ok(!!runGuid, 'duct run placed', run);
if (runGuid) {
  r = await call('lines_trim_extend', { guid: runGuid, to: beam, near: [3000, 4000] });
  const rr = M.readRuns(W()).find((x) => x.guid === runGuid), V = M.runVertices(rr);
  ok(r.changed && near(V[V.length - 1][1], 2000) && near(V[V.length - 1][2], 2600) && near(V[0][1], 0), 'the run ends on the beam line at its own height', V);
  await ed.undo();
}

console.log('== 3. three railings aligned');
const rl = [];
for (const y of [1000, 1300, 1700]) { const x = await call('railing_add', { level: L[0].guid, points: [[7000, y], [9000, y]] }); rl.push(x.railing); }
ok(rl.every(Boolean), 'three railings placed', rl);
if (rl.every(Boolean)) {
  const n1 = steps();
  r = await call('lines_align', { guids: rl, line: [[0, 1500], [10, 1500]] });
  ok(r.changed && r.changes.length === 3 && steps() === n1 + 1, 'three changes in one undo step', r);
  const ys = await Promise.all(rl.map(async (g) => (await get(g)).a[1]));
  ok(ys.every((y) => near(y, 1500)), 'all on y = 1500', ys);
  ok(near((await get(rl[0])).a[0], 7000) && near((await get(rl[0])).b[0], 9000), 'only moved across, not along');
  await ed.undo();
  r = await call('lines_align', { guids: rl, to: rl[0] });
  ok(r.changes.length === 2 && !r.changes.some((c) => c.guid === rl[0]) && near((await get(rl[0])).a[1], 1000), 'aligned to the first: two move, the first stays', r);
  await ed.undo();
}

console.log('== 4. pinned and curved refused');
const beam2 = (await call('beams_add', { level: L[0].guid, segments: [{ a: [0, 4000], b: [5400, 4000] }], width: 300, depth: 500 })).beams[0];
ed.modelChange(PIN.setPinned([beam2], true), { label: 'pin' });
const before = steps();
const msg = await err('lines_trim_extend', { guid: beam2, to: wall.guid, end: 'b' });
ok(/pinned/i.test(msg), 'pinned beam refused, names the pin', msg);
ok(steps() === before, 'nothing changed');
const beam3 = (await call('beams_add', { level: L[0].guid, segments: [{ a: [0, 6500], b: [5400, 6500] }], width: 300, depth: 500 })).beams[0];
ed.modelChange(OPS.op((w) => ({ id: B.remakeBeam(w, { ...B.readBeams(w).find((x) => x.guid === beam3), bulge: 0.2 }) })), { label: 'curve' });
ok(!!(await get(beam3))?.curved, 'a curved beam is listed as curved', await get(beam3));
const cm = await err('lines_trim_extend', { guid: beam3, to: wall.guid, end: 'b' });
ok(/curved/i.test(cm), 'curved beam refused, says curved', cm);
ok(/curved/i.test(await err('lines_align', { guids: [beam3], line: [[0, 7000], [10, 7000]] })), 'curved beam not aligned');
console.log('== 5. walls through the new tool, and the old tools');
const t0 = await call('walls_add', { level: L[0].guid, points: [[1000, 6000], [5000, 6000]], type: 'int-2x4' });
const w2 = (await list()).find((e) => e.kind === 'wall' && e.guid !== wall.guid);
r = await call('lines_trim_extend', { guid: w2.guid, to: wall.guid, end: 'b' });
ok(r.changed && near((await get(w2.guid)).b[0], 6000), 'wall trimmed/extended by lines_trim_extend', r);
await ed.undo();
const old = await call('walls_trim_extend', { wall: w2.guid, to: wall.guid, end: 'b' });
ok(old.changed === true && near((await get(w2.guid)).b[0], 6000), 'walls_trim_extend still works as before', old);

console.log((bad ? 'FAILED ' : 'ok ') + good + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
