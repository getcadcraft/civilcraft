#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-demo-junction.mjs — demo-junction add-on built purely on api.civil (1.6):
 * no model.edit permission, no second add-on API, no symlink. DOM-free in Node.
 *   node bin/test-civilcraft-demo-junction.mjs [--verbose]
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

const listeners = new Map();
globalThis.window = {
  addEventListener(k, fn) { if (!listeners.has(k)) listeners.set(k, new Set()); listeners.get(k).add(fn); },
  removeEventListener(k, fn) { listeners.get(k)?.delete(fn); },
  dispatchEvent(ev) { for (const fn of [...(listeners.get(ev.type) || [])]) { try { fn(ev); } catch { /* listener */ } } return true; },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
};
globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, removeEventListener() {}, documentElement: { setAttribute() {}, getAttribute: () => null } };

const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const IC = await imp('intersection-corridor.js');
const { makeCivilApi } = await imp('addons/civilcraft-api.js');
const { checkManifest } = await imp('addons.js');
const DEMO_MANIFEST = JSON.parse(fs.readFileSync(path.join(APP, 'addons/demo-junction/addon.json'), 'utf8'));
const DEMO = await imp('addons/demo-junction/main.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const section = (s) => console.log('\n== ' + s);

/** Two alignments crossing at (500, 0), plus one user feature line to check isolation. */
function site() {
  const p = new Project();
  p.state.units = 'ft';
  p.change('roads', (s) => {
    s.alignments.push(
      { id: 'a1', name: 'Main Street', pis: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], start: 0, pvis: [{ sta: 0, z: 100 }, { sta: 1000, z: 100 }] },
      { id: 'a2', name: 'Oak Lane', pis: [{ x: 500, y: 0 }, { x: 500, y: -400 }], start: 0, pvis: [{ sta: 0, z: 100 }, { sta: 400, z: 100 }] },
    );
    s.features.push({ id: 'f-user', name: 'User line', pts: [{ x: 10, y: 10, z: 100 }, { x: 50, y: 10, z: 100 }], closed: false });
    s.seq = 10;
  });
  const heard = new Set(), sync = IC.createRuledSync({ after: (k) => { for (const f of [...heard]) f(k); } });
  sync.watch(p);
  const civil = makeCivilApi({ project: () => p, Project, addExample: null, onChange: (f) => { heard.add(f); return () => heard.delete(f); } }, () => {}, 'demo-junction');
  return { p, civil, heard };
}

function apiFor(civil) {
  const cleanups = [];
  const api = {
    addon: { id: 'demo-junction', manifest: DEMO_MANIFEST },
    ui: { toolbarGroup: () => null, panelSection: () => null },
    model: { onChange: (fn) => { listeners.get('cc-addon-model-changed')?.add(fn); return () => listeners.get('cc-addon-model-changed')?.delete(fn); }, read: (fn) => fn(api._p) },
    civil,
    onDeactivate: (fn) => cleanups.push(fn),
    _cleanups: cleanups,
  };
  return api;
}

// ------------------------------------------------------------------------------------------------ 1
section('demo_junction_manifest_no_model_edit_or_symlink');
{
  const checked = checkManifest(DEMO_MANIFEST, { app: 'civilcraft', apiVersion: '1.6' });
  ok(checked.ok && checked.manifest.api === '1.6' && checked.manifest.default === 'off' && !(checked.manifest.permissions || []).length,
    'manifest is valid for API 1.6, default off, asks for no model permission', checked);
  const linked = fs.lstatSync(path.join(APP, 'addons/demo-junction'));
  ok(linked.isDirectory() && !linked.isSymbolicLink(), 'bundled as a plain folder, no symlink');

  const S = site(), api = apiFor(S.civil); api._p = S.p;
  let threw = false;
  try { DEMO.activate({ ...api, civil: null }); } catch (e) { threw = /api\.civil/.test(e.message); }
  ok(threw, 'activate() refuses a host without api.civil');
}

// ------------------------------------------------------------------------------------------------ 2
section('demo_junction_trial_confirmation_and_one_undo_step');
{
  const S = site(), api = apiFor(S.civil); api._p = S.p;
  const deactivate = DEMO.activate(api);
  ok(typeof deactivate === 'function', 'activate() succeeds on api.civil');

  const json0 = JSON.stringify(S.p.state);
  const trial = S.civil.trial(DEMO.buildDemo(api));
  ok(trial.ok && DEMO.demoCorridors(api).length === 0 && JSON.stringify(S.p.state) === json0 && S.p.undoStack.length === 1,
    'api.civil.trial() validates the builder on a scratch project without changing the drawing');
  const unconfirmed = DEMO.createDemo(api);
  ok(!unconfirmed.ok && S.p.undoStack.length === 1, 'mass edit requires explicit confirmation');

  const r = DEMO.createDemo(api, { confirm: true });
  ok(r.ok && S.p.undoStack.length === 2 && S.p.undoStack[1].label === 'addon.demo-junction: create demo junction',
    'create = one attributed undo step through api.civil.change', r.errors);
  ok(DEMO.demoCorridors(api).length === 1 && DEMO.demoCorridors(api)[0].parts.length === 1, 'one demo corridor with its boundary feature');
  const st = DEMO.demoStats(api);
  ok(st.corridors === 1 && st.parts === 1 && st.undo === 'addon.demo-junction: create demo junction', 'panel stats reflect the new corridor', st);

  S.p.undo();
  ok(DEMO.demoCorridors(api).length === 0 && !S.p.state.features.some((f) => f.name === 'Demo junction boundary'), 'undo removes corridor and its part in one step');
  S.p.redo();
  ok(DEMO.demoCorridors(api).length === 1, 'redo restores the demo junction');
}

// ------------------------------------------------------------------------------------------------ 3
section('demo_junction_idempotency_clear_isolation_and_cleanup');
{
  const S = site(), api = apiFor(S.civil); api._p = S.p;
  DEMO.activate(api);
  DEMO.createDemo(api, { confirm: true });
  const steps = S.p.undoStack.length, parts = S.p.state.features.length;
  const again = DEMO.createDemo(api, { confirm: true });
  ok(!again.ok && S.p.undoStack.length === steps && S.p.state.features.length === parts, 'repeat create is idempotent');

  const other = makeCivilApi({ project: () => S.p, Project, addExample: null, onChange: () => () => {} }, () => {}, 'other-addon');
  ok(other.corridors().length === 0, 'another add-on cannot see or own demo-junction corridors');

  const nUsers = S.p.state.alignments.length, userFeature = S.p.state.features.find((f) => f.id === 'f-user');
  ok(DEMO.clearDemo(api) === true && S.p.undoStack.length === steps + 1 && S.p.undoStack[steps].label === 'addon.demo-junction: clear demo junction',
    'clear = one attributed undo step');
  ok(DEMO.demoCorridors(api).length === 0 && !S.p.state.features.some((f) => f.name === 'Demo junction boundary'),
    'only the demo corridor and its own part were removed');
  ok(S.p.state.alignments.length === nUsers && S.p.state.features.some((f) => f === userFeature) && userFeature.name === 'User line',
    'user alignments and feature lines are untouched');
  ok(other.corridors().length === 0, 'other add-ons remain unaffected');

  for (const fn of api._cleanups) fn();
  const heardAfterOff = S.heard.size;
  DEMO.activate(api);
  ok(S.heard.size === heardAfterOff + 1, 're-activation subscribes to api.civil.onChange');
  for (const fn of api._cleanups) fn();
  ok(S.heard.size === heardAfterOff, 'deactivation removed the api.civil.onChange listener');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
