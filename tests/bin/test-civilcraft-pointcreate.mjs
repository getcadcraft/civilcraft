#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-pointcreate.mjs — MW.485 Create points (point-create.js), DOM-free, in Node.
 *   node bin/test-civilcraft-pointcreate.mjs [--build dev] [--verbose]
 *
 * Every number below is worked by hand (units: any; plan directions are radians, east = 0, counter-clockwise; AZ = degrees clockwise from north).
 *   bearing and distance   (100, 200) + 100 on N 45 E: 100 sin 45 = 100 cos 45 = 70.710678 -> (170.710678, 270.710678); a 3-4-5 triangle: 5 on atan2(4,3) -> (3,4).
 *   angle turned           backsight due north, 90 right = due east, 90 left = due west.
 *   two bearings           (0,0) on N 45 E and (100,0) on N 45 W meet at (50,50), each 50 sqrt 2 = 70.710678 along.
 *   two distances          (0,0) r 5 and (6,0) r 5: x = (25 - 25 + 36)/12 = 3, y = +-sqrt(25 - 9) = +-4 (first answer = left of the line, y = +4);
 *                          r 3 and r 3 at 6 apart touch at (3,0); r 3 and 3 at 10 apart never meet; r 5 against r 1 at 1 apart: one circle inside the other.
 *   bearing and distance   the line y = 0 eastward from (0,0) and the circle of r 5 about (6,3): (x-6)^2 + 9 = 25, x = 2 and 10; r 3 touches at x = 6; r 2 misses.
 *   interval               a line east from (0,0) to (300,0): stations 100..250 every 50 are 100,150,200,250; to 275 adds 275; offset 10 right is y = -10.
 *   between                (0,0,z 10) to (100,0,z 20): 3 points = x 25, 50, 75 with z 12.5, 15, 17.5; spacing 30 = 30, 60, 90 (z 13, 16, 19).
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PC = await imp('point-create.js');
const { Project } = await imp('project.js');
const { buildAlignment } = await imp('alignment.js');
const { parseBearing } = await imp('parcels.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const TOL = 1e-9;   // the tolerance every check uses (the arithmetic is exact to about 1e-13 at these sizes)
const near = (a, b, e = TOL) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const S2 = Math.SQRT1_2;

section('Bearing and distance, angle turned');
{
  const a = PC.polar({ x: 100, y: 200 }, parseBearing('N 45 E'), 100);
  ok(near(a.x, 100 + 100 * S2) && near(a.y, 200 + 100 * S2), 'N 45 E, 100 from (100,200)', a);
  const b = PC.polar({ x: 0, y: 0 }, Math.atan2(4, 3), 5);
  ok(near(b.x, 3) && near(b.y, 4), 'a 3-4-5 triangle', b);
  const c = PC.polar({ x: 0, y: 0 }, parseBearing('AZ 90'), 50);
  ok(near(c.x, 50) && near(c.y, 0), 'AZ 90 is due east', c);
  const d = PC.polar({ x: 0, y: 0 }, parseBearing('S 30 W'), 10);
  ok(near(d.x, -5) && near(d.y, -10 * Math.cos(Math.PI / 6)), 'S 30 W, 10', d);
  const north = Math.PI / 2;
  ok(near(PC.turned(north, 90, 'right'), 0), '90 right of north is east');
  ok(near(PC.turned(north, 90, 'left'), Math.PI), '90 left of north is west');
  const e = PC.polar({ x: 0, y: 0 }, PC.turned(Math.atan2(-10, 0), 45, 'right'), 10);   // backsight due south (down), 45 right of it = south-west
  ok(near(e.x, -10 * S2) && near(e.y, -10 * S2), '45 right of a south backsight = south-west', e);
  ok(near(PC.slopeZ(100, 50, 2.5), 101.25) && near(PC.slopeZ(100, 40, -3), 98.8), 'slope: 2.5% over 50 = +1.25; -3% over 40 = -1.2');
  ok(PC.slopeZ(null, 5, 1) === null, 'no start elevation, no slope elevation');
}

section('Crossing of two bearings');
{
  const r = PC.bearingBearing({ x: 0, y: 0 }, parseBearing('N 45 E'), { x: 100, y: 0 }, parseBearing('N 45 W'));
  ok(r.ok && near(r.points[0].x, 50) && near(r.points[0].y, 50), 'N 45 E and N 45 W cross at (50,50)', r);
  ok(near(r.points[0].a, 100 * S2 / 1) || near(r.points[0].a, 50 * Math.SQRT2), 'both sides are 50 sqrt 2 along', r.points[0]);
  ok(near(r.points[0].b, 50 * Math.SQRT2), 'second line distance too');
  const behind = PC.bearingBearing({ x: 0, y: 0 }, parseBearing('N 45 E'), { x: 100, y: 0 }, parseBearing('S 45 E'));
  ok(behind.ok && near(behind.points[0].x, 50) && near(behind.points[0].y, 50) && behind.points[0].b < 0, 'a crossing behind the second point has a negative distance');
  ok(PC.bearingBearing({ x: 0, y: 0 }, 1, { x: 5, y: 5 }, 1).why === 'parallel', 'parallel directions: refused');
  ok(PC.bearingBearing({ x: 0, y: 0 }, 1, { x: 5, y: 5 }, 1 + 1e-10).why === 'parallel', 'within 1e-9 of parallel: refused');
  ok(PC.bearingBearing({ x: 0, y: 0 }, 1, { x: 5, y: 5 }, 1 + 1e-6).ok, '1e-6 rad apart: found (far away, but a crossing)');
  ok(PC.bearingBearing({ x: NaN, y: 0 }, 1, { x: 5, y: 5 }, 2).why === 'input', 'not a number: refused');
}

section('Crossing of two distances');
{
  const r = PC.distanceDistance({ x: 0, y: 0 }, 5, { x: 6, y: 0 }, 5);
  ok(r.ok && r.points.length === 2 && near(r.points[0].x, 3) && near(r.points[0].y, 4) && near(r.points[1].x, 3) && near(r.points[1].y, -4), 'r 5 and r 5 at 6 apart: (3,4) left, (3,-4) right', r);
  const u = PC.distanceDistance({ x: 0, y: 0 }, 13, { x: 10, y: 0 }, 5);   // 5-12-13: x = (169-25+100)/20 = 12.2? computed below by hand
  const ax = (169 - 25 + 100) / 20, ay = Math.sqrt(169 - ax * ax);
  ok(u.ok && near(u.points[0].x, ax) && near(u.points[0].y, ay), 'unequal radii (13 and 5, 10 apart)', u);
  ok(near(Math.hypot(u.points[1].x, u.points[1].y), 13) && near(Math.hypot(u.points[1].x - 10, u.points[1].y), 5), 'both answers are on both circles');
  const tg = PC.distanceDistance({ x: 0, y: 0 }, 3, { x: 6, y: 0 }, 3);
  ok(tg.ok && tg.points.length === 1 && tg.tangent && near(tg.points[0].x, 3) && near(tg.points[0].y, 0), 'touching circles: one answer', tg);
  ok(PC.distanceDistance({ x: 0, y: 0 }, 3, { x: 6 + 1e-12, y: 0 }, 3).points.length === 1, 'a miss of 1e-12 is a touch');
  ok(PC.distanceDistance({ x: 0, y: 0 }, 3, { x: 10, y: 0 }, 3).why === 'apart', 'too far apart');
  ok(PC.distanceDistance({ x: 0, y: 0 }, 5, { x: 1, y: 0 }, 1).why === 'inside', 'one inside the other');
  ok(PC.distanceDistance({ x: 2, y: 2 }, 5, { x: 2, y: 2 }, 5).why === 'same', 'same centre');
  const diag = PC.distanceDistance({ x: 0, y: 0 }, 5, { x: 0, y: 6 }, 5);
  ok(near(diag.points[0].x, -4) && near(diag.points[0].y, 3), 'going north, left is west: (-4,3)', diag);
}

section('Crossing of a bearing and a distance');
{
  const r = PC.bearingDistance({ x: 0, y: 0 }, 0, { x: 6, y: 3 }, 5);
  ok(r.ok && r.points.length === 2 && near(r.points[0].x, 2) && near(r.points[1].x, 10) && near(r.points[0].y, 0) && near(r.points[0].a, 2) && near(r.points[1].a, 10), 'line y = 0 and r 5 about (6,3): x = 2 and 10', r);
  const tg = PC.bearingDistance({ x: 0, y: 0 }, 0, { x: 6, y: 5 }, 5);
  ok(tg.ok && tg.points.length === 1 && tg.tangent && near(tg.points[0].x, 6), 'r 5 about (6,5) touches at x = 6', tg);
  ok(PC.bearingDistance({ x: 0, y: 0 }, 0, { x: 6, y: 5 }, 4).why === 'miss', 'r 4 about (6,5) misses');
  const back = PC.bearingDistance({ x: 20, y: 0 }, 0, { x: 6, y: 3 }, 5);
  ok(back.points.length === 2 && near(back.points[0].a, -18) && near(back.points[1].a, -10), 'both answers behind the start have negative distances', back);
}

section('Station and offset, every interval, between two points');
{
  const al = buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 300, y: 0 }], start: 0 });
  const so = PC.stationOffsetPoint(al, 120, 10);
  ok(so.ok && near(so.x, 120) && near(so.y, -10), 'Sta 120, 10 right of an east line = (120,-10)', so);
  ok(PC.stationOffsetPoint(al, 301, 0).why === 'range', 'past the end: refused');
  const iv = PC.atInterval(al, 100, 250, 50, 10);
  ok(iv.ok && iv.rows.length === 4 && [100, 150, 200, 250].every((s, i) => near(iv.rows[i].sta, s) && near(iv.rows[i].x, s) && near(iv.rows[i].y, -10)), 'every 50 from 100 to 250', iv);
  const iv2 = PC.atInterval(al, 100, 275, 50, 0, (s) => 10 + s / 100);
  ok(iv2.ok && iv2.rows.length === 5 && near(iv2.rows[4].sta, 275) && near(iv2.rows[4].z, 12.75) && near(iv2.rows[0].z, 11), 'a last short step ends at the end station; z from the profile', iv2);
  const tenth = PC.atInterval(al, 0, 1, 0.1, 0);   // 0.1 added ten times is not 1: from + k*step must still end at 1 exactly, with no extra row
  ok(tenth.ok && tenth.rows.length === 11 && tenth.rows[10].sta === 1, 'every 0.1 over 1: eleven rows, the last at 1 (no drift)', tenth.rows.length);
  ok(PC.atInterval(al, 100, 50, 10).why === 'order' && PC.atInterval(al, 0, 100, 0).why === 'step' && PC.atInterval(al, 0, 400, 10).why === 'range', 'order, step and range are refused');
  const b = PC.between({ x: 0, y: 0, z: 10 }, { x: 100, y: 0, z: 20 }, { count: 3 });
  ok(b.ok && b.rows.length === 3 && near(b.rows[0].x, 25) && near(b.rows[1].x, 50) && near(b.rows[2].x, 75) && near(b.rows[0].z, 12.5) && near(b.rows[1].z, 15) && near(b.rows[2].z, 17.5), '3 points between, z interpolated', b);
  const s = PC.between({ x: 0, y: 0, z: 10 }, { x: 100, y: 0, z: 20 }, { spacing: 30 });
  ok(s.ok && s.rows.length === 3 && near(s.rows[2].x, 90) && near(s.rows[0].z, 13) && near(s.rows[2].z, 19), 'spacing 30: 30, 60, 90 (a 10 gap left at the end)', s);
  const e = PC.between({ x: 0, y: 0 }, { x: 100, y: 0 }, { spacing: 25 });
  ok(e.ok && e.rows.length === 3 && near(e.rows[2].x, 75), 'spacing 25 over 100: 25, 50, 75 (no point on the end)', e);
  ok(PC.between({ x: 0, y: 0, z: 5 }, { x: 10, y: 0 }, { count: 1 }).rows[0].z === null, 'one end with no elevation: none');
  ok(PC.between({ x: 0, y: 0 }, { x: 10, y: 0 }, { spacing: 20 }).why === 'short' && PC.between({ x: 0, y: 0 }, { x: 0, y: 0 }, { count: 2 }).why === 'same' && PC.between({ x: 0, y: 0 }, { x: 5, y: 0 }, { count: 0 }).why === 'count', 'short, same, count refused');
}

section('Numbering and one undo step');
{
  const p = new Project();
  p.editPointTable('seed', (ed) => ed.add([{ n: '1', x: 0, y: 0, z: 10, d: 'GRD' }, { n: '2', x: 10, y: 0, z: 11, d: 'GRD' }, { n: '1001', x: 0, y: 5, z: 12, d: 'EP' }]));
  ok(PC.numberFor(p.pointTable, null, 3).join() === '1002,1003,1004', 'no range: after the highest whole number');
  ok(PC.numberFor(p.pointTable, { from: 500, to: 502 }, 3).join() === '500,501,502', 'a range: from its start');
  const r = PC.addPoints(p, [{ x: 5, y: 5, z: 101.5 }, { x: 6, y: 5, z: null }, { x: 7, y: 5, z: 103 }], { d: 'DSG' });
  ok(r.ok && r.points.map((q) => q.n).join() === '1002,1003,1004' && p.points.length === 6, 'three points added, numbered in order', r.ok && r.points.map((q) => q.n));
  ok(r.points.every((q) => q.blk && q.blk.src === 'design' && q.d === 'DSG') && r.points[1].z === null && near(r.points[0].z, 101.5), 'marked design, described, elevation kept or none');
  p.undo();
  ok(p.points.length === 3, 'ONE undo takes all three back');
  p.redo?.();
  ok(p.points.length === 6, 'redo puts them back');
  ok(!PC.addPoints(p, [{ x: 1e12, y: 0, z: 0 }]).ok, 'a point out of range is refused and nothing is added');
  ok(p.points.length === 6, '...after a refusal the table is as it was');
  ok(PC.addPoints(p, []).why === 'none', 'nothing to place');
}

section('On the earth: geodetic direct and inverse (MW.1161)');
{
  const G = PC.GRS80;
  let worstM = 0, worstAz = 0, n = 0;
  const azs = [37, 123.4, 200, 300, 0.5, 90, 271, 45, 180, 333];
  const lens = [1, 10, 100, 1000, 10000, 50000, 200000, 500000, 1000000, 2000000];
  for (const lat of [0, 35, 60, -45]) for (let i = 0; i < 10; i++) {
    const d = PC.geodeticDirect(lat, 10, azs[i], lens[i], G), v = d.ok && PC.geodeticInverse(lat, 10, d.lat, d.lon, G);
    if (!v || !v.ok) continue;
    n++;
    worstM = Math.max(worstM, Math.abs(v.meters - lens[i]));
    // the azimuth of a 1 m line is only as good as the coordinates' own 64-bit rounding (about 1e-9 m), so its bound is scaled by the length
    worstAz = Math.max(worstAz, (Math.abs(((v.azimuth - azs[i] + 540) % 360) - 180) * Math.min(1, lens[i] / 100000)));
  }
  ok(n === 40 && worstM < 1e-4, 'direct then inverse returns the distance within 0.1 mm (40 lines, 1 m to 2,000 km)', { n, worstM });
  ok(worstAz < 1e-9, 'and the azimuth within 1e-9 degrees (bound scaled for lines under 100 km)', worstAz);
  const S = { a: 6378137, f: 0 };
  const q = PC.geodeticDirect(0, 20, 0, (S.a * Math.PI) / 2, S), qi = PC.geodeticInverse(0, 20, 90, 20, S);
  ok(q.ok && near(q.lat, 90, 1e-9) && qi.ok && near(qi.meters, (S.a * Math.PI) / 2, 1e-6), 'sphere: a quarter circle north ends at the pole', { q, qi });
  const e = PC.geodeticInverse(0, 0, 0, 1, G);
  ok(e.ok && near(e.meters, (G.a * Math.PI) / 180, 1e-4) && near(e.azimuth, 90, 1e-9), 'one degree of longitude on the equator', e);
  const m = PC.geodeticInverse(0, 0, 1, 0, G);
  ok(m.ok && near(m.meters, 110574.3, 1), 'one degree of meridian from the equator is 110,574.3 m', m);
  ok(PC.geodeticInverse(0, 0, 0, 179.9999, G).why === 'antipodal' && PC.geodeticInverse(5, 5, 5, 5, G).meters === 0, 'nearly opposite points are refused; the same place is 0');
  ok(PC.geodeticDirect(95, 0, 0, 1).why === 'input' && PC.geodeticDirect(0, 179.999, 90, 1000, G).lon < -179, 'a bad latitude is refused; the longitude wraps');
  const E = PC.ellipsoidOf;
  ok(E('+proj=utm +zone=14 +datum=WGS84 +units=m').f === 1 / 298.257223563 && E('+proj=lcc +ellps=GRS80 +units=us-ft').a === 6378137
    && near(E('+proj=tmerc +a=6378137 +rf=298.257222101').f, 1 / 298.257222101, 1e-15) && near(E('+proj=merc +a=6378137 +b=6378137').f, 0, 1e-15)
    && E('+proj=longlat +datum=NAD27').a === 6378206.4 && E('+proj=tmerc +ellps=nosuch') === null && E('+proj=tmerc +units=m') === null && E('+proj=tmerc +a=6378137') === null, 'the ellipsoid is read from the definition, or not at all');
}

section('A slope from a point to the ground (MW.1161)');
{
  const R = PC.slopeRatio;
  ok(R('2:1') === 0.5 && R('50%') === 0.5 && R('-50%') === -0.5 && R('1:2') === 2 && R(' 4 : 1 ') === 0.25 && R('abc') === null && R('5') === null && R('0:1') === null, 'slope text: run:rise and percent');
  const flat = () => 0;
  const a = PC.slopeToGround({ x: 0, y: 0, z: 10 }, 0, R('2:1'), 'down', flat, { max: 1000 });
  ok(a.ok && near(a.run, 20, 2e-6) && near(a.x, 20, 2e-6) && near(a.z, 0) && near(a.rise, -10), '2:1 down from 10 onto flat ground runs 20', a);
  const e = PC.slopeToGround({ x: 0, y: 0, z: 10 }, 0, 0.5, 'either', flat, { max: 1000 });
  ok(e.ok && e.up === false && near(e.run, 20, 2e-6), 'Either goes down from above', e);
  const plane = (x, y) => 100 + 0.02 * x + 0.01 * y, th = Math.PI / 6;
  // from (10, 20) at z0: z0 - 0.5 r = 100 + 0.02 (10 + r cos) + 0.01 (20 + r sin)
  const z0 = 130, hand = (z0 - plane(10, 20)) / (0.5 + 0.02 * Math.cos(th) + 0.01 * Math.sin(th));
  const b = PC.slopeToGround({ x: 10, y: 20, z: z0 }, th, 0.5, 'down', plane, { max: 500 });
  ok(b.ok && near(b.run, hand, 2e-6) && near(b.z, plane(b.x, b.y), 1e-9), 'a tilted plane matches the hand formula', { b, hand });
  const u = PC.slopeToGround({ x: 0, y: 0, z: -5 }, 0, 0.5, 'either', flat, { max: 1000 });
  ok(u.ok && u.up && near(u.run, 10, 2e-6) && near(u.rise, 5), 'Either goes up from below', u);
  const box = (x) => (x <= 8 && x >= -1 ? 0 : null);
  const edge = PC.slopeToGround({ x: 0, y: 0, z: 10 }, 0, 0.5, 'down', box, { max: 1000 });
  ok(edge.why === 'edge' && near(edge.run, 8, 1e-3), 'the edge comes first: said, with how far', edge);
  const atEdge = PC.slopeToGround({ x: 0, y: 0, z: 3.9 }, 0, 0.5, 'down', box, { max: 1000 });
  ok(atEdge.ok && near(atEdge.run, 7.8, 2e-6), 'a meeting just inside the edge is found', atEdge);
  ok(PC.slopeToGround({ x: 0, y: 0, z: 10 }, 0, 0.5, 'up', flat, { max: 100 }).why === 'edge', 'up from above flat ground never meets it');
  ok(PC.slopeToGround({ x: 0, y: 0, z: null }, 0, 0.5, 'down', flat, { max: 9 }).why === 'noz'
    && PC.slopeToGround({ x: 0, y: 0, z: 0.0009 }, 0, 0.5, 'down', flat, { max: 9 }).why === 'on'
    && PC.slopeToGround({ x: 0, y: 0, z: 1 }, 0, 0, 'down', flat, { max: 9 }).why === 'flat'
    && PC.slopeToGround({ x: 100, y: 0, z: 1 }, 0, 0.5, 'down', box, { max: 9 }).why === 'off', 'refusals: no elevation, on the ground, zero slope, off the surface');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
