#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-border-edit.mjs — 0.16 MW.1078 at /lab/partcraft: edit your own border and title block on the sheet (Edit border…, snapping,
 * text height and alignment, Insert field, box corner grips, one Undo step each, the Fields list, template and reopen, PDF).
 * Acceptance 1 to 7 of docs/market-builds/MW.1078.md.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1078 --lab --timeout 600 -- tools/partcraft-test/browser-border-edit.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev tools/partcraft-test
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4200 2970" width="420mm" height="297mm">
 <rect x="100" y="100" width="4000" height="2770" fill="none" stroke="#000" stroke-width="7"/>
 <line x1="2400" y1="2500" x2="2900" y2="2500" stroke="#000" stroke-width="1"/><line x1="2900" y1="2500" x2="3500" y2="2500" stroke="#000" stroke-width="1"/><line x1="3500" y1="2500" x2="4100" y2="2500" stroke="#000" stroke-width="1"/>
 <line x1="2400" y1="2800" x2="2900" y2="2800" stroke="#000" stroke-width="1"/><line x1="2900" y1="2800" x2="3500" y2="2800" stroke="#000" stroke-width="1"/><line x1="3500" y1="2800" x2="4100" y2="2800" stroke="#000" stroke-width="1"/>
 <line x1="2400" y1="2500" x2="2400" y2="2800" stroke="#000" stroke-width="1"/><line x1="2900" y1="2500" x2="2900" y2="2800" stroke="#000" stroke-width="1"/><line x1="3500" y1="2500" x2="3500" y2="2800" stroke="#000" stroke-width="1"/><line x1="4100" y1="2500" x2="4100" y2="2800" stroke="#000" stroke-width="1"/>
 <text x="2450" y="2600" font-size="50">Name here</text>
 <text x="2950" y="2640" font-size="40">Drawn</text>
 <text x="3550" y="2600" font-size="40">Date</text>
</svg>`;

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const wait = (ms) => page.waitForTimeout(ms);
  console.log('\n== MW.1078: edit your border and title block');
  const part = h.F.flange().part; part.drawing = { section: { of: 'front' } };
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), JSON.stringify(part));
  await built();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); }
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
  const border = () => pc(() => window.partcraft.part.drawing?.border || null);
  const J = async () => JSON.stringify(await border());
  const sheetTexts = () => pc(() => window.partcraft.drawing.sheet.texts);

  // 7: the standard border has no Edit border… button
  ok(await page.locator('[data-props] [data-border-edit="open"]').count() === 0, '7: the standard border: no Edit border button');
  await pc(() => { const b = document.querySelector('[data-props] [data-border-read]'); b?.closest('details')?.setAttribute('open', ''); });
  await page.locator('[data-props] [data-border-read]').scrollIntoViewIfNeeded();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-props] [data-border-read]')]);
  await chooser.setFiles({ name: 'office.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await page.waitForFunction(() => !!window.partcraft.part.drawing?.border, null, { timeout: 10000 });
  await wait(500);
  const b0 = await border(), J0 = JSON.stringify(b0);
  ok(b0 && b0.lines.length === 14 && b0.texts.length === 3, 'the SVG is read as a border: ' + b0?.lines.length + ' lines, ' + b0?.texts.length + ' words');
  const idxOf = (b, s) => b.texts.findIndex((q) => q.text === s);
  ok(await page.locator('[data-props] [data-border-edit="open"]').count() === 1, '1: Edit border… is there once the drawing has its own border');
  await page.click('[data-props] [data-border-edit="open"]');
  await page.waitForSelector('[data-border-edit-layer]'); await wait(300);
  ok(await page.locator('[data-props] [data-border-edit]:not([data-border-edit="open"])').count() === 1, 'the editor block is in the Drawing panel');
  await shot('border-edit-open');
  const clientOf = (x, y) => page.evaluate(([x, y]) => { const L = document.querySelector('[data-border-edit-layer]'), g = L.firstChild; const m = g.getAttribute('transform').match(/matrix\(([^)]+)\)/)[1].split(/[ ,]+/).map(Number); const r = L.getBoundingClientRect(); return [r.left + m[0] * x + m[4], r.top + m[3] * y + m[5]]; }, [x, y]);
  const kpx = await page.evaluate(() => { const g = document.querySelector('[data-border-edit-layer]').firstChild; return +g.getAttribute('transform').match(/matrix\(([^ ]+)/)[1]; });
  const undo = async (n) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Control+z'); await wait(350); } };

  // 4 first, on the border as it was read: Add line, Add box, Add words, Delete; Undo four times
  console.log('-- 4: Add line, Add box, Add words, Delete; four Undo steps');
  await page.click('[data-b-edit-add-line]'); await wait(300);
  ok((await border()).lines.length === 15, '4: Add line: 15 lines');
  await page.click('[data-b-edit-add-box]'); await wait(300);
  ok((await border()).lines.length === 19, '4: Add box: 19 lines');
  await page.click('[data-b-edit-add-words]'); await wait(300);
  ok((await border()).texts.length === 4, '4: Add words: 4 words');
  await page.click('[data-b-edit-delete]'); await wait(300);
  ok((await border()).texts.length === 3, '4: Delete: the new word is gone');
  await page.locator('[data-border-edit-layer]').focus();
  await undo(4);
  ok((await J()) === J0, '4: Undo four times: the border is as it was read, equal by JSON.stringify');

  // 1: click a word, drag it, it snaps to the base line of the word beside it
  console.log('-- 1: pick and drag a word; snap to a base line');
  const bi = idxOf(b0, 'Drawn'), ai = idxOf(b0, 'Name here');
  const A = b0.texts[ai], B = b0.texts[bi];
  const dyMm = A.y - B.y;   // B is a little lower than A
  let [cx, cy] = await clientOf(B.x + 2, B.y + 1);
  await page.mouse.move(cx, cy); await page.mouse.down(); await wait(250);
  ok((await page.locator('[data-b-edit-text]').inputValue()) === 'Drawn', '1: a click on the word picks it (the side block shows its text)');
  await page.mouse.move(cx + 6, cy - 4, { steps: 3 });
  await page.mouse.move(cx + 6, cy - (dyMm - 0.8) * kpx, { steps: 4 });   // within the snap distance of the base line of "Name here"
  ok(await page.locator('[data-bedit-snap="baseline"]').count() === 1 && /base line/.test(await page.locator('[data-bedit-snap-label]').textContent()), '1: the snap mark shows, named "base line"');
  await shot('border-edit-snap');
  await page.mouse.up(); await wait(400);
  let b1 = await border();
  ok(Math.abs(b1.texts[bi].y - A.y) < 1e-6 && Math.abs(b1.texts[bi].x - (B.x + 6 / kpx)) < 0.3, `1: the word moved and its base line is the other word's (${b1.texts[bi].y} = ${A.y})`);
  // tick off: it moves freely
  await page.locator('[data-b-edit-snap]').uncheck();
  [cx, cy] = await clientOf(b1.texts[bi].x + 2, b1.texts[bi].y + 1);
  await page.mouse.move(cx, cy); await page.mouse.down();
  await page.mouse.move(cx, cy - (2 * kpx), { steps: 4 });
  ok(await page.locator('[data-bedit-snap]').count() === 0, '1: Snap off: no snap mark');
  await page.mouse.up(); await wait(400);
  b1 = await border();
  ok(Math.abs(b1.texts[bi].y - A.y - 2) < 0.3, `1: Snap off: it moved freely (${(b1.texts[bi].y - A.y).toFixed(2)} mm off the base line)`);
  await page.locator('[data-b-edit-snap]').check();

  // 2: height 5 and Middle; change the text; insert the field for the title
  console.log('-- 2: height, alignment, text, Insert field');
  await page.locator('[data-b-edit-height]').fill('5'); await page.locator('[data-b-edit-height]').press('Tab'); await wait(400);
  await page.locator('[data-b-edit-align]').selectOption('middle'); await wait(400);
  let b2 = await border();
  ok(b2.texts[bi].size === 5 && b2.texts[bi].anchor === 'middle', '2: height 5, Middle are saved on the word');
  const st = (await sheetTexts()).find((q) => q.text === 'Drawn');
  ok(st && Math.abs(st.size - 5) < 1e-6 && st.anchor === 'middle', '2: the sheet draws it so: ' + JSON.stringify(st && { size: st.size, anchor: st.anchor }));
  await page.locator('[data-b-edit-text]').fill('Part: '); await page.locator('[data-b-edit-text]').press('Tab'); await wait(300);
  await page.locator('[data-b-edit-insert]').selectOption('title'); await wait(500);
  b2 = await border();
  ok(b2.texts[bi].text === 'Part: {title}', '2: the word holds Part: {title}: ' + b2.texts[bi].text);
  const title = await pc(() => window.partcraft.drawing.sheet.borderValues.title);
  ok(title && (await sheetTexts()).some((q) => q.text === 'Part: ' + title), '2: the sheet shows the part title there: "Part: ' + title + '"');
  await shot('border-edit-word');

  // 3: pick a line of a cell: four corner grips; drag a corner 10 mm
  console.log('-- 3: a box: corner grips and resize');
  const cell = b2.lines.findIndex((g) => g[1] === g[3] && Math.abs(g[1] - (b2.h - 2500 * b2.h / 2970)) < 0.3 && Math.abs(g[0] - 2400 * b2.w / 4200) < 0.3 && Math.abs(g[2] - 2900 * b2.w / 4200) < 0.3);
  ok(cell >= 0, '3: found the first cell edge');
  const cl = b2.lines[cell];
  [cx, cy] = await clientOf((cl[0] + cl[2]) / 2, cl[1]);
  await page.mouse.click(cx, cy); await wait(300);
  const grips = await page.locator('[data-bedit-grip]').evaluateAll((l) => l.map((e) => e.dataset.beditGrip).sort().join());
  ok(grips === 'bl,br,tl,tr', '3: a line of a cell: the box\'s four corner grips (' + grips + ')');
  // the cell is 2400..2900 wide and lies left of the cell at 2900..3500; its right side is shared: drag the lower right grip 10 mm right
  const x1 = Math.max(cl[0], cl[2]), yLow = Math.min(...b2.lines.filter((g) => Math.abs(g[0] - cl[0]) < 0.2 && g[0] === g[2]).flatMap((g) => [g[1], g[3]]));
  const yTop = Math.max(...b2.lines.filter((g) => Math.abs(g[0] - cl[0]) < 0.2 && g[0] === g[2]).flatMap((g) => [g[1], g[3]]));
  const topRight = [x1, yTop];
  [cx, cy] = await clientOf(...topRight);
  await page.locator('[data-b-edit-snap]').uncheck();
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 10 * kpx, cy, { steps: 5 }); await page.mouse.up(); await wait(500);
  const b3 = await border();
  const shared = (b, x, tl = 0.05) => b.lines.filter((g) => (Math.abs(g[0] - x) < tl || Math.abs(g[2] - x) < tl)).length;
  const oldX = x1, newX = x1 + 10;
  ok(shared(b3, newX, 0.4) > 0 && shared(b3, oldX) === 0 && shared(b2, oldX) > 0, `3: the cell is 10 mm wider: its right side is at x ${newX.toFixed(1)}; ${shared(b3, oldX)} line ends left at the old side (was ${shared(b2, oldX)})`);
  ok(b3.lines.filter((g) => Math.abs(g[0] - newX) < 0.4 && Math.abs(g[2] - newX) < 0.4).length === 1, '3: the side line moved and the lines that met it still meet it');
  const metOld = b2.lines.filter((g) => Math.abs(g[0] - oldX) < 0.05 || Math.abs(g[2] - oldX) < 0.05).length;
  ok(metOld > 0 && shared(b3, newX, 0.4) === metOld, `3: every line end that sat on the moved side followed (${metOld} → ${shared(b3, newX)})`);
  await shot('border-edit-box');
  await page.locator('[data-b-edit-snap]').check();

  // 5: the Fields list
  console.log('-- 5: the Fields list');
  const rows = await page.locator('[data-b-edit-field]').evaluateAll((l) => l.map((e) => ({ f: e.dataset.bEditField, used: e.dataset.bEditUsed, text: e.textContent })));
  ok(rows.length >= 15, '5: the list names every field (' + rows.length + ')');
  const tr = rows.find((r) => r.f === 'title'), un = rows.find((r) => r.f === 'mass');
  ok(tr.used === '1' && /used in 1/.test(tr.text) && tr.text.includes(title), '5: title: used once, shows ' + title + ' → ' + tr.text);
  ok(un.used === '0' && /not used/.test(un.text), '5: an unused field is marked: ' + un.text);

  // 7: keyboard: nudge with arrows; pick with the side block
  console.log('-- 7: keyboard');
  await page.click('[data-b-edit-next-word]'); await wait(200);
  const before = await border(), idx = (await page.locator('[data-b-edit-text]').inputValue());
  const pickedIdx = before.texts.findIndex((q) => q.text === idx);
  await page.keyboard.press('ArrowRight'); await wait(300);
  await page.keyboard.press('Shift+ArrowUp'); await wait(300);
  const after = await border();
  ok(Math.abs(after.texts[pickedIdx].x - before.texts[pickedIdx].x - 0.5) < 1e-6 && Math.abs(after.texts[pickedIdx].y - before.texts[pickedIdx].y - 5) < 1e-6, '7: Pick next word, then arrows nudge 0.5 mm and Shift 5 mm');
  await page.keyboard.press('Escape'); await wait(150);
  ok(await page.locator('[data-bedit-pick]').count() === 0 && await page.locator('[data-border-edit-layer]').count() === 1, '7: Esc drops the pick, the mode stays');
  await page.keyboard.press('Escape'); await wait(300);
  ok(await page.locator('[data-border-edit-layer]').count() === 0, '7: a second Esc leaves the mode');
  await page.click('[data-props] [data-border-edit="open"]'); await page.waitForSelector('[data-border-edit-layer]');

  // 6: Done, save as a template, a new drawing from it, save and reopen, PDF
  console.log('-- 6: Done, template, reopen, PDF');
  await page.click('[data-b-edit-done]'); await wait(300);
  ok(await page.locator('[data-border-edit-layer]').count() === 0 && !!(await border()), '6: Done leaves the mode; the drawing keeps the border');
  const edited = await J();
  await page.locator('[data-template-name]').fill('Edited office'); await page.click('[data-template-save]'); await wait(400);
  await page.click('[data-border-remove]'); await wait(400);
  ok(!(await border()), '6: the border removed');
  await page.click('[data-template-apply]'); await wait(800);
  ok((await J()) === edited, '6: the template carries the edited border (equal by JSON)');
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), saved); await built();
  ok((await J()) === edited, '6: save and reopen: the same border');
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
  const dl = page.waitForEvent('download');
  await page.click('[data-props] button:has-text("Export PDF")');
  const pdfPath = path.join(h.OUT, 'border-edit.pdf');
  await (await dl).saveAs(pdfPath);
  const { spawnSync } = await import('node:child_process');
  if (spawnSync('which', ['pdftotext']).status === 0) {
    const txt = spawnSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' }).stdout;
    ok(txt.includes('Part: ' + title), '6: the PDF has the edited word "Part: ' + title + '"');
  } else {
    const fs = await import('node:fs'), zlib = await import('node:zlib');
    const raw = fs.readFileSync(pdfPath); let all = '', at = 0;
    for (;;) { const i = raw.indexOf('stream', at); if (i < 0) break; const e = raw.indexOf('endstream', i); if (e < 0) break; let st = i + 6; if (raw[st] === 13) st++; if (raw[st] === 10) st++; try { all += zlib.inflateSync(raw.subarray(st, e)).toString('latin1'); } catch { all += raw.subarray(st, e).toString('latin1'); } at = e + 9; }
    const tj = [...all.matchAll(/\((.*?)\) Tj/g)].map((x) => x[1]).join(' | ');
    ok(tj.includes('Part: ' + title), '6: the PDF holds the edited word "Part: ' + title + '" (' + tj.length + ' characters of text read)');
  }
  await shot('border-edit-final');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  const errors = h.problems.filter((x) => !/status of 429/.test(x));
  h.ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await h.finish();
}
