#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.617: the Room loads schedule in the real /lab/bimcraft page on the showcase house: work out the loads, open Room loads, type a room's heating temperature
 * (the heat loss next to it follows, the box is no longer grayed), paste a block of cells (one undo step), clear a box, the values are in the saved IFC.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-room-loads617.mjs   (as root) */
import fs from 'node:fs';
import { start, ROOT } from './mw-bim-harness.mjs';
import path from 'node:path';
const T = await start('mwbim617', 'mw617');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-rl-table] tbody tr[data-msched-row]')].map((tr) => ({
  name: tr.cells[0].textContent, own: [...tr.querySelectorAll('[data-rl-in]')].filter((b) => !b.classList.contains('is-project')).map((b) => b.dataset.rlIn + '=' + b.value), ti: tr.querySelector('[data-rl-in="ti"]').value || tr.querySelector('[data-rl-in="ti"]').placeholder, heat: tr.cells[tr.cells.length - 2].textContent, cool: tr.cells[tr.cells.length - 1].textContent })));
try {
  await T.load(fs.readFileSync(path.join(ROOT, 'fixtures/showcase/bimcraft-house.ifc')), 'house.ifc');
  await page.click('[data-rtab="daylight"]');
  await page.click('[data-day-run]');
  await page.waitForSelector('[data-energy]');
  await page.evaluate(() => { document.querySelector('[data-energy]').open = true; });
  await page.click('[data-energy-run]');
  await page.waitForSelector('[data-energy-row]');
  const n = await page.$$eval('[data-energy-row]', (r) => r.length);
  console.log('   rooms: ' + n);
  ok(n >= 2 && await page.locator('[data-energy-roomloads]').count() === 1, 'the loads are worked out and there is a Room loads button', n);
  await page.click('[data-energy-roomloads]');
  await page.waitForSelector('[data-rl-table]', { timeout: 30000 }).catch(() => {});
  ok(await page.locator('[data-rl-table]').count() === 1, 'the Room loads schedule opens in the Schedules panel');
  let r0 = await rows();
  ok(r0.length === n && r0.every((r) => r.own.length === 0), 'a row per room, none has an own value: all six boxes show the project\'s, grayed', r0.map((r) => r.own));
  ok(await page.locator('[data-rl-in]').count() === n * 6, 'six input boxes in each row', await page.locator('[data-rl-in]').count());
  await shot('01-room-loads');
  console.log('== 1. type a room\'s heating temperature');
  const box = page.locator('[data-rl-in="ti"]').first();
  await box.fill('24'); await box.press('Tab'); await T.settled?.().catch(() => {}); await page.waitForTimeout(900);
  const r1 = await rows();
  console.log('   ' + JSON.stringify(r1[0]) + ' ' + await status());
  ok(r1[0].own.includes('ti=24') && Number(r1[0].heat) > Number(r0[0].heat), 'the box is no longer grayed and the heat loss next to it went up (' + r0[0].heat + ' to ' + r1[0].heat + ' W)', r1[0]);
  ok(r1.slice(1).every((r, i) => r.heat === r0[i + 1].heat), 'the other rooms did not change');
  ok(/saved/i.test(await status()), 'the status line says it was saved', await status());
  console.log('== 2. paste a block of cells, one undo step');
  const steps = () => page.evaluate(() => window.bimcraftLive.editor.changes.length);
  const s0 = await steps();
  await page.evaluate(() => {
    const b = document.querySelectorAll('[data-rl-in="ach"]')[0], dt = new DataTransfer();
    dt.setData('text/plain', '1\t12\n2\t14');
    b.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(1200);
  const r2 = await rows();
  console.log('   ' + JSON.stringify(r2.slice(0, 2).map((r) => r.own)));
  ok(r2[0].own.includes('ach=1') && r2[0].own.some((x) => /^perPerson=12/.test(x)), 'the first row took the pasted values', r2[0].own);
  const got = r2.slice(0, 2).map((r) => r.own.join());
  ok(/ach=1/.test(got[0]) && /ach=2/.test(got[1]), 'the block went down: air changes 1 and 2', got);
  ok(await steps() === s0 + 1, 'the paste is ONE undo step', [s0, await steps()]);
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(1200);
  const r3 = await rows();
  ok(r3[0].own.join() === 'ti=24' && r3[1].own.length === 0, 'one Undo takes the whole paste back, the typed 24 stays', r3.slice(0, 2).map((r) => r.own));
  console.log('== 3. a blank box goes back to the project\'s value; the values are in the file');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  const txt = Buffer.from(bytes).toString('latin1');
  ok(/CadCraft_RoomLoads/.test(txt) && /HeatingTemperature/.test(txt), 'the saved IFC has the room\'s CadCraft_RoomLoads set');
  await page.locator('[data-rl-in="ti"]').first().fill(''); await page.locator('[data-rl-in="ti"]').first().press('Tab'); await page.waitForTimeout(900);
  const r4 = await rows();
  ok(r4[0].own.length === 0 && r4[0].heat === r0[0].heat, 'blank: back to the project\'s value and the first heat loss', r4[0]);
  console.log('== 4. a value out of range is refused');
  const b2 = page.locator('[data-rl-in="ti"]').first();
  await b2.fill('80'); await b2.press('Tab'); await page.waitForTimeout(700);
  ok(/outside what a room input can be|35/.test(await status()) || (await rows())[0].own.length === 0, 'the status line says why, nothing changed', await status());
  console.log('== 5. U-values pasted into the Envelope schedule: one undo step');
  await page.evaluate(() => document.querySelector('[data-energy-envelope]').click());
  await page.waitForSelector('[data-env-table]', { timeout: 30000 }).catch(() => {});
  ok(await page.locator('[data-env-u]').count() >= 2, 'the Envelope schedule has typed U cells');
  const uVals = () => page.evaluate(() => [...document.querySelectorAll('[data-env-u]')].slice(0, 3).map((b) => b.value));
  const u0 = await uVals(), s1 = await steps();
  await page.evaluate(() => {
    const b = document.querySelectorAll('[data-env-u]')[0], dt = new DataTransfer();
    dt.setData('text/plain', '2.5\n3.5');
    b.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(1200);
  const u1 = await uVals();
  console.log('   U before ' + JSON.stringify(u0) + ' after ' + JSON.stringify(u1) + ' ' + await status());
  ok(u1[0] === '2.5' && u1[1] === '3.5', 'two U-values went into the first two rows', u1);
  ok(await steps() === s1 + 1, 'the paste is ONE undo step', [s1, await steps()]);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(1200);
  const u2 = await uVals();
  ok(u2[0] === u0[0] && u2[1] === u0[1], 'one Undo takes both back', u2);
  await shot('02-after');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
