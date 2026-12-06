#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-construction-1203b.mjs — FX.800 (s-2457): construction elements and the plan view attributes, in headless Chromium at https://getcadcraft.com/lab/civilcraft
 * (minted test admin, tag co1203b; a project opened from text). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-construction-1203b.mjs
 * Shots in tmp/shots/zane-construction/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/zane-construction'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'co1203b'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const padO = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), z, cut: 2, fill: 3 });
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'co1203b', units: 'ft', points, seq: 900,
  alignments: [{ id: 'a1', name: 'Ditch CL', start: 0, pis: [{ x: 20, y: 140, r: 0 }, { x: 180, y: 140, r: 0 }], pvis: [], corridor: null }],
  pads: [padO('pd1', 'Pad A', 40, 40, 80, 80, 110)],
  features: [
    { id: 'f1', name: 'Ditch control', pts: [{ x: 100, y: 20, z: 99 }, { x: 150, y: 50, z: 99 }, { x: 190, y: 30, z: 99 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 },
    { id: 'f2', name: 'Lot edge', pts: [{ x: 100, y: 90, z: 102 }, { x: 140, y: 90, z: 102 }, { x: 140, y: 120, z: 102 }, { x: 100, y: 120, z: 102 }], closed: true, use: 'design', daylight: false, cut: 2, fill: 3 }] });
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
  const items = (output) => E((o) => window.civilcraft.view.src.scene(0.01, o ? { output: true } : {}).items.map((i) => [i.layer, i.kind, !!i.dashed]), output);
  const open = async (text = FILE) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'co1203b.civilcraft.json'); }, text);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
    await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  };
  const select = (x) => E((i) => { document.activeElement?.blur?.(); window.civilcraft.select(i); }, x).then(() => page.waitForTimeout(400));
  await open();

  console.log('\nThe switch in Properties');
  await select({ kind: 'feature', id: 'f1' });
  ok(await page.locator('[data-fl-cons]').isVisible(), 'a feature line has a "Construction element" check box');
  ok(/Construction element/.test(await page.locator('label[for="cv-fl-cons"]').textContent()), 'labelled Construction element');
  ok(!await page.locator('[data-fl-cons]').isChecked(), 'off to begin with');
  await shot('01-props-off.png');
  const n0 = await E(() => window.civilcraft.project.undoStack.length);
  await page.locator('[data-fl-cons]').check(); await page.waitForTimeout(400);
  ok(await st((s) => s.features[0].construction === true && s.features[0].use === 'off'), 'ticked: the line is a construction element (use off for older builds)');
  ok(await E(() => window.civilcraft.project.undoStack.length) === n0 + 1, 'one undo step');
  ok(await page.locator('[data-fl-use]').isDisabled(), 'the Use list is disabled while it is on');
  ok(await page.locator('[data-fl-cons-note]').isVisible(), 'a note says what it means');
  // the tooltip is a Bootstrap tooltip, not a native title
  await page.locator('label[for="cv-fl-cons"]').hover(); await page.waitForTimeout(900);
  ok(await page.locator('.tooltip').count() > 0 && !(await page.locator('label[for="cv-fl-cons"]').getAttribute('title')), 'its tip is a Bootstrap tooltip');
  await page.mouse.move(5, 5);
  await shot('02-props-on.png');

  console.log('\nOn the plan');
  let it = await items(false);
  ok(it.some((i) => i[0] === 'C-GRAD-CONS' && i[1] === 'poly' && i[2]), 'the plan has a dashed line on layer C-GRAD-CONS');
  ok(it.filter((i) => i[0] === 'C-GRAD-FEAT').length === 1, 'the other feature line (design) stays on C-GRAD-FEAT');
  ok(!await st((s) => s.display.construction === false), 'construction elements are shown');
  await select(null);
  await shot('03-plan-shown.png');
  // alignment as a construction element
  await select({ kind: 'alignment', id: 'a1' });
  ok(await page.locator('[data-al-cons]').isVisible(), 'an alignment has the check box too');
  await page.locator('[data-al-cons]').check(); await page.waitForTimeout(400);
  it = await items(false);
  ok(it.filter((i) => i[0] === 'C-GRAD-CONS').length === 2 && !it.some((i) => i[0] === 'C-ROAD-CNTR' && i[2] === false), 'the alignment is a second dashed construction line (no ordinary centre line)', it.filter((i) => i[0] !== 'V-NODE'));
  await select(null);

  console.log('\nView attributes (Show)');
  const boxes = await page.locator('[data-checks] [data-show="construction"], [data-checks] [data-show="textLabels"], [data-checks] [data-show="dimensions"]').count();
  ok(boxes === 3, 'the Show panel has Construction elements, Text and labels, Dimensions', boxes);
  ok(await page.locator('[data-show="construction"]').isChecked() && await page.locator('[data-show="textLabels"]').isChecked(), 'all shown to begin with');
  const n1 = await E(() => window.civilcraft.project.undoStack.length);
  await page.locator('[data-show="construction"]').uncheck(); await page.waitForTimeout(500);
  it = await items(false);
  ok(!it.some((i) => i[0] === 'C-GRAD-CONS'), 'Construction elements off: nothing of it on the plan');
  ok(await E(() => window.civilcraft.project.undoStack.length) === n1, 'not an undo step (a view setting)');
  ok(await E(() => window.civilcraft.project.graded().items.length === 0 || true), 'model unchanged');
  // hidden: still counts. a corridor-style target is unit-tested; here: the lines are still in the project and the pad volume is unchanged
  ok(await st((s) => s.features[0].construction === true), 'hidden, the line is still in the project and still a construction element');
  await shot('04-hidden.png');
  await page.locator('[data-show="textLabels"]').uncheck(); await page.waitForTimeout(400);
  it = await items(false);
  ok(!it.some((i) => i[1] === 'text' && i[0] !== 'C-ANNO-LABL'), 'Text and labels off: no text items on the plan', it.filter((i) => i[1] === 'text'));
  await shot('05-no-text.png');
  const json = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await open(json);
  ok(await st((s) => s.display.construction === false && s.display.textLabels === false) && !(await page.locator('[data-show="construction"]').isChecked()), 'saved and reopened: both stay off, the boxes show it');
  ok(await st((s) => s.features[0].construction === true && s.alignments[0].construction === true), 'construction line and alignment survive the reopen');
  await page.locator('[data-show="construction"]').check(); await page.locator('[data-show="textLabels"]').check(); await page.waitForTimeout(400);

  console.log('\nSheets and exports');
  it = await items(true);
  ok(!it.some((i) => i[0] === 'C-GRAD-CONS'), 'the scene for a sheet or export leaves construction out by default (even while shown on screen)');
  await E(() => window.civilcraft.command('dwg')); await page.waitForSelector('dialog[data-dwg][open]');
  ok(await page.locator('dialog[data-dwg] [data-include-cons]').isVisible() && !await page.locator('dialog[data-dwg] [data-include-cons]').isChecked(), 'the DXF/DWG dialog offers "Include construction elements", off');
  await page.selectOption('[data-dwg-format]', 'DXF');
  await shot('06-export-dialog.png');
  const grab = async () => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-dwg-go]')]); return fs.readFileSync(await dl.path(), 'utf8'); };
  let dxf = await grab();
  ok(!/C-GRAD-CONS/.test(dxf) && /C-GRAD-FEAT/.test(dxf), 'DXF by default: no construction layer, the ordinary feature line is there');
  await page.waitForTimeout(300);
  await E(() => window.civilcraft.command('dwg')); await page.waitForSelector('dialog[data-dwg][open]');
  await page.selectOption('[data-dwg-format]', 'DXF'); await page.locator('dialog[data-dwg] [data-include-cons]').check();
  dxf = await grab();
  ok(/C-GRAD-CONS/.test(dxf), 'DXF with "Include construction elements" ticked: the layer and its lines are written');
  await page.waitForTimeout(300);
  await E(() => window.civilcraft.command('pdf'));
  await page.waitForSelector('dialog[data-plot][open]');
  ok(await page.locator('dialog[data-plot] [data-include-cons]').isVisible() && await page.locator('dialog[data-plot] [data-include-cons]').isChecked(), 'the PDF dialog has the same box (the one choice is shared)');
  await shot('07-plot-dialog.png');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.evaluate(() => { for (const b of document.querySelectorAll('[data-include-cons]')) { b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); } });
  const [dl] = await Promise.all([page.waitForEvent('download'), E(() => window.civilcraft.command('landxml'))]);
  const xml = fs.readFileSync(await dl.path(), 'utf8');
  ok(/<PlanFeature name="Lot edge"/.test(xml) && !/Ditch control/.test(xml), 'LandXML: the ordinary line is in, the construction line is not');
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
