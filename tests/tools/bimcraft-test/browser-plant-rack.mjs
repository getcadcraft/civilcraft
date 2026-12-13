#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/* i18n-ignore-file — developer test. */
/**
 * browser-plant-rack.mjs (0.13 FX.745 P6a, lane plant-steel): Structure > Pipe rack in BimCraft at https://getcadcraft.com/lab/bimcraft, headless, run as root:
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-plant-rack.mjs [--shots <dir>]
 * A new model; the Pipe rack button beside Footing; a rack of 4 bays and 2 tiers; the file then holds one IfcElementAssembly with 10 IfcColumn, 26 IfcBeam and 8 IfcMember
 * (read back through the saved IFC), and Analysis finds all 44 drawn members (analysis-bim.js readFrameElements) and solves; 6 m bays to 5 m keeps every element (GlobalId);
 * undo and redo; the saved IFC has no dangling reference. Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/bim-plant-rack');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimplantrack'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { if (!localStorage.getItem('cc-newhere')) localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
/** What the saved IFC holds, read by the page's own reader (analysis-bim.js) and the IFC text. */
const state = () => page.evaluate(async () => {
  const ed = window.bimcraftStructure.api.ed();
  const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/analysis-bim\.js/.test(n));
  const AB = await import(url);
  const r = AB.readFrameElements(ed.W, ed.api, ed.mid);
  const text = new TextDecoder().decode(ed.save());
  const have = new Set(), bad = [];
  for (const m of text.matchAll(/^#(\d+)\s*=/gm)) have.add(m[1]);
  for (const line of text.split('\n')) { if (!/^#\d+\s*=/.test(line)) continue; for (const m of line.replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g)) if (!have.has(m[1])) bad.push(m[1]); }
  const cnt = (c) => (text.match(new RegExp('=' + c + '\\(', 'gi')) || []).length;
  return { n: r.elements.length, types: r.elements.reduce((o, e) => ({ ...o, [e.type]: (o[e.type] || 0) + 1 }), {}), skipped: r.skipped.length, dangling: bad.length,
    assemblies: cnt('IFCELEMENTASSEMBLY'), beams: cnt('IFCBEAM'), columns: cnt('IFCCOLUMN'), members: cnt('IFCMEMBER'), rels: cnt('IFCRELAGGREGATES'),
    byName: Object.fromEntries(r.elements.map((e) => [e.name, { gid: e.gid, a: e.a, b: e.b }])) };
});
const revealBuild = async () => { if (!(await page.isVisible('[data-plant-rack]'))) await page.click('[data-res-tools] > summary'); };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Pipe rack'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '4000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await revealBuild();
  ok(await page.locator('[data-plant-rack]').count() === 1 && /Pipe rack/.test(await page.textContent('[data-plant-rack]')), 'Structure has a "Pipe rack" button beside Footing');
  ok(await page.evaluate(() => document.querySelector('[data-plant-rack]').previousElementSibling.getAttribute('data-mtool') === 'footing'), 'right after Footing');
  await page.click('[data-plant-rack]');
  await page.waitForSelector('[data-plant-dlg][open]');
  ok(await page.locator('[data-plant-row]').count() === 0 && await page.locator('[data-plant-new]').count() === 1, 'the window lists no rack yet');
  await page.click('[data-plant-new]');
  await page.waitForSelector('[data-plant-field="bays"]');
  ok(await page.inputValue('[data-plant-field="bays"]') === '6000 6000 6000 6000' && await page.inputValue('[data-plant-field="width"]') === '3000', 'defaults: 4 bays of 6000, 3000 wide');
  ok(await page.getAttribute('[data-plant-count]', 'data-plant-count') === '44', 'the window counts 44 members');
  await shot('01-dialog');
  // a start point: 2000, 1000 (typed), then place
  await page.fill('[data-plant-field="x"]', '2000'); await page.press('[data-plant-field="x"]', 'Tab');
  await page.fill('[data-plant-field="y"]', '1000'); await page.press('[data-plant-field="y"]', 'Tab');
  await page.click('[data-plant-apply]');
  await page.waitForSelector('[data-plant-dlg]', { state: 'detached' });
  await settled();
  let S = await state();
  ok(S.assemblies === 1 && S.columns === 10 && S.beams === 26 && S.members === 8, 'the file holds 1 assembly, 10 IfcColumn, 26 IfcBeam and 8 IfcMember', JSON.stringify({ a: S.assemblies, c: S.columns, b: S.beams, m: S.members }));
  ok(S.n === 44 && S.types.column === 10 && S.types.beam === 26 && S.types.brace === 8, 'the analysis reader finds all 44 members: 10 columns, 26 beams, 8 braces', JSON.stringify(S.types));
  ok(S.skipped === 0 && S.dangling === 0, 'none skipped, no dangling reference in the saved IFC', { skipped: S.skipped, dangling: S.dangling });
  const c3 = S.byName['Column C-3-B'];
  ok(c3 && near(Math.min(c3.a[0], c3.b[0]), 2000 + 12000, 1) && near(Math.min(c3.a[1], c3.b[1]), 1000 + 3000, 1), 'column C-3-B stands at (14000, 4000)', c3);
  ok(S.byName['Tier beam B-T1-2'] && S.byName['Tier beam B-T2-5'], 'tier beams are named "Tier beam B-T1-2" and so on');
  await shot('02-placed');
  // Analysis finds the members and solves
  await page.click('[data-rtab="analysis"]');
  await page.waitForSelector('[data-fa-run]');
  await page.click('[data-fa-run]');
  await page.waitForSelector('[data-fa-summary], [data-fa-error]', { timeout: 90000 });
  const sum = await page.locator('[data-fa-summary]').count() ? await page.textContent('[data-fa-summary]') : 'ERROR ' + await page.textContent('[data-fa-error]');
  const mm = /(\d+) points, (\d+) members/.exec(sum);
  ok(mm && Number(mm[2]) >= 44, 'Analysis: ' + sum.slice(0, 90), sum);
  await shot('03-analysis');
  await page.click('[data-rtab="model"]').catch(() => {});
  // change: 5 m bays keep every element
  const before = new Map(Object.entries(S.byName).map(([k, v]) => [k, v.gid]));
  await revealBuild();
  await page.click('[data-plant-rack]');
  await page.waitForSelector('[data-plant-dlg][open]');
  ok(await page.locator('[data-plant-row]').count() === 1, 'the window lists the rack');
  await page.click('[data-plant-edit]');
  await page.waitForSelector('[data-plant-field="bays"]');
  await page.fill('[data-plant-field="bays"]', '5000 5000 5000 5000'); await page.press('[data-plant-field="bays"]', 'Tab');
  await page.click('[data-plant-apply]');
  await page.waitForSelector('[data-plant-dlg]', { state: 'detached' });
  await settled();
  S = await state();
  ok(S.n === 44 && S.assemblies === 1 && [...before].every(([k, g]) => S.byName[k]?.gid === g), 'bays 5 m: the same 44 elements (GlobalIds kept)');
  const c3b = S.byName['Column C-3-B'];
  ok(near(Math.min(c3b.a[0], c3b.b[0]), 2000 + 10000, 1), 'column C-3-B moved to x = 12000', c3b);
  ok(S.dangling === 0, 'still no dangling reference');
  // undo and redo
  await page.evaluate(() => { document.querySelector('[data-act="undo"]')?.click(); }); await settled();
  S = await state();
  ok(near(Math.min(S.byName['Column C-3-B'].a[0], S.byName['Column C-3-B'].b[0]), 14000, 1), 'undo: the 6 m bays are back');
  await page.evaluate(() => { document.querySelector('[data-act="undo"]')?.click(); }); await settled();
  S = await state();
  ok(S.n === 0 && S.assemblies === 0, 'a second undo takes the rack out in one step', { n: S.n, a: S.assemblies });
  await page.evaluate(() => { document.querySelector('[data-act="redo"]')?.click(); }); await settled();
  S = await state();
  ok(S.n === 44, 'redo brings the 44 members back', S.n);
  // delete from the window
  await revealBuild();
  await page.click('[data-plant-rack]');
  await page.waitForSelector('[data-plant-dlg][open]');
  await page.click('[data-plant-delete]');
  await page.waitForSelector('[data-plant-dlg]', { state: 'detached' });
  await settled();
  S = await state();
  ok(S.n === 0 && S.assemblies === 0 && S.dangling === 0, 'Delete takes the rack and its members out', { n: S.n });
} catch (e) {
  fail++; console.log('  FAIL exception: ' + (e.stack || e));
  await shot('failure').catch(() => {});
} finally {
  await browser.close();
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
console.log(`browser-plant-rack: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
