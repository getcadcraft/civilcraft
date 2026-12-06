#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wood-joint.mjs — known answers for Wood joint (0.13 MW.106; wood-joint.js). Lengths in metres.
 *   node tools/modelcraft-test/wood-joint.mjs      on its own
 *   run({ok, close, section, APP})                  from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** A box as outward triangles; rotated by `rot` about Z and moved by `at`. lo/hi in its own frame. */
export function boxTris(lo, hi, { rot = 0, at = [0, 0, 0] } = {}) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const P = (x, y, z) => [x * c - y * s + at[0], x * s + y * c + at[1], z + at[2]];
  const [x0, y0, z0] = lo, [x1, y1, z1] = hi;
  const q = (a, b, cc, d) => [[a, b, cc], [a, cc, d]];
  const v = [P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)];
  return [...q(v[0], v[3], v[2], v[1]), ...q(v[4], v[5], v[6], v[7]), ...q(v[0], v[1], v[5], v[4]), ...q(v[2], v[3], v[7], v[6]), ...q(v[1], v[2], v[6], v[5]), ...q(v[3], v[0], v[4], v[7])];
}

export async function run({ ok, close, section, APP }) {
  const W = await import(pathToFileURL(path.join(APP, 'wood-joint.js')));
  const S = await import(pathToFileURL(path.join(APP, 'solids.js')));
  const M = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  section('Wood joint (0.13 MW.106)');
  const key = (p) => p.map((x) => Math.round(x * 1e6)).join(',');
  const closed = (tris) => {
    const e = new Map();
    for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) return false; }
    return true;
  };
  const vol = (tris) => { let v = 0; for (const [a, b, c] of tris) v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; return v; };
  const V = (tris) => vol(tris);
  const tol = 1e-9;
  // a rail 40 x 90 (section) 300 long along +x, its end at x = 0; a leg 90 x 90 x 700 whose side is the plane x = 0 (leg from x 0 to 0.09)
  const rail = (ext = {}) => boxTris([-0.3, -0.02, 0.1], [0, 0.02, 0.19], ext);
  const leg = (ext = {}) => boxTris([0, -0.045, 0], [0.09, 0.045, 0.7], ext);
  const RV = 0.3 * 0.04 * 0.09, LV = 0.09 * 0.09 * 0.7;

  let seat = W.findSeat(rail(), leg(), { M });
  ok(seat.ok && seat.tongue === 'a', 'rail end on a leg side: the rail is the tongue');
  ok(seat.ok && close(seat.area, 0.04 * 0.09, tol) && seat.rect, 'seat: the 40 x 90 end, a rectangle');
  ok(seat.ok && seat.plane.n[0] > 0.999, 'seat: n points from the rail into the leg');
  ok(seat.ok && seat.plane.v[2] > 0.999, 'seat: v is up');
  let r = W.jointSolids(M, rail(), leg(), seat, { kind: 'tenon', shoulders: 0.01, length: 0.03 });
  const T = 0.02 * 0.07 * 0.03;
  ok(r.ok, 'tenon: made' + (r.ok ? '' : ' ' + r.code));
  ok(r.ok && close(V(r.a), RV + T, 1e-9) && close(r.stats.added, T, 1e-9), 'tenon: rail grows by 20 x 70 x 30 (' + (r.ok && V(r.a)).toFixed?.(8) + ')');
  ok(r.ok && close(V(r.b), LV - T, 1e-9) && close(r.stats.removed, T, 1e-9), 'tenon: leg falls by the same, gap 0');
  ok(r.ok && closed(r.a) && closed(r.b) && V(r.a) > 0 && V(r.b) > 0, 'tenon: both results closed and positive');
  ok(r.ok && close(r.stats.tongueWidth, 0.02, 1e-9) || close(r.stats.tongueHeight, 0.02, 1e-9), 'tenon: stats width/height');
  ok(r.ok && close(r.stats.length, 0.03) && close(r.stats.pocketDepth, 0.03) && close(r.stats.through, 0.09, 1e-6), 'tenon: stats length 30, depth 30, leg 90 thick');
  // shoulders as four numbers [top, right, bottom, left]
  r = W.jointSolids(M, rail(), leg(), seat, { kind: 'tenon', shoulders: [0.01, 0.005, 0.02, 0.0], length: 0.03 });
  const wU = seat.rect.u1 - seat.rect.u0, wV = seat.rect.v1 - seat.rect.v0;
  ok(r.ok && close(r.stats.tongueWidth * r.stats.tongueHeight, (wU - 0.005) * (wV - 0.03) * 0 + (() => { const a = wU === 0.04 ? [0.04 - 0.005 - 0.0, 0.09 - 0.03] : [0.04 - 0.03, 0.09 - 0.005]; return a[0] * a[1]; })(), 1e-9), 'four shoulders: tongue area as figured');
  // gap
  r = W.jointSolids(M, rail(), leg(), seat, { kind: 'tenon', shoulders: 0.01, length: 0.03, gap: 0.0002 });
  ok(r.ok && close(V(r.b), LV - 0.0204 * 0.0704 * 0.03, 1e-9) && close(V(r.a), RV + T, 1e-9), 'gap 0.2: leg falls by 20.4 x 70.4 x 30');
  ok(r.ok && closed(r.a) && closed(r.b), 'gap: closed');
  // bottom gap
  r = W.jointSolids(M, rail(), leg(), seat, { kind: 'tenon', shoulders: 0.01, length: 0.03, bottomGap: 0.002 });
  ok(r.ok && close(V(r.b), LV - 0.02 * 0.07 * 0.032, 1e-9) && close(r.stats.pocketDepth, 0.032), 'bottom gap 2: pocket 32 deep');
  // through
  r = W.jointSolids(M, rail(), leg(), seat, { kind: 'tenon', shoulders: 0.01, through: true });
  ok(r.ok && close(V(r.a), RV + 0.02 * 0.07 * 0.09, 1e-9) && close(V(r.b), LV - 0.02 * 0.07 * 0.09, 1e-9) && closed(r.a) && closed(r.b), 'through: tenon 90 long, flush; leg has a through hole');
  ok(r.ok && Math.max(...r.a.flat().map((p) => p[0])) > 0.0899 && Math.max(...r.a.flat().map((p) => p[0])) < 0.0901, 'through: the tenon tip is on the far face (x = 0.09)');
  // too-big, too-long, bad
  r = W.jointSolids(M, rail(), leg(), seat, { kind: 'tenon', shoulders: 0.02, length: 0.03 });
  ok(!r.ok && r.code === 'too-big', 'shoulders that leave nothing: too-big');
  r = W.jointSolids(M, rail(), leg(), seat, { kind: 'tenon', shoulders: 0.01, length: 0.095 });
  ok(!r.ok && r.code === 'too-long', 'a blind length past the far side: too-long');
  r = W.jointSolids(M, rail(), leg(), seat, { kind: 'tenon', shoulders: 0.01, length: -1 });
  ok(!r.ok && r.code === 'bad', 'a negative length: bad');
  // swap: the leg side is bigger, so the rail is the tongue; swap asks for the leg's side on the rail: it does not fit
  const sw = W.findSeat(rail(), leg(), { M, swap: true });
  ok(!sw.ok && sw.code === 'no-swap', 'swap when only one board can be the tongue: no-swap');
  // two equal boards end to end: either can be the tongue; swap changes it
  const e1 = boxTris([-0.2, 0, 0], [0, 0.05, 0.05]), e2 = boxTris([0, 0, 0], [0.2, 0.05, 0.05]);
  let s1 = W.findSeat(e1, e2, { M }), s2 = W.findSeat(e1, e2, { M, swap: true });
  ok(s1.ok && s2.ok && s1.tongue !== s2.tongue && s1.ambiguous, 'equal boards: tie said, swap takes the other');
  // a shelf (18 thick) into a side: housing
  const side = (ext = {}) => boxTris([0, 0, 0], [0.018, 0.3, 0.7], ext);   // side board; its +x face is the plane x = 0.018? we put the shelf on x = 0.018
  const shelf = (z0 = 0.3, ext = {}) => boxTris([0.018, 0.02, z0], [0.318, 0.28, z0 + 0.018], ext);   // 18 thick, 260 wide, lies on the side's face
  // The shelf end is its x = 0.018 face (18 x 260); it stands on the side's +x face (the side is 18 thick)
  seat = W.findSeat(shelf(), side(), { M });
  // the shelf end faces -x; the side's +x face is the host
  ok(seat.ok && seat.tongue === 'a', 'shelf on a side: the shelf is the tongue');
  r = W.jointSolids(M, shelf(), side(), seat, { kind: 'housing', length: 0.006 });
  const SV = 0.018 * 0.3 * 0.7, HV = 0.018 * 0.26 * 0.006;
  ok(r.ok && close(V(r.a), 0.3 * 0.26 * 0.018 + HV, 1e-9) && close(V(r.b), SV - HV, 1e-9), 'housing 6 deep: shelf 6 longer, side loses the groove');
  ok(r.ok && closed(r.a) && closed(r.b), 'housing: closed');
  r = W.jointSolids(M, shelf(), side(), seat, { kind: 'rebate', length: 0.006 });
  ok(!r.ok && r.code === 'not-edge', 'rebate in the middle of the side: not-edge (a housing)');
  // a shelf at the top edge of the side: its top face level with the side's top
  const top = shelf(0.7 - 0.018);
  seat = W.findSeat(top, side(), { M });
  r = W.jointSolids(M, top, side(), seat, { kind: 'rebate', length: 0.006 });
  ok(r.ok && close(V(r.b), SV - HV, 1e-9) && close(V(r.a), 0.3 * 0.26 * 0.018 + HV, 1e-9) && closed(r.b), 'rebate at the top edge: open at the edge, same volumes');
  ok(r.ok && Math.max(...r.b.flat().map((p) => p[2])) <= 0.7 + 1e-9 && r.b.length > 12, 'rebate: the side keeps its height, notch in the top');
  // apart / overlap
  const far = W.findSeat(rail({ at: [-0.001, 0, 0] }), leg(), { M });
  ok(!far.ok && far.code === 'apart', 'boards 1 mm apart: apart');
  const into = W.findSeat(rail({ at: [0.005, 0, 0] }), leg(), { M });
  ok(!into.ok && into.code === 'overlap', 'boards overlapping: overlap');
  // a box that is not closed
  const holed = leg().slice(2);
  const op = W.findSeat(rail(), holed, { M });
  ok(!op.ok && op.code === 'open', 'a board that is not closed: open');
  // turned 30 degrees about Z and moved far away: the same volumes
  const rot = Math.PI / 6, at = [1234.5, -987.25, 40];
  const rotP = (p) => { const c = Math.cos(rot), s = Math.sin(rot); return [p[0] * c - p[1] * s + at[0], p[0] * s + p[1] * c + at[1], p[2] + at[2]]; };
  const mv = (tris) => tris.map((t) => t.map(rotP));
  const ra = mv(rail()), lg = mv(leg());
  seat = W.findSeat(ra, lg, { M });
  ok(seat.ok && seat.rect, 'turned 30° and far from the origin: seat found, a rectangle');
  r = seat.ok ? W.jointSolids(M, ra, lg, seat, { kind: 'tenon', shoulders: 0.01, length: 0.03 }) : { ok: false };
  ok(r.ok && close(V(r.a), RV + T, 1e-6) && close(V(r.b), LV - T, 1e-6) && closed(r.a) && closed(r.b), 'turned and far: the same volumes (' + (r.ok ? (V(r.b) - LV).toExponential(3) : r.code) + ')');
  // an L-shaped end is not a rectangle: shoulders are applied as the largest and the stats say so
  // splits: a through slot across the whole width of a thin board
  const strip = boxTris([0, -0.1, 0], [0.01, 0.1, 0.1]);
  const pegs = boxTris([-0.2, -0.1, 0.03], [0, 0.1, 0.07]);   // end spans the strip's whole width
  seat = W.findSeat(pegs, strip, { M });
  r = seat.ok ? W.jointSolids(M, pegs, strip, seat, { kind: 'tenon', shoulders: 0, through: true }) : { ok: false, code: seat.code };
  ok(!r.ok && r.code === 'splits', 'a through slot across the whole board: splits' + (r.ok ? '' : ' (' + r.code + ')'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const close = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  await run({ ok, close, section: (s) => console.log(s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
