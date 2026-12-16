#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-parcel-lots.mjs: lot renumbering, and lots cut along a street frontage with slide and swing lines (Land records), on /lab/civilcraft.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw846 --lab --timeout 900 -- tools/civilcraft-test/browser-parcel-lots.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-parcel-lots');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 700) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  // a 429 is the site's own request limit (several test runs at once), not the page: counted and printed, not a page error
  let limited = 0;
  page.on('console', (m) => { if (m.type() !== 'error') return; if (/status of 429/.test(m.text())) limited++; else problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 350) => page.waitForTimeout(ms);
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  await wait(800);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'lots.civilcraft.json'); },
    JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'lots', units: 'm', seq: 900, points: [['1', -20, -20, 10, 'GRD'], ['2', 560, 260, 11, 'GRD']] }));
  await wait(1000);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
  await E(() => window.civilcraft.command('fit')); await wait(700);
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await wait(100); await page.mouse.click(p.x, p.y); await wait(); };
  const parcels = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.parcels || [])));
  const names = async () => (await parcels()).map((p) => p.name).join();
  const byX = async () => (await parcels()).slice().sort((a, b) => Math.min(...a.pts.map((q) => q.x)) - Math.min(...b.pts.map((q) => q.x))).map((p) => p.name).join();
  const planText = (layer) => E((layer) => window.civilcraft.view.scene().items.filter((i) => i.layer === layer && i.kind === 'text').map((i) => i.text), layer);
  const select = async (s) => { await E((s) => window.civilcraft.select(s), s); await wait(); };
  const undo = async () => { await E(() => window.civilcraft.command('undo')); await wait(500); };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const draw = async (pts) => { await E(() => window.civilcraft.setTool('parcel')); await wait(150); for (const [x, y] of pts) await click(x, y); await page.keyboard.press('Enter'); await wait(); await E(() => window.civilcraft.setTool('select')); await wait(150); };
  const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

  console.log('\n1. four parcels, renumbered left to right');
  for (const x of [280, 0, 420, 140]) await draw(box(x, 0, 100, 100));
  await select(null);
  ok((await names()) === 'Parcel 1,Parcel 2,Parcel 3,Parcel 4', 'four parcels drawn', await names());
  await page.click('[data-pc-list] ~ div [data-pc-renumber]'); await page.waitForSelector('[data-ren-dialog][open]');
  await page.fill('[data-ren-prefix]', 'Lot'); await page.fill('[data-ren-first]', '101'); await page.fill('[data-ren-step]', '1');
  await page.selectOption('[data-ren-order]', 'lr');
  ok(/Lot 101.*Lot 104/.test(await page.textContent('[data-ren-preview]')), 'the dialog says the names it will give', await page.textContent('[data-ren-report]'));
  await shot('01-renumber');
  await page.click('[data-ren-go]'); await wait(600);
  ok((await byX()) === 'Lot 101,Lot 102,Lot 103,Lot 104', 'Lot 101 to 104 left to right', await byX());
  let labels = await planText('V-PROP-TEXT');
  ok(['Lot 101', 'Lot 102', 'Lot 103', 'Lot 104'].every((n) => labels.includes(n)) && !labels.some((s) => /^Parcel \d/.test(s)), 'the drawing labels read them', labels);
  await select(null);
  await page.click('[data-pc-list] ~ div [data-ptb-add="parcels"]'); await page.waitForSelector('[data-ptb-dialog]');
  await page.click('[data-ptb-place]'); await wait(300); await click(0, 220);
  let table = await planText('V-PROP-TABL');
  ok(['Lot 101', 'Lot 104'].every((n) => table.includes(n)), 'the parcel table lists them', table);
  await shot('02-table');
  await undo(); await undo();   // the table, then the renumbering
  ok((await names()) === 'Parcel 1,Parcel 2,Parcel 3,Parcel 4', 'one Undo restores the four names', await names());
  await E(() => window.civilcraft.command('redo')); await wait(500);
  ok((await byX()) === 'Lot 101,Lot 102,Lot 103,Lot 104', 'redone', await byX());

  console.log('\n2. one more parcel');
  await select(null);
  await draw(box(0, 140, 60, 40));
  ok((await parcels()).at(-1).name === 'Lot 105', 'the next parcel drawn is Lot 105', await names());

  console.log('\n   along a picked line');
  await select(null);
  await page.click('[data-pc-list] ~ div [data-pc-renumber]'); await page.waitForSelector('[data-ren-dialog][open]');
  await page.selectOption('[data-ren-order]', 'line');
  await page.click('[data-ren-pick]'); await wait(300);
  await click(540, 50); await click(-10, 50);
  await page.waitForSelector('[data-ren-dialog][open]');
  await page.fill('[data-ren-first]', '201');
  await page.click('[data-ren-go]'); await wait(600);
  const xs = (await byX()).split(',');
  ok(xs.at(-1) === 'Lot 201' && (await names()).includes('Lot 205'), 'numbered from the right along the picked line', xs);
  await undo();

  console.log('\n3. Land records: slide lines from the street');
  await page.click('[data-settings-open]'); await page.waitForSelector('[data-app-settings][open]');
  if (!(await E(() => !!window.ccLandRecords))) await E(() => document.querySelector('[data-addon-toggle="land-records"]').click());
  await page.waitForFunction(() => !!window.ccLandRecords?.panel);
  await page.keyboard.press('Escape'); await wait(300);
  const openTab = async () => { if (await page.locator('[data-lr-kind]').isVisible()) return; const tab = page.getByRole('tab', { name: /Land records/ }); if (await tab.count()) await tab.first().click(); await wait(300); await E(() => { for (const d of document.querySelectorAll('[data-lr-panel] details')) d.open = true; }); await wait(200); };
  await openTab(); await E(() => { for (const d of document.querySelectorAll('[data-lr-panel] details')) d.open = true; });
  ok(await page.locator('[data-lr-kind]').isVisible(), 'the Land records tab is open');
  const block = async () => (await parcels()).at(-1);
  const work = async () => { await page.click('[data-lr-work]'); await wait(500); };
  const after = () => E(() => [...document.querySelectorAll('[data-lr-after] tbody tr')].map((r) => [...r.cells].map((c) => c.textContent)));
  const head = () => E(() => [...document.querySelectorAll('[data-lr-after] thead th')].map((c) => c.textContent));
  const areaOf = (ids) => E(async (ids) => { const { parcelArea } = await import('/assets/apps/civilcraft/dev/parcels.js'); return window.civilcraft.project.state.parcels.filter((p) => ids.includes(p.id)).map((p) => parcelArea(p.pts)); }, ids);
  const status = () => E(() => document.querySelector('[data-lr-panel]').textContent);
  await E(() => { const u = document.querySelector('[data-lr-unit]'); u.value = 'm2'; u.dispatchEvent(new Event('change')); });
  await E(() => window.civilcraft.project.change('test block', (st) => { st.parcels.push({ id: 'r' + st.seq++, name: 'Block', pts: [{ x: 100, y: 160 }, { x: 160, y: 160 }, { x: 160, y: 200 }, { x: 100, y: 200 }] }); })); await wait(700);   // exact 60 × 40, so the frontage lengths are known
  await openTab();
  const b1 = await block();   // its street is side 1 (the south side)
  await page.check(`[data-lr-pick="${b1.id}"]`); await page.selectOption('[data-lr-kind]', 'slide'); await wait(300);
  await page.check('[data-lr-front="0"]'); await wait(300);
  await page.fill('[data-lr-panel] input[placeholder="500, 700"]', '5000'); await work();
  ok(/area for lot 1 cannot be met/i.test(await status()), 'an area that cannot be met is refused in words');
  await page.fill('[data-lr-panel] input[placeholder="500, 700"]', '500, 700'); await work();
  let rows = await after();
  ok(rows.length === 3 && (await head()).includes('On the street line') && /\|12\.5 m\|/.test(rows[0].join('|')) && /\|17\.5 m\|/.test(rows[1].join('|')), 'three lots, each with its frontage length', { rows, head: await head() });
  await page.locator('[data-lr-frontpic]').scrollIntoViewIfNeeded(); await shot('03-slide');
  let before = (await parcels()).map((p) => p.id);
  await page.click('[data-lr-apply]'); await wait(800);
  let made = (await parcels()).filter((p) => !before.includes(p.id));
  let areas = await areaOf(made.map((p) => p.id));
  ok(made.length === 3 && Math.abs(areas[0] - 500) < 0.1 && Math.abs(areas[1] - 700) < 0.1, 'applied: the areas match to 0.1 m2', areas);
  const y0 = Math.min(...b1.pts.map((q) => q.y)), south = b1.pts.filter((q) => Math.abs(q.y - y0) < 0.5);
  const slope = (Math.max(...south.map((q) => q.y)) - y0) / 60;   // the street as it was clicked
  const square = made.slice(0, 2).every((p) => { const e = p.pts.map((v, i) => [v, p.pts[(i + 1) % p.pts.length]]).map(([a, b]) => [b.x - a.x, b.y - a.y]); const st = e.reduce((m, d) => (Math.abs(d[0]) > Math.abs(d[1]) && (!m || d[0] > 0) ? d : m), null); return e.filter((d) => Math.abs(d[1]) > Math.abs(d[0])).some((d) => Math.abs(d[0] * st[0] + d[1] * st[1]) / (Math.hypot(...d) * Math.hypot(...st)) < 0.002); });
  ok(square, 'the lot lines are square to the street', { slope, made: made.map((p) => p.pts) });
  ok(made.map((p) => p.name).join() === 'Lot 106,Lot 107,Lot 108', 'the cut lots take the next free numbers', made.map((p) => p.name));

  console.log('\n4. swing lines, on a curved street');
  await E(() => window.civilcraft.project.change('test block', (st) => { st.parcels.push({ id: 'r' + st.seq++, name: 'Block', pts: [{ x: 200, y: 160, b: 0.2 }, { x: 260, y: 160 }, { x: 260, y: 200 }, { x: 200, y: 200 }] }); })); await wait(700);
  await openTab();
  const b2 = await block();
  const whole = (await areaOf([b2.id]))[0];
  await page.check(`[data-lr-pick="${b2.id}"]`); await page.selectOption('[data-lr-kind]', 'swing'); await wait(300);
  await page.locator('[data-lr-side="0"]').dispatchEvent('click'); await wait(300);
  ok(await page.isChecked('[data-lr-front="0"]'), 'clicking the side in the picture picks the frontage');
  await page.locator('[data-lr-corner="3"]').dispatchEvent('click'); await wait(300);
  ok((await page.inputValue('[data-lr-px]')) === '200' && (await page.inputValue('[data-lr-py]')) === '200', 'the back corner is picked');
  await page.fill('[data-lr-panel] input[placeholder="500, 700"]', '700'); await work();
  rows = await after();
  ok(rows.length === 2 && /700/.test(rows[0][1]), 'worked out: the lot of 700 and the rest', rows);
  await page.locator('[data-lr-frontpic]').scrollIntoViewIfNeeded(); await shot('04-swing');
  before = (await parcels()).map((p) => p.id);
  await page.click('[data-lr-apply]'); await wait(800);
  made = (await parcels()).filter((p) => !before.includes(p.id));
  areas = await areaOf(made.map((p) => p.id));
  ok(made.length === 2 && Math.abs(areas[0] - 700) < 0.1 && Math.abs(areas[0] + areas[1] - whole) < 1e-6, 'applied: the area matches and the ground balances', { areas, whole });
  ok(made.every((p) => p.pts.some((q) => q.b > 0)), 'both lots keep the curved street', made.map((p) => p.pts));
  const bulges = made.map((p) => p.pts.map((q) => q.b || 0));
  await select(null);
  await page.click('[data-pc-list] ~ div [data-pc-renumber]'); await page.waitForSelector('[data-ren-dialog][open]');
  await page.fill('[data-ren-prefix]', 'Plot'); await page.fill('[data-ren-first]', '1'); await page.click('[data-ren-go]'); await wait(600);
  ok(JSON.stringify((await parcels()).filter((p) => made.some((m) => m.id === p.id)).map((p) => p.pts.map((q) => q.b || 0))) === JSON.stringify(bulges), 'the curves survive a renumbering');
  await E(() => window.civilcraft.command('fit')); await wait(800);
  await shot('05-plan');
  if (limited) console.log('  note: ' + limited + ' request(s) refused with 429 (request limit)');
  ok(!problems.length, 'no page errors', problems.slice(0, 5));
} catch (err) {
  fail++; console.log('  FAIL stopped: ' + (err.stack || err.message).slice(0, 900)); console.log(problems.slice(0, 5));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
