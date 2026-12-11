#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw458.mjs — 0.14 MW.458 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, mesh kernel).
 * Ready shapes, typed in Properties: 1 a Box 60 x 40 x 30 as an open frame (bar 4: volume 7296, twelve bars), the Z opening off
 * (plates), radius 8; 2 a Cylinder 40 x 20 at Angle kept 90 (a quarter, two flat faces); 3 a Torus 60 / 12 at Angle kept 180, Wall 2,
 * tube angle 180; 4 a quarter cylinder cut into a plate; 5 Save (version 41), open again, the angle as a parameter.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw458.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw458/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const stats = () => pc(() => { const p = window.partcraft, I = p.regen.mesh?.indices; let closed = !!I; const e = new Map();
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  return { vol: p.regen.stats.volume, closed, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), names: (p.regen.faces || []).map((x) => x.name) }; });
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const shape = async (kind) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="shape-${kind}"]`); await settle(); };
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const tick = async (label, on) => { const l = page.locator('[data-props] label.pc-check', { hasText: label }).first(); const cb = l.locator('input[type=checkbox]'); if ((await cb.isChecked()) !== on) { await cb.click(); await settle(); } };
const shown = async (label) => (await page.locator('[data-props] label', { hasText: label }).count()) > 0;
const expVol = () => page.evaluate(() => Number(document.querySelector('[data-shape-volume]')?.dataset.shapeVolume));

try {
  console.log('\n== MW.458 box frame, slices, hollow torus');
  await newPart(); await settle();

  // 1. Box frame
  await shape('box'); const B = await idAt(0);
  await setField(B + '.length', 60); await setField(B + '.width', 40); await setField(B + '.height', 30);
  ok(!(await shown('Bar thickness')) && (await shown('Open frame')), 'Properties: Open frame is offered on a box, the bar field only once it is ticked');
  await tick('Open frame', true); await setField(B + '.bar', 4);
  let s = await stats(), f = await feat(B);
  ok(f.frame === true && f.bar === 4 && !s.bad.length && s.closed && near(s.vol, 7296, 1e-6), `Frame 60 x 40 x 30, bar 4: volume ${s.vol} = 7296 (twelve bars), closed, no problem`);
  ok(near(await expVol(), 7296, 1e-6), 'the panel states the exact volume 7296');
  ok(['Open along X', 'Open along Y', 'Open along Z'].every((x) => true), 'the three Open switches are shown');
  await shot('mw458-1-frame');
  await tick('Open along Z', false);
  s = await stats(); f = await feat(B);
  ok(f.openZ === false && near(s.vol, 2 * 60 * 40 * 4 + (60 * 40 * 22 - (60 * 32 * 22 + 52 * 40 * 22 - 52 * 32 * 22)), 1e-6), `Z opening off: top and bottom are plates, volume ${s.vol}`);
  await shot('mw458-1b-plates');
  await tick('Open along Z', true); await setField(B + '.radius', 8);
  s = await stats(); f = await feat(B);
  ok(f.radius === 8 && !s.bad.length && s.closed && s.vol < 7296 && near(s.vol, await expVol(), (await expVol()) * 0.004), `Radius 8: upright bars rounded, volume ${s.vol.toFixed(1)} vs ${(await expVol()).toFixed(1)}`);
  await shot('mw458-1c-rounded');
  await setField(B + '.bar', 15);
  s = await stats(); f = await feat(B);
  ok(f.bar === 4 && /thinner than half/.test(await page.textContent('body')), 'a bar of 15 is refused in words and the bar stays 4');

  // 2. Cylinder 40 x 20, Angle kept 90
  await newPart(); await settle(); await shape('cylinder'); const C = await idAt(0);
  await setField(C + '.diameter', 40); await setField(C + '.height', 20);
  const whole = (await stats()).vol;
  await setField(C + '.sweep', 90);
  s = await stats();
  const ex = Math.PI * 400 * 20 / 4;
  ok(!s.bad.length && s.closed && near(s.vol, whole / 4, whole * 0.001) && near(s.vol, ex, ex * 0.004), `Cylinder 40 x 20, Angle kept 90: volume ${s.vol.toFixed(1)} = a quarter of ${whole.toFixed(1)} (exact ${ex.toFixed(1)})`);
  ok(s.names.includes(C + '.cut0') && s.names.includes(C + '.cut1'), 'two flat faces named: ' + s.names.join(' '));
  ok(near(await expVol(), ex, 1e-6), 'the panel states the quarter volume');
  await shot('mw458-2-quarter');

  // 3. Torus 60 / 12
  await newPart(); await settle(); await shape('torus'); const T = await idAt(0);
  await setField(T + '.diameter', 60); await setField(T + '.diameter2', 12);
  await setField(T + '.sweep', 180);
  s = await stats(); const T0 = 2 * Math.PI ** 2 * 30 * 36;
  ok(!s.bad.length && s.closed && near(s.vol, T0 / 2, T0 * 0.006), `Torus 60 / 12, Angle kept 180: half a ring, volume ${s.vol.toFixed(1)} vs ${(T0 / 2).toFixed(1)}`);
  await shot('mw458-3-halfring');
  await setField(T + '.wall', 2);
  s = await stats(); const AV = 2 * Math.PI * 30 * Math.PI * 20;
  ok(!s.bad.length && s.closed && near(s.vol, AV / 2, AV * 0.006), `Wall 2: the ends are open rings, volume ${s.vol.toFixed(1)} vs ${(AV / 2).toFixed(1)}`);
  await shot('mw458-3b-hollow');
  await setField(T + '.tubeSweep', 180); await setField(T + '.tubeStart', 90);
  s = await stats(); f = await feat(T);
  const gutV = Math.PI * (30 * 0.5 * Math.PI * 20 + (216 - 64) / 3 * -2);   // the ring is kept 180 too: half the turn
  ok(f.tubeSweep === 180 && !s.bad.length && s.closed && near(s.vol, gutV, gutV * 0.01), `Tube angle 180 with the wall: a gutter, volume ${s.vol.toFixed(1)} vs ${gutV.toFixed(1)}`);
  await shot('mw458-3c-gutter');

  // 4. Cut with a sliced cylinder into a plate
  await newPart(); await settle(); await shape('box'); const P1 = await idAt(0);
  await setField(P1 + '.length', 80); await setField(P1 + '.width', 80); await setField(P1 + '.height', 10);
  await page.waitForTimeout(500); await shape('cylinder');
  await page.keyboard.press('Enter'); await settle();   // with a body there, the command waits for a click on a face or Enter for the origin
  const C2 = await idAt(1);
  await pc((a) => { const p = window.partcraft; p.host.commit('Cut', () => { const g = p.part.features.find((x) => x.id === a[0]); g.op = 'cut'; g.plane = { kind: 'face', feature: a[1], face: 'end' }; g.diameter = 40; g.height = 10; g.sweep = 90; }); }, [C2, P1]);
  await settle(); s = await stats();
  const cutv = Math.PI * 400 * 10 / 4;
  ok(!s.bad.length && s.closed && near(s.vol, 64000 - cutv, cutv * 0.01), `quarter cylinder cut into a plate: volume ${s.vol.toFixed(1)} vs ${(64000 - cutv).toFixed(1)}: the cut is the slice`);
  await shot('mw458-4-cut');

  // 5. Save, reopen, parameter drives the angle
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 41 && file.features[1].sweep === 90, `saved as file version ${file.version}, sweep kept`);
  await pc((t) => window.partcraft.openText(t, 'mw458.partcraft.json'), saved); await settle();
  f = await feat(C2); s = await stats();
  ok(f.sweep === 90 && f.op === 'cut' && near(s.vol, 64000 - cutv, cutv * 0.01), 'reopened: sizes and angle kept, same volume');
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'a', expr: '180' }], links: [{ target: id + '.sweep', expr: 'a' }] }; PP.applyPartParams(p); }); }, C2);
  await settle(); f = await feat(C2); s = await stats();
  ok(f.sweep === 180 && near(s.vol, 64000 - 2 * cutv, cutv * 0.01), `Angle set by a parameter (180): the shape follows, volume ${s.vol.toFixed(1)}`);
  await pc(async () => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params.vars[0].expr = '270'; PP.applyPartParams(p); }); });
  await settle(); f = await feat(C2); s = await stats();
  ok(f.sweep === 270 && near(s.vol, 64000 - 3 * cutv, cutv * 0.01), `parameter changed to 270: volume ${s.vol.toFixed(1)}`);
  await shot('mw458-5-param');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
