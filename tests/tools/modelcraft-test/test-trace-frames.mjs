#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.1363: trace-frames.js on the model in Node: boards, one Undo, drawings, copy, clear, save and reopen.   node tools/modelcraft-test/test-trace-frames.mjs
import assert from 'node:assert';
import * as T from '../../public_html/assets/apps/modelcraft/dev/trace-frames.js';
import { Model, addEdge, toBase64 } from '../../public_html/assets/apps/modelcraft/dev/model.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const png = (k) => toBase64(Uint8Array.of(137, 80, 78, 71, k, 1, 2, 3));
const m = new Model();
const images = [0, 1, 2, 3, 4, 5].map((k) => m.addImage({ name: 'f' + k, mime: 'image/png', data: png(k % 5), avg: '#808080' }));
const words = (k, v) => ({ folder: `${v.name} pictures`, frame: `Frame ${v.n}`, picture: `${v.name} picture` })[k];
let rec;
const axes = T.boardAxes('ground');
t('boards: one step, tags, only the first shown, equal pictures kept once', () => {
  assert.equal(images[5], images[0]); assert.equal(m.images.size, 5);
  m.change('trace', () => { rec = T.buildTracing(m, { name: 'walk', frames: images.map((image, i) => ({ image, delayMs: 40 + i * 10 })), w: 100, h: 50, width: 1, axes, words }); });
  assert.equal(m.root.insts.size, 6);
  assert.deepEqual(rec.frames.map((f) => f.tag).slice(0, 2), ['walk: Frame 01', 'walk: Frame 02']);
  assert.equal(m.hiddenTags().size, 5);
  assert.equal(rec.height, 0.5);
  assert.equal(T.cleanTracings([rec], m).length, 1);
  assert.equal(m.undoStack.length, 1);
  m.undo();
  assert.equal(m.root.insts.size, 0); assert.equal(m.tags.length, 0); assert.equal(T.cleanTracings([rec], m).length, 0, 'undone: no tracing');
  m.redo();
  assert.equal(T.cleanTracings([rec], m).length, 1);
});
t('drawing, copy to the next frame (nothing doubled), clear', () => {
  const a = T.findFrame(m, rec.frames[4]), b = T.findFrame(m, rec.frames[5]);
  assert.equal(T.hasDrawing(a.def, rec.frames[4].pic), false);
  m.change('line', () => addEdge(m.def(a.def.id), [0, 0, 0], [0.2, 0.1, 0]));
  const A = () => T.findFrame(m, rec.frames[4]).def, B = () => T.findFrame(m, rec.frames[5]).def;
  m.change('copy', () => T.copyDrawing(m, A(), rec.frames[4].pic, B()));
  m.change('copy', () => T.copyDrawing(m, A(), rec.frames[4].pic, B()));
  assert.equal(B().edges.size, 1); assert.equal(B().insts.size, 1, 'only its own picture');
  assert.deepEqual(T.collectDrawing(m, B(), rec.frames[5].pic).segs, [[[0, 0, 0], [0.2, 0.1, 0]]]);
  m.change('clear', () => T.clearDrawing(m, B(), rec.frames[5].pic));
  assert.equal(B().edges.size, 0); assert.equal(B().insts.size, 1);
  m.undo(); assert.equal(B().edges.size, 1);
  assert.ok(b);
});
t('a locked picture folder refuses moving or erasing the picture', () => {
  m.folders.find((f) => f.id === rec.folder).locked = true;
  const a = T.findFrame(m, rec.frames[0]);
  assert.throws(() => m.change('erase', () => m.def(a.def.id).insts.delete(a.picIid)));
  m.folders.find((f) => f.id === rec.folder).locked = false;
});
t('save and reopen keeps boards, tags, drawing and the pictures', () => {
  const file = JSON.parse(JSON.stringify({ ...m.toJSON(), images: m.imagesJSON() }));
  const m2 = new Model(); m2.setImages(file.images); m2.load(file);
  const list = T.cleanTracings(JSON.parse(JSON.stringify([rec])), m2);
  assert.equal(list.length, 1); assert.deepEqual(list[0].frames.map((f) => f.delayMs), [40, 50, 60, 70, 80, 90]);
  assert.equal(T.findFrame(m2, list[0].frames[4]).def.edges.size, 1);
  assert.equal(m2.images.size, 5);
});
t('names, budget, video plan, axes', () => {
  assert.equal(T.freeName(m, [rec], 'walk'), 'walk 2');
  assert.equal(T.overBudget(m, [png(9)]), null);
  assert.equal(T.overBudget(m, Array.from({ length: 300 }, (_, i) => 'A' + i)), 'count');
  assert.equal(T.overBudget(m, ['A'.repeat(23e6), 'B'.repeat(23e6), 'C'.repeat(23e6), 'D'.repeat(23e6), 'E'.repeat(23e6)]), 'size');
  assert.deepEqual(T.videoPlan([100, 200, 100]), { fps: 10, counts: [1, 2, 1], seconds: 0.4 });
  const p = T.videoPlan([10, 10, 10, 10]); assert.equal(p.fps, 50); assert.ok(Math.abs(p.seconds - 0.08) < 1e-9);
  const c = T.boardAxes('camera', { eye: [0, -5, 3], target: [0, 0, 0] });
  assert.deepEqual(c.u.map(Math.round), [1, 0, 0]); assert.deepEqual(c.v.map(Math.round), [0, 0, 1]);
});
console.log(`${n} passed`);
