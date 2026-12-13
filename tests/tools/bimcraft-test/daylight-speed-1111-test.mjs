#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: heavy
// time-limit: 120
/**
 * daylight-speed-1111-test.mjs — FX.1111: Daylight > Calculate on fixtures/showcase/bimcraft-civic-ellipse-tower.ifc (145 rooms, 262 windows) took
 * 1 to 2 minutes under software drawing. Nearly all of it was sectionTheta (daylight-bim.js) cutting every triangle of every product in front of a
 * window for 91 azimuths: it built three arrays per triangle before it knew the plane misses the triangle. The side test is now done on plain
 * numbers first. This test proves the answer is the SAME (the rooms, the windows, every sky angle, obstruction angle and vertical sky component,
 * as hashed from the run BEFORE the change) and that the run is quick (about 5 s here for the sky part; 19 s before).
 *   node tools/bimcraft-test/daylight-speed-1111-test.mjs        (loads a 17 MB file: about 15 s, 1 GB)
 */
import { createHash } from 'node:crypto';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..'), APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
register('data:text/javascript,' + encodeURIComponent(`import { pathToFileURL } from 'node:url';
export async function resolve(spec, ctx, next) {
  const v = { 'manifold-3d': 'manifold-3d/current/manifold.js', proj4: 'proj4/current/proj4.esm.min.js', delaunator: 'delaunator/current/index.js', 'robust-predicates': 'robust-predicates/current/index.js' }[spec];
  if (v) return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor') + '/').href)} + v, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js'), { IfcEditor } = await imp('ifc-edit.js');
const D = await imp('daylight-bim.js'), SK = await imp('daylight-bim-sky.js');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + d + ')' : '')); };
const sha = (x) => createHash('sha1').update(x).digest('hex');
const quiet = async (f) => { const l = console.log; console.log = () => {}; try { return await f(); } finally { console.log = l; } };
const eng = await quiet(() => IfcModel.create(WebIFC, null));
await quiet(() => eng.load(new Uint8Array(fs.readFileSync(path.join(ROOT, 'fixtures/showcase/bimcraft-civic-ellipse-tower.ifc')))));
const ed = new IfcEditor(WebIFC, eng);
const t0 = performance.now();
const g = D.gatherRooms(WebIFC, ed.api, ed.mid, { keep: true });
const t1 = performance.now();
const wins = g.rooms.flatMap((r) => r.windows);
for (const x of wins) { x.prof = SK.profile(x, SK.frontTris(g.prods, x)); x.alpha = SK.obstructionAngle(x.prof); x.vsc = SK.vsc(x.prof); }
const t2 = performance.now();
console.log(`  gather ${Math.round(t1 - t0)} ms, sky ${Math.round(t2 - t1)} ms`);
ok(g.rooms.length === 145 && wins.length === 262, '145 rooms, 262 windows', g.rooms.length + ' / ' + wins.length);
const a = JSON.stringify(g.rooms.map((r) => [r.id, r.windows.map((x) => [x.id, x.theta.toFixed(6), x.area.toFixed(6)])]));
const b = JSON.stringify(wins.map((x) => [x.id, x.alpha, x.vsc, x.prof?.length ?? 0]));
ok(sha(a) === '2d32c8f155290971821f57ad958714e7c6bfc81d', 'every window\'s sky angle and glazed area are as before the change', sha(a));
ok(sha(b) === '53b1e7234e95db0dcb0b8af3347a4ccec1319c26', 'every window\'s obstruction angle and vertical sky component are as before the change', sha(b));
ok(t2 - t1 < 15000, 'the sky part of Calculate runs in under 15 s here (19 s before the change)', Math.round(t2 - t1) + ' ms');
console.log(`\ndaylight-speed-1111: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
