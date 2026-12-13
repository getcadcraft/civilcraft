#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with:
/* i18n-ignore-file — developer test. */
/**
 * browser-frame-many-547.mjs (0.14 MW.547): frame analysis ends, feet and loads for SEVERAL picked members, in the lab, headless, real clicks.
 *   tools/gpu-remote/run.sh --session fm547 --lab -- tools/bimcraft-test/browser-frame-many-547.mjs     (or on the VPS: node ... [--shots <dir>])
 * Portal frame (4 bays); pick 3 rafters + 2 columns; Start/Far end Pinned in one change; Mixed after one differs; feet; one undo; a line load on 3 beams; the run changes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/frame-many-547');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({});
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { if (!localStorage.getItem('cc-newhere')) localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cadcraft.assistants.bimcraft', JSON.stringify({ enabled: true, groups: ['read', 'edit'] })); const st = JSON.parse(localStorage.getItem('bimcraft.settings') || '{}'); st.assistants = { ...(st.assistants || {}), enabled: true, groups: ['read', 'edit'] }; localStorage.setItem('bimcraft.settings', JSON.stringify(st)); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const names = () => page.evaluate(async () => {
  const ed = window.bimcraftStructure.api.ed();
  const AB = await import('/assets/apps/bimcraft/dev/analysis-bim.js');
  const r = AB.readFrameElements(ed.W, ed.api, ed.mid);
  return r.elements.map((e) => ({ name: e.name, gid: e.gid, type: e.type }));
});
const pick = (list) => page.evaluate((n) => { const keys = n.map((x) => window.bimcraftKeys(x)); if (keys.some((k) => k == null)) return { err: 'unknown ' + n.join(',') }; window.bimcraftVis.pick(keys); return { selected: keys.length }; }, list);
const val = (sel) => page.inputValue(sel).catch(() => null);
const reactions = () => page.evaluate(() => document.querySelector('[data-fa-reactions]')?.textContent || '');
const run = async () => {
  await page.click('[data-fa-run]');
  await page.waitForFunction(() => /Analy[sz]ed \d+ members/i.test(document.querySelector('[data-status]')?.textContent || '') || document.querySelector('[data-fa-error]'), null, { timeout: 90000 });
  await page.waitForTimeout(800);
  if (await page.locator('[data-fa-error]').count()) return 'ERROR ' + await page.textContent('[data-fa-error]');
  return await page.locator('[data-fa-summary]').count() ? await page.textContent('[data-fa-summary]') : 'ERROR no summary: ' + await page.textContent('[data-status]');
};
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Shed'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '4000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  if (!(await page.isVisible('[data-portal-frame]'))) await page.click('[data-res-tools] > summary');
  await page.click('[data-portal-frame]');
  await page.waitForSelector('[data-pf-dlg][open]');
  await page.click('[data-pf-new]');
  await page.waitForSelector('[data-pf-field="span"]');
  await page.click('[data-pf-apply]');
  await page.waitForSelector('[data-pf-dlg]', { state: 'detached' });
  await settled();
  const els = await names();
  const rafters = els.filter((e) => /^Rafter /.test(e.name)).slice(0, 3), cols = els.filter((e) => /^Column /.test(e.name)).slice(0, 2);
  ok(rafters.length === 3 && cols.length === 2, 'the frame has rafters and columns to pick', { r: rafters.length, c: cols.length });
  await page.click('[data-rtab="analysis"]');
  await page.waitForSelector('[data-fa-run]');
  const sum0 = await run();
  ok(!/ERROR/.test(sum0), 'the first run works: ' + sum0.slice(0, 80));
  const rep0 = await reactions();
  // 1. three rafters: Start and Far end Pinned
  const r1 = await pick(rafters.map((e) => e.name));
  ok(!r1.err, 'selection_set took 3 rafters', r1);
  await page.waitForSelector('[data-fa-end="start"]', { timeout: 15000 });
  ok(/3/.test(await page.locator('.fa-row:has([data-fa-end="start"]) .fa-lead').first().textContent()), 'the Ends line shows the count: ' + (await page.locator('.fa-row:has([data-fa-end="start"]) .fa-lead').first().textContent()));
  const v0 = [await val('[data-fa-end="start"]'), await val('[data-fa-end="end"]')];
  ok(v0.every((v) => v !== 'mixed'), 'all three alike: no Mixed', v0);
  await page.selectOption('[data-fa-end="start"]', 'pinned');
  await page.waitForTimeout(400);
  await page.selectOption('[data-fa-end="end"]', 'pinned');
  await page.waitForTimeout(400);
  ok(await val('[data-fa-end="start"]') === 'pinned' && await val('[data-fa-end="end"]') === 'pinned', 'Start and Far end read Pinned for the 3');
  for (const r of rafters) { await pick([r.name]); await page.waitForTimeout(300); ok(await val('[data-fa-end="start"]') === 'pinned' && await val('[data-fa-end="end"]') === 'pinned', r.name + ' alone: pinned both ends'); }
  await shot('01-pinned');
  const sum1 = await run();
  const rep1 = await reactions();
  ok(!/ERROR/.test(sum1), 'the run after the change works: ' + sum1.slice(0, 60));
  // 2. Mixed
  await pick([rafters[0].name]); await page.waitForTimeout(300);
  await page.selectOption('[data-fa-end="end"]', 'rule'); await page.waitForTimeout(300);
  await pick(rafters.map((e) => e.name)); await page.waitForTimeout(400);
  ok(await val('[data-fa-end="end"]') === 'mixed' && await val('[data-fa-end="start"]') === 'pinned', 'Far end shows Mixed when they differ, Start still Pinned');
  // 3. one undo for the several-member change
  await page.selectOption('[data-fa-end="end"]', 'rigid'); await page.waitForTimeout(400);
  ok(await val('[data-fa-end="end"]') === 'rigid', 'choosing Rigid writes all three');
  await page.evaluate(() => { document.querySelector('[data-act="undo"]')?.click(); });
  await page.waitForTimeout(600);
  await pick(rafters.map((e) => e.name)); await page.waitForTimeout(400);
  ok(await val('[data-fa-end="end"]') === 'mixed', 'one undo takes all three back (Mixed again)', await val('[data-fa-end="end"]'));
  // 4. columns: different feet -> Mixed -> Pinned
  await pick([cols[0].name]); await page.waitForTimeout(300);
  await page.waitForSelector('[data-fa-base]');
  await page.selectOption('[data-fa-base]', 'fixed'); await page.waitForTimeout(300);
  await pick([cols[1].name]); await page.waitForTimeout(300);
  await page.selectOption('[data-fa-base]', 'pinned'); await page.waitForTimeout(300);
  await pick(cols.map((e) => e.name)); await page.waitForTimeout(400);
  ok(await val('[data-fa-base]') === 'mixed', 'Foot shows Mixed for two columns that differ');
  await page.selectOption('[data-fa-base]', 'pinned'); await page.waitForTimeout(400);
  ok(await val('[data-fa-base]') === 'pinned', 'Foot Pinned written to both');
  await pick([cols[0].name]); await page.waitForTimeout(300);
  ok(await val('[data-fa-base]') === 'pinned', 'the first column alone is pinned too');
  await shot('02-feet');
  // 5. a line load on three picked beams at once
  await pick(rafters.map((e) => e.name)); await page.waitForTimeout(400);
  await page.fill('[data-fa-load="value"]', '12');
  await page.click('[data-fa-load-add]');
  await page.waitForTimeout(600);
  const status = await page.textContent('[data-status]');
  ok(/3/.test(status), 'the load went on 3 members: ' + status);
  const sum2 = await run();
  const rep2 = await reactions();
  ok(!/ERROR/.test(sum2) && rep2 !== rep1, 'the run with the new load changes the reactions');
  await shot('03-load');
  ok(problems.length === 0, 'no console error', problems.slice(0, 3));
} catch (e) { fail++; console.log('  DEBUG', JSON.stringify(await page.evaluate(async () => ({ ends: document.querySelectorAll('[data-fa-end]').length, loads: document.querySelectorAll('[data-fa-load]').length, sel: await window.bimcraftControl.call('selection_get', {}, { client: { name: 'test' } }).then((r) => JSON.stringify(r).slice(0, 300), (x) => String(x)), tab: document.querySelector('[data-rpane=analysis]')?.hidden, txt: (document.querySelector('[data-rpane=analysis]')?.innerText || '').slice(0, 600) })).catch((x) => String(x)))); console.log('  FAIL exception ' + (e.stack || e).toString().split('\n').slice(0, 4).join(' | ')); await shot('err').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
