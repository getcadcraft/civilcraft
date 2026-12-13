#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
/**
 * browser-bim-fx1111.mjs — FX.1111 in the real lab page: Daylight > Calculate on the ellipse tower (145 rooms, 262 windows). Reports the seconds the
 * button takes (the status line "Daylight worked out for 145 rooms") and fails past 60 s (it took 30 s before the change on this machine, with the
 * page drawn by software; the owner's report was 1 to 2 minutes on a slower one). The numbers on the page must be the same rooms and windows.
 *   node tools/bimcraft-test/browser-bim-fx1111.mjs [--shots dir]        run as root
 */
import path from 'node:path';
import { openLab, REPO } from './bk-page.mjs';
const L = await openLab({ tag: 'bimfx1111', units: 'mm', viewport: { width: 1600, height: 1000 } });
const { page } = L;
try {
  await page.setInputFiles('[data-file]', path.join(REPO, 'fixtures/showcase/bimcraft-civic-ellipse-tower.ifc'));
  await L.waitStatus(/^Opened /, 240000);
  await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
  await page.click('[data-rtab="daylight"]'); await page.waitForSelector('[data-rpane="daylight"]:not([hidden])');
  const t0 = Date.now();
  await page.click('[data-day-run]');
  await L.waitStatus(/^Daylight worked out for \d+ rooms?/, 400000);
  const s = (Date.now() - t0) / 1000;
  const txt = await page.textContent('[data-status]');
  console.log('   Calculate took ' + s.toFixed(1) + ' s: ' + txt.trim());
  L.ok(/for 145 rooms?/.test(txt) && /262 windows/.test(txt), 'it worked out 145 rooms and 262 windows', txt);
  L.ok(s < 60, 'and took under 60 s with the page drawn by software', s.toFixed(1) + ' s');
  const rows = await page.$$eval('[data-day-row]', (r) => r.length);
  L.ok(rows === 145, 'the table lists 145 rooms', rows);
  await L.shot('fx1111');
} catch (e) { L.ok(false, 'the run stopped: ' + e.message); }
const rc = L.done();
await L.close();
process.exit(rc);
