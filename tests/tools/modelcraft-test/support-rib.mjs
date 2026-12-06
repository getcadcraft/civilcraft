#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * support-rib.mjs — known answers for Support rib (0.13 MW.111; support-rib.js). Lengths in millimetres.
 *   node tools/modelcraft-test/support-rib.mjs      on its own
 *   run({ok, close, section, APP})                  from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** a box (lo, hi) as outward triangles, turned about the X axis through (·, 0, 0) by `tilt` radians, moved by `at` */
export function tiltBox(lo, hi, tilt = 0, at = [0, 0, 0]) {
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const P = (x, y, z) => [x + at[0], y * c - z * s + at[1], y * s + z * c + at[2]];
  const [x0, y0, z0] = lo, [x1, y1, z1] = hi;
  const q = (a, b, cc, d) => [[a, b, cc], [a, cc, d]];
  const v = [P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)];
  return [...q(v[0], v[3], v[2], v[1]), ...q(v[4], v[5], v[6], v[7]), ...q(v[0], v[1], v[5], v[4]), ...q(v[2], v[3], v[7], v[6]), ...q(v[1], v[2], v[6], v[5]), ...q(v[3], v[0], v[4], v[7])];
}

export async function run({ ok, close, section, APP }) {
  const R = await import(pathToFileURL(path.join(APP, 'support-rib.js')));
  const G = await import(pathToFileURL(path.join(APP, 'print-geom.js')));
  section('Support rib (0.13 MW.111)');
  const key = (p) => p.map((x) => Math.round(x * 1e5)).join(',');
  const closed = (tris) => {
    const e = new Map();
    for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) return false; }
    return true;
  };
  const vol = (tris, o = [0, 0, 0]) => { let v = 0; for (const t of tris) { const [a, b, c] = t.map((p) => [p[0] - o[0], p[1] - o[1], p[2] - o[2]]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
  const deg30 = Math.PI / 6;
  const slab = (at) => tiltBox([-50, 0, 0], [50, 40, 3], deg30, at);   // 100 x 40 x 3 tipped 30° about its long bottom edge: the raised side at +y
  const mk = (tris) => G.triMesh(R.meshOf(tris));
  const GAP = 0.2, STEP = 0.5;

  // a rib along the long side, shifted under the raised side: a level underside
  const tris = slab();
  const ln = R.ribLine(tris, { direction: 'long' });
  ok(Math.abs(ln.u[0] - 1) < 1e-9 && Math.abs(ln.u[1]) < 1e-9 && close(ln.to - ln.from, 100, 1e-6), 'ribLine long runs along the 100 side, extent 100');
  ok(R.ribLine(tris, { direction: 'y' }).u[1] === 1 && R.ribLine(tris, { direction: 'x' }).u[0] === 1, 'directions x and y');
  const sq = tiltBox([0, 0, 0], [10, 10, 10]);
  ok(R.ribLine(sq, { direction: 'long' }).u[0] === 1, 'a tie in the covariance → x');
  const diag = R.ribLine([[[0, 0, 0], [20, 20, 0], [20, 20.5, 1]], [[0, 0.5, 0], [20, 20, 0], [0, 0, 0]]], { direction: 'long' });
  ok(Math.abs(diag.u[0] - diag.u[1]) < 0.02 && diag.u[0] > 0, 'a diagonal shadow: the long direction is the diagonal');
  const sh = R.ribLine(tris, { direction: 'long', shift: 7 }), l0 = R.ribLine(tris, { direction: 'long' });
  ok(close(sh.o[1] - l0.o[1], 7, 2e-3) && close(sh.o[0], l0.o[0], 2e-3), 'shift moves the line sideways');

  const T = mk(tris), s30 = Math.sin(deg30), c30 = Math.cos(deg30);
  // underside of the slab at plan y: z = y·tan30 (the lower face runs from the pivot edge up at 30°)
  const ra = R.ribs(tris, { direction: 'long', shift: 15 });   // plan y = middle + 15; the plan box is y 0 .. 40cos30 + 3sin30
  ok(ra.ok && ra.ribs.length === 1, 'long rib under the raised side');
  {
    const mid = (-3 * s30 + 40 * c30) / 2;   // the plan box: y from −3·sin30 (the back edge) to 40·cos30
    const under = (mid + 15) * Math.tan(deg30);
    ok(close(ra.stats.height, under - GAP, 2e-3), 'level underside: height = underside − gap', `${ra.stats.height} vs ${under - GAP}`);
  }
  // across: the underside rises along the rib
  const rb = R.ribs(tris, { direction: 'y', shift: 0 });
  ok(rb.ok, 'rib across the lean');
  const topz = (rr) => Math.max(...rr.tris.flatMap((t) => t.map((p) => p[2])));
  ok(rb.ok && Math.abs(rb.stats.height - (40 * s30 - GAP)) < STEP * Math.tan(deg30) + 0.01, 'across: height at the far end = 40·sin30 − gap within one step', `${rb.stats.height}`);
  // the wall's top follows the slope: z of the wall top against plan y
  {
    const r = rb.ribs[0], line = r.line;
    let worst = 0, n = 0;
    for (const t of r.tris) for (const p of t) {
      const s = (p[0] - line.o[0]) * line.u[0] + (p[1] - line.o[1]) * line.u[1];
      const und = Math.min(Math.max(p[1], 0), 40 * c30) * Math.tan(deg30);   // the lower face, clamped to its own extent
      if (p[2] > 1.5 && p[1] > 0.1 && p[1] < 40 * c30 - 0.1) { n++; worst = Math.max(worst, und - p[2]); }
    }
    ok(n > 10 && worst > GAP - 0.03, 'wall top never nearer than the gap (sampled)', `${worst}`);
  }
  // teeth: floor(length / every) + 1, or + 2 when the last stretch is at least a tooth wide
  {
    const L = rb.stats.length;
    const k = Math.floor(L / 5 + 1e-9), rem = L - k * 5;
    ok(rb.stats.teeth === k + 1 + (rem >= 0.6 ? 1 : 0), 'teeth count = floor(L/every) + 1 (+1 when the last stretch ≥ tooth width)', `${rb.stats.teeth} L ${L}`);
    const r10 = R.ribs(tris, { direction: 'y', tooth: { every: 10 } });
    ok(r10.stats.teeth < rb.stats.teeth && r10.stats.teeth >= Math.floor(L / 10) + 1, 'every 10: fewer teeth');
  }
  // closed, volume positive and = stats; every tooth top 0.05 above the underside
  for (const [name, rr] of [['across', rb], ['long', ra]]) {
    const r = rr.ribs[0];
    ok(closed(r.tris), `${name}: closed (every edge shared by two triangles, opposite ways)`);
    ok(vol(r.tris) > 0 && close(vol(r.tris), r.stats.volume, 1e-6), `${name}: volume positive and = stats`);
  }
  {
    // sample the rib's own vertices: along the lower face, vertices above the wall's top are tooth tops
    const r = rb.ribs[0], tops = [];
    for (const t of r.tris) for (const p of t) {
      if (p[2] < 1.5 || p[1] < 0.1) continue;
      const und = p[1] * Math.tan(deg30), d = p[2] - und;
      if (d > -GAP / 2) tops.push(d);
    }
    ok(tops.length > 0 && tops.every((d) => Math.abs(d - 0.05) < 0.02), 'every tooth top is 0.05 above the underside', `${tops.length} ${Math.min(...tops)}..${Math.max(...tops)}`);
    const wall = r.tris.flatMap((t) => t).filter((p) => p[2] >= 1.5 && p[1] > 0.1);
    ok(wall.every((p) => p[2] - p[1] * Math.tan(deg30) < 0.05 + 0.02), 'nowhere does the rib go past the tooth reach');
  }
  // a gap of 1 is visibly larger
  const g1 = R.ribs(tris, { direction: 'long', shift: 15, gap: 1 });
  ok(g1.ok && close(ra.stats.height - g1.stats.height, 0.8, 2e-3), 'gap 1: the wall stops 0.8 lower');
  // no foot: a plain wall, also closed
  const nf = R.ribs(tris, { direction: 'y', foot: { width: 0, height: 0 } });
  ok(nf.ok && closed(nf.ribs[0].tris) && vol(nf.ribs[0].tris) > 0 && nf.stats.volume < rb.stats.volume, 'no foot: closed, smaller');
  // foot: bed strip wider than the wall
  {
    const r = rb.ribs[0], lows = r.tris.flatMap((t) => t).filter((p) => p[2] < 1e-9).map((p) => { const L = r.line; return (p[0] - L.o[0]) * -L.u[1] + (p[1] - L.o[1]) * L.u[0]; });
    ok(close(Math.max(...lows) - Math.min(...lows), 4, 1e-6), 'foot 4 wide on the bed');
    const hs = new Set(r.tris.flatMap((t) => t).filter((p) => p[2] > 1e-9 && p[2] < 0.5).map((p) => p[2].toFixed(6)));
    ok(hs.size === 1 && hs.has('0.400000'), 'foot 0.4 high');
  }
  // a box flat on the bed: flat
  const flat = R.ribs(tiltBox([-20, -20, 0], [20, 20, 5]), { direction: 'long' });
  ok(!flat.ok && flat.code === 'flat', 'a box flat on the bed → flat');
  // open triangles
  ok(R.ribs(tris.slice(1), { direction: 'long' }).code === 'not-solid', 'an open mesh → not-solid');
  // a bridge: two feet and a span (a U outline extruded along y)
  {
    const U = bridgeTris(20);
    ok(closed(U), 'bridge fixture is closed');
    const rr = R.ribs(U, { direction: 'x' });
    ok(rr.ok && rr.stats.spans === 1, 'a bridge (two feet and a span): one span');
    const r = rr.ribs[0], L = r.line;
    void L;
    const ss = r.tris.flatMap((t) => t).map((p) => p[0]);
    ok(Math.min(...ss) > 10 - 1e-6 && Math.max(...ss) < 60 + 1e-6 && close(rr.stats.length, 50 - 2 * 0.0, 1.2), 'the rib stands between the feet only', `${Math.min(...ss)}..${Math.max(...ss)}`);
    ok(closed(r.tris) && close(vol(r.tris), r.stats.volume, 1e-6), 'bridge rib closed, volume = stats');
  }
  // three ribs, 10 apart
  {
    const rr = R.ribs(tris, { direction: 'y', count: 3, spacing: 10 });
    ok(rr.ok && rr.ribs.length === 3, 'count 3 → three ribs');
    const ox = rr.ribs.map((r) => r.line.o[0]);
    ok(close(Math.abs(ox[1] - ox[0]), 10, 1e-9) && close(Math.abs(ox[2] - ox[1]), 10, 1e-9) && close(ox[1], R.ribLine(tris, { direction: 'y' }).o[0], 1e-9), 'spacing 10, centred on the shift');
    ok(close(rr.stats.volume, rr.ribs.reduce((a, r) => a + r.stats.volume, 0), 1e-9) && rr.ribs.every((r) => closed(r.tris)), 'totals are sums, each closed');
  }
  // far from the origin
  {
    const far = slab([1e5, 1e5, 0]);
    const rf = R.ribs(far, { direction: 'y' });
    ok(rf.ok && closed(rf.ribs[0].tris) && close(rf.stats.volume, rb.stats.volume, 1e-3) && close(rf.stats.height, rb.stats.height, 1e-3), 'a part at 1e5 mm: the same rib');
  }
  // bedZ: the ground plane below the part (lifted part): the rib reaches the ground
  {
    const lift = slab([0, 0, 10]);
    const rg = R.ribs(lift, { direction: 'y', bedZ: 0 });
    ok(rg.ok && close(rg.stats.height, 10 + 40 * s30 - GAP, 0.3), 'bedZ below the part: the wall reaches down to it', `${rg.stats?.height}`);
  }
  // a part whose lowest point is not at z = 0: the same rib, moved up
  {
    const up = R.ribs(slab([0, 0, 7]), { direction: 'y' });
    ok(up.ok && closed(up.ribs[0].tris) && close(up.stats.volume, rb.stats.volume, 1e-6) && close(Math.min(...up.ribs[0].tris.flat().map((p) => p[2])), 7, 1e-9), 'a part 7 mm up: the same rib, standing on its lowest point');
  }
  void topz;
}

/** a bridge: a U outline in (x, z), two feet 0..10 and 60..70 (11 high) and a span between them from z = 8 to 11, extruded 0..depth along y */
function bridgeTris(depth) {
  // the U as: left post 0..10 (0..11), centre 10..60 (8..11), right post 60..70 (0..11), outward faces only
  const y0 = 0, y1 = depth;
  const P = (x, y, z) => [x, y, z];
  const out = [[0, 0], [10, 0], [10, 8], [60, 8], [60, 0], [70, 0], [70, 11], [0, 11]];   // (x, z), counter-clockwise
  const tris = [];
  const add = (a, b, c, nrm) => { const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])]; tris.push(n[0] * nrm[0] + n[1] * nrm[1] + n[2] * nrm[2] >= 0 ? [a, b, c] : [a, c, b]); };
  const quad = (a, b, c, d, nrm) => { add(a, b, c, nrm); add(a, c, d, nrm); };
  // end faces y = 0 and y = depth: the three rectangles; their shared vertical edges need matching vertices: the middle
  // rectangle's x = 10 edge runs 8..11 only; the post's edge runs 0..11, so give the post's edge a vertex at z = 8 by
  // splitting the post rectangle into 0..8 and 8..11
  const faceRects = [[0, 0, 10, 8], [0, 8, 10, 11], [10, 8, 60, 11], [60, 0, 70, 8], [60, 8, 70, 11]];
  for (const [x0, z0, x1, z1] of faceRects) {
    quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), [0, -1, 0]);
    quad(P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), [0, 1, 0]);
  }
  // the outline's edges as strips along y (with matching splits at the vertices z = 8 on x = 10 and x = 60 posts, already vertices)
  for (let i = 0; i < out.length; i++) {
    const a = out[i], b = out[(i + 1) % out.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    // outward normal of a counter-clockwise outline in (x, z) seen from −y... the outline above is counter-clockwise in (x, z): outward = (dz, −dx)
    const nrm = [dz, 0, -dx];
    // an edge on a post's outer side from z=0 to z=11 is one edge of the outline; the face rects split it at z = 8: split it too
    const cuts = [];
    if (a[0] === b[0] && (a[0] === 0 || a[0] === 70) && Math.min(a[1], b[1]) === 0 && Math.max(a[1], b[1]) === 11) { cuts.push(a, [a[0], 8], b); }
    else if (a[1] === 11 && b[1] === 11) cuts.push(a, [60, 11], [10, 11], b);
    else cuts.push(a, b);
    for (let k = 0; k + 1 < cuts.length; k++) quad(P(cuts[k][0], y0, cuts[k][1]), P(cuts[k + 1][0], y0, cuts[k + 1][1]), P(cuts[k + 1][0], y1, cuts[k + 1][1]), P(cuts[k][0], y1, cuts[k][1]), nrm);
  }
  return tris;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  let pass = 0, fail = 0;
  const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
  await run({ ok, close: (a, b, t = 1e-9) => Math.abs(a - b) <= t, section: (s) => console.log(s), APP });
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
