#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser-mask.mjs — MW.42 in the real /lab/cadcraft page: a black square picture (IMAGEATTACH) on layer PHOTO, a circle and a
 * rectangle on layer MASK; Laser panel: PHOTO = Image, Mask = MASK Inside / Outside / Soft edge, an open shape (warning), the mask layer
 * not cut while Not sent, kept in the drawing file (DXF round trip) and undo. PartCraft has no picture layers: not covered here.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-laser-mask.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { run, burns, len } from '../laser/ref-grbl.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2), si = args.indexOf('--shots'), SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
// a 64 × 64 solid black square
const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = ~0; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (~r) >>> 0; };
const chunk = (ty, d) => { const b = Buffer.concat([Buffer.from(ty), d]), o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };
const W = 64, H = 64, ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 0;
const raw = Buffer.alloc((W + 1) * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) raw[y * (W + 1) + 1 + x] = 0;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const page = await ctx.newPage(); page.setDefaultTimeout(20000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const T = (ms) => page.waitForTimeout(ms);
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await page.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, 'serial', { get: () => undefined, configurable: true }); } catch { /* none */ } });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await T(600);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  for (const t of ['No thanks', 'Skip', 'Close']) { const b = page.locator('button:has-text("' + t + '")').first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  await page.evaluate((b64) => { window.cadcraft.host.pickPictures = async () => [{ name: 'sq.png', bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }]; }, png);
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await T(200); };
  await page.evaluate(() => window.cadcraft.doc.addLayer({ name: 'PHOTO', color: 3 }));
  await typeCmd('IMAGEATTACH'); await typeCmd('0,0'); await typeCmd('40'); await typeCmd('0');
  await typeCmd('ZOOM'); await typeCmd('E'); await T(500);
  const placed = await page.evaluate(() => { const d = window.cadcraft.doc; let n = 0; for (const e of d.model.values()) if (e.type === 'insert') { n++; d.change('layer', () => { e.layer = 'PHOTO'; }); } return n; });
  ok(placed === 1, 'IMAGEATTACH placed one square picture, moved to its own layer PHOTO');

  await page.evaluate(() => { const d = window.cadcraft.doc; d.addLayer({ name: 'MASK', color: 1 }); d.change('mask shapes', () => {
    d.add({ type: 'circle', layer: 'MASK', cx: 14, cy: 20, r: 10 });
    d.add({ type: 'poly', layer: 'MASK', closed: true, pts: [{ x: 30, y: 4 }, { x: 38, y: 4 }, { x: 38, y: 12 }, { x: 30, y: 12 }] }); }); });
  await page.locator('[data-tb-key="View"] details.cc-menu > summary').click();
  await page.locator('[data-tb-key="View"] [data-cmd="LASER"]').click();
  await page.waitForSelector('[data-laser-panel]:not([hidden])');
  const P = '[data-laser-panel] ', L = P + '[data-lp-layer="PHOTO"]';
  await page.selectOption(L + ' select[data-lp="mode"]', 'image'); await T(300);
  await page.waitForFunction(() => !document.querySelector('[data-laser-skipped="picture-loading"]'), null, { timeout: 20000 });
  ok(await page.locator(P + '[data-lp-mask="PHOTO"]').count() === 1, 'Image layer shows the Mask row');
  const opts = await page.$$eval(P + '[data-lp-mask="PHOTO"] select[data-lp="mask"] option', (o) => o.map((x) => x.value));
  ok(opts[0] === '' && opts.includes('MASK'), 'Mask list: None first, then MASK', opts.join());
  const gcode = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-lp-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
  const total = (g) => { const r = run(g.split('\n')); return { r, n: burns(r).length, len: burns(r).reduce((a, s) => a + len(s), 0) }; };
  const plain = total(await gcode());
  ok(plain.r.errors.length === 0 && plain.len > 1000, 'unmasked: burns the whole square (' + plain.len.toFixed(0) + ' mm of burn)', plain.r.errors.join());
  const inkNow = () => page.evaluate(() => { const c = document.querySelector('[data-laser-panel] [data-lp-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 4; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 60) n++; return n; });
  const inkPlain = await inkNow();
  const statsPlain = await page.locator('[data-lp-stats]').textContent();
  const M = P + '[data-lp-mask="PHOTO"] ';
  await page.selectOption(M + 'select[data-lp="mask"]', 'MASK'); await T(600);
  const inside = total(await gcode());
  const area = 2 * Math.PI * 100 / 2 * 0 + Math.PI * 100 + 64;      // circle r 10 + 8 x 8 rectangle = 378 of 1600 mm2
  console.log('    burn mm: plain ' + plain.len.toFixed(0) + ', inside ' + inside.len.toFixed(0) + ' (area share ' + (area / 1600).toFixed(3) + ')');
  ok(inside.len < plain.len * 0.4 && inside.len > plain.len * 0.12, 'Inside: the burnt length falls to about the shapes\' share of the square', (inside.len / plain.len).toFixed(3));
  const bx = burns(inside.r).flatMap((s) => [s.from, s.to]);
  const inShape = (p) => Math.hypot(p[0] - 14, p[1] - 20) <= 10.3 || (p[0] >= 29.7 && p[0] <= 38.3 && p[1] >= 3.7 && p[1] <= 12.3);
  const offs = bx.filter((p) => !inShape(p)).length;
  ok(bx.length > 0 && offs === 0, 'Inside: every burn point lies inside the circle or the rectangle', 'outside points ' + offs);
  const inkIn = await inkNow(), statsIn = await page.locator('[data-lp-stats]').textContent();
  ok(inkIn < inkPlain, 'Inside: the preview shows less burn than the unmasked picture', inkPlain + ' -> ' + inkIn);
  ok(statsIn !== statsPlain, 'Inside: the estimate changed', statsPlain.replace(/\s+/g, ' ').slice(0, 80) + ' => ' + statsIn.replace(/\s+/g, ' ').slice(0, 80));
  ok(await page.locator(P + '[data-lp-layer="MASK"] select[data-lp="mode"]').inputValue() === 'off', 'the mask layer stays Not sent');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mask-inside.png') });
  await page.selectOption(M + 'select[data-lp="mask-side"]', 'outside'); await T(600);
  const outside = total(await gcode());
  console.log('    outside burn mm ' + outside.len.toFixed(0));
  ok(Math.abs(outside.len + inside.len - plain.len) < plain.len * 0.06 && outside.len > plain.len * 0.6, 'Outside: the opposite (inside + outside is about the whole)', (outside.len + inside.len).toFixed(0) + ' vs ' + plain.len.toFixed(0));
  ok(burns(outside.r).flatMap((s) => [s.from, s.to]).filter((p) => Math.hypot(p[0] - 14, p[1] - 20) < 9.5).length === 0, 'Outside: no burn well inside the circle');
  await page.selectOption(M + 'select[data-lp="mask-side"]', 'inside'); await T(300);
  await page.fill(M + '[data-lp="mask-feather"]', '2'); await page.keyboard.press('Tab'); await T(700);
  const soft = total(await gcode());
  console.log('    soft edge burn mm ' + soft.len.toFixed(0) + ', rows ' + soft.n + ' (hard ' + inside.n + ')');
  const pw = (r) => new Set(burns(r).map((s) => s.s)).size;
  ok(soft.len < inside.len && (soft.n !== inside.n || pw(soft.r) > pw(inside.r)), 'Soft edge 2 mm: thinner burn near the edge (shorter burn, more power values or more segments)', `len ${soft.len.toFixed(0)}<${inside.len.toFixed(0)}; segs ${soft.n}/${inside.n}; powers ${pw(soft.r)}/${pw(inside.r)}`);
  // kept in the drawing, DXF round trip
  const kept = await page.evaluate(async () => {
    const { writeDxf2000 } = await import('/assets/apps/cadcraft/dev/dxf2000.js'); const { readDxf } = await import('/assets/apps/cadcraft/dev/dxf.js');
    const out = readDxf(writeDxf2000(window.cadcraft.doc).text);
    return JSON.stringify((out.laser?.layers || []).find((l) => l.name === 'PHOTO')?.mask || null);
  });
  console.log('    file keeps: ' + kept);
  ok(/"layer":"MASK"/.test(kept) && /"side":"inside"/.test(kept) && /"feather":2/.test(kept), 'saved drawing file (DXF 2000) and read back: the mask setting is in it');
  // open shape: warning; missing layer
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('open', () => d.add({ type: 'poly', layer: 'MASK', closed: false, pts: [{ x: 0, y: 30 }, { x: 10, y: 38 }, { x: 20, y: 30 }] })); }); await T(700);
  const wopen = await page.locator(P + '[data-lp-warn="mask-open"]').textContent().catch(() => '');
  ok(/1 open shape/.test(wopen), 'an open polyline on MASK: warning naming the count', wopen);
  await page.selectOption(M + 'select[data-lp="mask"]', ''); await T(500);
  const none = total(await gcode());
  ok(Math.abs(none.len - plain.len) < 1 && await page.locator(P + '[data-lp-warn="mask-open"]').count() === 0, 'Mask None: the picture burns whole again, no warning');
  await page.selectOption(M + 'select[data-lp="mask"]', 'MASK'); await T(500);
  // undo steps the mask setting back
  const maskSet = () => page.evaluate(() => JSON.stringify(window.cadcraft.doc.meta.laser?.layers?.find((l) => l.name === 'PHOTO')?.mask || null));
  const before = await maskSet();
  await page.evaluate(() => window.cadcraft.engine.text('UNDO')); await T(400);
  ok(before !== await maskSet(), 'Undo steps the mask setting back', before + ' -> ' + await maskSet());
  // mask layer cut as well
  await page.evaluate(() => window.cadcraft.engine.text('REDO')); await T(400);
  await page.selectOption(P + '[data-lp-layer="MASK"] select[data-lp="mode"]', 'cut'); await T(600);
  const gc = await gcode(); const cutRun = run(gc.split('\n'));
  ok(cutRun.errors.length === 0 && burns(cutRun).length > inside.n, 'MASK set to Cut: the shapes are cut as well', cutRun.errors.join());
} catch (e) { fail++; console.log('  FAIL exception — ' + (e.stack || e)); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {}); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
await browser.close();
console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
