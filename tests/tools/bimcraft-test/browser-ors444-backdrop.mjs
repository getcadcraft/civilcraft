#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. 0.16 ORS4.44 in BimCraft (lab): the shared Render dialog carries the Background picture group; a two-color picture is
 * chosen and a room rendered: the top corners are the picture and the walls are drawn over it. Keep and Compare are in the same dialog.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-ors444-backdrop.mjs */
// gpu-with: tools/bimcraft-test/mw-bim-harness.mjs tools/bimcraft-test/ifc-fixture.mjs
import { start } from './mw-bim-harness.mjs';
const T = await start('ors444b', 'ors444');
const { page, ok, shot } = T;
page.setDefaultTimeout(60000);
const E = '/assets/apps/bimcraft/dev/';
try {
  await T.newPlan();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js');
    const A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0];
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700, extSide: 'right' }), { label: 'Walls' });
    await new Promise((r) => setTimeout(r, 1500));
  }, E);
  await T.settled(); await page.waitForTimeout(1000);
  await page.click('[data-toolbar] [data-render-open]'); await page.waitForSelector('[data-render-dialog][open]');
  ok(await page.$('[data-render-dialog] [data-render-backdrop] [data-render-backdrop-pick]') !== null, 'BimCraft: the shared Render dialog has the Background picture group');
  const dataUrl = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = 'rgb(200,40,40)'; g.fillRect(0, 0, 200, 300); g.fillStyle = 'rgb(40,40,200)'; g.fillRect(200, 0, 200, 300); return c.toDataURL('image/png'); });
  await page.setInputFiles('[data-render-backdrop-file]', { name: 'two-color.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') });
  await page.waitForFunction(() => /Behind the model: two-color.png/.test(document.querySelector('[data-render-backdrop-note]')?.textContent || ''), null, { timeout: 15000 });
  await page.selectOption('[data-render-size]', 'view'); await page.selectOption('[data-render-quality]', 'draft');
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|Nothing|The background)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 600000 });
  const st = await page.textContent('[data-render-status]'); ok(/^Done/.test(st), 'rendered: ' + st.slice(0, 70));
  const px = await page.evaluate(async () => {
    const img = document.querySelector('[data-render-image]'), bmp = await createImageBitmap(await (await fetch(img.src)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data, at = (fx, fy) => { const i = ((Math.floor(fy * bmp.height) * bmp.width) + Math.floor(fx * bmp.width)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    let other = 0; for (let i = 0; i < d.length; i += 4) { const a = d[i] > d[i + 2]; if (Math.abs(d[i + 1] - 40 * (a ? d[i] / 200 : d[i + 2] / 200)) > 10) other++; }
    return { w: bmp.width, h: bmp.height, tl: at(0.01, 0.01), tr: at(0.99, 0.01), other };
  });
  console.log('    ' + JSON.stringify(px));
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 6);
  ok(near(px.tl, [200, 40, 40]) && near(px.tr, [40, 40, 200]), 'BimCraft: the top corners are the picture');
  ok(px.other > 20, 'the walls are drawn over the picture (' + px.other + ' pixels)');
  await shot('ors444-bim-backdrop');
  ok(!(await page.isDisabled('[data-render-keep]')) && await page.$('[data-render-compare-btn]') !== null && await page.$('[data-render-copy]') !== null, 'BimCraft: Keep, Compare and Copy are in the same dialog');
} catch (e) { T.ok(false, 'script error: ' + (e?.stack || e).toString().slice(0, 700)); }
await T.finish();
