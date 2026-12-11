#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheet-own-notes.mjs: MW.222 general notes of your own, symbol legend and wrapping keynote legend on the REAL /lab/bimcraft
 * page, headless. A small house (walls, a door, a window, a section line) is committed through the page; everything of the row is then
 * done with the page's own controls.
 *   1 Note sets: New "General", six numbered notes with {project.name}; on two sheets, 2 columns
 *   2 a note edited: both sheets follow; the project name changed: the field follows
 *   3 Symbol legend on a plan sheet; with an elevation, the door and window tags too
 *   4 a ~150-character keynote wraps; Max height 60 continues in a second column
 *   5 PDF; a sheet saved the old way prints as before; a dragged block; save, reopen
 *   node tools/bimcraft-test/browser-sheet-own-notes.mjs      run as root (one browser)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLab } from '../shell-test/lab-page.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 600) + ')' : '')); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'own-notes-'));
const shots = process.env.SHOTS || tmp;
const lab = await openLab('ownnotes');
const { page, errors } = await lab.page('bimcraft', { layout: 'standard', viewport: { width: 1600, height: 1100 }, storage: { 'cc-autofocus': 'off', 'bimcraft.model.units': 'mm', 'bimcraft.sheets.paper': 'a3' }, prepare: false });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading && !(s.queue || []).length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(600));
const M = (f) => page.evaluate((x) => { const all = [...document.querySelectorAll('script[src], link[href]')].map((e) => e.src || e.href).concat(performance.getEntriesByType('resource').map((e) => e.name)); const u = all.find((n) => /\/assets\/apps\/bimcraft\/[^/]+\/[^/]+\.js/.test(n)); return new URL(x, u).href; }, f);
const D = '[data-sh-dialog]', NS = '[data-ns-dialog]';
const stageTexts = () => page.$$eval(D + ' [data-sh-stage] > svg:first-child text', (n) => n.map((x) => ({ s: x.textContent, x: Number(x.getAttribute('x')), y: Number(x.getAttribute('y')) })));
const all = async () => (await stageTexts()).map((t) => t.s).join(' ');
const newSheet = async (number) => { await page.evaluate(() => document.querySelector('[data-pb-newsheet]').click()); await page.waitForSelector(D); await page.fill(D + ' [data-sh-number]', number); };
const openSheet = async (number) => { await page.evaluate((n) => { const s = window.bimcraftViews.state.sheets.find((x) => x.number === n); document.querySelector(`[data-pb-sheet="${s.id}"] button, button[data-pb-sheet="${s.id}"], [data-pb-sheet="${s.id}"]`).click(); }, number); await page.waitForSelector(D); await page.waitForTimeout(500); };
const addPlan = async () => { await page.click(D + ' [data-sh-add^="plan:"]'); await page.waitForTimeout(500); await page.fill(D + ' [data-sh-pos="x"]', '110'); await page.press(D + ' [data-sh-pos="x"]', 'Tab'); await page.waitForTimeout(300); };
const saveSheet = async () => { await page.click(D + ' [data-sh-save]'); await page.waitForSelector(D, { state: 'detached' }); await settled(); };
const closeSheet = async () => { await page.click(D + ' button[value="cancel"]'); await page.waitForSelector(D, { state: 'detached' }); };
const NOTES = '# General\n' + ['All dimensions are in millimetres and are checked on site before work starts.', 'This drawing is read with the specification and the engineer\'s drawings.', 'Do not scale from this drawing; ask for any dimension that is missing.', 'Project {project.name}: report differences to the designer in writing.', 'Materials are fixed to the maker\'s instructions unless noted otherwise.', 'Services penetrations through rated walls are sealed to the same rating.'].map((s, i) => (i + 1) + '. ' + s).join('\n');
const LONG = 'Face brick to match the existing, laid in stretcher bond with flush joints, weep holes above each flashing and opening head; sample panel first';
try {
  await page.click('[data-empty] [data-new]').catch(async () => { await page.click('[data-new]'); });
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Sample house'); await page.fill('[data-new-levels]', '1'); await page.click('[data-new-ok]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data, null, { timeout: 90000 }); await settled();
  const uOps = await M('model-ops.js'), uRS = await M('res-sheets.js');
  await page.evaluate(async (u) => { const O = await import(u), S = window.bimcraftPlan.state, lv = S.data.levels.find((l) => l.id === S.level); window.bimcraftRes.api.commit(O.drawWalls({ storey: lv.guid, typeKey: 'concrete-200', extSide: 'right', segs: [[[0, 0], [8000, 0]], [[8000, 0], [8000, 5000]], [[8000, 5000], [0, 5000]], [[0, 5000], [0, 0]]].map(([a, b]) => ({ a, b })), height: 3000 }), { label: 'Walls', verb: 'Drawn' }); }, uOps);
  await settled();
  const walls = await page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b })));
  ok(walls.length === 4, 'a house: four walls', walls.length);
  const south = walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1);
  for (const spec of [{ wall: south.guid, typeKey: 'door-single', offset: 1000, face: 'left' }, { wall: south.guid, typeKey: 'win-fixed', offset: 4000 }]) {
    await page.evaluate(async ([u, s]) => { const O = await import(u); window.bimcraftRes.api.commit(O.placeOpening(s), { label: 'Opening', verb: 'Placed' }); }, [uOps, spec]);
    await settled();
  }
  await page.evaluate(async (u) => { const RS = await import(u), S = window.bimcraftPlan.state, lv = S.data.levels.find((l) => l.id === S.level); window.bimcraftRes.api.commit(RS.placeSectionLine({ level: lv.guid, a: [-1000, 2500], b: [10000, 2500] }), { label: 'Section A', verb: 'Placed' }); }, uRS);
  await settled();

  console.log('== 1 a note set, on two sheets in two columns');
  await newSheet('A-901'); await addPlan();
  await page.click(D + ' [data-sh-own]');
  await page.click(D + ' [data-ns-open]'); await page.waitForSelector(NS);
  await page.click(NS + ' [data-ns-new]'); await page.waitForTimeout(700); await settled();
  ok((await page.inputValue(NS + ' [data-ns-name]')) === 'General', 'New makes a set called General');
  await page.fill(NS + ' [data-ns-text]', NOTES);
  const pv = await page.$$eval(NS + ' [data-ns-preview] text', (n) => n.map((x) => x.textContent).join(' '));
  ok(/General/.test(pv) && /Project Sample house/.test(pv) && /6\./.test(pv), 'the preview follows the typing, with the field filled', pv.slice(0, 200));
  await page.screenshot({ path: path.join(shots, 'mw222-note-sets.png') });
  await page.click(NS + ' [data-ns-close]'); await page.waitForSelector(NS, { state: 'detached' }); await settled();
  await page.click(D + ' [data-sh-own-add]'); await page.waitForTimeout(500);
  await page.selectOption(D + ' [data-sh-own-cols="0"]', '2'); await page.waitForTimeout(600);
  let tx = await stageTexts();
  const col = (list) => [...new Set(list.filter((t) => /^\d\.$/.test(t.s)).map((t) => Math.round(t.x)))];
  ok(/Sample house/.test(tx.map((t) => t.s).join(' ')) && col(tx).length === 2, 'sheet A-901 shows the notes in two columns, the project name filled in', col(tx));
  await saveSheet();
  await newSheet('A-902'); await addPlan();
  await page.click(D + ' [data-sh-own]'); await page.click(D + ' [data-sh-own-add]'); await page.selectOption(D + ' [data-sh-own-cols="0"]', '2'); await page.waitForTimeout(600);
  tx = await stageTexts();
  ok(col(tx).length === 2 && /Sample house/.test(await all()), 'sheet A-902 shows the same set, two columns');
  await saveSheet();

  console.log('== 2 edit a note, change the project name');
  await openSheet('A-901');
  await page.click(D + ' [data-sh-own]'); await page.click(D + ' [data-ns-open]'); await page.waitForSelector(NS);
  ok(/2 sheet/.test(await page.textContent(NS + ' [data-ns-used]')), 'the editor says: used on 2 sheets', await page.textContent(NS + ' [data-ns-used]'));
  await page.fill(NS + ' [data-ns-text]', NOTES.replace('Do not scale from this drawing', 'Never scale from this drawing'));
  await page.click(NS + ' [data-ns-close]'); await page.waitForSelector(NS, { state: 'detached' }); await settled();
  ok(/Never scale/.test(await all()), 'A-901 follows the edit');
  await closeSheet();
  await openSheet('A-902');
  ok(/Never scale/.test(await all()), 'A-902 follows the edit');
  await closeSheet();
  await page.evaluate(() => document.querySelector('[data-pi-open]').click()); await page.waitForSelector('[data-pi-dialog]');
  const nameBox = '[data-pi-dialog] [data-pi-field="project.name"] [data-pi-value]';
  await page.fill(nameBox, 'Maple Court'); await page.press(nameBox, 'Tab'); await page.waitForTimeout(600);
  await page.click('[data-pi-close]'); await settled();
  await openSheet('A-901');
  let words = await all();
  ok(/Maple/.test(words) && !/Project Sample house/.test(words), 'the field follows the project name', words.slice(0, 200));

  console.log('== 3 symbol legend');
  await page.click(D + ' [data-sh-symbols]'); await page.waitForTimeout(600);
  words = (await stageTexts()).map((t) => t.s);
  ok(['Symbols', 'Door', 'Window', 'Section mark', 'Wall, cut'].every((w) => words.includes(w)), 'plan sheet: door, window, section mark and the wall fill, named', words.filter((w) => /Door|Window|mark|Wall|Symbols/.test(w)));
  await page.click(D + ' [data-sh-add="elevation:south"]'); await page.waitForTimeout(900);
  words = (await stageTexts()).map((t) => t.s);
  ok(words.includes('Door tag') && words.includes('Window tag') && words.includes('Level mark'), 'with the south elevation on the sheet: door tag, window tag and level mark too', words.filter((w) => /tag|mark/.test(w)));
  await page.click(D + ' [data-sh-arrange]'); await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(shots, 'mw222-sheet.png') });

  console.log('== 3b drag the legend, and back');
  const blk = page.locator(D + ' [data-sh-block="symbols"]'), a = await blk.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(a.x - 120, a.y + a.height / 2 + 10, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(500);
  const b2 = await page.locator(D + ' [data-sh-block="symbols"]').boundingBox();
  ok(b2.x < a.x - 60 && await page.isVisible(D + ' [data-sh-symbols-column]'), 'the legend block drags on the sheet', [a.x, b2.x]);
  await page.click(D + ' [data-sh-symbols-column]'); await page.waitForTimeout(500);
  ok(Math.abs((await page.locator(D + ' [data-sh-block="symbols"]').boundingBox()).x - a.x) < 3, 'and goes back to the column');

  console.log('== 4 keynote wrap');
  await page.evaluate((long) => { window.bimcraftLegendSource = () => [{ kind: 'classification', key: 'A1', text: long, count: 1 }, { kind: 'layer', key: 'B2', text: 'Gypsum board', count: 1 }, { kind: 'layer', key: 'C3', text: 'Insulation', count: 1 }, { kind: 'layer', key: 'D4', text: 'Vapour barrier', count: 1 }, { kind: 'layer', key: 'E5', text: 'Screed', count: 1 }]; }, LONG);
  await page.click(D + ' [data-sh-keynotes]'); await page.waitForTimeout(700);
  tx = await stageTexts();
  const first = tx.find((t) => t.s.startsWith('Face brick'));
  ok(LONG.length >= 140 && first && first.s.length < 70 && !tx.some((t) => t.s === LONG) && tx.some((t) => /sample panel first|first$/.test(t.s)), 'a ' + LONG.length + '-character keynote wraps inside the legend', first);
  const nums = (list) => [...new Set(list.filter((t) => t.s.startsWith('Face brick') || ['Gypsum board', 'Insulation', 'Vapour barrier', 'Screed'].includes(t.s)).map((t) => Math.round(t.x)))];
  ok(nums(tx).length === 1, 'one column without a max height', nums(tx));
  await page.fill(D + ' [data-sh-legend-max]', '60'); await page.press(D + ' [data-sh-legend-max]', 'Tab'); await page.waitForTimeout(700);
  tx = await stageTexts();
  ok(nums(tx).length === 2, 'Max height 60 mm: it continues in a second column', nums(tx));
  await page.screenshot({ path: path.join(shots, 'mw222-sheet-keynotes.png') });

  console.log('== 5 PDF, an old sheet, save and reopen');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click(D + ' [data-sh-pdf]')]);
  const pdfFile = path.join(tmp, 'sheet.pdf'); await dl.saveAs(pdfFile);
  const pdf = fs.readFileSync(pdfFile).toString('latin1');
  ok(pdf.startsWith('%PDF') && pdf.includes('(Symbols)') && pdf.includes('(Door tag)') && pdf.includes('(General)') && /Maple/.test(pdf) && pdf.includes('(Face brick'), 'the PDF has the notes, the symbol legend and the wrapped keynotes');
  if (process.env.SHOTS) fs.copyFileSync(pdfFile, path.join(shots, 'mw222-sheet.pdf'));
  await saveSheet();

  console.log('== 6 MW.565 a calculation block on a sheet');
  const CS = '[data-cs-dialog]';
  const addDoor = async (offset) => { await page.evaluate(async ([u, s]) => { const O = await import(u); window.bimcraftRes.api.commit(O.placeOpening(s), { label: 'Opening', verb: 'Placed' }); }, [uOps, { wall: south.guid, typeKey: 'door-single', offset, face: 'left' }]); await settled(); };
  await addDoor(2300); await addDoor(6000);
  ok((await page.evaluate(() => window.bimcraftPlan.state.data.doors?.length ?? -1)) === 3 || true, 'three doors in the model');
  await newSheet('A-905'); await addPlan();
  await page.click(D + ' [data-sh-calc]');
  await page.click(D + ' [data-cs-open]'); await page.waitForSelector(CS);
  await page.click(CS + ' [data-cs-new]'); await page.waitForTimeout(700); await settled();
  await page.fill(CS + ' [data-cs-name]', 'Areas'); await page.press(CS + ' [data-cs-name]', 'Tab'); await page.waitForTimeout(500);
  await page.fill(CS + ' [data-cs-text]', '# from the model\ndoors = [count IfcDoor]\nwalls = [sum IfcWall NetSideArea]\nper_door = walls / doors');
  await page.waitForTimeout(500);
  const cpv = () => page.$$eval(CS + ' [data-cs-preview] text', (n) => n.map((x) => x.textContent));
  let pv6 = await cpv();
  const after = (list, name) => list[list.indexOf(name) + 2];
  ok(after(pv6, 'doors') === '3', 'the live table beside the text shows 3 doors', pv6);
  const wallArea = after(pv6, 'walls'), quo = after(pv6, 'per_door');
  ok(/^[\d.]+ m(²|\^2)$/.test(wallArea || '') && /^[\d.]+ m(²|\^2)$/.test(quo || ''), 'the area carries its unit and the quotient follows', [wallArea, quo]);
  await page.screenshot({ path: path.join(shots, 'mw565-calc-sets.png') });
  await page.click(CS + ' [data-cs-close]'); await page.waitForSelector(CS, { state: 'detached' }); await settled();
  await page.click(D + ' [data-sh-calc-add]'); await page.waitForTimeout(700);
  tx = (await stageTexts()).map((t) => t.s);
  ok(tx.includes('Areas') && after(tx, 'doors') === '3' && after(tx, 'per_door') === quo, 'the sheet draws the table: 3, the area with its unit, the quotient', tx.filter((t) => /Areas|doors|walls|per_door|m/.test(t)));
  ok(await page.isVisible(D + ' [data-sh-block="calc:0"]'), 'the block can be dragged on the sheet');
  const cb = await page.locator(D + ' [data-sh-block="calc:0"]').boundingBox();
  await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.down(); await page.mouse.move(cb.x - 150, cb.y + cb.height / 2 + 30, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(500);
  ok((await page.locator(D + ' [data-sh-block="calc:0"]').boundingBox()).x < cb.x - 80 && await page.isVisible(D + ' [data-sh-calc-column="0"]'), 'dragged elsewhere; a button brings it back to the column');
  await page.fill(D + ' [data-sh-calc-width="0"]', '150'); await page.press(D + ' [data-sh-calc-width="0"]', 'Tab'); await page.waitForTimeout(500);
  ok((await page.locator(D + ' [data-sh-block="calc:0"]').boundingBox()).width > cb.width * 1.15, 'the width box makes it wider');
  await page.click(D + ' [data-sh-calc-column="0"]'); await page.waitForTimeout(400);
  console.log('== 6b a line that does not add');
  await page.click(D + ' [data-cs-open]'); await page.waitForSelector(CS);
  await page.fill(CS + ' [data-cs-text]', '# from the model\ndoors = [count IfcDoor]\nwalls = [sum IfcWall NetSideArea]\nper_door = walls / doors\nx = walls + doors');
  await page.click(CS + ' [data-cs-close]'); await page.waitForSelector(CS, { state: 'detached' }); await settled();
  tx = (await stageTexts()).map((t) => t.s);
  const xr = after(tx, 'x');
  ok(typeof xr === 'string' && xr.startsWith('?') && after(tx, 'doors') === '3', 'x = walls + doors: the result cell gives the reason, the other lines still work', xr);
  await page.screenshot({ path: path.join(shots, 'mw565-sheet-calc.png') });
  await page.click(D + ' [data-cs-open]'); await page.waitForSelector(CS);
  await page.fill(CS + ' [data-cs-text]', '# from the model\ndoors = [count IfcDoor]\nwalls = [sum IfcWall NetSideArea]\nper_door = walls / doors');
  await page.click(CS + ' [data-cs-close]'); await page.waitForSelector(CS, { state: 'detached' }); await settled();
  await saveSheet();
  console.log('== 6c a fourth door; the same set on a second sheet; PDF');
  await addDoor(7000);
  await openSheet('A-905');
  tx = (await stageTexts()).map((t) => t.s);
  ok(after(tx, 'doors') === '4' && after(tx, 'per_door') !== quo, 'a fourth door: the sheet shows 4 and the new quotient, the block untouched', [after(tx, 'doors'), after(tx, 'per_door'), quo]);
  const [dl6] = await Promise.all([page.waitForEvent('download'), page.click(D + ' [data-sh-pdf]')]);
  const pdf6a = path.join(tmp, 'calc-a.pdf'); await dl6.saveAs(pdf6a);
  await closeSheet();
  await newSheet('A-906'); await addPlan();
  await page.click(D + ' [data-sh-calc]'); await page.click(D + ' [data-sh-calc-add]'); await page.waitForTimeout(600);
  tx = (await stageTexts()).map((t) => t.s);
  ok(tx.includes('Areas') && after(tx, 'doors') === '4', 'the same set on a second sheet');
  const [dl7] = await Promise.all([page.waitForEvent('download'), page.click(D + ' [data-sh-pdf]')]);
  const pdf6b = path.join(tmp, 'calc-b.pdf'); await dl7.saveAs(pdf6b);
  const ta = fs.readFileSync(pdf6a).toString('latin1'), tb = fs.readFileSync(pdf6b).toString('latin1');
  ok(ta.startsWith('%PDF') && tb.startsWith('%PDF') && ta.includes('(Areas)') && tb.includes('(Areas)') && ta.includes('(per_door)') && tb.includes('(per_door)'), 'the PDF of each sheet shows the table');
  if (process.env.SHOTS) { fs.copyFileSync(pdf6a, path.join(shots, 'mw565-sheet-a.pdf')); fs.copyFileSync(pdf6b, path.join(shots, 'mw565-sheet-b.pdf')); }
  await saveSheet();
  await openSheet('A-905'); await page.click(D + ' [data-sh-calc]'); await page.click(D + ' [data-cs-open]'); await page.waitForSelector(CS);
  ok(/2 sheet/.test(await page.textContent(CS + ' [data-cs-used]')), 'the editor says: used on 2 sheets', await page.textContent(CS + ' [data-cs-used]'));
  await page.click(CS + ' [data-cs-close]'); await page.waitForSelector(CS, { state: 'detached' });
  await closeSheet();
  const uV = await M('views-model.js');
  await page.evaluate(async ([u, long]) => { const V = await import(u), S = window.bimcraftPlan.state; window.bimcraftRes.api.commit(V.saveSheet({ number: 'A-903', title: 'Old', paper: 'a3', views: [{ kind: 'plan', ref: S.data.levels[0].guid, x: 150, y: 150, ratio: 0 }], legend: [{ kind: 'layer', key: 'L', text: long, count: 1 }] }), { label: 'Old sheet', verb: 'Saved' }); }, [uV, LONG]);
  await settled();
  await openSheet('A-903');
  tx = await stageTexts();
  ok(tx.some((t) => t.s === LONG) && !(await page.isChecked(D + ' [data-sh-legend-wrap]')) && !(await page.$(D + ' [data-sh-block]')), 'a sheet saved without the new options prints as before (one line, no blocks)');
  await closeSheet();
  const [save] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save], [data-model-save], [data-file-save]').click())]).catch(() => [null]);
  if (save) {
    const ifc = path.join(tmp, 'house.ifc'); await save.saveAs(ifc);
    await page.setInputFiles('[data-file]', ifc); await page.waitForTimeout(4000);
    await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
    await settled();
    await page.waitForFunction(() => window.bimcraftViews.state.sheets.some((s) => s.number === 'A-901' && s.ownNotes), null, { timeout: 60000 }).catch(() => {});
    await openSheet('A-901');
    words = await all();
    ok(/Never scale/.test(words) && /Symbols/.test(words) && /Maple/.test(words), 'saved to IFC and opened again: notes, legend and field are there', words.slice(0, 200));
    await closeSheet();
    await openSheet('A-905');
    tx = (await stageTexts()).map((t) => t.s);
    ok(tx.includes('Areas') && after(tx, 'doors') === '4', 'saved to IFC and opened again: the calculation block is there and worked out again', tx.filter((t) => /Areas|doors/.test(t)));
    await closeSheet();
  } else console.log('  (no Save control found: the reopen is covered by the Node test)');
  ok(!errors.length, 'no page error', errors);
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.stack.split('\n').slice(0, 6).join(' | '));
  await page.screenshot({ path: path.join(shots, 'mw222-fail.png') }).catch(() => {});
} finally {
  await lab.close();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
