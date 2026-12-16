#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw832.mjs — /lab/cadcraft: Settings › Highlight. Colors, width, strength and soft edge of the hover highlight,
 * selected objects and grips, read as pixels of the overlay; hatches; paper space and block editing; reload, bad stored
 * values and Reset. The standard look against the one before the build: browser-mw832-look.mjs.
 *   tools/gpu-remote/run.sh --session mw832 --lab -- tools/cadcraft-test/browser-mw832.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';
const SHOTS = path.resolve('tmp/shots/mw832');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
setTimeout(() => { console.log('watchdog: stopped; ' + pass + ' passed, ' + fail + ' failed'); process.exit(2); }, 240000).unref?.();
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
  const problems = [];
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  const T = (ms = 300) => page.waitForTimeout(ms);
  const ready = async () => { await page.waitForFunction(() => !!window.cadcraft?.commands); await T(1000); await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); };
  await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
  await ready();
  console.log('  on ' + await machine(page));
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await T(250); };
  const draw = async () => {
    const ids = await page.evaluate(() => {
      const { doc, view } = window.cadcraft;
      let ids;
      doc.change('test objects', () => {
        const add = (e) => doc.add({ layer: '0', color: null, ...e }).id;
        ids = { line: add({ type: 'line', x1: -100, y1: 35, x2: 100, y2: 35 }), circle: add({ type: 'circle', cx: -60, cy: -10, r: 30 }),
          hatch: add({ type: 'hatch', loops: [[0, -40, 60, -40, 60, 20, 0, 20]], pattern: 'ANSI31', pscale: 3, pangle: 0, solid: false }) };
      });
      view.cx = 0; view.cy = 0; view.zoom = 4; view.invalidate(true);
      return ids;
    });
    await T(900);
    return ids;
  };
  let ids = await draw();
  // page coordinates of a world point, and the overlay's pixel there (dx, dy in pane pixels)
  const at = (x, y) => page.evaluate(([x, y]) => { const v = window.cadcraft.view, s = v.toScreen(x, y), r = v.over.getBoundingClientRect(); return { x: r.left + v.x0 + s.x, y: r.top + v.y0 + s.y }; }, [x, y]);
  const px = (x, y, dx = 0, dy = 0) => page.evaluate(([x, y, dx, dy]) => { const v = window.cadcraft.view, s = v.toScreen(x, y), d = v.dpr; const p = v.over.getContext('2d').getImageData(Math.round((v.x0 + s.x + dx) * d), Math.round((v.y0 + s.y + dy) * d), 1, 1).data; return [p[0], p[1], p[2], p[3]]; }, [x, y, dx, dy]);
  const move = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x - 3, p.y); await page.mouse.move(p.x, p.y, { steps: 3 }); await T(500); };
  const click = async (x, y) => { await move(x, y); const p = await at(x, y); await page.mouse.down(); await page.mouse.up(); await T(600); };
  const away = () => move(-5, -48);
  const like = (p, rgb, a, tol = 14, atol = 14) => p[3] > 0 && rgb.every((v, i) => Math.abs(p[i] - v) <= tol) && (a == null || Math.abs(p[3] - a) <= atol);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('cadcraft.settings') || '{}').highlight || null);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const ORANGE = [255, 136, 0], MAGENTA = [255, 0, 255], GREEN = [0, 255, 0], CYAN = [0, 255, 255], YELLOW = [255, 255, 0];

  console.log('== 0: the standard look, and a pattern hatch today');
  await move(-30, 35);
  let p = await px(30, 35);
  ok(p[3] > 90 && p[3] < 140 && (await px(30, 35, 0, 3))[3] === 0, 'standard hover: a 3 px stroke at 45 %', String(p));

  console.log('== 1: HIGHLIGHT and the settings search; hover orange, width 8, strength 80');
  await away(); await typeCmd('HIGHLIGHT'); await T(700);
  const sec = page.locator('[data-cc-highlight-set]');
  ok(await sec.isVisible(), 'HIGHLIGHT opens Settings at the Highlight section');
  await shot('settings');
  const search = page.locator('dialog[data-app-settings] [data-settings-search]').first();
  if (await search.count()) { await search.fill('highlight width'); await T(500); ok(await sec.isVisible(), 'the settings search finds it'); await search.fill(''); await T(300); } else ok(false, 'the settings search box is there');
  const color = async (key, hex) => {
    await page.click(`[data-hl-color="${key}"]`); await T(300);
    await page.fill('[data-color-dialog] [data-cd-hex]', hex); await T(100);
    await page.click('[data-color-dialog] [data-cd-ok]'); await T(300);
  };
  await page.click('[data-hl-color="hover"]'); await T(300);
  ok(await page.locator('[data-color-dialog] [data-cd-pane="true"]').isVisible(), 'a swatch opens the color dialog on its true color page');
  await page.click('[data-color-dialog] [data-cd-cancel]'); await T(200);
  await color('hover', '#ff8800');
  const range = async (name, v) => { await page.locator(`input[name="${name}"]`).evaluate((i, v) => { i.value = String(v); i.dispatchEvent(new Event('input', { bubbles: true })); }, v); await T(150); };
  await range('ccHlWidth', 8); await range('ccHlStrength', 80);
  await shot('settings-chosen');
  const closeSettings = async () => { await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await T(500); };
  await closeSettings();
  await move(-30, 35);
  p = await px(30, 35, 0, 3);
  ok(like(p, ORANGE, 204), 'over the line: a wide orange halo, at once', String(p));
  ok((await px(30, 35, 0, 7))[3] === 0, 'soft edge off: nothing 7 px from the line');
  await shot('hover-orange');

  console.log('== 2: selected magenta, grips green, under the pointer cyan, picked yellow');
  await away(); await typeCmd('HIGHLIGHT'); await T(700);
  await color('sel', '#ff00ff'); await color('grip', '#00ff00'); await color('gripHot', '#00ffff'); await color('gripPick', '#ffff00');
  await closeSettings();
  const on = [-60 + 30 * Math.SQRT1_2, -10 + 30 * Math.SQRT1_2];
  await click(on[0], on[1]); await away();
  ok(await page.evaluate((id) => window.cadcraft.host.selection.has(id), ids.circle), 'the circle is picked');
  const low = [-60 - 30 * Math.SQRT1_2, -10 - 30 * Math.SQRT1_2];
  p = await px(low[0], low[1]);
  ok(like(p, MAGENTA), 'the picked circle is magenta', String(p));
  p = await px(-30, -10, 2, 2);
  ok(like(p, GREEN, 255), 'its grips are green', String(p));
  await move(-30, -10);
  p = await px(-30, -10, 2, 2); const other = await px(-60, -10, 2, 2);
  ok(like(p, CYAN, 255) && like(other, GREEN, 255), 'the grip under the pointer is cyan, the others stay green', String([p, other]));
  await shot('grip-under');
  await page.mouse.down(); await page.mouse.up(); await T(400);
  await move(-18, -30);
  p = await px(-30, -10, 2, 2);
  ok(like(p, YELLOW, 255), 'the picked grip is yellow', String(p));
  await shot('grip-picked');
  await page.keyboard.press('Escape'); await T(300); await page.keyboard.press('Escape'); await T(400);

  console.log('== 3: a hatch');
  await move(30, 20);
  p = await px(45, 20, 0, 3); const inside = await px(45, 5);
  ok(like(p, ORANGE, null, 14), 'over the hatch edge: its boundary is highlighted', String(p));
  ok(inside[3] > 20 && inside[3] < 90 && inside[0] > 200 && inside[2] < 40, 'and it has a faint fill', String(inside));
  await shot('hatch-hover');
  await click(30, 20); await away();
  p = await px(45, 5);
  ok(p[3] > 10 && p[3] < 80 && p[0] > 200 && p[2] > 200 && p[1] < 60, 'a selected hatch: a faint magenta fill', String(p));
  await shot('hatch-selected');
  await page.keyboard.press('Escape'); await T(400);

  console.log('== 4: soft edge, reload');
  await typeCmd('HIGHLIGHT'); await T(700); await page.check('input[name="ccHlSoft"]'); await closeSettings();
  await move(-30, 35);
  p = await px(30, 35, 0, 7);
  ok(p[3] > 30 && p[3] < 120 && like(p, ORANGE, null, 16), 'soft edge on: a wider, fainter rim', String(p));
  await shot('hover-soft');
  const want = { hover: '#ff8800', sel: '#ff00ff', grip: '#00ff00', gripHot: '#00ffff', gripPick: '#ffff00', width: 8, strength: 80, soft: true };
  ok(JSON.stringify(await stored()) === JSON.stringify(want), 'stored in cadcraft.settings', JSON.stringify(await stored()));
  await page.reload({ waitUntil: 'networkidle' }); await ready();
  ids = await draw();
  await move(-30, 35);
  ok(like(await px(30, 35, 0, 3), ORANGE, null) && (await px(30, 35, 0, 7))[3] > 30, 'after a reload the choices are kept', String(await px(30, 35, 0, 3)));

  await page.emulateMedia({ forcedColors: 'active' }); await away(); await move(-30, 35);
  p = await px(30, 35);
  ok(p[3] > 0 && !like(p, ORANGE, null, 40) && (await px(30, 35, 0, 3))[3] === 0, 'Windows high contrast: the standard stroke in the theme color', String(p));
  await page.emulateMedia({ forcedColors: 'none' });
  const poly = await page.evaluate(() => {
    const { doc, view, host } = window.cadcraft;
    let id;
    doc.change('poly', () => { id = doc.add({ type: 'poly', layer: '0', color: null, closed: false, pts: [{ x: -90, y: 10, b: 0 }, { x: -50, y: 10, b: 0 }] }).id; });
    host.setSelection(new Set([id])); view.invalidate(); return id;
  });
  await away(); await T(500);
  p = await px(-70, 10, 3, 1);
  ok(!!poly && like(p, GREEN, 255), 'the bar grip of a polyline side is green', String(p));
  await page.keyboard.press('Escape'); await T(300);
  console.log('== 5: paper space and block editing');
  await away(); await typeCmd('LAYOUT'); await typeCmd(''); await typeCmd(''); await T(1500);
  const paper = await page.evaluate(() => {
    const { doc, view } = window.cadcraft;
    if (!doc.layouts.length) return null;
    doc.setSpace(doc.layouts[0].name);
    doc.change('sheet line', () => doc.add({ type: 'line', layer: '0', color: null, x1: -100, y1: 35, x2: 100, y2: 35 }));
    view.cx = 0; view.cy = 0; view.zoom = 4; view.invalidate(true);
    return doc.layout?.name || null;
  });
  await T(1200);
  if (paper) { await move(-30, 35); p = await px(30, 35, 0, 3); ok(like(p, ORANGE, null), 'on a sheet the hover highlight is the same', String(p)); await shot('paper'); }
  else ok(false, 'a sheet was made');
  await page.keyboard.press('Escape');
  await page.evaluate((id) => { const { doc, view, host } = window.cadcraft; doc.setSpace(null); view.cx = 0; view.cy = 0; view.zoom = 4; view.invalidate(true); host.setSelection(new Set([id])); }, ids.line);
  await T(600);
  await away(); await typeCmd('BLOCK'); await typeCmd('mwblk'); await typeCmd('0,0'); await T(800);
  await typeCmd('BEDIT'); await typeCmd('mwblk'); await T(1200);
  const editing = await page.evaluate(() => { const { doc, view } = window.cadcraft; view.cx = 0; view.cy = 30; view.zoom = 4; view.invalidate(true); return !!doc.blockEdit && [...doc.space.values()].some((e) => e.type === 'line'); });
  await T(900);
  if (editing) { await move(-30, 35); p = await px(30, 35, 0, 3); ok(like(p, ORANGE, null), 'inside block editing the hover highlight is the same', String(p)); await shot('bedit'); }
  else ok(false, 'the block editor opened with the line in it', await page.evaluate(() => (document.querySelector('.cc-history')?.textContent || '').slice(-300)));

  console.log('== 6: a bad stored value, and Reset');
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('cadcraft.settings')); s.highlight = { hover: 'javascript:alert(1)', sel: '#ff00ff', width: 500, strength: 80 }; localStorage.setItem('cadcraft.settings', JSON.stringify(s)); });
  await page.reload({ waitUntil: 'networkidle' }); await ready();
  const got = await page.evaluate(() => window.cadcraft.view.highlight);
  ok(got.hover === '' && got.width === 2 && got.sel === '#ff00ff' && got.strength === 80, 'a color that is not one and a width of 500 are ignored', JSON.stringify(got));
  await typeCmd('HIGHLIGHT'); await T(700); await page.click('[data-hl-reset]'); await T(400);
  ok(JSON.stringify(await stored()) === JSON.stringify({ hover: '', sel: '', grip: '', gripHot: '', gripPick: '', width: 2, strength: 45, soft: false }), 'Reset puts the standard back', JSON.stringify(await stored()));
  await shot('settings-reset'); await closeSettings();
  ids = await draw();
  await move(-30, 35);
  p = await px(30, 35);
  ok(p[3] > 90 && p[3] < 140 && (await px(30, 35, 0, 3))[3] === 0, 'and the standard hover is back', String(p));
  ok(problems.length === 0, 'no page or console errors', problems.join(' | ').slice(0, 600));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
