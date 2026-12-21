#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-combine-preview.mjs — 0.16 MW.1152: the Combine preview math (combine-preview.js) on a block 40 x 40 x 20 and a cylinder of diameter 20
 * through it (height 40, centred), on the mesh kernel in Node. Volumes against the formulas, within the facet tolerance (64 facets: 1.6 %).
 *   node tools/partcraft-test/test-combine-preview.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const { default: Module } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await Module(); M.setup();
const CP = await import(DEV + 'combine-preview.js');
let fails = 0;
const ok = (c, name) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + name); };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);
const mesh = (m) => { const g = m.getMesh(); return { positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }; };
const box = (x, y, z, at = [0, 0, 0]) => mesh(M.Manifold.cube([x, y, z], true).translate(at));
const cyl = (d, h, at = [0, 0, 0], seg = 64) => mesh(M.Manifold.cylinder(h, d / 2, d / 2, seg, true).translate(at));
const vol = (m) => (m ? CP.meshVolume(m) : 0);

const B = box(40, 40, 20), C = cyl(20, 40);
const vBox = 40 * 40 * 20, vCylAll = Math.PI * 100 * 40, vIn = Math.PI * 100 * 20;   // cylinder inside the block: height 20
const T = 0.016;
{
  const r = CP.previewParts(M, B, [C], 'join');
  ok(near(vol(r.added), vCylAll - vIn, T), 'join: added = the two ends outside the block, ' + vol(r.added).toFixed(1) + ' vs ' + (vCylAll - vIn).toFixed(1));
  ok(!r.removed && !r.kept && !r.empty, 'join: nothing removed or kept');
}
{
  const r = CP.previewParts(M, B, [C], 'cut');
  ok(near(vol(r.removed), vIn, T), 'cut: removed = block inside the cylinder, ' + vol(r.removed).toFixed(1) + ' vs ' + vIn.toFixed(1));
  ok(!r.added && !r.kept, 'cut: no added or kept');
}
{
  const r = CP.previewParts(M, B, [C], 'intersect');
  ok(near(vol(r.kept), vIn, T), 'intersect: kept = the shared part, ' + vol(r.kept).toFixed(1));
  ok(near(vol(r.removed), vBox - vIn, T), 'intersect: removed = block outside the cylinder, ' + vol(r.removed).toFixed(1) + ' vs ' + (vBox - vIn).toFixed(1));
}
{   // two tools: a second cylinder across the block at x offset; cut takes the union (overlap counted once)
  const C2 = cyl(20, 40, [15, 0, 0]);
  const u = M.Manifold.union([M.Manifold.cylinder(40, 10, 10, 64, true), M.Manifold.cylinder(40, 10, 10, 64, true).translate([15, 0, 0])]);
  const want = M.Manifold.cube([40, 40, 20], true).intersect(u).volume();
  const r = CP.previewParts(M, B, [C, C2], 'cut');
  ok(near(vol(r.removed), want, 0.005), 'cut, two tools: the union once, ' + vol(r.removed).toFixed(1) + ' vs ' + want.toFixed(1));
  const r2 = CP.previewParts(M, B, [C, C2], 'intersect');
  const both = M.Manifold.cube([40, 40, 20], true).intersect(M.Manifold.cylinder(40, 10, 10, 64, true)).intersect(M.Manifold.cylinder(40, 10, 10, 64, true).translate([15, 0, 0])).volume();
  ok(near(vol(r2.kept), both, 0.005), 'intersect, two tools: only what every tool shares, ' + vol(r2.kept).toFixed(1));
}
{   // a tool that does not touch
  const far = cyl(10, 10, [200, 0, 0]);
  const c = CP.previewParts(M, B, [far], 'cut'), j = CP.previewParts(M, B, [far], 'join'), i = CP.previewParts(M, B, [far], 'intersect');
  ok(c.removed === null && c.empty === true, 'cut, apart: nothing removed, empty is said');
  ok(vol(j.added) > 0 && !j.empty, 'join, apart: the tool is all added');
  ok(i.kept === null && i.empty === true && near(vol(i.removed), vBox, 1e-4), 'intersect, apart: nothing kept, empty, the whole target removed');
}
{   // bodies that only touch: a sliver is dropped
  const touch = box(10, 10, 10, [0, 0, 15]);   // sits on the top face (z = 10): shares a face only
  const r = CP.previewParts(M, B, [touch], 'cut');
  ok(r.removed === null && r.empty === true, 'touching bodies: no sliver in the cut');
}
{   // the budget
  const r = CP.previewParts(M, B, [C], 'cut', false, { budget: 100 });
  ok(r.tooLarge === true && r.added === null && r.removed === null && r.tris > 100, 'budget: over it → tooLarge, nothing computed (' + r.tris + ' triangles)');
  ok(CP.PREVIEW_BUDGET === 300000, 'budget is 300,000 (400k took 1.7 s)');
}
{   // measurement: a body of about 200,000 triangles each (two spheres of high detail) → time and the decision
  const big = (at) => mesh(M.Manifold.sphere(10, 632).translate(at));   // 632 segments ≈ 200k triangles
  const a = big([0, 0, 0]), b = big([6, 0, 0]);
  const n = a.indices.length / 3 + b.indices.length / 3;
  const t0 = performance.now();
  const r = CP.previewParts(M, a, [b], 'cut', false, { budget: 1e9 });
  const ms = performance.now() - t0;
  console.log('  measured: ' + n + ' triangles in, cut preview in ' + ms.toFixed(0) + ' ms, result ' + (r.removed ? r.removed.indices.length / 3 : 0) + ' triangles');
  ok(r.removed && vol(r.removed) > 0, 'two large bodies still compute');
  ok(!!CP.previewParts(M, a, [b], 'cut').tooLarge === (n > CP.PREVIEW_BUDGET), 'default budget decides by the triangles handed in (' + n + ')');
}
{   // the asker: newest wins, at most one run per 150 ms
  let t = 0, due = null, runs = [];
  const timers = { set: (f, d) => { due = { f, at: t + d }; return 1; }, clear: () => { due = null; }, now: () => t };
  const A = CP.makeAsker(async (x) => { runs.push(x); return x; }, 150, timers);
  const p1 = A.ask(1); const p2 = A.ask(2);
  t = 10; due.f(); const r2 = await p2;
  ok(runs.length === 1 && runs[0] === 2 && r2 === 2, 'asker: a newer ask replaces the older one');
  t = 20; A.ask(3); ok(due.at === 20 + 140, 'asker: the next run waits out the 150 ms');
  A.stop(); ok(due === null, 'asker: stop drops a waiting ask');
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
