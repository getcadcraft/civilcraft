/* SPDX-License-Identifier: Apache-2.0 */
/**
 * line-elements-test.mjs — MW.271 on BimCraft's real IFC model, DOM-free: the line adapter (trim, split, offset, move) and beams cut back
 * at columns. `node tools/bimcraft-test/line-elements-test.mjs [--build dev]`. Millimetres; every expected value follows from the geometry.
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
const ok = (c, label, detail) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && detail !== undefined ? ' (' + JSON.stringify(detail) + ')' : '')); };
const near = (a, b, e = 0.1) => Math.abs(a - b) <= e;

const { IfcModel } = await load('ifc-model.js');
const { IfcEditor } = await load('ifc-edit.js');
const { ModelWriter } = await load('model-write.js');
const OPS = await load('model-ops.js'), N = await load('new-model.js'), LE = await load('line-elements.js'), BC = await load('beam-cuts.js');
const B = await load('model-beams.js'), C = await load('model-columns.js'), M = await load('mep-model.js'), R = await load('res-railing.js');
const G = await load('model-grids.js'), RB = await load('room-bounds.js'), SO = await load('spaces-ops.js'), TR = await load('model-trim.js'), PIN = await load('pin.js');

const fresh = async () => {
  const bytes = new TextEncoder().encode(N.newBuilding({ name: 'Lines', levels: N.stackLevels(2, 3000, (i) => 'L' + (i + 1)), fileName: 'l.ifc', now: new Date('2026-12-07T12:00:00Z') }));
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(bytes);
  const ed = new IfcEditor(WebIFC, eng);
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L = OPS.snapshotModel(ed).levels;
  const run = (o) => ed.modelChange(o, { label: 't' });
  return { ed, W, L, run, els: () => LE.readLineElements(W(), L[0].id), beams: () => B.readBeams(W()), runs: () => M.readRuns(W()) };
};
const refused = (fn, key) => { try { fn(); return false; } catch (e) { return e.key === key || String(e.message).includes(key); } };

console.log('== cut maths (beam-cuts.js)');
{
  const cols = [{ at: [0, 0], width: 400, depth: 400, shape: 'rect' }, { at: [6000, 0], width: 400, depth: 400, shape: 'rect' }];
  const p = BC.beamPieces([0, 0], [6000, 0], cols, { cut: true });
  ok(p.length === 1 && near(p[0][0], 200) && near(p[0][1], 5600), 'center to center 6000 between 400 columns: 200 to 5800', p);
  ok(near(BC.beamPieces([0, 0], [6000, 0], cols, { cut: false })[0][1], 6000), 'switch off: 6000');
  ok(near(BC.beamPieces([0, 0], [6000, 0], cols, { cut: true, gap: 10 })[0][1], 5580), 'gap 10 at each face: 5580');
  ok(near(BC.beamPieces([0, 0], [6000, 0], cols, { cut: true, cutA: 'off' })[0][1], 5800), 'start not cut: 5800');
  ok(near(BC.beamPieces([0, 0], [6000, 0], cols, { cut: false, cutB: 'on' })[0][1], 5800), 'only the end cut: 5800');
  const through = BC.beamPieces([-1000, 0], [1000, 0], [cols[0]], { cut: true });
  ok(through.length === 2 && near(through[0][1], 800) && near(through[1][0], 1200), 'a beam passing through a column: two stretches', through);
  const round = BC.beamPieces([0, 0], [3000, 0], [{ at: [0, 0], width: 500, shape: 'round' }], { cut: true });
  ok(near(round[0][0], 250), 'a round column: stops at its radius', round);
  ok(near(BC.beamPieces([0, 0], [100, 0], [cols[0]], { cut: true })[0][1], 100), 'a beam wholly inside a column keeps its length');
  const miss = BC.nearMiss([350, 0], [5800, 0], cols);
  ok(miss.length === 1 && miss[0].end === 'a' && near(miss[0].short, 150), 'an end 150 short of its column is reported; one touching a face is not', miss);
  ok(!BC.nearMiss([600, 0], [5800, 0], cols).length, '400 short: not reported (reach 300)');
}

console.log('== beams and columns in the model');
{
  const m = await fresh(), st = m.L[0].guid;
  ok(B.readBeamCuts(m.W()).cut === true, 'a new building cuts beams back');
  m.run(C.placeColumns({ storey: st, points: [[0, 0], [6000, 0]], shape: 'rect', width: 400, depth: 400, height: 3000 }));
  m.run(B.placeBeams({ storey: st, segs: [{ a: [0, 0], b: [6000, 0] }], height: 3000 }));
  let b = m.beams()[0];
  const qto = () => Number(m.W().readPset(m.beams()[0].id, 'Qto_BeamBaseQuantities')?.Length ?? NaN);
  ok(near(b.netLen, 5600) && near(b.len, 6000) && near(b.a[0], 0) && near(b.b[0], 6000), 'cut to 5600; the stored ends stay at the column centers', [b.netLen, b.len]);
  const ifc = new TextDecoder().decode(m.ed.api.SaveModel(m.ed.mid));
  ok(/IFCEXTRUDEDAREASOLID\([^;]*,5600\.\)/.test(ifc), 'the IFC body is written at its cut length');
  m.run(B.setBeamCuts({ cut: false }));
  ok(near(m.beams()[0].netLen, 6000), 'project switch off: 6000 again', m.beams()[0].netLen);
  m.run(B.setBeamCuts({ cut: true, gap: 20 }));
  ok(near(m.beams()[0].netLen, 5560), 'gap 20: 5560', m.beams()[0].netLen);
  m.run(C.removeColumns([C.readColumns(m.W())[1].guid]));
  ok(near(m.beams()[0].netLen, 5780), 'a column removed: that end runs out to its stored end', m.beams()[0].netLen);
  const A = await load('analysis-bim.js');
  const saved = await quiet(IfcModel.create)(WebIFC, null);   // as the app does it: the saved file, opened
  await quiet((x) => saved.load(x))(m.ed.api.SaveModel(m.ed.mid));
  const e2 = new IfcEditor(WebIFC, saved);
  const f = A.readFrameElements(WebIFC, e2.api, e2.mid).elements.find((x) => x.type === 'beam');
  ok(f && near(Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), 6000, 0.5), 'frame analysis reads the center-to-center line', f && [f.a, f.b]);
  void qto;
}

console.log('== trim, extend and corner on mixed kinds');
{
  const m = await fresh(), st = m.L[0].guid;
  m.run(OPS.drawWalls({ storey: st, segs: [{ a: [3000, -2000], b: [3000, 2000] }], typeKey: 'int-2x4', height: 2700 }));
  m.run(B.placeBeams({ storey: st, segs: [{ a: [0, 0], b: [5000, 0] }], height: 3000 }));
  const by = (kind) => m.els().filter((e) => e.kind === kind);
  const wall = by('wall')[0];
  let plan = TR.trimPlan(by('beam')[0], wall, [500, 0]);
  const n0 = m.ed.changes.length;
  m.run(LE.setLines([{ el: by('beam')[0], ...plan }]));
  ok(near(m.beams()[0].b[0], 3000) && m.ed.changes.length === n0 + 1, 'the beam ends on the wall center line, one step', m.beams()[0].b);
  m.ed.undo();
  ok(near(m.beams()[0].b[0], 5000), 'undo restores it', m.beams()[0].b);
  // a sloped pipe extended to a duct keeps its fall
  m.run(M.placeRun({ ...M.runDefaults('pipe', 'san', undefined), storey: st, points: [[0, 5000, 1000], [2000, 5000, 1000]], slope: 0.02 }));
  m.run(M.placeRun({ ...M.runDefaults('duct', 'supply'), storey: st, points: [[3000, 4000, 2500], [3000, 6000, 2500]] }));
  plan = TR.trimPlan(by('pipe')[0], by('duct')[0], [1900, 5000]);
  m.run(LE.setLines([{ el: by('pipe')[0], ...plan }]));
  const p = by('pipe')[0];
  ok(near(p.b[0], 3000) && near(p.pts[p.pts.length - 1][2], 940) && near(p.pts[0][2], 1000), 'the drain reaches the duct and falls on at 2 %', p.pts);
  // cutting its start keeps the height at the new start
  m.run(LE.setLines([{ el: by('pipe')[0], ...TR.trimPlan(by('pipe')[0], { guid: 'x', a: [1000, 4000], b: [1000, 6000], t: 0 }, [2500, 5000]) }]));
  ok(near(by('pipe')[0].pts[0][2], 980) && near(by('pipe')[0].pts.at(-1)[2], 940), 'trimmed at its start: 980 there, 940 at the end', by('pipe')[0].pts);
  // corner of two beams, and of a wall with a beam, in one step each
  m.run(B.placeBeams({ storey: st, segs: [{ a: [0, 8000], b: [4000, 8000] }, { a: [3000, 7000], b: [3000, 10000] }], height: 3000 }));
  const [h, v] = by('beam').slice(-2);
  const k = TR.cornerPlan(h, [500, 8000], v, [3000, 9500]);
  m.run(LE.setLines([{ el: h, ...k[0] }, { el: v, ...k[1] }]));
  const bs = by('beam').slice(-2);
  ok(near(bs[0].b[0], 3000) && near(bs[1].a[1], 8000), 'two beams cornered', [bs[0].b, bs[1].a]);
  const bm = by('beam')[0], k2 = TR.cornerPlan(by('wall')[0], [3000, -1500], bm, [500, 0]);
  const n1 = m.ed.changes.length;
  m.run(LE.setLines([{ el: by('wall')[0], ...k2[0] }, { el: bm, ...k2[1] }]));
  ok(near(by('wall')[0].b[1], 0) && near(by('beam')[0].b[0], 3000) && m.ed.changes.length === n1 + 1, 'a wall and a beam cornered in one step', [by('wall')[0], by('beam')[0]]);
  // a pinned beam refuses
  m.run(PIN.setPinned([by('beam')[0].guid], true));
  ok(refused(() => m.run(LE.setLines([{ el: by('beam')[0], a: [0, 0], b: [2000, 0] }])), 'model.pin.err'), 'a pinned beam refuses');
}

console.log('== split, offset, move');
{
  const m = await fresh(), st = m.L[0].guid, by = (kind) => m.els().filter((e) => e.kind === kind);
  m.run(B.placeBeams({ storey: st, segs: [{ a: [0, 0], b: [5000, 0] }], width: 250, height: 3000 }));
  const n0 = m.ed.changes.length;
  m.run(LE.splitLine(by('beam')[0], 2000));
  const b = m.beams().sort((p, q) => p.a[0] - q.a[0]);
  ok(b.length === 2 && near(b[0].b[0], 2000) && near(b[1].a[0], 2000) && near(b[1].b[0], 5000) && b[0].typeName === b[1].typeName && m.ed.changes.length === n0 + 1, 'a beam split: two of one type meeting at the cut', b.map((x) => [x.a, x.b, x.typeName]));
  m.ed.undo();
  ok(m.beams().length === 1 && near(m.beams()[0].b[0], 5000), 'undo joins it again');
  m.ed.redo();
  ok(m.beams().length === 2, 'redo splits again');
  ok(refused(() => m.run(LE.splitLine(by('beam')[0], 20)), 'line.err.split.end'), 'a split 20 mm from the end is refused');
  m.run(R.placeRailing({ level: st, points: [[0, 2000], [3000, 2000], [3000, 5000]] }));
  m.run(LE.splitLine(by('railing')[0], 4000));
  const r = R.readRailings(m.W());
  ok(r.length === 2 && near(r[0].points.at(-1)[1], 3000) && near(r[1].points[0][1], 3000), 'a railing split 4000 along its path', r.map((x) => x.points));
  m.run(LE.offsetLine(by('railing')[0], 500));
  const off = R.readRailings(m.W()).at(-1).points;
  ok(R.readRailings(m.W()).length === 3 && near(off[0][1], 2500) && near(off[1][0], 2500) && near(off[1][1], 2500), 'a railing offset 500 to the left, corner mitred', off);
  m.run(M.placeRun({ ...M.runDefaults('pipe', 'san', undefined), storey: st, points: [[0, 8000, 1000], [4000, 8000, 1000]], slope: 0.02 }));
  m.run(LE.splitLine(by('pipe')[0], 1000));
  const runs = m.runs().sort((p, q) => p.points[0][0] - q.points[0][0]).map((x) => M.runVertices(x));
  ok(runs.length === 2 && near(runs[0].at(-1)[2], 980) && near(runs[1][0][2], 980) && near(runs[1].at(-1)[2], 920), 'a sloped drain split keeps its fall', runs);
  m.run(LE.offsetLine(by('pipe')[0], 1200));
  ok(m.runs().length === 3, 'a pipe offset: a third run');
  m.run(SO.addSeparator ? SO.addSeparator({ storey: st, a: [0, 12000], b: [4000, 12000] }) : OPS.op((w) => { const x = RB.addBound(w, { storey: w.byGuid(st), kind: 'room', a: [0, 12000], b: [4000, 12000] }); return { id: x.id, ids: [x.id] }; }));
  m.run(LE.splitLine(by('separator')[0], 1500));
  ok(RB.readBounds(m.W()).length === 2, 'a room separator split');
  m.run(LE.offsetLine(by('separator')[0], -1000));
  ok(RB.readBounds(m.W()).length === 3 && RB.readBounds(m.W()).some((x) => near(x.a[1], 11000)), 'a room separator offset 1000 to the right', RB.readBounds(m.W()).map((x) => x.a));
  m.run(G.placeGrid({ storey: st, axes: [{ a: [0, 15000], b: [6000, 15000] }] }));
  m.run(LE.offsetLine(by('grid')[0], 1200));
  ok(by('grid').length === 2 && by('grid').some((x) => near(x.a[1], 16200)), 'a grid line offset: a new line 1200 over', by('grid').map((x) => [x.tag, x.a]));
  ok(refused(() => m.run(LE.splitLine(by('grid')[0], 1000)), 'line.err.split.grid'), 'a grid line is not split');
  const gy = by('grid')[0].a[1], beam = by('beam')[0];
  m.run(LE.moveLines([{ el: beam, dx: 0, dy: gy - beam.a[1] }]));
  ok(near(m.beams().find((x) => x.guid === beam.guid).a[1], gy), 'a beam moved onto a grid line');
  const CW = await load('model-curtain.js'), WPL = await load('model-workplane.js');
  const wc = CW.wallCurtain({ a: [0, 20000], b: [6000, 20000], z: 0, height: 3000 });
  m.run(CW.placeCurtain({ storey: st, ...wc, spacingU: 1500 }));
  ok(by('curtain').length === 1 && near(by('curtain')[0].b[0], 6000), 'a curtain system is a line element', by('curtain'));
  m.run(LE.splitLine(by('curtain')[0], 3000));
  ok(by('curtain').length === 2 && by('curtain').every((x) => near(Math.abs(x.b[0] - x.a[0]), 3000)), 'a curtain system split in two of 3000', by('curtain').map((x) => [x.a, x.b]));
  m.run(LE.setLines([{ el: by('curtain')[0], a: by('curtain')[0].a, b: [by('curtain')[0].a[0] + 4500, 20000] }]));
  ok(near(by('curtain')[0].b[0] - by('curtain')[0].a[0], 4500), 'a curtain system extended', by('curtain').map((x) => [x.a, x.b]));
  m.run(LE.offsetLine(by('curtain')[0], 1000));
  ok(by('curtain').length === 3 && near(by('curtain')[2].a[1], 21000), 'a curtain system offset 1000', by('curtain').map((x) => x.a));
  m.run(WPL.addRefPlane({ storey: st, frame: { o: [0, 25000, 0], n: [0, -1, 0], x: [1, 0, 0] }, length: 5000, height: 3000 }));
  ok(by('refplane').length === 1, 'an upright reference plane is a line element', by('refplane'));
  m.run(LE.splitLine(by('refplane')[0], 2000));
  m.run(LE.offsetLine(by('refplane')[0], 700));
  ok(by('refplane').length === 3 && by('refplane').some((x) => near(x.a[1], 25700)) && by('refplane').some((x) => near(x.a[0], 2000)), 'a reference plane split and offset', by('refplane').map((x) => [x.a, x.b]));
}
console.log('== MW.272 Divide on a beam');
{
  const DV = await load('wall-divide.js'), TJ = await load('trust-agents.js');
  const m = await fresh(), st = m.L[0].guid;
  m.run(B.placeBeams({ storey: st, segs: [{ a: [0, 0], b: [6000, 0] }], width: 250, height: 3000 }));
  const el0 = m.els().find((e) => e.kind === 'beam'), n0 = m.ed.changes.length;
  ok(near(DV.pathLength(el0), 6000), 'path length of a beam', DV.pathLength(el0));
  m.run(DV.divideLine(el0, { mode: 'count', n: 4 }, TJ.mergeJournals));
  const b = m.beams().sort((p, q) => p.a[0] - q.a[0]);
  ok(b.length === 4 && [0, 1500, 3000, 4500].every((x, i) => near(b[i].a[0], x)) && near(b[3].b[0], 6000) && m.ed.changes.length === n0 + 1, 'a beam divided in 4: four pieces of 1500, one undo step', b.map((x) => [x.a[0], x.b[0]]));
  m.ed.undo();
  ok(m.beams().length === 1 && near(m.beams()[0].b[0], 6000), 'undo puts the beam back whole');
  const el1 = m.els().find((e) => e.kind === 'beam');
  m.run(DV.divideLine(el1, { mode: 'length', panel: 2500, remainder: 'end' }, TJ.mergeJournals));
  const c = m.beams().sort((p, q) => p.a[0] - q.a[0]);
  ok(c.length === 3 && near(c[2].a[0], 5000) && near(c[2].b[0], 6000), 'panels of 2500, the short one at the end', c.map((x) => [x.a[0], x.b[0]]));
}
console.log(`\n${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
