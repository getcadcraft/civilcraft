#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * portalframe-test.mjs: the portal frame building (0.14 MW.393, portalframe.js + portalframe-bim.js). DOM-free: the generator's counts and geometry, then an IFC4 building: one
 * assembly, columns / beams / members / footings, grids and levels, edit to 5 bays (same elements kept), release, undo, the frame analysis.     node tools/bimcraft-test/portalframe-test.mjs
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
const PB = await import(path.join(APP, 'portalframe-bim.js'));
const AB = await import(path.join(APP, 'analysis-bim.js'));
const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
const N = await import(path.join(APP, 'new-model.js'));
const P = await import(path.join(APP, "portalframe.js"));
const LV = await import(path.join(APP, "model-levels.js"));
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

// ---- the generator (no IFC) ----
console.log('== generator');
const base = P.defaults();
const g = P.build(base);
ok(g.stats.frames === 5 && g.stats.columns === 10, '4 bays: 5 frames, 10 columns', JSON.stringify(g.stats));
ok(near(P.ridgeHeight(base), 4000 + 6000 * Math.tan(10 * Math.PI / 180), 0.01), 'ridge height = eave + span/2 * tan(slope)', String(g.stats.ridge));
ok(g.members.filter((m) => m.role === 'Rafter').length === 10 && g.members.filter((m) => m.role === 'Haunch').length === 10, '10 rafters, 10 haunch pieces');
ok(g.members.some((m) => m.role === 'Purlin') && g.members.some((m) => m.role === 'Girt') && g.members.some((m) => m.role === 'Roof brace') && g.members.some((m) => m.role === 'Wall brace'), 'purlins, girts, roof and wall bracing exist');
const braceBays = new Set(g.members.filter((m) => m.role === 'Wall brace').map((m) => m.key.split('-')[1]));
ok([...braceBays].sort().join() === '1,4', 'wall bracing only in the two end bays', [...braceBays].join());
ok(P.build({ ...base, braceFirst: false, braceLast: false }).members.every((m) => !/brace/i.test(m.role)), 'bracing off: no braces');
ok(P.build({ ...base, bays: 5 }).stats.columns === 12, '5 bays: 12 columns');
// ends meet on member axes: every end of a non-column member is on a column, rafter, purlin line or another end
const key = (p) => p.map((v) => Math.round(v)).join(',');
const ends = new Set(); for (const m of g.members) { ends.add(key(m.a)); ends.add(key(m.b)); }
const onAxis = (p, m) => { const a = m.a, b = m.b, ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], L2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2, t = (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L2; if (t < -1e-9 || t > 1 + 1e-9) return false; return Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]) < 1; };
let lonely = 0; for (const m of g.members) for (const p of [m.a, m.b]) { if (p[2] < 1) continue; const n = g.members.filter((q) => q !== m && onAxis(p, q)).length; if (!n) lonely++; }
ok(lonely === 0, 'every member end lands on another member axis', String(lonely));
const tr = P.build({ ...base, roof: 'truss' });
ok(tr.members.every((m) => !/^(Rafter|Haunch)$/.test(m.role)) && tr.members.some((m) => m.role === 'Top chord') && tr.members.some((m) => m.role === 'Bottom chord'), 'truss: chords instead of rafters');
let lonelyT = 0; for (const m of tr.members) for (const p of [m.a, m.b]) { if (p[2] < 1) continue; if (!tr.members.some((q) => q !== m && onAxis(p, q))) lonelyT++; }
ok(lonelyT === 0, 'truss ends all meet on axes', String(lonelyT));
const fl = P.build({ ...base, roof: 'truss', chord: 'flat', web: 'warren' });
ok(near(fl.stats.ridge, 5500) && fl.members.some((m) => m.role === 'Web'), 'flat top chord: ridge = eave + depth; warren webs');
ok(P.slopeFromText('1 in 6') > 9.4 && P.slopeFromText('1 in 6') < 9.5 && P.slopeFromText('12') === 12 && P.slopeFromText('x') === null, 'slope text: degrees or 1 in n');
ok(P.outline(base).length === 5 * 2 * 2 + 4 * 3 && P.outline({ ...base, span: 100 }).length === 0, 'the 3D outline: columns, rafters, eaves and ridge', String(P.outline(base).length));
ok(P.clean({ ...base, span: 100 }) === null && P.clean({ ...base, bays: 0 }) === null, 'a number out of range is refused');
ok(JSON.stringify(P.clean(JSON.parse(JSON.stringify(P.clean(base))))) === JSON.stringify(P.clean(base)), 'the record round-trips');
const turned = P.build({ ...base, origin: [1000, 2000], angle: 90 });
ok(near(turned.members[0].a[0], 1000) && near(turned.members[0].a[1], 2000), 'origin and angle turn the plan');

async function suite(label, getEditor) {
  console.log('== ' + label);
  const { ed, level } = await getEditor();
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const rec = P.clean(base);
  ed.modelChange(PB.placePortal({ storey: level.guid, rec }));
  let ps = PB.readPortals(W());
  ok(ps.length === 1 && ps[0].parts.length === g.members.length + 10, 'one building, its pieces and 10 footings aggregated', String(ps[0]?.parts.length));
  const cls = (id) => ed.api.GetLine(ed.mid, id, false).constructor.name;
  const count = (c) => ps[0].parts.filter((p) => cls(p.id) === c).length;
  ok(count('IfcColumn') === 10 && count('IfcFooting') === 10 && count('IfcBeam') === g.stats.beams && count('IfcMember') === g.stats.braces, 'IfcColumn 10, IfcFooting 10, IfcBeam, IfcMember counts', [count('IfcColumn'), count('IfcBeam'), count('IfcMember'), count('IfcFooting')].join());
  ok(cls(ps[0].id) === 'IfcElementAssembly', 'the assembly is an IfcElementAssembly');
  const lv = LV.readLevels(W());
  ok(lv.some((l) => l.name === 'Eave' && near(l.elevation, 4000, 1)) && lv.some((l) => l.name === 'Ridge' && near(l.elevation, g.stats.ridge, 1)), 'levels Eave and Ridge');
  const GR = await import(path.join(APP, 'model-grids.js'));
  const gr = GR.readGrids(W()).flatMap((x) => x.axes);
  ok(gr.length === 5 && ps[0].gridTags.length === 5, 'five grid lines, one per frame', String(gr.length));
  const elems = AB.readFrameElements(WebIFC, ed.api, ed.mid);
  const mine = elems.elements.filter((e) => ps[0].parts.some((p) => p.guid === e.gid));
  ok(mine.filter((e) => e.type === 'column').length === 10, 'analysis reads 10 columns', String(mine.length));
  const sol = AB.analyseIfc(WebIFC, ed.api, ed.mid, { cases: [{ id: 'D', name: 'D', kind: 'dead', selfWeight: 1, loads: [] }], combos: [{ id: 'C1', name: 'D', factors: [{ case: 'D', f: 1 }] }], bases: 'pinned', beamEnds: 'pinned', braces: 'pinned', supports: [] }, { name: 't' });
  ok(sol.frame && sol.frame.model, 'the analytical model is built', sol.sol && sol.sol.error ? String(sol.sol.error) : '');
  ok(dangling(new TextDecoder().decode(ed.save())).length === 0, 'no dangling reference');
  // edit to 5 bays
  const guids0 = new Map(ps[0].parts.map((p) => [p.key, p.guid]));
  ed.modelChange(PB.changePortal(ps[0].guid, P.clean({ ...rec, bays: 5 })));
  ps = PB.readPortals(W());
  const cols = ps[0].parts.filter((p) => cls(p.id) === 'IfcColumn').length;
  const lost = [...guids0].filter(([k]) => !/^(RB|WB)-/.test(k)).filter(([k, v]) => ps[0].parts.find((p) => p.key === k)?.guid !== v).map(([k]) => k);
  ok(cols === 12 && !lost.length, '5 bays: 12 columns; the old pieces keep their GlobalIds', cols + ' lost ' + lost.slice(0, 8).join());
  ok(GR.readGrids(W()).flatMap((x) => x.axes).length === 6, 'six grid lines now');
  ed.undo();
  ps = PB.readPortals(W());
  ok(ps.length === 1 && ps[0].parts.filter((p) => cls(p.id) === 'IfcColumn').length === 10, 'one undo: back to 4 bays (10 columns)');
  ed.redo();
  // truss
  ed.modelChange(PB.changePortal(PB.readPortals(W())[0].guid, P.clean({ ...rec, bays: 5, roof: 'truss' })));
  ps = PB.readPortals(W());
  ok(!ps[0].parts.some((p) => /^R-/.test(p.key)) && ps[0].parts.some((p) => /^TC-/.test(p.key)), 'truss: rafters replaced by chords and webs');
  ok(dangling(new TextDecoder().decode(ed.save())).length === 0, 'no dangling reference after the roof change');
  // release
  const n = ps[0].parts.length;
  ed.modelChange(PB.releasePortal(ps[0].guid));
  const after = AB.readFrameElements(WebIFC, ed.api, ed.mid);
  const sch = PB.portalSchedule(W());
  ok(sch.columns.length === 12 && sch.columns.every((c) => near(c.h, 4000, 1) && c._s.area > 0 && c._s.material === 'steel') && sch.beams.length === after.elements.filter((e) => e.type === 'beam').length && sch.beams.every((b) => b.netLen > 0 && b.typeName), 'the schedules list the released columns and beams with lengths', JSON.stringify([sch.columns.length, sch.beams.length, sch.columns[0]]));
  ok(PB.readPortals(W()).length === 0 && after.elements.filter((e) => e.type === 'column').length === 12, 'release: no building, 12 loose columns remain', String(n));
  { const bad = dangling(new TextDecoder().decode(ed.save())); ok(bad.length === 0, 'no dangling reference after release', bad.slice(0, 5).join() + ' ' + (bad.length ? new TextDecoder().decode(ed.save()).split('\n').filter((l) => new RegExp('#' + bad[0] + '\\b').test(l)).slice(0, 3).join(' | ').slice(0, 300) : '')); }
  // timber
  const tim = P.defaults('timber');
  ed.modelChange(PB.placePortal({ storey: level.guid, rec: P.clean({ ...tim, origin: [0, 20000] }) }));
  ok(PB.readPortals(W()).length === 1, 'a timber building is written (rectangular sections)');
  let refused = null;
  try { ed.modelChange(PB.placePortal({ storey: level.guid, rec: P.clean({ ...base, colSection: 'NOSUCH1' }) })); } catch (e) { refused = e.key || e.message; }
  ok(refused === 'struct.err.section', 'a section the catalogue lacks is refused', String(refused));
  const ss = PB.startSections(12000, 'steel'); ok(ss.frame === 'IPE240' || ss.frame === 'IPE220' || /^IPE/.test(ss.frame), 'starting section from the span: ' + ss.frame);
}
const t0 = Date.now();
await suite('IFC4: a new building', async () => {
  const text = N.newBuilding({ name: 'Shed', levels: N.stackLevels(2, 4000, (i) => 'Level ' + (i + 1)), fileName: 'shed.ifc', now: new Date('2026-12-12T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng);
  return { ed, level: OPS.snapshotModel(ed).levels[0] };
});
console.log(`portalframe-test: ${pass} passed, ${fail} failed, ${Date.now() - t0} ms`);
process.exit(fail ? 1 : 0);
