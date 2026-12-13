#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-carve-3d.mjs: Router carving in the real lab page (MW.506): the 3D view of the carved block and a job of several cuts.
 *   1. shapes (letters as outlines inside a rectangle on a second layer); a V-carve cut on the letters; Make toolpaths; 3D: grooves show, drag turns, wheel zooms, Reset
 *   2. a second cut (Engrave, 1 mm, another bit) on the rectangle: the 3D view shows both; choosing the first cut shows it alone
 *   3. one G-code download: the cuts in list order, a bit change between them, the check passes
 *   4. Draw, then the drawing's entities are loaded again: the two cuts are in the list with their settings
 *   5. Tiles on with two cuts: the panel says tiles take one cut
 * Run: flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-carve-3d.mjs
 */
import { start, ok, finish } from './msg1206-harness.mjs';
const H = await start('mw506carve', 'carve-3d');
try {
  const T = await H.open({ lunits: 0 });
  const { page, cc } = T;
  await cc(async () => { await window.ccAddons.loader.setEnabled('carving', true); });
  await page.waitForFunction(() => window.ccCarving && window.ccCarving.state, null, { timeout: 15000 });
  ok(true, 'Router carving is on');
  // the drawing: a rectangle on FRAME, letters (outlined boxes standing for them) on TEXT
  await cc(() => {
    const d = window.cadcraft.doc; d.change('t', () => {
      d.addLayer({ name: 'FRAME' }); d.addLayer({ name: 'TEXT' });
      const box = (x0, y0, x1, y1, layer) => d.add({ type: 'poly', layer, closed: true, pts: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] });
      box(0, 0, 100, 50, 'FRAME'); box(10, 10, 25, 40, 'TEXT'); box(35, 10, 50, 40, 'TEXT'); box(60, 10, 75, 40, 'TEXT');
    });
    window.ccCarving.render();
  });
  await page.waitForSelector('[data-cv-root]', { state: 'attached', timeout: 10000 });
  if (!(await page.locator('[data-cv-root]').isVisible())) await page.locator('button.shell-addon-section-tog').filter({ hasText: /^Carving$/ }).first().click();   // the add-on's panel section opens
  await page.waitForSelector('[data-cv-root]', { state: 'visible', timeout: 10000 });
  await page.locator('[data-cv="reread"]').click();   // read the drawing again (the panel does it when the pointer enters)
  const panel = (sel) => page.locator('[data-cv-root] ' + sel);
  const setField = async (key, v) => { const el = panel('[data-cv="' + key + '"]').first(); await el.fill(String(v)); await el.dispatchEvent('change'); await page.waitForTimeout(80); };
  const pixelSum = () => cc(() => { const cv = document.querySelector('canvas[data-cv-3d]'); if (!cv) return -1; const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s = (s * 31 + d[i] + 3 * d[i + 1] + 7 * d[i + 2]) % 1000003; return s; });

  console.log('\n== 1. one V-carve cut on the letters, 3D view');
  await cc(() => { const S = window.ccCarving.state; S.mode = 'vcarve'; S.clear = 'none'; S.maxDepth = 2; S.angle = 60; window.ccCarving.render(); });
  await panel('[data-cv="addSrc"]').selectOption('layer:TEXT');
  await panel('[data-cv="addcut"]').click();
  ok((await cc(() => window.ccCarving.result.cuts.length)) === 1, 'one cut in the list');
  await panel('[data-cv="make"]').click(); await page.waitForTimeout(500);
  ok((await cc(() => window.ccCarving.result.plan && window.ccCarving.result.plan.ops.length)) > 0, 'Make toolpaths made toolpaths');
  await panel('[data-cv-view3d="3d"]').click(); await page.waitForTimeout(300);
  await page.locator('canvas[data-cv-3d]').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  const cvBox = await page.locator('canvas[data-cv-3d]').boundingBox();
  ok(!!cvBox, '3D canvas is shown');
  const p0 = await pixelSum();
  await page.mouse.move(cvBox.x + cvBox.width / 2, cvBox.y + cvBox.height / 2); await page.mouse.down(); await page.mouse.move(cvBox.x + cvBox.width / 2 + 80, cvBox.y + cvBox.height / 2 + 30, { steps: 6 }); await page.mouse.up();
  const p1 = await pixelSum();
  ok(p1 !== p0, 'a drag turns the block (pixels differ)');
  const z0 = await cc(() => document.querySelector('canvas[data-cv-3d]').cvCam.zoom);
  await page.locator('canvas[data-cv-3d]').scrollIntoViewIfNeeded(); const wb = await page.locator('canvas[data-cv-3d]').boundingBox();
  await page.mouse.move(wb.x + wb.width / 2, wb.y + wb.height / 2); await page.mouse.wheel(0, -300); await page.waitForTimeout(250);
  if ((await cc(() => document.querySelector('canvas[data-cv-3d]').cvCam.zoom)) <= z0) console.log('  note: real wheel did not reach the canvas; box', JSON.stringify(wb), 'zoom', await cc(() => document.querySelector('canvas[data-cv-3d]').cvCam.zoom));
  ok((await cc(() => document.querySelector('canvas[data-cv-3d]').cvCam.zoom)) > z0, 'the wheel zooms in');
  await panel('[data-cv-reset3d]').click(); await page.waitForTimeout(250);
  ok((await pixelSum()) === p0, 'Reset view brings the first picture back');
  await T.shot('1-3d-one-cut');

  console.log('\n== 2. a second cut: Engrave 1 mm, another bit, on the frame');
  await cc(() => { const S = window.ccCarving.state; S.mode = 'engrave'; S.engTool = 'ball'; S.relDia = 2; S.engDepth = 1; S.engPass = 0.5; window.ccCarving.render(); });
  await panel('[data-cv="addSrc"]').selectOption('layer:FRAME');
  await panel('[data-cv="addcut"]').click();
  ok((await cc(() => window.ccCarving.result.cuts.length)) === 2, 'two cuts in the list');
  await panel('[data-cv="make"]').click(); await page.waitForTimeout(600);
  const info = await cc(() => { const r = window.ccCarving.result; return { cuts: r.plan.perCut.length, ops: r.plan.ops.map((o) => o.id), depth: r.plan.depth, lines: r.program.lines, changes: r.program.stats.changes }; });
  ok(info.cuts === 2 && info.ops.includes('vcarve') && info.ops.includes('engrave'), 'one plan holds both cuts', JSON.stringify(info));
  await panel('[data-cv-view3d="3d"]').click(); await page.waitForTimeout(300);
  const both = await pixelSum();
  await panel('[data-cv="cutView"]').selectOption('0'); await page.waitForTimeout(300);
  const first = await pixelSum();
  ok(both > 0 && first > 0 && both !== first, 'choosing the first cut shows it alone (view differs from both)');
  await panel('[data-cv="cutView"]').selectOption(''); await page.waitForTimeout(300);
  ok((await pixelSum()) === both, 'every cut shows both again');
  await T.shot('2-3d-two-cuts');

  console.log('\n== 3. one G-code file, cuts in list order, a bit change between, check passes');
  await cc(() => { const S = window.ccCarving.state; S.bcPause = true; window.ccCarving.render(); });
  await panel('[data-cv="make"]').click(); await page.waitForTimeout(600);
  const dl = page.waitForEvent('download');
  await panel('[data-cv="download"]').click();
  const file = await dl; const fs = await import('node:fs'); const text = fs.readFileSync(await file.path(), 'utf8');
  const iV = text.search(/Operation vcarve/), iE = text.search(/Operation engrave/);
  ok(iV > 0 && iE > iV, 'the V-carve comes before the engrave in the one file');
  ok(/M0 /.test(text.slice(iV, iE)) || /M0\b/.test(text.slice(iV, iE)), 'a bit change (pause) lies between them');
  ok((await cc(() => window.ccCarving.result.check.ok)) === true, 'the program check passes');
  ok((await page.locator('[data-cv-check="ok"]').count()) === 1, 'the panel shows the check as passed');

  console.log('\n== 4. kept in the drawing');
  await panel('[data-cv="draw"]').click(); await page.waitForTimeout(500);
  const kept = await cc(() => window.ccCarving.host.kept().filter((k) => k.settings.cutJob).map((k) => ({ n: k.name, kind: k.settings.cutKind, order: k.settings.cutOrder, d: k.settings.maxDepth ?? k.settings.engDepth })));
  ok(kept.length === 2, 'two cut records are kept with the toolpath lines', JSON.stringify(kept));
  // the drawing as it is saved and opened again: its entities (with their kept data) loaded into a fresh document
  await cc(() => {
    const d = window.cadcraft.doc, ents = [...d.model.values()].map((e) => JSON.parse(JSON.stringify(e))), layers = [...d.layers.values()].map((l) => JSON.parse(JSON.stringify(l)));
    d.load({ entities: ents, layers }); window.ccCarving.result.cuts = null; window.ccCarving.result.plan = null; window.ccCarving.render();
  });
  await page.waitForTimeout(400);
  const back = await cc(() => window.ccCarving.result.cuts.map((c) => ({ name: c.name, kind: c.kind, shapes: c.shapes, settings: c.settings })));
  ok(back.length === 2 && back[0].kind === 'vcarve' && back[1].kind === 'engrave' && back[0].settings.maxDepth === 2 && back[1].settings.engDepth === 1 && back[1].settings.relDia === 2, 'after loading the drawing again the two cuts are in the list with their settings', JSON.stringify(back).slice(0, 300));
  ok((await panel('[data-cv-cut]').count()) === 2, 'the list shows two rows');
  await T.shot('4-list-after-load');

  console.log('\n== 5. tiles with two cuts');
  await panel('[data-cv="tiles"]').check(); await page.waitForTimeout(200);
  ok((await panel('[data-cv-cuts-tiles]').count()) === 1, 'the panel says tiles take one cut');
  await panel('[data-cv="make"]').click(); await page.waitForTimeout(400);
  ok((await panel('[data-cv-error]').count()) === 1, 'Make toolpaths says so too');
  await T.shot('5-tiles');
} catch (e) { console.log('  FAIL exception: ' + (e && e.stack || e)); process.exitCode = 1; }
finally { await H.done(); }
finish();
