#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cellgrid.mjs — 0.13 MW.27 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * The nine acceptance steps of Cell grid: a 100 x 60 x 3 plate with a 60 x 30 sketch rectangle on its top; the Cell grid command from the
 * Features > More menu; hexagon 6, wall 1.5, margin 2, through (19 cells, volume against the closed form, the read-out), 80 x 30 (29 cells, same
 * step), a parameter on the size, circle / square / slot, clip on a circular outline, depth 1, a picked face (clear of a hole), margin 40 refused,
 * suppress / undo / save (version 8) / reopen, STL export and the print check.
 *   PC_EXACT=0 node tools/partcraft-test/browser-cellgrid.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw27/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const info = (id) => pc((i) => { const r = window.partcraft.regen.results.get(i); return r ? { status: r.status, message: r.message, info: r.info ? JSON.parse(JSON.stringify(r.info)) : null } : null; }, id);
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-features-menu] [data-cmd="${c}"]`); await settle(); };
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const pick = async (value, to) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(to); await settle(); };
const props = () => page.textContent('[data-props]').catch(() => '');
const PLATE = 100 * 60 * 3;
const HEX = Math.sqrt(3) / 2 * 36;
/** Cells fully inside a w x h rectangle centred on the lattice centre: the brute force of test-cellgrid.mjs, written out again here. */
function brute({ shape, size, wall, slotLength = 12, layout = 'staggered', angle = 0, w, h: hh }) {
  const p = size + wall, a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), stag = layout === 'staggered';
  let pu = p, pv = p, off = 0;
  if (shape === 'hexagon' || (shape === 'circle' && stag)) { pv = p * Math.sqrt(3) / 2; off = p / 2; } else if (shape === 'square' && stag) off = p / 2;
  else if (shape === 'slot') { pu = slotLength + wall; off = stag ? pu / 2 : 0; }
  const pts = [];
  if (shape === 'square') pts.push([-size / 2, -size / 2], [size / 2, -size / 2], [size / 2, size / 2], [-size / 2, size / 2]);
  else if (shape === 'hexagon') for (let k = 0; k < 6; k++) pts.push([size / Math.sqrt(3) * Math.cos(Math.PI / 6 + k * Math.PI / 3), size / Math.sqrt(3) * Math.sin(Math.PI / 6 + k * Math.PI / 3)]);
  else if (shape === 'circle') for (let k = 0; k < 64; k++) pts.push([size / 2 * Math.cos(2 * Math.PI * k / 64), size / 2 * Math.sin(2 * Math.PI * k / 64)]);
  else { const r = size / 2, L = slotLength / 2 - r; for (let k = 0; k <= 32; k++) { const t = -Math.PI / 2 + Math.PI * k / 32; pts.push([L + r * Math.cos(t), r * Math.sin(t)]); } for (let k = 0; k <= 32; k++) { const t = Math.PI / 2 + Math.PI * k / 32; pts.push([-L + r * Math.cos(t), r * Math.sin(t)]); } }
  let n = 0;
  for (let j = -120; j <= 120; j++) for (let i = -120; i <= 120; i++) {
    const lx = i * pu + (Math.abs(j) % 2 ? off : 0), ly = j * pv, cx = lx * c - ly * s, cy = lx * s + ly * c;
    if (pts.every((q) => Math.abs(cx + q[0] * c - q[1] * s) <= w / 2 + 1e-9 && Math.abs(cy + q[0] * s + q[1] * c) <= hh / 2 + 1e-9)) n++;
  }
  return n;
}
/** A plate 100 x 60 x 3 with a sketch on its top: the loops are rectangles [x0, y0, x1, y1] and circles [cx, cy, r]. */
const platePart = (loops) => pc(async (ls) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Plate'); const s = S.newSketch(); S.addRect(s, [0, 0], [100, 60]);
  const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
  const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: 3 });
  const s2 = S.newSketch(); for (const l of ls) { if (l.length === 4) S.addRect(s2, [l[0], l[1]], [l[2], l[3]]); else S.addCircle(s2, [l[0], l[1]], l[2]); }
  P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: s2 });
  return P.toJSON(part);
}, loops);
const open = async (loops) => { const j = await platePart(loops); await pc((t) => window.partcraft.openText(t, 'plate.partcraft.json'), j); await settle(); };
/** Replace the outline sketch's drawing (as editing the sketch would), as one history step. */
const redraw = async (loops) => { await pc(async (ls) => {
  const S = await import('/assets/apps/partcraft/dev/sketch.js');
  const sk = window.partcraft.part.features.filter((f) => f.type === 'sketch')[1];
  window.partcraft.host.commit('Edit sketch', () => { const s = S.newSketch(); for (const l of ls) { if (l.length === 4) S.addRect(s, [l[0], l[1]], [l[2], l[3]]); else S.addCircle(s, [l[0], l[1], l[2]].slice(0, 2), l[2]); } sk.sketch = s; });
}, loops); await settle(); };
const mark = (c) => console.log('\n== ' + c);

try {
  mark('MW.27 cell grid');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart(); await settle();
  await open([[20, 15, 80, 45]]);
  ok((await bad()).length === 0 && near(await vol(), PLATE, 1e-6), 'a plate 100 x 60 x 3 with a 60 x 30 sketch rectangle on its top: ' + (await vol()));

  // the command is in the Features > More menu, the Features toolbar group and the Pattern ribbon group
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd="cellgrid"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.join() === 'Cell grid', 'Features > More lists: ' + items.join(', '));
  await page.click('.pc-tools [data-features-menu] summary');
  const tb = await page.$$eval('.pc-tools [data-cmd="cellgrid"]', (b) => b.length);
  ok(tb >= 2, 'the command is also a Features toolbar button (' + tb + ' places)');

  // 1 and 2. hexagon 6, wall 1.5, margin 2, through
  await cmd('cellgrid');
  const G = await pc(() => window.partcraft.part.features.at(-1).id);
  let f = await feat(G), r = await info(G);
  ok(f.type === 'cellgrid' && f.shape === 'hexagon' && f.size === 6 && f.wall === 1.5 && f.margin === 2 && f.end === 'through' && !!f.sketch, `Cell grid added (${f.name}) on the sketch ${f.sketch}`);
  ok(r.status === 'ok' && (await bad()).length === 0, 'no error: ' + JSON.stringify(await bad()));
  ok(r.info.cells === 19, `19 cells inside the rectangle (closed form 19): ${r.info.cells}`);
  const A = HEX;
  ok(near((PLATE - await vol()) / (19 * A * 3), 1, 0.005), `removed ${(PLATE - await vol()).toFixed(2)} vs 19 x ${A.toFixed(4)} x 3 = ${(19 * A * 3).toFixed(2)} (${(100 * ((PLATE - await vol()) / (19 * A * 3) - 1)).toFixed(3)} %)`);
  let txt = await props();
  ok(/19 cells, 40\.\d+ % open, smallest wall 1\.5 mm/.test(txt), 'the panel says how many and the open share: ' + (txt.match(/\d+ cells[^.]*\.\d*[^.]*\./) || [''])[0]);
  const stray = await pc(() => { const m = window.partcraft.regen.mesh, P = m.positions; let n = 0; for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], edge = x < 1e-6 || x > 100 - 1e-6 || y < 1e-6 || y > 60 - 1e-6; if (!edge && (Math.abs(x - 50) > 28 + 1e-6 || Math.abs(y - 30) > 13 + 1e-6)) n++; } return n; });
  ok(stray === 0, 'no cut crosses the margin: ' + stray + ' vertices outside the 56 x 26 area');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(300); await pc(() => window.partcraft.view.fit()); await page.waitForTimeout(400);
  await shot('mw27-1-honeycomb');

  // 3. 80 x 30: more cells, same step; a parameter on the size
  const stepsBefore = await pc(() => window.partcraft.part.features.length);
  await redraw([[10, 15, 90, 45]]);
  r = await info(G);
  ok((await bad()).length === 0 && r.info.cells === 29 && (await pc(() => window.partcraft.part.features.length)) === stepsBefore, `80 x 30: ${r.info.cells} cells (closed form 29), same step (${stepsBefore} features)`);
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'cs', expr: '8' }], links: [{ target: id + '.size', expr: 'cs' }] }; PP.applyPartParams(p); }); }, G);
  await page.waitForTimeout(300); await settle();
  r = await info(G); f = await feat(G);
  ok(f.size === 8 && r.info.cells === brute({ shape: 'hexagon', size: 8, wall: 1.5, w: 76, h: 26 }), `parameter cs = 8: size ${f.size}, ${r.info.cells} cells (closed form ${brute({ shape: 'hexagon', size: 8, wall: 1.5, w: 76, h: 26 })})`);
  await pc(async () => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params.vars[0].expr = '5'; PP.applyPartParams(p); }); });
  await page.waitForTimeout(300); await settle();
  r = await info(G); f = await feat(G);
  ok(f.size === 5 && r.info.cells === brute({ shape: 'hexagon', size: 5, wall: 1.5, w: 76, h: 26 }), `edit the parameter to 5: the grid follows, size ${f.size}, ${r.info.cells} cells (closed form ${brute({ shape: 'hexagon', size: 5, wall: 1.5, w: 76, h: 26 })})`);
  await pc(async () => { window.partcraft.host.commit('Unlink', () => { const p = window.partcraft.part; delete p.params; }); });
  await redraw([[20, 15, 80, 45]]);
  await setField(G + '.size', 6); await setField(G + '.wall', 1.5);

  // 4. circle staggered 30, square straight, slot with a length
  const ex = {};
  await pick('hexagon', 'circle'); await pick('straight', 'staggered'); await setField(G + '.size', 5); await setField(G + '.wall', 1.7); await setField(G + '.angle', 30);
  r = await info(G); ex.circle = brute({ shape: 'circle', size: 5, wall: 1.7, angle: 30, w: 56, h: 26 });
  ok(r.status === 'ok' && r.info.cells === ex.circle, `circle, staggered, angle 30: ${r.info.cells} cells (closed form ${ex.circle})`);
  await shot('mw27-2-circles');
  await setField(G + '.angle', 0); await pick('circle', 'square'); await pick('staggered', 'straight');
  r = await info(G); ex.square = brute({ shape: 'square', size: 5, wall: 1.7, layout: 'straight', w: 56, h: 26 });
  ok(r.status === 'ok' && r.info.cells === ex.square, `square, straight: ${r.info.cells} cells (closed form ${ex.square})`);
  await pick('square', 'slot'); await setField(G + '.size', 3); await setField(G + '.slotLength', 12);
  r = await info(G); ex.slot = brute({ shape: 'slot', size: 3, wall: 1.7, slotLength: 12, layout: 'straight', w: 56, h: 26 });
  ok(r.status === 'ok' && r.info.cells === ex.slot, `slot 3 x 12, straight: ${r.info.cells} cells (closed form ${ex.slot})`);
  await shot('mw27-3-slots');
  await pick('slot', 'hexagon'); await setField(G + '.size', 6); await setField(G + '.wall', 1.5);

  // 5. clip on a circular outline
  await redraw([[50, 30, 28]]);
  await setField(G + '.size', 7); await setField(G + '.margin', 3);
  const whole = (await info(G)).info.cells;
  await pick('whole', 'clip');
  r = await info(G);
  ok(r.status === 'ok' && r.info.cells > whole && r.info.clipped > 0, `clip: ${r.info.cells} cells against ${whole} whole, ${r.info.clipped} cut off at the margin`);
  const far = await pc(() => { const m = window.partcraft.regen.mesh, P = m.positions; let mx = 0, inner = 0; for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], edge = x < 1e-6 || x > 100 - 1e-6 || y < 1e-6 || y > 60 - 1e-6; if (edge) continue; const d = Math.hypot(x - 50, y - 30); if (d > 29.5) continue; mx = Math.max(mx, d); } return mx; });
  ok(far <= 25 + 1e-3 && far > 24, `the edge cells are cut off at the margin circle: farthest cut vertex ${far.toFixed(4)} from the centre (limit 25)`);
  await pc(() => window.partcraft.view.fit()); await page.waitForTimeout(300);
  await shot('mw27-4-clip');
  ok((await vol()) < PLATE, 'material removed: ' + ((PLATE - await vol()).toFixed(1)));

  // 6. depth 1: pockets, the underside is closed
  await redraw([[20, 15, 80, 45]]);
  await pick('clip', 'whole'); await setField(G + '.margin', 2); await setField(G + '.size', 6);
  await pick('through', 'depth'); await setField(G + '.depth', 1);
  r = await info(G);
  ok(r.status === 'ok' && r.info.cells === 19 && near((PLATE - await vol()) / (19 * A * 1), 1, 0.005), `depth 1: pockets, removed ${(PLATE - await vol()).toFixed(2)} vs 19 x ${A.toFixed(3)} x 1`);
  const under = await pc(() => { const fs = window.partcraft.regen.faces.filter((q) => q.type === 'plane' && q.n && q.n[2] < -0.99); return Math.max(...fs.map((q) => q.area)); });
  ok(near(under, 6000, 1e-3), 'the underside is whole: one face of ' + under.toFixed(2) + ' mm² (100 x 60)');
  await shot('mw27-5-pockets');
  await pick('depth', 'through');

  // 8. margin 40 refused in words, the part unchanged (the grid on the sketch)
  await setField(G + '.margin', 40);
  r = await info(G);
  ok(r.status === 'error' && /margin of 40 mm leaves nothing/.test(r.message), 'margin 40 is refused: ' + r.message);
  ok(near(await vol(), PLATE, 1e-6), 'the part is unchanged: ' + (await vol()));
  ok(/margin of 40 mm leaves nothing/.test(await props()), 'the panel shows the sentence');
  await shot('mw27-6-refused');
  await setField(G + '.margin', 2);

  // 9. suppress, undo, save and reload, STL and the print check
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; window.partcraft.rebuild && window.partcraft.rebuild(); }, G); await settle();
  ok(near(await vol(), PLATE, 1e-6), 'suppressed: the plate is whole');
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = false; window.partcraft.rebuild && window.partcraft.rebuild(); }, G); await settle();
  ok((await vol()) < PLATE && (await info(G)).info.cells === 19, 'back: 19 cells again');
  await pc(() => document.activeElement?.blur());
  await setField(G + '.size', 7); const c7 = (await info(G)).info.cells;
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(G)).size === 6 && (await info(G)).info.cells === 19 && c7 !== 19, `Ctrl+Z undoes the size step: size ${(await feat(G)).size}, ${(await info(G)).info.cells} cells (it was ${c7})`);
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 8 && file.features.some((x) => x.type === 'cellgrid'), 'saved as file version ' + file.version);
  const v0 = await vol();
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'grid.partcraft.json'), saved); await settle();
  ok((await bad()).length === 0 && near(await vol(), v0, 1e-6), `opened again: same volume ${(await vol()).toFixed(3)}`);
  const exp = await pc(async () => {
    const E = await import('/assets/apps/partcraft/dev/export.js'), P3 = await import('/assets/apps/partcraft/dev/print3d.js');
    const m = window.partcraft.regen.mesh, buf = E.stlBinary(m, 'grid'), n = new DataView(buf.buffer ?? buf).getUint32(80, true);
    const rep = P3.printCheck(m, {});
    return { tris: n, expect: m.indices.length / 3, rep: JSON.parse(JSON.stringify(rep, (k, v) => (Array.isArray(v) && v.length > 6 ? v.length : v))) };
  });
  ok(exp.tris === exp.expect && exp.tris > 500, `STL holds the whole mesh: ${exp.tris} triangles`);
  console.log('  info print check: ' + JSON.stringify(exp.rep).slice(0, 300));
  ok(exp.rep.shells === 1 || exp.rep.bodies === 1 || exp.rep.shellCount === 1 || (exp.rep.ok ?? exp.rep.pass) === true, 'the print check passes: one closed shell');

  // 7. pick a flat face instead of a sketch: clear of an existing hole
  const faceJson = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Plate'); const s = S.newSketch(); S.addRect(s, [0, 0], [100, 60]);
    const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
    const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: 3 });
    const s2 = S.newSketch(); S.addCircle(s2, [50, 30], 6);
    const b = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: s2 });
    P.addFeature(part, 'extrude', { sketch: b.id, op: 'cut', depth: 3 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'holeplate.partcraft.json'), faceJson); await settle();
  ok((await bad()).length === 0, 'a plate with a hole r6 builds');
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
  const [cx, cy] = await toPage([20, 30, 3]);
  await page.mouse.move(cx, cy); await page.waitForTimeout(150); await page.mouse.click(cx, cy); await page.waitForTimeout(300);
  const pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, name: k.ref?.name || k.info?.name, type: k.info?.type } : null; });
  ok(pk && pk.kind === 'face' && /\.end$/.test(pk.name || ''), 'a click on the top face picks it: ' + JSON.stringify(pk));
  await cmd('cellgrid');
  const G2 = await pc(() => window.partcraft.part.features.at(-1).id);
  f = await feat(G2); r = await info(G2);
  ok(f.type === 'cellgrid' && !f.sketch && f.faces.length === 1 && r.status === 'ok', `Cell grid on the picked face ${f.faces[0] && f.faces[0].name}: ${r.info && r.info.cells} cells`);
  const clear = await pc(() => { const m = window.partcraft.regen.mesh, P = m.positions; let n = 0; for (let i = 0; i < P.length; i += 3) { const d = Math.hypot(P[i] - 50, P[i + 1] - 30); if (d > 6.05 && d < 8 - 1e-3) n++; } return n; });
  ok(clear === 0 && r.info.cells > 40, `the grid fills the face inside the margin (2) and keeps clear of the hole: ${clear} stray vertices within 8 (hole 6 + margin 2) of its axis`);
  await shot('mw27-7-face');
  await pc((id) => { window.partcraft.host.commit('Delete', () => { const p = window.partcraft.part; p.features = p.features.filter((x) => x.id !== id); }); }, G2);
  await settle();

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
