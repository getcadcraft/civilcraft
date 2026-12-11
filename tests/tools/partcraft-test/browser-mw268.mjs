#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw268.mjs — 0.14 MW.268 on https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel), with a real mouse
 * and keyboard: a ready shape chosen with nothing picked waits; the face under the pointer is tinted and dotted; a click on a dot
 * places it there. Then Alt, a hole's center, face-first as before, Esc, a curved face, off the part, Enter, other tools.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw268.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state } = cliArgs();
const h = await startHarness({ state, out: path.join(REPO, 'tmp/mw268/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot, statusText } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const shape = async (kind) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="shape-${kind}"]`); await settle(); };
const newPart = async () => { await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json')); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const feats = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features)));
const last = async () => (await feats()).at(-1);
const state1 = () => pc(() => { const p = window.partcraft, s = p.placing.shown; return { on: p.placing.active, kind: p.placing.kind, n: p.part.features.length, marks: s?.marks || [], mark: s?.mark || null, spot: s?.spot || null, outline: p.view.overlays.has('shape-place'), tint: !!p.view.hl, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').length }; });
const over = async (w, dx = 0, dy = 0) => { const [x, y] = await toPage(w); await page.mouse.move(x + dx, y + dy, { steps: 3 }); await page.waitForTimeout(350); return [x + dx, y + dy]; };
const clickAt = async (w, dx = 0, dy = 0) => { const [x, y] = await over(w, dx, dy); await page.mouse.click(x, y); await settle(); };
const iso = async () => { await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); };
const plate = async () => { await newPart(); await shape('box'); await iso(); return (await feats())[0].id; };
/** The stored point of a shape, back in the part's space. */
const world = (f) => pc(async (f) => { const K = await import('/assets/apps/partcraft/dev/kernel.js'), V = await import('/assets/apps/partcraft/dev/vec.js'), p = window.partcraft; return V.toWorld(K.planeFrame(f.plane, p.regen, p.part), f.at[0], f.at[1]); }, f);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

try {
  console.log('\n== MW.268 choose the shape first');
  // 1. a box, then Cylinder with nothing selected
  let B = await plate();
  ok((await feats()).length === 1 && !(await pc(() => window.partcraft.placing.active)), 'a part with no solid: the first shape lands at once, as before');
  await shape('cylinder');
  let s = await state1();
  ok(s.on && s.kind === 'cylinder' && s.n === 1, 'Cylinder with nothing picked waits and adds nothing yet: ' + (await statusText()));
  await over([8, 20, 5]);
  s = await state1();
  const tally = ['corner', 'mid', 'face'].map((k) => k + ' ' + s.marks.filter((m) => m.kind === k).length).join(', ');
  ok(s.outline && s.tint && s.marks.length === 9 && tally === 'corner 4, mid 4, face 1', `over the top: face tinted, outline drawn, dots: ${tally}`);
  const first = JSON.stringify(s.spot);
  await over([-9, 20, -4]);
  s = await state1();
  ok(JSON.stringify(s.spot) !== first, 'the outline follows the pointer');
  await shot('mw268-1-waiting');
  // 2. near the center dot
  await over([0, 20, 0], 6, 5);
  s = await state1();
  ok(s.mark?.kind === 'face' && /center of the face/.test(await statusText()), 'near the center: the dot is the one in reach: ' + (await statusText()));
  await shot('mw268-2-on-center');
  await clickAt([0, 20, 0], 6, 5);
  let f = await last();
  s = await state1();
  ok(f.kind === 'cylinder' && f.plane.feature === B && f.plane.face === 'end' && f.at[0] === 0 && f.at[1] === 0, 'the cylinder stands on the face center: plane ' + JSON.stringify(f.plane) + ' at ' + JSON.stringify(f.at));
  ok(dist(await world(f), [0, 20, 0]) < 1e-9 && !s.on && !s.outline && !s.bad, 'its axis is 20 and 15 in from the sides of the 40 x 30 top; waiting is over, outline gone');
  ok(/Placed on/.test(await page.textContent('[data-props]')) && /Cylinder1/.test(await page.textContent('[data-props]') + await page.textContent('.pc-tree')), 'Properties open on the new cylinder with Placed on');
  await shot('mw268-2-placed');

  // 3. Box near a corner; then with Alt
  B = await plate();
  await shape('cylinder'); await clickAt([-10, 20, 0]);   // something selected afterwards: the next shape still waits
  await pc(() => window.partcraft.host.commit('x', () => { window.partcraft.part.features.pop(); })); await settle();
  await shape('box');
  ok((await state1()).on, 'Box waits');
  await over([0, 20, 0]);
  await clickAt([20, 20, 15], -6, -2);
  f = await last();
  ok(f.kind === 'box' && f.plane.feature === B && dist(await world(f), [20, 20, 15]) < 1e-6, 'a click near a corner dot: the box point is the corner ' + JSON.stringify(await world(f)) + ' at ' + JSON.stringify(f.at));
  await shot('mw268-3-corner');
  B = await plate();
  await shape('box');
  await over([0, 20, 0]);
  const nearCorner = await toPage([18.8, 20, 13.8]);
  await page.mouse.move(nearCorner[0], nearCorner[1]); await page.waitForTimeout(300);
  const snapped = (await state1()).mark?.kind;
  await page.keyboard.down('Alt'); await page.mouse.move(nearCorner[0], nearCorner[1] + 1); await page.waitForTimeout(300);
  s = await state1();
  ok(snapped === 'corner' && s.on && !s.mark && !s.marks.length, 'Alt held: the dots go away');
  await page.mouse.click(nearCorner[0], nearCorner[1]); await page.keyboard.up('Alt'); await settle();
  f = await last();
  let w = await world(f);
  ok(f.kind === 'box' && dist(w, [18.8, 20, 13.8]) < 0.3 && dist(w, [20, 20, 15]) > 1, 'Alt+click lands where the pointer is: ' + w.map((x) => +x.toFixed(3)).join(', '));

  // 4. a face with a round hole, a cone on it
  B = await plate();
  await pc(async (id) => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.partcraft.host.commit('Hole', () => P.addFeature(window.partcraft.part, 'shape', { kind: 'cylinder', op: 'cut', plane: { kind: 'face', feature: id, face: 'end' }, at: [8, 4], diameter: 8, height: 10 })); }, B);
  await settle(); await iso();
  const hole = await pc(() => { const r = window.partcraft.regen; return r.faces.find((x) => x.type === 'cylinder').axis.o; });
  const hc = [hole[0], 20, hole[2]];
  await shape('cone');
  await over([-12, 20, -6]); await over(hc);
  s = await state1();
  ok(s.mark?.kind === 'circle' && dist(s.mark.p, hc) < 1e-5, 'the hole center has a dot, in reach from inside the hole: ' + JSON.stringify(s.mark));
  await shot('mw268-4-hole');
  await clickAt(hc, 3, 2);
  f = await last(); w = await world(f); s = await state1();
  ok(f.kind === 'cone' && dist(w, hc) < 1e-5 && !s.bad, 'a cone placed there sits on the hole center: ' + w.map((x) => +x.toFixed(6)).join(', '));

  // 5. face first as before; Esc leaves nothing
  B = await plate();
  await clickAt([9, 20, 4]);
  await shape('cylinder');
  f = await last(); s = await state1();
  ok(s.n === 2 && !s.on && f.plane.face === 'end' && dist(await world(f), [9, 20, 4]) < 0.2, 'a face clicked first: placed at once at the clicked point, as before');
  B = await plate();
  const before = JSON.stringify(await feats());
  await shape('sphere'); await over([3, 20, 3]);
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  s = await state1();
  ok(!s.on && !s.outline && !s.tint && JSON.stringify(await feats()) === before, 'Esc: nothing placed, no outline, no tint: ' + (await statusText()));
  await clickAt([3, 20, 3]);
  ok((await feats()).length === 1 && (await pc(() => window.partcraft.pick?.kind)) === 'face', 'a click afterwards picks the face as usual');

  // off the part, a curved face, Enter, other tools, all nine kinds
  await plate(); await shape('torus');
  const off = await pc(() => {   // a spot of the view that is clear of the part and of anything lying over the view, and where its ray meets y = 0
    const v = window.partcraft.view, r = v.canvas.getBoundingClientRect();
    for (const [a, b] of [[0.3, 0.7], [0.7, 0.7], [0.3, 0.3], [0.5, 0.82]]) {
      const x = r.left + a * r.width, y = r.top + b * r.height;
      if (document.elementFromPoint(x, y) !== v.canvas || v.pickAt(x, y, { planes: false, edges: false })) continue;
      const ray = v.ray(x, y).ray, k = -ray.origin.y / ray.direction.y;
      return { x, y, p: [ray.origin.x + k * ray.direction.x, 0, ray.origin.z + k * ray.direction.z] };
    }
    return null;
  });
  await page.mouse.move(off.x, off.y, { steps: 3 }); await page.waitForTimeout(350);
  await page.mouse.click(off.x, off.y); await settle();
  f = await last();
  ok(f.kind === 'torus' && f.plane.kind === 'base' && f.plane.name === 'top' && dist(await world(f), off.p) < 0.01, 'off the part: the top plane at the pointer: ' + f.kind + ' at ' + JSON.stringify(f.at) + ', pointer over ' + off.p.map((x) => +x.toFixed(3)).join(', '));
  await newPart(); await shape('cylinder'); await iso(); await shape('box');
  await over([0, 12, 10]);
  s = await state1();
  ok(s.on && !s.tint && !s.outline && /flat faces/.test(await statusText()), 'a curved face is not tinted: ' + (await statusText()));
  const [qx, qy] = await toPage([0, 12, 10]); await page.mouse.click(qx, qy); await settle();
  ok((await state1()).on && (await feats()).length === 1, 'a click on the curved face adds nothing');
  await page.keyboard.press('Enter'); await settle();
  f = await last();
  ok(f.kind === 'box' && f.plane.name === 'top' && f.at[0] === 0 && f.at[1] === 0, 'Enter: the origin of the top plane');
  await plate();
  for (const kind of ['box', 'cylinder', 'cone', 'sphere', 'torus', 'tube', 'pyramid', 'wedge', 'ellipsoid']) {
    await shape(kind); await over([6, 20, 2]);
    const k = await state1();
    ok(k.on && k.kind === kind && k.outline && k.n === 1, kind + ': waits with an outline');
  }
  await shot('mw268-5-ellipsoid');
  await page.keyboard.press('m'); await page.waitForTimeout(400);
  s = await state1();
  ok(!s.on && !s.outline, 'starting Measure ends the waiting shape');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await plate(); await shape('wedge'); await over([6, 20, 2]);
  await page.click('.pc-tree [data-id]'); await page.waitForTimeout(500);
  s = await state1();
  ok(!s.on && !s.outline && !s.tint, 'choosing a feature in the tree ends it too');
  await plate(); await shape('wedge'); await over([6, 20, 2]);
  await page.keyboard.press('s'); await page.waitForTimeout(500);
  const after = await statusText();
  ok(!(await state1()).on && !(await state1()).outline && after && !/Wedge:/.test(after), 'so does starting a sketch, whose own prompt stays: ' + after);

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
