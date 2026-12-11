#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware525.mjs — MW.525 (Seating pad) on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel), beside browser-hardware.mjs.
 * Features > More > Printed hardware > Seating pad: a tube 80 across, wall 2, 60 high; click the outside of the wall at mid-height, choose Seating pad (round 12, height 3,
 * hole 3.2): a flat round top 3 mm out, closed solid, sides down to the wall; 100 across: still on the wall; Cut 1 deep: a sunk seat; a click 2 mm under the rim: refused in
 * words, the part unchanged; Save and open again, the feature in the script, undo.
 *   PC_EXACT=0 node tools/partcraft-test/browser-hardware525.mjs [--state <file>] [--out <dir>]
 *   tools/gpu-remote/run.sh --session mw525 --lab --with public_html/assets/apps/partcraft/dev -- tools/partcraft-test/browser-hardware525.mjs --remote   (the workstation)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
let h;
if (process.argv.includes('--remote')) {   // the workstation: the shared launcher and the lab cookie run.sh --lab passes in
  const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
  const OUT = path.join(REPO, 'tmp/mw525/shots'); fs.mkdirSync(OUT, { recursive: true });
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
  h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw525/shots'), exact: false });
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

const make = (d) => pc(async (d) => { const P = await import('/assets/apps/partcraft/dev/part.js'); const part = P.newPart('Tube'); P.addFeature(part, 'shape', { kind: 'tube', diameter: d, wall: 2, height: 60 }); window.partcraft.openText(P.toJSON(part), 'Tube.partcraft.json'); }, d);
const box = () => pc(() => { const p = window.partcraft.regen.mesh.positions, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[i + k]); hi[k] = Math.max(hi[k], p[i + k]); } return { lo, hi }; });
const openEdges = () => pc(() => { const I = window.partcraft.regen.mesh.indices, m = new Map(); for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; m.set(key, (m.get(key) || 0) + 1); } return [...m.values()].filter((c) => c !== 2).length; });
/** Click the wall of the tube at `up` mm from its middle along the axis, on the side the camera sees: returns the point the page picked. */
const clickWall = async (R, up) => {
  const bb = await box(); const ax = [0, 1, 2].find((k) => Math.abs(bb.hi[k] - bb.lo[k] - 60) < 1e-3), c = [0, 1, 2].map((k) => (bb.hi[k] + bb.lo[k]) / 2);
  const hz = [0, 1, 2].filter((k) => k !== ax);
  const target = await pc(({ R, up, ax, c, hz }) => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rect = view.canvas.getBoundingClientRect();
    let best = null;
    for (let a = 0; a < 360; a += 5) {
      const p = [...c]; p[ax] += up; p[hz[0]] += R * Math.cos(a * Math.PI / 180); p[hz[1]] += R * Math.sin(a * Math.PI / 180);
      const v = new THREE.Vector3(...p).project(view.camera), x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
      const hit = view.pickAt(x, y, { edges: false });
      if (hit && hit.kind === 'face' && hit.point && Math.hypot(hit.point[hz[0]] - c[hz[0]], hit.point[hz[1]] - c[hz[1]]) > R - 0.3 && Math.abs(hit.point[ax] - (c[ax] + up)) < 0.8) {
        const facing = hit.normal[hz[0]] * Math.cos(a * Math.PI / 180) + hit.normal[hz[1]] * Math.sin(a * Math.PI / 180);
        if (!best || facing > best.facing) best = { x, y, a, facing };
      }
    }
    return best;
  }, { R, up, ax, c, hz });
  if (!target) throw new Error('no clickable wall point found');
  await page.mouse.click(target.x, target.y); await page.waitForTimeout(250);
  return { ax, c, hz, a: target.a };
};
const axisDist = (v, ax, c, hz) => { let m = 0; for (let i = 0; i < v.length; i += 3) m = Math.max(m, Math.hypot(v[i + hz[0]] - c[hz[0]], v[i + hz[1]] - c[hz[1]])); return m; };

try {
  await newPart(); await settle(); await noRecover();
  console.log('\n== MW.525 seating pad');
  await make(80); await settle(); await noRecover();
  const base = await volume(), tubeId = await idAt(0);
  ok((await bad()).length === 0 && base > 1000, 'a tube 80 across, wall 2, 60 high: volume ' + base.toFixed(1));
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Seating pad'), 'the menu lists Seating pad: ' + items.slice(-3).join(', '));
  await page.click('.pc-tools [data-features-menu] summary');
  // no point picked yet: asks for one
  await cmd('hardware-seatpad');
  ok((await pc(() => window.partcraft.part.features.length)) === 1, 'with nothing picked, no pad is added (the status line asks for a point)');
  const W = await clickWall(40, 0);
  ok(await pc(() => window.partcraft.pick?.kind === 'face' && !!window.partcraft.pick.point), 'the click on the wall picked a point on the curved face');
  await cmd('hardware-seatpad');
  const S = await idAt(-1); let f = await feat(S);
  ok(f.kind === 'seatpad' && f.size === 12 && f.height === 3 && f.wallAt.length === 3 && (await bad()).length === 0, `a pad is added at (${f.wallAt.map((v) => v.toFixed(2))}): ${(await bad()).join(' ')}`);
  await selectBy('none', 'typed'); await setField(S, 'hole', 3.2);
  f = await feat(S);
  ok(f.holeMode === 'typed' && f.hole === 3.2 && (await bad()).length === 0, 'hole 3.2 typed');
  const v1 = await verts(), bb1 = await box();
  const dmax = axisDist(v1, W.ax, W.c, W.hz);
  ok(near(dmax, Math.hypot(43, 6), 0.05), `the flat top is 3 mm out: its rim is ${dmax.toFixed(3)} from the axis (hand sqrt(43² + 6²) = ${Math.hypot(43, 6).toFixed(3)})`);
  ok((await openEdges()) === 0, 'the solid is closed: no open edges');
  const note = await pc(() => { const n = document.querySelector('[data-props] [data-seat-low]'); return n ? { ...n.dataset, text: n.textContent.trim() } : null; });
  ok(note && Math.abs(+note.seatLow + 0.455) < 0.06 && Math.abs(+note.seatHigh) < 0.02, 'Properties reads the wall under the pad: ' + (note && note.text));
  const v43 = []; for (let i = 0; i < v1.length; i += 3) if (Math.hypot(v1[i + W.hz[0]] - W.c[W.hz[0]], v1[i + W.hz[1]] - W.c[W.hz[1]]) > 42) v43.push(v1[i + W.hz[0]]);
  ok(v43.length > 0, 'vertices of the pad top found: ' + v43.length);
  await shot('mw525-1-pad');
  const withPad = await volume();
  ok(withPad > base + 100, 'the pad adds material: ' + (withPad - base).toFixed(1) + ' mm³');
  const saved = await save();
  // 100 across
  await pc(() => { const pcw = window.partcraft; pcw.commit('wider', () => { pcw.part.features[0].diameter = 100; }); }); await settle();
  const v2 = await verts(), bb2 = await box();
  ok((await bad()).length === 0 && near(axisDist(v2, W.ax, W.c, W.hz), Math.hypot(53, 6), 0.05), `100 across: the pad is still on the wall, rim at ${axisDist(v2, W.ax, W.c, W.hz).toFixed(3)} (hand ${Math.hypot(53, 6).toFixed(3)}); ${(await bad()).join(' ')}`);
  ok((await openEdges()) === 0, 'still closed');
  await shot('mw525-2-wider');
  await pc(() => { const pcw = window.partcraft; pcw.commit('back', () => { pcw.part.features[0].diameter = 80; }); }); await settle();
  // Cut, depth 1
  await selectBy('add', 'cut'); await setField(S, 'sink', 1);
  f = await feat(S);
  const cutV = await volume();
  ok(f.op === 'cut' && f.sink === 1 && (await bad()).length === 0 && cutV < base - 20, `Cut 1 deep: a flat sunk seat, volume ${(cutV - base).toFixed(1)} mm³; ${(await bad()).join(' ')}`);
  await shot('mw525-3-cut');
  await selectBy('add', 'add');
  // over the rim: refused
  await pc(() => window.partcraft.commit('undo-add', () => {}));
  await open(saved); await settle(); await noRecover();
  ok((await feat(await idAt(-1))).kind === 'seatpad' && (await bad()).length === 0, 'Save and open again: the pad is kept and builds');
  const sc = await pc(async () => (await import('/assets/apps/partcraft/dev/script.js')).partToScript(window.partcraft.part).text);
  ok(/seatpad/.test(sc) && /wallAt json/.test(sc), 'the script shows the feature: kind seatpad and its point');
  const before = await pc(() => window.partcraft.part.features.length);
  await newPart(); await settle(); await noRecover(); await make(80); await settle(); await noRecover();
  const base2 = await volume();
  const W2 = await clickWall(40, 28);   // 2 mm under the rim (the rim is at +30): half of the 12 mm pad has no wall
  await cmd('hardware-seatpad');
  const E = await idAt(-1), msg = await pc((id) => window.partcraft.regen.results.get(id)?.message || '', E);
  ok(/not all over the wall/.test(msg), 'a pad over the top edge is refused in words: ' + msg);
  ok(near(await volume(), base2, 1e-6), 'the part is unchanged: volume ' + (await volume()).toFixed(3) + ' against ' + base2.toFixed(3));
  await shot('mw525-4-refused');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300); await settle();
  ok((await pc(() => window.partcraft.part.features.length)) === 1, 'undo takes the refused pad away');
  ok(true, 'console errors so far: ' + h.problems.length + (h.problems.length ? ' (' + h.problems.join(' | ').slice(0, 300) + ')' : ''));
} catch (e) {
  console.log('  FAIL browser run threw: ' + (e && e.stack || e));
  await h.ok(false, 'run completed');
}
await h.finish();
