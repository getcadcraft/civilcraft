#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-ors444-backdrop.mjs — 0.16 ORS4.44 in PartCraft, https://getcadcraft.com/lab/partcraft: the shared Render dialog (Render workspace >
 * All render settings) has the Background picture group; a two-color picture is chosen, a small picture rendered, and the corners of the result
 * are the picture, the part is drawn over it and its ground shadow is kept. Also: Keep, Compare and Copy are in the same dialog.
 *   node tools/partcraft-test/browser-ors444-backdrop.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/ors444/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, shot } = h;
const part = { format: 'partcraft', version: 2, name: 'Block', units: 'mm', resolution: 64, seq: 3, rollback: null, features: [{ id: 'f1', type: 'shape', kind: 'box', name: 'Box1', plane: { kind: 'base', name: 'top' }, at: [0, 0], op: 'add', length: 60, width: 40, height: 30, centred: false }] };
try {
  await pc((t) => window.partcraft.openText(t, 'T.partcraft.json'), JSON.stringify(part)); await pc(() => window.partcraft.built());
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcrender-all]');
  await page.click('[data-pcrender-all]');
  await page.waitForSelector('dialog.cc-render[open]');
  ok(await page.$('dialog.cc-render [data-render-backdrop] [data-render-backdrop-pick]') !== null, 'PartCraft: the shared Render dialog has the Background picture group');
  const dataUrl = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = 'rgb(200,40,40)'; g.fillRect(0, 0, 200, 300); g.fillStyle = 'rgb(40,40,200)'; g.fillRect(200, 0, 200, 300); return c.toDataURL('image/png'); });
  await page.setInputFiles('dialog.cc-render [data-render-backdrop-file]', { name: 'two-color.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') });
  await page.waitForFunction(() => /Behind the model: two-color.png/.test(document.querySelector('[data-render-backdrop-note]')?.textContent || ''), null, { timeout: 15000 });
  await page.selectOption('dialog.cc-render [data-render-quality]', { index: 0 }).catch(() => {});
  await page.click('dialog.cc-render [data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality|The background)/.test(document.querySelector('dialog.cc-render [data-render-status]')?.textContent || ''), null, { timeout: 240000 });
  const st = await page.textContent('dialog.cc-render [data-render-status]'); ok(/^Done/.test(st), 'rendered: ' + st.slice(0, 70));
  const px = await page.evaluate(() => {
    const x = document.querySelector('dialog.cc-render .cc-render-pic img, dialog.cc-render .cc-render-pic canvas');
    const w = x.naturalWidth || x.width, hh = x.naturalHeight || x.height, c = document.createElement('canvas'); c.width = w; c.height = hh;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(x, 0, 0); const d = g.getImageData(0, 0, w, hh).data;
    const at = (fx, fy) => { const i = ((Math.floor(fy * hh) * w) + Math.floor(fx * w)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    let other = 0; for (let i = 0; i < d.length; i += 4) { const a = d[i] > d[i + 2]; if (Math.abs(d[i + 1] - 40 * (a ? d[i] / 200 : d[i + 2] / 200)) > 10) other++; }
    return { w, h: hh, tl: at(0.02, 0.02), tr: at(0.98, 0.02), other };
  });
  console.log('    ' + JSON.stringify(px));
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 6);
  ok(near(px.tl, [200, 40, 40]) && near(px.tr, [40, 40, 200]), 'PartCraft: the top corners are the picture');
  ok(px.other > 20, 'the part is drawn over the picture (' + px.other + ' pixels)');
  await shot('ors444-partcraft-backdrop');
  ok(!(await page.isDisabled('dialog.cc-render [data-render-keep]')) && await page.$('dialog.cc-render [data-render-compare-btn]') !== null && await page.$('dialog.cc-render [data-render-copy]') !== null, 'PartCraft: Keep, Compare and Copy are in the same dialog');
  await page.click('dialog.cc-render [data-render-keep]'); await page.waitForTimeout(500);
  ok(!(await page.isDisabled('dialog.cc-render [data-render-compare-btn]')), 'PartCraft: Keep this picture, then Compare is on');
  ok(h.problems.filter((p) => !/WebGPU|webgpu|GPU/.test(p)).length === 0, 'no console errors ' + h.problems.join(' / '));
} catch (e) { await h.failed(e); }
await h.finish();
