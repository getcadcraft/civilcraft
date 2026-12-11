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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
