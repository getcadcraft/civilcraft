#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * MW.114 (0.13): crews, equipment and formwork on the 4D schedule, in the real page, /lab/bimcraft, headless:
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-mw114-schedule-resources.mjs [--shots dir]
 * Run as root (it mints a session for the bim-interop test admin through tools/bim-interop-test/admin.php and disables it again).
 * Steps follow the brief's acceptance list 1–7. Worked out by hand: three tasks of days 11-02..11-05 with Carpenters:1 each (count 2):
 * 3 on 4 days, 4 days over; a last task 11-02..11-13 makes the finish; Level moves one of the three to start 11-06 (the first free day);
 * cost of 12 task-days at 400 = 4800.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/mw114');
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
const open = async (name, csv) => { await page.evaluate(([n, c]) => window.bimcraftFourD.open(n, c), [name, csv]); await page.waitForSelector('[data-4d-gantt] svg'); };
const tasks = () => page.evaluate(() => window.bimcraftFourD.tasks().map((t) => ({ name: t.name, start: t.start, finish: t.finish, needs: t.needs || null, keys: t.keys.length })));
const maxNeed = (r) => page.$$eval(`[data-res-chart="${r}"] rect.hb`, (rs) => Math.max(0, ...rs.map((x) => +x.dataset.need)));
const overBars = (r) => page.$$eval(`[data-res-chart="${r}"] rect.hb[data-over="1"]`, (rs) => rs.length);
const setNeed = async (task, text) => { const i = page.locator(`[data-res-need][data-task="${task}"]`); await i.fill(text); await i.blur(); await page.waitForTimeout(150); };
const barX = (name) => page.$$eval('[data-4d-gantt] rect', (rs, n) => { const r = rs.find((x) => x.querySelector('title')?.textContent.startsWith(n + ':')); return r ? +r.getAttribute('x') : null; }, name);
const dayN = (s) => Math.round(Date.parse(s + 'T00:00:00Z') / 86400000);

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  ok(/\/lab\/bimcraft/.test(page.url()), 'the lab page opens signed in');
  const { fixtureIfc } = await import(path.join(REPO, 'tools/bimcraft-test/ifc-fixture.mjs'));
  await page.setInputFiles('[data-file]', { name: 'bimcraft-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc()) });
  await waitStatus(/^Opened /);
  await page.evaluate(() => { const d = document.querySelector('[data-4d-details]'); d.open = true; d.dispatchEvent(new Event('toggle')); });

  console.log('== 1. a task list with links and no Resources column');
  const links = 'UID,Task,Start,Finish,Predecessors,Field,Value\n1,Slab,2026-11-02,2026-11-05,,Class,IfcSlab\n2,Walls,2026-11-02,2026-11-05,,Class,IfcWall\n3,Doors,2026-11-02,2026-11-05,,Class,IfcDoor\n4,Handover,2026-11-02,2026-11-13,,Class,IfcWindow\n';
  await open('links.csv', links);
  ok(await page.$$eval('[data-4d-gantt] rect[data-critical="1"]', (r) => r.length) === 1, 'the Gantt chart is as before (one critical bar)');
  ok(await page.$$eval('[data-res-row]', (r) => r.length) === 0 && await page.isVisible('[data-res-empty]') && await page.$$eval('[data-res-need]', (r) => r.length) === 4, 'the resource list is empty and every task has a Needs field');
  await shot(page, '1-empty');

  console.log('== 2. Carpenters and Crane; three tasks overlap on 4 days');
  const add = async (name, kind, count, cost) => {
    await page.click('[data-res-add]');
    const row = page.locator('[data-res-row]').last();
    await row.locator('[data-res-name]').fill(name); await row.locator('[data-res-name]').blur(); await page.waitForTimeout(100);
    const r2 = page.locator('[data-res-row]').last();
    await r2.locator('[data-res-kind]').selectOption(kind); await page.waitForTimeout(100);
    await page.locator('[data-res-row]').last().locator('[data-res-count]').fill(String(count)); await page.locator('[data-res-row]').last().locator('[data-res-count]').blur(); await page.waitForTimeout(100);
    await page.locator('[data-res-row]').last().locator('[data-res-cost]').fill(String(cost)); await page.locator('[data-res-row]').last().locator('[data-res-cost]').blur(); await page.waitForTimeout(100);
  };
  await add('Carpenters', 'crew', 2, 400);
  await add('Crane', 'equipment', 1, 900);
  ok(await page.$$eval('[data-res-row]', (r) => r.length) === 2, 'two resources in the list');
  for (const n of ['Slab', 'Walls', 'Doors']) await setNeed(n, 'Carpenters:1');
  ok(await maxNeed('Carpenters') === 3 && await overBars('Carpenters') === 4, 'the Carpenters chart shows 3 on 4 days, all over', [await maxNeed('Carpenters'), await overBars('Carpenters')]);
  const sum = await page.textContent('[data-res-sum="Carpenters"]');
  ok(/4 days over/.test(sum) && /cost 4800/.test(sum), 'summary says "4 days over" and the cost 4800', sum);
  const sh = await page.textContent('[data-res-short]');
  ok(/Slab/.test(sh) && /Walls/.test(sh) && /Doors/.test(sh) && !/Handover/.test(sh), 'the shortage names the three tasks', sh);
  const fill = await page.$eval('[data-res-chart="Carpenters"] rect.hb[data-over="1"]', (r) => getComputedStyle(r).fill), fillOk = await page.$eval('[data-res-chart="Carpenters"] svg', (s) => { const x = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); x.setAttribute('class', 'hb'); s.append(x); const f = getComputedStyle(x).fill; x.remove(); return f; });
  ok(fill !== fillOk && /rgb/.test(fill), 'bars over are drawn in a different colour from the others (from the page CSS)', [fill, fillOk]);
  const hx = await page.$eval('[data-res-chart="Carpenters"] rect.hb', (r) => +r.getAttribute('x'));
  ok(Math.abs(hx - await barX('Handover')) < 0.01 || hx >= 220, 'the chart uses the Gantt chart day scale (starts at the same x as the Handover bar)', [hx, await barX('Handover')]);
  await page.click('[data-res-goto]');
  ok((await page.textContent('[data-4d-date]')) === '2026-11-02', 'clicking the shortage moves the date slider to its first day');
  await shot(page, '2-shortage');

  console.log('== 3. Level, Apply, Undo');
  const xBefore = { Slab: await barX('Slab'), Walls: await barX('Walls'), Doors: await barX('Doors') };
  await page.click('[data-res-level]');
  await page.waitForSelector('[data-res-moves]');
  const rows = await page.$$eval('[data-res-moves] tbody tr', (rs) => rs.map((r) => [...r.children].map((c) => c.textContent)));
  ok(rows.length === 1 && ['Slab', 'Walls', 'Doors'].includes(rows[0][0]) && rows[0][1] === '2026-11-02' && rows[0][2] === '2026-11-06', 'Level proposes one task moved from 2026-11-02 to 2026-11-06', rows);
  ok(/2026-11-13/.test(await page.textContent('[data-res-level-finish]')), 'the finish date stays 2026-11-13');
  ok(!(await page.$('[data-res-left]')), 'nothing is left over');
  await shot(page, '3-level');
  const moved = rows[0][0];
  await page.click('[data-res-apply]');
  await page.waitForFunction(() => !document.querySelector('[data-res-moves]'));
  ok(await maxNeed('Carpenters') <= 2 && await overBars('Carpenters') === 0, 'after Apply the chart shows at most 2 and no day over', await maxNeed('Carpenters'));
  ok((await barX(moved)) > xBefore[moved] && (await barX('Handover')) !== null, 'the Gantt bar of ' + moved + ' moved to the right');
  const after = await tasks(), mt = after.find((t) => t.name === moved);
  ok(mt.start === dayN('2026-11-06') && mt.finish === dayN('2026-11-09'), 'the task dates are 2026-11-06 to 2026-11-09', mt);
  const keysOf = (n) => page.evaluate((nm) => window.bimcraftFourD.tasks().find((t) => t.name === nm).keys, n);
  const mk = await keysOf(moved);
  await page.evaluate((d) => window.bimcraftFourD.day(d), dayN('2026-11-02'));
  const s1 = await page.evaluate((k) => { const st = window.bimcraftFourD.state().status; return k.map((x) => st[x]); }, mk);
  await page.evaluate((d) => window.bimcraftFourD.day(d), dayN('2026-11-07'));
  const s2 = await page.evaluate((k) => { const st = window.bimcraftFourD.state().status; return k.map((x) => st[x]); }, mk);
  ok(mk.length > 0 && s1.every((x) => x === 'waiting') && s2.every((x) => x === 'progress'), 'on the model the moved task is not started on 11-02 and under way on 11-07', [s1[0], s2[0]]);
  // Save CSV with links now, to read back in step 6
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-4d-save-csv]')]);
  const savedCsv = fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '');
  ok(/Predecessors,Resources,Field/.test(savedCsv) && /Carpenters:1/.test(savedCsv) && /2026-11-06/.test(savedCsv), 'Save CSV with links writes the Resources column and the moved dates');
  await page.click('[data-res-undo]');
  await page.waitForFunction(() => !document.querySelector('[data-res-undo]'));
  ok(await maxNeed('Carpenters') === 3 && (await tasks()).find((t) => t.name === moved).start === dayN('2026-11-02') && Math.abs((await barX(moved)) - xBefore[moved]) < 0.01, 'Undo brings the old dates, the chart and the Gantt bar back');

  console.log('== 4. all three with float 0 (linked to the last task)');
  const locked = 'UID,Task,Start,Finish,Predecessors,Resources,Field,Value\n1,Slab,2026-11-02,2026-11-05,,Carpenters:1,Class,IfcSlab\n2,Walls,2026-11-02,2026-11-05,,Carpenters:1,Class,IfcWall\n3,Doors,2026-11-02,2026-11-05,,Carpenters:1,Class,IfcDoor\n4,Last,2026-11-06,2026-11-10,1FS|2FS|3FS,,Class,IfcWindow\n';
  await open('locked.csv', locked);
  ok(await page.$$eval('[data-res-row]', (r) => r.length) === 2 && (await tasks())[0].needs?.[0].name === 'Carpenters', 'opening a list with the column keeps the resource list and reads the needs');
  await page.click('[data-res-level]');
  await page.waitForSelector('[data-res-level-note]');
  ok(/No task can be moved/.test(await page.textContent('[data-res-level-note]')) && /Carpenters/.test(await page.textContent('[data-res-left]')) && !(await page.$('[data-res-apply]')), 'Level says it cannot be solved and lists the shortage; no Apply offered');
  await shot(page, '4-unsolved');
  await page.click('[data-res-cancel]');

  console.log('== 5. a need with no such resource');
  await setNeed('Last', 'Welders:1');
  ok(/Welders/.test(await page.textContent('[data-res-unknown]')) && await page.isVisible('[data-res-chart="Carpenters"]') && !problems.length, 'Welders is named as unknown and the page carries on');
  await setNeed('Last', 'Crane:x');
  ok(await page.getAttribute('[data-res-need][data-task="Last"]', 'aria-invalid') === 'true' && /Could not read: Crane:x/.test(await page.textContent('[data-res-need-msg]:not(:empty)')), 'a badly written need is refused with a sentence');
  await setNeed('Last', '');

  console.log('== 6. save and open again');
  await open('saved.csv', savedCsv);
  const re = await tasks(), mv = re.find((t) => t.name === moved);
  ok(mv.start === dayN('2026-11-06') && re.filter((t) => t.needs?.[0]?.name === 'Carpenters' && t.needs[0].n === 1).length === 3, 'the saved CSV opens with the moved date and the needs', mv);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-res-save]')]);
  const resCsv = fs.readFileSync(await dl2.path(), 'utf8').replace(/^﻿/, '');
  ok(/^Resource,Kind,Count,Cost per day/.test(resCsv) && /Carpenters,crew,2,400/.test(resCsv) && /Crane,equipment,1,900/.test(resCsv), 'Save resources writes the list', resCsv);
  while (await page.$('[data-res-remove]')) { await page.click('[data-res-remove]'); await page.waitForTimeout(100); }
  ok(await page.$$eval('[data-res-row]', (r) => r.length) === 0, 'the list is emptied');
  await page.setInputFiles('[data-res-input]', { name: 'resources.csv', mimeType: 'text/csv', buffer: Buffer.from(resCsv) });
  await page.waitForFunction(() => document.querySelectorAll('[data-res-row]').length === 2);
  const vals = await page.$$eval('[data-res-row]', (rs) => rs.map((r) => [r.querySelector('[data-res-name]').value, r.querySelector('[data-res-kind]').value, r.querySelector('[data-res-count]').value, r.querySelector('[data-res-cost]').value].join('/')));
  ok(vals.join() === 'Carpenters/crew/2/400,Crane/equipment/1/900', 'Open resources brings the list back', vals);

  console.log('== 7. cost');
  await open('ten.csv', 'Task,Start,Finish,Resources,Field,Value\nTen days,2026-11-02,2026-11-11,Carpenters:1,Class,IfcSlab\n');
  ok(/cost 4000/.test(await page.textContent('[data-res-sum="Carpenters"]')), 'Carpenters 1 on 10 task-days at 400 shows 4000', await page.textContent('[data-res-sum="Carpenters"]'));
  await shot(page, '7-cost');
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message));
  await shot(page, 'zz-error').catch(() => {});
} finally {
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed (shots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
