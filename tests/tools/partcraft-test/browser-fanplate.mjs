#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fanplate.mjs — MW.646 (Fan mount, Fan blank, Monitor plate) on the page as it ships: https://getcadcraft.com/lab/partcraft, the mesh kernel.
 * A box wall (160 x 100 high, 2 thick): click it, Features > More > Fan mount, 80 with hexagon cells: holes at the table spacing; 140 refused in words.
 * Fan blank 120 x 25 beside it; Monitor plate 120 x 120 x 5 with both squares (8 holes), 70 with the 100 square refused; save, open again; STL.
 *   PC_EXACT=0 node tools/partcraft-test/browser-fanplate.mjs [--state <file>]
 *   tools/gpu-remote/run.sh --session mw646 --lab --with public_html/assets/apps/partcraft/dev -- tools/partcraft-test/browser-fanplate.mjs --remote
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
let h;
if (process.argv.includes('--remote')) {   // the workstation: the shared launcher and the lab cookie run.sh --lab passes in
  const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
  const OUT = path.join(REPO, 'tmp/mw646/shots'); fs.mkdirSync(OUT, { recursive: true });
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
  page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url()); });
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.built());
  h = { page, ctx, OUT, ok, problems, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    shot: async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + '.png') }); },
    finish: async () => { console.log('machine: ' + await machine(await browser.newPage())); await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); } };
} else {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const { state, out } = cliArgs();
  h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw646/shots'), exact: false });
  fs.mkdirSync(h.OUT, { recursive: true });
}
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const feat = (i) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.at(i))), i);
const result = (id) => pc((id) => { const r = window.partcraft.regen.results.get(id); return r ? { status: r.status, message: r.message || '', info: r.info || null } : null; }, id);
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
const field = (id, k) => page.locator(`input[data-param-key="${id}.${k}"]`).first();
const setField = async (id, k, v) => { const i = field(id, k); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const note = (attr) => pc((a) => { const n = document.querySelector(`[data-props] [${a}]`); return n ? { ...n.dataset, text: n.textContent.trim() } : null; }, attr);
const volume = () => pc(() => window.partcraft.regen.stats.volume);
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };
/** Vertices of the mesh lying on the plane axis k = val that are r from (a, b) on the other two axes. */
const rim = (k, val, a, b, r) => pc(({ k, val, a, b, r }) => { const p = window.partcraft.regen.mesh.positions, o = [0, 1, 2].filter((x) => x !== k); let n = 0; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + k] - val) < 0.002 && Math.abs(Math.hypot(p[i + o[0]] - a, p[i + o[1]] - b) - r) < 0.02) n++; return n; }, { k, val, a, b, r });

try {
  await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
  await settle(); await noRecover();
  console.log('\n== MW.646 a box with walls 100 high');
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Box'), sk = S.newSketch(); S.addRect(sk, [-80, -30], [80, 30]); S.addRect(sk, [-78, -28], [78, 28]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 100 });
    window.partcraft.openText(P.toJSON(part), 'Box.partcraft.json');
  });
  await settle(); await noRecover(); await pc(() => window.partcraft.view.fit()); await page.waitForTimeout(400);
  const base = await volume();
  ok(Math.abs(base - 86400) < 1, 'box built, volume ' + base.toFixed(0));
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(['Fan mount', 'Fan blank', 'Monitor plate'].every((n) => items.includes(n)), 'the menu lists Fan mount, Fan blank, Monitor plate');
  await page.click('.pc-tools [data-features-menu] summary');
  // click the middle of whichever long wall faces the camera
  const target = await pc(() => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rect = view.canvas.getBoundingClientRect();
    for (const z of [30, -30]) {
      const v = new THREE.Vector3(0, 50, z).project(view.camera), x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
      const hit = view.pickAt(x, y, { edges: false });
      if (hit && hit.kind === 'face' && hit.point && Math.abs(hit.point[2] - z) < 0.01 && Math.abs(hit.point[0]) < 2) return { x, y, z };
    }
    return null;
  });
  if (!target) throw new Error('no clickable wall point found');
  await page.mouse.click(target.x, target.y); await page.waitForTimeout(300);
  await cmd('hardware-fanmount');
  let f = await feat(-1); const M = f.id, z = target.z;
  ok(f.kind === 'fanmount' && f.op === 'cut' && f.frame === 80 && f.plane.kind === 'face', `a fan mount is added on the clicked wall (z = ${z}), at ${f.at.join(', ')}`);
  await selectBy('hex', 'hex');
  let r = await result(M); f = await feat(-1);
  ok(f.grille === 'hex' && r.status === 'ok' && Math.abs(r.info.fan.depth - 2) < 1e-3, `80 mm, hexagon cells: builds, cut ${r.info?.fan?.depth} deep (the wall) ${r.message}`);
  // where the mount's middle is in the world, from the face frame
  const c = await pc(async (id) => { const G = await import('/assets/apps/partcraft/dev/part.js'); const K = await import('/assets/apps/partcraft/dev/kernel.js'); const f = window.partcraft.part.features.find((x) => x.id === id); const fr = K.planeFrame(f.plane, window.partcraft.regen, window.partcraft.part); return [0, 1, 2].map((i) => fr.o[i] + fr.x[i] * f.at[0] + fr.y[i] * f.at[1]); }, M);
  ok(Math.abs(c[0]) < 1 && Math.abs(c[1] - 50) < 1, `the mount is where the wall was clicked: ${c.map((v) => v.toFixed(2))}`);
  const half = 71.5 / 2;
  for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const n = await rim(2, z, c[0] + a * half, c[1] + b * half, 2.15);
    ok(n > 20, `hole at ${a * half}, ${b * half} from the middle, 4.3 across (${n} rim points)`);
  }
  let nt = await note('data-fan-spacing');
  ok(nt && +nt.fanSpacing === 71.5 && +nt.fanHole === 4.3, 'Properties: ' + (nt && nt.text));
  const other = await rim(2, -z, c[0] + half, c[1] + half, 2.15);
  ok(other === 0, 'the far wall is not cut');
  const v80 = await volume();
  ok(base - v80 > 1000, `removed ${(base - v80).toFixed(1)} mm³`);
  await shot('mw646-1-fanmount');
  await selectBy('140', '140');
  r = await result(M);
  ok(r.status === 'error' && /140 mm fan does not fit/.test(r.message), '140 on a 100 mm wall: refused: ' + r.message);
  await shot('mw646-2-refused');
  await selectBy('140', '80');
  r = await result(M); ok(r.status === 'ok', '80 again builds');

  console.log('\n== fan blank 120 x 25 beside it');
  await pc(() => { window.partcraft.pick = null; });
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const before = await volume();
  await cmd('hardware-fanblank');
  f = await feat(-1); const B = f.id;
  await selectBy('140', '120');
  await setField(B, 'height', 25);
  await pc((id) => { const p = window.partcraft; p.commit('move', () => { const g = p.part.features.find((x) => x.id === id); g.plane = { kind: 'base', name: 'top' }; g.at = [180, 0]; }); }, B); await settle();
  r = await result(B); f = await feat(-1);
  const vb = (await volume()) - before;
  nt = await note('data-fan-volume');
  ok(f.kind === 'fanblank' && f.frame === 120 && f.height === 25 && r.status === 'ok' && nt && Math.abs(vb / +nt.fanVolume - 1) < 0.003, `fan blank 120 x 25: adds ${vb.toFixed(0)} mm³; ${nt?.text} ${r.message}`);

  console.log('\n== monitor plate');
  const b2 = await volume();
  await cmd('hardware-monitorplate');
  f = await feat(-1); const P = f.id;
  await pc((id) => { const p = window.partcraft; p.commit('move', () => { const g = p.part.features.find((x) => x.id === id); g.plane = { kind: 'base', name: 'top' }; g.at = [-200, 0]; }); }, P); await settle();
  r = await result(P); f = await feat(-1); nt = await note('data-plate-holes');
  ok(f.length === 120 && f.width === 120 && f.thick === 5 && f.squares === 'both' && r.status === 'ok' && nt && +nt.plateHoles === 8 && Math.abs(((await volume()) - b2) / +nt.plateVolume - 1) < 0.001, `120 x 120 x 5, both squares: ${nt?.text} ${r.message}`);
  let holes = 0;
  for (const s of [37.5, 50]) for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) if (await rim(1, 5, -200 + a * s, b * s, 2.25) > 20) holes++;
  ok(holes === 8, 'eight holes of 4.5 found in the mesh: ' + holes);
  await pc(() => window.partcraft.view.fit()); await page.waitForTimeout(500);
  await shot('mw646-3-all');
  console.log('  problems badge: ' + await pc(() => JSON.stringify([...window.partcraft.regen.results].filter(([, r]) => r.warning).map(([, r]) => r.warning))));
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const all = await volume();
  await setField(P, 'length', 70); await setField(P, 'width', 70); await selectBy('both', '100');
  r = await result(P);
  ok(r.status === 'error' && /100 mm holes do not fit/.test(r.message), '70 plate with the 100 square: refused: ' + r.message);
  await shot('mw646-4-plate-refused');

  console.log('\n== save, open again, STL');
  await pc((t) => window.partcraft.openText(t, 'x.partcraft.json'), saved); await settle(); await noRecover();
  const kinds = await pc(() => window.partcraft.part.features.filter((x) => x.type === 'hardware').map((x) => [x.kind, x.frame ?? x.squares, x.grille ?? x.height ?? x.thick].join(':')));
  const bad = await pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').length);
  ok(kinds.length === 3 && bad === 0 && Math.abs((await volume()) - all) < 1e-3 && JSON.parse(saved).version >= 61, `saved (file version ${JSON.parse(saved).version}) and opened again: ${kinds.join(' ')}`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), pc(() => document.querySelector('[data-cmd="export-stl"]').click())]);
  const file = path.join(h.OUT, 'mw646.stl'); await dl.saveAs(file);
  const buf = fs.readFileSync(file);
  ok(buf.length > 1000 && buf.length === 84 + 50 * buf.readUInt32LE(80), `STL exported: ${dl.suggestedFilename()}, ${buf.readUInt32LE(80)} triangles`);
  const errs = h.problems.filter((p) => !/favicon|404/.test(p));
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message)); await shot('mw646-stopped').catch(() => {}); }
await h.finish();
