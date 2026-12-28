#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-refpic-tone.mjs: MW.1254: Brightness and Contrast of a reference picture in the real ModelCraft page (/lab/modelcraft): the view,
 * the file, undo, lock, Reset.
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/modelcraft-test/browser-refpic-tone.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'tmp/shots/mc-refpic-tone');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const browser = await launch({ webgl: true });
const errs = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
  const fresh = async () => {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU|status of 429/.test(m.text())) errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.modelcraft?.model);
    await page.waitForTimeout(500);
    return page;
  };
  let page = await fresh();
  const dark = path.join(OUT, 'dark.png');
  fs.writeFileSync(dark, Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = 'rgb(30,45,60)'; g.fillRect(0, 0, 200, 300); g.fillStyle = 'rgb(90,105,120)'; g.fillRect(200, 0, 200, 300); return c.toDataURL('image/png'); })).split(',')[1], 'base64'));
  await page.evaluate(() => { const d = document.querySelector('details[data-view-menu]'); if (d) d.open = true; });
  await page.click('[data-refpic-menu]');
  await page.waitForSelector('[data-refpic-panel]');
  await page.setInputFiles('[data-refpic-file]', dark);
  await page.waitForFunction(() => window.modelcraft.refpics.group.children[0]?.material.map, null, { timeout: 20000 });
  await page.waitForTimeout(800);
  const one = () => page.evaluate(() => window.modelcraft.refpics.pics()[0]);
  const P0 = await one();
  // the two halves of what the texture draws
  const tex = () => page.evaluate(() => { const i = window.modelcraft.refpics.group.children[0].material.map.image; const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [[100, 150], [300, 150]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3)); });
  // the mean light of the 3D view as it is on the screen
  const screen = async () => {
    const box = await page.locator('canvas').first().boundingBox();
    const png = (await page.screenshot({ clip: box })).toString('base64');
    return page.evaluate(async (b) => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k] + d[k + 1] + d[k + 2]; return s / (d.length / 4); }, png);
  };
  const order = await page.evaluate(() => [...document.querySelectorAll('[data-refpic-row] [data-refpic]')].map((e) => e.dataset.refpic).join());
  ok(order.includes('opacity,brightness,contrast,tone-reset,width'), 'the three controls stand under the see-through slider: ' + order);
  const rows = await page.evaluate(() => [...document.querySelectorAll('.rp-tone')].map((l) => { const a = l.querySelector('input').getBoundingClientRect(), b = l.querySelector('output').getBoundingClientRect(); return Math.abs((a.top + a.bottom) - (b.top + b.bottom)) / 2; }));
  ok(rows.length === 2 && rows.every((d) => d < 6) && !/\bnull\b/.test(await page.textContent('[data-refpic-panel]')), 'each slider and its number on one line, no stray text in the panel ' + JSON.stringify(rows));
  await page.evaluate(() => { for (const b of document.querySelectorAll('button[aria-label="Close"], .cc-guide button[aria-label], dialog[open] .btn-close')) b.click(); });
  const s0 = await screen(), t0 = await tex();
  await page.locator('[data-refpic="brightness"]').fill('40');
  await page.waitForTimeout(800);
  const s40 = await screen(), t40 = await tex();
  ok((await one()).brightness === 40 && Math.abs(t40[0][0] - 81) <= 1 && Math.abs(t40[1][2] - 171) <= 1, 'Brightness 40: 51 levels lighter in the texture ' + JSON.stringify([t0, t40]));
  ok(s40 > s0 + 1, `and lighter on the screen (${s0.toFixed(1)} -> ${s40.toFixed(1)})`);
  await page.screenshot({ path: path.join(OUT, 'mc-bright40.png') });
  await page.locator('[data-refpic="contrast"]').fill('-30');
  await page.waitForTimeout(500);
  const t30 = await tex();
  ok((await one()).contrast === -30 && Math.abs((t30[1][0] - t30[0][0]) - 42) <= 1, 'Contrast -30: flatter ' + JSON.stringify(t30));
  ok((await one()).data === P0.data, 'the stored picture data is byte-equal');
  const fileJson = await page.evaluate(() => window.modelcraft.file());
  const kept = fileJson.addons?.refpics?.list?.[0];
  ok(kept?.brightness === 40 && kept?.contrast === -30 && kept?.data === P0.data, 'saved in the file: 40, -30, the same data');
  const f = path.join(OUT, 'tone.modelcraft'); fs.writeFileSync(f, JSON.stringify(fileJson));
  await page.click('[data-refpic-undo]'); await page.waitForTimeout(400);
  const u1 = await one();
  await page.click('[data-refpic-undo]'); await page.waitForTimeout(400);
  const u2 = await one();
  ok(u1.brightness === 40 && !u1.contrast && !u2.brightness && !u2.contrast && JSON.stringify(await tex()) === JSON.stringify(t0), 'Undo picture change: one slider step at a time, back to the picture as added');
  await page.close();
  page = await fresh();
  await page.setInputFiles('[data-file-open]', f);
  await page.waitForFunction(() => window.modelcraft.refpics?.group.children[0]?.material.map, null, { timeout: 20000 });
  await page.waitForTimeout(1000);
  const back = await one();
  ok(back.brightness === 40 && back.contrast === -30 && back.data === P0.data && JSON.stringify(await tex()) === JSON.stringify(t30), 'opened again: 40 and -30, drawn so, the data byte-equal');
  await page.evaluate(() => { const d = document.querySelector('details[data-view-menu]'); if (d) d.open = true; });
  await page.click('[data-refpic-menu]');
  await page.waitForSelector('[data-refpic="brightness"]');
  ok(await page.inputValue('[data-refpic="brightness"]') === '40' && await page.inputValue('[data-refpic="contrast"]') === '-30', 'the sliders stand there');
  await page.click('[data-refpic="lock"]'); await page.waitForTimeout(300);
  ok(await page.locator('[data-refpic="brightness"]').isDisabled() && await page.locator('[data-refpic="contrast"]').isDisabled() && await page.locator('[data-refpic="tone-reset"]').isDisabled(), 'locked: both sliders and Reset are off');
  await page.click('[data-refpic="lock"]'); await page.waitForTimeout(300);
  await page.click('[data-refpic="tone-reset"]'); await page.waitForTimeout(500);
  const z = await one();
  ok(!('brightness' in z) && !('contrast' in z) && JSON.stringify(await tex()) === JSON.stringify(t0), 'Reset: 0 and 0, the picture as it was added');
  await page.screenshot({ path: path.join(OUT, 'mc-reset.png') });
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
