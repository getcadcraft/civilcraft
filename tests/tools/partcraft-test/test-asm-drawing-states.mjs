#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// 0.14 MW.396: other saved states of an assembly drawn over a view (asm-state-view.js, asm-sheet.js, drawing-model.js).
// Run: node tools/partcraft-test/test-asm-drawing-states.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js');
const { regenerate } = await import(DEV + 'kernel.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const ST = await import(DEV + 'asm-states.js'), SV = await import(DEV + 'asm-state-view.js'), SH = await import(DEV + 'asm-sheet.js');
const DM = await import(DEV + 'drawing-model.js');
const M = await Module(); M.setup();
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('  ok   ' + name); };

const part = P.newPart('Box');
const sk = S.newSketch(); S.addRect(sk, [-20, -10], [20, 10]);
const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
const built = regenerate(P.readPart(P.toJSON(part)), M, { checkpoints: false });
const asm = A.newAssembly('T');
const box = A.insertPart(asm, part), lid = A.insertPart(asm, part, { pid: box.part });
const builds = new Map([[box.part, built]]);
const front = { kind: 'base', name: 'front' };
const j = A.addJoint(asm, 'revolute', { inst: box.id, plane: front }, { inst: lid.id, plane: front }, { angle: 0 });
const world0 = () => A.placeAll(asm, builds).world;
const shut = ST.captureState(asm, 'Shut');
j.angle = 100;
const open = ST.captureState(asm, 'Open');
j.angle = 0;
const before = JSON.stringify([asm.instances, asm.joints, asm.states]);
const world = world0();

test('places of a state are worked out without touching the assembly', () => {
  const pl = SV.statePlaces(asm, builds, open.id);
  assert.ok(pl && pl.get(lid.id));
  assert.equal(JSON.stringify([asm.instances, asm.joints, asm.states]), before);
  assert.equal(j.angle, 0);
  assert.ok(!SV.sameMat(pl.get(lid.id), world.get(lid.id)));
});
test('moved parts: only the lid moved in Open; nothing in Shut', () => {
  assert.deepEqual(SV.movedParts(asm, world, SV.statePlaces(asm, builds, open.id), open.id), [lid.id]);
  assert.deepEqual(SV.movedParts(asm, world, SV.statePlaces(asm, builds, shut.id), shut.id), []);
});
test('a part hidden in the state is not drawn', () => {
  open.parts[lid.id].hidden = true;
  assert.deepEqual(SV.movedParts(asm, world, SV.statePlaces(asm, builds, open.id), open.id), []);
  delete open.parts[lid.id].hidden;
});
test('a state that is not there has no places', () => assert.equal(SV.statePlaces(asm, builds, 'q999'), null));
test('phantom lines: ticked view gets them and a bigger box about the same middle; the others are unchanged', () => {
  const scene = SH.asmScene(asm, builds, world);
  const plain = SH.asmViewData(scene, {}, M);
  const d = { layout: { front: { states: [open.id] } } };
  const withP = SH.asmViewData(SH.asmScene(asm, builds, world), d, M);
  assert.ok(withP.views.front.phantom.length > 0 && !plain.views.front.phantom);
  assert.deepEqual(withP.views.front.visible, plain.views.front.visible);
  const a = plain.views.front.box, b = withP.views.front.box;
  assert.ok(b.u1 - b.u0 >= a.u1 - a.u0 - 1e-9 && b.v1 - b.v0 >= a.v1 - a.v0 - 1e-9);
  assert.ok(Math.abs((a.u0 + a.u1) - (b.u0 + b.u1)) < 1e-9 && Math.abs((a.v0 + a.v1) - (b.v0 + b.v1)) < 1e-9);
  assert.ok(!withP.views.top.phantom && withP.views.top.stateable);
});
test('saved again: the phantom lid follows; the key of the session changes with it', () => {
  const sceneA = SH.asmScene(asm, builds, world);
  const p1 = JSON.stringify(SH.asmViewData(sceneA, { layout: { front: { states: [open.id] } } }, M).views.front.phantom);
  j.angle = 60; ST.updateState(asm, open.id); j.angle = 0;
  const p2 = JSON.stringify(SH.asmViewData(SH.asmScene(asm, builds, world), { layout: { front: { states: [open.id] } } }, M).views.front.phantom);
  assert.notEqual(p1, p2);
});
test('a deleted state drops out and is counted; the tick list is cleaned', () => {
  const d = { layout: { front: { states: [open.id] }, top: { states: [open.id, shut.id], at: [1, 2] } } };
  assert.deepEqual(SV.ticked(d, 'front', asm), [open.id]);
  ST.deleteState(asm, open.id);
  assert.deepEqual(SV.ticked(d, 'front', asm), []);
  assert.equal(SV.untick(d, open.id), 2);
  assert.equal(d.layout.front, undefined);
  assert.deepEqual(d.layout.top, { states: [shut.id], at: [1, 2] });
  const gone = SH.asmViewData(SH.asmScene(asm, builds, world), { layout: { front: { states: [open.id] } } }, M);
  assert.ok(!gone.views.front.phantom);
});
test('saved view data round trip; an old drawing is unchanged; a bad list is refused', () => {
  const base = { layout: { front: { at: [10, 20], states: ['q3', 'q4'] } } };
  const out = {};
  DM.readViewSet(JSON.parse(JSON.stringify(base)), out);
  assert.deepEqual(out.layout.front.states, ['q3', 'q4']);
  const old = {}; DM.readViewSet({ layout: { front: { at: [10, 20] } } }, old);
  assert.deepEqual(old.layout, { front: { at: [10, 20] } });
  assert.throws(() => DM.readViewSet({ layout: { front: { states: ['<x>'] } } }, {}));
  assert.throws(() => DM.readViewSet({ layout: { front: { states: 'q1' } } }, {}));
});
console.log(n + ' passed');
