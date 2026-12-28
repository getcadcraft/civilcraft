#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cli-frames-mw1370.mjs: `cadcraft render --frames` on the house model (two seconds at 12 a second, 640 × 360, 16
 * samples), then the same model at /lab/modelcraft: the window's path traced render at 0 and 2 seconds of the timeline
 * against frames 1 and 25, and Render video's first frame (MW.1370).
 *
 *   tools/gpu-remote/run.sh --session mw1370 --lab -- tools/modelcraft-test/browser-cli-frames-mw1370.mjs
 * Pictures in tmp/shots/mw1370.
 */
// gpu-with: tools/cli public_html/assets/apps/modelcraft/dev public_html/assets/vendor/three/current public_html/assets/vendor/oidn-weights/current
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { makeFrameFixtures } from './make-frames-fixture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.join(REPO, 'tmp/shots/mw1370');
const BOUND = 4;
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) pass++; else fail++; console.log((c ? '  ok    ' : '  FAIL  ') + what + (detail ? ' (' + detail + ')' : '')); };

await makeFrameFixtures(OUT);
const cli = (...a) => spawnSync(process.execPath, [path.join(REPO, 'tools/cli/cadcraft.mjs'), 'render', ...a], { encoding: 'utf8', cwd: OUT, timeout: 900000 });
const cmd = ['house.modelcraft', '--frames', 'out', '--fps', '12', '--width', '640', '--height', '360', '--samples', '16'];
const t0 = Date.now();
let p = cli(...cmd);
console.log('$ cadcraft render ' + cmd.join(' ') + '   (' + Math.round((Date.now() - t0) / 1000) + ' s)\n' + p.stderr.split('\n').slice(0, 4).join('\n') + '\n…\n' + p.stderr.split('\n').slice(-3).join('\n') + p.stdout);
const files = fs.existsSync(path.join(OUT, 'out')) ? fs.readdirSync(path.join(OUT, 'out')).sort() : [];
ok(p.status === 0 && files.length === 25 && files[0] === 'frame-0001.png' && files[24] === 'frame-0025.png', 'the command writes 25 pictures', 'exit ' + p.status);
p = cli(...cmd);
console.log('again: ' + p.stdout.trim());
ok(p.status === 0 && /wrote 0 .*25 already there/.test(p.stdout), 'run again: nothing written, 25 already there');
cli('house.modelcraft', '-o', 'still.png', '--width', '640', '--height', '360', '--samples', '16');
ok(fs.readFileSync(path.join(OUT, 'still.png')).equals(fs.readFileSync(path.join(OUT, 'out/frame-0001.png'))), 'frame 1 equals the still, byte for byte');

const browser = await launch({ webgpu: true, webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.assistants.modelcraft', JSON.stringify({ enabled: true, groups: ['read', 'edit', 'export'], folders: [] })); } catch { /* none */ } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });
await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 60000 });
console.log('machine: ' + await machine(page));
await page.evaluate(() => { window.modelcraft.model.dirty = false; });
await page.setInputFiles('[data-file-open]', { name: 'house.modelcraft', mimeType: 'application/json', buffer: fs.readFileSync(path.join(OUT, 'house.modelcraft')) });
await page.waitForFunction(() => window.modelcraft.fileName === 'house.modelcraft', null, { timeout: 30000 });
await page.waitForTimeout(1500);
await page.evaluate(() => window.modelcraft.timeline.open());

for (const [time, frame] of [[0, 1], [2, 25]]) {
  const file = fs.readFileSync(path.join(OUT, 'out/frame-' + String(frame).padStart(4, '0') + '.png')).toString('base64');
  const r = await page.evaluate(async ([at, cliPng]) => {
    window.modelcraft.timeline.setTime(at);
    await new Promise((res) => setTimeout(res, 500));
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const H = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/host\.js/.test(k))[1]);
    const x = await H.getHost({ app: 'modelcraft' }).control.call('render_still', { mode: 'hq', quality: 'good', width: 640, height: 360 }, { client: { name: 'mw1370 test' } });
    const img = (x.content || []).find((c) => c.type === 'image');
    if (x.isError || !img) return { error: (x.content || []).find((c) => c.type === 'text')?.text || 'no picture' };
    const read = async (b64) => {
      const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
      const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
      g.drawImage(bmp, 0, 0);
      return g.getImageData(0, 0, bmp.width, bmp.height).data;
    };
    const a = await read(img.data), b = await read(cliPng), n = a.length / 4, ma = [0, 0, 0], mb = [0, 0, 0];
    let abs = 0;
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { ma[k] += a[i * 4 + k] / n; mb[k] += b[i * 4 + k] / n; abs += Math.abs(a[i * 4 + k] - b[i * 4 + k]) / (3 * n); }
    return { image: img.data, engine: x.structuredContent?.engine, mean: ma, cliMean: mb, abs };
  }, [time, file]);
  if (r.error) { ok(false, 'the window renders at ' + time + ' s', r.error); continue; }
  fs.writeFileSync(path.join(OUT, 'app-' + time + 's.png'), Buffer.from(r.image, 'base64'));
  const diff = Math.max(...r.mean.map((v, k) => Math.abs(v - r.cliMean[k])));
  ok(diff <= BOUND && r.abs <= 3, 'frame ' + frame + ' matches the window\'s path traced render at ' + time + ' s', r.engine + ', mean color difference ' + diff.toFixed(2) + ', mean difference per value ' + r.abs.toFixed(2) + ' of 255');
}

// Render video, as PNG pictures (the fast renderer): its first picture
await page.evaluate(() => window.modelcraft.timeline.setTime(0));
await page.click('[data-tl-video]');
await page.waitForSelector('[data-video-format]', { timeout: 20000 });
await page.selectOption('[data-video-format]', 'png');
await page.selectOption('[data-video-size]', 'p480');
await page.selectOption('[data-video-quality]', 'quick').catch(() => {});
await page.click('[data-video-go]');
await page.waitForFunction(() => { const b = document.querySelector('[data-video-save]'); return b && !b.disabled; }, null, { timeout: 300000 });
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-video-save]')]);
const zip = fs.readFileSync(await dl.path());
// the first file of the ZIP, read from its local header
const method = zip.readUInt16LE(8), size = zip.readUInt32LE(18), start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
const name = zip.subarray(30, 30 + zip.readUInt16LE(26)).toString();
const raw = zip.subarray(start, start + size);
fs.writeFileSync(path.join(OUT, 'video-first.png'), method === 8 ? zlib.inflateRawSync(raw) : raw);
ok(/0*[01]\.png$/.test(name), 'Render video saved its pictures', name + ', ' + await page.textContent('[data-video-status]'));
ok(!errors.length, 'no console errors', errors.join(' | '));
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
