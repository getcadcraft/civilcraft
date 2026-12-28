#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** lift-catch.mjs: known answers for the height catches while lifting (dev/lift-catch.js). */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export async function run({ ok, APP }) {
  const L = await import(pathToFileURL(path.join(APP, 'lift-catch.js')));
  const box = (x, z0, h, extra = {}) => ({ min: [x, 0, z0], max: [x + 1, 1, z0 + h], ...extra });
  const moving = box(0, 0, 1);
  const table = box(2, 0, 0.72, { id: 'table', name: 'Table' });
  const at = (others, dz, reach = 3, tol = 0.02) => L.liftCatch(moving, others, dz, { reach, tol });
  // each of the nine pairs: the other box sits far from every other level, so only the wanted pair is in the tolerance
  const other = box(2, 10, 4, { id: 'o' });
  for (const mine of L.LEVELS) for (const theirs of L.LEVELS) {
    const want = L.levelZ(other, theirs) - L.levelZ(moving, mine);
    const r = at([other], want + 0.011);
    ok(r && r.mine === mine && r.theirs === theirs && Math.abs(r.dz - want) < 1e-12 && r.id === 'o', `pair ${mine} at ${theirs}`);
  }
  let r = at([table], 0.73);
  ok(r && r.mine === 'bottom' && r.theirs === 'top' && Math.abs(r.dz - 0.72) < 1e-12, 'the bottom catches at the table top');
  r = at([table, box(-2, 0.735, 0.1, { id: 'near' })], 0.73);
  ok(r && r.id === 'near' && Math.abs(r.dz - 0.735) < 1e-12, 'the nearest wins');
  ok(at([table], 0.75) === null, 'outside the tolerance: nothing');
  ok(at([box(4.5, 0, 0.72, { id: 'far' })], 0.72) === null, 'more than three box widths away sideways: nothing');
  ok(at([box(3.9, 0, 0.72, { id: 'edge' })], 0.72)?.id === 'edge', 'within three box widths: caught');
  ok(Math.abs(L.sideGap(moving, { min: [4, 5, 0], max: [5, 6, 1] }) - 5) < 1e-12, 'the sideways gap is measured seen from above');
  ok(L.liftCatch(moving, [], 0.5, { reach: 3, tol: 1 }) === null, 'nothing else in the group');
  // the pane: level at the caught height, over both boxes seen from above plus a margin
  const covers = (q, b) => q[0][0] < b.min[0] && q[0][1] < b.min[1] && q[2][0] > b.max[0] && q[2][1] > b.max[1];
  for (const [name, o] of [['apart', box(2, 10, 4)], ['overlapping', { min: [0.5, -0.5, 10], max: [1.5, 0.5, 14] }]]) {
    for (const mine of L.LEVELS) for (const theirs of L.LEVELS) {
      const dz = L.levelZ(o, theirs) - L.levelZ(moving, mine);
      const lifted = { min: [0, 0, dz], max: [1, 1, 1 + dz] };
      const q = L.catchPane(lifted, o, L.levelZ(o, theirs), 0.02);
      ok(q.length === 4 && q.every((p) => p[2] === L.levelZ(o, theirs)) && covers(q, lifted) && covers(q, o) && q[0][1] === q[1][1] && q[1][0] === q[2][0], `pane ${name}, ${mine} at ${theirs}`);
    }
  }
  let q = L.catchPane(moving, table, 0.72, 0.02);   // together 3 x 1: a tenth of the larger side
  ok(Math.abs(q[0][0] + 0.3) < 1e-12 && Math.abs(q[2][0] - 3.3) < 1e-12 && Math.abs(q[0][1] + 0.3) < 1e-12 && Math.abs(q[2][1] - 1.3) < 1e-12, 'pane margin: a tenth of the larger side');
  q = L.catchPane(moving, table, 0.72, 0.5);
  ok(q[0][0] === -0.5 && q[2][0] === 3.5, 'pane margin: never less than the catch tolerance');
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let n = 0, bad = 0;
  await run({ ok: (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } }, APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(n - bad + '/' + n); process.exit(bad ? 1 : 0);
}
