#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sketch-square.mjs — Shift for a square in a PartCraft sketch (MW.225), by real clicks and keys: Rectangle with Shift held
 * (square preview, equal relation, one undo step, a dimension on one side moving the other), Shift let go before the click (a free
 * rectangle), Rectangle from center with Shift, and Shift still adding to the selection with Select.
 *   node tools/partcraft-test/browser-sketch-square.mjs [--state …] [--out dir]   (also run from browser-sketch-tools.mjs)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, tool, shot, near } = h;
  const S = await import(path.join(DEV, 'sketch.js'));
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const moveSk = async (p) => { await page.mouse.move(...await sk2page(p)); await page.waitForTimeout(60); };
  const clickSk = async (p) => { await moveSk(p); await page.mouse.click(...await sk2page(p)); await page.waitForTimeout(60); };
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.editing ? window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch : window.partcraft.part.features.at(-1).sketch)));
  const sizes = (sk) => sk.entities.filter((e) => e.type === 'line' && !e.construction).map((l) => { const a = S.pointXY(sk, l.p1), b = S.pointXY(sk, l.p2); return Math.hypot(b[0] - a[0], b[1] - a[1]); });
  const equals = (sk) => sk.constraints.filter((c) => c.type === 'equal').length;
  const status = () => page.textContent('[data-status]');
  const undo = async () => { await page.keyboard.press('Control+z'); await page.waitForTimeout(150); };

  console.log('\n== MW.225: Shift for a square');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.click('[data-plane="front"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 50, cy: 20, s: 4 }));

  await page.keyboard.press('r');
  ok(/Shift: square/.test(await status()), `the Rectangle tool's status says Shift: square (${await status()})`);
  await clickSk([10, 10]);
  ok(/Shift: square/.test(await status()), 'and after the first corner');
  await moveSk([50, 25]);
  await page.keyboard.down('Shift');
  await page.waitForTimeout(80);
  ok(await pc(() => window.partcraft.editor.shift === true), 'Shift pressed with the pointer still is seen');
  await shot('sk-square-preview');
  await page.keyboard.up('Shift');
  await shot('sk-square-free-preview');
  await page.keyboard.down('Shift');
  await clickSk([50, 25]);
  await page.keyboard.up('Shift');
  let sk = await sketch();
  let L = sizes(sk);
  ok(L.length === 4 && L.every((l) => near(l, L[0], 1e-9)) && near(L[0], 40, 0.5) && equals(sk) === 1, `Shift + click: a square (${L.map((v) => +v.toFixed(3))}) with one equal relation`);
  await undo();
  sk = await sketch();
  ok(sizes(sk).length === 0 && sk.constraints.length === 0, 'one Undo removes the square and its relations');

  await page.keyboard.press('r');
  await clickSk([10, 10]);
  await page.keyboard.down('Shift'); await moveSk([50, 25]); await page.keyboard.up('Shift');
  await clickSk([50, 25]);
  sk = await sketch();
  L = sizes(sk);
  ok(L.length === 4 && near(L[0], 40, 0.5) && near(L[1], 15, 0.5) && equals(sk) === 0, `Shift let go before the click: a free rectangle (${L.map((v) => +v.toFixed(2))})`);
  await undo();

  await page.keyboard.press('r');
  await clickSk([10, 10]);
  await page.keyboard.down('Shift'); await clickSk([40, 20]); await page.keyboard.up('Shift');
  await page.keyboard.press('d');
  await clickSk([25, 10]);
  await clickSk([25, 2]);
  await page.waitForSelector('[data-dim-input]:not([hidden])');
  await page.fill('[data-dim-input]', '55'); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(200);
  sk = await sketch();
  L = sizes(sk);
  ok(L.length === 4 && L.every((l) => near(l, 55, 1e-6)), `a dimension of 55 on one side: the other follows (${L.map((v) => +v.toFixed(6))})`);
  ok((await pc(() => window.partcraft.lastSolve.conflicts.length)) === 0, 'no conflicts');
  await shot('sk-square-dimensioned');
  await undo(); await undo();
  ok(sizes(await sketch()).length === 0, 'two Undos: the dimension, then the square');

  await page.keyboard.press('s');
  await pc(() => window.partcraft.editor.setTool('crect'));
  ok(/Shift: square/.test(await status()), 'Rectangle from center says Shift: square too');
  await clickSk([50, 20]);
  await page.keyboard.down('Shift'); await moveSk([70, 25]); await shot('sk-square-center-preview'); await clickSk([70, 25]); await page.keyboard.up('Shift');
  sk = await sketch();
  L = sizes(sk);
  ok(L.length === 4 && L.every((l) => near(l, L[0], 1e-9)) && near(L[0], 40, 0.5) && equals(sk) === 1, `from the center with Shift: a square (${L.map((v) => +v.toFixed(3))}) with one equal relation`);
  await undo();
  ok(sizes(await sketch()).length === 0, 'one Undo removes it');

  await page.keyboard.press('r');
  await clickSk([10, 10]); await clickSk([40, 30]);
  await page.keyboard.press('s');
  await clickSk([25, 10]);
  await page.keyboard.down('Shift'); await clickSk([40, 20]); await page.keyboard.up('Shift');
  ok((await pc(() => window.partcraft.editor.sel.size)) === 2, 'with Select, Shift + click still adds to the selection');
  await tool('exit-sketch');
  ok(h.problems.length === 0, 'square: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
