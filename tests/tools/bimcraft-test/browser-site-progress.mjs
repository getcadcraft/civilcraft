/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-site-progress.mjs: MW.510, progress marked on site against the 4D schedule, and the baseline, on the real /lab page.
 * Run as root: node tools/bimcraft-test/browser-site-progress.mjs [--shots <dir>]   (heavy browser runs: tools/gpu-remote/run.sh --lab)
 * Cases of the brief: 1 mark and undo/redo, 2 As recorded and Difference, 3 ahead, 4 baseline and shift, 5 CSV and the file reload (marks, baseline).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLab, REPO } from './bk-page.mjs';

const HOUSE = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-site-'));
const L = await openLab({ tag: 'bimsite', units: 'mm', viewport: { width: 1600, height: 1200 } });
const { page, ok } = L;
if (process.argv.includes('--stacks')) page.on('pageerror', (e) => console.log('  STACK ' + String(e.stack).slice(0, 1200)));
const noOffer = () => page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
const download = async (fn) => { await noOffer(); const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), fn()]); const f = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(f); return { name: dl.suggestedFilename(), file: f }; };
const iso = (off) => new Date(Date.now() + off * 86400000).toISOString().slice(0, 10);
const csvOf = (names, fin1) => 'Task,Start,Finish,Field,Value\r\n' + names.map((n, i) => (i === 0 ? `${n},${iso(-20)},${iso(fin1)},Storey,${n}` : `${n},${iso(30)},${iso(40)},Storey,${n}`)).join('\r\n') + '\r\n';
const fd = () => page.evaluate(() => { const d = document.querySelector('[data-4d-details]'); if (d && !d.open) d.open = true; });
const sumOf = () => page.evaluate(() => { const e = document.querySelector('[data-4d-recorded-sum]'); return e ? { behind: Number(e.dataset.behind), ahead: Number(e.dataset.ahead), text: e.textContent } : null; });
const diffRows = () => page.evaluate(() => [...document.querySelectorAll('[data-4d-diff-task]')].map((li) => ({ name: li.getAttribute('data-4d-diff-task'), flag: li.dataset.flag, days: Number(li.dataset.days) })));
const setShow = async (v) => { await page.selectOption('[data-4d-show]', v); await page.waitForTimeout(300); };

try {
  await page.setInputFiles('[data-file]', HOUSE);
  await L.waitStatus(/^Opened /, 120000);
  await page.waitForFunction(() => typeof window.bimcraftSite === 'object' && typeof window.bimcraftFourD === 'object', null, { timeout: 60000 });
  await fd();
  await page.waitForSelector('[data-4d-template]');
  const tpl = await download(() => page.click('[data-4d-template]'));   // the 4D template CSV: one task per storey
  const lv = fs.readFileSync(tpl.file, 'utf8').replace(/^\ufeff/, '').trim().split(/\r?\n/).slice(1).map((l) => l.split(',')[0]);
  ok(lv.length >= 2, 'the sample has storeys', lv);
  // 4D template-like CSV: the first storey was planned to finish 10 days ago, the next one starts in 30 days
  await fd();
  await page.evaluate(([n, t]) => window.bimcraftFourD.open('tasks.csv', t), [lv, csvOf(lv.slice(0, 2), -10)]);
  await page.waitForSelector('[data-4d-task]');
  const tasks = await page.evaluate(() => window.bimcraftFourD.tasks().map((x) => ({ name: x.name, n: x.keys.length })));
  ok(tasks.length === 2 && tasks.every((x) => x.n > 0), 'the task list is open and linked', tasks);
  await page.evaluate((d) => window.bimcraftFourD.day(d), Math.floor(Date.now() / 86400000));
  // case 1: pick the first storey's elements (the task button), Tools > Site progress > Done, dated last week
  await page.click('[data-4d-task] >> nth=0');
  await page.evaluate(() => document.querySelector('[data-site-open]').click());
  await page.waitForSelector('[data-site-apply]');
  await page.waitForFunction(() => Number(document.querySelector('[data-site-picked]')?.dataset.count) > 0, null, { timeout: 15000 });
  await page.selectOption('[data-site-state]', 'done');
  await page.fill('[data-site-on]', iso(-7));
  await page.evaluate(() => document.querySelector('[data-site-apply]').click());
  await L.waitStatus(/marked Done/, 30000);
  const n1 = await page.evaluate(() => window.bimcraftSite.marks().size);
  ok(n1 === tasks[0].n, 'case 1: every element of the first storey is marked Done', [n1, tasks[0].n]);
  await page.evaluate(() => window.bimcraftRes?.api?.ed?.().undo?.());
  const n2 = await page.evaluate(() => window.bimcraftSite.marks().size);
  ok(n2 === 0, 'case 1: one undo takes all the marks off', n2);
  await page.evaluate(() => window.bimcraftRes?.api?.ed?.().redo?.());
  ok(await page.evaluate(() => window.bimcraftSite.marks().size) === tasks[0].n, 'case 1: redo puts them back');
  await L.shot('site-01-marked');
  // case 2: As recorded, today
  await fd();
  await page.evaluate((d) => window.bimcraftFourD.day(d), Math.floor(Date.now() / 86400000));
  await setShow('recorded');
  const solid = await page.evaluate(() => window.bimcraftFourD.state().solid);
  ok(solid === tasks[0].n, 'case 2: As recorded, today: only the marked elements are solid, the rest see-through', [solid, tasks[0].n]);
  await setShow('diff');
  let s = await sumOf(); let rows = await diffRows();
  ok(s && s.behind === 0 && s.ahead === 0, 'case 2: marked as planned (done, planned finish 10 days ago): nothing behind or ahead', s);
  // a task planned done and not marked: move the day so the first task's marks are dated after the day, i.e. the day before the mark
  await page.evaluate((d) => window.bimcraftFourD.day(d), Math.floor(Date.now() / 86400000) - 8);
  await page.waitForTimeout(300);
  s = await sumOf(); rows = await diffRows();
  const r1 = rows.find((r) => r.name === tasks[0].name);
  ok(r1 && r1.flag === 'behind' && r1.days === 2, 'case 2: two days after the planned finish, the mark being dated later: the task is listed behind with 2 days', rows);
  await L.shot('site-02-diff');
  // case 3: a task planned next month with an element marked Done: ahead
  await page.evaluate(() => { const t = window.bimcraftFourD.tasks()[1], k = window.bimcraftRes.api.kb(); window.bimcraftSite.mark('done', new Date(Date.now() - 86400000).toISOString().slice(0, 10), [t.keys[0] - k]); });
  await page.evaluate((d) => window.bimcraftFourD.day(d), Math.floor(Date.now() / 86400000));
  await page.waitForTimeout(300);
  rows = await diffRows();
  const r2 = rows.find((r) => r.name === tasks[1].name);
  ok(r2 && r2.flag === 'ahead' && r2.days === 41, 'case 3: an element marked Done though planned next month: the task is listed ahead (41 days)', rows);
  // case 4: keep as baseline; change a finish; open again: the shift shows
  await page.click('[data-4d-baseline]');
  await page.waitForFunction(() => /^Baseline kept/.test(document.querySelector('[data-4d-baseline-state]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  ok(await page.evaluate(() => !!window.bimcraftSite.baseline()), 'case 4: Keep as baseline stores the dates', await page.textContent('[data-4d-baseline-row]'));
  await page.click('[data-4d-baseline]');
  await page.waitForTimeout(500);
  console.log('  row: ' + (await page.textContent('[data-4d-baseline-row]')) + ' | status: ' + (await page.textContent('[data-status]')));
  ok(await page.locator('[data-4d-baseline-replace]').count() === 1, 'case 4: a second Keep asks before it replaces');
  await page.click('[data-4d-baseline-cancel]');
  await page.evaluate(([n, t]) => window.bimcraftFourD.open('tasks2.csv', t), [lv, csvOf(lv.slice(0, 2), -7)]);
  await page.waitForSelector('[data-4d-shift]');
  const sh = await page.evaluate(() => [...document.querySelectorAll('[data-4d-shift]')].map((e) => [e.getAttribute('data-4d-shift'), e.dataset.start, e.dataset.finish]));
  ok(sh.length === 1 && sh[0][1] === '0' && sh[0][2] === '3', 'case 4: the task whose finish moved 3 days shows +3 against the baseline', sh);
  await L.shot('site-04-shift');
  // case 5: CSV; Save as IFC and reload
  const csv = await download(() => page.click('[data-4d-save-site]'));
  const lines = fs.readFileSync(csv.file, 'utf8').replace(/^﻿/, '').trim().split('\r\n');
  ok(lines.length === 3 && /^Task,Planned start,Planned finish,Baseline start,Baseline finish,Recorded state,Days behind or ahead$/.test(lines[0]) && lines[1].split(',')[4] === iso(-10), 'case 5: the CSV has a row per task with the baseline finish', lines);
  ok(lines[1].split(',')[2] === iso(-7), 'case 5: the planned finish in the CSV is the new one', lines[1]);
  const marksBefore = await page.evaluate(() => window.bimcraftSite.marks().size);
  const ifcDl = await download(() => page.evaluate(() => document.querySelector('[data-save-ifc], [data-save]')?.click()));
  console.log('  saved ' + ifcDl.name);
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', ifcDl.file);
  await L.waitStatus(/^Opened /, 120000);
  await page.waitForFunction(() => typeof window.bimcraftSite === 'object', null, { timeout: 60000 });
  await page.evaluate(() => window.bimcraftPlan?.state?.on || document.querySelector('[data-model-toggle]')?.click());
  const after = await page.evaluate(() => ({ marks: window.bimcraftSite.marks().size, base: !!window.bimcraftSite.baseline() }));
  ok(after.marks === marksBefore && after.base, 'case 5: saved as IFC and opened again, the marks and the baseline are there', [after, marksBefore]);
} catch (e) { console.log('  FAIL error: ' + (e.stack || e).toString().slice(0, 600)); L.ok(false, 'ran to the end'); }
const code = L.done();
await L.close();
process.exit(code);
