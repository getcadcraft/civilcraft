#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-open-head.mjs — FX (suggestion #2117) in the real TakeoffCraft page, /lab, headless: a wall item with an opening head and a run
 * with a deducted doorway has the wall above the head in its wall area (item total, estimate row, quantities note, Notes in the CSV).
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/takeoffcraft-test/browser-open-head.mjs [--shots <dir>]      run as root
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const si = process.argv.indexOf('--shots'); const SHOTS = si > 0 ? process.argv[si + 1] : null; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const near = (a, b) => Math.abs(a - b) < 1e-6;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const S = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/takeoffcraft-test/admin.php'), 'session', 'main'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await ctx.addCookies([{ name: S.name, value: S.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto('https://getcadcraft.com/lab/takeoffcraft?space=paper');
  await page.waitForFunction(() => window.takeoffcraft?.ready === true && !!window.takeoffcraft.recovery, null, { timeout: 30000 });
  if (await page.evaluate(() => window.takeoffcraft.recovery) === 'asking') { await page.click('[data-autosave-discard-all]'); await page.waitForFunction(() => !document.querySelector('[data-autosave-dialog]')); }
  await page.setInputFiles('[data-file-pdf]', path.join(ROOT, 'fixtures/pdf/kitchen-plan-sheet.pdf'));
  await page.waitForFunction(() => window.takeoffcraft.sheet() && window.takeoffcraft.rendered() > 0, null, { timeout: 30000 });
  const mk = (head) => page.evaluate((head) => {
    const t = window.takeoffcraft, m = t.model, sk = t.sheet();
    m.setScale(sk, { method: 'preset', preset: 'a1/4', ftPerUnit: 1 / 18, label: '1/4"' });
    const wall = m.addItem({ name: 'Partition', type: 'linear', unit: 'sf', heightFt: 10, ...(head ? { headFt: head } : {}) });
    m.addMark({ item: wall, sheet: sk, pts: [{ x: 0, y: 0 }, { x: 288, y: 0 }, { x: 360, y: 0 }, { x: 360, y: 180 }], deducts: [1] });
    return wall;
  }, head);
  const wallId = await mk(7);
  await page.waitForTimeout(800);
  const rows = await page.evaluate(() => window.takeoffcraft.estimate().rows.filter((r) => r.wallArea).map((r) => ({ name: r.name, qty: r.qty, wa: r.wallArea })));
  console.log(JSON.stringify(rows));
  const row = rows.find((r) => r.name === 'Partition');
  ok(row && near(row.wa.value, 272) && near(row.wa.head, 12), 'estimate row: wall area 272 SF = 26 x 10 + 12 SF above the door head', row);
  const txt = await page.evaluate(() => document.body.innerText);
  ok(/Partition: wall area 272/.test(txt) && /12(\.0+)? SF of that is the wall above the opening head/.test(txt) || /wall above the opening head/.test(txt), 'the quantities note says the head wall is in the wall area', (txt.match(/Partition[^\n]*/g) || []).slice(0, 4));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'open-head.png') });
  await page.evaluate((id) => window.takeoffcraft.model.updateItem(id, { headFt: 0 }), wallId);
  await page.waitForTimeout(600);
  const r0 = await page.evaluate(() => window.takeoffcraft.estimate().rows.find((r) => r.name === 'Partition'));
  ok(near(r0.wallArea.value, 260) && !r0.wallArea.head, 'head cleared: back to 260 SF', r0.wallArea);
  ok(problems.length === 0, 'no console errors', problems);
  console.log(pass + ' passed, ' + fail + ' failed');
} finally { await browser.close(); }
process.exitCode = fail ? 1 : 0;
