#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-carving.mjs — the Router carving add-on in /lab/cadcraft (0.9 SU.886; session carve-09). Run as root: a signed-in session is minted in-process by
 * tools/addons-test/admin.php and root's Playwright Chromium is used (the same set-up as browser-windows.mjs).
 *
 *   node tools/addons-test/browser-carving.mjs [--shots dir] [--tiles-only]     (shots default: tmp/shots/carving; --tiles-only runs just the Tiles steps, MW.97)
 *
 *   --depthmap-only runs just the Save depth map steps (MW.126).
 *
 * Bundled and off, switched on; shapes read from the drawing (closed, open, layers); V-carve with the panel: toolpaths, preview with dark pixels, the check;
 * Draw / Erase / undo as one step; the downloaded G-code read back with the engine's parser and checker (3 mm deep, spindle, end); Fanuc and an edited post;
 * engrave; relief from a picture made in the page; the commands CARVE and CARVEDRAW; a setting kept across a reload; no console errors.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(ROOT, 'tmp/shots/carving'));
fs.mkdirSync(SHOTS, { recursive: true });
const { parseGcode } = await import(path.join(ROOT, 'lib/carve/lib/post.js'));
const { zipRead } = await import(path.join(ROOT, 'lib/carve/lib/zip.js'));
const TILES_ONLY = args.includes('--tiles-only'), BC_ONLY = args.includes('--bitchange-only');   // MW.109: --bitchange-only runs just the bit-change steps   // MW.97: only the Tiles steps (the rest of the file takes minutes)
const { checkProgram } = await import(path.join(ROOT, 'lib/carve/lib/check.js'));
const { readPngGrey } = await import(path.join(ROOT, 'lib/carve/lib/png.js'));
const zlib = await import('node:zlib');
const DM_ONLY = args.includes('--depthmap-only'), MODEL_ONLY = args.includes('--model-only'), KEPT_ONLY = args.includes('--kept-only');   // MW.96: --kept-only runs just the kept-relief steps
const { pngGreyAsync } = await import(path.join(ROOT, 'lib/carve/lib/png.js'));   // MW.234: --model-only runs just the relief-from-a-model steps

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', cmd], { cwd: ROOT }).toString());

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const SESSION = admin('session');
const [cname, cvalue] = SESSION.cookie.split('=');
await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const typeCmd = async (s, wait = 200) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(wait); };
const history = () => page.$$eval('.cc-history li', (ls) => ls.map((l) => l.textContent));
const carveEnts = () => page.evaluate(() => window.cadcraft.doc.all().filter((e) => String(e.layer).startsWith('CARVE-')).length);
const readDownload = async (sel) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(sel)]); const f = path.join(SHOTS, dl.suggestedFilename()); await dl.saveAs(f); return { file: f, name: dl.suggestedFilename(), text: fs.readFileSync(f, 'utf8') }; };
const cv = (k) => `[data-cv="${k}"]`;
const openPanel = async () => { await page.waitForSelector('[data-cv-root]', { state: 'attached', timeout: 10000 }); if (!(await page.isVisible('[data-cv-root]'))) { await page.locator('.shell-addon-section-h', { hasText: 'Carving' }).first().click({ timeout: 5000 }).catch(() => {}); }  await page.waitForSelector('[data-cv-root]', { state: 'visible', timeout: 10000 }); };
const make = async () => { await page.click(cv('make')); await page.waitForSelector('[data-cv-result]', { timeout: 30000 }); };
const makeSlow = async () => { await page.click(cv('make')); await page.waitForSelector('[data-cv-result]', { timeout: 150000 }); };   // an inlay cuts two programs

// MW.97: Tiles. A 800 x 250 job on a 300 x 300 table: A1 A2 A3, one zip, every file inside the table, the pieces add up to the untiled job.
async function tilesSection() {
  console.log('== tiles');
  const addRects = (rects) => page.evaluate((rs) => { const d = window.cadcraft.doc; d.change('tiles test shapes', () => { for (const [x0, y0, x1, y1] of rs) d.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] }); }); }, rects);
  const clearAll = () => page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of [...d.model.values()]) d.remove(e.id); }); });
  const setNum = async (k, v) => { await page.fill(cv(k), String(v)); await page.keyboard.press('Tab'); };
  const tick = async (k, on) => { const el = page.locator(cv(k)); if ((await el.isChecked()) !== on) await el.click(); };
  const readZip = async () => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(cv('download-tiles'))]); const f = path.join(SHOTS, dl.suggestedFilename()); await dl.saveAs(f); return { name: dl.suggestedFilename(), files: zipRead(new Uint8Array(fs.readFileSync(f))) }; };
  const xyLen = (text) => { let L = 0, px = null, py = null; for (const m of parseGcode(text)) { if (m.g === 1 && px !== null && (m.x !== px || m.y !== py)) L += Math.hypot(m.x - px, m.y - py); px = m.x ?? px; py = m.y ?? py; } return L; };
  await clearAll();
  await page.waitForTimeout(200);
  await openPanel();
  await page.click('[data-cv-mode="vcarve"]');
  await setNum('maxDepth', 3); await setNum('bedW', 300); await setNum('bedH', 300);
  // step 7 first: two shapes at the ends, nothing in the middle tile
  await addRects([[0, 0, 60, 40], [740, 200, 800, 250]]);
  await page.hover('[data-cv-root]'); await page.click(cv('reread'));
  await tick('tiles', true); await setNum('tileMargin', 10); await setNum('tileOverlap', 0);
  await makeSlow();
  const cnt = await page.textContent('[data-cv-tiles-count]');
  const ids = await page.$$eval('[data-cv-tile]', (r) => r.map((x) => x.getAttribute('data-cv-tile')));
  ok(ids.join() === 'A1,A2,A3' && /2 tiles to cut/.test(cnt) && /1 with nothing to cut/.test(cnt), 'step 7: A2 has nothing in it: left out, counted in the list', cnt);
  ok(/Nothing to cut/.test(await page.textContent('[data-cv-tile="A2"]')), 'and its row says so');
  const z7 = await readZip();
  const txt7 = new TextDecoder().decode(z7.files.find((f) => f.name === 'tiles.txt').bytes);
  ok(z7.files.length === 3 && !z7.files.some((f) => /-A2\./.test(f.name)) && /A2: nothing to cut/.test(txt7), 'the zip holds 2 G-code files and tiles.txt, which counts the empty tile', z7.files.map((f) => f.name).join());
  await clearAll(); await page.waitForTimeout(200);
  // the main job: three shapes over 800 x 250, one crossing the A1/A2 line
  await addRects([[0, 0, 60, 40], [250, 100, 330, 140], [700, 200, 800, 250]]);
  await page.hover('[data-cv-root]'); await page.click(cv('reread'));
  await tick('tiles', false);
  await makeSlow();
  const hint = await page.textContent('[data-cv-check]'), hintTxt = await page.textContent('[data-cv-tiles-hint]').catch(() => '');
  ok(/outside the table/.test(hint) && /Tiles/.test(hintTxt), 'step 1: tiles off: the check says outside the table and names Tiles', hint + ' | ' + hintTxt);
  const whole = await readDownload(cv('download'));
  await tick('tiles', true);
  await makeSlow();
  const ids2 = await page.$$eval('[data-cv-tile]', (r) => r.map((x) => x.getAttribute('data-cv-tile')));
  ok(ids2.join() === 'A1,A2,A3', 'step 2: tiles on, margin 10, overlap 0: the list shows A1, A2, A3', ids2.join());
  const red = await page.evaluate(() => { const c = document.querySelector('[data-cv-preview]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90 && d[i + 2] < 90) n++; return n; });
  ok(red > 100, 'the preview draws the tile frames (red) and names', String(red));
  await shot('carving-tiles-list');
  await page.click('[data-cv-tile-show="A2"]');
  ok((await page.getAttribute('[data-cv-tile-show="A2"]', 'aria-pressed')) === 'true' && !!(await page.$('[data-cv-preview]')), 'a click shows one tile alone');
  await page.click(cv('tiles-all'));
  const z = await readZip();
  const names = z.files.map((f) => f.name).sort();
  ok(z.files.length === 4 && names.includes('tiles.txt') && ['A1', 'A2', 'A3'].every((i) => names.includes('carving-' + i + '.gcode')), 'step 3: Download all: one zip with three G-code files and tiles.txt', names.join());
  const txt = new TextDecoder().decode(z.files.find((f) => f.name === 'tiles.txt').bytes);
  const G = {};
  let inside = true, clean = true;
  for (const f of z.files) { if (f.name === 'tiles.txt') continue; const t = new TextDecoder().decode(f.bytes); G[f.name.match(/-(A\d)\./)[1]] = t; for (const m of parseGcode(t)) if ((m.x !== null && (m.x < -1e-6 || m.x > 300 + 1e-6)) || (m.y !== null && (m.y < -1e-6 || m.y > 300 + 1e-6))) inside = false; if (!checkProgram(t, { bed: { x0: 0, y0: 0, x1: 300, y1: 300 } }).ok) clean = false; }
  ok(inside && clean, 'every X and Y of every file lies from 0 to the table size, and the check of each file has no "outside the table"');
  // step 4: put them back together by each tile's zero
  const zero = {}; for (const m of txt.matchAll(/^(A\d): \S+\s+zero X (-?[\d.]+) Y (-?[\d.]+)/gm)) zero[m[1]] = [Number(m[2]), Number(m[3])];
  const lw = xyLen(whole.text), lt = Object.values(G).reduce((n, t) => n + xyLen(t), 0);
  console.log('       untiled ' + lw.toFixed(3) + ' mm, tiles ' + lt.toFixed(3) + ' mm');
  ok(Object.keys(zero).length === 3 && Math.abs(lt - lw) / lw < 0.001, 'step 4: the cut lines of the three files add up to the untiled job within 0.1 %', 'untiled ' + lw.toFixed(2) + ' mm, tiles ' + lt.toFixed(2) + ' mm');
  const wm = parseGcode(whole.text).filter((m) => m.g === 1 && m.x !== null), wx0 = Math.min(...wm.map((m) => m.x)), wx1 = Math.max(...wm.map((m) => m.x));
  const jx = Object.entries(G).flatMap(([id, t]) => parseGcode(t).filter((m) => m.g === 1 && m.x !== null).map((m) => m.x + zero[id][0] + wx0));
  ok(Math.abs(Math.min(...jx) - wx0) < 0.01 && Math.abs(Math.max(...jx) - wx1) < 0.01, 'and put back by their zeros they span the same X range as the untiled job', Math.min(...jx).toFixed(3) + '..' + Math.max(...jx).toFixed(3) + ' vs ' + wx0 + '..' + wx1);
  // step 5: the shape that crosses A1 | A2
  const a1 = parseGcode(G.A1), a1max = Math.max(...a1.filter((m) => m.g === 1 && m.x !== null).map((m) => m.x));
  const end = a1.findIndex((m, i) => m.g === 1 && Math.abs(m.x - a1max) < 1e-6 && a1[i + 1] && a1[i + 1].g === 0 && a1[i + 1].z > 0);
  ok(Math.abs(a1max - 290) < 0.01 && end >= 0, 'step 5: in A1 a path ends at the edge (X ' + a1max + ') and the cutter lifts');
  const a2 = parseGcode(G.A2), i2 = a2.findIndex((m, i) => i > 0 && m.g === 1 && Math.abs(m.x - 10) < 1e-6 && a2[i - 1].g === 0 && m.z < 2);
  ok(i2 > 0 && a2[i2].f === 300, 'in A2 it starts at the edge (X 10) and goes down at the plunge feed (F' + (a2[i2] && a2[i2].f) + ')');
  // step 6: registration holes
  await tick('tileHoles', true); await setNum('tileHoleSpacing', 100);
  await makeSlow();
  const zh = await readZip();
  const tx = new TextDecoder().decode(zh.files.find((f) => f.name === 'tiles.txt').bytes);
  const zr = {}; for (const m of tx.matchAll(/^(A\d): \S+\s+zero X (-?[\d.]+) Y (-?[\d.]+)/gm)) zr[m[1]] = [Number(m[2]), Number(m[3])];
  const holes = (id, xline) => parseGcode(new TextDecoder().decode(zh.files.find((f) => f.name === 'carving-' + id + '.gcode').bytes)).filter((m) => m.g === 1 && m.z === -2 && Math.abs(m.x + zr[id][0] + wx0 - xline) < 0.01).map((m) => (m.x + zr[id][0] + wx0).toFixed(2) + ',' + (m.y + zr[id][1]).toFixed(2));
  const h1 = [...new Set(holes('A1', zr.A2[0] + wx0 + 10))].sort(), h2 = [...new Set(holes('A2', zr.A2[0] + wx0 + 10))].sort();
  ok(h1.length >= 2 && h1.join(';') === h2.join(';'), 'step 6: registration holes, spacing 100: A1 and A2 hold the same points on their shared line', h1.join(' ') + ' | ' + h2.join(' '));
  // the commands
  await typeCmd('CARVE', 3000);
  ok((await history()).some((l) => /tiles to cut/.test(l)), 'the command CARVE reports the tile count');
  await tick('tileHoles', false); await tick('tiles', false);
  await clearAll(); await page.waitForTimeout(200);
}

// MW.109: bit change. A V-carve with a clearing pass (two bits): park, pause, touch plate, the dialects, inches, hand-edited lines, kept after a reload.
async function bitChangeSection() {
  console.log('== bit change');
  const clearAll = () => page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of [...d.model.values()]) d.remove(e.id); }); });
  const setNum = async (k, v) => { await page.fill(cv(k), String(v)); await page.keyboard.press('Tab'); await page.waitForTimeout(80); };
  const tick = async (k, on) => { const el = page.locator(cv(k)); if ((await el.isChecked()) !== on) await el.click(); await page.waitForTimeout(80); };
  await clearAll();
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('bc shapes', () => { d.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 }] }); }); });
  await page.waitForTimeout(200);
  await openPanel();
  await page.hover('[data-cv-root]');
  await page.click('[data-cv-mode="vcarve"]');
  await setNum('maxDepth', 3); await setNum('bedW', 0); await setNum('bedH', 0);
  await page.selectOption(cv('post'), 'grbl'); await page.selectOption(cv('unit'), 'mm');
  for (const k of ['bcPark', 'bcPause', 'bcProbe']) await tick(k, false);
  await make();
  const base = await readDownload(cv('download'));
  ok(!/G38|G10 /.test(base.text) && (base.text.match(/^M0 /gm) || []).length === 2 && !(await page.$('[data-cv-changes]')), 'step 1: all ticks off: the plain program (GRBL: its own two M0 lines, no probe), no summary line');
  await tick('bcPark', true); await tick('bcPause', true); await tick('bcPark', false); await tick('bcPause', false);
  await make();
  const again = await readDownload(cv('download'));
  ok(again.text === base.text, 'step 1: ticked and unticked again: the file is the same, byte for byte');
  // step 2: park + pause
  await tick('bcPark', true); await setNum('bcParkX', 0); await setNum('bcParkY', 0); await tick('bcPause', true);
  await make();
  const d2 = await readDownload(cv('download'));
  const L2 = d2.text.split('\n'), on = L2.map((l, i) => (/^M3 S/.test(l) ? i : -1)).filter((i) => i >= 0), ops = L2.map((l, i) => (/^\(Operation /.test(l) ? i : -1)).filter((i) => i >= 0);
  const blk = L2.slice(ops[1], on[1] + 1), at = (re, from = 0) => { for (let i = from; i < blk.length; i++) if (re.test(blk[i])) return i; return -1; };
  const a = at(/^M5$/), b = at(/^G0 Z10$/, a), c = at(/^(G0 )?X0 Y0$/, b), d = at(/^M0 \(Change to /, c);
  ok(a >= 0 && b > a && c > b && d > c && /^M3 S/.test(blk[blk.length - 1]), 'step 2: between the operations: spindle off, Z to safe, X0 Y0, a pause naming the bit, spindle on', blk.join(' | '));
  ok(L2.slice(0, on[0] + 1).join('\n') === base.text.split('\n').slice(0, on[0] + 1).join('\n'), 'step 2: nothing of the block before the first operation (the lines up to its spindle start are the plain program\'s)');
  const sum = await page.textContent('[data-cv-changes]');
  ok(/^1 bit change$/.test(sum), 'step 8 (part): the summary says "1 bit change"', sum);
  await shot('carving-bc-park');
  // step 3: touch plate
  await tick('bcProbe', true); await setNum('bcPlate', 19.05);
  await make();
  const d3 = await readDownload(cv('download'));
  ok(/^G91$/m.test(d3.text) && /^G38\.2 Z-25 F100$/m.test(d3.text) && /^G10 L20 P0 Z19\.05$/m.test(d3.text) && /M0 \(Take the touch plate away/.test(d3.text) && d3.text.indexOf('G38.2') < d3.text.indexOf('G10 L20') && d3.text.indexOf('G10 L20') < d3.text.indexOf('Take the touch plate'), 'step 3: probe down 25 at F100, Z-zero 19.05, lift, second pause');
  const chk = await page.getAttribute('[data-cv-check]', 'data-cv-check');
  ok(chk === 'ok' && checkProgram(d3.text).ok, 'step 3: the program check is clean (panel and engine)', chk + ' ' + JSON.stringify(checkProgram(d3.text).issues));
  await shot('carving-bc-probe');
  // step 4: not before the first bit off
  await tick('bcSkipFirst', false);
  await make();
  const d4 = await readDownload(cv('download'));
  ok((d4.text.match(/^G38\.2/gm) || []).length === 2, 'step 4: Not before the first bit off: the block is written before the first operation too', String((d4.text.match(/^G38\.2/gm) || []).length));
  await tick('bcSkipFirst', true);
  // step 5: other dialects
  await page.selectOption(cv('post'), 'linuxcnc'); await make();
  const lc = (await readDownload(cv('download'))).text;
  ok(/^T2 M6$/m.test(lc) && /^G38\.2 Z-25 F100$/m.test(lc), 'step 5: LinuxCNC: T2 M6 and its own probe lines');
  await page.selectOption(cv('post'), 'mach3'); await make();
  const m3 = (await readDownload(cv('download'))).text;
  ok(/^T2 M6$/m.test(m3) && /^G31 Z-25 F100$/m.test(m3) && /^G92 Z19\.05$/m.test(m3) && /^G92\.1$/m.test(m3), 'step 5: Mach3: T2 M6, G31, G92, and G92.1 at the end');
  await page.selectOption(cv('post'), 'fanuc');
  ok(await page.locator(cv('bcProbe')).isDisabled() && /write your own/.test(await page.textContent('[data-cv-bc-noprobe]')), 'step 5: Fanuc style: the touch-plate tick is disabled, with the sentence');
  // step 6: inches
  await page.selectOption(cv('post'), 'grbl'); await page.selectOption(cv('unit'), 'in'); await make();
  const inch = (await readDownload(cv('download'))).text;
  ok(/^G38\.2 Z-0\.984 F3\.94$/m.test(inch) && /^G10 L20 P0 Z0\.75$/m.test(inch), 'step 6: inches: distance 0.984, feed 3.94 (100 mm/min), plate 0.75', inch.split('\n').filter((l) => /G38|G10/.test(l)).join(' | '));
  await page.selectOption(cv('unit'), 'mm');
  // step 7: hand-edited touch-plate lines, then back to the built-in
  await page.locator('details summary', { hasText: 'Edit the post-processor' }).click();
  await page.fill('[data-cv-post="probe"]', 'G91\nG38.2 Z-{dist} F{pfeed} (MY PROBE)\nG90\nG10 L20 P0 Z{plate}');
  await page.evaluate(() => document.querySelector('[data-cv-post="probe"]').dispatchEvent(new Event('change', { bubbles: true })));
  await make();
  const mine = (await readDownload(cv('download'))).text;
  ok(/G38\.2 Z-25 F100 \(MY PROBE\)/.test(mine), 'step 7: your own touch-plate lines are in the file');
  await page.click(cv('post-reset')); await make();
  const back = (await readDownload(cv('download'))).text;
  ok(!/MY PROBE/.test(back) && /^G38\.2 Z-25 F100$/m.test(back), 'step 7: Back to the built-in restores ours');
  // step 8: the settings are kept
  await setNum('bcParkX', 12.5); await setNum('bcParkY', 7);
  await page.waitForTimeout(300);
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.ccAddons?.list().some((a) => a.id === 'carving' && a.state === 'active'), null, { timeout: 15000 });
  await openPanel();
  const kept = await page.evaluate(() => ['bcPark', 'bcPause', 'bcProbe'].map((k) => document.querySelector('[data-cv="' + k + '"]').checked).concat(['bcParkX', 'bcParkY', 'bcPlate'].map((k) => document.querySelector('[data-cv="' + k + '"]').value)));
  ok(kept.join() === 'true,true,true,12.5,7,19.05', 'step 8: closed and reopened: the three ticks, park X Y and the plate are kept', kept.join());
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('bc shapes', () => { d.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 }] }); }); });
  await page.hover('[data-cv-root]'); await make();
  ok(/^1 bit change$/.test(await page.textContent('[data-cv-changes]')), 'step 8: the summary says "1 bit change" after the reopen');
  await setNum('bcParkX', 0); await setNum('bcParkY', 0);
  for (const k of ['bcPark', 'bcPause', 'bcProbe']) await tick(k, false);
  await clearAll(); await page.waitForTimeout(200);
}

// MW.126: Save depth map. A 256 x 100 ramp picture: 16-bit, 8-bit, turned over, one mask per layer, and the toolpaths unchanged by saving.
async function depthMapSection() {
  console.log('== depth map');
  const setNum = async (k, v) => { await page.fill(cv(k), String(v)); await page.keyboard.press('Tab'); await page.waitForTimeout(80); };
  const tick = async (k, on) => { const el = page.locator(cv(k)); if ((await el.isChecked()) !== on) await el.click(); await page.waitForTimeout(80); };
  const save = async () => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(cv('depthmap'))]); const f = path.join(SHOTS, dl.suggestedFilename()); await dl.saveAs(f); return { name: dl.suggestedFilename(), bytes: new Uint8Array(fs.readFileSync(f)) }; };
  const readPng = (b) => readPngGrey(b, (z) => zlib.inflateSync(z));
  const inBrowser = (b) => page.evaluate(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; return { w: c.width, h: c.height, left: d[0], mid: d[128 * 4], right: d[(c.width - 1) * 4] }; }, Buffer.from(b).toString('base64'));
  await openPanel();
  await page.hover('[data-cv-root]');
  await page.click('[data-cv-mode="relief"]');
  ok(await page.locator(cv('depthmap')).isDisabled(), 'step 5: no picture loaded: Save depth map is disabled');
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 100;
    const x = c.getContext('2d'); for (let i = 0; i < 256; i++) { x.fillStyle = `rgb(${i},${i},${i})`; x.fillRect(i, 0, 1, 100); }
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const input = document.querySelector('[data-cv="image"]');
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'ramp.png', { type: 'image/png' })); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => /ramp\.png: 256 × 100/.test(document.querySelector('[data-cv-image]')?.textContent || ''), null, { timeout: 15000 });
  ok(!(await page.locator(cv('depthmap')).isDisabled()), 'with the picture loaded the button is on');
  await tick('relInvert', false);
  await setNum('relWidth', 128); await setNum('relDepth', 3);
  await page.selectOption(cv('mapKind'), '16');
  const line = await page.textContent('[data-cv-mapline]');
  ok(line === '256 × 100 pixels, 0.5 mm per pixel, depth 3 mm, white is the top', 'the line beside the choice states size, mm per pixel, depth', line);
  await setNum('relDepth', 4);
  const line4 = await page.textContent('[data-cv-mapline]');
  ok(/depth 4 mm/.test(line4), 'the line follows a new depth', line4);
  await setNum('relDepth', 3);
  const a = await save(), p16 = readPng(a.bytes), row = [...p16.samples.subarray(0, 256)];
  ok(a.name === 'carving-depth16.png' && p16.bits === 16 && p16.w === 256 && p16.h === 100, 'step 1: carving-depth16.png: greyscale, 16 bit, the size stated', [a.name, p16.bits, p16.w, p16.h].join());
  ok(row[0] === 0 && row[255] === 65535 && row.every((v, i) => !i || v > row[i - 1]), 'step 1: the ramp rises steadily from 0 to 65535', [row[0], row[1], row[128], row[255]].join());
  const shown16 = await inBrowser(a.bytes);
  ok(shown16.w === 256 && shown16.left === 0 && shown16.right === 255, 'the 16-bit file opens in the browser as a picture', JSON.stringify(shown16));
  await page.selectOption(cv('mapKind'), '8');
  const b = await save(), p8 = readPng(b.bytes), shown = await inBrowser(b.bytes);
  ok(b.name === 'carving-depth8.png' && p8.bits === 8 && p8.w === 256 && p8.h === 100 && p8.samples.subarray(0, 256).every((v, i) => v === i), 'step 2: carving-depth8.png: 8 bit, the same ramp 0 to 255', [b.name, p8.bits, p8.w, p8.h].join());
  ok(shown.w === 256 && shown.h === 100 && shown.left === 0 && shown.mid === 128 && shown.right === 255, 'step 2: an <img> in the page loads it', JSON.stringify(shown));
  await tick('relInvert', true);
  const c = await save(), pi = readPng(c.bytes);
  ok(pi.samples.length === p8.samples.length && pi.samples.every((v, i) => v === 255 - p8.samples[i]), 'step 3: Black is the top: the saved picture is the negative', [pi.samples[0], pi.samples[255]].join());
  await tick('relInvert', false);
  // the toolpaths are the same before and after a save
  await tick('relRough', true); await setNum('relStepdown', 1.5);
  await make();
  const before = (await readDownload(cv('download'))).text;
  await page.selectOption(cv('mapKind'), 'masks');
  await make();
  const d = await save(), files = zipRead(d.bytes);
  const names = files.map((f) => f.name);
  ok(d.name === 'carving-masks.zip' && names.join() === 'layer-01-z-1.50.png,layer-02-z-3.00.png,masks.txt', 'step 4: carving-masks.zip holds two PNGs and masks.txt', d.name + ' ' + names.join());
  const white = files.filter((f) => /\.png$/.test(f.name)).map((f) => { const p = readPng(f.bytes); return { w: p.w, h: p.h, bits: p.bits, n: p.samples.reduce((s, v) => s + (v === 255 ? 1 : 0), 0), pure: p.samples.every((v) => v === 0 || v === 255) }; });
  ok(white.length === 2 && white.every((m) => m.w === 256 && m.h === 100 && m.pure) && Math.abs(white[1].n / white[0].n - 0.5) < 0.01, 'step 4: black and white, and layer 2 has about half the white of layer 1', JSON.stringify(white));
  const txt = new TextDecoder().decode(files.find((f) => f.name === 'masks.txt').bytes);
  ok(/256 × 100 pixels, 0\.5 mm per pixel: 128 × 50 mm/.test(txt) && /Depth 3 mm, step down 1\.5 mm, 2 layers/.test(txt) && /layer-02-z-3\.00\.png: from Z -1\.50 down to Z -3\.00/.test(txt), 'masks.txt gives size, mm per pixel, depth, step down and a line per layer', txt.replace(/\n/g, ' / '));
  const after = (await readDownload(cv('download'))).text;
  ok(after === before && /^M3 S/m.test(after), 'step 6: the G-code is the same before and after saving the depth map');
  await tick('relRough', false);
  ok(!!(await page.$('[data-cv-depthmap] [data-cv="relStepdown"]')), 'Rough first off: the masks choice asks for the step down itself');
  await setNum('relStepdown', 1);
  const e = await save();
  ok(zipRead(e.bytes).length === 4, 'step down 1 on depth 3: three masks and masks.txt', zipRead(e.bytes).map((f) => f.name).join());
  await setNum('relDepth', 30); await setNum('relStepdown', 0.1);
  await page.click(cv('depthmap')); await page.waitForSelector('[data-cv-error]', { timeout: 10000 });
  ok(/300 layers/.test(await page.textContent('[data-cv-error]')), 'too many layers: said in words, nothing saved', await page.textContent('[data-cv-error]'));
  await setNum('relDepth', 3); await setNum('relStepdown', 1.5); await tick('relRough', true);
  await page.selectOption(cv('mapKind'), '16');
  await save();
  ok(!(await page.$('[data-cv-error]')), 'the error clears at the next save');
  await page.locator('[data-cv-depthmap]').scrollIntoViewIfNeeded();
  await shot('carving-depthmap');
}

// MW.234: a relief from a 3D model. A dome (radius 10) on a 30 x 30 plate 2 thick: open, turn, adjust, quality, carve, drop an OBJ, a 16-bit PNG back in.
function domeStl() {
  const N = 48, M = 24, R = 10, B = 2, P = (u, v) => { const th = (u * 2 * Math.PI) / N, ph = (v * Math.PI) / 2 / M; return [R * Math.cos(ph) * Math.cos(th), R * Math.cos(ph) * Math.sin(th), B + R * Math.sin(ph)]; };
  const tris = [];
  for (let u = 0; u < N; u++) for (let v = 0; v < M; v++) tris.push([P(u, v), P(u + 1, v), P(u + 1, v + 1)], [P(u, v), P(u + 1, v + 1), P(u, v + 1)]);
  const q = [[-15, -15], [15, -15], [15, 15], [-15, 15]], at = (i, z) => [...q[i], z];
  tris.push([at(0, B), at(1, B), at(2, B)], [at(0, B), at(2, B), at(3, B)], [at(0, 0), at(2, 0), at(1, 0)], [at(0, 0), at(3, 0), at(2, 0)]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tris.push([at(i, 0), at(j, 0), at(j, B)], [at(i, 0), at(j, B), at(i, B)]); }
  const buf = Buffer.alloc(84 + 50 * tris.length);
  buf.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => t.flat().forEach((v, k) => buf.writeFloatLE(v, 84 + 50 * i + 12 + 4 * k)));
  return buf;
}
async function modelSection() {
  console.log('== a relief from a 3D model (MW.234)');
  const setNum = async (k, v) => { await page.fill(cv(k), String(v)); await page.keyboard.press('Tab'); await page.waitForTimeout(150); };
  const idle = async () => { await page.waitForTimeout(250); await page.evaluate(() => new Promise((r) => setTimeout(r, 0))); };
  const map = () => page.evaluate(() => { const c = document.querySelector('[data-cv-map]'); if (!c) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const at = (x, y) => d[(Math.floor(y * (c.height - 1)) * c.width + Math.floor(x * (c.width - 1))) * 4]; return { w: c.width, h: c.height, mid: at(0.5, 0.5), rim: at(0.05, 0.05), ring: at(0.62, 0.5), topSide: at(0.1, 0.05) }; });
  const cut = () => page.evaluate(() => { const c = document.querySelector('[data-cv-preview]'); if (!c) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const at = (x, y) => d[(Math.floor(y * (c.height - 1)) * c.width + Math.floor(x * (c.width - 1))) * 4]; return { mid: at(0.5, 0.5), plate: at(0.12, 0.5) }; });
  const plan = () => page.evaluate(() => { const r = window.ccCarving.result; if (!r.plan) return null; const f = r.plan.ops.find((o) => o.id === 'finish'); return { passes: f.paths.length, minutes: r.program.stats.minutes, spacing: r.plan.stats.spacing, check: r.check.ok }; });
  const openShot = async (name) => { await page.locator('[data-cv-map]').scrollIntoViewIfNeeded().catch(() => {}); await shot(name); };
  await openPanel();
  await page.click('[data-cv-mode="relief"]');
  await page.selectOption(cv('relTool'), 'ball'); await page.selectOption(cv('post'), 'grbl'); await page.selectOption(cv('unit'), 'mm');
  await setNum('relDia', 3); await setNum('relWidth', 60); await setNum('relDepth', 6); await setNum('bedW', 0); await setNum('bedH', 0);
  ok(await page.isVisible(cv('openmodel')) && /Open a 3D model/.test(await page.textContent(cv('openmodel'))), 'the Relief step has "Open a 3D model…"');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), page.click(cv('openmodel'))]);
  await chooser.setFiles({ name: 'dome.stl', mimeType: 'model/stl', buffer: domeStl() });
  await page.waitForSelector('[data-cv-map]', { timeout: 15000 });
  let m = await map();
  ok(m.w === 800 && m.h === 800 && m.mid > 250 && m.rim < 60 && !!(await page.$('[data-cv-shade]')), 'step 1: the map shows a light round middle on a darker plate, with a shaded model beside it', JSON.stringify(m));
  ok(/dome\.stl: \d+ triangles/.test(await page.textContent('[data-cv-image]')) && /depth of 24 mm/.test(await page.textContent('[data-cv-proportion]')), 'the name, the triangle count and the depth in proportion (60 mm wide: 24 mm)', await page.textContent('[data-cv-proportion]'));
  await page.selectOption(cv('mapKind'), '16');
  const d16 = await readDownload(cv('depthmap'));
  const png = readPngGrey(new Uint8Array(fs.readFileSync(d16.file)), (z) => new Uint8Array(zlib.inflateSync(z)));
  const mid = png.samples[400 * png.w + 400], rim = png.samples[13 * png.w + 13];
  ok(png.bits === 16 && mid > rim && mid > 65000 && new Set(png.samples).size > 1000, 'step 1: Save depth map writes a 16-bit PNG, center ' + mid + ' above the rim ' + rim + ', ' + new Set(png.samples).size + ' levels');
  await openShot('mw234-1-top');
  // 2: Front
  await page.selectOption(cv('relView'), 'front'); await idle();
  let f = await map();
  ok(f.w === 800 && f.h === 320 && f.topSide === 0 && f.mid > 0, 'step 2: Front: the map is the side view (800 x 320, floor beside the dome)', JSON.stringify(f));
  await openShot('mw234-2-front');
  await page.selectOption(cv('relView'), 'top'); await idle();
  await setNum('relRx', -90); await idle();
  f = await map();
  ok(f.h === 320, 'a typed turn of -90 about X gives the same side view', JSON.stringify(f));
  await setNum('relRx', 0); await idle();
  // 4: quality
  await page.selectOption(cv('relQuality'), 'draft');
  await make();
  const draft = await plan();
  const stepVal = await page.inputValue(cv('relStep'));
  await page.selectOption(cv('relQuality'), 'normal'); await idle();
  const normal = await plan();
  await page.selectOption(cv('relQuality'), 'fine'); await idle();
  const fine = await plan();
  console.log('       draft ' + JSON.stringify(draft) + ' normal ' + JSON.stringify(normal) + ' fine ' + JSON.stringify(fine));
  ok(stepVal === '20' && draft.passes < normal.passes && normal.passes < fine.passes && draft.minutes < normal.minutes && normal.minutes < fine.minutes, 'step 4: Draft, Normal, Fine: more finishing passes and a longer estimate each time, without pressing Make again');
  ok([draft.spacing, normal.spacing, fine.spacing].map((v) => v.toFixed(3)).join() === '0.600,0.300,0.150', 'the spacing really cut is 20, 10 and 5 % of the 3 mm bit', [draft.spacing, normal.spacing, fine.spacing].join());
  ok(/about \d+ min/.test(await page.textContent('[data-cv-result]')) && (await page.inputValue(cv('relStep'))) === '5', 'the result shows the new time; Fine put 5 in Stepover');
  await setNum('relStep', 12); await idle();
  ok((await page.inputValue(cv('relQuality'))) === 'custom', 'step 4: a typed spacing shows Custom');
  await page.selectOption(cv('relQuality'), 'normal'); await idle();
  // 5: the program and the simulation
  await make();
  const s0 = await cut(), m0 = await map();
  ok((await page.getAttribute('[data-cv-check]', 'data-cv-check')) === 'ok', 'step 5: the program check passes', await page.textContent('[data-cv-check]'));
  ok(s0.mid > 235 && s0.plate < 110, 'step 5: the simulated carve shows the dome standing on the lowered plate', JSON.stringify(s0));
  const g = await readDownload(cv('download'));
  const ck = checkProgram(g.text, { maxDepth: 6.01 });
  ok(ck.ok && ck.stats.minZ < -4.9 && ck.stats.minZ >= -6.01, 'step 5: the downloaded G-code checks clean, deepest ' + ck.stats.minZ + ' mm', JSON.stringify(ck.issues.slice(0, 3)));
  await page.locator('[data-cv-preview]').scrollIntoViewIfNeeded(); await shot('mw234-5-carve');
  // 3: invert, then gamma
  await page.click(cv('relInvert')); await idle();
  const m1 = await map(), s1 = await cut();
  ok(m1.mid < 5 && m1.rim > 200 && s1.mid < s0.mid - 80 && s1.plate > s0.plate + 80, 'step 3: Invert: the map and the simulated carve turn over', JSON.stringify([m1, s1]));
  await setNum('relGamma', 2); await idle();
  const m2 = await map(), s2 = await cut();
  ok(m2.ring > m1.ring && !!s2 && (await page.isVisible(cv('adjust-reset'))), 'step 3: gamma 2 lifts the middle heights, in the map and the carve remade', JSON.stringify([m1.ring, m2.ring, s1, s2]));
  await page.click(cv('relInvert')); await idle();
  await setNum('relBlack', 80); await setNum('relWhite', 50); await idle();
  ok(/white point must be above/i.test(await page.textContent('[data-cv-root]')), 'a white point under the black point is said in words');
  await page.click(cv('adjust-reset')); await idle();
  await setNum('relSmooth', 1); await idle();
  const m3 = await map();
  ok(m3.w === 800 && m3.mid > 240, 'smoothing 1 mm: the map is still the dome', JSON.stringify(m3));
  await page.click(cv('adjust-reset')); await idle();
  ok((await map()).rim === m0.rim, 'Reset adjustments: the map as it was');
  // drop an OBJ on the panel, from another mode
  await page.click('[data-cv-mode="vcarve"]');
  const before = await page.evaluate(() => window.cadcraft.doc.all().length);
  await page.evaluate(() => {
    const obj = 'v 0 0 0\nv 20 0 0\nv 20 10 0\nv 0 10 0\nv 10 5 6\nf 1 2 5\nf 2 3 5\nf 3 4 5\nf 4 1 5\nf 1 4 3 2\n';
    const dt = new DataTransfer(); dt.items.add(new File([obj], 'pyramid.obj'));
    const el = document.querySelector('[data-cv-root]');
    for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await page.waitForFunction(() => /pyramid\.obj/.test(document.querySelector('[data-cv-image]')?.textContent || ''), null, { timeout: 15000 });
  ok((await page.getAttribute('[data-cv-mode="relief"]', 'aria-pressed')) === 'true' && (await map()).mid > 240 && (await page.evaluate(() => window.cadcraft.doc.all().length)) === before, 'an OBJ dropped on the panel opens as a relief (and is not imported into the drawing)');
  // the 16-bit PNG saved above, read back with its levels
  await page.setInputFiles(cv('image'), d16.file);
  await page.waitForFunction(() => /depth16\.png/.test(document.querySelector('[data-cv-image]')?.textContent || ''), null, { timeout: 15000 });
  const levels = await page.evaluate(() => new Set(window.ccCarving.result.image.data).size);
  ok(levels > 1000 && !(await page.$('[data-cv-turn]')), 'a 16-bit PNG picture keeps its levels (' + levels + '), and the model turns are gone');
  // a bad file
  await page.setInputFiles(cv('model'), { name: 'broken.stl', mimeType: 'model/stl', buffer: Buffer.from('not a model') });
  await page.waitForSelector('[data-cv-error]', { timeout: 10000 });
  ok(/could not be read as an STL or OBJ/.test(await page.textContent('[data-cv-error]')), 'a file that is not a model: said in words');
  // kept after a reload: the name and settings, not the model
  await page.setInputFiles(cv('model'), { name: 'dome.stl', mimeType: 'model/stl', buffer: domeStl() });
  await page.waitForSelector('[data-cv-shade]', { timeout: 15000 });
  await page.selectOption(cv('relView'), 'left'); await idle();
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.ccAddons?.list().some((a) => a.id === 'carving' && a.state === 'active'), null, { timeout: 15000 });
  await openPanel();
  ok(/Last model: dome\.stl/.test(await page.textContent('[data-cv-image]')), 'after a reload the panel names the last model and asks for it again', await page.textContent('[data-cv-image]'));
  await page.setInputFiles(cv('model'), { name: 'dome.stl', mimeType: 'model/stl', buffer: domeStl() });
  await page.waitForSelector('[data-cv-shade]', { timeout: 15000 });
  ok((await page.inputValue(cv('relView'))) === 'left', 'and the view is the one chosen before');
  await page.selectOption(cv('relView'), 'top'); await idle();
}

// MW.96: a relief kept in the drawing: settings with the lines, the picture on this computer
async function keptSection() {
  console.log('== a relief kept in the drawing (MW.96)');
  const setNum = async (k, v) => { await page.fill(cv(k), String(v)); await page.keyboard.press('Tab'); await page.waitForTimeout(250); };
  const idle = async () => { await page.waitForTimeout(350); };
  const pic = async (f) => { const W = 40, H = 30, a = new Uint8Array(W * H); for (let i = 0; i < a.length; i++) a[i] = f(i % W, Math.floor(i / W)); return Buffer.from(await pngGreyAsync(W, H, a, 8)); };
  const picA = await pic((x, y) => Math.round(255 * (0.5 + 0.5 * Math.sin(x / 5) * Math.cos(y / 4))));
  const picB = await pic((x, y) => (x * 6 + y * 3) & 255);
  const FA = { name: 'lion.png', mimeType: 'image/png', buffer: picA }, FB = { name: 'cat.png', mimeType: 'image/png', buffer: picB };
  const names = () => page.$$eval('[data-cv-relief]', (r) => r.map((x) => x.querySelector('td').textContent));
  const ids = () => page.$$eval('[data-cv-relief]', (r) => r.map((x) => x.getAttribute('data-cv-relief')));
  const kept = () => page.evaluate(() => window.ccCarving.host.kept().map((k) => ({ id: k.relief, name: k.name, n: k.n, depth: k.settings.relDepth, width: k.settings.relWidth, step: k.settings.relStep })));
  const total = () => page.evaluate(() => window.cadcraft.doc.all().filter((e) => String(e.layer).startsWith('CARVE-')).length);
  const edit = async (id) => { await page.click(`[data-cv-relief-edit="${id}"]`); await idle(); };
  const val = (k) => page.inputValue(cv(k));
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of [...d.model.values()]) d.remove(e.id); }); });
  await page.waitForTimeout(200);
  await openPanel();
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/:carving:pic/.test(k)) localStorage.removeItem(k); });
  await page.click('[data-cv-mode="relief"]');
  await page.selectOption(cv('relTool'), 'ball'); await page.selectOption(cv('post'), 'grbl'); await page.selectOption(cv('unit'), 'mm');
  await setNum('bedW', 0); await setNum('bedH', 0); await setNum('relDia', 3); await setNum('relStep', 25);
  ok(await page.isVisible('[data-cv-reliefs-none]'), 'before any relief: the list says there is none');
  // 1
  await page.setInputFiles(cv('image'), FA); await idle();
  await setNum('relWidth', 100); await setNum('relDepth', 3); await setNum('relX', 0); await setNum('relY', 0);
  await make(); await page.click(cv('draw')); await idle();
  ok((await names()).join() === 'lion', 'step 1: Draw: the list shows one relief, named after the picture', (await names()).join());
  const id1 = (await ids())[0];
  let k1 = (await kept())[0];
  ok(k1.n > 10 && (await total()) === k1.n, 'its lines are on the CARVE layers (' + k1.n + ')');
  ok(/100 mm wide, 3 mm deep/.test(await page.textContent('[data-cv-relief]')), 'the row says width and depth');
  const xdLines = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.xd).length);
  ok(xdLines === k1.n, 'every line of the relief carries the kept mark (' + xdLines + ')');
  // 2: other values, save the drawing as DXF, reload, open it again
  await setNum('relWidth', 70); await setNum('relDepth', 2); await setNum('relStep', 40);
  const dxf = await page.evaluate(async () => { const m = await import('/assets/apps/cadcraft/dev/dxf.js'); return m.writeDxf(window.cadcraft.doc).text; });
  const back = await page.evaluate(async (text) => { const m = await import('/assets/apps/cadcraft/dev/dxf.js'); const r = m.readDxf(text); const arr = [...(r.drawing?.entities || r.entities || [])]; return { all: arr.filter((e) => String(e.layer).startsWith('CARVE-')).length, withData: arr.filter((e) => String(e.layer).startsWith('CARVE-') && e.xd && Object.keys(e.xd).length).length }; }, dxf);
  ok(back.all === k1.n && back.withData === k1.n, 'step 6: the DXF text read back holds all ' + k1.n + ' lines with their kept data', JSON.stringify(back));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.ccAddons?.list().some((a) => a.id === 'carving' && a.state === 'active'), null, { timeout: 15000 });
  if (!(await total())) {
    fs.writeFileSync(path.join(SHOTS, 'kept-relief.dxf'), dxf);   // the browser's file picker is answered with that file: the drawing is opened the way Open does it
    await page.evaluate((text) => { window.showOpenFilePicker = async () => [{ kind: 'file', name: 'kept-relief.dxf', getFile: async () => new File([text], 'kept-relief.dxf', { type: 'application/dxf' }) }]; window.cadcraft.host.openFile(); }, dxf);
    await page.waitForFunction(() => window.cadcraft.doc.all().some((e) => String(e.layer).startsWith('CARVE-')), null, { timeout: 30000 });
  }
  await openPanel(); await page.click('[data-cv-mode="relief"]'); await idle();
  ok((await names()).join() === 'lion' && (await total()) === k1.n, 'step 2/6: after a reload and opening the DXF again the relief is listed', (await names()).join());
  const id1b = (await ids())[0];
  await edit(id1b);
  ok((await val('relWidth')) === '100' && (await val('relDepth')) === '3' && (await val('relStep')) === '25' && (await val('relTool')) === 'ball' && !(await page.$('[data-cv-pic-ask]')), 'Edit: width 100, depth 3, step 25 are back, and no picture is asked for', [await val('relWidth'), await val('relDepth'), await val('relStep')].join());
  ok(/lion/.test(await page.textContent('[data-cv-image]')) && /40 x 30|40/.test(await page.textContent('[data-cv-image]')) && !!(await page.$('[data-cv-editing]')), 'the picture is loaded from this computer and the panel says which relief is open', await page.textContent('[data-cv-image]'));
  await shot('carving-kept-edit');
  // 3: depth 5, Update, Undo
  await setNum('relDepth', 5);
  await page.click(cv('draw')); await idle();
  ok(/Update/.test(await page.textContent(cv('draw'))), 'the action button reads Update while a relief is open');
  let ks = await kept();
  ok(ks.length === 1 && ks[0].depth === 5 && ks[0].id === id1b && (await total()) === ks[0].n, 'step 3: Update: one relief, depth 5, its old lines replaced (' + (ks[0] && ks[0].n) + ' lines)');
  await page.evaluate(() => window.cadcraft.doc.undo()); await idle(); await page.hover('[data-cv-root]'); await page.click(cv('reread')); await idle();
  ks = await kept();
  ok(ks.length === 1 && ks[0].depth === 3 && (await total()) === k1.n, 'Undo once: the 3 mm lines are back with the 3 mm record', JSON.stringify(ks));
  await edit(id1b);
  ok((await val('relDepth')) === '3', 'and Edit shows depth 3');
  // 4: a second relief elsewhere
  await page.click(cv('new-relief')); await idle();
  ok(!(await page.$('[data-cv-editing]')), 'New relief leaves editing');
  await setNum('relX', 200); await setNum('relDepth', 4);
  await make(); await page.click(cv('draw')); await idle();
  ks = await kept();
  ok(ks.length === 2 && (await names()).join() === 'lion,lion 2', 'step 4: two reliefs in the list (a number is added to the name that is taken)', (await names()).join());
  const id2 = ks.find((k) => k.id !== id1b).id, n2 = ks.find((k) => k.id === id2).n, nFirst = ks.find((k) => k.id === id1b).n;
  await edit(id1b); await setNum('relDepth', 6); await page.click(cv('draw')); await idle();
  ks = await kept();
  ok(ks.length === 2 && ks.find((k) => k.id === id2).n === n2 && ks.find((k) => k.id === id2).depth === 4 && ks.find((k) => k.id === id1b).depth === 6, 'Update on the first leaves the second alone');
  await page.click(`[data-cv-relief-erase="${id1b}"]`); await idle();
  ks = await kept();
  ok(ks.length === 1 && ks[0].id === id2 && (await total()) === n2, 'Erase on the first removes only its own lines (' + nFirst + ')');
  await page.evaluate((id) => { const d = window.cadcraft.doc; const e = d.all().find((x) => String(x.layer) === 'CARVE-FINISH'); window.cadcraft.host.setSelection(new Set([e.id])); }, id2);
  await page.hover('[data-cv-root]'); await page.click(cv('reread')); await idle();
  await page.click(cv('new-relief')).catch(() => {});
  ok(await page.isEnabled(cv('edit-selected')), 'a selected line of a relief enables Edit relief');
  await page.click(cv('edit-selected')); await idle();
  ok((await page.getAttribute('[data-cv-editing]', 'data-cv-editing')) === id2 && (await val('relDepth')) === '4' && (await val('relX')) === '200', 'step 4/6: Edit relief on a selected line loads the second relief (depth 4, x 200)');
  // 5: the stored pictures gone
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/:carving:pic/.test(k)) localStorage.removeItem(k); });
  await edit(id2);
  const ask = await page.textContent('[data-cv-pic-ask]').catch(() => '');
  ok(/lion/.test(ask) && /40 x 30/.test(ask) && (await val('relDepth')) === '4', 'step 5: pictures cleared: the settings are back and the panel names the missing picture and asks for it', ask);
  await page.setInputFiles(cv('image'), FA); await idle();
  ok(!(await page.$('[data-cv-pic-warn]')) && !(await page.$('[data-cv-pic-ask]')), 'the same file: no warning');
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/:carving:pic/.test(k)) localStorage.removeItem(k); });
  await edit(id2);
  await page.setInputFiles(cv('image'), FB); await idle();
  const warn = await page.textContent('[data-cv-pic-warn]').catch(() => '');
  ok(/not the same picture/.test(warn), 'another picture: a plain warning', warn);
  await make(); await page.click(cv('draw')); await idle();
  ks = await kept();
  ok(ks.length === 1 && ks[0].id === id2, 'and Update with it works');
  // 7: V-carve in the same drawing; old lines with no record stay out of the list
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('old lines', () => { d.add({ type: 'poly', layer: 'CARVE-FINISH', closed: false, pts: [{ x: 0, y: -50 }, { x: 30, y: -50 }] }); d.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: 0, y: -100 }, { x: 40, y: -100 }, { x: 40, y: -70 }, { x: 0, y: -70 }] }); }); });
  const before = (await kept())[0].n, tAll = await total();
  ok((await names()).length === 1, 'a drawing with a CARVE line from before this build: list unchanged');
  await page.click('[data-cv-mode="vcarve"]'); await page.hover('[data-cv-root]'); await page.click(cv('reread')); await idle();
  await page.click('[data-cv-mode="vcarve"]');
  await page.click('[data-cv-mode="relief"]'); await page.click('[data-cv-mode="vcarve"]');
  await page.click(cv('src-all')); await make(); await page.click(cv('draw')); await idle();
  await page.click('[data-cv-mode="relief"]'); await idle();
  ks = await kept();
  ok(ks.length === 1 && ks[0].n === before && (await names()).length === 1, 'step 7: V-carve drawn: the relief stays with its ' + before + ' lines', JSON.stringify(ks));
  const vl = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.layer === 'CARVE-VCARVE').length);
  const oldGone = await page.evaluate(() => !window.cadcraft.doc.all().some((e) => e.layer === 'CARVE-FINISH' && !e.xd));
  ok(vl > 0 && oldGone, 'the V-carve lines are there and the old CARVE line was replaced as before', vl + ' ' + oldGone);
  await shot('carving-kept-end');
}

// MW.426: Texture. A 200 x 100 rectangle with a circle inside as an island: scallops, hammered with New seed and the first seed again, waves at 30 degrees, the G-code, kept with its seed.
async function textureSection() {
  console.log('== texture (MW.426)');
  const setNum = async (k, v) => { await page.fill(cv(k), String(v)); await page.keyboard.press('Tab'); await page.waitForTimeout(200); };
  const plan = () => page.evaluate(() => window.ccCarving.result.plan.ops[0].paths);
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of [...d.model.values()]) d.remove(e.id); }); });
  await page.waitForTimeout(200);
  await page.evaluate(() => { const d = window.cadcraft.doc, ring = Array.from({ length: 72 }, (_, k) => ({ x: 100 + 20 * Math.cos(k * Math.PI / 36), y: 50 + 20 * Math.sin(k * Math.PI / 36) })); d.change('texture shapes', () => { d.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }] }); d.add({ type: 'poly', layer: '0', closed: true, pts: ring }); }); });
  await openPanel();
  await page.click(cv('src-all')); await page.hover('[data-cv-root]'); await page.click(cv('reread'));
  await page.selectOption(cv('post'), 'grbl'); await page.selectOption(cv('unit'), 'mm'); await setNum('bedW', 0); await setNum('bedH', 0);
  await page.click('[data-cv-mode="texture"]');
  ok((await page.$$('[data-cv-pattern]')).length === 5 && (await page.$$('[data-cv-pattern] svg')).length === 5, 'the pattern picker has five patterns, each with a small drawing');
  await page.click('[data-cv-pattern="scallops"]');
  await page.selectOption(cv('txTool'), 'ball'); await setNum('txDia', 6); await setNum('txDepth', 1); await setNum('txSpacing', 8); await setNum('txIrr', 0);
  await make();
  const p1 = await plan();
  const bad = p1.flat().filter((q) => q[0] < 3 - 1e-3 || q[0] > 197 + 1e-3 || q[1] < 3 - 1e-3 || q[1] > 97 + 1e-3 || Math.hypot(q[0] - 100, q[1] - 50) < 23 - 1e-3).length;
  ok(p1.length > 100 && bad === 0, 'step 1: scallops, ball nose 6, depth 1, spacing 8: ' + p1.length + ' scoops, none in the circle, none within the bit radius of an outline', String(bad));
  const px = await page.evaluate(() => { const c = document.querySelector('[data-cv-preview]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const W = c.width, H = c.height, sc = (W - 1) / 206; let dark = 0, inCircle = 0; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { if (d[(j * W + i) * 4] < 200) { dark++; const x = i / sc - 3, y = (H - 1 - j) / sc - 3; if (Math.hypot(x - 100, y - 50) < 20) inCircle++; } } return { dark, inCircle }; });
  ok(px.dark > 500 && px.inCircle === 0, 'the preview shows rows of scoops over the rectangle and none in the circle', JSON.stringify(px));
  await shot('carving-texture-scallops');
  await page.click('[data-cv-pattern="hammered"]'); await setNum('txIrr', 60); await setNum('txSeed', 11);
  await make(); const h1 = JSON.stringify(await plan()), n1 = (await plan()).length;
  await page.click(cv('newseed')); await make(); const h2 = JSON.stringify(await plan());
  const seed2 = await page.inputValue(cv('txSeed'));
  await setNum('txSeed', 11); await make(); const h3 = JSON.stringify(await plan());
  ok(n1 > 30 && h1 !== h2 && seed2 !== '11' && h3 === h1, 'step 2: hammered 60 %: ' + n1 + ' dimples; New seed (' + seed2 + ') changes the scatter; typing seed 11 again brings the first scatter back exactly');
  await shot('carving-texture-hammered');
  await page.click('[data-cv-pattern="waves"]'); await setNum('txAngle', 30); await setNum('txIrr', 30); await make();
  const w = await plan();
  const long = w.filter((p) => p.length > 20), a = long.map((p) => { const f = p[0], l = p[p.length - 1]; return Math.atan2(l[1] - f[1], l[0] - f[0]) * 180 / Math.PI; });
  const zs = long[0].map((q) => -q[2]);
  ok(long.length > 5 && a.every((x) => Math.abs(x - 30) < 1.5 || Math.abs(Math.abs(x) - 150) < 1.5), 'step 3: waves at 30°: the lines run at that angle', a.slice(0, 4).map((x) => x.toFixed(1)).join());
  ok(Math.max(...zs) - Math.min(...zs) > 0.3, 'and the depth swells and fades along a line');
  await shot('carving-texture-waves');
  await page.click('[data-cv-pattern="scallops"]'); await setNum('txIrr', 60); await make();
  const gc = await readDownload(cv('download'));
  const chk = checkProgram(gc.text, { maxDepth: 1.01 }), minZ = Math.min(...parseGcode(gc.text).filter((m) => m.z !== null).map((m) => m.z));
  ok(chk.ok && Math.abs(minZ + 1) < 1e-6, 'step 4: Save G-code: the check passes and the deepest Z is -1 (the depth typed)', JSON.stringify(chk.issues.slice(0, 3)) + ' ' + minZ);
  ok(/min/i.test(await page.textContent('[data-cv-result]')) && (await page.isVisible('[data-cv-check="ok"]')), 'the time estimate and "check passed" are shown');
  await setNum('txSeed', 4242); await make(); await page.click(cv('draw')); await page.waitForTimeout(500);
  const kept = await page.evaluate(() => window.ccCarving.host.kept().filter((k) => k.settings.txPattern).map((k) => ({ p: k.settings.txPattern, seed: k.settings.txSeed })));
  ok(kept.length === 1 && kept[0].seed === 4242 && kept[0].p === 'scallops' && (await page.$$('[data-cv-relief]')).length === 1, 'step 5: the texture is drawn and kept with its pattern and seed', JSON.stringify(kept));
  await page.click('[data-cv-mode="relief"]'); await page.waitForTimeout(300);
  ok(await page.isVisible('[data-cv-reliefs-none]'), 'the relief list does not show the texture');
  await page.click('[data-cv-mode="texture"]'); await setNum('txSeed', 5); await page.click('[data-cv-relief-edit]'); await page.waitForTimeout(300);
  ok((await page.inputValue(cv('txSeed'))) === '4242' && (await page.getAttribute('[data-cv-pattern="scallops"]', 'aria-pressed')) === 'true', 'Edit brings the kept pattern and seed back (4242)');
  await page.click('[data-cv-mode="vcarve"]'); await make();
  ok(await page.isVisible('[data-cv-check]'), 'V-carve still makes a program');
}

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:cadcraft:carving:')) localStorage.removeItem(k); const k = 'cc-addons:cadcraft'; const s = JSON.parse(localStorage.getItem(k) || '{}'); if (s.on) delete s.on.carving; localStorage.setItem(k, JSON.stringify(s)); });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.host && !!window.ccAddons);
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'carving' && a.state !== 'loading'), null, { timeout: 15000 }).catch(() => {});
  let me = await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'carving'));
  ok(me && me.state === 'off' && me.source === 'bundled', 'Router carving is bundled and starts off', JSON.stringify(me && { state: me.state, reason: me.reason, detail: me.detail }));
  await page.evaluate(() => window.ccAddons.loader.setEnabled('carving', true));
  await page.waitForTimeout(600);
  me = await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'carving'));
  ok(me?.state === 'active', 'switched on: active', JSON.stringify(me && [me.state, me.reason, me.detail]));
  if (args.includes('--texture-only')) await textureSection();
  if (KEPT_ONLY) await keptSection();
  if (MODEL_ONLY) await modelSection();
  if (!args.includes('--texture-only') && !TILES_ONLY && !BC_ONLY && !MODEL_ONLY && !KEPT_ONLY) await depthMapSection();
  if (!args.includes('--texture-only') && !BC_ONLY && !DM_ONLY && !MODEL_ONLY && !KEPT_ONLY) await tilesSection();
  if (!args.includes('--texture-only') && !DM_ONLY && !MODEL_ONLY && !KEPT_ONLY) await bitChangeSection();
  if (!args.includes('--texture-only') && !TILES_ONLY && !BC_ONLY && !DM_ONLY && !MODEL_ONLY && !KEPT_ONLY) {

  // shapes in the drawing: a 60 × 30 rectangle with an oval-ish hole, a ring, and an open line on another layer
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    const circle = (cx, cy, r, n = 120) => Array.from({ length: n }, (_, k) => ({ x: cx + r * Math.cos((k * 2 * Math.PI) / n), y: cy + r * Math.sin((k * 2 * Math.PI) / n) }));
    d.change('test shapes', () => {
      d.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 30 }, { x: 0, y: 30 }] });
      d.add({ type: 'poly', layer: '0', closed: true, pts: circle(20, 15, 6) });
      d.add({ type: 'poly', layer: '0', closed: true, pts: circle(45, 15, 9) });
      if (!d.layers.has('LOGO')) d.addLayer({ name: 'LOGO', color: 3 });
      d.add({ type: 'poly', layer: 'LOGO', closed: false, pts: [{ x: 0, y: -10 }, { x: 30, y: -10 }, { x: 30, y: -20 }] });
    });
  });
  await page.evaluate(() => window.cadcraft.host.zoomExtents());
  await page.waitForTimeout(300);
  await openPanel();
  await page.hover('[data-cv-root]');
  await page.waitForFunction(() => /3 closed shapes/.test(document.querySelector('[data-cv-shapes]')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
  const shapesText = await page.textContent('[data-cv-shapes]');
  ok(/3 closed shapes, 1 open lines/.test(shapesText), 'Shapes: reads 3 closed shapes and 1 open line from the drawing', shapesText);
  ok((await page.$$('[data-cv="layers"] input')).length === 2, 'two layers are listed to choose from');
  ok(!(await page.$('[data-cv-result]')), 'nothing is made until you ask');

  // V-carve
  await page.fill(cv('maxDepth'), '3'); await page.keyboard.press('Tab');
  await make();
  const rows = await page.$$eval('[data-cv-result] tr', (trs) => trs.map((r) => r.textContent));
  ok(rows.some((r) => /Operations/.test(r) && /Flat mill 6 mm/.test(r) && /V-bit 60°/.test(r)), 'V-carve: a flat-mill clearing operation and a V-bit operation', rows.join(' | '));
  ok(rows.some((r) => /Flat floor/.test(r) && /flat at 3 mm/.test(r)), 'it says where the floor is flat', rows.join(' | '));
  const dark = await page.evaluate(() => { const c = document.querySelector('[data-cv-preview]'); if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) n++; return n; });
  ok(dark > 300, 'the preview shows the cut block (dark where cut)', String(dark));
  ok(await page.$('[data-cv-check="ok"]'), 'the program check finds no problems');
  fs.writeFileSync(path.join(SHOTS, 'carving-06-preview.png'), Buffer.from((await page.evaluate(() => document.querySelector('[data-cv-preview]').toDataURL('image/png'))).split(',')[1], 'base64'));
  await shot('carving-01-vcarve');
  await page.evaluate(() => { const r = document.querySelector('[data-cv-root]'); r && r.scrollIntoView(); });
  await page.locator('[data-cv-root]').screenshot({ path: path.join(SHOTS, 'carving-05-panel.png') }).catch(() => {});

  // draw, erase, undo
  const before = await carveEnts();
  await page.click(cv('draw'));
  await page.waitForTimeout(400);
  const drawn = await carveEnts();
  ok(before === 0 && drawn > 20, 'Draw toolpaths: polylines on the CARVE layers', before + ' → ' + drawn);
  await page.evaluate(() => window.cadcraft.host.zoomExtents());
  await page.waitForTimeout(300);
  await shot('carving-02-drawn');
  await typeCmd('U', 300);
  ok((await carveEnts()) === 0, 'one undo takes all the toolpaths back');
  await typeCmd('REDO', 300);
  await page.click(cv('draw')); await page.waitForTimeout(300);
  const again = await carveEnts();
  ok(again === drawn, 'drawing again replaces them (same count, not doubled)', again + ' vs ' + drawn);
  await page.click(cv('erase')); await page.waitForTimeout(300);
  ok((await carveEnts()) === 0, 'Remove drawn toolpaths clears them');

  // download and read back
  const dl = await readDownload(cv('download'));
  const moves = parseGcode(dl.text);
  const minZ = Math.min(...moves.filter((m) => m.z !== null).map((m) => m.z));
  const chk = checkProgram(dl.text, { bed: { x0: -1, y0: -1, x1: 62, y1: 32 }, maxDepth: 3.01 });
  ok(/^G21$/m.test(dl.text) && /^M3 S12000$/m.test(dl.text) && minZ === -3 && chk.ok, 'Download G-code: millimetres, spindle on, 3 mm deep, and the program passes the checker', JSON.stringify(chk.issues.slice(0, 3)) + ' minZ ' + minZ);
  ok(dl.name === 'carving.gcode', 'named for the job', dl.name);

  // layers: only the LOGO line, engrave
  await page.click('[data-cv="layers"] label:nth-of-type(1) input');   // untick the first layer
  await page.waitForTimeout(200);
  ok(/0 closed shapes, 1 open lines/.test(await page.textContent('[data-cv-shapes]')), 'untick a layer: its shapes are left out', await page.textContent('[data-cv-shapes]'));
  await page.click('[data-cv-mode="engrave"]');
  await page.fill(cv('engDepth'), '1.5'); await page.keyboard.press('Tab');
  await make();
  const erows = await page.$$eval('[data-cv-result] tr', (trs) => trs.map((r) => r.textContent));
  ok(erows.some((r) => /Line width/.test(r) && /1\.73 mm/.test(r)), 'Engrave: a 1.5 mm deep line with a 60° V-bit is 1.73 mm wide at the top', erows.join(' | '));
  const eg = await readDownload(cv('download'));
  ok(Math.min(...parseGcode(eg.text).filter((m) => m.z !== null).map((m) => m.z)) === -1.5 && (eg.text.match(/^M3 S/gm) || []).length === 1, 'and the program cuts 1.5 mm deep with one tool');
  await page.click('[data-cv="layers"] label:nth-of-type(1) input');   // both layers again
  await page.waitForTimeout(200);

  // post: Fanuc, and an edited header
  await page.click('[data-cv-mode="vcarve"]');
  await page.selectOption(cv('post'), 'fanuc');
  await make();
  const fan = await readDownload(cv('download'));
  ok(/^%$/m.test(fan.text) && /^O0001$/m.test(fan.text) && /T1 M6/.test(fan.text) && fan.name === 'carving.nc', 'Fanuc post: % and O0001, T1 M6, a .nc file', fan.name);
  await page.selectOption(cv('post'), 'grbl');
  await page.locator('details summary', { hasText: 'Edit the post-processor' }).click();
  await page.fill('[data-cv-post="header"]', 'G21\n(MY START)\nG90');
  await page.evaluate(() => document.querySelector('[data-cv-post="header"]').dispatchEvent(new Event('change', { bubbles: true })));
  await make();
  const mine = await readDownload(cv('download'));
  ok(/\(MY START\)/.test(mine.text) && /^G90$/m.test(mine.text), 'an edited post-processor header is in the program', mine.text.split('\n').slice(0, 6).join(' | '));
  await page.click(cv('post-reset'));

  // relief from a picture made in the page
  await page.click('[data-cv-mode="relief"]');
  await page.evaluate(async () => {
    const cvs = document.createElement('canvas'); cvs.width = 160; cvs.height = 100;
    const c = cvs.getContext('2d'); const g = c.createRadialGradient(80, 50, 5, 80, 50, 48); g.addColorStop(0, '#fff'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, 160, 100);
    const blob = await new Promise((r) => cvs.toBlob(r, 'image/png'));
    const input = document.querySelector('[data-cv="image"]');
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'dome.png', { type: 'image/png' })); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => /dome\.png: 160 × 100/.test(document.querySelector('[data-cv-image]')?.textContent || ''), null, { timeout: 15000 });
  ok(true, 'Relief: the picture is read (160 × 100 pixels)');
  await page.fill(cv('relWidth'), '80'); await page.keyboard.press('Tab');
  await page.fill(cv('relDepth'), '4'); await page.keyboard.press('Tab');
  await make();
  const rr = await page.$$eval('[data-cv-result] tr', (trs) => trs.map((r) => r.textContent));
  ok(rr.some((r) => /Operations/.test(r) && /Flat mill 6 mm/.test(r) && /Ball nose 3 mm/.test(r)) && rr.some((r) => /Resolution/.test(r) && /Ridge between lines/.test(r)), 'Relief: roughing and finishing operations, the resolution and the ridge left', rr.join(' | '));
  const rel = await readDownload(cv('download'));
  const relMin = Math.min(...parseGcode(rel.text).filter((m) => m.z !== null).map((m) => m.z));
  ok(relMin >= -4.0001 && relMin < -3.5 && checkProgram(rel.text, { maxDepth: 4.01 }).ok && (rel.text.match(/^M3 S/gm) || []).length === 2, 'the relief program stays within 4 mm, goes nearly that deep, has two tools and passes the checker', 'minZ ' + relMin);
  await shot('carving-03-relief');
  fs.writeFileSync(path.join(SHOTS, 'carving-07-relief-preview.png'), Buffer.from((await page.evaluate(() => document.querySelector('[data-cv-preview]').toDataURL('image/png'))).split(',')[1], 'base64'));
  ok(!(await page.$('[data-cv-error]')), 'no error on the panel');

  // the checker on someone else's program
  await page.evaluate(() => {
    const input = document.querySelector('[data-cv="checkfile"]');
    const dt = new DataTransfer(); dt.items.add(new File(['G21\nM3 S1000\nG0 X0 Y0 Z5\nG1 Z-1\nG1 X10 Y10\nG0 X50 Y0 Z-1\n'], 'other.nc', { type: 'text/plain' })); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForSelector('[data-cv-ext="issues"]', { timeout: 10000 });
  const ext = await page.textContent('[data-cv-ext="issues"]');
  ok(/other\.nc: \d+ things to look at/.test(ext) && /before any feed rate/.test(ext) && /rapid move crosses the work/.test(ext) && /no end/.test(ext), 'Check a G-code file: a program from somewhere else is read and its problems listed', ext);

  // an unusable job says why
  await page.click('[data-cv-mode="vcarve"]');
  await page.evaluate(() => window.cadcraft.doc.all().forEach(() => {}));
  await page.click('[data-cv="layers"] label:nth-of-type(1) input'); await page.click('[data-cv="layers"] label:nth-of-type(2) input'); await page.waitForTimeout(200);
  await page.click(cv('make')); await page.waitForSelector('[data-cv-error]', { timeout: 10000 });
  ok(/no closed shape/.test(await page.textContent('[data-cv-error]')), 'no layer ticked: a message, not a crash', await page.textContent('[data-cv-error]'));
  await page.click('[data-cv="layers"] label:nth-of-type(1) input'); await page.click('[data-cv="layers"] label:nth-of-type(2) input'); await page.waitForTimeout(200);

  // commands
  await typeCmd('CARVE', 600);
  ok((await history()).some((l) => /\d operations, \d+ lines, about \d+ min/.test(l)), 'CARVE: the summary is in the history', (await history()).slice(-3).join(' | '));
  await typeCmd('CARVEDRAW', 600);
  ok((await history()).some((l) => /Drew \d+ toolpaths on the CARVE layers/.test(l)) && (await carveEnts()) > 20, 'CARVEDRAW draws the toolpaths');

  // inlay (MW.51): a 60 mm circle and a 40 × 40 square, a pocket and a mirrored plug
  const ENG = '/assets/apps/cadcraft/dev/addons/carving/lib/index.js';
  const setDrawing = (loops) => page.evaluate((L) => { const d = window.cadcraft.doc; d.change('inlay shapes', () => { for (const e of d.all()) if (!String(e.layer).startsWith('CARVE-')) d.remove(e.id); for (const l of L) d.add({ type: 'poly', layer: '0', closed: true, pts: l.map(([x, y]) => ({ x, y })) }); }); }, loops);
  const circleL = (cx, cy, r, n = 240) => Array.from({ length: n }, (_, k) => [cx + r * Math.cos((k * 2 * Math.PI) / n), cy + r * Math.sin((k * 2 * Math.PI) / n)]);
  await page.click(cv('erase')).catch(() => {});
  await setDrawing([circleL(30, 30, 30), [[80, 10], [120, 10], [120, 50], [80, 50]]]);
  await page.click(cv('reread')); await page.waitForTimeout(300);
  await page.click('[data-cv-mode="inlay"]');
  ok((await page.getAttribute('[data-cv-mode="inlay"]', 'aria-pressed')) === 'true' && !!(await page.$(cv('inlayStart'))), 'Inlay: a fourth tab with pocket depth, start depth, glue gap and margin fields');
  await page.selectOption(cv('clear'), 'endmill');
  for (const [k, v] of [['angle', '60'], ['inlayPocket', '3'], ['inlayStart', '2.5'], ['inlayGlue', '0.5'], ['inlayMargin', '10']]) { await page.fill(cv(k), v); await page.keyboard.press('Tab'); }
  const t0 = Date.now();
  await makeSlow();
  const fitText = await page.textContent('[data-cv-fit]');
  console.log('  inlay made in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  ok(/Glue gap 0\.5 mm/.test(fitText) && /Saw gap 2\.5 mm/.test(fitText), 'Inlay 60° / pocket 3 / start 2.5 / glue 0.5: the fit lines read glue gap 0.5 mm and saw gap 2.5 mm', fitText);
  const pv1 = await page.evaluate(() => { const c = document.querySelector('[data-cv-preview]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, sx = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) { n++; sx += (i / 4) % c.width; } return { w: c.width, n, cx: n ? sx / n / c.width : -1 }; });
  await page.click('[data-cv-inlay-view="plug"]');
  const pv2 = await page.evaluate(() => { const c = document.querySelector('[data-cv-preview]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) n++; return { w: c.width, n, plug: document.querySelector('[data-cv-inlay-view="plug"]').getAttribute('aria-pressed') }; });
  ok(pv1.n > 300 && pv2.n > 300 && pv2.plug === 'true', 'two previews, Pocket and Plug, with a toggle: both show cut material', JSON.stringify([pv1, pv2]));
  await shot('carving-08-inlay-plug');
  await page.click('[data-cv-inlay-view="pocket"]'); await shot('carving-09-inlay-pocket');
  // the widths, read from the add-on's own simulator on the programs the panel made
  const widths = await page.evaluate(async (ENG) => {
    const E = await import(ENG), P = window.ccCarving.result.plans;
    const box = { x0: -2, y0: 28, x1: 122, y1: 32, res: 0.05 };
    const sp = E.simulate(P.pocket.plan.ops, box), sg = E.simulate(P.plug.plan.ops, box);
    const span = (S, test, xa, xb) => { let a = -1, b = -1; const j = Math.round((30 - S.y0) / S.res); for (let i = 0; i < S.w; i++) { const x = S.x0 + i * S.res; if (x < xa || x > xb) continue; if (test(S.z[j * S.w + i])) { if (a < 0) a = x; b = x; } } return [a, b, b - a]; };
    return { pocketOpening: span(sp, (z) => z < -0.02, -1, 70), plugAt25: span(sg, (z) => z >= -2.5, 45, 125), plugFace: span(sg, (z) => z >= -0.05, 45, 125), sqPlug: span(sg, (z) => z >= -2.5, -1, 41), sqPocketX: span(sp, (z) => z < -0.02, 79, 121) };
  }, ENG);
  console.log('  widths: ' + JSON.stringify(widths));
  ok(Math.abs(widths.pocketOpening[2] - 60) < 0.2 && Math.abs(widths.plugAt25[2] - widths.pocketOpening[2]) < 0.2, 'Simulate: the pocket is ' + widths.pocketOpening[2].toFixed(2) + ' mm wide at the surface, the plug ' + widths.plugAt25[2].toFixed(2) + ' mm wide 2.5 mm below its face', JSON.stringify(widths));
  ok(Math.abs((widths.plugAt25[0] + widths.plugAt25[1]) / 2 - 90) < 0.2 && Math.abs(widths.sqPlug[0]) < 0.3 && Math.abs(widths.sqPlug[1] - 40) < 0.3, 'the plug preview is the mirror image: the circle moved from x = 30 to x = 90 (centre ' + ((widths.plugAt25[0] + widths.plugAt25[1]) / 2).toFixed(2) + '), the square from 80–120 to 0–40 (' + widths.sqPlug[0].toFixed(1) + '–' + widths.sqPlug[1].toFixed(1) + ' mm at 2.5 mm below its face)');
  // start depth 4 in a 3 mm pocket: refused in words
  await page.fill(cv('inlayStart'), '4'); await page.keyboard.press('Tab');
  await page.click(cv('make')); await page.waitForSelector('[data-cv-error]', { timeout: 30000 });
  const refusal = await page.textContent('[data-cv-error]');
  ok(/bottom out/.test(refusal) && /4 mm/.test(refusal) && !(await page.$('[data-cv-result]')), 'start depth 4 with pocket depth 3: refused in words, nothing made', refusal);
  await page.fill(cv('inlayStart'), '2.5'); await page.keyboard.press('Tab');
  // a letter-like shape with a 1 mm neck
  await setDrawing([[[0, 0], [20, 0], [20, 9.5], [30, 9.5], [30, 0], [50, 0], [50, 20], [30, 20], [30, 10.5], [20, 10.5], [20, 20], [0, 20]]]);
  await page.click(cv('reread')); await page.waitForTimeout(300);
  await makeSlow();
  const warnList = await page.textContent('table[data-cv-result] + ul.cv-warn');
  ok(/about 1(\.\d+)? mm wide near \(2\d(\.\d+)?, 10(\.\d+)?\)/.test(warnList) && !(await page.$('[data-cv-error]')) && !!(await page.$('[data-cv-check="ok"]')), 'a shape with a 1 mm neck: the neck is named, the rest is planned', warnList.slice(0, 200));
  await shot('carving-10-inlay-neck');
  // a ring: both programs pass the check
  await setDrawing([circleL(30, 30, 20), circleL(30, 30, 10)]);
  await page.click(cv('reread')); await page.waitForTimeout(300);
  await makeSlow();
  const ringRes = await page.evaluate(async (ENG) => {
    const E = await import(ENG), P = window.ccCarving.result.plans, box = { x0: 0, y0: 0, x1: 60, y1: 60, res: 0.1 };
    const sp = E.simulate(P.pocket.plan.ops, box), sg = E.simulate(P.plug.plan.ops, box), z = (S, x, y) => S.z[Math.round(y / S.res) * S.w + Math.round(x / S.res)];
    return { pocketRing: z(sp, 45, 30) < -2.5 && z(sp, 30, 30) === 0, plugRing: z(sg, 45, 30) >= -0.05 && z(sg, 30, 30) < -2.5, okPocket: P.pocket.check.ok, okPlug: P.plug.check.ok };
  }, ENG);
  ok(ringRes.pocketRing && ringRes.plugRing && ringRes.okPocket && ringRes.okPlug, 'a ring: the pocket is a ring, the plug is a ring, both programs pass the G-code check', JSON.stringify(ringRes));
  const dp = await readDownload(cv('download-pocket')), dg = await readDownload(cv('download-plug'));
  const cp = checkProgram(dp.text, { maxDepth: 3.01 }), cg = checkProgram(dg.text, { maxDepth: 3.51 });
  ok(dp.name === 'carving-pocket.gcode' && dg.name === 'carving-plug.gcode' && cp.ok && cg.ok && Math.abs(cp.stats.minZ + 3) < 1e-6 && Math.abs(cg.stats.minZ + 3.5) < 1e-6, 'Download both files, <name>-pocket and <name>-plug: they pass the checker, 3 mm and 3.5 mm deep', [dp.name, dg.name, JSON.stringify(cp.issues.slice(0, 2)), JSON.stringify(cg.issues.slice(0, 2)), cp.stats.minZ, cg.stats.minZ].join(' '));
  await page.fill(cv('inlayStart'), '2.2'); await page.keyboard.press('Tab'); await page.waitForTimeout(300);

  // a setting survives a reload
  await page.fill(cv('feed'), '777'); await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.ccAddons?.list().some((a) => a.id === 'carving' && a.state === 'active'), null, { timeout: 15000 });
  await openPanel();
  ok((await page.inputValue(cv('feed'))) === '777', 'the feed you typed is still there after a reload');
  ok((await page.getAttribute('[data-cv-mode="inlay"]', 'aria-pressed')) === 'true' && (await page.inputValue(cv('inlayStart'))) === '2.2' && (await page.inputValue(cv('inlayPocket'))) === '3' && (await page.inputValue(cv('inlayGlue'))) === '0.5', 'Inlay settings are kept after reopening (mode, start depth 2.2, pocket 3, glue gap 0.5)');
  await shot('carving-04-reloaded');
  }
  if (!args.includes('--texture-only') && !TILES_ONLY && !BC_ONLY && !DM_ONLY && !MODEL_ONLY && !KEPT_ONLY) { await keptSection(); await modelSection(); }   // last in a full run: it leaves a model loaded
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot('carving-error').catch(() => {});
}
const real = problems.filter((p) => !/favicon|ERR_ABORTED/.test(p));
ok(!real.length, 'no console errors', real.slice(0, 5).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
