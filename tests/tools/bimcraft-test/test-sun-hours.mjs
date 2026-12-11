#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.581: sun-hours.js — open floor = day length, south window in a closed box, a blocker, year ordering both hemispheres.
import { sunSamples, sunHours, rayBlocked, summarize, runYear, siteGrid, pointsCsv, monthDates } from '../../public_html/assets/apps/bimcraft/dev/sun-hours.js';
import { sunAtLocal } from '../../public_html/assets/apps/bimcraft/dev/sun-shadows.js';
import { sunriseSunset } from '../../public_html/assets/apps/bimcraft/dev/envir/solar.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
// a box [x0,y0,z0,x1,y1,z1] as 12 triangles
const boxTris = (x0, y0, z0, x1, y1, z1) => {
  const v = (a, b, c) => [a ? x1 : x0, b ? y1 : y0, c ? z1 : z0];
  const q = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
  const f = [q(v(0, 0, 0), v(1, 0, 0), v(1, 1, 0), v(0, 1, 0)), q(v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)), q(v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1)),
    q(v(0, 1, 0), v(1, 1, 0), v(1, 1, 1), v(0, 1, 1)), q(v(0, 0, 0), v(0, 1, 0), v(0, 1, 1), v(0, 0, 1)), q(v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1))];
  const tr = new Float64Array(f.flat());
  return { tr, box: { lo: [x0, y0, z0], hi: [x1, y1, z1] }, cls: 'IFCWALL' };
};
const London = { lat: 51.5, lon: -0.12, tz: 0, north: [0, 1] };
const dayLen = (site, date) => { const s = sunriseSunset(date, 0, site.lat, site.lon); return (s.sunset - s.sunrise) / 60; };
const STEP = 10;
// 1. open floor: day length within one step
for (const date of ['2026-12-21', '2026-06-21', '2026-03-20']) {
  const sm = sunSamples(London, date, STEP);
  const h = await sunHours([[0, 0, 0.85], [5, 5, 0.85]], [], sm, STEP);
  ok(Math.abs(h[0] - dayLen(London, date)) <= STEP / 60 + 0.02, `open floor ${date}: ${h[0].toFixed(2)} vs ${dayLen(London, date).toFixed(2)}`);
  ok(h[0] === h[1], 'same everywhere with nothing around');
}
// 2. a closed box (walls + roof, floor point inside) with a south window: the south wall is built as pieces around a hole
//    box 0..6 x 0..4 x 0..3, point at (3, 2, 0.85); south face y=0 has a window gap x 2..4, z 0.8..2.4 (the wall is four slabs around it)
const wall = (x0, y0, z0, x1, y1, z1) => boxTris(x0, y0, z0, x1, y1, z1);
const room = [
  wall(0, -0.2, 0, 2, 0, 3), wall(4, -0.2, 0, 6, 0, 3), wall(2, -0.2, 0, 4, 0, 0.8), wall(2, -0.2, 2.4, 4, 0, 3),   // south wall with the opening
  wall(0, 4, 0, 6, 4.2, 3), wall(-0.2, 0, 0, 0, 4, 3), wall(6, 0, 0, 6.2, 4, 3), wall(-0.2, -0.2, 3, 6.2, 4.2, 3.2),
];
const pt = [[3, 1.2, 0.3]];
const eq = '2026-03-20';
const smEq = sunSamples(London, eq, 5);
const hs = (await sunHours(pt, room, smEq, 5))[0];
// the sun is in front of the south window only when it is in the south half and high enough: compute the same by geometry
let expect = 0, anyLit = 0;
for (const s of smEq) {
  const d = s.dir;
  if (!(d[1] < 0)) continue;
  const through = (y) => { const t = (y - pt[0][1]) / d[1]; const x = pt[0][0] + d[0] * t, z = pt[0][2] + d[2] * t; return x > 2 && x < 4 && z > 0.8 && z < 2.4; };
  if (through(0) && through(-0.2)) { expect += 5 / 60; anyLit++; }   // the opening is 0.2 m deep: clear at both faces
}
ok(hs > 0 && Math.abs(hs - expect) <= 5 / 60 + 1e-6, `south window equinox ${hs.toFixed(2)} vs ${expect.toFixed(2)}`);
ok(hs < dayLen(London, eq) / 2, 'window hours less than half of the day');
// no direct sun before the sun is south of east-west line: samples lit all have d[1] < 0
let allSouth = true;
for (const s of smEq) if (!rayBlocked(pt[0], s.dir, room) && !(s.dir[1] < 0)) allSouth = false;
ok(allSouth, 'only while the sun is in front of the window');
// 3. a blocking box south of an open point removes the hours it should
const open = (await sunHours([[0, 0, 0.05]], [], sunSamples(London, '2026-12-21', STEP), STEP))[0];
const tall = boxTris(-50, -30, 0, 50, -10, 60);   // a 60 m slab 10 to 30 m south of the point
const shaded = (await sunHours([[0, 0, 0.05]], [tall], sunSamples(London, '2026-12-21', STEP), STEP))[0];
ok(shaded < open - 1, `tall building south: ${shaded.toFixed(2)} < ${open.toFixed(2)}`);
const lowSun = sunAtLocal(London, '2026-12-21', 12 * 60);   // noon, alt ~15 deg: the 60 m at 10..30 m takes it
ok(rayBlocked([0, 0, 0.05], lowSun.dir, [tall]), 'noon winter sun blocked');
ok(!rayBlocked([0, 0, 0.05], [0, 1, 0.3], [tall]), 'ray away from the box is free');
const north = boxTris(-50, 10, 0, 50, 30, 60);
const nshade = (await sunHours([[0, 0, 0.05]], [north], sunSamples(London, '2026-12-21', STEP), STEP))[0];
ok(nshade >= open - 0.6, `a building to the north takes (almost) nothing in winter: ${nshade.toFixed(2)}`);
// 4. year ordering
const grp = [{ key: 'a', points: [[0, 0, 0.05]] }];
const north_ = await runYear(grp, [], London, 2026, 20, 2);
const m = north_.months.map((x) => x.groups[0].stats.mean);
ok(m.length === 12 && m[5] > m[11] + 6 && m[5] > m[0] && m[5] >= Math.max(...m) - 0.01, `London: June ${m[5].toFixed(1)} > December ${m[11].toFixed(1)}`);
const Sydney = { lat: -33.87, lon: 151.2, tz: 10, north: [0, 1] };
const sy = (await runYear(grp, [], Sydney, 2026, 20, 2)).months.map((x) => x.groups[0].stats.mean);
ok(sy[11] > sy[5] + 3 && sy[0] > sy[6], `Sydney: December ${sy[11].toFixed(1)} > June ${sy[5].toFixed(1)}`);
// 5. site grid, summaries, CSV, stop
const prods = new Map([[1, { cls: 'IFCWALL', ...boxTris(0, 0, 0, 6, 4, 3) }]]);
const sg = siteGrid(prods, { spacing: 2, margin: 6 });
ok(sg.points.length > 20 && !sg.points.some(([x, y]) => x > 0 && x < 6 && y > 0 && y < 4), 'site grid leaves the building footprint');
// a sloped terrain (two triangles rising 2 m over 10 m) carries the points up with it
const slope = { cls: 'IFCGEOGRAPHICELEMENT', tr: new Float64Array([0, 0, 0, 10, 0, 2, 10, 10, 2, 0, 0, 0, 10, 10, 2, 0, 10, 0]), box: { lo: [0, 0, 0], hi: [10, 10, 2] } };
const sgs = siteGrid(new Map([[1, slope], [2, { cls: 'IFCWALL', ...boxTris(4, 4, 0, 5, 5, 3) }]]), { spacing: 2 });
ok(sgs.ground === 'terrain' && sgs.points.length > 15 && sgs.points.every(([x, , z]) => Math.abs(z - (x * 0.2 + 0.05)) < 1e-6 || z > x * 0.2), 'site points follow a sloped terrain');
const st = summarize(Float64Array.from([0, 1, 2, 3]), 2);
ok(st.mean === 1.5 && st.min === 0 && st.max === 3 && st.over === 0.5, 'summary');
const csv = pointsCsv([{ area: 'Garden', date: '2026-12-21', p: [1, 2, 0.05], h: 1.5 }, { area: 'Garden', date: '2026-12-21', p: [2, 2, 0.05], h: 0 }], { area: 'Area', date: 'Date', x: 'X', y: 'Y', z: 'Z', hours: 'Hours' });
ok(csv.trim().split('\r\n').length === 3, 'csv one line per point plus the head');
let err = null;
try { await sunHours(Array.from({ length: 40 }, () => [0, 0, 0]), [], sunSamples(London, '2026-06-21', 30), 30, { stopped: () => true }); } catch (e) { err = e.message; }
ok(err === 'stopped', 'stop');
try { sunSamples(null, '2026-06-21'); } catch (e) { err = e.message; }
ok(err === 'no-site', 'no site is a code');
ok(monthDates(2026)[5] === '2026-06-21', 'dates');
console.log(`sun-hours: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
