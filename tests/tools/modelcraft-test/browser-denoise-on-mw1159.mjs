#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: tools/bimcraft-test/ifc-fixture.mjs
/**
 * browser-denoise-on-mw1159.mjs — MW.1159: "Denoise on" (Automatic, Graphics card, Processor) in the Render dialog of the real lab
 * pages, on a machine with a graphics card. ModelCraft: greyed with the tick off; Processor gives "Denoised on the processor." and
 * asks no graphics device (also after a light mix change and in the render queue); 320 x 200 at 16 samples the processor's picture
 * = the graphics card's; with the denoiser's device switched off, Graphics card keeps the grain and says so, Automatic uses the
 * processor; Stop during a processor denoise keeps the grain; the choice is kept. Then BimCraft and PartCraft.
 *   tools/gpu-remote/run.sh --session mw1159 --lab --timeout 600 -- tools/modelcraft-test/browser-denoise-on-mw1159.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PART = arg('--part', 'all');
const SHOTS = path.join(REPO, 'tmp/shots/denoise-on');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const browser = await launch({ webgl: true, webgpu: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 850 }, locale: 'en-US', acceptDownloads: true });
await ctx.addCookies(labCookie());
// the denoiser's own graphics device is counted, and switched off when window.__noDn is set (the tracer keeps its device)
await ctx.addInitScript(() => {
  try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* */ }
  window.__dnAsked = 0;
  if (window.GPUAdapter) {
    const real = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = function (...a) {
      if (String(new Error().stack).includes('pt-denoise-gpu')) { window.__dnAsked++; if (window.__noDn) return Promise.reject(new Error('switched off by the test')); }
      return real.apply(this, a);
    };
  }
});
const problems = [];
const watch = (page) => { page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon/.test(m.text())) problems.push(m.text()); }); page.on('pageerror', (e) => problems.push('pageerror: ' + e.message)); };
const statusOf = (page) => page.evaluate(() => document.querySelector('[data-render-status]')?.textContent || '');
const finished = (page) => page.waitForFunction(() => /^(Done|Stopped|Could not|Nothing|The high-quality|Render failed)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 300000 });
async function still(page) {
  await page.evaluate(() => { const s = document.querySelector('[data-render-status]'); s.textContent = ''; });
  await page.click('[data-render-go]');
  await finished(page);
  return statusOf(page);
}
const asked = (page) => page.evaluate(() => window.__dnAsked);
const house = (page) => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const url = Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1];
  const M = await import(url);
  const mc = window.modelcraft, m = mc.model;
  m.change('house', (mm) => {
    const solid = (pts, h, color, name) => {
      M.addPolygon(mm.root, pts);
      const f = [...mm.root.faces.keys()].pop();
      M.pushPull(mm.root, f, h);
      const id = mm.makeGroup(mm.root, M.connected(mm.root, [{ t: 'f', id: f }]), 'group', name);
      const d = mm.defs.get(mm.root.insts.get(id).def);
      if (color) for (const fc of d.faces.values()) fc.color = color;
      return d;
    };
    solid(M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 12, 9), 0.25, '#a3a19b', 'Slab');
    solid(M.rectPts([1.5, 1.5, 0.25], [1, 0, 0], [0, 1, 0], 8, 6), 3, null, 'Walls');
    solid([[1.2, 1.2, 3.25], [1.2, 7.8, 3.25], [1.2, 4.5, 5.4]], 8.6, '#9b3f2c', 'Roof');
    solid(M.rectPts([3, 1.45, 0.6], [1, 0, 0], [0, 0, 1], 1.4, 1.6), 0.08, '#4f7fae', 'Window');
    solid(M.rectPts([6.2, 1.45, 0.25], [1, 0, 0], [0, 0, 1], 1.1, 2.2), 0.08, '#5a3d2b', 'Door');
    solid(M.ngonPts([10.8, 2, 0.25], [0, 0, 1], [1, 0, 0], 0.18, 24), 1.6, '#6b4a2f', 'Trunk');
    solid(M.ngonPts([10.8, 2, 1.85], [0, 0, 1], [1, 0, 0], 0.9, 24), 1.8, '#3f7a45', 'Crown');
  });
  mc.cam.fit(m.bbox(), [-0.62, -1, 0.2]);
  mc.view.invalidate();
});


async function openRender(page) {
  await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
  await page.click('[data-export="render"]');
  await page.waitForSelector('[data-render-dialog][open]');
}
const hq = async (page) => { await page.selectOption('[data-render-mode]', 'hq'); await page.selectOption('[data-render-size]', 'view'); await page.selectOption('[data-render-quality]', 'draft'); };

async function modelcraft() {
  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
  await page.waitForFunction(() => !!window.modelcraft?.model);
  await house(page);
  await page.waitForTimeout(300);
  await openRender(page);
  console.log('   ' + await machine(page));
  await hq(page);
  const sel = '[data-render-denoise-on]';
  const opts = await page.$$eval(sel + ' option', (o) => o.map((x) => x.value + '=' + x.textContent));
  ok(opts.join() === 'auto=Automatic,gpu=Graphics card,cpu=Processor' && await page.inputValue(sel) === 'auto', 'the choice: Automatic (start), Graphics card, Processor', opts.join());
  await page.uncheck('[data-render-denoise]');
  ok(await page.isDisabled(sel), 'greyed while the Denoise tick is off');
  await page.check('[data-render-denoise]');
  ok(!(await page.isDisabled(sel)), 'live again with the tick on');
  let s = await still(page);
  ok(/Denoised on the graphics card\./.test(s) && await asked(page) > 0, 'Automatic on this machine: the graphics card, as before', s);

  await page.selectOption(sel, 'cpu');
  await page.evaluate(() => { window.__dnAsked = 0; });
  await page.check('[data-render-light-mix]');
  s = await still(page);
  ok(/Denoised on the processor\./.test(s), 'Processor: "Denoised on the processor." with a graphics card present', s);
  await page.screenshot({ path: path.join(SHOTS, 'mc-processor.png') });
  const stops = await page.$$('[data-render-mix-stops]');
  if (stops.length) {
    const before = await page.evaluate(() => document.querySelector('[data-render-image]').toDataURL?.() || '');
    await stops[0].evaluate((e) => { e.value = '1.5'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(9000);
    ok(await asked(page) === 0 && before !== await page.evaluate(() => document.querySelector('[data-render-image]').toDataURL?.() || ''), 'a light mix change denoises again on the processor (no graphics device asked)', 'asked ' + await asked(page));
  } else ok(false, 'a light group to mix');
  ok(await asked(page) === 0, 'Processor asked the graphics card for no denoiser device');
  await page.uncheck('[data-render-light-mix]');

  // the render queue uses it
  await page.click('[data-render-queue-add]');
  await page.waitForSelector('[data-render-queue-job]');
  await page.click('[data-render-queue-run]');
  await page.waitForSelector('[data-render-queue-job][data-status="done"], [data-render-queue-job][data-status="failed"]', { timeout: 240000 });
  ok(await page.getAttribute('[data-render-queue-job]', 'data-status') === 'done' && await asked(page) === 0, 'the queued picture is denoised on the processor', await page.textContent('[data-render-queue-job]'));
  await page.click('[data-render-queue-clear]');

  // 320 x 200, 16 samples: the processor's picture = the graphics card's
  const cmp = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const base = '/assets/apps/modelcraft/dev/';
    const [PT, L, R] = await Promise.all(['render/render-pt.js', 'render/looks.js', 'render-mc.js'].map((f) => import(Object.entries(map).find(([k]) => k.endsWith(base + f))?.[1] || base + f)));
    const mc = window.modelcraft, out = {};
    for (const on of ['gpu', 'cpu']) {
      const set = L.cleanSettings({ mode: 'hq', quality: 'draft', denoise: true, denoiseOn: on });
      const scene = R.mcScene(mc.model, mc.cam, mc.view.style || {}, set);
      const r = await PT.pathTraceStill(scene, set, { w: 320, h: 200 });
      out[on] = { engine: r.layers.denoiseEngine, lin: r.layers.denoised, acc: r.layers.accum, samples: r.passes };
    }
    const g = out.gpu, c = out.cpu;
    let md = 0, raw = 0;
    for (let i = 0; i < c.lin.length; i++) md = Math.max(md, Math.abs(c.lin[i] - g.lin[i]) / (Math.abs(c.lin[i]) + 0.05));
    for (let i = 0; i < c.acc.length; i++) raw = Math.max(raw, Math.abs(c.acc[i] - g.acc[i]));
    return { md, raw, ge: g.engine, ce: c.engine, n: c.samples };
  }).catch((e) => ({ error: String(e && e.stack || e) }));
  ok(!cmp.error && cmp.ce === 'cpu' && cmp.ge === 'gpu' && cmp.n === 16 && cmp.md < 1e-3, '320 x 200, 16 samples: layers say cpu, the picture matches the graphics card\'s (relative < 1e-3)', JSON.stringify(cmp));

  // the denoiser's device switched off
  await page.evaluate(() => { window.__noDn = true; });
  await page.selectOption(sel, 'gpu');
  s = await still(page);
  ok(/Not denoised: the graphics card could not be used\. Automatic or Processor will denoise it\./.test(s) && !/Denoised on/.test(s) && !!(await page.$('[data-render-image]')), 'Graphics card with no usable device: noisy picture, said in words', s);
  await page.screenshot({ path: path.join(SHOTS, 'mc-nocard.png') });
  await page.selectOption(sel, 'auto');
  s = await still(page);
  ok(/Denoised on the processor\./.test(s), 'Automatic on that machine: the processor', s);
  await page.evaluate(() => { window.__noDn = false; });

  // Stop during a processor denoise
  await page.selectOption(sel, 'cpu');
  await page.selectOption('[data-render-size]', 'hd');
  await page.evaluate(() => { document.querySelector('[data-render-status]').textContent = ''; });
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^Denoising…/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 60000 }).catch(async (e) => { console.log('   status now: ' + await statusOf(page)); throw e; });
  const t0 = Date.now();
  await page.click('[data-render-go]');
  await finished(page);
  s = await statusOf(page);
  ok(/Denoising stopped: the picture keeps its grain\./.test(s) && !/Denoised on/.test(s) && !!(await page.$('[data-render-image]')), 'Stop during a processor denoise: stopped, noisy picture kept', s + ' ' + (Date.now() - t0) + ' ms');
  // a Stop that ended the tracing still denoises; a second Stop ends the denoise
  await page.selectOption('[data-render-quality]', 'best');
  await page.evaluate(() => { document.querySelector('[data-render-status]').textContent = ''; });
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^Path trac|^Sample|\d+ of 256/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 120000 });
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^Denoising…/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 120000 });
  await page.click('[data-render-go]');
  await finished(page);
  s = await statusOf(page);
  ok(/^Stopped/.test(s) && /Denoising stopped/.test(s), 'stop the tracing, then stop its denoise', s);
  await page.selectOption('[data-render-quality]', 'draft');
  await page.selectOption('[data-render-size]', 'view');

  await page.click('[data-render-close]');
  await openRender(page);
  ok(await page.inputValue(sel) === 'cpu', 'the choice is kept when the dialog opens again');
  await page.click('[data-render-close]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.keyboard.press('Control+s')]).catch(() => [null]);
  if (dl) { const f = path.join(SHOTS, 'house.modelcraft'); await dl.saveAs(f); const jj = JSON.parse(fs.readFileSync(f, 'utf8')); ok(jj.view?.render?.denoiseOn === 'cpu', 'the .modelcraft file keeps the choice', JSON.stringify(jj.view?.render?.denoiseOn)); }
  else ok(false, 'the file was saved');
  await page.close();
}

async function other(name, open) {
  const page = await ctx.newPage(); watch(page);
  await open(page);
  await page.waitForSelector('[data-render-dialog][open]');
  await hq(page);
  ok((await page.$$('[data-render-denoise-on] option')).length === 3, name + ': the same choice');
  await page.selectOption('[data-render-denoise-on]', 'cpu');
  await page.evaluate(() => { window.__dnAsked = 0; });
  const s = await still(page);
  ok(/Denoised on the processor\./.test(s) && await asked(page) === 0, name + ': Processor denoises on the processor', s);
  await page.screenshot({ path: path.join(SHOTS, name.toLowerCase() + '.png') });
  await page.close();
}
const bimcraft = () => other('BimCraft', async (page) => {
  const { fixtureIfc } = await import('../bimcraft-test/ifc-fixture.mjs');
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
  await page.setInputFiles('[data-file]', { name: 'render-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({ georef: 'site' })) });
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await page.click('[data-toolbar] [data-render-open]');
});
const partcraft = () => other('PartCraft', async (page) => {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
  await page.waitForFunction(() => !!window.partcraft?.openText, null, { timeout: 60000 });
  const json = await page.evaluate(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Knob');
    const a = S.newSketch(); S.addCircle(a, [0, 0], 20);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 18 });
    return P.toJSON(part);
  });
  await page.evaluate((t) => window.partcraft.openText(t, 'Knob.partcraft.json'), json);
  await page.evaluate(() => window.partcraft.built());
  await page.evaluate(() => { const s = document.querySelector('[data-workspace]'); s.value = 'render'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForSelector('[data-pcrender-all]');
  await page.click('[data-pcrender-all]');
});

try {
  for (const [k, f] of [['mc', modelcraft], ['bim', bimcraft], ['pc', partcraft]]) {
    if (PART !== 'all' && PART !== k) continue;
    try { await f(); } catch (e) { ok(false, k + ' ran to the end', String(e && e.message || e).split('\n').slice(0, 4).join(' | ')); }
  }
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
} finally { await browser.close(); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
