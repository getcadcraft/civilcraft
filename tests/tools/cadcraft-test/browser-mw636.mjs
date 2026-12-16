#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw636.mjs — the DXF files one `cadcraft run` call wrote for several drawings, each opened in /lab/cadcraft: the script's
 * line and circle (layer BATCHMARK) are in it beside the drawing's own objects. Make the files first, then point the test at them:
 *   node tools/cli/cadcraft.mjs run mark.lsp d1.dwg d2.dwg d3.dwg tools/cadcraft-test/mw636-batch/out --to dxf
 *   tools/gpu-remote/run.sh --session mw636 --lab -- tools/cadcraft-test/browser-mw636.mjs tools/cadcraft-test/mw636-batch/out
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';
const DIR = path.resolve(process.argv[2] || 'tools/cadcraft-test/mw636-batch/out');
const SHOTS = path.resolve('tmp/shots/mw636');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const files = fs.readdirSync(DIR).filter((n) => /\.dxf$/i.test(n)).sort();
ok(files.length === 3, 'three DXF files from the batch', files.join(', '));
const browser = await launch({ webgl: true });
try {
  for (const name of files) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await ctx.addCookies(labCookie());
    await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
    const page = await ctx.newPage(), problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.cadcraft?.commands);
    await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    if (name === files[0]) console.log('  on ' + await machine(page));
    await page.setInputFiles('[data-file]', path.join(DIR, name));
    const opened = await page.waitForFunction(() => window.cadcraft.doc.all().some((e) => e.layer === 'BATCHMARK'), null, { timeout: 60000 }).then(() => true, () => false);
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    const r = await page.evaluate(() => { const all = window.cadcraft.doc.all(); return { total: all.length, mine: all.filter((e) => e.layer === 'BATCHMARK').map((e) => ({ type: e.type, r: e.r, cx: e.cx, cy: e.cy, pts: e.pts, x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 })) }; });
    const line = r.mine.find((e) => e.type === 'line'), circle = r.mine.find((e) => e.type === 'circle');
    ok(opened && r.mine.length === 2 && !!line && !!circle && circle.r === 250 && circle.cx === 500 && circle.cy === 500, name + ': opens with the script’s line and circle (' + r.total + ' objects in all)', JSON.stringify(r.mine));
    ok(r.total > 2, name + ': the drawing’s own objects are still there', String(r.total));
    console.log('  line: ' + JSON.stringify(line));
    await page.evaluate(() => window.cadcraft.host.zoomWindow({ x: -100, y: -100 }, { x: 1100, y: 1100 }));
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(SHOTS, name.replace(/\.dxf$/i, '') + '.png') });
    ok(!problems.length, name + ': no page errors', problems.slice(0, 3).join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
