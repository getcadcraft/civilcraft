#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-plant-supports-model.mjs — the Plant add-on's pipe supports written into a real BimCraft model in Node (0.13 FX.746): web-ifc, no browser.
 *   node tools/addons-test/test-plant-supports-model.mjs
 * supports written, marks, moved with the run, orphans, reactions, removal, ONE undo step each; the 1.7 analysis calls (read + provideLoads) on a rack of steel.
 */
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
register('data:text/javascript,' + encodeURIComponent(`import { pathToFileURL } from 'node:url';
export async function resolve(spec, ctx, next) {
  if (/^[A-Za-z]:/.test(spec)) return { url: pathToFileURL(spec).href, shortCircuit: true };
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  if (spec === 'proj4') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/proj4/current/proj4.esm.min.js')).href)}, shortCircuit: true };
  if (spec === 'delaunator') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/delaunator/current/index.js')).href)}, shortCircuit: true };
  if (spec === 'robust-predicates') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/robust-predicates/current/index.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const WebIFC = await import(pathToFileURL(path.join(APP, 'ifc/api.js')).href);
const { IfcModel } = await imp('ifc-model.js');
const { IfcEditor } = await imp('ifc-edit.js');
const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), MEP = await imp('mep-model.js'), MB = await imp('model-beams.js'), MC = await imp('model-columns.js');
const { ModelWriter } = await imp('model-write.js');
const MORE = await imp('addons/bimcraft-api-more.js');
const AB = await imp('analysis-bim.js');
const A = (f) => import(pathToFileURL(path.join(APP, 'addons/plant', f)).href);
const CORE = await A('lib/core.js'); CORE.setT(CORE.lookupFrom(JSON.parse(fs.readFileSync(path.join(APP, 'addons/plant/lang/en.json'), 'utf8'))));
const SM = await A('lib/support-model.js'), SU = await A('lib/supports.js'), RN = await A('lib/runs.js'), SPL = await A('lib/support-place.js'), LD = await A('lib/support-loads.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const quiet = (fn) => async (...a) => { const log = console.log, warn = console.warn; console.log = () => {}; console.warn = () => {}; try { return await fn(...a); } finally { console.log = log; console.warn = warn; } };
const eng = await quiet(IfcModel.create)(WebIFC, null);
const text0 = N.newBuilding({ name: 'Supports', levels: N.stackLevels(2, 4500, (i) => 'Level ' + (i + 1)), fileName: 'supports.ifc', now: new Date('2026-12-02T12:00:00Z') });
await quiet((b) => eng.load(b))(new TextEncoder().encode(text0));
const ed = new IfcEditor(WebIFC, eng);
const L0 = OPS.snapshotModel(ed).levels[0].guid;
const w = () => new ModelWriter(ed.W, ed.api, ed.mid);
const changes = () => ed.changes.length;
const hist = () => { const txt = new TextDecoder().decode(ed.save()), h = {}; for (const m of txt.slice(txt.indexOf('DATA;')).matchAll(/^#\d+\s*=\s*(IFC[A-Z0-9]+)\(/gm)) h[m[1]] = (h[m[1]] || 0) + 1; return h; };

// a run and the handle moreApi wants
ed.modelChange(MEP.placeRun({ storey: L0, kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '4', points: [[1000, 1000, 3000], [7000, 1000, 3000]] }), { label: 'run' });
const runs = () => MEP.readRuns(w()).map((r) => RN.fromMep({ ...r, storey: w().guidOf(r.storey) })).filter(Boolean);
const run = runs()[0];
ok(run && run.guid && run.storey === L0 && run.od > 100, 'a pipe run is in the model, its storey is carried by fromMep', JSON.stringify(run && [run.guid, run.storey, run.od]));
const commit = async (op, label) => ed.modelChange(op, { label, verb: '' });
const h = { needEditor: () => ed, writer: w, commit, addonName: 'Plant', id: 'plant', track: () => {}, toolHub: MORE.makeToolHub() };
const api = MORE.moreApi(h);
const write = (label, fn) => { const n = changes(); let value; const op = OPS.op((ww) => { value = fn(ww); return { id: null, ids: [] }; }); ed.modelChange(op, { label, verb: '' }); return { steps: changes() - n, value }; };
const read = (fn) => fn(w());

// writing four supports in ONE step
const mk = (type, s, o = {}) => ({ sup: SU.cleanSupport({ type, s, ...o }), run: { guid: run.guid, storey: run.storey, points: run.points, od: run.od } });
let r = write('four supports', (ww) => { const g = [mk('fixed', 0), mk('sliding', 2000), mk('sliding', 4000), mk('guide', 6000)].map((x) => SM.writeSupport(ww, x).guid); SM.remark(ww, [{ guid: run.guid, size: '4' }]); return g; });
ok(r.steps === 1 && r.value.length === 4, 'four supports in ONE change');
let sup = read((ww) => SM.readSupports(ww)).sort((a, b) => a.s - b.s);
ok(sup.length === 4 && sup.map((x) => x.type).join() === 'fixed,sliding,sliding,guide' && sup.every((x) => x.run === run.guid && x.storey === L0), 'read back: type, s, run and storey', JSON.stringify(sup.map((x) => [x.type, x.s])));
ok(sup[1].mark === sup[2].mark && sup[0].mark !== sup[1].mark && new Set(sup.map((x) => x.mark)).size === 3, 'marks: the two sliding share one', JSON.stringify(sup.map((x) => x.mark)));
const el = ed.api.GetLine(ed.mid, sup[0].id, false);
ok(el.Name.value === sup[0].mark + ' fixed' && el.Tag.value === sup[0].mark && !!el.Representation, 'name and tag carry the mark; a body is there', el.Name.value);
const world = (id) => { const M = ed.api.GetWorldTransformMatrix(ed.mid, ed.api.GetLine(ed.mid, id, false).ObjectPlacement.value); return [M[12], M[13], M[14]].map((v) => Math.round(v)); };
ok(JSON.stringify(sup.map((x) => world(x.id)[0])) === '[1000,3000,5000,7000]' && sup.every((x) => world(x.id)[1] === 1000 && world(x.id)[2] === 3000), 'they stand on the run');
ok(hist().IFCDISCRETEACCESSORY === 4, 'four IFCDISCRETEACCESSORY in the file');

// the run moves
ed.modelChange(MEP.changeRun(run.guid, { points: [[1000, 1500, 3000], [6000, 1500, 3000]] }), { label: 'move' });
const run2 = runs()[0];
ok(run2.points[0][1] === 1500, 'the run moved');
r = write('update', (ww) => SM.moveSupports(ww, runs().map((x) => ({ guid: x.guid, points: x.points }))));
ok(r.steps === 1 && r.value.moved === 3 && r.value.orphans === 1, 'update: three moved, one past the end', JSON.stringify(r.value));
sup = read((ww) => SM.readSupports(ww)).sort((a, b) => a.s - b.s);
ok(sup.slice(0, 3).every((x) => world(x.id)[1] === 1500 && !x.orphan) && sup[3].orphan, 'three follow the run to y = 1500; the last is flagged');
// reactions
r = write('reactions', (ww) => SM.setReactions(ww, sup[0].id, { weight: [0, 0, 123, 0, 0, 0], thermal: [1, 2, 3, 0, 0, 0] }));
ok(r.steps === 1 && read((ww) => SM.readSupports(ww)).find((x) => x.id === sup[0].id).reactions.weight[2] === 123, 'reactions written onto a support and read back');
// remove: one step, undo and redo
r = write('remove', (ww) => { SM.removeSupports(ww, [sup[3].id]); });
ok(r.steps === 1 && hist().IFCDISCRETEACCESSORY === 3, 'a support removed in one step');
ed.undo(); ok(hist().IFCDISCRETEACCESSORY === 4, 'undo puts it back'); ed.redo(); ok(hist().IFCDISCRETEACCESSORY === 3, 'redo removes it');
// the run goes: its supports are orphans
ed.modelChange(MEP.removeRuns([run.guid]), { label: 'remove run' });
r = write('update', (ww) => SM.moveSupports(ww, runs().map((x) => ({ guid: x.guid, points: x.points }))));
ok(r.value.orphans === 3 && r.value.moved === 0, 'with the run gone all three are orphans');

// steel and the 1.7 analysis calls
const lv = OPS.snapshotModel(ed).levels;
ed.modelChange(MC.placeColumns({ storey: L0, points: [[3000, 2000], [3000, 5000]], shape: 'steel', material: 'steel', section: 'W10X49', height: 3000 }), { label: 'columns' });
ed.modelChange(MB.placeBeams({ storey: L0, segs: [{ a: [3000, 2000], b: [3000, 5000] }], shape: 'steel', material: 'steel', section: 'W12X26', height: 3000 }), { label: 'beam' });
const got = api.analysis.read();
const beam = got.elements.find((e) => e.type === 'beam');
ok(got.settings === null && got.elements.length === 3 && beam && beam.a[0] === 3000 && Math.abs(beam.a[2] - (3000 - beam.size / 2)) < 20, 'analysis.read: three steel members, the beam\'s axis half a section under its top', JSON.stringify(beam));
const c0 = changes();
const res = await api.analysis.provideLoads('plant', [{ id: 'PIPE-W', name: 'Pipe weight', kind: 'dead', loads: [{ type: 'node', at: [3000, 3500, beam.a[2]], F: [0, 0, -1500, 0, 0, 0] }] }, { id: 'PIPE-T', name: 'Pipe thermal', kind: 'live', loads: [] }]);
ok(changes() === c0 + 1 && res.cases === 2 && res.loads === 1, 'provideLoads: ONE undo step', JSON.stringify(res));
let an = AB.readAnalysis(ed.W, ed.api, ed.mid);
ok(an && an.cases.map((c) => c.id).join() === 'D,L,PIPE-W,PIPE-T' && an.cases[0].selfWeight === 1 && an.cases[2].kind === 'dead' && an.cases[3].kind === 'live' && an.cases[2].loads[0].F[2] === -1500, 'the analysis keeps its Dead and Live and gains PIPE-W (dead) and PIPE-T (live)', JSON.stringify(an && an.cases.map((c) => [c.id, c.kind])));
await api.analysis.provideLoads('plant', [{ id: 'PIPE-W', name: 'Pipe weight', kind: 'dead', loads: [{ type: 'node', at: [3000, 3500, beam.a[2]], F: [0, 0, -2500, 0, 0, 0] }] }]);
an = AB.readAnalysis(ed.W, ed.api, ed.mid);
ok(an.cases.map((c) => c.id).join() === 'D,L,PIPE-W,PIPE-T' && an.cases.find((c) => c.id === 'PIPE-W').loads[0].F[2] === -2500, 'a second push replaces the case with the same id where it stands and leaves the others');
let bad = ''; try { await api.analysis.provideLoads('Bad Owner', [{ id: 'x' }]); } catch (e) { bad = e.message; }
ok(/short id/.test(bad), 'a bad owner is refused', bad);
const rd = api.analysis.read();
ok(rd.settings && rd.settings.cases.some((c) => c.id === 'PIPE-W'), 'analysis.read now returns the settings with the pipe cases');
const solved = AB.analyseIfc(ed.W, ed.api, ed.mid, an);
const sw = solved.sol.results['case:PIPE-W'];
ok(solved.sol.ok && sw && Math.abs([...sw.reactions].filter((_, i) => i % 6 === 2).reduce((s, v) => s + v, 0) - 2500) < 1, 'the analysis solves it: the column bases carry the 2500 N of PIPE-W', solved.sol.ok ? '' : JSON.stringify(solved.sol.error));

// the add-on itself, started by BimCraft's real loader over this model: a run that moves takes its supports with it, with no click
{
  const A0 = await imp('addons.js'), BA = await imp('addons/bimcraft-api.js');
  const mem = new Map(), storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  let status = '';
  const started = await BA.startAddons({ editor: () => ed, model: () => ({ properties: async () => null }), name: () => 'supports.ifc', selection: () => [], select: () => {}, afterEdit: () => {}, status: (x) => { status = x; }, openIfc: async () => {},
    base: pathToFileURL(path.join(APP, 'addons') + '/').href, importer: (u) => import(u), storage, verify: async () => false, bundledOnly: false, noGlobal: true,
    fetchJson: async (u) => (/\/index\.json$/.test(u) ? { addons: ['plant'] } : (() => { try { return JSON.parse(fs.readFileSync(fileURLToPath(u), 'utf8')); } catch { return null; } })()), packages: A0.packageStore(null) });
  await started.loader.setEnabled('plant', true);
  ok(started.list().find((x) => x.id === 'plant')?.state === 'active', 'the Plant add-on is active over this model');
  ed.modelChange(MEP.placeRun({ storey: L0, kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '4', points: [[1000, 4000, 3000], [9000, 4000, 3000]] }), { label: 'run 3' });
  const r3 = runs().find((x) => x.points[0][1] === 4000);
  write('supports', (ww) => { [mk('fixed', 0), mk('sliding', 4000), mk('sliding', 8000)].forEach((x) => SM.writeSupport(ww, { ...x, run: { guid: r3.guid, storey: r3.storey, points: r3.points, od: r3.od } })); SM.remark(ww, [{ guid: r3.guid, size: '4' }]); });
  started.changed('edit');   // the app's own edits end with this: the add-on remembers the runs as they are
  await new Promise((rz) => setTimeout(rz, 700));
  const mine = () => read((ww) => SM.readSupports(ww)).filter((x) => x.run === r3.guid).sort((a, b) => a.s - b.s);
  ed.modelChange(MEP.changeRun(r3.guid, { points: [[1000, 4500, 3000], [9000, 4500, 3000]] }), { label: 'move run 3' });
  const n0 = changes();
  started.changed('edit');
  await new Promise((rz) => setTimeout(rz, 1500));
  ok(mine().every((x) => world(x.id)[1] === 4500) && changes() === n0 + 1, 'the run moved: its three supports followed on their own in ONE step', JSON.stringify([mine().map((x) => world(x.id)), changes() - n0]));
  ed.modelChange(MEP.changeRun(r3.guid, { points: [[1000, 4500, 3000], [5000, 4500, 3000]] }), { label: 'shorten run 3' });
  started.changed('edit');
  await new Promise((rz) => setTimeout(rz, 1500));
  ok(mine().filter((x) => x.orphan).length === 1 && mine().find((x) => x.orphan).s === 8000, 'the run is shortened: the support past its end is flagged');
  started.runCommand('plant:update-supports');
  await new Promise((rz) => setTimeout(rz, 500));
  ok(/Supports updated/.test(status), 'the command Update supports reports', status);
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
