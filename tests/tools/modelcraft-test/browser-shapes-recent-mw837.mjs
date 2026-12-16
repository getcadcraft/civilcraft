#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-shapes-recent-mw837.mjs: MW.837, the Recently used tab of the Shapes shelf at /lab/modelcraft: empty note; box, 7-point star and
 * letter Q in order with the pictures of their own tabs; sizes come back; a kept shape is renamed and deleted; 12 are kept over a reload;
 * Clear; a broken store value.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw837 --lab --timeout 900 -- tools/modelcraft-test/browser-shapes-recent-mw837.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const problems = [];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
fs.mkdirSync('tmp', { recursive: true });
const shot = (n) => page.screenshot({ path: 'tmp/' + n + '.png' });
const ev = (fn, arg) => page.evaluate(fn, arg);
const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));

async function open() {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await ev(() => { window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; window.modelcraft.tools.set('shapes'); });
  await page.waitForSelector('[data-sh-panel]');
}
const tab = (g) => page.click(`[data-sh-group="${g}"]`);
const picks = () => page.$$eval('[data-sh-tiles] [data-sh-pick]', (l) => l.map((b) => b.dataset.shPick));
const labels = () => page.$$eval('[data-sh-tiles] [data-sh-pick] span', (l) => l.map((b) => b.textContent));
const stored = () => ev(() => localStorage.getItem('cc-mc-recent-shapes'));
const front = async (key) => page.waitForFunction((k) => { const l = JSON.parse(localStorage.getItem('cc-mc-recent-shapes') || '[]'); return l[0] && l[0].kind + ':' + l[0].id === k; }, key);
const placed = () => ev(() => window.modelcraft.model.context([]).def.insts.size);
const tile = (key) => page.click(`[data-sh-tiles] [data-sh-pick="${key}"]`);
const clickView = async (fx, fy) => { const b = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }); await page.mouse.click(b.x + b.w * fx, b.y + b.h * fy); await frame(); };
const insert = () => page.click('[data-sh-insert]');
const pic = (key) => ev((k) => document.querySelector(`[data-sh-tiles] [data-sh-pick="${k}"] canvas`).toDataURL(), key);

try {
  await open();
  await ev(() => { localStorage.removeItem('cc-mc-recent-shapes'); localStorage.removeItem('cc-mc-my-shapes'); });
  console.log('machine: ' + await machine(page));

  // 1: empty
  const groups = await page.$$eval('[data-sh-group]', (l) => l.map((b) => b.dataset.shGroup));
  ok(groups.join() === 'basic,flat,signs,building,recent,letters,starters,mine', 'the tab is first after the shape groups', groups.join());
  await tab('recent');
  const note = await page.textContent('[data-sh-tiles] [data-sh-empty]').catch(() => '');
  ok(/Nothing has been placed yet/.test(note), '1: the empty tab says in words that nothing was placed', note);
  ok(await page.isVisible('[data-sh-recent-clear]') && await page.isDisabled('[data-sh-recent-clear]'), 'Clear is there and off while empty');
  await shot('mw837-1-empty');

  // 2: box, 7-point star, letter Q
  await tab('basic'); await tile('shape:box'); await clickView(0.4, 0.65); await front('shape:box');
  const boxPic = await pic('shape:box');
  await tab('flat'); await tile('shape:star');
  await page.fill('[data-sh-size="points"]', '7'); await page.press('[data-sh-size="points"]', 'Enter');
  await clickView(0.55, 0.65); await front('shape:star');
  const starPic = await pic('shape:star');
  await tab('letters'); await tile('letter:Q'); const qPic = await pic('letter:Q'); await clickView(0.68, 0.65); await front('letter:Q');
  await tab('recent');
  ok((await picks()).join() === 'letter:Q,shape:star,shape:box', '2: Q, star, box in that order', (await picks()).join());
  ok(await pic('shape:box') === boxPic && await pic('shape:star') === starPic, '2: box and star have the pictures of their own tabs');
  ok(await pic('letter:Q') === qPic, '2: the letter has the picture of its own tab');
  await shot('mw837-2-three');

  // 3: the star's points come back
  await tab('flat'); await tile('shape:star'); await page.fill('[data-sh-size="points"]', '9'); await page.press('[data-sh-size="points"]', 'Enter');
  await tab('recent'); await tile('shape:star');
  ok(await page.inputValue('[data-sh-size="points"]') === '7', '3: the points box says 7', await page.inputValue('[data-sh-size="points"]'));
  const n3 = await placed();
  await insert(); await front('shape:star'); await frame();
  ok(await placed() === n3 + 1, '3: it was placed');
  ok((await picks()).join() === 'shape:star,letter:Q,shape:box', '3: the star moved to the front and is listed once', (await picks()).join());
  // a size typed for the shape just placed is what is remembered
  await page.fill('[data-sh-size="points"]', '11'); await page.press('[data-sh-size="points"]', 'Enter'); await frame();
  ok(JSON.parse(await stored())[0].sizes.points === 11, 'a size changed on the shape just placed is remembered', await stored());

  // drag from the shelf
  await tab('basic');
  const n4 = await placed();
  await page.dragAndDrop('[data-sh-tiles] [data-sh-pick="shape:cone"]', '.mc-over, canvas[data-over], #mc-over', { targetPosition: { x: 900, y: 600 } }).catch(async () => {
    await ev(() => { const dt = new DataTransfer(), b = document.querySelector('[data-sh-pick="shape:cone"]'), o = window.modelcraft.ui.over, r = o.getBoundingClientRect(); b.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true })); o.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width * 0.7, clientY: r.top + r.height * 0.7 })); });
  });
  await front('shape:cone');
  ok(await placed() === n4 + 1, 'a drag from the shelf is noted too');
  // search: nothing twice
  await page.fill('[data-sh-search]', 'star');
  const found = await picks();
  ok(found.length > 0 && new Set(found).size === found.length, '6: search lists nothing twice', found.join());
  await page.fill('[data-sh-search]', '');

  // 4: a kept shape
  await ev(() => { const mc = window.modelcraft, id = [...mc.model.context([]).def.insts.keys()][0]; mc.host.setSel([{ t: 'i', id }]); });
  await tab('mine'); await page.fill('[data-sh-keep-name]', 'My foot'); await page.click('[data-sh-keep-btn]');
  await page.waitForSelector('[data-sh-pick^="mine:"]');
  await insert(); await front('mine:s1');
  await tab('recent');
  ok((await picks())[0] === 'mine:s1' && (await labels())[0] === 'My foot', '4: the kept shape is first under its name', (await labels()).join());
  await shot('mw837-4-mine');
  await page.click('[data-sh-tiles] [data-sh-mine-rename="s1"]');
  const dlg = page.locator('dialog[open] input, [role="dialog"] input, .modal.show input').first();
  await dlg.fill('My leg'); await dlg.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-sh-tiles] [data-sh-pick="mine:s1"] span')?.textContent === 'My leg');
  ok((await labels())[0] === 'My leg', '4: renamed, the tab shows the new name');
  await page.click('[data-sh-tiles] [data-sh-mine-delete="s1"]'); await frame();
  ok(!(await picks()).includes('mine:s1') && !(await stored()).includes('"mine"'), '4: deleted, gone from the tab and the store', await stored());

  // a starter model
  await tab('starters'); await tile('starter:pot'); await insert(); await front('starter:pot');

  // 5: 14 different things
  await ev(() => localStorage.removeItem('cc-mc-recent-shapes'));
  await tab('basic');
  const basic = (await picks()).slice(0, 14);
  ok(basic.length === 14, '14 different basic solids to place', String(basic.length));
  for (const k of basic) { await tile(k); await insert(); await front(k); }
  await tab('recent');
  const twelve = await picks();
  ok(twelve.length === 12 && twelve.join() === basic.slice(2).reverse().join(), '5: 12 are listed, newest first', twelve.join());
  await shot('mw837-5-twelve');
  await open(); await tab('recent');
  ok((await picks()).join() === twelve.join(), '5: the same 12 after a reload', (await picks()).join());
  await page.click('[data-sh-recent-clear]'); await frame();
  ok((await picks()).length === 0 && await stored() === null && await page.isVisible('[data-sh-tiles] [data-sh-empty]'), '5: Clear empties the tab and the store', String(await stored()));

  // 6: broken text
  await ev(() => localStorage.setItem('cc-mc-recent-shapes', '{not json ['));
  const before = problems.length;
  await open(); await tab('recent');
  ok((await picks()).length === 0 && await page.isVisible('[data-sh-tiles] [data-sh-empty]'), '6: a broken value reads as an empty tab');
  ok(problems.length === before, '6: no console error', problems.slice(before).join(' | '));
  await tab('basic'); await tile('shape:box'); await insert(); await front('shape:box');
  ok(true, '6: placing afterwards writes the list again');
  await ev(() => { localStorage.removeItem('cc-mc-recent-shapes'); localStorage.removeItem('cc-mc-my-shapes'); });
} catch (e) {
  ok(false, 'the run stopped', e.message.split('\n').slice(0, 4).join(' / '));
  await shot('mw837-stopped').catch(() => {});
}
ok(problems.length === 0, 'no console errors in the whole run', problems.slice(0, 3).join(' | '));
console.log(`browser-shapes-recent-mw837: ${pass} ok, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
