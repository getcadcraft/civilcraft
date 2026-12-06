#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-objpick-1203b.mjs — FX.799 (s-2458): the Objects box in the New filter form, in headless Chromium at https://getcadcraft.com/lab/civilcraft
 * (minted test admin, tag op1203b; a project opened from text). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-objpick-1203b.mjs
 * Shots in tmp/shots/zane-objpick/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/zane-objpick'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'op1203b'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const sq = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3 });
const padO = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), z, cut: 2, fill: 3 });
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'tn1203', units: 'ft', points, seq: 900,
  alignments: [{ id: 'a1', name: 'Main St', start: 0, pis: [{ x: 20, y: 140, r: 0 }, { x: 180, y: 140, r: 0 }], pvis: [{ sta: 0, z: 103, L: 0 }, { sta: 160, z: 103, L: 0 }], corridor: { on: true, lane: 3.5, laneSlope: 0.02, shoulder: 1, shoulderSlope: 0.04, cut: 2, fill: 3, step: 5 } }],
  pads: [padO('pd1', 'Pad A', 40, 40, 80, 80, 110), padO('pd2', 'Pad B', 120, 60, 150, 90, 108)],
  features: [sq('f1', 'Lot edge', 100, 10, 120, 30, 102)], featureGroups: [{ id: 'fg1', name: 'Lot', on: true, members: [{ kind: 'line', id: 'f1' }], boundary: 'f1' }] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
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
  const zAt = (x, y) => E(([x, y]) => { const p = window.civilcraft.project; return (p.graded().surface || p.eg().surface)?.elevationAt(x, y) ?? null; }, [x, y]);
  const open = async (text = FILE) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'tn1203.civilcraft.json'); }, text);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  const sel = (x) => E((i) => { document.activeElement?.blur?.(); window.civilcraft.select(i); }, x).then(() => page.waitForTimeout(400));
  await open();
  const near = (a, b, e = 1e-6) => a !== null && Math.abs(a - b) <= e;
  await E(() => window.civilcraft.project.change('t', (s) => { (s.terrains ||= []).push({ id: 'tn1', name: 'Terrain 2', on: true, features: [], points: [], boundary: null, holes: [] }); }));
  console.log('\nEmpty list');
  await E(() => window.civilcraft.project.change('x', (s) => { s._keep = { p: s.pads, g: s.featureGroups, f: s.features }; s.pads = []; delete s.featureGroups; s.features = []; s.alignments = []; }));
  await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn-explorer]');
  await page.click('[data-tn-menu="tn1"]'); await page.click('[data-tn-act="filters"]'); await page.waitForSelector('[data-tf-dialog]');
  await page.click('[data-tf-new]');
  ok(await page.locator('[data-tf-objs-empty]').isVisible() && /No pads, feature groups or corridors yet\./.test(await page.locator('[data-tf-objs-empty]').textContent()), 'no objects: the box says so');
  await shot('01-empty.png');
  await E(() => window.civilcraft.project.change('y', (s) => { s.pads = s._keep.p; if (s._keep.g) s.featureGroups = s._keep.g; s.features = s._keep.f; delete s._keep; s.alignments = []; }));
  await page.waitForTimeout(400);
  console.log('\nThe box');
  await page.click('[data-tf-cancel]'); await page.click('[data-tf-new]'); await page.waitForTimeout(200);
  const rows = await page.locator('[data-tf-obj-row]').count();
  ok(rows === 3, 'the box lists the two pads and the feature group (3 rows)', rows);
  const order = await page.locator('[data-tf-obj-row]').allTextContents();
  ok(order.some((x) => /Pad A/.test(x)) && order.some((x) => /Lot/.test(x)), 'each row has its kind and name', order);
  // placed right under the name
  const kids = await E(() => [...document.querySelector('[data-tf-editor]').children].map((c) => c.getAttribute('data-tf-objs') !== null ? 'objs' : c.querySelector('[data-tf-name]') ? 'name' : c.querySelector('[data-tf-tag]') ? 'tag' : '?'));
  ok(kids.indexOf('objs') === kids.indexOf('name') + 1 && kids.indexOf('tag') > kids.indexOf('objs'), 'the Objects box sits between Name of the filter and Tag contains', kids);
  const white = await E(() => getComputedStyle(document.querySelector('[data-tf-objs-search]')).backgroundColor);
  ok(white === 'rgb(255, 255, 255)', 'the search box has a white background', white);
  await page.locator('[data-tf-objs-search]').fill('pad');
  ok(await page.locator('[data-tf-obj-row]:visible').count() === 2, 'searching "pad" shows the two pads');
  await page.locator('[data-tf-objs-search]').fill('zzz');
  ok(await page.locator('[data-tf-objs-nomatch]').isVisible(), 'a search with no match says so');
  await page.locator('[data-tf-objs-search]').fill('pad');
  await page.click('[data-tf-objs-all]');
  ok(await page.locator('[data-tf-obj-pick]:checked').count() === 2, 'Select all ticks what the search shows (the two pads)');
  await page.click('[data-tf-objs-none]');
  ok(await page.locator('[data-tf-obj-pick]:checked').count() === 0, 'Select none clears them');
  await page.locator('[data-tf-objs-search]').fill('');
  await page.click('[data-tf-objs-all]');
  ok(await page.locator('[data-tf-obj-pick]:checked').count() === 3 && /3 objects ticked/.test(await page.locator('[data-tf-objs-count]').textContent()), 'all three ticked, counted');
  await page.locator('[data-tf-obj-pick="group:fg1"]').uncheck();
  await page.locator('[data-tf-name]').fill('Both pads'); 
  await shot('02-box.png');
  const bx = await page.locator('[data-tf-dialog]').boundingBox();
  ok(bx.x >= 0 && bx.x + bx.width <= 1600 && bx.y >= 0 && bx.y + bx.height <= 1000, 'the panel stays inside the window', bx);
  await page.click('[data-tf-save]'); await page.waitForTimeout(400);
  ok(await st((s) => s.terrainFilters[0].match.object.ids.join()) === 'pad:pd1,pad:pd2', 'saved: the filter holds the two ticked pads');
  const fid = await st((s) => s.terrainFilters[0].id);
  ok(/2 objects: Pad A, Pad B/.test(await page.locator(`[data-tf-desc="${fid}"]`).textContent()), 'the row describes it: ' + await page.locator(`[data-tf-desc="${fid}"]`).textContent());
  ok(/2 lines? match/.test(await page.locator(`[data-tf-count="${fid}"]`).textContent()) || /2 /.test(await page.locator(`[data-tf-count="${fid}"]`).textContent()), 'the row counts 2');
  await page.locator('[data-tf-target]').selectOption('tn1');
  await page.click('[data-tf-add]'); await page.waitForTimeout(500);
  ok(await st((s) => s.terrains[0].objects.map((o) => o.id).join()) === 'pd1,pd2', 'Add filter to terrain: the terrain holds both pads');
  const area = await E(() => window.civilcraft.project.terrainBuilt(window.civilcraft.project.state.terrains[0]).stats.area2d);
  ok(area > 12000, 'its surface has both pads: ' + area.toFixed(1) + ' sq ft', area);
  await shot('03-added.png');
  // edit shows the ticks
  await page.click(`[data-tf-edit="${fid}"]`); await page.waitForTimeout(200);
  ok(await page.locator('[data-tf-obj-pick]:checked').count() === 2 && await page.locator('[data-tf-obj-pick="pad:pd1"]').isChecked(), 'Edit shows the ticks again');
  await E(() => window.civilcraft.project.change('rn', (s) => { s.pads[0].name = 'North Pad'; }));
  await page.click('[data-tf-cancel]'); await page.waitForTimeout(300);
  ok(/North Pad/.test(await page.locator(`[data-tf-desc="${fid}"]`).textContent()), 'rename the pad: the filter row follows');
  await shot('04-renamed.png');
  // reopen
  const json = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await open(json); await page.waitForTimeout(500);
  ok(await st((s) => s.terrainFilters[0].match.object.ids.join()) === 'pad:pd1,pad:pd2', 'saved and reopened: the ticks are kept');
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
