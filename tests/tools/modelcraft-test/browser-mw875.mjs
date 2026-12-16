#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw875.mjs: ModelCraft Rotate ring (0.15 MW.875). A tilted slab (a slanted top edge): Rotate, Axis = Edge, click the
 * centre on one end of the slanted edge, click the edge, then DRAG the ring's grab point round with real pointer moves: the slab turns
 * about the edge (edge ends unmoved within 0.01 mm), the typed box shows the angle, one Undo restores. Then the three-click way
 * and a typed angle still work, and Shift drags free of the 15 degree steps.
 *   tools/gpu-remote/run.sh --session mw875 --lab -- tools/modelcraft-test/browser-mw875.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/mw875'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? ' | ' + d : '')); };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon|429/i.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
const ev = (f, a) => page.evaluate(f, a);
const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
try {
  await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1]);
    const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    const s = document.createElement('style'); s.textContent = '[class^="mc-guide"] { display: none !important; }'; document.head.append(s);
    window.modelcraft.model.change('slab', (m) => { M.addPolygon(m.root, [[0, 0, 0], [4, 0, 0], [4, 3, 1], [0, 3, 1]], [0, -1, 3]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 0.5); });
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
  const verts = () => ev(() => { const d = window.modelcraft.model.root; return [...d.verts.values()].map((v) => v.slice ? v.slice() : [v[0], v[1], v[2]]); });
  const nUndo = () => ev(() => window.modelcraft.model.undoStack.length);
  const key = async (k) => { await ev(() => document.activeElement?.blur?.()); await page.keyboard.press(k); await frame(); };
  const tool = (f) => ev(f);
  const rotateTool = async () => { await key('q'); if (await ev(() => window.modelcraft.tools.name) !== 'rotate') { await ev(() => window.modelcraft.tools.set('rotate')); await frame(); } };
  const ringPt = (deg, r = 1) => ev((a) => { const T = window.modelcraft.tools.tool, G = T.ringGrab(), v = T.rotv(G.u, a[0] * Math.PI / 180); return T.c.map((x, i) => x + v[i] * G.sz * a[1]); }, [deg, r]);

  const v0 = await verts();
  ok(v0.length >= 8, '0. a slab with a slanted edge', String(v0.length));
  // the slanted top edge: the pair of vertices with direction ~ (0,3,1) and the highest midpoint
  const edge = await ev(() => { const d = window.modelcraft.model.root; let best = null; for (const e of d.edges.values()) { const a = d.verts.get(e.a), b = d.verts.get(e.b), dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...dir); if (Math.abs(dir[0]) < 1e-6 && Math.abs(dir[1] / l) > 0.9 && Math.abs(dir[2]) > 1e-3) { const mz = (a[2] + b[2]) / 2; if (!best || mz > best.mz) best = { a: a.slice(), b: b.slice(), mz }; } } return best; });
  ok(!!edge, '0. found the slanted edge', JSON.stringify(edge));
  await rotateTool();
  ok(await tool(() => window.modelcraft.tools.name) === 'rotate', '1. Q chooses Rotate');
  await ev(() => window.ccInput.run('edit.select-all')); await frame();
  await page.selectOption('[data-rot-axis]', 'edge'); await frame();
  await click(edge.a);
  ok(await tool(() => window.modelcraft.tools.tool.stage) === 3, '1. center clicked: waits for the edge');
  const mid = edge.a.map((x, i) => (x + edge.b[i]) / 2);
  await click(mid);
  ok(await tool(() => window.modelcraft.tools.tool.stage) === 1, '1. the edge sets the axis; the ring is up');
  const ax = await tool(() => window.modelcraft.tools.tool.n);
  const ed = edge.b.map((x, i) => x - edge.a[i]); const el = Math.hypot(...ed);
  ok(near(Math.abs(ed.reduce((s, x, i) => s + x / el * ax[i], 0)), 1, 1e-6), '1. the ring axis is the slanted edge', JSON.stringify(ax));
  await shot('01-ring');
  // the ring's grab point lights, the drag starts there and orbit does not start
  const eye0 = await ev(() => window.modelcraft.cam.eye.slice());
  const u0 = await nUndo();
  const g0 = await scr(await ringPt(0));
  await page.mouse.move(g0.x - 5, g0.y + 3); await page.mouse.move(g0.x, g0.y, { steps: 2 }); await frame();
  await page.mouse.down();
  ok(await tool(() => window.modelcraft.tools.tool.stage) === 2 && await tool(() => !!window.modelcraft.tools.tool.ringDrag), '1. a press on the grab point starts the ring drag (not a click point)');
  for (let k = 1; k <= 12; k++) { const s = await scr(await ringPt(k * 5)); await page.mouse.move(s.x, s.y, { steps: 2 }); }
  await frame();
  const live = await tool(() => ({ a: window.modelcraft.tools.tool.angle * 180 / Math.PI, vcb: document.querySelector('[data-vcb]')?.value ?? document.querySelector('[data-vcb]')?.textContent }));
  ok(near(live.a, 60, 1e-6), '1. dragged to 60 degrees (15 degree steps)', JSON.stringify(live));
  ok(near(parseFloat(live.vcb), 60, 0.05), '1. the typed box shows the angle', String(live.vcb));
  await shot('02-drag');
  await page.mouse.up(); await frame();
  ok(JSON.stringify(await ev(() => window.modelcraft.cam.eye.slice())) === JSON.stringify(eye0), '1. the camera did not orbit');
  const v1 = await verts();
  const stay = (list, p) => list.some((q) => dist(q, p) < 0.01);
  ok(stay(v1, edge.a) && stay(v1, edge.b), '1. both ends of the edge stay within 0.01');
  ok(v1.some((q, i) => dist(q, v0[i]) > 0.1), '1. the slab turned');
  ok(await nUndo() === u0 + 1, '1. one undo step', u0 + ' -> ' + await nUndo());
  await ev(() => window.ccInput.run('edit.undo')); await frame();
  const v2 = await verts();
  ok(v2.length === v0.length && v2.every((q, i) => dist(q, v0[i]) < 1e-6), '1. one Undo restores');
  // Shift drags free
  await ev(() => window.ccInput.run('edit.select-all')); await frame();
  await click(edge.a); await click(mid);
  const g1 = await scr(await ringPt(0));
  await page.mouse.move(g1.x - 5, g1.y + 3); await page.mouse.move(g1.x, g1.y, { steps: 2 }); await frame();
  await page.keyboard.down('Shift');
  await page.mouse.down();
  for (let k = 1; k <= 6; k++) { const s = await scr(await ringPt(k * 6.3)); await page.mouse.move(s.x, s.y, { steps: 2 }); }
  const free = await tool(() => window.modelcraft.tools.tool.angle * 180 / Math.PI);
  await page.mouse.up(); await page.keyboard.up('Shift'); await frame();
  ok(Math.abs(free - 37.8) < 4 && Math.abs(free % 15) > 1 && Math.abs(free % 15) < 14, '1. with Shift the angle is free of 15 degree steps', free.toFixed(2));
  await ev(() => window.ccInput.run('edit.undo')); await frame();
  // 2. the three-click way and a typed angle
  await page.selectOption('[data-rot-axis]', 'auto'); await frame();
  await rotateTool();
  await ev(() => window.ccInput.run('edit.select-all')); await frame();
  await click([0, 0, 0]);
  ok(await tool(() => window.modelcraft.tools.tool.stage) === 1, '2. auto axis: ring stage after the center');
  await click([4, 0, 0]);
  ok(await tool(() => window.modelcraft.tools.tool.stage) === 2 && await tool(() => !window.modelcraft.tools.tool.ringDrag), '2. the second click is a reference point (three-click way)');
  const n1 = await nUndo();
  await page.keyboard.type('90'); await page.keyboard.press('Enter'); await frame();
  ok(await nUndo() === n1 + 1, '2. a typed angle is one undo step');
  const v3 = await verts();
  ok(v3.some((q, i) => dist(q, v0[i]) > 0.1), '2. the typed angle turned the slab');
  await ev(() => window.ccInput.run('edit.undo')); await frame();
  ok(problems.length === 0, 'no console errors', problems.join(' || '));
} catch (e) { fail++; console.log('  FAIL exception: ' + e.stack); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
