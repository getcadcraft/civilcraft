#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-krn-extrude-dir.mjs — 0.16: Extrude and Cut along a line built by the Exact Solids add-on, on the lab page with the add-on on.
 * A plate; a front sketch with a line at 30 degrees; a rectangle on the plate; Extrude, Direction Along a line (picked in the panel):
 * the add-on builds it (no fallback, flat faces). The line to 45 degrees (the boss follows). A Cut, Through all, along the line with a
 * circle (an angled hole). Export STEP of both (planes and one surface, no facets). Save and reopen.
 *   node tools/partcraft-test/browser-krn-extrude-dir.mjs [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = cliArgs();
if (!process.argv.includes('--out')) args.out = path.join(REPO, 'tmp/shots/partcraft-krn-extrude-dir');
fs.mkdirSync(args.out, { recursive: true });
const h = await startHarness({ ...args, exact: false, width: 1280, height: 800 });
const { page, ctx, ok, pc, built, shot, nearRel } = h;
const D = Math.PI / 180, c30 = Math.cos(30 * D), s30 = Math.sin(30 * D);
const settle = async () => { await built(); await page.waitForTimeout(400); await built(); };
const regen = () => pc(() => { const g = window.partcraft.regen, f = window.partcraft.part.features.at(-1), r = g.results.get(f.id);
  return { vol: g.stats?.volume, bbox: g.stats?.bbox, fallback: g.krn ? g.krn.fallback || null : 'no krn', engine: g.krn?.engine, method: g.krn?.method, status: r?.status, message: r?.message || '', warning: r?.warning || '', dir: f.dir ?? null,
    faces: (g.faces || []).map((x) => ({ name: x.name, type: x.type, n: x.n })), feature: f.id, chip: (document.querySelector('[data-krn]')?.textContent || '').trim(), line: document.querySelector('[data-status]')?.textContent || '' }; });
const partJson = (cut, deg) => pc(([cut, deg]) => {
  const { P, S } = window.partcraft, part = P.newPart(cut ? 'Cut' : 'Boss'), D = Math.PI / 180;
  const a = S.newSketch(); S.addRect(a, [-30, -30], [30, 30]);
  const s0 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
  const plate = P.addFeature(part, 'extrude', { sketch: s0.id, depth: 10 });
  const b = S.newSketch(); S.addLine(b, [0, 0], [50 * Math.sin(deg * D), 50 * Math.cos(deg * D)], { construction: true });
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
  const c = S.newSketch(); if (cut) S.addCircle(c, [0, 0], 6); else S.addRect(c, [-6, -6], [6, 6]);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: plate.id, face: 'end' }, sketch: c });
  P.addFeature(part, 'extrude', cut ? { sketch: s2.id, op: 'cut', end: 'through', depth: 10 } : { sketch: s2.id, depth: 40 });
  return P.toJSON(part);
}, [cut, deg]);
const open = async (json, name) => {
  await pc(() => window.partcraft.selectFeature(null));
  await pc(([t, n]) => window.partcraft.openText(t, n), [json, name + '.partcraft.json']);
  await settle();
  await pc(() => { const p = window.partcraft; p.paramsUI.showTab('props'); p.selectFeature(p.part.features.at(-1).id); p.view.view('iso'); p.view.fit(); });
  await page.waitForTimeout(300);
};
const alongLine = async () => {
  await page.locator('[data-props] select').filter({ has: page.locator('option', { hasText: 'Along a line' }) }).first().selectOption({ label: 'Along a line' }); await settle();
  const v = await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch' && x.sketch.entities.some((e) => e.type === 'line' && e.construction)); return `line:${f.id}:${f.sketch.entities.find((e) => e.type === 'line' && e.construction).id}`; });
  await page.locator('[data-props] select').filter({ has: page.locator(`option[value="${v}"]`) }).first().selectOption(v); await settle();
};
const setLine = (deg) => pc((d) => {
  const p = window.partcraft, f = p.part.features.find((x) => x.type === 'sketch' && x.sketch.entities.some((e) => e.type === 'line' && e.construction));
  const l = f.sketch.entities.find((e) => e.type === 'line' && e.construction), pt = f.sketch.entities.find((e) => e.id === l.p2);
  pt.x = 50 * Math.sin(d * Math.PI / 180); pt.y = 50 * Math.cos(d * Math.PI / 180);
  p.rebuild();
}, deg);
const exportStep = async (name) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-cmd="export-step"]').click())]);
  const file = path.join(args.out, name + '.step');
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'utf8'), count = (re) => (text.match(re) || []).length;
  return { bytes: text.length, faces: count(/=\s*ADVANCED_FACE\s*\(/g), planes: count(/=\s*PLANE\s*\(/g), splines: count(/B_SPLINE_SURFACE_WITH_KNOTS|B_SPLINE_SURFACE\(/g), facets: count(/TRIANGULATED|TESSELLATED|POLY_LOOP/g) };
};
const faceLean = (faces, id) => faces.filter((f) => f.name?.startsWith(id + '.side:') && f.type === 'plane' && f.n).map((f) => Math.asin(Math.min(1, Math.abs(f.n[1]))) / D);
const plate = 36000;

try {
  await ctx.addInitScript(() => { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-addons:partcraft', JSON.stringify({ on: { 'exact-solids': true } })); });
  await h.open();
  await page.waitForFunction(() => !!window.ccExactSolids?.on, null, { timeout: 90000 }).catch(() => {});
  ok(await pc(() => !!window.ccExactSolids?.on), 'Exact Solids is on');

  console.log('\n== 1. a rectangle on a plate, a 30 degree line: Extrude, Direction Along a line');
  await open(await partJson(false, 30), 'Boss');
  await alongLine();
  let r = await regen();
  ok(r.status === 'ok' && r.fallback === null && r.engine === 'nurbs' && r.method === 'exact', `built by Exact Solids: ${r.status} ${r.engine} ${r.method} ${JSON.stringify(r.fallback)} ${r.warning}`);
  ok(/Exact Solids/.test(r.chip) && !/mesh/i.test(r.chip), `status bar chip: "${r.chip}"`);
  ok(nearRel(r.vol, plate + 144 * 40 * c30, 1e-9) && Math.abs(r.bbox.max[1] - (10 + 40 * c30)) < 1e-6, `volume ${r.vol}, top ${r.bbox.max[1]}`);
  const lean = faceLean(r.faces, r.feature);
  ok(lean.length === 4 && lean.filter((a) => Math.abs(a - 30) < 1e-6).length === 2, `four flat sides, two leaning 30 degrees (${lean.map((a) => a.toFixed(3)).join(', ')})`);
  await shot('mw912-1-boss30');
  let st = await exportStep('boss30');
  ok(st.faces === 11 && st.planes >= 11 && !st.splines && !st.facets, `STEP: ${JSON.stringify(st)}`);

  console.log('\n== 2. the line to 45 degrees');
  await setLine(45); await settle();
  r = await regen();
  const lean45 = faceLean(r.faces, r.feature);
  ok(r.fallback === null && nearRel(r.vol, plate + 144 * 40 * Math.cos(45 * D), 1e-9) && lean45.filter((a) => Math.abs(a - 45) < 1e-6).length === 2, `the boss follows: ${r.vol}, ${lean45.map((a) => a.toFixed(3)).join(', ')}`);
  await shot('mw912-2-boss45');

  console.log('\n== 3. a round Cut, Through all, along the line: an angled hole');
  await setLine(30); await open(await partJson(true, 30), 'Cut');
  await alongLine();
  r = await regen();
  ok(r.status === 'ok' && r.fallback === null && r.engine === 'smlib', `built by Exact Solids: ${r.status} ${r.engine} ${r.method} ${JSON.stringify(r.fallback)} ${r.warning}`);
  ok(/Exact Solids/.test(r.chip) && !/mesh/i.test(r.chip), `status bar chip: "${r.chip}"`);
  ok(nearRel(r.vol, plate - Math.PI * 36 * 10, 1e-5), `volume ${r.vol} (plate - pi r2 x 10 = ${plate - Math.PI * 360})`);
  ok(r.faces.some((f) => f.name?.startsWith(r.feature + '.side:')), 'the hole wall is named after its circle: ' + r.faces.map((f) => f.name).join(' '));
  await shot('mw912-3-angled-hole');
  st = await exportStep('angled-hole');
  ok(st.faces === 7 && !st.facets && st.bytes < 60000, `STEP: ${JSON.stringify(st)}`);

  console.log('\n== 4. save and reopen');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part)), v0 = r.vol;
  await open(saved, 'Again');
  r = await regen();
  ok(r.dir?.kind === 'line' && r.fallback === null && nearRel(r.vol, v0, 1e-9), `reopened: same direction, same volume ${r.vol}`);

  console.log('\n== 5. (0.16 MW.1073) Up to a vertex and a face parallel to the sketch are exact; a slanted face and Up to the next face say the default kernel built them');
  await open(await partJson(false, 30), 'Boss');
  await alongLine();
  const edit = (src) => pc((code) => { const p = window.partcraft, f = p.part.features.at(-1); new Function('f', code)(f); p.rebuild(); }, src);
  await edit("f.end = 'vertex'; f.vertex = { kind: 'fixed', p: [3, 50, 7] };"); await settle();
  r = await regen();
  ok(r.status === 'ok' && r.fallback === null && r.engine === 'nurbs' && nearRel(r.vol, plate + 144 * 40, 1e-9) && /Exact Solids/.test(r.chip), `Up to a vertex 40 over the sketch is exact: ${r.vol} ${r.engine} ${JSON.stringify(r.fallback)} "${r.chip}"`);
  ok(r.faces.length >= 6 && r.faces.filter((f) => f.name?.startsWith(r.feature + '.')).every((f) => f.type === 'plane'), 'its faces are flat');
  await shot('mw1073-4-exact-vertex');
  await edit("f.end = 'upto'; delete f.vertex; f.upto = { kind: 'fixed', n: [0, 1, 0], o: [0, 35, 0] };"); await settle();
  r = await regen();
  ok(r.status === 'ok' && r.fallback === null && nearRel(r.vol, plate + 144 * 25, 1e-9), `Up to a plane parallel to the sketch is exact: ${r.vol} ${JSON.stringify(r.fallback)}`);
  await edit("f.upto = { kind: 'fixed', n: [Math.sin(20 * Math.PI / 180), Math.cos(20 * Math.PI / 180), 0], o: [0, 35, 0] };"); await settle();
  r = await regen();
  ok(r.status === 'ok' && r.fallback !== null && /default kernel|mesh/i.test(r.chip + ' ' + JSON.stringify(r.fallback) + ' ' + r.warning), `a slanted face goes to the default kernel and says so: ${JSON.stringify(r.fallback)} "${r.chip}" ${r.warning}`);
  await shot('mw1073-5-fallback');
  if (h.problems.length) console.log('  console problems:\n    ' + h.problems.join('\n    '));
  if (h.problems.length) console.log('  console problems:\n    ' + h.problems.join('\n    '));
  ok(h.problems.filter((p) => !/favicon|Failed to load resource/.test(p)).length === 0, 'no console errors');
} catch (e) {
  await h.failed(e);
}
await h.finish();
