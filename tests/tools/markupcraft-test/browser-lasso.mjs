#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-lasso.mjs: MarkupCraft's lasso selection in the real lab page (lasso-core.js wired into Select, 2026-12-04).
 * Press and drag on an empty spot with Select: right first = markups wholly inside, left first = inside or touching,
 * Space while dragging = window → crossing → fence, Shift adds, Esc drops the drag; Settings › Drag to select = Rectangle | Ellipse | Lasso.
 * 2026-12-04 (owner): Rectangle is the default; the ▾ beside Select picks Rectangle, Ellipse or Lasso; the ribbon layout has the same
 * three under Select's arrow, and its labels are words, never keys ("tool.select").
 *   node tools/markupcraft-test/browser-lasso.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('markupcraft.author', JSON.stringify('Lasso Tester')); } catch { /* */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

try {
  console.log('machine: ' + await machine(page));
  await page.goto(BASE + '/lab/markupcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.markupcraft?.orphans !== undefined, null, { timeout: 20000 }).catch(() => {});
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  await page.setInputFiles('[data-file]', [path.join(REPO, 'fixtures/pdf/kitchen-plan-sheet.pdf')]);
  await page.waitForFunction(() => window.markupcraft?.sheets.length >= 1 && window.markupcraft.view.page, null, { timeout: 40000 });
  await page.click('[data-tool="select"]').catch(() => {});

  // markups placed from screen spots around the canvas centre (cx, cy), so they are on view whatever the fit
  const geo = await page.evaluate(() => {
    const m = window.markupcraft, c = document.querySelector('[data-over]'), r = c.getBoundingClientRect();
    const cx = r.width / 2, cy = r.height / 2, U = (x, y) => m.view.toUser(cx + x, cy + y), k = m.sheets[0].page.key, ids = {};
    const box = (a, b) => { const p = U(...a), q = U(...b); return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; };
    m.store.change('t', (tx) => {
      ids.A = tx.add({ sheet: k, type: 'rect', rect: box([-150, -150], [-110, -110]) }).id;                                   // inside
      ids.B = tx.add({ sheet: k, type: 'pen', pts: [U(90, 90), U(110, 95), U(120, 115), U(100, 125)] }).id;                     // ink, inside
      ids.C = tx.add({ sheet: k, type: 'line', pts: [U(-50, -300), U(-50, 300)] }).id;                                         // crosses the loop
      ids.D = tx.add({ sheet: k, type: 'rect', rect: box([300, -30], [340, 30]) }).id;                                         // outside
    });
    return { left: r.left, top: r.top, cx, cy, ids };
  });
  const { ids } = geo;
  const P = (x, y) => [geo.left + geo.cx + x, geo.top + geo.cy + y];
  const sel = () => page.evaluate(() => [...window.markupcraft.sel].sort());
  const want = (...k) => k.map((x) => ids[x]).sort();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /** A loop of radius 220 round the centre from the top; cw = clockwise on screen (first move to the right). */
  async function loop(cw, { shift = false, keys = [] } = {}) {
    const n = 48, at = (i) => { const a = -Math.PI / 2 + (cw ? 1 : -1) * (i / n) * Math.PI * 2; return P(220 * Math.cos(a), 220 * Math.sin(a)); };
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.move(...at(0));
    await page.mouse.down();
    for (let i = 1; i <= n; i++) { await page.mouse.move(...at(i), { steps: 2 }); if (i === 4) for (const k of keys) await page.keyboard.press(k); }
    await page.mouse.up();
    if (shift) await page.keyboard.up('Shift');
  }

  await page.evaluate(() => window.markupcraft.store && document.querySelector('[data-over]').focus());
  const pickShape = async (shape) => { await page.click('[data-seldrag-menu] > summary'); await page.click('[data-seldrag="' + shape + '"]'); };
  const box = async (a, b) => { await page.mouse.move(...P(...a)); await page.mouse.down(); await page.mouse.move(...P(...b), { steps: 8 }); await page.mouse.up(); };

  // the default: a rectangle
  ok(await page.evaluate(() => window.markupcraft.settings.selDrag) === 'box', 'Select drags a rectangle by default');
  await box([-200, -200], [200, 200]);
  ok(same(await sel(), want('A', 'B')), 'default drag to the right: the window box (wholly inside)', JSON.stringify(await sel()));
  await page.keyboard.press('Escape');

  // the ▾ beside Select: Lasso
  ok(await page.locator('[data-seldrag-menu] [data-seldrag]').count() === 3, 'the arrow beside Select lists three shapes');
  await pickShape('lasso');
  ok(await page.evaluate(() => window.markupcraft.settings.selDrag) === 'lasso' && await page.locator('[data-seldrag="lasso"][aria-checked="true"]').count() === 1, 'picking Lasso there sets it and ticks it');
  await loop(true);
  ok(same(await sel(), want('A', 'B')), 'lasso to the right: only the markups wholly inside (rect + ink)', JSON.stringify(await sel()));
  await loop(false);
  ok(same(await sel(), want('A', 'B', 'C')), 'lasso to the left: inside or touching (adds the line it crosses)', JSON.stringify(await sel()));

  // fence: a short open line across the long line only, Space twice (window → crossing → fence)
  await page.mouse.move(...P(-80, -250)); await page.mouse.down();
  await page.mouse.move(...P(-70, -250), { steps: 3 });
  await page.keyboard.press('Space'); await page.keyboard.press('Space');
  await page.mouse.move(...P(-20, -250), { steps: 6 }); await page.mouse.up();
  ok(same(await sel(), want('C')), 'Space twice while dragging = fence: only what the line crosses', JSON.stringify(await sel()));

  await loop(true, { shift: true });
  ok(same(await sel(), want('A', 'B', 'C')), 'Shift + lasso adds to the selection');

  await page.keyboard.press('Escape');   // clears the selection (nothing being drawn)
  await page.mouse.move(...P(0, -220)); await page.mouse.down(); await page.mouse.move(...P(60, -200), { steps: 4 }); await page.mouse.move(...P(200, 0), { steps: 6 });
  await page.keyboard.press('Escape'); await page.mouse.move(...P(0, 220), { steps: 4 }); await page.mouse.up();
  ok((await sel()).length === 0, 'Esc while dragging drops the lasso; nothing selected');

  // Ellipse (the ▾): the ellipse inside the dragged box, the same right / left rule
  await pickShape('ellipse');
  await box([-225, -225], [225, 225]);
  ok(same(await sel(), want('A', 'B')), 'ellipse to the right: only the markups wholly inside', JSON.stringify(await sel()));
  await box([225, -225], [-225, 225]);
  ok(same(await sel(), want('A', 'B', 'C')), 'ellipse to the left: inside or touching', JSON.stringify(await sel()));
  await page.keyboard.press('Escape');

  // Settings › Drag to select: the three radios, and Rectangle brings the box back
  ok(await page.locator('input[name="mcSelDrag"]').count() === 3, 'Settings has Drag to select: Rectangle | Ellipse | Lasso');
  ok(await page.locator('input[name="mcSelDrag"][value="ellipse"]').evaluate((r) => r.checked), 'Settings follows the arrow\'s choice (Ellipse)');
  await page.evaluate(() => { const r = document.querySelector('input[name="mcSelDrag"][value="box"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.mouse.move(...P(-200, -200)); await page.mouse.down(); await page.mouse.move(...P(200, 200), { steps: 8 }); await page.mouse.up();
  ok(same(await sel(), want('A', 'B')), 'Rectangle setting: a drag to the right is the old window box', JSON.stringify(await sel()));
  const saved = await page.evaluate(() => { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/markupcraft/.test(k) && /selDrag/.test(localStorage.getItem(k))) return JSON.parse(localStorage.getItem(k)).selDrag; } return null; });
  ok(saved === 'box', 'the choice is saved with the settings', String(saved));

  // the ribbon layout: Select's arrow holds the three shapes, and every label is a word
  const c2 = await browser.newContext({ viewport: { width: 1600, height: 900 }, serviceWorkers: 'block' });
  await c2.addCookies(labCookie());
  await c2.addInitScript(() => { try { localStorage.setItem('cc-workspace', 'docked'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch { /* */ } });
  const p2 = await c2.newPage();
  p2.on('pageerror', (e) => problems.push('ribbon pageerror: ' + e.message));
  await p2.goto(BASE + '/lab/markupcraft?space=paper', { waitUntil: 'networkidle' });
  await p2.waitForFunction(() => document.querySelector('main')?.dataset.wsLayout === 'docked' && document.querySelectorAll('.ws-ribbon button, [data-ws-ribbon] button').length > 10, null, { timeout: 20000 });
  const keys = await p2.evaluate(() => [...document.querySelectorAll('.ws-ribbon button, [data-ws-ribbon] button, .ws-ribbon [role=tab]')].map((b) => b.textContent.trim()).filter((x) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(x)));
  ok(keys.length === 0, 'ribbon: no label is a raw key', keys.slice(0, 6).join(', '));
  ok(await p2.evaluate(() => window.ccShellT('input.cmd.select.ellipse')) === 'Select with an ellipse', 'ribbon: the shape commands have words');
  await p2.evaluate(() => window.ccInput.run('select.lasso'));
  ok(await p2.evaluate(() => window.markupcraft.settings.selDrag) === 'lasso', 'ribbon: the Lasso command sets the shape');
  await p2.evaluate(() => window.ccInput.run('select.box'));
  await c2.close();

  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
