#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sketch-define.mjs — Fully define (MW.233, sketch-define.js): a rectangle, a rough one with and without Straighten, a slot,
 * a grid of holes, a DXF outline of 12 lines and 4 arcs, the anchor, unticked items and the over-2000-curves limit. Every case:
 * fully defined, nothing said twice, and (without Straighten) no point or radius moved by more than 1e-6.
 *   node tools/partcraft-test/test-sketch-define.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js');
const SD = await import(DEV + 'sketch-define.js');
const X = await import(DEV + 'dxf-sketch.js');
const P = await import(DEV + 'part.js');
const { solveSketch } = await import(DEV + 'solver.js');

const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const count = (list, type) => list.filter((x) => x.type === type).length;
const places = (sk) => new Map(sk.entities.filter((e) => e.type === 'point' || e.type === 'circle').map((e) => [e.id, e.type === 'point' ? [e.x, e.y] : [e.r]]));
const worstMove = (a, sk) => Math.max(0, ...[...places(sk)].map(([id, v]) => Math.max(...v.map((x, i) => Math.abs(x - a.get(id)[i])))));

/** Plan, apply, solve: the common promises. */
function define(sk, opts = {}, name = '') {
  const was = places(sk), json = JSON.stringify(sk);
  const p = SD.plan(sk, opts);
  ok(JSON.stringify(sk) === json, name + ': planning changes nothing');
  const done = S.clone(sk), got = SD.apply(done, p);
  const r = solveSketch(done);
  ok(r.ok && r.status === 'full' && r.dof === 0 && p.dofAfter === 0, `${name}: fully defined after (${r.status}, ${r.dof} free, planned ${p.dofAfter}; was ${p.dofBefore})`);
  ok(!r.redundant.length && !r.conflicts.length, name + ': nothing said twice, nothing in conflict');
  if (!opts.straighten) ok(worstMove(was, done) <= 1e-6 && p.moved <= 1e-6, `${name}: nothing moved (${worstMove(was, done).toExponential(1)})`);
  ok(got.relations + got.dimensions === got.made.length && done.constraints.length === sk.constraints.length + got.made.length, name + ': apply adds exactly the listed items');
  const back = S.clone(done);
  S.removeConstraints(back, got.made);
  ok(JSON.stringify(back.constraints) === JSON.stringify(sk.constraints), name + ': taking the added ones away leaves the sketch as it was (one change to undo)');
  return { p, done, r };
}
const loose = (pts) => { const sk = S.newSketch(); pts.forEach((a, i) => S.addLine(sk, a, pts[(i + 1) % pts.length])); return sk; };

section('a rectangle drawn with no relations');
{
  const { p } = define(loose([[10, 10], [50, 10], [50, 30], [10, 30]]), {}, 'rectangle');
  ok(count(p.relations, 'coincident') === 4 && count(p.relations, 'horizontal') === 2 && count(p.relations, 'vertical') === 2 && p.relations.length === 8, 'relations: 4 coincident corners, 2 horizontal, 2 vertical, nothing implied (' + p.relations.map((r) => r.type) + ')');
  const v = p.dimensions.map((d) => d.value);
  ok(p.dimensions.length === 4 && [10, 10, 40, 20].every((x) => v.some((y) => near(x, y))), 'dimensions: the anchor from the origin, the width and the height (' + v + ')');
  ok(p.anchorChoices.length > 0 && p.anchor !== S.ORIGIN, 'no point on the origin: an anchor point is chosen and can be changed');
  const other = p.anchorChoices.at(-1), q = SD.plan(loose([[10, 10], [50, 10], [50, 30], [10, 30]]), { anchor: other });
  ok(q.anchor === other && q.dimensions.slice(0, 2).every((d) => d.refs[0] === S.ORIGIN && d.refs[1] === other), 'the picked point is the one fixed from the origin');
  const onO = define(loose([[0, 0], [40, 0], [40, 20], [0, 20]]), {}, 'rectangle on the origin');
  ok(onO.p.anchor === S.ORIGIN && !onO.p.anchorChoices.length && onO.p.dimensions.length === 2, 'a corner on the origin: it is the anchor, only width and height');
}

section('a rough rectangle: as it is, or straightened');
{
  const q = [[0, 0], [40, 0.2], [40.1, 20], [0, 20.1]];
  const { p } = define(loose(q), {}, 'rough');
  ok(!p.relations.some((r) => r.nearly), 'without Straighten no nearly-true relation is listed');
  const s = define(loose(q), { straighten: true }, 'rough, straightened');
  ok(s.p.relations.some((r) => r.nearly) && s.p.moved > 0.1 && s.p.moved < 0.5 && s.p.geometry, `Straighten lists the nearly-true ones and says how far it moves (${s.p.moved.toFixed(4)} mm)`);
  const tight = SD.plan(loose(q), { straighten: true, tol: { angle: 0.01, rel: 0, abs: 0.0001 } });
  ok(!tight.relations.some((r) => r.nearly), 'tighter tolerances: nothing is nearly true');
}

section('a slot, a grid of holes, unticked items');
{
  const sk = S.newSketch();
  S.addLine(sk, [0, 0], [30, 0]); S.addArc(sk, [30, 5], [30, 0], [30, 10]); S.addLine(sk, [30, 10], [0, 10]); S.addArc(sk, [0, 5], [0, 10], [0, 0]);
  const { p } = define(sk, {}, 'slot');
  ok(count(p.relations, 'tangent') === 4 && count(p.dimensions, 'radius') === 1 && count(p.dimensions, 'distance') === 1, 'slot: 4 tangents, one radius, one length (' + p.dimensions.map((d) => d.type) + ')');
  const grid = S.newSketch();
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) S.addCircle(grid, [10 + i * 15, 10 + j * 15], 3);
  const g = define(grid, {}, 'holes');
  ok(count(g.p.relations, 'equal') === 11 && count(g.p.dimensions, 'diameter') === 1, '12 equal holes: a chain of 11 equal relations (not 66 pairs) and one diameter');
  const first = g.p.relations.find((r) => r.type === 'equal');
  const without = SD.plan(grid, { skip: new Set([first.key]) });
  ok(without.relations.some((r) => r.key === first.key && !r.on) && without.dofAfter === 0, 'an unticked relation stays listed, unticked, and the rest still reaches fully defined');
  const dims = SD.plan(loose([[0, 0], [40, 0], [40, 20], [0, 20]]));
  const left = loose([[0, 0], [40, 0], [40, 20], [0, 20]]);
  SD.apply(left, dims, { skip: new Set([dims.dimensions[0].key]) });
  ok(solveSketch(left).dof === 1, 'an unticked dimension is not added: one degree of freedom stays');
}

section('a DXF outline: 12 lines and 4 arcs');
{
  const L = (x0, y0, x1, y1) => [[0, 'LINE'], [8, 'A'], [10, x0], [20, y0], [11, x1], [21, y1]];
  const A = (cx, cy, r, a0, a1) => [[0, 'ARC'], [8, 'A'], [10, cx], [20, cy], [40, r], [50, a0], [51, a1]];
  const notch = (y, d) => [...L(8, y, 40, y), ...L(40, y, 40, y + d), ...L(40, y + d, 60, y + d), ...L(60, y + d, 60, y), ...L(60, y, 92, y)];
  const ents = [...notch(0, 6), ...A(92, 8, 8, 270, 0), ...L(100, 8, 100, 52), ...A(92, 52, 8, 0, 90), ...notch(60, -6), ...A(8, 52, 8, 90, 180), ...L(0, 52, 0, 8), ...A(8, 8, 8, 180, 270)];
  const text = [['HEADER', [[9, '$INSUNITS'], [70, 4]]], ['ENTITIES', ents]].map(([n, g]) => [[0, 'SECTION'], [2, n], ...g, [0, 'ENDSEC']].map(([c, v]) => String(c).padStart(3) + '\n' + v).join('\n')).join('\n') + '\n  0\nEOF\n';
  const sk = X.importSketch(X.dxfModelOf(new TextEncoder().encode(text)).model, {}).sketch;
  ok(sk.entities.filter((e) => e.type === 'line').length === 12 && sk.entities.filter((e) => e.type === 'arc').length === 4, 'imported: 12 lines, 4 arcs');
  const { p, done } = define(sk, {}, 'DXF');
  ok(p.relations.length > 0 && p.dimensions.length > 0 && count(p.relations, 'tangent') === 8, `relations ${p.relations.length} (8 tangents), dimensions ${p.dimensions.length}`);
  const part = P.newPart('x');
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' } }).sketch = done;
  const back = P.readPart(JSON.parse(P.toJSON(part)));
  ok(back.features[0].sketch.constraints.length === done.constraints.length && solveSketch(back.features[0].sketch).status === 'full', 'saved and opened again: all kept, still fully defined');
}

section('over the limit');
{
  const small = loose([[10, 10], [50, 10], [50, 30], [10, 30]]);
  const l = SD.plan(small, { limit: 3 });
  ok(l.limited && !l.dimensions.length && l.relations.every((r) => ['coincident', 'horizontal', 'vertical', 'tangent'].includes(r.type)), 'over the limit: only coincident, horizontal, vertical, tangent; no dimensions');
  const big = S.newSketch();
  for (let i = 0; i < SD.LIMIT + 1; i++) S.addLine(big, [(i % 50) * 20, Math.floor(i / 50) * 20], [(i % 50) * 20 + 10, Math.floor(i / 50) * 20]);
  const t0 = Date.now(), b = SD.plan(big);
  ok(b.limited && b.straightenOff && count(b.relations, 'horizontal') === SD.LIMIT + 1, `${SD.LIMIT + 1} lines: limited, every one horizontal (planned in ${Date.now() - t0} ms)`);
}

section('MW.653: Flip curve');
{
  const F = await import(DEV + 'sketch-flip.js');
  const xy = (sk, id) => S.pointXY(sk, id);
  const same = (a, b) => near(a[0], b[0], 1e-12) && near(a[1], b[1], 1e-12);
  const sk = S.newSketch(), a = S.addArc(sk, [5, -3], [0, 0], [10, 0]);
  const arc = () => S.byId(sk, a.id), r0 = S.radiusOf(sk, arc()), sweep0 = S.arcAngles(sk, arc()).sweep;
  const mid = () => { const g = S.arcAngles(sk, arc()); return [g.c[0] + g.r * Math.cos(g.a0 + g.sweep / 2), g.c[1] + g.r * Math.sin(g.a0 + g.sweep / 2)]; };
  const m0 = mid();
  let r = F.flipCurves(sk, [a.id]);
  ok(r.flipped.length === 1 && !r.dropped.length && same(xy(sk, arc().s), [10, 0]) && same(xy(sk, arc().e), [0, 0]), 'arc: same ends, roles changed');
  ok(same(xy(sk, arc().c), [5, 3]) && near(S.radiusOf(sk, arc()), r0, 1e-12) && near(S.arcAngles(sk, arc()).sweep, sweep0, 1e-12), 'arc: centre mirrored, same radius and sweep');
  ok(same(mid(), [m0[0], -m0[1]]), 'arc: it bulges the other way');
  F.flipCurves(sk, [a.id]);
  ok(same(xy(sk, arc().c), [5, -3]) && same(mid(), m0), 'arc: twice is where it started');

  // a line tangent at an end cannot stay tangent: named and dropped, the ends stay; the coincidence at the end is kept
  const t = S.newSketch(), arc2 = S.addArc(t, [0, 5], [0, 0], [5, 5]);
  const line = S.addLine(t, arc2.s, [-8, 0]);
  S.addConstraint(t, 'tangent', [line.id, arc2.id]);
  S.addConstraint(t, 'radius', [arc2.id]);
  const ends = [xy(t, arc2.s), xy(t, arc2.e)];
  r = F.flipCurves(t, [arc2.id]);
  ok(r.dropped.length === 1 && r.dropped[0].type === 'tangent', 'tangent at an end: dropped and reported (' + r.dropped.map((c) => c.type) + ')');
  ok(t.constraints.some((c) => c.type === 'coincident') && t.constraints.some((c) => c.type === 'radius'), 'the join and the radius dimension are kept');
  const solved = solveSketch(t);
  ok(solved.ok && same(xy(t, arc2.s), ends[0]) && same(xy(t, arc2.e), ends[1]), 'solving after does not move the ends');

  // a centre shared with a circle stays; the arc gets its own
  const h = S.newSketch(), a3 = S.addArc(h, [5, -3], [0, 0], [10, 0]);
  h.entities.push({ id: 'c99', type: 'circle', c: a3.c, r: 1 });
  F.flipCurves(h, [a3.id]);
  ok(same(xy(h, S.byId(h, 'c99').c), [5, -3]) && same(xy(h, S.byId(h, a3.id).c), [5, 3]), 'a shared centre is not moved');

  const sp = S.newSketch(), s = S.addSpline(sp, [[0, 0], [3, 4], [7, 2], [10, 0]], { kind: 'control' });
  const sid = s.id, ids = () => S.byId(sp, sid).pts;
  r = F.flipCurves(sp, [sid]);
  ok(r.flipped.length === 1 && same(xy(sp, ids()[0]), [0, 0]) && same(xy(sp, ids()[1]), [3, -4]) && same(xy(sp, ids()[2]), [7, -2]) && same(xy(sp, ids()[3]), [10, 0]), 'spline: inner points mirrored, ends fixed');
  const flat = S.newSketch(), f2 = S.addSpline(flat, [[0, 0], [5, 0], [10, 0]], { kind: 'control' });
  ok(F.flipCurves(flat, [f2.id]).skipped[0]?.why === 'straight', 'a straight spline says so');
  const l2 = S.addLine(flat, [0, 9], [9, 9]);
  ok(F.flipCurves(flat, [l2.id]).skipped[0]?.why === 'kind', 'a line is not flipped');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
