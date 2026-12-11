#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-boxlid-screw.mjs — 0.14 MW.462 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Box and lid, a round box 60 across, Lid style Screw-in: a lid with a threaded plug beside a box with a thread in the rim (the radial gap
 * between the threads read off the built mesh), Open ring (the plate and plug open), Grip Knurled, a square box refused in words, then the
 * lid from the round opening of a revolved pot (a real click on its rim), save and open again.
 *   PC_EXACT=0 node tools/partcraft-test/browser-boxlid-screw.mjs [--state <file>] [--out <dir>]
 */
/**
 * browser-boxlid-screw.mjs — 0.14 MW.462 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Box and lid from the Features > More menu: 80 x 50 x 30, wall 2, floor 2, radius 4, plug, step 4, Normal fit: two pieces 10 mm apart, volumes
 * against the closed forms, the fit read-out (76 x 46 opening, 75.6 x 45.6 step; Loose 75.2 x 45.2; cap skirt 80.4 x 50.4; groove 2.4), a size through
 * Properties and through a parameter, Undo, suppress, Save (version 8), open again, STL export holds both pieces and the print check runs.
 * Then a revolved pot: a real click on its rim, Lid from opening, cap style; an L tray; a rim with two openings is refused in words.
 *   PC_EXACT=0 node tools/partcraft-test/browser-boxlid.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw462/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const pieces = () => page.evaluate(() => {
  const m = window.partcraft.regen.mesh; if (!m) return [];
  const I = m.indices, Pp = m.positions, par = Array.from({ length: Pp.length / 3 }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const g = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const r = find(I[i]); if (!g.has(r)) g.set(r, { vol: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
    const c = g.get(r), a = [...Pp.slice(I[i] * 3, I[i] * 3 + 3)], b = [...Pp.slice(I[i + 1] * 3, I[i + 1] * 3 + 3)], d = [...Pp.slice(I[i + 2] * 3, I[i + 2] * 3 + 3)];
    c.vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    for (const p of [a, b, d]) for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], p[k]); c.hi[k] = Math.max(c.hi[k], p[k]); }
  }
  return [...g.values()].filter((q) => Math.abs(q.vol) > 1e-3).sort((x, y) => x.lo[0] - y.lo[0]);
});
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const area = (L, W, r) => L * W - (4 - Math.PI) * r * r;
const BOX = area(80, 50, 4) * 30 - area(76, 46, 2) * 28;
const LIDPLUG = area(80, 50, 4) * 2 + (area(75.6, 45.6, 1.8) - area(71.6, 41.6, 0)) * 4;
const toStatus = () => page.textContent('[data-status], .pc-status, #status').catch(() => '');

try {
  console.log('\n== MW.462 screw-in lid');
  await newPart(); await settle();
  const sel = (opt) => page.locator('[data-props] select', { has: page.locator(`option[value="${opt}"]`) }).first();
  const props = () => page.textContent('[data-props]');
  // radii of a piece's vertices within a height band, measured about (cx, cz)
  const radii = (lo, hi, cx, cz, y0, y1, r0, r1) => pc(({ lo, hi, cx, cz, y0, y1, r0, r1 }) => {
    const Pp = window.partcraft.regen.mesh.positions, out = [];
    for (let i = 0; i < Pp.length; i += 3) { if (Pp[i] < lo || Pp[i] > hi) continue; const y = Pp[i + 1]; if (y < y0 || y > y1) continue; const d = Math.hypot(Pp[i] - cx, Pp[i + 2] - cz); if (d >= r0 && d <= r1) out.push(d); }
    return { min: Math.min(...out), max: Math.max(...out), n: out.length };
  }, { lo, hi, cx, cz, y0, y1, r0, r1 });

  // 1. a round box 60 across, Screw-in
  await cmd('boxlid-sizes');
  const B = await idAt(0);
  await setField(B + '.length', 60); await setField(B + '.width', 60); await setField(B + '.radius', 30);
  await sel('screw').selectOption('screw'); await settle();
  let f = await feat(B), pcs = await pieces();
  ok(f.style === 'screw' && (await bad()).length === 0, 'Screw-in on a round box 60 across builds, no error ' + (await bad()).join());
  ok(pcs.length === 2, 'two pieces: a box and a lid (' + pcs.length + ')');
  const note = await props();
  ok(/45-degree trapezoid, pitch 3 mm, depth 0\.9 mm, plug 55\.6 to 57\.4 mm across, cut into the wall/.test(note), 'Properties states the form and numbers: ' + (note.match(/Thread:[^.]*\./) || [''])[0]);
  ok(/turns off|takes no screw posts/.test(note), 'the note says posts and mounts are off with this style');
  if (pcs.length === 2) {
    const [bx, lid] = pcs;
    const lidCx = (lid.lo[0] + lid.hi[0]) / 2, lidCz = (lid.lo[2] + lid.hi[2]) / 2;
    ok(near(lid.hi[1] - lid.lo[1], 9.5, 1e-3) && near(bx.hi[1] - bx.lo[1], 30, 1e-3), 'lid 2 + 2.5 turns x 3 = 9.5 tall; box 30 tall');
    // a section through both threads, from the built mesh: the plug's thread against the box's, face to face
    const plug = await radii(lid.lo[0], lid.hi[0], lidCx, lidCz, 2.5, 8.5, 20, 31);
    const sock = await radii(bx.lo[0], bx.hi[0], 0, 0, 30 - 9, 30 - 1.5, 20, 31);
    ok(near(plug.min, 27.8, 0.03) && near(plug.max, 28.7, 0.03), `plug thread runs from root ${plug.min.toFixed(3)} to crest ${plug.max.toFixed(3)} (27.8 to 28.7)`);
    ok(near(sock.min, 28.0, 0.03) && near(sock.max, 28.9, 0.03), `box thread runs from crest ${sock.min.toFixed(3)} to groove root ${sock.max.toFixed(3)} (28.0 to 28.9)`);
    ok(near(sock.min - plug.min, 0.2, 0.04) && near(sock.max - plug.max, 0.2, 0.04), `the threads face each other with the clearance between: ${(sock.min - plug.min).toFixed(3)} and ${(sock.max - plug.max).toFixed(3)} (0.2)`);
  }
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw462-1-screw-lid');

  // 2. Open ring
  await page.locator('[data-props] label', { hasText: 'Open ring' }).locator('input').check(); await settle();
  f = await feat(B); pcs = await pieces();
  ok(f.ring === true && (await bad()).length === 0, 'Open ring ticked, builds');
  if (pcs.length === 2) {
    const lid = pcs[1], cx = (lid.lo[0] + lid.hi[0]) / 2, cz = (lid.lo[2] + lid.hi[2]) / 2;
    const inner = await radii(lid.lo[0], lid.hi[0], cx, cz, -0.001, 9.6, 0, 26);
    ok(near(inner.max, 25.8, 0.03) && inner.n > 100, `the hole runs through the plate and the plug, radius ${inner.max.toFixed(3)} (thread root 27.8 less ring wall 2)`);
    const base = await radii(lid.lo[0], lid.hi[0], cx, cz, -0.001, 0.001, 0, 26);
    ok(base.n > 40, 'the underside on the build plane is open inside the ring (' + base.n + ' vertices on the hole edge)');
  }
  await pc(() => { window.partcraft.view.view('top'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw462-2-open-ring');
  await page.locator('[data-props] label', { hasText: 'Open ring' }).locator('input').uncheck(); await settle();

  // 3. Grip knurled
  await sel('knurl').selectOption('knurl'); await settle();
  f = await feat(B); pcs = await pieces();
  ok(f.grip === 'knurl' && (await bad()).length === 0, 'Grip Knurled builds');
  if (pcs.length === 2) {
    const lid = pcs[1], cx = (lid.lo[0] + lid.hi[0]) / 2, cz = (lid.lo[2] + lid.hi[2]) / 2;
    const edge = await radii(lid.lo[0], lid.hi[0], cx, cz, -0.001, 2.001, 29.0, 30.2);
    ok(edge.n > 60 && edge.min < 29.3 && near(edge.max, 30, 0.05), `the plate's edge is knurled: grooves down to radius ${edge.min.toFixed(2)}, teeth at ${edge.max.toFixed(2)} (${edge.n} vertices)`);
  }
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(400);
  await shot('mw462-3-knurled');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version >= 43 && JSON.parse(saved).features[0].grip === 'knurl', 'saved as file version ' + JSON.parse(saved).version + ' with the grip');
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'screw.partcraft.json'), saved); await settle();
  f = await feat(await idAt(0));
  ok((await pieces()).length === 2 && (await bad()).length === 0 && f.style === 'screw' && f.grip === 'knurl', 'opened again: kept (style Screw-in, grip knurl), two pieces');

  // 4. a square box, Screw-in: refused in words
  await newPart(); await settle();
  await cmd('boxlid-sizes');
  const S4 = await idAt(0);
  await sel('screw').selectOption('screw'); await settle();
  const err = (await bad()).join();
  ok(/needs a round opening/.test(err), 'the 80 x 50 box with Screw-in is refused: ' + err);
  await shot('mw462-4-refused');

  // 5. the lid from the round opening of a revolved pot
  const potJson = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Pot'); const s = S.newSketch(); const pts = [[0, 0], [25, 0], [25, 40], [23, 40], [23, 2], [0, 2]];
    for (let i = 0; i < pts.length; i++) S.addLine(s, pts[i], pts[(i + 1) % pts.length]);
    S.addLine(s, [0, -5], [0, 60], { construction: true });
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); P.addFeature(part, 'revolve', { sketch: sk.id, angle: 360 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'pot.partcraft.json'), potJson); await settle();
  const potVol = (await pieces())[0]?.vol;
  await pc(() => { window.partcraft.view.view('top'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  const [rx, ry] = await toPage([0, 40, 24]);
  await page.mouse.move(rx, ry); await page.waitForTimeout(150); await page.mouse.click(rx, ry); await page.waitForTimeout(300);
  await cmd('boxlid-opening');
  const L = await idAt(-1);
  await sel('screw').selectOption('screw'); await settle();
  f = await feat(L); pcs = await pieces();
  ok(f.mode === 'opening' && f.style === 'screw' && (await bad()).length === 0, 'Lid from opening, Screw-in on the revolved pot builds ' + (await bad()).join());
  ok(pcs.length === 2, 'pot and lid: two pieces (' + pcs.length + ')');
  if (pcs.length === 2) {
    const lid = pcs.find((q) => q.hi[1] < 20), pot = pcs.find((q) => q.hi[1] > 30);
    ok(lid && pot && pot.vol > potVol + 50, `the pot gained its thread collar: ${potVol.toFixed(0)} to ${pot && pot.vol.toFixed(0)}`);
    const cx = (lid.lo[0] + lid.hi[0]) / 2, cz = (lid.lo[2] + lid.hi[2]) / 2;
    const plug = await radii(lid.lo[0], lid.hi[0], cx, cz, 3, 12, 15, 24);
    ok(near(plug.max, 22.8, 0.03), `the plug's thread crest is ${plug.max.toFixed(3)}: the opening's radius 23 less the clearance 0.2`);
    ok(near(lid.hi[1] - lid.lo[1], 9.5, 1e-3), 'lid plate 2 + plug 2.5 turns x 3 = ' + (lid.hi[1] - lid.lo[1]).toFixed(2) + ' tall');
  }
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw462-5-pot-lid');
  const potSaved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'potlid.partcraft.json'), potSaved); await settle();
  ok((await pieces()).length === 2 && (await bad()).length === 0, 'saved and opened again: pot and lid kept, no error');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
