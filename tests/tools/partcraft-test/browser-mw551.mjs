#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw551.mjs — 0.14 MW.551 (Not pickable for sketches and placed parts) in the lab: https://getcadcraft.com/lab/partcraft
 * (headless Chromium, 1280 x 800, the shipped mesh kernel). A plate with a sketch in front of it, then a box under a cover in an assembly.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw551.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw551/shots');
const imp = (f) => import(pathToFileURL(DEV + f).href);
const P = await imp('part.js'), S = await imp('sketch.js'), A = await imp('assembly.js'), V = await imp('vec.js'), I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });

const block = (name, w, h, d) => {
  const part = P.newPart(name), sk = S.newSketch();
  S.addRect(sk, [0, 0], [w, h]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: d });
  return part;
};
// a plate (front plane, 80 x 50, 20 deep) and a layout sketch in front of it
const plate = P.newPart('Plate');
{
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [80, 50]);
  const f1 = P.addFeature(plate, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s1 });
  P.addFeature(plate, 'extrude', { sketch: f1.id, depth: 20 });
  const s2 = S.newSketch(); S.addRect(s2, [10, 10], [70, 40]);
  P.addFeature(plate, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s2 });
}
const asm = A.newAssembly('Box and cover');
A.insertPart(asm, block('Base', 80, 60, 10));
A.insertPart(asm, block('Cover', 100, 80, 5), { place: V.translation([-10, 10, -10]) });

const h = await startHarness({ ...a, exact: false, width: 1280, height: 800 });
const { page, ok, pc, built, shot } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
const undoDepth = () => pc(() => window.partcraft.hist.undoStack.length);
const status = () => h.statusText();
const openText = async (t, name) => { await pc(([x, n]) => window.partcraft.openText(x, n), [t, name]); await built(); await wait(400); };
const row = (id) => `.pc-tree .pc-node[data-id="${id}"], [data-tree] .pc-node[data-id="${id}"]`;
/** Page coordinates of a world point. */
const at = (p) => pc((q) => {
  const v = window.partcraft.host.view, c = v.camera, r = v.canvas.getBoundingClientRect();
  const w = c.position.clone().set(q[0], q[1], q[2]).project(c);
  return [r.left + (w.x + 1) / 2 * r.width, r.top + (1 - w.y) / 2 * r.height];
}, p);
const pickAt = (xy) => pc(([x, y]) => { const hit = window.partcraft.host.view.pickAt(x, y, { planes: false }); return hit ? { kind: hit.kind, inst: hit.inst || null, y: hit.point ? +hit.point[1].toFixed(3) : null, z: hit.point ? +hit.point[2].toFixed(3) : null } : null; }, xy);
const sketchAt = (xy) => pc(([x, y]) => window.partcraft.host.view.sketchAt(x, y), xy);

try {
  console.log('\n== 1. a sketch in front of a plate');
  const text = P.toJSON(plate);
  await openText(text, 'Plate.partcraft.json');
  await pc(() => window.partcraft.run('view-front')); await wait(500);
  const [, , sk] = await pc(() => window.partcraft.part.features.map((f) => f.id));
  const lineAt = await at([40, 10, 20]);   // the sketch's lower edge, which lies in front of the plate's front face at z = 20? (sketch on the front plane: z = 0)
  const edgeXY = await at([40, 10, 0]);
  ok(await sketchAt(edgeXY) === sk, 'before: the pointer on the sketch line finds the sketch');
  await page.mouse.move(edgeXY[0], edgeXY[1]); await wait();
  await page.click(row(sk));
  await wait(200);
  const tick = page.locator('[data-props] [data-no-pick-row] input[type="checkbox"]');
  ok(await tick.count() === 1 && !(await tick.isChecked()), 'the sketch properties show Not pickable, off');
  const u0 = await undoDepth();
  await tick.check(); await wait(300);
  ok((await undoDepth()) === u0 + 1, 'one undo step');
  ok(await pc((id) => window.partcraft.part.features.find((f) => f.id === id).nopick === true, sk), 'the sketch keeps nopick');
  ok(await sketchAt(edgeXY) === null, 'the pointer on the line now finds no sketch');
  ok(await pc(() => window.partcraft.host.view.extra.children.length > 0), 'the sketch is still drawn');
  ok(await page.locator(`.pc-tree .pc-node[data-id="${sk}"] [data-no-pick-mark="${sk}"], [data-tree] .pc-node[data-id="${sk}"] [data-no-pick-mark]`).count() === 1, 'the history marks it');
  const face = await pickAt(edgeXY);
  ok(face && face.kind === 'face', 'a click there picks the face behind: ' + JSON.stringify(face));
  await page.mouse.click(edgeXY[0], edgeXY[1]); await wait(300);
  ok(/Face|face/.test(await page.evaluate(() => document.querySelector('[data-props]').textContent)), 'the properties show the picked face');
  await page.mouse.move(2, 2);
  await shot('mw551-1-sketch-not-pickable');
  // the right-click menu on the history row still opens and says Not pickable is on
  await page.click(row(sk), { button: 'right' }); await wait(200);
  const item = page.locator('.pc-skc-menu [data-sk-no-pick]');
  ok(await item.getAttribute('aria-checked') === 'true', 'the sketch menu shows Not pickable checked');
  await item.click(); await wait(300);
  ok(await pc((id) => !('nopick' in window.partcraft.part.features.find((f) => f.id === id)), sk) && await sketchAt(edgeXY) === sk, 'switched back from the menu: its lines are picked again');
  await page.keyboard.press('Control+z'); await built(); await wait(250);
  ok(await sketchAt(edgeXY) === null, 'Undo: not pickable again');
  await page.keyboard.press('Control+y'); await built(); await wait(250);
  ok(await sketchAt(edgeXY) === sk, 'Redo: pickable');
  await page.click(row(sk), { button: 'right' }); await wait(200);
  await page.click('.pc-skc-menu [data-sk-no-pick]'); await wait(300);
  ok(await sketchAt(edgeXY) === null, 'set again from the menu');
  // save, reload
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).features.some((f) => f.nopick === true), 'the saved file keeps it');
  await openText(saved, 'Plate2.partcraft.json');
  await pc(() => window.partcraft.run('view-front')); await wait(400);
  ok(await sketchAt(await at([40, 10, 0])) === null, 'opened again: still not pickable');
  // Reset display
  await pc(() => document.activeElement?.blur?.()); await page.keyboard.press('Escape'); await wait(200);
  const reset = page.locator('[data-props] [data-body-reset-look]');
  ok(await reset.count() === 1, 'Reset display is offered');
  await reset.click(); await wait(300);
  ok(await sketchAt(await at([40, 10, 0])) === sk, 'Reset display puts the sketch back');

  console.log('\n== 2. a box under a cover in an assembly');
  await openText(A.toJSON(asm), 'BoxCover.partcraft.json');
  await pc(() => window.partcraft.run('view-top')); await wait(600);
  const ids = await pc(() => window.partcraft.asm.instances.map((i) => i.id));
  const [base, cover] = ids;
  const topXY = await at([40, 15, -30]);   // over the base (top at y 10), under the cover's top (y 15); the cover is bigger
  let hit = await pickAt(topXY);
  ok(hit && hit.inst === cover, 'before: the pointer over the box lands on the cover (' + JSON.stringify(hit) + ')');
  await page.click(`[data-inst="${cover}"]`, { button: 'right' }); await wait(250);
  const menuHas = await page.evaluate(() => [...document.querySelectorAll('button, [role="menuitem"], li, a')].some((e) => e.offsetParent && e.textContent.trim() === 'Not pickable'));
  ok(menuHas, 'the right-click menu of the cover offers Not pickable');
  await page.keyboard.press('Escape'); await wait(150);
  await page.click(`[data-inst="${cover}"]`); await wait(250);
  const box2 = page.locator(`[data-props] [data-no-pick-row="${cover}"] input[type="checkbox"]`);
  ok(await box2.count() === 1 && !(await box2.isChecked()), 'the cover properties show Not pickable, off');
  const a0 = await pc(() => window.partcraft.asmHist.undoStack.length);
  await box2.check(); await wait(500);
  ok((await pc(() => window.partcraft.asmHist.undoStack.length)) === a0 + 1, 'one undo step');
  hit = await pickAt(topXY);
  ok(hit && hit.inst === base && hit.y === 10, 'now the pointer goes through the cover onto the box face: ' + JSON.stringify(hit));
  ok(await page.locator(`[data-inst="${cover}"] [data-no-pick-mark="${cover}"]`).count() === 1, 'the tree marks the cover');
  ok(await pc(() => window.partcraft.host.view.instances.length === 2), 'both parts are still drawn');
  await shot('mw551-2-cover-not-pickable');
  // a click on the box in the model selects the box; a joint to that face can be made
  await page.mouse.click(topXY[0], topXY[1]); await wait(300);
  ok(await pc((b) => window.partcraft.asmSel?.kind === 'inst' && window.partcraft.asmSel.id === b, base), 'a real click selects the box, not the cover');
  await pc(() => window.partcraft.run('asm-joint')); await wait(200);
  await page.mouse.click(topXY[0], topXY[1]); await wait(300);   // first face of a joint: the box's top, through the cover
  ok(/join to Base/.test(await status()), 'a joint starts on the box face through the cover: ' + (await status()));
  await page.keyboard.press('Escape'); await wait(150);
  await pc(() => document.activeElement?.blur?.());
  // undo / redo
  await page.keyboard.press('Control+z'); await built(); await wait(400);
  hit = await pickAt(topXY);
  ok(hit && hit.inst === cover, 'Undo: the cover is picked again');
  await page.keyboard.press('Control+y'); await built(); await wait(400);
  hit = await pickAt(topXY);
  ok(hit && hit.inst === base, 'Redo: it is passed through again');
  // save, reload
  const asaved = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  ok(JSON.parse(asaved).instances.some((i) => i.nopick === true), 'the saved assembly keeps it');
  await openText(asaved, 'BoxCover2.partcraft.json');
  await pc(() => window.partcraft.run('view-top')); await wait(600);
  hit = await pickAt(topXY);
  ok(hit && hit.inst === base, 'opened again: still passed through');
  // the assembly's Reset
  await pc(() => window.partcraft.run('assembly-root')).catch(() => {});
  await page.keyboard.press('Escape'); await wait(200);
  await pc(() => { window.ccPickers?.partcraft?.clear?.(); }); await wait(200);
  const rst = page.locator('[data-props] [data-no-pick-reset-btn]');
  ok(await rst.count() === 1, 'the assembly offers Reset display');
  await rst.click(); await wait(500);
  hit = await pickAt(topXY);
  ok(hit && hit.inst === cover, 'Reset display: the cover is picked again');
  ok(h.problems.filter((p) => !/status of 429/.test(p)).length === 0, 'no console errors: ' + h.problems.join(' | '));
} catch (err) { await h.failed(err); }
await h.finish();
