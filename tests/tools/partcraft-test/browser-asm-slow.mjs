#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-slow.mjs: MW.119 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): Assembly › What makes it slow?.
 * An assembly of a filleted pin copied 30 times, a plate and a block (steps 1, 3, 4, 7 of the brief; Copy and Save CSV; two plain parts).
 * The machine is slow and draws in software: times are asserted as numbers above zero, never as a particular time.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-slow.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const front = { kind: 'base', name: 'front' };
const ext = (p, sk, depth) => { const s = P.addFeature(p, 'sketch', { plane: front, sketch: sk }); return P.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth }); };
const rect = (a, b) => { const sk = S.newSketch(); S.addRect(sk, a, b); return sk; };
const pin = P.newPart('Pin');
ext(pin, rect([0, 0], [10, 10]), 20);
{ const r = K.regenerate(pin, M), e = r.edges.find((x) => x.type === 'line' && Math.abs(x.a[0]) < 1e-6 && Math.abs(x.b[0]) < 1e-6 && Math.abs(x.a[2] - x.b[2]) > 15);
  P.addFeature(pin, 'fillet', { edges: [{ faces: [...e.faces], at: e.at.map((x) => +x.toFixed(6)) }], r: 2 }); }
if (![...K.regenerate(pin, M).results.values()].every((x) => x.status === 'ok')) throw new Error('the pin did not build');
const plate = P.newPart('Plate'); ext(plate, rect([0, 0], [80, 40]), 5);
const block = P.newPart('Block'); ext(block, rect([0, 0], [30, 30]), 10);
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const asm = A.newAssembly('Rack');
const first = A.insertPart(asm, pin); first.place = T(0, 0, 0);
for (let k = 1; k < 30; k++) { const c = A.insertPart(asm, null, { pid: first.part }); c.place = T((k % 10) * 15, Math.floor(k / 10) * 15, 40); }
A.insertPart(asm, plate).place = T(0, 0, -10);
A.insertPart(asm, block).place = T(200, 0, 0);
const small = A.newAssembly('Duo');
A.insertPart(small, plate).place = T(0, 0, 0);
A.insertPart(small, block).place = T(100, 0, 0);

const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const card = page.locator('[data-asm-slow]');
const table = async () => page.$$eval('[data-asl-table] tbody tr', (trs) => trs.map((tr) => [...tr.children].map((td, k) => (k === 0 ? td.querySelector('button').textContent : td.textContent))));
const openReport = async () => { await page.click('[data-cmd="asm-slow"]'); await card.waitFor(); await page.waitForTimeout(150); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Rack.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 32, 'the assembly opened with 32 placements');
  const before = await pc(() => ({ asm: JSON.stringify(window.partcraft.asm), undo: window.partcraft.asmHist.undoStack.length, dirty: !!window.partcraft.asmDirty }));

  console.log('\n== 1. the report');
  await openReport();
  await shot('mw119-1-report');
  const rows = await table();
  ok(rows.length === 3 && rows[0][0] === 'Pin', 'three rows, the copied part first: ' + rows.map((r) => r[0]));
  ok(rows[0][4] === '30', 'Pin shows 30 copies: ' + rows[0][4]);
  const each = +rows[0][3], all = +rows[0][5];
  ok(each > 0 && all === each * 30, 'triangles in all = ' + each + ' x 30 = ' + all);
  ok(await page.locator('[data-asl-row][data-asl-heavy] button', { hasText: 'Pin' }).count() === 1 && /heaviest/.test(await page.locator('[data-asl-row] .pc-asl-sr').first().textContent()) && !!(await page.locator('[data-asl-row] .pc-asl-heavy').first().getAttribute('title')), 'the Pin row is marked in words (title and hidden text)');
  const foot = await page.$$eval('[data-asl-table] tfoot td', (tds) => tds.map((x) => x.textContent));
  ok(rows.reduce((s, r) => s + +r[5], 0) === +foot[4], 'the totals row adds up the triangles: ' + foot[4]);
  ok(rows.reduce((s, r) => s + +r[4], 0) === +foot[3] && +foot[3] === 32, 'and the copies: ' + foot[3]);
  ok(rows.every((r) => +r[2] > 0), 'every build time is a number above zero: ' + rows.map((r) => r[2]));
  ok(/Measured on this computer in this session/.test(await page.textContent('[data-asl-note]')), 'the top line says where the times come from');
  const totalsLine = await page.textContent('[data-asl-totals]');
  ok(/3 parts, 32 copies/.test(totalsLine) && !/- ms to place/.test(totalsLine), 'the totals line: ' + totalsLine);

  console.log('\n== 2. what to try');
  const pinId = await pc(() => Object.entries(window.partcraft.asm.parts).find(([, p]) => p.name === 'Pin')[0]);
  const codes = await page.$$eval('[data-asl-code]', (ls) => ls.map((l) => l.dataset.aslCode + ':' + (l.dataset.aslPart || '')));
  ok(codes.includes('detail-in-copies:' + pinId), 'advice: detail in a part copied many times, naming Pin: ' + codes);
  ok(codes.includes('loose-copies:' + pinId), 'advice: loose copies (no pattern holds them) naming Pin');
  ok(/Pin/.test(await page.textContent('[data-asl-code="detail-in-copies"]')) && /fillet/.test(await page.textContent('[data-asl-code="detail-in-copies"]')), 'the sentence names the part and the detail');

  console.log('\n== 3. click a row');
  await page.click('[data-asl-row="' + pinId + '"] td:nth-child(3)');
  await page.waitForTimeout(200);
  const sel = await pc(() => ({ sel: window.partcraft.asmSel, part: window.partcraft.asm.instances.find((i) => i.id === window.partcraft.asmSel?.id)?.part }));
  ok(sel.sel?.kind === 'inst' && sel.part === pinId, 'a copy of Pin is selected: ' + JSON.stringify(sel.sel));
  ok(await page.locator('[role=treeitem][aria-selected="true"][data-inst="' + sel.sel.id + '"]').count() === 1, 'and it is the selected row in the tree');
  await shot('mw119-3-selected');

  console.log('\n== 4. Measure again');
  await page.evaluate(() => { window.__sawRebuild = false; new MutationObserver(() => { if (/Rebuilding every part/.test(document.body.textContent)) window.__sawRebuild = true; }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  const prev = (await table()).map((r) => r[2]);
  await page.click('[data-asl-again]');
  await page.waitForFunction(() => window.__sawRebuild === true, null, { timeout: 5000 });
  ok(true, 'the page said it was rebuilding');
  await wait();
  await page.waitForFunction(() => !document.querySelector('[data-asl-busy]') && /Measured again/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 15000 });
  const again = await table();
  ok(again.length === 3 && again.every((r) => Number.isFinite(+r[2]) && +r[2] > 0), 'the times are filled in again, numbers above zero: ' + prev + ' -> ' + again.map((r) => r[2]));
  ok(await pc(() => [...window.partcraft.asmBuilds.values()].every((b) => typeof b.ms === 'number' && b.ms > 0)), 'every build result holds its time');
  ok(/Measured again: 3 parts/.test(await h.statusText()), 'the status line says it is measured again');

  console.log('\n== 5. Copy and Save CSV');
  const cells = (await table()), want = [...cells.map((r) => r.join('|'))];
  await page.click('[data-asl-copy]'); await page.waitForTimeout(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  const clipRows = clip.trim().split('\n').map((l) => l.split('\t'));
  ok(clipRows[0].join('|') === 'Part|Features|Build time (ms)|Triangles each|Copies|Triangles in all|Share', 'Copy: the heading row');
  ok(clipRows.slice(1, 4).map((r) => r.join('|')).join('\n') === want.map((w) => w.replace(/\s+$/, '')).join('\n').replace(/\n$/, ''), 'Copy gives the same rows as the table');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-asl-csv]')]);
  const f = path.join('/tmp', 'mw119-' + process.pid + '.csv'); await d.saveAs(f);
  const csvText = fs.readFileSync(f, 'utf8'); fs.unlinkSync(f);
  const csvRows = csvText.trim().split('\n').map((l) => l.split(','));
  ok(/slow\.csv$/.test(d.suggestedFilename()), 'Save CSV: ' + d.suggestedFilename());
  ok(csvRows.slice(1, 4).map((r) => r.join('|')).join('\n') === clipRows.slice(1, 4).map((r) => r.join('|')).join('\n') && csvRows.length === 5, 'the CSV has the same rows as the table, plus the heading and the totals');
  ok(csvRows[4][0] === 'Total' && csvRows[4][5] === foot[4], 'the CSV totals row: ' + csvRows[4].join(','));

  console.log('\n== 7. Close: the assembly is unchanged');
  await page.click('[data-asl-close2]');
  ok(await card.count() === 0, 'the report closed');
  const after = await pc(() => ({ asm: JSON.stringify(window.partcraft.asm), undo: window.partcraft.asmHist.undoStack.length, dirty: !!window.partcraft.asmDirty }));
  ok(after.asm === before.asm, 'the assembly data is identical');
  ok(after.undo === before.undo && !after.dirty && !before.dirty, 'no undo step added (' + before.undo + ' -> ' + after.undo + '), the file is not marked as changed');
  ok(await page.locator('[data-cmd="undo"]').isDisabled(), 'Undo is still off');

  console.log('\n== 6. two plain parts');
  await pc((t) => window.partcraft.openText(t, 'Duo.partcraft-asm.json'), A.toJSON(small));
  await wait();
  await openReport();
  await shot('mw119-6-nothing');
  const t2 = await table();
  ok(t2.length === 2, 'two rows');
  ok((await page.$$eval('[data-asl-code]', (ls) => ls.map((l) => l.dataset.aslCode))).join() === 'nothing' && /Nothing stands out\./.test(await page.textContent('[data-asl-advice]')), 'Nothing stands out.');
  await page.click('[data-asl-close]');

  console.log('\n== command search');
  await page.keyboard.press('Control+k'); await page.waitForTimeout(300);
  await page.keyboard.type('diagnose'); await page.waitForTimeout(300);
  const hits = await page.$$eval('dialog[open] [role=option], dialog[open] li', (ls) => ls.map((l) => l.textContent.trim().replace(/\s+/g, ' ')).filter((x) => /slow/i.test(x)));
  ok(hits.length >= 1, 'the command search finds it by "diagnose": ' + JSON.stringify(hits));
  await page.keyboard.press('Escape');

  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
