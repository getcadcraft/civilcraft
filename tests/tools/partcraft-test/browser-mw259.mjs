#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw259.mjs — Curve from edges and Rebuild curve to a tolerance on /lab/partcraft (0.14 MW.259), with real clicks in the view:
 * a block with a round hole (one straight edge and the rim: a line and an exact circle; the top face: one closed curve), a loft (its
 * four edges), a curve through 40 points rebuilt to 0.05 mm, one Undo for each, and the copies stay when the block changes.
 *   PC_EXACT=0 flock /var/lock/cadcraft-browser.lock node tools/partcraft-test/browser-mw259.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out });
const { page, ok, pc, built, shot } = h;
const refused = [];
h.ctx.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + new URL(r.url()).pathname); });
// the page is loaded again with the listener on, so a refused request has its address
h.problems.length = 0;
await h.open();
const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');

const items = () => pc(() => (window.partcraft.part.studies?.nurbs?.items || []).map((i) => ({ id: i.id, kind: i.kind, name: i.name, curve: i.curve || null })));
const curves = async () => (await items()).filter((i) => i.kind === 'curve');
const status = async () => (await h.statusText()).trim();
const note = () => page.$$eval('[data-nurbs-panel] .nui-note[aria-live]', (x) => x.map((e) => e.textContent).join(' '));
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
/** Click the view at one of these places in space until the list of picks grows. */
async function clickAt(places) {
  const count = () => page.$$eval('[data-nurbs-edge-picks] li', (x) => x.length);
  const had = await count();
  for (const p of places) {
    const at = await proj(p);
    await page.mouse.move(at[0], at[1]); await page.waitForTimeout(120);
    await page.mouse.click(at[0], at[1]); await page.waitForTimeout(250);
    if (await count() > had) return true;
  }
  return false;
}
const picks = () => page.$$eval('[data-nurbs-edge-picks] li', (x) => x.map((e) => e.textContent.trim()));
const run = async () => { await page.click('[data-nurbs-run]'); await page.waitForTimeout(250); };
const undo = async () => { await page.click('[data-nurbs-undo]'); await page.waitForTimeout(250); };
const length = (c) => c.cvs.slice(1).reduce((s, p, i) => s + Math.hypot(...p.map((v, k) => v - c.cvs[i][k])), 0);

try {
  console.log('\n== 0.14 MW.259: Curve from edges, Rebuild curve to a tolerance');
  const part = P.newPart('Block'), sk = S.newSketch();
  S.addRect(sk, [0, 0], [40, 30]); S.addCircle(sk, [20, 15], 6);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth: 20 });
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(part));
  await built();
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]');
  await pc(() => { window.partcraft.view.setView?.('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(700);
  const G = await pc(() => ({ bb: window.partcraft.regen.stats.bbox, edges: window.partcraft.regen.edges.map((e) => ({ type: e.type, a: e.a, b: e.b, circ: e.circ || null })) }));
  const top = G.bb.max[1];
  const lines = G.edges.filter((e) => e.type === 'line' && Math.abs(e.a[1] - top) < 1e-6 && Math.abs(e.b[1] - top) < 1e-6);
  const rim = G.edges.find((e) => e.type === 'circle' && Math.abs(e.circ.c[1] - top) < 1e-3);
  ok(lines.length === 4 && !!rim, `the block's top has four straight edges and the hole's rim (kernel: ${await pc(() => (window.partcraft.useExact ? 'exact' : 'mesh'))})`);
  const mid = (e, f) => e.a.map((v, k) => v + (e.b[k] - v) * f);
  const onRim = (a) => [rim.circ.c[0] + rim.circ.r * Math.cos(a), top, rim.circ.c[2] + rim.circ.r * Math.sin(a)];

  // 1. one straight edge and the rim
  await page.click('[data-nurbs-start="curve.edges"]');
  ok(await page.isDisabled('[data-nurbs-run]'), 'nothing picked yet: Make is off');
  let got = false;
  for (const l of lines) if ((got = await clickAt([mid(l, 0.5), mid(l, 0.3)]))) break;
  ok(got, 'a straight edge clicked in the view: ' + (await picks()).join(' | '));
  ok(await clickAt([0.3, 1.6, 2.6, 4, 5.2].map(onRim)), 'the rim clicked in the view: ' + (await picks()).join(' | '));
  await shot('mw259-1-picked');
  await run();
  let c = await curves();
  const circle = c.find((x) => x.curve.w);
  ok(c.length === 2 && c.some((x) => x.curve.deg === 1 && x.curve.cvs.length === 2) && !!circle, 'two curves: a line and a rational curve — ' + c.map((x) => x.name).join(', '));
  const N = await import('../../public_html/assets/apps/partcraft/dev/nurbs/index.js');
  const off = circle ? Math.max(...Array.from({ length: 81 }, (_, i) => Math.abs(Math.hypot(...N.curve.point(circle.curve, i / 80).map((v, k) => v - rim.circ.c[k])) - 6))) : 1;
  ok(off < 1e-5 && /R6$/.test(circle.name), `the circle is exact: radius 6 within ${off.toExponential(2)} mm everywhere, named "${circle?.name}"`);
  ok(/Exact radius: 6 mm/.test(await note()), 'the panel says: ' + await note());
  await shot('mw259-2-curves');
  await undo();
  ok((await curves()).length === 0, 'one Undo takes both back');

  // 2. the border of the top face
  await page.click('[data-nurbs-start="curve.edges"]');
  const x0 = G.bb.min[0], x1 = G.bb.max[0], z0 = G.bb.min[2], z1 = G.bb.max[2];
  ok(await clickAt([[x0 + 5, top, z0 + 5], [x1 - 5, top, z1 - 5]]), 'the top face clicked: ' + (await picks()).join(' | '));
  await shot('mw259-3-face');
  await run();
  c = await curves();
  const closed = (cv) => Math.hypot(...cv.cvs[0].map((v, k) => v - cv.cvs.at(-1)[k])) < 1e-6;
  ok(c.length === 1 && closed(c[0].curve) && Math.abs(length(c[0].curve) - 140) < 1e-4, `the top face's border: one closed curve, ${c[0] && length(c[0].curve).toFixed(4)} mm round (40 × 30)`);
  ok(/Inner borders left out: 1 /.test(await note()), 'and the panel says the hole was left out: ' + await note());
  // holes too
  await page.click('[data-nurbs-start="curve.edges"]');
  await clickAt([[x0 + 5, top, z0 + 5], [x1 - 5, top, z1 - 5]]);
  await page.check('[data-nurbs-opt="holes"]');
  await run();
  ok((await curves()).length === 3, 'with Holes too: the border and the rim, two more curves');
  await undo();

  // 5. the block changes: the copy stays
  const before = JSON.stringify(await curves());
  await pc(() => { const p = window.partcraft; p.commit('depth', () => { p.part.features.find((f) => f.type === 'extrude').depth = 35; }); });
  await built(); await page.waitForTimeout(300);
  ok(Math.abs(await pc(() => window.partcraft.regen.stats.bbox.max[1]) - 35) < 1e-4 && JSON.stringify(await curves()) === before, 'the block made 35 mm tall: the copied curve stays where it was');
  await undo();
  ok((await curves()).length === 0, 'one Undo takes the border back');

  // 3. a lofted surface: its four edges
  const typed = async (pts) => { await page.click('[data-nurbs-start="curve.points"]'); await page.fill('[data-nurbs-points]', pts); await page.press('[data-nurbs-points]', 'Tab'); await run(); };
  await typed('60, 0, 0\n85, 10, 0\n110, 0, 0');
  await typed('60, 0, 30\n85, -10, 30\n110, 0, 30');
  await page.click('[data-nurbs-start="surface.loft"]');
  for (const it of await items()) await page.click(`[data-nurbs-pick="${it.id}"]`);
  await run();
  const surf = (await items()).find((i) => i.kind === 'surface');
  ok(!!surf, 'a lofted surface');
  await page.click('[data-nurbs-start="curve.edges"]');
  await page.click(`[data-nurbs-pick="${surf.id}"]`);
  await run();
  ok((await curves()).length === 6, 'Curve from edges on the surface: four curves on its edges (two drawn + four)');
  const sj = await pc(() => window.partcraft.part.studies.nurbs.items.find((i) => i.kind === 'surface').surface);
  const sides = (await curves()).slice(2).map((x, i) => N.curve.sameCurve(x.curve, N.surface.edgeCurve(sj, N.surface.EDGES[i]), 1e-9));
  ok(sides.length === 4 && sides.every(Boolean), 'each lies exactly on one edge of the surface');
  await pc(() => { const v = window.partcraft.view; v.camera.position.set(85 + 90, 90, 15 + 120); v.controls.target.set(85, 0, 15); v.controls.update(); v.render(); });
  await shot('mw259-4-loft-border');
  await undo();
  ok((await curves()).length === 2, 'one Undo takes the four back');

  // 4. forty points along a gentle arc, rebuilt to 0.05 mm
  const arc = Array.from({ length: 40 }, (_, i) => { const a = 0.9 + 1.3 * i / 39; return [(100 * Math.cos(a)).toFixed(6), (100 * Math.sin(a) - 60).toFixed(6), '60']; });
  await typed(arc.map((p) => p.join(', ')).join('\n'));
  const drawn = (await curves()).at(-1);
  ok(drawn.curve.cvs.length === 40, 'a curve through 40 points: 40 control points');
  await page.click('[data-nurbs-start="curve.rebuild"]');
  await page.click(`[data-nurbs-pick="${drawn.id}"]`);
  ok(await page.isVisible('[data-nurbs-opt="count"]') && !(await page.$('[data-nurbs-opt="tol"]')), 'Rebuild curve starts By count (the count field, no tolerance)');
  await page.selectOption('[data-nurbs-opt="method"]', 'tolerance');
  ok(await page.isVisible('[data-nurbs-opt="tol"]') && !(await page.$('[data-nurbs-opt="count"]')), 'To a tolerance shows the tolerance instead');
  await page.fill('[data-nurbs-opt="tol"]', '0.05'); await page.press('[data-nurbs-opt="tol"]', 'Tab');
  await shot('mw259-5-rebuild-form');
  await run();
  const line = await note();
  const m = /(\d+) control points kept \(was 40\), greatest distance ([\d.]+) mm/.exec(line);
  const after = (await curves()).at(-1);
  const far = Math.max(...arc.map((p) => N.curve.closestParam(after.curve, p.map(Number)).d));
  ok(m && +m[1] < 12 && +m[2] <= 0.05 && after.curve.cvs.length === +m[1] && far <= 0.05, `the line says "${line}"; the 40 points are within ${far.toFixed(5)} mm of the new curve`);
  await shot('mw259-6-rebuilt');
  await undo();
  ok((await curves()).at(-1).curve.cvs.length === 40, 'one Undo brings the 40 control points back');
  const keys = await page.$$eval('[data-nurbs-panel]', (x) => (x[0].textContent.match(/\b(nurbs|surf)\.[a-z_.]+/g) || []));
  ok(!keys.length, 'no word key shows in the panel ' + keys.join(' '));
  // the account's library connection is rate limited when checks sign in often; nothing of this feature
  const limited = refused.length > 0 && refused.every((r) => r === '429 /api/library/connect-auto');
  const errors = h.problems.filter((p) => !(limited && /status of 429/.test(p)));
  ok(!errors.length, 'no console errors ' + [...errors.slice(0, 3), ...refused.slice(0, 5)].join(' | ') + (limited ? ' (only the rate-limited library connection)' : ''));
} catch (e) { ok(false, 'threw: ' + (e.stack || e)); await shot('mw259-threw'); }
await h.finish();
