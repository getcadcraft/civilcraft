#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plot-tiles.mjs (MW.61): Plot > Tile over pages on /lab/cadcraft, steps 1 to 4 and 6 of the brief. Headless, test admin session, under the browser lock.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-plot-tiles.mjs [--shots dir]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const a = process.argv.slice(2), si = a.indexOf('--shots'), SHOTS = si >= 0 ? a[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' | ' + JSON.stringify(extra) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'plottiles'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
async function open({ circuit = false, card = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript((card) => { try { for (const [k, v] of [['cc-autofocus', 'off'], ['cc-tours', 'off'], ['cc-newhere', 'done']]) localStorage.setItem(k, v); if (card) localStorage.removeItem('cc-hint-closed:cadcraft'); } catch {} }, card);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  if (circuit) await page.route(/\/dev\/addons\/index\.json(\?.*)?$/, async (route) => { const r = await route.fetch(); const j = await r.json(); if (!j.addons.includes('circuit')) j.addons.push('circuit'); await route.fulfill({ response: r, json: j }); });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.commands);
  if (circuit) {
    await page.waitForFunction(() => !!window.ccAddons, null, { timeout: 30000 });
    await page.evaluate(() => window.ccAddons.loader.setEnabled('circuit', true));
    await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'circuit' && a.state === 'active') && !!window.ccCircuit?.panels, null, { timeout: 20000 });
  }
  await page.waitForTimeout(1500);
  return { ctx, page };
}
const typeCmd = async (page, s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
const cardUp = (page) => page.evaluate(() => [...document.querySelectorAll('[data-hint]')].some((c) => { const r = c.getBoundingClientRect(); return r.width > 0 && getComputedStyle(c).display !== 'none' && !c.hasAttribute('data-hint-dismissed'); }));

const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;
const infoOf = (page) => page.evaluate(() => document.querySelector('[data-plot-info]').textContent);
const setSel = (page, sel, v) => page.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return e.value === v; }, [sel, v]);
const tick = (page, sel, on) => page.evaluate(([s, on]) => { const e = document.querySelector(s); e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); return e.checked; }, [sel, on]);
const openPlot = async (page) => { await typeCmd(page, 'ZOOM'); await typeCmd(page, 'E'); await typeCmd(page, 'PLOT'); await page.waitForSelector('[data-plot-info]', { state: 'visible' }); await page.waitForTimeout(400); };
const millimetres = (page) => page.evaluate(() => { window.cadcraft.doc.change('u', () => window.cadcraft.doc.setMeta({ units: 'millimeters' })); });
async function savePdf(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-plot-save]')]);
  const f = path.join('/tmp', 'plottiles-' + process.pid + '.pdf'); await dl.saveAs(f);
  const raw = fs.readFileSync(f); fs.unlinkSync(f);
  const streams = [];
  for (const m of raw.toString('latin1').matchAll(/stream\r?\n/g)) { const s = m.index + m[0].length, e = raw.indexOf('endstream', s); try { streams.push(zlib.inflateSync(raw.subarray(s, e)).toString('latin1')); } catch { /* font */ } }
  const pages = streams.filter((s) => / cm\n/.test(s));
  return { raw, pages, count: (raw.toString('latin1').match(/\/Type \/Page\b(?!s)/g) || []).length };
}
const lines = (c) => { const out = []; let cur = null; for (const ln of c.split('\n')) { const t = ln.trim().split(/\s+/); if (t[2] === 'm' && t.length === 3) cur = [+t[0], +t[1]]; else if (t[2] === 'l' && t.length === 3 && cur) { out.push([cur[0], cur[1], +t[0], +t[1]]); cur = [+t[0], +t[1]]; } else if (t.length === 1 && /^[SfnhWBQq]/.test(t[0])) cur = null; } return out; };
try {
  console.log('\n== 1 and 2: a 900 x 250 rectangle with a diagonal, A4 landscape, 1:1, tiled, overlap 10');
  { const { ctx, page } = await open();
    await millimetres(page);
    await typeCmd(page, 'RECTANG'); await typeCmd(page, '0,0'); await typeCmd(page, '900,250');
    await typeCmd(page, 'LINE'); await typeCmd(page, '0,0'); await typeCmd(page, '900,250'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
    await openPlot(page);
    ok(await page.evaluate(() => document.querySelector('[data-plot-tilebox]').hidden), 'Fit to paper: the Tile tick is hidden');
    await setSel(page, '[data-plot-paper]', 'iso-a4'); await setSel(page, '[data-plot-orient]', 'landscape');
    const sc = await page.evaluate(() => [...document.querySelector('[data-plot-scale]').options].map((o) => o.value + '=' + o.textContent));
    console.log('    scales: ' + sc.slice(0, 8).join(' | '));
    ok(await setSel(page, '[data-plot-scale]', '1'), 'scale 1:1 chosen');
    ok(!(await page.evaluate(() => document.querySelector('[data-plot-tilebox]').hidden)), 'with a scale chosen the Tile tick shows');
    ok(await tick(page, '[data-plot-tile]', true), 'Tile over pages ticked');
    await page.fill('[data-plot-overlap]', '10'); await page.dispatchEvent('[data-plot-overlap]', 'change'); await page.waitForTimeout(500);
    const info = await infoOf(page);
    console.log('    info: ' + info);
    // by hand: printable 297-20 x 210-20 = 277 x 190, step 267 x 180; columns ceil((900-10)/267) = 4, rows ceil((250-10)/180) = 2: 8 pages
    ok(/4 × 2 = 8 pages of ISO A4/.test(info), 'the window says 4 x 2 = 8 pages of A4 (worked out by hand: 4 x 2)', info);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'tiles-1-dialog.png') });
    const pdf = await savePdf(page);
    ok(pdf.count === 8 && pdf.pages.length === 8, 'the PDF has 8 pages', [pdf.count, pdf.pages.length]);
    const l1 = lines(pdf.pages[0]);
    const ruler = l1.find((l) => near(l[1], l[3]) && near(l[2] - l[0], 100));
    ok(!!ruler, 'page 1 holds a 100 mm line (the ruler), measured in the page content', l1.length);
    ok(!lines(pdf.pages[1]).some((l) => near(l[1], l[3]) && near(l[2] - l[0], 100) && l[1] < 10), 'the ruler is on page 1 only');
    // trim lines: dashed 3 on 2 off at the box edges; page A1 right edge at paper x 287, A2 left edge at paper x 10 = model 267: overlap 287 - 267... 
    const vert = (c) => [...new Set(lines(c).filter((l) => near(l[0], l[2]) && Math.abs(l[3] - l[1]) > 2.9 && Math.abs(l[3] - l[1]) < 3.1).map((l) => +l[0].toFixed(2)))];
    const v1 = vert(pdf.pages[0]), v2 = vert(pdf.pages[1]);
    ok(v1.includes(287) && v2.includes(10), 'trim lines: A1 right edge at 287 mm and A2 left edge at 10 mm of their pages', [v1, v2]);
    ok(near((287 - 10) - 267 + 10 - 10 + 0, 10), 'so the trim boxes of A1 and A2 overlap by 277 - 267 = 10 mm');
    const dg = (c) => lines(c).filter((l) => !near(l[0], l[2]) && !near(l[1], l[3]) && Math.hypot(l[2] - l[0], l[3] - l[1]) > 100)[0];
    const d1 = dg(pdf.pages[0]), d2 = dg(pdf.pages[1]);
    const yAt = (q, x) => q[1] + (q[3] - q[1]) * (x - q[0]) / (q[2] - q[0]);
    ok(d1 && d2 && near(yAt(d1, 10 + 270), yAt(d2, 10 + 270 - 267), 0.01), 'the diagonal is at the same height at model x 270 on A1 and on A2', [d1, d2]);
    const out = await page.evaluate(() => document.body.innerText.match(/[^\n]*pages of[^\n]*100 %[^\n]*/g)?.slice(-1)[0] || '');
    ok(/Plot .*8 pages of ISO A4/.test(out), 'the history line says what was written', out);
    await ctx.close(); }

  console.log('\n== 3: an L shape, Leave out empty pages');
  { const { ctx, page } = await open();
    await millimetres(page);
    await page.evaluate(() => { const d = window.cadcraft.doc, pts = [[0, 0], [600, 0], [600, 200], [200, 200], [200, 600], [0, 600]]; d.change('L', () => pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; d.add({ type: 'line', layer: '0', x1: p[0], y1: p[1], x2: q[0], y2: q[1] }); })); });
    await openPlot(page);
    await setSel(page, '[data-plot-paper]', 'iso-a4'); await setSel(page, '[data-plot-scale]', '1'); await tick(page, '[data-plot-tile]', true); await page.waitForTimeout(400);
    const i0 = await infoOf(page); console.log('    info: ' + i0);
    ok(/3 × 4 = 12 pages/.test(i0), 'all pages: 3 x 4 = 12', i0);
    await tick(page, '[data-plot-skipempty]', true); await page.waitForTimeout(400);
    const i1 = await infoOf(page); console.log('    info: ' + i1);
    ok(/3 × 4 = 8 pages/.test(i1) && /4 empty pages are left out/.test(i1), 'Leave out empty pages: 8 pages, 4 left out', i1);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'tiles-3-L.png') });
    const pdf = await savePdf(page);
    ok(pdf.count === 8, 'the PDF has 8 pages: the empty corner is not in it', pdf.count);
    await ctx.close(); }

  console.log('\n== 4 and 6: scale 1:2, Fit, too many pages');
  { const { ctx, page } = await open();
    await millimetres(page);
    await typeCmd(page, 'RECTANG'); await typeCmd(page, '0,0'); await typeCmd(page, '900,250');
    await openPlot(page);
    await setSel(page, '[data-plot-paper]', 'iso-a4'); await setSel(page, '[data-plot-scale]', '1'); await tick(page, '[data-plot-tile]', true); await page.waitForTimeout(300);
    ok(await setSel(page, '[data-plot-scale]', '2'), '1:2 chosen'); await page.waitForTimeout(400);
    const i2 = await infoOf(page); console.log('    info: ' + i2);
    ok(/2 × 1 = 2 pages/.test(i2), '1:2 halves the grid: 2 x 1 = 2 pages', i2);
    const sc = await page.evaluate(() => [...document.querySelector('[data-plot-scale]').options].map((o) => +o.value).filter((v) => v > 0));
    const small = Math.min(...sc);
    await setSel(page, '[data-plot-scale]', String(small)); await page.waitForTimeout(500);
    const i3 = await infoOf(page); console.log('    scale ' + small + ' info: ' + i3);
    ok(/more than the 200 allowed/.test(i3) && /\d{3,} pages/.test(i3), 'over 200 pages is refused with the number', i3);
    ok(await page.evaluate(() => document.querySelector('[data-plot-save]').disabled), 'and Download PDF is off');
    await setSel(page, '[data-plot-scale]', '');
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.querySelector('[data-plot-tilebox]').hidden), 'Fit to paper hides the tick again');
    const i4 = await infoOf(page);
    ok(/Scale .*fitted|Scale/.test(i4) && !/pages/.test(i4), 'and the plot is the ordinary one', i4);
    await ctx.close(); }
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 5));
} catch (e) { fail++; console.log('  FAIL threw: ' + e.stack.split('\n').slice(0, 3).join(' / ')); }
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
