#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-edge-profile.mjs — bit outlines (0.14 MW.335 lane 1, outlines only). node tools/partcraft-test/test-edge-profile.mjs */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const E = await import(DEV + '/edge-profile.js');
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const A = (k, s) => E.areaOf(E.outlineOf(k, s, 256));
ok(near(A('roundover', { r: 6 }), 36 - Math.PI * 9, 0.01), 'roundover = corner minus quarter disc');
ok(near(A('cove', { r: 6 }), Math.PI * 9, 0.01), 'cove = quarter disc');
ok(near(A('ogee', { r1: 3, r2: 3 }), 18, 0.01), 'ogee = half its square');
ok(A('ogee', { r1: 2, r2: 5 }) > 0 && A('ogee', { r1: 2, r2: 5 }) < 49, 'ogee 2/5 inside its 7 x 7 square');
ok(A('rabbet', { w: 10, d: 6 }) === 60, 'rabbet 10 x 6');
ok(A('chamfer', { w: 4, h: 4 }) === 8, 'chamfer 4 x 4');
for (const [k, s] of [['roundover', { r: 6 }], ['cove', { r: 6 }], ['ogee', { r1: 3, r2: 3 }], ['rabbet', { w: 10, d: 6 }], ['chamfer', { w: 4, h: 4 }]]) {
  const o = E.outlineOf(k, s); const xs = o.map((p) => p[0]), ys = o.map((p) => p[1]);
  ok(Math.min(...xs) > -1e-9 && Math.min(...ys) > -1e-9, k + ' stays inside the corner');
  ok(o.length >= 3 && o.some((p) => p[0] === 0 && p[1] === 0), k + ' closed on the edge origin');
}
for (const [k, s] of [['rabbet', { w: 0, d: 1 }], ['roundover', { r: -2 }], ['bogus', {}], ['ogee', { r1: 3 }]]) { let t = false; try { E.outlineOf(k, s); } catch { t = true; } ok(t, 'refused ' + k); }
console.log(bad ? bad + ' failed' : 'edge-profile: all passed');
process.exit(bad ? 1 : 0);
