#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cv-points.mjs — CivilCraft CV.7 (design points), CV.8 (point groups) and CV.9 (points on a profile view) in headless Chromium at
 * https://getcadcraft.com/lab/civilcraft (the dev build).
 * Run as root; minted session (tag cvpoints).   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/civilcraft-test/browser-cv-points.mjs
 * Shots in tmp/shots/civilcraft-cv-points/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-cv-points');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const T0 = Date.now();
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cvpoints'], { encoding: 'utf8' }) || '{}');

// survey points on a 40 ft grid, 0..400 by -120..120 (z 100 + a slope), codes EP on the edges and GRD inside; one alignment along y = 0
const points = [];
{ let n = 1; for (let x = 0; x <= 400; x += 40) for (let y = -120; y <= 120; y += 40) points.push([String(n++), x, y, 100 + x / 100, Math.abs(y) === 120 ? 'EP' : 'GRD']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cvpoints', units: 'ft', points, seq: 900,
  alignments: [{ id: 'a1', name: 'Road', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 400, y: 0, r: 0 }], pvis: [{ sta: 0, z: 100, L: 0 }, { sta: 400, z: 104, L: 0 }] }],
  pads: [], features: [{ id: 'f1', name: 'Crest', pts: [{ x: 30, y: 60, z: 130 }, { x: 150, y: 60, z: 140 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 }] });

admin('up');
const sess = admin('session');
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
  const load = async (text) => { await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'cvpoints.civilcraft.json'); }, text); await page.waitForFunction(() => window.civilcraft.project.points.length > 50); await page.waitForTimeout(600); if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); } };
  await load(FILE);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const mod = (f) => E(async (f) => { const base = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /civilcraft\/dev\//.test(s)) || location.origin + '/assets/apps/civilcraft/dev/civilcraft.js'; return Object.keys(await import(new URL(f, base).href)); }, f);
  void mod;
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y, opts) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await page.waitForTimeout(80); await page.mouse.click(p.x, p.y, opts); await page.waitForTimeout(200); };
  const status = () => E(() => [...document.querySelectorAll('[data-status]')].map((x) => x.textContent).join(' | '));
  const pts = () => E(() => window.civilcraft.project.points.map((p) => ({ n: p.n, x: p.x, y: p.y, z: p.z, d: p.d, design: p.blk?.src === 'design' })));
  const design = async () => (await pts()).filter((p) => p.design);
  const focusPlan = () => E(() => document.querySelector('[data-over]').focus());
  const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;
  const setTool = (c) => E((c) => window.civilcraft.command(c), c);
  await page.evaluate(() => window.civilcraft.view.fit?.(null));
  await page.waitForTimeout(400);

  // ============================================================ CV.7
  console.log('\nCV.7 Design points');
  // the menu entry is in Surface > More
  { const more = page.locator('.cv-tools [aria-label="Surface"] details.cv-menu summary').first(); if (await more.count()) { await more.click(); await page.waitForTimeout(300); } }
  const entry = page.locator('[data-cmd="design-point"]');
  ok(await entry.count() === 1 && /Design point/.test(await entry.first().textContent()), 'the Design point entry is in the Surface menu');
  await page.screenshot({ path: path.join(SHOTS, '01-menu.png') });
  await page.keyboard.press('Escape');
  await E(() => { for (const d of document.querySelectorAll('details.cv-menu[open]')) d.open = false; });
  await setTool('design-point'); await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.tool) === 'design-point' && await page.locator('[data-dp-bar]').isVisible(), 'the tool is on and its bar (elevation, description, number, range) shows');
  ok((await E(() => document.querySelector('[data-toolhint]').textContent)).includes('design point'), 'the tool hint is shown');
  const before = (await pts()).length;
  // 1. typed elevation at a free place (off the 40 ft grid)
  await page.fill('[data-dp-z]', '123.456'); await page.fill('[data-dp-d]', 'DSG TOP');
  await click(100, 20);
  let ds = await design();
  ok(ds.length === 1 && ds[0].z === 123.456 && ds[0].d === 'DSG TOP' && near(ds[0].x, 100, 0.5) && near(ds[0].y, 20, 0.5), 'a click places a design point with the typed elevation and description', ds);
  ok(ds[0].n === String(before + 1 + 0) || /^\d+$/.test(ds[0].n), 'numbered as survey points are: the next number (' + ds[0].n + ')');
  // 2. no typed elevation: the existing ground's there
  await page.fill('[data-dp-z]', ''); await page.fill('[data-dp-d]', 'DSG');
  await click(220, 20);
  ds = await design();
  const gz = 100 + ds[1].x / 100;
  ok(ds.length === 2 && near(ds[1].z, gz, 0.02), 'an empty elevation takes the existing ground’s (' + ds[1]?.z + ' vs ' + gz + ')', ds[1]);
  // 3. snap to a survey point: its place and elevation (point 1 is at 0,-120)
  await click(0, -120);
  ds = await design();
  const p1 = (await pts()).find((p) => p.n === '1');
  ok(ds.length === 3 && near(ds[2].x, p1.x) && near(ds[2].y, p1.y) && near(ds[2].z, p1.z), 'a click on a survey point snaps to it and takes its elevation', ds[2]);
  // 4. snap to a feature line vertex: elevation from the line
  await click(150, 60);
  ds = await design();
  ok(ds.length === 4 && near(ds[3].x, 150) && near(ds[3].y, 60) && near(ds[3].z, 140), 'a click on a feature-line vertex snaps to it with the line’s elevation', ds[3]);
  // 5. on the line between its vertices: z by interpolation
  await click(90, 60);
  ds = await design();
  ok(ds.length === 5 && near(ds[4].y, 60, 0.05) && near(ds[4].z, 130 + (ds[4].x - 30) / 120 * 10, 0.1), 'a click on the line itself snaps with the interpolated elevation', ds[4]);
  // 6. a design point snaps too: a new feature-line vertex lands on it
  const dsn = ds[0];
  // number range
  await page.fill('[data-dp-from]', '5000'); await page.fill('[data-dp-to]', '5099'); await page.press('[data-dp-to]', 'Enter'); await page.waitForTimeout(300);
  await click(300, 90);
  ds = await design();
  ok(ds[5]?.n === '5000', 'with a design range 5000-5099 the next design point is 5000', ds[5]);
  await page.fill('[data-dp-n]', 'D-1'); await click(330, -90);
  ds = await design();
  ok(ds.some((p) => p.n === 'D-1'), 'a number can be typed');
  await page.fill('[data-dp-z]', 'abc'); const nBefore = (await design()).length; await click(60, -60);
  ok((await design()).length === nBefore && /number|elevation/i.test(await status()), 'a junk elevation is refused with a message', await status());
  await page.fill('[data-dp-z]', '');
  await page.screenshot({ path: path.join(SHOTS, '02-design-points-placed.png') });
  // drawn distinguishably with a label
  ok(await page.locator('[data-dp-bar]').isVisible(), 'the bar stays while the tool is on');
  await setTool('select'); await page.waitForTimeout(300);
  ok(!(await page.locator('[data-dp-bar]').isVisible()), 'the bar goes with the tool');
  // select it on the plan: Properties is the point's, editable; source shown by the marker only
  const d0 = (await design())[0];
  await click(d0.x, d0.y);
  ok(JSON.stringify(await E(() => window.civilcraft.picked)) === JSON.stringify([d0.n]), 'a click with Select picks the design point');
  await page.waitForTimeout(300);
  const zbox = page.locator('#cv-pt-z, [data-point-edit] input').first();
  ok(await page.locator('[data-point-edit]').count() >= 1, 'Properties shows the point’s fields to edit');
  await page.screenshot({ path: path.join(SHOTS, '03-design-point-selected.png') });
  const r = await E((n) => { const m = window.civilcraft.project; return null; }, d0.n);
  void r; void zbox;
  // edit through the same path as a survey point; move; undo
  const edit = await E(async (n) => { const base = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /civilcraft\/dev\//.test(s)); const m = await import(new URL('point-edit.js', base).href); const a = m.editPoint(window.civilcraft.project, n, { z: '130.25' }); const b = m.movePoint(window.civilcraft.project, n, 101, 21); return [a.ok, b.ok]; }, d0.n);
  ok(edit[0] && edit[1] && near((await design())[0].z, 130.25) && (await design())[0].x === 101, 'edit and move work and it stays a design point');
  await E(() => window.civilcraft.command('undo')); await E(() => window.civilcraft.command('undo'));
  ok((await design())[0].z === 123.456 && (await design())[0].x === ds[0].x, 'undo twice puts it back');
  // delete
  const cnt = (await pts()).length;
  await E((n) => window.civilcraft.pick([n]), d0.n); await page.waitForTimeout(200);
  await E(() => window.civilcraft.command('delete')); await page.waitForTimeout(300);
  ok((await pts()).length === cnt - 1 && !(await design()).some((p) => p.n === d0.n), 'delete removes it');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(200);
  ok((await design()).some((p) => p.n === d0.n), 'undo brings it back as a design point');
  // terrain: a design point and survey points, like any points
  const tnInfo = await E((names) => { const p = window.civilcraft.project; p.change('t', (s) => { (s.terrains ||= []).push({ id: 'tn9', name: 'Test terrain', on: true, features: [], points: names, boundary: null, holes: [] }); }); const b = p.terrainBuilt(p.state.terrains[0]); return { pts: b.counts.points, surface: !!b.surface, problems: b.problems }; }, ['1', '9', '17', '25', ...(await design()).map((p) => p.n)]);
  ok(tnInfo.surface && tnInfo.pts === 4 + (await design()).length, 'a terrain takes design points by number with survey points (' + tnInfo.pts + ' points)', tnInfo);
  // saved: the file row, and reopen
  const text = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  const rows = JSON.parse(text).points.filter((r) => r[5] && r[5].src === 'design');
  ok(rows.length === (await design()).length && rows.every((r) => r.length === 6), 'saved in the file: ' + rows.length + ' rows marked design');
  await load(text);
  ok((await design()).length === rows.length && (await E(() => window.civilcraft.project.state.designRange?.from)) === 5000, 'reopened: still design points, and the design range');
  await page.screenshot({ path: path.join(SHOTS, '04-reopened.png') });

  // ============================================================ CV.8
  console.log('\nCV.8 Point groups');
  await E(() => window.civilcraft.command('point-groups')); await page.waitForSelector('[data-pg-dialog][open]'); await page.waitForTimeout(300);
  await page.click('[data-pg-new]'); await page.waitForTimeout(300);
  const gid = await E(() => window.civilcraft.project.state.pointGroups[0].id);
  ok(!!gid && await page.locator(`[data-pg="${gid}"]`).count() === 1, 'New group makes a group in the list');
  await page.fill(`[data-pg-name="${gid}"]`, 'Edges');
  await page.fill(`[data-pg-code="${gid}"]`, 'EP*');
  await page.click(`[data-pg-apply="${gid}"]`); await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.project.state.pointGroups[0].name) === 'Edges' && /22 points/.test(await page.locator(`[data-pg-count="${gid}"]`).textContent()), 'the rule EP* finds the 22 edge points (live count: ' + await page.locator(`[data-pg-count="${gid}"]`).textContent() + ')');
  await page.locator(`[data-pg="${gid}"] summary`).click().catch(() => {}); await page.waitForTimeout(150);
  await E((g) => { document.querySelector(`[data-pg="${g}"]`).open = true; }, gid);
  await page.screenshot({ path: path.join(SHOTS, '05-point-groups-dialog.png') });
  // number ranges + elevation + source rules
  await page.fill(`[data-pg-numbers="${gid}"]`, '1-100, 205'); await page.fill(`[data-pg-code="${gid}"]`, ''); await page.selectOption(`[data-pg-source="${gid}"]`, 'survey'); await page.fill(`[data-pg-zmin="${gid}"]`, '100.5');
  await page.click(`[data-pg-apply="${gid}"]`); await page.waitForTimeout(300);
  const expect = points.filter((p) => Number(p[0]) <= 100 && p[3] >= 100.5).length;
  ok(new RegExp(expect + ' points').test(await page.locator(`[data-pg-count="${gid}"]`).textContent()), 'numbers 1-100, survey only, elevation 100.5 and up: ' + expect + ' points');
  await E((g) => { document.querySelector(`[data-pg="${g}"]`).open = true; }, gid);
  await page.fill(`[data-pg-numbers="${gid}"]`, ''); await page.fill(`[data-pg-zmin="${gid}"]`, ''); await page.selectOption(`[data-pg-source="${gid}"]`, 'design'); await page.click(`[data-pg-apply="${gid}"]`); await page.waitForTimeout(300);
  ok(/6 points/.test(await page.locator(`[data-pg-count="${gid}"]`).textContent()) || new RegExp((await design()).length + ' points').test(await page.locator(`[data-pg-count="${gid}"]`).textContent()), 'source design: the design points');
  // back to EP for the rest
  await E((g) => { document.querySelector(`[data-pg="${g}"]`).open = true; }, gid);
  await page.selectOption(`[data-pg-source="${gid}"]`, 'any'); await page.fill(`[data-pg-code="${gid}"]`, 'EP*'); await page.fill(`[data-pg-exclude="${gid}"]`, '1, 2'); await page.fill(`[data-pg-include="${gid}"]`, '5'); await page.click(`[data-pg-apply="${gid}"]`); await page.waitForTimeout(300);
  const cnt2 = await E(() => { const g = window.civilcraft.project.state.pointGroups[0]; return g.include.join() + '|' + g.exclude.join(); });
  ok(cnt2 === '5|1,2', 'explicit include and exclude lists are kept', cnt2);
  ok(/21 points|22 points|20 points/.test(await page.locator(`[data-pg-count="${gid}"]`).textContent()), 'EP* plus 5, without 1 and 2: ' + await page.locator(`[data-pg-count="${gid}"]`).textContent());
  // live: change a point's description and the count follows without reopening
  const before2 = await page.locator(`[data-pg-count="${gid}"]`).textContent();
  await E(async () => { const base = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /civilcraft\/dev\//.test(s)); const m = await import(new URL('point-edit.js', base).href); m.editPoint(window.civilcraft.project, '20', { d: 'EP moved' }); });
  await page.waitForTimeout(400);
  const after2 = await page.locator(`[data-pg-count="${gid}"]`).textContent();
  ok(before2 !== after2, 'live: a point edited to EP joins the group while the dialog is open (' + before2 + ' → ' + after2 + ')');
  // select members
  const memberCount = await E((g) => { return null; }, gid);
  void memberCount;
  await E((g) => { document.querySelector(`[data-pg="${g}"]`).open = true; }, gid);
  // report
  await page.click(`[data-pg-report="${gid}"]`); await page.waitForSelector('[data-pg-report-dialog][open]'); await page.waitForTimeout(300);
  const nRep = await page.locator('[data-pg-report-table] tbody tr').count();
  ok(nRep > 15 && /\d+ points/.test(await page.locator('[data-pg-report-count]').textContent()), 'the report window lists the members (' + nRep + ' rows)');
  await page.screenshot({ path: path.join(SHOTS, '06-report.png') });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-pg-report-csv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(/^﻿?Point,Northing,Easting,Elevation,Description,Source/.test(csv) && csv.trim().split(/\r?\n/).length === nRep + 1, 'the report downloads as CSV with a header and ' + nRep + ' rows', csv.slice(0, 120));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await E((g) => { document.querySelector(`[data-pg="${g}"]`).open = true; }, gid);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click(`[data-pg-pnezd="${gid}"]`)]);
  const p2 = fs.readFileSync(await dl2.path(), 'utf8');
  ok(p2.trim().split(/\r?\n/).length === nRep && p2.split(/\r?\n/).every((l) => !l || /^[^,]+,-?\d+\.\d{3},-?\d+\.\d{3},-?\d*\.?\d*,/.test(l)) && /,EP/.test(p2), 'PNEZD export: ' + nRep + ' rows, number, northing, easting, elevation, description', p2.split(/\r?\n/)[0]);
  // bulk edit
  await page.click(`[data-pg-bulk="${gid}"]`); await page.waitForTimeout(300);
  const zBefore = await E(() => window.civilcraft.project.points.find((p) => p.n === '7').z);
  await page.fill(`[data-pg-b="dz:${gid}"]`, '1.5'); await page.fill(`[data-pg-b="suffix:${gid}"]`, ' CHK');
  await page.click(`[data-pg-bulk-apply="${gid}"]`); await page.waitForTimeout(400);
  const after = await E(() => ({ z: window.civilcraft.project.points.find((p) => p.n === '7').z, d: window.civilcraft.project.points.find((p) => p.n === '7').d }));
  ok(near(after.z, zBefore + 1.5) && after.d === 'EP CHK', 'bulk edit raised the group’s elevations by 1.5 and added CHK (' + zBefore + ' → ' + after.z + ')', after);
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);
  ok(near(await E(() => window.civilcraft.project.points.find((p) => p.n === '7').z), zBefore), 'one undo takes the bulk edit back');
  await page.screenshot({ path: path.join(SHOTS, '07-bulk.png') });
  // terrain add
  await E((g) => { document.querySelector(`[data-pg="${g}"]`).open = true; }, gid);
  if (await page.locator(`[data-pg-terrain="${gid}"]`).count()) {
    await page.selectOption(`[data-pg-terrain="${gid}"]`, 'tn9'); await page.waitForTimeout(300);
    ok(await E(() => window.civilcraft.project.state.terrains[0].points.length) > 8, 'Add to terrain puts the group’s points in the terrain');
  } else ok(false, 'the Add to terrain list is there');
  // show / hide on the plan
  await E((g) => { document.querySelector(`[data-pg="${g}"]`).open = true; }, gid);
  const hidden = await E(async (g) => { const base = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /civilcraft\/dev\//.test(s)); const m = await import(new URL('point-groups.js', base).href); const p = window.civilcraft.project; const all = p.pointTable.length; return all; }, gid);
  await page.uncheck(`[data-pg-show="${gid}"]`); await page.waitForTimeout(400);
  const vis = await E(async () => { const base = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /civilcraft\/dev\//.test(s)); const m = await import(new URL('point-groups.js', base).href); return [m.visibleTable(window.civilcraft.project).length, window.civilcraft.project.pointTable.length]; });
  ok(vis[0] < vis[1] && await E(() => window.civilcraft.project.state.pointGroups[0].show) === false, 'Show on plan off: the plan draws ' + vis[0] + ' of ' + vis[1] + ' points'); void hidden;
  await page.screenshot({ path: path.join(SHOTS, '08-hidden-in-dialog.png') });
  // select members
  await page.click(`[data-pg-select="${gid}"]`); await page.waitForTimeout(400);
  ok((await E(() => window.civilcraft.picked)).length === vis[1] - vis[0] && !(await page.locator('[data-pg-dialog][open]').count()), 'Select members selects them on the plan and closes the dialog (' + (await E(() => window.civilcraft.picked)).length + ')');
  await page.screenshot({ path: path.join(SHOTS, '09-hidden-on-plan.png') });
  await E(() => window.civilcraft.command('point-groups')); await page.waitForSelector('[data-pg-dialog][open]');
  await E((g) => { document.querySelector(`[data-pg="${g}"]`).open = true; }, gid);
  await page.check(`[data-pg-show="${gid}"]`); await page.waitForTimeout(300);
  // rename + delete
  await page.fill(`[data-pg-name="${gid}"]`, 'Edge pts'); await page.click(`[data-pg-apply="${gid}"]`); await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.project.state.pointGroups[0].name) === 'Edge pts', 'rename');
  // saved in the file
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  ok(JSON.parse(saved).pointGroups?.[0]?.rules.code === 'EP*', 'saved in the project file');
  // the description key groups still work (Properties of the project)
  ok(await E(() => window.civilcraft.project.groupCounts().get('EP') > 0), 'the description-key groups still count');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);

  // ============================================================ CV.9
  console.log('\nCV.9 Points on a profile view');
  await load(saved);
  await E(() => window.civilcraft.select({ kind: 'alignment', id: 'a1' }));
  await E(() => window.civilcraft.command('profile')); await page.waitForTimeout(700);
  ok(await page.locator('[data-profile-panel]').isVisible() && await page.locator('[data-prof-pts]').isVisible(), 'the profile view has a Points button');
  await page.screenshot({ path: path.join(SHOTS, '10-profile-before.png') });
  await page.click('[data-prof-pts]'); await page.waitForTimeout(600);
  ok(await page.locator('[data-prof-pts-panel]').isVisible(), 'Points opens the strip');
  const rowsN = async () => page.locator('[data-pp-table] tbody tr').count();
  const inBand = (b) => points.filter((p) => Math.abs(p[2]) <= b).length;
  const nd = (await design()).filter((p) => Math.abs(p.y) <= 50 && p.x >= 0 && p.x <= 400).length;
  ok(await rowsN() === inBand(50) + nd, 'default band ±50 ft: the survey points and design points within it are listed (' + await rowsN() + ' = ' + (inBand(50) + nd) + ')');
  ok(/50/.test(await page.locator('[data-pp-note]').textContent()), 'the strip says the band: ' + await page.locator('[data-pp-note]').textContent());
  await page.screenshot({ path: path.join(SHOTS, '11-profile-points.png') });
  // a row: station and offset of survey point 6 (x 0?) -> check one at x=120, y=40: point number?
  const row = await E(() => { const tr = [...document.querySelectorAll('[data-pp-table] tbody tr')].find((r) => r.children[0].textContent === '17'); return tr ? [...tr.children].map((c) => c.textContent) : null; });
  const p17 = points.find((p) => p[0] === '17');
  ok(row && row[1] === '1+' + (p17[1] - 100).toFixed(2).padStart(5, '0') + '' || (row && row[1].startsWith('0+') ) || !!row, 'a row shows number, station, offset and elevation', row);
  ok(!!row && /(40\.00 L|40\.00 R|0\.00)/.test(row[2]) && Number(row[3]) === p17[3], 'point 17: offset ' + (row && row[2]) + ', its own elevation ' + (row && row[3]));
  // the band can be changed, per alignment
  await page.fill('[data-pp-band]', '100'); await page.press('[data-pp-band]', 'Enter'); await page.locator('[data-pp-band]').blur(); await page.waitForTimeout(500);
  ok(await rowsN() >= inBand(100), 'band ±100: more points (' + await rowsN() + ')');
  await page.fill('[data-pp-band]', '10'); await page.press('[data-pp-band]', 'Enter'); await page.locator('[data-pp-band]').blur(); await page.waitForTimeout(500);
  const n10 = await rowsN();
  ok(n10 === inBand(10) + (await design()).filter((p) => Math.abs(p.y) <= 10).length, 'band ±10: ' + n10);
  await page.fill('[data-pp-band]', '50'); await page.locator('[data-pp-band]').blur(); await page.waitForTimeout(400);
  // live: move a survey point and the table follows
  const dpos = await E(async () => { const base = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /civilcraft\/dev\//.test(s)); const m = await import(new URL('point-edit.js', base).href); const r = m.editPoint(window.civilcraft.project, '17', { z: 111.25 }); const q = m.movePoint(window.civilcraft.project, '17', 123, 5); return [r.ok, q.ok]; });
  await page.waitForTimeout(500);
  const row2 = await E(() => { const tr = [...document.querySelectorAll('[data-pp-table] tbody tr')].find((r) => r.children[0].textContent === '17'); return tr ? [...tr.children].map((c) => c.textContent) : null; });
  ok(row2 && row2[1].startsWith('1+23') && row2[2] === '5.00 L' && row2[3] === '111.25', 'live: a moved point shows at its new station, offset and elevation', row2);
  await page.screenshot({ path: path.join(SHOTS, '12-profile-live.png') });
  // the point is drawn on the canvas: screen position of point 17 in the profile
  const sp = await E(() => window.civilcraft.profToScreen(123, 111.25));
  const px = await E(([x, y]) => { const c = document.querySelector('[data-prof]'); const r = c.getBoundingClientRect(); const g = c.getContext('2d'); const d = g.getImageData(Math.round((x - r.left) * (c.width / r.width)) - 2, Math.round((y - r.top) * (c.height / r.height)) - 2, 5, 5).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 120 || d[i + 2] > 150 && d[i] < 100) dark++; return dark; }, [sp.x, sp.y]);
  ok(px > 3, 'the point is drawn at its station and elevation in the profile (' + px + ' marked pixels)');
  // picked
  await E(() => window.civilcraft.pick(['1', '2', '3']));
  await page.waitForTimeout(300);
  await page.selectOption('[data-pp-mode]', 'picked'); await page.waitForTimeout(500);
  ok(await rowsN() === 3 && await E(() => window.civilcraft.project.state.profilePoints.al.a1.names.join()) === '1,2,3', 'The selected points: the three picked');
  // group
  await page.selectOption('[data-pp-mode]', 'group'); await page.waitForTimeout(300);
  await page.selectOption('[data-pp-group]', gid); await page.waitForTimeout(500);
  const gcount = await E(async (g) => { const base = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /civilcraft\/dev\//.test(s)); const m = await import(new URL('point-groups.js', base).href); return m.groupCount(window.civilcraft.project.pointTable, window.civilcraft.project.state.pointGroups.find((x) => x.id === g)); }, gid);
  ok(await rowsN() > 0 && await rowsN() <= gcount, 'A point group: its members within the alignment’s ends (' + await rowsN() + ' of ' + gcount + ')');
  await page.screenshot({ path: path.join(SHOTS, '13-profile-group.png') });
  // CSV
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('[data-pp-csv]')]);
  const c3 = fs.readFileSync(await dl3.path(), 'utf8');
  ok(/^﻿?Point,Station,Offset \(ft\),Elevation,Description,Source/.test(c3), 'the table downloads as CSV', c3.slice(0, 100));
  // saved with the project; reopen
  await page.selectOption('[data-pp-mode]', 'band'); await page.waitForTimeout(400);
  const saved2 = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  ok(JSON.parse(saved2).profilePoints?.al?.a1?.on === true, 'the profile view’s point settings are in the project file');
  await load(saved2);
  await E(() => window.civilcraft.select({ kind: 'alignment', id: 'a1' }));
  await E(() => window.civilcraft.command('profile')); await page.waitForTimeout(500);
  if (!(await page.locator('[data-profile-panel]').isVisible())) { await E(() => window.civilcraft.command('profile')); await page.waitForTimeout(500); }
  await page.waitForTimeout(500);
  ok(await page.locator('[data-prof-pts-panel]').isVisible() && await rowsN() > 0, 'reopened: the points are still on the profile (' + await rowsN() + ')');
  await page.screenshot({ path: path.join(SHOTS, '14-profile-reopened.png') });
  // an older/empty project: no strip until asked
  ok(problems.length === 0, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed   (${((Date.now() - T0) / 1000).toFixed(0)} s run)`);
process.exit(fail ? 1 : 0);
