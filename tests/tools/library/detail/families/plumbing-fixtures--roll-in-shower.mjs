/* SPDX-License-Identifier: Apache-2.0 */
/** Generic roll-in shower: a low-threshold base (height under 300 mm) or a three-wall compartment on that base. */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const isUnit = (v) => v.h >= 300;
export const changelog = (v) => (isUnit(v)
  ? 'Detailed model: base with beveled low threshold, sloped floor and strainer drain; three wall panels with coved corners, top trim and front edges; grab bars on the back and left walls; folding slatted seat with struts on the right wall; valve, hand shower on a slide bar with hose; corner soap shelf; curtain rod. New plan symbol.'
  : 'Detailed model of the shower base: beveled low entry threshold, floor sloped to a center strainer drain, mitred side and back curbs with a tile flange. New plan symbol with slope lines and drain.');
export const basic = null;
export const overCap = null;

const CHROME = '#aeb6be', DARK = '#3d434a';

/** CCW loop of a rounded rectangle with extra points along each edge, so it can be lofted to a circle. */
function ringRect(x0, y0, x1, y1, r, k, n) {
  const out = [];
  const corners = [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]];
  const at = ([cx, cy, a0], s) => { const a = ((a0 + (90 * s) / k) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  corners.forEach((c, i) => {
    for (let s = 0; s <= k; s++) out.push(at(c, s));
    const a = at(c, k), b = at(corners[(i + 1) % 4], 0);
    for (let j = 1; j < n; j++) out.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
  });
  return out;
}

/** Smooth path through points (Catmull-Rom), for hoses and bent bars. */
function spline(P, n) {
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
    for (let s = 0; s < n; s++) {
      const t = s / n;
      out.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)));
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, y0, y1, z0, h } = v;
  const unit = isUnit(v), cx = (x0 + x1) / 2;
  const cw = 45, tw = 55, zE = z0 + 12.7, zD = z0 + 5;
  const zCurb = unit ? z0 + 64 : z0 + h - 12;
  const fx0 = x0 + cw, fx1 = x1 - cw, fy0 = y0 + tw, fy1 = y1 - cw, dy = (fy0 + fy1) / 2, rd = 62;

  /* ---------------- base */
  const floor = mesh.part('sloped floor', '#e9edef');
  const outer = ringRect(fx0 - 4, fy0, fx1 + 4, fy1 + 4, 14, seg(3), seg(8));
  const toward = (t, z) => outer.map(([x, y]) => {
    const a = Math.atan2(y - dy, x - cx), ex = cx + rd * Math.cos(a), ey = dy + rd * Math.sin(a);
    return [x + (ex - x) * t, y + (ey - y) * t, z];
  });
  floor.loft([toward(0, z0), toward(0, zE), toward(0.35, zE - 3), toward(0.7, zE - 5.7), toward(1, zD)]);

  mesh.part('entry threshold', '#d3d9dd').extrude([[y0, z0], [fy0, z0], [fy0, zE], [y0 + 28, zE], [y0, z0 + 3]], 'x', fx0, fx1);
  const grip = mesh.part('threshold grip strips', '#9aa3aa');
  for (const y of level >= 2 ? [y0 + 32, y0 + 39, y0 + 46] : [y0 + 32, y0 + 45]) grip.box(fx0 + 30, y, zE - 0.5, fx1 - 30, y + 3, zE + 0.6);

  // U-shaped mitred run along left, back and right: profile [[in from the outer face, z]]
  const uRun = (part, prof, front = y0) => part.loft([
    prof.map(([u, z]) => [x0 + u, front, z]), prof.map(([u, z]) => [x0 + u, y1 - u, z]),
    prof.map(([u, z]) => [x1 - u, y1 - u, z]), prof.map(([u, z]) => [x1 - u, front, z]),
  ]);
  uRun(mesh.part('side and back curbs', '#f1f3f4'), [[0, z0], [cw + 9, z0], [cw + 9, zE - 1], [cw + 3, zE + 4], [cw, zE + 13], [cw - 1, zCurb - 10], [cw - 4, zCurb - 3], [cw - 11, zCurb], [0, zCurb]]);
  if (!unit) uRun(mesh.part('tile flange', '#c9d0d5'), [[0, zCurb - 1], [7, zCurb - 1], [6, z0 + h - 2], [4, z0 + h], [1, z0 + h], [0, z0 + h - 1]]);

  const ring = mesh.part('drain flange', CHROME);
  const circle = (r, z, n = seg(24)) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), dy + r * Math.sin((2 * Math.PI * i) / n), z]);
  ring.loft([circle(rd + 3, zD - 1), circle(rd + 1, zD + 2.4), circle(rd - 8, zD + 2.8), circle(rd - 10, zD + 1)]);
  mesh.part('strainer plate', '#c3cad1').cyl([cx, dy, zD - 1], [cx, dy, zD + 2], rd - 9, rd - 9, seg(24));
  const slots = mesh.part('strainer slots', DARK);
  for (let i = -3; i <= 3; i++) {
    const half = Math.sqrt((rd - 15) ** 2 - (i * 12) ** 2);
    for (const [a, b] of [[-half, -4], [4, half]]) if (b - a > 6) slots.box(cx + i * 12 - 2.5, dy + a, zD + 1.5, cx + i * 12 + 2.5, dy + b, zD + 2.4);
  }
  const screws = mesh.part('drain screws', DARK);
  for (const s of [-1, 1]) screws.cyl([cx + s * (rd - 4.5), dy, zD + 2], [cx + s * (rd - 4.5), dy, zD + 3.6], 3.2, 3.2, seg(8));

  /* ---------------- plan, base */
  plan.rect(x0, y0, x1, y1);
  plan.poly([[fx0, y0], [fx0, fy1], [fx1, fy1], [fx1, y0]], 'EQUIP-DETAIL', false);
  plan.line(fx0, y0 + 28, fx1, y0 + 28, 'EQUIP-DETAIL').line(fx0, fy0, fx1, fy0, 'EQUIP-DETAIL');
  plan.circle(cx, dy, rd + 3, 'EQUIP-DETAIL').circle(cx, dy, rd - 12, 'EQUIP-DETAIL');
  for (const [x, y] of [[fx0, fy0], [fx1, fy0], [fx1, fy1], [fx0, fy1]]) {
    const a = Math.atan2(y - dy, x - cx);
    plan.line(x, y, cx + (rd + 3) * Math.cos(a), dy + (rd + 3) * Math.sin(a), 'EQUIP-DETAIL');
  }

  if (unit) compartment(v, mesh, plan);

  return finish(v, {
    mesh, plan,
    description: unit
      ? 'Roll-in shower compartment with a low beveled threshold, grab bars, a folding seat on the right wall, a hand shower on a slide bar and a curtain rod.'
      : 'Low-threshold roll-in shower base with a beveled entry, floor sloped to a center drain and curbs with a tile flange on three sides.',
  });
}

function compartment(v, mesh, plan) {
  const { seg, level } = v.detail;
  const { x0, x1, y0, y1, z0, h } = v;
  const t = 35, R = 45, nose = 34, top = z0 + h, wz = z0 + 63;
  const xl = x0 + t, xr = x1 - t, yb = y1 - t;
  const arc = (cx, cy, a0, a1, n = seg(5)) => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + R * Math.cos(a), cy + R * Math.sin(a)]; });

  /* walls */
  mesh.part('wall panels', '#f4f6f7').extrude([
    [x0, y0 + nose - 4], [x0, y1], [x1, y1], [x1, y0 + nose - 4], [xr, y0 + nose - 4],
    ...arc(xr - R, yb - R, 0, 90), ...arc(xl + R, yb - R, 90, 180), [xl, y0 + nose - 4],
  ], 'z', wz, top - 20);
  const trim = mesh.part('top trim', '#d9dee2');
  trim.rbox(x0, yb - 8, top - 22, x1, y1, top, 5);
  for (const [a, b] of [[x0, xl + 8], [xr - 8, x1]]) trim.rbox(a, y0 + nose - 5, top - 22, b, yb - 6, top, 5);
  const edges = mesh.part('front edge posts', '#e4e8ea');
  edges.rbox(x0, y0, wz, xl + 8, y0 + nose, top, 14, seg(3));
  edges.rbox(xr - 8, y0, wz, x1, y0 + nose, top, 14, seg(3));
  const seams = mesh.part('panel seams', '#b8c0c6');
  const k = R * (1 - Math.SQRT1_2);
  for (const x of [xl + k, xr - k]) seams.cyl([x, yb - k, z0 + 64], [x, yb - k, top - 21], 3, 3, seg(6));

  /* grab bars: 34 mm tube, 38 mm clear of the wall */
  const gz = z0 + 864, off = 55, rb = 17;
  const seatDeep = 406, seatX0 = xr - seatDeep;
  const bar = mesh.part('grab bars', CHROME), flange = mesh.part('grab bar flanges', '#8f979f'), fix = mesh.part('flange screws', DARK);
  const bend = 40;
  // a: first end on the wall, b: second end, n: unit normal out of the wall
  const grab = (a, b, n) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const p = (s, o) => [a[0] + u[0] * s + n[0] * o, a[1] + u[1] * s + n[1] * o, gz];
    const path = [p(0, 2), p(0, off - bend)];
    const m = seg(5);
    for (let i = 1; i <= m; i++) { const q = (i / m) * Math.PI / 2; path.push(p(bend * (1 - Math.cos(q)), off - bend + bend * Math.sin(q))); }
    for (let i = 0; i <= m; i++) { const q = (i / m) * Math.PI / 2; path.push(p(len - bend + bend * Math.sin(q), off - bend + bend * Math.cos(q))); }
    path.push(p(len, 2));
    bar.sweep(path, rb, seg(12));
    for (const s of [0, len]) {
      flange.cyl(p(s, -1), p(s, 9), 38, 38, seg(16), 3, 1);
      for (const d of [-1, 1]) {
        const c = [p(s, 8), p(s, 10.5)].map(([x, y, z]) => [x, y, z + d * 28]);
        fix.cyl(c[0], c[1], 3.5, 3.5, seg(6));
      }
    }
    plan.line(...p(0, off).slice(0, 2), ...p(len, off).slice(0, 2), 'EQUIP-DETAIL');
    for (const s of [0, len]) plan.line(...p(s, 0).slice(0, 2), ...p(s, off).slice(0, 2), 'EQUIP-DETAIL');
  };
  grab([xl + 110, yb], [seatX0 - 50, yb], [0, -1]);
  grab([xl, y0 + 110], [xl, yb - 110], [1, 0]);

  /* folding seat on the right wall, shown down */
  const sz = z0 + 482, sy0 = y0 + 75, sy1 = yb - 28;
  const slats = mesh.part('seat slats', '#b98a58');
  const n = 5, gap = 9, sx1 = xr - 45, pitch = (sx1 - seatX0 + gap) / n;
  for (let i = 0; i < n; i++) slats.rbox(seatX0 + i * pitch, sy0, sz - 22, seatX0 + i * pitch + pitch - gap, sy1, sz, 8, 1);
  const frame = mesh.part('seat frame', CHROME);
  const ends = [sy0 + 70, sy1 - 70];
  for (const y of ends) {
    frame.rbox(seatX0 + 20, y - 18, sz - 40, xr - 30, y + 18, sz - 21, 5);
    frame.cyl([xr - 30, y, sz - 33], [seatX0 + 90, y, sz - 36], 10, 10, seg(8));
    frame.sweep([[seatX0 + 90, y, sz - 38], [xr - 12, y, z0 + 190]], 11, seg(10));
  }
  frame.cyl([seatX0 + 55, ends[0], sz - 34], [seatX0 + 55, ends[1], sz - 34], 9, 9, seg(8));
  const hinge = mesh.part('seat hinges', '#7d858d'), plates = mesh.part('seat wall plates', '#8f979f');
  for (const y of ends) {
    hinge.cyl([xr - 28, y - 32, sz - 32], [xr - 28, y + 32, sz - 32], 13, 13, seg(10), 2, 1);
    plates.rbox(xr - 20, y - 36, sz - 90, xr + 1, y + 36, sz - 12, 6);
    plates.rbox(xr - 18, y - 28, z0 + 150, xr + 1, y + 28, z0 + 235, 6);
    for (const [z, d] of [[sz - 75, 22], [z0 + 165, 16], ...(level >= 2 ? [[z0 + 218, 16]] : [])]) {
      for (const s of [-1, 1]) fix.cyl([xr - 18, y + s * d, z], [xr - 22, y + s * d, z], 4, 4, seg(6));
    }
  }
  plan.rrect(seatX0, sy0, sx1, sy1, 10, 'EQUIP-DETAIL');
  for (let i = 1; i < n; i++) plan.line(seatX0 + i * pitch - gap / 2, sy0, seatX0 + i * pitch - gap / 2, sy1, 'EQUIP-DETAIL');

  /* valve on the back wall, near the seat */
  const vx = xr - 330, vz = z0 + 1070;
  mesh.part('valve escutcheon', CHROME).cyl([vx, yb + 1, vz], [vx, yb - 12, vz], 85, 82, seg(24), 5);
  const hub = mesh.part('valve hub', '#9aa2aa');
  hub.cyl([vx, yb - 10, vz], [vx, yb - 52, vz], 32, 28, seg(18), 4);
  const lever = mesh.part('valve lever', CHROME);
  lever.cyl([vx, yb - 50, vz], [vx, yb - 70, vz], 22, 20, seg(14), 4);
  lever.cyl([vx, yb - 60, vz], [vx + 20, yb - 66, vz - 100], 11, 8, seg(10), 4);
  plan.circle(vx, yb - 35, 35, 'EQUIP-DETAIL');

  /* hand shower on a slide bar */
  const hx = xr - 600, by = yb - 48, hz = z0 + 1180;
  const slide = mesh.part('slide bar', CHROME);
  slide.cyl([hx, by, z0 + 960], [hx, by, z0 + 1750], 12.5, 12.5, seg(12), 3);
  const posts = mesh.part('slide bar posts', '#8f979f');
  for (const z of [z0 + 985, z0 + 1725]) {
    posts.cyl([hx, yb + 1, z], [hx, by, z], 14, 14, seg(12));
    posts.cyl([hx, yb + 1, z], [hx, yb - 9, z], 28, 28, seg(14), 3, 1);
    posts.cyl([hx, by, z - 22], [hx, by, z + 22], 18, 18, seg(12), 4, 1);
  }
  const slider = mesh.part('slider bracket', DARK);
  slider.rbox(hx - 22, by - 24, hz - 28, hx + 22, by + 20, hz + 28, 9);
  slider.cyl([hx, by - 20, hz], [hx, by - 55, hz + 4], 15, 18, seg(12), 3);
  const hand = mesh.part('hand shower handle', CHROME);
  const grip0 = [hx, by - 46, hz - 70], neck = [hx, by - 72, hz + 100];
  hand.cyl(grip0, neck, 13, 17, seg(14), 4);
  hand.cyl([hx, by - 70, hz + 92], [hx, by - 88, hz + 135], 18, 28, seg(14), 3);
  hand.cyl([hx, by - 76, hz + 148], [hx, by - 104, hz + 134], 52, 52, seg(20), 7);
  mesh.part('spray face', DARK).cyl([hx, by - 102, hz + 135], [hx, by - 108, hz + 132], 40, 40, seg(20), 1.5);
  const ex = hx + 135, ez = z0 + 975;
  const elbow = mesh.part('supply elbow', '#9aa2aa');
  elbow.cyl([ex, yb + 1, ez], [ex, yb - 10, ez], 30, 30, seg(16), 3);
  elbow.cyl([ex, yb - 8, ez], [ex, yb - 48, ez], 14, 14, seg(10), 3);
  elbow.cyl([ex, yb - 38, ez + 6], [ex, yb - 38, ez - 34], 12, 12, seg(10), 2);
  mesh.part('shower hose', '#7f878e').sweep(spline([
    [grip0[0], grip0[1] + 1, grip0[2] + 4], [hx, by - 48, hz - 170], [hx - 5, yb - 100, z0 + 800], [hx + 25, yb - 105, z0 + 590],
    [hx + 95, yb - 100, z0 + 600], [ex + 5, yb - 90, z0 + 800], [ex, yb - 38, ez - 30],
  ], seg(5)), 8, seg(8));
  plan.line(hx, yb, hx, by - 76, 'EQUIP-DETAIL').circle(hx, by - 90, 52, 'EQUIP-DETAIL');

  /* corner soap shelf, back left */
  const qz = z0 + 1200, a = 230, b = 150, m = seg(10);
  const edge = Array.from({ length: m + 1 }, (_, i) => { const q = (i / m) * Math.PI / 2; return [xl - 4 + a * Math.cos(q) ** 0.8, yb + 4 - b * Math.sin(q) ** 0.8]; });
  mesh.part('soap shelf', '#e8ecee').extrude([[xl - 4, yb + 4], ...edge], 'z', qz - 24, qz);
  mesh.part('shelf lip', '#d3d9dd').sweep(edge.map(([x, y]) => [x, y, qz + 3]), 7, seg(8));
  plan.poly(edge.map(([x, y]) => [Math.max(x, xl), Math.min(y, yb)]), 'EQUIP-DETAIL', false);

  /* curtain rod across the entry */
  const rz = top - 150, ry = y0 + 70;
  mesh.part('curtain rod', CHROME).cyl([xl - 1, ry, rz], [xr + 1, ry, rz], 13, 13, seg(12));
  const rf = mesh.part('rod flanges', '#8f979f');
  rf.cyl([xl - 1, ry, rz], [xl + 14, ry, rz], 30, 24, seg(16), 3);
  rf.cyl([xr + 1, ry, rz], [xr - 14, ry, rz], 30, 24, seg(16), 3);
  plan.line(xl, ry, xr, ry, 'EQUIP-HIDDEN');

  /* wall faces in plan */
  plan.poly([[xl, y0], ...arc(xl + R, yb - R, 180, 90), ...arc(xr - R, yb - R, 90, 0), [xr, y0]], 'EQUIP', false);
}
