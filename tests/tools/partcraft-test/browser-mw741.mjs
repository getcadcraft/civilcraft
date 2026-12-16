#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw741.mjs — MW.741 on https://getcadcraft.com/lab/partcraft: a magnet pocket in all four corners of a 40 x 30 plate (and a
 * triangle face refused), a thin M4 nut pocket with a slot picked on a side face, and a two-pipe clamp with two screws per ear.
 *   tools/gpu-remote/run.sh --session mw741 --lab -- tools/partcraft-test/browser-mw741.mjs --remote
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
let h;
if (process.argv.includes('--remote')) {   // the workstation: the shared launcher and the lab cookie run.sh --lab passes in
  const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
  const OUT = path.join(REPO, 'tmp/mw741/shots'); fs.mkdirSync(OUT, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const browser = await launch({ webgl: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.built());
  h = { page, ctx, OUT, ok, problems, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    shot: async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + '.png') }); },
    finish: async () => { console.log('machine: ' + await machine(await browser.newPage())); await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); } };
} else {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const { state, out } = cliArgs();
  h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw741/shots'), exact: false });
  fs.mkdirSync(h.OUT, { recursive: true });
}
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
  return [...g.values()].filter((q) => Math.abs(q.vol) > 1e-3).sort((x, y) => x.lo[1] - y.lo[1] || x.lo[2] - y.lo[2]);
});
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const field = (id, k) => page.locator(`input[data-param-key="${id}.${k}"]`).first();
const setField = async (id, k, v) => { const i = field(id, k); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const panelText = () => page.textContent('[data-props]');
const hasField = async (id, k) => (await field(id, k).count()) > 0;
const volume = () => pc(() => window.partcraft.regen.stats.volume);
const save = () => pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
const open = (txt) => pc((t) => window.partcraft.openText(t, 'x.partcraft.json'), txt);
const verts = () => page.evaluate(() => Array.from(window.partcraft.regen.mesh.positions));
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };


const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(); v.camera.updateMatrixWorld(); const p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const look = (eye) => pc((eye) => { const v = window.partcraft.view, c = v.camera; v.fit(); const d = c.position.distanceTo(v.controls.target); const u = new c.position.constructor(...eye).normalize(); c.position.copy(v.controls.target).addScaledVector(u, d); c.lookAt(v.controls.target); v.controls.update(); c.updateMatrixWorld(); v.renderNow(); }, eye);
const clickAt = async (w) => { const [x, y] = await toPage(w); await page.mouse.click(x, y); await page.waitForTimeout(300); };
const features = () => pc(() => window.partcraft.part.features.length);
const resultOf = (id) => pc((i) => { const r = window.partcraft.regen.results.get(i); return { status: r.status, message: r.message || '', count: r.count }; }, id);
const checkbox = (name) => page.locator('[data-props]').getByRole('checkbox', { name });
const make = (kind) => pc(async (kind) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart(kind); const s = S.newSketch();
  if (kind === 'tri') { const a = S.addPoint(s, -20, -12), b = S.addPoint(s, 20, -12), c = S.addPoint(s, 0, 18); for (const [p, q] of [[a, b], [b, c], [c, a]]) S.addLine(s, p.id ?? p, q.id ?? q); }
  else S.addRect(s, [-20, -15], [20, 15]);
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s });
  const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: kind === 'nut' ? 12 : 5 });
  if (kind === 'nut') {
    const pt = S.newSketch(); S.addPoint(pt, 0, 0);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: pt });
    P.addFeature(part, 'hole', { sketch: s2.id, through: true });
  }
  return P.toJSON(part);
}, kind);

try {
  await newPart(); await settle(); await noRecover();
  console.log('\n== 1. magnet pocket in four corners of a 40 x 30 plate');
  await open(await make('plate')); await settle(); await look([0.5, 1, 0.7]);
  const v0 = await volume(), n0 = await features();
  await clickAt([4, 5, 3]);
  await cmd('hardware-magnetpocket');
  const Mg = await idAt(-1);
  await checkbox('Four corners').check(); await settle();
  let f = await feat(Mg);
  ok(f.corners === true && f.cornerU === 5 && f.cornerV === 5, 'ticked: 5 and 5 from the edges (' + JSON.stringify([f.corners, f.cornerU, f.cornerV]) + ')');
  ok(await hasField(Mg, 'cornerU') && await hasField(Mg, 'cornerV'), 'the two edge distance fields are shown');
  ok((await features()) === n0 + 1, 'one history step (' + n0 + ' -> ' + (await features()) + ')');
  ok((await bad()).length === 0, 'no feature errors ' + (await bad()).join(' '));
  const rings = await pc(() => { const m = window.partcraft.regen.mesh, P = m.positions, hit = {}; for (const [x, z] of [[-15, -10], [15, -10], [15, 10], [-15, 10]]) { let n = 0; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - 5) < 1e-4 && Math.abs(Math.hypot(P[i] - x, P[i + 2] - z) - 3.05) < 1e-3) n++; hit[x + ',' + z] = n; } return hit; });
  ok(Object.values(rings).every((n) => n >= 32), 'a 6.1 mm mouth at each of (±15, ±10): ' + JSON.stringify(rings));
  const one = Math.PI / 4 * (6.1 ** 2 * 3 + 3.6 ** 2 * 0.6), cut = v0 - (await volume());
  ok(near(cut, 4 * one, 4 * one * 0.01), `removed ${cut.toFixed(2)} mm3, four pockets are ${(4 * one).toFixed(2)}`);
  await look([0.3, 1, 0.5]); await shot('1-four-pockets');
  await setField(Mg, 'cornerU', 2);
  let r = await resultOf(Mg);
  ok(r.status === 'error' && /break an edge/.test(r.message), 'edge distance 2: ' + r.message);
  await setField(Mg, 'cornerU', 5);
  console.log('  triangle face');
  await open(await make('tri')); await settle(); await look([0.3, 1, 0.5]);
  await clickAt([0, 5, 0]);
  await cmd('hardware-magnetpocket');
  const Mt = await idAt(-1);
  await checkbox('Four corners').check(); await settle();
  r = await resultOf(Mt);
  ok(r.status === 'error' && /bounded by a rectangle/.test(r.message), 'on a triangle face it is refused: ' + r.message);
  await shot('2-triangle');

  console.log('\n== 2. thin M4 nut pocket with a slot to the side');
  await open(await make('nut')); await settle();
  const Ho = await idAt(-1), Ex = await idAt(1);
  await page.click(`[data-id="${Ho}"]`); await page.waitForTimeout(250);
  await selectBy('nut', 'nut');
  await page.locator('[data-props] select[data-hole-screw]').selectOption('M4'); await settle();
  f = await feat(Ho);
  ok(f.kind === 'nut' && f.screw === 'M4' && f.nutDepth === 3.4 && f.nutAF === 7.4, 'M4 nut pocket: 7.4 across, 3.4 deep');
  await checkbox('Thin nut').check(); await settle();
  f = await feat(Ho);
  ok(f.nutThin === true && f.nutDepth === 2.4, 'Thin nut: depth 2.4 (' + f.nutDepth + ')');
  ok(/measure yours and type over/.test(await panelText()), 'the panel says the thickness is ours, to be measured');
  await setField(Ho, 'nutSink', 4);
  await look([1, 0.45, 0.35]);
  await page.click('[data-props] [data-slot="nutSlot"]'); await page.waitForTimeout(250);
  await clickAt([20, 9, 4]);
  await settle();
  f = await feat(Ho);
  ok(f.nutSlot && f.nutSlot.kind === 'face', 'the side face is picked: ' + JSON.stringify(f.nutSlot));
  ok((await bad()).length === 0, 'it builds ' + (await bad()).join(' '));
  const mouth = await pc(() => { const P = window.partcraft.regen.mesh.positions, y = [], z = []; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i] - 20) < 1e-4 && P[i + 1] > 0.5 && P[i + 1] < 11.5) { y.push(P[i + 1]); z.push(P[i + 2]); } return y.length ? { n: y.length, w: Math.max(...z) - Math.min(...z), h: Math.max(...y) - Math.min(...y), lo: Math.min(...y) } : null; });
  ok(mouth && near(mouth.w, 7.4, 1e-4) && near(mouth.h, 2.4, 1e-4) && near(mouth.lo, 12 - 4 - 2.4, 1e-4), 'the slot opens on the side face, 7.4 wide (nut 7 + 2 x 0.2), 2.4 tall: ' + JSON.stringify(mouth));
  await look([1, 0.6, 0.5]); await shot('3-nut-slot');
  const saved = await save(); await open(saved); await settle();
  f = await feat(Ho);
  ok(f.nutThin === true && f.nutSink === 4 && f.nutSlot?.kind === 'face' && JSON.parse(saved).version >= 94, 'save and open again keeps it, file version ' + JSON.parse(saved).version);
  await page.click(`[data-id="${Ho}"]`); await page.waitForTimeout(250);
  await page.click('[data-props] [data-slot="nutSlot"]'); await page.waitForTimeout(250);
  await look([0.05, 1, 0.05]);
  await clickAt([10, 12, 8]); await settle();
  r = await resultOf(Ho);
  ok(r.status === 'error' && /along the hole/.test(r.message), 'a top face is refused: ' + r.message);

  console.log('\n== 3. clamp 20 + 12 mm pipes, two screws per ear');
  await newPart(); await settle();
  await cmd('hardware-clamp');
  const Cl = await idAt(-1);
  await setField(Cl, 'pipe', 20);
  await setField(Cl, 'pipe2', 12);
  await page.getByLabel('Screws per ear').selectOption('2'); await settle();
  r = await resultOf(Cl);
  ok(r.status === 'error' && /at least 23\.4 mm/.test(r.message), 'the width 15 is too narrow for two screws: ' + r.message);
  await setField(Cl, 'width', 25);
  f = await feat(Cl);
  ok(f.pipe === 20 && f.pipe2 === 12 && f.screws === 2 && (await bad()).length === 0, 'two pipes, two screws build ' + (await bad()).join(' '));
  /** Each bore: the nearest the mesh comes to its axis (the radius), axes read from the panel. */
  const bores = (axes, mirrorGap) => pc(({ axes, g }) => { const P = window.partcraft.regen.mesh.positions; return axes.map(([x, v]) => { let lo = 1e9; for (let i = 0; i < P.length; i += 3) { let w = -P[i + 2]; if (g !== null && w < -1e-6) w += g; lo = Math.min(lo, Math.hypot(P[i] - x, w - v)); } return lo; }); }, { axes, g: mirrorGap });
  const apartOne = await pc(async () => { const H = await import('/assets/apps/partcraft/dev/hardware.js'); const p = window.partcraft.part.features.at(-1); const t = H.clampSecond(p); return { apart: t.apart, back: t.back, r1: t.g.ri, r2: t.g2.ri }; });
  const inFacets = (got, r) => got <= r + 1e-4 && got >= r * Math.cos(Math.PI / 64) - 1e-4;   // a faceted bore: corners on the circle, flats just inside
  let q = await pieces();
  ok(q.length === 1, 'one piece: one solid (' + q.length + ')');
  let rad = await bores([[apartOne.r1 - apartOne.back, 0], [apartOne.r2 - apartOne.back, apartOne.apart]], null);
  ok(inFacets(rad[0], 10.15) && inFacets(rad[1], 6.15), 'bores 20.3 and 12.3 mm: radii ' + rad.map((x) => x.toFixed(4)));
  ok(/Second bore 12\.3 mm/.test(await panelText()), 'the panel reads the second bore');
  await look([0.4, 1, 0.8]); await shot('4-clamp-one-piece');
  const piecesSel = page.locator('[data-props] select', { has: page.locator('option', { hasText: 'Two halves' }) }).first();
  await piecesSel.selectOption('2'); await settle();
  f = await feat(Cl);
  const two = await pc(async () => { const H = await import('/assets/apps/partcraft/dev/hardware.js'); const t = H.clampSecond(window.partcraft.part.features.at(-1)); return { apart: t.apart, r1: t.g.ri, r2: t.g2.ri }; });
  q = await pieces();
  ok(f.pieces === 2 && f.screws === 2 && q.length === 2 && (await bad()).length === 0, 'two halves: one solid each (' + q.length + ') ' + (await bad()).join(' '));
  rad = await bores([[0, 0], [two.apart, 0]], f.gap);
  ok(near(rad[0], 10.15, 1e-4) && near(rad[1], 6.15, 1e-4), 'half bores: radii ' + rad.map((x) => x.toFixed(4)));
  await look([0.3, 1, 0.3]); await shot('5-clamp-halves');
  await checkbox(/Flat foot/).check(); await settle();
  q = await pieces();
  ok(q.length === 2 && (await bad()).length === 0, 'with the foot: still one solid per half (' + q.length + ') ' + (await bad()).join(' '));
  await look([0.5, 0.7, -0.8]); await shot('6-clamp-foot');

  ok(h.problems.length === 0, 'no page errors: ' + h.problems.join(' | '));
} catch (e) { ok(false, 'the run stopped: ' + e.stack); await shot('zz-stopped'); }
await h.finish();
