#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-input-1211.mjs — FX.1073 (s-2676), Civil input: northing and easting, an optional elevation. DOM-free.
 *   node bin/test-civilcraft-input-1211.mjs [--build dev] [--verbose]
 * By hand: on an east line from (0,0) starting at station 1000, station 1050 offset +10 (right) is easting 50, northing -10, and (E 50, N -10) reads back as 1050, +10.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const SO = await imp('station-offset.js'); const { buildAlignment } = await imp('alignment.js'); const D = await imp('drawing.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;

console.log('readCoord');
ok(SO.readCoord('1250400.25') === 1250400.25 && SO.readCoord('1,250,400.25') === 1250400.25 && SO.readCoord('-12.5') === -12.5, 'plain and grouped numbers');
ok(SO.readCoord('') === null && SO.readCoord('abc') === null && SO.readCoord(null) === null, 'empty and words are refused');
ok(near(SO.readCoord("12'6\"", 'ft'), 12.5), 'a feet-and-inches length reads');

console.log('round trips');
const line = buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 100, y: 0 }], start: 1000 });
let r = SO.pointAt(line, 1050, 10), b = SO.stationOffsetOf(line, r.x, r.y);
ok(near(r.x, 50) && near(r.y, -10) && b.ok && near(b.sta, 1050) && near(b.off, 10) && !b.outside, 'line: 1050 / +10 -> (E 50, N -10) -> 1050 / +10', b);
b = SO.stationOffsetOf(line, 150, 5);
ok(b.ok && b.outside, 'a point past the end is marked outside', b);
b = SO.stationOffsetOf(line, 50, 3);
ok(near(b.off, -3), 'north of an east line is to the left (-3)', b);
const curve = buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 500, y: 0, r: 300 }, { x: 500, y: 500 }], start: 0 });
const spiral = buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 500, y: 0, r: 800, ls: 120 }, { x: 1000, y: -400 }], start: 2000 });
for (const [name, al] of [['curve', curve], ['spiral', spiral]]) {
  ok(al.ok, name + ' alignment builds', al.errors);
  const types = al.elements.map((e) => e.type).join(',');
  if (name === 'spiral') ok(types.includes('spiral'), 'the spiral alignment has spiral elements (' + types + ')');
  let worst = 0, n = 0;
  for (let k = 0; k <= 40; k++) for (const off of [-12, -3, 0, 4, 15]) {
    const sta = al.start + (al.end - al.start) * k / 40, p = SO.pointAt(al, sta, off);
    if (!p.ok) { worst = 9; continue; }
    const q = SO.stationOffsetOf(al, p.x, p.y);
    n++;
    worst = Math.max(worst, Math.abs(q.sta - sta), Math.abs(q.off - off));
  }
  ok(worst < 1e-3, name + ': ' + n + ' station/offset points go to N/E and back within 0.001 (worst ' + worst.toExponential(2) + ')');
}
ok(SO.stationOffsetOf(null, 1, 1).ok === false && SO.stationOffsetOf(line, NaN, 1).ok === false, 'no alignment or a bad number: refused');

console.log('elevation rides on a drawn place');
const built = D.buildShape('line', [{ x: 0, y: 0, z: 412.5 }, { x: 10, y: 0 }], { zAt: () => 7 });
ok(built.pts[0].z === 412.5 && built.pts[1].z === 7, 'line: the typed place keeps its elevation, the other takes the ground');
const noz = D.buildShape('line', [{ x: 0, y: 0 }, { x: 10, y: 0 }], { zAt: () => 7 });
ok(noz.pts[0].z === 7 && noz.pts[1].z === 7, 'no typed elevation: the ground, exactly as before');
const poly = D.buildShape('polyline', [{ x: 0, y: 0, z: 1 }, { x: 5, y: 0, z: 2 }, { x: 5, y: 5, z: 3 }]);
ok(poly.pts.map((p) => p.z).join() === '1,2,3', 'polyline: each vertex keeps its own elevation');
const circ = D.buildShape('circle', [{ x: 0, y: 0, z: 50 }, { x: 5, y: 0 }]);
ok(circ.pts.every((p) => p.z === 50), 'circle: the center\'s elevation');
const rect = D.buildShape('rect', [{ x: 0, y: 0, z: 9 }, { x: 4, y: 3 }]);
ok(rect.pts.every((p) => p.z === 9), 'rectangle: the first corner\'s elevation');
const arc = D.buildShape('arc', [{ x: 0, y: 0, z: 3 }, { x: 5, y: 5 }, { x: 10, y: 0, z: 4 }]);
ok(arc.pts[0].z === 3 && arc.pts[1].z === 4, 'arc: start and end');

console.log(`\ntest-civilcraft-input-1211: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
