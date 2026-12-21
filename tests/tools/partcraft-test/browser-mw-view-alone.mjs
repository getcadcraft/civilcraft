#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-mw-view-alone.mjs — 0.16 MW.1131 in the lab: https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel).
 * A block 80 x 40 x 20 with a blind hole, its drawing open: the front view's Hidden lines choice (Left out: its dashed edges go, the
 * other views keep theirs; Undo brings them back; the sheet's own choice), the PDF/SVG/DXF of the sheet follow; Save this view as DXF,
 * SVG and DWG (true size, no border or title block), the DXF opened in /lab/cadcraft and measured 80; the assistant's drawing_export with
 * a view gives the same bytes and hidden_lines false leaves the dashed edges out without changing the drawing.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw-view-alone.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TMP = path.join(REPO, 'tmp/mw1131/browser'); fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw1131/shots');
const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, built, shot, tool } = h;
const appProblems = () => h.problems.filter((p) => !/status of 429/.test(p));
const wait = (ms = 250) => page.waitForTimeout(ms);
const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && !window.partcraft.drawing.pending, null, { timeout: 40000 }); };
const pick = async (name, value) => { await page.selectOption(`[data-props] [data-draw="${name}"]`, value); await settled(); };
const download = async (fn, as) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), fn()]); const f = path.join(TMP, as || d.suggestedFilename()); await d.saveAs(f); return f; };
const propsTab = async () => { await page.evaluate(() => { const b = [...document.querySelectorAll('[id^="pc-tab-"]')].find((x) => /prop/.test(x.id)); b?.click(); }); await wait(150); };
const selectView = async (id) => { await page.locator(`[data-props] [data-view-row="${id}"] button`).last().click(); await settled(); };
const call = (name, args = {}) => pc(async ([name, args]) => {
  const C = window.partcraft.control;
  const r = await C.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw1131', { name: 'Helper', version: '1' });
  return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text).join('\n'), data: r.result.structuredContent };
}, [name, args]);
/** How many dashed (hidden) line pieces each view of the sheet on screen holds, by the view's own box. */
const dashed = () => pc(() => {
  const sh = window.partcraft.drawing.sheet, out = {};
  const pens = sh.strokes.filter((s) => s.dash?.join() === '2,1');
  for (const id of Object.keys(sh.maps)) {
    const m = sh.maps[id];
    out[id] = pens.flatMap((s) => s.segs).filter((g) => [[g[0], g[1]], [g[2], g[3]]].every(([x, y]) => x >= m.x - 0.01 && x <= m.x + m.w + 0.01 && y >= m.y - 0.01 && y <= m.y + m.h + 0.01)).length;
  }
  return out;
});
const dxfDashed = (f) => (fs.readFileSync(f, 'latin1').match(/PC-HIDDEN\r?\n/g) || []).length;

try {
  console.log('\n== MW.1131: Hidden lines and Save this view');
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'suggest', 'edit', 'save', 'export'] }));
  const json = await pc(async () => {
    const { P, S } = window.partcraft; const part = P.newPart('Block'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [80, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 40, 20);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, d: 10, depth: 8, through: false });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), json);
  await built(); await propsTab();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 60000 });
  await settled();

  // 1. the setting
  const base = await dashed();
  ok(base.front > 0, 'the front view has dashed edges: ' + JSON.stringify(base));
  await selectView('front');
  await page.waitForSelector('[data-props] [data-draw="view-hidden-edges"]', { timeout: 20000 });
  const labels = await page.locator('[data-props] [data-draw="view-hidden-edges"] option').allTextContents();
  ok(labels.join('|') === 'As the sheet|Shown|Left out', 'Hidden lines choices: ' + labels.join(', '));
  ok(await page.locator('[data-props] [data-draw="view-tangent"]').count() === 1, 'it sits beside Tangent edges');
  const ud = () => pc(() => { const u = window.partcraft.undoDepth; return typeof u === 'function' ? u() : u; });
  const depth0 = await ud();
  await pick('view-hidden-edges', 'off');
  const left = await dashed();
  ok(left.front === 0 && Object.keys(base).filter((k) => k !== 'front').every((k) => left[k] === base[k]), 'front Left out: its dashed edges go, the others keep theirs ' + JSON.stringify(left));
  ok((await ud()) === depth0 + 1, 'one undo step');
  await shot('1-front-left-out');
  await page.click('[data-props] [data-draw="view-done"]'); await settled();
  // the files of the sheet follow
  const svgSheet = await download(() => tool('dr-svg'), 'sheet-left-out.svg');
  const dxfSheet = await download(() => tool('dr-dxf'), 'sheet-left-out.dxf');
  const nSheet = (fs.readFileSync(svgSheet, 'utf8').match(/stroke-dasharray="2 1"/g) || []).length;
  ok(nSheet >= 1 && dxfDashed(dxfSheet) > 0, 'the sheet\'s SVG and DXF still carry the other views\' dashes (' + nSheet + ' pen, ' + dxfDashed(dxfSheet) + ' in the DXF)');
  await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('Control+z'); await settled();
  ok(JSON.stringify(await dashed()) === JSON.stringify(base), 'Undo brings the dashed edges back');
  // the sheet's own choice
  ok(await page.locator('[data-props] [data-draw="hidden-edges"]').count() === 1, 'Drawing settings has the same choice');
  await pick('hidden-edges', 'off');
  const none = await dashed();
  ok(Object.values(none).every((n) => n === 0), 'the sheet setting leaves them out of every view ' + JSON.stringify(none));
  const dxfNone = await download(() => tool('dr-dxf'), 'sheet-none.dxf');
  ok(dxfDashed(dxfNone) === 0, 'the sheet\'s DXF has no hidden-line layer entities');
  await pick('hidden-edges', '');
  ok(JSON.stringify(await dashed()) === JSON.stringify(base), 'Shown again: as before');

  // 2. Save this view
  await selectView('front');
  await page.waitForSelector('[data-props] [data-view-alone="dxf"]', { timeout: 20000 });
  const files = {};
  for (const f of ['dxf', 'svg', 'dwg']) {
    files[f] = await download(() => page.click(`[data-props] [data-view-alone="${f}"]`));
  }
  ok(path.basename(files.dxf) === 'Block - Front.dxf' && /Saved Block - Front\.dwg/.test(await h.statusText()), 'the files are named <file> - <view>: ' + Object.values(files).map((f) => path.basename(f)).join(', ') + ' — ' + await h.statusText());
  const svg = fs.readFileSync(files.svg, 'utf8');
  ok(/width="80mm" height="20mm" viewBox="0 0 80 20"/.test(svg), 'SVG: width and height are the view\'s size in mm');
  ok(fs.readFileSync(files.dwg).subarray(0, 6).toString() === 'AC1015', 'DWG written');
  const dxfText = fs.readFileSync(files.dxf, 'latin1');
  ok(!/PC-BORDER|PC-TEXT|PC-STAMP/.test(dxfText) && /PC-VISIBLE/.test(dxfText) && /PC-HIDDEN/.test(dxfText), 'DXF: layers as in the sheet DXF, no border, text or stamp; hidden edges of the view are in');
  await shot('2-save-view');

  await page.click('[data-props] [data-draw="view-done"]'); await settled();
  ok(await page.locator('[data-props] [data-view-alone]').count() === 0, 'with no view selected there is no Save this view');

  // 3. the assistant
  let dl = page.waitForEvent('download', { timeout: 60000 });
  let r = await call('drawing_export', { format: 'dxf', view: 'front' });
  const tfile = path.join(TMP, 'tool-front.dxf'); await (await dl).saveAs(tfile);
  ok(!r.isError && Buffer.compare(fs.readFileSync(tfile), fs.readFileSync(files.dxf)) === 0, 'drawing_export {dxf, front} gives the same bytes: ' + (r.isError ? r.text : r.data?.bytes));
  dl = page.waitForEvent('download', { timeout: 60000 });
  r = await call('drawing_export', { format: 'dxf', view: 'front', hidden_lines: false });
  const tno = path.join(TMP, 'tool-front-no.dxf'); await (await dl).saveAs(tno);
  ok(!r.isError && dxfDashed(tno) === 0 && dxfDashed(tfile) > 0, 'hidden_lines false: no hidden-edge entities in that file');
  ok(JSON.stringify(await dashed()) === JSON.stringify(base) && !/hiddenEdges/.test(await pc(() => window.partcraft.P.toJSON(window.partcraft.part))), 'the drawing itself is unchanged');
  r = await call('drawing_export', { format: 'pdf', view: 'front' });
  ok(r.isError && /PDF/.test(r.text), 'a PDF with view is refused in words: ' + r.text);
  r = await call('drawing_export', { format: 'dxf', view: 'nope' });
  ok(r.isError && /no view/.test(r.text), 'an unknown view is refused: ' + r.text);

  // 4. the DXF in CadCraft: the 80 mm length measures 80
  await page.goto(h.BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft, null, { timeout: 30000 });
  await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close(); d.remove(); } });
  await page.setInputFiles('[data-file]', files.dxf);
  await page.waitForFunction(() => [...window.cadcraft.doc.model.values()].length >= 4, null, { timeout: 30000 });
  await wait(800);
  await page.evaluate(() => window.cadcraft.host.zoomExtents?.()); await wait(500);
  const c = await pc(() => {
    const all = [...window.cadcraft.doc.model.values()], ln = all.filter((e) => e.type === 'line');
    const xs = ln.flatMap((e) => [e.x1, e.x2]), ys = ln.flatMap((e) => [e.y1, e.y2]);
    return { n: all.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), layers: [...new Set(all.map((e) => e.layer))].sort(), texts: all.filter((e) => e.type === 'text').length };
  });
  ok(Math.abs(c.w - 80) < 1e-6 && Math.abs(c.h - 20) < 1e-6 && c.texts === 0 && !c.layers.includes('PC-BORDER'), `CadCraft opens the file: ${c.n} objects on ${c.layers.join(' ')}, the length measures ${c.w} and the height ${c.h}`);
  await shot('4-cadcraft');
  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
