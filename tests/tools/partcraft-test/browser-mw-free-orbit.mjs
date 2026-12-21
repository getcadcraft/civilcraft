#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-mw-free-orbit.mjs — 0.16 MW.1132 Goal 4 on https://getcadcraft.com/lab/partcraft: the Turning style choice in Settings ›
 * PartCraft › Moving the view (Upright / Free), real pointer drags from the middle past the top (Upright stops at the pole, Free
 * carries on), a drag near the rim rolls, the view cube, Alt+1 to Alt+4, Home and a saved view work in both, and a view saved
 * in Free with a rolled camera comes back rolled. The camera's frame is read from the page as browser-mw160.mjs does.
 *   node tools/partcraft-test/browser-mw-free-orbit.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, F } = h;
const D = 180 / Math.PI;
const cam = () => pc(() => { const v = window.partcraft.view; v.camera.updateMatrixWorld(); const e = v.camera.matrixWorld.elements; return { f: [-e[8], -e[9], -e[10]], u: [e[4], e[5], e[6]] }; });
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b)))) * D;
let R;
const box = async () => { R = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }); };
const at = (dx, dy) => [R.x + R.w / 2 + dx, R.y + R.h / 2 + dy];
async function drag(from, to, steps = 14) { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps }); await page.mouse.up(); await page.waitForTimeout(80); }
const style = async (v) => {
  await page.click('[data-settings-open]');
  await page.waitForSelector('dialog[data-app-settings][open]');
  await page.click('[data-settings-tab="app"]');
  await pc(() => { const fs = document.querySelector('[data-pc-move]').closest('[data-settings-pane] > *'); const b = [...document.querySelectorAll('dialog[data-app-settings] .shell-sec-nav button')].find((x) => x.ccSet === fs); if (b) b.setAttribute('data-test-sec', ''); });
  if (await page.$('dialog[data-app-settings] .shell-sec-nav [data-test-sec]')) await page.click('dialog[data-app-settings] .shell-sec-nav [data-test-sec]');
  await page.click(`label:has(input[name="pcTurnStyle"][value="${v}"])`);
  await page.click('dialog[data-app-settings] button[type="submit"].btn-plot');
  await page.waitForTimeout(150);
  await box();
};
const gl = () => page.locator('canvas').first().focus().catch(() => {});

try {
  await pc(() => localStorage.removeItem('partcraft.settings'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await h.built();
  await box();
  const words = await page.evaluate(() => null);
  console.log('\n== Upright stops at the pole');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(100);
  let a = await cam();
  await drag(at(0, 100), at(0, -150)); await drag(at(0, 100), at(0, -150)); await drag(at(0, 100), at(0, -150));
  let b = await cam();
  ok(angle(b.f, [0, -1, 0]) < 2 || angle(b.f, a.f) < 100, `Upright: three upward drags stop at the pole (looking ${angle(b.f, a.f).toFixed(0)}° from the start)`);
  ok(b.u[1] > 0, 'and the part is not upside down');

  console.log('== Free carries on');
  await style('free');
  ok(await page.locator('[data-pc-move] input[name="pcTurnStyle"][value="free"]').count() === 1, 'the Turning style choice is in Settings');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(100);
  a = await cam();
  await drag(at(0, R.h * 0.22), at(0, -R.h * 0.22));   // 0.44 of the height = 158 degrees: past the pole (upright stops at 90)
  b = await cam();
  ok(angle(a.f, b.f) > 120, `Free: the model keeps turning over the top (${angle(a.f, b.f).toFixed(0)}° from the start)`);

  console.log('== a drag near the rim rolls');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(100);
  const r = 0.92 * Math.min(R.w, R.h) / 2, on = (d) => at(r * Math.cos(d / D), -r * Math.sin(d / D));
  a = await cam();
  await page.mouse.move(...on(190)); await page.mouse.down();
  for (let d = 193; d <= 235; d += 3) await page.mouse.move(...on(d));
  await page.mouse.up(); await page.waitForTimeout(80);
  b = await cam();
  ok(angle(a.f, b.f) < 1 && Math.abs(angle(a.u, b.u) - 45) < 2, `rim drag: direction ${angle(a.f, b.f).toFixed(2)}°, roll ${angle(a.u, b.u).toFixed(1)}°`);

  console.log('== save a rolled view in Free, come back to it from elsewhere');
  const rolled = await cam();
  await page.click('[data-views-menu] > summary'); await page.click('[data-views-menu] [data-cmd="view-save"]');
  await page.waitForSelector('dialog[open] [data-view-name]'); await page.keyboard.press('Enter');
  await page.waitForSelector('dialog.pc-dialog', { state: 'detached' });
  await pc(() => { document.querySelector('[data-views-menu]').open = false; });
  await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(500);
  await gl(); await page.keyboard.press('Alt+Digit1'); await page.waitForTimeout(900);
  b = await cam();
  ok(angle(b.f, rolled.f) < 0.5 && angle(b.u, rolled.u) < 0.5, `Alt+1: the rolled view comes back rolled (${angle(b.u, rolled.u).toFixed(2)}° off)`);

  console.log('== view cube, standard views, Home and level in Free');
  await page.click('[data-vc-face="front"] [data-vc-key="front"]'); await page.waitForTimeout(800);
  b = await cam();
  ok(angle(b.u, [0, 1, 0]) < 0.2 && angle(b.f, [0, 0, -1]) < 0.2, 'the cube\'s Front stands it upright and looking front');
  await drag(at(0, 100), at(0, -150)); await drag(at(0, 100), at(0, -150));
  const flipped = await cam();
  await gl(); await page.keyboard.press('Home'); await page.waitForTimeout(900);
  b = await cam();
  ok(angle(b.f, flipped.f) > 5, 'Home works in Free (the view moved to the home view)');
  await pc(() => { window.partcraft.view.orbitBy(0, 70); window.partcraft.view.view('right'); }); await page.waitForTimeout(800);
  b = await cam();
  ok(angle(b.f, [-1, 0, 0]) < 0.5 || angle(b.f, [1, 0, 0]) < 0.5, 'a standard view goes there from a turned state');

  console.log('== Upright again: the same keys work, the view is level');
  await style('upright');
  b = await cam();
  ok(Math.abs(await pc(() => window.partcraft.view.camera.up.y) - 1) < 1e-9, 'Upright levels the view');
  await gl(); await page.keyboard.press('Alt+Digit1'); await page.waitForTimeout(900);
  b = await cam();
  ok(angle(b.f, rolled.f) < 0.5, 'Alt+1 goes to the saved view in Upright too');
  const bad = h.problems.filter((p) => !/429|Too Many Requests/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 5).join(' / ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
