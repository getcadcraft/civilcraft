#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-krn-sweeploft.mjs — FX.890: Sweep and Loft chosen from the menu, in https://getcadcraft.com/lab/partcraft (headless
 * Chromium), with the Exact Solids add-on off (the words say what is needed) and then on (both build). The other Exact Solids
 * features (rib, split, path pattern, shell) are chosen from the menu too, and Export › IGES is run.
 *
 *   PC_EXACT=0 node tools/partcraft-test/browser-krn-sweeploft.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

if (process.env.PC_EXACT !== '0' && !process.argv.includes('--mesh')) throw new Error('Run with PC_EXACT=0: this check is of Exact Solids WITHOUT the OpenCascade oracle.');
const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok, pc, built, shot, nearRel } = h;
const PI = Math.PI;
const status = async () => (await h.statusText()) || '';
const menuBtn = (cmd) => page.evaluate((c) => { const b = document.querySelector(`[data-features-menu] [data-cmd="${c}"]`); return b ? { disabled: b.disabled, notBuilt: b.hasAttribute('data-not-built'), title: b.title } : null; }, cmd);
// the command itself: the menu's button is clicked in the page (which of the toolbar's buttons is showing depends on the layout)
const menu = async (cmd) => { await page.evaluate((c) => document.querySelector(`[data-features-menu] [data-cmd="${c}"]`).click(), cmd); await built(); await page.waitForTimeout(250); };
const count = () => pc(() => window.partcraft.part.features.length);
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const lastResult = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { type: f.type, status: r?.status, message: r?.message || '', krn: window.partcraft.regen.krn || null }; });
const props = () => page.evaluate(() => document.querySelector('[data-props]')?.textContent || '');
const openPart = async (build) => {
  await pc(() => window.partcraft.selectFeature(null));
  const json = await pc(build);
  await pc((t) => window.partcraft.openText(t, 'Swept.partcraft.json'), json);
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(150);
};
// profile: a circle r 5 on the top plane at the origin; path: 100 straight up on the front plane
const pipe = () => {
  const { P, S } = window.partcraft, part = P.newPart('Pipe');
  const a = S.newSketch(); S.addCircle(a, [0, 0], 5);
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
  const b = S.newSketch(); S.addLine(b, [0, 0], [0, 100]);
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
  return JSON.stringify(part);
};
// the same circle along a quarter arc of radius 50
const bend = () => {
  const { P, S } = window.partcraft, part = P.newPart('Bend');
  const a = S.newSketch(); S.addCircle(a, [0, 0], 5);
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
  const b = S.newSketch(); S.addArc(b, [50, 0], [50, 50], [0, 0]);
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
  return JSON.stringify(part);
};
// 40 square on the top plane, 20 square 30 above it
const frustum = () => {
  const { P, S } = window.partcraft, part = P.newPart('Frustum');
  const a = S.newSketch(); S.addRect(a, [-20, -20], [20, 20]);
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
  const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 30 });
  const b = S.newSketch(); S.addRect(b, [-10, -10], [10, 10]);
  P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: b });
  return JSON.stringify(part);
};
const loftSquareCircle = Object.fromEntries([['squareFirst', false], ['circleFirst', true]].map(([key, circleFirst]) => [key, new Function(`
  const { P, S } = window.partcraft, part = P.newPart('Blend');
  const sq = S.newSketch(); S.addRect(sq, [-20, -20], [20, 20]);
  const ci = S.newSketch(); S.addCircle(ci, [0, 0], 10);
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: ${circleFirst ? 'ci' : 'sq'} });
  const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 30 });
  P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: ${circleFirst ? 'sq' : 'ci'} });
  return JSON.stringify(part);
`)]));
const box = () => {
  const { P, S } = window.partcraft, part = P.newPart('Box');
  const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
  P.addFeature(part, 'extrude', { sketch: s.id, depth: 20 });
  P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 50 });
  return JSON.stringify(part);
};

try {
  console.log('\n== Exact Solids off');
  ok(!(await pc(() => !!window.ccExactSolids)), 'the add-on starts off');
  await openPart(pipe);
  for (const [cmd, label] of [['sweep', 'Sweep'], ['loft', 'Loft']]) {
    const b = await menuBtn(cmd), n = await count();
    ok(b && !b.disabled && b.notBuilt && /needs Exact Solids/.test(b.title), `More › ${label} tooltip: "${b && b.title}"`);
    await menu(cmd);
    const said = await status();
    ok(new RegExp(label + ' needs Exact Solids').test(said) && (await count()) === n, `choosing ${label}: "${said}", nothing added`);
  }
  await pc((t) => window.partcraft.openText(t, 'Made.partcraft.json'), await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Made');
    const a = S.newSketch(); S.addCircle(a, [0, 0], 5);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const b = S.newSketch(); S.addLine(b, [0, 0], [0, 100]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    P.addFeature(part, 'sweep', { sketch: s1.id, path: [{ sketch: s2.id }] });
    return JSON.stringify(part);
  }));
  await built();
  let r = await lastResult();
  ok(r.status === 'skipped' && /Sweep needs Exact Solids/.test(r.message), `a file with a Sweep says: "${r.message}"`);

  console.log('\n== switching Exact Solids on from the status bar');
  await page.click('[data-kernel]');
  await page.getByRole('menuitem', { name: /Exact Solids/ }).or(page.locator('button, a, li', { hasText: /^\s*Exact Solids\s*$/ })).first().click();
  await page.waitForFunction(() => !!window.ccExactSolids && window.partcraft.regen.krn, null, { timeout: 90000 });
  await built();
  r = await lastResult();
  ok(r.status === 'ok' && !r.krn.fallback && nearRel(await vol(), PI * 25 * 100, 1e-6), `the file's Sweep now builds: ${await vol()} (${PI * 2500}), engine ${r.krn.engine}`);

  console.log('\n== Sweep from the menu');
  for (const [name, make, want] of [['straight', pipe, PI * 25 * 100], ['quarter arc', bend, PI * 25 * 50 * PI / 2]]) {
    await openPart(make);
    await pc(() => window.partcraft.selectFeature(window.partcraft.part.features[0].id));
    const b = await menuBtn('sweep'), n = await count();
    ok(!b.disabled && !b.notBuilt && !/needs|not built/.test(b.title), `More › Sweep tooltip: "${b.title}"`);
    await menu('sweep');
    r = await lastResult();
    const v = await vol();
    ok((await count()) === n + 1 && r.type === 'sweep' && r.status === 'ok' && !r.krn.fallback, `${name}: a Sweep is added and built (${r.status} ${r.message}, krn ${JSON.stringify(r.krn)})`);
    ok(nearRel(v, want, 1e-4), `${name}: volume ${v}, by hand ${want}`);
  }
  ok(/Built by Exact Solids/.test(await props()), 'the Sweep panel describes what Exact Solids builds');
  await shot('krn-sweep');
  // 0.14 MW.226: Twist on that Sweep (a circle: the volume stays, the sides become fitted splines)
  await pc(() => { const p = window.partcraft; p.selectFeature(p.part.features.at(-1).id); });
  const turn = page.locator('input[data-twist]:visible').first();
  await turn.fill('180'); await turn.press('Enter'); await built(); await page.waitForTimeout(300);
  r = await lastResult();
  ok(r.status === 'ok' && !r.krn.fallback && nearRel(await vol(), PI * 25 * 50 * PI / 2, 2e-3), `Twist 180 on the bent Sweep: ${r.status} ${r.message}, volume ${await vol()}`);

  console.log('\n== Loft from the menu');
  await openPart(frustum);
  let n = await count();
  await menu('loft');
  r = await lastResult();
  ok((await count()) === n + 1 && r.type === 'loft' && r.status === 'ok' && !r.krn.fallback, `a Loft is added and built (${r.status} ${r.message})`);
  ok(nearRel(await vol(), 28000, 1e-6), `frustum volume ${await vol()} (28000)`);
  ok(/Built by Exact Solids/.test(await props()), 'the Loft panel describes what Exact Solids builds');
  ok(/Guide rails \(curves/.test(await props()) && (await page.locator('[data-loft-cond]').count()) === 2, 'the panel offers guide rails, and Start and End');
  await shot('krn-loft');
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  await page.evaluate(() => document.querySelector('[data-cmd="undo"]').click()); await built();
  ok((await count()) === n, 'Undo takes the Loft away');
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), saved); await built();
  ok(nearRel(await vol(), 28000, 1e-6), `saved and opened again: ${await vol()}`);

  console.log('\n== guide curves (MW.942)');
  // two squares 50 apart, a bowed guide up the corner x = 10, z = 10 (y is up)
  const guided = (off) => new Function(`
    const { P, S } = window.partcraft, part = P.newPart('Guided');
    const sq = () => { const s = S.newSketch(); S.addRect(s, [-10, -10], [10, 10]); return s; };
    const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sq() });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 50 });
    const b = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: sq() });
    const g = S.newSketch(); S.addArc(g, [-20 + ${off}, 25], [10 + ${off}, 0], [10 + ${off}, 50]);
    P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 10], n: [0, 0, 1] }, sketch: g });
    P.addFeature(part, 'loft', { sections: [{ sketch: a.id }, { sketch: b.id }] });
    return JSON.stringify(part);
  `);
  const loftId = () => pc(() => window.partcraft.part.features.at(-1).id);
  const tick = async () => { await pc((id) => window.partcraft.selectFeature(id), await loftId()); await page.locator('[data-props] [data-loft-rail]:visible').first().click(); await built(); await page.waitForTimeout(400); };
  await openPart(guided(0));
  await tick();
  r = await lastResult();
  const guide = await pc(() => window.partcraft.regen.results.get(window.partcraft.part.features.at(-1).id)?.gordon);
  ok(r.status === 'ok' && !r.krn.fallback && guide && guide.dev < 1e-4, `bowed guide ticked: ${r.status} ${r.message}, within ${guide?.dev} mm`);
  // the guide's middle: the arc about (-20, 25) through (10, 0) is farthest out at x = -20 + hypot(30, 25)
  const far = -20 + Math.hypot(30, 25);
  const reach = await pc(() => { const b = window.partcraft.regen.stats.bbox || window.partcraft.regen.bodies?.[0]?.box; return b ? b.max : null; });
  console.log(`    volume ${await vol()}, box max ${JSON.stringify(reach)}, guide reaches x = ${far}`);
  ok((await vol()) > 22000, `the side follows the guide outward: ${await vol()} mm3 (20000 without it)`);
  await shot('krn-loft-guide');
  await openPart(guided(1));
  await tick();
  r = await lastResult();
  ok(r.status === 'error' && /misses section .+ by 1(\.0+)? mm/.test(r.message), `a guide 1 mm off: "${r.message}"`);
  await shot('krn-loft-guide-off');

  console.log('\n== a tangent start on an extruded neck (MW.942)');
  await openPart(() => {
    const { P, S } = window.partcraft, part = P.newPart('Neck'), top = { kind: 'base', name: 'top' };
    const sk = (plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };
    const at = (d) => ({ kind: 'ref', feature: P.addFeature(part, 'plane', { mode: 'offset', planes: [top], d }).id });
    const a = sk(top, (s) => S.addCircle(s, [0, 0], 10));
    P.addFeature(part, 'extrude', { sketch: a.id, depth: 20 });
    const c = sk(at(20), (s) => S.addCircle(s, [0, 0], 10)), d = sk(at(50), (s) => S.addCircle(s, [0, 0], 24));
    P.addFeature(part, 'loft', { sections: [{ sketch: c.id }, { sketch: d.id }] });
    return JSON.stringify(part);
  });
  const cone = await vol();
  await pc((id) => window.partcraft.selectFeature(id), await loftId());
  await page.locator('[data-props] [data-loft-cond="startCond"]:visible').selectOption('tangent');
  await built(); await page.waitForTimeout(500);
  r = await lastResult();
  ok(r.status === 'ok' && !r.krn.fallback && (await vol()) < cone - 100, `Start: tangent builds, ${await vol()} against the cone's ${cone}`);
  await shot('krn-loft-tangent');
  // no crease at the join: of the drawn triangles that have a corner on the ring y = 20, r = 10, the normals there agree
  const crease = () => pc(() => {
    const m = window.partcraft.regen.mesh, P = m.positions, at = new Map();
    let worst = 0;
    const idx = m.indices || [...Array(P.length / 3).keys()];
    for (let i = 0; i < idx.length; i += 3) {
      const t = [0, 1, 2].map((k) => [0, 1, 2].map((c) => P[3 * idx[i + k] + c]));
      const u = t[1].map((x, c) => x - t[0][c]), v = t[2].map((x, c) => x - t[0][c]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
      if (!(l > 1e-9)) continue;
      for (const p of t) if (Math.abs(p[1] - 20) < 1e-3 && Math.abs(Math.hypot(p[0], p[2]) - 10) < 1e-2) { const key = Math.atan2(p[2], p[0]).toFixed(2); (at.get(key) || at.set(key, []).get(key)).push(n.map((x) => x / l)); }
    }
    for (const list of at.values()) for (const a of list) for (const b of list) worst = Math.max(worst, Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI);
    return { worst, points: at.size };
  });
  const smooth = await crease();
  await page.evaluate(() => document.querySelector('[data-cmd="view-zebra"]').click());
  await page.waitForTimeout(800);
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); });
  await page.waitForTimeout(600);
  await shot('krn-loft-zebra');
  console.log(`    join: largest angle between triangle normals ${smooth.worst.toFixed(2)} degrees at ${smooth.points} ring points`);
  ok(smooth.points > 8 && smooth.worst < 8, `no crease at the neck join (${smooth.worst.toFixed(2)} degrees; a cone there would make about 25)`);
  await page.evaluate(() => document.querySelector('[data-cmd="view-zebra"]').click());

  console.log('\n== a square lofted to a circle (either way round) does not twist; a mitred path; a swept cut');
  // ruled, corner to corner: h/3 (A1 + A2) + the mixed term of the square against its quarter arcs (the engine's arc speed is not quite even)
  const sq2ci = 10 * (1600 + 100 * PI + 8 * Math.SQRT2 * 200 / PI);
  for (const circleFirst of [false, true]) {
    await openPart(circleFirst ? loftSquareCircle.circleFirst : loftSquareCircle.squareFirst);
    await menu('loft');
    r = await lastResult();
    const v = await vol();
    ok(r.status === 'ok' && !r.krn.fallback && nearRel(v, sq2ci, 3e-3), `${circleFirst ? 'circle to square' : 'square to circle'}: volume ${v}, about ${sq2ci.toFixed(0)} (a twisted loft gives under 20000)`);
  }
  for (const [name, op, path2, want] of [['an L-shaped path', 'add', [60, 100], PI * 25 * 160], ['a swept cut through a block', 'cut', null, 160000 - PI * 25 * 100]]) {
    await openPart(pipe);
    await pc(([o, p2]) => {
      const { P, S, part } = window.partcraft, next = JSON.parse(JSON.stringify(part));
      if (p2) S.addLine(next.features[1].sketch, [0, 100], p2);
      if (o === 'cut') { const a = S.newSketch(); S.addRect(a, [-20, -20], [20, 20]); const s = P.addFeature(next, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(next, 'extrude', { sketch: s.id, depth: 100 }); }
      P.addFeature(next, 'sweep', { sketch: next.features[0].id, path: [{ sketch: next.features[1].id }], op: o });
      window.partcraft.openText(JSON.stringify(next), 'Swept.partcraft.json');
    }, [op, path2]);
    await built(); await page.waitForTimeout(300);
    r = await lastResult();
    ok(r.status === 'ok' && !r.krn.fallback && nearRel(await vol(), want, 1e-6), `${name}: ${await vol()}, by hand ${want}`);
  }

  console.log('\n== an end scale builds (0.14 MW.226); fixed orientation (built since MW.943)');
  await openPart(pipe);
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features[0].id));
  await menu('sweep');
  await pc(() => { window.partcraft.part.features.at(-1).scale = 2; window.partcraft.rebuild(); });
  await built(); await page.waitForTimeout(300);
  r = await lastResult();
  ok(r.status === 'ok' && !r.krn.fallback && nearRel(await vol(), PI * 25 * 100 * 7 / 3, 1e-5), `end scale 2: ${r.status} ${r.message}, volume ${await vol()}`);
  await pc(() => { const f = window.partcraft.part.features.at(-1); f.scale = 1; f.orient = 'fixed'; window.partcraft.rebuild(); });
  await built(); await page.waitForTimeout(300);
  r = await lastResult();
  ok(r.status === 'ok' && !r.krn.fallback && nearRel(await vol(), PI * 25 * 100, 1e-6), `Fixed orientation builds: ${r.status} ${r.message}, volume ${await vol()}`);

  console.log('\n== the other Exact Solids features, from the menu');
  await openPart(box);
  for (const cmd of ['split', 'pathpattern', 'rib', 'shell']) {
    const b = await page.evaluate((c) => { const x = document.querySelector(`.pc-tools [data-cmd="${c}"]`); return x ? { disabled: x.disabled, notBuilt: x.hasAttribute('data-not-built'), title: x.title } : null; }, cmd);
    ok(b && !b.disabled && !b.notBuilt && !/not built/.test(b.title), `${cmd}: not marked (${b && b.title})`);
  }
  n = await count(); await menu('split');
  ok((await count()) === n + 1, `Split adds a feature (${(await lastResult()).status}; "${await status()}")`);
  await openPart(box);
  n = await count(); await menu('pathpattern');
  console.log(`    path pattern: features ${n} -> ${await count()}, "${await status()}"`);
  ok(!/not built yet/i.test(await status()), 'Path pattern is not refused as not built');
  await openPart(box);
  n = await count(); await menu('rib');
  console.log(`    rib: features ${n} -> ${await count()}, "${await status()}"`);
  ok(!/not built yet/i.test(await status()), 'Rib is not refused as not built');
  await openPart(box);
  n = await count(); await page.evaluate(() => document.querySelector('.pc-tools [data-cmd="shell"]').click()); await built(); await page.waitForTimeout(250);
  ok((await count()) === n + 1 && (await lastResult()).type === 'shell', `Shell adds a feature ("${await status()}")`);

  console.log('\n== Export > IGES');
  await openPart(box);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.evaluate(() => document.querySelector('[data-cmd="export-iges"]').click())]);
  const iges = fs.readFileSync(await dl.path(), 'latin1');
  await page.waitForTimeout(500);
  ok(/\.ig(e)?s$/i.test(dl.suggestedFilename()) && /S\s*1\r?\n/.test(iges.slice(0, 400)) && iges.length > 1000, `${dl.suggestedFilename()}, ${iges.length} bytes; "${await status()}"`);

  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(!bad.length, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
