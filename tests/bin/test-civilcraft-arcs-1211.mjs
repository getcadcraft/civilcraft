#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-arcs-1211.mjs — FX.1075 (s-2678): the geometry of the tangent arc, the arc between elements (fillet) and the circle's typed radius, DOM-free.
 *   node bin/test-civilcraft-arcs-1211.mjs [--build dev] [--verbose]
 * By hand: a tangent arc from (0,0) heading east to (10,10) is a quarter circle of radius 10 about (0,10) that ends heading north; a radius 10 fillet between the
 * x axis and the y axis has its center at (10,10) and touches them at (10,0) and (0,10); between two lines 30 degrees apart its center is R / sin(15 deg) from the corner.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const A = await imp('drawing-arcs.js'); const F = await imp('featureline.js'); const D = await imp('drawing.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const nearP = (p, q, e = 1e-6) => p && q && near(p.x, q.x, e) && near(p.y, q.y, e);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rad = (d) => d * Math.PI / 180;
const angDiff = (a, b) => { let v = (a - b) % (2 * Math.PI); if (v > Math.PI) v -= 2 * Math.PI; if (v < -Math.PI) v += 2 * Math.PI; return v; };
const line = (id, a, b) => ({ id, pts: [{ x: a[0], y: a[1], z: 0 }, { x: b[0], y: b[1], z: 0 }], closed: false });
const arcFeat = (id, c, r, a0, sweep) => { const A = [c[0] + r * Math.cos(a0), c[1] + r * Math.sin(a0)], B = [c[0] + r * Math.cos(a0 + sweep), c[1] + r * Math.sin(a0 + sweep)]; return { id, pts: [{ x: A[0], y: A[1], z: 0, b: Math.tan(sweep / 4) }, { x: B[0], y: B[1], z: 0 }], closed: false }; };
const els = (f, i = 0) => A.segElement(f, i);
/** Both tangent conditions of a fillet result against an element's carrier. */
function tangentTo(e, r, tol = 1e-6) {
  const P = r.c, R = r.r;
  const T = (e === r._e1) ? r.T1 : r.T2;
  if (e.kind === 'line') {
    const u = { x: e.b.x - e.a.x, y: e.b.y - e.a.y }, L = Math.hypot(u.x, u.y);
    const dd = Math.abs(((P.x - e.a.x) * u.y - (P.y - e.a.y) * u.x) / L);
    return near(dd, R, tol) && near(Math.abs(((T.x - e.a.x) * u.y - (T.y - e.a.y) * u.x) / L), 0, tol);
  }
  const d = dist(P, e.c);
  return (near(d, e.r + R, tol) || near(d, Math.abs(e.r - R), tol)) && near(dist(T, e.c), e.r, tol) && near(dist(T, P), R, tol);
}

console.log('tangent arc');
{
  const r = A.tangentArcTo({ x: 0, y: 0 }, 0, { x: 10, y: 10 });
  const arc = F.arcOf(r.pts[0], r.pts[1], r.pts[0].b);
  ok(r.pts && near(arc.r, 10) && near(arc.cx, 0) && near(arc.cy, 10) && near(arc.sweep, Math.PI / 2), 'east then to (10,10): a quarter circle of radius 10 about (0,10)', arc);
  ok(near(r.end.dir, Math.PI / 2) && near(F.pointOnSeg(r.pts[0], r.pts[1], r.pts[0].b, 1).dir, Math.PI / 2), 'it ends heading north');
  ok(near(F.pointOnSeg(r.pts[0], r.pts[1], r.pts[0].b, 0).dir, 0), 'it leaves heading east (tangent at the start)');
  for (const [dir, q] of [[rad(30), { x: 12, y: -7 }], [rad(200), { x: -30, y: 4 }], [rad(-75), { x: 5, y: -40 }]]) {
    const p = { x: 3, y: 4 }, rr = A.tangentArcTo(p, dir, { x: p.x + q.x, y: p.y + q.y });
    const d0 = F.pointOnSeg(rr.pts[0], rr.pts[1], rr.pts[0].b, 0).dir;
    ok(rr.pts && near(angDiff(d0, dir), 0, 1e-9), 'start direction equals the element\'s at angle ' + Math.round(dir * 180 / Math.PI), angDiff(d0, dir));
    const d1 = F.pointOnSeg(rr.pts[0], rr.pts[1], rr.pts[0].b, 1).dir;
    ok(near(angDiff(d1, rr.end.dir), 0, 1e-9), 'the reported end direction is the arc\'s own');
  }
  ok(A.tangentArcTo({ x: 0, y: 0 }, 0, { x: 10, y: 0 }).problem === 'dw.ta.straight', 'straight ahead: refused (a line)');
  ok(A.tangentArcTo({ x: 0, y: 0 }, 0, { x: -10, y: 0 }).problem === 'dw.ta.behind', 'straight back: refused');
  const L = A.tangentArcBy({ x: 0, y: 0 }, 0, 10, { deflection: rad(90) }, true), R = A.tangentArcBy({ x: 0, y: 0 }, 0, 10, { length: 10 * Math.PI / 2 }, false);
  ok(nearP(L.end, { x: 10, y: 10 }) && near(L.end.dir, Math.PI / 2), 'radius 10, deflection 90 left: ends at (10,10) heading north', L.end);
  ok(nearP(R.end, { x: 10, y: -10 }) && near(R.end.dir, -Math.PI / 2), 'radius 10, length 5 pi, right: ends at (10,-10) heading south', R.end);
  const a2 = F.arcOf(L.pts[0], L.pts[1], L.pts[0].b);
  ok(near(a2.r, 10) && near(a2.L, 5 * Math.PI), 'the built arc has that radius and length');
  ok(A.tangentArcBy({ x: 0, y: 0 }, 0, 10, {}, true).problem === 'dw.ta.size' && A.tangentArcBy({ x: 0, y: 0 }, 0, 0, { length: 5 }, true).problem === 'dw.ta.radius', 'no length or angle, or no radius: said');
  // a feature line's free ends
  const poly = { id: 'f', pts: [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 10, y: 10, z: 0 }], closed: false };
  const ends = A.endsOf(poly);
  ok(ends.length === 2 && near(ends[0].dir, Math.PI) && near(ends[1].dir, Math.PI / 2) && nearP(ends[1], { x: 10, y: 10 }), 'a polyline\'s ends: outward directions', ends);
  const arcF = arcFeat('a', [0, 0], 10, 0, Math.PI / 2);
  const ae = A.endsOf(arcF);
  ok(near(ae[1].dir, Math.PI) && near(angDiff(ae[0].dir, -Math.PI / 2), 0), 'an arc\'s ends follow the arc (end heads west, the start\'s outward direction is south)', ae);
  ok(A.endsOf({ ...poly, closed: true }).length === 0, 'a closed shape has no free end');
  const sq = D.buildShape('rect', [{ x: 0, y: 0 }, { x: 4, y: 3 }]);
  ok(A.endsOf({ pts: sq.pts, closed: sq.closed }).length === 0, 'a rectangle has none');
  ok(A.nearestEnd([poly], 10.5, 10.4, 1)?.end === 'end' && A.nearestEnd([poly], 5, 5, 1) === null, 'nearestEnd finds an end inside the tolerance only');
}

console.log('circle radius');
ok(A.circleFromRadius('12.5').r === 12.5 && A.circleFromRadius('R 12.5').r === 12.5 && A.circleFromRadius('D 25').r === 12.5 && A.circleFromRadius('d25').r === 12.5 && A.circleFromRadius('1,000').r === 1000, 'a number is a radius, D then a number a diameter');
ok(A.circleFromRadius('').problem && A.circleFromRadius('0').problem && A.circleFromRadius('-3').problem && A.circleFromRadius('abc').problem, 'empty, zero, negative and words are refused');
{
  const b = D.buildShape('circle', [{ x: 10, y: 20 }, { x: 10 + 12.5, y: 20 }]);
  ok(b.closed && near(dist(b.pts[0], { x: 10, y: 20 }), 12.5), 'a circle built from the center and a point at the radius');
}

console.log('fillet, line and line');
for (const deg of [30, 90, 150]) {
  const th = rad(deg), R = 10;
  const e1 = els(line('a', [0, 0], [500, 0])), e2 = els(line('b', [0, 0], [500 * Math.cos(th), 500 * Math.sin(th)]));
  const r = A.fillet(e1, e2, R, { x: 60, y: 0 }, { x: 60 * Math.cos(th), y: 60 * Math.sin(th) });
  r._e1 = e1;
  const bis = th / 2, dC = R / Math.sin(bis), tl = R / Math.tan(bis);
  ok(r.ok && near(r.c.x, dC * Math.cos(bis), 1e-6) && near(r.c.y, dC * Math.sin(bis), 1e-6), deg + ' degrees: the center is R / sin(half angle) out along the bisector', r.c);
  ok(r.ok && nearP(r.T1, { x: tl, y: 0 }, 1e-6) && nearP(r.T2, { x: tl * Math.cos(th), y: tl * Math.sin(th) }, 1e-6), deg + ' degrees: the tangent points are R / tan(half angle) from the corner');
  ok(r.ok && tangentTo(e1, r) && tangentTo(e2, r), deg + ' degrees: the arc is tangent to both');
  ok(r.ok && near(Math.abs(r.sweep), Math.PI - th, 1e-9), deg + ' degrees: it turns ' + (180 - deg) + ' degrees', r.sweep);
  const arc = F.arcOf(r.pts[0], r.pts[1], r.pts[0].b);
  ok(near(arc.r, R, 1e-6) && near(arc.cx, r.c.x, 1e-6), deg + ' degrees: as a bulge arc it has radius R about the center');
}
{
  const e1 = els(line('a', [0, 0], [500, 0])), e2 = els(line('b', [0, 0], [0, 500]));
  const w1 = A.fillet(e1, e2, 10, { x: -50, y: 0 }, { x: 0, y: 50 });
  ok(w1.ok && nearP(w1.c, { x: -10, y: 10 }), 'picked on the other side of the first line: the fillet moves to that wedge', w1.c);
  const w2 = A.fillet(e1, e2, 10, { x: 50, y: 0 }, { x: 0, y: -50 });
  ok(nearP(w2.c, { x: 10, y: -10 }), 'and the fourth wedge', w2.c);
  // the elements fall short, cross, meet
  const short1 = els(line('a', [200, 0], [300, 0])), short2 = els(line('b', [0, 200], [0, 300]));
  const rs = A.fillet(short1, short2, 10, { x: 250, y: 0 }, { x: 0, y: 250 });
  ok(rs.ok && nearP(rs.c, { x: 10, y: 10 }) && nearP(rs.T1, { x: 10, y: 0 }), 'two lines that fall short of their corner: same arc (the carriers extend)');
  const cross1 = els(line('a', [-50, 0], [50, 0])), cross2 = els(line('b', [0, -50], [0, 50]));
  ok(nearP(A.fillet(cross1, cross2, 10, { x: 40, y: 0 }, { x: 0, y: 40 }).c, { x: 10, y: 10 }), 'lines that cross');
  const meet1 = els(line('a', [0, 0], [50, 0])), meet2 = els(line('b', [0, 0], [0, 50]));
  ok(nearP(A.fillet(meet1, meet2, 10, { x: 40, y: 0 }, { x: 0, y: 40 }).c, { x: 10, y: 10 }), 'lines that meet at a corner');
  ok(A.fillet(els(line('a', [0, 0], [10, 0])), els(line('b', [0, 5], [10, 5])), 1, { x: 5, y: 0 }, { x: 5, y: 5 }).why === 'nofit', 'parallel lines: no fit, said');
  ok(A.fillet(e1, e2, 0, { x: 1, y: 0 }, { x: 0, y: 1 }).ok === false && A.fillet(e1, e2, -3, { x: 1, y: 0 }, { x: 0, y: 1 }).ok === false, 'a radius of zero or less: no fit');
}

console.log('fillet, line and arc');
{
  const circ = arcFeat('c', [0, 0], 50, 0, Math.PI / 2), ln = line('l', [-100, 20], [100, 20]);
  const ec = els(circ), el = els(ln);
  // outside the circle, below the line at y = 20: center at distance 55 from the origin and at y = 15 or 25
  const out = A.fillet(ec, el, 5, { x: 48, y: 14 }, { x: 60, y: 20 });
  out._e1 = ec; out._e2 = el;
  const d = dist(out.c, { x: 0, y: 0 });
  ok(out.ok && near(d, 55, 1e-6) && near(Math.abs(out.c.y - 20), 5, 1e-6), 'line and arc, outside: center 55 from the arc center and 5 from the line', out.c);
  ok(near(dist(out.T1, { x: 0, y: 0 }), 50, 1e-6) && near(out.T2.y, 20, 1e-6) && near(dist(out.T2, out.c), 5, 1e-6), 'tangent points on the arc and the line');
  const inn = A.fillet(ec, el, 5, { x: 30, y: 20 }, { x: 30, y: 20 });
  ok(inn.ok && near(dist(inn.c, { x: 0, y: 0 }), 45, 1e-6) && near(Math.abs(inn.c.y - 20), 5, 1e-6), 'line and arc, inside: center 45 from the arc center (R < r)', inn.c);
  ok(inn.ok && near(dist(inn.T1, { x: 0, y: 0 }), 50, 1e-6), 'inside: it touches the arc\'s circle at radius 50');
  const big = A.fillet(ec, el, 80, { x: 30, y: 20 }, { x: 30, y: 20 });   // R > r: the fillet circle goes around the circle
  ok(big.ok && (near(dist(big.c, { x: 0, y: 0 }), 30, 1e-6) || near(dist(big.c, { x: 0, y: 0 }), 130, 1e-6)), 'a radius larger than the arc: its center is R - r or R + r from the arc center', big.c);
  const none = A.fillet(ec, els(line('l2', [-100, 500], [100, 500])), 5, { x: 0, y: 50 }, { x: 0, y: 500 });
  ok(!none.ok && none.why === 'nofit', 'a line too far away for that radius: no fit, said');
}

console.log('fillet, arc and arc');
{
  const a1 = els(arcFeat('a', [0, 0], 50, 0, Math.PI / 2)), a2 = els(arcFeat('b', [80, 0], 50, Math.PI / 2, Math.PI / 2));
  const out = A.fillet(a1, a2, 10, { x: 33, y: 37 }, { x: 47, y: 37 });
  ok(out.ok && near(dist(out.c, { x: 0, y: 0 }), 60, 1e-6) && near(dist(out.c, { x: 80, y: 0 }), 60, 1e-6), 'two arcs, outside: the center is r + R from both centers', out.c);
  ok(out.ok && near(dist(out.T1, { x: 0, y: 0 }), 50, 1e-6) && near(dist(out.T2, { x: 80, y: 0 }), 50, 1e-6) && near(dist(out.T1, out.c), 10, 1e-6), 'and touches both circles');
  const inn = A.fillet(els(arcFeat('a', [0, 0], 50, 0, Math.PI / 2)), els(arcFeat('b', [10, 0], 30, 0, Math.PI / 2)), 5, { x: 45, y: 5 }, { x: 35, y: 5 });
  ok(inn.ok && (near(dist(inn.c, { x: 0, y: 0 }), 45, 1e-6) || near(dist(inn.c, { x: 0, y: 0 }), 55, 1e-6)) && inn.ok, 'two arcs inside each other: a center at r - R or r + R from the first center', inn.c && dist(inn.c, { x: 0, y: 0 }));
  ok(A.fillet(a1, els(arcFeat('b', [200, 0], 10, 0, 1)), 1, { x: 0, y: 0 }, { x: 0, y: 0 }).why === 'nofit', 'two arcs too far apart for that radius: no fit');
  ok(A.fillet(a1, els(arcFeat('b', [0, 0], 30, 0, 1)), 5, { x: 0, y: 0 }, { x: 0, y: 0 }).why === 'nofit', 'concentric arcs: no fit');
}

console.log('trim');
{
  const feats = { a: line('a', [-20, 0], [100, 0]), b: line('b', [0, -20], [0, 100]) };
  const o = { f1: 'a', i1: 0, f2: 'b', i2: 0, R: 10, pick1: { x: 50, y: 0 }, pick2: { x: 0, y: 50 } };
  let r = A.applyFillet(feats, { ...o, trim: 'none' });
  ok(r.ok && r.edits.length === 0 && feats.a.pts[0].x === -20, 'Neither (the default): the elements are left exactly as they are');
  r = A.applyFillet(feats, { ...o, trim: 'both' });
  const ea = r.edits.find((x) => x.id === 'a'), eb = r.edits.find((x) => x.id === 'b');
  ok(r.ok && ea && eb && nearP(ea.pts[0], { x: 10, y: 0 }) && nearP(ea.pts[1], { x: 100, y: 0 }) && nearP(eb.pts[0], { x: 0, y: 10 }) && nearP(eb.pts[1], { x: 0, y: 100 }), 'Both: each line is cut back to its tangent point and keeps its far end', r.edits);
  r = A.applyFillet(feats, { ...o, trim: 'first' });
  ok(r.edits.length === 1 && r.edits[0].id === 'a', 'First only: only the first element changes');
  ok(feats.a.pts[0].x === -20 && feats.b.pts[0].y === -20, 'the input features are never changed');
  // a line that falls short is lengthened
  const fs2 = { a: line('a', [50, 0], [100, 0]), b: line('b', [0, 50], [0, 100]) };
  r = A.applyFillet(fs2, { ...o, f1: 'a', f2: 'b', trim: 'both' });
  const sa = r.edits.find((x) => x.id === 'a');
  ok(sa && nearP(sa.pts[0], { x: 10, y: 0 }) && nearP(sa.pts[1], { x: 100, y: 0 }), 'Both: a line that fell short is lengthened to the tangent point', r.edits);
  // the other side: lines point at the corner from the far side
  const fs3 = { a: line('a', [100, 0], [-20, 0]), b: line('b', [0, 100], [0, -20]) };
  r = A.applyFillet(fs3, { ...o, f1: 'a', f2: 'b', trim: 'both' });
  const ra = r.edits.find((x) => x.id === 'a');
  ok(ra && nearP(ra.pts[0], { x: 100, y: 0 }) && nearP(ra.pts[1], { x: 10, y: 0 }), 'a line drawn toward the corner keeps its direction of travel after the cut', ra?.pts);
  // a polyline: the end segments trim, a middle one does not
  const pl = { id: 'p', pts: [{ x: 100, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 100, z: 0 }], closed: false };
  r = A.applyFillet({ p: pl }, { f1: 'p', i1: 0, f2: 'p', i2: 1, R: 10, pick1: { x: 50, y: 0 }, pick2: { x: 0, y: 50 }, trim: 'both' });
  ok(r.ok && r.arc && near(r.arc.r, 10) && nearP(r.arc.c, { x: 10, y: 10 }), 'the two segments of one polyline can be filleted');
  ok(r.skipped.length === 2 && r.edits.length === 0, 'a corner inside a polyline is not trimmed (reported), the arc is still made', r.skipped);
  ok(A.applyFillet({ a: feats.a }, { f1: 'a', i1: 0, f2: 'a', i2: 0, R: 10, pick1: { x: 1, y: 0 }, pick2: { x: 2, y: 0 } }).why === 'same', 'the same segment twice is refused');
  // an arc element trimmed
  const cf = { c: arcFeat('c', [0, 0], 50, 0, Math.PI / 2), l: line('l', [-100, 20], [100, 20]) };
  r = A.applyFillet(cf, { f1: 'c', i1: 0, f2: 'l', i2: 0, R: 5, pick1: { x: 48, y: 14 }, pick2: { x: 60, y: 20 }, trim: 'both' });
  const ec = r.edits.find((x) => x.id === 'c');
  if (ec) { const A2 = F.arcOf(ec.pts[0], ec.pts[1], ec.pts[0].b); ok(near(A2.r, 50, 1e-6) && near(A2.cx, 0, 1e-6) && near(A2.cy, 0, 1e-6), 'a trimmed arc is still the same circle (radius 50 about the origin)', A2); }
  else ok(r.skipped.includes(1) || !r.ok, 'a trimmed arc (skipped is acceptable when the tangent point is off the arc)', r);
  const el2 = r.edits.find((x) => x.id === 'l');
  ok(!el2 || near(el2.pts[0].y, 20) && near(el2.pts[1].y, 20), 'the line stays on y = 20 after its cut');
}

console.log('arcs stay arcs through the CAD export');
{
  const r = A.tangentArcBy({ x: 0, y: 0 }, 0, 10, { deflection: rad(90) }, true);
  const f = { id: 'x', name: 'Arc 1', pts: r.pts.map((p) => ({ ...p, z: 0 })), closed: false, use: 'off', construction: true, shape: 'arc' };
  const cad = F.cadPolyline(f), x = cad.xdata.CADCRAFT;
  ok(cad.pts.length > 3 && x.some((it) => it[0] === 1040 && near(it[1], 0)) && x.some((it) => it[0] === 1040 && near(it[1], f.pts[0].b)), 'DXF/DWG: written as pieces plus the arc record (bulge kept)', x);
  const back = F.featureFromCad(cad.pts, cad.closed, cad.xdata);
  ok(back && back.pts.length === 2 && near(back.pts[0].b, f.pts[0].b, 1e-9), 'and read back as one true arc with the same bulge', back?.pts);
  const re = JSON.parse(JSON.stringify(f));
  ok(near(re.pts[0].b, f.pts[0].b, 1e-12), 'Save and reopen (JSON) keeps the bulge exactly');
}

console.log(`\ntest-civilcraft-arcs-1211: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
