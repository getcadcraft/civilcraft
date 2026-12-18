#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-asm.mjs — 0.12 ORS4 build, lane asm (log docs/0.12-sessions/ors4-asm.md), mesh kernel.
 *   ORS4.4  sub-assemblies (embedded and linked), gear / rack / screw / cam couplings, contact that stops a motion study.
 *   ORS4.6  an assembly with joints as URDF, MJCF and SDF.
 *   node tools/partcraft-test/test-ors4-asm.mjs [--verbose]     (or runOrs4AsmTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runOrs4AsmTests({ ok, section, M = null }) {
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const V = await import(DEV + 'vec.js');
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const A = await import(DEV + 'assembly.js');
  const SUB = await import(DEV + 'asm-sub.js');
  const CP = await import(DEV + 'asm-couple.js');
  const MO = await import(DEV + 'motion.js');
  const BOM = await import(DEV + 'bom.js');
  if (!M) {
    const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
    M = await Module(); M.setup();
  }
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  const nearM = (a, b, t = 1e-7) => a.every((v, k) => Math.abs(v - b[k]) <= t);
  const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } };

  // a block w (X) × h (Y, up) × d (−Z) from the top plane, its corner at (x0, 0, −z0)
  const block = (name, w, d, h, x0 = 0, z0 = 0) => {
    const part = P.newPart(name);
    const sk = S.newSketch(); S.addRect(sk, [x0, z0], [x0 + w, z0 + d]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: h });
    return { part, e: e.id };
  };
  const base = block('Base', 100, 100, 10, -50, -50);
  const wheel = block('Wheel', 20, 4, 5, -10, -2);   // a bar through its own origin: turns about it
  const peg = block('Peg', 4, 4, 8, -2, -2);
  const face = (b, side) => ({ kind: 'face', feature: b.e, face: side });
  const arm0 = () => ARM;
  const ARM = block('Arm', 40, 4, 5, 0, -2);
  const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(p.part, M)]));

  /** Base (grounded) with two wheels turning on its top face and a peg nothing joins. */
  const gearbox = () => {
    const asm = A.newAssembly('Gearbox');
    const b = A.insertPart(asm, base.part);
    const w1 = A.insertPart(asm, wheel.part);
    const w2 = A.insertPart(asm, wheel.part, { pid: w1.part });
    const loose = A.insertPart(asm, peg.part, { place: V.translation([30, 40, 5]) });
    const j1 = A.addJoint(asm, 'revolute', { inst: b.id, plane: face(base, 'end') }, { inst: w1.id, plane: face(wheel, 'start') });
    const j2 = A.addJoint(asm, 'revolute', { inst: b.id, plane: face(base, 'end') }, { inst: w2.id, plane: face(wheel, 'start') }, { offset: 12 });
    return { asm, b, w1, w2, loose, j1, j2 };
  };

  section('ORS4.4 couplings: gear, rack and pinion, screw, cam');
  {
    ok(JSON.stringify(CP.COUPLE_DOF) === JSON.stringify(A.JOINT_DOF), 'the coupling module knows the same joint values as assembly.js');
    const g = gearbox();
    const { asm, j1, j2 } = g;
    const builds = buildsOf(asm);
    ok(A.fileVersion(asm) === 2, 'an assembly with neither is still written as version 2');
    j1.angle = 10; j2.angle = 7;
    const c = CP.addCoupling(asm, 'gear', { joint: j1.id, key: 'angle' }, { joint: j2.id, key: 'angle' }, { za: 20, zb: 40 });
    ok(near(j2.angle, 7) && near(c.phase, 12), 'a gear keeps both wheels where they are: phase 7 + 10 × 20/40 = 12');
    j1.angle = 100; CP.applyCouplings(asm);
    ok(near(j2.angle, 12 - 50), 'driver 100° → driven 12 − 50 = −38° (half the turn, the other way)');
    const w = A.placeAll(asm, builds).world;
    const dir = (id) => V.applyDir(w.get(id), [1, 0, 0]);
    const ang = (d) => Math.atan2(-d[2], d[0]) * 180 / Math.PI;
    ok(near(Math.abs(ang(dir(g.w2.id))), 38, 1e-6) && near(Math.abs(ang(dir(g.w1.id))), 100, 1e-6), 'the placed wheels show it: 100° and 38° from where they started');
    j1.angle = 0;
    const w0 = A.placeAll(asm, builds);
    ok(near(w0.coupled.get(j2.id).angle, 12) && j2.angle !== 12, 'placeAll follows the coupling without writing into the joints');
    const src = CP.sourceOf(asm, j2.id, 'angle', 2);
    ok(src.joint === j1.id && near(src.value, 20), 'setting the driven wheel to 2° finds the driver value 20°');
    ok(throws(() => CP.addCoupling(asm, 'gear', { joint: j2.id, key: 'angle' }, { joint: j1.id, key: 'angle' }, { za: 1, zb: 1 }), /circle/i), 'a circle of couplings is refused');
    ok(throws(() => CP.addCoupling(asm, 'gear', { joint: j1.id, key: 'angle' }, { joint: j2.id, key: 'angle' }, { za: 1, zb: 1 }), /already/i), 'a value cannot be driven twice');
    ok(throws(() => CP.addCoupling(asm, 'gear', { joint: j1.id, key: 'angle' }, { joint: j1.id, key: 'angle' }, { za: 1, zb: 1 }), /itself/i), 'a value cannot drive itself');
    ok(throws(() => A.motionCheck(asm, builds, M, j2.id, 0, 90, 3), /driven/i) && throws(() => MO.motionStudy(asm, builds, M, { joint: j2.id, from: 0, to: 90 }), /driven/i), 'a sweep or a study of a driven value says to drive the driver');
    const study = MO.motionStudy(asm, builds, M, { joint: j1.id, from: 0, to: 180, steps: 4, clashes: false });
    ok(study.rows.every((r) => near(r.coupled[0].value, 12 - r.value / 2, 1e-9)) && /Gear1/.test(MO.csv(study)), 'a motion study records the driven value at every step, in the CSV too');
    j2.limits = { min: -20, max: 20 }; j1.angle = 100;
    const lim = A.placeAll(asm, builds);
    ok(lim.problems.some((p) => p.coupling === c.id && /limit/i.test(p.message)), 'a driven value past its joint\'s limit is said in the problems');
    delete j2.limits;
    const raw = A.toJSON(asm);
    const back = A.readAssembly(raw);
    ok(A.fileVersion(asm) === 7 && back.couplings.length === 1 && back.couplings[0].za === 20 && near(back.couplings[0].phase, 12), 'couplings are saved (version 7) and read back');
    ok(A.toJSON(back) === A.toJSON(A.readAssembly(A.toJSON(back))), 'saving twice gives the same file');
    const bad = JSON.parse(raw); bad.couplings.push({ ...bad.couplings[0], id: 'c999', driver: bad.couplings[0].driven, driven: bad.couplings[0].driver });
    ok(throws(() => A.readAssembly(bad), /circle/i), 'a file with a circle of couplings is refused');
    A.removeInstance(back, back.instances[2].id);
    ok(!back.couplings, 'removing a part removes the couplings of its joints');

    // rack and pinion, screw: closed forms
    const g2 = gearbox();
    g2.j2.type = 'slider'; g2.j2.offset = 0;
    const rk = CP.addCoupling(g2.asm, 'rack', { joint: g2.j1.id, key: 'angle' }, { joint: g2.j2.id, key: 'offset' }, { diameter: 24 });
    g2.j1.angle = 360; CP.applyCouplings(g2.asm);
    ok(near(g2.j2.offset, Math.PI * 24, 1e-8), 'rack: one turn of a 24 mm pitch circle moves the rack π × 24 = ' + (Math.PI * 24).toFixed(4));
    ok(near(CP.sourceOf(g2.asm, g2.j2.id, 'offset', Math.PI * 12).value, 180, 1e-9), 'moving the rack turns the pinion');
    CP.removeCoupling(g2.asm, rk.id);
    ok(!g2.asm.couplings, 'a removed coupling leaves no list behind');
    g2.j1.type = 'cylindrical'; g2.j1.angle = 0; g2.j1.offset = 3;
    CP.addCoupling(g2.asm, 'screw', { joint: g2.j1.id, key: 'angle' }, { joint: g2.j1.id, key: 'offset' }, { lead: 1.25 });
    g2.j1.angle = 720; CP.applyCouplings(g2.asm);
    ok(near(g2.j1.offset, 3 + 2.5), 'screw on one cylindrical joint: two turns at 1.25 mm lead move 2.5 mm from where it was');
    const before = A.placeAll(g2.asm, buildsOf(g2.asm)).world.get(g2.w1.id);
    ok(near(before[13], 10 + 5.5, 1e-6), 'and the part is there: ' + before[13].toFixed(4) + ' (face at 10, offset 5.5)');
    // a chain: gear drives a screw
    const g3 = gearbox();
    g3.j2.type = 'cylindrical'; g3.j2.offset = 0; g3.j2.angle = 0; g3.j1.angle = 0;
    CP.addCoupling(g3.asm, 'screw', { joint: g3.j2.id, key: 'angle' }, { joint: g3.j2.id, key: 'offset' }, { lead: 4 });
    CP.addCoupling(g3.asm, 'gear', { joint: g3.j1.id, key: 'angle' }, { joint: g3.j2.id, key: 'angle' }, { za: 30, zb: 10, reverse: true });
    const chain = CP.coupledValues(g3.asm, new Map([[g3.j1.id, { angle: 30 }]]));
    ok(near(chain.get(g3.j2.id).angle, 90) && near(chain.get(g3.j2.id).offset, 1), 'a chain in any order of adding: 30° → gear 3:1 reversed → 90° → screw 4 mm/turn → 1 mm');

    // cam
    const g4 = gearbox(); g4.j2.type = 'slider';
    const cam = CP.addCoupling(g4.asm, 'cam', { joint: g4.j1.id, key: 'angle' }, { joint: g4.j2.id, key: 'offset' }, { points: [[0, 0], [90, 10], [180, 10], [270, 0], [360, 0]] });
    const at = (a) => CP.drivenValue(cam, a);
    ok(near(at(45), 5) && near(at(135), 10) && near(at(225), 5) && near(at(315), 0) && near(at(405), 5) && near(at(-315), 5), 'cam table: rise, dwell, fall, dwell, and it repeats every turn');
    cam.smooth = true;
    ok(near(at(45), 5) && near(at(22.5), 10 * (1 - Math.cos(Math.PI / 4)) / 2, 1e-12), 'eased cam: half-cosine rise');
    ok(throws(() => CP.sourceOf(g4.asm, g4.j2.id, 'offset', 3), /cam/i), 'a follower cannot turn its cam');
    ok(throws(() => CP.camPoints([[0, 0], [360, 5]]), /same value/i) && throws(() => CP.camPoints([[0, 0]])) && throws(() => CP.camPoints([[10, 0], [10, 1]]), /twice/i), 'bad cam tables are refused');
    ok(A.readAssembly(A.toJSON(g4.asm)).couplings[0].points.length === 4, 'the cam table is saved');
  }

  section('ORS4.4 sub-assemblies');
  {
    const g = gearbox();
    const src = A.readAssembly(A.toJSON(g.asm));
    const srcB = buildsOf(src);
    const srcWorld = A.placeAll(src, srcB).world;
    const asm = A.newAssembly('Machine');
    const frame = A.insertPart(asm, block('Frame', 400, 50, 20).part);
    const s1 = SUB.insertSub(asm, src, { at: V.translation([500, 0, 0]) });
    const s2 = SUB.insertSub(asm, src, { at: V.translation([-500, 0, 0]), linked: true, file: 'gearbox.partcraft-asm.json' });
    ok(asm.instances.length === 9 && asm.subs.length === 2 && Object.keys(asm.parts).length === 4, 'two gearboxes: 8 parts placed, the part definitions shared (Frame, Base, Wheel, Peg)');
    ok(s1.name === 'Gearbox<1>' && s2.name === 'Gearbox<2>' && SUB.subMembers(asm, s1.id)[0].name === 'Gearbox<1> / Base<1>', 'occurrences are numbered and their parts named after them');
    let builds = buildsOf(asm);
    let r = A.placeAll(asm, builds);
    const rel0 = (id) => V.matMul(A.rigidInverse(srcWorld.get(src.instances[0].id)), srcWorld.get(id));
    const relIn = (sub, w, srcId) => V.matMul(A.rigidInverse(w.get(sub.root)), w.get(sub.map.insts[srcId]));
    ok(src.instances.every((i) => nearM(relIn(s1, r.world, i.id), rel0(i.id)) && nearM(relIn(s2, r.world, i.id), rel0(i.id))), 'free: every part sits in each gearbox as in its own file (the unjoined peg too)');
    ok(r.problems.filter((p) => p.free).length === 8 && A.freeIds(asm).size === 8, 'nothing joins them to the frame yet, and that is said');
    const j1s = asm.joints.find((j) => j.id === s1.map.joints[g.j1.id]);
    j1s.angle = 45;
    r = A.placeAll(asm, builds, { prev: r });
    ok(!nearM(relIn(s1, r.world, g.w1.id), rel0(g.w1.id)) && nearM(relIn(s2, r.world, g.w1.id), rel0(g.w1.id)), 'a joint inside one occurrence turns that one only');
    // a joint from the frame to the loose peg inside s1 places the whole of it
    const pegHere = s1.map.insts[g.loose.id];
    const fEnd = { kind: 'face', feature: asm.parts[frame.part].part.features[1].id, face: 'end' };
    const pj = A.addJoint(asm, 'rigid', { inst: frame.id, plane: fEnd }, { inst: pegHere, plane: face(peg, 'start') });
    r = A.placeAll(asm, builds);
    ok(src.instances.every((i) => nearM(V.matMul(A.rigidInverse(r.world.get(pegHere)), r.world.get(s1.map.insts[i.id])), V.matMul(A.rigidInverse(A.placeAll(A.readAssembly(A.toJSON(SUB.extractSub(asm, s1.id))), builds).world.get(pegHere)), A.placeAll(A.readAssembly(A.toJSON(SUB.extractSub(asm, s1.id))), builds).world.get(s1.map.insts[i.id])), 1e-6)), 'a joint to any one of its parts carries the whole sub-assembly with it');
    ok(near(r.world.get(pegHere)[13], 20, 1e-6) && !SUB.subMembers(asm, s1.id).some((i) => A.freeIds(asm).has(i.id)) && r.problems.filter((p) => p.free).length === 4, 'the peg is on the frame (y = 20) and only the other gearbox is free');
    ok(throws(() => A.moveInstance(asm, pegHere, V.translation([0, 0, 0])), /joints/i), 'a joined sub-assembly cannot be moved by hand');
    const m2 = SUB.subMembers(asm, s2.id);
    const was = new Map(A.placeAll(asm, builds).world);
    A.moveInstance(asm, m2[2].id, A.movePlace(m2[2].place, { move: [0, 0, 70] }));
    r = A.placeAll(asm, builds);
    ok(m2.every((i) => near(r.world.get(i.id)[14] - was.get(i.id)[14], 70, 1e-9)), 'moving one part of a free sub-assembly moves all of it by 70');

    // the parts list
    const flat = BOM.bomRows(asm, builds);
    ok(flat.find((x) => x.name === 'Wheel').qty === 4 && flat.find((x) => x.name === 'Base').qty === 2, 'the parts-only list counts every part wherever it sits: 4 wheels, 2 bases');
    const top = SUB.bomTree(asm, builds, 'top');
    ok(top.length === 2 && top[1].kind === 'sub' && top[1].qty === 2 && top[1].name === 'Gearbox' && top[1].subs.length === 2, 'top level: Frame × 1 and Gearbox × 2');
    const ind = SUB.bomTree(asm, builds, 'indented');
    ok(ind.map((x) => x.item).join() === '1,2,2.1,2.2,2.3' && ind[3].name === 'Wheel' && ind[3].qty === 2 && ind[3].total === 4, 'indented: 2.2 Wheel, 2 in each, 4 in all');
    ok(/Sub-assembly,2,2,/.test(SUB.bomTreeCsv(ind)) && /\r\n2\.2,1,Part,2,4,/.test(SUB.bomTreeCsv(ind)), 'and as CSV');
    for (const p of Object.values(asm.parts)) p.material = { name: 'Steel', density: 7.85 };
    const massed = SUB.bomTree(asm, builds, 'indented');
    ok(near(massed[1].massEach, massed.slice(2).reduce((s, x) => s + x.massEach * x.qty, 0), 1e-9) && near(massed[1].massTotal, 2 * massed[1].massEach, 1e-9), 'a sub-assembly\'s mass is the sum of what one holds');
    for (const p of Object.values(asm.parts)) delete p.material;

    // save and open
    const text = A.toJSON(asm);
    const back = A.readAssembly(text);
    ok(JSON.parse(text).version === 7 && back.subs.length === 2 && back.subs[1].source.linked && back.subs[1].source.file === 'gearbox.partcraft-asm.json', 'saved as version 7 with both groups, the linked one with its file\'s name');
    const r2 = A.placeAll(back, buildsOf(back));
    ok(back.instances.every((i) => nearM(r2.world.get(i.id), A.placeAll(asm, builds).world.get(i.id))), 'it opens with every part where it was');
    const broken = JSON.parse(text); broken.subs[0].root = 'i9999';
    ok(throws(() => A.readAssembly(broken), /sub-assembl/i), 'a damaged group list is refused');
    const orphan = JSON.parse(text); delete orphan.subs;
    ok(throws(() => A.readAssembly(orphan), /sub-assembl/i), 'parts naming a group that is not there are refused');

    // update from the file
    const v2 = A.readAssembly(A.toJSON(g.asm));
    const extra = A.insertPart(v2, block('Cover', 90, 90, 2, -45, -45).part, { place: V.translation([0, 60, 0]) });
    v2.joints.find((j) => j.id === g.j1.id).angle = 30;
    ok(!SUB.editedHere(asm, s2.id), 'no part of the linked gearbox was edited here');
    const w2Before = s2.map.insts[g.w2.id];
    const outer = A.addJoint(asm, 'rigid', { inst: frame.id, plane: fEnd }, { inst: w2Before, plane: face(wheel, 'end') }, { offset: 5 });
    let rep = SUB.updateSub(asm, s2.id, v2);
    ok(rep.changed && rep.added === 1 && rep.removed === 0 && !rep.lostJoints.length, 'update: one part added, nothing lost');
    ok(s2.map.insts[g.w2.id] === w2Before && asm.joints.includes(outer) && near(asm.joints.find((j) => j.id === s2.map.joints[g.j1.id]).angle, 30), 'the parts keep their ids, the joint made here stays, the file\'s joint values come in');
    builds = buildsOf(asm);
    ok(!A.placeAll(asm, builds).problems.some((p) => !p.free), 'and everything still places');
    ok(!SUB.updateSub(asm, s2.id, v2).changed, 'reading the same file again changes nothing');
    A.removeInstance(v2, g.w2.id);
    rep = SUB.updateSub(asm, s2.id, v2);
    ok(rep.removed === 1 && rep.lostJoints.length === 1 && !asm.joints.includes(outer), 'a part the file no longer has goes, and the joint made to it is named: ' + rep.lostJoints.join());
    asm.parts[asm.instances.find((i) => i.id === s2.map.insts[extra.id]).part].part.name = 'Cover edited';
    ok(SUB.editedHere(asm, s2.id), 'a part edited here is noticed');
    SUB.unlinkSub(asm, s2.id);
    ok(!s2.source.linked && !s2.source.file, 'unlink keeps the copy and forgets the file');

    // rename, copy, nest, dissolve, remove
    SUB.renameSub(asm, s1.id, 'Left drive');
    ok(SUB.subMembers(asm, s1.id).every((i) => i.name.startsWith('Left drive / ')), 'renaming a sub-assembly renames its parts');
    const c = SUB.copySub(asm, s1.id, V.translation([0, 200, 0]));
    ok(SUB.subMembers(asm, c.id).length === 4 && Object.keys(c.map.insts).length === 4 && c.map.insts[g.w1.id] && c.source.name === 'Gearbox', 'another copy of it, still knowing its file\'s ids');
    const holder = A.newAssembly('Station');
    A.insertPart(holder, block('Plate', 50, 50, 3).part);
    SUB.insertSub(holder, A.readAssembly(A.toJSON(asm)), { at: V.translation([0, 0, 900]) });
    const nested = A.readAssembly(A.toJSON(holder));
    const outerG = nested.subs.find((x) => !x.parent);
    ok(nested.subs.length === 4 && SUB.subMembers(nested, outerG.id).length === asm.instances.length, 'an assembly with sub-assemblies goes into another: two levels');
    const nb = buildsOf(nested), nw = A.placeAll(nested, nb).world, aw = A.placeAll(asm, buildsOf(asm)).world;
    const off = V.matMul(nw.get(outerG.root), A.rigidInverse(aw.get(asm.instances[0].id)));
    ok(asm.instances.every((i) => nearM(nw.get(outerG.map.insts[i.id]), V.matMul(off, aw.get(i.id)), 1e-6)), 'two levels deep, every part is where it was relative to the others');
    ok(SUB.treeRows(nested).filter((x) => x.kind === 'sub').length === 4 && Math.max(...SUB.treeRows(nested).map((x) => x.depth)) === 2, 'the tree shows both levels');
    const deep = SUB.bomTree(nested, nb, 'indented');
    ok(deep.some((x) => x.level === 2 && x.name === 'Wheel'), 'the indented list goes two levels');
    ok(throws(() => SUB.updateSub(nested, nested.subs.find((x) => x.parent).id, v2), /around/i), 'an inner sub-assembly changes with the one around it');
    // another copy of the two-level group: every part keeps its place beside the others
    const twice = A.readAssembly(A.toJSON(nested));
    const og = twice.subs.find((x) => !x.parent);
    const again = SUB.copySub(twice, og.id, V.translation([0, 0, 500]));
    const tw = A.placeAll(twice, buildsOf(twice)).world;
    const shift = V.matMul(tw.get(again.root), A.rigidInverse(tw.get(og.root)));
    ok(SUB.subMembers(twice, og.id).every((i) => { const from = Object.entries(og.map.insts).find(([, v]) => v === i.id)[0]; return nearM(tw.get(again.map.insts[from]), V.matMul(shift, tw.get(i.id)), 1e-6); }), 'a copy of a two-level sub-assembly is the same shape');
    const world = A.placeAll(nested, nb).world;
    SUB.dissolveSub(nested, outerG.id, world);
    const after = A.placeAll(nested, nb).world;
    ok(nested.subs.length === 3 && nested.subs.every((x) => !x.parent) && nested.instances.length === asm.instances.length + 1, 'dissolving the outer one leaves the inner ones as top-level groups');
    ok(A.readAssembly(A.toJSON(nested)).subs.length === 3, 'and the file still opens');
    ok(after.size === world.size, 'every part is still placed');
    const n = asm.instances.length;
    SUB.removeSub(asm, c.id);
    ok(asm.instances.length === n - 4 && asm.subs.length === 2 && !asm.joints.some((j) => j.sub === c.id), 'removing a sub-assembly takes its parts and joints');
    const left = SUB.subMembers(asm, s1.id);
    A.removeInstance(asm, s1.root);
    ok(asm.subs.find((x) => x.id === s1.id).root !== left[0].id && A.readAssembly(A.toJSON(asm)).subs.length === 2, 'removing its first part leaves a sound group that opens again');
  }

  section('ORS4.4 a loop through a sub-assembly, and old files');
  {
    // two joints from one grounded base to two parts a sub-assembly ties rigidly: the loop is seen
    const g = gearbox();
    const asm = A.newAssembly('Loop');
    const fr = A.insertPart(asm, base.part);
    const s = SUB.insertSub(asm, A.readAssembly(A.toJSON(g.asm)), { at: V.translation([200, 0, 0]) });
    const loose = s.map.insts[g.loose.id];
    A.addJoint(asm, 'rigid', { inst: fr.id, plane: face(base, 'end') }, { inst: loose, plane: face(peg, 'start') });
    A.addJoint(asm, 'rigid', { inst: fr.id, plane: face(base, 'end') }, { inst: s.map.insts[g.b.id], plane: face(base, 'start') });
    const lj = A.loopJoints(asm);
    ok(lj.onLoop.size >= 2, 'two joints to one sub-assembly close a loop through its tie');
    const r = A.placeAll(asm, buildsOf(asm));
    ok(r.problems.some((p) => /cannot close|off by/i.test(p.message)), 'positions that disagree are reported, not hidden');

    // old files: version 1 and 2 open and are written back with nothing added
    const old = { format: 'partcraft-assembly', version: 1, name: 'Old', parts: { p1: { name: 'Base', part: JSON.parse(P.toJSON(base.part)) } }, instances: [{ id: 'i2', part: 'p1', name: 'Base<1>', place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }], joints: [] };
    const o = A.readAssembly(old);
    const out = JSON.parse(A.toJSON(o));
    ok(out.version === 2 && !('subs' in out) && !('couplings' in out) && out.instances.every((i) => !('sub' in i)), 'a version 1 file opens and saves as before: version 2, no new fields');
    const dir = path.join(REPO, 'fixtures');
    const found = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.partcraft-asm.json')) : [];
    for (const f of found) { const a = A.readAssembly(fs.readFileSync(path.join(dir, f), 'utf8')); ok(!a.subs && !a.couplings, 'fixture ' + f + ' opens unchanged'); }
  }

  section('ORS4.4 contact that stops a motion study');
  {
    const arm = block('Arm', 40, 4, 5, 0, -2);   // from its own origin along +X, 4 wide
    const post = block('Post', 4, 4, 8, -2, -2);
    const asm = A.newAssembly('Stop');
    const b = A.insertPart(asm, base.part);
    const a = A.insertPart(asm, arm.part);
    const j = A.addJoint(asm, 'revolute', { inst: b.id, plane: face(base, 'end') }, { inst: a.id, plane: face(arm, 'start') });
    j.angle = 90; const turned = V.applyDir(A.placeAll(asm, buildsOf(asm)).world.get(a.id), [1, 0, 0]); j.angle = 0;
    const side = Math.sign(turned[2]);   // which way a positive angle goes
    const pi = A.insertPart(asm, post.part, { place: V.translation([0, 10, 30 * side]) });
    const builds = buildsOf(asm);
    // closed form: the arm's leading face (2 off its centre line) meets the post's near corner, 2 from the axis plane and 28 out
    const want = (Math.acos(2 / Math.hypot(28, 2)) - Math.atan2(2, 28)) * 180 / Math.PI;
    const st = MO.motionStudy(asm, builds, M, { joint: j.id, from: 0, to: 180, duration: 2, steps: 12, stop: true, tracks: [{ inst: a.id, at: [40, 0, 0] }] });
    const x = st.summary.stopped;
    ok(x && Math.abs(x.value - want) < 0.01 && [x.a, x.b].includes(a.id) && [x.a, x.b].includes(pi.id), `the study stops where the arm meets the post: ${x?.value.toFixed(4)}° (closed form ${want.toFixed(4)}°)`);
    ok(near(x.time, 2 * x.value / 180, 1e-9) && x.within < 1e-4, 'at the time that goes with it, narrowed to ' + x.within.toExponential(1) + '°');
    ok(st.rows.length === Math.floor(want / 15) + 2 && st.rows[st.rows.length - 1].value === x.value && j.angle === 0, 'the rows end there, and the joint is left as it was');
    ok(st.summary.restingPairs.length === 3 - 1 && st.rows.every((r) => r.tracks[0].speed >= 0 && r.tracks[0].acc.every(Number.isFinite)), 'the arm and the post resting on the base from the start do not stop it');
    ok(Math.abs(st.rows[1].tracks[0].speed - 40 * (15 * Math.PI / 180) / (2 / 12)) < 20, 'speeds are still right with the shorter last step');
    const free = MO.motionStudy(asm, builds, M, { joint: j.id, from: 0, to: 180, steps: 12 });
    ok(free.rows.length === 13 && !('stopped' in free.summary), 'without stop the study runs to the end as before');
    const ig = MO.motionStudy(asm, builds, M, { joint: j.id, from: 0, to: 180, steps: 12, stop: true, stopIgnore: [[a.id, pi.id]] });
    ok(ig.summary.stopped === null && ig.rows.length === 13, 'a pair told not to stop it does not');
    A.setPairHidden(asm, a.id, pi.id, true);
    ok(MO.motionStudy(asm, builds, M, { joint: j.id, from: 0, to: 180, steps: 12, stop: true }).summary.stopped === null, 'nor does a pair the clash filters hide');
    A.setPairHidden(asm, a.id, pi.id, false);
    const rt = MO.motionStudy(asm, builds, M, { joint: j.id, from: 0, to: 150, duration: 3, steps: 10, law: 'ease', stop: true });
    ok(Math.abs(rt.summary.stopped.value - want) < 0.01 && near(150 * MO.LAWS.ease(rt.summary.stopped.time / 3), rt.summary.stopped.value, 1e-6), 'with an eased law the time is the one the law gives');
    asm.motion = { joint: j.id, key: 'angle', from: 0, to: 180, duration: 2, steps: 12, law: 'linear', clearance: false, limit: null, tracks: [], stop: true, stopIgnore: [] };
    ok(A.readAssembly(A.toJSON(asm)).motion.stop === true, 'the stop switch is saved with the study');
    delete asm.motion.stop; delete asm.motion.stopIgnore;
    ok(!('stop' in A.readAssembly(A.toJSON(asm)).motion), 'and a study without it is saved as before');
    // a coupled part is what hits: the arm is driven through a 1:2 gear by another wheel
    const a2 = A.insertPart(asm, wheel.part);
    const j2 = A.addJoint(asm, 'revolute', { inst: b.id, plane: face(base, 'end') }, { inst: a2.id, plane: face(wheel, 'start') }, { offset: 20 });
    CP.addCoupling(asm, 'gear', { joint: j2.id, key: 'angle' }, { joint: j.id, key: 'angle' }, { za: 1, zb: 2, reverse: true });
    const geared = MO.motionStudy(asm, buildsOf(asm), M, { joint: j2.id, from: 0, to: 360, steps: 24, stop: true });
    ok(geared.summary.stopped && Math.abs(geared.summary.stopped.value - 2 * want) < 0.02, `through a 1:2 gear the driver stops at twice the angle: ${geared.summary.stopped?.value.toFixed(3)}°`);
  }

  section('ORS4.6 URDF, MJCF and SDF from an assembly');
  {
    const { exportRobot, robotModel } = await import(DEV + 'asm-robot.js');
    const { stlBinary } = await import(DEV + 'export.js');
    const { readUrdf, parseXml } = await import(DEV + 'motion/urdf.js');
    const MM = await import(DEV + 'motion/math.js');
    const ME = await import(DEV + 'measure.js');
    // every joint type, in a branching tree, half of them picked "backwards" (the part already placed is the joint's second end)
    const asm = A.newAssembly('Arm rig');
    const b = A.insertPart(asm, base.part);
    const TYPES = ['revolute', 'slider', 'cylindrical', 'planar', 'ball', 'pinslot', 'rigid', 'revolute', 'slider', 'ball'];
    const parts = [b], made = [];
    TYPES.forEach((type, n) => {
      const kind = n % 2 ? wheel : arm0();
      const i = A.insertPart(asm, kind.part, asm.instances.find((x) => asm.parts[x.part].name === kind.part.name) ? { pid: asm.instances.find((x) => asm.parts[x.part].name === kind.part.name).part } : {});
      const parent = parts[Math.floor(n / 2)];
      const feat = (p) => asm.parts[p.part].part.features[1].id;
      const pe = { inst: parent.id, plane: { kind: 'face', feature: feat(parent), face: 'end' } }, ce = { inst: i.id, plane: { kind: 'face', feature: feat(i), face: n % 3 ? 'start' : 'end' } };
      const more = type === 'pinslot' ? { slotDir: 35 } : {};
      const j = n % 4 >= 2 ? A.addJoint(asm, type, ce, pe, more) : A.addJoint(asm, type, pe, ce, more);
      if (type === 'rigid' || type === 'revolute') j.offset = 3 + n;
      if (type === 'rigid' || type === 'slider') j.angle = 15 * n + 5;
      parts.push(i); made.push(j);
    });
    const loose = A.insertPart(asm, peg.part, { place: A.movePlace([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], { rotate: { axis: [1, 2, 3], angle: 40, about: [0, 0, 0] }, move: [60, 25, -15] }) });
    const gb = gearbox();
    const sub = SUB.insertSub(asm, A.readAssembly(A.toJSON(gb.asm)), { at: V.translation([0, 0, 300]) });
    made[0].limits = { min: -90, max: 120 }; made[1].limits = { min: -5, max: 30 };
    CP.addCoupling(asm, 'gear', { joint: made[0].id, key: 'angle' }, { joint: made[7].id, key: 'angle' }, { za: 12, zb: 36 });
    asm.parts[b.part].material = { name: 'Steel', density: 7.85 };
    const builds = buildsOf(asm);
    ok(Object.values(asm.parts).length >= 4 && [...builds.values()].every((x) => x.mesh), 'the test rig builds: ' + asm.instances.length + ' parts, ' + asm.joints.length + ' joints');
    const out = exportRobot(asm, builds, { stl: stlBinary, density: 2.7 });
    const names = out.files.map((f) => f.name);
    ok(names.includes('Arm_rig.urdf') && names.includes('Arm_rig.mjcf.xml') && names.includes('Arm_rig.sdf') && names.includes('export-report.txt') && names.filter((n) => /^meshes\/.*\.stl$/.test(n)).length === Object.keys(asm.parts).length, 'three files, one mesh per different part, and the report: ' + names.join(' '));
    const model = out.model;
    const linkOf = new Map([...model.robot.links.values()].filter((l) => l.inst).map((l) => [l.inst, l]));
    ok(linkOf.size === asm.instances.length, 'one link per placed part');

    // ---- kinematics: the robot posed at q against PartCraft's own placement at the same joint values
    const text = (n) => out.files.find((f) => f.name === n).data;
    const ur = readUrdf(text('Arm_rig.urdf'));
    ok(ur.robot && !ur.problems.some((p) => p.severity === 'error'), 'the library\'s URDF reader reads it back without errors');
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const poses = [], jobPoses = [];
    let worst = 0;
    for (let n = 0; n < 6; n++) {
      for (const j of asm.joints) for (const k of A.JOINT_DOF[j.type]) if (!CP.isDriven(asm, j.id, k)) {
        const L = A.limitOf(j, k);
        j[k] = n === 0 ? 0 : L ? L.min + (L.max - L.min) * rnd() : A.VALUE_UNIT[k] === 'deg' ? (rnd() - 0.5) * 140 : (rnd() - 0.5) * 40;
      }
      CP.applyCouplings(asm);
      const w = A.placeAll(asm, builds).world;
      const q = {};
      for (const [key, c] of model.coords) { const [jid, k] = key.split('.'); const j = asm.joints.find((x) => x.id === jid); q[c.robot] = (j[k] - c.zero) * c.scale; }
      const expect = {};
      for (const [id, l] of linkOf) {
        // the mesh's frame in the link (the visual origin) takes part coordinates to the link: link = world(part) × origin⁻¹
        const Wm = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
        const Wp = V.matMul(Wm, w.get(id));
        const P = { R: [Wp[0], Wp[4], Wp[8], Wp[1], Wp[5], Wp[9], Wp[2], Wp[6], Wp[10]], p: [Wp[12] / 1000, Wp[13] / 1000, Wp[14] / 1000] };
        expect[l.name] = MM.T_mul(P, MM.T_inv(l.visual[0].origin));
      }
      const rq = ur.robot.names.map((nm) => q[nm] ?? 0);
      const fk = ur.robot.fk(rq);
      for (const [nm, T] of Object.entries(expect)) { const G = fk.get(nm); worst = Math.max(worst, ...T.R.map((v, k) => Math.abs(v - G.R[k])), ...T.p.map((v, k) => Math.abs(v - G.p[k]))); }
      jobPoses.push({ q, links: Object.fromEntries(Object.entries(expect).map(([nm, T]) => [nm, [...T.R, ...T.p]])) });
      poses.push(expect);
    }
    ok(worst < 1e-9, `URDF forward kinematics = PartCraft's placement at six poses, every joint type both ways round (worst ${worst.toExponential(1)})`);

    // ---- what is in the files
    const urdf = text('Arm_rig.urdf'), mjcf = text('Arm_rig.mjcf.xml'), sdf = text('Arm_rig.sdf');
    const co = model.coords.get(made[0].id + '.angle'), cd = model.coords.get(made[7].id + '.angle');
    ok(new RegExp(`<mimic joint="${co.robot}" multiplier="-0\\.333333333333333" offset="0"/>`).test(urdf), 'the gear is a URDF mimic: −12/36');
    ok(new RegExp(`<joint joint1="${cd.robot}" joint2="${co.robot}" polycoef="0 -0\\.333333333333333 0 0 0"/>`).test(mjcf), 'and an MJCF joint equality');
    ok(/<sdf version="1.11">/.test(sdf) && new RegExp(`<mimic joint="${co.robot}" axis="axis">`).test(sdf), 'and an SDF mimic (version 1.11)');
    ok(urdf.includes(`lower="${+(-Math.PI / 2).toPrecision(15)}" upper="${+(2 * Math.PI / 3).toPrecision(15)}" effort="100" velocity="1"`), 'limits in radians with the typed effort and velocity');
    ok(/<limit lower="-0.005" upper="0.03"/.test(urdf), 'slider limits in meters');
    ok(!/effort/.test(mjcf) && !/<effort>/.test(sdf), 'the made-up numbers URDF needs are not put in the other two');
    ok(out.notes.some((n) => /effort/.test(n)) && out.notes.some((n) => /placeholder/.test(n)) && out.notes.some((n) => /facets/.test(n)) && out.notes.some((n) => /fixed to it where they stand/.test(n)), 'the report says what is a placeholder, what is faceted and what was fixed in place');
    const sx = parseXml(sdf).children[0];
    const slinks = new Map(sx.children.filter((c) => c.tag === 'link').map((l) => [l.attrs.name, l]));
    let sworst = 0;
    // SDF: the link poses are the zero pose
    for (const [nm, T] of Object.entries(poses[0])) {
      const v = slinks.get(nm).children.find((c) => c.tag === 'pose').text.trim().split(/\s+/).map(Number);
      const R = MM.rpy(v[3], v[4], v[5]);
      sworst = Math.max(sworst, ...T.R.map((x, k) => Math.abs(x - R[k])), ...T.p.map((x, k) => Math.abs(x - v[k])));
    }
    ok(sworst < 1e-9 && sx.children.filter((c) => c.tag === 'joint').length === model.robot.joints.length + 1, `SDF link poses are the zero pose (worst ${sworst.toExponential(1)}), every joint and the one to the world`);

    // ---- mass: the base is a 100 × 100 × 10 steel block, a closed form
    const bl = linkOf.get(b.id);
    const m = 0.1 * 0.1 * 0.01 * 7850;
    ok(Math.abs(bl.mass - m) < 1e-9 && Math.abs(bl.com[2] - 0.005) < 1e-9 && Math.abs(bl.inertia[0] - m * (0.1 ** 2 + 0.01 ** 2) / 12) < 1e-9 && Math.abs(bl.inertia[8] - m * (0.1 ** 2 + 0.1 ** 2) / 12) < 1e-9, `the base weighs ${bl.mass.toFixed(4)} kg with the box formula's inertia, center 5 mm up (Z up)`);
    const stl = text('meshes/Base.stl');
    const dv = new DataView(stl.buffer, stl.byteOffset);
    let top = -Infinity, zlo = Infinity;
    for (let tri = 0; tri < dv.getUint32(80, true); tri++) for (let vi = 0; vi < 3; vi++) { top = Math.max(top, dv.getFloat32(84 + tri * 50 + 16 + vi * 12, true)); zlo = Math.min(zlo, dv.getFloat32(84 + tri * 50 + 20 + vi * 12, true)); }
    ok(Math.abs(top - 10) < 1e-6 && Math.abs(zlo + 50) < 1e-6, 'the STL holds the part\'s own coordinates in mm (Y up as in the part file)');

    // ---- a second reader: MuJoCo (MJCF) and yourdfpy (URDF), when they are installed beside the tests
    const PY = [process.env.ROBOT_PY, path.join(REPO, 'tmp/ors4-asm/pyenv/v/bin/python')].find((p) => p && fs.existsSync(p));
    if (PY) {
      const dir = path.join(REPO, 'tmp/ors4-asm/robot'); fs.mkdirSync(path.join(dir, 'meshes'), { recursive: true });
      for (const f of out.files) fs.writeFileSync(path.join(dir, f.name), f.data);
      fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify({ dir, urdf: 'Arm_rig.urdf', mjcf: 'Arm_rig.mjcf.xml', poses: jobPoses }));
      const r = JSON.parse(execFileSync(PY, ['-I', path.join(HERE, 'robot_second_reader.py'), path.join(dir, 'job.json')], { encoding: 'utf8' }).trim().split('\n').pop());
      ok(r.mjcf < 1e-6, `MuJoCo loads the MJCF and poses every body where PartCraft has it (worst ${r.mjcf.toExponential(1)} over ${r.mjcfBodies} bodies)`);
      ok(r.urdf < 1e-6, `yourdfpy loads the URDF and agrees (worst ${r.urdf.toExponential(1)})`);
      const mb = r.mass[bl.name];
      ok(mb === undefined || Math.abs(mb[0] - m) < 1e-6, 'MuJoCo reads the base\'s mass');
    } else console.log('  skip MuJoCo / yourdfpy not installed (ROBOT_PY)');

    // ---- loops, cams and bad input
    const four = A.newAssembly('Linkage');
    const f0 = A.insertPart(four, block('Ground', 100, 10, 5, 0, -5).part);
    const g2 = A.insertPart(four, block('Plate', 100, 10, 5, 0, -5).part);
    const fe = (i, f) => ({ inst: i.id, plane: { kind: 'face', feature: four.parts[i.part].part.features[1].id, face: f } });
    A.addJoint(four, 'revolute', fe(f0, 'end'), fe(g2, 'start'));
    A.addJoint(four, 'revolute', fe(f0, 'end'), fe(g2, 'start'));
    const lm = exportRobot(four, buildsOf(four), { stl: stlBinary });
    const lu = lm.files.find((f) => f.name.endsWith('.urdf')).data, lj = lm.files.find((f) => f.name.endsWith('.mjcf.xml')).data, ls = lm.files.find((f) => f.name.endsWith('.sdf')).data;
    ok((lu.match(/<joint /g) || []).length === 1 && lm.notes.some((n) => /URDF holds trees only/.test(n)), 'a loop: URDF keeps the tree and names the joint left out');
    ok((lj.match(/<connect /g) || []).length === 2 && (ls.match(/<joint /g) || []).length === 3, 'MJCF closes the hinge with two connect points; SDF writes the loop joint');
    ok(!/<inertial>/.test(lu) && lm.notes.some((n) => /No mass is written for/.test(n)), 'parts with no material and no typed density get no invented mass, and the report names them');
    four.joints.pop(); four.joints[0].type = 'slider';
    const j9 = A.addJoint(four, 'revolute', fe(g2, 'end'), fe(A.insertPart(four, peg.part), 'start'));
    CP.addCoupling(four, 'cam', { joint: j9.id, key: 'angle' }, { joint: four.joints[0].id, key: 'offset' }, { points: [[0, 0], [180, 5]] });
    ok(exportRobot(four, buildsOf(four), { stl: stlBinary, formats: ['urdf'] }).notes.some((n) => /Cam couplings are not in any/.test(n)), 'a cam is left out and said');
    ok(throws(() => exportRobot(four, buildsOf(four), { stl: stlBinary, formats: [] }), /format/) && throws(() => exportRobot(four, buildsOf(four), { stl: stlBinary, effort: 0 }), /above 0/) && throws(() => exportRobot(four, buildsOf(four), { stl: stlBinary, packageName: 'a b' }), /package/i), 'no format, no effort, a bad package name: refused in words');
    ok(/package:\/\/my_rig\/meshes\//.test(exportRobot(four, buildsOf(four), { stl: stlBinary, formats: ['urdf'], packageName: 'my_rig' }).files[0].data), 'a ROS package name gives package:// mesh addresses');
  }

  section('MW.919 the semantic description (SRDF) beside the URDF');
  {
    const { exportRobot, robotModel, srdfGroups } = await import(DEV + 'asm-robot.js');
    const ST = await import(DEV + 'asm-states.js');
    const { stlBinary } = await import(DEV + 'export.js');
    const { readUrdf, parseXml } = await import(DEV + 'motion/urdf.js');
    // a small robot arm: two hinged links stacked on a base, a tool fixed to the last, a post on the base that the arm can hit
    const armA = block('Upper', 40, 4, 5, 0, -2), armB = block('Fore', 30, 4, 5, 0, -2), tool = block('Tool', 6, 4, 5, 0, -2), post = block('Post', 4, 4, 30, -2, -2);
    const asm = A.newAssembly('Small arm');
    const b = A.insertPart(asm, base.part);
    const up = A.insertPart(asm, armA.part), fore = A.insertPart(asm, armB.part), tl = A.insertPart(asm, tool.part);
    const j1 = A.addJoint(asm, 'revolute', { inst: b.id, plane: face(base, 'end') }, { inst: up.id, plane: face(armA, 'start') });
    const j2 = A.addJoint(asm, 'revolute', { inst: up.id, plane: face(armA, 'end') }, { inst: fore.id, plane: face(armB, 'start') });
    A.addJoint(asm, 'rigid', { inst: fore.id, plane: face(armB, 'end') }, { inst: tl.id, plane: face(tool, 'start') });
    A.insertPart(asm, post.part, { place: V.translation([30, 0, 10]) });
    j1.angle = 30; j2.angle = -45; ST.captureState(asm, 'Folded & "low"');
    j1.angle = 0; j2.angle = 0; ST.captureState(asm, 'Home');
    const builds = buildsOf(asm);
    const run = (more = {}) => exportRobot(asm, builds, { stl: stlBinary, formats: ['urdf'], density: 2.7, srdf: { M, ...more } });
    const out = run();
    const file = out.files.find((f) => f.name === 'Small_arm.srdf');
    ok(!!file, 'the export holds Small_arm.srdf beside the URDF: ' + out.files.map((f) => f.name).join(' '));
    const doc = parseXml(file.data);
    const urdf = readUrdf(out.files.find((f) => f.name === 'Small_arm.urdf').data).robot;
    const of = (tag) => doc.children.filter((c) => c.tag === tag);
    ok(doc.tag === 'robot' && doc.attrs.name === urdf.name, 'well-formed XML, a robot of the URDF\'s name');
    const links = [], joints = [];
    (function walk(el) {
      for (const k of ['base_link', 'tip_link', 'parent_link', 'child_link', 'link1', 'link2']) if (el.attrs[k]) links.push(el.attrs[k]);
      if (el.tag === 'link') links.push(el.attrs.name);
      if (el.tag === 'joint') joints.push(el.attrs.name);
      el.children.forEach(walk);
    })(doc);
    ok(links.length > 5 && links.every((n) => urdf.links.has(n)) && joints.length === 4 && joints.every((n) => urdf.names.includes(n)), 'every link and joint it names is in the URDF');
    const chain = of('group')[0].children[0];
    ok(of('group').length === 2 && of('group')[0].attrs.name === 'arm' && chain.tag === 'chain' && chain.attrs.base_link === 'Base_1' && chain.attrs.tip_link === 'Fore_1', 'one group for the one chain, base to tip, and one for the tool: ' + chain.attrs.base_link + ' → ' + chain.attrs.tip_link);
    const ee = of('end_effector')[0];
    ok(ee && ee.attrs.parent_link === 'Fore_1' && ee.attrs.group === 'arm_tool' && ee.attrs.parent_group === 'arm', 'the fixed tool is the end effector');
    ok(of('virtual_joint')[0].attrs.child_link === 'Base_1', 'a virtual joint ties the base to the world');
    const states = of('group_state');
    const val = (s, j) => Number(s.children.find((c) => c.attrs.name === j).attrs.value);
    ok(states.map((s) => s.attrs.name).join('|') === 'Folded & "low"|Home' && Math.abs(val(states[0], j1.name) - Math.PI / 6) < 1e-12 && Math.abs(val(states[0], j2.name) + Math.PI / 4) < 1e-12 && val(states[1], j1.name) === 0, 'the saved positions are named states, in radians');
    const off = of('disable_collisions').map((e) => [[e.attrs.link1, e.attrs.link2].sort().join('+'), e.attrs.reason]);
    const reason = (a, c) => off.find((x) => x[0] === [a, c].sort().join('+'))?.[1];
    ok(reason('Base_1', 'Upper_1') === 'Adjacent' && reason('Upper_1', 'Fore_1') === 'Adjacent' && reason('Fore_1', 'Tool_1') === 'Adjacent' && reason('Base_1', 'Post_1') === 'Adjacent', 'links joined by a joint: Adjacent');
    ok(reason('Base_1', 'Fore_1') === 'Never' && reason('Base_1', 'Tool_1') === 'Never', 'the forearm and tool run above the base and never touch it: Never');
    ok(reason('Upper_1', 'Post_1') === undefined && reason('Fore_1', 'Post_1') === undefined, 'the post can be hit, so those pairs stay checked');
    ok(run().files.find((f) => f.name === 'Small_arm.srdf').data === file.data, 'the same input twice gives the same file');
    ok(out.notes.some((n) => /sampled positions/.test(n)), 'the report says the Never pairs come from sampling');
    const renamed = run({ names: { Fore_1: 'manipulator' } }).files.find((f) => f.name.endsWith('.srdf')).data;
    ok(/<group name="manipulator">/.test(renamed) && /group="manipulator"/.test(renamed) && /parent_group="manipulator"/.test(renamed), 'a renamed group carries through');
    ok(throws(() => run({ names: { Fore_1: 'two words' } }), /cannot be used/) && throws(() => exportRobot(asm, builds, { stl: stlBinary, formats: ['sdf'], srdf: { M } }), /Tick URDF/), 'a bad group name, or SRDF without URDF: refused in words');
    ok(!exportRobot(asm, builds, { stl: stlBinary, formats: ['urdf'] }).files.some((f) => f.name.endsWith('.srdf')), 'unticked: no SRDF');

    // a second branch from the base: one group per chain
    const other = A.insertPart(asm, armA.part, { pid: up.part });
    A.addJoint(asm, 'slider', { inst: b.id, plane: face(base, 'end') }, { inst: other.id, plane: face(armA, 'start') });
    const two = srdfGroups(robotModel(asm, buildsOf(asm)));
    ok(two.map((g) => g.name).join() === 'arm_1,arm_2' && two[0].chain.tip !== two[1].chain.tip && two.every((g) => g.chain.joints.length >= 1), 'two branches, two groups: ' + two.map((g) => g.name + ' → ' + g.chain.tip).join(', '));
    ok(throws(() => exportRobot(asm, buildsOf(asm), { stl: stlBinary, formats: ['urdf'], srdf: { M, names: { [two[0].chain.tip]: 'x', [two[1].chain.tip]: 'X' } } }), /used twice/), 'two groups of one name: refused');
  }

  return {};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const verbose = process.argv.includes('--verbose');
  await runOrs4AsmTests({ ok: (c, m) => { if (c) { pass++; if (verbose) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } }, section: (s) => console.log('\n== ' + s) });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
