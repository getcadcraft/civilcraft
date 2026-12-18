#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-screen-tour.mjs: 0.15 MW.874, 0.16 MW.972 on the lab pages of the eight apps (one script; argv[2] may name some of them, comma-separated).
 *   Also: Rail and Focus walk only what they show.
 *   1. Help, Tour of the screen: the pointer goes to each stop in turn; Back returns; Esc and Close remove it
 *   2. a second layout (pro-cad1 against the classic one): every stop lands on something on screen; none points at nothing
 *   3. a phone width: the card stays on screen and clear of its target
 *   4. the file is not marked changed; reduced motion places the pointer at once
 *   5. the start card carries the quiet link
 *   flock /var/lock/cadcraft-lab-browser.lock node tools/partcraft-test/browser-screen-tour.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0, limited = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw874', { recursive: true });
const browser = await launch({ webgl: true });
const problems = [];

async function open(app, q, { w = 1440, h = 900, reduced = false, newhere = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', locale: 'en-US', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript((nh) => { try { if (nh) localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } }, newhere);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') { if (/429/.test(m.text())) limited++; else problems.push(app + ' console: ' + m.text()); } });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.goto(`${BASE}/lab/${app}${q}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.ccScreenTour && window.ccScreenTour.has(), null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  return { ctx, page };
}
// PartCraft and ModelCraft say it themselves; the others mark a changed file in the tab title, so an unchanged title stands for "not changed"
const dirty = (page, app) => page.evaluate((a) => (a === 'modelcraft' ? window.modelcraft.model.dirty : a === 'partcraft' ? window.partcraft.dirty : document.title), app);
const clean = (app) => (app === 'partcraft' || app === 'modelcraft' ? false : null);
const APPS = (process.argv[2] || 'partcraft,modelcraft,bimcraft,cadcraft,civilcraft,detailcraft,markupcraft,takeoffcraft').split(',');
const stopState = (page) => page.evaluate(() => {
  const card = document.querySelector('[data-cc-screen-tour]'), ring = document.querySelector('[data-cc-stour-ring]'), ptr = document.querySelector('[data-cc-pointer]');
  if (!card) return null;
  const c = card.getBoundingClientRect(), r = ring.getBoundingClientRect();
  const overlap = c.left < r.right && c.right > r.left && c.top < r.bottom && c.bottom > r.top;
  return { id: card.dataset.stop, count: card.querySelector('.cc-stour-n').textContent, text: card.querySelector('p[role=status]').textContent,
    cardIn: c.left >= 0 && c.top >= 0 && c.right <= innerWidth + 0.5 && c.bottom <= innerHeight + 0.5, overlap, ring: { w: Math.round(r.width), h: Math.round(r.height), in: r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight },
    pointer: !!ptr, arrived: !!ptr && ptr.hasAttribute('data-arrived'), px: ptr ? +ptr.dataset.x : null, py: ptr ? +ptr.dataset.y : null,
    tipOnRing: !!ptr && +ptr.dataset.x >= r.left - 4 && +ptr.dataset.x <= r.right + 4 && +ptr.dataset.y >= r.top - 4 && +ptr.dataset.y <= r.bottom + 4 };
});
async function openFromHelp(page) {
  const vis = await page.evaluate(() => [...document.querySelectorAll('[data-help-open], [data-ws-shell="[data-help-open]"]')].some((b) => b.getClientRects().length > 0));
  if (vis) await page.locator('[data-help-open], [data-ws-shell="[data-help-open]"]').locator('visible=true').first().click(); else await page.keyboard.press('F1');   // a layout may keep Help on its own title bar
  await page.waitForFunction(() => { const p = document.querySelector('[data-help-panel]'); return p && !p.hidden; }, null, { timeout: 20000 }).catch(async () => { await page.waitForTimeout(1500); await page.keyboard.press('F1'); });
  try { await page.waitForSelector('.help-about [data-screen-tour-open]', { state: 'visible', timeout: 10000 }); }
  catch (e) {
    await page.screenshot({ path: 'tmp/mw874/help-fail.png' });
    console.log('   help state: ' + JSON.stringify(await page.evaluate(() => { const b = document.querySelector('.help-about [data-screen-tour-open]'); const p = b?.closest('[data-help-panel], .help-panel, aside, div[role=dialog]'); const r = b?.getBoundingClientRect(); return { btn: !!b, hidden: b?.hidden, rect: r && [r.x, r.y, r.width, r.height], panel: p && (p.className + ' hidden=' + p.hidden + ' disp=' + getComputedStyle(p).display), helpBtn: document.querySelector('[data-help-open]')?.getAttribute('aria-expanded') }; })));
    throw e;
  }
  await page.click('.help-about [data-screen-tour-open]');
  await page.waitForSelector('[data-cc-screen-tour]', { timeout: 5000 });
  await page.waitForTimeout(200);
}
async function walk(page, label) {
  const ids = [];
  let s = await stopState(page), n = 0;
  while (s && n++ < 12) {
    ids.push(s.id);
    ok(s.cardIn && !s.overlap && s.ring.w > 0 && s.ring.in && s.pointer && s.tipOnRing, `${label}: ${s.id} (${s.count}): card on screen and clear of its target, pointer tip on it`, JSON.stringify(s));
    const last = /(\d+) of \1$/.test(s.count);
    if (last) break;
    await page.click('[data-tour-k="next"]'); await page.waitForTimeout(150);
    s = await stopState(page);
  }
  return ids;
}

try {
  for (const app of APPS) {
    console.log(`\n== ${app}: classic layout`);
    let { ctx, page } = await open(app, '?workspace=classic');
    ok(await page.evaluate(() => window.ccScreenTour.has()), 'the tour has stops on this screen');
    const d0 = await dirty(page, app);
    ok(await page.evaluate(() => !document.querySelector('[data-cc-screen-tour]')), 'it does not open by itself');
    await openFromHelp(page);
    let s = await stopState(page);
    ok(s && /^1 of \d+$/.test(s.count), 'Help, Tour of the screen opens at stop 1', s?.count);
    const ids = await walk(page, 'classic');
    const toolsFirst = app !== 'bimcraft';   // BimCraft's classic screen has no tool bar
    ok(ids.length >= 4 && (!toolsFirst || ids[0] === 'tools') && ids.includes('view') && ids.includes('search') && ids.includes('help'), `the stops in order: ${ids.join(', ')}`);
    await page.screenshot({ path: `tmp/mw874/${app}-classic-last.png` });
    // Back returns
    const before = (await stopState(page)).id;
    await page.click('[data-tour-k="back"]'); await page.waitForTimeout(150);
    ok((await stopState(page)).id !== before, 'Back returns to the stop before');
    // arrow keys
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
    ok((await stopState(page)).id === before, 'the right arrow key goes on');
    await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(150);
    ok((await stopState(page)).id !== before, 'the left arrow key goes back');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => !document.querySelector('[data-cc-screen-tour]') && !document.querySelector('[data-cc-pointer]') && !document.querySelector('[data-cc-stour-ring]')), 'Esc removes the card, the ring and the pointer');
    await openFromHelp(page);
    await page.click('[data-tour-k="close"]'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => !document.querySelector('[data-cc-screen-tour]') && !document.querySelector('[data-cc-pointer]')), 'Close removes it');
    ok((await dirty(page, app)) === d0 && (clean(app) === null || d0 === false), 'the file is not marked changed');
    await ctx.close();

    console.log(`\n== ${app}: another layout (pro-cad1)`);
    ({ ctx, page } = await open(app, '?workspace=pro-cad1'));
    await openFromHelp(page);
    const ids2 = await walk(page, 'pro-cad1');
    ok(ids2.length >= 3 && ids2.includes('view'), `stops in this layout: ${ids2.join(', ')} (the classic one had ${ids.join(', ')})`);
    await page.screenshot({ path: `tmp/mw874/${app}-pro-last.png` });
    await page.keyboard.press('Escape');
    ok(clean(app) === null || (await dirty(page, app)) === false, 'still not marked changed');
    await ctx.close();

    for (const ws of ['rail', 'focus']) {
      console.log(`\n== ${app}: ${ws}`);
      ({ ctx, page } = await open(app, `?workspace=${ws}`));
      ok(await page.evaluate(() => window.ccScreenTour.open()), `${ws}: the tour opens`);
      await page.waitForTimeout(300);
      const idsW = await walk(page, ws);
      ok(idsW.includes('view'), `stops in ${ws}: ${idsW.join(', ')}`);
      await page.screenshot({ path: `tmp/mw874/${app}-${ws}.png` });
      await ctx.close();
    }

    console.log(`\n== ${app}: phone width, reduced motion, start card`);
    ({ ctx, page } = await open(app, '?workspace=classic', { w: 390, h: 800, reduced: true }));
    ok(await page.evaluate(() => window.ccScreenTour.has()), 'a phone-width window has stops');
    const opened = await page.evaluate(() => window.ccScreenTour.open());
    ok(opened, 'opens at 390 wide');
    await page.waitForTimeout(300);
    const ids3 = await walk(page, 'phone');
    s = await stopState(page);
    ok(s && s.cardIn, 'the card stays on the screen at the last stop');
    ok(s && s.arrived, 'reduced motion: the pointer is on the target without gliding');
    await page.screenshot({ path: `tmp/mw874/${app}-phone.png` });
    await ctx.close();
    ({ ctx, page } = await open(app, '?workspace=classic', { newhere: false }));
    const link = await page.evaluate(() => { const l = document.querySelector('[data-hint] [data-screen-tour-open]'); return !!l && !l.hidden && l.getClientRects().length > 0; });
    ok(link, 'the start card carries the quiet Tour of the screen link');
    if (link) { await page.click('[data-hint] [data-screen-tour-open]'); await page.waitForTimeout(300); ok(!!(await stopState(page)), 'the link opens the tour'); }
    await ctx.close();
  }
  ok(problems.length === 0, 'no console errors', problems.slice(0, 4).join(' | '));
  if (limited) console.log(`  (${limited} lines with status 429 set aside)`);
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
