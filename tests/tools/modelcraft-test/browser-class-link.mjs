#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-class-link.mjs: the class link (MW.1350) on the real /lab page, Goals 1 to 7 of the brief.
 *   tools/gpu-remote/run.sh --session mw1350 --lab --timeout 600 -- tools/modelcraft-test/browser-class-link.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const OUT = 'tmp/shots/class-link';
fs.mkdirSync(OUT, { recursive: true });
// ip=<the server holding this lab>: the workstation's browser goes there when the public name points elsewhere
const ip = process.argv.find((x) => x.startsWith('ip='))?.slice(3);
const browser = await launch(ip ? { args: ['--host-resolver-rules=MAP getcadcraft.com ' + ip, '--ignore-certificate-errors'] } : {});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.setDefaultNavigationTimeout(120000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const APP = BASE + '/lab/modelcraft';
const go = async (query = '') => {
  await page.goto(APP + query, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput, null, { timeout: 60000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
};
const KEYS = ['modelcraft.input', 'modelcraft.settings', 'cc-input-family', 'cc-workspace', 'cc-workspace-app', 'modelcraft.keys.carried'];
const stored = () => page.evaluate((ks) => Object.fromEntries(ks.map((k) => [k, localStorage.getItem(k)])), KEYS);
const state = () => page.evaluate(() => ({ style: document.querySelector('[data-modelcraft]').dataset.inputStyle, cls: document.documentElement.getAttribute('data-cc-class'), ws: document.documentElement.getAttribute('data-cc-ws-boot'),
  note: document.querySelector('[data-class-note]')?.textContent || '', big: !!document.querySelector('.cc-in-big[data-cmd="beginner.box"]')?.offsetParent,
  tabs: [...document.querySelectorAll('.cc-in-tab')].map((b) => b.textContent) }));
/** Visible links that leave the app: another site, a new tab, the front page or the news. */
const awayLinks = () => page.evaluate(() => [...document.querySelectorAll('a[href]')].filter((a) => a.getClientRects().length && getComputedStyle(a).visibility !== 'hidden')
  .filter((a) => { const h = a.getAttribute('href'); if (h.startsWith('#')) return false; const u = new URL(h, location.href); return /^https?:/.test(u.protocol) && (u.origin !== location.origin || a.target === '_blank' || /^\/($|whats-new|news)/.test(u.pathname)); })
  .map((a) => a.getAttribute('href') + ' "' + a.textContent.trim().slice(0, 30) + '"'));

try {
  console.log('machine: ' + await machine(page));
  // the person's own settings: the Modeler style, Modeler keys, and a stored layout that draws its own bars
  await go();
  await page.evaluate(() => window.ccInput.setStyle('modeler'));
  await page.waitForTimeout(500);
  await page.evaluate(() => localStorage.setItem('cc-workspace', 'pro-cad1'));
  const before = await stored();
  ok(/"style":"modeler"/.test(before['modelcraft.input'] || ''), 'set up: the stored style is Modeler', before['modelcraft.input']);

  await go('?class=beginner');
  await page.waitForTimeout(5000);   // long enough for anything offered at start
  let s = await state();
  ok(s.style === 'beginner' && s.big && s.tabs.includes('Make'), '1: the Beginner ribbon is shown', JSON.stringify(s));
  ok(!s.ws, '1: a stored layout does not cover it in this window', String(s.ws));
  ok(s.note === 'Class link: Beginner style' && await page.isVisible('[data-class-note]'), '1: the words on the status row', s.note);
  ok(!(await page.isVisible('.nh-offer, [data-newhere-offer]').catch(() => false)) && !(await page.evaluate(() => [...document.querySelectorAll('dialog[open]')].length)), '3: nothing opens at start');
  await page.screenshot({ path: OUT + '/01-class-window.png' });
  let a = await awayLinks();
  ok(a.length === 0, '3: no visible link leaves the app', a.join(' | '));
  ok(await page.evaluate(() => window.open('https://example.com/', '_blank')) === null && ctx.pages().length === 1, '3: no new tab or other site opens');

  // 7: work as in the Beginner style
  ok(!(await page.isVisible('[data-guide]')), '3: the first-model tour does not start by itself');
  await page.click('[data-hint-close]').catch(() => {});   // the start card lies over the middle of the view
  const at = await page.evaluate(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.click('.cc-in-big[data-cmd="beginner.box"]');
  await page.waitForFunction(() => window.modelcraft.tools.name === 'place', null, { timeout: 10000 }).catch(() => {});
  await page.mouse.move(at.x + 3, at.y + 3); await page.mouse.move(at.x, at.y); await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(400);
  await page.mouse.click(at.x, at.y);   // the same spot again: the small default size
  const dropped = await page.waitForFunction(() => window.modelcraft.model.root.insts.size >= 1, null, { timeout: 10000 }).then(() => true, () => false);
  ok(dropped, '7: a box is dropped', await page.evaluate(() => window.modelcraft.tools.name + ' | ' + document.querySelector('[data-msg]').textContent));
  await page.screenshot({ path: OUT + '/06-box.png' });
  const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
  await page.evaluate(() => window.ccInput.run('file.save'));
  const d = await dl;
  ok(!!d && /\.modelcraft$/.test(d.suggestedFilename()), '7: Save downloads the model', d?.suggestedFilename());
  ok(await page.evaluate(() => !!document.querySelector('.cc-in-tab') && [...document.querySelectorAll('.cc-in-tab')].some((b) => b.textContent === 'Workspaces')), '7: the Workspaces tab is there');
  await page.evaluate(() => window.ccInput.run('export.print3d'));
  ok(await page.waitForFunction(() => !!document.querySelector('dialog[open]'), null, { timeout: 20000 }).then(() => true, () => false), '7: Check for 3D printing opens');
  await page.keyboard.press('Escape');

  // 2: settings held
  await page.click('[data-settings-open]');
  await page.waitForSelector('[data-input-held]');
  const set = await page.evaluate(() => ({ note: document.querySelector('[data-input-held]').textContent,
    radios: [...document.querySelectorAll('input[name="ccInputStyle"]')].map((r) => r.disabled), on: document.querySelector('input[name="ccInputStyle"]:checked')?.value,
    buttons: [...document.querySelectorAll('[data-input-settings] .cc-in-setbtns button')].map((b) => b.textContent + (b.disabled ? ':off' : ':ON')),
    keys: [...document.querySelectorAll('[data-app-settings] input[name="mcKeys"]')].map((r) => r.disabled), copy: !!document.querySelector('[data-class-copy]') }));
  ok(set.note === 'This window was opened by a class link, so the menu style stays Beginner.', '2: the line', set.note);
  ok(set.radios.length >= 5 && set.radios.every(Boolean) && set.on === 'beginner', '2: the style list is shown and held', JSON.stringify(set));
  ok(set.buttons.every((b) => b.endsWith(':off')) && set.keys.every(Boolean), '2: own keys cannot be edited, key choice held', set.buttons.join() + ' ' + set.keys);
  ok(!set.copy, '5: no Copy button in a class window');
  ok(await page.evaluate(() => window.ccInput.setStyle('modelcraft') === false && window.ccInput.current().id === 'beginner'), '2: the style cannot be switched from the palette or a layout');
  await page.locator('[data-input-held]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: OUT + '/02-settings-held.png' });
  a = await awayLinks();
  ok(a.length === 0, '3: none in Settings', a.join(' | '));
  await page.keyboard.press('Escape');

  // 3: Help and About
  await page.evaluate(() => window.cadcraftHelp.open());
  await page.waitForTimeout(2500);
  ok(!(await page.isVisible('[data-whatsnew-open]').catch(() => false)) && !(await page.isVisible('[data-whatsnew-link]').catch(() => false)), '3: no What is new in Help');
  await page.screenshot({ path: OUT + '/03-help.png' });
  a = await awayLinks();
  ok(a.length === 0, '3: none in Help', a.join(' | '));
  ok(!(await page.isVisible('[data-help-slug^="whats-new"]')), '3: no release notes in the Help list');
  for (const topic of ['beginner', 'getting-started']) {
    await page.evaluate((x) => window.cadcraftHelp.open(x), topic);
    await page.waitForTimeout(1500);
    a = await awayLinks();
    ok(a.length === 0 && await page.evaluate((x) => (document.querySelector('.help-body') || document.body).textContent.includes(x === 'beginner' ? 'Build with shapes' : 'Draw your first box'), topic), '3: the topic ' + topic + ' opens inside the app, no link away', a.join(' | ') + ' ' + await page.evaluate(() => document.querySelector('.help-body, .help-panel')?.textContent.slice(0, 120)));
  }
  await go('?class=beginner');
  await page.click('[data-about-open]');
  await page.waitForTimeout(1500);
  a = await awayLinks();
  ok(a.length === 0 && !(await page.isVisible('[data-about-beta]').catch(() => false)), '3: none in About', a.join(' | '));
  await page.screenshot({ path: OUT + '/04-about.png' });
  await page.keyboard.press('Escape');

  // 4: nothing stored
  const after = await stored();
  // values, not key order: the app rewrites its own settings object when work is done in the window
  const canon = (o) => JSON.stringify(o, (k, v) => (typeof v === 'string' && v.startsWith('{') ? JSON.parse(v) : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((n) => [n, v[n]])) : v));
  const same = (x) => canon(JSON.parse(canon(x)));
  ok(same(after) === same(before), '4: the class window wrote nothing about styles, keys or layout', JSON.stringify({ before, after }));
  await go();
  s = await state();
  ok(s.style === 'modeler' && !s.cls && !s.note, '4: without the switch, the own style', JSON.stringify(s));

  // 6: an unknown value
  await go('?class=xyz');
  s = await state();
  ok(s.style === 'modeler' && !s.cls && !s.note, '6: an unknown value is ignored', JSON.stringify(s));

  // 5: copy the link (classic layout, where the Settings button is in the app bar)
  await page.evaluate(() => localStorage.setItem('cc-workspace', 'standard'));
  await go('?spike=x');
  await page.click('[data-settings-open]');
  await page.locator('[data-class-copy]').click();
  await page.waitForTimeout(600);
  const said = await page.textContent('[data-class-said]');
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch((e) => 'unreadable: ' + e.message);
  ok(clip === APP + '?class=beginner', '5: the clipboard holds the class link', clip);
  ok(/^Class link copied/.test(said), '5: and says so', said);
  ok(await page.evaluate(() => [...document.querySelectorAll('input[name="ccInputStyle"]')].every((r) => !r.disabled)), '5: the list is free outside a class window');
  await page.screenshot({ path: OUT + '/05-copy.png' });
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL the run stopped: ' + e.message);
  await page.screenshot({ path: OUT + '/99-stopped.png' }).catch(() => {});
} finally {
  await browser.close();
}
console.log(`browser-class-link: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
