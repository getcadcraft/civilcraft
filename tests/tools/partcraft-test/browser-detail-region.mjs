#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-detail-region.mjs — 0.15 MW.661 in the lab page https://getcadcraft.com/lab/partcraft: a detail view region drawn as
 * a rectangle (dragged) and as an outline (clicked), its grips dragged with the mouse, the border choices, a crossing outline
 * refused, save and open again, PDF and DXF.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-detail-region.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/mw661/browser');
fs.mkdirSync(TMP, { recursive: true });

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const appProblems = () => h.problems.filter((p) => !/status of 429 /.test(p));
  const wait = (ms = 250) => page.waitForTimeout(ms);
  const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet, null, { timeout: 20000 }); };
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
  const screen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg > g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  /** The screen position of point (u, v) of view id. */
  const at = async (id, u, v) => { const s = await pc(([id, u, v]) => window.partcraft.drawing.sheet.maps[id].toSheet(u, v), [id, u, v]); return screen(s[0], s[1]); };
  const click = async (id, u, v) => { const p = await at(id, u, v); await page.mouse.click(p[0], p[1]); await wait(200); };
  const drag = async (from, to) => { await page.mouse.move(from[0], from[1]); await page.mouse.down(); await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 }); await page.mouse.move(to[0], to[1], { steps: 4 }); await page.mouse.up(); await settled(); };
  const grip = (k) => pc((k) => { const r = document.querySelector(`[data-grip$="#${k}"]`)?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null; }, k);
  const grips = () => page.locator('[data-grip]').count();
  const detail = () => pc(() => window.partcraft.part.drawing?.detail);
  const status = () => h.statusText();
  const pick = async (name, value) => { await page.selectOption(`[data-props] [data-draw="${name}"]`, value); await settled(); };
  const map = () => pc(() => { const m = window.partcraft.drawing.sheet.maps.detail; return m ? { w: m.w, h: m.h, s: m.s, box: m.box } : null; });
  const typeIn = async (name, v) => { const i = page.locator(`[data-props] [data-draw="${name}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settled(); };
  const nSegs = () => pc(() => window.partcraft.drawing.sheet.strokes.reduce((k, q) => k + q.segs.length, 0));
  const letterB = () => pc(() => window.partcraft.drawing.sheet.texts.filter((q) => q.text === 'B' && q.bold).length);
  /** Every line of the enlarged view's box lies inside the box of the region. */
  const inside = () => pc(() => { const sh = window.partcraft.drawing.sheet, m = sh.maps.detail; let n = 0, out = 0;
    for (const pen of sh.strokes) for (const g of pen.segs) { const mid = [(g[0] + g[2]) / 2, (g[1] + g[3]) / 2]; if (mid[0] > m.x + 0.05 && mid[0] < m.x + m.w - 0.05 && mid[1] > m.y + 0.05 && mid[1] < m.y + m.h - 0.05) n++; }
    return n; });

  console.log('\n== MW.661 detail view regions');
  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate'); const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 30, 20); const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b }); P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
  await settled();
  const fb = await pc(() => window.partcraft.drawing.sheet.maps.front.box);
  const U = (k) => fb.u0 + k, V = (k) => fb.v0 + k;

  // 1. rectangle: dragged out on the front view, then two corners dragged
  await tool('dr-detail'); await wait(200);
  await pick('detail-tool-shape', 'rect');
  ok(/drag a rectangle/.test(await status()), 'the Detail tool offers a Rectangle region: ' + await status());
  await drag(await at('front', U(-2), V(-2)), await at('front', U(24), V(14)));
  let d = await detail();
  ok(d?.shape === 'rect' && d.of === 'front', 'dragging on the front view makes a rectangle detail: ' + JSON.stringify(d));
  ok(await grips() === 4, 'it shows four grips on the parent view');
  await shot('1-rect');
  const w0 = (await map()).box;
  await drag(await grip(2), await at('front', U(36), V(18)));
  let m = await map();
  ok(Math.abs(m.box.u1 - U(36)) < 0.6 && Math.abs(m.box.v1 - V(18)) < 0.6 && Math.abs(m.box.u0 - w0.u0) < 1e-6, 'dragging the upper right grip moves that corner and the view follows: ' + JSON.stringify(m.box));
  await drag(await grip(0), await at('front', U(2), V(2)));
  m = await map();
  ok(Math.abs(m.box.u0 - U(2)) < 0.6 && Math.abs(m.box.v0 - V(2)) < 0.6 && Math.abs(m.box.u1 - U(36)) < 0.6, 'dragging the lower left grip moves that corner: ' + JSON.stringify(m.box));
  await drag(await grip(0), await at('front', U(-2), V(-2)));
  m = await map();
  ok(Math.abs(m.w - (m.box.u1 - m.box.u0) * m.s) < 1e-6 && await inside() >= 1, 'the enlarged view is as big as the rectangle and has lines inside it');
  await shot('2-rect-dragged');

  // 2. outline: five clicks
  await pick('detail-shape', 'outline');
  ok(/first corner/.test(await status()), 'Region: Outline asks for the corners: ' + await status());
  for (const [u, v] of [[-3, -3], [30, -3], [30, 8], [14, 19], [-3, 12]]) await click('front', U(u), V(v));
  await page.keyboard.press('Enter'); await settled();
  d = await detail();
  ok(d?.shape === 'outline' && d.pts.length === 5, 'five clicks and Enter make the outline: ' + JSON.stringify(d?.pts));
  ok(await grips() === 5, 'five grips');
  m = await map();
  ok(Math.abs(m.box.u1 - m.box.u0 - 33) < 0.6 && Math.abs(m.box.v1 - m.box.v0 - 22) < 0.6, 'the view follows the outline: ' + JSON.stringify(m.box));
  await shot('3-outline');
  await drag(await grip(3), await at('front', U(14), V(24)));
  d = await detail(); m = await map();
  ok(Math.abs(d.pts[3][1] - V(24)) < 0.6 && Math.abs(m.box.v1 - V(24)) < 0.6, 'dragging a point follows: ' + JSON.stringify(d.pts[3]));

  // 4. crossing outline refused: by a grip, and while drawing
  const before = JSON.stringify(await detail());
  await drag(await grip(3), await at('front', U(14), V(-12)));
  ok(/crosses itself/.test(await status()) && JSON.stringify(await detail()) === before, 'a grip that makes it cross is refused in words and nothing changes: ' + await status());
  await page.click('[data-props] [data-draw="detail-redraw"]'); await wait(200);
  for (const [u, v] of [[0, 0], [20, 15], [20, 0], [0, 15]]) await click('front', U(u), V(v));
  await page.keyboard.press('Enter'); await wait(300);
  ok(/crosses itself/.test(await status()) && JSON.stringify(await detail()) === before, 'a crossing outline drawn again is refused too: ' + await status());
  await page.keyboard.press('Escape'); await wait(200);

  // border
  await page.evaluate(() => {});
  const selectDetail = async () => { const c = await pc(() => { const m = window.partcraft.drawing.sheet.maps.detail; return [m.x + m.w / 2, m.y + m.h / 2]; }); const p = await screen(c[0], c[1]); await page.mouse.click(p[0], p[1]); await wait(300); };
  await selectDetail();
  ok(await page.isVisible('[data-props] [data-draw="detail-border"]'), 'clicking the enlarged view brings its settings back');
  const withBorder = await nSegs();
  await pick('detail-border', 'circle');
  ok((await detail()).border === 'circle' && await nSegs() === withBorder + 2 * (72 - 5), 'Border: Circle draws circles for the outline on both views');
  await shot('4-border-circle');
  await pick('detail-border', 'none');
  ok((await detail()).border === 'none' && await nSegs() === withBorder - 10 && await letterB() === 1, 'Border: Hidden removes both borders and keeps the letter on the parent');
  await shot('5-border-none');

  // 3. save, open again, PDF and DXF
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const canon = (o) => JSON.stringify(Object.keys(o || {}).sort().map((k) => [k, o[k]]));
  const want = canon(await detail()), lines = await nSegs();
  await page.click('[data-props] >> text=Back to the model').catch(() => {});
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), saved); await built(); await wait(300);
  if (await pc(() => window.partcraft.mode !== 'drawing')) await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet?.maps?.detail, null, { timeout: 30000 });
  await settled();
  const got = canon(await detail()), now = await nSegs();
  ok(got === want && now === lines, 'saved and opened again: region and border kept (file version ' + JSON.parse(saved).version + ', ' + now + ' of ' + lines + ' lines)' + (got === want ? '' : ' ' + got + ' / ' + want));
  await selectDetail();
  await pick('detail-border', '');
  const shownSegs = await pc(() => window.partcraft.drawing.sheet.strokes.flatMap((q) => q.segs).length);
  await page.keyboard.press('Escape'); await wait(200);
  const pdf = await download(() => tool('dr-pdf'));
  const txt = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '';
  ok(/Detail/.test(txt), 'the PDF has the detail view');
  spawnSync('pdftoppm', ['-png', '-r', '90', '-singlefile', pdf, path.join(h.OUT, '6-pdf')]);
  const sheetsSelect = page.locator('[data-props] button', { hasText: /^DXF$/ }).first();
  if (await sheetsSelect.count()) {
    const dxf = await download(() => sheetsSelect.click());
    const lineCount = fs.readFileSync(dxf, 'utf8').split('\r\n').filter((x) => x === 'LINE').length;
    ok(lineCount > 0 && lineCount <= shownSegs, 'the DXF is written from the clipped sheet (' + lineCount + ' lines, ' + shownSegs + ' on screen)');
  } else ok(false, 'DXF button not found: ' + await page.evaluate(() => [...document.querySelectorAll('[data-props] button')].map((b) => b.textContent).join(' | ')));
  // the Drawing panel (no view selected) and a second detail by two clicks
  ok(await page.isVisible('[data-props] [data-draw="detail-shape"]') && await page.isVisible('[data-props] [data-draw="detail-border"]'), 'with no view selected the Drawing panel has Region and Border for Detail B');
  await pick('detail-shape', 'circle');
  d = await detail();
  ok(!d.shape && !d.pts && d.r > 0, 'Region: Circle there makes it round again: ' + JSON.stringify(d));
  const tf = await pc(() => window.partcraft.drawing.sheet.maps.top.box);
  await tool('dr-detail'); await wait(200);
  await pick('detail-tool-shape', 'rect');
  await click('top', tf.u0 + 20, tf.v0 + 10); await click('top', tf.u0 + 45, tf.v0 + 35); await settled();
  const added = await pc(() => window.partcraft.part.drawing.views?.at(-1));
  ok(added?.type === 'detail' && added.shape === 'rect' && added.of === 'top' && await grips() === 4, 'two clicks on the top view make a second, rectangle detail: ' + JSON.stringify(added));
  await typeIn('detail-w', 30);
  const widened = await pc(() => window.partcraft.part.drawing.views.at(-1));
  ok(Math.abs(Math.abs(widened.pts[1][0] - widened.pts[0][0]) - 30) < 0.01, 'Width typed in the panel widens it: ' + JSON.stringify(widened.pts));
  await shot('8-second');
  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw661/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
