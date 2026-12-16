#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// 0.14 MW.281: placing a part on a face and a grid of positions (asm-place.js). Run: node tools/partcraft-test/test-asm-place.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js'), V = await import(DEV + 'vec.js');
const { regenerate } = await import(DEV + 'kernel.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const PL = await import(DEV + 'asm-place.js');
const SP = await import(DEV + 'stdparts.js');
const M = await Module();
M.setup();

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('  ok   ' + name); };
const near = (a, b, tol = 1e-6) => assert.ok(a.length === b.length && a.every((v, k) => Math.abs(v - b[k]) <= tol), JSON.stringify(a) + ' is not ' + JSON.stringify(b));

// a plate 200 (X) by 120 (Z) by 10 (Y), on the top plane
function plate(holes = []) {
  const part = P.newPart('Plate');
  const sk = S.newSketch();
  S.addRect(sk, [-100, -60], [100, 60]);
  for (const [x, y, r] of holes) S.addCircle(sk, [x, y], r);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
  return part;
}
const build = (part) => regenerate(P.readPart(P.toJSON(part)), M, { checkpoints: false });
const pl = plate(), bp = build(pl);
const nutPart = P.readPart(P.toJSON(SP.makeTemplate('iso4032', SP.templateSizes('iso4032')[5].size))), nut = build(nutPart);

test('base face: the lowest flat face along the part’s own up; flip takes the highest; a picked face overrides', () => {
  const b = PL.baseOf(bp, pl);
  near(b.n, [0, -1, 0]); near(b.o, [0, 0, 0]);
  const f = PL.baseOf(bp, pl, { flip: true });
  near(f.n, [0, 1, 0]); near(f.o, [0, 10, 0]);
  const side = PL.flatFaces(bp).findIndex((x) => x.n[0] > 0.99);
  const s = PL.baseOf(bp, pl, { face: side });
  near(s.n, [1, 0, 0]); near(s.o, [100, 5, 0]);
  near(PL.baseOf(bp, pl, { face: side, flip: true }).n, [-1, 0, 0]);
});

test('base: with no flat face that way, the bottom of the box', () => {
  const mesh = { positions: new Float32Array([0, 0, 0, 2, 1, 0, 1, 3, 2]), indices: new Uint32Array([0, 1, 2]) };
  const b = PL.baseOf({ mesh, stats: { bbox: { min: [0, 0, 0], max: [2, 3, 2] } } }, {});
  near(b.n, [0, -1, 0]); near(b.o, [1, 0, 1]);
  assert.equal(b.plane.kind, 'fixed');
});

test('pose: the base sits on the hit point, turned in 15° steps about the face', () => {
  const base = PL.baseOf(nut, nutPart);
  for (const turn of [0, 15, 90, 195]) {
    const m = PL.poseOn({ p: [30, 10, -20], n: [0, 1, 0] }, base, turn);
    near(V.applyMat(m, base.o), [30, 10, -20]);
    near(V.applyDir(m, base.n), [0, -1, 0]);
    near(V.applyDir(m, [1, 0, 0]), [Math.cos(turn * Math.PI / 180), 0, -Math.sin(turn * Math.PI / 180)]);
  }
  for (const nrm of [[0, -1, 0], [1, 0, 0], [0, 0, -1], V.norm([1, 2, 3])]) {
    const m = PL.poseOn({ p: [1, 2, 3], n: nrm }, base, 30);
    near(V.applyMat(m, base.o), [1, 2, 3]);
    near(V.applyDir(m, base.n), V.mul(nrm, -1));
  }
  assert.equal(PL.turnStep(0, 1), 15);
  assert.equal(PL.turnStep(0, -1), 345);
  assert.equal(PL.turnStep(300, 1, true), 30);
});

test('the joint’s values put the part where the preview was (planar and rigid)', () => {
  const asm = A.newAssembly('T');
  const a = A.insertPart(asm, pl);
  const builds = new Map([[a.part, bp]]);
  for (const [turn, flip] of [[0, false], [45, false], [90, true]]) {
    const base = PL.baseOf(nut, nutPart, { flip });
    const m = PL.poseOn({ p: [30, 10, -20], n: [0, 1, 0] }, base, turn);
    const FA = A.mateFrame({ plane: { kind: 'fixed', o: [30, 10, -20], n: [0, 1, 0] }, at: [30, 10, -20] }, bp, asm.parts[a.part].part);
    const FB = A.mateFrame({ plane: base.plane, at: base.o }, nut, nutPart);
    const v = PL.jointValues(FA, FB, a.place, m);
    assert.ok(v.ok);
    for (const type of ['planar', 'rigid']) {
      const c = JSON.parse(JSON.stringify(asm));
      const b = A.insertPart(c, nutPart, { place: m });
      A.addJoint(c, type, { inst: a.id, plane: { kind: 'fixed', o: [30, 10, -20], n: [0, 1, 0] }, at: [30, 10, -20] }, { inst: b.id, plane: base.plane, at: base.o }, { angle: v.angle });
      const world = A.placeAll(c, new Map([...builds, [b.part, nut]])).world;
      near(world.get(b.id), m, 1e-5);
    }
  }
});

const topOf = (b) => PL.flatFaces(b).find((f) => f.n[1] > 0.99);

test('snap points of a face: center, four corners, four edge middles, hole centers', () => {
  const b = build(plate([[40, 20, 5]]));
  const o = PL.outlineOf(b, topOf(b).tris), pts = PL.snapPoints(o);
  const of = (k) => pts.filter((q) => q.kind === k).map((q) => q.p);
  near(of('centre')[0], [0, 10, 0]);
  assert.equal(of('corner').length, 4); assert.equal(of('middle').length, 4); assert.equal(of('hole').length, 1);
  near([Math.abs(of('hole')[0][0]), of('hole')[0][1], Math.abs(of('hole')[0][2])], [40, 10, 20], 1e-4);
});

test('typed grid: 40 by 40 from a corner of 200 by 120 gives 5 by 3 positions, from any corner', () => {
  const o = PL.outlineOf(bp, topOf(bp).tris);
  const g = PL.typedGrid(o, 40, 40);
  assert.equal(g.nx, 5); assert.equal(g.ny, 3);
  near(g.x, [1, 0, 0]);
  const marks = PL.gridMarks(g, o);
  assert.equal(marks.length, 15);
  assert.deepEqual([...new Set(marks.map((m) => Math.round(m.p[0])))].sort((a, b) => a - b), [-80, -40, 0, 40, 80]);
  assert.deepEqual([...new Set(marks.map((m) => Math.round(m.p[2])))].sort((a, b) => a - b), [-40, 0, 40]);
  for (const c of o.corners) { const h = PL.typedGrid(o, 40, 40, c); assert.equal(h.nx * h.ny, 15); assert.equal(PL.gridMarks(h, o).length, 15); }
  assert.equal(PL.typedGrid(o, 300, 40), null);
  assert.equal(PL.typedGrid(o, 0, 40), null);
});

test('a grid read from the face’s holes: positions at the hole centers', () => {
  const holes = [];
  for (const x of [-60, -20, 20, 60]) for (const y of [-25, 25]) holes.push([x, y, 4]);
  holes.push([90, 0, 2]);   // another size: not of the field
  const b = build(plate(holes)), o = PL.outlineOf(b, topOf(b).tris), g = PL.readGrid(o);
  assert.equal(g.nx, 4); assert.equal(g.ny, 2); assert.equal(g.sx, 40); assert.equal(g.sy, 50);
  const marks = PL.gridMarks(g, o);
  assert.equal(marks.length, 8);
  for (const m of marks) assert.ok(holes.some(([x, y]) => Math.abs(Math.abs(m.p[0]) - Math.abs(x)) < 1e-3 && Math.abs(Math.abs(m.p[2]) - Math.abs(y)) < 1e-3));
});

test('lattice detection: regular, one row, turned, one gap; irregular is refused', () => {
  const h = (c, w = 5) => ({ c, w, h: w });
  const reg = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) reg.push(h([10 + i * 12, -3 + j * 8]));
  let g = PL.findLattice(reg);
  assert.deepEqual([g.nx, g.ny, g.sx, g.sy], [3, 4, 12, 8]); near(g.o, [10, -3]);
  g = PL.findLattice(reg.slice(0, 11));
  assert.deepEqual([g.nx, g.ny, g.count], [3, 4, 11]);
  g = PL.findLattice([h([0, 0]), h([25, 0]), h([50, 0]), h([75, 0])]);
  assert.deepEqual([g.nx, g.ny, g.sx, g.sy], [4, 1, 25, 25]);
  const c = Math.cos(0.3), s = Math.sin(0.3);
  g = PL.findLattice(reg.map((q) => h([c * q.c[0] - s * q.c[1], s * q.c[0] + c * q.c[1]])));
  assert.equal(g.nx * g.ny, 12); near(g.x, [c, s], 1e-6);
  assert.equal(PL.findLattice([h([0, 0]), h([10, 0]), h([23.7, 0])]), null);
  assert.equal(PL.findLattice([h([0, 0]), h([31, 7]), h([12, 55]), h([-40, 9])]), null);
  assert.equal(PL.findLattice([h([0, 0]), h([10, 0], 9)]), null);
});

test('free and taken positions', () => {
  const marks = [[0, 0, 0], [40, 0, 0], [80, 0, 0]];
  const tol = PL.takenTol({ sx: 40, sy: 40 });
  assert.equal(tol, 10);
  assert.deepEqual([...PL.takenMarks(marks, [[40.001, 0, 0], [200, 0, 0]], tol)], [1]);
  assert.deepEqual([...PL.takenMarks(marks, [], tol)], []);
});

test('the clash test: touching is no clash, overlapping is', () => {
  const box = { min: [0, 0, 0], max: [10, 10, 10] };
  const at = (x, y) => PL.boxOf(box, V.translation([x, y, 0]));
  assert.equal(PL.overlaps(at(0, 0), at(0, 10)), false);
  assert.equal(PL.overlaps(at(0, 0), at(0, 9.99)), false);
  assert.equal(PL.overlaps(at(0, 0), at(5, 5)), true);
});

test('grids are kept with the assembly; a grid whose part is gone is left out; no new file version', () => {
  const asm = A.newAssembly('G');
  const a = A.insertPart(asm, pl);
  const o = PL.outlineOf(bp, topOf(bp).tris);
  asm.grids = [{ id: 'g' + asm.seq++, name: 'Grid 1', inst: a.id, plane: { kind: 'fixed', o: [0, 10, 0], n: [0, 1, 0] }, ...PL.typedGrid(o, 40, 40) }];
  const back = A.readAssembly(A.toJSON(asm));
  assert.equal(back.grids.length, 1);
  assert.deepEqual([back.grids[0].nx, back.grids[0].ny, back.grids[0].inst], [5, 3, a.id]);
  assert.equal(back.version, 2);
  assert.ok(back.seq > Number(back.grids[0].id.slice(1)));
  asm.grids[0].inst = 'i999';
  assert.equal(A.readAssembly(A.toJSON(asm)).grids, undefined);
});

test('moving a placed part: the heading is kept when it is laid on a face', () => {
  const base = PL.baseOf(nut, nutPart);
  for (const turn of [0, 30, 135, 300]) {
    for (const n of [[0, 1, 0], [1, 0, 0], V.norm([1, 2, 3])]) {
      const m = PL.poseOn({ p: [4, 5, 6], n }, base, turn);
      const got = PL.headingTurn(m, base, n);
      assert.ok(Math.abs(((got - turn + 540) % 360) - 180) < 1e-5, 'turn ' + turn + ' read as ' + got);
    }
  }
});

test('moving a placed part: what is joined to it, straight or through other parts', () => {
  const asm = A.newAssembly('J');
  const ids = [0, 1, 2, 3].map(() => A.insertPart(asm, nutPart).id);
  const end = (inst) => ({ inst, plane: { kind: 'fixed', o: [0, 0, 0], n: [0, 1, 0] } });
  A.addJoint(asm, 'rigid', end(ids[0]), end(ids[1]));
  A.addJoint(asm, 'planar', end(ids[2]), end(ids[1]));
  assert.deepEqual([...PL.joinedTo(asm, ids[2])].sort(), [ids[0], ids[1], ids[2]].sort());
  assert.deepEqual([...PL.joinedTo(asm, ids[3])], [ids[3]]);
});

console.log(n + ' passed');
