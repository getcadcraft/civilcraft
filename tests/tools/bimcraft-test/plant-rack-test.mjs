#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * plant-rack-test.mjs: the pipe rack as IFC steel (0.13 FX.745 P6a, plantsteel-bim.js). DOM-free; runs the BimCraft modules in Node on a new IFC4 building and on the
 * IFC2x3 Duplex sample: an IfcElementAssembly with one IfcColumn / IfcBeam / IfcMember per generated member, the analysis reading every one of them, the same elements
 * kept (by GlobalId) when the rack changes, undo, removal, no dangling references.     node tools/bimcraft-test/plant-rack-test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
register('data:text/javascript,' + encodeURIComponent(`import { pathToFileURL } from 'node:url';
export async function resolve(spec, ctx, next) {
  if (/^[A-Za-z]:/.test(spec)) return { url: pathToFileURL(spec).href, shortCircuit: true };
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  if (spec === 'proj4') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/proj4/current/proj4.esm.min.js')).href)}, shortCircuit: true };
  if (spec === 'delaunator') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/delaunator/current/index.js')).href)}, shortCircuit: true };
  if (spec === 'robust-predicates') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/robust-predicates/current/index.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const own = path.join(APP, 'ifc/api.js');
const WebIFC = await import(fs.existsSync(own) ? own : path.join(ROOT, 'lib/ifc/api.js'));
const { IfcModel } = await import(path.join(APP, 'ifc-model.js'));
const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
const OPS = await import(path.join(APP, 'model-ops.js'));
const PB = await import(path.join(APP, 'plantsteel-bim.js'));
const AB = await import(path.join(APP, 'analysis-bim.js'));
const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
const N = await import(path.join(APP, 'new-model.js'));
const P = await import(path.join(APP, 'plantsteel/plantsteel.js'));
const quiet = (fn) => async (...a) => { const log = console.log, warn = console.warn, err = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(...a); } finally { console.log = log; console.warn = warn; console.error = err; } };

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' (' + extra + ')' : '')); } };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
const dangling = (txt) => {
  const have = new Set(), bad = [];
  for (const m of txt.matchAll(/^#(\d+)\s*=/gm)) have.add(m[1]);
  for (const line of txt.split('\n')) { if (!/^#\d+\s*=/.test(line)) continue; for (const m of line.replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g)) if (!have.has(m[1])) bad.push(m[1]); }
  return bad;
};

async function suite(label, getEditor) {
  console.log('== ' + label);
  const { ed, level } = await getEditor();
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const rec = P.clean({ ...P.defaults('rack'), origin: [1000, 2000, 0] });
  const expected = P.countMembers(rec);
  ok(expected === 44, 'the generator makes 44 members for the default rack');
  ed.modelChange(PB.placePlant({ storey: level.guid, rec }));
  let plants = PB.readPlants(W());
  ok(plants.length === 1 && plants[0].kind === 'rack' && plants[0].parts.length === 44, 'one rack, 44 parts in its assembly', JSON.stringify(plants.map((p) => p.parts.length)));
  const cls = (id) => ed.api.GetLine(ed.mid, id, false).constructor.name;
  const count = (c) => plants[0].parts.filter((p) => cls(p.id) === c).length;
  ok(count('IfcColumn') === 10 && count('IfcBeam') === 26 && count('IfcMember') === 8, 'IfcColumn 10, IfcBeam 26, IfcMember 8 (braces)', [count('IfcColumn'), count('IfcBeam'), count('IfcMember')].join(','));
  ok(cls(plants[0].id) === 'IfcElementAssembly', 'the assembly is an IfcElementAssembly');
  const ps = W().readPset(plants[0].id, PB.PLANT_PSET);
  ok(ps && ps.Kind === 'rack' && JSON.parse(ps.Record).bays.length === 4, 'the record is kept in CadCraft_PlantSteel');
  const w0 = W();
  const tier = plants[0].parts.find((p) => p.key === 'B-T1-2');
  ok(tier && /^Tier beam B-T1-2$/.test(String(ed.api.GetLine(ed.mid, tier.id, false).Name.value)), 'a tier beam is an IfcBeam named "Tier beam B-T1-2"', tier ? ed.api.GetLine(ed.mid, tier.id, false).Name.value : '');
  ok(w0.readPset(tier.id, PB.MEMBER_PSET)?.Key === 'B-T1-2' && w0.readPset(tier.id, PB.MEMBER_PSET)?.Plant === plants[0].guid, 'its CadCraft_PlantMember names the rack and the key');
  // the analysis finds every member
  const eng = AB.readFrameElements(WebIFC, ed.api, ed.mid);
  const mine = eng.elements.filter((e) => plants[0].parts.some((p) => p.guid === e.gid));
  ok(mine.length === 44, 'analysis reads all 44 members (IfcBeam, IfcColumn, IfcMember)', mine.length + ' of ' + eng.elements.length + '; skipped ' + JSON.stringify(eng.skipped.slice(0, 3)));
  const by = (t) => mine.filter((e) => e.type === t).length;
  ok(by('column') === 10 && by('beam') === 26 && by('brace') === 8, 'analysis types: 10 columns, 26 beams, 8 braces', [by('column'), by('beam'), by('brace')].join(','));
  const col = mine.find((e) => e.gid === plants[0].parts.find((p) => p.key === 'C-3-B').guid);
  const L1 = ed.api; void L1;
  // C-3-B: x = 1000 + 12000, y = 2000 + 3000, from the level up 6000
  const lo = col.a[2] < col.b[2] ? col.a : col.b, hi = col.a[2] < col.b[2] ? col.b : col.a;
  ok(near(lo[0], 13000, 1) && near(lo[1], 5000, 1) && near(hi[2] - lo[2], 6000, 1), 'column C-3-B stands at (13000, 5000) and is 6000 high', JSON.stringify([lo, hi]));
  const beam = mine.find((e) => e.gid === plants[0].parts.find((p) => p.key === 'B-T2-1').guid);
  ok(near(Math.hypot(beam.b[0] - beam.a[0], beam.b[1] - beam.a[1]), 3000, 1) && near((beam.a[2] + beam.b[2]) / 2, lo[2] + 6000 - 150, 1), 'tier beam B-T2-1 spans the 3000 width, its axis half a section (IPE300: 150) under the top of steel');
  const sol = AB.analyseIfc(WebIFC, ed.api, ed.mid, { cases: [{ id: 'D', name: 'D', kind: 'dead', selfWeight: 1, loads: [] }], combos: [{ id: 'C1', name: 'D', factors: [{ case: 'D', f: 1 }] }], bases: 'pinned', beamEnds: 'pinned', braces: 'pinned', supports: [], ends: [] });
  ok(sol.frame && sol.frame.model && sol.sol && sol.sol.ok !== false, 'the analytical model is built and solves under self weight', sol.sol && sol.sol.error ? String(sol.sol.error) : Object.keys(sol).join());
  console.log('  analysis: ' + Object.keys(sol.frame.model).join(',') + ' members ' + (sol.frame.model.members?.length) + ' nodes ' + (sol.frame.model.nodes?.length));
  const saved0 = new TextDecoder().decode(ed.save());
  ok(dangling(saved0).length === 0, 'the saved file has no reference to a missing line');
  const sizeSteel = () => plants[0].parts.length;
  // change: bays 6 m -> 5 m: the same elements (GlobalIds) move
  const guids0 = new Map(plants[0].parts.map((p) => [p.key, p.guid]));
  const rec2 = P.clean({ ...rec, bays: [5000, 5000, 5000, 5000] });
  ed.modelChange(PB.changePlant(plants[0].guid, rec2));
  plants = PB.readPlants(W());
  ok(plants.length === 1 && plants[0].parts.length === 44 && plants[0].parts.every((p) => guids0.get(p.key) === p.guid), 'bays 6 m -> 5 m: the same 44 elements (GlobalIds kept by key)');
  const e2 = AB.readFrameElements(WebIFC, ed.api, ed.mid).elements.find((e) => e.gid === plants[0].parts.find((p) => p.key === 'C-3-B').guid);
  ok(near(Math.min(e2.a[0], e2.b[0]), 11000, 1), 'column C-3-B moved to x = 11000', String(e2.a[0]));
  // fewer bays: members go
  ed.modelChange(PB.changePlant(plants[0].guid, P.clean({ ...rec, bays: [5000, 5000, 5000] })));
  plants = PB.readPlants(W());
  ok(plants[0].parts.length === 36, 'three bays: 36 members, the rest removed', String(plants[0].parts.length));
  ok(dangling(new TextDecoder().decode(ed.save())).length === 0, 'no dangling reference after removing members');
  // undo
  ed.undo(); ed.undo(); ed.undo();
  plants = PB.readPlants(W());
  ok(plants.length === 0, 'three undos (placing, 5 m bays, 3 bays): no rack in the file');
  ed.redo(); ed.redo(); ed.redo();
  plants = PB.readPlants(W());
  ok(plants.length === 1 && plants[0].parts.length === 36, 'three redos: the three-bay rack is back');
  // remove
  ed.modelChange(PB.removePlants([plants[0].guid]));
  ok(PB.readPlants(W()).length === 0 && AB.readFrameElements(WebIFC, ed.api, ed.mid).elements.every((e) => !guids0.has(e.name)), 'removed: the rack and its members are gone');
  ok(dangling(new TextDecoder().decode(ed.save())).length === 0, 'no dangling reference after removing the rack');
  // an unknown section is refused
  let refused = null;
  try { ed.modelChange(PB.placePlant({ storey: level.guid, rec: P.clean({ ...P.defaults('rack'), columnSection: 'NOSUCH1' }) })); } catch (e) { refused = e.key || e.message; }
  ok(refused === 'struct.err.section', 'a section the catalogue lacks is refused with struct.err.section', String(refused));
  // a platform writes its members
  ed.modelChange(PB.placePlant({ storey: level.guid, rec: P.clean({ ...P.defaults('platform'), origin: [0, 0, 0], z: 3000 }) }));
  const pl = PB.readPlants(W());
  ok(pl.length === 1 && pl[0].kind === 'platform' && pl[0].parts.length === 11, 'a platform: 11 members');
}

const t0 = Date.now();
await suite('IFC4: a new building', async () => {
  const text = N.newBuilding({ name: 'Rack', levels: N.stackLevels(2, 4000, (i) => 'Level ' + (i + 1)), fileName: 'rack.ifc', now: new Date('2026-12-02T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng);
  return { ed, level: OPS.snapshotModel(ed).levels[0] };
});
const duplex = path.join(ROOT, '..', 'testfiles/samples/Ifc2x3_Duplex_Architecture.ifc');
if (fs.existsSync(duplex)) {
  await suite('IFC2x3: the Duplex sample', async () => {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new Uint8Array(fs.readFileSync(duplex)));
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, level: OPS.snapshotModel(ed).levels[0] };
  });
} else console.log('  (skipped: the IFC2x3 Duplex sample is not in this checkout)');
console.log(`plant-rack-test: ${pass} passed, ${fail} failed, ${Date.now() - t0} ms`);
process.exit(fail ? 1 : 0);
