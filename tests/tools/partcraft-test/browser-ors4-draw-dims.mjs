#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-draw-dims.mjs — 0.12 ORS4.11 and ORS4.15 in the lab page https://getcadcraft.com/lab/partcraft (headless
 * Chromium, the shipped mesh kernel, no OpenCascade). Dimensions are made with the mouse and the toolbar's Dimension menu,
 * edited in the panel, brought from the part, tidied, saved, printed; then the part is edited and the drawing follows it:
 * changed views are named, a lost dimension is flagged and attached again, Check drawing lists the problems, and the model is
 * replaced by a variant.   [--row ORS4.11 | ORS4.15 | MW.165 | MW.188] [--out dir]
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-draw-dims.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/ors4-draw-dims/browser');
fs.mkdirSync(TMP, { recursive: true });
const ROW = process.argv.includes('--row') ? process.argv[process.argv.indexOf('--row') + 1] : null;

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  // the site's own rate limit on the page's start-up sign-in call (/api/library/connect-auto; many test loads) is not the app
  const appProblems = () => h.problems.filter((p) => !/status of 429 \((Too Many Requests)?\)/.test(p));
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
  const dr = () => pc(() => window.partcraft.part.drawing || {});
  const settled = async () => { await wait(150); await built(); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 20000 }); await wait(80); };
  const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  /** Sheet millimetres of a view point. */
  const sheetOf = (id, u, v) => pc(([id, u, v]) => { const m = window.partcraft.drawing.sheet.maps[id]; return m ? m.toSheet(u, v) : null; }, [id, u, v]);
  const clickSheet = async (x, y) => { const p = await toScreen(x, y); await page.mouse.click(p[0], p[1]); await wait(130); };
  const at = async (id, u, v) => { const s = await sheetOf(id, u, v); if (!s) throw new Error('view not on the sheet: ' + id); await clickSheet(s[0], s[1]); };
  /** A click beside a view: (u, v) of the view plus (dx, dy) sheet mm. */
  const off = async (id, u, v, dx, dy) => { const s = await sheetOf(id, u, v); await clickSheet(s[0] + dx, s[1] + dy); };
  const menu = async (cmd) => { await page.click('[data-dims-menu] > summary'); await page.click(`[data-dims-menu] [data-cmd="dr-${cmd}"]`); await wait(180); };
  const status = () => h.statusText();
  const items = () => pc(() => window.partcraft.drawing.sheet.dims.map((q) => ({ id: q.id, view: q.view, text: q.text, lost: !!q.lost, box: q.box })));
  const last = async () => (await items()).at(-1);
  const words = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent));
  const panel = (name) => page.locator(`[data-props] [data-dim="${name}"]`).first();
  const pick = async (name, value) => { await panel(name).selectOption(value); await settled(); };
  const typeIn = async (name, v) => { const i = panel(name); await i.fill(String(v)); await i.press('Enter'); await settled(); };
  const press = async (name) => { await panel(name).click(); await settled(); };
  const deselect = async () => { if (await page.isVisible('[data-props] [data-dim="done"]')) await press('done'); };
  const select = async (id) => { const q = (await items()).find((x) => x.id === id); const p = await toScreen((q.box[0] + q.box[2]) / 2, (q.box[1] + q.box[3]) / 2); await page.mouse.click(p[0], p[1]); await wait(250); };

  /** 100 × 50 × 20 plate (width, height and hole positions dimensioned in the sketches) with two counterbored Ø6 holes. */
  const plate = (width, name = 'Plate') => pc(([W, name]) => {
    const { P, S } = window.partcraft; const part = P.newPart(name);
    const a = S.newSketch(); const r = S.addRect(a, [0, 0], [W, 50]); const bottom = r.lines[0], right = r.lines[1];
    const idOf = (x) => (typeof x === 'object' ? x.id : x);
    const o = a.entities.find((e) => e.id === a.entities.find((q) => q.id === bottom).p1);
    S.addConstraint(a, 'coincident', [o.id, 'O']); S.addConstraint(a, 'distance', [bottom]); S.addConstraint(a, 'distance', [right]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); const h1 = idOf(S.addPoint(b, 30, 20)), h2 = idOf(S.addPoint(b, W - 30, 20));
    S.addConstraint(b, 'hdistance', ['O', h1]); S.addConstraint(b, 'vdistance', ['O', h1]); S.addConstraint(b, 'hdistance', [h1, h2]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true, kind: 'cbore', cboreD: 12, cboreDepth: 4 });
    return P.toJSON(part);
  }, [width, name]);
  const openPart = async (json) => { await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built(); if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); } };
  const enter = async () => { await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 }); await settled(); };
  const setSheet = async () => { await page.selectOption('[data-props] [data-draw="sheet-size"]', 'a2'); await settled(); await page.selectOption('[data-props] [data-draw="sheet-scale"]', '1'); await settled(); };

  await openPart(await plate(100));
  await enter();
  ok(await page.isVisible('[data-dims-menu] > summary'), 'on the sheet the toolbar has the Dimension menu');
  const rows = await page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
  ok(rows <= 2, 'toolbar rows at 1440 px on the sheet: ' + rows);
  await setSheet();

  if (!ROW || ROW === 'ORS4.11') {
    console.log('\n== ORS4.11 dimensions made by clicking');
    // width between two corners (top view: u = x, v = the sketch's y)
    await menu('dim');
    ok(/click a corner/i.test(await status()), 'Dimension: the status says what to click');
    await at('top', 0, 0); await at('top', 100, 0); await off('top', 50, 0, 0, -14); await settled();
    let q = await last();
    ok(q?.text === '100' && (await dr()).dims.at(-1).type === 'h', 'corner, corner, a place below: a level dimension reading ' + q?.text);
    const idW = q.id;
    await menu('dimh'); await at('top', 30, 20); await at('top', 70, 20); await off('top', 50, 50, 0, 10); await settled();
    q = await last(); const idP = q.id;
    ok(q.text === '40', 'Level dimension between two hole centers: ' + q.text);
    await menu('dimv'); await at('top', 0, 0); await at('top', 30, 20); await off('top', 0, 10, -22, 0); await settled();
    ok((await last()).text === '20', 'Upright dimension from the corner to a hole center: ' + (await last()).text);
    await menu('dimaligned'); await at('top', 0, 0); await at('top', 70, 20); await at('top', 38, 17); await settled();
    ok((await last()).text === '72.8', 'Aligned dimension: ' + (await last()).text);
    const alignedId = (await last()).id;
    await menu('dimradius'); await at('top', 33, 20); await off('top', 33, 20, 10, 16); await settled();
    ok((await last()).text === 'R3', 'Radius of the hole: ' + (await last()).text);
    await menu('dimdiameter'); await at('top', 76, 20); await off('top', 76, 20, 12, 16); await settled();
    ok((await last()).text === 'Ø12', 'Diameter of the counterbore: ' + (await last()).text);
    await menu('dimangle'); await at('top', 0, 36); await at('top', 14, 0); await off('top', 0, 0, 12, 12); await settled();
    ok((await last()).text === '90°', 'Angle between two edges: ' + (await last()).text);
    await menu('dim'); await at('top', 100, 33); await off('top', 100, 25, 16, 0); await settled();
    ok((await last()).text === '50', 'Dimension on one edge gives its length: ' + (await last()).text);
    await menu('dim'); await at('top', 64, 20); await off('top', 64, 20, -14, -16); await settled();
    ok(/^Ø12$/.test((await last()).text), 'Dimension on a whole circle gives its diameter: ' + (await last()).text);
    // a miss says so
    await menu('dim'); await at('top', 50, 35);
    ok(/No corner, center or edge/.test(await status()), 'a click on nothing says so');
    await page.keyboard.press('Escape'); await wait();
    ok(await pc(() => window.partcraft.mode === 'drawing' && !window.partcraft.drawing.tool), 'Escape gives up the tool and stays on the sheet');
    // chain and baseline on the front view: corners of the top face and the hole axes
    const n0 = (await items()).length;
    await menu('dimchain'); await at('top', 0, 50); await at('top', 30, 20); await at('top', 70, 20); await at('top', 100, 50); await off('top', 50, 50, 0, 24); await settled();
    let list = await items();
    ok(list.length === n0 + 3 && list.slice(n0).map((x) => x.text).join(' ') === '30 40 30' && new Set(list.slice(n0).map((x) => x.box[1].toFixed(2))).size === 1, 'Chain: four points make 30, 40, 30 in one row');
    await menu('dimbaseline'); await at('top', 0, 0); await at('top', 30, 20); await at('top', 70, 20); await off('top', 50, 0, 0, -26); await settled();
    list = await items();
    ok(list.length === n0 + 5 && list.slice(-2).map((x) => x.text).join(' ') === '30 70' && list.at(-1).box[1] < list.at(-2).box[1] - 4, 'Baseline: 30 and 70 from one edge, the longer further out');
    // callout, center mark, center line
    await menu('callout'); await at('top', 36, 20); await off('top', 36, 20, -18, -22); await settled();
    q = await last();
    ok(/^2× .*6.*12.*4/.test(q.text), 'Hole callout by clicking a hole: ' + q.text);
    await menu('centremark'); await at('top', 36, 20); await settled(); await at('top', 76, 20); await settled();
    ok((await dr()).marks?.filter((m) => m.kind === 'center').length === 2, 'Center mark: two clicks, two marks, the tool stays on');
    await page.keyboard.press('Escape'); await wait();
    await menu('centreline'); await at('front', 30, 6); await settled();
    ok((await dr()).marks?.some((m) => m.kind === 'axis' && m.view === 'front'), 'Center line: a click on a hole seen from the side');
    await page.keyboard.press('Escape'); await wait();
    await shot('dims-by-hand');

    console.log('\n== ORS4.11 the panel: tolerances, dragging, delete and undo');
    await deselect();
    await select(idP);
    ok(await page.isVisible(`[data-props] [data-dim-id="${idP}"]`), 'clicking a figure selects the dimension and shows its panel');
    await pick('tol', 'dev');
    await typeIn('tol-plus', 0.2); await typeIn('tol-minus', -0.05);
    ok((await items()).find((x) => x.id === idP).text === '40 +0.2 / -0.05' && (await words()).includes('+0.2') && (await words()).includes('-0.05'), 'two deviations are stacked on the sheet: ' + (await items()).find((x) => x.id === idP).text);
    await pick('tol', 'limits');
    ok((await words()).includes('40.20') && (await words()).includes('39.95'), 'limits of size keep the deviations and print both sizes: ' + (await items()).find((x) => x.id === idP).text);
    await pick('tol', 'sym'); await typeIn('tol-v', 0.02);
    ok((await items()).find((x) => x.id === idP).text === '40 ±0.02', 'plus and minus');
    await pick('dec', '3'); await typeIn('post', 'TYP');
    await panel('paren').check(); await settled();
    ok((await items()).find((x) => x.id === idP).text === '(40.000 ±0.02) TYP', 'decimals, text after and brackets: ' + (await items()).find((x) => x.id === idP).text);
    await panel('paren').uncheck(); await settled();
    await deselect();
    const b0 = (await items()).find((x) => x.id === idW).box;
    const grab = await toScreen((b0[0] + b0[2]) / 2, (b0[1] + b0[3]) / 2);
    const k = await pc(() => document.querySelector('[data-sheet] svg g').getScreenCTM().a);
    await page.mouse.move(grab[0], grab[1]); await page.mouse.down(); await page.mouse.move(grab[0], grab[1] + 9 * k, { steps: 5 }); await page.mouse.up(); await settled();
    const b1 = (await items()).find((x) => x.id === idW).box;
    ok(Math.abs(b0[1] - b1[1] - 9) < 1, `dragging a figure 9 mm down moves the dimension line (${(b0[1] - b1[1]).toFixed(1)})`);
    await deselect(); await select(idW); await page.focus('[data-sheet] svg'); await page.keyboard.press('ArrowDown'); await settled();
    ok(Math.abs((await items()).find((x) => x.id === idW).box[1] - b1[1] + 1) < 0.02, 'the arrow keys move it 1 mm');
    const count = (await items()).length;
    await page.focus('[data-sheet] svg'); await page.keyboard.press('Delete'); await settled();
    ok((await items()).length === count - 1, 'Delete removes the selected dimension');
    await page.keyboard.press('Control+z'); await settled(); await wait(300);
    ok((await items()).length === count, 'Undo brings it back');
    await pick('overall', '').catch(() => {});
    await panel('overall').uncheck(); await settled();
    ok((await dr()).noOverall === true, 'the sheet\'s own overall dimensions can be left off');
    ok(alignedId, 'made');

    console.log('\n== ORS4.11 the part\'s own dimensions, callouts and marks for everything, tidy');
    await pc(() => { window.partcraft.commit('Clear dimensions', () => { const d = window.partcraft.part.drawing; delete d.dims; delete d.marks; delete d.stamp; delete d.noOverall; }); });
    await settled();
    await deselect();
    await press('modeldims');
    list = await items();
    const texts = list.map((x) => x.text);
    ok(['100', '50', '20', '30', '40'].every((t) => texts.includes(t)) && list.length >= 6, `Dimensions from the part: ${list.length} brought (${texts.join(', ')}); ` + await status());
    await press('autocallouts');
    ok((await items()).some((x) => /^2× /.test(x.text)), 'Callouts for all holes');
    await press('automarks');
    const marks = (await dr()).marks || [];
    ok(marks.filter((m) => m.kind === 'center').length >= 2 && marks.some((m) => m.kind === 'axis'), `All center marks and lines: ${marks.length}`);
    const overlaps = () => pc(() => { const l = window.partcraft.drawing.sheet.dims; const out = []; l.forEach((p, i) => l.slice(i + 1).forEach((q) => { const a = p.box, b = q.box; if (a[0] < b[2] - 0.5 && a[2] > b[0] + 0.5 && a[1] < b[3] - 0.5 && a[3] > b[1] + 0.5) out.push(p.text + '|' + q.text); })); return out; });
    ok((await overlaps()).length === 0, 'as brought in, no figure lies on another ' + (await overlaps()).join(' '));
    // move one on to another, then tidy
    await pc(() => window.partcraft.commit('Pile up', () => { for (const m of window.partcraft.part.drawing.dims) m.off = [0, 3]; })); await settled();
    await menu('tidy'); await settled();
    ok((await overlaps()).length === 0 && /moved/.test(await status()), 'after piling them up, Tidy sorts them out: ' + await status());
    await shot('part-dimensions');

    console.log('\n== ORS4.11 PDF, save and open');
    console.log('    sheet reads: ' + (await items()).map((x) => x.text).join(' | ') + ' ; holes ' + await pc(() => JSON.stringify(window.partcraft.part.drawing.dims.filter((m) => m.type === 'callout'))));
    const pdf = await download(() => tool('dr-pdf'));
    const txt = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '';
    ok(/\b100\b/.test(txt) && /\b40\b/.test(txt) && /2× /.test(txt), 'the PDF carries the dimensions and the callout');
    fs.copyFileSync(pdf, path.join(TMP, 'dimensions.pdf'));
    const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
    const before = (await items()).map((x) => x.text);
    await pc(() => window.partcraft.leaveDrawing());
    await openPart(saved); await enter();
    ok(JSON.stringify((await items()).map((x) => x.text)) === JSON.stringify(before), 'saved and opened again: the same dimensions');
  }

  if (!ROW || ROW === 'ORS4.15') {
    console.log('\n== ORS4.15 the drawing follows the part');
    await pc(() => window.partcraft.leaveDrawing());
    await openPart(await plate(100)); await enter(); await setSheet();
    await press('modeldims'); await press('autocallouts'); await press('automarks');
    await menu('dimh'); await at('top', 30, 20); await at('top', 70, 20); await off('top', 50, 50, 0, 26); await settled();
    const idP = (await last()).id;
    // a datum on the left edge of the top view
    await tool('dr-datum'); await at('top', 0, 12); await settled();
    let d = await dr();
    ok(d.stamp && d.notes?.[0]?.ref, 'the first dimension remembers how the views look; the datum symbol holds the edge it was put on');
    ok(!(await page.isVisible('[data-props] [data-draw-stale]')), 'nothing is marked changed yet');
    await pc(() => window.partcraft.leaveDrawing());
    const ids = await pc(() => Object.fromEntries(window.partcraft.part.features.map((f) => [f.type, f.id])));
    // edit the part: a deeper plate with bigger holes
    await pc((ids) => window.partcraft.commit('Edit', () => { const P = window.partcraft.P; P.featureById(window.partcraft.part, ids.extrude).depth = 30; P.featureById(window.partcraft.part, ids.hole).d = 8; }), ids);
    await built(); await enter();
    let texts = (await items()).map((x) => x.text);
    ok(texts.includes('30') && texts.some((t) => /^2× .*8/.test(t)) && !(await items()).some((x) => x.lost), 'after the edit the figures follow: depth 30, callout ' + texts.find((t) => /^2× /.test(t)));
    const stale = await page.getAttribute('[data-props] [data-draw-stale]', 'data-draw-stale');
    ok(stale && stale.includes('front') && (await page.locator('[data-sheet] .pc-sheet-view.is-stale').count()) > 0, 'the views that look different are named and outlined: ' + stale);
    await shot('changed');
    await press('update');
    ok(!(await page.isVisible('[data-props] [data-draw-stale]')) && /updated/i.test(await status()), 'Update drawing clears the marks: ' + await status());

    // suppress the hole in the tree
    await pc(() => window.partcraft.leaveDrawing());
    await pc((id) => window.partcraft.selectFeature(id), ids.hole);
    await page.click('[data-props] button:has-text("Suppress")'); await built(); await wait(300);
    await enter();
    let list = await items();
    const lost = list.filter((x) => x.lost);
    ok(lost.length >= 2 && lost.some((x) => x.id === idP) && list.find((x) => x.id === idP).text === '40 (?)', `with the hole suppressed, ${lost.length} dimensions are kept and flagged; the pitch reads ${list.find((x) => x.id === idP).text}`);
    ok((await page.locator('[data-sheet] rect[data-lost]').count()) >= lost.length && await page.isVisible('[data-props] [data-draw-lost]'), 'they are outlined on the sheet and counted in the panel');
    await shot('lost');
    const pdf = await download(() => tool('dr-pdf'));
    ok(/\(\?\)/.test(spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '') && /not attached/.test(await status()), 'the PDF marks them and the status says how many: ' + await status());
    await press('check');
    const probs = await page.$$eval('[data-props] [data-draw-check] li', (l) => l.map((x) => x.dataset.problem));
    ok(probs.filter((p) => p === 'dim_lost').length === lost.length && probs.includes('view_changed') && probs.includes('mark_lost'), `Check drawing lists ${probs.length} problems: ${[...new Set(probs)].join(', ')}`);
    await shot('check');
    await page.click('[data-props] [data-draw-check] li[data-problem="dim_lost"] button'); await settled();
    ok(await page.isVisible('[data-props] [data-dim="attach"]'), 'Select opens the lost dimension with Attach again');
    await deselect();
    await press('check-close').catch(() => {});
    // attach the pitch to two corners instead
    await select(idP); await press('attach');
    ok(/to go|Click the corner/.test(await status()), 'Attach again asks for the points: ' + await status());
    await at('top', 0, 0); await at('top', 100, 0); await settled();
    let q = (await items()).find((x) => x.id === idP);
    ok(q && !q.lost && q.text === '100', 'attached to two corners it reads again: ' + q?.text);
    // unsuppress: the others come back by themselves
    await deselect();
    await pc(() => window.partcraft.leaveDrawing());
    await pc((id) => window.partcraft.selectFeature(id), ids.hole);
    await page.click('[data-props] button:has-text("Unsuppress")'); await built(); await wait(300);
    await enter();
    ok(!(await items()).some((x) => x.lost), 'unsuppressing the hole, every dimension is attached again');

    console.log('\n== ORS4.15 replace the model with a variant');
    const variant = await plate(130, 'Plate long');
    const file = path.join(TMP, 'Plate long.partcraft.json'); fs.writeFileSync(file, variant);
    await deselect(); await press('update');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), panel('replace').click()]);
    await chooser.setFiles(file);
    await page.waitForSelector('dialog[open], [role="dialog"]', { timeout: 10000 });
    await page.getByRole('button', { name: 'Replace', exact: true }).click(); await wait(500); await settled();
    texts = (await items()).map((x) => x.text);
    ok(await pc(() => window.partcraft.part.name === 'Plate long') && texts.includes('130') && !(await items()).some((x) => x.lost), 'Replace model: the drawing stays and reads the longer variant (' + texts.join(', ') + '); ' + await status());
    ok((await dr()).notes?.length === 1 && await page.isVisible('[data-props] [data-draw-stale]'), 'the datum stays and the changed views are named');
    await shot('replaced');
    await page.focus('[data-sheet] svg'); await page.keyboard.press('Control+z'); await wait(600); await settled();
    ok(await pc(() => window.partcraft.part.name === 'Plate') && (await items()).map((x) => x.text).includes('100'), 'Undo brings the first part back');
  }
  if (!ROW || ROW === 'MW.165') {
    console.log('\n== MW.165 bolt circles and the sizes of center lines');
    /** A Ø90 disk on the front plane: a Ø20 hole in the middle, six Ø8 holes on a Ø(2R) circle. */
    const flange = (name) => pc((name) => {
      const { P, S } = window.partcraft; const part = P.newPart(name);
      const a = S.newSketch(); S.addCircle(a, [0, 0], 45);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a }); const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
      const hole = (x, d) => { const sk = S.newSketch(); const p = S.addPoint(sk, x, 0); if (x) { S.addConstraint(sk, 'hdistance', ['O', typeof p === 'object' ? p.id : p]); S.addConstraint(sk, 'vdistance', ['O', typeof p === 'object' ? p.id : p]); } const s = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk }); return P.addFeature(part, 'hole', { sketch: s.id, kind: 'simple', d, through: true }); };
      hole(0, 20);
      const h = hole(30, 8);
      P.addFeature(part, 'cpattern', { seeds: [h.id], axis: { kind: 'world', axis: 'z' }, count: 6, angle: 360 });
      return P.toJSON(part);
    }, name);
    const marks = async () => (await dr()).marks || [];
    const sheetMarks = () => pc(() => window.partcraft.drawing.sheet.marks.map((m) => ({ id: m.id, view: m.view, lost: m.lost, n: m.segs.length, lens: m.segs.slice(-8).map((g) => Math.hypot(g[2] - g[0], g[3] - g[1])) })));
    const rad = (deg, R) => [R * Math.cos(deg * Math.PI / 180), R * Math.sin(deg * Math.PI / 180)];
    const fresh = async (name) => { if (await pc(() => window.partcraft.mode === 'drawing')) await pc(() => window.partcraft.leaveDrawing()); await openPart(await flange(name)); await enter(); await setSheet(); };
    const pdfOps = async () => {
      const f = await download(() => tool('dr-pdf'));
      const bytes = fs.readFileSync(f), text = bytes.toString('latin1');
      let out = '';
      for (let i = text.indexOf('stream\n'); i >= 0; i = text.indexOf('stream\n', i + 7)) {
        if (text.slice(i - 3, i) === 'end') continue;
        const end = text.indexOf('\nendstream', i);
        try { out += zlib.inflateSync(bytes.subarray(i + 7, end)).toString('latin1'); } catch { out += text.slice(i + 7, end); }
      }
      return { file: f, ops: out };
    };

    await fresh('Flange');
    await menu('boltcircle');
    ok(/click one hole of a ring/i.test(await status()), 'Bolt circle: the status says what to click: ' + await status());
    await at('front', 34, 0); await settled();
    let m = await marks();
    ok(m.length === 1 && m[0].kind === 'boltCircle' && m[0].refs[0].holes.length === 6, '1. click one of the six: one bolt circle through six holes; ' + await status());
    ok((await sheetMarks())[0].n >= 72 + 6 + 2, '1. the circle, six radial marks and the cross are drawn');
    await at('front', 10, 0); await settled();
    ok(/This hole is not on a circle with two or more holes of the same size/.test(await status()), '8. the middle hole is alone: ' + await status());
    await page.keyboard.press('Escape'); await wait();
    await menu('dimdiameter'); await at('front', ...rad(30, 30)); await off('front', ...rad(30, 30), 24, 24); await settled();
    const dia = await last();
    ok(dia?.text === 'Ø60', '2. Diameter on the bolt circle reads ' + dia?.text);
    await shot('mw165-ring-60');
    // 3: the holes go out to a 70 circle
    await pc(() => window.partcraft.leaveDrawing());
    await pc(() => window.partcraft.commit('Circle 70', () => {
      const f = window.partcraft.part.features.filter((q) => q.type === 'sketch').at(-1);
      for (const e of f.sketch.entities) if (e.type === 'point' && e.id !== 'O') e.x = 35;
      for (const c of f.sketch.constraints) if (c.type === 'hdistance') c.value = 35;
    }));
    await built(); await enter();
    ok((await items()).find((x) => x.id === dia.id).text === 'Ø70' && !(await sheetMarks())[0].lost, '3. holes on a 70 circle: the dimension reads ' + (await items()).find((x) => x.id === dia.id).text);
    await shot('mw165-ring-70');
    await press('update');   // the size as it is now is what a figure keeps, should a hole go
    // 4: one hole of the pattern skipped
    await pc(() => window.partcraft.leaveDrawing());
    await pc(() => window.partcraft.commit('Skip one', () => { window.partcraft.part.features.at(-1).skip = [2]; }));
    await built(); await enter();
    ok((await sheetMarks())[0].lost && (await items()).find((x) => x.id === dia.id).text === 'Ø70 (?)' && (await page.locator('[data-sheet] .pc-sheet-mark.is-lost').count()) === 1, '4. one hole gone: the mark is kept and flagged, the figure reads ' + (await items()).find((x) => x.id === dia.id).text);
    await shot('mw165-lost');

    // 5: a new drawing, All center marks and lines
    await fresh('Flange two');
    ok((await dr()).rings === true, '5. a new drawing has Bolt circles for rings of holes on');
    await press('automarks');
    m = await marks();
    const front = m.filter((x) => x.view === 'front');
    ok(front.filter((x) => x.kind === 'boltCircle').length === 1 && front.filter((x) => x.kind === 'center').length === 1, '5. front view: one bolt circle and one center mark in the middle (' + front.map((x) => x.kind).join(', ') + ')');
    await shot('mw165-all-marks');
    // 6: Past the edge 5
    const before = await sheetMarks(), pdf1 = await pdfOps();
    await page.click('[data-props] [data-draw-centers] summary'); await wait(200);
    await typeIn('center-past', 5);
    const after = await sheetMarks();
    const ring = (l) => l.find((x) => x.n > 72);
    ok((await dr()).centers?.past === 5 && Math.abs(ring(after).lens[0] - ring(before).lens[0] - 6) < 1e-6 && after.filter((x) => x.n === 1).every((x) => Math.abs(x.lens[0] - before.find((y) => y.id === x.id).lens[0] - 4) < 1e-6), '6. Past the edge 5: radial marks and center lines run further');
    const pdf2 = await pdfOps();
    const seg = await pc(() => { const q = window.partcraft.drawing.sheet.marks.find((x) => x.n === 1 || x.segs.length === 1); return q.segs[0]; });
    const num = (v) => v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    const wanted = num(seg[0]) + ' ' + num(seg[1]) + ' m ' + num(seg[2]) + ' ' + num(seg[3]) + ' l';
    ok(pdf2.ops.includes(wanted) && !pdf1.ops.includes(wanted) && pdf2.ops.includes('[8 1.5 1.5 1.5] 0 d'), '6. the PDF has the longer line (' + wanted + ')');
    fs.copyFileSync(pdf2.file, path.join(TMP, 'mw165-past5.pdf'));
    await typeIn('center-dash-0', 12);
    ok((await dr()).centers.pattern?.[0] === 12 && (await pdfOps()).ops.includes('[12 1.5 1.5 1.5] 0 d'), 'the long dash 12 is in the PDF');
    await typeIn('center-dash-0', 8); await typeIn('center-past', '');
    ok(!('centers' in (await dr())), 'back to the usual sizes nothing is kept in the drawing');
    await shot('mw165-settings');
    // the selected mark's own reach
    const list = page.locator('[data-props] [data-draw-dims] details');
    if (!(await list.evaluate((x) => x.open))) await list.locator('summary').click();
    await page.locator('[data-props] [data-dim-row]').first().locator('button').click(); await settled();
    await typeIn('mark-past', 7);
    ok((await marks()).some((x) => x.past === 7), 'a single mark overrides Past the edge in its panel');
    await deselect();

    // 7: a drawing saved before: no setting in the file
    await pc(() => window.partcraft.leaveDrawing());
    const old = JSON.parse(await flange('Flange old'));
    old.drawing = { section: null, detail: null, notes: [], sheet: 'a2' };
    old.version = Math.max(old.version, 3);
    await openPart(JSON.stringify(old)); await enter();
    ok(!(await dr()).rings && !(await dr()).centers, '7. a drawing saved before opens with the setting off and nothing new in it');
    await press('automarks');
    const sep = (await marks()).filter((x) => x.view === 'front');
    ok(sep.every((x) => x.kind === 'center') && sep.length === 7, '7. All center marks there gives separate marks: ' + sep.length);
    await pc(() => window.partcraft.commit('Clear marks', () => { delete window.partcraft.part.drawing.marks; })); await settled();
    await page.click('[data-props] [data-draw-centers] summary').catch(() => {}); await wait(200);
    if (!(await panel('rings').isVisible())) { await page.click('[data-props] [data-draw-centers] summary'); await wait(200); }
    await panel('rings').click(); await settled();
    await press('automarks');
    ok((await marks()).some((x) => x.kind === 'boltCircle'), '7. with the setting switched on it makes the bolt circle');
  }

  if (!ROW || ROW === 'MW.188') {
    console.log('\n== MW.188 ordinate dimensions placed by clicking');
    /** A 120 × 80 × 10 plate with Ø4 holes at X 15, 40, 40.8 and 100. */
    const json = await pc(() => {
      const { P, S } = window.partcraft; const part = P.newPart('Ordinate plate');
      const a = S.newSketch(); S.addRect(a, [0, 0], [120, 80]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
      const b = S.newSketch(); for (const [x, y] of [[15, 20], [40, 30], [40.8, 55], [100, 40]]) S.addPoint(b, x, y);
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
      P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 4, through: true });
      return P.toJSON(part);
    });
    if (await pc(() => window.partcraft.mode === 'drawing')) await pc(() => window.partcraft.leaveDrawing());
    await openPart(json); await enter(); await setSheet();
    const series = () => pc(() => window.partcraft.drawing.sheet.ordinates.map((q) => ({ id: q.id, axis: q.axis, lost: q.lost, text: q.numbers.map((n) => n.text).join(' '), boxes: q.numbers.map((n) => n.box), shifts: q.numbers.map((n) => n.shift) })));
    const hover = async (u, v, dx = 0, dy = 0) => { const s = await sheetOf('top', u, v); const p = await toScreen(s[0] + dx, s[1] + dy); await page.mouse.move(p[0], p[1], { steps: 3 }); await wait(150); };
    const axisLine = () => page.evaluate(() => { const l = document.querySelector('[data-sheet] .pc-sheet-axis'); return l ? (l.getAttribute('y1') === l.getAttribute('y2') ? 'x' : 'y') : null; });
    const mid = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const clickNumber = async (k, n) => { const p = await toScreen(...mid((await series())[k].boxes[n])); await page.mouse.click(p[0], p[1]); await wait(300); };
    const key = async (name) => { await page.keyboard.press(name); await wait(200); await settled(); };

    await menu('dimordinate');
    ok(/click the origin/i.test(await status()), '1. Ordinate: the status asks for the origin: ' + await status());
    await at('top', 0, 0);
    await hover(70, 0, 0, 3);
    ok(await axisLine() === 'x', '1. moving right shows the level axis line through the origin');
    await shot('mw188-axis');
    await off('top', 60, 0, 0, -16); await settled();
    ok((await series())[0]?.text === '0' && await axisLine() === null, '1. a click below the view places the row; it reads ' + (await series())[0]?.text);
    for (const [u, v] of [[15, 20], [40, 30], [40.8, 55], [100, 40], [120, 65]]) { await at('top', u, v); await settled(); }
    let q = (await series())[0];
    ok(q.text === '0 15 40 40.8 100 120', '1. origin, four hole centers and the right edge read ' + q.text);
    ok(q.boxes.every((a, i) => q.boxes.slice(i + 1).every((b) => a[2] <= b[0] + 1e-6 || b[2] <= a[0] + 1e-6)) && q.shifts[2] < 0 && q.shifts[3] > 0 && new Set(q.boxes.map((b) => b[3].toFixed(0))).size <= 3, `1. one row; 40 and 40.8 are moved apart (${q.shifts[2].toFixed(2)}, ${q.shifts[3].toFixed(2)})`);
    await key('Enter');
    ok(await pc(() => window.partcraft.mode === 'drawing' && !window.partcraft.drawing.tool), '1. Enter ends the series');
    await shot('mw188-across');

    await menu('dimordinate'); await at('top', 0, 0); await hover(70, 0, 0, 3);
    await page.keyboard.press('Tab'); await wait(200);
    ok(await axisLine() === 'y' && /up/.test(await status()), '2. Tab gives the other axis: ' + await status());
    await off('top', 0, 40, -16, 0); await settled();
    for (const [u, v] of [[15, 20], [40.8, 55], [0, 80], [100, 40]]) { await at('top', u, v); await settled(); }
    ok((await series())[1]?.text === '0 20 55 80 40', '2. a second series up the left side reads ' + (await series())[1]?.text);
    await key('Backspace');
    ok((await series())[1].text === '0 20 55 80', '2. Backspace takes the last point away: ' + (await series())[1].text);
    await at('top', 100, 40); await settled();
    await key('Control+z'); await wait(300);
    ok((await series())[1].text === '0 20 55 80' && await pc(() => window.partcraft.drawing.tool === 'dimordinate'), '2. Undo while placing takes one point and the tool stays: ' + (await series())[1].text);
    await at('top', 100, 40); await settled();
    ok((await series())[1].text === '0 20 55 80 40', '2. and the next click adds again');
    await key('Backspace');
    await key('Escape');
    ok(await pc(() => window.partcraft.mode === 'drawing' && !window.partcraft.drawing.tool), '2. Escape ends it and stays on the sheet');
    await shot('mw188-both');
    ok(JSON.stringify((await dr()).ordinates.map((o) => [o.axis, o.side, o.points.length])) === '[["x",-1,5],["y",-1,3]]', '2. saved: ' + JSON.stringify((await dr()).ordinates.map((o) => [o.axis, o.side, o.points.length])));

    await pc(() => window.partcraft.leaveDrawing());
    await pc(() => window.partcraft.commit('Move hole', () => { const f = window.partcraft.part.features.filter((x) => x.type === 'sketch').at(-1); f.sketch.entities.find((e) => e.type === 'point' && e.x === 15).x = 20; }));
    await built(); await enter();
    ok((await series())[0].text === '0 20 40 40.8 100 120' && !(await series())[0].lost, '3. the hole at 15 moved to 20: ' + (await series())[0].text);
    await press('update');
    ok((await series())[0].text === '0 20 40 40.8 100 120', '3. after Update drawing: ' + (await series())[0].text);

    const originWas = JSON.stringify((await dr()).ordinates[0].origin);
    await clickNumber(0, 1);
    ok(await page.isVisible('[data-props] [data-dim="ord-add"]'), '4. clicking a number selects the series');
    await press('ord-add');
    await at('top', 60, 80); await settled();
    ok((await series())[0].text === '0 20 40 40.8 100 120 60' && JSON.stringify((await dr()).ordinates[0].origin) === originWas && (await dr()).ordinates.length === 2, '4. Add points joins one more with the same origin: ' + (await series())[0].text);
    await key('Escape');

    const was = (await series())[0];
    const grab = await toScreen(...mid(was.boxes[4]));
    const k = await pc(() => document.querySelector('[data-sheet] svg g').getScreenCTM().a);
    await page.mouse.move(grab[0], grab[1]); await page.mouse.down(); await page.mouse.move(grab[0] + 8 * k, grab[1] + 5 * k, { steps: 5 }); await page.mouse.up(); await settled();
    q = (await series())[0];
    ok(Math.abs(q.boxes[4][0] - was.boxes[4][0] - 8) < 0.3 && Math.abs(q.boxes[4][1] - was.boxes[4][1]) < 1e-6, `5. a dragged number slides along the row (${(q.boxes[4][0] - was.boxes[4][0]).toFixed(2)} mm)`);
    await shot('mw188-dragged');
    await clickNumber(0, 2);
    ok(await page.isVisible('[data-props] [data-dim="ord-del-number"]'), '5. the panel offers Delete number');
    await page.focus('[data-sheet] svg'); await key('Delete');
    ok((await series())[0].text === '0 20 40.8 100 120 60', '5. Delete takes that number alone: ' + (await series())[0].text);
    await key('Control+z'); await wait(300);
    ok((await series())[0].text === '0 20 40 40.8 100 120 60' && Math.abs((await series())[0].shifts[4] - q.shifts[4]) < 1e-6, '5. Undo brings it back, the drag still there');
    await key('Control+z'); await wait(300);
    ok(Math.abs((await series())[0].shifts[4] - was.shifts[4]) < 1e-6, '5. a second Undo puts the dragged number back');
    await key('Control+z'); await wait(300);
    ok((await series())[0].text === '0 20 40 40.8 100 120', '5. a third takes the added point away: ' + (await series())[0].text);
    await clickNumber(0, 0);
    await page.focus('[data-sheet] svg'); await page.keyboard.press('Delete');
    await page.waitForSelector('dialog[open]', { timeout: 10000 });
    ok(/Deleting it deletes the whole series/.test(await page.locator('dialog[open]').innerText()), '5. deleting the 0 asks first');
    await page.locator('dialog[open] button', { hasText: 'Delete series' }).click(); await wait(300); await settled();
    ok((await series()).length === 1 && (await series())[0].axis === 'y', '5. and then deletes the series');
    await page.focus('[data-sheet] svg'); await key('Control+z'); await wait(300);
    ok((await series()).length === 2, '5. Undo brings the series back');

    const texts = (await series()).map((x) => x.text);
    const pdf = await download(() => tool('dr-pdf'));
    const txt = spawnSync('pdftotext', ['-raw', pdf, '-'], { encoding: 'utf8' }).stdout || '';
    ok(['40.8', '120', '55', '80'].every((w) => txt.split(/\s+/).includes(w)), '6. the PDF carries the numbers');
    fs.copyFileSync(pdf, path.join(TMP, 'mw188.pdf'));
    const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
    const boxes = JSON.stringify((await series()).map((x) => x.boxes));
    await pc(() => window.partcraft.leaveDrawing());
    await openPart(saved); await enter();
    ok(JSON.stringify((await series()).map((x) => x.text)) === JSON.stringify(texts) && JSON.stringify((await series()).map((x) => x.boxes)) === boxes, '6. saved and opened again: the same');

    await page.locator('[data-props] [data-hole-dims] input, [data-props] input[data-hole-dims]').first().check().catch(async () => page.locator('[data-props] [data-hole-dims]').first().click()); await settled();
    const hd = await pc(() => window.partcraft.drawing.sheet.holeDims);
    ok(hd && hd.holes === 4 && hd.xs.map((v) => Math.round(v * 10) / 10).join() === '20,40,40.8,100' && (await series()).length === 2, '7. Dimension the holes still works as before: ' + JSON.stringify(hd?.xs));
    await shot('mw188-holedims');

    await pc(() => window.partcraft.leaveDrawing());
    await pc(() => window.partcraft.commit('No holes', () => { window.partcraft.part.features.at(-1).suppressed = true; }));
    await built(); await enter();
    ok((await series()).every((x) => x.lost && x.text.includes('(?)')) && (await page.locator('[data-sheet] rect[data-lost]').count()) >= 4, 'holes gone: their numbers are flagged: ' + (await series()).map((x) => x.text).join(' | '));
    await press('check');
    ok((await page.locator('[data-props] [data-draw-check] li[data-problem="ord_lost"]').count()) === 2 && /ordinate dimension on .* is not attached/i.test(await page.locator('[data-props] [data-draw-check]').innerText()), 'Check drawing lists both series');
    await shot('mw188-lost');
  }

  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-draw-dims/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
