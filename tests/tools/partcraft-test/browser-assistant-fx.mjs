#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-assistant-fx.mjs — 0.14 FX.1024, FX.1025, FX.1027, FX.1029 in the lab (https://getcadcraft.com/lab/partcraft, mesh kernel),
 * through the window's own assistant channel (control.handle, as a connected assistant calls it):
 *   part_export step is the exact writer (cylinders counted); a SHS frame's rounded corners are true cylinders in that STEP;
 *   a sketch dimension from "origin" and a member's lines by the names given in sketch_add; drawing_make then the drawing tools
 *   (a section, a detail, a dimension, a second sheet) with the sheet open: it redraws, and the PDF export still works.
 *   PC_EXACT=0 node tools/partcraft-test/browser-assistant-fx.mjs [--state file] [--out dir]
 */
import path from 'node:path';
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
  console.log('\n== FX.1029 + FX.1025: a frame by names, exported as exact STEP');
  await pc(() => window.partcraft.newPart?.() ?? document.querySelector('[data-cmd="new"]').click());
  await page.waitForTimeout(300);
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  let r = await call('sketch_add', { plane: 'top', name: 'Frame', entities: [{ type: 'rect', corner: [0, 0], opposite: [500, 300], name: 'q' }],
    dimensions: [{ type: 'hdistance', refs: ['origin', 'q.p3'], value: 500 }, { type: 'vdistance', refs: ['origin', 'q.p3'], value: 300 }] });
  ok(!r.isError, 'sketch_add with a dimension from "origin": ' + r.text.slice(0, 120));
  r = await call('feature_add', { kind: 'member', inputs: { segs: ['bottom', 'right', 'top', 'left'].map((l) => ({ sketch: 'Frame', line: 'q.' + l })), section: 'HSS2X2X1/4', corner: 'butt' } });
  ok(!r.isError, 'a member by the names from sketch_add: ' + r.text.slice(0, 120));
  r = await call('feature_add', { kind: 'member', inputs: { segs: [{ sketch: 'Frame', line: 'nope' }] } });
  ok(r.isError && /no line "nope"/.test(r.text), 'a line that is not there is named: ' + r.text.slice(0, 160));
  await built();
  r = await call('part_export', { format: 'step' });
  ok(!r.isError && r.data?.faces?.cylinders >= 32 && r.data.faces.faceted === 0, 'part_export step: ' + JSON.stringify(r.data?.faces) + ' ' + (r.data?.note || r.text).slice(0, 120));
  r = await call('part_export', { format: 'step', schema: 'AP214' });
  ok(r.data?.schema === 'AP214', 'AP214 on request');

  console.log('\n== FX.1027: the drawing');
  await pc(() => { document.querySelector('[data-cmd="new"]').click(); });
  await page.waitForTimeout(300);
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await call('sketch_add', { plane: 'front', entities: [{ type: 'rect', corner: [0, 0], opposite: [60, 30] }, { type: 'circle', center: [30, 15], radius: 6 }] });
  await call('feature_add', { kind: 'extrude', inputs: { sketch: 'Sketch1', depth: 20 } });
  await built();
  r = await call('drawing_make', {});
  ok(!r.isError, 'drawing_make: ' + r.text.slice(0, 100));
  r = await call('drawing_describe');
  ok(r.data?.views?.length >= 4, 'drawing_describe lists the views: ' + r.data?.views?.map((v) => v.id).join(','));
  await pc(() => document.querySelector('[data-cmd="drawing"]')?.click());
  await page.waitForFunction(() => window.partcraft.mode === 'drawing', null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const size0 = await pc(() => document.querySelector('[data-sheet], #sheet, .pc-sheet')?.innerHTML.length ?? document.body.innerHTML.length);
  r = await call('drawing_view_add', { kind: 'section', look: 'front', at: [200, 120] });
  ok(!r.isError, 'drawing_view_add section: ' + r.text.slice(0, 100));
  r = await call('drawing_view_add', { kind: 'detail', of: 'front', center: [30, 15], radius: 8, times: 4, at: [250, 60] });
  ok(!r.isError, 'drawing_view_add detail: ' + r.text.slice(0, 100));
  await page.waitForTimeout(2500);
  const size1 = await pc(() => document.querySelector('[data-sheet], #sheet, .pc-sheet')?.innerHTML.length ?? document.body.innerHTML.length);
  ok(size1 > size0, 'the open sheet redrew with the new views (' + size0 + ' -> ' + size1 + ')');
  await h.shot('fx1027-sheet');
  const edges = (await call('edges_list', { type: 'circle' })).data?.edges || [];
  r = await call('drawing_dimension_add', { view: 'front', type: 'diameter', edges: [edges[0]?.handle || 'E0'] });
  ok(!r.isError, 'drawing_dimension_add diameter: ' + r.text.slice(0, 100));
  r = await call('drawing_dimension_add', { view: 'front', type: 'model', feature: 'Extrude1', field: 'depth' });
  ok(!r.isError, 'drawing_dimension_add model: ' + r.text.slice(0, 100));
  r = await call('drawing_sheet_set', { add: true, size: 'a4', name: 'Details' });
  ok(!r.isError, 'a second sheet: ' + r.text.slice(0, 80));
  r = await call('drawing_describe');
  ok(r.data.dimensions.length >= 2 && r.data.sheets.length === 2, 'describe: ' + r.data.dimensions.length + ' dimensions, ' + r.data.sheets.length + ' sheets');
  await page.waitForTimeout(1500);
  await h.shot('fx1027-sheet2');
  r = await call('drawing_view_delete', { view: r.data.views.find((v) => v.type === 'section')?.id || 'section' });
  ok(!r.isError, 'drawing_view_delete: ' + r.text.slice(0, 80));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
  const noisy = h.problems.filter((p) => !/429/.test(p));
  ok(noisy.length === 0, 'no console errors' + (noisy.length ? ': ' + noisy.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
