/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-analytical-fixture.mjs — IFC files for the browser check of the analytical model in the file (0.15 MW.634):
 *   loads.ifc              only analytical records: two cases (dead with own weight and an area load on the slab; live with a part line load and a point load),
 *                          one combination 1.2 / 1.6, a spring support, a slab and a wall as plates
 *   temp.ifc               the same plus a temperature load written by hand (another program's kind)
 *   node tools/frame/make-analytical-fixture.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(ROOT, 'public_html/assets/apps'), BC = path.join(APPS, 'bimcraft/dev'), DC = path.join(APPS, 'detailcraft/dev');
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const bl = (f) => import(pathToFileURL(path.join(BC, f)).href), dl = (f) => import(pathToFileURL(path.join(DC, f)).href);
(await bl('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(BC, 'lang/en.json'), 'utf8')) });
(await dl('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(DC, 'lang/en.json'), 'utf8')) });
const W = await bl('ifc/api.js');
const { IfcEditor } = await bl('ifc-edit.js'), { IfcModel } = await bl('ifc-model.js'), AI = await bl('analytical-ifc.js');
const { cleanFrame } = await bl('frame/frame-model.js');
const { writeIfc } = await dl('ifc.js'), { build } = await dl('build.js'), { markParts, markFootings } = await dl('marks.js'), { bendingSchedule } = await dl('rebar.js'), { sampleModel } = await dl('sample.js');
const st = JSON.parse(JSON.stringify(sampleModel().state || sampleModel()));
st.members = []; st.connections = [];   // no beams or columns: the analytical records are the model
const built = build(st), marks = markParts(built, { perPhase: false });
marks.footingMark = markFootings(st.footings, { perPhase: false });
const bytes = new TextEncoder().encode(writeIfc(st, built, marks, bendingSchedule(st.footings), { now: new Date('2026-10-16T00:00:00Z') }));
const model = new IfcModel(W, new W.IfcAPI());
await model.load(bytes);
const ed = new IfcEditor(W, model);
const rigid = [false, false, false, false, false, false];
const mat = { id: 'g1', name: 'Steel', E: 200000, G: 77000, rho: 7850 }, con = { id: 'g2', name: 'Concrete', E: 30000, G: 12500, rho: 2400 };
const nodes = [['a', 0, 0, 0], ['b', 6000, 0, 0], ['c', 6000, 4000, 0], ['d', 0, 4000, 0], ['e', 0, 0, 3000], ['f', 6000, 0, 3000], ['g', 6000, 4000, 3000]].map(([id, x, y, z]) => ({ id, x, y, z }));
const fm = cleanFrame({ format: 'cadcraft-frame', version: 1, name: 'Fixture', nodes, materials: [mat, con], sections: [{ id: 's1', name: 'S', A: 1e4, Iy: 1e8, Iz: 1e8, J: 1e6 }],
  members: [['B1', 'e', 'f'], ['B2', 'f', 'g'], ['C1', 'a', 'e'], ['C2', 'b', 'f']].map(([id, i, j]) => ({ id, i, j, section: 's1', material: 'g1', rel: { i: rigid, j: rigid } })),
  supports: [{ node: 'a', fix: [true, true, true, true, true, true] }, { node: 'b', fix: [true, true, false, false, false, false], k: [0, 0, 5000, 0, 2e9, 0] }, { node: 'g', fix: [false, false, true, false, false, false] }],
  plates: [{ id: 'Slab1', nodes: ['a', 'b', 'c', 'd'], t: 200, material: 'g2' }, { id: 'Wall1', nodes: ['a', 'b', 'f', 'e'], t: 150, material: 'g2' }],
  cases: [{ id: 'D', name: 'Dead', kind: 'dead', selfWeight: 1, loads: [{ type: 'udl', member: 'B1', dir: 'Z', w: -5 }, { type: 'area', plate: 'Slab1', dir: 'Z', p: -0.002 }] },
    { id: 'L', name: 'Live', kind: 'live', selfWeight: 0, loads: [{ type: 'udl', member: 'B1', dir: 'Z', w: -4, a: 1000, b: 4000 }, { type: 'point', member: 'B1', dir: 'Z', P: -12000, a: 5000 }] }],
  combos: [{ id: 'C1', name: '1.2D + 1.6L', factors: [{ case: 'D', f: 1.2 }, { case: 'L', f: 1.6 }] }] }).model;
ed.modelChange(AI.writeAnalyticalIfc({ model: fm }), { label: 'fixture' });
const OUT = path.join(ROOT, 'tools/bimcraft-test/fixtures/analytical');   // kept with the browser test, which also runs on the GPU workstation
fs.mkdirSync(OUT, { recursive: true });
const saved = ed.save();
fs.writeFileSync(path.join(OUT, 'loads.ifc'), saved);
const txt = new TextDecoder().decode(saved);
const caseId = txt.match(/#(\d+)=IFCSTRUCTURALLOADCASE\(/)[1], node = txt.match(/#(\d+)=IFCSTRUCTURALPOINTCONNECTION\('[^']*',[^,]*,'a'/)[1];
fs.writeFileSync(path.join(OUT, 'temp.ifc'), txt.replace(/ENDSEC;\s*END-ISO-10303-21;\s*$/, `#990001=IFCSTRUCTURALLOADTEMPERATURE('Temp',20.,$,$);\n#990002=IFCSTRUCTURALPOINTACTION('3vB2YO$MX4xv5uCqZZG05x',$,'T1',$,$,$,$,#990001,.GLOBAL_COORDS.,$);\n#990003=IFCRELCONNECTSSTRUCTURALACTIVITY('3vB2YO$MX4xv5uCqZZG05y',$,$,$,#${node},#990002);\n#990004=IFCRELASSIGNSTOGROUP('3vB2YO$MX4xv5uCqZZG05z',$,$,$,(#990002),$,#${caseId});\nENDSEC;\nEND-ISO-10303-21;\n`));
console.log('wrote loads.ifc and temp.ifc in', OUT, saved.length, 'bytes');
