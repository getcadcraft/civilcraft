#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-import-reduce.mjs — 0.14 MW.512: Reduce on import (import-reduce.js). Small fixtures only (a few thousand triangles):
 * planKeep (small objects keep theirs), the counts that come out, borders / material edges / UV seams stay where they were,
 * a closed sphere stays closed (no open edge appears), names + paints + UVs survive in a Mesh, the Decimate modifier is unchanged.
 *   node tools/modelcraft-test/test-import-reduce.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '../../public_html/assets/apps/modelcraft/dev');
const imp = (rel) => import(pathToFileURL(path.join(APP, rel)));
const { Mesh } = await imp('mesh.js');
const R = await imp('import-reduce.js');
const { decimateTris } = await imp('mesh/modifiers.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };

// planKeep
{
  const k = R.planKeep([100, 1000, 100000], { target: 20000 });
  ok(k[0] === 100 && k[1] === 1000 && k[2] <= 18900 && k[2] >= 18800, 'planKeep small ones keep theirs ' + k);
  const s = R.planKeep([1000, 1000], { share: 0.25 });
  ok(s[0] === 250 && s[1] === 250, 'planKeep share ' + s);
  ok(R.planKeep([10, 10], { target: 500 }).join() === '10,10', 'planKeep never above count');
}
// fixtures
function sphere(div) {   // an icosphere, radius 0.5 m, 64-bit
  const t = (1 + Math.sqrt(5)) / 2;
  let P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => { const l = Math.hypot(...p); return p.map((x) => x / l * 0.5); });
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < div; d++) {
    const mid = new Map(), G = [];
    const m = (a, b) => { const k = a < b ? a + ',' + b : b + ',' + a; if (!mid.has(k)) { const q = P[a].map((x, i) => (x + P[b][i]) / 2), l = Math.hypot(...q); P.push(q.map((x) => x / l * 0.5)); mid.set(k, P.length - 1); } return mid.get(k); };
    for (const [a, b, c] of F) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); G.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    F = G;
  }
  return Mesh.fromLists(P, F);
}
function plate(n) {   // n x n quads, 2 materials (left/right half), a UV layer with a seam down the middle
  const P = [], F = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) P.push([i * 0.01, j * 0.01, 0.002 * Math.sin(i / 4) * Math.cos(j / 5)]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) F.push([j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i]);
  const m = Mesh.fromLists(P, F);
  m.paints = ['#ff0000', '#0000ff'];
  for (let f = 0; f < m.nf; f++) m.fMat[f] = (f % n) < n / 2 ? 0 : 1;
  m.addAttr('uv', 'corner', 2, 'f32');
  for (let f = 0; f < m.nf; f++) { const col = f % n; m.faceCorners(f, []).forEach((h) => { const v = m.hV[h]; m.setAttr('uv', h, [(P[v][0] / (n * 0.01)) + (col >= n / 2 ? 5 : 0), P[v][1] / (n * 0.01)]); }); }
  return m;
}
const bb = (p) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[i + k]); b[k + 3] = Math.max(b[k + 3], p[i + k]); } return b; };

// a closed sphere
{
  const m = sphere(4), a = m.toArrays(), n0 = R.countTris(a);
  ok(n0 === 5120, 'sphere triangles ' + n0);
  const r = R.reduceArrays(a, Math.round(n0 * 0.25));
  ok(r && r.after <= Math.round(n0 * 0.25) + 2, 'sphere reduced to a quarter: ' + (r && r.after));
  ok(r.open[0] === 0 && r.open[1] === 0, 'closed stays closed: open edges ' + r.open);
  const m2 = Mesh.fromArrays(r.arrays);
  ok(m2.nf === r.after, 'rebuilt mesh faces ' + m2.nf);
  const b0 = r.box[0], b1 = r.box[1];
  const shift = Math.max(...b0.map((x, i) => Math.abs(x - b1[i])));
  ok(shift < 0.02, 'bounds shift under 2 cm on a 1 m sphere: ' + shift);
  console.log('sphere: ' + n0 + ' -> ' + r.after + ' triangles, open edges ' + r.open.join('->') + ', box shift ' + shift.toExponential(2) + ' m');
}
// a plate with borders, two materials, UV seam
{
  const m = plate(40), a = m.toArrays(), n0 = R.countTris(a);
  ok(n0 === 3200, 'plate triangles ' + n0);
  const r = R.reduceArrays(a, 800);
  ok(r && r.after < n0 && r.after >= 4, 'plate reduced: ' + (r && r.after));
  // every vertex of the border, of the material edge and the seam is still there at the same place
  const keep = new Set(); for (let i = 0; i < r.arrays.p.length; i += 3) keep.add(r.arrays.p[i].toFixed(9) + ',' + r.arrays.p[i + 1].toFixed(9) + ',' + r.arrays.p[i + 2].toFixed(9));
  let miss = 0, locked = 0;
  for (let j = 0; j <= 40; j++) for (let i = 0; i <= 40; i++) {
    const edge = i === 0 || i === 40 || j === 0 || j === 40 || i === 20;
    if (!edge) continue; locked++;
    const v = a.p.subarray((j * 41 + i) * 3, (j * 41 + i) * 3 + 3);
    if (!keep.has(v[0].toFixed(9) + ',' + v[1].toFixed(9) + ',' + v[2].toFixed(9))) miss++;
  }
  ok(miss === 0, 'border, material edge and UV seam vertices unmoved (missing ' + miss + ' of ' + locked + ')');
  const m2 = Mesh.fromArrays(r.arrays);
  ok(m2.paints.length === 2 && m2.attrs.has('uv'), 'paints and uv layer kept');
  const red = new Set(), blue = new Set();
  for (let f = 0; f < m2.nf; f++) (m2.fMat[f] === 0 ? red : blue).add(f);
  ok(red.size > 0 && blue.size > 0, 'both materials survive ' + red.size + '/' + blue.size);
  let bad = 0; const uv = m2.attrs.get('uv').col.a;
  for (let f = 0; f < m2.nf; f++) { const cs = m2.faceCorners(f, []); for (const h of cs) { const x = m2.P[m2.hV[h] * 3], u = uv[h * 2]; const right = m2.fMat[f] === 1; if (right ? u < 5 + 0.49 : u > 0.51) bad++; } }
  ok(bad === 0, 'UVs stay on their own side of the seam (bad ' + bad + ')');
  const b0 = bb(a.p), b1 = bb(r.arrays.p);
  ok([0, 1, 3, 4].every((i) => Math.abs(b0[i] - b1[i]) < 1e-12), 'plate outline (x, y bounds) identical: the border is locked');
  console.log('plate height range ' + (b0[5] - b0[2]).toExponential(3) + ' -> ' + (b1[5] - b1[2]).toExponential(3) + ' m (interior points may be pulled in)');
  console.log('plate: ' + n0 + ' -> ' + r.after + ' triangles, ' + locked + ' border/material/seam vertices held');
}
// flat-shaded file: every edge flagged sharp, yet it still reduces; a real 90-degree fold keeps its line
{
  const a = sphere(4).toArrays(); a.hf.fill(8);
  const r = R.reduceArrays(a, 1280);
  ok(r && r.after <= 1282 && r.locked === 0, 'every edge flagged sharp (flat shading) does not hold the surface: ' + (r && r.after) + ' kept, ' + (r && r.locked) + ' held');
  const P = [], F = [], n = 20;   // two 20 x 20 quad leaves folded 90 degrees along x = 0.2
  for (let j = 0; j <= n; j++) for (let i = 0; i <= 2 * n; i++) { const x = i * 0.01; P.push(i <= n ? [x, j * 0.01, 0] : [n * 0.01, j * 0.01, (i - n) * 0.01]); }
  const w = 2 * n + 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < 2 * n; i++) F.push([j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i]);
  const m = Mesh.fromLists(P, F);
  for (let h = 0; h < m.nh; h++) m.hFl[h] |= 8;
  const b = m.toArrays(), r2 = R.reduceArrays(b, 200);
  const have = new Set(); for (let i = 0; i < r2.arrays.p.length; i += 3) have.add(r2.arrays.p[i].toFixed(9) + ',' + r2.arrays.p[i + 1].toFixed(9) + ',' + r2.arrays.p[i + 2].toFixed(9));
  let missing = 0; for (let j = 0; j <= n; j++) if (!have.has((n * 0.01).toFixed(9) + ',' + (j * 0.01).toFixed(9) + ',' + (0).toFixed(9))) missing++;
  ok(r2 && r2.after < 800 && missing === 0, 'the fold line stays: ' + r2.before + ' -> ' + r2.after + ', fold vertices missing ' + missing);
}
// nothing to do, job, cancel
{
  const a = sphere(1).toArrays();
  ok(R.reduceArrays(a, 100) === null, 'under the target: null');
  ok(R.reduceJob({ mesh: sphere(3).toArrays(), target: 200 }, { cancelled: () => false }).after <= 205, 'reduceJob');
  ok(R.reduceJob({ mesh: sphere(3).toArrays(), target: 200 }, { cancelled: () => true }).cancelled === true, 'cancelled');
}
// Decimate modifier unchanged by the new options
{
  const m = sphere(3), T = m.triangulate({ hidden: true }), pos = new Float64Array(m.P.subarray(0, m.nv * 3)), tri = new Uint32Array(T.n * 3);
  for (let i = 0; i < T.n * 3; i++) tri[i] = m.hV[T.tri[i]];
  const r = decimateTris(pos, tri, 300);
  ok(r.tri.length / 3 <= 305 && r.tri.length / 3 > 200, 'decimateTris plain ' + r.tri.length / 3);
}
// MW.812: Decimate to a triangle count, walls kept apart
{
  const { cleanMods, applyMod } = await imp('mesh/modifiers.js');
  const { conflict } = await imp('mesh/decimate-guard.js');
  const { BoxTree } = await imp('bvh.js');
  // open edges, and pairs of triangles that meet away from what they share (every near pair tested)
  const faults = (m) => {
    const T = m.triangulate({ hidden: true }), P = m.P, tv = [...T.tri].slice(0, T.n * 3).map((h) => m.hV[h]), E = new Map();
    const boxes = new Float64Array(T.n * 6);
    for (let t = 0; t < T.n; t++) for (let k = 0; k < 3; k++) {
      const x = [0, 1, 2].map((i) => P[tv[t * 3 + i] * 3 + k]); boxes[t * 6 + k] = Math.min(...x) - 1e-7; boxes[t * 6 + 3 + k] = Math.max(...x) + 1e-7;
      const u = tv[t * 3 + k], v = tv[t * 3 + (k + 1) % 3], key = u < v ? u + ',' + v : v + ',' + u; E.set(key, (E.get(key) || 0) + 1);
    }
    const tree = new BoxTree(boxes); let meet = 0;
    for (let t = 0; t < T.n; t++) {
      const b = boxes.subarray(t * 6, t * 6 + 6), a = tv.slice(t * 3, t * 3 + 3);
      tree.walk((lo, hi) => [0, 1, 2].every((k) => lo[k] <= b[k + 3] && hi[k] >= b[k]), (u) => { if (u > t) { const c = tv.slice(u * 3, u * 3 + 3); if (conflict(a, P, a[0], a[1], a[2], c, P, c[0], c[1], c[2], 1e-8)) meet++; } return false; });
    }
    return { tris: T.n, open: [...E.values()].filter((n) => n !== 2).length, meet };
  };
  // a hollow box, two shells `w` apart, each face n x n
  const hollow = (w, n) => {
    const P = [], F = [], key = new Map();
    for (const [lo, hi, inward] of [[[0, 0, 0], [0.1, 0.1, 0.06], false], [[w, w, w], [0.1 - w, 0.1 - w, 0.06 - w], true]]) {
      for (let a = 0; a < 3; a++) for (const side of [0, 1]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const u = (a + 1) % 3, v = (a + 2) % 3;
        const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([s, t]) => { const p = [0, 0, 0]; p[a] = side ? hi[a] : lo[a]; p[u] = lo[u] + (hi[u] - lo[u]) * s / n; p[v] = lo[v] + (hi[v] - lo[v]) * t / n; const k = p.map((x) => x.toFixed(9)).join(); if (!key.has(k)) { key.set(k, P.length); P.push(p); } return key.get(k); });
        if ((side === 0) !== inward) q.reverse();
        F.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]);
      }
    }
    return Mesh.fromLists(P, F);
  };
  const ball = (div, w) => {
    const o = sphere(div), pts = [], n = o.nv, faces = [];
    for (const r of [1, 1 - w / 0.5]) for (let v = 0; v < n; v++) pts.push([o.P[v * 3] * r, o.P[v * 3 + 1] * r, o.P[v * 3 + 2] * r]);
    for (let f = 0; f < o.nf; f++) { const vs = o.faceCorners(f, []).map((h) => o.hV[h]); faces.push(vs, [vs[0] + n, vs[2] + n, vs[1] + n]); }
    return Mesh.fromLists(pts, faces);
  };
  const run = (m, params) => { const info = {}; const out = applyMod(m, cleanMods([{ type: 'decimate', params }])[0], { info }); return { out, info: info.decimate }; };
  const box = hollow(0.001, 29);
  const r = run(box, { mode: 'count', count: 2000 }), f = faults(r.out);
  ok(box.nf === 20184 && f.tris <= 2000 && f.tris >= 1980 && f.open === 0 && f.meet === 0, 'hollow box 20,184 asked for 2,000: ' + JSON.stringify(f));
  ok(r.info.got === f.tris && r.info.before === 20184 && r.info.asked === 2000, 'info says the count ' + JSON.stringify(r.info));
  // curved thin walls: a share lets them cross, a count does not
  const thin = ball(3, 0.0005);
  const bad = faults(run(thin, { ratio: 0.2 }).out), good = run(thin, { mode: 'count', count: Math.round(thin.nf * 0.2) }), g = faults(good.out);
  ok(bad.meet > 0 && g.meet === 0 && g.open === 0, 'thin hollow ball: share crosses ' + bad.meet + ', count ' + JSON.stringify(g));
  // a count no closed shells can reach: it stops and says the number
  const low = run(hollow(0.001, 4), { mode: 'count', count: 4 }), l = faults(low.out);
  ok(low.info.got > 4 && low.info.got === l.tris && l.open === 0 && l.meet === 0, 'stops short and says so: ' + JSON.stringify(l));
  // a file from before has a share only: the same result as the plain reducer
  const old = cleanMods([{ type: 'decimate', params: { ratio: 0.25 } }])[0].params;
  ok(old.mode === 'share' && old.ratio === 0.25, 'old share params ' + JSON.stringify(old));
  const s3 = sphere(3), T = s3.triangulate({ hidden: true }), tri = Uint32Array.from({ length: T.n * 3 }, (_, i) => s3.hV[T.tri[i]]);
  const plain = decimateTris(new Float64Array(s3.P.subarray(0, s3.nv * 3)), tri, Math.round(T.n * 0.25));
  ok(run(s3, { ratio: 0.25 }).out.nf === plain.tri.length / 3, 'share mode counts as before');
  ok(run(s3, { mode: 'count', count: 1e6 }).out.nf === s3.nf, 'a count above the mesh leaves it alone');
}
console.log(`import-reduce: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
