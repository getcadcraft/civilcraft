#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1171-search.mjs: FX.1171 regression check on /lab/partcraft (and the other apps with --apps): the Settings search narrows as words are added
 * ("toolbar" never finds fewer rows than "toolbar labels", at three word pairs), and a folded <details> added after the page loaded opens for its match.
 * Same checks as tools/shell-test/browser-settings-search.mjs (which needs the VPS admin session), here through the GPU runner and the lab cookie.
 *   tools/gpu-remote/run.sh --session w2-fx1171 --lab --timeout 600 -- tools/shell-test/browser-fx1171-search.mjs
 */
// gpu-with: tools/gpu-remote
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = arg('--apps', 'partcraft').split(',');
const browser = await launch({ webgl: true });
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ok    ' + what); } else { fail++; console.log('  FAIL  ' + what); } };
// what a page shows now: the fieldsets in view (legend text), rows kept in them
const view = (page) => page.evaluate(() => {
  const d = document.querySelector('dialog[data-app-settings]');
  const vis = (e) => e.getClientRects().length > 0;
  const sets = [...d.querySelectorAll('fieldset.shell-set')].filter(vis);
  return {
    open: d.open, searching: d.classList.contains('shell-searching'),
    sets: sets.map((f) => (f.querySelector(':scope > legend')?.textContent || '').trim()),
    leaves: sets.reduce((n, f) => n + [...f.querySelectorAll('label, p, .shell-row')].filter(vis).length, 0),
    nav: vis(d.querySelector('.shell-sec-nav')),
    none: (() => { const n = d.querySelector('[data-settings-search-none]'); return n && !n.hidden ? n.textContent : ''; })(),
    msg: d.querySelector('[data-settings-search-msg]')?.textContent || '',
    value: d.querySelector('[data-settings-search]')?.value,
  };
});


try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
  for (const app of APPS) {
    console.log('== ' + app);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/lab/${app}?space=paper`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('dialog[data-app-settings][data-shell-search]', { state: 'attached', timeout: 60000 });
    await page.waitForFunction(() => document.querySelector('[data-settings-search]'), null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    await page.keyboard.press('Control+Comma');
    await page.waitForFunction(() => document.querySelector('dialog[data-app-settings]')?.open, null, { timeout: 15000 });
    const box = page.locator('[data-settings-search]');
    // narrowing: fewer rows with more words
    await box.fill('toolbar'); await page.waitForTimeout(250);
    const a = await view(page);
    await box.fill('toolbar labels'); await page.waitForTimeout(250);
    const b = await view(page);
    ok(a.leaves >= b.leaves && b.leaves >= 1, `"toolbar" ${a.leaves} rows, "toolbar labels" ${b.leaves} rows`);


    for (const [w1, w2] of [['toolbar', 'toolbar icons'], ['theme', 'theme color'], ['mouse', 'mouse wheel']]) {
      await box.fill(w1); await page.waitForTimeout(250); const x = await view(page);
      await box.fill(w2); await page.waitForTimeout(250); const y = await view(page);
      ok(x.leaves >= y.leaves, `"${w1}" ${x.leaves} rows >= "${w2}" ${y.leaves} rows`);
    }
    {
      await page.evaluate(() => { const fs = document.querySelector('dialog[data-app-settings] [data-settings-pane="general"] fieldset.shell-set'); const d = document.createElement('details'); d.setAttribute('data-test-fold', ''); d.innerHTML = '<summary>Advanced extras</summary><label class="shell-row"><input type="checkbox"> <span>Quokkafrobnicate widget</span></label><p class="shell-hint-text">Other line</p>'; fs.appendChild(d); });
      await page.waitForTimeout(150);
      await box.fill('quokkafrobnicate'); await page.waitForTimeout(400);
      const r = await page.evaluate(() => { const d = document.querySelector('[data-test-fold]'); const vis = (e) => e.getClientRects().length > 0; return { open: d.open, label: vis(d.querySelector('label')), other: vis(d.querySelector('p')) }; });
      await box.fill(''); await page.waitForTimeout(200);
      const c = await page.evaluate(() => document.querySelector('[data-test-fold]').open);
      ok(r.open && r.label && !r.other && c === false, `folded <details> added late opens for its match (${JSON.stringify(r)}), non-matching line hidden, closed again on clear`);
      await page.evaluate(() => document.querySelector('[data-test-fold]').remove());
    }
    await box.fill('');
    await page.close();
  }
  await ctx.close();
} catch (e) { fail++; console.log('  FAIL  ' + (e.stack || e)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
