#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.1182 part 2: "Fit page" must not leave the top of a wide drawing under the floating sheet bar. A generated DXF (a 6:1 strip with a frame and a
 *  mark at its top-left), fitted at several window sizes; the page's top-left corner on screen must clear the bar's box. Also runs on the workstation.
 *  tools/gpu-remote/run.sh --session f2-1182 --lab --timeout 600 -- tools/takeoffcraft-test/browser-fx1182-fit.mjs */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
fs.mkdirSync('tmp/shots/fx1182', { recursive: true });
const line = (a, b, c, d) => `0\nLINE\n8\n0\n10\n${a}\n20\n${b}\n11\n${c}\n21\n${d}\n`;
const W = 6000, H = 1000;
const dxf = `0\nSECTION\n2\nENTITIES\n${line(0, 0, W, 0)}${line(W, 0, W, H)}${line(W, H, 0, H)}${line(0, H, 0, 0)}${line(0, H, 300, H - 300)}0\nENDSEC\n0\nEOF\n`;
fs.writeFileSync('tmp/fx1182-wide.dxf', dxf);
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|favicon|status of 429/i.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
try {
  await page.goto(BASE + '/lab/takeoffcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.takeoffcraft?.ready === true && !!window.takeoffcraft.recovery, null, { timeout: 60000 });
  if (await page.evaluate(() => window.takeoffcraft.recovery) === 'asking') { await page.click('[data-autosave-discard-all]'); await page.waitForTimeout(300); }
  await page.setInputFiles('[data-file-pdf]', 'tmp/fx1182-wide.dxf');
  await page.waitForFunction(() => window.takeoffcraft.files.length >= 1, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const measure = () => page.evaluate(() => {
    const bar = document.querySelector('[data-sheetbar]'), base = document.querySelector('[data-base]'), v = window.takeoffcraft.view;
    const b = bar.getBoundingClientRect(), s = base.getBoundingClientRect(), info = v.info;
    return { barVisible: !bar.hidden && b.width > 0, barRight: b.right, barBottom: b.bottom, pageLeft: s.left + v.ox, pageTop: s.top + v.oy, pageW: info.width * v.z, pageH: info.height * v.z, vw: innerWidth };
  });
  for (const [w, h] of [[1440, 900], [1440, 600], [1280, 700], [1100, 520]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500);
    await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelector('[data-act="fit-page"]')?.click()); await page.waitForTimeout(400);
    const m = await measure();
    const clear = !m.barVisible || m.pageTop >= m.barBottom - 0.5 || m.pageLeft >= m.barRight;
    ok(clear, `${w}x${h}: the top of the page clears the sheet bar`, JSON.stringify(m));
    if (w === 1440 && h === 600) await page.screenshot({ path: 'tmp/shots/fx1182/fit-1440x600.png' });
  }
} catch (e) { fail++; console.log('  FAIL threw: ' + e.message); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
