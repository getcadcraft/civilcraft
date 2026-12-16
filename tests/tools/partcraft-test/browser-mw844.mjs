#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw844.mjs — more metric screw sizes and the bolt circle line (0.15 MW.844) at /lab/partcraft, the mesh kernel:
 * a plate with a hole (size list, M3.5 → 3.9 mm and M30 → 33 mm measured on the built solid and with Measure), types a size
 * has no figure for, a round flange with four holes 30 mm from the middle (Bolt circle 60 mm, gone when one moves), and the
 * same four on a rectangular face.
 *   tools/gpu-remote/run.sh --session mw844 --lab -- tools/partcraft-test/browser-mw844.mjs
 */
// gpu-with: tools/gpu-remote public_html/assets/apps/partcraft/dev public_html/assets/scripts
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = cliArgs();
if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-mw844');
const h = await startHarness({ ...args, exact: false });
const { page, ok, pc, built, shot, tool } = h;

/** A part written in the page by the lab's own modules: a plate (round: a flange of radius 45), a sketch of points on top. */
const partText = (opts) => pc(async ({ round, points, dim }) => {
  const base = '/assets/apps/partcraft/dev/';
  const P = await import(base + 'part.js'), S = await import(base + 'sketch.js');
  const part = P.newPart('Plate');
  const r = S.newSketch(); if (round) S.addCircle(r, [0, 0], 45); else S.addRect(r, [-60, -45], [60, 45]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: r });
  const ex = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 10 });
  const q = S.newSketch(); const ids = points.map(([x, y]) => S.addPoint(q, x, y));
  if (dim) S.addConstraint(q, 'distance', ['O', ids[0]], 30);
  P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: q });
  return P.toJSON(part);
}, opts);

const open = async (opts) => { const text = await partText(opts); await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), text); await built(); };
const addHole = async () => { await tool('hole'); await built(); await page.waitForTimeout(300); };
const hole = () => pc(() => window.partcraft.part.features.find((f) => f.type === 'hole'));
const right = () => page.locator('.pc-right').innerText();
const TYPE = '.pc-right select:has(option[value="cbore"])', SCREW = '.pc-right [data-hole-screw]';
const pick = async (sel, value) => { await page.locator(sel).first().selectOption(value); await built(); await page.waitForTimeout(300); };
const sizes = () => page.locator(SCREW).first().locator('option').evaluateAll((o) => o.map((x) => x.value));
/** The hole's diameter at its mouth, from the built solid: twice the distance of the nearest ring of vertices to the axis. */
const measured = () => pc(() => {
  const g = window.partcraft.regen, f = window.partcraft.part.features.find((x) => x.type === 'hole');
  const { o, d } = g.holeAxes.get(f.id)[0], P = g.mesh.positions;
  let best = Infinity;
  for (let i = 0; i < P.length; i += 3) {
    const q = [P[i] - o[0], P[i + 1] - o[1], P[i + 2] - o[2]], a = q[0] * d[0] + q[1] * d[1] + q[2] * d[2];
    const r = Math.hypot(q[0] - a * d[0], q[1] - a * d[1], q[2] - a * d[2]);
    if (Math.abs(a) < 1e-3 && r < best) best = r;
  }
  return +(2 * best).toFixed(3);
});
/** Look straight down the hole and click its rim with Measure. */
async function measureRim() {
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  await page.waitForSelector('[data-measure]', { timeout: 10000 });
  const [x, y] = await pc(() => {
    const view = window.partcraft.view, cam = view.camera, V3 = cam.position.constructor;
    const g = window.partcraft.regen, f = window.partcraft.part.features.find((x) => x.type === 'hole');
    const { o } = g.holeAxes.get(f.id)[0], P = g.mesh.positions;
    let r = Infinity, rim = null;
    for (let i = 0; i < P.length; i += 3) { const k = Math.hypot(P[i] - o[0], P[i + 2] - o[2]); if (Math.abs(P[i + 1] - o[1]) < 1e-3 && (k < r - 1e-4 || (k < r + 1e-4 && P[i] > rim[0]))) { r = Math.min(r, k); rim = [P[i], P[i + 1], P[i + 2]]; } }   // the rim's rightmost point: clear of the Measure card
    view.controls.target.set(...o); cam.position.set(o[0], o[1] + 300, o[2]); cam.up.set(0, 0, -1);
    cam.zoom = Math.min(12, 24 / r); view.updateFrustum(); cam.updateProjectionMatrix(); view.controls.update(); cam.updateMatrixWorld(); view.renderNow();
    const p = new V3(...rim).project(cam), b = view.canvas.getBoundingClientRect();
    return [b.left + (p.x + 1) / 2 * b.width, b.top + (1 - p.y) / 2 * b.height];
  });
  await page.waitForTimeout(400); await page.mouse.click(x, y); await page.waitForTimeout(700);
  const card = (await page.locator('[data-measure]').innerText()).replace(/\s+/g, ' ').slice(0, 200);
  return card;
}
const endMeasure = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((x) => x.type === 'hole').id)); await page.waitForTimeout(400); };

try {
  console.log('\n== 1. The size list; M3.5 and M30');
  await open({ round: false, points: [[0, 0]] });
  await addHole();
  const list = await sizes();
  const need = ['M3.5', 'M4.5', 'M14', 'M18', 'M20', 'M22', 'M24', 'M27', 'M30', 'M33', 'M36', 'M39', 'M42', 'M45', 'M48', 'M52'];
  ok(need.every((s) => list.includes(s)), 'Screw size lists M3.5, M4.5 and M18 to M52 (' + list.filter((s) => s.startsWith('M')).join(' ') + ')');
  await pick(SCREW, 'M3.5');
  ok((await hole()).d === 3.9 && (await measured()) === 3.9, 'M3.5 normal: diameter ' + (await hole()).d + ', measured on the solid ' + await measured());
  const small = await measureRim();
  ok(/3\.9(?!\d)/.test(small), 'Measure on the M3.5 rim: ' + small); await shot('m35-measure'); await endMeasure();
  await pick(SCREW, 'M30');
  ok((await hole()).d === 33 && (await measured()) === 33, 'M30 normal: diameter ' + (await hole()).d + ', measured on the solid ' + await measured());
  const card = await measureRim();
  ok(/33(?!\d)/.test(card), 'Measure on the M30 rim: ' + card); await shot('m30-measure'); await endMeasure();

  console.log('\n== 2. Types a size has no figure for');
  await pick(SCREW, 'M18');
  await pick(TYPE, 'cbore');
  let status = await h.statusText();
  ok((await hole()).kind === 'simple' && /no figures for M18/.test(status) && (await page.locator(TYPE).first().inputValue()) === 'simple', 'M18 to Counterbore is refused: ' + status);
  await shot('refused');
  await pick(SCREW, 'M4.5');
  await pick(TYPE, 'nut');
  status = await h.statusText();
  ok((await hole()).kind === 'simple' && /no figures for M4\.5/.test(status), 'M4.5 to Nut pocket is refused: ' + status);
  await pick(SCREW, 'M4');
  await pick(TYPE, 'cbore');
  let f = await hole();
  ok(f.d === 4.5 && f.cboreD === 7.5 && f.cboreDepth === 4.4, `M4 counterbore as before: ${f.d} / ${f.cboreD} / ${f.cboreDepth}`);
  const cb = await sizes();
  ok(!cb.includes('M18') && !cb.includes('M3.5') && !cb.includes('M52') && cb.includes('M30') && ['M2', 'M2.5', 'M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12', 'M16', 'M20', 'M24'].every((s) => cb.includes(s)), 'Counterbore offers ' + cb.filter((s) => s.startsWith('M')).join(' '));
  await pick(SCREW, 'M24');
  await pick(TYPE, 'nut');
  f = await hole();
  const nt = await sizes();
  ok(f.d === 26 && f.nutAF === 36.4 && f.nutDepth === 21.7 && nt.includes('M18') && !nt.includes('M4.5'), `M24 nut pocket as before: ${f.d} / ${f.nutAF} / ${f.nutDepth}; M18 offered, M4.5 not`);

  console.log('\n== 3. Bolt circle on a round flange');
  const four = [[30, 0], [0, 30], [-30, 0], [0, -30]];
  await open({ round: true, points: four, dim: true });
  await addHole();
  const line = page.locator('.pc-right [data-bolt-circle]');
  // the property grid shows the row in its own cells: read what is on screen
  const shown = async () => (/Bolt circle\s+([\d.]+ mm)/.exec(await right())?.[1] || '');
  ok((await shown()) === '60 mm' && /Bolt circle/.test(await right()), 'four holes 30 mm from the middle: Bolt circle ' + await shown());
  ok(/through the middle of each hole/.test(await right()) && /measured to the hole's middle/.test(await right()), 'both notes say the distance is to the hole\'s middle');
  await shot('bolt-circle');
  const dim = page.locator('.pc-right .pc-dimrow input').first();
  const setDim = async (v) => { await dim.click(); await dim.fill(v); await dim.press('Enter'); await page.waitForTimeout(500); await built(); await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((x) => x.type === 'hole').id)); await page.waitForTimeout(500); };
  await setDim('34');
  ok((await line.count()) === 0 && !/Bolt circle/.test(await right()), 'one hole moved to 34 mm: the line is gone');
  await shot('moved');
  await setDim('30');
  ok((await shown()) === '60 mm', 'back at 30 mm: ' + await shown());

  console.log('\n== 4. Rectangular face');
  await open({ round: false, points: four });
  await addHole();
  ok((await hole())?.type === 'hole' && (await line.count()) === 0 && !/Bolt circle/.test(await right()), 'four holes on a rectangle: no bolt circle line');
  await shot('rectangle');
  ok(h.problems.filter((p) => !/429/.test(p)).length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
