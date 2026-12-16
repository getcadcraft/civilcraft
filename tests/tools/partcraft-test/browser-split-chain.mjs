#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-split-chain.mjs — MW.715 on the page (/lab/partcraft, Exact Solids on, no OpenCascade): a Split along a sketched chain of
 * lines or a spline, picked in the Split panel: both pieces, one side, a depth, the refusal for an end inside, save and open again.
 *   tools/gpu-remote/run.sh --session mw715 --lab -- tools/partcraft-test/browser-split-chain.mjs     (or here: node <this file>)
 */
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; p.off = { ...(p.off || {}), print3d: 'user' }; delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage(), problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = async () => { await pc(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await pc(() => window.partcraft.built()); await page.waitForTimeout(250); };
const shot = async (name) => { try { await page.screenshot({ path: `tmp/shots/mw715/${name}.png` }); } catch { /* shots are a bonus */ } };
try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await pc(() => window.partcraft.exactReady());

  const state = () => pc(() => {
    const p = window.partcraft, f = p.part.features.find((x) => x.type === 'split'), r = f && p.regen.results.get(f.id);
    return { status: r?.status, message: r?.message || '', engine: p.regen.krn?.engine, fallback: p.regen.krn?.fallback?.why || '', total: p.regen.stats?.volume,
      vols: (p.regen.bodies || []).map((b) => +b.volume.toFixed(3)).sort((a, b) => a - b), ids: (p.regen.bodies || []).map((b) => b.id).sort().join(),
      cuts: (p.regen.faces || []).filter((x) => /\.cut:/.test(x.name || '')).map((x) => `${x.type}`).sort().join(), panel: document.querySelector('[data-props]')?.textContent || '' };
  });
  /** A block 100 x 60 x 20 and a second sketch on the same plane drawn by `draw`. */
  const openBlock = async (draw) => {
    const json = await pc((d) => {
      const { P, S } = window.partcraft, part = P.newPart('Chain'), a = S.newSketch();
      S.addRect(a, [0, 0], [100, 60]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
      P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
      const c = S.newSketch(); (0, eval)(d)(c, S);
      P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: c });
      return P.toJSON(part);
    }, draw);
    await pc((t) => window.partcraft.openText(t, 'Chain.partcraft.json'), json);
    await built();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  };
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  /** More > Split on the block, then the second sketch picked as the cutting plane in the panel. */
  const splitBySketch = async () => {
    await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((x) => x.type === 'extrude').id));
    await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="split"]'); await built();
    const sk = await pc(() => window.partcraft.part.features.filter((x) => x.type === 'sketch').at(-1).id);
    await page.locator('[data-props] [data-split-tool]').selectOption('sketch:' + sk); await built();
    await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((x) => x.type === 'split').id)); await built();
    return state();
  };
  const keep = async (v) => { await control('Keep').selectOption(v); await built(); return state(); };
  const reopen = async () => {
    const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
    await pc((t) => window.partcraft.openText(t, 'Chain-saved.partcraft.json'), saved); await built();
    return { version: JSON.parse(saved).version, s: await state() };
  };
  const ELL = '(q, S) => { S.addLine(q, [40, 60], [40, 25]); S.addLine(q, [40, 25], [100, 25]); }';
  const WAVE = '(q, S) => { S.addSpline(q, [[30, 0], [55, 20], [40, 40], [60, 60]]); }';

  console.log('\n== 1: an L-shaped chain');
  await openBlock(ELL);
  let s = await splitBySketch();
  ok(s.status === 'ok' && !s.fallback && s.vols.join() === '42000,78000', `two bodies, ${s.vols.join(' + ')} (engine ${s.engine}) ${s.message}`);
  ok(s.cuts === 'plane,plane,plane,plane', `each piece has a cut face along both lines (${s.cuts})`);
  ok(/Depth \(0 = through\)/.test(s.panel) && /Left of the chain only/.test(s.panel) && !/Offset|Pieces/.test(s.panel.replace(/Both pieces/g, '')), `the panel: Depth, left / right, no Offset or Pieces (${s.panel.slice(0, 200)})`);
  await shot('L-chain');
  let o = await reopen();
  ok(o.s.vols.join() === '42000,78000' && o.s.ids === s.ids, `saved (version ${o.version}) and opened again: the same pieces ${o.s.vols.join(' + ')}`);
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((x) => x.type === 'split').id)); await built();
  const depth = control('Depth'); await depth.fill('5'); await depth.press('Enter'); await built();
  s = await state();
  ok(s.vols.join() === '10500,109500', `typed Depth 5: ${s.vols.join(' + ')} ${s.message}`);
  await shot('L-depth');
  o = await reopen();
  ok(o.version === 82 && o.s.vols.join() === '10500,109500', `with a depth the file says version ${o.version} and rebuilds ${o.s.vols.join(' + ')}`);

  console.log('\n== 2: a spline, one side only');
  await openBlock(WAVE);
  s = await splitBySketch();
  ok(s.status === 'ok' && !s.fallback && s.vols.length === 2 && Math.abs(s.vols[0] + s.vols[1] - 120000) < 0.2 && /other/.test(s.cuts), `two bodies with smooth cut faces: ${s.vols.join(' + ')}, engine ${s.engine}, cut faces ${s.cuts} ${s.message}`);
  await shot('spline-both');
  const both = s.vols;
  const left = await keep('positive');
  await shot('spline-left');
  const right = await keep('negative');
  ok(left.vols.length === 1 && right.vols.length === 1 && [left.vols[0], right.vols[0]].sort((a, b) => a - b).join() === both.join(), `keep left ${left.vols.join()}, keep right ${right.vols.join()}`);
  o = await reopen();
  ok(o.s.vols.join() === right.vols.join(), `saved (version ${o.version}) and opened again: ${o.s.vols.join()}`);

  console.log('\n== 3: a chain that ends inside the body');
  await openBlock('(q, S) => { S.addLine(q, [40, 60], [40, 25]); S.addLine(q, [40, 25], [70, 25]); }');
  s = await splitBySketch();
  ok(s.status === 'error' && /from side to side/.test(s.message) && s.vols.join() === '120000', `refused, the body stays whole: "${s.message}"`);
  ok(/from side to side/.test(s.panel) || /from side to side/.test(await pc(() => document.body.textContent)), 'the refusal is shown on the page');
  await shot('ends-inside');
  o = await reopen();
  ok(o.s.status === 'error' && o.s.vols.join() === '120000', `saved and opened again: the same refusal, ${o.s.vols.join()}`);
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (err) { fail++; console.log('  FAIL ' + (err && err.stack || err)); await shot('failed'); }
console.log(`\n${pass} passed, ${fail} failed`);
try { console.log(await machine(page)); } catch { /* not on the workstation */ }
await browser.close();
process.exit(fail ? 1 : 0);
