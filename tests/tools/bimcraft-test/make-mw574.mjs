/* SPDX-License-Identifier: Apache-2.0 */
/** MW.574's small inch-project sample (tmp/shots/mw574/mw574.ifc): a 100 ft wall, a supply duct 14×10 with a diffuser of 800 cfm and a cold water pipe
 *  with a load, for browser-mw574.mjs.   node tools/bimcraft-test/make-mw574.mjs */
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
const ROOT = '/var/www/CADCRAFT/getcadcraft.com', APP = ROOT + '/public_html/assets/apps/bimcraft/dev', V = ROOT + '/public_html/assets/vendor/';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  const m = { 'manifold-3d': 'manifold-3d/current/manifold.js', proj4: 'proj4/current/proj4.esm.min.js', delaunator: 'delaunator/current/index.js', 'robust-predicates': 'robust-predicates/current/index.js' };
  return m[spec] ? { url: ${JSON.stringify(pathToFileURL(V).href)} + m[spec], shortCircuit: true } : next(spec, ctx);
}`), import.meta.url);
(await import(APP + '/i18n.js')).init({ strings: JSON.parse(fs.readFileSync(APP + '/lang/en.json', 'utf8')) });
const WebIFC = await import(APP + '/ifc/api.js').catch(() => import(ROOT + '/lib/ifc/api.js'));
const { IfcModel } = await import(APP + '/ifc-model.js'), { IfcEditor } = await import(APP + '/ifc-edit.js');
const NM = await import(APP + '/new-model.js'), OPS = await import(APP + '/model-ops.js'), M = await import(APP + '/mep-model.js'), E = await import(APP + '/mep/equipment.js'),
  C = await import(APP + '/mep-calc.js'), { ModelWriter } = await import(APP + '/model-write.js'), { readPorts } = await import(APP + '/mep/ports.js');
const eng = await IfcModel.create(WebIFC, null);
await eng.load(new TextEncoder().encode(NM.newBuilding({ name: 'Ventilation', levels: NM.stackLevels(2, 3000, () => 'Level 1'), fileName: 'mw574.ifc', now: new Date('2026-12-08T12:00:00Z') })));
const ed = new IfcEditor(WebIFC, eng), w = () => new ModelWriter(WebIFC, ed.api, ed.mid), go = (op) => ed.modelChange(op, { label: 'x' });
const lvl = OPS.snapshotModel(ed).levels[0].guid;
// a room 5 by 4 m (four walls), a round duct 200 mm and one supply diffuser of 100 L/s inside the room
go(OPS.drawWalls({ storey: lvl, segs: [{ a: [0, 0], b: [5000, 0] }, { a: [5000, 0], b: [5000, 4000] }, { a: [5000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6' }));
go(M.placeRun({ storey: lvl, kind: 'duct', system: 'supply', shape: 'round', w: 200, flow: 0, points: [[-3000, 2000, 2700], [2500, 2000, 2700]] }));
const d = go(E.placeEquipment({ storey: lvl, kind: 'diffuser', values: { neck: 200, face: 600, system: 'supply' }, x: 2500, y: 2000, z: 2525, rot: 0, tag: 'D-1', name: 'diffuser' }));
go(C.setLoad([...d.made.keys()][0], { airflowLps: 100 }));
const dc = C.calcDucts(w(), { system: 'supply' });
console.log('duct', dc.ok, dc.res?.segs.map((s) => [s.size, s.flow, s.V]), dc.notes.map((n) => n.key));
fs.mkdirSync(ROOT + '/tmp/shots/mw574', { recursive: true });
fs.writeFileSync(ROOT + '/tmp/shots/mw574/mw574.ifc', ed.save());
console.log('wrote');
