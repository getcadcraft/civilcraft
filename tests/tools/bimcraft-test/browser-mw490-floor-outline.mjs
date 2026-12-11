#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw490-floor-outline.mjs — MW.490 in the lab, headless, real clicks: Floor by outline with Pick walls, Rectangle and the check on
 * Finish. Cases: 1 four walls picked on the inner face; 2 three walls (open ends ringed, no floor) then the fourth; 3 Rectangle and one Undo;
 * 4 a figure of eight (ringed, named), Backspace, finish; 5 two picked walls and two clicked corners; 6 an opening drawn with Rectangle.
 *   flock /var/lock/cadcraft-browser.lock node tools/bimcraft-test/browser-mw490-floor-outline.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
const DOME = !process.argv.includes('--no-dome');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw490'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const IGNORED = /\/api\/(library\/connect|v1\/hardware)/;
async function openPage() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORED.test(m.location().url || '') && !/status of (429|404)/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  return { ctx, page };
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const shoelace = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2);

try {
  const { page } = await openPage();
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
  const statusText = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  const floors = () => page.evaluate(() => window.bimcraftFloors.state.floors.map((f) => ({ guid: f.guid, points: f.points, area: f.area, openings: f.openings.length })));
  const R = () => page.evaluate(() => { const r = window.bimcraftFloors.state; return { items: r.items.length, pts: r.pts.length, problems: r.problems.map((p) => p.kind), way: r.way }; });
  const undo = async () => { await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(900); };
  const way = (v) => page.selectOption('[data-fl-way]', v);
  const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2);

  const openDrawfloor = async () => { if (!(await page.isVisible('[data-mtool="drawfloor"]'))) await page.click('[data-res-tools] summary').catch(() => {}); await page.click('[data-mtool="drawfloor"]'); };
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Outline'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.click('[data-mtool="wall"]');
  await page.click('[data-model-fit]');
  // four separate walls, each its own chain: the corners are joined by the plan
  console.log('  canvas', JSON.stringify(await page.evaluate(() => { const r = window.bimcraftPlan.view.canvas.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })), JSON.stringify(await at(0, 4000)));
  for (const [a, b] of [[[0, 0], [6000, 0]], [[6000, 0], [6000, 4000]], [[6000, 4000], [0, 4000]], [[0, 4000], [0, 0]]]) { await planClick(...a); await planClick(...b); await page.keyboard.press('Escape'); await settled(); }
  await settled(); await page.waitForTimeout(1500); await settled();
  const walls = await page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t })));
  ok(walls.length === 4, 'four walls drawn', walls);
  const t = walls[0].t;
  const mid = (w) => [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
  const minX = Math.min(...walls.flatMap((w) => [w.a[0], w.b[0]])), maxX = Math.max(...walls.flatMap((w) => [w.a[0], w.b[0]]));
  const minY = Math.min(...walls.flatMap((w) => [w.a[1], w.b[1]])), maxY = Math.max(...walls.flatMap((w) => [w.a[1], w.b[1]]));
  const inner = (maxX - minX - t) * (maxY - minY - t);   // walls on their centre lines
  await openDrawfloor();
  ok(await page.isVisible('[data-fl-way]'), 'the row has the three ways');

  console.log('== 1: four walls, inner face');
  await way('pick'); await page.selectOption('[data-fl-face]', 'inner');
  ok(await page.isVisible('[data-fl-face]'), 'Pick walls shows the face choice');
  for (const w of walls) await planClick(...mid(w));
  ok((await R()).items === 4, 'four walls picked', await R());
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mw490-1-picked.png') });
  await page.keyboard.press('Enter'); await settled();
  let F = await floors();
  ok(F.length === 1 && Math.abs(F[0].area - inner) < 2, 'a floor inside the walls, its area equal to the room (' + Math.round(inner) + ')', F.map((f) => f.area));
  await undo();
  ok((await floors()).length === 0, 'Undo removes it');

  console.log('== 2: three walls, then the fourth');
  await openDrawfloor();
  for (const w of walls.slice(0, 3)) await planClick(...mid(w));
  await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  let r = await R();
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => (window.bimcraftPlan.view.overlay?.symbols || []).filter((x) => x.arcs?.length).length) === 2, 'two rings in the plan overlay', await page.evaluate(() => JSON.stringify([window.bimcraftFloors.state.problems, typeof window.bimcraftPlan.view.overlay, Object.keys(window.bimcraftPlan.view.overlay || {})])));
  ok((await floors()).length === 0 && r.problems.filter((k) => k === 'open').length === 2, 'no floor; two open ends ringed', r);
  ok(/not closed/.test(await statusText()), 'the message says the outline is not closed', await statusText());
  ok(r.items === 3, 'the picks are kept', r);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mw490-2-open.png'), clip: { x: 700, y: 480, width: 300, height: 230 } });
  await planClick(...mid(walls[3]));
  await page.keyboard.press('Enter'); await settled();
  F = await floors();
  ok(F.length === 1 && Math.abs(F[0].area - inner) < 2, 'the fourth wall picked, Finish: the floor is made', F.map((f) => f.area));
  await undo();

  console.log('== 3: Rectangle');
  await way('rectangle');
  await planClick(1000, 1000); await planClick(4000, 3000); await settled();
  F = await floors();
  ok(F.length === 1 && Math.abs(F[0].area - 6e6) < 6e4, 'two clicks make a floor (3 x 2 m)', F.map((f) => f.area));
  await undo();
  ok((await floors()).length === 0, 'one Undo removes it');

  console.log('== 4: figure of eight');
  await way('corners');
  for (const q of [[1000, 1000], [5000, 3000], [5000, 1000], [1000, 3000]]) await planClick(...q);
  await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  r = await R();
  ok((await floors()).length === 0 && r.problems.includes('crosses') && r.pts === 4, 'the crossing is found, no floor, points kept', r);
  ok(/crosses itself/.test(await statusText()), 'the crossing is named', await statusText());
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mw490-4-cross.png') });
  await page.keyboard.press('Backspace');
  r = await R();
  ok(r.pts === 3 && !r.problems.length, 'Backspace takes the last corner back', r);
  await page.keyboard.press('Enter'); await settled();
  ok((await floors()).length === 1, 'the outline can be finished');
  await undo();

  console.log('== 5: two walls and two corners');
  await way('pick'); await page.selectOption('[data-fl-face]', 'inner');
  await planClick(...mid(walls[0])); await planClick(...mid(walls[1]));
  await way('corners');
  await planClick(3000, maxY - t / 2); await planClick(minX + t / 2, maxY - t / 2);
  r = await R();
  ok(r.items === 4 && !r.problems.length, 'four items in one list', r);
  await page.keyboard.press('Enter'); await settled();
  F = await floors();
  ok(F.length === 1 && F[0].area > inner * 0.97 && F[0].area < 24e6 * 1.01, 'one outline closes: a floor of about the room (corners snap to the wall faces)', F.map((f) => f.area));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mw490-5-mixed.png') });

  console.log('== 6: an opening with Rectangle');
  // the room (a space) is picked before the floor under it, so the opening is begun as Properties' button does: the tool with the floor set
  await openDrawfloor();
  await page.evaluate((g) => { window.bimcraftFloors.state.holeFor = g; }, F[0].guid);
  await way('rectangle');
  await planClick(1500, 1500); await planClick(3000, 2500); await settled();
  F = await floors();
  ok(F.length === 1 && F[0].openings === 1, 'an opening drawn with Rectangle', F);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mw490-6-opening.png') });
  ok(!problems.length, 'no console errors', problems.slice(0, 3));
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); }
finally { await browser.close(); }
console.log(`\nmw490 floor outline: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
