#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 240
/**
 * browser-fx1026-click.mjs — 0.15 FX.1026 by real clicks on a PART drawing (the assistant-tool path is browser-fx1026-1027.mjs): a part of five bodies
 * (two identical plates, one other plate, two pins), its drawing; the Balloon tool (two clicks: the body, then where the balloon goes) numbers the
 * body by its line of the bodies list; a click on empty sheet says there is no body; Parts list places the bodies list as a table with a click;
 * Auto balloons then adds the missing ones; one Undo takes a balloon away; no console errors.
 *   node tools/partcraft-test/browser-fx1026-click.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
const part = P.newPart('Five bodies');
for (const [x, w, hh, depth] of [[0, 40, 20, 10], [60, 40, 20, 10], [120, 60, 20, 5], [200, 8, 8, 30], [230, 8, 8, 30]]) {
  const sk = S.newSketch(); S.addRect(sk, [x, 0], [x + w, hh]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth });
}
const call = (name, args = {}) => pc(async ([name, args]) => {
  const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'fx', { name: 'Helper', version: '1' });
  return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text).join('\n'), data: r.result.structuredContent };
}, [name, args]);
const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
const clickSheet = async (x, y) => { const p = await toScreen(x, y); await page.mouse.click(p[0], p[1]); await page.waitForTimeout(250); };
const settled = async () => { await page.waitForTimeout(250); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 30000 }); await page.waitForTimeout(100); };
const items = async () => (await call('drawing_describe')).data.items;
const status = async () => (await page.textContent('[data-status]')).trim();
try {
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'suggest', 'edit', 'save', 'export'] }));
  await page.keyboard.press('Escape');
  await pc((t) => window.partcraft.openText(t, 'Five.partcraft.json'), P.toJSON(part));
  await built();
  let r = await call('drawing_make', {});
  ok(!r.isError, 'a drawing of the part: ' + r.text.slice(0, 60));
  await pc(() => document.querySelector('[data-cmd="drawing"]')?.click());
  await page.waitForFunction(() => window.partcraft.mode === 'drawing', null, { timeout: 60000 });
  await settled();
  const front = await pc(() => { const m = window.partcraft.drawing.sheet.maps.front; return { at: m.toSheet(20, 10), at2: m.toSheet(130, 10), pin: m.toSheet(204, 4) }; });
  console.log('\n== Balloon tool on a body');
  await pc(() => document.querySelector('[data-cmd="dr-balloon"]').click()); await page.waitForTimeout(250);
  ok(!/only|assembl/i.test(await status()), 'the Balloon tool is on for a part drawing: ' + await status());
  await clickSheet(front.at[0], front.at[1]);
  ok(/Pointing at/.test(await status()), 'first click on a body: ' + await status());
  await clickSheet(front.at[0] - 25, front.at[1] + 25); await settled();
  let it = (await items()).filter((q) => q.kind === 'balloon');
  ok(it.length === 1 && it[0].body, 'one balloon placed on a body: ' + JSON.stringify(it));
  ok(/^Balloon \d placed on /.test(await status()), 'status: ' + await status());
  const num = await pc(() => window.partcraft.drawing.sheet.items.find((q) => q.kind === 'balloon').text);
  ok(num === '1', 'the first plate is line 1 of the bodies list: ' + num);
  await pc(() => document.querySelector('[data-cmd="dr-balloon"]').click()); await page.waitForTimeout(200);
  await clickSheet(front.at[0] - 40, front.at[1] - 60);
  ok(/No body there|Click on one of the views/.test(await status()), 'a click where there is no body (outside any view): ' + await status());
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await shot('fc-1-balloon');

  console.log('\n== Parts list on a part with several bodies');
  await pc(() => document.querySelector('[data-cmd="dr-partslist"]').click()); await page.waitForTimeout(250);
  ok(/Click where the bodies list goes \(3 lines\)/.test(await status()), 'Parts list offers the bodies list: ' + await status());
  await clickSheet(30, 60); await settled();
  ok(/Bodies list placed: 3 lines/.test(await status()), 'placed with a click: ' + await status());
  const tbl = await pc(() => window.partcraft.drawing.sheet.items.filter((q) => q.kind === 'table').length);
  ok(tbl === 1, 'one table on the sheet');
  console.log('\n== Auto balloons');
  await pc(() => document.querySelector('[data-cmd="dr-autoballoon"]').click()); await settled();
  it = (await items()).filter((q) => q.kind === 'balloon');
  ok(it.length >= 3, 'Auto balloons: a balloon for each line of the list that had none (' + it.length + '): ' + (await status()).slice(0, 90));
  const texts = await pc(() => window.partcraft.drawing.sheet.items.filter((q) => q.kind === 'balloon').map((q) => q.text).sort().join());
  ok(/1/.test(texts) && /2/.test(texts) && /3/.test(texts), 'numbers 1, 2 and 3 are on the sheet: ' + texts);
  const n0 = it.length;
  await page.mouse.click(1500, 20); await page.keyboard.press('Control+z'); await settled();
  ok((await items()).filter((q) => q.kind === 'balloon').length < n0, 'one Undo takes the automatic balloons back');
  await shot('fc-2-list');
  const noisy = h.problems.filter((p) => !/429/.test(p));
  ok(noisy.length === 0, 'no console errors' + (noisy.length ? ': ' + noisy.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
