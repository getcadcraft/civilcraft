#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-corner-chamfer.mjs — MW.769 on the lab page: Chamfer, Type Corner, a corner clicked in the view; one and three
 * distances (with the arrows marked 1, 2, 3); the cut following a taller extrude; an inside step and a too long distance refused
 * with their reasons; save and open again; and the same part with the Exact Solids add-on on (built by the mesh kernel, said).
 *   node tools/partcraft-test/browser-corner-chamfer.mjs [--state <file>] [--out <dir>]
 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d
/*
 */
import fs from 'node:fs';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, tool, shot } = h;
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;
const settle = () => page.waitForTimeout(150);
const stats = async () => { await built(); await settle(); return pc(() => window.partcraft.regen.stats); };
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const iso = async () => { await pc(() => window.partcraft.view.view('iso')); await pc(() => window.partcraft.view.fit?.()); await page.waitForTimeout(150); };
const last = () => pc(() => window.partcraft.part.features.findLast((f) => f.type === 'chamfer'));
const result = () => pc(() => window.partcraft.regen.results.get(window.partcraft.part.features.findLast((f) => f.type === 'chamfer').id));
const box = (key) => page.locator(`.pc-right [data-param-key$=".${key}"]`);
const type = async (key, v) => { await box(key).fill(String(v)); await box(key).press('Enter'); return stats(); };
const click = async (p) => { const [x, y] = await proj(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await stats(); };
const tags = () => pc(() => [...document.querySelectorAll('.pc-handle-tag')].filter((e) => !e.hidden).map((e) => e.textContent).sort().join());

try {
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const prism = (name, pts) => {
    const part = P.newPart(name), sk = S.newSketch();
    const ids = pts.map(([x, y]) => S.addPoint(sk, x, y));
    ids.forEach((id, i) => S.addLine(sk, id, ids[(i + 1) % ids.length]));
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 20 });
    return part;
  };
  const openPart = async (part) => { await pc((t) => window.partcraft.openText(t, 'Cube.partcraft.json'), typeof part === 'string' ? part : JSON.stringify(part)); await stats(); };
  const cube = prism('Cube', [[0, 0], [20, 0], [20, 20], [0, 20]]);

  console.log('\n== 1: a 20 mm cube, Chamfer, Type Corner, one corner, 5 mm');
  await openPart(cube);
  await iso();
  await tool('chamfer');
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  await page.locator('.pc-right select:has(option[value="corner"])').selectOption('corner');
  await stats();
  await iso();
  ok((await last()).mode === 'corner' && /corner/i.test(await h.statusText() + await page.textContent('.pc-right')), 'Type Corner is chosen in pick mode');
  const [hx, hy] = await proj([0, 20, 0]);
  await page.mouse.move(hx + 3, hy + 2);
  await settle();
  await click([0, 20, 0]);
  let f = await last();
  ok(f.corners.length === 1 && f.corners[0].faces.length === 3, `clicking a corner picks it: ${JSON.stringify(f.corners[0])}; status "${(await h.statusText()).trim()}"`);
  await shot('cc-1-picking');
  await type('d', 5);
  await tool('pick-done');
  await page.waitForFunction(() => window.partcraft.mode === 'model');
  let s = await stats();
  ok((await result()).status === 'ok' && near(s.volume, 8000 - 125 / 6), `volume ${s.volume.toFixed(2)} mm³ (expected 7979.17)`);
  const face = await pc(() => window.partcraft.regen.faces.filter((x) => /\.bevel:/.test(x.name)).map((x) => [x.name, x.type, x.area]));
  ok(face.length === 1 && face[0][1] === 'plane' && near(face[0][2], Math.sqrt(3) / 4 * 50), `a triangle face ${JSON.stringify(face)}`);
  await iso();
  const [cx, cy] = await proj([5 / 3, 20 - 5 / 3, -5 / 3]);
  await page.mouse.click(cx, cy);
  const pk = await pc(() => window.partcraft.pick);
  ok(pk?.kind === 'face' && /\.bevel:0$/.test(pk.info?.name), `the new face can be picked: ${pk?.info?.name}; panel "${(await page.textContent('.pc-right')).replace(/\s+/g, ' ').slice(0, 90)}"`);
  await shot('cc-2-one');

  console.log('\n== several corners');
  await page.click(`.pc-tree [data-id="${f.id}"]`);
  await page.click('.pc-right button:has-text("Pick corners")');
  await stats(); await iso();
  await click([20, 20, 0]);
  ok((await last()).corners.length === 2, 'a second corner is added');
  await click([20, 20, 0]);
  ok((await last()).corners.length === 1, 'clicking it again drops it');
  await tool('pick-done');
  await stats();

  console.log('\n== 2: three distances 3, 5, 7');
  await page.click(`.pc-tree [data-id="${f.id}"]`);
  await page.locator('.pc-right label:has-text("Three distances") input, .pc-right input[type="checkbox"] + *:has-text("Three distances")').first().check().catch(async () => { await page.getByRole('checkbox', { name: /Three distances/ }).check(); });
  await stats();
  await type('d', 3); await type('d2', 5); s = await type('d3', 7);
  ok((await result()).status === 'ok' && near(s.volume, 8000 - 17.5), `volume ${s.volume.toFixed(2)} mm³ (expected 7982.50)`);
  await iso(); await settle();
  ok((await tags()) === '1,2,3', `the view marks the three edges: ${await tags()}`);
  ok((await page.textContent('.pc-tree')).includes('3 × 5 × 7 mm'), 'the history row reads 3 × 5 × 7 mm');
  await shot('cc-3-three');

  console.log('\n== 3: the extrude taller');
  const ex = await pc(() => window.partcraft.part.features.find((x) => x.type === 'extrude').id);
  await page.click(`.pc-tree [data-id="${ex}"]`);
  const depth = page.locator('.pc-right .pc-dimrow, .pc-right [data-param-key$=".depth"]').first();
  const dIn = (await depth.evaluate((e) => e.tagName)) === 'INPUT' ? depth : depth.locator('input').first();
  await dIn.fill('30'); await dIn.press('Enter');
  s = await stats();
  const at = (await result()).corners[0].p;
  ok((await result()).status === 'ok' && near(s.volume, 12000 - 17.5) && near(at[1], 30), `height 30: volume ${s.volume.toFixed(2)}, the cut is at the corner ${at.map((v) => v.toFixed(1))}`);
  await shot('cc-4-taller');

  console.log('\n== 4: refusals');
  await openPart(cube);
  const step = prism('Step', [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]]);
  await openPart(step);
  await iso();
  await tool('chamfer');
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  await page.locator('.pc-right select:has(option[value="corner"])').selectOption('corner');
  await stats(); await iso();
  await click([10, 20, -10]);
  let said = (await h.statusText()).trim();
  ok((await last()).corners.length === 0 && /inside corner/.test(said), `inside step: "${said}"`);
  await shot('cc-5-inside');
  await tool('pick-done');
  await openPart(cube);
  await iso();
  await tool('chamfer');
  await page.locator('.pc-right select:has(option[value="corner"])').selectOption('corner');
  await stats(); await iso();
  await click([0, 20, 0]);
  await tool('pick-done');
  s = await type('d', 25);
  const bad = await result();
  ok(bad.status === 'error' && /25 mm is longer than edge/.test(bad.message) && near(s.volume, 8000) && (await page.textContent('.pc-right')).includes('longer than edge'), `25 mm: "${bad.message}"; the part stays ${s.volume.toFixed(1)}`);
  await shot('cc-6-long');
  s = await type('d', 4);
  ok((await result()).status === 'ok' && near(s.volume, 8000 - 64 / 6), `back to 4 mm: ${s.volume.toFixed(2)}`);

  console.log('\n== parameter, save, open again');
  await page.click('#pc-tab-params');
  await page.fill('[data-new-name]', 'cut'); await page.fill('[data-new-expr]', '6'); await page.press('[data-new-expr]', 'Enter'); await settle();
  await page.click('#pc-tab-props');
  s = await type('d', '=cut');
  ok((await last()).d === 6 && near(s.volume, 8000 - 36), `=cut (6): ${s.volume.toFixed(2)}`);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.pc-tools [data-cmd="save"]')]);
  const saved = fs.readFileSync(await dl.path(), 'utf8');
  await h.open();
  await openPart(saved);
  s = await stats();
  ok(JSON.parse(saved).version === 102 && (await last()).mode === 'corner' && near(s.volume, 8000 - 36), `saved as version ${JSON.parse(saved).version}, opened again: ${s.volume.toFixed(2)}`);

  console.log('\n== 5: with Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is active');
  await openPart(saved);
  await page.waitForTimeout(1500);
  s = await stats();
  const krn = await pc(() => window.partcraft.regen.krn || null);
  const chip = await page.locator('.pc-chip[data-krn]').first().textContent().catch(() => '');
  const title = await page.locator('.pc-chip[data-krn]').first().getAttribute('title').catch(() => '');
  ok((await result()).status === 'ok' && near(s.volume, 8000 - 36) && !!krn?.fallback, `the part builds (${s.volume.toFixed(2)}) by the mesh kernel: ${JSON.stringify(krn?.fallback)}; chip "${chip}" / "${title}"; status "${(await h.statusText()).trim()}"`);
  await shot('cc-7-exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); delete p.on?.['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });

  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
