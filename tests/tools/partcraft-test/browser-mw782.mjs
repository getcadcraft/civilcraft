#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw782.mjs — MW.782: Assembly › Assembly cut on the lab page. Two plates stacked and a third copy beside them: a 6 mm hole
 * through both, the part and the third copy untouched, edit, delete, undo, save and reopen, STL export.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw782.mjs [--state <file>] [--out <dir>]
 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d/current
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: process.env.PC_EXACT === '1' });
const { page, ok, pc, shot, near } = h;

// Windows Node (the workstation run) imports only file:// addresses
const url = (p) => (process.platform === 'win32' ? 'file:///' + p.replace(/\\/g, '/') : p);
const I = await import(url(DEV + 'i18n.js'));
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(url(DEV + 'assembly.js')), P = await import(url(DEV + 'part.js')), S = await import(url(DEV + 'sketch.js'));
const plate = P.newPart('Plate');
{ const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]); const s = P.addFeature(plate, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(plate, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 5 }); }
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const asm = A.newAssembly('Stack');
const a = A.insertPart(asm, plate);
const b = A.insertPart(asm, null, { pid: a.part, place: T(0, -5, 0) });
const c = A.insertPart(asm, null, { pid: a.part, place: T(60, 0, 0) });
asm.parts[a.part].material = { name: 'Steel', density: 7.85 };
const file = A.toJSON(asm);

const wait = async () => { await pc(async () => { await window.partcraft.built(); await window.partcraft.asmBuilt(); }); await page.waitForTimeout(400); };
const discard = async () => { const d = page.locator('dialog[open] button', { hasText: /Discard/ }); if (await d.count()) { await d.first().click(); await page.waitForTimeout(500); } };
const openText = async (text) => { await h.open(); await page.waitForTimeout(1200); await discard(); await pc((t) => { window.partcraft.openText(t, 'Stack.partcraft-asm.json'); }, text); await page.waitForTimeout(800); await discard(); await page.waitForFunction(() => window.partcraft.asm?.instances.length === 3, null, { timeout: 60000 }); await wait(); };
/** Volume of each copy as drawn. */
const volumes = () => pc(() => window.partcraft.view3d.instances.map((o) => { const P = o.data.positions, J = o.data.indices; let v = 0; for (let t = 0; t < J.length; t += 3) { const a = J[t] * 3, b = J[t + 1] * 3, c = J[t + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return [o.id, v]; }));
const vol = async () => Object.fromEntries(await volumes());
const FULL = 6000, holes = (d, t = 5) => FULL - Math.PI * d * d / 4 * t;
/** The screen place of a model point. */
const screen = (p) => pc((q) => { const v = window.partcraft.view3d, r = v.canvas.getBoundingClientRect(); const m = v.camera.matrixWorldInverse.elements, pr = v.camera.projectionMatrix.elements; const mul = (e, x) => [0, 1, 2, 3].map((i) => e[i] * x[0] + e[4 + i] * x[1] + e[8 + i] * x[2] + e[12 + i] * x[3]); const c = mul(pr, mul(m, [...q, 1])); return [r.left + (c[0] / c[3] + 1) / 2 * r.width, r.top + (1 - c[1] / c[3]) / 2 * r.height]; }, p);
const rows = () => page.locator('[data-cut-row]');
const undo = async () => { await page.click('[data-cmd="undo"]'); await wait(); };
const set = async (name, value) => { await page.fill(`[data-cut-num="${name}"]`, String(value)); await page.press(`[data-cut-num="${name}"]`, 'Tab'); await page.waitForTimeout(350); };

try {
  console.log('\n== 1. a 6 mm hole through both plates');
  await openText(file);
  let v = await vol();
  ok([a, b, c].every((i) => near(v[i.id], FULL, 0.01)), 'three whole plates');
  await page.click('[data-cmd="asm-cut"]');
  await page.waitForTimeout(300);
  ok(/Click the flat face/.test(await page.textContent('[data-status]')), 'the tool asks for a face');
  await pc(() => window.partcraft.view3d.view('iso'));
  await page.waitForTimeout(700);
  // a clear spot of the top face of the first plate (model: x 0..40, y 0..5, z -30..0)
  const [sx, sy] = await screen([15, 5, -12]);
  await page.mouse.click(sx, sy);
  await page.waitForSelector('[data-cut-form]', { timeout: 10000 });
  const u = Number(await page.inputValue('[data-cut-num="u"]')), w = Number(await page.inputValue('[data-cut-num="v"]'));
  ok(await page.inputValue('[data-cut-num="d"]') === '6', 'round hole, 6 mm, centre taken at ' + u + ', ' + w);
  const ticked = await page.locator('[data-cut-part]:checked').evaluateAll((x) => x.map((y) => y.dataset.cutPart));
  ok(ticked.join() === [a.id, b.id].join(), 'ticked by default: the two stacked plates, not the third (' + ticked + ')');
  await shot('mw782-1-form');
  await page.click('[data-cut-apply]'); await wait();
  v = await vol();
  ok(near(v[a.id], holes(6), 0.2) && near(v[b.id], holes(6), 0.2), 'both plates show the hole: ' + v[a.id].toFixed(3) + ', ' + v[b.id].toFixed(3));
  ok(near(v[c.id], FULL, 0.01), 'the third copy has no hole: ' + v[c.id].toFixed(3));
  ok(await rows().count() === 1 && /Ø 6 mm hole · through all · parts cut: 2/.test(await rows().first().textContent()), 'listed: ' + await rows().first().textContent());
  await shot('mw782-2-cut');

  console.log('\n== 2. the part has no hole');
  await page.click('[role=treeitem][data-inst] >> nth=0');
  await page.waitForTimeout(300);
  ok(await page.locator(`[data-cut-of-copy="${a.id}"]`).count() === 1, 'the copy says which cut it has');
  await page.click('[data-cmd="asm-edit"]');
  await page.waitForFunction(() => window.partcraft.mode === 'model', null, { timeout: 10000 }); await wait();
  const pv = await pc(() => window.partcraft.regen.stats.volume);
  ok(near(pv, FULL, 0.01) && await pc(() => window.partcraft.part.features.length) === 2, 'the part itself is whole: ' + pv);
  await shot('mw782-3-part');
  await page.click('[data-cmd="asm-back"]');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly', null, { timeout: 10000 }); await wait();
  ok(near((await vol())[a.id], holes(6), 0.2), 'back in the assembly the cut is still there');

  console.log('\n== 3. edit, delete, Undo');
  await page.keyboard.press('Escape');
  await pc(() => window.partcraft.view3d.view('iso'));
  if (!await rows().count()) { await page.mouse.click(...await screen([200, 0, 100])); await page.waitForTimeout(400); }
  await page.click('[data-cut-edit]');
  await set('d', 10);
  await page.click('[data-cut-apply]'); await wait();
  v = await vol();
  ok(near(v[a.id], holes(10), 0.5) && near(v[b.id], holes(10), 0.5), 'diameter 10: ' + v[a.id].toFixed(2));
  await undo();
  v = await vol();
  ok(near(v[a.id], holes(6), 0.2), 'Undo gives 6 mm back: ' + v[a.id].toFixed(3) + ' · ' + await pc(() => JSON.stringify(window.partcraft.asm.cuts || null) + ' · ' + document.querySelector('[data-status]').textContent));
  await page.click('[data-cut-delete]'); await wait();
  ok(near((await vol())[a.id], FULL, 0.01) && !await rows().count(), 'deleted: whole again');
  await undo();
  ok(near((await vol())[a.id], holes(6), 0.2) && await rows().count() === 1, 'Undo brings the cut back');

  console.log('\n== 4. slot and depth');
  await page.click('[data-cut-edit]');
  await page.selectOption('[data-cut-shape]', 'slot'); await page.waitForTimeout(300);
  await set('length', 12); await set('width', 4);
  await page.click('[data-cut-through] input'); await page.waitForTimeout(300);
  await set('depth', 2);
  await page.click('[data-cut-apply]'); await wait();
  v = await vol();
  ok(near(v[a.id], FULL - (8 * 4 + Math.PI * 4) * 2, 0.2) && near(v[b.id], FULL, 0.01), 'slot 12 × 4, 2 deep: only the top plate ' + v[a.id].toFixed(3));
  await undo();

  console.log('\n== 5. save, reopen');
  const [save] = await Promise.all([page.waitForEvent('download'), page.click('[data-cmd="save"]')]);
  const saved = fs.readFileSync(await save.path(), 'utf8'), j = JSON.parse(saved);
  ok(j.version === 29 && j.cuts?.length === 1, 'the file holds the cut (version ' + j.version + ')');
  ok(Object.values(j.parts)[0].part.features.length === 2, 'the part in the file is unchanged');
  await openText(saved);
  v = await vol();
  ok(near(v[a.id], holes(6), 0.2) && near(v[b.id], holes(6), 0.2) && near(v[c.id], FULL, 0.01), 'reopened: the cut is there');
  await shot('mw782-4-reopened');

  console.log('\n== 6. STL');
  const [stl] = await Promise.all([page.waitForEvent('download'), pc(() => document.querySelector('[data-cmd="export-stl"]').click())]);
  const buf = fs.readFileSync(await stl.path()), n = buf.readUInt32LE(80);
  let sv = 0;
  for (let t = 0; t < n; t++) { const q = [0, 1, 2].map((k) => [0, 1, 2].map((ax) => buf.readFloatLE(84 + t * 50 + 12 + k * 12 + ax * 4))); const [p0, p1, p2] = q; sv += (p0[0] * (p1[1] * p2[2] - p1[2] * p2[1]) + p0[1] * (p1[2] * p2[0] - p1[0] * p2[2]) + p0[2] * (p1[0] * p2[1] - p1[1] * p2[0])) / 6; }
  ok(near(sv, 2 * holes(6) + FULL, 0.5), 'the STL holds both holes: ' + sv.toFixed(3) + ' (whole would be ' + 3 * FULL + ')');

  const [stp] = await Promise.all([page.waitForEvent('download'), pc(() => document.querySelector('[data-cmd="export-step"]').click())]);
  const step = fs.readFileSync(await stp.path(), 'utf8'), solids = (step.match(/MANIFOLD_SOLID_BREP\(|FACETED_BREP\(/g) || []).length;
  ok(solids === 3 && /faceted STEP with the assembly cuts/.test(await page.textContent('[data-status]')), 'faceted STEP with the cuts: ' + solids + ' solids');

  console.log('\n== 7. drawing, parts list mass, clash, 3MF');
  const mass = await page.textContent('[data-partcraft]');
  ok(mass.includes('Assembly cuts'), 'the list of cuts shows under the assembly');
  const bomMass = 7.85 * (3 * FULL - 2 * (FULL - holes(6))) / 1000;
  ok(mass.includes(bomMass.toFixed(1).slice(0, 4)), 'parts list total uses the cut mass, about ' + bomMass.toFixed(3) + ' g');
  await pc(() => document.querySelector('[data-cmd="export-3mf"]').click());
  const dl = page.waitForEvent('download', { timeout: 20000 });
  const choose = page.locator('dialog[open] .is-primary');
  await page.waitForTimeout(700);
  if (await choose.count()) await choose.first().click();
  const f3 = await dl;
  ok(/\.3mf$/.test(f3.suggestedFilename()), '3MF saved: ' + f3.suggestedFilename());
  await pc(() => document.querySelector('[data-asm-sheet]').click());
  await page.waitForFunction(() => window.partcraft.asmSheet, null, { timeout: 30000 });   // an assembly drawing: the mode stays 'assembly'
  await page.waitForTimeout(1500);
  await shot('mw782-5-drawing');
  const drawn = () => pc(() => { const el = document.querySelector('[data-sheet]'); return el.innerHTML.length; });
  const withCut = await drawn();
  await pc(() => window.partcraft.commitAsm('test', () => { delete window.partcraft.asm.cuts; }));
  await page.waitForTimeout(2000);
  const without = await drawn();
  await shot('mw782-6-drawing-uncut');
  ok(withCut > without, 'the assembly drawing draws the cut (sheet with it ' + withCut + ', without ' + without + ' characters)');

  // the server's own request limit (429, many test runs at once) is reported apart from the app's errors
  const limited = h.problems.filter((x) => / 429 /.test(x)), errors = h.problems.filter((x) => !/ 429 /.test(x));
  if (limited.length) console.log('  note: ' + limited.length + ' requests answered 429 by the server');
  ok(!errors.length, 'no console errors: ' + errors.join(' | '));
} catch (e) { await h.failed(e); }
await h.finish();
