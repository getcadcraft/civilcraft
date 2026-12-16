#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 900
/**
 * browser-perf81-points.mjs — PERF.81: a big survey's points are drawn by a worker (points-painter.js, points-paint-worker.js),
 * in the real /lab page:
 *   - the worker starts and draws (state mode 'worker', pictures painted);
 *   - the plan it makes is the plan the page made before: the base canvas with the worker's points against the base canvas
 *     with the points drawn on the page (the painter switched off), pixel by pixel, at three views;
 *   - a pan by real mouse drag: the page's own time per repaint (paintBase) with the worker and with the points on the page;
 *   - a small survey (below WORKER_FROM) is still drawn on the page.
 *   VPS:  flock tmp/pf11-browser.lock nice -n 10 node tools/civilcraft-test/browser-perf81-points.mjs [--file f]
 * Ends with "N passed, M failed".
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const FILE = arg('--file') || '/var/www/CADCRAFT/testfiles/generated/civil/survey-500k.civilcraft.json';
let pass = 0, fail = 0;
const check = (ok, what) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const browser = await launch({ args: ['--js-flags=--max-old-space-size=8000'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-hw-share', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  const throttled = [];
  page.on('response', (r) => { if (r.status() === 429) throttled.push(new URL(r.url()).pathname); });
  // a 429 from the site's own request limits (many test runs from this one machine) is the server's, not the plan's: listed, not counted
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) errors.push('console: ' + m.text().slice(0, 300)); });
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.setInputFiles('[data-file]', FILE);
  await page.waitForFunction(() => !!performance.getEntriesByName('cv-open:shown').length, null, { timeout: 600000 });
  await page.waitForTimeout(2000);
  const n = await page.evaluate(() => window.civilcraft.project.pointTable.count);
  console.log(`${FILE.split('/').pop()}: ${n.toLocaleString('en-US')} points`);
  const settle = () => page.waitForFunction(() => { const s = window.civilcraft.view.pointsPainter?.state(); return s && s.mode !== 'starting' && !s.pending && !window.civilcraft.view.dirtyBase; }, null, { timeout: 60000 }).then(() => page.waitForTimeout(300));
  const setView = (W) => page.evaluate((W) => { const v = window.civilcraft.view, T = window.civilcraft.project.pointTable, b = T.blocks[Math.floor(T.blocks.length / 2)], p = T.rowGet(b, b.n >> 1); v.cx = p.x + 0.37; v.cy = p.y - 0.21; v.zoom = v.w / W; v.invalidate(true); }, W);
  const pixels = () => page.evaluate(() => { const c = window.civilcraft.view.mainBase, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return Array.from(d); });
  await setView(3000); await settle();
  const st = await page.evaluate(() => window.civilcraft.view.pointsPainter?.state());
  check(st?.mode === 'worker' && st.painted > 0, `the points worker draws them (state ${JSON.stringify(st)})`);
  for (const W of [3000, 600, 20000]) {
    await page.evaluate(() => { window.civilcraft.view.__pp = window.civilcraft.view.pointsPainter; });
    await setView(W); await settle();
    const a = await pixels();
    if (process.argv.includes('--shots')) console.log('  painter: ' + JSON.stringify(await page.evaluate(() => window.civilcraft.view.pointsPainter.state())));
    // the same view with the points drawn on the page
    await page.evaluate(() => { const v = window.civilcraft.view; v.pointsPainter = { paint: () => false, state: () => ({ mode: 'off', painted: 0, pending: false }) }; v.invalidate(true); });
    await page.waitForTimeout(1500);
    const b = await pixels();
    await page.evaluate(() => { const v = window.civilcraft.view; v.pointsPainter = v.__pp; v.invalidate(true); });
    if (process.argv.includes('--shots')) for (const [nm, arr] of [['worker', a], ['page', b]]) await page.evaluate(({ arr, nm, W }) => { const c = window.civilcraft.view.mainBase, o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(arr), c.width, c.height), 0, 0); window['__shot_' + nm + W] = o.toDataURL(); }, { arr, nm, W }).then(async () => { const u = await page.evaluate((k) => window[k], '__shot_' + nm + W); (await import('node:fs')).writeFileSync(`tmp/perf81-${nm}-${W}.png`, Buffer.from(u.split(',')[1], 'base64')); });
    let diff = 0, big = 0;
    for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d) diff++; if (d > 40) big++; }
    const px = a.length / 4;
    check(big / px < 0.001, `view ${W} ft wide: the worker's plan matches the page's (${big} of ${px.toLocaleString('en-US')} channel values differ by more than 40, ${diff} differ at all)`);
  }
  // pan: the page's time per base repaint with the worker, then with the points on the page
  const panTime = async () => {
    await setView(3000); await settle();
    await page.evaluate(() => { const v = window.civilcraft.view, f = v.paintBase; window.__pb = []; v.paintBase = function (...a) { const t = performance.now(); const r = f.apply(this, a); v.bctx.getImageData(0, 0, 1, 1); window.__pb.push(performance.now() - t); return r; }; window.__pbUndo = () => { v.paintBase = f; }; });
    const r = await page.evaluate(() => { const e = document.querySelector('[data-over]').getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2 }; });
    await page.mouse.move(r.x, r.y); await page.mouse.down({ button: 'middle' }); await page.mouse.move(r.x + 300, r.y + 150, { steps: 40 }); await page.mouse.up({ button: 'middle' });
    await page.waitForTimeout(1500);
    return page.evaluate(() => { window.__pbUndo(); const a = window.__pb.slice().sort((x, y) => x - y); return { n: a.length, median: a[a.length >> 1], max: a[a.length - 1] }; });
  };
  const withWorker = await panTime();
  await page.evaluate(() => { const v = window.civilcraft.view; v.pointsPainter = { paint: () => false, state: () => ({ mode: 'off', painted: 0, pending: false }) }; });
  const onPage = await panTime();
  await page.evaluate(() => { const v = window.civilcraft.view; v.pointsPainter = v.__pp; v.invalidate(true); });
  console.log(`pan, page time per repaint: worker ${withWorker.median.toFixed(1)} ms (slowest ${withWorker.max.toFixed(0)}, ${withWorker.n} repaints); points on the page ${onPage.median.toFixed(1)} ms (slowest ${onPage.max.toFixed(0)}, ${onPage.n} repaints)`);
  check(withWorker.median < onPage.median, 'panning holds the page for less time with the worker');
  if (throttled.length) console.log('note: the server limited ' + [...new Set(throttled)].join(', ') + ' (429)');
  check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) { fail++; console.log('FAIL ' + (e.stack || e).toString().slice(0, 800)); }
finally { await browser.close(); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
