#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-krn-rib-curves.mjs — 0.14 MW.384: a Rib along an arc and a Web around a circle (0.15 MW.714: ribs and webs from splines and ellipses), on the Exact Solids add-on, in the page as
 * it ships (https://getcadcraft.com/lab/partcraft). PC_EXACT=0 (no OpenCascade oracle); the add-on is switched on the way a person's
 * choice is kept. Volumes against hand values (the same arithmetic as test-krn-bodies.mjs).
 *   PC_EXACT=0 node tools/partcraft-test/browser-krn-rib-curves.mjs [--default-kernel]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ARGS = process.argv.slice(2);
export async function run(h) {
  const { page, ok, pc, built, shot, nearRel } = h;
  if (process.env.PC_EXACT !== '0' && !ARGS.includes('--remote')) throw new Error('Run with PC_EXACT=0.');   // (ws11a gets no env; the harness is started with exact: false)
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
    await openText(await bracket('S.addSpline(b, [[10, 60], [30, 25], [60, 10]]);'), 'Spline.partcraft.json');
    await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
    await menu('rib');
    const msg = await pc(() => document.querySelector('[data-status]')?.textContent || '');
    ok(/Exact Solids/.test(msg), `default kernel, a spline sketch: the same message (${msg.slice(0, 90)})`);
    ok(h.problems.every((p) => /status of 429/.test(p)), 'no console errors ' + h.problems.filter((p) => !/status of 429/.test(p)).join(' | '));
    return;
  }
  const R = Math.hypot(70, 15), th = 2 * Math.asin(Math.hypot(35, 35) / 2 / R), seg = R * R / 2 * (th - Math.sin(th)), area = 612.5 - seg;
  ok(nearRel(await vol(), 76000 + area * 3, 1e-7), `More › Rib on an arc (default thickness 3): ${await vol()} = 76000 + (612.5 - ${seg.toFixed(4)}) x 3 = ${(76000 + area * 3).toFixed(6)} ${await results()}`);
  const kk = await pc(() => window.partcraft.regen.krn);
  ok(kk && kk.engine === 'nurbs' && kk.method === 'exact' && !kk.fallback, 'built by the nurbs engine, exact, no fallback');
  const faces = await pc(() => (window.partcraft.regen.faces || []).filter((f) => /\.rib:/.test(f.name)).map((f) => f.type || f.kind));
  ok(faces.length > 0, `the rib's faces: ${JSON.stringify(faces)}`);
  await shot('krn-rib-arc');
  // 0.15 MW.714: Rib and Web from splines and ellipses. Volumes against areas worked out in this file from the sketch's curves.
  const status = () => pc(() => document.querySelector('[data-status]')?.textContent || '');
  const pick = () => pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
  const flip = async () => { await page.getByLabel(/^Flip: fill the other side/).first().click(); await built(); await page.waitForTimeout(500); };
  const shoelace = (p) => Math.abs(p.reduce((acc, q, i) => { const n = p[(i + 1) % p.length]; return acc + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2;
  console.log('\n== rib from a line plus a spline into a rounded wall (Exact Solids)');
  // the corner of the L is rounded: a concave wall of radius 30 about (40, 40)
  const rounded = () => pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Rounded');
    const a = S.newSketch();
    const l1 = S.addLine(a, [0, 0], [100, 0]), l2 = S.addLine(a, l1.p2, [100, 10]), l3 = S.addLine(a, l2.p2, [40, 10]);
    const arc = S.addArc(a, [40, 40], [10, 40], l3.p2);
    const l4 = S.addLine(a, arc.s, [10, 100]), l5 = S.addLine(a, l4.p2, [0, 100]); S.addLine(a, l5.p2, l1.p1);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'front' }], d: 20 });
    const b = S.newSketch(); const l = S.addLine(b, [10, 80], [25, 55]); S.addSpline(b, [l.p2, [45, 30], [80, 10]]);
    P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: b });
    return JSON.stringify(part);
  });
  await openText(await rounded(), 'Rounded.partcraft.json');
  const bodyVol = 40 * (1900 + 900 * (1 - Math.PI / 4));
  ok(nearRel(await vol(), bodyVol, 1e-9), `the bracket with a rounded corner: ${await vol()} = ${bodyVol}`);
  await pick();
  await menu('rib');
  const curve = await pc(async () => { const S = window.partcraft.S, sk = window.partcraft.part.features.find((f, i, a) => i === a.length - 2).sketch; const e = sk.entities.find((x) => x.type === 'spline'); const SPL = await import('/assets/apps/partcraft/dev/sketch-spline.js'); return SPL.tessellate(S.splineCurve(sk, e), 8000); }).catch(() => null);
  const v1 = await vol();
  ok((await results()) === '' && v1 > bodyVol, `More › Rib on a line plus a spline: built, ${v1} (body ${bodyVol.toFixed(3)}) ${await results()}`);
  if (curve) {
    // the rib's area: inside x >= 10, y >= 10 under the chain, less the corner the rounded wall already fills
    const area = shoelace([[10, 10], ...curve.slice().reverse(), [10, 80]]) - 900 * (1 - Math.PI / 4);
    ok(nearRel(v1, bodyVol + area * 3, 1e-6), `its volume is the area under the chain ${area.toFixed(3)} x 3: ${bodyVol + area * 3}`);
  } else console.log('    (the curve module could not be read in the page: the volume is checked in test-rib.mjs)');
  const k1 = await pc(() => window.partcraft.regen.krn);
  ok(k1 && k1.engine === 'smlib' && !k1.fallback, `built by the Exact Solids smlib engine, no fallback (${k1?.method})`);
  const ribFaces = await pc(() => (window.partcraft.regen.faces || []).filter((f) => /\.rib:/.test(f.name)).map((f) => f.type || f.kind));
  ok(ribFaces.length >= 4 && ribFaces.length < 20, `smooth faces: the rib has ${ribFaces.length} faces (${JSON.stringify(ribFaces)}), not one per short piece`);
  await shot('krn-rib-spline');
  await pick(); await flip();
  ok(/never meets the body/.test(await results()), `Flip fills the other side, which nothing closes, and says so: ${(await results()).slice(0, 110)}`);
  await flip();
  ok((await results()) === '' && nearRel(await vol(), v1, 1e-9), `Flip back: the same rib (${await vol()})`);
  console.log('\n== save and reopen');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await h.open();
  await page.waitForFunction(() => window.ccExactSolids, null, { timeout: 60000 });
  await openText(saved, 'Rounded.partcraft.json');
  ok((await results()) === '' && nearRel(await vol(), v1, 1e-9), `reopened: rebuilt the same (${await vol()})`);
  console.log('\n== a chain that crosses itself');
  await openText(await bracket('S.addSpline(b, [[10, 60], [60, 25], [40, 12], [30, 50], [60, 40]]);'), 'Loop.partcraft.json');
  await pick();
  await menu('rib');
  ok(/chain crosses itself/.test(await results()), `refused by name: ${(await results()).slice(0, 120)}`);
  await shot('krn-rib-self');
  console.log('\n== web along an ellipse (Exact Solids)');
  const tray = (draw) => pc((src) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Tray');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    P.addFeature(part, 'shell', { faces: [{ name: ex.id + '.end', at: [50, 30, 20] }], t: 2 });
    const b = S.newSketch(); new Function('S', 'b', src)(S, b);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    return JSON.stringify(part);
  }, draw);
  const simpson = (f, x0, x1, n = 2000) => { const hh = (x1 - x0) / n; let sum = f(x0) + f(x1); for (let i = 1; i < n; i++) sum += (i % 2 ? 4 : 2) * f(x0 + i * hh); return sum * hh / 3; };
  const ell = simpson((u) => Math.hypot(20 * Math.sin(u), 12 * Math.cos(u)), 0, 2 * Math.PI);
  await openText(await tray('S.addEllipse(b, [50, 30], [70, 30], 12);'), 'Ellipse.partcraft.json');
  await pick();
  await menu('web');
  ok(nearRel(await vol(), 23232 + 18 * ell * 3, 1e-6), `More › Web on a whole ellipse, 3 thick: ${await vol()} = 23232 + 18 x ${ell.toFixed(4)} x 3 = ${(23232 + 18 * ell * 3).toFixed(4)} ${await results()}`);
  await shot('krn-web-ellipse');
  const half = simpson((u) => Math.hypot(30 * Math.sin(u), 20 * Math.cos(u)), 0, Math.PI);
  await openText(await tray('S.addEllipse(b, [50, 2], [80, 2], 20, { s: [80, 2], e: [20, 2] });'), 'Half.partcraft.json');
  await pick();
  await menu('web');
  ok(nearRel(await vol(), 23232 + 18 * half * 3, 1e-6), `Web on half an ellipse: ${await vol()} = 23232 + 18 x ${half.toFixed(4)} x 3 = ${(23232 + 18 * half * 3).toFixed(4)} ${await results()}`);
  await openText(await tray('S.addSpline(b, [[2, 20], [30, 40], [70, 20], [98, 40]]);'), 'Spline.partcraft.json');
  await pick();
  await menu('web');
  ok((await results()) === '' && (await vol()) > 23232 + 4000, `Web on a spline across the tray: ${await vol()} ${await results()}`);
  await shot('krn-web-spline');
  console.log(`    status line: ${(await status()).slice(0, 160)}`);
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
  const errs = h.problems.filter((p) => !/status of 429/.test(p));   // the site's rate limit on library calls at page load
  ok(errs.length === 0, `no console errors (${h.problems.length - errs.length} rate-limit lines at page load)` + (errs.length ? ': ' + errs.join(' | ') : ''));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
