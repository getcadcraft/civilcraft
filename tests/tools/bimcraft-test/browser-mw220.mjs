#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw220.mjs — MW.220 in the real page, /lab, headless: a 3 x 2 m bathroom and a bedroom with two inner doors; Room finishes
 * (diagonal floor, offcuts, grout, adhesive, spacers, paint cans, door casings), the Finishing materials schedule and the plan.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-mw220.mjs [--shots <dir>]      run as root
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimsched'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const read = () => page.evaluate(() => ({ head: [...document.querySelectorAll('[data-msched] thead th')].map((x) => x.textContent), rows: [...document.querySelectorAll('[data-msched] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent)), note: document.querySelector('[data-msched-sec]')?.textContent || '' }));
const sched = async (kind) => { await page.selectOption('[data-msched-kind]', kind); await page.waitForTimeout(400); return read(); };
const open = async () => { await page.click('[data-sched-finishes]'); await page.waitForSelector('[data-fin-dialog]'); await page.waitForTimeout(500); };
const save = async () => { await page.click('[data-fin-save]'); await page.waitForTimeout(300); const a = await page.locator('[data-fin-alert]:not([hidden])').allTextContents(); if (a.length) throw new Error('dialog: ' + a.join()); await settled(); await page.waitForTimeout(300); };
const sum = async (id) => { await page.waitForTimeout(600); return page.locator(`[data-fin-sum="${id}"]`).textContent(); };
const toBuy = (s) => Number(/(\d+) to buy/.exec(s)?.[1]);
const lineCount = () => page.evaluate(() => (window.bimcraftPlan.view.scene.below || []).filter((b) => b.key === -2).reduce((n, b) => n + b.segs.length / 4, 0));
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Materials'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '2700 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  // the house, made with the app's own operations: a bathroom 3000 x 2000 inside int-2x4 walls, a bedroom with one 2x6 wall; a door in each
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const A = window.bimcraftRes.api, T = 114.3;
    const level = () => A.S.data.levels[0].guid;
    const seg = (a, b) => ({ a, b });
    const draw = async (segs, typeKey) => { await A.commit(OPS.drawWalls({ storey: level(), segs, typeKey, height: 2700 }), { label: 'walls' }); };
    const x1 = 3000 + T, y1 = 2000 + T;
    await draw([seg([0, 0], [x1, 0]), seg([x1, 0], [x1, y1]), seg([x1, y1], [0, y1]), seg([0, y1], [0, 0])], 'int-2x4');
    await draw([seg([4500, 0], [8500, 0])], 'int-2x6');
    await draw([seg([8500, 0], [8500, 3200]), seg([8500, 3200], [4500, 3200]), seg([4500, 3200], [4500, 0])], 'int-2x4');
  });
  await settled();
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const A = window.bimcraftRes.api;
    const wall = (y, x) => A.S.data.walls.find((w) => Math.abs(w.a[1] - y) < 1 && Math.abs(w.b[1] - y) < 1 && Math.abs(Math.min(w.a[0], w.b[0]) - x) < 1);
    for (const g of [wall(0, 0).guid, wall(0, 4500).guid]) await A.commit(OPS.placeOpening({ wall: g, typeKey: 'door-single', offset: 900, width: 900, height: 2100, sill: 0, hand: 'a', face: 'left' }), { label: 'door' });
  });
  await settled();
  const M = await page.evaluate(() => { const S = window.bimcraftPlan.state; return { walls: S.data.walls.map((w) => Math.round(w.t * 10) / 10), doors: S.data.openings.filter((o) => o.kind === 'door').length, rooms: S.data.derived.spaces.map((s) => ({ guid: s.guid, number: s.number, x: s.seed[0] })) }; });
  ok(M.doors === 2 && M.rooms.length === 2 && M.walls.includes(165.1), 'a bathroom and a bedroom with two inner doors, one in a thicker wall', M);
  const bath = M.rooms.find((r) => r.x < 4000).guid, bed = M.rooms.find((r) => r.x > 4000).guid;
  await page.evaluate(() => { const h = document.querySelector('[data-msched-sec] [data-af="closed"]'); if (h) h.click(); });
  await page.waitForTimeout(300);

  console.log('== 1. the bathroom floor: 300 tiles, 3 mm joint, straight then diagonal');
  await open();
  await page.click('[data-fin-add-type]');
  const tid = await page.locator('[data-fin-type]').first().getAttribute('data-fin-type');
  await page.fill(`[data-fin-name="${tid}"]`, 'Bath tile'); await page.fill(`[data-fin-th="${tid}"]`, '8');
  await page.fill(`[data-fin-tl="${tid}"]`, '300'); await page.fill(`[data-fin-tw="${tid}"]`, '300'); await page.fill(`[data-fin-tj="${tid}"]`, '3');
  await page.selectOption(`[data-fin-room-floor="${bath}"]`, tid);
  const straight = await sum(tid);
  // 3000 x 2000 at 303 pitch: 9 x 6 whole = 54, the rest 16 cut
  ok(/Tiles: 54 whole, 16 cut, 70 to buy/.test(straight) && /Adhesive: 24\.0 kg/.test(straight) && /Grout: [\d.]+ L/.test(straight) && /Spacers: 54 /.test(straight), 'straight: 54 whole, 16 cut, 24 kg adhesive, grout, 54 spacers', straight);
  await page.selectOption(`[data-fin-room-pattern="${bath}"]`, 'diagonal');
  const diag = await sum(tid);
  ok(/Tiles: 52 whole, 30 cut, 82 to buy/.test(diag), 'diagonal: 52 whole, 30 cut', diag);
  await shot('1-dialog-diagonal');
  await save();
  const lines = await lineCount();
  ok(lines > 100, 'the plan draws the diagonal set-out (' + lines + ' lines)', lines);
  await shot('2-plan-diagonal');

  console.log('== 2. use offcuts');
  await open();
  await page.check(`[data-fin-offcuts="${tid}"]`);
  const off = await sum(tid), saved = Number(/Saved by using offcuts: (\d+)/.exec(off)?.[1]);
  ok(saved > 0 && toBuy(off) === toBuy(diag) - saved, 'tiles to buy drop from ' + toBuy(diag) + ' to ' + toBuy(off) + ', ' + saved + ' saved', off);
  await shot('3-dialog-offcuts');

  console.log('== 4. paint on the bedroom walls');
  await page.click('[data-fin-add-type]');
  const pid = await page.locator('[data-fin-type]').nth(1).getAttribute('data-fin-type');
  await page.fill(`[data-fin-name="${pid}"]`, 'Wall paint');
  await page.selectOption(`[data-fin-kind="${pid}"]`, 'coat');
  await page.check(`[data-fin-primer="${pid}"]`);
  await page.selectOption(`[data-fin-room-walls="${bed}"]`, pid);
  const paint = await sum(pid);
  ok(await page.inputValue(`[data-fin-coats="${pid}"]`) === '2' && /Paint: [\d.]+ L \(.*× (10|2\.5) L/.test(paint) && /Primer: [\d.]+ L/.test(paint), '2 coats with primer: liters and cans', paint);
  await page.fill(`[data-fin-cans="${pid}"]`, '1; 5');
  const paint2 = await sum(pid);
  ok(paint2 !== paint && /× [15] L/.test(paint2) && !/× 10 L/.test(paint2), 'other can sizes, other cans', [paint, paint2]);
  await shot('4-dialog-paint');

  console.log('== 5. door casings');
  await page.check('[data-fin-casings]');
  await page.waitForTimeout(600);
  const cs = await page.locator('[data-fin-casing-sum]').textContent();
  ok(/Openings cased: 2\./.test(cs) && /Jamb extensions: 1\./.test(cs), 'two doors cased, one jamb extension', cs);
  await save();

  console.log('== 3. the Finishing materials schedule');
  let S = await sched('finishmaterials');
  const row = (item, where) => S.rows.find((r) => r[0] === item && (!where || where.test(r[1])));
  ok(S.head.join('|') === 'Material|Room or opening|Finish|Net area|Length (mm)|Liters|kg|Count|To buy' || S.head.length === 9, 'the schedule is in the list', S.head);
  ok(row('Adhesive') && row('Adhesive')[6] === '24.00' && row('Grout') && Number(row('Grout')[5]) > 0 && Number(row('Grout')[6]) > 0 && row('Tile spacers') && Number(row('Tile spacers')[7]) > 0, 'adhesive kg, grout liters and kg, spacers', S.rows.slice(0, 3));
  ok(row('Paint') && /× 5 L|× 1 L/.test(row('Paint')[8]) && row('Primer'), 'paint and primer with cans', [row('Paint'), row('Primer')]);
  ok(S.rows.filter((r) => r[0] === 'Casing').length === 3 && row('Casing', /Total/)[8].includes('Lengths of') && S.rows.filter((r) => r[0] === 'Jamb extension').length === 2, 'casing per door and in all, with the lengths to buy; the jamb extension', S.rows.filter((r) => /Casing|Jamb/.test(r[0])));
  const grout3 = Number(row('Grout')[5]);
  await page.evaluate(() => document.querySelector('[data-msched]')?.scrollIntoView({ block: 'start' })); await shot('5-schedule');
  const dl = page.waitForEvent('download', { timeout: 20000 });
  await page.click('[data-msched-csv]');
  const file = await dl, p = path.join(fs.mkdtempSync('/tmp/mw220-'), 'm.csv'); await file.saveAs(p);
  const csv = fs.readFileSync(p, 'utf8');
  ok(/Grout/.test(csv) && /Jamb extension/.test(csv), 'CSV carries the materials', file.suggestedFilename());
  const totals = await sched('finishtotals');
  ok(totals.head.includes('Saved by offcuts'), 'Finish quantities has the Saved by offcuts column', totals.head);
  await open();
  ok(await page.inputValue(`[data-fin-room-pattern="${bath}"]`) === 'diagonal' && await page.isChecked(`[data-fin-offcuts="${tid}"]`) && await page.isChecked('[data-fin-casings]') && await page.inputValue(`[data-fin-cans="${pid}"]`) === '1; 5', 'what was saved is there when the dialog opens again');
  await page.fill(`[data-fin-tj="${tid}"]`, '5');
  await save();
  S = await sched('finishmaterials');
  const grout5 = Number(row('Grout')[5]);
  ok(grout5 > grout3, 'a 5 mm joint: grout goes up from ' + grout3 + ' L to ' + grout5 + ' L', [grout3, grout5]);

  console.log('== the Wall finishes panel carries the rates');
  const wfOpen = await page.evaluate(() => { const b = document.querySelector('[data-wall-finishes]'); if (b) b.click(); return !!b; });
  await page.waitForTimeout(500);
  if (wfOpen && await page.locator('[data-wallfinishes] [data-wf-tab="types"]').count()) {
    await page.click('[data-wallfinishes] [data-wf-tab="types"]');
    await page.selectOption('[data-wallfinishes] [data-wf-tkind]', 'tile');
    ok(await page.inputValue('[data-wallfinishes] [data-wf-tile="adhesive"]') === '4' && await page.inputValue('[data-wallfinishes] [data-wf-tile="density"]') === '1.6' && await page.inputValue('[data-wallfinishes] [data-wf-tile="pack"]') === '100', 'adhesive, grout density and spacer pack on a tile type');
    await shot('6-wallpanel');
  } else ok(false, 'the Wall finishes panel did not open');
  const real = problems.filter((x) => !(/429/.test(x) && [...throttled].some((u) => /hardware/.test(u))));
  ok(real.length === 0, 'no console errors', real.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e));
  console.log(problems.slice(0, 6));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'stopped.png') }).catch(() => {});
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
