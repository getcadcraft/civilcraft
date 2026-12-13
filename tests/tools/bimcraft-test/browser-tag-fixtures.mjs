#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.607: marks on plumbing fixtures (a house with water closets, basins, sinks) and Tag all untagged with Fixtures ticked, in /lab/bimcraft.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-tag-fixtures.mjs   (as root) */
import fs from 'node:fs';
import { start, ROOT } from './mw-bim-harness.mjs';
const T = await start('mwbim607f', 'mw607f');
const { page, ok, shot } = T;
page.setDefaultTimeout(120000);
const marks = () => page.evaluate(() => window.bimcraftAnnos.marks());
try {
  await T.load(fs.readFileSync(ROOT + '/fixtures/mep-route/drainage-house.ifc'), 'drainage-house.ifc');
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data, null, { timeout: 60000 }).catch(async () => console.log('   state: ' + JSON.stringify(await page.evaluate(() => ({ on: window.bimcraftPlan?.state?.on, walls: window.bimcraftPlan?.state?.data?.walls?.length })))));
  await T.settled();
  const n0 = (await marks()).length;
  await T.tool('tagAll');
  await page.evaluate(() => { for (const k of ['door', 'window', 'wall', 'duct', 'pipe', 'terminal', 'equipment']) { const c = document.querySelector('[data-all-' + k + ']'); if (c && c.checked) c.click(); } const c = document.querySelector('[data-all-fixture]'); if (c && !c.checked) c.click(); });
  await page.waitForTimeout(300);
  const info = await page.evaluate(() => document.querySelector('[data-all-info]')?.textContent || '');
  console.log('   info: ' + info);
  ok(/\d+ fixtures?/.test(info) && !/^Would get a mark: 0/.test(info), 'the panel counts fixtures', info);
  await page.evaluate(() => document.querySelector('[data-all-ok]').click()); await T.settled();
  const M = (await marks()).filter((x) => x.of === 'fixture');
  console.log('   fixture marks: ' + M.length + ' ' + M.slice(0, 4).map((x) => x.text).join(' | '));
  ok(M.length > 0 && M.every((x) => /\S/.test(x.text)), 'every fixture has a mark with words', M.map((x) => x.text));
  await shot('01-fixtures');
  await page.keyboard.press('Control+z'); await T.settled();
  ok((await marks()).length === n0, 'one Undo removes them', (await marks()).length + ' vs ' + n0);
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
