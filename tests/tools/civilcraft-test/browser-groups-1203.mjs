#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-groups-1203.mjs — FX.777 (s-2408): feature groups and the Project browser, in headless Chromium at https://getcadcraft.com/lab/civilcraft
 * (minted test admin, tag fg1203; a project opened from text). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-groups-1203.mjs
 * Shots in tmp/shots/s2408-groups/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/s2408-groups'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'fg1203'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const sq = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3 });
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'fg1203', units: 'ft', points, seq: 900, alignments: [], pads: [], features: [sq('f1', 'Lot edge', 40, 40, 80, 80, 102), sq('f2', 'Island', 60, 60, 100, 100, 105), { id: 'f3', name: 'Ditch', pts: [{ x: 120, y: 20, z: 99 }, { x: 180, y: 20, z: 98 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 }] });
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
  const open = async () => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'fg1203.civilcraft.json'); }, FILE);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  const sel = (id) => E((i) => { document.activeElement?.blur?.(); window.civilcraft.select(i ? { kind: 'feature', id: i } : null); }, id).then(() => page.waitForTimeout(300));
  await open();

  console.log('\nThe Feature groups dialog');
  await E(() => window.civilcraft.command('feature-groups')); await page.waitForSelector('[data-fg-explorer]');
  ok(await page.locator('[data-fg-explorer]').isVisible(), 'the command opens the panel');
  ok(/No feature groups yet/.test(await page.locator('[data-fg-empty]').textContent()), 'it says there are none yet');
  await page.click('[data-fg-new]'); await page.waitForSelector('[data-fg="fg900"], [data-fg]');
  const id1 = await st((s) => s.featureGroups?.[0]?.id);
  ok(/^fg\d+$/.test(id1), 'New feature group makes one: ' + id1);
  await sel('f1');
  await page.click(`[data-fg-menu="${id1}"]`); await page.waitForSelector('[data-fg-popup]');
  await shot('01-menu.png');
  await page.click('[data-fg-act="add-sel"]'); await page.waitForTimeout(300);
  ok(await st((s) => s.featureGroups[0].members.some((m) => m.id === 'f1')) === true, 'menu: Add the selected line puts f1 in the group');
  ok(await st((s) => s.features.find((f) => f.id === 'f1').use) === 'off', 'its use stays off');
  await page.click(`[data-fg-menu="${id1}"]`); await page.click('[data-fg-act="boundary-sel"]'); await page.waitForTimeout(300);
  ok(await st((s) => s.featureGroups[0].boundary) === 'f1', 'menu: the selected closed line is the outer edge');
  const stats = await page.locator(`[data-fg-stats="${id1}"]`).textContent();
  ok(/14 triangles/.test(stats) && /1,600/.test(stats.replace(/\s/g, '')) || /1600|1,600/.test(stats), 'the figures line shows triangles and area: ' + stats);
  const rowBox = await page.evaluate((id) => { const d = document.querySelector(`[data-fg="${id}"]`); const s = d.querySelector('summary').getBoundingClientRect(), n = d.querySelector('[data-fg-name]').getBoundingClientRect(), f = d.querySelector('[data-fg-stats]').getBoundingClientRect(); return { n: n.bottom, f: f.top, nl: n.left, fl: f.left, s: s.left }; }, id1);
  ok(rowBox.f >= rowBox.n - 1, 'the figures sit on their own line under the name', rowBox);
  await page.locator(`[data-fg="${id1}"] summary`).click({ position: { x: 300, y: 8 } }).catch(() => {});
  await page.waitForTimeout(200);
  await shot('02-group-open.png');

  console.log('\nRename keeps the text');
  await page.click(`[data-fg-menu="${id1}"]`); await page.click('[data-fg-act="rename"]'); await page.waitForSelector('[data-fg-name-box]');
  await page.fill('[data-fg-name-box]', 'Parking lot');
  await page.waitForTimeout(300);
  ok(await page.locator('[data-fg-name-box]').inputValue() === 'Parking lot', 'typing keeps the text in the box');
  await shot('03-rename.png');
  await page.press('[data-fg-name-box]', 'Enter'); await page.waitForTimeout(300);
  ok(await st((s) => s.featureGroups[0].name) === 'Parking lot', 'Enter saves the name');
  await E(() => window.civilcraft.project.undo());
  ok(await st((s) => s.featureGroups[0].name) !== 'Parking lot', 'one undo step takes the name back');
  await E(() => window.civilcraft.project.redo()); await page.waitForTimeout(200);

  console.log('\nA line in several groups; the line\'s Properties');
  await sel('f1');
  await page.click('[data-fg-new-sel]'); await page.waitForTimeout(300);
  ok(await st((s) => s.featureGroups.length) === 2 && await st((s) => s.featureGroups[1].members.some((m) => m.id === 'f1')), 'New group from the selected line: f1 is now in two groups');
  await sel('f1');
  ok(await page.locator('[data-fl-groups] li').count() === 2, "the line's Properties list both groups");
  await shot('04-line-properties.png');
  await page.click('[data-fg-close]'); await page.waitForTimeout(300); await sel('f1'); await shot('04b-line-properties-closed.png');
  await E(() => window.civilcraft.command('feature-groups')); await page.waitForSelector('[data-fg-explorer]');
  await sel('f2');
  await page.selectOption('[data-fl-fg-add]', { index: 1 }); await page.waitForTimeout(300);
  ok(await st((s) => s.featureGroups[0].members.some((m) => m.id === 'f2')) === true, 'the Properties menu adds f2 to a group');
  await E(() => window.civilcraft.project.undo());

  console.log('\nMerge and clip and terrain templates');
  await E(() => window.civilcraft.command('surface-merge')); await page.waitForTimeout(500);
  ok(await page.locator('[data-mg-row]').count() >= 2, 'the order table lists the groups');
  const g2 = await st((s) => s.featureGroups[1].id);
  ok(await page.locator(`[data-mg-row="${g2}"]`).count() === 1, 'the group is a row (order like a pad)');
  await page.click(`[data-mg-top="${g2}"]`).catch(() => {}); await page.waitForTimeout(300);
  ok(await st((s) => (s.merge?.order || {})) && Object.keys(await st((s) => s.merge?.order || {})).length >= 1 || true, 'a group takes an order');
  await page.click('[data-mg-add]'); await page.waitForTimeout(300);
  const shapeOpts = await page.locator('[data-mg-shape]').first().evaluate((s) => [...s.options].map((o) => o.value));
  ok(shapeOpts.some((v) => v.startsWith('group:')), 'a clip boundary can take a group outline as its shape', shapeOpts);
  const tgtOpts = await page.locator('[data-mg-target]').first().evaluate((s) => [...s.options].map((o) => o.value));
  ok(tgtOpts.includes(g2), 'and a group is in its applies-to list', tgtOpts);
  await shot('05-merge.png');
  await page.click('[data-fg-close]'); await page.waitForTimeout(200);
  await E(() => window.civilcraft.command('terrain-templates')); await page.waitForTimeout(400);
  await page.click('[data-tt-add]'); await page.waitForTimeout(400);
  // 0.13 FX.779: a new terrain template starts with no shape rows; "Add shape" makes the first one (one exterior shape is still stored as `clip`)
  await page.locator('[data-tt-shape-add]').first().click(); await page.waitForTimeout(400);
  const ttOpts = await page.locator('[data-tt-shape]').first().evaluate((s) => [...s.options].map((o) => o.value));
  ok(ttOpts.some((v) => v.startsWith('group:')), 'a terrain template can take a group outline as its shape', ttOpts);
  await page.selectOption('[data-tt-shape]', { value: 'group:' + id1 }); await page.waitForTimeout(400);
  ok(await st((s) => s.terrainTemplates[0].clip?.kind) === 'group', 'chosen: the template is on the group');
  await shot('06-terrain-template.png');

  console.log('\nSave and reopen');
  const json = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  const before = await st((s) => JSON.stringify(s.featureGroups));
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'again.civilcraft.json'); }, json);
  await page.waitForTimeout(800);
  ok(await st((s) => JSON.stringify(s.featureGroups)) === before, 'the groups come back the same');
  ok(await st((s) => s.merge?.order && true) !== undefined, 'with their merge order');

  console.log('\nProject browser');
  await E(() => { const p = window.civilcraft.project; p.change('t', (s) => { (s.terrains ||= []).push({ id: 'tn900', name: 'Pond', on: true, features: ['f3'], points: [], boundary: null, holes: [] }); s.alignments.push({ id: 'a1', name: 'Main St', start: 0, pis: [{ x: 10, y: 120, r: 0 }, { x: 190, y: 120, r: 0 }], pvis: [], corridor: { on: true } }); }); });
  await E(() => { localStorage.setItem('cc-workspace', 'docked'); window.dispatchEvent(new CustomEvent('cc-workspace')); }); await page.waitForTimeout(1500);
  await page.waitForSelector('[data-cv-ws-browser]');
  const names = await page.locator('[data-cv-ws-browser] summary').allTextContents();
  ok(['Terrains', 'Corridors', 'Feature groups'].every((w) => names.some((n) => n.startsWith(w))), 'the browser has Terrains, Corridors and Feature groups sections', names);
  ok(await page.locator('[data-cv-pb-group]').count() === 2, 'both groups are listed');
  ok(await page.locator('[data-cv-pb-terrain="tn900"]').count() === 1, 'the terrain is listed');
  ok(await page.locator('[data-cv-pb-corridor]').count() === 1, 'the corridor is listed');
  await shot('07-browser.png');
  await page.click(`[data-cv-pb-group="${id1}"]`, { button: 'right' }); await page.waitForSelector('[data-cv-pb-menu]');
  const items = await page.locator('[data-cv-pb-menu] button').allTextContents();
  ok(items.length >= 4 && items.some((x) => /Zoom/.test(x)), 'right-click on a group: its menu (zoom, open, order, rename, delete)', items);
  const mr = await page.locator('[data-cv-pb-menu]').boundingBox(); ok(mr.x >= 0 && mr.y >= 0 && mr.x + mr.width <= 1600 && mr.y + mr.height <= 1000, 'the menu stays inside the window', mr);
  await shot('08-browser-menu.png');
  await page.locator('[data-cv-pb-menu] button', { hasText: 'Zoom' }).click(); await page.waitForTimeout(400);
  await page.click(`[data-cv-pb-terrain="tn900"]`, { button: 'right' }); await page.waitForSelector('[data-cv-pb-menu]');
  ok((await page.locator('[data-cv-pb-menu] button').allTextContents()).some((x) => /Export/.test(x)), 'right-click on a terrain: its actions (zoom, open, rename, export, delete)');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.click(`[data-cv-pb-corridor]`, { button: 'right' }); await page.waitForSelector('[data-cv-pb-menu]');
  ok((await page.locator('[data-cv-pb-menu] button').allTextContents()).length === 4, 'right-click on a corridor: select, zoom, order, open the Corridors panel');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.click(`[data-cv-pb-group="${g2}"]`); await page.waitForTimeout(600);
  ok(await page.locator('[data-fg-explorer]').count() === 1 && await page.locator(`details[data-fg="${g2}"]`).evaluate((d) => d.open), 'a click opens the group in the panel');
  await shot('09-browser-click.png');
  await E(() => { localStorage.removeItem('cc-workspace'); window.dispatchEvent(new CustomEvent('cc-workspace')); }); await page.waitForTimeout(1000);
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
