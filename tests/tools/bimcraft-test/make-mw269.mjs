/* SPDX-License-Identifier: Apache-2.0 */
/** MW.269's small inch-project sample (tmp/shots/mw269/mw269.ifc): a 100 ft wall, a supply duct 14×10 with a diffuser of 800 cfm and a cold water pipe
 *  with a load, for browser-mw269.mjs.   node tools/bimcraft-test/make-mw269.mjs */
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
await eng.load(new TextEncoder().encode(NM.newBuilding({ name: 'Inch MEP', levels: NM.stackLevels(1, 3048, () => 'Level 1'), fileName: 'mw269.ifc', now: new Date('2026-12-08T12:00:00Z') })));
const ed = new IfcEditor(WebIFC, eng), w = () => new ModelWriter(WebIFC, ed.api, ed.mid), go = (op) => ed.modelChange(op, { label: 'x' });
const lvl = OPS.snapshotModel(ed).levels[0].guid;
go(OPS.drawWalls({ storey: lvl, segs: [{ a: [0, 6000], b: [30480, 6000] }], typeKey: 'ext-2x6' }));
go(M.placeRun({ storey: lvl, kind: 'duct', system: 'supply', shape: 'rect', w: 355.6, h: 254, flow: 0, points: [[0, 0, 2700], [6000, 0, 2700]] }));
const d = go(E.placeEquipment({ storey: lvl, kind: 'diffuser', values: { neck: 254, face: 600, system: 'supply' }, x: 6000, y: 0, z: 2525, rot: 0, tag: 'D-1', name: 'diffuser' }));
go(C.setLoad([...d.made.keys()][0], { airflowLps: 800 * 0.4719474432 }));
go(M.placeRun({ storey: lvl, kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points: [[0, 2000, 2400], [8000, 2000, 2400]], slope: 0 }));
// a pump as the source at the pipe's near end and one at its far end drawing 20 gpm: measured first, then moved so their ports sit on the pipe
const pumpAt = (x, y, z, tag) => go(E.placeEquipment({ storey: lvl, kind: 'pump', values: { system: 'cw' }, x, y, z, rot: 0, tag, name: 'pump ' + tag }));
pumpAt(0, 0, 0, 'probe');
const port = (flow) => readPorts(w()).find((p) => p.role === 'equipment' && p.kind === 'pipe' && p.system === 'cw' && p.flow === flow).at;
const out = port('SOURCE'), inn = port('SINK');
ed.undo();
pumpAt(-out[0], 2000 - out[1], 2400 - out[2], 'P-1');
const load = pumpAt(8000 - inn[0], 2000 - inn[1], 2400 - inn[2], 'P-2');
go(C.setLoad([...load.made.keys()][0], { flowLps: 20 * 3.785411784 / 60 }));
const dc = C.calcDucts(w(), { system: 'supply', imperial: true }), pc = C.calcPipes(w(), { system: 'cw', imperial: true, opts: { availKpa: 400, minKpa: 100 } });
console.log('duct', dc.ok, dc.res?.segs.map((s) => [s.size, s.flow, s.V]), dc.notes.map((n) => n.key));
console.log('pipe', pc.ok, pc.key || '', pc.res?.segs.map((s) => [s.size, s.flow, s.V, s.dp]), pc.notes.map((n) => n.key));
fs.mkdirSync(ROOT + '/tmp/shots/mw269', { recursive: true });
fs.writeFileSync(ROOT + '/tmp/shots/mw269/mw269.ifc', ed.save());
console.log('wrote');
