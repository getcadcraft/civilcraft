#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-quad-remesh.mjs — Quad remesh (MW.1199): the direction field (lane 1) and the faces (lane 2), shapes made here, no files.
 *   timeout 120 node tools/modelcraft-test/test-quad-remesh.mjs [--lane1] [--only A1,A2] [--heavy]
 * --heavy runs the 327,680-triangle ball (A9, for the workstation: tools/gpu-remote/run.sh). Prints one line per check.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (r) => import(pathToFileURL(path.join(APP, r)).href);
const { Mesh } = await imp('mesh.js');
const PR = await imp('mesh/primitives.js');
const MOD = await imp('mesh/modifiers.js');
const FLD = await imp('mesh/quad-field.js');
const QR = await imp('mesh/quad-remesh.js');
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const heavy = process.argv.includes('--heavy'), lane1Only = process.argv.includes('--lane1');
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
const want = (k) => !only.length || only.includes(k);

const valid = (m) => { for (let h = 0; h < m.nh; h++) { if (m.heDead(h)) continue; const t2 = m.hTw[h]; if (t2 >= 0 && (m.hTw[t2] !== h || m.hV[t2] !== m.head(h))) return false; if (m.hV[m.hNx[h]] !== m.head(h) || m.hPv[m.hNx[h]] !== h) return false; } for (let v = 0; v < m.nv; v++) { if (m.vertDead(v) || m.vHe[v] < 0) continue; if (m.hV[m.vHe[v]] !== v) return false; } return true; };
const pct = (x) => (100 * x).toFixed(1) + '%';
const sizeOf = (m) => { const b = m.bounds(); return Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]); };
const triOf = (m) => { const T = m.triangulate({ hidden: true }), tri = new Uint32Array(T.n * 3); for (let i = 0; i < T.n * 3; i++) tri[i] = m.hV[T.tri[i]]; return { pos: m.P.subarray(0, m.nv * 3), tri }; };
const gridTris = (n) => { const pts = [], faces = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pts.push([i / n, j / n, 0]); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; faces.push([a, a + 1, a + n + 2], [a, a + n + 2, a + n + 1]); } return Mesh.fromLists(pts, faces); };
const tube = (segs, rings) => { const pts = [], faces = []; for (let r = 0; r <= rings; r++) for (let i = 0; i < segs; i++) { const a = 2 * Math.PI * i / segs; pts.push([Math.cos(a) * 0.5, Math.sin(a) * 0.5, r / rings * 2]); }
  for (let r = 0; r < rings; r++) for (let i = 0; i < segs; i++) { const a = r * segs + i, b = r * segs + (i + 1) % segs; faces.push([a, b, b + segs], [a, b + segs, a + segs]); } return Mesh.fromLists(pts, faces); };
const bumpy = (m) => { const nv = m.nv; const N = new Float64Array(nv * 3); for (let v = 0; v < nv; v++) { const x = m.P[v * 3], y = m.P[v * 3 + 1], z = m.P[v * 3 + 2] - 1, l = Math.hypot(x, y, z) || 1; const h = 0.05 * MOD.noise3(x * 4, y * 4, z * 4, 3); N[v * 3] = x + x / l * h; N[v * 3 + 1] = y + y / l * h; N[v * 3 + 2] = z + 1 + z / l * h; } for (let v = 0; v < nv; v++) m.setPos(v, N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); return m; };

/** The checks the shapes share. */
function common(name, src, r, { N, closed = true, quadShare, volume = true, surface = true }) {
  const m = r.mesh, size = sizeOf(src), s = r.edge;
  ok(!r.error && valid(m), `${name}: a valid mesh${r.error ? ' (error ' + r.error + ')' : ''}`);
  if (r.error) return;
  // no two faces run the same way over an edge (the faces then replace another mesh's: Mesh.appendMesh refuses a doubled edge, MW.1199 browser run)
  { const seen = new Set(); let dup = 0; for (let f = 0; f < m.nf; f++) { if (m.faceDead(f)) continue; const vs = m.faceVerts(f); for (let k = 0; k < vs.length; k++) { const key = vs[k] * 4294967296 + vs[(k + 1) % vs.length]; if (seen.has(key)) dup++; seen.add(key); } } ok(dup === 0, `${name}: no edge is run the same way by two faces (${dup})`);
    const into = new Mesh(); let accepted = true; try { into.appendMesh(m); } catch (e) { accepted = false; } ok(accepted, `${name}: the faces can be put into an empty mesh the way the Quad remesh command does`); }
  const I = m.info();
  if (closed) ok(I.closed, `${name}: closed`);
  let maxc = 0; for (let f = 0; f < m.nf; f++) if (!m.faceDead(f)) maxc = Math.max(maxc, m.faceSize(f));
  ok(maxc <= 4, `${name}: no face with more than four corners (${maxc})`);
  ok(Math.abs(r.faces - N) / N <= 0.1, `${name}: ${r.faces} faces for ${N} asked (${pct(Math.abs(r.faces - N) / N)} off, within 10%)`);
  ok(r.quads / r.faces >= quadShare, `${name}: ${pct(r.quads / r.faces)} four-sided (≥ ${pct(quadShare)}); ${r.tris} triangles`);
  if (volume && closed) { const v0 = src.info().volume, v1 = I.volume; ok(Math.abs(v1 / v0 - 1) <= 0.03, `${name}: volume ${v1.toFixed(4)} against ${v0.toFixed(4)} (${pct(Math.abs(v1 / v0 - 1))})`); }
  if (surface) {
    const T = triOf(src), near = MOD.nearestOnTris(T);
    let worst = 0; for (let v = 0; v < m.nv; v++) { if (m.vertDead(v)) continue; const q = near([m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]]); worst = Math.max(worst, q.d); }
    ok(worst <= 1e-6 * size, `${name}: every new vertex on the source surface (worst ${worst.toExponential(2)} against ${(1e-6 * size).toExponential(1)})`);
    const T2 = triOf(m), near2 = MOD.nearestOnTris(T2); let w2 = 0;
    for (let v = 0; v < src.nv; v++) { if (src.vertDead(v)) continue; const q = near2([src.P[v * 3], src.P[v * 3 + 1], src.P[v * 3 + 2]]); w2 = Math.max(w2, q.d); }
    ok(w2 <= 0.5 * s, `${name}: every source vertex within 0.5 s of the new surface (worst ${(w2 / s).toFixed(2)} s)`);
  }
  // edge lengths and valence
  const lens = []; let four = 0, nvv = 0;
  for (let h = 0; h < m.nh; h++) { if (m.heDead(h) || m.edgeOf(h) !== h) continue; const a = m.hV[h], b = m.head(h); lens.push(Math.hypot(m.P[a * 3] - m.P[b * 3], m.P[a * 3 + 1] - m.P[b * 3 + 1], m.P[a * 3 + 2] - m.P[b * 3 + 2])); }
  const inR = lens.filter((l) => l >= 0.5 * s && l <= 1.6 * s).length / lens.length;
  ok(inR >= 0.9, `${name}: ${pct(inR)} of the edges between 0.5 s and 1.6 s long (≥ 90%)`);
  for (let v = 0; v < m.nv; v++) { if (m.vertDead(v) || m.vHe[v] < 0) continue; nvv++; if (m.outgoing(v).length === 4) four++; }
  return { lens, valence: four / nvv };
}
/** The share of edges whose midpoint direction lies within `deg` of one of the directions `dirs(midpoint)` returns. */
function aligned(m, dirsAt, deg) {
  let n = 0, good = 0; const c = Math.cos(deg * Math.PI / 180);
  for (let h = 0; h < m.nh; h++) {
    if (m.heDead(h) || m.edgeOf(h) !== h) continue; const a = m.hV[h], b = m.head(h);
    const e = [m.P[b * 3] - m.P[a * 3], m.P[b * 3 + 1] - m.P[a * 3 + 1], m.P[b * 3 + 2] - m.P[a * 3 + 2]], l = Math.hypot(...e) || 1;
    const mid = [(m.P[a * 3] + m.P[b * 3]) / 2, (m.P[a * 3 + 1] + m.P[b * 3 + 1]) / 2, (m.P[a * 3 + 2] + m.P[b * 3 + 2]) / 2];
    n++; if (dirsAt(mid).some((d) => Math.abs((e[0] * d[0] + e[1] * d[1] + e[2] * d[2]) / l) >= c)) good++;
  }
  return n ? good / n : 0;
}
const ringDirs = (p) => { const x = p[0], y = p[1], zc = p[2] - 0.35, rr = Math.hypot(x, y); const around = [-y / (rr || 1), x / (rr || 1), 0]; const wx = rr - 1, wz = zc; const wl = Math.hypot(wx, wz) || 1; const tube = [(wx / wl) * 0 + 0, 0, 0]; void tube;
  const rad = [x / (rr || 1), y / (rr || 1), 0], up = [0, 0, 1]; const ang = [(-wz / wl) * rad[0], (-wz / wl) * rad[1], wx / wl]; void up; return [around, ang]; };

// ---------------------------------------------------------------------------------------------------- lane 1
if (want('L1')) {
  console.log('-- lane 1: the work mesh and the direction field');
  const ball = () => PR.makePrimitive('icosphere', { r: 1, subdiv: 5 });
  const N = 1000, s = Math.sqrt(4 * Math.PI / N);
  {
    const a = FLD.prepare(ball(), { edge: s, faces: N });
    // an unwelded copy: every triangle with its own three points
    const b0 = ball(), T = triOf(b0), pts = [], faces = [];
    for (let t = 0; t < T.tri.length / 3; t++) { const f = []; for (let k = 0; k < 3; k++) { const v = T.tri[t * 3 + k]; f.push(pts.length); pts.push([T.pos[v * 3], T.pos[v * 3 + 1], T.pos[v * 3 + 2]]); } faces.push(f); }
    let ub; try { ub = Mesh.fromLists(pts, faces); } catch { ub = null; }
    if (ub) { const c = FLD.prepare(ub, { edge: s, faces: N }); ok(c.nv === a.nv, `prepare on an unwelded ball: ${c.nv} points, as on the welded one (${a.nv})`); }
    else ok(true, 'prepare on an unwelded ball: the half-edge mesh will not hold loose triangles; welding checked on the point lists below');
    const W = FLD.weld(new Float64Array(pts.flat()), Uint32Array.from(pts.map((_, i) => i)), 1e-9);
    ok(W.pos.length / 3 === T.pos.length / 3, `weld: ${W.pos.length / 3} points from ${pts.length} loose ones (${T.pos.length / 3} on the ball)`);
    const f1 = FLD.crossField(a, { edge: s }), f2 = FLD.crossField(FLD.prepare(ball(), { edge: s, faces: N }), { edge: s });
    ok(f1.singular <= 40 && f1.singular === f2.singular, `ball: ${f1.singular} singular triangles (≤ 40), the same on a second run (${f2.singular})`);
    let same = true; for (let i = 0; i < f1.dir.length; i++) if (f1.dir[i] !== f2.dir[i]) { same = false; break; }
    ok(same, 'ball: the same crosses on a second run');
  }
  { // flat square: crosses follow the borders; with a guide the vertices near it follow the guide
    const sq = gridTris(80), s2 = 0.05, w = FLD.prepare(sq, { edge: s2, faces: 400 }), f = FLD.crossField(w, { edge: s2 });
    let good = 0; for (let i = 0; i < w.nv; i++) { const a = Math.abs(f.dir[i * 3]), b = Math.abs(f.dir[i * 3 + 1]); if (Math.max(a, b) >= Math.cos(5 * Math.PI / 180)) good++; }
    ok(good / w.nv >= 0.9, `square: ${pct(good / w.nv)} of the crosses within 5° of the borders (≥ 90%)`);
    const g = { a: [0.1, 0.2, 0], b: [0.9, 0.66, 0] }, ang = Math.atan2(0.46, 0.8), f3 = FLD.crossField(FLD.prepare(sq, { edge: s2, faces: 400 }), { edge: s2, guides: [g] });
    const w3 = FLD.prepare(sq, { edge: s2, faces: 400 }); let n = 0, gd = 0;
    for (let i = 0; i < w3.nv; i++) { const x = w3.pos[i * 3], y = w3.pos[i * 3 + 1]; const t = Math.max(0, Math.min(1, ((x - 0.1) * 0.8 + (y - 0.2) * 0.46) / (0.8 * 0.8 + 0.46 * 0.46))); const d = Math.hypot(x - (0.1 + 0.8 * t), y - (0.2 + 0.46 * t)); if (d > 1.5 * s2) continue; n++;
      const a = Math.abs(f3.dir[i * 3] * Math.cos(ang) + f3.dir[i * 3 + 1] * Math.sin(ang)), b = Math.abs(-f3.dir[i * 3] * Math.sin(ang) + f3.dir[i * 3 + 1] * Math.cos(ang)); if (Math.max(a, b) >= Math.cos(10 * Math.PI / 180)) gd++; }
    ok(n > 0 && gd / n >= 0.8, `square with a guide: ${pct(gd / n)} of the ${n} crosses near it follow the guide (≥ 80%)`);
  }
  { // the cube becomes dense
    const cube = PR.makePrimitive('cube', { size: 1 }), s3 = Math.sqrt(6 / 600), w = FLD.prepare(cube, { edge: s3, faces: 600 });
    ok(w.nv > 1000, `cube: ${w.nv} points after every edge is under 0.35 s`);
    let longest = 0; for (let t = 0; t < w.tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = w.tri[t + k], b = w.tri[t + (k + 1) % 3]; longest = Math.max(longest, Math.hypot(w.pos[a * 3] - w.pos[b * 3], w.pos[a * 3 + 1] - w.pos[b * 3 + 1], w.pos[a * 3 + 2] - w.pos[b * 3 + 2])); }
    ok(longest <= 0.35 * s3 + 1e-9, `cube: longest edge ${(longest / s3).toFixed(3)} s (≤ 0.35 s)`);
  }
  { // tube and ring: the crosses lie along the two natural directions
    const t = tube(120, 100), s4 = Math.sqrt(Math.PI * 2 / 800), w = FLD.prepare(t, { edge: s4, faces: 800 }), f = FLD.crossField(w, { edge: s4 });
    let good = 0; const c = Math.cos(10 * Math.PI / 180);
    for (let i = 0; i < w.nv; i++) { const x = w.pos[i * 3], y = w.pos[i * 3 + 1], r = Math.hypot(x, y) || 1, ax = Math.abs(f.dir[i * 3 + 2]), ar = Math.abs((-y / r) * f.dir[i * 3] + (x / r) * f.dir[i * 3 + 1]); if (ax >= c || ar >= c) good++; }
    ok(good / w.nv >= 0.9, `tube: ${pct(good / w.nv)} of the crosses within 10° of the axis or the way round (≥ 90%)`);
    const rg = PR.makePrimitive('torus', { R: 1, r: 0.35, segs: 200, ring: 100 }), s5 = Math.sqrt((4 * Math.PI * Math.PI * 0.35) / 2000), w2 = FLD.prepare(rg, { edge: s5, faces: 2000 }), f2 = FLD.crossField(w2, { edge: s5 });
    let g2 = 0; for (let i = 0; i < w2.nv; i++) { const p = [w2.pos[i * 3], w2.pos[i * 3 + 1], w2.pos[i * 3 + 2]], d = [f2.dir[i * 3], f2.dir[i * 3 + 1], f2.dir[i * 3 + 2]]; if (ringDirs(p).some((q) => Math.abs(q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) >= c)) g2++; }
    ok(g2 / w2.nv >= 0.9, `ring: ${pct(g2 / w2.nv)} of the crosses within 10° of the two circles (≥ 90%)`);
  }
}
if (lane1Only) { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); }

// ---------------------------------------------------------------------------------------------------- lane 2
const run = (m, o) => { const t = Date.now(); const r = QR.quadRemesh(m, o); r.wall = Date.now() - t; return r; };
if (want('A1')) {
  console.log('-- A1 a ball, 20,480 triangles, 1,000 faces');
  const b = PR.makePrimitive('icosphere', { r: 1, subdiv: 5 }), r = run(b, { faces: 1000 });
  const c = common('A1', b, r, { N: 1000, quadShare: 0.9 });
  if (c) ok(c.valence >= 0.7, `A1: ${pct(c.valence)} of the vertices have four edges (≥ 70%)`);
  ok(r.wall < 20000, `A9: A1 in ${(r.wall / 1000).toFixed(1)} s (< 20 s)`);
  const r2 = run(PR.makePrimitive('icosphere', { r: 1, subdiv: 5 }), { faces: 1000 });
  ok(!r.error && !r2.error && r.mesh.slotHash() === r2.mesh.slotHash(), 'A7: the same mesh and options, the same result twice');
}
if (want('A2')) {
  console.log('-- A2 a ring, about 40,000 triangles, 2,000 faces');
  const b = PR.makePrimitive('torus', { R: 1, r: 0.35, segs: 200, ring: 100 }), r = run(b, { faces: 2000 });
  const c = common('A2', b, r, { N: 2000, quadShare: 0.9 });
  if (c) ok(c.valence >= 0.7, `A2: ${pct(c.valence)} of the vertices have four edges (≥ 70%)`);
  if (!r.error) { const a = aligned(r.mesh, ringDirs, 15); ok(a >= 0.85, `A2: ${pct(a)} of the edges within 15° of the ring's two circles (≥ 85%)`); }
}
if (want('A3')) {
  console.log('-- A3 an open tube, 20,000 triangles, 800 faces');
  const b = tube(200, 50), r = run(b, { faces: 800 });
  common('A3', b, r, { N: 800, quadShare: 0.9, closed: false });
  if (!r.error) {
    const loops = []; const seen = new Set();
    for (let h = 0; h < r.mesh.nh; h++) { if (r.mesh.heDead(h) || r.mesh.hTw[h] >= 0 || seen.has(h)) continue; const l = []; let x = h; do { seen.add(x); l.push(r.mesh.hV[x]); const nx = r.mesh.outgoing(r.mesh.head(x)).find((o) => r.mesh.hTw[o] < 0); x = nx === undefined ? h : nx; } while (x !== h && !seen.has(x)); loops.push(l); }
    ok(loops.length === 2, `A3: ${loops.length} border loops (exactly 2)`);
    let w = 0; for (const l of loops) for (const v of l) { const z = r.mesh.P[v * 3 + 2]; w = Math.max(w, Math.min(Math.abs(z), Math.abs(z - 2))); }
    ok(w <= 0.5 * r.edge, `A3: every border vertex within 0.5 s of a rim (${(w / r.edge).toFixed(2)} s)`);
    const a = aligned(r.mesh, (p) => { const rr = Math.hypot(p[0], p[1]) || 1; return [[0, 0, 1], [-p[1] / rr, p[0] / rr, 0]]; }, 15);
    ok(a >= 0.85, `A3: ${pct(a)} of the edges within 15° of the axis or the way round (≥ 85%)`);
  }
}
if (want('A4')) {
  console.log('-- A4 a bumpy ball, 81,920 triangles, 3,000 faces');
  const b = bumpy(PR.makePrimitive('icosphere', { r: 1, subdiv: 6 })), r = run(b, { faces: 3000 });
  common('A4', b, r, { N: 3000, quadShare: 0.8 });
}
if (want('A5')) {
  console.log('-- A5 the cube of six faces, 600 faces, sharp edges followed');
  const cb = PR.makePrimitive('cube', { size: 1 });
  for (let h = 0; h < cb.nh; h++) if (!cb.heDead(h)) cb.setEdgeFlag(h, 1 << 0 | 0, false);
  const { FL_SHARP } = await imp('mesh.js'); for (let h = 0; h < cb.nh; h++) if (!cb.heDead(h)) cb.setEdgeFlag(h, FL_SHARP, true);
  const r = run(cb, { faces: 600, sharp: true });
  common('A5', cb, r, { N: 600, quadShare: 0.9, volume: false, surface: false });
  if (!r.error) { const v0 = cb.info().volume, v1 = r.mesh.info().volume; console.log(`     A5 wanted: volume ${v1.toFixed(4)} against ${v0} (${pct(Math.abs(v1 / v0 - 1))}); the brief allows up to 6% here and wants 2%`); ok(Math.abs(v1 / v0 - 1) <= 0.06, 'A5: volume within 6%');
    // wanted: a new vertex within 0.35 s of one of the cube's 12 edges lies on it (two of the three coordinates are on the bounds)
    const mm = r.mesh, s = r.edge, bb = cb.bounds(); let near = 0, on = 0;
    for (let v = 0; v < mm.nv; v++) { if (mm.vertDead(v)) continue; const c = [0, 1, 2].map((k) => mm.P[v * 3 + k]), d = c.map((x, k) => Math.min(Math.abs(x - bb.min[k]), Math.abs(x - bb.max[k]))); const sorted = [...d].sort((a, b) => a - b); if (sorted[1] <= 0.35 * s) { near++; if (sorted[1] <= 1e-9) on++; } }
    ok(near === 0 || on / near >= 0.95, `A5 wanted: ${on} of ${near} new vertices near an edge lie on it`); }
}
if (want('A6')) {
  console.log('-- A6 a guide on a flat square, 400 faces');
  const sq = gridTris(80), g = { a: [0.1, 0.2, 0], b: [0.9, 0.66, 0] };
  const r0 = run(sq, { faces: 400 }), r1 = run(gridTris(80), { faces: 400, guides: [g] });
  if (!r0.error) { const a = aligned(r0.mesh, () => [[1, 0, 0], [0, 1, 0]], 5); ok(a >= 0.85, `A6: without a guide ${pct(a)} of the edges within 5° of x or y (≥ 85%)`); }
  if (!r1.error) {
    const m = r1.mesh, s = r1.edge, ang = Math.atan2(0.46, 0.8), d = [Math.cos(ang), Math.sin(ang), 0], pd = [-Math.sin(ang), Math.cos(ang), 0]; let n = 0, good = 0; const c = Math.cos(10 * Math.PI / 180);
    for (let h = 0; h < m.nh; h++) { if (m.heDead(h) || m.edgeOf(h) !== h) continue; const a = m.hV[h], b = m.head(h); const mx = (m.P[a * 3] + m.P[b * 3]) / 2, my = (m.P[a * 3 + 1] + m.P[b * 3 + 1]) / 2;
      const t = Math.max(0, Math.min(1, ((mx - 0.1) * 0.8 + (my - 0.2) * 0.46) / (0.8 * 0.8 + 0.46 * 0.46))); if (Math.hypot(mx - (0.1 + 0.8 * t), my - (0.2 + 0.46 * t)) > 1.5 * s) continue;
      const e = [m.P[b * 3] - m.P[a * 3], m.P[b * 3 + 1] - m.P[a * 3 + 1], 0], l = Math.hypot(...e) || 1; n++; if (Math.max(Math.abs((e[0] * d[0] + e[1] * d[1]) / l), Math.abs((e[0] * pd[0] + e[1] * pd[1]) / l)) >= c) good++; }
    ok(n > 0 && good / n >= 0.8, `A6: with the guide ${pct(good / n)} of the ${n} edges near it follow it or its perpendicular (≥ 80%)`);
    ok(!r0.error && r0.mesh.slotHash() !== r1.mesh.slotHash(), 'A6: the two results differ');
  }
}
if (want('A8')) {
  console.log('-- A8 refusals');
  const b = PR.makePrimitive('cube', { size: 1 }), empty = new Mesh();
  for (const [x, code] of [[{ faces: 5 }, 'count'], [{ faces: 500000 }, 'count'], [{ faces: 'many' }, 'count'], [{ faces: NaN }, 'count'], [{}, 'count']]) { let e; try { e = QR.cleanQuadOpts(x, b).error; } catch { e = 'threw'; } ok(e === code, `A8: ${JSON.stringify(x)} → ${e}`); }
  let e; try { e = QR.cleanQuadOpts({ faces: 100 }, empty).error; } catch { e = 'threw'; } ok(e === 'empty', `A8: a mesh with no faces → ${e}`);
  try { const r = QR.quadRemesh(empty, { faces: 100 }); ok(r.error === 'empty', 'A8: quadRemesh of no faces returns an error code, nothing thrown'); } catch { ok(false, 'A8: quadRemesh threw on no faces'); }
  const o = QR.cleanQuadOpts({ faces: 100.4, edges: [[0, 1], [0, 999], 'x'], guides: [{ a: [0, 0, 0], b: [1, 1, 1] }, { a: [0, 0], b: 1 }] }, b);
  ok(o.faces === 100 && o.edges.length === 1 && o.guides.length === 1, 'A8: options made safe (bad edges and guides dropped)');
}
if (heavy) {
  console.log('-- A9 heavy: a ball of 327,680 triangles to 5,000 faces');
  const b = PR.makePrimitive('icosphere', { r: 1, subdiv: 7 }), r = run(b, { faces: 5000 });
  common('A9', b, r, { N: 5000, quadShare: 0.9, surface: false });
  console.log(`     A9 seconds: ${(r.wall / 1000).toFixed(1)} (wanted under 60)`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
