#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-connectors.mjs — connector frame maths (connectors.js): placements, flip, turn, offset, frame to frame, snap kind, lost reference;
 *  joints on connectors in an assembly (asm-connectors.js): place, follow, suggested kind, file, Replace part, a deleted connector. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL ' + m); } };
const near = (a, b, e = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < e);
const C = await import(DEV + '/connectors.js');
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
let f = C.frame({ place: { kind: 'face', o: [1, 2, 3], n: [0, 0, 2] } });
ok(near(f.o, [1, 2, 3]) && near(f.z, [0, 0, 1]), 'face frame');
ok(near(dot(f.x, f.y) ? [1] : [0], [0]) && near(f.z, require_cross(f.x, f.y)), 'right hand');
function require_cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
f = C.frame({ place: { kind: 'axis', o: [0, 0, 0], d: [1, 0, 0] }, offset: 5 });
ok(near(f.o, [5, 0, 0]) && near(f.z, [1, 0, 0]), 'axis + offset');
f = C.frame({ place: { kind: 'axis', o: [0, 0, 0], d: [1, 0, 0] }, flip: true, offset: 5 });
ok(near(f.o, [-5, 0, 0]) && near(f.z, [-1, 0, 0]) && near(require_cross(f.x, f.y), f.z), 'flip');
f = C.frame({ place: { kind: 'vertex', p: [4, 4, 4] } });
ok(near(f.o, [4, 4, 4]) && near(f.z, [0, 0, 1]), 'vertex');
f = C.frame({ place: { kind: 'edge', a: [0, 0, 0], b: [10, 0, 0] } });
ok(near(f.o, [5, 0, 0]) && near(f.z, [1, 0, 0]), 'edge middle, along edge');
f = C.frame({ place: { kind: 'edge', a: [0, 0, 0], b: [10, 0, 0], n: [0, 1, 0] } });
ok(near(f.z, [0, 1, 0]), 'edge with a face normal');
f = C.frame({ place: { kind: 'typed', origin: [1, 1, 1], angles: [0, 90] } });
ok(near(f.z, [1, 0, 0]), 'typed angles');
const t0 = C.frame({ place: { kind: 'vertex', p: [0, 0, 0] } }), t1 = C.frame({ place: { kind: 'vertex', p: [0, 0, 0] }, turn: 90 });
ok(near(t1.x, t0.y) && near(t1.z, t0.z), 'turn 90 about Z');
// frame to frame: B (identity) moves so its connector meets A's, Z against Z
const fa = C.frame({ place: { kind: 'face', o: [10, 0, 0], n: [1, 0, 0] } }), fb = C.frame({ place: { kind: 'face', o: [0, 0, 0], n: [0, 0, 1] } });
const T = C.align(fa, fb), fw = C.toWorld(fb, T);
ok(near(fw.o, fa.o) && near(fw.z, [-1, 0, 0]) && near(fw.x, fa.x), 'align opposed');
const T2 = C.align(fa, fb, false), fw2 = C.toWorld(fb, T2);
ok(near(fw2.o, fa.o) && near(fw2.z, fa.z), 'align same direction');
ok(C.snapKindFirst({ kind: 'revolute' }) === 'revolute' && C.snapKindFirst({}) === 'rigid' && C.snapKindFirst({ kind: 'weld' }) === 'rigid', 'snap kind');
const lost = C.resolve({ place: { kind: 'vertex', p: [1, 0, 0] } }, null);
ok(lost.lost === true, 'lost flagged');
const kept = C.resolve({ place: { kind: 'vertex', p: [1, 0, 0] } }, { kind: 'vertex', p: [2, 0, 0] });
const gone = { ...kept, lost: true };
ok(near(C.frameOf(gone).o, [2, 0, 0]), 'lost keeps last frame');
// on a part: a file's list, following faces and edges, a lost reference, the round trip
const P = await import(DEV + '/part.js');
const regen = { faces: [{ name: 'f1.end', at: [5, 5, 10], n: [0, 0, 1], type: 'plane' }, { name: 'f2.wall:p1', at: [7, 5, 5], type: 'cylinder', r: 2, axis: { o: [5, 5, 10], d: [0, 0, -1] } }],
  edges: [{ faces: ['f1.end', 'f2.wall:p1'], at: [7, 5, 10], a: [7, 5, 10], b: [7, 5, 10], type: 'circle', circ: { c: [5, 5, 10], n: [0, 0, -1], r: 2 } }] };
const hole = C.placeFromRef((await import(DEV + '/topo-refs.js')).tables(regen), { at: 'edge', on: { kind: 'edge', name: 'f1.end|f2.wall:p1', faces: ['f1.end', 'f2.wall:p1'], at: [7, 5, 10] } });
ok(near(hole.place.o, [5, 5, 10]) && near(hole.place.d, [0, 0, 1]), 'round edge: centre, axis out of the flat face');
const part = P.newPart('t');
ok(part.connectors === undefined && P.readPart(P.toJSON(part)).connectors === undefined, 'a file without connectors opens with none');
part.connectors = [
  { id: 'c1', name: 'top', ref: { at: 'face', on: { name: 'f1.end', at: [5, 5, 10] } }, place: { kind: 'face', o: [5, 5, 10], n: [0, 0, 1] }, flip: true, kind: 'revolute' },
  { id: 'c2', name: 'bore', ref: { at: 'round', on: { name: 'f2.wall:p1', at: [7, 5, 5] } }, place: { kind: 'axis', o: [0, 0, 0], d: [0, 0, 1] }, offset: 2 },
  { id: 'c3', name: 'typed', place: { kind: 'typed', origin: [1, 2, 3], angles: [0, 90] }, turn: 30, hidden: true },
];
ok(C.nextId(part) === 'c4', 'next id');
ok(C.resolveConnectors(part, regen) >= 1 && near(part.connectors[1].place.o, [5, 5, 5]), 'round face: on the axis, level with the face');
regen.faces[1] = { ...regen.faces[1], at: [17, 5, 5], axis: { o: [15, 5, 10], d: [0, 0, -1] } };
C.resolveConnectors(part, { ...regen, faces: [...regen.faces] });
ok(near(part.connectors[1].place.o, [15, 5, 5]), 'follows the hole');
const back = P.readPart(P.toJSON(part));
ok(JSON.stringify(back.connectors) === JSON.stringify(C.cleanConnectors(part.connectors)) && back.connectors.length === 3, 'file round trip');
ok(near(C.frame(back.connectors[0]).z, [0, 0, -1]) && back.connectors[0].kind === 'revolute' && back.connectors[2].hidden === true, 'flip, kind, hidden kept');
C.resolveConnectors(back, { faces: [regen.faces[0]], edges: [] });
ok(back.connectors[1].lost === true && near(back.connectors[1].place.o, [15, 5, 5]) && !back.connectors[0].lost, 'lost: stays at its last place, marked');
ok(C.cleanConnectors([{ id: 'x', place: {} }, { id: 'c1', place: { kind: 'face', o: [0, 0, 0], n: [0, 0, 0] } }, null]).length === 0, 'broken records dropped');
// ------------------------------------------------------------------------------------------------ joints pick connectors (mesh kernel)
const A = await import(DEV + '/assembly.js'), S = await import(DEV + '/sketch.js'), K = await import(DEV + '/kernel.js'), TR = await import(DEV + '/topo-refs.js');
const AC = await import(DEV + '/asm-connectors.js'), R = await import(DEV + '/asm-replace.js');
const { default: Module } = await import(path.resolve(DEV, '../../../vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
/** A w x 40 x 10 plate with 8 mm holes at xs, and a connector on each hole's top rim. */
function plate(name, w, xs, kinds = []) {
  const p = P.newPart(name), a = S.newSketch(); S.addRect(a, [0, 0], [w, 40]);
  const s1 = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
  const e1 = P.addFeature(p, 'extrude', { sketch: s1.id, depth: 10 });
  const b = S.newSketch(); for (const x of xs) S.addPoint(b, x, 20);
  const s2 = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
  P.addFeature(p, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 10, through: true });
  const tbl = TR.tables(K.regenerate(p, M, { checkpoints: false }));
  const rims = tbl.edges.filter((e) => e.circ && e.faces.includes(e1.id + '.end')).sort((q, r) => q.circ.c[0] - r.circ.c[0]);
  p.connectors = rims.map((e, i) => { const ref = { at: 'edge', on: TR.refOf('edge', e) }; return { id: 'c' + (i + 1), name: name + ' ' + 'AB'[i], ref, place: C.placeFromRef(tbl, ref).place, ...(kinds[i] ? { kind: kinds[i] } : {}) }; });
  return p;
}
const builds = (asm) => new Map(Object.entries(asm.parts).map(([pid, v]) => [pid, K.regenerate(v.part, M, { checkpoints: false })]));
const br = plate('bolt', 60, [15, 45]), pl = plate('seat', 80, [20, 60], [null, 'revolute']);
ok(br.connectors.length === 2 && pl.connectors.length === 2, 'the parts build with two connectors each');
const asm = A.newAssembly('j'), i1 = A.insertPart(asm, br), i2 = A.insertPart(asm, pl);
let B = builds(asm);
const endOf = (inst, id) => AC.connectorEnd(asm, inst.id, id, B.get(inst.part));
ok(AC.connectorEnd(asm, i1.id, 'c9', B.get(i1.part)) === null, 'no such connector');
ok(AC.suggestedKind(asm, endOf(i1, 'c1'), endOf(i2, 'c1')) === null && AC.suggestedKind(asm, endOf(i1, 'c1'), endOf(i2, 'c2')) === 'revolute', 'suggested kind');
const j1 = A.addJoint(asm, 'rigid', endOf(i1, 'c1'), endOf(i2, 'c1'));
/** World point and axis of a connector of an instance. */
const worldOf = (asmx, Bx, w, inst, id) => { const i = asmx.instances.find((x) => x.id === inst.id), f = AC.connectorFrame(AC.connectorIn(asmx.parts[i.part].part, id), Bx.get(i.part)), m = w.get(i.id); return { o: V.applyMat(m, f.o), z: V.applyDir(m, f.z) }; };
const V = await import(DEV + '/vec.js');
const meets = (asmx, Bx, a, ai, b, bi) => { const pl1 = A.placeAll(asmx, Bx); const p = worldOf(asmx, Bx, pl1.world, a, ai), q = worldOf(asmx, Bx, pl1.world, b, bi); return { ok: near(p.o, q.o, 1e-6) && near(p.z, q.z.map((v) => -v), 1e-6), problems: pl1.problems, p, q }; };
let m = meets(asm, B, i1, 'c1', i2, 'c1');
ok(m.ok && !m.problems.length, 'rigid joint: the holes line up, faces together');
ok(A.fileVersion(asm) === 31 && A.VERSION >= 31, 'a connector joint needs version 31');
const again = A.readAssembly(A.toJSON(asm));
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
ok(canon(again.joints) === canon(asm.joints) && again.joints[0].a.con === 'c1' && again.joints[0].a.conName === 'bolt A', 'assembly round trip keeps the connector ends');
// the connector moves in the part (a hole moved): the assembly follows, without the stored place being refreshed
const moved = JSON.parse(P.toJSON(br)); const pt = moved.features.find((f) => f.id === 'f3').sketch.entities.find((e) => e.type === 'point' && Math.abs(e.x - 15) < 1e-6); pt.x = 9;
asm.parts[i1.part].part = moved; B = builds(asm);
const before = A.placeAll(again, builds(again)).world.get(i2.id);
m = meets(asm, B, i1, 'c1', i2, 'c1');
ok(m.ok && near(AC.connectorFrame(AC.connectorIn(moved, 'c1'), B.get(i1.part)).o, [9, 10, -20], 1e-6) && !near(A.placeAll(asm, B).world.get(i2.id), before, 1e-6), 'follows the hole on the built part');
// Replace part: the same name is kept, a missing name is lost
const br2 = plate('bolt', 70, [30, 55]);
let rp = R.planReplace(asm, i1.id, { part: br2 }, { builds: B, nextBuild: K.regenerate(br2, M) });
ok(rp.lost.length === 0 && rp.moved.length === 1 && rp.moved[0].ends.a.con === 'c1', 'Replace part keeps the connector of the same name');
const br3 = JSON.parse(JSON.stringify(br2)); br3.connectors[0].name = 'other';
rp = R.planReplace(asm, i1.id, { part: br3 }, { builds: B, nextBuild: K.regenerate(br3, M) });
ok(rp.lost.length === 1 && R.isLost(rp.lost[0].ends.a), 'without that name the end is lost');
// delete the connector
moved.connectors = moved.connectors.filter((c) => c.id !== 'c1');
asm.parts[i1.part].part = { ...moved }; B = builds(asm);
const gonePl = A.placeAll(asm, B);
let why = ''; try { A.mateFrame(asm.joints[0].a, B.get(i1.part), asm.parts[i1.part].part); } catch (e) { why = e.message; }
ok(gonePl.problems.some((x) => x.joint === j1.id) && why === 'connectors.joint.gone', 'a deleted connector is a problem on the joint (words are checked in the browser): ' + why);
ok(A.readAssembly(A.toJSON(asm)).joints[0].a.con === 'c1', 'the lost reference is kept in the file');
console.log(fails ? `${fails} FAILED of ${n}` : `ok ${n} checks`); process.exit(fails ? 1 : 0);
