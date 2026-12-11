/* SPDX-License-Identifier: Apache-2.0 */
// plane-pick-test.mjs (MW.481): the ray to a level's floor plane, DOM-free. Run: node tools/bimcraft-test/plane-pick-test.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const { levelHit, MIN_SLOPE } = await import(path.join(dir, '../../public_html/assets/apps/bimcraft/dev/plane-pick.js'));
let bad = 0;
const ok = (c, l) => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + l); };
const near = (a, b) => Math.abs(a - b) < 1e-9;
let r = levelHit([0, 10, 0], [1, -1, 2], 0);
ok(r.p && near(r.p[0], 10) && near(r.p[1], 0) && near(r.p[2], 20), 'a ray looking down meets the floor at the right point');
r = levelHit([0, 10, 0], [1, -1, 2], 3);
ok(r.p && near(r.p[0], 7) && near(r.p[2], 14), 'a floor at 3 m height');
r = levelHit([0, 10, 0], [1, 0, 0], 0);
ok(r.err === 'level', 'a level ray is refused (level)');
r = levelHit([0, 10, 0], [10, -0.1, 0], 0);
ok(r.err === 'level', 'a ray 0.6 degrees under level is refused');
r = levelHit([0, 10, 0], [1, -0.2, 0], 0);
ok(r.p && near(r.p[0], 50), 'a ray about 11 degrees down is taken (' + MIN_SLOPE + ' least slope)');
r = levelHit([0, 10, 0], [1, 1, 0], 0);
ok(r.err === 'behind', 'a ray looking up from above the floor is refused (behind)');
r = levelHit([0, -5, 0], [1, 1, 0], 0);
ok(r.p && near(r.p[0], 5), 'a viewer under the floor looking up meets it');
ok(levelHit([0, 1, 0], [0, 0, 0], 0).err === 'level' && levelHit([NaN, 1, 0], [0, -1, 0], 0).err === 'level', 'a zero or NaN ray is refused');
console.log(bad ? bad + ' FAILED' : 'plane-pick: all ok');
process.exit(bad ? 1 : 0);
