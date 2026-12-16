#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 240
/**
 * browser-fx1026-1027.mjs — 0.15 FX.1026 and FX.1027 in the lab (https://getcadcraft.com/lab/partcraft, mesh kernel):
 *   a part of five separate bodies (two identical plates, one other plate, two identical pins) gets a drawing; the assistant tools put balloons on
 *   bodies, a note, a weld symbol and an alignment line on it; the open sheet redraws with them; Auto balloons and Parts list on a PART drawing
 *   now work (they said nothing before); drawing_export writes the PDF, SVG and DXF of the drawing.
 *   node tools/partcraft-test/browser-fx1026-1027.mjs [--state file] [--out dir]
 *   (run one at a time: flock /var/www/CADCRAFT/getcadcraft.com/tmp/pf11-browser.lock nice -n 10 node …)
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const call = (name, args = {}) => pc(async ([name, args]) => {
  const C = window.partcraft.control;
  const r = await C.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'fx', { name: 'Helper', version: '1' });
  return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text).join('\n'), data: r.result.structuredContent };
}, [name, args]);
try {
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'suggest', 'edit', 'save', 'export'] }));
  await pc(() => { document.querySelector('[data-cmd="new"]').click(); });
  await page.waitForTimeout(300);
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  console.log('\n== a part of five bodies');
  let k = 0;
  for (const [x, w, hh, depth] of [[0, 40, 20, 10], [60, 40, 20, 10], [120, 60, 20, 5], [200, 8, 8, 30], [230, 8, 8, 30]]) {
    const s = await call('sketch_add', { plane: 'front', entities: [{ type: 'rect', corner: [x, 0], opposite: [x + w, hh] }] });
    const r = await call('feature_add', { kind: 'extrude', inputs: { sketch: 'Sketch' + (++k), depth } });
    if (s.isError || r.isError) ok(false, 'a body: ' + s.text + r.text);
  }
  await built();
  let r = await call('drawing_make', {});
  ok(!r.isError, 'drawing_make: ' + r.text.slice(0, 100));
  r = await call('drawing_describe');
  ok(r.data?.bodies?.length === 3, 'drawing_describe: 5 bodies in 3 lines: ' + JSON.stringify(r.data?.bodies?.map((b) => b.qty)));
  const ids = r.data.bodies.flatMap((b) => b.ids);
  await pc(() => document.querySelector('[data-cmd="drawing"]')?.click());
  await page.waitForFunction(() => window.partcraft.mode === 'drawing', null, { timeout: 60000 });
  await page.waitForTimeout(1500);

  console.log('\n== FX.1026: balloons on bodies, the bodies list');
  r = await call('drawing_item_add', { kind: 'balloon', view: 'front', body: ids[0] });
  ok(!r.isError, 'a balloon on the first body: ' + r.text.slice(0, 120));
  r = await call('drawing_item_add', { kind: 'balloon', view: 'front', body: ids[ids.length - 1], off: [0, 20] });
  ok(!r.isError, 'a balloon on the last body: ' + r.text.slice(0, 120));
  await page.waitForTimeout(1500);
  const balloonTexts = await pc(() => [...document.querySelectorAll('svg text')].map((t) => t.textContent.trim()).filter((s) => /^[1-9]$/.test(s)));
  ok(balloonTexts.length >= 2, 'the open sheet shows the balloon numbers: ' + balloonTexts.join(','));
  r = await call('drawing_item_add', { kind: 'bodies_list', at: [20, 200] });
  ok(!r.isError && r.data?.lines === 3, 'the bodies list placed as a table: ' + r.text.slice(0, 100));
  await page.waitForTimeout(1200);
  const hasHeader = await pc(() => document.body.innerText.includes('Mass each') || [...document.querySelectorAll('svg text')].some((t) => /Mass each/.test(t.textContent)));
  ok(hasHeader, 'the table shows its Mass each column');
  await h.shot('fx1026-sheet');
  // the buttons on a part drawing
  await pc(() => document.querySelector('[data-cmd="dr-autoballoon"]')?.click());
  await page.waitForTimeout(1500);
  const msg = await pc(() => document.querySelector('[data-status], .pc-status, #status')?.textContent || '');
  const d2 = await call('drawing_describe');
  const nb = d2.data.items.filter((q) => q.kind === 'balloon').length;
  ok(nb >= 3, 'Auto balloons on a part drawing put balloons on the bodies without one: ' + nb + ' (' + msg.slice(0, 80) + ')');

  console.log('\n== FX.1027: a note, a weld symbol, an alignment line, export');
  r = await call('drawing_item_add', { kind: 'note', sheet: 's1', at: [30, 60], text: 'Break all edges' });
  ok(!r.isError, 'a note: ' + r.text.slice(0, 100));
  r = await call('drawing_item_add', { kind: 'weld', view: 'front', at: [0, 0], arrow: { type: 'fillet', size: '6' }, field: true });
  ok(!r.isError, 'a weld symbol: ' + r.text.slice(0, 100));
  r = await call('drawing_item_add', { kind: 'guide', sheet: 's1', a: [30, 150], b: [230, 150] });
  const gid = r.data?.item;
  ok(!r.isError && gid, 'an alignment line: ' + r.text.slice(0, 100));
  r = await call('drawing_item_add', { kind: 'note', sheet: 's1', at: [60, 100], text: 'On the line', on: gid, t: 0.5 });
  ok(!r.isError, 'a note on the alignment line: ' + r.text.slice(0, 100));
  await page.waitForTimeout(2000);
  r = await call('drawing_describe');
  ok(r.data.items.some((q) => q.on === gid) && r.data.symbols.some((q) => q.kind === 'weld'), 'describe lists the line, the note on it and the symbol');
  await h.shot('fx1027-items');
  for (const f of ['pdf', 'svg', 'dxf']) {
    const dl = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
    r = await call('drawing_export', { format: f });
    const got = await dl;
    ok(!r.isError && r.data?.bytes > 500, 'drawing_export ' + f + ': ' + r.data?.bytes + ' bytes' + (got ? ' (' + got.suggestedFilename() + ')' : ''));
    if (r.isError) console.log('   ' + r.text);
  }
  r = await call('drawing_item_delete', { item: gid });
  ok(!r.isError, 'the alignment line deleted');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
  const noisy = h.problems.filter((p) => !/429/.test(p));
  ok(noisy.length === 0, 'no console errors' + (noisy.length ? ': ' + noisy.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
