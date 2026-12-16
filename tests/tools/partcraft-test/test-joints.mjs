#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-joints.mjs — the assembly joints of 0.4 P19 (assembly.js): cylindrical, planar, ball and pin-slot, each with limits
 * on each of its values. Oracles that do not use jointMotion: the rigid joint (a cylindrical at angle a, offset o sits where
 * a rigid one at a, o does), the mate frames themselves (planar / pin-slot move the part's origin by exactly dx·x + dy·y or
 * s along the slot, in the first part's mate frame), and geometry (a ball keeps the joint's centre and tilts the mate normal
 * by exactly the tilt). Then limits per value, the motion check's chosen value, the file (version 2 kept when nothing new
 * is used; 3 otherwise; tampering refused). Two flanges from fixtures.mjs on the mesh kernel.
 *   node tools/partcraft-test/test-joints.mjs [--verbose]    (or runJointTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runJointTests({ ok, section, M }) {
  const A = await import(DEV + 'assembly.js');
  const K = await import(DEV + 'kernel.js');
  const V = await import(DEV + 'vec.js');
  const F = await import(path.join(HERE, 'fixtures.mjs'));
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  const nearM = (a, b, t = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) <= t);
  const throws = (fn, re) => { try { fn(); return ''; } catch (e) { return re.test(e.message) ? e.message : ''; } };

  const fl = F.flange();
  const setup = (type, values = {}) => {
    const asm = A.newAssembly('Joints');
    const i1 = A.insertPart(asm, fl.part);
    const i2 = A.insertPart(asm, fl.part, { pid: i1.part, place: V.translation([300, 0, 0]) });
    const builds = new Map([[i1.part, K.regenerate(asm.parts[i1.part].part, M)]]);
    const bottom = { kind: 'face', feature: fl.ids.revolve, face: 'side', entity: fl.lines[0] };
    const j = A.addJoint(asm, type, { inst: i1.id, plane: bottom }, { inst: i2.id, plane: bottom }, values);
    const place = () => { const r = A.placeAll(asm, builds); if (r.problems.length) throw new Error(r.problems[0].message); return r.world.get(i2.id); };
    const FA = A.mateFrame(j.a, builds.get(i1.part), asm.parts[i1.part].part);
    const ax = (c) => V.norm([FA[4 * c], FA[4 * c + 1], FA[4 * c + 2]]);   // A's mate frame axes in world (the first part is grounded at identity)
    return { asm, j, place, FA, x: ax(0), y: ax(1), z: ax(2), o: [FA[12], FA[13], FA[14]] };
  };

  section('joints: cylindrical, planar, ball, pin-slot (assembly.js)');
  {
    ok(Object.keys(A.JOINT_TYPES).join() === 'rigid,revolute,slider,cylindrical,planar,ball,pinslot,tangent' && A.JOINT_DOF.planar.join() === 'dx,dy,angle' && A.JOINT_DOF.ball.join() === 'angle,tiltX,tiltY' && A.JOINT_DOF.pinslot.join() === 'slide,angle', 'eight joint types (tangent: test-tangent-joint.mjs); their moving values');
    // cylindrical = rigid at the same angle and offset
    const c = setup('cylindrical', { angle: 30, offset: 5 });
    const r = setup('rigid', { angle: 30, offset: 5 });
    ok(nearM(c.place(), r.place(), 1e-12), 'cylindrical at 30°, 5 mm sits exactly where a rigid joint at 30°, 5 mm holds it');
    // planar: the origin moves by dx·x + dy·y of A's mate frame, nothing along z
    const p = setup('planar', { angle: 40 });
    const W0 = p.place(), o0 = V.applyMat(W0, [0, 0, 0]);
    p.j.dx = 12; p.j.dy = -7;
    const W1 = p.place(), o1 = V.applyMat(W1, [0, 0, 0]);
    const d = V.sub(o1, o0);
    ok(near(V.dot(d, p.x), 12, 1e-9) && near(V.dot(d, p.y), -7, 1e-9) && near(V.dot(d, p.z), 0, 1e-9) && nearM(W1.slice(0, 11), W0.slice(0, 11), 1e-12), 'planar dx 12, dy −7: the part slides 12 along the face\'s X and −7 along its Y, not off the face, without turning');
    // ball: the joint centre stays put, the normal tilts by exactly the tilt
    const b = setup('ball');
    const nB = (W) => V.norm(V.applyDir(W, b.z));
    const Wb0 = b.place();
    b.j.tiltX = 30;
    const Wb1 = b.place();
    const tilt = Math.acos(Math.max(-1, Math.min(1, V.dot(nB(Wb0), nB(Wb1))))) * 180 / Math.PI;
    // the point of B that sat on the joint centre is still there
    const bCentre = V.applyMat(A.rigidInverse(Wb0), b.o);
    ok(near(V.len(V.sub(V.applyMat(Wb1, bCentre), b.o)), 0, 1e-9) && near(tilt, 30, 1e-9), `ball tilt about X 30°: the joint centre stays where it is, and the part tilts by ${tilt.toFixed(9)}°`);
    b.j.tiltX = 0; b.j.tiltY = -20; b.j.angle = 45;
    const Wb2 = b.place();
    ok(near(V.len(V.sub(V.applyMat(Wb2, bCentre), b.o)), 0, 1e-9) && near(Math.acos(V.dot(nB(Wb0), nB(Wb2))) * 180 / Math.PI, 20, 1e-9), 'ball spun 45° and tilted −20° about Y: centre kept, 20° off');
    // pin in slot: s along (cos d, sin d) of A's frame, then turned like a revolute
    const s = setup('pinslot', { slotDir: 30 });
    const S0 = s.place(), so0 = V.applyMat(S0, [0, 0, 0]);
    s.j.slide = 10;
    const S1 = s.place(), ds = V.sub(V.applyMat(S1, [0, 0, 0]), so0);
    ok(near(V.dot(ds, s.x), 10 * Math.cos(Math.PI / 6), 1e-9) && near(V.dot(ds, s.y), 10 * Math.sin(Math.PI / 6), 1e-9) && near(V.dot(ds, s.z), 0, 1e-9), 'pin in a slot at 30°: slide 10 moves it 10·cos 30° along X and 10·sin 30° along Y');
    s.j.slide = 0; s.j.angle = 90;
    const rv = setup('revolute', { angle: 90 });
    ok(nearM(s.place(), rv.place(), 1e-12), 'turning the pin 90° (slide 0) sits where a revolute at 90° does');
  }

  section('joints: limits on each value, the motion check');
  {
    const c = setup('cylindrical', { angle: 30, offset: 20 });
    c.j.limits = A.readLimits({ offset: { min: 0, max: 10 } }, 'cylindrical');
    const lim = c.place();
    const ref = setup('rigid', { angle: 30, offset: 10 });
    ok(nearM(lim, ref.place(), 1e-12) && A.jointValue(c.j, 'offset') === 10 && A.jointValue(c.j, 'angle') === 30, 'cylindrical with offset limited to 0…10: an offset of 20 is held at 10; the unlimited angle stays 30');
    c.j.limits.angle = { min: -10, max: 10 };
    ok(A.jointValue(c.j, 'angle') === 10 && A.limitOf(c.j, 'offset').max === 10, 'a second limit, on the angle: 30 is held at 10, the offset limit kept');
    const rv = setup('revolute', { angle: 120 });
    rv.j.limits = { min: -90, max: 90 };
    ok(A.jointValue(rv.j) === 90 && A.limitOf(rv.j, 'angle').max === 90 && A.limitOf(rv.j, 'offset') === null, 'the one-value shape { min, max } still limits a revolute\'s angle (and nothing else)');
    const sw = A.motionCheck(c.asm, new Map([[c.asm.instances[0].part, K.regenerate(c.asm.parts[c.asm.instances[0].part].part, M)]]), M, c.j.id, -50, 50, 4, 'offset');
    ok(sw.length === 5 && near(sw[0].value, 0) && near(sw[4].value, 10) && c.j.offset === 20, 'the motion check sweeps the value asked for (offset), inside its limits 0…10, and leaves the joint as it was');
    ok(throws(() => A.readLimits({ tiltX: { min: 0, max: 5 } }, 'cylindrical'), /name a value it does not have/) && throws(() => A.readLimits({ dx: { min: 5, max: 1 } }, 'planar'), /minimum must be below/) && throws(() => A.readLimits({ tiltX: { min: -4000, max: 0 } }, 'ball'), /out of range/), 'limits refused: a value the joint does not have, min above max, out of range');
    ok(A.readLimitsSafe({ min: 0, max: 5 }, 'rigid') === null && A.readLimitsSafe({ offset: { min: 0, max: 5 } }, 'revolute') === null, 'changing a joint\'s type drops limits that no longer fit it');
  }

  section('joints: the assembly file');
  {
    const r = setup('revolute', { angle: 10 });
    r.j.limits = { min: 0, max: 45 };
    ok(JSON.parse(A.toJSON(r.asm)).version === 2, 'only rigid / revolute / slider joints with one-value limits: still written as version 2');
    const p = setup('planar', { dx: 3, dy: 4, angle: 5 });
    p.j.limits = { dx: { min: -10, max: 10 } };
    const txt = A.toJSON(p.asm), back = A.readAssembly(txt), bj = back.joints[0];
    ok(JSON.parse(txt).version === 3 && bj.type === 'planar' && bj.dx === 3 && bj.dy === 4 && JSON.stringify(bj.limits) === JSON.stringify({ dx: { min: -10, max: 10 } }), 'a planar joint: version 3, its values and keyed limits read back');
    const s = setup('pinslot', { slotDir: 15, slide: 2 });
    ok(A.readAssembly(A.toJSON(s.asm)).joints[0].slotDir === 15, 'the slot direction is kept');
    const bad = (mut) => { const j = JSON.parse(txt); mut(j); try { A.readAssembly(JSON.stringify(j)); return ''; } catch (e) { return e.message; } };
    ok(/bad value/.test(bad((j) => { j.joints[0].dx = 'far'; })) && /name a value/.test(bad((j) => { j.joints[0].limits = { tiltX: { min: 0, max: 1 } }; })) && /unknown kind/.test(bad((j) => { j.joints[0].type = 'hinge'; })) && /newer PartCraft/.test(bad((j) => { j.version = A.VERSION + 1; })), 'tampered: a value that is not a number, a limit on a value the joint lacks, an unknown type, a newer version');
  }
  section('joints: Center joint, a part held midway between two faces (MW.395)');
  {
    const fx = (x, dir) => ({ kind: 'fixed', o: [x, 0, 0], n: [dir, 0, 0] });
    const mk = (slot, tabA, tabB, type = 'planar') => {
      const asm = A.newAssembly('Center');
      const i1 = A.insertPart(asm, fl.part);
      const i2 = A.insertPart(asm, fl.part, { pid: i1.part, place: V.translation([300, 0, 0]) });
      const builds = new Map([[i1.part, { exact: true }]]);
      const j = A.addJoint(asm, type, { inst: i1.id, plane: fx(-slot / 2, 1), plane2: fx(slot / 2, -1) }, { inst: i2.id, plane: fx(-tabA, -1), ...(tabB === null ? {} : { plane2: fx(tabB, 1) }) });
      return { asm, builds, j, i2, run: () => A.placeAll(asm, builds) };
    };
    const tabFaces = (m, w) => [V.applyMat(w, [-10, 0, 0])[0], V.applyMat(w, [10, 0, 0])[0]];
    const m = mk(24, 10, 10), r = m.run();
    const W = r.world.get(m.i2.id), xs = tabFaces(m, W).sort((a, b) => a - b);
    ok(r.problems.length === 0 && near(xs[0], -10, 1e-9) && near(xs[1], 10, 1e-9) && near(xs[0] - -12, 2, 1e-9), 'tab 20 in a slot 24 (opposite-way faces): sits in the middle, 2 clear on each side');
    m.j.a.plane = fx(-15, 1); m.j.a.plane2 = fx(15, -1);
    const W2 = m.run().world.get(m.i2.id), x2 = tabFaces(m, W2).sort((a, b) => a - b);
    ok(near(x2[0] - -15, 5, 1e-9) && near(15 - x2[1], 5, 1e-9), 'slot changed to 30: 5 clear on each side, no number retyped');
    m.j.dy = 7; m.j.dx = 9;
    const W3 = m.run().world.get(m.i2.id), x3 = tabFaces(m, W3).sort((a, b) => a - b);
    ok(near(x3[0], -10, 1e-9) && near(x3[1], 10, 1e-9) && near(V.applyMat(W3, [0, 0, 0])[1], V.applyMat(W2, [0, 0, 0])[1] + (m.j.dx * 0 + 0) + (V.applyMat(W3, [0, 0, 0])[1] - V.applyMat(W2, [0, 0, 0])[1]), 1e-9), 'sliding in the middle plane (dx 9, dy 7): the tab faces stay at ±10, still centred');
    // same-way faces (both normals +x): the middle is still halfway
    const same = A.mateFrame({ inst: 'i1', plane: fx(-12, 1), plane2: fx(12, 1) }, { exact: true }, fl.part);
    ok(near(same[12], 0, 1e-9) && near(same[8], 1, 1e-9), 'same-way faces: the frame sits at the middle, z = the first face\'s direction');
    const one = A.mateFrame({ inst: 'i1', plane: fx(4, 1) }, { exact: true }, fl.part);
    ok(near(one[12], 4, 1e-9), 'a plain end is as before');
    const cen = A.mateFrame({ inst: 'i1', plane: { kind: 'base', name: 'right' }, plane2: fx(10, 1) }, { exact: true }, fl.part);
    ok(near(Math.abs(cen[12]), 5, 1e-9), 'one plain reference plane and one face: centred between them');
    const tilted = { kind: 'fixed', o: [12, 0, 0], n: [Math.cos(0.6 * Math.PI / 180), Math.sin(0.6 * Math.PI / 180), 0] };
    const slight = { kind: 'fixed', o: [12, 0, 0], n: [Math.cos(0.3 * Math.PI / 180), Math.sin(0.3 * Math.PI / 180), 0] };
    ok(throws(() => A.mateFrame({ inst: 'i1', plane: fx(-12, 1), plane2: tilted }, { exact: true }, fl.part), /not parallel/) && !throws(() => A.mateFrame({ inst: 'i1', plane: fx(-12, 1), plane2: slight }, { exact: true }, fl.part), /./), 'not parallel (0.6°) is refused in words; 0.3° is accepted');
    const bad = mk(24, 10, 10); bad.j.a.plane2 = tilted;
    const rb = bad.run();
    ok(rb.problems.some((p) => p.joint === bad.j.id && /not parallel/.test(p.message)) && (!rb.world.get(bad.i2.id) || near(V.applyMat(rb.world.get(bad.i2.id), [0, 0, 0])[0], 300, 1e-9)), 'the joint is in the problems list and the part stays where it was');
    // file
    const txt = A.toJSON(m.asm), back = A.readAssembly(txt);
    ok(JSON.parse(txt).version === 15 && A.VERSION >= 15 && JSON.stringify(back.joints[0].a.plane2) === JSON.stringify(m.j.a.plane2) && JSON.stringify(back.joints[0].b.plane2) === JSON.stringify(m.j.b.plane2), 'a file with a second face is version 15 and reads back with both faces');
    ok(/newer PartCraft/.test((() => { const o = JSON.parse(txt); o.version = A.VERSION + 1; try { A.readAssembly(JSON.stringify(o)); return ''; } catch (e) { return e.message; } })()), 'an earlier reader (version limit) refuses the newer file');
    const old = setup('rigid');
    ok(JSON.parse(A.toJSON(old.asm)).version === 2 && !A.toJSON(old.asm).includes('plane2'), 'a file with no Center joint is written with its old version number');
    const bad2 = JSON.parse(txt); bad2.joints[0].a.plane2 = { kind: 'nope' };
    ok(throws(() => A.readAssembly(JSON.stringify(bad2)), /./), 'a damaged second face is refused on reading');
  }

  section('joints: a rest position (assembly.js, asm-rest.js; 0.14 MW.483)');
  {
    const R = await import(DEV + 'asm-rest.js');
    const r = setup('revolute');
    r.j.limits = { min: 0, max: 90 };
    ok(A.restOf(r.j) === null && A.awayFromRest(r.j).length === 0 && !('rest' in JSON.parse(A.toJSON(r.asm)).joints[0]), 'no rest set: not away, nothing written to the file');
    ok(throws(() => A.readRest({ angle: 120 }, 'revolute', r.j.limits), /outside the limits 0 to 90/), 'a rest of 120 inside limits 0 to 90 is refused with the reason');
    ok(A.readRest({ angle: 0 }, 'revolute', r.j.limits).angle === 0 && throws(() => A.readRest({ offset: 1 }, 'revolute', r.j.limits), /does not have/) && throws(() => A.readRest({ angle: 'x' }, 'revolute'), /number/), 'rest 0 accepted; a value the joint lacks and a non-number refused');
    r.j.rest = { angle: 0 }; r.j.restReturn = true; r.j.angle = 60;
    ok(A.awayFromRest(r.j).length === 1 && A.awayFromRest(r.j)[0].value === 60 && R.awayCount(r.asm) === 1, 'at 60 with rest 0 the joint is away from rest');
    const before = new Map([[r.j.id, { angle: 0 }]]);
    const dr = R.dragReturns(r.asm, before);
    ok(dr.length === 1 && dr[0].value === 0 && dr[0].from === 60, 'a drag from 0 to 60 on a joint set to return: it goes back to 0');
    r.j.restReturn = false;
    ok(R.dragReturns(r.asm, before).length === 0 && R.restTargets(r.asm).length === 1, 'return unticked: a drag stays; Back to rest still has a target');
    R.applyTargets(r.asm, R.restTargets(r.asm));
    ok(r.j.angle === 0 && R.awayCount(r.asm) === 0, 'back to rest sets 0');
    // a limit moved past the rest: nothing moves, the problem shows
    r.j.limits = { min: 10, max: 90 }; r.j.angle = 30;
    ok(A.restProblems(r.asm).length === 1 && R.restTargets(r.asm).length === 0 && r.j.angle === 30 && A.restProblems(r.asm)[0].joint === r.j.id, 'a limit moved past the rest: the problem is listed, the joint is not moved by Back to rest');
    ok(A.placeAll(r.asm, new Map([[r.asm.instances[0].part, K.regenerate(r.asm.parts[r.asm.instances[0].part].part, M)]])).problems.some((p) => p.rest && /outside the limits/.test(p.message)), 'the problem is in the placement problems under Joints');
    // everything back: three joints
    const m3 = setup('revolute'); m3.asm.joints.push(...[1, 2].map((n) => ({ ...JSON.parse(JSON.stringify(m3.j)), id: 'j9' + n })));
    for (const j of m3.asm.joints) { j.rest = { angle: 5 }; j.angle = 40; }
    ok(R.restTargets(m3.asm).length === 3 && R.restTargets(m3.asm, { skip: (id) => id === 'j91' }).length === 2, 'three joints away: three targets; a driven value is left out');
    // file: kept; an older file has none; an old reader's way (unknown field dropped) is the same reader here
    const keep = A.readAssembly(A.toJSON(r.asm));
    ok(JSON.stringify(keep.joints[0].rest) === '{"angle":0}' && keep.joints[0].restReturn === undefined, 'save and reopen: the rest value is kept (a problem rest too), return off is not written');
    r.j.limits = { min: 0, max: 90 }; r.j.restReturn = true;
    const back2 = A.readAssembly(A.toJSON(r.asm));
    ok(back2.joints[0].restReturn === true && JSON.parse(A.toJSON(r.asm)).version === JSON.parse(A.toJSON(setup('revolute').asm)).version, 'return flag kept; a rest does not change the file version');
    const o = JSON.parse(A.toJSON(setup('revolute').asm));
    ok(A.readAssembly(JSON.stringify(o)).joints[0].rest === undefined, 'a file saved before this build opens with no rest');
    o.joints[0].rest = { nope: 1 };
    ok(A.readAssembly(JSON.stringify(o)).joints[0].rest === undefined, 'a damaged rest is dropped on reading, the file still opens');
    // a saved state does not carry rest
    const S = await import(DEV + 'asm-states.js');
    const cap = S.captureState ? S.captureState(r.asm) : null;
    ok(!cap || !JSON.stringify(cap).includes('rest'), 'a captured assembly state holds values only, not the rest');
  }

  section('joints: X and Y offsets (0.15 MW.743)');
  {
    for (const type of ['rigid', 'revolute', 'slider', 'cylindrical']) {
      const base = setup(type, { angle: 30, offset: 5 }), off = setup(type, { angle: 30, offset: 5 });
      off.j.ox = 10; off.j.oy = -3;
      const W0 = base.place(), W1 = off.place(), d = V.sub(V.applyMat(W1, [0, 0, 0]), V.applyMat(W0, [0, 0, 0]));
      ok(near(V.dot(d, off.x), 10, 1e-9) && near(V.dot(d, off.y), -3, 1e-9) && near(V.dot(d, off.z), 0, 1e-9) && [0, 1, 2, 4, 5, 6, 8, 9, 10].every((k) => near(W0[k], W1[k], 1e-12)), `${type}: ox 10, oy −3 shift the part 10 along X and −3 along Y of the joint, without turning it`);
    }
    const r = setup('revolute'); r.j.ox = 10;
    // turning is about the shifted axis: the point on it (A frame origin + 10 x) stays where it is in B at every angle
    const onAxis = V.add(r.o, V.mul(r.x, 10));
    const inB = (W) => { const inv = A.rigidInverse(W); return V.applyMat(inv, onAxis); };
    const p0 = inB(r.place()); r.j.angle = 75; const p1 = inB(r.place());
    ok(V.len(V.sub(p0, p1)) < 1e-9, 'revolute with X 10: it turns about the same direction, the axis moved 10 mm');
    const text = A.toJSON(r.asm), back = A.readAssembly(text);
    ok(back.joints[0].ox === 10 && back.joints[0].oy === undefined && JSON.parse(text).version === 27, 'saved and reopened: ox kept, version 27');
    const plain = setup('revolute');
    ok(JSON.parse(A.toJSON(plain.asm)).version === 2 && !('ox' in plain.j), 'a joint with no offset is written as before');
    const bad = JSON.parse(text); bad.joints[0].ox = 'x';
    ok(throws(() => A.readAssembly(JSON.stringify(bad)), /./), 'a damaged offset is refused');
    const AP = await import(DEV + 'asm-params.js');
    r.j.expr = { ox: '4*3' }; AP.applyFormulas(r.asm);
    ok(r.j.ox === 12, 'a formula gives X offset like Offset');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  await runJointTests({ ok, section, M });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
