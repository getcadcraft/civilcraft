#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: tools/bimcraft-test/make-clash-links.mjs
/**
 * browser-mw-clash-links.mjs: MW.1122 (0.16) the Clash check's sets for the open model and for each linked model, in the lab, real clicks.
 *   tools/gpu-remote/run.sh --session mw1122 --lab --timeout 600 -- tools/bimcraft-test/browser-mw-clash-links.mjs [--shots <dir>]
 * Opens a model with a slab of its own and a pump standing half in it, links a second file (slab, roof, ceiling covering, room) whose slab the
 * pump also stands in. Set A "Parts of this model", set B "Linked roofs, slabs and coverings": the pump against the linked slab is listed, against
 * its own slab is not. The ready-made button. B = the link by name. Then the link is unloaded: its sets leave the lists, the button goes, and a
 * saved rule set that names them says the linked model is not loaded and does not run.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
import { ownIfc, linkIfc } from './make-clash-links.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mw1122-'));
const OWN = path.join(dir, 'own-model.ifc'), LINK = path.join(dir, 'linked-model.ifc');
fs.writeFileSync(OWN, ownIfc()); fs.writeFileSync(LINK, linkIfc());
const t0 = Date.now();
const browser = await launch({ webgl: true, args: ['--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const waitStatus = (re, timeout = 90000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const opts = (sel) => page.$$eval(sel + ' option', (os) => os.map((o) => ({ v: o.value, t: o.textContent })));
const rowNames = () => page.$$eval('[data-clash-row] span:first-child', (s) => s.map((x) => x.textContent));
const run = async () => { await page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; }); await page.click('[data-clash-run]'); await page.waitForFunction(() => /clash|No clashes|not available|empty|nothing/i.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 }); await page.waitForTimeout(400); };
try {
  console.log('machine: ' + await machine(page).catch(() => '?'));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', OWN); await waitStatus(/^Opened /);
  await page.$eval('[data-clash-details]', (d) => { d.open = true; });
  await page.waitForSelector('[data-clash-a]');
  let a = await opts('[data-clash-a]');
  ok(a.some((o) => o.v === 'own') && a.some((o) => o.v === 'own:parts') && !a.some((o) => o.v === 'links' || o.v.startsWith('link:')), 'no link: the lists have this model and its parts, no link sets', a.map((o) => o.v));
  ok(await page.locator('[data-clash-links]').count() === 0, 'no link: the ready-made button is not shown');

  console.log('== link a second file');
  await page.evaluate(([text, name]) => {
    window.__lf = new File([text], name, { lastModified: 1000 });
    window.showOpenFilePicker = async () => [{ kind: 'file', name, getFile: async () => window.__lf }];
  }, [fs.readFileSync(LINK, 'utf8'), 'linked-model.ifc']);
  const addBtn = page.locator('[data-link-add]');
  ok(await addBtn.count() === 1, 'the Link a model button is there');
  await addBtn.evaluate((b) => b.click());
  await page.waitForFunction(() => window.bimcraftLinks?.state.loaded.size === 1, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.$eval('[data-clash-details]', (d) => { d.open = true; d.dispatchEvent(new Event('toggle')); });
  await page.waitForFunction(() => document.querySelector('[data-clash-links]'), null, { timeout: 30000 }).catch(() => {});
  a = await opts('[data-clash-a]');
  console.log('  lists: ' + a.map((o) => o.t).join(' | '));
  ok(['own', 'own:parts', 'links', 'links:cover'].every((v) => a.some((o) => o.v === v)) && a.filter((o) => o.v.startsWith('link:')).length === 1, 'with the link: own, own:parts, links, one link: set, links:cover');
  const lab = (v) => a.find((o) => o.v === v)?.t || '';
  ok(/^This model \(\d+\)/.test(lab('own')) && /^Parts of this model \(1\)/.test(lab('own:parts')) && /^Linked roofs, slabs and coverings \(3\)/.test(lab('links:cover')), 'labels and counts: parts 1 (the pump), cover 3 (slab, roof, ceiling)', [lab('own'), lab('own:parts'), lab('links:cover')]);
  ok(/^Link: linked-model\.ifc \(\d+\)/.test(a.find((o) => o.v.startsWith('link:'))?.t || ''), 'the link is named by its file');
  ok(await page.locator('[data-clash-links]').count() === 1, 'the ready-made button is shown while a link is loaded');
  await shot('1-lists');

  console.log('== A parts of this model, B linked roofs/slabs/coverings');
  await page.fill('[data-clash-tol]', '0.01');
  await page.selectOption('[data-clash-a]', 'own:parts'); await page.selectOption('[data-clash-b]', 'links:cover');
  await run();
  let rows = await rowNames();
  ok(rows.length === 1 && /Pump/.test(rows[0]) && /Link slab/.test(rows[0]), 'the pump against the linked slab is listed (and nothing else)', rows);
  ok(!rows.some((r) => /Own slab/.test(r)), 'the pump against the model\'s own slab is not listed');
  await shot('2-run');
  console.log('== the old class set lists both slabs (what the new sets fix)');
  await page.selectOption('[data-clash-b]', 'cls:IfcSlab'); await run();
  rows = await rowNames();
  ok(rows.length === 2, 'Class: Slab lists the own slab too: 2 rows', rows);

  console.log('== the ready-made button');
  await page.selectOption('[data-clash-a]', 'all'); await page.selectOption('[data-clash-b]', 'all');
  await page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; });
  await page.click('[data-clash-links]');
  await page.waitForFunction(() => /clash|No clashes/i.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 });
  await page.waitForTimeout(500);
  rows = await rowNames();
  ok(await page.inputValue('[data-clash-a]') === 'own:parts' && await page.inputValue('[data-clash-b]') === 'links:cover', 'the button sets both lists');
  ok(rows.length === 1 && /Pump/.test(rows[0]) && /Link slab/.test(rows[0]), 'and runs: the same one pair', rows);

  console.log('== B = the link by its name');
  const lv = (await opts('[data-clash-b]')).find((o) => o.v.startsWith('link:')).v;
  await page.selectOption('[data-clash-b]', lv); await run();
  rows = await rowNames();
  ok(rows.length === 1 && /Link slab/.test(rows[0]), 'every element of the link is the set: the pump against its slab', rows);

  console.log('== a saved rule set names the link sets');
  await page.click('[data-rs-details] > summary');
  await page.click('[data-rs-new]');
  await page.fill('[data-rs-name]', 'Parts vs link');
  await page.click('[data-rs-addpair]');
  await page.selectOption('[data-rs-a]', 'own:parts');
  await page.selectOption('[data-rs-b]', 'links:cover');
  await page.click('[data-rs-save]');
  await page.waitForSelector('[data-rs-row="Parts vs link"]');
  await page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; });
  await page.click('[data-clash-run]');
  await page.waitForFunction(() => /clash|No clashes/i.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 });
  await page.waitForTimeout(500);
  rows = await rowNames();
  ok(rows.length === 1 && /Pump/.test(rows[0]), 'the rule set runs with the link loaded: 1 clash', rows);
  if (!await page.$('[data-rec-body]')) await page.click('[data-rec-toggle]');
  const rec = await page.evaluate(() => document.querySelector('[data-rec-body]')?.textContent || '');
  console.log('  record: ' + rec.slice(0, 300));
  ok(/Parts of this model/.test(rec) && /Linked roofs, slabs and coverings/.test(rec), 'the check record shows the sets by label');
  await shot('3-rule-set');

  console.log('== unload the link');
  await page.evaluate(() => document.querySelector('[data-link-unload]').click());
  await page.waitForFunction(() => window.bimcraftLinks?.state.loaded.size === 0, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.$eval('[data-clash-details]', (d) => { d.open = true; d.dispatchEvent(new Event('toggle')); });
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector('[data-clash-details]').dispatchEvent(new Event('toggle')));
  a = await opts('#nothing, [data-clash-b]').catch(() => []);
  const cb = await page.locator('[data-clash-b]').count();
  ok(cb === 0 || !(await opts('[data-clash-b]')).some((o) => o.v === 'links' || o.v === 'links:cover' || o.v.startsWith('link:')), 'unloaded: the link\'s sets are gone from the lists');
  ok(await page.locator('[data-clash-links]').count() === 0, 'unloaded: the ready-made button is gone');
  await page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; });
  await page.click('[data-clash-run]');
  await page.waitForFunction(() => /not available|not loaded/i.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 30000 });
  const msg = await page.textContent('[data-status]');
  ok(/linked model is not loaded/.test(msg) && /links:cover/.test(msg), 'the saved rule set says the linked model is not loaded', msg);
  ok(await page.locator('[data-clash-row]').count() === 0, 'and ran nothing');
  await shot('4-unloaded');
} catch (e) {
  fail++; console.log('  FAIL threw: ' + String(e.message).slice(0, 400));
  await shot('error').catch(() => {});
}
await browser.close();
const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|403)/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 5));
console.log(`${pass} passed, ${fail} failed in ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(fail ? 1 : 0);
