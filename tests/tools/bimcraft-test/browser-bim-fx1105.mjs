#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
/**
 * browser-bim-fx1105.mjs — FX.1105 in the real lab page: the colored squares of a Sun hours run lie over the room they were worked out for.
 * fixtures/showcase/bimcraft-civic-ellipse-tower.ifc has a large coordination shift (the viewer box runs x -66 to +0.9 m while the file spans -14 to
 * +52 m): the squares were shifted a second time and lay 52 m away (over the wing). Daylight > Calculate, Sun hours > Run on room 124 (the atrium,
 * x 23.1 to 36.9 m, y 17.1 to 30.9 m in the file) and room 102 (x 25.2 to 31.3, y 8.2 to 14.4), then read where the faces are (window.bimcraftSunHoursBox,
 * the viewer's metres: viewer x = x - 51.7838, viewer z = 24.0002 - y, viewer y = z - 2.6 for this file's coordination matrix).
 *   node tools/bimcraft-test/browser-bim-fx1105.mjs [--shots dir]        run as root
 * Before the fix this read x -80 to -67 m and z 18 to 30 m for room 124 (about 52 m and 24 m off); the released build has no window.bimcraftSunHoursBox hook, so it is not run there.
 */
import path from 'node:path';
import { openLab, REPO } from './bk-page.mjs';
const FILE = path.join(REPO, 'fixtures/showcase/bimcraft-civic-ellipse-tower.ifc');
const CX = -51.7838, CZ = 24.0002;
const ROOMS = [{ id: '1546', name: '124 Atrium', x: [23.1, 36.9], y: [17.1, 30.9] }, { id: '5374', name: '102 Cloakroom', x: [25.18, 31.33], y: [8.16, 14.4] }];
const L = await openLab({ tag: 'bimfx1105', units: 'mm', viewport: { width: 1600, height: 1000 }, url: '/lab/bimcraft?space=paper' });
const { page } = L;
const check = (c, m, d = '') => L.ok(c, m, d);
try {
  await page.setInputFiles('[data-file]', FILE);
  await L.waitStatus(/^Opened /, 240000);
  await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
  await page.click('[data-rtab="daylight"]'); await page.waitForSelector('[data-rpane="daylight"]:not([hidden])');
  await page.click('[data-day-run]');
  await L.waitStatus(/^Daylight worked out for \d+ rooms?/, 400000);
  await page.waitForSelector('[data-day-sunhours]');
  if (!(await page.$eval('[data-day-sunhours]', (d) => d.open))) await page.click('[data-day-sunhours] > summary');
  for (const r of ROOMS) {
    await page.selectOption('[data-sh-in="room"]', r.id);
    await page.evaluate(() => { window.bimcraftSunHoursBox = null; });
    await page.click('[data-sh-run]'); await page.waitForSelector('[data-sh-table]', { timeout: 200000 });
    await page.waitForFunction(() => !document.querySelector('[data-sh-stop]'), null, { timeout: 200000 });
    await page.waitForFunction(() => !!window.bimcraftSunHoursBox, null, { timeout: 30000 });
    const b = await page.evaluate(() => window.bimcraftSunHoursBox);
    const want = { x: r.x.map((v) => v + CX), z: [CZ - r.y[1], CZ - r.y[0]] }, tol = 0.35;
    const inside = b.min[0] >= want.x[0] - tol && b.max[0] <= want.x[1] + tol && b.min[2] >= want.z[0] - tol && b.max[2] <= want.z[1] + tol;
    check(inside, r.name + ': the squares lie over the room (viewer x ' + want.x.map((v) => v.toFixed(1)).join(' to ') + ', z ' + want.z.map((v) => v.toFixed(1)).join(' to ') + ')', 'x ' + b.min[0].toFixed(1) + ' to ' + b.max[0].toFixed(1) + ', z ' + b.min[2].toFixed(1) + ' to ' + b.max[2].toFixed(1));
    check(b.min[1] > -4 && b.max[1] < 1, r.name + ': and on its floor (viewer y ' + b.min[1].toFixed(2) + ')');
  }
  await L.shot('fx1105');
} catch (e) { L.ok(false, 'the run stopped: ' + e.message); await L.shot('fx1105-stopped'); }
const rc = L.done();
await L.close();
process.exit(rc);
