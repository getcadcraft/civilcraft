#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-onestep-drawing.mjs — 0.14 MW.252 in the lab page https://getcadcraft.com/lab/partcraft (the shipped mesh kernel):
 * Drawing in one step from the toolbar on a plate with four holes and a pocket, the status line, one Undo, the question on a
 * part that has a drawing, and the assistant tool drawing_make with its PDF.
 * Run as:  flock /var/lock/cmp-browser.lock timeout 600 nice -n 10 node tools/partcraft-test/browser-onestep-drawing.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw252/shots');

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const settled = async () => { await wait(200); await built(); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 20000 }); await wait(150); };
  const sheet = () => pc(() => { const s = window.partcraft.drawing.sheet; return { id: window.partcraft.drawing.sheetId, w: s.w, h: s.h, views: Object.keys(s.maps), dims: s.dims.map((q) => ({ text: q.text, view: q.view, box: q.box, lost: !!q.lost })), marks: s.marks.length, omitted: s.omitted }; });
  const over = (list) => { let n = 0; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i].box, b = list[j].box; if (a[0] < b[2] - 0.3 && a[2] > b[0] + 0.3 && a[1] < b[3] - 0.3 && a[3] > b[1] + 0.3) n++; } return n; };

  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate');
    const idOf = (x) => (typeof x === 'object' ? x.id : x);
    const a = S.newSketch(); const r = S.addRect(a, [0, 0], [120, 80]); const bottom = r.lines[0], right = r.lines[1];
    const o = a.entities.find((e) => e.id === a.entities.find((q) => q.id === bottom).p1);
    S.addConstraint(a, 'coincident', [o.id, 'O']); S.addConstraint(a, 'distance', [bottom]); S.addConstraint(a, 'distance', [right]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 12 });
    const b = S.newSketch(); const pts = [[12, 12], [108, 12], [12, 68], [108, 68]].map((p) => idOf(S.addPoint(b, p[0], p[1])));
    S.addConstraint(b, 'hdistance', ['O', pts[0]]); S.addConstraint(b, 'vdistance', ['O', pts[0]]); S.addConstraint(b, 'hdistance', [pts[0], pts[1]]); S.addConstraint(b, 'vdistance', [pts[0], pts[2]]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, d: 8, through: true });
    const c = S.newSketch(); const q = S.addRect(c, [42, 24], [78, 56]); S.addConstraint(c, 'distance', [q.lines[0]]); S.addConstraint(c, 'distance', [q.lines[1]]);
    const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: c });
    P.addFeature(part, 'extrude', { sketch: s3.id, depth: 6, op: 'cut' });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); }

  console.log('\n== 1-3 Drawing in one step');
  ok(await page.isVisible('.pc-tools [data-cmd="drawing-onestep"]'), 'the toolbar has the One-step drawing button beside Drawing');
  await shot('0-part');
  await page.keyboard.press('Control+k'); await wait(400); await page.keyboard.type('drawing one step'); await wait(500);
  const found = await page.evaluate(() => [...document.querySelectorAll('dialog[open] [role="option"], [role="listbox"] [role="option"]')].slice(0, 3).map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
  ok(/Drawing in one step/.test(found[0] || ''), 'the command search finds it: ' + found.join(' || '));
  await page.keyboard.press('Escape'); await wait(300);
  await tool('drawing-onestep');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.part.drawing, null, { timeout: 20000 });
  await settled();
  let s = await sheet();
  const first = s;
  const words = s.dims.map((q) => q.text);
  ok(['front', 'top', 'right', 'iso'].every((v) => s.views.includes(v)) && !s.omitted.length, 'front, top, side and pictorial views: ' + s.views.join(', ') + ' on ' + s.w + ' x ' + s.h);
  ok(words.some((t) => /^4\s?×/.test(t)) && words.filter((t) => /×.*Ø|Ø.*THRU/i.test(t)).length === 1, 'one hole callout with 4×: ' + words.join(' | '));
  ok(['120', '80', '12', '96', '56', '36', '32', '6'].every((v) => words.includes(v)), 'the sketch and feature dimensions are there');
  ok(s.marks >= 4 && s.dims.every((q) => !q.lost), 'center marks and lines: ' + s.marks);
  ok(over(s.dims) === 0, 'no figures lie on each other (' + s.dims.length + ' figures)');
  const status = await h.statusText();
  ok(/Drawing made on A\d at \d+:\d+\. Dimensions: \d+/.test(status), 'status line: ' + status);
  await shot('1-sheet');

  console.log('\n== 4 Undo, and a part that has a drawing');
  await page.focus('[data-sheet] svg'); await page.keyboard.press('Control+z'); await wait(800); await built();
  ok(await pc(() => !window.partcraft.part.drawing && window.partcraft.mode === 'model'), 'one Undo: the sheet is gone and the model is back');
  await shot('2-undone');
  await tool('drawing-onestep');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.part.drawing, null, { timeout: 20000 }); await settled();
  const before = await pc(() => JSON.stringify(window.partcraft.part.drawing));
  await tool('drawing-onestep'); await page.waitForSelector('dialog[open]', { timeout: 10000 });
  ok(/already has a drawing/.test(await page.textContent('dialog[open]')), 'it asks before adding a sheet');
  await shot('3-ask');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click(); await wait(400);
  ok(await pc((b) => JSON.stringify(window.partcraft.part.drawing) === b, before), 'Cancel changes nothing');
  await tool('drawing-onestep'); await page.waitForSelector('dialog[open]', { timeout: 10000 });
  await page.getByRole('button', { name: 'Add a sheet', exact: true }).click();
  await page.waitForFunction(() => window.partcraft.part.drawing?.sheets?.length === 1, null, { timeout: 20000 }); await settled();
  s = await sheet();
  ok(s.id !== 's1' && s.views.length === 4 && s.dims.length === first.dims.length && over(s.dims) === 0, 'the new sheet is shown with its own views and ' + s.dims.length + ' figures: ' + (await h.statusText()));
  ok(await pc((b) => { const was = JSON.parse(b), now = window.partcraft.part.drawing; return JSON.stringify(now.dims.slice(0, was.dims.length)) === JSON.stringify(was.dims) && JSON.stringify(now.layout.front) === JSON.stringify(was.layout.front); }, before), 'sheet 1 is as it was');
  await shot('4-second-sheet');
  await page.focus('[data-sheet] svg'); await page.keyboard.press('Control+z'); await wait(800); await settled();
  ok(await pc((b) => JSON.stringify(window.partcraft.part.drawing) === b, before), 'one Undo takes the added sheet away');

  console.log('\n== 5 the assistant tool');
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built(); await wait(300);
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  ok(await pc(() => window.partcraft.control.list().some((x) => x.name === 'drawing_make')), 'drawing_make is on the control channel');
  const call = (args) => pc((a) => window.partcraft.control.call('drawing_make', a).then((r) => ({ r }), (e) => ({ e: String(e.message || e) })), args);
  const refused = await call({ pdf: true });
  ok(/Export/.test(JSON.stringify(refused)) && await pc(() => !window.partcraft.part.drawing), 'without the Export permission a PDF is refused and nothing is made: ' + JSON.stringify(refused).slice(0, 200));
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit', 'export'] }));
  const pv = await call({ preview: true });
  await wait(600); await built();
  ok(/dimensions/.test(JSON.stringify(pv)) && await pc(() => !window.partcraft.part.drawing), 'preview says what would be made and leaves no drawing');
  const [dl, res] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), call({ pdf: true })]);
  const file = path.join(OUT, 'plate-drawing.pdf'); await dl.saveAs(file);
  console.log('    ' + JSON.stringify(res).slice(0, 600));
  const bytes = fs.readFileSync(file);
  ok(bytes.subarray(0, 5).toString() === '%PDF-' && bytes.length > 2000, 'a PDF of ' + bytes.length + ' bytes: ' + dl.suggestedFilename());
  await settled(); s = await sheet();
  ok(s.dims.map((q) => q.text).join() === first.dims.map((q) => q.text).join() && s.w === first.w, 'the same sheet as the command made');
  await shot('5-assistant');
  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), out: OUT, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
