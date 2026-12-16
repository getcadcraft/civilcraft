#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-boxlid.mjs — 0.13 MW.21 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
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
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw21/shots'), exact: false });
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
  console.log('\n== MW.21 box and lid');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart(); await settle();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="boxlid-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.join() === 'Box and lid,Lid from opening', 'the Features > More menu lists: ' + items.join(', '));
  await page.click('.pc-tools [data-features-menu] summary');

  // 1. Box and lid from typed sizes
  await cmd('boxlid-sizes');
  const B = await idAt(0);
  let f = await feat(B), pcs = await pieces();
  ok(f.type === 'boxlid' && f.mode === 'sizes' && f.style === 'plug' && f.clearance === 0.2 && (await bad()).length === 0, `Box and lid added (${f.name}), no error`);
  ok(pcs.length === 2, 'two pieces: ' + pcs.length);
  if (pcs.length === 2) {
    ok(near(pcs[1].lo[0] - pcs[0].hi[0], 10, 1e-3), `the lid is ${(pcs[1].lo[0] - pcs[0].hi[0]).toFixed(4)} mm from the box`);
    ok(near(pcs[0].vol / BOX, 1, 0.004), `box volume ${pcs[0].vol.toFixed(2)} vs closed form ${BOX.toFixed(2)} (${(100 * (pcs[0].vol / BOX - 1)).toFixed(3)} %)`);
    ok(near(pcs[1].vol / LIDPLUG, 1, 0.004), `lid volume (plug, step 2 deep default 4) ${pcs[1].vol.toFixed(2)} vs closed form ${LIDPLUG.toFixed(2)} (${(100 * (pcs[1].vol / LIDPLUG - 1)).toFixed(3)} %)`);
  }
  const note = await page.textContent('[data-props]');
  ok(/Opening 76 x 46, plug step 75\.6 x 45\.6, cap skirt inside 80\.4 x 50\.4, groove width 2\.4/.test(note), 'Properties states: ' + (note.match(/Opening[^.]*\./) || [''])[0]);
  await shot('mw21-1-box-lid');

  // 2. fit and style through Properties
  const sel = (label) => page.locator('[data-props] select', { has: page.locator(label === 'Fit' ? 'option[value="loose"]' : 'option[value="cap"]') }).first();
  await sel('Fit').selectOption('loose'); await settle();
  f = await feat(B);
  ok(f.clearance === 0.4 && /step 75\.2 x 45\.2/.test(await page.textContent('[data-props]')), `Loose fit: clearance ${f.clearance}; read-out step 75.2 x 45.2`);
  await sel('Lid style').selectOption('cap'); await settle();
  ok(/skirt inside 80\.8 x 50\.8/.test(await page.textContent('[data-props]')) && (await bad()).length === 0, 'Cap at Loose: skirt inside 80.8 x 50.8 (80 + 2 x 0.4)');
  await sel('Fit').selectOption('normal'); await settle();
  pcs = await pieces();
  const lidW = pcs[1].hi[0] - pcs[1].lo[0], lidD = pcs[1].hi[2] - pcs[1].lo[2];
  ok(near(lidW, 84.4, 1e-3) && near(lidD, 54.4, 1e-3), `Cap at Normal: the lid plate is ${lidW.toFixed(3)} x ${lidD.toFixed(3)} (80 + 2 x (0.2 + 2))`);
  await sel('Lid style').selectOption('both'); await settle();
  ok((await bad()).length === 0 && /groove width 2\.4/.test(await page.textContent('[data-props]')), 'Both: builds; groove width 2.4');
  await sel('Lid style').selectOption('plug'); await settle();

  // 3. a size, a parameter, undo, suppress
  await setField(B + '.length', 90);
  pcs = await pieces();
  ok(near(pcs[0].hi[0] - pcs[0].lo[0], 90, 1e-3) && near(pcs[1].lo[0] - pcs[0].hi[0], 10, 1e-3), 'Length typed as 90: box 90 long, lid still 10 away');
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'L', expr: '100' }], links: [{ target: id + '.length', expr: 'L' }] }; PP.applyPartParams(p); }); }, B);
  await settle();
  pcs = await pieces();
  ok((await feat(B)).length === 100 && near(pcs[0].hi[0] - pcs[0].lo[0], 100, 1e-3) && near(pcs[1].lo[0] - pcs[0].hi[0], 10, 1e-3), 'a parameter drives the length (100): both pieces follow');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(B)).length !== 100, 'Ctrl+Z undoes the parameter step: length ' + (await feat(B)).length);
  await page.keyboard.press('Control+y'); await settle();
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; window.partcraft.rebuild && window.partcraft.rebuild(); }, B); await settle();
  ok((await pieces()).length === 0, 'suppressed: nothing built');
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = false; window.partcraft.rebuild && window.partcraft.rebuild(); }, B); await settle();
  ok((await pieces()).length === 2, 'back: two pieces');

  // 4. save, open again, export STL, print check
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 8 && file.features[0].type === 'boxlid', `saved as file version ${file.version}`);
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'boxlid.partcraft.json'), saved); await settle();
  ok((await pieces()).length === 2 && (await bad()).length === 0, 'opened again: two pieces');
  const ex = await pc(async () => {
    const E = await import('/assets/apps/partcraft/dev/export.js'), P3 = await import('/assets/apps/partcraft/dev/print3d.js');
    const m = window.partcraft.regen.mesh, buf = E.stlBinary(m, 'boxlid'), n = new DataView(buf.buffer ?? buf).getUint32(80, true);
    const rep = P3.printCheck(m, {});
    return { tris: n, expect: m.indices.length / 3, rep: { keys: Object.keys(rep), shells: rep.shells ?? rep.bodies ?? null, closed: rep.closed ?? rep.watertight ?? null, ok: rep.ok ?? rep.pass ?? null } };
  });
  ok(ex.tris === ex.expect && ex.tris > 100, `STL holds the whole mesh: ${ex.tris} triangles`);
  console.log('  info print check: ' + JSON.stringify(ex.rep));
  await shot('mw21-2-reopened');

  // 5. a revolved pot: click the rim, Lid from opening, cap
  const potJson = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Pot'); const s = S.newSketch(); const pts = [[0, 0], [25, 0], [25, 40], [23, 40], [23, 2], [0, 2]];
    for (let i = 0; i < pts.length; i++) S.addLine(s, pts[i], pts[(i + 1) % pts.length]);
    S.addLine(s, [0, -5], [0, 60], { construction: true });
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); P.addFeature(part, 'revolve', { sketch: sk.id, angle: 360 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'pot.partcraft.json'), potJson); await settle();
  ok((await bad()).length === 0 && (await pieces()).length === 1, 'a pot made by hand (sketch + revolve) builds');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
  await pc(() => { window.partcraft.view.view('top'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  const [rx, ry] = await toPage([0, 40, 24]);
  await page.mouse.move(rx, ry); await page.waitForTimeout(150); await page.mouse.click(rx, ry); await page.waitForTimeout(300);
  const pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, flat: k.flat, name: k.ref?.name || k.info?.name } : null; });
  ok(pk && pk.kind === 'face' && !!pk.name, 'a click on the rim picks a face: ' + JSON.stringify(pk));
  await cmd('boxlid-opening');
  const L = await idAt(-1); f = await feat(L);
  ok(f.type === 'boxlid' && f.mode === 'opening' && f.faces.length === 1, 'Lid from opening: rim face ' + (f.faces[0] && f.faces[0].name));
  await sel('Lid style').selectOption('cap'); await settle();
  pcs = await pieces();
  ok((await bad()).length === 0 && pcs.length === 2, 'pot and lid: two pieces; ' + (await bad()).join());
  if (pcs.length === 2) {
    const lid = pcs.find((q) => q.hi[1] < 10), pot = pcs.find((q) => q.hi[1] > 30);
    ok(lid && near(lid.hi[0] - lid.lo[0], 54.4, 0.02), `round lid plate ${lid && (lid.hi[0] - lid.lo[0]).toFixed(3)} wide = 54.4 (50 + 2 x (0.2 + 2)): skirt inside radius 25.2 clears the wall by 0.2`);
    ok(lid && pot && lid.lo[0] - pot.hi[0] >= 10 - 1e-3 && near(lid.lo[1], pot.lo[1], 1e-3), 'the lid is beside the pot on the build plane');
  }
  await shot('mw21-3-pot-lid');

  // 6. an L tray (extruded, shelled) with a plug lid; a rim with two openings refused
  const trayJson = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('L'); const s = S.newSketch(); const pts = [[0, 0], [60, 0], [60, 20], [20, 20], [20, 40], [0, 40]];
    for (let i = 0; i < pts.length; i++) S.addLine(s, pts[i], pts[(i + 1) % pts.length]);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20 });
    return JSON.stringify({ id: ex.id, json: P.toJSON(part) });
  });
  const tray = JSON.parse(trayJson);
  await pc((t) => window.partcraft.openText(t, 'tray.partcraft.json'), tray.json); await settle();
  const top = await pc((id) => { const fc = window.partcraft.regen.faces.find((x) => x.name === id + '.end'); return { name: fc.name, at: fc.at }; }, tray.id);
  await pc(async (a) => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.partcraft.host.commit('Shell', () => P.addFeature(window.partcraft.part, 'shell', { faces: [{ name: a.name, at: a.at }], t: 2, outward: false })); }, top);
  await settle();
  const rim = await pc(() => window.partcraft.regen.faces.filter((q) => q.type === 'plane' && q.n && q.n[2] > 0.99).sort((a, b) => b.at[2] - a.at[2])[0]);
  await pc(async (r) => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.partcraft.host.commit('Lid', () => P.addFeature(window.partcraft.part, 'boxlid', { mode: 'opening', style: 'plug', depth: 4, faces: [{ name: r.name, at: r.at }] })); }, rim);
  await settle();
  pcs = await pieces();
  ok((await bad()).length === 0 && pcs.length === 2, 'L tray, shelled: plug lid builds as a second piece; ' + (await bad()).join());
  if (pcs.length === 2) { const lid = pcs.reduce((a, b) => (b.hi[1] - b.lo[1] < a.hi[1] - a.lo[1] ? b : a)); ok(lid.vol > 3200 && near(Math.max(lid.hi[0] - lid.lo[0], lid.hi[2] - lid.lo[2]), 60, 0.05), `the lid plate follows the L outline: ${(lid.hi[0] - lid.lo[0]).toFixed(2)} x ${(lid.hi[2] - lid.lo[2]).toFixed(2)}, volume ${lid.vol.toFixed(0)}`); }
  await shot('mw21-4-L-tray');
  const twoJson = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Two'); const s = S.newSketch(); S.addRect(s, [0, 0], [100, 50]);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20 });
    const s2 = S.newSketch(); S.addRect(s2, [10, 10], [40, 40]); S.addRect(s2, [60, 10], [90, 40]);
    const sk2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: s2 }); P.addFeature(part, 'extrude', { sketch: sk2.id, op: 'cut', depth: 10 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'two.partcraft.json'), twoJson); await settle();
  const t2 = await pc(() => { const fc = window.partcraft.regen.faces.filter((q) => q.type === 'plane' && q.n && q.n[2] > 0.99).sort((a, b) => b.at[2] - a.at[2])[0]; return { name: fc.name, at: fc.at }; });
  await pc(async (r) => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.partcraft.host.commit('Lid', () => P.addFeature(window.partcraft.part, 'boxlid', { mode: 'opening', faces: [{ name: r.name, at: r.at }] })); }, t2);
  await settle();
  const msg = (await bad()).join();
  ok(/one flat face around one opening/.test(msg), 'a rim with two openings is refused in words: ' + msg);
  const errTxt = await page.textContent('[data-props]').catch(() => '');
  console.log('  info panel text near the refusal: ' + errTxt.slice(0, 120).replace(/\s+/g, ' '));
  await shot('mw21-5-two-openings');

  // ---- MW.94: screw posts and board mounts, through the page ----
  console.log('\n== MW.94 screw posts');
  await newPart(); await settle();
  await cmd('boxlid-sizes');
  const B2 = await idAt(0);
  const lab = (text) => page.locator('[data-props]').getByLabel(text, { exact: true }).first();
  ok((await lab('Screw posts').inputValue()) === '0' && (await pieces()).length === 2, 'Box and lid from sizes shows Screw posts, None by default (two pieces)');
  const volOff = (await pieces()).map((q) => q.vol);
  await lab('Screw posts').selectOption('4'); await settle();
  await lab('Lid style').selectOption('flat').catch(() => sel('Lid style').selectOption('flat')); await settle();
  await setField(B2 + '.postDepth', 10); await setField(B2 + '.postD', 7);
  const f2 = await feat(B2); let q2 = await pieces();
  ok(f2.posts === 4 && f2.postD === 7 && f2.postScrew === 'M3' && f2.postHole === 'tap' && f2.postDepth === 10 && (await bad()).length === 0, `four posts of 7, M3 tap holes 10 deep, no error (${(await bad()).join()})`);
  ok(q2.length === 2 && q2[0].vol > volOff[0] + 3000, `box with posts is one piece: volume ${q2[0].vol.toFixed(0)} against ${volOff[0].toFixed(0)} without`);
  const panel = await page.textContent('[data-props]');
  ok(/4 screw posts/.test(panel) && /up to 12 mm/.test(panel), 'the panel reads out the count and the screw length: ' + (panel.match(/4 screw posts[^.]*\./) || [''])[0]);
  // measure the holes and the post tops on the mesh
  const ring = (cx, cz, r0, r1, y0, y1, which, split = 40) => pc((a) => {
    const m = window.partcraft.regen.mesh, Pp = m.positions, out = [];
    const xs = []; for (let i = 0; i < Pp.length; i += 3) xs.push(Pp[i]);
    const lidFrom = a.which === 'lid' ? a.split : -1e9, lidTo = a.which === 'lid' ? 1e9 : a.split;
    let lx0 = 1e9, lx1 = -1e9; for (let i = 0; i < Pp.length; i += 3) if (Pp[i] > a.split) { lx0 = Math.min(lx0, Pp[i]); lx1 = Math.max(lx1, Pp[i]); }
    const off = a.which === 'lid' ? (lx0 + lx1) / 2 : 0;
    for (let i = 0; i < Pp.length; i += 3) { if (Pp[i] < lidFrom || Pp[i] > lidTo) continue; const d = Math.hypot(Pp[i] - off - a.cx, Pp[i + 2] - a.cz), y = Pp[i + 1]; if (d >= a.r0 && d <= a.r1 && y >= a.y0 && y <= a.y1) out.push([d, y]); }
    return out;
  }, { cx, cz, r0, r1, y0, y1, which, split });
  let holesOk = 0, lidOk = 0;
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const w = await ring(sx * 34.5, sz * 19.5, 0, 1.3, 0, 31, 'box'), l = await ring(sx * 34.5, sz * 19.5, 0, 1.8, 0, 3, 'lid');
    if (w.length > 8 && near(Math.max(...w.map((v) => v[0])), 1.25, 1e-3) && near(Math.max(...w.map((v) => v[1])), 30, 1e-4) && near(Math.min(...w.map((v) => v[1])), 20, 1e-4)) holesOk++;
    if (l.length > 8 && near(Math.max(...l.map((v) => v[0])), 1.7, 1e-3) && near(Math.min(...l.map((v) => v[0])), 1.7, 1e-3)) lidOk++;
  }
  ok(holesOk === 4, `four post holes 2.5 across and 10 deep, tops level with the rim (30): ${holesOk} of 4 measured`);
  ok(lidOk === 4, `four lid holes 3.4 across over the posts (centres within 0.01 of the post holes): ${lidOk} of 4 measured`);
  const ex2 = await pc(async () => { const P3 = await import('/assets/apps/partcraft/dev/print3d.js'); const r = P3.printCheck(window.partcraft.regen.mesh, {}); return { shells: r.shells ?? r.bodies ?? null }; });
  ok(ex2.shells === 2, 'print check reports 2 shells: ' + ex2.shells);
  await shot('mw94-1-posts');
  // plug lid: posts lower by the step depth, the step cut back
  await lab('Lid style').selectOption('plug').catch(() => sel('Lid style').selectOption('plug')); await settle();
  const tp = await ring(34.5, 19.5, 1.2, 3.6, 0, 31, 'box');
  ok(near(Math.max(...tp.map((v) => v[1])), 26, 1e-4), `plug lid: post tops ${Math.max(...tp.map((v) => v[1]))} = 30 less the step depth 4`);
  await shot('mw94-2-plug');
  // countersunk
  await lab('Lid style').selectOption('flat').catch(() => sel('Lid style').selectOption('flat')); await settle();
  await setField(B2 + '.thick', 3);
  await lab('Lid holes').selectOption('countersunk'); await settle();
  const cone = await ring(34.5, 19.5, 0, 4, -1e-6, 1e-6, 'lid');
  ok((await bad()).length === 0 && cone.length > 8 && near(Math.max(...cone.map((v) => v[0])), 3, 1e-3), `countersunk: the cone opens to radius ${cone.length ? Math.max(...cone.map((v) => v[0])).toFixed(3) : '?'} (head 6) on the outside face`);
  await shot('mw94-3-countersunk');
  // refusals in words
  await setField(B2 + '.postDepth', 40);
  let msg2 = (await bad()).join(), pt = await page.textContent('[data-props]');
  ok(/deeper than the post/.test(msg2), 'hole 40 deep in a 30 box refused in words: ' + msg2);
  await setField(B2 + '.postDepth', 10);
  await setField(B2 + '.length', 20); await setField(B2 + '.width', 20); await setField(B2 + '.postD', 12);
  msg2 = (await bad()).join();
  ok(/meet each other/.test(msg2), 'a 20 x 20 box with posts of 12 is refused in words: ' + msg2);
  await setField(B2 + '.length', 80); await setField(B2 + '.width', 50); await setField(B2 + '.postD', 7);
  ok((await bad()).length === 0, 'sizes back: builds again');
  // a parameter drives the length: posts and lid holes follow
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'L', expr: '100' }], links: [{ target: id + '.length', expr: 'L' }] }; PP.applyPartParams(p); }); }, B2);
  await settle();
  const w3 = await ring(44.5, 19.5, 0, 1.3, 0, 31, 'box', 55), l3 = await ring(44.5, 19.5, 0, 1.8, 0, 3, 'lid', 55);
  ok(w3.length > 8 && l3.length > 8, 'a parameter makes the box 100 long: posts and lid holes follow (hole centres at x = 44.5)');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(B2)).length !== 100, 'Ctrl+Z undoes the parameter step');
  await page.keyboard.press('Control+y'); await settle();
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; window.partcraft.rebuild && window.partcraft.rebuild(); }, B2); await settle();
  ok((await pieces()).length === 0, 'suppressed: nothing built');
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = false; window.partcraft.rebuild && window.partcraft.rebuild(); }, B2); await settle();
  const saved2 = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'posts.partcraft.json'), saved2); await settle();
  const g2 = await feat(B2);
  ok(g2.posts === 4 && g2.lidHole === 'countersunk' && (await pieces()).length === 2 && (await bad()).length === 0, 'save and reopen keeps the posts and the countersunk holes');
  const stl = await pc(async () => { const E = await import('/assets/apps/partcraft/dev/export.js'); const m = window.partcraft.regen.mesh, buf = E.stlBinary(m, 'p'); return { n: new DataView(buf.buffer ?? buf).getUint32(80, true), e: m.indices.length / 3 }; });
  ok(stl.n === stl.e && (await pieces()).length === 2, `STL holds both pieces: ${stl.n} triangles`);
  // lane 3: board mounts through the panel
  // (the length is still the parameter's 100 after reopening: the box's inside corner is at x = -48)
  await pc((id) => window.partcraft.selectFeature(id), B2); await settle();
  await lab('Board mounts').selectOption('2'); await settle();
  await pc(() => document.activeElement?.blur());
  const mi = page.locator('[data-props] [data-boxlid-mount]');
  ok((await mi.count()) === 2, 'two board mounts listed with their places');
  await mi.nth(0).locator('input').nth(0).fill('20'); await mi.nth(0).locator('input').nth(0).press('Enter'); await settle();
  await mi.nth(0).locator('input').nth(1).fill('15'); await mi.nth(0).locator('input').nth(1).press('Enter'); await settle();
  await mi.nth(1).locator('input').nth(0).fill('50'); await mi.nth(1).locator('input').nth(0).press('Enter'); await settle();
  await mi.nth(1).locator('input').nth(1).fill('15'); await mi.nth(1).locator('input').nth(1).press('Enter'); await settle();
  const fm = await feat(B2);
  ok(JSON.stringify(fm.mounts) === '[[20,15],[50,15]]' && (await bad()).length === 0, 'mounts at typed places ' + JSON.stringify(fm.mounts) + ' build: ' + (await bad()).join());
  const mh = [];
  for (const [mx, mz] of [[20, 15], [50, 15]]) { const a = await ring(-48 + mx, -(-23 + mz), 2.9, 3.1, 2.1, 7.1, 'box', 55), b = await ring(-48 + mx, -(-23 + mz), 0, 1.3, 2, 7.1, 'box', 55); mh.push(a.length > 4 && near(Math.max(...a.map((v) => v[1])), 7, 1e-4) && b.length > 4 && near(Math.max(...b.map((v) => v[0])), 1.25, 1e-3)); }
  ok(mh.every(Boolean), 'both mounts measured: 5 above the floor (top at 7), tap hole 2.5 across');
  await shot('mw94-4-mounts');
  await mi.nth(0).locator('input').nth(0).fill('5'); await mi.nth(0).locator('input').nth(0).press('Enter'); await settle();
  await mi.nth(0).locator('input').nth(1).fill('5'); await mi.nth(0).locator('input').nth(1).press('Enter'); await settle();
  msg2 = (await bad()).join();
  ok(/meets a screw post/.test(msg2), 'a mount typed onto a corner post is refused in words: ' + msg2);

  // ---- 0.15 MW.644: snap-on, sliding, seal: the brief's four acceptance checks, through the page ----
  console.log('\n== MW.644 snap-on, sliding, seal');
  await newPart(); await settle();
  await cmd('boxlid-sizes');
  const B3 = await idAt(0);
  const lab3 = (text) => page.locator('[data-props]').getByLabel(text, { exact: true }).first();
  const style = async (v) => { await sel('Lid style').selectOption(v); await settle(); };
  await pc((id) => window.partcraft.selectFeature(id), B3); await settle();
  await style('snap');
  const strain = page.locator('[data-props] [data-boxlid-strain]');
  ok((await pieces()).length === 2 && (await strain.count()) === 1, 'Snap-on: box and lid side by side; the panel shows the strain: ' + (await strain.textContent().catch(() => '')));
  ok((await strain.getAttribute('data-boxlid-over')) === '0', 'no allowed strain typed: not red');
  await setField(B3 + '.allow', 1);
  const col = await strain.evaluate((e) => getComputedStyle(e).color);
  ok((await strain.getAttribute('data-boxlid-over')) === '1' && /is-over/.test(await strain.getAttribute('class')), `allowed strain 1 typed: the figure turns red (${col}): ${await strain.textContent()}`);
  await shot('mw644-1-snap');
  await setField(B3 + '.allow', 5);
  ok((await strain.getAttribute('data-boxlid-over')) === '0', 'allowed 5: not red');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(B3)).allow === 1, 'Undo brings back the allowed strain 1');
  await page.keyboard.press('Control+y'); await settle();
  ok((await feat(B3)).allow === 5, 'Redo: 5');
  const snapSaved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));

  await style('slide');
  const slide = page.locator('[data-props] [data-boxlid-slide]');
  let pc3 = await pieces();
  ok((await bad()).length === 0 && pc3.length === 2 && near(pc3[1].hi[1], 2, 1e-3), `Sliding: a flat plate 2 high beside the box; ${await slide.textContent().catch(() => '')}`);
  ok((await feat(B3)).allow === undefined && (await feat(B3)).depth !== undefined, 'the snap fields left with the snap style');
  await shot('mw644-2-slide');
  await lab3('Click bumps (hold it shut)').check(); await settle();
  ok((await bad()).length === 0 && near((await pieces())[1].hi[1], 2.7, 1e-3), 'Click bumps: ridges 0.7 high on the plate: ' + (await bad()).join());
  await setField(B3 + '.radius', 25);
  const slideMsg = (await bad()).join();
  ok(/straight walls/.test(slideMsg) && /straight walls/.test(await page.textContent('[data-props]')), 'round opening: refused in words, in the panel too: ' + slideMsg);
  await shot('mw644-3-slide-round');
  await setField(B3 + '.radius', 4);
  ok((await bad()).length === 0, 'corner radius back to 4: builds');
  const slideSaved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));

  await style('plug');
  const volNoSeal = (await pieces())[1].vol;
  await lab3('Seal (groove for an O-ring)').check(); await settle();
  const seal = page.locator('[data-props] [data-boxlid-seal]');
  pc3 = await pieces();
  ok((await bad()).length === 0 && pc3.length === 2 && pc3[1].vol < volNoSeal - 500 && (await lab3('Cord diameter (mm)').inputValue()) === '2', `Seal on a plug lid, cord 2: groove takes ${(volNoSeal - pc3[1].vol).toFixed(1)} mm3 from the lid; ${await seal.textContent().catch(() => '')}`);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(400);
  await shot('mw644-4-seal');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok(!(await feat(B3)).seal && near((await pieces())[1].vol, volNoSeal, 0.01), 'Undo takes the seal off');
  await page.keyboard.press('Control+y'); await settle();
  ok((await feat(B3)).seal === true, 'Redo puts it back');
  await setField(B3 + '.wall', 1);
  const sealMsg = (await bad()).join();
  ok(/plug wall must be at least 2 mm/.test(sealMsg), 'wall 1: refused in words: ' + sealMsg);
  await shot('mw644-5-seal-thin');
  await setField(B3 + '.wall', 2);
  const sealSaved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));

  for (const [name, txt, check] of [['snap', snapSaved, (g) => g.style === 'snap' && g.allow === 5], ['slide', slideSaved, (g) => g.style === 'slide' && g.click === true], ['seal', sealSaved, (g) => g.style === 'plug' && g.seal === true]]) {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 }); await settle();
    await pc((t) => window.partcraft.openText(t, 'closure.partcraft.json'), txt); await settle();
    const g = await feat(B3);
    const stl = await pc(async () => { const E = await import('/assets/apps/partcraft/dev/export.js'); const m = window.partcraft.regen.mesh, buf = E.stlBinary(m, 'p'); return { n: new DataView(buf.buffer ?? buf).getUint32(80, true), e: m.indices.length / 3 }; });
    ok(check(g) && (await pieces()).length === 2 && (await bad()).length === 0 && stl.n === stl.e, `${name}: saved (file version ${JSON.parse(txt).version}), page reloaded, opened: kept; STL ${stl.n} triangles, box and lid`);
  }

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
