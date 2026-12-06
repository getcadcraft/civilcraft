#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * MW.115 (0.13): Time against the fee in the real page, /lab/bimcraft, headless:
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-mw115-fee-time.mjs [--shots dir]
 * Run as root (it mints a session for the bim-interop test admin through tools/bim-interop-test/admin.php and disables it again).
 * Brief steps 1, 2, 5, 6, 7 are driven for real (the minute of work is 35 s of real clock; the idle step waits a real 65 s with
 * no input). Step 3 stubs document.hidden and dispatches visibilitychange: a real tab switch is NOT driven here.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/mw115');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + JSON.stringify(extra) : '')); } };
const require = createRequire(path.join(REPO, 'tools/bimcraft-test/package.json'));
const { chromium } = require('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/bim-interop-test/admin.php');
const sess = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session'], { encoding: 'utf8' }));
const [cname, cval] = sess.cookie.split('=');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addCookies([{ name: cname, value: cval, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location().url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 90000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const { fixtureIfc } = await import(path.join(REPO, 'tools/bimcraft-test/ifc-fixture.mjs'));
const openFile = async (name) => { await page.setInputFiles('[data-file]', { name, mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc()) }); await waitStatus(/^Opened /); };
const openPanel = async () => { await page.evaluate(() => { if (!window.bimcraftFeeTime.state().open) document.querySelector('[data-fee-open]').click(); }); await page.waitForSelector('[data-fee] [data-fee-table]'); };
const stateText = () => page.textContent('[data-fee-state]');
const cell = (k, id = 's1') => page.textContent(`[data-fee-${k}="${id}"]`);
const secs = (id) => page.evaluate((i) => { const r = window.bimcraftFeeTime.state().rec; let n = 0; for (const d of Object.values(r.days)) n += d[i] || 0; return n; }, id);
const fill = async (sel, v) => { const i = page.locator(sel); await i.fill(String(v)); await i.dispatchEvent('change'); };
const book = async (hours, stage = 's1') => { await page.selectOption('[data-fee-edit-stage]', stage); await page.fill('[data-fee-edit-hours]', String(hours)); await page.fill('[data-fee-edit-note]', 'test'); await page.click('[data-fee-edit-add]'); await page.waitForTimeout(100); };
const jsClick = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);   // a first-visit tour toast can sit over the panel
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  ok(/\/lab\/bimcraft/.test(page.url()), 'the lab page opens signed in');
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('bimcraft.feeTime.')) localStorage.removeItem(k); });
  await page.reload({ waitUntil: 'networkidle' });
  await openFile('house-a.ifc');
  console.log('== 1. six stages, the first current, Counting');
  await openPanel();
  ok(await page.$$eval('[data-fee-row]', (r) => r.length) === 6, 'six stages');
  ok(await page.$eval('[data-fee-current="s1"]', (i) => i.checked), 'the first stage is current');
  const names = await page.$$eval('[data-fee-name]', (i) => i.map((x) => x.value));
  ok(names.join('|') === 'Brief|Concept|Design|Permit|Construction drawings|Site', 'the plain names', names);
  await page.click('[data-fee-current="s1"]');
  await page.waitForTimeout(300);
  ok(/^Counting: Brief/.test(await stateText()), 'the state says Counting: Brief', await stateText());
  ok(/Kept in this browser on this computer\. Not saved in the project, not sent anywhere\./.test(await page.textContent('[data-fee-kept]')) && /house-a\.ifc/.test(await page.textContent('[data-fee-name-note]')), 'the note about where it is kept and the file name');
  await page.screenshot({ path: path.join(SHOTS, '1-open.png') });

  console.log('== 2. figures, a counted stretch, bookings');
  await fill('[data-fee-fee="s1"]', 6000); await fill('[data-fee-budget="s1"]', 60); await fill('[data-fee-rate="s1"]', 80);
  await page.click('[data-fee-current="s2"]');   // the real stretch is counted on stage 2 so stage 1's figures below are exact
  const before = await secs('s2');
  for (let i = 0; i < 7; i++) { await sleep(5000); await page.keyboard.press('Shift'); }
  const after = await secs('s2');
  ok(after - before >= 15 && after - before <= 45, 'about 35 s of real time were counted on the current stage', after - before);
  ok(Number(await page.getAttribute('[data-fee-bar="s2"]', 'data-over') === '0'), 'stage 2 with no figures is not marked over');
  await book(30);
  ok((await cell('hours')) === '30' && (await cell('pct')) === '50 %' && (await cell('cost')) === '2400' && (await cell('left')) === '3600', '30 h booked: 50 %, cost 2400, left 3600', [await cell('hours'), await cell('pct'), await cell('cost'), await cell('left')]);
  ok(await page.getAttribute('[data-fee-bar="s1"]', 'data-over') === '0', 'the bar is not red at 50 %');
  await book(50);
  ok((await cell('pct')) === '133 %' && (await cell('left')) === '−400' && await page.getAttribute('[data-fee-bar="s1"]', 'data-over') === '1', '80 h: the bar is red and left is −400', [await cell('pct'), await cell('left')]);
  const col = await page.$eval('[data-fee-bar="s1"] .bc-fee-fill', (e) => getComputedStyle(e).backgroundColor);
  const col2 = await page.$eval('[data-fee-bar="s2"] .bc-fee-fill', (e) => getComputedStyle(e).backgroundColor);
  ok(col !== col2, 'the over bar has another colour from the ordinary one', [col, col2]);
  await page.fill('[data-fee-currency]', 'CHF'); await page.dispatchEvent('[data-fee-currency]', 'change');
  ok((await cell('left')) === '−400 CHF', 'money is shown with the currency text', await cell('left'));
  await page.screenshot({ path: path.join(SHOTS, '2-over.png') });

  console.log('== 7. a correction below zero is refused');
  await book(-100);
  ok(/Refused: the stage has only 80 hours/.test(await page.textContent('[data-fee-error]')) && (await cell('hours')) === '80', 'minus 100 on 80 is refused in words and the hours stand', await page.textContent('[data-fee-error]'));
  await book(-2000, 's3');
  ok(/Refused/.test(await page.textContent('[data-fee-error]')), 'minus on an empty stage is refused');

  console.log('== 3. a hidden tab (simulated: document.hidden stubbed; a real tab switch is not driven)');
  await page.click('[data-fee-current="s1"]');
  await page.waitForTimeout(200);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
  ok(/^Stopped: the window is not in front/.test(await stateText()), 'hidden: the state says Stopped, at once', await stateText());
  const h1 = await secs('s1'); await sleep(4000); await page.evaluate(() => window.bimcraftFeeTime.tick());
  ok(Math.abs((await secs('s1')) - h1) < 0.01, 'the hours stand still while hidden');
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
  ok(/^Counting/.test(await stateText()), 'back in front: Counting', await stateText());

  console.log('== 4. the idle limit');
  await fill('[data-fee-idle]', 1);
  await sleep(66000);
  await page.evaluate(() => window.bimcraftFeeTime.tick());
  ok(/^Stopped: nothing done for 1 minutes/.test(await stateText()), 'a minute with no input: Stopped, nothing done', await stateText());
  const h2 = await secs('s1'); await sleep(2000); await page.evaluate(() => window.bimcraftFeeTime.tick());
  ok(Math.abs((await secs('s1')) - h2) < 0.01, 'the hours stand still while idle');
  await page.keyboard.press('Shift');
  await page.evaluate(() => window.bimcraftFeeTime.tick());
  ok(/^Counting/.test(await stateText()), 'a click starts it again', await stateText());
  await fill('[data-fee-idle]', 5);

  console.log('== 5. reload; the same project has its hours, another project starts empty');
  const totalBefore = await secs('s1');
  await page.evaluate(() => window.bimcraftFeeTime.save());
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('bimcraft.feeTime.')));
  ok(stored.length === 1 && stored[0] === 'bimcraft.feeTime.house-a.ifc', 'one record in the browser, under the file name', stored);
  await page.reload({ waitUntil: 'networkidle' });
  await openFile('house-a.ifc');
  await openPanel();
  ok((await cell('hours')).length > 0 && Math.abs((await secs('s1')) - totalBefore) < 20 && (await page.inputValue('[data-fee-fee="s1"]')) === '6000', 'after the reload the figures and hours are back', [totalBefore, await secs('s1')]);
  ok(Number((await page.textContent('[data-fee-t-hours]'))) >= 80, 'the total row has them', await page.textContent('[data-fee-t-hours]'));
  await openFile('house-b.ifc');
  await page.waitForTimeout(300); await page.evaluate(() => window.bimcraftFeeTime.tick());
  await page.waitForFunction(() => window.bimcraftFeeTime.state().id === 'house-b.ifc');
  await page.waitForTimeout(300);
  ok((await page.inputValue('[data-fee-fee="s1"]')) === '' && Number(await cell('hours')) < 0.02 && !(await page.inputValue('[data-fee-currency]')), 'another project has its own, empty record', [await cell('hours')]);
  await openFile('house-a.ifc');
  await page.evaluate(() => window.bimcraftFeeTime.tick()); await page.waitForTimeout(300);
  ok((await page.inputValue('[data-fee-fee="s1"]')) === '6000', 'back on the first project: its record again');

  console.log('== 6. the project file has no time record; CSV, Clear, Open CSV');
  // one real edit so that Save writes the file: delete the first element of the model (Edit menu > Delete)
  const saveState = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; const m = v.meshes.find((x) => !x.userData.space); const id = m && [...m.userData.batch.elems.ids][0]; if (id === undefined) return 'no element'; window.bimcraftVis.pick([id]); return 'picked'; });
  await page.evaluate(() => { const d = document.querySelector('[data-edit-menu]'); if (!d.open) d.querySelector('summary').click(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('[data-edit-menu] [role="menuitem"][data-act="delete"]').click());
  await page.waitForTimeout(800);
  let ifcText = null;
  try {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
    ifcText = fs.readFileSync(await dl.path(), 'utf8');
  } catch (e) { console.log('  note  no IFC download (' + saveState + '): ' + e.message.split('\n')[0]); }
  ok(ifcText !== null && ifcText.startsWith('ISO-10303-21') && !/feeTime|bimcraft\.feeTime|Time against/i.test(ifcText), 'the saved project file has no time record in it', { saveState, len: ifcText && ifcText.length });
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-fee-save-csv]')]);
  const csvPath = await dl2.path(), csv = fs.readFileSync(csvPath, 'utf8');
  ok(/Day,Stage,Hours,Note/.test(csv) && /Stage,Name,Fee/.test(csv) && /6000/.test(csv), 'the CSV has the stages and the days blocks');
  const snap = await page.evaluate(() => JSON.stringify(window.bimcraftFeeTime.state().rec));
  await jsClick('[data-fee-clear]');
  ok(await page.isVisible('[data-fee-ask]'), 'Clear asks first');
  await jsClick('[data-fee-no]');
  ok((await page.inputValue('[data-fee-fee="s1"]')) === '6000', 'Cancel keeps everything');
  await jsClick('[data-fee-clear]'); await jsClick('[data-fee-yes]');
  ok((await page.inputValue('[data-fee-fee="s1"]')) === '' && Number(await cell('hours')) === 0 && await page.evaluate(() => !localStorage.getItem('bimcraft.feeTime.house-a.ifc') || JSON.parse(localStorage.getItem('bimcraft.feeTime.house-a.ifc')).edits.length === 0), 'after Clear the record is empty');
  await page.setInputFiles('[data-fee-csv-input]', csvPath);
  await page.waitForSelector('[data-fee-ask]');
  await jsClick('[data-fee-yes]');
  await page.waitForTimeout(200);
  const back = await page.evaluate(() => JSON.stringify(window.bimcraftFeeTime.state().rec));
  const A = JSON.parse(snap), B = JSON.parse(back);
  const sec = (r) => Object.values(r.days).reduce((a, d) => a + Object.values(d).reduce((x, y) => x + y, 0), 0) + r.edits.reduce((a, e) => a + e.seconds, 0);
  ok(B.stages[0].fee === 6000 && B.stages[0].hours === 60 && B.stages[0].rate === 80 && B.currency === 'CHF' && Math.abs(sec(A) - sec(B)) < 0.01 && B.edits.length === A.edits.length, 'Open the CSV: figures, hours and corrections are back', { a: sec(A), b: sec(B) });
  await page.setInputFiles('[data-fee-csv-input]', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
  await page.waitForTimeout(200);
  ok(/not a time record/.test(await page.textContent('[data-fee-error]')), 'a file that is not a time record is refused in words');
  await page.screenshot({ path: path.join(SHOTS, '6-after.png') });

  console.log('== the command and the menu');
  const cmd = await page.evaluate(() => !!document.querySelector('[data-fee-open]'));
  ok(cmd, 'the opener the command clicks is in the page');
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message));
  await page.screenshot({ path: path.join(SHOTS, 'zz-error.png') }).catch(() => {});
} finally {
  const real = problems.filter((x) => !/status of 429.*\/api\/v1\/hardware/.test(x));   // the site's own rate limit on the hardware probe after repeated reloads: not this panel
  if (real.length !== problems.length) console.log('  note  ignored: 429 from /api/v1/hardware (rate limit)');
  ok(!real.length, 'no console errors', real.slice(0, 5).join(' | '));
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed (shots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
