#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware-slots.mjs — 0.15 MW.885 on the page as it ships: https://getcadcraft.com/lab/partcraft (the mesh kernel).
 * Perforated board with Holes: Slot (count, volume, split, a thin web refused); an 80 x 60 x 50 open box with a label holder and a grip notch, Board pegs
 * for slots placed on its back wall by a real click; a round cup with a flat back and the same tongues; round holes and round pegs as before.
 *   tools/gpu-remote/run.sh --session mw885 --lab -- tools/partcraft-test/browser-hardware-slots.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw885/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
const limited = [];   // requests the server's rate limit turned away (429): busy server, listed apart
page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const shot = async (n) => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const open = async (text, name) => { await pc((a) => window.partcraft.openText(a.text, a.name), { text, name }); await settle(); };
const empty = () => open(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json');
const feats = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features)));
const last = async () => (await feats()).at(-1);
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([, r]) => r.message || r.status));
const volume = () => pc(() => window.partcraft.regen.stats.volume);
const view = async (k) => { await pc((n) => window.partcraft.view.view(n), { f: 'front', t: 'top', r: 'right', b: 'back', i: 'iso' }[k]); await page.waitForTimeout(900); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const click = async (w) => { const [x, y] = await toPage(w); await page.mouse.click(x, y); await page.waitForTimeout(400); return pc(() => { const p = window.partcraft.pick; return p ? { kind: p.kind, point: p.point, normal: p.normal } : null; }); };
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
const setField = async (id, k, v) => { const i = page.locator(`input[data-param-key="${id}.${k}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const tick = async (label) => { await page.locator('[data-props] label', { hasText: label }).first().click(); await settle(); };
const note = (attr) => pc((a) => { const n = document.querySelector(`[data-props] [data-${a}]`); return n ? { ...n.dataset, text: n.textContent.trim() } : null; }, attr);
const panel = () => pc(() => document.querySelector('[data-props]').textContent.replace(/\s+/g, ' '));
const select = async (id) => { await page.locator(`[data-id="${id}"]`).first().click(); await page.waitForTimeout(300); };
/** Connected pieces of the built mesh. */
const pieces = () => page.evaluate(() => {
  const m = window.partcraft.regen.mesh; if (!m) return 0;
  const I = m.indices, par = Array.from({ length: m.positions.length / 3 }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  return new Set(Array.from(I, (v) => find(v))).size;
});
/** How far behind the plane z = wall (toward -z) the turned ends sit: the nearest and farthest vertex under `below` (world y). */
const behind = (wall, below, above) => page.evaluate(({ wall, below, above }) => {
  const p = window.partcraft.regen.mesh.positions; let lo = Infinity, hi = 0, n = 0;
  for (let i = 0; i < p.length; i += 3) { const d = -p[i + 2] - wall, y = p[i + 1]; if (d < 0.01) continue; hi = Math.max(hi, d); if (y < below && y > above) { lo = Math.min(lo, d); n++; } }
  return { lo, hi, n };
}, { wall, below, above });

console.log('machine: ' + (await machine(browser).catch(() => '?')));
await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await built();
await pc(() => { for (const b of document.querySelectorAll('button')) if (/^not now$/i.test(b.textContent.trim())) b.click(); });

console.log('\n== Perforated board, Holes: Slot');
await empty(); await cmd('hardware-boardpanel');
let id = (await last()).id;
const roundHoles = (await note('board-holes'))?.boardHoles;
ok(roundHoles && !(await last()).boardHoles && (await bad()).length === 0, `round holes as before: ${roundHoles} holes, none of the new fields`);
await selectBy('slot', 'slot');
await setField(id, 'width', 200); await setField(id, 'height', 160);
let f = await last();
ok(f.boardHoles === 'slot' && f.slotW === 5 && f.slotH === 15 && f.spacing === 40 && f.spacingUp === 40, 'slot 5 x 15 at 40 across and 40 up');
let n = await note('board-holes');
ok(n?.boardHoles === '20' && n.boardAcross === '5' && n.boardUp === '4', `slots: ${n?.boardAcross} x ${n?.boardUp} = ${n?.boardHoles} (by hand 5 x 4 = 20)`);
const want = (200 * 160 - (4 - Math.PI) * f.radius ** 2) * f.boardT - 20 * (Math.PI * 6.25 + 50) * f.boardT;
let v = await volume();
ok(Math.abs(v / want - 1) < 0.001 && (await pieces()) === 1, `volume ${v.toFixed(2)} vs plate less slots ${want.toFixed(2)} (${(100 * (v / want - 1)).toFixed(4)} %)`);
console.log('  note: ' + (await note('board-slot'))?.text);
await view('t'); await shot('1-slot-board');
await setField(id, 'bedW', 120);
n = await note('board-pieces');
const cuts = JSON.parse(n?.boardCutsU || '[]');
ok((await pieces()) === 2 && cuts.length === 1 && [-80, -40, 0, 40, 80].every((x) => Math.abs(x - cuts[0]) > 2.5) && near(await volume(), v, 0.5), `split in two at ${cuts}: no slot cut, same volume`);
await shot('2-slot-board-split');
await setField(id, 'spacing', 6);
ok((await bad()).some((m) => /web between slots is 1 mm/.test(m)), 'thin web refused: ' + (await bad())[0]);
await setField(id, 'spacing', 40);
ok((await bad()).length === 0, 'back to 40: builds');

console.log('\n== Open box 80 x 60 x 50 with a label holder, a grip notch and tongues on its back wall');
await empty(); await cmd('hardware-openbox');
const box = (await last()).id;
await setField(box, 'height', 50);
const plainV = await volume();
ok((await bad()).length === 0 && (await pieces()) === 1, `plain box ${plainV.toFixed(1)}`);
await tick('Label holder'); await tick('Grip notch');
f = await last();
ok(f.labelOn === true && f.labelWall === 'front' && f.gripOn === true && f.gripWall === 'front' && (await bad()).length === 0 && (await pieces()) === 1, 'label holder and grip notch on the front: one solid');
console.log('  ' + (await note('label-z'))?.text); console.log('  ' + (await note('grip-radius'))?.text);
const overlap = await page.evaluate(async () => {   // a label of the typed size inside the frame: no vertex or surface of the box within it
  const O = await import('/assets/apps/partcraft/dev/openbox.js'), f = window.partcraft.part.features.at(-1), g = O.labelGeometry(f), m = window.partcraft.regen.mesh, I = m.indices, P = m.positions;
  // the front wall is world +z = 30; the label lies from z 30.05 to 30.35, its bottom on the lip
  const x = f.labelW / 2, y0 = g.z0 + 1.6 + 0.01, y1 = g.z0 + 1.6 + f.labelH - 0.01, z0 = 30.05, z1 = 30.35;
  let hits = 0;
  for (let t = 0; t < I.length; t += 3) {
    const tri = [0, 1, 2].map((k) => [P[I[t + k] * 3], P[I[t + k] * 3 + 1], P[I[t + k] * 3 + 2]]);
    const lo = [0, 1, 2].map((a) => Math.min(...tri.map((q) => q[a]))), hi = [0, 1, 2].map((a) => Math.max(...tri.map((q) => q[a])));
    if (hi[0] > -x && lo[0] < x && hi[1] > y0 && lo[1] < y1 && hi[2] > z0 && lo[2] < z1) hits++;
  }
  return { hits, z0: g.z0, h: g.h };
});
ok(overlap.hits === 0, `the 50 x 20 x 0.3 label's space in the frame is clear (frame from ${overlap.z0} up, ${overlap.h} high)`);
await view('f'); await shot('3-box-front');
await setField(box, 'gripW', 90);
ok((await bad()).some((m) => /notch is wider than the wall/.test(m)), 'a 90 mm notch refused: ' + (await bad())[0]);
await setField(box, 'gripW', 30);
ok((await bad()).length === 0, 'back to 30: builds');
const boxV = await volume();
await view('b');
const picked = await click([0, 45, -30]);
ok(picked?.kind === 'face' || !!picked?.normal, 'a real click picks the back wall: ' + JSON.stringify(picked));
await cmd('hardware-boardpegs');
id = (await last()).id;
f = await last();
ok(f.kind === 'boardpegs' && f.plane.kind === 'face' && f.plane.feature === box && f.plane.face === 'side' && f.plane.entity === 'back' && near(f.at[0], 0, 1.5) && near(f.at[1], 45, 1.5), `the pegs stand on the box's back wall (${f.plane.face} ${f.plane.entity}) at ${f.at.map((x) => x.toFixed(2))}`);
await selectBy('slots', 'slots');
f = await last();
ok(f.pegStyle === 'slots' && f.columns === 2 && f.spacing === 40 && f.boardT === 5 && f.clearance === 0.35, 'Made for: Slots, two upper tongues 40 apart, 5 mm board, 0.35 clearance');
ok((await bad()).length === 0 && (await pieces()) === 1, 'box and tongues: one solid' + ((await bad())[0] ? ' ' + (await bad())[0] : ''));
n = await note('peg-upper');
const up = JSON.parse(n?.pegUpper || '[]');
ok(up.length === 2 && near(up[1][0] - up[0][0], 40, 1e-9), 'upper tongues at ' + n?.pegUpper);
const centre = f.at[1], sec = await behind(30, centre - 4.01, centre - 20);
ok(sec.n > 0 && sec.lo >= 5.35 - 1e-3 && sec.lo < 7, `the turned end is behind a 5 mm board with at least the 0.35 clearance: ${sec.lo.toFixed(3)} from the face, reaching ${sec.hi.toFixed(3)}`);
console.log('  ' + (await note('tongue-catch'))?.text); console.log('  ' + (await note('tongue-hang'))?.text);
const tv = (await volume()) - boxV;
ok(tv > 1300 && tv < 1420, `the tongues add ${tv.toFixed(2)} mm3`);
await view('r'); await shot('4-box-tongues-side');
// a section through the right tongue
await pc(() => window.partcraft.section.start()); await page.waitForTimeout(300);
await page.locator('[data-section-plane]').selectOption('right').catch(() => {});
const at = page.locator('[data-section-at]'); await at.fill('20'); await at.press('Enter'); await page.waitForTimeout(400);
await view('r'); await shot('5-section-through-tongue');
await pc(() => window.partcraft.section.stop());
await view('i'); await shot('6-box-iso');
await setField(id, 'turnL', 12); await selectBy('up', 'up');
ok((await bad()).length === 0 && (await pieces()) === 1, 'turned up, 12 long: one solid');
await setField(id, 'turnL', 3);
ok((await bad()).some((m) => /longer than/.test(m)), 'turned up and too short refused: ' + (await bad())[0]);
await selectBy('down', 'down'); await setField(id, 'turnL', 6);
const V1 = await volume();

console.log('\n== Save, reload the page, open again');
const saved = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
const text = typeof saved === 'string' ? saved : JSON.stringify(saved);
await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await built();
await open(text, 'Box.partcraft.json');
ok((await bad()).length === 0 && near(await volume(), V1, 1e-3) && (await pieces()) === 1, `same volume ${(await volume()).toFixed(3)}, file version ${JSON.parse(text).version}`);

console.log('\n== A round cup, 70 across, with the same tongues');
await empty(); await cmd('hardware-openbox');
const cup = (await last()).id;
await selectBy('round', 'round');
await setField(cup, 'height', 60);
f = await last();
ok(f.boxShape === 'round' && f.boxD === 70 && f.boxFlat === 50 && (await bad()).length === 0 && (await pieces()) === 1, 'Outline Round, diameter 70, flat back 50: one solid');
await view('b');
await click([0, 45, -35]);
await cmd('hardware-boardpegs'); await selectBy('slots', 'slots');
f = await last();
ok(f.plane.kind === 'face' && f.plane.feature === cup && (await bad()).length === 0 && (await pieces()) === 1, 'cup and tongues: one solid' + ((await bad())[0] ? ' ' + (await bad())[0] : ` at ${f.at.map((x) => x.toFixed(2))}`));
await view('i'); await shot('7-cup-iso');
await view('t'); await shot('8-cup-top');

console.log('\n== Round pegs as before');
await empty(); await cmd('hardware-boardpegs');
f = await last();
ok(f.pegStyle === 'pegs' && f.slotW === undefined && f.tongueW === undefined && f.spacing === 25.4, 'round pegs start without any new field');
await selectBy('slots', 'slots'); await selectBy('pegs', 'pegs');
f = await last();
ok(f.slotW === undefined && f.turnDir === undefined && f.spacing === 25.4, 'switching to Slots and back leaves no slot field');

console.log('\n  console errors: ' + problems.length + (problems.length ? ' (' + problems.join(' | ').slice(0, 600) + ')' : ''));
ok(problems.length === 0, 'no console errors');
if (limited.length) console.log('  429 (rate limit) on: ' + limited.join(' '));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
