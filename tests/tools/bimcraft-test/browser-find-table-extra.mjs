#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.610 (second part): the Material column, a pinned element's row, and found elements of another open model shown gray with their reason, in /lab/bimcraft.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-find-table-extra.mjs   (as root) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mw610x', 'mw610x');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const heads = () => page.evaluate(() => [...document.querySelectorAll('[data-ftb-sort]')].map((b) => b.dataset.ftbSort));
try {
  await T.load();
  const cls = await page.evaluate(() => { const e = window.bimcraftLive.editor; return e ? true : false; });
  ok(cls, 'the fixture model is open');
  const found = async (c) => { await page.evaluate((v) => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: v }], 'all'), c); await page.waitForTimeout(600); return page.evaluate(() => !!document.querySelector('button[data-find-table]:not([disabled])')); };
  let useCls = null;
  for (const c of ['IfcWall', 'IfcWallStandardCase', 'IfcDoor', 'IfcSlab']) { if (await found(c)) { await page.click('button[data-find-table]'); await page.waitForTimeout(500); if (await page.locator('tr[data-ftb-row]').count()) { useCls = c; break; } } }
  ok(useCls, 'Find then Table lists elements: ' + useCls);
  console.log('== 1. the Material column');
  await page.click('[data-ftb-cols]');
  await page.fill('[data-ftb-colsearch]', 'Material');
  ok(await page.locator('[data-ftb-col="Material"]').count() === 1, 'the chooser offers Material');
  await page.check('[data-ftb-col="Material"]');
  await page.click('[data-ftb-cols]');
  const h = await heads();
  const mi = h.indexOf('Material');
  ok(mi >= 0, 'Material column is shown', h);
  const mats = await page.evaluate((c) => [...document.querySelectorAll(`[data-ftb-cell$=":${c}"]`)].map((x) => x.textContent), mi);
  console.log('   materials: ' + JSON.stringify(mats.slice(0, 4)));
  ok(mats.length > 0 && mats.some((x) => x.length > 0), 'elements show their material names', mats);
  const g = await page.locator(`[data-ftb-cell="0:${mi}"]`).evaluate((td) => ({ cls: td.className, title: td.title }));
  ok(/bc-ft-gray/.test(g.cls) && /material/i.test(g.title), 'a Material cell is gray and says why', g);
  await page.locator(`[data-ftb-cell="0:${mi}"]`).click(); await page.keyboard.press('F2');
  ok(await page.locator('[data-ftb-input]').count() === 0, 'F2 on it opens nothing');
  await shot('01-material');
  console.log('== 2. a pinned element');
  const guid0 = await page.evaluate(() => document.querySelector('tr[data-ftb-row]').dataset.ftbRow);
  await page.evaluate(async (g) => { const P = await import('/assets/apps/bimcraft/dev/pin.js'); await window.bimcraftRes.api.commit(P.setPinned([g], true)); }, guid0);
  await page.waitForTimeout(800);
  await page.evaluate(() => window.bimcraftFindTable.refresh());
  ok(await page.locator('tr[data-ftb-row] [data-ftb-pin]').count() === 1, 'the pinned element\'s row carries the pin mark');
  const pt = await page.locator('tr[data-ftb-row] th:has([data-ftb-pin])').getAttribute('title');
  ok(/Pinned/.test(pt || ''), 'and says what it means', pt);
  await shot('02-pinned');
  console.log('== 3. an element of another open model');
  await page.click('[data-ftb-close]');
  const { fixtureIfc } = T;
  await page.setInputFiles('[data-model-input]', { name: 'second.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(fixtureIfc({ shift: 100000, rev: 'b' })) });
  await page.waitForFunction(() => window.bimcraftModels.list().length === 2, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  // Find searches the model being edited; a key of another model (a script, a selection) comes in through open({ keys })
  ok(await found(useCls), 'Find again');
  const res = await page.evaluate(async () => {
    const { KEY_SPAN } = await import('/assets/apps/bimcraft/dev/ifc-model.js');
    const own = [...document.querySelector('[data-canvas]').viewer.selection].slice(0, 3), mi = window.bimcraftModels.list()[1].mi;
    window.bimcraftFindTable.open({ keys: [...own, ...own.map((k) => mi * KEY_SPAN + k)], name: '' });
    return { own: own.length, mi };
  });
  console.log('   keys ' + JSON.stringify(res));
  await page.waitForTimeout(800);
  const lockedRows = await page.evaluate(() => [...document.querySelectorAll('tr[data-ftb-row^="m:"]')].length);
  const n = await page.locator('tr[data-ftb-row]').count();
  console.log('   rows ' + n + ', of the other model ' + lockedRows);
  ok(lockedRows > 0 && n > lockedRows, 'found elements of the second model are rows too', { n, lockedRows });
  const lc = await page.locator('tr[data-ftb-row^="m:"] td').first().evaluate((td) => ({ cls: td.className, title: td.title }));
  ok(/bc-ft-gray/.test(lc.cls) && /second\.ifc/.test(lc.title), 'their cells are gray and name the model', lc);
  await page.locator('tr[data-ftb-row^="m:"] td').first().click(); await page.keyboard.press('F2');
  ok(await page.locator('[data-ftb-input]').count() === 0, 'a gray cell cannot be typed in');
  ok(await page.locator('tr[data-ftb-row]:not([data-ftb-row^="m:"]) td.bc-cell-edit').count() > 0, 'the active model\'s cells are still typable');
  await page.locator('tr[data-ftb-row^="m:"] td').nth(1).click(); await page.waitForTimeout(1200);
  ok(await page.locator('tr[data-ftb-row^="m:"].is-picked').count() >= 1, 'a click on such a row picks the element in the view (no error)');
  await shot('03-other-model');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
