#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-glow.mjs — 0.16 MW.1127 in PartCraft's Render workspace on /lab/partcraft: the Glowing finish and its brightness. A part with
 * the Glowing finish: the brightness field (cd/m²) and the fast-mode line appear; the choice is kept on the part; a fast picture shows the part
 * bright; one high-quality picture at a low and at a high brightness: the whole picture is brighter with the higher number (the ground
 * and sky around the part are lit by it).
 *   tools/gpu-remote/run.sh --session mw1127p --lab --timeout 600 -- tools/partcraft-test/browser-mw-glow.mjs
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = cliArgs();
const out = process.argv.includes('--out') ? args.out : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/shots/mw-glow-pc');
const h = await startHarness({ state: args.state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const state = (fn, a) => page.evaluate(`(${fn})(window.partcraft.WS.getWorkspace('render')._state, ${JSON.stringify(a ?? null)})`);
const stats = () => page.evaluate(async () => {
  const img = document.querySelector('[data-pcrender-image]'); await img.decode();
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0, mx = 0;
  for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; s += l; if (l > mx) mx = l; }
  const W = c.width, H = c.height, mid = g.getImageData(Math.floor(W * 0.45), Math.floor(H * 0.45), Math.ceil(W * 0.1), Math.ceil(H * 0.1)).data; let m = 0;
  for (let i = 0; i < mid.length; i += 4) m += 0.2126 * mid[i] + 0.7152 * mid[i + 1] + 0.0722 * mid[i + 2];
  return { mean: s / (d.length / 4), max: mx, mid: m / (mid.length / 4) };
});
const renderNow = async (timeout = 300000) => {
  await state((S) => { S.last = null; });
  await page.click('[data-pcrender-go]');
  await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return S.last && !S.running && document.querySelector('[data-pcrender-save]'); }, null, { timeout });
  return stats();
};
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Lamp');
    const a = S.newSketch(); S.addCircle(a, [0, 0], 20);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    part.material = { name: 'ABS', density: 1.05 };
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Lamp.partcraft.json'), json);
  await pc(() => window.partcraft.built());
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcrender-finish]');
  ok(await page.$$eval('[data-pcrender-finish] option', (o) => o.some((x) => x.value === 'glowing' && x.textContent === 'Glowing')), 'the finish list has Glowing');
  ok(!(await page.isVisible('[data-pcrender-glow]')), 'no brightness field for another finish');
  await page.selectOption('[data-pcrender-finish]', 'glowing');
  await page.waitForSelector('[data-pcrender-glow]');
  ok((await page.inputValue('[data-pcrender-glow]')) === '1500' && /high-quality render only/.test(await page.textContent('[data-pcrender-part]')), 'Glowing shows the brightness at 1,500 and the fast-mode line');
  await page.fill('[data-pcrender-glow]', '300'); await page.dispatchEvent('[data-pcrender-glow]', 'change');
  await page.waitForFunction(() => window.partcraft.part.studies?.render?.glow === 300);
  ok(true, 'the brightness 300 is kept on the part (studies.render.glow)');
  await page.selectOption('[data-pcrender-lighting]', 'softbox'); await page.selectOption('[data-pcrender-quality]', 'draft');
  await state((S) => { S.override = { w: 160, h: 110 }; });
  const fast = await renderNow(120000);
  console.log('  info fast: mean ' + fast.mean.toFixed(1) + ' middle ' + fast.mid.toFixed(1) + ' max ' + fast.max.toFixed(0));
  ok(fast.mid > 150, 'fast: the glowing part is drawn bright', 'middle ' + fast.mid.toFixed(1));
  await shot('mw1127-pc-fast');
  await page.click('[data-pcrender-close]').catch(() => {});
  if (!process.argv.includes('--fast-only')) {
  await page.selectOption('[data-pcrender-lighting]', 'dark-studio');
  await page.selectOption('[data-pcrender-engine]', 'hq'); await page.waitForSelector('[data-pcrender-minutes]'); await page.selectOption('[data-pcrender-minutes]', '1');
  await state((S) => { S.override = { w: 200, h: 140 }; });
  const lo = await renderNow();
  console.log('  info hq, 300: mean ' + lo.mean.toFixed(1) + ' middle ' + lo.mid.toFixed(1));
  await shot('mw1127-pc-hq-300');
  await page.click('[data-pcrender-close]').catch(() => {});
  await page.fill('[data-pcrender-glow]', '10000'); await page.dispatchEvent('[data-pcrender-glow]', 'change');
  await page.waitForFunction(() => window.partcraft.part.studies?.render?.glow === 10000);
  const hi = await renderNow();
  console.log('  info hq, 10000: mean ' + hi.mean.toFixed(1) + ' middle ' + hi.mid.toFixed(1));
  await shot('mw1127-pc-hq-10000');
  ok(hi.mean > lo.mean + 3, 'high quality: the picture is brighter at 10,000 than at 300', lo.mean.toFixed(1) + ' → ' + hi.mean.toFixed(1));
  }
  const bad = h.problems.filter((p) => !/GPU stall|WebGL.*performance|GL Driver Message|429/i.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 5).join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
