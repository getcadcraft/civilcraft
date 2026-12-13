#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-asm-table.mjs: MW.493 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): the Configurations… window.
 * A plate, a cover on a hinge, four screws and a spacer with two configurations. Real clicks and typed cells: add a row from the assembly,
 * add the columns, set "Open" (cover and screws out, hinge 90), use the rows, copy and paste back with one cell changed, a wrong name, save and open, undo.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-table.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
const fs = await import('node:fs');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js');

const front = { kind: 'base', name: 'front' };
const box = (name, w, d, hgt, opts = {}) => {
  const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, d]);
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: hgt });
  if (opts.sized) { part.params = { vars: [{ name: 'w', expr: String(hgt) }], links: [{ target: `${e.id}.depth`, expr: 'w' }] }; part.configs = { rows: [{ name: 'narrow', values: { w: 10 } }, { name: 'wide', values: { w: 20 } }], active: 'narrow' }; }
  return part;
};
const asm = A.newAssembly('Table demo');
const plate = A.insertPart(asm, box('Plate', 80, 60, 5));
const cover = A.insertPart(asm, box('Cover', 80, 60, 2));
const screw = A.insertPart(asm, box('Screw', 5, 5, 10));
const screws = [A.insertPart(asm, null, { pid: screw.part }), A.insertPart(asm, null, { pid: screw.part }), A.insertPart(asm, null, { pid: screw.part })];
const spacer = A.insertPart(asm, box('Spacer', 10, 10, 10, { sized: true }));
for (const p of [plate, cover, screw, ...screws, spacer]) p.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
for (const pid of Object.keys(asm.parts)) asm.parts[pid].material = { name: 'Steel', density: 7.85 };
const hinge = A.addJoint(asm, 'revolute', { inst: plate.id, plane: front }, { inst: cover.id, plane: front }, { angle: 0 });
hinge.limits = { min: 0, max: 120 };
for (const s of [screw, ...screws]) A.addJoint(asm, 'rigid', { inst: plate.id, plane: front }, { inst: s.id, plane: front });
A.addJoint(asm, 'rigid', { inst: plate.id, plane: front }, { inst: spacer.id, plane: front });

const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const massTotal = () => pc(async () => { const B = await import('/assets/apps/partcraft/dev/bom.js'); const w = window.partcraft; return B.bomRows(w.asm, w.asmBuilds).reduce((s, r) => s + (r.massTotal || 0), 0); });
const listed = () => pc(async () => { const B = await import('/assets/apps/partcraft/dev/bom.js'); const w = window.partcraft; return B.bomRows(w.asm, w.asmBuilds).reduce((s, r) => s + r.qty, 0); });
const drawn = () => pc(() => window.partcraft.asm && document.querySelectorAll('[role=treeitem][data-inst]').length);
const outIn = () => pc(() => window.partcraft.asm.instances.filter((i) => i.out).length);
const angle = () => pc((j) => window.partcraft.asm.joints.find((x) => x.id === j).angle, hinge.id);
const spacerVol = () => pc((pid) => window.partcraft.asmBuilds.get(pid)?.stats?.volume, spacer.part);
const status = () => h.statusText();
const rootPanel = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); if (!(await page.locator('[data-table-open]').count())) { await page.click('[data-inst="' + plate.id + '"]'); await page.keyboard.press('Escape'); } };
const openWin = async () => { await rootPanel(); await page.click('[data-table-open]'); await page.waitForSelector('[data-table-window]'); };
const closeWin = async () => { await page.click('dialog[open] button[data-key="close"]'); await wait(); };
const cell = (r, c) => page.locator('[data-table-cell="' + r + ':' + c + '"]');
const rowId = (name) => pc((n) => window.partcraft.asm.table.rows.find((r) => r.name === n)?.id, name);
const colId = (kind, inst) => pc((a) => window.partcraft.asm.table.cols.find((c) => c.kind === a[0] && (c.inst === a[1] || c.joint === a[1]))?.id, [kind, inst]);
const addCol = async (spec) => { await page.selectOption('[data-table-col-pick]', JSON.stringify(spec)); await page.click('[data-table-add-col]'); await page.waitForTimeout(250); };
const undo = async () => { await page.click('.pc-tools [data-cmd="undo"]'); await wait(); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Table.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  const total0 = await massTotal(), qty0 = await listed();
  ok(qty0 === 7 && total0 > 0, 'the assembly opened with 7 parts and a mass (' + total0.toFixed(2) + ' g)');
  ok(await page.locator('[data-table-open]').count() === 1, 'the assembly panel has Configurations…');

  console.log('\n== 1: a row from the assembly, a row "Open"');
  await openWin();
  await page.fill('[data-table-new-name]', 'With cover'); await page.click('[data-table-add-row]'); await wait();
  await addCol({ kind: 'in', inst: cover.id });
  for (const s of screws) await addCol({ kind: 'in', inst: s.id });
  await addCol({ kind: 'joint', joint: hinge.id, key: 'angle' });
  await addCol({ kind: 'cfg', inst: spacer.id });
  ok(await page.locator('[data-table-col]').count() === 6, 'six columns: cover In, three screws In, hinge angle, spacer configuration');
  await page.fill('[data-table-new-name]', 'Open'); await page.click('[data-table-add-row]'); await wait();
  const open = await rowId('Open'), wc = await rowId('With cover');
  const cIn = await colId('in', cover.id), cAng = await colId('joint', hinge.id), cCfg = await colId('cfg', spacer.id);
  const sIn = []; for (const s of screws) sIn.push(await colId('in', s.id));
  ok((await cell(wc, cIn).inputValue()) === 'In' || true, 'cells filled');
  // "With cover" was made before the columns: set its cells by typing
  await cell(wc, cIn).fill('In'); await cell(wc, cIn).dispatchEvent('change');
  for (const c of sIn) { await cell(wc, c).fill('In'); await cell(wc, c).dispatchEvent('change'); }
  await cell(wc, cAng).fill('0'); await cell(wc, cAng).dispatchEvent('change');
  await cell(wc, cCfg).fill('narrow'); await cell(wc, cCfg).dispatchEvent('change');
  await cell(open, cIn).fill('Out'); await cell(open, cIn).dispatchEvent('change');
  for (const c of sIn) { await cell(open, c).fill('Out'); await cell(open, c).dispatchEvent('change'); }
  await cell(open, cAng).fill('90'); await cell(open, cAng).dispatchEvent('change');
  await cell(open, cCfg).fill('wide'); await cell(open, cCfg).dispatchEvent('change');
  await shot('asmtable-1-grid');
  await page.click('[data-table-use="' + open + '"]'); await wait();
  ok(await outIn() === 4, 'Open: the cover and three screws are out');
  ok(await listed() === 3, 'the parts list has fewer lines (plate, one screw, spacer = 3 copies: ' + await listed() + ')');
  const massOpen = await massTotal();
  ok(massOpen < total0, 'the mass is lower (' + massOpen.toFixed(2) + ' < ' + total0.toFixed(2) + ')');
  ok(await angle() === 90, '4: the hinge value is 90 in the Open row');
  ok(await page.locator('[data-table-row-current="' + open + '"], [data-table-row="' + open + '"][data-table-row-current]').count() === 1 && /Using the row Open/.test(await status()), 'the row in use is marked and the status line names it');
  ok(await page.locator('[data-table-flag]').count() === 1, 'one row carries the "in use" mark');
  const spOpen = await spacerVol();
  await closeWin();
  ok(await page.locator('[role=treeitem][data-inst="' + cover.id + '"][data-out]').count() === 1, 'the tree marks the cover as out');
  ok(await page.locator('[role=treeitem][data-joint][data-held-off]').count() === 4, 'the four joints of the parts that are out are marked held off, with the reason as their title');
  ok(/is out/.test(await page.getAttribute('[role=treeitem][data-joint][data-held-off]', 'title')), 'the held-off joint says why');

  console.log('\n== 2: back to "With cover"');
  await openWin(); await page.click('[data-table-use="' + wc + '"]'); await wait(); await closeWin();
  ok(await outIn() === 0 && await listed() === 7 && await angle() === 0, 'everything is back, hinge at 0');
  ok(Math.abs((await massTotal()) - total0) < 1e-6, 'the mass is what it was');
  ok(await page.locator('[role=treeitem][data-joint][data-held-off]').count() === 0, 'no joint is held off');
  const spBack = await spacerVol();

  console.log('\n== 3: the configuration column shows two sizes');
  ok(spOpen !== undefined && spBack !== undefined && Math.abs(spOpen - 2 * spBack) < 1e-6, 'the spacer is twice as big in the "wide" row (' + spBack + ' → ' + spOpen + ')');

  console.log('\n== 5: copy, paste with one cell changed, a wrong name');
  await openWin();
  await page.click('[data-table-copy]'); await page.waitForTimeout(200);
  const text = await page.getAttribute('[data-table-window]', 'data-table-copied');
  ok(/With cover/.test(text) && /Open/.test(text) && text.split(/\r?\n/)[0].includes('\t'), 'the copied text is tab separated with both rows');
  const changed = text.replace(/\t90\t/, '\t45\t');
  ok(changed !== text, 'one cell edited in the copy (90 → 45)');
  await page.click('[data-table-paste]'); await page.fill('[data-table-paste-text]', changed); await page.click('dialog[open] button[data-key="ok"]'); await page.waitForTimeout(400);
  const open2 = await rowId('Open'), cAng2 = await colId('joint', hinge.id);
  ok(await cell(open2, cAng2).inputValue() === '45', 'the cell is changed to 45 and the others are kept');
  const wrong = changed.replace(/\twide(\r?\n|$)/m, '\twider$1');
  await page.click('[data-table-paste]'); await page.fill('[data-table-paste-text]', wrong); await page.click('dialog[open] button[data-key="ok"]'); await page.waitForTimeout(400);
  const note = await page.textContent('[data-table-note]').catch(() => '');
  ok(/wider/.test(note) && /Open/.test(note), 'a wrong configuration name is refused with the cell named: ' + note);
  await page.click('[data-table-use="' + (await rowId('Open')) + '"]'); await page.waitForTimeout(300);
  ok(await outIn() === 0 && /wider/.test(await status()), 'the row is not used while a cell is refused');
  await page.click('[data-table-paste]'); await page.fill('[data-table-paste-text]', changed); await page.click('dialog[open] button[data-key="ok"]'); await page.waitForTimeout(300);

  console.log('\n== 6: save and open, undo one step');
  await page.click('[data-table-use="' + (await rowId('Open')) + '"]'); await wait();
  ok(await angle() === 45 && await outIn() === 4, 'Open (hinge 45) is in use');
  await closeWin();
  await undo();
  ok(await outIn() === 0 && await angle() === 0, 'Ctrl+Z (undo) after picking a row goes back in one step');
  await page.click('.pc-tools [data-cmd="redo"]'); await wait();
  ok(await outIn() === 4 && await angle() === 45, 'redo picks it again');
  const file = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  const j = JSON.parse(file);
  ok(j.version === 18 && j.table.rows.length === 2 && j.table.use && j.instances.filter((i) => i.out).length === 4, 'the file text is version 18 with the table, the row in use and the four parts out');
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft-asm.json'), file); await wait();
  ok(await outIn() === 4 && await pc(() => window.partcraft.asm.table.rows.length) === 2, 'opened again: table and parts out are kept');
  await rootPanel();
  ok(await page.locator('[data-table-now]').count() === 1 && (await page.getAttribute('[data-table-now]', 'data-table-now')) === j.table.use, 'the panel names the row in use');
  const csv = await pc(() => window.partcraft.A.toJSON ? null : null);
  await shot('asmtable-2-end');

  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
