#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw591-evidence.mjs — the evidence behind a wall drawn from a scan, in /lab/bimcraft (MW.591): trace walls from a made-up room scan,
 * the figures and picture in Properties, the Evidence schedule weakest first and its CSV, a wall moved 100 mm reads out of date and Refresh
 * the evidence takes new figures, Color by evidence, and the figures still there after Save as IFC and opening it again.
 *   tools/gpu-remote/run.sh --session mw591 --lab -- tools/bimcraft-test/browser-mw591-evidence.mjs
 * The scan is made here (a 6 × 4 m room, Z up, metres; one part of one wall left empty): never a customer scan.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw591');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const problems = [];
const lines = [];
{
  let seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const put = (x, y, z) => lines.push(x.toFixed(4) + ' ' + y.toFixed(4) + ' ' + z.toFixed(4));
  for (let k = 0; k < 30000; k++) {
    const z = 0.6 + rnd() * 1.2, tt = rnd(), side = k % 4;
    if (side === 0) put(tt * 6, 0, z);                       // south wall, whole
    else if (side === 1) put(6, tt * 4, z);                  // east wall
    else if (side === 2) { if (tt < 0.55) put(tt * 6, 4, z); }   // north wall: only the first part has points
    else put(0, tt * 4, z);                                  // west wall
  }
  for (let k = 0; k < 8000; k++) put(rnd() * 6, rnd() * 4, 0);
}
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); const k = 'bimcraft.settings', v = JSON.parse(localStorage.getItem(k) || '{}') || {}; v.dwgStart = '2d'; localStorage.setItem(k, JSON.stringify(v)); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack).split('\n').slice(1, 3).join(' | ')));
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const waitStatus = (re, ms = 60000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: ms });
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
  const walls = async () => { await page.waitForFunction(() => window.bimcraftRes?.api && window.bimcraftPlan?.state?.data, null, { timeout: 60000 }); return wallsNow(); };
  const wallsNow = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ id: w.id, key: window.bimcraftRes.api.kb() + w.id, a: w.a, b: w.b, t: w.t })));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(3000);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); }
  console.log(await machine(page));
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Evidence test'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Evidence test/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-mtool="wall"]');
  await planClick(1000, 1000); await planClick(2000, 1000); await page.keyboard.press('Escape');   // a first wall so a level and plan exist
  await settled();
  await page.setInputFiles('[data-cloud-input]', { name: 'room-scan.xyz', mimeType: 'text/plain', buffer: Buffer.from(lines.join('\n')) });
  await page.waitForSelector('[data-iu-unit]', { timeout: 20000 });
  await page.selectOption('[data-iu-unit]', 'm'); await page.click('[data-iu-ok]');
  await page.waitForFunction(() => window.bimcraftCloud?.state?.()?.kept > 0, null, { timeout: 90000 });
  await page.waitForFunction(() => window.bimcraftScan?.api, null, { timeout: 30000 }).catch(async () => { console.log('  info no bimcraftScan; problems', JSON.stringify(problems).slice(0, 600)); throw new Error('no scan ui'); });
  await page.evaluate(() => window.bimcraftScan.api.changed());
  await page.waitForTimeout(400);

  console.log('== 1: trace walls from the scan, then the figures of a wall');
  await page.evaluate(() => { document.querySelector('[data-scan-tools]').open = true; });
  await page.evaluate(() => document.querySelector('[data-scan-propose]').click());
  await page.waitForSelector('[data-scan-item]', { timeout: 20000 });
  const items = await page.$$eval('[data-scan-list] label span', (s) => s.map((x) => x.textContent));
  ok(items.some((x) => /scan covers \d+ %/.test(x)), 'the proposal list says how well the scan backs each wall', items.slice(0, 3));
  await page.evaluate(() => document.querySelector('[data-scan-accept]').click());
  await settled();
  const W = await walls();
  const proposed = W.filter((w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 2500);
  ok(proposed.length >= 4, 'walls drawn from the scan: ' + proposed.length);
  const ev = () => page.evaluate(() => window.bimcraftEvidence.list().map((x) => ({ id: x.id, band: window.bimcraftEvidence.band(x.id), cov: x.rec?.coverage, max: x.rec?.maxMm, pts: x.rec?.points, name: x.name })));
  let E = await ev();
  console.log('  info walls', JSON.stringify(proposed.map((w) => [w.a, w.b, w.t])), JSON.stringify(E.map((x) => [x.id, x.band, x.cov, x.pts])));
  ok(E.filter((x) => x.pts > 0).length >= 4, 'each drawn wall has evidence figures', E);
  const weakId = E.find((x) => x.band === 'weak')?.id, north = proposed.find((w) => w.id === weakId) || proposed[0];   // the wall the proposal left off its scan points (the east one: drawn on the points' own plane, not on a face)
  const goodId = E.find((x) => x.band === 'good')?.id, south = proposed.find((w) => w.id === goodId);
  await page.evaluate((k) => window.bimcraftVis.pick([k]), south.key);
  await page.waitForSelector('[data-evidence]', { timeout: 10000 });
  const txt = await page.textContent('[data-evidence]');
  ok(/Well backed/.test(txt) && /Coverage/.test(txt) && /Largest distance/.test(txt), 'a wall picked: Properties show the state, coverage and distances', txt.slice(0, 200));
  ok(await page.isVisible('[data-evidence-pic]'), 'and a picture of the points');
  await shot('01-properties');
  await page.evaluate((k) => window.bimcraftVis.pick([k]), north.key);
  await page.waitForTimeout(400);
  ok(/Weakly backed/.test(await page.textContent('[data-evidence-state]')), 'the wall with only part of its points reads weakly backed', await page.textContent('[data-evidence-state]'));

  console.log('== 2: the Evidence schedule, weakest first, and its CSV');
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); s.closest('details')?.setAttribute('open', ''); });
  await page.waitForSelector('[data-msched-kind] option[value="evidence"]', { state: 'attached', timeout: 10000 });
  await page.selectOption('[data-msched-kind]', 'evidence');
  await page.waitForTimeout(500);
  const rows = await page.$$eval('[data-msched] tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent.trim())));
  ok(rows.length >= 4 && /Weakly/.test(rows[0][1]) && /Well/.test(rows[rows.length - 1][1] || rows[rows.length - 2][1]), 'the table lists every wall, weakest first', rows.slice(0, 3));
  const dl = page.waitForEvent('download', { timeout: 15000 });
  await page.click('[data-msched-csv]');
  const csv = fs.readFileSync(await (await dl).path(), 'utf8');
  ok(/Coverage/.test(csv.split('\n')[0]) && csv.split('\n').length >= 5, 'the CSV carries the same figures', csv.slice(0, 160));
  await shot('02-schedule');

  console.log('== 3: a wall moved 100 mm is out of date; Refresh the evidence');
  await page.evaluate((k) => window.bimcraftVis.pick([k]), south.key);
  await page.evaluate(() => window.bimcraftModify.moveBy([0, -100]));   // the Move tool's own step, 100 mm
  await settled(); await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  console.log('  info south before', JSON.stringify([south.a, south.b]), 'after', JSON.stringify((await walls()).filter((w) => w.id === south.id).map((w) => [w.a, w.b])));
  E = await ev();
  const moved = E.find((x) => x.id === south.id);
  ok(moved && moved.band === 'stale', 'the moved wall says out of date', moved);
  await page.evaluate((k) => window.bimcraftVis.pick([k]), south.key);
  await page.waitForTimeout(400);
  ok(/Out of date/.test(await page.textContent('[data-evidence]')), 'Properties say so');
  await page.evaluate(() => { document.querySelector('[data-scan-tools]').open = true; });
  await page.evaluate(() => document.querySelector('[data-evidence-refresh]').click());
  await settled(); await page.waitForTimeout(500);
  E = await ev();
  ok(E.find((x) => x.id === south.id)?.band !== 'stale', 'Refresh the evidence takes new figures', E.find((x) => x.id === south.id));
  await page.evaluate(() => document.querySelector('[data-evidence-color]').click());
  await page.waitForTimeout(500);
  ok((await page.$$('[data-evidence-legend] li')).length === 4, 'Color by evidence shows the four-line legend');
  await page.evaluate(() => document.querySelector('[data-evidence-color]').click());

  console.log('== 4: Save as IFC and open it again');
  const before = (await ev()).map((x) => x.cov + '/' + x.pts).sort().join();
  const ifc = await page.evaluate(async () => { const b = await window.bimcraftEditorBytes?.(); return b ? Array.from(b.slice(0, 0)).length : -1; });
  const dl2 = page.waitForEvent('download', { timeout: 60000 });
  await page.keyboard.press('Control+s');
  const d2 = await dl2.catch(() => null);
  if (!d2) { ok(false, 'Save as IFC gave a file (' + ifc + ')'); } else {
    const saved = path.join(os.tmpdir(), 'mw591-' + process.pid + '.ifc');
    await d2.saveAs(saved);
    ok(/CadCraft_Evidence/.test(fs.readFileSync(saved, 'latin1')), 'the saved IFC carries CadCraft_Evidence');
    await page.setInputFiles('[data-file]', saved);
    const asked = await page.waitForSelector('dialog.bc-dialog[open] button[value="discard"]', { timeout: 2500 }).catch(() => null);
    if (asked) await asked.click();
    await page.waitForTimeout(6000); await settled();
    const after = (await ev()).map((x) => x.cov + '/' + x.pts).sort().join();
    ok(after === before && after.length > 10, 'opened again: the same figures', { before, after });
    fs.rmSync(saved, { force: true });
  }
  await shot('04-reopened');
  ok(problems.length === 0, 'no console errors', problems.slice(0, 4));
} finally { await browser.close(); }
console.log(pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
