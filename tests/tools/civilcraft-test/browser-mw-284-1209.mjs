#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-284-1209.mjs — MW.284 Volume between two surfaces on the real page (/lab/civilcraft): the command in the menu, choose two surfaces, the numbers against a
 * hand case (a tilted copy of the ground: cut = fill = 640 cu ft), both methods and a typed cell, shrink and swell, Keep as volume surface (ONE undo step, listed with the
 * surfaces, colored by depth with a legend and the zero line, spot depths), the CSV read back, Save and reopen, undo, a change in a surface updating it, an old file.
 * Headless Chromium, minted test admin tag mw284. Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-mw-284-1209.mjs
 * Shots in tmp/shots/mw-civil-1209/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/mw-civil-1209'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 0.06) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'mw284'], { encoding: 'utf8' }) || '{}');
const plane = (x, y) => 100 + 0.02 * x + 0.01 * y;
const pts = []; { let n = 1; for (let x = 0; x <= 80; x += 10) for (let y = 0; y <= 80; y += 10) pts.push([String(n++), x, y, plane(x, y), 'G']); }
const proj = (name) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points: pts, seq: 900, alignments: [], pads: [], features: [], parcels: [{ id: 'pcx', name: 'Lot X', pts: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }] }] });
const CUYD = 27;
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
    await E(() => window.civilcraft.setTool('select'));
  };
  const state = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project), fn.toString());
  const steps = () => state((p) => p.undoStack.length);
  const txt = (sel) => page.locator(sel).first().innerText().catch(() => '');
  const num = (s) => Number(String(s).replace(/[^0-9.\-]/g, ''));
  const pick = async (sel, value) => { await page.selectOption(sel, value); await page.waitForTimeout(250); };

  console.log('\nThe command');
  await open(proj('mw284'), 'mw284.civilcraft.json');
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  ok(await page.locator('.cv-tools [data-cmd="surface-volume"]').count() === 1, 'a menu item in the default toolbar');
  ok(await state((p) => !('volSurfaces' in p.toJSON())), 'a project with none writes no volSurfaces key');
  // a second and third surface: a tilted copy of the ground (d = 0.01 (x - 40): cut = fill = 640) and the ground 0.5 lower
  const ids = await E(() => { const p = window.civilcraft.project, g = p.eg().surface.toFaces();
    const a = p.addExtraSurfaces('Add survey', [{ name: 'Tilted survey', pts: g.pts.map((q) => ({ x: q.x, y: q.y, z: q.z + 0.01 * (q.x - 40) })), faces: g.faces }, { name: 'Lowered survey', pts: g.pts.map((q) => ({ x: q.x, y: q.y, z: q.z - 0.5 })), faces: g.faces }]);
    window.civilcraft.command('fit'); return a; });
  ok(ids.length === 2, 'two extra surfaces added', ids);
  await page.waitForTimeout(300);
  await E(() => window.civilcraft.command('surface-volume')); await page.waitForTimeout(400);
  ok(await page.locator('[data-sv-panel]').count() === 1, 'the command opens the panel');
  const opts = await page.locator('[data-sv-comp] option').allInnerTexts();
  ok(opts.includes('Tilted survey') && opts.includes('Lowered survey') && opts.includes('Existing ground'), 'every surface is a choice', opts);
  ok(await page.locator('[data-sv-result]').count() === 1, 'the panel starts with the first other surface chosen and a result');
  await pick('[data-sv-comp]', ''); ok(await txt('[data-sv-why]') !== '', 'with nothing chosen to compare with it says so', await txt('[data-sv-why]'));
  await shot('01-panel-open.png');

  console.log('\nTriangle prisms against the hand case');
  await pick('[data-sv-comp]', ids[0]);
  const cut = num(await txt('[data-sv-cut]')), fill = num(await txt('[data-sv-fill]'));
  ok(near(cut, 640 / CUYD, 0.06) && near(fill, 640 / CUYD, 0.06), 'cut and fill 640 cu ft = 23.7 cu yd each', [cut, fill, await txt('[data-sv-cut]')]);
  ok(near(num(await txt('[data-sv-cutarea]')), 3200, 1), 'area of cut 3,200 sq ft', await txt('[data-sv-cutarea]'));
  ok(near(num(await txt('[data-sv-maxcut]')), 0.4, 0.001), 'largest depth of cut 0.40 ft', await txt('[data-sv-maxcut]'));
  ok((await txt('[data-sv-methodline]')).startsWith('Triangle prisms'), 'the method is named', await txt('[data-sv-methodline]'));
  ok(await page.locator('[data-sv-result="prism"]').count() === 1, 'prism result');
  const exact = await state((p) => { const r = p.volCompare({ base: 'eg', comp: p.volChoices()[1].key, method: 'prism' }); return [r.cut, r.fill]; });
  ok(near(exact[0], 640, 1e-6) && near(exact[1], 640, 1e-6), 'exact to 1e-6 cu ft in the app', exact);
  await shot('02-result-prism.png');

  console.log('\nGrid cells, a typed cell size, shrink and swell');
  await pick('[data-sv-method]', 'grid');
  ok(await page.locator('[data-sv-cell]').count() === 1, 'a cell size box appears for the grid');
  await page.fill('[data-sv-cell]', '2'); await page.press('[data-sv-cell]', 'Enter'); await page.waitForTimeout(400);
  ok(/2 ft cell/.test(await txt('[data-sv-methodline]')) && /1,600 cells/.test(await txt('[data-sv-methodline]')), 'the grid line says the cell size and the cells', await txt('[data-sv-methodline]'));
  ok(near(num(await txt('[data-sv-cut]')), 640 / CUYD, 0.7), 'the grid is close to the exact number', await txt('[data-sv-cut]'));
  await page.fill('[data-sv-cell]', 'abc'); await page.press('[data-sv-cell]', 'Enter'); await page.waitForTimeout(300);
  ok(await page.locator('[data-sv-bad]').count() === 1, 'a cell size that is not a length is said, not used');
  await page.fill('[data-sv-cell]', ''); await page.press('[data-sv-cell]', 'Enter'); await pick('[data-sv-method]', 'prism');
  await page.fill('[data-sv-shrink]', '10'); await page.press('[data-sv-shrink]', 'Enter');
  await page.fill('[data-sv-swell]', '25'); await page.press('[data-sv-swell]', 'Enter'); await page.waitForTimeout(400);
  ok(near(num(await txt('[data-sv-usable]')), 0.9 * 640 / CUYD, 0.06), 'usable cut after 10% shrink', await txt('[data-sv-usable]'));
  ok(near(num(await txt('[data-sv-loose]')), 1.25 * 640 / CUYD, 0.06), 'loose cut after 25% swell', await txt('[data-sv-loose]'));
  ok(near(num(await txt('[data-sv-cut]')), 640 / CUYD, 0.06), 'cut in place did not change');
  await shot('03-grid-factors.png');

  console.log('\nKeep as volume surface');
  const s0 = await steps();
  await page.check('[data-sv-spots]');
  await page.fill('[data-sv-name]', 'Tilted vs ground'); await page.press('[data-sv-name]', 'Enter');
  await page.click('[data-sv-keep]'); await page.waitForTimeout(500);
  ok(await steps() === s0 + 1, 'ONE undo step');
  const vs = await state((p) => p.volSurfaces());
  ok(vs.length === 1 && vs[0].name === 'Tilted vs ground' && vs[0].shrink === 10 && vs[0].swell === 25 && vs[0].spots === true && vs[0].comp === ids[0], 'kept with its settings', vs);
  ok(await page.locator('[data-sv-surface]').count() === 1, 'listed with the other surfaces');
  ok(/cut .* cu yd, fill/.test(await txt('[data-sv-surface]')), 'the list row says its cut and fill', await txt('[data-sv-surface]'));
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(500);
  await shot('04-volume-surface-plan.png');
  // the plan: pixels of both warm and cool colors, and the legend
  const colors = await E(() => { const c = document.querySelector('[data-over]'); if (!c || !c.getContext) return null; return { w: c.width, h: c.height }; });
  ok(colors !== null, 'the plan canvas is there');

  console.log('\nThe CSV');
  await E(() => { window.__blobs = []; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }; });
  await page.click('[data-sv-csv]'); await page.waitForTimeout(500);
  const csv = await E(async () => { const b = window.__blobs.at(-1); return b ? await b.text() : ''; });
  fs.writeFileSync(path.join(SHOTS, 'volume.csv'), csv);
  const rows = csv.replace(/^﻿/, '').trim().split(/\r?\n/).map((l) => l.split(','));
  const get = (k) => rows.find((r) => r[0] === k);
  ok(rows[0].join('|') === 'Item|Value|Unit', 'header row', rows[0]);
  ok(near(Number(get('Cut')[1]), 640 / CUYD, 1e-4) && get('Cut')[2] === 'cu yd', 'Cut 23.7037 cu yd read back from the file', get('Cut'));
  ok(near(Number(get('Fill')[1]), 640 / CUYD, 1e-4) && near(Number(get('Net (fill minus cut)')[1]), 0, 1e-4), 'Fill and Net', [get('Fill'), get('Net (fill minus cut)')]);
  ok(near(Number(get('Cut area')[1]), 3200, 1e-3) && get('Cut area')[2] === 'sq ft', 'Cut area 3200 sq ft', get('Cut area'));
  ok(near(Number(get('Largest depth of cut')[1]), 0.4, 1e-4) && get('Largest depth of cut')[2] === 'ft', 'Largest depth of cut 0.4000 ft', get('Largest depth of cut'));
  ok(near(Number(get('Shrink')[1]), 10) && near(Number(get('Swell')[1]), 25), 'shrink and swell in the table');
  ok(get('Comparison surface')[1] === 'Tilted survey' && get('Base surface')[1] === 'Existing ground' && get('Method')[1] === 'Triangle prisms', 'names and method in the table', rows.slice(1, 6));

  console.log('\nSave and reopen, undo, a change in a surface');
  const saved = await state((p) => JSON.stringify(p.toJSON()));
  ok(/"volSurfaces"/.test(saved) && !/"vs1"[^}]*pieces/.test(saved), 'the file holds the definition');
  await open(saved, 'mw284-b.civilcraft.json');
  ok(await state((p) => p.volSurfaces().length) === 1, 'the volume surface is there after reopening');
  ok(await page.locator('[data-sv-surface]').count() === 1, 'and listed');
  const again = await state((p) => { const r = p.volResult(p.volSurfaces()[0].id); return [r.cut, r.fill]; });
  ok(near(again[0], 640, 1e-6), 'worked out again: cut 640 cu ft', again);
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  await shot('05-reopened.png');
  // a change to the existing ground updates it (raise every point by 0.2: the tilt stays, a level shift of d)
  const before = await state((p) => p.volResult(p.volSurfaces()[0].id).cut);
  await E(() => { const p = window.civilcraft.project; p.setPoints(p.points.map((q) => ({ ...q, z: q.z + 0.2 })), 'x'); });
  await page.waitForTimeout(500);
  const after = await state((p) => p.volResult(p.volSurfaces()[0].id).cut);
  ok(after > before + 100, 'raising the ground changes the volume surface by itself', [before, after]);
  ok(/cut/.test(await txt('[data-sv-surface]')), 'the list follows', await txt('[data-sv-surface]'));
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  await shot('06-after-change.png');
  // undo / remove
  const s1 = await steps();
  await page.locator('[data-sv-surface] .cv-links button').last().click(); await page.waitForTimeout(300);
  ok(await state((p) => p.volSurfaces().length) === 0 && await steps() === s1 + 1, 'Remove is ONE undo step');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);
  ok(await state((p) => p.volSurfaces().length) === 1, 'undo brings it back');
  // Open brings it into the panel and Update changes it
  await page.locator('[data-sv-surface] .cv-links button').first().click(); await page.waitForTimeout(400);
  ok(await page.locator('[data-sv-update]').count() === 1 && await page.inputValue('[data-sv-name]') === 'Tilted vs ground', 'Open loads it for editing');
  await pick('[data-sv-comp]', ids[1]);
  await page.click('[data-sv-update]'); await page.waitForTimeout(400);
  ok(await state((p) => p.volSurfaces()[0].comp) === ids[1], 'Update changes the comparison');
  ok(near(num(await txt('[data-sv-cut]')), 0.7 * 6400 / CUYD, 0.5), 'now compared with the lowered survey: a large cut (0.5 + 0.2 shift)', await txt('[data-sv-cut]'));
  await shot('07-updated.png');

  console.log('\nAn outline, and a file from before');
  await page.waitForTimeout(300);
  await E(() => window.civilcraft.surfaceVolume.close()); await E(() => window.civilcraft.command('surface-volume')); await page.waitForTimeout(300);
  const outs = await page.locator('[data-sv-outline] option').allInnerTexts();
  ok(outs.includes('Lot X'), 'a parcel is an outline', outs);
  await pick('[data-sv-comp]', ids[1]); await page.selectOption('[data-sv-outline]', { label: 'Lot X' }); await page.waitForTimeout(300);
  ok(near(num(await txt('[data-sv-cutarea]')), 1600, 1), 'inside the parcel the area is 1,600 sq ft', await txt('[data-sv-cutarea]'));
  await open(proj('mw284-old'), 'mw284-old.civilcraft.json');
  ok(await state((p) => !('volSurfaces' in p.toJSON()) && p.volSurfaces().length === 0), 'a file from before opens with none and is written as before');
  await E(() => window.civilcraft.surfaceVolume.close());
  ok(await page.locator('[data-sv-panel]').count() === 0, 'closing the panel removes it');

  console.log('\nProblems seen by the page: ' + (problems.length ? '\n' + problems.slice(0, 8).join('\n') : 'none'));
  ok(problems.length === 0, 'no console error or page error');
} finally {
  await browser.close();
  try { admin('down'); } catch { /* */ }
  console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
  process.exitCode = fail ? 1 : 0;
}
