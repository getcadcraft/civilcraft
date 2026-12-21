#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-near.mjs — 0.16 MW.1196: Find nearby for a part of an assembly (asm-near.js): five blocks A, B (50 mm), C (400 mm), E (touching), F (5 m);
 * the numbers equal the Clearance check's for the same pairs; hidden parts are left out; a distance over the limit is refused in words.
 *   node tools/partcraft-test/test-asm-near.mjs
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
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js'), V = await import(DEV + 'vec.js');
const C = await import(DEV + 'asm-clearance.js'), N = await import(DEV + 'asm-near.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const block = (name, w, d, h) => { const p = P.newPart(name), s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(w, d).sk }); P.addFeature(p, 'extrude', { sketch: s.id, depth: h }); return p; };
const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, v]) => [pid, K.regenerate(v.part, M)]));

const asm = A.newAssembly('Near');
const a = A.insertPart(asm, block('Cube', 100, 100, 100));
const mk = (nm, x) => { const i = A.insertPart(asm, null, { pid: a.part, place: V.translation([x, 0, 0]) }); i.name = nm; return i; };
a.name = 'A';
const B = mk('B', 150), Cc = mk('C', 500), E = mk('E', 100), Ff = mk('F', 5000);
const builds = buildsOf(asm), world = A.placeAll(asm, builds).world;
let r = N.nearParts(asm, builds, world, M, a.id, 150);
ok(r.rows.map((x) => x.name).join() === 'E,B', 'A, 150 mm: E then B: ' + r.rows.map((x) => x.name + ' ' + x.distance).join());
ok(r.rows[0].touching && r.rows[0].distance === 0 && !r.rows[1].touching && near(r.rows[1].distance, 50), 'E touching, B at 50 mm');
ok(near(r.rows[1].pointA[0], 100) && near(r.rows[1].pointB[0], 150), 'B closest points on the facing faces');
r = N.nearParts(asm, builds, world, M, a.id, 500);
ok(r.rows.map((x) => x.name).join() === 'E,B,C' && near(r.rows[2].distance, 400), 'at 500 mm C joins at 400 mm');
const cc = C.checkClearance(asm, builds, world, M, { pairs: [a, B, Cc].slice(1).map((o) => ({ a: a.id, b: o.id, gap: 500 })) });
ok(cc.rows.length === 2 && cc.rows.every((x) => near(x.distance, r.rows.find((y) => y.id === (x.a === a.id ? x.b : x.a)).distance, 1e-12)), 'the numbers equal the Clearance check\'s');
r = N.nearParts(asm, builds, world, M, B.id, 150);   // seen from B the order is the same pairs, the other way round
ok(r.rows.map((x) => x.name).join() === 'E,A' && r.rows.every((x) => x.id !== B.id) && near(r.rows.find((x) => x.name === 'A').pointA[0], 150), 'from B: E (it overlaps B) then A at 50, B\'s own point as pointA');
r = N.nearParts(asm, builds, world, M, a.id, 500, { only: new Set([a.id, B.id, Cc.id]) });
ok(r.rows.map((x) => x.name).join() === 'B,C', 'only parts shown: E left out');
r = N.nearParts(asm, builds, world, M, a.id, 20000);
ok(r.error === 'toofar' && !r.rows.length, 'over the limit: refused, says so');
ok(N.nearParts(asm, builds, world, M, a.id, 0).error === 'bad' && N.nearParts(asm, builds, world, M, 'nope', 5).error === 'nopart', 'zero and unknown part refused');
const LK = await import(DEV + 'look-tools.js');
const t1 = LK.assemblyNear(asm, builds, world, M, { part: 'A', distance: 150 });
ok(t1.total === 2 && t1.near[0].name === 'E' && t1.near[0].touching && near(t1.near[1].distance, 50) && t1.near[1].pointA.length === 3, 'the assistant tool answers the same rows (by name)');
asm.instances.find((i) => i.id === Cc.id).hidden = true;
ok(LK.assemblyNear(asm, builds, world, M, { part: a.id, distance: 500 }).total === 2 && LK.assemblyNear(asm, builds, world, M, { part: a.id, distance: 500, includeHidden: true }).total === 3, 'hidden parts are left out unless asked for');
let msg = ''; try { LK.assemblyNear(asm, builds, world, M, { part: 'A', distance: 20000 }); } catch (e) { msg = e.message; }
ok(/10000/.test(msg), 'a distance over the limit is an error in words: ' + msg);
void Ff;
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
