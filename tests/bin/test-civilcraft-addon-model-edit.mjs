#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-addon-model-edit.mjs — TZ-002: CivilCraft's gated add-on model write API, file stamp,
 * deactivation cleanup and the model-edit-demo add-on, DOM-free in Node against the real Project and addons.js.
 *   node bin/test-civilcraft-addon-model-edit.mjs [--verbose]
 *
 * Runs the nine mandatory checks named in TZ-002 §7 plus trust/invalid-argument regressions.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);

// Minimal page shim: Project / addons.js / civil-addon-host.js are DOM-optional, but sharedApi listens on window.
function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
const winListeners = new Map();
const win = {
  localStorage: memStorage(),
  addEventListener(k, fn) { if (!winListeners.has(k)) winListeners.set(k, new Set()); winListeners.get(k).add(fn); },
  removeEventListener(k, fn) { winListeners.get(k)?.delete(fn); },
  dispatchEvent(ev) { for (const fn of [...(winListeners.get(ev.type) || [])]) { try { fn(ev); } catch { /* listener */ } } return true; },
};
globalThis.window = win;
globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, removeEventListener() {}, documentElement: { setAttribute() {}, getAttribute: () => null } };
let p, api, cleanups;
win.ccAddonModel = { current: () => ({ name: p?.state?.name || '' }), read: (fn) => fn(p) };

const ADDONS = await imp('addons.js');
const API = await imp('addons/civilcraft-api.js');
const HOST = await imp('civil-addon-host.js');
const { Project } = await imp('project.js');
const DEMO_MANIFEST = JSON.parse(fs.readFileSync(path.join(APP, 'addons/model-edit-demo/addon.json'), 'utf8'));
const DEMO = await import(pathToFileURL(path.join(APP, 'addons/model-edit-demo/main.js')).href);

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const section = (s) => console.log('\n== ' + s);
const changedEvent = () => win.dispatchEvent({ type: 'cc-addon-model-changed', detail: {} });

// The AL.6 seam as civilcraft.js:1033-1050 wires it (Project.stamp + ccAddonsFile.offer).
let stampCalls = [], offerCalls = [];
win.ccAddonsFile = {
  stamp(doc, ids) { stampCalls.push({ doc, ids }); return doc; },
  offer(doc, el) { offerCalls.push(doc); return el; },
};
Project.stamp = (p) => {
  const tmp = { addons: { ...(p.usesAddons || {}) } };
  try { win.ccAddonsFile.stamp(tmp, []); } catch { /* courtesy */ }
  return Object.keys(tmp.addons).length ? tmp.addons : null;
};

function world(n = 3) {
  const p = new Project(), pts = [];
  let k = 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pts.push({ n: String(k++), x: i * 10, y: j * 10, z: 100 + i + j, d: 'GND' });
  p.setPoints(pts, 'grid');
  // civilcraft.js's refresh() dispatches this event on every p.touch('change'); mirror it in Node.
  p.on(() => win.dispatchEvent({ type: 'cc-addon-model-changed', detail: {} }));
  return p;
}

function makeApi(raw, getProject) {
  const checked = ADDONS.checkManifest(raw, { app: 'civilcraft', apiVersion: '1.5' });
  if (!checked.ok) throw new Error('bad test manifest: ' + checked.reason + ' ' + checked.detail);
  const addon = { id: checked.manifest.id, manifest: checked.manifest, source: 'bundled' };
  const cleanups = [];
  const base = {
    version: '1.5', app: { slug: 'civilcraft', name: 'CivilCraft' }, addon: { ...addon },
    t: (k) => k, url: (u) => u, storage: memStorage(), onDeactivate: (fn) => cleanups.push(fn), log() {}, help() {},
  };
  const registry = { importers: new Map(), exporters: new Map(), listeners: new Set(), changed() {} };
  return { api: API.civilApi(ADDONS.sharedApi(base, addon, registry), addon, { getProject }), addon, cleanups, registry };
}

const WRITER = { id: 'test-writer', name: 'Test writer', version: '1.2.3', apps: ['civilcraft'], api: '1.5', license: 'Apache-2.0', entry: './main.js', permissions: ['model.edit'] };
const READER = { ...WRITER, id: 'test-reader', permissions: [] };

// ------------------------------------------------------------------------------------------------ 1
section('addon-model-edit-permission-gated');
{
  const checkedDemo = ADDONS.checkManifest(DEMO_MANIFEST, { app: 'civilcraft', apiVersion: '1.5' });
  ok(checkedDemo.ok && checkedDemo.manifest.permissions.includes('model.edit') && checkedDemo.manifest.default === 'off',
    'demo manifest is valid, asks for model.edit, defaults off', checkedDemo);
  p = world();
  const reader = makeApi(READER, () => p);
  const writes = ['edit', 'editPointTable', 'editPoints', 'editGis', 'editGisPoints', 'setTin', 'undo', 'redo', 'nextId'];
  ok(writes.every((k) => reader.api.model[k] === undefined), 'no model.edit → no write methods', writes.filter((k) => reader.api.model[k] !== undefined));
  ok(['current', 'read', 'onChange'].every((k) => typeof reader.api.model[k] === 'function'), 'no model.edit → current/read/onChange remain');
  const writer = makeApi(WRITER, () => p);
  ok(writes.every((k) => typeof writer.api.model[k] === 'function'), 'model.edit → every gated write method present');
  ok(reader.api.model.current().name === p.state.name && reader.api.model.read((q) => q) === p, 'the shared read host still works');
  api = writer.api; cleanups = writer.cleanups;
}

// ------------------------------------------------------------------------------------------------ 2
section('addon-model-edit-point-table-one-undo-step');
{
  p = world();
  ({ api, cleanups } = makeApi(WRITER, () => p));
  let refreshes = 0, events = 0, dirty = 0;
  p.on(() => { refreshes++; if (p.dirty) dirty++; });
  win.addEventListener('cc-addon-model-changed', () => events++);
  const steps = p.undoStack.length, version = p.version, n0 = p.points.length, name0 = p.state.name;
  const r = api.model.editPointTable('add a point', (ed, s) => {
    ed.add([{ n: '99', x: 100, y: 100, z: 150, d: 'GND' }]);
    s.name = 'Edited site';
  });
  ok(r === true && p.undoStack.length === steps + 1, 'one editPointTable call = exactly one undo step');
  ok(p.undoStack[p.undoStack.length - 1].label === 'addon.test-writer: add a point', 'step labelled with the add-on id');
  ok(p.points.length === n0 + 1 && p.points.some((q) => q.n === '99') && p.state.name === 'Edited site', 'point and state both changed');
  ok(p.eg().surface && p.eg().surface.nT > 0, 'the surface rebuilt from the new points');
  ok(refreshes === 1 && events === 1 && dirty === 1 && p.version === version + 1, 'refresh(), model-changed, autosave dirty and version each fired once', { refreshes, events, dirty });
  const undone = api.model.undo();
  ok(undone === 'addon.test-writer: add a point' && p.points.length === n0 && p.state.name === name0, 'undo returns the previous state in one step');
  ok(api.model.redo() === undone && p.points.length === n0 + 1, 'redo restores the point');
  winListeners.get('cc-addon-model-changed').clear();
}

// ------------------------------------------------------------------------------------------------ 3
section('addon-model-edit-state-rollback-on-throw');
{
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((kk) => [kk, x[kk]])) : x));
  const snap = (p) => ({ json: canon(p.state), n: p.points.length, gis: canon([...p.gisFeatures]), undo: p.undoStack.length, version: p.version, uses: canon(p.usesAddons || {}) });
  const cases = [
    ['edit', (a) => a.model.edit('bad', (s) => { s.name = 'half'; throw new Error('boom'); })],
    ['editPointTable', (a) => a.model.editPointTable('bad', (ed, s) => { ed.add([{ n: 'x', x: 1, y: 2, z: 3, d: 'd' }]); s.name = 'half'; throw new Error('boom'); })],
    ['editPoints', (a) => a.model.editPoints('bad', (pts, s) => { s.name = 'half'; pts.push({ n: 'x', x: 1, y: 2, z: 3, d: 'd' }); throw new Error('boom'); })],
    ['editGis', (a) => a.model.editGis('bad', (map, s) => { s.name = 'half'; map.set('g1', [{ g: null, p: {} }]); throw new Error('boom'); })],
    ['editGisPoints', (a) => a.model.editGisPoints('bad', (map, s, ed) => { s.name = 'half'; ed.add([{ n: 'x', x: 1, y: 2, z: 3, d: 'd' }]); throw new Error('boom'); })],
    ['setTin', (a) => a.model.setTin('bad', { pts: [], faces: [], from: 'test' }, (s) => { s.name = 'half'; throw new Error('boom'); })],
  ];
  for (const [name, call] of cases) {
    p = world();
    ({ api } = makeApi(WRITER, () => p));
    const before = snap(p);
    let threw = false;
    try { call(api); } catch (e) { threw = e.message === 'boom'; }
    ok(threw && JSON.stringify(snap(p)) === JSON.stringify(before), name + ': throw leaves state and undoStack untouched');
  }
  // invalid arguments are rejected before Project is touched
  p = world(); ({ api } = makeApi(WRITER, () => p));
  const before = snap(p);
  const bad = [
    ['empty label', () => api.model.edit('', () => {})],
    ['long label', () => api.model.edit('x'.repeat(121), () => {})],
    ['non-string label', () => api.model.edit(42, () => {})],
    ['non-function fn', () => api.model.editPointTable('ok', 5)],
    ['bad opts.keys', () => api.model.edit('ok', () => {}, { keys: 'k:surface' })],
    ['bad opts.settle', () => api.model.edit('ok', () => {}, { settle: 'yes' })],
    ['bad tin', () => api.model.setTin('ok', [1, 2])],
    ['bad nextId', () => api.model.nextId(7)],
  ];
  for (const [name, call] of bad) {
    let type = '';
    try { call(); } catch (e) { type = e.name; }
    ok(type === 'TypeError' && JSON.stringify(snap(p)) === JSON.stringify(before), 'rejects ' + name + ' with TypeError and no edit');
  }
  // a single bad hint in opts.keys must not push an undo step either (when Project.verifyHints is on, as in tests)
  Project.verifyHints = true;
  let hintThrew = false;
  try { api.model.editPointTable('ok', (ed, s) => { ed.add([{ n: '9', x: 0, y: 0, z: 0, d: 'd' }]); s.name = 'Missed by hint'; }, { keys: ['k:seq'] }); } catch (e) { hintThrew = /history hint/.test(e.message); }
  Project.verifyHints = false;
  ok(hintThrew && JSON.stringify(snap(p)) === JSON.stringify(before), 'invalid opts.keys hint is rejected by Project without a step');
}

// ------------------------------------------------------------------------------------------------ 4
section('addon-model-edit-gis-and-tin-undo');
{
  p = world(); ({ api } = makeApi(WRITER, () => p));
  const okGis = api.model.editGis('add feature', (map) => { map.set('g1', [{ g: null, p: { NAME: 'A' } }]); return map; });
  ok(okGis === true && p.undoStack.length === 1 && p.gisFeatures.get('g1').length === 1 && p.gisFeatures.size === 1, 'editGis: one step, one feature');
  api.model.undo();
  ok(p.gisFeatures.size === 0, 'editGis undo removes the feature');

  const okBoth = api.model.editGisPoints('point and gis', (map, s, ed) => {
    ed.add([{ n: '77', x: 50, y: 50, z: 12, d: 'GND' }]);
    map.set('g2', [{ g: { t: 'pt', c: [50, 50] }, p: {} }]);
    return map;
  });
  ok(okBoth === true && p.undoStack.length === 1 && p.points.length === 10 && p.gisFeatures.has('g2'), 'editGisPoints: one step for points + GIS');
  api.model.undo();
  ok(p.points.length === 9 && !p.gisFeatures.has('g2'), 'editGisPoints undo reverts points and GIS together');

  const tin = { pts: [[0, 0, 1]], faces: [[0, 0, 0]], from: 'test' };
  const name0 = p.state.name;
  const okTin = api.model.setTin('set tin', tin, (s) => { s.name = 'From TIN'; });
  ok(okTin === true && p.undoStack.length === 1 && p.state.surface.tin === tin && p.state.name === 'From TIN', 'setTin: one step for TIN + state');
  api.model.undo();
  ok(p.state.surface.tin === null && p.state.name === name0, 'setTin undo restores both');
  ok(api.model.nextId('demo') === 'demo1' && api.model.nextId('demo') === 'demo2', 'nextId hands out sequential ids');
  p.undoStack = []; p.redoStack = [];
  ok(api.model.undo() === null && api.model.redo() === null, 'undo/redo return null when their stacks are empty');
}

// ------------------------------------------------------------------------------------------------ 5
section('addon-model-edit-label-attribution-and-no-project-leak');
{
  p = world(); ({ api } = makeApi(WRITER, () => p));
  const forbidden = ['undoStack', 'redoStack', 'setPoints', 'emit', 'touch', 'change', 'editPointTable', 'h'];
  const inspect = (args) => args.every((x) => x !== p && !(x && typeof x === 'object' && forbidden.some((k) => k in x)));
  const calls = [
    ['edit', () => api.model.edit('label', (s) => { s.name = 'a'; return inspect([s]); })],
    ['editPointTable', () => api.model.editPointTable('label', (ed, s) => { s.name = 'b'; return inspect([ed, s]); })],
    ['editPoints', () => api.model.editPoints('label', (pts, s) => { s.name = 'c'; return inspect([pts, s]) && pts; })],
    ['editGis', () => api.model.editGis('label', (map, s) => { s.name = 'd'; inspect([map, s]); return map; })],
    ['editGisPoints', () => api.model.editGisPoints('label', (map, s, ed) => { s.name = 'e'; inspect([map, s, ed]); return map; })],
    ['setTin', () => api.model.setTin('label', { pts: [], faces: [], from: 'test' }, (s) => { s.name = 'f'; return inspect([s]); })],
  ];
  for (const [name, call] of calls) {
    const steps = p.undoStack.length;
    const r = call();
    ok(r === true && p.undoStack.length === steps + 1 && p.undoStack[steps].label === 'addon.test-writer: label',
      name + ': attributed to add-on and no Project object in the callback');
  }
  ok(api.model.read((q) => q) === p, 'read(fn) is still the backwards-compatible reader (documented read-only)');
}

// ------------------------------------------------------------------------------------------------ 6
section('addon-model-edit-stamps-uses-addons');
{
  p = world(); ({ api } = makeApi(WRITER, () => p));
  stampCalls = []; offerCalls = [];
  api.model.editPointTable('stamp me', (ed) => ed.add([{ n: '5', x: 200, y: 200, z: 1, d: 'GND' }]));
  ok(p.usesAddons['test-writer'] === '1.2.3' && stampCalls.length === 1, 'usesAddons records { id: version } and Project.stamp ran');
  const saved = JSON.parse(JSON.stringify(p.toJSON()));
  const reopened = Project.fromJSON(saved).project;
  ok(reopened.usesAddons['test-writer'] === '1.2.3', 'saved file carries usesAddons');
  win.ccAddonsFile.offer({ addons: reopened.usesAddons }, {});
  ok(offerCalls.length === 1 && offerCalls[0].addons['test-writer'] === '1.2.3', 'offerAddons sees the add-on on a reopened file');
}

// ------------------------------------------------------------------------------------------------ 7
section('addon-model-edit-deactivate-cleanup');
{
  p = world();
  const storage = memStorage(), packages = ADDONS.packageStore();
  let publishedBeforeStart = false, activated = null, cleanupsCalled = 0, listenerCalls = 0;
  const fetchJson = async (u) => {
    if (u.endsWith('/addons/index.json')) { publishedBeforeStart = !!win.ccAddons; return { addons: ['write-check'] }; }
    if (u.endsWith('/write-check/addon.json')) return { ...WRITER, id: 'write-check', name: 'Write check' };
    return null;
  };
  const importer = async () => ({ activate(a) {
    activated = a;
    a.model.onChange(() => listenerCalls++);
    a.onDeactivate(() => cleanupsCalled++);
  } });
  const cc = await HOST.bootCivilAddons({ getProject: () => p, base: 'https://test.invalid/addons/', fetchJson, importer, storage, packages, pkgCache: false });
  ok(publishedBeforeStart && win.ccAddons === cc, 'window.ccAddons is published before loader.start()');
  ok(cc.list().some((x) => x.id === 'write-check' && x.state === 'active'), 'bundled add-on activates without a signature');
  ok(activated && typeof activated.model.editGisPoints === 'function', 'activated add-on received the gated write API');
  activated.model.edit('before off', (s) => { s.name = 'Kept edit'; });
  const steps = p.undoStack.length, changes = listenerCalls;
  await cc.loader.setEnabled('write-check', false);
  changedEvent();
  ok(cleanupsCalled === 1 && listenerCalls === changes, 'deactivation ran its cleanup and removed the onChange listener');
  ok(p.state.name === 'Kept edit' && p.undoStack.length === steps && p.usesAddons['write-check'] === '1.2.3', 'user edits are not rolled back on deactivation');
}

// ------------------------------------------------------------------------------------------------ 8
section('addon-model-edit-demo-end-to-end');
{
  p = world(3);
  const reader = makeApi(READER, () => p);   // a second add-on without permission must stay read-only
  let onChangeFires = 0;
  const { api: demoApi, cleanups: demoCleanups } = makeApi(DEMO_MANIFEST, () => p);
  const realOnChange = demoApi.model.onChange;
  demoApi.model.onChange = (fn) => realOnChange((why) => { onChangeFires++; return fn(why); });
  const deactivate = DEMO.activate(demoApi);
  ok(typeof deactivate === 'function' && demoCleanups.length > 0, 'demo activate() registers UI and cleanup');
  ok(reader.api.model.editGisPoints === undefined, 'demo coexists with read-only add-ons');

  const steps0 = p.undoStack.length;
  ok(DEMO.createDemoSite(demoApi) === false, 'create without confirm does nothing');
  ok(DEMO.createDemoSite(demoApi, { confirm: true }) === true, 'confirmed create applies the edit');
  const st = DEMO.demoStats(demoApi);
  ok(p.undoStack.length === steps0 + 1 && p.undoStack[steps0].label === 'addon.model-edit-demo: create demo site',
    'Create demo site = one attributed undo step', p.undoStack[steps0]?.label);
  ok(st.points === 25 && st.features === 1 && p.points.filter((q) => q.d === 'demo').length === 25, '5×5 demo points and one boundary feature', st);
  ok(p.points.filter((q) => q.d === 'demo').every((q) => /^demo\d+$/.test(q.n)) && p.points.filter((q) => q.d !== 'demo').length === 9,
    'demo point ids come from nextId("demo") and user points are intact');
  const demoLayer = p.state.gis.layers.find((l) => l.name === 'demo-site');
  const feat = p.gisFeatures.get(demoLayer?.id)?.[0];
  ok(!!demoLayer && /^g\d{1,16}$/.test(demoLayer.id) && !!feat && !!ADDONS.cleanAddonData(JSON.parse(feat.p.xd))?.['model-edit-demo'],
    'demo-site layer and cleanAddonData xd stamp survive in the model');
  ok(p.usesAddons['model-edit-demo'] === DEMO_MANIFEST.version && stampCalls.length > 0, 'file stamped with model-edit-demo');
  ok(onChangeFires >= 1, 'panel change listener fired on model change', onChangeFires);
  changedEvent();
  ok(onChangeFires >= 2, 'model-changed event updates the panel subscription');

  const before = DEMO.demoStats(demoApi);
  ok(DEMO.createDemoSite(demoApi, { confirm: true }) === false && p.undoStack.length === steps0 + 1 && JSON.stringify(DEMO.demoStats(demoApi)) === JSON.stringify(before),
    'repeat Create demo site is idempotent (no extra step or duplicates)');
  const saved = JSON.parse(JSON.stringify(p.toJSON()));
  const reopened = Project.fromJSON(saved).project;
  ok(reopened.gisFeatures.get(demoLayer.id)?.length === 1 && reopened.usesAddons['model-edit-demo'] === DEMO_MANIFEST.version,
    'demo data and stamp survive save/reopen');
  deactivate(); for (const fn of demoCleanups) fn();
  changedEvent();
  const firesAfter = onChangeFires;
  changedEvent();
  ok(onChangeFires === firesAfter, 'deactivation removes the demo onChange subscription');
  ok(p.undoStack.length === steps0 + 1 && p.points.filter((q) => q.d === 'demo').length === 25, 'demo data stays in the model after deactivation');
}
// ------------------------------------------------------------------------------------------------ 9
section('addon-model-edit-demo-clear-isolation');
{
  p = world(3);
  ({ api } = makeApi(DEMO_MANIFEST, () => p));
  // User's own point and GIS feature on another layer, plus an edit on the surface.
  p.change('user point', (s) => { (s.surface.edits ||= []).push({ k: 'add', x: 5, y: 5, z: 999 }); });
  p.gisFeatures.set('g9', [{ g: { t: 'pt', c: [1, 2] }, p: { NAME: 'User feature' } }]);
  DEMO.createDemoSite(api, { confirm: true });
  const steps = p.undoStack.length;
  ok(DEMO.clearDemoSite(api) === true && p.undoStack.length === steps + 1 && p.undoStack[steps].label === 'addon.model-edit-demo: clear demo site',
    'Clear demo site = one attributed undo step');
  const st = DEMO.demoStats(api);
  ok(st.points === 0 && st.features === 0, 'demo points and demo-site features are gone', st);
  ok(p.points.length === 9 && p.points.every((q) => q.d === 'GND'), 'all user points are intact');
  ok(p.gisFeatures.get('g9')?.length === 1 && p.gisFeatures.get('g9')[0].p.NAME === 'User feature', 'user GIS features on other layers are intact');
  ok(p.state.surface.edits?.length === 1, 'user surface edits are intact');
  api.model.undo();
  ok(DEMO.demoStats(api).points === 25 && DEMO.demoStats(api).features === 1 && p.gisFeatures.get('g9')?.length === 1,
    'undo of Clear restores demo data without touching user data');
}

// ------------------------------------------------------------------------------------------------ 10
section('addon-model-edit-trust-unsigned-package');
{
  const packages = ADDONS.packageStore();
  await packages.put({ id: 'rogue', manifest: { ...WRITER, id: 'rogue', name: 'Rogue' }, files: {}, signature: null });
  win.localStorage.removeItem('cc-addons-dev');
  const fetchJson = async (u) => (u.endsWith('/addons/index.json') ? { addons: [] } : null);
  const cc = await HOST.bootCivilAddons({ getProject: () => world(), base: 'https://test.invalid/addons/', fetchJson, packages, storage: win.localStorage, pkgCache: false });
  const rogue = cc.list().find((x) => x.id === 'rogue');
  ok(rogue && rogue.state === 'refused' && rogue.reason === 'unsigned', 'unsigned installed package is refused without dev mode', rogue);
  const importer = async () => ({ activate() { throw new Error('must not run'); } });
  const cc2 = await HOST.bootCivilAddons({ getProject: () => world(), base: 'https://test.invalid/addons/', fetchJson, packages, storage: win.localStorage, importer, pkgCache: false });
  ok(cc2.list().find((x) => x.id === 'rogue').state === 'refused', 'refused package never activates');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
