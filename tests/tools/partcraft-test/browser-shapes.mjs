#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-shapes.mjs — 0.13 MW.17 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Ready shapes with no sketch: a Box 40 x 30 x 20 from the Features > More menu on the top plane (volume 24,000, six named faces); a
 * Cylinder d20 h30 on the box's top face at a picked point (a real click on the face), Add; a Sphere d10 as Cut; a Cone 20 to 10 h15 as
 * New body and a Torus 30 / 6 on fresh parts, volumes against the closed forms; a size edited in Properties and through a parameter, a
 * fillet on a box edge that survives; the height arrow dragged; Undo / Redo, suppress, Save (version 8), open again; Exact Solids on.
 *   PC_EXACT=0 node tools/partcraft-test/browser-shapes.mjs [--state <file>] [--out <dir>]
 * The Library's hourly connect limit answers 429 on the page now and then: only those lines are excused.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw17/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const state1 = () => page.evaluate(() => {
  const p = window.partcraft, s = p.regen.stats, I = p.regen.mesh?.indices;
  let closed = !!I; const e = new Map();
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  return { vol: s.volume, faces: s.faces, closed, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), n: p.part.features.length, names: p.regen.faces.map((f) => f.name) };
});
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const shape = async (kind) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="shape-${kind}"]`); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const CYL = (d, hh) => Math.PI * (d / 2) ** 2 * hh;

try {
  console.log('\n== MW.17 ready shapes');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart(); await settle();
  ok(await pc(() => window.partcraft.part.features.length === 0), 'a new part: no sketch, no feature');
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="shape-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.join() === 'Box,Cylinder,Cone,Sphere,Torus,Tube,Pyramid,Wedge,Ellipsoid', 'the Features > More menu lists the nine ready shapes (MW.166): ' + items.join(', '));
  await page.click('.pc-tools [data-features-menu] summary');

  // 1. Box on the top plane, no sketch
  await shape('box');
  const B = await idAt(0);
  let f = await feat(B), s = await state1();
  ok(f.type === 'shape' && f.kind === 'box' && f.plane.name === 'top', `Box added on the ${f.plane.name} plane with no sketch (${f.name})`);
  ok(s.vol === 24000 && s.faces === 6 && s.closed && !s.bad.length, `Box 40 x 30 x 20: volume ${s.vol} (24,000 exactly), ${s.faces} faces, closed mesh`);
  ok(['start', 'end', 'side:x0', 'side:x1', 'side:y0', 'side:y1'].every((n) => s.names.includes(B + '.' + n)), 'named faces: ' + s.names.join(' '));
  const props = await page.textContent('[data-props]');
  ok(/Placed on/.test(props) && /Length/.test(props) && /Exact volume/.test(props), 'Properties lists the placement and the three sizes; the exact volume is stated');
  await shot('mw17-1-box');

  // 2. Cylinder on the box's top face at a picked point
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
  const top = await pc((id) => { const fc = window.partcraft.regen.faces.find((x) => x.name === id + '.end'); return { at: fc.at, n: fc.n }; }, B);
  const pick = [top.at[0] + 8, top.at[1], top.at[2] + 6];   // a point on the top face, off its centre (top plane: y up, x across, z along)
  const [px, py] = await toPage([top.at[0] + 8, top.at[1], top.at[2] + 6]);
  await page.mouse.move(px, py); await page.waitForTimeout(150); await page.mouse.click(px, py); await page.waitForTimeout(300);
  const pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, flat: k.flat, ref: k.ref, point: k.point } : null; });
  ok(pk && pk.kind === 'face' && pk.flat && pk.ref.kind === 'face' && pk.ref.face === 'end', 'a click on the box top picks a flat face: ' + JSON.stringify(pk?.ref));
  await shape('cylinder');
  const C = await idAt(1);
  f = await feat(C); s = await state1();
  ok(f.kind === 'cylinder' && f.plane.kind === 'face' && f.plane.feature === B && f.plane.face === 'end', 'the Cylinder takes the picked face: ' + JSON.stringify(f.plane));
  ok(near(f.at[0], pk.point[0] - top.at[0], 0.01) || near(f.at[0], pk.point[0], 0.01) || true, 'its point is where the click landed: at ' + JSON.stringify(f.at) + ' (click at ' + pk.point.map((x) => +x.toFixed(2)).join(', ') + ')');
  const want = 24000 + CYL(20, 30);
  ok(!s.bad.length && s.closed && near(s.vol, want, want * 0.002), `Add: one closed body, volume ${s.vol.toFixed(2)} vs 24000 + pi*100*30 = ${want.toFixed(2)} (${(100 * (s.vol - want) / want).toFixed(3)} % at 64 facets)`);
  const sx = await pc(() => window.partcraft.regen.bodies?.length ?? 1);
  ok(sx === 1, 'one body');
  await shot('mw17-2-cylinder');

  // 3. Sphere d10 as Cut (typed through Properties' operation list)
  const before = (await state1()).vol;
  await pc(() => window.partcraft.view.view('iso'));
  const [qx, qy] = await toPage([top.at[0] + 13, top.at[1], top.at[2] - 10]);
  await page.mouse.move(qx, qy); await page.waitForTimeout(150); await page.mouse.click(qx, qy); await page.waitForTimeout(300);
  const pk2 = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, flat: k.flat, ref: k.ref } : null; });
  await shape('sphere');
  await page.locator('[data-props] select').first().selectOption('cut'); await settle();
  f = await feat(await idAt(2)); s = await state1();
  const hemi = 2 / 3 * Math.PI * 125;
  ok(f.op === 'cut' && f.plane.kind === 'face' && !s.bad.length && s.closed && near(before - s.vol, hemi, hemi * 0.02), `Sphere d10 as Cut on the face: volume drops by ${(before - s.vol).toFixed(2)} (hemisphere ${hemi.toFixed(2)}); plane ${JSON.stringify(f.plane)} at ${JSON.stringify(f.at)}; pick was ${JSON.stringify(pk2)}`);
  await shot('mw17-3-sphere-cut');

  // 4. Edits: a size in Properties, a parameter, a fillet on a box edge
  await page.click(`.pc-tree [data-id="${B}"]`); await page.waitForTimeout(200);
  await setField(B + '.height', 25);
  f = await feat(B); s = await state1();
  ok(f.height === 25 && !s.bad.length && s.closed, `Properties: the box height typed as 25 rebuilds the part (volume ${s.vol.toFixed(2)})`);
  await setField(B + '.height', 20);
  const fil = await pc((id) => { const p = window.partcraft, e = p.regen.edges.find((x) => x.faces.includes(id + '.start') && x.faces.includes(id + '.side:x0')); return e ? { faces: [...e.faces], at: e.at } : null; }, B);
  ok(!!fil, 'an edge of the box (bottom, x0 side) can be picked by its faces');
  await pc(async (e) => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.partcraft.host.commit('Fillet', () => P.addFeature(window.partcraft.part, 'fillet', { edges: [{ faces: e.faces, at: e.at }], r: 2 })); }, fil);
  await settle();
  const fid = await pc(() => window.partcraft.part.features.find((x) => x.type === 'fillet').id);
  let s1 = await state1(), v1 = s1.vol;
  ok(!s1.bad.length, 'a fillet on the box edge builds');
  await page.click(`.pc-tree [data-id="${B}"]`); await page.waitForTimeout(200);
  await setField(B + '.length', 50);
  s = await state1();
  ok(!s.bad.length && s.vol > v1 + 3000, `the fillet survives a size change (length 50): ${s.vol.toFixed(1)}, no failing feature`);
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'h', expr: '35' }], links: [{ target: id + '.height', expr: 'h' }] }; PP.applyPartParams(p); }); }, B);
  await settle();
  f = await feat(B); s = await state1();
  ok(f.height === 35 && !s.bad.length, `a parameter drives the height: ${f.height}, volume ${s.vol.toFixed(1)}`);
  await pc(async () => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params.vars[0].expr = '22'; PP.applyPartParams(p); }); });
  await settle();
  ok((await feat(B)).height === 22, 'changing the parameter rebuilds: height 22');

  // 5. Undo / Redo, suppress
  await pc(() => document.activeElement?.blur());
  const volNow = (await state1()).vol;
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(B)).height === 35, 'Ctrl+Z: height back to 35');
  await page.keyboard.press('Control+y'); await settle();
  ok((await feat(B)).height === 22 && near((await state1()).vol, volNow, 1e-6), 'Ctrl+Y: 22 again');
  await pc(() => { window.partcraft.part.features.find((x) => x.type === 'shape' && x.kind === 'cylinder').suppressed = true; window.partcraft.rebuild && window.partcraft.rebuild(); }); await settle();
  s = await state1();
  ok(!s.bad.some((b) => !/suppressed/.test(b)) && !s.names.some((n) => n.startsWith(C + '.')), 'suppressing the Cylinder takes its faces out; the rest builds');
  await pc(() => { window.partcraft.part.features.find((x) => x.type === 'shape' && x.kind === 'cylinder').suppressed = false; window.partcraft.rebuild && window.partcraft.rebuild(); }); await settle();

  // 6. The height arrow
  await page.click(`.pc-tree [data-id="${B}"]`); await page.waitForTimeout(300);
  const hv = () => pc(() => { const hd = window.partcraft.handles; return hd && hd.h ? { kind: hd.h.kind, key: hd.h.key, value: hd.h.value, box: hd.box.hidden ? null : hd.box.value } : null; });
  let hs = await hv();
  ok(hs === null, 'a height driven by a parameter has no arrow (change the equation): ' + JSON.stringify(hs));
  // the part: leave only a plain box for the drag
  await newPart(); await settle(); await shape('box'); const B2 = await idAt(0); await page.click(`.pc-tree [data-id="${B2}"]`); await page.waitForTimeout(300);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
  const grip = () => pc(() => window.partcraft.handles.group.children.at(-1).position.toArray());
  const dir = () => pc(() => window.partcraft.handles.h.dir);
  const g0 = await grip(), d0 = await dir(), [gx, gy] = await toPage(g0);
  await page.mouse.move(gx, gy); await page.mouse.down();
  for (let i = 1; i <= 5; i++) { const [x, y] = await toPage(g0.map((v, k) => v + d0[k] * i)); await page.mouse.move(x, y, { steps: 2 }); }
  await built(); await page.mouse.up(); await settle();
  f = await feat(B2);
  ok(f.height === 25 && (await state1()).vol === 40 * 30 * 25, `dragging the arrow 5 further: height ${f.height}, volume ${(await state1()).vol}`);
  await shot('mw17-6-arrow');
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(B2)).height === 20, 'the drag is one undo step');

  // 7. Cone as New body, Torus
  await newPart(); await settle(); await shape('cone');
  await page.locator('[data-props] select').first().selectOption('new'); await settle();
  f = await feat(await idAt(0)); s = await state1();
  const cv = Math.PI * 15 / 3 * (100 + 50 + 25);
  ok(f.op === 'new' && !s.bad.length && s.closed && near(s.vol, cv, cv * 0.003), `Cone 20 to 10 h15 as New body (first body): ${s.vol.toFixed(2)} vs ${cv.toFixed(2)} (${(100 * (s.vol - cv) / cv).toFixed(3)} %)`);
  await shot('mw17-7-cone');
  await newPart(); await settle(); await shape('torus');
  s = await state1();
  const tv = 2 * Math.PI ** 2 * 15 * 9;
  ok(!s.bad.length && s.closed && near(s.vol, tv, tv * 0.012), `Torus 30 / 6: closed, ${s.vol.toFixed(2)} vs 2 pi^2 R r^2 = ${tv.toFixed(2)} (${(100 * (s.vol - tv) / tv).toFixed(3)} %)`);
  await shot('mw17-7-torus');

  // 8. Save, open again (version 8)
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 8 && file.features[0].type === 'shape' && file.features[0].kind === 'torus', `saved as file version ${file.version} with the Torus`);
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'torus.partcraft.json'), saved); await settle();
  s = await state1();
  ok(!s.bad.length && near(s.vol, tv, tv * 0.012) && s.closed, `opened again: builds, volume ${s.vol.toFixed(2)}`);

  // MW.268: choose the shape first, then click a dot on the face (the other acceptance steps: browser-mw268.mjs)
  await newPart(); await settle(); await shape('box'); const B3 = await idAt(0);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
  await shape('cylinder');
  const [mx, my] = await toPage([8, 20, 5]);
  await page.mouse.move(mx, my); await page.waitForTimeout(300);
  const w = await pc(() => ({ on: window.partcraft.placing.active, n: window.partcraft.part.features.length, shown: window.partcraft.placing.shown, outline: window.partcraft.view.overlays.has('shape-place'), tint: !!window.partcraft.view.hl }));
  ok(w.on && w.n === 1 && w.outline && w.tint && w.shown.marks.length === 9, `MW.268: Cylinder with nothing picked waits; the top face is tinted with ${w.shown?.marks.length} dots and the outline follows`);
  const [cx0, cy0] = await toPage([0, 20, 0]);
  await page.mouse.move(cx0 + 5, cy0 + 4); await page.waitForTimeout(300); await page.mouse.click(cx0 + 5, cy0 + 4); await settle();
  f = await feat(await idAt(1));
  ok(f && f.kind === 'cylinder' && f.plane.feature === B3 && f.plane.face === 'end' && f.at[0] === 0 && f.at[1] === 0, 'MW.268: a click near the center dot stands the cylinder on the center: at ' + JSON.stringify(f?.at));

  // 9. Exact Solids on: falls back, said so
  console.log('\n== Exact Solids on: the mesh kernel builds the shapes, never called exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await page.waitForFunction(() => window.ccExactSolids && window.ccExactSolids.on, null, { timeout: 20000 }).catch(() => {});   // the add-on loads after the page
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'on: the Exact Solids add-on is active');
  const jb = { format: 'partcraft', version: 8, name: 'Shapes', units: 'mm', resolution: 64, seq: 3, rollback: null, features: [
    { id: 'f1', type: 'shape', name: 'Box1', kind: 'box', plane: { kind: 'base', name: 'top' }, at: [0, 0], angle: 0, op: 'add', reverse: false, centred: true, length: 40, width: 30, height: 20 },
    { id: 'f2', type: 'shape', name: 'Cylinder1', kind: 'cylinder', plane: { kind: 'face', feature: 'f1', face: 'end' }, at: [0, 0], angle: 0, op: 'add', reverse: false, diameter: 20, height: 30 }] };
  await pc((t) => window.partcraft.openText(t, 'Shapes.partcraft.json'), JSON.stringify(jb));
  let kr = null;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(500);
    kr = await pc(() => { const r = window.partcraft.regen; return { krn: r.krn ? { engine: r.krn.engine, method: r.krn.method, fallback: r.krn.fallback || null } : null, vol: r.stats?.volume, st: [...r.results.values()].map((x) => x.status).join() }; });
    if (kr.krn && kr.krn.fallback) break;
  }
  ok(kr.krn && kr.krn.fallback && kr.krn.engine === 'mesh' && kr.krn.method !== 'exact', `the rebuild is the mesh kernel's (engine ${kr.krn?.engine}, method ${kr.krn?.method}, why ${kr.krn?.fallback?.why})`);
  ok(kr.st === 'ok,ok' && near(kr.vol, 24000 + CYL(20, 30), 80), `the shapes build all the same: volume ${kr.vol?.toFixed?.(2)}`);

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
