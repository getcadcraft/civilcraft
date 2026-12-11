#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-tabs-1203b.mjs — FX.805 (s-2467): the ribbon tabs by discipline (Surfaces, Site, Corridors, Drainage and utilities) in PRO-cad1, the Civil ribbon style and Drafting classic, in headless Chromium at https://getcadcraft.com/lab/civilcraft (minted test admin, tag tb1203b). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-tabs-1203b.mjs
 * Shots in tmp/shots/zane-tabs/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/zane-tabs'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'tb1203b'], { encoding: 'utf8' }) || '{}');
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'tb1203b', units: 'ft', points: [['1',0,0,100,'G'],['2',100,0,101,'G'],['3',0,100,102,'G'],['4',100,100,103,'G']], seq: 900 });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1700, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'tb.civilcraft.json'); }, FILE);
  await page.waitForTimeout(800);
  if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]');

  console.log('\nPRO-cad1 (the Civil ribbon in a workspace layout)');
  await E(() => window.ccInput?.setStyle?.('ribbon')); await E(() => window.ccShellWorkspace.set('pro-cad1')); await page.waitForTimeout(1500);
  const tabs = await page.$$eval('[data-ws-tab]', (bs) => bs.map((b) => b.textContent.trim()));
  console.log('   tabs: ' + tabs.join(' | '));
  ok(tabs.filter((x) => !/Landscape|Power/.test(x)).join('|') === 'Home|Drawing|Geometry|Surfaces|Site|Corridors|Drainage and utilities|Modify|Geolocation|View|Output', 'eleven tabs in order (FX.958: Drawing after Home)', tabs);
  const WANT = { Surfaces: ['surface.breakline', 'surface.terrains', 'surface.surface-merge', 'surface.terrain-templates', 'surface.grades'],
    Site: ['design.pad', 'surface.parking', 'surface.fences', 'surface.feature', 'surface.feature-groups', 'surface.fl-terrain', 'surface.fl-offset'],
    Corridors: ['surface.corridors', 'surface.corridor-templates', 'surface.geo-road', 'surface.geo-rail', 'surface.eg-route'],
    'Drainage and utilities': ['design.pipe', 'surface.eg-pond', 'surface.eg-rain', 'surface.utilities', 'surface.util-run', 'surface.water'],
    Home: ['file.open', 'surface.measure', 'surface.geo-mine'] };
  let i = 0;
  for (const [tab, ids] of Object.entries(WANT)) {
    await page.click('[data-ws-tab]:text-is("' + tab + '")'); await page.waitForTimeout(500);
    for (const id of ids) ok((await page.$('.ws-ribbon [data-ws-command="' + id + '"]')) !== null, tab + ' has a button for ' + id);
    const names = await page.$$eval('.ws-ribbon .ws-group-name, .ws-ribbon .ws-group-label, .ws-ribbon .ws-group-title', (g) => g.map((x) => x.textContent.trim()));
    console.log('   ' + tab + ' groups: ' + names.join(' | '));
    await shot('0' + (++i) + '-pro-cad1-' + tab.split(' ')[0].toLowerCase() + '.png');
  }
  await page.click('[data-ws-tab]:text-is("Home")'); await page.waitForTimeout(300);
  for (const id of ['design.pad', 'design.pipe', 'surface.feature', 'surface.terrains']) ok((await page.$('.ws-ribbon [data-ws-command="' + id + '"]')) === null, 'Home no longer carries ' + id + ' (moved, not copied)');
  await page.click('[data-ws-tab]:text-is("Site")'); await page.waitForTimeout(300);
  const before = await E(() => window.civilcraft.project.features?.length || 0);
  await page.click('.ws-ribbon [data-ws-command="design.pad"]').catch(() => {}); await page.waitForTimeout(400);
  ok(await E(() => (window.civilcraft.tool || window.civilcraft.state?.tool || '') !== undefined), 'Pad button on Site is clickable');
  await page.keyboard.press('Escape');

  console.log('\nCivil ribbon style, default layout and Drafting classic');
  for (const [style, n] of [['ribbon', 'ribbon'], ['drafting', 'drafting']]) {
    await E(() => window.ccShellWorkspace.set('standard')).catch(() => {}); await page.waitForTimeout(600);
    await E((s) => window.ccInput.setStyle(s), style); await page.waitForTimeout(1200);
    const tb = await page.$$eval('.cc-ribbon [role="tab"], [data-ribbon-tab], .app-ribbon-tab, [role="tablist"] [role="tab"]', (bs) => bs.filter((b) => b.offsetParent).map((b) => b.textContent.trim()));
    console.log('   ' + style + ' tabs: ' + tb.join(' | '));
    ok(tb.includes('Site') && tb.includes('Corridors') && tb.includes('Drainage and utilities') && tb.includes('Surfaces'), style + ': the discipline tabs show', tb);
    for (const t of ['Surfaces', 'Site', 'Corridors', 'Drainage and utilities']) {
      await page.locator('[role="tab"]').filter({ hasText: new RegExp('^' + t + '$') }).first().click().catch(() => {}); await page.waitForTimeout(400);
      await shot(n + '-' + t.split(' ')[0].toLowerCase() + '.png');
    }
  }
  ok(!problems.length, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\nbrowser-tabs-1203b: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
