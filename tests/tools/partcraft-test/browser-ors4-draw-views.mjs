#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-draw-views.mjs — 0.12 ORS4.12 in the lab page https://getcadcraft.com/lab/partcraft (headless Chromium).
 * Default: the shipped mesh kernel (no OpenCascade), everything done with the mouse and the panel: sections by clicking
 * (straight, a second one, aligned), two details, an auxiliary view, a broken-out section, a break, dragging and arrow
 * keys, lining up, delete + undo, standard views, a second and third sheet, move and copy to a sheet, upright paper,
 * first angle, the PDF read back, save and open again. --row flat: the flat pattern view of a bent sheet metal part (the
 * flat pattern ORS4.3 gives the mesh kernel).
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-draw-views.mjs [--row flat] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/ors4-draw-views/browser');
fs.mkdirSync(TMP, { recursive: true });
const FLAT = process.argv.includes('flat');

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  // the site's own rate limit on the page's start-up sign-in call (/api/library/connect-auto, 30 an hour; many test loads) is not the app
  const appProblems = () => h.problems.filter((p) => !/status of 429 \(Too Many Requests\)/.test(p));
  const wait = (ms = 250) => page.waitForTimeout(ms);
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
  const dr = () => pc(() => window.partcraft.part.drawing || {});
  const settled = async () => { await wait(120); await page.waitForFunction(() => window.partcraft.drawing?.sheet && !window.partcraft.drawing.viewDrag, null, { timeout: 20000 }); };
  /** The screen position of a view point (u, v) of view id on the shown sheet. */
  const at = (id, u, v) => pc(([id, u, v]) => {
    const st = window.partcraft.drawing, m = st.sheet.maps[id]; if (!m) return null;
    const [sx, sy] = m.toSheet(u, v), sv = document.querySelector('[data-sheet] svg'), r = sv.getBoundingClientRect();
    const g = sv.querySelector('g').getScreenCTM(); const p = new DOMPoint(sx, sy).matrixTransform(g);
    return [p.x, p.y, r.width];
  }, [id, u, v]);
  const clickView = async (id, u, v) => { const p = await at(id, u, v); if (!p) throw new Error('view not on the sheet: ' + id); await page.mouse.click(p[0], p[1]); await wait(150); };
  const centre = (id) => pc((id) => { const m = window.partcraft.drawing.sheet.maps[id]; return m ? [m.x + m.w / 2, m.y + m.h / 2] : null; }, id);
  const maps = () => pc(() => Object.fromEntries(Object.values(window.partcraft.drawing.sheet.maps).map((m) => [m.id, { x: m.x, y: m.y, w: m.w, h: m.h, s: m.s, lined: m.lined }])));
  const menu = async (cmd) => { await page.click('[data-drawing-menu] > summary'); await page.click(`[data-drawing-menu] [data-cmd="${cmd}"]`); await wait(150); };
  const pick = async (name, value) => { await page.selectOption(`[data-props] [data-draw="${name}"]`, value); await settled(); };
  const typeIn = async (name, v) => { const i = page.locator(`[data-props] [data-draw="${name}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settled(); };
  const words = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent).join(' | '));
  const status = () => h.statusText();
  const area = (id) => pc((id) => { const v = window.partcraft.drawing.data.views[id]; return v?.cut ? v.cut.reduce((s, g) => s + (g[0] * g[3] - g[2] * g[1]) / 2, 0) : null; }, id);
  const lastView = () => pc(() => window.partcraft.part.drawing.views?.at(-1));

  const openPart = async (json, name) => { await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built(); if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); } };

  if (FLAT) {
    console.log('\n== ORS4.12 flat pattern view (the shipped mesh kernel)');
    // an L profile: a bent base flange, one bend
    const json = await pc(() => { const { P, S } = window.partcraft; const part = P.newPart('Bracket'); const a = S.newSketch(); const id = (x) => (typeof x === 'object' ? x.id : x);
      const p = [S.addPoint(a, 0, 40), S.addPoint(a, 0, 0), S.addPoint(a, 60, 0)].map(id); S.addLine(a, p[0], p[1]); S.addLine(a, p[1], p[2]);
      const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a }); P.addFeature(part, 'sheetbase', { sketch: s.id }); return P.toJSON(part); });
    await openPart(json);
    await tool('drawing');
    await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 40000 });
    await menu('dr-flat');
    await page.waitForFunction(() => window.partcraft.drawing?.sheet?.maps && Object.keys(window.partcraft.drawing.sheet.maps).some((k) => /^v/.test(k)), null, { timeout: 40000 }).catch(() => {});
    const m = (await maps()).v1;
    const fl = await pc(() => window.partcraft.drawing.data.flat);
    ok(m && fl && Math.abs(m.w / m.s - (fl.box.x1 - fl.box.x0)) < 1e-6 && /Flat pattern \d/.test(await words()), `Add view › Flat pattern view: the sheet metal part's flat pattern is on the sheet (${fl && (fl.box.x1 - fl.box.x0).toFixed(2)} × ${fl && (fl.box.y1 - fl.box.y0).toFixed(2)} mm)`);
    { const note = (await words()).match(/(UP|DOWN) [^|]+/)?.[0]; ok(fl?.bends.length === 1 && /(UP|DOWN) 90° R/.test(note || ''), `its bend line is noted: ${note}`); }
    await shot('flat');
    const f = await download(() => tool('dr-pdf'));
    const txt = spawnSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }).stdout || '';
    ok(/Flat pattern/.test(txt) && /(UP|DOWN) 90/.test(txt) && !/%%d/.test(txt), 'the PDF carries it, with the bend note');
    ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : '') );
    return;
  }

  console.log('\n== ORS4.12 sections, details and other views by clicking');
  // 100 × 50 × 20 plate with a Ø6 hole along the up axis at x 30, z −20 and a Ø10 one at x 70, z −30
  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate'); const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 30, 20); const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b }); P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true });
    const c = S.newSketch(); S.addPoint(c, 70, 30); const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: c }); P.addFeature(part, 'hole', { sketch: s3.id, d: 10, through: true });
    return P.toJSON(part);
  });
  await openPart(json);
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  ok(await page.isVisible('[data-drawing-menu] > summary'), 'on the sheet the toolbar has the Add view menu');
  const rows = await page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
  ok(rows <= 2, 'toolbar rows at 1440 px on the sheet: ' + rows);
  await pick('sheet-size', 'a1');
  await pick('sheet-scale', '1');
  ok((await dr()).scale === 1 && (await maps()).front.s === 1, 'sheet A1 at a scale chosen as 1:1');

  // section 1: two clicks on the top view across the Ø6 hole
  await menu('dr-section');
  ok(/first point/.test(await status()), 'Section view: the status asks for the first point');
  await clickView('top', 5, 20); await clickView('top', 95, 20.8);
  await settled();
  let v = await lastView();
  ok(v?.type === 'section' && v.of === 'top' && Math.abs(v.line[0][1] - v.line[1][1]) < 1e-9, 'two clicks make a section; a nearly level line is made level');
  await typeIn('cut-at', 20);
  v = await lastView();
  ok(v.line[0][1] === 20 && Math.abs((await area(v.id)) - (2000 - 6 * 20)) < 0.01, `Cut at height 20: the cut is 100 × 20 − 6 × 20 = 1880 mm² (${(await area(v.id))?.toFixed(3)})`);
  const secC = v.id;
  // section 2 across the Ø10 hole, upright
  await menu('dr-section');
  await clickView('top', 70, 5); await clickView('top', 70.5, 45); await settled();
  await typeIn('cut-at', 70);
  v = await lastView();
  const secD = v.id;
  ok(Math.abs((await area(secD)) - (50 * 20 - 10 * 20)) < 0.01, `a second section, upright through the Ø10 hole: 1000 − 200 = 800 mm² (${(await area(secD))?.toFixed(3)})`);
  ok(/Section C-C/.test(await words()) && /Section D-D/.test(await words()) && (await maps())[secC] && (await maps())[secD], 'both are on the sheet, labeled C-C and D-D');
  // aligned section: three clicks
  await menu('dr-asection');
  await clickView('top', 5, 20); await clickView('top', 50, 20); await clickView('top', 90, 40); await settled();
  v = await lastView();
  ok(v?.type === 'section' && v.line.length === 3 && (await area(v.id)) > 0 && (await maps())[v.id], `three clicks make an aligned section, laid out flat (${(await area(v.id))?.toFixed(1)} mm²)`);
  const secA = v.id;
  // two details
  await menu('dr-section'); await page.keyboard.press('Escape'); await wait();
  ok(await pc(() => window.partcraft.mode === 'drawing' && !window.partcraft.drawing.tool), 'Escape gives up the tool and stays on the sheet');
  await tool('dr-detail'); await clickView('front', 30, 10); await settled();
  ok((await dr()).detail?.of === 'front', 'the first detail is Detail B, as before');
  await tool('dr-detail'); await clickView('top', 70, 30); await settled();
  v = await lastView();
  ok(v?.type === 'detail' && v.of === 'top' && (await maps())[v.id], 'a second detail from the top view is added');
  // auxiliary view of an edge
  await menu('dr-aux'); await clickView('front', 0, 11); await settled();
  v = await lastView();
  ok(v?.type === 'aux' && v.of === 'front' && v.edge.length === 2 && (await maps())[v.id], 'Auxiliary view: a click on an edge of the front view');
  const aux = v.id;
  // broken-out section + its numbers
  await menu('dr-breakout'); await clickView('front', 30, 10); await settled();
  let d = await dr();
  ok(d.breakouts?.length === 1 && d.breakouts[0].of === 'front', 'Broken-out section: one click on the front view');
  await pc(() => window.partcraft.drawing.view = 'front');
  await clickView('front', 95, 3); await settled();
  ok(await page.isVisible('[data-props] [data-draw-view="front"]'), 'clicking a view selects it and shows its panel');
  await typeIn('breakout-x', 30); await typeIn('breakout-y', 10); await typeIn('breakout-r', 8); await typeIn('breakout-depth', -20);
  const cutArea = await pc(() => { const g = window.partcraft.drawing.data.breakouts[window.partcraft.part.drawing.breakouts[0].id]; return g.cut.reduce((s, x) => s + (x[0] * x[3] - x[2] * x[1]) / 2, 0); });
  const disc = 96 / 2 * 64 * Math.sin(2 * Math.PI / 96), strip = 2 * (3 * Math.sqrt(55) + 64 * Math.asin(3 / 8));
  ok(Math.abs(cutArea - (disc - strip)) < 0.3, `cut down to the hole's axis, radius 8: ${cutArea.toFixed(2)} mm² opened (disc less the hole's strip ${(disc - strip).toFixed(2)})`);
  await shot('views');

  // break
  console.log('\n== ORS4.12 breaking, moving and lining up');
  const w0 = (await maps()).front.w;
  await menu('dr-break'); await clickView('front', 45, 5); await clickView('front', 60, 5.3); await settled();
  d = await dr();
  ok(d.breaks?.length === 1 && d.breaks[0].axis === 'u', 'Break: two clicks on the front view');
  await typeIn('break-from', 45); await typeIn('break-to', 65);
  let m = await maps();
  ok(Math.abs(m.front.w - (80 * m.front.s + 6)) < 1e-6 && Math.abs(m.top.w - m.front.w) < 1e-6 && Math.abs(m.top.x - m.front.x) < 1e-6, `front and top are shortened to ${m.front.w.toFixed(1)} mm (from ${w0.toFixed(1)}) and stay lined up`);
  ok(/\b100\b/.test(await words()), 'the overall dimension still reads 100');
  await page.click('[data-props] [data-draw="view-done"]'); await wait();

  // drag the top view with the mouse: it only moves along its projection
  m = await maps();
  let p = await at('top', 10, 45);
  const k = await pc(() => window.partcraft.drawing.sheet && document.querySelector('[data-sheet] svg g').getScreenCTM().a);
  await page.mouse.move(p[0], p[1]); await page.mouse.down(); await page.mouse.move(p[0] + 40 * k, p[1] - 30 * k, { steps: 6 }); await page.mouse.up(); await settled();
  let m2 = await maps();
  ok(Math.abs(m2.top.x - m.top.x) < 1e-6 && Math.abs(m2.top.y - m.top.y - 30) < 1, `dragging the top view 40 right and 30 up moves it ${(m2.top.y - m.top.y).toFixed(1)} mm up only`);
  ok(Object.keys(m).filter((x) => x !== 'top').every((x) => Math.abs(m2[x].x - m[x].x) < 0.01 && Math.abs(m2[x].y - m[x].y) < 0.01 || ['v1', 'v3', 'v2'].includes(x)), 'the views not lined up with it stay put');
  p = await at('iso', 0, 0);
  const iso0 = await centre('iso');
  const box = (await maps()).iso;
  p = await pc(() => { const q = window.partcraft.drawing.sheet.maps.iso; const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const r = new DOMPoint(q.x + q.w / 2, q.y + q.h / 2).matrixTransform(g); return [r.x, r.y]; });
  await page.mouse.move(p[0], p[1]); await page.mouse.down(); await page.mouse.move(p[0] + 25 * k, p[1] - 15 * k, { steps: 5 }); await page.mouse.up(); await settled();
  const iso1 = await centre('iso');
  ok(box && Math.abs(iso1[0] - iso0[0] - 25) < 1 && Math.abs(iso1[1] - iso0[1] - 15) < 1, `the isometric view is dragged where it is wanted (${(iso1[0] - iso0[0]).toFixed(1)}, ${(iso1[1] - iso0[1]).toFixed(1)})`);
  await page.keyboard.press('ArrowRight'); await settled();
  ok(Math.abs((await centre('iso'))[0] - iso1[0] - 1) < 0.01, 'the arrow keys move the selected view 1 mm');
  await pick('line-up', 'h:front');
  ok(Math.abs((await centre('iso'))[1] - (await centre('front'))[1]) < 0.01, 'Line up › Level with Front');
  await pick('view-scale', '0.5');
  ok((await maps()).iso.s === 0.5, 'a view takes its own scale');
  await pc(() => document.activeElement?.blur());
  const n0 = (await dr()).views.length;
  // delete a view and undo
  { const q = await pc((id) => { const m = window.partcraft.drawing.sheet.maps[id]; return m.fromSheet(m.x + m.w * 0.3, m.y + m.h * 0.25); }, secD); await clickView(secD, q[0], q[1]); }
  const picked = await pc(() => window.partcraft.drawing.view);
  await page.focus('[data-sheet] svg');
  await page.keyboard.press('Delete'); await settled();
  ok((await dr()).views.length === n0 - 1, `Delete removes the selected view (${picked})`);
  await page.keyboard.press('Control+z'); await settled(); await wait(400);
  ok((await dr()).views.length === n0, 'Undo brings it back');
  const state = await pc(() => ({ mode: window.partcraft.mode, url: location.pathname, menu: !!document.querySelector('[data-drawing-menu]'), hidden: document.querySelector('[data-drawing-menu]')?.hidden, shown: document.querySelector('[data-drawing-menu] > summary')?.getClientRects().length }));
  ok(state.mode === 'drawing' && state.menu && !state.hidden && state.shown > 0, 'after Undo the sheet and its menu are still there: ' + JSON.stringify(state));

  console.log('\n== ORS4.12 sheets, upright paper, first angle, PDF, save and open');
  if (!(await pc(() => window.partcraft.mode === 'drawing'))) { await tool('drawing'); await settled(); }
  await menu('dr-addsheet'); await settled();
  ok((await dr()).sheets?.length === 1 && await pc(() => window.partcraft.drawing.sheetId === window.partcraft.part.drawing.sheets[0].id && window.partcraft.drawing.sheet.sheetNumber === 2), 'Add sheet: sheet 2 is shown, empty');
  await pick('sheet-size', 'a4'); await pick('orientation', 'p');
  ok(await pc(() => window.partcraft.drawing.sheet.w === 210 && window.partcraft.drawing.sheet.h === 297), 'sheet 2 is A4 upright (210 × 297 mm)');
  await pick('add-view', 'back');
  v = await lastView();
  ok(v.type === 'standard' && v.std === 'back' && (await maps())[v.id], 'Add a view › Back view on sheet 2');
  await pick('sheet-pick', 's1');
  await clickView(secC, 50, 1); await settled();
  const sheet2 = (await dr()).sheets[0].id;
  await pick('move-sheet', sheet2);
  ok(await pc(([id, s]) => window.partcraft.drawing.sheetId === s && !!window.partcraft.drawing.sheet.maps[id], [await pc(() => window.partcraft.drawing.view), sheet2]), 'On sheet: a section is moved to sheet 2');
  await pick('copy-sheet', 's1');
  ok(await pc(() => window.partcraft.drawing.sheetId === 's1' && /^v/.test(window.partcraft.drawing.view) && !!window.partcraft.drawing.sheet.maps[window.partcraft.drawing.view]), 'Copy to: a copy of it appears on sheet 1');
  await page.click('[data-props] [data-draw="view-done"]'); await wait();
  await pick('projection', 'first');
  m = await maps();
  ok(m.top.y + m.top.h < m.front.y && m.right.x + m.right.w < m.front.x && /First-angle/.test(await words()), 'First angle: the top view is below the front view, the right view to its left; the title block says so');
  await shot('first-angle');
  await pick('orientation', 'p');
  ok(await pc(() => window.partcraft.drawing.sheet.w === 594 && window.partcraft.drawing.sheet.h === 841), 'sheet 1 upright (A1: 594 × 841 mm)');
  await pick('sheet-pick', sheet2);
  await shot('sheet-2');
  const pdf = await download(() => tool('dr-pdf'));
  const info = spawnSync('pdfinfo', ['-f', '1', '-l', '2', pdf], { encoding: 'utf8' });
  const txt = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '';
  ok(/Pages:\s+2/.test(info.stdout || '') && /Page\s+1 size:\s+1683\.78 x 2383\.94/.test(info.stdout) && /Page\s+2 size:\s+595\.276 x 841\.89/.test(info.stdout), 'the PDF has two pages, each at its sheet size');
  ok(/Section C-C/.test(txt) && /Back view/.test(txt) && /1 of 2/.test(txt) && /2 of 2/.test(txt) && /First-angle/.test(txt), 'and carries the views of both sheets');
  fs.copyFileSync(pdf, path.join(TMP, 'two-sheets.pdf'));
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const before = await dr();
  await pc(() => window.partcraft.leaveDrawing());
  await openPart(saved);
  await tool('drawing'); await settled();
  const after = await dr();
  ok(JSON.stringify(after) === JSON.stringify(await pc((t) => window.partcraft.P.readPart(t).drawing, saved)) && after.views.length === before.views.length && after.sheets.length === 1, 'saved and opened again: the same sheets and views');
  ok(Object.keys(await maps()).length >= 8, 'and sheet 1 draws them: ' + Object.keys(await maps()).join(' '));
  await pick('sheet-pick', sheet2);
  await page.click('[data-props] [data-draw="sheet-delete"]'); await settled();
  ok(!(await dr()).sheets && /moved back to sheet 1/.test(await status()), 'Delete sheet: its views go back to sheet 1');
  // the flat pattern with the shipped kernel: said, not faked
  await menu('dr-flat');
  ok(/no sheet metal base flange/.test(await status()), 'Flat pattern view on a part with no sheet metal: refused in words');
  ok(aux && secA, 'views made');
  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : '') );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-draw-views/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
