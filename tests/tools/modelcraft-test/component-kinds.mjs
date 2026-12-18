#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.593: component kinds from add-ons on a real Model: the record, rebuild and undo, a build that throws, the file with and without the add-on.
//   node tools/modelcraft-test/component-kinds.mjs     (the sample add-on: CADCRAFT/repos/addons/examples/stair, or $STAIR_ADDON)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MC = path.resolve(HERE, '../../public_html/assets/apps/modelcraft/dev');
const STAIR = process.env.STAIR_ADDON || path.resolve(HERE, '../../../repos/addons/examples/stair');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
const { Model, solidInfo } = await imp('model.js');
const K = await imp('component-kinds-mc.js');
const { cleanMade } = await imp('component-made.js');
const { modifierDef } = await imp('group-mods.js');
const { newMod } = await imp('mesh/modifiers.js');
const { ident } = await imp('vec.js');

let fails = 0, n = 0;
const ok = (c, what) => { n++; if (!c) { fails++; console.error('FAIL', what); } };
const throws = (fn, what) => { let t = false; try { fn(); } catch { t = true; } ok(t, what); };

// the sample add-on, registered as the loader would
const cleanups = [];
const base = { url: (p) => pathToFileURL(path.join(STAIR, p)).href, onDeactivate: (f) => cleanups.push(f) };
const manifest = JSON.parse(fs.readFileSync(path.join(STAIR, 'addon.json'), 'utf8'));
const lang = JSON.parse(fs.readFileSync(path.join(STAIR, 'lang/en.json'), 'utf8'));
const api = { t: (k) => lang[k], components: K.makeComponentsApi(base, { id: manifest.id, manifest }, null) };
(await import(pathToFileURL(path.join(STAIR, 'main.js')).href)).activate(api);
ok(manifest.permissions.includes(K.PERMISSION), 'the sample asks for the permission');
const kind = K.kindOf({ addon: manifest.id, kind: 'stair' });
ok(kind && kind.specs.map((s) => s.key).join() === 'rise,run,width,steps', 'the kind is registered');

throws(() => api.components.addKind({ id: 'x', name: 'X', inputs: [], build: () => null }), 'a function on the page is refused');
throws(() => api.components.addKind({ id: 'x', name: 'X', module: 'b.js', inputs: [{ key: 'a', type: 'colour', default: 1 }] }), 'unknown input type');
throws(() => api.components.addKind({ id: 'x', name: 'X', module: 'b.js', inputs: [{ key: 'a', type: 'number', default: 1, min: 2 }] }), 'default outside its limits');
ok(K.cleanKind({ id: 'y', name: 'Y', module: 'b.js', inputs: [{ key: 'c', type: 'curve' }, { key: 'f', type: 'face' }, { key: 'o', type: 'choice', options: ['a', 'b'], default: 'b' }, { key: 'b', type: 'bool', default: true }, { key: 'g', type: 'angle', default: 45 }] }).defaults.c === null, 'every input type');

// place and the record
const model = new Model();
const bodies = K.bodiesOf(await kind.run(kind.defaults));
const defId = K.newKindDef(model, kind, kind.defaults, bodies, 'Add Stair');
let iid;
model.change('Place', (m) => { iid = m.place(m.root, defId, ident()); });
let d = model.def(defId);
ok(d.kind === 'component' && d.made.addon === manifest.id && d.made.kind === 'stair' && d.made.inputs.steps === 10, 'component with kind, add-on and inputs');
const bb = () => model.bbox(model.def(defId));
const near = (a, b) => Math.abs(a - b) < 1e-9;
ok(near(bb().max[0], 2.8) && near(bb().max[1], 1) && near(bb().max[2], 1.75), 'size of 10 steps');
const info = solidInfo(d);
ok(info.closed, 'the stair is a closed solid');
ok(near(info.volume, 0.175 * 0.28 * 1 * 55), 'its volume ' + info.volume);
ok(d.faces.size === 2 + 20 + 2, 'flat cells are joined into whole faces: ' + d.faces.size);

// rebuild in place, one undo step
const steps = model.undoStack.length;
ok(await K.rebuild(model, defId, { steps: 12 }, 'Change Stair'), 'rebuild');
ok(model.undoStack.length === steps + 1 && model.def(defId).made.inputs.steps === 12 && near(bb().max[2], 2.1) && model.root.insts.get(iid).def === defId, '12 steps, same component, one step');
model.undo();
ok(model.def(defId).made.inputs.steps === 10 && near(bb().max[2], 1.75), 'undo brings 10 back');
model.redo();
ok(model.def(defId).made.inputs.steps === 12, 'redo');

// two changes before the first is built keep both
await Promise.all([K.rebuild(model, defId, { steps: 8 }, 'Change'), K.rebuild(model, defId, { width: 1200 }, 'Change')]);
ok(model.def(defId).made.inputs.steps === 8 && model.def(defId).made.inputs.width === 1200, 'quick changes are both kept');

// a mirror stack on it, then a change
let stack;
model.change('Mirror', (m) => {
  const s = modifierDef(m, m.def(defId), [{ ...newMod('mirror'), params: { ...newMod('mirror').params, x: true, y: false, z: false } }]);
  m.root.insts.get(iid).def = s.id; stack = s.id;
});
ok(model.def(stack).mods.src === defId, 'stack on the component');
ok(await K.rebuild(model, defId, { steps: 5 }, 'Change'), 'still editable by its inputs under a Mirror');
ok(near(model.bbox(model.def(stack)).max[0], 1.4) && near(model.bbox(model.def(stack)).min[0], -1.4), 'the mirrored copy follows');

// a build that throws keeps the old shape and says why
const faces = model.def(defId).faces.size, before = model.undoStack.length, run = kind.run;
kind.run = async () => { throw new Error('no such step'); };
ok(!(await K.rebuild(model, defId, { steps: 6 }, 'Change')), 'refused');
kind.run = async () => ({ positions: [], indices: [] });
ok(!(await K.rebuild(model, defId, { steps: 6 }, 'Change')), 'an empty shape is refused');
ok(model.def(defId).faces.size === faces && model.def(defId).made.inputs.steps === 5 && model.undoStack.length === before, 'the old shape stays, no undo step');
ok(K.failureOf(model, defId) !== '', 'the reason is kept');
kind.run = run;
const slow = K.runnerFor((p) => base.url(p), 'build.js', 'build', { ms: 1000 });
ok((await slow(kind.defaults)).positions.length > 0, 'runner');

// copies and the file
let uniq;
model.change('Unique', (m) => { const i2 = m.place(m.root, defId, ident()); uniq = m.makeUnique(m.root, i2); });
ok(model.def(uniq).made?.kind === 'stair', 'Make unique keeps the record');
const file = JSON.parse(JSON.stringify(model.toJSON()));
cleanups.forEach((f) => f());
ok(!K.kindOf({ addon: manifest.id, kind: 'stair' }), 'switched off: the kind is gone');
const again = new Model();
again.load(file);
const d2 = again.def(defId);
ok(d2.made?.addonName === 'Stair sample' && d2.made.inputs.steps === 5 && d2.made.specs.length === 4 && d2.faces.size === faces, 'without the add-on: shape, inputs and names are kept');
ok(!(await K.rebuild(again, defId, { steps: 6 }, 'Change')) && again.def(defId).made.inputs.steps === 5, 'and cannot be changed');
ok(JSON.stringify(again.toJSON()).includes('"made"'), 'saved again with the record');

// untrusted records
ok(cleanMade({ addon: '../x', kind: 'a', specs: [] }) === null && cleanMade(null) === null, 'a bad record is dropped');
const m3 = cleanMade({ addon: 'com.a', kind: 'k', specs: [{ key: 'n', type: 'number' }, { key: '__proto__', type: 'number' }, { key: 'f', type: 'face' }], inputs: { n: 'x', f: { pts: [[0, 0, 0]] } } });
ok(m3.specs.length === 2 && !('n' in m3.inputs) && !('f' in m3.inputs), 'bad values are dropped');

// a kept value of the wrong type (a newer add-on changed the input) falls back to the usual one
(await import(pathToFileURL(path.join(STAIR, 'main.js')).href)).activate(api);
model.def(defId).made.inputs.steps = 'many';
ok(await K.rebuild(model, defId, { width: 900 }, 'Change') && model.def(defId).made.inputs.steps === 10, 'a wrong kept value takes the usual one');

console.log(`component-kinds: ${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
