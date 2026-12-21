#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-measure.mjs — 0.16 MW.1133: assemblyMeasure (look-tools.js): measuring between things of two placed parts, in assembly coordinates.
 *   Two 10 mm blocks 10 mm apart; the second turned 30 degrees about the upright axis; a mirrored copy; refusals.
 *   node tools/partcraft-test/test-asm-measure.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol = 1e-4) => Math.abs(a - b) <= tol;
const nearV = (p, q, tol = 1e-4) => p.every((v, k) => near(v, q[k], tol));

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const F = await import(path.join(HERE, 'fixtures.mjs'));
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js'), V = await import(DEV + 'vec.js');
const C = await import(DEV + 'asm-clearance.js'), L = await import(DEV + 'look-tools.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const block = (name, w, d, h) => { const p = P.newPart(name), s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(w, d).sk }); P.addFeature(p, 'extrude', { sketch: s.id, depth: h }); return p; };
const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, v]) => [pid, K.regenerate(v.part, M)]));
const asm = A.newAssembly('Two');
const i1 = A.insertPart(asm, block('Base', 10, 10, 10));
const i2 = A.insertPart(asm, null, { pid: i1.part, place: V.translation([20, 0, 0]) });
i1.name = 'Base';
i2.name = 'Lid';
const builds = buildsOf(asm);
let world = A.placeAll(asm, builds).world;
const meas = (a, b, w = world) => L.assemblyMeasure(asm, builds, w, a, b);
const fail1 = (a, b, re, label) => { try { meas(a, b); ok(false, label + ' (no refusal)'); } catch (e) { ok(re.test(e.message), label + ': ' + e.message.slice(0, 110)); } };
const reg = builds.get(i1.part);
console.log('face names:', reg.faces.map((f, i) => i + ':' + f.name + ' n=' + (f.n || []).map((v) => +v.toFixed(2))).join(' | '));
const face = (nx) => { const f = reg.faces.find((x) => x.type === 'plane' && x.n && Math.abs(x.n[0] - nx) < 1e-6 && Math.abs(x.n[1]) < 1e-6 && Math.abs(x.n[2]) < 1e-6); return f?.name; };
const fPlus = face(1), fMinus = face(-1);
ok(fPlus && fMinus, 'the block has faces named for its +X and −X sides (' + fPlus + ', ' + fMinus + ')');
const cx = reg.mesh.positions.reduce((m, v, k) => (k % 3 === 0 ? Math.max(m, v) : m), -1e9), cn = reg.mesh.positions.reduce((m, v, k) => (k % 3 === 0 ? Math.min(m, v) : m), 1e9);
const wid = cx - cn;
console.log('block x extent', cn, cx);

console.log('\n== facing faces');
// Base spans cn..cx; Lid spans cn+20..cx+20: gap = 20 - wid
const gap0 = 20 - wid;
let r = meas({ part: 'Base', thing: fPlus }, { part: 'Lid', thing: fMinus });
ok(near(r.between.distance, gap0) && near(r.between.planeGap, gap0) && near(r.between.angle, 180, 1e-3), 'distance and plane gap ' + gap0 + ', angle 180 (' + r.between.distance + ', ' + r.between.planeGap + ', ' + r.between.angle + ')');
ok(r.a.part.name === 'Base' && r.b.part.id === i2.id && !r.a.part.hidden, 'each side carries its part id and name');
ok(near(r.between.closest[0][0], cx) && near(r.between.closest[1][0], cn + 20), 'closest points in assembly coordinates (x ' + r.between.closest[0][0] + ', ' + r.between.closest[1][0] + ')');
ok(r.b.box && near(r.b.box.min[0], cn + 20), 'the box of b is where the part stands (min x ' + r.b.box?.min[0] + ')');
ok(near(meas({ part: i1.id, thing: fPlus }, { part: i2.id, thing: fMinus }).between.distance, gap0), 'by id gives the same');

console.log('\n== moved 5 mm farther');
const w5 = new Map(world); w5.set(i2.id, V.translation([25, 0, 0]));
ok(near(meas({ part: 'Base', thing: fPlus }, { part: 'Lid', thing: fMinus }, w5).between.distance, gap0 + 5), 'distance grows by 5 (' + meas({ part: 'Base', thing: fPlus }, { part: 'Lid', thing: fMinus }, w5).between.distance + ')');

console.log('\n== turned 30 degrees about the upright axis');
const R30 = V.rotationAbout([0, 0, 0], [0, 1, 0], 30); R30[12] = 20;
const w30 = new Map(world); w30.set(i2.id, R30);
r = meas({ part: 'Base', thing: fPlus }, { part: 'Lid', thing: fMinus }, w30);
ok(near(r.between.angle, 150, 1e-3) && r.between.planeGap === undefined, 'angle 150 between the outward normals, no planeGap when not parallel (' + r.between.angle + ', ' + r.between.planeGap + ')');
r = meas({ part: 'Base', thing: fPlus }, { part: 'Lid', thing: fPlus }, w30);
ok(near(r.between.angle, 30, 1e-3), 'same-side faces: 30 degrees (' + r.between.angle + ')');
ok(near(r.b.normal[0], Math.cos(Math.PI / 6), 1e-4), 'b normal is carried by the rotation (' + r.b.normal + ')');

console.log('\n== whole part to whole part equals the Clearance figure');
const cp = C.closestPoints(builds.get(i1.part), world.get(i1.id), builds.get(i2.part), world.get(i2.id), 0);
r = meas({ part: 'Base' }, { part: 'Lid' });
ok(near(r.between.distance, cp.distance) && nearV(r.between.closest[0], cp.pointA) && nearV(r.between.closest[1], cp.pointB), 'distance ' + r.between.distance + ' and points as closestPoints');
r = meas({ part: 'Base' }, { part: 'Lid' }, w30);
const cp30 = C.closestPoints(builds.get(i1.part), world.get(i1.id), builds.get(i2.part), R30, 0);
ok(near(r.between.distance, cp30.distance), 'turned: ' + r.between.distance + ' = ' + cp30.distance);
r = meas({ part: 'Base', thing: fPlus }, { part: 'Lid' });
ok(near(r.between.distance, gap0), 'a face to a whole part: ' + r.between.distance);

console.log('\n== points');
r = meas([cx, 0, 0], { part: 'Lid', thing: fMinus });
ok(near(r.between.distance, gap0), 'a point in assembly coordinates to a face: ' + r.between.distance);
r = meas({ part: 'Lid', thing: [0, 0, 0] }, [0, 0, 0]);
ok(near(r.between.distance, 20), 'a point in the part\'s own coordinates is carried to where it stands: 20 (' + r.between.distance + ')');
r = meas({ part: 'Lid', thing: [0, 0, 0] });
ok(nearV(r.a.point, [20, 0, 0]), 'one point alone: ' + r.a.point);

console.log('\n== a mirrored copy');
const wm = new Map(world); wm.set(i2.id, [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 40, 0, 0, 1]);
r = meas({ part: 'Base', thing: fPlus }, { part: 'Lid', thing: fPlus }, wm);
ok(near(r.b.normal[0], -1, 1e-6) && near(r.between.angle, 180, 1e-3), 'mirrored: its +X face now looks to −X (normal ' + r.b.normal + ', angle ' + r.between.angle + ')');
ok(near(r.between.distance, 40 - 2 * cx), 'mirrored distance ' + r.between.distance + ' = ' + (40 - 2 * cx));

console.log('\n== hidden');
i2.hidden = true;
r = meas({ part: 'Base' }, { part: 'Lid' });
ok(r.b.part.hidden === true && /hidden/.test(r.notes?.join(' ') || '') && near(r.between.distance, gap0), 'a hidden part is measured and the answer says so');
delete i2.hidden;

console.log('\n== refusals');
const i3 = A.insertPart(asm, null, { pid: i1.part, place: V.translation([0, 30, 0]) });
i3.name = 'Lid';
fail1({ part: 'Lid', thing: fMinus }, { part: 'Base' }, /give the id: /, 'a shared name');
i3.name = 'Third';
fail1({ part: 'Nope' }, { part: 'Base' }, /no part "Nope"/, 'no such part');
fail1({ part: 'Base', thing: 'zz.nothing' }, { part: 'Lid' }, /no such face[\s\S]*faces_list/, 'a face name the part does not have');
fail1({ part: 'Base' }, { part: 'Base' }, /same part/, 'the same part twice');
fail1({ thing: 'x' }, undefined, /A side is/, 'a side without a part');
fail1([1, 2], undefined, /\[x, y, z\]/, 'a short point');
try { L.assemblyMeasure(asm, builds, null, { part: 'Base' }); ok(false, 'no world'); } catch (e) { ok(/still being built/.test(e.message), 'a placement not ready waits'); }

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
