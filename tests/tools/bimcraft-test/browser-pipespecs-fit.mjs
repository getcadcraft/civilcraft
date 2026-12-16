#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pipespecs-fit.mjs (MW.519): a pipe spec's fittings table in the real /lab/bimcraft page. Run:
 *   tools/gpu-remote/run.sh --session mw519 --lab --with fixtures/showcase/bimcraft-mep-plant-room.ifc -- tools/bimcraft-test/browser-pipespecs-fit.mjs
 * Imports a size table with fittings, types two more lengths, draws a run with a bend, a branch and size changes, measures with the
 * dimension tool, reads the schedule and the Connections check, saves the IFC, opens it again, and opens an older model.
 */
// gpu-with: fixtures/showcase/bimcraft-mep-plant-room.ifc
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'tmp/shots/pipespecs-fit');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
// DN100 → DN80 reducer and DN80's elbow are typed in the dialog or left out; 1.5 × OD would give elbows 171 (DN100) and 135 (DN80)
const CSV = '# name: Fit tube\nSize,OD (mm),Wall (mm),Elbow (mm),Tee run (mm),Tee branch (mm)\nDN50,60,3,76,64,60\nDN80,90,3,,,\nDN100,114,4,152,105,105\nFrom,To,Reducer (mm),Tee run (mm),Tee branch (mm)\nDN100,DN50,,105,89\n';

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y, dx = 0, dy = 0) => { const [px, py] = await at(x, y); await page.mouse.move(px + dx, py + dy, { steps: 2 }); await page.mouse.click(px + dx, py + dy); };
  const buildMenu = () => page.click('[data-res-tools] summary');
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const fit = (x0, y0, x1, y1) => page.evaluate((b) => window.bimcraftPlan.view.fit({ x0: b[0], y0: b[1], x1: b[2], y1: b[3] }), [x0, y0, x1, y1]).then(() => page.waitForTimeout(300));
  /** The parts of the model's runs as they are laid out, and the fittings' sets as written. */
  const model = () => page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
    const ed = window.bimcraftRes.api.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), runs = M.readRuns(w);
    const L = M.planLayout(runs.map((r) => ({ ...r })));
    const parts = [...L.runs.values()].flatMap((x) => x.parts).map((p) => ({ kind: p.kind, fit: p.fit || null, a: p.a, b: p.b, p0: p.p0, p1: p.p1, at: p.at, m: p.m, mb: p.mb }));
    const psets = runs.flatMap((r) => r.parts).map((id) => w.readPset(id, 'CadCraft_MepFitting')).filter(Boolean);
    return { runs: runs.map((r) => ({ size: r.size, mat: r.mat, n: r.parts.length })), parts, psets };
  });
  const schedule = async () => {
    await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); s.value = 'mepfit'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(500);
    return page.evaluate(() => [...document.querySelectorAll('[data-msched] tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent.trim()).join(' | ')));
  };

  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'FIT');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 90000 });
  await settled();

  // ---- import a table, type two lengths ----
  await buildMenu();
  await page.click('[data-res-tools] [data-pspec-open]');
  await page.waitForSelector('[data-pspec-dialog][open]');
  await page.setInputFiles('[data-pspec-file]', { name: 'fit.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await page.waitForSelector('[data-pspec-row]');
  const cell = (row, k) => page.$eval(`[data-pspec-row]:nth-child(${row}) [data-pspec-c="${k}"]`, (i) => i.value);
  ok(await cell(3, 'e90') === '152' && await cell(3, 'teeRun') === '105' && await page.$$eval('[data-pspec-pair]', (r) => r.length) === 1, 'the imported table is in the dialog: DN100 elbow 152, tee 105, one size pair');
  await page.click('[data-pspec-addpair]');
  const last = '[data-pspec-pair]:last-child ';
  await page.fill(last + '[data-pspec-p="from"]', 'DN100'); await page.fill(last + '[data-pspec-p="to"]', 'DN80'); await page.fill(last + '[data-pspec-p="length"]', '102');
  await page.fill('[data-pspec-row]:nth-child(1) [data-pspec-c="e90"]', '80');
  await page.check('[data-pspec-sys][value="chw"]');
  await shot('01-dialog');
  await page.click('[data-pspec-save]');
  await settled();
  ok(/1 pipe specs saved/.test(await page.textContent('[data-status]')), 'saved in the model', await page.textContent('[data-status]'));
  await buildMenu();
  await page.click('[data-res-tools] [data-pspec-open]');
  await page.waitForSelector('[data-pspec-dialog][open]');
  ok(await cell(1, 'e90') === '80' && await page.$$eval('[data-pspec-pair]', (r) => r.length) === 2, 'opened again: the typed elbow and pair are there');
  await page.keyboard.press('Escape');

  // ---- the run: a bend, a branch, a size change, and a bend in the size with no table ----
  await buildMenu();
  await page.click('[data-mtool="pipe"]');
  await page.selectOption('[data-mep-sys]', 'chw');
  await fit(-500, -2500, 6500, 5500);
  const draw = async (size, pts) => { await page.selectOption('[data-mep-size]', size); for (const p of pts) await planClick(p[0], p[1]); await page.keyboard.press('Enter'); await settled(); };
  await draw('DN100', [[0, 0], [4000, 0], [4000, 3000]]);
  await draw('DN100', [[2000, 0], [2000, -2000]]);
  await draw('DN80', [[4000, 3000], [4000, 4500], [5500, 4500]]);
  await page.keyboard.press('Escape');
  let M = await model();
  const by = (k) => M.parts.filter((p) => p.kind === k);
  const d = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  ok(M.runs.length === 3 && by('bend').length === 2 && by('tee').length === 1 && by('reducer').length === 1, 'three runs: two elbows, a tee, a reducer', [M.runs, M.parts.map((p) => p.kind)]);
  const tee = by('tee')[0], red = by('reducer')[0], e100 = by('bend').find((p) => p.fit?.by === 'spec'), e80 = by('bend').find((p) => p.fit?.by === 'run');
  ok(tee && Math.abs(tee.m - 105) < 0.5 && Math.abs(tee.mb - 105) < 0.5 && red && Math.abs(d(red.a, red.b) - 102) < 0.5, 'the tee is 105 / 105 and the reducer 102 long', [tee, red]);
  ok(e100 && Math.abs(Math.hypot(e100.p0[0] - 4000, e100.p0[1]) - 152) < 2, 'the DN100 elbow is 152 center to end', e100);
  ok(e80 && Math.abs(Math.abs(e80.p0[1] - 4500) - 135) < 2, 'the DN80 elbow (no table) is drawn at 1.5 × 90 = 135 and marked', e80);
  await fit(-500, -2500, 6500, 5500);
  await shot('02-run');

  // ---- measured with the dimension tool ----
  const dimTexts = () => page.evaluate(() => (window.bimcraftPlan.view.scene.dims || []).filter((x) => x.anno).map((x) => x.text));
  const measure = async (p, q, off, view, name) => {
    await page.evaluate(() => document.querySelector('[data-mtool="dimPts"]').click());
    await page.waitForTimeout(300);
    const zoom = () => page.evaluate(([cx, cy, sc]) => { const pv = window.bimcraftPlan.view; pv.fitted = false; pv.userMoved = true; pv.scale = sc; pv.cx = cx - 150 / sc; pv.cy = cy; pv.render(); }, view).then(() => page.waitForTimeout(300));
    await zoom();
    await planClick(p[0], p[1]); await planClick(q[0], q[1]); await planClick(off[0], off[1]);
    await settled(); await zoom();
    const t = await dimTexts();
    await shot(name);
    await page.keyboard.press('Escape');
    return t;
  };
  const y = e100 ? e100.p0[1] : 0;
  let t = await measure([e100.p0[0], y], [4000, y], [3900, -250], [3900, -100, 0.9], '03-elbow');
  ok(t.some((x) => Math.abs(parseFloat(x) - 152) <= 2), 'dimension over the elbow leg reads 152', t);
  t = await measure([2000 - tee.m, 0], [2000 + tee.m, 0], [2000, 300], [2000, 100, 0.9], '04-tee');
  ok(t.some((x) => Math.abs(parseFloat(x) - 210) <= 2), 'dimension over the tee reads 210 (2 × 105)', t);
  t = await measure([red.a[0], red.a[1]], [red.b[0], red.b[1]], [3850, (red.a[1] + red.b[1]) / 2], [3900, (red.a[1] + red.b[1]) / 2, 1.2], '05-reducer');
  ok(t.some((x) => Math.abs(parseFloat(x) - 102) <= 2), 'dimension over the reducer reads 102', t);

  // ---- the schedule and the check ----
  const rows = await schedule();
  console.log('        ' + rows.join('\n        '));
  ok(rows.some((r) => /Elbow.*spec table 152 .*DN100/.test(r)) && rows.some((r) => /Tee.*spec table run 105, branch 105.*DN100/.test(r)) && rows.some((r) => /spec table 102 .*DN100 × DN80/.test(r)) && rows.some((r) => /Elbow.*sized from the run 135 .*DN80/.test(r)), 'the schedule names each fitting with its size and length, and the one sized from the run', rows);
  await page.evaluate(() => document.querySelector('[data-mep-check]').click());
  await page.waitForSelector('[data-mep-issues]', { timeout: 15000 });
  const issues = await page.textContent('[data-mep-issues]');
  ok(/DN80 is sized from the run, not from the fittings table/.test(issues), 'Check connections says the DN80 elbow fell back', issues);
  await shot('06-check');
  await page.keyboard.press('Escape');

  // ---- save the IFC, open it again ----
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join(ROOT, 'tmp/shots/pipespecs-fit/saved.ifc');
  await dl.saveAs(file);
  const ifc = fs.readFileSync(file, 'latin1');
  ok(/'LengthSource'/.test(ifc) && /'CenterToEnd'/.test(ifc) && /IFCPIPEFITTING\(/.test(ifc) && /teeRun/.test(ifc), 'the saved IFC holds the table, the fittings and their lengths (' + ifc.length + ' bytes)');
  const before = JSON.stringify(rows);
  const open = async (f) => {
    await page.setInputFiles('[data-file]', f);
    await page.waitForFunction(() => /Opened .*element/.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(2500);
    if (!(await page.evaluate(() => window.bimcraftPlan?.state?.on))) { await page.evaluate(() => document.querySelector('[data-model-toggle]')?.click()); await page.waitForTimeout(2500); }
    await page.waitForFunction(() => window.bimcraftMep?.state?.runs?.length > 0, null, { timeout: 60000 }).catch(() => {});
    await settled();
  };
  await open(file);
  const again = await schedule();
  ok(JSON.stringify(again) === before && await page.evaluate(() => window.bimcraftLive.editor.changes.length) === 0, 'saved and opened again: the same schedule, nothing rewritten', again);

  // ---- an older model ----
  await open(path.join(ROOT, 'fixtures/showcase/bimcraft-mep-plant-room.ifc'));
  const old = await schedule();
  ok(old.length > 0 && !old.some((r) => /spec table|sized from the run/.test(r)) && await page.evaluate(() => window.bimcraftLive.editor.changes.length) === 0, 'an older model opens unchanged, its schedule without the new notes (' + old.length + ' rows)', old.slice(0, 3));

  // ---- a starter series: the grouped list, its table, out as CSV, one elbow changed, in again, drawn ----
  {
    const p2 = await ctx.newPage();
    p2.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    p2.on('pageerror', (e) => problems.push(e.message));
    const settle = () => p2.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
    const click2 = async (x, y) => { const [px, py] = await p2.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]); await p2.mouse.move(px, py, { steps: 2 }); await p2.mouse.click(px, py); };
    const openSpecs = async () => { await p2.click('[data-res-tools] summary'); await p2.click('[data-res-tools] [data-pspec-open]'); await p2.waitForSelector('[data-pspec-dialog][open]'); };
    await p2.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await p2.click('[data-empty] [data-new]');
    await p2.waitForSelector('dialog.bc-new');
    await p2.fill('[data-new-name]', 'STARTER');
    await p2.fill('[data-new-levels]', '1');
    await p2.fill('[data-new-height]', '3000 mm');
    await p2.click('[data-new-ok]');
    await p2.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 90000 });
    await settle();
    await openSpecs();
    const groups = await p2.$$eval('[data-pspec-starter] optgroup', (g) => g.map((x) => x.label + ': ' + x.children.length));
    ok(groups.length === 2 && await p2.$$eval('[data-pspec-starter] option', (o) => o.length) === 14, 'the starter list is in two region groups with 13 series', groups);
    await p2.selectOption('[data-pspec-starter]', 'steel-sch40-nps');
    await p2.waitForSelector('[data-pspec-row]');
    const table = await p2.$$eval('[data-pspec-row]', (r) => r.map((tr) => ['name', 'od', 'wall', 'e90', 'teeRun'].map((k) => tr.querySelector(`[data-pspec-c="${k}"]`).value).join(' ')));
    ok(table.includes('4" 114.3 6.02 152.4 ') && table.includes('2" 60.33 3.91 76.2 ') && table.includes('1" 33.4 3.38 38.1 '), 'schedule 40: outside, wall and elbow at 1", 2" and 4"; tee empty', table);
    const [dl2] = await Promise.all([p2.waitForEvent('download', { timeout: 60000 }), p2.click('[data-pspec-csv]')]);
    const csvFile = path.join(SHOTS, 'sch40.csv');
    await dl2.saveAs(csvFile);
    const csv = fs.readFileSync(csvFile, 'utf8');
    const edited = csv.replace(/^(﻿?# name: ).*$/m, '$1Edited 40').replace('114.3,6.02,102.26,,,152.4,', '114.3,6.02,102.26,,,200,');
    ok(edited !== csv && /,200,/.test(edited) && /Edited 40/.test(edited), 'exported as CSV; the 4" elbow changed to 200');
    await p2.setInputFiles('[data-pspec-file]', { name: 'edited.csv', mimeType: 'text/csv', buffer: Buffer.from(edited) });
    await p2.waitForFunction(() => document.querySelectorAll('[data-pspec-item]').length === 2);
    await p2.check('[data-pspec-sys][value="chw"]');
    await p2.screenshot({ path: path.join(SHOTS, '07-starter.png') });
    await p2.click('[data-pspec-save]');
    await settle();
    await p2.click('[data-res-tools] summary');
    await p2.click('[data-mtool="pipe"]');
    await p2.selectOption('[data-mep-sys]', 'chw');
    await p2.evaluate(() => window.bimcraftPlan.view.fit({ x0: -500, y0: -1500, x1: 5000, y1: 3500 }));
    await p2.waitForTimeout(300);
    await p2.selectOption('[data-mep-size]', '4"');
    for (const q of [[0, 0], [4000, 0], [4000, 3000]]) await click2(q[0], q[1]);
    await p2.keyboard.press('Enter'); await settle(); await p2.keyboard.press('Escape');
    const parts = await p2.evaluate(async () => {
      const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
      const ed = window.bimcraftRes.api.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid);
      return [...M.planLayout(M.readRuns(w)).runs.values()].flatMap((x) => x.parts).map((p) => ({ kind: p.kind, fit: p.fit || null, a: p.a, b: p.b, p0: p.p0 }));
    });
    const bend = parts.find((p) => p.kind === 'bend'), lens = parts.filter((p) => p.kind === 'segment').map((p) => Math.round(Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]))).sort((x, y) => x - y);
    ok(bend && Math.abs(Math.hypot(bend.p0[0] - 4000, bend.p0[1]) - 200) < 2, 'drawn in the imported spec: the elbow is the new 200', [bend, parts.map((p) => p.kind)]);
    ok(lens.length === 2 && Math.abs(lens[0] - 2800) <= 2 && Math.abs(lens[1] - 3800) <= 2, 'the pipes are shorter by the elbow: 2800 and 3800', lens);
    await p2.screenshot({ path: path.join(SHOTS, '08-starter-run.png') });
    await p2.close();
  }

  const missing = await page.evaluate(() => (window.ccI18n?.missing?.() || []).filter((k) => /^mep\./.test(k)));
  ok(!missing.length, 'no MEP language key missing', missing.join(', '));
  ok(!problems.filter((p) => !/unsigned|status of 429/.test(p)).length, 'no console errors', problems.slice(0, 4).join(' | '));
  console.log(JSON.stringify(await machine(page)).slice(0, 200));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + String(e.message || e).slice(0, 600));
  if (problems.length) console.log('  console: ' + problems.slice(0, 4).join(' | '));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
