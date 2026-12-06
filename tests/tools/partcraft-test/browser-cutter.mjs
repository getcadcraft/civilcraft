#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cutter.mjs — 0.13 MW.56 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Cutter from outline (Features > More): a 60 mm circle (height 15, wall 1.2, edge 0.4 over 2, rim 4 x 1.5): one closed solid, volume against the
 * closed form, the inner diameter at the edge; the sides; a five-point star (wall 30 refused in words); a face (circle with two eyes): bridges,
 * one piece, bridge count 0 refused naming the eyes; a click on the rim adds a bridge, a drag moves it; sketch edit, a parameter, suppress,
 * undo and redo, save and open; an SVG cannot be brought into a sketch today (said, not tested).
 *   PC_EXACT=0 node tools/partcraft-test/browser-cutter.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw56/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const cutId = () => pc(() => window.partcraft.part.features.find((f) => f.type === 'cutter')?.id);
const info = (id) => pc((i) => { const r = window.partcraft.regen.results.get(i); return r?.info ? { ...r.info, innerLoops: undefined } : null; }, id);
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-features-menu] [data-cmd="${c}"]`); await settle(); };
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const openPart = (draw) => pc(async (src) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Outline'); const sk = S.newSketch();
  (new Function('S', 'sk', src))(S, sk);
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  window.partcraft.openText(P.toJSON(part), 'Outline.partcraft.json');
}, draw);
const CIRCLE = 'S.addCircle(sk, [0, 0], 30);';
const STAR = 'const p = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + Math.PI * i / 5, r = i % 2 ? 12 : 30; p.push([r * Math.cos(a), r * Math.sin(a)]); } for (let i = 0; i < 10; i++) S.addLine(sk, p[i], p[(i + 1) % 10]);';
const FACE = 'S.addCircle(sk, [0, 0], 30); S.addCircle(sk, [-10, 8], 5); S.addCircle(sk, [10, 8], 5);';
const pieces = () => pc(() => {
  const m = window.partcraft.regen.mesh; if (!m) return 0;
  const I = m.indices, par = Array.from({ length: m.positions.length / 3 }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  return new Set(Array.from(I, (v) => find(v))).size;
});
const volume = () => pc(() => window.partcraft.regen.stats?.volume ?? 0);
const readout = async () => { const a = await page.getAttribute('[data-cutter-size]', 'data-cutter-size').catch(() => null); return a; };
/** page point of a sketch point on the rim's top */
const rimPage = (u, v, z) => pc(({ u, v, z }) => {
  const R = window.partcraft.regen, f = window.partcraft.part.features.find((x) => x.type === 'cutter'), fr = R.frames.get(f.sketch), V = window.partcraft.V;
  const w = V.add(V.toWorld(fr, u, v), V.mul(fr.n, z ?? f.rimThick));
  const view = window.partcraft.view, r = view.canvas.getBoundingClientRect(), p = new view.camera.position.constructor(...w).project(view.camera);
  return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height];
}, { u, v, z });
const lookDown = () => pc(() => { const R = window.partcraft.regen, f = window.partcraft.part.features.find((x) => x.type === 'cutter'), fr = R.frames.get(f.sketch); const v = window.partcraft.view; v.lookAlong(new v.camera.position.constructor(...fr.n).multiplyScalar(-1), new v.camera.position.constructor(...fr.y)); });
/** smallest distance from the sketch's axis of the vertices above `zmin` along the normal */
const innerAtEdge = () => pc(() => {
  const R = window.partcraft.regen, f = window.partcraft.part.features.find((x) => x.type === 'cutter'), fr = R.frames.get(f.sketch), P = R.mesh.positions;
  let rmin = Infinity; const top = f.rimThick + f.height;
  for (let i = 0; i < P.length; i += 3) { const d = [P[i] - fr.o[0], P[i + 1] - fr.o[1], P[i + 2] - fr.o[2]], z = d[0] * fr.n[0] + d[1] * fr.n[1] + d[2] * fr.n[2]; if (z > top - 0.01) rmin = Math.min(rmin, Math.hypot(d[0] - fr.n[0] * z, d[1] - fr.n[1] * z, d[2] - fr.n[2] * z)); }
  return rmin;
});
const facts = (f, r) => {
  const band = (a, b) => Math.PI * Math.abs(b * b - a * a), ends = (w) => (f.side === 'outside' ? [r, r + w] : f.side === 'inside' ? [r - w, r] : [r - w / 2, r + w / 2]);
  const am = band(...ends((f.wall + f.edge) / 2));
  return band(...ends(f.rim)) * f.rimThick + band(...ends(f.wall)) * (f.height - f.edgeHeight) + f.edgeHeight * (band(...ends(f.wall)) + 4 * am + band(...ends(f.edge))) / 6;
};

try {
  console.log('\n== MW.56 cutter from outline');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');

  // 1. the circle
  await openPart(CIRCLE); await settle();
  await page.click('.pc-tools [data-features-menu] summary');
  const label = await page.textContent('.pc-tools [data-features-menu] [data-cmd="cutter"]');
  ok(/Cutter from outline/.test(label), 'the Features > More menu lists: ' + label.trim());
  await page.click('.pc-tools [data-features-menu] summary');
  await cmd('cutter');
  let C = await cutId(), f = await feat(C), inf = await info(C);
  ok(f?.type === 'cutter' && (await bad()).length === 0, `Cutter added (${f?.name}), no error`);
  ok(inf.pieces === 1 && (await pieces()) === 1, 'one closed piece');
  const vol = await volume(), F = facts(f, 30);
  ok(near(vol / F, 1, 0.002), `volume ${vol.toFixed(2)} vs closed form ${F.toFixed(2)} (${(100 * (vol / F - 1)).toFixed(3)} %, facets of the 64-facet circle)`);
  ok(near(inf.size[2], 16.5, 1e-4) && near(inf.size[0], 68, 0.05), `overall size ${inf.size.map((v) => v.toFixed(3)).join(' x ')}`);
  const inner = await innerAtEdge();
  ok(near(2 * inner, 60, 0.06), `inner diameter at the cutting edge ${(2 * inner).toFixed(3)} (60 for outside)`);
  const text = await page.textContent('[data-props]');
  ok(/Overall size 68\.01 x 68\.01 x 16\.5 mm\./.test(text) && /One piece\./.test(text), 'Properties read-out: ' + (text.match(/Overall size[^]*?piece[s]?\./) || [''])[0].replace(/\s+/g, ' '));
  await shot('mw56-1-circle');
  for (const side of ['inside', 'centre']) {
    await page.locator('[data-props] select', { has: page.locator('option[value="centre"]') }).first().selectOption(side); await settle();
    const i2 = await info(C), d = side === 'inside' ? 60 : 64;
    ok((await bad()).length === 0 && near(i2.size[0], d, 0.1), `side ${side}: width ${i2.size[0].toFixed(2)} (${d})`);
  }
  await page.locator('[data-props] select', { has: page.locator('option[value="centre"]') }).first().selectOption('outside'); await settle();

  // 2. a parameter, undo, redo, suppress
  await setField(C + '.height', 20); inf = await info(C);
  ok(near(inf.size[2], 21.5, 1e-4), 'height 20 in Properties: total ' + inf.size[2].toFixed(3));
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(C)).height === 15, 'Ctrl+Z puts the height back to 15');
  await page.keyboard.press('Control+y'); await settle();
  ok((await feat(C)).height === 20, 'Ctrl+Y brings 20 back');
  await pc(async (i) => { window.partcraft.commit('Suppress', () => { window.partcraft.part.features.find((x) => x.id === i).suppressed = true; }); }, C); await settle();
  ok(!(await pc(() => window.partcraft.regen.mesh && window.partcraft.regen.stats?.volume > 1)), 'suppressed: no solid');
  await page.keyboard.press('Control+z'); await settle();
  ok(await volume() > 1000, 'undo: the cutter is back');

  // 3. the star
  await openPart(STAR); await settle(); await cmd('cutter'); C = await cutId(); f = await feat(C);
  ok((await bad()).length === 0 && (await info(C)).pieces === 1, 'star: wall 1.2 builds, one piece');
  await shot('mw56-2-star');
  await setField(C + '.wall', 30); await setField(C + '.rim', 30);
  let msg = (await bad()).join();
  ok(/too thick/.test(msg) && /Outline 1/.test(msg), 'star, wall 30: refused in words: ' + msg.replace(/^[^:]*:[^:]*:/, ''));
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await settle();

  // 4. the face
  await openPart(FACE); await settle(); await cmd('cutter'); C = await cutId(); f = await feat(C); inf = await info(C);
  ok((await bad()).length === 0 && inf.loops === 3 && inf.inner === 2 && inf.bridges === 2 && inf.pieces === 1 && (await pieces()) === 1, `face: 3 walls, ${inf.bridges} bridges, one piece`);
  ok(/One piece\./.test(await page.textContent('[data-props]')), 'the read-out says one piece');
  await lookDown(); await page.waitForTimeout(300);
  await shot('mw56-3-face');
  // the bridge count and width have no parameter key: find them by their label
  const byLabel = async (label, v) => { const i = page.locator('[data-cutter-bridges] input').nth(label === 'width' ? 1 : 0); await i.fill(String(v)); await i.press('Enter'); await settle(); };
  await byLabel('count', 0);   // the first box under Bridges: per inner outline
  msg = (await bad()).join();
  ok(/Outline 2/.test(msg) && /Outline 3/.test(msg) && /No bridge holds/.test(msg), 'bridge count 0: refused, naming both eyes: ' + msg.replace(/^[^:]*:[^:]*:/, ''));
  // a click on the rim next to the left eye (the eye rim lies inside the eye): adds a bridge by hand
  await lookDown(); await page.waitForTimeout(400);
  let [px, py] = await rimPage(-10, 8 - 3.5);
  await page.mouse.click(px, py); await settle();
  f = await feat(C);
  ok(f.bridges.at.length === 1 && (await bad()).length === 1 && /Outline 3/.test((await bad())[0]) && !/Outline 2/.test((await bad())[0]), `click on the left eye's rim added a bridge at ${JSON.stringify(f.bridges.at[0])}; the right eye is still named`);
  [px, py] = await rimPage(10, 8 - 3.5);
  await page.mouse.click(px, py); await settle();
  f = await feat(C); inf = await info(C);
  ok(f.bridges.at.length === 2 && (await bad()).length === 0 && inf.bridges === 2 && inf.pieces === 1, 'a second click on the right eye: two hand bridges, one piece ' + JSON.stringify([f.bridges.at, await bad(), inf && inf.pieces, inf && inf.bridges, await pc(() => [window.partcraft.sel, window.partcraft.mode, !!window.partcraft.cutterHandles.now()])]));
  await shot('mw56-4-clicked');
  // drag the left bridge along its eye's outline
  const from = f.bridges.at[0];
  const [ax, ay] = await rimPage(from[0], from[1]);
  const [bx, by] = await rimPage(-10 - 5, 8);   // the eye's left side
  await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 4 }); await page.mouse.move(bx, by, { steps: 4 }); await page.mouse.up(); await settle();
  f = await feat(C); inf = await info(C);
  const to = f.bridges.at[0];
  ok(f.bridges.at.length === 2 && Math.hypot(to[0] - from[0], to[1] - from[1]) > 2 && near(Math.hypot(to[0] + 10, to[1] - 8), 5, 0.05) && (await bad()).length === 0 && inf.pieces === 1, `dragged the bridge from ${JSON.stringify(from)} to ${JSON.stringify(to)} (on the eye's outline); one piece`);
  const mk = inf.marks.find((m) => m.hand === 0);
  ok(mk && near(Math.hypot(mk.p[0] - to[0], mk.p[1] - to[1]), 0, 0.2), 'the built bridge is at the dragged place');
  await page.keyboard.press('Control+z'); await settle();
  f = await feat(C);
  ok(near(f.bridges.at[0][0], from[0], 1e-6) && near(f.bridges.at[0][1], from[1], 1e-6), 'Ctrl+Z: the drag is one undo step');
  await page.keyboard.press('Control+y'); await settle();
  ok(near(Math.hypot((await feat(C)).bridges.at[0][0] + 10, (await feat(C)).bridges.at[0][1] - 8), 5, 0.05), 'Ctrl+Y: the drag comes back');
  await page.locator('[data-cutter-hand="1"] button').click(); await settle();
  ok((await feat(C)).bridges.at.length === 1 && /Outline 3/.test((await bad()).join()), 'Remove on the second bridge: one is left, the other eye is named again');
  await page.keyboard.press('Control+z'); await settle();

  // 5. edit the sketch, save and open
  await pc((i) => { const S = window.partcraft.part.features.find((x) => x.type === 'sketch').sketch; const c = S.entities.find((e) => e.type === 'circle' && e.r === 30); window.partcraft.commit('Resize', () => { c.r = 25; }); });
  await settle(); inf = await info(C);
  ok((await bad()).length === 0 && near(inf.size[0], 58.01, 0.05), 'edit the sketch (outer circle 30 -> 25): the cutter follows, width ' + inf.size[0].toFixed(2));
  const txt = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  ok(JSON.parse(txt).version === 8, 'Save: file version 8');
  const v1 = await volume();
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), txt); await settle();
  const g = await feat(await cutId());
  ok(g.bridges.at.length === 2 && near(await volume(), v1, 1e-4), 'open it again: same bridges and volume');
  // print check (MW.36) when present
  const printCmd = await page.$('[data-cmd="print-check"], [data-cmd="printcheck"]');
  console.log('  print check command in the page: ' + (printCmd ? 'yes' : 'not offered here (the 3D print add-on is off in this run)'));
  console.log('  SVG into a sketch: no such route in the app today (only DXF and photo tracing); not tested.');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
