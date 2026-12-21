#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
// gpu-with: public_html/assets/apps/partcraft/dev
 * browser-shapes-dome-body.mjs — 0.16 MW.1138 goal 4, New body, with the exact kernel on: a box 60 x 60 x 10 and a Dome (diameter 30,
 * height 8, form Part of a sphere) set beside it as Operation New body: two bodies, the dome's volume exact, no failing step.
 * The form Half ellipsoid stays with the mesh kernel (the page says in words what it cannot build as a second body).
 *   tools/gpu-remote/run.sh --session mw1138c --lab --timeout 300 -- tools/partcraft-test/browser-shapes-dome-body.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw1138/shots'), exact: false });
const { page, ok, pc, built, shot } = h;
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const stats0 = () => pc(() => { const r = window.partcraft.regen; return { vol: r.stats?.volume, bodies: r.bodies?.length ?? r.stats?.bodies, krn: r.krn ? r.krn.engine + '/' + r.krn.method + '/' + (r.krn.fallback ? r.krn.fallback.why : '') : null, statkeys: Object.keys(r.stats || {}).join(), bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([id, x]) => id + ':' + x.status + ':' + (x.message || '')) }; });
const stats = async () => { let r; for (let i = 0; i < 40; i++) { await page.waitForTimeout(500); r = await stats0(); if (r.krn && /nurbs/.test(r.krn)) break; } console.log('  krn ' + r.krn + ' keys ' + r.statkeys); return r; };
try {
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await page.waitForFunction(() => window.ccExactSolids && window.ccExactSolids.on, null, { timeout: 30000 }).catch(() => {});
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'Exact Solids add-on is on');
  await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
  await settle();
  const shape = async (kind) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="shape-${kind}"]`); await settle(); };
  const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
  const idAt = (n) => pc((n) => window.partcraft.part.features[n]?.id, n);
  await shape('box'); const bx = await idAt(0);
  await setField(bx + '.length', 60); await setField(bx + '.width', 60); await setField(bx + '.height', 10);
  await page.locator('[data-props] select').filter({ has: page.locator('option', { hasText: 'New body' }) }).first().selectOption('new'); await settle();
  let s = await stats();
  ok(s.bodies === 1 && !s.bad.length && near(s.vol, 36000, 1e-6), `box as a body: volume ${s.vol}, ${s.bodies} body ${s.bad.join('|')}`);
  await pc(() => { const p = window.partcraft; p.host.commit('Dome', () => p.P.addFeature(p.part, 'shape', { kind: 'dome', form: 'sphere', diameter: 30, height: 8, op: 'new', plane: { kind: 'base', name: 'top' }, at: [100, 0], angle: 0, reverse: false })); });
  await settle(); const dx = await idAt(1);
  await pc((d) => { const p = window.partcraft; p.host.commit('Dome', () => { const f = p.part.features.find((x) => x.id === d); f.diameter = 30; f.height = 8; f.at = [100, 0]; f.op = 'new'; }); }, dx);
  await settle();
  s = await stats();
  const dome = Math.PI * 8 * (3 * 225 + 64) / 6;
  ok(!s.bad.length && s.bodies === 2 && near(s.vol, 36000 + dome, 1e-6), `Dome as New body: ${s.bodies} bodies, volume ${s.vol?.toFixed(4)} = ${(36000 + dome).toFixed(4)} ${s.bad.join('|')}`);
  const st = await page.textContent('[data-status]');
  ok(!/not built yet/i.test(st || ''), 'the status line does not say not built yet: ' + st);
  await shot('mw1138-5-two-bodies');
  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
