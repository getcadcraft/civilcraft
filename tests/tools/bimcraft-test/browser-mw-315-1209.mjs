#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.315: a pinned wall keeps its heights and says why, in the real /lab/bimcraft page.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw-315-1209.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim315', 'mw315');
const { page, ok, shot } = T;
try {
  await T.newPlan();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.7; pv.render(); });
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [5000, 0], [5000, 3500], [0, 3500], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape');
  await T.tool('select');
  const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, h: w.height, base: w.baseOffset, top: w.topOffset, type: w.typeKey, name: w.name })));
  const sel = async (x, y) => { await T.planClick(x, y); await page.waitForTimeout(500); };
  console.log('== MW.315: pin a wall, then try its height');
  await sel(2500, 0);
  ok(await page.isVisible('[data-mp-height]'), 'the wall is picked: its Height field is in Properties');
  const h0 = (await walls())[0].h;
  // Pin: the Pinned check box of Properties
  const pinBox = page.locator('.bc-prop-pin input[type="checkbox"], [data-prop-pin], input[data-mp-pin]').first();
  const pinned = await page.evaluate(() => { const c = window.ccInput.commands.find((x) => x.id === 'modify.pin'); const b = c && document.querySelector(c.sel); if (!b) return false; b.click(); return true; });
  ok(pinned, 'Pin (the command) is clicked with the wall picked');
  await page.waitForTimeout(600);
  await sel(2500, 0);
  const typed = async (sel2, v) => { await page.fill(sel2, v); await page.press(sel2, 'Enter'); await page.waitForTimeout(700); };
  const first = (await walls())[0].guid;
  await typed('[data-mp-height]', '108');
  const st = await page.textContent('[data-status]');
  console.log('   status:', st);
  ok(/is pinned: its (top offset|height)/.test(st) && /Wall/.test(st), 'the status names the wall and says it is pinned and which property was not changed', st);
  ok(await page.isVisible('[data-status-unpin]'), 'an Unpin button is offered in the message');
  ok((await walls()).find((w) => w.guid === first).h === h0, 'the wall height is unchanged');
  await shot('01-refused');
  console.log('== the base offset is held too; the type is not');
  await sel(2500, 0);
  await typed('[data-mp-base]', '200');
  ok(/base offset/.test(await page.textContent('[data-status]')), 'the base offset is refused too', await page.textContent('[data-status]'));
  ok(!!(await page.$('[data-mp-type]')), 'the type list is there');
  const types = await page.$$eval('[data-mp-type] option', (o) => o.map((x) => x.value).filter(Boolean));
  const typeNow = (await walls()).find((w) => w.guid === first).type;
  const other = types.find((v) => v !== typeNow);
  if (other) {
    await page.selectOption('[data-mp-type]', other);
    await page.waitForTimeout(900);
    ok((await walls()).find((w) => w.guid === first).type === other, 'the type of the pinned wall changes');
  }
  console.log('== Unpin from the message, then again');
  await sel(2500, 0);
  await typed('[data-mp-height]', '108');
  ok(await page.isVisible('[data-status-unpin]'), 'refused again, Unpin offered');
  await page.click('[data-status-unpin]');
  await page.waitForTimeout(800);
  ok(/is unpinned/.test(await page.textContent('[data-status]')), 'Unpin says so', await page.textContent('[data-status]'));
  await sel(2500, 0);
  await typed('[data-mp-height]', '108');
  ok(Math.abs((await walls()).find((w) => w.guid === first).h - 2743.2) < 1, 'the height now changes (108 in = 2743.2 mm)', (await walls()).find((w) => w.guid === first).h);
  await shot('02-after-unpin');
  console.log('== undo steps');
  const n0 = await page.evaluate(() => window.bimcraftLive.editor.changes.length);
  await page.evaluate(() => document.querySelector('[data-toolbar] [data-act="undo"]').click());
  await T.settled();
  ok(Math.abs((await walls()).find((w) => w.guid === first).h - 2743.2) > 1, 'one undo takes the height back', n0);
} catch (e) { console.log('  FAIL threw: ' + e.stack); T.ok(false, 'run finished', e.message); }
await T.finish();
