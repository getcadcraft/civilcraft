#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-corridors-1203.mjs — FX.780 (s-2408): the Corridors panel, several corridors on an alignment, an alignment referenced from another file
 * (real file chooser), read-only, Reload, save and reopen, and the Project browser under the alignment. Headless Chromium at
 * https://getcadcraft.com/lab/civilcraft (minted test admin, tag co1203). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-corridors-1203.mjs
 * Shots in tmp/shots/s2408-corridors/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/s2408-corridors'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'co1203'], { encoding: 'utf8' }) || '{}');
const mkpoints = []; { let n = 1; for (let x = -100; x <= 1100; x += 50) for (let y = -150; y <= 250; y += 50) mkpoints.push([String(n++), x, y, 100, 'G']); }
const al = (id, name, y, z) => ({ id, name, start: 0, pis: [{ x: 0, y, r: 0 }, { x: 1000, y, r: 0 }], pvis: [{ sta: 0, z, L: 0 }, { sta: 1000, z, L: 0 }], sampling: null, corridor: id === 'a1' ? { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 25, to: 500 } : null });
const proj = (name, aligns) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points: mkpoints, seq: 900, alignments: aligns, pads: [], features: [] });
const MINE = proj('co1203', [al('a1', 'Main St', 0, 103)]);
const SRC = proj('highway', [al('a7', 'Highway 10 mile', 150, 104), al('a8', 'Frontage', 200, 105)]);
const SRC2 = proj('highway', [al('a7', 'Highway 10 mile', 150, 108), al('a8', 'Frontage', 200, 105)]);
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const st = (fn) => E((src) => { const s = window.civilcraft.project.state; return (0, eval)('(' + src + ')')(s); }, fn.toString());
  const say = () => E(() => document.querySelector('[data-status], .cv-status, [role="status"]')?.textContent || '');
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 100); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  const openAl = async (id) => { if (!(await page.locator(`[data-co-al="${id}"]`).evaluate((d) => d.open))) await page.locator(`[data-co-al="${id}"] summary`).click({ position: { x: 20, y: 8 } }); await page.waitForTimeout(250); };
  await open(MINE, 'co1203.civilcraft.json');

  console.log('\nThe Corridors panel');
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-co-explorer]');
  ok(await page.locator('[data-co-explorer]').isVisible(), 'the command opens the panel');
  await openAl('a1');
  ok(await page.locator('[data-co-row="a1"]').isVisible(), 'the old project shows one corridor under its alignment');
  ok((await page.locator('[data-co-name="a1"]').inputValue()) === 'Main St', 'named after the alignment');
  ok((await page.locator('[data-co-to="a1"]').inputValue()) === '5+00.00', 'its end station 500, written as 5+00.00 (1209: station format)');
  await shot('01-panel.png');
  await page.click('[data-co-add="a1"]'); await page.waitForSelector('[data-co-row^="cr"]');
  const k2 = await st((s) => s.alignments[0].corridors?.[0]?.id);
  ok(/^cr\d+$/.test(k2), 'Add a corridor makes a second one: ' + k2);
  ok((await page.locator(`[data-co-from="${k2}"]`).inputValue()) === '5+00.00' && (await page.locator(`[data-co-to="${k2}"]`).inputValue()) === '10+00.00', 'it runs 500 to 1000');
  await page.fill(`[data-co-name="${k2}"]`, 'East half'); await page.press(`[data-co-name="${k2}"]`, 'Enter'); await page.waitForTimeout(300);
  ok(await st((s) => s.alignments[0].corridors[0].name) === 'East half', 'renamed by typing and Enter');
  await page.fill(`[data-co-from="${k2}"]`, '600'); await page.press(`[data-co-from="${k2}"]`, 'Enter'); await page.waitForTimeout(300);
  ok(await st((s) => s.alignments[0].corridors[0].from) === 600, 'start station 600');
  await page.fill(`[data-co-to="${k2}"]`, '500'); await page.press(`[data-co-to="${k2}"]`, 'Enter'); await page.waitForTimeout(300);
  ok(await st((s) => s.alignments[0].corridors[0].to) === 1000 && /after the start/.test(await page.locator('[data-co-flash]').textContent()), 'a backwards range is refused and said');
  const facts = await page.locator(`[data-co-facts="${k2}"]`).textContent().catch(() => '');
  ok(/sections/.test(facts), 'the row says how many sections it builds: ' + facts);
  await shot('02-two-corridors.png');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok(await st((s) => s.alignments[0].corridors[0].from) === 500, 'Undo takes the station change back (one step)');

  console.log('\nAn alignment from another file');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-co-ref]')]);
  await fc.setFiles({ name: 'highway.civilcraft', mimeType: 'application/json', buffer: Buffer.from(SRC) });
  await page.waitForSelector('[data-co-choose]');
  ok(await page.locator('[data-co-pick]').count() === 2, 'a file with two alignments asks which one');
  await shot('03-choose.png');
  await page.click('[data-co-pick="a7"]'); await page.waitForSelector('[data-co-refbadge]');
  const rid = await st((s) => s.alignments.find((a) => a.ref)?.id);
  ok(await st((s) => s.alignments.find((a) => a.ref).ref.file) === 'highway.civilcraft' && await st((s) => s.alignments.find((a) => a.ref).name) === 'Highway 10 mile', 'copied, with the file name kept');
  ok(await page.locator(`[data-co-source="${rid}"]`).isVisible() && /read-only/.test(await page.locator(`[data-co-source="${rid}"]`).textContent()), 'its source line says read-only');
  await page.click(`[data-co-add="${rid}"]`); await page.waitForTimeout(400);
  ok(await st((s) => s.alignments.find((a) => a.ref).corridors?.length) === 1, 'a corridor of our own on the referenced alignment');
  await shot('04-referenced.png');
  await E(() => window.civilcraft.project.change('try', (s) => { s.alignments.find((a) => a.ref).pis[1].x = 5000; }));
  await page.waitForTimeout(300);
  ok(await st((s) => s.alignments.find((a) => a.ref).pis[1].x) === 1000, 'moving a point of it is put back');
  ok(/read-only/.test(await E(() => document.body.innerText)), 'and the status line says so');
  // save and reopen
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await open(saved, 'saved.civilcraft.json');
  ok(await st((s) => s.alignments.find((a) => a.ref)?.ref.file) === 'highway.civilcraft' && await st((s) => s.alignments.length) === 2, 'save and reopen keep the reference');
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-co-explorer]');
  const rid2 = await st((s) => s.alignments.find((a) => a.ref).id);
  await openAl(rid2);
  const z0 = await st((s) => s.alignments.find((a) => a.ref).pvis[0].z);
  const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.click(`[data-co-reload="${rid2}"]`)]);
  await fc2.setFiles({ name: 'highway.civilcraft', mimeType: 'application/json', buffer: Buffer.from(SRC2) });
  await page.waitForFunction((id) => window.civilcraft.project.state.alignments.find((a) => a.id === id).pvis[0].z === 108, rid2);
  ok(z0 === 104, 'before Reload the profile is 104');
  ok(/it changed/.test(await page.locator('[data-co-flash]').textContent()), 'Reload says it changed');
  ok(await st((s) => s.alignments.find((a) => a.ref).corridors?.length) === 1, 'our corridor stays');
  await shot('05-reloaded.png');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(200);
  ok(await st((s) => s.alignments.find((a) => a.ref).pvis[0].z) === 104, 'Undo puts the old copy back (one step)');

  console.log('\nProject browser');
  await E(() => { localStorage.setItem('cc-workspace', 'docked'); window.dispatchEvent(new CustomEvent('cc-workspace')); }); await page.waitForTimeout(1500);
  await page.waitForSelector('[data-cv-ws-browser]', { timeout: 8000 }).catch(() => { console.log('PROBLEMS', problems); });
  const under = await page.locator('[data-cv-pb-corridors-of]').count();
  ok(under === 2, 'corridors are listed under their alignments: ' + under);
  ok(await page.locator('[data-cv-pb-corridors-of] [data-cv-pb-corridor]').count() >= 3, 'each corridor is an item under its alignment');
  await shot('06-browser.png');
  await page.click('[data-cv-pb-corridor]', { button: 'right' }); await page.waitForSelector('[data-cv-pb-menu]');
  const items = await page.locator('[data-cv-pb-menu] button').allTextContents();
  ok(items.some((x) => /Corridors panel/.test(x)), 'its menu has Open the Corridors panel', items);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await E(() => { localStorage.removeItem('cc-workspace'); window.dispatchEvent(new CustomEvent('cc-workspace')); }); await page.waitForTimeout(1000);
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
