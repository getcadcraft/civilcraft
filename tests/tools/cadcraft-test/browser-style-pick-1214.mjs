#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-style-pick-1214.mjs — Settings › Interface style always shows a chosen style (owner 2026-12-14: on /use the box was blank until the
 * arrow was clicked). A stored layout the build does not list (here "drafting2d", picked once in /lab) used to tick nothing. The fixed page
 * (/lab) must show the running layout; /use (the locked release) is read too, to show the fault until the next release carries the fix.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-style-pick-1214.mjs     (root)
 */
import { start, ok, finish } from './msg1209-harness.mjs';
const lab = await start('pick1214', 'style-pick');
const ready = () => !!document.querySelector('[data-ws-trigger]') && document.readyState === 'complete';
const read = async (url, stored, shot) => {
  const s = await lab.open({ url, viewport: { width: 1280, height: 800 }, lunits: 0, ready });
  await s.page.evaluate((v) => { localStorage.setItem('cc-workspace', v); localStorage.setItem('cc-workspace-app', JSON.stringify({ cadcraft: v })); }, stored);
  await s.page.reload(); await s.page.waitForFunction(ready, null, { timeout: 60000 }); await s.page.waitForTimeout(2500);
  await s.page.evaluate(() => document.querySelector('[data-settings-open]')?.click()); await s.page.waitForTimeout(600);
  await s.page.evaluate(() => [...document.querySelectorAll('button,a')].find((b) => /^Interface style$/.test(b.textContent.trim()))?.click()); await s.page.waitForTimeout(600);
  const r = await s.page.evaluate(() => ({ cur: document.querySelector('[data-ws-cur] .shell-ws-name')?.textContent.trim() || '', checked: document.querySelector('input[name="workspace"]:checked')?.value || '', eng: window.ccWorkspaceEngine?.layout || '' }));
  await s.page.screenshot({ path: lab.SHOTS + '/' + shot + '.png' });
  await s.ctx.close(); return r;
};
const l = await read('/lab/cadcraft', 'drafting2d', '1-lab-unknown-stored');
console.log('  lab:', JSON.stringify(l));
ok(!!l.cur && !!l.checked, '/lab: a stored layout the build does not list still shows a chosen style (' + l.cur + ')');
const k = await read('/lab/cadcraft', 'pro-cad2', '2-lab-known-stored');
ok(k.checked === 'pro-cad2' && !!k.cur, '/lab: a stored layout the build lists is the one shown (' + k.cur + ')');
const u = await read('/use/cadcraft', 'drafting2d', '3-use-unknown-stored');
console.log('  /use (locked release, fix not in it yet):', JSON.stringify(u));
await lab.done();
finish();
