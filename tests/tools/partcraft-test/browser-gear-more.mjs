#!/usr/bin/env node
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-gear-more.mjs — 0.14 MW.356 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * A Gear whose kind is changed in Properties to Bevel (module 2, 20 teeth, mate 40, 90 degrees: pitch cone angles 26.57 and 63.43, cone distance
 * 44.72, a closed solid with 20 teeth counted at the large end), then Pair ticked (both gears, the second axis at 90 degrees, no overlap of the two
 * volumes with backlash 0.1: the volume of the pair = the volumes of the two gears alone); Worm (module 2, 1 start, wheel 30: ratio 30, lead 6.283,
 * center distance 40, the wheel on the worm); a spur gear with Tooth form Cycloidal (closed) while Involute is the saved test volume; Crown with a
 * 12-tooth pinion (closed, 40 teeth on the crest ring); save (version 52), open again, an old part with a gear opens as before.
 * MW.903: the Ratchet wheel from the More menu (size, root, volume, steep faces, both lock directions, lean, D bore, refusals, save and edit, Cut, New body, Exact Solids on).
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
  return { vol: s?.volume, closed, lo, hi, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')) };
});
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const more = async (cmd) => {   // the Features group's More menu; the ribbon layout hides that toolbar (it can take over just after the load), so its entry is then pressed directly
  const clicked = await (async () => { try { await page.click('.pc-tools [data-features-menu] summary', { timeout: 2000 }); await page.click(`.pc-tools [data-cmd="${cmd}"]`, { timeout: 2000 }); return true; } catch { return false; } })();
  if (!clicked) await pc((c) => document.querySelector(`.pc-tools [data-cmd="${c}"]`).click(), cmd);
  await settle();
};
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
  // ---- MW.903: the ratchet wheel ----
  console.log('\n== MW.903 ratchet wheel');
  const DEGB = Math.PI / 180;
  await newPart(); await settle();
  const classic = await pc(() => document.querySelector('.pc-tools [data-cmd="gear-ratchet"]')?.textContent.trim() || '');
  ok(classic === 'Ratchet wheel', `the toolbar's More menu lists "${classic}"`);
  const ribbonMore = page.getByRole('button', { name: /^More$/ }).filter({ visible: true });
  if (await ribbonMore.count()) {   // the ribbon layout: open the Features group's More as a person would
    await ribbonMore.last().click(); await page.waitForTimeout(400);
    const n = await page.getByText('Ratchet wheel', { exact: true }).filter({ visible: true }).count();
    ok(n >= 1, `the ribbon's Features More shows Ratchet wheel (${n})`);
    await shot('mw903-0-ribbon-more'); await page.keyboard.press('Escape');
  }
  await more('gear-ratchet');
  const RG = await idAt(0);
  await page.click(`.pc-tree [data-id="${RG}"]`); await page.waitForTimeout(200);
  f = await feat(RG); s = await state1();
  ok(f.kind === 'ratchet' && f.outer === 40 && f.teeth === 16 && f.depth === 3 && f.rake === 0 && f.width === 8 && f.bore === 6 && f.hand === 'right' && !s.bad.length && s.closed, `More menu: Ratchet wheel, outside ${f.outer}, ${f.teeth} teeth, depth ${f.depth}, width ${f.width}, bore ${f.bore}, locks ${f.hand}; one closed solid ${s.bad.join(' ')}`);
  const radii = () => pc(() => { const P = window.partcraft.regen.mesh.positions; let hi = 0, lo = 1e9; for (let i = 0; i < P.length; i += 3) { const r = Math.hypot(P[i], P[i + 2]); hi = Math.max(hi, r); if (r > 10) lo = Math.min(lo, r); } return { hi, lo }; });
  let rd = await radii();
  ok(near(rd.hi, 20, 1e-4) && near(rd.lo, 17, 1e-4), `mesh: bounding radius ${rd.hi.toFixed(5)}, root radius ${rd.lo.toFixed(5)}`);
  const expectVol = (extra = {}) => pc(async (extra) => { const G = await import('/assets/apps/partcraft/dev/gear-math.js'); const p = window.partcraft.part, f = { ...p.features.at(-1), ...extra }; return (G.area(G.ratchetOutline(f, p.resolution)) - (f.bore > 0 ? G.area(G.boreLoop(f, p.resolution).map((q) => [q[0], q[1]])) : 0)) * f.width; }, extra);
  let ev = await expectVol();
  ok(Math.abs(s.vol - ev) / ev < 0.001, `volume ${s.vol.toFixed(3)} = (outline area - bore) x width ${ev.toFixed(3)}`);
  let text = await props();
  ok(/Pitch at the tips: 7\.854 mm; one click turns 22\.5°/.test(text) && /Locks/.test(text) && !/Tooth form|Pair:|Mating gear|Module \(mm\)|Pressure angle|gear\.[a-z]+\./.test(text), 'panel: "Pitch at the tips: 7.854 mm; one click turns 22.5°", Locks; no module, pressure angle, tooth form, pair or mate, no raw key');
  // side faces (parallel to the axis): distance of their plane from the axis, and which way they face around it
  const sides = () => pc(() => { const m = window.partcraft.regen.mesh, P = m.positions, I = m.indices, out = [];
    for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => [P[I[i + k] * 3], P[I[i + k] * 3 + 1], P[I[i + k] * 3 + 2]]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(...n);
      if (L < 1e-9 || Math.abs(n[1]) / L > 1e-4) continue;
      const q = [(a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3], r = Math.hypot(...q); if (r < 10) continue;
      out.push({ dist: Math.abs(n[0] * a[0] + n[2] * a[2]) / L, ccw: (n[0] * q[1] - n[2] * q[0]) / L / r, ang: Math.atan2(n[0], n[2]) }); }
    return out; });
  const steep = async (rake) => (await sides()).filter((t) => Math.abs(t.dist - 20 * Math.sin(Math.abs(rake) * DEGB)) < 2e-3 && Math.abs(t.ccw) > 0.8);
  let st = await steep(0);
  ok(clusters(st.map((t) => t.ang)) === 16, `rake 0: ${clusters(st.map((t) => t.ang))} steep faces in planes through the axis`);
  ok(st.every((t) => t.ccw < 0), 'Locks clockwise: seen from the front of the plane every steep face looks clockwise, against a pawl passing counter-clockwise');
  await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(400); await shot('mw903-1-locks-clockwise-top');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('mw903-2-iso');
  const vertSet = () => pc(() => { const P = window.partcraft.regen.mesh.positions, o = []; for (let i = 0; i < P.length; i += 3) o.push([P[i], P[i + 1], P[i + 2]]); return o; });
  const cw = await vertSet();
  await selectByLabel('Locks', 'left');
  const ccw = await vertSet(); st = await steep(0);
  ok((await feat(RG)).hand === 'left' && st.length && st.every((t) => t.ccw > 0) && ccw.length === cw.length && ccw.every((p) => cw.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] + q[2]) < 1e-4)), 'Locks counter-clockwise: the mirror image, the steep faces look the other way');
  await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(400); await shot('mw903-3-locks-ccw-top');
  await selectByLabel('Locks', 'right');
  await setField(RG + '.rake', 10);
  st = await steep(10);
  ok(clusters(st.map((t) => t.ang)) === 16 && !(await state1()).bad.length, `rake 10: ${clusters(st.map((t) => t.ang))} steep faces whose planes pass 20 x sin 10 = ${(20 * Math.sin(10 * DEGB)).toFixed(4)} mm from the axis (they lean 10 degrees from the radius at the tip)`);
  await setField(RG + '.rake', 0);
  // the bore: D with clearance, as on a spur gear
  const vRound = (await state1()).vol;
  await selectByLabel('Bore shape', 'd'); await setField(RG + '.flat', 5); await setField(RG + '.boreClear', 0.1);
  s = await state1(); ev = await expectVol();
  ok((await feat(RG)).boreShape === 'd' && !s.bad.length && s.closed && Math.abs(s.vol - ev) / ev < 0.001 && Math.abs(s.vol - vRound) > 1, `D bore, flat 5, clearance 0.1: closed, volume ${s.vol.toFixed(3)} (round ${vRound.toFixed(3)})`);
  // refusals in words
  await setField(RG + '.depth', 18); s = await state1();
  ok(s.bad.length === 1 && /at most 8 mm/.test(s.bad[0]), 'depth 18 refused: ' + s.bad.join(' '));
  await setField(RG + '.depth', 3); await setField(RG + '.outer', 20); await setField(RG + '.teeth', 200); s = await state1();
  ok(s.bad.length === 1 && /At most \d+ teeth fit/.test(s.bad[0]), '200 teeth at outside 20 refused: ' + s.bad.join(' '));
  await setField(RG + '.outer', 40); await setField(RG + '.teeth', 16);
  ok(!(await state1()).bad.length, 'back to 40 / 16: builds again');
  // save, reopen, edit the teeth
  const rsaved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const rfile = JSON.parse(rsaved), vSaved = (await state1()).vol;
  await newPart(); await settle(); await pc((t) => window.partcraft.openText(t, 'r.partcraft.json'), rsaved); await settle();
  const RG2 = await idAt(0);
  ok(rfile.version >= 131 && (await feat(RG2)).kind === 'ratchet' && near((await state1()).vol, vSaved, 1e-6), `saved as file version ${rfile.version}, reopened: the same wheel`);
  await page.click(`.pc-tree [data-id="${RG2}"]`); await page.waitForTimeout(200);
  await setField(RG2 + '.teeth', 20); s = await state1(); ev = await expectVol();
  ok((await feat(RG2)).teeth === 20 && !s.bad.length && s.closed && Math.abs(s.vol - ev) / ev < 0.001 && /one click turns 18°/.test(await props()), `teeth edited to 20: rebuilt (volume ${s.vol.toFixed(3)}), one click 18°`);
  // cut and new body with a plate
  const plate = (op) => pc(async (op) => { const P = await import('/assets/apps/partcraft/dev/part.js'), GD = await import('/assets/apps/partcraft/dev/gear.js'); const p = P.newPart('PL'); const b = P.addFeature(p, 'shape', { kind: 'box', length: 60, width: 60, height: 10, plane: { kind: 'base', name: 'top' } }); if (op) P.addFeature(p, 'gear', { kind: 'ratchet', ...GD.GEAR_DEFAULTS.gear('ratchet'), op, plane: { kind: 'face', feature: b.id, face: 'end' }, width: 4 }); return P.toJSON(p); }, op);
  const openJ = async (j) => { await pc((t) => window.partcraft.openText(t, 'p.partcraft.json'), j); await settle(); };
  await openJ(await plate(null)); const v0 = (await state1()).vol;
  await openJ(await plate('cut')); s = await state1(); ev = await expectVol();
  ok(!s.bad.length && s.closed && near(v0 - s.vol, ev, 0.5), `Cut: the wheel shape leaves the plate (${(v0 - s.vol).toFixed(3)} mm3 removed, wheel ${ev.toFixed(3)})`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('mw903-4-cut');
  await openJ(await plate('new')); s = await state1();
  ok(near(s.vol, v0, 1e-6) && s.bad.length === 1, 'New body on a part that has a body: the plate is left alone, and as for a spur gear it says why: ' + s.bad.join(' ').slice(0, 160));
  // MW.1072: Exact Solids on: the wheel is an exact body (planes and cylinders), a fillet and a sketch on the end face build, off and on again
  const exOn = async (on) => {
    await pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
    await h.open();
    if (on) ok(await page.waitForFunction(() => !!window.ccExactSolids?.on, null, { timeout: 30000 }).then(() => true, () => false), 'Exact Solids is on');
  };
  const krnState = () => pc(() => { const r = window.partcraft.regen; return { fb: r.krn?.fallback?.why || '', engine: r.krn?.engine, method: r.krn?.method, vol: r.stats?.volume, status: document.querySelector('[data-status]').textContent, bad: [...r.results].filter(([, x]) => x.status === 'error').length, notOk: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ':' + x.status + ':' + (x.message || x.warning || '').slice(0, 80)).join(' | ') }; });
  await exOn(true);
  await openJ(rsaved); await page.waitForTimeout(1500); await settle();
  let ex = await krnState();
  ok(ex.engine !== 'mesh' && !ex.fb && !ex.bad && near(ex.vol, vSaved, 2), `Exact Solids on: the wheel is built exactly, no fallback (engine ${ex.engine}, ${ex.method}, volume ${ex.vol}, the faceted ${vSaved.toFixed(3)}; status "${ex.status.slice(0, 160)}")`);
  ok(/Exact Solids/i.test(ex.status) || /exact/i.test(await page.evaluate(() => document.querySelector('[data-krn]')?.textContent || document.body.textContent.slice(0, 0))), 'the status bar says Exact Solids');
  await shot('mw1072-1-exact-on');
  { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-cmd="export-step"]').click())]);
    const file = path.join(h.OUT, 'ratchet-exact.step'); await dl.saveAs(file); const text = fs.readFileSync(file, 'utf8'), c = (re) => (text.match(re) || []).length;
    ok(c(/\bPLANE\(/g) >= 34 && c(/CYLINDRICAL_SURFACE\(/g) >= 33 && !/TRIANGULATED|TESSELLATED|FACETED/.test(text), `Export STEP: ${c(/ADVANCED_FACE\(/g)} faces, ${c(/\bPLANE\(/g)} planes, ${c(/CYLINDRICAL_SURFACE\(/g)} cylinders, no triangles`);
    ok(c(/ADVANCED_FACE\(/g) === 100 || c(/ADVANCED_FACE\(/g) >= 66, `the face count is the wheel's (${c(/ADVANCED_FACE\(/g)}): 16 teeth of tip, steep face, fillet and back, two ends, the bore`); }
  // both hands, rake and sharp teeth through the page
  for (const [label, patch] of [['locks counter-clockwise', { hand: 'left' }], ['rake 10', { rake: 10 }], ['tip flat 0 and root round 0', { tipLand: 0, rootR: 0 }], ['D bore with clearance', { boreShape: 'd', flat: 5, boreClear: 0.1 }]]) {
    await openJ(JSON.stringify({ ...rfile, features: rfile.features.map((f, k) => (k === 0 ? { ...f, ...patch } : f)) })); await page.waitForTimeout(800); await settle();
    const q = await krnState();
    ok(q.engine !== 'mesh' && !q.fb && !q.bad && q.vol > 7000, `${label}: built exactly (volume ${q.vol?.toFixed(3)})`);
  }
  // a fillet on a tooth edge and a sketch on the end face: sharp teeth build exactly; with rounded teeth the fillet chain is tangent and the default kernel builds it, in words
  const filletPart = async (patch, bore) => {   // the wheel, then a fillet on the edge between the end face and a steep face, a sketch on the end face and a boss
    await openJ(JSON.stringify({ ...rfile, features: rfile.features.map((f, k) => (k === 0 ? { ...f, ...patch } : f)) })); await page.waitForTimeout(800); await settle();
    return pc(async (bore) => {
      const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'), B = await import('/assets/apps/partcraft/dev/brep.js');
      const part = window.partcraft.part, g = part.features[0];
      const e = window.partcraft.regen.edges.find((x) => x.faces.some((n) => /\.end$/.test(n)) && (bore ? x.faces.some((n) => /\.bore$/.test(n)) : x.type === 'line' && x.faces.some((n) => /\.flank:/.test(n))));
      if (!e) return { error: 'no edge between the end face and a steep face' };
      const text = P.toJSON(part), j = JSON.parse(text);
      return { text, edge: B.edgeRef(e), gid: g.id };
    }, bore);
  };
  for (const [label, patch, exact, bore] of [['sharp teeth, a tooth edge', { tipLand: 0, rootR: 0 }, true, false], ['rounded teeth, the bore edge (named alike on both kernels)', {}, true, true], ['rounded teeth, a tooth edge', {}, false, false]]) {
    const q = await filletPart(patch, bore);
    if (q.error) { ok(false, `${label}: ${q.error}`); continue; }
    const text = await pc(async ([text, edge, gid]) => {
      const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
      const part = P.readPart(text); P.addFeature(part, 'fillet', { edges: [edge], r: 0.5 });
      const sk = S.newSketch(); S.addCircle(sk, [0, 0], 2); const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: gid, face: 'end' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 3 });
      return P.toJSON(part);
    }, [q.text, q.edge, q.gid]);
    await openJ(text); await page.waitForTimeout(1500); await settle();
    const f = await krnState();
    if (exact) ok(f.engine !== 'mesh' && !f.fb && !f.bad && f.vol > 7000, `${label}: a fillet on a tooth edge and a sketch with a boss on the end face build exactly (engine ${f.engine}, volume ${f.vol?.toFixed(3)})`);
    else ok(f.vol > 7000 && /mesh kernel/.test(f.status), `${label}: the fillet falls back in words and builds on the default kernel (${f.notOk}; engine ${f.engine}, ${/mesh kernel/.test(f.status) ? 'falls back in words: ' + f.status.slice(0, 200) : 'exact'}, volume ${f.vol?.toFixed(3)})`);
    await shot('mw1072-3-fillet-' + label.split(' ')[0]);
    if (exact && bore) {   // add-on off: the same part rebuilds on the default kernel with both steps; on again: exact
      await exOn(false); await openJ(text); await page.waitForTimeout(1200); await settle(); const off = await krnState();
      ok((!off.engine || off.engine === 'mesh') && !off.bad && f.vol && Math.abs(off.vol - f.vol) / f.vol < 0.01, `${label}: add-on off, the same part rebuilds on the default kernel with the fillet and the sketch (volume ${off.vol?.toFixed(3)}; engine ${off.engine}; ${off.notOk})`);
      await exOn(true); await openJ(text); await page.waitForTimeout(1500); await settle(); const on2 = await krnState();
      ok(on2.engine !== 'mesh' && !on2.fb && !on2.bad, 'add-on on again: exact again');
    }
  }
  await exOn(false);
  await openJ(rsaved); await page.waitForTimeout(1500); await settle();
  ex = await krnState();
  ok((!ex.engine || ex.engine === 'mesh') && near(ex.vol, vSaved, 1e-3), `Exact Solids off: the same wheel rebuilds on the default kernel (volume ${ex.vol})`);
  await exOn(true);
  await openJ(rsaved); await page.waitForTimeout(1500); await settle();
  ex = await krnState();
  ok(ex.engine !== 'mesh' && !ex.fb && !ex.bad, 'Exact Solids on again: exact again');
  // a spur gear is still the default kernel's, with the sentence
  await openJ(JSON.stringify({ format: 'partcraft', version: 2, name: 'Spur', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] })); await settle();
  await more('gear-spur'); await page.waitForTimeout(1200); await settle();
  ex = await krnState();
  ok((!ex.engine || ex.engine === 'mesh') && !!ex.fb, `a spur gear with Exact Solids on: the default kernel builds it and says so ("${ex.fb}")`);
  await shot('mw1072-2-spur-falls-back');
  await exOn(false);
  // old gear kinds save at the old version (checked above: a spur part is version 8)
  const real = h.problems.filter((x) => !/status of 429/.test(x));   // the server's rate limit on a page asset, not the app
  console.log('\nproblems on the page: ' + (real.length ? '\n  ' + real.join('\n  ') : 'none') + (h.problems.length > real.length ? ` (and ${h.problems.length - real.length} HTTP 429 from the server's rate limit)` : ''));
  ok(!real.length, 'no console error or page error');
} catch (e) { await h.failed(e); }
await h.finish();
