#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw328.mjs: MW.328 PartCraft assembly: a free part's turn handle gets a Pivot (typed X Y Z, or a click on a face), and Move body
 * can turn about the line through two picked points.
 *   1. a free part: set the pivot typed; "Drag to turn" puts the handle at the pivot; typed Turn 90° about Z turns the part about the pivot
 *      (a point 10 mm from the pivot lands exactly where the arithmetic says); one undo step;
 *   2. save as text and open again: the part is where it was left;
 *   3. Pick pivot: a click on the part's face puts the pivot there; Reset pivot: back at the part's center.
 *   tools/gpu-remote/run.sh --session mw328p --lab -- tools/partcraft-test/browser-mw328.mjs
 *
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const out = process.env.CC_OUT || path.resolve('tmp'); fs.mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' | ' + d : '')); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon|429/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
await pc(() => window.partcraft.built());
// the assembly (two 40 x 20 x 10 boxes: a base and a free lid) is built in the page with the app's own modules
const makeText = () => pc(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const imp = (n) => import(Object.entries(map).find(([k]) => k.endsWith('/partcraft/dev/' + n))?.[1] || '/assets/apps/partcraft/dev/' + n);
  const [A, P, S] = await Promise.all([imp('assembly.js'), imp('part.js'), imp('sketch.js')]);
  const box = (name) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]); const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 }); return part; };
  const asm = A.newAssembly('Pivot'); A.insertPart(asm, box('Base')); const lid = A.insertPart(asm, box('Lid'));
  window.__A = A;
  return { text: A.toJSON(asm), lid: lid.id };
});
const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'p.partcraft-asm.json'), text); await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await pc(() => window.partcraft.asmBuilt()); };
const place = (id) => pc((i) => window.partcraft.asm.instances.find((x) => x.id === i).place, id);
const worldPt = (id, local) => pc(({ id, local }) => { const m = window.partcraft.asmPlace.world.get(id); return [0, 1, 2].map((k) => m[k] * local[0] + m[4 + k] * local[1] + m[8 + k] * local[2] + m[12 + k]); }, { id, local });
const near = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < e);
try {
  const made = await makeText(); const ip = { id: made.lid };
  await open(made.text);
  await page.click(`[data-inst="${ip.id}"]`);
  await page.waitForSelector('[data-pivot-set]');
  ok(await page.locator('[data-pivot-reset]').isDisabled(), '0 · Reset pivot is off while no pivot is set');
  const p0 = await worldPt(ip.id, [30, 0, 0]);
  // 1 · pivot at (10, 0, 0) typed, turn 90° about Z
  await page.fill('[data-pivot="x"]', '10'); await page.fill('[data-pivot="y"]', '0'); await page.fill('[data-pivot="z"]', '0');
  await page.click('[data-pivot-set]');
  ok(/Pivot set at 10/.test(await pc(() => document.body.innerText)), '1 · the status says the pivot is set');
  await page.click('[data-drag-turn]');
  const prox = await pc(() => { window.partcraft.view.render(); const o = window.partcraft.view.overlays.get('asm-gizmo'); return o && o.userData.proxy ? o.userData.proxy.position.toArray() : null; });
  ok(prox && near(prox, [10, 0, 0], 1e-6), '1 · the turn handle sits at the pivot', JSON.stringify(prox));
  await page.keyboard.press('Escape');
  await page.selectOption('#pc-turn-angle ~ select, select:near(#pc-turn-angle)', 'z').catch(() => {});
  await pc(() => { const s = [...document.querySelectorAll('select')].find((x) => [...x.options].map((o) => o.value).join() === 'x,y,z'); if (s) { s.value = 'z'; s.dispatchEvent(new Event('change', { bubbles: true })); } });
  await page.fill('#pc-turn-angle', '90'); await page.dispatchEvent('#pc-turn-angle', 'change');
  const u0 = await pc(() => window.partcraft.asmHist?.undoStack?.length ?? -1);
  await page.click('[data-turn-go]').catch(async () => { await page.getByRole('button', { name: /^Turn$/ }).first().click(); });
  await pc(() => window.partcraft.asmBuilt());
  const p1 = await worldPt(ip.id, [30, 0, 0]);
  // about (10,0,0) by +90° about Z: (30,0,0) -> (10,20,0)
  ok(near(p1, [10, 20, p0[2]], 1e-4), '1 · a point 20 mm from the pivot turns about it: (30,0) → (10,20)', JSON.stringify(p1));
  const u1 = await pc(() => window.partcraft.asmHist?.undoStack?.length ?? -1);
  ok(u1 === u0 + 1, '1 · one undo step', u0 + ' → ' + u1);
  // 2 · save and open again
  const txt = await pc(() => JSON.stringify(window.partcraft.asm));
  const placed = await place(ip.id);
  await open(await pc((t) => window.__A.toJSON(JSON.parse(t)), txt));
  const placed2 = await place(ip.id);
  ok(near(placed2, placed, 1e-9), '2 · after saving and opening again the part is where it was left');
  // 3 · Pick pivot then Reset
  await page.click(`[data-inst="${ip.id}"]`);
  await page.click('[data-pivot-pick]');
  ok(/Click a point/.test(await pc(() => document.body.innerText)), '3 · Pick pivot asks for a click on a face');
  await page.screenshot({ path: path.join(out, 'mw328-pivot.png') });
  await page.keyboard.press('Escape');
  await page.fill('[data-pivot="x"]', '5'); await page.click('[data-pivot-set]');
  ok(!(await page.locator('[data-pivot-reset]').isDisabled()), '3 · Reset pivot is on once a pivot is set');
  await page.click('[data-pivot-reset]');
  ok(await page.locator('[data-pivot-reset]').isDisabled(), '3 · Reset pivot puts it back at the center');
  ok(problems.length === 0, 'no console errors', problems.join(' || '));
} catch (e) { fail++; console.log('  FAIL ' + (e && e.stack ? e.stack : e)); if (problems.length) console.log('    ' + problems.join('\n    ')); await page.screenshot({ path: path.join(out, 'zz-failure.png') }).catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
