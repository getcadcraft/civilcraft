#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.617 (rest) + FX.1184 double-click: in the real /lab/bimcraft page on the showcase house: Fahrenheit boxes with imperial units,
 * the standard Pset_SpaceThermalRequirements in the saved file, the Room loads CSV, rooms of a linked model (read only), the double-click on Room loads.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-room-loads617b.mjs   (as root) */
import fs from 'node:fs';
import path from 'node:path';
import { start, ROOT } from './mw-bim-harness.mjs';
const T = await start('mwbim617b', 'mw617b');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const UNITS = process.env.UNITS || 'ftin';
await page.addInitScript((u) => { try { localStorage.setItem('bimcraft.model.units', u); } catch { /* none */ } }, UNITS);
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-rl-table] tbody tr[data-msched-row]')].map((tr) => ({
  name: tr.cells[0].textContent, link: tr.dataset.rlLink || '', boxes: tr.querySelectorAll('[data-rl-in]').length,
  ti: tr.querySelector('[data-rl-in="ti"]')?.value ?? null, tiPh: tr.querySelector('[data-rl-in="ti"]')?.placeholder ?? null, cells: [...tr.cells].map((c) => c.textContent) })));
try {
  await T.load(fs.readFileSync(path.join(ROOT, 'fixtures/showcase/bimcraft-house.ifc')), 'house.ifc');
  await page.click('[data-rtab="daylight"]');
  await page.waitForSelector('[data-energy]');
  await page.evaluate(() => { document.querySelector('[data-energy]').open = true; });
  await page.click('[data-energy-run]');
  await page.waitForSelector('[data-energy-row]');
  const n = await page.$$eval('[data-energy-row]', (r) => r.length);
  await page.click('[data-energy-roomloads]');
  await page.waitForSelector('[data-rl-table]', { timeout: 30000 });
  console.log('== 1. Fahrenheit boxes (units ' + UNITS + ')');
  const head = await page.evaluate(() => [...document.querySelectorAll('[data-rl-table] thead th')].map((h) => h.textContent));
  const r0 = await rows();
  console.log('   ' + JSON.stringify(head.slice(3, 5)) + ' placeholder ' + r0[0].tiPh);
  ok(/°F/.test(head[3]) && /°F/.test(head[4]) && /°C/.test(head.join('|')) === false && Number(r0[0].tiPh) > 60, 'the two temperature headings say °F and the project\'s 21 °C is shown as ' + r0[0].tiPh, head);
  const mx = await page.evaluate(() => [document.querySelector('[data-rl-in="ti"]').min, document.querySelector('[data-rl-in="ti"]').max]);
  ok(mx.join() === '41,95', 'the box limits are 41 to 95 °F', mx);
  const box = page.locator('[data-rl-in="ti"]').first();
  await box.fill('72'); await box.press('Tab'); await page.waitForTimeout(1000);
  const r1 = await rows();
  ok(r1[0].ti === '72', 'typing 72 °F: the box shows 72', r1[0].ti);
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  const txt = Buffer.from(bytes).toString('latin1');
  ok(/HeatingTemperature/.test(txt) && /IFCREAL\(22\.22\)/.test(txt), 'the file keeps 22.22 °C (72 °F) in CadCraft_RoomLoads');
  ok(/Pset_SpaceThermalRequirements/.test(txt) && /SpaceTemperatureWinterMin/.test(txt) && /IFCTHERMODYNAMICTEMPERATUREMEASURE\(22\.22\)/.test(txt), 'and in the standard Pset_SpaceThermalRequirements (SpaceTemperatureWinterMin)');
  await box.fill('120'); await box.press('Tab'); await page.waitForTimeout(700);
  ok(/outside what a room input can be/.test(await status()) && (await rows())[0].ti === '72', '120 °F is refused with the limits, 72 stays', await status());
  await shot('01-fahrenheit');
  console.log('== 2. CSV of the Room loads schedule');
  const csvBtn = await page.locator('[data-msched-csv]').count();
  ok(csvBtn === 1, 'the schedules panel has its CSV button', csvBtn);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.evaluate(() => document.querySelector('[data-msched-csv]').click())]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  console.log('   ' + dl.suggestedFilename() + ' ' + csv.split('\n')[0].slice(0, 200));
  ok(/room loads/i.test(dl.suggestedFilename()) && /Heating temperature \(°F\)/.test(csv) && /Heat loss \(W\)/.test(csv) && /72/.test(csv) && csv.split('\n').filter((l) => l.trim()).length >= n + 2, 'the CSV is the Room loads schedule: headings in °F, a row per room, the typed 72, a total', csv.split('\n').length);
  console.log('== 3. rooms of a linked model, read only');
  const linkFile = path.join(ROOT, 'fixtures/bimcraft/small-house.ifc'), linkName = 'small-house.ifc';
  await page.evaluate(([text, name]) => {
    window.__linkFile = new File([text], name, { lastModified: 1000 });
    window.showOpenFilePicker = async () => [{ kind: 'file', name, getFile: async () => window.__linkFile }];
  }, [fs.readFileSync(linkFile, 'utf8'), linkName]);
  await page.click('[data-link-add]');
  await page.waitForFunction(() => window.bimcraftLinks?.state.loaded.size === 1, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('[data-energy-roomloads]')?.click());
  await page.waitForTimeout(1500);
  const r2 = await rows();
  console.log('   rows ' + r2.length + ' linked ' + r2.filter((r) => r.link).length + ' ' + JSON.stringify(r2.filter((r) => r.link).slice(0, 2)));
  ok(r2.length > n && r2.slice(0, n).every((r) => !r.link && r.boxes === 6), 'the open model\'s ' + n + ' rooms keep their six boxes', r2.slice(0, n).map((r) => r.boxes));
  const lk = r2.filter((r) => r.link);
  ok(lk.length >= 1 && lk.every((r) => r.boxes === 0 && /small-house/.test(r.name) && r.cells[9] === '-'), 'the linked model\'s rooms are listed with no boxes (read only), named with the link, loads left to it', lk[0]);
  ok(/linked model/.test(await page.evaluate(() => document.querySelector('[data-schedule-note]')?.textContent || '')), 'the note says what the linked rows are');
  await shot('02-linked');
  console.log('== 4. the double-click on Room loads');
  const where = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && /^Room loads$/.test(e.textContent.trim())).map((e) => e.tagName + '.' + (e.className || '') + ' ' + (e.closest('[data-msched-kind]') ? 'in-select' : 'other')));
  console.log('   ' + JSON.stringify(where));
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();
