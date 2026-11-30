#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-dxf-sketch.mjs — 0.12 DC.125 (session cmp-partcraft): open a DXF as a sketch (dxf-sketch.js over CadCraft's reader copied by
 * tools/dxfread/sync.mjs) and write DXF R2000 beside R12 (dxf2000-export.js). Second reader for the export: ezdxf in
 * tools/partcraft-test/venv (skipped with a note when it is missing), plus CadCraft's own reader.
 *   node tools/partcraft-test/test-dxf-sketch.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/cmp-partcraft');
fs.mkdirSync(TMP, { recursive: true });
const X = await import(DEV + 'dxf-sketch.js');
const E = await import(DEV + 'dxf2000-export.js');
const XP = await import(DEV + 'export.js');
const S = await import(DEV + 'sketch.js');
const SP = await import(DEV + 'sketch-spline.js');
const P = await import(DEV + 'part.js');
const K = await import(DEV + 'kernel.js');
const { textToBinaryDxf } = await import(DEV + 'dxfread/dxf-binary.js');
const { readDxfModel } = await import(REPO + '/public_html/assets/apps/cadcraft/dev/dxf-model.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const PY = path.join(REPO, 'tools/partcraft-test/venv/bin/python');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const enc = (s) => new TextEncoder().encode(s);

/** A DXF text from groups: sections as { HEADER: [[9,'$X'],[70,1]], ENTITIES: [[0,'LINE'],...] }. */
const dxf = (sections) => Object.entries(sections).map(([name, g]) => [[0, 'SECTION'], [2, name], ...g, [0, 'ENDSEC']].map(([c, v]) => String(c).padStart(3) + '\n' + v).join('\n')).join('\n') + '\n  0\nEOF\n';
const hdr = (units, ver = 'AC1015') => ({ HEADER: [[9, '$ACADVER'], [1, ver], ...(units === null ? [] : [[9, '$INSUNITS'], [70, units]])] });
const L = (layer, x0, y0, x1, y1) => [[0, 'LINE'], [8, layer], [10, x0], [20, y0], [11, x1], [21, y1]];
const run = (text, opts = {}) => { const { model } = X.dxfModelOf(enc(text)); return X.importSketch(model, opts); };
const loopArea = (sk) => { const pr = S.profile(sk, 256); return pr.loops ? pr.loops.map((l) => Math.abs(S.loopArea(l))) : null; };

section('lines, arcs, circles: units from the file, an override, closed loops');
{
  const rect = [...L('A', 0, 0, 10, 0), ...L('A', 10, 0, 10, 5), ...L('A', 10, 5, 0, 5), ...L('A', 0, 5, 0, 0)];
  const circ = [[0, 'CIRCLE'], [8, 'A'], [10, 20], [20, 20], [40, 3]];
  const arc = [[0, 'ARC'], [8, 'A'], [10, 30], [20, 0], [40, 5], [50, 0], [51, 90]];
  let r = run(dxf({ ...hdr(4), ENTITIES: [...rect, ...circ] }));
  ok(r.report.unit.from === 'file' && r.report.unit.mm === 1 && r.report.unit.key === 'mm', 'INSUNITS 4 = millimeters, from the file');
  ok(r.report.made.line === 4 && r.report.made.circle === 1 && r.report.ready && r.report.loops === 2, 'a rectangle and a circle: 2 closed loops, ready: ' + JSON.stringify(r.report.made) + ' loops ' + r.report.loops);
  const areas = loopArea(r.sketch).sort((a, b) => a - b);
  ok(near(areas[1], 50, 1e-9) && near(areas[0], Math.PI * 9, 0.02), 'loop areas 50 and pi*9 (' + areas.map((a) => a.toFixed(3)) + ')');
  r = run(dxf({ ...hdr(1), ENTITIES: rect }));
  ok(r.report.unit.mm === 25.4 && near(r.report.size.w, 254) && near(r.report.size.h, 127), 'INSUNITS 1 = inches: a 10 x 5 rectangle is 254 x 127 mm');
  r = run(dxf({ ...hdr(1), ENTITIES: rect }), { unit: 'cm' });
  ok(r.report.unit.from === 'override' && near(r.report.size.w, 100), 'override to centimeters: 100 mm wide (the file said inches)');
  r = run(dxf({ ...hdr(null, 'AC1009'), ENTITIES: rect }));
  ok(r.report.unit.from === 'default' && r.report.unit.mm === 1 && r.report.notes.some((n) => n.key === 'dxf.sk.no_unit'), 'an R12 file with no unit: read as millimeters, said so');
  r = run(dxf({ ...hdr(4), ENTITIES: [...L('A', 0, 0, 10, 0), ...L('A', 10, 0.004, 10, 5), ...L('A', 10, 5, 0, 5), ...L('A', 0, 5, 0, 0.003)] }), { join: 0.01 });
  ok(r.report.ready && r.report.loops === 1, 'ends 0.004 mm apart join (join 0.01 mm): the loop closes');
  r = run(dxf({ ...hdr(4), ENTITIES: [...L('A', 0, 0, 10, 0), ...L('A', 10, 0.5, 10, 5), ...L('A', 10, 5, 0, 5), ...L('A', 0, 5, 0, 0)] }), { join: 0.01 });
  ok(!r.report.ready && r.report.open.length === 2, 'a gap of 0.5 mm stays open: two loose ends listed (' + r.report.open.length + ')');
  r = run(dxf({ ...hdr(4), ENTITIES: [...rect, ...arc] }), { openToConstruction: true });
  ok(r.report.ready && r.report.moved === 1 && r.sketch.entities.some((e) => e.type === 'arc' && e.construction), 'a curve that does not close can go to construction geometry: the sketch is then ready');
  r = run(dxf({ ...hdr(4), ENTITIES: [...rect, ...L('CONSTRUCTION', -5, 2, 15, 2)] }));
  ok(r.sketch.entities.filter((e) => e.construction).length === 1, 'layer CONSTRUCTION comes in as construction geometry');
}

section('polylines with bulges');
{
  // 20 x 10 rectangle, the two right corners rounded by bulge tan(22.5 deg) arcs of radius 2
  const b = Math.tan(Math.PI / 8), r = 2;
  const lw = [[0, 'LWPOLYLINE'], [8, 'A'], [90, 6], [70, 1], [10, 0], [20, 0], [10, 18], [20, 0], [42, b], [10, 20], [20, 2], [10, 20], [20, 8], [42, b], [10, 18], [20, 10], [10, 0], [20, 10]];
  let out = run(dxf({ ...hdr(4), ENTITIES: lw }));
  ok(out.report.made.line === 4 && out.report.made.arc === 2 && out.report.ready, '6-vertex closed LWPOLYLINE: 4 lines, 2 arcs, closed: ' + JSON.stringify(out.report.made));
  const want = 200 - 2 * (r * r - Math.PI * r * r / 4);
  const got = loopArea(out.sketch)[0];
  ok(Math.abs(got - want) < 0.01, `area ${got.toFixed(4)} against ${want.toFixed(4)} (arc chord error of the 256-segment loop only)`);
  const arcs = out.sketch.entities.filter((e) => e.type === 'arc');
  ok(arcs.every((a) => near(S.radiusOf(out.sketch, a), 2, 1e-9)), 'both arcs have radius 2');
  // a negative bulge on a mirrored extrusion keeps the shape
  const lwNeg = [[0, 'LWPOLYLINE'], [8, 'A'], [90, 2], [70, 1], [10, 0], [20, 0], [42, 1], [10, 10], [20, 0], [42, 1]];   // two half circles = a circle of diameter 10
  out = run(dxf({ ...hdr(4), ENTITIES: lwNeg }));
  ok(out.report.made.arc === 2 && out.report.ready && near(loopArea(out.sketch)[0], Math.PI * 25, 0.05), 'two bulge-1 half circles make a diameter 10 loop');
  const pl = [[0, 'POLYLINE'], [8, 'A'], [66, 1], [70, 1], [0, 'VERTEX'], [8, 'A'], [10, 0], [20, 0], [0, 'VERTEX'], [8, 'A'], [10, 10], [20, 0], [0, 'VERTEX'], [8, 'A'], [10, 10], [20, 10], [0, 'SEQEND']];
  out = run(dxf({ ...hdr(4, 'AC1009'), ENTITIES: pl }));
  ok(out.report.made.line === 3 && out.report.ready, 'an R12 2D POLYLINE with VERTEX records, closed: 3 lines, ready');
}

section('ellipses and splines');
{
  const ell = (ratio, t0 = 0, t1 = 2 * Math.PI) => [[0, 'ELLIPSE'], [8, 'A'], [10, 0], [20, 0], [30, 0], [11, 10], [21, 0], [31, 0], [210, 0], [220, 0], [230, 1], [40, ratio], [41, t0], [42, t1]];
  let r = run(dxf({ ...hdr(4), ENTITIES: ell(0.5) }));
  const nt = r.report.notes.find((n) => n.key === 'dxf.sk.ellipse_spline');
  ok(r.report.made.spline === 1 && nt && nt.vars.dev < 1e-3 && r.report.loops === 1, `a whole ellipse: one closed fit spline, deviation ${nt && nt.vars.dev.toExponential(1)} mm (stated), a loop`);
  const curve = S.splineCurve(r.sketch, r.sketch.entities.find((e) => e.type === 'spline'));
  const [lo, hi] = SP.domain(curve);
  let worst = 0;
  for (let i = 0; i < 2000; i++) { const q = SP.pointAt(curve, lo + (hi - lo) * i / 2000); worst = Math.max(worst, Math.abs(Math.hypot(q[0] / 10, q[1] / 5) - 1) * 5); }
  ok(worst < 1e-3, 'checked again from the spline itself: worst deviation ' + worst.toExponential(2) + ' mm');
  r = run(dxf({ ...hdr(4), ENTITIES: ell(0.5, 0, Math.PI / 2) }));
  const sp = r.sketch.entities.find((e) => e.type === 'spline');
  ok(r.report.made.spline === 1 && sp && !sp.closed, 'a quarter ellipse: one open spline');
  const p0 = S.pointXY(r.sketch, sp.pts[0]), p1 = S.pointXY(r.sketch, sp.pts.at(-1));
  ok(near(p0[0], 10, 1e-9) && near(p0[1], 0, 1e-9) && near(p1[0], 0, 1e-9) && near(p1[1], 5, 1e-9), 'its ends are the ellipse\'s ends (10, 0) and (0, 5)');
  r = run(dxf({ ...hdr(4), ENTITIES: ell(1) }));
  ok(r.report.made.circle === 1 && r.report.made.spline === 0, 'an ellipse of ratio 1 is a circle');
  // a cubic, non-rational, clamped spline = a control spline with the same poles and knots: the curve is exactly the same
  const poles = [[0, 0], [1, 3], [3, 3], [5, 0], [7, -2], [9, 0]];
  const U = [0, 0, 0, 0, 1, 1.5, 3, 3, 3, 3];
  const spl = (deg, knots, pts, extra = []) => [[0, 'SPLINE'], [8, 'A'], [70, 8], [71, deg], [72, knots.length], [73, pts.length], [74, 0], ...knots.map((k) => [40, k]), ...extra, ...pts.flatMap(([x, y]) => [[10, x], [20, y], [30, 0]])];
  r = run(dxf({ ...hdr(4), ENTITIES: spl(3, U, poles) }));
  const cs = r.sketch.entities.find((e) => e.type === 'spline');
  ok(cs && cs.kind === 'control' && cs.knots && cs.knots.join() === U.join() && cs.pts.length === 6 && !r.report.notes.length, 'cubic clamped, non-uniform knots: a control spline with the file\'s knots, no approximation note');
  const c2 = S.splineCurve(r.sketch, cs), ref = SP.controlCurve(poles, { knots: U });
  let d = 0;
  for (let i = 0; i <= 300; i++) { const u = 3 * i / 300, a = SP.pointAt(c2, u), b = SP.pointAt(ref, u); d = Math.max(d, Math.hypot(a[0] - b[0], a[1] - b[1])); }
  ok(d < 1e-12, 'same curve as the DXF spline (max difference ' + d.toExponential(1) + ')');
  r = run(dxf({ ...hdr(4), ENTITIES: spl(3, [0, 0, 0, 0, 1, 1, 1, 1], poles.slice(0, 4)) }));
  ok(r.sketch.entities.find((e) => e.type === 'spline').knots === undefined, 'uniform clamped knots: stored without a knot vector (PartCraft\'s own form)');
  // rational: a quarter circle as a NURBS (degree 2, weights 1, sqrt(.5), 1): a fit spline within a stated deviation
  const w = Math.SQRT1_2;
  r = run(dxf({ ...hdr(4), ENTITIES: [[0, 'SPLINE'], [8, 'A'], [70, 12], [71, 2], [72, 6], [73, 3], [74, 0], ...[0, 0, 0, 1, 1, 1].map((k) => [40, k]), ...[1, w, 1].map((x) => [41, x]), [10, 10], [20, 0], [30, 0], [10, 10], [20, 10], [30, 0], [10, 0], [20, 10], [30, 0]] }));
  const nf = r.report.notes.find((n) => n.key === 'dxf.sk.spline_fit');
  ok(r.report.made.spline === 1 && nf && nf.vars.dev < 5e-3, 'a rational quarter circle: fit spline, deviation ' + (nf && nf.vars.dev.toExponential(1)) + ' mm stated');
  const sp3 = r.sketch.entities.find((e) => e.type === 'spline'), c3 = S.splineCurve(r.sketch, sp3), [a3, b3] = SP.domain(c3);
  let worst3 = 0;
  for (let i = 0; i <= 500; i++) { const q = SP.pointAt(c3, a3 + (b3 - a3) * i / 500); worst3 = Math.max(worst3, Math.abs(Math.hypot(q[0], q[1] - 0) - 10)); }
  // the circle of the NURBS is centred at (0, 0) with radius 10
  ok(worst3 < 5e-3, 'measured against the true circle: ' + worst3.toExponential(1) + ' mm');
  r = run(dxf({ ...hdr(4), ENTITIES: [[0, 'SPLINE'], [8, 'A'], [70, 1], [71, 3], [74, 4], [11, 0], [21, 0], [31, 0], [11, 5], [21, 4], [31, 0], [11, 10], [21, 0], [31, 0], [11, 15], [21, 4], [31, 0]] }));
  ok(r.report.made.spline === 1 && r.sketch.entities.find((e) => e.type === 'spline').kind === 'fit', 'a spline given by fit points only: a fit spline through them');
}

section('blocks, extrusion, layers, skipped kinds');
{
  const blk = { BLOCKS: [[0, 'BLOCK'], [8, '0'], [2, 'B1'], [70, 0], [10, 0], [20, 0], [30, 0], [3, 'B1'], ...L('0', 0, 0, 2, 0), ...L('0', 2, 0, 2, 1), [0, 'ENDBLK'], [8, '0']] };
  const ins = (x, y, sx, sy, rot) => [[0, 'INSERT'], [8, 'A'], [2, 'B1'], [10, x], [20, y], [30, 0], [41, sx], [42, sy], [43, 1], [50, rot]];
  let r = run(dxf({ ...hdr(4), ...blk, ENTITIES: [...ins(10, 10, 1, 1, 0), ...ins(20, 0, 2, 2, 90), ...ins(0, 0, -1, 1, 0)] }));
  ok(r.report.made.line === 6, 'three copies of a two-line block: 6 lines');
  const ls = r.sketch.entities.filter((e) => e.type === 'line').map((e) => [S.pointXY(r.sketch, e.p1), S.pointXY(r.sketch, e.p2)]);
  const has = (a, b) => ls.some(([p, q]) => (near(p[0], a[0], 1e-9) && near(p[1], a[1], 1e-9) && near(q[0], b[0], 1e-9) && near(q[1], b[1], 1e-9)) || (near(q[0], a[0], 1e-9) && near(q[1], a[1], 1e-9) && near(p[0], b[0], 1e-9) && near(p[1], b[1], 1e-9)));
  ok(has([10, 10], [12, 10]) && has([12, 10], [12, 11]), 'copy 1 moved by (10, 10)');
  ok(has([20, 0], [20, 4]) && has([20, 4], [18, 4]), 'copy 2 scaled 2 and turned 90 degrees about its insert point');
  ok(has([0, 0], [-2, 0]) && has([-2, 0], [-2, 1]), 'copy 3 mirrored in x');
  r = run(dxf({ ...hdr(4), ...blk, ENTITIES: [...ins(0, 0, 2, 1, 0), [0, 'CIRCLE'], [8, 'A'], [10, 0], [20, 0], [40, 1]] }));
  ok(r.report.made.line === 2 && r.report.made.circle === 1, 'uneven scale keeps the block\'s lines');
  // an arc with extrusion -Z runs the other way round: its centre is mirrored in x
  r = run(dxf({ ...hdr(4), ENTITIES: [[0, 'ARC'], [8, 'A'], [10, 5], [20, 0], [30, 0], [40, 2], [50, 0], [51, 90], [210, 0], [220, 0], [230, -1]] }));
  const a = r.sketch.entities.find((e) => e.type === 'arc');
  const ar = S.arcAngles(r.sketch, a);
  ok(near(ar.c[0], -5, 1e-9) && near(ar.r, 2, 1e-9) && near(Math.abs(ar.sweep), Math.PI / 2, 1e-9), 'extrusion -Z: the centre goes to (-5, 0), a quarter turn of radius 2');
  const mid = [ar.c[0] + ar.r * Math.cos(ar.a0 + ar.sweep / 2), ar.c[1] + ar.r * Math.sin(ar.a0 + ar.sweep / 2)];
  ok(mid[0] < -5 && mid[1] > 0, 'and it bulges to the upper left (mirrored from the upper right)');
  r = run(dxf({ ...hdr(4), ENTITIES: [[0, 'ARC'], [8, 'A'], [10, 0], [20, 0], [30, 0], [40, 2], [50, 0], [51, 90], [210, 1], [220, 0], [230, 0]] }));
  ok(r.report.skipped.ARC === 1, 'an arc in a plane that is not parallel to the sketch: skipped and counted');
  r = run(dxf({ ...hdr(4), ENTITIES: [...L('A', 0, 0, 5, 0), [0, 'TEXT'], [8, 'A'], [10, 0], [20, 0], [40, 2], [1, 'hi'], [0, 'HATCH'], [8, 'A'], [2, 'SOLID']] }));
  ok(r.report.skipped.TEXT === 1 && r.report.skipped.HATCH === 1 && r.report.made.line === 1, 'text and hatch are not sketch geometry: skipped and counted by type');
  const lay = { TABLES: [[0, 'TABLE'], [2, 'LAYER'], [70, 2], [0, 'LAYER'], [2, 'A'], [70, 0], [62, 7], [6, 'CONTINUOUS'], [0, 'LAYER'], [2, 'Off'], [70, 1], [62, -3], [6, 'CONTINUOUS'], [0, 'ENDTAB']] };
  const ents = [...L('A', 0, 0, 5, 0), ...L('Off', 0, 1, 5, 1)];
  r = run(dxf({ ...hdr(4), ...lay, ENTITIES: ents }));
  ok(r.report.made.line === 1 && r.report.notes.some((n) => n.key === 'dxf.sk.hidden_layers'), 'a frozen layer is left out and said so');
  r = run(dxf({ ...hdr(4), ...lay, ENTITIES: ents }), { layers: ['A', 'Off'] });
  ok(r.report.made.line === 2, 'named in the layer list: it comes in');
  r = run(dxf({ ...hdr(4), ...lay, ENTITIES: ents }), { layers: ['Off'] });
  ok(r.report.made.line === 1, 'a layer list limits the import to those layers');
  const d = X.describeDxf(X.dxfModelOf(enc(dxf({ ...hdr(4), ...lay, ENTITIES: ents }))).model);
  ok(d.layers.length === 2 && d.layers.find((l) => l.name === 'Off').hidden && d.counts.LINE === 2, 'describeDxf lists layers with their counts and which are hidden');
}

section('binary DXF, code pages, files that are not DXF');
{
  const text = dxf({ ...hdr(4), ENTITIES: [...L('A', 0, 0, 10, 0), ...L('A', 10, 0, 10, 5), ...L('A', 10, 5, 0, 0)] });
  const bin = textToBinaryDxf(text);
  const { model, binary } = X.dxfModelOf(bin);
  const r = X.importSketch(model);
  ok(binary && r.report.made.line === 3 && r.report.ready, 'a binary DXF opens the same: 3 lines, a triangle loop');
  let code = '';
  try { X.dxfModelOf(enc('hello, not a drawing')); } catch (e) { code = e.code; }
  ok(code === 'dxf.sk.not_dxf', 'a file that is not DXF says so (' + code + ')');
  try { X.dxfModelOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47])); } catch (e) { code = e.code; }
  ok(code === 'dxf.sk.not_dxf', 'a PNG says so too');
}

section('PartCraft\'s own R12 export opens again; the sketch extrudes');
{
  // a sketch with every kind of thing, written as R12 by export.js, read back
  const sk = S.newSketch();
  S.addRect(sk, [0, 0], [40, 20]);
  S.addCircle(sk, [10, 10], 3);
  S.addLine(sk, [0, -5], [40, -5], { construction: true });
  const out = XP.dxfSketch(sk);
  const r = run(out.text);
  ok(r.report.made.line === 5 && r.report.made.circle === 1 && r.report.ready && r.report.loops === 2, 'R12 round trip: ' + JSON.stringify(r.report.made) + ' loops ' + r.report.loops);
  ok(r.sketch.entities.filter((e) => e.construction).length === 1, 'the construction line stays construction');
  // an extrusion of the imported sketch: area 40 x 20 - pi 9, depth 5
  const part = P.newPart('dxf');
  const sf = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: r.sketch });
  P.addFeature(part, 'extrude', { sketch: sf.id, depth: 5, op: 'add', end: 'blind' });
  const b = K.regenerate(part, M);
  const loops = S.profile(r.sketch, 64).loops;
  const area = loops.map((l) => Math.abs(S.loopArea(l))).sort((x, y) => y - x);
  ok(b.mesh && b.stats && Math.abs(b.stats.volume - (area[0] - area[1]) * 5) < 1e-6 * (area[0] * 5), 'extruded: volume ' + (b.stats && b.stats.volume.toFixed(3)) + ' = (outer loop - hole) x 5 of the 64-segment loops');
  ok(Math.abs(area[0] - 800) < 1e-9, 'outer loop area 800');
}

section('DXF R2000: written, read by a second reader');
{
  const sk = S.newSketch();
  S.addRect(sk, [0, 0], [40, 20]);
  S.addCircle(sk, [10, 10], 3);
  const a0 = S.addArc(sk, [50, 0], [55, 0], [50, 5]);
  S.addPoint(sk, 5, 5);
  S.addLine(sk, [0, -5], [40, -5], { construction: true });
  S.addSpline(sk, [[60, 0], [65, 5], [70, 0], [75, 6]], { kind: 'fit' });
  S.addSpline(sk, [[60, 20], [63, 28], [70, 28], [72, 20], [78, 15]], { kind: 'control' });
  S.addSpline(sk, [[90, 0], [100, 4], [110, 0], [100, -4]], { kind: 'fit', closed: true });
  const s2000 = E.dxf2000Sketch(sk);
  ok(/AC1015/.test(s2000.text) && s2000.counts.line === 5 && s2000.counts.circle === 1 && s2000.counts.arc === 1 && s2000.counts.spline === 3 && s2000.counts.point === 1, 'sketch counts: ' + JSON.stringify(s2000.counts));
  const sq = [[0, 0], [40, 0], [40, 20], [0, 20]];
  const l2000 = E.dxf2000Loops([sq, [[5, 5], [10, 5], [10, 10], [5, 10]], []].slice(0, 2), [null, null]);
  const lc = E.dxf2000Loops([sq, []], [null, { c: [10, 10], r: 3 }]);
  ok(l2000.counts.polyline === 2 && lc.counts.circle === 1 && lc.counts.polyline === 1, 'loops counts: ' + JSON.stringify(l2000.counts) + ' ' + JSON.stringify(lc.counts));
  const flat = { kind: 'bent', segs: [{ type: 'line', a: [0, 0], b: [100, 0] }, { type: 'line', a: [100, 0], b: [100, 50] }, { type: 'arc', c: [90, 50], r: 10, a0: 0, a1: 90 }, { type: 'line', a: [90, 60], b: [0, 60] }, { type: 'line', a: [0, 60], b: [0, 0] }, { type: 'circle', c: [30, 30], r: 4 }, { type: 'poly', pts: [[10, 10], [20, 12], [25, 20]] }],
    bends: [{ a: [50, 0], b: [50, 60], up: true, angle: 90, r: 2 }], box: { x0: 0, y0: 0, x1: 100, y1: 60 } };
  const f2000 = E.dxf2000Flat(flat, (b) => `${b.up ? 'UP' : 'DOWN'} ${b.angle}° R${b.r}`);
  ok(f2000.counts.line === 4 && f2000.counts.arc === 1 && f2000.counts.circle === 1 && f2000.counts.polyline === 1 && f2000.counts.bend === 1 && f2000.counts.text === 1, 'flat counts: ' + JSON.stringify(f2000.counts));
  const files = { sketch: s2000.text, loops: l2000.text, loopsc: lc.text, flat: f2000.text };
  for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(TMP, 'r2000-' + k + '.dxf'), v);
  ok(!/[^\x00-\x7f]/.test(f2000.text) && /\\U\+00B0/.test(f2000.text), 'non-ASCII text is written as \\U+XXXX');
  // handles: unique, and $HANDSEED above every one
  for (const [k, v] of Object.entries(files)) {
    const g = v.split('\r\n'); const hs = [];
    const seedAt = g.findIndex((x) => x.trim() === '$HANDSEED');
    for (let i = 0; i + 1 < g.length; i += 2) if ((g[i].trim() === '5' || g[i].trim() === '105') && i !== seedAt + 1) hs.push(g[i + 1]);
    const seed = parseInt(g[seedAt + 2], 16);
    ok(new Set(hs).size === hs.length && hs.every((h) => parseInt(h, 16) < seed), k + ': ' + hs.length + ' handles, all unique and below $HANDSEED');
  }
  // CadCraft's own reader
  const m = readDxfModel(s2000.text);
  const ents = m.blocks.find((b) => /model_space/i.test(b.name)).entities;
  const byType = (t) => ents.filter((e) => e.type === t).length;
  ok(m.header.ACADVER === 'AC1015' && m.header.INSUNITS === 4 && byType('LINE') === 5 && byType('ARC') === 1 && byType('CIRCLE') === 1 && byType('SPLINE') === 3 && byType('POINT') === 1, 'CadCraft\'s reader: AC1015, millimeters, 5 lines, arc, circle, 3 splines, point');
  // our own reader again: the round trip of the geometry
  const back = X.importSketch(X.dxfModelOf(enc(s2000.text)).model);
  ok(back.report.made.line === 5 && back.report.made.circle === 1 && back.report.made.arc === 1 && back.report.made.spline === 3 && back.report.made.point === 1, 'opened again by dxf-sketch: ' + JSON.stringify(back.report.made));
  const circ = back.sketch.entities.find((e) => e.type === 'circle');
  ok(near(circ.r, 3, 1e-12) && near(S.pointXY(back.sketch, circ.c)[0], 10, 1e-12), 'the circle comes back exactly (r 3 at 10, 10)');
  const ctl = back.sketch.entities.filter((e) => e.type === 'spline');
  ok(ctl.length === 3, 'splines come back as splines');
  // the open fit spline: same curve within the stated deviation
  const orig = S.splineCurve(sk, sk.entities.find((e) => e.type === 'spline' && e.kind === 'fit' && !e.closed));
  const pick = ctl.find((e) => { const p = S.pointXY(back.sketch, e.pts[0]); return near(p[0], 60, 1e-6) && near(p[1], 0, 1e-6); });
  const bc = S.splineCurve(back.sketch, pick);
  let worst = 0; const [lo, hi] = SP.domain(orig), [lo2, hi2] = SP.domain(bc);
  const poly = []; for (let i = 0; i <= 800; i++) poly.push(SP.pointAt(bc, lo2 + (hi2 - lo2) * i / 800));
  for (let i = 0; i <= 200; i++) { const q = SP.pointAt(orig, lo + (hi - lo) * i / 200); let best = 1e9; for (let j = 1; j < poly.length; j++) { const a = poly[j - 1], b = poly[j], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / l2)); best = Math.min(best, Math.hypot(q[0] - a[0] - t * vx, q[1] - a[1] - t * vy)); } worst = Math.max(worst, best); }
  ok(worst < 0.01, 'a fit spline written as a B-spline and read back: curve within ' + worst.toExponential(1) + ' mm');
  // second reader
  if (!fs.existsSync(PY)) console.log('  skip ezdxf not installed (tools/partcraft-test/venv)');
  else {
    const out = JSON.parse(execFileSync(PY, ['-c', `
import sys, json, ezdxf
from ezdxf import recover
res = {}
for k in ['sketch', 'loops', 'loopsc', 'flat']:
    doc = ezdxf.readfile(sys.argv[1] + '/r2000-' + k + '.dxf')
    aud = doc.audit()
    cnt = {}
    for e in doc.modelspace(): cnt[e.dxftype()] = cnt.get(e.dxftype(), 0) + 1
    res[k] = {'ver': doc.dxfversion, 'errors': len(aud.errors), 'fixes': len(aud.fixes), 'counts': cnt, 'units': doc.header.get('$INSUNITS'), 'layers': sorted(l.dxf.name for l in doc.layers), 'layouts': sorted(doc.layouts.names())}
d = ezdxf.readfile(sys.argv[1] + '/r2000-sketch.dxf')
sp = [e for e in d.modelspace() if e.dxftype() == 'SPLINE']
res['spline'] = [[s.dxf.degree, len(s.knots), len(s.control_points), len(s.construction_tool().control_points)] for s in sp]
pts = [list(e.dxf.location) for e in d.modelspace() if e.dxftype() == 'POINT']
res['point'] = pts
f = ezdxf.readfile(sys.argv[1] + '/r2000-flat.dxf')
res['flat_text'] = [e.dxf.text for e in f.modelspace() if e.dxftype() == 'TEXT']
res['flat_lt'] = [l.dxf.name for l in f.linetypes]
res['bend_layer'] = [e.dxf.layer for e in f.modelspace() if e.dxftype() == 'LINE' and e.dxf.layer == 'BEND']
print(json.dumps(res))
`, TMP], { encoding: 'utf8' }));
    for (const k of ['sketch', 'loops', 'loopsc', 'flat']) ok(out[k].ver === 'AC1015' && out[k].errors === 0, `ezdxf reads ${k}: AC1015, audit errors ${out[k].errors}` + (out[k].errors ? '' : ''));
    ok(out.sketch.counts.LINE === 5 && out.sketch.counts.CIRCLE === 1 && out.sketch.counts.ARC === 1 && out.sketch.counts.SPLINE === 3 && out.sketch.counts.POINT === 1, 'ezdxf counts of the sketch: ' + JSON.stringify(out.sketch.counts));
    ok(out.sketch.units === 4 && out.sketch.layers.includes('CONSTRUCTION') && out.sketch.layers.includes('PROFILE') && out.sketch.layouts.includes('Model'), 'ezdxf: units 4, layers PROFILE/CONSTRUCTION, layouts ' + out.sketch.layouts);
    ok(out.spline.every(([deg, nk, nc]) => deg === 3 && nk === nc + 4), 'ezdxf: every spline is cubic with knots = poles + 4: ' + JSON.stringify(out.spline));
    ok(out.loops.counts.LWPOLYLINE === 2 && out.loopsc.counts.CIRCLE === 1 && out.loopsc.counts.LWPOLYLINE === 1, 'ezdxf counts of the loops: ' + JSON.stringify(out.loops.counts) + ' ' + JSON.stringify(out.loopsc.counts));
    ok(out.flat.counts.LINE === 5 && out.flat.counts.ARC === 1 && out.flat.counts.CIRCLE === 1 && out.flat.counts.LWPOLYLINE === 1 && out.flat.counts.TEXT === 1 && out.bend_layer.length === 1 && out.flat_lt.includes('DASHED'), 'ezdxf counts of the flat pattern: ' + JSON.stringify(out.flat.counts) + ' bend layer ' + out.bend_layer.length);
    ok(out.flat_text[0].includes('UP 90') , 'ezdxf text of the bend note: ' + out.flat_text[0]);
  }
  // R12 is still what it was
  ok(/AC1009/.test(XP.dxfSketch(sk).text) && /AC1009/.test(XP.dxfLoops([sq]).text) && /AC1009/.test(XP.dxfFlat(flat).text), 'R12 export is unchanged: still AC1009 for the sketch, the loops and the flat pattern');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
