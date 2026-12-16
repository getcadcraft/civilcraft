/* SPDX-License-Identifier: Apache-2.0 */
// Round 8, agriculture: more families in the four categories, none repeated from rounds 6 and 7.
import { fam } from './r4-kit.mjs';

const IN = 25.4, m = Math, PI = m.PI;
/** extrude a convex polygon of [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** extrude a convex polygon of [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** a tilted slab in the X-Z plane from (xa,za) to (xb,zb), thickness t, between y0 and y1 */
function slabXZ(a, xa, za, xb, zb, t, y0, y1) { prismY(a, [[xa, za], [xb, zb], [xb, zb + t], [xa, za + t]], y0, y1); }
/** a tilted slab in the Y-Z plane from (ya,za) to (yb,zb), thickness t, between x0 and x1 */
function slabYZ(a, ya, za, yb, zb, t, x0, x1) { prismX(a, [[ya, za], [yb, zb], [yb, zb + t], [ya, za + t]], x0, x1); }
/** a crowned tyre with a rim and hub; axle along X at (x, y), radius r, width w; lugs = 0 for a smooth tyre */
function tyre(a, x, y, r, w, lugs = 12, zc = null, rim = 0.58) {
  const z = zc ?? a.Z0 + r, rb = lugs ? r * 0.95 : r;
  a.tube([[x - w / 2, y, z], [x - w * 0.36, y, z], [x + w * 0.36, y, z], [x + w / 2, y, z]], [rb * 0.9, rb, rb, rb * 0.9], 20);
  a.xcyl(x - w * 0.52, x + w * 0.52, y, z, r * rim, 12);
  a.xcyl(x - w * 0.6, x + w * 0.6, y, z, r * 0.2, 8);
  for (let k = 0; k < lugs; k++) for (const h of [0, 1]) {
    const th = ((k + h * 0.5) / lugs) * 2 * PI, c = m.cos(th), s = m.sin(th), tw = PI * rb / lugs * 0.32;
    const P = (rad, off) => [y + c * rad - s * off, z + s * rad + c * off];
    const xa = h ? x : x - w * 0.46, xb = h ? x + w * 0.46 : x;
    prismX(a, [P(rb * 0.98, -tw), P(r, -tw * 0.8), P(r, tw * 0.8), P(rb * 0.98, tw)], xa, xb);
  }
  a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL');
}
/** a post-and-rail line with N rails */
function rails(a, x0, y0, x1, y1, z0, z1, n = 3, t = 14, posts = 3) {
  for (let k = 0; k < n; k++) { const z = n === 1 ? z1 : z0 + (z1 - z0) * (0.35 + 0.65 * k / (n - 1)); a.tube([[x0, y0, z], [x1, y1, z]], [t, t], 6); }
  for (let i = 0; i < posts; i++) { const f = posts === 1 ? 0 : i / (posts - 1); a.tube([[x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0], [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z1]], [t * 1.2, t * 1.2], 6); }
  a.line(x0, y0, x1, y1, 'EQUIP-DETAIL');
}
/** a ladder in the Y-Z plane at x */
function ladder(a, x, y0, z0, y1, z1, w = 400, rungs = 6) {
  for (const s of [-1, 1]) a.tube([[x + s * w / 2, y0, z0], [x + s * w / 2, y1, z1]], [12, 12], 5);
  for (let i = 0; i <= rungs; i++) { const f = i / rungs; a.box(x - w / 2, y0 + (y1 - y0) * f - 10, z0 + (z1 - z0) * f - 8, x + w / 2, y0 + (y1 - y0) * f + 10, z0 + (z1 - z0) * f + 8); }
}
/** rotor of N radial arms, each with a pair of tines pointing down; centre (x,y), height z, radius r */
function spokes(a, x, y, z, r, n, tine = 60, t = 10, ph = 0) {
  for (let k = 0; k < n; k++) {
    const th = ph + (k / n) * 2 * PI, px = x + m.cos(th) * r, py = y + m.sin(th) * r;
    a.tube([[x, y, z], [px, py, z - 6]], [t * 1.3, t * 0.8], 5);
    a.tube([[px, py, z - 6], [px, py, z - tine]], [t * 0.7, t * 0.35], 4);
  }
}

// ============================================================================================ machinery
/** Mounted rotary hay tedder: a toolbar with a row of rotors, each a hub with radiating tine arms, a headstock, gauge wheels and a drive shaft. */
function tedder(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, n = v.n, R = W / ((n - 1) * 1.75 + 2.1), s = R * 1.75, by = YF + D * 0.58, bz = Z0 + H * 0.74, zh = Z0 + H * 0.36;
  a.box(X0 + 40, by - 34, bz - 34, X1 - 40, by + 34, bz + 34);
  a.tube([[X0 + W * 0.14, by, bz], [cx, YF + 40, bz - H * 0.06], [X1 - W * 0.14, by, bz]], [24, 30, 24], 8);
  a.box(cx - 50, YF, bz - H * 0.14, cx + 50, YF + 55, bz + H * 0.03);
  a.tube([[cx, by, bz + 34], [cx, by - D * 0.12, bz + H * 0.18], [cx, YF + 40, bz + H * 0.02]], [20, 20, 16], 6);
  a.tube([[cx, YF + 20, bz - H * 0.1], [cx, by - 40, bz - 4]], [18, 18], 6);
  for (let i = 0; i < n; i++) {
    const x = X0 + R + s * i + (W - ((n - 1) * s + 2 * R)) / 2, y = by + (i % 2 ? 1 : -1) * R * 0.3;
    a.cyl(x, y, zh, bz - 30, 20, 8); a.cyl(x, y, zh - 8, zh + 30, R * 0.14, 12);
    spokes(a, x, y, zh + 14, R * 0.94, 6, H * 0.2, 10, i * 0.5);
    a.circ(x, y, R, 'EQUIP-DETAIL'); a.circ(x, y, R * 0.14, 'EQUIP-DETAIL');
    if (i % 2 === 0 || n < 6) { a.tube([[x + R * 0.45, y, zh + 14], [x + R * 0.45, y, Z0 + H * 0.12]], [12, 12], 5); tyre(a, x + R * 0.45, y, H * 0.12, 40, 0, Z0 + H * 0.12); }
  }
  a.rect(X0 + 40, by - 34, X1 - 40, by + 34, 'EQUIP-DETAIL'); a.line(X0 + W * 0.14, by, cx, YF + 40, 'EQUIP-DETAIL'); a.line(X1 - W * 0.14, by, cx, YF + 40, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the toolbar and A-frame headstock, ' + n + ' rotors with hubs, six tine arms each and gauge wheels, and the drive shaft (plan and 3D).');
}
const tedders = fam({ cat: 'agriculture/machinery', title: 'Generic mounted rotary hay tedder', desc: (v) => `Mounted rotary hay tedder, ${v.ft} ft: a toolbar with A-frame headstock carrying ${v.n} rotors, each a hub with six tine arms, gauge wheels and a drive shaft.`, build: tedder, vs: [
  ['4 rotors, 11 ft', 134, 112, 46, 0, { ft: 11, n: 4 }], ['6 rotors, 16 ft', 192, 120, 48, 0, { ft: 16, n: 6 }], ['8 rotors, 21 ft', 252, 128, 50, 0, { ft: 21, n: 8 }], ['10 rotors, 26 ft', 312, 134, 52, 0, { ft: 26, n: 10 }] ] });

/** Mounted rotary tiller: a rotor shaft with flanges and bent blades under a curved hood, side chain case, gearbox, rear flap, skids and three-point frame. */
function tiller(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, ry = YB - D * 0.34, rr = H * 0.34, rz = Z0 + rr + 4, nf = v.fl;
  a.xcyl(X0 + 70, X1 - 70, ry, rz, 34, 12);
  for (let i = 0; i < nf; i++) {
    const x = X0 + 100 + (W - 200) * i / (nf - 1); a.xcyl(x - 7, x + 7, ry, rz, rr * 0.34, 10);
    for (let k = 0; k < 3; k++) { const th = i * 0.9 + k * 2.094, tx = x + (i % 2 ? 1 : -1) * 26; a.tube([[x, ry + m.cos(th) * rr * 0.3, rz + m.sin(th) * rr * 0.3], [x, ry + m.cos(th) * rr * 0.96, rz + m.sin(th) * rr * 0.96], [tx, ry + m.cos(th + 0.12) * rr, rz + m.sin(th + 0.12) * rr]], [10, 8, 5], 4); }
  }
  const hr = rr + 38, seg = 7;
  for (let k = 0; k < seg; k++) { const t0 = PI * (0.12 + 0.86 * k / seg), t1 = PI * (0.12 + 0.86 * (k + 1) / seg); const P = (r, t) => [ry - m.cos(t) * r, rz + m.sin(t) * r]; prismX(a, [P(hr, t0), P(hr + 14, t0), P(hr + 14, t1), P(hr, t1)], X0 + 90, X1 - 90); }
  slabYZ(a, ry + hr * 0.9, rz + 40, YB - 8, Z0 + 34, 12, X0 + 100, X1 - 100);
  for (const s of [-1, 1]) { const x = s < 0 ? X0 + 70 : X1 - 70 - 14; prismX(a, [[ry - hr, rz + 20], [ry - hr * 0.5, rz + hr * 0.9], [ry + hr * 0.7, rz + hr * 0.7], [ry + hr * 0.9, rz - rr * 0.6], [ry + rr * 0.2, Z0 + 10], [ry - rr, Z0 + 14]], x, x + 14); }
  a.box(X1 - 190, ry - 70, Z0 + 20, X1 - 70, ry + 70, rz + hr * 0.7);
  a.box(cx - 160, ry - 110, rz + hr, cx + 160, ry + 110, rz + hr + H * 0.2);
  const mz = rz + hr + H * 0.26;
  a.tube([[X0 + W * 0.2, ry - 100, rz + hr * 0.8], [cx - W * 0.06, YF + D * 0.12, mz - H * 0.1], [cx, YF + 60, mz - H * 0.18]], [22, 20, 18], 6);
  a.tube([[X1 - W * 0.2, ry - 100, rz + hr * 0.8], [cx + W * 0.06, YF + D * 0.12, mz - H * 0.1], [cx, YF + 60, mz - H * 0.18]], [22, 20, 18], 6);
  a.tube([[cx, ry - 20, rz + hr + H * 0.2], [cx, YF + D * 0.2, mz], [cx, YF + 60, mz - H * 0.18]], [26, 20, 22], 6);
  a.tube([[cx, YF + 5, mz - H * 0.18], [cx, ry - 100, rz + hr + H * 0.1]], [16, 16], 6);
  for (const s of [-1, 1]) a.box(cx + s * (W / 2 - 150) - 14, ry - rr - 40, Z0, cx + s * (W / 2 - 150) + 14, ry + 10, Z0 + 40);
  a.rect(X0 + 70, ry - hr, X1 - 70, ry + hr, 'EQUIP'); a.rect(X0 + 100, ry - 34, X1 - 100, ry + 34, 'EQUIP-DETAIL'); a.rect(cx - 160, ry - 110, cx + 160, ry + 110, 'EQUIP-DETAIL');
  a.line(cx, YF + 60, X0 + W * 0.2, ry - 100, 'EQUIP-DETAIL'); a.line(cx, YF + 60, X1 - W * 0.2, ry - 100, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the rotor shaft with ' + nf + ' flanges and bent blades, the curved hood, rear flap, side plates, chain case, gearbox, skids and the three-point frame with PTO shaft (plan and 3D).');
}
const tillers = fam({ cat: 'agriculture/machinery', title: 'Generic mounted rotary tiller', desc: (v) => `Mounted rotary tiller, ${v.ft} ft working width: a rotor shaft with ${v.fl} flanges and bent blades under a curved hood, rear flap, side chain case, gearbox, skids and a three-point frame with drive shaft.`, build: tiller, vs: [
  ['4 ft', 56, 50, 40, 0, { ft: 4, fl: 8 }], ['5 ft', 70, 50, 40, 0, { ft: 5, fl: 10 }], ['6 ft', 82, 52, 42, 0, { ft: 6, fl: 12 }], ['7 ft', 96, 52, 42, 0, { ft: 7, fl: 14 }], ['8 ft', 108, 54, 44, 0, { ft: 8, fl: 16 }], ['10 ft', 132, 56, 44, 0, { ft: 10, fl: 18 }] ] });

/** Twin-disc fertilizer spreader: a V hopper with extension sides on a frame, an agitator, two spinning discs with vanes, a three-point frame. */
function spreader(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, hz0 = Z0 + H * 0.34, hz1 = Z0 + H * 0.82, y0 = YF + D * 0.2, y1 = YB - 40;
  prismY(a, [[cx - W * 0.46, hz1], [cx + W * 0.46, hz1], [cx + W * 0.12, hz0], [cx - W * 0.12, hz0]], y0, y1);
  prismY(a, [[cx - W * 0.46, hz1], [cx + W * 0.46, hz1], [cx + W * 0.47, hz1 + H * 0.1], [cx - W * 0.47, hz1 + H * 0.1]], y0, y1);
  a.box(cx - W * 0.47, y0, hz1, cx + W * 0.47, y0 + 24, hz1 + H * 0.1); a.box(cx - W * 0.47, y1 - 24, hz1, cx + W * 0.47, y1, hz1 + H * 0.1);
  a.box(cx - W * 0.2, y0 + 30, hz1 + H * 0.1, cx + W * 0.2, y0 + 36, hz1 + H * 0.12);
  for (const s of [-1, 1]) { const dx = cx + s * W * 0.26, dy = (y0 + y1) / 2; a.cyl(dx, dy, hz0 - 80, hz0 - 20, 24, 8); a.cyl(dx, dy, hz0 - 100, hz0 - 80, W * 0.2, 20); for (let k = 0; k < 4; k++) { const th = k * PI / 2 + (s > 0 ? 0.4 : 0); a.box(dx + m.cos(th) * W * 0.1 - 18, dy + m.sin(th) * W * 0.1 - 18, hz0 - 80, dx + m.cos(th) * W * 0.17 + 18, dy + m.sin(th) * W * 0.17 + 18, hz0 - 40); } a.circ(dx, dy, W * 0.2, 'EQUIP-DETAIL'); }
  for (const s of [-1, 1]) a.box(cx + s * W * 0.44 - 20, y0, Z0 + 40, cx + s * W * 0.44 + 20, y1, hz0);
  a.box(X0 + 30, y0, Z0 + 40, X1 - 30, y0 + 40, Z0 + 90); a.box(X0 + 30, y1 - 40, Z0 + 40, X1 - 30, y1, Z0 + 90);
  for (const s of [-1, 1]) { a.tube([[cx + s * W * 0.36, y0 + 20, hz0 - 20], [cx + s * W * 0.14, YF + 30, hz0 + H * 0.12]], [22, 22], 6); a.box(cx + s * W * 0.36 - 50, y0 - 12, hz0 - 60, cx + s * W * 0.36 + 50, y0 + 20, hz0 + 40); }
  a.tube([[cx, y0 + 20, hz1 + H * 0.08], [cx, YF + 30, hz0 + H * 0.18]], [20, 20], 6); a.tube([[cx, YF + 10, hz0 + H * 0.1], [cx, y0 + 80, hz0 - 40]], [14, 14], 6);
  a.rect(cx - W * 0.46, y0, cx + W * 0.46, y1, 'EQUIP'); a.line(cx - W * 0.12, y0, cx - W * 0.12, y1, 'EQUIP-DETAIL'); a.line(cx + W * 0.12, y0, cx + W * 0.12, y1, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the V hopper with extension sides and grid, two spinning discs with four vanes each, the frame legs and the three-point lugs with drive shaft (plan and 3D).');
}
const spreaders = fam({ cat: 'agriculture/machinery', title: 'Generic mounted twin-disc fertilizer spreader', desc: (v) => `Mounted twin-disc fertilizer spreader, ${v.lb} lb hopper: a V hopper with extension sides and a grid, two spinning discs with vanes, a frame and three-point lugs.`, build: spreader, vs: [
  ['500 lb hopper', 54, 44, 58, 0, { lb: 500 }], ['800 lb hopper', 66, 46, 60, 0, { lb: 800 }], ['1,200 lb hopper', 76, 48, 62, 0, { lb: 1200 }], ['1,800 lb hopper', 86, 50, 64, 0, { lb: 1800 }], ['2,600 lb hopper', 96, 52, 66, 0, { lb: 2600 }], ['3,500 lb hopper', 104, 54, 70, 0, { lb: 3500 }] ] });

/** Trailed subsoiler: a heavy toolbar with N winged shanks and points on two rows, disc coulters, depth wheels, a headstock and a rear crumbler. */
function subsoiler(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, n = v.n, zb = Z0 + H * 0.66, y1 = YF + D * 0.5, y2 = YF + D * 0.66;
  for (const y of [y1, y2]) a.box(X0 + 50, y - 50, zb - 50, X1 - 50, y + 50, zb + 50);
  for (const s of [-1, 1]) a.box(cx + s * (W * 0.4) - 30, y1, zb - 30, cx + s * (W * 0.4) + 30, y2, zb + 30);
  a.tube([[X0 + W * 0.1, y1, zb + 40], [cx, YF + 30, zb + H * 0.12], [X1 - W * 0.1, y1, zb + 40]], [30, 38, 30], 8); a.box(cx - 60, YF, zb + H * 0.02, cx + 60, YF + 70, zb + H * 0.2);
  for (let i = 0; i < n; i++) {
    const x = X0 + 140 + (W - 280) * i / (n - 1), y = i % 2 ? y2 : y1;
    a.tube([[x, y - 10, zb - 40], [x, y + 20, zb - H * 0.2], [x, y + 90, Z0 + 110], [x, y + 140, Z0 + 50]], [26, 24, 20, 16], 6);
    a.box(x - 22, y + 100, Z0 + 5, x + 22, y + 230, Z0 + 60); a.box(x - 80, y + 100, Z0 + 40, x + 80, y + 150, Z0 + 52);
    a.xcyl(x - 8, x + 8, y - 110, Z0 + H * 0.42, 160, 18); a.tube([[x, y - 10, zb - 50], [x, y - 110, Z0 + H * 0.42]], [14, 14], 5);
    a.line(x, y, x, y + 200, 'EQUIP-DETAIL'); a.circ(x, y - 110, 8, 'EQUIP-DETAIL');
  }
  const ry = YB - 130; a.xcyl(X0 + 100, X1 - 100, ry, Z0 + 130, 130, 18); for (let i = 1; i < 10; i++) { const x = X0 + 100 + (W - 200) * i / 10; a.xcyl(x - 8, x + 8, ry, Z0 + 130, 142, 18); }
  for (const s of [-1, 1]) a.tube([[cx + s * W * 0.4, y2, zb], [cx + s * W * 0.4, ry, Z0 + 140]], [24, 22], 6);
  for (const s of [-1, 1]) tyre(a, cx + s * (W / 2 - 100), y1 - 110, 180, 160, 0);
  a.rect(X0 + 50, y1 - 50, X1 - 50, y1 + 50, 'EQUIP-DETAIL'); a.rect(X0 + 50, y2 - 50, X1 - 50, y2 + 50, 'EQUIP-DETAIL'); a.rect(X0 + 100, ry - 130, X1 - 100, ry + 130, 'EQUIP-DETAIL');
  a.line(X0 + W * 0.1, y1, cx, YF + 30, 'EQUIP-DETAIL'); a.line(X1 - W * 0.1, y1, cx, YF + 30, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the heavy two-row toolbar, ' + n + ' winged shanks with points, disc coulters, depth wheels, the A-frame headstock and the rear crumbler roller (plan and 3D).');
}
const subsoilers = fam({ cat: 'agriculture/machinery', title: 'Generic trailed subsoiler', desc: (v) => `Trailed subsoiler, ${v.n} shanks: a heavy two-row toolbar with winged shanks and points, disc coulters, depth wheels, an A-frame headstock and a rear crumbler roller.`, build: subsoiler, vs: [
  ['3 shanks', 100, 120, 64, 0, { n: 3 }], ['5 shanks', 150, 124, 66, 0, { n: 5 }], ['7 shanks', 204, 128, 68, 0, { n: 7 }], ['9 shanks', 256, 132, 70, 0, { n: 9 }], ['11 shanks', 308, 136, 72, 0, { n: 11 }] ] });

/** Flatbed farm trailer: plank deck on a chassis with a headboard, low side raves, mudguards, drawbar eye and a single or tandem axle. */
function flatbed(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, rr = v.rr * IN, gx = W / 2 - 100, dz0 = Z0 + H * 0.42, dz1 = dz0 + 46, y0 = YF + D * 0.2, y1 = YB - 10;
  const axy = v.ax === 2 ? [YB - D * 0.26, YB - D * 0.1 - 30] : [YB - D * 0.3];
  for (const y of axy) { for (const s of [-1, 1]) tyre(a, cx + s * gx, y, rr, 220, 14); a.xcyl(cx - gx, cx + gx, y, Z0 + rr, 36, 8); for (const s of [-1, 1]) a.box(cx + s * gx - 130, y - rr * 0.9, Z0 + rr * 2 + 16, cx + s * gx + 130, y + rr * 0.9, Z0 + rr * 2 + 36); }
  for (const s of [-1, 1]) a.box(cx + s * W * 0.3 - 40, y0, dz0 - 90, cx + s * W * 0.3 + 40, y1, dz0);
  for (let i = 0; i <= 8; i++) { const y = y0 + (y1 - y0) * i / 8; a.box(X0 + 40, y - 20, dz0 - 40, X1 - 40, y + 20, dz0); }
  const pl = 9; for (let i = 0; i < pl; i++) a.box(X0 + 40 + (W - 80) * i / pl, y0, dz0, X0 + 40 + (W - 80) * (i + 1) / pl - 4, y1, dz1);
  for (const s of [-1, 1]) { const x = s < 0 ? X0 + 40 : X1 - 40 - 24; a.box(x, y0, dz1, x + 24, y1, dz1 + 160); }
  a.box(X0 + 40, y0, dz1, X1 - 40, y0 + 24, dz1 + H * 0.34);
  for (let i = 0; i < 5; i++) { const x = X0 + 70 + (W - 140) * i / 4; a.box(x - 12, y0, dz1 + H * 0.1, x + 12, y0 + 24, dz1 + H * 0.34); }
  a.tube([[cx - W * 0.2, y0, dz0 - 50], [cx, YF + 50, dz0 - 80], [cx + W * 0.2, y0, dz0 - 50]], [32, 38, 32], 8); a.tube([[cx, YF + 50, dz0 - 80], [cx, YF + 5, dz0 - 90]], [30, 30], 8); a.cyl(cx, YF + 20, dz0 - 120, dz0 - 60, 40, 10);
  for (const y of axy) for (const s of [-1, 1]) a.box(cx + s * (gx + 60) - 18, y - 60, Z0 + rr * 2 + 20, cx + s * (gx + 60) + 18, y + 60, dz0 - 10);
  a.rect(X0 + 40, y0, X1 - 40, y1, 'EQUIP'); for (let i = 1; i < pl; i++) { const x = X0 + 40 + (W - 80) * i / pl; a.line(x, y0, x, y1, 'EQUIP-DETAIL'); } a.line(cx - W * 0.2, y0, cx, YF + 50, 'EQUIP-DETAIL'); a.line(cx + W * 0.2, y0, cx, YF + 50, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the plank deck on a chassis, headboard with posts, low side raves, drawbar with eye, ' + (v.ax === 2 ? 'tandem' : 'single') + ' axle with tyres and mudguards (plan and 3D).');
}
const flatbeds = fam({ cat: 'agriculture/machinery', title: 'Generic flatbed farm trailer', desc: (v) => `Flatbed farm trailer, ${v.ft} ft deck, ${v.ax === 2 ? 'tandem' : 'single'} axle: plank deck on a chassis, headboard, low side raves, drawbar with eye and mudguards over the tyres.`, build: flatbed, vs: [
  ['12 ft, single axle', 80, 180, 54, 0, { ft: 12, ax: 1, rr: 16 }], ['16 ft, single axle', 84, 226, 56, 0, { ft: 16, ax: 1, rr: 17 }], ['20 ft, tandem', 90, 280, 58, 0, { ft: 20, ax: 2, rr: 17 }], ['24 ft, tandem', 94, 326, 60, 0, { ft: 24, ax: 2, rr: 19 }], ['28 ft, tandem', 98, 376, 62, 0, { ft: 28, ax: 2, rr: 19 }] ] });

/** Trailed ring roller: a row of heavy drum sections made of toothed rings on a shaft, a frame with bearings and a drawbar. */
function roller(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, n = v.n, r = H * 0.46, zc = Z0 + r + 10, sw = (W - 80) / n, rows = n > 3 ? 2 : 1;
  const ys = rows === 1 ? [YB - D * 0.4] : [YB - D * 0.62, YB - D * 0.26];
  for (let i = 0; i < n; i++) {
    const x0 = X0 + 40 + sw * i, y = ys[rows === 1 ? 0 : i % 2];
    a.xcyl(x0 + 8, x0 + sw - 8, y, zc, r * 0.7, 14);
    const rg = m.max(3, m.round(sw / 170)); for (let k = 0; k <= rg; k++) { const x = x0 + 14 + (sw - 28) * k / rg; a.xcyl(x - 14, x + 14, y, zc, r, 16); a.xcyl(x - 6, x + 6, y, zc, r + 18, 16); }
    a.rect(x0, y - r, x0 + sw, y + r, 'EQUIP-DETAIL'); a.xcyl(x0, x0 + sw, y, zc, r * 0.2, 6);
  }
  for (const y of ys) a.box(X0 + 30, y - 30, zc + r * 0.7, X1 - 30, y + 30, zc + r * 0.7 + 60);
  if (rows === 2) for (const s of [-1, 1]) a.box(cx + s * (W / 2 - 60) - 30, ys[0], zc + r * 0.7, cx + s * (W / 2 - 60) + 30, ys[1], zc + r * 0.7 + 60);
  const fz = zc + r * 0.7 + 30;
  a.tube([[cx - W * 0.3, ys[0], fz + 30], [cx, YF + 40, fz + 30], [cx + W * 0.3, ys[0], fz + 30]], [30, 34, 30], 8); a.tube([[cx, YF + 40, fz + 30], [cx, YF + 5, fz + 30]], [28, 28], 8);
  a.box(cx - 50, YF, fz - 60, cx + 50, YF + 55, fz + 100);
  a.line(cx - W * 0.3, ys[0], cx, YF + 40, 'EQUIP-DETAIL'); a.line(cx + W * 0.3, ys[0], cx, YF + 40, 'EQUIP-DETAIL'); a.outline();
  a.log('Added ' + n + ' drum sections of toothed rings on shafts in ' + (rows === 1 ? 'one row' : 'two staggered rows') + ', bearing frame and the A-frame drawbar (plan and 3D).');
}
const rollers = fam({ cat: 'agriculture/machinery', title: 'Generic trailed ring roller', desc: (v) => `Trailed ring roller, ${v.ft} ft: ${v.n} drum sections of toothed rings on shafts${v.n > 3 ? ' in two staggered rows' : ''}, a bearing frame and an A-frame drawbar.`, build: roller, vs: [
  ['6 ft, 1 drum', 80, 78, 40, 0, { ft: 6, n: 1 }], ['9 ft, 3 drums', 112, 80, 40, 0, { ft: 9, n: 3 }], ['12 ft, 4 drums', 146, 96, 42, 0, { ft: 12, n: 4 }], ['16 ft, 5 drums', 194, 100, 44, 0, { ft: 16, n: 5 }], ['20 ft, 6 drums', 242, 104, 46, 0, { ft: 20, n: 6 }], ['24 ft, 8 drums', 290, 108, 46, 0, { ft: 24, n: 8 }] ] });

/** Walk-behind two-wheel tractor: engine and belt cover on a chassis between two wheels, tank, handlebars and a rear tiller. */
function walkTractor(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, r = H * 0.2, ay = YF + D * 0.42, tw = W * 0.16;
  for (const s of [-1, 1]) tyre(a, cx + s * (W / 2 - tw), ay, r, tw * 1.7, 12);
  a.xcyl(cx - W / 2 + tw, cx + W / 2 - tw, ay, Z0 + r, 20, 8);
  a.box(cx - W * 0.2, ay - 130, Z0 + r * 1.3, cx + W * 0.2, ay + 180, Z0 + r * 1.3 + H * 0.14);
  a.box(cx - W * 0.18, ay - 100, Z0 + r * 1.3 + H * 0.14, cx + W * 0.12, ay + 120, Z0 + H * 0.62);
  a.cyl(cx + W * 0.04, ay + 10, Z0 + H * 0.62, Z0 + H * 0.7, 55, 12); a.box(cx - W * 0.1, ay - 40, Z0 + H * 0.62, cx - W * 0.02, ay + 60, Z0 + H * 0.7);
  a.box(cx + W * 0.12, ay - 80, Z0 + H * 0.38, cx + W * 0.2, ay + 40, Z0 + H * 0.56);
  a.box(cx + W * 0.2, ay - 70, Z0 + r * 1.3 + 20, cx + W * 0.28, ay + 130, Z0 + H * 0.46); a.cyl(cx + W * 0.24, ay + 20, Z0 + H * 0.46, Z0 + H * 0.52, 40, 10);
  a.tube([[cx, ay + 60, Z0 + r * 1.3 + 60], [cx, YB - D * 0.3, Z0 + H * 0.5], [cx, YB - D * 0.08, Z0 + H * 0.78]], [26, 22, 18], 8);
  for (const s of [-1, 1]) { a.tube([[cx, YB - D * 0.08, Z0 + H * 0.78], [cx + s * W * 0.26, YB - 20, Z0 + H * 0.84]], [16, 16], 6); a.cyl(cx + s * W * 0.26, YB - 20, Z0 + H * 0.8, Z0 + H * 0.88, 16, 8); }
  const ty = YB - D * 0.32, tr = H * 0.22; a.xcyl(cx - W * 0.3, cx + W * 0.3, ty, Z0 + tr, 20, 8);
  for (let i = 0; i < 6; i++) { const x = cx - W * 0.28 + W * 0.56 * i / 5; a.xcyl(x - 8, x + 8, ty, Z0 + tr, tr * 0.5, 10); for (let k = 0; k < 3; k++) { const th = i + k * 2.094; a.tube([[x, ty + m.cos(th) * tr * 0.4, Z0 + tr + m.sin(th) * tr * 0.4], [x, ty + m.cos(th) * tr * 0.95, Z0 + tr + m.sin(th) * tr * 0.95]], [8, 5], 4); } }
  a.tube([[cx, ay + 60, Z0 + r * 1.3 + 40], [cx, ty - 20, Z0 + tr * 1.3]], [24, 20], 6); a.box(cx - 8, YF, Z0 + r * 1.3 + 30, cx + 8, ay - 100, Z0 + r * 1.3 + 50);
  a.rect(cx - W * 0.2, ay - 130, cx + W * 0.2, ay + 180, 'EQUIP'); a.rect(cx - W * 0.3, ty - tr, cx + W * 0.3, ty + tr, 'EQUIP-DETAIL'); a.line(cx, YB - D * 0.08, cx - W * 0.26, YB - 20, 'EQUIP-DETAIL'); a.line(cx, YB - D * 0.08, cx + W * 0.26, YB - 20, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the engine with belt cover, tank and exhaust, two wheels on an axle, the handlebars on a drop post and a rear tiller with blades (plan and 3D).');
}
const walkTractors = fam({ cat: 'agriculture/machinery', title: 'Generic walk-behind two-wheel tractor', desc: (v) => `Walk-behind two-wheel tractor, ${v.hp} hp class: engine with belt cover and tank on a chassis between two wheels, handlebars on a drop post and a rear tiller.`, build: walkTractor, vs: [
  ['6 hp class', 30, 66, 40, 0, { hp: 6 }], ['9 hp class', 34, 72, 42, 0, { hp: 9 }], ['13 hp class', 38, 78, 44, 0, { hp: 13 }] ] });

/** Farm quad: four chunky tyres on a chassis, plastic body panels, seat, handlebars, headlights and front and rear racks. */
function quad(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, r = H * 0.2, tw = W * 0.2, fy = YF + D * 0.22, by = YB - D * 0.22;
  for (const y of [fy, by]) for (const s of [-1, 1]) tyre(a, cx + s * (W / 2 - tw * 0.55), y, r, tw, 14);
  for (const y of [fy, by]) a.xcyl(cx - W / 2 + tw, cx + W / 2 - tw, y, Z0 + r, 16, 8);
  a.box(cx - W * 0.14, fy, Z0 + r * 1.2, cx + W * 0.14, by, Z0 + r * 1.2 + H * 0.12);
  prismX(a, [[fy - 60, Z0 + r * 1.6], [fy + 260, Z0 + r * 2.6], [fy + 260, Z0 + r * 3.4], [fy - 60, Z0 + r * 2.4]], cx - W * 0.2, cx + W * 0.2);
  a.box(cx - W * 0.2, fy + 260, Z0 + r * 2.6, cx + W * 0.2, fy + D * 0.4, Z0 + r * 3.1);
  const sy0 = fy + D * 0.4, sy1 = by - D * 0.1; a.box(cx - W * 0.16, sy0, Z0 + r * 2.6, cx + W * 0.16, sy1, Z0 + r * 3.5);
  for (const s of [-1, 1]) { a.box(cx + s * W * 0.2 - 10, sy0 - 40, Z0 + r * 1.2, cx + s * W * 0.2 + 10, sy1 + 40, Z0 + r * 1.5); a.box(cx + s * W * 0.17 - 20, by - D * 0.2, Z0 + r * 2, cx + s * W * 0.17 + 20, by + r * 1.1, Z0 + r * 3.4); }
  const hz = Z0 + r * 4.4, hy = fy + D * 0.36; a.tube([[cx, hy, Z0 + r * 3.1], [cx, hy + 10, hz - 30]], [26, 22], 8);
  a.tube([[cx - W * 0.28, hy + 30, hz], [cx + W * 0.28, hy + 30, hz]], [14, 14], 6); a.box(cx - W * 0.1, hy - 10, hz - 20, cx + W * 0.1, hy + 80, hz + 50);
  for (const s of [-1, 1]) { a.cyl(cx + s * W * 0.15, fy - 20, Z0 + r * 2.1, Z0 + r * 2.8, 38, 10); a.cyl(cx + s * W * 0.28, hy + 30, hz - 10, hz + 14, 18, 8); }
  a.box(cx - W * 0.2, fy - 180, Z0 + r * 2.7, cx + W * 0.2, fy - 20, Z0 + r * 2.8); for (const s of [-1, 1]) a.box(cx + s * W * 0.2 - 8, fy - 180, Z0 + r * 2.7, cx + s * W * 0.2 + 8, fy - 20, Z0 + r * 3.2);
  a.box(cx - W * 0.22, by - 60, Z0 + r * 3.5, cx + W * 0.22, by + r * 1.3, Z0 + r * 3.58); for (const s of [-1, 1]) a.box(cx + s * W * 0.22 - 8, by - 60, Z0 + r * 3.5, cx + s * W * 0.22 + 8, by + r * 1.3, Z0 + r * 3.9);
  a.tube([[cx, by + r * 1.3, Z0 + r * 2.6], [cx, by + r * 1.3 + 60, Z0 + r * 2.2]], [18, 18], 6);
  a.rect(cx - W * 0.2, fy - 60, cx + W * 0.2, fy + D * 0.4, 'EQUIP-DETAIL'); a.rect(cx - W * 0.16, sy0, cx + W * 0.16, sy1, 'EQUIP'); a.rect(cx - W * 0.22, fy - 180, cx + W * 0.22, fy - 20, 'EQUIP-DETAIL'); a.rect(cx - W * 0.22, by - 60, cx + W * 0.22, by + r * 1.3, 'EQUIP-DETAIL'); a.outline();
  a.log('Added four tyres on axles, the chassis, plastic front body with headlights, seat, handlebars on a steering post, front and rear racks and the tow tube (plan and 3D).');
}
const quads = fam({ cat: 'agriculture/machinery', title: 'Generic farm quad bike', desc: (v) => `Farm quad bike, ${v.cc} cc class: four chunky tyres on a chassis, plastic front body with headlights, seat, handlebars, front and rear racks and a tow tube.`, build: quad, vs: [
  ['250 cc class', 42, 74, 44, 0, { cc: 250 }], ['400 cc class', 46, 80, 46, 0, { cc: 400 }], ['550 cc class', 48, 84, 48, 0, { cc: 550 }], ['700 cc class', 50, 88, 50, 0, { cc: 700 }] ] });

/** Bale spear: a mounting frame for a loader with a tapered main spike and optional stabilizer spikes. */
function baleSpear(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, spz = Z0 + H * 0.46;
  a.box(cx - 20, YB - 60, Z0 + 20, cx + 20, YB - 20, Z0 + H * 0.82);
  a.frame(cx - W * 0.4, Z0 + 20, cx + W * 0.4, Z0 + H * 0.82, YB - 90, YB - 60, 40);
  for (const x of [cx - W * 0.28, cx + W * 0.28]) a.box(x - 25, YB - 90, Z0 + 20, x + 25, YB - 40, Z0 + 90);
  a.box(cx - W * 0.4, YB - 90, Z0 + H * 0.74, cx + W * 0.4, YB - 20, Z0 + H * 0.82);
  a.box(cx - 70, YB - 110, spz - 70, cx + 70, YB - 60, spz + 70);
  a.tube([[cx, YB - 110, spz], [cx, YB - D * 0.4, spz], [cx, YF + 25, spz - 4]], [44, 34, 8], 20);
  if (v.stab) for (const s of [-1, 1]) { const x = cx + s * W * 0.3; a.box(x - 24, YB - 110, spz - 30, x + 24, YB - 60, spz + 30); a.tube([[x, YB - 110, spz], [x, YB - D * 0.7, spz], [x, YF + D * 0.32, spz - 2]], [26, 20, 6], 8); a.line(x, YB - 110, x, YF + D * 0.32); }
  for (const s of [-1, 1]) { a.tube([[cx + s * W * 0.4, YB - 90, Z0 + 60], [cx + s * 40, YB - 100, spz - 50]], [14, 14], 8); a.tube([[cx + s * W * 0.4, YB - 90, Z0 + H * 0.78], [cx + s * 40, YB - 100, spz + 50]], [14, 14], 8); a.cyl(cx + s * W * 0.28, YB - 100, Z0 + 20, Z0 + 110, 18, 12); a.box(cx + s * W * 0.34 - 30, YB - 120, Z0 + H * 0.74, cx + s * W * 0.34 + 30, YB - 60, Z0 + H * 0.9); a.cyl(cx + s * W * 0.34, YB - 120, Z0 + H * 0.78, Z0 + H * 0.88, 16, 12); }
  for (const f of [0.3, 0.55, 0.8]) a.cyl(cx, YB - 110 + (YF + 25 - YB + 110) * f, spz - 60, spz + 60, 10, 6);
  for (const f of [0.35, 0.7]) a.ycyl(YB - 110 + (YF + 25 - YB + 110) * f - 14, YB - 110 + (YF + 25 - YB + 110) * f + 14, cx, spz, 50 - 22 * f, 18);
  a.line(cx, YB - 110, cx, YF + 25, 'EQUIP-DETAIL'); a.rect(cx - W * 0.4, YB - 90, cx + W * 0.4, YB - 20, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the mounting frame with loader brackets and the tapered main spike' + (v.stab ? ' with two stabilizer spikes' : '') + ' (plan and 3D).');
}
const spears = fam({ cat: 'agriculture/machinery', title: 'Generic loader bale spear', desc: (v) => `Loader bale spear, ${v.len} in main spike: a mounting frame with loader brackets and a tapered main spike${v.stab ? ' with two shorter stabilizer spikes' : ''}.`, build: baleSpear, vs: [
  ['single spike, 32 in', 28, 40, 40, 0, { len: 32, stab: false }], ['single spike, 40 in', 28, 48, 40, 0, { len: 40, stab: false }], ['spike with stabilizers, 40 in', 40, 48, 40, 0, { len: 40, stab: true }] ] });

/** Portable troughed belt conveyor: a long inclined belt frame on an A-frame with wheels, a feed hopper, a drive head and a discharge chute. */
function beltConveyor(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, y0 = YB - 180, y1 = YF + 140, z0 = Z0 + H * 0.22, z1 = Z0 + H * 0.88;
  const P = (f) => [y0 + (y1 - y0) * f, z0 + (z1 - z0) * f];
  for (const s of [-1, 1]) a.tube([[cx + s * W * 0.4, y0, z0], [cx + s * W * 0.4, y1, z1]], [26, 26], 6);
  const n = 10; for (let i = 0; i <= n; i++) { const [y, z] = P(i / n); a.xcyl(cx - W * 0.4, cx + W * 0.4, y, z + 20, 16, 8); }
  for (let i = 0; i < n; i++) { const [ya, za] = P(i / n), [yb, zb] = P((i + 1) / n); prismX(a, [[ya, za + 34], [yb, zb + 34], [yb, zb + 54], [ya, za + 54]], cx - W * 0.32, cx + W * 0.32); }
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const [ya, za] = P(i / n), [yb, zb] = P((i + 1) / n); const x = cx + s * W * 0.36; prismX(a, [[ya, za + 34], [yb, zb + 34], [yb, zb + 130], [ya, za + 130]], x - 8, x + 8); }
  a.cyl(cx, y1 + 30, Z0 + H * 0.5, z1 + 20, 22, 8);
  const hz = z0 + 60; prismX(a, [[y0 - 150, hz + 200], [y0 + 60, hz + 90], [y0 + 60, hz + 20], [y0 - 150, hz + 20]], cx - W * 0.32, cx + W * 0.32);
  a.box(cx - W * 0.42, y1 - 60, z1 + 20, cx + W * 0.42, y1 + 100, z1 + 140);
  prismY(a, [[cx - W * 0.2, z1 - 20], [cx + W * 0.2, z1 - 20], [cx + W * 0.13, z1 - 110], [cx - W * 0.13, z1 - 110]], y1 - 40, y1 + 90);
  a.box(cx + W * 0.36, y1 - 20, z1 + 140, cx + W * 0.5, y1 + 80, z1 + 240);
  const ax = YB - D * 0.62, aw = H * 0.16; a.box(cx - W * 0.4, ax - 20, Z0 + aw * 2 - 10, cx + W * 0.4, ax + 20, Z0 + aw * 2 + 30);
  for (const s of [-1, 1]) tyre(a, cx + s * W * 0.46, ax, aw, 70, 0, Z0 + aw);
  a.xcyl(cx - W * 0.46, cx + W * 0.46, ax, Z0 + aw, 16, 8); a.tube([[cx - W * 0.4, ax, z0 + 10], [cx - W * 0.4, ax, Z0 + aw * 2]], [14, 14], 5); a.tube([[cx + W * 0.4, ax, z0 + 10], [cx + W * 0.4, ax, Z0 + aw * 2]], [14, 14], 5);
  a.tube([[cx - W * 0.4, y0, z0], [cx, YB - 20, Z0 + 60], [cx + W * 0.4, y0, z0]], [16, 16, 16], 5); a.cyl(cx, YB - 30, Z0, Z0 + 60, 30, 8);
  a.rect(cx - W * 0.36, y0, cx + W * 0.36, y1, 'EQUIP'); a.rect(cx - W * 0.32, y0 - 150, cx + W * 0.32, y0 + 60, 'EQUIP-DETAIL'); a.rect(cx - W * 0.42, y1 - 60, cx + W * 0.42, y1 + 100, 'EQUIP-DETAIL'); a.line(cx, y0, cx, y1, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the inclined belt frame with rollers, belt, side guards, feed hopper, drive head with motor, discharge chute and the wheel axle with a jack (plan and 3D).');
}
const beltConveyors = fam({ cat: 'agriculture/machinery', title: 'Generic portable troughed belt conveyor', desc: (v) => `Portable troughed belt conveyor, ${v.ft} ft: an inclined belt frame with rollers and side guards, a feed hopper, a drive head with motor, a discharge chute, a wheel axle and a stand jack.`, build: beltConveyor, vs: [
  ['20 ft', 60, 270, 90, 0, { ft: 20 }], ['30 ft', 62, 380, 112, 0, { ft: 30 }], ['40 ft', 64, 500, 136, 0, { ft: 40 }], ['50 ft', 66, 620, 160, 0, { ft: 50 }], ['60 ft', 68, 740, 180, 0, { ft: 60 }] ] });

// ============================================================================================ buildings
/** Polytunnel: a row of bent hoops on base rails with ridge and side purlins, framed end walls with a door and raised beds inside. */
function polytunnel(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, n = v.hoops, A = W / 2 - 30, side = H * 0.16, y0 = YF + 40, y1 = YB - 40;
  const arc = (k) => { const pts = [[cx - A, Z0 + 20], [cx - A, Z0 + side]]; for (let i = 1; i <= 10; i++) { const th = PI - (i / 10) * PI; pts.push([cx + A * m.cos(th), Z0 + side + (H - side - 30) * m.sin(th)]); } pts.push([cx + A, Z0 + 20]); return pts; };
  const prof = arc();
  for (let k = 0; k < n; k++) { const y = y0 + (y1 - y0) * k / (n - 1); a.tube(prof.map(([x, z]) => [x, y, z]), prof.map(() => 12), 6); }
  for (const s of [-1, 1]) a.box(cx + s * A - 20, y0, Z0, cx + s * A + 20, y1, Z0 + 60);
  for (const i of [3, 5, 7, 9]) a.tube([[prof[i][0], y0, prof[i][1]], [prof[i][0], y1, prof[i][1]]], [9, 9], 6);
  a.tube([[cx, y0, Z0 + H - 30], [cx, y1, Z0 + H - 30]], [12, 12], 6);
  for (const y of [y0, y1]) { const zt = Z0 + side + (H - side - 30) * 0.7; a.box(cx - 40, y - 15, Z0, cx + 40, y + 15, Z0 + H * 0.74); a.box(cx - A + 20, y - 15, Z0, cx - 40, y + 15, Z0 + 60); a.box(cx + 40, y - 15, Z0, cx + A - 20, y + 15, Z0 + 60); }
  a.frame(cx - A * 0.28, Z0 + 60, cx + A * 0.28, Z0 + H * 0.74, y0 - 20, y0 + 10, 40);
  if (v.beds) { const nb = v.beds, bw = (W - 200) / nb * 0.6; for (let i = 0; i < nb; i++) { const x = X0 + 100 + (W - 200) * (i + 0.5) / nb; a.box(x - bw / 2, y0 + 140, Z0 + 20, x + bw / 2, y1 - 140, Z0 + 200); a.rect(x - bw / 2, y0 + 140, x + bw / 2, y1 - 140, 'EQUIP-DETAIL'); } }
  for (let k = 0; k < n; k++) { const y = y0 + (y1 - y0) * k / (n - 1); a.line(cx - A, y, cx + A, y, 'EQUIP-DETAIL'); }
  a.rect(cx - A, y0, cx + A, y1, 'EQUIP'); a.outline();
  a.log('Added ' + n + ' bent hoops on base rails, ridge and side purlins, two framed end walls with a door and ' + (v.beds ? v.beds + ' raised beds inside' : 'a clear floor') + ' (plan and 3D).');
}
const polytunnels = fam({ cat: 'agriculture/buildings', title: 'Generic polytunnel with hoops', desc: (v) => `Hooped polytunnel, ${v.wf} ft by ${v.lf} ft: ${v.hoops} bent hoops on base rails with a ridge and side purlins, framed end walls with a door${v.beds ? ' and ' + v.beds + ' raised beds inside' : ''}.`, build: polytunnel, vs: [
  ['10 ft by 16 ft', 120, 192, 96, 0, { wf: 10, lf: 16, hoops: 5, beds: 2 }], ['14 ft by 24 ft', 168, 288, 108, 0, { wf: 14, lf: 24, hoops: 7, beds: 3 }], ['18 ft by 32 ft', 216, 384, 114, 0, { wf: 18, lf: 32, hoops: 9, beds: 3 }], ['20 ft by 48 ft', 240, 576, 120, 0, { wf: 20, lf: 48, hoops: 13, beds: 4 }], ['26 ft by 64 ft', 312, 768, 132, 0, { wf: 26, lf: 64, hoops: 17, beds: 5 }], ['30 ft by 96 ft', 360, 1152, 144, 0, { wf: 30, lf: 96, hoops: 25, beds: 6 }] ] });

/** Open-sided pole barn: two rows of poles, trusses with a king post, purlins, a corrugated gable roof, a back gable wall and optional stacked bales. */
function poleBarn(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, bays = v.bays, px = W / 2 - 70, he = Z0 + H * 0.74, hr = Z0 + H, y0 = YF + 40, y1 = YB - 30;
  for (let i = 0; i <= bays; i++) {
    const y = y0 + (y1 - y0) * i / bays;
    for (const s of [-1, 1]) a.box(cx + s * px - 55, y - 55, Z0, cx + s * px + 55, y + 55, he);
    a.tube([[cx - px, y, he], [cx + px, y, he]], [28, 28], 6);
    a.tube([[cx - px - 80, y, he - 30], [cx, y, hr - 70], [cx + px + 80, y, he - 30]], [26, 26, 26], 6);
    a.tube([[cx, y, he], [cx, y, hr - 70]], [20, 20], 6); a.tube([[cx - px * 0.5, y, he], [cx, y, he + (hr - he) * 0.5]], [14, 14], 5); a.tube([[cx + px * 0.5, y, he], [cx, y, he + (hr - he) * 0.5]], [14, 14], 5);
  }
  for (const s of [-1, 1]) for (let j = 0; j < 5; j++) { const f = 0.15 + 0.2 * j, x = cx + s * (px + 80) * (1 - f) + 0; const z = he - 30 + (hr - he + 30 - 70) * f; a.box(x - 40, y0 - 40, z + 22, x + 40, y1 + 20, z + 70); }
  a.box(cx - 40, y0 - 40, hr - 55, cx + 40, y1 + 20, hr - 10);
  slabXZ(a, X0 + 10, he - 70, cx, hr - 30, 36, y0 - 60, y1 + 30); slabXZ(a, X1 - 10, he - 70, cx, hr - 30, 36, y0 - 60, y1 + 30);
  prismY(a, [[X0 + 100, he - 40], [X1 - 100, he - 40], [cx, hr - 60]], y1 - 4, y1 + 22);
  if (v.hay) { const bw = 900, bh = 450, bd = 360, cols = m.floor((W - 400) / bw / 1.6), rows2 = m.floor((y1 - y0 - 400) / bd / 1.1); for (let c = 0; c < m.min(cols, 3); c++) for (let r = 0; r < m.min(rows2, 6); r++) for (let k = 0; k < 4; k++) { const x = cx - px * 0.8 + c * (bw + 40), y = y1 - 200 - r * (bd + 4); if (x + bw > cx + px * 0.7) continue; a.box(x, y - bd, Z0 + k * (bh + 2), x + bw, y, Z0 + k * (bh + 2) + bh); } }
  for (let i = 0; i <= bays; i++) { const y = y0 + (y1 - y0) * i / bays; for (const s of [-1, 1]) a.rect(cx + s * px - 55, y - 55, cx + s * px + 55, y + 55, 'EQUIP-DETAIL'); a.line(cx - px - 80, y, cx + px + 80, y, 'EQUIP-HIDDEN'); }
  a.line(cx, y0, cx, y1, 'EQUIP-DETAIL'); a.rect(X0 + 10, y0 - 60, X1 - 10, y1 + 30, 'EQUIP'); a.outline();
  a.log('Added ' + (bays + 1) + ' truss frames on pole pairs with king posts, purlins, the corrugated gable roof, a closed back gable' + (v.hay ? ' and stacked bales on the floor' : '') + ' (plan and 3D).');
}
const poleBarns = fam({ cat: 'agriculture/buildings', title: 'Generic open-sided pole barn', desc: (v) => `Open-sided pole barn, ${v.wf} ft by ${v.lf} ft: ${v.bays + 1} truss frames on pole pairs with king posts, purlins, a corrugated gable roof and a closed back gable${v.hay ? ', with stacked bales on the floor' : ''}.`, build: poleBarn, vs: [
  ['24 ft by 24 ft, 2 bays', 288, 288, 150, 0, { wf: 24, lf: 24, bays: 2, hay: false }], ['30 ft by 36 ft, 3 bays, with bales', 360, 432, 168, 0, { wf: 30, lf: 36, bays: 3, hay: true }], ['36 ft by 48 ft, 4 bays', 432, 576, 186, 0, { wf: 36, lf: 48, bays: 4, hay: false }], ['40 ft by 60 ft, 5 bays, with bales', 480, 720, 204, 0, { wf: 40, lf: 60, bays: 5, hay: true }], ['48 ft by 72 ft, 6 bays', 576, 864, 222, 0, { wf: 48, lf: 72, bays: 6, hay: false }], ['60 ft by 96 ft, 8 bays, with bales', 720, 1152, 252, 0, { wf: 60, lf: 96, bays: 8, hay: true }] ] });

/** Weighbridge: a steel deck on load-cell pedestals with approach ramps and side kerbs, plus a booth with window, door and a post-mounted display. */
function weighbridge(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, dx0 = X0 + W * 0.02, dx1 = X0 + W * 0.62, dz = Z0 + 200, ry = D * 0.12, y0 = YF + ry, y1 = YB - ry, bx0 = X0 + W * 0.7;
  a.box(dx0, y0, Z0 + 110, dx1, y1, dz - 20);
  a.box(dx0 - 10, y0, dz - 20, dx1 + 10, y1, dz); for (let i = 1; i < 8; i++) { const y = y0 + (y1 - y0) * i / 8; a.box(dx0, y - 8, dz, dx1, y + 8, dz + 14); }
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const y = y0 + 200 + (y1 - y0 - 400) * k / 2, x = s < 0 ? dx0 + 80 : dx1 - 80; a.box(x - 70, y - 70, Z0, x + 70, y + 70, Z0 + 110); a.rect(x - 70, y - 70, x + 70, y + 70, 'EQUIP-DETAIL'); }
  prismX(a, [[YF, Z0], [y0, dz + 14], [y0, Z0], ], dx0, dx1); prismX(a, [[YB, Z0], [y1, dz + 14], [y1, Z0]], dx0, dx1);
  for (const s of [-1, 1]) { const x = s < 0 ? dx0 - 16 : dx1; a.box(x, y0, dz, x + 16, y1, dz + 150); }
  const by0 = YF + D * 0.32, by1 = by0 + D * 0.36, bh = H * 0.9; a.box(bx0, by0, Z0, X1 - 20, by1, Z0 + 60);
  a.box(bx0 + 30, by0 + 30, Z0 + 60, X1 - 50, by1 - 30, Z0 + bh); a.box(bx0 + 10, by0 + 10, Z0 + bh, X1 - 30, by1 - 10, Z0 + bh + 50);
  a.frame(bx0 + 100, Z0 + bh * 0.4, bx0 + 100 + W * 0.12, Z0 + bh * 0.8, by0 - 12, by0 + 30, 50); a.frame(bx0 + W * 0.2, Z0 + 60, bx0 + W * 0.2 + W * 0.07, Z0 + bh * 0.84, by0 - 12, by0 + 30, 50);
  a.cyl(dx1 + 100, y0 + 100, Z0, Z0 + H * 0.78, 40, 10); a.box(dx1 + 40, y0 + 60, Z0 + H * 0.78, dx1 + 400, y0 + 150, Z0 + H);
  a.cyl(dx1 + 100, y1 - 100, Z0, Z0 + H * 0.74, 30, 8); a.cyl(dx1 + 100, y1 - 100, Z0 + H * 0.74, Z0 + H * 0.9, 60, 10);
  for (const s of [-1, 1]) for (let k = 0; k < 9; k++) { const y = y0 + (y1 - y0) * (k + 0.5) / 9; a.box(s < 0 ? dx0 - 16 : dx1 - 6, y - 14, dz + 150, s < 0 ? dx0 - 6 : dx1 + 16, y + 14, dz + 190); }
  for (const f of [0.0, 0.25, 0.5, 0.75, 1.0]) { const y = y0 + (y1 - y0 - 40) * f; for (const x of [dx0 - 16, dx1]) a.box(x, y, dz, x + 16, y + 40, dz + 250); }
  for (let k = 0; k < 3; k++) a.box(bx0 + W * 0.2 - 40 - k * 30, by0 - 40 - k * 30, Z0 + 60 - 0, bx0 + W * 0.2 + W * 0.07 + 40 - k * 30, by0 - 10 - k * 30, Z0 + 60 + 40 * (k + 1) - 0);
  a.box(bx0 + 60, by1 - 20, Z0 + bh + 50, bx0 + 360, by1 + 40, Z0 + bh + 280); for (const x of [bx0 + 130, bx0 + 260]) a.cyl(x, by1 + 10, Z0 + bh + 280, Z0 + bh + 340, 40, 10);
  a.box(dx1 + 10, y1 - 10, Z0 + 20, dx1 + 220, y1 + 120, Z0 + 140); a.tube([[dx1 + 100, y1 + 60, Z0 + 140], [dx1 + 100, y1 + 60, Z0 + bh * 0.6], [bx0 + 60, by0 + 120, Z0 + bh * 0.6]], [12, 12, 12], 6);
  for (const k of [-1, 1]) a.cyl(bx0 + W * 0.2 + W * 0.035 + k * 0, by0 - 30 - 80, Z0 + bh * 0.84, Z0 + bh * 0.84 + 3, 3, 4);
  a.rect(dx0, y0, dx1, y1, 'EQUIP'); a.rect(dx0, YF, dx1, y0, 'EQUIP-DETAIL'); a.rect(dx0, y1, dx1, YB, 'EQUIP-DETAIL'); a.rect(bx0, by0, X1 - 20, by1, 'EQUIP'); a.circ(dx1 + 100, y0 + 100, 40, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the steel deck on six load-cell pedestals with kerbs and two approach ramps, the booth with window, door and roof, and a display post with a traffic lamp (plan and 3D).');
}
const weighbridges = fam({ cat: 'agriculture/buildings', title: 'Generic farm weighbridge with booth', desc: (v) => `Farm weighbridge, ${v.ft} ft deck: a steel deck on six load-cell pedestals with kerbs and approach ramps, an office booth with window and door and a post-mounted display with a lamp.`, build: weighbridge, vs: [
  ['40 ft deck', 280, 700, 104, 0, { ft: 40 }], ['50 ft deck', 280, 820, 104, 0, { ft: 50 }], ['60 ft deck', 288, 940, 106, 0, { ft: 60 }], ['70 ft deck', 288, 1060, 106, 0, { ft: 70 }], ['80 ft deck', 296, 1180, 108, 0, { ft: 80 }] ] });

/** Shade house: a post grid with perimeter beams, a lattice net top, side net verticals, a framed door and bench rows inside. */
function shadeHouse(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, nx = v.nx, ny = v.ny, x0 = X0 + 40, x1 = X1 - 40, y0 = YF + 40, y1 = YB - 40, zt = Z0 + H - 30;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { const per = i === 0 || i === nx || j === 0 || j === ny; if (!per && (i + j) % 2) continue; const x = x0 + (x1 - x0) * i / nx, y = y0 + (y1 - y0) * j / ny; a.cyl(x, y, Z0, zt + 20, 30, 8); a.rect(x - 30, y - 30, x + 30, y + 30, 'EQUIP-DETAIL'); }
  for (const y of [y0, y1]) a.box(x0 - 30, y - 30, zt, x1 + 30, y + 30, zt + 40); for (const x of [x0, x1]) a.box(x - 30, y0, zt, x + 30, y1, zt + 40);
  const gn = m.round((x1 - x0) / 500), gm = m.round((y1 - y0) / 500);
  for (let i = 1; i < gn; i++) { const x = x0 + (x1 - x0) * i / gn; a.tube([[x, y0, zt + 40], [x, y1, zt + 40]], [4, 4], 4); a.line(x, y0, x, y1, 'EQUIP-DETAIL'); }
  for (let j = 1; j < gm; j++) { const y = y0 + (y1 - y0) * j / gm; a.tube([[x0, y, zt + 44], [x1, y, zt + 44]], [4, 4], 4); a.line(x0, y, x1, y, 'EQUIP-DETAIL'); }
  for (let i = 1; i < gn; i++) { const x = x0 + (x1 - x0) * i / gn; if (i < gn * 0.55 && i > gn * 0.4) continue; a.tube([[x, y1, Z0 + 40], [x, y1, zt]], [4, 4], 4); }
  for (let j = 1; j < gm; j++) { const y = y0 + (y1 - y0) * j / gm; for (const x of [x0, x1]) a.tube([[x, y, Z0 + 40], [x, y, zt]], [4, 4], 4); }
  for (let i = 1; i < gn; i++) { const x = x0 + (x1 - x0) * i / gn; a.tube([[x, y0, Z0 + 40], [x, y0, zt]], [4, 4], 4); }
  for (const z of [Z0 + 40, Z0 + H * 0.5]) a.tube([[x0, y0, z], [x1, y0, z]], [5, 5], 4);
  for (const z of [Z0 + 40]) { a.tube([[x0, y1, z], [x1, y1, z]], [5, 5], 4); a.tube([[x0, y0, z], [x0, y1, z]], [5, 5], 4); a.tube([[x1, y0, z], [x1, y1, z]], [5, 5], 4); }
  a.frame(cx - 450, Z0, cx + 450, Z0 + H * 0.82, y0 - 24, y0 + 24, 40);
  const nb = v.benches; for (let i = 0; i < nb; i++) { const x = x0 + 300 + (x1 - x0 - 600) * (i + 0.5) / nb, bw = (x1 - x0 - 600) / nb * 0.5; a.box(x - bw / 2, y0 + 500, Z0 + 700, x + bw / 2, y1 - 300, Z0 + 740); for (const sx of [-1, 1]) for (const y of [y0 + 520, y1 - 320]) a.box(x + sx * (bw / 2 - 30) - 15, y - 15, Z0, x + sx * (bw / 2 - 30) + 15, y + 15, Z0 + 700); a.rect(x - bw / 2, y0 + 500, x + bw / 2, y1 - 300, 'EQUIP-DETAIL'); }
  a.rect(x0, y0, x1, y1, 'EQUIP'); a.outline();
  a.log('Added the post grid with perimeter beams, a lattice net top, net verticals on the sides, a framed door and ' + nb + ' bench rows inside (plan and 3D).');
}
const shadeHouses = fam({ cat: 'agriculture/buildings', title: 'Generic nursery shade net structure', desc: (v) => `Nursery shade net structure, ${v.wf} ft by ${v.lf} ft: a post grid with perimeter beams, a lattice net top, net verticals on the sides, a framed door and ${v.benches} bench rows inside.`, build: shadeHouse, vs: [
  ['16 ft by 24 ft', 192, 288, 108, 0, { wf: 16, lf: 24, nx: 2, ny: 3, benches: 3 }], ['20 ft by 40 ft', 240, 480, 114, 0, { wf: 20, lf: 40, nx: 3, ny: 5, benches: 4 }], ['30 ft by 60 ft', 360, 720, 120, 0, { wf: 30, lf: 60, nx: 4, ny: 6, benches: 5 }], ['40 ft by 80 ft', 480, 960, 126, 0, { wf: 40, lf: 80, nx: 5, ny: 8, benches: 6 }], ['50 ft by 100 ft', 600, 1200, 132, 0, { wf: 50, lf: 100, nx: 6, ny: 9, benches: 7 }] ] });

/** Bunded fuel store: a horizontal tank on saddles inside a bund with a pump cabinet, hose, filler, vent, gauge and an optional canopy. */
function fuelStore(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, bh = H * 0.24, tr = m.min(D * 0.26, H * 0.2), zc = Z0 + bh + 60 + tr, ty = YB - D * 0.5, tx0 = X0 + W * 0.1, tx1 = X1 - W * 0.26;
  a.box(X0, YF, Z0, X1, YB, Z0 + 40);
  for (const [x0, y0, x1, y1] of [[X0, YF, X1, YF + 40], [X0, YB - 40, X1, YB], [X0, YF, X0 + 40, YB], [X1 - 40, YF, X1, YB]]) a.box(x0, y0, Z0, x1, y1, Z0 + bh);
  a.tube([[tx0, ty, zc], [tx0 + tr * 0.6, ty, zc], [tx1 - tr * 0.6, ty, zc], [tx1, ty, zc]], [tr * 0.6, tr, tr, tr * 0.6], 20);
  for (let i = 1; i < 4; i++) { const x = tx0 + (tx1 - tx0) * i / 4; a.xcyl(x - 8, x + 8, ty, zc, tr + 10, 20); }
  for (const f of [0.18, 0.82]) { const x = tx0 + (tx1 - tx0) * f; prismX(a, [[ty - tr * 0.7, zc - tr * 0.7], [ty + tr * 0.7, zc - tr * 0.7], [ty + tr * 0.4, Z0 + 40], [ty - tr * 0.4, Z0 + 40]], x - 50, x + 50); }
  a.cyl(tx0 + (tx1 - tx0) * 0.5, ty, zc + tr - 10, zc + tr + 70, 130, 14); a.cyl(tx0 + (tx1 - tx0) * 0.5, ty, zc + tr + 70, zc + tr + 90, 150, 14);
  a.cyl(tx0 + (tx1 - tx0) * 0.2, ty, zc + tr - 10, zc + tr + 30, 50, 10); a.cyl(tx0 + (tx1 - tx0) * 0.8, ty, zc + tr - 10, zc + tr + 40, 40, 10);
  a.tube([[tx1 - 80, ty - tr * 0.6, zc + tr * 0.7], [tx1 - 80, ty - tr * 0.6, Z0 + H * 0.74], [tx1 - 20, ty - tr * 0.6, Z0 + H * 0.78]], [18, 18, 36], 8);
  const px = X1 - W * 0.17; a.box(px, YF + D * 0.18, Z0 + 40, px + W * 0.13, YF + D * 0.5, Z0 + H * 0.62); a.box(px - 14, YF + D * 0.16, Z0 + H * 0.62, px + W * 0.13 + 14, YF + D * 0.52, Z0 + H * 0.66);
  a.box(px + 30, YF + D * 0.5, Z0 + H * 0.24, px + W * 0.1, YF + D * 0.5 + 50, Z0 + H * 0.5); a.tube([[px + W * 0.05, YF + D * 0.5 + 25, Z0 + H * 0.24], [px + W * 0.05, YF + D * 0.5 + 120, Z0 + H * 0.12], [px - 60, YF + D * 0.5 + 150, Z0 + 60], [px - 120, YF + D * 0.5 + 90, Z0 + H * 0.3]], [14, 14, 14, 20], 6);
  a.tube([[tx0 + (tx1 - tx0) * 0.5, ty, Z0 + 40], [px, YF + D * 0.35, Z0 + 80]], [16, 16], 6);
  if (v.roof) { for (const [x, y] of [[X0 + 60, YF + 60], [X1 - 60, YF + 60], [X0 + 60, YB - 60], [X1 - 60, YB - 60]]) a.cyl(x, y, Z0 + bh, Z0 + H - 50, 28, 8); a.box(X0, YF, Z0 + H - 50, X1, YB, Z0 + H); }
  a.rect(X0, YF, X1, YB, 'EQUIP'); a.rect(X0 + 40, YF + 40, X1 - 40, YB - 40, 'EQUIP-DETAIL'); a.ellp((tx0 + tx1) / 2, ty, (tx1 - tx0) / 2, tr, 'EQUIP-DETAIL'); a.rect(px, YF + D * 0.18, px + W * 0.13, YF + D * 0.5, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the bund walls and floor, the horizontal tank with rings on two saddles, manway, filler and vent, a dispensing pump cabinet with hose and nozzle' + (v.roof ? ' and a flat canopy on four posts' : '') + ' (plan and 3D).');
}
const fuelStores = fam({ cat: 'agriculture/buildings', title: 'Generic bunded farm fuel store', desc: (v) => `Bunded farm fuel store, ${v.gal} gallon tank: bund walls and floor, a horizontal tank with rings on two saddles, a manway, filler and vent, a dispensing pump cabinet with hose and nozzle${v.roof ? ' and a flat canopy on four posts' : ''}.`, build: fuelStore, vs: [
  ['500 gallon', 120, 60, 60, 0, { gal: 500, roof: false }], ['1,000 gallon', 150, 70, 66, 0, { gal: 1000, roof: false }], ['1,500 gallon, canopy', 170, 78, 96, 0, { gal: 1500, roof: true }], ['2,500 gallon, canopy', 200, 88, 100, 0, { gal: 2500, roof: true }], ['5,000 gallon, canopy', 260, 110, 112, 0, { gal: 5000, roof: true }] ] });

/** Farm workshop: a portal-frame building with side walls, gable ends, a roller door, a personnel door, windows, a corrugated roof, downpipes and a concrete apron. */
function workshop(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, ap = D * 0.1, y0 = YF + ap, he = Z0 + H * 0.7, hr = Z0 + H, wt = 60, dw = v.door * IN;
  a.box(X0, YF, Z0, X1, y0, Z0 + 30);
  a.box(X0 + 30, y0, Z0, X0 + 30 + wt, YB - 20, he); a.box(X1 - 30 - wt, y0, Z0, X1 - 30, YB - 20, he);
  a.box(X0 + 30, YB - 20 - wt, Z0, X1 - 30, YB - 20, he); prismY(a, [[X0 + 30, he], [X1 - 30, he], [cx, hr - 40]], YB - 20 - wt, YB - 20);
  const fz = Z0 + (he - Z0) * 0.9, fy0 = y0, fy1 = y0 + wt;
  a.box(X0 + 30, fy0, Z0, cx - dw / 2 - 60, fy1, he); a.box(cx + dw / 2 + 60, fy0, Z0, X1 - 30, fy1, he); a.box(cx - dw / 2 - 60, fy0, fz, cx + dw / 2 + 60, fy1, he);
  prismY(a, [[X0 + 30, he], [X1 - 30, he], [cx, hr - 40]], fy0, fy1);
  a.frame(cx - dw / 2 - 50, Z0 + 30, cx + dw / 2 + 50, fz, fy0 - 14, fy0 + 14, 50);
  const ns = 12; for (let i = 0; i < ns; i++) { const z = Z0 + 30 + (fz - Z0 - 80) * i / ns; a.box(cx - dw / 2, fy0 - 10, z, cx + dw / 2, fy0 + 12, z + (fz - Z0 - 80) / ns - 6); }
  a.box(cx - dw / 2 - 90, fy0 - 14, Z0 + 20, cx - dw / 2 - 50, fy0 + 10, fz);
  const dx = X1 - 30 - W * 0.14; a.frame(dx - 460, Z0 + 30, dx + 460, Z0 + 2100, fy0 - 10, fy1 + 4, 50); a.box(dx - 410, fy0 - 4, Z0 + 80, dx + 410, fy0 + 14, Z0 + 2050);
  for (const s of [-1, 1]) for (let k = 0; k < v.win; k++) { const yc = y0 + (YB - 20 - y0) * (k + 1) / (v.win + 1), xa = s < 0 ? X0 + 24 : X1 - 30 - wt - 6, xb = xa + wt + 12, zz = Z0 + (he - Z0) * 0.5; a.box(xa, yc - 600, zz, xb, yc + 600, zz + 40); a.box(xa, yc - 600, zz + 660, xb, yc + 600, zz + 700); a.box(xa, yc - 600, zz, xb, yc - 560, zz + 700); a.box(xa, yc + 560, zz, xb, yc + 600, zz + 700); a.box(xa, yc - 12, zz, xb, yc + 12, zz + 700); }
  slabXZ(a, X0 + 4, he - 40, cx, hr - 30, 36, y0 - 20, YB - 4); slabXZ(a, X1 - 4, he - 40, cx, hr - 30, 36, y0 - 20, YB - 4);
  a.box(cx - 40, y0 - 20, hr - 50, cx + 40, YB - 4, hr - 4);
  for (const x of [X0 + 8, X1 - 8]) a.cyl(x, y0 + 20, Z0 + 30, he - 20, 18, 8);
  a.rect(X0 + 30, y0, X1 - 30, YB - 20, 'EQUIP'); a.rect(X0, YF, X1, y0, 'EQUIP-DETAIL'); a.line(cx - dw / 2, y0, cx + dw / 2, y0, 'EQUIP-DETAIL'); a.line(cx, y0, cx, YB - 20, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the walls and gable ends, a ' + v.door + ' in roller door with ribs and frame, a personnel door, ' + v.win * 2 + ' windows, the corrugated roof with ridge, downpipes and the concrete apron (plan and 3D).');
}
const workshops = fam({ cat: 'agriculture/buildings', title: 'Generic farm workshop building', desc: (v) => `Farm workshop building, ${v.wf} ft by ${v.lf} ft: walls and gable ends, a ${v.door} in roller door with ribs, a personnel door, ${v.win * 2} windows, a corrugated gable roof with ridge, downpipes and a concrete apron.`, build: workshop, vs: [
  ['20 ft by 30 ft', 240, 360, 132, 0, { wf: 20, lf: 30, door: 120, win: 1 }], ['24 ft by 36 ft', 288, 432, 144, 0, { wf: 24, lf: 36, door: 132, win: 2 }], ['30 ft by 40 ft', 360, 480, 156, 0, { wf: 30, lf: 40, door: 144, win: 2 }], ['36 ft by 48 ft', 432, 576, 168, 0, { wf: 36, lf: 48, door: 168, win: 3 }], ['40 ft by 60 ft', 480, 720, 180, 0, { wf: 40, lf: 60, door: 180, win: 3 }], ['50 ft by 80 ft', 600, 960, 204, 0, { wf: 50, lf: 80, door: 216, win: 4 }] ] });

/** Harvest bins: a grid of slatted pallet bins, each with a bearer base, deck, four slatted sides and corner posts, stacked in levels. */
function harvestBins(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, nx = v.nx, ny = v.ny, lv = v.lv, bw = W / nx, bd = D / ny, bh = (H - 110) / lv, ns = 5;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x0 = X0 + bw * i + 8, x1 = X0 + bw * (i + 1) - 8, y0 = YF + bd * j + 8, y1 = YF + bd * (j + 1) - 8;
    for (let k = 0; k < 8; k++) a.box(x0, y0 + (y1 - y0 - 70) * k / 7, Z0 + 90, x1, y0 + (y1 - y0 - 70) * k / 7 + 70, Z0 + 106);
    for (const s of [0, 1]) a.box(s ? x1 - 70 : x0, y0, Z0, s ? x1 : x0 + 70, y0 + 70, Z0 + 90);
    for (const f of [0.1, 0.5, 0.9]) a.box(x0 + 40, y0 + (y1 - y0 - 120) * (f - 0.1) / 0.8 - 0, Z0, x1 - 40, y0 + (y1 - y0 - 120) * (f - 0.1) / 0.8 + 120, Z0 + 90);
    for (let L = 0; L < lv; L++) {
      const z0 = Z0 + 106 + (bh - 16 / lv) * L, z1 = z0 + bh - 6;
      a.box(x0, y0, z0, x1, y1, z0 + 18);
      for (const [px, py] of [[x0, y0], [x1 - 40, y0], [x0, y1 - 40], [x1 - 40, y1 - 40]]) a.box(px, py, z0, px + 40, py + 40, z1);
      for (let k = 0; k < ns; k++) { const z = z0 + 18 + (z1 - z0 - 60) * k / (ns - 1); a.box(x0, y0, z, x1, y0 + 18, z + 40); a.box(x0, y1 - 18, z, x1, y1, z + 40); a.box(x0, y0, z, x0 + 18, y1, z + 40); a.box(x1 - 18, y0, z, x1, y1, z + 40); }
    }
    const zt = Z0 + 106 + (bh - 16 / lv) * (lv - 1) + bh - 6; a.box(x0 - 6, y0 - 6, zt - 4, x1 + 6, y0 + 22, zt + 14); a.box(x0 - 6, y1 - 22, zt - 4, x1 + 6, y1 + 6, zt + 14); a.box(x0 - 6, y0 + 22, zt - 4, x0 + 22, y1 - 22, zt + 14); a.box(x1 - 22, y0 + 22, zt - 4, x1 + 6, y1 - 22, zt + 14);
    for (const [px, py] of [[x0, y0], [x1 - 70, y0], [x0, y1 - 70], [x1 - 70, y1 - 70]]) a.box(px, py, Z0 + 90, px + 70, py + 70, Z0 + 106);
    a.rect(x0, y0, x1, y1, 'EQUIP-DETAIL');
  }
  a.outline();
  a.log('Added ' + nx * ny * lv + ' slatted harvest bins (' + nx + ' by ' + ny + ', ' + lv + ' high), each with a bearer base, deck, four slatted sides and corner posts (plan and 3D).');
}
const harvestBinStacks = fam({ cat: 'agriculture/buildings', title: 'Generic slatted harvest bin stack', desc: (v) => `Stack of slatted harvest bins, ${v.nx} by ${v.ny}, ${v.lv} high: each bin has a bearer base, a deck, four slatted sides and corner posts.`, build: harvestBins, vs: [
  ['1 bin', 46, 40, 46, 0, { nx: 1, ny: 1, lv: 1 }], ['2 bins, 2 high', 46, 40, 82, 0, { nx: 1, ny: 1, lv: 2 }], ['4 bins, 2 by 2', 92, 80, 46, 0, { nx: 2, ny: 2, lv: 1 }], ['8 bins, 2 by 2, 2 high', 92, 80, 82, 0, { nx: 2, ny: 2, lv: 2 }], ['12 bins, 2 by 3, 2 high', 92, 120, 82, 0, { nx: 2, ny: 3, lv: 2 }], ['18 bins, 3 by 3, 2 high', 138, 120, 82, 0, { nx: 3, ny: 3, lv: 2 }] ] });

/** Stable block: a row of loose boxes with partition walls, half doors with grilles, a roof sloping to the front with an overhang, hay racks and tie rings. */
function stableBlock(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, n = v.n, bw = (W - 120) / n, fy = YF + D * 0.12, hf = Z0 + H * 0.72, hb = Z0 + H * 0.9, x0 = X0 + 60;
  a.box(X0, YF + 10, Z0, X1, YB, Z0 + 30);
  a.box(X0 + 20, YB - 90, Z0 + 30, X1 - 20, YB, hb); for (const s of [-1, 1]) a.box(s < 0 ? X0 + 20 : X1 - 20 - 90, fy, Z0 + 30, s < 0 ? X0 + 110 : X1 - 20, YB, hb - 40);
  for (let i = 0; i <= n; i++) { const x = x0 + bw * i; if (i > 0 && i < n) a.box(x - 25, fy + 100, Z0 + 30, x + 25, YB - 90, Z0 + H * 0.62); a.box(x - 60, fy, Z0 + 30, x + 60, fy + 120, hf + 20); }
  for (let i = 0; i < n; i++) {
    const xa = x0 + bw * i + 60, xb = x0 + bw * (i + 1) - 60, yf = fy + 30;
    a.box(xa, yf, Z0 + 30, xb, yf + 40, Z0 + H * 0.4); a.frame(xa, Z0 + H * 0.4, xb, hf - 10, yf, yf + 40, 36);
    for (let k = 1; k < 5; k++) { const x = xa + (xb - xa) * k / 5; a.tube([[x, yf + 20, Z0 + H * 0.4 + 30], [x, yf + 20, hf - 20]], [8, 8], 5); }
    a.box(xb - 80, yf - 10, Z0 + H * 0.52, xb - 30, yf + 20, Z0 + H * 0.58);
    const hx = (xa + xb) / 2; a.box(hx - 260, YB - 200, Z0 + H * 0.5, hx + 260, YB - 90, Z0 + H * 0.52); for (let k = 0; k < 5; k++) { const x = hx - 240 + 120 * k; a.box(x - 8, YB - 200, Z0 + H * 0.52, x + 8, YB - 92, Z0 + H * 0.74); }
    a.cyl(hx + 340, YB - 94, Z0 + H * 0.56, Z0 + H * 0.56 + 8, 30, 8);
    a.rect(xa, yf, xb, yf + 40, 'EQUIP-DETAIL'); a.line(x0 + bw * i + 60, fy + 100, x0 + bw * i + 60, YB - 90, 'EQUIP-DETAIL');
    a.arc(xa, yf, xb - xa, 0, 90, 'EQUIP-SWING');
  }
  a.box(x0 - 60, fy, hf + 20, x0 + bw * n + 60, fy + 120, hf + 100);
  slabYZ(a, YB, hb - 20, YF + 10, hf + 10, 40, X0 + 6, X1 - 6);
  a.rect(X0 + 20, fy, X1 - 20, YB, 'EQUIP'); a.outline();
  a.log('Added ' + n + ' loose boxes with partition walls, half doors with grilles and bolts, hay racks and tie rings, front posts and header, and the roof sloping to the front (plan and 3D).');
}
const stableBlocks = fam({ cat: 'agriculture/buildings', title: 'Generic stable block row', desc: (v) => `Stable block row of ${v.n} loose boxes: partition walls, half doors with grilles and bolts, hay racks and tie rings, front posts and header, and a roof sloping to the front over the door line.`, build: stableBlock, vs: [
  ['2 boxes', 288, 180, 114, 0, { n: 2 }], ['3 boxes', 420, 180, 114, 0, { n: 3 }], ['4 boxes', 552, 180, 114, 0, { n: 4 }], ['6 boxes', 816, 180, 114, 0, { n: 6 }], ['8 boxes', 1080, 180, 114, 0, { n: 8 }] ] });

// ============================================================================================ livestock
/** Bulk milk tank: a horizontal stainless oval barrel on legs with agitator motor, manway, outlet valve and control panel, or a vertical silo tank with a dome, ladder and legs. */
function milkTank(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a;
  if (v.vert) {
    const r = W * 0.42, zb = Z0 + H * 0.18, zt = Z0 + H * 0.86, yc = (YF + YB) / 2 - 20;
    for (const k of [0, 1, 2, 3]) { const th = k * PI / 2 + PI / 4; a.tube([[cx + m.cos(th) * r * 0.8, yc + m.sin(th) * r * 0.8, Z0], [cx + m.cos(th) * r * 0.8, yc + m.sin(th) * r * 0.8, zb + 40]], [24, 24], 8); }
    a.cone(cx, yc, zb - 40, zb + 40, r * 0.25, r, 22); a.cyl(cx, yc, zb + 40, zt, r, 28);
    a.ell(cx, yc, zt, r, r, H * 0.1, 22, 8);
    for (const z of [zb + (zt - zb) * 0.33, zb + (zt - zb) * 0.66]) a.cyl(cx, yc, z - 8, z + 8, r + 10, 28);
    a.cyl(cx, yc, zt + H * 0.08, zt + H * 0.13, 150, 12); a.box(cx - 120, yc - 120, zt + H * 0.13, cx + 120, yc + 120, zt + H * 0.2);
    a.cyl(cx + r * 0.4, yc, zt + H * 0.06, zt + H * 0.1, 60, 10);
    a.tube([[cx, yc - r, zb - 20], [cx, YF + 30, zb - 30], [cx, YF + 20, zb - 100]], [40, 36, 32], 8); a.box(cx + r * 0.5, YF + 40, zb + 120, cx + r * 0.5 + 220, YF + 120, zb + 420);
    ladder(a, cx - r * 0.55, yc + r + 2, Z0 + 60, yc + r + 2, zt, 320, 6);
    a.circ(cx, yc, r, 'EQUIP'); a.circ(cx, yc, r * 0.25, 'EQUIP-DETAIL'); a.rect(cx + r * 0.5, YF + 40, cx + r * 0.5 + 220, YF + 120, 'EQUIP-DETAIL');
  } else {
    const rt = m.min(W * 0.46, H * 0.3), zc = Z0 + H * 0.3 + rt * 0.9, y0 = YF + D * 0.1, y1 = YB - 20;
    a.ycyl(y0 + rt * 0.5, y1 - rt * 0.4, cx, zc, rt, 28); a.ell(cx, y0 + rt * 0.5, zc, rt * 0.9, rt * 0.6, rt * 0.97, 22, 10); a.ell(cx, y1 - rt * 0.4, zc, rt * 0.9, rt * 0.5, rt * 0.97, 22, 10);
    for (let i = 1; i < 5; i++) { const y = y0 + (y1 - y0) * i / 5; a.ycyl(y - 8, y + 8, cx, zc, rt + 10, 28); }
    for (const [x, y] of [[-1, 0.2], [1, 0.2], [-1, 0.85], [1, 0.85]]) { const xx = cx + x * rt * 0.6, yy = y0 + (y1 - y0) * y; a.cyl(xx, yy, Z0, zc - rt * 0.8, 36, 8); a.box(xx - 60, yy - 60, Z0, xx + 60, yy + 60, Z0 + 20); }
    a.box(cx - rt * 0.5, y0 + 40, zc - rt - 40, cx + rt * 0.5, y1 - 40, zc - rt * 0.4);
    a.cyl(cx, y0 + (y1 - y0) * 0.35, zc + rt - 10, zc + rt + 70, 160, 14); a.cyl(cx, y0 + (y1 - y0) * 0.35, zc + rt + 70, zc + rt + 90, 175, 14);
    a.box(cx - 130, y0 + (y1 - y0) * 0.72 - 120, zc + rt - 20, cx + 130, y0 + (y1 - y0) * 0.72 + 120, zc + rt + 190); a.cyl(cx, y0 + (y1 - y0) * 0.72, zc + rt + 190, zc + rt + 330, 40, 8);
    a.tube([[cx, y0 + rt * 0.3, zc - rt * 0.7], [cx, YF + 20, zc - rt * 0.8], [cx, YF + 8, zc - rt * 1.0]], [40, 36, 32], 8);
    a.box(cx + rt * 0.35, YF + 20, zc - rt * 0.1, cx + rt * 0.35 + 220, y0 + 80, zc + rt * 0.5);
    a.rect(cx - rt, y0 + rt * 0.5, cx + rt, y1 - rt * 0.4, 'EQUIP'); a.circ(cx, y0 + (y1 - y0) * 0.35, 160, 'EQUIP-DETAIL'); a.rect(cx - 130, y0 + (y1 - y0) * 0.72 - 120, cx + 130, y0 + (y1 - y0) * 0.72 + 120, 'EQUIP-DETAIL');
  }
  a.outline();
  a.log('Added the ' + (v.vert ? 'vertical stainless tank with a conical bottom, dome top, rings, four legs, ladder, manway, agitator motor, outlet and control panel' : 'horizontal stainless barrel with domed ends and rings, four legs on pads, a cooling unit under, manway, agitator motor, outlet valve and control panel') + ' (plan and 3D).');
}
const milkTanks = fam({ cat: 'agriculture/livestock', title: 'Generic bulk milk cooling tank', desc: (v) => `${v.vert ? 'Vertical' : 'Horizontal'} bulk milk cooling tank, ${v.gal} gallon: ${v.vert ? 'a vertical stainless tank with a conical bottom, dome top, ladder and legs' : 'a stainless barrel with domed ends and rings on four legs with a cooling unit under'}, a manway, agitator motor, outlet valve and control panel.`, build: milkTank, vs: [
  ['horizontal, 250 gallon', 54, 90, 62, 0, { gal: 250, vert: false }], ['horizontal, 500 gallon', 66, 110, 70, 0, { gal: 500, vert: false }], ['horizontal, 1,000 gallon', 78, 136, 78, 0, { gal: 1000, vert: false }], ['horizontal, 2,000 gallon', 90, 172, 86, 0, { gal: 2000, vert: false }], ['vertical, 2,500 gallon', 84, 84, 130, 0, { gal: 2500, vert: true }], ['vertical, 5,000 gallon', 104, 104, 160, 0, { gal: 5000, vert: true }] ] });

/** Sheep handling race: a narrow race between boarded sides with a floor, a funnel at the entry and a three-way drafting gate at the exit. */
function sheepRace(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, rw = 300, ry0 = YF + D * 0.2, ry1 = YB - D * 0.28, fz = Z0 + 30;
  a.box(cx - rw / 2 - 40, ry0, Z0, cx + rw / 2 + 40, ry1, fz);
  for (const s of [-1, 1]) { const x = cx + s * (rw / 2 + 20); a.box(x - 20, ry0, fz, x + 20, ry1, Z0 + H * 0.72); for (let k = 0; k <= 5; k++) { const y = ry0 + (ry1 - ry0) * k / 5; a.box(x - 40, y - 30, Z0, x + 40, y + 30, Z0 + H); } a.tube([[x, ry0, Z0 + H], [x, ry1, Z0 + H]], [22, 22], 6); a.line(x, ry0, x, ry1, 'EQUIP-DETAIL'); }
  for (const s of [-1, 1]) { const xe = cx + s * W * 0.46, xi = cx + s * (rw / 2 + 20); for (const z of [fz + 150, Z0 + H * 0.45, Z0 + H * 0.9]) a.tube([[xi, ry1, z], [xe, YB - 30, z]], [16, 16], 6); a.box(xe - 40, YB - 70, Z0, xe + 40, YB - 10, Z0 + H); a.line(xi, ry1, xe, YB - 30, 'EQUIP-DETAIL'); }
  a.tube([[cx, ry1, Z0 + H], [cx, ry1 - 80, Z0 + H + 0]], [22, 22], 6);
  a.box(cx + rw / 2 + 60, ry1 - 260, Z0 + H * 0.55, cx + rw / 2 + 360, ry1 - 220, Z0 + H * 0.56);
  const px = cx, py = ry0, lenG = W * 0.3;
  for (const ang of [-0.65, 0, 0.65]) { const ex = px + m.sin(ang) * lenG, ey = py - m.cos(ang) * lenG; for (const z of [fz + 120, Z0 + H * 0.4, Z0 + H * 0.78]) a.tube([[px, py, z], [ex, ey, z]], [12, 12], 5); a.tube([[ex, ey, fz], [ex, ey, Z0 + H * 0.78]], [12, 12], 5); a.line(px, py, ex, ey, 'EQUIP-DETAIL'); a.arc(px, py, lenG, -90 + ang * 57.3 - 20, -90 + ang * 57.3 + 20, 'EQUIP-SWING'); }
  a.cyl(px, py, Z0, Z0 + H, 30, 8);
  for (const s of [-1, 1]) { const x = cx + s * (rw / 2 + 20); a.tube([[x, ry0 - 10, Z0 + H * 0.2], [x + s * 200, YF + D * 0.1, Z0 + H * 0.2]], [14, 14], 5); a.tube([[x, ry0 - 10, Z0 + H * 0.65], [x + s * 200, YF + D * 0.1, Z0 + H * 0.65]], [14, 14], 5); }
  a.rect(cx - rw / 2 - 40, ry0, cx + rw / 2 + 40, ry1, 'EQUIP'); a.outline();
  a.log('Added the boarded race sides with posts and a top rail, the floor, a funnel of rails at the entry, a three-way drafting gate with leaves at the exit and wing rails (plan and 3D).');
}
const sheepRaces = fam({ cat: 'agriculture/livestock', title: 'Generic sheep race with drafting gate', desc: (v) => `Sheep handling race, ${v.ft} ft long: boarded sides with posts and a top rail, a floor, a funnel of rails at the entry and a three-way drafting gate at the exit.`, build: sheepRace, vs: [
  ['10 ft', 76, 168, 42, 0, { ft: 10 }], ['16 ft', 84, 240, 42, 0, { ft: 16 }], ['24 ft', 92, 340, 44, 0, { ft: 24 }], ['32 ft', 100, 440, 44, 0, { ft: 32 }] ] });

/** Dry pig feeder: a tapered hopper with a hinged lid over a trough with feeding spaces separated by hoop dividers, on a skid base. */
function pigFeeder(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, n = v.n, ty0 = YF + D * 0.28, tz = Z0 + H * 0.22, hz = Z0 + H * 0.72;
  a.box(X0 + 20, YF + 10, Z0, X1 - 20, ty0 + 20, Z0 + 20); a.box(X0 + 20, YB - 40, Z0, X1 - 20, YB - 10, Z0 + 20);
  a.box(X0 + 20, YF + 10, Z0 + 20, X1 - 20, YF + 40, tz); a.box(X0 + 20, ty0 - 10, Z0 + 20, X1 - 20, ty0 + 20, tz + 30);
  for (const s of [-1, 1]) a.box(s < 0 ? X0 + 20 : X1 - 50, YF + 10, Z0 + 20, s < 0 ? X0 + 50 : X1 - 20, ty0 + 20, tz + 30);
  a.box(X0 + 50, YF + 40, Z0 + 20, X1 - 50, ty0 - 10, Z0 + 60);
  for (let i = 1; i < n; i++) { const x = X0 + 20 + (W - 40) * i / n; a.tube([[x, YF + 24, tz + 20], [x, YF + (ty0 - YF) * 0.5, tz + H * 0.2], [x, ty0 + 4, tz + 8]], [12, 12, 12], 5); a.line(x, YF + 24, x, ty0, 'EQUIP-DETAIL'); }
  prismY(a, [[X0 + 30, hz], [X1 - 30, hz], [X1 - 90, tz + 60], [X0 + 90, tz + 60]], ty0, YB - 20);
  for (const [y0, y1] of [[ty0 - 4, ty0 + 14], [YB - 34, YB - 16]]) a.box(X0 + 20, y0, tz + 40, X1 - 20, y1, hz + 20);
  a.box(X0 + 20, ty0 + 14, hz, X0 + 40, YB - 20, hz + 20); a.box(X1 - 40, ty0 + 14, hz, X1 - 20, YB - 20, hz + 20);
  prismY(a, [[X0 + 20, hz + 20], [X1 - 20, hz + 20], [X1 - 60, Z0 + H], [X0 + 60, Z0 + H]], ty0 + 14, YB - 30);
  a.tube([[X0 + 40, ty0 + 16, hz + 24], [X1 - 40, ty0 + 16, hz + 24]], [10, 10], 6);
  for (let i = 0; i < n; i++) { const x = X0 + 20 + (W - 40) * (i + 0.5) / n; a.box(x - 60, ty0 + 20, tz - 10, x + 60, ty0 + 100, tz + 40); }
  a.tube([[cx, ty0 + 14, hz - 30], [cx, ty0 + 90, hz - 160]], [10, 10], 5);
  for (const s of [-1, 1]) for (const f of [0.25, 0.75]) { a.cyl(cx + s * (W / 2 - 40), ty0 + (YB - 20 - ty0) * f, hz - 10, hz + 30, 12, 8); a.cyl(cx + s * (W / 2 - 40), YF + 25, tz - 20, tz + 10, 10, 8); }
  for (let k = 1; k < 5; k++) { const x = X0 + 60 + (W - 120) * k / 5; a.box(x - 6, ty0 + 14, hz + 20, x + 6, YB - 30, Z0 + H - 20); }
  for (const x of [X0 + 70, X1 - 70]) { a.cyl(x, ty0 + 16, hz + 24, hz + 60, 16, 10); a.box(x - 40, ty0 + 10, hz + 14, x + 40, ty0 + 26, hz + 34); }
  a.tube([[cx - 60, YB - 24, Z0 + H - 10], [cx - 60, YB - 90, Z0 + H + 0], [cx + 60, YB - 90, Z0 + H + 0], [cx + 60, YB - 24, Z0 + H - 10]], [8, 8, 8, 8], 8);
  a.cyl(cx, YF + 80, tz - 30, tz + 6, 22, 12); a.box(X0 + 20, YB - 40, Z0 + 20, X0 + 40, YB - 10, Z0 + 120); a.box(X1 - 40, YB - 40, Z0 + 20, X1 - 20, YB - 10, Z0 + 120);
  a.rect(X0 + 20, YF + 10, X1 - 20, ty0 + 20, 'EQUIP'); a.rect(X0 + 30, ty0, X1 - 30, YB - 20, 'EQUIP-DETAIL'); a.line(cx, ty0, cx, YB - 20, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the skid base, the trough with ' + n + ' feeding spaces on hoop dividers, the tapered hopper with a hinged lid and the adjustment rod (plan and 3D).');
}
const pigFeeders = fam({ cat: 'agriculture/livestock', title: 'Generic dry pig hopper feeder', desc: (v) => `Dry pig hopper feeder, ${v.n} feeding spaces: a skid base, a trough with hoop dividers, a tapered hopper with a hinged lid and an adjustment rod.`, build: pigFeeder, vs: [
  ['2 spaces', 28, 26, 44, 0, { n: 2 }], ['4 spaces', 44, 28, 46, 0, { n: 4 }], ['6 spaces', 62, 30, 48, 0, { n: 6 }], ['8 spaces', 80, 32, 50, 0, { n: 8 }], ['10 spaces', 98, 34, 52, 0, { n: 10 }] ] });

/** Rotating cattle brush: a motor housing on a swing arm carrying a vertical bristle drum with rings of bristles, on a wall plate or a post. */
function cattleBrush(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, n = v.n, bz1 = Z0 + H * 0.78, bz0 = Z0 + H * 0.2;
  const unit = (x, y) => {
    a.cyl(x, y, bz0 - 30, bz1 + 30, 40, 10);
    for (let k = 0; k < 10; k++) { const z = bz0 + (bz1 - bz0) * k / 9; a.cyl(x, y, z - 18, z + 18, 125, 14); }
    a.cyl(x, y, bz1 + 30, bz1 + 90, 90, 12); a.cyl(x, y, bz0 - 70, bz0 - 30, 70, 12); a.circ(x, y, 125, 'EQUIP-DETAIL'); a.circ(x, y, 40, 'EQUIP-DETAIL');
  };
  const wy = YB - 70, ux = n === 2 ? [cx - W * 0.24, cx + W * 0.24] : [cx];
  if (v.post) { for (const s of n === 2 ? [-1, 1] : [0]) { a.cyl(cx + s * W * 0.0, YB - 100, Z0, Z0 + H, 60, 10); } a.box(cx - 150, YB - 160, Z0, cx + 150, YB - 40, Z0 + 30); a.rect(cx - 150, YB - 160, cx + 150, YB - 40, 'EQUIP-DETAIL'); }
  else a.box(cx - W * 0.4, wy, Z0 + H * 0.15, cx + W * 0.4, wy + 50, Z0 + H * 0.92);
  for (const x of ux) { unit(x, YF + D * 0.45); a.box(x - 90, YF + D * 0.45 - 90, bz1 + 90, x + 90, YF + D * 0.45 + 90, bz1 + 190); }
  a.tube([[cx, YB - 100, bz1 + 130], [ux[0], YF + D * 0.45, bz1 + 130]], [26, 26], 8);
  if (n === 2) a.tube([[cx, YB - 100, bz1 + 130], [ux[1], YF + D * 0.45, bz1 + 130]], [26, 26], 8);
  a.tube([[cx, YB - 100, bz0 - 50], [ux[0], YF + D * 0.45, bz0 - 50]], [18, 18], 8); if (n === 2) a.tube([[cx, YB - 100, bz0 - 50], [ux[1], YF + D * 0.45, bz0 - 50]], [18, 18], 8);
  a.line(cx, YB - 100, ux[0], YF + D * 0.45, 'EQUIP-DETAIL'); if (n === 2) a.line(cx, YB - 100, ux[1], YF + D * 0.45, 'EQUIP-DETAIL'); a.outline();
  a.log('Added ' + (n === 2 ? 'two bristle drums' : 'the bristle drum') + ' with ten rings of bristles, motor housing, swing arms and braces, on ' + (v.post ? 'a post with a base plate' : 'a wall plate') + ' (plan and 3D).');
}
const cattleBrushes = fam({ cat: 'agriculture/livestock', title: 'Generic rotating cattle brush', desc: (v) => `Rotating cattle brush, ${v.label}: ${v.n === 2 ? 'two vertical bristle drums' : 'a vertical bristle drum'} with ten rings of bristles, motor housing, swing arms and braces on ${v.post ? 'a post with a base plate' : 'a wall plate'}.`, build: cattleBrush, vs: [
  ['single, wall mounted', 34, 36, 62, 0, { n: 1, post: false }], ['single, on post', 34, 38, 64, 0, { n: 1, post: true }], ['twin, on post', 60, 38, 64, 0, { n: 2, post: true }] ] });

/** Horse walker: a central column with a motor head, radial arms hung on rods with partition panels, and a ring fence of posts and rails. */
function horseWalker(a, v) {
  const { X0, X1, YF, YB, Z0, cx, cy, W, D, H } = a, n = v.arms, R = W / 2 - 60, mz = Z0 + H * 0.88, az = Z0 + H * 0.82;
  a.cyl(cx, cy, Z0, mz, 70, 12); a.box(cx - 200, cy - 200, Z0, cx + 200, cy + 200, Z0 + 40); a.cyl(cx, cy, mz, mz + H * 0.08, 160, 16); a.box(cx - 120, cy - 120, mz + H * 0.08, cx + 120, cy + 120, Z0 + H);
  for (let k = 0; k < n; k++) {
    const th = (k / n) * 2 * PI, c = m.cos(th), s = m.sin(th), ex = cx + c * R * 0.86, ey = cy + s * R * 0.86;
    a.tube([[cx, cy, az], [ex, ey, az]], [22, 18], 6);
    a.tube([[cx, cy, mz + H * 0.07], [cx + c * R * 0.45, cy + s * R * 0.45, az + 20], [ex, ey, az + 10]], [12, 10, 10], 5);
    a.cyl(ex, ey, Z0 + H * 0.24, az, 20, 8);
    const th2 = th + PI / n * 0.0; for (let q = 0; q < 2; q++) { const rp = R * (0.5 + q * 0.34), px = cx + c * rp, py = cy + s * rp; a.tube([[px, py, az], [px, py, az - 100]], [10, 10], 5); a.box(px - 15, py - 15, Z0 + H * 0.24, px + 15, py + 15, az - 100 + 0); }
    a.line(cx, cy, ex, ey, 'EQUIP-DETAIL');
  }
  const np = n * 3; for (let k = 0; k < np; k++) { const t0 = (k / np) * 2 * PI, t1 = ((k + 1) / np) * 2 * PI, rr = R + 20; a.cyl(cx + m.cos(t0) * rr, cy + m.sin(t0) * rr, Z0, Z0 + H * 0.36, 22, 6); for (const z of [Z0 + H * 0.12, Z0 + H * 0.24, Z0 + H * 0.34]) a.tube([[cx + m.cos(t0) * rr, cy + m.sin(t0) * rr, z], [cx + m.cos(t1) * rr, cy + m.sin(t1) * rr, z]], [10, 10], 5); }
  a.circ(cx, cy, R + 20, 'EQUIP'); a.circ(cx, cy, 160, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the central column with a motor head, ' + n + ' radial arms hung on rods with partition bars, and the ring fence of posts and rails (plan and 3D).');
}
const horseWalkers = fam({ cat: 'agriculture/livestock', title: 'Generic covered horse walker', desc: (v) => `Horse walker, ${v.ft} ft across: a central column with a motor head, ${v.arms} radial arms hung on rods with partition bars, and a ring fence of posts and rails.`, build: horseWalker, vs: [
  ['4 arms, 30 ft', 360, 360, 150, 0, { ft: 30, arms: 4 }], ['4 arms, 40 ft', 480, 480, 156, 0, { ft: 40, arms: 4 }], ['5 arms, 50 ft', 600, 600, 162, 0, { ft: 50, arms: 5 }], ['6 arms, 60 ft', 720, 720, 168, 0, { ft: 60, arms: 6 }] ] });

/** Round pen: a ring of rail panels on posts with a kick board, a gate panel with hinges and latch, and a sand footing. */
function roundPen(a, v) {
  const { X0, X1, YF, YB, Z0, cx, cy, W, D, H } = a, R = W / 2 - 40, n = v.panels, gp = 0;
  a.cyl(cx, cy, Z0, Z0 + 8, R + 20, 36);
  for (let k = 0; k < n; k++) {
    const t0 = (k / n) * 2 * PI + 0.0, t1 = ((k + 1) / n) * 2 * PI, P = (t) => [cx + m.cos(t) * R, cy + m.sin(t) * R];
    const [x0, y0] = P(t0), [x1, y1] = P(t1); a.tube([[x0, y0, Z0 + 8], [x0, y0, Z0 + H]], [22, 22], 8);
    for (let q = 0; q < 5; q++) { const z = Z0 + H * (0.3 + 0.17 * q); a.tube([[x0, y0, z], [x1, y1, z]], [10, 10], 5); }
    a.tube([[x0, y0, Z0 + 20], [x1, y1, Z0 + 20]], [24, 24], 6);
    if (k === gp) { for (const [bx, by] of [[x0, y0], [x1, y1]]) a.box(bx - 40, by - 40, Z0 + 8, bx + 40, by + 40, Z0 + H + 10); a.tube([[x0, y0, Z0 + H * 0.3], [x1, y1, Z0 + H * 0.3]], [14, 14], 5); a.tube([[x0, y0, Z0 + H * 0.2], [x1, y1, Z0 + H * 0.8]], [8, 8], 4); a.tube([[x0, y0, Z0 + H * 0.8], [x1, y1, Z0 + H * 0.2]], [8, 8], 4); }
    a.line(x0, y0, x1, y1, 'EQUIP-DETAIL');
  }
  a.circ(cx, cy, R, 'EQUIP'); a.circ(cx, cy, R + 20, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the ring of ' + n + ' five-rail panels on round posts with a kick board, a braced gate panel with latch posts and the sand footing disc (plan and 3D).');
}
const roundPens = fam({ cat: 'agriculture/livestock', title: 'Generic horse round pen', desc: (v) => `Horse round pen, ${v.ft} ft across: a ring of ${v.panels} five-rail panels on round posts with a kick board, a braced gate panel and a sand footing disc.`, build: roundPen, vs: [
  ['40 ft', 480, 480, 66, 0, { ft: 40, panels: 10 }], ['50 ft', 600, 600, 66, 0, { ft: 50, panels: 13 }], ['60 ft', 720, 720, 66, 0, { ft: 60, panels: 15 }], ['70 ft', 840, 840, 66, 0, { ft: 70, panels: 18 }], ['80 ft', 960, 960, 66, 0, { ft: 80, panels: 20 }] ] });

/** Poultry nest box bank: a framed bank of nest compartments in tiers with dividers, perch rails, sloped floors, an egg tray and a sloped roof on legs. */
function nestBank(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, c = v.cols, t = v.tiers, lg = H * 0.3, bh = (H - lg - 60) / t, cw = (W - 60) / c, dz = Z0 + lg;
  for (const x of [X0 + 20, X1 - 20]) for (const y of [YF + 20, YB - 20]) a.box(x - 20, y - 20, Z0, x + 20, y + 20, dz);
  a.box(X0, YF, dz - 30, X1, YB, dz); a.box(X0, YB - 20, dz, X1, YB, Z0 + H - 40);
  for (let j = 0; j <= t; j++) { const z = dz + bh * j; slabYZ(a, YB - 20, z + 20, YF + D * 0.35, z, 14, X0, X1); }
  for (let i = 0; i <= c; i++) { const x = X0 + 30 + cw * i; a.box(x - 8, YF + D * 0.35, dz, x + 8, YB - 20, dz + bh * t); }
  for (let j = 0; j < t; j++) { const z = dz + bh * j; a.tube([[X0 + 20, YF + D * 0.28, z + 40], [X1 - 20, YF + D * 0.28, z + 40]], [10, 10], 6); a.box(X0 + 20, YF + D * 0.33, z + 60, X1 - 20, YF + D * 0.35, z + 90); for (let i = 0; i < c; i++) { const x = X0 + 30 + cw * (i + 0.5); a.tube([[x, YF + D * 0.28, z + 40], [x, YF + D * 0.35, z + 30]], [6, 6], 4); } a.line(X0, YF + D * 0.35, X1, YF + D * 0.35, 'EQUIP-DETAIL'); }
  for (let j = 0; j < t; j++) { const z = dz + bh * j; for (let i = 0; i < c; i++) { const x = X0 + 30 + cw * (i + 0.5); a.box(x - cw * 0.45, YF + D * 0.33, z + 14, x + cw * 0.45, YF + D * 0.35 + 4, z + 70); a.cyl(x, YB - D * 0.3, z + 14, z + 40, cw * 0.28, 12); a.xcyl(x - cw * 0.4, x + cw * 0.4, YF + D * 0.28, z + 52, 6, 6); } }
  for (const x of [X0 + 20, X1 - 20]) { a.tube([[x, YF + 20, dz - 10], [x, YB - 20, dz - 10]], [10, 10], 6); a.tube([[x, YF + 20, Z0 + lg * 0.5], [x, YB - 20, Z0 + lg * 0.5]], [10, 10], 6); }
  for (const y of [YF + 20, YB - 20]) a.tube([[X0 + 20, y, Z0 + lg * 0.5], [X1 - 20, y, Z0 + lg * 0.5]], [10, 10], 6);
  slabYZ(a, YB - 10, Z0 + H - 40, YF + 20, Z0 + H - 90, 26, X0 - 0, X1);
  a.box(X0, YF, dz - 20, X1, YF + 60, dz + 14); a.rect(X0, YF, X1, YB, 'EQUIP');
  for (let i = 1; i < c; i++) { const x = X0 + 30 + cw * i; a.line(x, YF + D * 0.35, x, YB - 20, 'EQUIP-DETAIL'); } a.rect(X0, YF, X1, YF + 60, 'EQUIP-DETAIL'); a.outline();
  a.log('Added ' + c * t + ' nest compartments in ' + t + ' tier' + (t > 1 ? 's' : '') + ' with dividers, perch rails, sloped floors with an egg tray lip, the back panel, sloped roof and four legs (plan and 3D).');
}
const nestBanks = fam({ cat: 'agriculture/livestock', title: 'Generic poultry nest box bank', desc: (v) => `Poultry nest box bank, ${v.cols * v.tiers} nests: ${v.tiers} tier${v.tiers > 1 ? 's' : ''} of ${v.cols} compartments with dividers, perch rails, sloped floors with an egg tray lip, a back panel, sloped roof and four legs.`, build: nestBank, vs: [
  ['4 nests, 1 tier', 54, 20, 36, 0, { cols: 4, tiers: 1 }], ['6 nests, 2 tiers', 38, 20, 44, 0, { cols: 3, tiers: 2 }], ['8 nests, 2 tiers', 50, 20, 44, 0, { cols: 4, tiers: 2 }], ['12 nests, 2 tiers', 74, 20, 44, 0, { cols: 6, tiers: 2 }], ['18 nests, 3 tiers', 74, 20, 62, 0, { cols: 6, tiers: 3 }] ] });

/** Field shelter: a three-sided timber shelter on skid runners with a mono-pitch roof, boarded back and sides, a kick rail and a hay rack. */
function fieldShelter(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, hl = Z0 + H * 0.78, hh = Z0 + H, sk = 140, post = 90;
  for (const f of [0.1, 0.9]) a.box(X0 + W * f - 60, YF, Z0, X0 + W * f + 60, YB, Z0 + sk);
  a.box(X0 + 30, YF + 20, Z0 + sk - 20, X1 - 30, YB - 10, Z0 + sk + 20);
  for (const [x, y, z1] of [[X0 + 60, YF + 70, hl], [X1 - 60, YF + 70, hh - 80 + 0], [X0 + 60, YB - 40, hl + 40], [X1 - 60, YB - 40, hh - 40]]) a.box(x - post / 2, y - post / 2, Z0 + sk, x + post / 2, y + post / 2, z1);
  a.box(X0 + 30, YB - 60, Z0 + sk + 20, X1 - 30, YB - 20, hh - 40); for (let k = 1; k < 8; k++) { const x = X0 + 30 + (W - 60) * k / 8; a.box(x - 3, YB - 62, Z0 + sk + 20, x + 3, YB - 18, hh - 40); }
  for (const s of [-1, 1]) { const x = s < 0 ? X0 + 30 : X1 - 30 - 40; prismX(a, [[YB - 20, Z0 + sk + 20], [YF + D * 0.3, Z0 + sk + 20], [YF + D * 0.3, Z0 + (s < 0 ? H * 0.78 : H) - 70], [YB - 20, Z0 + (s < 0 ? H * 0.78 : H) - 40]], x, x + 40); }
  slabXZ(a, X0 + 6, hl - 30, X1 - 6, hh - 20, 40, YF + 6, YB - 4);
  a.box(X0 + 50, YF + 60, Z0 + sk + 300, X1 - 50, YF + 100, Z0 + sk + 340);
  const rz = Z0 + sk + 500; a.box(cx - W * 0.28, YB - 260, rz, cx + W * 0.28, YB - 60, rz + 40); for (let k = 0; k <= 6; k++) { const x = cx - W * 0.28 + W * 0.56 * k / 6; a.box(x - 8, YB - 260, rz, x + 8, YB - 62, rz + 380); }
  for (let k = 0; k < 9; k++) { const x = X0 + 30 + (W - 60) * (k + 0.5) / 9; a.box(x - 25, YF + 2, hl + (hh - hl) * (k + 0.5) / 9 - 15, x + 25, YB - 2, hl + (hh - hl) * (k + 0.5) / 9 + 40); }
  for (const s of [-1, 1]) for (let k = 1; k < 6; k++) { const x = s < 0 ? X0 + 25 : X1 - 25 - 20; a.box(x, YB - 20 - (YB - 20 - YF - D * 0.3) * k / 6 - 6, Z0 + sk + 20, x + 20, YB - 20 - (YB - 20 - YF - D * 0.3) * k / 6 + 6, Z0 + (s < 0 ? H * 0.78 : H) - 60); }
  for (const s of [-1, 1]) a.tube([[X0 + W * (s < 0 ? 0.0 : 1.0) + (s < 0 ? 60 : -60), YF + 70, Z0 + sk + 200], [X0 + W * (s < 0 ? 0.0 : 1.0) + (s < 0 ? 60 : -60), YF + D * 0.3, Z0 + sk + 500]], [14, 14], 6);
  a.cone(X1 - 300, YF + 200, Z0 + sk + 20, Z0 + sk + 300, 120, 170, 14); a.cyl(X1 - 300, YF + 200, Z0 + sk + 300, Z0 + sk + 330, 160, 14);
  for (const x of [X0 + 120, X1 - 120]) a.tube([[x, YB - 62, Z0 + sk + 20], [x + (x < cx ? 220 : -220), YB - 62, hh - 120]], [12, 12], 6);
  a.rect(X0 + 30, YF + 20, X1 - 30, YB - 10, 'EQUIP'); a.rect(cx - W * 0.28, YB - 260, cx + W * 0.28, YB - 60, 'EQUIP-DETAIL'); a.line(X0 + 30, YF + D * 0.3, X1 - 30, YF + D * 0.3, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the skid runners and floor frame, four posts, the boarded back and sloped side walls, the mono-pitch roof, a front kick rail and a hay rack (plan and 3D).');
}
const fieldShelters = fam({ cat: 'agriculture/livestock', title: 'Generic three-sided field shelter', desc: (v) => `Three-sided field shelter, ${v.wf} ft by ${v.lf} ft: skid runners with a floor frame, four posts, a boarded back and sloped side walls, a mono-pitch roof, a front kick rail and a hay rack.`, build: fieldShelter, vs: [
  ['10 ft by 10 ft', 120, 120, 96, 0, { wf: 10, lf: 10 }], ['12 ft by 12 ft', 144, 144, 100, 0, { wf: 12, lf: 12 }], ['12 ft by 24 ft', 144, 288, 104, 0, { wf: 12, lf: 24 }], ['16 ft by 24 ft', 192, 288, 108, 0, { wf: 16, lf: 24 }] ] });

/** Cattle grid: parallel bars on a frame in a shallow pit surround with end ramps, and wing fences with gate posts at both sides. */
function cattleGrid(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, gw = v.gw * IN, gx0 = cx - gw / 2, gx1 = cx + gw / 2, ps = H * 0.2, nb = m.round(D / 140);
  a.box(gx0 - 60, YF + 20, Z0, gx1 + 60, YB - 20, Z0 + 40);
  for (const s of [-1, 1]) a.box(s < 0 ? gx0 - 60 : gx1 + 20, YF + 20, Z0, s < 0 ? gx0 - 20 : gx1 + 60, YB - 20, Z0 + ps);
  for (const s of [-1, 1]) for (const f of [0.15, 0.5, 0.85]) a.box(cx + s * (gw / 2 - 90) - 40, YF + 20 + (D - 40) * f - 30, Z0 + 40, cx + s * (gw / 2 - 90) + 40, YF + 20 + (D - 40) * f + 30, Z0 + ps - 30);
  for (let k = 0; k < nb; k++) { const y = YF + 40 + (D - 80) * (k + 0.5) / nb; a.tube([[gx0 - 20, y, Z0 + ps], [gx1 + 20, y, Z0 + ps]], [34, 34], 8); a.line(gx0, y, gx1, y, 'EQUIP-DETAIL'); }
  prismX(a, [[YF, Z0], [YF + 140, Z0 + ps - 20], [YF + 140, Z0]], gx0 - 60, gx1 + 60); prismX(a, [[YB, Z0], [YB - 140, Z0 + ps - 20], [YB - 140, Z0]], gx0 - 60, gx1 + 60);
  for (const s of [-1, 1]) { const x = cx + s * (gw / 2 + 280), x2 = cx + s * (W / 2 - 40); a.tube([[x, YF + 30, Z0], [x, YF + 30, Z0 + H]], [30, 30], 8); a.tube([[x, YB - 30, Z0], [x, YB - 30, Z0 + H]], [30, 30], 8); for (const z of [Z0 + H * 0.45, Z0 + H * 0.7, Z0 + H * 0.95]) { a.tube([[x, YF + 30, z], [x2, YF + 30, z]], [12, 12], 5); a.tube([[x, YB - 30, z], [x2, YB - 30, z]], [12, 12], 5); } a.tube([[x2, YF + 30, Z0], [x2, YF + 30, Z0 + H]], [26, 26], 8); a.tube([[x2, YB - 30, Z0], [x2, YB - 30, Z0 + H]], [26, 26], 8); a.line(x, YF + 30, x2, YF + 30, 'EQUIP-DETAIL'); a.line(x, YB - 30, x2, YB - 30, 'EQUIP-DETAIL'); a.tube([[x, YF + 30, Z0 + H * 0.45], [x, YB - 30, Z0 + H * 0.45]], [12, 12], 5); }
  a.rect(gx0 - 60, YF + 20, gx1 + 60, YB - 20, 'EQUIP'); a.outline();
  a.log('Added the base frame with side kerbs, ' + nb + ' round cross bars on bearers, two end ramps and wing fences with gate posts on both sides (plan and 3D).');
}
const cattleGrids = fam({ cat: 'agriculture/livestock', title: 'Generic vehicle cattle grid', desc: (v) => `Vehicle cattle grid, ${v.gw} in clear width: a base frame with side kerbs, round cross bars on bearers, end ramps and wing fences with gate posts on both sides.`, build: cattleGrid, vs: [
  ['120 in clear width, 4 ft long', 216, 60, 44, 0, { gw: 120 }], ['144 in clear width, 6 ft long', 240, 78, 44, 0, { gw: 144 }], ['168 in clear width, 8 ft long', 264, 102, 44, 0, { gw: 168 }], ['192 in clear width, 10 ft long', 290, 126, 44, 0, { gw: 192 }] ] });

/** Step stile: a stepped timber crossing over a fence line, with posts, steps on both sides, a top platform and a hand rail. */
function stile(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, st = v.steps, sd = (D / 2 - 200) / st, rh = H * 0.62 / st, ty = (YF + YB) / 2;
  for (const s of [-1, 1]) for (let k = 0; k < st; k++) { const ya = ty + s * (140 + sd * k), yb = ty + s * (140 + sd * (k + 1)), z = Z0 + rh * (k + 1); a.box(cx - 360, m.min(ya, yb) - 0, z - 30, cx + 360, m.max(ya, yb), z); for (const x of [-330, 330]) a.box(cx + x - 30, m.min(ya, yb), Z0, cx + x + 30, m.max(ya, yb), z - 30); a.rect(cx - 360, m.min(ya, yb), cx + 360, m.max(ya, yb), 'EQUIP-DETAIL'); }
  a.box(cx - 360, ty - 140, Z0 + H * 0.62, cx + 360, ty + 140, Z0 + H * 0.62 + 40); for (const x of [-330, 330]) a.box(cx + x - 30, ty - 140, Z0, cx + x + 30, ty + 140, Z0 + H * 0.62);
  for (const x of [-1, 1]) a.box(cx + x * 330 - 40, ty - 40, Z0 + H * 0.62, cx + x * 330 + 40, ty + 40, Z0 + H);
  a.tube([[cx - 330, ty, Z0 + H - 20], [cx + 330, ty, Z0 + H - 20]], [30, 30], 8); a.tube([[cx - 330, ty, Z0 + H * 0.82], [cx + 330, ty, Z0 + H * 0.82]], [18, 18], 6);
  for (const x of [-1, 1]) { const px = cx + x * (W / 2 - 40); a.tube([[px, ty - 150, Z0], [px, ty - 150, Z0 + H * 0.7]], [30, 30], 8); a.tube([[px, ty + 150, Z0], [px, ty + 150, Z0 + H * 0.7]], [30, 30], 8); for (const z of [Z0 + H * 0.2, Z0 + H * 0.4, Z0 + H * 0.65]) a.tube([[px, ty - 150, z], [cx + x * 380, ty - 150, z]], [10, 10], 5); a.line(px, ty, cx + x * 380, ty, 'EQUIP-DETAIL'); }
  for (const x of [-1, 1]) a.box(cx + x * 330 - 55, ty - 55, Z0 + H - 24, cx + x * 330 + 55, ty + 55, Z0 + H);
  a.rect(cx - 360, ty - 140, cx + 360, ty + 140, 'EQUIP'); a.outline();
  a.log('Added ' + st * 2 + ' steps on stringers, the top platform with two posts, a hand rail, and the fence posts and rails each side (plan and 3D).');
}
const stiles = fam({ cat: 'agriculture/livestock', title: 'Generic timber fence stile', desc: (v) => `Timber fence stile, ${v.steps} steps each side: steps on stringers, a top platform with two posts, a hand rail and the fence posts and rails either side.`, build: stile, vs: [
  ['2 steps each side', 72, 84, 54, 0, { steps: 2 }], ['3 steps each side', 72, 108, 60, 0, { steps: 3 }], ['4 steps each side', 72, 132, 66, 0, { steps: 4 }] ] });

// ============================================================================================ irrigation, drying and sorting
/** Canal check structure: a concrete channel with side walls and floor, slide gates in guide frames, stem rods, hand wheels and a walkway bridge. */
function slideGate(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, n = v.n, wl = W * 0.08, bw = (W - 2 * wl) / n, gy = (YF + YB) / 2, wz = Z0 + H * 0.62;
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.1);
  for (const [x0, x1] of [[X0, X0 + wl], [X1 - wl, X1]]) a.box(x0, YF, Z0, x1, YB, Z0 + H * 0.62);
  for (let i = 1; i < n; i++) { const x = X0 + wl + bw * i; a.box(x - 60, gy - 150, Z0 + H * 0.1, x + 60, gy + 150, wz + 60); }
  for (let i = 0; i < n; i++) {
    const xa = X0 + wl + bw * i, xb = xa + bw, up = v.open ? H * 0.2 : 0;
    for (const [x0, x1] of [[xa, xa + 60], [xb - 60, xb]]) a.box(x0, gy - 100, Z0 + H * 0.1, x1, gy + 100, wz);
    a.box(xa + 20, gy - 40, Z0 + H * 0.1 + up, xb - 20, gy + 40, Z0 + H * 0.52 + up);
    for (let k = 1; k < 3; k++) a.box(xa + 20, gy - 70, Z0 + H * 0.1 + up + (H * 0.42) * k / 3 - 15, xb - 20, gy - 40, Z0 + H * 0.1 + up + (H * 0.42) * k / 3 + 15);
    const sx = (xa + xb) / 2; a.tube([[sx, gy, Z0 + H * 0.5 + up], [sx, gy, Z0 + H * 0.86]], [14, 14], 8);
    a.cyl(sx, gy, Z0 + H * 0.84, Z0 + H * 0.9, 50, 10); a.xcyl(sx - 160, sx + 160, gy, Z0 + H * 0.92, 14, 8); a.ycyl(gy - 160, gy + 160, sx, Z0 + H * 0.92, 14, 8);
    for (let k = 0; k < 4; k++) { const th = k * PI / 2; a.tube([[sx, gy, Z0 + H * 0.92], [sx + m.cos(th) * 140, gy + m.sin(th) * 140, Z0 + H * 0.92]], [8, 8], 6); }
    for (const s of [-1, 1]) { a.tube([[xa + (s < 0 ? 30 : bw - 30), gy - 100, Z0 + H * 0.1], [xa + (s < 0 ? 30 : bw - 30), gy - 100, wz]], [10, 10], 6); for (const z of [Z0 + H * 0.2, Z0 + H * 0.4]) a.cyl(xa + (s < 0 ? 30 : bw - 30), gy - 110, z - 10, z + 10, 14, 8); }
    a.box(sx - 40, gy - 50, Z0 + H * 0.54 + up, sx + 40, gy + 50, Z0 + H * 0.6 + up); a.cyl(sx, gy, Z0 + H * 0.6 + up, Z0 + H * 0.78, 30, 10);
    a.rect(xa, gy - 100, xb, gy + 100, 'EQUIP-DETAIL'); a.rect(xa + 20, gy - 40, xb - 20, gy + 40, 'EQUIP'); a.circ(sx, gy, 160, 'EQUIP-DETAIL');
  }
  a.box(X0, gy - 120, wz, X1, gy + 120, wz + 40); a.box(X0, gy - 120, wz + 40, X1, gy - 100, wz + 120); a.box(X0, gy + 100, wz + 40, X1, gy + 120, wz + 120);
  for (let k = 0; k < 10; k++) { const x = X0 + (W * (k + 0.5)) / 10; a.box(x - 8, gy - 100, wz + 40, x + 8, gy + 100, wz + 52); }
  for (const x of [X0 + wl, X1 - wl - 20]) a.box(x, YF + 10, Z0 + H * 0.62, x + 20, YF + 80, Z0 + H * 0.62 + 120);
  for (let k = 0; k <= 6; k++) a.box(X0 + wl + 20, YF + 14, Z0 + H * 0.1 + H * 0.08 * k, X0 + wl + 60, YF + 20, Z0 + H * 0.1 + H * 0.08 * k + 8);
  for (const y of [YF, YB]) { for (const [x0, x1] of [[X0, X0 + wl], [X1 - wl, X1]]) a.box(x0 - 0, y === YF ? YF : YB - 60, Z0 + H * 0.62, x1, y === YF ? YF + 60 : YB, Z0 + H * 0.7); }
  a.rect(X0, YF, X1, YB, 'EQUIP'); a.rect(X0 + wl, YF, X1 - wl, YB, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the concrete channel floor and walls with ' + (n - 1) + ' pier' + (n > 2 ? 's' : '') + ', ' + n + ' slide gate' + (n > 1 ? 's' : '') + ' in guide frames with stems and hand wheels, and the walkway bridge with rails (plan and 3D).');
}
const slideGates = fam({ cat: 'agriculture/irrigation', title: 'Generic canal check slide gate', desc: (v) => `Canal check structure with ${v.n} slide gate${v.n > 1 ? 's' : ''}: a concrete channel floor and walls${v.n > 1 ? ' with piers' : ''}, gates in guide frames with stems and hand wheels, and a walkway bridge with rails.`, build: slideGate, vs: [
  ['1 gate, 24 in wide', 54, 48, 66, 0, { n: 1, open: false }], ['1 gate, 36 in wide', 66, 52, 72, 0, { n: 1, open: true }], ['2 gates, 36 in each', 120, 54, 72, 0, { n: 2, open: false }], ['3 gates, 36 in each', 174, 56, 72, 0, { n: 3, open: true }], ['4 gates, 48 in each', 252, 60, 84, 0, { n: 4, open: false }] ] });

/** Side-roll wheel line: a lateral pipe used as the axle with large spoked wheels along it, risers with sprinkler heads and a drive engine at the middle. */
function wheelLine(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, n = v.wheels, wr = (D - 100) / 2, wy = (YF + YB) / 2, wz = Z0 + wr + 10;
  a.xcyl(X0 + 10, X1 - 10, wy, wz, 38, 14);
  for (let i = 0; i < n; i++) {
    const x = X0 + 80 + (W - 160) * i / (n - 1), ring = []; for (let k = 0; k <= 16; k++) { const th = k / 16 * 2 * PI; ring.push([x, wy + m.cos(th) * wr, wz + m.sin(th) * wr]); }
    a.tube(ring, ring.map(() => 16), 6); a.xcyl(x - 25, x + 25, wy, wz, 90, 12);
    for (let k = 0; k < 6; k++) { const th = k / 6 * 2 * PI; a.tube([[x, wy, wz], [x, wy + m.cos(th) * wr, wz + m.sin(th) * wr]], [12, 10], 5); }
    a.rect(x - 16, wy - wr, x + 16, wy + wr, 'EQUIP-DETAIL');
  }
  for (let i = 0; i < n - 1; i++) { const x = X0 + 80 + (W - 160) * (i + 0.5) / (n - 1); a.tube([[x, wy, wz], [x, wy, wz + 330], [x, wy + 20, wz + 420]], [14, 14, 18], 6); a.cyl(x, wy + 20, wz + 420, wz + 470, 24, 8); a.circ(x, wy, 14, 'EQUIP-DETAIL'); }
  const ex = cx; a.box(ex - 260, wy - 200, wz - 400, ex + 260, wy + 200, wz - 60); a.box(ex - 260, wy - 200, wz - 60, ex + 260, wy + 200, wz + 40); a.cyl(ex + 150, wy, wz + 40, wz + 200, 24, 8);
  a.tube([[ex - 260, wy, wz - 200], [ex - 260, wy, wz]], [30, 30], 6); a.xcyl(ex - 400, ex - 260, wy, wz - 200, 40, 10);
  a.line(X0, wy, X1, wy, 'EQUIP-DETAIL'); a.rect(ex - 260, wy - 200, ex + 260, wy + 200, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the lateral pipe as the axle with ' + n + ' spoked wheels, risers with sprinkler heads on every span, and the drive engine with a chain case at the middle (plan and 3D).');
}
const wheelLines = fam({ cat: 'agriculture/irrigation', title: 'Generic side-roll wheel line', desc: (v) => `Side-roll irrigation wheel line, ${v.ft} ft: a lateral pipe used as the axle with ${v.wheels} spoked wheels, risers with sprinkler heads on every span and a drive engine at the middle.`, build: wheelLine, vs: [
  ['4 wheels, 120 ft', 1440, 68, 78, 0, { ft: 120, wheels: 4 }], ['6 wheels, 200 ft', 2400, 68, 78, 0, { ft: 200, wheels: 6 }], ['8 wheels, 280 ft', 3360, 72, 82, 0, { ft: 280, wheels: 8 }], ['10 wheels, 360 ft', 4320, 72, 82, 0, { ft: 360, wheels: 10 }], ['12 wheels, 440 ft', 5280, 76, 86, 0, { ft: 440, wheels: 12 }] ] });

/** Pole-mounted irrigation controller: a post with an enclosure (hinged door, latch, conduit), solar panel on a bracket, antenna mast and battery box. */
function controller(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, cy = YB - D * 0.4, bw = W * 0.5, bz0 = Z0 + H * 0.44, bz1 = bz0 + H * 0.26;
  a.box(cx - W * 0.45, cy - D * 0.4, Z0, cx + W * 0.45, cy + D * 0.4, Z0 + 30); a.cyl(cx, cy, Z0 + 30, Z0 + H * 0.84, 36, 10);
  a.box(cx - bw / 2, cy - 60, bz0, cx + bw / 2, cy + 90, bz1); a.box(cx - bw / 2 + 10, cy - 90, bz0 + 10, cx + bw / 2 - 10, cy - 60, bz1 - 10);
  for (const z of [bz0 + (bz1 - bz0) * 0.25, bz0 + (bz1 - bz0) * 0.75]) a.box(cx - bw / 2 - 14, cy - 80, z - 20, cx - bw / 2 + 14, cy - 40, z + 20);
  a.box(cx + bw / 2 - 40, cy - 100, bz0 + (bz1 - bz0) * 0.4, cx + bw / 2 - 10, cy - 88, bz0 + (bz1 - bz0) * 0.6);
  a.tube([[cx, cy + 90, bz0], [cx, cy + 120, Z0 + H * 0.2], [cx, cy + 120, Z0 + 30]], [16, 16, 16], 6);
  a.box(cx - bw * 0.3, cy - 80, Z0 + H * 0.12, cx + bw * 0.3, cy + 100, Z0 + H * 0.3);
  for (let p = 0; p < v.panels; p++) { const px = cx + (p - (v.panels - 1) / 2) * W * 0.46, pw = W * 0.2; prismY(a, [[px - pw, Z0 + H * 0.92], [px + pw, Z0 + H * 0.92 - 10], [px + pw, Z0 + H * 0.97], [px - pw, Z0 + H * 0.97 + 10]], cy - 220, cy + 160); }
  a.tube([[cx, cy, Z0 + H * 0.8], [cx, cy - 30, Z0 + H * 0.93]], [20, 20], 6); a.box(cx - 60, cy - 60, Z0 + H * 0.82, cx + 60, cy + 60, Z0 + H * 0.84);
  a.tube([[cx + W * 0.3, cy + 40, bz1], [cx + W * 0.3, cy + 40, Z0 + H]], [10, 6], 6); a.cyl(cx + W * 0.3, cy + 40, Z0 + H - 4, Z0 + H, 18, 8);
  for (const z of [bz0 + (bz1 - bz0) * 0.25, bz0 + (bz1 - bz0) * 0.75]) a.cyl(cx - bw / 2 - 10, cy - 70, z - 28, z + 28, 10, 10);
  for (let k = 0; k < 4; k++) a.cyl(cx - bw * 0.3 + bw * 0.2 * k, cy + 70, bz0 - 70, bz0, 12, 8);
  for (let p = 0; p < v.panels; p++) { const px = cx + (p - (v.panels - 1) / 2) * W * 0.46, pw = W * 0.2; for (let k = 1; k < 6; k++) a.box(px - pw + pw * 2 * k / 6 - 3, cy - 218, Z0 + H * 0.972 + 8, px - pw + pw * 2 * k / 6 + 3, cy + 158, Z0 + H * 0.972 + 14); a.tube([[px - pw * 0.6, cy - 180, Z0 + H * 0.92], [cx, cy - 40, Z0 + H * 0.82]], [8, 8], 6); a.tube([[px + pw * 0.6, cy + 120, Z0 + H * 0.92], [cx, cy + 20, Z0 + H * 0.82]], [8, 8], 6); }
  a.cyl(cx + W * 0.1, cy + 120, Z0, Z0 + 200, 8, 8); a.cyl(cx + W * 0.3, cy + 40, Z0 + H * 0.97, Z0 + H, 14, 12); a.xcyl(cx + W * 0.3 - 90, cx + W * 0.3 + 90, cy + 40, Z0 + H * 0.78, 6, 6); a.xcyl(cx + W * 0.3 - 60, cx + W * 0.3 + 60, cy + 40, Z0 + H * 0.86, 5, 6);
  a.rect(cx - bw / 2, cy - 90, cx + bw / 2, cy + 90, 'EQUIP'); a.circ(cx, cy, 36, 'EQUIP-DETAIL'); a.rect(cx - W * 0.45, cy - D * 0.4, cx + W * 0.45, cy + D * 0.4, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the base plate and post, the enclosure with hinged door, latch and conduit, ' + v.panels + ' solar panel' + (v.panels > 1 ? 's' : '') + ' on brackets, the antenna mast and a battery box (plan and 3D).');
}
const controllers = fam({ cat: 'agriculture/irrigation', title: 'Generic pole-mounted irrigation controller', desc: (v) => `Pole-mounted irrigation controller: a post on a base plate with a ${v.box} in enclosure (hinged door, latch, conduit), ${v.panels} solar panel${v.panels > 1 ? 's' : ''}, an antenna mast and a battery box.`, build: controller, vs: [
  ['12 in box, 1 panel', 30, 20, 96, 0, { box: 12, panels: 1 }], ['16 in box, 1 panel', 34, 22, 100, 0, { box: 16, panels: 1 }], ['20 in box, 2 panels', 62, 24, 108, 0, { box: 20, panels: 2 }], ['24 in box, 2 panels', 72, 26, 112, 0, { box: 24, panels: 2 }] ] });

/** Rotary grain pre-cleaner: an inclined rotating screen drum in a casing on legs, feed hopper, aspirator duct and fan, outlet spouts and motor with belt guard. */
function preCleaner(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, cz = Z0 + H * 0.5, r = m.min(W, D) * 0.28, cy = YF + D * 0.45, lz = Z0 + H * 0.3;
  for (const [x, y] of [[X0 + 70, YF + 70], [X1 - 70, YF + 70], [X0 + 70, YB - 70], [X1 - 70, YB - 70]]) a.box(x - 35, y - 35, Z0, x + 35, y + 35, lz + 20);
  a.box(X0 + 40, YF + 40, lz, X1 - 40, YB - 40, lz + 40);
  a.ycyl(YF + D * 0.12, YB - D * 0.3, cx, cz, r, 24); for (const f of [0.0, 0.33, 0.66, 1.0]) { const y = YF + D * 0.12 + (YB - D * 0.3 - YF - D * 0.12) * f; a.ycyl(y - 12, y + 12, cx, cz, r + 18, 24); }
  a.cone(cx, YF + D * 0.1, cz - r, cz + r, r * 0.1, r * 0.1, 6);
  a.box(cx - r * 1.12, YF + D * 0.12, cz - r * 1.1, cx + r * 1.12, YB - D * 0.3, cz - r * 0.75);
  prismY(a, [[cx - r * 1.12, cz + r * 0.95], [cx + r * 1.12, cz + r * 0.95], [cx + r * 1.12, cz + r * 0.5], [cx - r * 1.12, cz + r * 0.5]], YF + D * 0.12, YB - D * 0.3);
  prismY(a, [[cx - r * 0.9, Z0 + H], [cx + r * 0.9, Z0 + H], [cx + r * 0.4, cz + r * 0.9], [cx - r * 0.4, cz + r * 0.9]], YF + D * 0.14, YF + D * 0.38);
  for (const dx of [-0.45, 0.45]) prismY(a, [[cx + dx * r - r * 0.35, cz - r * 0.75], [cx + dx * r + r * 0.35, cz - r * 0.75], [cx + dx * r + r * 0.15, lz + 40], [cx + dx * r - r * 0.15, lz + 40]], YF + D * 0.3, YF + D * 0.5);
  const fy = YB - D * 0.18; a.ycyl(YB - D * 0.3, fy, cx, cz + r * 0.2, r * 0.22, 14); a.cyl(cx, fy + D * 0.06, cz - r * 0.5, cz + r * 0.5, r * 0.4, 18); a.cyl(cx, fy + D * 0.06, cz + r * 0.5, cz + r * 0.62, r * 0.12, 8);
  a.box(X1 - r * 0.7, YB - D * 0.3, lz + 60, X1 - 40, YB - D * 0.3 + r * 0.7, lz + 60 + r * 0.6);
  a.box(X0 + 50, YF + D * 0.12 + 40, cz + r * 0.5, X0 + 50 + r * 0.5, YF + D * 0.12 + 40 + r * 0.8, cz + r * 1.0);
  a.rect(X0 + 40, YF + 40, X1 - 40, YB - 40, 'EQUIP'); a.rect(cx - r * 1.12, YF + D * 0.12, cx + r * 1.12, YB - D * 0.3, 'EQUIP-DETAIL'); a.circ(cx, fy + D * 0.06, r * 0.4, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the casing around the rotating screen drum with rings, the tapered feed hopper, two outlet spouts, the aspirator duct and fan, the motor with belt guard on a four-leg frame (plan and 3D).');
}
const preCleaners = fam({ cat: 'agriculture/irrigation', title: 'Generic rotary grain pre-cleaner', desc: (v) => `Rotary grain pre-cleaner, ${v.tph} tons per hour: a rotating screen drum in a casing with rings, a tapered feed hopper, two outlet spouts, an aspirator duct and fan, a motor with belt guard on a four-leg frame.`, build: preCleaner, vs: [
  ['15 tons per hour', 56, 80, 86, 0, { tph: 15 }], ['30 tons per hour', 66, 96, 100, 0, { tph: 30 }], ['60 tons per hour', 78, 116, 116, 0, { tph: 60 }], ['100 tons per hour', 92, 140, 134, 0, { tph: 100 }] ] });

/** Rotary drum washer for root crops: a water tank with a perforated rotating drum, feed hopper, spray bar, drive motor and a sloped exit conveyor. */
function drumWasher(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, tx1 = X1 - W * 0.28, tz = Z0 + H * 0.2, dr = m.min(D, H) * 0.32, dz = Z0 + H * 0.55, dy = (YF + YB) / 2;
  for (const x of [X0 + 80, tx1 - 80]) for (const y of [YF + 60, YB - 60]) a.box(x - 40, y - 40, Z0, x + 40, y + 40, tz);
  a.box(X0 + 30, YF + 30, tz, tx1, YB - 30, tz + H * 0.16); for (const [y0, y1] of [[YF + 30, YF + 50], [YB - 50, YB - 30]]) a.box(X0 + 30, y0, tz + H * 0.16, tx1, y1, tz + H * 0.3);
  a.box(X0 + 30, YF + 30, tz + H * 0.16, X0 + 50, YB - 30, tz + H * 0.3); a.box(tx1 - 20, YF + 30, tz + H * 0.16, tx1, YB - 30, tz + H * 0.3);
  a.xcyl(X0 + 120, tx1 - 60, dy, dz, dr, 22); const nr = m.max(4, m.round((tx1 - X0) / 500)); for (let k = 0; k <= nr; k++) { const x = X0 + 120 + (tx1 - 60 - X0 - 120) * k / nr; a.xcyl(x - 14, x + 14, dy, dz, dr + 14, 22); }
  for (const x of [X0 + 120, tx1 - 60]) a.box(x - 20, dy - dr - 10, dz - dr - 10, x + 20, dy + dr + 10, dz + dr + 10);
  a.box(X0 + 40, dy - dr * 0.9, dz + dr * 1.0, X0 + 600, dy + dr * 0.9, dz + dr * 1.7); prismX(a, [[dy - dr * 0.9, dz + dr * 1.0], [dy + dr * 0.9, dz + dr * 1.0], [dy + dr * 0.4, dz + dr * 0.3], [dy - dr * 0.4, dz + dr * 0.3]], X0 + 40, X0 + 600);
  a.tube([[X0 + 200, dy, dz + dr * 1.4], [tx1 - 140, dy, dz + dr * 1.4]], [14, 14], 8); for (let k = 0; k < 6; k++) { const x = X0 + 300 + (tx1 - X0 - 500) * k / 5; a.tube([[x, dy, dz + dr * 1.4], [x, dy, dz + dr * 1.1]], [8, 6], 5); }
  a.box(X0 + 120, YB - 30, tz + H * 0.3, X0 + 420, YB + 0, dz + dr + 160); a.cyl(X0 + 230, YB - 80, dz + dr, dz + dr + 120, 50, 10);
  const cy0 = dy, cx0 = tx1 - 60, cx1 = X1 - 30, cw = D * 0.32;
  slabXZ(a, tx1 - 20, tz + 40, cx1, Z0 + H * 0.86, 30, dy - cw, dy + cw);
  for (const s of [-1, 1]) { const yy = s < 0 ? dy - cw - 24 : dy + cw; prismY(a, [[tx1 - 20, tz + 40], [cx1, Z0 + H * 0.86], [cx1, Z0 + H * 0.86 + 120], [tx1 - 20, tz + 160]], yy, yy + 24); }
  for (let k = 1; k < 9; k++) { const f = k / 9, xx = tx1 - 20 + (cx1 - tx1 + 20) * f, zz = tz + 40 + (Z0 + H * 0.86 - tz - 40) * f + 30; a.box(xx - 10, dy - cw, zz, xx + 10, dy + cw, zz + 24); }
  a.cyl(cx1 - 80, dy - cw - 60, Z0, Z0 + H * 0.84, 24, 8); a.cyl(cx1 - 80, dy + cw + 60, Z0, Z0 + H * 0.84, 24, 8); a.tube([[cx1 - 80, dy - cw - 60, Z0 + H * 0.84], [cx1 - 80, dy + cw + 60, Z0 + H * 0.84]], [20, 20], 8);
  a.cyl(cx1 - 60, dy + cw + 100, Z0, Z0 + H * 0.5, 30, 8);
  a.rect(X0 + 30, YF + 30, tx1, YB - 30, 'EQUIP'); a.rect(X0 + 120, dy - dr, tx1 - 60, dy + dr, 'EQUIP-DETAIL'); a.rect(tx1 - 20, dy - cw, X1 - 30, dy + cw, 'EQUIP-DETAIL'); a.rect(X0 + 40, dy - dr * 0.9, X0 + 600, dy + dr * 0.9, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the water tank on four legs with rims, the perforated rotating drum on end rollers, the feed hopper, a spray bar with nozzles, the drive motor and the sloped exit conveyor with side rails and cross slats (plan and 3D).');
}
const drumWashers = fam({ cat: 'agriculture/irrigation', title: 'Generic rotary root crop drum washer', desc: (v) => `Rotary root crop drum washer, ${v.tph} tons per hour: a water tank on legs, a perforated rotating drum on end rollers, a feed hopper, a spray bar, a drive motor and a sloped exit conveyor.`, build: drumWasher, vs: [
  ['5 tons per hour', 150, 54, 72, 0, { tph: 5 }], ['10 tons per hour', 190, 62, 80, 0, { tph: 10 }], ['20 tons per hour', 240, 72, 90, 0, { tph: 20 }], ['35 tons per hour', 300, 84, 100, 0, { tph: 35 }] ] });

/** Elevated water tank: a round steel tank with cone roof and bottom cone on a braced four-leg tower, a ladder with a safety cage, riser pipe and overflow. */
function towerTank(a, v) {
  const { X0, X1, YF, YB, Z0, cx, cy, W, D, H } = a, tr = W * 0.5 - 20, tz0 = Z0 + H * 0.56, tz1 = Z0 + H * 0.9, lg = W * 0.38;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { a.tube([[cx + sx * lg, cy + sy * lg, Z0], [cx + sx * tr * 0.85, cy + sy * tr * 0.85, tz0]], [22, 20], 8); a.box(cx + sx * lg - 60, cy + sy * lg - 60, Z0, cx + sx * lg + 60, cy + sy * lg + 60, Z0 + 20); }
  for (let lv = 1; lv <= v.lv; lv++) { const f = lv / (v.lv + 1), z = Z0 + (tz0 - Z0) * f, o = lg + (tr * 0.85 - lg) * f; for (const s of [-1, 1]) { a.tube([[cx - o, cy + s * o, z], [cx + o, cy + s * o, z]], [10, 10], 5); a.tube([[cx + s * o, cy - o, z], [cx + s * o, cy + o, z]], [10, 10], 5); } }
  for (const s of [-1, 1]) { a.tube([[cx - lg, cy + s * lg, Z0 + 30], [cx + tr * 0.85, cy + s * tr * 0.85, tz0 - 30]], [8, 8], 5); a.tube([[cx + lg, cy + s * lg, Z0 + 30], [cx - tr * 0.85, cy + s * tr * 0.85, tz0 - 30]], [8, 8], 5); }
  a.cone(cx, cy, tz0 - H * 0.07, tz0, tr * 0.2, tr, 28); a.cyl(cx, cy, tz0, tz1, tr, 32); a.cone(cx, cy, tz1, tz1 + H * 0.09, tr, tr * 0.08, 32);
  for (const z of [tz0 + (tz1 - tz0) * 0.33, tz0 + (tz1 - tz0) * 0.66]) a.cyl(cx, cy, z - 6, z + 6, tr + 8, 32);
  a.cyl(cx, cy, tz1 + H * 0.09, tz1 + H * 0.12, 70, 10);
  a.tube([[cx, cy, tz0 - H * 0.07], [cx, cy, Z0 + 40], [cx + lg * 0.6, cy + lg * 0.6, Z0 + 40]], [30, 30, 30], 8);
  a.tube([[cx + tr, cy, tz1 - 60], [cx + tr + 90, cy, tz1 - 60], [cx + tr + 90, cy, Z0 + 150]], [24, 24, 24], 8);
  ladder(a, cx + 0, cy - tr * 0.85 - 40, Z0 + 80, cy - tr - 36, tz1 + H * 0.05, 360, m.round(v.lv * 3 + 6));
  a.rect(cx - lg, cy - lg, cx + lg, cy + lg, 'EQUIP-DETAIL'); a.circ(cx, cy, tr, 'EQUIP'); a.circ(cx, cy, 70, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the braced four-leg tower with footing plates, the round tank with a bottom cone, rings and a cone roof with a vent, the riser pipe with valve, the overflow pipe and a ladder (plan and 3D).');
}
const towerTanks = fam({ cat: 'agriculture/irrigation', title: 'Generic elevated steel water tower tank', desc: (v) => `Elevated steel water tank, ${v.gal} gallon: a round tank with bottom cone, rings and a cone roof on a braced four-leg tower with ${v.lv} brace level${v.lv > 1 ? 's' : ''}, a ladder, riser pipe and overflow.`, build: towerTank, vs: [
  ['5,000 gallon', 96, 96, 216, 0, { gal: 5000, lv: 2 }], ['10,000 gallon', 120, 120, 264, 0, { gal: 10000, lv: 2 }], ['20,000 gallon', 156, 156, 312, 0, { gal: 20000, lv: 3 }], ['40,000 gallon', 204, 204, 372, 0, { gal: 40000, lv: 3 }], ['75,000 gallon', 264, 264, 432, 0, { gal: 75000, lv: 4 }] ] });

/** Pressure tank set: a horizontal pressure vessel on saddles with a gauge, relief valve and pressure switch, beside a booster pump and motor with a manifold. */
function pressureSet(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, tr = m.min(D * 0.3, H * 0.32), tz = Z0 + 160 + tr, ty = YB - D * 0.4, tx0 = X0 + 60, tx1 = X0 + W * 0.62;
  a.box(X0, YF, Z0, X1, YB, Z0 + 60);
  a.tube([[tx0, ty, tz], [tx0 + tr * 0.5, ty, tz], [tx1 - tr * 0.5, ty, tz], [tx1, ty, tz]], [tr * 0.55, tr, tr, tr * 0.55], 22);
  for (const f of [0.2, 0.8]) { const x = tx0 + (tx1 - tx0) * f; prismX(a, [[ty - tr * 0.8, tz - tr * 0.7], [ty + tr * 0.8, tz - tr * 0.7], [ty + tr * 0.5, Z0 + 60], [ty - tr * 0.5, Z0 + 60]], x - 40, x + 40); }
  a.cyl(tx0 + (tx1 - tx0) * 0.5, ty, tz + tr - 10, tz + tr + 120, 36, 10); a.cyl(tx0 + (tx1 - tx0) * 0.5, ty, tz + tr + 120, tz + tr + 150, 70, 14);
  a.cyl(tx0 + (tx1 - tx0) * 0.75, ty, tz + tr - 10, tz + tr + 80, 24, 8); a.box(tx0 + (tx1 - tx0) * 0.3 - 40, ty - 30, tz + tr - 10, tx0 + (tx1 - tx0) * 0.3 + 40, ty + 30, tz + tr + 90);
  const px = X0 + W * 0.7, py = YF + D * 0.4;
  a.xcyl(px, px + W * 0.12, py, Z0 + 160, 120, 14); a.box(px + W * 0.12, py - 130, Z0 + 60, px + W * 0.12 + W * 0.14, py + 130, Z0 + 300); a.xcyl(px + W * 0.12 + 20, px + W * 0.12 + W * 0.14 - 10, py, Z0 + 180, 150, 14);
  a.cyl(px + 60, py, Z0 + 160, Z0 + 420, 36, 10); a.tube([[tx1, ty, tz - tr * 0.3], [tx1 + 200, ty, tz - tr * 0.3], [px + 60, py, Z0 + 420]], [30, 30, 30], 8);
  a.tube([[tx0 + (tx1 - tx0) * 0.5, ty, Z0 + 60], [tx0 + (tx1 - tx0) * 0.5, YF + D * 0.1, Z0 + 150], [px, YF + D * 0.1, Z0 + 150], [px, py, Z0 + 160]], [34, 34, 34, 34], 8);
  a.rect(X0, YF, X1, YB, 'EQUIP'); a.ellp((tx0 + tx1) / 2, ty, (tx1 - tx0) / 2, tr, 'EQUIP-DETAIL'); a.rect(px, py - 130, px + W * 0.26, py + 130, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the base plate, the horizontal pressure vessel on two saddles with gauge, relief valve and pressure switch, the booster pump and motor and the connecting manifold (plan and 3D).');
}
const pressureSets = fam({ cat: 'agriculture/irrigation', title: 'Generic pressure tank booster set', desc: (v) => `Pressure tank booster set, ${v.gal} gallon vessel: a horizontal pressure vessel on saddles with a gauge, relief valve and pressure switch, beside a booster pump and motor with a manifold, on a base plate.`, build: pressureSet, vs: [
  ['120 gallon', 78, 40, 54, 0, { gal: 120 }], ['300 gallon', 96, 46, 62, 0, { gal: 300 }], ['600 gallon', 118, 54, 72, 0, { gal: 600 }], ['1,200 gallon', 144, 64, 84, 0, { gal: 1200 }] ] });

/** Pump house kiosk: a small block building on a plinth with a gable roof, a steel door, louvres, a pipe through the wall with a valve and a vent. */
function pumpHouse(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, wt = 70, he = Z0 + H * 0.72, hr = Z0 + H, pl = 70;
  a.box(X0, YF, Z0, X1, YB, Z0 + pl);
  for (const [x0, y0, x1, y1] of [[X0 + 40, YF + 40, X1 - 40, YF + 40 + wt], [X0 + 40, YB - 40 - wt, X1 - 40, YB - 40], [X0 + 40, YF + 40, X0 + 40 + wt, YB - 40], [X1 - 40 - wt, YF + 40, X1 - 40, YB - 40]]) a.box(x0, y0, Z0 + pl, x1, y1, he);
  prismY(a, [[X0 + 40, he], [X1 - 40, he], [cx, hr - 30]], YF + 40, YF + 40 + wt); prismY(a, [[X0 + 40, he], [X1 - 40, he], [cx, hr - 30]], YB - 40 - wt, YB - 40);
  slabXZ(a, X0 + 4, he - 40, cx, hr - 20, 30, YF + 4, YB - 4); slabXZ(a, X1 - 4, he - 40, cx, hr - 20, 30, YF + 4, YB - 4); a.box(cx - 30, YF + 4, hr - 40, cx + 30, YB - 4, hr + 6);
  const dw = W * 0.3; a.frame(cx - dw / 2 - 20, Z0 + pl, cx + dw / 2 + 20, he - 60, YF + 20, YF + 40 + wt + 8, 36); a.box(cx - dw / 2, YF + 24, Z0 + pl + 36, cx + dw / 2, YF + 40, he - 96); a.box(cx + dw / 2 - 90, YF + 8, Z0 + H * 0.4, cx + dw / 2 - 40, YF + 24, Z0 + H * 0.46);
  for (let k = 0; k < 6; k++) a.box(X0 + 80, YF + 24, he - 160 - k * 36, X0 + 80 + W * 0.2, YF + 40, he - 130 - k * 36);
  for (let k = 0; k < 4; k++) a.box(X1 - 40 - wt - 8, cx - cx + (YF + YB) / 2 - 220, Z0 + H * 0.4 + k * 40, X1 - 40 + 8, (YF + YB) / 2 + 220, Z0 + H * 0.4 + k * 40 + 20);
  a.tube([[X1 - 40, (YF + YB) / 2 + 400, Z0 + pl + 200], [X1 - 40 + 40, (YF + YB) / 2 + 400, Z0 + pl + 200]], [60, 60], 10); a.cyl(X1 - 40 + 40, (YF + YB) / 2 + 400, Z0 + pl + 200, Z0 + pl + 380, 60, 10); a.xcyl(X1 - 40 + 40 - 150, X1 - 40 + 40, (YF + YB) / 2 + 400, Z0 + pl + 380, 14, 8);
  a.cyl(X0 + 120, YB - 110, hr - 30, hr + 0, 4, 4);
  for (const s of [0, 1]) for (const z of [Z0 + H * 0.34, Z0 + H * 0.54]) a.cyl(cx + (s ? dw / 2 + 4 : -dw / 2 - 4), YF + 14, z - 30, z + 30, 12, 8);
  a.box(cx + dw / 2 + 80, YF + 4, he - 130, cx + dw / 2 + 200, YF + 40, he - 40); a.cyl(cx + dw / 2 + 140, YF + 4, he - 40, he - 10, 16, 8);
  a.tube([[X0 + 40 + 30, YF + 20, he - 10], [X1 - 40 - 30, YF + 20, he - 10]], [12, 12], 8); a.cyl(X0 + 55, YF + 20, Z0 + pl, he - 10, 10, 8);
  a.cyl(cx + W * 0.2, YB - 100, hr - 10, hr + 80, 36, 12); a.cyl(cx + W * 0.2, YB - 100, hr + 80, hr + 110, 52, 12);
  a.box(cx - dw / 2 - 150, YF + 6, Z0 + H * 0.42, cx - dw / 2 - 60, YF + 40, Z0 + H * 0.48);
  for (let k = 0; k < 3; k++) a.box(cx - dw / 2 - 80, YF - 4 - k * 3, Z0 + pl - 2, cx + dw / 2 + 80, YF + 8, Z0 + pl + 10 + k * 20);
  a.rect(X0 + 40, YF + 40, X1 - 40, YB - 40, 'EQUIP'); a.rect(X0, YF, X1, YB, 'EQUIP-DETAIL'); a.arc(cx - dw / 2, YF + 24, dw, 0, 90, 'EQUIP-SWING'); a.circ(X1 - 40 + 40, (YF + YB) / 2 + 400, 60, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the plinth, block walls with gable ends, the gable roof with ridge, a steel door in a frame with a handle, louvres, and a pipe through the wall with a valve (plan and 3D).');
}
const pumpHouses = fam({ cat: 'agriculture/irrigation', title: 'Generic block pump kiosk', desc: (v) => `Block pump kiosk, ${v.wf} ft by ${v.lf} ft: a plinth, block walls with gable ends, a gable roof with ridge, a steel door in a frame, louvres, and a pipe through the wall with a valve.`, build: pumpHouse, vs: [
  ['6 ft by 8 ft', 96, 72, 96, 0, { wf: 8, lf: 6 }], ['8 ft by 10 ft', 120, 96, 102, 0, { wf: 10, lf: 8 }], ['10 ft by 12 ft', 144, 120, 108, 0, { wf: 12, lf: 10 }], ['12 ft by 16 ft', 192, 144, 114, 0, { wf: 16, lf: 12 }], ['16 ft by 20 ft', 240, 192, 120, 0, { wf: 20, lf: 16 }] ] });

/** Portable pump trailer: a diesel engine with a coupled centrifugal pump on a two-wheel frame with fuel tank, silencer, hose connections, a hitch and a jack. */
function pumpTrailer(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, r = H * 0.26, ay = YB - D * 0.36, fz = Z0 + r * 1.2;
  for (const s of [-1, 1]) tyre(a, cx + s * (W / 2 - 110), ay, r, 120, 12); a.xcyl(cx - W / 2 + 110, cx + W / 2 - 110, ay, Z0 + r, 20, 8);
  a.box(cx - W * 0.36, YF + D * 0.12, fz, cx + W * 0.36, YB - 20, fz + 50);
  for (const s of [-1, 1]) a.box(cx + s * W * 0.36 - 22, YF + D * 0.12, fz - 40, cx + s * W * 0.36 + 22, YB - 20, fz + 50);
  a.box(cx - W * 0.3, YB - D * 0.72, fz + 50, cx + W * 0.05, YB - D * 0.28, fz + H * 0.45);
  a.box(cx - W * 0.28, YB - D * 0.7, fz + H * 0.3, cx + W * 0.0, YB - D * 0.3, fz + H * 0.4);
  a.cyl(cx - W * 0.14, YB - D * 0.5, fz + H * 0.4, fz + H * 0.62, 24, 8);
  a.xcyl(cx + W * 0.05, cx + W * 0.14, YB - D * 0.5, fz + 160, 70, 12); a.cyl(cx + W * 0.2, YB - D * 0.5, fz + 50, fz + 260, 130, 16); a.cyl(cx + W * 0.2, YB - D * 0.5, fz + 260, fz + 300, 90, 12);
  a.tube([[cx + W * 0.2, YB - D * 0.5 + 100, fz + 200], [cx + W * 0.34, YB - D * 0.5 + 100, fz + 200], [cx + W * 0.34, YB - D * 0.5 + 220, fz + 200]], [40, 40, 40], 10);
  a.cyl(cx + W * 0.2, YB - D * 0.5 - 130, fz + 140, fz + 400, 50, 10); a.tube([[cx + W * 0.2, YB - D * 0.5 - 130, fz + 400], [cx + W * 0.2, YB - D * 0.5 - 130, fz + 440], [cx + W * 0.34, YB - D * 0.5 - 130, fz + 440]], [56, 56, 56], 10);
  a.box(cx - W * 0.34, YB - D * 0.72 - 380, fz + 50, cx - W * 0.1, YB - D * 0.72 - 40, fz + 330);
  a.tube([[cx - W * 0.3, YF + D * 0.12, fz], [cx, YF + 40, fz - 20], [cx + W * 0.3, YF + D * 0.12, fz]], [28, 32, 28], 8); a.cyl(cx, YF + 30, fz - 90, fz - 10, 30, 10);
  a.tube([[cx, YF + D * 0.2, fz], [cx, YF + D * 0.2, Z0 + 60]], [20, 20], 6); a.box(cx - 50, YF + D * 0.2 - 40, Z0 + 20, cx + 50, YF + D * 0.2 + 40, Z0 + 60);
  for (const s of [-1, 1]) a.box(cx + s * (W / 2 - 110) - 130, ay - r * 0.9, Z0 + r * 2 + 16, cx + s * (W / 2 - 110) + 130, ay + r * 0.9, Z0 + r * 2 + 34);
  a.rect(cx - W * 0.36, YF + D * 0.12, cx + W * 0.36, YB - 20, 'EQUIP'); a.rect(cx - W * 0.3, YB - D * 0.72, cx + W * 0.05, YB - D * 0.28, 'EQUIP-DETAIL'); a.circ(cx + W * 0.2, YB - D * 0.5, 130, 'EQUIP-DETAIL'); a.rect(cx - W * 0.34, YB - D * 0.72 - 380, cx - W * 0.1, YB - D * 0.72 - 40, 'EQUIP-DETAIL'); a.line(cx - W * 0.3, YF + D * 0.12, cx, YF + 40, 'EQUIP-DETAIL'); a.line(cx + W * 0.3, YF + D * 0.12, cx, YF + 40, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the two-wheel frame with mudguards, the diesel engine with silencer, the coupled centrifugal pump with suction and discharge connections, a fuel tank, the hitch and a jack (plan and 3D).');
}
const pumpTrailers = fam({ cat: 'agriculture/irrigation', title: 'Generic towable diesel pump trailer', desc: (v) => `Towable diesel pump trailer, ${v.gpm} gallons per minute: a two-wheel frame with a diesel engine and silencer coupled to a centrifugal pump with suction and discharge connections, a fuel tank, a hitch and a jack.`, build: pumpTrailer, vs: [
  ['500 gallons per minute', 62, 108, 58, 0, { gpm: 500 }], ['1,000 gallons per minute', 70, 126, 62, 0, { gpm: 1000 }], ['2,000 gallons per minute', 80, 148, 68, 0, { gpm: 2000 }], ['3,500 gallons per minute', 90, 170, 74, 0, { gpm: 3500 }] ] });

/** Grain receiving hopper: a steel hopper on legs with a drive-over grate, tapered walls, a discharge auger and a motor with guard. */
function receivingHopper(a, v) {
  const { X0, X1, YF, YB, Z0, cx, W, D, H } = a, hz1 = Z0 + H * 0.62, hz0 = Z0 + H * 0.3, y0 = YF + D * 0.1, y1 = YB - D * 0.3, ay = (y0 + y1) / 2;
  for (const [x, y] of [[X0 + 60, y0 + 60], [X1 - 60, y0 + 60], [X0 + 60, y1 - 60], [X1 - 60, y1 - 60]]) { a.box(x - 40, y - 40, Z0, x + 40, y + 40, hz1); a.box(x - 80, y - 80, Z0, x + 80, y + 80, Z0 + 20); }
  prismY(a, [[X0 + 30, hz1], [X1 - 30, hz1], [cx + W * 0.1, hz0], [cx - W * 0.1, hz0]], y0, y1);
  for (const [ya, yb] of [[y0, y0 + 40], [y1 - 40, y1]]) a.box(X0 + 20, ya, hz1, X1 - 20, yb, hz1 + 140);
  for (const s of [-1, 1]) a.box(s < 0 ? X0 + 20 : X1 - 60, y0, hz1, s < 0 ? X0 + 60 : X1 - 20, y1, hz1 + 140);
  const nb = m.round((X1 - X0 - 120) / 110); for (let k = 0; k <= nb; k++) { const x = X0 + 60 + (X1 - X0 - 120) * k / nb; a.box(x - 14, y0 + 40, hz1 + 60, x + 14, y1 - 40, hz1 + 90); }
  for (let k = 0; k < 3; k++) { const y = y0 + 40 + (y1 - y0 - 80) * k / 2; a.box(X0 + 60, y - 20, hz1 + 50, X1 - 60, y + 20, hz1 + 90); }
  a.xcyl(cx - W * 0.1, X1 - W * 0.04, ay, hz0 - 40, 60, 14); a.tube([[X1 - W * 0.06, ay, hz0 - 40], [X1 - W * 0.04, ay, hz0 - 40]], [90, 90], 12);
  a.cyl(X1 - 60, ay, hz0 - 40, Z0 + H * 0.92, 60, 14); a.cone(X1 - 60, ay, Z0 + H * 0.92, Z0 + H * 0.98, 60, 30, 14); a.box(X1 - 140, ay - 60, hz0 - 100, X1 - 20, ay + 60, hz0 - 20);
  a.box(cx - W * 0.2, ay - 100, hz0 - 100, cx - W * 0.08, ay + 100, hz0 - 20); a.box(cx - W * 0.2 - 20, ay - 110, hz0 - 140, cx - W * 0.08 + 20, ay + 110, hz0 - 100);
  a.rect(X0 + 20, y0, X1 - 20, y1, 'EQUIP'); for (let k = 0; k <= nb; k++) { const x = X0 + 60 + (X1 - X0 - 120) * k / nb; a.line(x, y0 + 40, x, y1 - 40, 'EQUIP-DETAIL'); } a.line(cx - W * 0.1, ay, X1 - 20, ay + D * 0.1, 'EQUIP-DETAIL'); a.outline();
  a.log('Added the four legs with plates, the tapered steel hopper with a coaming and a bar grate on cross beams, a discharge auger leading to a riser tube, and the motor on a frame (plan and 3D).');
}
const receivingHoppers = fam({ cat: 'agriculture/irrigation', title: 'Generic grain receiving hopper with grate', desc: (v) => `Grain receiving hopper, ${v.bu} bushel: four legs with plates, a tapered steel hopper with a coaming and a bar grate on cross beams, a discharge auger to a riser tube and a motor on a frame.`, build: receivingHopper, vs: [
  ['300 bushel', 84, 100, 78, 0, { bu: 300 }], ['600 bushel', 108, 120, 90, 0, { bu: 600 }], ['1,000 bushel', 132, 150, 104, 0, { bu: 1000 }], ['1,600 bushel', 156, 186, 118, 0, { bu: 1600 }], ['2,500 bushel', 180, 222, 130, 0, { bu: 2500 }] ] });
export default [tedders, tillers, spreaders, subsoilers, flatbeds, rollers, walkTractors, quads, spears, beltConveyors, polytunnels, poleBarns, weighbridges, shadeHouses, fuelStores, workshops, harvestBinStacks, stableBlocks, milkTanks, sheepRaces, pigFeeders, cattleBrushes, horseWalkers, roundPens, nestBanks, fieldShelters, cattleGrids, stiles, slideGates, wheelLines, controllers, preCleaners, drumWashers, towerTanks, pressureSets, pumpHouses, pumpTrailers, receivingHoppers];
