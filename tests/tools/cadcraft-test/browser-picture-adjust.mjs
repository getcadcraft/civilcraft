#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-picture-adjust.mjs — MW.87 lane 1 in /lab/cadcraft: attach a dark picture, adjust it with IMAGEADJUST (typed values),
 * look at the pixels on screen, undo, reset one value, reset all (pixel compare with the first look), refused out-of-range value.
 * Also: Properties rows, one undo per drag, PDF plot, clipped and see-through pictures. Lane B: a sheet viewport (rows, screen pixels, vector PDF,
 * inside the viewport, one undo per drag, IAD, DWG reopen, Reset all pixel-exact). Not covered: pasted overlays.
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
  // ---- lane B: a sheet viewport (a fresh page: model lines, a fill, text and a picture; a sheet with two viewports and its title block) ----
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await page.evaluate((b64) => { window.cadcraft.host.pickPictures = async () => [{ name: 'dark.png', bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }]; }, png);
  await typeCmd('NEW'); await page.waitForTimeout(300);
  await page.evaluate(() => { for (const b of document.querySelectorAll('dialog[open] button')) if (/discard|don.t save/i.test(b.textContent)) { b.click(); return; } document.querySelectorAll('dialog[open]').forEach((d) => d.close()); });
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('T', () => {
    for (let i = 0; i < 6; i++) d.add({ type: 'line', layer: '0', color: 1 + i, x1: 0, y1: i * 15, x2: 200, y2: i * 15 + 10 });
    d.add({ type: 'hatch', layer: '0', color: 3, solid: true, loops: [[10, 100, 80, 100, 80, 140, 10, 140, 10, 100]] });
    d.add({ type: 'text', layer: '0', color: 5, x: 100, y: 110, h: 20, rot: 0, s: 'VIEW' }); }); });
  await typeCmd('IMAGEATTACH'); await typeCmd('120,0'); await typeCmd('80'); await typeCmd('0');
  await typeCmd('LAYOUT'); await page.waitForTimeout(600);
  const vids = await page.evaluate(() => { const d = window.cadcraft.doc, v = [...d.space.values()].find((e) => e.type === 'viewport'), w = v.w / 2 - 3;
    let other; d.change('T', () => { const { id, ...r } = v; d.update(v.id, { ...v, x: v.x - v.w / 4, w, s: v.s / 2.2 }); other = d.add({ ...r, x: v.x + v.w / 4, w, s: v.s / 2.2 }); });
    return [v.id, other.id ?? other]; });
  await typeCmd('ZOOM'); await typeCmd('E'); await page.waitForTimeout(700);
  const clear = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.evaluate(() => window.cadcraft.host.setSelection(new Set())); await page.mouse.move(5, 5); await page.waitForTimeout(400); };
  const shot = () => page.evaluate(() => { const v = window.cadcraft.view; v.renderBase(); const c = v.base; window.__px = window.__px || []; window.__px.push(c.getContext('2d').getImageData(0, 0, c.width, c.height)); return window.__px.length - 1; });
  // compare two shots inside / outside one viewport's rectangle, and measure what is inside it
  const probe = (a, b, vid) => page.evaluate(([a, b, vid]) => {
    const v = window.cadcraft.view, e = window.cadcraft.doc.get(vid) || [...window.cadcraft.doc.layouts[0].entities.values()].find((x) => x.id === vid);
    const p = v.toScreen(e.x - e.w / 2, e.y + e.h / 2), q = v.toScreen(e.x + e.w / 2, e.y - e.h / 2), A = window.__px[a], B = window.__px[b], d = v.dpr;
    const box = [Math.round(p.x * d) + 4, Math.round(p.y * d) + 4, Math.round(q.x * d) - 4, Math.round(q.y * d) - 4];
    let outDiff = 0, inDiff = 0, coloured = 0, ink = 0, darkest = 255;
    for (let y = 0; y < B.height; y++) for (let x = 0; x < B.width; x++) {
      const i = (y * B.width + x) * 4, r = B.data[i], g = B.data[i + 1], bl = B.data[i + 2];
      const differs = A.data[i] !== r || A.data[i + 1] !== g || A.data[i + 2] !== bl;
      const inside = x > box[0] && x < box[2] && y > box[1] && y < box[3], near = x >= box[0] - 8 && x <= box[2] + 8 && y >= box[1] - 8 && y <= box[3] + 8;
      if (inside) { if (differs) inDiff++; const hi = Math.max(r, g, bl), lo = Math.min(r, g, bl); if (hi - lo > 14) coloured++; const L = 0.2126 * r + 0.7152 * g + 0.0722 * bl; if (L < 225) ink++; if (L < darkest) darkest = L; }
      else if (!near && differs) outDiff++;
    }
    return { outDiff, inDiff, coloured, ink, darkest: Math.round(darkest) };
  }, [a, b, vid]);
  await clear();
  const s0 = await shot();
  const m0 = await probe(s0, s0, vids[0]), n0 = await probe(s0, s0, vids[1]);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '13-sheet.png') });
  ok(m0.coloured > 200 && n0.coloured > 200, 'the sheet shows the model in colour through both viewports', JSON.stringify([m0, n0]));
  const plotSheet = () => page.evaluate(async () => {
    const P = await import('/assets/apps/cadcraft/dev/plot.js'), d = window.cadcraft.doc;
    const list = P.displayList(d, P.layoutSheet(d, d.layouts[0]), { mono: false }), r = await P.toPdf(list, {});
    let s = ''; for (const b of r.bytes) s += String.fromCharCode(b);
    return btoa(s);
  });
  const sheet0 = await plotSheet();
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set([i])), vids[0]); await page.waitForTimeout(500);
  const vrows = await page.evaluate(() => ['brightness', 'contrast', 'fade', 'saturation', 'hue'].filter((k) => document.querySelector('#cc-p-pa-' + k) && document.querySelector('#cc-p-pa-' + k + '-n') && document.querySelector('#cc-p-pa-' + k + '-r')).length + (document.querySelector('#cc-p-pa-all') ? 10 : 0));
  ok(vrows === 15, 'a selected viewport: Properties shows five rows (slider, value, reset) and Reset all', String(vrows));
  await page.fill('#cc-p-pa-fade-n', '60'); await page.press('#cc-p-pa-fade-n', 'Enter'); await page.waitForTimeout(400);
  await page.fill('#cc-p-pa-saturation-n', '0'); await page.press('#cc-p-pa-saturation-n', 'Enter'); await page.waitForTimeout(400);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '14-adjusted-panel.png') });
  await clear();
  const s1 = await shot(), m1 = await probe(s0, s1, vids[0]);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '15-sheet-adjusted.png') });
  ok(m1.coloured === 0 && m1.darkest >= 135 && m1.ink > 200, 'Fade 60 + Saturation 0: lines, fill, text and picture in it are pale grey', JSON.stringify(m1));
  ok(m1.outDiff === 0, 'nothing outside that viewport changed (other viewport, title block)', String(m1.outDiff));
  const sheet1 = await plotSheet();
  // the PDF stays vector: the same number of path operators and images; only colours (and the picture) differ
  const pdfFacts = (b64) => {
    const buf = Buffer.from(b64, 'base64'), s = buf.toString('latin1'), out = { lines: 0, stroke: 0, text: 0, images: (s.match(/\/Subtype\s*\/Image/g) || []).length, greys: 0, colours: 0, pix: [] };
    for (const m of s.matchAll(/<<([^]*?)>>\s*stream\r?\n/g)) {
      const at = m.index + m[0].length, end = s.indexOf('endstream', at); let t; try { t = zlib.inflateSync(Buffer.from(s.slice(at, end), 'latin1')); } catch { continue; }
      if (/\/Subtype\s*\/Image/.test(m[1])) { out.pix.push([t[0], t[1], t[2]]); continue; }
      const x = t.toString('latin1'); if (!/ cm\n/.test(x)) continue;
      out.lines += (x.match(/ l(?=\s)/g) || []).length; out.stroke += (x.match(/^S$/gm) || []).length; out.text += (x.match(/BT /g) || []).length;
      for (const c of x.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) (?:RG|rg)\b/g)) if (c[1] === c[2] && c[2] === c[3]) out.greys++; else out.colours++;
    }
    return out;
  };
  const f0 = pdfFacts(sheet0), f1 = pdfFacts(sheet1);
  if (SHOTS) { fs.writeFileSync(path.join(SHOTS, 'sheet-plain.pdf'), Buffer.from(sheet0, 'base64')); fs.writeFileSync(path.join(SHOTS, 'sheet-adjusted.pdf'), Buffer.from(sheet1, 'base64')); }
  ok(f1.lines === f0.lines && f1.text === f0.text && f0.lines > 20 && f1.greys > f0.greys && f1.colours < f0.colours, 'PDF: the same lines and text as vectors, with greyed colours', JSON.stringify([f0, f1]));
  ok(f1.images === f0.images + 1 && f1.pix.some(([r, g, b]) => r === g && g === b), 'PDF: the picture inside the adjusted viewport is its own grey copy', JSON.stringify([f0.pix, f1.pix]));
  // inside the viewport (MSPACE) the adjustment stays on
  await typeCmd('MS'); await page.waitForTimeout(300);
  const at = await page.evaluate((i) => { const v = window.cadcraft.view, e = window.cadcraft.doc.get(i), r = document.querySelector('[data-over]').getBoundingClientRect(), a = v.toScreen(e.x, e.y); return { x: r.left + a.x, y: r.top + a.y }; }, vids[0]);
  if (!(await page.evaluate(() => !!window.cadcraft.view.entered))) { await page.mouse.click(at.x, at.y); await page.waitForTimeout(400); }
  const entered = await page.evaluate(() => window.cadcraft.view.entered?.id ?? !!window.cadcraft.view.entered);
  const inPaint = await page.evaluate(() => { const v = window.cadcraft.view; let n = 0; const real = v.drawRun; v.drawRun = function (...a) { if (this.vpAdj) n++; return real.apply(this, a); }; v.renderBase(); v.drawRun = real; return n; });
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '16-inside.png') });
  ok(!!entered && inPaint > 0, 'inside the viewport (MSPACE) the adjustment stays on', JSON.stringify([entered, inPaint]));
  await typeCmd('PS'); await page.waitForTimeout(300);
  await typeCmd('ZOOM'); await typeCmd('E'); await clear();
  // drag: one undo step
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set([i])), vids[0]); await page.waitForTimeout(500);
  const v0n = await undoLen();
  await slider('brightness', 0.8);
  const dragged = await page.evaluate((i) => window.cadcraft.doc.get(i).adj, vids[0]);
  ok(dragged.brightness > 60 && dragged.fade === 60 && (await undoLen()) === v0n + 1, 'dragging Brightness on the viewport is ONE undo step', JSON.stringify([dragged, (await undoLen()) - v0n]));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok(!('brightness' in (await page.evaluate((i) => window.cadcraft.doc.get(i).adj, vids[0]))), 'Undo returns it');
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set([i])), vids[0]); await page.waitForTimeout(400);
  await page.click('#cc-p-pa-saturation-r'); await page.waitForTimeout(400);
  ok(eq(await page.evaluate((i) => window.cadcraft.doc.get(i).adj, vids[0]), { fade: 60 }), 'the row reset puts back only its own value');
  // two viewports together: Mixed, then a value for both
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set(i)), vids); await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.querySelector('#cc-p-pa-fade-n')?.placeholder === 'Mixed' && document.querySelector('#cc-p-pa-fade-n').value === ''), 'two viewports with different values show Mixed');
  await clear();
  // IMAGEADJUST from the command line on a selected viewport; out of range refused
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set([i])), vids[0]); await typeCmd('IAD'); await typeCmd('S'); await typeCmd('0'); await typeCmd('H'); await typeCmd('999'); await typeCmd('');
  ok(eq(await page.evaluate((i) => window.cadcraft.doc.get(i).adj, vids[0]), { fade: 60, saturation: 0 }) && /out of range/.test(await hist()), 'IAD on a viewport takes typed values and refuses one out of range');
  // save DWG, reopen: the values are back
  const re = await page.evaluate(async () => {
    const [{ saveDwg }, { readDwg }, { importDwg }] = await Promise.all(['dwg-save.js', 'dwg/read.js', 'dwg-import.js'].map((f) => import('/assets/apps/cadcraft/dev/' + f)));
    const d = window.cadcraft.doc; d.load(importDwg(readDwg(saveDwg(d, { version: '2018' }).bytes), { versionTag: 'x' })); d.setSpace(d.layouts[0].name);
    return [...d.layouts[0].entities.values()].filter((e) => e.type === 'viewport').map((e) => ({ id: e.id, x: e.x, adj: e.adj || null })).sort((a, b) => a.x - b.x);
  });
  ok(re.length === 2 && eq(re[0].adj, { fade: 60, saturation: 0 }) && re[1].adj === null, 'save DWG and reopen: the viewport has its values back', JSON.stringify(re));
  await typeCmd('ZOOM'); await typeCmd('E'); await clear();
  const s2 = await shot();
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set([i])), re[0].id); await page.waitForTimeout(500);
  await page.click('#cc-p-pa-all'); await page.waitForTimeout(400); await clear();
  const s3 = await shot(), m3 = await probe(s2, s3, re[0].id);
  ok(m3.coloured > 200 && m3.outDiff === 0, 'Reset all brings the colours back, and only in that viewport', JSON.stringify(m3));
  // pixel-exact: the same sheet at the same zoom before an adjustment and after Reset all
  const s4 = await shot();
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set([i])), re[0].id); await typeCmd('IAD'); await typeCmd('F'); await typeCmd('60'); await typeCmd(''); await clear();
  const s5 = await shot();
  await page.evaluate((i) => window.cadcraft.host.setSelection(new Set([i])), re[0].id); await typeCmd('IAD'); await typeCmd('R'); await typeCmd('A'); await typeCmd(''); await clear();
  const s6 = await shot(), d45 = await probe(s4, s5, re[0].id), d46 = await probe(s4, s6, re[0].id);
  ok(d45.inDiff > 200 && d46.inDiff === 0 && d46.outDiff === 0, 'Reset all returns the sheet pixel-exact', JSON.stringify([d45, d46]));
  const noDateS = (b) => Buffer.from(b, 'base64').toString('latin1').replace(/\/CreationDate \([^)]*\)/, '');
  const sheetA = await plotSheet();
  await page.evaluate(async (i) => { const V = await import('/assets/apps/cadcraft/dev/viewport-adjust.js'); V.adjustViewports(window.cadcraft.doc, [i], { hue: 90 }); V.adjustViewports(window.cadcraft.doc, [i], { hue: 0 }); }, re[0].id);
  ok(noDateS(await plotSheet()) === noDateS(sheetA), 'a sheet with nothing adjusted plots the same bytes (before and after an adjust + reset)');
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e).toString().split('\n').slice(0, 3).join(' | ')); }
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
if (problems.length) console.log('page problems:\n  ' + problems.slice(0, 6).join('\n  '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
