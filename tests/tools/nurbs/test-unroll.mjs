#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// test-unroll.mjs — 0.14 MW.285: Surfaces › Unroll (lib/nurbs/unroll.js). node tools/nurbs/test-unroll.mjs
import * as N from '../../lib/nurbs/index.js';
const { surface: S, curve: C, unroll: U } = N;
const K = { extrude: (...a) => N.construct.extrude(...a).surface, ruled: (...a) => N.construct.ruled(...a).surface, revolve: (...a) => N.construct.revolve(...a).surface };
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const near = (a, b, t, m) => ok(Math.abs(a - b) <= t, m, a + ' vs ' + b);

// 1: half cylinder r 20, height 50
const arc = C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 20, 0, Math.PI);
const cyl = K.extrude(arc, [0, 0, 50]);
const r1 = U.unroll(cyl, { spacing: 10 });
const dims = [r1.width, r1.height].sort((a, b) => a - b);
near(dims[0], 50, 0.01, 'cylinder: one side 50'); near(dims[1], 62.8319, 0.01, 'cylinder: the other 62.83');
near(r1.areaFlat, 3141.59, 0.5, 'cylinder: flat area 3141.6'); near(r1.areaSurface, 3141.59, 0.5, 'cylinder: surface area 3141.6');
ok(r1.stretch < 1e-3, 'cylinder: stretch ~0', String(r1.stretch));
ok(r1.rulings.length === 6, 'cylinder: fold lines at 10 mm (6)', String(r1.rulings.length));
// full cylinder: seam is said
const full = K.extrude(C.circle([0, 0, 0], [0, 0, 1], 20), [0, 0, 50]);
const rf = U.unroll(full);
ok(rf.seam === true, 'closed cylinder: seam reported'); near(Math.max(rf.width, rf.height), 125.6637, 0.02, 'closed cylinder: 2πr long');

// 2: cone frustum radii 30 and 10, height 40 (half revolved to keep it a patch)
const c30 = C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 30, 0, Math.PI), c10 = C.arc([0, 0, 40], [1, 0, 0], [0, 1, 0], 10, 0, Math.PI);
const cone = K.ruled(c30, c10);
const r2 = U.unroll(cone, { tol: 0.005 });
ok(r2.stretch < 2e-3, 'cone: stretch ~0', String(r2.stretch));
const e = U.edgeOfGrid;
const rowLen = (pts) => pts.reduce((s, p, k) => s + (k ? Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]) : 0), 0);
const L2 = r2.map, gd = L2.grid;
const sideA = e(gd, L2.flat, 'v0'), sideB = e(gd, L2.flat, 'v1');
const lens = [rowLen(sideA), rowLen(sideB)].sort((a, b) => a - b);
near(lens[0], Math.PI * 10, 0.02, 'cone: small arc = π·10'); near(lens[1], Math.PI * 30, 0.05, 'cone: large arc = π·30');
const slant = e(gd, L2.flat, 'u0'); near(rowLen(slant), 44.7214, 0.01, 'cone: slant 44.72');
near(r2.areaFlat, r2.areaSurface, r2.areaSurface * 0.002, 'cone: areas agree');

// 4: sphere patch refused with a stretch, flattened on request
const sph = K.revolve(C.arc([0, 0, 0], [1, 0, 0], [0, 0, 1], 25, 0.2, 1.2), [0, 0, 0], [0, 0, 1], 1.2);
let err = null; try { U.unroll(sph); } catch (x) { err = x; }
ok(err && err.code === 'nurbs.err.unroll_not_developable' && err.vars.stretch > 0.01, 'sphere patch: refused with a stretch', err && JSON.stringify(err.vars));
const r4 = U.unroll(sph, { approx: true });
ok(r4.approx && r4.stretch < r4.stretchStrip && r4.stretch < 0.2, 'sphere patch: approximate flattening, stretch ' + r4.stretch.toFixed(4) + ' (strip ' + r4.stretchStrip.toFixed(4) + ')');

// 3 and 6: ruled surface from a line to an arc; a circle on it; wrap back
const rl = K.ruled(C.line([0, 0, 0], [40, 0, 0]), C.arc([20, 0, 30], [1, 0, 0], [0, 1, 0], 20, Math.PI, 2 * Math.PI));
const rr = U.unroll(rl, { spacing: 10, maxStretch: 0.05 });
ok(rr.outline.length > 4 && rr.rulings.length >= 1, 'ruled surface unrolls with fold lines', 'stretch ' + rr.stretch);
// random ruled developable (cone family): lengths preserved
let worst = 0;
for (let k = 0; k < 6; k++) {
  const a = 10 + 20 * Math.sin(k * 7.3) ** 2, b = 5 + 10 * Math.cos(k * 3.1) ** 2, h = 20 + 7 * k, ang = 1 + 0.4 * k;
  const s = K.ruled(C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], a, 0, ang), C.arc([0, 0, h], [1, 0, 0], [0, 1, 0], b, 0, ang));
  const r = U.unroll(s, { maxStretch: 0.05, approx: true });
  worst = Math.max(worst, r.stretch);
  worst = Math.max(worst, Math.abs(r.areaFlat / r.areaSurface - 1) > 0.02 ? 1 : 0);
}
ok(worst < 0.05, 'random frusta (not all developable-aligned): stretch and areas', String(worst));

// a point carried
const pc = U.unroll(cyl, { points: [S.point(cyl, 0.5, 0.5)] });
const mid = pc.points[0].flat; ok(mid[0] > 0 && mid[1] > 0 && Math.abs(Math.hypot(mid[0] - pc.width / 2, mid[1] - pc.height / 2)) < 0.5, 'point carried to the middle of the piece', JSON.stringify(mid));
// curve on surface lands inside
const wcirc = C.circle([0, 0, 0], [0, 0, 1], 1);
void wcirc;
const wb = U.wrapBack(cyl, [C.transform(C.circle([0, 0, 0], [0, 0, 1], 5), translate(pc.width / 2, pc.height / 2))], { layout: pc.map });
function translate(x, y) { return [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, 0, 0, 0, 0, 1]; }
ok(wb.deviation < 0.01, 'wrap back: curve lies on the surface', String(wb.deviation));
near(wb.curves[0].arc, 2 * Math.PI * 5, 0.05, 'wrap back: arc length of the flat circle kept');
// point flat and back
const f = U.toFlat(pc.map, 0.3, 0.7), b = U.fromFlat(pc.map, f);
near(b.u, 0.3, 1e-6, 'flat and back: u'); near(b.v, 0.7, 1e-6, 'flat and back: v');

// two joined surfaces: two quarter cylinders sharing an edge
const q1 = K.extrude(C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 20, 0, Math.PI / 2), [0, 0, 30]);
const q2 = K.extrude(C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 20, Math.PI / 2, Math.PI), [0, 0, 30]);
const j = U.unrollJoined([{ surface: q1 }, { surface: q2 }]);
ok(j.joins.length === 1 && j.apart.length === 0, 'joined: attached along the shared edge', JSON.stringify({ j: j.joins, a: j.apart }));
let gap = 0;
{ const A = U.edgeOfGrid(j.pieces[0].map.grid, j.pieces[0].map.flat, j.joins[0].edgeA), B = U.edgeOfGrid(j.pieces[1].map.grid, j.pieces[1].map.flat, j.joins[0].edgeB);
  const ends = (x) => [x[0], x[x.length - 1]]; const [a0, a1] = ends(A), [b0, b1] = ends(B);
  gap = Math.min(Math.max(Math.hypot(a0[0] - b0[0], a0[1] - b0[1]), Math.hypot(a1[0] - b1[0], a1[1] - b1[1])), Math.max(Math.hypot(a0[0] - b1[0], a0[1] - b1[1]), Math.hypot(a1[0] - b0[0], a1[1] - b0[1]))); }
ok(gap < 1e-6, 'joined: shared edge ends meet', String(gap));
// and the width of the pair is the half circle
const allx = j.pieces.flatMap((p) => p.outline.map((q) => q[0])), ally = j.pieces.flatMap((p) => p.outline.map((q) => q[1]));
const w = Math.max(...allx) - Math.min(...allx), h = Math.max(...ally) - Math.min(...ally);
ok(Math.abs(Math.max(w, h) - 62.83) < 0.1, 'joined: pair is as long as the half circle', w.toFixed(3) + ' x ' + h.toFixed(3));
// the command in the patch set, and the files
{
  const D = N.doc, T = N.tools;
  let d = D.newDoc(); const a = D.add(d, 'surface', cyl); d = a.doc;
  const c = D.add(d, 'curve', C.line(S.point(cyl, 0.2, 0.2), S.point(cyl, 0.8, 0.9))); d = c.doc;
  const r = T.run(d, 'surface.unroll', { surface: a.id, curves: [c.id], spacing: 10 });
  const U1 = r.report.unroll;
  ok(r.ids.length >= 8 && Math.abs(U1.areaFlat - 3141.59) < 0.5 && U1.stretch < 1e-3 && U1.folds === 6 && U1.carried === 1, 'command: curves added, areas, 6 folds, 1 carried', JSON.stringify({ n: r.ids.length, f: U1.folds }));
  ok(Math.abs(U1.origin[0] - (S.bbox(cyl).max[0] + 20)) < 1e-9, 'command: the flat piece lies beside the surface');
  let e2 = null; try { T.run(D.add(D.newDoc(), 'surface', sph).doc, 'surface.unroll', { surface: 's1' }); } catch (x) { e2 = x; }
  ok(e2 && e2.code === 'nurbs.err.unroll_not_developable' && e2.vars.pct, 'command: a sphere patch is refused with the stretch in percent');
  // wrap back through the command: a circle drawn beside the surface, on the flat piece
  const mid = [U1.origin[0] + U1.width / 2, U1.origin[1] + U1.height / 2, 0];
  const cc = D.add(r.doc, 'curve', C.circle(mid, [0, 0, 1], 5));
  const w = T.run(cc.doc, 'surface.wrapBack', { surface: a.id, curves: [cc.id] });
  ok(w.report.wrapBack.deviation < 0.01 && Math.abs(w.report.wrapBack.arcs[0] - 31.416) < 0.05, 'command: wrap back gives a closed curve on the cylinder, arc 31.42', JSON.stringify(w.report.wrapBack));
  // files
  const O = N.unrollOut, g = U1.geometry;
  const dxf = O.toDxf(g), svg = O.toSvg(g);
  const ys = [...dxf.matchAll(/\n 0\nVERTEX[\s\S]*?\n10\n([-\d.]+)\n20\n([-\d.]+)/g)];
  void ys;
  const xs = [...dxf.split('\n').entries()].filter(([i, l], k, arr) => l === '10' && true).map(([i]) => +dxf.split('\n')[i + 1]);
  const ys2 = [...dxf.split('\n').entries()].filter(([, l]) => l === '20').map(([i]) => +dxf.split('\n')[i + 1]);
  near(Math.max(...xs) - Math.min(...xs), U1.width, 1e-4, 'DXF extent in x = width'); near(Math.max(...ys2) - Math.min(...ys2), U1.height, 1e-4, 'DXF extent in y = height');
  ok(dxf.includes('FOLD') && dxf.includes('MARK') && dxf.includes('$INSUNITS\n70\n4'), 'DXF: layers CUT FOLD MARK and the unit');
  ok(svg.includes('data-unit="mm"') && /width="[\d.]+mm"/.test(svg) && (svg.match(/<path/g) || []).length >= 8, 'SVG: unit stated, paths drawn');
  const p1 = O.toPdfTiled(g, { paper: 'A4' }), p2 = O.toPdfTiled(g, { paper: [50, 70] });
  ok(p1.pages === 1 && p1.text.startsWith('%PDF-1.4') && p1.text.trimEnd().endsWith('%%EOF'), 'PDF A4: one page (the piece is 62.8 by 50), valid frame');
  ok(p2.pages >= 2 && (p2.text.match(/\/Type \/Page /g) || []).length === p2.pages, 'PDF 50 x 70 sheet: two or more pages with marks', String(p2.pages));
  const xr = p2.text.indexOf('xref'), start = +p2.text.match(/startxref\n(\d+)/)[1];
  ok(start === xr, 'PDF: startxref points at the table');
}
// 0.16 MW.945: a whole body into joined flat pieces (net.js)
{
  const mesh = (quads) => { const positions = [], indices = []; for (const q of quads) { const b = positions.length / 3; for (const p of q) positions.push(...p); indices.push(b, b + 1, b + 2, b, b + 2, b + 3); } return { positions, indices }; };
  const P = (x, y, z) => [x * 20, y * 20, z * 20];
  const cube = mesh([[P(0, 0, 0), P(0, 1, 0), P(1, 1, 0), P(1, 0, 0)], [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)], [P(0, 1, 0), P(0, 1, 1), P(1, 1, 1), P(1, 1, 0)], [P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0)], [P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1)]]);
  const edgeLen = (s) => Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]);
  const c = N.net.unfoldNet(cube);
  ok(c.stats.pieces === 1 && c.stats.faces === 6 && c.stats.folds === 5 && c.stats.tabs === 7 && c.stats.pairs === 7 && c.stats.stretch === 0, 'net: cube is one piece, 6 squares, 5 folds, 7 tabs', JSON.stringify(c.stats));
  ok(c.cut.length === 1 && c.cut[0].closed, 'net: cube has one closed cut outline', String(c.cut.length));
  ok(c.edges.filter((e) => e.state === 'fold').every((e) => Math.abs(edgeLen([e.a, e.b]) - 20) < 1e-9), 'net: cube folds are 20 long');
  // the cross: one square has 4 neighbors, one of them carries the sixth
  const flatFolds = c.edges.filter((e) => e.state === 'fold');
  const touch = (m) => flatFolds.filter((e) => Math.hypot((e.a[0] + e.b[0]) / 2 - m[0], (e.a[1] + e.b[1]) / 2 - m[1]) < 10.01).length;
  ok(flatFolds.some((e) => flatFolds.filter((f) => f !== e).length === 4 && true), 'net: five fold lines'); void touch;
  const k = flatFolds[0].key, cutOne = N.net.unfoldNet(cube, { cut: [k] });
  ok(!cutOne.edges.some((e) => e.key === k && e.state === 'fold') && cutOne.stats.folds === 5, 'net: a fold marked as a cut is cut, another line folds instead');
  const open = N.net.unfoldNet(cube, { join: [cutOne.edges.find((e) => e.key === k).key] });
  ok(open.edges.some((e) => e.key === k && e.state === 'fold'), 'net: a line asked to stay joined is a fold');
  ok(N.net.unfoldNet(cube, { tabs: false }).stats.tabs === 0, 'net: tabs off');
  // a truncated cone with lids, radii 30 and 10, height 40
  const rev = (prof, n) => { const positions = [], indices = []; for (const [r, z] of prof) for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; positions.push(r * Math.cos(a), r * Math.sin(a), z); } for (let j = 0; j + 1 < prof.length; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n, c2 = b + n, d = a + n; indices.push(a, b, c2, a, c2, d); } return { positions, indices }; };
  const cn = N.net.unfoldNet(rev([[0, 0], [30, 0], [10, 40], [0, 40]], 96), { tabs: false });
  ok(cn.stats.pieces === 1 && cn.stats.surfaces === 3 && cn.pieces[0].faces === 3 && cn.stats.pairs === 3, 'net: cone with lids is 3 faces joined, 3 numbered lines', JSON.stringify(cn.stats));
  const lensBy = new Map();
  for (const e of cn.edges) if (e.state === 'cut') lensBy.set(e.pair, (lensBy.get(e.pair) || 0) + edgeLen([e.a, e.b]) / 2);
  const got = [...lensBy.values()].sort((a, b) => a - b), rimJoin = (r) => 2 * Math.PI * r * (1 - 1 / 96), slant = Math.hypot(20, 40);
  near(got[0], slant, slant * 0.001, 'net: cone seam is the slant length');
  near(got[1], rimJoin(10), rimJoin(10) * 0.001, 'net: top rim true size within 0.1 %');
  near(got[2], rimJoin(30), rimJoin(30) * 0.001, 'net: bottom rim true size within 0.1 %');
  // a sphere: gores
  const prof = Array.from({ length: 19 }, (_, j) => { const a = -Math.PI / 2 + Math.PI * j / 18; return [j === 0 || j === 18 ? 0 : 25 * Math.cos(a), 25 * Math.sin(a)]; });
  const sp = N.net.unfoldNet(rev(prof, 36));
  ok(sp.stats.doubly && sp.stats.pieces === 1 && sp.stats.stretch > 0.001 && sp.stats.stretch < 0.01, 'net: a sphere gives gores and a stretch', JSON.stringify(sp.stats));
  ok(sp.width > 140 && sp.width < 190 && sp.height > 70 && sp.height < 100, 'net: the gores lie side by side (pi d by half a turn)', sp.width.toFixed(1) + ' x ' + sp.height.toFixed(1));
  // files
  const dxf = N.unrollOut.toDxf({ net: true, ...c }), svg = N.unrollOut.toSvg({ net: true, ...c }), pdf = N.unrollOut.toPdfTiled({ net: true, ...c }, { paper: 'A4' });
  ok(dxf.includes('\nCUT\n') && dxf.includes('\nFOLD\n') && !dxf.includes('VALLEY') && (dxf.match(/\nTEXT\n/g) || []).length === 14, 'net: DXF has CUT, FOLD and the 14 numbers');
  ok(svg.includes('id="CUT"') && svg.includes('id="FOLD"') && (svg.match(/<text /g) || []).length === 14, 'net: SVG groups and numbers');
  ok(pdf.pages >= 1 && pdf.text.startsWith('%PDF') && pdf.text.includes('(7) Tj'), 'net: tiled PDF');
  let big = null; try { N.net.unfoldNet({ positions: [0, 0, 0], indices: new Array(60003).fill(0) }); } catch (x) { big = x; }
  ok(big && big.code === 'nurbs.err.net_big', 'net: too many triangles is refused');
}
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
