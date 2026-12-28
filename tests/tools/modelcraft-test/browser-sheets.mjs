#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
/**
 * browser-sheets.mjs: the Sheets workspace (0.16) at /lab/modelcraft. The sample house: an A3 sheet with the scene "Front" at 1:100 in
 * hidden line and the scene "Perspective" shaded; captions, true size, a wall moved and both views following; title block fields and a
 * second sheet numbering itself; move by drag and keys; save, reload, open; print and SVG.
 *   tools/gpu-remote/run.sh --session mw976 --lab -- tools/modelcraft-test/browser-sheets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { notesChecks } from './browser-sheets-notes.mjs';
import { exportChecks } from './browser-sheets-export.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw976');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d !== '' ? '  [' + d + ']' : '')); };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const page = await ctx.newPage();
  const limited = (m) => /status of 429/.test(m.text()) && /\/api\/(account\/library-session|library\/connect-auto)/.test(m.location().url);
  page.on('console', (m) => { if (m.type() === 'error' && !limited(m) && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  const ready = async () => {
    await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
    await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  };
  const asked = [];
  page.on('request', (r) => asked.push(r.url()));
  const has = (name) => asked.some((u) => u.includes('/modelcraft/dev/' + name));
  await ready();
  console.log(await machine(page));
  ok(!['ws-sheets.js', 'sheetlist.js', 'sheet-views.js', 'io/sheet-pdf.js', 'report/pdf-font.js'].some(has), 'a start does not load the Sheets code (it comes when Sheets is opened)');
  const ev = (fn, a) => page.evaluate(fn, a);
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const settled = async () => {
    await page.waitForTimeout(250);
    await page.waitForFunction(() => { const e = document.querySelector('[data-sheets-view]'); return e && !e.dataset.busy; }, null, { timeout: 60000 });
    await page.waitForTimeout(150);
  };
  const views = () => ev(() => [...document.querySelectorAll('.mc-sheets-page [data-view]')].map((g) => {
    const s = g.querySelector('svg'), img = s.querySelector('image');
    return { id: g.dataset.view, caption: g.querySelector('[data-caption]').textContent, w: +s.getAttribute('width'), h: +s.getAttribute('height'), x: +s.getAttribute('x'), y: +s.getAttribute('y'),
      paths: s.querySelectorAll('path').length, image: img ? img.getAttribute('href').length : 0, body: s.innerHTML };
  }));
  const field = (k) => ev((k) => document.querySelector('.mc-sheets-page [data-field="' + k + '"]')?.textContent, k);
  const set = async (sh, value) => { await page.fill('[data-sh="' + sh + '"]', value); await page.press('[data-sh="' + sh + '"]', 'Enter'); await settled(); };

  // the sample house with two scenes: Front (parallel) and Perspective
  const info = await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const url = Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js';
    const j = await (await fetch(url.replace(/model\.js.*$/, 'samples/modelcraft-house.modelcraft'))).json();
    const mc = window.modelcraft;
    mc.model.load(j);
    mc.afterHistory(); mc.host.setSel([]);
    const b = mc.model.bbox(), cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    const persp = { eye: [cx + 14, b.min[1] - 16, cz + 8], target: [cx, (b.min[1] + b.max[1]) / 2, cz], fov: 35, persp: true };
    const front = { eye: [cx, -60, cz], target: [cx, 0, cz], fov: 35, persp: false };
    mc.model.change('scenes', (m) => { m.scenes = [{ name: 'Front', cam: front }, { name: 'Perspective', cam: persp }].map((s) => ({ ...s, style: structuredClone(mc.view.style), vis: m.captureVis() })); }, []);
    mc.cam.set(persp); mc.host.changed(); mc.view.invalidate();
    return { w: b.max[0] - b.min[0], h: b.max[2] - b.min[2] };
  });
  await page.waitForTimeout(600); await shot('0-model');

  // the Sheets workspace
  await page.selectOption('[data-workspace]', 'sheets');
  await settled();
  ok(await page.isVisible('[data-sheets-view]'), 'the Sheets workspace opens over the view');
  await page.click('[data-sh="new"]'); await settled();
  await page.selectOption('[data-sh="add-src"]', 'scene:Front');
  await page.selectOption('[data-sh="add-style"]', 'hidden');
  await page.fill('[data-sh="add-scale"]', '100'); await page.press('[data-sh="add-scale"]', 'Enter');
  await page.click('[data-sh="add"]'); await settled();
  await page.selectOption('[data-sh="add-src"]', 'scene:Perspective');
  await page.selectOption('[data-sh="add-style"]', 'shaded');
  await page.click('[data-sh="add"]'); await settled();
  let v = await views();
  ok(v.length === 2, 'two views on the sheet', v.length);
  ok(v[0]?.caption === 'Front, 1:100' && v[1]?.caption === 'Perspective, not to scale', 'captions state the scale', v.map((x) => x.caption).join(' | '));
  ok(v[0]?.paths > 3 && !v[0].image, 'Front is a hidden-line drawing (vectors)', v[0]?.paths);
  ok(v[1]?.image > 20000, 'Perspective is a shaded picture', v[1]?.image);
  ok(Math.abs(v[0].w - (info.w * 10 + 1)) < 0.2 && Math.abs(v[0].h - (info.h * 10 + 1)) < 0.2, 'Front measures 1:100 on the page', `${v[0].w.toFixed(2)} x ${v[0].h.toFixed(2)} mm for ${info.w} x ${info.h} m`);
  const sv = await ev(() => { const s = document.querySelector('.mc-sheets-page > svg'); return { vb: s.getAttribute('viewBox'), block: s.querySelector('[data-block]')?.dataset.block }; });
  ok(sv.vb === '0 0 420 297' && sv.block === 'a', 'A3 page with the A-series title block', sv.vb + ' ' + sv.block);
  // the picture is not blank
  const colors = await ev(async () => {
    const href = document.querySelector('.mc-sheets-page image').getAttribute('href');
    const img = new Image(); img.src = href; await img.decode();
    const c = document.createElement('canvas'); c.width = 120; c.height = 90; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 120, 90);
    const d = g.getImageData(0, 0, 120, 90).data, set = new Set();
    for (let i = 0; i < d.length; i += 4) set.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
    return { n: set.size, corner: [d[0], d[1], d[2]].join() };
  });
  ok(colors.n > 5 && colors.corner === '255,255,255', 'the shaded picture has the house on white', JSON.stringify(colors));
  ok(await ev(() => !window.modelcraft.model.redoStack.length && window.modelcraft.view.scene.background.getHexString() !== 'ffffff' || document.documentElement.dataset.space !== 'model'), 'the 3D view keeps its own colors');
  await shot('1-sheet');

  // move a wall in the model: both update
  const before = await views();
  await page.selectOption('[data-workspace]', 'model');
  ok(!(await page.$('[data-sheets-view]')), 'leaving Sheets gives the 3D view back');
  await ev(() => {
    const mc = window.modelcraft, m = mc.model;
    const [id] = [...m.root.insts].find(([, x]) => m.def(x.def).name === 'Walls');
    m.change('move wall', (mm) => { const i = mm.root.insts.get(id); i.m = i.m.slice(); i.m[12] += 10; }, []);
    mc.afterHistory();
  });
  await page.waitForTimeout(500); await shot('2-model-moved');
  await page.selectOption('[data-workspace]', 'sheets'); await settled();
  const after = await views();
  ok(after[0].body !== before[0].body, 'Front follows the moved wall');
  ok(after[1].body !== before[1].body, 'Perspective follows the moved wall');
  ok(Math.abs(after[0].w - before[0].w) > 1, 'Front grew with the wall moved 10 m aside', before[0].w.toFixed(2) + ' -> ' + after[0].w.toFixed(2));
  await shot('3-sheet-after');

  // title block
  ok((await field('project'))?.length > 0 && (await field('number')) === 'S-01 (1 of 1)', 'project name and sheet number shown', (await field('project')) + ' / ' + (await field('number')));
  await set('project', 'Lake house');
  await set('title', 'Elevations');
  ok((await field('project')) === 'Lake house' && (await field('title')) === 'Elevations', 'title fields edit');
  ok((await field('scale')) === '1:100', 'title block scale', await field('scale'));
  await page.click('[data-sh="new"]'); await settled();
  ok((await field('number')) === 'S-02 (2 of 2)' && (await field('project')) === 'Lake house', 'a second sheet numbers itself', await field('number'));
  await page.selectOption('[data-sh="size"]', 'ANSI B'); await settled();
  ok(await ev(() => document.querySelector('.mc-sheets-page > svg').getAttribute('viewBox') === '0 0 431.8 279.4' && !!document.querySelector('.mc-sheets-page [data-block="us"]')), 'Tabloid takes the bottom-strip title block');
  await page.selectOption('[data-sh="add-src"]', 'std:top');
  await page.selectOption('[data-sh="add-style"]', 'dashed');
  await page.click('[data-sh="add"]'); await settled();
  ok((await views())[0]?.caption === 'Top, 1:100', 'a standard view goes on a sheet with no scene', (await views())[0]?.caption);
  await shot('4-tabloid');

  // move: drag and arrow keys
  const p0 = (await views())[0];
  const box = await (await page.$('.mc-sheets-page [data-view] [data-hit]')).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2 + 40, { steps: 6 }); await page.mouse.up(); await settled();
  const p1 = (await views())[0];
  ok(p1.x > p0.x + 20 && p1.y > p0.y + 8, 'a view moves by dragging', `${(p1.x - p0.x).toFixed(1)}, ${(p1.y - p0.y).toFixed(1)} mm`);
  await page.focus('[data-sheets-view]'); await page.keyboard.press('Shift+ArrowLeft'); await settled();
  const p2 = (await views())[0];
  ok(Math.abs(p1.x - p2.x - 10) < 0.05, 'and by the arrow keys', (p1.x - p2.x).toFixed(2));
  await page.keyboard.press('Control+z'); await settled();
  ok(Math.abs((await views())[0].x - p1.x) < 0.05, 'Undo puts it back');
  ok(await page.isVisible('[data-sh="picked"]'), 'the chosen view has its settings in the panel');

  // save, reload, open
  // the sheet list is windowed: scroll the panel back to it
  await ev(() => document.querySelector('[data-sh="new"]').scrollIntoView());
  await page.click('[data-sh-sheet="s1"]'); await settled();
  const kept = await ev(() => JSON.stringify(window.modelcraft.model.sheets));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.keyboard.press('Control+s')]);
  const file = path.join(OUT, 'sheets.modelcraft');
  await dl.saveAs(file);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(saved.version === 4 && saved.sheets?.list.length === 2, 'the saved file holds both sheets (version 4)', saved.version);
  await ready();
  ok(await ev(() => window.modelcraft.model.sheets.list.length === 0), 'a new page has no sheets');
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), page.keyboard.press('Control+o')]);
  await fc.setFiles(file);
  await page.waitForFunction(() => window.modelcraft.model.sheets.list.length === 2, null, { timeout: 30000 });
  ok(await ev((k) => JSON.stringify(window.modelcraft.model.sheets) === k, kept), 'reopened: the sheets are back as saved');
  await page.selectOption('[data-workspace]', 'sheets'); await settled();
  const re = await views();
  ok(re.length === 2 && re[0].caption === 'Front, 1:100' && (await field('project')) === 'Lake house', 'and drawn again', re.map((x) => x.caption).join(' | '));
  await shot('5-reopened');

  // out: SVG and print
  const [sd] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-sh="svg"]')]);
  const svgFile = path.join(OUT, sd.suggestedFilename());
  await sd.saveAs(svgFile);
  const svg = fs.readFileSync(svgFile, 'utf8');
  ok(svg.includes('Lake house') && svg.includes('width="420mm"') && svg.includes('data-view="v1"'), 'Save SVG: the page in millimeters', sd.suggestedFilename());
  await ev(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.click('[data-sh="print"]');
  await page.waitForFunction(() => window.__printed === 1, null, { timeout: 60000 });
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true }).catch((e) => { console.log('  (no page.pdf here: ' + e.message.split('\n')[0] + ')'); return null; });
  if (pdf) {
    fs.writeFileSync(path.join(OUT, 'sheets.pdf'), pdf);
    const boxes = [...pdf.toString('latin1').matchAll(/MediaBox \[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((m) => Math.round(m[1] * 25.4 / 72) + 'x' + Math.round(m[2] * 25.4 / 72));
    ok(boxes.length === 2 && boxes[0] === '420x297' && boxes[1] === '432x279', 'print: one page per sheet at its own size', boxes.join(' '));
  }
  await page.emulateMedia({ media: 'screen' });
  await ev(() => window.dispatchEvent(new Event('afterprint')));
  ok(await ev(() => !document.querySelector('.mc-sheets-print')), 'the print copy is gone afterwards');
  await notesChecks({ page, ok, shot, settled, ready, OUT });
  await exportChecks({ ctx, page, ok, shot, settled, ready, OUT });
  ok(!errors.length, 'no page errors', errors.slice(0, 4).join(' / '));
} catch (e) {
  ok(false, 'run stopped', e.message.split('\n')[0]);
  console.log(errors.slice(0, 6).join('\n'));
  for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: path.join(OUT, 'stopped.png') }).catch(() => {});
} finally {
  await browser.close();
}
console.log(pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
