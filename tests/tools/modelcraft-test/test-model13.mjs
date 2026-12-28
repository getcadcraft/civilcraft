#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-model13.mjs: the Node-side checks of the 0.13 ModelCraft rows of session model-13 (the page side is browser-model13.mjs).
 *   node tools/modelcraft-test/test-model13.mjs
 * Sections: floor grid + turntable (ORS4.33), same look + sharp edges (ORS4.34).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8')) });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const near = (a, b, tol = 1e-12) => Math.abs(a - b) <= tol * (1 + Math.abs(b));
const M = await imp('model.js');

console.log('== ORS4.33 floor grid and turntable');
{
  const { niceStep, floorGridLines, createSpin } = await imp('view-floor-mc.js'), { Camera } = await imp('camera.js');
  for (const [span, want] of [[30, 5], [1000, 100], [0.03, 0.005], [100, 10], [20, 2], [1, 0.1]]) ok(niceStep(span) === want, `niceStep(${span}) = ${want}`, String(niceStep(span)));
  ok(niceStep(0) === 1 && niceStep(NaN) === 1 && niceStep(-4) === 1, 'a bad span gives step 1');
  const g = floorGridLines(30, 5);
  ok(g.n === 6 && g.extent === 30 && g.lines.length === 4 * (2 * 2 * 6 + 2), 'R 30, step 5: six lines each side, both ways, plus the two through the origin');
  ok([...g.lines.slice(-8)].join() === '0,-30,0,30,-30,0,30,0', 'the two through the origin are last');
  ok(floorGridLines(1e12, 1).n === 40, 'never more than 40 lines a side (' + floorGridLines(1e12, 1).n + ')');
  let allOn = true;
  for (let i = 0; i < g.lines.length; i += 4) { const [x1, y1, x2, y2] = g.lines.slice(i, i + 4); if (!((x1 === x2 && Math.abs(y1) === g.extent && Math.abs(y2) === g.extent) || (y1 === y2 && Math.abs(x1) === g.extent && Math.abs(x2) === g.extent))) allOn = false; if (x1 === x2 && (x1 / 5) % 1) allOn = false; }
  ok(allOn, 'every line runs edge to edge on a multiple of the step');
  const c = new Camera(); c.eye = [10, 0, 5]; c.target = [0, 0, 0];
  let t = 0, q = []; const frames = [];
  const s = createSpin({ cam: c, now: () => t, raf: (f) => { q.push(f); return q.length; }, cancel: () => { q = []; }, onFrame: () => frames.push(t) });
  ok(!s.on, 'spin off to start with');
  s.start(); for (let i = 0; i < 120; i++) { t += 1000 / 60; q.pop()?.(); }   // two seconds at 60 frames a second
  ok(near(Math.atan2(c.eye[1], 10) , 0) === false && Math.abs((Math.atan2(c.eye[1], c.eye[0]) * 180 / Math.PI) - 30) < 1e-9, 'two seconds at 15 degrees a second = 30 degrees, to 9 places');
  ok(near(Math.hypot(...c.eye), Math.hypot(10, 5), 1e-13) && near(c.eye[2], 5, 1e-13), 'distance and height kept (15 digits)');
  // the same real time at 20 frames a second turns the same angle (real elapsed time, not a step per frame)
  const c2 = new Camera(); c2.eye = [10, 0, 5]; c2.target = [0, 0, 0]; let t2 = 0, q2 = [];
  const s2 = createSpin({ cam: c2, now: () => t2, raf: (f) => { q2.push(f); return 1; }, cancel: () => {} }); s2.start();
  for (let i = 0; i < 40; i++) { t2 += 50; q2.pop()?.(); }
  ok(Math.abs(Math.atan2(c2.eye[1], c2.eye[0]) * 180 / Math.PI - 30) < 1e-9, 'at 20 frames a second it is the same 30 degrees');
  ok(s.stop() === true && !s.on && s.stop() === false, 'stop() stops once and says so');
  const before = c.eye.slice(); t += 1000; q.pop()?.(); ok(c.eye.join() === before.join(), 'a stopped turntable does not move');
  ok(s.toggle() === true && s.toggle() === false, 'toggle');
}

console.log('== ORS4.34 same look, sharp edges');
{
  const { sameLookFaces, sharpEdges } = await imp('select-look-mc.js');
  const m = new M.Model();
  const def = m.root;
  // a 4 x 3 x 2.5 box, then a wedge-like second solid: a pyramid-ish cut is not needed; the box has 12 edges of 90 degrees
  m.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5); });
  const faces = [...def.faces.keys()];
  ok(faces.length === 6, 'a box has 6 faces', String(faces.length));
  ok(sameLookFaces(def, [faces[0]]).length === 6, 'no colours: one look, six faces');
  m.change('paint', (mm) => { for (const id of faces.slice(0, 2)) mm.root.faces.get(id).color = '#c03030'; for (const id of faces.slice(2, 3)) mm.root.faces.get(id).color = 'mat:wood'; });
  ok(sameLookFaces(def, [faces[0]]).join() === faces.slice(0, 2).join(), 'a red face finds both red faces');
  ok(sameLookFaces(def, [faces[2]]).join() === String(faces[2]), 'a material finds only faces with that material');
  ok(sameLookFaces(def, [faces[0], faces[2]]).length === 3, 'two selected looks join');
  ok(sameLookFaces(def, [faces[5]]).length === 3, 'the default look: the three unpainted faces');
  ok(sameLookFaces(def, ['nope']).length === 0 && sameLookFaces(def, []).length === 0, 'nothing found for nothing');
  def.faces.get(faces[1]).hidden = true;
  ok(sameLookFaces(def, [faces[0]]).join() === String(faces[0]), 'a hidden face is not selected');
  delete def.faces.get(faces[1]).hidden;
  const e90 = sharpEdges(def, 30);
  ok(e90.length === 12 && e90.every((e) => near(e.turn, 90, 1e-12)), 'all 12 edges of a box turn by 90 degrees (15 digits)', e90.map((e) => e.turn).join());
  ok(sharpEdges(def, 89.9).length === 12 && sharpEdges(def, 90).length === 0 && sharpEdges(def, 91).length === 0, 'the limit is "more than": 89.9 finds 12, 90 finds none');
  // a roof on the box: a gable, whose ridge turns by 60 degrees and whose eaves 90 + 30
  m.change('soft', (mm) => { const eid = [...mm.root.edges.keys()][0]; mm.root.edges.get(eid).soft = true; });
  ok(sharpEdges(def, 30).length === 11, 'a soft edge is not counted');
  m.change('unsoft', (mm) => { for (const e of mm.root.edges.values()) delete e.soft; });
  m.change('hide', (mm) => { [...mm.root.edges.values()][1].hidden = true; });
  ok(sharpEdges(def, 30).length === 11, 'a hidden edge is not counted');
  // an open border: a single square has edges of one face
  const m2 = new M.Model();
  m2.change('sq', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 2, 2)); });
  ok(sharpEdges(m2.root, 0).length === 0, 'the edges of one face have no angle and are left out');
  // a fold: two squares at 120 degrees to each other (turn of 60)
  // perf: linear in faces (rule 61) - 40,000 faces in a grid of boxes' worth of coplanar quads
  const big = new M.Model();
  const N = 200;
  big.change('grid', (mm) => {
    const d = mm.root; let vid = 0; const vs = new Map();
    const V = (i, j) => { const k = i + ',' + j; if (!vs.has(k)) { const id = 'g' + (vid++); d.verts.set(id, [i, j, 0]); vs.set(k, id); } return vs.get(k); };
    const ek = new Map();
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const l = [V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1)];
      d.faces.set('q' + i + '_' + j, { loops: [l] });
      for (let k = 0; k < 4; k++) { const a = l[k], b = l[(k + 1) % 4], kk = a < b ? a + '|' + b : b + '|' + a; if (!ek.has(kk)) { ek.set(kk, 1); d.edges.set('e' + ek.size, { a, b }); } }
    }
  });
  const t0 = performance.now(); const sh = sharpEdges(big.root, 10); const dt = performance.now() - t0;
  ok(sh.length === 0 && big.root.faces.size === N * N, '40,000 flat faces: none sharp');
  ok(dt < 1500, `sharpEdges on 40,000 faces / 80,000 edges took ${dt.toFixed(0)} ms (limit 1500)`);
  console.log(`   (${dt.toFixed(0)} ms for ${big.root.faces.size} faces)`);
}

console.log('== ORS4.35 restore points, revert, repeat');
{
  const R = await imp('restore-mc.js');
  const m = new M.Model();
  const box = (mm, w) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], w, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5); };
  m.change('box', (mm) => box(mm, 4));
  const text = m.snapshot();
  const z = await R.packSnapshot(text);
  ok(z.length < text.length, `packed ${text.length} -> ${z.length} characters`);
  ok((await R.unpackSnapshot(z)) === text, 'pack and unpack give the same text (every byte)');
  m.change('more', (mm) => { for (const f of mm.root.faces.values()) f.color = '#c03030'; });
  const nF = m.root.faces.size, colored = m.snapshot();
  // bring a point back as ONE undo step, and undo returns
  const depth = m.undoStack.length;
  m.change('Restore: p', (mm) => { mm.restore(text); });
  ok(m.undoStack.length === depth + 1, 'bringing a point back is one undo step');
  ok(![...m.root.faces.values()].some((f) => f.color), 'the colours are gone (back at the point)');
  m.undo();
  ok(m.snapshot() === colored, 'Undo returns exactly to where it was (snapshot text equal)');
  // revert: a Snap taken at save time
  const saved = m.snap();
  m.change('edit1', (mm) => { for (const f of mm.root.faces.values()) delete f.color; });
  m.change('edit2', (mm) => { [...mm.root.faces.values()][0].color = '#00ff00'; });
  m.change('Revert', (mm) => { mm.restore(saved); });
  ok(m.snapshot() === colored && m.root.faces.size === nF, 'revert puts the saved model back, after two edits');
  m.undo();
  ok([...m.root.faces.values()][0].color === '#00ff00', 'Undo of the revert brings the edits back');
  // list rules
  let list = [];
  for (let i = 0; i < R.MAX_POINTS; i++) { const r = R.addPoint(list, { id: 'p' + i, name: 'n' + i, at: 1, bytes: 1, z: 'AAAA' }); ok(r.ok, 'point ' + i + ' fits'); list = r.list; }
  const over = R.addPoint(list, { id: 'x', name: 'x', at: 1, bytes: 1, z: 'AAAA' });
  ok(!over.ok && over.code === 'restore.err.count' && over.list.length === R.MAX_POINTS, 'the 21st point is refused, nothing dropped');
  const fat = R.addPoint([], { id: 'f', name: 'f', at: 1, bytes: 1, z: 'A'.repeat(R.MAX_TOTAL + 1) });
  ok(!fat.ok && fat.code === 'restore.err.size', 'a point over the size limit is refused');
  ok(R.removePoint(list, 'p3').length === 19 && R.renamePoint(list, 'p3', 'new').find((p) => p.id === 'p3').name === 'new', 'delete and rename');
  ok(R.cleanList([{ id: 'a', name: 'b', at: 1, z: 'AAAA' }, { id: 'b', name: 'c', at: 'x', z: 'AA' }, { id: 'c', name: 'd', at: 1, z: '<script>' }, null, 5]).length === 1, 'an untrusted file keeps only well-formed points');
  ok(/(UTC|GMT|[A-Z]{3,5}|[+-]\d)/.test(R.stampText(Date.UTC(2026, 11, 4, 14, 3), 'en-US', 'UTC')) && R.stampText(Date.UTC(2026, 11, 4, 14, 3), 'en-US', 'UTC').includes('UTC'), 'a stamp always names its time zone', R.stampText(Date.UTC(2026, 11, 4, 14, 3), 'en-US', 'UTC'));
  // repeat: the last button clicked, minus the commands that must not repeat
  const mk = (act) => ({ dataset: { act }, isConnected: true, disabled: false, clicks: 0, click() { this.clicks++; }, closest() { return this; } });
  const rp = R.createRepeat({ skip: ['undo'] }), a = mk('flip-x'), u = mk('undo');
  ok(rp.run() === false, 'nothing to repeat at first');
  rp.note(a); rp.note(u);
  ok(rp.run() === true && a.clicks === 1 && u.clicks === 0, 'Undo is not repeated; the last real command is clicked again');
  a.isConnected = false; ok(rp.run() === false, 'a button that left the page is not clicked');
}

console.log('== ORS4.44 compare, solo and duplicate lamps, scene copy, frame guide');
{
  const C = await imp('render/compare.js'), L = await imp('lights-solo-mc.js'), F = await imp('render-frame-mc.js');
  ok(C.clampPos(-5) === 0 && C.clampPos(140) === 100 && C.clampPos(49.6) === 50 && C.clampPos('x') === 50, 'divider position is a whole percent from 0 to 100');
  ok(C.clipFor(30) === 'inset(0 0 0 30%)' && C.clipFor(0) === 'inset(0 0 0 0%)', 'the new picture is clipped to the right of the divider');
  ok(C.sameSize({ w: 4, h: 3 }, { w: 4, h: 3 }) && !C.sameSize({ w: 4, h: 3 }, { w: 3, h: 4 }) && !C.sameSize(null, { w: 1, h: 1 }), 'same size check');
  const mkL = (arr) => new Map(arr.map(([id, on]) => [id, { kind: 'point', p: [1, 2, 3], dir: [0, 0, -1], size: [0.06, 0.06], on, name: 'n' + id }]));
  let lights = mkL([[1, true], [2, true], [3, false]]);
  ok(!L.isSolo(lights, 1), 'not solo while others are on');
  const pl = L.soloPlan(lights, 1, null);
  ok(pl.patches.length === 1 && pl.patches[0][0] === 2 && pl.patches[0][1].on === false, 'only the lamps that were on change (lamp 3 was already off)');
  for (const [k, p] of pl.patches) lights.get(k).on = p.on;
  ok(L.isSolo(lights, 1), 'now lamp 1 is solo');
  const back = L.soloPlan(lights, 1, pl.was);
  for (const [k, p] of back.patches) lights.get(k).on = p.on;
  ok(lights.get(1).on && lights.get(2).on && !lights.get(3).on, 'solo again: the lamps are back as they were (3 stays off)');
  ok(L.soloPlan(mkL([[1, true]]), 1, null).patches.length === 0, 'a single lamp has nothing to solo');
  ok(L.soloPlan(lights, 99, null).patches.length === 0, 'an unknown lamp changes nothing');
  const d = L.duplicateLight({ kind: 'spot', p: [1, 2, 3], dir: [0, 0, -1], size: [0.06, 0.06], on: true, name: 'Desk', lumens: 900, angle: 40, color: '#fff1dc' }, 0.5);
  ok(d.p.join() === '1.5,2,3' && d.name === 'Desk copy' && d.lumens === 900 && d.angle === 40, 'duplicate: moved 0.5 along X, named, same strength');
  const m = new M.Model();
  const id = m.change('lamp', (mm) => mm.addLight({ kind: 'spot', p: [0, 0, 3], dir: [0, 0, -1], lumens: 900 }), []);
  const nid = m.change('dup', (mm) => mm.addLight(L.duplicateLight(mm.lights.get(id))), []);
  ok(m.lights.size === 2 && nid !== id && m.lights.get(nid).p[0] === 0.5, 'the model gets a second lamp with a new id');
  m.undo(); ok(m.lights.size === 1, 'one undo takes the copy away');
  // frame guide
  let r = F.frameRect(1000, 500, 1);
  ok(r.x === 250 && r.w === 500 && r.h === 500 && !r.wider, 'a square picture in a 2:1 view: the middle 500 x 500');
  r = F.frameRect(1000, 500, 2);
  ok(r.x === 0 && r.w === 1000 && !r.wider, 'a picture with the view\'s own aspect fills the view');
  r = F.frameRect(1000, 500, 3);
  ok(r.wider && r.w === 1000, 'a wider picture is flagged: it shows more at the sides');
  r = F.frameRect(800, 600, 0.5);
  ok(near(r.w, 300, 1e-12) && near(r.x, 250, 1e-12), 'a portrait picture is 300 wide, centred (15 digits)');
  ok(F.frameRect(800, 600, NaN).w === 800, 'a bad aspect falls back to the view');
}

// MW.1551: the grid and ground seen from underneath (one measure in each app, the same numbers)
for (const [who, file] of [['ModelCraft', 'public_html/assets/apps/modelcraft/dev/view-floor-mc.js'], ['PartCraft', 'public_html/assets/apps/partcraft/dev/view-below.js']]) {
  const B = await import(new URL('../../' + file, import.meta.url));
  const at = (deg, h = null) => B.belowAmount([0, Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)], [0, 0, 1], h);
  ok(at(-90) === 0 && at(-30) === 0 && at(0) === 0, who + ': from above and edge-on count as not below');
  ok(at(6) === 1 && at(30) === 1 && at(90) === 1, who + ': 6 degrees past edge-on is fully below');
  let prev = 0, biggest = 0, rising = true;
  for (let d = -2; d <= 8; d += 0.25) { const a = at(d); rising &&= a >= prev; biggest = Math.max(biggest, a - prev); prev = a; }
  ok(rising && biggest < 0.07, who + ': turning through edge-on rises steadily in small steps', String(biggest));
  ok(at(40, 2) === 0 && at(40, -2) === 1, who + ': in perspective an eye above the plane sees its top side');
  ok(B.belowFade(0, 0) === 1 && B.belowFade(1, 100) === 1 && B.belowFade(1, 50) === 0.5 && B.belowFade(1, 0) === 0, who + ': the fill keeps the setting\'s share');
  ok(B.cleanBelow(undefined) === 100 && B.cleanBelow(-5) === 0 && B.cleanBelow(150) === 100 && B.cleanBelow(49.6) === 50 && B.cleanBelow('0') === 100, who + ': the setting is 0 to 100, else 100');
  if (B.belowLines) ok(Math.abs(B.belowLines(1, 0) - 1 / 3) < 1e-15 && B.belowLines(1, 100) === 1 && B.belowLines(0, 0) === 1, who + ': grid lines thin to a third at 0 %');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
