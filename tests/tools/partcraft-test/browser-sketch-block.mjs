#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sketch-block.mjs — PartCraft sketch blocks (0.14 MW.334) in headless Chromium, by real clicks: draw a slot (two lines, two arcs),
 * Make block, Insert it twice (one turned 90°), a dimension on a base point, Extrude cut = three slots, Edit block + Finish (all three longer),
 * Explode one, undo, save + reload.
 *   node tools/partcraft-test/browser-sketch-block.mjs [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot, near } = h;
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(60); };
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.editing ? window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch : window.partcraft.part.features.filter((f) => f.type === 'sketch').pop().sketch)));
  const status = () => page.textContent('[data-status]');
  const key = (k) => page.keyboard.press(k);
  const line = async (a, b) => { await key('l'); await clickSk(a); await clickSk(b); await key('Escape'); };
  const arc = async (c, s, e) => { await key('a'); await clickSk(c); await clickSk(s); await clickSk(e); };

  console.log('\n== sketch blocks: make, insert, extrude, edit');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 45, cy: 0, s: 5 }));
  await page.click('[data-sketch-menu] > summary'); await page.click('[data-sketch-menu] [data-cmd="tool-slot"]');   // More > Slot: two lines and two arcs
  await clickSk([0, 0]); await clickSk([20, 0]); await clickSk([10, 5]);
  let sk = await sketch();
  ok(sk.entities.filter((e) => e.type === 'line').length === 2 && sk.entities.filter((e) => e.type === 'arc').length === 2, 'a slot drawn: two lines and two arcs');
  await pc(() => { const e = window.partcraft.editor; e.sel = new Set(e.sk.entities.filter((x) => x.type === 'line' || x.type === 'arc').map((x) => x.id)); e.draw(); });
  await page.waitForSelector('[data-block-card]:not([hidden])');
  await page.fill('[data-block-name]', 'Slot');
  await page.selectOption('[data-block-base]', 'origin');
  await page.click('[data-block-make]');
  sk = await sketch();
  ok(sk.blocks?.length === 1 && !sk.entities.some((e) => e.type === 'line') && (await pc(() => window.partcraft.part.sketchBlocks.length)) === 1, 'Make block: the selection is one instance of block "Slot": ' + await status());
  ok((await page.textContent('[data-block-row] [data-block-insert]')).includes('Slot (1)'), 'the list shows "Slot (1)"');
  // drag the instance as a whole: pick its geometry, drag
  const before = (await sketch()).entities.find((e) => e.id === sk.blocks[0].at);
  await page.click('[data-block-insert]');
  ok((await pc(() => window.partcraft.editor.tool)) === 'block', 'the list entry starts the Insert block tool');
  await clickSk([0, 40]);
  await page.fill('[data-block-angle]', '90');
  await clickSk([60, -20]);
  await key('Escape');
  sk = await sketch();
  ok(sk.blocks.length === 3 && sk.blocks[2].angle === 90, 'two more placed, the second turned 90°');
  // dimensions on the base points: type through the sketch API of the page
  await pc(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/sketch\.js(\?|$)/.test(n));
    const S = await import(url);
    const e = window.partcraft.editor;
    e.runTool('test dims', (s) => { s.blocks.forEach((b, i) => { S.addConstraint(s, 'hdistance', ['O', b.at], [0, 0, 40][i]); S.addConstraint(s, 'vdistance', ['O', b.at], [0, 40, 0][i]); }); });
  });
  sk = await sketch();
  const at = (i) => sk.entities.find((e) => e.id === sk.blocks[i].at);
  ok(near(at(2).x, 40, 1e-6) && near(at(1).y, 40, 1e-6), 'the base points moved to the typed values: ' + JSON.stringify([at(1), at(2)].map((p) => [p.x, p.y])));
  await shot('blocks-three');
  await tool('exit-sketch');
  await tool('extrude');
  await built();
  const depth = await pc(() => window.partcraft.part.features.filter((x) => x.type === 'extrude').pop().depth);
  const AREA = (len) => len * 10 + Math.PI * 25;
  const vol3 = await pc(() => window.partcraft.regen.stats?.volume);
  ok(Math.abs(vol3 - 3 * AREA(20) * depth) / (3 * AREA(20) * depth) < 3e-3, `Extrude: three slots, volume ${vol3?.toFixed(1)} = 3 x area x depth ${(3 * AREA(20) * depth).toFixed(1)}`);
  // Edit block, longer
  await pc(() => window.partcraft.editSketch(window.partcraft.part.features.find((f) => f.type === 'sketch').id));
  ok((await pc(() => window.partcraft.mode)) === 'sketch', 'the sketch reopens');
  await page.click('[data-block-edit]');
  await page.waitForSelector('[data-block-editing]:not([hidden])');
  await pc(() => window.partcraft.editor.fit?.());
  const longer = await pc(async () => {
    const e = window.partcraft.editor, s = e.sk;
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/sketch\.js(\?|$)/.test(n));
    const S = await import(url);
    const right = s.entities.filter((p) => p.type === 'point' && p.x > 10).map((p) => p.id);
    e.runTool('longer', (k) => { for (const id of right) S.byId(k, id).x += 10; });
    return right.length;
  });
  ok(longer >= 2, 'in the block editor the right end is moved 10 mm');
  await page.click('[data-block-finish]');
  await pc(() => window.partcraft.editor.draw());
  sk = await sketch();
  const widths = await pc(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/sketch\.js(\?|$)/.test(n));
    const S = await import(url);
    const p = S.profile(window.partcraft.part.features.filter((f) => f.type === 'sketch').pop().sketch);
    return p.error ? p.error : p.loops.map((l) => +(Math.max(...l.map((q) => q[0])) - Math.min(...l.map((q) => q[0]))).toFixed(3)).sort((a, b) => a - b);
  });
  ok(Array.isArray(widths) && widths.length === 3 && near(widths[1], 40, 1e-6) && near(widths[2], 40, 1e-6) && near(widths[0], 10, 1e-6), 'Finish: all three slots longer (widths ' + JSON.stringify(widths) + ')');
  await tool('exit-sketch');
  await built();
  const vol4 = await pc(() => window.partcraft.regen.stats?.volume);
  ok(Math.abs(vol4 - 3 * AREA(30) * depth) / (3 * AREA(30) * depth) < 3e-3, `after the block edit the part rebuilt: volume ${vol4?.toFixed(1)} = 3 x longer slot x depth ${(3 * AREA(30) * depth).toFixed(1)}`);
  await pc(() => window.partcraft.editSketch(window.partcraft.part.features.find((f) => f.type === 'sketch').id));
  // explode one
  await page.click('[data-block-explode]');
  sk = await sketch();
  ok(sk.blocks.length === 2 && sk.entities.filter((e) => e.type === 'line').length === 2, 'Explode: loose lines, two copies left');
  ok((await page.textContent('[data-block-insert]')).includes('Slot (2)'), 'the list shows "Slot (2)"');
  await page.click('[data-cmd="undo"]');
  sk = await sketch();
  ok(sk.blocks.length === 3 && !sk.entities.some((e) => e.type === 'line'), 'Undo: the exploded copy is one piece again');
  await shot('blocks-explode-undone');
  await tool('exit-sketch');
  await built();
  // save and reload through the part JSON
  const back = await pc(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/part\.js(\?|$)/.test(n));
    const P = await import(url);
    const part = P.readPart(P.toJSON(window.partcraft.part));
    if (!part) return null;
    return { blocks: part.sketchBlocks?.length, inst: part.features.find((f) => f.type === 'sketch').sketch.blocks?.length };
  });
  ok(back && back.blocks === 1 && back.inst >= 2, 'save and read back: the block and its instances are there ' + JSON.stringify(back));
  ok(h.problems.length === 0, 'sketch blocks: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
