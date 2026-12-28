#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * scatter-copies.mjs — known answers for Scatter copies (0.13 MW.116; scatter-copies.js).
 *   node tools/modelcraft-test/scatter-copies.mjs      on its own
 *   run({ok, close, section, APP})                     from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const S = await import(pathToFileURL(path.join(APP, 'scatter-copies.js')));
  section('Scatter copies (0.13 MW.116)');
  const sq = (s, z = 0) => [[[0, 0, z], [s, 0, z], [s, s, z]], [[0, 0, z], [s, s, z], [0, s, z]]];
  const area = S.areaOfFaces(sq(2000));
  ok(close(area.total, 4e6, 1e-3) && JSON.stringify(area.normal.map((x) => Math.round(x))) === '[0,0,1]' && close(area.centre[0], 1000, 1e-6), 'area of a 2 m square: 4 m², normal up, centre in the middle');
  const a = S.scatterRandom(area, { count: 50, minDist: 100, seed: 7 }), b = S.scatterRandom(area, { count: 50, minDist: 100, seed: 7 }), c = S.scatterRandom(area, { count: 50, minDist: 100, seed: 8 });
  ok(JSON.stringify(a) === JSON.stringify(b), 'same seed, same points in the same order');
  ok(JSON.stringify(a.points) !== JSON.stringify(c.points), 'another seed, other points');
  ok(a.points.length === 50 && a.unplaced === 0 && a.points.every((q) => q.p[0] >= 0 && q.p[0] <= 2000 && q.p[1] >= 0 && q.p[1] <= 2000 && q.p[2] === 0), '50 points, all inside the square, on its plane');
  let dmin = Infinity;
  for (let i = 0; i < 50; i++) for (let j = i + 1; j < 50; j++) dmin = Math.min(dmin, Math.hypot(a.points[i].p[0] - a.points[j].p[0], a.points[i].p[1] - a.points[j].p[1]));
  ok(dmin >= 100, 'least distance held: ' + dmin.toFixed(1));
  const full = S.scatterRandom(S.areaOfFaces(sq(100)), { count: 200, minDist: 40, seed: 1 });
  ok(full.unplaced > 0 && full.points.length + full.unplaced === 200, 'a crowded square: some points could not be placed, and the number is told (' + full.unplaced + ')');
  // area weighting: triangles of area 3:1
  const two = S.areaOfFaces([[[0, 0, 0], [6, 0, 0], [0, 1, 0]], [[10, 0, 0], [12, 0, 0], [10, 1, 0]]]);
  const w = S.scatterRandom(two, { count: 4000, seed: 3 });
  const inA = w.points.filter((q) => q.p[0] < 6).length;
  ok(Math.abs(inA / 4000 - 0.75) < 0.03, 'area weighting 3:1: ' + (inA / 4000).toFixed(3));
  // every point inside a triangle (tilted plane)
  const tilt = S.areaOfFaces([[[0, 0, 0], [1000, 0, 0], [1000, 1000, 500]], [[0, 0, 0], [1000, 1000, 500], [0, 1000, 500]]]);
  const tp = S.scatterRandom(tilt, { count: 300, seed: 5 }).points;
  ok(tp.every((q) => close(q.p[2], q.p[1] / 2, 1e-6) && q.p[0] >= -1e-9 && q.p[0] <= 1000 + 1e-9), 'points on a tilted plane lie on it and inside');
  ok(tp.every((q) => close(q.n[1], -0.4472135955, 1e-6) && close(q.n[2], 0.894427191, 1e-6)), 'their normals are the plane\'s');
  // sunflower
  const sf = S.scatterSunflower(area, { count: 200, spacing: 60 });
  const k = 37, pk = sf.points.find((q) => q.k === k), ang = (k * 137.50776405003785 * Math.PI) / 180, rr = 60 * Math.sqrt(k);
  const ex = 1000 + rr * Math.cos(ang), ey = 1000 + rr * Math.sin(ang);
  ok(pk && close(pk.p[0], ex, 1e-6) && close(pk.p[1], ey, 1e-6), 'sunflower: point 37 at its angle and radius');
  ok(sf.points.length === 200 && sf.unplaced === 0, 'sunflower 200 × 60 reaches r = 848: all fit in the 2 m square');
  const sf2 = S.scatterSunflower(S.areaOfFaces(sq(1400)), { count: 200, spacing: 60 });
  ok(sf2.points.length + sf2.unplaced === 200 && sf2.unplaced > 0 && sf2.points.every((q) => q.p[0] >= 0 && q.p[0] <= 1400 && q.p[1] >= 0 && q.p[1] <= 1400), 'sunflower cut at the edge of a 1.4 m square: ' + sf2.unplaced + ' outside, counted');
  const tsf = S.scatterSunflower(tilt, { count: 100, spacing: 20 });
  ok(tsf.points.length > 20 && tsf.points.every((q) => close(q.p[2], q.p[1] / 2, 1e-6)), 'sunflower dropped onto a tilted plane lies on it');
  // spiral
  const sp = S.scatterSpiral(area, { turns: 5, r0: 100, r1: 800, step: 80, rise: 0 }), pts = sp.points;
  let worst = 0;
  for (let i = 1; i < pts.length; i++) worst = Math.max(worst, Math.abs(Math.hypot(pts[i].p[0] - pts[i - 1].p[0], pts[i].p[1] - pts[i - 1].p[1]) - 80) / 80);
  ok(sp.points.length > 100 && worst < 0.02, 'spiral: ' + pts.length + ' points, spacing within ' + (worst * 100).toFixed(2) + ' % of the step');
  ok(Math.abs(Math.hypot(pts[0].p[0] - 1000, pts[0].p[1] - 1000) - 100) < 1e-6, 'spiral starts at r0');
  const big = S.areaOfShape({ kind: 'rect', w: 4000, h: 4000 });
  const sr = S.scatterSpiral(big, { turns: 5, r0: 100, r1: 800, step: 80, rise: 200 });
  const zs = sr.points.map((q) => q.p[2]);
  ok(sr.unplaced === 0 && zs[0] === 0 && zs.every((z, i) => !i || z > zs[i - 1]) && zs[zs.length - 1] > 950 && zs[zs.length - 1] <= 1000 + 1e-6, 'spiral with rise 200: climbs to ' + zs[zs.length - 1].toFixed(0) + ' over 5 turns');
  // ground shape
  const circ = S.areaOfShape({ kind: 'circle', r: 1000 });
  const cp = S.scatterRandom(circ, { count: 30, seed: 2 }).points;
  ok(cp.length === 30 && cp.every((q) => Math.hypot(q.p[0], q.p[1]) <= 1000 + 1e-9 && q.p[2] === 0), 'circle on the ground: 30 points inside');
  const csf = S.scatterSunflower(circ, { count: 300, spacing: 100 });
  ok(csf.unplaced > 0 && csf.points.every((q) => Math.hypot(q.p[0], q.p[1]) <= 1000 + 1e-9), 'sunflower on a circle: outside points left out');
  // matrices
  const V = S.vary(a.points, { sizeMin: 0.5, sizeMax: 1.5, turnMax: 180, tiltMax: 15, seed: 7 });
  const col = (m, i) => [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]], dt = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], ln = (x) => Math.hypot(...x);
  ok(V.length === 50 && V.every((m) => close(dt(col(m, 0), col(m, 1)), 0, 1e-9) && close(dt(col(m, 0), col(m, 2)), 0, 1e-9) && close(dt(col(m, 1), col(m, 2)), 0, 1e-9) && close(ln(col(m, 0)), ln(col(m, 2)), 1e-9)), 'matrices: axes at right angles, same scale on each');
  ok(V.every((m) => ln(col(m, 0)) >= 0.5 - 1e-9 && ln(col(m, 0)) <= 1.5 + 1e-9) && new Set(V.map((m) => m[0].toFixed(6))).size > 30, 'scale inside the range, copies differ');
  ok(V.every((m, i) => close(m[12], a.points[i].p[0]) && close(m[14], a.points[i].p[2])), 'each matrix stands at its point');
  const tiltMax = Math.max(...V.map((m) => Math.acos(Math.min(1, col(m, 2)[2] / ln(col(m, 2))))));
  ok(tiltMax <= (15 * Math.PI) / 180 + 1e-9 && tiltMax > 0.05, 'tilt stays within 15°: max ' + ((tiltMax * 180) / Math.PI).toFixed(1));
  const V0 = S.vary(a.points, { sizeMin: 1, sizeMax: 1, turnMax: 0, tiltMax: 0, seed: 7 });
  ok(V0.every((m) => close(m[10], 1) && close(m[0] * m[0] + m[1] * m[1], 1)), 'no variation: Z on the normal, size 1');
  const V1 = S.vary(a.points, { sizeMin: 0.5, sizeMax: 1.5, turnMax: 180, tiltMax: 15, seed: 7 }), V2 = S.vary(a.points, { sizeMin: 0.5, sizeMax: 1.5, turnMax: 90, tiltMax: 15, seed: 7 });
  ok(JSON.stringify(V) === JSON.stringify(V1) && V.every((m, i) => close(m[0] * m[0] + m[1] * m[1] + m[2] * m[2], V2[i][0] ** 2 + V2[i][1] ** 2 + V2[i][2] ** 2, 1e-9)), 'same seed same matrices; changing the turn leaves the sizes alone');
  const roofV = S.vary(tp.slice(0, 20), { sizeMin: 1, sizeMax: 1, seed: 1 }), upV = S.vary(tp.slice(0, 20), { sizeMin: 1, sizeMax: 1, seed: 1, upright: true });
  ok(roofV.every((m) => close(m[9], -0.4472135955, 1e-6) && close(m[10], 0.894427191, 1e-6)), 'on a roof plane copies stand square to it');
  ok(upV.every((m) => close(m[8], 0, 1e-9) && close(m[9], 0, 1e-9) && close(m[10], 1, 1e-9)), 'upright: Z is world up');
  const rampUp = S.vary(sf.points, { sizeMin: 0.5, sizeMax: 1.5, ramp: 1, seed: 1 }), ctr = [1000, 1000];
  const sz = (m) => Math.hypot(m[0], m[1], m[2]);
  ok(sz(rampUp[1]) < sz(rampUp[rampUp.length - 1]) && Math.hypot(sf.points[1].p[0] - ctr[0], sf.points[1].p[1] - ctr[1]) < 100, 'ramp +1: bigger away from the middle');
  // weights
  const pk2 = S.pickWeighted(200, [3, 1], 4), n0 = pk2.filter((i) => i === 0).length;
  ok(n0 > 130 && n0 < 170 && JSON.stringify(pk2) === JSON.stringify(S.pickWeighted(200, [3, 1], 4)), 'weights 3:1 over 200: ' + n0 + ' and ' + (200 - n0) + ', repeatable');
  // limits
  let code = '', cnt = 0;
  try { S.scatterRandom(area, { perArea: 0.01, seed: 1 }); } catch (e) { code = e.code; cnt = e.count; }
  ok(code === 'too-many' && cnt === 40000, 'count per area giving 40000 is refused, with the number');
  ok(S.countFor(area, { perArea: 0.00001 }) === 40, 'countFor: per area 1e-5 of 4 m² = 40');
  code = '';
  try { S.scatterSunflower(area, { count: 20001, spacing: 1 }); } catch (e) { code = e.code; }
  ok(code === 'too-many', 'more than 20000 refused (sunflower)');
  code = '';
  try { S.scatterSpiral(big, { turns: 1000, r0: 0, r1: 100000, step: 1, rise: 1 }); } catch (e) { code = e.code; }
  ok(code === 'too-many', 'a spiral of too many points is refused');
  code = '';
  try { S.pickWeighted(5, [0, 0], 1); } catch (e) { code = e.code; }
  ok(code === 'bad-weights', 'weights that are all 0 are refused');
  // ---- 0.16 MW.1146: tufts, pattern, thickness ----
  section('Scatter copies: tufts and pattern (0.16 MW.1146)');
  {
    // goal 1: tufts off and strength 0 give today's matrices number for number (today's numbers written down as hashes of the 0.13 results)
    const hash = (x) => { const t = JSON.stringify(x); let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
    const vo = { sizeMin: 0.5, sizeMax: 2, turnMax: 90, tiltMax: 10, ramp: 0.3, seed: 7 };
    const base = { rand: S.scatterRandom(area, { count: 60, minDist: 80, seed: 7 }), sun: S.scatterSunflower(area, { count: 80, spacing: 60 }), spi: S.scatterSpiral(area, { turns: 3, r0: 100, r1: 700, step: 90 }) };
    const off = { rand: S.scatterRandom(area, { count: 60, minDist: 80, seed: 7, thick: { size: 500, strength: 0 } }), sun: base.sun, spi: base.spi };
    for (const k of ['rand', 'sun', 'spi']) {
      const t1 = S.tufts(base[k].points, { tuft: 1, radius: 300, seed: 7 });
      ok(JSON.stringify(t1) === JSON.stringify(base[k].points) && JSON.stringify(off[k]) === JSON.stringify(base[k]), 'tuft 1 and strength 0 change no place (' + k + ')');
      ok(JSON.stringify(S.vary(base[k].points, { ...vo, pattern: { size: 500, strength: 0 } })) === JSON.stringify(S.vary(base[k].points, vo)), 'pattern strength 0 changes no matrix (' + k + ')');
    }
    // compare with the committed 0.13 file, when git can give it
    try {
      const { execFileSync } = await import('node:child_process');
      const fs = await import('node:fs'), os = await import('node:os');
      const old = execFileSync('git', ['show', 'HEAD:public_html/assets/apps/modelcraft/dev/scatter-copies.js'], { cwd: ROOT, encoding: 'utf8' });
      if (!/tufts/.test(old)) {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-old-'));
        fs.writeFileSync(path.join(dir, 'scatter-copies.js'), old.replace("'./scale-each.js'", JSON.stringify(pathToFileURL(path.join(APP, 'scale-each.js')).href)));
        const O = await import(pathToFileURL(path.join(dir, 'scatter-copies.js')));
        const oldAll = { r: O.scatterRandom(area, { count: 60, minDist: 80, seed: 7 }), s: O.scatterSunflower(area, { count: 80, spacing: 60 }), p: O.scatterSpiral(area, { turns: 3, r0: 100, r1: 700, step: 90 }) };
        ok(hash([oldAll.r, oldAll.s, oldAll.p, O.vary(oldAll.r.points, vo), O.vary(oldAll.s.points, vo)]) === hash([base.rand, base.sun, base.spi, S.vary(base.rand.points, vo), S.vary(base.sun.points, vo)]), 'places and matrices equal the 0.13 module, all three layouts');
      }
    } catch (e) {
      if (process.env.CC_DEVSHELL) console.log('  note a one-app clone has no 0.13 file in its history: the comparison with it is skipped');
      else ok(false, "0.13 comparison could not run: " + e.message);
    }
    // goal 2: random 50 places, 5 in a tuft, radius 300 mm
    const sq40 = S.areaOfFaces(sq(2000));
    const pl = S.scatterRandom(sq40, { count: 50, seed: 11 }).points, tf = S.tufts(pl, { tuft: 5, radius: 300, seed: 11 });
    ok(tf.length === 250 && JSON.stringify(tf) === JSON.stringify(S.tufts(pl, { tuft: 5, radius: 300, seed: 11 })) && JSON.stringify(tf) !== JSON.stringify(S.tufts(pl, { tuft: 5, radius: 300, seed: 12 })), 'tufts: 250 copies, same seed same, other seed other');
    ok(tf.every((q, i) => { const o = pl[Math.floor(i / 5)]; const d = Math.hypot(q.p[0] - o.p[0], q.p[1] - o.p[1], q.p[2] - o.p[2]); return d <= 300 + 1e-9 && (i % 5 || d === 0); }), 'every copy within 300 of its place, the first of each tuft on it');
    const rs = tf.filter((q, i) => i % 5).map((q, j) => { const i = j + Math.floor(j / 4) + 1; return Math.hypot(q.p[0] - pl[Math.floor(i / 5)].p[0], q.p[1] - pl[Math.floor(i / 5)].p[1]) / 300; });
    ok(rs.filter((r) => r < 0.7071).length / rs.length > 0.4 && rs.filter((r) => r < 0.7071).length / rs.length < 0.6, 'tuft spots even over the disc (half inside r/√2)');
    const roof = S.scatterRandom(tilt, { count: 40, seed: 5 }).points, rt = S.tufts(roof, { tuft: 4, radius: 100, seed: 5 });
    ok(rt.every((q) => close(q.p[2], q.p[1] / 2, 1e-6)), 'tufts on a tilted plane stay in that plane');
    // goal 3
    ok(S.tufts(base.sun.points, { tuft: 3, radius: 50, seed: 7 }).length === base.sun.points.length * 3 && S.tufts(base.spi.points, { tuft: 3, radius: 50, seed: 7 }).length === base.spi.points.length * 3, 'sunflower and spiral take tufts');
    // goal 4
    let c4 = '', n4 = 0;
    try { S.tufts(S.scatterRandom(area, { count: 1000, seed: 1 }).points, { tuft: 50, radius: 10, seed: 1 }); } catch (e) { c4 = e.code; n4 = e.count; }
    ok(c4 === 'too-many' && n4 === 50000, 'places × copies above the most is refused with the full number');
    let c4b = '';
    try { S.tufts(pl, { tuft: 2, radius: 0, seed: 1 }); } catch (e) { c4b = e.code; }
    ok(c4b === 'bad-tuft-radius', 'a tuft with radius 0 is refused in words');
    // goal 5: 40 m square, 2000 copies, size 0.5 to 2
    const big40 = S.areaOfFaces(sq(40000)), P = S.scatterRandom(big40, { count: 2000, seed: 3 }).points;
    const sizeOf = (m) => Math.hypot(m[0], m[1], m[2]);
    const sd = (a) => { const mu = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - mu) ** 2, 0) / a.length); };
    const nearSpread = (sizes) => {   // spread of the difference of a copy to its nearest neighbor, over the spread of all (grid for speed)
      const cell = 1500, g = new Map(), key = (i, j) => i + ',' + j;
      P.forEach((q, i) => { const k = key(Math.floor(q.p[0] / cell), Math.floor(q.p[1] / cell)); (g.get(k) || g.set(k, []).get(k)).push(i); });
      const diffs = [];
      P.forEach((q, i) => {
        let best = -1, bd = Infinity; const ci = Math.floor(q.p[0] / cell), cj = Math.floor(q.p[1] / cell);
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const j of g.get(key(ci + a, cj + b)) || []) if (j !== i) { const d = Math.hypot(P[j].p[0] - q.p[0], P[j].p[1] - q.p[1]); if (d < bd) { bd = d; best = j; } }
        if (best >= 0) diffs.push(sizes[i] - sizes[best]);
      });
      return Math.sqrt(diffs.reduce((x, y) => x + y * y, 0) / diffs.length / 2) / sd(sizes);
    };
    const mk = (strength) => S.vary(P, { sizeMin: 0.5, sizeMax: 2, turnMax: 180, tiltMax: 20, seed: 3, pattern: { size: 5000, strength } });
    const s0 = mk(0).map(sizeOf), s5 = mk(0.5).map(sizeOf), s1 = mk(1).map(sizeOf);
    const r0 = nearSpread(s0), r5 = nearSpread(s5), r1 = nearSpread(s1);
    ok(r1 < 0.45 && r1 < r5 && r5 < r0 && r0 > 0.9, 'sizes: near-neighbor spread over total spread ' + r0.toFixed(2) + ' (independent), ' + r5.toFixed(2) + ' (0.5), ' + r1.toFixed(2) + ' (1)');
    ok(Math.min(...s1) < 0.75 && Math.max(...s1) > 1.7, 'pattern 1: small and large copies exist (' + Math.min(...s1).toFixed(2) + ' to ' + Math.max(...s1).toFixed(2) + ')');
    const tl = (V) => V.map((m) => Math.acos(Math.min(1, m[10] / sizeOf(m))));
    const t1 = tl(mk(1)), z1 = sizeOf(mk(1)[0]);
    const cor = (a, b) => { const ma = a.reduce((x, y) => x + y) / a.length, mb = b.reduce((x, y) => x + y) / b.length; let sab = 0, saa = 0, sbb = 0; a.forEach((x, i) => { sab += (x - ma) * (b[i] - mb); saa += (x - ma) ** 2; sbb += (b[i] - mb) ** 2; }); return sab / Math.sqrt(saa * sbb); };
    ok(Math.abs(cor(s1, t1)) < 0.5 && sd(t1) > 0.02 && z1 > 0, 'tilt follows a pattern of its own: correlation with size ' + cor(s1, t1).toFixed(2));
    let cp = '';
    try { S.vary(P.slice(0, 5), { sizeMin: 1, sizeMax: 2, seed: 1, pattern: { size: 0, strength: 1 } }); } catch (e) { cp = e.code; }
    ok(cp === 'bad-patch', 'patch size 0 refused in words, no division by zero');
    // goal 6: thickness
    const cells = (pts) => { const m = new Map(); for (const q of pts) { const k = Math.floor(q.p[0] / 5000) + ',' + Math.floor(q.p[1] / 5000); m.set(k, (m.get(k) || 0) + 1); } return [...Array(64).keys()].map((i) => m.get((i % 8) + ',' + Math.floor(i / 8)) || 0); };
    const plain = S.scatterRandom(big40, { count: 2000, seed: 3 }), thk = S.scatterRandom(big40, { count: 2000, seed: 3, thick: { size: 5000, strength: 1 } });
    ok(thk.points.length === 2000 && thk.unplaced === 0 && sd(cells(thk.points)) > 2 * sd(cells(plain.points)), 'thickness: count per 5 m cell varies far more (' + sd(cells(thk.points)).toFixed(1) + ' against ' + sd(cells(plain.points)).toFixed(1) + '), 2000 reached');
    const thk2 = S.scatterRandom(S.areaOfFaces(sq(100)), { count: 200, minDist: 40, seed: 1, thick: { size: 50, strength: 1 } });
    ok(thk2.points.length + thk2.unplaced === 200 && thk2.unplaced > 0, 'thickness with no room: the rest is reported as today (' + thk2.unplaced + ')');
    ok(JSON.stringify(thk) === JSON.stringify(S.scatterRandom(big40, { count: 2000, seed: 3, thick: { size: 5000, strength: 1 } })), 'thickness: same seed, same places');
  }
  // the build on a model (dialog glue): one group of instances, one undo step, again replaces
  {
    const M = await import(pathToFileURL(path.join(APP, 'model.js'))), B = await import(pathToFileURL(path.join(APP, 'scatter-copies-dialog.js')));
    const m = new M.Model();
    m.change('floor', (mm) => M.addPolygon(mm.root, [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]], [0, 0, 1]));
    const floorSel = [...m.root.faces.keys()].map((id) => ({ t: 'f', id }));
    m.change('cone', (mm) => { M.addPolygon(mm.root, [[5, 5, 0], [5.2, 5, 0], [5.2, 5.2, 0], [5, 5.2, 0]], [0, 0, 1]); });
    const conef = [...m.root.faces.keys()].filter((id) => !floorSel.some((f) => f.id === id));
    const gid = m.change('group', (mm) => mm.makeGroup(mm.root, conef.map((id) => ({ t: 'f', id })), 'group'));
    const area2 = B.areaFromSel(m, [], floorSel);
    ok(area2 && close(area2.total, 4, 1e-9), 'areaFromSel: the selected face, 4 m²');
    ok(B.thingsOf(m, []).length === 1, 'thingsOf lists the group');
    const cfg = { layout: 'random', by: 'count', count: 50, minDist: 0.1, seed: 7, sizeMin: 1, sizeMax: 1, turn: 0, tilt: 0, ramp: 0, upright: false, weights: [1] };
    const n0 = m.undoStack.length, things = B.thingsOf(m, []);
    const plan = B.planScatter(area2, cfg);
    const iid = B.buildScatter(m, [], plan, things, 'Scatter', 'Scatter copies');
    const g = m.def(m.root.insts.get(iid).def);
    ok(m.undoStack.length === n0 + 1 && g.insts.size === 50, 'one undo step, 50 instances in one new group');
    const bb = m.bbox(g, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    ok(bb.min[0] > -0.2 && bb.max[0] < 2.2 && close(bb.min[2], 0, 1e-9), 'copies stand on the face (bounds ' + bb.min.map((x) => x.toFixed(2)) + ' to ' + bb.max.map((x) => x.toFixed(2)) + ')');
    ok(new Set([...g.insts.values()].map((i) => i.def)).size === 1 && m.def(m.root.insts.get(gid).def).kind === 'component', 'all copies are instances of one definition, now a component');
    const iid2 = B.buildScatter(m, [], B.planScatter(area2, { ...cfg, seed: 8 }), things, 'Scatter', 'Scatter copies', iid);
    ok(!m.root.insts.has(iid) && m.root.insts.has(iid2) && m.root.insts.size === 2 && m.undoStack.length === n0 + 2, 'Scatter again replaces the group, one more step');
    m.undo(); m.undo();
    ok(m.root.insts.size === 1 && m.def(m.root.insts.get(gid).def).kind === 'group', 'two undos remove the copies and give the group its kind back');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, msg) => { if (c) pass++; else { fail++; console.log("  FAIL " + msg); } };
  await run({ ok, close: (x, y, t = 1e-6) => Math.abs(x - y) <= t, section: (s) => console.log('\n== ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
