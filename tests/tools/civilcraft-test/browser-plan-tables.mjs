#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plan-tables.mjs — parcel, course and point tables on the CivilCraft plan, against /lab/civilcraft (the dev build).
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw835 --lab --timeout 900 -- tools/civilcraft-test/browser-plan-tables.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-plan-tables');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const T0 = Date.now();
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 350) => page.waitForTimeout(ms);
  const boot = async () => {
    await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
    await wait(800);
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
  };
  const load = async (obj) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'tables.civilcraft.json'); }, typeof obj === 'string' ? obj : JSON.stringify(obj));
    await wait(1000);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
  };
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await wait(100); await page.mouse.click(p.x, p.y); await wait(); };
  const dragW = async (a, b) => { const p = await at(a.x, a.y), q = await at(b.x, b.y); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, { steps: 4 }); await page.mouse.move(q.x, q.y, { steps: 4 }); await page.mouse.up(); await wait(); };
  const texts = (layer) => E((layer) => window.civilcraft.view.scene().items.filter((i) => i.layer === layer && i.kind === 'text').map((i) => i.text), layer);
  const tables = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.planTables || [])));
  const parcels = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.parcels || [])));
  const undo = async () => { await E(() => window.civilcraft.command('undo')); await wait(); };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const select = async (s) => { await E((s) => window.civilcraft.select(s), s); await wait(); };
  const place = async (x, y) => { await page.click('[data-ptb-dialog] [data-ptb-place]'); await wait(); await click(x, y); };
  const saveNow = async () => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), E(() => window.civilcraft.command('save'))]); return fs.readFileSync(await dl.path()); };

  await boot();
  await load({ format: 'civilcraft-project', version: 1, name: 'tables', units: 'ft', seq: 900, points: [['1', 0, 0, 10, 'GRD'], ['2', 700, 400, 11, 'GRD']] });
  await E(() => window.civilcraft.command('fit')); await wait(600);

  console.log('\n1. two parcels, a parcel table');
  const draw = async (cs) => { await E(() => window.civilcraft.setTool('parcel')); await wait(150); for (const [x, y] of cs) await click(x, y); await click(cs[0][0], cs[0][1]); await E(() => window.civilcraft.setTool('select')); await wait(150); };
  await draw([[50, 50], [150, 50], [150, 250], [50, 250]]);
  await draw([[180, 50], [300, 50], [300, 180], [180, 180]]);
  let ps = await parcels();
  ok(ps.length === 2, 'two parcels drawn on the plan', ps.length);
  await select(null);
  await page.click('[data-ptb-add="parcels"]'); await page.waitForSelector('[data-ptb-dialog]');
  await shot('01-dialog');
  await place(340, 300);
  let tb = await tables();
  ok(tb.length === 1 && tb[0].kind === 'parcels', 'a parcel table is placed', tb);
  let tx = await texts('V-PROP-TABL');
  ok(['Parcel table', 'Name', 'Area', 'Perimeter (ft)', ps[0].name, ps[1].name].every((s) => tx.includes(s)) && tx.filter((s) => /sq ft/.test(s)).length === 2, 'title, head row, one row a parcel with name, area, perimeter', tx);
  await shot('02-parcel-table');

  console.log('\n2. rename, drag a corner, delete');
  await select({ kind: 'parcel', id: ps[0].id });
  await page.fill('#cv-pc-name', 'North lot'); await page.press('#cv-pc-name', 'Tab'); await wait();
  ok((await texts('V-PROP-TABL')).includes('North lot'), 'renaming changes the row at once');
  const before = await texts('V-PROP-TABL');
  await dragW({ x: 150, y: 250 }, { x: 170, y: 270 });
  const after = await texts('V-PROP-TABL');
  ok((await parcels())[0].pts[2].x !== 150 && JSON.stringify(before) !== JSON.stringify(after), 'a dragged corner changes the row', [before.filter((s) => /sq ft/.test(s)), after.filter((s) => /sq ft/.test(s))]);
  const gone = ps[1].name;
  await select({ kind: 'parcel', id: ps[1].id });
  await page.focus('[data-over]'); await page.keyboard.press('Delete'); await wait();
  tx = await texts('V-PROP-TABL');
  ok((await parcels()).length === 1 && !tx.includes(gone) && tx.filter((s) => /sq ft/.test(s)).length === 1, 'a deleted parcel\'s row goes', tx);
  await undo();

  console.log('\n3. course table with a curve');
  await select({ kind: 'parcel', id: ps[0].id });
  const rIn = page.locator('[data-pc-courses] tbody tr').nth(1).locator('input');
  await rIn.fill('150'); await rIn.press('Enter'); await wait();
  ok((await parcels())[0].pts.some((p) => p.b), 'one course is a curve');
  await page.click('[data-ptb-add="courses"]'); await page.waitForSelector('[data-ptb-dialog="courses"]');
  await place(340, 180);
  tb = await tables();
  const courseId = tb.find((t) => t.kind === 'courses')?.id;
  const labels = await texts('V-PROP-TEXT');
  const ct = await E((id) => { const items = window.civilcraft.view.scene().items.filter((i) => i.layer === 'V-PROP-TABL' && i.kind === 'text'); const from = items.findIndex((i) => i.text.startsWith('Courses of')); return items.slice(from).map((i) => i.text); }, courseId);
  const curveLabel = labels.find((s) => s.startsWith('R='));
  const m = /^R=(.+?)  L=(.+?)  Delta=(.+)$/.exec(curveLabel || '');
  ok(m && ct.includes(m[1]) && ct.includes(m[2]) && ct.includes(m[3]), 'the curve row shows the label\'s radius, length and central angle', [curveLabel, ct]);
  const lineLabels = labels.filter((s) => /^[NS] .* [EW]  /.test(s)).filter((s) => ct.includes(s.split('  ')[0]) && ct.includes(s.split('  ')[1]));
  ok(lineLabels.length >= 3, 'the straight courses show the labels\' bearing and distance', [labels, ct]);
  await shot('03-course-table');

  console.log('\n4. points');
  const file = JSON.parse((await saveNow()).toString('utf8'));
  file.points = Array.from({ length: 100 }, (_, i) => [String(i + 1), 40 + (i % 10) * 25, 300 + Math.floor(i / 10) * 10, 100 + i / 8, i % 4 ? 'GRD' : 'EP']);
  file.pointGroups = [{ id: 'pg1', name: 'Edges', show: true, rules: { code: 'EP' }, include: [], exclude: [] }];
  file.seq = 2000;
  await load(file);
  await E(() => window.civilcraft.command('fit')); await wait(600);
  ok((await tables()).length === 2, 'the two tables are back from the file');
  await page.click('[data-cmd="table-points"].btn-line'); await page.waitForSelector('[data-ptb-dialog="points"]');
  ok(await page.inputValue('[data-ptb-rows]') === '40', '40 rows a block to start with');
  await place(340, 130);
  let pt = await texts('V-NODE-TABL');
  ok(pt.filter((s) => s === 'Number').length === 3 && Array.from({ length: 100 }, (_, i) => String(i + 1)).every((n) => pt.includes(n)), 'three blocks of columns, 100 rows', pt.filter((s) => s === 'Number').length);
  await E(() => window.civilcraft.pick(['7'])); await wait();
  const props = await E(() => [...document.querySelectorAll('[data-props] input, [data-props] .pg-value, .cv-right input, .cv-right .pg-value')].map((x) => x.value ?? x.textContent));
  const i7 = pt.indexOf('400.000') >= 0 ? pt : pt;
  ok(props.length && i7.includes('300.000') && i7.includes('190.000') && i7.includes('100.750') && props.some((s) => String(s).includes('190.000')) && props.some((s) => String(s).includes('100.750')), 'the figures are the points\'', props.slice(0, 12));
  await shot('04-point-table');
  const ptId = (await tables()).find((t) => t.kind === 'points').id;
  await select(null);
  await page.click('[data-cmd="table-points"].btn-line'); await page.waitForSelector('[data-ptb-dialog="points"]');
  await page.check('#cv-ptb-src-group'); await place(345, 390);
  const grp = (await texts('V-NODE-TABL'));
  const from = grp.indexOf('Point table: Edges');
  ok(from >= 0 && grp.slice(from).filter((s) => s === 'EP').length === 25 && !grp.slice(from).includes('GRD'), 'a point group: only its points', grp.slice(from, from + 12));
  await undo();
  ok((await tables()).length === 3, 'Undo takes the last table away', (await tables()).length);

  console.log('\n5. select, drag, Properties, Undo, save, reload');
  const rec = () => tables().then((l) => l.find((t) => t.id === ptId));
  const r0 = await rec();
  await click(r0.x + 4, r0.y - 2);
  ok(await E(() => window.civilcraft.sel?.kind) === 'ptable', 'a click on a table selects it', await E(() => window.civilcraft.sel));
  await shot('05-selected');
  await dragW({ x: r0.x + 4, y: r0.y - 2 }, { x: r0.x + 34, y: r0.y - 32 });
  let r1 = await rec();
  ok(Math.abs(r1.x - r0.x - 30) < 2 && Math.abs(r1.y - r0.y + 30) < 2, 'dragging moves it', [r0.x, r0.y, r1.x, r1.y]);
  await undo(); r1 = await rec();
  ok(r1.x === r0.x && r1.y === r0.y, 'Undo puts it back');
  await select({ kind: 'ptable', id: ptId });
  await page.fill('#cv-ptb-mm', '3'); await page.press('#cv-ptb-mm', 'Enter'); await wait();
  ok((await rec()).mm === 3, 'the text height changes');
  await undo(); ok((await rec()).mm === 2, 'Undo the height');
  await select({ kind: 'ptable', id: ptId });
  await page.uncheck('[data-ptb-col="d"]'); await wait();
  ok(!(await texts('V-NODE-TABL')).includes('Description') && !(await rec()).cols.includes('d'), 'a column is switched off');
  await undo(); ok((await texts('V-NODE-TABL')).includes('Description'), 'Undo the column');
  await select({ kind: 'ptable', id: ptId });
  await page.fill('#cv-ptb-per', '50'); await page.press('#cv-ptb-per', 'Enter'); await wait();
  ok((await texts('V-NODE-TABL')).filter((s) => s === 'Number').length === 2, '50 rows a block: two blocks');
  await undo();
  const saved = (await saveNow()).toString('utf8');
  await boot(); await load(saved);
  await E(() => window.civilcraft.command('fit')); await wait(800);
  ok((await tables()).length === 3 && (await texts('V-NODE-TABL')).includes('Point table') && (await texts('V-PROP-TABL')).includes('Parcel table'), 'saved, page reloaded, opened: the tables are there', await tables());
  await shot('06-reloaded');

  console.log('\n6. PDF, DXF, DWG');
  await E(() => window.civilcraft.command('pdf')); await page.waitForSelector('[data-plot-go]');
  const [pdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-plot-go]')]);
  const pdf = fs.readFileSync(await pdl.path());
  let text = pdf.toString('latin1');
  for (let i = 0; (i = pdf.indexOf('stream\n', i)) >= 0; i += 7) { const e = pdf.indexOf('\nendstream', i); try { text += zlib.inflateSync(pdf.subarray(i + 7, e)).toString('latin1'); } catch { /* not packed */ } }
  ok(text.includes('(Parcel table)') && text.includes('(Point table)') && text.includes('(100)'), 'the PDF holds the tables', [pdf.length, text.includes('(Parcel table)'), text.includes('(Point table)')]);
  fs.writeFileSync(path.join(SHOTS, 'plot.pdf'), pdf);
  await wait();
  await E(() => window.civilcraft.command('dwg')); await page.waitForSelector('[data-dwg][open]');
  await page.selectOption('[data-dwg-format]', 'DXF');
  const [xdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-dwg-go]')]);
  const dxf = fs.readFileSync(await xdl.path(), 'utf8');
  ok(dxf.includes('V-PROP-TABL') && dxf.includes('V-NODE-TABL') && dxf.includes('Parcel table') && dxf.includes('Point table'), 'the DXF holds the tables on their layers');
  await wait();
  await E(() => window.civilcraft.command('dwg')); await page.waitForSelector('[data-dwg][open]');
  await page.selectOption('[data-dwg-format]', 'AC1015');
  const [wdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-dwg-go]')]);
  ok(fs.statSync(await wdl.path()).size > 3000, 'a DWG is written');

  console.log('\n7. 50,000 points');
  const big = JSON.parse(saved);
  big.points = Array.from({ length: 50000 }, (_, i) => [String(i + 1), (i % 250) * 3, Math.floor(i / 250) * 3, 100, 'P']);
  big.planTables = [];
  delete big.pointGroups;
  await load(big); await page.waitForFunction(() => window.civilcraft.project.points.length === 50000 && document.querySelector("[data-busy]").hidden, null, { timeout: 90000 });
  await page.waitForFunction(() => document.querySelector('[data-busy]').hidden, null, { timeout: 90000 }); await E(() => window.civilcraft.command('fit')); await wait(1500);
  await page.waitForFunction(() => document.querySelector('[data-busy]').hidden, null, { timeout: 90000 });
  await E(() => window.civilcraft.command('table-points')); await page.waitForSelector('[data-ptb-dialog="points"]');
  const t1 = Date.now();
  await place(100, 500);
  const placeMs = Date.now() - t1;
  const bt = await texts('V-NODE-TABL');
  ok(bt.includes('Points not shown: 48,000') && bt.includes('2000') && !bt.includes('2001'), 'the table stops at 2,000 rows and says how many are left out', [placeMs, bt.slice(-4)]);
  const pan = await E(async () => {
    const o = document.querySelector('[data-over]'), r = o.getBoundingClientRect(), v = window.civilcraft.view;
    v.scene();
    const times = [];
    for (let i = 0; i < 30; i++) { const t = performance.now(); v.panBy(i % 2 ? 20 : -20, 0); await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))); times.push(performance.now() - t); }
    void r;
    times.sort((a, b) => a - b);
    return { median: times[15], worst: times[29] };
  });
  ok(pan.median < 120, 'panning stays quick (median ms a pan step, two frames)', pan);
  console.log('  placing with 50,000 points ' + placeMs + ' ms; pan ' + JSON.stringify(pan));
  await shot('07-50000');
  ok(!problems.filter((p) => !/429|favicon/.test(p)).length, 'no console or page errors', problems);
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + e.message); console.log(problems.slice(0, 10));
} finally {
  await browser.close();
}
console.log(`\nbrowser-plan-tables: ${pass} passed, ${fail} failed (${((Date.now() - T0) / 1000).toFixed(0)} s, ${remote ? 'workstation' : 'here'})`);
process.exit(fail ? 1 : 0);
