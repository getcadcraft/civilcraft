/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tube.js — bent tube with a bend list (FX.766 phase 2). DOM-free, mm, degrees at the API, 64-bit numbers.
 *
 * The tube is described by its INTERSECTION points P0..Pn (where the straight legs would meet) and the centre line bend radius CLR.
 * At each inner point i (1..n-1): bend angle C_i = angle between leg i and leg i+1 (0 = straight on), tangent length T_i = CLR tan(C_i / 2),
 * feed Y: first leg = leg - T_1, a middle leg = leg - T_(i-1) - T_i, last leg = leg - T_(n-1) (the last row has only Y),
 * rotation B_i = the signed angle between the plane of bend i-1 and the plane of bend i about the feed axis (right hand about the feed direction, B_1 = 0;
 * `signFlip` negates it because machines count the other way), arc = CLR * C_i (radians). YBC and LRA are two spellings of the same numbers
 * (Y = L feed, B = R rotation, C = A bend angle).
 *
 * NOT computed (said in the panel and the help): springback (only a value the person enters: "bend to" = C + that number, else "not computed"),
 * tube stretch, wall thinning, bender-specific clamp rules. CLR below 1.5 x OD is only a drafting warning, not a rule.
 */
import { add, sub, mul, dot, cross, unit, len, dist, rotate, signedAngle, DEG, pathLength } from './geom.js';
import { problem, r1, say } from './words.js';
import { routeBetween, cornerCheck } from './router.js';

const reasonOf = (r) => r || '';

/** First frame of a point list: { p, d (first leg direction), n (normal of the plane of the first bend) }. n is perpendicular to d. */
export function startFrame(points) {
  const d = unit(sub(points[1], points[0]));
  let n = [0, 0, 0];
  for (let i = 1; i + 1 < points.length; i++) {
    const c = cross(d, unit(sub(points[i + 1], points[i])));
    if (len(c) > 1e-9) { n = unit(c); break; }
  }
  if (len(n) === 0) { const ref = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; n = unit(cross(d, ref)); }
  return { p: points[0], d, n };
}

/**
 * tubeFromPoints({ points, od, wall, clr, minStraight = 0, minFirst = 0, springback = null, endAllowance = 0, signFlip = false, tag, minClrFactor = 1.5 })
 *   → { ok, bends, developed, cut, legs, tangents, problems }
 * bends[k] (one per leg k = 0..n-1): { i, y, b, c, bendTo, bendToText, arc, tangent, leg, L, R, A }; the last has b, c, arc, bendTo = null.
 */
export function tubeFromPoints(inp) {
  const { points, od = 0, wall = 0, clr, minStraight = 0, minFirst = 0, springback = null, endAllowance = 0, signFlip = false, tag = '', minClrFactor = 1.5 } = inp;
  const problems = [], about = [{ kind: 'tube', id: tag }];
  const out = { ok: false, bends: [], developed: 0, cut: 0, legs: [], tangents: [], problems };
  if (!points || points.length < 2) { problems.push(problem('tube.fewPoints', 'error', { tag }, about)); return out; }
  if (od > 0 && wall > 0 && od <= 2 * wall) problems.push(problem('tube.badSize', 'error', { tag }, about));
  if (od > 0 && clr < minClrFactor * od - 1e-9) problems.push(problem('tube.clrSmall', 'warning', { tag, clr, od }, about));
  const n = points.length - 1;
  const legs = [], dirs = [];
  for (let i = 0; i < n; i++) { legs.push(dist(points[i], points[i + 1])); dirs.push(unit(sub(points[i + 1], points[i]))); }
  const C = [], T = [], N = [], bad = [];
  for (let i = 0; i + 1 < n; i++) {                       // bend at point i+1 between leg i and leg i+1
    const cosv = Math.max(-1, Math.min(1, dot(dirs[i], dirs[i + 1])));
    const ang = Math.acos(cosv), cr = cross(dirs[i], dirs[i + 1]);
    C.push(ang); T.push(clr * Math.tan(ang / 2));
    if (ang < 1e-9) { N.push(null); bad.push(i); problems.push(problem('tube.zeroBend', 'error', { tag, point: i + 1 }, about)); }
    else if (ang > Math.PI - 1e-9) { N.push(null); bad.push(i); T[i] = Infinity; problems.push(problem('tube.reverse', 'error', { tag, point: i + 1 }, about)); }
    else N.push(unit(cr));
  }
  const sgn = signFlip ? -1 : 1, bends = [];
  for (let k = 0; k < n; k++) {
    const before = k - 1 >= 0 ? T[k - 1] : 0, after = k < n - 1 ? T[k] : 0;
    const y = legs[k] - before - after;
    const row = { i: k + 1, y, b: null, c: null, bendTo: null, bendToText: '', arc: null, tangent: k < n - 1 ? T[k] : null, leg: legs[k] };
    if (k < n - 1) {
      row.c = C[k] / DEG; row.arc = clr * C[k];
      if (k === 0) row.b = 0;
      else if (N[k - 1] && N[k]) row.b = (sgn * signedAngle(N[k - 1], N[k], dirs[k])) / DEG;
      else row.b = 0;
      if (springback === null || springback === undefined || !Number.isFinite(springback)) { row.bendTo = null; row.bendToText = say('fp3d.sched.not-computed'); }
      else { row.bendTo = row.c + springback; row.bendToText = String(Math.round(row.bendTo * 1e6) / 1e6); }
    }
    row.L = row.y; row.R = row.b; row.A = row.c;
    bends.push(row);
  }
  // checks
  for (let k = 0; k < n; k++) {
    const r = bends[k];
    if (r.y < -1e-9) { problems.push(problem('tube.bendsOverlap', 'error', { tag, leg: k + 1, have: r1(r.leg), need: r1(r.leg - r.y) }, about)); continue; }
    const first = k === 0, last = k === n - 1;
    if (first || last) { if (r.y < minFirst - 1e-9) problems.push(problem('tube.firstShort', 'warning', { tag, which: first ? 'first' : 'last', have: r1(r.y), need: minFirst }, about)); }
    else if (r.y < minStraight - 1e-9) problems.push(problem('tube.clampShort', 'error', { tag, leg: k, next: k + 1, have: r1(r.y), need: minStraight }, about));
  }
  const ys = bends.reduce((s, r) => s + r.y, 0), arcs = bends.reduce((s, r) => s + (r.arc || 0), 0);
  out.bends = bends; out.legs = legs; out.tangents = T; out.developed = ys + arcs; out.cut = out.developed + 2 * endAllowance;
  out.ok = !problems.some((p) => p.severity === 'error');
  return out;
}

/** The inverse: YBC rows + a start frame → the intersection points. Exact up to rounding (round trip below 1e-9 mm). */
export function ybcToPoints(bends, frame, { clr, signFlip = false } = {}) {
  const sgn = signFlip ? -1 : 1;
  let u = unit(frame.d), nrm = unit(frame.n), p = frame.p;
  const pts = [p];
  for (let k = 0; k < bends.length; k++) {
    const row = bends[k], last = k === bends.length - 1;
    const Tprev = k > 0 ? clr * Math.tan((bends[k - 1].c * DEG) / 2) : 0;
    const Tnext = last ? 0 : clr * Math.tan((row.c * DEG) / 2);
    p = add(p, mul(u, Tprev + row.y + Tnext));
    pts.push(p);
    if (!last) {
      // turn the direction about the plane normal, then carry the normal to the next leg and turn it by the next rotation
      const th = row.c * DEG;
      u = unit(add(mul(u, Math.cos(th)), mul(cross(nrm, u), Math.sin(th))));
      const next = bends[k + 1];
      nrm = unit(rotate(nrm, u, sgn * next.b * DEG * (next.b === null ? 0 : 1)));
    }
  }
  return pts;
}

/** The centre line with every corner replaced by its arc (perBend segments each); the straights stay straight. */
export function tubeCenterline(points, clr, perBend = 12) {
  const out = [points[0]];
  for (let i = 1; i + 1 < points.length; i++) {
    const u = unit(sub(points[i], points[i - 1])), w = unit(sub(points[i + 1], points[i]));
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(u, w))));
    if (ang < 1e-9 || ang > Math.PI - 1e-9) { out.push(points[i]); continue; }
    const t = clr * Math.tan(ang / 2), s = sub(points[i], mul(u, t)), nrm = unit(cross(u, w));
    const centre = add(s, mul(unit(cross(nrm, u)), clr));
    for (let k = 0; k <= perBend; k++) {
      const th = (ang * k) / perBend;
      out.push(add(centre, rotate(sub(s, centre), nrm, th)));
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** What IfcSweptDiskSolidPolygonal needs: the corner points and the bend radius. */
export const tubePolygonal = (points, clr) => ({ points: points.map((p) => p.slice()), bendRadius: clr });

/**
 * routeTube({ boxes, a, b, radius, clearance, clr, lead = 0, aDir, bDir }) → { ok, points, length, bends, reason, problems }
 * a, b = the two end points of the tube (mm); aDir / bDir = unit directions the tube must leave in, with straight leads of `lead` mm. The path is the taut
 * path round the boxes (the harness router); every corner is then checked against clr (the straight run each side of a corner needs clr * tan(angle / 2)).
 */
export function routeTube({ boxes = [], a, b, radius = 0, clearance = 0, clr = 0, lead = 0, aDir = null, bDir = null, tag = '' }) {
  const a2 = aDir && lead > 0 ? add(a, mul(unit(aDir), lead)) : a, b2 = bDir && lead > 0 ? add(b, mul(unit(bDir), lead)) : b;
  const r = routeBetween(boxes, a2, b2, { radius, clearance });
  if (!r.ok) return { ok: false, points: [], length: 0, bends: [], reason: reasonOf(r.reason), problems: [problem('tube.noRoute', 'error', { reason: reasonOf(r.reason) }, [{ kind: 'tube', id: tag }])] };
  let pts = r.points;
  if (a2 !== a) pts = [a, ...pts]; if (b2 !== b) pts = [...pts, b];
  // drop repeated points
  pts = pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 1e-9);
  const corners = clr > 0 ? cornerCheck(pts, clr) : [];
  return { ok: true, points: pts, length: pathLength(pts), bends: corners, reason: '', problems: [] };
}

/**
 * tubeRecord({ tube, input, net, from, to, tag, material }) → { pset: 'CadCraft_BentTube', props, problems }
 * `input` = the arguments given to tubeFromPoints (od, wall, clr, points, minStraight, minFirst, springback, endAllowance).
 */
export function tubeRecord({ tube, input, net = '', from = '', to = '', tag = '', material = '', frame = null, signFlip = false }) {
  const problems = [...tube.problems];
  const props = {
    Tag: tag, Net: net, From: from, To: to, Material: material, OD: input.od, Wall: input.wall, CLR: input.clr,
    PointsMm: JSON.stringify(input.points.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6))),
    Bends: JSON.stringify(tube.bends.map((r) => ({ i: r.i, y: r.y, b: r.b, c: r.c, arc: r.arc, bendTo: r.bendTo }))),
    DevelopedLength: tube.developed, CutLength: tube.cut, SpringbackAllowance: input.springback === undefined ? null : input.springback, EndAllowance: input.endAllowance || 0,
    MinStraight: input.minStraight || 0, MinFirstStraight: input.minFirst || 0, SignFlip: !!signFlip, Frame: frame ? JSON.stringify(frame) : '',
    TableSource: 'example, not any maker\'s data',   // i18n-ignore: stored in the IFC property set as written
  };
  return { pset: 'CadCraft_BentTube', props, problems };
}
