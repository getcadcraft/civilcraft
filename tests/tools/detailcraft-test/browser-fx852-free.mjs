#!/usr/bin/env node
// lane: browser
// time-limit: 240
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx852-free.mjs — FX.852 (suggestion 2406), free placing of single bolts and single welds, in the real /lab/detailcraft page:
 * the two tools in Place > More and the PRO-cad1 ribbon, a bolt by a click in the plan view and by typed coordinates, the flip, the size
 * fields, one bolt removed and undone, a spot weld by a click on a plate and refused off one, welds by typed coordinates, the lists, the
 * bolt count in the status bar, the IFC download carrying the bolts, and the save / reopen round trip.
 *   flock /var/www/CADCRAFT/getcadcraft.com/tmp/pf11-browser.lock nice -n 10 node tools/detailcraft-test/browser-fx852-free.mjs [--out <shots>]
 * Prints "N passed, M failed".
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', path.join(REPO, 'tmp/shots/detailcraft-fx852-free'));
fs.mkdirSync(OUT, { recursive: true });
const DL = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-fx852free-'));

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; try { if (!localStorage.getItem('cc-newhere')) localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
const problems = [], throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); else if (r.status() >= 400) problems.push(r.status() + ' ' + r.url()); });
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => { problems.push('native dialog: ' + d.message()); d.dismiss(); });

const dc = (fn, a) => page.evaluate(fn, a);
const settle = () => page.waitForTimeout(250);
const status = () => page.textContent('[data-status]');
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const state = () => dc(() => JSON.parse(JSON.stringify(window.detailcraft.model.state)));
async function act(a) {
  const b = page.locator('.dc-tools [data-act="' + a + '"]').first();
  if (!(await b.isVisible())) await page.locator('.dc-tools details:has([data-act="' + a + '"]) > summary').click();
  await b.click();
}
async function clickModel(p) {
  const s = await dc((pt) => window.detailcraft.nodeScreen(pt), p);
  const box = await page.locator('[data-canvas]').boundingBox();
  await page.mouse.move(box.x + s.x, box.y + s.y);
  await settle();
  await page.mouse.click(box.x + s.x, box.y + s.y);
  await settle();
}
const near = (a, b, e = 0.01) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e);

try {
  await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 60000 });
  ok(page.url().includes('/lab/detailcraft'), 'lab page opens with the 3D view');

  // a plate to weld on: typed trapezoid, 1000 x 200, 12 mm, in the level plane
  await act('tool:shape');
  await page.fill('#dc-shape-type', '0, 0; @1000, 0; @0, 200; @-1000, -100');
  await page.click('[data-shape-type] button[type="submit"]');
  await page.click('[data-shape-finish]');
  const plate = await dc(() => window.detailcraft.built.parts.find((p) => p.type === 'plate')?.id);
  ok(!!plate, 'a plate is in the model to weld on');

  // ---- the bolt tool ----
  await act('tool:bolt');
  ok(await dc(() => window.detailcraft.tool === 'bolt'), 'Place > More > Single bolt starts the tool');
  ok((await page.textContent('[data-props-h]')) === 'Place a single bolt', 'its panel is headed Place a single bolt');
  await page.fill('#dc-free-d', '16');
  await page.press('#dc-free-d', 'Tab');
  await page.fill('#dc-free-length', '50');
  await page.press('#dc-free-length', 'Tab');
  await clickModel([500, 100, 0]);
  let s = await state();
  ok((s.bolts || []).length === 1, 'a click puts one loose bolt in the model', String((s.bolts || []).length));
  const b1 = (s.bolts || [])[0] || {};
  ok(b1.d === 16 && b1.length === 50 && b1.grade === '8.8' && b1.kind === 'BOLT', 'it has the size from the panel: M16 x 50, 8.8', JSON.stringify(b1));
  ok(near(b1.head || [], [500, 100, 0], 20) && near(b1.axis || [], [0, 0, 1]), 'head at the clicked point, axis along the plane normal', JSON.stringify(b1));
  ok((await status()).includes('M16 x 50'), 'the status line says what was placed');
  ok(await dc(() => window.detailcraft.built.bolts.some((b) => b.loose)), 'the build has it (3D view, bolt list, IFC)');
  ok((await page.locator('[data-free-bolts] li').count()) === 1, 'the panel lists it');
  await shot('01-one-bolt');

  // flip, then a second click goes the other way
  await page.check('#dc-free-flip');
  await clickModel([800, 100, 0]);
  s = await state();
  ok((s.bolts || []).length === 2 && near(s.bolts[1].axis, [0, 0, -1]), 'Point the other way reverses the axis', JSON.stringify(s.bolts?.[1]));
  await page.uncheck('#dc-free-flip');

  // typed coordinates: a point, and a point with a direction
  await page.fill('#dc-free-type', '300, 50, 0; 700, 150, 0, 1, 0, 0');
  await page.click('[data-free-type] button[type="submit"]');
  s = await state();
  ok(s.bolts.length === 4 && near(s.bolts[2].head, [300, 50, 0]) && near(s.bolts[2].axis, [0, 0, 1]) && near(s.bolts[3].axis, [1, 0, 0]), 'typed points and a typed direction place two more bolts', JSON.stringify(s.bolts.slice(2)));
  await page.fill('#dc-free-type', '1, 2');
  await page.click('[data-free-type] button[type="submit"]');
  ok((await state()).bolts.length === 4 && (await status()).startsWith('Not a point'), 'a bad line places nothing and says why', await status());

  // one bolt removed from the list, then undone
  await page.locator('[data-free-remove]').first().click();
  ok((await state()).bolts.length === 3, 'the x beside a bolt removes that bolt');
  await dc(() => window.detailcraft.model.undo());
  await settle();
  ok((await state()).bolts.length === 4, 'undo brings it back');
  await dc(() => window.detailcraft.model.undo());
  await settle();
  ok((await state()).bolts.length === 2, 'the next undo takes the two typed bolts away together (one step per typed batch)', String((await state()).bolts.length));
  await dc(() => window.detailcraft.model.redo());
  await settle();
  ok((await state()).bolts.length === 4, 'redo puts them back', String((await state()).bolts.length));
  await page.locator('[data-free-remove]').first().click();   // three bolts stay for the checks below

  // ---- the weld tool ----
  await act('tool:weld');
  ok(await dc(() => window.detailcraft.tool === 'weld') && (await page.textContent('[data-props-h]')) === 'Place a single weld', 'Place > More > Single weld starts the tool');
  await clickModel([500, 100, 0]);
  s = await state();
  ok((s.spotWelds || []).length === 1 && s.spotWelds[0].on === plate, 'a click on the plate puts a spot weld on it', JSON.stringify(s.spotWelds));
  ok(Math.abs(Math.abs(s.spotWelds[0].p[2]) - 6) < 0.01, 'the weld sits on the plate face (6 mm from its middle)', String(s.spotWelds[0].p));
  await clickModel([5000, 5000, 0]);
  ok((await state()).spotWelds.length === 1 && (await status()).startsWith('No plate within'), 'a click away from every plate welds nothing and says so', await status());
  await clickModel([500, 100, 0]);
  ok((await state()).spotWelds.length === 1 && (await status()).includes('already there'), 'the same place twice is refused', await status());
  await page.fill('#dc-free-type', '250, 40, 0; 750, 120, 0');
  await page.click('[data-free-type] button[type="submit"]');
  s = await state();
  ok(s.spotWelds.length === 3, 'typed coordinates add two more spot welds', String(s.spotWelds.length));
  ok((await page.locator('[data-free-welds] li').count()) === 3, 'the panel lists the three welds');
  await shot('02-welds');
  ok(await dc(() => window.detailcraft.view.spotWelds.length === 3), 'the 3D view marks them');

  // ---- the ribbon a person sees (PRO-cad1) ----
  const pro = await ctx.newPage();
  pro.on('pageerror', (e) => problems.push('pageerror(pro): ' + e.message));
  await pro.goto(BASE + '/lab/detailcraft?workspace=pro-cad1', { waitUntil: 'load' });
  await pro.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 60000 });
  await pro.waitForTimeout(1500);
  const names = await pro.evaluate(() => [...document.querySelectorAll('button, [role="button"]')].filter((b) => b.offsetParent).map((b) => (b.textContent || '').trim()));
  ok(names.includes('Single bolt') && names.includes('Single weld'), 'the PRO-cad1 ribbon has Single bolt and Single weld', names.filter((x) => /single|plate by|tapered/i.test(x)).join(' | '));
  await pro.getByRole('button', { name: 'Single bolt' }).filter({ visible: true }).first().click();
  await pro.waitForTimeout(600);
  ok(await pro.evaluate(() => window.detailcraft.tool === 'bolt'), 'the ribbon button starts the bolt tool');
  await pro.close();

  // ---- the IFC download carries the bolts ----
  await dc(() => window.detailcraft.setTool('select'));
  const [d] = await Promise.all([page.waitForEvent('download'), act('ifc').then(async () => { const b = page.locator('dialog[open] button[data-key="IFC4"]'); await b.waitFor({ timeout: 5000 }).catch(() => {}); if (await b.count()) await b.click(); })]);
  const f = path.join(DL, d.suggestedFilename());
  await d.saveAs(f);
  const ifc = fs.readFileSync(f, 'utf8');
  ok((ifc.match(/IFCMECHANICALFASTENER\(/gi) || []).length >= 3, 'the IFC file carries the placed bolts', String((ifc.match(/IFCMECHANICALFASTENER\(/gi) || []).length));

  // ---- save and reopen keeps them ----
  const saved = await dc(() => window.detailcraft.model.toJSON());
  const back = await dc(async (txt) => { const { readModel } = await import('/assets/apps/detailcraft/dev/model.js'); const r = readModel(txt); const m = r.model || r; const st = m.state || m; return { bolts: (st.bolts || []).length, spots: (st.spotWelds || []).length }; }, saved).catch((e) => ({ error: String(e) }));
  ok(back && back.bolts === 3 && back.spots === 3, 'the model file reads back with its bolts and welds', JSON.stringify(back));
} catch (err) {
  fail++;
  console.log('  FAIL ' + (err.stack || err.message));
  await shot('error').catch(() => {});
} finally {
  if (throttled.size) console.log('  (429 from: ' + [...throttled].join(' ') + ')');
  ok(problems.length === 0, 'no console errors, no native dialogs', problems.slice(0, 6).join(' | '));
  await browser.close();
  fs.rmSync(DL, { recursive: true, force: true });
}
console.log('\n' + pass + ' passed, ' + fail + ' failed (screenshots in ' + OUT + ')');
process.exit(fail ? 1 : 0);
