#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-krn-rib-curves.mjs — 0.14 MW.384: a Rib along an arc and a Web around a circle, on the Exact Solids add-on, in the page as
 * it ships (https://getcadcraft.com/lab/partcraft). PC_EXACT=0 (no OpenCascade oracle); the add-on is switched on the way a person's
 * choice is kept. Volumes against hand values (the same arithmetic as test-krn-bodies.mjs).
 *   PC_EXACT=0 node tools/partcraft-test/browser-krn-rib-curves.mjs [--default-kernel]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ARGS = process.argv.slice(2);
export async function run(h) {
  const { page, ok, pc, built, shot, nearRel } = h;
  if (process.env.PC_EXACT !== '0') throw new Error('Run with PC_EXACT=0.');
  const DEFAULT = ARGS.includes('--default-kernel');
  await pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, !DEFAULT);
  await h.open();
  if (!DEFAULT) { await page.waitForFunction(() => window.ccExactSolids, null, { timeout: 60000 }); await page.waitForTimeout(1500); }
  const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
  const results = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.status + ' ' + (r.message || '')).join('; '));
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  const openText = async (json, name) => { await pc((a) => window.partcraft.openText(a[0], a[1]), [json, name]); await built(); await page.waitForTimeout(500); };
  const bracket = (draw) => pc((src) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Bracket');
    const poly = (sk, pts) => { let prev = null, first = null; for (let i = 0; i + 1 < pts.length; i++) { prev = S.addLine(sk, prev ? prev.p2 : pts[i], pts[i + 1]); if (!first) first = prev; } S.addLine(sk, prev.p2, first.p1); };
    const a = S.newSketch(); poly(a, [[0, 0], [100, 0], [100, 10], [10, 10], [10, 100], [0, 100]]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'front' }], d: 20 });
    const b = S.newSketch(); new Function('S', 'b', src)(S, b);
    P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: b });
    return JSON.stringify(part);
  }, draw);
  console.log('\n== rib along an arc (Exact Solids)');
  await openText(await bracket('S.addArc(b, [75, 75], [5, 60], [60, 5]);'), 'Bracket.partcraft.json');
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
  await menu('rib');
  if (DEFAULT) {
    ok(/Exact Solids|Exact/.test(await pc(() => document.querySelector('[data-status], .pc-status')?.textContent || document.body.innerText)), 'default kernel: the message says to switch Exact Solids on');
    ok(h.problems.length === 0, 'no console errors' + h.problems.join(' | '));
    return;
  }
  console.log('    DBG', JSON.stringify(await pc(() => ({ f: window.partcraft.part.features.map((x) => x.type), krn: window.partcraft.regen.krn, chip: document.querySelector('.pc-chip[data-krn]')?.textContent, krn: window.partcraft.regen.krn, fb: window.partcraft.regen.krnFallback, res: [...window.partcraft.regen.results].map(([k, r]) => k + ':' + r.status + ':' + (r.message || '')), ls: localStorage.getItem('cc-addons:partcraft'), ex: !!window.ccExactSolids, status: document.querySelector('[data-status]')?.textContent, could: (document.body.innerText.match(/[^\n]*could not[^\n]*/g) || []).slice(0, 3), chipAll: [...document.querySelectorAll('.pc-chip')].map((c) => c.textContent + '/' + c.dataset.krn + '/' + c.title).join(' ; ').slice(0, 400) }))));
  console.log('    PROBS', h.problems.join(' / ').slice(0, 800));
  const R = Math.hypot(70, 15), th = 2 * Math.asin(Math.hypot(35, 35) / 2 / R), seg = R * R / 2 * (th - Math.sin(th)), area = 612.5 - seg;
  ok(nearRel(await vol(), 76000 + area * 3, 1e-7), `More › Rib on an arc (default thickness 3): ${await vol()} = 76000 + (612.5 - ${seg.toFixed(4)}) x 3 = ${(76000 + area * 3).toFixed(6)} ${await results()}`);
  const kk = await pc(() => window.partcraft.regen.krn);
  ok(kk && kk.engine === 'nurbs' && kk.method === 'exact' && !kk.fallback, 'built by the nurbs engine, exact, no fallback');
  const faces = await pc(() => (window.partcraft.regen.faces || []).filter((f) => /\.rib:/.test(f.name)).map((f) => f.type || f.kind));
  ok(faces.length > 0, `the rib's faces: ${JSON.stringify(faces)}`);
  await shot('krn-rib-arc');
  console.log('\n== a spline is refused with its reason');
  await openText(await bracket('S.addSpline(b, [[10, 60], [30, 25], [60, 10]]);'), 'Spline.partcraft.json');
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
  await menu('rib');
  const noRib = await pc(() => !window.partcraft.part.features.some((f) => f.type === 'rib'));
  const stat = await pc(() => document.querySelector('[data-status]')?.textContent || '');
  ok(noRib && /Draw the rib/.test(stat), `a sketch with only a spline makes no rib; the status says what a rib needs: ${stat.slice(0, 80)}`);
  console.log('\n== web around a circle (Exact Solids)');
  await openText(await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Tray');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    P.addFeature(part, 'shell', { faces: [{ name: ex.id + '.end', at: [50, 30, 20] }], t: 2 });
    const b = S.newSketch(); S.addCircle(b, [50, 30], 10);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    return JSON.stringify(part);
  }), 'Tray.partcraft.json');
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
  await menu('web');
  ok(nearRel(await vol(), 23232 + 18 * Math.PI * (11.5 ** 2 - 8.5 ** 2), 1e-8), `More › Web on a circle (3 mm, centered: r 8.5 to 11.5): ${await vol()} = 23232 + 18 pi (11.5² - 8.5²) ${await results()}`);
  await shot('krn-web-circle');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
