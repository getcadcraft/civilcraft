#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-align-lines.mjs — MW.79 alignment lines in the lab page https://getcadcraft.com/lab/partcraft (headless Chromium,
 * the shipped mesh kernel): an assembly drawing with auto balloons; a level line drawn above the view, balloons dragged onto
 * it, the line dragged, Even spacing, a fourth balloon, the view moved, a balloon dragged away, hide and PDF, delete, undo,
 * save and reload, and Auto balloons › On a line › Right.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-align-lines.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/align-lines/browser');
fs.mkdirSync(TMP, { recursive: true });

async function asmFile() {
  const imp = (f) => import(DEV + f);
  const P = await imp('part.js'), S = await imp('sketch.js'), A = await imp('assembly.js'), V = await imp('vec.js'), I18N = await imp('i18n.js');
  const { solveSketch } = await imp('solver.js');
  I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const box = (name, w, h, d) => { const part = P.newPart(name), sk = S.newSketch(); S.addRect(sk, [0, 0], [w, h]); solveSketch(sk); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: d }); return part; };
  const asm = A.newAssembly('Clamp stack');
  A.insertPart(asm, box('Base', 80, 60, 10));
  A.insertPart(asm, box('Block', 30, 30, 20), { place: V.translation([10, 10, -20]) });
  const pin = A.insertPart(asm, box('Pin', 8, 8, 30), { place: V.translation([55, 10, -20]) });
  A.insertPart(asm, box('Pin', 8, 8, 30), { pid: pin.part, place: V.translation([68, 10, -20]) });
  const file = path.join(TMP, 'Clamp stack.partcraft-asm.json');
  fs.writeFileSync(file, A.toJSON(asm));
  return file;
}

export async function run(h) {
  const ROW = process.argv.includes('--row') ? process.argv[process.argv.indexOf('--row') + 1] : null;
  let d;
  const { page, ok, pc, built, shot, tool } = h;
  const appProblems = () => h.problems.filter((p) => !/status of 429 \(Too Many Requests\)/.test(p));
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 30000 }); await wait(80); };
  const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  const clickSheet = async (x, y, mods) => { const p = await toScreen(x, y); if (mods) await page.keyboard.down(mods); await page.mouse.click(p[0], p[1]); if (mods) await page.keyboard.up(mods); await wait(180); };
  const dragSheet = async (from, dx, dy) => { const a = await toScreen(from[0], from[1]), b = await toScreen(from[0] + dx, from[1] + dy); await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up(); await wait(250); await settled(); };
  const menu = async (cmd) => { await page.click('[data-annot-menu] > summary'); await page.click(`[data-annot-menu] [data-cmd="dr-${cmd}"]`); await wait(200); };
  const status = () => h.statusText();
  const drawing = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.drawing || {})));
  const onSheet = () => pc(() => window.partcraft.drawing.sheet.items.map((q) => ({ id: q.id, kind: q.kind, view: q.view, box: q.box, anchor: q.anchor, text: q.text, a: q.a, b: q.b })));
  const mid = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const sheetKey = async (k) => { await page.focus('[data-sheet] svg'); await page.keyboard.press(k); await wait(250); await settled(); };
  const near = (a, b, tol = 0.15) => Math.abs(a - b) <= tol;
  const balloons = async () => (await onSheet()).filter((q) => q.kind === 'balloon');
  const guide = async () => (await drawing()).items?.find((q) => q.kind === 'guide');
  const sheetPaper = () => pc(() => [window.partcraft.drawing.sheet.w, window.partcraft.drawing.sheet.h]);

  if (ROW !== 'part') {
  const file = await asmFile();
  await h.open(); await pc(() => window.partcraft.built()); await wait(1500);
  await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close(); d.remove(); } });
  await pc(([t]) => window.partcraft.openText(t, 'Clamp stack.partcraft-asm.json'), [fs.readFileSync(file, 'utf8')]);
  await pc(() => window.partcraft.asmBuilt()); await wait(500);
  await page.click('[data-props] [data-asm-sheet]'); await settled();
  await page.click('[data-props] [data-balloon-auto]'); await settled();
  let bal = await balloons();
  ok(bal.length === 3, 'three auto balloons: ' + await status());
  const iso = await pc(() => { const m = window.partcraft.drawing.sheet.maps.iso; return { x: m.x, y: m.y, w: m.w, h: m.h }; });
  const [W, H] = await sheetPaper();

  console.log('-- 1 draw a level line above the view, drag three balloons onto it');
  const lineY = Math.min(H - 22, iso.y + iso.h + 12), x0 = iso.x, x1 = iso.x + iso.w;
  await menu('guide');
  ok(/first end/i.test(await status()), 'the tool asks for the first end: ' + await status());
  await clickSheet(x0, lineY); await clickSheet(x1, lineY + 2, 'Shift'); await settled();
  let g = await guide();
  ok(g && g.sheet === 's1' && g.a[1] === g.b[1] && near(g.a[1], lineY, 0.6), 'a guide is saved and Shift kept it level: ' + JSON.stringify(g));
  ok(await page.locator('[data-sheet] svg [data-guide]').count() === 1, 'it is drawn on screen');
  await shot('line-drawn');
  bal = (await balloons()).sort((p, q) => mid(p.box)[0] - mid(q.box)[0]);
  const spots = [0.25, 0.5, 0.8].map((f) => x0 + (x1 - x0) * f);
  const order = [];
  for (let i = 0; i < 3; i++) {
    const cur = (await balloons()).find((q) => q.id === bal[i].id), c = mid(cur.box);
    await dragSheet(c, spots[i] - c[0], lineY + 1 - c[1]);   // 1 mm off the line: within reach
    order.push(bal[i].id);
  }
  d = await drawing(); let gid = d.items.find((q) => q.kind === 'guide').id;
  bal = await balloons();
  ok(order.every((id) => d.items.find((q) => q.id === id).on === gid), 'each balloon snapped on (on = the guide)');
  ok(bal.every((q) => near(mid(q.box)[1], lineY, 0.05)), 'and sits on the line by its circle middle: y = ' + bal.map((q) => mid(q.box)[1].toFixed(2)).join(', '));
  await shot('three-on-line');

  console.log('-- 2 drag the line up');
  const anchors0 = Object.fromEntries(bal.map((q) => [q.id, q.anchor]));
  const gap = (x1 - x0) * 0.1;   // a spot on the line between two balloons
  await dragSheet([x0 + (x1 - x0) * 0.375, lineY], 0, 10);
  bal = await balloons();
  g = await guide();
  ok(near(g.a[1], lineY + 10, 0.05) && bal.every((q) => near(mid(q.box)[1], lineY + 10, 0.05)), 'the line went up 10 mm and the balloons with it: ' + bal.map((q) => mid(q.box)[1].toFixed(2)).join(', ') + ' / line ' + g.a[1]);
  ok(bal.every((q) => near(q.anchor[0], anchors0[q.id][0], 0.01) && near(q.anchor[1], anchors0[q.id][1], 0.01)), 'their leaders still point at their parts');
  void gap;

  console.log('-- 3 Even spacing, then a fourth balloon');
  await page.selectOption('[data-props] [data-item-field="spacing"]', 'even'); await settled();
  bal = (await balloons()).sort((p, q) => mid(p.box)[0] - mid(q.box)[0]);
  let xs = bal.map((q) => mid(q.box)[0]);
  ok(near(xs[1] - xs[0], xs[2] - xs[1], 0.05) && near(xs[0], g.a[0] + (g.b[0] - g.a[0]) / 4, 0.05), 'Even: gaps equal (' + xs.map((v) => v.toFixed(2)).join(', ') + ') and at 1/4, 2/4, 3/4 of the line');
  // a fourth, by hand
  const target = await pc(() => { const pcx = window.partcraft, a = pcx.asm, i = a.instances[0], m = pcx.drawing.sheet.maps.front; const b = pcx.asmBuilds.get(i.part).stats.bbox; return m.toSheet(...m.project([(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2])); });
  await menu('balloon'); await clickSheet(target[0], target[1]); await clickSheet(target[0] - 20, target[1] - 20); await settled();
  bal = await balloons();
  const four = bal.find((q) => !order.includes(q.id));
  ok(bal.length === 4 && four, 'a fourth balloon placed by hand');
  const lineNow = (await guide()).a[1], c4 = mid(four.box);
  await dragSheet(c4, (x0 + (x1 - x0) * 0.9) - c4[0], lineNow + 0.8 - c4[1]);
  bal = (await balloons()).sort((p, q) => mid(p.box)[0] - mid(q.box)[0]);
  xs = bal.map((q) => mid(q.box)[0]);
  const gs = [xs[1] - xs[0], xs[2] - xs[1], xs[3] - xs[2]];
  ok(bal.length === 4 && gs.every((v) => near(v, gs[0], 0.05)) && bal.every((q) => near(mid(q.box)[1], lineNow, 0.05)), 'four on the line, all respaced evenly: gaps ' + gs.map((v) => v.toFixed(2)).join(', '));
  await shot('four-even');

  console.log('-- 4 move the view');
  const before = Object.fromEntries(bal.map((q) => [q.id, { c: mid(q.box), a: q.anchor }]));
  const im = await pc(() => { const m = window.partcraft.drawing.sheet.maps.iso; return [m.x + m.w / 2, m.y + m.h / 2]; });
  // press on an empty part of the iso view (not on a balloon): the view's centre
  await dragSheet(im, 0, -12);
  bal = await balloons();
  const moved = bal.filter((q) => !near(q.anchor[1], before[q.id].a[1], 0.3)).length;
  ok(moved >= 1 && bal.every((q) => near(mid(q.box)[1], lineNow, 0.05) && near(mid(q.box)[0], before[q.id].c[0], 0.05)), 'the view moved (' + moved + ' anchors) and the balloons stayed on the line, at the same places');
  await shot('view-moved');

  console.log('-- 5 drag one balloon well away');
  const away = (await balloons()).sort((p, q) => mid(p.box)[0] - mid(q.box)[0])[1], ca = mid(away.box);
  await dragSheet(ca, 0, -35);
  d = await drawing();
  bal = (await balloons()).sort((p, q) => mid(p.box)[0] - mid(q.box)[0]);
  const onLine = bal.filter((q) => d.items.find((i) => i.id === q.id).on);
  const xs3 = onLine.map((q) => mid(q.box)[0]);
  ok(d.items.find((q) => q.id === away.id).on === undefined && onLine.length === 3 && near(xs3[1] - xs3[0], xs3[2] - xs3[1], 0.05) && near(xs3[0], g.a[0] + (g.b[0] - g.a[0]) / 4, 0.05), 'it is free and the other three are respaced at 1/4, 2/4, 3/4');
  await sheetKey('Control+z');
  d = await drawing();
  ok(d.items.find((q) => q.id === away.id).on === gid, 'undo puts it back on the line');

  console.log('-- 7 hide the lines and the PDF');
  const strokesA = await pc(() => JSON.stringify(window.partcraft.drawing.sheet.strokes));
  await page.focus('[data-sheet] svg'); await page.keyboard.press('Escape'); await wait(200);
  const setShow = async (on) => { const r = await pc((on) => { const e = document.querySelector('[data-props] [data-guide-show]'); if (!e) return document.querySelector('[data-props]')?.innerHTML.slice(0, 600) || 'no panel'; const i = e.matches('input') ? e : e.querySelector('input'); if (i.checked !== on) i.click(); return 'ok'; }, on); if (r !== 'ok') console.log('panel:', r); await settled(); };
  const sw2 = null;
  await setShow(false);

  ok(await page.locator('[data-sheet] svg [data-guide]').count() === 0 && (await drawing()).hideGuides === true, 'Show alignment lines off: the line vanishes on screen');
  d = await drawing();
  ok((await balloons()).length === 4 && d.items.filter((q) => q.on === gid).length === 4, 'items stay (and stay attached)');
  const strokesB = await pc(() => JSON.stringify(window.partcraft.drawing.sheet.strokes));
  ok(strokesA === strokesB, 'the sheet strokes (what prints) are the same with the line shown or hidden');
  await setShow(true);
  const pdf = path.join(TMP, 'lines.pdf');
  const [dl] = await Promise.all([page.waitForEvent('download'), tool('dr-pdf')]);
  await dl.saveAs(pdf);
  const pdfText = fs.readFileSync(pdf).toString('latin1');
  ok(pdfText.startsWith('%PDF') && !/data-guide/.test(pdfText), 'the PDF is made, and the sheet it prints has no alignment-line stroke (sheet strokes equal above)');
  const dash = await pc(() => window.partcraft.drawing.sheet.strokes.filter((s) => s.dash && s.dash.join() === '3,1.6').length);
  ok(dash === 0, 'no 3 / 1.6 dashed stroke in what is printed');

  console.log('-- 8 delete, undo, save, reload');
  const posBefore = Object.fromEntries((await balloons()).map((q) => [q.id, mid(q.box)]));
  await page.click('[data-props] [data-guide-pick]'); await wait(200);
  await page.focus('[data-sheet] svg'); await page.keyboard.press('Delete'); await wait(250); await settled();
  d = await drawing();
  const posAfter = Object.fromEntries((await balloons()).map((q) => [q.id, mid(q.box)]));
  ok(!d.items.some((q) => q.kind === 'guide') && !d.items.some((q) => q.on) && Object.keys(posBefore).every((k) => near(posBefore[k][0], posAfter[k][0], 0.01) && near(posBefore[k][1], posAfter[k][1], 0.01)), 'delete: the line is gone and every balloon stays where it was');
  await sheetKey('Control+z');
  d = await drawing();
  ok(d.items.some((q) => q.kind === 'guide') && d.items.filter((q) => q.on).length === 4, 'undo: the line and the four attachments are back');
  const text = await pc(() => JSON.stringify(window.partcraft.asm));
  await pc(() => window.partcraft.leaveDrawing()); await wait(300);
  h.page.once('dialog', (dlg) => dlg.accept());
  await pc(([t]) => { window.partcraft.openText(t, 'Clamp stack.partcraft-asm.json'); }, [text]); await wait(500);
  if (await page.isVisible('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await wait(800); await pc(() => window.partcraft.asmBuilt()); await wait(300);
  await tool('drawing'); await settled();
  d = await drawing();
  ok(d.items.some((q) => q.kind === 'guide' && q.spacing === 'even') && d.items.filter((q) => q.on === gid).length === 4 && await page.locator('[data-sheet] svg [data-guide]').count() === 1, 'save and reload: the line, Even, and the four attachments are back');

  console.log('-- 9 Auto balloons › On a line › Right');
  // fresh drawing state: remove every balloon and the line, then auto balloons on a line at the right
  await pc(() => { const a = window.partcraft.asm.drawing; a.items = (a.items || []).filter((q) => q.kind !== 'balloon' && q.kind !== 'guide'); });
  await pc(() => window.partcraft.leaveDrawing()); await tool('drawing'); await settled();
  await page.click('[data-props] [data-balloon-line-side="right"]'); await settled();
  d = await drawing();
  const g2 = d.items.find((q) => q.kind === 'guide'), b2 = d.items.filter((q) => q.kind === 'balloon');
  const im2 = await pc(() => { const m = window.partcraft.drawing.sheet.maps.iso; return { x: m.x, w: m.w }; });
  bal = (await balloons());
  ok(g2 && g2.spacing === 'even' && g2.a[0] === g2.b[0] && g2.a[0] > im2.x + im2.w && b2.length === 3 && b2.every((q) => q.on === g2.id), 'a plumb line appears right of the view with the three balloons on it: ' + await status());
  ok(bal.every((q) => near(mid(q.box)[0], g2.a[0], 0.05)), 'the balloons stand on the line: x = ' + bal.map((q) => mid(q.box)[0].toFixed(2)).join(', '));
  await shot('auto-on-line');
  }
  console.log('-- 6 a note and a welding symbol on a plumb line (a part\'s drawing)');
  if (ROW === 'part') { await h.open(); await pc(() => window.partcraft.built()); await wait(1500); await pc(() => { const x = document.querySelector('[data-autosave-dialog]'); if (x) { x.close(); x.remove(); } }); } else { await pc(() => window.partcraft.leaveDrawing()); await wait(300); }
  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    return P.toJSON(part);
  });
  if (ROW !== 'part') h.page.once('dialog', (dlg) => dlg.accept());
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await wait(500);
  if (await page.isVisible('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await built();
  await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 }); await settled();
  const pdraw = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.drawing || {})));
  const noteEntry = (id) => pc((id) => window.partcraft.drawing.sheet.notes.find((q) => q.id === id), id);
  await menu('guide'); await clickSheet(30, 70); await clickSheet(32, 200, 'Shift'); await settled();
  const pl = (await pdraw()).items.find((q) => q.kind === 'guide');
  ok(pl && pl.a[0] === pl.b[0] && pl.a[0] < 40, 'a plumb line is drawn at the left of the sheet: x = ' + pl?.a[0]);
  await menu('note'); await clickSheet(60, 120); await settled();
  const noteId = (await pdraw()).items.find((q) => q.kind === 'note').id;
  await page.focus('[data-sheet] svg'); await page.keyboard.press('Escape'); await wait(150);
  const fr = await pc(() => window.partcraft.drawing.sheet.maps.front.toSheet(0, 20));
  await menu('weld'); await clickSheet(fr[0], fr[1]); await settled();
  await page.focus('[data-sheet] svg'); await page.keyboard.press('Escape'); await wait(150);
  const weldId = (await pdraw()).notes.find((q) => q.kind === 'weld').id;
  const nb = (await onSheet()).find((q) => q.id === noteId).box;
  await dragSheet(mid(nb), pl.a[0] + 0.8 - nb[0], 150 - mid(nb)[1]);
  const we = await noteEntry(weldId);
  await dragSheet(mid(we.box), pl.a[0] + 0.5 - we.place[0], 100 - we.place[1]);
  d = await pdraw();
  const nb2 = (await onSheet()).find((q) => q.id === noteId).box, we2 = await noteEntry(weldId);
  ok(d.items.find((q) => q.id === noteId).on === pl.id && d.notes.find((q) => q.id === weldId).on === pl.id, 'both snapped on (on = the line)');
  ok(near(nb2[0], pl.a[0], 0.05) && near(we2.place[0], pl.a[0], 0.05), 'the note by its left middle and the symbol by its placement point sit on the line: x ' + nb2[0].toFixed(2) + ', ' + we2.place[0].toFixed(2) + ' (line ' + pl.a[0] + ')');
  await shot('note-weld-on-plumb');
  const anchorW = we2.anchor.slice();
  await dragSheet([pl.a[0], 170], 0, 12);
  const we3 = await noteEntry(weldId), g3 = (await pdraw()).items.find((q) => q.kind === 'guide');
  ok(near(g3.a[0], pl.a[0], 0.01) && near(g3.a[1], pl.a[1] + 12, 0.1) && near(we3.place[1], we2.place[1] + 12, 0.1) && near(we3.anchor[0], anchorW[0], 0.01), 'dragging the line takes the symbol with it; its leader point stays on the part');

  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/align-lines/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
