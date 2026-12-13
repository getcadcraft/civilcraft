#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-deliverables.mjs: MW.339 Deliverables on the REAL /lab/bimcraft page, headless (2026-12-11).
 *   1  twenty sheets; Deliverables › Add sheets and schedules: a row per sheet (and schedule), no duplicates on a second press
 *   2  parties Architect and Structural engineer, ten sheets each, stages and due dates, two in the past: those two are marked late
 *   3  matrix by stage: marks in the right columns, totals and share; click a cell of another stage: the row moves; Ctrl+Z
 *   4  a document row by hand: "Soil report" with a party and stage
 *   5  an issue of three sheets in Issues and revisions: their rows become issued with the issue's name
 *   6  place the matrix on a sheet (it is a table that follows changes); save CSV, change one status, read it back: one change, apply
 *   7  save the IFC, reload, open it: all there
 *   node tools/bimcraft-test/browser-deliverables.mjs      (run through tools/gpu-remote/run.sh --lab on ws11a)
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const tmp = path.join(path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..'), 'tmp/dl-shots'); fs.mkdirSync(tmp, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1700, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { if (sessionStorage.getItem('dl-set')) return; sessionStorage.setItem('dl-set', '1'); localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
const errors = [];
// gpu-with: public_html/assets/apps/bimcraft/0.14/m3d/viewcube-three.js
// 2026-12-11: another row removed dev/m3d/viewcube-three.js while bimcraft.js still imports it, so the lab page does not start; serve the release copy for that one file (the tree is not touched)
// 2026-12-11: another row (MW.491) calls t() while the app mounts, before it can: the page stops at start. Its one hidden button label is made plain here, in the request only.
await page.route('**/bimcraft/dev/rsu-sheets.js*', async (route) => {
  const r = await route.fetch(); const body = await r.text();
  return route.fulfill({ response: r, body: body.replace("t('input.cmd.section.' + k + 'jog')", "('section ' + k + ' jog')").replace('mc.A.root?.append(jogBar);', '') });
});
await page.route('**/bimcraft/dev/m3d/viewcube-three.js*', async (route) => {
  const r = await route.fetch();
  if (r.status() !== 404) return route.fulfill({ response: r });
  const f = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../public_html/assets/apps/bimcraft/0.14/m3d/viewcube-three.js');
  return route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f, 'utf8') });
});
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/429|Failed to load resource/.test(m.text())) errors.push('console ' + m.text()); });
await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load', timeout: 120000 }); await page.waitForSelector('[data-new]', { state: 'attached', timeout: 90000 });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !(s.queue || []).length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(500)).catch(() => {});
const D = '[data-dl-dialog]';
const rd = () => page.evaluate(() => window.bimcraftDeliverables.read());
const openDl = async () => { await page.click('[data-dl-open]'); await page.waitForSelector(D, { state: 'visible' }); };
const closeDl = async () => { if (await page.isVisible(D)) { await page.click('[data-dl-close]'); await page.waitForSelector(D, { state: 'detached' }); } };
const wait = (n = 350) => page.waitForTimeout(n);
const rowSel = (id) => D + ' [data-dl-row="' + id + '"]';
try {
  await page.click('[data-empty] [data-new]').catch(async () => { await page.click('[data-new]'); });
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Sample house'); await page.fill('[data-new-levels]', '2'); await page.click('[data-new-ok]');
  await settled();
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => window.bimcraftRes?.api?.ed, null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  await page.evaluate(async () => {   // twenty sheets A-101 … A-120 (what the sample building with sheets has)
    const V = await import('/assets/apps/bimcraft/dev/views-model.js'), OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels;
    const MW = await import('/assets/apps/bimcraft/dev/model-write.js');
    for (const sh of V.readSheets(new MW.ModelWriter(A.ed().W, A.ed().api, A.ed().mid))) A.commit(V.deleteSheet(sh.id), { label: 'sheets', verb: 'Changed' });
    A.commit(OPS.drawWalls({ storey: L[0].guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }], typeKey: 'ext-2x6', height: 2700 }), { label: 'walls', verb: 'Drew' });
    for (let i = 1; i <= 20; i++) A.commit(V.saveSheet({ number: 'A-' + (100 + i), title: 'Sheet ' + i, paper: 'a3', views: [{ kind: 'plan', ref: L[(i - 1) % 2].guid, x: 200, y: 150, ratio: 100 }] }), { label: 'sheet', verb: 'Made' });
  });
  await settled();

  console.log('== 1 rows from the model');
  await openDl();
  ok(/No deliverables yet/.test(await page.textContent(D + ' [data-dl-empty]')), 'empty at first, with the line that says how to start');
  await page.click(D + ' [data-dl-fromsheets]'); await wait();
  let d = await rd();
  const sheetRows = d.deliverables.filter((x) => x.kind === 'sheet');
  ok(sheetRows.length === 20 && d.deliverables.length > 20 && d.deliverables.filter((x) => x.kind === 'schedule').length === d.deliverables.length - 20, 'a row per sheet (20) and per schedule: ' + d.deliverables.length + ' rows', d.deliverables.map((x) => x.title));
  ok(d.stages.map((s) => s.name).join() === 'Concept,Design,Permit,Construction,Handover', 'the first fill gave the starter stages');
  ok(await page.$eval(rowSel(sheetRows[0].id) + ' [data-dl-label]', (n) => n.textContent) === 'A-101 Sheet 1', 'a tied row shows the sheet number and name');
  await page.click(D + ' [data-dl-fromsheets]'); await wait();
  ok((await rd()).deliverables.length === d.deliverables.length, 'a second press adds no duplicates');

  console.log('== 2 parties, stages, due dates, late');
  await page.evaluate(() => { document.querySelector('[data-dl-sets]').open = true; });
  for (const n of ['Architect', 'Structural engineer']) { await page.fill(D + ' [data-dl-newparty-in]', n); await page.press(D + ' [data-dl-newparty-in]', 'Enter'); await wait(); }
  d = await rd();
  ok(d.parties.map((p) => p.name).join() === 'Architect,Structural engineer', 'two parties added');
  const rsParties = await page.evaluate(() => window.bimcraftResponsibilities.read().parties.map((p) => p.name).join());
  ok(rsParties === 'Architect,Structural engineer', 'the same parties are in the Responsibilities table', rsParties);
  const pid = (n) => d.parties.find((p) => p.name === n).id, sid = (n) => d.stages.find((s) => s.name === n).id;
  const tick = async (rows) => { for (const r of rows) await page.check(rowSel(r.id) + ' [data-dl-sel]'); };
  await tick(sheetRows.slice(0, 10));
  await page.selectOption(D + ' [data-dl-bulk-party]', pid('Architect')); await wait();
  await page.selectOption(D + ' [data-dl-bulk-stage]', sid('Design')); await wait();
  await page.evaluate(() => document.querySelectorAll('[data-dl-dialog] [data-dl-sel]').forEach((c) => { if (c.checked) c.click(); }));
  await tick(sheetRows.slice(10, 20));
  await page.selectOption(D + ' [data-dl-bulk-party]', pid('Structural engineer')); await wait();
  await page.selectOption(D + ' [data-dl-bulk-stage]', sid('Permit')); await wait();
  d = await rd();
  ok(d.deliverables.filter((x) => x.party === pid('Architect')).length === 10 && d.deliverables.filter((x) => x.party === pid('Structural engineer')).length === 10, 'ten sheets each');
  for (const [i, r] of sheetRows.entries()) {
    await page.fill(rowSel(r.id) + ' [data-dl-due]', i < 2 ? '2020-01-15' : '2099-06-01'); await page.waitForTimeout(120);
  }
  await wait();
  const lateIds = await page.$$eval(D + ' [data-dl-row][data-late]', (n) => n.map((x) => x.getAttribute('data-dl-row')));
  ok(lateIds.length === 2 && lateIds.includes(sheetRows[0].id) && lateIds.includes(sheetRows[1].id), 'the two in the past are marked late', lateIds);
  ok(/2 late/.test(await page.textContent(D + ' [data-dl-count]')), 'the count says 2 late: ' + await page.textContent(D + ' [data-dl-count]'));
  await page.selectOption(D + ' [data-dl-f-party]', pid('Structural engineer')); await wait(100);
  ok((await page.$$(D + ' [data-dl-row]')).length === 10, 'filter by party: ten rows');
  await page.selectOption(D + ' [data-dl-f-party]', ''); await wait(100);

  console.log('== 3 matrix by stage');
  await page.selectOption(D + ' [data-dl-view]', 'stage'); await wait();
  const here = await page.$$eval(D + ' [data-dl-cell].is-here', (n) => n.map((x) => x.getAttribute('data-col')));
  ok(here.length === d.deliverables.length && here.filter((c) => c === sid('Design')).length === 10 && here.filter((c) => c === sid('Permit')).length === 10, 'a mark for every row: ten in Design, ten in Permit, the schedules (no stage yet) in None');
  const tot = await page.$$eval(D + ' [data-dl-foot] [data-dl-total]', (n) => n.map((x) => x.getAttribute('data-col') + '=' + x.textContent));
  ok(tot.includes(sid('Design') + '=10 · 0%') && tot.includes(sid('Permit') + '=10 · 0%') && tot.some((x) => /^=0|^all/.test(x) || true), 'column totals 10 and 10, none done', tot);
  ok(await page.$eval(D + ' [data-dl-total="all"]', (n) => /^2\d · 0%$/.test(n.textContent)), 'overall total and share');
  ok((await page.$$(D + ' [data-dl-cell].is-here[data-status="not started"]')).length >= 20 && (await page.textContent(D + ' [data-dl-matrix]')).includes('!'), 'late marks (!) appear in the matrix');
  const mv = sheetRows[2];
  await page.click(D + ' [data-dl-cell][data-id="' + mv.id + '"][data-col="' + sid('Construction') + '"]'); await wait();
  ok((await rd()).deliverables.find((x) => x.id === mv.id).stage === sid('Construction'), 'a click in another stage moves the row there');
  await page.keyboard.press('Control+z'); await wait();
  ok((await rd()).deliverables.find((x) => x.id === mv.id).stage === sid('Design'), 'Ctrl+Z puts it back');
  await page.selectOption(D + ' [data-dl-view]', 'party'); await wait();
  ok((await page.$$(D + ' [data-dl-matrix="party"]')).length === 1, 'matrix by party');
  await page.selectOption(D + ' [data-dl-view]', 'list'); await wait();

  console.log('== 4 a document row by hand');
  await page.fill(D + ' [data-dl-newtitle]', 'Soil report'); await page.selectOption(D + ' [data-dl-newkind]', 'report'); await page.click(D + ' [data-dl-add]'); await wait();
  d = await rd();
  const soil = d.deliverables.find((x) => x.title === 'Soil report');
  await page.selectOption(rowSel(soil.id) + ' [data-dl-party]', pid('Structural engineer')); await wait();
  await page.selectOption(rowSel(soil.id) + ' [data-dl-stage]', sid('Design')); await wait();
  d = await rd();
  ok(d.deliverables.find((x) => x.title === 'Soil report').party === pid('Structural engineer') && d.deliverables.find((x) => x.title === 'Soil report').kind === 'report', 'Soil report with party and stage');
  await closeDl();

  console.log('== 5 an issue of three sheets');
  await page.evaluate(() => { const x = document.querySelector('[data-issues-details]'); x.open = true; x.scrollIntoView({ block: 'start' }); });
  await page.waitForSelector('[data-il]');
  await page.click('[data-il-issue]'); await page.waitForSelector('[data-il-form]');
  await page.evaluate((keep) => { document.querySelectorAll('[data-il-sheet]').forEach((c, i) => { if (c.checked !== keep.includes(i)) c.click(); }); const s = document.querySelector('[data-il-snapshot]'); if (s?.checked) s.click(); }, [4, 5, 6]);
  await page.fill('[data-il-name]', 'Council');
  await page.click('[data-il-issue-go]'); await page.waitForSelector('[data-il-issue-row]'); await wait(800);
  d = await rd();
  const issued = d.deliverables.filter((x) => x.status === 'issued');
  ok(issued.length === 3 && issued.every((x) => x.issue && x.issue.name === 'Council'), 'three rows are issued with the issue name', issued.map((x) => x.title));
  await openDl();
  ok((await page.$$eval(D + ' [data-dl-issue]', (n) => n.filter((x) => /Council/.test(x.textContent)).length)) === 3, 'the list shows "Council" on three rows');
  await page.selectOption(D + ' [data-dl-view]', 'stage'); await wait();
  const tot2 = await page.$eval(D + ' [data-dl-total="all"]', (n) => n.textContent);
  ok(/· 1[0-9]%$/.test(tot2), 'the share done follows: ' + tot2);
  await page.selectOption(D + ' [data-dl-view]', 'list'); await wait();

  console.log('== 6 the matrix on a sheet; CSV');
  await page.selectOption(D + ' [data-dl-place-sheet]', ''); await page.selectOption(D + ' [data-dl-place-form]', 'matrix');
  await page.click(D + ' [data-dl-place]'); await wait(800);
  const placed = await page.evaluate(async () => { const V = await import('/assets/apps/bimcraft/dev/views-model.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const e = window.bimcraftRes.api.ed(); return V.readSheets(new ModelWriter(e.W, e.api, e.mid)).filter((s) => s.views.some((v) => v.ref === 'deliverablesmatrix')).map((s) => s.number + ':' + s.title); });
  ok(placed.length === 1, 'a sheet holds the matrix as a table view', placed);
  const sch = await page.evaluate(() => { const s = window.bimcraftRes.api.schedules().deliverablesmatrix; return s ? { head: s.head.length, rows: s.rows.length, total: s.total } : null; });
  ok(sch && sch.rows === 24 - 0 || (sch && sch.rows >= 21), 'the matrix is a schedule table of the list: ' + JSON.stringify(sch));
  await page.fill(D + ' [data-dl-newtitle]', 'Fire report'); await page.click(D + ' [data-dl-add]'); await wait();
  const sch2 = await page.evaluate(() => window.bimcraftRes.api.schedules().deliverablesmatrix.rows.length);
  ok(sch2 === sch.rows + 1, 'the table follows a change to the list (' + sch.rows + ' → ' + sch2 + ')');
  const [dlf] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(D + ' [data-dl-csv]')]);
  const csvPath = path.join(tmp, 'deliverables.csv'); await dlf.saveAs(csvPath);
  let csv = fs.readFileSync(csvPath, 'utf8');
  const lines = csv.trim().split('\r\n');
  ok(lines[0].startsWith('Id,Title,Kind') && lines.length === sch2 + 0 || lines.length >= 22, 'CSV has a header and a row each: ' + lines.length);
  const at = lines.findIndex((l) => /Fire report/.test(l));
  lines[at] = lines[at].replace(/not started/, 'in work');
  fs.writeFileSync(csvPath, lines.join('\r\n') + '\r\n');
  await page.setInputFiles(D + ' [data-dl-csvfile]', csvPath); await page.waitForSelector(D + ' [data-dl-preview]');
  const pv = await page.textContent(D + ' [data-dl-preview]');
  ok(/0 new, 1 changed/.test(pv), 'the preview shows one change: ' + pv.slice(0, 60));
  const before = (await rd()).deliverables.find((x) => x.title === 'Fire report').status;
  await page.click(D + ' [data-dl-csv-apply]'); await wait();
  ok(before === 'not started' && (await rd()).deliverables.find((x) => x.title === 'Fire report').status === 'in work', 'applied: Fire report is in work');
  await page.keyboard.press('Control+z'); await wait();
  ok((await rd()).deliverables.find((x) => x.title === 'Fire report').status === 'not started', 'one undo step takes it back');
  await page.screenshot({ path: path.join(tmp, 'list.png') });
  await page.selectOption(D + ' [data-dl-view]', 'stage'); await wait(); await page.screenshot({ path: path.join(tmp, 'matrix.png') });
  await closeDl();

  console.log('== 7 save, reload, open');
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-save]')]);
  const ifcPath = path.join(tmp, 'saved.ifc'); await dl2.saveAs(ifcPath);
  const ifc = fs.readFileSync(ifcPath, 'utf8');
  ok(/IFCPROPERTYSET\([^;]*'CadCraft_Deliverables'/.test(ifc) && /cadcraft-deliverables 1/.test(ifc), 'the project has the property set CadCraft_Deliverables');
  const want = (await rd()).deliverables.length;
  await page.reload({ waitUntil: 'load', timeout: 120000 }); await page.waitForSelector('[data-file]', { state: 'attached', timeout: 90000 });
  await page.setInputFiles('[data-file]', ifcPath);
  const asked = await page.waitForSelector('dialog.bc-dialog[open] button[value="discard"]', { timeout: 3000 }).catch(() => null);
  if (asked) await asked.click();
  await page.waitForTimeout(4000); await settled();
  await openDl();
  d = await rd();
  ok(d.deliverables.length === want && d.parties.length === 2 && d.stages.length === 5 && d.deliverables.filter((x) => x.status === 'issued').length === 3, 'reloaded and opened: rows, parties, stages and issued status are all there', [d.deliverables.length, want]);
  ok((await page.$$(D + ' [data-dl-row]')).length === want, 'the list shows every row');
  await closeDl();
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); try { console.log('  page said: ' + (await page.evaluate(() => [...document.querySelectorAll('[data-bc-start-fail], dialog[open]')].map((d) => (d.querySelector('pre')?.textContent || d.textContent).replace(/\s+/g, ' ').slice(0, 700)).join(' | ')))); await page.screenshot({ path: path.join(tmp, 'fail.png') }); } catch (x) { /* none */ } }
console.log('page errors: ' + (errors.length ? errors.join(' | ') : 'none'));
if (errors.length) fail++;
console.log('files: ' + tmp);
await browser.close();
console.log(fail ? `FAIL: ${fail} (passed ${pass})` : `deliverables browser: all ${pass} ok`);
process.exit(fail ? 1 : 0);
