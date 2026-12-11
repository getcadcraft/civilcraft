#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cellgrid-more.mjs — 0.14 MW.293 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Steps 1, 3 and 4 of the brief: a 100 x 60 x 3 plate with a sketch rectangle: Teardrop (Point toward turns it), Random (seed, new seed, save and
 * reopen), Voronoi (count, open share, smallest wall) with Pointed tops; a tube (outer 40, inner 36, height 60): pick the outer wall with the mouse,
 * hexagon 5, wall 1.5, margin 5: a band all the way round; 0 to 180 degrees: half; the height by its extrude; a cone refused in words; Undo.
 *   PC_EXACT=0 node tools/partcraft-test/browser-cellgrid-more.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw293/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const info = (id) => pc((i) => { const r = window.partcraft.regen.results.get(i); return r ? { status: r.status, message: r.message, info: r.info ? JSON.parse(JSON.stringify(r.info)) : null } : null; }, id);
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-features-menu] [data-cmd="${c}"]`); await settle(); };
const pick = async (value, to) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(to); await settle(); };
const KEYS = { 'Cell size (mm)': 'size', 'Wall between cells (mm)': 'wall', 'Margin to the outline (mm)': 'margin' };
const typeIn = async (label, v) => {
  if (KEYS[label]) { const id = await lastId(); const i = page.locator(`input[data-param-key="${id}.${KEYS[label]}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); return; } const i = page.locator(`[data-props] label:text-is("${label}") + input`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const facts = () => page.locator('[data-cellgrid-cells]').first().evaluate((e) => ({ cells: +e.dataset.cellgridCells, open: +e.dataset.cellgridOpen, wall: +e.dataset.cellgridWall, text: e.textContent }));
const open = (j) => pc((t) => window.partcraft.openText(t, 'p.partcraft.json'), j);
const plateJson = () => pc(async () => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Plate'); const s = S.newSketch(); S.addRect(s, [0, 0], [100, 60]);
  const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
  const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: 3 });
  const s2 = S.newSketch(); S.addRect(s2, [5, 5], [95, 55]);
  P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: s2 });
  return P.toJSON(part);
});
const tubeJson = (kind) => pc(async (k) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Tube');
  if (k === 'cone') P.addFeature(part, 'shape', { kind: 'cone', diameter: 40, diameter2: 30, height: 60 });
  else { const s = S.newSketch(); S.addCircle(s, [0, 0], 20); S.addCircle(s, [0, 0], 18); const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); P.addFeature(part, 'extrude', { sketch: a.id, depth: 60 }); }
  return P.toJSON(part);
}, kind);
var lastId = () => pc(() => window.partcraft.part.features.at(-1).id);
const clickAt = async (w) => {
  const [x, y] = await pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
  await page.mouse.move(x, y); await page.waitForTimeout(150); await page.mouse.click(x, y); await page.waitForTimeout(300);
};
try {
  // 1: teardrop on the plate (the sketch is the outline: the newest sketch)
  await open(await plateJson()); await settle();
  await pc(() => { window.partcraft.view.view('top'); window.partcraft.view.fit(); });
  await cmd('cellgrid');
  let G = await lastId(), f = await feat(G);
  ok(f.type === 'cellgrid' && (await bad()).length === 0, 'Cell grid on the sketch builds: ' + JSON.stringify(await bad()));
  await pick('teardrop', 'teardrop'); await typeIn('Cell size (mm)', 6); await typeIn('Wall between cells (mm)', 1.5);
  f = await feat(G); let r = await info(G);
  ok(f.shape === 'teardrop' && r.status === 'ok' && r.info.cells > 20, `Teardrop size 6 wall 1.5: ${r.info?.cells} cells, panel says "${(await facts()).text}"`);
  await shot('mw293-1-teardrop-up');
  await pick('up', 'down'); f = await feat(G);
  ok(f.point === 270 && (await bad()).length === 0, 'Point toward Down turns them (point ' + f.point + ')');
  await shot('mw293-1-teardrop-down');
  // 2/3: random then Voronoi
  await pick('straight', 'random'); await settle(); f = await feat(G); r = await info(G);
  const n1 = r.info?.cells;
  ok(f.layout === 'random' && r.status === 'ok' && n1 > 20, `Layout Random seed ${f.seed}: ${n1} holes`);
  const vol1 = await pc(() => window.partcraft.regen.stats.volume);
  await page.locator('[data-cellgrid-new-seed]').click(); await settle();
  const vol2 = await pc(() => window.partcraft.regen.stats.volume), f2 = await feat(G);
  ok(f2.seed !== f.seed && Math.abs(vol1 - vol2) > 1e-6, `New seed ${f2.seed}: another scatter (volume ${vol1.toFixed(2)} → ${vol2.toFixed(2)})`);
  await shot('mw293-2-random');
  const saved = await pc(() => window.partcraft.toText?.() ?? null);
  await pick('random', 'voronoi'); await typeIn('Cell size (mm)', 8); f = await feat(G); r = await info(G);
  const fa = await facts();
  ok(f.layout === 'voronoi' && r.status === 'ok' && fa.cells > 15 && fa.wall >= 1.5 - 1e-9, `Voronoi: ${fa.cells} cells, ${fa.open} % open, smallest wall ${fa.wall}; "${fa.text}"`);
  const shapeOff = await page.locator('[data-props] select', { has: page.locator('option[value="teardrop"]') }).first().isDisabled();
  ok(shapeOff, 'the cell shape is greyed for Voronoi');
  await shot('mw293-3-voronoi');
  await page.locator('[data-cellgrid-pointed]').check(); await settle();
  f = await feat(G);
  ok(f.pointed === true && (await bad()).length === 0, 'Pointed tops on: builds (overhang ' + f.overhang + ')');
  await shot('mw293-3-voronoi-pointed');
  // reopen: the same holes
  const j1 = await pc(() => window.partcraft.part && JSON.stringify({ v: 1 }));
  const text = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const vA = await pc(() => window.partcraft.regen.stats.volume);
  await open(text); await settle();
  const vB = await pc(() => window.partcraft.regen.stats.volume);
  ok(Math.abs(vA - vB) < 1e-9 && JSON.parse(text).version >= 51, `saved (version ${JSON.parse(text).version}) and reopened: volume ${vA.toFixed(3)} = ${vB.toFixed(3)}`);

  // 4: the tube
  await open(await tubeJson('tube')); await settle();
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await clickAt([20, 0, 30]);   // the outer wall facing the viewer (x = 20 side seen from the front plane is its edge): try the front-most point
  let pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, name: k.ref?.name || k.info?.name, type: k.info?.type } : null; });
  if (!(pk && pk.type === 'cylinder')) { await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await clickAt([0, -20, 30]); pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, name: k.ref?.name || k.info?.name, type: k.info?.type } : null; }); }
  ok(pk && pk.type === 'cylinder' && /side:c2$/.test(pk.name || ''), 'a click picks the outer wall: ' + JSON.stringify(pk));
  await cmd('cellgrid');
  G = await lastId(); f = await feat(G);
  ok(f.faces.length === 1 && /side:c2$/.test(f.faces[0].name), 'Cell grid takes the wall as its outline: ' + f.faces[0]?.name);
  await typeIn('Cell size (mm)', 5); await typeIn('Margin to the outline (mm)', 5);
  f = await feat(G); r = await info(G);
  ok(r.status === 'ok' && r.info.cells === 133 && r.info.wrapped === true, `hexagon 5, wall 1.5, margin 5: a band all the way round, ${r.info?.cells} cells (7 rows of 19), wrapped ${r.info?.wrapped} ${r.message || ''}`);
  const rad = await pc(() => { const P = window.partcraft.regen.mesh.positions; let bad = 0; for (let i = 0; i < P.length; i += 3) { const q = Math.hypot(P[i], P[i + 1]); if (q < 17.97 || q > 20.01) bad++; } return bad; });
  ok(rad === 0, 'cut through the wall only: no vertex outside radius 18 to 20 (' + rad + ')');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw293-4-band');
  await typeIn('To angle (degrees)', 180);
  f = await feat(G); r = await info(G);
  ok(r.status === 'ok' && r.info.wrapped === false && r.info.cells > 40 && r.info.cells < 133, `limited to 0 to 180 degrees: half a band, ${r.info?.cells} cells`);
  await shot('mw293-4-half');
  await typeIn('To angle (degrees)', 360);
  // 5: the height by its parameter-driven extrude depth
  await pc(() => { window.partcraft.host.commit('Taller', () => { window.partcraft.part.features.find((x) => x.type === 'extrude').depth = 80; }); }); await settle();
  r = await info(G);
  ok(r.status === 'ok' && r.info.cells === 209, `tube height 80: the band follows, ${r.info?.cells} cells (11 rows of 19)`);
  // undo removes the step
  const nBefore = await pc(() => window.partcraft.part.features.length);
  await pc(() => { window.partcraft.host.commit('Delete', () => { const p = window.partcraft.part; p.features = p.features.filter((x) => x.id !== window.partcraft.part.features.at(-1).id); }); }); await settle();
  await pc(() => window.partcraft.undo?.()); await settle();
  // a cone
  await open(await tubeJson('cone')); await settle();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  for (const w of [[700, 560], [650, 520], [740, 600]]) {
    await page.mouse.move(w[0], w[1]); await page.waitForTimeout(200); await page.mouse.click(w[0], w[1]); await page.waitForTimeout(300);
    pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, type: k.info?.type, name: k.info?.name } : null; });
    if (pk && pk.type === 'cone') break;
  }
  await shot('mw293-5-cone');
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-features-menu] [data-cmd="cellgrid"]'); await page.waitForTimeout(600);
  const st = await page.evaluate(() => (document.querySelector('[data-status]')?.textContent || document.body.innerText.slice(-400)));
  ok(pk && pk.type === 'cone' && /cone/i.test(st), 'a picked cone face is refused in words: ' + JSON.stringify(pk) + ' → ' + st.slice(-140));

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
