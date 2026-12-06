#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-picture-adjust.mjs — MW.87 lane 1 in /lab/cadcraft: attach a dark picture, adjust it with IMAGEADJUST (typed values),
 * look at the pixels on screen, undo, reset one value, reset all (pixel compare with the first look), refused out-of-range value.
 * Also: Properties rows, one undo per drag, PDF plot, clipped and see-through pictures. Not covered: sheet viewports, pasted overlays.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-picture-adjust.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2), si = args.indexOf('--shots'), SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
// a dark 64×64 picture: a red-brown field with a blue stripe
const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = ~0; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (~r) >>> 0; };
const chunk = (ty, d) => { const b = Buffer.concat([Buffer.from(ty), d]), o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };
const W = 64, ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 2;
const raw = Buffer.alloc((W * 3 + 1) * W); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const o = y * (W * 3 + 1) + 1 + x * 3, s = x > 40; raw[o] = s ? 15 : 70; raw[o + 1] = s ? 30 : 30; raw[o + 2] = s ? 90 : 25; }
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage(); page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  for (const t of ['No thanks', 'Skip', 'Close']) { const b = page.locator('button:has-text("' + t + '")').first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  await page.evaluate((b64) => { window.cadcraft.host.pickPictures = async () => [{ name: 'dark.png', bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }]; }, png);
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
  const hist = () => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
  await typeCmd('IMAGEATTACH'); await typeCmd('0,0'); await typeCmd('100'); await typeCmd('0');
  await typeCmd('ZOOM'); await typeCmd('E'); await page.waitForTimeout(500);
  const id = await page.evaluate(() => { const d = window.cadcraft.doc; for (const e of d.model.values()) if (e.type === 'insert') return e.id; return null; });
  ok(id !== null, 'IMAGEATTACH placed a picture');
  // the colour at two drawing points (field and stripe), read from a screenshot of the page
  const look = async (name) => {
    const p = await page.evaluate(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(), v = window.cadcraft.view; const a = v.toScreen(20, 92), b = v.toScreen(85, 92); return [{ x: r.left + a.x, y: r.top + a.y }, { x: r.left + b.x, y: r.top + b.y }]; });
    await page.mouse.move(5, 5); await page.waitForTimeout(400);
    const shot = (await page.screenshot()).toString('base64');
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(shot, 'base64'));
    return page.evaluate(async ([s, pts]) => { const img = new Image(); img.src = 'data:image/png;base64,' + s; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return pts.map((q) => Array.from(x.getImageData(Math.round(q.x), Math.round(q.y), 1, 1).data.slice(0, 3))); }, [shot, p]);
  };
  const sel = () => page.evaluate((i) => { window.cadcraft.host.setSelection(new Set([i])); }, id);
  const base = await look('1-start');
  ok(base[0][0] > 40 && base[0][0] < 110 && base[0][2] < 60, 'the dark picture shows (field is dark red-brown)', JSON.stringify(base));
  await sel(); await typeCmd('IAD'); await typeCmd('B'); await typeCmd('90'); await typeCmd('');
  const bright = await look('2-bright');
  ok(bright[0][0] > base[0][0] + 30, 'Brightness 90 lightens the picture', JSON.stringify(bright));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok(eq(await look('3-undo'), base), 'one Undo returns it', '');
  await sel(); await typeCmd('IAD'); await typeCmd('S'); await typeCmd('0'); await typeCmd('');
  const grey = await look('4-grey');
  ok(grey.every(([r, g, b]) => Math.abs(r - g) <= 3 && Math.abs(g - b) <= 3), 'Saturation 0 is grey', JSON.stringify(grey));
  await sel(); await typeCmd('IAD'); await typeCmd('S'); await typeCmd('100'); await typeCmd('H'); await typeCmd('180'); await typeCmd('');
  const hue = await look('5-hue');
  ok(hue[0][0] < base[0][0] - 10 || hue[0][2] > base[0][2] + 10, 'Hue 180 turns the colours', JSON.stringify(hue));
  await sel(); await typeCmd('IAD'); await typeCmd('B'); await typeCmd('90'); await typeCmd('R'); await typeCmd('H'); await typeCmd('');
  const keptB = await look('6-reset-one');
  ok(keptB[0][0] > base[0][0] + 30 && Math.abs(keptB[0][0] - bright[0][0]) <= 2, 'Reset Hue puts only the hue back (brightness stays)', JSON.stringify(keptB));
  await sel(); await typeCmd('IAD'); await typeCmd('R'); await typeCmd('A'); await typeCmd('');
  ok(eq(await look('7-reset-all'), base), 'Reset all puts the picture back exactly (same pixels as the start)');
  await sel(); await typeCmd('IAD'); await typeCmd('B'); await typeCmd('150'); await typeCmd('');
  const h = await hist(); ok(/out of range/.test(h) && eq(await look('8-refused'), base), 'a value out of range is refused with a clear line, picture unchanged');
  await typeCmd('');
  const pic = await page.evaluate(() => { const d = window.cadcraft.doc; for (const b of d.blocks.values()) { const f = b.entities.find((e) => e.pic); if (f) return f.pic; } });
  ok(!('brightness' in pic) && !('hue' in pic) && !('saturation' in pic), 'after Reset all the picture keeps no adjustment keys', JSON.stringify(pic));

  // ---- lane A: Properties rows, one undo per drag, PDF plot, clipped and transparent pictures ----
  const slider = async (key, frac) => { await page.locator('#cc-p-pa-' + key).scrollIntoViewIfNeeded(); const b = await page.locator('#cc-p-pa-' + key).boundingBox(); await page.mouse.move(b.x + 3, b.y + b.height / 2); await page.mouse.down(); for (let i = 1; i <= 6; i++) { await page.mouse.move(b.x + 3 + (b.width - 6) * frac * i / 6, b.y + b.height / 2); await page.waitForTimeout(60); } await page.mouse.up(); await page.waitForTimeout(300); };
  await page.mouse.move(5, 5); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');   // nothing left running
  await sel(); await page.waitForTimeout(500);
  const rowsN = await page.evaluate(() => ['brightness', 'contrast', 'fade', 'saturation', 'hue'].filter((k) => document.querySelector('#cc-p-pa-' + k) && document.querySelector('#cc-p-pa-' + k + '-n') && document.querySelector('#cc-p-pa-' + k + '-r')).length + (document.querySelector('#cc-p-pa-all') ? 10 : 0));
  ok(rowsN === 15, 'Properties shows five rows (slider, value, reset) and Reset all', String(rowsN));
  const undoLen = () => page.evaluate(() => window.cadcraft.doc.undoStack.length);
  const u0 = await undoLen();
  await slider('brightness', 0.9);
  const dragBright = await look('9-drag');
  ok(dragBright[0][0] > base[0][0] + 20, 'dragging Brightness in Properties lightens the picture', JSON.stringify(dragBright));
  ok((await undoLen()) === u0 + 1, 'the whole drag is ONE undo step', String((await undoLen()) - u0));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok(eq(await look('10-drag-undo'), base), 'one Undo returns the picture after a drag');
  await sel(); await page.waitForTimeout(400);
  await page.fill('#cc-p-pa-saturation-n', '0'); await page.press('#cc-p-pa-saturation-n', 'Enter'); await page.waitForTimeout(400);
  await page.fill('#cc-p-pa-fade-n', '30'); await page.press('#cc-p-pa-fade-n', 'Enter'); await page.waitForTimeout(400);
  const two = await page.evaluate(() => { for (const b of window.cadcraft.doc.blocks.values()) { const f = b.entities.find((e) => e.pic); if (f) return f.pic; } });
  ok(two.saturation === 0 && two.fade === 30, 'typed values in Properties are kept', JSON.stringify(two));
  await page.click('#cc-p-pa-saturation-r'); await page.waitForTimeout(400);
  const one = await page.evaluate(() => { for (const b of window.cadcraft.doc.blocks.values()) { const f = b.entities.find((e) => e.pic); if (f) return f.pic; } });
  ok(!('saturation' in one) && one.fade === 30, 'the row reset puts back only its own value', JSON.stringify(one));
  await page.click('#cc-p-pa-all'); await page.waitForTimeout(400);
  ok(eq(await look('11-props-reset-all'), base), 'Reset all in Properties puts the picture back exactly');
  // PDF: the adjusted picture is re-encoded, a neutral one is not; the same neutral input gives the same bytes
  const plotPdf = () => page.evaluate(async () => {
    const P = await import('/assets/apps/cadcraft/dev/plot.js'), d = window.cadcraft.doc;
    const sheet = P.modelSheet(d, { area: { x0: -5, y0: -5, x1: 110, y1: 110 } });
    const list = P.displayList(d, sheet, {}), r = await P.toPdf(list, {});
    let s = ''; for (const b of r.bytes) s += String.fromCharCode(b);
    return { len: r.bytes.length, b64: btoa(s) };
  });
  const pdf0 = await plotPdf(); await sel(); await typeCmd('IAD'); await typeCmd('B'); await typeCmd('90'); await typeCmd('S'); await typeCmd('0'); await typeCmd('');
  const pdf1 = await plotPdf(); await sel(); await typeCmd('IAD'); await typeCmd('R'); await typeCmd('A'); await typeCmd('');
  const pdf2 = await plotPdf();
  const noDate = (b) => Buffer.from(b, 'base64').toString('latin1').replace(/\/CreationDate \([^)]*\)/, '');
  ok(noDate(pdf0.b64) === noDate(pdf2.b64), 'an unadjusted picture gives the same PDF bytes (before and after an adjust + reset)', pdf0.len + ' / ' + pdf2.len);
  const imgPix = (b64) => { const s = Buffer.from(b64, 'base64').toString('latin1'), m = /\/Subtype\s*\/Image[^>]*?\/Filter\s*\/FlateDecode[\s\S]*?stream\r?\n/.exec(s); if (!m) return null; const st = m.index + m[0].length, en = s.indexOf('endstream', st); try { const raw = zlib.inflateSync(Buffer.from(s.slice(st, en), 'latin1')); return [raw[0], raw[1], raw[2]]; } catch { return null; } };
  const p0 = imgPix(pdf0.b64), p1 = imgPix(pdf1.b64);
  ok(p0 && p1 && p1[0] > p0[0] + 30 && Math.abs(p1[0] - p1[1]) <= 3 && Math.abs(p1[1] - p1[2]) <= 3, 'in the PDF the adjusted picture is lighter and grey, as on screen', JSON.stringify([p0, p1]));
  // clipped picture: inside the clip adjusted, outside still empty
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await typeCmd('IMAGECLIP');
  const c0 = await page.evaluate(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(), v = window.cadcraft.view, a = v.toScreen(0, 50); return { x: r.left + a.x + 1, y: r.top + a.y }; });   // the frame's left edge
  await page.mouse.click(c0.x, c0.y); await page.waitForTimeout(200);
  await typeCmd('R'); await typeCmd('0,0'); await typeCmd('50,100'); await page.waitForTimeout(300);
  await sel(); await typeCmd('IAD'); await typeCmd('B'); await typeCmd('90'); await typeCmd('');
  const clipped = await look('12-clipped');
  const stripeGone = clipped[1][0] > 200 && clipped[1][1] > 200 || clipped[1][0] === clipped[1][2];
  ok(clipped[0][0] > base[0][0] + 30 && !(clipped[1][2] > 120 && clipped[1][0] < 120), 'a clipped picture, adjusted: the inside is lighter, the part outside the clip is not drawn', JSON.stringify(clipped));
  await typeCmd('IMAGECLIP'); await page.mouse.click(c0.x, c0.y); await page.waitForTimeout(200); await typeCmd('D'); await page.waitForTimeout(200);
  // transparent pictures: alpha stays as it was
  const rgbaPng = (() => { const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(W, 4); ih[8] = 8; ih[9] = 6; const r = Buffer.alloc((W * 4 + 1) * W); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const o = y * (W * 4 + 1) + 1 + x * 4; r[o] = 70; r[o + 1] = 30; r[o + 2] = 25; r[o + 3] = x < 32 ? 0 : 255; } return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(r)), chunk('IEND', Buffer.alloc(0))]).toString('base64'); })();
  await page.evaluate((b64) => { window.cadcraft.host.pickPictures = async () => [{ name: 'half.png', bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }]; }, rgbaPng);
  await typeCmd('IMAGEATTACH'); await typeCmd('200,0'); await typeCmd('100'); await typeCmd('0');
  const id2 = await page.evaluate(() => { let n = null; for (const e of window.cadcraft.doc.model.values()) if (e.type === 'insert') n = e.id; return n; });
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set([i])), id2); await typeCmd('IAD'); await typeCmd('B'); await typeCmd('95'); await typeCmd('');
  await typeCmd('ZOOM'); await typeCmd('E'); await page.waitForTimeout(500);
  const trans = await page.evaluate(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(), v = window.cadcraft.view; const a = v.toScreen(215, 92), b = v.toScreen(285, 92); return [{ x: r.left + a.x, y: r.top + a.y }, { x: r.left + b.x, y: r.top + b.y }]; });
  await page.mouse.move(5, 5); await page.waitForTimeout(400);
  const tshot = (await page.screenshot()).toString('base64');
  const tpx = await page.evaluate(async ([s, pts]) => { const img = new Image(); img.src = 'data:image/png;base64,' + s; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return pts.map((q) => Array.from(x.getImageData(Math.round(q.x), Math.round(q.y), 1, 1).data.slice(0, 3))); }, [tshot, trans]);
  ok(tpx[1][0] > 150 && tpx[0][0] > 225 && tpx[0][2] > 225, 'a picture with see-through parts, adjusted: the solid half is lighter, the see-through half shows the paper', JSON.stringify(tpx));
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e).toString().split('\n').slice(0, 3).join(' | ')); }
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
if (problems.length) console.log('page problems:\n  ' + problems.slice(0, 6).join('\n  '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
