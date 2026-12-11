#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-stability.mjs — 0.14 MW.204 on the lab page (the mesh kernel): Mass properties › Stability on a 40 x 40 x 100 box
 * (numbers, then Pick a face on a 40 x 100 side), an L with a long top arm (falls), a cylinder on its round side (a line), and
 * Check for 3D printing on a 5 x 5 x 120 pin (advice) and the box (none). Screenshots. No console errors.
 *   node tools/partcraft-test/browser-stability.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const TMP = path.join(out, 'stability');
fs.mkdirSync(TMP, { recursive: true });
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const S = await import(DEV + 'sketch.js');
const P = await import(DEV + 'part.js');
const AS = await import(DEV + 'assembly.js');

/** A part: one sketch on the front plane (X right, Y up), extruded along Z. */
function part(name, draw, depth) {
  const p = P.newPart(name), sk = S.newSketch();
  draw(sk);
  const f = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(p, 'extrude', { sketch: f.id, op: 'add', depth });
  return JSON.stringify(p);
}
const loop = (pts) => (sk) => {
  const L = [];
  for (let i = 0; i < pts.length; i++) L.push(S.addLine(sk, i ? L[i - 1].p2 : pts[0], pts[(i + 1) % pts.length]));
  S.addConstraint(sk, 'coincident', [L[L.length - 1].p2, L[0].p1]);
};
const rect = (w, ht) => loop([[0, 0], [w, 0], [w, ht], [0, ht]]);
const openPart = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name + '.partcraft.json']); await built(); };
const massCard = async () => {
  if (await page.$('[data-measure-mass]')) await page.click('[data-measure-mass]');
  else { await page.keyboard.press('m'); await page.waitForSelector('[data-measure-mass]'); await page.click('[data-measure-mass]'); }
  await page.waitForSelector('[data-measure] [data-stability]', { timeout: 30000 });
};
const card = () => pc(() => {
  const dl = document.querySelector('[data-measure] [data-stability]');
  const rows = {};
  for (const dt of dl.querySelectorAll('dt')) rows[dt.textContent] = dt.nextElementSibling.textContent;
  return { state: dl.dataset.stability, rows, text: document.querySelector('[data-measure]').textContent };
});
const closeCard = () => page.click('[data-measure-close]');

try {
  console.log('\n== Stability (MW.204)');
  await openPart(part('Post', rect(40, 100), 40), 'Post');
  await massCard();
  let c = await card();
  console.log('    ' + JSON.stringify(c.rows));
  ok(c.state === 'stands' && c.rows['Support area'] === '1600 mm²' && c.rows['Center of mass height'] === '50 mm' && c.rows['Tipping angle'] === '21.8°', 'box standing: 1600 mm², 50 mm, 21.8°');
  ok(/tips about the edge shown/.test(c.rows.Result) && /same density throughout/.test(c.text), 'the edge is named, and the card says the density is even');
  await page.screenshot({ path: path.join(TMP, '01-box.png') });

  // Pick a face: the 40 x 100 side. The default view shows the front, top and right of the box.
  await page.click('[data-stability-pick]');
  ok(await pc(() => document.querySelector('[data-stability-pick]').getAttribute('aria-pressed') === 'true'), 'Pick a face is armed');
  const box = await page.locator('[data-measure]').boundingBox();
  const cv = await pc(() => { const r = document.querySelector('.pc-stage canvas, canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  let done = null;
  for (let iy = 3; iy < 18 && !done; iy++) for (let ix = 3; ix < 18 && !done; ix++) {
    const x = cv.x + cv.w * ix / 20, y = cv.y + cv.h * iy / 20;
    if (x < box.x + box.width + 8 && y < box.y + box.height + 8) continue;
    const side = await pc(([a, b]) => { const hit = window.partcraft.view.pickAt(a, b); return hit?.kind === 'face' && Math.abs(hit.normal[1]) < 0.5 ? hit.normal : null; }, [x, y]);
    if (side) { await page.mouse.click(x, y); done = side; }
  }
  ok(!!done, 'a side face was clicked ' + JSON.stringify(done));
  c = await card();
  console.log('    ' + JSON.stringify(c.rows));
  ok(c.state === 'stands' && c.rows['Support area'] === '4000 mm²' && c.rows['Center of mass height'] === '20 mm' && c.rows['Tipping angle'] === '45.0°', 'on a 40 x 100 face: 4000 mm², 20 mm, 45°');
  ok(await pc(() => document.querySelector('[data-stability-rest]').value === 'face'), 'the choice says the picked face');
  const edge = await pc(() => { let s = null; window.partcraft.view.overlays.get('measure')?.traverse((o) => { if (o.userData.stability) s = o.userData.stability; }); return s && Math.hypot(...s.tipEdge[0].map((v, k) => v - s.tipEdge[1][k])); });
  ok(Math.abs(edge - 100) < 1e-3, 'the marked edge is a long one: ' + edge);
  await page.screenshot({ path: path.join(TMP, '02-box-side.png') });
  await page.selectOption('[data-stability-rest]', '-y');
  ok((await card()).rows['Tipping angle'] === '21.8°', 'back to Bottom: 21.8°');
  await closeCard();
  ok(await pc(() => !window.partcraft.view.overlays.has('measure')), 'closing the card takes the drawing away');

  const openCheck = async () => {
    await page.click('[data-export-menu] > summary');
    await page.click('[data-export-menu] [data-cmd="export-print"]');
    await page.waitForSelector('dialog.pc-dialog [data-print-ok]', { timeout: 120000 });
    return pc(() => document.querySelector('dialog.pc-dialog [data-print-tip]')?.textContent || '');
  };
  const closeCheck = () => page.click('dialog.pc-dialog button[data-key="cancel"]');
  ok((await openCheck()) === '', 'Check for 3D printing on the box: no tipping advice');
  await closeCheck();
  await openPart(part('Pin', rect(5, 120), 5), 'Pin');
  const tip = await openCheck();
  ok(/A tall print on a small foot.*Tipping angle 2\.4°/.test(tip), 'on the 5 x 5 x 120 pin: ' + tip);
  await page.screenshot({ path: path.join(TMP, '03-pin-print.png') });
  await closeCheck();

  await openPart(part('Ell', loop([[0, 0], [20, 0], [20, 80], [100, 80], [100, 100], [0, 100]]), 20), 'Ell');
  await massCard();
  c = await card();
  ok(c.state === 'falls' && /Falls over as it stands: the center of mass is outside the support/.test(c.text), 'the L falls over: ' + c.rows.Result);
  await page.screenshot({ path: path.join(TMP, '04-ell.png') });
  await closeCard();

  await openPart(part('Rod', (sk) => { S.addCircle(sk, [0, 0], 10); }, 60), 'Rod');
  await massCard();
  c = await card();
  ok(c.state === 'line' && /Rests on a line: it rolls or rocks/.test(c.text), 'the cylinder on its side rests on a line: ' + c.rows.Result);
  await page.screenshot({ path: path.join(TMP, '05-rod.png') });
  await closeCard();

  // an assembly: a light cube on the floor and a heavy bar hanging off its side, each with its own material
  const asm = AS.newAssembly('Pair');
  const light = JSON.parse(part('Cube', rect(10, 10), 10)), heavy = JSON.parse(part('Bar', rect(20, 10), 10));
  AS.insertPart(asm, light);
  AS.insertPart(asm, heavy, { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 5, 0, 1] });
  const pids = Object.keys(asm.parts);
  asm.parts[pids[0]].material = { name: 'Light', density: 1 };
  asm.parts[pids[1]].material = { name: 'Heavy', density: 8 };
  await pc((t) => window.partcraft.openText(t, 'Pair.partcraft-asm.json'), AS.toJSON(asm));
  await pc(() => window.partcraft.asmBuilt());
  await massCard();
  c = await card();
  console.log('    ' + JSON.stringify(c.rows));
  ok(c.state === 'falls' && c.rows['Support area'] === '100 mm²' && !/same density throughout/.test(c.text), 'assembly: the heavy bar tips it over (each part its own material)');
  await page.selectOption('[data-stability-rest]', '-x');
  c = await card();
  ok(c.state === 'stands' && c.rows['Support area'] === '100 mm²', 'on its -X side it stands: ' + JSON.stringify(c.rows));
  await page.click('[data-stability-pick]');
  const abox = await page.locator('[data-measure]').boundingBox();
  const acv = await pc(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  let inst = null;
  for (let iy = 2; iy < 28 && !inst; iy++) for (let ix = 2; ix < 38 && !inst; ix++) {
    const x = acv.x + acv.w * ix / 40, y = acv.y + acv.h * iy / 30;
    if (x < abox.x + abox.width + 8 && y < abox.y + abox.height + 8) continue;
    const hit = await pc(([a, b]) => { const h = window.partcraft.view.pickAt(a, b); return h?.kind === 'face' && h.inst && h.normal[1] > 0.9 ? h.inst : null; }, [x, y]);
    if (hit) { await page.mouse.click(x, y); inst = hit; }
  }
  c = await card();
  ok(!!inst && await pc(() => document.querySelector('[data-stability-rest]').value === 'face'), 'a top face of a part in the assembly picked: ' + JSON.stringify(c.rows));
  await page.screenshot({ path: path.join(TMP, '06-assembly.png') });
  await page.keyboard.press('Escape');
  await closeCard();

  ok(!h.problems.length, 'no console errors ' + h.problems.join(' | '));
} catch (err) { await h.failed(err); }
await h.finish();
