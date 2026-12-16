#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-free-view.mjs — 0.15 MW.674: a drawing view in any orientation (headless Chromium, lab). Orbit the 3D view,
 * Drawing › Add view › From 3D view, a projected view to its right, turn 15° about up, the "not true length" mark, save and
 * reopen, and the PDF and DXF exports.
 *   node tools/partcraft-test/browser-drawing-free-view.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEV = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'public_html/assets/apps/partcraft/dev/');

async function boxPart() {
  const pc = (f) => import(pathToFileURL(DEV + f).href);
  const P = await pc('part.js'), S = await pc('sketch.js'), { solveSketch } = await pc('solver.js');
  const part = P.newPart('Box'), sk = S.newSketch();
  S.addRect(sk, [0, 0], [100, 50]); solveSketch(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  return P.toJSON(part);
}

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const sub = (a, b) => a.map((x, i) => x - b[i]), len = (a) => Math.hypot(...a), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const openDrawing = async () => {
    await tool('drawing');
    await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  };
  const addViews = () => pc(() => (window.partcraft.part.drawing?.views || []));
  const sheetState = () => pc(() => { const s = window.partcraft.drawing.sheet; return { maps: Object.fromEntries(Object.values(s.maps).map((m) => [m.id, { x: m.x, y: m.y, w: m.w, h: m.h, basis: m.basis }])), omitted: s.omitted, dims: s.dims.map((d) => d.text) }; });
  const settled = async () => { await page.waitForTimeout(500); await pc(() => window.partcraft.built()); await page.waitForTimeout(300); };

  console.log('\n== drawing: a view in any orientation (MW.674)');
  await pc((t) => window.partcraft.openText(t, 'Box.partcraft.json'), await boxPart());
  await built();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }

  // 1. orbit to an odd angle
  const cube0 = await pc(() => window.partcraft.cubeView());
  const stage = await page.evaluate(() => { const c = [...document.querySelectorAll('canvas')].map((x) => x.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { x: c.x, y: c.y, w: c.width, h: c.height }; });
  const [cx, cy] = [stage.x + stage.w * 0.75, stage.y + stage.h * 0.6];
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - 90, cy + 35, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(700);
  const cube = await pc(() => window.partcraft.cubeView());
  ok(len(sub(cube.dir, cube0.dir)) > 0.05, 'the 3D view was orbited to an odd angle (' + cube.dir.map((x) => x.toFixed(3)) + ')');
  await shot('free-view-3d');
  const fromCube = (v) => [v[0], v[2], -v[1]];

  await openDrawing();
  await page.click('[data-drawing-menu] > summary');
  await page.click('[data-drawing-menu] [data-cmd="dr-from3d"]');
  await settled();
  let views = await addViews();
  const free = views.find((v) => v.std === 'free');
  ok(!!free, 'Add view, From 3D view adds a turned view');
  ok(len(sub(free.frame.dir, fromCube(cube.dir).map((x) => -x))) < 1e-6 && len(sub(free.frame.up, fromCube(cube.up))) < 1e-6,
    'it looks exactly as the 3D view does (dir off by ' + len(sub(free.frame.dir, fromCube(cube.dir).map((x) => -x))).toExponential(1) + ')');

  // a projected view to its right, from the panel
  await page.selectOption('[data-props] [data-draw="projected"]', 'right');
  await settled();
  views = await addViews();
  const proj = views.find((v) => v.type === 'proj');
  ok(proj && proj.of === free.id && proj.side === 'right', 'Projected view, from the right, is added');
  let s = await sheetState();
  let a = s.maps[free.id], b = s.maps[proj.id];
  ok(a && b && !s.omitted.length, 'both are on the sheet');
  ok(b.x > a.x && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < 1e-6 && len(sub(b.basis.dir, a.basis.right)) < 1e-9, 'it stands level with its parent on the right and looks from its right');
  await shot('free-view-projected');

  // a dimension on an edge of the turned view (put in the file as a click on the edge would: the longest edge that reads short)
  const dimmed = await pc(async (id) => {
    const PC = window.partcraft, base = '/assets/apps/partcraft/dev/';
    const A = await import(base + 'drawing-anchors.js'), DD = await import(base + 'drawing-dims.js');
    const m = PC.drawing.sheet.maps[id], ix = A.anchorIndex(PC.regen);
    const e = ix.edges.filter((q) => q.type === 'line').map((q) => ({ q, l: Math.hypot(...q.a.map((x, i) => x - q.b[i])) })).sort((x, y) => y.l - x.l);
    const cands = A.viewCandidates(ix, m.basis);
    for (const { q } of e) for (const t of [0.5, 0.31, 0.69, 0.22, 0.8]) {
      const uv = m.project(q.a.map((x, i) => x + (q.b[i] - x) * t));
      const hit = A.pickAnchor(cands, uv, 2.5 / m.s, ['point', 'circle', 'line']);   // what the Dimension tool itself takes there
      if (hit?.type === 'line') return { uv };
    }
    return null;
  }, free.id);
  ok(!!dimmed, 'an edge of the turned view can be taken hold of');
  // the same edge through the Dimension tool: click it on the sheet
  const at = await pc(([id, uv]) => window.partcraft.drawing.sheet.maps[id].toSheet(...uv), [free.id, dimmed.uv]);
  const screen = (p) => page.evaluate(([x, y]) => { const g = document.querySelector('[data-sheet] svg g[transform^="matrix"]'), m = g.getScreenCTM(); return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; }, p);
  await page.click('[data-dims-menu] > summary');
  await page.click('[data-dims-menu] [data-cmd="dr-dimaligned"]');
  await page.mouse.click(...await screen(at));
  await page.waitForTimeout(300);
  // the figure is put clear of the view, above it
  const top = await pc((id) => { const m = window.partcraft.drawing.sheet.maps[id]; return [m.x + m.w / 2, m.y + m.h + 8]; }, free.id);
  await page.mouse.click(...await screen(top));
  await settled();
  const dimCount = await pc(() => window.partcraft.part.drawing.dims?.length || 0);
  if (!dimCount) console.log('    status: ' + await h.statusText());
  await page.keyboard.press('Escape');
  ok(dimCount === 1, 'an aligned dimension is placed on that edge (' + dimCount + ')');
  s = await sheetState();
  ok(s.dims.length === 1 && s.dims[0].includes('(not true length)'), 'it reads short and is marked: ' + s.dims[0]);
  const figure0 = s.dims[0];

  // 2. turn 15° about up
  await page.click(`[data-view-row="${free.id}"] button`);
  await page.waitForTimeout(300);
  ok(await page.locator('[data-props] [data-draw="turn-angle"]').inputValue() === '15', 'the panel offers a turn of 15°');
  const before = { a: (await sheetState()).maps[free.id].basis, b: (await sheetState()).maps[proj.id].basis };
  await page.click('[data-props] [data-draw="turn-up-plus"]');
  await settled();
  s = await sheetState();
  a = s.maps[free.id]; b = s.maps[proj.id];
  const deg = (x, y) => Math.acos(Math.min(1, dot(x, y))) * 180 / Math.PI;
  ok(Math.abs(deg(before.a.dir, a.basis.dir) - 15) < 1e-6 && len(sub(before.a.up, a.basis.up)) < 1e-9, 'the view turned 15° about its up (' + deg(before.a.dir, a.basis.dir).toFixed(4) + ')');
  ok(len(sub(b.basis.dir, a.basis.right)) < 1e-9 && len(sub(before.b.dir, b.basis.dir)) > 0.1, 'the projected view turned with it');
  ok(s.dims.length === 1 && s.dims[0].includes('(not true length)') && s.dims[0] !== figure0, 'the dimension followed its edge and is marked: ' + s.dims[0]);
  await shot('free-view-turned');
  await page.keyboard.press('Control+z'); await settled();
  ok(len(sub((await sheetState()).maps[free.id].basis.dir, before.a.dir)) < 1e-9, 'Undo turns it back');
  await page.keyboard.press('Control+y'); await settled();
  s = await sheetState(); a = s.maps[free.id]; b = s.maps[proj.id];
  const kept = { a: a.basis, b: b.basis, figure: s.dims[0] };

  // 3. save, reopen, export
  const saved = page.waitForEvent('download');
  await pc(() => document.querySelector('[data-cmd="save"]')?.click());
  const savedPath = path.join(h.OUT, 'free-view.partcraft.json');
  await (await saved).saveAs(savedPath);
  const text = fs.readFileSync(savedPath, 'utf8'), json = JSON.parse(text);
  ok(json.version >= 72 && json.drawing.views.length === 2 && json.drawing.views[0].frame, 'the saved file carries the views (version ' + json.version + ')');
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'free-view.partcraft.json'), text);
  await built();
  await openDrawing(); await settled();
  s = await sheetState();
  ok(s.maps[free.id] && len(sub(s.maps[free.id].basis.dir, kept.a.dir)) < 1e-12 && len(sub(s.maps[proj.id].basis.dir, kept.b.dir)) < 1e-12 && s.dims[0] === kept.figure, 'reopened: the same views and the same figure');
  await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close?.(); d.remove(); } });
  const dl = page.waitForEvent('download');
  await page.click('[data-props] button:has-text("Export PDF")');
  const pdf = path.join(h.OUT, 'free-view.pdf');
  await (await dl).saveAs(pdf);
  ok(fs.statSync(pdf).size > 1000, 'the PDF is written (' + fs.statSync(pdf).size + ' bytes)');
  const dx = page.waitForEvent('download');
  await page.click('[data-props] button:has-text("DXF")');
  const dxf = path.join(h.OUT, 'free-view.dxf');
  await (await dx).saveAs(dxf);
  const dxfText = fs.readFileSync(dxf, 'utf8');
  ok(dxfText.includes('not true length') && dxfText.includes('Turned view') && dxfText.includes('Projected view'), 'the DXF has both views and the marked figure');
  const app = h.problems.filter((p) => !/status of 429|Too Many Requests/.test(p));
  ok(app.length === 0, 'no console errors' + (app.length ? ': ' + app.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: process.env.PC_EXACT === '1' });   // PC_EXACT=1: the same on the exact kernel
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
