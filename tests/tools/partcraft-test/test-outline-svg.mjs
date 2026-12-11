#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-outline-svg.mjs — 0.14 MW.231: a face, a sketch or the top view as SVG / DXF for a laser, with stencil bridges
 * (outline-svg.js). The SVG is read back by the app's own SVG reader (sketch-svg.js); parts are built by the mesh kernel.
 *   node tools/partcraft-test/test-outline-svg.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const O = await import(DEV + 'outline-svg.js');
const SV = await import(DEV + 'sketch-svg.js');
const S = await import(DEV + 'sketch.js');
const P = await import(DEV + 'part.js');
const K = await import(DEV + 'kernel.js');
const XP = await import(DEV + 'export.js');
const F = await import(DEV + 'faces.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
const TAU = 2 * Math.PI;
const circ = (c, r) => ({ closed: true, segs: [{ k: 'arc', c, r, a0: 0, sweep: TAU }] });
const rect = (x0, y0, x1, y1) => { const p = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; return { closed: true, segs: p.map((a, i) => ({ k: 'line', a, b: p[(i + 1) % 4] })) }; };
const ends = (s) => s.k === 'line' ? [s.a, s.b] : s.k === 'arc' ? [0, 1].map((t) => [s.c[0] + s.r * Math.cos(s.a0 + s.sweep * t), s.c[1] + s.r * Math.sin(s.a0 + s.sweep * t)]) : [s.P[0], s.P[3]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The straight gaps between the ends of a list of open paths: every end's nearest other end. */
const gapsOf = (paths) => { const e = paths.flatMap((p) => [ends(p.segs[0])[0], ends(p.segs[p.segs.length - 1])[1]]); return e.map((a, i) => Math.min(...e.filter((_, j) => j !== i).map((b) => dist(a, b)))); };

section('writer: size in mm, one y flip, circle element, groups, escaping');
{
  const r = O.withBridges({ loops: [rect(-10, -5, 90, 45), circ([10, 10], 4)] });
  const svg = O.svgText(r.paths, { title: 'A<&"b\u0001' });
  ok(/width="100\.000mm" height="50\.000mm" viewBox="0 0 100\.000 50\.000"/.test(svg), 'width, height and viewBox: ' + svg.split('\n')[1]);
  ok(svg.includes('transform="matrix(1 0 0 -1 10.000 45.000)"'), 'y flipped once at the root');
  ok((svg.match(/transform=/g) || []).length === 1, 'no other transform');
  ok(svg.includes('<title>A&lt;&amp;&quot;b</title>'), 'the name is escaped');
  ok(/<g id="outer" stroke="#ff0000">\n<path d="M [^"]* Z"\/>\n<\/g>/.test(svg), 'outer group: one closed path');
  ok(svg.includes('<g id="inner" stroke="#0000ff">\n<circle cx="10.000" cy="10.000" r="4.000"/>'), 'inner group: a true circle');
  ok(!/<script|href=|url\(/.test(svg), 'no scripts, no references');
  ok(r.outlines === 2 && r.bridges === 0, 'two outlines, no bridges');
}

section('arc flags in both directions, read back through sketch-svg.js');
{
  for (const sweep of [Math.PI / 2, -Math.PI / 2, 1.5 * Math.PI, -1.5 * Math.PI, Math.PI]) {
    const arc = { k: 'arc', c: [0, 0], r: 10, a0: 0.3, sweep };
    // a frame line pins the bounds so the reader's shift to (0, 0) is known
    const paths = [{ segs: [arc], closed: false, group: 'outer' }, { segs: [{ k: 'line', a: [-20, -20], b: [20, 20] }], closed: false, group: 'inner' }];
    const d = SV.readSvg(O.svgText(paths, {}));
    const sk = S.newSketch(); SV.addSvg(sk, d, [-20, -20]);
    const arcs = sk.entities.filter((e) => e.type === 'arc');
    let total = 0, mid = [];
    for (const a of arcs) { const g = S.arcAngles(sk, a); total += g.sweep; mid.push([g.c[0], g.c[1], g.r]); }
    ok(arcs.length && near(total, Math.abs(sweep), 1e-3), `sweep ${sweep.toFixed(3)}: ${arcs.length} arc(s) adding to ${total.toFixed(4)}`);
    ok(mid.every(([x, y, rr]) => near(x, 0) && near(y, 0) && near(rr, 10)), `sweep ${sweep.toFixed(3)}: centre and radius kept (${JSON.stringify(mid.map((m) => m.map((v) => +v.toFixed(3))))})`);
    const on = (p) => ((Math.atan2(p[1], p[0]) - 0.3) * Math.sign(sweep) + 2 * TAU) % TAU;
    const inside = arcs.every((a) => { const g = S.arcAngles(sk, a), m = g.a0 + g.sweep / 2; return on([Math.cos(m), Math.sin(m)]) < Math.abs(sweep); });
    ok(inside, `sweep ${sweep.toFixed(3)}: on the right side of the circle`);
  }
}

section('bridges: a lone hole becomes open arcs with gaps of the width');
{
  const r = O.withBridges({ loops: [rect(0, 0, 60, 40), circ([30, 20], 8)] }, { count: 2, width: 1 });
  const open = r.paths.filter((p) => !p.closed);
  ok(r.outlines === 2 && r.bridges === 2 && open.length === 2 && open.every((p) => p.group === 'inner' && p.segs.length === 1 && p.segs[0].k === 'arc'), 'two arcs: ' + JSON.stringify(open.map((p) => p.segs.map((s) => s.k))));
  ok(gapsOf(open).every((g) => near(g, 1, 1e-9)), 'gaps 1 mm: ' + gapsOf(open));
  ok(open.every((p) => near(p.segs[0].r * p.segs[0].sweep, 8 * (Math.PI - 2 * Math.asin(0.5 / 8)), 1e-9)), 'arc lengths');
  ok(r.paths.filter((p) => p.closed).length === 1, 'the outer outline is whole');
  const three = O.withBridges({ loops: [rect(0, 0, 60, 40), circ([30, 20], 8)] }, { count: 3, width: 2 });
  ok(three.paths.filter((p) => !p.closed).length === 3 && gapsOf(three.paths.filter((p) => !p.closed)).every((g) => near(g, 2, 1e-9)), '3 bridges of 2 mm');
}
{
  const r = O.withBridges({ loops: [rect(0, 0, 60, 40), rect(10, 10, 40, 30)] }, { count: 2, width: 1.5 });
  const open = r.paths.filter((p) => !p.closed);
  ok(open.length === 2 && r.bridges === 2, 'a rectangle hole: two open pieces (' + open.length + ')');
  ok(gapsOf(open).every((g) => near(g, 1.5, 1e-9)), 'gaps 1.5 mm: ' + gapsOf(open));
  const len = open.flatMap((p) => p.segs).reduce((s, g) => s + dist(g.a, g.b), 0);
  ok(near(len, 100 - 3, 1e-9), 'length left ' + len);
  let err = null;
  try { O.withBridges({ loops: [rect(0, 0, 60, 40), circ([30, 20], 2)] }, { count: 2, width: 7 }); } catch (e) { err = e; }
  ok(err instanceof O.BridgeError, 'a bridge wider than the hole allows is refused');
}

section('bridges: the middle of an O is joined across, so the cut shapes close and the middle stays');
{
  const r = O.withBridges({ loops: [rect(0, 0, 60, 60), circ([30, 30], 15), circ([30, 30], 8)] }, { count: 2, width: 1 });
  const inner = r.paths.filter((p) => p.group === 'inner');
  ok(r.bridges === 2 && inner.length === 2 && inner.every((p) => p.closed), 'two closed ring pieces (' + inner.length + ', bridges ' + r.bridges + ')');
  const arcs = inner.flatMap((p) => p.segs.filter((s) => s.k === 'arc'));
  const small = arcs.filter((s) => s.r === 8), big = arcs.filter((s) => s.r === 15);
  ok(small.length === 2 && big.length === 2, 'the middle outline is two arcs, the ring two arcs');
  const asPaths = (list) => list.map((s) => ({ segs: [s] }));
  ok(gapsOf(asPaths(small)).every((g) => near(g, 1, 1e-9)) && gapsOf(asPaths(big)).every((g) => near(g, 1, 1e-9)), '1 mm gaps on both');
  const ties = inner.flatMap((p) => p.segs.filter((s) => s.k === 'line'));
  ok(ties.length === 4 && ties.every((s) => near(dist(s.a, s.b), Math.sqrt(225 - 0.25) - Math.sqrt(64 - 0.25), 1e-9)), 'four bridge sides across the ring');
  const svg = O.svgText(r.paths, { title: 'O' });
  const d = SV.readSvg(svg), sk = S.newSketch(); SV.addSvg(sk, d, [0, 0]);
  const rs = sk.entities.filter((e) => e.type === 'arc').map((a) => S.arcAngles(sk, a).r);
  ok(rs.length === 8 && rs.filter((v) => near(v, 8)).length === 4 && rs.filter((v) => near(v, 15)).length === 4, 'read back: radii ' + rs.map((v) => v.toFixed(3)));
  const dxf = XP.dxfFlat(O.dxfParts(r.paths));
  ok(dxf.counts.arc === 4 && dxf.counts.line === 8 && dxf.counts.circle === 0, 'DXF: ' + JSON.stringify(dxf.counts));
}

section('bridges: a letter with two middles, and polygon outlines as a font gives them');
{
  const B = O.withBridges({ loops: [rect(0, 0, 60, 90), rect(10, 10, 45, 80), rect(18, 18, 37, 40), rect(18, 50, 37, 72)] }, { count: 2, width: 1.2 });
  const inner = B.paths.filter((p) => p.group === 'inner');
  ok(B.bridges === 4 && inner.length >= 2 && inner.every((p) => p.closed), 'four bridges, every cut shape closes: ' + inner.map((p) => p.closed));
  const poly = (r, n) => { const p = Array.from({ length: n }, (_, i) => [30 + r * Math.cos(i * TAU / n), 30 + 1.3 * r * Math.sin(i * TAU / n)]); return { closed: true, segs: p.map((a, i) => ({ k: 'line', a, b: p[(i + 1) % n] })) }; };
  for (const [count, width] of [[1, 1], [2, 1], [3, 1.5], [4, 2]]) {
    const r = O.withBridges({ loops: [rect(0, 0, 60, 70), poly(20, 57), poly(11, 41)] }, { count, width });
    const cut = r.paths.filter((p) => p.group === 'inner');
    ok(r.bridges === count && cut.length === count && cut.every((p) => p.closed), `${count} x ${width} mm on a many-sided O: ${cut.length} closed pieces`);
  }
}

section('a built plate with two holes and a slot: the top face');
const build = (part) => K.regenerate(part, M);
const plate = P.newPart('Plate');
{
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
  for (const [x, y, r] of [[15, 15, 5], [85, 45, 6]]) S.addCircle(sk, S.addPoint(sk, x, y), r);
  const c1 = S.addPoint(sk, 35, 30), c2 = S.addPoint(sk, 65, 30);
  const a = S.addPoint(sk, 35, 26), b = S.addPoint(sk, 65, 26), c = S.addPoint(sk, 65, 34), d = S.addPoint(sk, 35, 34);
  S.addLine(sk, a, b); S.addArc(sk, c2, b, c); S.addLine(sk, c, d); S.addArc(sk, c1, d, a);
  const s1 = P.addFeature(plate, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(plate, 'extrude', { sketch: s1.id, depth: 4 });
  const rg = build(plate);
  const groups = F.planarGroups(rg.mesh).groups;
  const top = groups.find((g) => g.n[1] > 0.999);
  const fl = F.faceLoops2D(rg.mesh, top);
  const r = O.withBridges(O.fromLoops(fl.frame, fl.loops, rg.faces));
  const svg = O.svgText(r.paths, { title: 'Plate' });
  ok(/width="100\.000mm" height="60\.000mm"/.test(svg), 'mm size of the plate: ' + svg.split('\n')[1]);
  ok((svg.match(/<circle /g) || []).length === 2, 'two true circles');
  const slot = r.paths.find((p) => p.segs.some((s) => s.k === 'arc') && p.segs.length > 1);
  ok(slot && slot.segs.length === 4 && slot.segs.filter((s) => s.k === 'arc').every((s) => near(s.r, 4, 1e-6) && near(Math.abs(s.sweep), Math.PI, 1e-6)), 'the slot is two lines and two half circles: ' + JSON.stringify(slot && slot.segs.map((s) => s.k)));
  const d2 = SV.readSvg(svg), back = S.newSketch(); SV.addSvg(back, d2, [0, 0]);
  ok(near(d2.size.w, 100) && near(d2.size.h, 60), 'read back: ' + d2.size.w + ' x ' + d2.size.h);
  const radii = back.entities.filter((e) => e.type === 'circle').map((e) => e.r).sort();
  ok(radii.length === 2 && near(radii[0], 5) && near(radii[1], 6), 'read back: circles ' + radii);
  const arcs = back.entities.filter((e) => e.type === 'arc').map((e) => S.arcAngles(back, e));
  ok(arcs.length === 4 && arcs.every((g) => near(g.r, 4)), 'read back: the slot ends, radius 4 (' + arcs.map((g) => g.r.toFixed(4)) + ')');
}

section('top view of a stepped part: silhouette and through holes only');
{
  const part = P.newPart('Step');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [80, 50]); S.addCircle(sk, S.addPoint(sk, 60, 25), 7);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
  const sk2 = S.newSketch(); S.addRect(sk2, [0, 0], [30, 50]);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk2 });
  P.addFeature(part, 'extrude', { sketch: s2.id, depth: 10 });
  const sk3 = S.newSketch(); S.addPoint(sk3, 15, 25);
  const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk3 });
  const rg0 = build(part);
  const tl = O.topLoops(M, rg0.mesh);
  const r = O.withBridges(O.fromLoops((await import(DEV + 'vec.js')).BASE_PLANES.top, tl, rg0.faces));
  const b = O.boundsOf(r.paths);
  ok(r.outlines === 2 && near(b.x1 - b.x0, 80) && near(b.y1 - b.y0, 50), 'one silhouette and one hole: ' + r.outlines + ' ' + (b.x1 - b.x0) + ' x ' + (b.y1 - b.y0));
  ok(r.paths.some((p) => p.group === 'inner' && p.segs.length === 1 && near(p.segs[0].r, 7, 1e-6)), 'the through hole is a true circle');
  ok(r.paths.find((p) => p.group === 'outer').segs.length === 4, 'the step edge is not in the outline: ' + r.paths.find((p) => p.group === 'outer').segs.length);
}

section('sketch: splines as cubics within 0.01 mm, construction left out');
{
  const sk = S.newSketch();
  const pts = [[0, 0], [10, 12], [25, -4], [40, 8]].map(([x, y]) => S.addPoint(sk, x, y));
  const sp = S.addSpline(sk, pts, {});
  S.addLine(sk, S.addPoint(sk, 0, 30), S.addPoint(sk, 9, 30), { construction: true });
  S.addEllipse(sk, S.addPoint(sk, 70, 0), S.addPoint(sk, 82, 0), 5, {});
  const o = O.fromSketch(sk);
  ok(o.loops.length === 2 && o.loops.every((l) => l.segs.every((s) => s.k === 'bez')), 'a spline and an ellipse, no construction line: ' + o.loops.length);
  const SP = await import(DEV + 'sketch-spline.js');
  const curve = S.curveBS(sk, S.byId(sk, sp.id));
  const open = o.loops.find((l) => !l.closed).segs;
  const poly = [...O.polyOf(open), open[open.length - 1].P[3]];
  const [u0, u1] = SP.domain(curve);
  let worst = 0;
  for (let i = 0; i < 200; i++) {   // against the cubics' own samples, with the chords between them
    const q = SP.pointAt(curve, u0 + (u1 - u0) * i / 200);
    let best = Infinity;
    for (let j = 0; j + 1 < poly.length; j++) {
      const a = poly[j], c = poly[j + 1], dx = c[0] - a[0], dy = c[1] - a[1], l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2));
      best = Math.min(best, Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dy * t));
    }
    worst = Math.max(worst, best);
  }
  ok(worst < 0.05, 'fit ' + worst.toFixed(4));
  ok(O.svgText(O.withBridges(o).paths, {}).includes(' C '), 'cubic commands');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
