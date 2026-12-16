#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node
/**
 * test-sweep-outline.mjs — 0.15 ORS4.24: the outline a body sweeps about an axis (sketch-section.js sweptOutlineMesh, sketch-tools.js addSwept).
 *   a cylinder turned about its own axis (a rectangle), a box clear of the axis (a band off it, on the side the body is), a stepped shaft (the steps),
 *   two bodies apart along the axis (two outlines), the curves following the part when it changes, the file reader keeping the axis, bad axes refused.
 *   node tools/partcraft-test/test-sweep-outline.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) pass++; else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const section = (s) => console.log('\n== ' + s);
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js'), SEC = await import(DEV + 'sketch-section.js'), TL = await import(DEV + 'sketch-tools.js');

const frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
/** A closed cylinder about the y axis from y0 to y1, radius r, centered on x = cx. */
function cylinder(r, y0, y1, cx = 0, N = 120) {
  const pos = [], idx = [];
  for (const y of [y0, y1]) for (let i = 0; i < N; i++) { const a = 2 * Math.PI * i / N; pos.push(cx + r * Math.cos(a), y, r * Math.sin(a)); }
  pos.push(cx, y0, 0, cx, y1, 0);
  const c0 = 2 * N, c1 = 2 * N + 1;
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; idx.push(i, N + i, N + j, i, N + j, j, c0, j, i, c1, N + i, N + j); }
  return { positions: Float64Array.from(pos), indices: Uint32Array.from(idx) };
}
function box(x0, x1, y0, y1, z0, z1) {
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [1, 2, 6], [1, 6, 5], [0, 4, 7], [0, 7, 3]];
  return { positions: Float64Array.from(v.flat()), indices: Uint32Array.from(f.flat()) };
}
const join = (a, b) => ({ positions: Float64Array.from([...a.positions, ...b.positions]), indices: Uint32Array.from([...a.indices, ...[...b.indices].map((i) => i + a.positions.length / 3)]) });
const area = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p[0] * q[1] - q[0] * p[1]; } return Math.abs(s) / 2; };
const axisY = [0, 0, 0, 1];   // the sketch's y axis

section('A cylinder turned about its own axis');
{
  const r = SEC.sweptOutlineMesh(cylinder(10, 0, 30), frame, axisY);
  ok(r.chains.length === 1 && r.chains[0].closed, 'one closed outline');
  const a = area(r.chains[0].pts);
  ok(Math.abs(a - 300) < 300 * 0.01, 'its area is the half profile, 10 x 30 = 300: ' + a.toFixed(2));
  const xs = r.chains[0].pts.map((p) => p[0]), ys = r.chains[0].pts.map((p) => p[1]);
  ok(Math.abs(Math.min(...ys)) < 1e-6 && Math.abs(Math.max(...ys) - 30) < 1e-6, 'the length along the axis is 30');
  ok(Math.abs(Math.max(...xs.map(Math.abs)) - 10) < 0.01 && xs.every((x) => x <= 1e-9) === (r.side === 1) , 'the radius is 10 (the polygon vertices are on the radius to 0.01)', Math.max(...xs.map(Math.abs)));
  ok(r.res > 0 && r.res <= 30 / 100, 'the step along the axis is said (a step edge is out by at most this): ' + r.res.toFixed(3));
  const shapes = SEC.fitChains(r.chains);
  ok(shapes.length === 4 && shapes.every((g) => g.kind === 'line'), 'fitted: four lines, a rectangle', shapes.map((g) => g.kind));
}

section('A box clear of the axis');
{
  const r = SEC.sweptOutlineMesh(box(5, 15, 0, 20, -3, 3), frame, axisY);
  const pts = r.chains[0].pts, xs = pts.map((p) => p[0]);
  ok(r.chains.length === 1 && r.side === -1, 'one outline, drawn on the side of the axis the body is (+x)', r.side);
  ok(Math.abs(Math.min(...xs) - 5) < 0.01 && Math.abs(Math.max(...xs) - Math.hypot(15, 3)) < 0.01, 'the band runs from 5 to the far corner, ' + Math.hypot(15, 3).toFixed(3) + ': ' + Math.min(...xs).toFixed(3) + ' to ' + Math.max(...xs).toFixed(3));
  ok(Math.abs(area(pts) - 20 * (Math.hypot(15, 3) - 5)) < 20 * 10 * 0.01, 'its area is 20 x (r max - r min)', area(pts));
  const mirror = SEC.sweptOutlineMesh(box(-15, -5, 0, 20, -3, 3), frame, axisY);
  ok(mirror.side === 1 && Math.max(...mirror.chains[0].pts.map((p) => p[0])) < -4.99, 'a body on the other side is drawn on that side');
}

section('A stepped shaft, two bodies apart');
{
  const shaft = join(cylinder(10, 0, 10), cylinder(5, 10, 30));
  const r = SEC.sweptOutlineMesh(shaft, frame, axisY);
  ok(r.chains.length === 1, 'the shaft is one outline');
  ok(Math.abs(area(r.chains[0].pts) - 200) < 200 * 0.02, 'area 10 x 10 + 5 x 20 = 200: ' + area(r.chains[0].pts).toFixed(2));
  const shapes = SEC.fitChains(r.chains);
  ok(shapes.length === 6 && shapes.every((g) => g.kind === 'line'), 'fitted: six lines (the steps)', shapes.map((g) => g.kind));
  const two = SEC.sweptOutlineMesh(join(cylinder(10, 0, 10), cylinder(5, 20, 30)), frame, axisY);
  ok(two.chains.length === 2, 'two bodies apart along the axis: two outlines', two.chains.length);
  ok(SEC.sweptOutlineMesh(cylinder(10, 0, 30), frame, [0, 0, 0, 0]).chains.length === 0, 'an axis with no direction: nothing');
}

section('Along a sloping axis');
{
  // a cylinder along the 45 degree line through the origin, radius 4, length 20 from the start
  const d = [Math.SQRT1_2, Math.SQRT1_2, 0], N = 96, pos = [], idx = [];
  const u = [-Math.SQRT1_2, Math.SQRT1_2, 0], w = [0, 0, 1];
  for (const s of [0, 20]) for (let i = 0; i < N; i++) { const a = 2 * Math.PI * i / N; pos.push(...[0, 1, 2].map((k) => d[k] * s + 4 * (Math.cos(a) * u[k] + Math.sin(a) * w[k]))); }
  pos.push(0, 0, 0, d[0] * 20, d[1] * 20, 0);
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; idx.push(i, N + i, N + j, i, N + j, j, 2 * N, j, i, 2 * N + 1, N + i, N + j); }
  const r = SEC.sweptOutlineMesh({ positions: Float64Array.from(pos), indices: Uint32Array.from(idx) }, frame, [0, 0, 1, 1]);
  ok(Math.abs(area(r.chains[0].pts) - 80) < 80 * 0.015, 'area 4 x 20 = 80 along a sloping axis: ' + area(r.chains[0].pts).toFixed(2));
}

section('In a sketch: the curves, following the part, the file');
{
  const sk = S.newSketch();
  const l = S.addLine(sk, [0, -5], [0, 40]);
  const ax = l.id;
  const made = TL.addSwept(sk, frame, cylinder(10, 0, 30), ax);
  ok(made.kind === 'sweep' && made.count === 4 && made.side !== undefined, 'addSwept makes four curves', made);
  const lines = sk.entities.filter((e) => e.cut?.kind === 'sweep');
  ok(lines.length === 4 && lines.every((e) => Array.isArray(e.cut.axis) && e.cut.axis.join() === '0,-5,0,45'), 'each curve keeps its group and the axis', lines[0]?.cut);
  ok(made.err > 0 && made.err < 0.2, 'the error says how far a step may be out: ' + made.err);
  // the part changes: a wider cylinder
  const f = SEC.followGroups(sk, frame, cylinder(12, 0, 30));
  const xs = lines.flatMap((e) => [S.pointXY(sk, e.p1)[0], S.pointXY(sk, e.p2)[0]]);
  ok(f.moved >= 1 && f.lost.length === 0 && Math.max(...xs.map(Math.abs)) > 11.9, 'the curves follow the part to radius 12', { f, max: Math.max(...xs.map(Math.abs)) });
  const g = SEC.followGroups(sk, frame, null);
  ok(g.moved === 0, 'with no mesh nothing moves');
  // the file reader keeps the axis and an older curve without one
  const rr = S.readReach({ cut: { g: 'g1', kind: 'sweep', i: 0, axis: [0, -5, 0, 45] } });
  ok(rr.cut && rr.cut.kind === 'sweep' && rr.cut.axis.join() === '0,-5,0,45', 'the file reader keeps kind sweep and its axis');
  ok(!S.readReach({ cut: { g: 'g1', kind: 'sweep', i: 0 } }).cut, 'a sweep with no axis is read as a plain curve');
  ok(!S.readReach({ cut: { g: 'g1', kind: 'sweep', i: 0, axis: [0, 0, 0, 0] } }).cut && !S.readReach({ cut: { g: 'g1', kind: 'sweep', i: 0, axis: [0, 0, 'x', 1] } }).cut, 'a zero or non-numeric axis is refused');
  const round = S.readSketch(JSON.parse(JSON.stringify(sk)));
  ok(round.entities.filter((e) => e.cut?.kind === 'sweep').length === 4, 'a whole sketch survives the file reader with its swept outline');
  // errors
  const sk2 = S.newSketch(); const p = S.addPoint(sk2, 1, 1);
  let m1 = null; try { TL.addSwept(sk2, frame, cylinder(10, 0, 30), p); } catch (e) { m1 = e.message; }
  ok(m1 && /select one straight line/.test(m1), 'a point is not an axis: ' + m1);
  let m2 = null; try { TL.addSwept(sk, frame, { positions: new Float64Array(0), indices: new Uint32Array(0) }, ax); } catch (e) { m2 = e.message; }
  ok(m2 && /no outline|nothing|There is no outline/.test(m2), 'no body: said in words: ' + m2);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
