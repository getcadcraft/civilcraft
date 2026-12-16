#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer probe (MW.606 s-2817): is the Guide tool in a layout's ribbon (Annotate tab, Detail group arrow)? node tools/bimcraft-test/probe-guide-ribbon.mjs pro-cad1 [toolbox] */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwprobe606', 'probe606');
const { page } = T;
page.setDefaultTimeout(60000);
let ok2 = 0;
const lays = (process.argv[2] || 'pro-cad1').split(',');
for (const w of lays) {
  await page.goto('https://getcadcraft.com/lab/bimcraft?workspace=' + w, { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 }).catch(() => {});
  if (await page.isVisible('[data-empty] [data-new]')) { await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]'); }
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const vis = (e) => !!(e.offsetWidth || e.offsetHeight);
    const tabs = [...document.querySelectorAll('[role=tab]')].filter(vis).map((e) => e.textContent.trim());
    const cls = [...new Set([...document.querySelectorAll('[class*=rb-], [class*=ribbon]')].slice(0, 40).map((e) => e.className.toString().split(' ')[0]))];
    return { tabs, cls };
  });
  console.log(w, JSON.stringify(info));
  const ann = page.locator('[role=tab]', { hasText: /^Annotate$/ }).first();
  if (await ann.count()) { await ann.click(); await page.waitForTimeout(600); }
  await T.shot(w + '-annotate');
  const r = await page.evaluate(() => {
    const vis = (e) => !!(e.offsetWidth || e.offsetHeight);
    return [...document.querySelectorAll('*')].filter((e) => vis(e) && /guide/i.test((e.getAttribute('title') || '') + (e.getAttribute('aria-label') || '') + (e.getAttribute('data-cmd') || ''))).map((e) => e.tagName + ':' + (e.getAttribute('data-cmd') || e.getAttribute('title') || '').slice(0, 40));
  });
  console.log(w, 'visible guide controls in Annotate:', JSON.stringify(r));
  // the Detail group's arrow: open it and look for the entry
  const arrows = await page.evaluate(() => [...document.querySelectorAll('details.ws-group-more > summary')].filter((e) => e.offsetWidth).map((e, i) => ({ i, group: e.closest('[class*=group]')?.textContent.trim().slice(0, 40) })));
  console.log(w, 'group arrows:', JSON.stringify(arrows));
  const dets = page.locator('details.ws-group-more > summary:visible');
  for (let i = 0; i < await dets.count(); i++) {
    const txt = await dets.nth(i).evaluate((e) => e.parentElement.textContent);
    if (!/Guide line/.test(txt)) continue;
    await dets.nth(i).click(); await page.waitForTimeout(400);
    await T.shot(w + '-detail-open');
    const g = page.locator('details.ws-group-more[open] .tr-more-list button', { hasText: /Guide line/ }).first();
    console.log(w, 'Guide line is in the arrow list of group', i, ':', await g.count(), 'visible:', await g.isVisible());
    await g.click(); await page.waitForTimeout(600);
    console.log(w, 'tool after click:', await page.evaluate(() => window.bimcraftPlan.state.tool), '| guide row shown:', await page.evaluate(() => { const r = document.querySelector('[data-mopts="guide"]'); return !!r && !r.hidden && r.offsetWidth > 0; }));
    await T.shot(w + '-guide-active');
  }
}
await T.finish();
