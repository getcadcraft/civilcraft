#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-lessons-more.mjs — ModelCraft's lessons (0.14 MW.223): lessons-data.js on real models over the shell's engine. DOM-free.
 *   node tools/modelcraft-test/test-lessons-more.mjs
 */
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(f).href);
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };

const { createLessons } = await imp(path.join(REPO, 'public_html/assets/scripts/lessons.js'));
const D = await imp(path.join(APP, 'lessons-data.js'));
const M = await imp(path.join(APP, 'model.js'));
const F = await imp(path.join(APP, 'firstmodel.js'));
const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
const missing = [];
const tr = (k) => { if (!(k in en)) missing.push(k); return en[k] || k; };

let model = new M.Model();
const mc = { get model() { return model; }, guideFacts: () => F.guideFacts(model) };
const { lessons, probes } = D.modelLessons(tr, mc);

ok(lessons.map((l) => l.id).join() === 'modelcraft.first-model,modelcraft.cut-a-hole,modelcraft.ready-to-print', 'three lessons, the first one first', lessons.map((l) => l.id).join());
ok(!missing.length, 'every word is in en.json', missing.join());
ok(lessons.every((l) => l.badge.title && l.steps.every((s) => s.hints.length && (s.done.event || probes[s.done.probe]))), 'every step has a hint and a way to tick');
ok(Object.values(probes).every((f) => f() === false), 'an empty model: every probe is false');

const box = (def) => { M.addPolygon(def, [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]], [0, 0, 1]); M.pushPull(def, [...def.faces.keys()].at(-1), 2); };
const circle = (def) => M.addPolygon(def, M.ngonPts([1, 1, 2], [0, 0, 1], [1, 0, 0], 0.4, 24), [0, 0, 1]);
const disc = (def) => [...def.faces].find(([, f]) => f.loops.length === 1 && f.loops[0].length === 24)[0];
const edit = (fn) => model.change('t', (m) => fn(m.root));

const engine = () => { const L = createLessons({ app: 'modelcraft' }); for (const l of lessons) L.register(l); for (const [k, f] of Object.entries(probes)) L.probe(k, f); return L; };
const look = (L) => { for (let i = 0; i < 8 && L.emit('model', {}); i++); };
const at = (L) => L.current()?.step || null;

const L = engine(); L.start('modelcraft.cut-a-hole');
ok(at(L) === 'solid', 'Cut a hole starts at the solid');
edit(box); look(L); ok(at(L) === 'circle', 'a box ticks it', at(L));
ok(D.holeFacts(model).inner === false && D.holeFacts(model).through === false, 'a plain box has no outline on a face and no hole');
edit(circle); look(L); ok(at(L) === 'through', 'a circle on a face', at(L));
edit((d) => M.pushPull(d, disc(d), -1)); look(L);
ok(at(L) === 'through' && D.holeFacts(model).through === false, 'a pocket that stops inside is not through', at(L));
model.undo(); edit((d) => M.pushPull(d, disc(d), -2)); look(L);
ok(!L.current() && D.holeFacts(model).through === true && L.badges().some((b) => b.id === 'lesson:modelcraft.cut-a-hole'), 'pushed right through: finished, with its badge');

// the same box with its hole inside a group still counts
model = new M.Model();
edit((d) => { box(d); circle(d); M.pushPull(d, disc(d), -2); model.makeGroup(d, [...d.faces.keys()].map((id) => ({ t: 'f', id })), 'group', 'Holed'); });
ok(D.holeFacts(model).through === true, 'a holed solid inside a group', JSON.stringify(D.holeFacts(model)));

// a pulled boss is an outline on a face but not a hole
model = new M.Model();
edit((d) => { box(d); circle(d); M.pushPull(d, disc(d), 0.5); });
ok(D.holeFacts(model).inner === true && D.holeFacts(model).through === false, 'a boss is not a hole');

// a mesh object: the same answer from its half-edges (faces with a hole arrive as triangles)
for (const [depth, want] of [[null, false], [-2, true]]) {
  const d = new M.Def('x', 'group', 'x');
  box(d); if (depth) { circle(d); M.pushPull(d, disc(d), depth); }
  const def = new M.MeshDef('y', 'y', M.meshFromGeometry(d).mesh);
  const got = D.holeFacts({ walkShown: (cb) => cb(def, null, []) });
  ok(got.through === want, 'a mesh ' + (want ? 'with a tunnel is through' : 'box is not'), JSON.stringify(got));
}

{
  const P = engine(); P.start('modelcraft.ready-to-print');
  ok(at(P) === 'check', 'a solid already there ticks the first step', at(P));
  P.emit('print.check'); P.emit('print.read'); P.emit('print.export');
  ok(!P.current(), 'the check, its window and an export finish it');
}
const src = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
ok(['print.check', 'print.read', 'print.export'].every((e) => src('print-check-ui.js').includes(`emit('${e}')`)) && src('export-ui.js').includes("emit('print.export')"), 'the page sends the print events');

// MW.223 catch-up: the next button pointed out. Every point is a real lesson step with selectors; the app finds the button and pulses it
{
  const stepKeys = new Set(lessons.flatMap((l) => l.steps.map((s) => l.id + '/' + s.id)));
  const keys = Object.keys(D.LESSON_POINTS);
  ok(keys.length > 0 && keys.every((k) => stepKeys.has(k)), 'every pointed step is a step of a lesson', keys.filter((k) => !stepKeys.has(k)).join());
  ok(keys.every((k) => Array.isArray(D.LESSON_POINTS[k]) && D.LESSON_POINTS[k].length && D.LESSON_POINTS[k].every((s) => typeof s === 'string' && s.length)), 'each has one or more selectors');
  ok(Object.isFrozen(D.LESSON_POINTS), 'the table is frozen');
  const sm = fs.readFileSync(path.join(APP, 'shell-mount.js'), 'utf8'), css = fs.readFileSync(path.join(APP, 'modelcraft.css'), 'utf8');
  ok(/export function pointAtStep/.test(sm) && sm.includes("'[data-k=\"hint\"]'") && sm.includes('cc-lesson-point') && /lessonPointer\(\);/.test(sm), 'shell-mount.js points on the Hint button');
  ok(css.includes('.cc-lesson-point'), 'the app css has the pulse');
  // the engine is untouched: no hint hook was added
  const eng = fs.readFileSync(path.join(REPO, 'public_html/assets/scripts/app-lessons.js'), 'utf8');
  ok(!/cc-lesson-point/.test(eng), 'the shared panel was not edited');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
