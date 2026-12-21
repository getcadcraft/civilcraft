#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * render-ors444.mjs — 0.16 ORS4.44 in the real lab ModelCraft page: a background picture behind the model with the ground shadow kept, in the
 * High quality (path traced) mode as well as Fast. A two-color picture is chosen; the top corners of the result must be the picture, the model
 * drawn over it, and darkened picture pixels (the ground shadow) below the model.
 *   node tools/gpu-remote/render-ors444.mjs [--mode fast|hq] [--shots dir]
 *   on the GPU workstation: tools/gpu-remote/run.sh --session ors444 --lab -- tools/gpu-remote/render-ors444.mjs --mode hq
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from './browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MODE = arg('--mode', 'hq'), SHOTS = path.resolve(arg('--shots', path.join(REPO, 'tmp/shots/ors444')));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const browser = await launch({ webgl: true, webgpu: MODE === 'hq' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon/.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
try {
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft;
    mc.model.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); const f = [...mm.root.faces.keys()].pop(); M.pushPull(mm.root, f, 2.5); });
    mc.view.invalidate();
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
  await page.click('[data-export="render"]');
  await page.waitForSelector('[data-render-dialog][open]');
  console.log('   ' + await machine(page));
  const dataUrl = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = 'rgb(200,40,40)'; g.fillRect(0, 0, 200, 300); g.fillStyle = 'rgb(40,40,200)'; g.fillRect(200, 0, 200, 300); return c.toDataURL('image/png'); });
  await page.setInputFiles('[data-render-backdrop-file]', { name: 'two-color.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') });
  await page.waitForFunction(() => /Behind the model/.test(document.querySelector('[data-render-backdrop-note]')?.textContent || ''), null, { timeout: 15000 });
  await page.selectOption('[data-render-size]', 'view');
  await page.selectOption('[data-render-mode]', MODE).catch(() => {});
  await page.selectOption('[data-render-quality]', 'draft');
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|Nothing|The high-quality|The background)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 900000 });
  const status = await page.textContent('[data-render-status]');
  ok(/^Done/.test(status), MODE + ' rendered', status.slice(0, 90));
  const px = await page.evaluate(async () => {
    const img = document.querySelector('[data-render-image]');
    const bmp = await createImageBitmap(await (await fetch(img.src)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data, W = bmp.width, H = bmp.height, at = (fx, fy) => { const i = ((Math.floor(fy * H) * W) + Math.floor(fx * W)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    let dark = 0, other = 0;
    for (let y = Math.floor(H * 0.5); y < H; y++) for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4, left = x < W / 2, b = left ? [200, 40, 40] : [40, 40, 200], k = left ? d[i] / b[0] : d[i + 2] / b[2];
      const match = Math.abs(d[i + 1] - b[1] * k) < 10 && Math.abs((left ? d[i + 2] : d[i]) - (left ? b[2] : b[0]) * k) < 10;
      if (match && k < 0.93 && k > 0.2) dark++; else if (!match) other++;
    }
    return { W, H, tl: at(0.02, 0.02), tr: at(0.98, 0.02), dark, other };
  });
  console.log('   ' + JSON.stringify(px));
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 6);
  ok(near(px.tl, [200, 40, 40]) && near(px.tr, [40, 40, 200]), MODE + ': the top corners are the picture');
  ok(px.dark > 100, MODE + ': the ground shadow is kept (' + px.dark + ' darkened picture pixels)');
  ok(px.other > 50, MODE + ': the model is drawn over it (' + px.other + ' pixels)');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-render-save]')]);
  await dl.saveAs(path.join(SHOTS, 'backdrop-' + MODE + '.png'));
} catch (e) { ok(false, 'the run stopped: ' + e.message); try { await page.screenshot({ path: path.join(SHOTS, 'error.png') }); } catch { /* */ } }
ok(!problems.length, 'no console errors', problems.slice(0, 3).join(' | '));
console.log(`\nrender-ors444 ${MODE}: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
