#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-282-1209.mjs: Four views in one picture (MW.282), headless Chromium at /lab/modelcraft (drawn by a software GL, which the window says):
 * File, Export, Four views in one picture; the picture saved and READ BACK: its size, that Front, Right and Top show the model at one scale (the
 * model's width in Front equals its width in Top, its depth in Right equals its depth in Top), that the corner view is drawn, that the model's
 * outline is dark, that See-through leaves the background empty, that clay color is one color, names and scale bars on and off, the assistant's tool.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-282-1209.mjs      Run as root. Shots in tmp/shots/mw-model-1209.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ok, OUT, start } from './mw-1209-lib.mjs';

const { page, ev, frame, shot, finish } = await start();
await page.selectOption('[data-units]', 'm');
await ev(() => {
  const mc = window.modelcraft;
  window.__box([0, 0, 0], [4, 2, 1], 'group', 'mat:brick-red');
  window.__box([0.5, 0.5, 1], [2, 1.5, 2.5], 'group', '#3a6ea5');
  mc.afterHistory(); mc.host.setSel([]);
  document.querySelector('.mc-tools [data-act="extents"]').click();
});
await frame();
const before = await ev(() => ({ ver: window.modelcraft.model.version }));

/** The picture file, read back: pixels as {w, h, data (RGBA)} */
const readBack = async (file) => {
  const b64 = fs.readFileSync(file).toString('base64');
  return ev(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    window.__pic = { w: c.width, h: c.height, d };
    return { w: c.width, h: c.height };
  }, b64);
};
/** The box of the model's pixels (not the background) in a rectangle of the picture. */
const extent = (rect, bgTest = 'white') => ev(({ rect, bgTest }) => {
  const { w, d } = window.__pic;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, dark = 0, n = 0;
  for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) {
    const i = 4 * (y * w + x), r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
    const isBg = bgTest === 'clear' ? a < 20 : (r > 250 && g > 250 && b > 250);
    if (isBg) continue;
    n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (r < 60 && g < 70 && b < 80) dark++;
  }
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, dark, n };
}, { rect, bgTest });

await shot('282-0-view');
// 1: the window
await page.click('.mc-tools [data-export-menu] > summary');
await page.click('.mc-tools [data-export="four-views"]');
await page.waitForSelector('dialog.mc-fv[open]', { timeout: 20000 });
await shot('282-1-window');
ok(await page.isVisible('[data-fv="software"]'), 'the window says there is no graphics card (this computer draws by the processor)');
ok(await page.isDisabled('[data-fv="save"]'), 'Save waits until the picture is made');
const t0 = Date.now();
await page.click('[data-fv="make"]');
await page.waitForSelector('dialog.mc-fv[data-fv-done]', { timeout: 120000 });
console.log('  made in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s: ' + await page.textContent('[data-fv="status"]'));
ok(/1600 × 1200/.test(await page.textContent('[data-fv="status"]')), 'the status says 1600 x 1200 pixels');
ok(await page.isVisible('[data-fv="preview"]') && !(await page.isDisabled('[data-fv="save"]')), 'a preview shows and Save is ready');
await shot('282-2-made');
const dl = async () => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-fv="save"]')]); const f = path.join(OUT, d.suggestedFilename()); await d.saveAs(f); return f; };
let file = await dl();
fs.copyFileSync(file, path.join(OUT, '282-picture-default.png'));
let dim = await readBack(file);
ok(dim.w === 1600 && dim.h === 1200, 'the saved PNG is 1600 x 1200', JSON.stringify(dim));
// the cells (the same arithmetic as four-views.js planViews, read from the picture itself: the grid's two columns and rows)
const m = Math.round(1600 * 0.025), g = Math.round(1600 * 0.015), cw = Math.floor((1600 - 2 * m - g) / 2), ch = Math.floor((1200 - 2 * m - g) / 2);
const pad = Math.round(cw * 0.03), lh = Math.round(ch * 0.075), bh = Math.round(ch * 0.085);
const cell = (cx, cy) => ({ x: m + cx * (cw + g) + pad, y: m + cy * (ch + g) + pad + lh, w: cw - 2 * pad, h: ch - 2 * pad - lh - bh });
const F = await extent(cell(0, 0)), R = await extent(cell(1, 0)), T = await extent(cell(0, 1)), C = await extent({ ...cell(1, 1), h: ch - 2 * pad - lh });
console.log('  extents  front ' + F.w + 'x' + F.h + '  right ' + R.w + 'x' + R.h + '  top ' + T.w + 'x' + T.h + '  corner ' + C.w + 'x' + C.h);
ok(F.n > 5000 && R.n > 3000 && T.n > 5000 && C.n > 5000, 'all four views have the model in them');
ok(Math.abs(F.w - T.w) <= 4, 'one scale: the model is as wide in Front as in Top (4 m)', F.w + ' vs ' + T.w);
ok(Math.abs(R.w - T.h) <= 4, 'one scale: the depth in Right equals the depth in Top (2 m)', R.w + ' vs ' + T.h);
ok(Math.abs(F.h - R.h) <= 4, 'one scale: the height is the same in Front and Right (2.5 m)', F.h + ' vs ' + R.h);
ok(Math.abs(F.w / F.h - 4 / 2.5) < 0.05 && Math.abs(T.w / T.h - 4 / 2) < 0.05, 'the proportions are the model\'s: 4 : 2.5 in Front and 4 : 2 in Top', (F.w / F.h).toFixed(2) + ' ' + (T.w / T.h).toFixed(2));
ok(F.dark > 200 && T.dark > 200 && C.dark > 200, 'a dark outline is drawn round the model and along its edges', [F.dark, T.dark, C.dark].join(' '));
const px = await ev(() => { const { w, d } = window.__pic; const at = (x, y) => [...d.slice(4 * (y * w + x), 4 * (y * w + x) + 4)]; return { corner: at(5, 5), a: at(800, 40) }; });
ok(px.corner.slice(0, 3).every((v) => v === 255), 'the default background is white', JSON.stringify(px.corner));

// 2: names and scale bars off, see-through, clay, perspective off
await page.uncheck('#mc-fv-names'); await page.uncheck('#mc-fv-scaleBar');
await page.selectOption('[data-fv="background"]', 'clear'); await page.selectOption('[data-fv="look"]', 'clay'); await page.uncheck('#mc-fv-persp');
ok(await page.isDisabled('[data-fv="save"]'), 'changing a choice means the picture is made again before saving');
await ev(() => document.querySelector('dialog.mc-fv').removeAttribute('data-fv-done'));
await page.click('[data-fv="make"]');
await page.waitForSelector('dialog.mc-fv[data-fv-done]', { timeout: 120000 });
file = await dl();
fs.copyFileSync(file, path.join(OUT, '282-picture-clay-clear.png'));
dim = await readBack(file);
const a = await ev(() => { const { w, d } = window.__pic; return { corner: d[3], mid: d[4 * (600 * w + 800) + 3] }; });
ok(a.corner === 0, 'See-through: the background has no color at all (alpha 0)', JSON.stringify(a));
const F2 = await ev(() => {
  const { w, h, d } = window.__pic; let n = 0, tinted = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { n++; const r = d[i], g = d[i + 1], b = d[i + 2]; if (Math.abs(r - g) > 30 || Math.abs(g - b) > 40 || Math.abs(r - b) > 45) tinted++; }
  return { n, tinted };
});
console.log('  clay: ' + JSON.stringify(F2));
ok(F2.n > 20000 && F2.tinted / F2.n < 0.02, 'Clay: every material shows in one warm gray (almost no tinted pixels)', JSON.stringify(F2));
const sameScale = await extent(cell(0, 0), 'clear'), sameTop = await extent(cell(0, 1), 'clear');
ok(sameScale.n > 5000, 'without names or bars the views are still there');
await shot('282-3-after-second');

// 3: the model and the undo list are untouched, the view still draws
const after = await ev(() => ({ ver: window.modelcraft.model.version }));
ok(after.ver === before.ver, 'the model did not change (no undo step)', before.ver + ' -> ' + after.ver);
await page.click('dialog.mc-fv [data-key="cancel"]');
ok(!(await page.$('dialog.mc-fv')), 'Close closes the window');
await frame();
await shot('282-4-view-back');

// 4: the command id and the assistant's tool
await ev(() => window.ccInput.run('export.four-views'));
await page.waitForSelector('dialog.mc-fv[open]', { timeout: 10000 });
ok(true, 'the command id opens it (typed commands, command search)');
await page.click('dialog.mc-fv [data-key="cancel"]');
const tool = await ev(async () => {
  const mc = window.modelcraft;
  const reg = await window.__load('agents\\.js');
  return typeof reg.installAgents === 'function';
});
ok(tool, 'agents.js loads with the tool');
const viaApp = await ev(async () => {
  // the same function the assistant tool calls (modelcraft.js hands it to installAgents)
  const { makeFourViews } = await window.__load('four-views-gl\\.js');
  const mc = window.modelcraft;
  const r = await makeFourViews({ view: mc.view, model: mc.model, t: (k) => k, formatLength: (v) => String(v), opts: { size: 0, background: 'white', look: 'materials', corner: 'back-left', persp: true } });
  const b = await r.blob();
  return { w: r.width, h: r.height, bytes: b.size, type: b.type, covered: r.covered };
});
ok(viaApp.w === 1600 && viaApp.type === 'image/png' && viaApp.bytes > 5000 && viaApp.covered > 20000, 'a script gets the PNG back through the same drawing', JSON.stringify(viaApp));
await finish('MW.282');
