#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-tangent-joint.mjs — the Tangent joint (MW.82: asm-tangent.js, assembly.js). The oracles do not use the joint's maths:
 * the parts are a plate (top face at y = 10), rollers and pins (circles extruded along their own +Y from y = 0), a ball
 * (centre at its origin) and a block with a bore along +Y, so every distance is read from the placed axes and centres.
 *   node tools/partcraft-test/test-tangent-joint.mjs    (or runTangentTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runTangentTests({ ok, section, M }) {
  await import(path.join(HERE, 'fixtures.mjs'));   // loads the English words
  const A = await import(DEV + 'assembly.js');
  const P = await import(DEV + 'part.js');
  const S = await import(DEV + 'sketch.js');
  const K = await import(DEV + 'kernel.js');
  const V = await import(DEV + 'vec.js');
  const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
  const throws = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };

  const extruded = (name, draw, depth) => {
    const part = P.newPart(name), sk = S.newSketch();
    draw(sk);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', depth });
    return part;
  };
  const roller = (r, name = 'Roller') => extruded(name, (sk) => S.addCircle(sk, [0, 0], r), 30);
  const plate = () => extruded('Plate', (sk) => S.addRect(sk, [-100, -60], [100, 60]), 10);
  const bore = () => extruded('Block', (sk) => { S.addRect(sk, [-40, -40], [40, 40]); S.addCircle(sk, [0, 0], 15); }, 30);
  const ball = (r) => {
    const part = P.newPart('Ball'), sk = S.newSketch();
    const ax = S.addLine(sk, [0, -r], [0, r]);
    S.addArc(sk, [0, 0], [0, -r], [0, r]);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'revolve', { sketch: f.id, axis: ax.id, op: 'add', angle: 360 });
    return part;
  };

  /** An assembly of the parts in order (the first is grounded), each placed somewhere of its own. */
  const make = (parts) => {
    const asm = A.newAssembly('Tangent'), builds = new Map();
    const ids = parts.map((p, i) => {
      const inst = A.insertPart(asm, p, { place: V.matMul(V.translation([150 * i, 40 * i, 25 * i]), V.rotationAbout([0, 0, 0], [1, 2, 3], 37 * i)) });
      builds.set(inst.part, K.regenerate(asm.parts[inst.part].part, M));
      return inst.id;
    });
    return { asm, builds, ids };
  };
  const buildOf = (x, id) => x.builds.get(x.asm.instances.find((i) => i.id === id).part);
  /** The end on the face the test means: 'round' = the cylinder or sphere face, 'top' = the flat face looking up (+Y). */
  const end = (x, id, what) => {
    const b = buildOf(x, id);
    if (what === 'top') { const f = b.faces.find((q) => q.type === 'plane' && q.n[1] > 0.999); return { inst: id, plane: { kind: 'face', feature: f.name.split('.')[0], face: 'end' } }; }
    const f = b.faces.find((q) => q.type === 'cylinder' || q.type === 'sphere');
    const at = f.type === 'sphere' ? [f.surf.c[0] + f.surf.r, f.surf.c[1], f.surf.c[2]] : [f.axis.o[0] + f.r, 15, f.axis.o[2]];
    return { inst: id, plane: { kind: 'round', name: f.name, at } };
  };
  const place = (x) => A.placeAll(x.asm, x.builds);
  const join = (x, a, b, opt = {}) => { const w = place(x).world; return A.addJoint(x.asm, 'tangent', a, b, A.tangentStart(x.asm, x.builds, w, a, b, opt)); };
  const solved = (x) => { const r = place(x); const bad = r.problems.filter((p) => !p.free); if (bad.length) throw new Error(bad[0].message); return r.world; };
  /** A placed cylinder's axis: a point (the middle) and its direction. */
  const axis = (W) => ({ o: V.applyMat(W, [0, 15, 0]), d: V.norm(V.applyDir(W, [0, 1, 0])) });
  const centre = (W) => V.applyMat(W, [0, 0, 0]);
  const fromLine = (p, l) => { const w = V.sub(p, l.o); return V.len(V.sub(w, V.mul(l.d, V.dot(w, l.d)))); };
  const sweep = (x, j, keys, each) => {
    let worst = 0, n = 0;
    for (let s = 0; s < 40; s++) {
      for (const [i, k] of keys.entries()) j[k] = A.VALUE_UNIT[k] === 'deg' ? ((s * (47 + 23 * i)) % 360) - 180 : ((s * (13 + 7 * i)) % 80) - 40;
      if (keys.includes('rise')) j.rise = ((s * 37) % 160) - 80;
      worst = Math.max(worst, Math.abs(each(solved(x)))); n++;
    }
    return { worst, n };
  };
  const contact = (x) => A.interference(x.asm, x.builds, solved(x), M, { touch: true });

  section('joints: Tangent (MW.82, asm-tangent.js)');
  {
    // cylinder on the flat face
    const x = make([plate(), roller(10)]);
    const [p, r] = x.ids, W0 = place(x).world.get(r);
    const j = join(x, end(x, r, 'round'), end(x, p, 'top'));
    ok(j.pair === 'cp' && A.dofOf(j).join() === 'dx,dy,roll' && A.setupOf(j).join() === 'swing' && j.name === 'Tangent1', 'a roller on a plate: values dx, dy, roll; the axis direction set once');
    let W = solved(x).get(r), a = axis(W);
    ok(near(a.o[1], 20) && near(a.d[1], 0), 'made: the axis lies in the plate\'s direction, one radius above its top face');
    const c0 = axis(W0).o;
    ok(near(a.o[0], c0[0]) && near(a.o[2], c0[2]), 'it came the shortest way: the middle of the axis stayed over the same spot of the plate');
    let s = sweep(x, j, ['dx', 'dy', 'roll', 'swing'], (w) => { const l = axis(w.get(r)); return Math.max(Math.abs(l.o[1] - 20), Math.abs(l.d[1])); });
    ok(s.worst < 1e-9, `cylinder on plane: zero distance over ${s.n} values of dx, dy, roll, swing (worst ${s.worst.toExponential(1)} mm)`);
    j.dx = 25; const xa = axis(solved(x).get(r)).o[0]; j.dx = 26; const xb = axis(solved(x).get(r)).o[0];
    ok(near(Math.abs(xb - xa), 1), 'a slide value moves the roller by exactly that much');
    const q = solved(x).get(r); j.roll += 90; const q2 = solved(x).get(r);
    ok(near(V.dot(V.norm(V.applyDir(q, [1, 0, 0])), V.norm(V.applyDir(q2, [1, 0, 0]))), 0) && near(V.len(V.sub(axis(q).o, axis(q2).o)), 0), 'roll turns the roller about its own axis, which stays where it is');
    const t1 = contact(x);
    ok(t1.length === 1 && t1[0].kind === 'touch', 'interference reports the pair as touching, at any roll (' + JSON.stringify(t1.map((c) => c.kind)) + ')');
    ok(A.interference(x.asm, x.builds, solved(x), M).length === 0, 'and the check without touching pairs reports nothing');
    // nearest is a fixed point: asking again from the placed pose gives the same place
    const again = A.tangentStart(x.asm, x.builds, solved(x), j.a, j.b);
    const keep = solved(x).get(r); Object.assign(j, again);
    ok(solved(x).get(r).every((v, i) => near(v, keep[i], 1e-7)), 'the nearest values read back from a placed part put it where it is');
    // radius change: the joint follows
    x.asm.parts[x.asm.instances[1].part].part = roller(17);
    x.builds.set(x.asm.instances[1].part, K.regenerate(x.asm.parts[x.asm.instances[1].part].part, M));
    ok(near(axis(solved(x).get(r)).o[1], 27), 'the roller\'s diameter changed to 34: its axis is 17 above the plate, still touching');
    const moved = A.placeAll(x.asm, x.builds, { prev: place(x) });
    j.dx += 3;
    const inc = A.placeAll(x.asm, x.builds, { prev: moved });
    ok(inc.moved === 1 && near(axis(inc.world.get(r)).o[1], 27), 'a changed value re-places only the roller (the quick placer), still touching');
    // file
    const json = A.toJSON(x.asm), back = A.readAssembly(json);
    const bj = back.joints[0];
    ok(JSON.parse(json).version === 30 && bj.type === 'tangent' && bj.pair === 'cp' && ['dx', 'dy', 'roll', 'swing'].every((k) => (bj[k] || 0) === (j[k] || 0)) && bj.a.plane.kind === 'round', 'saved and read back: version 30, the pair, the values and the round face');
    const bad = JSON.parse(json); bad.joints[0].a.plane = { kind: 'round', name: '<x>', at: [0, 0, 0] };
    ok(!!throws(() => A.readAssembly(bad)), 'a damaged round face is refused');
    const none = make([plate(), roller(10)]);
    A.addJoint(none.asm, 'planar', end(none, none.ids[0], 'top'), end(none, none.ids[0], 'top') && { inst: none.ids[1], plane: end(none, none.ids[1], 'top').plane });
    ok(A.fileVersion(none.asm) === 3 && A.fileVersion(make([plate()]).asm) === 2, 'an assembly with no tangent joint is written as before (version 3 or 2)');
  }
  {
    // ball on the plate
    const x = make([plate(), ball(12)]);
    const [p, b] = x.ids;
    const j = join(x, end(x, b, 'round'), end(x, p, 'top'));
    ok(j.pair === 'sp' && A.dofOf(j).join() === 'dx,dy,angle,tiltX,tiltY' && near(centre(solved(x).get(b))[1], 22), 'a ball on the plate: centre one radius above; slides and turns every way');
    const s = sweep(x, j, ['dx', 'dy', 'angle', 'tiltX', 'tiltY'], (w) => centre(w.get(b))[1] - 22);
    ok(s.worst < 1e-9, `sphere on plane: zero distance over ${s.n} values (worst ${s.worst.toExponential(1)} mm)`);
    const t1 = contact(x);
    ok(t1.length === 1 && t1[0].kind === 'touch', 'interference: ball and plate touch');
    // values read back from any orientation give that orientation
    Object.assign(j, { angle: 123, tiltX: -71, tiltY: 40 });
    const W = solved(x).get(b);
    Object.assign(j, { angle: 0, tiltX: 0, tiltY: 0 }, A.tangentStart(x.asm, x.builds, new Map([...solved(x), [b, W]]), j.a, j.b));
    ok(solved(x).get(b).every((v, i) => near(v, W[i], 1e-6)), 'the three turns are read back from a placed ball');
  }
  {
    // cylinder on cylinder, outside and inside
    const x = make([plate(), roller(10), roller(6, 'Small')]);
    const [p, r1, r2] = x.ids;
    Object.assign(join(x, end(x, r1, 'round'), end(x, p, 'top')), { dx: 0, dy: 0 });   // over the plate
    const j = join(x, end(x, r2, 'round'), end(x, r1, 'round'));
    const between = (w) => { const a = axis(w.get(r1)), b = axis(w.get(r2)); return [fromLine(b.o, a), Math.abs(V.dot(a.d, b.d))]; };
    ok(j.pair === 'cc' && near(between(solved(x))[0], 16) && near(between(solved(x))[1], 1), 'a second roller on the first: axes parallel, 10 + 6 apart');
    const s = sweep(x, j, ['around', 'along', 'roll'], (w) => { const [d, par] = between(w); return Math.max(Math.abs(d - 16), Math.abs(par - 1)); });
    ok(s.worst < 1e-9, `cylinder on cylinder: zero distance and parallel over ${s.n} values (worst ${s.worst.toExponential(1)})`);
    Object.assign(j, { around: 0, along: 0 });
    const p0 = axis(solved(x).get(r2)).o; j.around = 90; const p1 = axis(solved(x).get(r2)).o, a1 = axis(solved(x).get(r1));
    const u = V.sub(p0, a1.o), v = V.sub(p1, a1.o);
    ok(near(V.dot(u, v), 0, 1e-6) && near(V.len(v), 16), 'around 90° takes it a quarter way round the first roller');
    Object.assign(j, { around: 0, along: 0 });
    const t1 = contact(x);
    ok(t1.length === 2 && t1.every((c) => c.kind === 'touch'), 'interference: both tangent pairs touch (' + t1.map((c) => c.kind) + ')');
    ok(/smaller/.test(throws(() => A.tangentStart(x.asm, x.builds, solved(x), end(x, r1, 'round'), end(x, r2, 'round'), { inside: true }))), 'inside refused when the inner part is not smaller');
    // loop: the small roller also tangent to the plate would close one
    ok(/loop/.test(throws(() => join(x, end(x, r2, 'round'), end(x, p, 'top')))) && x.asm.joints.length === 2, 'a tangent joint that closes a loop is refused, and nothing is added');
    ok(/loop/.test(throws(() => A.addJoint(x.asm, 'rigid', end(x, p, 'top'), { inst: r2, plane: end(x, r2, 'top').plane }))) && x.asm.joints.length === 2, 'so is another joint that would close a loop over a tangent one');
    x.asm.joints.push({ id: 'j999', name: 'Forced', type: 'rigid', a: end(x, p, 'top'), b: { inst: r2, plane: end(x, r2, 'top').plane }, angle: 0, offset: 0 });
    const r = place(x);
    ok(r.problems.filter((q) => /loop/.test(q.message)).length === 2 && !r.loops?.joints.has(j.id), 'a file holding such a loop still opens: the tangent joints are left out and said');
  }
  {
    // a pin in a bore
    const x = make([bore(), roller(6, 'Pin'), roller(20, 'Fat')]);
    const [bk, pin, fat] = x.ids;
    const j = join(x, end(x, pin, 'round'), end(x, bk, 'round'), { inside: true });
    const hole = { o: [0, 15, 0], d: [0, 1, 0] };
    const s = sweep(x, j, ['around', 'along', 'roll'], (w) => fromLine(axis(w.get(pin)).o, hole) - 9);
    ok(j.inside === true && s.worst < 1e-9, `a pin in a larger bore, inside: axis 15 − 6 from the bore's over ${s.n} values`);
    j.along = 0;
    const t1 = contact(x).filter((c) => [c.a, c.b].includes(pin) && [c.a, c.b].includes(bk));
    ok(t1.length === 1 && t1[0].kind === 'touch', 'the faceted bore and pin are reported as touching, not clashing (' + t1.map((c) => c.kind) + ')');
    j.along = 0;
    ok(/smaller/.test(throws(() => A.tangentStart(x.asm, x.builds, solved(x), end(x, fat, 'round'), end(x, bk, 'round'), { inside: true }))), 'a pin larger than the bore is refused in words');
    ok(A.readAssembly(A.toJSON(x.asm)).joints[0].inside === true, 'Inside is saved');
    j.around = 0;
    const prev = place(x); delete j.inside;
    const out = A.placeAll(x.asm, x.builds, { prev });
    ok(near(fromLine(axis(out.world.get(pin)).o, hole), 21), 'Inside unticked: the quick placer reads the surfaces again (axes 15 + 6 apart)');
  }
  {
    // ball on cylinder, ball on ball
    const x = make([roller(10), ball(5), ball(8)]);
    const [c, b1, b2] = x.ids;
    const sc = join(x, end(x, b1, 'round'), end(x, c, 'round'));
    const ss = join(x, end(x, b2, 'round'), end(x, b1, 'round'));
    const post = { o: [0, 15, 0], d: [0, 1, 0] };
    const s1 = sweep(x, sc, ['around', 'along', 'angle', 'tiltX', 'tiltY'], (w) => fromLine(centre(w.get(b1)), post) - 15);
    ok(sc.pair === 'sc' && s1.worst < 1e-9, `sphere on cylinder: zero distance over ${s1.n} values (worst ${s1.worst.toExponential(1)})`);
    const s2 = sweep(x, ss, ['around', 'rise', 'angle', 'tiltX', 'tiltY'], (w) => V.len(V.sub(centre(w.get(b1)), centre(w.get(b2)))) - 13);
    ok(ss.pair === 'ss' && s2.worst < 1e-9, `sphere on sphere: centres 5 + 8 apart over ${s2.n} values (worst ${s2.worst.toExponential(1)})`);
    const y = make([roller(10), ball(5)]);
    ok(/ball/i.test(throws(() => join(y, end(y, y.ids[0], 'round'), end(y, y.ids[1], 'round')))), 'a roller on a ball: pick the ball first, said');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup?.();
  let pass = 0, fail = 0;
  await runTangentTests({ M, section: (s) => console.log(s), ok: (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } } });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
