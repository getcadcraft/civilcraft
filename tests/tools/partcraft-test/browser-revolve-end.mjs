#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-revolve-end.mjs — MW.652 (a Revolve that ends at a face, a plane or a point) on the page as it ships:
 * https://getcadcraft.com/lab/partcraft (the mesh kernel). Through the panel: Up to plane at 120 degrees, the plane turned to 90; Reverse;
 * Thin wall; Up to point at a sketch point; Up to face with a real Pick click, a face the spin never meets, a revolved cut up to a face;
 * save and open again.
 *   tools/gpu-remote/run.sh --session mw652 --lab --with public_html/assets/apps/partcraft/dev -- tools/partcraft-test/browser-revolve-end.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw652/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const shot = async (n) => { await page.waitForTimeout(200); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'MW652.partcraft.json'), text); await settle(); };

/** A part: the half profile (10 x 3, r 5..8) beside a centerline on X, with what `kind` adds, and a revolve of it. */
const make = (kind) => pc(async (kind) => {
  const dev = '/assets/apps/partcraft/dev/';
  const P = await import(dev + 'part.js'), S = await import(dev + 'sketch.js');
  const front = { kind: 'base', name: 'front' };
  const part = P.newPart('Spin');
  const sketch = (plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  const rect = (a, b) => sketch(front, (sk) => S.addRect(sk, a, b));
  const ids = {};
  if (kind === 'plane') ids.plane = P.addFeature(part, 'plane', { mode: 'angle', planes: [front], axis: { kind: 'world', axis: 'x' }, angle: 120 }).id;
  if (kind === 'point') ids.pts = sketch({ kind: 'base', name: 'right' }, (sk) => { ids.pid = S.addPoint(sk, 3, 4); if (typeof ids.pid === 'object') ids.pid = ids.pid.id; }).id;
  if (kind === 'face') P.addFeature(part, 'extrude', { sketch: rect([-5, -20], [15, 0]).id, op: 'add', end: 'blind', depth: 20 });
  if (kind === 'cut') {
    P.addFeature(part, 'extrude', { sketch: rect([-5, -20], [15, 20]).id, op: 'add', end: 'mid', depth: 40 });
    P.addFeature(part, 'extrude', { sketch: rect([-5, -20], [15, 0]).id, op: 'cut', end: 'blind', depth: 20, reverse: true });
  }
  const prof = sketch(front, (sk) => {
    S.addLine(sk, [0, 0], [10, 0], { construction: true });
    S.addRect(sk, [0, 5], [10, 8]);
  });
  ids.rev = P.addFeature(part, 'revolve', { sketch: prof.id, op: kind === 'cut' ? 'cut' : 'add', angle: 360, axis: null }).id;
  return { text: P.toJSON(part), ids };
}, kind);
const state = (id) => pc((id) => {
  const r = window.partcraft.regen, x = r.results.get(id), f = window.partcraft.part.features.find((g) => g.id === id);
  return { status: x.status, message: x.message || '', angle: x.spinAngle, vol: r.stats?.volume, min: r.stats?.bbox.min, max: r.stats?.bbox.max, f: JSON.parse(JSON.stringify(f)) };
}, id);
const select = async (id) => { await pc((id) => window.partcraft.selectFeature(id), id); await page.waitForTimeout(300); };
const endBy = async (v) => { await page.locator('[data-props] select', { has: page.locator('option[value="point"]') }).first().selectOption(v); await settle(); };
const shown = () => pc(() => document.querySelector('[data-props] [data-spin-angle]')?.textContent || '');
const tick = async (label) => { await page.locator('[data-props] label', { hasText: label }).first().click(); await settle(); };
const setView = async (v) => { await pc((v) => { window.partcraft.view.view(v); }, v); await page.waitForTimeout(600); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const pickFace = async (w) => { await page.locator('[data-props] [data-slot="upto"]').first().click(); await page.waitForTimeout(200); const [x, y] = await toPage(w); await page.mouse.click(x, y); await settle(); };
const ring = Math.PI * 39 * 10;

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  await pc(() => { for (const b of document.querySelectorAll('button')) if (/^not now$/i.test(b.textContent.trim())) b.click(); });
  console.log('  ' + await machine(page));

  console.log('== up to plane');
  let { text, ids } = await make('plane');
  await open(text); await select(ids.rev);
  await endBy('plane');
  let s = await state(ids.rev);
  ok(s.status !== 'ok' && /Pick the flat face or plane/.test(s.message), `no target yet is said in words: "${s.message}"`);
  await page.locator('[data-props] select', { has: page.locator(`option[value="ref:${ids.plane}"]`) }).first().selectOption('ref:' + ids.plane); await settle();
  s = await state(ids.rev);
  ok(s.status === 'ok' && near(s.angle, 120, 1e-9) && near(s.vol, ring / 3, ring * 0.005), `a 120° wedge: ${s.angle}°, volume ${s.vol?.toFixed(2)} (${s.message})`);
  ok((await shown()).startsWith('120'), `the panel shows the angle found: "${await shown()}"`);
  ok(await page.locator(`[data-props] input[data-param-key="${ids.rev}.angle"]`).count() === 0, 'the typed Angle field is gone while an End is chosen');
  await shot('plane-120');
  await select(ids.plane);
  const ang = page.locator(`[data-props] input[data-param-key="${ids.plane}.angle"]`); await ang.fill('90'); await ang.press('Enter'); await settle();
  s = await state(ids.rev);
  ok(s.status === 'ok' && near(s.angle, 90, 1e-9) && near(s.vol, ring / 4, ring * 0.005), `the plane turned to 90°: ${s.angle}°, volume ${s.vol?.toFixed(2)}`);
  await select(ids.rev); await tick('Reverse direction');
  s = await state(ids.rev);
  ok(s.f.reverse === true && near(s.angle, 90, 1e-9) && near(s.max[2], 0, 1e-6) && s.min[2] < -7, `reversed to the 90° plane spins the other way: ${s.angle}°, z ${s.min?.[2]}..${s.max?.[2]}`);
  await shot('plane-reverse');
  await tick('Reverse direction');
  await tick('Thin wall');
  const th = page.getByLabel(/Thickness/).first(); await th.fill('0.5'); await th.press('Enter'); await settle();
  s = await state(ids.rev);
  ok(s.status === 'ok' && !!s.f.thin && near(s.angle, 90, 1e-9) && s.vol > 0 && s.vol < ring / 4, `Thin wall still works: ${s.angle}°, volume ${s.vol?.toFixed(2)} (${s.message})`);
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await open(saved);
  s = await state(ids.rev);
  ok(JSON.parse(saved).version === 62 && s.f.end === 'plane' && near(s.angle, 90, 1e-9), `saved (version ${JSON.parse(saved).version}) and opened again: ${s.angle}°`);
  await select(ids.rev); await endBy('angle');
  s = await state(ids.rev);
  ok(!s.f.end && !s.f.upto && s.angle === undefined && await page.locator(`[data-props] input[data-param-key="${ids.rev}.angle"]`).count() === 1, 'back to Angle: the typed field returns');

  console.log('== up to point');
  ({ text, ids } = await make('point'));
  await open(text); await select(ids.rev);
  await endBy('point');
  await page.locator('[data-props] select[data-revolve-point]').selectOption(`sk:${ids.pts}:${ids.pid}`); await settle();
  s = await state(ids.rev);
  const want = await pc((id) => { const f = window.partcraft.regen.frames.get(id); const w = [0, 1, 2].map((k) => f.o[k] + 3 * f.x[k] + 4 * f.y[k]); return ((Math.atan2(w[2], w[1]) * 180 / Math.PI) % 360 + 360) % 360; }, ids.pts);
  ok(s.status === 'ok' && near(s.angle, want, 1e-9), `up to a sketch point: ${s.angle}° (the point's own angle ${want}°) ${s.message}`);
  ok((await shown()).startsWith(String(+want.toFixed(4))), `the panel shows it: "${await shown()}"`);
  await shot('point');

  console.log('== up to face');
  ({ text, ids } = await make('face'));
  await open(text); await select(ids.rev);
  await endBy('face');
  await setView('iso');
  await pickFace([13, 0, 15]);
  s = await state(ids.rev);
  ok(s.status === 'ok' && s.f.upto?.kind === 'face' && near(s.angle, 90, 1e-9) && near(s.vol, 8000 + ring / 4, ring * 0.005), `a picked face: ${s.angle}°, ${JSON.stringify(s.f.upto)}, volume ${s.vol?.toFixed(2)} (${s.message})`);
  await shot('face-90');
  ok(/up to/i.test(await pc((id) => document.querySelector('.pc-node.is-sel, [aria-selected="true"]')?.textContent || document.body.textContent.match(/Revolve1[^]{0,20}/)?.[0] || '', ids.rev)), 'the history row says it goes up to something, not 360°');
  await pickFace([13, -10, 20]);
  s = await state(ids.rev);
  ok(s.status !== 'ok' && /does not meet the whole profile at one angle/.test(s.message), `a face the spin never meets is refused: ${JSON.stringify(s.f.upto)} "${s.message}"`);
  await shot('face-refused');

  console.log('== revolved cut up to face');
  ({ text, ids } = await make('cut'));
  await open(text); await select(ids.rev);
  const before = await pc((id) => { window.partcraft.part.features.find((g) => g.id === id).suppressed = true; window.partcraft.rebuild(); return null; }, ids.rev).then(async () => { await settle(); const v = await pc(() => window.partcraft.regen.stats.volume); await pc((id) => { delete window.partcraft.part.features.find((g) => g.id === id).suppressed; window.partcraft.rebuild(); }, ids.rev); await settle(); return v; });
  await select(ids.rev);
  await endBy('face');
  await setView('bottom');
  await pickFace([13, 0, 15]);
  s = await state(ids.rev);
  ok(s.status === 'ok' && near(s.angle, 90, 1e-9) && near(before - s.vol, ring / 4, ring * 0.005), `a revolved cut up to a face: ${s.angle}°, took ${(before - s.vol).toFixed(2)} of ${before.toFixed(0)} ${JSON.stringify(s.f.upto)} (${s.message})`);
  await setView('iso'); await shot('cut-face');

  console.log('== note: Extrude Up to vertex, Pick button present in the panel?');
  const exId = await pc(() => window.partcraft.part.features.find((g) => g.type === 'extrude').id);
  await select(exId);
  await page.locator('[data-props] select', { has: page.locator('option[value="vertex"]') }).first().selectOption('vertex'); await settle();
  console.log('  note pick buttons for the vertex slot: ' + await page.locator('[data-props] [data-slot="vertex"]').count());

  ok(!problems.length, `no console or page errors${problems.length ? ': ' + problems.join(' | ') : ''}`);
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e)); if (problems.length) console.log('    ' + problems.join('\n    ')); await shot('zz-failure').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
