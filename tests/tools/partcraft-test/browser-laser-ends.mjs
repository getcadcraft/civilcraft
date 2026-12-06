#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laser-ends.mjs — MW.34 in PartCraft (/lab/partcraft): the shared Laser panel's "Starts and ends" row and the right-click menu on
 * an outline in the preview. A 40 mm square with a 10 mm circle inside comes in from a DXF on the layer CUT: arc lead-in 3 mm (the file's
 * square lead starts 3 mm outside the edge), a pierce delay (one G4 per path), Start here + Run clockwise from a right click, Reset this
 * shape, and the settings and the chosen start in the part's laser data. No console errors.
 *   node tools/partcraft-test/browser-laser-ends.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok } = h;
const P = (pairs) => pairs.map(([c, v]) => c + '\n' + v).join('\n');
const dxf = P([[0, 'SECTION'], [2, 'HEADER'], [9, '$INSUNITS'], [70, 4], [0, 'ENDSEC'], [0, 'SECTION'], [2, 'ENTITIES'],
  [0, 'LWPOLYLINE'], [8, '0'], [90, 4], [70, 1], [10, 0], [20, 0], [10, 40], [20, 0], [10, 40], [20, 40], [10, 0], [20, 40],
  [0, 'CIRCLE'], [8, '0'], [10, 20], [20, 20], [40, 5], [0, 'ENDSEC'], [0, 'EOF']]);
fs.mkdirSync(h.OUT, { recursive: true });
const file = path.join(h.OUT, 'SquareHole.dxf'); fs.writeFileSync(file, dxf);
const D = 'dialog ';
const T = (ms) => page.waitForTimeout(ms);
const save = async () => { await T(600); await page.locator(D + '[data-lp-save]').scrollIntoViewIfNeeded(); const [d] = await Promise.all([page.waitForEvent('download'), page.click(D + '[data-lp-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
const burns = (g) => {
  let x = 0, y = 0, S = 0, rapid = true; const out = [];
  for (const l of g.split('\n').filter((q) => q && !q.startsWith(';'))) {
    const s = l.match(/^M[34] S(\d+)/); if (s) { S = +s[1]; continue; }
    const m = l.match(/^G([01])\b/); if (!m) continue;
    const X = l.match(/X(-?[\d.]+)/), Y = l.match(/Y(-?[\d.]+)/), Sm = l.match(/ S(\d+)/);
    if (Sm) S = +Sm[1];
    const nx = X ? +X[1] : x, ny = Y ? +Y[1] : y;
    if (m[1] === '1' && S > 0) out.push({ x0: x, y0: y, x1: nx, y1: ny, first: rapid });
    rapid = m[1] === '0'; x = nx; y = ny;
  }
  return out;
};
try {
  await h.built();
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-laser"]');
  await page.waitForSelector(D + '[data-laser]');
  await page.setInputFiles(D + '[data-laser-file]', file);
  await page.waitForSelector(D + '[data-lp-layer="CUT"]');
  await page.selectOption(D + '[data-lp-layer="CUT"] [data-lp="mode"]', 'cut'); await T(300);
  ok(await page.locator(D + '[data-lp-ends="CUT"]').count() === 1, 'PartCraft: a Cut layer has the "Starts and ends" row');
  await page.selectOption(D + '[data-lp="leadin"]', 'arc'); await T(300);
  await page.fill(D + '[data-lp="pierce"]', '0.5'); await page.keyboard.press('Tab'); await T(300);
  const g1 = await save(), f1 = burns(g1).filter((q) => q.first);   // (Chrome lets a page save two files without asking: two saves in all)
  ok(f1.length === 2 && Math.abs(f1[1].y0 - -3) < 0.05 && f1[1].x0 > -3.05 && f1[1].x0 < 0.05, 'step 1: the square\'s first burn move starts 3 mm outside the bottom edge', JSON.stringify(f1));
  ok(Math.hypot(f1[0].x0 - 20, f1[0].y0 - 20) < 4 && Math.hypot(f1[0].x0 - 20, f1[0].y0 - 20) > 1, 'the circle runs first, its lead starts inside the hole');
  ok(g1.split('\n').filter((l) => l === 'G4 P0.5').length === 2, 'pierce 0.5: one dwell per path');
  // right click on the top edge
  const frame = await page.evaluate(() => { const cv = document.querySelector('dialog [data-lp-canvas]'); cv.scrollIntoView({ block: 'center' }); const r = cv.getBoundingClientRect(); return { r: { left: r.left, top: r.top, w: r.width, h: r.height } }; });
  const rclick = async (mx, my) => {
    const f = await page.evaluate(() => { const cv = document.querySelector('dialog [data-lp-canvas]'); cv.scrollIntoView({ block: 'center' }); const r = cv.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height }; });
    const sc = Math.min(620 / 40, 340 / 40), px = 10 + mx * sc, py = 350 - my * sc;
    await page.mouse.click(f.left + px * f.w / 640, f.top + py * f.h / 360, { button: 'right' }); await T(300);
  };
  await rclick(30, 40);
  ok(await page.locator('[data-lp-menunode] [data-lp-menu]').count() === 5, 'step 5: a right click on the outline opens the menu');
  await page.click('[data-lp-menu="start"]'); await T(300);
  await rclick(30, 40);
  await page.click('[data-lp-menu="cw"]'); await T(300);
  const st = await page.evaluate(() => JSON.stringify(window.partcraft.part.laser?.starts || null));
  ok(/"dir":"cw"/.test(st) && /"at":\[(29\.|30)/.test(st), 'the chosen start and direction are in the part\'s laser data', st);
  const g5 = await save();
  const top = burns(g5).find((q) => Math.abs(q.y0 - 40) < 1e-6 && Math.abs(q.y1 - 40) < 1e-6);
  ok(top && top.x1 > top.x0, 'clockwise from the top edge it runs to the right');
  await rclick(30, 40);
  await page.click('[data-lp-menu="reset"]'); await T(300);
  ok(!(await page.evaluate(() => window.partcraft.part.laser?.starts?.length)), 'Reset this shape: back to automatic');
  ok(await page.locator(D + '[data-lp="leadin"]').inputValue() === 'arc' && await page.locator(D + '[data-lp="pierce"]').inputValue() === '0.5', 'the lead and pierce settings are still on the row');
  await page.click('dialog button[data-key="cancel"]');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
