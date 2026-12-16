/* SPDX-License-Identifier: Apache-2.0 */
/** FX.1215 (bf-fan-point): a small ventilation model for browser-bf-fan-1213b.mjs and the unit test: an air handler, a 300 x 200 main with two
 *  tee branches and three diffusers (150, 100 and 120 L/s), supply system. Writes tmp/shots/msg1213b-bf/bf.ifc.   node tools/bimcraft-test/make-bf-fan.mjs */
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
export async function build() {
  const eng = await IfcModel.create(WebIFC, null);
  await eng.load(new TextEncoder().encode(NM.newBuilding({ name: 'Fan point', levels: NM.stackLevels(1, 3000, () => 'Level 1'), fileName: 'bf.ifc', now: new Date('2026-12-13T12:00:00Z') })));
  const ed = new IfcEditor(WebIFC, eng), w = () => new ModelWriter(WebIFC, ed.api, ed.mid), go = (op) => ed.modelChange(op, { label: 'x' });
  const lvl = OPS.snapshotModel(ed).levels[0].guid;
  go(OPS.drawWalls({ storey: lvl, segs: [{ a: [-3000, -6000], b: [15000, -6000] }], typeKey: 'ext-2x6' }));
  // the air handler: measured at the origin, then placed so its supply outlet sits at (0, 0, 2700) where the main starts
  const ahuAt = (x, y, z) => go(E.placeEquipment({ storey: lvl, kind: 'ahu', values: { system: 'supply' }, x, y, z, rot: 0, tag: 'AHU-1', name: 'air handler' }));
  ahuAt(0, 0, 0);
  const o = readPorts(w()).find((p) => p.role === 'equipment' && p.kind === 'duct' && p.system === 'supply' && p.flow === 'SOURCE');
  if (!o) throw new Error('no supply outlet on the air handler');
  const at = o.at; ed.undo();
  const ahu = ahuAt(-at[0], -at[1], 2700 - at[2]);
  const run = (pts, w2 = 300, h2 = 200) => go(M.placeRun({ storey: lvl, kind: 'duct', system: 'supply', shape: 'rect', w: w2, h: h2, flow: 0, points: pts }));
  run([[0, 0, 2700], [12000, 0, 2700]]);
  run([[4000, 0, 2700], [4000, 4000, 2700]], 200, 150);
  run([[8000, 0, 2700], [8000, -3000, 2700]], 200, 150);
  const diff = (x, y, tag, lps) => { const d = go(E.placeEquipment({ storey: lvl, kind: 'diffuser', values: { neck: 200, face: 600, system: 'supply' }, x, y, z: 2525, rot: 0, tag, name: 'diffuser' })); go(C.setLoad([...d.made.keys()][0], { airflowLps: lps })); };
  diff(12000, 0, 'D-1', 150); diff(4000, 4000, 'D-2', 100); diff(8000, -3000, 'D-3', 120);
  void ahu;
  const dc = C.calcDucts(w(), { system: 'supply' });
  return { ed, w, calc: dc, bytes: ed.save() };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const m = await build();
  console.log('duct', m.calc.ok, m.calc.res?.segs.map((s) => [s.size, +(s.flow * 1000).toFixed(1), +s.V.toFixed(2)]), m.calc.rootGuid, 'fan Pa', m.calc.res?.fanPa, m.calc.notes.map((n) => n.key));
  fs.mkdirSync(ROOT + '/tmp/shots/msg1213b-bf', { recursive: true });
  fs.writeFileSync(ROOT + '/tmp/shots/msg1213b-bf/bf.ifc', m.bytes);
  console.log('wrote');
}
