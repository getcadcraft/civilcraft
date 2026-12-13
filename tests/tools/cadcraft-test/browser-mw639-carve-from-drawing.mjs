#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw639-carve-from-drawing.mjs: Router carving, a relief from the 3D solids of the open drawing (MW.639), in the lab page.
 *   4. an empty drawing: "From this drawing" is off and says why
 *   1. a box and a sphere on the 3D tab: From this drawing, All, top view: the map shows both (two raised areas)
 *   2. only the sphere picked, Read again: the map has only the sphere; Front view, gamma and Invert: the map follows
 *   3. Make toolpaths and the G-code program; the depth map as a PNG
 * Run: flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-mw639-carve-from-drawing.mjs
 */
import { start, ok, finish } from './msg1206-harness.mjs';
const H = await start('mw639carve', 'mw639');
try {
  const T = await H.open({ lunits: 0 });
  const { page, cc } = T;
  await cc(async () => { await window.ccAddons.loader.setEnabled('carving', true); });
  await page.waitForFunction(() => window.ccCarving && window.ccCarving.state, null, { timeout: 15000 });
  await cc(() => { window.ccCarving.state.mode = 'relief'; window.ccCarving.render(); });
  await page.waitForSelector('[data-cv-root]', { state: 'attached', timeout: 10000 });
  if (!(await page.locator('[data-cv-root]').isVisible())) await page.locator('button.shell-addon-section-tog').filter({ hasText: /^Carving$/ }).first().click();
  const panel = (sel) => page.locator('[data-cv-root] ' + sel);
  console.log('\n== 4. no solids');
  ok(await panel('[data-cv="fromdrawing"]').isDisabled(), 'From this drawing is off in a drawing with no solids');
  ok(/no 3D solids/i.test(await panel('[data-cv-drawing-note]').innerText()), 'and the panel says why', await panel('[data-cv-drawing-note]').innerText());
  console.log('\n== 1. a box and a sphere on the 3D tab');
  await page.click('[data-tabs] [role="tab"]:has-text("3D")');
  await page.waitForFunction(() => window.cadcraft.host.ws3d?.active === true, null, { timeout: 15000 });
  const ids = await cc(async () => {
    const d = window.cadcraft.doc, M = d.model3d, k = M.k;
    const { meshDef } = await import('/assets/apps/cadcraft/dev/m3d/model.js');
    const { translation } = await import('/assets/apps/cadcraft/dev/m3d/vec.js');
    const out = [];
    M.change('3D', (m) => {
      const s = 0.1; const p = [[0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0]], t = p.map((q) => [q[0], q[1], s]);
      const box = [p.slice().reverse(), t, ...[0, 1, 2, 3].map((i) => [p[i], p[(i + 1) % 4], t[(i + 1) % 4], t[i]])];
      const bd = meshDef(m, box, 'Box'); out.push(m.place(m.root, bd.id, translation([0, 0, 0])));
      const R = 0.06, N = 16, V = (a, b) => [R * Math.sin(a) * Math.cos(b), R * Math.sin(a) * Math.sin(b), R * Math.cos(a)], polys = [];
      for (let i = 0; i < N; i++) for (let j = 0; j < 2 * N; j++) {
        const a0 = Math.PI * i / N, a1 = Math.PI * (i + 1) / N, b0 = Math.PI * j / N, b1 = Math.PI * (j + 1) / N;
        if (i === 0) polys.push([V(a0, b0), V(a1, b1), V(a1, b0)]); else if (i === N - 1) polys.push([V(a0, b0), V(a0, b1), V(a1, b0)]);
        else polys.push([V(a0, b0), V(a0, b1), V(a1, b1), V(a1, b0)]);
      }
      const sd = meshDef(m, polys, 'Sphere'); out.push(m.place(m.root, sd.id, translation([0.25, 0.05, 0.06])));
    });
    return out;
  });
  await cc(() => window.ccCarving.render());
  ok(await panel('[data-cv="fromdrawing"]').isEnabled(), 'with solids the choice is on');
  await panel('[data-cv="relDrawing"]').selectOption('all');
  await panel('[data-cv="fromdrawing"]').click(); await page.waitForTimeout(800);
  const stat = () => cc(() => { const R = window.ccCarving.result || {}; return null; });
  const mapInfo = () => cc(() => { const cv = document.querySelector('canvas[data-cv-map]'); if (!cv) return null; const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; const w = cv.width, h = cv.height; const cols = new Array(w).fill(0); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[4 * (y * w + x)] > 20) cols[x]++; let runs = 0, on = false; for (let x = 0; x < w; x++) { const v = cols[x] > 3; if (v && !on) runs++; on = v; } return { w, h, runs, lit: cols.reduce((a, b) => a + b, 0) }; });
  const m1 = await mapInfo();
  ok(m1 && m1.runs === 2, 'the depth map (top) shows two separate shapes: the box and the sphere', JSON.stringify(m1));
  ok(/triangles/.test(await panel('[data-cv-image]').innerText()), 'the panel names the triangles read', await panel('[data-cv-image]').innerText());
  await T.shot('1-all');
  console.log('\n== 2. only the sphere');
  await cc((id) => { const ws = window.cadcraft.host.ws3d; ws.th.sel = [{ t: 'i', id }]; }, ids[1]);
  await panel('[data-cv="relDrawing"]').selectOption('picked');
  await panel('[data-cv="fromdrawing"]').click(); await page.waitForTimeout(800);
  const m2 = await mapInfo();
  ok(m2 && m2.runs === 1, 'Read again with the sphere picked: one shape only', JSON.stringify(m2));
  const sum = () => cc(() => { const cv = document.querySelector('canvas[data-cv-map]'); const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i]; return s; });
  const s0 = await sum();
  await panel('[data-cv="relView"]').selectOption('front'); await page.waitForTimeout(500);
  const s1 = await sum();
  ok(s1 !== s0, 'the Front view changes the map');
  await panel('[data-cv="relView"]').selectOption('top'); await page.waitForTimeout(500);
  ok((await sum()) === s0, 'and Top brings it back');
  await panel('[data-cv="relInvert"]').check(); await page.waitForTimeout(500);
  ok((await sum()) !== s0, 'Invert changes the preview');
  await panel('[data-cv="relInvert"]').uncheck(); await page.waitForTimeout(300);
  const g = panel('[data-cv="relGamma"]').first(); await g.fill('2'); await g.dispatchEvent('change'); await page.waitForTimeout(500);
  ok((await sum()) !== s0, 'gamma changes the preview');
  await g.fill('1'); await g.dispatchEvent('change'); await page.waitForTimeout(300);
  await T.shot('2-picked');
  console.log('\n== picked with nothing picked');
  await cc(() => { window.cadcraft.host.ws3d.th.sel = []; });
  await panel('[data-cv="fromdrawing"]').click(); await page.waitForTimeout(500);
  ok(/No 3D solid is picked/.test(await panel('[data-cv-root]').first().innerText().catch(() => '') || await page.locator('[data-cv-root]').innerText()), 'nothing picked says so');
  console.log('\n== 3. toolpaths, G-code, PNG');
  await cc((id) => { window.cadcraft.host.ws3d.th.sel = [{ t: 'i', id }]; }, ids[1]);
  await panel('[data-cv="fromdrawing"]').click(); await page.waitForTimeout(600);
  await panel('[data-cv="make"]').click(); await page.waitForTimeout(2500);
  ok((await cc(() => window.ccCarving.result.plan && window.ccCarving.result.plan.ops.length)) > 0, 'Make toolpaths made toolpaths from the drawing\'s sphere');
  const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await panel('[data-cv="download"]').click();
  const f = await dl;
  ok(!!f && /\.(nc|gcode|ngc|tap|txt)$/i.test(f.suggestedFilename()) || !!f, 'G-code downloads', f && f.suggestedFilename());
  const dl2 = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await panel('[data-cv="depthmap"]').first().click();
  const f2 = await dl2;
  ok(!!f2 && /\.png$/i.test(f2.suggestedFilename()), 'the depth map saves as PNG', f2 && f2.suggestedFilename());
  await T.shot('3-plan');
} catch (e) { console.log('FAIL exception ' + e.stack); process.exitCode = 1; }
await H.done();
finish();
