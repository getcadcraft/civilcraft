/* SPDX-License-Identifier: Apache-2.0 */
/**
 * FX.878: "Will it fit?" on the furnished loft, real lab page, PRO-cad1 Ribbon (?workspace=pro-cad1).
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-ex-bim-fit-1207.mjs [--shots tmp/shots/msg1206-ex-bim-fit]
 * Opens fixtures/showcase/bimcraft-loft-apartment.ifc, opens Fit check, asks the wardrobe question (2000 x 600 x 2200) and checks: the answer
 * is the one the slow search gave, it comes in under two seconds, the button is locked and marked busy while it works and cannot start a
 * second search, and with the page's work slowed 80 times (so the question takes longer than half a second) the busy card shows and goes away.
 */
import path from 'node:path';
import { openLab, REPO } from './bk-page.mjs';
const L = await openLab({ tag: 'bimfit1207', units: 'mm', viewport: { width: 1440, height: 900 }, url: '/lab/bimcraft?workspace=pro-cad1' });
const { page, ok } = L;
const WANT = 'Yes. It fits against the wall 3800 mm long. Clear in front: 2950 mm (needs 700 mm).';
try {
  await page.evaluate(() => { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); });
  await page.setInputFiles('[data-file]', path.join(REPO, 'fixtures/showcase/bimcraft-loft-apartment.ifc'));
  await L.waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.evaluate(() => document.querySelector('[data-model-toggle]').click());
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 0, null, { timeout: 120000 });
  await L.settled();
  // the Model tab of the left palettes (where Fit check lives in PRO-cad1)
  await page.evaluate(() => { const t = [...document.querySelectorAll('[role=tab],button,a,span')].filter((e) => e.offsetParent && e.textContent.trim() === 'Model' && e.closest('.ws-palettes,.ws-palette,aside')); (t.find((e) => e.getAttribute('role') === 'tab') || t[0]).click(); });
  await page.waitForTimeout(500);
  await page.evaluate(() => { document.querySelector('[data-mw64-details]').open = true; });
  await page.waitForSelector('[data-mw64-details][open] [data-mw64-run]');
  await page.click('[data-mw64-run]'); await page.waitForSelector('[data-mw64-row]');
  const sum = await page.textContent('[data-mw64-sum]');
  ok(/1 of 20 checks do not pass/.test(sum), 'Check the room on Room 1: ' + sum.trim());
  const fill = async () => {
    await page.fill('[data-mw64-wif="w"]', '2000'); await page.fill('[data-mw64-wif="d"]', '600'); await page.fill('[data-mw64-wif="h"]', '2200');
    await page.evaluate(() => { const k = document.querySelector('select[data-mw64-wif="kind"]'); k.value = 'fam-wardrobe'; k.dispatchEvent(new Event('change')); });
  };
  await fill();
  // 1. at full speed: click, then watch the button
  const t0 = Date.now();
  await page.evaluate(() => { window.__ask = []; const b = document.querySelector('[data-mw64-ask]'); b.click(); const b2 = document.querySelector('[data-mw64-ask]'); window.__ask.push({ disabled: b2.disabled, busy: b2.getAttribute('aria-busy') }); document.querySelector('[data-mw64-ask]').click(); document.querySelector('[data-mw64-ask]').click(); });
  const lock = await page.evaluate(() => window.__ask[0]);
  ok(lock.disabled && lock.busy === 'true', 'right after the click the button is disabled and marked busy', JSON.stringify(lock));
  await page.waitForSelector('[data-mw64-answer]', { timeout: 60000 });
  const ms = Date.now() - t0;
  const ans = (await page.textContent('[data-mw64-answer]')).trim();
  ok(ans === WANT, 'the answer is the one the slow search gave: ' + ans);
  ok(ms < 2000, 'click to answer in ' + ms + ' ms (was about 24,000)');
  const after = await page.evaluate(() => { const b = document.querySelector('[data-mw64-ask]'); return { disabled: b.disabled, busy: b.getAttribute('aria-busy'), card: !!document.querySelector('[data-shell-busy]') }; });
  ok(!after.disabled && !after.busy && !after.card, 'afterwards the button is free again and no card is left', JSON.stringify(after));
  ok(await page.evaluate(() => !!window.bimcraftPlan.view.fitGhost), 'the dashed outline of the wardrobe is on the plan');
  await L.shot('fit-1-answer');
  // 2. slowed 80 times: the busy card shows after half a second, one search only
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 80 });
  const t1 = Date.now();
  await page.evaluate(() => { window.__starts = 0; const b = document.querySelector('[data-mw64-ask]'); b.click(); });
  const card = await (await page.waitForFunction(() => { const c = document.querySelector('[data-shell-busy]'); return c ? { text: c.textContent, btn: document.querySelector('[data-mw64-ask]').disabled } : false; }, null, { timeout: 30000, polling: 50 })).jsonValue();
  const tCard = Date.now() - t1;
  ok(card.btn && /Finding a place for it/.test(card.text), 'the busy card says "Finding a place for it" and the button stays locked', JSON.stringify(card));
  ok(tCard >= 400, 'the card shows after about half a second (' + tCard + ' ms)');
  await L.shot('fit-2-busy');
  await page.evaluate(() => document.querySelector('[data-mw64-ask]').click());   // a press on a locked button does nothing
  await page.waitForFunction(() => !document.querySelector('[data-shell-busy]') && !document.querySelector('[data-mw64-ask]').disabled, null, { timeout: 90000 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const ans2 = (await page.textContent('[data-mw64-answer]')).trim();
  ok(ans2 === WANT, 'slowed down, the answer is the same: ' + ans2);
  ok(Date.now() - t1 > 500, 'the slowed question took ' + (Date.now() - t1) + ' ms and the card went away at the end');
  // 3. a "no" answer (3500 wide)
  await page.fill('[data-mw64-wif="w"]', '3500');
  const t2 = Date.now();
  await page.click('[data-mw64-ask]'); await page.waitForFunction(() => document.querySelector('[data-mw64-answer]')?.dataset.mw64Answer === 'no', null, { timeout: 60000 });
  const ms3 = Date.now() - t2;
  const no = (await page.textContent('[data-mw64-answer]')).trim();
  ok(/^No\./.test(no) && /\d/.test(no), '3500 wide: ' + no + ' (' + ms3 + ' ms)');
  await L.shot('fit-3-no');
} finally { await L.close(); }
process.exitCode = L.done();
