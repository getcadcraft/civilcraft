#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw373.mjs — 0.14 MW.373 on https://getcadcraft.com/lab/partcraft: the parts list marks (a sub-assembly as one item, a part left out),
 * the folding tree tied to the view, a save and reload, and the drawing's parts list and balloon keys.
 *   node tools/partcraft-test/browser-mw373.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const U = pathToFileURL(DEV).href;   // Windows Node takes file: URLs only
const I = await import(U + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(U + '/assembly.js'), P = await import(U + '/part.js'), S = await import(U + '/sketch.js'), V = await import(U + '/vec.js'), SUB = await import(U + '/asm-sub.js');
const box = (name, w = 10) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, w]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 5 }); return part; };
const steel = { name: 'Steel', density: 7.85 };
const inner = A.newAssembly('Gearbox');
for (const n of ['Case', 'Shaft', 'Gear']) { const i = A.insertPart(inner, box(n)); i.name = n; inner.parts[i.part].name = n; inner.parts[i.part].material = steel; }
const asm = A.newAssembly('Machine');
const mk = (n, k, w) => { const i = A.insertPart(asm, box(n, w)); i.name = n; i.place = V.translation([40 * k, 0, 0]); asm.parts[i.part].name = n; asm.parts[i.part].material = steel; return i; };
mk('Base', 0, 20); mk('Lid', 1, 20);
const sc = mk('Screw', 2, 4);
for (let k = 0; k < 3; k++) asm.instances.push({ ...sc, id: 'i' + (50 + k), name: 'Screw ' + (k + 2), place: V.translation([40 * 2 + 8 * (k + 1), 0, 0]) });
const src = A.readAssembly(A.toJSON(inner));
SUB.insertSub(asm, src, { at: V.translation([0, 60, 0]) }); SUB.insertSub(asm, src, { at: V.translation([0, 120, 0]) });
const p_dbg = false;
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const rowsText = () => page.$$eval('[data-bom] [data-bom-row]', (r) => r.map((x) => x.querySelectorAll('td')[3].textContent.trim() + '×' + x.querySelectorAll('td')[1].textContent.trim()).join('|'));
const view = (v) => page.selectOption('[data-bom-view] select, select[data-bom-view]', v);
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Machine.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  ok((await rowsText()).includes('Shaft×2'), 'opened: inner parts listed: ' + await rowsText());
  // 1. mark the sub-assembly (the tree's right-click menu)
  await page.click('.pc-tree [data-sub]', { button: 'right' });
  await page.waitForTimeout(300);
  await shot('mw373-1-menu');
  await page.getByText('List as one item', { exact: true }).first().click(); await wait();
  ok(await rowsText() === 'Base×1|Lid×1|Screw×4|Gearbox×2', '1. Parts only: Gearbox is one row, quantity 2: ' + await rowsText());
  await page.keyboard.press('Escape');
  for (const v of ['top', 'indented']) {
    await view(v); await page.waitForTimeout(300);
    const t = await page.$$eval('[data-bom] [data-bom-kind]', (r) => r.map((x) => x.querySelectorAll('td')[3].textContent.trim() + '×' + x.querySelectorAll('td')[1].textContent.trim()).join('|'));
    ok(t === 'Base×1|Lid×1|Screw×4|Gearbox×2', '1. ' + v + ': ' + t);
  }
  const csv = await pc(async () => { const B = await import('/assets/apps/partcraft/dev/bom.js'); const w = window.partcraft; return B.bomCsv(B.bomRows(w.asm, w.asmBuilds)); });
  ok(/Gearbox/.test(csv) && !/Shaft/.test(csv) && /,2,/.test(csv.split('\r\n').find((l) => l.includes('Gearbox'))), '1. CSV: one Gearbox line, quantity 2');
  await shot('mw373-1-one');
  await view('parts'); await page.waitForTimeout(200);
  // 2. leave out the Lid (from the list itself)
  const before = await pc(async () => { const B = await import('/assets/apps/partcraft/dev/bom.js'); const w = window.partcraft; return B.bomRows(w.asm, w.asmBuilds).reduce((s, r) => s + r.massTotal, 0); });
  await page.click('[data-bom-row] [data-bom-out]:near(:text("Lid"))').catch(async () => { await page.locator('[data-bom-row]', { hasText: 'Lid' }).locator('[data-bom-out]').click(); });
  await wait();
  ok((await rowsText()) === 'Base×1|Screw×4|Gearbox×2', '2. Lid left out: ' + await rowsText());
  const after = await pc(async () => { const B = await import('/assets/apps/partcraft/dev/bom.js'); const w = window.partcraft; return B.bomRows(w.asm, w.asmBuilds).reduce((s, r) => s + r.massTotal, 0); });
  ok(after < before, '2. its mass left the total: ' + before.toFixed(2) + ' → ' + after.toFixed(2));
  ok(/1 left out/.test(await page.textContent('[data-bom-left-out]')), '2. "1 left out" shows: ' + await page.textContent('[data-bom-left-out]'));
  await page.click('[data-bom-show-left]'); await page.waitForTimeout(300);
  ok(await page.locator('[data-bom-left-row]').count() === 1 && /Lid/.test(await page.textContent('[data-bom-left-row]')), '2. the switch lists it greyed');
  await shot('mw373-2-left');
  // 3. save and reload: the marks are kept
  const saved = await pc(() => window.partcraft.asmJson ? window.partcraft.asmJson() : null);
  const json = saved || await pc(async () => { const A = await import('/assets/apps/partcraft/dev/assembly.js'); return A.toJSON(window.partcraft.asm); });
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Machine.partcraft-asm.json'), json);
  await wait();
  ok((await rowsText()) === 'Base×1|Screw×4|Gearbox×2', '3. reopened: both marks kept: ' + await rowsText());
  const bal = await pc(async () => { const S = await import('/assets/apps/partcraft/dev/asm-sheet.js'); const w = window.partcraft; const B = await import('/assets/apps/partcraft/dev/bom.js'); const L = B.listing(w.asm); const sh = w.asm.instances.find((i) => i.sub); return { key: B.rowKeyOf(w.asm, sh, L), rows: B.bomRows(w.asm, w.asmBuilds).map((r) => r.pid) }; });
  ok(bal.rows.includes(bal.key) && /^s_/.test(bal.key), '3. a balloon on an inner part takes the sub-assembly line: ' + bal.key);
  // 4. tree view: fold, pick row → part lights; pick part → row lights
  if (await page.getByText('Not now', { exact: true }).isVisible().catch(() => false)) await page.getByText('Not now', { exact: true }).click();
  await view('tree'); await page.waitForTimeout(400);
  if (p_dbg) console.log('TREEDBG', await page.evaluate(() => document.querySelector('[data-bom]')?.outerHTML.slice(0, 600) + ' / ' + document.querySelector('select[data-bom-view]')?.value));
  ok(await page.locator('[data-bom-tree-view]').count() === 1, '4. the tree view shows');
  await shot('mw373-4-tree');
  await page.click('[data-bom-row-x], [data-bom-kind="part"][data-bom-row]');   // a part row
  await page.waitForTimeout(400);
  const picked = await pc(() => window.partcraft.asm && document.querySelector('.pc-tree [aria-selected="true"]')?.textContent || '');
  ok(/./.test(picked), '4. a click on a row picked its part in the tree/view: ' + picked);
  const lit = await page.$$eval('[data-bom-tree-view] [aria-current="true"]', (n) => n.map((x) => x.textContent).join('|'));
  ok(lit.length > 0, '4. its row is lit: ' + lit);
  // 4b. a sub-assembly not marked: its parts are rows under it, which fold
  await page.click('.pc-tree [data-sub]', { button: 'right' }); await page.waitForTimeout(300);
  await page.getByText('List as one item', { exact: true }).first().click(); await wait();   // the mark off again (both copies)
  await page.keyboard.press('Escape');
  await view('tree'); await page.waitForTimeout(400);
  const kinds = () => page.$$eval('[data-bom-tree-view] [data-bom-row]', (r) => r.map((x) => x.textContent.replace(/\s+/g, ' ').trim().split('×')[0].trim()).join('|'));
  ok((await kinds()) === 'Base|Screw|Gearbox|Case|Shaft|Gear', '4. tree: the sub-assembly has its 3 parts under it: ' + await kinds());
  await shot('mw373-4b-open');
  await page.click('[data-bom-fold]'); await page.waitForTimeout(300);
  ok((await kinds()) === 'Base|Screw|Gearbox', '4. fold hides the 3 parts: ' + await kinds());
  await page.click('[data-bom-fold]'); await page.waitForTimeout(300);
  ok((await kinds()) === 'Base|Screw|Gearbox|Case|Shaft|Gear', '4. unfold shows them again');
  // a pick in the view: a click on the Base on the stage lights its row
  await page.click('.pc-tree [data-inst]:has-text("Screw")'); await page.waitForTimeout(100);
  await page.keyboard.press('Escape'); await page.mouse.click(1500, 20); await wait();
  const box = await page.locator('canvas').first().boundingBox();
  await page.mouse.click(577, 292); await page.waitForTimeout(500);
  const selNow = await pc(() => JSON.stringify(window.partcraft.state?.asmSel ?? null));
  const litNow = async () => page.$$eval('[data-bom-tree-view] [aria-current="true"]', (n) => n.map((x) => x.textContent.replace(/\s+/g, ' ').trim().split('×')[0].trim()).join('|'));
  const pickedName = await page.$eval('.pc-tree [data-inst][aria-selected="true"] .pc-node-name', (n) => n.textContent.replace(/^Gearbox<\d> \/ /, '')).catch(() => '');
  ok(pickedName !== '' && (await litNow()) === pickedName, '4. pick a part in the view (canvas click): its row lights: picked "' + pickedName + '", lit "' + await litNow() + '"');
  await shot('mw373-4c-pick');
  // pick a part inside the sub-assembly, then fold the sub-assembly: the sub-assembly's row lights
  await page.click('.pc-tree [data-inst]:has-text("Shaft")'); await page.waitForTimeout(400);
  ok((await litNow()) === 'Shaft', '4. a part in the sub-assembly: its row lights: ' + await litNow());
  await page.click('[data-bom-fold]'); await page.waitForTimeout(300);
  ok((await litNow()) === 'Gearbox', '4. folded away: the sub-assembly row lights: ' + await litNow());
  // 5. drag in the tree: a screw into the gearbox, Undo, out again, and a linked sub-assembly refuses
  await page.click('[data-bom-fold]'); await page.waitForTimeout(300);
  const lines = () => page.$$eval('[data-bom-tree-view] [data-bom-row]', (r) => r.map((x) => x.querySelector('.pc-node-name').textContent.trim() + x.querySelector('.pc-node-flag').textContent.split('·')[0].replace(/\s+/g, '')).join('|'));
  const row = (name) => page.locator('[data-bom-tree-view] li', { has: page.locator('.pc-node-name', { hasText: new RegExp('^' + name + '$') }) }).first();
  const start = await lines();
  await row('Screw').locator('.pc-node').dragTo(row('Gearbox')); await wait();
  const moved = await lines();
  ok(/Screw×3/.test(moved) && /Gearbox×1\|.*Screw×1/.test(moved), '5. drag a screw onto the sub-assembly: it moves under it, counts change: ' + moved);
  const where = await pc(() => window.partcraft.asm.instances.filter((i) => i.sub && /Screw/.test(i.name)).map((i) => i.name + ' @' + i.place[12]).join());
  ok(/\/ Screw/.test(where), '5. the file has it in the sub-assembly, same place: ' + where);
  await shot('mw373-5-moved');
  await page.mouse.click(1500, 20); await page.keyboard.press('Control+z'); await wait();
  ok((await lines()) === start, '5. one Undo puts it back: ' + await lines());
  await row('Screw').locator('.pc-node').dragTo(row('Gearbox')); await wait();
  await page.locator('[data-bom-tree-view] li', { hasText: /Screw.*×\s*1/ }).locator('.pc-node').dragTo(page.locator('[data-bom-top]')); await wait();
  ok((await lines()) === start, '5. drag it to the top line: out again: ' + await lines());
  await pc(() => { for (const g of window.partcraft.asm.subs) Object.assign(g.source, { linked: true, file: 'Gearbox.partcraft-asm.json' }); });
  await page.click('[data-bom-fold]'); await page.waitForTimeout(200); await page.click('[data-bom-fold]'); await page.waitForTimeout(300);
  ok(await page.locator('[data-bom-tree-view] [data-bom-lock]').count() === 1, '5. a linked sub-assembly shows a lock');
  await row('Screw').locator('.pc-node').dragTo(row('Gearbox')); await wait();
  const said = await page.getByText(/comes from a linked file/).first().textContent().catch(() => '');
  ok((await lines()) === start && /linked file/.test(said), '5. drop on a linked sub-assembly: refused with the reason: ' + said);
  await shot('mw373-5-linked');
  ok(h.problems.length === 0, 'no console errors ' + JSON.stringify(h.problems.slice(0, 3)));
} catch (e) { ok(false, 'run failed: ' + e.message); }
await h.finish();
