#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-pattern.js: MW.9 component patterns (asm-pattern.js, assembly.js file version 10). node tools/partcraft-test/test-asm-pattern.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(DEV + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), PAT = await import(DEV + '/asm-pattern.js'), ST = await import(DEV + '/asm-states.js');
const BOM = await import(DEV + '/bom.js'), R = await import(DEV + '/asm-tree.js'), V = await import(DEV + '/vec.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
const near = (a, b, e = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < e);
const front = { kind: 'base', name: 'front' };
const T = (x, y, z) => V.translation([x, y, z]);

const asm = A.newAssembly('Pat');
const g = A.insertPart(asm, P.newPart('Plate')), b = A.insertPart(asm, null, { pid: g.part, place: T(100, 0, 0) });
const FB2 = new Map([[g.part, { exact: true }]]);
const hinge = A.addJoint(asm, 'revolute', { inst: g.id, plane: front }, { inst: b.id, plane: front });
ok(A.fileVersion(asm) === 2, 'no pattern: version stays what the contents need');

// linear
const p = PAT.addPattern(asm, b.id, { kind: 'linear', count: 4, dir: [0, 2, 0], spacing: 25 });
ok(asm.instances.length === 5 && p.copies.length === 3 && p.copies.every((c) => asm.instances.find((i) => i.id === c).pat === p.id), 'linear: source + 3 copies, marked');
ok(A.fileVersion(asm) === 10 && JSON.parse(A.toJSON(asm)).version === 10 && JSON.parse(A.toJSON(asm)).patterns.length === 1, 'a pattern makes the file version 10 (reader 9 refuses it)');
let pl = A.placeAll(asm, FB2, { solve: false });
const wb = pl.world.get(b.id);
const wc = p.copies.map((c) => pl.world.get(c));
ok(wc.every((w, k) => near([w[12], w[13], w[14]], [wb[12], wb[13] + 25 * (k + 1), wb[14]])), 'copies are 25 mm apart along the (normalised) direction');
ok(!pl.problems.some((x) => p.copies.includes(x.inst)), 'copies are not reported as unjoined');
// source moves through its joint: copies follow
hinge.angle = 90; hinge.offset = 5;
const pl2 = A.placeAll(asm, FB2, { solve: false });
const wb2 = pl2.world.get(b.id);
ok(!near(wb2, wb) && p.copies.every((c, k) => { const w = pl2.world.get(c); return near([w[12], w[13], w[14]], [wb2[12], wb2[13] + 25 * (k + 1), wb2[14]]) && near(w.slice(0, 11), wb2.slice(0, 11)); }), 'the source turns on its joint: copies follow it, same orientation, same spacing');
hinge.angle = 0; hinge.offset = 0;
// bom
const rows = BOM.bomRows(asm, new Map());
ok(rows.length === 1 && rows[0].qty === 5 && rows[0].inPatterns === 3, 'BOM: one row, quantity 5 (grounded + source + 3 copies), 3 of them in patterns');
// refusals
ok(throws(() => A.addJoint(asm, 'rigid', { inst: p.copies[0], plane: front }, { inst: g.id, plane: front }), /pattern copy/), 'a mate on a copy is refused');
ok(throws(() => A.moveInstance(asm, p.copies[0], T(1, 1, 1)), /pattern copy/), 'a copy cannot be moved by hand');
ok(throws(() => PAT.addPattern(asm, p.copies[0], { kind: 'linear', count: 2, spacing: 5 }), /copy made by a pattern/), 'a copy cannot be a source');
ok(throws(() => PAT.addPattern(asm, b.id, { kind: 'linear', count: 2, spacing: 5 }), /already has/), 'one pattern per source');
ok(throws(() => PAT.editPattern(asm, p.id, { count: 1 }), /2 to/) && throws(() => PAT.editPattern(asm, p.id, { spacing: 0 }), /cannot be 0/) && throws(() => PAT.editPattern(asm, p.id, { dir: [0, 0, 0] }), /direction/), 'bad count, spacing and direction are refused');
ok(asm.instances.length === 5, 'a refused change changes nothing');
// edit: count up and down, spacing
const keep = p.copies[0];
PAT.editPattern(asm, p.id, { count: 6, spacing: 10 });
ok(asm.instances.length === 7 && p.copies[0] === keep, 'count up adds copies at the end, the first keeps its id');
PAT.editPattern(asm, p.id, { count: 3 });
ok(asm.instances.length === 4 && p.copies.length === 2 && p.copies[0] === keep, 'count down removes the last copies');
// source part changes: copies share the part
ok(new Set(asm.instances.filter((i) => i.pat || i.id === b.id).map((i) => i.part)).size === 1, 'copies are instances of the source part, so a change of the part reaches them');
// circular
const c = A.insertPart(asm, null, { pid: g.part, place: T(40, 0, 0) });
const cp = PAT.addPattern(asm, c.id, { kind: 'circular', count: 4, axisPoint: [0, 0, 0], axisDir: [0, 0, 1], angle: 360 });
const pl3 = A.placeAll(asm, FB2, { solve: false });
ok(PAT.stepOf(cp) === 90 && cp.copies.every((id, k) => { const w = pl3.world.get(id), a = (k + 1) * Math.PI / 2; return near([w[12], w[13]], [40 * Math.cos(a), 40 * Math.sin(a)], 1e-9); }), 'circular, 360: four parts 90 degrees apart on a 40 mm circle');
ok(near(V.applyDir(pl3.world.get(cp.copies[0]), [1, 0, 0]), [0, 1, 0], 1e-9), 'and each copy is turned with it');
PAT.editPattern(asm, cp.id, { angle: 90, count: 4 });
const pl4 = A.placeAll(asm, FB2, { solve: false });
ok(near([pl4.world.get(cp.copies[2])[12], pl4.world.get(cp.copies[2])[13]], [0, 40], 1e-9), 'angle 90 with 4 parts: the last copy sits 90 degrees from the source');
ok(throws(() => PAT.addPattern(asm, g.id, { kind: 'circular', count: 3, axisPoint: [0, 0, 0], axisDir: [0, 1, 0], angle: 360 }), /passes through the origin/), 'an axis through the source origin is refused');
// file round trip
const text = A.toJSON(asm);
const back = A.readAssembly(text);
ok(back.patterns.length === 2 && back.instances.filter((i) => i.pat).length === 5 && back.version === 10, 'round trip keeps both patterns and marks the copies');
ok(back.patterns[0].copies.join() === p.copies.join() && back.patterns[1].kind === 'circular', 'in the same order');
const bad = JSON.parse(text); bad.patterns[0].copies.pop();
ok(throws(() => A.readAssembly(JSON.stringify(bad)), /patterns in this file/), 'a pattern that does not add up is refused');
const bad2 = JSON.parse(text); bad2.patterns[0].source = bad2.patterns[0].copies[0];
ok(throws(() => A.readAssembly(JSON.stringify(bad2)), /patterns in this file/), 'a copy as a source is refused');
const bad3 = JSON.parse(text); bad3.joints.push({ ...bad3.joints[0], id: 'j999', a: { ...bad3.joints[0].a, inst: p.copies[0] } });
ok(throws(() => A.readAssembly(JSON.stringify(bad3)), /./), 'a joint on a copy in a file is refused');
const old = JSON.parse(text); old.version = 9;
ok(A.readAssembly(JSON.stringify(old)).patterns.length === 2, 'reading is by contents');
// tree
const flat = asm.instances.map((i) => ({ kind: 'inst', id: i.id, depth: 0 }));
const rows2 = R.asmRows(flat, (k, id) => (k === 'pattern' ? asm.patterns.find((x) => x.id === id).name : asm.instances.find((i) => i.id === id).name), { patterns: asm.patterns });
const top = rows2.filter((r) => r.depth === 0);
ok(top.some((r) => r.kind === 'pattern' && r.id === p.id && r.insts.length === 3 && r.open) && rows2.filter((r) => r.depth === 1 && r.path.includes(p.id)).length === 3, 'tree: one pattern row with the source and 2 copies under it');
// states (MW.8)
const s1 = ST.captureState(asm, 'A');
const before = pl4.world.get(p.copies[0]).slice();
b.place = T(100, 50, 0); hinge.offset = 7;
ST.applyState(asm, s1.id);
const pl5 = A.placeAll(asm, FB2, { solve: false });
ok(near(pl5.world.get(p.copies[0]), before) && ST.stateMatches(asm, s1.id), 'a state switched back puts the copies back with their source');
b.hidden = true; PAT.editPattern(asm, p.id, { count: 5 });
ok(asm.instances.find((i) => i.id === p.copies[3]).hidden === true, 'a new copy of a hidden source starts hidden');
// remove source / delete / break
const n0 = asm.instances.length;
PAT.deletePattern(asm, cp.id);
ok(asm.instances.length === n0 - 3 && asm.patterns.length === 1 && asm.instances.some((i) => i.id === c.id), 'delete pattern removes the copies, keeps the source');
A.removeInstance(asm, b.id);
ok(!asm.patterns && asm.instances.length === 2 && !asm.instances.some((i) => i.pat), 'removing the source takes its copies and the pattern');
ok(A.fileVersion(asm) === 2 || A.fileVersion(asm) === 10, 'file version follows contents');
const asm2 = A.newAssembly('B'); const s = A.insertPart(asm2, P.newPart('X'));
const q = PAT.addPattern(asm2, s.id, { kind: 'linear', count: 3, dir: [1, 0, 0], spacing: 10 });
const made = PAT.breakPattern(asm2, q.id);
ok(!asm2.patterns && made.length === 2 && made.every((i) => !i.pat) && A.fileVersion(asm2) === 2, 'break: plain parts, no pattern, old version');
// copy 2 pattern members: one removed alone
const asm3 = A.newAssembly('C'); const s3 = A.insertPart(asm3, P.newPart('X'));
const q3 = PAT.addPattern(asm3, s3.id, { kind: 'linear', count: 3, dir: [1, 0, 0], spacing: 10 });
A.removeInstance(asm3, q3.copies[1]);
ok(asm3.patterns[0].count === 2 && asm3.patterns[0].copies.length === 1, 'removing one copy through the core lowers the count');
// ---------------------------------------------------------------- 0.14 MW.232: along a path
const S = await import(DEV + '/sketch.js'), PATH = await import(DEV + '/asm-path.js');
const railWith = (draw) => {
  const part = P.newPart('Rail'), sk = S.newSketch();
  draw(sk);
  const f = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const asm4 = A.newAssembly('Path');
  const rail = A.insertPart(asm4, part), br = A.insertPart(asm4, P.newPart('Bracket'), { place: T(5, 7, 3) });
  const builds = new Map([[rail.part, { exact: true, frames: new Map([[f.id, V.BASE_PLANES.front]]) }], [br.part, { exact: true, frames: new Map() }]]);
  return { asm4, rail, br, builds, ref: { inst: rail.id, sketch: f.id } };
};
const pos = (w) => [w[12], w[13], w[14]];
{ // a line
  const q = railWith((sk) => S.addLine(sk, [0, 0], [100, 0]));
  const pp = PAT.addPattern(q.asm4, q.br.id, { kind: 'path', count: 6, path: q.ref });
  ok(pp.copies.length === 5 && A.fileVersion(q.asm4) === 12, 'path pattern: 6 parts, assembly file version 12');
  const w = A.placeAll(q.asm4, q.builds, { solve: false }).world;
  ok(pp.copies.every((c, k) => near(pos(w.get(c)), [5 + 20 * (k + 1), 7, 3])), 'line: equal spacing over the whole path, the source keeps its offset from it');
  PAT.editPattern(q.asm4, pp.id, { mode: 'spacing', spacing: 30 });
  ok(PAT.syncPathPatterns(q.asm4, q.builds, w) === true && pp.copies.length === 3 && pp.count === 6, 'spacing 30 on 100 mm: 4 parts fit, the 2 past the end are left out, the count asked for is kept');
  const w2 = A.placeAll(q.asm4, q.builds, { solve: false }).world;
  ok(near(pos(w2.get(pp.copies[2])), [95, 7, 3]) && PAT.syncPathPatterns(q.asm4, q.builds, w2) === false, 'typed spacing from the start, and a second look changes nothing');
  PAT.editPattern(q.asm4, pp.id, { spacing: 10 });
  PAT.syncPathPatterns(q.asm4, q.builds, w2);
  ok(pp.copies.length === 5, 'a shorter spacing brings the copies back');
  PAT.editPattern(q.asm4, pp.id, { mode: 'equal', reverse: true });
  const w3 = A.placeAll(q.asm4, q.builds, { solve: false }).world;
  ok(near(pos(w3.get(pp.copies[4])), [5 - 100, 7, 3]), 'start at the other end: the stations run backwards');
  const back4 = A.readAssembly(A.toJSON(q.asm4));
  ok(back4.version === 12 && back4.patterns[0].kind === 'path' && back4.patterns[0].reverse === true && back4.patterns[0].path.sketch === q.ref.sketch && back4.patterns[0].turn === true, 'a path pattern reads back');
  const bad4 = JSON.parse(A.toJSON(q.asm4)); bad4.patterns[0].path = { inst: 'x', sketch: 1 };
  ok(throws(() => A.readAssembly(JSON.stringify(bad4)), /patterns in this file/), 'a path that is not a sketch reference is refused');
  const un = JSON.parse(A.toJSON(q.asm4)); un.patterns[0].kind = 'spiral';
  const got = A.readAssembly(JSON.stringify(un));
  ok(!got.patterns && got.instances.every((i) => !i.pat) && A.lastLayoutsDropped() === 1, 'a pattern of an unknown kind is left out and counted; its copies are plain parts');
  ok(throws(() => PAT.addPattern(q.asm4, q.rail.id, { kind: 'path', count: 3, path: q.ref }), /own sketch/), 'a part cannot be patterned along its own sketch');
}
{ // a quarter arc: positions and the turn
  const q = railWith((sk) => S.addArc(sk, [0, 0], [10, 0], [0, 10]));
  q.br.place = T(10, 0, 0);
  const c = PATH.worldPath(q.asm4, q.builds, new Map(), q.ref);
  ok(Math.abs(c.L - 5 * Math.PI) < 1e-12, 'arc length is r times the angle (' + c.L + ')');
  const pp = PAT.addPattern(q.asm4, q.br.id, { kind: 'path', count: 4, path: q.ref });
  const w = A.placeAll(q.asm4, q.builds, { solve: false }).world;
  ok(pp.copies.every((id, k) => { const a = (k + 1) * Math.PI / 6; return near(pos(w.get(id)), [10 * Math.cos(a), 10 * Math.sin(a), 0], 1e-12) && near(V.applyDir(w.get(id), [1, 0, 0]), [Math.cos(a), Math.sin(a), 0], 1e-12); }), 'arc: copies sit on it and turn 30 degrees each');
  PAT.editPattern(q.asm4, pp.id, { turn: false });
  const w2 = A.placeAll(q.asm4, q.builds, { solve: false }).world;
  ok(near(V.applyDir(w2.get(pp.copies[2]), [1, 0, 0]), [1, 0, 0]) && near(pos(w2.get(pp.copies[2])), [0, 10, 0], 1e-12), 'turn off: the source\'s orientation is kept');
}
{ // a spline: stations are evenly spaced along the curve itself
  const q = railWith((sk) => S.addSpline(sk, [[0, 0], [30, 20], [70, -20], [100, 0]]));
  const c = PATH.worldPath(q.asm4, q.builds, new Map(), q.ref);
  let len = 0, prev = c.at(0).p;
  for (let k = 1; k <= 20000; k++) { const p1 = c.at(c.L * k / 20000).p; len += V.len(V.sub(p1, prev)); prev = p1; }
  ok(Math.abs(len - c.L) < 1e-5 && c.L > 100, 'spline: the length agrees with 20000 chords (' + c.L.toFixed(6) + ' against ' + len.toFixed(6) + ')');
  const walk = (a, b) => { let s = 0, p0 = c.at(a).p; for (let k = 1; k <= 4000; k++) { const p1 = c.at(a + (b - a) * k / 4000).p; s += V.len(V.sub(p1, p0)); p0 = p1; } return s; };
  const pp = PAT.addPattern(q.asm4, q.br.id, { kind: 'path', count: 6, path: q.ref });
  ok([0, 1, 2, 3, 4].every((k) => Math.abs(walk(c.L * k / 5, c.L * (k + 1) / 5) - c.L / 5) < 1e-5), 'and the six stations are one fifth of the length apart along the curve');
  const w = A.placeAll(q.asm4, q.builds, { solve: false }).world;
  ok(near(pos(w.get(pp.copies[4])), [105, 7, 3], 1e-9), 'the last copy is moved by the whole path');
}
{ // two separate curves are not a path
  const q = railWith((sk) => { S.addLine(sk, [0, 0], [10, 0]); S.addLine(sk, [0, 5], [10, 5]); });
  ok(PATH.pathChoices(q.asm4, q.builds).length === 0 && /2 separate runs/.test(PATH.curveOf(q.asm4.parts[q.rail.part].part.features[0].sketch).error), 'a sketch with two runs is not offered, and says why');
}
console.log(`asm-pattern: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
