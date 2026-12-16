#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware.mjs — 0.13 MW.30 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Printed hardware from the Features > More menu: the three kinds, only that kind's fields in Properties; standoff hex 8 x 12 with an M3 hole
 * (sizes and volume), a 9 mm hole in an 8 mm body refused in words; flange 14 x 2 and stud 3 x 4, Add onto a plate joins it; snap clip 20 x 6 x 2 hook 1.5
 * (overhang, strain read-out 1.125 %, with catch a second piece, the slot); hinge 60 x 25 x 3, 5 knuckles, pin 3, clearance 0.3 printed in place
 * (print check 2 shells, smallest gap) and with a separate pin (3 shells); a parameter, Ctrl+Z, suppress, Save (version 8), open again; STL holds every piece.
 * MW.187: cable clip, magnet pocket on a clicked face with its wall read-out and ring, honeycomb panel, open box, reload and edit from the history.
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

// MW.468 Keep placing: the brief's five steps by real clicks. Alone: browser-hardware.mjs --keep
async function keepPlacing() {
  console.log('\n== MW.468 Keep placing');
  await newPart(); await settle();
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Lid'), sk = S.newSketch(); S.addRect(sk, [-50, -30], [50, 30]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 8 });
    window.partcraft.openText(P.toJSON(part), 'Lid.partcraft.json');
  });
  await settle();
  const run = () => pc(() => ({ n: window.partcraft.part.features.filter((f) => f.type === 'hardware' || f.type === 'hole').map((f) => ({ ...f })), status: document.querySelector('[data-keep-prompt]')?.textContent || '', panel: !!document.querySelector('[data-keep-done]'), head: document.querySelector('[data-props]')?.closest('section, aside')?.querySelector('h2, h3')?.textContent || '' }));
  const statusLine = () => h.statusText();
  const clickTop = async (x, z) => { const [px, py] = await toPage([x, 8, z]); await page.mouse.move(px, py); await page.mouse.click(px, py); await settle(); };
  /** The radius of the pocket at (x, z), measured on the built mesh: the farthest corner of its cylinder wall below the face. */
  const radiusAt = async (x, z) => { const v = await verts(); let r = 0; for (let i = 0; i < v.length; i += 3) { const d = Math.hypot(v[i] - x, v[i + 2] - z); if (d < 8 && v[i + 1] < 7.999 && v[i + 1] > 0.001) r = Math.max(r, d); } return r; };
  const menu = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
  await page.keyboard.press('Escape');
  // 1
  await menu('keep-place-hardware');
  ok(await pc(() => document.querySelector('[data-cmd="keep-place-hardware"]').getAttribute('aria-checked') === 'true'), 'the More menu shows Keep placing ticked');
  await menu('hardware-magnetpocket');
  let s = await run();
  ok(s.panel && s.n.length === 0, 'Magnet pocket with Keep placing on: nothing is made yet, the panel has Done: ' + (await statusLine()));
  const dia = () => page.locator('[data-props]').getByLabel(/^Magnet diameter/);
  await dia().fill('6'); await dia().press('Enter'); await settle();
  const spots = [[-30, -15], [30, -15], [-30, 15], [30, 15]];
  for (const [x, z] of spots) await clickTop(x, z);
  s = await run();
  ok(s.n.length === 4 && s.n.every((f) => f.kind === 'magnetpocket' && f.magnetD === 6) && (await bad()).length === 0, 'four clicks: four pockets, all 6 mm');
  ok(/^4 placed\. Click the next spot, or Done\./.test(await statusLine()), 'the prompt counts: ' + (await statusLine()));
  const names = await page.$$eval('.pc-node', (n) => n.map((x) => x.textContent.trim()).filter((x) => /Magnet pocket/.test(x)).length);
  ok(names === 4, 'four steps in the history');
  await shot('mw468-1-four');
  // 2
  await dia().fill('10'); await dia().press('Enter'); await settle();
  s = await run();
  ok(s.panel && s.n.length === 4 && s.n.every((f) => f.magnetD === 6), 'typing 10 changes nothing already placed');
  await clickTop(0, 0);
  s = await run();
  ok(s.n.length === 5 && s.n[4].magnetD === 10 && s.n.slice(0, 4).every((f) => f.magnetD === 6), 'the fifth is 10 mm, the first four stay 6');
  const radii = []; for (const [x, z] of [...spots, [0, 0]]) radii.push(+(await radiusAt(x, z)).toFixed(3));
  ok(radii.slice(0, 4).every((r) => near(r, 3.05, 0.02)) && near(radii[4], 5.05, 0.02), 'measured on the solid, radius (with 0.1 clearance on the diameter): ' + radii.join(', '));
  await shot('mw468-2-fifth');
  // 3
  await page.keyboard.press('Control+z'); await settle(); await page.waitForTimeout(400);
  s = await run();
  ok(s.n.length === 4 && s.panel && /^4 placed/.test(await statusLine()), 'Undo once: the fifth goes, the tool is still on: ' + (await statusLine()));
  await clickTop(-48.5, 0);
  s = await run();
  ok(s.n.length === 5 && s.panel && /breaks through the part\. 5 placed/.test(await statusLine()), 'at the edge the pocket says its usual warning and the tool stays on: ' + (await statusLine()));
  await page.keyboard.press('Control+z'); await settle(); await page.waitForTimeout(400);
  const well = page.locator('[data-props]').getByLabel(/^Glue well diameter/);
  await well.fill('20'); await well.press('Enter'); await settle();
  await clickTop(0, 0);
  s = await run();
  ok(s.n.length === 4 && s.panel && /^Not placed: .*4 placed/.test(await statusLine()), 'a refused piece is not placed, the reason is shown and the tool stays on: ' + (await statusLine()));
  await well.fill('0'); await well.press('Enter'); await settle();
  await clickTop(0, 0);
  s = await run();
  ok(s.n.length === 5 && /5 placed/.test(await statusLine()), 'the next click after a refusal places again');
  await page.click('[data-keep-done]'); await settle();
  s = await run();
  ok(!s.panel && s.n.length === 5 && /^Done: 5 placed/.test(await statusLine()), 'Done ends the tool: ' + (await statusLine()));
  // Enter and Esc end too
  await menu('hardware-standoff'); await page.locator('.pc-viewport canvas, [data-stage] canvas, canvas').first().focus().catch(() => {});
  ok((await run()).panel, 'Standoff arms through the same path');
  await page.keyboard.press('Enter'); await settle();
  ok(!(await run()).panel, 'Enter ends the run');
  await menu('hardware-magnetpocket'); await page.keyboard.press('Escape'); await settle();
  s = await run();
  ok(!s.panel && s.n.length === 5, 'Esc ends the run and keeps what was placed');
  // 5
  await menu('keep-place-hardware'); await menu('hardware-standoff');
  s = await run();
  ok(!s.panel && s.n.length === 6, 'Keep placing off: one piece and the tool ends, as before');
  await page.keyboard.press('Control+z'); await settle();
  // 4
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle();
  await clickTop(0, 18);
  const tick = page.locator('[data-props] input[data-keep-tick="hole"]');
  ok((await tick.count()) === 1 && !(await tick.isChecked()), 'a picked face offers Hole here with Keep placing');
  await tick.check(); await settle();
  s = await run();
  ok(s.panel && s.n.length === 5, 'ticking it arms Hole');
  await shot('mw468-4-hole-armed');
  const pick = async (sel, v) => {   // the property grid keeps the real controls behind its rows: set the control, as a choice does
    await pc(([sel, v]) => { const el = [...document.querySelectorAll('[data-props] select, .pc-side select, select')].find((x) => x.matches(sel) || [...x.options].some((o) => o.value === sel)); if (!el) throw new Error('no select ' + sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
    await settle();
  };
  await pick('insert', 'insert'); await pick('[data-hole-screw]', 'M3');
  await shot('mw468-4-hole-panel');
  await clickTop(-15, 0);
  await pick('[data-hole-screw]', 'M4');
  await clickTop(15, 0);
  s = await run();
  const holes = s.n.filter((f) => f.type === 'hole');
  ok(holes.length === 2 && holes.every((f) => f.kind === 'insert') && holes[0].screw === 'M3' && holes[1].screw === 'M4' && holes[1].d > holes[0].d && (await bad()).length === 0, `two Hole steps with their own sizes: ${holes.map((f) => f.screw + ' ' + f.d).join(', ')}`);
  ok(/2 placed/.test(await statusLine()), 'the wall warning and the count: ' + (await statusLine()));
  await shot('mw468-4-two-holes');
  await page.keyboard.press('Escape'); await settle();
  ok(!(await run()).panel, 'Esc ends Hole');
  await page.click('.pc-tools [data-cmd="hole"]'); await settle();
  ok((await run()).panel, 'with the tick on, the Hole button arms');
  await page.locator('[data-props] input[data-keep-tick="hole"]').click(); await settle();
  ok(!(await run()).panel && !(await pc(() => JSON.parse(localStorage.getItem('partcraft.settings')).keepPlaceHole)), 'unticking ends it and is remembered');
  const before = (await run()).n.length;
  await page.click('.pc-tools [data-cmd="hole"]'); await settle();
  ok(!(await run()).panel && (await run()).n.length === before, 'Keep placing off: the Hole button does what it did before: ' + (await statusLine()));
}

try {
  if (process.argv.includes('--keep')) await keepPlacing(); else {
  console.log('\n== MW.30 printed hardware');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart(); await settle();
  await page.click('.pc-tools [data-features-menu] summary');
  const heads = await page.$$eval('.pc-tools [data-features-menu] .pc-menu-list *', (b) => b.map((x) => x.textContent.trim()));
  ok(heads.includes('Printed hardware'), 'the Features > More menu has the heading Printed hardware');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.join() === 'Standoff,Snap clip,Hinge,Knob,Corner bracket,Wall hook,Ball bearing,Spline shaft,Cable clip,Magnet pocket,Honeycomb panel,Open box,Pipe clamp,Folding handle', 'menu lists: ' + items.join(', '));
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

  {   // its own scope
  let f, pcs;
  // ---- 0.14 MW.138: ball bearing printed in one piece, spline shaft and hub
  console.log('\n== MW.138 bearing and spline');
  const lc138 = (A, i) => [A[i], -A[i + 2], A[i + 1]];   // world (y up) back to the feature's frame (z up)
  const vol138 = async () => (await pieces()).reduce((a, q) => a + q.vol, 0);
  const gap138 = async (rp, zc, dBall) => { const V0 = await verts(); let ring = 1e9, ball = 0; for (let i = 0; i < V0.length; i += 3) { const p = lc138(V0, i); const d = Math.hypot(p[0] - rp, p[1], p[2] - zc); if (d <= dBall / 2 + 0.02) ball = Math.max(ball, d); else ring = Math.min(ring, d); } return ring - ball; };
  const ro138 = () => page.$eval('[data-props] [data-bearing-balls]', (e) => ({ balls: +e.dataset.bearingBalls, ball: +e.dataset.bearingBall, text: e.textContent })).catch(() => null);
  const zcheck = () => pc(async () => { const P3 = await import('/assets/apps/partcraft/dev/print3d.js'); const m = window.partcraft.regen.mesh, pos = new Float32Array(m.positions.length); for (let i = 0; i < pos.length; i += 3) { pos[i] = m.positions[i]; pos[i + 1] = -m.positions[i + 2]; pos[i + 2] = m.positions[i + 1]; } const r = P3.printCheck({ positions: pos, indices: m.indices, colors: null }, {}); return { ok: r.ok, shells: r.shells, overhang: Math.round(r.overhangArea), area: Math.round(r.area), warn: r.warnings.map((w) => w.kind), problems: r.problems.map((p) => p.kind) }; });
  await newPart(); await settle();
  await cmd('hardware-bearing');
  const Bg = await idAt(0); f = await feat(Bg);
  ok(f.kind === 'bearing' && f.bore === 8 && f.od === 40 && f.width === 12 && f.clearance === 0.3 && (await bad()).length === 0, `Ball bearing added (${f.name}): bore ${f.bore}, outside ${f.od}, width ${f.width}`);
  ok((await hasField(Bg, 'bore')) && (await hasField(Bg, 'od')) && (await hasField(Bg, 'balls')) && !(await hasField(Bg, 'knuckles')) && !(await hasField(Bg, 'size')), 'Properties shows only the bearing fields');
  ok(/Sizes are typed\. There is no table of standard bearings or splines\./.test(await panelText()), 'the panel says sizes are typed');
  pcs = await pieces();
  let ro138v = await ro138();
  ok(pcs.length === 9 && ro138v.balls === 7, `inner ring, outer ring and 7 balls: ${pcs.length} pieces; read-out: ${ro138v.text}`);
  let g = await gap138(12, 6, 9.6);
  ok(near(g, 0.3, 0.005), `measured gap round a ball ${g.toFixed(4)} = 0.3`);
  await shot('mw138-1-bearing');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('x'); await page.waitForTimeout(600);
  const secText = await page.evaluate(() => document.body.innerText);
  ok(/Section/i.test(secText), 'section view on (X)');
  await shot('mw138-2-section');
  await page.keyboard.press('x'); await page.waitForTimeout(300);
  await setField(Bg, 'clearance', 0.5);
  g = await gap138(12, 6, 9.6);
  ok((await bad()).length === 0 && near(g, 0.5, 0.005), `clearance 0.5: measured gap ${g.toFixed(4)}`);
  await setField(Bg, 'clearance', 0.3);
  await setField(Bg, 'balls', 6);
  pcs = await pieces(); ro138v = await ro138();
  const angles = pcs.filter((q) => q.hi[0] - q.lo[0] < 10).map((q) => Math.atan2(-(q.lo[2] + q.hi[2]) / 2, (q.lo[0] + q.hi[0]) / 2) * 180 / Math.PI).sort((a, b) => a - b);
  ok(pcs.length === 8 && ro138v.balls === 6 && angles.length === 6 && angles.slice(1).every((a, i) => near(a - angles[i], 60, 0.5)), `6 balls typed, evenly spaced: ${angles.map((a) => a.toFixed(1)).join(' ')}`);
  await setField(Bg, 'balls', 0);
  let chk3 = await zcheck();
  ok(chk3.ok && chk3.shells === 9 && chk3.problems.length === 0, 'closed race, print check: ' + JSON.stringify(chk3));
  await selectBy('closed', 'open');
  ok((await bad()).length === 0 && /Open race: nothing holds the balls/.test(await panelText()), 'race Open: builds, the panel says what it gives up');
  const open3 = await zcheck();
  ok(open3.ok && open3.shells === 9 && open3.overhang < chk3.overhang * 0.6, `open race, print check: ${JSON.stringify(open3)} (closed had ${chk3.overhang} mm2 overhang)`);
  await shot('mw138-3-open');
  await selectBy('closed', 'closed');
  const stl = await pc(async () => { const E = await import('/assets/apps/partcraft/dev/export.js'); const buf = E.stlBinary(window.partcraft.regen.mesh, 'bearing'); const u = buf.buffer ? buf : new Uint8Array(buf); const dv = new DataView(u.buffer, u.byteOffset, u.byteLength); const n = dv.getUint32(80, true); const ids = new Map(), par = []; const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }; const edges = new Map();
    for (let t = 0; t < n; t++) { const v = []; for (let k = 0; k < 3; k++) { const o = 84 + t * 50 + 12 + k * 12; const key = dv.getFloat32(o, true) + ',' + dv.getFloat32(o + 4, true) + ',' + dv.getFloat32(o + 8, true); if (!ids.has(key)) { ids.set(key, par.length); par.push(par.length); } v.push(ids.get(key)); } par[find(v[0])] = find(v[1]); par[find(v[1])] = find(v[2]); for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3], key = Math.min(a, b) + '_' + Math.max(a, b); edges.set(key, (edges.get(key) || 0) + (a < b ? 1 : -1)); } }
    return { tris: n, shells: new Set(par.map((_, i) => find(i))).size, open: [...edges.values()].filter((x) => x !== 0).length }; });
  ok(stl.shells === 9 && stl.open === 0, `STL export: ${stl.tris} triangles, ${stl.shells} closed shells (unmatched edges ${stl.open})`);
  await setField(Bg, 'od', 14);
  const wm = (await bad()).join();
  ok(/ring wall left beside the groove is 0\.3 mm, under the least wall of 1\.2 mm/.test(wm) && /ring wall left beside the groove/.test(await page.evaluate(() => document.body.innerText)), 'outside 14 with bore 8 is refused with the wall message, on the page: ' + wm);
  await shot('mw138-4-refused');
  await setField(Bg, 'od', 40);
  ok((await bad()).length === 0, 'outside 40 again builds');
  const bsaved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const bvol = await vol138();
  const bver = JSON.parse(bsaved).version;
  ok(bver >= 11, 'a part with a bearing is saved as file version ' + bver);

  // spline
  await newPart(); await settle();
  await cmd('hardware-spline');
  const Sp = await idAt(0); f = await feat(Sp);
  ok(f.kind === 'spline' && f.root === 10 && f.teeth === 8 && f.toothH === 1.5 && f.length === 20 && f.clearance === 0.2 && f.piece === 'both' && (await bad()).length === 0, `Spline shaft added (${f.name}): root 10, 8 teeth, 1.5 high, 20 long, both, 0.2`);
  pcs = await pieces();
  ok(pcs.length === 2 && pcs[1].lo[0] > pcs[0].hi[0], `a shaft and a hub side by side: ${pcs.length} pieces, ${(pcs[1].lo[0] - pcs[0].hi[0]).toFixed(3)} apart`);
  ok(/Sizes are typed\. There is no table/.test(await panelText()), 'the panel says sizes are typed');
  const V5 = await verts(), mid = Math.PI / 8;
  const radAt = (cx, ang) => { let m = 0; for (let i = 0; i < V5.length; i += 3) { const p = lc138(V5, i); const x = p[0] - cx, r = Math.hypot(x, p[1]); if (near(p[2], 0, 1e-4) && r < 8 && near(Math.atan2(p[1], x), ang, 1e-3)) m = Math.max(m, r); } return m; };
  const tip = [radAt(0, 0), radAt(26.5, 0)], rootR = [radAt(0, mid), radAt(26.5, mid)];
  ok(near(tip[1] - tip[0], 0.2, 1e-3) && near(rootR[1] - rootR[0], 0.2, 1e-3), `hole larger per side: tip ${tip.map((v) => v.toFixed(4))}, root ${rootR.map((v) => v.toFixed(4))}`);
  const chk5 = await zcheck();
  ok(chk5.ok && chk5.shells === 2 && chk5.problems.length === 0, 'spline print check: ' + JSON.stringify(chk5));
  await shot('mw138-5-spline');
  await selectBy('both', 'shaft');
  ok((await pieces()).length === 1 && !(await hasField(Sp, 'hubOd')), 'Shaft alone: one piece, the hub fields are gone');
  await selectBy('both', 'both');
  const ssaved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const svol = await vol138();

  // 7. save, reload the page, open again; an old part with other hardware kinds is unchanged
  const oldPart = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'); const part = P.newPart('Old');
    P.addFeature(part, 'hardware', { kind: 'standoff' }); P.addFeature(part, 'hardware', { kind: 'hinge', at: [0, 60] });
    const o = JSON.parse(P.toJSON(part));
    for (const ft of o.features) for (const k of ['od', 'balls', 'ball', 'race', 'chamfer', 'root', 'teeth', 'toothH', 'toothW', 'entry', 'piece', 'hubOd', 'hubLen']) delete ft[k];
    return JSON.stringify(o);
  });
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'bearing.partcraft.json'), bsaved); await settle();
  ok((await pieces()).length === 9 && (await bad()).length === 0 && near(await vol138(), bvol, 1e-3), 'after a page reload the saved bearing opens the same: 9 pieces');
  await pc((t) => window.partcraft.openText(t, 'spline.partcraft.json'), ssaved); await settle();
  ok((await pieces()).length === 2 && near(await vol138(), svol, 1e-3), 'the saved spline opens the same: 2 pieces');
  await pc((t) => window.partcraft.openText(t, 'old.partcraft.json'), oldPart); await settle();
  const oldVol = await vol138();
  const wantOld = (8 ** 2 * Math.sqrt(3) / 2) * 12 - Math.PI / 4 * 2.5 ** 2 * 12;
  const oldPcs = await pieces();
  ok((await bad()).length === 0 && oldPcs.length === 3 && oldPcs.some((q) => near(q.vol / wantOld, 1, 0.005)), `an older file with a standoff and a hinge: ${oldPcs.length} pieces, standoff volume as before (total ${oldVol.toFixed(1)})`);

  }

  // ---------------------------------------------------------------- 0.14 MW.187: cable clip, magnet pocket, honeycomb panel, open box
  {
    console.log('\n== MW.187 cable clip, magnet pocket, honeycomb panel, open box');
    const data = (sel) => page.$eval(`[data-props] [${sel}]`, (n) => ({ ...n.dataset, text: n.textContent.trim(), color: getComputedStyle(n).color }));
    const volume = () => pc(() => window.partcraft.regen.stats.volume);
    const save = () => pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
    const ring = () => pc(() => { const o = window.partcraft.view.overlays.get('pocket-ring'); return o ? o.material.color.getHex() : null; });
    const saved = {};

    // the reload above can bring up the offer to recover autosaved work, which covers the toolbar
    const noRecover = async () => { await page.waitForTimeout(600); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };
    await noRecover();

    // 1. cable clip
    await newPart(); await settle();
    await cmd('hardware-cableclip');
    const C = await idAt(0);
    await setField(C, 'count', 3);
    let d = await data('data-cableclip-mouth'), f = await feat(C);
    pcs = await pieces();
    ok(f.kind === 'cableclip' && f.cable === 5 && f.count === 3 && f.baseStyle === 'screw' && (await bad()).length === 0 && pcs.length === 1, `Cable clip 5, 3 side by side, screw tab: one piece, ${(pcs[0].hi[0] - pcs[0].lo[0]).toFixed(2)} long`);
    ok(/Mouth 3\.5 mm wide for a 5 mm cable/.test(d.text) && /not been worked out or tested/.test(await panelText()), 'read-out: ' + d.text);
    const cv = await verts(); let holeN = 0; for (let i = 0; i < cv.length; i += 3) if (near(Math.hypot(cv[i] - 13.3, cv[i + 2]), 1.7, 1e-3)) holeN++;
    ok(holeN > 20, `the screw tab has a 3.4 hole (${holeN} vertices on its circle)`);
    await shot('mw187-1-cableclip');
    await selectBy('flat', 'flat');
    ok(!(await hasField(C, 'hole')) && (await bad()).length === 0, 'Flat base: no screw hole field');
    await selectBy('flat', 'screw');
    saved.cableclip = [await save(), await volume(), 'count'];

    // 2. magnet pocket on the face of a 5 mm plate, the face picked with the mouse
    const plate = await pc(async () => {
      const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
      const part = P.newPart('Plate'); const s = S.newSketch(); S.addRect(s, [-20, -20], [20, 20]);
      const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s });
      P.addFeature(part, 'extrude', { sketch: sk.id, depth: 5 });
      return P.toJSON(part);
    });
    await pc((t) => window.partcraft.openText(t, 'plate.partcraft.json'), plate); await settle();
    await pc(() => window.partcraft.view.fit()); await page.waitForTimeout(400);
    const [px, py] = await toPage([4, 5, 3]);
    await page.mouse.click(px, py); await page.waitForTimeout(250);
    await cmd('hardware-magnetpocket');
    const Mg = await idAt(-1), Ex = await idAt(1);
    f = await feat(Mg);
    ok(f.kind === 'magnetpocket' && f.op === 'cut' && f.plane.kind === 'face' && (await bad()).length === 0, `Magnet pocket on the clicked face: ${JSON.stringify(f.plane)} at ${f.at}`);
    d = await data('data-pocket-state');
    ok(d.pocketState === 'ok' && near(+d.pocketUnder, 1.4, 1e-3) && /Enough wall: 1\.4 mm left under/.test(d.text) && (await ring()) === 0x2e8b57, `6 x 3 on 5 mm: ${d.text} (green ring)`);
    ok(near(40 * 40 * 5 - (await volume()), Math.PI / 4 * (6.1 ** 2 * 3 + 3.6 ** 2 * 0.6), 0.5), 'the pocket 6.1 x 3 and the well 3.6 x 0.6 are cut');
    const ops = await page.$$eval('[data-props] select', (l) => l.map((x) => [...x.options].map((o) => o.value).join()).filter((x) => x === 'cut').length);
    ok(ops === 1, 'Operation offers Cut only');
    await shot('mw187-2-pocket-ok');
    const okColor = d.color;
    await setField(Mg, 'magnetH', 3.5); d = await data('data-pocket-state');
    ok(d.pocketState === 'thin' && near(+d.pocketUnder, 0.9, 1e-3) && /^Thin:/.test(d.text) && d.color !== okColor && (await ring()) === 0xe08a00, `height 3.5: ${d.text} (amber)`);
    await shot('mw187-3-pocket-thin');
    await setField(Mg, 'magnetH', 4.5); d = await data('data-pocket-state');
    ok(d.pocketState === 'through' && /^Breaks through:/.test(d.text) && (await ring()) === 0xd02a2a, `height 4.5 on 5 mm (5.1 deep): ${d.text} (red)`);
    await setProps(Ex, { depth: 4 }); await settle(); d = await data('data-pocket-state');
    ok(d.pocketState === 'through', 'on a 4 mm plate: ' + d.text);
    await shot('mw187-4-pocket-through');
    await setField(Mg, 'magnetH', 3); d = await data('data-pocket-state');
    ok(d.pocketState === 'thin' && near(+d.pocketUnder, 0.4, 1e-3), '4 mm plate, height 3: ' + d.text);
    await setProps(Ex, { depth: 5 }); await settle(); await setField(Mg, 'magnetH', 3);
    saved.magnetpocket = [await save(), await volume(), 'magnetD'];
    await newPart(); await settle();
    ok((await ring()) === null, 'the ring goes away with the pocket');

    // 3. honeycomb panel
    await cmd('hardware-honeypanel');
    const Hp = await idAt(0); f = await feat(Hp);
    d = await data('data-honey-cells');
    const A = Math.sqrt(3) / 2 * 64;
    ok(f.length === 120 && f.width === 80 && f.thick === 6 && f.cell === 8 && f.cellWall === 1.2 && f.rim === 3 && d.honeyCells === '103' && near(await volume(), 57600 - 103 * A * 6, 1), `120 x 80 x 6: ${d.text}`);
    await shot('mw187-5-honey');
    await setField(Hp, 'skin', 0.8);
    ok((await bad()).length === 0 && near(await volume(), 57600 - 103 * A * 5.2, 1), 'Skin 0.8 closes one side: volume ' + (await volume()).toFixed(1));
    await selectBy('30', '30'); d = await data('data-honey-cells');
    ok((await feat(Hp)).cellTurn === 30 && (await bad()).length === 0, 'Cell turn 30: ' + d.text);
    await selectBy('30', '0');
    saved.honeypanel = [await save(), await volume(), 'cell'];

    // 4. open box
    await newPart(); await settle();
    await cmd('hardware-openbox');
    const Ob = await idAt(0);
    await setField(Ob, 'radius', 6);
    const area = (l, w, r) => l * w - (4 - Math.PI) * r * r;
    f = await feat(Ob);
    ok(f.length === 80 && f.width === 60 && f.height === 40 && f.wall === 2 && f.radius === 6 && near((await volume()) / (area(80, 60, 6) * 40 - area(76, 56, 4) * 38), 1, 0.005), 'Open box 80 x 60 x 40, wall 2, radius 6: walls and a bottom, ' + (await data('data-openbox-radius')).text);
    await shot('mw187-6-openbox');
    await setField(Ob, 'length', 120); f = await feat(Ob);
    ok(f.wall === 2 && f.radius === 6 && near((await volume()) / (area(120, 60, 6) * 40 - area(116, 56, 4) * 38), 1, 0.005), 'length 120: wall and radius still 2 and 6');
    await setField(Ob, 'bottom', 0);
    ok(near((await volume()) / ((area(120, 60, 6) - area(116, 56, 4)) * 40), 1, 0.005), 'bottom 0: no bottom');
    await shot('mw187-7-nobottom');
    await setField(Ob, 'radius', 100);
    ok(/limited to half the shorter side: 30 mm/.test(await panelText()) && (await bad()).length === 0, 'radius 100: limited to 30 with a note');
    await setField(Ob, 'radius', 6);
    saved.openbox = [await save(), await volume(), 'wall'];

    // 5. reload, open each again and edit it from the history
    await h.open(); await noRecover();
    for (const [k, [text, vol, key]] of Object.entries(saved)) {
      await pc((t) => window.partcraft.openText(t, 'p.partcraft.json'), text); await settle();
      const id = await idAt(-1), name = (await feat(id)).name;
      const same = (await bad()).length === 0 && near((await volume()) / vol, 1, 1e-6) && (await feat(id)).kind === k;
      await page.locator('.pc-node', { hasText: name }).first().click(); await page.waitForTimeout(250);
      ok(same && (await hasField(id, key)), `${k}: after a page reload the saved file (version ${JSON.parse(text).version}) opens the same, and a click on ${name} in the history shows its fields`);
    }
  }
  await keepPlacing();
  }
  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
