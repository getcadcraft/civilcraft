#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-addonfeat.mjs — 0.12 ORS4.18: history features an add-on registers (addon-features.js, addon-features-kernel.js,
 * api.features in addons/partcraft-api.js), with the test add-on tools/addons-test/partcraft/zz-features and the real add-on
 * loader and mesh kernel. Volumes are checked against values worked out by hand (a cylinder of the mesh kernel is the inscribed
 * 64-gon). The part's History is the app's own, so "one undo step" is real.
 *   node tools/partcraft-test/test-ors4-addonfeat.mjs [--verbose]    (or runAddonFeatureTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const FIX = path.join(REPO, 'tools/addons-test/partcraft/zz-features');
const ID = 'zz-test.features';

export async function runAddonFeatureTests({ ok, section, M = null }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const [P, S, K, AF, A, PA, SC] = await Promise.all(['part.js', 'sketch.js', 'kernel.js', 'addon-features.js', 'addons.js', 'addons/partcraft-api.js', 'script.js'].map((f) => import(DEV + f)));
  if (!M) { const mod = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await mod.default(); M.setup(); }
  const rel = (a, b, r = 1e-6) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const circle = (r, n = 64) => (n / 2) * r * r * Math.sin((2 * Math.PI) / n);
  const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } };
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, x[q]])) : x));
  const hadDoc = 'document' in globalThis;
  if (!hadDoc) globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };

  // ------------------------------------------------------------------ a host like the app's: History, prepare, rebuild
  let part = P.newPart('Features'), regen = null, said = '', selected = null;
  const hist = new P.History();
  const rebuild = () => { AF.prepare(part); regen = K.regenerate(part, M); AF.decorate(part, regen); return regen; };
  const commit = (label, fn) => { hist.push(part, label); const r = fn(); rebuild(); return r; };
  const host = { get part() { return part; }, get regen() { return regen; }, commit, status: (s) => { said = s; }, renderAll() {} };
  const store = new Map();
  const opts = (permissions = null) => ({
    base: pathToFileURL(path.dirname(FIX) + '/').href, importer: (u) => import(u), verify: async () => false, bundledOnly: false, noGlobal: true,
    storage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    fetchJson: async (u) => {
      if (/\/index\.json$/.test(u)) return { addons: ['zz-features'] };
      try { const j = JSON.parse(fs.readFileSync(fileURLToPath(u), 'utf8')); if (permissions && /addon\.json$/.test(u)) j.permissions = permissions; return j; } catch { return null; }
    },
    packages: A.packageStore(null),
  });

  section('add-on features (ORS4.18): trust and permission');
  const warn = console.warn; console.warn = () => {};   // the loader says on the console that it switched the add-on off: expected here
  const noPerm = await PA.startAddons({ host, selection: () => selected, select: () => {}, ...opts(['commands']) });
  console.warn = warn;
  const bare = noPerm.loader.entries.get(ID);
  ok(bare.state === 'failed' && !AF.lookup(ID, 'pegs'), 'without the permission "part.features" the add-on has no api.features (this one then fails to start) and registers no type');
  ok(bare.api === undefined || bare.api.features === undefined, 'api.features is absent, not a stub');
  store.clear();
  const started = await PA.startAddons({ host, selection: () => selected, select: (id) => { selected = { kind: 'feature', id }; }, ...opts() });
  const entry = started.loader.entries.get(ID);
  ok(entry.state === 'active' && AF.registered().map((r) => r.kind).sort().join() === 'block,pegs', 'the test add-on starts and registers its two feature types');
  const api = entry.api;
  ok(throws(() => api.part.addFeature('addonfeature', { addon: 'someone.else', kind: 'x' }), /api\.features\.add/), 'part.addFeature cannot make an add-on feature (so no add-on can forge another\'s)');
  ok(throws(() => api.features.add('nothing'), /not registered/), 'a type it did not register is refused');
  ok(throws(() => api.features.add('block', { inputs: { width: -1 } }), /does not fit/) && throws(() => api.features.add('block', { inputs: { evil: 1 } }), /not an input/), 'a value outside the declared inputs is refused before any undo step');
  ok(part.features.length === 0 && hist.undoStack.length === 0, 'nothing was added by the refusals');

  section('add-on features (ORS4.18): add, rebuild, edit, one undo step each');
  said = '';
  ok(api.features.add('pegs') === null && /needs a sketch/.test(said), 'pegs with no sketch: nothing added, the status line says it needs one');
  const plate = S.newSketch(); S.addRect(plate, [0, 0], [100, 60]);
  commit('plate sketch', () => P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: plate }));
  const e1 = commit('plate', () => P.addFeature(part, 'extrude', { sketch: part.features[0].id, depth: 10 }));
  const pts = S.newSketch(); S.addPoint(pts, 20, 20); S.addPoint(pts, 60, 30);
  const sk = commit('points', () => P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: pts }));
  const steps = hist.undoStack.length;
  const fid = api.features.add('pegs');
  const f = () => P.featureById(part, fid);
  ok(!!fid && f().type === 'addonfeature' && f().sketch === sk.id && f().addon === ID && f().kind === 'pegs' && hist.undoStack.length === steps + 1, 'features.add: one feature on the newest unused point sketch, one undo step');
  ok(f().name === 'Peg row1' && f().out.tools.length === 2 && selected.id === fid, 'it is named after its type, holds what it built, and is selected');
  const want = (h, r = 3) => 60000 + 2 * circle(r) * h;
  ok(regen.results.get(fid).status === 'ok' && rel(regen.stats.volume, want(8)), `volume with two pegs: ${regen.stats.volume.toFixed(3)} (by hand ${want(8).toFixed(3)})`);
  ok(regen.named && regen.faces.some((x) => x.name === fid + '.addon:0-wall' && x.type === 'cylinder') && regen.faces.some((x) => x.name === fid + '.addon:1-end'), 'its faces are named');
  ok(api.features.update(fid, { height: 12 }) && rel(regen.stats.volume, want(12)) && hist.undoStack.length === steps + 2, 'features.update: rebuilt with the new height, one undo step');
  hist.undo(part); rebuild();
  ok(f().inputs.height === 8 && rel(regen.stats.volume, want(8)), 'undo brings back the old value and shape');
  hist.redo(part); rebuild();
  ok(f().inputs.height === 12 && rel(regen.stats.volume, want(12)), 'redo');
  ok(api.features.update(fid, { mode: 'cut', height: 4, diameter: 10 }) && rel(regen.stats.volume, 60000 - 2 * circle(5) * 4), 'as holes: the volume goes down by two 64-sided cylinders of depth 4');
  api.features.update(fid, { mode: 'add', height: 8, diameter: 6 });

  section('add-on features (ORS4.18): upstream changes, suppress, reorder, rollback, patterns, errors');
  commit('move a point', () => { S.addPoint(P.featureById(part, sk.id).sketch, 80, 40); });
  ok(f().out.tools.length === 3 && rel(regen.stats.volume, 60000 + 3 * circle(3) * 8), 'a point added to the sketch: the feature builds again (three pegs)');
  commit('thicker plate', () => { P.featureById(part, e1.id).depth = 20; });
  ok(rel(regen.stats.volume, 120000 + 3 * circle(3) * 8) && rel(regen.stats.bbox.max[2], 28), 'the plate gets thicker: the pegs ride on its face');
  commit('suppress', () => { f().suppressed = true; });
  ok(regen.results.get(fid).status === 'suppressed' && rel(regen.stats.volume, 120000), 'suppressed: not built');
  commit('unsuppress', () => { delete f().suppressed; });
  ok(rel(regen.stats.volume, 120000 + 3 * circle(3) * 8), 'unsuppressed: back');
  ok(!P.canMove(part, fid, P.indexOf(part, sk.id)).ok, 'it cannot move above the sketch it reads');
  const bid = api.features.add('block', { inputs: { width: 10, depth: 10, height: 5 } });
  const iBlock = P.indexOf(part, bid);
  ok(P.canMove(part, bid, 0).ok, 'a feature with no sketch can move to the top');
  commit('reorder', () => P.moveFeature(part, bid, 0));
  ok(P.indexOf(part, bid) === 0 && regen.results.get(bid).status === 'ok' && regen.results.get(fid).status === 'ok', 'reordered: both still build');
  commit('reorder back', () => P.moveFeature(part, bid, iBlock));
  commit('rollback', () => { part.rollback = P.indexOf(part, fid); });
  ok(regen.results.get(fid).status === 'rolled' && rel(regen.stats.volume, 120000), 'rolled back above it: not built');
  commit('roll to end', () => { part.rollback = null; });
  const pat = commit('pattern', () => P.addFeature(part, 'lpattern', { seeds: [bid], dir: { kind: 'world', axis: 'x' }, count: 2, spacing: -30 }));
  ok(regen.results.get(pat.id).status === 'ok', 'a linear pattern copies an add-on feature');
  commit('delete pattern', () => P.deleteFeatures(part, [pat.id]));
  api.features.update(bid, { height: 0.5 });
  ok(regen.results.get(bid).status === 'error' && /could not build this: The height must be at least 1 mm\./.test(regen.results.get(bid).message) && f() && regen.results.get(fid).status === 'ok', 'build() says no: a feature error with its words; the rest builds');
  ok(!!P.featureById(part, bid).out, 'the last good shape stays in the file while the build fails');
  api.features.update(bid, { height: 5 });
  ok(regen.results.get(bid).status === 'ok' && P.featureById(part, bid).fail === undefined, 'a good value again: the error is gone');
  const list = api.features.list();
  ok(list.length === 2 && list.every((x) => x.status === 'ok') && list[0].inputs.diameter === 6, 'features.list: only this add-on\'s features, with their state');
  rebuild();
  ok(AF.prepare(part) === false, 'preparing an unchanged part changes nothing (one build per set of inputs)');

  section('add-on features (ORS4.18): the file, and the add-on missing');
  const volume = regen.stats.volume;
  const text = P.toJSON(part);
  const j = JSON.parse(text);
  ok(j.version === 7 && P.fileVersion(part) === 7, 'a part with an add-on feature is file version 7');
  ok(JSON.parse(P.toJSON(P.newPart('x'))).version === 2, 'a part without one is not');
  const back = P.readPart(text);
  const own = (x) => canon(x.features.filter((q) => q.type === 'addonfeature'));
  ok(own(back) === own(j), 'it reads back with every field of the features');
  const scripted = SC.scriptToPart(SC.partToScript(part, { exact: true }).text);
  ok(canon(scripted.part.features.find((x) => x.id === fid)) === canon(j.features.find((x) => x.id === fid)), 'the Script workspace text keeps it too');
  // switch the add-on off
  await started.loader.setEnabled(ID, false);
  ok(AF.registered().length === 0, 'switched off: its types are gone');
  part = P.readPart(text); const plain = P.toJSON(P.readPart(text)); hist.clear(); K.clearCheckpoints(); rebuild();
  const r = regen.results.get(fid);
  ok(r.status === 'ok' && r.addonState === 'missing' && /^Add-on missing: zz Test features \(zz-test\.features\)\./.test(r.warning) && /Its settings are kept/.test(r.warning), 'missing: the feature says so');
  ok(rel(regen.stats.volume, volume, 1e-12), 'and the part has the same volume as with the add-on (the stored shape)');
  ok(P.toJSON(part) === plain && own(JSON.parse(P.toJSON(part))) === own(j), 'building and saving without the add-on changes nothing: every field of its features is still there');
  commit('suppress without add-on', () => { P.featureById(part, bid).suppressed = true; });
  ok(regen.results.get(bid).status === 'suppressed', 'suppress works without the add-on');
  commit('unsuppress', () => { delete P.featureById(part, bid).suppressed; });
  commit('reorder without add-on', () => P.moveFeature(part, bid, 0));
  ok(P.indexOf(part, bid) === 0 && regen.results.get(bid).status === 'ok' && rel(regen.stats.volume, volume, 1e-9), 'reorder works without the add-on');
  commit('plate again', () => { P.featureById(part, e1.id).depth = 10; });
  ok(rel(regen.stats.volume, volume - 60000) && !/out of date/.test(regen.results.get(fid).warning), 'the face under the sketch moves: the stored pegs follow it, and they are not out of date');
  const kept = JSON.stringify(P.featureById(part, fid).out);
  commit('edit the sketch', () => { S.addPoint(P.featureById(part, sk.id).sketch, 10, 50); });
  ok(/out of date/.test(regen.results.get(fid).warning) && JSON.stringify(P.featureById(part, fid).out) === kept && P.featureById(part, fid).out.tools.length === 3, 'the sketch changes with no add-on: the old shape is kept and said to be out of date');
  // a missing feature with no shape
  const none = JSON.parse(text); delete none.features.find((x) => x.id === bid).out;
  part = P.readPart(none); K.clearCheckpoints(); rebuild();
  ok(regen.results.get(bid).status === 'error' && /no stored shape/.test(regen.results.get(bid).message) && regen.results.get(fid).status === 'ok', 'no stored shape and no add-on: that feature fails and says which add-on it needs');
  ok(P.readPart(P.toJSON(part)).features.find((x) => x.id === bid).inputs.width === 10, 'its settings are still saved');
  // the add-on comes back
  part = P.readPart(text); hist.clear(); K.clearCheckpoints();
  commit('edit while it was away', () => {});
  await started.loader.setEnabled(ID, true);
  rebuild();
  ok(AF.registered().length === 2 && !regen.results.get(fid).addonState && regen.results.get(fid).status === 'ok' && rel(regen.stats.volume, volume, 1e-12), 'switched on again: it is built by the add-on, no warning');
  // newer data version
  const nw = JSON.parse(text); nw.features.find((x) => x.id === fid).v = 2;
  part = P.readPart(nw); K.clearCheckpoints(); rebuild();
  ok(regen.results.get(fid).addonState === 'newer' && regen.results.get(fid).status === 'ok' && part.features.find((x) => x.id === fid).v === 2, 'a feature made by a newer version of the add-on is left as it is and says so');
  ok(throws(() => started.loader.entries.get(ID).api.features.update(fid, { height: 3 }), /newer version/), 'and cannot be changed by the older one');
  // an input this version does not declare is kept
  const extra = JSON.parse(text); extra.features.find((x) => x.id === bid).inputs.later = 'kept';
  part = P.readPart(extra); rebuild();
  ok(part.features.find((x) => x.id === bid).inputs.later === 'kept' && JSON.parse(P.toJSON(part)).features.find((x) => x.id === bid).inputs.later === 'kept', 'a setting the add-on here does not declare survives a rebuild and a save');

  section('add-on features (ORS4.18): untrusted files and untrusted shapes');
  const bad = (edit) => { const x = JSON.parse(text); edit(x.features.find((g) => g.id === bid), x); return () => P.readPart(x); };
  ok(throws(bad((g) => { g.addon = '../evil'; }), /add-on feature type is bad/), 'a bad add-on id is refused');
  ok(throws(bad((g) => { g.inputs = { __x: {} }; }), /settings are bad/) && throws(bad((g) => { g.inputs = { a: { b: 1 } }; }), /settings are bad/), 'settings that are not simple values are refused');
  ok(throws(bad((g) => { g.out.tools[0].op = 'run'; }), /add-on shape is bad/) && throws(bad((g) => { g.out.tools[0].solid = { type: 'script', code: 'alert(1)' }; }), /add-on shape is bad/), 'an unknown tool or solid is refused');
  ok(throws(bad((g) => { g.out.tools[0].solid.max = [1e9, 1, 1]; }), /add-on shape is bad/), 'a number out of range is refused');
  ok(throws(bad((g, x) => { g.sketch = x.features.find((q) => q.type === 'extrude').id; }), /sketch its add-on feature reads is bad/), 'a sketch reference that is not a sketch is refused');
  const clean = AF.cleanOut({ tools: [{ op: 'add', solid: { type: 'box', min: [0, 0, 0], max: [1, 1, 1], code: 'x' }, extra: 1 }], evil: 1 });
  ok(JSON.stringify(clean) === '{"tools":[{"op":"add","solid":{"type":"box","min":[0,0,0],"max":[1,1,1]}}]}', 'only the known fields of a built shape are kept');
  ok(throws(() => AF.cleanOut({ tools: Array.from({ length: 501 }, () => clean.tools[0]) }), /1 to 500/) && throws(() => AF.cleanOut({ tools: [{ op: 'add', solid: { type: 'mesh', positions: new Array(12).fill(0), indices: new Array(3 * 60001).fill(0) } }] }), /too many triangles/), 'the limits: 500 tools, 60,000 triangles');

  section('add-on features (ORS4.18): the four solids, and a build that misbehaves');
  const off = AF.register({ id: 'zz-test.shapes', name: 'zz shapes', version: '1.0.0' }, {
    name: 'any', label: 'Any', inputs: [{ key: 'what', type: 'select', options: ['prism', 'mesh', 'open', 'promise', 'throw', 'junk', 'write', 'reenter'] }],
    build(a) {
      const w = a.inputs.what;
      if (w === 'prism') return { tools: [{ op: 'add', solid: { type: 'prism', loops: [[[0, 0], [10, 0], [10, 10], [0, 10]], [[2, 2], [8, 2], [8, 8], [2, 8]]], from: 0, to: 5 } }] };
      if (w === 'mesh' || w === 'open') {
        const I = [0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3];
        return { tools: [{ op: 'add', solid: { type: 'mesh', positions: [0, 0, 0, 6, 0, 0, 0, 6, 0, 0, 0, 6], indices: w === 'open' ? [...I.slice(0, 9), 0, 1, 2] : I } }] };
      }
      if (w === 'promise') return Promise.resolve({ tools: [] });
      if (w === 'junk') return { tools: [{ op: 'add', solid: { type: 'box', min: [0, 0, 0], max: [Infinity, 1, 1] } }] };
      if (w === 'write') { a.inputs.what = 'prism'; return null; }
      if (w === 'reenter') { AF.prepare(part); return { error: 'prepare inside build did nothing' }; }
      throw new Error('boom');
    },
  });
  const tryShape = (what) => {
    const p = P.newPart('s');
    const g = P.addFeature(p, 'addonfeature', { name: 'S', addon: 'zz-test.shapes', kind: 'any', v: 1, label: 'Any', addonName: 'zz shapes', by: '1.0.0', inputs: { what } });
    AF.prepare(p); K.clearCheckpoints();
    const rg = K.regenerate(p, M);
    return { r: rg.results.get(g.id), v: rg.stats?.volume || 0, rg };
  };
  ok(rel(tryShape('prism').v, (100 - 36) * 5), 'a prism with a hole: 320 mm³');
  ok(rel(tryShape('mesh').v, 36), 'a closed mesh (a corner tetrahedron): 36 mm³');
  ok(tryShape('open').r.status === 'error' && /not a closed solid/.test(tryShape('open').r.message), 'a mesh that is not closed: a feature error');
  ok(/no promise/.test(tryShape('promise').r.message) && /boom/.test(tryShape('throw').r.message) && /not a number/.test(tryShape('junk').r.message), 'a promise, a throw and a bad number: feature errors with the reason, nothing thrown at the app');
  ok(tryShape('write').r.status === 'error', 'build() gets frozen copies: writing to them is an error of that feature');
  ok(/did nothing/.test(tryShape('reenter').r.message), 'a rebuild asked for from inside build() does nothing');
  off();
  ok(!AF.lookup('zz-test.shapes', 'any'), 'off() takes a type away');
  // the exact kernel add-on's build does not know the type: it gives the whole part back to the mesh kernel and says which feature
  const KB = await import(DEV + 'krn-build.js');
  const kp = P.newPart('k');
  P.addFeature(kp, 'addonfeature', { name: 'K', addon: 'zz-test.shapes', kind: 'any', label: 'Any', addonName: 'zz shapes', inputs: {}, out: { tools: [{ op: 'add', solid: { type: 'box', min: [0, 0, 0], max: [1, 1, 1] } }] } });
  let fell = null;
  try { await KB.buildExact(kp, { N: {}, reg: { get: () => ({ loaded: false }) } }, { checkpoints: false }); } catch (e) { fell = e; }
  ok(fell instanceof KB.Fallback && fell.why === 'feature_type', 'Exact Solids: a part with an add-on feature falls back to the mesh kernel' + (fell && !(fell instanceof KB.Fallback) ? ': ' + fell.message : ''));
  await started.loader.setEnabled(ID, false);
  K.clearCheckpoints();
  if (!hadDoc) delete globalThis.document;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const verbose = process.argv.includes('--verbose');
  const ok = (c, m) => { if (c) { pass++; if (verbose) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  try { await runAddonFeatureTests({ ok, section: (s) => console.log('\n== ' + s) }); } catch (e) { fail++; console.log(e.stack || e); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
