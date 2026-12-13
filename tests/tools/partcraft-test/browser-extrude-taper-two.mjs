#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-extrude-taper-two.mjs — 0.14 MW.341 on the lab page: a taper with Mid-plane and with a second direction (Taper 2),
 * typed into the Extrude panel; as a Cut in a block; a taper that is too large; save and reopen.
 *   PC_EXACT=0 node tools/partcraft-test/browser-extrude-taper-two.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

if (process.env.PC_EXACT !== '0') throw new Error('Run with PC_EXACT=0: this is a check of the page as it ships.');
const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ctx, ok, pc, built, shot, nearRel } = h;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const last = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { id: f.id, end: f.end, two: f.two ?? null, taper: f.taper ?? null, taper2: f.taper2 ?? null, status: r?.status, message: r?.message || '' }; });
const widthAt = (z) => pc((zz) => { const v = window.partcraft.regen.mesh.positions; let lo = Infinity, hi = -Infinity; for (let i = 0; i < v.length; i += 3) if (Math.abs(v[i + 2] - zz) < 1e-3) { lo = Math.min(lo, v[i]); hi = Math.max(hi, v[i]); } return hi - lo; }, z);
const open = async (build, name = 'Taper') => {
  await pc(() => window.partcraft.selectFeature(null));
  const json = await pc(build);
  await pc(([t, n]) => window.partcraft.openText(t, n), [json, name + '.partcraft.json']);
  await settle();
  await pc(() => { const p = window.partcraft; p.selectFeature(p.part.features.at(-1).id); p.view.view('iso'); p.view.fit(); });
  await page.waitForTimeout(250);
};
const type = async (field, value) => {
  const id = (await last()).id, sel = `input[data-param-key="${id}.${field}"]`;
  await page.locator(sel).first().fill(String(value));
  await page.locator(sel).first().press('Enter');
  await settle();
};
const squarePart = () => {
  const { P, S } = window.partcraft, part = P.newPart('Square');
  const a = S.newSketch(); S.addRect(a, [-20, -20], [20, 20]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
  P.addFeature(part, 'extrude', { sketch: s.id, depth: 20 });
  return P.toJSON(part);
};
const frustum = (a, h, deg) => { const d = h * Math.tan(deg * Math.PI / 180); return h / 6 * (a * a + 4 * (a - d) ** 2 + (a - 2 * d) ** 2); };
const setEnd = async (v) => { await page.locator('[data-props] select:has(option[value="mid"])').first().selectOption(v); await settle(); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  console.log('\n== 1. a 40 square, Mid-plane, depth 20, Taper 5');
  await open(squarePart);
  await setEnd('mid');
  await type('taper', 5);
  let r = await last();
  ok(r.end === 'mid' && r.taper === 5 && r.status === 'ok', `Mid-plane with Taper 5 builds: ${r.status} ${r.message}`);
  const e = 40 - 2 * 10 * Math.tan(5 * Math.PI / 180);
  ok(nearRel(await widthAt(0), 40, 1e-6) && nearRel(await widthAt(10), e, 1e-4) && nearRel(await widthAt(-10), e, 1e-4), `40 at the sketch plane, ${(await widthAt(10)).toFixed(3)} and ${(await widthAt(-10)).toFixed(3)} at the ends (${e.toFixed(3)})`);
  ok(nearRel(await vol(), 2 * frustum(40, 10, 5), 1e-6), `volume ${await vol()}`);
  await shot('mw341-1-mid-taper');

  console.log('\n== 2. Blind 10, second direction 20, Taper 5, Taper 2 of 10');
  await setEnd('blind');
  await page.getByLabel('Second direction').first().check();
  await settle();
  await type('depth2', 20);
  const shown = await pc(() => document.querySelector('[data-props]')?.textContent || '');
  ok(/Taper 2 \(°\)/.test(shown), 'the Taper 2 (°) field appears with Second direction');
  r = await last();
  ok(r.taper2 === null, 'Taper 2 follows Taper until typed');
  await type('depth', 10);
  await type('taper2', 10);
  r = await last();
  ok(r.status === 'ok' && r.taper2 === 10, `Taper 2 = 10: ${r.status} ${r.message}`);
  ok(nearRel(await vol(), frustum(40, 10, 5) + frustum(40, 20, 10), 1e-6), `volume ${await vol()} = ${frustum(40, 10, 5) + frustum(40, 20, 10)}`);
  ok(nearRel(await widthAt(10), 40 - 20 * Math.tan(5 * Math.PI / 180), 1e-4) && nearRel(await widthAt(-20), 40 - 40 * Math.tan(10 * Math.PI / 180), 1e-4), `each side leans by its own angle: ${(await widthAt(10)).toFixed(3)} / ${(await widthAt(-20)).toFixed(3)}`);
  await shot('mw341-2-two-angles');

  console.log('\n== 3. save and reopen');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const before = await vol();
  await open(squarePart);
  await pc((t) => window.partcraft.openText(t, 'Back.partcraft.json'), saved);
  await settle();
  r = await last();
  ok(r.taper2 === 10 && r.taper === 5 && (await vol()) === before, `reopened: the same solid (${await vol()})`);

  console.log('\n== 4. as a Cut in a block');
  await open(() => {
    const { P, S } = window.partcraft, part = P.newPart('Block');
    const a = S.newSketch(); S.addRect(a, [-30, -30], [30, 30]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
    const b = S.newSketch(); S.addRect(b, [-10, -10], [10, 10]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', depth: 10 });
    return P.toJSON(part);
  }, 'Block');
  await type('taper', 5);
  const plain = await vol();
  await setEnd('mid');
  r = await last();
  ok(r.status === 'ok' && r.end === 'mid', `Cut, Mid-plane with the taper builds: ${r.status} ${r.message}`);
  ok(nearRel(await vol(), 60 * 60 * 40 - frustum(20, 5, 5), 1e-6), `block less the half in the material: ${await vol()}`);
  void plain;
  await shot('mw341-4-cut');

  console.log('\n== 5. Taper 60 at depth 60 is refused in words');
  await open(squarePart);
  await setEnd('mid');
  await type('depth', 60);
  await type('taper', 60);
  r = await last();
  ok(r.status === 'error' && /taper is too large/.test(r.message), `refused: "${r.message}"`);
  await shot('mw341-5-too-large');
  await type('taper', 5);
  r = await last();
  ok(r.status === 'ok', 'a smaller angle builds again');

  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(!bad.length, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
