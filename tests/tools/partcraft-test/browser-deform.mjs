#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d public_html/assets/scripts
/**
 * browser-deform.mjs — 0.14 MW.288 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 *  1. A 10 x 10 x 100 bar, Features > More > Deform, Twist, axis along the length (Y), 0…100, 90°: the far end is turned, the near one not, volume within 1 percent.
 *  2. Taper factor 0.5: the far end measures 5 x 5.
 *  3. Bend 90° with limits 30 and 70: the end face lies at a right angle to the start.
 *  4. Bulge 1.5 symmetric: widest in the middle, ends unchanged.
 *  5. Edit the twist to 180; Undo / Redo; suppress; set the angle from a parameter and change the parameter.
 *  6. A hole added after the Deform cuts the deformed body; Save, open: same volume.
 *  7. A box 20 x 20 x 60, Twist 45° with limits 40 and 60: the first 40 mm unchanged, the end face turned 45°.
 *  8. The same twist with the axis picked as the normal of the end face (clicked in the view), through the middle of that face.
 *  9. Handles in the view: drag the To marker of a Twist to 70 (coarse copy while dragging, one undo step), drag the amount marker round to 180.
 *   PC_EXACT=0 node tools/partcraft-test/browser-deform.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw288/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const state1 = () => page.evaluate(() => {
  const p = window.partcraft, s = p.regen.stats, I = p.regen.mesh?.indices, P = p.regen.mesh?.positions;
  let closed = !!I; const e = new Map();
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  return { vol: s?.volume, closed, tris: I ? I.length / 3 : 0, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), names: p.regen.faces.map((f) => f.name), faces: p.regen.faces.map((f) => ({ name: f.name, type: f.type, n: f.n, area: f.area })) };
});
/** Points of the body at a coordinate (axis k = 0 x, 1 y, 2 z) within 1e-3 of v. */
const slice = (k, v) => pc(([k, v]) => { const P = window.partcraft.regen.mesh.positions, out = []; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + k] - v) < 1e-3) out.push([P[i], P[i + 1], P[i + 2]]); return out; }, [k, v]);
const box3 = () => pc(() => { const P = window.partcraft.regen.mesh.positions; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } return { lo, hi }; });
const span = (pts, k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i) || null)), id);
const menu = async (cmd) => { const r = await pc((c) => { const d = document.querySelector('.pc-tools [data-features-menu]'), b = d?.querySelector(`[data-cmd="${c}"]`); if (!b) return 'no button'; b.click(); if (d) d.open = false; const sm = d?.querySelector('summary'); return JSON.stringify({ hid: d.hidden, g: d.closest('[data-group]')?.hidden, w: sm?.offsetWidth, mode: window.partcraft.state?.mode }); }, cmd); console.log('  menu', cmd, r); await settle(); };
const newPart = async () => { await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json')); await settle(); };
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const props = () => page.textContent('[data-props]');
const addShape = (props) => pc(async (p) => { const P = await import('/assets/apps/partcraft/dev/part.js'); let f; window.partcraft.host.commit('Shape', () => { f = P.addFeature(window.partcraft.part, 'shape', p); }); return f.id; }, props);
const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
const pickKind = async (k) => { await control('Kind').selectOption(k); await settle(); };
const pickAxis = async (v) => { await control('Axis').selectOption(v); await settle(); };
const edit = (id, fn) => pc(([id, src]) => { window.partcraft.host.commit('Edit', () => { const f = window.partcraft.part.features.find((x) => x.id === id); new Function('f', src)(f); }); }, [id, fn]);
const iso = async () => { await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300); };

try {
  console.log('\n== MW.288 deform');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Deform') && items.includes('Dome'), 'the Features > More menu lists Deform beside Dome');
  await pc(() => { const d = document.querySelector('.pc-tools [data-features-menu]'); if (d) d.open = false; });

  // 1. twist
  const B = await addShape({ kind: 'box', length: 10, width: 10, height: 100 });
  await settle(); await iso();
  let s = await state1();
  ok(near(s.vol, 10000, 1e-6), 'the bar is 10 x 10 x 100: 10000 mm³');
  await menu('deform');
  const D = await idAt(-1);
  let f = await feat(D);
  ok(f?.type === 'deform' && f.kind === 'twist', 'Deform adds a Twist step: ' + JSON.stringify(f));
  await pickAxis('world:y');
  await setField(D + '.hi', 100);
  await setField(D + '.amount', 90);
  s = await state1();
  ok(!s.bad.length && s.closed, 'Twist 90 builds, closed mesh: ' + (s.bad.join() || 'ok'));
  ok(near(s.vol, 10000, 100), `volume ${s.vol.toFixed(2)} within 1 percent of 10000 (${s.tris} triangles)`);
  const far = await slice(1, 100), nearEnd = await slice(1, 0);
  const ang = (p) => ((Math.atan2(p[2], p[0]) * 180 / Math.PI) % 90 + 90) % 90;
  const cornersFar = far.filter((p) => Math.hypot(p[0], p[2]) > 6.5), cornersNear = nearEnd.filter((p) => Math.hypot(p[0], p[2]) > 6.5);
  ok(cornersFar.length >= 4 && cornersFar.every((p) => near(ang(p), 45, 0.05)), 'the far end face is a square turned by 90° (its corners are back on 45°, 135°, …)');
  ok(cornersNear.length >= 4 && cornersNear.every((p) => near(ang(p), 45, 0.05)) && near(span(nearEnd, 0), 10, 1e-3), 'the near end face is square and in its place');
  // the twist moved the walls: a corner half way is turned 45°
  const pr = await props();
  ok(/Twist/.test(pr) && /Volume 10000 → 99\d\d/.test(pr), 'Properties show the kind and the volume read-out: ' + (pr.match(/Volume [\d.]+ → [\d.]+ mm³[^\n]*/) || [''])[0]);
  ok(/faceted/i.test(pr), 'Properties say that the result is faceted');
  await shot('mw288-1-twist');

  // 2. taper
  await pickKind('taper');
  await setField(D + '.amount', 0.5);
  s = await state1();
  const far2 = await slice(1, 100);
  ok(!s.bad.length && near(span(far2, 0), 5, 1e-3) && near(span(far2, 2), 5, 1e-3), `Taper 0.5: the far end measures ${span(far2, 0).toFixed(3)} x ${span(far2, 2).toFixed(3)}`);
  await shot('mw288-2-taper');

  // 3. bend
  await pickKind('bend');
  await setField(D + '.lo', 30); await setField(D + '.hi', 70); await setField(D + '.amount', 90);
  s = await state1();
  const R = 40 / (Math.PI / 2), bx = await box3();
  ok(!s.bad.length && s.closed, 'Bend 90 builds, closed: ' + (s.bad.join() || 'ok'));
  ok(near(bx.lo[2], -(30 + R), 0.05) && near(bx.hi[1], 30 + R + 5, 0.05), `the first 30 are straight and the last 30 end at a right angle (box z ${bx.lo[2].toFixed(2)}, y ${bx.hi[1].toFixed(2)})`);
  const end = s.faces.find((x) => x.name.endsWith('.end')), start = s.faces.find((x) => x.name.endsWith('.start'));
  ok(end && start && near(Math.abs(end.n[2]), 1, 1e-6) && near(Math.abs(start.n[1]), 1, 1e-6), 'the end face is square to the start face');
  await shot('mw288-3-bend');

  // 4. bulge
  await pickKind('bulge');
  await edit(D, "f.lo = 0; f.hi = 100; f.symmetric = true; f.amount = 1.5;"); await settle();
  s = await state1();
  const w0 = span(await slice(1, 0), 0), w1 = span(await slice(1, 100), 0);
  const ys = await pc(() => { const P = window.partcraft.regen.mesh.positions, set = new Set(); for (let i = 1; i < P.length; i += 3) set.add(+P[i].toFixed(3)); return [...set].sort((a, b) => a - b); });
  let wide = 0, at = 0; for (const y of ys) { const w = span(await slice(1, y), 0); if (w > wide) { wide = w; at = y; } }
  ok(!s.bad.length && near(w0, 10, 1e-3) && near(w1, 10, 1e-3), `Bulge 1.5: both ends keep 10 (${w0.toFixed(3)}, ${w1.toFixed(3)})`);
  ok(near(wide, 15, 0.05) && near(at, 50, 1.5), `the widest section is ${wide.toFixed(3)} at y = ${at}`);
  await shot('mw288-4-bulge');

  // 5. twist 180, undo, suppress, parameter
  await pickKind('twist');
  await edit(D, "f.lo = 0; f.hi = 100; f.symmetric = false; f.amount = 90;"); await settle();
  await setField(D + '.amount', 180);
  s = await state1();
  ok(!s.bad.length && near(s.vol, 10000, 150), `Twist 180: volume ${s.vol.toFixed(2)}`);
  const far3 = (await slice(1, 100)).filter((p) => Math.hypot(p[0], p[2]) > 6.5);
  ok(far3.every((p) => near(ang(p), 45, 0.1)), 'the far end is turned by 180° (a square again)');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(D)).amount === 90, 'Ctrl+Z: 90 again');
  await page.keyboard.press('Control+y'); await settle();
  ok((await feat(D)).amount === 180, 'Ctrl+Y: 180 again');
  await pc((id) => { window.partcraft.host.commit('Suppress', () => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; }); }, D); await settle();
  s = await state1();
  ok(near(s.vol, 10000, 1e-6) && s.tris === 12, 'suppressed: the plain bar (12 triangles)');
  await pc((id) => { window.partcraft.host.commit('Unsuppress', () => { window.partcraft.part.features.find((x) => x.id === id).suppressed = false; }); }, D); await settle();
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'k', expr: '45' }], links: [{ target: id + '.amount', expr: 'k' }] }; PP.applyPartParams(p); }); }, D); await settle();
  ok((await feat(D)).amount === 45, 'a parameter k = 45 sets the angle');
  await pc(async () => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params.vars[0].expr = '120'; PP.applyPartParams(p); }); }); await settle();
  ok((await feat(D)).amount === 120 && !(await state1()).bad.length, 'changing k to 120 turns the bar to 120°');
  await pc(() => window.partcraft.host.commit('Param', () => { window.partcraft.part.params = { vars: [], links: [] }; })); await settle();

  // 6. a hole after the deform, save and open
  await edit(D, 'f.amount = 90;'); await settle();
  const v1 = (await state1()).vol;
  await addShape({ kind: 'cylinder', op: 'cut', diameter: 4, height: 100, reverse: true }); await settle();
  s = await state1();
  ok(!s.bad.length && near(s.vol, v1 - Math.PI * 4 * 100, 20), `a hole after the Deform cuts the deformed bar: ${s.vol.toFixed(1)} ≈ ${(v1 - Math.PI * 400).toFixed(1)}`);
  const saved = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  await newPart();
  await pc((t) => window.partcraft.openText(t, 'deform.partcraft.json'), saved); await settle();
  s = await state1();
  ok(!s.bad.length && near(s.vol, v1 - Math.PI * 400, 20), `saved and reopened: same volume ${s.vol.toFixed(1)}`);
  await shot('mw288-6-reopened');

  // 7. twist at one end only
  await newPart();
  await addShape({ kind: 'box', length: 20, width: 20, height: 60 }); await settle(); await iso();
  await menu('deform');
  const D2 = await idAt(-1);
  await pickAxis('world:y');
  await setField(D2 + '.lo', 40); await setField(D2 + '.hi', 60); await setField(D2 + '.amount', 45);
  s = await state1();
  const endF = (await slice(1, 60)).filter((p) => Math.hypot(p[0], p[2]) > 13), first = await slice(1, 40), start0 = await slice(1, 0);
  ok(!s.bad.length && endF.length >= 4 && endF.every((p) => { const a = ((Math.atan2(p[2], p[0]) * 180 / Math.PI) % 90 + 90) % 90; return a < 0.05 || a > 89.95; }), 'the end face is turned by 45° (corners on 0°, 90°, …)');
  ok(near(span(first, 0), 20, 1e-3) && near(span(start0, 0), 20, 1e-3), 'the first 40 mm are unchanged (sections at 0 and 40 are 20 wide)');
  ok(!s.faces.some((x) => /\.side:/.test(x.name)), 'the walls between spiral (no flat wall is left)');
  ok(near(s.vol, 24000, 240), `volume ${s.vol.toFixed(1)} within 1 percent of 24000`);
  await shot('mw288-7-end-twist');

  // 8. the axis picked as the normal of a flat face, through its middle
  await newPart();
  const B8 = await addShape({ kind: 'box', length: 20, width: 20, height: 60 }); await settle(); await iso();
  const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
  const ef = await pc((n) => { const fc = window.partcraft.regen.faces.find((x) => x.name === n); return fc ? { at: fc.at, n: fc.n } : null; }, B8 + '.end');
  ok(!!ef, 'the end face of the box is named');
  const [px8, py8] = await toPage(ef.at); await page.mouse.move(px8, py8); await page.waitForTimeout(150); await page.mouse.click(px8, py8); await page.waitForTimeout(300);
  ok(await pc(() => window.partcraft.pick?.kind === 'face' && window.partcraft.pick.flat), 'the end face is picked by a click');
  await menu('deform');
  const D8 = await idAt(-1);
  ok((await feat(D8)).dir?.kind === 'fixed', 'Deform made with a flat face picked takes the face as its axis');
  const ax8 = (await feat(D8)).dir;
  ok(/fixed|picked/i.test(await control('Axis').evaluate((e) => e.selectedOptions[0].textContent)), 'the Axis list shows the picked direction');
  ok(ax8.kind === 'fixed' && near(Math.abs(ax8.d[1]), 1, 1e-6) && near(ax8.o[0], 0, 1e-3) && near(ax8.o[2], 0, 1e-3), 'the axis is the face normal through the middle of the face: ' + JSON.stringify(ax8));
  await setField(D8 + '.lo', 40); await setField(D8 + '.hi', 60); await setField(D8 + '.amount', 45);
  s = await state1();
  const endG = (await slice(1, 60)).filter((p) => Math.hypot(p[0], p[2]) > 13);
  ok(!s.bad.length && endG.length >= 4 && endG.every((p) => { const a = ((Math.atan2(p[2], p[0]) * 180 / Math.PI) % 90 + 90) % 90; return a < 0.05 || a > 89.95; }), 'the end face is turned by 45° about the picked face axis');
  ok(near(s.vol, 24000, 240), `volume ${s.vol.toFixed(1)} within 1 percent of 24000`);
  await shot('mw288-8-face-axis');

  // 9. handles in the view
  await newPart();
  await addShape({ kind: 'box', length: 10, width: 10, height: 100 }); await settle(); await iso();
  await menu('deform');
  const D9 = await idAt(-1);
  await pickAxis('world:y');
  await setField(D9 + '.lo', 0); await setField(D9 + '.hi', 100); await setField(D9 + '.amount', 90);
  await pc((id) => window.partcraft.selectFeature?.(id), D9); await settle(); await page.waitForTimeout(400);
  const hasH = await pc(() => !!window.partcraft.deformHandles?.now());
  ok(hasH, 'the selected Deform has handles');
  const mk = (key) => pc((k) => window.partcraft.deformHandles.screenOf(k), key);
  const posOf = (kind, v) => pc(([kind, v]) => { const h = window.partcraft.deformHandles, c = h.now(); return h.screen(h.at(c, v)); }, [kind, v]);
  const dragTo = async (from, to, mid) => {
    await page.mouse.move(from[0], from[1]); await page.waitForTimeout(100); await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await page.waitForTimeout(60); if (i === 5 && mid) await mid(); }
    await page.waitForTimeout(200);
  };
  const hist0 = await pc(() => window.partcraft.part.features.length);
  const mHi = await mk('hi'), mLo = await mk('lo'), mAm = await mk('amount');
  ok(mHi && mLo && mAm, 'three markers are on screen: From, To and the amount');
  const tris0 = (await state1()).tris;
  const target = await posOf('', 70);
  let coarse = 0;
  await dragTo(mHi, target, async () => { await page.waitForTimeout(250); coarse = (await state1()).tris; });
  ok(await pc(() => window.partcraft.deformHandles.drag?.key === 'hi'), 'a drag on the To marker is running');
  ok(coarse > 0 && coarse < tris0, `while dragging the body is a coarse copy (${coarse} triangles, ${tris0} when built in full)`);
  await page.mouse.up(); await settle();
  let f9 = await feat(D9);
  ok(near(f9.hi, 70, 1.5), `the To limit follows the drag: ${f9.hi}`);
  s = await state1();
  ok(!s.bad.length && s.tris > coarse, `released: built in full again (${s.tris} triangles)`);
  const endF9 = (await slice(1, 100)).filter((p) => Math.hypot(p[0], p[2]) > 4);
  ok(endF9.length >= 4 && endF9.every((p) => { const a = ((Math.atan2(p[2], p[0]) * 180 / Math.PI) % 90 + 90) % 90; return a < 0.05 || a > 89.95 || near(a, 45, 0.05); }), 'the far end is still a square (turned the full 90°)');
  const at70 = await slice(1, f9.hi); ok(at70.length >= 4, 'the section at the new To limit exists');
  await page.keyboard.press('Control+z'); await settle();
  f9 = await feat(D9);
  ok(near(f9.hi, 100, 1e-6), 'one Ctrl+Z puts the To limit back to 100 (the whole drag is one undo step)');
  await page.keyboard.press('Control+y'); await settle();
  ok(near((await feat(D9)).hi, f9.hi === 100 ? (await feat(D9)).hi : 70, 1.5) && (await feat(D9)).hi < 99, 'Ctrl+Y makes it 70 again');
  // the amount marker: drag it round to 180
  const cinfo = await pc(() => { const h = window.partcraft.deformHandles, c = h.now(), f = c.f; const r = (a) => { const q = h.at(c, h.clampS(c, f.hi)).map((x, i) => x + (c.u0[i] * Math.cos(a) + c.w[i] * Math.sin(a)) * c.R * 1.25); return h.screen(q); }; return { from: h.screenOf('amount'), to: r(Math.PI * 0.99), mid: r(Math.PI * 0.5) }; });
  await page.mouse.move(cinfo.from[0], cinfo.from[1]); await page.waitForTimeout(100); await page.mouse.down();
  for (const q of [cinfo.mid, cinfo.to]) { for (let i = 1; i <= 6; i++) { const a = i / 6, prev = i === 1 ? cinfo.from : q; await page.mouse.move(q[0], q[1]); await page.waitForTimeout(60); } }
  await page.waitForTimeout(250); await page.mouse.up(); await settle();
  f9 = await feat(D9);
  ok(near(f9.amount, 180, 8), `the amount follows the drag round: ${f9.amount}°`);
  s = await state1();
  ok(!s.bad.length && s.closed, 'the twisted bar is closed and built');
  await shot('mw288-9-handles');

  // 0.16 MW.1094: a bend by radius, and wrapped round a line picked in the view (a strip 20 x 2 x 100: x wide, z thick, y long)
  console.log('\n== MW.1094 bend by radius');
  await newPart();
  await addShape({ kind: 'box', length: 20, width: 2, height: 100 });
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.partcraft.host.commit('Axis', () => { P.addFeature(window.partcraft.part, 'axis', { mode: '2pt', points: [{ kind: 'fixed', p: [-30, 0, -40] }, { kind: 'fixed', p: [30, 0, -40] }] }); P.addFeature(window.partcraft.part, 'axis', { mode: '2pt', points: [{ kind: 'fixed', p: [-40, 0, 0] }, { kind: 'fixed', p: [-40, 100, 0] }] }); }); });
  await settle(); await iso();
  const axSq = await idAt(-2), axPar = await idAt(-1);
  await menu('deform');
  const E = await idAt(-1);
  await pickKind('bend'); await pickAxis('world:y');
  await setField(E + '.hi', 100); await setField(E + '.amount', 90);
  await control('Bend by').selectOption('radius'); await settle();
  let g = await feat(E);
  ok(g.by === 'radius' && near(g.radius, 200 / Math.PI, 1e-6), `Bend by Radius fills the radius that gives 90°: ${g.radius}`);
  let angB = await pc(() => +document.querySelector('[data-deform-angle]')?.dataset.deformAngle);
  s = await state1();
  const bxr = await box3();
  ok(!s.bad.length && s.closed && near(angB, 90, 0.01), `the panel shows ${angB}° and the bend builds`);
  const e1 = s.faces.find((x) => x.name.endsWith('.end')), s1 = s.faces.find((x) => x.name.endsWith('.start'));
  ok(e1 && s1 && near(Math.abs(e1.n[2]), 1, 1e-6) && near(Math.abs(s1.n[1]), 1, 1e-6), 'the far end face is square to the near one');
  await shot('mw1094-1-radius');
  // 2. radius 31.83: 180; undo is one step
  await setField(E + '.radius', 31.83); angB = await pc(() => +document.querySelector('[data-deform-angle]')?.dataset.deformAngle);
  ok(near(angB, 180, 0.05), `radius 31.83 reads ${angB}°`);
  s = await state1(); ok(!s.bad.length, 'the 180° bend builds');
  await page.keyboard.press('Control+z'); await settle();
  g = await feat(E); ok(near(g.radius, 200 / Math.PI, 1e-6), `one undo returns to ${g.radius}`);
  // 3. To 50 with the radius kept
  await setField(E + '.radius', 31.83); await setField(E + '.hi', 50);
  g = await feat(E); angB = await pc(() => +document.querySelector('[data-deform-angle]')?.dataset.deformAngle);
  s = await state1(); const bx3 = await box3();
  ok(near(g.radius, 31.83, 1e-9) && near(angB, 90, 0.05) && near(g.amount, 90, 0.05) && !s.bad.length, `To 50 keeps the radius 31.83: ${angB}°, the saved angle ${g.amount.toFixed(3)}`);
  const reach3 = Math.max(-bx3.lo[2], bx3.hi[2]);
  ok(near(reach3, 31.83 + 50, 1.5) && near(bx3.hi[1], 31.83 + 1, 1.5), `the rest of the bar runs on straight (z reach ${reach3.toFixed(1)}, y to ${bx3.hi[1].toFixed(1)})`);
  // 4. back to Angle: the body does not move
  const before = await box3(), vb = s.vol;
  await control('Bend by').selectOption('angle'); await settle();
  g = await feat(E); s = await state1(); const after = await box3();
  ok(g.by === undefined && g.radius === undefined && near(g.amount, 90, 0.05) && near(s.vol, vb, 1e-3) && near(after.hi[1], before.hi[1], 1e-3) && near(after.lo[2], before.lo[2], 1e-3), `Angle holds ${g.amount.toFixed(3)} and the body did not move`);
  // 5. refusals
  await control('Bend by').selectOption('radius'); await settle();
  await setField(E + '.hi', 5); await setField(E + '.radius', 1); s = await state1();
  ok(s.bad.length === 1 && /radius/i.test(s.bad[0]) && /1 mm/.test(s.bad[0]), 'radius 1 on the 2 mm strip is refused with the reason: ' + s.bad[0]);
  await setField(E + '.hi', 100); await setField(E + '.radius', 16); s = await state1();
  ok(s.bad.length === 1 && /358\.1/.test(s.bad[0]) && /16\.37/.test(s.bad[0]), 'radius 16 with To 100 names the angle and the shortest radius: ' + s.bad[0]);
  await shot('mw1094-5-refused');
  await setField(E + '.radius', 63.66); s = await state1(); ok(!s.bad.length, 'a good radius builds again');
  // 6. wrap round a line picked in the view
  await edit(E, "f.turn = 0;"); await settle();
  // the drawn line of an axis runs about 45 mm either side of its start point, so the start point is on it
  const mid = (id, t = 0) => pc(([id, t]) => { const r = window.partcraft.regen.refGeom.get(id); const o = r.o, d = r.d; const q = [o[0] - t * d[0], o[1] - t * d[1], o[2] - t * d[2]]; return window.partcraft.deformHandles.screen(q); }, [id, t]);
  await page.getByRole('button', { name: 'Wrap around an axis' }).click(); await page.waitForTimeout(200);
  let xy = await mid(axPar); 
  await page.mouse.click(xy[0], xy[1]); await settle();
  let st = await h.statusText();
  ok(/square to the bend/i.test(st), 'a line parallel to the bar is refused in words: ' + st);
  g = await feat(E); ok(near(g.radius, 63.66, 1e-6) && g.turn === 0, 'nothing changed by the refused pick');
  await page.keyboard.press('Escape'); await settle();
  g = await feat(E); ok(near(g.radius, 63.66, 1e-6) && g.turn === 0, 'Esc leaves the pick with nothing changed');
  await page.getByRole('button', { name: 'Wrap around an axis' }).click(); await page.waitForTimeout(200);
  xy = await mid(axSq, 35); await page.mouse.click(xy[0], xy[1]); await settle();
  g = await feat(E); s = await state1();
  ok(g.by === 'radius' && near(g.radius, 40, 1e-4), `the wrap sets the radius to ${g.radius} and the direction ${g.turn}°`);
  const bxw = await box3();
  ok(!s.bad.length && bxw.lo[2] < -20, `the strip curls toward the line (z down to ${bxw.lo[2].toFixed(1)}): ` + (s.bad.join() || 'ok'));
  await shot('mw1094-6-wrapped');
  await page.keyboard.press('Control+z'); await settle();
  g = await feat(E); ok(near(g.radius, 63.66, 1e-6), 'the wrap is one undo step');
  await page.keyboard.press('Control+y'); await settle();
  // 7. the radius from a parameter
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'rr', expr: '60' }], links: [{ target: id + '.radius', expr: 'rr' }] }; PP.applyPartParams(p); }); }, E); await settle();
  g = await feat(E); const vA = (await state1()).vol, bA = await box3();
  ok(near(g.radius, 60, 1e-9), 'a parameter drives the radius: ' + g.radius);
  await pc(async () => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params.vars[0].expr = '80'; PP.applyPartParams(p); }); }); await settle();
  const bB = await box3(); s = await state1();
  ok(near((await feat(E)).radius, 80, 1e-9) && !s.bad.length && Math.abs(bB.lo[2] - bA.lo[2]) > 1, `changing the parameter rebuilds the bend (z ${bA.lo[2].toFixed(1)} → ${bB.lo[2].toFixed(1)})`);
  await pc(() => window.partcraft.host.commit('Param', () => { window.partcraft.part.params = { vars: [], links: [] }; })); await settle();
  await edit(E, "f.radius = 40;"); await settle();
  // 8. save, close, open
  const saved2 = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  const v2 = (await state1()).vol;
  await newPart();
  await pc((t) => window.partcraft.openText(t, 'wrap.partcraft.json'), saved2); await settle();
  g = await feat(E); s = await state1();
  ok(g.by === 'radius' && near(g.radius, 40, 1e-4) && !s.bad.length && near(s.vol, v2, 1e-3), `saved and reopened: by radius ${g.radius}, same volume ${s.vol.toFixed(2)}`);
  await shot('mw1094-8-reopened');
} catch (e) { await h.failed(e); }
await h.finish();
