#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-sheet.mjs — the drawing sheet's size, title block and revisions, and the part's material (0.4 P14), in
 * headless Chromium: Material in the Part panel, Sheet A1 / ANSI B from the Drawing panel (the SVG sheet resizes), every
 * title block field typed and drawn on the sheet, two revisions added (B follows A, today's date) and one edited, Undo,
 * a bad date refused, the PDF downloaded at its size and read back by pdfinfo / pdftotext, the file saved and read back.
 *   node tools/partcraft-test/browser-drawing-sheet.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const sheetWords = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent).join(' | '));
  const field = (k) => page.locator(`[data-props] [data-title-field="${k}"]`);
  const type = async (loc, v) => { await loc.fill(v); await loc.press('Enter'); await page.waitForTimeout(60); };

  console.log('\n== drawing sheet: material, size, title block, revisions');
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), JSON.stringify(h.F.flange().part));
  await built();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  await page.keyboard.press('Escape');
  { const r = await page.locator('.pc-stage canvas').first().boundingBox(); await page.mouse.click(r.x + 12, r.y + r.height - 12); await page.waitForTimeout(100); }
  await page.selectOption('[data-props] [data-part-material]', await page.$eval('[data-props] [data-part-material]', (s, n) => [...s.options].find((o) => o.textContent.startsWith(n)).value, 'Aluminum 6061-T6'));   // options are preset numbers since 0.4 G
  ok(await pc(() => window.partcraft.part.material?.name === 'Aluminum 6061-T6' && window.partcraft.part.material.density > 2.6 && window.partcraft.part.material.density < 2.8), 'Part panel › Material: aluminium 6061-T6 (2.7 g/cm³) is stored in the part');

  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  ok(await pc(() => window.partcraft.drawing.sheet.paper === 'a3'), 'a new drawing is on A3');
  await page.selectOption('.pc-right label:has-text("Sheet") + select', 'a1');
  await page.waitForFunction(() => window.partcraft.drawing?.sheet?.paper === 'a1');
  const paper = await page.evaluate(() => { const r = document.querySelector('[data-sheet] svg .pc-sheet-paper'); return [Number(r.getAttribute('width')), Number(r.getAttribute('height'))]; });
  ok(paper[0] === 841 && paper[1] === 594 && (await pc(() => window.partcraft.part.drawing.sheet)) === 'a1', `Sheet › A1: the paper is 841 × 594 mm (${paper.join(' × ')}), saved in the drawing`);
  const fields = { title: 'Flange, DN50', number: 'FL-0050', company: 'Acme Fabrication', drawnBy: 'J. Doe', checkedBy: 'R. Roe', approvedBy: 'K. Lee', date: '2026-10-01', tolerance: 'ISO 2768-m', finish: 'Ra 3.2' };
  for (const [k, v] of Object.entries(fields)) await type(field(k), v);
  const tt = await pc(() => window.partcraft.part.drawing.title);
  ok(Object.entries(fields).every(([k, v]) => tt?.[k] === v), 'every title block field typed is stored');
  let words = await sheetWords();
  ok(['Flange, DN50', 'FL-0050', 'Acme Fabrication', 'J. Doe', 'R. Roe', 'K. Lee', '2026-10-01', 'Aluminum 6061-T6', 'A1', 'General tolerance: ISO 2768-m', 'Finish: Ra 3.2'].every((w) => words.includes(w)), 'the sheet draws them, with the material and the size');
  await type(field('date'), '1/10/2026');
  ok((await pc(() => window.partcraft.part.drawing.title.date)) === '2026-10-01' && /year-month-day/.test(await h.statusText()), 'a date not as year-month-day is refused in words, the old one kept');

  await page.click('[data-props] [data-rev-add]'); await page.waitForTimeout(60);
  await page.click('[data-props] [data-rev-add]'); await page.waitForTimeout(60);
  let revs = await pc(() => window.partcraft.part.drawing.revisions);
  const today = new Date().toISOString().slice(0, 10);
  ok(revs?.length === 2 && revs[0].rev === 'A' && revs[1].rev === 'B' && revs.every((r) => r.date === today), 'Add revision twice: A then B, dated today');
  await type(page.locator('[data-props] [data-rev-row="1"] [data-rev-field="desc"]'), 'Bolt circle 125 → 130');
  await type(page.locator('[data-props] [data-rev-row="1"] [data-rev-field="by"]'), 'RR');
  words = await sheetWords();
  ok(words.includes('Bolt circle 125 → 130') && words.includes('Description') && (await pc(() => window.partcraft.drawing.sheet.revisions)) === 2, 'the revision block on the sheet: header and both rows, the description typed');
  ok((await pc(() => window.partcraft.drawing.sheet.texts.filter((t) => t.text === 'B').length)) >= 2, 'Rev. in the title block follows the latest revision (B) while none is typed');
  await pc(() => document.activeElement?.blur());   // in a text box Ctrl+Z is the browser's own undo
  await page.keyboard.press('Control+z'); await page.waitForTimeout(80);
  ok((await pc(() => window.partcraft.part.drawing.revisions[1].by)) === '', 'Ctrl+Z takes back the last edit only');
  await page.click('[data-props] [data-rev-delete="0"]'); await page.waitForTimeout(60);
  revs = await pc(() => window.partcraft.part.drawing.revisions);
  ok(revs.length === 1 && revs[0].rev === 'B', 'Delete removes a revision row');
  await shot('drawing-sheet-a1');

  // the PDF at its size
  const dl = page.waitForEvent('download');
  await page.click('[data-props] button:has-text("Export PDF")');
  const pdfPath = path.join(h.OUT, 'drawing-sheet.pdf');
  await (await dl).saveAs(pdfPath);
  if (spawnSync('which', ['pdftotext']).status === 0) {
    const info = spawnSync('pdfinfo', [pdfPath], { encoding: 'utf8' }).stdout, txt = spawnSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' }).stdout;
    ok(/Page size:\s+2383\.94 x 1683\.78 pts/.test(info) && ['FL-0050', 'Acme Fabrication', 'Aluminum 6061-T6', 'Bolt circle 125', 'General tolerance'].every((w) => txt.includes(w)), 'the PDF is one A1 page (2383.94 × 1683.78 pt) with the title block and the revision');
  } else console.log('  skip pdftotext missing');
  await page.selectOption('.pc-right label:has-text("Sheet") + select', 'ansi-b');
  await page.waitForFunction(() => window.partcraft.drawing?.sheet?.paper === 'ansi-b');
  ok((await sheetWords()).includes('ANSI B'), 'Sheet › ANSI B: the size cell says so');
  const back = await pc(() => { const p = window.partcraft.P.readPart(window.partcraft.P.toJSON(window.partcraft.part)); return { v: JSON.parse(window.partcraft.P.toJSON(window.partcraft.part)).version, sheet: p.drawing.sheet, number: p.drawing.title.number, revs: p.drawing.revisions.length, mat: p.material.name }; });
  ok(back.v === 3 && back.sheet === 'ansi-b' && back.number === 'FL-0050' && back.revs === 1 && back.mat === 'Aluminum 6061-T6', 'saved and read back: sheet, title block, revision, material (file version 3)');
  // MW.131: the drawing's status and stamp, on two sheets
  console.log('\n== drawing status and stamp (MW.131)');
  const stampAt = (k) => page.locator(`[data-props] select[data-stamp="${k}"], [data-props] input[data-stamp="${k}"]`);
  const choose = async (k, v) => { await stampAt(k).selectOption(v); await page.waitForTimeout(80); };
  const tick = async (on) => { await page.locator('[data-props] [data-stamp="on"] input').setChecked(on); await page.waitForTimeout(80); };
  const seen = () => page.evaluate(() => {
    const g = document.querySelector('[data-sheet] svg [data-status-stamp]');
    if (!g) return null;
    const ink = document.querySelector('[data-sheet] svg .pc-sheet-ink');
    const t = [...g.querySelectorAll('text')];
    return { place: g.dataset.statusStamp, words: t.map((x) => x.textContent), size: Number(t[0].getAttribute('font-size')), color: t[0].getAttribute('stroke') || t[0].getAttribute('fill'), fill: t[0].getAttribute('fill'), turned: /rotate\(-30\)/.test(t[0].getAttribute('transform')), under: !!(g.compareDocumentPosition(ink) & Node.DOCUMENT_POSITION_FOLLOWING), lines: g.querySelectorAll('line').length };
  });
  const showSheet = async (id) => { await page.selectOption('[data-props] [data-draw="sheet-pick"]', id); await page.waitForTimeout(150); };
  await page.click('[data-props] [data-draw="sheet-add"]'); await page.waitForTimeout(200);
  const ids = await page.$$eval('[data-props] [data-draw="sheet-pick"] option', (o) => o.map((x) => x.value));
  ok(ids.length === 2, 'a second sheet added');
  await choose('status', 'review');
  const nowDay = new Date().toISOString().slice(0, 10);
  let state = await pc(() => ({ s: window.partcraft.part.drawing.status, cell: !!window.partcraft.drawing.sheet.titleCells.Status }));
  words = await sheetWords();
  ok(state.s?.key === 'review' && state.s.date === nowDay && state.cell && words.includes('For review') && words.includes(nowDay), `Status › For review: the title block shows it with today's date (${nowDay})`);
  ok((await seen()) === null, 'no stamp until it is switched on');
  await tick(true);
  await choose('field1', 'number');
  await choose('field2', 'rev');
  let both = [];
  for (const id of ids) { await showSheet(id); both.push(await seen()); await shot('stamp-across-' + id); }
  ok(both.every((q) => q && q.place === 'across' && q.words[0] === 'FOR REVIEW' && q.words[1].includes(nowDay) && q.words[1].includes('Drawing no. FL-0050') && q.words[1].includes('Rev. B') && q.turned && q.under && q.fill === 'none'), 'Stamp across with Drawing no. and Rev.: both sheets, pale outline at 30°, before the lines: ' + JSON.stringify(both.map((q) => q?.words)));
  await showSheet(ids[0]);
  const medium = (await seen()).size;
  await choose('size', 'small');
  ok((await seen()).size < medium, 'Size › Small makes it smaller');
  await choose('place', 'corner'); await choose('color', 'blue'); await choose('size', 'large');
  const corner = await seen();
  ok(corner.place === 'corner' && corner.lines === 4 && corner.color === '#1c5fb5' && !corner.turned, 'Place › Box in the corner, color Blue: a framed box in that color');
  await shot('stamp-corner');
  await choose('place', 'across'); await choose('color', 'red'); await choose('size', 'medium');

  const pdfOf = async (name) => {
    const dl2 = page.waitForEvent('download');
    await page.click('[data-props] button:has-text("Export PDF")');
    const file = path.join(h.OUT, name);
    await (await dl2).saveAs(file);
    return spawnSync('pdftotext', ['-raw', file, '-'], { encoding: 'utf8' }).stdout.split('\f').slice(0, 2);
  };
  let pages = await pdfOf('stamp.pdf');
  ok(pages.length === 2 && pages.every((x) => x.includes('FOR REVIEW') && x.includes('For review') && x.includes('Drawing no. FL-0050')), 'Export PDF: both pages carry the stamp and the status cell');

  await choose('status', 'released');
  await tick(false);
  words = await sheetWords();
  ok((await seen()) === null && words.includes('Released') && !words.includes('For review'), 'Status Released, stamp off: the title block says Released, no stamp');
  pages = await pdfOf('released.pdf');
  ok(pages.length === 2 && pages.every((x) => x.includes('Released') && !x.includes('RELEASED')), 'its PDF: Released in both title blocks, no stamp');
  await pc(() => document.activeElement?.blur());
  const undo = async () => { await page.keyboard.press('Control+z'); await page.waitForTimeout(120); return pc(() => ({ k: window.partcraft.part.drawing.status?.key, on: !!window.partcraft.part.drawing.statusStamp?.on })); };
  const u1 = await undo(), u2 = await undo();
  ok(u1.k === 'released' && u1.on && u2.k === 'review' && u2.on && (await seen())?.words[0] === 'FOR REVIEW', 'Undo steps back one change at a time: first the stamp, then the status');
  await choose('status', 'own');
  await type(stampAt('words'), 'Quote only');
  ok((await seen())?.words[0] === 'QUOTE ONLY' && (await sheetWords()).includes('Quote only'), 'Other…: the typed words in the title block and the stamp');
  await type(stampAt('date'), '7/12/2026');
  ok((await pc(() => window.partcraft.part.drawing.status.date)) === nowDay, 'a date not as year-month-day is refused');
  await type(stampAt('date'), '2026-11-30');
  ok((await seen()).words[1].startsWith('2026-11-30') && (await sheetWords()).includes('2026-11-30'), 'the status date can be changed');

  // Save, reload, open
  const saved = page.waitForEvent('download');
  await pc(() => window.partcraft.mode === 'drawing' && document.querySelector('[data-cmd="save"]')?.click());
  const savedPath = path.join(h.OUT, 'stamped.partcraft.json');
  await (await saved).saveAs(savedPath);
  const savedText = fs.readFileSync(savedPath, 'utf8');
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'stamped.partcraft.json'), savedText);
  await built();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  const kept = await pc(() => ({ s: window.partcraft.part.drawing.status, st: window.partcraft.part.drawing.statusStamp }));
  ok(kept.s?.key === 'own' && kept.s.text === 'Quote only' && kept.s.date === '2026-11-30' && kept.st?.on && kept.st.fields.join() === 'number,rev' && (await seen())?.words[0] === 'QUOTE ONLY', 'saved, the page reloaded, opened again: status and stamp are back: ' + JSON.stringify(kept));

  await page.click('[data-props] button:has-text("Back to the model")');
  await page.waitForFunction(() => window.partcraft.mode !== 'drawing');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

// ---------------------------------------------------------------- 0.14 MW.193: stepped section, drawn windows, view on a face
/** `--row MW.193` runs this alone. Run with PC_EXACT=0 (what ships: the mesh kernel). */
export async function rowMW193(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const settled = async () => { await wait(); await page.waitForFunction(() => window.partcraft.drawing?.sheet && !window.partcraft.drawing.pending, null, { timeout: 30000 }); await wait(); };
  const at = (id, u, v) => pc(([id, u, v]) => { const m = window.partcraft.drawing.sheet.maps[id]; const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(...m.toSheet(u, v)).matrixTransform(g); return [p.x, p.y]; }, [id, u, v]);
  const clickView = async (id, u, v) => { const p = await at(id, u, v); await page.mouse.click(p[0], p[1]); await wait(150); };
  const menu = async (cmd) => { await page.click('[data-drawing-menu] > summary'); await page.click(`[data-drawing-menu] [data-cmd="${cmd}"]`); await wait(150); };
  const typeIn = async (name, v) => { const i = page.locator(`[data-props] [data-draw="${name}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settled(); };
  const words = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent).join(' | '));
  const area = (segs) => segs.reduce((a, g) => a + (g[0] * g[3] - g[2] * g[1]) / 2, 0);
  const data = () => pc(() => ({ views: window.partcraft.drawing.data.views, breakouts: window.partcraft.drawing.data.breakouts, missing: window.partcraft.drawing.data.missing }));
  const dr = () => pc(() => window.partcraft.part.drawing);
  const openJson = async (json) => {
    await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built();
    if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); }
  };
  const toDrawing = async () => { await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 }); await settled(); };
  const toModel = async () => { await page.evaluate(() => document.querySelector('[data-cmd="dr-back"]').click()); await page.waitForFunction(() => window.partcraft.mode !== 'drawing'); await wait(); };

  // the offer to recover unsaved work (this check leaves some behind)
  const later = async () => { await wait(600); const b = page.locator('[data-autosave-dialog][open] [data-autosave-later]'); if (await b.count()) await b.first().click(); };
  console.log('\n== MW.193: stepped section, broken-out rectangle and outline, auxiliary view on a face');
  // a plate 100 x 60 x 10: Ø8 holes at (20, 15) and (80, 45), a pocket x 40…60, v 20…40, 6 deep; the last 10 mm of the right end sloped at 30°
  const json = await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Plate'), sk = S.newSketch(), id = (x) => (typeof x === 'object' ? x.id : x);
    S.addRect(sk, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const a = S.newSketch(); S.addPoint(a, 20, 15); S.addPoint(a, 80, 45);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: a });
    P.addFeature(part, 'hole', { sketch: s2.id, d: 8, through: true });
    const q = S.newSketch(); S.addRect(q, [40, 20], [60, 40]);
    const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: q });
    P.addFeature(part, 'extrude', { sketch: s3.id, depth: 6, op: 'cut', end: 'blind' });
    const w = S.newSketch(), k = Math.tan(Math.PI / 6);
    const p = [[90, 10], [103, 10 - 13 * k], [103, 12], [90, 12]].map(([x, y]) => id(S.addPoint(w, x, y)));
    for (let i = 0; i < 4; i++) S.addLine(w, p[i], p[(i + 1) % 4]);
    const s4 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: w });
    P.addFeature(part, 'extrude', { sketch: s4.id, depth: 60, op: 'cut', end: 'blind' });
    return P.toJSON(part);
  });
  const wedge = 10 * 10 * Math.tan(Math.PI / 6) / 2;   // what the sloped end takes from a section
  await later();
  await openJson(json);
  await toDrawing();

  // 1. the stepped section, by clicking
  await menu('dr-ssection');
  await clickView('top', -2.5, 15); await clickView('top', 50, 15);
  await clickView('top', 53, 45);   // not square: moved onto the step
  ok(/moved so the step is square/.test(await h.statusText()), 'a click that would make a slanted step is moved, and the status line says so: ' + await h.statusText());
  await clickView('top', 102.5, 46.5);   // moved onto the leg
  await page.keyboard.press('Enter');
  await settled();
  let d = await dr();
  const sec = d.views?.at(-1);
  const L = sec?.line || [], close = (x, y) => Math.abs(x - y) < 0.05;   // a mouse pixel
  ok(sec?.type === 'section' && L.length === 4 && L[0][1] === L[1][1] && L[1][0] === L[2][0] && L[2][1] === L[3][1] && close(L[0][1], 15) && close(L[1][0], 50) && close(L[2][1], 45), 'Add view › Stepped section, four clicks and Enter: ' + JSON.stringify(sec?.line));
  let g = (await data()).views[sec.id];
  ok(Math.abs(area(g.cut) - (840 - wedge)) < 0.1, `the section cuts both holes: ${area(g.cut).toFixed(3)} mm² (by hand ${(840 - wedge).toFixed(3)})`);
  ok([16, 24, 76, 84].every((u) => g.cut.some((q) => Math.abs(q[0] - u) < 1e-3 && Math.abs(q[2] - u) < 1e-3)), 'hole walls at 16, 24, 76 and 84');
  ok(![...g.visible, ...g.cut].some((q) => Math.abs(q[0] - L[1][0]) < 2e-3 && Math.abs(q[2] - L[1][0]) < 2e-3), `no line at the step (x ${L[1]?.[0]})`);
  ok(!(await pc((id) => { const s = window.partcraft.drawing.sheet, m = s.maps[id], x = m.toSheet(window.partcraft.part.drawing.views.at(-1).line[1][0], 0)[0]; return s.strokes[0].segs.some((q) => Math.abs(q[0] - x) < 0.01 && Math.abs(q[2] - x) < 0.01 && q[1] > m.y - 1 && q[1] < m.y + m.h + 1); }, sec.id)), 'and none drawn there on the sheet');
  const marks = await pc(() => { const s = window.partcraft.drawing.sheet; return { thick: s.strokes.filter((x) => x.width === 0.7 && x.segs.length === 1).length, letters: s.texts.filter((t) => t.text === 'C').length }; });
  ok(marks.thick === 6 && marks.letters === 2 && /Section C-C/.test(await words()), `the cutting line on the top view has two corners (${marks.thick} thick strokes) and C at both ends`);
  await shot('mw193-1-stepped');
  // double-click ends it too (then Undo)
  await menu('dr-ssection');
  await clickView('top', -2, 5); await clickView('top', 30, 5); await clickView('top', 30, 55);
  { const p = await at('top', 102, 55); await page.mouse.dblclick(p[0], p[1]); await settled(); }
  ok((await dr()).views.length === 2 && (await dr()).views.at(-1).line.length === 4, 'a double-click ends a stepped line');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settled();
  ok((await dr()).views.length === 1, 'Undo takes it back');

  // 3. broken-out rectangle and a smooth five-point outline
  await menu('dr-breakrect');
  await clickView('top', 35, 15); await clickView('top', 65, 45);
  await settled();
  await typeIn('breakout-depth', 6);
  await typeIn('breakout-depth', 5);
  d = await dr();
  const rk = d.breakouts?.[0];
  let b = (await data()).breakouts[rk.id];
  ok(rk.shape === 'rect' && rk.depth === 5 && Math.abs(area(b.cut) - 500) < 4, `Add view › Broken-out rectangle over the pocket, depth 5: ${area(b.cut).toFixed(2)} mm² of cut face (by hand 500)`);
  ok(b.visible.length >= 4, `the window shows the pocket's inside (${b.visible.length} lines)`);
  await shot('mw193-3a-rect');
  await menu('dr-breakpoly');
  await clickView('top', 20, 22); await clickView('top', 34, 40); await clickView('top', 34, 22); await clickView('top', 20, 40);
  await page.keyboard.press('Enter'); await wait();
  ok(/crosses itself/.test(await h.statusText()) && (await dr()).breakouts.length === 1, 'an outline that crosses itself is refused in words');
  await page.locator('[data-props] [data-draw="smooth"] input').check();
  for (const [u, v] of [[68, 38], [84, 34], [88, 46], [82, 56], [70, 52]]) await clickView('top', u, v);
  await page.keyboard.press('Enter'); await settled();
  d = await dr();
  const ok2 = d.breakouts?.[1];
  b = ok2 && (await data()).breakouts[ok2.id];
  ok(ok2?.shape === 'outline' && ok2.smooth === true && ok2.pts.length === 5 && b && area(b.cut) > 150, `Broken-out outline, five points, Smooth ticked: a smooth window, ${b && area(b.cut).toFixed(1)} mm² of cut face`);
  ok((await page.locator('[data-props] [data-draw="breakout-smooth"]').count()) === 1 && (await page.locator('[data-props] [data-draw="breakout-w"]').count()) === 1, 'the view panel has both windows: size for the rectangle, Smooth for the outline');
  await typeIn('breakout-w', 32);
  ok(Math.abs((await dr()).breakouts[0].pts[1][0] - (await dr()).breakouts[0].pts[0][0] - 32) < 1e-6, 'Width (mm) changes the rectangle');
  await shot('mw193-3b-outline');

  // 4. the sloped face selected on the part, then the auxiliary view
  await toModel();
  const clickFace = async (test) => {
    const p = await pc((src) => {
      const f = window.partcraft.regen.faces.find(new Function('f', 'return ' + src)), v = window.partcraft.view, T = window.partcraft.host.THREE, r = v.canvas.getBoundingClientRect();
      const s = new T.Vector3(...f.at).project(v.camera);
      return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height];
    }, test);
    await page.mouse.click(p[0], p[1]); await wait();
  };
  await page.keyboard.press('Escape');
  // a curved face first: refused (points just inside the hole's wall are tried until the view picks it)
  const curved = () => pc(() => window.partcraft.pick?.kind === 'face' && !window.partcraft.pick.flat);
  const wall = await pc(() => {
    const v = window.partcraft.view, T = window.partcraft.host.THREE, r = v.canvas.getBoundingClientRect(), out = [];
    for (const [x, z] of [[20, -15], [80, -45]]) for (const y of [9.5, 8.5, 7]) for (let a = 0; a < 360; a += 30) {
      const s = new T.Vector3(x + 4 * Math.cos(a * Math.PI / 180), y, z + 4 * Math.sin(a * Math.PI / 180)).project(v.camera);
      out.push([r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height]);
    }
    return out;
  });
  for (const p of wall) { await page.mouse.click(p[0], p[1]); await wait(120); if (await curved()) break; }
  if (await curved()) {
    await toDrawing(); await menu('dr-aux');
    ok(/curved/.test(await h.statusText()) && (await dr()).views.length === 1, 'a curved face selected on the part is refused in words: ' + await h.statusText());
    await page.keyboard.press('Escape'); await toModel();
  } else console.log('  note: no curved face was picked; the refusal is not checked in this run');
  await clickFace("f.type === 'plane' && f.n[0] > 0.3 && f.n[1] > 0.3");
  ok(await pc(() => window.partcraft.pick?.kind === 'face' && window.partcraft.pick.flat), 'the sloped face is selected on the part');
  await toDrawing();
  await menu('dr-aux');
  await settled();
  d = await dr();
  const aux = d.views.at(-1);
  g = (await data()).views[aux.id];
  const slant = 10 / Math.cos(Math.PI / 6);
  ok(aux.type === 'aux' && !!aux.face?.name && !!g && /View on face D/.test(await words()), 'Add view › Auxiliary view: a view on that face, named View on face D: ' + JSON.stringify(aux));
  ok(await pc((id) => window.partcraft.drawing.sheet.maps[id].lined === false || !window.partcraft.drawing.sheet.maps[id].lined, aux.id) && (await page.inputValue('[data-props] [data-draw="line-up"]')) === '', 'its Line up says Not lined up');
  const longs = g.visible.filter((q) => Math.abs(q[1] - q[3]) < 1e-3 && Math.abs(Math.abs(q[2] - q[0]) - 60) < 1e-3);
  const pair = longs.flatMap((a) => longs.map((c) => [a, c])).find(([a, c]) => Math.abs(c[1] - a[1] - slant) < 1e-3);
  ok(!!pair, `the face shows its true shape: 60 wide and ${slant.toFixed(4)} high (long edges at v ${longs.map((q) => q[1].toFixed(3)).join(', ')})`);
  if (pair) {   // measure the sloped side on the sheet: a vertical dimension between two corners of the face
    const u = Math.min(pair[0][0], pair[0][2]);
    await page.evaluate(() => document.querySelector('[data-cmd="dr-dimv"]').click()); await wait();
    await clickView(aux.id, u, pair[0][1]); await clickView(aux.id, u, pair[1][1]);
    { const p = await at(aux.id, u, (pair[0][1] + pair[1][1]) / 2); await page.mouse.click(p[0] - 50, p[1]); await wait(300); }
    ok((await words()).includes('11.55'), 'a dimension on that side reads 11.55');
    await page.keyboard.press('Escape'); await wait();
  }
  await shot('mw193-4-face');

  // 5. PDF, save, reload
  const pdfPath = path.join(h.OUT, 'mw193.pdf');
  { const dl = page.waitForEvent('download'); await page.evaluate(() => document.querySelector('[data-cmd="dr-pdf"]').click()); await (await dl).saveAs(pdfPath); }
  const txt = spawnSync('pdftotext', ['-raw', pdfPath, '-'], { encoding: 'utf8' }).stdout || '';
  ok(/Section C-C/.test(txt) && /View on face D/.test(txt), 'Export PDF: the stepped section and the view on the face are in it (windows are lines: see the page picture)');
  spawnSync('pdftoppm', ['-r', '110', '-png', '-singlefile', pdfPath, path.join(h.OUT, 'mw193-pdf')]);
  const before = await pc(() => ({ drawing: JSON.stringify(window.partcraft.part.drawing), lines: window.partcraft.drawing.sheet.strokes.map((s) => s.segs.length).join() }));
  const saved = page.waitForEvent('download');
  await page.evaluate(() => document.querySelector('[data-cmd="save"]').click());
  const savedPath = path.join(h.OUT, 'mw193.partcraft.json');
  await (await saved).saveAs(savedPath);
  const text = fs.readFileSync(savedPath, 'utf8');
  await h.open();
  await later();
  await openJson(text);
  await toDrawing();
  const after = await pc(() => ({ drawing: JSON.stringify(window.partcraft.part.drawing), lines: window.partcraft.drawing.sheet.strokes.map((s) => s.segs.length).join() }));
  const key = (t) => JSON.stringify(JSON.parse(t), (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
  ok(key(after.drawing) === key(before.drawing) && after.lines === before.lines, `saved (file version ${JSON.parse(text).version}), the page reloaded, opened again: the drawing is unchanged (${after.lines})`);

  // 2. a hole moves in the part: the section follows
  const moved = JSON.parse(text);
  const pts = moved.features.find((f) => f.type === 'sketch' && JSON.stringify(f.sketch).includes('20') && f.plane.kind === 'face');
  const n = JSON.stringify(pts.sketch).replace(/"x":20,"y":15/, '"x":30,"y":15');
  pts.sketch = JSON.parse(n);
  await toModel();
  await openJson(JSON.stringify(moved));
  await toDrawing();
  g = (await data()).views[sec.id];
  ok([26, 34].every((u) => g.cut.some((q) => Math.abs(q[0] - u) < 1e-3 && Math.abs(q[2] - u) < 1e-3)), 'the first hole moved to x 30 in the part: the section follows (walls at 26 and 34)');

  // a drawing saved before: an aligned section and a round window open as they did
  const old = await pc(() => { const { P } = window.partcraft; const part = P.readPart(P.toJSON(window.partcraft.part)); part.drawing = { section: { of: 'front' }, detail: null, notes: [], views: [{ id: 'v1', type: 'section', of: 'top', line: [[0, 15], [50, 15], [90, 40]], letter: 'C' }], breakouts: [{ id: 'k2', of: 'top', at: [50, 30], r: 12 }], nextId: 3 }; return P.toJSON(part); });
  ok(JSON.parse(old).version < JSON.parse(text).version, `a drawing with only the older views keeps an older file version (${JSON.parse(old).version})`);
  await toModel();
  await openJson(old);
  await toDrawing();
  const o = await data();
  ok(o.views.v1?.cut.length > 0 && o.breakouts.k2?.cut.length > 0 && !o.missing.length, 'an aligned section and a round window are made as before');
  await toModel();
  const app = h.problems.filter((p) => !/status of 429|Too Many Requests/.test(p));
  ok(app.length === 0, 'no console errors' + (app.length ? ': ' + app.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  const row = process.argv.includes('--row') ? process.argv[process.argv.indexOf('--row') + 1] : null;
  try { if (row !== 'MW.193') await run(h); if (!row || row === 'MW.193') await rowMW193(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
