#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-civ-boundary-1211.mjs — FX.1072 (s-2672): Remove boundary and Extract boundary on the real page: the buttons on the Surfaces tab, the typed commands, Extract on a
 * surface that has a boundary (says so, does nothing), Extract on one with none (the outer triangle edge, ONE undo step), Edit boundary takes a corner out, Remove boundary
 * (ONE undo step, the surface triangulated again to its own limits), saved surface edits that no longer fit are kept, an L-shaped site with a longest edge, a surface in
 * pieces (asks), a terrain (its menu), save and reopen. Headless Chromium at https://getcadcraft.com/lab/civilcraft (minted test admin, tag civbd1211). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-civ-boundary-1211.mjs [--pro]
 * Shots in tmp/shots/msg1211-civ-boundary/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const PRO = process.argv.includes('--pro');
const SHOTS = path.join(REPO, 'tmp/shots/msg1211-civ-boundary'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 0.6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civbd1211'], { encoding: 'utf8' }) || '{}');
const grid = (keep) => { const pts = []; let n = 1; for (let x = 0; x <= 100; x += 10) for (let y = 0; y <= 100; y += 10) if (keep(x, y)) pts.push([String(n++), x, y, 100 + 0.02 * x + 0.01 * y, 'G']); return pts; };
const proj = (name, pts, surface = {}, extra = {}) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points: pts, seq: 900, alignments: [], pads: [], features: [], surface: { name: 'EG', groups: {}, breaklines: [], boundary: null, maxEdge: 0, tin: null, descKeys: [], lineCodes: {}, ...surface }, ...extra });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft' + (PRO ? '?workspace=pro-cad1' : ''), { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, (PRO ? 'pro-' : '') + n) });
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 20); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
    await E(() => { window.civilcraft.setTool('select'); window.civilcraft.select(null); window.civilcraft.command('fit'); }); await page.waitForTimeout(400);
  };
  const state = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project), fn.toString());
  const status = () => E(() => document.querySelector('[data-status]')?.textContent || '');
  const steps = () => state((p) => p.undoStack.length);
  const cmd = async (c) => { await E((x) => window.civilcraft.command(x), c); await page.waitForTimeout(500); };

  console.log('\nThe buttons and the typed commands');
  await open(proj('civbd-a', grid((x, y) => y <= 80)), 'civbd-a.civilcraft.json');
  const inToolbar = await E(() => ['remove-boundary', 'extract-boundary'].map((c) => !!document.querySelector(`[data-cmd="${c}"]`)));
  ok(inToolbar.every(Boolean), 'both commands have a button or menu item in the page', inToolbar);
  ok(await state((p) => !p.state.surface.boundary), 'the ground has no boundary to begin with');
  const area0 = await state((p) => p.eg().surface.stats().area2d), nT0 = await state((p) => p.eg().surface.nT);
  console.log('\nRemove boundary with none');
  const s0 = await steps();
  await cmd('remove-boundary');
  ok(/no boundary/i.test(await status()) && await steps() === s0, 'Remove boundary on a surface with none says so and changes nothing', await status());
  console.log('\nExtract boundary');
  await cmd('extract-boundary');
  const b = await state((p) => p.state.surface.boundary);
  ok(b && b.length === 4 && await steps() === s0 + 1, 'Extract boundary: a boundary of 4 corners, ONE undo step', [b?.length, await steps() - s0]);
  ok(await state((p) => { const s = p.eg().surface; return s.nT; }) === nT0 && near(await state((p) => p.eg().surface.stats().area2d), area0, 1e-3), 'the surface is the same as before (' + nT0 + ' triangles)');
  ok(await E(() => window.civilcraft.sel?.kind) === 'sboundary', 'the new boundary is selected, ready for Edit boundary');
  ok(await page.locator('[data-sb-row]').count() === 4, 'its corners are listed in Properties');
  await shot('01-extracted.png');
  const s1 = await steps();
  await cmd('extract-boundary');
  ok(/already has a boundary/i.test(await status()) && await steps() === s1, 'Extract boundary with a boundary present says so and does nothing', await status());
  console.log('\nEdit boundary adds and removes corners');
  await page.click('[data-sb-add]'); await page.waitForTimeout(150);
  await E(() => window.civilcraft.setTool('select'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const grown = await state((p) => { const bb = p.state.surface.boundary; return bb.length; });
  await E(() => { const p = window.civilcraft.project; p.change('add', (s) => { const bb = s.surface.boundary; bb.splice(1, 0, { x: (bb[0].x + bb[1].x) / 2, y: (bb[0].y + bb[1].y) / 2 }); }); window.civilcraft.select({ kind: 'sboundary' }); });
  await page.waitForTimeout(400);
  const nRows = await page.locator('[data-sb-row]').count();
  await page.click('[data-sb-remove="1"]'); await page.waitForTimeout(300);
  ok(await page.locator('[data-sb-row]').count() === nRows - 1, 'a corner can be taken out of the extracted boundary (a corner added on a side, then removed)', [grown, nRows]);
  console.log('\nRemove boundary');
  await E(() => window.civilcraft.undo?.() ?? window.civilcraft.project.undo()); await page.waitForTimeout(200);
  const s2 = await steps();
  await cmd('remove-boundary');
  ok(await state((p) => !p.state.surface.boundary) && await steps() === s2 + 1, 'Remove boundary: no boundary, ONE undo step');
  ok(await state((p) => p.eg().surface.nT) === nT0, 'the surface is triangulated to its own limits again');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(200);
  ok(await state((p) => !!p.state.surface.boundary), 'one undo brings the boundary back');
  await E(() => window.civilcraft.project.redo()); await page.waitForTimeout(200);
  console.log('\nSaved surface edits');
  await E(() => window.civilcraft.project.change('edit', (s) => { (s.surface.edits ||= []).push({ k: 'add', x: 95, y: 75, z: 130 }); }));
  const st0 = await state((p) => p.eg().report?.edits?.[0]?.state);
  await cmd('extract-boundary'); await E(() => window.civilcraft.project.change('shrink', (s) => { s.surface.boundary = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 80 }, { x: 0, y: 80 }]; }));
  const st1 = await state((p) => p.eg().report?.edits?.[0]?.state);
  ok(await state((p) => p.state.surface.edits.length) === 1 && st1 !== 'applied', 'an edit that no longer fits is kept and shown as such: ' + st1);
  await cmd('remove-boundary');
  ok(await state((p) => p.eg().report?.edits?.[0]?.state) === st0, 'after Remove boundary it fits again: ' + st0);
  const savedEdits = await state((p) => JSON.stringify(p.toJSON()));
  await open(savedEdits, 'civbd-a2.civilcraft.json');
  ok(await state((p) => !p.state.surface.boundary && p.state.surface.edits.length === 1), 'save and reopen: the edit is still there, no boundary');

  console.log('\nAn L-shaped site with a longest edge');
  await open(proj('civbd-l', grid((x, y) => !(x >= 50 && y >= 50)), { maxEdge: 15 }), 'civbd-l.civilcraft.json');
  const lA = await state((p) => p.eg().surface.stats().area2d), lT = await state((p) => p.eg().surface.nT);
  await cmd('extract-boundary');
  const lb = await state((p) => p.state.surface.boundary);
  ok(lb && lb.length >= 6 && lb.length <= 9 && near(await state((p) => p.eg().surface.stats().area2d), lA, 1e-3) && await state((p) => p.eg().surface.nT) === lT, 'the L: its own outline (' + lb?.length + ' corners), not the bounding box; the surface is unchanged (' + lT + ' triangles, ' + lA.toFixed(0) + ' sq ft)');
  await shot('02-l-shape.png');
  const saved = await state((p) => JSON.stringify(p.toJSON()));
  await open(saved, 'civbd-l2.civilcraft.json');
  ok(await state((p) => p.state.surface.boundary?.length) === lb.length, 'save and reopen: the boundary is kept');

  console.log('\nA surface in pieces');
  await open(proj('civbd-p', grid((x, y) => (x <= 30 && y <= 30) || (x >= 70 && y >= 70) || (x <= 30 && y >= 70)), { maxEdge: 15 }), 'civbd-p.civilcraft.json');
  const sp = await steps();
  await E(() => window.civilcraft.command('extract-boundary')); await page.waitForTimeout(600);
  const dlg = await page.locator('dialog[open], [role="dialog"]').first().textContent().catch(() => '');
  ok(/separate pieces/.test(dlg || '') && await steps() === sp, 'it asks first: the boundary would keep one piece', (dlg || '').slice(0, 120));
  await shot('03-pieces-ask.png');
  await page.locator('dialog[open] button', { hasText: /Cancel/i }).first().click().catch(() => {}); await page.waitForTimeout(300);
  ok(await steps() === sp && await state((p) => !p.state.surface.boundary), 'Cancel changes nothing');

  console.log('\nA terrain (its menu)');
  const line = (id, name, y) => ({ id, name, pts: [0, 25, 50, 75, 100].map((x) => ({ x, y, z: 100 + x * 0.01 + y * 0.02 })), closed: false, use: 'off', daylight: false, cut: 2, fill: 2 });
  await open(proj('civbd-t', grid((x, y) => y <= 40), {}, { features: [line('f1', 'South', 0), line('f2', 'Middle', 30), line('f3', 'North', 60)], terrains: [{ id: 'tn1', name: 'Pad area', on: true, features: ['f1', 'f2', 'f3'], points: [], boundary: null, holes: [] }] }), 'civbd-t.civilcraft.json');
  await cmd('terrains'); await page.waitForSelector('[data-tn-explorer][open]'); await page.waitForTimeout(300);
  await page.click('[data-tn-menu="tn1"]'); await page.waitForSelector('[data-tn-popup]');
  ok(await page.locator('[data-tn-act="boundary-extract"]').count() === 1 && await page.locator('[data-tn-act="boundary-remove"]').isDisabled(), 'the terrain menu offers Extract boundary, and Remove boundary is off while there is none');
  const st = await steps();
  await page.click('[data-tn-act="boundary-extract"]'); await page.waitForTimeout(600);
  ok(await state((p) => { const tn = p.state.terrains[0]; const f = p.state.features.find((x) => x.id === tn.boundary); return !!f && f.closed && f.pts.length >= 3; }) && await steps() === st + 1, 'Extract boundary on the terrain: a closed feature line is its boundary, ONE undo step');
  await shot('04-terrain.png');
  await page.click('[data-tn-menu="tn1"]'); await page.waitForSelector('[data-tn-popup]');
  ok(await page.locator('[data-tn-act="boundary-extract"]').isDisabled(), 'with a boundary present Extract is off');
  await page.click('[data-tn-act="boundary-remove"]'); await page.waitForTimeout(500);
  ok(await state((p) => !p.state.terrains[0].boundary && p.state.features.length === 4), 'Remove boundary: the terrain has none, the line stays in the drawing');
} catch (e) { fail++; console.log('  FAIL threw: ' + e.message); }
finally { await browser.close(); admin('down'); }
if (problems.length) { console.log('\nproblems:'); for (const p of problems.slice(0, 10)) console.log('  ' + p); }
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + Math.round((Date.now() - T0) / 1000) + ' s');
process.exit(fail ? 1 : 0);
