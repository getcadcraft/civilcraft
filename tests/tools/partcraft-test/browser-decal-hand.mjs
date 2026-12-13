#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-decal-hand.mjs — 0.15 MW.625: a decal placed by hand in the Render workspace of https://getcadcraft.com/lab/partcraft (headless
 * Chromium, mesh kernel). Real mouse drags: the decal dragged across the top face and onto another face, snapped to the face's edge and middle,
 * a corner dragged to size it (Shift keeps the proportions), the ring's knob turned to a right angle, the typed boxes following, one undo
 * step each, Alt for free placement.
 *   PC_EXACT=0 node tools/partcraft-test/browser-decal-hand.mjs [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const wait = (ms = 250) => page.waitForTimeout(ms);
const decal = () => pc(() => window.partcraft.part.decals?.items?.[0] || null);
const handles = () => pc(async () => {
  const PL = await import('/assets/apps/partcraft/dev/decals-place.js'), DU = await import('/assets/apps/partcraft/dev/decals-ui.js');
  return PL.handlesOnPage(window.partcraft.host, DU._state);
});
const drag = async (from, to, { shift = false, alt = false, steps = 8 } = {}) => {
  if (shift) await page.keyboard.down('Shift');
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.move(from[0], from[1]); await page.mouse.down();
  for (let i = 1; i <= steps; i++) await page.mouse.move(from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps);
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
  if (alt) await page.keyboard.up('Alt');
  await wait(400);
};
const undo = async () => { await page.click('[data-cmd="undo"]'); await wait(400); };
const extent = () => pc(async () => {
  const PL = await import('/assets/apps/partcraft/dev/decals-place.js'), DC = await import('/assets/apps/partcraft/dev/decals-pc.js');
  const b = window.partcraft.regen, d = window.partcraft.part.decals.items[0], r = DC.resolve(d, b);
  return { ext: PL.faceExtent(b, r.fi, r.frame), half: PL.halfExtents(d), d: { u: d.u, v: d.v } };
});

try {
  console.log('\n== MW.625 decals by hand');
  const png = await pc(() => { const c = document.createElement('canvas'); c.width = 200; c.height = 100; const g = c.getContext('2d'); g.fillStyle = '#d01818'; g.fillRect(0, 0, 150, 100); g.fillStyle = '#ffd800'; g.fillRect(0, 0, 40, 40); return c.toDataURL('image/png').split(',')[1]; });
  const file = path.join(h.OUT, 'decal-hand.png'); fs.writeFileSync(file, Buffer.from(png, 'base64'));
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Block'), s1 = S.newSketch(); S.addRect(s1, [0, 0], [60, 30]);
    const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s1 }); P.addFeature(part, 'extrude', { sketch: a.id, op: 'add', depth: 20 });
    window.partcraft.openText(P.toJSON(part), 'Block.partcraft.json');
  });
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcdecals]');
  await page.setInputFiles('[data-pcdecal-file]', file);
  await page.waitForSelector('[data-pcdecal-waiting]');
  // click the top face: its centre on screen from the mesh
  const top = await pc(() => { const r = window.partcraft.regen, T = window.partcraft.host.THREE, v = window.partcraft.view, c = v.canvas.getBoundingClientRect(); let best = null; r.faces.forEach((f, i) => { if (f.type === 'plane' && f.n && f.n[1] > 0.99) best = i; }); const f = r.faces[best]; const q = new T.Vector3(...(f.at || [30, 20, -15])).project(v.camera); return { x: c.left + (q.x + 1) / 2 * c.width, y: c.top + (1 - q.y) / 2 * c.height, fi: best }; });
  await page.mouse.click(top.x, top.y);
  await page.waitForSelector('[data-pcdecal]');
  let d = await decal();
  ok(!!d && d.u === 0 && d.v === 0, `a decal on the top face (${d?.width} x ${d?.height} mm)`);
  await page.waitForFunction(async () => { const PL = await import('/assets/apps/partcraft/dev/decals-place.js'); return !!PL._state.group; }, null, { timeout: 15000 });
  const hs = await handles();
  ok(hs.filter((x) => x.kind === 'corner').length === 4 && hs.some((x) => x.kind === 'knob'), 'four corner markers and a ring knob are drawn on the decal');
  await shot('decal-hand-1-handles');

  console.log('\n== drag across the face');
  const here = await pc(async () => { const DC = await import('/assets/apps/partcraft/dev/decals-pc.js'), T = window.partcraft.host.THREE, v = window.partcraft.view, c = v.canvas.getBoundingClientRect(), r = window.partcraft.regen, dd = window.partcraft.part.decals.items[0], res = DC.resolve(dd, r); const w = res.frame.o; const q = new T.Vector3(...w).project(v.camera); return [c.left + (q.x + 1) / 2 * c.width, c.top + (1 - q.y) / 2 * c.height]; });
  await drag(here, [here[0] + 40, here[1] + 5], { alt: true });
  let d1 = await decal();
  ok(Math.hypot(d1.u, d1.v) > 1 && d1.faceRef.name === d.faceRef.name, `dragged (Alt: no snap): u ${d1.u}, v ${d1.v}`);
  ok(/Decal placed/.test(await h.statusText()), 'the status says so');
  await undo();
  let d2 = await decal();
  ok(d2.u === 0 && d2.v === 0, 'one Undo puts it back at the middle');
  // toward the face's right edge, stopping 1 mm short of the decal's side touching it: snaps the side onto the edge
  const toward = await pc(async () => {
    const PL = await import('/assets/apps/partcraft/dev/decals-place.js'), DC = await import('/assets/apps/partcraft/dev/decals-pc.js'), T = window.partcraft.host.THREE, v = window.partcraft.view, c = v.canvas.getBoundingClientRect();
    const b = window.partcraft.regen, d = window.partcraft.part.decals.items[0], r = DC.resolve(d, b), ext = PL.faceExtent(b, r.fi, r.frame), half = PL.halfExtents(d);
    const u = ext.u[1] - half[0] - 1, w = r.frame.o.map((x, k) => x + r.frame.u[k] * u), q = new T.Vector3(...w).project(v.camera);
    return [c.left + (q.x + 1) / 2 * c.width, c.top + (1 - q.y) / 2 * c.height];
  });
  await drag(here, toward, { steps: 14 });
  d1 = await decal();
  let e = await extent();
  ok(Math.abs(d1.u + e.half[0] - e.ext.u[1]) < 1e-3, `dragged 1 mm short of the edge: the decal's side sits on the face edge (u ${d1.u}, face edge ${e.ext.u[1].toFixed(2)}, half ${e.half[0]})`);
  await undo();
  // back near the middle: snaps to the middle
  await drag(here, [here[0] + 3, here[1] + 2]);
  d1 = await decal();
  ok(d1.u === 0 && d1.v === 0, `a small drag near the middle snaps to it: ${d1.u}, ${d1.v}`);

  console.log('\n== size with a corner handle');
  let w0 = (await decal()).width, h0 = (await decal()).height;
  let hs2 = await handles(), c1 = hs2.find((x) => x.kind === 'corner' && x.sx === 1 && x.sy === 1);
  await drag(c1.at, [c1.at[0] + 40, c1.at[1] - 25]);
  d1 = await decal();
  ok(d1.width !== w0 || d1.height !== h0, `a corner dragged: ${w0} x ${h0} -> ${d1.width} x ${d1.height}`);
  ok(/^[\d.]+$/.test(await page.inputValue('[data-pcdecal-width]')) && Math.abs(+(await page.inputValue('[data-pcdecal-width]')) - d1.width) < 0.01, 'the width box shows the new width');
  await undo();
  d1 = await decal();
  ok(d1.width === w0 && d1.height === h0, 'Undo gives the size back');
  hs2 = await handles(); c1 = hs2.find((x) => x.kind === 'corner' && x.sx === 1 && x.sy === 1);
  await drag(c1.at, [c1.at[0] + 50, c1.at[1] + 5], { shift: true });
  d1 = await decal();
  ok(Math.abs(d1.width / d1.height - w0 / h0) < 1e-3 && d1.width > w0, `Shift keeps the proportions: ${d1.width} x ${d1.height} (ratio ${(d1.width / d1.height).toFixed(4)} = ${(w0 / h0).toFixed(4)})`);
  await shot('decal-hand-2-sized');

  console.log('\n== turn with the ring');
  hs2 = await handles();
  const knob = hs2.find((x) => x.kind === 'knob'), cen = await pc(async () => { const DC = await import('/assets/apps/partcraft/dev/decals-pc.js'), T = window.partcraft.host.THREE, v = window.partcraft.view, c = v.canvas.getBoundingClientRect(), dd = window.partcraft.part.decals.items[0], res = DC.resolve(dd, window.partcraft.regen); const w = res.frame.o.map((x, k) => x + res.frame.u[k] * dd.u + res.frame.v[k] * dd.v); const q = new T.Vector3(...w).project(v.camera); return [c.left + (q.x + 1) / 2 * c.width, c.top + (1 - q.y) / 2 * c.height]; });
  const rot = (p, deg) => { const a = deg * Math.PI / 180, x = p[0] - cen[0], y = p[1] - cen[1]; return [cen[0] + x * Math.cos(a) - y * Math.sin(a), cen[1] + x * Math.sin(a) + y * Math.cos(a)]; };
  await drag(knob.at, rot(knob.at, 60), { steps: 10 });
  d1 = await decal();
  ok(Math.abs(d1.angle) > 10, `the knob dragged round: angle ${d1.angle}`);
  ok(Math.abs(+(await page.inputValue('[data-pcdecal-angle]')) - d1.angle) < 0.01, 'the angle box shows it');
  await undo();
  d1 = await decal();
  ok(d1.angle === 0, 'Undo turns it back');
  const kn2 = (await handles()).find((x) => x.kind === 'knob');
  const aim = await pc(async (deg) => {
    const PL = await import('/assets/apps/partcraft/dev/decals-place.js'), DC = await import('/assets/apps/partcraft/dev/decals-pc.js'), T = window.partcraft.host.THREE, v = window.partcraft.view, c = v.canvas.getBoundingClientRect();
    const b = window.partcraft.regen, d = window.partcraft.part.decals.items[0], r = DC.resolve(d, b), uv = PL.knobAt({ ...d, angle: deg }, PL.ringRadius(d)), f = r.frame;
    const w = f.o.map((x, k) => x + f.u[k] * uv[0] + f.v[k] * uv[1]), q = new T.Vector3(...w).project(v.camera);
    return [c.left + (q.x + 1) / 2 * c.width, c.top + (1 - q.y) / 2 * c.height];
  }, 86);
  await drag(kn2.at, aim, { steps: 12 });
  d1 = await decal();
  ok(Math.abs(Math.abs(d1.angle) - 90) < 1e-6, `aimed at 86 degrees, it snaps to a right angle: ${d1.angle}`);
  await shot('decal-hand-3-turned');

  console.log('\n== Esc cancels');
  const before = await decal(), kn3 = (await handles()).find((x) => x.kind === 'knob');
  await page.mouse.move(kn3.at[0], kn3.at[1]); await page.mouse.down(); await page.mouse.move(kn3.at[0] + 40, kn3.at[1] + 30, { steps: 6 }); await page.keyboard.press('Escape'); await page.mouse.up(); await wait(400);
  const after = await decal();
  ok(after.angle === before.angle && after.u === before.u, 'Esc while dragging puts the decal back');

  console.log('\n== across to another face');
  await page.selectOption('[data-workspace]', 'render').catch(() => {});
  const faceBefore = (await decal()).faceRef.name;
  const target = await pc((cur) => {
    const v = window.partcraft.view, c = v.canvas.getBoundingClientRect(), r = window.partcraft.regen;
    for (let y = c.top + 60; y < c.bottom - 60; y += 8) for (let x = c.left + 60; x < c.right - 60; x += 8) {
      const hh = v.pickAt(x, y, { planes: false });
      if (!hh || hh.kind !== 'face') continue;
      const F = r.faces[r.mesh.triFace[hh.tri]];
      if (F && F.type === 'plane' && F.name !== cur && F.n && Math.abs(F.n[1]) < 0.01) return [x, y, F.name];
    }
    return null;
  }, faceBefore);
  const dNow = await pc(async () => { const DC = await import('/assets/apps/partcraft/dev/decals-pc.js'), T = window.partcraft.host.THREE, v = window.partcraft.view, c = v.canvas.getBoundingClientRect(), dd = window.partcraft.part.decals.items[0], res = DC.resolve(dd, window.partcraft.regen); const w = res.frame.o.map((x, k) => x + res.frame.u[k] * dd.u + res.frame.v[k] * dd.v); const q = new T.Vector3(...w).project(v.camera); return [c.left + (q.x + 1) / 2 * c.width, c.top + (1 - q.y) / 2 * c.height]; });
  if (target) {
    await drag(dNow, [target[0], target[1]], { steps: 16 });
    const dd = await decal();
    ok(dd.faceRef.name === target[2], `dragged onto a side face: ${faceBefore} -> ${dd.faceRef.name}`);
    await shot('decal-hand-4-side');
  } else ok(false, 'a side face to drag onto was not found on screen');
  const real = h.problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ':\n    ' + real.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
