#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-flow-curve.mjs — 0.15 MW.614: Deform › Flow along a curve at https://getcadcraft.com/lab/partcraft (headless Chromium, mesh kernel).
 * A 10 x 10 x 100 bar, a quarter-circle sketch, Deform, kind Flow along a curve, the sketch ticked: volume, curve length, twist, length choice,
 * refusal with a tight curve, Pick model edges arms, undo, save and reopen.
 *   PC_EXACT=0 node tools/partcraft-test/browser-flow-curve.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok, pc, built, shot, nearRel } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const PI = Math.PI;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const lastF = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { f: JSON.parse(JSON.stringify(f)), status: r?.status, message: r?.message || '', info: r?.info?.deformed || null }; });
const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
const menu = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-features-menu] [data-cmd="${cmd}"]`); await settle(); };
const quarter = (R) => ({ R });

try {
  console.log('\n== MW.614 flow along a curve');
  const R = 200 / PI;
  await pc(async (R) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Handle');
    P.addFeature(part, 'shape', { kind: 'box', length: 10, width: 10, height: 100 });
    const sk = S.newSketch(); S.addArc(sk, [-R, 0], [0, 0], [-R, R]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    window.partcraft.openText(P.toJSON(part), 'Handle.partcraft.json');
  }, R);
  await settle();
  ok(nearRel(await vol(), 10000, 1e-6), 'the bar is 10000 mm³');
  await menu('deform');
  await pc(() => { const f = window.partcraft.part.features.at(-1); window.partcraft.host.commit('axis', () => { f.dir = { kind: 'world', axis: 'y' }; f.hi = 100; }); });
  await settle();
  await control('Kind').selectOption('flow'); await settle();
  let r = await lastF();
  ok(r.f.kind === 'flow' && r.f.amount === 0 && r.status === 'error' && /needs a curve/.test(r.message), `choosing the kind: ${r.status} "${r.message}"`);
  ok(await page.locator('[data-flow-curve]:visible').count() === 1, 'the panel shows the Curve block');
  ok(await page.locator('[data-bslot="curve"]:visible').count() === 1, 'and a Pick model edges button');
  await page.locator('[data-flow-curve] label.pc-check', { hasText: 'Sketch1' }).locator('input').click(); await settle();
  r = await lastF();
  ok(r.status === 'ok' && r.f.curve.length === 1 && r.f.curve[0].sketch, `Sketch1 ticked: ${r.status} ${r.message}`);
  ok(nearRel(await vol(), 10000, 3e-3), `volume ${await vol()} (10000)`);
  ok(r.info?.flow && nearRel(r.info.flow.length, 100, 1e-3), `curve length ${r.info?.flow?.length}`);
  ok(/Curve 99\.99\d* mm long/.test(await page.textContent('[data-props]')), 'the panel says how long the curve is');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await shot('flow-quarter');
  const box = await pc(() => { const P = window.partcraft.regen.mesh.positions; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } return { lo, hi }; });
  ok(box.lo[0] > -R - 5.2 && box.hi[0] < 5.2 && box.lo[1] > -5.2 && box.hi[1] < R + 5.2, `the bar now lies along the quarter circle: x ${box.lo[0].toFixed(1)}…${box.hi[0].toFixed(1)}, y ${box.lo[1].toFixed(1)}…${box.hi[1].toFixed(1)}`);
  // twist and length choice
  await control('Twist from start to end').fill('180'); await control('Twist from start to end').press('Enter'); await settle();
  r = await lastF();
  ok(r.status === 'ok' && r.f.amount === 180 && nearRel(await vol(), 10000, 3e-3), `twist 180: volume ${await vol()}`);
  await control('Length').selectOption('stretch'); await settle();
  r = await lastF();
  ok(r.status === 'ok' && r.f.fit === 'stretch', `stretch to the curve: ${r.status} ${r.message}`);
  await control('Length').selectOption('keep'); await settle();
  // Pick model edges arms
  await page.click('[data-bslot="curve"]');
  ok(/edge/i.test(await h.statusText()), `Pick model edges arms the pick: "${await h.statusText()}"`);
  await page.keyboard.press('Escape');
  // too tight a curve
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); const sk = window.partcraft.part.features.find((f) => f.type === 'sketch').sketch; const arc = sk.entities.find((e) => e.type === 'arc'); window.partcraft.host.commit('tight', () => { const pt = (id) => sk.entities.find((e) => e.id === id); const c = pt(arc.c), e = pt(arc.e); c.x = -4; e.x = -4; e.y = 4; }); void P; });
  await settle();
  r = await lastF();
  ok(r.status === 'error' && /turns as tightly/.test(r.message), `a curve tighter than the bar: ${r.message}`);
  await page.click('[data-cmd="undo"]'); await settle();
  r = await lastF();
  ok(r.status === 'ok', 'undo brings the curve back and the step builds again');
  // save, reopen
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), saved); await settle();
  r = await lastF();
  ok(r.f.kind === 'flow' && r.status === 'ok' && nearRel(await vol(), 10000, 3e-3), 'the saved part reopens with the same flow');
  const real = h.problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ':\n    ' + real.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
void quarter;
await h.finish();
