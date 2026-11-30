#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser.mjs — cc-exr in Chromium (0.7 XF.5): imports the app copies (modelcraft/dev/exr/, bimcraft/dev/exr/) from the
 * live site, writes and reads EXR in every compression the writer has, reads a .hdr and applies a .cube, reads a
 * corpus sample fetched as bytes by the test (never uploaded anywhere) and compares it with the Node read. No sign-in
 * (static assets only). Run as root (Playwright's Chromium lives in root's cache).
 *
 *   node tools/exr/browser.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((p) => path.join(cacheDir, build, p)).find((p) => fs.existsSync(p));
const { readExr } = await import(path.join(REPO, 'lib/exr/exr.js'));

let pass = 0;
let fail = 0;
const ok = (c, what, d) => { if (c) { pass++; console.log('  ok  ' + what); } else { fail++; console.log('  FAIL ' + what + (d ? ' — ' + d : '')); } };

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('https://getcadcraft.com/robots.txt');
const sample = '/var/www/CADCRAFT/testfiles/exr-corpus/openexr-images/Tiles/GoldenGate.exr';
const sampleB64 = fs.existsSync(sample) ? fs.readFileSync(sample).toString('base64') : null;
for (const app of ['modelcraft', 'bimcraft']) {
  const r = await page.evaluate(async ({ app, sampleB64 }) => {
    const m = await import('/assets/apps/' + app + '/dev/exr/index.js');
    const w = 300; const h = 170;
    const chans = ['B', 'G', 'R'].map((name, k) => ({ name, type: k === 1 ? 'float' : 'half', data: Float32Array.from({ length: w * h }, (_, i) => Math.sin(i * 0.001 * (k + 1)) * 4) }));
    const res = {};
    for (const c of ['none', 'rle', 'zips', 'zip', 'piz']) {
      const t = performance.now();
      const bytes = m.writeExr({ width: w, height: h, compression: c, channels: chans, tiles: c === 'zip' ? { xSize: 64, ySize: 64 } : null });
      const back = m.readExr(bytes);
      const same = back.channels.every((ch) => { const src = chans.find((x) => x.name === ch.name); return ch.data.every((v, i) => v === (ch.type === 'half' ? m.halfToFloat(m.floatToHalf(src.data[i])) : Math.fround(src.data[i]))); });
      res[c] = { same, bytes: bytes.length, ms: Math.round(performance.now() - t) };
    }
    const hdr = m.readHdrImage(m.writeHdr({ width: 4, height: 2, data: Float32Array.from({ length: 24 }, (_, i) => i / 4) }));
    const lut = m.readCube('LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n');
    const o = m.applyCube(lut, 0.2, 0.4, 0.6);
    let golden = null;
    if (sampleB64) {
      const bin = Uint8Array.from(atob(sampleB64), (c) => c.charCodeAt(0));
      const t = performance.now();
      const e = m.readExr(bin);
      let sum = 0;
      for (const ch of e.channels) for (let i = 0; i < ch.data.length; i += 97) sum += ch.data[i];
      golden = { w: e.width, h: e.height, comp: e.compression, sum, ms: Math.round(performance.now() - t) };
    }
    return { res, hdr: [hdr.width, hdr.height, hdr.format], cube: o.map((v) => Math.round(v * 1e6) / 1e6), golden };
  }, { app, sampleB64 });
  for (const [c, v] of Object.entries(r.res)) ok(v.same, app + ': EXR ' + c + ' write → read in the page (' + v.bytes + ' bytes, ' + v.ms + ' ms)');
  ok(r.hdr.join() === '4,2,hdr', app + ': .hdr read in the page');
  ok(r.cube.join() === '0.2,0.4,0.6', app + ': .cube identity applied in the page', r.cube.join());
  if (r.golden) {
    const e = readExr(fs.readFileSync(sample));
    let sum = 0;
    for (const ch of e.channels) for (let i = 0; i < ch.data.length; i += 97) sum += ch.data[i];
    ok(r.golden.w === e.width && r.golden.sum === sum, app + ': GoldenGate.exr (' + r.golden.comp + ', tiled) reads the same as in Node (' + r.golden.ms + ' ms in the page)');
  }
}
ok(!errors.length, 'no console errors', errors.join(' | '));
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
