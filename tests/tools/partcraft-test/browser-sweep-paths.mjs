#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sweep-paths.mjs — MW.943: Sweep along splines, closed paths and paths in space, with the orientation choices, in
 * https://getcadcraft.com/lab/partcraft with the Exact Solids add-on switched on. The older sweeps are browser-krn-sweeploft.mjs.
 *
 *   node tools/partcraft-test/browser-sweep-paths.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok, pc, built, shot, nearRel } = h;
const PI = Math.PI;
const lastResult = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { type: f.type, status: r?.status, message: r?.message || '', krn: window.partcraft.regen.krn || null }; });
const openPart = async (build) => {
  const t0 = Date.now();
  await pc(() => window.partcraft.selectFeature(null));
  const json = await pc(build);
  await pc((t) => Promise.race([window.partcraft.openText(t, 'Swept.partcraft.json'), new Promise((_, no) => setTimeout(() => no(new Error('open did not finish: ' + document.querySelector('dialog[open]')?.textContent)), 30000))]), json);
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  console.log(`    (opened and built in ${Date.now() - t0} ms)`);
};
const loftId = () => pc(() => window.partcraft.part.features.at(-1).id);
let r;

try {
  console.log('\n== switching Exact Solids on');
  await page.click('[data-kernel]');
  await page.getByRole('menuitem', { name: /Exact Solids/ }).or(page.locator('button, a, li', { hasText: /^\s*Exact Solids\s*$/ })).first().click();
  await page.waitForFunction(() => !!window.ccExactSolids && window.partcraft.regen.krn, null, { timeout: 90000 });
  await built();
  console.log('\n== splines, closed and 3D paths, orientations (MW.943)');
  const stats = () => pc(() => { const g = window.partcraft.regen; return { bodies: g.bodies?.length, volume: g.stats?.volume }; });
  // the drawn mesh's box, of all of it or of the part beyond x
  const box3 = (from = -1e9) => pc((x0) => { const P = window.partcraft.regen.mesh.positions, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) { if (P[i] < x0) continue; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } } return { lo, hi }; }, from);
  const lastSweep = async () => pc((id) => window.partcraft.selectFeature(id), await loftId());
  const choose = async (label, value) => { await page.locator('[data-props] select:visible').filter({ has: page.locator(`option[value="${value}"]`) }).last().selectOption(value); await built(); await page.waitForTimeout(400); r = await lastResult(); };
  // 1a. a circle along a 3D spline (a Surfaces curve), ticked in the panel
  await openPart(() => {
    const { P, S } = window.partcraft, part = P.newPart('Rail');
    const a = S.newSketch(); S.addCircle(a, [0, 0], 5);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'right' }, sketch: a });
    part.studies = { nurbs: { format: 'cadcraft-nurbs', version: 1, items: [{ id: 'c1', kind: 'curve', name: 'Rail', curve: { deg: 3, knots: [0, 0, 0, 0, 1, 2, 2, 2, 2], cvs: [[0, 0, 0], [40, 0, 0], [70, 40, 10], [90, 60, 50], [110, 60, 90]] } }] } };
    P.addFeature(part, 'sweep', { sketch: s1.id, path: [] });
    return JSON.stringify(part);
  });
  await lastSweep();
  await page.locator('[data-props] label:visible', { hasText: 'Surfaces curve: Rail' }).locator('input').check();
  await built(); await page.waitForTimeout(500);
  r = await lastResult();
  let st = await stats();
  ok(r.status === 'ok' && !r.krn.fallback && st.bodies === 1 && st.volume > 9000, `circle along a 3D spline: ${r.status} ${r.message}, ${JSON.stringify(st)}`);
  await shot('krn-sweep-3dspline');
  // 1b. a closed rectangle with rounded corners
  await openPart(() => {
    const { P, S } = window.partcraft, part = P.newPart('Ring');
    const a = S.newSketch(); S.addCircle(a, [60, 0], 5);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'right' }, sketch: a });
    const b = S.newSketch(), R = 20, W = 100, H = 60;
    S.addLine(b, [-W + R, -H], [W - R, -H]); S.addArc(b, [W - R, -H + R], [W - R, -H], [W, -H + R]);
    S.addLine(b, [W, -H + R], [W, H - R]); S.addArc(b, [W - R, H - R], [W, H - R], [W - R, H]);
    S.addLine(b, [W - R, H], [-W + R, H]); S.addArc(b, [-W + R, H - R], [-W + R, H], [-W, H - R]);
    S.addLine(b, [-W, H - R], [-W, -H + R]); S.addArc(b, [-W + R, -H + R], [-W, -H + R], [-W + R, -H]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b });
    P.addFeature(part, 'sweep', { sketch: s1.id, path: [{ sketch: s2.id }] });
    return JSON.stringify(part);
  });
  r = await lastResult(); st = await stats();
  ok(r.status === 'ok' && !r.krn.fallback && st.bodies === 1 && nearRel(st.volume, 25 * PI * (480 + 40 * PI), 1e-6), `closed rounded rectangle: one ring, ${JSON.stringify(st)} ${r.message}`);
  await shot('krn-sweep-ring');
  // 2a. a rising spiral, Fixed up
  await openPart(() => {
    const { P, S } = window.partcraft, part = P.newPart('Stair');
    const a = S.newSketch(); S.addRect(a, [24, -2], [36, 2]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const h = P.addFeature(part, 'helix', { radius: 30, pitch: 20, turns: 2, by: 'turns', axis: { kind: 'world', axis: 'y' } });
    P.addFeature(part, 'sweep', { sketch: s1.id, path: [], helix: h.id });
    return JSON.stringify(part);
  });
  await lastSweep();
  await choose('orientation', 'binormal');
  let bx = await box3(); st = await stats();
  const turnLen = 2 * PI * 30 * 2;
  ok(r.status === 'ok' && !r.krn.fallback && st.bodies === 1 && nearRel(st.volume, 48 * turnLen, 2e-3) && Math.abs(bx.lo[1] + 2) < 0.02 && Math.abs(bx.hi[1] - 42) < 0.02 && Math.abs(bx.hi[0] - 36) < 0.05, `Fixed up on a rising spiral stays level: y ${bx.lo[1].toFixed(3)} .. ${bx.hi[1].toFixed(3)}, x to ${bx.hi[0].toFixed(3)}, ${JSON.stringify(st)} ${r.message}`);
  await shot('krn-sweep-fixedup');
  // 2b. a guide that swings from above the path to beside it: the flat profile leans after it
  await openPart(() => {
    const { P, S } = window.partcraft, part = P.newPart('Lean');
    const a = S.newSketch(); S.addRect(a, [-2, -6], [2, 6]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'right' }, sketch: a });
    const b = S.newSketch(); S.addLine(b, [0, 0], [100, 0]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    const g = S.newSketch(); S.addLine(g, [0, 21.213203435596427], [100, -21.213203435596427]);
    P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 15, 15], n: [0, Math.SQRT1_2, Math.SQRT1_2] }, sketch: g });
    P.addFeature(part, 'sweep', { sketch: s1.id, path: [{ sketch: s2.id }] });
    return JSON.stringify(part);
  });
  await lastSweep();
  const flatEnd = await box3(99.9);
  await choose('orientation', 'guide');
  await lastSweep();
  const gs = await pc(() => window.partcraft.part.features.filter((f) => f.type === 'sketch').at(-1).id);
  await choose('guide', gs);
  const leanEnd = await box3(99.9), ext = (b) => [b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]];
  ok(r.status === 'ok' && !r.krn.fallback && ext(flatEnd)[0] > 11.9 && ext(leanEnd)[1] > 11.9 && ext(leanEnd)[0] < 4.1, `Guide leans the profile: end size y,z ${ext(flatEnd).map((v) => v.toFixed(2))} without, ${ext(leanEnd).map((v) => v.toFixed(2))} with (${r.status} ${r.message})`);
  await shot('krn-sweep-guide');
  // 3. a bend tighter than the profile: named, with the place ringed
  await openPart(() => {
    const { P, S } = window.partcraft, part = P.newPart('Tight');
    const a = S.newSketch(); S.addCircle(a, [0, 0], 8);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'right' }, sketch: a });
    const b = S.newSketch(); S.addLine(b, [0, 0], [50, 0]); S.addArc(b, [50, 5], [50, 0], [55, 5]); S.addLine(b, [55, 5], [55, 60]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    P.addFeature(part, 'sweep', { sketch: s1.id, path: [{ sketch: s2.id }] });
    return JSON.stringify(part);
  });
  r = await lastResult();
  const ringed = await pc(() => !!window.partcraft.regen.results.get(window.partcraft.part.features.at(-1).id)?.at);
  ok(r.status === 'error' && /runs into itself.*mm along the path at/.test(r.message) && ringed, `tight bend: "${r.message}", place ringed ${ringed}`);
  await shot('krn-sweep-tight');

  ok(!h.problems.length, 'no page errors: ' + h.problems.join(' | '));
  await h.finish();
} catch (e) {
  await h.failed(e);
  await h.finish();
}
