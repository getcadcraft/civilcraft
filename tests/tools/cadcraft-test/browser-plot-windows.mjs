#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plot-windows.mjs (MW.202): Plot > Several windows on /lab/cadcraft, the brief's four acceptance steps. Headless, test admin session; pages checked with pdftoppm.
 *   flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-plot-windows.mjs [--shots dir]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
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
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'plotwindows'], { encoding: 'utf8' }));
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


const infoOf = (page) => page.evaluate(() => document.querySelector('[data-plot-info]').textContent);
const setSel = (page, sel, v) => page.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
const openPlot = async (page) => { await typeCmd(page, 'ZOOM'); await typeCmd(page, 'E'); await typeCmd(page, 'PLOT'); await page.waitForSelector('[data-plot-info]', { state: 'visible' }); await page.waitForTimeout(400); };
const rows = (page) => page.evaluate(() => [...document.querySelectorAll('[data-plot-winlist] li')].map((li) => li.querySelector('.cc-plot-winrow').textContent));
const count = (page) => page.evaluate(() => document.querySelector('[data-plot-wincount]').textContent);
const listNow = (page) => page.evaluate(() => (window.cadcraft.doc.meta.plotWindows || []).map((w) => w.minX));
const history = (page, re) => page.evaluate((s) => document.body.innerText.split('\n').filter((l) => new RegExp(s).test(l)).slice(-3).join(' / '), re);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'plotwindows-'));
let nPdf = 0;
/** Download the PDF, render every page at 4 px per mm and read, down the page's middle, the dark runs, and the dark extent across. */
async function savePdf(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-plot-save]')]);
  const f = path.join(TMP, ++nPdf + '.pdf'); await dl.saveAs(f);
  const n = (fs.readFileSync(f).toString('latin1').match(/\/Type \/Page\b(?!s)/g) || []).length;
  execFileSync('pdftoppm', ['-r', '101.6', '-gray', f, path.join(TMP, 'p' + nPdf)]);
  const pages = fs.readdirSync(TMP).filter((x) => x.startsWith('p' + nPdf + '-')).sort((a, b) => parseInt(a.split('-')[1]) - parseInt(b.split('-')[1])).map((x) => {
    const b = fs.readFileSync(path.join(TMP, x)), m = /^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/.exec(b.subarray(0, 40).toString('latin1')), w = +m[1], h = +m[2], d = b.subarray(m[0].length);
    let runs = 0, was = false, left = w, right = 0;
    for (let y = 0; y < h; y++) { const dark = d[y * w + (w >> 1)] < 200; if (dark && !was) runs++; was = dark; for (let x2 = 0; x2 < w; x2++) if (d[y * w + x2] < 200) { if (x2 < left) left = x2; if (x2 > right) right = x2; } }
    return { w: w / 4, h: h / 4, runs, left: left / 4, right: right / 4 };
  });
  if (SHOTS) fs.copyFileSync(f, path.join(SHOTS, 'windows-' + nPdf + '.pdf'));
  return { n, pages };
}
try {
  const { ctx, page } = await open();
  // three frames 200 x 150 on layer FRAME, 5 apart (a neighbour would show in the paper's margin), added out of order; frame k holds k lines
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    const rect = (x, y, w, h, layer) => ({ type: 'poly', layer, color: null, closed: true, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => ({ x: px, y: py, b: 0 })) });
    d.change('setup', () => {
      d.setMeta({ units: 'millimeters' });
      for (const [x, k] of [[410, 3], [0, 1], [205, 2]]) { d.add(rect(x, 0, 200, 150, 'FRAME')); for (let i = 1; i <= k; i++) d.add({ type: 'line', layer: '0', x1: x + 20, y1: i * 35, x2: x + 180, y2: i * 35 }); }
      d.add(rect(0, 400, 400, 300, 'BIG')); d.add(rect(450, 400, 100, 80, 'BIG'));
    });
  });

  console.log('\n== 1: Frames on a layer FRAME');
  await openPlot(page);
  await setSel(page, '[data-plot-paper]', 'iso-a4'); await setSel(page, '[data-plot-orient]', 'landscape'); await setSel(page, '[data-plot-scale]', '');
  await setSel(page, '[data-plot-area]', 'windows'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !document.querySelector('[data-plot-windows]').hidden && document.querySelector('[data-plot-save]').disabled), 'Several windows: the list part shows; with nothing listed Download PDF is off');
  await page.selectOption('[data-plot-winlayer]', 'FRAME'); await page.waitForTimeout(500);
  ok((await rows(page)).join() === '1 200 × 150,2 200 × 150,3 200 × 150' && (await count(page)) === '3 pages', 'three windows listed, "3 pages"', [await rows(page), await count(page)]);
  ok((await listNow(page)).join() === '0,205,410', 'left to right', await listNow(page));
  console.log('    info: ' + await infoOf(page));
  ok(await page.evaluate(() => ['png', 'svg', 'html'].every((k) => document.querySelector('[data-plot-' + k + ']').disabled) && document.querySelector('[data-plot-picbox]').hidden) && /PDF only/.test(await infoOf(page)), 'PDF only, and the dialog says so');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'windows-1-dialog.png') });
  let pdf = await savePdf(page);
  console.log('    pages: ' + JSON.stringify(pdf.pages));
  ok(pdf.n === 3 && pdf.pages.map((p) => p.runs).join() === '3,4,5', 'the PDF has 3 pages, showing frames 1, 2 and 3 (frame edges plus 1, 2, 3 lines)', pdf);
  ok(pdf.pages.every((p) => Math.abs(p.left - 14.9) < 1 && Math.abs(p.right - 282.1) < 1), 'each frame fitted to the paper (ink from 15 to 282 mm), nothing of the neighbour', pdf.pages);
  ok(/3 windows, one page each/.test(await history(page, 'one page each')), 'the history says what was written', await history(page, 'one page each'));

  console.log('\n== 4: close and open the dialog');
  await openPlot(page);
  ok(await page.evaluate(() => document.querySelector('[data-plot-area]').value) === 'windows' && (await count(page)) === '3 pages' && (await rows(page)).length === 3, 'the list is still there');
  await page.click('[data-plot-close]');
  await openPlot(page);
  ok((await rows(page)).length === 3, 'and after Close and open again');

  console.log('\n== 2: Remove all, pick two windows by hand, Up and Down');
  await page.click('[data-plot-winclear]'); await page.waitForTimeout(200);
  ok((await count(page)) === '0 pages', 'Remove all: 0 pages', await count(page));
  await page.click('[data-plot-winpick]'); await page.waitForTimeout(300);
  for (const s of ['205,0', '@200,150', '0,0', '@200,150']) await typeCmd(page, s);   // a typed second corner is relative to the first
  const cv = await page.evaluate(() => { const r = [...document.querySelectorAll('canvas')].map((c) => c.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { x: r.x + r.width * 0.7, y: r.y + r.height * 0.5 }; });
  await page.mouse.move(cv.x, cv.y); await page.waitForTimeout(300);
  console.log('    prompt: ' + await history(page, 'Window \\d'));
  ok(/Window 3: first corner, or Enter to finish/.test(await history(page, 'Window \\d')), 'after two windows it asks for the third', await history(page, 'Window \\d'));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'windows-2-picking.png') });
  await page.click('[data-cmd-input]'); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  ok((await count(page)) === '2 pages' && (await listNow(page)).join() === '205,0' && (await rows(page)).join() === '1 200 × 150,2 200 × 150', 'Enter: the dialog is back with 2 windows in picked order', [await rows(page), await listNow(page)]);
  pdf = await savePdf(page);
  ok(pdf.n === 2 && pdf.pages.map((p) => p.runs).join() === '4,3', '2 pages in picked order (frame 2, then frame 1)', pdf);
  await openPlot(page);
  await page.click('[data-win="0"] [data-win-act="down"]'); await page.waitForTimeout(300);
  ok((await listNow(page)).join() === '0,205', 'Down moves window 1 later', await listNow(page));
  pdf = await savePdf(page);
  ok(pdf.pages.map((p) => p.runs).join() === '3,4', 'and the page order follows', pdf.pages);
  await openPlot(page);
  await page.click('[data-win="1"] [data-win-act="up"]'); await page.waitForTimeout(300);
  ok((await listNow(page)).join() === '205,0', 'Up moves it back', await listNow(page));
  await page.click('[data-win="1"] [data-win-act="remove"]'); await page.waitForTimeout(300);
  ok((await count(page)) === '1 page' && (await listNow(page)).join() === '205', 'Remove takes one out', await count(page));

  console.log('\n== 3: 1:1 on A4 with a frame larger than A4');
  await page.selectOption('[data-plot-winlayer]', 'BIG'); await page.waitForTimeout(400);
  await setSel(page, '[data-plot-scale]', '1'); await page.waitForTimeout(500);
  const i3 = await infoOf(page); console.log('    info: ' + i3);
  ok((await rows(page)).join() === '1 400 × 300,2 100 × 80' && /cut off: window 1\./.test(i3), 'the dialog names window 1', [await rows(page), i3]);
  ok(await page.evaluate(() => { const b = document.querySelector('[data-plot-tilebox]'); return !b.hidden && document.querySelector('[data-plot-tile]').disabled && /not used with several windows/.test(b.title); }), 'the tile controls are disabled, with a tooltip');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'windows-3-toobig.png') });
  pdf = await savePdf(page);
  const h3 = await history(page, 'is larger than the paper');
  console.log('    history: ' + h3);
  ok(pdf.n === 2 && /Window 1 \(400 × 300 drawing units\) is larger than the paper at 1:1/.test(h3) && !/Window 2 \(/.test(h3), 'both plotted; the history names the window that does not fit', h3);

  console.log('\n== frames of a block, undo, and the single window still works');
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.blocks.set('TITLE', { name: 'TITLE', base: { x: 0, y: 0 }, entities: [{ type: 'line', layer: '0', color: null, x1: 0, y1: 0, x2: 120, y2: 90 }] });
    d.change('ins', () => { for (const x of [300, 0]) d.add({ type: 'insert', layer: '0', color: null, block: 'TITLE', x, y: -300, sx: 1, sy: 1, rot: 0 }); });
  });
  await openPlot(page);
  await page.selectOption('[data-plot-winblock]', 'TITLE'); await page.waitForTimeout(400);
  ok((await rows(page)).join() === '1 120 × 90,2 120 × 90' && (await listNow(page)).join() === '0,300', 'Frames of a block: each insert, left to right', [await rows(page), await listNow(page)]);
  await page.click('[data-plot-close]'); await typeCmd(page, 'U'); await page.waitForTimeout(300);
  ok((await listNow(page)).join() === '0,450', 'Undo takes the change of the list back', await listNow(page));
  await openPlot(page);
  await setSel(page, '[data-plot-scale]', ''); await setSel(page, '[data-plot-area]', 'window'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.querySelector('[data-plot-windows]').hidden && !document.querySelector('[data-plot-pick]').hidden), 'A window: its own Pick button, no list');
  await page.click('[data-plot-pick]'); await page.waitForTimeout(300);
  await typeCmd(page, '0,0'); await typeCmd(page, '200,150'); await page.waitForTimeout(500);
  pdf = await savePdf(page);
  ok(pdf.n === 1, 'the single picked window plots one page as before', pdf);
  await ctx.close();
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 5));
} catch (e) { fail++; console.log('  FAIL threw: ' + e.stack.split('\n').slice(0, 3).join(' / ')); }
await browser.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
