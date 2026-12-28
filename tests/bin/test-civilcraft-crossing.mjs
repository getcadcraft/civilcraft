#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.1224: the lines where two surfaces cross (surface-volume.js crossingLines). */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEV = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(DEV, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(DEV, f)).href);
const I18N = await imp('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const { compareSurfaces, crossingLines } = await imp('surface-volume.js');
const { buildSurface } = await imp('tin.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const surf = (fz, { n = 8, step = 10, x0 = 0, y0 = 0 } = {}) => {
  const points = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) points.push({ x: x0 + i * step, y: y0 + j * step, z: fz(x0 + i * step, y0 + j * step) });
  return buildSurface({ points }).surface;
};
const run = (a, b, o) => { const r = compareSurfaces(a, b); return crossingLines(r.zero, a, b, o); };
const onBoth = (lines, a, b) => lines.every((l) => l.pts.every((p) => { const za = a.elevationAt(p.x, p.y, 1e-6), zb = b.elevationAt(p.x, p.y, 1e-6); return za !== null && zb !== null && near(p.z, za, 1e-3) && near(p.z, zb, 1e-3); }));

// two planes: z = 100 and z = 100 + 0.1 (x - 33): one straight line x = 33 over the whole overlap
{
  const a = surf(() => 100), b = surf((x) => 100 + 0.1 * (x - 33)), L = run(a, b);
  ok(L.length === 1 && !L[0].closed, 'two planes: one open line', L.map((l) => l.pts.length));
  ok(L[0]?.pts.every((p) => near(p.x, 33) && near(p.z, 100)), 'two planes: exact x and z', L[0]?.pts.slice(0, 3));
  ok(near(L[0]?.length, 80), 'two planes: 80 long, ending at the overlap edge', L[0]?.length);
  ok(onBoth(L, a, b), 'two planes: z on both surfaces');
}
// a crossing through grid points (x = 30 runs along shared triangle edges): no piece, no line (written in the help)
{
  const a = surf(() => 100), b = surf((x) => 100 + 0.1 * (x - 30));
  ok(run(a, b).length === 0, 'crossing exactly along shared edges gives no line');
}
// a crossing through corners but across triangles: the corner pieces count (x = y diagonal of another slope)
{
  const a = surf(() => 100), b = surf((x, y) => 100 + 0.1 * (x + 2 * y - 80)), L = run(a, b);
  ok(L.length === 1 && near(L[0].length, Math.hypot(80, 40), 1e-6), 'a line through grid corners is complete', L.map((l) => l.length));
}
// a cone through a plane: a closed ring
{
  const a = surf(() => 100, { n: 40, step: 2.5 }), b = surf((x, y) => 100 + 20 - Math.hypot(x - 50.3, y - 49.1), { n: 37, step: 2.71 }), L = run(a, b);
  ok(L.length === 1 && L[0].closed && L[0].pts.length > 20, 'cone: one closed ring', L.map((l) => [l.closed, l.pts.length]));
  ok(near(L[0]?.length, 2 * Math.PI * 20, 1), 'cone: about the circle length', L[0]?.length);
  ok(onBoth(L, a, b), 'cone: z on both surfaces');
}
// one wholly above the other
ok(run(surf(() => 100), surf(() => 105)).length === 0, 'no crossing, no lines');
ok(run(surf(() => 100), surf(() => 100)).length === 0, 'the same surface twice: no lines');
// equal ground outside a graded area, with rounding noise: no stray lines
{
  const a = surf((x, y) => 100 + 0.0137 * x + 0.0211 * y), b = surf((x, y) => 100 + 0.0137 * x + 0.0211 * y, { n: 13, step: 80 / 13 });
  ok(run(a, b).length === 0, 'rounding where the surfaces are equal makes no lines', run(a, b).length);
}
// a long crossing cut into parts that share an end
{
  const a = surf(() => 100), b = surf((x) => 100 + 0.1 * (x - 33)), L = run(a, b, { max: 5 });
  ok(L.length > 1 && L.split === 1 && L.every((l) => l.pts.length <= 5), 'long line split', [L.length, L.split]);
  ok(L.every((l, i) => !i || (near(l.pts[0].y, L[i - 1].pts.at(-1).y) && near(l.pts[0].x, L[i - 1].pts.at(-1).x))), 'parts share their ends');
  ok(near(L.reduce((n, l) => n + l.length, 0), 80), 'split keeps the length');
}
// large coordinates (a state plane project)
{
  const o = { x0: 2000000, y0: 600000 }, a = surf(() => 100, o), b = surf((x) => 100 + 0.1 * (x - 2000033), o), L = run(a, b);
  ok(L.length === 1 && near(L[0].length, 80, 1e-6) && onBoth(L, a, b), 'large coordinates', L.map((l) => l.length));
}
console.log(`${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
