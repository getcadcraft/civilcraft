#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw328.mjs: MW.328 ModelCraft Rotate: an Axis choice (Edge, Two points) beside the lock and face normal.
 * A lid box (4 x 3 x 0.4, selected): Rotate, Axis Edge, centre on the back corner, click the back edge, a reference, type 90: the lid
 * swings up like a hinge (top face from z 0.4 to y 0.4 about the back edge), one undo. Then Two points along a diagonal.
 *   tools/gpu-remote/run.sh --session mw328 --lab -- tools/modelcraft-test/browser-mw328.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/mw328'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? ' | ' + d : '')); };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
const ev = (f, a) => page.evaluate(f, a);
const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
try {
  await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1]);
    const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    const s = document.createElement('style'); s.textContent = '[class^="mc-guide"] { display: none !important; }'; document.head.append(s);
    window.modelcraft.model.change('lid', (m) => { M.addPolygon(m.root, [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 0.4); });
    window.ccInput.run('camera.iso'); window.ccInput.run('camera.extents');
    window.modelcraft.cam.persp = false;
    window.modelcraft.host.changed();
  });
  await frame();
  await ev(() => { const c = window.modelcraft.cam; const d = c.eye.map((v, i) => v - c.target[i]); c.eye = c.target.map((t, i) => t + d[i] * 1.6); window.modelcraft.host.changed(); });
  await frame();
  const box = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top }; });
  const scr = async (p) => { const s = await ev((p) => window.modelcraft.cam.project(p), p); return { x: box.x + s[0], y: box.y + s[1] }; };
  const hover = async (p) => { const s = await scr(p); await page.mouse.move(s.x - 6, s.y + 3); await page.mouse.move(s.x, s.y, { steps: 3 }); await frame(); };
  const click = async (p) => { await hover(p); await page.mouse.down(); await page.mouse.up(); await frame(); };
  const bbox = () => ev(() => { const m = window.modelcraft.model; const b = m.bbox(m.root); return { min: b.min, max: b.max }; });
  const nUndo = () => ev(() => window.modelcraft.model.undoStack.length);
  const key = async (k) => { await ev(() => document.activeElement?.blur?.()); await page.keyboard.press(k); await frame(); };
  const selectAll = async () => { await ev(() => window.ccInput.run('edit.select-all')); await frame(); };

  let b0 = await bbox();
  ok(near(b0.max[2], 0.4) && near(b0.max[1], 3), '0. the lid is 4 x 3 x 0.4');
  await key('q');
  ok(await ev(() => window.modelcraft.tools.name) === 'rotate', '1. Q chooses Rotate');
  const sel = await ev(() => document.querySelector('[data-rot-axis]'));
  ok(!!sel, '1. the Axis choice is in the status bar');
  ok(await ev(() => !document.querySelector('[data-rot-axis-wrap]').hidden), '1. it is shown for Rotate');
  await selectAll();
  await page.selectOption('[data-rot-axis]', 'edge'); await frame();
  ok(await ev(() => window.modelcraft.tools.rotAxis) === 'edge', '2. Axis: Edge');
  // centre on the top back corner (0,3,0.4); then the top back edge (y=3,z=0.4) near x=2 (the lower back edge is hidden in this view)
  await click([0, 3, 0.4]);
  ok(await ev(() => window.modelcraft.tools.tool.stage) === 3, '2. after the center the tool waits for the axis edge', await ev(() => document.querySelector('[data-tip]').textContent));
  await click([2, 3, 0.4]);
  ok(await ev(() => window.modelcraft.tools.tool.stage) === 1, '2. an edge click sets the axis');
  const n = await ev(() => window.modelcraft.tools.tool.n);
  ok(near(Math.abs(n[0]), 1, 1e-9) && near(n[1], 0, 1e-9) && near(n[2], 0, 1e-9), '2. the axis runs along the back edge (x)', JSON.stringify(n));
  // reference: a point in front of the hinge on the ground plane, then type 90
  await click([2, 1, 0.4]);
  ok(await ev(() => window.modelcraft.tools.tool.stage) === 2, '2. reference set: angle stage');
  const u0 = await nUndo();
  await page.keyboard.type('90'); await page.keyboard.press('Enter'); await frame();
  const b1 = await bbox();
  ok(near(b1.max[2] - b1.min[2], 3, 1e-5), '2. the lid stands up: height is now 3 (the old depth)', JSON.stringify(b1));
  ok(near(b1.max[1] - b1.min[1], 0.4, 1e-5), '2. depth is now the old thickness 0.4', JSON.stringify(b1));
  ok(near(b1.max[0] - b1.min[0], 4, 1e-5), '2. the length along the hinge is unchanged', JSON.stringify(b1));
  ok(await nUndo() === u0 + 1, '2. one undo step', u0 + ' -> ' + await nUndo());
  await shot('01-hinge');
  await ev(() => window.ccInput.run('edit.undo')); await frame();
  const b2 = await bbox();
  ok(near(b2.max[2], 0.4) && near(b2.max[1], 3), '2. one undo returns the lid', JSON.stringify(b2));
  // Two points: axis from centre (0,0,0) to (4,3,0)... a diagonal of the top face from the corner (0,0,0.4)? use (0,0,0) to (4,3,0)
  await page.selectOption('[data-rot-axis]', 'two'); await frame();
  await selectAll();
  await click([0, 0, 0]);
  ok(await ev(() => window.modelcraft.tools.tool.stage) === 3, '3. Two points: waits for the second point');
  await click([4, 3, 0]);
  const n2 = await ev(() => window.modelcraft.tools.tool.n);
  ok(near(n2[0], 0.8, 1e-6) && near(n2[1], 0.6, 1e-6) && near(n2[2], 0, 1e-6), '3. the axis is the diagonal', JSON.stringify(n2));
  await click([4, 0, 0]);
  await page.keyboard.type('180'); await page.keyboard.press('Enter'); await frame();
  const b3 = await bbox();
  // the plan reflects across the diagonal line (0.8, 0.6): the corner (0,3) goes to (2.88,-0.84), the corner (4,0) to (4,0) reflected = (2.72..)
  ok(near(b3.min[1], -0.84, 1e-5) && near(b3.max[1], 3.84, 1e-5), '3. turned 180° about the diagonal: the plan is mirrored across it (y from -0.84 to 3.84)', JSON.stringify(b3));
  await shot('02-diagonal');
  await ev(() => window.ccInput.run('edit.undo')); await frame();
  await page.selectOption('[data-rot-axis]', 'auto'); await frame();
  await key('Escape');
  await key('s');
  ok(await ev(() => document.querySelector('[data-rot-axis-wrap]').hidden), '4. the Axis choice hides for other tools');
  ok(problems.length === 0, 'no console errors', problems.join(' || '));
} catch (e) { fail++; console.log('  FAIL exception: ' + e.stack); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
