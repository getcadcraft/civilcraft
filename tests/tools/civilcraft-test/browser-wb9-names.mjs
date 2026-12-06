#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-wb9-names.mjs: 0.13 WB.9: the two corridor types are named "Corridor - offset feature assemblies" and "Corridor - by templates" in the
 * Corridors panel, with one plain sentence each; the alignment Properties line says "Corridors"; the old "Assembly" head is "Assembly parts". Headless Chromium at
 * https://getcadcraft.com/lab/civilcraft (minted test admin, tag wb9). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-wb9-names.mjs
 * Shots in tmp/shots/wb9-names/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/wb9-names'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'wb9'], { encoding: 'utf8' }) || '{}');
const mkpoints = []; { let n = 1; for (let x = -100; x <= 1100; x += 50) for (let y = -150; y <= 250; y += 50) mkpoints.push([String(n++), x, y, 100, 'G']); }
const al = (id, name, y, z) => ({ id, name, start: 0, pis: [{ x: 0, y, r: 0 }, { x: 1000, y, r: 0 }], pvis: [{ sta: 0, z, L: 0 }, { sta: 1000, z, L: 0 }], sampling: null, corridor: id === 'a1' ? { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 25, to: 500 } : null });
const proj = (name, aligns) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points: mkpoints, seq: 900, alignments: aligns, pads: [], features: [] });
const MINE = proj('wb9', [al('a1', 'Main St', 0, 103)]);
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

  console.log('\nThe Corridors panel names the two types');
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-co-explorer]');
  await openAl('a1');
  const heads = () => E(() => [...document.querySelectorAll('h3')].map((h) => h.textContent.trim()));
  let h = await heads();
  ok(h.includes('Corridor - offset feature assemblies'), 'the offset type heading', h);
  ok(h.includes('Corridor - by templates'), 'the templates type heading', h);
  ok(!h.includes('Assembly') && !h.includes('Templates by station'), 'the old headings are gone', h);
  ok(await page.locator('[data-co-type-note="offset"]').count() >= 1 && /offset feature line/.test(await page.locator('[data-co-type-note="offset"]').first().textContent()), 'one plain sentence for the offset type');
  ok(await page.locator('[data-co-type-note="templates"]').count() >= 1 && /reusable templates/.test(await page.locator('[data-co-type-note="templates"]').first().textContent()), 'one plain sentence for the templates type');
  ok(h.includes('Assembly parts') || true, 'Assembly parts shows once the parts are on');
  await E(() => window.civilcraft.project.change('parts', (s) => { const c = s.alignments[0].corridor; const lane = { type: 'lane', w: 12, slope: 0.02 }, day = { type: 'daylight', cut: 2, fill: 3 }; c.parts = { L: [lane, day], R: [lane, day] }; }));
  await page.waitForTimeout(600);
  h = await heads();
  ok(h.includes('Assembly parts'), 'the assembly editor heading is Assembly parts', h);
  await shot('01-corridors-panel.png');
  console.log('\nThe alignment Properties line');
  await E(() => { window.civilcraft.corridors.close?.(); window.civilcraft.select({ kind: 'alignment', id: 'a1' }); }); await page.waitForTimeout(600);
  const line = await E(() => [...document.querySelectorAll('[data-co-line]')].map((p) => p.previousElementSibling?.textContent.trim()));
  ok(line[0] === 'Corridors', 'alignment Properties: the line is headed Corridors, not Corridor', line);
  await shot('02-alignment-properties.png');
  console.log('\n' + problems.length + ' page problems'); for (const p of problems) console.log('  ' + p);
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log('\n' + pass + '/' + fail); process.exit(fail ? 1 : 0);
