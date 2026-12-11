#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-clearance.mjs — 0.14 MW.174: the Clearance check (asm-clearance.js), its file fields, the CSV of clearance and clash
 * results and the motion study's steps under the smallest allowed gap.
 *   Known gaps: boxes 0.2 and 2 mm apart; a Ø9.6 pin centred in a Ø10 hole (0.2 mm all round, to the mesh tolerance).
 *   node tools/partcraft-test/test-asm-clearance.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol = 1e-5) => Math.abs(a - b) <= tol;

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const F = await import(path.join(HERE, 'fixtures.mjs'));
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), A = await import(DEV + 'assembly.js'), V = await import(DEV + 'vec.js');
const C = await import(DEV + 'asm-clearance.js'), MO = await import(DEV + 'motion.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const block = (name, w, d, h) => { const p = P.newPart(name), s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(w, d).sk }); P.addFeature(p, 'extrude', { sketch: s.id, depth: h }); return p; };
const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, v]) => [pid, K.regenerate(v.part, M)]));
const run = (asm, opts) => { const builds = buildsOf(asm), world = A.placeAll(asm, builds).world; return { builds, world, r: C.checkClearance(asm, builds, world, M, opts) }; };

console.log('\n== boxes 0.2 and 2 mm apart');
const asm = A.newAssembly('Gaps');
const i1 = A.insertPart(asm, block('Cube', 10, 10, 10));
const i2 = A.insertPart(asm, null, { pid: i1.part, place: V.translation([10.2, 0, 0]) });
const i3 = A.insertPart(asm, null, { pid: i1.part, place: V.translation([-12, 0, 0]) });
const name = (id) => asm.instances.find((i) => i.id === id).name;
const plain = A.toJSON(asm);
let x = run(asm, { gap: 0.5 });
ok(x.r.rows.length === 1 && near(x.r.rows[0].distance, 0.2) && x.r.checked === 3 && !x.r.touching.length, 'gap 0.5: one pair at 0.2 mm of 3 checked (' + x.r.rows[0]?.distance + ')');
const row = x.r.rows[0];
ok(near(Math.hypot(...[0, 1, 2].map((k) => row.pointA[k] - row.pointB[k])), 0.2) && near(row.pointA[0], 10) && near(row.pointB[0], 10.2), 'the two closest points are 0.2 apart, one on each face (x 10 and 10.2)');
x = run(asm, { gap: 3 });
ok(x.r.rows.length === 2 && near(x.r.rows[0].distance, 0.2) && near(x.r.rows[1].distance, 2), 'gap 3: two pairs, tightest first (0.2, 2)');
ok(JSON.stringify(x.r) === JSON.stringify(run(asm, { gap: 3, boxCheck: false }).r), 'the box pre-check gives the same list as measuring every pair');
x = run(asm, { pairs: [{ a: i2.id, b: i3.id, gap: 20 }] });
ok(x.r.checked === 1 && x.r.rows.length === 1 && near(x.r.rows[0].distance, 12.2), 'chosen pair: only it is measured, against its own gap (12.2 < 20)');
ok(run(asm, { gap: 0.2 }).r.rows.length === 0, 'a gap equal to the distance does not list the pair (closer than, not equal)');

console.log('\n== overlap and touching are Clash’s');
A.moveInstance(asm, i3.id, V.translation([-9, 0, 0]));
x = run(asm, { gap: 3 });
ok(x.r.touching.length === 1 && x.r.touching[0].kind === 'overlap' && x.r.rows.length === 1, 'an overlapping pair is named apart and not listed as a gap');
A.setPairHidden(asm, i1.id, i2.id, true);
let v = C.viewClearance(asm, x.r);
ok(v.rows.length === 0 && v.touching.length === 1 && v.hidden === 1, 'Hide this pair hides the clearance row and counts it');
A.setPairHidden(asm, i1.id, i2.id, false);
A.setKindHidden(asm, 'overlap', true);
v = C.viewClearance(asm, x.r);
ok(v.rows.length === 1 && v.touching.length === 0 && v.hidden === 1, 'a hidden Clash kind leaves the touch-or-overlap line');
A.setKindHidden(asm, 'overlap', false);

console.log('\n== CSV');
let t = x.r.touching;
const at = C.clashPoints(asm, x.builds, x.world, M, t);
ok(near(at[0].at[0], 0.5, 1e-4), 'a clash point is the middle of the shared volume (x 0.5: ' + at[0].at[0] + ')');
const csv = C.csvText([{ a: i1.id, b: i2.id, kind: 'clearance', value: 0.2, at: [10, -5.5, 0] }, ...at.map((c) => ({ a: c.a, b: c.b, kind: c.kind, value: c.volume, at: c.at }))], (id) => (id === i2.id ? 'Lid, "top"' : name(id)));
const lines = csv.slice(1).split('\r\n');
ok(csv[0] === '﻿' && lines[0] === 'Part A,Part B,Kind,Shared volume (mm³) or distance (mm),x (mm),y (mm),z (mm)', 'heading row');
ok(lines[1] === name(i1.id) + ',"Lid, ""top""",Clearance,0.2,10,-5.5,0', 'names quoted, point as the decimal mark, a minus sign stays a number: ' + lines[1]);
ok(/^[^,]+,[^,]+,Overlap,100(\.0000\d*)?,/.test(lines[2]), 'a clash line: kind and shared volume 100 mm³: ' + lines[2]);

console.log('\n== touching');
A.moveInstance(asm, i3.id, V.translation([-10, 0, 0]));
x = run(asm, { gap: 3 });
ok(x.r.touching.length === 1 && x.r.touching[0].kind === 'touch' && x.r.rows.length === 1, 'touching faces are not a gap');
ok(near(C.clashPoints(asm, x.builds, x.world, M, x.r.touching)[0].at[0], 0, 1e-4), 'a touch point lies on the shared face');

console.log('\n== pin in a hole');
const plate = P.newPart('Plate');
const hk = F.blockSketch(30, 30).sk; S.addCircle(hk, [15, 15], 5);
const hs = P.addFeature(plate, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: hk });
P.addFeature(plate, 'extrude', { sketch: hs.id, depth: 10 });
const pin = P.newPart('Pin');
const pk = S.newSketch(); S.addCircle(pk, [15, 15], 4.8);
const ps = P.addFeature(pin, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: pk });
P.addFeature(pin, 'extrude', { sketch: ps.id, depth: 10 });
const hinge = A.newAssembly('Hinge');
A.insertPart(hinge, plate); A.insertPart(hinge, pin);
x = run(hinge, { gap: 0.5 });
ok(x.r.rows.length === 1 && near(x.r.rows[0].distance, 0.2, 0.02), 'pin Ø9.6 in hole Ø10: ' + x.r.rows[0]?.distance + ' mm (0.2 to the mesh tolerance)');
ok(near(Math.hypot(...[0, 1, 2].map((k) => x.r.rows[0].pointA[k] - x.r.rows[0].pointB[k])), x.r.rows[0].distance, 1e-5), 'its closest points are that far apart');

console.log('\n== the file');
const once = A.toJSON(A.readAssembly(plain));
ok(!plain.includes('"clearance"') && !once.includes('"clearance"') && A.toJSON(A.readAssembly(once)) === once && JSON.parse(once).version === 2, 'an assembly without the settings gets no new field and no new version');
const f = A.readAssembly(plain);
ok(!C.setGap(f, 0.3) && !C.setGap(f, -1) && !f.clearance, 'the default gap and a bad gap change nothing');
C.setGap(f, 0.5);
ok(JSON.parse(A.toJSON(f)).version === 2 && A.readAssembly(A.toJSON(f)).clearance.gap === 0.5, 'a gap alone is saved without a new file version');
C.setPair(f, i1.id, i2.id, 5);
const back = A.readAssembly(A.toJSON(f));
ok(JSON.parse(A.toJSON(f)).version === 11 && back.clearance.pairs.length === 1 && back.clearance.pairs[0].gap === 5, 'chosen pairs round-trip; the file is version 11');
ok(!C.setPair(f, i2.id, i1.id, 5) && C.setPair(f, i2.id, i1.id, 4) && f.clearance.pairs.length === 1, 'the same two parts are one pair; adding again changes its gap');
const bad = C.readClearance({ gap: 'x', pairs: [{ a: 'zz', b: i1.id, gap: 1 }, { a: i1.id, b: i1.id, gap: 1 }, { a: i1.id, b: i2.id, gap: 1e9 }, null] }, [i1.id, i2.id]);
ok(bad === null, 'hostile settings are dropped');
A.removeInstance(f, i2.id);
ok(!f.clearance.pairs.length && f.clearance.gap === 0.5, 'removing a part removes its chosen pairs');

console.log('\n== the motion study’s smallest allowed gap');
const sl = A.newAssembly('Slide');
const base = A.insertPart(sl, block('Base', 10, 10, 10));
const car = A.insertPart(sl, null, { pid: base.part, place: V.translation([20, 0, 0]) });
const builds = buildsOf(sl);
const right = builds.get(base.part).faces.find((q) => q.type === 'plane' && q.n[0] > 0.9), left = builds.get(base.part).faces.find((q) => q.type === 'plane' && q.n[0] < -0.9);
const { refForName } = await import(DEV + 'brep.js');
const end = (inst, face) => ({ inst, plane: face.name ? refForName(face.name) : { kind: 'fixed', o: face.o, n: face.n } });
const j = A.addJoint(sl, 'slider', end(base.id, right), end(car.id, left), { offset: 2 });
const study = MO.motionStudy(sl, builds, M, { joint: j.id, key: 'offset', from: 2, to: 0.2, steps: 3, clearance: { limit: 0.5 } });
const under = MO.gapBreaches(study);
ok(study.summary.gapFlags === 1 && under.length === 1 && under[0].k === 3 && near(under[0].gap, 0.2, 1e-4) && near(under[0].value, 0.2), 'a travel closing to 0.2 mm: one step listed with its pair, gap and joint value ' + JSON.stringify(under));
const svg = MO.plotSvg(MO.series(study, 'clearance'), { limit: 0.5 });
ok((svg.match(/data-under/g) || []).length === 1 && svg.includes('data-limit'), 'the clearance plot draws the limit and marks the step under it');
ok(MO.gapBreaches(MO.motionStudy(sl, builds, M, { joint: j.id, key: 'offset', from: 2, to: 0.2, steps: 3, clearance: {} })).length === 0 && !MO.plotSvg(MO.series(study, 'clearance')).includes('data-limit'), 'no limit: nothing marked');

console.log('\n== the assistant\u2019s tool (the same shape as the clash one)');
const LK = await import(DEV + 'look-tools.js');
const hb = buildsOf(hinge), res = LK.assemblyClearance(hinge, hb, A.placeAll(hinge, hb).world, M, { gap: 0.5 });
ok(res.total.pairs === 1 && res.total.touching === 0 && res.pairs[0].a.name && res.pairs[0].pointA.length === 3 && res.hiddenByFilters === 0 && res.gap === 0.5, 'assembly_clearance answers the pair with names, distance and points');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
