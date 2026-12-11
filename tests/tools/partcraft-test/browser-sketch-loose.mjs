#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sketch-loose.mjs — 0.14 MW.539 in headless Chromium: Select free points and Select surplus relations in a sketch.
 * A rectangle drawn by clicks with a corner on the origin and one size: the two loose corners are selected and counted; the second
 * size: "The sketch is fully defined."; a second horizontal on a horizontal side: selected, Delete removes it; a dimension that
 * fights another: selected and counted as fighting; both commands are in the command list.
 *   node tools/partcraft-test/browser-sketch-loose.mjs [--state …] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, tool, shot } = h;
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(80); };
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch)));
  const status = () => page.textContent('[data-status]');
  const sel = () => pc(() => [...window.partcraft.editor.sel]);
  const cmd = async (c) => { await pc((c) => window.partcraft.run(c), c); await page.waitForTimeout(150); };
  const relation = (type, refs, v) => pc(([type, refs, v]) => { const e = window.partcraft.editor; e.host.commit('t', (sk) => window.partcraft.S.addConstraint(sk, type, refs, v)); }, [type, refs, v]);

  console.log('\n== MW.539: free points and surplus relations');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.click('[data-plane="front"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 30, cy: 15, s: 6 }));
  await cmd('select-free');
  ok(/Open a sketch|fully defined|Points free/.test(await status()), 'in an empty sketch the command answers: ' + await status());

  await tool('tool-rect');
  await clickSk([0, 0]); await clickSk([40, 30]);
  let sk = await sketch();
  const lines = sk.entities.filter((e) => e.type === 'line');
  ok(lines.length === 4, 'a rectangle of 4 lines drawn by two clicks');
  await pc(() => window.partcraft.editor.setTool('select'));
  const l0 = lines[0];
  if (!sk.constraints.some((c) => c.type === 'coincident' && c.refs.includes(l0.p1) && c.refs.includes('O'))) await relation('coincident', [l0.p1, 'O']);   // the first click snaps to the origin
  await pc((id) => { const e = window.partcraft.editor; e.sel = new Set([id]); e.addRelation('distance', [id]); }, lines[0].id);
  await cmd('select-free');
  let st = await status(), s = await sel();
  ok(/Points free: 2\. Sizes still open: 1/.test(st), 'one size: status says 2 corners free, 1 size open: ' + st);
  ok(s.length >= 2 && !s.includes(l0.p1) && !s.includes('O'), `the loose corners are selected (${s.length} points), not the one on the origin`);
  await shot('mw539-free');
  await pc((id) => { const e = window.partcraft.editor; e.addRelation('distance', [id]); }, lines[1].id);
  await cmd('select-free');
  st = await status();
  ok(/fully defined/.test(st) && (await sel()).length === 0, 'second size: "' + st + '"');

  const horiz = lines.find((l) => sk.constraints.some((c) => c.type === 'horizontal' && c.refs.includes(l.id))) || lines[0];
  const before = (await sketch()).constraints.length;
  await relation('horizontal', [horiz.id]);
  await cmd('select-surplus');
  st = await status(); s = await sel();
  const extra = (await sketch()).constraints.at(-1);
  ok(s.includes(extra.id) && /1 said twice, 0 fighting/.test(st), 'a second horizontal is selected and counted as said twice: ' + st);
  await shot('mw539-surplus');
  await page.keyboard.press('Delete');
  await page.waitForTimeout(150);
  sk = await sketch();
  ok(sk.constraints.length === before && !sk.constraints.some((c) => c.id === extra.id), 'Delete removed it');
  await cmd('select-surplus');
  ok(/No relation is said twice/.test(await status()), 'then none are left: ' + await status());

  await relation('distance', [lines[2].id], 90);
  await cmd('select-surplus');
  st = await status(); s = await sel();
  ok(/0 said twice, 1 fighting/.test(st) && s.length === 1, 'a dimension that fights another is selected and counted as fighting: ' + st);

  const { COMMANDS } = await import(path.join(DEV, 'input-partcraft.js'));
  const mine = COMMANDS.filter((c) => c.id === 'select.free-points' || c.id === 'select.surplus-relations');
  await page.click('[data-cmd="edit-more"]').catch(() => {});
  const inList = await page.$$eval('[data-cmd="select-free"], [data-cmd="select-surplus"], [data-cmd="select-all"]', (n) => n.length);
  ok(mine.length === 2 && mine.every((c) => c.defKeys.length === 0), `both commands are in the command list with no key set (page has ${inList} buttons)`);
  await tool('exit-sketch');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
