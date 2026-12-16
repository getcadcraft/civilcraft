#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 240
/**
 * browser-outlines-exact.mjs — MW.387 on the page (the shipped mesh kernel; with the developer override for the test-only exact kernel the feature answers
 * 'not built yet', as the Coil does, brep.js): a part that holds Solid from outlines builds, the body is the right one
 * (a circle on top and a triangle on the front: the cone-like wedge against its closed-form volume), and the same with an outline plane turned
 * 45 degrees (the length rule for planes that are not square; the body against the hand-made Extrude + Intersect volume 7626).
 *   node tools/partcraft-test/browser-outlines-exact.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
const R = 10, H = 15;
const onPlane = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
const base = (name) => ({ kind: 'base', name });
const open = async (part) => { await page.keyboard.press('Escape'); await pc((t) => window.partcraft.openText(t, 'Outlines.partcraft.json'), P.toJSON(part)); await built(); await pc(() => { window.partcraft.view.setView?.('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(800); };
const info = () => pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.type === 'outlines'); const r = w.regen.results.get(f.id); return { exact: w.useExact, status: r.status, message: r.message || '', volume: w.regen.stats?.volume ?? null, bodies: w.regen.stats?.bodies ?? null }; });
try {
  console.log('\n== wedge: a circle on top, a triangle on the front');
  const part = P.newPart('Wedge'); part.resolution = 256;
  const a = onPlane(part, base('top'), (sk) => S.addCircle(sk, [0, 0], R));
  const b = onPlane(part, base('front'), (sk) => { S.addLine(sk, [-R, 0], [R, 0]); S.addLine(sk, [R, 0], [0, H]); S.addLine(sk, [0, H], [-R, 0]); });
  P.addFeature(part, 'outlines', { sketches: [a.id, b.id], op: 'add' });
  await open(part);
  let i = await info();
  ok(i.exact === false, 'the shipped mesh kernel is the one running');
  ok(i.status === 'ok', 'the part with Solid from outlines still builds: ' + i.status + ' ' + i.message);
  const area = (x) => 2 * (x * Math.sqrt(Math.max(0, R * R - x * x)) + R * R * Math.asin(Math.min(1, x / R)));
  let want = 0; const N = 20000; for (let k = 0; k < N; k++) want += area(R * (1 - (k + 0.5) / N)) * (H / N);
  ok(i.volume && Math.abs(i.volume - want) / want < 0.01, `its volume ${i.volume?.toFixed(1)} is within 1 % of the closed form ${want.toFixed(1)}`);
  ok(i.bodies === 1, 'one body');
  await shot('oe-1-wedge');

  console.log('\n== an outline plane turned 45 degrees');
  const part2 = P.newPart('Turned'); part2.resolution = 256;
  const c = onPlane(part2, base('top'), (sk) => S.addCircle(sk, [0, 0], 10));
  const pl = P.addFeature(part2, 'plane', { mode: 'angle', planes: [base('front')], axis: { kind: 'world', axis: 'x' }, angle: 45, flip: false });
  const d = onPlane(part2, { kind: 'ref', feature: pl.id }, (sk) => S.addRect(sk, [-6, -12], [6, 12]));
  P.addFeature(part2, 'outlines', { sketches: [c.id, d.id], op: 'add' });
  await open(part2);
  i = await info();
  ok(i.status === 'ok', 'builds: ' + i.status + ' ' + i.message);
  ok(i.volume && Math.abs(i.volume - 7626) / 7626 < 0.01, `volume ${i.volume?.toFixed(0)} agrees with the hand-made body, 7626 within 1 %`);
  await shot('oe-2-turned');
  // 0.15: the same part with the Exact Solids add-on on: krn-build.js builds it (no fall back to the mesh kernel), same volume, Undo and save keep it
  console.log('\n== Exact Solids add-on on: the wedge is built by the exact kernel');
  await pc(() => { const k = 'cc-addons:partcraft', q = JSON.parse(localStorage.getItem(k) || '{}'); q.on = { ...(q.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(q)); });
  await h.open();
  await page.waitForFunction(() => window.ccExactSolids?.on, null, { timeout: 60000 }).catch(() => {});
  ok(await pc(() => !!window.ccExactSolids?.on), 'the Exact Solids add-on is on');
  await open(part);
  await page.waitForTimeout(1500); await built();
  const ex = await pc(() => { const w = window.partcraft, f = w.part.features.find((x) => x.type === 'outlines'), r = w.regen.results.get(f.id); return { krn: w.regen.krn, status: r.status, message: r.message || '', volume: w.regen.stats?.volume ?? null, chip: document.querySelector('.pc-chip[data-krn]')?.dataset.krn || '' }; });
  ok(ex.krn && ex.krn.engine && ex.krn.method === 'exact' && !ex.krn.fallback, 'built by the exact kernel, no fallback: ' + JSON.stringify({ k: ex.krn && { e: ex.krn.engine, m: ex.krn.method, fb: ex.krn.fallback }, chip: ex.chip }));
  ok(ex.status === 'ok', 'the step is ok: ' + ex.message);
  ok(ex.volume && Math.abs(ex.volume - want) / want < 0.005, `exact volume ${ex.volume?.toFixed(1)} within 0.5 % of the closed form ${want.toFixed(1)}`);
  await shot('oe-3-exact');
  await open(part2);
  await page.waitForTimeout(1500); await built();
  const ex2 = await pc(() => ({ krn: window.partcraft.regen.krn, volume: window.partcraft.regen.stats?.volume ?? null }));
  ok(ex2.krn && !ex2.krn.fallback && ex2.volume && Math.abs(ex2.volume - 7626) / 7626 < 0.01, `the 45 degree plane on the exact kernel: ${ex2.volume?.toFixed(0)} vs 7626, fallback ${JSON.stringify(ex2.krn?.fallback || null)}`);
  const noisy = h.problems.filter((p) => !/429/.test(p));
  ok(noisy.length === 0, 'no console errors' + (noisy.length ? ': ' + noisy.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
