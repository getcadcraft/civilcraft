#!/usr/bin/env node
// gpu-with: tools/partcraft-test
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sim-tools-fx1217.mjs — FX.1217 in the lab (/lab/partcraft): an assistant (control.handle, as a connected one calls it) sets up a
 * stress study and a heat study on a plate, runs them in the window's compute worker, and gets numbers and a picture back.
 *   tools/gpu-remote/run.sh --session w6-fx1217 --lab --timeout 600 -- tools/partcraft-test/browser-sim-tools-fx1217.mjs
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out });
const { page, ok, pc, built } = h;
const call = (name, args = {}) => pc(async ([name, args]) => {
  const C = window.partcraft.control;
  const r = await C.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'fx', { name: 'Helper', version: '1' });
  return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text || '').join('\n'), images: r.result.content.filter((c) => c.type === 'image').map((c) => ({ mime: c.mimeType, bytes: c.data.length })), data: r.result.structuredContent };
}, [name, args]);
try {
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'suggest', 'edit', 'save', 'export'] }));
  await page.waitForTimeout(300);
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await call('sketch_add', { plane: 'front', entities: [{ type: 'rect', corner: [0, 0], opposite: [100, 20], name: 'r' }] });
  await call('feature_add', { kind: 'extrude', inputs: { sketch: 'Sketch1', depth: 10 } });
  await built();
  let r = await call('faces_list');
  const faces = r.data?.faces || r.data?.rows || [];
  console.log('  faces: ' + JSON.stringify(faces).slice(0, 300));
  const hOf = (pred) => (faces.find(pred) || {}).handle;
  const endMin = hOf((f) => f.normal && f.normal[0] < -0.9), endMax = hOf((f) => f.normal && f.normal[0] > 0.9);
  ok(endMin && endMax, 'the plate has two x end faces: ' + endMin + ', ' + endMax);
  r = await call('study_describe');
  ok(!r.isError && r.data?.study === null, 'no study yet: ' + r.text.slice(0, 100));
  r = await call('study_setup', { kind: 'static', material: 'steel', element_size_mm: 5, supports: [{ type: 'fixed', faces: [endMin] }], loads: [{ type: 'force', faces: [endMax], total_n: 1000, direction: [0, 0, -1] }] });
  ok(!r.isError && r.data?.ready === true, 'study_setup static: ready ' + r.text.slice(0, 160));
  const t0 = Date.now();
  r = await call('study_run', {});
  const R = r.data?.results;
  console.log('  run ' + (Date.now() - t0) + ' ms: ' + JSON.stringify(R));
  ok(!r.isError && R && R.kind === 'static' && Math.abs(R.max_displacement_mm - 1.0) < 0.1, 'static run in the window: tip deflection near beam theory 1.00 mm: ' + (R && R.max_displacement_mm));
  ok(R && R.min_safety_factor > 0 && R.max_von_mises_mpa > 100, 'stress and safety factor reported');
  ok(r.images && r.images.length === 1 && r.images[0].mime === 'image/png' && r.images[0].bytes > 5000, 'a PNG picture came back: ' + JSON.stringify(r.images));
  r = await call('study_setup', { kind: 'thermal', material: 'al6061', heat: [{ type: 'temperature', faces: [endMin], value: 100 }, { type: 'temperature', faces: [endMax], value: 20 }], supports: [], loads: [] });
  ok(!r.isError && r.data?.ready === true, 'study_setup thermal: ' + r.text.slice(0, 140));
  r = await call('study_run', { picture: true });
  const T = r.data?.results;
  console.log('  thermal: ' + JSON.stringify(T));
  ok(T && Math.abs(T.max_temperature_c - 100) < 1 && Math.abs(T.min_temperature_c - 20) < 1 && Math.abs(T.heat_in_w - 26.7) < 1.5, 'heat study: 100 / 20 C, heat through the bar about 26.7 W');
  ok(r.images?.length === 1, 'a temperature picture');
  await pc(() => document.querySelector('[data-cmd="undo"]')?.click());
  r = await call('study_describe');
  ok(!r.isError, 'describe after: ' + r.text.slice(0, 80));
  ok(h.problems.length === 0, 'no console errors', h.problems.slice(0, 3));
} finally { await h.finish(); }
