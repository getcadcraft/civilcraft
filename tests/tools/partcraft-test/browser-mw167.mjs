#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw167.mjs — 0.14 MW.167 (the drawing sheet as SVG, DXF or DWG) in the lab: https://getcadcraft.com/lab/partcraft
 * (headless Chromium, the shipped mesh kernel). A part's drawing (three views, a section, dimensions, a note, a title block):
 * the three choices beside PDF, each file downloaded; the SVG opened in the browser; two sheets as a zip; an assembly drawing
 * with its parts list and balloons; then the DXF and the DWG opened in /lab/cadcraft.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw167.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/mw167/browser'); fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw167/shots');

// ---- the files opened in the lab, made with the app's own modules: a plate with a hole and its drawing, and a small assembly
const imp = (f) => import(pathToFileURL(DEV + f).href);
const P = await imp('part.js'), S = await imp('sketch.js'), A = await imp('assembly.js'), V = await imp('vec.js'), I18N = await imp('i18n.js');
const { solveSketch } = await imp('solver.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const box = (name, w, h, d) => {
  const part = P.newPart(name), sk = S.newSketch(), r = S.addRect(sk, [0, 0], [w, h]);
  S.addConstraint(sk, 'distance', [r.lines[0]]); S.addConstraint(sk, 'distance', [r.lines[1]]);
  solveSketch(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: d });
  return part;
};
const plate = box('Plate', 120, 80, 12);
{
  const b = S.newSketch(); S.addPoint(b, 30, 30);
  const s = P.addFeature(plate, 'sketch', { plane: { kind: 'face', feature: plate.features[1].id, face: 'end' }, sketch: b });
  P.addFeature(plate, 'hole', { sketch: s.id, d: 10, through: true });
}
const asm = A.newAssembly('Clamp stack');
A.insertPart(asm, box('Base', 80, 60, 10));
A.insertPart(asm, box('Block', 30, 30, 20), { place: V.translation([10, 10, -20]) });

const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, built, shot, tool } = h;
const appProblems = () => h.problems.filter((p) => !/status of 429/.test(p));
const wait = (ms = 250) => page.waitForTimeout(ms);
const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && !window.partcraft.drawing.pending, null, { timeout: 40000 }); };
const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
const status = () => h.statusText();
const propsTab = async () => { await pc(() => { const b = [...document.querySelectorAll('[id^="pc-tab-"]')].find((x) => /prop/.test(x.id)); b?.click(); }); await wait(150); };
const pdfOps = (f) => { const b = fs.readFileSync(f); const s = b.indexOf('stream\n') + 7, z = b.indexOf('\nendstream'); const c = b.subarray(s, z); return (b.includes('/FlateDecode') ? zlib.inflateSync(c) : c).toString('latin1'); };
const sheetNow = () => pc(() => { const s = window.partcraft.drawing.sheet; return { w: s.w, h: s.h, words: s.texts.filter((q) => String(q.text).trim()).map((q) => String(q.text)), dims: (s.dims || []).map((q) => q.text).filter(Boolean), balloons: s.items.filter((q) => q.kind === 'balloon').length, table: !!s.partsTable }; });

try {
  console.log('\n== MW.167: the drawing sheet as SVG, DXF or DWG');
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), P.toJSON(plate));
  await built();
  // three views, dimensions: One-step drawing; then a section, a note and the title block from the panel's own settings
  await propsTab();
  await tool('drawing-onestep');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 60000 });
  await settled();
  const json = await pc(() => {
    const part = JSON.parse(window.partcraft.P.toJSON(window.partcraft.part));
    part.drawing.section = { of: 'front' };
    part.drawing.title = { title: 'Plate', number: 'P-001', drawnBy: 'AB', company: 'Acme' };
    part.drawing.items = [...(part.drawing.items || []), { id: 'a1', kind: 'note', sheet: 's1', at: [30, 275], s: 'Break all edges', h: 3.5 }];
    return JSON.stringify(part);
  });
  await pc(() => window.partcraft.leaveDrawing());
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json);
  await built(); await propsTab(); await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 60000 });
  await settled();
  const sheet = await sheetNow();
  ok(sheet.dims.length >= 2 && ['Break all edges', 'Acme', 'P-001', 'Section A-A'].every((w) => sheet.words.includes(w)), 'the fixture sheet: a section, ' + sheet.dims.length + ' dimensions (' + sheet.dims.join(', ') + '), a note, the title block');

  // 1. the choices
  for (const f of ['svg', 'dxf', 'dwg']) ok(await page.isVisible(`.pc-tools [data-cmd="dr-${f}"]`) && await page.isVisible(`[data-props] [data-sheet-format="${f}"]`), f.toUpperCase() + ' is in the toolbar and in the panel beside PDF');
  ok(await page.locator('[data-props] [data-sheets-to-save]').count() === 0, 'with one sheet no Sheets list is shown');
  await shot('1-choices');

  const pdf = pdfOps(await download(() => tool('dr-pdf')));
  const svgFile = await download(() => tool('dr-svg'));
  ok(path.basename(svgFile) === 'Plate - drawing.svg' && /^Saved Plate - drawing\.svg: A\d sheet, [\d.]+ × [\d.]+ mm, \d+ lines and \d+ words\./.test(await status()), 'SVG saved: ' + await status());
  const dxfFile = await download(() => page.click('[data-props] [data-sheet-format="dxf"]'));
  ok(path.basename(dxfFile) === 'Plate - drawing.dxf', 'DXF saved from the panel: ' + await status());
  const dwgFile = await download(() => tool('dr-dwg'));
  ok(path.basename(dwgFile) === 'Plate - drawing.dwg' && fs.readFileSync(dwgFile).subarray(0, 6).toString() === 'AC1015', 'DWG saved, R2000: ' + await status());
  ok(sheet.dims.every((d) => /[^\x20-\x7e]/.test(d) || pdf.includes('(' + d + ')')), 'the PDF carries the same dimension figures');

  // 2. the SVG in the browser
  const other = await h.ctx.newPage();
  const svgProblems = [];
  other.on('pageerror', (e) => svgProblems.push(e.message));
  await other.setViewportSize({ width: 1700, height: 1200 });
  await other.goto(pathToFileURL(svgFile).href);
  const svg = await other.evaluate(() => {
    const root = document.documentElement, r = root.getBoundingClientRect();
    const texts = [...root.querySelectorAll('text')];
    const note = texts.find((t) => t.textContent === 'Break all edges');
    const range = document.createRange(); range.selectNodeContents(note); getSelection().removeAllRanges(); getSelection().addRange(range);
    return { tag: root.localName, w: root.getAttribute('width'), h: root.getAttribute('height'), px: [r.width, r.height], texts: texts.map((t) => t.textContent), selected: String(getSelection()), dashed: root.querySelectorAll('path[stroke-dasharray="2 1"]').length, editor: root.querySelectorAll('[class], [data-note], [data-view], [data-guide], circle').length };
  });
  const mm = 96 / 25.4;
  ok(svg.tag === 'svg' && svg.w === sheet.w + 'mm' && svg.h === sheet.h + 'mm' && Math.abs(svg.px[0] - sheet.w * mm) < 1 && Math.abs(svg.px[1] - sheet.h * mm) < 1, `the SVG opens at the sheet's size: ${svg.w} × ${svg.h} (${svg.px.map((v) => v.toFixed(0)).join(' × ')} px)`);
  ok(svg.selected === 'Break all edges' && sheet.words.every((w) => svg.texts.includes(w)), 'its words are text that can be selected (' + svg.texts.length + ' of them)');
  ok(svg.dashed === 1 && svg.editor === 0 && !svgProblems.length, 'hidden lines are dashed and nothing of the editor is in it');
  await other.screenshot({ path: path.join(a.out, '2-svg.png') });
  await other.close();

  // 6. two sheets
  await page.click('[data-props] [data-draw="sheet-add"]');
  await settled(); await propsTab();
  await page.waitForSelector('[data-props] [data-sheets-to-save]', { timeout: 20000 });
  const two = await download(() => tool('dr-svg'));
  ok(path.basename(two) === 'Plate - drawing - sheet 2.svg' && /Sheet 2 of 2\./.test(await status()), 'two sheets, the sheet shown: ' + await status());
  await page.selectOption('[data-props] [data-sheets-to-save]', 'all');
  for (const f of ['svg', 'dxf', 'dwg']) {
    const zip = await download(() => page.click(`[data-props] [data-sheet-format="${f}"]`));
    const names = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n');
    ok(path.basename(zip) === 'Plate - drawing.zip' && names.join('|') === `Plate - drawing - sheet 1.${f}|Plate - drawing - sheet 2.${f}`, 'All sheets: ' + names.join(', ') + ' — ' + await status());
    execFileSync('unzip', ['-t', '-q', zip]);
    fs.renameSync(zip, path.join(TMP, 'all-' + f + '.zip'));
  }
  await shot('6-two-sheets');
  await pc(() => window.partcraft.leaveDrawing());

  // 5. an assembly drawing with a parts list and balloons
  await pc((t) => window.partcraft.openText(t, 'Clamp stack.partcraft-asm.json'), A.toJSON(asm));
  await pc(() => window.partcraft.asmBuilt()); await wait(500);
  await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close(); d.remove(); } });
  await page.click('[data-props] [data-asm-sheet]');
  await page.waitForFunction(() => window.partcraft.drawing?.sheet, null, { timeout: 60000 });
  await settled();
  await page.click('[data-props] [data-balloon-auto]'); await settled();
  const as = await sheetNow();
  ok(as.table && as.balloons === 2, 'the assembly sheet has a parts list and ' + as.balloons + ' balloons');
  const asmFiles = {};
  for (const f of ['svg', 'dxf', 'dwg']) asmFiles[f] = await download(() => tool('dr-' + f));
  ok(path.basename(asmFiles.svg) === 'Clamp stack - assembly drawing.svg', 'the assembly files are named like its PDF: ' + Object.values(asmFiles).map((f) => path.basename(f)).join(', '));
  const asvg = fs.readFileSync(asmFiles.svg, 'utf8');
  ok(['Base', 'Block', 'Item', 'Qty'].every((w) => asvg.includes('>' + w + '</text>')) && as.words.every((w) => asvg.includes('>' + w.replace(/&/g, '&amp;') + '</text>')), 'the SVG holds the table and the balloon figures');
  await shot('5-assembly');

  // 3, 4, 5. the DXF and DWG in CadCraft
  const openCad = async (file, as2) => {
    await page.goto(h.BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.cadcraft, null, { timeout: 30000 });
    await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close(); d.remove(); } });
    await page.setInputFiles('[data-file]', file);
    await page.waitForFunction(() => [...window.cadcraft.doc.model.values()].length > 20, null, { timeout: 30000 });
    await wait(1000);
    await page.evaluate(() => window.cadcraft.host.zoomExtents?.()); await wait(500);
    await shot(as2);
    return pc(() => {
      const d = window.cadcraft.doc, all = [...d.model.values()];
      const border = all.filter((e) => e.layer === 'PC-BORDER');
      const xs = border.flatMap((e) => [e.x1, e.x2]), ys = border.flatMap((e) => [e.y1, e.y2]);
      const names = (d.layers instanceof Map ? [...d.layers.values()] : Object.values(d.layers)).map((l) => l.name);
      return { n: all.length, layers: names.filter((x) => /^PC-/.test(x)).sort(), frame: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], texts: all.filter((e) => e.type === 'text').map((e) => e.s) };
    });
  };
  for (const [label, file] of [['DXF', dxfFile], ['DWG', dwgFile]]) {
    const c = await openCad(file, '3-cadcraft-' + label.toLowerCase());
    ok(['PC-BORDER', 'PC-HIDDEN', 'PC-TEXT', 'PC-THIN', 'PC-VISIBLE'].every((l) => c.layers.includes(l)), `CadCraft opens the ${label}: ${c.n} objects on ${c.layers.join(' ')}`);
    // the paper is 0..w × 0..h and the border stands the same margin in from every edge
    const [x0, y0, x1, y1] = c.frame;
    ok(Math.abs(x0 + x1 - sheet.w) < 1e-6 && Math.abs(y0 + y1 - sheet.h) < 1e-6, `${label} at full size: the border from (${x0}, ${y0}) to (${x1}, ${y1}) on ${sheet.w} × ${sheet.h}`);
    ok(sheet.words.every((w) => c.texts.includes(w)) && sheet.dims.every((d) => c.texts.includes(d)), `${label}: the dimensions read ${sheet.dims.join(', ')}, as on the sheet`);
  }
  for (const f of ['dxf', 'dwg']) {
    const c = await openCad(asmFiles[f], '5-cadcraft-asm-' + f);
    ok(['Base', 'Block', 'Item', 'Qty'].every((w) => c.texts.includes(w)) && as.words.every((w) => c.texts.includes(w)), `the assembly ${f.toUpperCase()} in CadCraft holds the table and the balloon figures (${c.n} objects)`);
  }
  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
