#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cli-render-mw938.mjs: the window's own Render (path traced, on the graphics card) of the two files the command
 * line render is checked with, at /lab/modelcraft, for comparing with `cadcraft render` on the server (MW.938).
 *
 *   tools/gpu-remote/run.sh --session mw938 --lab -- tools/modelcraft-test/browser-cli-render-mw938.mjs
 *   --house r,g,b --glass r,g,b   the server pictures' mean colors (house 640 × 360, glass 320 × 180, 64 samples)
 * Pictures in tmp/shots/mw938. Fails when a mean color differs by more than BOUND levels of 255, or on a console error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.join(REPO, 'tmp/shots/mw938');
const BOUND = 4;
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) pass++; else fail++; console.log((c ? '  ok    ' : '  FAIL  ') + what + (detail ? ' (' + detail + ')' : '')); };

const browser = await launch({ webgpu: true, webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.assistants.modelcraft', JSON.stringify({ enabled: true, groups: ['read', 'edit', 'export'], folders: [] })); } catch { /* none */ } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });
await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 60000 });
console.log('machine: ' + await machine(page));

const house = await page.evaluate(async () => (await fetch('/assets/apps/modelcraft/dev/samples/modelcraft-house.modelcraft')).text());
const glass = fs.readFileSync(path.join(HERE, 'fixtures/render-glass-glow.modelcraft'), 'utf8');

async function renderInApp(tag, text, width, height, server) {
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await page.setInputFiles('[data-file-open]', { name: tag + '.modelcraft', mimeType: 'application/json', buffer: Buffer.from(text) });
  await page.waitForFunction((n) => window.modelcraft.fileName === n, tag + '.modelcraft', { timeout: 30000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(async ([w, h]) => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const H = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/host\.js/.test(k))[1]);
    const x = await H.getHost({ app: 'modelcraft' }).control.call('render_still', { mode: 'hq', quality: 'good', width: w, height: h }, { client: { name: 'mw938 test' } });
    const img = (x.content || []).find((c) => c.type === 'image');
    if (x.isError || !img) return { error: (x.content || []).find((c) => c.type === 'text')?.text || 'no picture' };
    const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + img.data)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data, n = bmp.width * bmp.height, mean = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) mean[k] += d[i * 4 + k];
    return { image: img.data, info: x.structuredContent, mean: mean.map((v) => Math.round((v / n) * 100) / 100) };
  }, [width, height]);
  if (r.error) { ok(false, tag + ': the window renders it', r.error); return; }
  fs.writeFileSync(path.join(OUT, tag + '-app.png'), Buffer.from(r.image, 'base64'));
  console.log('   ' + tag + ': window mean ' + r.mean.join(',') + ' · ' + r.info.engine + ', ' + r.info.samples + ' samples, ' + r.info.ms + ' ms · server mean ' + server.join(','));
  const diff = Math.max(...r.mean.map((v, k) => Math.abs(v - server[k])));
  ok(diff <= BOUND, tag + ': mean color of the command line picture within ' + BOUND + ' of 255 of the window\'s', 'largest difference ' + diff.toFixed(2));
}

await renderInApp('house', house, 640, 360, arg('--house', '191.61,187.84,191.02').split(',').map(Number));
await renderInApp('glass', glass, 320, 180, arg('--glass', '159.49,144.68,132.54').split(',').map(Number));

// the help topic in the lab names the command
const help = await page.evaluate(async () => (await fetch('/assets/apps/modelcraft/dev/help/help.en.c5.js', { cache: 'no-store' })).text());
ok(/cadcraft render house\.modelcraft/.test(help), 'the lab\'s Render a picture help topic shows the command');
ok(!errors.length, 'no console errors', errors.join(' | '));
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
