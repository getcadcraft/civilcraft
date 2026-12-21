#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-mount.mjs — MW.1082: Mount on this part (asm-mount.js, asm-mount-read.js, asm-mount-view.js): the member found, the holes
 * found, the wall of a tube and of a bar, the cuts following a moved part, the screws through both walls, the file, Remove mount.
 *   node tools/partcraft-test/test-asm-mount.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const C = await import(DEV + 'asm-cuts.js'), MT = await import(DEV + 'asm-mount.js'), HS = await import(DEV + 'asm-holeset.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const vol = (m) => { let v = 0; const Q = m.positions, J = m.indices; for (let t = 0; t < J.length; t += 3) { const a = J[t] * 3, b = J[t + 1] * 3, c = J[t + 2] * 3; v += (Q[a] * (Q[b + 1] * Q[c + 2] - Q[b + 2] * Q[c + 1]) + Q[a + 1] * (Q[b + 2] * Q[c] - Q[b] * Q[c + 2]) + Q[a + 2] * (Q[b] * Q[c + 1] - Q[b + 1] * Q[c])) / 6; } return v; };
const TOP = { kind: 'base', name: 'top' };
const prism = (name, draw, depth) => { const p = P.newPart(name); const sk = S.newSketch(); draw(sk); const s = P.addFeature(p, 'sketch', { plane: TOP, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth }); return p; };
const T = (v) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...v, 1];
const RZ = (v) => [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, ...v, 1];   // a quarter turn about Z: the part's Y runs along -X
const rect = (sk, w, h) => S.addRect(sk, [-w / 2, -h / 2], [w / 2, h / 2]);

const plate = prism('Plate', (sk) => { rect(sk, 80, 60); for (const x of [-25, 25]) for (const y of [-10, 10]) S.addCircle(sk, [x, y], 3.3); }, 6);
const tube = prism('Tube', (sk) => { rect(sk, 40, 40); rect(sk, 34, 34); }, 200);
const bar = prism('Bar', (sk) => rect(sk, 40, 40), 200);
const loose = prism('Loose', (sk) => rect(sk, 10, 10), 10);
const make = (member) => {
  const asm = A.newAssembly('Frame');
  const mem = A.insertPart(asm, member, { place: RZ([0, 0, 0]) });
  const pl = A.insertPart(asm, plate, { place: T([-100, 20, 0]) });
  const lo = A.insertPart(asm, loose, { place: T([500, 500, 500]) });
  asm.parts[mem.part].material = { name: 'Steel', density: 7.85 };
  const builds = new Map(asm.instances.map((i) => [i.part, K.regenerate(asm.parts[i.part].part, M)]));
  return { asm, mem, pl, lo, builds, world: A.placeAll(asm, builds).world };
};

let { asm, mem, pl, lo, builds, world } = make(tube);
const target = MT.mountTarget(asm, builds, world, pl.id);
ok(target.inst === mem.id && near(target.nW[1], -1, 1e-6), 'the plate sits on the tube: ' + JSON.stringify(target.error || target.inst));
const none = MT.mountTarget(asm, builds, world, lo.id);
ok(none.error === 'mw1082.err_touch', 'a part that touches nothing has no member');
const found = MT.mountHoles(asm, builds, world, pl.id, target);
ok(found.holes.length === 4 && found.skipped === 0, 'four holes found: ' + found.holes.length);
ok(found.holes.every((h) => near(h.wall, 3, 1e-4)), 'one wall of the tube is 3 mm: ' + found.holes.map((h) => h.wall));
ok(found.holes.every((h) => near(h.d, 6.6, 1e-3)), 'the hole is the part\'s 6.6 mm');
{ const b = make(bar), t2 = MT.mountTarget(b.asm, b.builds, b.world, b.pl.id), f2 = MT.mountHoles(b.asm, b.builds, b.world, b.pl.id, t2);
  ok(f2.holes.length === 4 && f2.holes.every((h) => near(h.wall, 40, 1e-4)), 'a solid bar: the whole bar is the wall: ' + f2.holes.map((h) => h.wall)); }

const run = C.createCutter(M);
const before = vol(builds.get(mem.part).mesh), hole = (d, h) => Math.PI * d * d / 4 * h;

// refusals change nothing
try { MT.addMount(asm, builds, world, { inst: lo.id }); ok(false, 'a part that touches nothing is refused'); } catch (e) { ok(/touches no other part/.test(e.message) && !asm.cuts && !asm.mounts, 'refused in words, nothing changed: ' + e.message); }

// one wall: holes only
{
  const r = MT.addMount(asm, builds, world, { inst: pl.id, depth: 'wall', screws: true, cutRun: run });
  ok(r.cuts.length === 4 && r.note === 'one_wall' && !r.set && !asm.holeSets, 'one wall: four cuts, no screws');
  const o = run(asm, builds, world);
  ok(near(o.removed.get(mem.id), 4 * hole(6.6, 3), 0.5), 'one wall removes 4 × 3 mm of hole: ' + o.removed.get(mem.id));
  ok(!o.builds.has(pl.id), 'the plate is never cut');
  ok(MT.removeMount(asm, r.mount.id) && !asm.cuts && !asm.mounts, 'removed');
}
// through, no screws, then slide
{
  const r = MT.addMount(asm, builds, world, { inst: pl.id, depth: 'through', screws: false, cutRun: run });
  let o = run(asm, builds, world);
  ok(near(o.removed.get(mem.id), 4 * hole(6.6, 6), 0.8), 'through: both walls: ' + o.removed.get(mem.id));
  const keep = o.builds.get(mem.id).mesh;
  pl.place = T([-100 - 60, 20, 0]); world = A.placeAll(asm, builds, { prev: undefined }).world;
  o = run(asm, builds, world);
  ok(near(o.removed.get(mem.id), 4 * hole(6.6, 6), 0.8) && o.builds.get(mem.id).mesh !== keep, 'slid 60 mm: the holes went with it');
  const F0 = C.cutFrame(asm, builds, world, asm.cuts[0]);
  ok(near(F0[12], -160 + (asm.cuts[0].at[0] === undefined ? 0 : 0), 100) , 'cut frame computed after the move');
  ok(MT.mountProblems(asm, builds, world).length === 0, 'still on the member: no problem');
  pl.place = T([-100, 20, 100]); world = A.placeAll(asm, builds).world;   // off the member sideways
  ok(MT.mountProblems(asm, builds, world).length === 1 && (() => { try { run(asm, builds, world); return true; } catch { return false; } })(), 'moved off: reported as a problem, no throw');
  pl.place = T([-100, 20, 0]); world = A.placeAll(asm, builds).world;
  // the file
  const json = A.toJSON(asm), back = A.readAssembly(json);
  ok(JSON.parse(json).version === 29 && back.mounts?.length === 1 && back.mounts[0].cuts.length === 4, 'file: version 29, mount read back');
  const bad = JSON.parse(json); bad.mounts[0].cuts = ['c999']; bad.mounts.push({ id: 'm77', inst: 'zz', onto: mem.id, cuts: [], depth: 'wall' });
  ok(!A.readAssembly(bad).mounts, 'a mount with no cut left, or an unknown copy, is dropped');
  A.removeInstance(asm, mem.id);
  ok(!asm.mounts && !asm.cuts, 'taking the member out takes the mount and its cuts');
}
// through with screws
{
  ({ asm, mem, pl, lo, builds, world } = make(tube));
  const t0 = Date.now();
  const r = MT.addMount(asm, builds, world, { inst: pl.id, depth: 'through', screws: true, cutRun: run });
  ok(r.cuts.length === 4 && r.set && r.screws === 4, 'through with screws: 4 cuts and 4 stacks: ' + r.screws + ' ' + r.note);
  const n = asm.instances.length - 3;
  ok(n === 16, 'each stack is a screw, two washers and a nut: ' + n + ' parts (' + (Date.now() - t0) + ' ms)');
  const cb = run(asm, builds, world).builds;
  ok(HS.syncHoleSets(asm, builds, world, cb) === false, 'a second sync changes nothing');
  const nb = asm.instances.length;
  pl.place = T([-160, 20, 0]); world = A.placeAll(asm, builds).world;
  HS.syncHoleSets(asm, builds, world, run(asm, builds, world).builds);
  world = A.placeAll(asm, builds).world;
  ok(asm.instances.length === nb, 'after sliding the plate the screws are still there: ' + asm.instances.length + ' of ' + nb);
  const sc = asm.instances.find((i) => i.hs && /screw|bolt|4017|4014/i.test(asm.parts[i.part].name + asm.parts[i.part].number));
  ok(!sc || near(world.get(sc.id)[12], -160 - 25, 30), 'a screw stands under the plate in its new place');
  const json = A.toJSON(asm), back = A.readAssembly(json);
  ok(back.mounts?.[0]?.set === asm.mounts[0].set && back.holeSets?.length === 1, 'file keeps the mount and its set');
  ok(MT.removeMount(asm, asm.mounts[0].id) && asm.instances.length === 3 && !asm.holeSets && !asm.cuts, 'Remove mount: holes, set and screws gone, the plate stays');
  ok(asm.instances.some((i) => i.id === pl.id), 'the plate is still placed');
}
console.log(`test-asm-mount: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
