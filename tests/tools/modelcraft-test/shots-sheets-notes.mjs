#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
/**
 * shots-sheets-notes.mjs: the pictures of the Sheets help topic's worked example (MW.977): the bundled sample house, a plan cut at
 * 4 ft with the section mark A–A, a dimension chain along the front, a detail callout and a note. Only the sheet is pictured.
 *   tools/gpu-remote/run.sh --session mw977-doc --lab -- tools/modelcraft-test/shots-sheets-notes.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw977-doc');
fs.mkdirSync(OUT, { recursive: true });
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2, locale: 'en-US', serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('modelcraft.tour', 'skipped'); } catch {} });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(BASE + '/lab/modelcraft?shot=1&workspace=pro-cad1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  const ev = (fn, a) => page.evaluate(fn, a);
  const settled = async () => {
    await page.waitForTimeout(400);
    await page.waitForFunction(() => { const e = document.querySelector('[data-sheets-view]'); return e && !e.dataset.busy; }, null, { timeout: 60000 });
    await page.waitForTimeout(400);
  };
  await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const base = (Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js').replace(/model\.js.*$/, '');
    window.__notes = await import(base + 'sheet-notes.js');
    const mc = window.modelcraft, m = mc.model;
    m.load(await (await fetch(base + 'samples/modelcraft-house.modelcraft')).json());
    mc.afterHistory(); mc.host.setSel([]);
    const b = m.bbox(), c = [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2);
    const style = () => structuredClone(mc.view.style);
    const front = { name: 'Front', cam: { eye: [c[0], -60, c[2]], target: [c[0], c[1], c[2]], fov: 35, persp: false }, style: style(), vis: m.captureVis() };
    m.change('cross cut', (x) => { x.addSection([5.5, c[1], 0], [1, 0, 0], 'A'); });
    const cross = { name: 'Cross', cam: { eye: [60, c[1], c[2]], target: [c[0], c[1], c[2]], fov: 35, persp: false }, style: style(), vis: m.captureVis() };
    m.change('scenes', (x) => { x.scenes = [front, cross]; x.activeSection = null; }, []);
    mc.afterHistory(); mc.host.changed(); mc.view.invalidate();
  });
  const workspace = await ev(() => {
    const s = document.querySelector('[data-workspace]');
    s.value = 'sheets'; s.dispatchEvent(new Event('change', { bubbles: true }));
    return s.value;
  });
  console.log('workspace', workspace);
  await settled();
  const press = async (sh) => { await ev((sh) => document.querySelector('[data-sh="' + sh + '"]').click(), sh); await settled(); };
  const fill = async (sh, v) => { await ev(([sh, v]) => { const i = document.querySelector('[data-sh="' + sh + '"]'); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, [sh, v]); await settled(); };
  const addView = async (src, scale) => { await fill('add-src', src); await fill('add-style', 'hidden'); await fill('add-scale', String(scale)); await press('add'); };
  await press('new'); await addView('scene:Front', 50); await fill('x', '165'); await fill('y', '120');
  await press('new'); await addView('scene:Cross', 50);
  await ev(() => document.querySelector('[data-sh-sheet="s1"]').click()); await settled();
  const picture = async (name) => {
    const s = await page.locator('.mc-sheets-page > svg').boundingBox();
    await page.mouse.click(s.x + s.width * 0.1, s.y + s.height * 0.9); await settled();   // nothing chosen: no selection frame
    await page.mouse.move(2, 2);
    await page.locator('.mc-sheets-page > svg').screenshot({ path: path.join(OUT, name + '.png') });
    console.log('picture', name, await ev(() => [...document.querySelectorAll('.mc-sheets-page [data-caption], .mc-sheets-page [data-length]')].map((e) => e.textContent).join(' | ')));
  };
  await picture('1');

  const at = (p) => ev((p) => {
    const m = window.modelcraft.model, sheet = m.sheets.list[0], view = sheet.views[0];
    const [x, y] = window.__notes.viewMap(m, m.sheets, sheet, view).toPage(p);
    const svg = document.querySelector('.mc-sheets-page > svg'), b = svg.getBoundingClientRect(), k = b.width / svg.viewBox.baseVal.width;
    return [b.left + x * k, b.top + y * k];
  }, p);
  const click = async (p, off = [0, 0]) => { const [x, y] = await at(p); await page.mouse.click(x + off[0], y + off[1]); await page.waitForTimeout(150); };
  await ev(() => document.querySelector('[data-sh-view="v1"]').click()); await settled();
  await press('add-chain');
  for (const p of [[1.5, 1.5, 0.25], [3, 1.45, 0.6], [4.4, 1.45, 0.6], [6.2, 1.45, 0.25], [7.3, 1.45, 0.25], [9.5, 1.5, 0.25]]) await click(p, [1, -1]);
  await press('note-finish');
  await fill('off-n1', process.env.DOC_OFF || '22');
  await picture('2');
  await press('add-callout');
  await click([3, 1.45, 2.2], [1, 1]); await click([3.5, 1.45, 2.2]); await settled();
  await ev(() => document.querySelector('[data-sh-view="v1"]').click()); await settled();
  await fill('note-new-text', 'Front door');
  await press('add-note');
  await click([7.3, 1.45, 2.45], [-1, 1]); await click([10.1, 1.45, 4.7]); await settled();
  await picture('3');
} finally { await browser.close(); }
