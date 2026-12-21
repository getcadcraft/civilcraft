#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-gear-bore.mjs — 0.14 MW.461 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, mesh kernel).
 * 1. spur 20 teeth m2, Bore shape D, "Usual shafts" 5 mm flat at 4.5, clearance 0.1: the hole is 5.2 across the round and 4.6 over the flat
 *    (read from the built mesh's bore vertices); 2. Double D: two flats; the face coupling has the same fields and cuts the same hole;
 *    3. 10 teeth module 1 with an 8 mm D bore: refused with the reason; 4. save and open again: kept; a round bore saves none of the fields.
 *   node tools/partcraft-test/browser-gear-bore.mjs [--state <file>] [--out <dir>]
 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw461/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const more = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${cmd}"]`); await settle(); };
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const pickOption = async (label, optText) => {   // the Properties select that has this option
  const sel = page.locator('[data-props] select', { has: page.locator('option', { hasText: new RegExp('^' + optText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).first();
  await sel.selectOption({ label: optText }); await settle(); void label;
};
const status = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => r.message || r.status).join(' | '));
// the bore's vertices: those within `rmax` of the axis (the gear's axis is +y on the top plane); the extent along x and z
const boreExtent = (rmax) => pc((rmax) => { const P = window.partcraft.regen.mesh.positions; const xs = [], zs = []; for (let i = 0; i < P.length; i += 3) if (Math.hypot(P[i], P[i + 2]) < rmax) { xs.push(P[i]); zs.push(P[i + 2]); } const w = (a) => Math.max(...a) - Math.min(...a); return { n: xs.length, a: w(xs), b: w(zs) }; }, rmax);
const flatsAt = (rmax) => pc((rmax) => { const P = window.partcraft.regen.mesh.positions; const set = new Set(); for (let i = 0; i < P.length; i += 3) if (Math.hypot(P[i], P[i + 2]) < rmax) { const r = Math.hypot(P[i], P[i + 2]); if (r < 2.55) set.add(Math.round(P[i] * 1e3) + ',' + Math.round(P[i + 2] * 1e3)); } return set.size; }, rmax);

try {
  console.log('\n== MW.461 D and double-D bore');
  await newPart(); await settle();
  await more('gear-spur');
  let G = await idAt(0);
  // 1. D, 5 mm flat at 4.5, clearance 0.1
  await pickOption('bore shape', 'D (one flat)');
  let f = await feat(G);
  ok(f.boreShape === 'd', 'Bore shape D picked: ' + f.boreShape);
  await pickOption('usual', '5 mm, flat at 4.5');
  f = await feat(G);
  ok(f.bore === 5 && f.flat === 4.5 && f.boreShape === 'd', `Usual shafts "5 mm, flat at 4.5" fills bore ${f.bore}, flat ${f.flat}`);
  await setField(G + '.boreClear', 0.1);
  const st1 = await status(); ok(st1 === '', 'builds without a refusal ' + st1);
  const e1 = await boreExtent(3.5);
  const sp = [e1.a, e1.b].sort((x, y) => x - y);
  ok(near(sp[0], 4.6, 1e-3) && near(sp[1], 5.2, 1e-3), `1. the hole is ${sp[0].toFixed(4)} over the flat and ${sp[1].toFixed(4)} across the round (4.6 and 5.2)`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('mw461-1-d');
  const note = await page.locator('[data-gear-bore-note]').count(); ok(note === 1, 'the note on usual sizes shows under the fields');
  // 2. double D
  await pickOption('bore shape', 'Double D (two flats)');
  await setField(G + '.flat', 4);
  const e2 = await boreExtent(3.5), sp2 = [e2.a, e2.b].sort((x, y) => x - y);
  ok(near(sp2[0], 4.2, 1e-3) && near(sp2[1], 5.2, 1e-3), `2. double D 5 / 4 + 0.1: ${sp2[0].toFixed(4)} across the flats, ${sp2[1].toFixed(4)} round`);
  await shot('mw461-2-dd');
  // face coupling: same fields, same hole
  await pickOption('kind', 'Face coupling');
  f = await feat(G);
  ok(f.kind === 'face' && (await page.locator(`input[data-param-key="${G}.boreClear"]`).count()) === 1 && (await page.locator(`input[data-param-key="${G}.flat"]`).count()) === 1, 'Face coupling shows Flat and Bore clearance');
  await setField(G + '.bore', 5); await setField(G + '.flat', 4);
  const st2 = await status(); ok(st2 === '', 'face coupling builds with the double D ' + st2);
  const e3 = await boreExtent(3.5), sp3 = [e3.a, e3.b].sort((x, y) => x - y);
  ok(near(sp3[0], 4.2, 1e-3) && near(sp3[1], 5.2, 1e-3), `2. face coupling cuts the same hole: ${sp3[0].toFixed(4)} and ${sp3[1].toFixed(4)}`);
  await shot('mw461-3-face');
  // 4. save and reopen
  const saved = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  const fj = JSON.parse(saved), fg = fj.features[0];
  ok(fj.version === 40 && fg.boreShape === 'dd' && fg.flat === 4 && fg.boreClear === 0.1, `saved as version ${fj.version}: ${fg.boreShape}, flat ${fg.flat}, clearance ${fg.boreClear}`);
  const vBefore = await pc(() => window.partcraft.regen.stats.volume);
  await pc((t) => window.partcraft.openText(t, 'g.partcraft.json'), saved); await settle();
  const fr = await feat(await idAt(0)), vAfter = await pc(() => window.partcraft.regen.stats.volume);
  ok(fr.boreShape === 'dd' && fr.flat === 4 && fr.boreClear === 0.1 && near(vAfter, vBefore, 1e-6), `4. reopened: kept (${fr.boreShape}, volume ${vAfter.toFixed(3)})`);
  // 3. refusal
  await newPart(); await settle(); await more('gear-spur');
  G = await idAt(0);
  await setField(G + '.module', 1); await setField(G + '.teeth', 10);
  await pickOption('bore shape', 'D (one flat)');
  await setField(G + '.bore', 8); await setField(G + '.flat', 7);
  const refused = await status();
  ok(/bore|root/i.test(refused), '3. 10 teeth module 1 with an 8 mm D bore is refused: ' + refused);
  await shot('mw461-4-refused');
  // round bore: older files unchanged
  await setField(G + '.module', 2); await setField(G + '.teeth', 20); await setField(G + '.bore', 8);
  await pickOption('bore shape', 'Round');
  const rs = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return JSON.parse(P.toJSON(window.partcraft.part)); });
  ok(rs.version < 40 && rs.features[0].boreShape === undefined && rs.features[0].flat === undefined, `a round bore: file version ${rs.version}, none of the new fields`);
  // MW.1116: the splined bore, the Goal by real clicks
  console.log('\n== MW.1116 splined bore');
  const radii = () => pc(() => { const P = window.partcraft.regen.mesh.positions; let lo = 1e9, hi = 0, n = 0; for (let i = 0; i < P.length; i += 3) { const r = Math.hypot(P[i], P[i + 2]); if (r < 3.5) { lo = Math.min(lo, r); hi = Math.max(hi, r); n++; } } return { lo, hi, n }; });
  const cornersAt = (rmin, rmax) => pc(([a, b]) => { const P = window.partcraft.regen.mesh.positions, set = new Set(); for (let i = 0; i < P.length; i += 3) { const r = Math.hypot(P[i], P[i + 2]); if (r > a && r < b && P[i + 1] < 0.01 && P[i + 1] > -0.01) set.add(Math.round(Math.atan2(P[i + 2], P[i]) * 1e4)); } return set.size; }, [rmin, rmax]);
  await newPart(); await settle(); await more('gear-spur');
  const S = await idAt(0);
  await setField(S + '.bore', 6);
  await pickOption('bore shape', 'Splined');
  let sf = await feat(S);
  ok(sf.boreShape === 'spline' && sf.splines === 25 && near(sf.splineRoot, 5.4, 1e-9), `Splined picked: ${sf.splines} splines, root ${sf.splineRoot} (0.9 of the bore)`);
  ok((await page.locator(`input[data-param-key="${S}.splines"]`).count()) === 1 && (await page.locator(`input[data-param-key="${S}.splineRoot"]`).count()) === 1 && (await page.locator(`input[data-param-key="${S}.flat"]`).count()) === 0 && (await page.locator('[data-gear-spline-note]').count()) === 1, 'Splines and Spline root diameter show, Flat is hidden, the note is under them');
  await setField(S + '.splines', 25); await setField(S + '.splineRoot', 5.4); await setField(S + '.boreClear', 0.1);
  ok((await status()) === '', 'builds without a refusal ' + await status());
  const r25 = await radii();
  ok(near(r25.hi, 3.1, 1e-3) && near(r25.lo, 2.8, 1e-3), `the built hole reaches ${r25.hi.toFixed(4)} at the grooves and ${r25.lo.toFixed(4)} at the ridges (3.1 and 2.8)`);
  const nOut = await cornersAt(3.09, 3.11);
  ok(nOut === 25, `${nOut} grooves counted on the bottom face`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('mw1116-1-spline25');
  await setField(S + '.splines', 24);
  const nOut24 = await cornersAt(3.09, 3.11); ok((await status()) === '' && nOut24 === 24, `Splines 24 rebuilds: ${nOut24} grooves`);
  await shot('mw1116-2-spline24');
  await page.locator('canvas').first().click({ position: { x: 5, y: 5 } }).catch(() => {}); await page.keyboard.press('Control+z'); await settle();
  sf = await feat(S); ok(sf.splines === 25, 'undo: back to ' + sf.splines);
  await page.click(`.pc-tree [data-id="${S}"]`); await page.waitForTimeout(300);   // the canvas click above leaves the selection: pick the gear again (test fix 2026-12-20)
  await setField(S + '.splines', 4); await setField(S + '.splineRoot', 3.2); await setField(S + '.boreClear', 0);
  ok((await status()) === '', 'N = 4 with a deep groove builds ' + await status());
  const r4 = await radii(); ok(near(r4.hi, 3, 1e-3) && near(r4.lo, 1.6, 1e-3), `4 splines, root 3.2: radii ${r4.lo.toFixed(3)} and ${r4.hi.toFixed(3)}`);
  await shot('mw1116-3-spline4');
  await setField(S + '.splines', 3);
  ok(/spline/i.test(await status()), 'Splines 3 is refused: ' + await status());
  await setField(S + '.splines', 25); await setField(S + '.splineRoot', 5.4); await setField(S + '.boreClear', 0.1);
  const sv = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  const sj = JSON.parse(sv).features[0]; ok(sj.boreShape === 'spline' && sj.splines === 25 && sj.splineRoot === 5.4, 'saved: spline, 25, 5.4');
  const vS = await pc(() => window.partcraft.regen.stats.volume);
  await pc((t) => window.partcraft.openText(t, 's.partcraft.json'), sv); await settle();
  const sr = await feat(await idAt(0)), vS2 = await pc(() => window.partcraft.regen.stats.volume);
  ok(sr.boreShape === 'spline' && sr.splines === 25 && near(vS, vS2, 1e-6), `opened again: kept, volume ${vS2.toFixed(3)}`);
  await newPart(); await settle(); await more('gear-spur');
  const rj2 = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return JSON.parse(P.toJSON(window.partcraft.part)); });
  ok(rj2.features[0].splines === undefined && rj2.features[0].splineRoot === undefined && rj2.features[0].boreShape === undefined, 'a round gear writes no spline key');
  ok(!h.problems.filter((p) => !/429/.test(p)).length, 'no console or page errors' + (h.problems.length ? ': ' + h.problems.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
