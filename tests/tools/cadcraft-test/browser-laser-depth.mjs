#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser-depth.mjs — MW.50 in the real /lab/cadcraft page: a white-to-black ramp picture placed with IMAGEATTACH on its own
 * layer, the Laser panel (View › More › Laser…), layer mode Image, Depth passes 4: preview step list, four "; depth step k of 4"
 * blocks and their nesting, Light is deep, power 20 to 60, pause 10, Depth Off = the G-code of a plain picture, the settings kept
 * in the drawing file (DXF round trip) and undo. PartCraft has no picture layers: not covered here.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-laser-depth.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { run, burns } from '../laser/ref-grbl.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2), si = args.indexOf('--shots'), SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
// a 256 × 16 ramp: white at the left, black at the right
const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = ~0; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (~r) >>> 0; };
const chunk = (ty, d) => { const b = Buffer.concat([Buffer.from(ty), d]), o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };
const W = 256, H = 16, ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 0;
const raw = Buffer.alloc((W + 1) * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) raw[y * (W + 1) + 1 + x] = 255 - x;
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
  await page.evaluate((b64) => { window.cadcraft.host.pickPictures = async () => [{ name: 'ramp.png', bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }]; }, png);
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await T(200); };
  await page.evaluate(() => window.cadcraft.doc.addLayer({ name: 'PHOTO', color: 3 }));
  await typeCmd('IMAGEATTACH'); await typeCmd('0,0'); await typeCmd('100'); await typeCmd('0');
  await typeCmd('ZOOM'); await typeCmd('E'); await T(500);
  const placed = await page.evaluate(() => { const d = window.cadcraft.doc; let n = 0; for (const e of d.model.values()) if (e.type === 'insert') { n++; d.change('layer', () => { e.layer = 'PHOTO'; }); } return n; });
  ok(placed === 1, 'IMAGEATTACH placed one ramp picture, moved to its own layer PHOTO');

  console.log('\n== the panel');
  await page.locator('[data-tb-key="View"] details.cc-menu > summary').click();
  await page.locator('[data-tb-key="View"] [data-cmd="LASER"]').click();
  await page.waitForSelector('[data-laser-panel]:not([hidden])');
  const L = '[data-laser-panel] [data-lp-layer="PHOTO"]';
  await page.waitForSelector(L);
  await page.selectOption(L + ' select[data-lp="mode"]', 'image'); await T(300);
  // the panel says a picture is loading until it is read: wait for that state to go
  await page.waitForFunction(() => !document.querySelector('[data-laser-skipped="picture-loading"]'), null, { timeout: 20000 });
  ok(await page.locator('[data-laser-panel] [data-laser-skipped="picture-loading"]').count() === 0, 'the picture is read (no "loading" line left)');
  const dRow = '[data-laser-panel] [data-lp-depth="PHOTO"]';
  ok(await page.isVisible(dRow + ' [data-lp="depth-steps"]') && !(await page.isVisible('[data-laser-panel] [data-lp="depth-view"]')), 'Image layer shows Depth passes (off); no step list yet');
  const gcode = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-lp-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
  const plain = await gcode();
  const pr = run(plain.split('\n'));
  ok(pr.errors.length === 0 && burns(pr).length > 0, 'plain picture: G-code reads clean and burns', pr.errors.join());
  const fillIn = async (k, v) => { await page.fill(dRow + ` [data-lp="${k}"]`, String(v)); await page.keyboard.press('Tab'); await T(400); };
  await fillIn('depth-steps', 4);
  ok(await page.isVisible('[data-laser-panel] [data-lp="depth-view"]') && (await page.$$('[data-laser-panel] [data-lp="depth-view"] option')).length === 5, 'Depth passes 4: Dark/Light, powers, pause and a preview list (All, 1…4)');
  const g4 = await gcode();
  const heads = g4.split('\n').filter((x) => /^; depth step \d of 4$/.test(x));
  ok(heads.length === 4 && run(g4.split('\n')).errors.length === 0, 'G-code has four blocks "; depth step k of 4"', String(heads.length));
  const blocks = (data) => data.split(/^; depth step \d of 4$/m).slice(1).map((x) => burns(run(['G21', 'G90', 'G17', 'M4 S0', ...x.split('\n').filter((y) => y && !/^(M5|G0 X0 Y0)/.test(y))])));
  const xr = (b) => { const xs = b.flatMap((q) => [q.from[0], q.to[0]]); return [Math.min(...xs), Math.max(...xs)]; };
  const b1 = blocks(g4), ext = b1.map((b) => b.length ? xr(b) : null);
  console.log('    step x ranges: ' + JSON.stringify(ext.map((e) => e && e.map((v) => +v.toFixed(1)))));
  ok(ext.every((e) => e) && ext.every((e, k) => k === 0 || (e[0] >= ext[k - 1][0] - 0.01 && e[1] <= ext[k - 1][1] + 0.01 && e[1] - e[0] < ext[k - 1][1] - ext[k - 1][0])), 'block k+1 never burns where block k does not (nested, narrowing)');
  const wide = ext[0][1] - ext[0][0], narrow = ext[3][1] - ext[3][0];
  ok(wide > 70 && narrow < 30 && narrow > 15, `step 1 covers all but the white edge, step 4 about the darkest quarter (${wide.toFixed(1)} and ${narrow.toFixed(1)} mm of 100)`);
  const ink = () => page.evaluate(() => { const c = document.querySelector('[data-laser-panel] [data-lp-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 4; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 60) n++; return n; });
  const view = async (v) => { await page.selectOption('[data-laser-panel] [data-lp="depth-view"]', v); await T(500); return ink(); };
  const inkAll = await view('0'), ink1 = await view('1'), ink4 = await view('4');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'depth-step4.png') });
  ok(ink4 > 0 && ink4 < ink1 && ink1 <= inkAll, `preview: step 4 draws less than step 1, All the most (${ink4} < ${ink1} <= ${inkAll} px)`);
  await view('0');
  await fillIn('depth-p0', 20); await fillIn('depth-p1', 60);
  const gp = await gcode(), sv = blocks(gp).map((b) => b[0].s);
  ok(sv.join() === '200,333,467,600', 'power 20 to 60: S of the steps ' + sv.join(', '));
  await page.selectOption(dRow + ' [data-lp="depth-deep"]', 'light'); await T(400);
  const lb = blocks(await gcode());
  ok(xr(lb[3])[1] < 40 && xr(lb[0])[1] > 70 && xr(lb[0])[0] < 5, 'Light is deep: step 4 now sits at the white (left) edge, step 1 spans nearly all', JSON.stringify(lb.map(xr).map((e) => e.map((v) => +v.toFixed(1)))));
  await page.selectOption(dRow + ' [data-lp="depth-deep"]', 'dark'); await T(300);
  await fillIn('depth-pause', 10);
  const gz = await gcode(), rz = run(gz.split('\n'));
  ok(rz.dwells.filter((d) => d.sec === 10 && d.s === 0).length === 3 && rz.errors.length === 0, `Pause 10: three 10 s dwells with the laser off (${rz.dwells.length} dwells)`);
  const stats = await page.locator('[data-lp-stats]').textContent();
  console.log('    stats: ' + stats.replace(/\s+/g, ' ').slice(0, 160));
  ok(/\d/.test(stats), 'the time estimate shows');
  // save (DXF round trip of the drawing file) keeps the depth settings; undo
  const kept = await page.evaluate(async () => {
    const { writeDxf2000 } = await import('/assets/apps/cadcraft/dev/dxf2000.js'); const { readDxf } = await import('/assets/apps/cadcraft/dev/dxf.js');
    const out = readDxf(writeDxf2000(window.cadcraft.doc).text);
    return JSON.stringify((out.laser?.layers || []).find((l) => l.name === 'PHOTO')?.depth || null);
  });
  console.log('    file keeps: ' + kept);
  ok(/"steps":4/.test(kept) && /"pause":10/.test(kept) && /"power0":20/.test(kept) && /"power1":60/.test(kept), 'saved drawing file (DXF 2000) and read back: the depth settings are in it');
  const undoDepth = async () => page.evaluate(() => JSON.stringify(window.cadcraft.doc.meta.laser?.layers?.find((l) => l.name === 'PHOTO')?.depth || null));
  const before = await undoDepth();
  await page.evaluate(() => window.cadcraft.engine.text('UNDO')); await T(400);
  const after = await undoDepth();
  ok(before !== after, 'Undo steps the depth settings back', before + ' -> ' + after);
  await fillIn('depth-steps', 0);
  const off = await gcode();
  ok(off === plain || off.replace(/^;.*$/gm, '') === plain.replace(/^;.*$/gm, ''), 'Depth passes Off: the G-code is what the plain picture gave');
  ok(!/depth/.test(await page.evaluate(() => JSON.stringify(window.cadcraft.doc.meta.laser || {}))), 'and the drawing holds no depth key');
} catch (e) { fail++; console.log('  FAIL exception — ' + (e.stack || e)); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {}); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
await browser.close();
console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
