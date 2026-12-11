#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plot-pictures.mjs (MW.192): Plot > Picture file (PNG, JPG, BMP, TIFF) on /lab/cadcraft. Headless, test admin session.
 * The downloaded files are opened with Python's image library, as an image viewer would.
 *   flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-plot-pictures.mjs [--shots dir]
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
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'plotpictures'], { encoding: 'utf8' }));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'plotpictures-'));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];

/** What an image viewer reports: format, size, resolution, the share of dark pixels, the corner pixel. */
const look = (file) => JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys, json
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
im = Image.open(sys.argv[1]); fmt = im.format; info = im.info.get('dpi'); mode = im.mode
rgb = im.convert('RGB'); g = rgb.convert('L'); h = g.histogram()
print(json.dumps({'format': fmt, 'mode': mode, 'size': rgb.size, 'dpi': [float(v) for v in info] if info else None, 'dark': sum(h[:128]) / (rgb.size[0] * rgb.size[1]), 'corner': rgb.getpixel((0, 0))}))
`, file], { encoding: 'utf8' }));
const samePixels = (x, y) => execFileSync('python3', ['-I', '-c', `
import sys
from PIL import Image, ImageChops
a, b = (Image.open(p).convert('RGB') for p in sys.argv[1:3])
print('same' if a.size == b.size and ImageChops.difference(a, b).getbbox() is None else 'differ')
`, x, y], { encoding: 'utf8' }).trim() === 'same';

const typeCmd = async (page, s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
const setVal = (page, sel, v) => page.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return e.value; }, [sel, v]);
const openPlot = async (page) => { await typeCmd(page, 'ZOOM'); await typeCmd(page, 'E'); await typeCmd(page, 'PLOT'); await page.waitForSelector('[data-plot-png]', { state: 'visible' }); await page.waitForTimeout(400); };
const state = (page) => page.evaluate(() => { const q = (s) => document.querySelector(s); const seen = (s) => q(s).getClientRects().length > 0; return { button: q('[data-plot-png]').textContent, disabled: q('[data-plot-png]').disabled, box: seen('[data-plot-picbox]'), quality: seen('[data-plot-quality]'), kind: q('[data-plot-pickind]').value, dpi: q('[data-plot-picdpi]').value, q: q('[data-plot-quality]').value }; });
async function save(page, kind, dpi, tag = kind) {
  await openPlot(page);
  await setVal(page, '[data-plot-pickind]', kind); await setVal(page, '[data-plot-picdpi]', String(dpi));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('[data-plot-png]')]);
  const file = path.join(TMP, tag + '-' + dl.suggestedFilename()); await dl.saveAs(file);
  await page.waitForTimeout(300);
  return { file, name: dl.suggestedFilename(), raw: fs.readFileSync(file) };
}
const history = (page, re) => page.evaluate((s) => (document.body.innerText.split('\n').filter((l) => new RegExp(s).test(l)).slice(-1)[0] || ''), re);

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { performance.setResourceTimingBufferSize(10000); try { for (const [k, v] of [['cc-autofocus', 'off'], ['cc-tours', 'off'], ['cc-newhere', 'done']]) localStorage.setItem(k, v); } catch {} });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.commands);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('u', () => d.setMeta({ units: 'millimeters' }));
    d.change('draw', () => { for (const [x1, y1, x2, y2] of [[0, 0, 280, 0], [280, 0, 280, 190], [280, 190, 0, 190], [0, 190, 0, 0], [0, 0, 280, 190]]) d.add({ type: 'line', layer: '0', x1, y1, x2, y2 }); d.add({ type: 'text', layer: '0', x: 20, y: 150, h: 12, s: 'PICTURE TEST 123' }); }); });

  console.log('\n== the panel');
  await openPlot(page);
  await setVal(page, '[data-plot-paper]', 'iso-a4'); await setVal(page, '[data-plot-orient]', 'landscape'); await setVal(page, '[data-plot-scale]', '');
  let s = await state(page);
  ok(s.box && s.kind === 'png' && s.dpi === '300' && s.q === '90' && !s.quality && s.button === 'Download PNG', 'to start: PNG, 300 dpi, no quality field, "Download PNG"', s);
  await setVal(page, '[data-plot-pickind]', 'jpg'); s = await state(page);
  ok(s.quality && s.button === 'Download JPG', 'JPG: the quality field shows and the button says "Download JPG"', s);
  ok(await setVal(page, '[data-plot-picdpi]', '5000') === '1200' && await setVal(page, '[data-plot-picdpi]', '10') === '72' && await setVal(page, '[data-plot-quality]', '400') === '100', 'resolution is held to 72 … 1200 and quality to 100');
  await setVal(page, '[data-plot-quality]', '90'); await setVal(page, '[data-plot-picdpi]', '150');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pictures-1-jpg.png') });
  await page.click('[data-plot-close]'); await page.waitForTimeout(300);
  await openPlot(page); s = await state(page);
  ok(s.kind === 'jpg' && s.dpi === '150' && s.button === 'Download JPG', 'the choice is remembered when the window opens again', s);
  await page.click('[data-plot-close]'); await page.waitForTimeout(300);

  console.log('\n== 1: JPG at 150 dpi');
  const jpg = await save(page, 'jpg', 150);
  let v = look(jpg.file);
  ok(jpg.name.endsWith('.jpg') && jpg.raw[0] === 0xff && jpg.raw[1] === 0xd8, 'a .jpg with the JPEG signature', jpg.name);
  ok(v.format === 'JPEG' && v.size[0] === 1754 && v.size[1] === 1240, '1754 x 1240 pixels', v);
  ok(v.dpi && v.dpi[0] === 150 && v.dpi[1] === 150, 'the viewer reads 150 dpi', v.dpi);
  ok(v.corner.every((c) => c >= 250) && v.dark > 0.001 && v.dark < 0.1, 'white paper with dark linework', v);
  const h1 = await history(page, 'px at'); ok(/\.jpg: 1754 × 1240 px at 150 dpi/.test(h1), 'the history line', h1);
  if (SHOTS) fs.copyFileSync(jpg.file, path.join(SHOTS, 'pictures-plot.jpg'));

  console.log('\n== 2 and 3: PNG, BMP and TIFF at 300 dpi');
  const png = await save(page, 'png', 300);
  v = look(png.file);
  ok(png.raw.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && v.size[0] === 3508 && v.size[1] === 2480, 'PNG 3508 x 2480', v.size);
  ok(!png.raw.includes('pHYs'), 'PNG carries no resolution record, as before');
  // the recipe the PNG button used before this row, drawn again in the page: the bytes are the same
  const before = Buffer.from(await page.evaluate(async () => {
    const url = (f) => performance.getEntriesByType('resource').map((e) => e.name).find((n) => new RegExp('/dev/' + f.replace('.', '\\.') + '(\\?|$)').test(n));
    const P = await import(url('plot.js')), S = await import(url('plotstyle.js')), V = await import(url('view.js'));
    const doc = window.cadcraft.doc, sheet = P.modelSheet(doc, { area: P.extentsOf(doc), paper: 'iso-a4', portrait: false, n: null });
    const list = P.displayList(doc, sheet, { style: S.findTable(doc, 'monochrome'), shareBlocks: true });
    const size = P.pngSize(list.w, list.h, 300), cv = new OffscreenCanvas(size.w, size.h);
    P.drawPreview(cv.getContext('2d'), list, { pxPerMm: size.dpi / 25.4, pen: 0.25, font: V.DRAWING_FONT });
    return [...new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  }));
  ok(Buffer.compare(before, png.raw) === 0, 'PNG at 300 dpi: byte for byte the same as the earlier recipe', [before.length, png.raw.length]);
  const bmp = await save(page, 'bmp', 300);
  v = look(bmp.file);
  ok(bmp.name.endsWith('.bmp') && bmp.raw.subarray(0, 2).toString() === 'BM' && bmp.raw.length === 54 + 3508 * 3 * 2480, 'a .bmp: signature, 24-bit size', [bmp.name, bmp.raw.length]);
  ok(v.format === 'BMP' && v.size[0] === 3508 && v.size[1] === 2480 && Math.round(v.dpi[0]) === 300, 'opens: 3508 x 2480, 300 dpi', v);
  ok(samePixels(png.file, bmp.file), 'BMP shows the same pixels as the PNG');
  const tif = await save(page, 'tiff', 300);
  v = look(tif.file);
  ok(tif.name.endsWith('.tif') && tif.raw.subarray(0, 4).toString('hex') === '49492a00', 'a .tif with the TIFF signature', tif.name);
  ok(v.format === 'TIFF' && v.mode === 'RGB' && v.size[0] === 3508 && v.size[1] === 2480 && v.dpi[0] === 300 && v.dpi[1] === 300, 'opens: 3508 x 2480, RGB, the viewer reports 300 dpi', v);
  ok(samePixels(png.file, tif.file), 'TIFF shows the same pixels as the PNG');
  console.log('    identify: ' + execFileSync('identify', ['-format', '%m %wx%h %x x %y %U', tif.file], { encoding: 'utf8' }));

  console.log('\n== 4: Tile over pages');
  await openPlot(page);
  await setVal(page, '[data-plot-scale]', '1');
  await page.evaluate(() => { const e = document.querySelector('[data-plot-tile]'); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(500);
  s = await state(page);
  ok(!s.box && s.disabled, 'tiled: the picture fields are gone and the picture button is off', s);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pictures-4-tiled.png') });
  await page.evaluate(() => { const e = document.querySelector('[data-plot-tile]'); e.checked = false; e.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(500);
  s = await state(page);
  ok(s.box && !s.disabled, 'unticked: offered again', s);

  console.log('\n== a picture placed in the drawing is in the picture files');
  await page.click('[data-plot-close]'); await page.waitForTimeout(300);
  await page.evaluate(async (b64) => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/dev\/pictures\.js(\?|$)/.test(n));
    const P = await import(url), doc = window.cadcraft.doc;
    P.addPicture(doc, 'red.png', Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    doc.change('pic', () => doc.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: 150, y: 20, b: 0 }, { x: 250, y: 20, b: 0 }, { x: 250, y: 80, b: 0 }, { x: 150, y: 80, b: 0 }], pic: { file: 'red.png', x: 150, y: 20, ux: 25, uy: 0, vx: 0, vy: 15, w: 4, h: 4 } }));
  }, 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGP8z4AATAxEcQAz0QEHOoQ+uAAAAABJRU5ErkJggg==');
  for (const kind of ['jpg', 'bmp', 'tiff']) {
    const got = await save(page, kind, 100, 'pic');
    const red = +execFileSync('python3', ['-I', '-c', 'import sys\nfrom PIL import Image\nim = Image.open(sys.argv[1]).convert("RGB")\nprint(sum(1 for r, g, b in im.getdata() if r > 200 and g < 60 and b < 60) / (im.width * im.height))', got.file], { encoding: 'utf8' });
    ok(red > 0.05, kind + ': the placed picture is drawn', red);
  }
  await openPlot(page);

  console.log('\n== a very large sheet: the resolution is lowered');
  await setVal(page, '[data-plot-scale]', ''); await setVal(page, '[data-plot-paper]', 'iso-a1');
  await page.click('[data-plot-close]'); await page.waitForTimeout(300);
  const big = await save(page, 'tiff', 600, 'big');
  v = look(big.file);
  const h2 = await history(page, 'resolution was lowered');
  ok(v.size[0] * v.size[1] <= 100e6 && v.dpi[0] < 600 && h2.includes(String(v.dpi[0])), 'A1 at 600 dpi: lowered, the TIFF records the lowered figure and the history says it', [v.size, v.dpi, h2]);
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 5));
  await ctx.close();
} catch (e) { fail++; console.log('  FAIL threw: ' + e.stack.split('\n').slice(0, 3).join(' / ')); }
await browser.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
