#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts
/**
 * browser-pulley.mjs — MW.774 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Printed hardware > Pulley from the Features > More menu: the default V pulley (one watertight body, angle and depth measured, section view),
 * a 4 mm rope groove, a 22 x 7 bearing seat with its lip, a 20 deep groove in a 30 mm pulley refused in words, D bore with set screw, collars,
 * Kind switched from another piece, Undo, save and open again.
 * MW.889: the belt drive (tick, Fit to a whole belt, plain band and why, refusals, Undo/Redo, parameter, suppress, save, STL, off again).
 * MW.1130: the Curved tooth form (--only-1130 runs just that part).
 *   PC_EXACT=0 node tools/partcraft-test/browser-pulley.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs, exactInit } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw774/shots'), exact: false });
const { page, ok, pc, built, shot, near } = h;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + (r.message || r.status)).join());
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const setField = async (id, k, v) => { const i = page.locator(`input[data-param-key="${id}.${k}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const hasField = async (id, k) => (await page.locator(`input[data-param-key="${id}.${k}"]`).count()) > 0;
const note = (name) => page.evaluate((n) => { const e = document.querySelector(`[data-props] [data-${n}]`); return e ? e.textContent.trim() : ''; }, name);
/** open edges, shells, [radius, height] of the vertices (the pulley stands on the top plane: its axis is y) */
const mesh = () => pc(() => {
  const m = window.partcraft.regen.mesh, I = m.indices, p = m.positions, ids = new Map();
  const at = (i) => { const k = [0, 1, 2].map((j) => p[3 * i + j].toFixed(5)).join(); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  const edges = new Map(), par = [];
  const find = (a) => { if (par[a] === undefined) par[a] = a; while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const used = new Set();
  for (let i = 0; i < I.length; i += 3) { const t = [at(I[i]), at(I[i + 1]), at(I[i + 2])]; if (new Set(t).size < 3) continue; for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; par[find(a)] = find(b); used.add(a); const e = Math.min(a, b) + ' ' + Math.max(a, b); edges.set(e, (edges.get(e) || 0) + 1); } }
  const pts = []; for (let i = 0; i < p.length; i += 3) pts.push([Math.hypot(p[i], p[i + 2]), p[i + 1]]);
  return { open: [...edges.values()].filter((n) => n !== 2).length, shells: new Set([...used].map(find)).size, pts };
});
const atR = (pts, r) => [...new Set(pts.filter((p) => Math.abs(p[0] - r) < 1e-3).map((p) => +p[1].toFixed(4)))].sort((a, b) => a - b);
const one = async (what) => { const m = await mesh(), e = await bad(); ok(!e && m.open === 0 && m.shells === 1, `${what}: one watertight body (${m.shells} shell, ${m.open} open edges) ${e}`); return m; };


// 0.16 MW.1130: the Curved tooth form and its two ready profiles
const curvedSection = async () => {
  console.log('== MW.1130 curved tooth form');
  await newPart(); await settle(); await cmd('hardware-pulley');
  const C = await idAt(0);
  await selectBy('teeth', 'teeth');
  const forms = await page.$$eval('[data-props] select', (l) => l.map((s) => [...s.options].map((o) => o.textContent.trim())).find((o) => o.includes('Flat-sided')) || []);
  ok(forms.join('|') === 'Round|Flat-sided|Curved (three arcs)', 'Tooth form lists Round, Flat-sided and Curved: ' + forms.join('|'));
  const before = await feat(C); ok(!('curveR' in before) && !('profile' in before), 'a Round toothed pulley carries no curve numbers');
  await selectBy('curved', 'curved');
  ok((await hasField(C, 'curveR')) && (await hasField(C, 'flankR')) && (await hasField(C, 'tipR')) && !(await hasField(C, 'toothR')) && !(await hasField(C, 'grooveBottomW')) && !(await hasField(C, 'toothAngle')), 'Curved shows Bottom arc, Side arc and Rim rounding; the round and flat boxes are hidden');
  const profSel = page.locator('[data-props] select', { has: page.locator('option[value="c2"]') });
  const profile = () => profSel.first().inputValue();
  const profOpts = await profSel.first().evaluate((s) => [...s.options].map((o) => o.textContent.trim()).join('|'));
  ok(profOpts === '2 mm curved tooth|3 mm curved tooth|Typed', 'Profile lists: ' + profOpts);
  ok(await page.locator('[data-props] [data-pulley-profile]').count() === 1, 'the starting-values note is shown: ' + (await note('pulley-profile')).slice(0, 60));
  await selectBy('c2', 'c2');
  let f = await feat(C);
  ok(f.beltPitch === 2 && f.grooveDepth === 0.75 && f.curveR === 0.555 && f.flankR === 1 && f.tipR === 0.15 && f.pitchOffset === 0.254 && f.beltTeeth === 20, '2 mm curved tooth fills pitch 2, depth 0.75, bottom 0.555, side 1, rounding 0.15, offset 0.254');
  const pd = () => page.evaluate(() => { const e = document.querySelector('[data-props] [data-pulley-pitch]'); const g = document.querySelector('[data-props] [data-pulley-depth]'); return { pitch: +e.dataset.pulleyPitch, od: +e.dataset.pulleyOd, depth: g ? +g.dataset.pulleyDepth : NaN, text: e.textContent.trim() }; });
  let r = await pd(); console.log('    ' + r.text);
  ok(near(r.pitch, 12.7324, 1e-3) && near(r.od, 12.7324 - 2 * 0.254, 1e-3) && /pitch diameter 12\.732/.test(r.text), `20 teeth: pitch diameter ${r.pitch.toFixed(4)}, outside diameter ${r.od.toFixed(4)} (pitch less twice 0.254)`);
  const grooves = (floorR) => pc((fr) => {
    const m = window.partcraft.regen.mesh, p = m.positions, S = new Set(); let rmax = 0;
    for (let i = 0; i < p.length; i += 3) { const q = Math.hypot(p[i], p[i + 2]); if (q > rmax) rmax = q; if (Math.abs(q - fr) < 1e-3) S.add(Math.round(Math.atan2(p[i + 2], p[i]) * 180 / Math.PI * 4)); }
    return { n: S.size, rmax };
  }, floorR);
  let g = await grooves(r.od / 2 - r.depth);
  ok(g.n === 20 && near(g.rmax * 2, r.od, 1e-3), `the wheel has ${g.n} grooves; outside diameter on the mesh ${(g.rmax * 2).toFixed(4)}`);
  m = await one('curved wheel, 2 mm profile');
  await shot('mw1130-curved-c2');
  // the groove section: three arcs and no corner. Walk the outline's first groove from the mesh's lowest face (the profile of one tooth) and check the direction never jumps.
  const turn = await pc(async () => {
    const PM = await import('/assets/apps/partcraft/dev/pulley-mesh.js'), f = window.partcraft.part.features[0], o = PM.pulleyOutline(f, 64);
    let worst = 0;
    for (let i = 0; i < o.length; i++) { const a = o[(i + o.length - 1) % o.length], b = o[i], c = o[(i + 1) % o.length]; let d = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])); if (d > Math.PI) d = 2 * Math.PI - d; worst = Math.max(worst, d); }
    return { n: o.length, worst: worst * 180 / Math.PI };
  });
  ok(turn.n > 20 * 10 && turn.worst < 40, `groove outline: ${turn.n} points, the largest turn between neighbouring segments ${turn.worst.toFixed(2)} degrees (no corner)`);
  // type the side radius: Profile reads Typed
  await setField(C, 'flankR', 1.1);
  ok((await profile()) === 'typed' && !(await bad()), 'typing the side radius: Profile reads Typed');
  const typed = await feat(C); ok(typed.profile === 'typed' && typed.flankR === 1.1, 'the feature keeps "typed"');
  // the 3 mm profile: every measure changes
  await selectBy('c2', 'c3');
  f = await feat(C);
  ok(f.beltPitch === 3 && f.grooveDepth === 1.14 && f.curveR === 0.85 && f.flankR === 1.52 && f.tipR === 0.25 && f.pitchOffset === 0.381, '3 mm curved tooth: pitch 3, depth 1.14, bottom 0.85, side 1.52, rounding 0.25, offset 0.381');
  r = await pd(); ok(near(r.pitch, 60 / Math.PI, 1e-3) && near(r.od, 60 / Math.PI - 0.762, 1e-3), `20 teeth at 3 mm: pitch diameter ${r.pitch.toFixed(4)}, outside ${r.od.toFixed(4)}`);
  await one('curved wheel, 3 mm profile');
  await shot('mw1130-curved-c3');
  // Undo steps back one choice at a time
  await page.keyboard.press('Control+z'); await settle();
  f = await feat(C); ok((await profile()) === 'typed' && f.flankR === 1.1 && f.beltPitch === 2, 'Undo: back to the typed 2 mm numbers (Profile Typed)');
  await page.keyboard.press('Control+z'); await settle();
  f = await feat(C); ok((await profile()) === 'c2' && f.flankR === 1, 'Undo again: the side radius 1 and Profile 2 mm curved tooth');
  // print fit widens and deepens
  const d1 = (await pd()).depth; await setField(C, 'toothFit', 0);
  const d0 = (await pd()).depth; ok(near(d1 - d0, 0.1, 1e-9) && near(d0, 0.75, 1e-9), `print fit 0.1 deepens the groove by 0.1 (${d0} -> ${d1})`);
  const w0 = await pc(() => window.partcraft.regen.mesh.indices.length); await setField(C, 'toothFit', 0.1); await one('print fit 0.1');
  // refusal in words
  await setField(C, 'grooveDepth', 0.5);
  ok(/shallow/i.test(await bad()), 'a 0.5 mm deep groove is refused in words: ' + await bad());
  await setField(C, 'grooveDepth', 0.75); ok(!(await bad()), 'and builds again at 0.75');
  // save and open: the same wheel
  const hashOf = () => pc(() => { const m = window.partcraft.regen.mesh; let h = 0; for (let i = 0; i < m.positions.length; i++) h = (h * 31 + Math.round(m.positions[i] * 1e4)) | 0; return m.positions.length + ':' + h; });
  const h1 = await hashOf();
  const txt = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  await pc((t) => window.partcraft.openText(t, 'c.partcraft.json'), txt); await settle();
  f = await feat(await idAt(0)); ok(f.toothForm === 'curved' && f.profile === 'c2' && f.curveR === 0.555 && f.flankR === 1 && f.tipR === 0.15, 'saved and opened: Curved, the profile and the three radii kept');
  ok((await hashOf()) === h1, 'the reopened wheel is the same mesh');
  { const A = await idAt(0); await page.click(`.pc-tree [data-feature="${A}"], [data-tree] [data-id="${A}"]`, { timeout: 3000 }).catch(() => pc((i) => window.partcraft.select?.(i), A)); await settle(); ok((await profile()) === 'c2', 'the reopened feature shows Profile 2 mm curved tooth'); }
  // the belt drive: a second pulley and a belt, teeth of the same curved shape
  const Cc = await idAt(0);
  await setField(Cc, 'mateTeeth', 30);
  await page.locator('[data-pulley-drive] input[type="checkbox"]').first().click(); await settle();
  await page.locator('[data-pulley-drive] select', { has: page.locator('option[value="belt"]') }).first().selectOption('belt'); await settle();
  const dm = await mesh(); ok(!(await bad()) && dm.open === 0 && dm.shells === 3, `belt drive on: three closed bodies (${dm.shells} shells, ${dm.open} open edges) ${await bad()}`);
  console.log('    ' + await note('pulley-drive-facts'));
  await shot('mw1130-curved-drive');
  await page.keyboard.press('Control+z'); await settle(); await page.keyboard.press('Control+z'); await settle();
  // a Round pulley still carries no curve keys in its file
  await selectBy('curved', 'round'); f = await feat(await idAt(0));
  ok(!('curveR' in f) && !('profile' in f) && !('flankR' in f) && !('tipR' in f), 'back to Round: the curve numbers leave the feature (the file is as before)');
};

const splinedSection = async () => {
  // MW.1116: a splined shaft hole
  console.log('== MW.1116 splined shaft');
  await newPart(); await settle(); await cmd('hardware-pulley');
  const SP = await idAt(0);
  await selectBy('hex', 'spline');   // the Shaft list (option 'spline' alone also matches the piece-kind list: test fix 2026-12-20)
  ok((await hasField(SP, 'splines')) && (await hasField(SP, 'splineRoot')) && !(await hasField(SP, 'flat')), 'Shaft Splined: Splines and Spline root diameter show, Flat does not');
  await setField(SP, 'bore', 6); await setField(SP, 'splines', 25); await setField(SP, 'splineRoot', 5.4); await setField(SP, 'clearance', 0.1);
  const ms = await one('splined shaft');
  const rr = ms.pts.filter((p) => p[0] < 3.5).map((p) => p[0]);
  ok(near(Math.max(...rr), 3.1, 1e-3) && near(Math.min(...rr), 2.8, 1e-3), `hole reach ${Math.max(...rr).toFixed(4)} and ${Math.min(...rr).toFixed(4)} (3.1 and 2.8)`);
  await shot('mw1116-pulley');
  await setField(SP, 'splines', 2);
  ok(/spline/i.test(await bad()), 'two splines refused: ' + await bad());
  await setField(SP, 'splines', 25);
  const spv = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  await pc((t) => window.partcraft.openText(t, 'sp.partcraft.json'), spv); await settle();
  const spf = await feat(await idAt(0)); ok(spf.shaft === 'spline' && spf.splines === 25 && spf.splineRoot === 5.4, 'saved and opened: kept');
};

let m;
if (process.argv.includes('--only-1116')) { try { await newPart(); await settle(); await splinedSection(); } catch (e) { await h.failed(e); } await h.finish(); process.exit(0); }
if (process.argv.includes('--only-1130')) { try { await curvedSection(); } catch (e) { await h.failed(e); } await h.finish(); process.exit(0); }
try {
  console.log('\n== MW.774 pulley');
  await newPart(); await settle();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="hardware-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Pulley'), 'Features > More > Printed hardware lists Pulley');
  await page.click('.pc-tools [data-features-menu] summary');

  await cmd('hardware-pulley');
  const A = await idAt(0);
  let f = await feat(A);
  ok(f.kind === 'pulley' && f.od === 40 && f.width === 10 && f.groove === 'v', `default V pulley added (${f.name})`);
  let m = await one('default V pulley');
  const top = atR(m.pts, 20), bot = atR(m.pts, 14);
  ok(top.includes(2) && top.includes(8) && bot.length === 2, `groove at the rim ${top}, bottom at radius 14 ${bot}`);
  const ang = 2 * Math.atan((6 - (bot[1] - bot[0])) / 2 / 6) * 180 / Math.PI;
  ok(near(ang, 40, 0.01), `typed angle 40 measured ${ang.toFixed(3)}, depth 20 - 14 = 6`);
  console.log('    ' + await note('pulley-bottom'));
  ok(!(await hasField(A, 'seatD')) && !(await hasField(A, 'ropeD')) && !(await hasField(A, 'hook')) && (await hasField(A, 'vAngle')), 'only the pulley fields that apply are listed');
  await shot('1-default');
  await page.keyboard.press('Escape');
  await page.locator('canvas').first().hover();
  await page.keyboard.press('x'); await page.waitForTimeout(800);
  await shot('2-section');
  console.log('    section panel: ' + (await pc(() => [...document.querySelectorAll('[data-section], .pc-section, [data-section-panel]')].map((e) => e.textContent.trim().slice(0, 120)).join(' | '))));
  await page.keyboard.press('x'); await page.waitForTimeout(300);
  await page.click(`.pc-tree [data-feature="${A}"], [data-tree] [data-id="${A}"]`, { timeout: 3000 }).catch(() => pc((i) => window.partcraft.select?.(i), A));
  await settle();

  // 2. rope groove
  await selectBy('v', 'round'); await setField(A, 'ropeD', 4);
  m = await one('round groove');
  const rim = atR(m.pts, 20);
  ok(rim.includes(3) && rim.includes(7), `4 mm rope: groove 4 across at the rim (${rim})`);
  console.log('    ' + await note('pulley-bottom'));
  await shot('3-round');

  // 3. bearing seat
  await selectBy('bore', 'bearing'); await setField(A, 'seatD', 22); await setField(A, 'seatW', 7);
  m = await one('bearing seat');
  ok(atR(m.pts, 11).join() === '3,10' && atR(m.pts, 9.5).join() === '0,3', `22 mm pocket 7 deep (${atR(m.pts, 11)}), lip 3 thick with a 19 hole (${atR(m.pts, 9.5)})`);
  console.log('    ' + await note('pulley-seat'));
  ok(!(await hasField(A, 'bore')) && !(await hasField(A, 'hubLen')), 'a bearing seat lists no shaft hole or hub');
  await shot('4-seat');

  // 4. refusal
  await selectBy('bore', 'bore'); await selectBy('v', 'v');
  await setField(A, 'od', 30); await setField(A, 'bore', 8); await setField(A, 'grooveDepth', 20);
  const msg = await bad();
  ok(/20 mm deep in a 30 mm pulley/.test(msg) && /wall/.test(msg), 'refused with the reason: ' + msg);
  ok(/20 mm deep in a 30 mm pulley/.test(await page.evaluate(() => document.body.innerText)), 'the reason is shown on the page');
  await shot('5-refused');
  await setField(A, 'grooveDepth', 5); await setField(A, 'od', 40);
  ok(!(await bad()), 'a 5 deep groove in 40 builds again');

  // D bore, set screw, collars
  await selectBy('d', 'd'); await selectBy('tap', 'tap'); await selectBy('both', 'both');
  await one('D bore, M3 set screw, collars both sides');
  ok((await page.textContent('[data-props]')).includes('print it with support'), 'the panel says a lower collar needs support');
  await shot('6-options');
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(A)).collar === 'none', 'Undo takes the collars away');

  const saved = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  ok(JSON.parse(saved).version === 104 || JSON.parse(saved).version > 104, 'saved as version ' + JSON.parse(saved).version);
  await newPart(); await settle();
  await pc((s) => window.partcraft.openText(s, 'p.partcraft.json'), saved); await settle();
  ok((await feat(A)).kind === 'pulley' && !(await bad()), 'open again: the pulley builds');

  // switch the Kind of another piece to Pulley
  await newPart(); await settle();
  await cmd('hardware-standoff');
  const B = await idAt(0);
  await selectBy('pulley', 'pulley');
  f = await feat(B);
  ok(f.kind === 'pulley' && f.od === 40 && f.bore === 8 && f.hubLen === 8, 'Kind switched from Standoff takes the pulley starting sizes');
  await one('switched pulley');

  console.log('\n== MW.35 toothed pulley for a timing belt');
  await newPart(); await settle();
  await cmd('hardware-pulley');
  const T = await idAt(0);
  const grooves = await page.$$eval('[data-props] select', (l) => l.map((s) => [...s.options].map((o) => o.textContent.trim())).find((o) => o.includes('V groove')) || []);
  ok(grooves.join('|') === 'V groove|Round (rope)|Teeth (timing belt)', 'Groove lists V, Round and Teeth: ' + grooves.join('|'));
  await selectBy('teeth', 'teeth');
  ok((await hasField(T, 'beltTeeth')) && (await hasField(T, 'beltPitch')) && (await hasField(T, 'toothR')) && (await hasField(T, 'grooveDepth')) && (await hasField(T, 'pitchOffset')) && !(await hasField(T, 'od')) && !(await hasField(T, 'vTop')) && !(await hasField(T, 'ropeD')) && !(await hasField(T, 'centreDist')), 'Teeth shows its own measures and hides the outside diameter');
  ok((await page.locator('[data-props] select', { has: page.locator('option[value="flat"]') }).count()) === 1, 'tooth form is listed');
  f = await feat(T);
  ok(f.beltTeeth === 20 && f.beltPitch === 2 && f.pitchOffset === 0.25, 'starting numbers: 20 teeth, pitch 2, offset 0.25');
  m = await one('20 tooth pulley');
  const panel = () => page.textContent('[data-props]');
  const pitchNote = await note('pulley-pitch');
  console.log('    ' + pitchNote);
  ok(/pitch diameter 12\.732/.test(pitchNote) && /outside diameter 12\.232/.test(pitchNote), 'read-out: pitch diameter 12.732, outside 12.232');
  /** vertices of the underside: [radius, angle]; the outside diameter is taken between a point and the one opposite (two teeth) */
  const bottom = () => pc(() => { const p = window.partcraft.regen.mesh.positions, out = []; let low = Infinity; for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]); for (let i = 0; i < p.length; i += 3) if (p[i + 1] - low < 1e-4) out.push([Math.hypot(p[i], p[i + 2]), (Math.atan2(p[i + 2], p[i]) + 2 * Math.PI) % (2 * Math.PI), p[i], p[i + 2]]); return out; });
  const floors = (pts, r) => new Set(pts.filter((q) => Math.abs(q[0] - r) < 2e-4).map((q) => (q[1] > 6.2825 ? 0 : q[1]).toFixed(2))).size;
  const across = (pts) => { const R = Math.max(...pts.map((q) => q[0])), top = pts.filter((q) => Math.abs(q[0] - R) < 1e-4); let best = 0; for (const a of top) for (const b of top) best = Math.max(best, Math.hypot(a[2] - b[2], a[3] - b[3])); return best; };
  let pts = await bottom();
  ok(Math.abs(across(pts) - 12.2324) < 1e-4, `outside diameter across two teeth ${across(pts).toFixed(4)}`);
  ok(floors(pts, 12.232395447 / 2 - 0.9) === 20, `20 groove floors, 0.9 = depth 0.8 + fit 0.1 (${floors(pts, 12.232395447 / 2 - 0.9)})`);
  await shot('7-teeth');
  await page.evaluate(() => document.querySelector('[data-cmd="view-top"]')?.click()); await page.waitForTimeout(800);
  await shot('8-teeth-top');

  // 3. round then flat: the groove changes shape, the depth is the typed depth plus the fit
  await setField(T, 'toothR', 0.55); await setField(T, 'grooveDepth', 0.75);
  await one('round form, radius 0.55 depth 0.75');
  pts = await bottom(); ok(floors(pts, 12.232395447 / 2 - 0.85) === 20, 'round: measured depth 0.85');
  const roundVol = await pc(() => window.partcraft.regen.mesh.indices.length);
  await selectBy('flat', 'flat');
  ok((await hasField(T, 'grooveBottomW')) && (await hasField(T, 'toothAngle')) && !(await hasField(T, 'toothR')), 'flat-sided lists width, depth and angle');
  await setField(T, 'grooveBottomW', 0.9); await setField(T, 'grooveDepth', 0.8); await setField(T, 'toothAngle', 40);
  await one('flat-sided form');
  pts = await bottom(); ok(floors(pts, 12.232395447 / 2 - 0.9) === 20, 'flat: measured depth 0.9');
  const corner = Math.hypot(12.232395447 / 2 - 0.9, 0.55);
  ok(floors(pts, corner) > 0 && pts.filter((q) => Math.abs(q[0] - corner) < 2e-4).length === 40 && (await pc(() => window.partcraft.regen.mesh.indices.length)) !== roundVol, 'flat floor 0.9 + 2 x 0.1 wide: 40 floor corners');
  await shot('9-flat');

  // 4. flanges, D bore, set screw
  await selectBy('both', 'both'); await selectBy('d', 'd'); await selectBy('tap', 'tap');
  m = await one('flanges both, D bore, M3 set screw, hub');
  f = await feat(T);
  ok(f.collarD === 16 && atR(m.pts, 8).join() === '0,1,11,12', 'flanges 16 across on both faces: ' + atR(m.pts, 8));
  ok((await panel()).includes('Flange (collar) diameter') && (await panel()).includes('Width for the belt'), 'the fields are named for a belt');
  await shot('10-flanges');
  await setField(T, 'collarD', 12);
  ok(/at least 13\.3 mm/.test(await bad()), 'a flange not wider than the wheel is refused: ' + await bad());
  await setField(T, 'collarD', 16);

  // 5. belt length
  await setField(T, 'mateTeeth', 40); await setField(T, 'centreDist', 60);
  const belt = await note('pulley-belt');
  console.log('    ' + belt);
  ok(/180\.67\d* mm long/.test(belt) && /90 teeth \(180 mm\)/.test(belt) && /59\.66/.test(belt), 'belt length, whole teeth and distance');
  await one('with a second pulley typed');

  // 6. refusals
  await selectBy('flat', 'round'); await setField(T, 'toothR', 1.2);   // the Tooth form list (Groove has a "round" too and comes first)
  let why = await bad(); ok(/run into each other/.test(why), 'a groove wider than the pitch is refused: ' + why);
  ok(/run into each other/.test(await page.evaluate(() => document.body.innerText)), 'the reason is shown on the page');
  await shot('11-refused');
  await setField(T, 'toothR', 0.55); await setField(T, 'beltTeeth', 9);
  why = await bad(); ok(/10 to 200 teeth/.test(why), '9 teeth is refused: ' + why);
  await setField(T, 'beltTeeth', 20); ok(!(await bad()), '20 teeth builds again');

  // 7. parameter, undo, suppress, save and reopen, STL
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'n', expr: '24' }], links: [{ target: id + '.beltTeeth', expr: 'n' }] }; PP.applyPartParams(p); }); }, T); await settle();
  ok((await feat(T)).beltTeeth === 24 && !(await bad()), 'a parameter drives the tooth count: 24');
  await page.keyboard.press('Escape'); await page.locator('canvas').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(T)).beltTeeth === 20, 'Undo returns to 20 teeth');
  await page.keyboard.press('Control+y'); await settle();
  await pc((id) => window.partcraft.host.commit('S', () => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; }), T); await settle();
  ok(await pc(() => !window.partcraft.regen.mesh?.indices?.length), 'suppressed: no solid');
  await page.keyboard.press('Control+z'); await settle();
  ok(await pc(() => window.partcraft.regen.mesh.indices.length > 0), 'unsuppressed by Undo');
  const kept = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  await newPart(); await settle();
  await pc((s) => window.partcraft.openText(s, 'p.partcraft.json'), kept); await settle();
  f = await feat(T);
  ok(JSON.parse(kept).version >= 108 && f.groove === 'teeth' && f.collar === 'both' && f.mateTeeth === 40 && !(await bad()), `saved as version ${JSON.parse(kept).version} and opened again`);
  const tris = await pc(() => window.partcraft.regen.mesh.indices.length / 3);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.querySelector('[data-cmd="export-stl"]').click())]);
  const stl = fs.readFileSync(await dl.path()), n = stl.readUInt32LE(80);
  ok(n === tris && stl.length === 84 + 50 * n, `STL export holds it: ${n} triangles (${tris} on screen)`);

  // 200 teeth in the page
  await newPart(); await settle(); await cmd('hardware-pulley');
  const U = await idAt(0);
  await selectBy('teeth', 'teeth');
  const t0 = Date.now(); await setField(U, 'beltTeeth', 200);
  await one(`200 teeth (${Date.now() - t0} ms in the page with the typing)`);
  await shot('12-200');


  // ---- MW.889: the belt drive
  console.log('\n== MW.889 belt drive');
  /** shells of the mesh (union-find on welded vertices): [{ minx, maxx, vol, open }] sorted by volume */
  const shells = () => pc(() => {
    const m = window.partcraft.regen.mesh, I = m.indices, p = m.positions, ids = new Map(), par = [];
    const at = (i) => { const k = [0, 1, 2].map((j) => p[3 * i + j].toFixed(5)).join(); if (!ids.has(k)) { ids.set(k, ids.size); par.push(par.length); } return ids.get(k); };
    const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const tri = []; for (let i = 0; i < I.length; i += 3) tri.push([at(I[i]), at(I[i + 1]), at(I[i + 2])]);
    const edges = new Map(); for (const t of tri) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; par[find(a)] = find(b); const e = Math.min(a, b) + ' ' + Math.max(a, b); edges.set(e, (edges.get(e) || 0) + 1); }
    const by = new Map(); const get = (r) => { if (!by.has(r)) by.set(r, { minx: Infinity, maxx: -Infinity, vol: 0 }); return by.get(r); };
    const co = (v) => { for (const [k, i] of ids) if (i === v) return k; };
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, g = get(find(tri[i / 3][0]));
      g.vol += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
      for (const q of [a, b, c]) { g.minx = Math.min(g.minx, p[q]); g.maxx = Math.max(g.maxx, p[q]); }
    }
    void co;
    return { list: [...by.values()].sort((x, y) => x.vol - y.vol), open: [...edges.values()].filter((n) => n !== 2).length, tris: I.length / 3 };
  });
  const tick = async () => { await page.locator('[data-pulley-drive] input[type="checkbox"]').first().click(); await settle(); };
  const drvSel = async (i, v) => { await page.locator('[data-pulley-drive] select').nth(i).selectOption(v); await settle(); };   // 0 = Center distance, 1 = Belt (the shaft's own list also has a 'typed')
  const drive = () => note('pulley-drive-facts');
  const driveWhy = () => note('pulley-drive-why');
  await newPart(); await settle(); await cmd('hardware-pulley');
  const Dv = await idAt(0);
  await selectBy('teeth', 'teeth');
  await setField(Dv, 'mateTeeth', 40); await setField(Dv, 'centreDist', 60);
  ok((await page.locator('[data-pulley-drive] input[type="checkbox"]').count()) === 1 && !(await hasField(Dv, 'beltT')), 'the Belt drive tick is under the belt read-out; its fields are not listed before it is ticked');
  const noDrive = await shells(); ok(noDrive.list.length === 1 && noDrive.tris === 3552, `drive off: one body, ${noDrive.tris} triangles`);
  await tick(); await drvSel(0, 'belt');
  ok(await hasField(Dv, 'beltT') && await hasField(Dv, 'mateBore'), 'ticked: Belt thickness and Second pulley bore are listed');
  let sh = await shells(); const dv = await drive(); console.log('    ' + dv);
  ok(sh.open === 0 && sh.list.length === 3 && !(await bad()), `1. three closed bodies (${sh.list.length} shells, ${sh.open} open edges) ${await bad()}`);
  ok(/90 teeth/.test(dv) && /180 mm long/.test(dv) && /59\.66/.test(dv), 'the read-out says 90 teeth, 180 mm, 59.66');
  { const [w1, , w2] = [...sh.list].sort((a, b) => (a.minx + a.maxx) - (b.minx + b.maxx)).sort((a, b) => a.vol - b.vol);   // wheels by size: first the smaller
    const c1 = (w1.minx + w1.maxx) / 2, c2 = (w2.minx + w2.maxx) / 2;
    ok(near(c2 - c1, 59.66, 0.01), `2. the second pulley's axis is ${(c2 - c1).toFixed(3)} from the first`);
    const pd = await pc(async () => { const U = await import('/assets/apps/partcraft/dev/pulley.js'); const f = window.partcraft.part.features[0]; return U.toothGroove(U.matePulley(f)).pitchD; });
    ok(near(pd, 25.465, 5e-4), `the second pulley's pitch diameter reads ${pd.toFixed(3)}`); }
  { const belt = sh.list[1], hand = 9.8 * (1.5 * (180 + Math.PI * 1.5) + 90 * (Math.PI * 0.36 / 2 + 1.2 * 0.45));
    ok(near(belt.vol / hand, 1, 0.01), `the belt's volume ${belt.vol.toFixed(1)} is within 1 % of the hand value ${hand.toFixed(1)}`); }
  await shot('13-drive'); const triDrive = sh.tris;
  await page.keyboard.press('Escape'); await page.locator('canvas').first().hover(); await page.keyboard.press('x'); await page.waitForTimeout(800); await shot('13b-drive-section');
  await page.keyboard.press('x'); await page.waitForTimeout(500); await settle();
  ok((await shells()).list.length === 3, 'the section view toggled on and off: still three bodies');
  await page.getByText('Hardware1', { exact: true }).first().click(); await settle();   // the feature is picked again from the history
  const fdv = await feat(Dv); ok(fdv.drive === true && fdv.driveFit === 'belt', 'the feature holds drive and driveFit');
  // 3. typed distance with teeth asked: plain, and why
  await drvSel(0, 'typed');
  sh = await shells(); const dwhy = await driveWhy(); console.log('    ' + dwhy);
  ok(sh.list.length === 3 && /not a whole number/.test(dwhy) && /plain band is made/.test(dwhy), 'typed 60 with teeth asked: a plain band and the words say why');
  ok(sh.tris < triDrive, `the plain band has fewer triangles (${sh.tris} against ${triDrive})`);
  await drvSel(1, 'plain'); await setField(Dv, 'beltT', 2);
  sh = await shells(); const dp = await drive(); console.log('    ' + dp);
  ok(/plain band/.test(dp) && /180\.676/.test(dp) && near(sh.list[1].vol / (9.8 * 2 * (180.676 + 2 * Math.PI)), 1, 0.005), `plain belt, 2 mm: ${dp.slice(0, 60)} volume ${sh.list[1].vol.toFixed(1)}`);
  // 4. refusals in words
  await setField(Dv, 'centreDist', 15); let w2 = await bad(); ok(/too close/.test(w2) && /too close/.test(await page.evaluate(() => document.body.innerText)), 'center distance 15 is refused in words: ' + w2);
  await shot('14-drive-refused'); await setField(Dv, 'centreDist', 60);
  await setField(Dv, 'mateTeeth', 8); w2 = await bad(); ok(/second pulley of 10 to 200 teeth/.test(w2), 'a second tooth count of 8 is refused: ' + w2);
  await setField(Dv, 'mateTeeth', 40); ok(!(await bad()), 'and builds again at 40');
  // 6. undo and redo, a parameter on the second tooth count, suppress, save and reopen, STL
  await drvSel(1, 'teeth'); await drvSel(0, 'belt'); await setField(Dv, 'beltT', 1.5);
  await page.keyboard.press('Control+z'); await settle(); ok((await feat(Dv)).beltT === 2, 'Undo steps back one change (belt thickness 2)');
  await page.keyboard.press('Control+y'); await settle(); ok((await feat(Dv)).beltT === 1.5 && (await shells()).list.length === 3, 'Redo brings it back, three bodies');
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'z', expr: '32' }], links: [{ target: id + '.mateTeeth', expr: 'z' }] }; PP.applyPartParams(p); }); }, Dv); await settle();
  sh = await shells(); ok((await feat(Dv)).mateTeeth === 32 && sh.list.length === 3 && !(await bad()), 'a parameter on the second tooth count rebuilds all three: ' + (await feat(Dv)).mateTeeth + ' ' + (await drive()).slice(0, 70));
  await pc((id) => window.partcraft.host.commit('S', () => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; }), Dv); await settle();
  ok(await pc(() => !window.partcraft.regen.mesh?.indices?.length), 'suppressed: no bodies');
  await page.keyboard.press('Control+z'); await settle(); ok((await shells()).list.length === 3, 'unsuppressed by Undo: three bodies');
  const keptD = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  // 5. off again: one body, the same mesh as before; a part saved before this row opens unchanged
  await pc(() => window.partcraft.host.commit('P', () => { delete window.partcraft.part.params; })); await settle();
  await tick(); sh = await shells(); ok(sh.list.length === 1 && !(await bad()), 'Belt drive off again: one body');
  await setField(Dv, 'mateTeeth', 40); const off2 = await shells(); ok(off2.tris === noDrive.tris, `with 40 teeth it is the same mesh as before the drive (${off2.tris} triangles)`);
  const old = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  ok(JSON.parse(old).version === 108 && !old.includes('"drive"'), 'a part without the drive is saved as version 108 with no drive key');
  await newPart(); await settle(); await pc((s) => window.partcraft.openText(s, 'o.partcraft.json'), old); await settle();
  ok((await shells()).list.length === 1 && !(await bad()), 'a part saved before the drive opens unchanged');
  await newPart(); await settle(); await pc((s) => window.partcraft.openText(s, 'd.partcraft.json'), keptD); await settle();
  ok(JSON.parse(keptD).version === 124 && (await shells()).list.length === 3 && !(await bad()), `saved as version ${JSON.parse(keptD).version} and opened again: three bodies`);
  { const tris = await pc(() => window.partcraft.regen.mesh.indices.length / 3);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.querySelector('[data-cmd="export-stl"]').click())]);
    const stl = fs.readFileSync(await dl.path()), n = stl.readUInt32LE(80); ok(n === tris && stl.length === 84 + 50 * n, `STL export holds all three: ${n} triangles (${tris} on screen)`); }
  // with Exact Solids switched on the toothed pulley builds as the plain one does
  await exactInit(page.context()); await page.reload(); await page.waitForFunction(() => window.partcraft?.part); await settle();
  await pc((s) => window.partcraft.openText(s, 'p.partcraft.json'), kept); await settle();
  await one('Exact Solids on: the toothed pulley still builds');
  // Exact Solids on: the drive builds as the standard kernel does
  await exactInit(page.context()); await page.reload(); await page.waitForFunction(() => window.partcraft?.part); await settle();
  await pc((s) => window.partcraft.openText(s, 'd.partcraft.json'), keptD); await settle();
  ok((await shells()).list.length === 3 && !(await bad()), 'Exact Solids on: the drive still builds, three bodies');

  await splinedSection();

  await curvedSection();

  const limited = h.problems.filter((p) => /429/.test(p)), rest = h.problems.filter((p) => !/429/.test(p));
  console.log(`    429 console lines set aside: ${limited.length}`);
  ok(rest.length === 0, 'no console errors ' + rest.join(' / '));
} catch (e) { await h.failed(e); }
await h.finish();
