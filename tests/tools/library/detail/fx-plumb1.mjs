/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fx-plumb1.mjs - real 3D and plan for plumbing fixtures that were plain boxes (2026-12-16): lavatories, sinks, tubs, shower bases and stalls,
 * columns, bidets, fountain, emergency shower, drains, faucets, grab bar. One builder per TYPE, sized from the body box. Original geometry.
 */
import { Acc, cab } from './com-core.mjs';

const PI = Math.PI, mn = Math.min, mx = Math.max;

// ---------- shape + surface helpers (plan outlines scaled about their centre, stacked into bowls, rims and shells) ----------
const unitSq = (e, n) => { const p = []; for (let i = 0; i < n; i++) { const t = (2 * PI * i) / n, c = Math.cos(t), s = Math.sin(t); p.push([Math.sign(c) * Math.pow(Math.abs(c), 2 / e), Math.sign(s) * Math.pow(Math.abs(s), 2 / e)]); } return p; };
const mk = (u) => ({ u, m: [u.reduce((s, p) => s + p[0], 0) / u.length, u.reduce((s, p) => s + p[1], 0) / u.length] });
const SQ = (e, n = 28) => mk(unitSq(e, n));
/** A quarter disc against two walls (back and left), CCW. */
const CORNER = (n = 34) => { const u = [[-1, 1], [-1, -1]]; for (let k = 1; k < n; k++) { const t = -PI / 2 + (PI / 2) * k / n; u.push([-1 + 2 * Math.cos(t), 1 + 2 * Math.sin(t)]); } u.push([1, 1]); return mk(u); };
const P = (sh, c, RX, RY, sx, sy = sx) => sh.u.map(([u, v]) => [c[0] + RX * (sh.m[0] + (u - sh.m[0]) * sx), c[1] + RY * (sh.m[1] + (v - sh.m[1]) * sy)]);
const V = (p, z) => [p[0], p[1], z];
const mean = (pts) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

function wallF(a, pb, pt, z0, z1, flip = false) {
  const n = pb.length;
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n;
    if (!flip) a.t.push([V(pb[k], z0), V(pb[k1], z0), V(pt[k1], z1)], [V(pb[k], z0), V(pt[k1], z1), V(pt[k], z1)]);
    else a.t.push([V(pb[k1], z0), V(pb[k], z0), V(pt[k], z1)], [V(pb[k1], z0), V(pt[k], z1), V(pt[k1], z1)]);
  }
}
function capF(a, pts, z, up = true) {
  const c = mean(pts), n = pts.length;
  for (let k = 0; k < n; k++) { const k1 = (k + 1) % n; a.t.push(up ? [V(c, z), V(pts[k], z), V(pts[k1], z)] : [V(c, z), V(pts[k1], z), V(pts[k], z)]); }
}
function ringTop(a, po, pi, z, up = true) {
  const n = po.length;
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n;
    if (up) a.t.push([V(po[k], z), V(po[k1], z), V(pi[k1], z)], [V(po[k], z), V(pi[k1], z), V(pi[k], z)]);
    else a.t.push([V(po[k], z), V(pi[k1], z), V(po[k1], z)], [V(po[k], z), V(pi[k], z), V(pi[k1], z)]);
  }
}
/** A flat ring slab between two outlines (outer, inner) from z0 to z1, with all four faces. */
function slab(a, po, pi, z0, z1) { wallF(a, po, po, z0, z1); wallF(a, pi, pi, z0, z1, true); ringTop(a, po, pi, z1, true); ringTop(a, po, pi, z0, false); }
/** A solid frustum of an outline from zb (scale s0) to zt (scale s1). */
function solid(a, sh, c, RX, RY, zb, zt, s0 = 1, s1 = 1, L = 1) {
  for (let i = 0; i < L; i++) { const f0 = i / L, f1 = (i + 1) / L; wallF(a, P(sh, c, RX, RY, s0 + (s1 - s0) * f0), P(sh, c, RX, RY, s0 + (s1 - s0) * f1), zb + (zt - zb) * f0, zb + (zt - zb) * f1); }
  capF(a, P(sh, c, RX, RY, s0), zb, false); capF(a, P(sh, c, RX, RY, s1), zt, true);
}
/** A hollow bowl: rounded profile from scale s0 at zb to `top` at zt, wall w (fraction of the radius), floor thickness fl. Returns the inner scale at height fraction f. */
function bowl(a, sh, c, RX, RY, zb, zt, o = {}) {
  const s0 = o.s0 ?? 0.7, w = o.w ?? 0.06, L = o.L ?? 6, pw = o.p ?? 2, fl = o.fl ?? 10, top = o.top ?? 1, wy = w * RX / RY;
  const prof = (f) => s0 + (top - s0) * (1 - Math.pow(1 - f, pw));
  for (let i = 0; i < L; i++) {
    const f0 = i / L, f1 = (i + 1) / L;
    wallF(a, P(sh, c, RX, RY, prof(f0)), P(sh, c, RX, RY, prof(f1)), zb + (zt - zb) * f0, zb + (zt - zb) * f1);
    const g = (f) => P(sh, c, RX, RY, mx(0.04, prof(f) - w), mx(0.04, prof(f) - wy));
    wallF(a, g(f0), g(f1), zb + fl + (zt - zb - fl) * f0, zb + fl + (zt - zb - fl) * f1, true);
  }
  ringTop(a, P(sh, c, RX, RY, top), P(sh, c, RX, RY, top - w, top - wy), zt, true);
  capF(a, P(sh, c, RX, RY, s0), zb, false);
  capF(a, P(sh, c, RX, RY, mx(0.04, s0 - w), mx(0.04, s0 - wy)), zb + fl, true);
  return { inner: (f) => prof(f) - w, prof };
}
const polyOf = (a, pts, layer = 'EQUIP') => a.poly(pts, layer);

/** Round pipe through points with small ball joints (no twist where it bends). */
function pipe(a, pts, r, seg = 12, joints = true, smooth = false) {
  if (smooth) { a.tube(pts, pts.map(() => r), seg); return; }
  for (let k = 0; k < pts.length - 1; k++) a.tube([pts[k], pts[k + 1]], [r, r], seg);
  if (joints) for (let k = 1; k < pts.length - 1; k++) a.ell(pts[k][0], pts[k][1], pts[k][2], r, r, r, 10, 6);
}
/** A swan neck in the Y-Z plane at x: rise to zBase+zRise, arch of radius R toward the front (-Y), tip dropping `drop`. */
function neck(a, x, y0, zBase, zRise, R, drop, r, sweep = PI, seg = 12) {
  const pts = [[x, y0, zBase], [x, y0, zBase + zRise]];
  const n = 8;
  for (let k = 1; k <= n; k++) { const t = sweep * k / n; pts.push([x, y0 - R + R * Math.cos(t), zBase + zRise + R * Math.sin(t)]); }
  const e = pts[pts.length - 1];
  pts.push([x + 0, e[1] - Math.sin(sweep - PI / 2 + PI / 2) * 0, e[2] - drop]);
  pipe(a, pts, r, seg, false, true);
  a.cyl(x, e[1], e[2] - drop - 4, e[2] - drop + 2, r * 1.2, seg);   // aerator
  return e[1];
}
/** A lever handle: round base, short post and a sloped lever toward +side. */
function lever(a, x, y, z, post, len, r, side = 1, up = 0.35) {
  a.cyl(x, y, z, z + post, r * 1.5, 12);
  a.ell(x, y, z + post, r * 1.5, r * 1.5, r * 0.8, 10, 5);
  pipe(a, [[x, y, z + post], [x + side * len * 0.5, y, z + post + len * 0.5 * up], [x + side * len, y, z + post + len * up]], r, 8);
  a.ell(x + side * len, y, z + post + len * up, r * 1.5, r * 1.1, r * 1.1, 8, 5);
}
function drain(a, x, y, z, r, o = {}) {
  const ring = sq16(x, y, r), inner = sq16(x, y, r * 0.78);
  slab(a, ring, inner, z, z + (o.t ?? 3));
  a.cyl(x, y, z, z + 1.5, r * 0.8, 16);
  for (let k = 0; k < 4; k++) { const t = (PI / 4) * k; a.tube([[x - Math.cos(t) * r * 0.78, y - Math.sin(t) * r * 0.78, z + 2], [x + Math.cos(t) * r * 0.78, y + Math.sin(t) * r * 0.78, z + 2]], [1.6, 1.6], 6); }
  a.cyl(x, y, z + 1.5, z + (o.t ?? 3) + 1.5, r * 0.22, 10);
  if (!o.noPlan) { a.circ(x, y, r, 'EQUIP-DETAIL'); a.circ(x, y, r * 0.78, 'EQUIP-DETAIL'); }
}
const sq16 = (x, y, r, n = 24) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(2 * PI * i / n), y + r * Math.sin(2 * PI * i / n)]);
const circPts = sq16;

// ---------- lavatories ----------
/** kind: ped | wall | acc | drop. */
function lav(a, name, kind) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const rd = kind === 'acc' ? mn(40, H * 0.3) : mn(72, H * 0.4);          // rim drop below the top of the box
  const rim = Z1 - rd;
  const fh = rd - 4;
  const back = kind === 'drop' ? 0 : 24;                                   // splash thickness
  const dep = kind === 'ped' ? 160 : kind === 'acc' ? H - rd - 40 : mn(130, rim - Z0 - 30);
  const RX = (W - (kind === 'drop' ? 0 : 0)) / 2, RYfull = (D - back) / 2;
  const cy = YB - back - RYfull, c = [cx, cy];
  const sh = SQ(kind === 'drop' ? 3.4 : 3.0, 32);
  const flange = kind === 'drop';
  const bs = flange ? 0.84 : 0.985;
  const RXb = RX * bs, RYb = RYfull * bs;
  const zb = rim - dep;
  const bw = bowl(a, sh, c, RXb, RYb, zb, rim - (flange ? 12 : 0), { s0: 0.55, w: 0.07, L: 6, top: 1, fl: 10 });
  a.poly(P(sh, c, RXb, RYb, 1), 'EQUIP');
  a.poly(P(sh, c, RXb, RYb, 0.9), 'EQUIP-DETAIL');
  if (flange) {
    const po = P(SQ(10, 32), c, RX, RYfull, 1), pi = P(sh, c, RXb, RYb, 0.93);
    slab(a, po, pi, rim - 14, rim);
    a.poly(po, 'EQUIP');
    for (const dx of [-0.42, 0, 0.42]) a.circ(cx + dx * W * (W > 480 ? 0.7 : 0.9), YB - 40, 11, 'EQUIP-DETAIL');
  } else {
    a.box(X0, YB - back, rim - 6, X1, YB, Z1);                           // splash
    a.rect(X0, YB - back, X1, YB, 'EQUIP');
    a.box(X0, YB - back - 14, rim - 6, X1, YB - back, rim + 2);
  }
  // overflow slot and drain
  { const f = 0.72, yw = cy - RYb * bw.inner(f), zo = zb + (rim - (flange ? 12 : 0) - zb) * f; a.box(cx - 14, yw - 1, zo - 11, cx + 14, yw + 3, zo + 11); a.line(cx - 14, cy - RYb * 0.9, cx + 14, cy - RYb * 0.9, 'EQUIP-DETAIL'); }
  drain(a, cx, cy, zb + 10, 22);
  // faucet: spout, two lever handles
  const fy = YB - (flange ? 46 : back + 16);
  a.cyl(cx, fy, rim, rim + fh * 0.18, 30, 16); a.circ(cx, fy, 30, 'EQUIP-DETAIL');
  neck(a, cx, fy, rim + fh * 0.18, fh * 0.1, fh * 0.28, fh * 0.12, mx(8, fh * 0.12), PI, 12);
  const hx = mn(W * 0.2, 80);
  for (const s of [-1, 1]) { lever(a, cx + s * hx, fy, rim, fh * 0.2, hx * 0.5, mx(5, fh * 0.07), s, 0.25); a.circ(cx + s * hx, fy, 14, 'EQUIP-DETAIL'); }
  a.line(cx, fy, cx, fy - 80, 'EQUIP-DETAIL');
  // support
  if (kind === 'ped') {
    const pc = [cx, YB - 125], psh = SQ(2.8, 24);
    solid(a, psh, pc, W * 0.30, 105, Z0, Z0 + 26, 1, 0.88, 2);
    solid(a, psh, pc, W * 0.17, 82, Z0 + 26, rim - 170, 0.98, 0.84, 4);
    solid(a, psh, pc, W * 0.26, 100, rim - 170, zb + 24, 0.84, 1.05, 3);
    a.poly(P(psh, pc, W * 0.30, 105, 1), 'EQUIP-HIDDEN');
    for (const s of [-1, 1]) a.cyl(cx + s * (W * 0.3), YB - 125, Z0, Z0 + 6, 6, 8);
  } else if (!flange) {
    a.box(cx - W * 0.34, YB - 12, zb + 6, cx + W * 0.34, YB, rim - 6);   // rear mounting plate
    a.box(cx - W * 0.3, YB - 18, zb + 6, cx - W * 0.2, YB, zb + 40); a.box(cx + W * 0.2, YB - 18, zb + 6, cx + W * 0.3, YB, zb + 40);   // wall bracket arms
    a.box(cx - 55, YB - 60, zb - 4, cx + 55, YB - 20, zb + 14);
    a.cyl(cx, cy, Z0 + 6, zb + 12, 17, 14);                             // tailpiece
    a.cyl(cx, cy, Z0, Z0 + 14, 22, 14);
    a.circ(cx, cy, 17, 'EQUIP-HIDDEN');
  } else {
    a.cyl(cx, cy, Z0 + 6, zb + 12, 17, 14);
    a.cyl(cx, cy, Z0, Z0 + 14, 22, 14);
  }
  a.log(`Added the ${kind === 'ped' ? 'pedestal basin' : kind === 'drop' ? 'drop-in basin with rim flange' : 'wall-hung basin'}, splash, faucet with lever handles, drain and support (plan and 3D).`);
}

function vanity(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const topT = 30, bowlD = 125;
  const hc = H - topT - bowlD;
  const sub = new Acc({ x: a.b.x, y: a.b.y, z: a.b.z, w: a.b.w, h: hc });
  const wide = W > 800;
  cab(sub, { doors: wide ? 2 : 1, drawers: 1, drawerH: 140, toe: 90, pull: 'bar', swing: false });
  a.add(sub.t); for (const s of sub.p) a.p.push(s);
  const rim = Z1 - topT;
  const cy = YB - 28 - (D - 28) / 2, c = [cx, cy];
  const RX = W / 2, RY = D / 2;
  const po = P(SQ(30, 36), [cx, a.cy], RX, RY, 1);
  const bx = RX * 0.78, by = (D - 120) / 2;
  const bsh = SQ(3.6, 36);
  const bc = [cx, YB - 28 - 12 - by];
  const pi = P(bsh, bc, bx, by, 0.95);
  slab(a, po, pi, rim, Z1);
  // apron block under the top, with the basin opening in it
  const ap = P(SQ(30, 36), [cx, a.cy], RX - 6, RY - 6, 1);
  slab(a, ap, P(bsh, bc, bx, by, 0.95), hc, rim);
  bowl(a, bsh, bc, bx, by, rim - bowlD + 4, rim, { s0: 0.6, w: 0.05, L: 6, top: 0.95, fl: 10 });
  a.poly(po, 'EQUIP'); a.poly(P(bsh, bc, bx, by, 0.95), 'EQUIP-DETAIL');
  a.box(X0, YB - 60, Z1, X0 + 1, YB, Z1);                               // no splash block: stay in the box
  drain(a, cx, bc[1], rim - bowlD + 14, 24);
  const fy = YB - 14;
  a.cyl(cx, fy - 4, Z1 - topT, Z1 - topT + 1, 1, 6);
  a.add([]);
  // faucet sits on the deck behind the basin: low spout inside the box
  const fh = 0;
  a.log('Added the vanity cabinet (door and drawer), counter slab with an undermount basin, drain and plan outline (plan and 3D).');
  return a;
}

// ---------- sinks ----------
function ksink(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const bar = /bar sink/i.test(name), dbl = /double/i.test(name);
  const rimT = 14, deck = bar ? 70 : 90;                                   // back deck depth for the tap holes
  const rim = Z1 - (bar ? 100 : 0);
  const po = P(SQ(14, 36), [cx, a.cy], W / 2, D / 2, 1);
  const cyb = YB - deck - (D - deck) / 2;
  const RYb = (D - deck - 40) / 2, RXtot = (W - 60) / 2;
  const n = dbl ? 2 : 1;
  const bsh = SQ(bar ? 4 : 9, 32);
  const bz = rim - rimT;
  const bd = bar ? H - 100 - 22 : mn(H - rimT - 8, 175);
  const bw = n === 2 ? (RXtot * 2 - 26) / 2 : RXtot * 2;
  for (let i = 0; i < n; i++) {
    const bx = cx - RXtot + bw / 2 + i * (bw + 26);
    const bc = [bx, cyb];
    const pin = P(bsh, bc, bw / 2, RYb, 0.93);
    slab(a, P(SQ(14, 32), bc, bw / 2 + 12, RYb + 12, 1), pin, bz, rim);   // sunk rim around each bowl
    bowl(a, bsh, bc, bw / 2, RYb, bz - bd + 14, bz, { s0: bar ? 0.55 : 0.82, w: 0.05, L: 5, p: bar ? 2 : 3, top: 0.93, fl: 8 });
    drain(a, bx, cyb + (bar ? 0 : RYb * 0.12), bz - bd + 22, bar ? 24 : 36);
    a.rect(bx - bw / 2, cyb - RYb, bx + bw / 2, cyb + RYb, 'EQUIP-DETAIL');
    a.poly(P(bsh, bc, bw / 2, RYb, 0.93), 'EQUIP');
  }
  // deck slab behind the bowls and between them
  a.poly(po, 'EQUIP');
  const dx0 = X0, dx1 = X1;
  a.box(dx0, YB - deck, bz, dx1, YB, rim);
  a.box(dx0, YF, bz, dx0 + 30, YB, rim); a.box(dx1 - 30, YF, bz, dx1, YB, rim); a.box(dx0, YF, bz, dx1, YF + 30, rim);
  if (n === 2) a.box(cx - 13, YB - deck - (D - deck), bz, cx + 13, YB - deck, rim + 0);
  if (n === 2) a.line(cx, YB - deck, cx, YF + 30, 'EQUIP-DETAIL');
  // tap holes: bosses
  const holes = bar ? 1 : 3;
  for (let i = 0; i < holes; i++) {
    const hx = holes === 1 ? cx : cx + (i - 1) * (W * 0.12 + 18), hy = YB - deck / 2;
    a.cyl(hx, hy, rim, rim + 4, 21, 16); a.cyl(hx, hy, rim + 4, rim + 5, 12, 16); a.circ(hx, hy, 21, 'EQUIP-DETAIL');
  }
  a.rect(X0, YB - deck, X1, YB - deck + 1, 'EQUIP-DETAIL');
  // overflow slots
  a.box(cx - 22, YB - deck - 4, bz - 40, cx - 6, YB - deck + 0, bz - 18);
  if (bar) {                                                              // a low bar faucet on the deck
    const fy = YB - deck / 2;
    a.cyl(cx, fy, rim, rim + 14, 26, 14);
    neck(a, cx, fy, rim + 14, 18, 28, 14, 9, PI, 12);
    lever(a, cx + 36, fy, rim, 8, 26, 6, 1, 0.3);
  }
  a.log(`Added the ${dbl ? 'double' : 'single'}-bowl sink: rim, ${bar ? 'bowl' : 'deep bowls'}, strainer drains, tap-hole bosses${bar ? ', a low faucet' : ''} and plan (plan and 3D).`);
}

function utilTub(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const splash = 110, rim = Z1 - splash, dep = 340;
  const sh = SQ(9, 36), c = [cx, YB - D / 2 + 6];
  const RX = W / 2, RY = (D - 12) / 2;
  const po = P(sh, c, RX, RY, 1), pi = P(sh, c, RX, RY, 0.9);
  slab(a, po, pi, rim - 14, rim);
  bowl(a, sh, c, RX * 0.9, RY * 0.9, rim - dep, rim - 14, { s0: 0.82, w: 0.04, L: 5, p: 3, top: 1, fl: 10 });
  drain(a, cx, c[1] + RY * 0.1, rim - dep + 20, 34);
  a.box(X0, YB - 24, rim - 14, X1, YB, Z1);                                // back splash
  a.rect(X0, YB - 24, X1, YB); a.poly(po, 'EQUIP'); a.poly(pi, 'EQUIP-DETAIL');
  // apron under the rim, legs and rails
  const lr = 17;
  for (const [x, y] of [[X0 + 50, YF + 50], [X1 - 50, YF + 50], [X0 + 50, YB - 40], [X1 - 50, YB - 40]]) {
    a.cyl(x, y, Z0 + 14, rim - 14, lr, 12); a.cyl(x, y, Z0, Z0 + 14, 30, 12); a.circ(x, y, lr, 'EQUIP-HIDDEN');
  }
  const rz = Z0 + 190;
  a.box(X0 + 50, YF + 40, rz, X1 - 50, YF + 62, rz + 22); a.box(X0 + 50, YB - 62, rz, X1 - 50, YB - 40, rz + 22);
  a.box(X0 + 40, YF + 50, rz, X0 + 62, YB - 40, rz + 22); a.box(X1 - 62, YF + 50, rz, X1 - 40, YB - 40, rz + 22);
  a.box(X0 + 50, YF + 40, rim - 40, X1 - 50, YF + 54, rim - 14); a.box(X0 + 50, YB - 60, rim - 40, X1 - 50, YB - 40, rim - 14);
  a.cyl(cx, c[1] + RY * 0.1, Z0 + 120, rim - dep + 20, 19, 12);            // tailpiece and trap arm
  a.xcyl(cx, cx + 140, c[1] + RY * 0.1, Z0 + 120, 19, 12);
  // faucet on the splash, spout over the tub
  const fz = Z1 - 60;
  a.ycyl(YB - 90, YB - 24, cx, fz, 26, 14); a.circ(cx, YB - 24, 26, 'EQUIP-DETAIL');
  pipe(a, [[cx, YB - 90, fz], [cx, YB - 150, fz], [cx, YB - 190, fz - 12], [cx, YB - 205, fz - 42]], 12, 12);
  a.cyl(cx, YB - 205, fz - 60, fz - 36, 16, 12);
  for (const s of [-1, 1]) { a.ycyl(YB - 50, YB - 24, cx + s * 110, fz, 18, 12); a.xcyl(cx + s * 110 - 22, cx + s * 110 + 22, YB - 66, fz, 7, 8); a.ycyl(YB - 66, YB - 50, cx + s * 110, fz, 12, 10); }
  a.log('Added the deep utility tub on four legs with rails, splash, drain trap and spout (plan and 3D).');
}

// ---------- tubs ----------
function tub(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const corner = /corner/i.test(name), free = /freestanding/i.test(name);
  const sh = corner ? CORNER(38) : free ? SQ(2.15, 44) : SQ(9, 40);
  const c = [cx, a.cy], RX = W / 2, RY = D / 2;
  const rimT = free ? 30 : 26, zr = Z1 - rimT;
  const rw = free ? 55 : 70;
  const tIn = 1 - rw / mn(RX, RY) * (free ? 1 : 1);
  const tx = 1 - rw / RX, ty = 1 - rw / RY;
  const wy = 0.045, s0 = free ? 0.52 : corner ? 0.6 : 0.58;
  const fl = 14, zb = Z0 + (free ? 76 : corner ? 70 : 62);
  const po = P(sh, c, RX, RY, 1);
  const pin = P(sh, c, RX, RY, tx, ty);
  // outer shell
  if (free) {
    wallF(a, P(sh, c, RX, RY, 0.76), P(sh, c, RX, RY, 0.93), Z0 + 36, Z0 + (Z1 - Z0) * 0.55);
    wallF(a, P(sh, c, RX, RY, 0.93), P(sh, c, RX, RY, 1.0), Z0 + (Z1 - Z0) * 0.55, zr);
    solid(a, sh, c, RX, RY, Z0, Z0 + 36, 0.7, 0.76, 1);
    for (const [ux, uy] of [[-0.6, 0], [0.6, 0]]) { a.ell(cx + RX * ux, a.cy + RY * uy, Z0 + 12, 70, 60, 14, 12, 5); }
  } else {
    wallF(a, po, po, Z0, zr);
    capF(a, po, Z0, false);
    if (!corner) a.box(X0 + 70, YF - 5, Z0 + 70, X1 - 70, YF + 0.5, zr - 60);   // front apron panel
  }
  slab(a, po, pin.map((p) => p), zr, Z1);
  const bw = bowl(a, sh, c, RX, RY, zb, zr, { s0, w: wy, L: 7, p: 2.2, top: tx, fl, });
  // slope ledge on the bowl rim inner step is the rim slab inner edge
  const wallx = (f) => c[0] + RX * (sh.m[0] + (-1 - sh.m[0]) * bw.inner(f));
  // drain and overflow on the left end
  const dxs = -(RX * (s0 - wy) * 0.62);
  const dY = c[1] + (corner ? RY * 0.15 : 0), dX = corner ? c[0] - RX * 0.28 : cx + dxs;
  drain(a, dX, dY, zb + fl, 30);
  const fo = 0.62, zo = zb + (zr - zb) * fo;
  a.xcyl(wallx(fo), wallx(fo) + 8, dY, zo, 28, 16); a.xcyl(wallx(fo) + 6, wallx(fo) + 10, dY, zo, 14, 12);
  a.circ(wallx(fo), dY, 12, 'EQUIP-DETAIL');
  // plan
  a.poly(po, 'EQUIP'); a.poly(pin, 'EQUIP-DETAIL'); a.poly(P(sh, c, RX, RY, mx(0.3, s0 - wy)), 'EQUIP-DETAIL');
  if (!free && !corner) { a.line(X0, YB - 1, X1, YB - 1, 'EQUIP-DETAIL'); }
  // grab rim ledge for non-slip floor pattern (diamond ribs on the floor)
  const ribs = 6;
  for (let i = 0; i < ribs; i++) { const fx = cx + (i - (ribs - 1) / 2) * mn(70, RX * 0.12); if (free || corner) continue; a.box(fx - 24, a.cy - 120, zb + fl, fx + 24, a.cy - 112, zb + fl + 2); a.box(fx - 24, a.cy + 112, zb + fl, fx + 24, a.cy + 120, zb + fl + 2); }
  a.log(`Added the ${free ? 'freestanding flared shell with plinth and rolled rim' : corner ? 'corner tub on a skirted apron' : 'alcove tub with apron'}, sloped bowl, drain and overflow (plan and 3D).`);
}

// ---------- shower bases, trays ----------
function showerBase(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const roll = /roll-in/i.test(name), tray = /tray/i.test(name);
  const sh = SQ(16, 36), c = [cx, a.cy], RX = W / 2, RY = D / 2;
  const po = P(sh, c, RX, RY, 1);
  const wall = roll ? 18 : 26;
  const ci = P(sh, c, RX, RY, 1 - wall / RX, 1 - wall / RY);
  slab(a, po, ci, Z0, Z1);
  const zb = Z0 + 6;
  bowl(a, sh, c, RX * (1 - wall / RX), RY * (1 - wall / RY), zb, Z1 - 1, { s0: roll ? 0.9 : 0.74, w: 0.025, L: 5, p: 1.6, top: 1, fl: 5 });
  if (roll) {
    drain(a, cx, YB - 70, zb + 6, 50);
    for (let i = 0; i < 5; i++) a.box(X0 + 90, YF + 10 + i * 8, Z0, X1 - 90, YF + 18 + i * 8, Z0 + 3 + i * 3);   // threshold ramp
    a.line(X0 + 90, YF + 52, X1 - 90, YF + 52, 'EQUIP-DETAIL');
  } else {
    drain(a, tray ? cx + W * 0.12 : cx, a.cy, zb + 6, 46);
  }
  // sloped dish lines in plan, curb
  a.poly(po, 'EQUIP'); a.poly(ci, 'EQUIP-DETAIL');
  for (const t of [0.35, 0.65]) a.poly(P(sh, c, RX, RY, t), 'EQUIP-DETAIL');
  // threshold curb at the front (shower door sill) and a back lip
  a.box(X0 + wall, YF, Z1 - 1, X1 - wall, YF + wall * 0.7, Z1 + 0);
  a.box(X0, YF, Z0, X1, YF + 14, Z1);
  a.box(X0 + 30, YB - 14, Z0, X1 - 30, YB, Z1);
  if (roll) { a.box(X0 + 90, YB - 40, Z0 + 4, X1 - 90, YB - 20, Z0 + 7); }
  a.log(`Added the ${roll ? 'low-threshold roll-in pan with a ramp and drain' : 'sloped shower pan with curb and drain'} (plan and 3D).`);
}

function showerHead(a, x, y, z, r, nubs = 14) {
  a.cone(x, y, z + 6, z + 30, r, r * 0.45, 24);
  a.cyl(x, y, z, z + 8, r, 24);
  for (let k = 0; k < nubs; k++) { const t = 2 * PI * k / nubs; a.cyl(x + Math.cos(t) * r * 0.65, y + Math.sin(t) * r * 0.65, z - 3, z, 2.5, 6); }
  for (let k = 0; k < Math.round(nubs / 2); k++) { const t = 2 * PI * k / Math.round(nubs / 2) + 0.2; a.cyl(x + Math.cos(t) * r * 0.3, y + Math.sin(t) * r * 0.3, z - 3, z, 2.5, 6); }
  a.cyl(x, y, z - 3, z, 2.5, 6);
}

function stall(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const enc = /enclosure/i.test(name);
  const sh = SQ(16, 36), c = [cx, a.cy], RX = W / 2, RY = D / 2;
  const baseH = 100, wallT = 20;
  const po = P(sh, c, RX, RY, 1), ci = P(sh, c, RX, RY, 1 - 30 / RX, 1 - 30 / RY);
  slab(a, po, ci, Z0, Z0 + baseH);
  bowl(a, sh, c, RX - 30, RY - 30, Z0 + 8, Z0 + baseH - 2, { s0: 0.78, w: 0.02, L: 4, p: 1.6, top: 1, fl: 5 });
  drain(a, cx, a.cy + 20, Z0 + 16, 50);
  const top = Z1 - 10;
  // wall panels (back, and left; the enclosure also gets a right end)
  a.box(X0, YB - wallT, Z0 + baseH, X1, YB, Z1);
  a.box(X0, YF + (enc ? 20 : 20), Z0 + baseH, X0 + wallT, YB - wallT, Z1);
  if (enc) a.box(X1 - wallT, YF + 20, Z0 + baseH, X1, YB - wallT, Z1);
  // panel flutes and a recessed niche in the back wall
  for (let x = X0 + wallT + 60; x < X1 - 60; x += W > 1100 ? 120 : 100) a.box(x, YB - wallT - 3, Z0 + baseH + 80, x + 14, YB - wallT, Z0 + 1300);
  const nx = cx - W * 0.22;
  a.box(nx - 140, YB - wallT - 8, Z0 + 1050, nx + 140, YB - wallT, Z0 + 1060); a.box(nx - 140, YB - wallT - 8, Z0 + 1330, nx + 140, YB - wallT, Z0 + 1340);
  a.box(nx - 140, YB - wallT - 8, Z0 + 1060, nx - 130, YB - wallT, Z0 + 1330); a.box(nx + 130, YB - wallT - 8, Z0 + 1060, nx + 140, YB - wallT, Z0 + 1330);
  // fixtures on the back wall: valve, handle, arm and head
  const vx = cx + W * 0.22, fz = Z0 + 1060;
  a.ycyl(YB - wallT - 34, YB - wallT, vx, fz, 38, 20); a.circ(vx, YB - wallT - 17, 38, 'EQUIP-DETAIL');
  a.ycyl(YB - wallT - 56, YB - wallT - 34, vx, fz, 12, 12);
  pipe(a, [[vx, YB - wallT - 56, fz], [vx + 60, YB - wallT - 56, fz + 8]], 7, 8);
  a.ell(vx + 60, YB - wallT - 56, fz + 8, 12, 10, 10, 10, 6);
  const hx = cx, hz = Z0 + 1820;
  a.ycyl(YB - wallT - 10, YB - wallT, hx, hz, 28, 18);
  pipe(a, [[hx, YB - wallT - 10, hz], [hx, YB - wallT - 150, hz], [hx, YB - wallT - 190, hz - 16]], 11, 10);
  a.ell(hx, YB - wallT - 196, hz - 20, 20, 20, 20, 12, 8);
  showerHead(a, hx, YB - wallT - 210, hz - 70, 70, 14);
  a.circ(hx, YB - wallT - 210, 70, 'EQUIP-DETAIL'); a.line(hx, YB - wallT, hx, YB - wallT - 190, 'EQUIP-DETAIL');
  // glass door and fixed panel on the front, aluminium frame and pull
  const gz0 = Z0 + baseH + 6, gz1 = Z1 - 70, gy = YF + 12;
  if (enc) {
    // sliding doors on two lanes with top and bottom tracks
    a.box(X0, YF + 6, gz0 - 6, X1, YF + 38, gz0 + 8); a.box(X0, YF + 6, gz1 + 0, X1, YF + 38, gz1 + 20);
    const mid = cx + 20;
    a.frame(X0 + 20, gz0 + 8, mid + 20, gz1, YF + 28, YF + 36, 24); a.box(X0 + 44, YF + 31, gz0 + 32, mid - 4, YF + 33, gz1 - 24);
    a.frame(mid - 20, gz0 + 8, X1 - 20, gz1, YF + 10, YF + 18, 24); a.box(mid + 4, YF + 13, gz0 + 32, X1 - 44, YF + 15, gz1 - 24);
    a.box(mid - 20, YF, gz0 + 800, mid - 8, YF + 10, gz0 + 1100); a.box(mid + 8, YF + 28, gz0 + 800, mid + 20, YF + 36, gz0 + 1100);
    a.line(X0 + 20, YF + 33, mid + 20, YF + 33, 'EQUIP'); a.line(mid - 20, YF + 14, X1 - 20, YF + 14, 'EQUIP');
    a.line(X0, YF + 6, X1, YF + 6, 'EQUIP-DETAIL');
    for (let k = 0; k < 6; k++) a.box(X0 + 12 + k * ((W - 24) / 5.5), YB - wallT - 3, Z0 + baseH, X0 + 18 + k * ((W - 24) / 5.5), YB - wallT, Z0 + baseH + 40);
  } else {
    a.frame(X0 + wallT, gz0, X1 - 20, gz1, gy, gy + 8, 28);
    a.box(X0 + wallT + 28, gy + 3, gz0 + 28, X1 - 48, gy + 5, gz1 - 28);
    const hxp = X1 - 110;
    a.ycyl(gy - 44, gy, hxp, Z0 + 1100, 7, 10); a.ycyl(gy - 44, gy, hxp, Z0 + 1400, 7, 10);
    a.xcyl(hxp, hxp + 2, gy - 44, Z0 + 1250, 1, 4);
    a.tube([[hxp, gy - 44, Z0 + 1060], [hxp, gy - 44, Z0 + 1440]], [10, 10], 10);
    for (const z of [Z0 + 700, Z0 + 1500]) { a.box(X1 - 24, gy - 2, z, X1 - 8, gy + 14, z + 60); }
    a.line(X0 + wallT, gy, X1 - 20, gy, 'EQUIP'); a.arc(X1 - 20, gy, W - wallT - 20, 180, 270, 'EQUIP-SWING'); a.line(X1 - 20, gy, X1 - 20, gy - (W - wallT - 20), 'EQUIP-SWING');
    a.clear('door swing', X0, YF - W, X1, YF, 80);
  }
  a.rect(X0, YB - wallT, X1, YB, 'EQUIP'); a.rect(X0, YF, X0 + wallT, YB - wallT, 'EQUIP'); if (enc) a.rect(X1 - wallT, YF, X1, YB - wallT, 'EQUIP');
  a.poly(po, 'EQUIP-DETAIL');
  a.log(`Added the ${enc ? 'alcove enclosure with two sliding glass doors on tracks' : 'corner stall with a hinged glass door'}, panelled walls, niche, valve and shower head over a sloped pan (plan and 3D).`);
}

// ---------- shower columns ----------
function column(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const four = /4-function/i.test(name);
  const pw = W * 0.58, pT = 34;
  const px0 = cx - pw / 2, px1 = cx + pw / 2;
  const zTopPanel = Z1 - 150;
  a.box(px0, YB - pT, Z0 + (four ? 40 : 0), px1, YB, zTopPanel);                   // main panel
  a.box(px0 + 10, YB - pT - 8, Z0 + 150, px1 - 10, YB - pT, zTopPanel - 40);       // raised face
  a.frame(px0 + 22, Z0 + 170, px1 - 22, zTopPanel - 60, YB - pT - 12, YB - pT - 8, 8);
  if (four) { a.box(cx - 100, YB - 110, Z0, cx + 100, YB - 0, Z0 + 40); a.rect(cx - 100, YB - 110, cx + 100, YB, 'EQUIP-DETAIL'); a.cyl(cx, YB - 60, Z0, Z0 + 46, 90, 20); }
  // body jets in a column
  const nj = four ? 4 : 3;
  for (let i = 0; i < nj; i++) {
    const z = Z0 + (four ? 520 : 330) + i * (four ? 150 : 120);
    for (const s of [-1, 1]) { a.ycyl(YB - pT - 28, YB - pT - 8, cx + s * pw * 0.28, z, 15, 14); a.ycyl(YB - pT - 34, YB - pT - 28, cx + s * pw * 0.28, z, 8, 10); a.circ(cx + s * pw * 0.28, YB - pT - 20, 15, 'EQUIP-DETAIL'); }
  }
  // diverter and temperature knobs
  const kz = Z0 + (four ? 380 : 200);
  for (let i = 0; i < (four ? 4 : 3); i++) {
    const kx = cx + (i - ((four ? 4 : 3) - 1) / 2) * (pw * 0.26);
    a.ycyl(YB - pT - 34, YB - pT - 8, kx, kz, 15, 16); a.ycyl(YB - pT - 40, YB - pT - 34, kx, kz, 11, 12);
    a.box(kx - 2.5, YB - pT - 40, kz - 14, kx + 2.5, YB - pT - 34, kz + 14); a.circ(kx, YB - pT - 20, 15, 'EQUIP-DETAIL');
  }
  // hand shower in a holder near the top of the panel, and its hose
  const hz = zTopPanel - 190;
  a.box(cx - 24, YB - pT - 40, hz - 70, cx + 24, YB - pT - 8, hz + 70);
  a.tube([[cx, YB - pT - 52, hz - 80], [cx, YB - pT - 52, hz + 100]], [14, 20], 14);
  a.ell(cx, YB - pT - 52, hz + 102, 22, 18, 24, 14, 8);
  pipe(a, [[cx, YB - pT - 52, hz - 80], [cx, YB - pT - 40, hz - 110], [cx + pw * 0.3, YB - pT - 30, Z0 + 260]], 5, 8);
  // rain head on an arm
  const ay = YB - pT - 4, ht = Z1 - 40;
  a.cyl(cx, YB - 40, zTopPanel, ht, 16, 14);
  pipe(a, [[cx, YB - 40, ht - 6], [cx, YB - 70, ht], [cx, YB - D * 0.5, ht - 4]], 10, 10);
  const R = mn(D / 2 - 6, 74);
  a.cone(cx, YB - D / 2, ht - 22, ht - 6, R, R * 0.4, 24); a.cyl(cx, YB - D / 2, ht - 30, ht - 20, R, 26);
  for (let k = 0; k < 16; k++) { const t = 2 * PI * k / 16; a.cyl(cx + Math.cos(t) * R * 0.68, YB - D / 2 + Math.sin(t) * R * 0.68, ht - 34, ht - 30, 2.5, 6); }
  a.rect(px0, YB - pT, px1, YB); a.circ(cx, YB - D / 2, R, 'EQUIP'); a.line(cx, YB - 40, cx, YB - D / 2, 'EQUIP-DETAIL');
  for (let i = 0; i < nj; i++) for (const s of [-1, 1]) a.circ(cx + s * pw * 0.28, YB - pT - 20, 15, 'EQUIP-DETAIL');
  a.log(`Added the shower column: panel, ${four ? 'four' : 'three'}-function knobs, body jets, hand shower on a holder with hose and a rain head on an arm (plan and 3D).`);
}

// ---------- bidets ----------
function bidet(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const rim = Z1 - 36, deckD = 150;
  const sh = SQ(2.4, 36);
  const RY = (D - deckD + 40) / 2, cy = YF + RY, c = [cx, cy], RX = W / 2;
  bowl(a, sh, c, RX, RY, Z0 + 150, rim, { s0: 0.62, w: 0.075, L: 6, p: 1.8, top: 1, fl: 12 });
  // pedestal base and floor flange
  solid(a, SQ(2.4, 28), [cx, cy + RY * 0.2], RX * 0.62, RY * 0.6, Z0 + 16, Z0 + 160, 0.78, 1.0, 3);
  solid(a, SQ(2.8, 28), [cx, cy + RY * 0.2], RX * 0.7, RY * 0.66, Z0, Z0 + 16, 1.0, 0.98);
  // rear deck with the tap bar
  a.box(X0 + 10, YB - deckD, rim - 90, X1 - 10, YB, rim);
  a.box(X0 + 4, YB - deckD + 20, rim - 20, X1 - 4, YB, rim + 0.5);
  const fy = YB - 46;
  a.ycyl(fy - 6, fy + 6, cx, rim, 0.1, 4);
  a.cyl(cx, fy, rim, rim + 12, 34, 18);
  neck(a, cx, fy, rim + 12, 0, 32, 14, 11, PI * 0.55, 12);
  for (const s of [-1, 1]) { a.cyl(cx + s * 100, fy, rim, rim + 22, 24, 16); a.cyl(cx + s * 100, fy, rim + 22, rim + 28, 14, 14); for (let k = 0; k < 4; k++) { const t = k * PI / 2 + 0.4; a.tube([[cx + s * 100, fy, rim + 28], [cx + s * 100 + Math.cos(t) * 20, fy + Math.sin(t) * 20, rim + 30]], [4, 4], 6); } a.circ(cx + s * 100, fy, 24, 'EQUIP-DETAIL'); }
  a.cyl(cx + 62, fy - 22, rim, rim + 22, 7, 8); a.cyl(cx + 62, fy - 22, rim + 22, rim + 30, 11, 10);      // pop-up drain knob
  // overflow and drain
  drain(a, cx, cy + RY * 0.1, Z0 + 150 + 12, 24);
  a.box(cx - 18, cy + RY - 40, rim - 70, cx + 18, cy + RY - 33, rim - 40);
  // plan
  a.poly(P(sh, c, RX, RY, 1), 'EQUIP'); a.poly(P(sh, c, RX, RY, 0.9), 'EQUIP-DETAIL');
  a.rect(X0 + 10, YB - deckD, X1 - 10, YB, 'EQUIP'); a.circ(cx, fy, 34, 'EQUIP-DETAIL'); a.circ(cx - 100, fy, 24, 'EQUIP-DETAIL'); a.circ(cx + 100, fy, 24, 'EQUIP-DETAIL');
  a.poly(P(SQ(2.8, 28), [cx, cy + RY * 0.2], RX * 0.7, RY * 0.66, 1), 'EQUIP-HIDDEN');
  a.log('Added the bidet: rimmed bowl, pedestal, rear tap deck with spout, two handles, pop-up drain and overflow (plan and 3D).');
}

// ---------- drinking fountain ----------
function fountain(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const bz = Z0 + 190, bd = 80;
  a.box(X0 + 10, YB - 14, Z0, X1 - 10, YB, Z1 - 20);                                      // back plate
  a.rect(X0 + 10, YB - 14, X1 - 10, YB);
  // lower basin
  const sh = SQ(3.4, 32), bc = [cx, YB - 14 - (D - 20) / 2], RX = W / 2 - 14, RY = (D - 20) / 2 - 6;
  bowl(a, sh, bc, RX, RY, bz - bd, bz, { s0: 0.55, w: 0.07, L: 5, p: 2, top: 1, fl: 8 });
  slab(a, P(SQ(8, 32), bc, RX + 8, RY + 8, 1), P(sh, bc, RX, RY, 0.94), bz - 4, bz);
  a.poly(P(SQ(8, 32), bc, RX + 8, RY + 8, 1), 'EQUIP'); a.poly(P(sh, bc, RX, RY, 0.93), 'EQUIP-DETAIL');
  // underside housing
  a.box(X0 + 40, YB - 120, Z0, X1 - 40, YB - 14, bz - bd + 10);
  a.rect(X0 + 40, YB - 120, X1 - 40, YB - 14, 'EQUIP-HIDDEN');
  drain(a, bc[0] + RX * 0.5, bc[1] + RY * 0.2, bz - bd + 10, 20);
  // bubbler at the back, with push button on the front edge
  a.cyl(cx - RX * 0.4, YB - 50, bz, bz + 40, 12, 12);
  pipe(a, [[cx - RX * 0.4, YB - 50, bz + 40], [cx - RX * 0.4, YB - 62, bz + 52], [cx - RX * 0.4, YB - 88, bz + 52]], 8, 10);
  a.cyl(cx - RX * 0.4, YB - 90, bz + 48, bz + 56, 11, 10);
  a.circ(cx - RX * 0.4, YB - 62, 12, 'EQUIP-DETAIL');
  a.ycyl(YF + 6, YF + 28, cx + RX * 0.55, bz - 36, 22, 16); a.ycyl(YF + 0, YF + 6, cx + RX * 0.55, bz - 36, 16, 16);
  a.box(cx + RX * 0.55 - 20, YB - 40, Z0 + 80, cx + RX * 0.55 + 20, YF + 28, Z0 + 90);
  // bottle filler: housing above the basin with sensor and spout
  const hz0 = bz + 160, hz1 = Z1 - 28;
  a.box(cx - 130, YB - 14 - 120, hz0, cx + 130, YB - 14, hz1);
  a.box(cx - 120, YB - 14 - 120 - 4, hz0 + 10, cx + 120, YB - 14 - 116, hz1 - 10);
  a.ell(cx, YB - 14 - 60, hz1, 130, 60, 18, 18, 6);
  a.cyl(cx, YB - 14 - 120 - 4, hz0 + 90, hz0 + 94, 28, 16);
  a.ycyl(YB - 14 - 120 - 8, YB - 14 - 120 - 4, cx, hz1 - 80, 16, 16);                      // sensor window
  a.box(cx - 55, YB - 14 - 150, hz0 + 10, cx + 55, YB - 14 - 120, hz0 + 70);               // spout head
  pipe(a, [[cx, YB - 14 - 120, hz0 + 38], [cx, YB - 14 - 140, hz0 + 38]], 14, 12);
  a.ycyl(YB - 14 - 150, YB - 14 - 124, cx, hz0 + 20, 8, 10);
  a.rect(cx - 130, YB - 14 - 120, cx + 130, YB - 14, 'EQUIP'); a.circ(cx, YB - 14 - 140, 12, 'EQUIP-DETAIL');
  // wall mounting bolts
  for (const [x, z] of [[X0 + 24, Z0 + 30], [X1 - 24, Z0 + 30], [X0 + 24, Z1 - 50], [X1 - 24, Z1 - 50]]) a.ycyl(YB - 20, YB - 14, x, z, 6, 8);
  a.log('Added the wall fountain: basin with rolled rim and drain, bubbler, front push button, bottle-filler housing with sensor and spout, bolts (plan and 3D).');
}

// ---------- emergency shower and eyewash ----------
function emergency(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const colY = YB - 120;
  a.cyl(cx, colY, Z0, Z0 + 14, 130, 28); a.cyl(cx, colY, Z0 + 14, Z0 + 40, 70, 20);
  for (let k = 0; k < 4; k++) { const t = PI / 4 + k * PI / 2; a.cyl(cx + Math.cos(t) * 100, colY + Math.sin(t) * 100, Z0 + 14, Z0 + 20, 8, 8); a.circ(cx + Math.cos(t) * 100, colY + Math.sin(t) * 100, 8, 'EQUIP-DETAIL'); }
  a.cyl(cx, colY, Z0 + 40, Z1 - 250, 34, 20);                                         // riser
  a.cyl(cx, colY, Z1 - 260, Z1 - 230, 44, 20);
  // shower head: arm forward, tilted disc
  const hz = Z1 - 150, hy = YB - D / 2;
  pipe(a, [[cx, colY, Z1 - 250], [cx, colY, hz], [cx, colY - 80, hz + 24], [cx, hy + 10, hz + 24]], 28, 16);
  a.cone(cx, hy, hz - 40, hz + 10, 150, 90, 28); a.cyl(cx, hy, hz - 56, hz - 40, 150, 28);
  for (let r = 1; r <= 3; r++) for (let k = 0; k < r * 8; k++) { const t = 2 * PI * k / (r * 8); a.cyl(cx + Math.cos(t) * r * 42, hy + Math.sin(t) * r * 42, hz - 62, hz - 56, 3, 5); }
  a.cone(cx, hy, hz - 56, hz - 52, 150, 148, 24);
  // pull rod with a triangular handle
  const rx = cx + 120;
  pipe(a, [[cx + 100, hy, hz - 40], [rx, hy - 40, hz - 80], [rx + 40, hy - 150, hz - 300], [rx + 40, hy - 190, Z0 + 1700]], 7, 8);
  a.tube([[rx + 40, hy - 190, Z0 + 1700], [rx + 40, hy - 190, Z0 + 1600]], [6, 6], 8);
  a.tube([[rx + 40, hy - 190, Z0 + 1600], [rx - 50, hy - 190, Z0 + 1600], [rx + 40, hy - 190, Z0 + 1700]], [11, 11, 11], 10);
  a.ell(rx + 40, hy - 190, Z0 + 1700, 12, 12, 12, 8, 5);
  // eyewash: pipe from the riser, bowl, two spray heads with dust covers, push paddle
  const ez = Z0 + 1070, ec = [cx, colY - 190];
  pipe(a, [[cx, colY, ez - 150], [cx, colY - 100, ez - 150], [cx, ec[1], ez - 150]], 20, 14);
  a.cyl(cx, ec[1], ez - 150, ez - 40, 20, 14);
  const sh = SQ(2, 32);
  bowl(a, sh, ec, 150, 150, ez - 48, ez + 20, { s0: 0.6, w: 0.08, L: 5, p: 1.8, top: 1, fl: 10 });
  a.cyl(cx, ec[1], ez - 36, ez - 30, 18, 12);
  for (const s of [-1, 1]) { a.cyl(cx + s * 50, ec[1] + 50, ez + 20, ez + 70, 11, 12); a.cone(cx + s * 50, ec[1] + 50, ez + 70, ez + 100, 20, 8, 14); a.cone(cx + s * 50, ec[1] + 50, ez + 100, ez + 112, 9, 12, 12); }
  a.box(cx - 20, ec[1] - 190, ez - 150, cx + 20, ec[1] - 50, ez - 138);
  pipe(a, [[cx, ec[1] - 50, ez - 150], [cx, ec[1] - 190, ez - 130]], 6, 8);
  a.ycyl(colY - 36, colY - 30, cx, ez + 160, 60, 20);
  a.box(cx - 70, colY - 36, ez + 340, cx + 70, colY - 30, ez + 480);                      // sign plate
  a.circ(cx, colY, 130, 'EQUIP-HIDDEN'); a.circ(cx, colY, 34, 'EQUIP'); a.circ(cx, ec[1], 150, 'EQUIP'); a.circ(cx, ec[1], 138, 'EQUIP-DETAIL');
  a.circ(cx, hy, 150, 'EQUIP-HIDDEN'); a.line(cx, colY, cx, hy, 'EQUIP-DETAIL');
  a.log('Added the emergency station: floor flange and riser, tilted shower head with pull rod, round eyewash bowl with two covered sprays, paddle and sign (plan and 3D).');
}

// ---------- drains ----------
function floorDrain(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const r = W / 2, cy = a.cy;
  const rt = Z1 - 12;
  slab(a, circPts(cx, cy, r, 40), circPts(cx, cy, r * 0.84, 40), rt, Z1);
  // body below: a tapering cup
  wallF(a, circPts(cx, cy, r * 0.5, 28), circPts(cx, cy, r * 0.84, 28), Z0 + 4, rt);
  wallF(a, circPts(cx, cy, r * 0.42, 28), circPts(cx, cy, r * 0.78, 28), Z0 + 8, rt, true);
  capF(a, circPts(cx, cy, r * 0.5, 28), Z0 + 4, false); capF(a, circPts(cx, cy, r * 0.42, 28), Z0 + 8, true);
  a.cyl(cx, cy, Z0, Z0 + 8, r * 0.34, 20);
  // strainer plate with concentric rings and spokes
  a.cyl(cx, cy, rt - 3, rt, r * 0.8, 36);
  slab(a, circPts(cx, cy, r * 0.8, 36), circPts(cx, cy, r * 0.66, 36), rt, rt + 5);
  slab(a, circPts(cx, cy, r * 0.5, 32), circPts(cx, cy, r * 0.4, 32), rt, rt + 4);
  slab(a, circPts(cx, cy, r * 0.22, 24), circPts(cx, cy, r * 0.12, 24), rt, rt + 4);
  for (let k = 0; k < 12; k++) { const t = 2 * PI * k / 12; a.tube([[cx + Math.cos(t) * r * 0.12, cy + Math.sin(t) * r * 0.12, rt + 2], [cx + Math.cos(t) * r * 0.8, cy + Math.sin(t) * r * 0.8, rt + 2]], [2, 2], 6); }
  a.cyl(cx, cy, rt, rt + 5, r * 0.1, 16);
  for (let k = 0; k < 4; k++) { const t = PI / 4 + k * PI / 2; a.cyl(cx + Math.cos(t) * r * 0.9, cy + Math.sin(t) * r * 0.9, Z1 - 4, Z1, 3, 8); a.circ(cx + Math.cos(t) * r * 0.9, cy + Math.sin(t) * r * 0.9, 3, 'EQUIP-DETAIL'); }
  a.circ(cx, cy, r, 'EQUIP'); a.circ(cx, cy, r * 0.8, 'EQUIP-DETAIL'); a.circ(cx, cy, r * 0.5, 'EQUIP-DETAIL'); a.circ(cx, cy, r * 0.22, 'EQUIP-DETAIL');
  a.line(cx - r * 0.8, cy, cx + r * 0.8, cy, 'EQUIP-DETAIL'); a.line(cx, cy - r * 0.8, cx, cy + r * 0.8, 'EQUIP-DETAIL');
  a.log('Added the round floor drain: flange with bolts, tapered body, strainer plate with rings and spokes (plan and 3D).');
}

function floorSink(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const cy = a.cy, r = W / 2;
  const sq = SQ(14, 32);
  const po = P(sq, [cx, cy], r, r, 1), pi = P(sq, [cx, cy], r, r, 0.78);
  slab(a, po, pi, Z1 - 16, Z1);
  const rr = r * 0.78;
  wallF(a, circPts(cx, cy, rr * 0.6, 32), circPts(cx, cy, rr, 32), Z0 + 6, Z1 - 16);
  wallF(a, circPts(cx, cy, rr * 0.52, 32), circPts(cx, cy, rr * 0.93, 32), Z0 + 14, Z1 - 16, true);
  capF(a, circPts(cx, cy, rr * 0.6, 32), Z0 + 6, false); capF(a, circPts(cx, cy, rr * 0.52, 32), Z0 + 14, true);
  a.cyl(cx, cy, Z0, Z0 + 8, rr * 0.35, 20);
  // dome strainer: three latitude rings and eight meridian bars
  const zc = Z1 - 18, dr = rr * 0.9;
  a.cyl(cx, cy, zc - 2, zc, dr, 32);
  for (const [f, h] of [[1.0, 0.0], [0.82, 0.38], [0.5, 0.78]]) {
    slab(a, circPts(cx, cy, dr * f, 28), circPts(cx, cy, dr * f * 0.9, 28), zc + dr * h * 0.55, zc + dr * h * 0.55 + 4);
  }
  for (let k = 0; k < 8; k++) {
    const t = 2 * PI * k / 8, pts = [];
    for (const [f, h] of [[1.0, 0.0], [0.82, 0.38], [0.5, 0.78], [0.12, 0.97]]) pts.push([cx + Math.cos(t) * dr * f * 0.95, cy + Math.sin(t) * dr * f * 0.95, zc + dr * h * 0.55 + 2]);
    pipe(a, pts, 2.2, 6);
  }
  a.ell(cx, cy, zc + dr * 0.56, 6, 6, 4, 8, 5);
  a.poly(po, 'EQUIP'); a.poly(pi, 'EQUIP-DETAIL'); a.circ(cx, cy, dr, 'EQUIP-DETAIL'); a.circ(cx, cy, dr * 0.5, 'EQUIP-DETAIL');
  for (let k = 0; k < 8; k++) { const t = 2 * PI * k / 8; a.line(cx, cy, cx + Math.cos(t) * dr, cy + Math.sin(t) * dr, 'EQUIP-DETAIL'); }
  a.log('Added the floor sink: square flange, round receptor body, domed strainer cage and plan (plan and 3D).');
}

function linearDrain(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const cy = a.cy;
  a.box(X0, YF, Z1 - 4, X1, YB, Z1);                                                     // flange
  a.box(X0 + 4, YF + 6, Z0, X1 - 4, YF + 10, Z1 - 4); a.box(X0 + 4, YB - 10, Z0, X1 - 4, YB - 6, Z1 - 4);   // channel walls
  a.box(X0 + 4, YF + 6, Z0, X0 + 8, YB - 6, Z1 - 4); a.box(X1 - 8, YF + 6, Z0, X1 - 4, YB - 6, Z1 - 4);
  a.box(X0 + 8, YF + 10, Z0, X1 - 8, YB - 10, Z0 + 4);
  // grate: two rails and cross bars (slots)
  a.box(X0 + 4, YF + 10, Z1 - 12, X1 - 4, YF + 14, Z1 - 4); a.box(X0 + 4, YB - 14, Z1 - 12, X1 - 4, YB - 10, Z1 - 4);
  const n = Math.round(W / 12);
  for (let i = 0; i < n; i++) { const x = X0 + 10 + i * ((W - 20) / n); a.box(x, YF + 14, Z1 - 12, x + (W - 20) / n - 4.5, YB - 14, Z1 - 8); }
  a.cyl(cx, cy, Z0 - 0, Z0 + 4, 12, 12);
  a.cyl(cx - W * 0.25, cy, Z0, Z0 + 6, 7, 10);
  a.rect(X0, YF, X1, YB, 'EQUIP'); a.rect(X0 + 4, YF + 10, X1 - 4, YB - 10, 'EQUIP-DETAIL');
  for (let i = 1; i < 24; i++) { const x = X0 + (W * i) / 24; a.line(x, YF + 12, x, YB - 12, 'EQUIP-DETAIL'); }
  a.log('Added the linear drain: flanged channel, slotted grate bars and outlet (plan and 3D).');
}

// ---------- faucets and fittings ----------
function hoseBibb(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const zc = Z0 + H * 0.62;
  a.box(cx - W * 0.42, YB - 5, Z0 + 4, cx + W * 0.42, YB, Z1 - 4);                      // flange plate
  for (const z of [Z0 + 14, Z1 - 14]) a.ycyl(YB - 7, YB - 5, cx, z, 5, 10);
  a.ycyl(YB - 26, YB - 5, cx, zc, 17, 18);                                               // body
  a.ycyl(YB - 36, YB - 26, cx, zc, 20, 6);                                               // hex nut
  a.ycyl(YB - 48, YB - 36, cx, zc, 14, 14);
  pipe(a, [[cx, YB - 48, zc], [cx, YB - 56, zc - 6], [cx, YB - 58, zc - 20]], 13, 14);
  a.cyl(cx, YB - 58, Z0 + 4, zc - 20, 13, 16);                                           // spout drop
  for (let k = 0; k < 4; k++) a.cyl(cx, YB - 58, Z0 + 3 + k * 4, Z0 + 5 + k * 4, 15.5, 16); // hose threads
  // handle stem and wheel on top
  a.cyl(cx, YB - 24, zc + 14, Z1 - 12, 6, 10);
  a.cyl(cx, YB - 24, Z1 - 12, Z1 - 6, 23, 18);
  for (let k = 0; k < 4; k++) { const t = k * PI / 2 + PI / 4; a.tube([[cx, YB - 24, Z1 - 9], [cx + Math.cos(t) * 24, YB - 24 + Math.sin(t) * 24, Z1 - 9]], [3.5, 3.5], 6); }
  a.cyl(cx, YB - 24, Z1 - 6, Z1, 4, 8);
  a.rect(cx - W * 0.42, YB - 5, cx + W * 0.42, YB); a.circ(cx, YB - 58, 14, 'EQUIP'); a.circ(cx, YB - 24, 23, 'EQUIP-DETAIL'); a.line(cx, YB - 5, cx, YB - 58, 'EQUIP-DETAIL');
  a.log('Added the hose bibb: wall flange, valve body with nut, downturned spout with hose threads, wheel handle (plan and 3D).');
}

function kitchenFaucet(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const fy = YB - 50;
  a.cyl(cx, fy, Z0, Z0 + 8, 52, 24); a.cyl(cx, fy, Z0 + 8, Z0 + 14, 40, 24);          // base plate
  a.cyl(cx, fy, Z0 + 14, Z0 + 90, 28, 20);                                             // body
  a.cone(cx, fy, Z0 + 90, Z0 + 250, 26, 21, 20);
  const R = mn(75, (D - 120) / 2.1);
  const zt = Z1 - R - 22;
  const pts = [[cx, fy, Z0 + 250], [cx, fy, zt]];
  for (let k = 1; k <= 10; k++) { const t = PI * 0.92 * k / 10; pts.push([cx, fy - R + R * Math.cos(t), zt + R * Math.sin(t)]); }
  pipe(a, pts, 17, 14, false, true);
  const e = pts[pts.length - 1];
  // pull-down head: collar, barrel and sprayer face
  a.cyl(cx, e[1], e[2] - 60, e[2] - 4, 21, 18);
  a.cone(cx, e[1], e[2] - 150, e[2] - 60, 28, 21, 20);
  a.cyl(cx, e[1], e[2] - 156, e[2] - 150, 29, 20);
  for (let k = 0; k < 6; k++) { const t = 2 * PI * k / 6; a.cyl(cx + Math.cos(t) * 15, e[1] + Math.sin(t) * 15, e[2] - 158, e[2] - 156, 3, 6); }
  a.ell(cx, e[1], e[2] - 3, 21, 21, 8, 12, 6);
  // lever handle at the side, and a small hose guide
  a.xcyl(cx + 22, cx + 66, fy, Z0 + 150, 13, 14);
  lever(a, cx + 62, fy, Z0 + 150 - 0, 0.01, 80, 8, 1, 0.45);
  pipe(a, [[cx + 62, fy, Z0 + 150], [cx + 100, fy, Z0 + 195]], 8, 10);
  a.ell(cx + 100, fy, Z0 + 195, 14, 11, 11, 10, 6);
  a.circ(cx, fy, 52, 'EQUIP'); a.circ(cx, fy, 28, 'EQUIP-DETAIL'); a.line(cx, fy, cx, e[1], 'EQUIP-DETAIL'); a.circ(cx, e[1], 28, 'EQUIP-DETAIL'); a.line(cx, fy, cx + 100, fy, 'EQUIP-DETAIL');
  a.log('Added the pull-down kitchen faucet: base plate, tapered body, arched neck, sprayer head and side lever (plan and 3D).');
}

function grabBar(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const zc = a.cx * 0 + (Z0 + Z1) / 2, yc = YB - 36, r = 16;
  a.tube([[X0 + 40, yc, zc], [X1 - 40, yc, zc]], [r, r], 24);
  for (const s of [-1, 1]) {
    const x = cx + s * (W / 2 - 42);
    a.xcyl(x - s * 18, x + s * 3, yc, zc, r, 24);
    a.ycyl(YB - 10, yc, x, zc, 10, 14);                                                    // standoff
    a.ycyl(YB - 12, YB, x, zc, 24, 24);                                                    // mounting flange
    a.ycyl(YB - 26, YB - 12, x, zc, 20, 20);                                               // cover plate
    a.circ(x, YB - 6, 24, 'EQUIP'); a.circ(x, YB - 6, 20, 'EQUIP-DETAIL');
    for (let k = 0; k < 4; k++) { const t = k * PI / 2 + PI / 4; a.ycyl(YB - 3, YB - 1, x + Math.cos(t) * 20, zc + Math.sin(t) * 20 * 0, 1.5, 6); }
  }
  // knurled grip in the middle
  const kn = 22;
  for (let i = 0; i < kn; i++) { const x = cx - 180 + i * (360 / (kn - 1)); a.ell(x, yc, zc, 2.5, r + 1.5, r + 1.5, 10, 6); }
  a.ell(X0 + 40, yc, zc, 6, r, r, 12, 6); a.ell(X1 - 40, yc, zc, 6, r, r, 12, 6);
  a.rect(X0 + 36, yc - r, X1 - 36, yc + r, 'EQUIP'); a.line(X0 + 36, yc, X1 - 36, yc, 'EQUIP-DETAIL');
  a.log('Added the grab bar: round bar with knurled grip, end returns, standoffs, covered wall flanges (plan and 3D).');
}

function showerHeadWall(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const hz = Z0 + 28, ay = YB - D / 2, zt = Z1 - 36;
  a.ycyl(YB - 12, YB, cx, zt, 30, 22); a.ycyl(YB - 24, YB - 12, cx, zt, 22, 20);
  pipe(a, [[cx, YB - 24, zt], [cx, ay + 10, zt], [cx, ay, zt - 12], [cx, ay, zt - 40]], 11, 14);
  a.cyl(cx, ay, hz + 60, zt - 40, 10, 14);                                             // drop pipe
  a.ell(cx, ay, hz + 56, 17, 17, 17, 14, 8);
  a.cyl(cx, ay, hz + 36, hz + 50, 15, 14);
  showerHead(a, cx, ay, hz, mn(D / 2 - 6, 72), 18);
  a.circ(cx, ay, mn(D / 2 - 6, 72), 'EQUIP'); a.circ(cx, YB - 6, 30, 'EQUIP-DETAIL'); a.line(cx, YB, cx, ay, 'EQUIP-DETAIL');
  a.log('Added the shower head: wall flange, arm with a drop pipe, ball joint and a nozzled rain face (plan and 3D).');
}

function deckFaucet(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const fy = YB - 50, hx = W * 0.36;
  a.box(cx - W / 2 + 4, YB - D + 4, Z0, cx + W / 2 - 4, YB - 4, Z0 + 8);                   // deck plate
  a.rect(cx - W / 2 + 4, YB - D + 4, cx + W / 2 - 4, YB - 4, 'EQUIP-DETAIL');
  a.cyl(cx, fy, Z0 + 8, Z0 + 30, 34, 22); a.cyl(cx, fy, Z0 + 30, Z0 + 150, 15, 18);
  const R = 44;
  const pts = [[cx, fy, Z0 + 150]];
  for (let k = 1; k <= 8; k++) { const t = PI * 0.55 * k / 8; pts.push([cx, fy - R + R * Math.cos(t), Z0 + 150 + R * Math.sin(t) * 0.9]); }
  pipe(a, pts, 13, 14, false, true);
  const e = pts[pts.length - 1];
  // spout leans out and down
  const tip = [cx, e[1] - 60, e[2] - 30];
  pipe(a, [e, [cx, e[1] - 30, e[2] - 8], tip], 13, 14, false, true);
  a.cyl(cx, tip[1], tip[2] - 14, tip[2] + 4, 15, 14);
  for (const s of [-1, 1]) {
    const x = cx + s * hx;
    a.cyl(x, fy + 6, Z0 + 8, Z0 + 22, 27, 20); a.cyl(x, fy + 6, Z0 + 22, Z0 + 76, 14, 14);
    a.cyl(x, fy + 6, Z0 + 76, Z0 + 86, 20, 16);
    for (let k = 0; k < 4; k++) { const t = k * PI / 2 + PI / 4; pipe(a, [[x, fy + 6, Z0 + 86], [x + Math.cos(t) * 22, fy + 6 + Math.sin(t) * 22, Z0 + 96]], 6, 8, false); a.ell(x + Math.cos(t) * 22, fy + 6 + Math.sin(t) * 22, Z0 + 96, 8, 8, 6, 8, 5); }
    a.cyl(x, fy + 6, Z0 + 86, Z0 + 104, 5, 8);
    a.circ(x, fy + 6, 27, 'EQUIP-DETAIL'); a.circ(x, fy + 6, 14, 'EQUIP-DETAIL');
  }
  a.circ(cx, fy, 34, 'EQUIP'); a.circ(cx, tip[1], 19, 'EQUIP-DETAIL'); a.line(cx, fy, cx, tip[1], 'EQUIP-DETAIL');
  a.log('Added the deck-mounted bath faucet: deck plate, swan spout and two cross handles on bases (plan and 3D).');
}

function tubSpout(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const zc = Z1 - 44;
  a.ycyl(YB - 6, YB, cx, zc, 40, 28); a.ycyl(YB - 14, YB - 6, cx, zc, 34, 24);
  a.ycyl(YB - 34, YB - 14, cx, zc, 24, 22);
  const R = 50, yc = YB - 70;
  const pts = [[cx, YB - 34, zc], [cx, yc, zc]];
  for (let k = 1; k <= 10; k++) { const t = PI / 2 * k / 10; pts.push([cx, yc - R * Math.sin(t), zc - R + R * Math.cos(t)]); }
  const e = pts[pts.length - 1];
  pts.push([cx, e[1], e[2] - 12], [cx, e[1], Z0 + 26]);
  pipe(a, pts, 21, 18, false, true);
  e[1] += 10;
  a.cyl(cx, e[1] - 10, Z0 + 8, Z0 + 28, 24, 18);
  for (let k = 0; k < 3; k++) a.cyl(cx, e[1] - 10, Z0 + 4 + k * 3, Z0 + 5.5 + k * 3, 25.5, 18);
  // diverter knob on top
  a.cyl(cx, YB - 60, zc + 18, zc + 40, 6, 8); a.cyl(cx, YB - 60, zc + 40, zc + 60, 11, 12);
  a.ell(cx, YB - 60, zc + 62, 12, 12, 5, 10, 5);
  a.circ(cx, YB - 6, 40, 'EQUIP-DETAIL'); a.rect(cx - 21, YB - 6, cx + 21, e[1] - 10, 'EQUIP'); a.circ(cx, e[1] - 10, 24, 'EQUIP');
  a.log('Added the wall tub spout: round flange, curved spout turning down to a threaded outlet, pull-up diverter knob (plan and 3D).');
}

export default [
  [/lavatory, pedestal/i, (a, n) => lav(a, n, 'ped')],
  [/lavatory, wall-hung/i, (a, n) => lav(a, n, 'wall')],
  [/accessible lavatory/i, (a, n) => lav(a, n, 'acc')],
  [/drop-in lavatory|lavatory, drop-in/i, (a, n) => lav(a, n, 'drop')],
  [/vanity lavatory/i, vanity],
  [/kitchen sink|bar sink/i, ksink],
  [/utility sink|laundry tub/i, utilTub],
  [/bathtub|freestanding tub|corner tub/i, tub],
  [/shower base|shower tray|roll-in shower/i, showerBase],
  [/shower stall|shower enclosure/i, stall],
  [/shower column/i, column],
  [/bidet/i, bidet],
  [/drinking fountain/i, fountain],
  [/emergency shower/i, emergency],
  [/floor drain/i, floorDrain],
  [/floor sink/i, floorSink],
  [/linear shower drain/i, linearDrain],
  [/hose bibb/i, hoseBibb],
  [/kitchen faucet/i, kitchenFaucet],
  [/grab bar/i, grabBar],
  [/shower head/i, showerHeadWall],
  [/deck-mounted bath faucet/i, deckFaucet],
  [/tub spout/i, tubSpout],
];
