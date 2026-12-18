#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-loft-cross.mjs — MW.920 in https://getcadcraft.com/lab/partcraft with Exact Solids on: a good loft builds; a loft to a
 * figure-eight outline is refused with "Section 2 crosses itself" and a ring at the crossing; the fixed sketch builds.
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/partcraft-test/browser-loft-cross.mjs
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok, pc, built, shot, nearRel } = h;
const status = async () => (await h.statusText()) || '';
const menuBtn = (cmd) => page.evaluate((c) => { const b = document.querySelector(`[data-features-menu] [data-cmd="${c}"]`); return b ? { disabled: b.disabled, notBuilt: b.hasAttribute('data-not-built'), title: b.title } : null; }, cmd);
const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); await page.waitForTimeout(250); };
const count = () => pc(() => window.partcraft.part.features.length);
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const lastResult = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { type: f.type, status: r?.status, message: r?.message || '', krn: window.partcraft.regen.krn || null }; });
const props = () => page.evaluate(() => document.querySelector('[data-props]')?.textContent || '');
const openPart = async (build) => {
  await pc(() => window.partcraft.selectFeature(null));
  const json = await pc(build);
  await pc((t) => window.partcraft.openText(t, 'Swept.partcraft.json'), json);
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(150);
};
const frustum = () => {
  const { P, S } = window.partcraft, part = P.newPart('Frustum');
  const a = S.newSketch(); S.addRect(a, [-20, -20], [20, 20]);
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
  const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 30 });
  const b = S.newSketch(); S.addRect(b, [-10, -10], [10, 10]);
  P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: b });
  return JSON.stringify(part);
};
try {
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 });
  await page.waitForTimeout(3000);
  console.log('    add-on on: ' + await pc(() => !!window.ccExactSolids?.on));
  console.log('\n== a good loft');
  await openPart(frustum);
  await menu('loft');
  await page.waitForFunction(() => !!window.partcraft.regen.krn, null, { timeout: 60000 }).catch(() => {});
  let r = await lastResult();
  console.log('    ' + JSON.stringify(r) + ' problems: ' + h.problems.join(' | ').slice(0, 600));
  ok(r.type === 'loft' && r.status === 'ok' && !r.krn?.fallback && nearRel(await vol(), 28000, 1e-6), `frustum: ${r.status} ${r.message}, volume ${await vol()}`);
  console.log('\n== MW.920: a loft section that crosses itself');
  await openPart(() => {
    const { P, S } = window.partcraft, part = P.newPart('Eight');
    const a = S.newSketch(); S.addRect(a, [-20, -20], [20, 20]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 30 });
    const b = S.newSketch(), c = [[-10, -10], [10, 10], [10, -10], [-10, 10]];
    c.forEach((q, i) => S.addLine(b, q, c[(i + 1) % 4]));
    P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: b });
    return JSON.stringify(part);
  });
  const ring = () => pc(() => { const k = [...window.partcraft.view.overlays.keys()].filter((x) => x.startsWith('cross:')); const m = k.length ? window.partcraft.view.overlays.get(k[0]) : null; return { n: k.length, o: m?.userData.ring.o || null, visible: !!m?.visible }; });
  await menu('loft');
  r = await lastResult();
  ok(r.status === 'error' && /^Section 2 crosses itself/.test(r.message), `the step says: "${r.message}" (${r.status})`);
  let mk = await ring();
  ok(mk.n === 1 && mk.visible && Math.abs(mk.o[0]) < 1e-9 && Math.abs(mk.o[1] - 30) < 1e-9 && Math.abs(mk.o[2]) < 1e-9, `a red ring at the crossing: ${JSON.stringify(mk)}`);
  const titles = await page.evaluate(() => [...document.querySelectorAll('[title*="crosses itself"], [data-bs-original-title*="crosses itself"]')].length);
  ok(titles > 0, `the history row carries the message (${titles}); status "${await status()}"`);
  await shot('krn-loft-eight');
  const sketchId = await pc(() => window.partcraft.part.features[2].id);
  await pc((id) => window.partcraft.editSketch(id), sketchId);
  await page.waitForTimeout(900);
  mk = await ring();
  ok(mk.n === 1, `while its sketch is open the ring stays (${mk.n})`);
  await shot('krn-loft-eight-sketch');
  await pc(() => { window.partcraft.exitSketch(); }); await built();
  const fixed = await pc(() => {
    const p = window.partcraft, { S } = p, part = JSON.parse(JSON.stringify(p.part));
    const sk = S.newSketch(); S.addRect(sk, [-10, -10], [10, 10]);
    part.features[2].sketch = sk;
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Fixed.partcraft.json'), fixed); await built(); await page.waitForTimeout(300);
  r = await lastResult(); mk = await ring();
  ok(r.type === 'loft' && r.status === 'ok' && !r.krn.fallback && nearRel(await vol(), 28000, 1e-6), `the sketch fixed, the loft builds: ${r.status} ${r.message}, volume ${await vol()}`);
  ok(mk.n === 0, `and the ring is gone (${mk.n})`);

  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(!bad.length, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
} catch (err) { console.log('    problems: ' + h.problems.join(' | ').slice(0, 900)); await h.failed(err); }
await h.finish();
