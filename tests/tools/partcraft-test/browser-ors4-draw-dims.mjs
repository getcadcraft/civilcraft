#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-draw-dims.mjs — 0.12 ORS4.11 and ORS4.15 in the lab page https://getcadcraft.com/lab/partcraft (headless
 * Chromium, the shipped mesh kernel, no OpenCascade). Dimensions are made with the mouse and the toolbar's Dimension menu,
 * edited in the panel, brought from the part, tidied, saved, printed; then the part is edited and the drawing follows it:
 * changed views are named, a lost dimension is flagged and attached again, Check drawing lists the problems, and the model is
 * replaced by a variant.   [--row ORS4.11 | ORS4.15] [--out dir]
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-draw-dims.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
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
  const appProblems = () => h.problems.filter((p) => !/status of 429 \(Too Many Requests\)/.test(p));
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
