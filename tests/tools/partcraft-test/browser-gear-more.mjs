#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-gear-more.mjs — 0.14 MW.356 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * A Gear whose kind is changed in Properties to Bevel (module 2, 20 teeth, mate 40, 90 degrees: pitch cone angles 26.57 and 63.43, cone distance
 * 44.72, a closed solid with 20 teeth counted at the large end), then Pair ticked (both gears, the second axis at 90 degrees, no overlap of the two
 * volumes with backlash 0.1: the volume of the pair = the volumes of the two gears alone); Worm (module 2, 1 start, wheel 30: ratio 30, lead 6.283,
 * center distance 40, the wheel on the worm); a spur gear with Tooth form Cycloidal (closed) while Involute is the saved test volume; Crown with a
 * 12-tooth pinion (closed, 40 teeth on the crest ring); save (version 52), open again, an old part with a gear opens as before.
 *   node tools/partcraft-test/browser-gear-more.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw356/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const state1 = () => page.evaluate(() => {
  const p = window.partcraft, s = p.regen.stats, I = p.regen.mesh?.indices;
  let closed = !!I; const e = new Map();
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  const P = p.regen.mesh?.positions || [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); }
  return { vol: s.volume, closed, lo, hi, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')) };
});
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const more = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${cmd}"]`); await settle(); };
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const props = () => page.textContent('[data-props]');
const selectByLabel = async (label, v) => { await page.locator(`xpath=//*[@data-props]//*[normalize-space(text())="${label}"]/following::select[1]`).first().selectOption(v); await settle(); };
const tick = async (label, on) => { const box = page.locator('[data-props] label', { hasText: label }).locator('input[type=checkbox]').first(); if ((await box.isChecked()) !== on) await box.click(); await settle(); };
const attr = (sel, a) => page.locator(sel).first().getAttribute(a).catch(() => null);
const clusters = (angles, gap = 0.05) => { const a = [...angles].sort((p, q) => p - q); let c = a.length ? 1 : 0; for (let i = 1; i < a.length; i++) if (a[i] - a[i - 1] > gap) c++; if (a.length > 1 && a[0] + 2 * Math.PI - a[a.length - 1] <= gap) c--; return c; };
const ringAngles = (yMax, rMin, yMin = -1e9) => pc(([yMax, rMin, yMin]) => { const P = window.partcraft.regen.mesh.positions, out = []; for (let i = 0; i < P.length; i += 3) if (P[i + 1] <= yMax && P[i + 1] >= yMin && Math.hypot(P[i], P[i + 2]) > rMin) out.push(Math.atan2(P[i], P[i + 2])); return out; }, [yMax, rMin, yMin]);

try {
  console.log('\n== MW.356 bevel, crown and worm gears, cycloidal teeth, the meshing pair');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart(); await settle();
  await more('gear-spur');
  const G1 = await idAt(0);
  await page.click(`.pc-tree [data-id="${G1}"]`); await page.waitForTimeout(200);

  // 1. Bevel
  await page.locator('[data-props] select').first().selectOption('bevel'); await settle();
  let f = await feat(G1), s = await state1();
  ok(f.kind === 'bevel' && f.module === 2 && f.teeth === 20 && f.mate === 40 && f.shaft === 90, `kind Bevel: module ${f.module}, ${f.teeth} teeth, mate ${f.mate}, shaft ${f.shaft} degrees`);
  ok(!s.bad.length && s.closed, 'builds: a closed solid, no failing feature ' + s.bad.join(' '));
  const d1 = await attr('[data-gear-bevel]', 'data-gear-delta1'), d2 = await attr('[data-gear-bevel]', 'data-gear-delta2'), cone = await attr('[data-gear-bevel]', 'data-gear-cone');
  ok(d1 === '26.57' && d2 === '63.43' && cone === '44.72', `read-out: pitch angles ${d1} and ${d2} degrees, cone distance ${cone} mm`);
  ok(/Pitch cone angles 26\.57 and 63\.43 degrees, cone distance 44\.72 mm/.test(await props()), 'the read-out sentence: "' + ((await props()).match(/Pitch cone angles[^.]*\.\d*[^.]*\./)?.[0] || '').slice(0, 120) + '"');
  const nT = clusters(await ringAngles(1e-6, 21.2));
  ok(nT === 20, `${nT} teeth counted at the large end's tip circle`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('mw356-1-bevel');
  const v1 = s.vol;

  // 2. Pair
  await setField(G1 + '.backlash', 0.1);
  await tick('Pair: make the mating gear too', true);
  s = await state1();
  const pairV = s.vol;
  ok(!s.bad.length && s.closed && s.lo[1] < -4 && s.hi[1] > 84 && Math.abs(s.hi[2]) > 44 && s.hi[0] < 22.4, `Pair: both gears, the second axis square to the first (the mesh spans y ${s.lo[1].toFixed(1)} to ${s.hi[1].toFixed(1)}, z to ${s.hi[2].toFixed(1)}, x to ${s.hi[0].toFixed(2)})`);
  ok(await page.locator('[data-gear-pair]').count() === 1, 'Properties says the pair is made, with the backlash shared: "' + ((await props()).match(/Pair: the second gear[^.]*\./)?.[0] || '').slice(0, 100) + '"');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('mw356-2-bevel-pair');
  await tick('Pair: make the mating gear too', false);
  await setField(G1 + '.backlash', 0.05); const va = (await state1()).vol;
  await setField(G1 + '.teeth', 40); await setField(G1 + '.mate', 20); const vb = (await state1()).vol;
  ok(Math.abs(va + vb - pairV) < 0.05, `no overlap with backlash 0.1: the pair ${pairV.toFixed(3)} = ${va.toFixed(3)} + ${vb.toFixed(3)} (overlap ${(va + vb - pairV).toExponential(2)} mm3)`);

  // 3. Worm and wheel
  await newPart(); await settle(); await more('gear-spur');
  const G2 = await idAt(0);
  await page.click(`.pc-tree [data-id="${G2}"]`); await page.waitForTimeout(200);
  await page.locator('[data-props] select').first().selectOption('worm'); await settle();
  f = await feat(G2); s = await state1();
  ok(f.kind === 'worm' && f.starts === 1 && f.mate === 30 && f.module === 2 && !s.bad.length && s.closed, `kind Worm: module ${f.module}, ${f.starts} start, wheel ${f.mate} teeth; builds, closed (${s.bad.join(' ')})`);
  const lead = await attr('[data-gear-worm]', 'data-gear-lead'), ang = await attr('[data-gear-worm]', 'data-gear-lead-angle'), centre = await attr('[data-gear-centre]', 'data-gear-centre'), ratio = await attr('[data-gear-centre]', 'data-gear-ratio'), lock = await attr('[data-gear-self-lock]', 'data-gear-self-lock');
  ok(lead === '6.283' && centre === '40.000' && ratio === '30' && lock === 'unlikely', `read-out: lead ${lead} mm, lead angle ${ang}, center distance ${centre}, ratio ${ratio}, self-locking ${lock}`);
  ok(/Worm pitch diameter \(mm\)/.test(await props()) && !/gear\.field\./.test(await props()), 'every row of the Worm panel has its words (Worm pitch diameter, no raw key)');
  await setField(G2 + '.backlash', 0.1); await tick('Pair: make the mating gear too', true);
  s = await state1(); const pw = s.vol;
  ok(!s.bad.length && s.closed && near(s.hi[0], 72, 0.1), `Pair: the wheel on the worm at the center distance (the mesh reaches x ${s.hi[0].toFixed(2)} = 40 + 32)`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('mw356-3-worm-pair');
  await tick('Pair: make the mating gear too', false);
  await setField(G2 + '.backlash', 0.05); const wa = (await state1()).vol;
  await page.locator('[data-props] select').first().selectOption('wheel'); await settle(); await setField(G2 + '.teeth', 30); await setField(G2 + '.width', 15);
  const wb = (await state1()).vol;
  ok(Math.abs(wa + wb - pw) < 0.05, `the worm and wheel do not overlap: the pair ${pw.toFixed(3)} = ${wa.toFixed(3)} + ${wb.toFixed(3)} (overlap ${(wa + wb - pw).toExponential(2)} mm3)`);

  // 4. Cycloidal, Involute unchanged
  await newPart(); await settle(); await more('gear-spur');
  const G3 = await idAt(0);
  await page.click(`.pc-tree [data-id="${G3}"]`); await page.waitForTimeout(200);
  const inv = await state1();
  ok(near(inv.vol, 11803.9078, 0.01), `Involute: volume ${inv.vol.toFixed(4)} = the saved test value 11803.9078`);
  await selectByLabel('Tooth form', 'cycloidal');
  s = await state1();
  ok(!s.bad.length && s.closed && Math.abs(s.vol - inv.vol) > 1, `Tooth form Cycloidal: builds, closed, a different solid (volume ${s.vol.toFixed(3)})`);
  const tips = clusters(await ringAngles(10.0001, 21.2, 9.9999));
  ok(tips === 20, `${tips} teeth counted on a section at the tip circle`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('mw356-4-cycloidal');
  await selectByLabel('Tooth form', 'involute');
  ok(near((await state1()).vol, 11803.9078, 0.01), 'back to Involute: the same volume as before');

  // 5. Crown with a 12-tooth pinion; save and open again
  await page.locator('[data-props] select').first().selectOption('crown'); await settle();
  await setField(G3 + '.teeth', 40);
  f = await feat(G3); s = await state1();
  ok(f.kind === 'crown' && f.teeth === 40 && f.mate === 12 && !s.bad.length && s.closed, `kind Crown: ${f.teeth} teeth, pinion ${f.mate}: builds, closed (${s.bad.join(' ')})`);
  ok(/ratio 3\.3333/.test(await props()), 'Properties gives the ratio to the 12-tooth pinion: "' + ((await props()).match(/With a 12-tooth pinion[^.]*\.\d*[^.]*\./)?.[0] || '').slice(0, 120) + '"');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('mw356-5-crown');
  const crownV = s.vol;
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 52 && file.features[0].kind === 'crown' && file.features[0].mate === 12, `saved as file version ${file.version} with the crown gear`);
  await pc((t) => window.partcraft.openText(t, 'g.partcraft.json'), saved); await settle();
  const back = await state1(), bf = await feat(await idAt(0));
  ok(bf.kind === 'crown' && near(back.vol, crownV, 1e-6 * crownV) && back.closed, `reopened: the crown gear comes back, same volume ${back.vol.toFixed(3)}`);
  for (const [kind, extra] of [['bevel', { pair: true }], ['worm', { pair: true }], ['wheel', { throat: 9 }], ['spur', { form: 'cycloidal', roll: 10 }]]) {
    const fj = await pc(async ([kind, extra]) => { const P = await import('/assets/apps/partcraft/dev/part.js'), GD = await import('/assets/apps/partcraft/dev/gear.js'); const p = P.newPart('K'); P.addFeature(p, 'gear', { kind, ...GD.GEAR_DEFAULTS.gear(kind), ...extra }); return P.toJSON(p); }, [kind, extra]);
    await pc((t) => window.partcraft.openText(t, 'k.partcraft.json'), fj); await settle();
    const s1 = await state1(), g = await feat(await idAt(0));
    ok(g.kind === kind && !s1.bad.length && s1.closed && Object.entries(extra).every(([k, v]) => g[k] === v), `${kind} ${JSON.stringify(extra)}: saved and opened, builds closed, the settings come back`);
  }
  // an old part with a gear opens unchanged
  const oldJ = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'), GD = await import('/assets/apps/partcraft/dev/gear.js'); const p = P.newPart('O'); P.addFeature(p, 'gear', { kind: 'spur', ...GD.GEAR_DEFAULTS.gear('spur') }); return P.toJSON(p); });
  await pc((t) => window.partcraft.openText(t, 'o.partcraft.json'), oldJ); await settle();
  ok(JSON.parse(oldJ).version === 8 && near((await state1()).vol, 11803.9078, 0.01), 'an old part with a spur gear: file version 8, opens as the same solid');
  const real = h.problems.filter((x) => !/status of 429/.test(x));   // the server's rate limit on a page asset, not the app
  console.log('\nproblems on the page: ' + (real.length ? '\n  ' + real.join('\n  ') : 'none') + (h.problems.length > real.length ? ` (and ${h.problems.length - real.length} HTTP 429 from the server's rate limit)` : ''));
  ok(!real.length, 'no console error or page error');
} catch (e) { await h.failed(e); }
await h.finish();
