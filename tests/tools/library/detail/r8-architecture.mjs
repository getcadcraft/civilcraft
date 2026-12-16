/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, architecture: more envelope, circulation, detail and massing objects. Original geometry; generic building parts, not particular buildings. */
import { fam } from './r4-kit.mjs';

const IN = 25.4, m = Math, PI = Math.PI, RAD = PI / 180;
const area2 = (p) => p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0);
const ccw = (p) => (area2(p) < 0 ? p.slice().reverse() : p);
/** extrude a convex polygon of [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  if (area2(poly) < 0) poly = poly.slice().reverse();
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** extrude a convex polygon of [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  if (area2(poly) > 0) poly = poly.slice().reverse();
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** a convex [x,y] polygon between two heights */
const pr = (a, poly, z0, z1) => a.prism(ccw(poly), z0, z1);
/** a slanted member from p to q (both [x, z]) of thickness th, between y0 and y1 */
function mem(a, p, q, th, y0, y1) {
  const dx = q[0] - p[0], dz = q[1] - p[1], L = m.hypot(dx, dz) || 1, nx = (-dz / L) * th / 2, nz = (dx / L) * th / 2;
  return prismY(a, [[p[0] + nx, p[1] + nz], [q[0] + nx, q[1] + nz], [q[0] - nx, q[1] - nz], [p[0] - nx, p[1] - nz]], y0, y1);
}
/** a rotated plate in plan: centre (x, y), long axis angle ang (rad from +x), length L, width t, between z0 and z1 */
function plate(a, x, y, ang, L, t, z0, z1) {
  const c = m.cos(ang), s = m.sin(ang), hl = L / 2, ht = t / 2;
  return pr(a, [[x + c * hl - s * ht, y + s * hl + c * ht], [x + c * hl + s * ht, y + s * hl - c * ht], [x - c * hl + s * ht, y - s * hl - c * ht], [x - c * hl - s * ht, y - s * hl + c * ht]], z0, z1);
}
/** a straight flight along y (ori 'y') or x (ori 'x'): c = cross-axis centre, w width, ua to ub the run (ub < ua descends), za the floor level below the first riser */
function flightG(a, ori, c, w, ua, ub, za, n, r, o = {}) {
  const dir = ub > ua ? 1 : -1, g = m.abs(ub - ua) / n, sl = o.stringer ?? 220, th = o.tread ?? 45;
  const B = (u0, s0, z0, u1, s1, z1) => (ori === 'y' ? a.box(s0, m.min(u0, u1), z0, s1, m.max(u0, u1), z1) : a.box(m.min(u0, u1), s0, z0, m.max(u0, u1), s1, z1));
  const PR = (poly, s0, s1) => (ori === 'y' ? prismX(a, poly, s0, s1) : prismY(a, poly, s0, s1));
  const TB = (p, q, rr, sg = 8) => a.tube([p, q].map(([u, s, z]) => (ori === 'y' ? [s, u, z] : [u, s, z])), [rr, rr], sg);
  const uo = (f) => ua + dir * g * f;
  if (o.stringers !== false) for (const sx of [-1, 1]) {
    const s0 = sx > 0 ? c + w / 2 : c - w / 2 - 40, s1 = s0 + 40;
    PR([[uo(0), m.max(a.Z0, za + r - sl)], [uo(0), za + r - 25], [uo(n), za + r * n - 25], [uo(n), za + r * n - sl]], s0, s1);
  }
  for (let i = 0; i < n; i++) {
    const u0 = uo(i) - dir * (i ? 25 : 0), u1 = uo(i + 1), z = za + r * (i + 1);
    B(u0, c - w / 2, z - th, u1, c + w / 2, z);
    if (o.risers !== false) B(u0, c - w / 2, z - r, u0 + dir * 12, c + w / 2, z - th);
  }
  if (o.rail !== false) for (const sx of [-1, 1]) {
    const s = c + sx * (w / 2 + 20), hr = o.hr ?? 900;
    TB([uo(0.5), s, za + r + hr], [uo(n - 0.5), s, za + r * n + hr], 22);
    const nb = m.max(2, m.round(n / 2));
    for (let i = 0; i <= nb; i++) { const f = (i / nb) * (n - 1) + 0.5; TB([uo(f), s, za + r * (f + 0.5)], [uo(f), s, za + r * (f + 0.5) + hr - 25], 9, 6); }
  }
  const s0 = c - w / 2 - 40, s1 = c + w / 2 + 40;
  if (ori === 'y') { a.rect(s0, m.min(uo(0), uo(n)), s1, m.max(uo(0), uo(n)), 'EQUIP-DETAIL'); for (let i = 1; i < n; i++) a.line(c - w / 2, uo(i), c + w / 2, uo(i), 'EQUIP-DETAIL'); a.line(c, uo(0.3), c, uo(n - 0.3), 'EQUIP-DETAIL'); }
  else { a.rect(m.min(uo(0), uo(n)), s0, m.max(uo(0), uo(n)), s1, 'EQUIP-DETAIL'); for (let i = 1; i < n; i++) a.line(uo(i), c - w / 2, uo(i), c + w / 2, 'EQUIP-DETAIL'); a.line(uo(0.3), c, uo(n - 0.3), c, 'EQUIP-DETAIL'); }
}
/** points on an arc about (cx, cz): angles in radians measured from +x, k+1 samples */
const arcPts = (cx, cz, R, t0, t1, k) => Array.from({ length: k + 1 }, (_, i) => { const t = t0 + ((t1 - t0) * i) / k; return [cx + R * m.cos(t), cz + R * m.sin(t)]; });
/** an annular band between two concentric arcs, as k convex quads; alt makes every other block sit back */
function arcBand(a, cx, cz, R0, R1, t0, t1, k, y0, y1, alt = 0) {
  const A = arcPts(cx, cz, R0, t0, t1, k), B = arcPts(cx, cz, R1, t0, t1, k);
  for (let i = 0; i < k; i++) prismY(a, [A[i], A[i + 1], B[i + 1], B[i]], i % 2 ? y0 + alt : y0, y1);
}
const rows = (list) => list;

// ================================================================================== ENVELOPE
function louvreScreen(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a, gy = (YF + YB) / 2, pw = 70, rl = 80, bd = v.bd, th = 14, ang = v.ang * RAD;
  a.outline();
  const nb = m.max(1, m.ceil((W - pw) / 1300)), bw = (W - pw) / nb;
  a.box(X0, YF, Z0, X1, YB, Z0 + rl); a.box(X0, YF, Z1 - rl, X1, YB, Z1);
  for (let i = 0; i <= nb; i++) { const x = X0 + i * bw; a.box(x, YF, Z0 + rl, x + pw, YB, Z1 - rl); a.rect(x, YF, x + pw, YB, 'EQUIP-DETAIL'); }
  let count = 0;
  for (let i = 0; i < nb; i++) {
    const x0 = X0 + i * bw + pw, x1 = X0 + (i + 1) * bw;
    if (v.dir === 'h') {
      const hl = bd / 2, c = m.cos(ang), s = m.sin(ang);
      for (let z = Z0 + rl + v.pitch * 0.6; z < Z1 - rl - v.pitch * 0.3; z += v.pitch) {
        prismX(a, [[gy + c * hl - s * th / 2, z + s * hl + c * th / 2], [gy + c * hl + s * th / 2, z + s * hl - c * th / 2], [gy - c * hl + s * th / 2, z - s * hl - c * th / 2], [gy - c * hl - s * th / 2, z - s * hl + c * th / 2]], x0, x1);
        if (!i) count++;
      }
    } else {
      const hl = bd / 2, dd = [m.sin(ang), m.cos(ang)], pp = [m.cos(ang), -m.sin(ang)];
      for (let x = x0 + v.pitch * 0.5; x < x1 - v.pitch * 0.25; x += v.pitch) {
        pr(a, [[x + dd[0] * hl + pp[0] * th / 2, gy + dd[1] * hl + pp[1] * th / 2], [x + dd[0] * hl - pp[0] * th / 2, gy + dd[1] * hl - pp[1] * th / 2], [x - dd[0] * hl - pp[0] * th / 2, gy - dd[1] * hl - pp[1] * th / 2], [x - dd[0] * hl + pp[0] * th / 2, gy - dd[1] * hl + pp[1] * th / 2]], Z0 + rl, Z1 - rl);
        if (i === 0) a.line(x + dd[0] * hl, gy + dd[1] * hl, x - dd[0] * hl, gy - dd[1] * hl, 'EQUIP-DETAIL');
      }
    }
  }
  if (v.dir === 'h') a.line(X0 + pw, gy, X1 - pw, gy, 'EQUIP-DETAIL');
  a.log('Added the base and head rails, ' + (nb + 1) + ' posts and ' + (v.dir === 'h' ? 'horizontal blades set at ' + v.ang + ' degrees every ' + v.pitch + ' mm' : 'vertical fins turned ' + v.ang + ' degrees every ' + v.pitch + ' mm') + ' (plan and 3D).');
}
function revolving(a, v) {
  const { Z0, Z1 } = a, cx = a.cx, cy = a.cy, r = m.min(a.W, a.D) / 2 - 8, zc = Z1 - v.canopy * IN, n = v.n;
  const band = (r0, r1, t0, t1, z0, z1, k = 8) => { const A = arcPts(cx, cy, r0, t0, t1, k), B = arcPts(cx, cy, r1, t0, t1, k); for (let i = 0; i < k; i++) pr(a, [A[i], A[i + 1], B[i + 1], B[i]], z0, z1); };
  a.circ(cx, cy, r, 'EQUIP'); a.circ(cx, cy, 50, 'EQUIP-DETAIL');
  a.cyl(cx, cy, Z0, Z0 + 50, r + 4, 36);
  const walls = [[-55, 55], [125, 235]];
  for (const [d0, d1] of walls) {
    const t0 = d0 * RAD, t1 = d1 * RAD;
    band(r - 40, r, t0, t1, Z0 + 50, Z0 + 330); band(r - 40, r, t0, t1, zc - 90, zc);
    band(r - 22, r - 8, t0, t1, Z0 + 330, zc - 90);
    for (const t of [t0, t1, (t0 + t1) / 2]) a.cyl(cx + (r - 20) * m.cos(t), cy + (r - 20) * m.sin(t), Z0 + 50, zc, 28, 8);
    a.arc(cx, cy, r, d0, d1, 'EQUIP');
  }
  a.cyl(cx, cy, zc, Z1, r + 30, 36); a.cyl(cx, cy, Z1 - 30, Z1 + 0.01, r + 30, 36);
  a.cyl(cx, cy, Z0 + 50, zc, 50, 14);
  for (let i = 0; i < n; i++) {
    const ang = (v.rot + (360 * i) / n) * RAD, L = r - 30 - 80, mx = cx + m.cos(ang) * (80 + L / 2), my = cy + m.sin(ang) * (80 + L / 2);
    plate(a, mx, my, ang, L, 18, Z0 + 140, zc - 40);
    plate(a, mx, my, ang, L, 40, Z0 + 100, Z0 + 140); plate(a, mx, my, ang, L, 40, zc - 40, zc - 10);
    const tx = cx + m.cos(ang) * (r - 50), ty = cy + m.sin(ang) * (r - 50); a.cyl(tx, ty, Z0 + 100, zc - 10, 22, 8);
    a.line(cx, cy, cx + m.cos(ang) * (r - 30), cy + m.sin(ang) * (r - 30), 'EQUIP-DETAIL');
  }
  a.log('Added the floor disc, a drum with two curved glass walls on kick rails with mullions, the canopy, a centre post and ' + n + ' glass wings with stiles and rails (plan and 3D).');
}
function sawtooth(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, D } = a, n = v.n, ts = D / n, ht = v.ht * IN, zb = Z0 + v.wall * IN, zt = zb + ht;
  a.outline(); a.box(X0, YF, Z0, X1, YB, zb); a.box(X0, YF, zb - 120, X1, YB, zb);
  const nm = m.max(2, m.round((X1 - X0) / 1500));
  for (let i = 0; i < n; i++) {
    const ya = YF + i * ts, yb = ya + ts;
    prismX(a, [[ya, zt], [yb, zb + 90], [yb, zb], [ya, zt - 90]], X0, X1);
    a.box(X0 + 110, ya + 30, zb, X1 - 110, ya + 44, zt - 90); a.box(X0 + 110, ya, zb, X1 - 110, ya + 50, zb + 60); a.box(X0 + 110, ya, zt - 150, X1 - 110, ya + 50, zt - 90);
    for (let k = 0; k <= nm; k++) { const x = X0 + 110 + ((X1 - X0 - 220 - 50) * k) / nm; a.box(x, ya, zb, x + 50, ya + 70, zt - 90); }
    prismX(a, [[ya, zb], [yb, zb], [ya, zt - 90]], X0, X0 + 110); prismX(a, [[ya, zb], [yb, zb], [ya, zt - 90]], X1 - 110, X1);
    a.box(X0, ya, zt - 90, X1, ya + 70, zt); a.line(X0, ya, X1, ya, 'EQUIP-DETAIL'); a.line(X0, yb - 10, X1, yb - 10, 'EQUIP-HIDDEN');
  }
  a.log('Added ' + n + ' sawtooth bays: a sloping roof sheet, a vertical glazed face with mullions, rails and gable ends, over a clerestory wall (plan and 3D).');
}
function pergola(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a, pw = 140, nx = v.nx, zb0 = Z1 - 300;
  a.outline('EQUIP-DETAIL');
  const xs = Array.from({ length: nx }, (_, i) => X0 + pw / 2 + (i * (W - pw)) / (nx - 1)), ys = [YF + pw / 2 + 200, YB - pw / 2 - 200];
  for (const y of ys) for (const x of xs) {
    a.box(x - 100, y - 100, Z0, x + 100, y + 100, Z0 + 12); a.box(x - pw / 2, y - pw / 2, Z0 + 12, x + pw / 2, y + pw / 2, zb0);
    a.rect(x - pw / 2, y - pw / 2, x + pw / 2, y + pw / 2, 'EQUIP');
  }
  for (const y of ys) {
    a.box(X0, y - 45, zb0, X1, y + 45, zb0 + 180);
    for (let i = 0; i < nx; i++) { const x = xs[i]; if (i) mem(a, [x - pw / 2, zb0 - 450], [x - pw / 2 - 450, zb0], 70, y - 35, y + 35); if (i < nx - 1) mem(a, [x + pw / 2, zb0 - 450], [x + pw / 2 + 450, zb0], 70, y - 35, y + 35); }
  }
  const nr = m.floor(W / v.rs) + 1, zr = zb0 + 180;
  for (let i = 0; i < nr; i++) { const x = X0 + 30 + ((W - 60) * i) / (nr - 1); a.box(x - 30, YF, zr, x + 30, YB, zr + 100); a.line(x, YF, x, YB, 'EQUIP-HIDDEN'); }
  if (v.slats) for (let y = YF + 40; y < YB - 40; y += 160) a.box(X0, y, zr + 100, X1, y + 70, Z1);
  else a.box(X0, YF, zr + 100, X1, YF + 40, Z1);
  a.log('Added ' + nx * 2 + ' posts on base plates, two beams with knee braces, ' + nr + ' rafters' + (v.slats ? ' and a slatted top' : '') + ' (plan and 3D).');
}
function archWindow(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a, cx = a.cx, gy = (YF + YB) / 2, ring = 150, wi = W - 300, sill = 90;
  const seg = v.kind === 'seg', rs = seg ? wi * 0.22 : wi / 2, R = seg ? (wi * wi / 4 + rs * rs) / (2 * rs) : wi / 2, th = m.asin(wi / 2 / R);
  const zs = Z1 - rs - ring, zc = zs + rs - R, y0 = YF, y1 = YB, k = 13;
  a.outline();
  a.box(X0 - 0, y0, Z0, X1, y1 - 0, Z0 + sill); a.box(X0, YF, Z0 + sill, X0 + 150, YB, zs); a.box(X1 - 150, YF, Z0 + sill, X1, YB, zs);
  const t0 = PI / 2 + th, t1 = PI / 2 - th; // sweep left to right through the apex
  arcBand(a, cx, zc, R, R + ring, t0, t1, k, y0, y1, 22);
  if (seg) { const zk = zs + ring * m.cos(th); a.box(X0, YF, zs, X0 + 150, YB, zk); a.box(X1 - 150, YF, zs, X1, YB, zk); }
  const I = arcPts(cx, zc, R - 5, t0, t1, k);
  prismY(a, [[cx - wi / 2, zs], ...I.map((p) => p), [cx + wi / 2, zs]].filter((p, i, arr) => i === 0 || p[0] !== arr[i - 1][0] || p[1] !== arr[i - 1][1]), gy - 7, gy + 7);
  a.box(cx - wi / 2, gy - 7, Z0 + sill, cx + wi / 2, gy + 7, zs);
  a.box(cx - wi / 2, gy - 28, Z0 + sill, cx - wi / 2 + 55, gy + 28, zs); a.box(cx + wi / 2 - 55, gy - 28, Z0 + sill, cx + wi / 2, gy + 28, zs);
  a.box(cx - wi / 2, gy - 28, Z0 + sill, cx + wi / 2, gy + 28, Z0 + sill + 70);
  arcBand(a, cx, zc, R - 55, R, t0, t1, k, gy - 28, gy + 28);
  const hh = zs - Z0 - sill;
  for (let i = 1; i < v.cols; i++) { const x = cx - wi / 2 + (wi * i) / v.cols, zt = zc + m.sqrt(R * R - (x - cx) ** 2); a.box(x - 15, gy - 20, Z0 + sill, x + 15, gy + 20, zt - 40); }
  for (let j = 1; j < v.rows; j++) { const z = Z0 + sill + (hh * j) / v.rows; a.box(cx - wi / 2, gy - 20, z - 15, cx + wi / 2, gy + 20, z + 15); }
  a.rect(X0 + 150, YF + D * 0.25, X1 - 150, YB - D * 0.25, 'EQUIP-DETAIL'); a.line(X0 + 150, gy, X1 - 150, gy, 'EQUIP-DETAIL');
  a.log('Added the sill, jambs, a ' + (seg ? 'segmental' : 'semicircular') + ' arch of alternating voussoirs, the frame, glass and ' + v.cols + ' x ' + v.rows + ' glazing bars (plan and 3D).');
}
function eave(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W } = a, tn = m.tan(v.pitch * RAD), ovh = v.ovh * IN, y0 = YF + 110, yw = YB - 220, zp = Z0 + ovh * tn + 450, zt = zp - (yw - y0) * tn;
  a.outline('EQUIP-DETAIL');
  a.box(X0, yw, Z0, X1, YB, zp); a.box(X0, yw - 20, zp - 90, X1, YB, zp);
  const nr = m.floor(W / v.rs) + 1, zbk = (y) => zp + (y - yw) * tn;
  for (let i = 0; i < nr; i++) { const x = X0 + 25 + ((W - 50) * i) / (nr - 1); prismX(a, [[y0, zt], [YB, zbk(YB)], [YB, zbk(YB) + 150], [y0, zt + 150]], x - 25, x + 25); a.line(x, y0, x, YB, 'EQUIP-HIDDEN'); }
  prismX(a, [[y0 - 25, zt + 150 - 25 * tn], [YB, zbk(YB) + 150], [YB, zbk(YB) + 175], [y0 - 25, zt + 175 - 25 * tn]], X0, X1);
  prismX(a, [[y0 - 30, zt + 175 - 30 * tn], [YB, zbk(YB) + 175], [YB, zbk(YB) + 205], [y0 - 30, zt + 205 - 30 * tn]], X0, X1);
  a.box(X0, y0, zt - 5, X1, yw, zt + 15); a.box(X0, y0, zt - 5, X1, y0 + 25, zt + 150);
  const gz = zt - 60;
  a.box(X0, YF, gz, X1, YF + 8, gz + 100); a.box(X0, YF, gz, X1, YF + 105, gz + 8); a.box(X0, YF + 97, gz, X1, YF + 105, gz + 100);
  for (let x = X0 + 150; x < X1 - 100; x += 450) a.box(x, y0 - 10, gz + 100, x + 15, YF + 100, gz + 105);
  const dx = X1 - 90; a.cyl(dx, YF + 52, Z0, gz, 38, 12); a.cyl(dx, YF + 52, gz, gz + 3, 38, 12);
  for (const z of [Z0 + 300, gz - 300]) a.box(dx - 45, YF + 52 - 6, z, dx + 45, YF + 52 + 6, z + 25);
  a.rect(X0, YF, X1, YF + 105, 'EQUIP-DETAIL'); a.circ(dx, YF + 52, 38, 'EQUIP');
  a.log('Added the wall with a plate, ' + nr + ' rafters with tails, the deck and tile layer, the fascia and soffit, a gutter with brackets and a downpipe (plan and 3D).');
}

// ================================================================================== CIRCULATION
function ladderStair(a, v) {
  const { X0, X1, YF, YB, Z0 } = a, n = v.n, r = v.r, g = v.g, w = v.wd, c = a.cx, ua = YF + 40, ub = ua + n * g, ztop = Z0 + r * n, hr = 900;
  a.outline('EQUIP-DETAIL');
  flightG(a, 'y', c, w, ua, ub, Z0, n, r, { risers: false, tread: v.tread, stringer: v.sl, hr });
  a.box(c - w / 2 - 40, ub, ztop - 70, c + w / 2 + 40, YB, ztop); a.rect(c - w / 2 - 40, ub, c + w / 2 + 40, YB, 'EQUIP');
  const TB = (p, q, rr, sg = 8) => a.tube([p, q], [rr, rr], sg);
  for (const sx of [-1, 1]) {
    const s = c + sx * (w / 2 + 20);
    TB([s, ub - g * 0.5, ztop + hr], [s, YB - 25, ztop + hr], 22); TB([s, YB - 25, ztop], [s, YB - 25, ztop + hr], 11, 6); TB([s, ub + (YB - ub) / 2, ztop], [s, ub + (YB - ub) / 2, ztop + hr - 20], 9, 6);
    if (v.mid) { TB([s, ua + g * 0.5, Z0 + r + hr * 0.5], [s, ub - g * 0.5, ztop + hr * 0.5], 12, 6); TB([s, ub - g * 0.5, ztop + hr * 0.5], [s, YB - 25, ztop + hr * 0.5], 12, 6); }
    a.box(s - 60, ua - 30, Z0, s + 60, ua + 100, Z0 + 12);
  }
  TB([c - w / 2 - 20, YB - 25, ztop + hr], [c + w / 2 + 20, YB - 25, ztop + hr], 22);
  if (v.mid) { TB([c - w / 2 - 20, YB - 25, ztop + hr * 0.5], [c + w / 2 + 20, YB - 25, ztop + hr * 0.5], 12, 6); a.box(c - w / 2, ub + 5, ztop, c + w / 2, ub + 12, ztop + 100); for (const sx of [-1, 1]) a.box(c + sx * (w / 2) - 6, ub + 5, ztop, c + sx * (w / 2) + 6, YB - 30, ztop + 100); }
  a.log('Added ' + n + ' treads on two ' + (v.mid ? 'channel stringers with foot plates' : 'stringers') + ', pipe handrails with posts' + (v.mid ? ' and a mid rail, a top landing with toe plates' : ' and a small top platform with a guard') + ' (plan and 3D).');
}
function amphi(a, v) {
  const { X0, X1, YF, YB, Z0, W, D } = a, n = v.n, r = v.r, g = v.g, wl = 250, cx = a.cx;
  a.outline();
  for (let i = 0; i < n; i++) {
    const ya = YF + i * g, zt = Z0 + r * (i + 1);
    a.box(X0, ya, Z0, X1, YB, zt); a.box(X0, ya, zt - 40, X1, ya + 28, zt);
    const ye = i === n - 1 ? YB : ya + g;
    for (const [x0, x1] of [[X0, X0 + wl], [X1 - wl, X1]]) { a.box(x0, ya, zt, x1, ye, zt + 380); a.box(x0 - (x0 === X0 ? 0 : 20), ya, zt + 380, x1 + (x0 === X0 ? 20 : 0), ye, zt + 420); }
    a.line(X0 + wl, ya, X1 - wl, ya, 'EQUIP-DETAIL');
  }
  const zt = Z0 + r * n, hr = 1000;
  a.box(X0, YB - 200, zt, X1, YB, zt + 450);
  a.tube([[X0 + 100, YB - 100, zt + 450 + hr * 0.5], [X1 - 100, YB - 100, zt + 450 + hr * 0.5]], [20, 20], 8);
  for (let x = X0 + 150; x < X1 - 100; x += 1200) a.tube([[x, YB - 100, zt + 450], [x, YB - 100, zt + 450 + hr * 0.5]], [14, 14], 6);
  if (v.aisle) for (const sx of [-1, 1]) {
    const x = cx + sx * 650;
    a.tube([[x, YF + g * 0.5, Z0 + r + 850], [x, YF + (n - 0.5) * g, zt + 850]], [20, 20], 8);
    for (let i = 0; i < n; i += 2) a.tube([[x, YF + (i + 0.5) * g, Z0 + r * (i + 1)], [x, YF + (i + 0.5) * g, Z0 + r * (i + 1) + 850]], [12, 12], 6);
    a.line(x, YF, x, YB, 'EQUIP-DETAIL');
  }
  a.log('Added ' + n + ' stepped seating tiers with nosings, side walls stepping up with copings, a back wall with a guard rail' + (v.aisle ? ' and a central aisle with two handrails' : '') + ' (plan and 3D).');
}
function glazedCore(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W } = a, s = v.s, r = 165, g = v.g, wd = v.wd, wall = 130, fh = 18 * r, slab = 150, zf = (k) => Z0 + slab + k * fh;
  const yFl = YF + wall, yBl = YB - wall, ua = yFl + 1100, ub = ua + 9 * g, cA = X0 + wall + wd / 2, cB = X1 - wall - wd / 2, zr = Z1;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + slab);
  for (const x of [X0, X1 - wall]) for (const y of [YF, YB - wall]) a.box(x, y, Z0 + slab, x + wall, y + wall, zr - 200);
  a.box(X0, YF, zr - 200, X1, YB, zr); a.box(X0 - 0, YF, zr - 260, X1, YF + 12, zr - 200);
  const glaze = (x0, y0, x1, y1, door) => { // a wall of glass between posts, with transoms at every floor
    const alongX = (x1 - x0) > (y1 - y0), L = alongX ? x1 - x0 : y1 - y0, nm = m.max(1, m.round(L / 1100));
    for (let k = 1; k <= s; k++) { const z = zf(k) - 100; a.box(x0, y0, z, x1, y1, z + 100); }
    a.box(x0, y0, zr - 360, x1, y1, zr - 260);
    a.box(x0, y0, zf(0), x1, y1, zf(0) + 80);
    for (let i = 1; i < nm; i++) { if (alongX) a.box(x0 + (L * i) / nm - 25, y0 - 6, zf(0), x0 + (L * i) / nm + 25, y1 + 6, zr - 260); else a.box(x0 - 6, y0 + (L * i) / nm - 25, zf(0), x1 + 6, y0 + (L * i) / nm + 25, zr - 260); }
    if (door) { const dx0 = x0 + L / 2 - 500, dx1 = dx0 + 1000; a.box(x0, y0 + 0.5, zf(0) + 80, dx0 - 40, y1 - 0.5, zf(0) + 2200); a.box(dx1 + 40, y0 + 0.5, zf(0) + 80, x1, y1 - 0.5, zf(0) + 2200);
      a.frame(dx0, zf(0), dx1, zf(0) + 2200, y0 - 30, y0 + 40, 60); a.box(dx0 + 60, y0 + 6, zf(0) + 60, dx1 - 60, y0 + 20, zf(0) + 2140); a.ycyl(y0 - 90, y0 - 30, dx1 - 120, zf(0) + 1000, 14, 8);
      a.line(dx0, y0, dx0, y0 - 1000, 'EQUIP-SWING'); a.arc(dx0, y0, 1000, 270, 360); a.box(x0, y0 + 0.5, zf(0) + 2200, x1, y1 - 0.5, zr - 360); }
    else a.box(x0, y0 + 0.5, zf(0) + 80, x1, y1 - 0.5, zr - 260);
  };
  glaze(X0 + wall, YF + 58, X1 - wall, YF + 72, true); glaze(X0 + wall, YB - 72, X1 - wall, YB - 58, false); glaze(X0 + 58, YF + wall, X0 + 72, YB - wall, false); glaze(X1 - 72, YF + wall, X1 - 58, YB - wall, false);
  for (let k = 0; k <= s; k++) {
    a.box(X0 + wall, yFl, zf(k) - (k ? slab : 0) - (k ? 0 : 0), X1 - wall, ua, zf(k));
    if (k < s) {
      const zm = zf(k) + 9 * r;
      flightG(a, 'y', cA, wd, ua, ub, zf(k), 9, r, { hr: 900 });
      flightG(a, 'y', cB, wd, ub, ua, zm, 9, r, { hr: 900 });
      a.box(X0 + wall, ub, zm - slab, X1 - wall, yBl, zm);
    }
  }
  a.log('Added a glazed tower of four corner posts, glass walls with mullions and floor transoms, an entrance door with a swing, a roof slab and ' + s + ' storeys of two-flight stairs with mid landings and rails (plan and 3D).');
}
function rampLanding(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W } = a, rise = v.rise * IN, run = rise * v.ratio, ya = YF, yb = YF + run, zt = Z0 + rise, hr = 900;
  a.outline('EQUIP-DETAIL');
  prismX(a, [[ya, Z0], [yb, Z0], [yb, zt]], X0, X1); a.box(X0, yb, Z0, X1, YB, zt);
  a.rect(X0, ya, X1, yb, 'EQUIP'); a.rect(X0, yb, X1, YB, 'EQUIP');
  for (let u = ya + 600; u < yb; u += 600) a.line(X0, u, X1, u, 'EQUIP-DETAIL'); a.line(a.cx, ya, a.cx, yb, 'EQUIP-DETAIL');
  const sx = [X0 + 70, X1 - 70];
  const zs = (y) => Z0 + rise * m.min(1, (y - ya) / run);
  if (v.guard === 'wall') {
    for (const [x0, x1] of [[X0, X0 + 180], [X1 - 180, X1]]) { prismX(a, [[ya, Z0], [yb, zt], [yb, zt + 1000], [ya, Z0 + 1000]], x0, x1); a.box(x0, yb, zt, x1, YB, zt + 1000); }
    a.box(X0, YB - 180, zt, X1, YB, zt + 1000);
    for (const [x0, x1] of [[X0, X0 + 180], [X1 - 180, X1]]) { prismX(a, [[ya, Z0 + 1000], [yb, zt + 1000], [yb, zt + 1040], [ya, Z0 + 1040]], x0 - 10, x1 + 10); a.box(x0 - 10, yb, zt + 1000, x1 + 10, YB, zt + 1040); }
    a.box(X0, YB - 190, zt + 1000, X1, YB, zt + 1040);
    a.tube([[X0 + 260, ya, Z0 + 850], [X0 + 260, yb, zt + 850]], [20, 20], 8); a.tube([[X1 - 260, ya, Z0 + 850], [X1 - 260, yb, zt + 850]], [20, 20], 8);
  } else {
    for (const x of sx) {
      prismX(a, [[ya, Z0], [yb, zt], [yb, zt + 100], [ya, Z0 + 100]], x - 70, x + 70);
      const np = m.ceil(run / 1200), top = (y) => zs(y) + hr;
      a.tube([[x, ya + 40, top(ya + 40)], [x, yb, top(yb)], [x, YB - 40, zt + hr]], [22, 22, 22], 8);
      a.tube([[x, ya + 40, zs(ya + 40) + 450], [x, yb, zt + 450], [x, YB - 40, zt + 450]], [14, 14, 14], 8);
      for (let i = 0; i <= np; i++) { const y = ya + 40 + ((run - 40) * i) / np; a.tube([[x, y, zs(y) + 100], [x, y, zs(y) + hr]], [14, 14], 6); }
      for (let y = yb + 600; y < YB - 40; y += 800) a.tube([[x, y, zt], [x, y, zt + hr]], [14, 14], 6);
      a.tube([[x, YB - 40, zt], [x, YB - 40, zt + hr]], [14, 14], 6);
      a.box(x - 70, yb, zt, x + 70, YB, zt + 100);
    }
    a.tube([[sx[0], YB - 40, zt + hr], [sx[1], YB - 40, zt + hr]], [22, 22], 8); a.tube([[sx[0], YB - 40, zt + 450], [sx[1], YB - 40, zt + 450]], [14, 14], 8);
  }
  a.log('Added a solid ramp at 1:' + v.ratio + ' rising ' + v.rise + ' in to a level landing, ' + (v.guard === 'wall' ? 'guard walls with coped tops and a handrail on each side' : 'upstand kerbs, posts with a top rail and a mid rail on both sides') + ' and a landing guard (plan and 3D).');
}
function liftCar(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a, cx = a.cx, t = 45, zf = Z0 + 80, zc = Z1 - 100, dh = v.doorH * IN, dw = v.doorW * IN;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, zf); a.box(X0, YF, zc, X1, YB, Z1);
  a.box(cx - W * 0.3, YF + D * 0.2, zc - 14, cx + W * 0.3, YB - D * 0.2, zc); a.rect(cx - W * 0.3, YF + D * 0.2, cx + W * 0.3, YB - D * 0.2, 'EQUIP-DETAIL');
  a.box(X0, YF + 150, zf, X0 + t, YB, zc); a.box(X1 - t, YF + 150, zf, X1, YB, zc);
  if (v.glass) { a.box(X0, YB - 60, zf, X1, YB, zf + 120); a.box(X0, YB - 60, zc - 120, X1, YB, zc); for (const x of [X0, X1 - 60]) a.box(x, YB - 60, zf, x + 60, YB, zc); a.box(X0 + 60, YB - 30, zf + 120, X1 - 60, YB - 18, zc - 120); }
  else { a.box(X0, YB - t, zf, X1, YB, zc); a.box(cx - W * 0.33, YB - t - 12, zf + 1000, cx + W * 0.33, YB - t, zc - 300); }
  a.box(X0, YF + 150, zf, X1, YF + 150 + 6, zf + 1);
  const x0 = cx - dw / 2, x1 = cx + dw / 2, zh = zf + dh;
  a.box(X0, YF, zh, X1, YF + 160, zc); a.box(X0, YF, zf, x0, YF + 160, zh); a.box(x1, YF, zf, X1, YF + 160, zh);
  a.box(x0, YF + 20, zf - 80, x1, YF + 120, zf);
  if (v.door === 'c') for (const [p, q, o] of [[x0, cx, 40], [cx, x1, 75]]) a.box(p + 10, YF + o, zf, q - 10, YF + o + 28, zh - 8);
  else { a.box(x0, YF + 40, zf, x1 - 150, YF + 68, zh - 8); a.box(x1 - 150, YF + 40, zf, x1, YF + 68, zh - 8); }
  const px = X1 - t - 8; a.box(px - 70, YF + 160, zf + 900, px, YF + 330, zf + 1600); 
  for (let i = 0; i < 6; i++) a.xcyl(px - 90, px - 70, YF + 195 + (i % 2) * 70, zf + 950 + m.floor(i / 2) * 200, 14, 8);
  a.box(cx - 150, YF + 160, zh - 5, cx + 150, YF + 175, zh + 95);
  const hrZ = zf + 900;
  for (const [x, y0, y1] of [[X0 + t + 40, YF + 170, YB - (v.glass ? 70 : t + 40)], [X1 - t - 40, YF + 170, YB - (v.glass ? 70 : t + 40)]]) a.tube([[x, y0, hrZ], [x, y1, hrZ]], [20, 20], 8);
  a.tube([[X0 + t + 40, YB - (v.glass ? 70 : t + 40), hrZ], [X1 - t - 40, YB - (v.glass ? 70 : t + 40), hrZ]], [20, 20], 8);
  for (const y of [YF + 600, YB - 400]) for (const x of [X0 + t, X1 - t]) a.xcyl(m.min(x, x + (x < cx ? 40 : -40)), m.max(x, x + (x < cx ? 40 : -40)), y, hrZ, 8, 6);
  a.line(x0, YF + 55, x1, YF + 55, 'EQUIP-DETAIL'); a.line(cx, YF + 20, cx, YF + 90, 'EQUIP-DETAIL');
  a.line(X0 + t + 40, YF + 170, X0 + t + 40, YB - t - 40, 'EQUIP-HIDDEN'); a.line(X1 - t - 40, YF + 170, X1 - t - 40, YB - t - 40, 'EQUIP-HIDDEN');
  a.log('Added the floor and canopy, a car with side and ' + (v.glass ? 'glazed' : 'mirrored') + ' back walls, three handrails on brackets, a ceiling light panel, ' + (v.door === 'c' ? 'centre-opening' : 'side-opening') + ' doors in a frame with a sill, a position indicator and a button panel (plan and 3D).');
}
const mmI = (mm) => m.ceil(mm / IN * 10) / 10;
function ladderRow(label, floorIn, deg, wdIn, extra = {}) {
  const n = m.round(floorIn / 8), r = (floorIn * IN) / n, g = r / m.tan(deg * RAD), wd = wdIn * IN;
  return [label, mmI(wd + 100), mmI(40 + n * g + 700), mmI(n * r + 940), 0, { n, r, g, wd, ...extra }];
}
const ENV = [
  fam({ cat: 'architecture/envelope', title: 'Generic louvred screen panel', desc: (v) => `Screen panel with base and head rails, ${v.dir === 'h' ? 'horizontal blades set at ' + v.ang + ' degrees' : 'vertical fins turned ' + v.ang + ' degrees'} every ${v.pitch} mm between posts at about 1.3 m centres.`,
    vs: [
      ['horizontal 80 mm blades, 36 x 72 in', 36, 5, 72, 0, { dir: 'h', bd: 80, pitch: 70, ang: 45 }],
      ['horizontal 100 mm blades, 48 x 96 in', 48, 6, 96, 0, { dir: 'h', bd: 100, pitch: 85, ang: 45 }],
      ['horizontal 100 mm blades, 96 x 96 in', 96, 6, 96, 0, { dir: 'h', bd: 100, pitch: 85, ang: 45 }],
      ['horizontal 150 mm blades, 96 x 120 in', 96, 9, 120, 0, { dir: 'h', bd: 150, pitch: 130, ang: 35 }],
      ['horizontal flat 120 mm blades, 48 x 96 in', 48, 6, 96, 0, { dir: 'h', bd: 120, pitch: 110, ang: 8 }],
      ['vertical 100 mm fins, 60 x 108 in', 60, 6, 108, 0, { dir: 'v', bd: 100, pitch: 130, ang: 40 }],
      ['vertical 160 mm fins, 96 x 120 in', 96, 9, 120, 0, { dir: 'v', bd: 160, pitch: 200, ang: 30 }],
      ['vertical 120 mm fins, 48 x 84 in', 48, 7, 84, 0, { dir: 'v', bd: 120, pitch: 150, ang: 55 }]],
    build: louvreScreen }),
  fam({ cat: 'architecture/envelope', title: 'Generic revolving door entrance', desc: (v) => `Drum entrance with two curved glass walls on kick rails, a canopy, a centre post and ${v.n} glass wings with stiles and rails.`,
    vs: [
      ['3 wings, 72 in diameter', 72, 72, 96, 0, { n: 3, rot: 15, canopy: 10 }], ['3 wings, 78 in diameter', 78, 78, 100, 0, { n: 3, rot: 40, canopy: 10 }], ['3 wings, 84 in diameter', 84, 84, 102, 0, { n: 3, rot: 70, canopy: 12 }],
      ['3 wings, 96 in diameter', 96, 96, 108, 0, { n: 3, rot: 25, canopy: 12 }], ['4 wings, 78 in diameter', 78, 78, 100, 0, { n: 4, rot: 20, canopy: 10 }], ['4 wings, 84 in diameter', 84, 84, 102, 0, { n: 4, rot: 45, canopy: 12 }],
      ['4 wings, 96 in diameter', 96, 96, 108, 0, { n: 4, rot: 30, canopy: 12 }], ['4 wings, 108 in diameter, tall', 108, 108, 120, 0, { n: 4, rot: 10, canopy: 14 }]],
    build: revolving }),
  fam({ cat: 'architecture/envelope', title: 'Generic sawtooth roof section', desc: (v) => `${v.n} sawtooth bays: a sloping roof sheet, a vertical glazed face with mullions, rails and gable ends over a clerestory wall.`,
    vs: [
      ['3 bays, 24 x 30 ft', 288, 360, 168, 0, { n: 3, ht: 48, wall: 120 }], ['4 bays, 20 x 32 ft', 240, 384, 156, 0, { n: 4, ht: 48, wall: 108 }], ['4 bays, 30 x 40 ft', 360, 480, 198, 0, { n: 4, ht: 54, wall: 144 }],
      ['5 bays, 40 x 60 ft', 480, 720, 228, 0, { n: 5, ht: 60, wall: 168 }], ['6 bays, 30 x 60 ft', 360, 720, 174, 0, { n: 6, ht: 54, wall: 120 }], ['6 bays, 48 x 72 ft', 576, 864, 234, 0, { n: 6, ht: 66, wall: 168 }],
      ['3 bays, 30 x 45 ft, deep', 360, 540, 252, 0, { n: 3, ht: 72, wall: 180 }], ['8 bays, 40 x 80 ft', 480, 960, 204, 0, { n: 8, ht: 60, wall: 144 }]],
    build: sawtooth }),
  fam({ cat: 'architecture/envelope', title: 'Generic timber pergola', desc: (v) => `Pergola of ${v.nx * 2} posts on base plates with knee braces, two beams, rafters about ${v.rs} mm apart${v.slats ? ' and a slatted top' : ''}.`,
    vs: [
      ['open, 10 x 10 ft', 120, 120, 100, 0, { nx: 2, rs: 450 }], ['open, 12 x 12 ft', 144, 144, 102, 0, { nx: 2, rs: 450 }], ['open, 12 x 16 ft, 6 posts', 192, 144, 102, 0, { nx: 3, rs: 400 }],
      ['slatted, 10 x 10 ft', 120, 120, 100, 0, { nx: 2, rs: 450, slats: true }], ['slatted, 12 x 20 ft, 6 posts', 240, 144, 108, 0, { nx: 3, rs: 450, slats: true }], ['open, 16 x 24 ft, 8 posts', 288, 192, 108, 0, { nx: 4, rs: 500 }],
      ['slatted, 14 x 28 ft, 8 posts', 336, 168, 108, 0, { nx: 4, rs: 450, slats: true }], ['open, 8 x 8 ft', 96, 96, 96, 0, { nx: 2, rs: 400 }]],
    build: pergola }),
  fam({ cat: 'architecture/envelope', title: 'Generic arched window opening', desc: (v) => `${v.kind === 'seg' ? 'Segmental' : 'Semicircular'} arch of alternating voussoirs on stone jambs and a sill, with a frame, glass and ${v.cols} x ${v.rows} glazing bars.`,
    vs: [
      ['semicircular, 24 in clear', 36, 10, 60, 0, { kind: 'round', cols: 2, rows: 3 }], ['semicircular, 30 in clear', 42, 10, 72, 0, { kind: 'round', cols: 2, rows: 4 }], ['semicircular, 36 in clear', 48, 10, 84, 0, { kind: 'round', cols: 3, rows: 4 }],
      ['semicircular, 48 in clear', 60, 12, 96, 0, { kind: 'round', cols: 4, rows: 4 }], ['segmental, 30 in clear', 42, 10, 60, 0, { kind: 'seg', cols: 2, rows: 3 }], ['segmental, 36 in clear', 48, 10, 66, 0, { kind: 'seg', cols: 3, rows: 3 }],
      ['segmental, 48 in clear', 60, 12, 72, 0, { kind: 'seg', cols: 4, rows: 3 }], ['segmental, 60 in clear', 72, 12, 78, 0, { kind: 'seg', cols: 4, rows: 2 }]],
    build: archWindow }),
  fam({ cat: 'architecture/envelope', title: 'Generic roof eave section', desc: (v) => `Eave of a ${v.pitch} degree roof: a wall with a plate, rafters with tails every ${v.rs} mm, deck and tile layer, a fascia and soffit, a gutter on brackets and a downpipe.`,
    vs: (() => { const rr = (label, w, ov, p, rs) => { const tn = m.tan(p * RAD); return [label, w, mmI(ov * IN + 330) , mmI(ov * IN * tn + 220 * tn + 880), 0, { ovh: ov, pitch: p, rs }]; };
      return [rr('12 in overhang, 20 degrees, 48 in run', 48, 12, 20, 400), rr('12 in overhang, 30 degrees, 48 in run', 48, 12, 30, 400), rr('18 in overhang, 30 degrees, 72 in run', 72, 18, 30, 450), rr('18 in overhang, 40 degrees, 72 in run', 72, 18, 40, 450),
        rr('24 in overhang, 30 degrees, 96 in run', 96, 24, 30, 600), rr('24 in overhang, 45 degrees, 96 in run', 96, 24, 45, 600), rr('6 in overhang, 25 degrees, 48 in run', 48, 6, 25, 400), rr('30 in overhang, 22 degrees, 96 in run', 96, 30, 22, 600)]; })(),
    build: eave }),
];
const CIRC = [
  fam({ cat: 'architecture/circulation', title: 'Generic ship ladder stair', desc: (v) => `Steep stair of ${v.n} narrow treads between two stringers, pipe handrails on posts and a small top platform with a guard.`,
    vs: [ladderRow('48 in rise, 60 degrees, 24 in wide', 48, 60, 24), ladderRow('72 in rise, 60 degrees, 24 in wide', 72, 60, 24), ladderRow('96 in rise, 58 degrees, 24 in wide', 96, 58, 24), ladderRow('96 in rise, 65 degrees, 20 in wide', 96, 65, 20),
      ladderRow('120 in rise, 62 degrees, 24 in wide', 120, 62, 24), ladderRow('120 in rise, 55 degrees, 30 in wide', 120, 55, 30), ladderRow('144 in rise, 60 degrees, 30 in wide', 144, 60, 30), ladderRow('60 in rise, 68 degrees, 20 in wide', 60, 68, 20)].map((r) => { r[5].tread = 40; r[5].sl = 180; return r; }),
    build: ladderStair }),
  fam({ cat: 'architecture/circulation', title: 'Generic industrial steel stair', desc: (v) => `Stair of ${v.n} open treads on channel stringers with foot plates, pipe handrails with a mid rail on posts, and a top landing with toe plates.`,
    vs: [ladderRow('72 in rise, 36 in wide', 72, 38, 36, { mid: true }), ladderRow('96 in rise, 36 in wide', 96, 38, 36, { mid: true }), ladderRow('96 in rise, 42 in wide', 96, 36, 42, { mid: true }), ladderRow('120 in rise, 36 in wide', 120, 38, 36, { mid: true }),
      ladderRow('120 in rise, 44 in wide', 120, 36, 44, { mid: true }), ladderRow('144 in rise, 36 in wide', 144, 40, 36, { mid: true }), ladderRow('60 in rise, 30 in wide', 60, 40, 30, { mid: true }), ladderRow('168 in rise, 42 in wide', 168, 38, 42, { mid: true })].map((r) => { r[5].tread = 45; r[5].sl = 230; return r; }),
    build: ladderStair }),
  fam({ cat: 'architecture/circulation', title: 'Generic amphitheatre seating steps', desc: (v) => `${v.n} wide seating tiers with nosings, side walls stepping up with copings, a back wall with a guard rail${v.aisle ? ' and a central aisle with two handrails' : ''}.`,
    vs: (() => { const rr = (label, ft, n, rIn, gIn, aisle) => [label, ft * 12, mmI(n * gIn * IN + 300), mmI(n * rIn * IN + 1130), 0, { n, r: rIn * IN, g: gIn * IN, aisle }];
      return [rr('4 tiers, 20 ft wide', 20, 4, 16, 30, false), rr('5 tiers, 30 ft wide', 30, 5, 16, 30, false), rr('6 tiers, 30 ft wide, aisle', 30, 6, 16, 30, true), rr('6 tiers, 40 ft wide', 40, 6, 15, 28, false),
        rr('8 tiers, 40 ft wide, aisle', 40, 8, 16, 30, true), rr('8 tiers, 60 ft wide, aisle', 60, 8, 15, 28, true), rr('10 tiers, 50 ft wide, aisle', 50, 10, 16, 30, true), rr('12 tiers, 60 ft wide, aisle', 60, 12, 14, 26, true)]; })(),
    build: amphi }),
  fam({ cat: 'architecture/circulation', title: 'Generic glazed stair core', desc: (v) => `Glazed tower with four corner posts, glass walls with mullions and floor transoms, an entrance door with a swing, a roof slab and ${v.s} storeys of two-flight stairs with mid landings and rails.`,
    vs: (() => { const rr = (label, s, wdI, gm) => [label, mmI(260 + 2 * wdI * IN + 150), mmI(260 + 2200 + 9 * gm), mmI(150 + s * 2970 + 2800), 0, { s, wd: wdI * IN, g: gm }];
      return [rr('2 storeys, 39 in flights', 2, 39, 270), rr('2 storeys, 48 in flights', 2, 48, 280), rr('3 storeys, 39 in flights', 3, 39, 270), rr('3 storeys, 48 in flights', 3, 48, 280), rr('3 storeys, 55 in flights', 3, 55, 270),
        rr('4 storeys, 39 in flights', 4, 39, 260), rr('4 storeys, 48 in flights', 4, 48, 280), rr('1 storey, 42 in flights', 1, 42, 270)]; })(),
    build: glazedCore }),
  fam({ cat: 'architecture/circulation', title: 'Generic entrance ramp with landing', desc: (v) => `Solid ramp at 1:${v.ratio} rising ${v.rise} in to a level landing, ${v.guard === 'wall' ? 'guard walls with coped tops and a handrail on each side' : 'upstand kerbs, posts with a top rail and a mid rail on both sides'} and a landing guard.`,
    vs: (() => { const rr = (label, rise, ratio, plat, wI, guard) => [label, wI, rise * ratio + plat, rise + 41, 0, { rise, ratio, plat, guard }];
      return [rr('6 in rise, 1:12, rails, 48 in wide', 6, 12, 60, 48, 'rail'), rr('12 in rise, 1:12, rails, 48 in wide', 12, 12, 60, 48, 'rail'), rr('18 in rise, 1:12, rails, 48 in wide', 18, 12, 60, 48, 'rail'), rr('24 in rise, 1:15, rails, 60 in wide', 24, 15, 72, 60, 'rail'),
        rr('12 in rise, 1:12, guard walls, 60 in wide', 12, 12, 72, 60, 'wall'), rr('24 in rise, 1:12, guard walls, 60 in wide', 24, 12, 72, 60, 'wall'), rr('30 in rise, 1:12, rails, 60 in wide', 30, 12, 72, 60, 'rail'), rr('36 in rise, 1:12, guard walls, 72 in wide', 36, 12, 84, 72, 'wall')]; })(),
    build: rampLanding }),
  fam({ cat: 'architecture/circulation', title: 'Generic passenger lift car', desc: (v) => `Lift car with a floor and canopy, side and ${v.glass ? 'glazed' : 'mirrored'} back walls, three handrails on brackets, a ceiling light panel, ${v.door === 'c' ? 'centre-opening' : 'side-opening'} doors in a frame with a sill, an indicator and a button panel.`,
    vs: [
      ['centre doors, 43 x 55 in', 49, 62, 100, 0, { door: 'c', doorW: 34, doorH: 83 }], ['centre doors, 55 x 55 in', 61, 62, 100, 0, { door: 'c', doorW: 42, doorH: 83 }], ['centre doors, 63 x 51 in', 69, 58, 100, 0, { door: 'c', doorW: 42, doorH: 83 }],
      ['centre doors, 78 x 55 in', 84, 62, 108, 0, { door: 'c', doorW: 47, doorH: 87 }], ['side doors, 43 x 55 in', 49, 62, 100, 0, { door: 's', doorW: 34, doorH: 83 }], ['side doors, 55 x 66 in', 61, 73, 100, 0, { door: 's', doorW: 39, doorH: 83 }],
      ['panoramic back, 55 x 55 in', 61, 62, 104, 0, { door: 'c', doorW: 42, doorH: 83, glass: true }], ['panoramic back, 63 x 51 in', 69, 58, 104, 0, { door: 'c', doorW: 42, doorH: 83, glass: true }]],
    build: liftCar }),
];

// ================================================================================== DETAILS
function pointedArch(a, v) {
  const { X0, X1, YF, YB, Z0, Z1 } = a, cx = a.cx, wi = v.wi, R = v.Rf * wi, ring = v.ring, pw = 250, plh = 150, zs = Z0 + plh + v.jamb, dx = R - wi / 2, k = 7;
  const te = m.acos(-dx / R), xl = cx + dx, xr = cx - dx;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + plh); a.box(X0 + 30, YF + 30, Z0 + plh, X0 + pw, YB - 30, zs - 140); a.box(X1 - pw, YF + 30, Z0 + plh, X1 - 30, YB - 30, zs - 140);
  a.box(X0 + 15, YF + 15, zs - 140, X0 + pw, YB - 15, zs); a.box(X1 - pw, YF + 15, zs - 140, X1 - 15, YB - 15, zs);
  arcBand(a, xl, zs, R, R + ring, PI, te, k, YF, YB, 30);
  arcBand(a, xr, zs, R, R + ring, 0, PI - te, k, YF, YB, 30);
  const Pi = [cx, zs + R * m.sin(te)], OL = [xl + (R + ring) * m.cos(te), zs + (R + ring) * m.sin(te)], OR = [2 * cx - OL[0], OL[1]], Po = [cx, zs + m.sqrt((R + ring) ** 2 - dx * dx)];
  prismY(a, [Pi, OL, Po, OR], YF, YB);
  a.rect(X0 + pw, YF + 30, X1 - pw, YB - 30, 'EQUIP-DETAIL'); a.rect(X0 + 30, YF + 30, X0 + pw, YB - 30, 'EQUIP-DETAIL'); a.rect(X1 - pw, YF + 30, X1 - 30, YB - 30, 'EQUIP-DETAIL');
  a.log('Added a plinth, two piers with impost blocks and a pointed arch of ' + (k * 2) + ' voussoirs with alternating projection and a keystone wedge at the crown (plan and 3D).');
}
function balusterRun(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W } = a, cy = a.cy, n = v.n, pw = 150, pitch = (W - 2 * pw) / n, bh = Z1 - Z0 - 110 - 130, r = v.bw / 2;
  const PROF = { vase: [[0, 0.6], [0.06, 0.8], [0.12, 0.5], [0.3, 0.42], [0.48, 0.95], [0.58, 1], [0.68, 0.7], [0.82, 0.42], [0.92, 0.55], [1, 0.6]], urn: [[0, 0.7], [0.08, 0.7], [0.12, 0.45], [0.35, 0.8], [0.5, 1], [0.65, 0.8], [0.88, 0.45], [0.92, 0.7], [1, 0.7]], turned: [[0, 0.65], [0.1, 0.65], [0.14, 0.4], [0.3, 0.4], [0.34, 0.8], [0.42, 0.8], [0.46, 0.4], [0.66, 0.4], [0.7, 0.8], [0.78, 0.8], [0.82, 0.4], [0.9, 0.4], [0.93, 0.65], [1, 0.65]] };
  a.outline();
  a.box(X0, cy - 80, Z0, X1, cy + 80, Z0 + 110); a.box(X0, cy - 95, Z0 + 110, X1, cy + 95, Z0 + 130);
  a.box(X0, cy - 80, Z1 - 130, X1, cy + 80, Z1 - 70); a.box(X0, cy - 100, Z1 - 70, X1, cy + 100, Z1);
  for (const x of [X0, X1 - pw]) { a.box(x, YF, Z0, x + pw, YB, Z1 - 130); a.box(x - 0, YF, Z1 - 130, x + pw, YB, Z1 - 100); a.box(x + 20, YF + 20, Z1 - 100, x + pw - 20, YB - 20, Z1 - 20); a.rect(x, YF, x + pw, YB, 'EQUIP'); }
  for (let i = 0; i < n; i++) {
    const x = X0 + pw + pitch * (i + 0.5), z0 = Z0 + 130;
    if (v.prof === 'sq') { a.box(x - r * 0.8, cy - r * 0.8, z0, x + r * 0.8, cy + r * 0.8, z0 + bh); a.box(x - r * 1.0, cy - r * 1.0, z0 + bh * 0.46, x + r * 1.0, cy + r * 1.0, z0 + bh * 0.54); }
    else a.tube(PROF[v.prof].map(([f]) => [x, cy, z0 + f * bh]), PROF[v.prof].map(([, q]) => q * r), 12);
    a.circ(x, cy, r, 'EQUIP-DETAIL');
  }
  a.log('Added a base rail, a coped top rail, two square newel posts with caps and ' + n + (v.prof === 'sq' ? ' square balusters with a collar' : ' turned ' + v.prof + ' balusters') + ' (plan and 3D).');
}
function pediment(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a, cx = a.cx, ar = 100, fr = 140, co = 160, ent = ar + fr + co, zt = Z0 + ent, rc = 150, rise = v.seg ? W * 0.14 : (W / 2) * m.tan(v.pitch * RAD);
  a.outline();
  a.box(X0 + 40, YF + D * 0.3, Z0, X1 - 40, YB, Z0 + ar); a.box(X0 + 40, YF + D * 0.3 - 20, Z0 + ar - 20, X1 - 40, YF + D * 0.3, Z0 + ar + 15);
  a.box(X0 + 40, YF + D * 0.38, Z0 + ar, X1 - 40, YB, Z0 + ar + fr);
  const nd = m.floor((W - 200) / 90); for (let i = 0; i < nd; i++) { const x = X0 + 100 + ((W - 200 - 55) * i) / (nd - 1); a.box(x, YF + D * 0.12, Z0 + ar + fr, x + 55, YF + D * 0.3, Z0 + ar + fr + 60); }
  a.box(X0, YF, Z0 + ar + fr + 60, X1, YB, zt - 40); a.box(X0 - 0, YF, zt - 40, X1, YB, zt); a.box(X0 + 20, YF + 10, Z0 + ar + fr, X1 - 20, YF + D * 0.12, Z0 + ar + fr + 60);
  const zA = zt + rise;
  if (v.seg) {
    const ch = W - 2 * rc * 0.4, Rr = (ch * ch / 4 + rise * rise) / (2 * rise), th = m.asin(ch / 2 / Rr), k = 12, zc = zt + rise - Rr;
    const pts = arcPts(cx, zc, Rr, PI / 2 + th, PI / 2 - th, k);
    prismY(a, [[cx - ch / 2, zt], ...pts, [cx + ch / 2, zt]].filter((p, i, arr) => i === 0 || p[0] !== arr[i - 1][0] || p[1] !== arr[i - 1][1]), YF + D * 0.5, YB);
    arcBand(a, cx, zc, Rr, Rr + rc, PI / 2 + th, PI / 2 - th, k, YF, YB, 0);
    a.box(X0, YF, zt, X0 + rc * 0.8, YB, zt + rc * 0.5); a.box(X1 - rc * 0.8, YF, zt, X1, YB, zt + rc * 0.5);
  } else {
    prismY(a, [[X0, zt], [X1, zt], [cx, zA]], YF + D * 0.5, YB);
    prismY(a, [[X0, zt], [cx, zA], [cx, zA + rc], [X0, zt + rc]], YF, YB); prismY(a, [[X1, zt], [cx, zA], [cx, zA + rc], [X1, zt + rc]], YF, YB);
    prismY(a, [[X0 + 20, zt], [cx, zA - 20], [cx, zA], [X0 + 20, zt + 20]], YF - 0, YF + 25 > YB ? YB : YF + 25);
  }
  a.line(X0, YF + D * 0.3, X1, YF + D * 0.3, 'EQUIP-DETAIL'); a.line(X0, YF + D * 0.12, X1, YF + D * 0.12, 'EQUIP-DETAIL');
  a.log('Added the architrave, frieze, dentil course and projecting cornice, and a ' + (v.seg ? 'segmental' : v.pitch + ' degree triangular') + ' pediment with a recessed tympanum and raking cornice (plan and 3D).');
}
function buttress(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a, cx = a.cx, tw = v.tw, s = v.s, P = D - tw - 20, ytw = YB - tw, ztop = Z0 + (Z1 - Z0) * 0.8, wh = 120;
  const sh = (ztop - Z0 - s * wh) / s;
  a.outline();
  a.box(X0, ytw - 40, Z0, X1, YB, Z0 + 350); a.box(X0, ytw, Z0 + 350, X1, YB, Z1 - 140); a.box(X0 - 0, ytw - 25, Z1 - 140, X1, YB, Z1 - 100); a.box(X0, ytw - 30, Z1 - 100, X1, YB, Z1);
  let z = Z0 + 350 - 350;
  for (let j = 0; j < s; j++) {
    const p = P * (1 - j * (0.62 / s)), bw = v.bw * (1 - 0.1 * j), yf = ytw - p, z0 = Z0 + j * (sh + wh);
    a.box(cx - bw / 2, yf, z0, cx + bw / 2, ytw, z0 + sh);
    const pn = P * (1 - (j + 1) * (0.62 / s));
    prismX(a, [[yf, z0 + sh], [ytw - pn, z0 + sh + wh], [ytw, z0 + sh + wh], [ytw, z0 + sh]], cx - bw / 2, cx + bw / 2);
    a.line(cx - bw / 2, yf, cx + bw / 2, yf, 'EQUIP-DETAIL'); a.rect(cx - bw / 2, yf, cx + bw / 2, ytw, 'EQUIP');
  }
  const jn = s - 1, bwt = v.bw * (1 - 0.1 * jn);
  a.box(cx - bwt / 2 - 20, ytw - P * (1 - s * (0.62 / s)) - 10 - 0, Z0 + s * (sh + wh) - 1, cx + bwt / 2 + 20, ytw, Z0 + s * (sh + wh) + 40);
  a.line(X0, ytw, X1, ytw, 'EQUIP-DETAIL');
  a.log('Added the plinth, a wall with a string course and coped top, and a buttress of ' + s + ' set-offs with sloped weatherings between them (plan and 3D).');
}
function truss(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a, cx = a.cx, tn = m.tan(v.pitch * RAD), e = 150, xl = X0 + e + 100, xr = X1 - e - 100, S = xr - xl, zt = Z0 + 120 + e * tn, zr = zt + (S / 2) * tn, th = v.th, y0 = YF, y1 = YB;
  a.outline();
  const raf = (x, zz) => zt + (m.abs(x - cx) < 1e-6 ? S / 2 : (x < cx ? x - xl : xr - x)) * tn;
  mem(a, [X0 + 40, zt - (xl - X0 - 40) * tn], [cx, zr], th, y0, y1); mem(a, [X1 - 40, zt - (xl - X0 - 40) * tn], [cx, zr], th, y0, y1);
  for (const x of [xl - 150, xr - 150]) a.box(x, y0 - 0, Z0, x + 300, y1, Z0 + 60);
  const tie = (x0, x1) => a.box(x0, y0 + D * 0.1, zt - th * 0.9, x1, y1 - D * 0.1, zt);
  if (v.type === 'scissor') {
    const zk = zt + S * 0.28 * tn;
    mem(a, [xl, zt], [cx + S * 0.18, zk + (cx + S * 0.18 - xl) * 0 + S * 0.1 * tn], th * 0.8, y0, y1); mem(a, [xr, zt], [cx - S * 0.18, zk + S * 0.1 * tn], th * 0.8, y0 + 8, y1 - 8);
    const hz = zk + S * 0.1 * tn; a.box(cx - S * 0.18, y0 + D * 0.2, hz - 40, cx + S * 0.18, y1 - D * 0.2, hz + 40);
  } else {
    tie(xl - 100, xr + 100);
    if (v.type === 'king') {
      a.box(cx - th * 0.45, y0 + D * 0.1, zt, cx + th * 0.45, y1 - D * 0.1, zr - th * 0.5);
      for (const sx of [-1, 1]) mem(a, [cx + sx * th * 0.2, zt + th * 0.6], [cx + sx * S * 0.27, zt + S * 0.27 * tn - th * 0.35], th * 0.7, y0 + D * 0.1, y1 - D * 0.1);
    } else if (v.type === 'queen') {
      const q = S * 0.2, zq = zt + (S / 2 - q) * tn;
      for (const sx of [-1, 1]) a.box(cx + sx * q - th * 0.4, y0 + D * 0.1, zt, cx + sx * q + th * 0.4, y1 - D * 0.1, zq + th * 0.2);
      a.box(cx - q, y0 + D * 0.1, zq - th * 0.5, cx + q, y1 - D * 0.1, zq + th * 0.4);
      for (const sx of [-1, 1]) mem(a, [cx + sx * q, zq - th * 0.4], [cx + sx * (S / 2 - 0.1 * S), zt + 0.1 * S * tn + th * 0.5], th * 0.7, y0 + D * 0.1, y1 - D * 0.1);
    } else {
      const t3 = S / 3, zp = (f) => zt + (f * S) * tn; // fink: W web
      mem(a, [cx - S / 6 - S * 0.0, zt + th * 0.5], [cx - S / 4, zt + (S / 4) * tn - th * 0.3], th * 0.6, y0 + D * 0.1, y1 - D * 0.1);
      mem(a, [xl + t3, zt], [xl + S / 4 + 0, zp(0.25) - th * 0.5], th * 0.6, y0 + D * 0.1, y1 - D * 0.1); mem(a, [xr - t3, zt], [xr - S / 4, zp(0.25) - th * 0.5], th * 0.6, y0 + D * 0.1, y1 - D * 0.1);
      mem(a, [xl + t3, zt], [cx, zr - th * 0.6], th * 0.6, y0 + D * 0.1, y1 - D * 0.1); mem(a, [xr - t3, zt], [cx, zr - th * 0.6], th * 0.6, y0 + D * 0.1, y1 - D * 0.1);
    }
  }
  for (const [x, z] of [[xl, zt], [xr, zt], [cx, zr - th * 0.3]]) a.box(x - 120, YF, z - 120, x + 120, YF + 8, z + 120);
  a.line(X0, YF + D / 2, X1, YF + D / 2, 'EQUIP-DETAIL'); a.rect(xl - 150, YF, xl + 150, YB, 'EQUIP-DETAIL'); a.rect(xr - 150, YF, xr + 150, YB, 'EQUIP-DETAIL');
  a.log('Added the two rafters over wall plate bearings, ' + (v.type === 'scissor' ? 'two crossing inclined ties and a collar' : 'a tie beam and the ' + v.type + ' web members') + ' and gusset plates at the joints (plan and 3D).');
}
function crowGable(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W } = a, cx = a.cx, n = v.n, sr = v.sr * IN, eh = v.eh * IN, sw = (W - v.apex * IN) / 2 / n, ze = Z0 + eh, ww = v.ww * IN;
  a.outline();
  a.box(X0, YF + 170, Z0, X1, YB, Z0 + 300); a.box(X0, YF, Z0 + 300, X1, YF + 190, Z0 + 340);
  a.box(X0, YF + 170, Z0 + 300, X1, YB, ze); a.box(X0, YF + 60, ze - 80, X1, YF + 190, ze);
  for (let i = 0; i <= n; i++) {
    const z0 = ze + i * sr, x0 = X0 + i * sw, x1 = X1 - i * sw;
    if (i < n) { a.box(x0, YF + 170, z0, x1, YB, z0 + sr); a.box(x0 - (i ? 0 : 0), YF + 150, z0 + sr - 50, x0 + sw + 20, YB + 0, z0 + sr + 0); a.box(x1 - sw - 20, YF + 150, z0 + sr - 50, x1, YB, z0 + sr); }
    else { a.box(x0, YF + 170, z0 - 0, x1, YB, z0 + 60); a.box(x0 - 15, YF + 150, z0 + 60, x1 + 15, YB, z0 + 100); }
  }
  const zw0 = Z0 + 900, zw1 = ze - 450, nw = v.wins;
  for (let i = 0; i < nw; i++) {
    const xc = X0 + (W * (i + 0.5)) / nw, x0 = xc - ww / 2, x1 = xc + ww / 2;
    a.box(x0 - 60, YF, zw0 - 70, x1 + 60, YF + 200, zw0); a.frame(x0, zw0, x1, zw1, YF + 60, YF + 150, 70); a.box(x0 + 70, YF + 90, zw0 + 70, x1 - 70, YF + 104, zw1 - 70);
    a.box(xc - 15, YF + 70, zw0 + 70, xc + 15, YF + 130, zw1 - 70); a.box(x0 + 70, YF + 70, (zw0 + zw1) / 2 - 15, x1 - 70, YF + 130, (zw0 + zw1) / 2 + 15); a.box(x0 - 50, YF + 40, zw1, x1 + 50, YF + 170, zw1 + 100);
    a.rect(x0, YF, x1, YF + 200, 'EQUIP-DETAIL');
  }
  const zc = ze + (n * sr) * 0.45, rr = 330, pts = arcPts(cx, zc, rr, 0, 2 * PI, 16).slice(0, 16);
  prismY(a, pts, YF + 100, YF + 115); arcBand(a, cx, zc, rr, rr + 90, 0, 2 * PI, 16, YF + 50, YF + 150, 0); a.box(cx - 15, YF + 100, zc - rr, cx + 15, YF + 130, zc + rr); a.box(cx - rr, YF + 100, zc - 15, cx + rr, YF + 130, zc + 15);
  a.line(X0, YF + 170, X1, YF + 170, 'EQUIP-DETAIL');
  a.log('Added the plinth, a wall with a string course, a stepped gable of ' + n + ' coped steps on each side, ' + nw + ' sash window' + (nw > 1 ? 's' : '') + ' with sills and a round attic window (plan and 3D).');
}
function paRow(label, wiIn, Rf, jambIn, ring = 170) {
  const wi = wiIn * IN, R = Rf * wi, ap = m.sqrt((R + ring) ** 2 - (R - wi / 2) ** 2);
  return [label, mmI(wi + 500), 12, mmI(150 + jambIn * IN + ap), 0, { wi, Rf, ring, jamb: jambIn * IN }];
}
const DET = [
  fam({ cat: 'architecture/details', title: 'Generic pointed stone arch', desc: (v) => `Stone arch on a plinth with two piers and impost blocks: a pointed arch of 14 voussoirs with alternating projection and a keystone wedge at the crown.`,
    vs: [paRow('drop arch, 36 in span', 36, 0.75, 48), paRow('drop arch, 60 in span', 60, 0.75, 60), paRow('equilateral, 36 in span', 36, 1, 48), paRow('equilateral, 48 in span', 48, 1, 54), paRow('equilateral, 72 in span', 72, 1, 66),
      paRow('lancet, 30 in span', 30, 1.4, 48), paRow('lancet, 48 in span', 48, 1.5, 60), paRow('lancet, 60 in span', 60, 1.6, 72, 200)],
    build: pointedArch }),
  fam({ cat: 'architecture/details', title: 'Generic turned baluster run', desc: (v) => `Baluster run with a base rail, a coped top rail, two square newel posts with caps and ${v.n} ${v.prof === 'sq' ? 'square balusters with a collar' : 'turned ' + v.prof + ' balusters'}.`,
    vs: (() => { const rr = (label, n, prof, hIn, bw = 80) => [label, mmI(300 + n * 140), 6.3, hIn, 0, { n, prof, bw }];
      return [rr('3 vase balusters, 30 in high', 3, 'vase', 30), rr('5 vase balusters, 36 in high', 5, 'vase', 36), rr('7 vase balusters, 42 in high', 7, 'vase', 42), rr('4 urn balusters, 30 in high', 4, 'urn', 30, 90), rr('6 urn balusters, 36 in high', 6, 'urn', 36, 90),
        rr('5 ring-turned balusters, 36 in high', 5, 'turned', 36, 70), rr('8 ring-turned balusters, 42 in high', 8, 'turned', 42, 70), rr('6 square balusters, 36 in high', 6, 'sq', 36, 55)]; })(),
    build: balusterRun }),
  fam({ cat: 'architecture/details', title: 'Generic door pediment', desc: (v) => `Entablature with an architrave, frieze, dentil course and projecting cornice, under a ${v.seg ? 'segmental' : v.pitch + ' degree triangular'} pediment with a recessed tympanum and raking cornice.`,
    vs: (() => { const rr = (label, w, pitch, seg) => { const rise = seg ? w * IN * 0.14 : (w * IN / 2) * m.tan(pitch * RAD); return [label, w, 10, mmI(400 + rise + 150), 0, { pitch, seg }]; };
      return [rr('triangular 15 degrees, 36 in', 36, 15), rr('triangular 22 degrees, 48 in', 48, 22), rr('triangular 30 degrees, 48 in', 48, 30), rr('triangular 22 degrees, 72 in', 72, 22), rr('triangular 30 degrees, 96 in', 96, 30),
        rr('segmental, 36 in', 36, 0, true), rr('segmental, 60 in', 60, 0, true), rr('segmental, 84 in', 84, 0, true)]; })(),
    build: pediment }),
  fam({ cat: 'architecture/details', title: 'Generic stepped buttress', desc: (v) => `Plinth and wall ${v.tw / IN} in thick with a string course and coped top, braced by a buttress of ${v.s} set-offs with sloped weatherings between them.`,
    vs: [
      ['2 set-offs, 12 ft wall', 100, 36, 144, 0, { tw: 450, s: 2, bw: 600 }], ['3 set-offs, 16 ft wall', 110, 44, 192, 0, { tw: 500, s: 3, bw: 700 }], ['3 set-offs, 20 ft wall', 120, 48, 240, 0, { tw: 550, s: 3, bw: 750 }],
      ['4 set-offs, 24 ft wall', 130, 56, 288, 0, { tw: 600, s: 4, bw: 800 }], ['4 set-offs, 30 ft wall', 150, 64, 360, 0, { tw: 650, s: 4, bw: 900 }], ['2 set-offs, 8 ft wall', 80, 28, 96, 0, { tw: 350, s: 2, bw: 500 }],
      ['3 set-offs, 14 ft wall, wide', 130, 40, 168, 0, { tw: 450, s: 3, bw: 1000 }], ['4 set-offs, 36 ft wall', 160, 72, 432, 0, { tw: 700, s: 4, bw: 950 }]],
    build: buttress }),
  fam({ cat: 'architecture/details', title: 'Generic timber roof truss', desc: (v) => `${v.type === 'scissor' ? 'Scissor' : v.type === 'king' ? 'King post' : v.type === 'queen' ? 'Queen post' : 'Fink'} truss: two rafters over wall plate bearings, ${v.type === 'scissor' ? 'two crossing inclined ties and a collar' : 'a tie beam and the web members'} and gusset plates at the joints.`,
    vs: (() => { const rr = (label, spanFt, pitch, type, th = 100) => { const tn = m.tan(pitch * RAD), S = spanFt * 12 * IN, W = S + 2 * (150 + 100); return [label, mmI(W), 6, mmI(120 + 150 * tn + (S / 2) * tn + 110), 0, { pitch, type, th }]; };
      return [rr('king post, 16 ft span, 30 degrees', 16, 30, 'king'), rr('king post, 24 ft span, 35 degrees', 24, 35, 'king', 120), rr('queen post, 30 ft span, 30 degrees', 30, 30, 'queen', 120), rr('queen post, 36 ft span, 35 degrees', 36, 35, 'queen', 130),
        rr('fink, 24 ft span, 22 degrees', 24, 22, 'fink', 90), rr('fink, 32 ft span, 25 degrees', 32, 25, 'fink', 100), rr('scissor, 20 ft span, 35 degrees', 20, 35, 'scissor', 100), rr('scissor, 28 ft span, 40 degrees', 28, 40, 'scissor', 110)]; })(),
    build: truss }),
  fam({ cat: 'architecture/details', title: 'Generic stepped gable end', desc: (v) => `Gable wall on a plinth with a string course and a stepped top of ${v.n} coped steps on each side, ${v.wins} sash window${v.wins > 1 ? 's' : ''} with sills and a round attic window.`,
    vs: [
      ['4 steps, 20 ft wide, 1 window', 240, 14, 240, 0, { n: 4, sr: 12, eh: 144, apex: 36, wins: 1, ww: 36 }], ['5 steps, 24 ft wide, 2 windows', 288, 14, 268, 0, { n: 5, sr: 12, eh: 156, apex: 40, wins: 2, ww: 36 }], ['6 steps, 28 ft wide, 2 windows', 336, 16, 312, 0, { n: 6, sr: 12, eh: 156, apex: 48, wins: 2, ww: 42 }],
      ['7 steps, 32 ft wide, 3 windows', 384, 16, 360, 0, { n: 7, sr: 12, eh: 168, apex: 48, wins: 3, ww: 42 }], ['5 steps, 18 ft wide, 1 window', 216, 14, 240, 0, { n: 5, sr: 12, eh: 144, apex: 30, wins: 1, ww: 34 }], ['8 steps, 36 ft wide, 3 windows', 432, 18, 396, 0, { n: 8, sr: 12, eh: 180, apex: 52, wins: 3, ww: 44 }],
      ['6 steps, 22 ft wide, 2 windows', 264, 14, 288, 0, { n: 6, sr: 11, eh: 144, apex: 36, wins: 2, ww: 36 }], ['4 steps, 26 ft wide, 2 windows, deep steps', 312, 16, 258, 0, { n: 4, sr: 14, eh: 168, apex: 70, wins: 2, ww: 40 }]],
    build: crowGable }),
];

// ================================================================================== MASSING
function dwelling(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a, f = v.f, sh = 2700, hw = Z0 + f * sh, tn = m.tan(30 * RAD), Wg = v.g === 0 ? 0 : v.g === 1 ? 3600 : 6200, Wm = W - Wg, ym0 = YF + 1600, ymid = (ym0 + YB) / 2, rise = ((YB - ym0) / 2) * tn;
  a.outline('EQUIP-DETAIL'); a.rect(X0, ym0, X0 + Wm, YB, 'EQUIP');
  a.box(X0, ym0, Z0, X0 + Wm, YB, Z0 + 200); a.box(X0, ym0, Z0 + 200, X0 + Wm, YB, hw);
  if (f === 2) a.box(X0 - 0, ym0 - 40, Z0 + sh - 120, X0 + Wm, ym0, Z0 + sh + 120);
  prismX(a, [[ym0, hw], [YB, hw], [ymid, hw + rise]], X0, X0 + Wm); a.box(X0, ym0 - 0, hw, X0 + Wm, ym0 + 40, hw + 40);
  const zg = hw + rise, cxg = X0 + Wm * 0.62, gw = 2600;
  if (v.cross) { prismY(a, [[cxg - gw / 2, hw], [cxg + gw / 2, hw], [cxg, hw + (gw / 2) * tn]], ym0 - 600, ymid); a.box(cxg - gw / 2, ym0 - 600, Z0 + 200, cxg + gw / 2, ym0, hw); }
  a.box(X0 + 300, ymid - 350, hw, X0 + 1100, ymid + 350, zg + 700);
  const nw = m.max(2, m.floor((Wm - 1800) / 2300));
  for (let s = 0; s < f; s++) for (let i = 0; i < nw; i++) {
    const xc = X0 + 1000 + ((Wm - 2800) * i) / m.max(1, nw - 1) + (nw === 1 ? 0 : 0), z0 = Z0 + 200 + s * sh + 900;
    if (s === 0 && m.abs(xc - (X0 + Wm * 0.35)) < 700) continue;
    a.box(xc - 500, ym0 - 60, z0 - 60, xc + 500, ym0 + 10, z0 + 1200); a.box(xc - 440, ym0 - 70, z0, xc + 440, ym0 - 40, z0 + 1140); a.box(xc - 20, ym0 - 80, z0, xc + 20, ym0 - 40, z0 + 1140);
  }
  const dx = X0 + Wm * 0.35; a.box(dx - 550, ym0 - 60, Z0 + 200, dx + 550, ym0 + 10, Z0 + 200 + 2300); a.box(dx - 450, ym0 - 70, Z0 + 200, dx + 450, ym0 - 40, Z0 + 2300); a.ycyl(ym0 - 110, ym0 - 70, dx + 330, Z0 + 1200, 25, 8);
  const pw2 = 1500; a.box(dx - pw2, YF + 300, Z0, dx + pw2, ym0 - 70, Z0 + 150);
  for (const x of [dx - pw2 + 100, dx + pw2 - 100]) a.box(x - 80, YF + 400, Z0 + 150, x + 80, YF + 560, Z0 + 2500);
  prismY(a, [[dx - pw2 - 200, Z0 + 2500], [dx + pw2 + 200, Z0 + 2500], [dx, Z0 + 2500 + (pw2 + 200) * tn]], YF + 300, ym0 - 40); a.rect(dx - pw2, YF + 300, dx + pw2, ym0, 'EQUIP-DETAIL');
  if (v.g) {
    const gx0 = X0 + Wm, gz = Z0 + 2700, gy0 = YF + 800, gd = (v.g === 1 ? 3600 : 6200), gt = m.tan(24 * RAD);
    a.box(gx0, gy0, Z0, X1, YB, Z0 + 200); a.box(gx0, gy0, Z0 + 200, X1, YB, gz); a.rect(gx0, gy0, X1, YB, 'EQUIP');
    prismY(a, [[gx0, gz], [X1, gz], [(gx0 + X1) / 2, gz + (gd / 2) * gt]], gy0, YB);
    const nd = v.g, dw = nd === 1 ? 2600 : 2500;
    for (let i = 0; i < nd; i++) {
      const xc = gx0 + (gd * (i + 0.5)) / nd, x0 = xc - dw / 2 + (nd === 2 ? 0 : 0) , x1 = xc + dw / 2;
      a.box(x0 - 90, gy0 - 30, Z0 + 200, x1 + 90, gy0 + 20, Z0 + 200 + 2250); a.box(x0, gy0 - 55, Z0 + 200, x1, gy0 - 25, Z0 + 200 + 2160);
      for (let r = 1; r < 5; r++) a.box(x0, gy0 - 62, Z0 + 200 + (2160 * r) / 5 - 10, x1, gy0 - 50, Z0 + 200 + (2160 * r) / 5 + 10);
      for (let c = 0; c < 4; c++) a.box(x0 + 150 + c * (dw - 300) / 4, gy0 - 62, Z0 + 200 + 1600, x0 + 150 + (c + 0.8) * (dw - 300) / 4, gy0 - 52, Z0 + 200 + 1900);
    }
  }
  a.log('Added the main block with a gable roof' + (v.cross ? ' and a front cross gable' : '') + ', a chimney, ' + nw * f + ' windows with sills, a front door with a gabled porch on posts' + (v.g ? ' and an attached garage with ' + (v.g === 2 ? 'two panelled sectional doors' : 'a panelled sectional door') : '') + ' (plan and 3D).');
}
function waterTower(a, v) {
  const { X0, X1, YF, YB, Z0, Z1 } = a, cx = a.cx, cy = a.cy, n = v.n, rb = a.W / 2 - 200, rt = v.rtop, hl = v.hl, zl1 = Z0 + hl, rtank = v.rtank, ht = v.ht;
  a.circ(cx, cy, rb, 'EQUIP-DETAIL'); a.circ(cx, cy, rtank, 'EQUIP');
  const legAt = (i, r, z) => [cx + r * m.cos((2 * PI * i) / n + PI / n), cy + r * m.sin((2 * PI * i) / n + PI / n), z];
  const lr = v.lr;
  for (let i = 0; i < n; i++) {
    a.tube([legAt(i, rb, Z0 + 150), legAt(i, rt, zl1)], [lr, lr], 8); const p = legAt(i, rb, Z0); a.box(p[0] - 250, p[1] - 250, Z0, p[0] + 250, p[1] + 250, Z0 + 150); a.circ(p[0], p[1], 250, 'EQUIP-DETAIL');
  }
  const bays = v.bays;
  for (let b = 1; b <= bays; b++) {
    const f = b / (bays + 1), z = Z0 + 150 + (hl - 150) * f, r = rb + (rt - rb) * f;
    const ringPts = Array.from({ length: n + 1 }, (_, i) => legAt(i % n, r, z)); a.tube(ringPts, ringPts.map(() => 55), 6);
  }
  for (let b = 0; b <= bays; b++) {
    const f0 = b / (bays + 1), f1 = (b + 1) / (bays + 1), z0 = Z0 + 150 + (hl - 150) * f0, z1 = Z0 + 150 + (hl - 150) * f1, r0 = rb + (rt - rb) * f0, r1 = rb + (rt - rb) * f1;
    for (let i = 0; i < n; i++) { a.tube([legAt(i, r0, z0), legAt((i + 1) % n, r1, z1)], [20, 20], 5); a.tube([legAt((i + 1) % n, r0, z0), legAt(i, r1, z1)], [20, 20], 5); }
  }
  a.ell(cx, cy, zl1 + 40, rtank, rtank, rtank * 0.42, 24, 8); a.cyl(cx, cy, zl1 + 40, zl1 + ht, rtank, 32); a.cone(cx, cy, zl1 + ht, zl1 + ht + rtank * 0.42, rtank, 0.2 * rtank, 32);
  a.cyl(cx, cy, zl1 + ht + rtank * 0.42, zl1 + ht + rtank * 0.42 + 350, 120, 10); a.ell(cx, cy, zl1 + ht + rtank * 0.42 + 400, 160, 160, 120, 10, 6);
  a.cyl(cx, cy, Z0 + 150, zl1, v.riser, 12);
  for (const z of [zl1 + ht * 0.2, zl1 + ht * 0.8]) a.cyl(cx, cy, z - 40, z, rtank + 60, 32);
  const rw = rtank + 350, rp = Array.from({ length: 25 }, (_, i) => [cx + rw * m.cos((2 * PI * i) / 24), cy + rw * m.sin((2 * PI * i) / 24), zl1 + 80 + 900]);
  a.cyl(cx, cy, zl1 + 20, zl1 + 80, rw + 100, 32); a.tube(rp, rp.map(() => 22), 6);
  for (let i = 0; i < 24; i += 2) a.tube([[rp[i][0], rp[i][1], zl1 + 80], rp[i]], [14, 14], 5);
  const la = [cx + (rtank + 250) * m.cos(PI * 1.5), cy + (rtank + 250) * m.sin(PI * 1.5)];
  a.tube([[la[0] - 190, la[1], Z0 + 400], [la[0] - 190, la[1], zl1 + 80 + 900]], [20, 20], 6); a.tube([[la[0] + 190, la[1], Z0 + 400], [la[0] + 190, la[1], zl1 + 80 + 900]], [20, 20], 6);
  for (let z = Z0 + 600; z < zl1; z += 400) a.xcyl(la[0] - 190, la[0] + 190, la[1], z, 14, 6);
  a.line(cx - rb, cy, cx + rb, cy, 'EQUIP-DETAIL'); a.line(cx, cy - rb, cx, cy + rb, 'EQUIP-DETAIL');
  a.log('Added ' + n + ' leaning legs on footings with ' + bays + ' ring girders and crossed tie rods, a central riser, a tank with a bowl floor, banded shell and conical roof with a vent, an outer walkway ring with a rail and a ladder (plan and 3D).');
}
function carPark(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a, f = v.f, fh = 3000, sl = 250, nb = v.bays, bw = W / nb, rampW = 6000;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + sl);
  for (let k = 0; k < f; k++) {
    const zs = Z0 + sl + k * fh;
    if (k > 0) { a.box(X0, YF, zs - sl, X1 - rampW, YB, zs); a.box(X1 - rampW, YF, zs - sl, X1, YF + 3500, zs); a.box(X1 - rampW, YB - 3500, zs - sl, X1, YB, zs); }
    if (k < f - 1) { const y0 = YF + 3500, y1 = YB - 3500; for (const [ya, yb] of [[y0, y1]]) prismY(a, [[X1 - rampW, zs], [X1, zs + fh], [X1, zs + fh - sl], [X1 - rampW, zs - sl]], ya, yb); }
    const zt = zs + 1100;
    a.box(X0, YF, zs, X1, YF + 160, zs + 1100); a.box(X0, YB - 160, zs, X1, YB, zs + 1100);
    for (const [y0, y1] of [[YF, YF + 160], [YB - 160, YB]]) for (let i = 0; i <= nb; i++) { const x = m.min(m.max(X0 + i * bw, X0 + 100), X1 - 100); a.box(x - 100, y0 - (y0 === YF ? 0 : -0), zs + 1100, x + 100, y1, zs + 1100 + 40); }
    for (const y of [YF + 80, YB - 80]) for (let r = 0; r < 2; r++) a.tube([[X0 + 100, y, zs + 1150 + r * 0], [X1 - 100, y, zs + 1150]], [10, 10], 4);
    if (k < f - 1) for (const y of [YF, YB]) for (let i = 0; i <= nb; i += 2) { const x = m.min(m.max(X0 + i * bw, X0 + 150), X1 - 150); a.box(x - 150, m.min(y, y + (y === YF ? 150 : -150)), zs, x + 150, m.max(y, y + (y === YF ? 150 : -150)), zs + fh - sl + 0.5); }
    for (let i = 0; i <= nb; i += 2) { const x = m.min(m.max(X0 + i * bw, X0 + 150), X1 - 150); a.box(x - 150, YF + 3500 - 150, zs, x + 150, YF + 3500 + 150, zs + fh - sl + (k === f - 1 ? -fh + 1100 : 0)); }
  }
  const zr = Z0 + sl + (f - 1) * fh;
  a.box(X0, YF + 3500, zr, X0 + 3200, YB - 3500, zr + 3500); a.box(X0 - 0, YF + 3500, zr + 3500 - 150, X0 + 3300, YB - 3500, zr + 3500);
  for (let k = 0; k < f; k++) for (let i = 1; i < nb - 3; i++) { const x = X0 + 3400 + (i - 1) * ((W - rampW - 3400) / (nb - 4)); a.line(x, YF + 3500, x, YB - 3500, 'EQUIP-DETAIL'); }
  a.rect(X1 - rampW, YF + 3500, X1, YB - 3500, 'EQUIP-DETAIL'); a.rect(X0, YF + 3500, X0 + 3200, YB - 3500, 'EQUIP-DETAIL'); a.line(X1 - rampW, a.cy, X1, a.cy, 'EQUIP-DETAIL');
  a.log('Added ' + f + ' parking levels on slabs with perimeter columns and parapets with a cable rail, a ramp bay at one end between the levels and a stair core rising above the roof deck (plan and 3D).');
}
function windmill(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W } = a, cx = a.cx, rb = v.rb, rt = v.rt, ht = v.ht, ct = YB - rb - 100, ys = ct - rt - 800, hubz = Z0 + ht + 700, L = v.L, n = v.n;
  a.circ(cx, ct, rb, 'EQUIP'); a.circ(cx, ct, rt, 'EQUIP-DETAIL'); a.line(cx - L, ys, cx + L, ys, 'EQUIP-DETAIL');
  a.cyl(cx, ct, Z0, Z0 + 350, rb + 120, 28);
  a.tube([[cx, ct, Z0 + 350], [cx, ct, Z0 + ht]], [rb, rt], 28);
  const rAt = (z) => rb + (rt - rb) * ((z - Z0 - 350) / (ht - 350));
  for (const f of [0.28, 0.58]) { const z = Z0 + ht * f; a.cyl(cx, ct, z - 90, z + 90, rAt(z) + 70, 28); }
  a.cyl(cx, ct, Z0 + ht, Z0 + ht + 160, rt + 160, 28);
  a.cone(cx, ct, Z0 + ht + 160, hubz + 450, rt + 130, rt * 0.3, 28); a.cone(cx, ct, hubz + 450, hubz + 800, rt * 0.3, 40, 12); a.ell(cx, ct, hubz + 800, rt * 0.3, rt * 0.3, 140, 10, 5);
  const dz0 = Z0 + 350; a.box(cx - 500, ct - rb - 60, dz0, cx + 500, ct - rb + 40, dz0 + 2100); a.frame(cx - 400, dz0, cx + 400, dz0 + 1950, ct - rb - 90, ct - rb - 20, 70);
  for (const [f, s] of [[0.42, 1], [0.7, 0.8]]) { const z = Z0 + ht * f, rr = rAt(z); a.box(cx - 280 * s, ct - rr - 50, z, cx + 280 * s, ct - rr + 30, z + 700 * s); a.box(cx - 300 * s, ct - rr - 70, z - 70, cx + 300 * s, ct - rr - 20, z); }
  a.ycyl(ys + 150, ct - rt * 0.5, cx, hubz, 140, 12); a.cyl(cx, ys + 100, hubz - 220, hubz + 220, 0.001 + 120, 8);
  const sw = L * 0.16;
  for (let i = 0; i < n; i++) {
    const th = (PI / 2) + (v.rot * RAD) + (2 * PI * i) / n, d = [m.cos(th), m.sin(th)], p = [-d[1], d[0]], P = (s, w) => [cx + d[0] * s + p[0] * w, hubz + d[1] * s + p[1] * w];
    mem(a, P(150, 0), P(L, 0), 150, ys - 50, ys + 50);
    const s0 = L * 0.22, s1 = L * 0.97, w0 = sw * 0.5, w1 = sw;
    mem(a, P(s0, w0), P(s1, w1), 70, ys - 20, ys + 20); mem(a, P(s0, w0 * 0.2), P(s1, w1 * 0.2), 60, ys - 20, ys + 20);
    mem(a, P(s0, w0 * 0.2), P(s0, w0), 60, ys - 20, ys + 20); mem(a, P(s1, w1 * 0.2), P(s1, w1), 60, ys - 20, ys + 20);
    const nr = m.max(6, m.floor((s1 - s0) / 500));
    for (let k = 1; k < nr; k++) { const f = k / nr, s = s0 + (s1 - s0) * f, ww = w0 + (w1 - w0) * f; mem(a, P(s, ww * 0.2), P(s, ww), 40, ys - 15, ys + 15); }
    mem(a, P(s0, w0 * 0.2), P(s1, w1 * 0.2), 60, ys - 20, ys + 20);
  }
  a.log('Added the base ring, a tapering tower with two bands, a door with a frame, two windows, a gallery-free cap with a dome and the axle carrying ' + n + ' latticed sails with stocks, side bars and slats (plan and 3D).');
}
function gatehouse(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a, cx = a.cx, cy = a.cy, rt = v.rt, ht = v.ht, pw = v.pw, hw = v.hw, ring = 350, zs = Z0 + v.spr;
  const tcx = [cx - pw / 2 - rt, cx + pw / 2 + rt], mw = 520, mh = 800;
  a.outline('EQUIP-DETAIL');
  for (const x of tcx) {
    a.tube([[x, cy, Z0], [x, cy, Z0 + 600]], [rt + 200, rt + 100], 24); a.cyl(x, cy, Z0 + 600, Z0 + ht, rt, 28); a.cyl(x, cy, Z0 + ht * 0.55, Z0 + ht * 0.55 + 140, rt + 80, 28);
    a.tube([[x, cy, Z0 + ht], [x, cy, Z0 + ht + 500]], [rt + 300, rt + 300], 28); a.tube([[x, cy, Z0 + ht - 400], [x, cy, Z0 + ht]], [rt, rt + 300], 28);
    const nm = m.round((2 * PI * (rt + 300)) / (mw * 2));
    for (let i = 0; i < nm; i++) { const t = (2 * PI * i) / nm; plate(a, x + (rt + 250) * m.cos(t), cy + (rt + 250) * m.sin(t), t + PI / 2, mw, 300, Z0 + ht + 500, Z0 + ht + 500 + mh); }
    a.box(x - 40, cy - rt - 0, Z0 + ht * 0.3, x + 40, cy - rt + 40, Z0 + ht * 0.3 + 900); a.box(x - 40, cy - rt - 0, Z0 + ht * 0.78, x + 40, cy - rt + 40, Z0 + ht * 0.78 + 900);
    a.circ(x, cy, rt, 'EQUIP'); a.circ(x, cy, rt - 220, 'EQUIP-DETAIL');
  }
  const bl = tcx[0] + rt * 0.5, br = tcx[1] - rt * 0.5, by0 = cy - rt * 0.7, by1 = cy + rt * 0.7, jw = rt * 0.9;
  a.box(bl, by0, Z0, cx - pw / 2, by1, zs); a.box(cx + pw / 2, by0, Z0, br, by1, zs);
  const hr = pw / 2, th = PI; arcBand(a, cx, zs, hr, hr + ring, PI, 0, 12, by0, by1, 25);
  const zat = zs + hr + ring;
  a.box(bl, by0, zs, cx - hr - ring, by1, zat); a.box(cx + hr + ring, by0, zs, br, by1, zat); a.box(bl, by0, zat, br, by1, Z0 + hw);
  a.box(bl - 0, by0 - 60, Z0 + hw - 120, br, by1 + 60, Z0 + hw); 
  const nmm = m.floor((br - bl) / (mw * 2));
  for (let i = 0; i < nmm; i++) { const x = bl + mw / 2 + i * (mw * 2); a.box(x, by0 - 60, Z0 + hw, x + mw, by1 + 60, Z0 + hw + mh * 0.9); }
  if (v.port) {
    const pz1 = zs + hr, pz0 = Z0 + v.port * 0 + 0; const top = zs + hr * 0.9;
    for (let x = cx - hr + 150; x < cx + hr - 100; x += 220) a.tube([[x, cy, Z0 + 200], [x, cy, m.min(top - m.abs(x - cx) * 0.0, zs + m.sqrt(m.max(0, (hr - 40) ** 2 - (x - cx) ** 2)))]], [14, 14], 5);
    for (let z = Z0 + 300; z < zs + hr * 0.8; z += 330) a.tube([[cx - m.sqrt(m.max(0, (hr - 40) ** 2 - m.max(0, z - zs) ** 2)), cy, z], [cx + m.sqrt(m.max(0, (hr - 40) ** 2 - m.max(0, z - zs) ** 2)), cy, z]], [11, 11], 5);
  }
  const wl = 3000, wz = Z0 + ht * 0.68;
  for (const [x0, x1] of [[X0, tcx[0] - rt * 0.6], [tcx[1] + rt * 0.6, X1]]) { a.box(x0, cy - 450, Z0, x1, cy + 450, wz); a.box(x0, cy - 530, wz - 100, x1, cy + 530, wz); a.box(x0, cy - 450, wz, x1, cy - 250, wz + 700); a.rect(x0, cy - 450, x1, cy + 450, 'EQUIP'); }
  a.line(cx - pw / 2, cy - rt * 0.7, cx - pw / 2, cy + rt * 0.7, 'EQUIP-DETAIL'); a.line(cx + pw / 2, cy - rt * 0.7, cx + pw / 2, cy + rt * 0.7, 'EQUIP-DETAIL'); a.rect(bl, by0, br, by1, 'EQUIP-DETAIL');
  a.log('Added two round towers on battered plinths with string courses, corbelled crowns and merlons, a gate block with a semicircular arch passage, crenellations' + (v.port ? ' and a raised portcullis grid' : '') + ', and curtain wall stubs with a parapet (plan and 3D).');
}
function lookout(a, v) {
  const { X0, X1, YF, YB, Z0, Z1, W } = a, cx = a.cx, cy = a.cy, Sb = W - 700, St = v.top, Ht = v.ht, np = v.np, lr = v.lr, zp = Z0 + 300 + Ht;
  const half = (f) => (Sb + (St - Sb) * f) / 2, zl = (j) => Z0 + 300 + (Ht * j) / np, P = (sx, sy, j) => [cx + sx * half(j / np), cy + sy * half(j / np), zl(j)];
  a.rect(cx - Sb / 2, cy - Sb / 2, cx + Sb / 2, cy + Sb / 2, 'EQUIP'); a.rect(cx - St / 2, cy - St / 2, cx + St / 2, cy + St / 2, 'EQUIP-DETAIL'); a.circ(cx, cy, St / 2 + 300, 'EQUIP');
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sy] of corners) { const p = P(sx, sy, 0); a.box(p[0] - 450, p[1] - 450, Z0, p[0] + 450, p[1] + 450, Z0 + 300); a.tube([[p[0], p[1], Z0 + 300], P(sx, sy, np)], [lr, lr * 0.8], 8); }
  for (let j = 0; j <= np; j++) for (let c = 0; c < 4; c++) { const [sx, sy] = corners[c], [tx, ty] = corners[(c + 1) % 4]; if (j > 0 && j < np || j === 0 || j === np) a.tube([P(sx, sy, j), P(tx, ty, j)], [lr * 0.5, lr * 0.5], 5); }
  for (let j = 0; j < np; j++) for (let c = 0; c < 4; c++) { const [sx, sy] = corners[c], [tx, ty] = corners[(c + 1) % 4]; a.tube([P(sx, sy, j), P(tx, ty, j + 1)], [lr * 0.35, lr * 0.35], 4); a.tube([P(tx, ty, j), P(sx, sy, j + 1)], [lr * 0.35, lr * 0.35], 4); }
  const pr0 = St / 2 + 450;
  a.box(cx - pr0, cy - pr0, zp, cx + pr0, cy + pr0, zp + 200);
  const rail = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([sx, sy]) => [cx + sx * pr0 * 0.96, cy + sy * pr0 * 0.96, zp + 200 + 1050]); a.tube(rail, rail.map(() => 25), 6);
  const mid = rail.map((p) => [p[0], p[1], zp + 200 + 520]); a.tube(mid, mid.map(() => 18), 6);
  for (const [sx, sy] of corners) a.tube([[cx + sx * pr0 * 0.96, cy + sy * pr0 * 0.96, zp + 200], [cx + sx * pr0 * 0.96, cy + sy * pr0 * 0.96, zp + 200 + 1050]], [20, 20], 6);
  const rc = St / 2 + 150;
  a.cyl(cx, cy, zp + 200, zp + 600, rc, 28); a.cyl(cx, cy, zp + 600, zp + 2300, rc - 100, 28); a.cyl(cx, cy, zp + 1000, zp + 2000, rc - 60, 28);
  for (let i = 0; i < 12; i++) { const t = (PI * 2 * i) / 12; a.cyl(cx + (rc - 60) * m.cos(t), cy + (rc - 60) * m.sin(t), zp + 1000, zp + 2000, 30, 6); }
  a.cyl(cx, cy, zp + 2300, zp + 2400, rc + 200, 28); a.cone(cx, cy, zp + 2400, zp + 3000, rc + 150, 60, 28); a.cyl(cx, cy, zp + 3000, zp + 3000 + 800, 18, 6);
  a.line(cx - Sb / 2, cy - Sb / 2, cx + Sb / 2, cy + Sb / 2, 'EQUIP-DETAIL'); a.line(cx + Sb / 2, cy - Sb / 2, cx - Sb / 2, cy + Sb / 2, 'EQUIP-DETAIL');
  a.log('Added four footings, four tapering legs with ' + np + ' braced panels (rings and crossed diagonals), a platform with a rail, a drum-shaped lookout room with a glazed band and a conical roof with a flag pole (plan and 3D).');
}
const MASS = [
  fam({ cat: 'architecture/massing', title: 'Generic suburban dwelling massing', desc: (v) => `${v.f}-storey dwelling with a gable roof${v.cross ? ' and a front cross gable' : ''}, a chimney, windows with sills, a front door with a gabled porch on posts${v.g ? ' and an attached garage with ' + (v.g === 2 ? 'two panelled sectional doors' : 'a panelled sectional door') : ''}.`,
    vs: [
      ['1 storey, 36 ft wide', 432, 480, 182, 0, { f: 1, g: 0, cross: false }], ['1 storey, 1-car garage, 48 ft wide', 576, 480, 182, 0, { f: 1, g: 1, cross: false }], ['1 storey, 2-car garage, 64 ft wide', 768, 504, 186, 0, { f: 1, g: 2, cross: true }],
      ['2 storeys, 32 ft wide', 384, 504, 266, 0, { f: 2, g: 0, cross: false }], ['2 storeys, 1-car garage, 44 ft wide', 528, 504, 266, 0, { f: 2, g: 1, cross: true }], ['2 storeys, 2-car garage, 60 ft wide', 720, 528, 272, 0, { f: 2, g: 2, cross: false }],
      ['2 storeys, 2-car garage, 66 ft wide, cross gable', 792, 540, 276, 0, { f: 2, g: 2, cross: true }], ['2 storeys, 40 ft wide, cross gable', 480, 504, 268, 0, { f: 2, g: 0, cross: true }]].map((r) => { const f = r[5].f, wm = r[1] * IN - (r[5].g === 0 ? 0 : r[5].g === 1 ? 3600 : 6200), tn = m.tan(30 * RAD), rise = ((r[2] * IN - 1600) / 2) * tn; r[3] = mmI(f * 2700 + rise + 700 + 200); return r; }),
    build: dwelling }),
  fam({ cat: 'architecture/massing', title: 'Generic elevated water tower', desc: (v) => `Tower of ${v.n} leaning legs on footings with ${v.bays} ring girders and crossed tie rods, a central riser, a tank with a bowl floor, banded shell and conical roof with a vent, an outer walkway ring with a rail and a ladder.`,
    vs: (() => { const rr = (label, n, rtankFt, htFt, hlFt, bays) => { const rtank = rtankFt * 12 * IN / 2 * 2 / 2; const R = rtankFt * 12 * IN / 2; const rtop = R * 0.82, rb = R * 1.35, W = 2 * (rb + 200), H = (hlFt * 12 * IN + htFt * 12 * IN + R * 0.42 + 350 + 700) ;
      return [label, mmI(W), mmI(W), mmI(H + 900), 0, { n, rtank: R, rtop, ht: htFt * 12 * IN, hl: hlFt * 12 * IN, lr: 110 + R / 80, riser: 280 + R / 40, bays }]; };
      return [rr('4 legs, 12 ft tank, 40 ft legs', 4, 12, 14, 40, 2), rr('4 legs, 16 ft tank, 50 ft legs', 4, 16, 18, 50, 3), rr('6 legs, 20 ft tank, 60 ft legs', 6, 20, 20, 60, 3), rr('6 legs, 24 ft tank, 70 ft legs', 6, 24, 22, 70, 4),
        rr('8 legs, 30 ft tank, 80 ft legs', 8, 30, 26, 80, 4), rr('8 legs, 36 ft tank, 100 ft legs', 8, 36, 30, 100, 5), rr('6 legs, 18 ft tank, 36 ft legs', 6, 18, 18, 36, 2), rr('4 legs, 10 ft tank, 30 ft legs', 4, 10, 12, 30, 2)]; })(),
    build: waterTower }),
  fam({ cat: 'architecture/massing', title: 'Generic multi-storey car park massing', desc: (v) => `${v.f} parking levels on slabs with perimeter columns and parapets with a cable rail, a ramp bay at one end between the levels and a stair core rising above the roof deck.`,
    vs: [
      ['3 levels, 8 bays, 75 x 55 ft', 3300, 660, 0, 0, { f: 3, bays: 8 }], ['3 levels, 10 bays, 90 x 55 ft', 4000, 660, 0, 0, { f: 3, bays: 10 }], ['4 levels, 10 bays, 90 x 55 ft', 4000, 660, 0, 0, { f: 4, bays: 10 }],
      ['4 levels, 12 bays, 110 x 60 ft', 4750, 720, 0, 0, { f: 4, bays: 12 }], ['5 levels, 12 bays, 110 x 60 ft', 4750, 720, 0, 0, { f: 5, bays: 12 }], ['6 levels, 14 bays, 130 x 60 ft', 5500, 720, 0, 0, { f: 6, bays: 14 }],
      ['2 levels, 8 bays, 75 x 55 ft', 3300, 660, 0, 0, { f: 2, bays: 8 }], ['7 levels, 16 bays, 150 x 62 ft', 6300, 744, 0, 0, { f: 7, bays: 16 }]].map((r) => { r[1] = mmI(r[5].bays * 2750) ; r[3] = mmI(250 + (r[5].f - 1) * 3000 + 3500); r[2] = 700; return r; }),
    build: carPark }),
  fam({ cat: 'architecture/massing', title: 'Generic tower windmill massing', desc: (v) => `Tapering tower on a base ring with two bands, a door with a frame, two windows, a cap with a dome and an axle carrying ${v.n} latticed sails with stocks, side bars and slats.`,
    vs: (() => { const rr = (label, htFt, rbFt, n, rot) => { const ht = htFt * 12 * IN, rb = rbFt * 12 * IN / 2, rt = rb * 0.62, hub = ht + 700, L = hub - 900; const D = rt + 900 + rb + 100 + 100; return [label, mmI(2 * L + 100), mmI(D), mmI(hub + L + 100 + 0), 0, { ht, rb, rt, L, n, rot }]; };
      return [rr('4 sails, 25 ft tower', 25, 16, 4, 20), rr('4 sails, 30 ft tower', 30, 18, 4, 45), rr('4 sails, 40 ft tower', 40, 22, 4, 10), rr('4 sails, 50 ft tower', 50, 26, 4, 35), rr('6 sails, 30 ft tower', 30, 18, 6, 10), rr('6 sails, 40 ft tower', 40, 22, 6, 25), rr('8 sails, 40 ft tower', 40, 22, 8, 15)]; })(),
    build: windmill }),
  fam({ cat: 'architecture/massing', title: 'Generic twin-tower gatehouse massing', desc: (v) => `Two round towers on battered plinths with string courses, corbelled crowns and merlons, a gate block with a semicircular arch passage, crenellations${v.port ? ' and a raised portcullis grid' : ''}, and curtain wall stubs with a parapet.`,
    vs: (() => { const rr = (label, rtFt, htFt, pwFt, port) => { const rt = rtFt * 12 * IN / 2, ht = htFt * 12 * IN, pw = pwFt * 12 * IN; const W = pw + 4 * rt + 2 * 3000 + 400; const spr = 2200, hw = ht * 0.8; const D = 2 * rt + 800;
        return [label, mmI(W), mmI(D), mmI(htFt * 12 * IN + 500 + 800 + 20), 0, { rt, ht, pw, port, spr, hw: m.max(hw, spr + pw / 2 + 350 + 700) }]; };
      return [rr('towers 16 ft across, 35 ft tall, 10 ft passage', 16, 35, 10, true), rr('towers 20 ft across, 40 ft tall, 12 ft passage', 20, 40, 12, true), rr('towers 24 ft across, 50 ft tall, 12 ft passage', 24, 50, 12, true), rr('towers 20 ft across, 45 ft tall, 14 ft passage, open', 20, 45, 14, false),
        rr('towers 18 ft across, 38 ft tall, 10 ft passage, open', 18, 38, 10, false), rr('towers 28 ft across, 60 ft tall, 16 ft passage', 28, 60, 16, true), rr('towers 14 ft across, 30 ft tall, 9 ft passage', 14, 30, 9, true), rr('towers 22 ft across, 48 ft tall, 14 ft passage', 22, 48, 14, true)]; })(),
    build: gatehouse }),
  fam({ cat: 'architecture/massing', title: 'Generic steel lookout tower massing', desc: (v) => `Four footings, four tapering legs with ${v.np} braced panels (rings and crossed diagonals), a platform with a rail, a drum-shaped lookout room with a glazed band and a conical roof with a flag pole.`,
    vs: (() => { const rr = (label, htFt, sbFt, stFt, np) => { const Ht = htFt * 12 * IN, Sb = sbFt * 12 * IN, St = stFt * 12 * IN; return [label, mmI(Sb + 700), mmI(Sb + 700), mmI(300 + Ht + 3800 + 200), 0, { ht: Ht, top: St, np, lr: 55 + Sb / 400 }]; };
      return [rr('60 ft, 20 ft base, 4 panels', 60, 20, 8, 4), rr('80 ft, 24 ft base, 5 panels', 80, 24, 9, 5), rr('100 ft, 28 ft base, 6 panels', 100, 28, 10, 6), rr('120 ft, 32 ft base, 7 panels', 120, 32, 10, 7), rr('150 ft, 38 ft base, 8 panels', 150, 38, 11, 8), rr('50 ft, 16 ft base, 3 panels', 50, 16, 7, 3), rr('90 ft, 22 ft base, 6 panels, slender', 90, 22, 8, 6), rr('180 ft, 44 ft base, 9 panels', 180, 44, 12, 9)]; })(),
    build: lookout }),
];
export default [...ENV, ...CIRC, ...DET, ...MASS];
