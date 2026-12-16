#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-shell-walls.mjs — a Shell with a wall thickness of its own for picked flat faces (0.15 MW.894) on /lab/partcraft, mesh kernel:
 * box 60 × 40 × 30, Shell 2 mm with the top open; the bottom picked into "Faces with their own wall" by a click, 5 then 0.8; a side at 4
 * with the floor at 5; Outward refused in words; one undo step per change; save and reopen keeps the walls; the last entry removed gives
 * the plain shell. Volumes and wall positions read from the built mesh.
 *   tools/gpu-remote/run.sh --session shell-walls --lab -- tools/partcraft-test/browser-shell-walls.mjs
 *   node tools/partcraft-test/browser-shell-walls.mjs [--state <file>] [--out <dir>]     (here, a short run)
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;
const vol = async () => { await built(); return pc(() => window.partcraft.regen.stats.volume); };
const proj3 = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const sh = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'shell'); return f ? JSON.parse(JSON.stringify(f)) : null; });
const levels = (k) => pc((k) => { const p = window.partcraft.regen.mesh.positions, s = new Set(); for (let i = 0; i < p.length / 3; i++) s.add(Math.round(p[i * 3 + k] * 1e4) / 1e4); return [...s]; }, k);
const clickAt = async (p) => { const [x, y] = await proj3(p); await page.mouse.click(x, y); await page.waitForTimeout(80); };
const setWall = async (i, v) => { const el = page.locator(`.pc-right [data-shell-walls] input[data-pc-num]`).nth(i); await el.fill(String(v)); await el.press('Enter'); await built(); };

try {
  console.log('\n== Shell: faces with a wall thickness of their own');
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js'), S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Box'), sk = S.newSketch();
  [[0, 0], [60, 0], [60, 40], [0, 40]].forEach((a, i, l) => S.addLine(sk, a, l[(i + 1) % 4]));
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 30 });
  await pc((t) => window.partcraft.openText(t, 'Box.partcraft.json'), JSON.stringify(part));
  await built();
  ok(near(await vol(), 72000, 1e-3), 'box 60 × 40 × 30 opened');
  const box = await pc(() => { const r = window.partcraft.regen; const f = r.faces.filter((x) => x.type === 'plane').map((x) => ({ n: x.n, at: x.at })); return f; });
  const topFace = box.find((f) => f.n[2] > 0.9), botFace = box.find((f) => f.n[2] < -0.9), xFace = box.find((f) => f.n[0] > 0.9);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(100);
  await clickAt(topFace.at);
  await page.click('.pc-right button:has-text("Shell, opening this face")');
  await built();
  let f = await sh();
  ok(f && f.faces.length === 1 && f.t === 2 && !f.walls, 'Shell 2 mm, top open, no walls');
  ok(near(await vol(), 72000 - 56 * 36 * 28, 0.2), 'plain shell volume ' + await vol());
  ok((await page.textContent('.pc-right')).includes('Faces with their own wall'), 'the panel has the list "Faces with their own wall"');
  await shot('sw-1-panel');
  // pick the bottom for its own wall
  await page.click('[data-shell-wall-pick]');
  await pc(() => window.partcraft.view.view('back')); await page.waitForTimeout(150);
  await clickAt(botFace.at);
  f = await sh();
  if (!f.walls) console.log('    debug', JSON.stringify(f), await h.statusText(), JSON.stringify(await pc(() => ({ mode: window.partcraft.mode, pick: window.partcraft.pick }))), botFace.at);
  ok(f.walls && f.walls.length === 1 && f.faces.length === 1 && f.walls[0].t === 4, 'a click on the bottom puts it in the wall list (default 4), the open list keeps the top');
  await page.keyboard.press('Escape'); await built();
  await setWall(0, 5);
  ok(near(await vol(), 72000 - 56 * 36 * 25, 0.2), 'floor 5: volume = box less 56 × 36 × 25 (' + await vol() + ')');
  let z = await levels(2), x = await levels(0);
  ok(z.some((v) => near(v, 5)) && !z.some((v) => v > 2.01 && v < 4.99) && x.some((v) => near(v, 2)) && x.some((v) => near(v, 58)), 'floor 5.0, sides 2.0');
  await shot('sw-2-floor5');
  await setWall(0, 0.8);
  ok(near(await vol(), 72000 - 56 * 36 * 29.2, 0.2), 'floor 0.8: volume (' + await vol() + ')');
  z = await levels(2);
  ok(z.some((v) => near(v, 0.8)) && (await levels(0)).some((v) => near(v, 2)), 'floor 0.8, sides 2.0, one closed solid');
  await shot('sw-3-floor08');
  await setWall(0, 5);
  // a side at 4 with the floor at 5
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(100);
  await page.click('[data-shell-wall-pick]');
  await clickAt(xFace.at);
  await page.keyboard.press('Escape'); await built();
  f = await sh();
  ok(f.walls.length === 2, 'a second face (a side) in the list');
  await setWall(1, 4);
  ok(near(await vol(), 72000 - 54 * 36 * 25, 0.2), 'side 4 + floor 5: volume (' + await vol() + ')');
  x = await levels(0);
  ok(x.some((v) => near(v, 56)) && x.some((v) => near(v, 2)) && (await levels(1)).some((v) => near(v, 2)) && (await levels(1)).some((v) => near(v, 38)), 'the picked side 4, the other sides 2');
  await shot('sw-4-side4');
  // one undo step per change: the click that added the side is one step, the thickness 5 → 0.8 → 5 are one step each
  const undo = async () => { await page.click('.pc-tools [data-cmd="undo"]'); await built(); };
  await undo();
  f = await sh();
  ok(f.walls.length === 1 && f.walls[0].t === 5, 'one undo takes the side out of the list, the floor keeps 5');
  await undo();
  f = await sh();
  ok(f.walls[0].t === 0.8, 'the next undo is the floor 0.8 → 5 only');
  await page.click('.pc-tools [data-cmd="redo"]'); await built();
  await page.click('.pc-tools [data-cmd="redo"]'); await built();
  f = await sh();
  ok(f.walls.length === 2 && f.walls[0].t === 5, 'redo twice brings them back');
  await page.locator('.pc-tree').getByText(f.name, { exact: false }).first().click(); await page.waitForTimeout(250);
  // Outward is refused in words
  await page.locator('.pc-right input[type=checkbox]').first().check();
  await built();
  const st = await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'shell'); return window.partcraft.regen.results.get(f.id); });
  ok(st.status === 'error' && /inward/i.test(st.message || ''), 'Outward with a wall of its own is refused in words: ' + st.message);
  await page.locator('.pc-right input[type=checkbox]').first().uncheck();
  await built();
  // save and reopen
  const text = await pc(() => window.partcraft.partText ? window.partcraft.partText() : null);
  const json = text || P.toJSON(await pc(() => window.partcraft.part));
  ok(JSON.parse(json).version === 127 && JSON.parse(json).features.some((x) => x.walls && x.walls.length), 'the saved file has the walls and version 127');
  await pc((t) => window.partcraft.openText(t, 'Box2.partcraft.json'), json);
  await built();
  f = await sh();
  ok(f.walls && f.walls.length === 2 && f.walls[0].t === 5 && f.walls[1].t === 4 && near(await vol(), 72000 - 54 * 36 * 25, 0.2), 'reopened: both walls are kept and build the same');
  // remove the last entry: the plain shell again
  await page.locator('.pc-tree').getByText(f.name).first().click(); await page.waitForTimeout(250);
  await page.locator('.pc-right [data-shell-walls] button:has-text("Remove")').first().click(); await built();
  await page.locator('.pc-right [data-shell-walls] button:has-text("Remove")').first().click(); await built();
  f = await sh();
  ok(!f.walls && near(await vol(), 72000 - 56 * 36 * 28, 0.2), 'removing the last entry gives the plain shell back (' + await vol() + ')');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
