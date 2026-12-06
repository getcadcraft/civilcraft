/* SPDX-License-Identifier: Apache-2.0 */
/**
 * junction.js — roundabout and parking helpers (SW.6). They only draw geometry and make movement paths; the solver is run.js (one solver).
 * Units are the caller's (all lengths in the same unit); angles in degrees, 0 = east, counter-clockwise.
 *
 *   roundabout({ centre, radius (the inscribed circle), width (the circulating lane), apron (a truck apron outside the island, 0 for none),
 *                legs: [{ angle, width (the approach, both directions), fillet }] }) →
 *     { outer (the inscribed circle), island (circle), apron (circle or null), legs: [{ edges: [left, right] (polylines from the far end to the circle) }],
 *       movements: [{ from, to, path }] }       path = the swept path of a vehicle entering at `from` and leaving at `to`, driving on the right
 *   parking({ boundary, angle, bay: { width, length }, aisle, loaded }) → { bays: [polygon], count, rows, aisles: [polyline] } over a polygon `boundary`
 *   bayPath(bay, aisle line…) is not here: the adapter drives the worst bay with run(); `worstBay(parking)` names which one.
 */
import { arcPts, chaikin, inPoly, D2R, bbox, polyArea, fin, minRadius } from './geom.js';
import { msg } from './messages.js';

const dirOf = (deg) => ({ x: Math.cos(deg * D2R), y: Math.sin(deg * D2R) });

export function roundabout({ centre, radius, width, apron = 0, legs, far = null, drive = 'right' }) {
  const bad = (m) => ({ ok: false, error: m });
  if (!centre || !fin(radius) || radius <= 0 || !fin(width) || width <= 0 || width >= radius) return bad(msg('sp.lib.junc.lane'));
  if (!Array.isArray(legs) || legs.length < 3 || legs.length > 8) return bad(msg('sp.lib.junc.legs'));
  const sorted = legs.map((l, i) => ({ ...l, i, angle: ((l.angle % 360) + 360) % 360 })).sort((a, b) => a.angle - b.angle);
  for (let i = 0; i < sorted.length; i++) { const d = (sorted[(i + 1) % sorted.length].angle - sorted[i].angle + 360) % 360; if (d < 20 && sorted.length > 1) return bad(msg('sp.lib.junc.close')); }
  const R = radius, C = centre, island = R - width - (apron || 0), D = far || R * 3;
  if (!(island > 0)) return bad(msg('sp.lib.junc.island'));
  const sgn = drive === 'left' ? -1 : 1;           // the circulating direction: right-hand traffic goes counter-clockwise
  const rc = R - width / 2;                         // the centre of the circulating lane
  const legsOut = sorted.map((l) => {
    const u = dirOf(l.angle), n = { x: -u.y, y: u.x }, h = (fin(l.width) && l.width > 0 ? l.width : width * 2) / 2;
    const edge = (side) => ({ a: { x: C.x + n.x * side * h + u.x * D, y: C.y + n.y * side * h + u.y * D }, b: { x: C.x + n.x * side * h + u.x * Math.sqrt(Math.max(0, R * R - h * h)), y: C.y + n.y * side * h + u.y * Math.sqrt(Math.max(0, R * R - h * h)) } });
    return { angle: l.angle, i: l.i, u, n, h, edges: [edge(1), edge(-1)].map((e) => [e.a, e.b]) };
  });
  // a movement: in on the right-hand lane of leg A, round the lane centre, out on the right-hand lane of leg B (mirrored for left-hand traffic)
  const movements = [];
  const lane = (l, inbound) => { const side = (inbound ? -1 : 1) * sgn; return { x: C.x + l.n.x * side * l.h / 2, y: C.y + l.n.y * side * l.h / 2 }; };
  for (const A of legsOut) for (const B of legsOut) {
    if (A === B) continue;
    const pa = lane(A, true), pb = lane(B, false);
    const a0 = Math.atan2(A.u.y, A.u.x), a1 = Math.atan2(B.u.y, B.u.x);
    // angle travelled round the island, in the circulating direction, from A's side to B's
    let swing = (((a1 - a0) * sgn) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    if (swing < 1e-6) swing = 2 * Math.PI;
    const ring = arcPts(C.x, C.y, rc, a0 + sgn * 0.0, a0 + sgn * swing, Math.max(6, Math.ceil(swing / (4 * D2R))));
    const pathIn = [{ x: pa.x + A.u.x * D, y: pa.y + A.u.y * D }, { x: pa.x + A.u.x * (R * 1.4), y: pa.y + A.u.y * (R * 1.4) }];
    const pathOut = [{ x: pb.x + B.u.x * (R * 1.4), y: pb.y + B.u.y * (R * 1.4) }, { x: pb.x + B.u.x * D, y: pb.y + B.u.y * D }];
    const raw = [...pathIn, ...ring, ...pathOut];
    movements.push({ from: A.i, to: B.i, uturn: swing > 1.9 * Math.PI, path: chaikin(raw, 4), minRadius: minRadius(chaikin(raw, 4), 0.5) });
  }
  return { ok: true, outer: arcPts(C.x, C.y, R, 0, 2 * Math.PI, 120), island: arcPts(C.x, C.y, island, 0, 2 * Math.PI, 90),
    apron: apron > 0 ? arcPts(C.x, C.y, island + apron, 0, 2 * Math.PI, 90) : null, legs: legsOut.map((l) => ({ angle: l.angle, index: l.i, edges: l.edges })), movements, lane: { centreRadius: rc } };
}

export function parking({ boundary, angle = 0, bay, aisle, loaded = 2, bayAngle = 90 }) {
  if (!Array.isArray(boundary) || boundary.length < 3) return { ok: false, error: msg('sp.lib.junc.boundary') };
  if (!bay || !(bay.width > 0) || !(bay.length > 0) || !(aisle > 0)) return { ok: false, error: msg('sp.lib.junc.bay') };
  // SW.6 (0.13): stalls at an angle to the aisle. bayAngle = the angle between a stall's axis and the aisle, 30 to 90 degrees (90 = square on, as before).
  // bay.width is the distance ACROSS the stall (between its two lines), bay.length is along its axis; a stall is a parallelogram: along the aisle it takes
  // width / sin(a), and it reaches length x sin(a) away from the aisle. Both rows lean the same way (one-way aisle): nose into the stall in the travel direction (+x).
  const ba = Number(bayAngle);
  if (!(ba >= 30 && ba <= 90)) return { ok: false, error: msg('sp.lib.junc.bay_angle') };
  const sa = Math.sin(ba * D2R), ca = Math.cos(ba * D2R), pitch = bay.width / sa, depth = bay.length * sa, lean = bay.length * ca;
  const th = angle * D2R, c = Math.cos(th), s = Math.sin(th);
  const to = (p) => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c }), back = (p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
  const Q = boundary.map(to), bb = bbox(Q);
  const module = (loaded === 1 ? depth + aisle : 2 * depth + aisle);
  const bays = [], aisles = [];
  let rows = 0;
  for (let y = bb.minY; y + (loaded === 1 ? depth : 2 * depth) <= bb.maxY + 1e-9; y += module) {
    rows++;
    const lanes = loaded === 1 ? [[y, y + depth]] : [[y, y + depth], [y + depth + aisle, y + 2 * depth + aisle]];
    for (const [y0, y1] of lanes) {
      const near = y0 === y, sh = near ? -lean : lean;   // the top edge slides back (near row, aisle above) or forward (far row, aisle below) by the lean
      // x runs from where the lot starts; the slanted side must also stay inside the lot's extent
      const x0 = bb.minX + Math.max(0, -sh);
      for (let x = x0; x + pitch + Math.max(0, sh) <= bb.maxX + 1e-9; x += pitch) {
        const R = [{ x, y: y0 }, { x: x + pitch, y: y0 }, { x: x + pitch + sh, y: y1 }, { x: x + sh, y: y1 }];
        const cx = x + pitch / 2 + sh / 2, cy = (y0 + y1) / 2, e = 1e-7 * Math.max(bay.width, bay.length);   // a bay whose edge lies ON the boundary is inside
        const inner = R.map((p) => ({ x: p.x + Math.sign(cx - p.x) * e, y: p.y + Math.sign(cy - p.y) * e }));
        if (!inner.every((p) => inPoly(p, Q))) continue;
        const open = near ? 1 : 0, mouthA = R[near ? 3 : 0], mouthB = R[near ? 2 : 1];   // the edge on the aisle
        const axis = near ? { x: (R[0].x - R[3].x) / bay.length, y: -depth / bay.length } : { x: (R[3].x - R[0].x) / bay.length, y: depth / bay.length };
        bays.push({ poly: R.map(back), row: rows - 1, side: near ? 'near' : 'far', centre: back({ x: cx, y: cy }), aisleY: near ? y1 : y0, angle: ba, open,
          mouth: back({ x: (mouthA.x + mouthB.x) / 2, y: (mouthA.y + mouthB.y) / 2 }), axis: { x: axis.x * c - axis.y * s, y: axis.x * s + axis.y * c } });
      }
    }
    const ay = loaded === 1 ? y + depth + aisle / 2 : y + depth + aisle / 2;
    aisles.push([back({ x: bb.minX, y: ay }), back({ x: bb.maxX, y: ay })]);
  }
  return { ok: true, bays, count: bays.length, rows, aisles, area: Math.abs(polyArea(boundary)), angle, bayAngle: ba, depth, pitch };
}
/** The bay that is hardest to pull into: the one furthest from the aisle's end where a vehicle comes in, or the end bay of the last row. */
export function worstBay(p) { if (!p?.ok || !p.bays.length) return null; return p.bays.reduce((w, b) => (b.row > w.row || (b.row === w.row && b.centre.x < w.centre.x) ? b : w), p.bays[0]); }
