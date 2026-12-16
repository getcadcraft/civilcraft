#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw664-home-view.mjs — MW.664: roll and level maths (view-turn.js), the home view store (named-views.js) and that a
 * part and an assembly keep it through save and open.
 *   node tools/partcraft-test/test-mw664-home-view.mjs
 */
const D = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);
const V = await import(new URL('view-turn.js', D));
const NV = await import(new URL('named-views.js', D));
const P = await import(new URL('part.js', D));
const A = await import(new URL('assembly.js', D));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const near = (a, b, m, e = 1e-9) => ok(a.every((x, i) => Math.abs(x - b[i]) <= e), `${m}: ${a} vs ${b}`);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const deg = Math.PI / 180;

// ---- roll: looking along -Z with +Y up, clockwise picture = the screen's up leans left (-X)
near(V.rollUp([0, 0, -1], [0, 1, 0], 90), [-1, 0, 0], 'a quarter roll clockwise');
near(V.rollUp([0, 0, -5], [0, 1, 0], -90), [1, 0, 0], 'the other way, a direction of any length');
const dir = [-1, -0.8, -1], n = dir.map((x) => x / Math.hypot(...dir));
const level = V.levelUp(dir);
let up = level;
for (let i = 0; i < 3; i++) up = V.rollUp(dir, up, 15);
ok(Math.abs(Math.acos(dot(up, level)) / deg - 45) < 1e-9, 'three steps of 15 = 45 degrees');
ok(Math.abs(dot(up, n)) < 1e-12 && Math.abs(Math.hypot(...up) - 1) < 1e-12, 'rolled up stays square to the sight and unit');
for (let i = 0; i < 24; i++) up = V.rollUp(dir, up, 15);
near(up, V.rollUp(dir, level, 45), 'a full turn comes back', 1e-12);
// ---- level
ok(level[1] > 0 && Math.abs(dot(level, n)) < 1e-12, 'level up points up, square to the sight');
ok(Math.abs(level[0] * n[2] - level[2] * n[0]) < 1e-12, 'level up lies in the upright plane through the sight');
ok(V.levelUp([0, -1, 0]) === null && V.levelUp([0, 3, 0]) === null && V.levelUp([0.005, -1, 0]) === null, 'straight down or up: none');
ok(V.levelUp([0.05, -1, 0]) !== null, 'a little off straight down: level');
ok(V.cleanView(null).rollStep === 15 && V.cleanView({ rollStep: 45 }).rollStep === 45 && V.cleanView({ rollStep: 7 }).rollStep === 15, 'roll step setting');

// ---- the store
const cam = { eye: [10, 20, 30], target: [0, 0, 0], up: [0, 1, 0], half: 40, lens: 'parallel' };
const hide = { bodies: [], sketches: [], planes: false };
const doc = {};
ok(NV.homeCam(doc) === null && !NV.clearHome(doc), 'no home view to start');
ok(!NV.setHomeCam(doc, { ...cam, half: NaN }) && !('homeView' in doc), 'a bad camera is refused');
ok(NV.setHomeCam(doc, cam) && NV.homeCam(doc).half === 40 && doc.homeView.cam.eye !== cam.eye, 'a camera is copied');
const v = NV.addView(doc, { name: 'Front', cam: { ...cam, half: 7 }, hide });
ok(NV.setHomeView(doc, v.id) && NV.homeCam(doc).half === 7 && !NV.setHomeView(doc, 'v99'), 'a saved view as home');
NV.updateView(doc, v.id, { cam: { ...cam, half: 9 }, hide });
ok(NV.homeCam(doc).half === 9, 'the home view follows its saved view');
NV.removeView(doc, v.id);
ok(doc.homeView.cam.half === 9 && !doc.homeView.view, 'deleting that view leaves the home view where it was');
ok(NV.clearHome(doc) && !('homeView' in doc), 'reset');
ok(NV.readHome(undefined, doc).bad === false && NV.readHome({ view: 'v5' }, doc).bad && NV.readHome({ cam: { eye: 1 } }, doc).bad && NV.readHome('x', doc).bad, 'damaged is said');

// ---- a part and an assembly keep it
for (const [what, make, write, read] of [['part', () => P.newPart('Plate'), P.toJSON, P.readPart], ['assembly', () => A.newAssembly('Asm'), A.toJSON, A.readAssembly]]) {
  const d = make();
  ok(!write(d).includes('homeView') && !read(write(d)).homeView, what + ': none = no key');
  NV.setHomeCam(d, cam);
  near(read(write(d)).homeView.cam.eye, cam.eye, what + ': kept through save and open');
  const s = NV.addView(d, { name: 'A', cam, hide });
  NV.setHomeView(d, s.id);
  ok(read(write(d)).homeView.view === s.id, what + ': the link to a saved view is kept');
  const j = JSON.parse(write(d)); j.homeView = { cam: null };
  ok(!read(JSON.stringify(j)).homeView, what + ': a damaged home view is left out, the file opens');
}
ok(A.lastHomeViewDropped() === true, 'the assembly says a damaged one was left out');

console.log(`test-mw664-home-view: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
