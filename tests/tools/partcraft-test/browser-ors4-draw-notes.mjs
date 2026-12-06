#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-draw-notes.mjs — 0.12 ORS4.13 and ORS4.14 in the lab page https://getcadcraft.com/lab/partcraft (headless
 * Chromium, the shipped mesh kernel). ORS4.13: notes, leader notes, tables, hatch, a picture, free lines, welding and surface
 * texture symbols are made with the mouse and the Annotate menu, edited in the panel, copied, pasted, aligned, dragged,
 * deleted, saved and printed. ORS4.14: the assembly's drawing sheet: several views, auto and hand-placed balloons that stay
 * where they are, the parts list reordered, renumbered and edited, revision tags, Issue revision, save, reopen, PDF.
 *   [--row ORS4.13 | ORS4.14] [--out dir]
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-draw-notes.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/ors4-draw-notes/browser');
fs.mkdirSync(TMP, { recursive: true });
const ROW = process.argv.includes('--row') ? process.argv[process.argv.indexOf('--row') + 1] : null;

/** A small assembly file made with the app's own modules: a base, a block and two pins. */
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
  const { page, ok, pc, built, shot, tool } = h;
  const appProblems = () => h.problems.filter((p) => !/status of 429 \(Too Many Requests\)/.test(p));
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
  const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 30000 }); await wait(80); };
  const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  const sheetOf = (id, u, v) => pc(([id, u, v]) => window.partcraft.drawing.sheet.maps[id].toSheet(u, v), [id, u, v]);
  const clickSheet = async (x, y, mods) => { const p = await toScreen(x, y); if (mods) await page.keyboard.down(mods); await page.mouse.click(p[0], p[1]); if (mods) await page.keyboard.up(mods); await wait(180); };
  const at = async (id, u, v) => { const s = await sheetOf(id, u, v); await clickSheet(s[0], s[1]); };
  const off = async (id, u, v, dx, dy) => { const s = await sheetOf(id, u, v); await clickSheet(s[0] + dx, s[1] + dy); };
  const menu = async (cmd) => { await page.click('[data-annot-menu] > summary'); await page.click(`[data-annot-menu] [data-cmd="dr-${cmd}"]`); await wait(200); };
  const status = () => h.statusText();
  const drawing = (asm = false) => pc((a) => JSON.parse(JSON.stringify((a ? window.partcraft.asm.drawing : window.partcraft.part.drawing) || {})), asm);
  const onSheet = () => pc(() => window.partcraft.drawing.sheet.items.map((q) => ({ id: q.id, kind: q.kind, view: q.view, box: q.box, text: q.text, lost: !!q.lost, pending: !!q.pending })));
  const notesOn = () => pc(() => window.partcraft.drawing.sheet.notes.map((q) => ({ id: q.id, box: q.box })));
  const words = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent));
  const field = (name) => page.locator(`[data-props] [data-item-field="${name}"]`).first();
  const typeIn = async (loc, v) => { await loc.fill(String(v)); await loc.press('Enter'); await settled(); };
  const mid = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const selectItem = async (id, mods) => { const q = [...(await onSheet()), ...(await notesOn())].find((x) => x.id === id); const c = mid(q.box); await clickSheet(c[0], c[1], mods); };
  const esc = async () => { if (!(await pc(() => !!(window.partcraft.drawing?.sel || window.partcraft.drawing?.tool)))) return; await page.focus('[data-sheet] svg'); await page.keyboard.press('Escape'); await wait(150); };   // with nothing selected Escape would close the sheet
  const sheetKey = async (k) => { await page.focus('[data-sheet] svg'); await page.keyboard.press(k); await wait(250); await settled(); };
  const count = async (kind, asm) => ((await drawing(asm)).items || []).filter((q) => q.kind === kind).length;
  const dragSheet = async (from, dx, dy) => { const a = await toScreen(from[0], from[1]), b = await toScreen(from[0] + dx, from[1] + dy); await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up(); await wait(250); await settled(); };

  if (!ROW || ROW === 'ORS4.13') {
    console.log('\n== ORS4.13 notes, tables, hatch, pictures, symbols, free lines');
    const json = await pc(() => {
      const { P, S } = window.partcraft; const part = P.newPart('Plate');
      const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
      return P.toJSON(part);
    });
    await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built();
    await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 }); await settled();
    ok(await page.isVisible('[data-annot-menu] > summary'), 'on the sheet the toolbar has the Annotate menu');
    const rows = await page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
    ok(rows <= 2, 'toolbar rows at 1440 px on the sheet: ' + rows);
    await page.click('[data-annot-menu] > summary');
    ok(!(await page.isVisible('[data-annot-menu] [data-cmd="dr-balloon"]')), 'balloons are not offered on a part\'s drawing');
    await page.click('[data-annot-menu] > summary');
    await page.selectOption('[data-props] [data-draw="sheet-size"]', 'a2'); await settled(); await page.selectOption('[data-props] [data-draw="sheet-scale"]', '1'); await settled();

    await menu('note'); ok(/note starts/i.test(await status()), 'Note: the status says what to click');
    await clickSheet(380, 300);
    await typeIn(field('h'), 5);
    await field('text').fill('Break all edges\n%%c8 reamed'); await field('text').blur(); await settled();
    ok((await words()).includes('Break all edges') && (await words()).includes('Ø8 reamed'), 'the typed two-line note is on the sheet, %%c as a diameter sign');
    const noteId = (await onSheet()).find((q) => q.kind === 'note').id;

    await menu('leader'); await at('top', 100, 50); await off('top', 100, 50, 25, 20); await settled();
    await field('text').fill('Deburr corner'); await field('text').blur(); await settled();
    const leader = (await drawing()).items.find((q) => q.kind === 'leader');
    ok(leader && leader.view === 'top' && !!leader.ref && (await words()).includes('Deburr corner'), 'a leader note on a corner of the top view holds that corner');

    await menu('table'); await clickSheet(380, 260);
    await page.fill('#pc-table-rows', '2'); await page.fill('#pc-table-cols', '3'); await page.fill('#pc-table-title', 'Fit list');
    await page.click('dialog[open] button[data-key="make"]'); await wait(300); await settled();
    const cell = (r, c) => page.locator(`[data-props] [data-table-grid] [data-cell="${r},${c}"]`);
    await typeIn(cell(2, 0), '12'); await typeIn(cell(2, 1), '30'); await typeIn(cell(2, 2), '=A3+B3');
    ok((await words()).includes('Fit list') && (await words()).includes('42'), 'a table with a title; a formula cell shows 42');
    await cell(2, 0).click(); await page.click('[data-props] [data-table-op="row-add"]'); await settled();
    ok((await drawing()).items.find((q) => q.kind === 'table').table.rows.length === 5, 'Add row below');

    await menu('hatch'); await at('front', 50, 10); await settled();
    ok((await count('hatch')) === 1 && /Area hatched/.test(await status()), 'a click inside the front view hatches that area: ' + await status());
    const before = await page.evaluate(() => document.querySelector('[data-sheet] svg').innerHTML.length);
    await field('pattern').selectOption('ANSI37'); await settled(); await typeIn(field('scale'), 2);
    const hz = (await drawing()).items.find((q) => q.kind === 'hatch');
    ok(hz.pattern === 'ANSI37' && hz.scale === 2 && before !== await page.evaluate(() => document.querySelector('[data-sheet] svg').innerHTML.length), 'pattern and scale change on the sheet');

    await menu('hatchpoly'); await clickSheet(480, 200); await clickSheet(510, 200); await clickSheet(510, 225); await sheetKey('Enter');
    ok((await count('hatch')) === 2, 'Hatch an outline: three corners and Enter');

    const png = path.join(TMP, 'mark.png');
    const dataUrl = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 80; c.height = 40; const g = c.getContext('2d'); g.fillStyle = '#c00'; g.fillRect(0, 0, 80, 40); return c.toDataURL('image/png'); });
    fs.writeFileSync(png, Buffer.from(dataUrl.split(',')[1], 'base64'));
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), menu('picture')]);
    await chooser.setFiles(png); await wait(500);
    await clickSheet(500, 330); await settled();
    ok((await page.locator('[data-sheet] svg image').count()) === 1, 'a PNG picture is placed on the sheet');

    await menu('line'); await clickSheet(420, 170); await clickSheet(470, 170); await settled();
    await field('ends').selectOption('end'); await settled();
    await menu('rect'); await clickSheet(420, 140); await clickSheet(450, 160); await settled();
    await menu('circle'); await clickSheet(480, 150); await clickSheet(490, 150); await settled();
    await menu('polyline'); await clickSheet(520, 140); await clickSheet(545, 140); await clickSheet(545, 160); await clickSheet(520, 140); await settled();
    const sk = (await drawing()).items.filter((q) => q.kind === 'sketch');
    ok(sk.map((q) => q.shape).join() === 'line,rect,circle,poly' && sk[3].closed && sk[0].ends === 'end', 'a line with an arrowhead, a rectangle, a circle and a closed outline');
    await menu('line'); await at('top', 0, 25); await at('top', 100, 25); await settled();
    ok((await drawing()).items.filter((q) => q.kind === 'sketch').at(-1).view === 'top', 'a line started on a view belongs to that view');

    await menu('weld'); await at('front', 0, 20); await settled();
    await page.locator('[data-props] [data-weld="other"]').selectOption('v'); await settled();
    await typeIn(page.locator('[data-props] [data-weld-field="arrow-size"]'), '6');
    await typeIn(page.locator('[data-props] [data-weld-field="tail"]'), 'GMAW');
    let w = (await drawing()).notes.find((q) => q.kind === 'weld');
    ok(w && w.other.type === 'v' && w.arrow.size === '6' && (await words()).includes('GMAW'), 'a welding symbol: both sides, size and tail note');
    const weldId = w.id;
    await esc(); await tool('dr-finish'); await at('top', 40, 50); await settled();
    await page.locator('[data-props] select').filter({ has: page.locator('option[value="Rz"]') }).selectOption('Rz'); await settled();
    ok((await words()).some((s) => /^Rz /.test(s)), 'the surface texture symbol takes Rz');

    console.log('-- copy, paste, align, drag, delete');
    await esc(); await selectItem(noteId);
    await sheetKey('Control+c'); await sheetKey('Control+v');
    ok((await count('note')) === 2, 'Ctrl+C and Ctrl+V copy the note: ' + await status());
    await esc(); await selectItem(weldId); await page.click('[data-props] [data-item-copy]'); await wait(150); await menu('paste'); await settled();
    ok((await drawing()).notes.filter((q) => q.kind === 'weld').length === 2, 'a welding symbol copies and pastes from the panel and the menu');
    for (const kind of ['table', 'hatch', 'picture', 'sketch', 'leader']) {
      await esc(); const n = await count(kind);
      const id = (await onSheet()).find((q) => q.kind === kind && q.box).id;
      await selectItem(id); await sheetKey('Control+d');
      ok((await count(kind)) === n + 1, 'Ctrl+D duplicates a ' + kind);
      await sheetKey('Delete');
      ok((await count(kind)) === n, 'Delete removes the copy (' + kind + ')');
    }
    await esc();
    // the pasted note first dragged clear of its original
    const copyId = (await onSheet()).filter((q) => q.kind === 'note')[1].id;
    await selectItem(copyId); await dragSheet(mid((await onSheet()).find((q) => q.id === copyId).box), 45, -30); await esc();
    const two = (await onSheet()).filter((q) => q.kind === 'note');
    await selectItem(two[0].id); await selectItem(two[1].id, 'Shift');
    ok(await page.isVisible('[data-props] [data-align-buttons]'), 'Shift+click selects two; the panel offers align and space');
    await page.click('[data-props] [data-align="left"]'); await settled();
    const lined = (await onSheet()).filter((q) => q.kind === 'note');
    ok(Math.abs(lined[0].box[0] - lined[1].box[0]) < 0.01, 'Align left lines them up');
    await esc();
    const tb = (await onSheet()).find((q) => q.kind === 'table'), was = (await drawing()).items.find((q) => q.id === tb.id).at;
    await dragSheet(mid(tb.box), 20, -15);
    const now = (await drawing()).items.find((q) => q.id === tb.id).at;
    ok(Math.abs(now[0] - was[0] - 20) < 1 && Math.abs(now[1] - was[1] + 15) < 1, 'a table drags');
    await sheetKey('Control+z');
    ok(Math.abs((await drawing()).items.find((q) => q.id === tb.id).at[0] - was[0]) < 0.01, 'Undo puts it back');
    await shot('part-sheet');
    const pdf = await download(() => tool('dr-pdf'));
    const text = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '';
    ok(/Break all edges/.test(text) && /Fit list/.test(text) && /GMAW/.test(text) && /Deburr corner/.test(text), 'the PDF carries the notes, the table and the welding symbol');
    ok(/DCTDecode/.test(fs.readFileSync(pdf, 'latin1')), 'and the picture');
    const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
    const n0 = (await drawing()).items.length;
    await pc(() => window.partcraft.leaveDrawing());
    await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), saved); await built();
    await tool('drawing'); await settled();
    ok((await drawing()).items.length === n0 && (await words()).includes('Deburr corner'), 'saved and opened again, all ' + n0 + ' added things are there');
    await pc(() => window.partcraft.leaveDrawing());
  }

  if (!ROW || ROW === 'ORS4.14') {
    console.log('\n== ORS4.14 the assembly drawing (mesh kernel)');
    const file = await asmFile();
    await h.open(); await pc(() => window.partcraft.built()); await wait(1500);
    // the part section's unsaved work is rightly offered back after the reload; this section does not want it
    await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close(); d.remove(); } });
    const openAsm = async (text) => { await pc(([t]) => window.partcraft.openText(t, 'Clamp stack.partcraft-asm.json'), [text]); await pc(() => window.partcraft.asmBuilt()); await wait(500); };
    await openAsm(fs.readFileSync(file, 'utf8'));
    ok(await pc(() => window.partcraft.mode === 'assembly' && window.partcraft.useExact === false), 'an assembly is open on the mesh kernel');
    ok(await page.isVisible('.pc-tools [data-cmd="drawing"]') && await page.isEnabled('.pc-tools [data-cmd="drawing"]'), 'the toolbar offers Drawing sheet in an assembly');
    await page.click('[data-props] [data-asm-sheet]');
    await settled().catch(async (e) => { console.log('debug:', await status(), JSON.stringify(h.problems.slice(-6)), await pc(() => JSON.stringify({ mode: window.partcraft.mode, d: !!window.partcraft.drawing, data: !!window.partcraft.drawing?.data, sheet: !!window.partcraft.drawing?.sheet, pending: !!window.partcraft.drawing?.pending, asmd: !!window.partcraft.asm?.drawing }))); throw e; });
    const maps = await pc(() => Object.keys(window.partcraft.drawing.sheet.maps));
    ok(['front', 'top', 'right', 'iso'].every((k) => maps.includes(k)), 'the assembly drawing opens with four views: ' + maps.join(', '));
    ok((await words()).includes('Base') && (await words()).includes('Pin') && await page.isVisible('[data-props] [data-parts-list]'), 'with the parts list on the sheet and in the panel');
    const rows = await page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
    ok(rows <= 2, 'toolbar rows at 1440 px on the assembly sheet: ' + rows);
    await shot('asm-new');

    await page.click('[data-props] [data-balloon-auto]'); await settled();
    let bal = (await onSheet()).filter((q) => q.kind === 'balloon');
    ok(bal.length === 3 && bal.map((q) => q.text).sort().join() === '1,2,3' && !bal.some((q) => q.lost), 'Auto balloons: 1, 2, 3: ' + await status());
    // drag one: it keeps that place when auto runs again
    const moved = bal[0].id, offBefore = (await drawing(true)).items.find((q) => q.id === moved).off;
    await dragSheet(mid(bal[0].box), -14, 9);
    const offAfter = (await drawing(true)).items.find((q) => q.id === moved).off;
    ok(Math.abs(offAfter[0] - offBefore[0] + 14) < 1 && Math.abs(offAfter[1] - offBefore[1] - 9) < 1, 'a balloon drags');
    await esc(); await menu('autoballoon'); await settled();
    ok((await count('balloon', true)) === 3 && JSON.stringify((await drawing(true)).items.find((q) => q.id === moved).off) === JSON.stringify(offAfter), 'Auto balloons again adds nothing and the dragged one stays: ' + await status());
    // by hand, on the front view: click a part, then where the balloon goes
    const target = await pc(() => { const pcx = window.partcraft, a = pcx.asm, i = a.instances[0], m = pcx.drawing.sheet.maps.front; const b = pcx.asmBuilds.get(i.part).stats.bbox; return m.toSheet(...m.project([(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2])); });
    await menu('balloon'); await clickSheet(target[0], target[1]);
    ok(/where the balloon for/i.test(await status()), 'by hand: first the part: ' + await status());
    await clickSheet(target[0] - 22, target[1] - 16); await settled();
    bal = (await onSheet()).filter((q) => q.kind === 'balloon');
    const hand = bal.find((q) => q.view === 'front');
    ok(bal.length === 4 && hand && Math.abs(mid(hand.box)[0] - (target[0] - 22)) < 0.6 && Math.abs(mid(hand.box)[1] - (target[1] - 16)) < 0.6, 'then its place: the balloon stands where clicked, number ' + hand?.text);

    console.log('-- parts list');
    await esc();
    const plRows = () => page.$$eval('[data-props] [data-parts-list] [data-pl-row]', (l) => l.map((x) => ({ key: x.dataset.plRow, n: x.querySelector('input').value, text: x.textContent })));
    let r = await plRows();
    ok(r.length === 3 && r.map((q) => q.n).join() === '1,2,3' && /Pin × 2/.test(r[2].text), 'three rows, the two pins in one');
    await page.click(`[data-props] [data-pl-up="${r[2].key}"]`); await settled(); await page.click(`[data-props] [data-pl-up="${r[2].key}"]`); await settled();
    r = await plRows();
    ok(r[0].n === '3' && /Pin/.test(r[0].text), 'a row moved to the top keeps its number');
    await page.click('[data-props] [data-pl-renumber]'); await settled();
    r = await plRows();
    ok(r.map((q) => q.n).join() === '1,2,3' && /Pin/.test(r[0].text), 'Renumber numbers from the top');
    const pinKey = r[0].key;
    const pinBalloons = await pc((pid) => window.partcraft.drawing.sheet.items.filter((q) => q.kind === 'balloon' && window.partcraft.asm.instances.find((i) => i.id === q.inst)?.part === pid).map((q) => q.text), pinKey);
    ok(pinBalloons.length >= 1 && pinBalloons.every((s) => s === '1'), 'the pin\'s balloon shows its new number');
    const num = page.locator(`[data-props] [data-pl-number="${pinKey}"]`);
    await typeIn(num, 3);
    r = await plRows();
    ok(r.find((q) => q.key === pinKey).n === '3' && new Set(r.map((q) => q.n)).size === 3, 'typing a number swaps it with the row that had it');
    await page.click('[data-props] [data-pl-edit-open]'); await wait(250);
    await page.fill(`dialog[open] [data-pl-key="${pinKey}"] [data-pl-cell="name"]`, 'Dowel pin');
    await page.fill(`dialog[open] [data-pl-key="${pinKey}"] [data-pl-cell="number"]`, 'DP-8');
    await page.click('dialog[open] button[data-key="save"]'); await wait(300); await settled();
    ok((await words()).includes('Dowel pin') && (await words()).includes('DP-8') && await pc((k) => window.partcraft.asm.parts[k].name === 'Pin', pinKey), 'Edit table: the drawing says Dowel pin, DP-8; the part is unchanged');
    await page.click('[data-props] [data-pl-add]'); await settled();
    ok((await plRows()).length === 4, 'a row typed by hand is added');
    const csv = await download(() => page.click('[data-props] [data-pl-csv]'));
    ok(/Dowel pin/.test(fs.readFileSync(csv, 'utf8')) && fs.readFileSync(csv, 'utf8').trim().split('\n').length === 5, 'the parts list saves as CSV as it is on the drawing');
    const table = (await onSheet()).find((q) => q.id === 'pl');
    await dragSheet(mid(table.box), 0, 6);
    ok(Array.isArray((await drawing(true)).partsList.at), 'the parts list table drags on the sheet');

    console.log('-- revisions');
    await esc(); await menu('revtag'); await clickSheet(60, 270); await settled();
    let tag = (await onSheet()).find((q) => q.kind === 'revtag');
    ok(tag && tag.pending && tag.text === 'A', 'a revision tag waits for revision A: ' + await status());
    await esc(); await menu('issuerev'); await wait(250);
    ok(await page.isVisible('dialog[open] [data-issue-dialog]') && await page.inputValue('#pc-issue-rev') === 'A', 'Issue revision asks for the row, letter A filled in');
    await page.fill('#pc-issue-desc', 'First issue'); await page.fill('#pc-issue-by', 'RC');
    const issued = await download(() => page.click('dialog[open] button[data-key="pdf"]')); await wait(300); await settled();
    tag = (await onSheet()).find((q) => q.kind === 'revtag');
    let d = await drawing(true);
    ok(d.revisions.length === 1 && d.revisions[0].issued && d.revisions[0].rid && d.items.find((q) => q.kind === 'revtag').rid === d.revisions[0].rid && !tag.pending, 'the row is issued and the tag is tied to it');
    ok(/rev A\.pdf$/.test(issued) && /First issue/.test(spawnSync('pdftotext', ['-layout', issued, '-'], { encoding: 'utf8' }).stdout || ''), 'Issue and save PDF: ' + path.basename(issued));
    const letter = page.locator('[data-props] [data-rev-field="rev"]').first();
    await letter.fill('1'); await letter.press('Enter'); await settled();
    ok((await onSheet()).find((q) => q.kind === 'revtag').text === '1', 'changing the row\'s letter changes its tag');
    await sheetKey('Control+z');
    ok((await onSheet()).find((q) => q.kind === 'revtag').text === 'A', 'undo in the assembly drawing');

    console.log('-- more views, follow the assembly, save, reopen, PDF');
    await page.click('[data-drawing-menu] > summary'); await page.click('[data-drawing-menu] [data-cmd="dr-addsheet"]'); await settled();
    ok((await drawing(true)).sheets?.length === 1, 'a second sheet');
    await page.selectOption('[data-props] [data-draw="add-view"]', 'back'); await settled();
    ok((await drawing(true)).views?.some((q) => q.std === 'back') && await pc(() => Object.keys(window.partcraft.drawing.sheet.maps).length >= 1), 'a back view on that sheet');
    await shot('asm-sheet2');
    await pc(() => window.partcraft.leaveDrawing()); await wait(400);
    ok(await pc(() => window.partcraft.mode === 'assembly' && !window.partcraft.drawing), 'Back returns to the assembly');
    const keep = await drawing(true);
    // move the block in the assembly: its balloon follows with the same offset
    const blockId = await pc(() => { const a = window.partcraft.asm; return a.instances[1].id; });
    await tool('drawing'); await settled();
    ok(JSON.stringify((await drawing(true)).items) === JSON.stringify(keep.items), 'opened again, every balloon is where it was');
    const text = await pc(() => JSON.stringify(window.partcraft.asm));
    await pc(() => window.partcraft.leaveDrawing()); await wait(300);
    const moveJson = JSON.parse(text); moveJson.instances.find((i) => i.id === blockId).place[12] += 15; moveJson.version = 9; moveJson.format = 'partcraft-assembly';
    h.page.once('dialog', (dlg) => dlg.accept());
    const open2 = pc(([t]) => { window.partcraft.openText(t, 'Clamp stack.partcraft-asm.json'); }, [JSON.stringify(moveJson)]);
    await open2; await wait(500);
    if (await page.isVisible('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
    await wait(800); await pc(() => window.partcraft.asmBuilt()); await wait(300);
    await tool('drawing'); await settled();
    const after = await drawing(true);
    ok(JSON.stringify(after.items.filter((q) => q.kind === 'balloon').map((q) => q.off)) === JSON.stringify(keep.items.filter((q) => q.kind === 'balloon').map((q) => q.off)) && !(await onSheet()).some((q) => q.lost), 'with a part moved, the balloons keep their offsets and stay attached');
    ok(after.partsList.edits[pinKey]?.name === 'Dowel pin' && after.revisions.length === 1, 'the saved file kept the parts list wording and the revision');
    const pdf = await download(() => tool('dr-pdf'));
    const out = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '';
    ok(/Dowel pin/.test(out) && /assembly drawing/.test(pdf) && /Clamp stack/.test(out), 'the assembly drawing PDF: ' + await status());
    await shot('asm-final');
    await pc(() => window.partcraft.leaveDrawing()); await wait(300);
    const again = await download(() => page.click('[data-props] [data-asm-drawing]'));
    ok(/assembly drawing\.pdf$/.test(again) && fs.statSync(again).size > 2000, 'the Drawing (PDF) button of the assembly works on the mesh kernel');
  }
  if (!ROW || ROW === 'MW.78') {
    console.log('\n== MW.78 text and symbols in a feature control frame');
    const json = await pc(() => {
      const { P, S } = window.partcraft; const part = P.newPart('Plate78');
      const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
      return P.toJSON(part);
    });
    await pc((t) => window.partcraft.openText(t, 'Plate78.partcraft.json'), json); await built();
    await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 }); await settled();
    await page.selectOption('[data-props] [data-draw="sheet-size"]', 'a2'); await settled(); await page.selectOption('[data-props] [data-draw="sheet-scale"]', '1'); await settled();
    const frames = async () => (await drawing()).notes.filter((q) => q.kind === 'fcf');
    const txt = (k) => page.locator(`[data-props] [data-fcf-text="${k}"]`);
    const setTxt = async (k, v) => { await txt(k).fill(v); await txt(k).blur(); await settled(); };
    // a flatness frame on the front view
    await page.click('[data-cmd="dr-fcf"]'); await wait(200);
    await at('front', 50, 20); await settled();
    await page.locator('[data-props] select').first().selectOption('flatness'); await settled();
    let f = (await frames())[0];
    ok(f && f.char === 'flatness', 'a flatness frame is on the sheet');
    const w0 = (await notesOn()).find((q) => q.id === f.id).box;
    await setTxt('above', '2X'); await setTxt('post', '/ 25');
    f = (await frames())[0];
    const box1 = (await notesOn()).find((q) => q.id === f.id).box;
    ok(f.above === '2X' && f.post === '/ 25' && box1[2] - box1[0] > w0[2] - w0[0] + 5 && box1[3] - box1[1] > w0[3] - w0[1] + 3, 'Line above 2X and After "/ 25": both show; the box is wider and taller');
    const w = await words();
    ok(w.includes('2X') && w.includes('/ 25') && w.includes('0.1'), 'the sheet shows 2X, 0.1 and / 25');
    // the symbol picker: a projected zone after the tolerance
    await txt('post').focus(); await txt('post').evaluate((e) => { e.setSelectionRange(e.value.length, e.value.length); });
    await page.locator('[data-props] [data-fcf-symbol]').selectOption('proj'); await settled();
    f = (await frames())[0];
    ok(f.post === '/ 25{proj}', 'the picker inserted the projected zone code: ' + f.post);
    ok(!(await words()).some((t) => /^proj$|[{}]/.test(t)), 'the symbol is drawn as lines, not as text: ' + (await words()).filter((t) => /proj|[{}]/i.test(t)).join('|'));
    ok(/projected tolerance zone/.test(await page.locator('[data-props] dl').first().innerText()), 'the panel reads the symbol in words');
    await shot('mw78-frame');
    // a character the font cannot draw
    const keep = JSON.stringify(f);
    await setTxt('pre', '☃');
    ok(/cannot draw/.test(await status()) && JSON.stringify((await frames())[0]) === keep, 'a character the font cannot draw: a plain sentence, the frame is unchanged: ' + await status());
    // drag moves the lines along (the leader stretches, so the frame and its lines are compared by their lettering)
    const pos = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-sheet] svg text')].filter((t) => ['2X', '0.1', '/ 25'].includes(t.textContent)).map((t) => { const b = t.getBoundingClientRect(); return [t.textContent, [b.x, b.y]]; })));
    const before = await pos();
    const c = mid((await notesOn()).find((q) => q.id === f.id).box);
    const offBefore = (await frames())[0].off;
    await dragSheet([c[0], c[1]], 30, -20);
    const after = await pos(), offAfter = (await frames())[0].off;
    const d = (k) => [after[k][0] - before[k][0], after[k][1] - before[k][1]];
    ok(Math.abs(offAfter[0] - offBefore[0]) > 20 && Math.abs(d('2X')[0] - d('0.1')[0]) < 0.5 && Math.abs(d('2X')[1] - d('0.1')[1]) < 0.5 && Math.abs(d('/ 25')[1] - d('0.1')[1]) < 0.5, 'drag: the line above and the cell text moved together: off ' + offBefore + ' → ' + offAfter + ', 2X moved ' + d('2X').map((v) => v.toFixed(1)) + ', 0.1 moved ' + d('0.1').map((v) => v.toFixed(1)));
    // save and reload
    const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
    await pc(() => window.partcraft.leaveDrawing()); await wait(300);
    h.page.once('dialog', (dlg) => dlg.accept());
    await pc((t) => window.partcraft.openText(t, 'Plate78.partcraft.json'), saved); await wait(500);
    if (await page.isVisible('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
    await built();
    const back = (await drawing()).notes.find((q) => q.kind === 'fcf');
    ok(back && back.above === '2X' && back.post === '/ 25{proj}', 'saved and reopened: the text is back');
    await tool('drawing'); await settled();
    const pdf = await download(() => tool('dr-pdf'));
    const out = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '';
    ok(/2X/.test(out) && /\/ 25/.test(out), 'the PDF carries the text');
    await shot('mw78-pdf-sheet');
  }
  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-draw-notes/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
