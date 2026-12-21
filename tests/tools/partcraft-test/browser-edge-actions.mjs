#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-edge-actions.mjs: MW.1050 on https://getcadcraft.com/lab/partcraft: Extrude / Revolve from edges picked on the part.
 * A solid from a closed flat loop (a pocket's rim, a hole's rim), a turned solid with one straight edge as the axis, a surface in
 * Surfaces from edges that do not close, the line that says which, and that the boss follows the pocket.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1050 --lab --timeout 600 -- tools/partcraft-test/browser-edge-actions.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const U = pathToFileURL(DEV).href;
(await import(U + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const P = await import(U + '/part.js'), S = await import(U + '/sketch.js');

/** A 40 × 20 × 10 block (top plane, up is +Y); opts: pocket (a 20 × 10 rectangle 4 deep in the top face), hole (a Ø6 through). */
const block = ({ pocket = false, hole = false } = {}) => {
  const p = P.newPart('Block');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]);
  if (hole) S.addCircle(sk, [20, 10], 3);
  const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e = P.addFeature(p, 'extrude', { sketch: s.id, depth: 10 });
  if (pocket) {
    const pk = S.newSketch(); S.addRect(pk, [10, 5], [30, 15]);
    const s2 = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: pk });
    P.addFeature(p, 'extrude', { sketch: s2.id, op: 'cut', depth: 4 });
  }
  return p;
};
const load = async (p) => { await pc((t) => window.partcraft.openText(t, 'Edges.partcraft.json'), P.toJSON(p)); await h.built(); await page.waitForTimeout(200); };
const vol = () => pc(() => window.partcraft.regen.stats.volume);
const nf = () => pc(() => window.partcraft.part.features.length);
const says = () => page.$eval('[data-props] [data-edge-says]', (e) => [e.dataset.edgeSays, e.textContent]).catch(() => null);
/** Shift-click the edge `i` of the built part where it shows (its middle, or the nearest pixel that picks it). */
const clickEdge = async (i, shift = true) => {
  const at = await pc((i) => {
    const w = window.partcraft, v = w.view3d, r = v.canvas.getBoundingClientRect(), e = w.regen.edges[i];
    const q = new v.camera.position.constructor(...e.at).project(v.camera);
    const cx = r.left + ((q.x + 1) / 2) * r.width, cy = r.top + ((1 - q.y) / 2) * r.height;
    for (let d = 0; d <= 12; d++) for (let dx = -d; dx <= d; dx++) for (let dy = -d; dy <= d; dy++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
      const hit = v.pickAt(cx + dx, cy + dy, { planes: false });
      if (hit && hit.kind === 'edge' && hit.edge === i) return [cx + dx, cy + dy];
    }
    return null;
  }, i);
  if (!at) return false;
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(at[0], at[1]);
  if (shift) await page.keyboard.up('Shift');
  return true;
};
const edgeIds = (fn) => pc((src) => { const f = eval(src); return window.partcraft.regen.edges.map((e, i) => (f(e, window.partcraft.regen) ? i : -1)).filter((i) => i >= 0); }, fn.toString());
const topFace = 'f2.end';

try {
  await h.open();
  console.log('\n== 1. a pocket: its four rim edges become a boss');
  await load(block({ pocket: true }));
  const v0 = await vol(), f0 = await nf(), u0 = await pc(() => window.partcraft.undoDepth);
  const rim = await edgeIds((e, r) => e.type === 'line' && e.faces.includes('f2.end') && e.faces.some((f) => /^f4/.test(f)) && Math.abs(e.a[1] - e.b[1]) < 1e-6);
  ok(rim.length === 4, `the pocket's rim has 4 edges (${rim.length}: ${JSON.stringify(await pc(() => window.partcraft.regen.edges.filter((e) => e.faces.includes('f2.end')).map((e) => e.faces.join('|'))))})`);
  let all = true;
  for (const i of rim) all = (await clickEdge(i)) && all;
  ok(all && (await pc(() => window.partcraft.multi.length)) === 4, 'four Shift-clicks pick the four rim edges');
  const sy = await says();
  ok(sy && sy[0] === 'solid' && /These 4 edges close a flat loop: a solid/.test(sy[1]), `the line says "${sy && sy[1]}"`);
  await shot('mw1050-1-says');
  ok((await page.$$('[data-props] [data-edge-action]')).length === 2, 'Extrude and Revolve buttons are there');
  await page.click('[data-props] [data-edge-action="extrude"]');
  await h.built(); await page.waitForTimeout(150);
  const last = await pc(() => window.partcraft.part.features.slice(-2).map((f) => [f.type, f.op, f.depth, f.plane?.kind]));
  ok((await nf()) === f0 + 2 && last[0][0] === 'sketch' && last[0][3] === 'face' && last[1][0] === 'extrude' && last[1][1] === 'add' && /stands on the picked edges 10 mm/.test(await h.statusText()), `a sketch on the shared face and an Extrude of 10 (${JSON.stringify(last)}); "${await h.statusText()}"`);
  ok((await pc(() => window.partcraft.sel?.kind)) === 'feature', 'the new Extrude is selected');
  await page.keyboard.type('6'); await page.keyboard.press('Enter'); await h.built();
  ok(h.nearRel(await vol(), v0 + 20 * 10 * 6, 1e-6), `typing 6 then Enter: the boss is 6 high, volume ${await vol()} (was ${v0})`);
  await shot('mw1050-1-boss');
  console.log('\n== 2. the boss follows the pocket');
  await pc(() => window.partcraft.commit('widen the pocket', () => {
    const f = window.partcraft.part.features.find((x) => x.type === 'sketch' && x.plane.kind === 'face' && x.sketch.entities.some((e) => e.type === 'point' && e.x === 30));
    for (const e of f.sketch.entities) if (e.type === 'point' && e.x === 30) e.x = 34;
  }));
  await h.built(); await page.waitForTimeout(200);
  ok(h.nearRel(await vol(), 8000 - 24 * 10 * 4 + 24 * 10 * 6, 1e-4) || h.nearRel(await vol(), 8000 - 24 * 10 * 4 + 24 * 10 * 6 + 0, 1e-3), `the pocket 24 wide: the boss follows (volume ${await vol()}, wanted ${8000 - 960 + 1440})`);
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await h.built();
  await page.keyboard.press('Control+z'); await h.built();
  await page.keyboard.press('Control+z'); await h.built();
  ok((await nf()) === f0 && (await pc(() => window.partcraft.undoDepth)) === u0, `Undo (depth, then one step for the sketch and the Extrude) removes both: ${await nf()} features`);

  console.log('\n== 3. a hole rim alone: a pin');
  await load(block({ hole: true }));
  const vh = await vol();
  const rimH = await edgeIds((e) => e.type === 'circle' && e.faces.includes('f2.end'));
  ok(rimH.length === 1 && (await clickEdge(rimH[0], false)), 'the hole rim picked alone');
  console.log('  (plain click: pick kind ' + (await pc(() => window.partcraft.pick?.kind)) + ', multi ' + (await pc(() => window.partcraft.multi.length)) + ')');
  const s3 = await says();
  ok(s3 && s3[0] === 'solid' && /These 1 edges close a flat loop/.test(s3[1]), `the line: "${s3 && s3[1]}"`);
  await page.click('[data-props] [data-edge-action="extrude"]');
  await h.built(); await page.waitForTimeout(150);
  ok(h.nearRel(await vol(), vh + Math.PI * 9 * 10, 0.01), `a pin of the hole's size: volume ${await vol()} (hole block ${vh})`);

  console.log('\n== 4. Revolve: a straight edge is the axis');
  await load(block({ hole: true }));
  const vh2 = await vol();
  const rim2 = await edgeIds((e) => e.type === 'circle' && e.faces.includes('f2.end'));
  const ax = await edgeIds((e) => e.type === 'line' && e.faces.includes('f2.end') && Math.abs(e.a[1] - e.b[1]) < 1e-6 && Math.abs(e.a[2] - e.b[2]) < 1e-6);
  await clickEdge(rim2[0], false); await clickEdge(ax[0]);
  ok((await pc(() => window.partcraft.multi.length)) === 2, 'the rim and one straight edge picked');
  await page.click('[data-props] [data-edge-action="revolve"]');
  await h.built(); await page.waitForTimeout(200);
  const rv = await pc(() => window.partcraft.part.features.at(-1));
  ok(rv.type === 'revolve' && (await vol()) > vh2 + 500 && /turns the picked edges/.test(await h.statusText()), `a turned solid about the edge: volume ${await vol()} (hole block ${vh2}); "${await h.statusText()}"`);
  await shot('mw1050-4-revolve');
  await load(block({ hole: true }));
  const rim3 = await edgeIds((e) => e.type === 'circle' && e.faces.includes('f2.end'));
  await clickEdge(rim3[0], false);
  await page.click('[data-props] [data-edge-action="revolve"]');
  await h.built(); await page.waitForTimeout(200);
  const rv2 = await pc(() => [window.partcraft.part.features.at(-1).type, window.partcraft.sel?.kind]);
  ok(rv2[0] === 'revolve' && rv2[1] === 'feature' && /no single straight edge/.test(await h.statusText()), `without a straight edge: the sketch and an open Revolve; "${await h.statusText()}"`);

  console.log('\n== 6. edges that leave the plane');
  await load(block());
  const near0 = (q) => Math.hypot(q[0] - 0, q[1] - 10, q[2] - 0) < 1e-6;
  const corner = await edgeIds((e) => e.type === 'line' && ([e.a, e.b].some((q) => Math.hypot(q[0], q[1] - 10, q[2]) < 1e-6)));
  const nonflat = corner.slice(0, 3);
  let c6 = true;
  for (const i of nonflat) c6 = (await clickEdge(i)) && c6;
  const s6 = await says();
  ok(c6 && s6 && /do not lie in one plane: a surface/.test(s6[1]), `${nonflat.length} edges: "${s6 && s6[1]}"`);

  console.log('\n== 5. three edges that do not close: a surface');
  await load(block());
  const topE = (await edgeIds((e) => e.type === 'line' && e.faces.includes('f2.end'))).slice(0, 3);
  const chain = topE;   // any three sides of the rectangle chain end to end
  let c5 = true;
  for (const i of chain) c5 = (await clickEdge(i)) && c5;
  const s5 = await says();
  ok(c5 && chain.length === 3 && s5 && s5[0] === 'open' && /lie in one plane but do not close: a surface/.test(s5[1]), `3 chained edges: "${s5 && s5[1]}"`);
  const u5 = await pc(() => window.partcraft.undoDepth), f5 = await nf();
  await page.click('[data-props] [data-edge-action="extrude"]');
  await page.waitForTimeout(800);
  const ws = await pc(() => window.partcraft.workspace);
  const items = await pc(() => (window.partcraft.part.studies?.nurbs?.items || []).map((i) => i.kind));
  ok(ws === 'surfaces' && items.includes('surface') && items.filter((k) => k === 'curve').length === 1, `Surfaces shows with ${JSON.stringify(items)}`);
  ok((await nf()) === f5 && (await pc(() => window.partcraft.undoDepth)) === u5, 'the part itself gained no feature and no undo step');
  await shot('mw1050-5-surface');
  await page.click('[data-nurbs-undo]');
  await page.waitForTimeout(300);
  const items2 = await pc(() => (window.partcraft.part.studies?.nurbs?.items || []).length);
  ok(items2 === 0, `one Undo in Surfaces takes the curve and the surface out (${items2} items left)`);
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
