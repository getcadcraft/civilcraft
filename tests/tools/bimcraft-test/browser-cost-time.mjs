#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cost-time.mjs — MW.258 in the lab, headless, real clicks, on the small fixture building: a price table, a 4D schedule, a time line (400 a week
 * from the first task to the last), the total, curve and month table, the CSV, the last finish two weeks later (+800), edit and delete, then Export IFC with
 * "Cost plan and schedule" ticked (IFC4 and IFC 4.3) and the file opened again.
 *   node tools/bimcraft-test/browser-cost-time.mjs [--shots <dir>]
 * Run as root: a session minted for its own test admin. Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureIfc } from './ifc-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const num = (s) => Number(String(s).replace(/,/g, ''));
const file = (name, text, mimeType = 'text/csv') => ({ name, mimeType, buffer: Buffer.from(text) });
const schedule = (lastFinish) => 'Task,Start,Finish,Field,Value\nGround floor,2026-11-02,2026-11-29,Storey,Level 1\nSlab,2026-11-30,2026-12-13,Class,IfcSlab\nUpper walls,2026-12-14,' + lastFinish + ',Storey,Level 2\n';

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimenergy'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* private window */ } });   // the first-run tour card would cover the panel's buttons
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const pane = page.locator('[data-energy-cost]');
const q = (sel) => pane.locator(sel);
const shot = async (name, loc) => { if (SHOTS) await (loc || page).screenshot({ path: path.join(SHOTS, name + '.png') }); };
const download = async (click) => { const [dl] = await Promise.all([page.waitForEvent('download'), click()]); return fs.readFileSync(await dl.path()); };
const openCost = async () => {
  await page.click('[data-rtab="energy"]');
  await page.waitForSelector('[data-energy-cost] [data-cost5d-check]', { state: 'attached' });
  const d = page.locator('details:has(> [data-energy-cost])');
  if (!(await d.evaluate((n) => n.open))) await d.locator('> summary').click();
};
const loadSchedule = async (finish) => {
  await page.setInputFiles('[data-4d-input]', file('schedule-' + finish + '.csv', schedule(finish)));
  await waitStatus(/schedule-/);
};
const run = async () => {
  await q('[data-cost5d-check]').click();
  await q('[data-cost5d-result]').waitFor();
  const text = await q('[data-cost5d-total]').innerText();
  return { total: num(/Total: ([\d,.]+)/.exec(text)[1]), text };
};
const monthRows = () => q('[data-cost5d-months] tbody tr').evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => c.textContent)));

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', file('fixture.ifc', fixtureIfc(), 'application/x-step'));
  await waitStatus(/^Opened /, 90000);
  await loadSchedule('2027-01-10');
  await openCost();
  await q('[data-cost5d-paste]').fill('id,match,unit,mat,lab,waste\nconc,concrete,m3,150,40,0.05\n');
  await q('[data-cost5d-paste]').dispatchEvent('change');
  await q('[data-cost5d-import]').click();
  await q('[data-cost5d-save]').click();   // saved in the model: an Undo later rebuilds the pane, which reads the price table from the file
  await pane.getByText('Saved in the file.').waitFor();
  const first = await run();
  ok(first.total > 0, 'the price table prices the schedule: ' + first.total);

  console.log('== a time line: 400 a week, tasks from the first to the last');
  await q('[data-cost5d-time-name]').fill('Site cabins');
  await q('[data-cost5d-time-rate]').fill('400');
  await q('[data-cost5d-time-over]').selectOption('tasks');
  await q('[data-cost5d-time-tasks]').selectOption(['Ground floor', 'Upper walls']);
  await q('[data-cost5d-time-add]').click();
  await q('[data-cost5d-time-row="site-cabins"]').waitFor();
  const withLine = await run();
  // 2026-11-02 .. 2027-01-10 = 70 days = 10 weeks
  ok(Math.round((withLine.total - first.total) * 100) === 400000, 'the total rises by 400 × 10 weeks = 4,000.00', first.total + ' → ' + withLine.total);
  ok((await q('[data-cost5d-curve]').innerHTML()).includes('<rect') && /Time lines: 4,000\.00/.test(withLine.text), 'the curve and bars are drawn with it', withLine.text);
  const months = await monthRows();
  ok(months.map((r) => r[0]).join() === '2026-11,2026-12,2027-01', 'month table: November to January', JSON.stringify(months));
  ok(num(months.at(-1)[2]) === withLine.total && Math.round(months.reduce((s, r) => s + num(r[1]), 0) * 100) === Math.round(withLine.total * 100) && Math.round(months.reduce((s, r) => s + num(r[4]), 0) * 100) === 400000, 'the last running total is the plan total to the cent; time lines add to 4,000.00', JSON.stringify(months));
  const csv = (await download(() => q('[data-cost5d-csv-result]').click())).toString();
  ok(months.every((r) => csv.includes([r[0], ...r.slice(1).map((x) => num(x).toFixed(2))].join(','))) && csv.includes('Site cabins,400,week,2026-11-02,2027-01-10,10,4000.00'), 'the CSV has the same month rows and the time line', csv);
  await q('[data-cost5d-curve]').evaluate((n) => n.previousElementSibling.previousElementSibling.scrollIntoView({ block: 'start' }));
  await shot('mw258-months');
  await q('[data-cost5d-time]').evaluate((n) => n.scrollIntoView({ block: 'start' }));
  await shot('mw258-time-form');

  console.log('== the last finish two weeks later');
  await loadSchedule('2027-01-24');
  await openCost();
  const later = await run();
  ok(Math.round((later.total - withLine.total) * 100) === 80000, 'the line costs 800 more, untouched', withLine.total + ' → ' + later.total);

  console.log('== edit, delete, undo');
  await q('[data-cost5d-time-edit="site-cabins"]').click();
  await q('[data-cost5d-time-rate]').fill('500');
  await q('[data-cost5d-time-add]').click();
  await pane.getByText('500.00 / Week').waitFor();
  ok(/Time lines: 6,000\.00/.test((await run()).text), 'edited to 500 a week over 12 weeks = 6,000.00');
  await q('[data-cost5d-time-delete="site-cabins"]').click();
  await q('[data-cost5d-time-row]').waitFor({ state: 'detached' });
  ok((await run()).total === first.total, 'deleted: back to the price lines alone');
  await q('[data-cost5d-time-name]').fill('Site cabins');
  await q('[data-cost5d-time-rate]').fill('400');
  await q('[data-cost5d-time-over]').selectOption('all');
  await q('[data-cost5d-time-add]').click();
  await q('[data-cost5d-time-row="site-cabins"]').waitFor();
  const final = await run();
  ok(Math.round((final.total - first.total) * 100) === 480000, 'over the whole schedule: 400 × 12 weeks', String(final.total));
  await page.locator('[data-act="undo"]').first().click();
  const undone = await run();
  ok(undone.total === first.total && await q('[data-cost5d-time-row]').count() === 0, 'one Undo takes the added line away', String(undone.total));
  await page.locator('[data-act="redo"]').first().click();
  ok((await run()).total === final.total, 'Redo brings it back');

  console.log('== Export IFC with Cost plan and schedule, and open it again');
  ok(!(await q('[data-cost5d-ifc-plan]').isChecked()), 'the option is off until ticked');
  await q('[data-cost5d-ifc-plan]').check();
  for (const version of ['IFC4', 'IFC4X3_ADD2']) {
    await openCost();
    await q('[data-cost5d-ifc-plan]').check();
    await q('[data-cost5d-ifc-version]').selectOption(version);
    const bytes = await download(() => q('[data-cost5d-ifc-export]').click()).catch(async (e) => { console.log('  said: ' + await q('[data-cost5d-say]').innerText()); throw e; });
    const text = bytes.toString();
    ok(/IFCCOSTSCHEDULE\(/.test(text) && /IFCWORKSCHEDULE\(/.test(text) && (text.match(/=IFCCOSTITEM\(/g) || []).length === 2 && (text.match(/=IFCTASKTIME\(/g) || []).length === 3 && new RegExp("FILE_SCHEMA\\(\\('" + (version === 'IFC4' ? "IFC4'" : 'IFC4X3')).test(text), version + ': the file has the cost schedule (2 lines) and the work schedule (3 tasks)');
    await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
    await page.setInputFiles('[data-file]', { name: 'plan-' + version + '.ifc', mimeType: 'application/x-step', buffer: bytes });
    await waitStatus(/^Opened /, 90000);
    const d4 = page.locator('[data-4d-details]');
    if (!(await d4.evaluate((n) => n.open))) await d4.locator('> summary').click();
    await page.locator('[data-4d-task]').first().waitFor({ state: 'attached' });
    const names = await page.locator('[data-4d-task]').allTextContents();
    const counts = await page.locator('[data-4d-tasks] li .n').allTextContents();
    ok(names.join() === 'Ground floor,Slab,Upper walls', version + ': the tasks are back without a CSV: ' + names.join(', ') + ' (' + counts.join(', ') + ')');
    await openCost();
    ok(await q('[data-cost5d-time-row="site-cabins"]').count() === 1, version + ': the time line is back');
    const back = await run();
    ok(back.total === final.total, version + ': the same total, ' + back.total, back.text);
    await shot('mw258-reopened-' + version, pane);
    if (version !== 'IFC4') continue;
    console.log('== the same file without our price table: the cost schedule\'s lines as fixed amounts');
    await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
    await page.setInputFiles('[data-file]', file('other.ifc', text.replace("'CadCraft_Cost5D'", "'Other_Set'"), 'application/x-step'));
    await waitStatus(/^Opened /, 90000);
    await openCost();
    const other = await run();
    ok(other.total === final.total && /used as fixed amounts/.test(await q('[data-cost5d-say]').innerText()) && await q('[data-cost5d-time-row="site-cabins"]').count() === 1, 'the cost lines and the time line come from the IFC entities, said as fixed amounts: ' + other.total, other.text + ' | ' + await q('[data-cost5d-say]').innerText());
    await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
    await page.setInputFiles('[data-file]', { name: 'plan.ifc', mimeType: 'application/x-step', buffer: bytes });
    await waitStatus(/^Opened /, 90000);
    await openCost();
  }
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  await shot('mw258-failed');
}

try {
  console.log('== MW.561 versions, baseline, compare');
  const sched = (slab) => 'Task,Start,Finish,Field,Value\nGround floor,2026-11-02,2026-11-29,Storey,Level 1\nSlab,' + slab + ',Class,IfcSlab\nUpper walls,2026-12-14,2027-01-10,Storey,Level 2\n';
  const prices = (mat) => 'id,match,unit,mat,lab,waste\nconc,concrete,m3,' + mat + ',40,0.05\n';
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', file('fixture.ifc', fixtureIfc(), 'application/x-step'));
  await waitStatus(/^Opened /, 90000);
  await page.setInputFiles('[data-4d-input]', file('schedule-a.csv', sched('2026-11-30,2026-12-13')));
  await waitStatus(/schedule-a/);
  await openCost();
  const setPrice = async (mat) => { await q('[data-cost5d-paste]').fill(prices(mat)); await q('[data-cost5d-paste]').dispatchEvent('change'); await q('[data-cost5d-import]').click(); };
  await setPrice(150);
  await q('[data-cost5d-save]').click();
  await pane.getByText('Saved in the file.', { exact: true }).waitFor();
  await q('[data-cost5d-time-name]').fill('Site cabins');
  await q('[data-cost5d-time-rate]').fill('400');
  await q('[data-cost5d-time-add]').click();
  await q('[data-cost5d-time-row="site-cabins"]').waitFor();
  const tender = await run();
  await q('[data-cost5d-ver-name]').fill('Tender');
  await q('[data-cost5d-ver-save]').click();
  await q('[data-cost5d-ver="v1"]').waitFor();
  ok(/Tender/.test(await q('[data-cost5d-ver="v1"]').innerText()) && (await q('[data-cost5d-ver="v1"]').innerText()).includes(tender.total.toLocaleString('en-US', { minimumFractionDigits: 2 })), 'Save version "Tender": it is listed with its date and its total ' + tender.total);
  ok(await q('[data-cost5d-baseline-line]').count() === 0, 'no baseline yet: one line on the curve');
  // raise one price, move one task a month later
  await setPrice(160);
  await q('[data-cost5d-save]').click();
  await pane.getByText('Saved in the file.', { exact: true }).waitFor();
  await page.setInputFiles('[data-4d-input]', file('schedule-b.csv', sched('2026-12-30,2027-01-12')));
  await waitStatus(/schedule-b/);
  await openCost();
  const now = await run();
  ok(now.total !== tender.total, 'the present plan differs from Tender: ' + tender.total + ' → ' + now.total);
  await q('[data-cost5d-ver-base="v1"]').click();
  await q('[data-cost5d-ver-unbase="v1"]').waitFor();
  const afterBase = await run();
  const heads = await q('[data-cost5d-months] thead th').allInnerTexts();
  ok(await q('[data-cost5d-curve] [data-cost5d-baseline-line]').count() === 1 && await q('[data-cost5d-curve] polyline').count() === 2, 'set as baseline: two lines on the curve, the second one lighter');
  ok(heads.slice(-2).join() === 'Baseline,Difference', 'the month table has Baseline and Difference columns', heads.join());
  const mrows = await monthRows();
  const tot = mrows.find((r) => r[0] === 'Total');
  ok(tot && Math.round(num(tot[5]) * 100) === Math.round(tender.total * 100) && Math.round(num(tot[6]) * 100) === Math.round((afterBase.total - tender.total) * 100), 'the Total row: baseline ' + tender.total + ', difference ' + (Math.round((afterBase.total - tender.total) * 100) / 100), JSON.stringify(tot));
  const body = mrows.filter((r) => r[0] !== 'Total' && !/no task/i.test(r[0]));
  ok(Math.round(body.reduce((t, r) => t + num(r[6]), 0) * 100) + Math.round(num((mrows.find((r) => /no task/i.test(r[0])) || [0, 0, 0, 0, 0, 0, 0])[6]) * 100) === Math.round(num(tot[6]) * 100), 'the month differences add up to the total difference to the cent');
  await shot('mw561-baseline', q('[data-cost5d-curve]'));
  const csv2 = (await download(() => q('[data-cost5d-csv-result]').click())).toString();
  ok(csv2.includes('time lines,baseline,difference') && body.every((r) => csv2.includes(r[0] + ',' + num(r[1]).toFixed(2))), 'the CSV carries Baseline and Difference too');
  console.log('-- Compare Tender with the present plan');
  await q('[data-cost5d-cmp-a]').selectOption('v1');
  await q('[data-cost5d-cmp-b]').selectOption('present');
  await q('[data-cost5d-cmp-go]').click();
  await q('[data-cost5d-cmp-result]').waitFor();
  const secs = await q('[data-cost5d-cmp-sec]').evaluateAll((n) => n.map((x) => x.getAttribute('data-cost5d-cmp-sec') + ':' + x.querySelectorAll('tbody tr').length));
  const repriced = Number(secs.find((x) => x.startsWith('repriced:'))?.split(':')[1] || 0), moved = secs.find((x) => x.startsWith('moved:'));
  ok(repriced > 0 && moved === 'moved:1' && secs.length === 2, 'Compare lists the repriced lines and the one moved task, nothing else', secs.join());
  ok((await q('[data-cost5d-cmp-sec="moved"]').innerText()).includes('Slab'), 'the moved task is Slab');
  await shot('mw561-compare', q('[data-cost5d-compare]'));
  const ccsv = (await download(() => q('[data-cost5d-cmp-csv]').click())).toString();
  ok(ccsv.split('\r\n').filter((l) => l.startsWith('repriced,')).length === repriced && ccsv.split('\r\n').filter((l) => l.startsWith('task moved,')).length === 1 && !/^(added|removed|quantity|task added|task removed),/m.test(ccsv), 'the CSV has the same rows');
  console.log('-- a name that starts with =, the limit, save and reopen');
  await q('[data-cost5d-ver-name]').fill('=Later');
  await q('[data-cost5d-ver-save]').click();
  await q('[data-cost5d-ver="v2"]').waitFor();
  const bytes561 = await download(() => q('[data-cost5d-ifc-export]').click());
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'versions.ifc', mimeType: 'application/x-step', buffer: bytes561 });
  await waitStatus(/^Opened /, 90000);
  await openCost();
  ok(await q('[data-cost5d-ver="v1"]').count() === 1 && await q('[data-cost5d-ver="v2"]').count() === 1 && /baseline/.test(await q('[data-cost5d-ver="v1"]').innerText()) && await q('[data-cost5d-ver-unbase="v1"]').count() === 1, 'saved and reopened: both versions and the baseline choice are there');
  await shot('mw561-versions', q('[data-cost5d-versions]'));
  await q('[data-cost5d-ver-del="v2"]').click();
  await q('[data-cost5d-ver="v2"]').waitFor({ state: 'detached' });
  ok(await q('[data-cost5d-ver="v1"]').count() === 1, 'a version can be deleted');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  await shot('mw561-failed');
}
await browser.close();
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
console.log(`\nbrowser-cost-time: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
