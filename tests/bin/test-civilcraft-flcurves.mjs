#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-flcurves.mjs — CivilCraft 0.12 SU.2168 + SU.2115 (feature lines): tangent curves by PI (featureline-pi.js)
 * and trim / extend / break / join / reverse (featureline-edit.js). DOM-free, in Node.
 *
 *   node bin/test-civilcraft-flcurves.mjs [--build dev|x.y] [--verbose]
 *
 * Worked by hand: a 90° corner with R 50 (T = 50, PC and PT 50 from the PI, arc length 25π, tangent to both lines to the
 * last bit), a 60° deflection (T = R·tan 30°), elevations carried along each tangent's own grade, radius changes that keep
 * the PI, curves that do not fit refused, the radius through a point, a broken-back curve found and made tangent, state-plane
 * sized coordinates; then crossings (line × line, line × arc, arc × arc), trim, extend (straight and round an arc), break,
 * join and reverse.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const FL = await mod('featureline.js');
const PI = await mod('featureline-pi.js');
const ED = await mod('featureline-edit.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);
const F = (pts, extra = {}) => ({ id: 'f1', name: 'FL', pts: pts.map(([x, y, z, b]) => (b ? { x, y, z, b } : { x, y, z })), closed: false, use: 'off', daylight: false, cut: 2, fill: 3, ...extra });
const dirEnd = (f, i) => { const s = FL.segments(f)[i]; return FL.pointOnSeg(f.pts[s.i], f.pts[s.j], f.pts[s.i].b, 1).dir; };
const dirStart = (f, i) => { const s = FL.segments(f)[i]; return FL.pointOnSeg(f.pts[s.i], f.pts[s.j], f.pts[s.i].b, 0).dir; };
const angDiff = (a, b) => { let d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };

section('a tangent curve at a PI');
{
  const r = PI.filletPis([{ x: 0, y: 0, z: 100 }, { x: 100, y: 0, z: 102, r: 50 }, { x: 100, y: 100, z: 100 }]);
  ok(r.problem === null && r.pts.length === 4, '3 PIs, a radius at the middle one: 4 vertices (start, PC, PT, end)');
  const f = F([]); f.pts = r.pts;
  near(f.pts[1].x, 50, 1e-12, 'PC 50 back from the PI (T = R·tan 45° = 50)'); near(f.pts[1].y, 0, 1e-12, 'PC on the incoming line');
  near(f.pts[2].x, 100, 1e-12, 'PT on the outgoing line'); near(f.pts[2].y, 50, 1e-12, 'PT 50 on from the PI');
  const sg = FL.segments(f);
  near(sg[1].arc.r, 50, 1e-12, 'the arc has the radius asked for'); near(sg[1].len, 25 * Math.PI, 1e-11, 'arc length R·Δ = 25π');
  ok(sg[1].arc.sweep > 0, 'turning left');
  near(angDiff(dirStart(f, 1), dirEnd(f, 0)), 0, 1e-15, 'tangent at the PC: the arc leaves in the line\'s direction');
  near(angDiff(dirStart(f, 2), dirEnd(f, 1)), 0, 1e-15, 'tangent at the PT');
  ok(PI.nonTangent(f).length === 0, 'nonTangent finds nothing');
  near(f.pts[1].z, 101, 1e-12, 'PC elevation on the incoming grade (100 → 102 over 100: 101 at 50)');
  near(f.pts[2].z, 101, 1e-12, 'PT elevation on the outgoing grade (102 → 100 over 100: 101 at 50)');
  const N = PI.nodesOf(f);
  ok(N.length === 3 && N[1].curve && !N[0].curve && !N[2].curve, 'seen again as 3 nodes: vertex, PI, vertex');
  near(N[1].x, 100, 1e-12, 'the PI is found again: x'); near(N[1].y, 0, 1e-12, 'the PI is found again: y');
  near(N[1].r, 50, 1e-12, 'its radius'); near(N[1].delta, Math.PI / 2, 1e-13, 'its deflection 90°'); near(N[1].T, 50, 1e-11, 'its tangent length');

  // a new radius keeps the PI and the tangents; PC and PT slide along them at the tangents' grades
  const g = PI.setPiRadius(f, 1, 20).f;
  near(g.pts[1].x, 80, 1e-11, 'R 20: PC 20 back from the PI'); near(g.pts[2].y, 20, 1e-11, 'R 20: PT 20 on');
  near(g.pts[1].z, 101.6, 1e-11, 'PC still on the incoming grade (2 %: 101.6 at 80)'); near(g.pts[2].z, 101.6, 1e-11, 'PT still on the outgoing grade');
  near(PI.nodesOf(g)[1].x, 100, 1e-11, 'the PI did not move');
  ok(PI.nonTangent(g).length === 0, 'still tangent');
  ok(g.pts[0] !== f.pts[0] && JSON.stringify(g.pts[0]) === JSON.stringify(f.pts[0]) && JSON.stringify(g.pts[3]) === JSON.stringify(f.pts[3]), 'the ends are untouched');
  ok(PI.setPiRadius(f, 1, 100.001).problem === 'overlap', 'R 100.001 needs T > 100: refused (overlap)');
  const full = PI.setPiRadius(f, 1, 100).f;
  ok(full && full.pts.length === 2 && full.pts[0].b && Math.abs(full.pts[0].x) < 1e-9 && Math.abs(full.pts[1].y - 100) < 1e-9, 'R 100 uses both tangents whole: the line is one arc from end to end');
  near(FL.segments(full)[0].arc.r, 100, 1e-10, 'that arc has R 100');
  const back = PI.setPiRadius(full, 1, 50);
  ok(back.f && back.f.pts.length === 4, 'and back to R 50: start, PC, PT, end again');
  near(back.f.pts[1].x, 50, 1e-9, 'PC back at 50');
  // the curve taken out: the corner at the PI again
  const corner = PI.setPiRadius(f, 1, 0).f;
  ok(corner.pts.length === 3 && !corner.pts.some((p) => p.b), 'radius 0: three vertices, no arc');
  near(corner.pts[1].x, 100, 1e-12, 'the vertex is the PI'); near(corner.pts[1].z, 102, 1e-11, 'with the elevation both grades meet at (102)');
  // a radius typed at a plain corner
  const again = PI.setPiRadius(corner, 1, 50).f;
  near(again.pts[1].x, 50, 1e-11, 'a radius at a corner makes the curve again');
  ok(PI.setPiRadius(corner, 0, 50).problem === 'end' && PI.setPiRadius(corner, 2, 50).problem === 'end', 'no curve at an end of the line');
  // moving the PI
  const mv = PI.movePi(f, 1, 100, -20);
  ok(mv.f && PI.nonTangent(mv.f).length === 0, 'the PI moved: still tangent on both sides');
  const mn = PI.nodesOf(mv.f)[1];
  near(mn.x, 100, 1e-10, 'the PI is where it was put: x'); near(mn.y, -20, 1e-10, 'the PI is where it was put: y'); near(mn.r, 50, 1e-10, 'the radius is kept');
  // moving the END turns the tangent; the curve follows
  const me = PI.movePi(f, 2, 200, 100);
  ok(me.f && PI.nonTangent(me.f).length === 0 && Math.abs(PI.nodesOf(me.f)[1].delta - Math.PI / 4) < 1e-12, 'the end moved to (200, 100): the deflection is now 45°, the curve tangent');
  ok(PI.movePi(f, 2, 100, 30).problem === 'overlap', 'the end pulled inside the curve\'s tangent length: refused');
}

section('other deflections, turning right, closed lines');
{
  const c = Math.cos(Math.PI / 3), s = Math.sin(Math.PI / 3);
  const r = PI.filletPis([{ x: 0, y: 0, z: 0 }, { x: 200, y: 0, z: 0, r: 100 }, { x: 200 + 200 * c, y: -200 * s, z: 0 }]);
  const f = F([]); f.pts = r.pts;
  const sg = FL.segments(f);
  near(200 - f.pts[1].x, 100 * Math.tan(Math.PI / 6), 1e-11, '60° right: T = R·tan 30°');
  ok(sg[1].arc.sweep < 0, 'turning right'); near(Math.abs(sg[1].arc.sweep), Math.PI / 3, 1e-13, 'the arc turns by the deflection');
  near(sg[1].arc.r, 100, 1e-11, 'radius 100');
  near(angDiff(dirStart(f, 1), dirEnd(f, 0)), 0, 2e-16, 'tangent at the PC'); near(angDiff(dirStart(f, 2), dirEnd(f, 1)), 0, 2e-16, 'tangent at the PT');
  // a closed square, every corner rounded R 10
  const q = PI.filletPis([[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x, y, z: 5, r: 10 })), true);
  const g = F([], { closed: true }); g.pts = q.pts;
  ok(q.problem === null && g.pts.length === 8 && g.pts.filter((p) => p.b).length === 4, 'closed square, R 10 at each corner: 8 vertices, 4 arcs');
  near(FL.stations(g).pop(), 4 * 80 + 2 * Math.PI * 10, 1e-10, 'perimeter 4 × 80 + 2π·10');
  ok(PI.nonTangent(g).length === 0 && PI.nodesOf(g).length === 4 && PI.nodesOf(g).every((d) => d.curve), '4 PIs, all tangent');
  const g2 = PI.setPiRadius(g, 0, 50).f;
  ok(g2 && PI.nonTangent(g2).length === 0, 'the first corner to R 50 (wraps round the start): still tangent');
  ok(PI.setPiRadius(g, 0, 95).problem === 'overlap', 'R 95 beside an R 10 corner: no room, refused');
  // two curves sharing a tangent point (T1 + T2 = the whole tangent)
  const two = PI.filletPis([{ x: 0, y: 0, z: 0 }, { x: 100, y: 0, z: 0, r: 50 }, { x: 100, y: 100, z: 0, r: 50 }, { x: 0, y: 100, z: 0 }]);
  ok(two.problem === null && two.pts.length === 5 && !!two.pts[1].b && !!two.pts[2].b && !two.pts[3].b && Math.abs(two.pts[2].x - 100) < 1e-12 && Math.abs(two.pts[2].y - 50) < 1e-12, 'two R 50 curves on a 100 tangent meet at one vertex (PT = next PC)');
  const h = F([]); h.pts = two.pts;
  ok(PI.nonTangent(h).length === 0 && PI.nodesOf(h).filter((d) => d.curve).length === 2, 'seen again as two PIs, tangent to each other');
  ok(PI.setPiRadius(h, PI.nodesOf(h).findIndex((d) => d.curve), 30).f.pts.length === 6, 'the first to R 30: a short tangent appears between them');
  ok(PI.filletPis([{ x: 0, y: 0 }, { x: 100, y: 0, r: 60 }, { x: 100, y: 100, r: 60 }, { x: 0, y: 100 }]).problem === 'overlap', 'two R 60 curves on a 100 tangent: refused');
  ok(PI.filletPis([{ x: 0, y: 0 }, { x: 100, y: 0, r: 10 }, { x: 0, y: 0 }]).problem === 'reverse', 'a line that doubles back: refused');
  const st = PI.filletPis([{ x: 0, y: 0, z: 1 }, { x: 50, y: 0, z: 2, r: 10 }, { x: 100, y: 0, z: 3 }]);
  ok(st.problem === null && st.pts.length === 3 && !st.pts.some((p) => p.b), 'no turn at the PI: no curve, a plain vertex');
}

section('radius through a point; state-plane sized coordinates');
{
  const A = { x: 0, y: 0 }, P = { x: 100, y: 0 }, B = { x: 100, y: 100 };
  // the R 50 curve passes through its middle point: centre (50, 50), toward the PI by 50
  const mid = { x: 50 + 50 * Math.SQRT1_2, y: 50 - 50 * Math.SQRT1_2 };
  near(PI.radiusThrough(A, P, B, mid), 50, 1e-11, 'the middle of the R 50 curve gives R 50');
  near(PI.radiusThrough(A, P, B, { x: 80, y: 40 * (1 - Math.sqrt(1 - 0.25)) + 0 }), 40, 1e-9, 'a point on the R 40 curve gives R 40');
  ok(PI.radiusThrough(A, P, B, { x: 120, y: 10 }) === null && PI.radiusThrough(A, P, B, { x: 50, y: -5 }) === null, 'a point outside the two tangents: none');
  const E = 3254789.123, Nn = 13987654.789;
  const r = PI.filletPis([{ x: E, y: Nn, z: 0 }, { x: E + 300, y: Nn + 40, z: 0, r: 250 }, { x: E + 420, y: Nn + 400, z: 0 }]);
  const f = F([]); f.pts = r.pts;
  ok(r.problem === null && PI.nonTangent(f).length === 0, 'at eastings in the millions: tangent');
  near(angDiff(dirStart(f, 1), dirEnd(f, 0)), 0, 1e-9, 'tangent at the PC within 1e-9 rad there'); near(FL.segments(f)[1].arc.r, 250, 1e-6, 'radius 250 within a millionth');
  const n = PI.nodesOf(f)[1];
  near(n.x, E + 300, 1e-6, 'PI found again: easting'); near(n.y, Nn + 40, 1e-6, 'PI found again: northing');
  near(PI.radiusThroughNode(f, 1, FL.pointOnSeg(f.pts[1], f.pts[2], f.pts[1].b, 0.3)), 250, 1e-5, 'a point of the curve gives its radius back');
}

section('broken-back curves: found, made tangent');
{
  // an arc through three clicked points (the old tool): 0,0 → 100,0 then an arc to 150,50 that does NOT leave along the line
  const b = FL.bulgeThrough({ x: 100, y: 0 }, { x: 140, y: 5 }, { x: 150, y: 50 });
  const f = F([[0, 0, 10], [100, 0, 10, b], [150, 50, 12], [150, 200, 12]]);
  const bad = PI.nonTangent(f);
  ok(bad.length === 2 && bad[0].v === 1 && bad[1].v === 2, 'both joints of the arc are found');
  ok(PI.nodesOf(f).every((d) => !d.curve), 'it is not a PI curve');
  const r0 = FL.segments(f)[1].arc.r, m = PI.makeTangent(f);
  ok(m.fixed === 1 && m.left === 0 && PI.nonTangent(m.f).length === 0, 'made tangent: nothing left');
  const n = PI.nodesOf(m.f).find((d) => d.curve);
  near(n.x, 150, 1e-9, 'its PI is where the two lines meet: x'); near(n.y, 0, 1e-9, 'its PI is where the two lines meet: y'); near(n.r, r0, 1e-9, 'the radius is the one it had');
  // an arc at the end of a line, leaving it at an angle
  const e = F([[0, 0, 0], [100, 0, 0, 0.3], [160, 10, 0]]);
  ok(PI.nonTangent(e).length === 1, 'an end arc that is not tangent: found');
  const me = PI.makeTangent(e);
  ok(me.fixed === 1 && PI.nonTangent(me.f).length === 0, 'swung tangent to the line before it');
  near(FL.segments(me.f)[1].arc.r, FL.segments(e)[1].arc.r, 1e-9, 'same radius'); near(FL.segments(me.f)[1].len, FL.segments(e)[1].len, 1e-9, 'same length');
  ok(me.f.pts[1].x === 100 && me.f.pts[1].y === 0, 'the joint stays; the free end moved');
  // an arc at the end made by the PI tools is a PI with a stub: its radius can go down, not up
  const s = PI.setPiRadius(F([[0, 0, 0], [100, 0, 0], [100, 100, 0]]), 1, 100).f;
  const sn = PI.nodesOf(s);
  ok(sn.length === 3 && sn[0].stub && sn[1].curve && sn[2].stub, 'an arc from end to end: stub, PI, stub');
  ok(PI.setPiRadius(s, 1, 120).problem === 'overlap' && PI.setPiRadius(s, 1, 60).f.pts.length === 4, 'smaller radius fits (tangents appear), larger does not');
}

section('crossings, reverse');
{
  const f = F([[0, 0, 100], [100, 0, 110]]), g = F([[50, -10, 0], [50, 10, 4]], { id: 'f2' });
  const x = ED.crossings(f, g);
  ok(x.length === 1 && x[0].s === 50 && x[0].x === 50 && x[0].y === 0 && x[0].z === 105 && x[0].zg === 2, 'line × line: station 50, f at 105, g at 2');
  // a half circle R 50 centre (50, 0) from (0,0) over the top to (100,0), cut by the line y = 30
  const arc = F([[0, 0, 0, -1], [100, 0, 10]]), cut = F([[-50, 30, 0], [150, 30, 0]], { id: 'f2' });
  const xa = ED.crossings(arc, cut);
  ok(xa.length === 2, 'line × arc: two crossings');
  near(xa[0].x, 10, 1e-12, 'first at x = 50 − 40'); near(xa[1].x, 90, 1e-12, 'second at x = 50 + 40'); near(xa[0].y, 30, 1e-12, 'on y = 30');
  near(xa[0].s, 50 * Math.asin(0.6), 1e-11, 'its station: R × the angle turned'); near(xa[0].z, 10 * Math.asin(0.6) / Math.PI, 1e-12, 'elevation along the arc by length');
  const arc2 = F([[50, -40, 0, 1], [50, 60, 0]], { id: 'f3' });   // R 50 centre (50, 10), the right half
  ok(ED.crossings(arc, arc2).length === 1, 'arc × arc: one crossing on both arcs');
  const rv = ED.reverseFeature(F([[0, 0, 1], [10, 0, 2, 0.5], [20, 10, 3], [30, 10, 4]]));
  ok(rv.pts.map((p) => p.z).join() === '4,3,2,1' && rv.pts[1].b === -0.5 && !rv.pts[0].b && !rv.pts[2].b && !rv.pts[3].b, 'reverse: order turned, the arc keeps its place with the opposite bulge');
  near(FL.stations(rv).pop(), FL.stations(ED.reverseFeature(rv)).pop(), 1e-12, 'the same length either way');
  const sq = ED.reverseFeature(F([[0, 0, 1], [10, 0, 2, 0.4], [10, 10, 3], [0, 10, 4]], { closed: true }));
  ok(sq.pts.map((p) => p.z).join() === '1,4,3,2' && sq.pts[2].b === -0.4 && sq.pts.filter((p) => p.b).length === 1, 'reverse a closed line: starts at the same vertex, the arc is still between 2 and 3');
}

section('trim, extend, break, join');
{
  const f = F([[0, 0, 100], [100, 0, 110], [100, 100, 110]]), cut = F([[40, -20, 0], [40, 20, 0]], { id: 'f2' });
  let r = ED.trimFeature(f, cut, { x: 10, y: 1 });
  ok(r.problem === null && r.parts.length === 1 && r.parts[0].pts.length === 3 && r.parts[0].pts[0].x === 40 && r.parts[0].pts[0].z === 104, 'trim the start: the line now begins at the crossing (40, 0) at its own elevation 104');
  ok(r.parts[0].id === 'f1', 'it is the same line');
  r = ED.trimFeature(f, cut, { x: 90, y: 5 });
  ok(r.parts.length === 1 && r.parts[0].pts.length === 2 && r.parts[0].pts[1].x === 40, 'trim the other side: it ends at the crossing');
  const two = F([[40, -20, 0], [40, 20, 0], [70, 20, 0], [70, -20, 0]], { id: 'f2' });
  r = ED.trimFeature(f, two, { x: 55, y: 0 });
  ok(r.parts.length === 2 && r.parts[0].pts[1].x === 40 && r.parts[1].pts[0].x === 70 && r.parts[1].id === null, 'trim the middle between two crossings: two lines, the second a new one');
  ok(ED.trimFeature(f, F([[0, 50, 0], [50, 50, 0]], { id: 'f2' }), { x: 10, y: 0 }).problem === 'none', 'a line that does not cross: nothing to trim against');
  const ring = F([[0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0]], { closed: true }), bar = F([[50, -10, 0], [50, 110, 0]], { id: 'f2' });
  r = ED.trimFeature(ring, bar, { x: 100, y: 50 });
  ok(r.parts.length === 1 && !r.parts[0].closed && r.parts[0].pts[0].x === 50 && r.parts[0].pts[0].y === 100 && r.parts[0].pts[r.parts[0].pts.length - 1].y === 0, 'trim a closed line: the picked side goes, the rest is an open line from crossing to crossing');
  near(FL.stations(r.parts[0]).pop(), 200, 1e-12, 'its length: half the square');

  const e = F([[0, 0, 100], [50, 0, 101]]), wall = F([[80, -50, 0], [80, 50, 0]], { id: 'f2' });
  let x = ED.extendFeature(e, wall, { x: 49, y: 0 });
  ok(x.problem === null && x.f.pts[1].x === 80 && x.f.pts[1].y === 0, 'extend the end to the line at x = 80'); near(x.f.pts[1].z, 101.6, 1e-12, 'the elevation carries on at 2 %'); near(x.by, 30, 1e-12, 'by 30');
  x = ED.extendFeature(e, F([[-20, -50, 0], [-20, 50, 0]], { id: 'f2' }), { x: 1, y: 0 });
  ok(x.f.pts[0].x === -20 && x.f.pts[1].x === 50, 'extend the start (the end nearer the pick)'); near(x.f.pts[0].z, 99.6, 1e-12, 'backwards at the same grade');
  ok(ED.extendFeature(e, F([[80, 10, 0], [80, 50, 0]], { id: 'f2' }), { x: 49, y: 0 }).problem === 'none', 'a boundary the line would miss: refused');
  // a quarter arc R 50 centre (0, 50) from (0,0) to (50,50), carried round to the line y = 80: x = √(50² − 30²) = 40
  const qa = F([[0, 0, 0, Math.tan(Math.PI / 8)], [50, 50, 5]]);
  x = ED.extendFeature(qa, F([[-100, 80, 0], [100, 80, 0]], { id: 'f2' }), { x: 50, y: 50 });
  ok(x.problem === null, 'an arc end is carried round its own circle');
  near(x.f.pts[1].x, 40, 1e-10, 'to (40, 80): x'); near(x.f.pts[1].y, 80, 1e-10, 'to (40, 80): y');
  near(FL.segments(x.f)[0].arc.r, 50, 1e-10, 'still R 50'); near(FL.segments(x.f)[0].arc.cx, 0, 1e-9, 'still the same centre');

  const bk = ED.breakFeature(f, 150);
  ok(bk.length === 2 && bk[0].pts.length === 3 && bk[1].pts.length === 2 && bk[0].pts[2].y === 50 && bk[1].pts[0].y === 50, 'break at station 150: two lines meeting at (100, 50)');
  ok(ED.breakFeature(f, 0) === null && ED.breakFeature(f, 200) === null, 'no break at an end');
  const ob = ED.breakFeature(ring, 50);
  ok(ob.length === 1 && !ob[0].closed && ob[0].pts.length === 6 && ob[0].pts[0].x === 50 && ob[0].pts[5].x === 50, 'break a closed line: opened at that point');
  const ba = ED.breakFeature(arcLine(), 25 * Math.PI / 2);
  near(FL.segments(ba[0])[0].arc.r, 50, 1e-10, 'break on an arc: both halves keep the radius (first)'); near(FL.segments(ba[1])[0].arc.r, 50, 1e-10, '(second)');

  let j = ED.joinFeatures(bk[0], { ...bk[1], id: 'f9' });
  ok(j.problem === null && j.gap === 0 && j.f.pts.length === 4 && JSON.stringify(j.f.pts.map((p) => [p.x, p.y])) === '[[0,0],[100,0],[100,50],[100,100]]', 'join two lines that meet: one line, one vertex where they met');
  j = ED.joinFeatures(F([[0, 0, 1], [10, 0, 2]]), F([[30, 0, 5], [20, 0, 4]], { id: 'f2' }));
  ok(j.f.pts.map((p) => p.x).join() === '0,10,20,30' && j.gap === 10 && j.dz === 2, 'join across a gap: the second line is turned round, a segment bridges the 10 gap (reported with the 2 step in elevation)');
  ok(ED.joinFeatures({ ...ring, id: 'f7' }, f).problem === 'closed' && ED.joinFeatures(f, f).problem === 'same', 'closed lines and a line with itself: refused');
}
function arcLine() { return F([[0, 0, 0, Math.tan(Math.PI / 8)], [50, 50, 5]]); }

section('pass 163: a radius at a plain vertex of the Vertices table is a fillet with that vertex as the PI');
{
  // 60° deflection at (100, 0): incoming along +x, outgoing 60° left
  const c60 = Math.cos(Math.PI / 3), s60 = Math.sin(Math.PI / 3), L = 100;
  const f = F([[0, 0, 100], [100, 0, 100], [100 + L * c60, L * s60, 100]]);
  const k = PI.nodesOf(f).findIndex((d) => !d.curve && d.x === 100 && d.y === 0);
  ok(k === 1 && PI.nodesOf(f)[1].canCurve, 'the interior vertex can take a radius, the ends cannot');
  ok(!PI.nodesOf(f)[0].canCurve && !PI.nodesOf(f)[2].canCurve, 'endpoints get no radius');
  const r = PI.setPiRadius(f, k, 40), g = r.f, T = 40 * Math.tan(Math.PI / 6);
  ok(!!g && r.problem === null && g.pts.length === 4, 'the radius makes a curve: 4 vertices (PC, PT added)');
  const N = PI.nodesOf(g);
  near(N[1].x, 100, 1e-12, 'PI x unchanged'); near(N[1].y, 0, 1e-12, 'PI y unchanged'); near(N[1].r, 40, 1e-12, 'radius at the PI row');
  near(g.pts[1].x, 100 - T, 1e-11, 'PC on the incoming tangent at T = R·tan(Δ/2) back'); near(g.pts[1].y, 0, 1e-12, 'PC on the incoming line');
  near(g.pts[2].x, 100 + T * c60, 1e-11, 'PT on the outgoing tangent: x'); near(g.pts[2].y, T * s60, 1e-11, 'PT on the outgoing tangent: y');
  near(Math.hypot(g.pts[1].x - 100, g.pts[1].y), T, 1e-11, '|PI-PC| = T'); near(Math.hypot(g.pts[2].x - 100, g.pts[2].y), T, 1e-11, '|PI-PT| = T');
  near(angDiff(dirStart(g, 1), dirEnd(g, 0)), 0, 1e-14, 'tangent at the PC'); near(angDiff(dirStart(g, 2), dirEnd(g, 1)), 0, 1e-14, 'tangent at the PT');
  ok(PI.nonTangent(g).length === 0, 'no broken-back joint');
  ok(g.pts[1].b && Math.abs(g.pts[1].b - Math.tan(Math.PI / 12)) < 1e-12, 'stored shape: the usual bulge tan(Δ/4)');
  const back = PI.setPiRadius(g, 1, 0).f;
  ok(back.pts.length === 3 && Math.abs(back.pts[1].x - 100) < 1e-11 && Math.abs(back.pts[1].y) < 1e-11 && !back.pts[1].b, 'emptying the box takes the curve out, back to the PI');
  ok(PI.setPiRadius(f, 1, 1000).f === null && PI.setPiRadius(f, 1, 1000).problem === 'overlap', 'a radius that does not fit is refused (overlap)');
  ok(PI.setPiRadius(f, 0, 10).problem === 'end', 'a radius at an endpoint is refused');
  // the table's vertex rows: after the curve, nodes are PIs, not PC/PT
  ok(N.length === 3 && N.map((d) => d.curve).join() === 'false,true,false', 'nodes list the PI once (not PC and PT)');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
