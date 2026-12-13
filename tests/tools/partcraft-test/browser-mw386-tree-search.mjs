#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw386-tree-search.mjs — 0.14 MW.386 on https://getcadcraft.com/lab/partcraft: wildcards in the tree's search box, part numbers searched,
 * Select all matches (button and Enter), Hide on the matches, Esc; and in a part's history `cut*`.
 *   node tools/partcraft-test/browser-mw386-tree-search.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js'), V = await import(DEV + '/vec.js'), SUB = await import(DEV + '/asm-sub.js');
const front = { kind: 'base', name: 'front' };
const box = () => { const part = P.newPart('Box'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [10, 10]); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 5 }); return part; };
const inner = A.newAssembly('Sub');
const ip = A.insertPart(inner, box()); ip.name = 'bracket-03-L';
const asm = A.newAssembly('Search demo');
const names = ['M6x16', 'M6x20', 'M8x20', 'bracket-01-L', 'bracket-02-L', 'bracket-01-R'];
const made = names.map((n, k) => { const i = A.insertPart(asm, box()); i.name = n; i.place = V.translation([30 * k, 0, 0]); return i; });
SUB.insertSub(asm, A.readAssembly(A.toJSON(inner)), { at: V.translation([0, 60, 0]) });
asm.parts[made[2].part].number = 'PN-7731';
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(250); };
const names_ = () => page.$$eval('.pc-tree [data-inst] .pc-node-name', (n) => n.map((x) => x.textContent.replace(/^Sub<1> \/ /, '')).join('|'));
const type = async (t) => { await page.fill('[data-tree-search]', t); await page.waitForTimeout(250); };
const found = () => page.textContent('[data-search-found]');
const hiddenN = () => pc(() => window.partcraft.asm.instances.filter((i) => i.hidden).length);
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Search.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  const all = await names_();
  ok(await pc(() => window.partcraft.asm.instances.length) === 7, 'assembly of 7 parts opened: ' + all);
  ok(await page.locator('[data-search-hint]').isVisible(), 'the example line shows');
  await type('M6*'); ok((await names_()) === 'M6x16|M6x20' && /: 2$/.test(await found()), '1. M6* → M6x16, M6x20; ' + await found());
  await shot('mw386-1-m6');
  await type('M?x20'); ok((await names_()) === 'M6x20|M8x20', 'M?x20 → ' + await names_());
  await type('bracket-??-L'); ok((await names_()).split('|').sort().join('|') === 'bracket-01-L|bracket-02-L|bracket-03-L' && /: 3$/.test(await found()), '2. bracket-??-L, sub-assembly opened: ' + await names_());
  await shot('mw386-2-bracket');
  await type('PN-77*'); ok((await names_()) === 'M8x20', '3. part number not in the name → ' + await names_());
  await type('m6'); ok((await names_()) === 'M6x16|M6x20', '5. m6 as a piece');
  await type('bracket-??-L');
  await page.press('[data-tree-search]', 'Enter'); await wait();
  ok(await page.locator('.pc-tree [data-inst].is-multi').count() === 3 && await page.locator('[data-asm-multi-bar]').isVisible(), '4. Enter selected the 3 matches');
  await page.click('[data-multi-act="tree.search.hide"]'); await wait();
  ok((await hiddenN()) === 3, 'Hide hid all 3 matches');
  await shot('mw386-4-hidden');
  await page.focus('[data-tree-search]'); await page.press('[data-tree-search]', 'Escape'); await page.waitForTimeout(250);
  ok((await page.inputValue('[data-tree-search]')) === '' && (await names_()) === all && await page.locator('[data-asm-multi-bar]').count() === 0, 'Esc emptied the box; the tree as before');
  await page.click('.pc-tools [data-cmd="undo"]'); await wait();
  ok((await hiddenN()) === 0, 'Undo shows them again');
  await type('bracket-??-L'); await page.click('[data-select-matches]'); await wait();
  await page.click('[data-multi-act="tree.search.isolate"]'); await wait();
  ok((await hiddenN()) === 4, 'Isolate hid the other 4');
  // history
  await h.open();   // a fresh page: no unsaved-assembly question
  const hist = { format: 'partcraft', version: 2, name: 'H', units: 'mm', resolution: 64, seq: 4, rollback: null, features: [['f1', 'Cut-extrude 1'], ['f2', 'Boss'], ['f3', 'Cut-extrude 2']].map(([id, name], i) => ({ id, type: 'shape', kind: 'box', name, plane: { kind: 'base', name: 'top' }, at: [i * 50, 0], op: 'add', length: 10, width: 10, height: 10, centred: false })) };
  await pc((t) => window.partcraft.openText(t, 'H.partcraft.json'), JSON.stringify(hist));
  await page.waitForTimeout(800);
  await type('cut*'); ok((await page.$$eval('.pc-tree .pc-node[data-id] .pc-node-name', (n) => n.map((x) => x.textContent).join('|'))) === 'Cut-extrude 1|Cut-extrude 2', '5. history cut* finds the cut; ' + await found());
  await shot('mw386-5-history');
  ok(h.problems.length === 0, 'no console errors ' + JSON.stringify(h.problems.slice(0, 3)));
} catch (e) { ok(false, 'run failed: ' + e.message); }
await h.finish();
