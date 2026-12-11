#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-plant-hangers-model.mjs — the Plant add-on's shared hangers (FX.855) in a real BimCraft model in Node: web-ifc, the real add-on loader, no browser.
 *   node tools/addons-test/test-plant-hangers-model.mjs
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
const HM = await A('lib/hanger-model.js');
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


ed.modelChange(MEP.placeRun({ storey: L0, kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '4', points: [[1000, 1000, 3000], [9000, 1000, 3000]] }), { label: 'pipe' });
ed.modelChange(MEP.placeRun({ storey: L0, kind: 'duct', system: 'supply', shape: 'rect', w: 600, h: 300, points: [[1000, 2000, 3100], [9000, 2000, 3100]] }), { label: 'duct' });
const A0 = await imp('addons.js'), BA = await imp('addons/bimcraft-api.js');
const mem = new Map(), storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
let status = '';
const started = await BA.startAddons({ editor: () => ed, model: () => ({ properties: async () => null }), name: () => 'hangers.ifc', selection: () => [], select: () => {}, afterEdit: () => {}, status: (x) => { status = x; }, openIfc: async () => {},
  base: pathToFileURL(path.join(APP, 'addons') + '/').href, importer: (u) => import(u), storage, verify: async () => false, bundledOnly: false, noGlobal: true,
  fetchJson: async (u) => (/\/index\.json$/.test(u) ? { addons: ['plant'] } : (() => { try { return JSON.parse(fs.readFileSync(fileURLToPath(u), 'utf8')); } catch { return null; } })()), packages: A0.packageStore(null) });
await started.loader.setEnabled('plant', true);
ok(started.list().find((x) => x.id === 'plant')?.state === 'active', 'the Plant add-on is active');
const wait = (ms = 1600) => new Promise((r) => setTimeout(r, ms));
const hangers = () => HM.readHangers(w()).sort((a, b) => a.def.s - b.def.s);
const world = (id) => { const M = ed.api.GetWorldTransformMatrix(ed.mid, ed.api.GetLine(ed.mid, id, false).ObjectPlacement.value); return [M[12], M[13], M[14]].map((v) => Math.round(v)); };

// no duct spacing typed: the duct is left out and said so
await started.runCommand('plant:place-hangers'); await wait(600);
ok(hangers().length > 0 && hangers().every((h) => h.def.arr === 'rod' && h.def.runs.length === 1) && /Left out/.test(status), 'without a duct spacing the lone pipe gets rod hangers and the duct is named', status);
const rodsN = hangers().length;
ed.undo(); ok(hangers().length === 0, 'one undo takes them all away');
ed.redo(); ok(hangers().length === rodsN, 'redo brings them back');
ed.undo();

// with a duct spacing: one trapeze for both
const key = [...mem.keys()].find((k) => k.endsWith('hanger-settings')) || null;
ok(key === null, 'no hanger settings stored yet');

const store = (name, value) => { const probe = [...mem.keys()].find((k) => k.includes('plant')); mem.set(probe ? probe.replace(/[^:]+$/, name) : 'cc-addon:bimcraft:plant:' + name, JSON.stringify(value)); };
store('hanger-settings', { ductSpacing: 2500, sheetT: 0.8, fy: 235, deflRatio: 200, anchorN: 4, anchorV: 4, connCap: 5 });
const c0 = changes(), h0 = hist();
await started.runCommand('plant:place-hangers'); await wait(600);
let hs = hangers();
ok(hs.length >= 4 && hs.every((h) => h.def.arr === 'trapeze' && h.def.runs.length === 2) && changes() === c0 + 1, 'trapezes shared by the pipe and the duct, in one step: ' + hs.length, status);
const h1 = hist(), grew = (k) => (h1[k] || 0) - (h0[k] || 0);
ok(grew('IFCELEMENTASSEMBLY') === hs.length && grew('IFCDISCRETEACCESSORY') > 0 && grew('IFCMECHANICALFASTENER') === 2 * hs.length, 'one assembly per hanger with its parts and its two anchors', JSON.stringify([grew('IFCELEMENTASSEMBLY'), grew('IFCDISCRETEACCESSORY')]));
ok(hs.every((h) => h.parts.length >= 8 && h.def.mark) && new Set(hs.map((h) => h.def.mark)).size < hs.length, 'parts aggregated; alike hangers share a mark', JSON.stringify(hs.map((h) => [h.def.mark, h.parts.length])));
ok(MEP.readRuns(w()).length === 2, 'the hangers are not read as pipe or duct runs');
ok(JSON.stringify(world(hs[0].id).slice(0, 1)) === '[1300]' && world(hs[0].id)[2] === 2943, 'the first stands 300 mm in, its channel under the pipe', JSON.stringify(world(hs[0].id)));
const el = ed.api.GetLine(ed.mid, hs[0].parts[0], false);
ok(!!el.Representation, 'a part has a body');

// move the pipe sideways: the hangers follow on their own
const pipe = () => MEP.readRuns(w()).find((r) => r.kind === 'pipe');
started.changed('edit'); await wait(900);
ed.modelChange(MEP.changeRun(pipe().guid, { points: [[1000, 700, 3000], [9000, 700, 3000]] }), { label: 'move' });
const guids = hs.map((h) => h.guid).join();
started.changed('edit'); await wait(1800);
hs = hangers();
ok(hs.map((h) => h.guid).join() === guids && hs.every((h) => world(h.id)[1] === 700 && !h.orphan), 'the pipe moved: every hanger was rebuilt on it and kept its GlobalId', JSON.stringify(hs.map((h) => world(h.id))));
const before = hist().IFCDISCRETEACCESSORY;
await started.runCommand('plant:update-hangers'); await wait(400);
ok(/0 rebuilt/.test(status) && hist().IFCDISCRETEACCESSORY === before, 'a second update changes nothing', status);

// the controller over the same model: new parts on every hanger, and the hangers as restraints of the pipe stress check
{
  const UI = await A('lib/hangers-ui.js'), SUI = await A('lib/supports-ui.js'), EN = await A('lib/engineering.js'), OPS2 = OPS;
  const PS = await imp('process/equip/pipestress.js');
  const bag = new Map([['hanger-settings', { ductSpacing: 2500, sheetT: 0.8 }]]);
  const runsRaw = () => MEP.readRuns(w()).map((r) => ({ ...r, storey: w().guidOf(r.storey) }));
  const api = { storage: { get: (k) => bag.get(k), set: (k, v) => bag.set(k, v) }, mep: { runs: runsRaw }, model: { current: () => ({ name: 'x.ifc' }), levels: () => [{ guid: L0, height: 4500 }], read: (fn) => fn(w()),
    write: async (label, fn) => { let value; ed.modelChange(OPS2.op((ww) => { value = fn(ww); return { id: null, ids: [] }; }), { label, verb: '' }); return { value }; } } };
  const C = UI.makeHangers(api, () => {}), SUP = SUI.makeSupports(api, () => {});
  SUP.extra = () => C.stations();
  C.saveParts({ rod: { size: 'M12', cls: '8.8', cut: false } });
  const n0 = changes(), ids0 = hangers().map((h) => h.guid).join();
  const n = await C.applyParts();
  ok(n === hangers().length && changes() === n0 + 1 && hangers().every((h) => h.def.rod.size === 'M12' && h.def.rod.cls === '8.8') && hangers().map((h) => h.guid).join() === ids0, 'Use these parts on every hanger: one step, same GlobalIds', JSON.stringify([n, changes() - n0]));
  const p = EN.pickRun(runsRaw(), SUP.restraints(), SUP.load());
  const inner = p.merge.supports.slice(1, -1);
  ok(p && p.picked.length === hangers().length + 2 && p.picked.every((g) => g.startsWith('hanger:')) && p.merge.supports[0].type === 'anchor' && p.merge.supports.at(-1).type === 'anchor' && inner.every((x) => x.type === 'rest' && x.mu === 0), 'the pipe stress input takes the hangers as restraints without friction, between the two end anchors', JSON.stringify(p && p.merge.supports));
  const r = PS.analyse({ ...p.merge, material: { E: 200000, alpha: 1.2e-5, Sh: 138, Sc: 138 }, Thot: 60, P: 0 });
  ok(EN.reactionsOf(r, p.picked)?.length === p.picked.length, 'and the stress check solves with them');
}

// the pipe goes: the hangers anchored on it are flagged
ed.modelChange(MEP.removeRuns([pipe().guid]), { label: 'remove pipe' });
started.changed('edit'); await wait(1800);
ok(hangers().every((h) => h.orphan), 'with their anchor run gone the hangers are flagged', JSON.stringify(hangers().map((h) => h.orphan)));
const saved = new TextDecoder().decode(ed.save());
ok(/CadCraft_MepHanger/.test(saved) && /MEP hanger channel/.test(saved), 'the hangers are in the saved IFC');
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
