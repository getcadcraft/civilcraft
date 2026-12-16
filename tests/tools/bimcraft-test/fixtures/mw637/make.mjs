#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.637: writes faces.ifc, the model of browser-mw637.mjs: a walled room with a floor over it (its underside), a pitched roof, and a free column east of it.
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js');
const { IfcEditor } = await imp('ifc-edit.js');
const OPS = await imp('model-ops.js');
const N = await imp('new-model.js');
const W = await imp('model-walls.js'), S = await imp('model-slabs.js'), C = await imp('model-columns.js');
const l = console.log, warn = console.warn; console.log = console.warn = () => {};
const eng = await IfcModel.create(WebIFC, null);
await eng.load(new TextEncoder().encode(N.newBuilding({ name: 'Faces', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'faces.ifc', now: new Date('2026-12-14T12:00:00Z') })));
const ed = new IfcEditor(WebIFC, eng);
const levels = () => OPS.snapshotModel(ed).levels;
const run = (fn) => ed.modelChange(OPS.op((w) => { fn(w); return { id: 0, ids: [] }; }));
const ring = [[0, 0], [6000, 0], [6000, 5000], [0, 5000]];
// the walls are DRAWN walls (drawWalls writes their body too): addWall alone leaves a wall with no geometry, which the wall snap cannot find
for (const i of [0, 1]) ed.modelChange(OPS.drawWalls({ storey: levels()[i].guid, segs: ring.map((a, k) => ({ a, b: ring[(k + 1) % 4] })), typeKey: 'int-2x4', height: i ? 1200 : 2700 }));
run((w) => S.addFloor(w, { storey: levels()[1].id, seed: [3000, 2500], thickness: 300 }));
run((w) => S.addRoof(w, { storey: levels()[1].id, seed: [3000, 2500], pitch: 35, gables: [] }));
ed.modelChange(C.placeColumns({ storey: levels()[0].guid, points: [[9000, 2000]], width: 500, depth: 500, height: 3000, shape: 'rect', material: 'concrete' }));
fs.writeFileSync(path.join(HERE, 'faces.ifc'), ed.save());
console.log = l; console.warn = warn;
console.log('wrote faces.ifc');
