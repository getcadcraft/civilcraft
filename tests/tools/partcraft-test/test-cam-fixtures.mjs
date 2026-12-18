#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-fixtures.mjs — vises, clamps and blocks of a setup (cam-fixtures.js, 0.16 MW.993) against moves with known answers:
 * the record and its refusals, closed solids at the typed place and turn, the cutter, shank and holder against a jaw (hit and
 * clear by 0.1 mm), fast moves, a whole program with two work origins and a pattern, the post hold, and the library. No solid kernel.
 *   node tools/partcraft-test/test-cam-fixtures.mjs
 */
import fs from 'node:fs';
import './fixtures.mjs';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(new URL(DEV + 'lang/en.json'), 'utf8')) });
const F = await import(DEV + 'cam-fixtures.js');
const T = await import(DEV + 'cam-tools.js');
const C = await import(DEV + 'cam.js');
const CP = await import(DEV + 'cam-paths.js');
const H = await import(DEV + 'cam-hold.js');
const SH = await import(DEV + 'cam-setup-sheet.js');

let n = 0, bad = 0;
const ok = (c, what) => { n++; if (!c) { bad++; console.log('  FAIL ' + what); } };
const near = (a, b, tol, what) => ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const throws = (fn, what) => { try { fn(); ok(false, what + ' (no error)'); } catch { ok(true, what); } };

console.log('== record');
const block = F.newFixture('block', 'b1', { x: 10, y: 20, z: 0, l: 40, w: 10, h: 20 });
ok(F.readFixture(block).l === 40 && F.readFixture(F.newFixture('vise', 'v')).jawW === 100 && F.readFixture(F.newFixture('clamp', 'c')).boltH === 20, 'the three kinds read');
throws(() => F.readFixture({ ...block, kind: 'magnet' }), 'an unknown kind');
throws(() => F.readFixture({ ...block, kind: '__proto__' }), 'a prototype name as a kind');
throws(() => F.readFixture({ ...block, l: 1e9 }), 'a huge size');
throws(() => F.readFixture({ ...block, h: NaN }), 'NaN');
throws(() => F.readFixture({ ...block, x: '10' }), 'a text number');
throws(() => F.readFixture({ ...block, id: '<img>' }), 'a bad id');
ok(F.readFixture({ ...block, name: 'a\u0001b' + 'x'.repeat(200), extra: 1 }).name.length === 60 && !('extra' in F.readFixture({ ...block, extra: 1 })), 'names are cleaned and capped, other fields dropped');
throws(() => F.readFixtures(Array.from({ length: 25 }, (_, i) => ({ ...block, id: 'f' + i }))), '25 fixtures');
throws(() => F.readFixtures([block, block]), 'two with one id');

console.log('== solids');
const closed = (m) => {
  const key = (i) => [0, 1, 2].map((k) => m.positions[i * 3 + k].toFixed(6)).join(','), edges = new Map();
  for (let k = 0; k < m.indices.length; k += 3) for (let e = 0; e < 3; e++) { const a = key(m.indices[k + e]), b = key(m.indices[k + ((e + 1) % 3)]); edges.set(a + '>' + b, (edges.get(a + '>' + b) || 0) + 1); }
  return [...edges].every(([k, c]) => { const [a, b] = k.split('>'); return c === edges.get(b + '>' + a); });
};
const volume = (m) => { let v = 0; const P = m.positions; for (let k = 0; k < m.indices.length; k += 3) { const [a, b, c] = [0, 1, 2].map((e) => m.indices[k + e] * 3); v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return v; };
for (const kind of ['vise', 'clamp', 'block']) ok(closed(F.fixtureMesh(F.newFixture(kind, 'k', { turn: 30, x: 5 }))), kind + ' is closed');
near(volume(F.fixtureMesh(block)), 40 * 10 * 20, 1e-6, 'a block has its volume, faces outward');
const turned = F.obstacles([{ ...block, turn: 90 }], [0, 0, 0])[0];
ok(Math.abs(turned.min[0] - 5) < 1e-9 && Math.abs(turned.max[0] - 15) < 1e-9 && Math.abs(turned.min[1]) < 1e-9 && Math.abs(turned.max[1] - 40) < 1e-9 && turned.max[2] === 20, 'turned a quarter at its place: ' + turned.min + ' / ' + turned.max);
const moved = F.obstacles([block], [10, 0, -5])[0];
ok(Math.abs(moved.min[0] + 20) < 1e-9 && moved.max[2] === 25, 'the work origin is taken off');
const v = F.viseAroundStock(F.newFixture('vise', 'v'), [-32, -22, 0], [32, 22, 22], 8);
ok(v.opening === 44 && v.z === 22 - 8 - 40 - 50 && v.y === 0, 'around the stock: opening and jaw top');

console.log('== the check: a jaw from z 0 to 20, its near face at y 0');
const jaw = F.obstacles([F.newFixture('block', 'j', { name: 'Jaw', x: 0, y: 5, z: 0, l: 100, w: 10, h: 20 })], [0, 0, 0]);
const tool = (props = {}) => T.newTool('flat', { id: 'em6', d: 6, fluteLen: 20, ...props });
const line = (a, b, k = 'feed') => ({ k, a, b, f: 100, op: 'o' });
const run = (tl, segs, fx = jaw) => F.checkFixtureMoves(tl, fx, segs);
let r = run(tool(), [line([-20, -3.1, 5], [20, -3.1, 5])]);
ok(r.status === 'clear' && !r.red.length, 'the cutter 0.1 mm clear');
r = run(tool(), [line([-20, -3, 5], [20, -3, 5])]);
ok(r.status === 'clear', 'and touching');
r = run(tool(), [line([-20, -2.9, 5], [20, -2.9, 5])]);
ok(r.status === 'hit' && r.list[0].part === 'cutter' && r.list[0].name === 'Jaw' && Math.abs(r.list[0].depth - 15) < 1e-6 && r.red.length && r.hits.length === 1 && !r.list[0].fast, '0.1 mm in: ' + JSON.stringify(r.list));
ok(run(tool(), [line([-20, 2, 20.1], [20, 2, 20.1])]).status === 'clear' && run(tool(), [line([-20, 2, 19.9], [20, 2, 19.9])]).status === 'hit', 'over the top by 0.1 mm, and 0.1 mm into it');
r = run(tool(), [line([0, -40, 10], [0, 40, 10], 'rapid')]);
ok(r.status === 'hit' && r.list[0].fast, 'a fast move through it');
const H40 = { name: 'H', stickout: 25, shankD: 12, segments: [{ d0: 40, d1: 40, h: 30 }] };
// tip 30 below the jaw top: the holder's face (tip + 25) is 5 below the top; the holder is 20 wide each side
const h = (y, z = -10) => run(tool({ holder: H40, fluteLen: 40 }), [line([-5, y, z], [5, y, z])], jaw);
ok(h(-20.1).status === 'clear' && h(-19.9).status === 'hit' && h(-19.9).list[0].part === 'holder', 'the holder by 0.1 mm');
const s = (y) => run(tool({ holder: H40, fluteLen: 5 }), [line([-5, y, 3], [5, y, 3])], jaw);
ok(s(-6.1).status === 'clear' && s(-5.9).status === 'hit' && s(-5.9).list[0].part === 'shank', 'the shank by 0.1 mm');
const thin = F.obstacles([F.newFixture('block', 't', { x: 0.37, y: 0, z: 0, l: 0.5, w: 0.5, h: 10 })], [0, 0, 0]);
ok(run(tool({ d: 1 }), [line([-3000, 0.7, 5], [3000, 0.7, 5], 'rapid')], thin).status === 'hit', 'a thin block is not stepped over on a long move');

console.log('== a whole program');
const mesh = (() => { const m = F.fixtureMesh(F.newFixture('block', 'p', { l: 60, w: 40, h: 20 })); return { positions: Float32Array.from(m.positions), indices: m.indices, triFace: new Array(m.indices.length / 3).fill(0) }; })();
// PartCraft's up is +Y: with tool axis +z the mesh is used as it is
const regen = { mesh, stats: { bbox: { min: [-30, -20, 0], max: [30, 20, 20] } }, faces: [{ type: 'plane', n: [0, 0, 1], o: [0, 0, 20], at: [0, 0, 20] }], edges: [] };
const study = (origin, fixtures, more = {}) => {
  const st = C.newStudy();
  Object.assign(st.setup, { axis: '+z', origin, stock: { ...st.setup.stock, side: 2, top: 2 } }, more);
  if (fixtures) st.setup.fixtures = fixtures;
  st.ops = [C.newOp('face', { id: 'face1', tool: 'em6', name: 'Facing' })];
  return C.readStudy(JSON.parse(JSON.stringify(st)));
};
// stock 64 x 44 x 22 about the part; a clamp on its top at one corner
const clamp = F.newFixture('clamp', 'c1', { name: 'Toe clamp', x: 27, y: 17, z: 22, l: 10, w: 10, h: 8, boltD: 8, boltH: 30 });
const gen = (st) => CP.generateProgram(st, regen);
const a = gen(study('stock-top-min', [clamp])), b = gen(study('model-top-centre', [clamp]));
const fa = a.paths[0].fixture, fb = b.paths[0].fixture;
ok(fa?.status === 'hit' && fa.list[0].name === 'Toe clamp' && fa.list[0].fast !== undefined, 'facing runs into the clamp: ' + JSON.stringify(fa?.list));
ok(fb?.status === 'hit' && Math.abs(fa.list[0].depth - fb.list[0].depth) < 1e-6 && Math.abs((fa.list[0].at[0] + a.model.origin[0]) - (fb.list[0].at[0] + b.model.origin[0])) < 1e-6, 'two work origins: the same hit at the same place on the part');
ok(a.paths[0].warnings.some((w) => /Toe clamp/.test(w)), 'the warning names it');
ok(!('fixture' in gen(study('stock-top-min', null)).paths[0]), 'a setup without fixtures has no record');
ok(gen(study('stock-top-min', [{ ...clamp, x: 300 }])).paths[0].fixture.status === 'clear', 'moved away: clear');
// pattern of four places: the fixture stands once
const pattern = { kind: 'grid', nx: 2, ny: 2, dx: 100, dy: 80, list: [], off: [], order: 'op' };
const p4 = gen(study('stock-top-min', [clamp], { pattern }));
const recs = p4.paths.filter((p) => p.fixture);
ok(p4.paths.length === 4 && recs.length === 1 && recs[0].fixture.list.length === 1, 'four places, one record, one clamp');
const far = gen(study('stock-top-min', [{ ...clamp, x: 127, y: 97 }], { pattern }));
ok(far.paths.find((p) => p.fixture).fixture.status === 'hit', 'a clamp at the fourth place is found');
// not looked at: never clear
const tu = study('stock-top-min', [clamp]); tu.ops.push({ ...C.newOp('turnface', { id: 'tf', tool: 'em6' }) });
ok(F.fixtureRefusal(tu, C.OP_GROUPS) === 'turn', 'turning is refused');
ok(F.fixtureRefusal(study('stock-top-min', [clamp], { sides: { about: 'x' } }), C.OP_GROUPS) === 'sides' && F.fixtureRefusal(study('stock-top-min', [clamp], { machine: { ...C.newSetup().machine, kin: 'ac' } }), C.OP_GROUPS) === 'rotary', 'two sides and a rotary machine too');
const rot = gen(study('stock-top-min', [clamp], { machine: { ...C.newSetup().machine, kin: 'ac' } }));
ok(rot.paths[0].fixture.status === 'unchecked' && !rot.paths[0].warnings.some((w) => /Toe clamp/.test(w)), 'on a rotary machine: unchecked, no finding');

console.log('== the post hold');
const res = { paths: [{ op: 'face1', sim: { gouges: 1, rapidCuts: 2, deepest: 0.1 }, fixture: { status: 'hit', list: [{ name: 'A' }] } }, { op: 'face1', fixture: { status: 'hit', list: [{ name: 'B' }] } }], report: { gouges: 1 } };
const held = H.postProblems(res, study('stock-top-min', [clamp]));
ok(held.list.map((f) => f.kind).join() === 'gouge,fixture,rapid' && held.list[1].fixtures.join() === 'A,B', 'kind, order and names: ' + JSON.stringify(held.list));
ok(!H.postProblems({ paths: [{ op: 'face1', fixture: { status: 'unchecked' } }], report: { gouges: 0 } }, study('stock-top-min', [clamp])).list.length, 'unchecked holds nothing');
ok(H.postProblems(res, study('stock-top-min', [{ ...clamp, x: 26 }]), { madeFrom: study('stock-top-min', [clamp]) }).stale, 'a moved fixture makes the results stale');

console.log('== saved files');
const old = C.newStudy();
ok(JSON.stringify(C.readStudy(old).setup) === JSON.stringify(C.readStudy({ ...old, setup: { ...old.setup, fixtures: [] } }).setup) && !('fixtures' in C.readStudy(old).setup), 'no fixtures: nothing written');
ok(JSON.stringify(C.readStudy(JSON.parse(JSON.stringify(study('stock-top-min', [clamp])))).setup.fixtures) === JSON.stringify([F.readFixture(clamp)]), 'saved and read back');
throws(() => C.readStudy({ ...old, setup: { ...old.setup, fixtures: 'x' } }), 'a fixtures field that is no list');

console.log('== library');
const mem = new Map(), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
ok(F.libraryFixtures(store).map((f) => f.jawW).join() === '100,125,150', 'three starters while empty');
ok(F.saveFixture({ ...v, name: 'Shop vise', x: 5 }, store) && F.libraryFixtures(store).length === 1, 'saved: the starters step aside');
const got = F.libraryFixtures(store)[0];
ok(got.name === 'Shop vise' && got.opening === 44 && got.x === 0, 'sizes kept, place not');
ok(!F.saveFixture({ ...v, name: '' }, store), 'a nameless one is not kept');
ok(F.deleteFixture('Shop vise', store) && !F.savedFixtures(store).length, 'deleted');
mem.set(F.FIXTURES_KEY, '[{"kind":"vise"},null,5]');
ok(!F.savedFixtures(store).length, 'junk in storage is dropped');

console.log('== setup sheet');
const sheetOf = (st) => { const g = gen(st); return SH.sheetData(st, { paths: g.paths, stock: g.model.stock, origin: g.model.origin, time: { seconds: 10, perOp: {} } }, {}); };
const d = sheetOf(study('stock-top-min', [{ ...clamp, name: '<b>clamp' }]));
ok(d.fixtures?.length === 1 && Math.abs(d.fixtures[0].x - (27 - a.model.origin[0])) < 1e-9, 'listed in work coordinates');
const html = SH.sheetHtml(d);
ok(/data-s="fixtures"/.test(html) && html.includes('&lt;b&gt;clamp') && !html.includes('<b>clamp'), 'a table, names escaped');
ok(!/data-s="fixtures"/.test(SH.sheetHtml(sheetOf(study('stock-top-min', null)))), 'none without fixtures');

console.log(`\n${n - bad}/${n} checks passed`);
process.exit(bad ? 1 : 0);
