#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-newhere-layout.mjs: MW.973, "choose your layout" in the first-start card (assets/scripts/app-newhere.js) on two apps of the lab, at 1280 x 800, with the mouse and with touch.
 *   fresh profile → the offer → the card → four drawn layouts, the one in use preselected → Rail switches the app behind the card → last step offers the Tour of the screen,
 *   which walks what Rail shows → reload: no card. Also: going on without choosing keeps the default; the first drawing closes the card; one opened from Help stays.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw973 --lab --timeout 300 -- tools/shell-test/browser-newhere-layout.mjs [modelcraft,partcraft]
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const APPS = (process.argv[2] || 'modelcraft,partcraft').split(',');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw973', { recursive: true });
const browser = await launch({ webgl: true });
const problems = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(app, { touch = false, person = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', locale: 'en-US', hasTouch: touch });
  await ctx.addCookies(labCookie());
  // person: a browser not marked as automated, so the lab's default layout applies as it does for someone with nothing stored
  if (person) await ctx.addInitScript(() => Object.defineProperty(Object.getPrototypeOf(navigator), 'webdriver', { get: () => false, configurable: true }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/429|Failed to load resource/.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  await load(page, app);
  return { ctx, page };
}
async function load(page, app, reload = false) {
  if (reload) await page.reload({ waitUntil: 'load', timeout: 90000 }); else await page.goto(`${BASE}/lab/${app}`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.cadcraftNewHere && !!window.ccWorkspaceEngine, null, { timeout: 45000 });
}
const state = (page) => page.evaluate(() => {
  const c = document.querySelector('[data-newhere]');
  return { card: !!c && c.matches(':popover-open'), title: document.querySelector('[data-newhere-title]').textContent, layout: window.ccWorkspaceEngine.layout || 'standard',
    stored: localStorage.getItem('cc-workspace'), own: localStorage.getItem('cc-workspace-app'), seen: localStorage.getItem('cc-newhere'), offer: !!document.querySelector('.nh-offer') };
});

async function firstStart(app, touch) {
  console.log(`\n== ${app}, ${touch ? 'touch' : 'mouse'}`);
  const { ctx, page } = await open(app, { touch });
  const hit = (sel) => (touch ? page.tap(sel) : page.click(sel));
  await page.waitForSelector('.nh-offer', { timeout: 30000 });
  await hit('.nh-offer [data-k="start"]');
  await hit('[data-newhere-next]');
  let s = await state(page);
  ok(s.card && s.title === 'Choose your layout', 'step 2 is Choose your layout', s.title);
  const looks = await page.evaluate(() => [...document.querySelectorAll('.nh-look')].map((l) => ({ key: l.dataset.look, on: l.querySelector('input').checked, name: l.textContent.trim(), parts: [...l.querySelectorAll('[data-part]')].map((p) => p.dataset.part).join(' '), w: Math.round(l.querySelector('svg').getBoundingClientRect().width), h: Math.round(l.querySelector('svg').getBoundingClientRect().height) })));
  looks.forEach((l) => console.log(`       ${l.key} "${l.name}"${l.on ? ' (selected)' : ''} ${l.w}x${l.h}: ${l.parts}`));
  ok(looks.length === 4 && looks.every((l) => l.w > 100 && l.h > 60 && l.name), 'four previews, drawn and named');
  ok(looks.filter((l) => l.on).length === 1 && looks.find((l) => l.on).key === s.layout, 'the layout in use is preselected (' + s.layout + ')');
  ok(new Set(looks.map((l) => l.parts)).size === 4, 'the four drawings differ');
  const fits = await page.evaluate(() => { const r = document.querySelector('[data-newhere]').getBoundingClientRect(), b = document.querySelector('[data-newhere-next]').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && b.bottom <= innerHeight && document.querySelector('[data-newhere]').tagName !== 'DIALOG'; });
  ok(fits, 'the card (a panel, not a dialog) and its Next button fit at 1280 x 800');
  await page.screenshot({ path: `tmp/mw973/${app}-${touch ? 'touch' : 'mouse'}-1-pick.png` });
  await hit('.nh-look[data-look="rail"] svg');
  await page.waitForFunction(() => window.ccWorkspaceEngine.layout === 'rail', null, { timeout: 20000 }).catch(() => {});
  await sleep(900);
  s = await state(page);
  ok(s.layout === 'rail' && /rail/.test(String(s.stored) + String(s.own)), 'choosing Rail switches the app and stores it as Settings does', s.layout + ' ' + s.stored + ' ' + s.own);
  ok(s.card && s.title === 'Choose your layout', 'the card is still there over Rail');
  ok(await page.evaluate(() => document.querySelector('.nh-look[data-look="rail"] input').checked), 'Rail is now the selected preview');
  await page.screenshot({ path: `tmp/mw973/${app}-${touch ? 'touch' : 'mouse'}-2-rail.png` });
  for (let i = 0; i < 6 && !(await page.$('[data-k="tour"]')); i++) await hit('[data-newhere-next]');
  ok(!!(await page.$('[data-k="tour"]')), 'the last step offers the Tour of the screen');
  await page.screenshot({ path: `tmp/mw973/${app}-${touch ? 'touch' : 'mouse'}-3-last.png` });
  await hit('[data-k="tour"]');
  await sleep(600);
  s = await state(page);
  ok(!s.card && s.seen === 'done', 'taking the tour closes the card and remembers it');
  const stops = [];
  for (let i = 0; i < 12; i++) {
    const t = await page.evaluate(() => { const st = window.ccScreenTour.state(), r = document.querySelector('[data-cc-stour-ring]')?.getBoundingClientRect(); return st.open ? { id: st.id, i: st.index, of: st.of, on: !!r && r.width > 0 && r.left >= -5 && r.top >= -5 && r.right <= innerWidth + 5 && r.bottom <= innerHeight + 5 } : null; });
    if (!t) break;
    stops.push(t);
    if (i === 0) await page.screenshot({ path: `tmp/mw973/${app}-${touch ? 'touch' : 'mouse'}-4-tour.png` });
    await hit('[data-tour-k="next"]');
    await sleep(350);
  }
  ok(stops.length >= 3 && stops.some((t) => t.id === 'tools') && stops.every((t) => t.on) && stops.length === stops[0].of, 'the tour runs for Rail to its end, the rail included, every stop on screen', stops.map((t) => t.id + (t.on ? '' : '(off)')).join(','));
  await load(page, app, true);
  await sleep(5000);
  s = await state(page);
  ok(!s.card && !s.offer && s.layout === 'rail', 'reload: no card, still Rail');
  await ctx.close();
}

async function keepsDefault(app, person) {
  console.log(`\n== ${app}, going on without choosing${person ? ' (the default for a person with nothing stored)' : ''}`);
  const { ctx, page } = await open(app, { person });
  await page.waitForSelector('.nh-offer', { timeout: 30000 });
  await sleep(1500);
  const before = await state(page);
  await page.click('.nh-offer [data-k="start"]');
  await page.click('[data-newhere-next]');
  const sel = await page.evaluate(() => document.querySelector('.nh-look input:checked')?.value);
  ok(sel === before.layout, 'preselected: ' + sel + ' (running ' + before.layout + ')');
  await page.screenshot({ path: `tmp/mw973/${app}-default-${person ? 'person' : 'auto'}.png` });
  for (let i = 0; i < 5; i++) await page.click('[data-newhere-next]');
  const s = await state(page);
  ok(!s.card && s.layout === before.layout && s.stored === before.stored && s.own === before.own, 'finished without choosing: same layout, nothing stored for it', `${s.layout} ${s.stored} ${s.own}`);
  await ctx.close();
}

async function drawingCloses(app) {
  console.log(`\n== ${app}, the first drawing`);
  const { ctx, page } = await open(app);
  await page.waitForSelector('.nh-offer', { timeout: 30000 });
  await page.click('.nh-offer [data-k="start"]');
  await page.click('[data-newhere-next]');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('cc-work-started')));
  let s = await state(page);
  ok(!s.card && s.seen === null, 'the first edit (cc-work-started) closes the first-start card; nothing recorded');
  await page.evaluate(() => window.cadcraftNewHere.open(0));
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('cc-work-started')));
  s = await state(page);
  ok(s.card, 'a card opened by hand stays');
  await ctx.close();
}

try {
  for (const app of APPS) { await firstStart(app, false); await firstStart(app, true); await keepsDefault(app, false); await keepsDefault(app, true); await drawingCloses(app); }
} catch (e) { fail++; console.log('  FAIL ' + e.message.split('\n').slice(0, 6).join(' | ')); }
finally { await browser.close(); }
ok(problems.length === 0, 'no page or console errors', problems.slice(0, 5).join(' / '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
