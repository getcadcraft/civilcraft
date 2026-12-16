/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, sport: 151 more variants. Courts and fields, sports equipment, fitness equipment, venue items. Original geometry; generic shapes, no brand, team or league. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, FT = 304.8, m = Math, PI = m.PI;

// ------------------------------------------------------------------------------------------ helpers
function seg(a, x0, y0, x1, y1, w, z0, z1, plan = true) {
  const dx = x1 - x0, dy = y1 - y0, l = m.hypot(dx, dy) || 1, nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  a.prism([[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]], z0, z1);
  if (plan) a.line(x0, y0, x1, y1, 'EQUIP-DETAIL');
}
/** extrude a convex polygon given as [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** extrude a convex polygon given as [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** a closed ring. plane: 'xz' (axis Y), 'yz' (axis X), 'xy' (axis Z) */
function ring(a, plane, cx, cy, cz, R, r, seg_ = 24, sides = 6) {
  const P = (i, j) => {
    const t = (i / seg_) * 2 * PI, f = (j / sides) * 2 * PI, rr = R + r * m.cos(f), q = r * m.sin(f), c = m.cos(t) * rr, s2 = m.sin(t) * rr;
    return plane === 'xz' ? [cx + c, cy + q, cz + s2] : plane === 'yz' ? [cx + q, cy + c, cz + s2] : [cx + c, cy + s2, cz + q];
  };
  for (let i = 0; i < seg_; i++) for (let j = 0; j < sides; j++) { const A = P(i, j), B = P(i + 1, j), C = P(i + 1, j + 1), D = P(i, j + 1); a.t.push([A, B, C], [A, C, D]); }
}
function strands(a, A, B, C, D, n1, n2, t = 3) {
  const L = (p, q, f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f];
  for (let i = 0; i <= n1; i++) { const f = i / n1; a.tube([L(A, B, f), L(D, C, f)], [t, t], 4); }
  for (let j = 0; j <= n2; j++) { const f = j / n2; a.tube([L(A, D, f), L(B, C, f)], [t, t], 4); }
}
function slab(a, t = 30) { a.box(a.X0, a.YF, a.Z0, a.X1, a.YB, a.Z0 + t); a.outline(); return a.Z0 + t; }
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const onSlab = (a, t, fn) => { const s = a.Z0; a.Z0 += t; fn(); a.Z0 = s; };
function pad(a, x0, y0, z0, x1, y1, z1) { a.box(x0, y0, z0, x1, y1, z1 - 8); a.box(x0 + 6, y0 + 6, z1 - 10, x1 - 6, y1 - 6, z1); }
function lathe(a, cx, cy, prof, seg_ = 22) { a.tube(prof.map(([z]) => [cx, cy, z]), prof.map(([, r]) => r), seg_); }
const bar = (a, p, q, r, s = 6) => a.tube([p, q], [r, r], s);
/** a frustum of a rectangle: base half sizes (bx,by) at z0, top half sizes (tx,ty) at z1 */
function frustum(a, cx, cy, z0, z1, bx, by, tx, ty) {
  const B = [[cx - bx, cy - by, z0], [cx + bx, cy - by, z0], [cx + bx, cy + by, z0], [cx - bx, cy + by, z0]];
  const T = [[cx - tx, cy - ty, z1], [cx + tx, cy - ty, z1], [cx + tx, cy + ty, z1], [cx - tx, cy + ty, z1]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; a.t.push([B[i], B[j], T[j]], [B[i], T[j], T[i]]); }
  a.t.push([T[0], T[1], T[2]], [T[0], T[2], T[3]], [B[0], B[2], B[1]], [B[0], B[3], B[2]]);
}
/** a horseshoe-style open arc (tube) in a horizontal plane */
function uArc(a, cx, cy, z, R, r, open = 70, dir = 90) {
  const p = [], n = 14; for (let i = 0; i <= n; i++) { const t = ((dir + open / 2 + ((360 - open) * i) / n) * PI) / 180; p.push([cx + R * m.cos(t), cy + R * m.sin(t), z]); }
  a.tube(p, p.map(() => r), 6);
}
function wheelYZ(a, cx, cy, cz, R, tyre, spokes = 0, sides = 6) { // a wheel with its axis along X
  ring(a, 'yz', cx, cy, cz, R - tyre, tyre, 28, sides); a.xcyl(cx - 12, cx + 12, cy, cz, 16, 8);
  for (let i = 0; i < spokes; i++) { const t = (i / spokes) * PI; a.tube([[cx, cy + m.cos(t) * (R - tyre), cz + m.sin(t) * (R - tyre)], [cx, cy - m.cos(t) * (R - tyre), cz - m.sin(t) * (R - tyre)]], [1.6, 1.6], 4); }
  a.rect(cx - 12, cy - R, cx + 12, cy + R, 'EQUIP-DETAIL');
}
function wstack(a, cx, cy, z0, w, d, n, ph, g, pinAt = 2) {
  for (let i = 0; i < n; i++) a.box(cx - w / 2, cy - d / 2, z0 + i * (ph + g), cx + w / 2, cy + d / 2, z0 + i * (ph + g) + ph);
  for (const s of [-1, 1]) a.cyl(cx + s * (w / 2 - 14), cy, z0, z0 + n * (ph + g) + 30, 6, 6);
  a.box(cx - w / 2 - 4, cy - d / 2 - 4, z0 + n * (ph + g), cx + w / 2 + 4, cy + d / 2 + 4, z0 + n * (ph + g) + 24);
  a.ycyl(cy - d / 2 - 40, cy + d / 2, cx, z0 + pinAt * (ph + g) + ph / 2, 7, 6); a.rect(cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2, 'EQUIP-DETAIL');
}
/** a quarter-circle transition surface as a skin and two side plates: along X from x0 to x1, from (y0, z0) rising to (y0+R, z0+R) */
function transition(a, x0, x1, y0, z0, R, th = 19, n = 9) {
  let prev = [y0, z0];
  for (let i = 1; i <= n; i++) {
    const t = (i / n) * PI / 2, cur = [y0 + R * m.sin(t), z0 + R * (1 - m.cos(t))];
    const nx = cur[0] - prev[0], nz = cur[1] - prev[1], l = m.hypot(nx, nz) || 1, ox = (nz / l) * th, oz = (-nx / l) * th;
    prismX(a, [prev, cur, [cur[0] + ox, cur[1] + oz], [prev[0] + ox, prev[1] + oz]], x0, x1);
    for (const [xa, xb] of [[x0, x0 + 18], [x1 - 18, x1]]) prismX(a, [prev, cur, [cur[0], z0], [prev[0], z0]], xa, xb);
    prev = cur;
  }
}

// ------------------------------------------------------------------------------------------ courts
const COURTS = [
  fam({ cat: 'sport/courts', ft: true, title: 'Generic deck shuffleboard court',
    desc: (v) => `${cap(v.kind)} deck shuffleboard court on a painted slab: ${v.lanes > 1 ? v.lanes + ' side-by-side lanes, ' : ''}boundary lines, centre line and ${v.ends === 2 ? 'a scoring triangle at each end' : 'one scoring triangle at the far end'} divided into 10, 8, 7 and 10-off zones, four resting discs and a wall rack with two cues.`,
    vs: [['regulation, 52 x 6 ft lanes', 10, 58, 72, 0, { kind: 'regulation', lanes: 1, cl: 52, ends: 2 }], ['compact, 40 x 6 ft lanes', 10, 46, 72, 0, { kind: 'compact', lanes: 1, cl: 40, ends: 2 }],
      ['double, two 52 x 6 ft lanes', 20, 58, 72, 0, { kind: 'double', lanes: 2, cl: 52, ends: 2 }], ['practice, 20 ft single end', 10, 26, 72, 0, { kind: 'practice', lanes: 1, cl: 20, ends: 1 }]],
    build: (a, v) => {
      const Z = slab(a, 30), cw = 6 * FT, gap = 2 * FT, tw = v.lanes * cw + (v.lanes - 1) * gap, x0 = -tw / 2 - (v.lanes > 1 ? 0 : 0), cyc = a.YF / 2, cl = v.cl * FT, ylo = cyc - cl / 2, yhi = cyc + cl / 2;
      const L = (p, q, r, s) => seg(a, p, q, r, s, 40, Z, Z + 4);
      for (let i = 0; i < v.lanes; i++) {
        const xl = x0 + i * (cw + gap), xr = xl + cw, xm = (xl + xr) / 2;
        L(xl, ylo, xr, ylo); L(xl, yhi, xr, yhi); L(xl, ylo, xl, yhi); L(xr, ylo, xr, yhi); L(xm, ylo, xm, yhi);
        for (const e of v.ends === 2 ? [1, -1] : [-1]) {
          const ye = e === 1 ? ylo : yhi, d = e, yb = ye + d * 1.2 * FT, ya = yb + d * 6.2 * FT, yc = yb + d * 4.6 * FT;
          L(xl, yb, xr, yb); L(xl, yb, xm, ya); L(xr, yb, xm, ya); L(xl + 0.3 * cw * 0.5, yc, xr - 0.3 * cw * 0.5, yc); L(xm, yb, xm, yc);
        }
      }
      for (let i = 0; i < 4; i++) a.cyl(x0 + cw * 0.5 - 300 + i * 200, ylo + 2.6 * FT, Z, Z + 19, 76, 18);
      const rx = x0 + tw + 650; a.box(rx - 30, cyc - 20, Z, rx + 30, cyc + 20, Z + 1900); a.box(rx - 40, cyc - 100, Z + 700, rx + 40, cyc + 100, Z + 740);
      for (const s of [-1, 1]) a.tube([[rx, cyc + s * 70, Z + 400], [rx - 60, cyc + s * 70, Z + 1750]], [9, 7], 6);
      a.log('Added the slab, boundary and centre lines, scoring triangles with zones, discs and the cue rack (plan and 3D).');
    } }),

  fam({ cat: 'sport/courts', ft: true, title: 'Generic horseshoe pitching court',
    desc: (v) => `${cap(v.kind)} horseshoe court on a slab: ${v.pits === 1 ? 'one court' : v.pits + ' side-by-side courts'} of two timber-edged sand pits ${v.len} ft apart, each with a leaning steel stake, a backboard, rubber pitching platforms on both sides and two horseshoes lying on the sand.`,
    vs: [['single court, 40 ft', 10, 48, 52, 0, { kind: 'single', pits: 1, len: 40 }], ['double court, 40 ft', 18, 48, 52, 0, { kind: 'double', pits: 2, len: 40 }], ['junior court, 30 ft', 10, 38, 52, 0, { kind: 'junior', pits: 1, len: 30 }]],
    build: (a, v) => {
      const Z = slab(a, 20), cyc = a.YF / 2, L = v.len * FT, pitch = 8 * FT, x00 = -pitch * v.pits / 2 + pitch / 2;
      for (let c = 0; c < v.pits; c++) {
        const xc = x00 + c * pitch;
        for (const e of [1, -1]) {
          const yp = cyc - e * L / 2, d = e, bw = 1092 / 2, bd = 787 / 2;
          for (const [x0, y0, x1, y1] of [[xc - bw - 40, yp - bd - 40, xc + bw + 40, yp - bd], [xc - bw - 40, yp + bd, xc + bw + 40, yp + bd + 40], [xc - bw - 40, yp - bd, xc - bw, yp + bd], [xc + bw, yp - bd, xc + bw + 40, yp + bd]]) a.box(x0, y0, Z, x1, y1, Z + 150);
          a.box(xc - bw, yp - bd, Z, xc + bw, yp + bd, Z + 120); a.rect(xc - bw - 40, yp - bd - 40, xc + bw + 40, yp + bd + 40, 'EQUIP');
          const yb = yp - d * (bd + 40); a.box(xc - bw - 40, yb - d * 40 - (d > 0 ? 0 : 0), Z, xc + bw + 40, yb, Z + 330);
          a.tube([[xc, yp, Z + 100], [xc, yp + d * 80, Z + 460]], [14, 12], 8); a.circ(xc, yp, 16, 'EQUIP-DETAIL');
          for (const s of [-1, 1]) { const px = xc + s * (bw + 40 + 300 + 50); a.box(px - 300, yp - 600, Z, px + 300, yp + 600, Z + 12); a.rect(px - 300, yp - 600, px + 300, yp + 600, 'EQUIP-DETAIL'); }
          uArc(a, xc - 230, yp + d * 120, Z + 126, 70, 8, 70, d > 0 ? 90 : 270); uArc(a, xc + 200, yp - d * 90, Z + 126, 70, 8, 70, d > 0 ? 270 : 90);
          seg(a, xc - bw - 40 - 600, yp + d * 3 * FT, xc + bw + 40 + 600, yp + d * 3 * FT, 30, Z, Z + 4);
        }
      }
      a.log('Added the slab, two timber-edged sand pits per court, stakes, backboards, platforms, foul lines and horseshoes (plan and 3D).');
    } }),

  fam({ cat: 'sport/courts', ft: true, title: 'Generic batting cage tunnel',
    desc: (v) => `${cap(v.kind)} batting cage ${v.cw} ft wide, ${v.ch} ft high and ${v.cl} ft long: ${v.lanes > 1 ? v.lanes + ' lanes with a divider net, ' : ''}tube posts on base plates every 10 ft, top rails and cross beams, side, top and end netting, a home plate on a hitting mat and a pitching mat at the open end.`,
    vs: [['single lane, 12 x 14 x 70 ft', 16, 74, 168, 0, { kind: 'single lane', lanes: 1, cw: 12, ch: 14, cl: 70 }], ['single lane, 12 x 12 x 55 ft', 16, 59, 144, 0, { kind: 'short single lane', lanes: 1, cw: 12, ch: 12, cl: 55 }],
      ['junior, 10 x 10 x 45 ft', 14, 49, 120, 0, { kind: 'junior', lanes: 1, cw: 10, ch: 10, cl: 45 }], ['double lane, 12 x 14 x 70 ft', 30, 74, 168, 0, { kind: 'double lane', lanes: 2, cw: 12, ch: 14, cl: 70 }],
      ['softball, 12 x 12 x 60 ft', 16, 64, 144, 0, { kind: 'softball', lanes: 1, cw: 12, ch: 12, cl: 60 }]],
    build: (a, v) => {
      const { Z0 } = a, cw = v.cw * FT, ch = v.ch * FT, cl = v.cl * FT, tw = cw * v.lanes, cyc = a.YF / 2, y0 = cyc - cl / 2, y1 = cyc + cl / 2, xs = []; a.outline();
      for (let i = 0; i <= v.lanes; i++) xs.push(-tw / 2 + i * cw);
      const np = m.round(cl / (10 * FT)) + 1, ys = []; for (let j = 0; j < np; j++) ys.push(y0 + (cl * j) / (np - 1));
      for (const x of xs) {
        for (const y of ys) { a.cyl(x, y, Z0, Z0 + ch, 48, 10); a.box(x - 130, y - 130, Z0, x + 130, y + 130, Z0 + 14); }
        bar(a, [x, y0, Z0 + ch], [x, y1, Z0 + ch], 30);
        if (x === xs[0] || x === xs[xs.length - 1] || v.lanes > 1) strands(a, [x, y0, Z0], [x, y1, Z0], [x, y1, Z0 + ch], [x, y0, Z0 + ch], m.round(cl / 750), m.round(ch / 750), 2.6);
      }
      for (const y of ys) bar(a, [xs[0], y, Z0 + ch], [xs[xs.length - 1], y, Z0 + ch], 30);
      strands(a, [xs[0], y0, Z0 + ch], [xs[xs.length - 1], y0, Z0 + ch], [xs[xs.length - 1], y1, Z0 + ch], [xs[0], y1, Z0 + ch], m.round(tw / 750), m.round(cl / 750), 2.6);
      strands(a, [xs[0], y1, Z0], [xs[xs.length - 1], y1, Z0], [xs[xs.length - 1], y1, Z0 + ch], [xs[0], y1, Z0 + ch], m.round(tw / 750), m.round(ch / 750), 2.6);
      for (let i = 0; i < v.lanes; i++) {
        const xc = -tw / 2 + cw * (i + 0.5), yh = y1 - 1.8 * FT, s = 216;
        a.box(xc - 900, yh - 900, Z0, xc + 900, yh + 900, Z0 + 12); a.rect(xc - 900, yh - 900, xc + 900, yh + 900, 'EQUIP-DETAIL');
        a.prism([[xc - s, yh - s * 1.1], [xc + s, yh - s * 1.1], [xc + s, yh - s * 0.3], [xc, yh + s * 0.8], [xc - s, yh - s * 0.3]], Z0 + 12, Z0 + 18); a.poly([[xc - s, yh - s * 1.1], [xc + s, yh - s * 1.1], [xc + s, yh - s * 0.3], [xc, yh + s * 0.8], [xc - s, yh - s * 0.3]], 'EQUIP-DETAIL');
        a.box(xc - 450, y0 + 1.2 * FT - 300, Z0, xc + 450, y0 + 1.2 * FT + 300, Z0 + 12); a.rect(xc - 450, y0 + 1.2 * FT - 300, xc + 450, y0 + 1.2 * FT + 300, 'EQUIP-DETAIL');
      }
      a.log('Added the posts, rails, side, top and end nets, hitting mats with home plates and the pitching mats (plan and 3D).');
    } }),

  fam({ cat: 'sport/courts', title: 'Generic tetherball pole',
    desc: (v) => `Tetherball pole ${v.hp} in tall: ${v.water ? 'a round water-fill base with a cap' : 'a flat ground plate with a sleeve'}, a round steel pole with two stripe bands, a cap with an eye bolt, a rope and a ball hanging out from the pole.`,
    vs: [['10 ft pole', 44, 24, 126, 0, { hp: 120, r: 0 }], ['8 ft youth pole', 40, 20, 102, 0, { hp: 96, r: 0 }], ['10 ft pole with water base', 48, 30, 126, 0, { hp: 120, r: 1, water: true }]],
    build: (a, v) => {
      const { Z0, YF, X0 } = a, cy = YF / 2, hp = v.hp * IN, br = v.water ? 330 : 220, px = X0 + br + 20, top = Z0 + hp; a.outline();
      if (v.water) { a.cyl(px, cy, Z0, Z0 + 120, br, 24); a.cyl(px, cy, Z0 + 120, Z0 + 150, br * 0.5, 16); } else { a.cyl(px, cy, Z0, Z0 + 14, br, 24); a.cyl(px, cy, Z0 + 14, Z0 + 150, 56, 12); }
      a.circ(px, cy, br, 'EQUIP');
      a.cyl(px, cy, Z0 + 150, top, 38, 14); for (const f of [0.55, 0.62]) ring(a, 'xy', px, cy, Z0 + hp * f, 39, 4, 16, 4);
      a.cyl(px, cy, top, top + 30, 44, 14); ring(a, 'xz', px + 22, cy, top + 40, 18, 4, 12, 4);
      const L = hp * 0.42, ang = 33 * PI / 180, bx = px + 30 + L * m.sin(ang), bz = top + 40 - L * m.cos(ang); a.tube([[px + 30, cy, top + 22], [bx, cy, bz + 100]], [3.5, 3.5], 4);
      a.ell(bx, cy, bz, 105, 105, 105, 16, 10); a.cyl(bx, cy, bz + 95, bz + 115, 14, 8); a.circ(bx, cy, 105, 'EQUIP-DETAIL');
      a.log('Added the base, pole with bands, cap with eye bolt, rope and ball (plan and 3D).');
    } }),

  fam({ cat: 'sport/courts', title: 'Generic cornhole set',
    desc: (v) => `Cornhole set: two angled boards ${v.bw} in wide and ${v.bl} in long facing each other ${v.dist} ft apart (edge to edge), each with a real 6 in hole, side rails, raised back legs and short front legs, and four bean bags resting on the boards and the ground.`,
    vs: [['regulation boards, 27 ft apart', 36, 456, 14, 0, { bw: 24, bl: 48, dist: 27, hb: 12, hf: 3.5 }], ['junior boards, 18 ft apart', 30, 312, 11, 0, { bw: 20, bl: 36, dist: 18, hb: 9, hf: 2.5 }], ['tailgate boards, 16 ft apart', 34, 288, 13, 0, { bw: 22, bl: 44, dist: 16, hb: 11, hf: 3 }]],
    build: (a, v) => {
      const { Z0, YF, YB, cx } = a, bw = v.bw * IN, bl = v.bl * IN, hb = v.hb * IN, hf = v.hf * IN, th = 19; a.outline();
      for (const e of [-1, 1]) {
        const yNear = e === -1 ? YF + bl : -bl, yFar = e === -1 ? YF : 0, zA = (y) => Z0 + hf + ((hb - hf) * m.abs(y - yNear)) / bl;
        const strip = (x0, x1, ya, yb) => prismX(a, [[ya, zA(ya)], [yb, zA(yb)], [yb, zA(yb) - th], [ya, zA(ya) - th]], x0, x1);
        const hy = yNear + (yFar - yNear) * 0.78, hr = 76, x0 = cx - bw / 2, x1 = cx + bw / 2;
        const lo = m.min(yNear, yFar), hi = m.max(yNear, yFar), h1 = hy - hr, h2 = hy + hr, [a1, a2] = h1 < h2 ? [h1, h2] : [h2, h1];
        strip(x0, x1, lo, a1); strip(x0, x1, a2, hi); strip(x0, cx - hr, a1, a2); strip(cx + hr, x1, a1, a2);
        for (const s of [-1, 1]) { const xs = s === -1 ? x0 : x1 - 38; prismX(a, [[lo, zA(lo) - th], [hi, zA(hi) - th], [hi, zA(hi) - th - 70], [lo, zA(lo) - th - 70]].map(([y, z], i) => [y, i < 2 ? z : z + (i === 2 ? (zA(hi) - Z0) * 0 : 0) - 0]).map(([y, z]) => [y, z]), xs, xs + 38); }
        for (const s of [-1, 1]) { const lx = cx + s * (bw / 2 - 40); a.box(lx - 20, yFar - e * 0 - (e === -1 ? 0 : 76), Z0, lx + 20, yFar + (e === -1 ? 76 : 0) - (e === -1 ? 0 : 0), zA(yFar) - th); a.box(lx - 20, yNear - (e === -1 ? 76 : 0), Z0, lx + 20, yNear + (e === -1 ? 0 : 76), Z0 + hf); }
        ring(a, 'xy', cx, hy, zA(hy) - th * 0.5, hr + 3, 4, 20, 4); a.circ(cx, hy, hr, 'EQUIP'); a.rect(x0, lo, x1, hi, 'EQUIP');
        for (const [bx, f] of [[-110, 0.45], [60, 0.3]]) { const by = yNear + (yFar - yNear) * f; a.box(cx + bx - 75, by - 75, zA(by), cx + bx + 75, by + 75, zA(by) + 38); }
      }
      for (const [bx, by] of [[cx + 420, YF + bl + 400], [cx - 380, -bl - 500]]) a.box(bx - 75, by - 75, Z0, bx + 75, by + 75, Z0 + 38);
      a.log('Added both boards with the sloped deck, a true hole, side rails, legs and the bean bags (plan and 3D).');
    } }),

  fam({ cat: 'sport/courts', ft: true, title: 'Generic curling sheet',
    desc: (v) => `${cap(v.kind)} curling sheet of ${v.n > 1 ? v.n + ' side-by-side lanes' : 'one lane'} on an ice slab with low side boards: house rings, button, tee, back and hog lines, a centre line, a pair of foot holds at each end and two stones with handles resting in the house.`,
    vs: [['full sheet, 146 ft', 17, 150, 6, 0, { kind: 'full', n: 1, len: 146 }], ['short training sheet, 100 ft', 17, 104, 6, 0, { kind: 'short training', n: 1, len: 100 }], ['twin sheets, 146 ft', 32, 150, 6, 0, { kind: 'twin', n: 2, len: 146 }]],
    build: (a, v) => {
      const Z = a.Z0 + 40, cyc = a.YF / 2, len = v.len * FT, ylo = cyc - len / 2, yhi = cyc + len / 2, sw = 14 * FT, tw = sw * v.n; a.outline(); a.box(a.X0, a.YF, a.Z0, a.X1, a.YB, Z);
      const x0 = -tw / 2, L = (p, q, r, s) => seg(a, p, q, r, s, 40, Z, Z + 3);
      a.box(x0 - 180, ylo - 80, Z, x0 - 100, yhi + 80, Z + 140); a.box(x0 + tw + 100, ylo - 80, Z, x0 + tw + 180, yhi + 80, Z + 140); a.box(x0 - 180, ylo - 80, Z, x0 + tw + 180, ylo, Z + 140); a.box(x0 - 180, yhi, Z, x0 + tw + 180, yhi + 80, Z + 140);
      for (let i = 0; i < v.n; i++) {
        const xl = x0 + i * sw, xm = xl + sw / 2, xr = xl + sw; L(xm, ylo + 3.5 * FT, xm, yhi - 3.5 * FT);
        L(xl, ylo + 3.5 * FT, xr, ylo + 3.5 * FT); L(xl, yhi - 3.5 * FT, xr, yhi - 3.5 * FT);
        for (const e of [1, -1]) {
          const ye = e === 1 ? ylo : yhi, tee = ye + e * 16 * FT, back = tee - e * 12 * FT, hog = tee + e * 21 * FT;
          L(xl, tee, xr, tee); L(xl, back, xr, back); L(xl, hog, xr, hog);
          for (const R of [6 * FT, 4 * FT, 2 * FT, 0.5 * FT]) { ring(a, 'xy', xm, tee, Z, R, 2.6, 72, 4); a.circ(xm, tee, R, 'EQUIP-DETAIL'); }
          const hy = tee - e * 14 * FT; for (const s of [-1, 1]) { a.box(xm + s * 150 - 110, hy - 150, Z, xm + s * 150 + 110, hy + 150, Z + 18); a.rect(xm + s * 150 - 110, hy - 150, xm + s * 150 + 110, hy + 150, 'EQUIP-DETAIL'); }
        }
        const stone = (sx, sy) => { a.cyl(sx, sy, Z + 8, Z + 40, 120, 20); a.cyl(sx, sy, Z + 40, Z + 120, 140, 20); a.cyl(sx, sy, Z + 120, Z + 135, 118, 20); a.box(sx - 95, sy - 22, Z + 135, sx + 95, sy + 22, Z + 150); a.cyl(sx, sy, Z + 135, Z + 185, 18, 8); a.circ(sx, sy, 140, 'EQUIP-DETAIL'); };
        stone(xm - 260, ylo + 16 * FT + 520); stone(xm + 200, ylo + 16 * FT - 700);
      }
      a.log('Added the ice slab and side boards, the house rings, lines, foot holds and two stones per lane (plan and 3D).');
    } }),

  fam({ cat: 'sport/courts', title: 'Generic skatepark ramp',
    desc: (v) => v.k === 'q' ? `${cap(v.name)} quarter pipe: a curved plywood skin ${v.rad} in radius on side plates rising to a flat deck with a steel coping tube along the lip, and a step-down fall at the back.` : v.k === 'box' ? `Fun box with two banks: a flat top, a bank ramp at each end on side plates and steel angle edging around the top.` : v.k === 'launch' ? `Launch ramp: a curved lift with a wedge-style kicker end and side plates, ${v.rad} in high.` : `Pyramid hip: a square-based pyramid with a flat top, four banked faces and steel angle edging around the top.`,
    vs: [['quarter pipe, 4 ft', 96, 100, 54, 0, { k: 'q', name: 'four foot', rad: 48, hh: 48 }], ['quarter pipe, 6 ft', 120, 120, 78, 0, { k: 'q', name: 'six foot', rad: 72, hh: 72 }],
      ['fun box with two banks', 120, 168, 36, 0, { k: 'box' }], ['launch ramp, 3 ft', 96, 90, 38, 0, { k: 'launch', rad: 36, hh: 36 }], ['pyramid hip, 4 ft', 108, 108, 40, 0, { k: 'pyr' }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx } = a, cy = YF / 2; a.outline();
      if (v.k === 'q') {
        const R = v.rad * IN, hh = v.hh * IN, y0 = YF + 60; transition(a, X0 + 40, X1 - 40, y0, Z0 + 19, R - 19);
        a.box(X0 + 40, y0 + R, Z0, X1 - 40, YB - 30, Z0 + hh); a.box(X0 + 40, y0 + R, Z0 + hh - 19, X1 - 40, YB - 30, Z0 + hh);
        a.box(X0 + 40, y0 + R, Z0 + hh, X1 - 40, y0 + R + 8, Z0 + hh + 0.1); a.xcyl(X0 + 40, X1 - 40, y0 + R + 8, Z0 + hh + 24, 26, 12);
        for (let i = 1; i < 5; i++) { const x = X0 + 40 + ((X1 - X0 - 80) * i) / 5; prismX(a, [[y0 + 100, Z0], [y0 + R, Z0 + hh - 20], [y0 + R, Z0]], x - 15, x + 15); }
        a.line(X0 + 40, y0 + R, X1 - 40, y0 + R, 'EQUIP-DETAIL'); a.rect(X0 + 40, y0, X1 - 40, YB - 30, 'EQUIP-DETAIL');
      } else if (v.k === 'launch') {
        const R = v.rad * IN, y0 = YF + 80; transition(a, X0 + 60, X1 - 60, y0, Z0 + 19, R - 19, 19, 8);
        a.box(X0 + 60, y0 + R - 19, Z0, X1 - 60, y0 + R + 14, Z0 + R); a.xcyl(X0 + 60, X1 - 60, y0 + R, Z0 + R + 14, 20, 12); a.rect(X0 + 60, y0, X1 - 60, y0 + R + 14, 'EQUIP-DETAIL');
      } else if (v.k === 'box') {
        const hh = 28 * IN, bank = 54 * IN, y0 = YF + 40, ty = YB - 40;
        prismX(a, [[y0, Z0], [y0 + bank, Z0 + hh], [y0 + bank, Z0]], X0 + 60, X1 - 60); prismX(a, [[ty, Z0], [ty - bank, Z0 + hh], [ty - bank, Z0]], X0 + 60, X1 - 60);
        a.box(X0 + 60, y0 + bank, Z0, X1 - 60, ty - bank, Z0 + hh);
        for (const y of [y0 + bank, ty - bank]) a.xcyl(X0 + 60, X1 - 60, y, Z0 + hh + 6, 14, 8);
        for (const s of [-1, 1]) a.xcyl(X0 + 60, X1 - 60, (s < 0 ? y0 + bank : ty - bank) * 1, Z0 + hh + 6, 14, 8);
        for (const x of [X0 + 60, X1 - 76]) a.box(x, y0 + bank, Z0 + hh, x + 16, ty - bank, Z0 + hh + 22);
        a.rect(X0 + 60, y0, X1 - 60, ty, 'EQUIP-DETAIL'); a.line(X0 + 60, y0 + bank, X1 - 60, y0 + bank); a.line(X0 + 60, ty - bank, X1 - 60, ty - bank);
      } else {
        const b = 52 * IN, t = 22 * IN, hh = 30 * IN; frustum(a, cx, cy, Z0, Z0 + hh, b, b, t, t);
        for (const [x0, y0, x1, y1] of [[-t, -t, t, -t + 0], [-t, t, t, t]]) a.box(cx + x0, cy + y0 - 8, Z0 + hh, cx + x1, cy + y1 + 8, Z0 + hh + 20);
        for (const s of [-1, 1]) a.box(cx + s * t - 8, cy - t, Z0 + hh, cx + s * t + 8, cy + t, Z0 + hh + 20);
        a.rect(cx - b, cy - b, cx + b, cy + b, 'EQUIP-DETAIL'); a.rect(cx - t, cy - t, cx + t, cy + t, 'EQUIP-DETAIL');
      }
      a.log('Added the ' + (v.k === 'q' ? 'curved skin, side plates, deck, coping and ribs' : v.k === 'box' ? 'banks, flat top and steel edging' : v.k === 'launch' ? 'curved lift, side plates and kicker end' : 'four banked faces and the steel-edged top') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/courts', title: 'Generic skatepark rail and ledge',
    desc: (v) => v.k === 'ledge' ? `Grind ledge ${v.len} in long: a concrete-style block on a slab with a steel angle edge along the top on both sides and end plates.` : `Grind rail ${v.len} in long: a ${v.sq ? 'square' : 'round'} bar ${v.drop ? 'that drops in two stages' : 'on a flat run'} held by ${v.legs} legs with base plates bolted to a low platform.`,
    vs: [['round rail, 96 in', 108, 24, 30, 0, { k: 'rail', len: 96, sq: false, legs: 4 }], ['square rail, 144 in', 156, 24, 30, 0, { k: 'rail', len: 144, sq: true, legs: 5 }], ['flat-down rail, 120 in', 132, 24, 36, 0, { k: 'rail', len: 120, sq: false, drop: true, legs: 5 }], ['ledge, 96 in', 108, 30, 18, 0, { k: 'ledge', len: 96 }]],
    build: (a, v) => {
      const { Z0, YF, cx, X0, X1 } = a, cy = YF / 2, L = v.len * IN; a.outline();
      if (v.k === 'ledge') {
        a.box(cx - L / 2, cy - 330, Z0, cx + L / 2, cy + 330, Z0 + 330); for (const s of [-1, 1]) a.box(cx - L / 2 - 6, cy + s * 330 - (s < 0 ? 22 : 0), Z0 + 318, cx + L / 2 + 6, cy + s * 330 + (s > 0 ? 22 : 0), Z0 + 336);
        a.box(cx - L / 2 - 20, cy - 360, Z0, cx + L / 2 + 20, cy + 360, Z0 + 20); a.rect(cx - L / 2, cy - 330, cx + L / 2, cy + 330, 'EQUIP-DETAIL');
      } else {
        const zp = Z0 + 40, zr = Z0 + 400; a.box(cx - L / 2 - 80, cy - 260, Z0, cx + L / 2 + 80, cy + 260, zp);
        const zAt = (f) => v.drop ? (f < 0.35 ? zr + 260 : f < 0.6 ? zr + 260 - (f - 0.35) * 4 * 260 : zr) : zr;
        const pts = [], N = 12; for (let i = 0; i <= N; i++) pts.push([cx - L / 2 + (L * i) / N, cy, zAt(i / N)]);
        if (v.drop) a.tube(pts, pts.map(() => 24), 8); else if (v.sq) a.box(cx - L / 2, cy - 24, zr - 24, cx + L / 2, cy + 24, zr + 24); else a.xcyl(cx - L / 2, cx + L / 2, cy, zr, 24, 12);
        for (let i = 0; i < v.legs; i++) { const f = i / (v.legs - 1), x = cx - L / 2 + 120 + (L - 240) * f, zt = zAt(f); a.box(x - 20, cy - 20, zp, x + 20, cy + 20, zt - 24); a.box(x - 80, cy - 80, zp, x + 80, cy + 80, zp + 12); }
        a.line(cx - L / 2, cy, cx + L / 2, cy, 'EQUIP'); a.rect(cx - L / 2 - 80, cy - 260, cx + L / 2 + 80, cy + 260, 'EQUIP-DETAIL');
      }
      a.log('Added the ' + (v.k === 'ledge' ? 'block with steel edging' : 'platform, bar and legs with base plates') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/courts', ft: true, title: 'Generic jump landing area',
    desc: (v) => `${cap(v.kind)}: ${v.pv ? 'a plant box with a back wall, two tall uprights with a cross bar on pegs and a stepped landing system with a front wedge pad' : 'two uprights on base plates with a cross bar on pegs and a thick landing mat on a base with a sloped top cushion'}, with seam lines on the top and a plan outline.`,
    vs: [['high jump, 16 x 10 ft landing', 22, 22, 108, 0, { kind: 'high jump landing', pv: false, mw: 16, ml: 10, mh: 24, bh: 72 }], ['high jump, youth 12 x 8 ft landing', 18, 18, 90, 0, { kind: 'youth high jump landing', pv: false, mw: 12, ml: 8, mh: 20, bh: 54 }],
      ['pole vault, 20 x 20 ft landing', 30, 40, 252, 0, { kind: 'pole vault landing', pv: true, mw: 20, ml: 20, mh: 38, bh: 180 }], ['pole vault, youth 16 x 16 ft landing', 26, 32, 216, 0, { kind: 'youth pole vault landing', pv: true, mw: 16, ml: 16, mh: 32, bh: 132 }]],
    build: (a, v) => {
      const { Z0, YF, YB, cx, H } = a, mw = v.mw * FT, ml = v.ml * FT, mh = v.mh * IN, bh = v.bh * IN, ux = v.pv ? 2150 : 2050; a.outline();
      const ym0 = YB - ml - 120, ym1 = YB - 120, hu = H * 0.97 - 40;
      a.box(cx - mw / 2, ym0, Z0, cx + mw / 2, ym1, Z0 + mh * 0.62); pad(a, cx - mw / 2 + 12, ym0 + 12, Z0 + mh * 0.62, cx + mw / 2 - 12, ym1 - 12, Z0 + mh); a.rect(cx - mw / 2, ym0, cx + mw / 2, ym1, 'EQUIP');
      for (let i = 1; i < 4; i++) { const x = cx - mw / 2 + (mw * i) / 4; a.box(x - 3, ym0 + 12, Z0 + mh - 8, x + 3, ym1 - 12, Z0 + mh - 4); a.line(x, ym0, x, ym1); }
      if (v.pv) { const by = ym0 - 1100; prismX(a, [[ym0, Z0], [ym0 - 700, Z0], [ym0, Z0 + mh * 0.6]], cx - mw / 2 + 300, cx + mw / 2 - 300); a.box(cx - 300, by - 20, Z0, cx + 300, by + 1000, Z0 + 14); for (const s of [-1, 1]) a.box(cx + s * 300 - (s < 0 ? 20 : 0), by, Z0, cx + s * 300 + (s > 0 ? 20 : 0), by + 1000, Z0 + 180); a.box(cx - 320, by + 980, Z0, cx + 320, by + 1000, Z0 + 300); a.rect(cx - 320, by - 20, cx + 320, by + 1000, 'EQUIP-DETAIL'); }
      const yu = ym0 - (v.pv ? 140 : 360);
      for (const s of [-1, 1]) { a.cyl(cx + s * ux, yu, Z0, Z0 + hu, 28, 10); a.box(cx + s * ux - 260, yu - 160, Z0, cx + s * ux + 260, yu + 160, Z0 + 20); a.circ(cx + s * ux, yu, 28, 'EQUIP'); a.box(cx + s * ux - 60, yu - 40, Z0 + bh - 24, cx + s * ux + 60, yu + 40, Z0 + bh); a.cyl(cx + s * ux, yu, Z0 + hu, Z0 + hu + 40, 38, 10); }
      a.xcyl(cx - ux, cx + ux, yu, Z0 + bh + 14, 15, 8);
      a.log('Added the ' + (v.pv ? 'plant box, uprights, cross bar and stepped landing pad' : 'uprights, cross bar and the landing mat') + ' (plan and 3D).');
    } }),
];
// @@COURTS_END

const EQUIP = [
  fam({ cat: 'sport/equipment', title: 'Generic archery target stand',
    desc: (v) => v.k === 'foam' ? `Foam block archery target ${v.dia} in square, 6 in thick, with painted scoring rings and a bull on the front, held on a low base frame with two uprights and a rear brace.` : v.k === 'three' ? `Three-spot archery target: a post on a base with three ${v.dia} in faces stacked in a column, each face drawn as scoring rings, a bull and a thick straw boss behind.` : `${cap(v.name)} archery target: a ${v.dia} in face of five scoring rings and a bull on a thick round boss, held on ${v.k === 'tripod' ? 'a three-leg folding tripod' : 'an A-frame with a cross bar and a rear brace'}.`,
    vs: [['round 24 in face on tripod', 48, 36, 60, 0, { k: 'tripod', name: 'round', dia: 24, zc: 40 }], ['round 18 in youth face on tripod', 44, 34, 50, 0, { k: 'tripod', name: 'youth', dia: 18, zc: 32 }], ['round 48 in face on A-frame', 84, 40, 80, 0, { k: 'frame', name: 'large round', dia: 48, zc: 36 }],
      ['foam block, 24 in', 36, 24, 44, 0, { k: 'foam', dia: 24, zc: 26 }], ['three-spot column, 16 in faces', 36, 24, 74, 0, { k: 'three', dia: 16, zc: 38 }]],
    build: (a, v) => {
      const { Z0, YF, YB, cx } = a, cy = YF / 2, R = v.dia * IN / 2, zc = Z0 + v.zc * IN; a.outline();
      const face = (x, z, r, yb) => { for (let i = 0; i < 5; i++) { const rr = r * (1 - i * 0.18); a.ycyl(yb - 6 - i * 2.5, yb - i * 2.5, x, z, rr, 28); } a.ycyl(yb - 22, yb - 12.5, x, z, r * 0.08, 14); a.circ(x, cy, r, 'EQUIP-DETAIL'); };
      if (v.k === 'foam') {
        const s = R, t = 76; a.box(cx - s, cy - t, zc - s, cx + s, cy + t, zc + s); face(cx, zc, s * 0.96, cy - t); a.rect(cx - s, cy - t, cx + s, cy + t);
        for (const x of [cx - s * 0.8, cx + s * 0.8]) { a.box(x - 18, cy - 14, Z0 + 60, x + 18, cy + 14, zc - s); a.box(x - 20, cy - 180, Z0, x + 20, cy + 180, Z0 + 40); }
        a.tube([[cx - s * 0.8, cy, Z0 + 60], [cx + s * 0.8, cy, Z0 + 60]], [15, 15], 6);
      } else if (v.k === 'three') {
        a.box(cx - 250, cy - 200, Z0, cx + 250, cy + 200, Z0 + 40); a.rect(cx - 250, cy - 200, cx + 250, cy + 200); a.cyl(cx, cy, Z0 + 40, zc + R * 2.2 + 80, 30, 10);
        for (const dz of [-R * 2.2, 0, R * 2.2]) { a.ycyl(cy - 90, cy + 25, cx, zc + dz, R * 1.02, 28); face(cx, zc + dz, R, cy - 90); }
      } else {
        const bt = 90; a.ycyl(cy - bt, cy + bt, cx, zc, R * 1.04, 32); face(cx, zc, R, cy - bt);
        if (v.k === 'tripod') {
          a.tube([[cx, cy + bt, zc - R * 0.2], [cx, cy + 420, Z0 + 20]], [14, 14], 6); for (const s of [-1, 1]) a.tube([[cx + s * R * 0.35, cy + bt, zc - R * 0.3], [cx + s * R * 1.2, cy - 250, Z0 + 20]], [14, 14], 6);
          a.tube([[cx - R * 0.5, cy + bt + 12, zc - R * 0.2], [cx + R * 0.5, cy + bt + 12, zc - R * 0.2]], [12, 12], 6);
        } else {
          for (const s of [-1, 1]) { const x = cx + s * R * 0.7; a.tube([[x, cy + bt, zc + R * 0.9], [x, cy - 350, Z0 + 20]], [16, 16], 6); a.tube([[x, cy + bt, zc + R * 0.9], [x, cy + 350, Z0 + 20]], [16, 16], 6); a.tube([[x, cy - 350, Z0 + 20], [x, cy + 350, Z0 + 20]], [16, 16], 6); }
          a.tube([[cx - R * 0.7, cy + bt, zc + R * 0.8], [cx + R * 0.7, cy + bt, zc + R * 0.8]], [16, 16], 6); a.tube([[cx - R * 0.7, cy + bt, zc - R * 0.6], [cx + R * 0.7, cy + bt, zc - R * 0.6]], [16, 16], 6);
        }
      }
      a.log('Added the ' + (v.k === 'foam' ? 'foam block, rings and base frame' : v.k === 'three' ? 'post, base and three ringed faces on bosses' : 'boss, scoring rings, bull and the ' + (v.k === 'tripod' ? 'tripod legs' : 'A-frame')) + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/equipment', title: 'Generic dartboard on wall',
    desc: (v) => `Dartboard on a wall: a round ${v.cab ? 'board in an open two-door cabinet with chalk scoring panels, ' : v.ring ? 'board with a separate catch ring surround, ' : 'board '}carrying a bull and outer bull, double and treble rings, 20 radial wires and a number ring.`,
    vs: [['board on wall plate', 22, 4, 22, 58, { cab: false, ring: false }], ['board with catch ring surround', 26, 5, 26, 56, { cab: false, ring: true }], ['board in open cabinet with chalk doors', 34, 12, 30, 54, { cab: true, ring: false }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx, W, H } = a, zc = Z0 + H / 2, yb = YB - (v.cab ? 90 : 30), R = 225; a.outline();
      a.box(cx - 270, YB - 22, zc - 270, cx + 270, YB, zc + 270);
      if (v.cab) { a.box(cx - 300, YB - 90, zc - 330, cx + 300, YB - 22, zc - 300); a.box(cx - 300, YB - 90, zc + 300, cx + 300, YB - 22, zc + 330); a.box(cx - 330, YB - 90, zc - 330, cx - 300, YB - 22, zc + 330); a.box(cx + 300, YB - 90, zc - 330, cx + 330, YB - 22, zc + 330);
        for (const s of [-1, 1]) { const x = cx + s * 330; a.box(x - (s > 0 ? 0 : 0) - 8 + s * 0, YB - 90 - 290, zc - 330, x + 8, YB - 90, zc + 330); a.box(x + s * 8, YB - 90 - 290, zc - 280, x + s * 12, YB - 90 - 20, zc + 280); a.rect(x - 8, YB - 380, x + 8, YB - 90, 'EQUIP-DETAIL'); } }
      a.ycyl(yb - 38, yb, cx, zc, R, 40); a.ycyl(yb - 42, yb - 38, cx, zc, R * 0.94, 40);
      for (const r of [6.4, 15.9, 99, 107, 162, 170]) ring(a, 'xz', cx, yb - 42, zc, r, 1.6, r < 20 ? 14 : 48, 4);
      for (let i = 0; i < 20; i++) { const t = ((i + 0.5) * 18 * PI) / 180; a.tube([[cx + 16 * m.cos(t), yb - 44, zc + 16 * m.sin(t)], [cx + 170 * m.cos(t), yb - 44, zc + 170 * m.sin(t)]], [1.4, 1.4], 4); }
      ring(a, 'xz', cx, yb - 20, zc, R * 1.0, 6, 40, 4);
      if (v.ring) ring(a, 'xz', cx, yb - 22, zc, 255, 22, 40, 6);
      a.circ(cx, (YF + YB) / 2, R, 'EQUIP-DETAIL'); a.log('Added the backing plate, board, bull, rings, wires' + (v.cab ? ', cabinet frame and chalk doors' : v.ring ? ' and the catch ring' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/equipment', title: 'Generic fencing mask on stand',
    desc: (v) => `${cap(v.kind)} fencing mask on a round display stand: a rounded head shell with a mesh of ${v.mer} vertical and ${v.par} ring wires across the front, ${v.sab ? 'a large wire-mesh bib collar, a head strap band and a cord clip' : 'a short padded bib collar and a head strap band'}.`,
    vs: [['foil', 12, 12, 17, 0, { kind: 'foil', mer: 10, par: 4, sab: false }], ['epee', 12, 12, 17, 0, { kind: 'epee', mer: 8, par: 3, sab: false }], ['sabre', 13, 13, 18, 0, { kind: 'sabre', mer: 12, par: 5, sab: true }]],
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, cz = Z0 + 300, rx = 110, ry = 125, rz = 135; a.outline();
      a.cyl(cx, cy, Z0, Z0 + 12, 130, 20); a.circ(cx, cy, 130, 'EQUIP-DETAIL'); a.cyl(cx, cy, Z0 + 12, cz - 130, 14, 10);
      a.ell(cx, cy + ry * 0.5, cz, rx * 0.98, ry * 0.55, rz * 0.98, 14, 8);
      const P = (th, ph) => [cx + rx * m.sin(th) * m.cos(ph), cy - ry * m.cos(th), cz + rz * m.sin(th) * m.sin(ph)];
      for (let i = 0; i < v.mer; i++) { const ph = (i / v.mer) * 2 * PI, p = []; for (let j = 0; j <= 6; j++) p.push(P(0.12 + (PI / 2 - 0.12) * (j / 6), ph)); a.tube(p, p.map(() => 2), 4); }
      for (let k = 1; k <= v.par; k++) { const th = (PI / 2) * (k / (v.par + 0.4)), p = []; for (let j = 0; j <= 20; j++) p.push(P(th, (j / 20) * 2 * PI)); a.tube(p, p.map(() => 2), 4); }
      ring(a, 'xz', cx, cy + ry * 0.25, cz + rz * 0.1, rx * 1.0, 8, 24, 4); a.cone(cx, cy + 10, cz - rz - (v.sab ? 80 : 20), cz - rz * 0.7, v.sab ? 150 : 130, rx * 0.9, 20);
      if (v.sab) { for (let i = 0; i < 10; i++) { const t = (i / 10) * 2 * PI; a.tube([[cx + 150 * m.cos(t), cy + 10 + 150 * m.sin(t) * 0.8, cz - rz - 80], [cx + rx * 0.9 * m.cos(t), cy + 10 + rx * 0.9 * m.sin(t) * 0.8, cz - rz * 0.7]], [1.6, 1.6], 4); } a.box(cx - 25, cy + ry * 0.8, cz - rz * 0.9, cx + 25, cy + ry * 0.8 + 30, cz - rz * 0.5); }
      a.log('Added the stand, head shell, front mesh wires, strap band and ' + (v.sab ? 'the wire-mesh bib collar and cord clip' : 'bib collar') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/equipment', title: 'Generic boxing glove pair',
    desc: (v) => `Pair of ${v.oz} oz boxing gloves resting side by side on the floor: each with a padded fist, a separate thumb, a wrist cuff and a hook-and-loop strap across the cuff.`,
    vs: [['junior, 6 oz', 12, 13, 6, 0, { s: 0.8, oz: 6 }], ['training, 10 oz', 15, 15, 6, 0, { s: 1, oz: 10 }], ['bag work, 14 oz', 17, 17, 7, 0, { s: 1.1, oz: 14 }], ['sparring, 16 oz', 18, 18, 8, 0, { s: 1.2, oz: 16 }]],
    build: (a, v) => {
      const { Z0, YF, cx } = a, s = v.s; a.outline();
      for (const e of [-1, 1]) {
        const x = cx + e * 95 * s, y = YF + 30 + 100 * s, z = Z0 + 72 * s;
        a.ell(x, y, z, 78 * s, 100 * s, 72 * s, 16, 10); a.ell(x - e * 6 * s, y - 20 * s, z + 8 * s, 74 * s, 92 * s, 66 * s, 12, 8);
        a.ell(x + e * 64 * s, y - 40 * s, z - 28 * s, 30 * s, 62 * s, 32 * s, 10, 6);
        a.cone(x, y + 80 * s, z, z, 1, 1, 4); a.tube([[x, y + 70 * s, z], [x, y + 230 * s, z]], [58 * s, 52 * s], 14);
        a.box(x - 58 * s, y + 140 * s, z + 46 * s, x + 58 * s, y + 195 * s, z + 60 * s); a.box(x - 60 * s, y + 140 * s, z + 40 * s, x - 56 * s, y + 195 * s, z + 62 * s);
        a.ellp(x, y, 78 * s, 100 * s, 'EQUIP'); a.rect(x - 52 * s, y + 70 * s, x + 52 * s, y + 230 * s, 'EQUIP-DETAIL');
      }
      a.log('Added both padded fists, thumbs, wrist cuffs and the hook-and-loop straps (plan and 3D).');
    } }),

  fam({ cat: 'sport/equipment', title: 'Generic foosball table',
    desc: (v) => `Foosball table ${v.L} in long: a cabinet with a rim, a flat playfield, a goal slot and ball chute at each end, eight cross rods with ${v.fig} men in the usual rows of 3, 3, 2, 5, 5, 2, 3 and 3, a grip on each rod end and ${v.leg ? 'four straight legs with levelling feet' : 'short corner feet for tabletop use'}.`,
    vs: [['home size, 48 in', 50, 54, 35, 0, { L: 48, Wd: 26, fig: 22, leg: true, zt: 29 }], ['tournament size, 56 in', 58, 58, 36, 0, { L: 56, Wd: 30, fig: 22, leg: true, zt: 30 }], ['tabletop compact, 32 in', 34, 42, 16, 0, { L: 32, Wd: 18, fig: 22, leg: false, zt: 8 }], ['pub table, 60 in', 62, 62, 37, 0, { L: 60, Wd: 31, fig: 22, leg: true, zt: 31 }]],
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, L = v.L * IN, Wd = v.Wd * IN, zt = Z0 + v.zt * IN, x0 = cx - L / 2, hw = Wd / 2; a.outline();
      a.box(x0, cy - hw, zt - 90, x0 + L, cy + hw, zt - 20); a.rect(x0, cy - hw, x0 + L, cy + hw, 'EQUIP');
      for (const e of [0, 1]) { const x = e ? x0 + L - 46 : x0; a.box(x, cy - hw, zt - 20, x + 46, cy - 70, zt + 55); a.box(x, cy + 70, zt - 20, x + 46, cy + hw, zt + 55); a.box(x, cy - 70, zt - 20, x + 46, cy + 70, zt + 8); a.box(x, cy - 60, zt - 130, x + 46, cy + 60, zt - 20); }
      a.box(x0 + 46, cy - hw, zt - 20, x0 + L - 46, cy - hw + 46, zt + 55); a.box(x0 + 46, cy + hw - 46, zt - 20, x0 + L - 46, cy + hw, zt + 55);
      a.box(x0 + 46, cy - hw + 46, zt - 20, x0 + L - 46, cy + hw - 46, zt - 14); a.line(cx, cy - hw, cx, cy + hw, 'EQUIP-DETAIL'); a.circ(cx, cy, hw * 0.25, 'EQUIP-DETAIL');
      const n = [3, 3, 2, 5, 5, 2, 3, 3], sp = [0.27, 0.27, 0.45, 0.17, 0.17, 0.45, 0.27, 0.27], inner = L - 92, pr = v.leg ? 230 : 160;
      for (let i = 0; i < 8; i++) {
        const x = x0 + 46 + inner * ((i + 0.5) / 8), zr = zt + 22, yy0 = cy - hw - pr, yy1 = cy + hw + pr, dir = i % 2 ? 1 : -1;
        a.ycyl(yy0, yy1, x, zr, 7.5, 8); a.ycyl(dir > 0 ? yy1 : yy0, dir > 0 ? yy1 + 110 : yy0 - 110, x, zr, 17, 10); a.ycyl(dir > 0 ? yy1 + 110 : yy0 - 125, dir > 0 ? yy1 + 125 : yy0 - 110, x, zr, 21, 10);
        for (let k = 0; k < n[i]; k++) { const y = cy + (k - (n[i] - 1) / 2) * hw * 2 * sp[i]; a.box(x - 19, y - 14, zr - 55, x + 19, y + 14, zr + 12); a.ell(x, y, zr + 28, 13, 13, 13, 6, 4); a.box(x - 22, y - 12, zt - 18, x + 22, y + 12, zt - 14 + 3); }
      }
      const lz = v.leg ? zt - 90 : 0; if (v.leg) for (const [x, y] of [[x0 + 60, cy - hw + 20], [x0 + L - 60, cy - hw + 20], [x0 + 60, cy + hw - 20], [x0 + L - 60, cy + hw - 20]]) { a.box(x - 45, y - 45, Z0 + 14, x + 45, y + 45, zt - 90); a.cyl(x, y, Z0, Z0 + 14, 38, 10); }
      else for (const [x, y] of [[x0 + 50, cy - hw + 30], [x0 + L - 50, cy - hw + 30], [x0 + 50, cy + hw - 30], [x0 + L - 50, cy + hw - 30]]) a.cyl(x, y, Z0, zt - 90, 26, 10);
      a.log('Added the cabinet and rim, playfield, goal slots and chutes, eight rods with their men, grips and ' + (v.leg ? 'legs' : 'feet') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/equipment', title: 'Generic air hockey table',
    desc: (v) => `Air hockey table ${v.L} in long: a ${v.cab} cabinet with a rim and a goal gap at each end, a slotted playfield with centre line and circle, a blower housing, two handle paddles and a puck${v.sb ? ', and a scoreboard bar on the near rail' : ''}.`,
    vs: [['family size, 84 in', 90, 44, 34, 0, { L: 84, Wd: 42, zt: 31, cab: 'wood-style', sb: false }], ['tournament size, 96 in with scoreboard', 100, 54, 38, 0, { L: 96, Wd: 48, zt: 31, cab: 'heavy', sb: true }], ['tabletop mini, 48 in', 52, 28, 14, 0, { L: 48, Wd: 26, zt: 6, cab: 'light', sb: false }]],
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, L = v.L * IN, Wd = v.Wd * IN, zt = Z0 + v.zt * IN, hw = Wd / 2, x0 = cx - L / 2; a.outline();
      a.box(x0 + 40, cy - hw + 40, zt - 170, x0 + L - 40, cy + hw - 40, zt - 20); a.box(x0, cy - hw, zt - 30, x0 + L, cy + hw, zt - 6);
      const rh = 60, gh = 150; for (const y of [cy - hw, cy + hw - 50]) a.box(x0, y, zt - 6, x0 + L, y + 50, zt + rh);
      for (const x of [x0, x0 + L - 50]) { a.box(x, cy - hw + 50, zt - 6, x + 50, cy - gh, zt + rh); a.box(x, cy + gh, zt - 6, x + 50, cy + hw - 50, zt + rh); }
      for (let i = 1; i < 12; i++) { const x = x0 + 60 + ((L - 120) * i) / 12; a.line(x, cy - hw + 50, x, cy + hw - 50, 'EQUIP-DETAIL'); }
      a.line(cx, cy - hw, cx, cy + hw); a.circ(cx, cy, hw * 0.18, 'EQUIP-DETAIL'); for (const e of [-1, 1]) a.arc(cx + e * (L / 2 - 50), cy, gh * 1.3, e < 0 ? -90 : 90, e < 0 ? 90 : 270, 'EQUIP-DETAIL');
      a.box(x0 + 40, cy + hw * 0.25, zt - 260 > Z0 ? Z0 + 150 : zt - 170, x0 + 260, cy + hw - 40, zt - 170);
      const lg = zt - 170; if (v.zt > 10) for (const [x, y] of [[x0 + 90, cy - hw + 90], [x0 + L - 90, cy - hw + 90], [x0 + 90, cy + hw - 90], [x0 + L - 90, cy + hw - 90]]) { a.box(x - 40, y - 40, Z0 + 14, x + 40, y + 40, lg); a.cyl(x, y, Z0, Z0 + 14, 36, 10); } else for (const [x, y] of [[x0 + 60, cy - hw + 60], [x0 + L - 60, cy - hw + 60], [x0 + 60, cy + hw - 60], [x0 + L - 60, cy + hw - 60]]) a.cyl(x, y, Z0, lg, 28, 10);
      if (v.sb) { a.box(cx - 350, cy - hw + 10, zt + rh, cx + 350, cy - hw + 50, zt + 190); a.box(cx - 340, cy - hw + 8, zt + 70, cx + 340, cy - hw + 10, zt + 180); }
      for (const [x, y] of [[x0 + 300, cy + 60], [cx + 500, cy - 80]]) { a.cyl(x, y, zt - 6, zt + 6, 55, 16); a.cyl(x, y, zt + 6, zt + 70, 20, 10); a.ell(x, y, zt + 80, 28, 28, 18, 8, 5); a.circ(x, y, 55, 'EQUIP'); }
      a.cyl(cx - 120, cy - 40, zt - 6, zt + 2, 38, 14); a.log('Added the cabinet, rim with goal gaps, slotted playfield, blower, legs, two paddles and a puck' + (v.sb ? ' and the scoreboard bar' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/equipment', title: 'Generic trampoline',
    desc: (v) => v.rect ? `Rectangular trampoline 7 x 10 ft: a steel tube frame, a taut mat, ${v.sp} springs around the edge, a padded frame cover and six legs with ground bars.` : `Round trampoline ${v.dia} ft across: a steel ring frame, a taut mat with ${v.sp} springs around the edge, a padded cover over the springs and ${v.legs} legs joined by ground bars${v.enc ? ', with an enclosure of ' + v.pl + ' poles, a top ring and net strands from the ring to the frame' : ''}.`,
    vs: [['round 8 ft', 104, 104, 40, 0, { dia: 8, sp: 36, legs: 4, zf: 31, enc: false, rect: false }], ['round 10 ft with enclosure', 124, 124, 120, 0, { dia: 10, sp: 48, legs: 6, zf: 33, enc: true, pl: 6, rect: false }], ['round 12 ft with enclosure', 148, 148, 122, 0, { dia: 12, sp: 60, legs: 6, zf: 34, enc: true, pl: 6, rect: false }], ['round 14 ft with enclosure', 172, 172, 126, 0, { dia: 14, sp: 72, legs: 8, zf: 36, enc: true, pl: 8, rect: false }], ['rectangular 7 x 10 ft', 124, 92, 42, 0, { sp: 56, rect: true, zf: 32 }]],
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, zf = Z0 + v.zf * IN; a.outline();
      if (v.rect) {
        const hx = 1524, hy = 1067, pts = (o) => [[cx - hx + o, cy - hy + o, zf], [cx + hx - o, cy - hy + o, zf], [cx + hx - o, cy + hy - o, zf], [cx - hx + o, cy + hy - o, zf], [cx - hx + o, cy - hy + o, zf]];
        a.tube(pts(0), pts(0).map(() => 22), 8); a.tube(pts(60), pts(60).map(() => 55), 8); a.box(cx - hx + 220, cy - hy + 220, zf - 60, cx + hx - 220, cy + hy - 220, zf - 50);
        const edge = [[cx - hx + 220, cy - hy + 220], [cx + hx - 220, cy - hy + 220], [cx + hx - 220, cy + hy - 220], [cx - hx + 220, cy + hy - 220]];
        for (let i = 0; i < v.sp; i++) { const f = i / v.sp * 4, e = m.floor(f), u = f - e, p = edge[e % 4], q = edge[(e + 1) % 4], bx = p[0] + (q[0] - p[0]) * u, by = p[1] + (q[1] - p[1]) * u, ox = (e % 2 ? (e === 1 ? 1 : -1) : 0) * 200, oy = (e % 2 ? 0 : (e === 0 ? -1 : 1)) * 200; a.tube([[bx, by, zf - 55], [bx + ox, by + oy, zf]], [3, 3], 4); }
        for (const [x, y] of [[-hx + 100, -hy + 100], [0, -hy + 100], [hx - 100, -hy + 100], [-hx + 100, hy - 100], [0, hy - 100], [hx - 100, hy - 100]]) a.tube([[cx + x, cy + y, zf], [cx + x * 1.04, cy + y * 1.1, Z0]], [20, 20], 6);
        a.tube([[cx - hx - 60, cy - hy - 90, Z0 + 14], [cx + hx + 60, cy - hy - 90, Z0 + 14]], [18, 18], 6); a.tube([[cx - hx - 60, cy + hy + 90, Z0 + 14], [cx + hx + 60, cy + hy + 90, Z0 + 14]], [18, 18], 6); a.rect(cx - hx + 220, cy - hy + 220, cx + hx - 220, cy + hy - 220, 'EQUIP-DETAIL');
      } else {
        const Rf = v.dia * FT / 2, Rm = Rf - 230; ring(a, 'xy', cx, cy, zf, Rf, 22, 48, 6); ring(a, 'xy', cx, cy, zf + 10, Rf - 110, 55, 48, 6); a.cyl(cx, cy, zf - 60, zf - 50, Rm, 36); a.circ(cx, cy, Rm, 'EQUIP-DETAIL');
        for (let i = 0; i < v.sp; i++) { const t = (i / v.sp) * 2 * PI; a.tube([[cx + Rm * m.cos(t), cy + Rm * m.sin(t), zf - 55], [cx + (Rf - 35) * m.cos(t), cy + (Rf - 35) * m.sin(t), zf]], [3, 3], 4); }
        const lp = []; for (let i = 0; i < v.legs; i++) { const t = (i / v.legs) * 2 * PI + PI / v.legs; lp.push([cx + (Rf + 120) * m.cos(t), cy + (Rf + 120) * m.sin(t)]); a.tube([[cx + Rf * m.cos(t), cy + Rf * m.sin(t), zf], [cx + (Rf + 120) * m.cos(t), cy + (Rf + 120) * m.sin(t), Z0 + 14]], [19, 19], 6); }
        for (let i = 0; i < v.legs; i += 2) a.tube([[...lp[i], Z0 + 14], [...lp[(i + 1) % v.legs], Z0 + 14]], [17, 17], 6);
        if (v.enc) { const zt = Z0 + 3000, Rp = Rf - 60, po = [];
          for (let i = 0; i < v.pl; i++) { const t = (i / v.pl) * 2 * PI; po.push(t); a.tube([[cx + Rp * m.cos(t), cy + Rp * m.sin(t), zf], [cx + Rp * m.cos(t), cy + Rp * m.sin(t), zt]], [20, 20], 6); a.cyl(cx + Rp * m.cos(t), cy + Rp * m.sin(t), zf, zf + 700, 34, 8); }
          ring(a, 'xy', cx, cy, zt, Rp, 12, 40, 4); const NS = v.pl * 6; for (let i = 0; i < NS; i++) { const t = (i / NS) * 2 * PI; a.tube([[cx + Rp * m.cos(t), cy + Rp * m.sin(t), zf + 700], [cx + Rp * m.cos(t), cy + Rp * m.sin(t), zt]], [1.8, 1.8], 4); }
          for (const z of [zf + 1200, zf + 1900]) ring(a, 'xy', cx, cy, z, Rp, 1.8, 36, 4); }
      }
      a.log('Added the frame, mat, springs, padded cover and legs with ground bars' + (v.enc ? ', and the enclosure poles, ring and net' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/equipment', title: 'Generic tackle bag and shield',
    desc: (v) => v.k === 'shield' ? `Hand tackle shield ${v.hh} in tall: a thick padded face leaned back on two support feet and a prop leg, with two hand straps on the back.` : v.k === 'man' ? `Tackle dummy ${v.hh} in tall: a weighted round base, a padded body with strap bands, shoulders, a neck and a rounded head.` : `Free-standing tackle bag ${v.hh} in tall: a weighted round base with a fill cap and a padded cylinder with two strap bands and a domed top.`,
    vs: [['free-standing bag, 60 in', 40, 40, 64, 0, { k: 'bag', hh: 60, R: 190 }], ['free-standing bag, 48 in', 36, 36, 52, 0, { k: 'bag', hh: 48, R: 170 }], ['dummy with head, 66 in', 42, 42, 70, 0, { k: 'man', hh: 66, R: 185 }], ['hand shield, 30 in', 28, 30, 31, 0, { k: 'shield', hh: 30 }]],
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, H = v.hh * IN; a.outline();
      if (v.k === 'shield') {
        const W2 = 330, yf = YF + 160, th = 110, lean = 280; prismX(a, [[yf, Z0 + 60], [yf + th, Z0 + 60], [yf + th + lean, Z0 + 60 + H], [yf + lean, Z0 + 60 + H]], cx - W2, cx + W2);
        prismX(a, [[yf + 8, Z0 + 70], [yf + th - 8, Z0 + 70], [yf + th + lean - 8, Z0 + 52 + H], [yf + lean + 8, Z0 + 52 + H]], cx - W2 - 12, cx + W2 + 12);
        for (const s of [-1, 1]) { a.box(cx + s * 220 - 40, yf - 10, Z0, cx + s * 220 + 40, yf + 140, Z0 + 60); const f = 0.55; a.tube([[cx + s * 220, yf + th + lean * f - 6, Z0 + 60 + H * (f - 0.15)], [cx + s * 220, yf + th + lean * f + 90, Z0 + 60 + H * (f - 0.15)], [cx + s * 220, yf + th + lean * f + 90, Z0 + 60 + H * (f + 0.12)], [cx + s * 220, yf + th + lean * f - 6, Z0 + 60 + H * (f + 0.12)]], [7, 7, 7, 7], 6); }
        a.tube([[cx, yf + th + lean * 0.6, Z0 + 60 + H * 0.5], [cx, a.YB - 60, Z0]], [14, 14], 6); a.rect(cx - W2, yf, cx + W2, yf + th + lean, 'EQUIP-DETAIL');
      } else {
        const R = v.R, zb = Z0 + 120; a.cyl(cx, cy, Z0, Z0 + 110, R * 1.9, 28); a.cyl(cx, cy, Z0 + 110, Z0 + 125, R * 1.4, 24); a.circ(cx, cy, R * 1.9, 'EQUIP'); a.cyl(cx + R * 1.3, cy, Z0 + 110, Z0 + 150, 30, 10);
        const L = H - 125, prof = v.k === 'bag' ? [[zb, R * 0.96], [zb + L * 0.05, R], [zb + L * 0.9, R], [zb + L * 0.97, R * 0.8], [zb + L, R * 0.35]] : [[zb, R], [zb + L * 0.5, R], [zb + L * 0.62, R * 1.12], [zb + L * 0.72, R * 0.95], [zb + L * 0.79, R * 0.42], [zb + L * 0.83, R * 0.4], [zb + L * 0.87, R * 0.62], [zb + L * 0.95, R * 0.6], [zb + L, R * 0.25]];
        lathe(a, cx, cy, prof, 24); for (const f of v.k === 'bag' ? [0.3, 0.62] : [0.2, 0.42]) ring(a, 'xy', cx, cy, zb + L * f, R, 4, 24, 4); a.circ(cx, cy, R, 'EQUIP-DETAIL');
      }
      a.log('Added the ' + (v.k === 'shield' ? 'padded face, support feet, prop leg and hand straps' : 'weighted base, padded body and strap bands') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/equipment', title: 'Generic kick scooter',
    desc: (v) => `${cap(v.kind)} kick scooter: a flat deck with grip tape lines, a rear mudguard brake, a front fork with a ${v.wr * 2 / IN > 7 ? 'large' : 'small'} wheel and a rear wheel, a raked stem with a fold clamp and a T-bar with two grips${v.wide ? ' and a wide stunt bar' : ''}.`,
    vs: [['kids, 6 in wheels', 15, 30, 32, 0, { kind: 'kids', wr: 76, dl: 380, bar: 340, hb: 30, wide: false }], ['adult, 8 in wheels', 20, 40, 40, 0, { kind: 'adult', wr: 100, dl: 540, bar: 480, hb: 38, wide: false }], ['stunt, 4.5 in wheels', 22, 36, 34, 0, { kind: 'stunt', wr: 57, dl: 500, bar: 540, hb: 32, wide: true }]],
    build: (a, v) => {
      const { Z0, YF, YB, cx } = a, R = v.wr, zw = Z0 + R, yfw = YF + R + 30, yrw = YB - R - 30; a.outline();
      wheelYZ(a, cx, yfw, zw, R, R * 0.28, 5, 8); wheelYZ(a, cx, yrw, zw, R * 0.9, R * 0.25, 5, 8);
      const dz = Z0 + R * 0.9 + 40; a.box(cx - 64, yfw + R * 0.8, dz, cx + 64, yrw - R * 0.7, dz + 24); a.rect(cx - 64, yfw + R * 0.8, cx + 64, yrw - R * 0.7, 'EQUIP');
      for (let i = 1; i < 6; i++) a.line(cx - 55, yfw + R * 0.8 + ((yrw - yfw - R * 1.5) * i) / 6, cx + 55, yfw + R * 0.8 + ((yrw - yfw - R * 1.5) * i) / 6, 'EQUIP-DETAIL');
      a.box(cx - 46, yrw - R * 0.8, dz + 24, cx + 46, yrw + R * 0.55, dz + 34); a.box(cx - 56, yrw - R * 0.9, zw + R * 0.9, cx + 56, yrw + R * 0.9, zw + R * 0.9 + 14);
      const yb = yfw + R * 0.7, zb = zw + 90, yt = yb + (v.hb * IN - zb + Z0) * 0.22, zt = Z0 + v.hb * IN; for (const s of [-1, 1]) a.tube([[cx + s * (R * 0.34 + 16), yfw, zw], [cx + s * 18, yb, zb]], [8, 8], 6);
      a.tube([[cx, yb, zb], [cx, yt, zt]], [14, 14], 8); a.cyl(cx, yb + (yt - yb) * 0.25, zb + (zt - zb) * 0.25 - 40, zb + (zt - zb) * 0.25 + 40, 24, 8);
      a.xcyl(cx - v.bar / 2, cx + v.bar / 2, yt, zt, 11, 8); for (const s of [-1, 1]) a.xcyl(cx + s * (v.bar / 2 - 90), cx + s * v.bar / 2, yt, zt, 17, 8);
      if (v.wide) { a.tube([[cx - v.bar / 2, yt, zt], [cx - v.bar / 2 + 8, yt, zt - 90]], [9, 9], 6); a.tube([[cx + v.bar / 2, yt, zt], [cx + v.bar / 2 - 8, yt, zt - 90]], [9, 9], 6); }
      a.line(cx, yfw, cx, yt, 'EQUIP-DETAIL'); a.log('Added both wheels, the deck with grip lines, mudguard brake, fork, raked stem with clamp and the T-bar with grips (plan and 3D).');
    } }),

  fam({ cat: 'sport/equipment', title: 'Generic snowshoe pair on wall rack',
    desc: (v) => `Pair of ${v.kind} snowshoes ${v.L} in long hung on a wall board: each a tear-drop tube frame with a stretched deck, two cross tubes, ${v.crampon ? 'a steel crampon and a heel lift bar under the foot, ' : 'a pivoting foot strap plate, '}a three-strap binding and a hook peg holding it by the toe.`,
    vs: [['trail, 25 in', 20, 4, 30, 0, { kind: 'trail', L: 25, Wd: 8.5, crampon: false }], ['mountaineering, 22 in', 18, 4, 27, 0, { kind: 'mountaineering', L: 22, Wd: 7.5, crampon: true }], ['racing, 20 in', 14, 4, 24, 0, { kind: 'racing', L: 20, Wd: 6, crampon: false }]],
    build: (a, v) => {
      const { Z0, YF, YB, cx, X0, X1 } = a, L = v.L * IN, Wd = v.Wd * IN, yy = YB - 70; a.outline(); a.box(X0, YB - 28, Z0, X1, YB, Z0 + a.H);
      for (const e of [-1, 1]) {
        const x = cx + e * (Wd / 2 + 28), zc = Z0 + 40 + L / 2, pts = [];
        for (let i = 0; i < 24; i++) { const t = (i / 24) * 2 * PI, s2 = m.sin(t), rxe = (Wd / 2) * (0.62 + 0.38 * (s2 + 1) / 2); pts.push([m.cos(t) * rxe, (L / 2) * s2]); }
        prismY(a, pts.map(([px, pz]) => [x + px * 0.97, zc + pz * 0.97]), yy - 3, yy + 3); const loop = pts.map(([px, pz]) => [x + px, yy, zc + pz]); loop.push(loop[0]); a.tube(loop, loop.map(() => 9), 6);
        for (const f of [0.25, -0.35]) { const w2 = (Wd / 2) * (0.62 + 0.38 * (f + 1) / 2); a.tube([[x - w2, yy - 4, zc + (L / 2) * f], [x + w2, yy - 4, zc + (L / 2) * f]], [6, 6], 5); }
        a.box(x - 60, yy - 40, zc - 20, x + 60, yy - 2, zc + 40); for (const dz of [-6, 18, 52]) a.tube([[x - 70, yy - 42, zc + dz], [x + 70, yy - 42, zc + dz]], [4, 4], 4);
        if (v.crampon) { a.box(x - 50, yy + 3, zc - 30, x + 50, yy + 14, zc + 20); for (let i = 0; i < 4; i++) a.box(x - 40 + i * 24, yy + 14, zc - 24, x - 34 + i * 24, yy + 30, zc - 12); a.tube([[x - 30, yy - 42, zc - 20], [x - 30, yy - 60, zc - 90], [x + 30, yy - 60, zc - 90], [x + 30, yy - 42, zc - 20]], [4, 4, 4, 4], 4); }
        a.cyl(x, YB - 28, zc + L / 2 * 0.0 + L / 2 + 14, zc + L / 2 + 14 + 0.1, 1, 4); a.ycyl(YB - 80, YB - 28, x, zc + L / 2 + 22, 10, 8); a.rect(x - Wd / 2, YB - 70, x + Wd / 2, YB - 28, 'EQUIP-DETAIL');
      }
      a.log('Added the wall board, both tear-drop frames with decks, cross tubes, bindings' + (v.crampon ? ', crampons' : '') + ' and hook pegs (plan and 3D).');
    } }),

  fam({ cat: 'sport/equipment', title: 'Generic ball pitching machine',
    desc: (v) => v.k === 'arm' ? `Arm pitching machine: a wheeled steel cart with a motor housing, a throwing arm with a ball cup on a vertical pivot, a ball hopper above and a power cable box.` : v.k === 'single' ? `Single-wheel pitching machine: a folding tripod, a motor housing carrying one feed wheel with a curved shoe, a ball tube to the front and a ball hopper.` : `Two-wheel pitching machine: a wheeled tripod base, a motor housing with two side-by-side feed wheels, a ball chute from a hopper and a front barrel.`,
    vs: [['two-wheel on wheeled tripod', 36, 44, 52, 0, { k: 'two' }], ['arm machine on cart', 32, 48, 66, 0, { k: 'arm' }], ['single wheel on tripod', 34, 40, 54, 0, { k: 'single' }]],
    build: (a, v) => {
      const { Z0, YF, YB, cx } = a, cy = YF / 2; a.outline(); const zb = Z0 + 560;
      if (v.k === 'arm') {
        a.box(cx - 300, cy - 100, Z0 + 140, cx + 300, cy + 450, Z0 + 190); a.rect(cx - 300, cy - 100, cx + 300, cy + 450); for (const [x, y] of [[-260, -60], [260, -60], [-260, 410], [260, 410]]) { a.xcyl(cx + x - 14, cx + x + 14, cy + y, Z0 + 70, 70, 12); a.box(cx + x - 12, cy + y - 12, Z0 + 70, cx + x + 12, cy + y + 12, Z0 + 140); }
        a.box(cx - 180, cy + 100, Z0 + 190, cx + 180, cy + 450, Z0 + 640); a.cyl(cx, cy + 100, Z0 + 640, Z0 + 840, 60, 14); a.cyl(cx, cy + 100, Z0 + 840, Z0 + 870, 90, 16);
        a.tube([[cx, cy + 100, Z0 + 850], [cx, cy - 330, Z0 + 850]], [26, 22], 8); a.cyl(cx, cy - 330, Z0 + 850, Z0 + 920, 60, 12); a.cyl(cx, cy - 330, Z0 + 920, Z0 + 940, 74, 12);
        a.box(cx - 230, cy + 330, Z0 + 640, cx + 230, cy + 560 > 0 ? cy + 440 : cy + 440, Z0 + 700); a.circ(cx, cy + 100, 90, 'EQUIP-DETAIL'); a.box(cx + 100, cy + 440, Z0 + 300, cx + 200, cy + 520, Z0 + 380);
        a.cone(cx, cy + 270, Z0 + 700, Z0 + 1180, 150, 290, 16);
      } else {
        a.cyl(cx, cy + 100, Z0 + 520, Z0 + 600, 90, 12); for (let i = 0; i < 3; i++) { const t = (i / 3) * 2 * PI + PI / 2, gx = cx + 420 * m.cos(t), gy = cy + 100 + 420 * m.sin(t); a.tube([[cx, cy + 100, Z0 + 540], [gx, gy, Z0 + 40]], [15, 15], 6); if (v.k === 'two') { a.xcyl(gx - 14, gx + 14, gy, Z0 + 40, 40, 10); } else a.cyl(gx, gy, Z0, Z0 + 40, 36, 10); a.circ(gx, gy, 30, 'EQUIP-DETAIL'); }
        a.box(cx - 200, cy - 80, zb, cx + 200, cy + 300, zb + 300);
        if (v.k === 'two') { for (const s of [-1, 1]) { a.cyl(cx + s * 95, cy - 120, zb + 80, zb + 220, 95, 24); a.circ(cx + s * 95, cy - 120, 95, 'EQUIP-DETAIL'); } a.box(cx - 100, cy - 330, zb + 100, cx + 100, cy - 80, zb + 200); a.box(cx - 110, cy - 330, zb + 100, cx - 90, cy - 80, zb + 230); a.box(cx + 90, cy - 330, zb + 100, cx + 110, cy - 80, zb + 230); }
        else { a.cyl(cx, cy - 100, zb + 80, zb + 240, 125, 24); a.circ(cx, cy - 100, 125, 'EQUIP-DETAIL'); a.box(cx - 110, cy - 330, zb + 20, cx + 110, cy - 110, zb + 90); a.tube([[cx, cy - 80, zb + 160], [cx, cy - 400, zb + 160]], [56, 56], 10); }
        a.cone(cx, cy + 180, zb + 300, zb + 780, 120, 280, 16); a.box(cx - 150, cy + 130, zb + 300, cx + 150, cy + 250, zb + 340);
      }
      a.log('Added the ' + (v.k === 'arm' ? 'cart, motor housing, arm with cup and hopper' : 'tripod, motor housing, feed wheel' + (v.k === 'two' ? 's' : ' and shoe') + ', chute and hopper') + ' (plan and 3D).');
    } }),
];
// @@EQUIP_END

const FIT = [
  fam({ cat: 'sport/fitness', title: 'Generic selectorized press machine',
    desc: (v) => `Selectorized ${v.kind}: two floor skid rails, a seat with a back pad, ${v.k === 'row' ? 'a chest pad on a post, two foot plates and a pair of pull handles on a front bar' : 'two pivoting arms with grip handles ' + (v.k === 'shoulder' ? 'at head height' : 'at chest height')}, two upright guide posts, a top pulley and a back weight stack of ${v.n} plates with a selector pin.`,
    vs: [['chest press', 48, 66, 80, 0, { k: 'chest', kind: 'chest press', n: 12 }], ['shoulder press', 48, 66, 84, 0, { k: 'shoulder', kind: 'shoulder press', n: 12 }], ['seated row', 44, 72, 80, 0, { k: 'row', kind: 'seated row', n: 14 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx } = a; a.outline();
      for (const s of [-1, 1]) { a.box(cx + s * 380 - 30, YF + 30, Z0, cx + s * 380 + 30, YB - 30, Z0 + 60); a.box(cx + s * 380 - 30, YB - 560, Z0 + 60, cx + s * 380 + 30, YB - 500, Z0 + a.H - 100); }
      a.box(cx - 380, YB - 560, Z0 + a.H - 140, cx + 380, YB - 500, Z0 + a.H - 100); a.box(cx - 380, YB - 90, Z0, cx + 380, YB - 30, Z0 + 60);
      wstack(a, cx, YB - 330, Z0 + 70, 380, 380, v.n, 38, 8, 3); a.xcyl(cx - 60, cx + 60, YB - 330, Z0 + a.H - 90, 60, 14);
      const ys = YB - 780, zs = Z0 + 470; a.box(cx - 220, ys - 200, zs - 40, cx + 220, ys + 200, zs); a.box(cx - 40, ys - 60, Z0 + 60, cx + 40, ys + 60, zs - 40); a.rect(cx - 220, ys - 200, cx + 220, ys + 200, 'EQUIP-DETAIL');
      prismX(a, [[ys + 190, zs], [ys + 300, zs], [ys + 340, zs + 600], [ys + 230, zs + 600]], cx - 190, cx + 190);
      for (const s of [-1, 1]) {
        if (v.k === 'chest') { a.tube([[cx + s * 340, ys + 270, zs + 420], [cx + s * 380, ys - 240, zs + 420]], [18, 18], 6); a.ycyl(ys - 360, ys - 220, cx + s * 380, zs + 420, 22, 10); }
        else if (v.k === 'shoulder') { a.tube([[cx + s * 360, ys + 300, zs + 500], [cx + s * 420, ys - 120, zs + 640], [cx + s * 330, ys - 260, zs + 760]], [18, 18, 18], 6); a.ycyl(ys - 360, ys - 200, cx + s * 330, zs + 760, 22, 10); }
        else { a.tube([[cx + s * 300, ys - 520, zs + 400], [cx + s * 300, ys - 520, zs + 500]], [14, 14], 6); a.ycyl(ys - 640, ys - 500, cx + s * 300, zs + 480, 21, 10); a.box(cx + s * 160 - 80, ys - 700, Z0 + 60, cx + s * 160 + 80, ys - 460, Z0 + 90); }
      }
      if (v.k === 'row') { a.cyl(cx, ys - 520, Z0 + 60, zs + 140, 30, 10); a.box(cx - 170, ys - 600, zs + 140, cx + 170, ys - 520, zs + 520); a.tube([[cx - 300, ys - 520, zs + 500], [cx + 300, ys - 520, zs + 500]], [14, 14], 6); }
      a.log('Added the skid rails, seat, back pad, ' + (v.k === 'row' ? 'chest pad, foot plates and handles' : 'pivot arms with grips') + ', guide posts, top pulley and the weight stack (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', title: 'Generic selectorized leg machine',
    desc: (v) => `Selectorized ${v.kind}: a floor frame, a seat with ${v.k === 'hip' ? 'a back pad and two thigh pads on pivoting arms set against the outer thighs' : 'a back pad, a thigh pad and a ' + (v.k === 'ext' ? 'shin roller pad on a lever arm' : 'calf roller pad on a lever arm')}, a start handle on each side, an upright post and a back weight stack of ${v.n} plates with a selector pin.`,
    vs: [['leg extension', 40, 64, 62, 0, { k: 'ext', kind: 'leg extension', n: 12 }], ['seated leg curl', 40, 64, 62, 0, { k: 'curl', kind: 'seated leg curl', n: 12 }], ['hip abduction', 42, 56, 62, 0, { k: 'hip', kind: 'hip abduction machine', n: 10 }]],
    build: (a, v) => {
      const { YF, YB, Z0, cx } = a; a.outline();
      a.box(cx - 330, YB - 90, Z0, cx + 330, YB - 30, Z0 + 60); for (const s of [-1, 1]) a.box(cx + s * 260 - 30, YF + 30, Z0, cx + s * 260 + 30, YB - 30, Z0 + 60);
      wstack(a, cx, YB - 330, Z0 + 70, 380, 380, v.n, 38, 8, 3); for (const s of [-1, 1]) a.box(cx + s * 340 - 25, YB - 520, Z0 + 60, cx + s * 340 + 25, YB - 470, Z0 + 1300); a.box(cx - 340, YB - 520, Z0 + 1260, cx + 340, YB - 470, Z0 + 1300);
      const ys = YB - 770, zs = Z0 + 450; a.box(cx - 220, ys - 220, zs - 40, cx + 220, ys + 200, zs); a.box(cx - 50, ys - 70, Z0 + 60, cx + 50, ys + 70, zs - 40); prismX(a, [[ys + 150, zs], [ys + 260, zs], [ys + 340, zs + 520], [ys + 230, zs + 520]], cx - 180, cx + 180);
      if (v.k === 'hip') { for (const s of [-1, 1]) { a.tube([[cx + s * 150, ys + 40, zs + 10], [cx + s * 330, ys - 180, zs + 40]], [20, 20], 6); a.box(cx + s * 330 - 25, ys - 320, zs - 40, cx + s * 330 + 25, ys - 60, zs + 240); } }
      else { a.box(cx - 150, ys - 330, zs + 30, cx + 150, ys - 80, zs + 100); for (const s of [-1, 1]) a.tube([[cx + s * 200, ys - 200, zs + 60], [cx + s * 200, ys - 360, zs - 240]], [20, 20], 6);
        const zr = v.k === 'ext' ? zs - 230 : zs - 150, yr = v.k === 'ext' ? ys - 380 : ys - 340; a.xcyl(cx - 180, cx + 180, yr, zr, 52, 14); a.xcyl(cx - 200, cx + 200, yr, zr, 18, 10); a.tube([[cx - 190, yr, zr], [cx - 190, ys - 20, zs - 20]], [14, 14], 6); a.tube([[cx + 190, yr, zr], [cx + 190, ys - 20, zs - 20]], [14, 14], 6); }
      for (const s of [-1, 1]) a.tube([[cx + s * 270, ys + 40, zs + 10], [cx + s * 270, ys - 80, zs + 160]], [11, 11], 6);
      a.log('Added the frame, seat, back pad, ' + (v.k === 'hip' ? 'two thigh pads on pivot arms' : 'thigh pad and roller lever') + ', handles, post and the weight stack (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', title: 'Generic hex dumbbell',
    desc: (v) => `${v.lb} lb hex dumbbell: a ${v.hl} in straight handle with a knurled centre and two collars, and a six-sided head at each end.`,
    vs: [['10 lb', 9, 4, 4, 0, { lb: 10, hl: 4.8, hr: 52, ht: 70 }], ['25 lb', 11, 5, 5, 0, { lb: 25, hl: 5, hr: 72, ht: 96 }], ['45 lb', 13, 6, 6, 0, { lb: 45, hl: 5.2, hr: 88, ht: 120 }], ['75 lb', 14, 7, 7, 0, { lb: 75, hl: 5.5, hr: 104, ht: 140 }]],
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, hl = v.hl * IN / 2, z = Z0 + v.hr; a.outline();
      a.xcyl(cx - hl - 10, cx + hl + 10, cy, z, 17, 12); a.xcyl(cx - hl * 0.45, cx + hl * 0.45, cy, z, 19, 14); for (let i = -2; i <= 2; i++) ring(a, 'yz', cx + i * hl * 0.18, cy, z, 18, 1.6, 12, 4);
      for (const s of [-1, 1]) { a.xcyl(cx + s * (hl + 10), cx + s * (hl + 22), cy, z, 28, 12); a.xcyl(cx + s * (hl + 22), cx + s * (hl + 22 + v.ht), cy, z, v.hr, 6); a.xcyl(cx + s * (hl + 22 + v.ht), cx + s * (hl + 28 + v.ht), cy, z, v.hr * 0.8, 6); }
      a.rect(cx - hl - 22 - v.ht, cy - v.hr * 0.87, cx + hl + 22 + v.ht, cy + v.hr * 0.87, 'EQUIP-DETAIL'); a.log('Added the knurled handle, collars and both hex heads (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', title: 'Generic dip and knee raise tower',
    desc: (v) => `${cap(v.kind)}: a steel frame on two long floor feet, ${v.k === 'dip' ? 'two parallel dip handles with grips angled out at the front' : 'a padded back rest, two forearm pads with grips on a boom and two handles for dips'}${v.pu ? ', and a wide top bar with grips for pull-ups' : ''}.`,
    vs: [['dip station', 40, 44, 54, 0, { k: 'dip', kind: 'dip station', pu: false }], ['knee raise tower', 42, 46, 78, 0, { k: 'tower', kind: 'knee raise tower', pu: false }], ['power tower with pull-up bar', 44, 48, 90, 0, { k: 'tower', kind: 'power tower', pu: true }]],
    build: (a, v) => {
      const { YF, YB, Z0, Z1, cx } = a; a.outline();
      for (const s of [-1, 1]) { const x = cx + s * 400; a.box(x - 30, YF + 40, Z0, x + 30, YB - 40, Z0 + 50); a.tube([[x, YB - 120, Z0 + 50], [x, YB - 120, Z1 - 40]], [28, 28], 8); a.cyl(x, YB - 120, Z0, Z0 + 4, 1, 4); }
      a.tube([[cx - 400, YB - 120, Z0 + 70], [cx + 400, YB - 120, Z0 + 70]], [22, 22], 8);
      const zd = v.k === 'dip' ? Z1 - 140 : Z0 + 860;
      for (const s of [-1, 1]) { const x = cx + s * 400; a.tube([[x, YB - 120, zd], [x + s * 30, YF + 160, zd]], [18, 18], 8); a.ycyl(YF + 160, YF + 460, x + s * 30, zd + 22, 22, 10); a.box(x - s * 30 - 30, YB - 160, zd - 280, x - s * 30 + 30, YB - 120, zd); }
      if (v.k !== 'dip') { a.box(cx - 240, YB - 130, Z0 + 600, cx + 240, YB - 70, Z1 - 600 + (v.pu ? 400 : 500)); for (const s of [-1, 1]) { a.box(cx + s * 340 - 60, YB - 350, Z0 + 1010, cx + s * 340 + 60, YB - 130, Z0 + 1050); a.ycyl(YB - 470, YB - 340, cx + s * 340, Z0 + 1070, 20, 10); } }
      if (v.pu) { a.tube([[cx - 400, YB - 120, Z1 - 60], [cx - 400, YF + 600, Z1 - 60]], [16, 16], 6); a.tube([[cx + 400, YB - 120, Z1 - 60], [cx + 400, YF + 600, Z1 - 60]], [16, 16], 6); a.tube([[cx - 400, YF + 600, Z1 - 60], [cx + 400, YF + 600, Z1 - 60]], [16, 16], 6); a.tube([[cx - 400, YB - 120, Z1 - 40], [cx + 400, YB - 120, Z1 - 40]], [18, 18], 6); a.xcyl(cx - 330, cx - 160, YF + 600, Z1 - 60, 22, 10); a.xcyl(cx + 160, cx + 330, YF + 600, Z1 - 60, 22, 10); }
      a.log('Added the floor feet, uprights, brace, ' + (v.k === 'dip' ? 'dip handles with grips' : 'back rest, forearm pads and dip handles') + (v.pu ? ' and the pull-up bar' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', title: 'Generic decline sit-up bench',
    desc: (v) => `${cap(v.kind)}: ${v.k === 'crunch' ? 'a curved board with a foam pad on two rear legs with a fold-flat hinge, and a hand bar on the front' : 'an inclined pad on a tube frame with two foot roller pads on a bracket' + (v.lad ? ' and a pin ladder along the side for ' + v.lad + ' decline settings' : '')}, rubber feet.`,
    vs: [['fixed decline', 28, 56, 30, 0, { k: 'fixed', kind: 'fixed decline bench' }], ['adjustable decline with ladder', 28, 58, 34, 0, { k: 'adj', lad: 5, kind: 'adjustable decline bench' }], ['crunch board', 24, 52, 22, 0, { k: 'crunch', kind: 'folding crunch board' }]],
    build: (a, v) => {
      const { YF, YB, Z0, cx } = a, w = 280; a.outline();
      if (v.k === 'crunch') { prismX(a, [[YF + 120, Z0 + 80], [YB - 160, Z0 + 520], [YB - 160, Z0 + 560], [YF + 120, Z0 + 140]], cx - w, cx + w); for (const s of [-1, 1]) { a.tube([[cx + s * 220, YB - 200, Z0 + 520], [cx + s * 220, YB - 80, Z0]], [16, 16], 6); a.box(cx + s * 220 - 50, YB - 120, Z0, cx + s * 220 + 50, YB - 40, Z0 + 14); a.box(cx + s * 220 - 40, YF + 110, Z0, cx + s * 220 + 40, YF + 190, Z0 + 20); } a.tube([[cx - 200, YF + 130, Z0 + 130], [cx - 200, YF + 130, Z0 + 260], [cx + 200, YF + 130, Z0 + 260], [cx + 200, YF + 130, Z0 + 130]], [10, 10, 10, 10], 6); }
      else { prismX(a, [[YF + 360, Z0 + 340], [YB - 120, Z0 + 640], [YB - 120, Z0 + 700], [YF + 360, Z0 + 400]], cx - w, cx + w);
        for (const s of [-1, 1]) { const x = cx + s * 230; a.tube([[x, YB - 160, Z0 + 640], [x, YB - 160, Z0]], [20, 20], 6); a.tube([[x, YF + 400, Z0 + 350], [x, YF + 400, Z0]], [20, 20], 6); a.tube([[x, YB - 160, Z0 + 5], [x, YF + 400, Z0 + 5]], [20, 20], 6); a.box(x - 40, YB - 220, Z0, x + 40, YB - 100, Z0 + 14); a.box(x - 40, YF + 340, Z0, x + 40, YF + 460, Z0 + 14);
          a.tube([[x, YF + 380, Z0 + 330], [x, YF + 250, Z0 + 250]], [16, 16], 6); }
        a.xcyl(cx - 240, cx + 240, YF + 230, Z0 + 250, 50, 12); a.xcyl(cx - 240, cx + 240, YF + 120, Z0 + 330, 50, 12);
        if (v.lad) for (let i = 0; i < v.lad; i++) a.box(cx + 260, YF + 440 + i * 70, Z0 + 340 + i * 20, cx + 290, YF + 460 + i * 70, Z0 + 520);
      }
      a.rect(cx - w, YF + 100, cx + w, YB - 120, 'EQUIP-DETAIL'); a.log('Added the ' + (v.k === 'crunch' ? 'curved pad board, rear legs with hinge and hand bar' : 'inclined pad, tube frame, foot roller pads' + (v.lad ? ' and the pin ladder' : '')) + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', title: 'Generic stability ball with ring',
    desc: (v) => `${v.cm} cm stability ball: a round inflated ball with a seam band, a small valve plug and a floor retaining ring around the base.`,
    vs: [['55 cm', 24, 24, 22, 0, { cm: 55 }], ['65 cm', 28, 28, 26, 0, { cm: 65 }], ['75 cm', 32, 32, 30, 0, { cm: 75 }]],
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, R = v.cm * 5; a.outline(); ring(a, 'xy', cx, cy, Z0 + 14, R * 0.46, 14, 28, 6);
      a.ell(cx, cy, Z0 + R + 20, R, R, R, 20, 14); ring(a, 'xz', cx, cy, Z0 + R + 20, R * 0.98, 3, 36, 4); a.cyl(cx + R * 0.3, cy - R * 0.5, Z0 + R * 2 + 12, Z0 + R * 2 + 30, 14, 8); a.circ(cx, cy, R, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.46, 'EQUIP-DETAIL');
      a.log('Added the ball, seam band, valve plug and the floor ring (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', title: 'Generic specialty lifting bar',
    desc: (v) => v.k === 'ez' ? `Curl bar ${v.L} in long on a floor cradle: a zigzag shaft with knurled grips, two collars and two loading sleeves with end caps.` : v.k === 'trap' ? `Hex trap bar ${v.L} in long: a hexagonal tube frame with two parallel handles, a sleeve at each end and two low floor feet.` : `Multi-grip bar ${v.L} in long: a rectangular ladder frame of tube with four parallel grips, a sleeve at each end and two floor feet.`,
    vs: [['EZ curl bar, 47 in', 56, 12, 12, 0, { k: 'ez', L: 47 }], ['hex trap bar, 53 in', 60, 38, 12, 0, { k: 'trap', L: 53 }], ['multi-grip bar, 85 in', 90, 26, 12, 0, { k: 'multi', L: 85 }]],
    build: (a, v) => {
      const { Z0, YF, cx } = a, cy = YF / 2, L = v.L * IN, zb = Z0 + 120; a.outline();
      const sleeve = (x, s) => { a.xcyl(x, x + s * 160, cy, zb, 25, 14); a.xcyl(x + s * 160, x + s * 168, cy, zb, 22, 12); };
      if (v.k === 'ez') {
        const pts = [[cx - L * 0.34, cy, zb], [cx - L * 0.2, cy, zb], [cx - L * 0.14, cy, zb + 28], [cx - L * 0.07, cy, zb - 28], [cx, cy, zb + 28], [cx + L * 0.07, cy, zb - 28], [cx + L * 0.14, cy, zb + 28], [cx + L * 0.2, cy, zb], [cx + L * 0.34, cy, zb]]; a.tube(pts, pts.map(() => 14), 8);
        for (const s of [-1, 1]) { a.xcyl(cx + s * L * 0.34, cx + s * L * 0.5, cy, zb, 14, 10); a.xcyl(cx + s * L * 0.38, cx + s * L * 0.4, cy, zb, 22, 12); sleeve(cx + s * L * 0.4, s); }
        for (const s of [-1, 1]) { a.box(cx + s * 350 - 40, cy - 70, Z0, cx + s * 350 + 40, cy + 70, Z0 + 18); a.box(cx + s * 350 - 8, cy - 40, Z0 + 18, cx + s * 350 + 8, cy + 40, zb - 12); }
      } else {
        const hw = v.k === 'trap' ? 270 : 160, hl = v.k === 'trap' ? 450 : 560;
        if (v.k === 'trap') { const P = [[-hl, -hw * 0.4], [-hl * 0.6, -hw], [hl * 0.6, -hw], [hl, -hw * 0.4], [hl, hw * 0.4], [hl * 0.6, hw], [-hl * 0.6, hw], [-hl, hw * 0.4], [-hl, -hw * 0.4]]; const pp = P.map(([x, y]) => [cx + x, cy + y, zb]); a.tube(pp, pp.map(() => 16), 8); for (const s of [-1, 1]) { a.xcyl(cx + s * hl, cx + s * (hl + 90), cy, zb, 20, 10); sleeve(cx + s * (hl + 90), s); } a.tube([[cx - 200, cy - hw * 0.8, zb + 20], [cx + 200, cy - hw * 0.8, zb + 20]], [18, 18], 8); a.tube([[cx - 200, cy + hw * 0.8, zb + 20], [cx + 200, cy + hw * 0.8, zb + 20]], [18, 18], 8); }
        else { for (const y of [-hw, -hw / 3, hw / 3, hw]) a.tube([[cx - hl, cy + y, zb], [cx + hl, cy + y, zb]], [14, 14], 8); for (const x of [-hl, hl]) a.tube([[cx + x, cy - hw, zb], [cx + x, cy + hw, zb]], [14, 14], 8); for (const x of [-hl * 0.5, 0, hl * 0.5]) a.tube([[cx + x, cy - hw, zb], [cx + x, cy + hw, zb]], [11, 11], 8); for (const s of [-1, 1]) { a.xcyl(cx + s * hl, cx + s * (hl + 60), cy, zb, 18, 10); sleeve(cx + s * (hl + 60), s); } }
        for (const s of [-1, 1]) for (const e of [-1, 1]) a.box(cx + s * hl * 0.7 - 25, cy + e * hw * 0.8 - 20, Z0, cx + s * hl * 0.7 + 25, cy + e * hw * 0.8 + 20, zb - 12);
      }
      a.log('Added the bar frame, grips, collars, sleeves and ' + (v.k === 'ez' ? 'the floor cradle' : 'floor feet') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', title: 'Generic preacher curl bench',
    desc: (v) => `${cap(v.kind)}: ${v.seat ? 'a padded seat on a column and ' : 'a floor-standing frame and '}a long angled arm pad, a steel base, ${v.seat ? 'a pair of vertical bar rests' : 'a bar rest at the top of the pad'} and rubber feet.`,
    vs: [['seated', 30, 44, 36, 0, { seat: true, kind: 'seated preacher curl bench' }], ['standing, tall', 28, 40, 44, 0, { seat: false, kind: 'standing preacher curl station', tall: true }], ['seated, wide pad', 34, 46, 36, 0, { seat: true, kind: 'seated preacher curl bench with a wide pad', wide: true }]],
    build: (a, v) => {
      const { YF, YB, Z0, cx } = a, pw = v.wide ? 330 : 240; a.outline();
      a.box(cx - 340, YF + 40, Z0, cx + 340, YF + 120, Z0 + 40); a.box(cx - 340, YB - 140, Z0, cx + 340, YB - 60, Z0 + 40); a.box(cx - 40, YF + 80, Z0 + 40, cx + 40, YB - 100, Z0 + 90);
      const zp = Z0 + (v.tall ? 780 : 520);
      if (v.seat) { a.box(cx - 40, YB - 480, Z0 + 90, cx + 40, YB - 380, Z0 + 410); a.box(cx - 170, YB - 540, Z0 + 410, cx + 170, YB - 280, Z0 + 470); a.rect(cx - 170, YB - 540, cx + 170, YB - 280, 'EQUIP-DETAIL'); }
      prismX(a, [[YF + 150, zp], [YF + 650, zp - 360], [YF + 650, zp - 300], [YF + 150, zp + 60]], cx - pw, cx + pw); a.rect(cx - pw, YF + 150, cx + pw, YF + 650, 'EQUIP-DETAIL');
      a.box(cx - 40, YF + 80, Z0 + 90, cx + 40, YF + 180, zp - 20); for (const s of [-1, 1]) { a.tube([[cx + s * 200, YF + 120, zp + 60], [cx + s * 200, YF + 100, zp + 170]], [12, 12], 6); a.box(cx + s * 200 - 24, YF + 80, zp + 160, cx + s * 200 + 24, YF + 150, zp + 184); }
      a.log('Added the base, ' + (v.seat ? 'seat column and seat pad, ' : '') + 'angled arm pad, support post and bar rests (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', title: 'Generic kettlebell rack',
    desc: (v) => `Kettlebell rack ${v.tiers} tiers high holding ${v.n} kettlebells: two A-frame ends with floor feet, ${v.tiers} sloping shelves with a front lip and a cross brace, and round kettlebells with handle loops sitting on each shelf.`,
    vs: [['2 tiers, 6 bells', 36, 20, 36, 0, { tiers: 2, n: 6 }], ['2 tiers, 10 bells, wide', 60, 22, 40, 0, { tiers: 2, n: 10 }], ['3 tiers, 12 bells', 60, 24, 50, 0, { tiers: 3, n: 12 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W } = a, cy = YF / 2; a.outline();
      const zt = [], dz = (a.H - 150) / (v.tiers + 0.2); for (let i = 0; i < v.tiers; i++) zt.push(Z0 + 160 + i * dz);
      for (const s of [-1, 1]) { const x = s < 0 ? X0 + 40 : X1 - 40; a.box(x - 25, YF + 30, Z0, x + 25, YB - 30, Z0 + 40); a.tube([[x, YF + 80, Z0 + 40], [x, YB - 150, Z1 - 40]], [22, 22], 8); a.tube([[x, YB - 80, Z0 + 40], [x, YB - 150, Z1 - 40]], [22, 22], 8); }
      for (const z of zt) { prismX(a, [[YF + 70, z + 30], [YB - 100, z + 10], [YB - 100, z], [YF + 70, z + 20]], X0 + 40, X1 - 40); a.box(X0 + 40, YF + 60, z + 20, X1 - 40, YF + 90, z + 80); }
      a.tube([[X0 + 40, YB - 120, Z0 + 150], [X1 - 40, YB - 120, Z0 + 150]], [14, 14], 6);
      const per = m.ceil(v.n / v.tiers), r = 95; let k = 0;
      for (const z of zt) for (let i = 0; i < per && k < v.n; i++, k++) { const x = X0 + 100 + ((W - 200) * (i + 0.5)) / per, zc = z + 30 + r; a.ell(x, cy, zc, r, r, r * 0.95, 14, 9); a.cyl(x, cy, z + 30, z + 36, r * 0.55, 10); ring(a, 'xz', x, cy, zc + r * 0.95, r * 0.5, 8, 16, 5); }
      a.rect(X0 + 40, YF + 70, X1 - 40, YB - 100, 'EQUIP-DETAIL'); a.log('Added the A-frame ends, ' + v.tiers + ' sloping shelves with lips, the brace and all ' + v.n + ' kettlebells (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', title: 'Generic pilates reformer',
    desc: (v) => `${cap(v.kind)}: a long frame of two side rails on four legs, a padded sliding carriage with shoulder blocks, a headrest, a pivoting foot bar at the front, a spring bank with ${v.springs} springs and a pulley with straps${v.tower ? ', and a tower frame of two uprights with a push-through bar' : ''}.`,
    vs: [['studio, 96 in', 28, 96, 16, 0, { kind: 'studio reformer', springs: 5, tower: false, L: 2400 }], ['home, 82 in', 26, 82, 15, 0, { kind: 'home reformer', springs: 4, tower: false, L: 2050 }], ['with tower, 96 in', 28, 96, 66, 0, { kind: 'reformer with tower', springs: 5, tower: true, L: 2400 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx } = a, hw = (a.W - 80) / 2, L = v.L; a.outline();
      for (const s of [-1, 1]) { a.box(cx + s * hw - 30, YF + 30, Z0 + 150, cx + s * hw + 30, YB - 30, Z0 + 260); for (const y of [YF + 100, YB - 100]) a.box(cx + s * hw - 30, y - 30, Z0, cx + s * hw + 30, y + 30, Z0 + 150); }
      for (const y of [YF + 100, YB - 100]) a.box(cx - hw, y - 20, Z0 + 20, cx + hw, y + 20, Z0 + 60);
      const yc = YF + L * 0.38; a.box(cx - hw + 40, yc - 330, Z0 + 215, cx + hw - 40, yc + 330, Z0 + 275); pad(a, cx - hw + 50, yc - 320, Z0 + 275, cx + hw - 50, yc + 320, Z0 + 340);
      for (const s of [-1, 1]) a.box(cx + s * 220 - 40, yc + 250, Z0 + 340, cx + s * 220 + 40, yc + 320, Z0 + 400);
      pad(a, cx - 150, YB - 360, Z0 + 260, cx + 150, YB - 100, Z0 + 320); a.box(cx - 150, YB - 250, Z0 + 320, cx + 150, YB - 180, Z0 + 360);
      a.tube([[cx - 250, YF + 130, Z0 + 260], [cx - 250, YF + 130, Z0 + 520], [cx + 250, YF + 130, Z0 + 520], [cx + 250, YF + 130, Z0 + 260]], [16, 16, 16, 16], 8);
      for (let i = 0; i < v.springs; i++) { const x = cx - hw * 0.5 + (hw * i) / (v.springs - 1 || 1); a.tube([[x, YF + 150, Z0 + 120], [x, yc - 330, Z0 + 150]], [5, 5], 6); }
      a.xcyl(cx - 60, cx + 60, YB - 60, Z0 + 330, 28, 12); a.tube([[cx + 60, YB - 60, Z0 + 330], [cx + 140, YB - 60, Z0 + 130]], [3, 3], 4);
      if (v.tower) { for (const s of [-1, 1]) a.tube([[cx + s * hw, YB - 80, Z0 + 260], [cx + s * hw, YB - 80, a.Z1 - 60]], [24, 24], 8); a.tube([[cx - hw, YB - 80, a.Z1 - 60], [cx + hw, YB - 80, a.Z1 - 60]], [20, 20], 8); a.tube([[cx - hw * 0.6, YB - 80, Z0 + 900], [cx + hw * 0.6, YB - 80, Z0 + 900]], [14, 14], 8); }
      a.rect(cx - hw, YF + 30, cx + hw, YB - 30, 'EQUIP-DETAIL'); a.log('Added the frame and legs, sliding carriage, headrest, foot bar, springs, pulley' + (v.tower ? ' and the tower' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', ft: true, title: 'Generic rehab parallel bars',
    desc: (v) => `Parallel walking bars ${v.len} ft long: two rails of ${v.ht} in height-set tube on a pair of uprights at each end and ${v.mid} extra mid uprights, floor base plates${v.plat ? ', a low timber walking platform between the rails with edge strips' : ''} and a height-adjust pin sleeve on each upright.`,
    vs: [['8 ft', 4, 11, 44, 0, { len: 8, ht: 36, mid: 0 }], ['10 ft, adjustable', 4, 13, 46, 0, { len: 10, ht: 38, mid: 1 }], ['12 ft with platform', 4.5, 15, 46, 0, { len: 12, ht: 36, mid: 1, plat: true }]],
    build: (a, v) => {
      const { Z0, YF, YB, cx, X0 } = a, L = v.len * FT, hw = 330, cyc = a.YF / 2, y0 = cyc - L / 2, y1 = cyc + L / 2, zh = Z0 + v.ht * IN; a.outline();
      const ys = [y0 + 150, y1 - 150]; for (let i = 1; i <= v.mid; i++) ys.splice(i, 0, y0 + 150 + ((L - 300) * i) / (v.mid + 1));
      for (const s of [-1, 1]) { a.tube([[cx + s * hw, y0, zh], [cx + s * hw, y1, zh]], [20, 20], 10); for (const y of ys) { a.cyl(cx + s * hw, y, Z0 + 20, zh, 22, 10); a.box(cx + s * hw - 90, y - 90, Z0, cx + s * hw + 90, y + 90, Z0 + 20); a.cyl(cx + s * hw, y, Z0 + 330, Z0 + 440, 30, 10); a.circ(cx + s * hw, y, 22, 'EQUIP-DETAIL'); } }
      for (const y of [y0, y1]) a.ell(cx + hw, y, zh, 22, 22, 22, 6, 4), a.ell(cx - hw, y, zh, 22, 22, 22, 6, 4);
      if (v.plat) { a.box(cx - hw + 30, y0 + 60, Z0 + 20, cx + hw - 30, y1 - 60, Z0 + 70); for (const s of [-1, 1]) a.box(cx + s * (hw - 60) - 12, y0 + 60, Z0 + 70, cx + s * (hw - 60) + 12, y1 - 60, Z0 + 80); a.rect(cx - hw + 30, y0 + 60, cx + hw - 30, y1 - 60, 'EQUIP-DETAIL'); }
      a.line(cx - hw, y0, cx - hw, y1, 'EQUIP-DETAIL'); a.line(cx + hw, y0, cx + hw, y1, 'EQUIP-DETAIL'); a.log('Added both rails, uprights with base plates and pin sleeves' + (v.plat ? ' and the walking platform' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/fitness', title: 'Generic aerobic step platform',
    desc: (v) => `Aerobic step platform ${v.pl} in long: a textured top deck with grip lines and rubber end caps on two molded base legs${v.ri ? ', and ' + v.ri + ' riser blocks under each end to raise it' : ''}.`,
    vs: [['low, 4 in', 42, 14, 4, 0, { pl: 42, ri: 0, h: 4 }], ['with one riser each end, 6 in', 42, 14, 6, 0, { pl: 42, ri: 1, h: 6 }], ['with two risers each end, 8 in', 42, 14, 8, 0, { pl: 42, ri: 2, h: 8 }]],
    build: (a, v) => {
      const { Z0, YF, cx, W } = a, cy = YF / 2, L = v.pl * IN, hw = 140; a.outline(); const rz = v.ri * 50, zl = Z0 + 40 + rz;
      a.box(cx - L / 2 + 150, cy - hw + 10, Z0, cx - L / 2 + 150 + 240, cy + hw - 10, Z0 + 50); a.box(cx + L / 2 - 150 - 240, cy - hw + 10, Z0, cx + L / 2 - 150, cy + hw - 10, Z0 + 50);
      for (const s of [-1, 1]) for (let i = 0; i < v.ri; i++) a.box(cx + s * (L / 2 - 150 - 120) - 130, cy - hw + 14, Z0 + 50 + i * 50, cx + s * (L / 2 - 150 - 120) + 130, cy + hw - 14, Z0 + 50 + (i + 1) * 50);
      a.box(cx - L / 2, cy - hw, zl + rz * 0 + 0 - 0 + 0, cx + L / 2, cy + hw, zl + 55 - 40 + 40); a.box(cx - L / 2 - 6, cy - hw - 6, zl + 20, cx - L / 2 + 40, cy + hw + 6, zl + 55); a.box(cx + L / 2 - 40, cy - hw - 6, zl + 20, cx + L / 2 + 6, cy + hw + 6, zl + 55);
      for (let i = 0; i < 10; i++) a.box(cx - L / 2 + 70 + ((L - 140) * i) / 9 - 4, cy - hw + 14, zl + 55, cx - L / 2 + 70 + ((L - 140) * i) / 9 + 4, cy + hw - 14, zl + 60);
      a.rect(cx - L / 2, cy - hw, cx + L / 2, cy + hw, 'EQUIP'); a.log('Added the base legs' + (v.ri ? ', riser blocks' : '') + ', top deck, end caps and grip ribs (plan and 3D).');
    } }),
];
// @@FIT_END

const VENUES = [
  fam({ cat: 'sport/venues', title: 'Generic officials table',
    desc: (v) => `Officials table ${v.len} in long for a sports hall: a top on two end panels, a front modesty panel with a recessed logo-free plate, ${v.n} swivel-style stools with round seats and a back rest bar, a clock console, a horn and a paddle tray on the top.`,
    vs: [['6 ft, 3 stools', 72, 42, 40, 0, { len: 72, n: 3 }], ['8 ft, 4 stools', 96, 42, 40, 0, { len: 96, n: 4 }], ['10 ft, 5 stools', 120, 42, 40, 0, { len: 120, n: 5 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx, W } = a; a.outline(); const zt = Z0 + 760, yt = YF + 330;
      a.box(X0 + 20, yt - 300, zt - 40, X1 - 20, yt + 300, zt); for (const x of [X0 + 70, X1 - 70]) a.box(x - 20, yt - 280, Z0, x + 20, yt + 280, zt - 40); a.box(X0 + 90, yt - 300, Z0 + 120, X1 - 90, yt - 280, zt - 40);
      a.box(cx - 220, yt - 295, zt - 340, cx + 220, yt - 285, zt - 140); a.rect(X0 + 20, yt - 300, X1 - 20, yt + 300, 'EQUIP');
      a.box(cx - 260, yt - 40, zt, cx + 260, yt + 160, zt + 200); a.box(cx - 240, yt - 44, zt + 40, cx + 240, yt - 40, zt + 180); a.cyl(X0 + 200, yt - 100, zt, zt + 90, 60, 12); a.box(X1 - 500, yt - 140, zt, X1 - 200, yt + 100, zt + 14);
      for (let i = 0; i < v.n; i++) { const x = X0 + 180 + ((W - 360) * (i + 0.5)) / v.n, y = yt + 520; a.cyl(x, y, Z0, Z0 + 14, 190, 12); a.cyl(x, y, Z0 + 14, Z0 + 640, 22, 8); a.cyl(x, y, Z0 + 640, Z0 + 690, 170, 18); a.circ(x, y, 170, 'EQUIP-DETAIL'); a.tube([[x - 120, y + 150, Z0 + 700], [x - 120, y + 150, Z0 + 900], [x + 120, y + 150, Z0 + 900], [x + 120, y + 150, Z0 + 700]], [8, 8, 8, 8], 6); }
      a.log('Added the table top, end and modesty panels, clock console, horn, paddle tray and the stools (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', ft: true, title: 'Generic ticket booth',
    desc: (v) => `${cap(v.kind)} ticket booth: a raised plinth, four panelled walls with ${v.win} service window${v.win > 1 ? 's' : ''} on the front each with a glass pane, a counter shelf and a slot tray, a side door with a handle, ${v.roof} roof with an overhang and a sign board above the windows.`,
    vs: [['single window, 5 x 5 ft', 5, 5, 108, 0, { kind: 'single-window', win: 1, roof: 'flat' }], ['double window, 8 x 6 ft', 8, 6, 112, 0, { kind: 'double-window', win: 2, roof: 'flat' }], ['triple window, 12 x 6 ft', 12, 6, 112, 0, { kind: 'triple-window', win: 3, roof: 'flat' }], ['pitched roof kiosk, 6 x 6 ft', 6, 6, 128, 0, { kind: 'pitched-roof', win: 1, roof: 'pitched' }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W } = a, o = 150; a.outline(); const x0 = X0 + o, x1 = X1 - o, y0 = YF + o, y1 = YB - 40, wh = Z0 + 2300, wt = 90;
      a.box(x0 - 60, y0 - 60, Z0, x1 + 60, y1 + 20, Z0 + 150);
      a.box(x0, y1 - wt, Z0 + 150, x1, y1, wh); a.box(x0, y0, Z0 + 150, x0 + wt, y1, wh); a.box(x1 - wt, y0, Z0 + 150, x1, y1, wh);
      const ww = (x1 - x0 - 2 * wt) / v.win, zb = Z0 + 1050, zt = Z0 + 1950;
      a.box(x0 + wt, y0, Z0 + 150, x1 - wt, y0 + wt, zb); a.box(x0 + wt, y0, zt, x1 - wt, y0 + wt, wh);
      for (let i = 0; i <= v.win; i++) { const x = x0 + wt + ww * i; a.box(x - (i === 0 ? 0 : 55), y0, zb, x + (i === v.win ? 0 : 55), y0 + wt, zt); }
      for (let i = 0; i < v.win; i++) { const xa = x0 + wt + ww * i + 55, xb = x0 + wt + ww * (i + 1) - 55; a.box(xa, y0 + wt / 2 - 3, zb + 180, xb, y0 + wt / 2 + 3, zt - 30); a.box(xa - 20, y0 - 200, zb, xb + 20, y0, zb + 36); a.box((xa + xb) / 2 - 150, y0 - 6, zb + 36, (xa + xb) / 2 + 150, y0 + 2, zb + 60); }
      a.box(x0 - 20, y0 - 210, wh, x1 + 20, y1 + 20, wh + 50);
      if (v.roof === 'pitched') prismX(a, [[y0 - 210, wh + 50], [y1 + 20, wh + 50], [(y0 + y1) / 2 - 100, wh + 380]], x0 - 20, x1 + 20); a.box(x0 + 40, y0 - 230, wh - 340, x1 - 40, y0 - 200, wh);
      a.box(x1 - 330, y1 - wt - 6, Z0 + 150, x1 - wt, y1 - wt + 6, wh - 350); a.cyl(x1 - 300, y1 - wt - 10, Z0 + 1100, Z0 + 1180, 16, 8);
      a.rect(x0 - 60, y0 - 60, x1 + 60, y1 + 20, 'EQUIP'); a.rect(x0, y0, x1, y1, 'EQUIP-DETAIL'); a.log('Added the plinth, walls, service windows with glass, counter shelves, slot trays, door, roof and the sign board (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', title: 'Generic wall bars',
    desc: (v) => `Sports hall wall bars ${v.bays} bay${v.bays > 1 ? 's' : ''} wide and 8 ft tall: ${v.bays + 1} timber-style uprights on wall brackets with a top rail and a floor rail, ${v.rungs} round rungs per bay set 7 in apart${v.pu ? ' and a wall-mounted pull-up bar on two arms at the top' : ''}.`,
    vs: [['1 bay, 36 in', 36, 8, 100, 0, { bays: 1, rungs: 13 }], ['2 bays, 72 in', 72, 8, 100, 0, { bays: 2, rungs: 13 }], ['3 bays, 108 in', 108, 8, 100, 0, { bays: 3, rungs: 13 }], ['2 bays with pull-up bar, 72 in', 72, 14, 108, 0, { bays: 2, rungs: 13, pu: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx, W } = a, zt = Z0 + 2438 + 60; a.outline(); const bw = (W - 80) / v.bays, yy = YB - 70;
      for (let i = 0; i <= v.bays; i++) { const x = X0 + 40 + bw * i; a.box(x - 25, yy - 25, Z0 + 20, x + 25, yy + 25, zt); a.box(x - 30, YB - 20, Z0 + 150, x + 30, YB, Z0 + 230); a.box(x - 30, YB - 20, zt - 250, x + 30, YB, zt - 170); a.box(x - 12, yy + 25, Z0 + 150, x + 12, YB - 20, Z0 + 230); a.box(x - 12, yy + 25, zt - 250, x + 12, YB - 20, zt - 170); }
      a.box(X0 + 15, yy - 25, zt - 40, X1 - 15, yy + 25, zt); a.box(X0 + 15, yy - 25, Z0, X1 - 15, yy + 25, Z0 + 20);
      for (let b = 0; b < v.bays; b++) for (let i = 0; i < v.rungs; i++) { const z = Z0 + 120 + ((zt - Z0 - 240) * i) / (v.rungs - 1); a.xcyl(X0 + 40 + bw * b, X0 + 40 + bw * (b + 1), yy - 28, z, 17, 8); }
      if (v.pu) { for (const x of [X0 + 140, X1 - 140]) a.tube([[x, YB - 10, zt + 60], [x, YF + 200, zt + 60]], [14, 14], 6); a.xcyl(X0 + 140, X1 - 140, YF + 200, zt + 60, 16, 8); a.box(X0 + 90, YB - 20, zt + 20, X1 - 90, YB, zt + 110); }
      a.rect(X0 + 15, yy - 25, X1 - 15, yy + 25, 'EQUIP-DETAIL'); a.log('Added the uprights, wall brackets, top and floor rails, rungs' + (v.pu ? ' and the pull-up bar on its arms' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', title: 'Generic chairlift chair',
    desc: (v) => `Fixed-grip chairlift chair for ${v.n}: a padded bench seat with a back rest and armrest ends, a footrest tube, a hinged restraint bar, a vertical hanger pole to a top cross arm and a spring-loaded grip box on top.`,
    vs: [['2 seats', 56, 36, 104, 0, { n: 2 }], ['3 seats', 78, 36, 104, 0, { n: 3 }], ['4 seats', 100, 36, 104, 0, { n: 4 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W } = a, cy = YF / 2, sw = v.n * 560, zs = Z0 + 1050; a.outline();
      a.box(cx - sw / 2, cy - 250, zs, cx + sw / 2, cy + 180, zs + 100); prismX(a, [[cy + 120, zs + 100], [cy + 200, zs + 100], [cy + 280, zs + 620], [cy + 200, zs + 620]], cx - sw / 2, cx + sw / 2);
      for (const s of [-1, 1]) { a.box(cx + s * sw / 2 - (s < 0 ? 0 : 50), cy - 220, zs + 100, cx + s * sw / 2 + (s < 0 ? 50 : 0), cy + 160, zs + 260); a.tube([[cx + s * sw / 2, cy - 100, zs + 100], [cx + s * sw / 2, cy - 100, zs - 260]], [10, 10], 6); }
      a.tube([[cx - sw / 2, cy - 280, zs - 290], [cx + sw / 2, cy - 280, zs - 290]], [14, 14], 6); a.tube([[cx - sw / 2, cy - 100, zs - 260], [cx - sw / 2, cy - 280, zs - 290]], [10, 10], 6); a.tube([[cx + sw / 2, cy - 100, zs - 260], [cx + sw / 2, cy - 280, zs - 290]], [10, 10], 6);
      a.tube([[cx - sw / 2 + 30, cy - 330, zs + 330], [cx - sw / 2 + 30, cy - 330, zs + 520], [cx + sw / 2 - 30, cy - 330, zs + 520], [cx + sw / 2 - 30, cy - 330, zs + 330]], [13, 13, 13, 13], 6); a.tube([[cx - sw / 2 + 30, cy - 80, zs + 220], [cx - sw / 2 + 30, cy - 330, zs + 330]], [10, 10], 6); a.tube([[cx + sw / 2 - 30, cy - 80, zs + 220], [cx + sw / 2 - 30, cy - 330, zs + 330]], [10, 10], 6);
      a.cyl(cx, cy + 250, zs + 100, Z1 - 160, 24, 10); a.tube([[cx - 200, cy + 250, zs + 620], [cx, cy + 250, zs + 520], [cx + 200, cy + 250, zs + 620]], [10, 14, 10], 6); a.box(cx - 150, cy + 200, Z1 - 160, cx + 150, cy + 300, Z1 - 100); a.box(cx - 70, cy + 190, Z1 - 100, cx + 70, cy + 310, Z1 - 20); a.cyl(cx, cy + 250, Z1 - 20, Z1, 50, 10);
      a.rect(cx - sw / 2, cy - 250, cx + sw / 2, cy + 180, 'EQUIP'); a.log('Added the bench seat, back rest, armrests, footrest, restraint bar, hanger pole and grip box (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', title: 'Generic batting practice screen',
    desc: (v) => `${cap(v.kind)} protective screen ${v.sw} ft wide and ${v.sh} ft tall: a tube frame, a net of strands${v.win ? ', a throwing window cut out near the top left and a rail around it' : ''}, an L-shaped floor frame with ${v.wheels ? 'two wheels and a tow handle' : 'two feet'} and a padded top edge.`,
    vs: [['L-screen, 7 x 7 ft', 84, 40, 88, 0, { kind: 'L-shaped', sw: 7, sh: 7, wheels: true, win: false }], ['L-screen, 8 x 8 ft with window', 96, 44, 100, 0, { kind: 'L-shaped', sw: 8, sh: 8, wheels: true, win: true }], ['straight pitching screen, 8 x 6 ft', 100, 30, 76, 0, { kind: 'straight', sw: 8, sh: 6, wheels: false, win: true, st: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx } = a, hw = v.sw * FT / 2 - 60, hh = v.sh * FT, yy = a.YF / 2 + (v.st ? 0 : 200); a.outline();
      const tube = (p, q, r = 22) => a.tube([p, q], [r, r], 8); tube([cx - hw, yy, Z0 + 120], [cx - hw, yy, Z0 + hh]); tube([cx + hw, yy, Z0 + 120], [cx + hw, yy, Z0 + hh]); tube([cx - hw, yy, Z0 + hh], [cx + hw, yy, Z0 + hh]); tube([cx - hw, yy, Z0 + 120], [cx + hw, yy, Z0 + 120]);
      a.box(cx - hw, yy - 22, Z0 + hh, cx + hw, yy + 22, Z0 + hh + 36);
      strands(a, [cx - hw, yy, Z0 + 120], [cx + hw, yy, Z0 + 120], [cx + hw, yy, Z0 + hh], [cx - hw, yy, Z0 + hh], m.round(hw / 160), m.round(hh / 200), 2.4);
      if (v.win) { const wx = cx - hw + 320, wz = Z0 + hh - 520; a.box(wx - 190, yy - 30, wz - 20, wx + 190, yy + 30, wz + 20); a.box(wx - 190, yy - 30, wz + 360, wx + 190, yy + 30, wz + 400); a.box(wx - 190, yy - 30, wz - 20, wx - 150, yy + 30, wz + 400); a.box(wx + 150, yy - 30, wz - 20, wx + 190, yy + 30, wz + 400); }
      for (const s of [-1, 1]) { tube([cx + s * hw, yy, Z0 + 120], [cx + s * hw, yy + (v.st ? 450 : -500) * (v.st ? 1 : 1), Z0 + 60], 20); if (v.wheels) { a.xcyl(cx + s * hw - 15, cx + s * hw + 15, yy - 500, Z0 + 76, 76, 14); } else a.box(cx + s * hw - 60, yy - (v.st ? -450 : 520) - 20, Z0, cx + s * hw + 60, yy + (v.st ? 450 : -520) + 20, Z0 + 30); }
      if (v.st) { for (const s of [-1, 1]) a.box(cx + s * hw - 110, yy - 450, Z0, cx + s * hw + 110, yy + 450, Z0 + 20); } else { tube([cx - hw, yy - 500, Z0 + 60], [cx + hw, yy - 500, Z0 + 60], 20); tube([cx, yy - 500, Z0 + 60], [cx, yy - 700, Z0 + 400], 14); }
      a.line(cx - hw, yy, cx + hw, yy, 'EQUIP'); a.log('Added the frame, padded top edge, net strands' + (v.win ? ', throwing window' : '') + ', floor frame and ' + (v.wheels ? 'wheels' : 'feet') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', title: 'Generic shot clock',
    desc: (v) => v.k === 'wall' ? `Wall-mounted shot clock: a rectangular housing with a smoked face showing two seven-segment digits, a horn grille and a back plate on two arms.` : v.k === 'dual' ? `Dual-face game and shot clock on a pole: a heavy base plate, a tall round pole and a housing with a face on each side showing ${'a four-digit game time with a colon and a two-digit shot count'}, topped by a horn.` : `Shot clock on a pole: a base plate, a round pole and a rectangular housing with two seven-segment digits on the face and a horn on top.`,
    vs: [['on pole', 32, 24, 112, 0, { k: 'pole' }], ['dual-face on tall pole', 48, 28, 132, 0, { k: 'dual' }], ['wall mounted', 36, 14, 24, 0, { k: 'wall' }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx } = a, cy = YF / 2; a.outline();
      const seg7 = (x, z, w, h, d, yf, dir) => { const t = w * 0.14, on = [[1, 1, 1, 0, 1, 1, 1], [0, 0, 1, 0, 0, 1, 0], [1, 0, 1, 1, 1, 0, 1], [1, 0, 1, 1, 0, 1, 1], [0, 1, 1, 1, 0, 1, 0], [1, 1, 0, 1, 0, 1, 1], [1, 1, 0, 1, 1, 1, 1], [1, 0, 1, 0, 0, 1, 0], [1, 1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 0, 1, 1]][d];
        const S = [[x, z + h - t, x + w, z + h], [x, z + h / 2, x + t, z + h], [x + w - t, z + h / 2, x + w, z + h], [x, z + h / 2 - t / 2, x + w, z + h / 2 + t / 2], [x, z, x + t, z + h / 2], [x + w - t, z, x + w, z + h / 2], [x, z, x + w, z + t]];
        S.forEach(([x0, z0, x1, z1], i) => { if (on[i]) a.box(x0, yf - dir * 4, z0, x1, yf, z1); }); };
      const faceAt = (zc, hw, hh, yf, dir, four) => { a.box(cx - hw, yf, zc - hh, cx + hw, yf + dir * 140, zc + hh); const dw = hw * (four ? 0.32 : 0.55), dh = hh * 1.3;
        if (four) { [1, 2, 0, 0].forEach((d, i) => seg7(cx - hw * 0.82 + i * dw * 1.2 + (i > 1 ? hw * 0.2 : 0), zc - dh / 2, dw * 0.7, dh, d, yf, dir)); a.box(cx - 8, yf - 4, zc + dh * 0.15, cx + 8, yf, zc + dh * 0.3); a.box(cx - 8, yf - 4, zc - dh * 0.3, cx + 8, yf, zc - dh * 0.15); }
        else { [2, 4].forEach((d, i) => seg7(cx - hw * 0.62 + i * hw * 0.7, zc - dh / 2, hw * 0.55, dh, d, yf, dir)); } };
      if (v.k === 'wall') { const zc = Z0 + a.H / 2; for (const s of [-1, 1]) a.box(cx + s * 300 - 25, YB - 160, zc - 60, cx + s * 300 + 25, YB, zc + 60); faceAt(zc, 450, 270, YB - 300 + 150 - 150, 1, false); a.box(cx - 450, YB - 300, zc - 270, cx + 450, YB - 160, zc + 270); }
      else { const hh = v.k === 'dual' ? 330 : 260, hw = v.k === 'dual' ? 600 : 400, zc = Z0 + (v.k === 'dual' ? 2800 : 2400); a.box(cx - 330, cy - 330, Z0, cx + 330, cy + 330, Z0 + 20); a.rect(cx - 330, cy - 330, cx + 330, cy + 330); a.cyl(cx, cy, Z0 + 20, zc - hh, 45, 14);
        a.box(cx - hw, cy - 70, zc - hh, cx + hw, cy + 70, zc + hh); faceAt(zc, hw - 40, hh - 30, cy - 70, 1, v.k === 'dual'); a.box(cx - hw, cy - 80, zc - hh, cx + hw, cy - 70, zc - hh + 20);
        if (v.k === 'dual') { faceAt(zc, hw - 40, hh - 30, cy + 70 + 0, -1, true); a.box(cx - hw, cy + 70, zc - hh, cx + hw, cy + 80, zc - hh + 20); } a.cone(cx + hw * 0.5, cy, zc + hh, zc + hh + 120, 70, 30, 12); a.rect(cx - hw, cy - 80, cx + hw, cy + 80, 'EQUIP-DETAIL'); }
      a.log('Added the housing, ' + (v.k === 'dual' ? 'two faces with game and shot digits' : 'face with seven-segment digits') + (v.k === 'wall' ? ' and wall arms' : ', pole and base plate') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', ft: true, title: 'Generic crowd control barrier',
    desc: (v) => v.k === 'plastic' ? `Water-fillable crowd barrier ${v.len} ft long: a tapered molded block with two hand slots, a filler cap on top, a drain plug at the foot and interlocking end tongues.` : v.k === 'gate' ? `Barrier gate ${v.len} ft wide: a steel frame of two leaves on hinge posts with infill bars, a centre drop latch and a stand-up foot at each post.` : `${cap(v.kind)} barrier section ${v.len} ft long: a top rail and a bottom rail${v.k === 'mesh' ? ' with a welded mesh infill, and a stage plate foot' : ' joined by vertical bars, with bent leg feet'}, plus an interlocking hook on one end.`,
    vs: [['steel frame section, 8 ft', 8.5, 2, 44, 0, { k: 'frame', kind: 'steel frame', len: 8 }], ['mesh section with stage feet, 8 ft', 8.5, 2.5, 48, 0, { k: 'mesh', kind: 'mesh', len: 8 }], ['water-fillable block, 6 ft', 6.3, 1.4, 36, 0, { k: 'plastic', len: 6 }], ['double-leaf gate, 10 ft', 10.3, 2, 48, 0, { k: 'gate', len: 10 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, cx } = a, cy = YF / 2, L = v.len * FT, H = a.H; a.outline(); const x0 = cx - L / 2, x1 = cx + L / 2;
      if (v.k === 'plastic') { frustum(a, cx, cy, Z0, Z0 + H - 100, L / 2, 300, L / 2 - 40, 190); a.box(x0 - 60, cy - 100, Z0 + H - 100, x0, cy + 100, Z0 + H - 40); a.box(x1, cy - 100, Z0 + 50, x1 + 60, cy + 100, Z0 + 150); for (const s of [-1, 1]) { a.box(cx + s * L * 0.28 - 130, cy - 200, Z0 + H * 0.55, cx + s * L * 0.28 + 130, cy + 200, Z0 + H * 0.55 + 12); a.cyl(cx + s * L * 0.28, cy, Z0 + H - 100, Z0 + H - 100 + 8, 50, 12); } a.cyl(cx, cy, Z0 + H - 100, Z0 + H - 80, 45, 14); a.cyl(cx + L * 0.4, cy - 250, Z0 + 60, Z0 + 100, 25, 10); }
      else {
        const ph = H - 70, post = (x) => { a.tube([[x, cy, Z0 + 110], [x, cy, Z0 + ph]], [18, 18], 8); }; post(x0 + 20); post(x1 - 20);
        const rails = v.k === 'gate' ? [0.1, 0.5, 0.95] : [0.12, 0.96]; for (const f of rails) a.tube([[x0, cy, Z0 + 110 + (ph - 110) * f], [x1, cy, Z0 + 110 + (ph - 110) * f]], [17, 17], 8);
        if (v.k === 'mesh') strands(a, [x0, cy, Z0 + 110], [x1, cy, Z0 + 110], [x1, cy, Z0 + ph], [x0, cy, Z0 + ph], m.round(L / 90), 7, 2.4);
        else { const n = v.k === 'gate' ? 14 : 18; for (let i = 0; i <= n; i++) { const x = x0 + 20 + ((L - 40) * i) / n; a.tube([[x, cy, Z0 + 110], [x, cy, Z0 + ph]], [v.k === 'gate' ? 7 : 8, v.k === 'gate' ? 7 : 8], 6); } }
        if (v.k === 'gate') { a.tube([[cx, cy, Z0 + 110], [cx, cy, Z0 + ph]], [20, 20], 8); a.box(cx - 40, cy - 40, Z0 + H * 0.5, cx + 40, cy + 40, Z0 + H * 0.5 + 100); for (const x of [x0 + 20, x1 - 20]) a.box(x - 200, cy - 220, Z0, x + 200, cy + 220, Z0 + 30); for (const x of [x0 + 40, x1 - 40]) { a.box(x - 30, cy - 30, Z0 + H * 0.2, x + 30, cy + 30, Z0 + H * 0.2 + 90); } }
        else for (const x of [x0 + 160, x1 - 160]) { if (v.k === 'mesh') a.box(x - 180, cy - 260, Z0, x + 180, cy + 260, Z0 + 30); else { a.tube([[x, cy, Z0 + 110], [x, cy - 300, Z0 + 20]], [17, 17], 8); a.tube([[x, cy, Z0 + 110], [x, cy + 300, Z0 + 20]], [17, 17], 8); a.tube([[x, cy - 300, Z0 + 20], [x, cy + 300, Z0 + 20]], [17, 17], 8); } }
        if (v.k !== 'gate') a.tube([[x1 - 20, cy, Z0 + ph], [x1 + 70, cy, Z0 + ph + 0], [x1 + 70, cy, Z0 + ph - 160]], [15, 15, 15], 6);
      }
      a.line(x0, cy, x1, cy, 'EQUIP-DETAIL'); a.log('Added the ' + (v.k === 'plastic' ? 'tapered block, hand slots, filler cap and drain plug' : 'rails, ' + (v.k === 'mesh' ? 'mesh infill' : 'vertical bars') + (v.k === 'gate' ? ', centre latch and post feet' : ', feet and end hook')) + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', title: 'Generic sports locker bay',
    desc: (v) => `Sports locker bay of ${v.n} ${v.tiers === 2 ? 'half-height ' : 'full-height '}lockers each ${v.lw} in wide: a steel carcass on a plinth with a sloped top, a louvered door and a vent grille per locker, a recessed latch handle, a number plate on each door${v.bench ? ' and a slatted bench with legs in front' : ''}.`,
    vs: [['4 full-height, 12 in wide', 48, 16, 72, 0, { n: 4, lw: 12, tiers: 1, bench: false }], ['6 full-height with bench, 15 in wide', 90, 34, 72, 0, { n: 6, lw: 15, tiers: 1, bench: true }], ['12 two-tier, 12 in wide', 72, 16, 72, 0, { n: 12, lw: 12, tiers: 2, bench: false }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, W } = a, dl = 16 * IN, yf = YB - dl; a.outline(); const cols = v.tiers === 2 ? v.n / 2 : v.n, cw = W / cols;
      a.box(X0, yf, Z0, X1, YB, Z0 + 100); a.box(X0, yf, Z0 + 100, X1, YB, Z1 - 60); prismX(a, [[yf, Z1 - 60], [YB, Z1 - 60], [YB, Z1], [yf + 60, Z1 - 20]], X0, X1);
      for (let c = 0; c < cols; c++) for (let t = 0; t < v.tiers; t++) {
        const x0 = X0 + c * cw + 8, x1 = X0 + (c + 1) * cw - 8, zb = Z0 + 120 + t * ((Z1 - 60 - 120 - Z0) / v.tiers), zt = Z0 + 120 + (t + 1) * ((Z1 - 60 - 120 - Z0) / v.tiers) - 10 + (t === v.tiers - 1 ? 60 : 0);
        a.box(x0, yf - 20, zb, x1, yf, zt); for (let k = 0; k < 4; k++) a.box(x0 + 30, yf - 26, zt - 280 + k * 30, x1 - 30, yf - 20, zt - 270 + k * 30);
        for (let k = 0; k < 3; k++) a.box(x0 + 30, yf - 26, zb + 140 + k * 30, x1 - 30, yf - 20, zb + 150 + k * 30); a.box(x1 - 70, yf - 40, (zb + zt) / 2 - 50, x1 - 40, yf - 20, (zb + zt) / 2 + 30); a.box(x0 + (x1 - x0) / 2 - 40, yf - 24, zt - 60, x0 + (x1 - x0) / 2 + 40, yf - 20, zt - 30);
      }
      if (v.bench) { const by = YF + 220; a.box(X0 + 40, by - 150, Z0 + 420, X1 - 40, by + 150, Z0 + 450); for (const x of [X0 + 120, X1 - 120]) { a.box(x - 20, by - 130, Z0, x + 20, by + 130, Z0 + 420); a.box(x - 50, by - 150, Z0, x + 50, by + 150, Z0 + 14); } a.box(X0 + 40, by - 150, Z0 + 440, X1 - 40, by - 130, Z0 + 460); }
      a.rect(X0, yf, X1, YB, 'EQUIP'); for (let c = 1; c < cols; c++) a.line(X0 + c * cw, yf, X0 + c * cw, YB, 'EQUIP-DETAIL'); a.log('Added the plinth, carcass and sloped top, louvered doors with vents, latches and number plates' + (v.bench ? ', and the bench' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', title: 'Generic sports ball cart',
    desc: (v) => v.k === 'hopper' ? `Ball hopper cart: a tall cone hopper on a three-leg wheeled stand with a hinged lid, a pour spout at the front and a tow handle.` : v.k === 'bag' ? `Ball bag cart: a canvas-style trough with sloped sides on a two-wheel tubular frame with a front prop leg and a tow handle.` : `${cap(v.kind)} ball cart: a wire basket made of ${v.rows} strands across and more along, on a tubular frame with two large rear wheels, two front casters and a tow handle.`,
    vs: [['wire basket, 36 in', 22, 36, 34, 0, { k: 'wire', kind: 'small wire', rows: 6, bw: 480, bl: 760 }], ['wire basket, 48 in', 26, 48, 36, 0, { k: 'wire', kind: 'large wire', rows: 8, bw: 580, bl: 1040 }], ['canvas bag cart, 40 in', 24, 40, 38, 0, { k: 'bag' }], ['ball hopper cart, 30 in', 30, 30, 52, 0, { k: 'hopper' }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx } = a, cy = YF / 2; a.outline();
      if (v.k === 'hopper') { for (let i = 0; i < 3; i++) { const t = (i / 3) * 2 * PI + PI / 2, gx = cx + 320 * m.cos(t), gy = cy + 320 * m.sin(t); a.tube([[cx, cy, Z0 + 520], [gx, gy, Z0 + 60]], [16, 16], 6); a.xcyl(gx - 14, gx + 14, gy, Z0 + 45, 45, 12); } a.cone(cx, cy, Z0 + 520, Z0 + 1300, 120, 330, 20); a.cyl(cx, cy, Z0 + 1300, Z0 + 1330, 345, 20); a.cone(cx, cy, Z0 + 1330, Z0 + 1390, 345, 90, 20); a.cone(cx, cy - 220, Z0 + 500, Z0 + 700, 60, 30, 10); ring(a, 'xy', cx, cy, Z0 + 1060, 275, 5, 24, 4); a.tube([[cx + 330, cy, Z0 + 1180], [cx + 400, cy, Z0 + 1220], [cx + 400, cy, Z0 + 1300]], [14, 14, 14], 6); a.circ(cx, cy, 330, 'EQUIP-DETAIL'); }
      else {
        const wy = YF + 120 + (v.k === 'wire' ? v.bl / 2 : 400), bw = v.k === 'wire' ? v.bw : 540, bl = v.k === 'wire' ? v.bl : 800, zb = Z0 + 320;
        for (const s of [-1, 1]) { a.xcyl(cx + s * (bw / 2 + 20) - 15, cx + s * (bw / 2 + 20) + 15, YB - 150, Z0 + 125, 125, 18); a.tube([[cx + s * (bw / 2 + 5), YB - 150, Z0 + 125], [cx + s * (bw / 2 - 5), YB - 220, zb]], [11, 11], 6); }
        if (v.k === 'wire') { for (const s of [-1, 1]) { a.caster(cx + s * (bw / 2 - 40), YF + 140, 260); a.tube([[cx + s * (bw / 2 - 40), YF + 160, Z0 + 130], [cx + s * (bw / 2 - 20), YF + 220, zb]], [10, 10], 6); }
          const y0 = YF + 130, y1 = y0 + bl; strands(a, [cx - bw / 2, y0, zb], [cx + bw / 2, y0, zb], [cx + bw / 2, y1, zb], [cx - bw / 2, y1, zb], v.rows, v.rows + 2, 2.6);
          strands(a, [cx - bw / 2, y0, zb], [cx + bw / 2, y0, zb], [cx + bw / 2 + 40, y0, zb + 360], [cx - bw / 2 - 40, y0, zb + 360], v.rows, 4, 2.6); strands(a, [cx - bw / 2, y1, zb], [cx + bw / 2, y1, zb], [cx + bw / 2 + 40, y1, zb + 360], [cx - bw / 2 - 40, y1, zb + 360], v.rows, 4, 2.6);
          for (const s of [-1, 1]) strands(a, [cx + s * bw / 2, y0, zb], [cx + s * bw / 2, y1, zb], [cx + s * (bw / 2 + 40), y1, zb + 360], [cx + s * (bw / 2 + 40), y0, zb + 360], v.rows + 2, 4, 2.6);
          const top = [[cx - bw / 2 - 40, y0, zb + 360], [cx + bw / 2 + 40, y0, zb + 360], [cx + bw / 2 + 40, y1, zb + 360], [cx - bw / 2 - 40, y1, zb + 360], [cx - bw / 2 - 40, y0, zb + 360]]; a.tube(top, top.map(() => 7), 6); a.rect(cx - bw / 2, y0, cx + bw / 2, y1, 'EQUIP-DETAIL'); }
        else { const y0 = YF + 110, y1 = YB - 120; prismY(a, [[cx - bw / 2 + 60, zb], [cx + bw / 2 - 60, zb], [cx + bw / 2 + 60, zb + 460], [cx - bw / 2 - 60, zb + 460]], y0, y1); a.box(cx - bw / 2 - 70, y0, zb + 440, cx + bw / 2 + 70, y1, zb + 470); a.tube([[cx - bw / 2, y0 + 20, zb], [cx - bw / 2 + 20, y0 + 60, Z0 + 40]], [10, 10], 6); a.tube([[cx + bw / 2, y0 + 20, zb], [cx + bw / 2 - 20, y0 + 60, Z0 + 40]], [10, 10], 6); a.rect(cx - bw / 2 - 60, y0, cx + bw / 2 + 60, y1, 'EQUIP-DETAIL'); }
        a.tube([[cx - bw / 2 + 20, YB - 220, zb], [cx - bw / 2 + 20, YB - 120, Z0 + a.H - 40], [cx + bw / 2 - 20, YB - 120, Z0 + a.H - 40], [cx + bw / 2 - 20, YB - 220, zb]], [11, 11, 11, 11], 6);
      }
      a.log('Added the ' + (v.k === 'hopper' ? 'cone hopper, lid, spout, stand and handle' : v.k === 'bag' ? 'sloped trough, wheel frame, prop legs and handle' : 'wire basket, frame, wheels, casters and handle') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', ft: true, title: 'Generic team canopy',
    desc: (v) => `Pop-up team canopy ${v.cw} x ${v.cl} ft: four steel legs with scissor truss frames on every side, a pyramid roof with a peak cap, a deep valance on all four edges and ${v.walls ? 'a back wall panel and ' : ''}four weighted foot plates.`,
    vs: [['10 x 10 ft', 11, 11, 120, 0, { cw: 10, cl: 10, walls: false }], ['10 x 15 ft', 11, 16, 120, 0, { cw: 10, cl: 15, walls: false }], ['13 x 13 ft with back wall', 14, 14, 126, 0, { cw: 13, cl: 13, walls: true }]],
    build: (a, v) => {
      const { Z0, YF, cx, H } = a, cy = YF / 2, hx = v.cw * FT / 2 - 30, hy = v.cl * FT / 2 - 30, ze = Z0 + 2200, zp = Z0 + H - 40; a.outline();
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const x = cx + sx * hx, y = cy + sy * hy; a.tube([[x, y, Z0 + 40], [x, y, ze]], [20, 20], 8); a.box(x - 110, y - 110, Z0, x + 110, y + 110, Z0 + 40); a.cyl(x, y, Z0 + 40, Z0 + 140, 55, 10); }
      for (const sy of [-1, 1]) { a.tube([[cx - hx, cy + sy * hy, ze - 200], [cx + hx, cy + sy * hy, ze]], [10, 10], 6); a.tube([[cx - hx, cy + sy * hy, ze], [cx + hx, cy + sy * hy, ze - 200]], [10, 10], 6); a.tube([[cx - hx, cy + sy * hy, ze], [cx + hx, cy + sy * hy, ze]], [14, 14], 6); }
      for (const sx of [-1, 1]) { a.tube([[cx + sx * hx, cy - hy, ze - 200], [cx + sx * hx, cy + hy, ze]], [10, 10], 6); a.tube([[cx + sx * hx, cy - hy, ze], [cx + sx * hx, cy + hy, ze - 200]], [10, 10], 6); a.tube([[cx + sx * hx, cy - hy, ze], [cx + sx * hx, cy + hy, ze]], [14, 14], 6); }
      frustum(a, cx, cy, ze, zp, hx + 160, hy + 160, 90, 90); a.cyl(cx, cy, zp, zp + 40, 70, 10);
      a.box(cx - hx - 160, cy - hy - 170, ze - 280, cx + hx + 160, cy - hy - 150, ze); a.box(cx - hx - 160, cy + hy + 150, ze - 280, cx + hx + 160, cy + hy + 170, ze); a.box(cx - hx - 170, cy - hy - 160, ze - 280, cx - hx - 150, cy + hy + 160, ze); a.box(cx + hx + 150, cy - hy - 160, ze - 280, cx + hx + 170, cy + hy + 160, ze);
      if (v.walls) a.box(cx - hx, cy + hy - 20, Z0 + 140, cx + hx, cy + hy, ze - 280);
      a.rect(cx - hx - 160, cy - hy - 160, cx + hx + 160, cy + hy + 160, 'EQUIP-DETAIL'); a.log('Added the legs and foot plates, scissor truss frames, pyramid roof, peak cap and the valance' + (v.walls ? ', and the back wall' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', title: 'Generic lane rope reel',
    desc: (v) => `Pool lane rope storage reel${v.dbl ? ' with two drums' : ''}: a wheeled tubular A-frame carrying ${v.dbl ? 'two big drums' : 'a big drum'} with side flanges and a coil of float discs, a hand crank with a handle on one end, a rope guide ring and a tow handle.`,
    vs: [['single drum, 25 m rope', 36, 30, 52, 0, { dbl: false, dr: 420 }], ['single drum, 50 m rope', 44, 34, 60, 0, { dbl: false, dr: 520 }], ['double drum', 76, 34, 60, 0, { dbl: true, dr: 520 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx, W } = a, cy = YF / 2, R = v.dr, zc = Z0 + 260 + R * 0.5; a.outline();
      const drums = v.dbl ? [-1, 1] : [0], dw = v.dbl ? W / 2 - 110 : W - 200;
      for (const s of [-1, 1]) { const x = s < 0 ? X0 + 50 : X1 - 50; a.tube([[x, cy - 330, Z0 + 120], [x, cy, zc]], [16, 16], 8); a.tube([[x, cy + 330, Z0 + 120], [x, cy, zc]], [16, 16], 8); a.tube([[x, cy - 330, Z0 + 120], [x, cy + 330, Z0 + 120]], [16, 16], 8); a.xcyl(x - 20, x + 20, cy - 330, Z0 + 110, 110, 16); a.xcyl(x - 20, x + 20, cy + 330, Z0 + 110, 110, 16); }
      a.xcyl(X0 + 40, X1 - 40, cy, zc, 22, 10); for (const d of drums) { const xc = cx + d * (W / 4 - 10), hw = dw / 2; a.xcyl(xc - hw, xc - hw + 22, cy, zc, R, 28); a.xcyl(xc + hw - 22, xc + hw, cy, zc, R, 28); a.xcyl(xc - hw, xc + hw, cy, zc, R * 0.55, 20); for (let i = 0; i < 8; i++) ring(a, 'yz', xc - hw + 40 + (i * (dw - 80)) / 7, cy, zc, R * 0.85, 22, 24, 5); a.rect(xc - hw, cy - R, xc + hw, cy + R, 'EQUIP-DETAIL'); }
      a.tube([[X1 - 40, cy, zc], [X1 - 5, cy, zc + 180], [X1 - 5, cy + 60, zc + 180]], [12, 12, 12], 6); a.xcyl(X1 - 45, X1 - 5, cy + 60, zc + 180, 17, 8);
      a.tube([[cx - 150, cy + 330, Z0 + 520], [cx - 150, cy + 420, Z0 + 700], [cx + 150, cy + 420, Z0 + 700], [cx + 150, cy + 330, Z0 + 520]], [13, 13, 13, 13], 6); ring(a, 'xz', cx, cy - 240, zc + R * 0.4, 70, 7, 20, 5);
      a.log('Added the wheeled A-frame, ' + (v.dbl ? 'two drums' : 'the drum') + ' with flanges and rope coil, crank, guide ring and tow handle (plan and 3D).');
    } }),

  fam({ cat: 'sport/venues', ft: true, title: 'Generic sports concession stand',
    desc: (v) => `Sports concession stand ${v.cw} x ${v.cl} ft: a plinth, a back wall and two side walls, ${v.win} open serving window${v.win > 1 ? 's' : ''} with a counter shelf and a roll-up shutter box above, an awning on struts, a menu board panel, back shelving with bins and a prep sink bay.`,
    vs: [['single window, 8 x 8 ft', 8, 8, 112, 0, { cw: 8, cl: 8, win: 1 }], ['double window, 12 x 8 ft', 12, 8, 112, 0, { cw: 12, cl: 8, win: 2 }], ['triple window, 16 x 10 ft', 16, 10, 112, 0, { cw: 16, cl: 10, win: 3 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx } = a, o = 200, x0 = X0 + o, x1 = X1 - o, y0 = YF + 700, y1 = YB - 40, wh = Z0 + 2400, wt = 90, zb = Z0 + 1050, zt = Z0 + 1900; a.outline();
      a.box(x0 - 40, y0 - 40, Z0, x1 + 40, y1 + 20, Z0 + 150); a.box(x0, y1 - wt, Z0 + 150, x1, y1, wh); a.box(x0, y0, Z0 + 150, x0 + wt, y1, wh); a.box(x1 - wt, y0, Z0 + 150, x1, y1, wh);
      const ww = (x1 - x0 - 2 * wt) / v.win; a.box(x0 + wt, y0, Z0 + 150, x1 - wt, y0 + wt, zb); a.box(x0 + wt, y0, zt, x1 - wt, y0 + wt, wh);
      for (let i = 1; i < v.win; i++) a.box(x0 + wt + ww * i - 50, y0, zb, x0 + wt + ww * i + 50, y0 + wt, zt);
      for (let i = 0; i < v.win; i++) { const xa = x0 + wt + ww * i + 50, xb = x0 + wt + ww * (i + 1) - 50; a.box(xa - 30, y0 - 260, zb, xb + 30, y0, zb + 40); a.box(xa, y0 - 40, zt - 120, xb, y0 + 20, zt); }
      a.box(x0 - 60, y0 - 700, wh - 40, x1 + 60, y0 + 40, wh); for (const x of [x0 - 30, x1 + 30]) { a.tube([[x, y0 - 660, wh - 40], [x, y0 - 40, zt + 300]], [14, 14], 6); }
      a.box(x0 + 100, y0 + 60, zt + 60, x1 - 100, y0 + 80, wh - 40); a.rect(x0 + 100, y0 + 60, x1 - 100, y0 + 80, 'EQUIP-DETAIL');
      for (let k = 0; k < 3; k++) { a.box(x0 + wt, y1 - wt - 260, Z0 + 700 + k * 450, x1 - wt, y1 - wt, Z0 + 720 + k * 450); for (let i = 0; i < 4; i++) a.box(x0 + 300 + i * ((x1 - x0 - 700) / 3), y1 - wt - 230, Z0 + 720 + k * 450, x0 + 300 + i * ((x1 - x0 - 700) / 3) + 200, y1 - wt - 40, Z0 + 920 + k * 450); }
      a.box(x0 + wt + 40, y0 + 200, Z0 + 150, x0 + wt + 760, y0 + 700, Z0 + 900); a.box(x0 + wt + 80, y0 + 250, Z0 + 900, x0 + wt + 720, y0 + 650, Z0 + 930);
      a.rect(x0 - 40, y0 - 40, x1 + 40, y1 + 20, 'EQUIP'); a.rect(x0 - 60, y0 - 700, x1 + 60, y0 + 40, 'EQUIP-DETAIL'); a.log('Added the plinth, walls, serving windows with counters and shutter boxes, awning on struts, menu board, back shelving and the sink bay (plan and 3D).');
    } }),
];
// @@VENUES_END

const ALL = [...COURTS, ...EQUIP, ...FIT, ...VENUES];
for (const f of ALL) if (f.ft) f.vs = f.vs.map(([l, w, d, ...r]) => [l, w * 12, d * 12, ...r]);
export default ALL;
