#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
/**
 * browser-bim-fx1107.mjs — FX.1107 in the real lab page: a circular wall (two semicircles inside, four quadrants outside) with 16 radial partitions
 * that end exactly on the inner ring, written to an IFC here, opened on the page; the page must find 17 rooms (16 wedges and the disc).
 * With --target use it opens the same file in the released build (/use/bimcraft): its answer is the reproduction and is reported, not counted.
 *   node tools/bimcraft-test/browser-bim-fx1107.mjs [--target lab|use] [--shots dir]        run as root
 */
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLab, REPO } from './bk-page.mjs';
const TARGET = process.argv.includes('--target') ? process.argv[process.argv.indexOf('--target') + 1] : 'lab';
const APP = path.join(REPO, 'public_html/assets/apps/bimcraft/dev');
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
register('data:text/javascript,' + encodeURIComponent(`import { pathToFileURL } from 'node:url';
export async function resolve(spec, ctx, next) { if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true }; return next(spec, ctx); }`), import.meta.url);
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js'), { IfcEditor } = await imp('ifc-edit.js'), OPS = await imp('model-ops.js'), N = await imp('new-model.js');

// the model, made as a person would: levels, the rings (arc walls), then the partitions
const quiet = async (f) => { const l = console.log; console.log = () => {}; try { return await f(); } finally { console.log = l; } };
const eng = await quiet(() => IfcModel.create(WebIFC, null));
await quiet(() => eng.load(new TextEncoder().encode(N.newBuilding({ name: 'Ring', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'ring.ifc', now: new Date('2026-12-11T12:00:00Z') }))));
const ed = new IfcEditor(WebIFC, eng);
const storey = OPS.snapshotModel(ed).levels[0].guid;
const ring = (R, k, typeKey) => Array.from({ length: k }, (_, i) => { const a0 = 2 * Math.PI * i / k, a1 = 2 * Math.PI * (i + 1) / k; return { a: [R * Math.cos(a0), R * Math.sin(a0)], b: [R * Math.cos(a1), R * Math.sin(a1)], bulge: Math.tan(Math.PI * 2 / k / 4) }; });
ed.modelChange(OPS.drawWalls({ storey, segs: ring(10000, 2), typeKey: 'int-100', height: 3000 }));
ed.modelChange(OPS.drawWalls({ storey, segs: ring(14000, 4), typeKey: 'ext-300', height: 3000 }));
ed.modelChange(OPS.drawWalls({ storey, segs: Array.from({ length: 16 }, (_, i) => { const a = 2 * Math.PI * (i + .37) / 16; return { a: [10000 * Math.cos(a), 10000 * Math.sin(a)], b: [14000 * Math.cos(a), 14000 * Math.sin(a)] }; }), typeKey: 'int-100', height: 3000 }));
const FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bim-fx1107-')), 'ring-partitions.ifc');
fs.writeFileSync(FILE, ed.save());

const L = await openLab({ tag: 'bimfx1107', units: 'mm', viewport: { width: 1600, height: 1000 }, url: TARGET === 'use' ? '/use/bimcraft?space=paper' : '/lab/bimcraft?space=paper' });
const { page } = L;
let reproduced = null;
const check = (c, m, d = '') => { if (TARGET === 'use') { if (!c) { reproduced = m; console.log('  SEEN ' + m + (d ? ' (' + d + ')' : '')); } else console.log('  ok   ' + m); } else L.ok(c, m, d); };
try {
  await page.setInputFiles('[data-file]', FILE);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length >= 22, null, { timeout: 120000 });
  await L.settled();
  const r = await page.evaluate(() => { const S = window.bimcraftPlan.state; return { walls: S.data.walls.length, curved: S.data.walls.filter((w) => w.bulge).length, rooms: S.loops.rooms.map((x) => Math.round(x.area / 1e6)) }; });
  check(r.walls === 22 && r.curved === 6, 'the page read the 22 walls (6 of them arcs)', JSON.stringify(r));
  check(r.rooms.length === 17, 'the page finds 17 rooms: 16 wedges and the disc', JSON.stringify(r.rooms));
  check(r.rooms.filter((a) => a >= 15 && a <= 20).length === 16 && r.rooms.some((a) => a >= 300), 'sixteen of about 17 m2 and one of about 311 m2', JSON.stringify(r.rooms));
  await L.shot('fx1107-' + TARGET);
} catch (e) { L.ok(false, 'the run stopped: ' + e.message); await L.shot('fx1107-stopped'); }
const rc = L.done();
await L.close();
if (TARGET === 'use') console.log(reproduced ? 'reproduced on the released build: ' + reproduced : 'not reproduced on the released build');
process.exit(TARGET === 'use' ? 0 : rc);
