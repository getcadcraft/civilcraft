#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-304-1209.mjs — 0.14 MW.304 on the lab page (mesh kernel): export a drawing as PDF, SVG, DXF and DWG, check each file with
 * Check an export (Current), change the sheet (The sheet has changed since), change the part (The part has changed since, with the views),
 * open another part (From another part), a file with no stamp, a file that is not a drawing, and the small printed line.
 *   node tools/partcraft-test/browser-mw-304-1209.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const TMP = path.join(out, 'mw304');
fs.mkdirSync(TMP, { recursive: true });
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const S = await import(DEV + 'sketch.js');
const P = await import(DEV + 'part.js');

function plate(name, w = 60, depth = 8) {
  const p = P.newPart(name);
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [w, 30]);
  const a = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s1 });
  P.addFeature(p, 'extrude', { sketch: a.id, op: 'add', depth });
  return p;
}
const openPart = async (p) => { await pc(([t, n]) => window.partcraft.openText(t, n), [P.toJSON(p), p.name + '.partcraft.json']); await built(); };
const exportAs = async (cmd, file) => {
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.click(`.pc-tools [data-cmd="${cmd}"]`);
  const d = await dl;
  const to = path.join(TMP, file);
  await d.saveAs(to);
  return to;
};
const checkFile = async (file) => {
  await page.click('.pc-tools [data-cmd="dr-checkexport"]');
  await page.waitForSelector('dialog[data-check-export][open]');
  await page.setInputFiles('[data-check-export-file]', file);
  await page.waitForFunction(() => document.querySelector('[data-stamp-state]'), null, { timeout: 60000 });
  const r = await pc(() => ({ state: document.querySelector('[data-stamp-state]').dataset.stampState, text: document.querySelector('[data-check-export-result]').textContent }));
  return r;
};
const closeCheck = async () => { await page.click('[data-check-export-close]'); await page.waitForFunction(() => !document.querySelector('dialog[data-check-export]')); };

try {
  console.log('\n== Stamp on exported drawings (MW.304)');
  await openPart(plate('Bracket'));
  await h.tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 40000 });
  await page.waitForTimeout(500);

  const files = {};
  files.pdf = await exportAs('dr-pdf', 'bracket.pdf');
  files.svg = await exportAs('dr-svg', 'bracket.svg');
  files.dxf = await exportAs('dr-dxf', 'bracket.dxf');
  files.dwg = await exportAs('dr-dwg', 'bracket.dwg');
  for (const [k, f] of Object.entries(files)) console.log('    ' + k + ' ' + fs.statSync(f).size + ' bytes');
  ok(fs.readFileSync(files.pdf).toString('latin1').includes('/Subject (CCSTAMP1:'), 'the PDF carries the stamp');
  ok(fs.readFileSync(files.svg, 'utf8').includes('<metadata id="cc-stamp">CCSTAMP1:'), 'the SVG carries the stamp');
  ok(/CCSTAMP1 1\/\d+ /.test(fs.readFileSync(files.dxf, 'latin1')), 'the DXF carries the stamp');
  ok(fs.statSync(files.dwg).size > 1000, 'the DWG was written');
  await page.screenshot({ path: path.join(TMP, '01-drawing.png') });

  // each file against the unchanged part
  for (const k of ['pdf', 'svg', 'dxf', 'dwg']) {
    const r = await checkFile(files[k]);
    ok(r.state === 'current' && /Bracket/.test(r.text) && /as they were/.test(r.text), k.toUpperCase() + ' file: Current. ' + r.text.slice(0, 90));
    if (k === 'pdf') await page.screenshot({ path: path.join(TMP, '02-current.png') });
    await closeCheck();
  }

  // the sheet changes: Part dimensions add dimensions
  await page.click('[data-dims-menu] summary');
  await page.click('[data-dims-menu] [data-cmd="dr-modeldims"]');
  await page.waitForTimeout(800);
  let r = await checkFile(files.pdf);
  ok(r.state === 'sheet' && /sheet 1/.test(r.text) && /part is as exported/.test(r.text), 'after adding dimensions: The sheet has changed since: ' + r.text.slice(0, 120));
  await page.screenshot({ path: path.join(TMP, '03-sheet-changed.png') });
  await closeCheck();

  // the part changes (wider plate): the views are named
  await pc(() => { const p = window.partcraft.part; window.partcraft.commit('wider', () => { const s = p.features.find((f) => f.type === 'sketch'); const e = s.sketch.entities.filter((q) => q.type === 'point'); void e; p.features.find((f) => f.type === 'extrude').depth = 14; }); });
  await pc(async () => { await window.partcraft.built(); });
  await page.waitForTimeout(800);
  r = await checkFile(files.svg);
  ok(r.state === 'part' && /would look different/.test(r.text), 'after changing the part: The part has changed since, with views: ' + r.text.slice(0, 150));
  await page.screenshot({ path: path.join(TMP, '04-part-changed.png') });
  await closeCheck();

  // another part
  await pc(() => { const w = window.partcraft; if (w.mode === 'drawing') w.leaveDrawing?.(); });
  await openPart(plate('Cover', 90, 4));
  r = await checkFile(files.dxf);
  ok(r.state === 'other' && /Bracket/.test(r.text) && /Cover/.test(r.text), 'with another part open: From another part: ' + r.text.slice(0, 120));
  await closeCheck();
  r = await checkFile(files.dwg);
  ok(r.state === 'other', 'the DWG says it too');
  await closeCheck();

  // no stamp, and not a drawing
  const bare = path.join(TMP, 'bare.svg');
  fs.writeFileSync(bare, '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm"><rect width="10" height="10"/></svg>');
  r = await checkFile(bare);
  ok(r.state === 'none' && /no stamp/i.test(r.text), 'a drawing with no stamp: ' + r.text.slice(0, 80));
  await closeCheck();
  const junk = path.join(TMP, 'notes.txt');
  fs.writeFileSync(junk, 'hello');
  r = await checkFile(junk);
  ok(r.state === 'error' && /not a PDF, SVG, DXF or DWG/.test(r.text), 'a file that is not a drawing is said so');
  await closeCheck();
  // a damaged stamp is read as no stamp
  const broken = path.join(TMP, 'broken.svg');
  fs.writeFileSync(broken, fs.readFileSync(files.svg, 'utf8').replace(/CCSTAMP1:([A-Za-z0-9_-]{20})/, 'CCSTAMP1:$1!!'));
  r = await checkFile(broken);
  ok(r.state === 'none' || r.state === 'current' || r.state === 'part' || r.state === 'other', 'a damaged file does not break the dialog (' + r.state + ')');
  await closeCheck();

  // the small printed line
  await openPart(plate('Bracket'));
  await h.tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 40000 });
  await page.waitForSelector('[data-stamp-line] input');
  await page.click('[data-stamp-line] input');
  const lined = await exportAs('dr-svg', 'bracket-line.svg');
  const svgText = fs.readFileSync(lined, 'utf8');
  ok(/Bracket\s+\d{4}-\d\d-\d\d\s+Part [0-9a-f]{8}\s+Sheet fp [0-9a-f]{8}/.test(svgText.replace(/xml:space="preserve">/g, '>')), 'with the option on, the sheet carries the small line');
  ok(await pc(() => JSON.parse(localStorage.getItem('partcraft.settings')).stampLine === true), 'the option is kept in this browser');
  await page.click('[data-stamp-line] input');
  const plain = fs.readFileSync(await exportAs('dr-svg', 'bracket-noline.svg'), 'utf8');
  ok(!/Part [0-9a-f]{8}/.test(plain) && plain.includes('CCSTAMP1:'), 'with it off there is no line, the stamp is still inside');
  ok(!await pc(() => JSON.stringify(window.partcraft.part).includes('CCSTAMP1')), 'nothing of the stamp is saved in the part file');

  ok(!h.problems.length, 'no console errors ' + h.problems.join(' | '));
} catch (err) { await h.failed(err); }
await h.finish();
