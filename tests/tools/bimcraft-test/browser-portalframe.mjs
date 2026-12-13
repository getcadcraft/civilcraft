#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/* i18n-ignore-file — developer test. */
/**
 * browser-portalframe.mjs (0.14 MW.393): Structure > Portal frame building in BimCraft at https://getcadcraft.com/lab/bimcraft, headless, run as root:
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-portalframe.mjs [--shots <dir>]
 * A new model; span 12 m, eave 4 m, 10 degrees, 4 bays at 5 m, steel: 5 frames (10 IfcColumn), purlins, girts, bracing, footings, grids, two levels; edit to 5 bays (12 columns, one undo);
 * the analysis runs without a mechanism message; trusses replace the rafters; Release leaves loose pieces. Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/bim-portalframe');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimportal'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { if (!localStorage.getItem('cc-newhere')) localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* none */ } });
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.assistants.bimcraft', JSON.stringify({ enabled: true, groups: ['read', 'edit'] })); const st = JSON.parse(localStorage.getItem('bimcraft.settings') || '{}'); st.assistants = { ...(st.assistants || {}), enabled: true, groups: ['read', 'edit'] }; localStorage.setItem('bimcraft.settings', JSON.stringify(st)); } catch { /* */ } });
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
  const url = '/assets/apps/bimcraft/dev/analysis-bim.js';
  const AB = await import(url);
  const r = AB.readFrameElements(ed.W, ed.api, ed.mid);
  const text = new TextDecoder().decode(ed.save());
  const have = new Set(), bad = [];
  for (const m of text.matchAll(/^#(\d+)\s*=/gm)) have.add(m[1]);
  for (const line of text.split('\n')) { if (!/^#\d+\s*=/.test(line)) continue; for (const m of line.replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g)) if (!have.has(m[1])) bad.push(m[1]); }
  const cnt = (c) => (text.match(new RegExp('=' + c + '\\(', 'gi')) || []).length;
  return { n: r.elements.length, types: r.elements.reduce((o, e) => ({ ...o, [e.type]: (o[e.type] || 0) + 1 }), {}), skipped: r.skipped.length, dangling: bad.length,
    assemblies: cnt('IFCELEMENTASSEMBLY'), footings: cnt('IFCFOOTING'), grids: (text.match(/IFCGRIDAXIS\('F\d/g) || []).length, levelsEave: (text.match(/IFCBUILDINGSTOREY\([^\n]*'Eave'/g) || []).length, levelsRidge: (text.match(/IFCBUILDINGSTOREY\([^\n]*'Ridge'/g) || []).length, beams: cnt('IFCBEAM'), columns: cnt('IFCCOLUMN'), members: cnt('IFCMEMBER'), rels: cnt('IFCRELAGGREGATES'),
    byName: Object.fromEntries(r.elements.map((e) => [e.name, { gid: e.gid, a: e.a, b: e.b }])) };
});
const revealBuild = async () => { if (!(await page.isVisible('[data-portal-frame]'))) await page.click('[data-res-tools] > summary'); };


const sel = (n) => '[data-pf-field="' + n + '"]';
const setf = async (n, v) => { await page.fill(sel(n), v); await page.press(sel(n), 'Tab'); };
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Shed'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '4000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await revealBuild();
  ok(await page.locator('[data-portal-frame]').count() === 1 && /Portal frame/.test(await page.textContent('[data-portal-frame]')), 'Structure has a "Portal frame" button');
  await page.click('[data-portal-frame]');
  await page.waitForSelector('[data-pf-dlg][open]');
  await page.click('[data-pf-new]');
  await page.waitForSelector(sel('span'));
  ok(await page.inputValue(sel('span')) === '12000' && await page.inputValue(sel('eave')) === '4000' && await page.inputValue(sel('slope')) === '10' && await page.inputValue(sel('bays')) === '4' && await page.inputValue(sel('bay')) === '5000', 'defaults: 12 m, 4 m, 10 degrees, 4 bays of 5 m');
  const cnt0 = await page.getAttribute('[data-pf-count]', 'data-pf-count');
  ok(Number(cnt0) > 90, 'the card counts the pieces live', cnt0);
  ok(/10 columns/.test(await page.textContent('[data-pf-out]')), 'the count names 10 columns', await page.textContent('[data-pf-out]'));
  await shot('01-card');
  await page.click('[data-pf-apply]');
  await page.waitForSelector('[data-pf-dlg]', { state: 'detached' });
  await settled();
  let S = await state();
  ok(S.assemblies === 1 && S.columns === 10 && S.footings === 10 && S.beams > 50 && S.members > 20, 'the file holds 1 assembly, 10 IfcColumn, 10 IfcFooting, beams and members', JSON.stringify(S));
  ok(S.grids === 5 && S.levelsEave === 1 && S.levelsRidge === 1, 'five grid lines and levels Eave and Ridge', JSON.stringify({ g: S.grids, e: S.levelsEave, r: S.levelsRidge }));
  ok(S.skipped === 0 && S.dangling === 0, 'none skipped, no dangling reference', { s: S.skipped, d: S.dangling });
  ok(Object.keys(S.byName).some((k) => /^Purlin /.test(k)) && Object.keys(S.byName).some((k) => /^Girt /.test(k)) && Object.keys(S.byName).some((k) => /^Wall brace /.test(k)), 'purlins, girts and wall bracing are named pieces');
  await shot('02-placed');
  // analysis
  await page.click('[data-rtab="analysis"]');
  await page.waitForSelector('[data-fa-run]');
  await page.click('[data-fa-run]');
  await page.waitForSelector('[data-fa-summary], [data-fa-error]', { timeout: 90000 });
  const sum = await page.locator('[data-fa-summary]').count() ? await page.textContent('[data-fa-summary]') : 'ERROR ' + await page.textContent('[data-fa-error]');
  ok(/members/.test(sum) && !/mechanism/i.test(sum) && !/^ERROR/.test(sum), 'Analysis runs with no mechanism message: ' + sum.slice(0, 120), sum);
  await shot('03-analysis');
  await page.click('[data-rtab="model"]').catch(() => {});
  // edit to 5 bays
  const before = new Map(Object.entries(S.byName).map(([k, v]) => [k, v.gid]));
  await revealBuild();
  await page.click('[data-portal-frame]');
  await page.waitForSelector('[data-pf-dlg][open]');
  await page.click('[data-pf-edit]');
  await page.waitForSelector(sel('bays'));
  await setf('bays', '5');
  await page.click('[data-pf-apply]');
  await page.waitForSelector('[data-pf-dlg]', { state: 'detached' });
  await settled();
  S = await state();
  ok(S.columns === 12 && S.footings === 12 && S.grids === 6 && S.assemblies === 1, '5 bays: 12 columns, 12 footings, 6 grid lines', JSON.stringify({ c: S.columns, f: S.footings, g: S.grids }));
  ok(['Column C-1-A', 'Column C-3-B', 'Rafter R-2-A'].every((k) => S.byName[k]?.gid === before.get(k)), 'the old pieces keep their GlobalIds');
  await page.evaluate(() => { document.querySelector('[data-act="undo"]')?.click(); }); await settled();
  S = await state();
  ok(S.columns === 10 && S.assemblies === 1, 'one undo: back to 4 bays and 10 columns', { c: S.columns });
  await page.evaluate(() => { document.querySelector('[data-act="redo"]')?.click(); }); await settled();
  S = await state();
  ok(S.columns === 12, 'redo: 12 columns', S.columns);
  // trusses
  await revealBuild();
  await page.click('[data-portal-frame]');
  await page.waitForSelector('[data-pf-dlg][open]');
  await page.click('[data-pf-edit]');
  await page.waitForSelector(sel('roof'));
  await page.selectOption(sel('roof'), 'truss');
  await shot('04-truss-card');
  await page.click('[data-pf-apply]');
  await page.waitForSelector('[data-pf-dlg]', { state: 'detached' });
  await settled();
  S = await state();
  ok(!Object.keys(S.byName).some((k) => /^Rafter /.test(k)) && Object.keys(S.byName).some((k) => /^Top chord /.test(k)) && Object.keys(S.byName).some((k) => /^Bottom chord /.test(k)), 'trusses replace the rafters (top and bottom chords, webs)');
  ok(S.dangling === 0, 'no dangling reference after the roof change');
  await shot('05-truss');
  // release
  await revealBuild();
  await page.click('[data-portal-frame]');
  await page.waitForSelector('[data-pf-dlg][open]');
  await page.click('[data-pf-release]');
  await page.waitForSelector('[data-pf-dlg]', { state: 'detached' });
  await settled();
  S = await state();
  ok(S.assemblies === 0 && S.columns === 12 && S.n > 100 && S.dangling === 0, 'Release: no assembly, 12 columns and the other pieces stay loose', JSON.stringify({ a: S.assemblies, c: S.columns, n: S.n, d: S.dangling }));
  await shot('06-released');
  // the assistant tools: make one, then change it
  const call = (name, args) => page.evaluate(async ([n, a]) => { const r = await window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: n, arguments: a } }, 't'); return JSON.stringify(r).slice(0, 700); }, [name, args]);
  const r1 = await call('portal_frame_add', { span: 9000, eave_height: 3500, slope: '1 in 6', bays: 3, bay_spacing: 6000, origin: [0, 30000] });
  await settled();
  S = await state();
  ok(/pieces/.test(r1) && !/isError":true/.test(r1) && S.assemblies === 1, 'assistant tool portal_frame_add makes a building', r1);
  const guid = (/"portal\\?":\\?"([^"\\]+)/.exec(r1) || [])[1];
  const r2 = guid ? await call('portal_frame_change', { portal: guid, bays: 4 }) : 'no guid';
  await settled();
  S = await state();
  ok(guid && !/isError":true/.test(r2) && S.assemblies === 1, 'assistant tool portal_frame_change rebuilds it with 4 bays', r2);
  // placing by two clicks on the plan (MW.393 resume): ghost follows, second click places, one undo removes it, Esc cancels
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(400);
  const cv = page.locator('[data-plan-canvas]');
  const bb = await cv.boundingBox();
  const px = bb.x + bb.width * 0.5, py = bb.y + bb.height * 0.62;
  await revealBuild();
  await page.click('[data-portal-frame]');
  await page.waitForSelector('[data-pf-dlg][open]');
  await page.click('[data-pf-new]');
  await page.waitForSelector('[data-pf-click]');
  await page.click('[data-pf-click]');
  await page.waitForSelector('[data-pf-dlg]', { state: 'detached' });
  await page.mouse.move(px, py, { steps: 3 }); await page.mouse.click(px, py);
  await page.mouse.move(px + 150, py, { steps: 3 }); await page.mouse.move(px + 250, py + 2, { steps: 3 });
  const pk = await page.evaluate(() => { const k = window.bimcraftPortal.picking; return k && k.a ? { bays: k.rec.bays, angle: k.rec.angle } : null; });
  ok(pk && pk.bays >= 1 && Math.abs(pk.angle) < 10, 'after the first click the ghost follows the pointer (bays follow the length)', pk);
  await shot('07-ghost');
  const S0 = await state();
  await page.mouse.click(px + 250, py + 2); await settled();
  S = await state();
  ok(pk && S.assemblies === S0.assemblies + 1 && S.columns === S0.columns + 2 * (pk.bays + 1), 'second click places the building: ' + (pk ? pk.bays : '?') + ' bays, ' + (pk ? 2 * (pk.bays + 1) : '?') + ' more columns', { a: S.assemblies, c: S.columns, c0: S0.columns });
  ok(await page.evaluate(() => !window.bimcraftPortal.picking), 'placing ends after the second click');
  await page.evaluate(() => { document.querySelector('[data-act="undo"]')?.click(); }); await settled();
  S = await state();
  ok(S.assemblies === S0.assemblies && S.columns === S0.columns, 'one undo removes the clicked building', { a: S.assemblies, c: S.columns });
  await revealBuild();
  await page.click('[data-portal-frame]'); await page.waitForSelector('[data-pf-dlg][open]'); await page.click('[data-pf-new]'); await page.click('[data-pf-click]');
  await page.waitForSelector('[data-pf-dlg]', { state: 'detached' });
  await page.mouse.move(px, py, { steps: 3 }); await page.mouse.click(px, py); await page.keyboard.press('Escape');
  ok(await page.evaluate(() => !window.bimcraftPortal.picking), 'Esc cancels the placing');
  S = await state();
  ok(S.assemblies === S0.assemblies, 'nothing was placed after Esc', S.assemblies);
  // NOT covered: the Structure Columns / Beams schedules read pieces drawn with the Structure tools (CadCraft_Column / CadCraft_Beam sets) and do not list the building's pieces: still missing.
} catch (e) {
  fail++; console.log('  FAIL exception: ' + (e.stack || e));
  await shot('failure').catch(() => {});
} finally {
  await browser.close();
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
console.log(`browser-portalframe: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
