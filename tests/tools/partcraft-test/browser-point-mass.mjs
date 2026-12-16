#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-point-mass.mjs — 0.15 MW.723: the Center of mass point in the page as it ships, https://getcadcraft.com/lab/partcraft
 * (headless Chromium). First the mesh kernel, as PartCraft ships; then the Exact Solids add-on, where the part has two bodies.
 * A person's path: Features › More › Point, the Type list, the point's panel, Measure › Mass properties, Save and open again.
 *   PC_EXACT=0 node tools/partcraft-test/browser-point-mass.mjs [--state <file>] [--out <dir>]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/shots/mw723'), exact: false });
const { page, ok, pc, built, shot } = h;
const near3 = (a, b, tol) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= tol);
const openPart = async (build) => {
  const json = await pc(build);
  await pc((t) => window.partcraft.openText(t, 'mass.partcraft.json'), json);
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(150);
};
const addPoint = async () => {
  await page.click('[data-features-menu] > summary');
  await page.click('[data-features-menu] [data-cmd="point"]');
  await built();
};
const typeSelect = () => page.locator('[data-props] label', { hasText: 'Type' }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::select[1]');
const setMass = async () => { await typeSelect().selectOption('mass'); await built(); };
const panelAt = async () => { const s = await page.textContent('[data-props] [data-point-at]').catch(() => null); return s ? s.split(',').map((v) => Number(v.trim())) : null; };
const results = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ' ' + r.status + ' ' + (r.message || '')).join('; '));
const lastAt = () => pc(() => { const f = window.partcraft.part.features.filter((x) => x.type === 'point').pop(); return window.partcraft.regen.refGeom.get(f.id)?.p || null; });
const select = async (id) => { await page.locator(`.pc-node[data-id="${id}"]`).first().click(); await page.waitForTimeout(150); };
const box = () => {
  const { P, S } = window.partcraft;
  const part = P.newPart('Mass');
  const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  return P.toJSON(part);
};

try {
  console.log('\n== 1. a box 100 x 60 x 20 (mesh kernel, as PartCraft ships)');
  await openPart(box);
  await addPoint();
  ok((await typeSelect().locator('option[value="mass"]').textContent()) === 'Center of mass', 'the Type list offers Center of mass');
  await setMass();
  const p1 = await pc(() => window.partcraft.part.features.at(-1).id);
  ok(near3(await panelAt(), [50, 30, 10], 1e-3), `the panel reads At ${await page.textContent('[data-props] [data-point-at]')} (${await results()})`);
  ok(!(await page.$('[data-props] [data-mass-body]')), 'one solid: no Body list');
  ok(/center of volume/.test(await page.textContent('[data-props]')), 'the panel says what it is');
  await shot('1-box');

  console.log('\n== 2. a 40 mm cube on one end of the top, and a point after it');
  await pc(async () => {
    const { P, S } = window.partcraft;
    await window.partcraft.commit('cube', (part) => {
      const p = part || window.partcraft.part;
      const bx = p.features.find((f) => f.type === 'extrude');
      const a = S.newSketch(); S.addRect(a, [0, 10], [40, 50]);
      const s = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: bx.id, face: 'end' }, sketch: a });
      P.addFeature(p, 'extrude', { sketch: s.id, depth: 40 });
    });
  });
  await built();
  await addPoint();
  await setMass();
  const at2 = await panelAt();
  ok(near3(await lastAt(), [7280000 / 184000, 30, 3760000 / 184000], 1e-3), `the point after the cube: At ${at2} (${await results()})`);
  ok(near3(await pc((id) => window.partcraft.regen.refGeom.get(id).p, p1), [50, 30, 10], 1e-3), 'the point before the cube has not moved');
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  await page.waitForSelector('[data-measure-mass]');
  await page.click('[data-measure-mass]');
  await page.waitForFunction(() => { let n = document.querySelector('[data-measure-mass]'); while (n && !/Volume/.test(n.textContent)) n = n.parentElement; return !!n; }, null, { timeout: 20000 });
  const card = await pc(() => { let n = document.querySelector('[data-measure-mass]'); while (n && !/Volume/.test(n.textContent)) n = n.parentElement; return n.innerText; });
  const lines = card.split('\n');
  const k = lines.findIndex((l) => /cent(er|re) of mass/i.test(l));
  const read = lines.slice(k, k + 2).join(' ').trim();
  const nums = (read.match(/-?\d+(\.\d+)?/g) || []).map(Number).slice(-3);
  ok(nums.length === 3 && near3(nums, at2, 0.01), `Measure › Mass properties says "${read}", the point says ${at2}`);
  await shot('2-cube-measure');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  console.log('\n== 3. the box gets longer: the point and a plane through it move');
  await pc(async (id) => {
    await window.partcraft.commit('plane', (part) => {
      const p = part || window.partcraft.part;
      window.partcraft.P.addFeature(p, 'plane', { mode: '3pt', points: [{ kind: 'ref', feature: id }, { kind: 'fixed', p: [0, 0, 0] }, { kind: 'fixed', p: [0, 30, 0] }] });
    });
  }, p1);
  await built();
  const planeId = await pc(() => window.partcraft.part.features.at(-1).id);
  const before = await pc((id) => window.partcraft.regen.refGeom.get(id)?.frame.n, planeId);
  await pc(async () => {
    await window.partcraft.commit('longer', (part) => {
      const p = part || window.partcraft.part;
      for (const e of p.features[0].sketch.entities) if (e.type === 'point' && Math.abs(e.x - 100) < 1e-9) e.x = 140;
    });
  });
  await built();
  const moved = await pc((id) => window.partcraft.regen.refGeom.get(id)?.p, p1);
  const plane = await pc((id) => window.partcraft.regen.refGeom.get(id), planeId);
  ok(near3(moved, [70, 30, 10], 1e-3), `the point moved to ${moved} (${await results()})`);
  ok(plane && Math.abs(plane.frame.n.reduce((a, v, i) => a + v * (moved[i] - plane.frame.o[i]), 0)) < 1e-6, `the plane still goes through it`);
  ok(plane && before && Math.hypot(...plane.frame.n.map((v, i) => v - before[i])) > 0.05, `and it turned with it (normal ${before?.map((v) => v.toFixed(4))} then ${plane?.frame.n.map((v) => v.toFixed(4))})`);
  await select(p1);
  ok(near3(await panelAt(), [70, 30, 10], 1e-3), 'and the panel reads the new place');

  console.log('\n== 5. save and open again');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(text).version === 85, 'the saved file says version ' + JSON.parse(text).version);
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'mass.partcraft.json'), text);
  await built();
  ok(near3(await pc((id) => window.partcraft.regen.refGeom.get(id)?.p, p1), moved, 1e-6), 'after a reload the point is at the same place');
  await select(p1);
  ok((await typeSelect().inputValue()) === 'mass', 'and is still a Center of mass point');
  await shot('5-reloaded');

  console.log('\n== 4. the first feature of an empty part');
  await openPart(() => window.partcraft.P.toJSON(window.partcraft.P.newPart('Empty')));
  await addPoint();
  await setMass();
  const first = await pc(() => [...window.partcraft.regen.results.values()][0]);
  ok(first.status === 'error' && first.message === 'There is no solid before this point yet.', `refused in words: "${first.message}"`);
  await shot('4-empty');
  await pc(async () => {
    const { P, S } = window.partcraft;
    await window.partcraft.commit('box', (part) => {
      const p = part || window.partcraft.part;
      const a = S.newSketch(); S.addRect(a, [0, 0], [10, 10]);
      const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
      P.addFeature(p, 'extrude', { sketch: s.id, depth: 5 });
    });
  });
  await built();
  ok(await pc(() => !!window.partcraft.regen.mesh && Math.abs(window.partcraft.regen.stats.volume - 500) < 1e-6), 'the part still builds');

  console.log('\n== two bodies with Exact Solids: the Body list');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Two');
    const sk = (x0, y0, x1, y1) => { const a = S.newSketch(); S.addRect(a, [x0, y0], [x1, y1]); return P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a }); };
    P.addFeature(part, 'extrude', { sketch: sk(0, 0, 100, 50).id, depth: 20 });
    P.addFeature(part, 'extrude', { sketch: sk(60, 10, 140, 40).id, depth: 30, op: 'new' });
    return P.toJSON(part);
  });
  await addPoint();
  await setMass();
  await page.waitForSelector('[data-props] [data-mass-body]', { timeout: 30000 }).catch(() => {});
  ok(await pc(() => !!window.partcraft.regen.krn && window.partcraft.regen.bodies.length === 2), 'built on Exact Solids, two bodies');
  const whole = [(100000 * 50 + 72000 * 100) / 172000, 25, (100000 * 10 + 72000 * 15) / 172000];
  ok(near3(await panelAt(), whole, 1e-3), `Whole part: At ${await panelAt()} (${await results()})`);
  const opts = await page.locator('[data-props] [data-mass-body] option').allTextContents();
  ok(opts.length === 3 && opts[0] === 'Whole part', 'the Body list: ' + opts.join(' | '));
  const second = await pc(() => window.partcraft.regen.bodies[1].id);
  await page.selectOption('[data-props] [data-mass-body]', second);
  await built();
  ok(near3(await panelAt(), [100, 25, 15], 1e-3), `one body: At ${await panelAt()}`);
  await shot('6-one-body');
} catch (e) { await h.failed(e); }
const bad = h.problems.filter((p) => !/status of 429/.test(p));
ok(!bad.length, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
await h.finish();
