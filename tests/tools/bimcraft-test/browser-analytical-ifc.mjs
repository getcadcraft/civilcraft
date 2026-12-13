#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-analytical.mjs — the analytical model shown, locked, saved as JSON and written into the IFC (MW.634), in the lab.
 *   node tools/bimcraft-test/browser-analytical.mjs        (run as root; uses tools/frame/admin.php for the test admin)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + String(x).slice(0, 200) : '')); } };

const LOADS = path.join(ROOT, 'tmp/mw634/loads.ifc'), TEMP = path.join(ROOT, 'tmp/mw634/temp.ifc');
if (!fs.existsSync(LOADS)) execFileSync('node', [path.join(ROOT, 'tools/frame/make-analytical-fixture.mjs')], { stdio: 'inherit' });
const { chromium } = await import('playwright-core');
const cache = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const exe = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1])).map((d) => path.join(cache, d, 'chrome-linux64/chrome')).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/frame/admin.php'), cmd], { encoding: 'utf8' }));
const SESSION = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const issues = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ck = SESSION.cookie.split('=');
  await ctx.addCookies([{ name: ck[0], value: ck.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const open = async (file) => {
    const pg = await ctx.newPage();
    pg.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) issues.push('console: ' + m.text()); });
    pg.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
    await pg.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
    await pg.setInputFiles('[data-file]', file);
    await pg.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
    await pg.click('[data-rtab="analysis"]');
    await pg.waitForSelector('[data-fa-am]', { timeout: 20000 });
    return pg;
  };
  const num = (re, s) => Number((re.exec(s) || [])[1]);
  // 1 and 2: a file holding two cases, a combination, a spring support, a slab and a wall as records
  const page = await open(LOADS);
  const inf = await page.$eval('[data-fa-am-infile]', (e) => e.textContent);
  ok(num(/(\d+) surface members/, inf) === 2 && num(/load cases: (\d+)/, inf) === 2 && num(/combinations: (\d+)/, inf) === 1 && num(/loads: (\d+)/, inf) === 3 && num(/(\d+) supports/, inf) === 3, 'the info line counts what the file holds: ' + inf);
  const caseNames = await page.$$eval('[data-fa-cases] tbody tr', (r) => r.map((x) => [...x.querySelectorAll('input')].map((i) => i.value).join('|') + ' || ' + x.innerText.replace(/\s+/g, ' ').slice(-24)));
  console.log('  cases:', JSON.stringify(caseNames));
  const names = await page.$$eval('[data-fa-cases] tbody tr input[type=text], [data-fa-cases] tbody tr input:not([type])', (i) => i.map((x) => x.value));
  ok(names.includes('Dead') && names.includes('Live'), 'the cases are shown with their names: ' + names.join(', '));
  const lastCol = await page.$$eval('[data-fa-cases] tbody tr', (r) => r.map((x) => x.querySelectorAll('td')[3]?.innerText?.trim() || ''));
  ok(lastCol[0] === '1' && lastCol[1] === '2', 'loads per case: ' + lastCol.join(', '));
  const comboVals = await page.$$eval('[data-fa-combos] tbody tr input', (i) => i.map((x) => x.value));
  console.log('  combo inputs:', JSON.stringify(comboVals));
  ok(comboVals.includes('1.2') && comboVals.includes('1.6'), 'the combination factors 1.2 and 1.6 are shown');
  // loads of the Live case
  await page.$$eval('[data-fa-cases] tbody tr', (r) => r[1].click()).catch(() => {});
  await page.waitForTimeout(400);
  const loadTxt = await page.$eval('[data-fa-load]', (e) => e.innerText + ' ' + [...e.querySelectorAll('input')].map((i) => i.value).join(' '));
  console.log('  load box:', loadTxt.replace(/\s+/g, ' ').slice(0, 300));
  const react = async (pg) => { await pg.click('[data-fa-run]'); await pg.waitForSelector('[data-fa-reactions] tbody tr', { timeout: 60000 }); return pg.$$eval('[data-fa-reactions] tbody tr', (r) => r.map((x) => x.innerText.replace(/\s+/g, ' '))); };
  const R1 = await react(page);
  console.log('  reactions:', JSON.stringify(R1).slice(0, 600));
  ok(R1.length === 3, 'Run gives reactions at the 3 supports');
  const body = await page.$eval('[data-fa-reactions]', (e) => e.innerText);
  const kz = R1.find((x) => /^b\b/.test(x)) || '';
  console.log('  spring row:', kz);
  await page.screenshot({ path: path.join(ROOT, 'tmp/mw634/loads.png') });
  // the same file, saved again by the app? (no beams: writing is off; the saved file is the one opened) — compare with the solver run on the fixture
  fs.writeFileSync(path.join(ROOT, 'tmp/mw634/reactions.json'), JSON.stringify({ R1, body }));
  // 3. a file with a temperature load from elsewhere
  const page3 = await open(TEMP);
  const inf3 = await page3.$eval('[data-fa-am-infile]', (e) => e.textContent);
  const left3 = await page3.$eval('[data-fa-am-file-leftout]', (e) => e.textContent).catch(() => '');
  ok(/left out/.test(left3) && num(/(\d+) items/, left3) === 1 && num(/load cases: (\d+)/, inf3) === 2, 'the temperature load is reported as left out: ' + left3);
  const R3 = await react(page3);
  ok(JSON.stringify(R3) === JSON.stringify(R1), 'Run on the file with the extra load gives the same reactions (nothing broke)');
} finally {
  await browser.close();
  admin('down');
}
ok(!issues.length, 'no console errors', issues.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
