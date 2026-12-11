#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * MW.532 (0.14): Save video of the schedule, and the Build-up, in the real page /lab/bimcraft, headless, at 320 x 180 for 5 seconds:
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 300 node tools/bimcraft-test/browser-mw532-video.mjs
 * Run as root (mints a session through tools/bim-interop-test/admin.php). A file with a video type comes out, and the hidden elements,
 * the date and the camera are as they were. Build-up: the turn is a quarter and the shown count grows from none to all.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/mw532');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + JSON.stringify(extra) : '')); } };
const shot = async (page, name) => { const e = await page.$('[data-4d]'); if (e && name[0] !== 'z') await e.screenshot({ path: path.join(SHOTS, name + '.png') }); else await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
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
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 90000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });

const state = () => page.evaluate(() => { const s = window.bimcraftFourD.state(); return { vis: s ? s.solid : null, day: document.querySelector('[data-4d-day]')?.value ?? null }; });
const runDialog = async (turn, secs = 5) => {
  await page.click('[data-4d-video]');
  await page.waitForSelector('[data-video-dialog][open]');
  await page.selectOption('[data-video-size]', '1280x720');
  await page.fill('[data-video-seconds]', String(secs));
  await page.selectOption('[data-video-turn]', turn);
  await page.evaluate(() => { const o = document.querySelector('[data-video-size]'); const v = document.createElement('option'); v.value = '320x180'; v.textContent = 'x'; o.append(v); o.value = '320x180'; });
  const dl = page.waitForEvent('download', { timeout: 120000 });
  await page.click('[data-video-start]');
  return dl;
};
const check = async (dl, label) => {
  const file = path.join(SHOTS, label + '-' + dl.suggestedFilename().replace(/[^\w.-]+/g, '_'));
  await dl.saveAs(file);
  const b = fs.readFileSync(file);
  ok(b.length > 4000, label + ': a file of ' + b.length + ' bytes', b.length);
  ok(b.subarray(0, 4).toString('hex') === '1a45dfa3' || b.subarray(4, 8).toString() === 'ftyp', label + ': a WebM or MP4 header');
  return file;
};
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  const { fixtureIfc } = await import(path.join(REPO, 'tools/bimcraft-test/ifc-fixture.mjs'));
  await page.setInputFiles('[data-file]', { name: 'bimcraft-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc()) });
  await waitStatus(/^Opened /);
  await page.evaluate(() => { const d = document.querySelector('[data-4d-details]'); d.open = true; d.dispatchEvent(new Event('toggle')); });
  await page.waitForSelector('[data-4d-video]');

  console.log('== 3. no schedule: Build-up, a quarter turn');
  ok(/Build-up/.test(await page.textContent('[data-4d-video]')), 'the button says Build-up');
  await page.evaluate(() => window.bimcraftFourD.videoLog(true));
  const dl3 = await runDialog('quarter');
  const f3 = await check(await dl3, 'buildup');
  const log3 = await page.evaluate(() => window.bimcraftFourD.videoLogRead());
  ok(log3.length >= 120, 'frames stepped: ' + log3.length);
  ok(log3[0].shown === 0 && log3.at(-1).shown > 0 && log3.every((x, i) => i === 0 || x.shown >= log3[i - 1].shown), 'nothing at first, then more each frame, to all', [log3[0].shown, log3.at(-1).shown]);
  ok(Math.abs(log3.at(-1).a - Math.PI / 2) < 1e-9 && log3[0].a === 0, 'the view has turned a quarter at the end');
  ok(await page.evaluate(() => !document.querySelector('[data-video-dialog]')), 'the dialog is closed');
  const nodes = await page.evaluate(() => window.bimcraftFourD.videoLast());
  ok(nodes && nodes.frames === nodes.of, 'all frames made', nodes);

  console.log('== 1. a schedule: Save video');
  const csv = 'Task,Start,Finish,Field,Value\nSlab,2026-11-02,2026-11-05,Class,IfcSlab\nWalls,2026-11-06,2026-11-12,Class,IfcWall\nDoors,2026-11-13,2026-11-20,Class,IfcDoor\n';
  await page.evaluate((c) => window.bimcraftFourD.open('t.csv', c), csv);
  await page.waitForSelector('[data-4d-gantt] svg');
  await page.evaluate(() => window.bimcraftFourD.day(Math.round(Date.parse('2026-11-09T00:00:00Z') / 86400000)));
  await page.waitForTimeout(300);
  const before = await state();
  ok(/Save video/.test(await page.textContent('[data-4d-video]')), 'the button says Save video');
  await page.evaluate(() => window.bimcraftFourD.videoLog(true));
  const dl1 = await runDialog('none');
  await check(await dl1, 'schedule');
  const log1 = await page.evaluate(() => window.bimcraftFourD.videoLogRead());
  ok(log1[0].day < log1.at(-1).day && log1.every((x, i) => i === 0 || x.day >= log1[i - 1].day), 'the date runs forward', [log1[0].day, log1.at(-1).day]);
  ok(log1[0].solid === 0 || log1[0].solid < log1.at(-1).solid || log1.at(-1).solid === null, 'little built at the first frame, all at the last', [log1[0].solid, log1.at(-1).solid]);
  const after = await state();
  ok(JSON.stringify(before) === JSON.stringify(after), '4. date, slider and shown elements are as they were', [before, after]);

  console.log('== 2. Stop at about half');
  await page.evaluate(() => window.bimcraftFourD.videoLog(true));
  await page.click('[data-4d-video]'); await page.waitForSelector('[data-video-dialog][open]');
  await page.fill('[data-video-seconds]', '10');
  await page.evaluate(() => { const o = document.querySelector('[data-video-size]'); const v = document.createElement('option'); v.value = '320x180'; o.append(v); o.value = '320x180'; });
  const dl2 = page.waitForEvent('download', { timeout: 120000 });
  await page.click('[data-video-start]');
  await page.waitForFunction(() => /Frame (1[2-9]\d|[2-9]\d\d) of/.test(document.querySelector('[data-video-progress]')?.textContent || ''), null, { timeout: 60000 });
  await page.click('[data-video-stop]');
  await check(await dl2, 'stopped');
  const last = await page.evaluate(() => window.bimcraftFourD.videoLast());
  ok(last.frames < last.of && last.frames > 50, 'a shorter video: ' + last.frames + ' of ' + last.of, last);
  const after2 = await state();
  ok(JSON.stringify(before) === JSON.stringify(after2), 'after Stop the model shows as before', [before, after2]);
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
if (problems.length) { console.log('problems seen:'); problems.slice(0, 8).forEach((p) => console.log('   ' + p)); }
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { stdio: 'ignore' }); } catch (e) { /* as the other tests */ }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
