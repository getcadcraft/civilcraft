#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/civilcraft-test/fixtures/shared-super.civilcraft.json tools/civilcraft-test/fixtures/clip-view.civilcraft.json
/**
 * browser-super-shared.mjs: in /lab/civilcraft, (FX.1403) one super elevation table kept with the alignment and followed by both of its corridors,
 * saved to and loaded from a CSV file of its own, and (FX.1404) a clipped corridor with three templates a side in 3D: components and the clipped ground.
 *   tools/gpu-remote/run.sh --session civil-fx1403 --lab --timeout 600 -- tools/civilcraft-test/browser-super-shared.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-super-shared');
fs.mkdirSync(SHOTS, { recursive: true });
const fx = (n) => fs.readFileSync(path.join(HERE, 'fixtures/' + n + '.civilcraft.json'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('civilcraft.view3d', JSON.stringify({ show: { cbodies: true }, color: 'single' })); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 500) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const boot = async (name) => {
    await page.goto(BASE + '/lab/civilcraft?workspace=classic', { waitUntil: 'networkidle' });
    await wait(800);
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [fx(name), name + '.civilcraft.json']);
    await wait(2000);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
    await E(() => window.civilcraft.command('fit')); await wait();
  };
  const auto = () => E(() => window.civilcraft.project.graded().items.map((i) => ({ id: i.id, used: i.controls?.[0]?.used ?? 0, n: i.controls?.[0]?.n ?? 0, lo: i.controls?.[0]?.minRate, hi: i.controls?.[0]?.maxRate })));
  const align = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.alignments[0])));
  const apply = async () => { for (let i = 0; i < 4; i++) { const b = page.locator('[data-co-explorer] [data-ap-apply]:not([disabled])').first(); if (!(await b.count())) return; await b.scrollIntoViewIfNeeded(); await b.click(); await wait(900); } };
  const tick = async (key) => { const b = page.locator('[data-pc-shared="' + key + '"]'); await b.scrollIntoViewIfNeeded(); await b.click(); await wait(900); await apply(); };

  console.log('FX.1403: the shared table');
  await boot('shared-super');
  await E(() => window.civilcraft.corridors.open()); await wait(1200);
  await E(() => document.querySelectorAll('[data-co-explorer] details:not([open])').forEach((d) => { d.open = true; })); await wait(300);
  ok(await page.locator('[data-pc-shared]').count() === 2, 'each corridor has the shared-table box', await page.locator('[data-pc-shared]').count());
  let g = await auto();
  ok(g[0].used === g[0].n && g[1].used === 0, 'before: only the first corridor has a rate', g);
  await tick('a1');
  let a = await align();
  ok(a.superTable?.rates?.[0]?.key === 'r1' && a.corridor.pcShared === true && !a.corridor.pc, 'ticking moves the corridor\'s table to the alignment', { s: a.superTable, c: a.corridor.pcShared });
  await tick('cr1');
  g = await auto();
  ok(g[1].used === g[1].n && g[1].n > 0 && g[1].lo === 0.02, 'the second corridor follows the same table', g);
  // one edit, both corridors
  const v = page.locator('[data-pc-super="a1"] ~ .cv-pc-rate [data-pc-table="r1"] tbody tr input').nth(1);
  await v.scrollIntoViewIfNeeded(); await v.fill('-4'); await v.press('Enter'); await wait(1000);
  g = await auto(); a = await align();
  ok(a.superTable.rates[0].rows[0].v === -0.04 && g[0].lo === -0.04 && g[1].lo === -0.04, 'an edit in one corridor\'s panel changes both', { g, rows: a.superTable.rates[0].rows });
  await shot('01-shared');
  const dlBtn = page.locator('[data-pc-rate-save="a1"]'); await dlBtn.scrollIntoViewIfNeeded();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), dlBtn.click()]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(/superelevation\.csv$/.test(dl.suggestedFilename()) && /^rate,name,station,slope_percent,transition\nr1,,0,-4,linear\n$/.test(csv), 'Save writes the table as its own CSV file', [dl.suggestedFilename(), csv]);
  await page.setInputFiles('[data-pc-file="a1"]', { name: 't.csv', mimeType: 'text/csv', buffer: Buffer.from('rate,name,station,slope_percent,transition\nr1,Lane,0,2,linear\nr1,Lane,500,-6,linear\n') }); await wait(1200);
  g = await auto(); a = await align();
  ok(a.superTable.rates[0].rows.length === 2 && g[0].lo < 0 && g[1].lo < g[0].lo, 'Load reads a table file and both corridors follow it', { g, t: a.superTable });
  await tick('cr1');
  a = await align();
  ok(a.corridors[0].pc?.rates?.[0]?.rows.length === 2 && !a.corridors[0].pcShared && a.superTable, 'unticking gives that corridor its own copy', a.corridors[0].pc);
  const text = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  ok(/"superTable"/.test(text) && /"pcShared":true/.test(text), 'saved in the drawing file');
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 're.civilcraft.json'); }, text.startsWith('"') ? JSON.parse(text) : text); await wait(1500);
  a = await align();
  ok(a.superTable?.rates?.[0]?.rows.length === 2 && a.corridor.pcShared === true, 'and read back when it is opened again', a.superTable);

  console.log('FX.1404: a clipped corridor with three templates a side, in 3D');
  await boot('clip-view');
  await E(() => window.civilcraft.command('view3d')); await wait(5000);
  await page.locator('[data-view3d]').screenshot({ path: path.join(SHOTS, '02-clip-iso.png') });
  const top = page.locator('[data-view3d] select').filter({ has: page.locator('option[value="top"]') });
  if (await top.count()) { await top.first().selectOption('top'); await wait(2000); }
  else { const b = page.locator('[data-view3d] button', { hasText: /^Top$/ }); if (await b.count()) { await b.first().click(); await wait(2000); } }
  await page.locator('[data-view3d]').screenshot({ path: path.join(SHOTS, '03-clip-top.png') });
  await ctx.addInitScript(() => { try { localStorage.setItem('civilcraft.view3d', JSON.stringify({ show: { eg: false, fg: false, egclip: true, roads: false, cbodies: true }, color: 'single', exag: 5 })); } catch { /* */ } });
  await boot('clip-view');
  await E(() => window.civilcraft.command('view3d')); await wait(5000);
  await page.locator('[data-view3d]').screenshot({ path: path.join(SHOTS, '04-egclip-components.png') });
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 8));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message).slice(0, 900));
  console.log('  problems: ' + JSON.stringify(problems.slice(0, 8)));
} finally { await browser.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
