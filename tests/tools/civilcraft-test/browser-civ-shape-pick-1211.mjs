#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-civ-shape-pick-1211.mjs — FX.1071 (s-2670): choose a clip boundary's shape (and a terrain template's) without scrolling hundreds: the list fills when opened and has a
 * filter box, the crosshair Pick button (click the shape; a miss asks again; Esc cancels, nothing changes), and a typed name (completes, takes an exact name, says when no shape
 * has it). Headless Chromium at https://getcadcraft.com/lab/civilcraft (minted test admin, tag civsp1211). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-civ-shape-pick-1211.mjs [--pro]
 * Shots in tmp/shots/msg1211-civ-shape-pick/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const PRO = process.argv.includes('--pro');
const SHOTS = path.join(REPO, 'tmp/shots/msg1211-civ-shape-pick'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civsp1211'], { encoding: 'utf8' }) || '{}');
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const points = []; { let n = 1; for (let x = 0; x <= 400; x += 20) for (let y = 0; y <= 200; y += 20) points.push([String(n++), x, y, 100, 'G']); }
// 80 closed lines ("Lot 1" .. "Lot 80"), 10 x 8 grid of 30 ft squares, so the list is past the 60-entry limit
const features = Array.from({ length: 80 }, (_, i) => { const cx = 20 + (i % 10) * 38, cy = 15 + Math.floor(i / 10) * 24; return { id: 'f' + (i + 1), name: 'Lot ' + (i + 1), pts: sq(cx, cy, cx + 30, cy + 18).map((q) => ({ ...q, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 2 }; });
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'shapepick1211', units: 'ft', points, seq: 900, features, pads: [] });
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
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'sp1211.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.state.features?.length === 80); await page.waitForTimeout(500);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  await E(() => { window.civilcraft.setTool('select'); window.civilcraft.select(null); window.civilcraft.command('fit'); }); await page.waitForTimeout(500);
  const state = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project), fn.toString());
  // the app's message line: in the classic layout the status bar, in PRO-cad1 the bar at the bottom right (the first [data-status] is the command prompt there), so all of them
  const status = () => E(() => [...document.querySelectorAll('[data-status]')].map((x) => x.textContent).join(' | ') + ' | ' + document.body.innerText.slice(-400));
  const S = (x, y) => E(([a, b]) => window.civilcraft.toScreen(a, b), [x, y]);
  const clickAt = async (x, y) => { const q = await S(x, y); await page.mouse.click(q.x, q.y); await page.waitForTimeout(300); };

  // what a person SEES in the row: the chosen option's text of the list and the row's own text
  const seen = (key) => E((k) => { const r = document.querySelector(`[data-sp="${k}"]`); const sel = r?.querySelector('select'); const b = sel?.getBoundingClientRect(); const pb = r?.querySelector('[data-sp-pick]')?.getBoundingClientRect(); return { sameLine: !!pb && !!b && Math.abs(pb.top - b.top) < b.height, chosen: sel?.selectedOptions[0]?.textContent || '', w: Math.round(b?.width || 0), cut: !!sel && sel.scrollWidth > sel.clientWidth + 1, text: r?.innerText || '', blockW: Math.round(r?.getBoundingClientRect().width || 0) }; }, key);
  console.log('\nClip boundary: the list');
  await page.locator('[data-mg-add]').scrollIntoViewIfNeeded(); await page.click('[data-mg-add]'); await page.waitForTimeout(500);
  const cl = await state((p) => p.state.merge.clips[0].id);
  ok(await page.locator(`[data-sp="${cl}"] [data-sp-pick]`).count() === 1, 'the Shape has a crosshair Pick button');
  ok(await page.locator(`[data-sp="${cl}"] [data-sp-name]`).count() === 1, 'and a field to type a name');
  const before = await page.locator(`[data-mg-shape="${cl}"] option`).count();
  ok(before <= 3, 'with 80 shapes the list holds only "choose" until it is opened (' + before + ' entries)');
  const w0 = await seen(cl);
  ok(w0.w >= 150 && w0.w >= w0.blockW * 0.6 && w0.sameLine, 'the list has the width of the row (' + w0.w + ' of ' + w0.blockW + ' px) with Pick at its end, not a squeezed arrow');
  await page.locator(`[data-mg-shape="${cl}"]`).focus(); await page.waitForTimeout(200);
  ok(await page.locator(`[data-mg-shape="${cl}"] option`).count() >= 80, 'opening it fills the list: ' + await page.locator(`[data-mg-shape="${cl}"] option`).count());
  await page.fill(`[data-sp="${cl}"] [data-sp-name]`, 'lot 7'); await page.waitForTimeout(250);
  const filtered = await page.locator(`[data-mg-shape="${cl}"] option`).allTextContents();
  ok(filtered.length < 20 && filtered.some((x) => /Lot 7$/.test(x)) && !filtered.some((x) => /Lot 3$/.test(x)), 'typing in the name field narrows the long list (' + filtered.length + ' left)');
  await shot('01-list.png');
  await page.selectOption(`[data-mg-shape="${cl}"]`, 'feature:f7'); await page.waitForTimeout(300);
  ok(await state((p) => p.state.merge.clips[0].shape?.id === 'f7'), 'choosing from the list sets the shape');
  { const v = await seen(cl); ok(/Lot 7$/.test(v.chosen.trim()) && !v.cut, 'the row SHOWS the chosen name after a list choice: "' + v.chosen.trim() + '"', v); }

  console.log('\nClip boundary: Pick in the drawing');
  const s0 = await state((p) => p.undoStack.length);
  await page.click(`[data-sp="${cl}"] [data-sp-pick]`); await page.waitForTimeout(300);
  ok(await E(() => document.querySelector('[data-over]').classList.contains('is-picking')), 'the Pick button waits for a click');
  await clickAt(8, 100); await page.waitForTimeout(200);   // empty ground: a miss
  { const msg = /No shape there/.test((await status()) + ' ' + (await page.locator(`[data-sp="${cl}"] [data-sp-note]`).textContent().catch(() => ''))), again = await E(() => document.querySelector('[data-over]').classList.contains('is-picking')); ok(msg && again, 'a click on nothing says so and asks again', { msg, again, notes: await E(() => [...document.querySelectorAll('[data-sp-note]')].map((n) => [n.hidden, n.textContent])), st: (await status()).slice(0, 160) }); }
  ok(await state((p) => p.undoStack.length) === s0, 'nothing changed by the miss');
  await clickAt(20 + 3 * 38 + 15, 15 + 2 * 24 + 9);   // Lot 24 (i = 23: col 3, row 2)
  ok(await state((p) => p.state.merge.clips[0].shape?.id === 'f24'), 'clicking Lot 24 in the drawing sets it', await state((p) => p.state.merge.clips[0].shape));
  { const v = await seen(cl); ok(/Lot 24$/.test(v.chosen.trim()) && !v.cut, 'the row SHOWS the chosen name after a Pick: "' + v.chosen.trim() + '"', v); }
  await shot('02-picked.png');
  await page.click(`[data-sp="${cl}"] [data-sp-pick]`); await page.waitForTimeout(200);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(!(await E(() => document.querySelector('[data-over]').classList.contains('is-picking'))) && await state((p) => p.state.merge.clips[0].shape?.id === 'f24'), 'Esc cancels and the shape is unchanged');

  console.log('\nClip boundary: a typed name');
  const nm = `[data-sp="${cl}"] [data-sp-name]`;
  await page.fill(nm, 'Lot 5'); await page.waitForTimeout(200);
  ok(await page.locator(`[data-sp="${cl}"] [data-sp-sug-item]`).count() >= 1, 'typing shows completions');
  await page.press(nm, 'Enter'); await page.waitForTimeout(400);
  ok(await state((p) => p.state.merge.clips[0].shape?.id === 'f5'), 'an exact name ("Lot 5", not Lot 50) takes that shape');
  { const v = await seen(cl); ok(/Lot 5$/.test(v.chosen.trim()) && !v.cut, 'the row SHOWS the chosen name after a typed name: "' + v.chosen.trim() + '"', v); }
  const s1 = await state((p) => p.undoStack.length);
  await page.fill(`[data-sp="${cl}"] [data-sp-name]`, 'Lot 999'); await page.press(`[data-sp="${cl}"] [data-sp-name]`, 'Enter'); await page.waitForTimeout(300);
  ok(/No shape is named/.test(await page.locator(`[data-sp="${cl}"] [data-sp-note]`).textContent()) && await state((p) => p.undoStack.length) === s1 && await state((p) => p.state.merge.clips[0].shape?.id === 'f5'), 'a name no shape has: it says so, nothing changes');
  await shot('03-typed-none.png');

  console.log('\nTerrain template: the same three ways');
  await page.locator('[data-tt-add]').scrollIntoViewIfNeeded(); await page.click('[data-tt-add]'); await page.waitForTimeout(400);
  const tt = await state((p) => p.state.terrainTemplates[0].id);
  await page.click(`[data-tt-shape-add="${tt}"]`); await page.waitForTimeout(300);
  ok(await page.locator(`[data-tt="${tt}"] [data-sp-pick]`).count() === 1 && await page.locator(`[data-tt="${tt}"] [data-sp-name]`).count() === 1 && await page.locator(`[data-tt="${tt}"] [data-sp-list]`).count() === 1, 'the terrain template shape row has the list, the Pick button and the name field');
  const ttKey = tt + ':0';
  await page.fill(`[data-tt="${tt}"] [data-sp-name]`, 'lot 12'); await page.press(`[data-tt="${tt}"] [data-sp-name]`, 'Enter'); await page.waitForTimeout(400);
  ok(await state((p) => p.state.terrainTemplates[0].shapes[0].clip?.id === 'f12'), 'typing a name sets the template shape');
  { const v = await seen(ttKey); ok(/Lot 12$/.test(v.chosen.trim()) && !v.cut && v.w >= 150 && v.sameLine, 'the template row (Pick on the same line) SHOWS the chosen name: "' + v.chosen.trim() + '" (' + v.w + ' px wide)', v); }
  await page.click(`[data-tt="${tt}"] [data-tt-shape-pick]`); await page.waitForTimeout(200);
  await clickAt(20 + 38 + 15, 15 + 24 + 9);   // Lot 12 is i = 11: col 1, row 1
  ok(await state((p) => p.state.terrainTemplates[0].shapes[0].clip?.id === 'f12'), 'Pick on the plan sets it too');
  await page.click(`[data-tt="${tt}"] [data-tt-shape-pick]`); await page.waitForTimeout(200);
  await clickAt(20 + 4 * 38 + 15, 15 + 9);   // Lot 5 (i = 4)
  { const v = await seen(ttKey); ok(/Lot 5$/.test(v.chosen.trim()), 'the template row SHOWS the picked name: "' + v.chosen.trim() + '"', v); }
  await shot('04-tt-shape.png');
} catch (e) { fail++; console.log('  FAIL threw: ' + e.message); }
finally { await browser.close(); admin('down'); }
if (problems.length) { console.log('\nproblems:'); for (const p of problems.slice(0, 10)) console.log('  ' + p); }
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + Math.round((Date.now() - T0) / 1000) + ' s');
process.exit(fail ? 1 : 0);
