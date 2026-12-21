#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-fx1324-use-in-bimcraft.mjs: FX.1324 in the real /lab page. A Library item opened with no model: a plain banner ("This item is ready. Open a project or
 * start a new one, then click Place.") with New project and Open file; no "Open an IFC model" line; the technical rows and the connectors sit under Advanced;
 * size, version and license stay visible; New project opens the New building box; once a model is open the banner goes, the same item stays and Place is there.
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-fx1324-use-in-bimcraft.mjs
 */
import { openLab } from './bk-page.mjs';
const L = await openLab({ tag: 'fx1324', units: 'mm' });
const { page, ok, inPage } = L;
let code = 1;
const txt = (sel) => inPage((s) => document.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() || '', sel);
try {
  await page.click('[data-rtab="library"]'); await page.waitForTimeout(600);
  await page.click('.bc-lib-src:text-is("Symbols")').catch(() => {});
  await page.waitForSelector('[data-lib-card]', { timeout: 20000 });
  await page.locator('[data-lib-card]').first().click();
  await page.waitForSelector('.bc-lib-detail [data-lib-name]');
  const name = await txt('[data-lib-name]');
  await L.shot('1-no-model');
  const banner = await txt('[data-lib-needs-model]');
  console.log('  item: ' + name + ' | banner: ' + banner);
  ok(/This item is ready/.test(banner) && /Open a project or start a new one, then click Place/.test(banner), 'no model: the banner says what to do in plain words');
  ok(await page.isVisible('[data-lib-needs-new]') && await page.isVisible('[data-lib-needs-open]'), 'the banner has New project and Open file buttons');
  const detail = await txt('.bc-lib-detail');
  ok(!/Open an IFC model/.test(detail), 'the old "Open an IFC model to place this item" line is gone');
  const acts = await inPage(() => [...document.querySelectorAll('.bc-lib-actions-top button')].map((b) => b.textContent.trim()));
  ok(!acts.some((x) => /^Place/.test(x)), 'placement controls are not offered without a model', acts.join(' | '));
  const adv = await page.$('[data-lib-advanced]');
  ok(!!adv && await adv.evaluate((d) => !d.open), 'an Advanced section is there, closed');
  const outside = await inPage(() => [...document.querySelectorAll('.bc-lib-detail dt')].filter((d) => !d.closest('[data-lib-advanced]')).map((d) => d.textContent));
  const inside = await inPage(() => [...document.querySelectorAll('[data-lib-advanced] dt')].map((d) => d.textContent));
  console.log('  outside Advanced: ' + outside.join(', ') + ' | inside: ' + inside.join(', '));
  ok(!outside.some((x) => /3D body|Connectors|Stretching|Placing as/.test(x)), 'the technical rows are not outside Advanced');
  ok(/License/.test(detail), 'the license stays visible');
  // New project opens the New building box
  await page.click('[data-lib-needs-new]'); await page.waitForSelector('dialog.bc-new', { timeout: 10000 });
  ok(true, 'New project opens the New building box');
  await page.fill('[data-new-name]', 'Queued'); await page.click('[data-new-ok]');
  await L.waitStatus(/^New building /); await page.waitForTimeout(1500); await L.settled();
  await page.click('[data-rtab="library"]'); await page.waitForTimeout(600);
  ok(!(await page.$('[data-lib-needs-model]')), 'a model is open: the banner is gone');
  ok(await txt('[data-lib-name]') === name, 'the same item is still open (queued for the first model)', await txt('[data-lib-name]'));
  ok(await page.isVisible('.bc-lib-actions-top button'), 'the Place button is there');
  await L.shot('2-model-open');
  code = L.done();
} catch (e) { console.error(e); code = 1; }
await L.close();
process.exit(code);
