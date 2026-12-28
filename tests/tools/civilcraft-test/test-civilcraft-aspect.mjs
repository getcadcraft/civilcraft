#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-aspect.mjs — the way slopes face (tin.js aspectOf / aspects / aspectAreas, aspect.js): a pyramid with a flat top, the same
 * turned 45 degrees at state plane coordinates, the flat limit, class edges, a triangle without plan area, the project's saved display and a
 * timing on a large surface.     node tools/civilcraft-test/test-civilcraft-aspect.mjs [triangles=1000000]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(DEV, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(DEV, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

const { buildSurface } = await imp('tin.js');
const A = await imp('aspect.js');

/** A square pyramid cut flat: base ±100, flat top ±20 at 40 up (sides at 50 %), turned `deg` clockwise about the middle, moved to (ox, oy). */
function pyramid(deg = 0, ox = 0, oy = 0, slopeZ = 40) {
  const a = (deg * Math.PI) / 180, P = [];
  for (const [r, z] of [[100, 0], [20, slopeZ]]) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push({ x: ox + r * (sx * Math.cos(a) + sy * Math.sin(a)), y: oy + r * (sy * Math.cos(a) - sx * Math.sin(a)), z });
  return P;
}
const tinOf = (points) => { const r = buildSurface({ points }); return r.surface || r; };
const byDir = (tb) => Object.fromEntries(tb.rows.map((r) => [r.dir, r.area]));

const side = (200 * 200 - 40 * 40) / 4;
let s = tinOf(pyramid());
let tb = A.table(s, 2), d = byDir(tb);
for (const k of ['n', 'e', 's', 'w']) ok(near(d[k], side), 'pyramid ' + k, d);
for (const k of ['ne', 'se', 'sw', 'nw']) ok(d[k] === 0, 'pyramid ' + k + ' empty', d);
ok(near(d.flat, 1600), 'top is flat', d);
ok(near(tb.total, 40000) && near(tb.total, s.stats().area2d), 'areas add up to the plan area', tb.total);
ok(near(tb.rows.reduce((q, r) => q + r.percent, 0), 100), 'percent adds to 100');
// the colors agree with the slope arrows (which point downhill)
const cls = s.aspects(2), arrows = s.slopes();
ok(arrows.every((q, t) => q.slope < 0.02 || Math.floor((((90 - q.dir * 180 / Math.PI) % 360 + 360 + 22.5) % 360) / 45) === cls[t]), 'arrow and class agree');
// the north side falls to the north
ok(arrows.every((q, t) => cls[t] !== 0 || (q.y > 20 && Math.sin(q.dir) > 0.99)), 'north class is the north side, arrow up');
// the flat limit: the sides are 50 %
ok(near(byDir(A.table(s, 49.9)).n, side), 'limit just under the side slope');
ok(near(byDir(A.table(s, 50.1)).flat, 40000), 'limit over the side slope: all flat');
ok(near(byDir(A.table(s, 0)).flat, 1600), 'limit 0: only level ground is flat');
// turned 45 degrees, at state plane size
s = tinOf(pyramid(45, 6_250_000, 2_150_000));
d = byDir(A.table(s, 2));
for (const k of ['ne', 'se', 'sw', 'nw']) ok(near(d[k], side, 1e-3), 'turned ' + k, d);
for (const k of ['n', 'e', 's', 'w']) ok(d[k] === 0, 'turned ' + k + ' empty', d);
const f = A.fills(s, 2);
ok(f.length === s.aspects(2).length && f.every((q) => q.loop.length === 6 && Math.abs(q.loop[0] - 6_250_000) < 200 && Math.abs(q.loop[1] - 2_150_000) < 200), 'fills in project coordinates');
// class edges are half open: a plane falling at exactly 337.5 / 22.5 lands in one class, the same every time
const plane = (az) => { const gx = -Math.sin((az * Math.PI) / 180), gy = -Math.cos((az * Math.PI) / 180); return tinOf([[0, 0], [10, 0], [0, 10]].map(([x, y]) => ({ x, y, z: 100 + gx * x + gy * y }))); };
for (const [az, c] of [[0, 0], [22.4, 0], [22.6, 1], [337.4, 7], [337.6, 0], [90, 2], [180, 4], [270, 6], [315, 7]]) ok(plane(az).aspects(2)[0] === c, 'azimuth ' + az + ' → class ' + c, { got: plane(az).aspects(2)[0], a: plane(az).aspectOf(0) });
ok(plane(22.5).aspects(2)[0] === plane(22.5).aspects(2)[0], 'edge is stable');
// a triangle without plan area (vertical edge or collapsed): flat, no area, no NaN
const bad = Object.create(Object.getPrototypeOf(s));
Object.assign(bad, { X: [0, 10, 10], Y: [0, 0, 0], Z: [0, 0, 5], tris: [0, 1, 2], ox: 0, oy: 0 });
ok(bad.aspectOf(0) === -1 && bad.aspects(2)[0] === 8, 'degenerate triangle is flat');
tb = A.table(bad, 2);
ok(tb.total === 0 && tb.rows.every((r) => r.area === 0 && r.percent === 0), 'degenerate surface: zeros, no NaN', tb);
// CSV
const words = { direction: 'Direction', area: 'Area (sq ft)', percent: 'Percent', dir: Object.fromEntries(A.ASPECT_DIRS.map((k) => [k, k.toUpperCase()])) };
const text = A.csv(A.table(tinOf(pyramid()), 2), words);
ok(text.split('\r\n').length === 11 && text.startsWith('Direction,Area (sq ft),Percent\r\nN,9600.000,24.000\r\n'), 'CSV', text);
// saved display: not written until used, the either-or with bands, and bands-on projects open with bands on
const { Project } = await imp('project.js');
const p = new Project();
ok(!('aspect' in p.state.display) && !('aspectFlat' in p.state.display), 'a new project has no aspect keys');
p.setDisplay('bands', true); p.setDisplay('aspect', true);
ok(p.state.display.aspect === true && p.state.display.bands === false, 'aspect unticks bands');
p.setDisplay('aspectFlat', 7); p.setDisplay('bands', true);
ok(p.state.display.bands === true && p.state.display.aspect === false, 'bands unticks aspect');

const open = (q) => Project.fromJSON(JSON.parse(JSON.stringify(q.toJSON()))).project.state.display;
let dd = open(p);
ok(dd.bands === true && !dd.aspect && dd.aspectFlat === 7, 'bands on stays on after save and open', dd);
p.setDisplay('aspect', true); dd = open(p);
ok(dd.aspect === true && dd.bands === false, 'aspect is kept with the project', dd);

// a large surface
const want = Number(process.argv[2]) || 1_000_000, n = Math.ceil(Math.sqrt(want / 2)) + 1;
const big = Object.create(Object.getPrototypeOf(s));
const X = new Float64Array(n * n), Y = new Float64Array(n * n), Z = new Float64Array(n * n), tris = new Uint32Array((n - 1) * (n - 1) * 6);
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { X[j * n + i] = i; Y[j * n + i] = j; Z[j * n + i] = 5 * Math.sin(i / 40) * Math.cos(j / 55); }
for (let j = 0, k = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; tris.set([a, a + 1, a + n + 1, a, a + n + 1, a + n], k); k += 6; }
Object.assign(big, { X, Y, Z, tris, ox: 0, oy: 0 });
let t0 = performance.now(); const bc = big.aspects(2); const t1 = performance.now(); const bt = A.table(big, 2, bc); const t2 = performance.now(); const bf = A.fills(big, 2, bc); const t3 = performance.now();
console.log(`  ${tris.length / 3} triangles: classes ${(t1 - t0).toFixed(0)} ms, areas ${(t2 - t1).toFixed(0)} ms, fills ${(t3 - t2).toFixed(0)} ms (${bf.length})`);
ok(near(bt.total, (n - 1) ** 2, 1e-3), 'large surface areas add up', bt.total);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
