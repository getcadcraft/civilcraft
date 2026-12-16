#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: tools/bimcraft-test/ifc-fixture.mjs
/**
 * render-fx1114.mjs — FX.1114 in the real lab pages (BimCraft and ModelCraft): Render, White studio, ground on, camera 1.6 m up looking level.
 * Reads the picture beside the model (outer 18% of each side): the biggest brightness step between rows, and the ground and sky either side of it.
 *   node tools/gpu-remote/render-fx1114.mjs --app bim|mc --mode fast|hq [--quality draft|good] [--sky white|dark] [--shots dir]
 * Here (SwiftShader) fast mode only; the path tracer needs the GPU: tools/gpu-remote/run.sh --session fx1114 --lab -- tools/gpu-remote/render-fx1114.mjs --app mc --mode hq
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from './browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APP = arg('--app', 'mc'), MODE = arg('--mode', 'fast'), QUAL = arg('--quality', 'draft'), SKY = arg('--sky', 'white');
const SHOTS = path.resolve(arg('--shots', path.join(REPO, 'tmp/shots/fx1114')));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const browser = await launch({ webgl: true, webgpu: MODE === 'hq' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.removeItem('bimcraft.render'); } catch { /* */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon/.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const name = `${APP}-${MODE}-${QUAL}-${SKY}`;
try {
  if (APP === 'bim') {
    const { fixtureIfc } = await import('../bimcraft-test/ifc-fixture.mjs');
    await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
    await page.setInputFiles('[data-file]', { name: 'render-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({ georef: 'site' })) });
    await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
    await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, b = v.box, c = b.getCenter(new b.min.constructor()); const y = b.min.y + 1.6; v.camera.position.set(c.x, y, b.max.z + 22); v.controls.target.set(c.x, y, c.z); v.controls.update(); v.render?.(); });
    await page.click('[data-toolbar] [data-render-open]');
  } else {
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
    await page.evaluate(async () => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
      const mc = window.modelcraft;
      mc.model.change('house', (mm) => {
        const solid = (pts, h, color, nm) => { M.addPolygon(mm.root, pts); const f = [...mm.root.faces.keys()].pop(); M.pushPull(mm.root, f, h); const id = mm.makeGroup(mm.root, M.connected(mm.root, [{ t: 'f', id: f }]), 'group', nm); const d = mm.defs.get(mm.root.insts.get(id).def); if (color) for (const fc of d.faces.values()) fc.color = color; };
        solid(M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 12, 9), 0.25, '#a3a19b', 'Slab');
        solid(M.rectPts([1.5, 1.5, 0.25], [1, 0, 0], [0, 1, 0], 8, 6), 3, null, 'Walls');
        solid([[1.2, 1.2, 3.25], [1.2, 7.8, 3.25], [1.2, 4.5, 5.4]], 8.6, '#9b3f2c', 'Roof');
      });
      mc.cam.eye = [6, -34, 1.6]; mc.cam.target = [6, 4.5, 1.6];
      mc.view.invalidate();
    });
    await page.waitForTimeout(400);
    await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
    await page.click('[data-export="render"]');
  }
  await page.waitForSelector('[data-render-dialog][open]');
  await page.selectOption('[data-render-size]', 'view');
  await page.selectOption('[data-render-mode]', MODE).catch(() => {});
  await page.selectOption('[data-render-quality]', QUAL);
  await page.selectOption('[data-render-sky]', SKY);
  await page.evaluate(() => { const g = document.querySelector('[data-render-ground]'); if (!g.checked) g.click(); });
  console.log('   ' + await machine(page));
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|Nothing|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 900000 });
  const status = await page.textContent('[data-render-status]');
  const stats = await page.evaluate(async () => {
    const img = document.querySelector('[data-render-image]');
    if (!img) return null;
    const bmp = await createImageBitmap(await (await fetch(img.src)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data, W = bmp.width, H = bmp.height;
    const rows = [];
    for (let y = 0; y < H; y++) { let s = 0, n = 0; for (const [a, b] of [[0, 0.18], [0.82, 1]]) for (let x = Math.floor(W * a); x < Math.floor(W * b); x++) { const i = (y * W + x) * 4; s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; } rows.push(s / n); }
    let big = 0, at = 0;
    for (let y = 2; y < H - 2; y++) { const st = Math.abs(rows[y + 2] - rows[y - 2]); if (st > big) { big = st; at = y; } }
    return { W, H, big, at, top: rows[4], bottom: rows[H - 4], above: rows[Math.max(0, at - 6)], below: rows[Math.min(H - 1, at + 6)] };
  });
  console.log('   ' + name + ': ' + status + ' | ' + JSON.stringify(stats));
  ok(!!stats && /^Done/.test(status), name + ' rendered');
  if (stats) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-render-save]')]);
    await dl.saveAs(path.join(SHOTS, name + '.png'));
    if (SKY === 'white') {
      ok(stats.big < 6, name + ': no hard line at the horizon (biggest step under 6 of 255)', stats.big.toFixed(1) + ' at row ' + stats.at + ' of ' + stats.H);
      ok(Math.abs(stats.above - stats.below) < 9, name + ': ground and sky within 9 of 255, 6 rows past the steepest step (a soft ramp, not a line)', stats.below.toFixed(1) + ' vs ' + stats.above.toFixed(1));
    }
  }
} catch (e) { ok(false, 'the run stopped: ' + e.message); try { await page.screenshot({ path: path.join(SHOTS, name + '-error.png') }); } catch { /* */ } }
ok(!problems.length, 'no console errors', problems.slice(0, 3).join(' | '));
console.log(`\nrender-fx1114 ${name}: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
