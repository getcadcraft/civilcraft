#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terrain-brush-test.mjs: MW.290 (BimCraft): the ground brush (res-terrain-brush.js): each mode by numbers on a 40 x 40 m grid (mm), fixed
 * points and the boundary never move, densify stops at the limit and keeps the mesh whole, strokeCutFill against hand values.
 *   node tools/bimcraft-test/terrain-brush-test.mjs
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const APP = '/var/www/CADCRAFT/getcadcraft.com/public_html/assets/apps/bimcraft/dev';
const B = await import(pathToFileURL(path.join(APP, 'res-terrain-brush.js')).href);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, m + ' (got ' + a + ', want ' + b + ' ± ' + tol + ')');

function grid(side, step, z = 0) {
  const n = side / step + 1, pts = [], faces = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pts.push({ x: i * step, y: j * step, z });
  for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; faces.push([a, b, d], [a, d, c]); }
  return { pts, faces, n };
}
const apply = (g, ch) => { for (const c of ch) g.pts[c.i].z = c.z; };
const idx = (g, x, y) => g.pts.findIndex((p) => p.x === x && p.y === y);
const total = (g, after) => B.strokeCutFill(g.pts, after, g.faces);

// weight
near(B.brushWeight(0, 4000, 1), 1, 1e-12, 'weight at the middle');
near(B.brushWeight(4000, 4000, 1), 0, 1e-12, 'weight at the rim');
near(B.brushWeight(2000, 4000, 1), 0.5, 1e-12, 'weight halfway, full bell');
near(B.brushWeight(1999, 4000, 0), 1, 1e-12, 'hard edge');

// 1. raise 4 m, 0.5 m, at the middle of 40 x 40 m: 500 mm grid
{
  const g = grid(40000, 500), c = idx(g, 20000, 20000);
  const ch = B.brushStroke(g.pts, g.faces, { mode: 'raise', at: [{ x: 20000, y: 20000 }], r: 4000, amount: 500, falloff: 1 });
  near(ch.find((x) => x.i === c).z, 500, 1e-9, 'raise: the middle is 0.5 m up');
  ok(ch.every((x) => Math.hypot(g.pts[x.i].x - 20000, g.pts[x.i].y - 20000) < 4000), 'raise: nothing outside the radius');
  const after = g.pts.map((p) => p.z); for (const x of ch) after[x.i] = x.z;
  const v = total(g, after);
  // bell volume: amount · r² · 2π · (1/4 − 1/π²) = 0.5 · 16 · 0.93417 = 7.473 m³ (mm: ×1e9)
  const want = 500 * 4000 * 4000 * 2 * Math.PI * (0.25 - 1 / (Math.PI * Math.PI));
  near(v.fill / want, 1, 0.02, 'raise: fill is the bell volume (7.47 m³)');
  near(v.cut, 0, 1e-6, 'raise: cut is 0');
  // lower mirrors
  const lo = B.brushStroke(g.pts, g.faces, { mode: 'lower', at: [{ x: 20000, y: 20000 }], r: 4000, amount: 500 });
  near(lo.find((x) => x.i === c).z, -500, 1e-9, 'lower: the middle is 0.5 m down');
  // 3. flatten the mound to 250
  apply(g, ch);
  const fl = B.brushStroke(g.pts, g.faces, { mode: 'flatten', at: [{ x: 20000, y: 20000 }], r: 4000, target: 250, falloff: 1 });
  near(fl.find((x) => x.i === c).z, 250, 1e-9, 'flatten: the top is level at 0.25');
  const fl2 = B.brushStroke(g.pts, g.faces, { mode: 'flatten', at: [{ x: 20000, y: 20000 }], r: 4000, target: 250, falloff: 0.5 });
  ok(fl2.filter((x) => Math.hypot(g.pts[x.i].x - 20000, g.pts[x.i].y - 20000) <= 2000).every((x) => x.z === 250), 'flatten: a hard core of half the radius is exactly level');
  // 3b. smooth lowers a spike of three raises
  const g2 = grid(40000, 500), c2 = idx(g2, 20000, 20000);
  for (let k = 0; k < 3; k++) apply(g2, B.brushStroke(g2.pts, g2.faces, { mode: 'raise', at: [{ x: 20000, y: 20000 }], r: 1200, amount: 500 }));
  const peak = g2.pts[c2].z;
  near(peak, 1500, 1e-9, 'three raises: a 1.5 m spike');
  const sm = B.brushStroke(g2.pts, g2.faces, { mode: 'smooth', at: [{ x: 20000, y: 20000 }], r: 1200 });
  ok(sm.find((x) => x.i === c2).z < peak - 100, 'smooth lowers the spike (' + sm.find((x) => x.i === c2).z + ')');
  ok(sm.every((x) => x.z <= peak), 'smooth makes nothing higher than the spike');
}
// 4. slope between two points 10 m apart, 0 to 1 m
{
  const g = grid(40000, 500);
  const ch = B.brushStroke(g.pts, g.faces, { mode: 'slope', at: [{ x: 10000, y: 20000 }, { x: 20000, y: 20000 }], r: 2000, falloff: 0, target: [0, 1000] });
  apply(g, ch);
  let worst = 0, n = 0;
  for (const p of g.pts) if (p.y === 20000 && p.x >= 10000 && p.x <= 20000) { worst = Math.max(worst, Math.abs(p.z - (p.x - 10000) / 10)); n++; }
  ok(n === 21 && worst < 1e-6, 'slope: 21 points along the line fall evenly (worst ' + worst + ')');
  near(g.pts[idx(g, 15000, 21500)].z, 500, 1e-6, 'slope: across the width at full weight (hard falloff)');
  near(g.pts[idx(g, 20000, 20000)].z, 1000, 1e-6, 'slope: the far end is on the line');
  ok(g.pts[idx(g, 15000, 24000)].z === 0 && g.pts[idx(g, 8000, 20000)].z === 0, 'slope: nothing outside the strip and its ends');
}
// fixed points and the boundary
{
  const g = grid(10000, 500), fix = new Set(g.pts.map((p, i) => (p.x >= 4000 && p.x <= 6000 ? i : -1)).filter((i) => i >= 0));
  const ch = B.brushStroke(g.pts, g.faces, { mode: 'raise', at: [{ x: 5000, y: 5000 }], r: 3000, amount: 500, fixed: fix });
  ok(ch.length > 0 && ch.every((c) => !fix.has(c.i)), 'fixed points never move (' + ch.length + ' moved)');
  const ch2 = B.brushStroke(g.pts, g.faces, { mode: 'raise', at: [{ x: 5000, y: 5000 }], r: 3000, amount: 500, fixed: (i, p) => p.y > 5000 });
  ok(ch2.length > 0 && ch2.every((c) => g.pts[c.i].y <= 5000), 'fixed as a function');
  const box = [[0, 0], [5000, 0], [5000, 10000], [0, 10000]];
  const ch3 = B.brushStroke(g.pts, g.faces, { mode: 'raise', at: [{ x: 5000, y: 5000 }], r: 3000, amount: 500, boundary: box });
  ok(ch3.length > 0 && ch3.every((c) => g.pts[c.i].x < 5000), 'the boundary is respected');
}
// densify
{
  const g = grid(8000, 2000);
  const d = B.densify(g.pts, g.faces, [{ x: 4000, y: 4000 }], 1500, 600, 100000);
  ok(d.added > 0 && !d.capped && d.points.length === g.pts.length + d.added, 'densify adds points (' + d.added + ')');
  const area = (f, P) => Math.abs((P[f[1]].x - P[f[0]].x) * (P[f[2]].y - P[f[0]].y) - (P[f[2]].x - P[f[0]].x) * (P[f[1]].y - P[f[0]].y)) / 2;
  near(d.faces.reduce((s, f) => s + area(f, d.points), 0), 8000 * 8000, 1, 'densify keeps the ground area whole');
  // every interior edge is shared by exactly two triangles (no T-junction cracks)
  const ec = new Map(); for (const f of d.faces) for (let k = 0; k < 3; k++) { const a = f[k], b = f[(k + 1) % 3], key = a < b ? a + '_' + b : b + '_' + a; ec.set(key, (ec.get(key) || 0) + 1); }
  ok([...ec.values()].every((n) => n <= 2), 'densify: no edge has three triangles');
  const onEdge = [...ec.entries()].filter(([, n]) => n === 1).every(([k]) => { const [a, b] = k.split('_').map(Number), P = d.points; return [P[a], P[b]].every((p) => p.x === 0 || p.y === 0 || p.x === 8000 || p.y === 8000); });
  ok(onEdge, 'densify: open edges are only on the outline');
  const lim = B.densify(g.pts, g.faces, [{ x: 4000, y: 4000 }], 1500, 100, g.pts.length + 20);
  ok(lim.points.length <= g.pts.length + 20, 'densify stops at the limit (' + lim.points.length + ')');
  ok(B.densify(g.pts, g.faces, [{ x: 4000, y: 4000 }], 1500, 100000, 1e6).added === 0, 'densify: nothing when triangles are already small');
}
// strokeCutFill by hand: one triangle 3000 x 2000 mm (area 3e6), corners +300, +300, +300 → 3e6 · 300 = 9e8 mm³ = 0.9 m³
{
  const P = [{ x: 0, y: 0, z: 0 }, { x: 3000, y: 0, z: 0 }, { x: 0, y: 2000, z: 0 }], F = [[0, 1, 2]];
  const a = B.strokeCutFill(P, [300, 300, 300], F);
  near(a.fill / 1e9, 0.9, 1e-9, 'cutFill: a flat slice is 0.9 m³'); near(a.cut, 0, 1e-9, 'cutFill: no cut');
  const b = B.strokeCutFill(P, [-300, -300, -300], F);
  near(b.cut / 1e9, 0.9, 1e-9, 'cutFill: lowering is cut');
  // +300 at one corner only: pyramid = 3e6 · 300 / 3 = 3e8
  near(B.strokeCutFill(P, [300, 0, 0], F).fill, 3e8, 1e-3, 'cutFill: a one-corner wedge');
  // sign split +300, -300, 0: total is 0, cut = fill = A·300/6
  const s = B.strokeCutFill(P, [300, -300, 0], F);
  near(s.fill, 3e6 * 300 / 6, 1, 'cutFill: split triangle fill'); near(s.cut, 3e6 * 300 / 6, 1, 'cutFill: split triangle cut');
  near(B.strokeCutFill(P, [300, 300, 300], F, { changed: new Set() }).fill, 0, 0, 'cutFill: only triangles that touch a changed point');
}
// ---- MW.626: the dabs of a dragged stroke
{
  const d = B.dabsAlong([{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 500 }], 300);
  near(d.length, 6, 0, 'dabsAlong: 1500 mm at 300 apart is 5 steps, 6 dabs with both ends');
  near(d[0].x, 0, 1e-9, 'dabsAlong: starts at the first point'); near(d[d.length - 1].y, 500, 1e-9, 'dabsAlong: ends at the last point');
  const gaps = d.slice(1).map((q, i) => Math.hypot(q.x - d[i].x, q.y - d[i].y));
  near(Math.max(...gaps), 300, 1e-6, 'dabsAlong: no gap is longer than the step'); near(d[4].x, 1000, 1e-6, 'dabsAlong: the step carries round a corner (the 5th dab is 200 past it)'); near(d[4].y, 200, 1e-6, 'dabsAlong: ... 200 up the second leg');
  near(B.dabsAlong([{ x: 5, y: 5 }], 300).length, 1, 0, 'dabsAlong: one point is one dab'); near(B.dabsAlong([], 300).length, 0, 0, 'dabsAlong: nothing is nothing');
  // a path raises the middle of the ridge by about `amount` when each dab is scaled by its spacing share
  const P = [], F = [];
  for (let y = 0; y <= 20000; y += 500) for (let x = 0; x <= 20000; x += 500) P.push({ x, y, z: 0 });
  const n = 41; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; F.push([a, a + 1, a + n], [a + 1, a + n + 1, a + n]); }
  const r = 2000, step = r / 3, dabs = B.dabsAlong([{ x: 4000, y: 10000 }, { x: 16000, y: 10000 }], step);
  const e = B.brushStroke(P, F, { mode: 'raise', at: dabs, r, amount: 500 * (step / r), falloff: 1 });
  const mid = e.find((q) => P[q.i].x === 10000 && P[q.i].y === 10000), side = e.find((q) => P[q.i].x === 10000 && P[q.i].y === 11500), far = e.find((q) => P[q.i].y === 14000);
  near(mid.z, 500, 40, 'a 12 m path raises its middle by about the amount (' + Math.round(mid.z) + ')');
  ok(side.z < mid.z && side.z > 0 && !far, 'the ridge falls away to its sides and ends at the brush edge');
  const one = B.brushStroke(P, F, { mode: 'raise', at: [{ x: 10000, y: 10000 }], r, amount: 500, falloff: 1 }).find((q) => P[q.i].x === 10000 && P[q.i].y === 10000);
  near(one.z, 500, 1e-9, 'one click still raises its middle by the amount');
}

// ---- MW.626: the live stroke (res-terrain-live.js)
{
  const L = await import(pathToFileURL(path.join(APP, 'res-terrain-live.js')).href);
  const r = 2000, step = r / 3;
  const path0 = Array.from({ length: 30 }, (_, k) => ({ x: 5000 + k * 500, y: 10000 + 2000 * Math.sin(k / 4) }));
  const dabs = B.dabsAlong(path0, step);
  // no splitting needed (spacing larger than the grid): dab by dab on the working copy = one call with every dab
  { const { pts, faces } = grid(20000, 500);
    const o = { mode: 'raise', r, amount: 500 * (1 / 3), falloff: 1, spacing: 1e9, limit: 1e9 };
    const live = L.createLive(pts, faces, o);
    for (let i = 0; i < dabs.length; i += 4) live.dab(dabs.slice(i, i + 4));
    const one = B.brushStroke(pts, faces, { mode: 'raise', at: dabs, r, amount: o.amount, falloff: 1 });
    const want = new Map(one.map((q) => [q.i, q.z])), sp = live.spec();
    ok(sp.edits.length === one.length && sp.edits.every((e) => Math.abs(e.z - want.get(e.i)) < 1e-9), 'live dabs add up to the same heights as one stroke call (' + sp.edits.length + ' points)');
    ok(pts[0].z === 0 && live.P[0].z === 0 && !sp.added.length && sp.faces === undefined, 'the ground handed in is not touched, nothing added when nothing split');
    const cf = live.cutFill(), ref = B.strokeCutFill(pts, pts.map((_, i) => (want.has(i) ? want.get(i) : 0)), faces, { changed: new Set(want.keys()) });
    near(cf.fill, ref.fill, ref.fill * 1e-9, 'live fill equals the one-call fill'); ok(cf.cut === 0, 'a raise cuts nothing');
  }
  // splitting under the brush while the stroke runs: the mesh stays whole, new points are reported, cut and fill agree with a one-shot densify
  { const { pts, faces } = grid(20000, 2000);
    const o = { mode: 'raise', r: 1500, amount: 200, falloff: 1, spacing: 400, limit: 20000 };
    const live = L.createLive(pts, faces, o);
    let grew = 0;
    for (let i = 0; i < dabs.length; i += 3) { const res = live.dab(dabs.slice(i, i + 3)); if (res.grew) grew++; }
    const sp = live.spec();
    ok(grew > 0 && sp.added.length > 0 && sp.faces && live.P.length === live.n0 + sp.added.length, 'the coarse ground was split under the brush as the stroke ran (' + sp.added.length + ' points added)');
    const edge = new Map(); for (const f of live.F) for (let k = 0; k < 3; k++) { const a = f[k], b = f[(k + 1) % 3], key = a < b ? a + '_' + b : b + '_' + a; edge.set(key, (edge.get(key) || 0) + 1); }
    ok([...edge.values()].every((n) => n === 1 || n === 2), 'every edge belongs to one or two triangles: no open seam was made');
    const dn = B.densify(pts, faces, dabs, 1500, 400, 20000), one = B.brushStroke(dn.points, dn.faces, { mode: 'raise', at: dabs, r: 1500, amount: 200, falloff: 1 });
    const after = dn.points.map((q) => q.z); for (const e of one) after[e.i] = e.z;
    const ref = B.strokeCutFill(dn.points, after, dn.faces, { changed: new Set(one.map((q) => q.i)) }), cf = live.cutFill();
    ok(Math.abs(cf.fill - ref.fill) / ref.fill < 0.12, 'fill of the live stroke within 12% of the one-shot stroke (' + Math.round(cf.fill / 1e6) + ' vs ' + Math.round(ref.fill / 1e6) + ' m3 x1e3)');
  }
  // a big ground: 500,000 points; a dragged stroke worked dab by dab; time per move
  { const n = 708, step = 100, pts = [], faces = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pts.push({ x: i * step, y: j * step, z: 50 * Math.sin(i / 40) });
    for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i; faces.push([a, a + 1, a + n + 1], [a, a + n + 1, a + n]); }
    const t0 = performance.now();
    const live = L.createLive(pts, faces, { mode: 'raise', r: 1500, amount: 100, falloff: 1, spacing: 250, limit: 1e7 });
    const t1 = performance.now(), big = Array.from({ length: 400 }, (_, k) => ({ x: 8000 + k * 120, y: 30000 + 6000 * Math.sin(k / 30) }));
    const D = B.dabsAlong(big, 500), times = [];
    for (let i = 0; i < D.length; i += 2) { const a = performance.now(); live.dab(D.slice(i, i + 2)); times.push(performance.now() - a); }
    times.sort((a, b) => a - b);
    console.log('  big ground ' + pts.length.toLocaleString('en-US') + ' points: start ' + Math.round(t1 - t0) + ' ms, ' + times.length + ' moves, median ' + times[times.length >> 1].toFixed(1) + ' ms, 95th ' + times[Math.floor(times.length * 0.95)].toFixed(1) + ' ms, worst ' + times[times.length - 1].toFixed(1) + ' ms, changed ' + live.changed.size + ' points');
    ok(pts.length >= 500000 && live.changed.size > 1000 && times[Math.floor(times.length * 0.95)] < 250, 'a 500,000-point ground: a move of the stroke takes well under a quarter second at the 95th');
  }
}
console.log('terrain-brush-test: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
