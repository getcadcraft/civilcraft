#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.564 lane 2: a line of a room tag worked out by a formula, in the real /lab/bimcraft page.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw-564-room-1211.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mw564r', 'mw564r');
const { page, ok, shot } = T;
page.setDefaultTimeout(120000); page.setDefaultNavigationTimeout(120000);
const tagTexts = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.texts?.length && s.texts.some((t) => /Room/.test(t.text))).map((s) => s.texts.map((t) => t.text)));
try {
  await T.newPlan();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.5; pv.render(); });
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await T.tool('tagroom');
  const opts = await page.evaluate(() => [...document.querySelectorAll('[data-sp-tlines] option')].map((o) => o.textContent));
  ok(opts.join() === 'Area,Size,Area and size,None', 'the Tag Room bar is unchanged', opts);
  await T.planClick(3000, 2000); await T.settled();
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  let tx = await tagTexts();
  ok(tx.length === 1 && tx[0].length === 3 && /(m²|ft²)$/.test(tx[0][2]), 'a room tag: number/name and its area', tx);
  const area = parseFloat(tx[0][2]);
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await T.settled();
  const pickTag = async () => { await T.planClick(3000, 2000); await page.waitForTimeout(300); if (!(await page.$('[data-mp-tformula]'))) { await T.planClick(3000, 2000); await page.waitForTimeout(300); } };
  await pickTag();
  ok(!!(await page.$('[data-mp-tformula]')), 'a picked room tag has the formula box (Properties)');
  const sel = await page.evaluate(() => [...document.querySelectorAll('[data-mp-tlines] option')].map((o) => o.textContent));
  ok(sel.join() === 'Area,Size,Area and size,None,Formula', 'Second line offers Formula', sel);
  await page.selectOption('[data-mp-tlines]', '@formula'); await page.waitForTimeout(200);
  await shot('01-formula-box');
  // 2. a length added to an area is refused with the schedule's reason
  await page.fill('[data-mp-tformula]', 'perimeter + area'); await page.dispatchEvent('[data-mp-tformula]', 'change'); await T.settled();
  const note = await page.evaluate(() => document.querySelector('[data-mp-tformula-note]')?.textContent || '');
  ok(note.length > 5, 'perimeter + area is refused, with a reason: ' + note);
  tx = await tagTexts(); ok(tx[0].length === 3 && /(m²|ft²)$/.test(tx[0][2]), 'the tag is unchanged after a refusal', tx);
  await shot('02-refused');
  // 3. area / 1.5
  await page.fill('[data-mp-tformula]', 'area / 1.5'); await page.dispatchEvent('[data-mp-tformula]', 'change'); await T.settled();
  tx = await tagTexts();
  const got = tx[0] && tx[0][2] ? parseFloat(tx[0][2]) : NaN;
  ok(tx.length === 1 && tx[0].length === 3 && Math.abs(got - area / 1.5) < 0.1 && /(m²|ft²)$/.test(tx[0][2]), 'area / 1.5: ' + area + ' → ' + tx[0]?.[2], tx);
  await shot('03-area-over-1-5');
  // 4. saved, reopened
  const b64 = await page.evaluate(() => { const bytes = window.bimcraftLive.editor.save(); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); });
  const bytes = Buffer.from(b64, 'base64');
  ok(bytes.toString('latin1').includes('f:area / 1.5'), 'the saved file keeps the formula on the tag');
  await T.load(bytes, 'room-tag-formula.ifc');
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(1500);
  const after = await page.evaluate(() => { const s = window.bimcraftPlan?.view?.scene?.symbols || []; return s.filter((x) => x.texts?.length).map((x) => x.texts.map((t) => t.text)); });
  ok(after.some((l) => l.some((x) => Math.abs(parseFloat(x) - area / 1.5) < 0.1 && /(m²|ft²)$/.test(x))), 'reopened: the tag still shows the worked-out line', after);
  await shot('04-reopened');
} catch (e) { ok(false, 'script error: ' + e.message); }
await T.finish();
