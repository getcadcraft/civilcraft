#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mw781-cases.mjs: MW.781, Frame to frame between two parts of an assembly (asm-frames.js, assembly.js). Mesh kernel; every
 * number is worked out in the comment beside it. node tools/partcraft-test/mw781-cases.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runFramePlaceCases({ ok, section, M }) {
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  const K = await import(DEV + 'kernel.js'), F = await import(DEV + 'asm-frames.js'), V = await import(DEV + 'vec.js');
  const box = (name, w, d, h) => {
    const part = P.newPart(name), sk = S.newSketch(); S.addRect(sk, [0, 0], [w, d]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: h });
    return part;
  };
  const builds = new Map();
  const build = (asm) => { for (const [pid, p] of Object.entries(asm.parts)) if (builds.get(pid)?.src !== p.part) { const r = K.regenerate(p.part, M, { checkpoints: false }); r.src = p.part; builds.set(pid, r); } return A.placeAll(asm, builds); };
  const bbox = (asm, r, id) => {
    const i = asm.instances.find((x) => x.id === id), b = builds.get(i.part).stats.bbox, pts = [];
    for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) pts.push(V.applyMat(r.world.get(id), [x, y, z]));
    return [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]))).concat([0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k]))));
  };
  const near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  const say = (a) => a.map((v) => +v.toFixed(4)).join(', ');
  const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
  const topCorner = (pid, at) => { const b = builds.get(pid); return F.cornerRef(b, b.faces.find((f) => f.name.endsWith('.end')), at); };

  section('MW.781: frame to frame between two parts of an assembly');
  const asm = A.newAssembly('Frames');
  const fixed = A.insertPart(asm, box('Base', 100, 50, 20)), mover = A.insertPart(asm, box('Block', 30, 20, 10));
  build(asm);
  // the block's top corner (0,0,10): x +X, y +Y. the base's top corner (100,50,20): x −X, y −Y. A point (u, v, 10+w) of the block
  // goes to (100−u, 50−v, 20+w): u 0…30, v 0…20, w −10…0 → [70,100]×[30,50]×[10,20]
  const from = topCorner(mover.part, [1, 1, 10]), onto = topCorner(fixed.part, [99, 49, 20]);
  const p = F.addPlacement(asm, { inst: mover.id, to: fixed.id, from, onto });
  let r = build(asm);
  ok(near(bbox(asm, r, mover.id), [70, 30, 10, 100, 50, 20]), `corner onto corner (${say(bbox(asm, r, mover.id))}) ${r.problems.map((x) => x.message).join('; ')}`);
  ok(!r.problems.length && near(mover.place, r.world.get(mover.id)), 'no problem, and the place is kept in the part');
  // offset X 2 along the target x (world −X), turn Z 90: (u,v,w) → (2−v, u, w) → (98+v, 50−u, 20+w) → [98,118]×[20,50]×[10,20]
  p.ox = 2; p.rz = 90; r = build(asm);
  ok(near(bbox(asm, r, mover.id), [98, 20, 10, 118, 50, 20]), `offset X 2, turn Z 90 (${say(bbox(asm, r, mover.id))})`);
  p.ox = 0; p.rz = 0; r = build(asm);
  // the base made 120 wide: its corner goes to (120,50,20), the block follows: [90,120]
  const wider = JSON.parse(JSON.stringify(asm.parts[fixed.part].part));
  wider.features[0].sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 100) < 1e-9).forEach((e) => { e.x = 120; });
  asm.parts[fixed.part].part = wider; r = build(asm);
  ok(near(bbox(asm, r, mover.id), [90, 30, 10, 120, 50, 20]), `the base widened to 120: the block follows (${say(bbox(asm, r, mover.id))}) ${r.problems.map((x) => x.message).join('; ')}`);

  ok(!A.freeIds(asm).has(mover.id), 'a held part cannot be dragged');
  ok(throws(() => A.moveInstance(asm, mover.id, V.translation([1, 2, 3])), /frame placement/), 'moving it by hand is refused');
  ok(throws(() => A.addJoint(asm, 'rigid', { inst: fixed.id, plane: { kind: 'base', name: 'front' } }, { inst: mover.id, plane: { kind: 'base', name: 'front' } }), /frame placement/), 'a joint onto it is refused');
  ok(throws(() => F.addPlacement(asm, { inst: mover.id, to: fixed.id, from, onto }), /already/), 'a second placement of the same part is refused');
  ok(throws(() => F.addPlacement(asm, { inst: fixed.id, to: mover.id, from: onto, onto: from }), /grounded/), 'the grounded part does not move');
  const third = A.insertPart(asm, null, { pid: mover.part });
  F.addPlacement(asm, { inst: third.id, to: mover.id, from, onto: from });
  ok(throws(() => { F.removePlacement(asm, p.id); F.addPlacement(asm, { inst: mover.id, to: third.id, from, onto: from }); }, /name each other/), 'two parts that name each other are refused');
  F.addPlacement(asm, { inst: mover.id, to: fixed.id, from, onto });
  r = build(asm);   // `third` was listed before `mover`: what it stands on is still placed first
  ok(near(bbox(asm, r, third.id), bbox(asm, r, mover.id)), 'a chain is applied from the bottom up');

  section('MW.781: the file, a lost pick, a part taken out');
  const text = A.toJSON(asm), back = A.readAssembly(text);
  ok(JSON.parse(text).version === 28 && back.framePlaces.length === 2, 'saved as version 28 with both placements');
  const r2 = build(back);
  ok(near(r2.world.get(mover.id), r.world.get(mover.id)) && near(r2.world.get(third.id), r.world.get(third.id)), 'reopened: the same places');
  const circle = JSON.parse(text); circle.framePlaces.find((x) => x.inst === mover.id).to = third.id;
  ok(throws(() => A.readAssembly(JSON.stringify(circle)), /cannot be read/), 'a file with two placements that name each other is refused');
  const before = [...mover.place];
  const lost = JSON.parse(JSON.stringify(asm.framePlaces.find((x) => x.inst === mover.id).onto));
  asm.framePlaces.find((x) => x.inst === mover.id).onto = { ...lost, x: { faces: ['f9.gone', 'f9.end'], at: [0, 0, 0] } };
  r = build(asm);
  const pr = r.problems.find((x) => x.inst === mover.id && x.framePlace);
  ok(pr && /Base/.test(pr.message) && /Block/.test(pr.message) && near(r.world.get(mover.id), before), `a lost pick is named and the part stays (${pr?.message})`);
  A.removeInstance(asm, fixed.id);
  ok(!asm.framePlaces.some((x) => x.to === fixed.id) && asm.framePlaces.length === 1, 'taking a part out drops the placements onto it');
  const plain = A.newAssembly('P'); A.insertPart(plain, box('One', 1, 1, 1));
  ok(!('framePlaces' in JSON.parse(A.toJSON(plain))) && A.fileVersion(plain) === 2, 'an assembly without a placement is written as before');

  section('MW.781: the other ways to pick');
  const b = builds.get(mover.part), top = b.faces.find((f) => f.name.endsWith('.end'));
  const fe = F.faceEdgeRef(b, top, [3, 0.5, 10]);   // the edge y = 0, its end at x = 0: the same frame as the corner
  const pts = { kind: 'points', origin: F.vertexRef(b, top, [1, 1, 10]), x: F.vertexRef(b, top, [29, 1, 10]), xy: F.vertexRef(b, top, [1, 19, 10]) };
  const { frameOf } = await import(DEV + 'bodies.js');
  const R = F.frameReaders(b), c = frameOf(from, R);
  for (const [name, ref] of [['face and edge', fe], ['three points', pts]]) {
    const fr = frameOf(ref, R);
    ok(near(fr.o, c.o) && near(fr.x, c.x) && near(fr.y, c.y) && near(fr.z, c.z), `${name} gives the corner's frame`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  let pass = 0, fail = 0;
  await runFramePlaceCases({ M, ok: (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } }, section: (s) => console.log(s) });
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
}
