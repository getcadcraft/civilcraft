#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. FX.1184 (s-2817), the double-click: the Project Browser's Room loads entry before the loads were worked out.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 200 node tools/bimcraft-test/browser-room-loads-dbl.mjs   (as root) */
import fs from 'node:fs';
import path from 'node:path';
import { start, ROOT } from './mw-bim-harness.mjs';
const T = await start('mwbim617c', 'fx1184dbl');
const { page, ok, shot } = T;
page.setDefaultTimeout(60000);
const entry = () => page.evaluate(() => { const b = document.querySelector('[data-pb-sched="roomloads"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, vis: r.width > 0 && r.height > 0 }; });
try {
  await T.load(fs.readFileSync(path.join(ROOT, 'fixtures/showcase/bimcraft-house.ifc')), 'house.ifc');
  await page.click('[data-model-toggle]'); await page.waitForTimeout(2500);
  console.log('   pb: ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-pb-sched]')].map((b) => b.dataset.pbSched + ':' + (b.getBoundingClientRect().width > 0)))));
  let e = await entry();
  console.log('   entry ' + JSON.stringify(e));
  ok(!!e, 'the Project Browser lists Room loads');
  if (e && !e.vis) { await page.evaluate(() => { for (const d of document.querySelectorAll('.bc-pb details:not([open])')) d.open = true; }); e = await entry(); }
  ok(e && e.vis, 'the entry is on screen', e);
  await page.evaluate(() => { const b = document.querySelector('[data-pb-sched="roomloads"]'); for (let p = b.parentElement; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true; b.scrollIntoView({ block: 'center' }); });
  await page.locator('[data-pb-sched="roomloads"]').dblclick();
  await page.waitForTimeout(1500);
  const st = await page.evaluate(() => ({ note: document.querySelector('[data-rl-none]')?.textContent || '', go: !!document.querySelector('[data-loads-go]'), kind: document.querySelector('[data-msched-kind]')?.value, table: !!document.querySelector('[data-rl-table]') }));
  console.log('   ' + JSON.stringify(st));
  ok(st.kind === 'roomloads' && st.go && /Work out the heating and cooling loads/.test(st.note), 'double-click opens the Room loads schedule with the note and the Go to Heating and cooling button', st);
  await shot('01-dbl');
  await page.click('[data-loads-go]');
  await page.waitForTimeout(800);
  const f = await page.evaluate(() => ({ open: !!document.querySelector('[data-daylight] [data-energy]')?.open, vis: !!document.querySelector('[data-daylight] [data-energy-run]')?.offsetParent }));
  ok(f.open && f.vis, 'the button opens Daylight with the Heating and cooling fold open and Calculate in reach', f);
  await page.click('[data-daylight] [data-energy-run]');
  await page.waitForSelector('[data-energy-row]');
  await page.evaluate(() => { const b = document.querySelector('[data-pb-sched="roomloads"]'); for (let p = b.parentElement; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true; b.scrollIntoView({ block: 'center' }); });
  await page.locator('[data-pb-sched="roomloads"]').dblclick();
  await page.waitForTimeout(1500);
  ok(await page.locator('[data-rl-table]').count() === 1, 'after Calculate the same double-click shows the table');
  await shot('02-table');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
