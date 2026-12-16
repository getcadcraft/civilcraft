// SPDX-License-Identifier: Apache-2.0
// PERF.28 (0.15): the dot of level of detail follows the size of the picture. A small picture keeps the one-pixel rule; a heavy one
// (60,000 segments and up) simplifies what is under 3 px; a hand-set dot (view.lodDot) wins.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/cadcraft/dev');
const { dotFor, lodLevel, REF_DOT_PX, LOD_HEAVY_SEGS, LOD_HEAVY_DOT } = await import(pathToFileURL(path.join(APP, 'blockforms.js')).href).catch(() => ({}));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
ok(!!dotFor, 'blockforms.js exports dotFor');
if (dotFor) {
  ok(dotFor(0) === REF_DOT_PX && dotFor(LOD_HEAVY_SEGS - 1) === REF_DOT_PX, 'a small picture keeps the one-pixel dot');
  ok(dotFor(LOD_HEAVY_SEGS) === LOD_HEAVY_DOT && dotFor(1e6) === LOD_HEAVY_DOT && LOD_HEAVY_DOT > REF_DOT_PX, 'a heavy picture takes the wider dot');
  ok(dotFor(1e6, 1) === 1 && dotFor(10, 5) === 5 && dotFor(10, undefined) === REF_DOT_PX && dotFor(10, 0) === REF_DOT_PX && dotFor(10, NaN) === REF_DOT_PX, 'a dot set by hand wins; nothing or nonsense falls back');
  // a drawing whose smallest class is 1 unit, seen at 0.3 px per unit: the wider dot is at least one level higher (fewer objects drawn in full)
  const a = lodLevel(1, 0.3, REF_DOT_PX), b = lodLevel(1, 0.3, LOD_HEAVY_DOT);
  ok(b > a, `level at 0.3 px/unit: dot 1 -> ${a}, dot 3 -> ${b}`);
  ok(lodLevel(1, 10, LOD_HEAVY_DOT) === 0, 'zoomed in (10 px per unit): everything in full');
}
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
