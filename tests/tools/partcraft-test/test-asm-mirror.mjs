#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-mirror.mjs: MW.232 mirrored components (asm-mirror.js, mirror-build.js; assembly file version 12). Mesh kernel.
 *    node tools/partcraft-test/test-asm-mirror.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const MI = await import(DEV + 'asm-mirror.js'), BOM = await import(DEV + 'bom.js'), V = await import(DEV + 'vec.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
const near = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < e);
const top = { kind: 'base', name: 'top' };

/** A prism of the outline `pts` on the top plane, `h` high. */
const prism = (name, pts, h) => {
  const part = P.newPart(name), sk = S.newSketch();
  pts.forEach((p, k) => S.addLine(sk, p, pts[(k + 1) % pts.length]));
  // join the corners
  const lines = sk.entities.filter((e) => e.type === 'line');
  lines.forEach((l, k) => S.addConstraint(sk, 'coincident', [l.p2, lines[(k + 1) % lines.length].p1]));
  const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: h });
  return part;
};
const builds = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(P.readPart(p.part), M, { checkpoints: false })]));
const volume = (mesh) => { const Pm = mesh.positions, I = mesh.indices; let v = 0; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => [Pm[I[i + k] * 3], Pm[I[i + k] * 3 + 1], Pm[I[i + k] * 3 + 2]]); v += V.dot(a, V.cross(b, c)) / 6; } return v; };
const worldPoints = (mesh, W) => { const out = []; for (let i = 0; i < mesh.positions.length; i += 3) out.push(V.applyMat(W, [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]])); return out; };
const sameCloud = (a, b, e = 1e-4) => a.length === b.length && a.every((p) => b.some((q) => V.len(V.sub(p, q)) < e));

// an L-shaped bracket with unequal legs (a mirror plane only half way up) and one with no mirror plane at all
const ell = prism('Bracket', [[0, 0], [60, 0], [60, 10], [10, 10], [10, 30], [0, 30]], 8);
const skew = () => {
  const part = prism('Skew', [[0, 0], [60, 0], [60, 10], [10, 10], [10, 30], [0, 30]], 8);
  const sk = S.newSketch(); S.addCircle(sk, [40, 5], 3);
  const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 14 });
  return part;
};
const washer = () => {
  const part = P.newPart('Washer'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 12); S.addCircle(sk, [0, 0], 6);
  const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 2 });
  return part;
};
const rb = (p) => K.regenerate(p, M, { checkpoints: false });
ok(MI.symmetryPlane(rb(skew())) === null, 'a bracket with a boss off centre has no mirror plane');
const se = MI.symmetryPlane(rb(ell));
ok(se && Math.abs(Math.abs(se.n[1]) - 1) < 1e-6 && Math.abs(se.o[1] - 4) < 1e-4, 'a flat L has one, half way up its thickness: ' + JSON.stringify(se));
ok(!!MI.symmetryPlane(rb(washer())), 'a washer has one');

// opposite hand
const asm = A.newAssembly('Mir');
const base = A.insertPart(asm, washer());
const src = A.insertPart(asm, skew(), { place: V.matMul(V.translation([50, 5, 20]), V.rotationAbout([0, 0, 0], [0, 1, 0], 30)) });
asm.parts[src.part].material = { name: 'Steel', density: 7.85 };
ok(throws(() => MI.addMirror(asm, src.id, { plane: { kind: 'base', axis: 'x', offset: 0 }, mode: 'same' }), /no mirror plane/), 'same part is refused for a part with no mirror plane');
const m = MI.addMirror(asm, src.id, { plane: { kind: 'base', axis: 'x', offset: 0 }, mode: 'hand' });
const copy = asm.instances.find((i) => i.id === m.copy), cpid = copy.part;
ok(cpid !== src.part && asm.parts[cpid].name === 'Skew (mirrored)' && asm.parts[cpid].handedOf === src.part && asm.parts[cpid].part.mirrored === true && copy.mir === m.id, 'opposite hand: a part of its own, named, linked, marked');
ok(asm.parts[cpid].material.density === 7.85 && A.fileVersion(asm) === 12 && P.fileVersion(asm.parts[cpid].part) <= P.VERSION, 'material carried; assembly 12, the part says its own version');
let B = builds(asm);
let w = A.placeAll(asm, B).world;
ok(MI.det3(w.get(copy.id)) > 0.999999 && asm.instances.every((i) => MI.det3(w.get(i.id)) > 0), 'no instance has a mirrored (negative determinant) matrix');
const vs = volume(B.get(src.part).mesh), vc = volume(B.get(cpid).mesh);
ok(vs > 0 && Math.abs(vc - vs) < 1e-6 * vs, 'the mirrored mesh is wound outward: signed volume ' + vc.toFixed(3) + ' = ' + vs.toFixed(3));
const mirrored = worldPoints(B.get(src.part).mesh, w.get(src.id)).map((p) => [-p[0], p[1], p[2]]);
ok(sameCloud(worldPoints(B.get(cpid).mesh, w.get(copy.id)), mirrored), 'every corner of the copy is the mirror image of a corner of the source');
let rows = BOM.bomRows(asm, B);
ok(rows.length === 3 && rows.find((r) => r.pid === cpid).qty === 1 && rows.find((r) => r.pid === src.part).qty === 1, 'BOM: the mirrored part has its own line');
// the source changes: the mirrored part follows
asm.parts[src.part].part = JSON.parse(JSON.stringify(asm.parts[src.part].part));
asm.parts[src.part].part.features[1].depth = 16;
ok(MI.syncMirrors(asm) === true && asm.parts[cpid].part.features[1].depth === 16 && MI.syncMirrors(asm) === false, 'the source part changes: the opposite hand is remade once');
B = builds(asm); w = A.placeAll(asm, B).world;
ok(Math.abs(volume(B.get(cpid).mesh) - volume(B.get(src.part).mesh)) < 1e-6 * vs && sameCloud(worldPoints(B.get(cpid).mesh, w.get(copy.id)), worldPoints(B.get(src.part).mesh, w.get(src.id)).map((p) => [-p[0], p[1], p[2]])), 'and is the mirror image again');
// moved source and a face plane
A.moveInstance(asm, src.id, V.translation([70, 0, 0]));
w = A.placeAll(asm, B).world;
ok(sameCloud(worldPoints(B.get(cpid).mesh, w.get(copy.id)), worldPoints(B.get(src.part).mesh, w.get(src.id)).map((p) => [-p[0], p[1], p[2]])), 'the copy follows the source when it moves');
const m2 = MI.addMirror(asm, base.id, { plane: { kind: 'face', inst: src.id, plane: { kind: 'face', feature: asm.parts[src.part].part.features[1].id, face: 'end' } }, mode: 'same', sym: MI.symmetryPlane(B.get(base.part)) });
w = A.placeAll(asm, B).world;
const c2 = asm.instances.find((i) => i.id === m2.copy);
const faceY = 16;
ok(c2.part === base.part && MI.det3(w.get(c2.id)) > 0.999999 && sameCloud(worldPoints(B.get(base.part).mesh, w.get(c2.id)), worldPoints(B.get(base.part).mesh, w.get(base.id)).map((p) => [p[0], 2 * faceY - p[1], p[2]]), 1e-3), 'same part turned over about a face of another part: where the mirror image of the washer is');
ok(BOM.bomRows(asm, B).find((r) => r.pid === base.part).qty === 2, 'and it is counted with its part');
// rules
ok(throws(() => A.moveInstance(asm, copy.id, V.translation([1, 0, 0])), /placed by a mirror/) && throws(() => A.addJoint(asm, 'rigid', { inst: copy.id, plane: top }, { inst: base.id, plane: top }), /placed by a mirror/), 'a mirrored copy cannot be moved or mated');
ok(throws(() => MI.addMirror(asm, copy.id, { plane: { kind: 'base', axis: 'x', offset: 0 } }), /already/), 'a copy cannot be a source');
ok(!A.freeIds(asm).has(copy.id), 'and it is not offered to be moved');
// file
const text = A.toJSON(asm), back = A.readAssembly(text);
ok(back.version === 12 && back.mirrors.length === 2 && back.instances.filter((i) => i.mir).length === 2 && back.parts[cpid].handedOf === src.part && back.parts[cpid].part.mirrored === true, 'save and open keeps both mirrors, the link and the mirrored mark');
ok(MI.syncMirrors(back) === false, 'an opened file is already in step');
const wb = A.placeAll(back, builds(back)).world;
ok(near(wb.get(copy.id), w.get(copy.id), 1e-9), 'and the copy sits where it did');
const bad = JSON.parse(text); bad.mirrors[0].mode = 'twisted'; bad.mirrors[1].plane = { kind: 'base', axis: 'q', offset: 0 };
const got = A.readAssembly(JSON.stringify(bad));
ok(!got.mirrors && got.instances.every((i) => !i.mir) && A.lastLayoutsDropped() === 2, 'unreadable mirrors are left out and counted; the copies are plain parts');
// break / delete / remove source
MI.breakMirror(back, m.id);
ok(back.mirrors.length === 1 && !back.instances.find((i) => i.id === copy.id).mir && !back.parts[cpid].handedOf && back.parts[cpid].part.mirrored === true, 'break: a plain part that keeps its mirrored shape and follows nothing');
MI.deleteMirror(back, m2.id);
ok(!back.mirrors && !back.instances.some((i) => i.id === c2.id), 'delete removes the copy');
A.removeInstance(asm, src.id);
ok(!asm.instances.some((i) => i.id === copy.id) && !asm.parts[cpid] && !asm.mirrors, 'removing the source takes its copy, its part and the mirrors that used it');
// an older file opens as before
const old = A.newAssembly('Old'); A.insertPart(old, washer());
ok(A.fileVersion(old) === 2 && !A.readAssembly(A.toJSON(old)).mirrors, 'an assembly without them is written as before');

console.log(`asm-mirror: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
