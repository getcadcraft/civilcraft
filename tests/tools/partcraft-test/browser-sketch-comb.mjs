#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sketch-comb.mjs — the sketch curvature comb (0.14 MW.535) in the lab page https://getcadcraft.com/lab/partcraft, by real clicks:
 * a five-point spline, Show curvature comb, a point dragged, the tightest bend's radius against a three-point circle, a radius limit
 * above it (warning color, status counts one curve), the two sliders (also in the Surfaces panel), save and reload.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-sketch-comb.mjs [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const S = await import(path.join(DEV, 'sketch.js'));
  const SP = await import(path.join(DEV, 'sketch-spline.js'));
  const N = await import(path.join(DEV, 'nurbs/index.js'));
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(60); };
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.type === 'sketch').sketch)));
  const info = () => pc(() => { const r = window.partcraft.editor.combInfo; return r && { n: r.curves.length, kMax: r.kMax, rMin: r.rMin, broken: r.broken, scale: r.scale, pts: r.curves[0]?.pts.length, rAt: r.curves[0]?.at.r, atP: r.curves[0]?.at.p, broke: r.curves[0]?.broke.length }; });
  // pixels of the comb color (teeth and tip line) and of the warning color on the sketch canvas
  const pixels = () => pc(() => { const c = window.partcraft.editor.canvas, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let comb = 0, warn = 0; for (let i = 0; i < d.length; i += 4) { const [r, gg, b] = [d[i], d[i + 1], d[i + 2]]; if (d[i + 3] < 100) continue; if (Math.abs(r - 194) < 40 && gg < 90 && Math.abs(b - 91) < 50) comb++; else if (r > 200 && gg > 110 && gg < 200 && b < 90) warn++; } return { comb, warn }; });
  const status = () => page.textContent('[data-status]');
  const slider = async (key, v) => pc(([key, v]) => { const i = document.querySelector(`[data-comb-slider="${key}"]`); i.value = String(v); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }, [key, v]);

  console.log('\n== sketch curvature comb: a spline through five points');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.click('[data-plane="front"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 20, cy: 8, s: 14 }));
  await page.keyboard.press('b');
  const Q = [[0, 0], [10, 14], [20, 4], [30, 16], [40, 0]];
  for (const q of Q) await clickSk(q);
  await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  await page.keyboard.press('s');
  let sk = await sketch();
  ok(sk.entities.some((e) => e.type === 'spline' && e.pts.length === 5), 'a fit spline of five points');
  ok((await info()) === null, 'no comb until it is switched on');
  const before = await pixels();

  await page.waitForSelector('[data-comb-on]');
  await page.check('[data-comb-on]'); await page.waitForTimeout(250);
  let i1 = await info(), px = await pixels();
  ok(i1 && i1.n === 1 && i1.kMax > 0 && px.comb > before.comb + 100, `Show curvature comb: teeth and a tip line are drawn (${px.comb} comb-colored pixels, was ${before.comb}); ${/comb/i.test(await status()) ? 'status: ' + (await status()).trim() : ''}`);
  await shot('comb-on');

  // drag a middle point: the comb follows
  { const [x0, y0] = await sk2page([20, 4]), [x1, y1] = await sk2page([20, 12]); await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x0, (y0 + y1) / 2); await page.mouse.move(x1, y1); await page.mouse.up(); await page.waitForTimeout(200); }
  const i2 = await info();
  ok(i2 && Math.abs(i2.kMax - i1.kMax) > 1e-6 * i1.kMax, `a point dragged: the comb follows (largest curvature ${i1.kMax.toFixed(5)} → ${i2.kMax.toFixed(5)})`);

  // the radius at the tightest point against a three-point circle on the saved curve
  sk = await sketch();
  const e = sk.entities.find((x) => x.type === 'spline'), cu = S.splineCurve(sk, e), u0 = SP.closestParam(cu, i2.atP), hh = 1e-3;
  const [p0, p1, p2] = [u0 - hh, u0, u0 + hh].map((u) => SP.pointAt(cu, u));
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const R = d(p0, p1) * d(p1, p2) * d(p0, p2) / (2 * Math.abs((p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0])));
  ok(Math.abs(R - i2.rAt) < 5e-4 * R, `the tightest bend: radius ${i2.rAt.toFixed(4)} mm, a three-point circle there gives ${R.toFixed(4)} mm`);
  ok(/R\s?\d/.test(await pc(() => document.querySelector('[data-comb-note]')?.textContent || '').then((t) => t.replace('Tightest bend: radius ', 'R '))), 'the panel says the radius: ' + await pc(() => document.querySelector('[data-comb-note]')?.textContent));

  // radius limit above the value
  await page.fill('[data-comb-limit]', String(Math.ceil(i2.rAt * 1.5 * 100) / 100)); await page.press('[data-comb-limit]', 'Enter'); await page.dispatchEvent('[data-comb-limit]', 'change'); await page.waitForTimeout(300);
  const i3 = await info(), p3 = await pixels();
  ok(i3.broken === 1 && i3.broke > 0 && p3.warn > 20, `a limit above the radius: the stretch is in the warning color (${p3.warn} pixels), ${i3.broken} curve counted`);
  ok(/1 curve bends/i.test(await status()), 'the status bar counts one curve: "' + (await status()).trim() + '"');
  await shot('comb-limit');

  // the two sliders
  const s0 = i3.scale, n0 = i3.pts;
  await slider('len', 0.3); await slider('dens', 140); await page.waitForTimeout(250);
  const i4 = await info();
  ok(i4.scale > s0 * 2.5 && i4.pts > n0 * 1.5, `Tooth length 30 % and Density 140: teeth longer (×${(i4.scale / s0).toFixed(2)}) and more of them (${n0} → ${i4.pts})`);
  ok((await pc(() => window.partcraft.part.combView))?.len === 0.3, 'kept on the part: ' + JSON.stringify(await pc(() => window.partcraft.part.combView)));

  // Surfaces panel: the same two settings change its comb
  await tool('exit-sketch'); await page.waitForTimeout(300);
  const { doc } = N.doc.add(N.doc.newDoc(), 'curve', N.curve.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 20, 0, 2.5), { name: 'Arc' });
  await pc(([j]) => window.partcraft.setWorkspace('surfaces') && 0, [0]);
  await pc(([j]) => window.partcraft.surfaces.receive(JSON.parse(j), 'comb test'), [JSON.stringify(doc)]);
  await page.waitForSelector('[data-nurbs-comb]');
  await page.check('[data-nurbs-comb]'); await page.waitForTimeout(300);
  ok(await page.locator('input[data-nurbs-comb="len"]').count() === 1 && await page.locator('input[data-nurbs-comb="dens"]').count() === 1, 'the Surfaces panel shows the two sliders');
  ok((await pc(() => document.querySelector('input[data-nurbs-comb="len"]').value)) === '0.3' && (await pc(() => document.querySelector('input[data-nurbs-comb="dens"]').value)) === '140', 'with the values set in the sketch');
  const teeth = () => pc(async () => { const m = await import('/assets/apps/partcraft/dev/surfaces-pc.js'); let n = 0; for (const o of m._state.display.extra.children) if (o.isLineSegments) n += o.geometry.attributes.position.count / 2; return n; });
  const t1 = await teeth();
  await pc(() => { const i = document.querySelector('input[data-nurbs-comb="dens"]'); i.value = '40'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForTimeout(300);
  const t2 = await teeth();
  ok(t1 > 0 && t2 > 0 && t1 > t2 * 2, `Density in the Surfaces panel changes its comb (${t1} → ${t2} comb segments)`);
  await shot('comb-surfaces');

  // save and reload
  await pc(() => window.partcraft.setWorkspace('design'));
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const j = JSON.parse(text);
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'comb.partcraft.json'), text);
  await built();
  const back = await pc(() => ({ cm: window.partcraft.part.features.find((f) => f.type === 'sketch').sketch.comb, v: window.partcraft.part.combView }));
  ok(back.cm?.on === true && Math.abs(back.cm.limit - j.features[0].sketch.comb.limit) < 1e-12 && back.v?.len === 0.3 && back.v?.dens === 40 && j.version >= 1, `saved and reloaded: comb on, limit ${back.cm?.limit}, length ${back.v?.len}, density ${back.v?.dens}`);
  await pc(() => window.partcraft.editSketch?.(window.partcraft.part.features.find((f) => f.type === 'sketch').id));
  await page.waitForFunction(() => window.partcraft.mode === 'sketch', null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  const i5 = await info();
  ok(i5 && i5.broken === 1 && i5.n === 1, 'opened again: the comb shows with the limit as left');
  const problems = h.problems.filter((p) => !/status of 429/.test(p));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
