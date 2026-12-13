#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.606: the bisector, a circle guide (typed radius; the Wall tool snaps to it) and Hide in this view, in the real /lab/bimcraft page.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-guides606.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim606', 'mw606');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const list = () => page.evaluate(() => window.bimcraftGuides.list());
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const way = async (w) => { await page.selectOption('[data-gd-way]', w); await page.waitForTimeout(150); };
try {
  await T.newPlan();
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [8000, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape');
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [4000, 6928]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.5; pv.render(); });
  console.log('== 1. bisector of two walls at 60 degrees');
  await T.tool('guide');
  ok(await page.locator('[data-gd-way] option[value="bisector"]').count() === 1 && await page.locator('[data-gd-way] option[value="circle"]').count() === 1, 'the Guide tool offers Bisector and Circle');
  await way('bisector');
  await T.planClick(5000, 0);          // the first wall
  await T.planClick(1500, 2598);       // the second wall (its middle at 60 degrees); the guide goes on the side of this click
  await T.settled(); await page.waitForTimeout(400);
  let g = await list();
  console.log('   guides: ' + JSON.stringify(g));
  const b = g[0];
  const ang = b ? Math.round(((Math.atan2(b.d[1], b.d[0]) * 180 / Math.PI) + 360) % 180) : null;
  ok(g.length === 1 && Math.abs(b.p[0]) < 2 && Math.abs(b.p[1]) < 2 && ang === 30, 'one guide through the corner at 30 degrees', { ang, p: b?.p });
  await shot('01-bisector');
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(400);
  ok((await list()).length === 0, 'one Undo takes it back');
  console.log('== 2. a circle guide by a typed radius');
  await way('circle');
  await T.planClick(12000, 0);          // the center
  await page.fill('[data-gd-radius]', '2400 mm');
  await page.press('[data-gd-radius]', 'Enter'); await T.settled(); await page.waitForTimeout(400);
  g = await list();
  console.log('   guides: ' + JSON.stringify(g));
  ok(g.length === 1 && g[0].c && Math.abs(g[0].r - 2400) < 1 && Math.abs(g[0].c[0] - 12000) < 2, 'a circle of radius 2400 at the clicked center', g);
  await shot('02-circle');
  console.log('== 3. the Wall tool snaps to the rim');
  await T.tool('wall');
  const nearRim = [12000 + 2400 * Math.cos(1) + 90, 2400 * Math.sin(1) + 60];   // a little off the rim, inside the snap reach
  await T.planClick(nearRim[0], nearRim[1]); await T.planClick(14000, 4500); await T.settled();
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const w = await page.evaluate(() => window.bimcraftPlan.state.data.walls.map((x) => x.a));
  const rim = w.map((a) => Math.hypot(a[0] - 12000, a[1]));
  console.log('   wall starts: ' + JSON.stringify(w) + ' distance to center: ' + JSON.stringify(rim.map(Math.round)));
  ok(rim.some((r) => Math.abs(r - 2400) < 3), 'a wall starts exactly on the rim', rim);
  console.log('== 4. Hide in this view');
  await T.tool('guide');
  ok(await page.locator('[data-gd-hide]').count() === 1, 'the bar has Hide in this view');
  await page.evaluate(() => document.querySelector('[data-gd-hide]').click()); await page.waitForTimeout(500);
  let hid = await page.evaluate(() => window.bimcraftGuides.state.hidden);
  ok(hid.length === 1 && /^level:/.test(hid[0]), 'this level is hidden: the file keeps the view key', hid);
  await shot('03-hidden');
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(400);
  hid = await page.evaluate(() => window.bimcraftGuides.state.hidden);
  ok(hid.length === 0 && (await list()).length === 1, 'one Undo shows them again, the circle is still kept');
  await page.keyboard.press('Escape');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
