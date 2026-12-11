#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laps.mjs — MW.501 in the real app at 1280 x 800: a 20 m concrete beam with four bottom bars, the lap pattern chosen in the
 * Concrete tab (equal steps -> staggered -> at positions), a zone with no laps, a zone no lap can avoid (reported with its place), the
 * drawing choices (ticks, mark), the file read back, undo, no console errors.
 *   node tools/detailcraft-test/browser-laps.mjs [--shots <dir>]   (root: a signed-in lab session)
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
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const lab = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' })).cookie.split('=');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const settle = () => page.waitForTimeout(200);
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const item = () => dc(() => { const it = window.detailcraft.rcBuild.items[0]; return { laps: it.res.laps.filter((l) => l.role === 'bot').map((l) => ({ at: l.at, n: l.n, provided: l.provided, req: l.req })), marks: it.res.marks.length, issues: it.res.lapIssues, checks: it.checks.filter((c) => c.status === 'fail').map((c) => c.code), lens: [...new Set(it.res.groups.filter((g) => g.role === 'bot').map((g) => Math.round(g.length)))] }; });
try {
  await ctx.addCookies([{ name: lab[0], value: lab.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.detailcraft && !!window.detailcraft.rc);
  const id = await dc(() => window.detailcraft.model.change('beam', (tx) => tx.addRc({ kind: 'beam', a: [0, 0, 0], b: [20000, 0, 0], ends: { top: 'straight', bot: 'straight' }, bot: { bar: '#7', n: 4 } })));
  await page.click('[data-tab="rc"]');
  await dc((rid) => window.detailcraft.select({ kind: 'rc', id: rid }), id);
  await page.waitForSelector('#dc-rc-lp-mode', { timeout: 8000 });
  let r = await item();
  ok(r.laps.length === 1 && r.laps[0].n === 4 && r.marks === 0, 'equal steps: one lap section with the 4 bars, side by side (no marks)', JSON.stringify(r.laps));
  await page.selectOption('#dc-rc-lp-mode', 'stagger'); await settle();
  r = await item();
  ok(r.laps.length === 2 && r.laps.every((l) => l.n === 2) && r.lens.length === 2, 'Staggered: two lap sections of 2 bars; two cut lengths in the schedule', JSON.stringify(r));
  const rows = await page.locator('[data-rc-laps] tbody tr').count();
  ok(rows >= 2, 'the Laps and anchorage table lists both sections (' + rows + ' rows)');
  const gap = Math.abs(r.laps[1].at - r.laps[0].at), want = Math.ceil(1.3 * r.laps[0].provided / 25 - 1e-9) * 25;
  ok(Math.abs(gap - want) < 0.11, 'sections are 1.3 laps apart, up to 25 mm: ' + gap + ' vs ' + want);
  await shot('1-staggered');
  await page.selectOption('#dc-rc-lp-mode', 'at'); await settle();
  await page.fill('#dc-rc-lp-at', '8000, 12000'); await page.press('#dc-rc-lp-at', 'Tab'); await settle();
  r = await item();
  ok(r.laps.length === 2 && r.laps.some((l) => Math.abs(l.at - 8000) < 0.11) && r.laps.some((l) => Math.abs(l.at - 12000) < 0.11), 'At positions 8000 and 12000: laps centred there', JSON.stringify(r.laps));
  await page.selectOption('#dc-rc-lp-mode', 'equal'); await settle();
  await page.click('[data-rc-lap-free-add]'); await settle();
  r = await item();
  ok(await page.locator('[data-rc-lap-free] tbody tr').count() === 1, 'Mark a zone with no laps adds a row');
  // the zone is a third to two thirds of the beam for the bottom bars: the lap at 10 000 must leave it, which a 1350 mm lap cannot do inside 12 m pieces
  ok(r.issues.some((q) => q.code === 'lap-zone') && r.checks.includes('lap-zone'), 'a lap that cannot keep out of the middle third is reported (check lap-zone, with its place)', JSON.stringify(r.issues));
  const txt = await page.locator('[data-rc-checks] li').allTextContents();
  ok(txt.some((s) => /cannot keep out of the no-lap zone/.test(s) && /\d+ mm/.test(s)), 'the check says it in words with the place: ' + (txt.find((s) => /no-lap/.test(s)) || ''));
  await dc((rid) => window.detailcraft.model.change('zone', (tx) => tx.updateRc(rid, { lapPlan: { free: [{ from: 9600, to: 10400, role: 'bot' }] } })), id);
  await settle();
  r = await item();
  ok(!r.issues.length && r.laps.every((l) => l.at + l.provided / 2 <= 9600.5 || l.at - l.provided / 2 >= 10399.5), 'a narrower zone: the lap moves out of it, nothing reported', JSON.stringify(r.laps));
  await shot('2-zone');
  await page.selectOption('#dc-rc-lp-draw', 'ticks'); await settle();
  r = await item();
  ok(r.marks > 0, 'One line, a tick at each end: ' + r.marks + ' marks drawn');
  await shot('3-ticks');
  await page.selectOption('#dc-rc-lp-draw', 'mark'); await settle();
  const m2 = (await item()).marks;
  ok(m2 > r.marks, 'One line, a lap mark: ' + m2 + ' strokes');
  // file and undo
  const back = await dc(() => { const t = window.detailcraft.model.toJSON(); return JSON.parse(t).rc.elements[0].lapPlan; });
  ok(back.draw === 'mark' && back.free.length === 1 && back.free[0].from === 9600, 'the plan is in the saved file: ' + JSON.stringify(back));
  await page.keyboard.press('Control+z'); await settle();
  const after = await dc(() => window.detailcraft.model.state.rc.elements[0].lapPlan.draw);
  ok(after === 'ticks', 'undo takes the last choice back (' + after + ')');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('error').catch(() => {}); }
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
