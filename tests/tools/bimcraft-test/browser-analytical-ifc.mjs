#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-analytical-ifc.mjs — the analytical model in the IFC file (MW.634), in /lab/bimcraft:
 *   1. files that hold only records: cases, combination, spring support, slab and wall as plates, area load; a temperature load left out
 *   2. a two-bay frame with a slab drawn in the app, loads and a combination typed in the panel, written into the IFC, saved, reopened:
 *      the file has beams and records, the panel asks (records by default), and the reactions are equal from both
 *   tools/gpu-remote/run.sh --session mw634 --lab -- tools/bimcraft-test/browser-analytical-ifc.mjs     (or: node … here, as root)
 */
// gpu-with: tools/bimcraft-test/fixtures/analytical
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 400) : '')); } };

const FIX = path.join(ROOT, 'tools/bimcraft-test/fixtures/analytical'), OUT = path.join(ROOT, 'tmp/mw634');
const LOADS = path.join(FIX, 'loads.ifc'), TEMP = path.join(FIX, 'temp.ifc');
fs.mkdirSync(OUT, { recursive: true });
const browser = await launch({ webgl: true });
const issues = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  const watch = (pg) => {
    pg.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) issues.push('console: ' + m.text()); });
    pg.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
  };
  const open = async (file) => {
    const pg = await ctx.newPage();
    watch(pg);
    await pg.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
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
  ok(num(/(\d+) surface members/, inf) === 2 && num(/load cases: (\d+)/, inf) === 2 && num(/combinations: (\d+)/, inf) === 1 && num(/loads: (\d+)/, inf) === 4 && num(/(\d+) supports/, inf) === 3, 'the info line counts what the file holds: ' + inf);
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
  ok(await page.evaluate(() => /area loads? on (a slab|slabs)/.test(document.body.innerText)), 'the area load from the file is named in the run notes');
  ok(!(await page.$('[data-am-source]')), 'a file with records only asks nothing');
  const body = await page.$eval('[data-fa-reactions]', (e) => e.innerText);
  const kz = R1.find((x) => /^b\b/.test(x)) || '';
  console.log('  spring row:', kz);
  await page.screenshot({ path: path.join(OUT, 'loads.png') });
  // 3. a file with a temperature load from elsewhere
  const page3 = await open(TEMP);
  const inf3 = await page3.$eval('[data-fa-am-infile]', (e) => e.textContent);
  const left3 = await page3.$eval('[data-fa-am-file-leftout]', (e) => e.textContent).catch(() => '');
  ok(/left out/.test(left3) && num(/(\d+) items/, left3) === 1 && num(/load cases: (\d+)/, inf3) === 2, 'the temperature load is reported as left out: ' + left3);
  const R3 = await react(page3);
  ok(JSON.stringify(R3) === JSON.stringify(R1), 'Run on the file with the extra load gives the same reactions (nothing broke)');

  // ---- 2: drawn in the app
  console.log('== a two-bay frame with a slab, drawn and loaded in the app');
  const app = await ctx.newPage();
  watch(app);
  await app.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  console.log('  machine:', await machine(app));
  await app.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
  await app.reload({ waitUntil: 'networkidle', timeout: 120000 });
  const quiet = () => app.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const settled = async () => { await quiet(); await app.waitForTimeout(350); await quiet(); };
  const planClick = async (x, y) => { const [px, py] = await app.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]); await app.mouse.move(px, py, { steps: 2 }); await app.mouse.click(px, py); };
  const tool = async (name) => { if (!(await app.isVisible(`[data-mtool="${name}"]`))) await app.click('[data-res-tools] > summary'); await app.click(`[data-mtool="${name}"]`); await settled(); };
  const setField = async (sel, v) => { await app.fill(sel, v); await app.press(sel, 'Enter'); await settled(); };
  const fit = async () => { await app.evaluate(() => { const pv = window.bimcraftPlan.view; pv.fit({ x0: -2500, y0: -2500, x1: 14500, y1: 7500 }); pv.render(); }); await app.waitForTimeout(250); };
  await app.click('[data-empty] [data-new]');
  await app.waitForSelector('dialog.bc-new');
  await app.fill('[data-new-name]', 'Two bays'); await app.fill('[data-new-levels]', '2'); await app.fill('[data-new-height]', '3000 mm');
  await app.click('[data-new-ok]');
  await app.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await app.click('[data-model-layout="plan"]'); await app.waitForTimeout(300);
  await tool('grid');
  await app.click('[data-grid-place]'); await app.waitForSelector('[data-grid-dialog]');
  await app.fill('[data-gp-nu]', '3'); await app.fill('[data-gp-su]', '6000 mm'); await app.fill('[data-gp-nv]', '2'); await app.fill('[data-gp-sv]', '5000 mm');
  await app.click('[data-gp-ok]'); await planClick(0, 0); await settled(); await fit();
  await tool('column');
  await setField('[data-col-width]', '300 mm'); await setField('[data-col-depth]', '300 mm');
  await app.click('[data-col-grid]'); await settled();
  await tool('beam');
  await setField('[data-beam-width]', '300 mm'); await setField('[data-beam-depth]', '500 mm');
  for (const [a, b] of [[[0, 0], [6000, 0]], [[6000, 0], [12000, 0]], [[0, 5000], [6000, 5000]], [[6000, 5000], [12000, 5000]], [[0, 0], [0, 5000]], [[6000, 0], [6000, 5000]], [[12000, 0], [12000, 5000]]]) { await planClick(...a); await planClick(...b); await settled(); }
  // the slab, on the upper level, its middle at the beams' axis
  await app.selectOption('[data-model-level]', { label: 'Level 2' }); await settled(); await fit();
  await tool('floor');
  // the Floor tool's outline drawing (reached through its third choice), then a plain floor
  await app.selectOption('[data-model-flmode="floor"]', 'area'); await app.waitForTimeout(300);
  await app.selectOption('[data-fl-use]', 'floor'); await app.waitForTimeout(300);
  await setField('[data-fl-thick]', '200 mm'); await setField('[data-fl-top]', '-150 mm');
  for (const p of [[0, 0], [12000, 0], [12000, 5000], [0, 5000], [0, 0]]) await planClick(...p);
  await settled(); await app.waitForTimeout(800);
  const slabs = await app.evaluate(() => (new TextDecoder().decode(window.bimcraftStructure.api.ed().save()).match(/=IFCSLAB\(/g) || []).length);
  ok(slabs === 1, 'columns, beams and one slab drawn', slabs);
  await app.click('[data-rtab="analysis"]');
  await app.waitForSelector('[data-fa-am]', { timeout: 30000 });
  ok(!(await app.$('[data-am-source]')), 'a model without records asks nothing');
  const counts = await app.$eval('[data-fa-am-counts]', (e) => e.textContent);
  console.log('  model:', counts);
  // typed loads: a line load on the first beam (Dead), a point load (Live), a pressure on every slab, a 1.2 / 1.6 combination
  const beams = await app.evaluate(() => window.bimcraftStructure.state.beams.map((b) => b.id));
  const selectBeam = async (id) => { await app.evaluate((id) => { const api = window.bimcraftStructure.api; api.host.select([api.kb() + id]); }, id); await app.waitForSelector('[data-fa-load-add]:not([disabled])', { timeout: 20000 }); };
  const load = async (caseId, kind, value, extra = {}) => {
    await app.selectOption('[data-fa-load="kind"]', kind); await app.waitForTimeout(150);
    await app.selectOption('[data-fa-load="case"]', caseId);
    await app.fill('[data-fa-load="value"]', value);
    for (const [k, v] of Object.entries(extra)) await app.fill(`[data-fa-load="${k}"]`, v);
    await app.click('[data-fa-load-add]'); await app.waitForTimeout(400);
  };
  await selectBeam(beams[0]); await load('D', 'udl', '8');
  await selectBeam(beams[1]); await load('L', 'point', '20', { a: '2000' });
  await app.selectOption('[data-fa-load="case"]', 'L');
  await app.fill('[data-fa-floor-value]', '3'); await app.click('[data-fa-floor-add]'); await app.waitForTimeout(400);
  await app.click('[data-fa-combo-add]'); await app.waitForTimeout(400);
  const factor = async (col, v) => { const inputs = await app.$$('[data-fa-combos] tbody tr:last-child input.fa-factor'); await inputs[col].fill(v); await inputs[col].dispatchEvent('change'); await app.waitForTimeout(400); };
  await factor(0, '1.2'); await factor(1, '1.6');
  // a spring support typed for the first column's base (X, Y free of it; Z 20 kN/mm), through the panel's own field
  const cols = await app.evaluate(() => (window.bimcraftStructure.state.cols || []).map((c) => c.id));
  ok(cols.length === 6, 'six columns drawn', cols.length);
  if (cols.length !== 6) { console.log('  keys:', await app.evaluate(() => Object.keys(window.bimcraftStructure.state))); }
  await app.evaluate((id) => { const api = window.bimcraftStructure.api; api.host.select([api.kb() + id]); }, cols[0]);
  await app.waitForSelector('[data-fa-spring="Z"]', { timeout: 20000 });
  await app.fill('[data-fa-spring="Z"]', '20'); await app.dispatchEvent('[data-fa-spring="Z"]', 'change'); await app.waitForTimeout(600);
  ok((await app.$eval('[data-fa-spring="Z"]', (e) => e.value)) === '20', 'the typed spring stays in its field');
  const run = async (pg) => {
    await pg.click('[data-fa-run]'); await pg.waitForSelector('[data-fa-reactions] tbody tr', { timeout: 90000 });
    const sets = await pg.$$eval('[data-fa-set] option', (o) => o.map((x) => x.value)).catch(() => []);
    const all = {};
    for (const k of sets.length ? sets : ['']) {
      if (k) { await pg.selectOption('[data-fa-set]', k); await pg.waitForTimeout(400); }
      all[k] = (await pg.$$eval('[data-fa-reactions] tbody tr', (r) => r.map((x) => [...x.querySelectorAll('td')].map((c) => c.textContent.trim()).join(' | ')))).sort();
    }
    return all;
  };
  const before = await run(app);
  // the reactions of the Live case: the pressure on the slab (3 kPa on 12 x 5 m = 180 kN) and the 20 kN point load
  const fzSum = async (pg, key) => {
    if (key) { await pg.selectOption('[data-fa-set]', key); await pg.waitForTimeout(400); }
    const heads = await pg.$$eval('[data-fa-reactions] thead th', (h) => h.map((x) => x.textContent.trim()));
    const iz = heads.findIndex((h) => /^F?z\b|Fz|Z\b/.test(h) && !/M/.test(h));
    const rows = await pg.$$eval('[data-fa-reactions] tbody tr', (r) => r.map((x) => [...x.querySelectorAll('td')].map((c) => c.textContent.trim())));
    return { heads, iz, sum: rows.reduce((t, r) => t + Number(String(r[iz]).replace(/[^0-9.\-]/g, '')), 0) };
  };
  const liveKey = await app.$$eval('[data-fa-set] option', (o) => (o.find((x) => /live/i.test(x.textContent)) || {}).value || '');   // the Live case, by its name
  const live = await fzSum(app, liveKey);
  console.log('  reactions columns:', live.heads.join(' | '), '| Z sum of Live:', live.sum);
  const unit200 = [200, 44.9618, 44961.8, 200000];   // kN, kip, lbf, N: the table is in the display unit
  ok(unit200.some((v) => Math.abs(Math.abs(live.sum) - v) <= 0.005 * v), 'the reactions of the Live case add up to the load on the slab and the point load: 200 kN (in the table\'s unit)', live.heads.join(' | ') + ' sum ' + live.sum);
  console.log('  sets:', Object.keys(before).join(', '), '| first set:', JSON.stringify(Object.values(before)[0]).slice(0, 500));
  ok(Object.keys(before).length === 4 && Object.values(before).every((r) => r.length >= 6), 'two cases and two combinations run', Object.keys(before));
  await app.click('[data-fa-am-ifc]'); await settled(); await app.waitForTimeout(600);
  const inf2 = await app.$eval('[data-fa-am-infile]', (e) => e.textContent);
  ok(/surface members/.test(inf2) && num(/load cases: (\d+)/, inf2) === 2 && num(/combinations: (\d+)/, inf2) === 2 && !(await app.$('[data-fa-am-file-leftout]')), 'the records are written, nothing left out: ' + inf2);
  ok((await app.$eval('[data-am-source]', (s) => s.value)) === 'beams', 'after writing them here, the beams stay in use');
  if (!(await app.isVisible('[data-save]'))) await app.click('section.bc-sec:has([data-save]) [data-af="closed"]').catch(() => {});
  const [dl] = await Promise.all([app.waitForEvent('download', { timeout: 30000 }), app.click('[data-save]')]);
  const saved = path.join(OUT, 'two-bays.ifc');
  await dl.saveAs(saved);
  const text = fs.readFileSync(saved, 'utf8');
  const nPlanar = (text.match(/IFCSTRUCTURALPLANARACTION\(/g) || []).length;
  const nSurf = (text.match(/IFCSTRUCTURALSURFACEMEMBER\(/g) || []).length;
  ok(nSurf > 100 && nPlanar > 0, 'the saved file has the drawn slab as surface members with area loads on them: ' + nSurf + ' surface members, ' + nPlanar + ' planar actions');
  ok(/IFCRELASSIGNSTOPRODUCT[^;]*IFCSTRUCTURALSURFACEMEMBER|IFCSTRUCTURALSURFACEMEMBER/.test(text) && /IFCBOUNDARYNODECONDITION\([^;]*20000|IFCBOUNDARYNODECONDITION\([^;]*20[.,]?0*E/.test(text) || /IFCBOUNDARYNODECONDITION\([^;]*\b2E4\b|IFCBOUNDARYNODECONDITION\([^;]*20000/i.test(text), 'the typed spring is in the file as a stiffness on the support');
  await app.screenshot({ path: path.join(OUT, 'drawn.png') });
  await app.close();
  console.log('== reopened');
  const again = await open(saved);
  await again.waitForSelector('[data-am-source]', { timeout: 30000 });
  ok((await again.$eval('[data-am-source]', (s) => s.value)) === 'records', 'the file has beams and records: asked, the records by default');
  ok((await again.$$eval('[data-fa-combos] tbody tr', (r) => r.length)) === 2 && (await again.$$eval('[data-fa-cases] tbody tr', (r) => r.length)) === 2, 'two cases and two combinations shown');
  const fromRecords = await run(again);
  const liveBack = await fzSum(again, await again.$$eval('[data-fa-set] option', (o) => (o.find((x) => /live/i.test(x.textContent)) || {}).value || ''));
  ok(Math.abs(liveBack.sum - live.sum) < 0.02, 'reopened: the Live reactions add up the same: ' + liveBack.sum + ' against ' + live.sum);
  ok((await again.$eval('[data-fa-am-infile]', (e) => e.textContent)).match(/(\d+) surface members/)?.[1] > 100, 'reopened: the info line counts the surface members');
  const nums = (all) => Object.fromEntries(Object.entries(all).map(([k, rows]) => [k, rows.map((r) => r.split(' | ').slice(1).map(Number))]));
  const same = (x, y) => { const a = nums(x), b = nums(y); return Object.keys(a).every((k) => b[k] && a[k].length === b[k].length && a[k].every((row) => b[k].some((q) => q.length === row.length && q.every((v, i) => Math.abs(v - row[i]) <= 0.011 + 1e-6 * Math.abs(v))))); };
  ok(same(before, fromRecords), 'from the records the reactions are the same as before the save, every case and combination', { before, fromRecords });
  await again.screenshot({ path: path.join(OUT, 'reopened.png') });
  await again.selectOption('[data-am-source]', 'beams'); await again.waitForTimeout(1500);
  ok((await again.$eval('[data-am-source]', (s) => s.value)) === 'beams' && !(await again.$('[data-fa-am-fromfile]')), 'chosen: the beams and columns');
  const fromBeams = await run(again);
  ok(same(before, fromBeams), 'from the beams the reactions are the same too', { before, fromBeams });
  await again.selectOption('[data-am-source]', 'records'); await again.waitForTimeout(1500);
  ok(!!(await again.$('[data-fa-am-fromfile]')), 'and back to the records');
} finally {
  await browser.close();
}
ok(!issues.length, 'no console errors', issues.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
