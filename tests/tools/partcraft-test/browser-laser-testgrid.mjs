#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser-testgrid.mjs — MW.29 in PartCraft (/lab/partcraft, mesh kernel): the shared Laser panel's "Test grid…": the button and
 * block are there; a 5 × 5 power and speed grid (20–100 %, 500–2500 mm/min, 10 mm) previews with its size on the bed, its G-code
 * has 25 distinct power and feed pairs; the drawing's CUT row is the same after closing the block; a focus grid has nine pauses
 * and no Z word; a square is saved under My settings. No console errors.
 *   node tools/partcraft-test/browser-laser-testgrid.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok } = h;
const P = (pairs) => pairs.map(([c, v]) => c + '\n' + v).join('\n');
const rectDxf = (w, hh) => P([[0, 'SECTION'], [2, 'HEADER'], [9, '$INSUNITS'], [70, 4], [0, 'ENDSEC'], [0, 'SECTION'], [2, 'ENTITIES'], [0, 'LWPOLYLINE'], [8, '0'], [90, 4], [70, 1], [10, 0], [20, 0], [10, w], [20, 0], [10, w], [20, hh], [10, 0], [20, hh], [0, 'ENDSEC'], [0, 'EOF']]) + '\n';
fs.mkdirSync(h.OUT, { recursive: true });
const big = path.join(h.OUT, 'Big.dxf'); fs.writeFileSync(big, rectDxf(100, 60));
const D = 'dialog ';
const T = (ms) => page.waitForTimeout(ms);
const tgSet = async (k, v) => { await page.fill(`${D}[data-lp-tg="${k}"]`, String(v)); await page.keyboard.press('Tab'); await T(250); };
const grid = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(D + '[data-lp-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
try {
  await h.built();
  await page.evaluate(() => localStorage.removeItem('cc-laser-settings'));
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-laser"]');
  await page.waitForSelector(D + '[data-laser]');
  await page.setInputFiles(D + '[data-laser-file]', big);
  await page.waitForSelector(D + '[data-lp-layer="CUT"]');
  await page.selectOption(D + '[data-lp-layer="CUT"] [data-lp="mode"]', 'cut'); await T(250);
  const before = await page.evaluate(() => JSON.stringify(window.partcraft.part.laser));
  ok(await page.locator(D + '[data-lp-testgrid-open]').count() === 1, 'step 8: the Test grid… button is in the PartCraft panel');
  await page.click(D + '[data-lp-testgrid-open]'); await T(250);
  ok(await page.locator(D + '[data-lp-testgrid]').count() === 1 && await page.locator(D + '[data-lp-layer]').count() === 0, 'the block opens in place of the layer rows');
  for (const [k, v] of [['rows', 5], ['cols', 5], ['powerMin', 20], ['powerMax', 100], ['speedMin', 500], ['speedMax', 2500], ['size', 10]]) await tgSet(k, v);
  ok(await page.locator(D + '[data-lp-canvas]').count() === 1 && /\(25 in all\)/.test(await page.locator(D + '[data-lp-tg-size]').textContent()), 'the preview draws 25 squares and the block says the size on the bed');
  const txt = await grid();
  const body = txt.replace(/;.*$/gm, '');
  let S = 0, F = 0; const pairs = new Set();
  for (const l of body.split('\n')) { const g = l.match(/^G1\b/); if (!g) continue; const s = l.match(/S(\d+)/), f = l.match(/F([\d.]+)/); if (s) S = +s[1]; if (f) F = +f[1]; if (S > 0) pairs.add(S + '/' + F); }
  ok(pairs.size === 25, 'the file has 25 distinct power and feed pairs', String(pairs.size));
  // a square under My settings
  await tgSet('srow', 3); await tgSet('scol', 4); await page.fill(`${D}[data-lp-tg="sname"]`, 'Grid pick'); await page.click(D + '[data-lp-tg="save-go"]'); await T(300);
  ok(/Grid pick/.test(await page.evaluate(() => localStorage.getItem('cc-laser-settings') || '')) && /"power":60/.test(await page.evaluate(() => localStorage.getItem('cc-laser-settings') || '')) && /"speed":2000/.test(await page.evaluate(() => localStorage.getItem('cc-laser-settings') || '')), 'row 3, column 4 is saved under My settings: 60 %, 2000 mm/min');
  await page.selectOption(D + '[data-lp-tg="kind"]', 'focus');
  await T(250);
  await tgSet('cols', 9); await tgSet('power', 10); await tgSet('speed', 1000);
  const fz = await grid();
  ok(fz.split('\n').filter((x) => x === 'M0').length === 9 && !/\bZ-?\d/i.test(fz.replace(/;.*$/gm, '')), 'focus: nine pauses and no Z word in the file');
  await page.click(D + '[data-lp-tg-close]'); await T(250);
  // MW.98: the Z axis tick is in the machine block; ticking it shows the feed, the limits and a Focus offset / Step down on the layer
  await page.locator(D + '[data-lp-machine] summary').click(); await T(150);
  await page.check(D + '[data-lp="zaxis"]'); await T(400);
  ok(await page.locator(D + '[data-lp-zrow]').count() === 1 && await page.locator(D + '[data-lp-z="CUT"] [data-lp="zstep"]').count() === 1, 'MW.98: the Z axis tick shows the Z feed and limits and the layer\'s Focus offset and Step down');
  await page.fill(D + '[data-lp-z="CUT"] [data-lp="zstep"]', '2'); await page.keyboard.press('Tab'); await T(350);
  await page.fill(D + '[data-lp-layer="CUT"] [data-lp="passes"]', '2'); await page.keyboard.press('Tab'); await T(350);
  ok(/G1 Z-2 F300/.test(await grid()), 'MW.98: a step down of 2 on a 2-pass cut writes G1 Z-2 F300');
  await page.fill(D + '[data-lp-layer="CUT"] [data-lp="passes"]', '1'); await page.keyboard.press('Tab'); await T(350);
  await page.fill(D + '[data-lp-z="CUT"] [data-lp="zstep"]', '0'); await page.keyboard.press('Tab'); await T(350);
  await page.evaluate(() => { const d = document.querySelector('[data-laser] [data-lp-machine]'); if (d) d.open = true; });
  await page.uncheck(D + '[data-lp="zaxis"]'); await T(300);
  // MW.99: the same Kind of machine choice; Plasma cutter shows the heights, hides Send, and the file has torch codes without S words
  await page.evaluate(() => { const d = document.querySelector('[data-laser] [data-lp-machine]'); if (d) d.open = true; });
  await page.selectOption(D + '[data-lp="kind"]', 'plasma'); await T(400);
  ok(await page.locator(D + '[data-lp-plasma]').count() === 1 && await page.locator(D + '[data-lp-plasmafile]').count() === 1 && await page.locator(D + '[data-lp-connect]').count() === 0, 'MW.99: Plasma cutter shows the heights and "saved as a file", and no Connect');
  const pz = (await grid()).replace(/;.*$/gm, '').split('\n');
  ok(pz.includes('M3') && pz.includes('G0 Z3.8') && pz.includes('G4 P0.5') && pz.includes('G1 Z1.5 F300') && pz.includes('G0 Z20') && !pz.some((l) => /S\d|M4|\$32/.test(l)), 'MW.99: the plasma file has G0 Z3.8, M3, G4 P0.5, G1 Z1.5, G0 Z20 and no S word, M4 or $32');
  await page.evaluate(() => { const d = document.querySelector('[data-laser] [data-lp-machine]'); if (d) d.open = true; });
  await page.selectOption(D + '[data-lp="kind"]', 'laser'); await T(400);
  ok(await page.locator(D + '[data-lp-layer="CUT"]').count() === 1 && await page.evaluate(() => JSON.stringify(window.partcraft.part.laser)) === before, 'closing the block: the CUT row and the part laser data are as before');
  // MW.125: the Bed photo block: a flat picture of a 400 x 300 bed, its corners clicked, the job typed onto it
  await page.evaluate(() => localStorage.removeItem('cc-laser-bedphoto'));
  ok(await page.locator(D + '[data-lp-bed] [data-lp="bed-choose"]').count() === 1, 'MW.125: the Bed photo block is in the PartCraft panel');
  await page.evaluate(() => { const d = document.querySelector('[data-laser] [data-lp-machine]'); if (d) d.open = true; });
  await page.fill(D + '[data-lp="bedw"]', '400'); await page.keyboard.press('Tab'); await T(300);
  await page.evaluate(() => { const d = document.querySelector('[data-laser] [data-lp-machine]'); if (d) d.open = true; });
  await page.fill(D + '[data-lp="bedh"]', '300'); await page.keyboard.press('Tab'); await T(300);
  const bedPng = Buffer.from(await page.evaluate(() => { const cv = document.createElement('canvas'); cv.width = 800; cv.height = 600; const c = cv.getContext('2d'); c.fillStyle = '#c8c8b4'; c.fillRect(0, 0, 800, 600); c.fillStyle = '#ff00ff'; c.fillRect(440, 200, 120, 120); return cv.toDataURL('image/png').split(',')[1]; }), 'base64');
  await page.setInputFiles(D + '[data-lp="bed-file"]', { name: 'bed.png', mimeType: 'image/png', buffer: bedPng });
  await page.waitForSelector(D + '[data-lp-bedpic]');
  for (const [x, y] of [[0.99, 0.01], [0.01, 0.99], [0.99, 0.99], [0.01, 0.01]]) {
    await page.locator(D + '[data-lp-bedpic]').evaluate((e, f) => { let box = e.parentElement; while (box && box.scrollHeight <= box.clientHeight + 1) box = box.parentElement; if (box) { const r = e.getBoundingClientRect(), p = box.getBoundingClientRect(); box.scrollTop += r.top + f * r.height - (p.top + p.height / 2); } }, y);
    const b = await page.locator(D + '[data-lp-bedpic]').boundingBox();
    await page.mouse.click(b.x + x * b.width, b.y + y * b.height); await T(200);
  }
  ok(await page.locator(D + '[data-lp-bedorigin]').count() === 1 && await page.locator(D + '[data-lp-place]').count() === 1, 'MW.125: four clicks straighten it; Offset X, Y and Turn appear');
  await page.fill(D + '[data-lp="place-dx"]', '120'); await page.keyboard.press('Tab'); await T(400);
  const bg = await grid();
  ok(/X0 Y0 is the bed corner/.test(bg) && /X120 Y0|X220 Y0/.test(bg) && await page.evaluate(() => window.partcraft.part.laser.place.dx === 120), 'MW.125: a typed offset moves the file and is kept with the part');
  await page.locator(D + '[data-lp-bed]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(h.OUT, 'laser-bedphoto-partcraft.png') });
  await page.click(D + '[data-lp="place-reset"]'); await T(300);
  await page.evaluate(() => localStorage.removeItem('cc-laser-bedphoto'));
  await page.evaluate(() => localStorage.removeItem('cc-laser-settings'));
  await page.click('dialog button[data-key="cancel"]');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
