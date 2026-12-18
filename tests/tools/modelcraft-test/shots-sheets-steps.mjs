#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 200
/** shots-sheets-steps.mjs (MW.977): the set-up steps of the Sheets topic's worked example done with the real controls, so the text is what works.
 *   tools/gpu-remote/run.sh --session mw977-doc --lab -- tools/modelcraft-test/shots-sheets-steps.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const OUT = path.join(process.cwd(), 'tmp/shots/mw977-doc');
fs.mkdirSync(OUT, { recursive: true });
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('modelcraft.tour', 'skipped'); } catch {} });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  const w = (ms = 1200) => page.waitForTimeout(ms);
  await page.goto(BASE + '/lab/modelcraft?shot=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft')); await w(2500);
  const state = () => page.evaluate(() => { const m = window.modelcraft.model; return JSON.stringify({ persp: window.modelcraft.cam.persp, scenes: m.scenes.map((s) => s.name), sec: [...m.sections.values()].map((s) => ({ name: s.name, n: s.n, o: s.o || s.p, d: s.d })), active: m.activeSection }); });
  const step = async (name, fn) => { try { await fn(); await w(); console.log('ok', name, await state()); } catch (e) { console.log('FAIL', name, e.message.split('\n').slice(0, 14).join(' ~ ')); } await page.screenshot({ path: path.join(OUT, 's-' + name + '.png') }); };
  const btn = (n) => page.getByRole('button', { name: n, exact: true }).filter({ visible: true }).first();
  await step('1-sample', async () => { await page.getByText('Try a sample file').filter({ visible: true }).first().click({ timeout: 8000 }); await w(3000); await page.locator('[data-guide-close]').first().click({ timeout: 2000 }).catch(() => {}); });
  const views = async (item) => {
    await page.locator('[data-view-menu] summary').first().click({ timeout: 8000 }); await w(600);
    await page.locator('[data-view-menu] ' + (item === 'Perspective' ? '[data-persp]' : '[data-view="' + item.toLowerCase() + '"]')).first().click({ timeout: 8000 }); await w(1500);
  };
  await page.getByRole('button', { name: 'No thanks', exact: true }).first().click({ timeout: 8000 }).catch(() => {});
  await step('2-front', async () => { await views('Front'); if (await page.evaluate(() => window.modelcraft.cam.persp)) await views('Perspective'); });
  await step('3-scene', async () => { await btn('Add scene').click({ timeout: 8000 }); });
  await step('4-right', async () => { await views('Right'); });
  await step('5-section', async () => {
    await btn('Section').click({ timeout: 8000 }); await w(500);
    const b = await page.locator('[data-over]').boundingBox(), x = b.x + b.width * 0.5, y = b.y + b.height * 0.6;
    await page.mouse.move(x, y, { steps: 5 }); await w(500); await page.mouse.click(x, y);
  });
  await step('6-slide', async () => {
    const i = page.getByLabel('Along its arrows').filter({ visible: true }).first();
    await i.fill('5.5m', { timeout: 8000 }); await i.press('Enter'); await w();
    const n = page.getByLabel('Name', { exact: true }).filter({ visible: true }).first();
    await n.fill('A', { timeout: 8000 }); await n.press('Enter');
  });
  await step('7-cross', async () => { await views('Right'); await btn('Add scene').click({ timeout: 8000 }); });
  await step('8-sheets', async () => {
    await page.selectOption('[data-workspace]', 'sheets'); await w(2500);
    for (const [src, scale] of [['scene:Scene 1', '50'], ['scene:Scene 2', '50']]) {
      await page.click('[data-sh="new"]'); await w(800);
      await page.selectOption('[data-sh="add-src"]', src); await page.selectOption('[data-sh="add-style"]', 'hidden');
      await page.fill('[data-sh="add-scale"]', scale); await page.press('[data-sh="add-scale"]', 'Enter'); await page.click('[data-sh="add"]'); await w(2500);
    }
    await page.evaluate(() => document.querySelector('[data-sh="new"]').scrollIntoView()); await page.click('[data-sh-sheet="s1"]'); await w(2500);
    console.log('marks', await page.evaluate(() => [...document.querySelectorAll('.mc-sheets-page [data-section] [data-mark], .mc-sheets-page [data-caption]')].map((e) => e.textContent).join(' ')),
      JSON.stringify(await page.evaluate(() => window.modelcraft.model.sheets.list[0].views.map((v) => [v.x, v.y]))));
  });
} finally { await browser.close(); }
