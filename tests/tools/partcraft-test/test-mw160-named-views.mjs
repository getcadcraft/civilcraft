#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw160-named-views.mjs — views saved by name (0.14 MW.160): the store (unique names, order, delete), validation on open and
 * the dropped-list note, ids of bodies that are gone, an older file written back unchanged, undo against a change that is no undo
 * step, and the camera blend turning the short way round. Parts and assemblies.
 *   node tools/partcraft-test/test-mw160-named-views.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
await import('./fixtures.mjs');   // the English words
const [P, S, A, V, B, VC] = await Promise.all(['part.js', 'sketch.js', 'assembly.js', 'named-views.js', 'bodies.js', 'viewcube.js'].map((f) => import(DEV + f)));
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

const cam = (eye = [0, 0, 100], target = [0, 0, 0], up = [0, 1, 0], half = 50) => ({ eye, target, up, half, lens: 'parallel' });
const none = { bodies: [], sketches: [], planes: false };
const word = (n) => 'View ' + n;

// ---- the store
const doc = {};
ok(V.defaultName(doc, word) === 'View 1', 'the first name offered is View 1');
const a = V.addView(doc, { name: 'View 1', cam: cam(), hide: none });
const b = V.addView(doc, { name: V.defaultName(doc, word), cam: cam(), hide: none });
ok(a.id === 'v1' && b.id === 'v2' && b.name === 'View 2', 'ids and default names count up');
const c = V.addView(doc, { name: 'view 1', cam: cam(), hide: none });
ok(c.name === 'view 1 2', 'a taken name gets a number (case does not count): ' + c.name);
ok(V.renameView(doc, b.id, 'View 1') && b.name === 'View 1 3', 'a rename to a taken name gets a number: ' + b.name);
ok(!V.renameView(doc, b.id, '   '), 'an empty name changes nothing');
ok(V.addView(doc, { name: 'x'.repeat(200), cam: cam(), hide: none }).name.length === V.NAME_MAX, 'a name is cut at 80 characters');
ok(!V.moveView(doc, 'v1', -1) && V.moveView(doc, 'v1', 1) && doc.savedViews[1].id === 'v1', 'move down; the top does not move up');
ok(V.updateView(doc, 'v1', { cam: cam([10, 0, 0]), hide: { bodies: ['f2'], sketches: [], planes: true } }) && V.findView(doc, 'v1').cam.eye[0] === 10 && V.findView(doc, 'v1').hide.planes === true, 'update replaces camera and hidden set');
ok(!V.updateView(doc, 'v1', { cam: cam([0, 0, 0]), hide: none }), 'a camera with the eye on the target is refused');
for (const v of [...doc.savedViews]) V.removeView(doc, v.id);
ok(!('savedViews' in doc), 'removing the last view removes the key');
for (let i = 0; i < V.MAX_VIEWS; i++) V.addView(doc, { name: 'n' + i, cam: cam(), hide: none });
ok(doc.savedViews.length === 100 && V.addView(doc, { name: 'one more', cam: cam(), hide: none }) === null, 'at most 100 views');

// ---- cleaning
const k = { savedViews: [{ id: 'v1', name: 'a', cam: cam(), hide: { bodies: ['f2', 'f9'], sketches: ['f1', 'f8'], planes: false } }] };
V.cleanViews(k, { body: (id) => id === 'f2', sketch: (id) => id === 'f1' });
ok(k.savedViews.length === 1 && k.savedViews[0].hide.bodies.join() === 'f2' && k.savedViews[0].hide.sketches.join() === 'f1', 'ids that are gone are dropped, the view stays');

// ---- the part file
function plate() {
  const part = P.newPart('Plate');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
  return part;
}
const old = P.toJSON(plate());
ok(!old.includes('savedViews'), 'a part with no views writes no new key');
const read = P.readPart(old);
ok(!('savedViews' in read) && P.toJSON(read) === P.toJSON(P.readPart(P.toJSON(read))), 'an older file reads and writes the same');
const part = plate(), ext = part.features[1].id;
V.addView(part, { name: 'Underside', cam: cam([1.25, -3.000000000000001, 7], [0.1, 0.2, 0.3]), hide: { bodies: [ext, 'f999'], sketches: [], planes: true } });
const back = P.readPart(P.toJSON(part));
ok(back.savedViews?.length === 1 && back.savedViews[0].name === 'Underside' && back.savedViews[0].cam.eye[1] === -3.000000000000001, 'a view goes through the file with every digit');
ok(back.savedViews[0].hide.bodies.join() === ext && back.savedViews[0].hide.planes === true, 'a hidden body whose feature is gone is dropped on open');
ok(P.lastFolderNotes().length === 0, 'a good list says nothing');

const bad = (mutate, why) => {
  const j = JSON.parse(P.toJSON(part));
  mutate(j);
  const r = P.readPart(JSON.stringify(j));
  ok(!r.savedViews && r.features.length === 2 && P.lastFolderNotes().some((n) => n.key === 'namedviews.open.dropped'), 'dropped with a line, the part opens: ' + why);
};
bad((j) => { j.savedViews = 'no'; }, 'not a list');
bad((j) => { j.savedViews = Array.from({ length: 101 }, (_, i) => ({ ...j.savedViews[0], id: 'v' + (i + 1), name: 'n' + i })); }, 'over 100');
bad((j) => { j.savedViews[0].name = 'x'.repeat(81); }, 'name over 80');
bad((j) => { j.savedViews[0].cam.eye[0] = null; }, 'a number that is not finite');
bad((j) => { j.savedViews[0].cam.half = 0; }, 'no size');
bad((j) => { j.savedViews[0].cam.up = [0, 0, 0]; }, 'no up');
bad((j) => { delete j.savedViews[0].hide; }, 'no hidden set');
bad((j) => { j.savedViews.push({ ...j.savedViews[0] }); }, 'the same id twice');

// ---- undo: Save view is a step; going to a view (History.adopt) is not
const h = new P.History(), p2 = plate(), body = p2.features[1].id;
h.push(p2, 'Save view');
V.addView(p2, { name: 'one', cam: cam(), hide: none });
h.adopt(p2, () => B.setBodiesHidden(p2, [body], true));
ok(h.undoStack.length === 1, 'adopt adds no step');
h.undo(p2);
ok(!p2.savedViews && B.isBodyHidden(p2, body), 'undo removes the saved view and leaves what going to a view hid');
h.redo(p2);
ok(p2.savedViews?.length === 1 && B.isBodyHidden(p2, body), 'redo brings it back');

// ---- the assembly
const asm = A.newAssembly('Asm');
A.insertPart(asm, plate()); A.insertPart(asm, plate());
const [i1, i2] = asm.instances.map((i) => i.id);
ok(!A.toJSON(asm).includes('savedViews'), 'an assembly with no views writes no new key');
V.addView(asm, { name: 'Open', cam: cam(), hide: { bodies: [i2, 'i999'], sketches: [], planes: false } });
let ra = A.readAssembly(A.toJSON(asm));
ok(ra.savedViews?.[0].hide.bodies.join() === i2 && !A.lastSavedViewsDropped() && Array.isArray(ra.views), 'an assembly keeps its views beside its exploded views; an instance that is gone is dropped');
const ja = JSON.parse(A.toJSON(asm)); ja.savedViews = [{ id: 'v1' }];
ra = A.readAssembly(JSON.stringify(ja));
ok(!ra.savedViews && ra.instances.length === 2 && A.lastSavedViewsDropped() && i1, 'a broken list in an assembly is dropped and said');

// ---- the camera blend: the short way round
const at = (deg) => { const r = deg * Math.PI / 180; return cam([100 * Math.sin(r), 0, 100 * Math.cos(r)]); };
const from = V.camFrame(at(170)), to = V.camFrame(at(-170));
const mid = V.blendFrame(from, to, 0.5);
ok(near(mid.dir[0], 0, 1e-9) && near(mid.dir[2], 1, 1e-9), 'from 170° to -170° passes 180° (20° of turn), not 0°: dir ' + mid.dir.map((x) => x.toFixed(3)));
ok(near(VC.viewAngle(from, mid), 10 * Math.PI / 180, 1e-9), 'half-way is half the turn');
const f2 = V.camFrame(cam([0, 0, 100], [10, 20, 0], [0, 1, 0], 200)), f1 = V.camFrame(cam([0, 0, 100], [0, 0, 0], [0, 1, 0], 50));
const m2 = V.blendFrame(f1, f2, 0.5);
ok(near(m2.half, 100) && V.blendFrame(f1, f2, 0).half === 50 && V.blendFrame(f1, f2, 1).half === 200 && V.blendFrame(f1, f2, 1).target[1] === 20, 'zoom changes by factor, ends land exactly');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
