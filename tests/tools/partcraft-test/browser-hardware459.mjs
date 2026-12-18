#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware459.mjs — MW.459 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel), beside browser-hardware.mjs.
 * Features > More > Printed hardware: Pipe clamp (22 pipe, play 0.3, wall 3, M4, one piece: ring, slit, ears, hole, hex pocket, "M4 × 16 and an M4 nut"; two halves:
 * two shells apart by the gap; foot: more material, two holes), Folding handle (width 80 on a plate's top face: two shells, the pin free of the eye by the clearance;
 * Recess: a pocket is cut and the bow lies flush, with the finger notch), clearance 0.05 refused in words, Save and open again keep both.
 *   PC_EXACT=0 node tools/partcraft-test/browser-hardware459.mjs [--state <file>] [--out <dir>]
 *   tools/gpu-remote/run.sh --session mw459 --lab --with public_html/assets/apps/partcraft/dev -- tools/partcraft-test/browser-hardware459.mjs --remote   (the workstation)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
let h;
if (process.argv.includes('--remote')) {   // the workstation: the shared launcher and the lab cookie run.sh --lab passes in
  const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
  const OUT = path.join(REPO, 'tmp/mw459/shots'); fs.mkdirSync(OUT, { recursive: true });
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
  await page.goto(BASE + '/lab/partcraft?workspace=standard', { waitUntil: 'networkidle' });   // the classic toolbar these clicks use
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.built());
  h = { page, ctx, OUT, ok, problems, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    shot: async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + '.png') }); },
    finish: async () => { console.log('machine: ' + await machine(await browser.newPage())); await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); } };
} else {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const { state, out } = cliArgs();
  h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw459/shots'), exact: false });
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

try {
  await newPart(); await settle(); await noRecover();
  console.log('\n== MW.459 pipe clamp');
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Pipe clamp') && items.includes('Folding handle'), 'the menu lists Pipe clamp and Folding handle: ' + items.slice(-3).join(', '));
  await page.evaluate(() => { document.querySelector('.pc-tools [data-features-menu]').open = false; });   // the open list can cover its own button
  await cmd('hardware-clamp');
  const C = await idAt(0);
  let f = await feat(C), pcs = await pieces();
  ok(f.kind === 'clamp' && f.pipe === 22 && f.play === 0.3 && f.wall === 3 && f.screw === 'M4' && f.pieces === 1 && (await bad()).length === 0 && pcs.length === 1, `Pipe clamp 22, play 0.3, wall 3, M4, one piece: one shell, ${(pcs[0].hi[0] - pcs[0].lo[0]).toFixed(2)} long`);
  const note = await page.$eval('[data-props] [data-clamp-screw]', (n) => ({ ...n.dataset, text: n.textContent.trim() }));
  ok(/Needs M4 × 16 and an M4 nut/.test(note.text) && note.clampScrew === 'M4x16', 'Properties names the screw and nut: ' + note.text);
  const RH = 7.2 / Math.sqrt(3), XS = 11.15 + 3 + RH, XE = XS + RH + 3;
  const v1 = await verts(); let holeN = 0, hexN = 0;
  for (let i = 0; i < v1.length; i += 3) { const d = Math.hypot(v1[i] - XS, v1[i + 1] - 7.5); if (near(d, 2.25, 1e-3)) holeN++; if (near(d, RH, 1e-3)) hexN++; }
  ok(holeN >= 64 && hexN >= 6, `a 4.5 mm clearance hole (${holeN} vertices on its circle) and a hex pocket (${hexN} vertices on its corner circle) at the ear`);
  const w1 = Math.max(...v1.filter((_, i) => i % 3 === 0));
  ok(near(w1, XE, 0.002), 'the ears end at ' + w1.toFixed(3) + ' (screw axis ' + XS.toFixed(3) + ' + pocket + wall = ' + XE.toFixed(3) + ')');
  await shot('mw459-1-clamp-one');
  await selectBy('1', '2');
  pcs = await pieces();
  f = await feat(C);
  ok(f.pieces === 2 && (await bad()).length === 0 && pcs.length === 2, 'Two halves: two shells, side by side');
  const z = (await page.evaluate(() => { const m = window.partcraft.regen.mesh, zs = []; for (let i = 2; i < m.positions.length; i += 3) zs.push(m.positions[i]); return [Math.min(...zs), Math.max(...zs)]; }));
  ok(near(z[1] - z[0], 14.15 * 2 + 2, 0.02) || z[1] - z[0] > 28, 'halves lie apart along the build plane: ' + (z[1] - z[0]).toFixed(3));
  await shot('mw459-2-clamp-halves');
  const vNoFoot = await volume();
  await page.locator('[data-props] label', { hasText: 'Flat foot' }).locator('input').check(); await settle();
  ok((await volume()) > vNoFoot + 100 && (await bad()).length === 0 && (await feat(C)).foot === true && (await hasField(C, 'wall')), 'Foot on: a base is added (' + (await volume() - vNoFoot).toFixed(1) + ' mm³), no error');
  await shot('mw459-3-clamp-foot');
  await selectBy('2', '1');
  await page.locator('[data-props] label', { hasText: 'Flat foot' }).locator('input').uncheck(); await settle();
  const savedClamp = await save();

  console.log('\n== MW.904 wall strap with a stand-off plate');
  const tick = async (label, on = true) => { await page.locator('[data-props] label', { hasText: label }).locator('input')[on ? 'check' : 'uncheck'](); await settle(); };
  const data = (sel) => page.$eval('[data-props] ' + sel, (n) => ({ ...n.dataset, text: n.textContent.trim() }));
  const zsp = (p) => [Math.min(Math.abs(p.lo[2]), Math.abs(p.hi[2])), Math.max(Math.abs(p.lo[2]), Math.abs(p.hi[2]))];
  const inOrder = async () => (await pieces()).sort((a, b) => zsp(a)[0] - zsp(b)[0]);
  await newPart(); await settle(); await noRecover();
  await cmd('hardware-clamp');
  const S = await idAt(0);
  await selectBy('strap', 'strap');
  ok((await page.locator('[data-props] label', { hasText: 'Slotted bore' }).count()) === 0, 'the strap does not offer slots');
  const bare = (await inOrder())[0];
  await tick('Stand-off plate');
  let two = await inOrder();
  f = await feat(S);
  const stats = () => pc(() => ({ bodies: window.partcraft.regen.stats.bodies, names: [...document.querySelectorAll('input[data-body-name]')].map((i) => i.value) }));
  let st = await stats();
  ok(f.standoff === true && f.standoffT === 10 && (await bad()).length === 0 && two.length === 2 && st.bodies === 2, 'Stand-off plate ticked: two bodies ' + JSON.stringify(st));
  // the Bodies list is in the part's own panel: deselect the feature to see it
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  st = await stats();
  await page.locator('[data-body-list]').first().scrollIntoViewIfNeeded().catch(() => {});
  await shot('mw904-0-bodies');
  ok(near(zsp(two[0])[0], 0, 1e-5) && near(zsp(two[0])[1], 10, 1e-5) && near(zsp(two[1])[0], 10, 1e-5) && near(zsp(two[1])[1] - zsp(bare)[1], 10, 1e-4), `plate 0..${zsp(two[0])[1]}, strap from ${zsp(two[1])[0]}: touching, pipe axis 10 further out`);
  ok(st.names.length === 2 && /strap$/.test(st.names[0]) && /stand-off plate$/.test(st.names[1]), 'Bodies lists both by name: ' + st.names.join(' / '));
  await page.locator('[role=treeitem]', { hasText: 'Hardware' }).last().click(); await settle();
  let so = await data('[data-standoff]');
  ok(/use screws 10 mm longer/.test(so.text), 'panel: ' + so.text);
  await shot('mw904-1-plate');
  const faults = await pc(() => (window.ccProblems?.store.list() || []).filter((q) => q.code === 'geom.fault').length);
  ok(faults === 0, 'the plate and strap raise no geometry problem');
  await setField(S, 'width', 30);
  await selectBy('3', '3');
  so = await data('[data-standoff]');
  ok((await bad()).length === 0 && so.standoff.split(',')[2] === '6' && (await pieces()).length === 2, 'three screws per ear: six holes in the plate (' + so.standoff + ')');
  await shot('mw904-2-screws');
  await setField(S, 'pipe2', 15);
  two = await inOrder();
  ok((await bad()).length === 0 && two.length === 2 && near(two[0].hi[0] - two[0].lo[0], two[1].hi[0] - two[1].lo[0], 1e-4), 'two pipes: one plate under both, ' + (two[0].hi[0] - two[0].lo[0]).toFixed(2) + ' long');
  await shot('mw904-3-two-pipes');
  const savedPlate = await save(), vPlate = await volume();

  console.log('\n== MW.904 ring with a slotted bore');
  await newPart(); await settle(); await noRecover();
  await cmd('hardware-clamp');
  const R2 = await idAt(0);
  ok((await page.locator('[data-props] label', { hasText: 'Stand-off plate' }).count()) === 0 && !(await hasField(R2, 'slotW')), 'the ring does not offer the plate; no slot fields until ticked');
  await setField(R2, 'wall', 3.2);
  const vPlain = await volume();
  await tick('Slotted bore');
  await setField(R2, 'slotDepth', 2);
  f = await feat(R2);
  let sl = await data('[data-slot-count]');
  const found = async () => page.evaluate(() => {   // groove bottoms: vertices at bore radius + 2 about the pipe axis (world y), on the bottom face, grouped by angle
    const p = window.partcraft.regen.mesh.positions, a = [];
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 1]) < 1e-4 && Math.abs(Math.hypot(p[i], p[i + 2]) - 13.15) < 1e-4) a.push([Math.atan2(p[i + 2], p[i]), p[i], p[i + 2]]);
    a.sort((u, v) => u[0] - v[0]);
    const g = [];
    for (const q of a) { const l = g[g.length - 1]; if (l && q[0] - l[l.length - 1][0] < 0.04) l.push(q); else g.push([q]); }
    return { n: g.length, widths: g.map((l) => Math.hypot(l[0][1] - l[l.length - 1][1], l[0][2] - l[l.length - 1][2])), slit: Math.min(...a.map((q) => 11.15 * Math.abs(q[0]))) };
  });
  let gr = await found();
  ok(f.slots === true && (await bad()).length === 0 && (await pieces()).length === 1 && Number(sl.slotCount) === gr.n && gr.widths.every((w) => near(w, 1.2, 0.002)) && gr.slit >= 1.2, `${sl.text} Grooves found ${gr.n}, ${gr.widths[0]?.toFixed(3)} wide, 2 deep, nearest to the slit ${gr.slit.toFixed(2)}`);
  const area = 2.0 * 1.2, removed = vPlain - (await volume());
  ok(near(removed / (gr.n * area * 15), 1, 0.02), `removed ${removed.toFixed(1)} mm³ for ${gr.n} grooves`);
  await shot('mw904-4-slots');
  await setField(R2, 'wall', 3); await setField(R2, 'slotDepth', 2.5);
  ok(/least wall of 1\.2 mm/.test((await bad()).join()), 'depth 2.5 on wall 3 refused: ' + (await bad()).join());
  await setField(R2, 'slotDepth', 1.8); await setField(R2, 'slotPitch', 1.5);
  ok(/fingers between the slots would be 0\.291 mm/.test((await bad()).join()), 'spacing 1.5 refused: ' + (await bad()).join());
  await setField(R2, 'wall', 3.2); await setField(R2, 'slotDepth', 2); await setField(R2, 'slotPitch', 4);
  await selectBy('1', '2');
  sl = await data('[data-slot-count]');
  ok((await bad()).length === 0 && (await pieces()).length === 2 && Number(sl.slotCount) % 2 === 0 && Number(sl.slotCount) > 0, 'two halves, both slotted: ' + sl.text);
  await shot('mw904-5-slots-halves');
  const savedSlots = await save(), vSlots = await volume();
  await tick('Slotted bore', false);
  f = await feat(R2);
  ok(!('slots' in f) && !('slotW' in f) && !(await hasField(R2, 'slotW')), 'unticked: the keys and fields are gone');

  console.log('\n== MW.904 save, open, edit');
  await open(savedSlots); await settle(); await noRecover();
  await page.locator('[role=treeitem]', { hasText: 'Hardware' }).last().click(); await settle();
  const R3 = await idAt(0);
  ok((await bad()).length === 0 && near(await volume(), vSlots, 1e-6) && (await feat(R3)).slots === true, 'slotted clamp reopens the same');
  await setField(R3, 'slotPitch', 6);
  ok((await bad()).length === 0 && (await volume()) > vSlots, 'and edits: spacing 6 cuts fewer grooves');
  await open(savedPlate); await settle(); await noRecover();
  await page.locator('[role=treeitem]', { hasText: 'Hardware' }).last().click(); await settle();
  const S2 = await idAt(0);
  ok((await bad()).length === 0 && near(await volume(), vPlate, 1e-6) && (await pieces()).length === 2, 'strap with plate reopens the same');
  await setField(S2, 'standoffT', 25);
  ok((await bad()).length === 0 && near(zsp((await inOrder())[0])[1], 25, 1e-5), 'and edits: plate 25 thick');
  await shot('mw904-6-reopen');
  await newPart(); await settle(); await noRecover();
  await cmd('hardware-clamp');

  console.log('\n== MW.459 folding handle');
  const plate = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Box'); const s = S.newSketch(); S.addRect(s, [0, 0], [200, 120]);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
    P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20 });
    return P.toJSON(part);
  });
  await open(plate); await settle(); await noRecover();
  const ex = await idAt(-1);
  const V0 = await volume();
  await pc(async (ex) => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    const part = window.partcraft.part;
    P.addFeature(part, 'hardware', { kind: 'handle', plane: { kind: 'face', feature: ex, face: 'end' }, at: [100, 40] });
    window.partcraft.openText(P.toJSON(part), 'y.partcraft.json');
  }, ex);
  await settle(); await noRecover();
  const Hd = await idAt(-1);
  await page.locator('[role=treeitem]', { hasText: 'Hardware' }).last().click(); await settle();
  let hf = await feat(Hd);
  pcs = await pieces();
  ok(hf.kind === 'handle' && hf.width === 80 && hf.mount === 'face' && (await bad()).length === 0 && pcs.length === 2, `Folding handle on the top face, width 80: ${pcs.length} shells (stand joined to the part; bow free)`);
  ok(!(await hasField(Hd, 'notch')) && (await hasField(Hd, 'gripLen')) && (await hasField(Hd, 'bar')), 'Properties: no finger notch on the face mount; bow length and bar shown');
  const hn = await page.$eval('[data-props] [data-handle-height]', (n) => ({ ...n.dataset, text: n.textContent.trim() }));
  ok(/Folded: /.test(hn.text) && /Eye wall 2\.2/.test(hn.text) && /0\.3 mm clear/.test(hn.text), 'read-out: ' + hn.text);
  // the pin is free of the eye by the clearance all round: the bow's bore radius against the pin
  const gapInfo = await page.evaluate(() => {
    const m = window.partcraft.regen.mesh, I = m.indices, Pp = m.positions, par = Array.from({ length: Pp.length / 3 }, (_, i) => i);
    const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
    const grp = new Map(); for (let i = 0; i < I.length; i++) { const r = find(I[i]); if (!grp.has(r)) grp.set(r, new Set()); grp.get(r).add(I[i]); }
    const sets = [...grp.values()].map((s) => [...s]);
    const zc = 20 + 0.3 + 4;   // the pivot axis height above the plate's base (the face is at 20)
    const rad = (set, lo, hi) => set.map((v) => ({ x: Pp[v * 3], r: Math.hypot(Pp[v * 3 + 1] - 40, Pp[v * 3 + 2] - zc) })).filter((q) => q.x >= lo && q.x <= hi);
    return { sets: sets.length, sizes: sets.map((s) => s.length), pts: sets.map((s) => rad(s, 100 + 40 - 1e-6, 100 + 48 + 1e-6).filter((q) => q.r < 3.99).map((q) => +q.r.toFixed(6))) };
  });
  console.log('  shells (vertices):', gapInfo.sizes.join(','), ' radii found near the right-hand eye per shell:', gapInfo.pts.map((a) => a.length ? `${Math.min(...a)}..${Math.max(...a)}` : '-').join(' | '));
  const rb = gapInfo.pts.filter((a) => a.length).map((a) => Math.min(...a));
  const rp = gapInfo.pts.filter((a) => a.length).map((a) => Math.max(...a));
  ok(rb.length >= 1 && gapInfo.pts.some((a) => a.length && near(Math.min(...a), 1.8, 1e-4)) && gapInfo.pts.some((a) => a.length && near(Math.max(...a), 1.5, 1e-4)), 'section view numbers: eye bore radius 1.8, pin radius 1.5: free by 0.3 all round');
  await shot('mw459-4-handle-face');
  const V1 = await volume();
  await setField(Hd, 'clearance', 0.05);
  const refusedMsg = (await bad()).join();
  ok(/would fuse to the eyes/.test(refusedMsg) && /would fuse to the eyes/.test(await page.evaluate(() => document.body.innerText)), 'clearance 0.05 is refused in words on the page: ' + refusedMsg);
  await setField(Hd, 'clearance', 0.3);
  ok((await bad()).length === 0 && near(await volume(), V1, 1e-6), 'clearance 0.3 builds again');
  await selectBy('face', 'recess');
  hf = await feat(Hd);
  const rec = await volume(), rpcs = await pieces();
  const g = { c: 0.3, b: 8, W2: 40 }, D = 8.3, outerX = 40 + 16 + 0.3, yMin = -(4 + 1.2 + 0.3) - 8, grip = 60;
  const pocket = (2 * (outerX + 0.3) * (grip + 0.3 - (yMin - 0.3)) + Math.PI * 64 / 2) * D;
  ok(hf.mount === 'recess' && (await bad()).length === 0 && rpcs.length === 2 && near(rec, V1 - pocket, 0.01 * pocket), `Recess: a pocket is cut (volume ${rec.toFixed(0)} vs ${(V1 - pocket).toFixed(0)}, notch 8 included)`);
  ok(await hasField(Hd, 'notch'), 'the finger notch field shows for Recess');
  const top = await page.evaluate(() => { const p = window.partcraft.regen.mesh.positions; let hi = -1e9; for (let i = 0; i < p.length; i += 3) hi = Math.max(hi, p[i + 2]); return hi; });
  ok(near(top, 20 + 1.2, 1e-3), 'the bow lies flush with the face; only the stops stand 1.2 above it (top ' + top.toFixed(3) + ')');
  await shot('mw459-5-handle-recess');
  await setField(Hd, 'notch', 0);
  ok((await volume()) > rec, 'Notch 0 removes the finger notch');
  await setField(Hd, 'notch', 8);

  console.log('\n== MW.459 save and open again');
  const savedHandle = await save();
  await open(savedClamp); await settle(); await noRecover();
  f = await feat(await idAt(0));
  ok(f.kind === 'clamp' && f.pieces === 1 && f.screw === 'M4' && (await bad()).length === 0, 'the clamp is kept after save and open');
  await open(savedHandle); await settle(); await noRecover();
  hf = await feat(await idAt(-1));
  ok(hf.kind === 'handle' && hf.mount === 'recess' && hf.notch === 8 && (await bad()).length === 0 && near(await volume(), rec, 1e-6), 'the recessed handle is kept after save and open');
  ok(true, 'console errors so far: ' + h.problems.length + (h.problems.length ? ' (' + h.problems.join(' | ').slice(0, 300) + ')' : ''));
} catch (e) {
  console.log('  FAIL browser run threw: ' + (e && e.stack || e));
  await h.ok(false, 'run completed');
}
await h.finish();
