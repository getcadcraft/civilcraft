#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-extrude-twist.mjs — 0.14 MW.226 on the lab page: Twist typed into the Extrude panel (with a taper, a parameter, a hole,
 * a cut, save and reopen, Check for 3D printing), then Exact Solids switched on and Twist typed into a Sweep's panel.
 *   PC_EXACT=0 node tools/partcraft-test/browser-extrude-twist.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import { startHarness, cliArgs } from './browser-harness.mjs';

if (process.env.PC_EXACT !== '0') throw new Error('Run with PC_EXACT=0: this is a check of the page as it ships.');
const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ctx, ok, pc, built, shot, nearRel } = h;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const last = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { id: f.id, type: f.type, twist: f.twist ?? null, taper: f.taper ?? null, status: r?.status, message: r?.message || '', warning: r?.warning || '', krn: window.partcraft.regen.krn || null }; });
// is there a mesh vertex at height y whose distance round the axis matches (x, z)?
const vertex = (q) => pc((p) => { const v = window.partcraft.regen.mesh.positions; for (let i = 0; i < v.length; i += 3) if (Math.hypot(v[i] - p[0], v[i + 1] - p[1], v[i + 2] - p[2]) < 1e-3) return true; return false; }, q);
const open = async (build, name = 'Twist') => {
  await pc(() => window.partcraft.selectFeature(null));
  const json = await pc(build);
  await pc(([t, n]) => window.partcraft.openText(t, n), [json, name + '.partcraft.json']);
  await settle();
  await pc(() => { const p = window.partcraft; p.selectFeature(p.part.features.at(-1).id); p.view.view('iso'); p.view.fit(); });
  await page.waitForTimeout(250);
};
const box = (key) => `[data-props] input[data-param-key="${key}"], input[data-param-key="${key}"]:visible`;
const type = async (field, value) => {
  const id = (await last()).id, sel = box(`${id}.${field}`);
  await page.locator(sel).first().fill(String(value));
  await page.locator(sel).first().press('Enter');
  await settle();
};
const squarePart = () => {
  const { P, S } = window.partcraft, part = P.newPart('Column');
  const a = S.newSketch(); S.addRect(a, [-10, -10], [10, 10]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
  P.addFeature(part, 'extrude', { sketch: s.id, depth: 60 });
  return P.toJSON(part);
};
const printCheck = async () => {
  await page.evaluate(() => document.querySelector('[data-cmd="export-print"]').click());
  await page.waitForSelector('dialog[open]', { timeout: 30000 });
  await page.waitForTimeout(600);
  // the "did it fit" question comes first on a part that was printed before: not here
  const text = await page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.textContent).join(' | '));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  return text;
};

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  console.log('\n== 1. a 20 square, Extrude 60, Twist 90');
  await open(squarePart);
  ok(nearRel(await vol(), 24000, 1e-9), `straight column ${await vol()}`);
  await type('twist', 90);
  let r = await last();
  ok(r.twist === 90 && r.status === 'ok', `typed 90 in the Twist box: ${r.status} ${r.message}`);
  const c45 = Math.SQRT2 * 10;
  ok(await vertex([0, 30, -c45]) && await vertex([c45, 30, 0]), 'half way up the corners stand 45° round');
  ok(await vertex([10, 60, -10]) && await vertex([-10, 60, 10]), 'the top is the square (a quarter turn of a square lands on itself)');
  ok(nearRel(await vol(), 24000, 2e-3), `volume ${await vol()} against 24000 straight`);
  const label = await page.evaluate(() => document.querySelector('[data-props]')?.textContent || document.body.textContent);
  ok(/Twist \(°\)/.test(label) && /flat facets/.test(label), 'the panel names Twist and says the sides are approximate');
  await shot('mw226-1-twist90');
  const said = await printCheck();
  ok(/Ready to print: closed all round/.test(said), `Check for 3D printing: ${said.slice(0, 220)}`);

  console.log('\n== 2. Taper 5, then Twist = turn');
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
  await type('taper', 5);
  const d = 60 * Math.tan(5 * Math.PI / 180), s = 10 - d;
  r = await last();
  ok(r.taper === 5 && r.status === 'ok' && await vertex([s, 60, -s]), `the top is smaller (half side ${s.toFixed(4)}) and the part builds ${r.message}`);
  await shot('mw226-2-taper');
  await pc(() => window.partcraft.paramsUI.showTab('params'));
  await page.locator('[data-params] tfoot input').nth(0).fill('turn');
  await page.locator('[data-params] tfoot input').nth(1).fill('180');
  await page.click('[data-params] [data-add-var]');
  await settle();
  await pc(() => { const p = window.partcraft; p.paramsUI.showTab('props'); p.selectFeature(p.part.features.at(-1).id); });
  await type('twist', '=turn');
  r = await last();
  ok(r.twist === 180 && r.status === 'ok' && await vertex([-s, 60, s]), `=turn rebuilds at ${r.twist}°`);
  await pc(() => window.partcraft.paramsUI.showTab('params'));
  const expr = '[data-params] tr[data-var="turn"] td:nth-child(2) input';
  await page.fill(expr, '45'); await page.press(expr, 'Enter'); await settle();
  r = await last();
  ok(r.twist === 45 && r.status === 'ok', `changing turn to 45 turns the extrude to ${r.twist}°`);
  await pc(() => window.partcraft.paramsUI.showTab('props'));

  console.log('\n== 3. a hole twists with the outline; a twisted cut');
  await open(() => {
    const { P, S } = window.partcraft, part = P.newPart('Holed');
    const a = S.newSketch(); S.addRect(a, [-10, -10], [10, 10]); S.addRect(a, [3, -2], [7, 2]);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: sk.id, depth: 60 });
    return P.toJSON(part);
  });
  await type('twist', 45);
  const a = Math.PI / 4, turn = (x, y) => [x * Math.cos(a) - y * Math.sin(a), 60, -(x * Math.sin(a) + y * Math.cos(a))];
  ok((await last()).status === 'ok' && await vertex(turn(7, 2)) && await vertex(turn(3, -2)), 'the hole\'s corners are turned 45° about the outline\'s centre at the top');
  ok(nearRel(await vol(), 384 * 60, 2e-3), `volume ${await vol()} (23040)`);
  ok(/closed all round/.test(await printCheck()), 'closed');
  await pc(() => window.partcraft.view.view('top')); await pc(() => window.partcraft.view.fit()); await shot('mw226-3-hole');
  await open(() => {
    const { P, S } = window.partcraft, part = P.newPart('Cut');
    const a = S.newSketch(); S.addRect(a, [-20, -20], [20, 20]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 30 });
    const b = S.newSketch(); S.addRect(b, [-5, -5], [5, 5]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: 10, op: 'cut' });
    return P.toJSON(part);
  });
  await type('twist', 45);
  r = await last();
  ok(r.status === 'ok' && nearRel(await vol(), 47000, 2e-3), `a twisted cut: ${await vol()} (47000) ${r.message}`);
  await shot('mw226-3-cut');

  console.log('\n== 4. save, reopen; a part without twist');
  await open(squarePart);
  const plain = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(plain).version === 2 && !/twist/.test(plain), 'without a twist the file is version 2 with no twist field, as before');
  await type('twist', 90);
  await type('twist', 0);
  const zero = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(zero).version === 2 && !/"twist"/.test(zero), 'back to 0 the field is gone again');
  await type('twist', 120);
  const before = await vol();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.evaluate(() => document.querySelector('[data-cmd="save"]').click())]);
  const saved = fs.readFileSync(await dl.path(), 'utf8');
  const j = JSON.parse(saved);
  ok(j.version === 29 && j.features.at(-1).twist === 120, `saved ${dl.suggestedFilename()}: version ${j.version}, twist ${j.features.at(-1).twist}`);
  await open(squarePart);
  await pc((t) => window.partcraft.openText(t, 'Back.partcraft.json'), saved);
  await settle();
  ok((await last()).twist === 120 && (await vol()) === before, `reopened: the same solid (${await vol()})`);

  console.log('\n== greyed where a twist is not built');
  await pc(() => { const p = window.partcraft; p.selectFeature(p.part.features.at(-1).id); });
  await page.locator('[data-props] select:has(option[value="next"])').first().selectOption('next');
  await settle();
  const grey = await page.evaluate(() => { const i = document.querySelector('input[data-twist]'); return { disabled: i?.disabled, text: document.querySelector('[data-props]')?.textContent || '' }; });
  ok(grey.disabled === true && /blind or a mid-plane/.test(grey.text) && (await last()).twist === null, 'End = Up to next: Twist is greyed with its reason and the value is dropped');

  console.log('\n== 5. Exact Solids on: Sweep with Twist');
  await open(squarePart);
  await type('twist', 90);
  await page.click('[data-kernel]');
  await page.getByRole('menuitem', { name: /Exact Solids/ }).or(page.locator('button, a, li', { hasText: /^\s*Exact Solids\s*$/ })).first().click();
  await page.waitForFunction(() => !!window.ccExactSolids && window.partcraft.regen.krn, null, { timeout: 90000 });
  await settle();
  r = await last();
  ok(r.status === 'ok' && r.krn?.fallback && /stepped flat facets/.test(r.warning), `a twisted extrude with Exact Solids on: "${r.warning}"`);
  for (const [name, path, want, tol] of [['line', 'line', 32 * 60, 1e-4], ['line and arc', 'bend', 32 * (20 + 10 * Math.PI), 2e-3]]) {
    await open(new Function(`
      const { P, S } = window.partcraft, part = P.newPart('Sweep');
      const a = S.newSketch(); S.addRect(a, [-4, -2], [4, 2]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
      const b = S.newSketch();
      ${path === 'line' ? 'S.addLine(b, [0, 0], [0, 60]);' : 'S.addLine(b, [0, 0], [0, 20]); S.addArc(b, [20, 20], [20, 40], [0, 20]);'}
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
      P.addFeature(part, 'sweep', { sketch: s1.id, path: [{ sketch: s2.id }] });
      return P.toJSON(part);
    `), 'Sweep');
    await type('twist', 180);
    r = await last();
    ok(r.twist === 180 && r.status === 'ok' && !r.krn.fallback, `${name}: Twist 180 typed in the Sweep panel builds (${r.status} ${r.message}, ${r.krn?.engine} ${r.krn?.method})`);
    ok(nearRel(await vol(), want, tol), `${name}: volume ${await vol()} (${want})`);
    if (path === 'line') ok(await vertex([4, 60, -2]) && await vertex([-4, 60, 2]), 'the end rectangle is the start turned half a turn');
    await shot('mw226-5-sweep-' + path);
  }
  await type('scale', 0.5);
  r = await last();
  ok(r.status === 'ok' && !r.krn.fallback, `with End scale 0.5 as well: ${r.status} ${r.message} ${await vol()}`);
  await shot('mw226-5-sweep-scale');

  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(!bad.length, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
