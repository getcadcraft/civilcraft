/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rampsroom.js — the rooms a perimeter ramp runs round: a table room (any plan whose inside face is read as sections), the room of JOINED domes (the union of the
 * domes' inside faces at each height) and the room of a RING (a torus: the tube between its outer and inner wall) (0.12 DOME.13, lane ramps2).
 * Host-free; millimetres. Every room answers what ramps.js asks: cx, cy, hs, crown, kind, R(th, z) (the radius of the wall the ramp follows, from (cx, cy)),
 * across(th, z) (the room's width across from that wall, when it is not R), ceilRho(th, rho), ceil(x, y) (set by makeRoom), loop(z), nin(th, z) (the unit
 * normal pointing into the room), tangent(th, z), and for a dome that follows its own face while another opens into it: open(x, y, z).
 */
import { innerSection } from './freebuild.js';
import { unionOutline, polyArea } from './surface.js';
import { radiusAt, meridian, offsetCurve, thicknessAt } from './geometry.js';

const TAU = 2 * Math.PI, DEG = Math.PI / 180;

/** True when the polygon is star-shaped about (cx, cy) the plain way: its azimuth only grows, once round. */
export function starAbout(poly, cx, cy) {
  const n = poly.length; if (n < 3) return false;
  let prev = null, total = 0;
  for (let i = 0; i <= n; i++) {
    const p = poly[i % n], t = Math.atan2(p[1] - cy, p[0] - cx);
    if (prev !== null) { let d = t - prev; while (d < -Math.PI) d += TAU; while (d > Math.PI) d -= TAU; if (d < -1e-9) return false; total += d; }
    prev = t;
  }
  return Math.abs(total - TAU) < 1e-6;
}

/**
 * A room from a source of plan sections. src = { cx, cy, stems: [heights where the wall starts to lean], crown, kind, polyAt(z, A) → [[x, y]…] counter-clockwise or null,
 * across? }. Tables of the ray radius R(theta, z) at A azimuths and J levels (dense toward the crown).
 */
export function tableRoomOf(src, coarse) {
  const { cx, cy, crown, kind } = src, A = coarse ? 360 : 720, J = coarse ? 32 : 96;
  const stems = (src.stems || []).filter((z) => z > 0).sort((a, b) => a - b), top = stems.length ? stems[stems.length - 1] : 0, hs = stems.length ? stems[0] : 0;
  const zs = [0];
  for (const z of stems) if (z > zs[zs.length - 1] + 1e-9) zs.push(z);
  for (let j = 1; j <= J; j++) zs.push(top + (crown - top) * Math.sin((Math.PI / 2) * (j / J)));
  const K = zs.length, tab = new Float64Array(K * A);
  let star = true;
  for (let k = 0; k < K; k++) {
    const z = zs[k];
    if (k === K - 1) continue;   // the crown: radius 0
    const poly = src.polyAt(Math.min(z, crown - 1e-6), A);
    if (!poly) continue;
    const n = poly.length, ph = new Float64Array(n), rr = new Float64Array(n);
    let mono = true;
    for (let i = 0; i < n; i++) { const x = poly[i][0] - cx, y = poly[i][1] - cy; let t = Math.atan2(y, x); if (i > 0) { while (t < ph[i - 1] - 1e-12) t += TAU; if (t - ph[i - 1] > Math.PI) mono = false; } ph[i] = t; rr[i] = Math.hypot(x, y); }
    if (ph[n - 1] - ph[0] > TAU) mono = false;
    if (!mono) star = false;
    for (let j = 0; j < A; j++) {
      const th = (TAU * j) / A, ux = Math.cos(th), uy = Math.sin(th);
      let best = 0;
      const hit = (a, b) => { const ax = a[0] - cx, ay = a[1] - cy, bx = b[0] - cx, by = b[1] - cy, dx = bx - ax, dy = by - ay, den = ux * dy - uy * dx; if (Math.abs(den) < 1e-12) return; const t = -(ux * ay - uy * ax) / den; if (t < -1e-9 || t > 1 + 1e-9) return; const r = ux * (ax + t * dx) + uy * (ay + t * dy); if (r > best) best = r; };
      if (mono) {
        let lo = 0, hi = n - 1;
        let tt = th; while (tt < ph[0]) tt += TAU; while (tt >= ph[0] + TAU) tt -= TAU;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ph[mid] <= tt) lo = mid; else hi = mid; }
        hit(poly[lo], poly[(lo + 1) % n]); if (!best) hit(poly[(lo + n - 1) % n], poly[lo]); if (!best) hit(poly[(lo + 1) % n], poly[(lo + 2) % n]);
      } else for (let i = 0; i < n; i++) hit(poly[i], poly[(i + 1) % n]);
      tab[k * A + j] = best;
    }
  }
  const lv = (z) => {
    if (z <= zs[0]) return 0;
    if (z >= zs[K - 1]) return K - 1;
    let lo = 0, hi = K - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (zs[mid] <= z) lo = mid; else hi = mid; }
    return lo + (z - zs[lo]) / (zs[hi] - zs[lo]);
  };
  const col = (th) => { let f = ((th % TAU) + TAU) % TAU / TAU * A; const j0 = Math.floor(f) % A, j1 = (j0 + 1) % A; f -= Math.floor(f); return [j0, j1, f]; };
  const R = (th, z) => { const [j0, j1, f] = col(th), x = lv(z), k0 = Math.min(K - 2, Math.floor(x)), g = x - k0; const r0 = tab[k0 * A + j0] * (1 - f) + tab[k0 * A + j1] * f, r1 = tab[(k0 + 1) * A + j0] * (1 - f) + tab[(k0 + 1) * A + j1] * f; return r0 * (1 - g) + r1 * g; };
  const ceilRho = (th, rho) => {
    const [j0, j1, f] = col(th);
    let next = 0;
    for (let k = K - 2; k >= 0; k--) {
      const r = tab[k * A + j0] * (1 - f) + tab[k * A + j1] * f;
      if (r >= rho) { const g = (r - rho) / (r - next || 1); return zs[k] + g * (zs[k + 1] - zs[k]); }
      next = r;
    }
    return null;
  };
  const dth = 0.05 * DEG;
  const pt = (th, z) => { const r = R(th, z); return [cx + r * Math.cos(th), cy + r * Math.sin(th)]; };
  const tangent = (th, z) => { const a = pt(th - dth, z), b = pt(th + dth, z), tx = b[0] - a[0], ty = b[1] - a[1], h = Math.hypot(tx, ty) || 1; return [tx / h, ty / h]; };
  return { kind, cx, cy, hs, crown, star, R, ceilRho, loop: (z) => src.polyAt(Math.min(z, crown - 1e-6), 720) || [], tangent, nin: (th, z) => { const t = tangent(th, z); return [-t[1], t[0]]; } };
}

const crownOfInfo = (info) => info.OS.dome.concIn.raw(0, 1)[2];

/** The union of the inside faces of several joined units at the level z (the largest loop, counter-clockwise), or null above every crown. */
function unionAt(infos, z, N) {
  const polys = [];
  for (const info of infos) { const c = crownOfInfo(info); if (z >= c - 1e-6) continue; const p = innerSection(info, z, N); if (p) polys.push(p); }
  if (!polys.length) return null;
  if (polys.length === 1) return polys[0];
  const loops = unionOutline(polys);
  if (!loops.length) return polys[0];
  let best = null, ba = -1;
  for (const l of loops) { const a = Math.abs(polyArea(l)); if (a > ba) { ba = a; best = l; } }
  return polyArea(best) >= 0 ? best : best.slice().reverse();
}

/**
 * The room of joined domes: the union of the domes' inside faces at each height, rays from a point every section (up to the height `zTop`) is star-shaped about.
 * Above the height where the domes' sections stop overlapping the figure is two rooms, not one: `zNeck` says where (Infinity when it never splits) and a ramp that
 * climbs past it follows one dome instead (ramps.js). The ceiling at a point is the highest of the domes' own ceilings there (the shell that is overhead).
 * `infos` = built.layout.infos. → the room, or { fail: 'star' } when no such point is found.
 */
export function joinedRoom(infos, coarse, zTop = 0) {
  const crown = Math.max(...infos.map(crownOfInfo)), stems = infos.map((i) => i.unit.hs).filter((h) => h > 0);
  const cand = [[infos.reduce((t, i) => t + i.unit.cx, 0) / infos.length, infos.reduce((t, i) => t + i.unit.cy, 0) / infos.length], ...infos.map((i) => [i.unit.cx, i.unit.cy])];
  for (let a = 0; a < infos.length; a++) for (let b = a + 1; b < infos.length; b++) for (let f = 1; f < 20; f++) cand.push([infos[a].unit.cx + ((infos[b].unit.cx - infos[a].unit.cx) * f) / 20, infos[a].unit.cy + ((infos[b].unit.cy - infos[a].unit.cy) * f) / 20]);
  const levels = [0, ...stems]; for (let k = 1; k <= 60; k++) levels.push((crown * k) / 61);
  levels.sort((x, y) => x - y);
  for (const [cx, cy] of cand) {
    let zNeck = Infinity, ok = true;
    for (const z of levels) { const p = unionAt(infos, z, 240); if (!p) break; if (!starAbout(p, cx, cy)) { zNeck = z; break; } }
    if (zNeck <= Math.max(0, zTop) + 1e-9) ok = false;
    if (!ok) continue;
    const room = tableRoomOf({ cx, cy, stems, crown, kind: 'joined', polyAt: (z, A) => (z >= zNeck - 1e-6 ? null : unionAt(infos, z, Math.min(Math.max(A, 240), 360))) }, coarse);
    const parts = infos.map((info, i) => tableRoomOf({ cx: info.unit.cx, cy: info.unit.cy, stems: info.unit.hs > 0 ? [info.unit.hs] : [], crown: crownOfInfo(info), kind: info.unit.kind, polyAt: (z, A) => innerSection(info, z, A) }, coarse));
    room.joinedKind = 'union'; room.zNeck = zNeck; room.parts = parts;
    room.ceilXY = (x, y) => { let best = null; for (const q of parts) { const c = q.ceilRho(Math.atan2(y - q.cy, x - q.cx), Math.hypot(x - q.cx, y - q.cy)); if (c !== null && (best === null || c > best)) best = c; } return best; };
    return room;
  }
  return { fail: 'star' };
}

/** The room of ONE joined unit's own inside face, with `open(x, y, z)`: whether a point at that height is inside another dome (where the wall is open). */
export function unitRoom(infos, k, coarse) {
  const info = infos[k], unit = info.unit, crown = crownOfInfo(info);
  const mk = (i) => tableRoomOf({ cx: infos[i].unit.cx, cy: infos[i].unit.cy, stems: infos[i].unit.hs > 0 ? [infos[i].unit.hs] : [], crown: crownOfInfo(infos[i]), kind: infos[i].unit.kind, polyAt: (z, A) => innerSection(infos[i], z, A) }, true);
  const room = tableRoomOf({ cx: unit.cx, cy: unit.cy, stems: unit.hs > 0 ? [unit.hs] : [], crown, kind: unit.kind, polyAt: (z, A) => innerSection(info, z, A) }, coarse);
  const others = []; for (let i = 0; i < infos.length; i++) if (i !== k) others.push(mk(i));
  room.open = (x, y, z) => { for (const o of others) { if (z >= o.crown - 1) continue; const th = Math.atan2(y - o.cy, x - o.cx); if (Math.hypot(x - o.cx, y - o.cy) < o.R(th, z) - 1) return true; } return false; };
  room.joinedKind = 'own'; room.unitNo = k;
  return room;
}

/** The room of a ring (torus): the tube between its outer and inner wall; the ramp follows `wall` ('outer' or 'inner'). built.layout.torus holds the two inside lines. */
export function torusRoom(d, built, wall) {
  const T = built.layout && built.layout.torus;
  if (!T || !T.outerIn || !T.innerIn) return { fail: 'torus' };
  const crown = built.metrics.clearHeight, hs = d.stem;
  // the tube's inside face, in 800 pieces (the layout's own lines have 48 and sit up to 1.5 mm inside it): the meridian moved in by foam + shell, as build.js does it
  const m = meridian(d), tf = d.foam, tb = d.shell + d.thicken, a = d.diameter / 2, ai = a - 2 * m.A, concIn = offsetCurve(m, (z) => tf + thicknessAt(d, z), 800), half = 400;
  const rInOuter = hs > 0 ? a - tf - tb : concIn[0][0], rInInner = hs > 0 ? ai + tf + tb : concIn[800][0];
  const outerIn = [[rInOuter, hs]], innerIn = [[rInInner, hs]];
  for (let i = 0; i <= half; i++) if (concIn[i][1] > 0) outerIn.push([concIn[i][0], concIn[i][1] + hs]);
  for (let i = 800; i >= half; i--) if (concIn[i][1] > 0) innerIn.push([concIn[i][0], concIn[i][1] + hs]);
  const rOut = (z) => radiusAt(outerIn, z), rIn = (z) => radiusAt(innerIn, z), rcrown = outerIn[outerIn.length - 1][0];
  const outer = wall !== 'inner';
  const ceilRho = (th, rho) => {
    if (rho >= rcrown) {
      if (rho > outerIn[0][0] + 1e-9) return null;
      for (let i = outerIn.length - 1; i >= 1; i--) { const p = outerIn[i - 1], q = outerIn[i]; if (q[0] <= rho && rho <= p[0]) return p[0] === q[0] ? q[1] : q[1] + ((rho - q[0]) / (p[0] - q[0])) * (p[1] - q[1]); }
      return crown;
    }
    if (rho < innerIn[0][0] - 1e-9) return null;
    for (let i = innerIn.length - 1; i >= 1; i--) { const p = innerIn[i - 1], q = innerIn[i]; if (p[0] <= rho && rho <= q[0]) return p[0] === q[0] ? q[1] : p[1] + ((rho - p[0]) / (q[0] - p[0])) * (q[1] - p[1]); }
    return crown;
  };
  const circle = (r, n = 720) => { const o = []; for (let i = 0; i < n; i++) { const t = (TAU * i) / n; o.push([r * Math.cos(t), r * Math.sin(t)]); } return o; };
  const room = {
    kind: 'ring', ring: true, wall: outer ? 'outer' : 'inner', cx: 0, cy: 0, hs, crown,
    R: (th, z) => (outer ? rOut(z) : rIn(z)), across: (th, z) => rOut(z) - rIn(z), ceilRho,
    loop: (z) => circle(outer ? rOut(z) : rIn(z)), tangent: (th) => [-Math.sin(th), Math.cos(th)],
    nin: (th) => (outer ? [-Math.cos(th), -Math.sin(th)] : [Math.cos(th), Math.sin(th)]),
    rOut, rIn,
  };
  // 0.12.1 (finish): a ring with an opening (layout.torus.part, lane partial-torus) is NOT whole. Its floor is the swept part from t0 + wallSweep to t1 - wallSweep plus, with
  // rounded ends, the two half discs of radius x0 at the ends of the centre line (`part.floorOutline(hi, lo)` is that outline at a level whose edges are at radii hi and lo).
  // `open(x, y, z)` is true in the gap, so a ramp that runs round stops there (the same seam rule as joined domes), and a sunk area is cut in the swept floor, not in a circle.
  const P = T.part;
  if (P && !P.full && P.open > 0 && typeof P.floorOutline === 'function') {
    const lo = P.t0 + P.floorCut0, hi = P.t1 - P.floorCut1;   // 0.12 DOME.16: a porch and its framed wall are not floor inside
    room.part = true; room.partInfo = P;
    room.loop = (z) => P.floorOutline(rOut(z), rIn(z));
    room.open = (x, y) => {
      let th = Math.atan2(y, x); while (th < lo) th += TAU; while (th >= lo + TAU) th -= TAU;
      if (th <= hi) return false;
      if (P.ends === 'dome') for (const [i, f] of (P.endFrames || []).entries()) if (P.caps[i] && Math.hypot(x - f.at[0], y - f.at[1]) < P.x0 - 1 && Math.cos(Math.atan2(y - f.at[1], x - f.at[0]) - (f.a0 + f.a1) / 2) >= 0) return false;
      return true;
    };
  }
  return room;
}
