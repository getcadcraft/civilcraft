#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware.mjs — 0.13 MW.30 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Printed hardware from the Features > More menu: the three kinds, only that kind's fields in Properties; standoff hex 8 x 12 with an M3 hole
 * (sizes and volume), a 9 mm hole in an 8 mm body refused in words; flange 14 x 2 and stud 3 x 4, Add onto a plate joins it; snap clip 20 x 6 x 2 hook 1.5
 * (overhang, strain read-out 1.125 %, with catch a second piece, the slot); hinge 60 x 25 x 3, 5 knuckles, pin 3, clearance 0.3 printed in place
 * (print check 2 shells, smallest gap) and with a separate pin (3 shells); a parameter, Ctrl+Z, suppress, Save (version 8), open again; STL holds every piece.
 *   PC_EXACT=0 node tools/partcraft-test/browser-hardware.mjs [--state <file>] [--out <dir>]
 */
/**
 * browser-hardware.mjs — 0.13 MW.30 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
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
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw30/shots'), exact: false });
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

const field = (id, k) => page.locator(`input[data-param-key="${id}.${k}"]`).first();
const setField = async (id, k, v) => { const i = field(id, k); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const panelText = () => page.textContent('[data-props]');
const notes = () => page.$$eval('[data-props] .pc-note', (n) => n.map((x) => x.textContent.trim()).slice(0, 4).join(' | '));
const hasField = async (id, k) => (await field(id, k).count()) > 0;
const verts = () => page.evaluate(() => { const m = window.partcraft.regen.mesh; return Array.from(m.positions); });
const shellsAndGap = () => page.evaluate(() => {   // the print check's shell count and the smallest vertex-to-vertex gap between two shells
  const m = window.partcraft.regen.mesh, I = m.indices, Pp = m.positions, nv = Pp.length / 3, par = Array.from({ length: nv }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const g = new Map(); for (let i = 0; i < I.length; i++) { const r = find(I[i]); if (!g.has(r)) g.set(r, new Set()); g.get(r).add(I[i]); }
  const sh = [...g.values()].map((s) => [...s]); let best = Infinity;
  for (let a = 0; a < sh.length; a++) for (let b = a + 1; b < sh.length; b++) for (const u of sh[a]) for (const v of sh[b]) { const d = Math.hypot(Pp[u * 3] - Pp[v * 3], Pp[u * 3 + 1] - Pp[v * 3 + 1], Pp[u * 3 + 2] - Pp[v * 3 + 2]); if (d < best) best = d; }
  return { shells: sh.length, gap: best };
});
const printCheck = () => pc(async () => { const P3 = await import('/assets/apps/partcraft/dev/print3d.js'); const r = P3.printCheck(window.partcraft.regen.mesh, {}); return { ok: r.ok, shells: r.shells, problems: r.problems.map((p) => p.kind) }; });
const setProps = (id, props) => pc((a) => { Object.assign(window.partcraft.part.features.find((x) => x.id === a.id), a.props); window.partcraft.rebuild && window.partcraft.rebuild(); }, { id, props });

try {
  console.log('\n== MW.30 printed hardware');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart(); await settle();
  await page.click('.pc-tools [data-features-menu] summary');
  const heads = await page.$$eval('.pc-tools [data-features-menu] .pc-menu-list *', (b) => b.map((x) => x.textContent.trim()));
  ok(heads.includes('Printed hardware'), 'the Features > More menu has the heading Printed hardware');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.join() === 'Standoff,Snap clip,Hinge,Knob,Corner bracket,Wall hook', 'menu lists: ' + items.join(', '));
  await page.click('.pc-tools [data-features-menu] summary');

  // 1 + 2. standoff
  await cmd('hardware-standoff');
  const A = await idAt(0);
  let f = await feat(A), pcs = await pieces();
  ok(f.type === 'hardware' && f.kind === 'standoff' && f.shape === 'hex' && (await bad()).length === 0, `Standoff added (${f.name}), no error`);
  const kinds = await page.$$eval('[data-props] select option[value="standoff"], [data-props] select option[value="clip"], [data-props] select option[value="hinge"], [data-props] select option[value="knob"]', (o) => o.map((x) => x.textContent.trim()));
  ok(kinds.join() === 'Standoff,Snap clip,Hinge,Knob', 'Properties: Kind has four choices: ' + kinds.join(', '));
  ok((await hasField(A, 'height')) && (await hasField(A, 'size')) && !(await hasField(A, 'hook')) && !(await hasField(A, 'knuckles')), 'Properties shows only the standoff fields (height, size; no hook, no knuckles)');
  const V = (await import('node:fs')).default;
  const hexV = (8 ** 2 * Math.sqrt(3) / 2) * 12 - Math.PI / 4 * 2.5 ** 2 * 12;
  ok(pcs.length === 1 && near(pcs[0].hi[1] - pcs[0].lo[1], 12, 1e-3), `height ${(pcs[0].hi[1] - pcs[0].lo[1]).toFixed(4)} = 12`);
  const ext = [pcs[0].hi[0] - pcs[0].lo[0], pcs[0].hi[2] - pcs[0].lo[2]];
  ok(near(Math.min(...ext), 8, 1e-3), `8 across flats: ${Math.min(...ext).toFixed(4)}`);
  ok(near(pcs[0].vol / hexV, 1, 0.005), `volume ${pcs[0].vol.toFixed(2)} vs closed form ${hexV.toFixed(2)} (${(100 * (pcs[0].vol / hexV - 1)).toFixed(3)} %)`);
  const P0 = await verts(); let hole = 0; for (let i = 0; i < P0.length; i += 3) { const d = Math.hypot(P0[i], P0[i + 2]); if (d < 3) hole = Math.max(hole, d); }
  ok(near(2 * hole, 2.5, 1e-3), `the hole measures the table's M3 tap drill: ${(2 * hole).toFixed(4)} = 2.5`);
  ok(/Volume [\d,.]+ mm³ \(closed form\), hole 2\.5 mm/.test(await panelText()), 'Properties states the volume and the hole: ' + ((await panelText()).match(/Volume[^.]*\.[^.]*\./) || [''])[0]);
  await shot('mw30-1-standoff');
  await selectBy('typed', 'typed'); await setField(A, 'hole', 9);
  const m9 = (await bad()).join();
  ok(/too wide for this body/.test(m9), 'a 9 mm hole in an 8 mm body is refused in words: ' + m9);
  ok(/too wide for this body/.test(await page.evaluate(() => document.body.innerText)), 'the refusal is shown on the page');
  await setField(A, 'hole', 3);
  ok((await bad()).length === 0, 'a 3 mm typed hole builds');
  await selectBy('tap', 'tap');

  // 3. flange + stud, added onto a plate
  await setProps(A, { shape: 'round', size: 8, holeMode: 'none', flange: 14, flangeT: 2, stud: 3, studH: 4 }); await settle();
  pcs = await pieces();
  ok(near(pcs[0].hi[1], 16, 1e-3) && near(pcs[0].hi[0] - pcs[0].lo[0], 14, 1e-3), `flange 14 across, total height ${pcs[0].hi[1].toFixed(4)} = 12 + 4`);
  const P1 = await verts(); let sd = 0; for (let i = 0; i < P1.length; i += 3) if (P1[i + 1] > 12.5) sd = Math.max(sd, Math.hypot(P1[i], P1[i + 2]));
  ok(near(2 * sd, 3, 1e-3), `stud 3 across: ${(2 * sd).toFixed(4)}`);
  const plate = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Plate'); const s = S.newSketch(); S.addRect(s, [0, 0], [60, 40]);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 3 });
    P.addFeature(part, 'hardware', { kind: 'standoff', plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [30, 20], holeMode: 'none', flange: 14, stud: 3 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'plate.partcraft.json'), plate); await settle();
  pcs = await pieces();
  ok((await bad()).length === 0 && pcs.length === 1, 'Add onto an existing plate joins it: ' + pcs.length + ' shell');
  await shot('mw30-2-plate');

  // 4. snap clip
  await newPart(); await settle();
  await cmd('hardware-clip');
  const C = await idAt(0); f = await feat(C); pcs = await pieces();
  ok(f.kind === 'clip' && (await bad()).length === 0, `Snap clip added (${f.name})`);
  ok((await hasField(C, 'hook')) && (await hasField(C, 'tip')) && !(await hasField(C, 'knuckles')) && !(await hasField(C, 'size')), 'Properties shows only the clip fields (hook, tip; no knuckles, no size)');
  const P2 = await verts(); let top = 0; for (let i = 0; i < P2.length; i += 3) if (P2[i] > 0.001) top = Math.max(top, P2[i + 1]);
  ok(near(top - 2, 1.5, 1e-3), `the hook overhang measures ${(top - 2).toFixed(4)} = 1.5 (peak ${top.toFixed(4)} over the beam top 2)`);
  const txt = await panelText();
  ok(/strain at the root 1\.125 %/.test(txt), 'the read-out: ' + await notes());
  ok(await page.locator('[data-props] [data-hardware-strain]').first().getAttribute('data-hardware-strain').then((v) => near(+v, 1.125, 1e-9)), 'strain data = 1.125');
  ok(/not a design check/.test(txt) && /We ship no material numbers/.test(txt), 'Properties says it is a first estimate and ships no material numbers');
  await setField(C, 'allow', 1);
  ok(/passes the allowed 1 %/.test(await panelText()), 'a typed allowed strain of 1 % is passed: ' + ((await panelText()).match(/The strain[^.]*\./) || [''])[0]);
  await shot('mw30-3-clip');
  await page.locator('[data-props] input[type="checkbox"]').first().check(); await settle();
  pcs = await pieces();
  ok(pcs.length === 2 && (await bad()).length === 0, 'with catch: a second piece (' + pcs.length + ')');
  ok(/Catch slot 20\.\d+ x 6\.4 mm/.test(await panelText()) || /Catch slot [\d.]+ x 6\.4 mm/.test(await panelText()), 'the slot is 6.4 wide: the hook 6 plus twice the clearance 0.2: ' + await notes());
  await shot('mw30-4-clip-catch');

  // 5. hinge printed in place
  await newPart(); await settle();
  await cmd('hardware-hinge');
  const Hh = await idAt(0); f = await feat(Hh);
  ok(f.kind === 'hinge' && f.mode === 'inplace' && (await bad()).length === 0, `Hinge added (${f.name}): ${f.length} x ${f.width}, thickness ${f.thick}, ${f.knuckles} knuckles, pin ${f.pin}, clearance ${f.clearance}`);
  ok((await hasField(Hh, 'knuckles')) && (await hasField(Hh, 'pin')) && !(await hasField(Hh, 'hook')) && !(await hasField(Hh, 'size')), 'Properties shows only the hinge fields');
  let sg = await shellsAndGap(); let chk = await printCheck();
  ok(chk.shells === 2 && sg.shells === 2, `print check: ${chk.shells} shells (${JSON.stringify(chk)})`);
  ok(near(sg.gap, 0.3, 0.001), `smallest gap between the two shells ${sg.gap.toFixed(5)} (0.3; facets make it up to 0.12 % smaller at facet middles, measured vertex to vertex here)`);
  await shot('mw30-5-hinge');
  await setField(Hh, 'clearance', 0);
  ok(/clearance above zero/.test((await bad()).join()), 'clearance 0 printed in place is refused in words: ' + (await bad()).join());
  await setField(Hh, 'clearance', 0.3);

  // 6. separate pin
  await selectBy('separate', 'separate');
  sg = await shellsAndGap(); chk = await printCheck();
  ok(chk.shells === 3 && sg.shells === 3 && (await bad()).length === 0, `separate pin: ${chk.shells} shells`);
  pcs = await pieces(); const pin = pcs.reduce((a, q) => (q.vol < a.vol ? q : a));
  ok(near(pin.hi[1] - pin.lo[1], 3, 1e-3), `pin diameter ${(pin.hi[1] - pin.lo[1]).toFixed(4)} = bore 3.6 less twice 0.3`);
  ok(/bore 3\.6 mm for a pin of 3 mm, 3 separate pieces/.test(await panelText()), 'Properties: ' + await notes());
  await shot('mw30-6-hinge-pin');
  await selectBy('inplace', 'inplace');

  // 7. parameter, undo, suppress, save and open
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'L', expr: '80' }], links: [{ target: id + '.length', expr: 'L' }] }; PP.applyPartParams(p); }); }, Hh);
  await settle(); pcs = await pieces();
  ok((await feat(Hh)).length === 80 && near(pcs[0].hi[0] - pcs[0].lo[0], 80, 1e-3), 'a parameter drives the length (80): the solid follows');
  await pc(() => { window.partcraft.part.params.vars[0].expr = '70'; }); await pc(async () => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); PP.applyPartParams(window.partcraft.part); window.partcraft.rebuild && window.partcraft.rebuild(); }); await settle();
  pcs = await pieces();
  ok(near(pcs[0].hi[0] - pcs[0].lo[0], 70, 1e-3), 'the parameter changed to 70: the solid follows (' + (pcs[0].hi[0] - pcs[0].lo[0]).toFixed(3) + ')');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await bad()).length === 0, 'Ctrl+Z: still builds, length ' + (await feat(Hh)).length);
  await page.keyboard.press('Control+y'); await settle();
  await setProps(Hh, { suppressed: true }); await settle();
  ok((await pieces()).length === 0, 'suppressed: nothing built');
  await setProps(Hh, { suppressed: false }); await settle();
  ok((await pieces()).length === 2, 'back: two shells');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 8 && file.features[0].type === 'hardware' && file.features[0].kind === 'hinge', `saved as file version ${file.version}`);
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'hinge.partcraft.json'), saved); await settle();
  ok((await pieces()).length === 2 && (await bad()).length === 0 && (await feat(Hh)).kind === 'hinge', 'opened again: the hinge, two shells');

  // 8. STL holds every piece
  const ex = await pc(async () => {
    const E = await import('/assets/apps/partcraft/dev/export.js');
    const m = window.partcraft.regen.mesh, buf = E.stlBinary(m, 'hinge'), n = new DataView(buf.buffer ?? buf).getUint32(80, true);
    return { tris: n, expect: m.indices.length / 3 };
  });
  ok(ex.tris === ex.expect && ex.tris > 100, `STL holds the whole mesh (both shells): ${ex.tris} triangles`);
  await setProps(Hh, { mode: 'separate' }); await settle();
  const ex2 = await pc(async () => { const E = await import('/assets/apps/partcraft/dev/export.js'); const m = window.partcraft.regen.mesh, buf = E.stlBinary(m, 'h'); return { tris: new DataView(buf.buffer ?? buf).getUint32(80, true), expect: m.indices.length / 3 }; });
  ok(ex2.tris === ex2.expect && (await shellsAndGap()).shells === 3, `separate pin: STL ${ex2.tris} triangles, 3 shells`);

  // 9. MW.91 knob
  console.log('\n== MW.91 knob');
  await newPart(); await settle();
  await cmd('hardware-knob');
  const Kn = await idAt(0); f = await feat(Kn);
  ok(f.kind === 'knob' && f.grip === 'round' && f.size === 20 && (await bad()).length === 0, `Knob added (${f.name}) with no error`);
  ok((await hasField(Kn, 'size')) && (await hasField(Kn, 'bore')) && (await hasField(Kn, 'boreDepth')) && !(await hasField(Kn, 'flutes')) && !(await hasField(Kn, 'lobes')) && !(await hasField(Kn, 'flat')) && !(await hasField(Kn, 'hook')) && !(await hasField(Kn, 'knuckles')) && !(await hasField(Kn, 'skirtH')) && !(await hasField(Kn, 'setH')), 'Properties shows only the knob fields: no flutes, lobes, flat, skirt height or set screw height yet');
  await selectBy('fluted', 'fluted');
  ok((await hasField(Kn, 'flutes')) && (await hasField(Kn, 'fluteD')) && !(await hasField(Kn, 'lobes')) && !(await hasField(Kn, 'pointW')), 'Fluted grip shows its own fields (flutes, depth) and not the lobes or the pointer');
  await selectBy('fluted', 'lobed');
  ok((await hasField(Kn, 'lobes')) && !(await hasField(Kn, 'flutes')), 'Lobed grip shows lobes only');
  await selectBy('fluted', 'pointer');
  ok((await hasField(Kn, 'pointW')) && (await hasField(Kn, 'pointH')) && !(await hasField(Kn, 'lobes')), 'Pointer grip shows the line width and height');
  await selectBy('fluted', 'round');
  await selectBy('hex', 'd');
  ok((await hasField(Kn, 'flat')), 'a D shaft shows the flat field');
  await selectBy('hex', 'round');
  ok(!(await hasField(Kn, 'flat')), 'a round shaft does not');
  await setField(Kn, 'clearance', 0);
  pcs = await pieces();
  const exactV = Math.PI * 100 * 12 - Math.PI * 9 * 8;
  ok(pcs.length === 1 && near(pcs[0].vol / exactV, 1, 0.005), `round knob 20 x 12, bore 6 x 8: volume ${pcs[0].vol.toFixed(2)} vs closed form ${exactV.toFixed(2)} (${(100 * (pcs[0].vol / exactV - 1)).toFixed(3)} %)`);
  let KP = await verts(); let bw = 0, bdp = 0; for (let i = 0; i < KP.length; i += 3) { const d = Math.hypot(KP[i], KP[i + 2]); if (d < 4) { bw = Math.max(bw, d); if (d > 2.9) bdp = Math.max(bdp, KP[i + 1]); } }
  ok(near(2 * bw, 6, 1e-3) && near(bdp, 8, 1e-3), `the bore measures ${(2 * bw).toFixed(4)} across and ${bdp.toFixed(3)} deep`);
  ok(/Least wall between the hole and the grip 7 mm/.test(await panelText()), 'read-out: ' + await notes());
  await shot('mw91-1-round');
  // D bore
  await selectBy('hex', 'd'); await setField(Kn, 'flat', 4.5); await setField(Kn, 'clearance', 0.1);
  KP = await verts(); let rmax = 0, xmin = 1e9, xfl = -1e9;
  for (let i = 0; i < KP.length; i += 3) { const d = Math.hypot(KP[i], KP[i + 2]); if (d < 4 && KP[i + 1] < 1e-6) { rmax = Math.max(rmax, d); xmin = Math.min(xmin, KP[i]); if (Math.abs(KP[i] - 1.5) < 0.2) xfl = Math.max(xfl, KP[i]); } }
  ok(near(2 * rmax, 6.2, 1e-3), `D bore: across the round part ${(2 * rmax).toFixed(4)} = 6.2`);
  ok(near(xfl - xmin, 4.6, 0.02), `D bore: flat to far side ${(xfl - xmin).toFixed(4)} = 4.6 (facet error on the round side)`);
  ok(/4\.6 mm from the far side|flat is 4\.6 mm/.test(await panelText()), 'the panel says the flat is 4.6 from the far side');
  await shot('mw91-2-d');
  // hex bore
  await selectBy('hex', 'hex'); await setField(Kn, 'bore', 5); await setField(Kn, 'clearance', 0.15);
  KP = await verts(); let hx = [1e9, -1e9]; for (let i = 0; i < KP.length; i += 3) if (Math.hypot(KP[i], KP[i + 2]) < 4 && KP[i + 1] < 1e-6) hx = [Math.min(hx[0], KP[i]), Math.max(hx[1], KP[i])];
  ok(near(hx[1] - hx[0], 5.3, 1e-3), `hex bore: ${(hx[1] - hx[0]).toFixed(4)} across flats = 5 + 2 x 0.15`);
  await setField(Kn, 'bore', 6); await setField(Kn, 'clearance', 0); await selectBy('hex', 'round');
  // fluted
  await selectBy('fluted', 'fluted');
  KP = await verts(); const ring = []; for (let i = 0; i < KP.length; i += 3) if (KP[i + 1] > 11.999) ring.push({ a: Math.atan2(KP[i + 2], KP[i]), r: Math.hypot(KP[i], KP[i + 2]) });
  ring.sort((u, w) => u.a - w.a); let dips = 0, inDip = false; for (const q of ring) { const low = q.r < 9.9; if (low && !inDip) dips++; inDip = low; } if (ring.length && ring[0].r < 9.9 && inDip) dips--;
  ok(dips === 12, `fluted: ${dips} scallops counted (12 flutes, 1 deep)`);
  ok(/Least wall between the hole and the grip 6 mm/.test(await panelText()), 'fluted read-out wall = (20 - 6) / 2 - 1 = 6: ' + await notes());
  await shot('mw91-3-fluted');
  await setField(Kn, 'bore', 19);
  const wr = (await bad()).join();
  ok(/wall between the hole and the grip is only/.test(wr), 'a bore of 19 in a 20 knob is refused in words: ' + wr);
  ok(/wall between the hole and the grip is only/.test(await page.evaluate(() => document.body.innerText)), 'the refusal is shown on the page');
  await setField(Kn, 'bore', 6);
  await selectBy('fluted', 'round');
  // set screw
  await selectBy('typed', 'tap'); await setField(Kn, 'setH', 4);
  const noHole = (await pieces())[0].vol;
  KP = await verts(); const hv = []; for (let i = 0; i < KP.length; i += 3) if (KP[i] > 2.5 && Math.hypot(KP[i + 1] - 4, KP[i + 2]) < 1.3 && KP[i + 1] < 6) hv.push([KP[i], KP[i + 1], KP[i + 2]]);
  const sext = Math.max(...hv.map((p) => p[1])) - Math.min(...hv.map((p) => p[1]));
  ok(hv.length > 8 && near(sext, 2.5, 0.01) && hv.some((p) => near(Math.hypot(p[0], p[2]), 3, 1e-3)), `set screw M3 tap at height 4: a ${sext.toFixed(3)} hole reaches the bore wall`);
  await shot('mw91-4-setscrew');
  await selectBy('hex', 'd'); await setField(Kn, 'flat', 4.5); await setField(Kn, 'clearance', 0.1);
  KP = await verts(); const fv = []; for (let i = 0; i < KP.length; i += 3) if (Math.abs(KP[i] - 1.5) < 1e-6 && Math.hypot(KP[i + 1] - 4, KP[i + 2]) < 1.3) fv.push(KP[i]);
  ok(fv.length > 4, `on the D bore the set screw hole opens in the flat plane (${fv.length} vertices at x = 1.5, square to the flat)`);
  await setField(Kn, 'clearance', 0); await selectBy('hex', 'round');
  // refusals
  await setField(Kn, 'boreDepth', 11.5);
  ok(/deeper than the knob/.test((await bad()).join()), 'a bore too deep is refused in words: ' + (await bad()).join());
  await setField(Kn, 'boreDepth', 8);
  await setField(Kn, 'setH', 9);
  ok(/above the end of the shaft hole/.test((await bad()).join()), 'a set screw above the bore depth is refused: ' + (await bad()).join());
  await setField(Kn, 'setH', 4);
  ok((await bad()).length === 0, 'back to a valid knob');
  // parameter, undo, suppress, save, reopen, STL, Add onto a panel
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'D', expr: '30' }], links: [{ target: id + '.size', expr: 'D' }] }; PP.applyPartParams(p); }); }, Kn);
  await settle(); pcs = await pieces();
  ok((await feat(Kn)).size === 30 && near(pcs[0].hi[0] - pcs[0].lo[0], 30, 1e-3), 'a parameter drives the diameter (30): the solid follows');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await bad()).length === 0, 'Ctrl+Z: still builds, diameter ' + (await feat(Kn)).size);
  await page.keyboard.press('Control+y'); await settle();
  await setProps(Kn, { suppressed: true }); await settle();
  ok((await pieces()).length === 0, 'suppressed: nothing built');
  await setProps(Kn, { suppressed: false }); await settle();
  ok((await pieces()).length === 1, 'back: one shell');
  const ksaved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const kfile = JSON.parse(ksaved);
  ok(kfile.version === 8 && kfile.features[0].kind === 'knob' && kfile.features[0].setScrew === 'tap', `saved as file version ${kfile.version} with the knob`);
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'knob.partcraft.json'), ksaved); await settle();
  ok((await pieces()).length === 1 && (await bad()).length === 0 && (await feat(Kn)).kind === 'knob' && (await feat(Kn)).setScrew === 'tap', 'opened again: the knob and its set screw hole');
  const kex = await pc(async () => { const E = await import('/assets/apps/partcraft/dev/export.js'); const m = window.partcraft.regen.mesh, buf = E.stlBinary(m, 'knob'); return { tris: new DataView(buf.buffer ?? buf).getUint32(80, true), expect: m.indices.length / 3 }; });
  ok(kex.tris === kex.expect && kex.tris > 100, `STL export holds the knob: ${kex.tris} triangles`);
  const panel = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Panel'); const s = S.newSketch(); S.addRect(s, [0, 0], [60, 40]); S.addCircle(s, [30, 20], 3);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 3 });
    P.addFeature(part, 'hardware', { kind: 'knob', plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [30, 20], clearance: 0 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'panel.partcraft.json'), panel); await settle();
  ok((await bad()).length === 0 && (await pieces()).length === 1, 'Add onto a panel (over its shaft hole) joins it: ' + (await pieces()).length + ' shell');
  await shot('mw91-5-panel');

  // 10. MW.92 corner bracket (local frame on the top plane: x = world x, y = -world z, width = world y)
  console.log('\n== MW.92 corner bracket');
  await newPart(); await settle();
  await cmd('hardware-bracket');
  const Br = await idAt(0); f = await feat(Br);
  ok(f.kind === 'bracket' && f.legA === 40 && f.width === 20 && f.thick === 3 && (await bad()).length === 0, `Corner bracket added (${f.name}) with no error`);
  const kinds5 = await page.$$eval('[data-props] select option[value="bracket"]', (o) => o.map((x) => x.textContent.trim()));
  ok(kinds5.join() === 'Corner bracket', 'Properties: Kind shows Corner bracket');
  ok((await hasField(Br, 'legA')) && (await hasField(Br, 'legB')) && (await hasField(Br, 'corner')) && (await hasField(Br, 'holesA')) && (await hasField(Br, 'first')) && !(await hasField(Br, 'slot')) && !(await hasField(Br, 'gussetT')) && !(await hasField(Br, 'hook')) && !(await hasField(Br, 'knuckles')) && !(await hasField(Br, 'size')) && !(await hasField(Br, 'flutes')), 'Properties shows only the bracket fields (no hook, knuckles, size, flutes; slot and gusset fields wait for their choice)');
  await setField(Br, 'holesA', 0); await setField(Br, 'holesB', 0);
  pcs = await pieces();
  ok(pcs.length === 1 && near(pcs[0].vol / 4620, 1, 0.005), `40 x 40, width 20, thick 3, no holes: volume ${pcs[0].vol.toFixed(3)} vs (40*3 + 37*3)*20 = 4620`);
  ok(near(pcs[0].hi[0] - pcs[0].lo[0], 40, 1e-3) && near(pcs[0].hi[1] - pcs[0].lo[1], 20, 1e-3) && near(pcs[0].hi[2] - pcs[0].lo[2], 40, 1e-3), 'outside 40 x 40 x 20, lying on its side');
  await shot('mw92-1-plain');
  // holes
  await setField(Br, 'holesA', 2); await setField(Br, 'holesB', 2);
  ok((await bad()).length === 0 && (await pieces()).length === 1, 'two M4 clearance holes per leg build, one shell');
  const holesAttr = await page.getAttribute('[data-bracket-holes]', 'data-bracket-holes');
  const readHoles = Object.fromEntries(holesAttr.split(',').map((x) => x.split(':')).map(([k, v]) => [k, +v]));
  ok(Object.keys(readHoles).length === 4 && near(readHoles.A1, 10, 1e-6) && near(readHoles.A2, 30.25, 1e-6), 'the read-out lists A1 10, A2 30.25, B1, B2 from the inside corner: ' + holesAttr);
  let BP = await verts();   // [x, -z, y] -> local
  const loc = (i) => [BP[i], -BP[i + 2], BP[i + 1]];
  const ringsA = []; for (let i = 0; i < BP.length; i += 3) { const p = loc(i); if (near(p[1], 0, 1e-6) && p[0] > 4 && Math.abs(p[2] - 10) < 2.3) ringsA.push(p[0]); }
  ringsA.sort((u, w) => u - w);
  const gA = []; for (const x of ringsA) { const l = gA[gA.length - 1]; if (l && x - l.hi < 3) l.hi = x; else gA.push({ lo: x, hi: x }); }
  ok(gA.length === 2 && gA.every((g) => near(g.hi - g.lo, 4.5, 1e-3)), 'leg A: two holes measured 4.5 across: ' + gA.map((g) => (g.hi - g.lo).toFixed(4)));
  ok(gA.every((g, i) => near((g.lo + g.hi) / 2 - 3, [10, 30.25][i], 1e-3)), 'leg A centres from the inside corner match the read-out: ' + gA.map((g) => ((g.lo + g.hi) / 2 - 3).toFixed(3)));
  const ringsB = []; for (let i = 0; i < BP.length; i += 3) { const p = loc(i); if (near(p[0], 0, 1e-6) && p[1] > 4 && Math.abs(p[2] - 10) < 2.3) ringsB.push(p[1]); }
  ringsB.sort((u, w) => u - w);
  const gB = []; for (const x of ringsB) { const l = gB[gB.length - 1]; if (l && x - l.hi < 3) l.hi = x; else gB.push({ lo: x, hi: x }); }
  ok(gB.length === 2 && gB.every((g, i) => near(g.hi - g.lo, 4.5, 1e-3) && near((g.lo + g.hi) / 2 - 3, [readHoles.B1, readHoles.B2][i], 1e-3)), 'leg B: two holes of 4.5 at the read-out places: ' + gB.map((g) => ((g.lo + g.hi) / 2 - 3).toFixed(3)));
  await shot('mw92-2-holes');
  // countersunk and slot
  await selectBy('plain', 'countersunk');
  BP = await verts();
  const across = (yy) => { const xs = []; for (let i = 0; i < BP.length; i += 3) { const p = loc(i); if (near(p[1], yy, 1e-6) && p[0] > 4 && p[0] < 20 && Math.abs(p[2] - 10) < 4.5) xs.push(p[0]); } return xs.length ? Math.max(...xs) - Math.min(...xs) : 0; };
  ok((await bad()).length === 0 && near(across(3), 8, 1e-3) && near(across(0), 4.5, 1e-3), `countersunk: the cone opens on the inside face (${across(3).toFixed(3)} across) and is 4.5 on the outside (${across(0).toFixed(3)})`);
  await shot('mw92-3-countersunk');
  await selectBy('countersunk', 'slot'); await setField(Br, 'slot', 8);
  BP = await verts(); const sx = []; for (let i = 0; i < BP.length; i += 3) { const p = loc(i); if (near(p[1], 0, 1e-6) && p[0] > 4 && p[0] < 20 && Math.abs(p[2] - 10) < 2.3) sx.push(p[0]); }
  ok((await bad()).length === 0 && near(Math.max(...sx) - Math.min(...sx), 12.5, 1e-3), `slot 8: ${(Math.max(...sx) - Math.min(...sx)).toFixed(4)} = 8 + 4.5 end to end`);
  await shot('mw92-4-slot');
  await selectBy('slot', 'plain');
  // gusset
  await selectBy('none', 'middle');
  const gm = (await bad()).join();
  ok(/gusset covers leg A hole 1/.test(gm), 'a middle gusset over a hole is refused and names it: ' + gm);
  ok(/gusset covers leg A hole 1/.test(await page.evaluate(() => document.body.innerText)), 'the refusal is shown on the page');
  await setField(Br, 'holesA', 0); await setField(Br, 'holesB', 0);
  pcs = await pieces();
  const gv = 4620 + 0.5 * 22.2 * 22.2 * 3;
  ok((await bad()).length === 0 && pcs.length === 1 && near(pcs[0].vol / gv, 1, 0.001), `with no holes the middle gusset (3 thick) builds as one shell: volume ${pcs[0].vol.toFixed(2)} vs ${gv.toFixed(2)}`);
  await shot('mw92-5-gusset');
  await selectBy('middle', 'none');
  // corner 120
  await setField(Br, 'corner', 120);
  BP = await verts(); let far = null, ax = null;
  for (let i = 0; i < BP.length; i += 3) { const p = loc(i); if (near(p[2], 0, 1e-4) && near(Math.hypot(p[0], p[1]), 40, 1e-3) && p[1] > 1) far = p; if (near(p[2], 0, 1e-4) && near(p[0], 40, 1e-3) && near(p[1], 0, 1e-3)) ax = p; }
  const ang = far && ax ? Math.acos((far[0] * ax[0] + far[1] * ax[1]) / (Math.hypot(...far) * Math.hypot(...ax))) * 180 / Math.PI : NaN;
  ok((await bad()).length === 0 && near(ang, 120, 1e-2), `corner 120: the outside faces meet at ${ang.toFixed(4)} degrees`);
  await shot('mw92-6-corner120');
  await setField(Br, 'corner', 90);
  // refusal for a fillet too large, in words
  await setField(Br, 'fillet', 40);
  ok(/inside round is too big/.test((await bad()).join()), 'a fillet of 40 is refused in words: ' + (await bad()).join());
  await setField(Br, 'fillet', 0);
  // parameter, undo, suppress, save, reopen, STL, Add onto a plate
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'L', expr: '55' }], links: [{ target: id + '.legA', expr: 'L' }] }; PP.applyPartParams(p); }); }, Br);
  await settle(); pcs = await pieces();
  ok((await feat(Br)).legA === 55 && near(pcs[0].hi[0] - pcs[0].lo[0], 55, 1e-3), 'a parameter drives leg A (55): the solid follows');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await bad()).length === 0, 'Ctrl+Z: still builds, leg A ' + (await feat(Br)).legA);
  await page.keyboard.press('Control+y'); await settle();
  await setProps(Br, { suppressed: true }); await settle();
  ok((await pieces()).length === 0, 'suppressed: nothing built');
  await setProps(Br, { suppressed: false }); await settle();
  ok((await pieces()).length === 1, 'back: one shell');
  await setProps(Br, { holesA: 2, holesB: 2, holeShape: 'countersunk' }); await settle();
  const bsaved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const bfile = JSON.parse(bsaved);
  ok(bfile.version === 8 && bfile.features[0].kind === 'bracket' && bfile.features[0].holeShape === 'countersunk', `saved as file version ${bfile.version} with the bracket`);
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'bracket.partcraft.json'), bsaved); await settle();
  ok((await pieces()).length === 1 && (await bad()).length === 0 && (await feat(Br)).kind === 'bracket' && (await feat(Br)).holeShape === 'countersunk', 'opened again: the bracket and its countersunk holes');
  const bex = await pc(async () => { const E = await import('/assets/apps/partcraft/dev/export.js'); const m = window.partcraft.regen.mesh, buf = E.stlBinary(m, 'bracket'); return { tris: new DataView(buf.buffer ?? buf).getUint32(80, true), expect: m.indices.length / 3 }; });
  ok(bex.tris === bex.expect && bex.tris > 100, `STL export holds the bracket: ${bex.tris} triangles`);
  const bplate = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Plate'); const s = S.newSketch(); S.addRect(s, [0, 0], [80, 60]);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 4 });
    P.addFeature(part, 'hardware', { kind: 'bracket', plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [30, 10] });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'bplate.partcraft.json'), bplate); await settle();
  ok((await bad()).length === 0 && (await pieces()).length === 1, 'Add onto a plate joins it: ' + (await pieces()).length + ' shell');
  await shot('mw92-7-plate');

  // 11. MW.93 wall hook (local frame on the top plane: x = world x out from the wall, y = -world z up the plate, width = world y)
  console.log('\n== MW.93 wall hook');
  await newPart(); await settle();
  await cmd('hardware-hook');
  const Hk = await idAt(0); f = await feat(Hk);
  ok(f.kind === 'hook' && f.plateH === 60 && f.width === 25 && f.thick === 4 && f.reach === 30 && f.hookShape === 'j' && (await bad()).length === 0, `Wall hook added (${f.name}) with no error`);
  ok((await page.$$eval('[data-props] select option[value="hook"]', (o) => o.map((x) => x.textContent.trim()))).join() === 'Wall hook', 'Properties: Kind shows Wall hook');
  const opts = await page.$$eval('[data-props] select option[value="u"]', (o) => o.map((x) => x.textContent.trim()));
  ok(opts.join() === 'U: closed loop back to the plate', 'Hook shape offers J and U: ' + opts.join());
  ok((await hasField(Hk, 'plateH')) && (await hasField(Hk, 'reach')) && (await hasField(Hk, 'bend')) && (await hasField(Hk, 'tipH')) && (await hasField(Hk, 'lip')) && (await hasField(Hk, 'opening')) && !(await hasField(Hk, 'hole')) && !(await hasField(Hk, 'legA')) && !(await hasField(Hk, 'knuckles')) && !(await hasField(Hk, 'size')), 'J shows only the hook fields (lip yes, typed hole no)');
  await shot('mw93-1-j');
  await setField(Hk, 'holes', 1);
  const ro = async () => ({ open: +(await page.getAttribute('[data-hook-opening]', 'data-hook-opening')), overall: (await page.getAttribute('[data-hook-overall]', 'data-hook-overall')).split(',').map(Number), vol: +(await page.getAttribute('[data-hook-volume]', 'data-hook-volume')) });
  let R1 = await ro(); pcs = await pieces();
  const lc = (A, i) => [A[i], -A[i + 2], A[i + 1]];
  let HV = await verts(); const tipInside = (() => { let m = 1e9, fr = -1e9; for (let i = 0; i < HV.length; i += 3) { const p = lc(HV, i); if (p[1] > 30 && p[0] > 10) m = Math.min(m, p[0]); if (p[1] > 45 && p[1] < 58 && p[0] < 6) fr = Math.max(fr, p[0]); } return m - fr; })();
  ok(pcs.length === 1 && near(tipInside, R1.open, 1e-3) && near(R1.open, 26, 1e-9), `one shell; the opening measures ${tipInside.toFixed(4)} = the read-out ${R1.open}`);
  ok(near(pcs[0].vol / R1.vol, 1, 0.01), `volume ${pcs[0].vol.toFixed(2)} within 1 % of the closed form ${R1.vol.toFixed(2)} (${(100 * (pcs[0].vol / R1.vol - 1)).toFixed(3)} %)`);
  ok(near(pcs[0].hi[1] - pcs[0].lo[1], 25, 1e-3) && near(pcs[0].hi[0] - pcs[0].lo[0], R1.overall[0], 1e-3) && near(pcs[0].hi[2] - pcs[0].lo[2], 60, 1e-3), `overall ${R1.overall.map((x) => x.toFixed(2)).join(' x ')} as read, 60 high, lying on its side`);
  // two holes, both countersunk on the front
  await setField(Hk, 'holes', 2);
  HV = await verts();
  const spanAt = (xv, yc, Rr) => { const ys = []; for (let i = 0; i < HV.length; i += 3) { const p = lc(HV, i); if (near(p[0], xv, 1e-6) && Math.abs(p[1] - yc) < Rr + 0.2 && Math.abs(p[2] - 12.5) < Rr + 0.2) ys.push(p[1]); } return ys.length ? Math.max(...ys) - Math.min(...ys) : 0; };
  ok((await bad()).length === 0 && (await pieces()).length === 1 && near(spanAt(0, 54.8, 2.25), 4.5, 1e-3) && near(spanAt(0, 5.2, 2.25), 4.5, 1e-3) && near(spanAt(4, 54.8, 4), 8, 1e-3) && near(spanAt(4, 5.2, 4), 8, 1e-3), `two holes, one above and one below the arm: 4.5 through, countersunk 8 on the front (${spanAt(4, 54.8, 4).toFixed(3)}, ${spanAt(4, 5.2, 4).toFixed(3)})`);
  await shot('mw93-2-two-holes');
  // lip
  await setField(Hk, 'lip', 2);
  R1 = await ro(); HV = await verts(); let lipX = 1e9; for (let i = 0; i < HV.length; i += 3) { const p = lc(HV, i); if (p[1] > 30 && p[0] > 10) lipX = Math.min(lipX, p[0]); }
  ok((await bad()).length === 0 && near(R1.open, 24, 1e-9) && near(lipX - 4, 24, 1e-3), `lip 2: the read-out opening is ${R1.open}, measured ${(lipX - 4).toFixed(4)}`);
  await shot('mw93-3-lip');
  await setField(Hk, 'lip', 22);
  const lm = (await bad()).join();
  ok(/opening between the plate and the tip is 4 mm, under the least opening of 5 mm/.test(lm) && /opening between the plate/.test(await page.evaluate(() => document.body.innerText)), 'a lip of 22 is refused in words, on the page too: ' + lm);
  await setField(Hk, 'lip', 0);
  // U
  await selectBy('j', 'u');
  ok((await bad()).length === 0 && (await pieces()).length === 1 && !(await hasField(Hk, 'lip')), 'U: one shell, the lip field is gone');
  HV = await verts(); const meets = (y) => { for (let i = 0; i < HV.length; i += 3) { const p = lc(HV, i); if (near(p[0], 4, 1e-6) && near(p[1], y, 1e-6)) return true; } return false; };
  ok(meets(41) && meets(47), 'U: the loop returns to the plate (top bar meets its front face at 41 and 47)');
  await shot('mw93-4-u');
  await setField(Hk, 'tipH', 30);
  const um = (await bad()).join();
  ok(/Hole 1 \(above the arm\) is inside the loop's shadow/.test(um) && /Hole 1 \(above the arm\)/.test(await page.evaluate(() => document.body.innerText)), 'a loop that shadows hole 1 is refused and names it: ' + um);
  await setField(Hk, 'tipH', 20);
  const pcc = await printCheck();
  ok(pcc.ok && pcc.shells === 1 && pcc.problems.length === 0, 'print check on the mesh as built: ' + JSON.stringify(pcc));
  const pcz = await pc(async () => { const P3 = await import('/assets/apps/partcraft/dev/print3d.js'); const m = window.partcraft.regen.mesh, pos = new Float32Array(m.positions.length); for (let i = 0; i < pos.length; i += 3) { pos[i] = m.positions[i]; pos[i + 1] = -m.positions[i + 2]; pos[i + 2] = m.positions[i + 1]; } const r = P3.printCheck({ positions: pos, indices: m.indices, colors: null }, {}); return { ok: r.ok, shells: r.shells, overhang: r.overhangArea, area: r.area, warn: r.warnings.map((w) => w.kind), problems: r.problems.map((p) => p.kind) }; });
  ok(pcz.ok && pcz.shells === 1 && !pcz.warn.includes('overhang') && pcz.problems.length === 0, `print check with the width standing up: ${JSON.stringify(pcz)}`);
  await selectBy('u', 'j');
  // parameter, undo, suppress, save, reopen, STL, Add onto a plate
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'R', expr: '45' }], links: [{ target: id + '.reach', expr: 'R' }] }; PP.applyPartParams(p); }); }, Hk);
  await settle(); pcs = await pieces();
  ok((await feat(Hk)).reach === 45 && pcs[0].hi[0] - pcs[0].lo[0] > 49 && pcs[0].hi[0] - pcs[0].lo[0] < 50, `a parameter drives the reach (45): out from the wall ${(pcs[0].hi[0] - pcs[0].lo[0]).toFixed(3)}`);
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await bad()).length === 0, 'Ctrl+Z: still builds, reach ' + (await feat(Hk)).reach);
  await page.keyboard.press('Control+y'); await settle();
  await setProps(Hk, { suppressed: true }); await settle();
  ok((await pieces()).length === 0, 'suppressed: nothing built');
  await setProps(Hk, { suppressed: false }); await settle();
  ok((await pieces()).length === 1, 'back: one shell');
  const hsaved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const hfile = JSON.parse(hsaved);
  ok(hfile.version === 8 && hfile.features[0].kind === 'hook' && hfile.features[0].reach === 45, `saved as file version ${hfile.version} with the hook`);
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'hook.partcraft.json'), hsaved); await settle();
  ok((await pieces()).length === 1 && (await bad()).length === 0 && (await feat(Hk)).kind === 'hook' && (await feat(Hk)).reach === 45, 'opened again: the hook with its reach 45');
  const hex = await pc(async () => { const E = await import('/assets/apps/partcraft/dev/export.js'); const m = window.partcraft.regen.mesh, buf = E.stlBinary(m, 'hook'); return { tris: new DataView(buf.buffer ?? buf).getUint32(80, true), expect: m.indices.length / 3 }; });
  ok(hex.tris === hex.expect && hex.tris > 100, `STL export holds the hook: ${hex.tris} triangles`);
  const hplate = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Plate'); const s = S.newSketch(); S.addRect(s, [0, 0], [80, 60]);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 4 });
    P.addFeature(part, 'hardware', { kind: 'hook', plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [30, 10] });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'hplate.partcraft.json'), hplate); await settle();
  ok((await bad()).length === 0 && (await pieces()).length === 1, 'Add onto a plate joins it: ' + (await pieces()).length + ' shell');
  await shot('mw93-5-plate');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
