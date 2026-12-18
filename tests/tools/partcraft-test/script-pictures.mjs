/* SPDX-License-Identifier: Apache-2.0 */
/**
 * script-pictures.mjs: the Examples gallery's small pictures, made by the app: each example is opened on the lab by its link,
 * run, and the 3D view (part, dock and legends hidden) is written as craftlib/<name>.webp, 320 × 200.
 * Run once per new or changed example, on the workstation:
 *   tools/gpu-remote/run.sh --session mw915 --lab -- tools/partcraft-test/script-pictures.mjs [name …]
 * The pictures arrive in that run's tmp/mw915/; copy them into dev/craftlib/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, remote, machine } from '../gpu-remote/browser.mjs';
import { quietInit } from './browser-harness.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw915');
const ALL = ['bracket', 'flange', 'vase', 'spring', 'knob', 'gyroid', 'lattice', 'cantilever', 'mbb', 'capacitor', 'electromagnet', 'magnet'].map((n) => 'example_' + n);
const asked = process.argv.slice(2).filter(Boolean);   // the runner may pass an empty argument
const names = asked.length ? asked : ALL;
fs.mkdirSync(OUT, { recursive: true });
const browser = await launch({ webgl: true });
let failed = 0;
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });   // one for all: the app's files stay cached
await ctx.addCookies(labCookie());
await quietInit(ctx);
for (const name of names) {
  const page = await ctx.newPage();
  try {
    await page.goto(`${BASE}/lab/partcraft?ws=script&example=${name}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-cs-tab-note], [data-cs-editor]', { timeout: 90000 });
    await page.waitForFunction((n) => document.querySelector('[data-cs-editor]')?.value.includes('library example'), name, { timeout: 60000 });
    await page.click('[data-cs-run]');
    await page.waitForTimeout(500);
    await page.waitForFunction(() => !document.querySelector('[data-cs-panel]').classList.contains('is-busy'), null, { timeout: 100000 });
    await page.waitForTimeout(500);
    await page.addStyleTag({ content: '.cs-dock, .cs-shown, [data-cs-legend], .tour-toast, [data-hint], .cc-vc { display: none !important; }' });
    await page.evaluate(() => window.partcraft.view.setPlanesVisible(false));   // the empty part's reference planes are not the example
    await page.click('.pc-tools [data-cmd="view-fit"]');
    await page.waitForTimeout(800);
    // nothing lying over the 3D view (its chips and buttons) belongs in the picture
    await page.locator('[data-gl], main canvas').first().evaluate((c) => { document.body.style.visibility = 'hidden'; c.style.visibility = 'visible'; });
    const png = (await page.locator('[data-gl], main canvas').first().screenshot()).toString('base64');
    const url = await page.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      // crop to what differs from the corner colour (the ground), then fit 8:5
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data, at = (x, y) => 4 * (y * c.width + x);
      const bg = [d[at(3, 3)], d[at(3, 3) + 1], d[at(3, 3) + 2]];
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let y = 4; y < c.height - 4; y++) for (let x = 4; x < c.width - 4; x++) {
        const i = at(x, y);
        if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 <= x0 || y1 <= y0) return '';
      let w = (x1 - x0) * 1.08, h = (y1 - y0) * 1.08;
      if (w / h < 1.6) w = h * 1.6; else h = w / 1.6;
      const o = document.createElement('canvas'); o.width = 320; o.height = 200;
      const og = o.getContext('2d'); og.fillStyle = `rgb(${bg.join()})`; og.fillRect(0, 0, 320, 200);
      og.imageSmoothingQuality = 'high';
      og.drawImage(c, (x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h, 0, 0, 320, 200);
      return o.toDataURL('image/webp', 0.82);
    }, png);
    if (!url.startsWith('data:image/webp')) throw new Error('nothing drawn');
    fs.writeFileSync(path.join(OUT, name + '.webp'), Buffer.from(url.split(',')[1], 'base64'));
    console.log('ok ' + name);
  } catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); await page.screenshot({ path: path.join(OUT, name + '-fail.png') }).catch(() => {}); }
  await page.close();
}
if (remote) console.log('done on the workstation');
await browser.close();
process.exit(failed ? 1 : 0);
