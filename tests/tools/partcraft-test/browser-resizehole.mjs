#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev fixtures/step/plate.step fixtures/step/boss.step fixtures/step/rounded.step
/**
 * browser-resizehole.mjs — 0.15 MW.811 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 *  1. The STEP plate: a real click on a hole wall, Features > More > Resize hole or boss, diameter 10; Measure reads 10; volume.
 *  2. Move 5 by typing, then by dragging the rim; undo, redo; a drag past the edge is put back. The STEP boss the same. A blind hole.
 *  3. A filleted rim, a countersunk rim, too near the edge and a partial cylinder refused in words.
 *  4. Edit, suppress, undo, save and reopen; the STL and 3MF exports hold the change.
 *   PC_EXACT=0 node tools/partcraft-test/browser-resizehole.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw811/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const state1 = () => pc(() => {
  const p = window.partcraft, I = p.regen.mesh?.indices, e = new Map();
  let closed = !!I;
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  return { vol: p.regen.stats?.volume, closed, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), faces: p.regen.faces.map((f) => ({ name: f.name, type: f.type, r: f.r, at: f.at, n: f.n, axis: f.axis })) };
});
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i) || null)), id);
const lastId = () => pc(() => window.partcraft.part.features.at(-1).id);
const info = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.regen.results.get(i)?.info?.resizedHole || null)), id);
const menu = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-features-menu] [data-cmd="${cmd}"]`); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const newPart = async () => { await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json')); await settle(); };
const openStep = async (name) => {
  await newPart();
  await page.setInputFiles('[data-file]', path.join(REPO, 'fixtures/step', name));
  await page.waitForSelector('.pc-dialog');
  await page.click('.pc-dialog button[data-key="new"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await settle(); await iso();
};
const setField = async (key, v) => { const i = page.locator(`[data-props] input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const iso = async () => { await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); };
const status = async () => (await page.textContent('[data-status]')) || '';
const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle(); };
const redo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+y'); await settle(); };
/** A screen point where a click picks the named face (a real pick, looked for over its cylinder). */
const pixelOn = (name) => pc((name) => {
  const p = window.partcraft, v = p.view, i = p.regen.faces.findIndex((f) => f.name === name), fc = p.regen.faces[i];
  if (!fc) return null;
  const box = v.canvas.getBoundingClientRect(), at = (w) => { const q = new v.camera.position.constructor(...w).project(v.camera); return [box.left + (q.x + 1) / 2 * box.width, box.top + (1 - q.y) / 2 * box.height]; };
  const d = fc.axis.d, o = fc.axis.o, h0 = d.reduce((s, x, k) => s + x * (fc.at[k] - o[k]), 0);
  const x = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1], u = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]], lu = Math.hypot(...u), e1 = u.map((c) => c / lu);
  const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
  for (const dh of [0, 1, 2, 3, 4, -1, -2, -3, -4, 6, 8, -6, -8]) for (let a = 0; a < 72; a++) {
    const c = Math.cos(a * Math.PI / 36), s = Math.sin(a * Math.PI / 36), w = [0, 1, 2].map((k) => o[k] + d[k] * (h0 + dh) + fc.r * (c * e1[k] + s * e2[k]));
    const [px, py] = at(w), hit = v.pickAt(px, py);
    if (hit && hit.kind === 'face' && hit.face === i) return [px, py];
  }
  return null;
}, name);
const clickFace = async (name) => { const px = await pixelOn(name); if (!px) return false; await page.mouse.move(px[0], px[1]); await page.waitForTimeout(150); await page.mouse.click(px[0], px[1]); await page.waitForTimeout(300); return true; };
/** Drag the rim of the selected step (the highest one on screen) by `mm` along its first direction. */
const dragRim = async (id, mm) => {
  const r = await info(id);
  const rim = [...r.rims].sort((a, b) => b.c[1] - a.c[1])[0];
  // a point of the ring to take hold of: the one at the far end of the move, so it is clear of everything
  const grab = [0, 1, 2].map((k) => rim.c[k] + r.u[k] * rim.r), to = grab.map((x, k) => x + r.u[k] * mm);
  const [x0, y0] = await toPage(grab), [x1, y1] = await toPage(to);
  await page.mouse.move(x0, y0); await page.waitForTimeout(250);
  const cursor = await pc(() => window.partcraft.view.canvas.style.cursor);
  await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 8 }); await page.mouse.move(x1, y1, { steps: 8 }); await page.mouse.up();
  await settle(); await page.waitForTimeout(300); await settle();
  return cursor;
};
const download = async (act) => { const [dl] = await Promise.all([page.waitForEvent('download'), act()]); return fs.readFileSync(await dl.path()); };
const meshVolume = (bytes, name) => pc(async ({ b, name }) => {
  const MI = await import('/assets/apps/partcraft/dev/meshimport.js');
  const m = await MI.readMeshFile(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)), name), P = m.positions, I = m.indices;
  let v = 0;
  for (let i = 0; i < I.length; i += 3) { const [a, c, d] = [0, 1, 2].map((k) => [P[I[i + k] * 3], P[I[i + k] * 3 + 1], P[I[i + k] * 3 + 2]]); v += (a[0] * (c[1] * d[2] - c[2] * d[1]) - a[1] * (c[0] * d[2] - c[2] * d[0]) + a[2] * (c[0] * d[1] - c[1] * d[0])) / 6; }
  return v * (MI.UNITS[m.unit] || 1) ** 3;
}, { b: bytes.toString('base64'), name });

try {
  console.log('\n== MW.811 resize hole or boss');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Resize hole or boss'), 'Features > More lists Resize hole or boss');
  await page.click('.pc-tools [data-features-menu] summary');

  // 1. the STEP plate
  await openStep('plate.step');
  let s = await state1();
  const v0 = s.vol;
  const walls = s.faces.filter((f) => f.type === 'cylinder' && near(f.r, 4, 1e-6));
  ok(!s.bad.length && near(v0, 57989.4, 25) && walls.length === 4, `the STEP plate with four holes of 8: ${v0.toFixed(2)} mm³`);
  let wall = null;
  for (const w of walls) if (await pixelOn(w.name)) { wall = w; break; }
  ok(!!wall && await clickFace(wall.name), 'a real click on a hole wall: ' + wall?.name);
  await menu('resizehole');
  const R = await lastId();
  let f = await feat(R);
  ok(f?.type === 'resizehole' && f.faces[0]?.name === wall.name && f.diameter === 8, 'the step takes the wall and starts at diameter 8: ' + JSON.stringify(f));
  await setField(R + '.diameter', 10);
  s = await state1();
  const hand = v0 - 9 * Math.PI * 10;
  ok(!s.bad.length && s.closed && near(s.vol, hand, 1.5), `diameter 10: volume ${s.vol.toFixed(3)}, by hand ${hand.toFixed(3)}`);
  const props = (await page.textContent('[data-props]')).replace(/\s+/g, ' ');
  ok(/Diameter/.test(props) && /Move along X/.test(props) && /Move along Z/.test(props) && /8 mm before, 10 mm after/.test(props), 'Properties: Diameter, Move along X and Z, and the read-out');
  await shot('mw811-1-diameter');
  await page.keyboard.press('m'); await page.waitForTimeout(300);
  await clickFace(wall.name);
  const measured = ((await page.textContent('[data-measure]').catch(() => '')) || '').replace(/\s+/g, ' ');
  ok(/[Dd]iameter ?10(\.0+)? ?mm|⌀ ?10(\.0+)?\b/.test(measured), 'Measure reads diameter 10: ' + measured.slice(0, 160));
  await shot('mw811-2-measure');
  await page.click('[data-measure-close]'); await page.waitForTimeout(200);
  await page.click(`.pc-tree [data-id="${R}"]`); await settle();

  // 2. move by typing and by dragging
  const axis0 = (await state1()).faces.find((x) => x.name === wall.name).axis.o;
  await setField(R + '.moveU', 5);
  s = await state1();
  let a = s.faces.find((x) => x.name === wall.name).axis.o;
  ok(!s.bad.length && s.closed && near(a[0] - axis0[0], 5, 1e-6) && near(s.vol, hand, 1.5), `typed 5: the axis went ${(a[0] - axis0[0]).toFixed(4)} along X, volume ${s.vol.toFixed(2)}`);
  await setField(R + '.moveU', 0);
  const cursor = await dragRim(R, 5);
  f = await feat(R); s = await state1();
  a = s.faces.find((x) => x.name === wall.name).axis.o;
  ok(cursor === 'move' && near(f.moveU, 5, 0.11) && near(f.moveV, 0, 0.11) && near(a[0] - axis0[0], f.moveU, 1e-6) && !s.bad.length, `dragged the rim: cursor ${cursor}, moveU ${f.moveU}, moveV ${f.moveV}`);
  ok((await pc(() => window.partcraft.sel?.id)) === R, 'the step stays selected after the drag');
  await shot('mw811-3-dragged');
  await undo(); ok((await feat(R)).moveU === 0, 'Ctrl+Z: one step back to 0');
  await redo(); ok(near((await feat(R)).moveU, 5, 0.11), 'Ctrl+Y: moved again');
  const before = await feat(R);
  await dragRim(R, -200);
  f = await feat(R);
  ok(f.moveU === before.moveU && /put back/.test(await status()) && !(await state1()).bad.length, 'a drag off the plate is put back and says why: ' + (await status()));

  // 4. edit, suppress, undo, save, reopen, export
  const volMoved = (await state1()).vol;
  await setField(R + '.diameter', 12); s = await state1();
  ok(!s.bad.length && near(s.vol, v0 - 20 * Math.PI * 10, 2.5), 'edit to 12: ' + s.vol.toFixed(2));
  await undo(); ok(near((await state1()).vol, volMoved, 1e-6), 'undo: 10 again');
  await pc((id) => { window.partcraft.host.commit('Suppress', () => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; }); }, R); await settle();
  ok(near((await state1()).vol, v0, 1e-6), 'suppressed: the plate as read');
  await undo(); ok(near((await state1()).vol, volMoved, 1e-6), 'undo: the step is back');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  await newPart();
  await pc((t) => window.partcraft.openText(t, 'rh.partcraft.json'), saved); await settle();
  s = await state1(); ok(file.version === 112 && !s.bad.length && near(s.vol, volMoved, 1e-6), `saved as file version ${file.version} and reopened: ${s.vol.toFixed(2)}`);
  for (const [cmd, name] of [['export-stl', 'p.stl'], ['export-3mf', 'p.3mf']]) {
    const bytes = await download(async () => { await page.click('[data-export-menu] summary'); await page.click(`[data-cmd="${cmd}"]`); });
    const v = await meshVolume(bytes, name);
    ok(near(v, volMoved, 1), `${name.slice(2).toUpperCase()} export holds the change: ${v.toFixed(2)} (${volMoved.toFixed(2)})`);
  }

  // the STEP boss
  await openStep('boss.step');
  s = await state1();
  const vb = s.vol, bw = s.faces.find((x) => x.type === 'cylinder' && near(x.r, 12, 1e-6));
  ok(!!bw && await clickFace(bw.name), 'the STEP boss (diameter 24): a click on its wall');
  await menu('resizehole');
  const Rb = await lastId();
  await setField(Rb + '.moveU', 5); s = await state1();
  ok(!s.bad.length && s.closed && near(s.vol, vb, 1) && (await info(Rb))?.kind === 'boss', 'typed 5: the boss moved, same volume ' + s.vol.toFixed(2));
  await setField(Rb + '.moveU', 0);
  await dragRim(Rb, 5);
  f = await feat(Rb);
  ok(near(f.moveU, 5, 0.11) && !(await state1()).bad.length, `dragged the boss rim: moveU ${f.moveU}, moveV ${f.moveV}`);
  await setField(Rb + '.diameter', 30); s = await state1();
  ok(!s.bad.length && near(s.vol, vb + 81 * Math.PI * 25, vb * 0.001), 'boss diameter 30: ' + s.vol.toFixed(2));
  await shot('mw811-4-boss');
  await setField(Rb + '.moveU', 40); s = await state1();
  ok(s.bad.some((x) => /too near the edge/.test(x)) && near(s.vol, vb, 1e-6), 'too near the edge refused in words: ' + s.bad.join());
  await shot('mw811-5-edge');

  // blind hole
  await newPart();
  const ids = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'); let b, c;
    window.partcraft.host.commit('Blind', () => { b = P.addFeature(window.partcraft.part, 'shape', { kind: 'box', length: 40, width: 30, height: 20 }).id; c = P.addFeature(window.partcraft.part, 'shape', { kind: 'cylinder', diameter: 8, height: 12, op: 'cut', plane: { kind: 'face', feature: b, face: 'end' } }).id; });
    return { b, c };
  });
  await settle(); await iso();
  s = await state1();
  const vbl = s.vol;
  ok(await clickFace(ids.c + '.side'), 'a click on the blind hole\'s wall');
  await menu('resizehole');
  const Rc = await lastId();
  await setField(Rc + '.moveU', 5); s = await state1();
  const floor = s.faces.find((x) => x.name === ids.c + '.end');
  ok(!s.bad.length && s.closed && near(floor.at[1], 8, 1e-5) && near(floor.at[0], 5, 1e-3) && near(s.vol, vbl, 0.01), `blind hole moved 5: floor still 12 deep (y ${floor.at[1].toFixed(4)}, x ${floor.at[0].toFixed(4)})`);
  await dragRim(Rc, -5); s = await state1();
  ok(near((await feat(Rc)).moveU, 0, 0.11) && near(s.faces.find((x) => x.name === ids.c + '.end').at[1], 8, 1e-5), 'dragged back by 5: ' + (await feat(Rc)).moveU);
  await shot('mw811-6-blind');

  // 3. refusals: filleted, countersunk, partial
  const made = async (kind, props) => {
    await newPart();
    return pc(async ({ kind, props }) => {
      const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'); let b;
      window.partcraft.host.commit('Hole', () => {
        const part = window.partcraft.part; b = P.addFeature(part, 'shape', { kind: 'box', length: 40, width: 30, height: 20 }).id;
        const sk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: b, face: 'end' } }); S.addPoint(sk.sketch, 0, 0);
        P.addFeature(part, 'hole', { sketch: sk.id, kind, ...props });
      });
      return b;
    }, { kind, props });
  };
  const refuse = async (re, label) => {
    await settle(); await iso();
    const w = (await state1()).faces.find((x) => x.type === 'cylinder');
    const clicked = w && await clickFace(w.name);
    if (!clicked) await pc(() => { window.partcraft.pick = null; });
    await menu('resizehole');
    const id = await lastId();
    if (!(await feat(id)).faces.length) await pc(({ id, n }) => { window.partcraft.host.commit('x', () => { window.partcraft.part.features.find((x) => x.id === id).faces = [{ name: n }]; }); }, { id, n: w.name });
    await page.keyboard.press('Escape'); await settle();
    await page.click(`.pc-tree [data-id="${id}"]`); await settle();
    await setField(id + '.diameter', 10);
    const bad = (await state1()).bad;
    ok(bad.some((x) => re.test(x)), `${label} refused in words${clicked ? '' : ' (face set in the file: no pixel found)'}: ${bad.join(' | ')}`);
    await shot('mw811-7-' + label.split(' ')[0]);
  };
  await made('csink', { d: 6, csinkD: 12, csinkAngle: 90, through: true });
  await refuse(/countersunk/, 'countersunk rim');
  await made('simple', { d: 8, through: true });
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), B = await import('/assets/apps/partcraft/dev/brep.js');
    const e = window.partcraft.regen.edges.find((x) => x.type === 'circle' && Math.abs(x.circ.c[1] - 20) < 1e-6);
    window.partcraft.host.commit('Fillet', () => { P.addFeature(window.partcraft.part, 'fillet', { edges: [B.edgeRef(e)], radius: 1 }); });
  });
  await refuse(/filleted/, 'filleted rim');
  await openStep('rounded.step');
  await refuse(/all the way round/, 'partial cylinder');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
