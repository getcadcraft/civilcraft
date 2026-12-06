#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-carving.mjs — the Router carving add-on in /lab/cadcraft (0.9 SU.886; session carve-09). Run as root: a signed-in session is minted in-process by
 * tools/addons-test/admin.php and root's Playwright Chromium is used (the same set-up as browser-windows.mjs).
 *
 *   node tools/addons-test/browser-carving.mjs [--shots dir] [--tiles-only]     (shots default: tmp/shots/carving; --tiles-only runs just the Tiles steps, MW.97)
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
  if (!BC_ONLY) await tilesSection();
  await bitChangeSection();
  if (!TILES_ONLY && !BC_ONLY) {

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
