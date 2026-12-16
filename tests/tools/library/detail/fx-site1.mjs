/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fx-site1.mjs - real 3D and plan symbols for 55 older site/landscape items that were published as plain boxes (2026-12-16, R9 fix brief).
 * One builder per TYPE, sized from the body box (a.W, a.D, a.H); the name carries variants (panels, lamps, lit ring, canopy size).
 * Millimetres, z up, plan front at -Y, back at y = 0. All geometry is original: generic shapes, no maker or model.
 */
import { Acc } from './com-core.mjs';

const PI = Math.PI, mn = Math.min, mx = Math.max, cos = Math.cos, sin = Math.sin;
const num = (s, re, d) => { const m = re.exec(s); return m ? parseFloat(m[1]) : d; };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => mx(lo, mn(hi, v));

/** a round bar between two points (short, straight: no twist) */
const bar = (a, p, q, r, seg = 6) => { a.tube([p, q], [r, r], seg); };
/** a horizontal ring of short bars */
function ring(a, cx, cy, z, R, r, n = 16, seg = 5) {
  for (let i = 0; i < n; i++) {
    const t0 = 2 * PI * i / n, t1 = 2 * PI * (i + 1) / n;
    bar(a, [cx + R * cos(t0), cy + R * sin(t0), z], [cx + R * cos(t1), cy + R * sin(t1), z], r, seg);
  }
}
/** extrude a convex outline [[u,v],...] along w from w0 to w1; map(u,v,w) gives [x,y,z] (right-handed) */
function extrude(a, poly, w0, w1, map) {
  let ar = 0; const n = poly.length;
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; ar += p[0] * q[1] - q[0] * p[1]; }
  if (ar < 0) poly = poly.slice().reverse();
  const P = (w, p) => map(p[0], p[1], w);
  for (let i = 1; i < n - 1; i++) {
    a.t.push([P(w0, poly[0]), P(w0, poly[i + 1]), P(w0, poly[i])]);
    a.t.push([P(w1, poly[0]), P(w1, poly[i]), P(w1, poly[i + 1])]);
  }
  for (let i = 0; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n];
    a.t.push([P(w0, p), P(w0, q), P(w1, q)], [P(w0, p), P(w1, q), P(w1, p)]);
  }
  return a;
}
const extX = (a, poly, x0, x1) => extrude(a, poly, x0, x1, (u, v, w) => [w, u, v]);   // poly in (y,z)
const extY = (a, poly, y0, y1) => extrude(a, poly, y0, y1, (u, v, w) => [v, w, u]);   // poly in (z,x)
/** a frustum with n sides (flat faces), bottom z0 radius r0, top z1 radius r1 */
function frust(a, cx, cy, z0, z1, r0, r1, n = 8, rot = 0, caps = true) {
  const A = (i, r, z) => [cx + r * cos(rot + 2 * PI * i / n), cy + r * sin(rot + 2 * PI * i / n), z];
  for (let i = 0; i < n; i++) {
    const a0 = A(i, r0, z0), b0 = A(i + 1, r0, z0), a1 = A(i, r1, z1), b1 = A(i + 1, r1, z1);
    a.t.push([a0, b0, b1], [a0, b1, a1]);
    if (caps) { a.t.push([[cx, cy, z0], b0, a0], [[cx, cy, z1], a1, b1]); }
  }
  return a;
}
/** a pyramid shell: apex over a square base [x0,x1]x[y0,y1] at zb */
function pyramid(a, x0, y0, x1, y1, zb, za, cx, cy) {
  const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  for (let i = 0; i < 4; i++) {
    const p = c[i], q = c[(i + 1) % 4];
    a.t.push([[p[0], p[1], zb], [q[0], q[1], zb], [cx, cy, za]]);
  }
  return a;
}
/** diagonal chain-link mesh in the X-Z plane at y */
function mesh(a, x0, x1, z0, z1, y, sp, r) {
  const w = x1 - x0, h = z1 - z0;
  for (let c = -h; c <= w; c += sp) {
    const t0 = mx(0, -c), t1 = mn(h, w - c); if (t1 - t0 < 6) continue;
    bar(a, [x0 + c + t0, y, z0 + t0], [x0 + c + t1, y, z0 + t1], r, 4);
  }
  for (let c = 0; c <= w + h; c += sp) {
    const t0 = mx(0, c - w), t1 = mn(h, c); if (t1 - t0 < 6) continue;
    bar(a, [x0 + c - t0, y + r * 1.4, z0 + t0], [x0 + c - t1, y + r * 1.4, z0 + t1], r, 4);
  }
}
/** the same mesh in the Y-Z plane at x */
function meshY(a, y0, y1, z0, z1, x, sp, r) {
  const w = y1 - y0, h = z1 - z0;
  for (let c = -h; c <= w; c += sp) { const t0 = mx(0, -c), t1 = mn(h, w - c); if (t1 - t0 < 6) continue; bar(a, [x, y0 + c + t0, z0 + t0], [x, y0 + c + t1, z0 + t1], r, 4); }
  for (let c = 0; c <= w + h; c += sp) { const t0 = mx(0, c - w), t1 = mn(h, c); if (t1 - t0 < 6) continue; bar(a, [x + r * 1.4, y0 + c - t0, z0 + t0], [x + r * 1.4, y0 + c - t1, z0 + t1], r, 4); }
}
/** a bolt head on a plate */
const bolt = (a, x, y, z, r) => a.cyl(x, y, z, z + r * 1.1, r, 8);

/* ------------------------------------------------------------------ airfield beacon tower */
function beacon(a) {
  const { W, D, H, cx, cy, Z0, Z1 } = a;
  const headH = clamp(H * 0.075, 800, 1500), platZ = Z1 - headH;
  const zb = Z0 + 250, Lh = platZ - zb - 60;
  const bX = W / 2 * 0.9, bY = D / 2 * 0.9, tX = W / 2 * 0.5, tY = D / 2 * 0.5;
  const n = clamp(Math.round(Lh / (D * 0.55)), 5, 8);
  const rl = clamp(W * 0.016, 28, 60), rb = rl * 0.45;
  const hx = (k) => lerp(bX, tX, k / n), hy = (k) => lerp(bY, tY, k / n), zk = (k) => zb + Lh * k / n;
  const Pt = (sx, sy, k) => [cx + sx * hx(k), cy + sy * hy(k), zk(k)];
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  // footings and base plates
  for (const [sx, sy] of C) {
    const x = cx + sx * bX, y = cy + sy * bY;
    a.box(x - 260, y - 260, Z0, x + 260, y + 260, Z0 + 200);
    a.box(x - 170, y - 170, Z0 + 200, x + 170, y + 170, Z0 + 230);
    for (const [dx, dy] of [[-110, -110], [110, -110], [110, 110], [-110, 110]]) bolt(a, x + dx, y + dy, Z0 + 230, 14);
    bar(a, [x, y, Z0 + 230], [x, y, zb], rl * 1.15, 8);
    a.rect(x - 260, y - 260, x + 260, y + 260, 'EQUIP-DETAIL'); a.circ(x, y, rl * 1.5);
  }
  for (let k = 0; k < n; k++) {
    for (const [sx, sy] of C) bar(a, Pt(sx, sy, k), Pt(sx, sy, k + 1), rl, 6);
    for (let f = 0; f < 4; f++) {
      const c1 = C[f], c2 = C[(f + 1) % 4];
      bar(a, Pt(c1[0], c1[1], k + 1), Pt(c2[0], c2[1], k + 1), rb, 4);
      bar(a, Pt(c1[0], c1[1], k), Pt(c2[0], c2[1], k + 1), rb, 4);
      bar(a, Pt(c2[0], c2[1], k), Pt(c1[0], c1[1], k + 1), rb, 4);
    }
  }
  for (let k = 1; k <= n; k++) for (const [sx, sy] of C) a.ell(...Pt(sx, sy, k), rl * 1.05, rl * 1.05, rl * 1.05, 6, 4);
  // caged ladder on the front face
  const lx = [cx - 200, cx + 200];
  const yf = (z) => cy - lerp(bY, tY, (z - zb) / Lh) - 60;
  for (const x of lx) bar(a, [x, yf(zb + 200), zb + 200], [x, yf(platZ + 900), platZ + 900], 12, 6);
  for (let z = zb + 400; z < platZ + 900; z += 480) bar(a, [lx[0], yf(z), z], [lx[1], yf(z), z], 9, 4);
  for (let z = zb + 2300; z < platZ; z += 900) {
    const y0 = yf(z), pts = []; for (let i = 0; i <= 6; i++) { const t = PI * i / 6; pts.push([cx + 380 * cos(t), y0 - 60 - 380 * sin(t) * 0.8, z]); }
    for (let i = 0; i < 6; i++) bar(a, pts[i], pts[i + 1], 8, 5);
  }
  a.rect(cx - 220, cy - bY - 100, cx + 220, cy - bY - 20, 'EQUIP-DETAIL');
  // service platform with rail
  const px = tX + 280, py = tY + 280;
  a.box(cx - px, cy - py, platZ - 60, cx + px, cy + py, platZ);
  a.box(cx - px, cy - py, platZ - 120, cx + px, cy - py + 40, platZ - 60); a.box(cx - px, cy + py - 40, platZ - 120, cx + px, cy + py, platZ - 60);
  const rp = [[-px + 20, -py + 20], [px - 20, -py + 20], [px - 20, py - 20], [-px + 20, py - 20]];
  for (let i = 0; i < 4; i++) {
    const p = rp[i], q = rp[(i + 1) % 4];
    for (let s = 0; s <= 3; s++) { const x = cx + lerp(p[0], q[0], s / 3), y = cy + lerp(p[1], q[1], s / 3); bar(a, [x, y, platZ], [x, y, platZ + 1000], 14, 6); }
    bar(a, [cx + p[0], cy + p[1], platZ + 1000], [cx + q[0], cy + q[1], platZ + 1000], 16, 6);
    bar(a, [cx + p[0], cy + p[1], platZ + 520], [cx + q[0], cy + q[1], platZ + 520], 11, 6);
    bar(a, [cx + p[0], cy + p[1], platZ + 80], [cx + q[0], cy + q[1], platZ + 80], 10, 4);
  }
  // rotating beacon head: pedestal, lens drum with two lenses, dome
  const hr = clamp(W * 0.1, 200, 360), z0h = platZ + 60;
  a.cyl(cx, cy, z0h, z0h + headH * 0.22, hr * 0.55, 14);
  a.cyl(cx, cy, z0h + headH * 0.22, z0h + headH * 0.62, hr, 18);
  for (const s of [-1, 1]) {
    a.xcyl(cx + s * hr * 0.9, cx + s * hr * 1.6, cy, z0h + headH * 0.42, hr * 0.55, 14);
    a.xcyl(cx + s * hr * 1.6, cx + s * hr * 1.75, cy, z0h + headH * 0.42, hr * 0.42, 14);
  }
  a.cyl(cx, cy, z0h + headH * 0.62, z0h + headH * 0.68, hr * 1.12, 18);
  a.ell(cx, cy, z0h + headH * 0.68, hr, hr, Z1 - z0h - headH * 0.68, 18, 8);
  a.rect(cx - bX, cy - bY, cx + bX, cy + bY); a.rect(cx - tX, cy - tY, cx + tX, cy + tY, 'EQUIP-DETAIL'); a.rect(cx - px, cy - py, cx + px, cy + py, 'EQUIP-HIDDEN');
  a.line(cx - bX, cy - bY, cx + bX, cy + bY, 'EQUIP-DETAIL'); a.line(cx - bX, cy + bY, cx + bX, cy - bY, 'EQUIP-DETAIL');
  a.circ(cx, cy, hr); a.circ(cx, cy, hr * 1.75, 'EQUIP-DETAIL');
  a.log(`Added a four-leg tapered lattice with ${n} braced panels, footings, caged ladder, rail platform and a rotating beacon head (plan and 3D).`);
}

/* ------------------------------------------------------------------ airfield control tower */
function controlTower(a) {
  const { W, D, H, cx, cy, Z0, Z1 } = a;
  const bh = mn(4500, H * 0.18), mastH = mn(3600, H * 0.12), cabH = mn(4200, H * 0.17);
  const cabZ1 = Z1 - mastH, cabZ0 = cabZ1 - cabH;
  const sw = W * 0.26 / 2;                       // shaft half width
  const cR0 = sw * 1.5, cR1 = sw * 2.1;
  // base building with a parapet, window band and a door
  a.box(a.X0, a.YF + 130, Z0, a.X1, a.YB, Z0 + bh);
  a.box(a.X0 - 0, a.YF, Z0 + bh, a.X1, a.YB, Z0 + bh + 160);
  a.box(a.X0 + 150, a.YF + 150, Z0 + bh + 160, a.X1 - 150, a.YB - 150, Z0 + bh + 360);
  const nw = 6;
  for (let i = 0; i < nw; i++) {
    const x0 = a.X0 + 500 + i * (W - 1000) / nw, x1 = x0 + (W - 1000) / nw - 300;
    a.frame(x0, Z0 + 1300, x1, Z0 + bh - 700, a.YF, a.YF + 120, 90);
    a.box(x0 + 90, a.YF + 40, Z0 + 1390, x1 - 90, a.YF + 60, Z0 + bh - 790);
    a.box(x0 - 60, a.YF, Z0 + 1240, x1 + 60, a.YF + 140, Z0 + 1300);
  }
  a.box(cx - 700, a.YF + 70, Z0, cx + 700, a.YF + 130, Z0 + 2300);
  a.box(cx - 800, a.YF, Z0 + 2300, cx + 800, a.YF + 260, Z0 + 2450);
  a.box(cx - 640, a.YF + 50, Z0, cx - 20, a.YF + 70, Z0 + 2250); a.box(cx + 20, a.YF + 50, Z0, cx + 640, a.YF + 70, Z0 + 2250);
  // shaft with a lift core and stair-landing windows
  const sz0 = Z0 + bh + 360;
  a.box(cx - sw, cy - sw, sz0, cx + sw, cy + sw, cabZ0);
  a.box(cx - sw * 0.55, cy + sw, sz0, cx + sw * 0.55, cy + sw + 260, cabZ0 - 200);
  for (let z = sz0 + 2500; z < cabZ0 - 800; z += 3000) {
    for (const sx of [-1, 1]) a.box(sx > 0 ? cx + sw : cx - sw - 30, cy - 250, z, sx > 0 ? cx + sw + 30 : cx - sw, cy + 250, z + 900);
    a.box(cx - 300, cy - sw - 30, z, cx + 300, cy - sw, z + 900);
    a.box(cx - sw, cy - sw - 40, z + 1500, cx + sw, cy - sw, z + 1560);
    a.box(cx - sw, cy + sw, z + 1500, cx + sw, cy + sw + 40, z + 1560);
  }
  a.box(cx - sw - 90, cy - sw - 90, cabZ0 - 300, cx + sw + 90, cy + sw + 90, cabZ0);
  // flared cab: solid skirt, glazing, mullions and transoms
  const rot = PI / 8, n8 = 8, skirt = cabH * 0.2;
  const rAt = (z) => lerp(cR0, cR1, (z - cabZ0) / cabH);
  frust(a, cx, cy, cabZ0, cabZ0 + skirt, cR0, rAt(cabZ0 + skirt), n8, rot);
  frust(a, cx, cy, cabZ0 + skirt, cabZ1, rAt(cabZ0 + skirt) * 0.97, cR1 * 0.97, n8, rot);
  const V = (i, z, k = 1) => [cx + rAt(z) * k * cos(rot + 2 * PI * i / n8), cy + rAt(z) * k * sin(rot + 2 * PI * i / n8), z];
  for (let i = 0; i < n8; i++) {
    bar(a, V(i, cabZ0 + skirt), V(i, cabZ1), 40, 6);
    for (const z of [cabZ0 + skirt, (cabZ0 + skirt + cabZ1) / 2, cabZ1]) bar(a, V(i, z), V(i + 1, z), 30, 5);
    const mid = (z) => { const p = V(i, z), q = V(i + 1, z); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z]; };
    bar(a, mid(cabZ0 + skirt), mid(cabZ1), 18, 5);
  }
  // balcony ring with a rail
  const bR = cR0 * 1.38, bz = cabZ0;
  frust(a, cx, cy, bz - 220, bz, bR * 0.92, bR, 24, 0);
  const nr = 24;
  for (let i = 0; i < nr; i++) { const t = 2 * PI * i / nr; bar(a, [cx + bR * 0.97 * cos(t), cy + bR * 0.97 * sin(t), bz], [cx + bR * 0.97 * cos(t), cy + bR * 0.97 * sin(t), bz + 1050], 16, 5); }
  ring(a, cx, cy, bz + 1050, bR * 0.97, 22, nr, 6); ring(a, cx, cy, bz + 520, bR * 0.97, 14, nr, 5);
  // roof with overhang, parapet and the antenna mast
  const rr = cR1 * 1.18;
  frust(a, cx, cy, cabZ1, cabZ1 + 260, rr, rr * 0.93, 24, 0);
  frust(a, cx, cy, cabZ1 + 260, cabZ1 + 520, cR1 * 0.8, cR1 * 0.55, 8, rot);
  a.box(cx - 500, cy - 380, cabZ1 + 520, cx + 500, cy + 380, cabZ1 + 1100);
  bar(a, [cx, cy, cabZ1 + 1100], [cx, cy, Z1], 70, 8); bar(a, [cx, cy, Z1 - 900], [cx, cy, Z1], 35, 6);
  for (const z of [cabZ1 + 1700, cabZ1 + 2400]) { a.box(cx - 450, cy - 20, z, cx + 450, cy + 20, z + 55); a.box(cx - 20, cy - 450, z + 120, cx + 20, cy + 450, z + 175); }
  a.ell(cx + 640, cy, cabZ1 + 1500, 250, 80, 250, 12, 6);
  a.rect(a.X0, a.YF, a.X1, a.YB); a.rect(cx - sw, cy - sw, cx + sw, cy + sw, 'EQUIP-DETAIL');
  a.circ(cx, cy, bR); a.circ(cx, cy, rr, 'EQUIP-HIDDEN');
  const oct = []; for (let i = 0; i < 8; i++) oct.push([cx + cR1 * cos(rot + 2 * PI * i / 8), cy + cR1 * sin(rot + 2 * PI * i / 8)]);
  a.poly(oct, 'EQUIP-DETAIL');
  a.log('Added a base building, a stair and lift shaft, a flared octagonal glazed cab with mullions, balcony rail, roof overhang and antenna mast (plan and 3D).');
}

/* ------------------------------------------------------------------ airfield guidance and taxiway direction signs */
function glyph(a, ch, x, z, h, yf) {
  const w = h * 0.5, s = h * 0.16, y0 = yf, y1 = yf + 17;
  const x0 = x - w / 2, x1 = x + w / 2;
  switch (ch) {
    case 'I': a.box(x - s / 2, y0, z, x + s / 2, y1, z + h); break;
    case 'L': a.box(x0, y0, z, x0 + s, y1, z + h); a.box(x0, y0, z, x1, y1, z + s); break;
    case 'T': a.box(x0, y0, z + h - s, x1, y1, z + h); a.box(x - s / 2, y0, z, x + s / 2, y1, z + h); break;
    case 'E': a.box(x0, y0, z, x0 + s, y1, z + h); for (const zz of [z, z + h / 2 - s / 2, z + h - s]) a.box(x0, y0, zz, x1, y1, zz + s); break;
    case 'H': a.box(x0, y0, z, x0 + s, y1, z + h); a.box(x1 - s, y0, z, x1, y1, z + h); a.box(x0, y0, z + h / 2 - s / 2, x1, y1, z + h / 2 + s / 2); break;
    default: a.box(x0, y0, z, x0 + s, y1, z + h); a.box(x1 - s, y0, z, x1, y1, z + h); a.box(x0, y0, z + h - s, x1, y1, z + h); a.box(x0, y0, z + h / 2 - s / 2, x1, y1, z + h / 2 + s / 2);   // A, in blocks
  }
}
function arrowGlyph(a, dir, x, z, h, yf) {   // dir -1 left, +1 right
  const L = h * 1.1, s = h * 0.17, y0 = yf, y1 = yf + 17;
  a.box(x - L / 2, y0, z + h / 2 - s / 2, x + L / 2, y1, z + h / 2 + s / 2);
  const tip = x + dir * L / 2, base = tip - dir * h * 0.5;
  extY(a, [[z + h / 2, tip + dir * 0], [z + h / 2 + h * 0.4, base], [z + h / 2 - h * 0.4, base]], y0, y1);
}
function airSign(a, name, taxi) {
  const { W, D, H, X0, X1, YF, Z0, Z1, cx } = a;
  const n = num(name, /(\d)\s*panel/i, 1), panelH = num(name, /(\d+)\s*mm/i, 450);
  const cabH = mn(H * 0.82, panelH + 70), legH = H - cabH;
  const zc0 = Z0 + legH, ycab = YF + mn(D * 0.75, 150);
  a.box(X0, YF + 22, zc0, X1, ycab, Z1);
  a.frame(X0, zc0, X1, Z1, YF, YF + 30, 24);
  a.box(X0 + 4, YF + 6, zc0 - 24, X1 - 4, ycab, zc0);                      // black border bar under the cabinet
  const pw = (W - 48) / n, letters = ['E', 'L', 'T', 'H', 'A', 'I'];
  for (let i = 0; i < n; i++) {
    const xa = X0 + 24 + i * pw, xb = xa + pw;
    if (i) a.box(xa - 10, YF, zc0 + 24, xa + 10, YF + 30, Z1 - 24);
    if (taxi) a.frame(xa + 10, zc0 + 24, xb - 10, Z1 - 24, YF + 6, YF + 22, 12);
    a.box(xa + 16, YF + 18, zc0 + 30, xb - 16, YF + 24, Z1 - 30);            // lit lens
    const gh = (cabH - 60) * 0.5, gz = zc0 + (cabH - gh) / 2, xm = (xa + xb) / 2;
    if (taxi) {
      glyph(a, letters[(i * 2) % 6], xm - pw * 0.2, gz, gh, YF + 2); glyph(a, letters[(i * 2 + 1) % 6], xm - pw * 0.2 + gh * 0.8, gz, gh, YF + 2);
      arrowGlyph(a, i % 2 ? 1 : -1, xm + pw * 0.28, gz, gh, YF + 2);
    } else {
      glyph(a, letters[i % 6], xm - pw * 0.22, gz, gh, YF + 2);
      if (pw > 700) glyph(a, letters[(i + 3) % 6], xm - pw * 0.22 + gh * 0.75, gz, gh, YF + 2);
      arrowGlyph(a, i % 2 ? -1 : 1, xm + pw * 0.2, gz, gh, YF + 2);
    }
    a.line(xa, YF, xa, ycab); a.rect(xa + 16, YF + 2, xb - 16, YF + 18, 'EQUIP-DETAIL');
  }
  // two frangible / breakaway legs with a base plate and footing each
  const lr = clamp(W * 0.008, 14, 30), ymid = (YF + ycab) / 2;
  for (const x of [X0 + W * 0.2, X1 - W * 0.2]) {
    a.box(x - 110, ymid - 110, Z0, x + 110, ymid + 110, Z0 + 40);
    a.box(x - 80, ymid - 80, Z0 + 40, x + 80, ymid + 80, Z0 + 52);
    for (const [dx, dy] of [[-55, -55], [55, -55], [55, 55], [-55, 55]]) bolt(a, x + dx, ymid + dy, Z0 + 52, 7);
    a.cyl(x, ymid, Z0 + 52, zc0, lr, 10);
    a.cyl(x, ymid, Z0 + 52 + legH * 0.4, Z0 + 52 + legH * 0.4 + 14, lr * 1.5, 10);   // the break point
    a.cyl(x, ymid, zc0 - 10, zc0, lr * 1.8, 10);
    a.rect(x - 110, ymid - 110, x + 110, ymid + 110, 'EQUIP-DETAIL'); a.circ(x, ymid, lr);
  }
  a.rect(X0, YF, X1, ycab);
  a.log(`Added a ${n}-panel lit sign cabinet with border frame, lens panels, raised letters and arrows, two breakaway legs with base plates and footings (plan and 3D).`);
}

/* ------------------------------------------------------------------ jet blast fence */
function jetFence(a) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1 } = a;
  const np = Math.max(3, Math.round(W / 2000) + 1);
  const fy = YF + D * 0.28, by = YB - D * 0.1;                 // front post line and back brace foot line
  const pw = 160, t = 70;
  const px = Array.from({ length: np }, (_, i) => X0 + 120 + i * (W - 240) / (np - 1));
  for (const x of px) {
    a.box(x - 300, fy - 300, Z0, x + 300, fy + 300, Z0 + 250);                          // footing
    a.box(x - 100, fy - 100, Z0 + 250, x + 100, fy + 100, Z1 - 350);                    // post
    a.box(x - 300, by - 300, Z0, x + 300, by + 280, Z0 + 250);                          // brace footing
    for (const dx of [-200, 200]) bolt(a, x + dx, fy, Z0 + 250, 14);
    bar(a, [x, by, Z0 + 250], [x, fy + 60, Z0 + H * 0.78], 40, 8);                      // diagonal back brace
    bar(a, [x, by, Z0 + 250], [x, fy + 60, Z0 + H * 0.4], 28, 6);
    a.rect(x - 300, fy - 300, x + 300, fy + 300, 'EQUIP-DETAIL'); a.rect(x - 300, by - 300, x + 300, by + 280, 'EQUIP-HIDDEN');
    a.line(x, fy, x, by, 'EQUIP-DETAIL');
  }
  // angled baffle slats: each leans back from the front post line
  const rows = Math.max(5, Math.round((H - 500) / 380)), z0 = Z0 + 280, zt = Z1 - 450;
  const step = (zt - z0) / rows, lean = D * 0.2;
  for (let r = 0; r < rows; r++) {
    const zl = z0 + r * step;
    extX(a, [[fy - 100, zl], [fy - 100 + lean * 0.3, zl], [fy - 100 + lean, zl + step * 0.62], [fy - 100 + lean * 0.7, zl + step * 0.62]], X0 + 40, X1 - 40);
  }
  // deflector lip along the top, curving back
  extX(a, [[fy - 120, zt], [fy + 100, zt], [fy + 100 + D * 0.3, Z1 - 160], [fy + D * 0.28, Z1 - 60], [fy - 120, zt + 120]], X0 + 20, X1 - 20);
  bar(a, [X0 + 20, fy + 90, Z1 - 330], [X1 - 20, fy + 90, Z1 - 330], 38, 8);              // top rail
  bar(a, [X0 + 20, fy + 90, Z0 + 250 + 100], [X1 - 20, fy + 90, Z0 + 350], 30, 8);        // bottom rail
  a.rect(X0, fy - 110, X1, fy + 110); a.rect(X0, fy + 110, X1, fy + 110 + D * 0.3, 'EQUIP-DETAIL');
  a.log(`Added ${np} posts on footings, ${rows} angled baffle slats, a curved deflector lip, rails and diagonal back bracing (plan and 3D).`);
}

/* ------------------------------------------------------------------ navigation antenna station */
function navStation(a) {
  const { W, H, cx, cy, Z0, Z1 } = a;
  const R = W / 2 * 0.9, np = W < 15000 ? 12 : W < 25000 ? 16 : 24;
  a.cyl(cx, cy, Z0, Z0 + 140, R, 48);                                                      // counterpoise disc
  ring(a, cx, cy, Z0 + 200, R * 0.985, 60, 48, 6);                                         // raised rim
  for (let i = 0; i < 24; i++) { const t = 2 * PI * i / 24; bar(a, [cx + R * 0.14 * cos(t), cy + R * 0.14 * sin(t), Z0 + 150], [cx + R * 0.96 * cos(t), cy + R * 0.96 * sin(t), Z0 + 150], 22, 4); a.line(cx + R * 0.14 * cos(t), cy + R * 0.14 * sin(t), cx + R * 0.96 * cos(t), cy + R * 0.96 * sin(t), 'EQUIP-DETAIL'); }
  const hr = clamp(R * 0.09, 500, 1200), zh = Z0 + H * 0.4;
  a.cyl(cx, cy, Z0 + 140, Z0 + 440, hr * 1.4, 24);
  a.cyl(cx, cy, Z0 + 440, zh, hr, 24);
  for (const z of [Z0 + 800, zh - 200]) a.cyl(cx, cy, z, z + 90, hr * 1.06, 24);
  a.cone(cx, cy, zh, Z1, hr * 1.05, hr * 0.08, 24);                                         // conical radome
  ring(a, cx, cy, zh + 20, hr * 1.08, 40, 24, 5);
  const rp = R * 0.9, pz = Z0 + 140 + 1100;
  for (let i = 0; i < np; i++) { const t = 2 * PI * i / np; a.cyl(cx + rp * cos(t), cy + rp * sin(t), Z0 + 140, pz, 45, 8); a.circ(cx + rp * cos(t), cy + rp * sin(t), 45); }
  ring(a, cx, cy, pz - 40, rp, 28, np, 6); ring(a, cx, cy, pz - 560, rp, 22, np, 5);
  // equipment shelter near the edge
  const sw = clamp(R * 0.34, 2000, 3600), sd = clamp(R * 0.24, 1800, 2800), sx = cx + R * 0.5, sy = cy - R * 0.18, sh = 2600;
  a.box(sx - sw / 2, sy - sd / 2, Z0 + 140, sx + sw / 2, sy + sd / 2, Z0 + 140 + sh);
  a.box(sx - sw / 2 - 150, sy - sd / 2 - 150, Z0 + 140 + sh, sx + sw / 2 + 150, sy + sd / 2 + 150, Z0 + 140 + sh + 140);
  a.box(sx - 450, sy - sd / 2 - 60, Z0 + 140, sx + 450, sy - sd / 2, Z0 + 140 + 2050);
  a.box(sx - sw / 2 - 20, sy - 450, Z0 + 140 + 1500, sx - sw / 2, sy + 450, Z0 + 140 + 2300);
  a.cyl(sx + sw / 2 - 400, sy + sd / 2 - 400, Z0 + 140 + sh + 140, Z0 + 140 + sh + 420, 160, 12);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.985, 'EQUIP-DETAIL'); a.circ(cx, cy, hr); a.circ(cx, cy, hr * 1.4, 'EQUIP-DETAIL');
  a.rect(sx - sw / 2, sy - sd / 2, sx + sw / 2, sy + sd / 2); a.rect(sx - sw / 2 - 150, sy - sd / 2 - 150, sx + sw / 2 + 150, sy + sd / 2 + 150, 'EQUIP-HIDDEN');
  a.circ(cx, cy, rp, 'EQUIP-DETAIL');
  a.log(`Added a round counterpoise disc with raised rim and radials, a central housing under a conical radome, ${np} perimeter posts with two rails and an equipment shelter (plan and 3D).`);
}

/* ------------------------------------------------------------------ windsock mast */
function windsock(a, name) {
  const { W, D, H, cx, cy, Z0, Z1, X0 } = a;
  const lit = /lit ring/i.test(name), frang = /frangible/i.test(name);
  const px = X0 + 650, poleTop = Z1 - 760;
  const rb = 95, rt = 50;
  a.box(px - 260, cy - 260, Z0, px + 260, cy + 260, Z0 + 40);                                  // base plate
  for (const [dx, dy] of [[-190, -190], [190, -190], [190, 190], [-190, 190]]) bolt(a, px + dx, cy + dy, Z0 + 40, 14);
  a.cone(px, cy, Z0 + 40, poleTop, rb, rt, 16);
  a.cyl(px, cy, Z0 + 40, Z0 + 340, rb * 1.7, 16);
  if (frang) { a.cyl(px, cy, Z0 + 340, Z0 + 440, rb * 1.35, 16); a.cyl(px, cy, Z0 + 440, Z0 + 480, rb * 1.2, 16); for (const dy of [-1, 1]) a.box(px - 60, cy + dy * rb * 1.2 - 8, Z0 + 340, px + 60, cy + dy * rb * 1.2 + 8, Z0 + 440); }
  a.ell(px, cy, poleTop, rt * 1.6, rt * 1.6, rt * 1.6, 12, 6);
  // swivel arm and hoop ring
  const hz = poleTop + 330, hr = 430, hx = px + 520;
  bar(a, [px, cy, poleTop], [px, cy, hz], 38, 8); bar(a, [px, cy, hz], [hx, cy, hz + hr], 30, 8);
  bar(a, [px, cy, poleTop + 40], [hx - 30, cy, hz - hr * 0.8], 22, 6);
  const ptsH = []; for (let i = 0; i < 16; i++) { const t = 2 * PI * i / 16; ptsH.push([hx, cy + hr * cos(t), hz + hr * sin(t)]); }
  for (let i = 0; i < 16; i++) bar(a, ptsH[i], ptsH[(i + 1) % 16], 24, 6);
  if (lit) for (let i = 0; i < 16; i += 2) a.ell(ptsH[i][0] - 30, ptsH[i][1], ptsH[i][2], 55, 40, 55, 8, 5);
  // the striped tapered sock
  const L = mn(W - 650 - 520 - 80, 3000), nseg = 10, sx0 = hx;
  const rAt = (u) => lerp(hr * 0.96, hr * 0.32, u);
  for (let i = 0; i < nseg; i++) {
    const u0 = i / nseg, u1 = (i + 1) / nseg;
    const tb = [[sx0 + L * u0, cy, hz - (i % 2 ? 0 : 0) - L * 0.02 * u0], [sx0 + L * u1, cy, hz - L * 0.02 * u1]];
    a.tube(tb, [rAt(u0) - (i % 2 ? 24 : 0), rAt(u1) - (i % 2 ? 24 : 0)], 16);
    a.tube([[tb[1][0] - 8, cy, tb[1][2]], [tb[1][0] + 8, cy, tb[1][2]]], [rAt(u1) + 6, rAt(u1) + 6], 16);
  }
  a.circ(px, cy, 260, 'EQUIP-DETAIL'); a.rect(px - 260, cy - 260, px + 260, cy + 260); a.circ(px, cy, rb);
  a.poly([[hx, cy - hr * 0.96], [sx0 + L, cy - hr * 0.32], [sx0 + L, cy + hr * 0.32], [hx, cy + hr * 0.96]]);
  a.line(px, cy, hx, cy, 'EQUIP-DETAIL');
  a.log(`Added a tapered pole on a bolted base plate${frang ? ' with a frangible coupling' : ''}, a swivel arm, hoop ring${lit ? ' with a ring of lamps' : ''} and a striped tapered sock (plan and 3D).`);
}

/* ------------------------------------------------------------------ apron floodlight mast */
function floodMast(a, name) {
  const { W, H, cx, cy, Z0, Z1, YF } = a;
  const nl = num(name, /(\d+)\s*lamps/i, 6);
  const zs = Z0 + 340, zt = Z1 - 300, rb = mn(W * 0.38, 380), rt = rb * 0.45;
  a.box(cx - W * 0.46, cy - W * 0.46, Z0, cx + W * 0.46, cy + W * 0.46, Z0 + 300);              // footing
  a.cyl(cx, cy, Z0 + 300, Z0 + 340, rb * 1.18, 16);                                             // base plate
  for (let i = 0; i < 8; i++) { const t = 2 * PI * i / 8 + PI / 8; bolt(a, cx + rb * 1.04 * cos(t), cy + rb * 1.04 * sin(t), Z0 + 340, 22); a.circ(cx + rb * 1.04 * cos(t), cy + rb * 1.04 * sin(t), 22, 'EQUIP-DETAIL'); }
  frust(a, cx, cy, zs, zt, rb, rt, 12, 0);
  for (const f of [0.25, 0.5, 0.75]) { const z = lerp(zs, zt, f), r = lerp(rb, rt, f); frust(a, cx, cy, z, z + 40, r * 1.06, r * 1.06, 12, 0); }   // slip-joint collars
  a.box(cx - 110, cy - rb - 70, zs + 100, cx + 110, cy - rb + 10, zs + 700);                    // ladder base plate
  for (const x of [cx - 70, cx + 70]) bar(a, [x, cy - rb - 90, zs + 700], [x, cy - rb - 90, zs + 2400], 10, 5);
  for (let z = zs + 760; z < zs + 2400; z += 300) bar(a, [cx - 70, cy - rb - 90, z], [cx + 70, cy - rb - 90, z], 7, 4);
  // service platform with rail
  const pz = zt - 1500, pr = mn(W * 0.5, 520);
  frust(a, cx, cy, pz - 70, pz, pr, pr, 16, 0);
  for (let i = 0; i < 12; i++) { const t = 2 * PI * i / 12; bar(a, [cx + pr * 0.95 * cos(t), cy + pr * 0.95 * sin(t), pz], [cx + pr * 0.95 * cos(t), cy + pr * 0.95 * sin(t), pz + 950], 12, 5); }
  ring(a, cx, cy, pz + 950, pr * 0.95, 14, 12, 5); ring(a, cx, cy, pz + 480, pr * 0.95, 9, 12, 4);
  // head ring with the lamps
  const hz = zt - 80, hr = mn(W * 0.46, 470);
  ring(a, cx, cy, hz, hr, 30, nl > 8 ? 24 : 16, 6);
  for (let i = 0; i < 6; i++) { const t = 2 * PI * i / 6; bar(a, [cx + rt * cos(t), cy + rt * sin(t), zt], [cx + hr * cos(t), cy + hr * sin(t), hz], 18, 5); }
  a.cone(cx, cy, zt, Z1, rt * 1.4, rt * 0.3, 12);
  const tiers = nl > 6 ? 2 : 1, per = Math.ceil(nl / tiers);
  for (let k = 0; k < nl; k++) {
    const tier = k % tiers, j = Math.floor(k / tiers), t = 2 * PI * (j + (tier ? 0.5 : 0)) / per, z = hz - 20 - tier * 330;
    const r0 = hr * 0.85, r1 = hr * 1.2;
    a.tube([[cx + r0 * cos(t), cy + r0 * sin(t), z], [cx + r1 * cos(t), cy + r1 * sin(t), z - 70]], [95, 120], 10);
    a.ell(cx + r1 * 1.0 * cos(t), cy + r1 * sin(t), z - 75, 70, 70, 70, 8, 5);
    a.line(cx + hr * 0.5 * cos(t), cy + hr * 0.5 * sin(t), cx + r1 * cos(t), cy + r1 * sin(t), 'EQUIP-DETAIL');
  }
  a.rect(cx - W * 0.46, cy - W * 0.46, cx + W * 0.46, cy + W * 0.46); a.circ(cx, cy, rb); a.circ(cx, cy, rb * 1.18, 'EQUIP-DETAIL'); a.circ(cx, cy, pr, 'EQUIP-HIDDEN'); a.circ(cx, cy, hr, 'EQUIP-HIDDEN');
  a.log(`Added a footing and bolt ring, a tapered twelve-sided shaft with slip joints, ladder base plate, rail platform and a head ring with ${nl} floodlights (plan and 3D).`);
}

/* ------------------------------------------------------------------ area drain, catch basin grate, cleanout */
function areaDrain(a) {
  const { W, H, cx, cy, Z0, Z1 } = a, R = W / 2;
  a.cyl(cx, cy, Z0, Z0 + H * 0.3, R, 32);                                                       // flange
  a.cyl(cx, cy, Z0 + H * 0.3, Z0 + H * 0.45, R * 0.9, 32);
  ring(a, cx, cy, Z0 + H * 0.45, R * 0.78, 5, 32, 6);                                           // inner seat ring
  const dome = (r) => Z0 + H * 0.45 + (Z1 - Z0 - H * 0.45) * Math.sqrt(mx(0, 1 - (r / (R * 0.78)) ** 2));
  const nr = 16;
  for (let i = 0; i < nr; i++) {
    const t = 2 * PI * i / nr; let prev = null;
    for (let k = 0; k <= 5; k++) { const r = R * 0.78 * k / 5, p = [cx + r * cos(t), cy + r * sin(t), dome(r) + 3]; if (prev) bar(a, prev, p, 5, 5); prev = p; }
    a.line(cx + R * 0.1 * cos(t), cy + R * 0.1 * sin(t), cx + R * 0.78 * cos(t), cy + R * 0.78 * sin(t), 'EQUIP-DETAIL');
  }
  for (const f of [0.28, 0.5, 0.72]) { const r = R * 0.78 * f; ring(a, cx, cy, dome(r) + 3, r, 4.5, 24, 5); a.circ(cx, cy, r, 'EQUIP-DETAIL'); }
  a.ell(cx, cy, Z0 + H * 0.45, R * 0.76, R * 0.76, (Z1 - Z0 - H * 0.45) * 0.9, 20, 8);
  for (let i = 0; i < 4; i++) { const t = PI / 4 + i * PI / 2; bolt(a, cx + R * 0.86 * cos(t), cy + R * 0.86 * sin(t), Z0 + H * 0.3, 6); a.circ(cx + R * 0.86 * cos(t), cy + R * 0.86 * sin(t), 6, 'EQUIP-DETAIL'); }
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.9, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.78);
  a.log('Added a round flanged frame with a seat ring, a domed grate of radial and ring bars and four bolts (plan and 3D).');
}
function catchBasin(a) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1, cx, cy } = a;
  const fr = 55;
  // frame with a stepped lip and corner pockets
  a.box(X0, YF, Z0, X1, YF + fr, Z1 - 15); a.box(X0, YB - fr, Z0, X1, YB, Z1 - 15); a.box(X0, YF, Z0, X0 + fr, YB, Z1 - 15); a.box(X1 - fr, YF, Z0, X1, YB, Z1 - 15);
  a.box(X0 + 8, YF + 8, Z1 - 15, X1 - 8, YF + fr, Z1); a.box(X0 + 8, YB - fr, Z1 - 15, X1 - 8, YB - 8, Z1); a.box(X0 + 8, YF + 8, Z1 - 15, X0 + fr, YB - 8, Z1); a.box(X1 - fr, YF + 8, Z1 - 15, X1 - 8, YB - 8, Z1);
  a.box(X0 + fr, YF + fr, Z0, X1 - fr, YB - fr, Z0 + 18);                                        // inner seat ledge
  // grate bars with cross ribs
  const nb = 17, span = W - 2 * fr, pitch = span / nb, bw = pitch * 0.46;
  for (let i = 0; i < nb; i++) { const x = X0 + fr + pitch * (i + 0.5); a.box(x - bw / 2, YF + fr, Z0 + 18, x + bw / 2, YB - fr, Z1 - 8); a.line(x, YF + fr, x, YB - fr, 'EQUIP-DETAIL'); }
  for (const f of [0.25, 0.5, 0.75]) { const y = lerp(YF + fr, YB - fr, f); a.box(X0 + fr, y - 8, Z0 + 18, X1 - fr, y + 8, Z0 + 50); }
  for (const [x, y] of [[X0 + fr / 2, YF + fr / 2], [X1 - fr / 2, YF + fr / 2], [X1 - fr / 2, YB - fr / 2], [X0 + fr / 2, YB - fr / 2]]) { a.cyl(x, y, Z0 + 18, Z1 - 20, 20, 12); a.cyl(x, y, Z1 - 20, Z1, 11, 12); a.circ(x, y, 11); }
  for (const x of [cx - 120, cx + 120]) a.box(x - 25, cy - 7, Z1 - 12, x + 25, cy + 7, Z1);   // lifting slots
  a.rect(X0, YF, X1, YB); a.rect(X0 + fr, YF + fr, X1 - fr, YB - fr, 'EQUIP-DETAIL');
  a.log('Added a stepped frame, seventeen grate bars with cross ribs, corner bolts and lifting slots (plan and 3D).');
}
function cleanout(a) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1, cx, cy } = a;
  const R = mn(W, D) * 0.34;
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.55);                                                      // access box frame (top flush)
  a.box(X0 + 6, YF + 6, Z0 + H * 0.55, X1 - 6, YF + 14, Z1); a.box(X0 + 6, YB - 14, Z0 + H * 0.55, X1 - 6, YB - 6, Z1); a.box(X0 + 6, YF + 14, Z0 + H * 0.55, X0 + 14, YB - 14, Z1); a.box(X1 - 14, YF + 14, Z0 + H * 0.55, X1 - 6, YB - 14, Z1);
  a.cyl(cx, cy, Z0 + H * 0.55, Z0 + H * 0.8, R * 1.18, 28);                                      // cleanout body
  ring(a, cx, cy, Z0 + H * 0.8, R * 1.1, 6, 28, 6);
  a.cyl(cx, cy, Z0 + H * 0.8, Z1 - 4, R * 0.92, 28);                                             // screw cap
  for (let i = 0; i < 24; i++) { const t = 2 * PI * i / 24; a.cyl(cx + R * 0.95 * cos(t), cy + R * 0.95 * sin(t), Z0 + H * 0.8, Z1 - 4, 4, 5); }   // grip knurls
  a.box(cx - R * 0.3, cy - R * 0.3, Z1 - 4, cx + R * 0.3, cy + R * 0.3, Z1);                     // square drive nut
  a.box(cx - R * 0.8, cy - 5, Z1 - 3, cx + R * 0.8, cy + 5, Z1);                                 // slot
  for (const [x, y] of [[X0 + 22, YF + 22], [X1 - 22, YF + 22], [X1 - 22, YB - 22], [X0 + 22, YB - 22]]) { bolt(a, x, y, Z0 + H * 0.55, 6); a.circ(x, y, 6, 'EQUIP-DETAIL'); }
  a.rect(X0, YF, X1, YB); a.circ(cx, cy, R * 1.18); a.circ(cx, cy, R * 0.92, 'EQUIP-DETAIL'); a.rect(cx - R * 0.3, cy - R * 0.3, cx + R * 0.3, cy + R * 0.3, 'EQUIP-DETAIL');
  a.line(cx - R * 0.8, cy, cx + R * 0.8, cy, 'EQUIP-DETAIL');
  a.log('Added a flush access box with a rim, a cleanout body with a knurled screw cap, drive nut and corner screws (plan and 3D).');
}

/* ------------------------------------------------------------------ shelters */
function bikeShelter(a) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1, cx, cy } = a;
  const pr = 45, np = Math.max(2, Math.round(W / 1750) + 1), pyF = YF + 150, pyB = YB - 150;
  const eaveZ = Z0 + H * 0.78, ridge = Z1;
  a.box(X0, YF, Z0, X1, YB, Z0 + 40);                                                            // slab
  const xs = Array.from({ length: np }, (_, i) => X0 + 180 + i * (W - 360) / (np - 1));
  for (const x of xs) {
    for (const y of [pyF, pyB]) { a.box(x - 110, y - 110, Z0 + 40, x + 110, y + 110, Z0 + 50); a.cyl(x, y, Z0 + 50, eaveZ, pr, 10); a.circ(x, y, pr); a.rect(x - 110, y - 110, x + 110, y + 110, 'EQUIP-DETAIL'); }
    bar(a, [x, pyF, eaveZ], [x, cy, ridge - 60], 28, 6); bar(a, [x, pyB, eaveZ], [x, cy, ridge - 60], 28, 6);   // rafters
    bar(a, [x, pyF, eaveZ - 380], [x, pyF + 130, eaveZ - 20], 22, 5);                           // knee braces
    bar(a, [x, pyB, eaveZ - 380], [x, pyB - 130, eaveZ - 20], 22, 5);
  }
  // pitched roof panels (two slopes) and the ridge cap
  extX(a, [[YF, eaveZ - 40], [YF + 40, eaveZ - 90], [cy, ridge - 20], [cy, ridge]], X0 - 0, X1);
  extX(a, [[YB, eaveZ - 40], [YB - 40, eaveZ - 90], [cy, ridge - 20], [cy, ridge]], X0 - 0, X1);
  bar(a, [X0, cy, ridge], [X1, cy, ridge], 32, 8);
  bar(a, [X0, YF + 30, eaveZ - 40], [X1, YF + 30, eaveZ - 40], 30, 8); bar(a, [X0, YB - 30, eaveZ - 40], [X1, YB - 30, eaveZ - 40], 30, 8);
  for (let i = 1; i < 4; i++) { bar(a, [X0, lerp(YF, cy, i / 4), lerp(eaveZ, ridge, i / 4) - 55], [X1, lerp(YF, cy, i / 4), lerp(eaveZ, ridge, i / 4) - 55], 14, 5); }
  // twelve-bike rack: six inverted U loops at the back with a kerb rail
  const nu = 6, pitch = (W - 700) / nu, hw0 = 200;
  for (let i = 0; i < nu; i++) {
    const x = X0 + 350 + pitch * (i + 0.5), y = pyB - 350, zt = Z0 + 40 + 780;
    bar(a, [x - hw0, y, Z0 + 40], [x - hw0, y, zt - 120], 15, 8); bar(a, [x + hw0, y, Z0 + 40], [x + hw0, y, zt - 120], 15, 8);
    bar(a, [x - hw0, y, zt - 120], [x - hw0 + 60, y, zt], 15, 8); bar(a, [x - hw0 + 60, y, zt], [x + hw0 - 60, y, zt], 15, 8); bar(a, [x + hw0 - 60, y, zt], [x + hw0, y, zt - 120], 15, 8);
    for (const sx of [-1, 1]) a.box(x + sx * hw0 - 50, y - 50, Z0 + 40, x + sx * hw0 + 50, y + 50, Z0 + 46);
    a.line(x - hw0, y, x + hw0, y); a.circ(x - hw0, y, 15); a.circ(x + hw0, y, 15);
  }
  a.box(X0 + 200, pyB - 80, Z0 + 40, X1 - 200, pyB - 20, Z0 + 330);                              // back kick panel
  a.rect(X0, YF, X1, YB, 'EQUIP-HIDDEN'); a.line(X0, cy, X1, cy, 'EQUIP-DETAIL');
  a.log(`Added ${np * 2} steel posts with rafters and braces, a pitched roof with ridge and purlins, and a rack of ${nu} inverted-U loops for twelve bikes (plan and 3D).`);
}
function busShelter(a) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1, cx, cy } = a;
  const ro = 140, roofZ = Z1 - ro, pr = 50;
  a.box(X0, YF, Z0, X1, YB, Z0 + 40);                                                            // pad
  // flat roof slab with fascia and gutter
  a.box(X0, YF, roofZ, X1, YB, Z1 - 30); a.box(X0 - 20, YF - 30, Z1 - 40, X1 + 20, YB, Z1); a.box(X0, YF - 60, roofZ - 40, X1, YF, Z1 - 20);
  a.box(X0 + 400, YF + 100, Z1, X1 - 400, YF + 220, Z1 + 0.5);
  bar(a, [X1 - 50, YF - 30, roofZ - 30], [X1 - 50, YF - 30, Z0 + 60], 28, 8);                    // downpipe
  // posts: back corners, front corners and two intermediate back posts
  const py = YB - 70, fy = YF + 120, bayX = [X0 + 70, X0 + W / 3, X0 + 2 * W / 3, X1 - 70];
  for (const x of bayX) { a.cyl(x, py, Z0 + 40, roofZ, pr, 10); a.box(x - 90, py - 90, Z0 + 40, x + 90, py + 70, Z0 + 52); }
  for (const x of [X0 + 70, X1 - 70]) { a.cyl(x, fy, Z0 + 40, roofZ, pr, 10); a.box(x - 90, fy - 90, Z0 + 40, x + 90, fy + 90, Z0 + 52); a.circ(x, fy, pr); }
  // glazed back panel: three bays with kick plate, mullions and glass
  for (let i = 0; i < 3; i++) {
    const x0 = bayX[i] + pr, x1 = bayX[i + 1] - pr;
    a.frame(x0, Z0 + 450, x1, roofZ - 20, py - 30, py - 10, 28);
    a.box(x0 + 28, py - 24, Z0 + 478, x1 - 28, py - 16, roofZ - 48);
    a.box(x0, py - 30, Z0 + 40, x1, py - 10, Z0 + 450);
    bar(a, [(x0 + x1) / 2, py - 20, Z0 + 478], [(x0 + x1) / 2, py - 20, roofZ - 48], 10, 5);
    a.line(x0, py - 20, x1, py - 20, 'EQUIP-DETAIL');
  }
  // end screens (glazed, one at each end)
  for (const x of [X0 + 70, X1 - 70]) {
    a.box(x - 12, fy + 60, Z0 + 450, x + 12, py - 50, roofZ - 20);
    a.box(x - 8, fy + 80, Z0 + 500, x + 8, py - 80, roofZ - 60);
    a.box(x - 12, fy + 60, Z0 + 40, x + 12, py - 50, Z0 + 450);
    bar(a, [x, (fy + py) / 2, Z0 + 500], [x, (fy + py) / 2, roofZ - 60], 8, 5);
  }
  // slatted bench with a leaning rail
  const bx0 = X0 + 450, bx1 = X1 - 450, bz = Z0 + 450, bt = 40;
  for (let s = 0; s < 5; s++) { const y = py - 100 - s * 90; a.box(bx0, y - 80, bz, bx1, y, bz + bt); }
  for (const x of [bx0 + 80, (bx0 + bx1) / 2, bx1 - 80]) { a.box(x - 25, py - 540, Z0 + 40, x + 25, py - 100, bz); a.box(x - 25, py - 540, Z0 + 40, x + 25, py - 480, bz + 10); }
  bar(a, [bx0 + 80, py - 330, bz + 40], [bx0 + 80, py - 90, bz + 520], 16, 6); bar(a, [bx1 - 80, py - 330, bz + 40], [bx1 - 80, py - 90, bz + 520], 16, 6);
  bar(a, [bx0 + 80, py - 90, bz + 520], [bx1 - 80, py - 90, bz + 520], 20, 8);
  // information board on the back glass
  a.box(cx - 330, py - 60, Z0 + 1300, cx + 330, py - 30, Z0 + 2000);
  a.box(cx - 360, py - 70, Z0 + 1270, cx + 360, py - 60, Z0 + 2030);
  a.rect(X0, YF - 60, X1, YB, 'EQUIP-HIDDEN'); a.rect(bx0, py - 540, bx1, py - 100); a.line(X0 + 70, fy, X0 + 70, py); a.line(X1 - 70, fy, X1 - 70, py);
  for (const x of bayX) a.circ(x, py, pr); a.line(X0 + 70, py - 20, X1 - 70, py - 20, 'EQUIP-DETAIL');
  a.log('Added a flat roof with fascia and gutter, posts on base plates, a three-bay glazed back panel, glazed end screens, a slatted bench with rail and an information board (plan and 3D).');
}

/* ------------------------------------------------------------------ cantilever patio umbrella */
function umbrella(a, name) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1, cy } = a;
  const nom = num(name, /(\d+(?:\.\d+)?)\s*m canopy/i, 3) * 1000;
  const s = mn(nom, W - 420);
  const cxC = X0 + s / 2 + 20, tx = cxC, ty = cy;
  const polX = X1 - 230, polY = cy;
  // cross base slab with four pads
  a.box(polX - 90, polY - 450, Z0, polX + 90, polY + 450, Z0 + 80);
  a.box(mx(X0 + 10, polX - 450), polY - 90, Z0, mn(X1, polX + 200), polY + 90, Z0 + 80);
  for (const [dx, dy] of [[-330, 0], [0, -360], [0, 360], [150, 0]]) { const x = polX + dx, y = polY + dy; a.box(x - 190, y - 130, Z0 + 80, x + 190, y + 130, Z0 + 150); a.rect(x - 190, y - 130, x + 190, y + 130, 'EQUIP-DETAIL'); }
  a.cyl(polX, polY, Z0 + 80, Z0 + 260, 85, 14);
  // pole, bent arm
  const zTop = Z1 - 110, zE = Z0 + 2100;
  a.cone(polX, polY, Z0 + 260, zTop - 100, 52, 42, 14);
  a.ell(polX, polY, zTop - 40, 52, 52, 52, 12, 6);
  bar(a, [polX, polY, zTop - 40], [polX - 300, polY, zTop + 5], 40, 10);
  bar(a, [polX - 300, polY, zTop + 5], [cxC, polY, zTop + 5], 36, 10);
  a.ell(polX - 300, polY, zTop + 5, 40, 40, 40, 10, 5);
  // square canopy: pyramid fabric, valance, ribs and corner tips
  const hs = s / 2, zb = zE + 120, za = Z1 - 35;
  pyramid(a, cxC - hs, cy - hs, cxC + hs, cy + hs, zb, za, cxC, cy);
  const hi = hs - 40;
  for (let i = 0; i < 4; i++) {   // inner skin
    const c = [[cxC - hi, cy - hi], [cxC + hi, cy - hi], [cxC + hi, cy + hi], [cxC - hi, cy + hi]], p = c[i], q = c[(i + 1) % 4];
    a.t.push([[q[0], q[1], zb - 14], [p[0], p[1], zb - 14], [cxC, cy, za - 14]]);
  }
  a.box(cxC - hs, cy - hs, zE, cxC + hs, cy - hs + 8, zb); a.box(cxC - hs, cy + hs - 8, zE, cxC + hs, cy + hs, zb);
  a.box(cxC - hs, cy - hs, zE, cxC - hs + 8, cy + hs, zb); a.box(cxC + hs - 8, cy - hs, zE, cxC + hs, cy + hs, zb);
  for (let i = 0; i < 8; i++) { const t = i * PI / 4, e = hs / mx(Math.abs(cos(t)), Math.abs(sin(t))); bar(a, [cxC, cy, za - 25], [cxC + e * cos(t) * 0.97, cy + e * sin(t) * 0.97, zb - 12], 9, 6); a.line(cxC, cy, cxC + e * cos(t), cy + e * sin(t), 'EQUIP-DETAIL'); }
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) a.ell(cxC + sx * (hs - 15), cy + sy * (hs - 15), zb - 15, 18, 18, 18, 8, 5);
  a.ell(cxC, cy, za, 30, 30, 20, 10, 5);
  // the table with a pedestal
  const ts = clamp(s * 0.3, 700, 1100), tz = Z0 + 720;
  a.box(tx - ts / 2, ty - ts / 2, tz - 30, tx + ts / 2, ty + ts / 2, tz);
  a.box(tx - ts / 2 + 25, ty - ts / 2 + 25, tz - 70, tx + ts / 2 - 25, ty + ts / 2 - 25, tz - 30);
  a.cone(tx, ty, Z0 + 90, tz - 70, 38, 30, 12); a.cyl(tx, ty, Z0, Z0 + 90, 190, 16);
  a.rect(tx - ts / 2, ty - ts / 2, tx + ts / 2, ty + ts / 2); a.circ(tx, ty, 190, 'EQUIP-DETAIL');
  a.rect(cxC - hs, cy - hs, cxC + hs, cy + hs, 'EQUIP-HIDDEN'); a.line(cxC - hs, cy - hs, cxC + hs, cy + hs, 'EQUIP-DETAIL'); a.line(cxC - hs, cy + hs, cxC + hs, cy - hs, 'EQUIP-DETAIL');
  a.circ(polX, polY, 52); a.line(polX, polY, cxC, polY, 'EQUIP-DETAIL');
  a.log(`Added a ${(s / 1000).toFixed(1)} m square canopy with ribs and valance on an offset pole and bent arm, a pedestal table and a cross base slab with four weight pads (plan and 3D).`);
}

/* ------------------------------------------------------------------ cantilever sliding gate */
function slidingGate(a) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1, cy } = a;
  const tail = W * 0.25, leafX0 = X0, leafX1 = X1 - 260, gz0 = Z0 + 120;
  const tb = 190, rt = 32;
  a.box(leafX0, cy - 55, gz0, leafX1, cy + 55, gz0 + tb);                                        // heavy bottom beam
  a.box(leafX0, cy - 40, gz0 + tb, leafX1, cy + 40, gz0 + tb + 60);
  const zr = Z1 - 60;
  a.box(leafX0, cy - 40, zr - 50, leafX1, cy + 40, zr + 50); a.box(leafX0, cy - 40, zr - 50 - (zr - gz0 - tb) * 0.5, leafX1, cy + 40, zr - 100 - (zr - gz0 - tb) * 0.5 + 50);
  // pickets and diagonal brace
  const topClear = zr - 50, pz0 = gz0 + tb + 60, sp = 110;
  for (let x = leafX0 + 60; x < leafX1 - 40; x += sp) { bar(a, [x, cy, pz0], [x, cy, topClear], 10, 5); }
  for (const x of [leafX0 + 20, tail, leafX1 - 40]) a.box(x - 30, cy - 38, gz0 + tb, x + 30, cy + 38, zr + 50);
  bar(a, [tail, cy - 42, pz0], [leafX1 - 40, cy - 42, topClear], 12, 6); bar(a, [tail, cy + 42, topClear], [leafX1 - 40, cy + 42, pz0], 12, 6);
  // counterweight tail: heavier frame with a weight plate
  a.box(leafX0, cy - 55, gz0 + tb, leafX0 + 40, cy + 55, zr + 50);
  a.box(leafX0 + 40, cy - 44, gz0 + tb + 60, tail - 30, cy + 44, gz0 + tb + 240);
  // two carriage posts with roller carriers, footings, receiver post with catch
  for (const x of [leafX0 + tail * 0.35, leafX0 + tail * 0.35 + 1250]) {
    a.box(x - 220, cy - 100, Z0, x + 220, cy + 100, Z0 + 60);
    a.box(x - 60, cy - 75, Z0 + 60, x + 60, cy + 75, gz0 + tb * 0.6);
    a.box(x - 100, cy - 78, gz0 + tb * 0.2, x + 100, cy - 55, gz0 + tb * 0.2 + 120);
    a.box(x - 100, cy + 55, gz0 + tb * 0.2, x + 100, cy + 78, gz0 + tb * 0.2 + 120);
    for (const dx of [-70, 70]) a.ycyl(cy - 74, cy + 74, x + dx, gz0 + 25, 32, 12);
    a.rect(x - 220, cy - 100, x + 220, cy + 100, 'EQUIP-DETAIL'); a.rect(x - 60, cy - 75, x + 60, cy + 75);
  }
  const rx = X1 - 110;
  a.box(rx - 130, cy - 75, Z0, rx + 90, cy + 75, Z0 + 60); a.box(rx - 80, cy - 70, Z0 + 60, rx + 70, cy + 70, Z1 - 100); a.box(rx - 60, cy - 75, Z0 + 700, rx - 20, cy + 75, Z0 + 840);
  a.ell(rx, cy, Z1 - 100, 85, 80, 40, 10, 5);
  a.rect(leafX0, cy - 55, leafX1, cy + 55); a.line(leafX0, cy, leafX1, cy, 'EQUIP-DETAIL'); a.line(tail, cy - 55, tail, cy + 55, 'EQUIP-DETAIL');
  a.rect(rx - 80, cy - 70, rx + 70, cy + 70);
  a.line(X0, cy + 100, X1, cy + 100, 'EQUIP-HIDDEN'); a.line(X0, cy - 100, X1, cy - 100, 'EQUIP-HIDDEN');
  a.log('Added a track-free cantilever leaf with heavy bottom beam, pickets, rails and diagonal bracing, a counterweight tail, two roller carriage posts and a receiver post (plan and 3D).');
}

/* ------------------------------------------------------------------ chain link fence (run and with gate) */
function chainFence(a, name) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1, cx, cy } = a;
  const gate = /with gate/i.test(name);
  const pr = clamp(H * 0.021, 14, 36), tr = pr * 0.62, wr = clamp(H * 0.0014, 1.2, 2.2), sp = clamp(H * 0.05, 36, 70);
  const lo = Z0 + H * 0.02, zt = Z1 - pr * 1.1;
  const postX = [X0 + pr + 4, X1 - pr - 4];
  let gx0 = 0, gx1 = 0;
  if (gate) { gx0 = X0 + W * 0.2; gx1 = X1 - W * 0.2; postX.splice(1, 0, gx0, gx1); } else if (W > 2200) postX.splice(1, 0, cx);
  postX.sort((p, q) => p - q);
  for (const x of postX) {
    const big = gate && (x === gx0 || x === gx1);
    const r = big ? pr * 1.35 : pr;
    a.cyl(x, cy, Z0, Z1 - r * 0.6, r, 12); a.ell(x, cy, Z1 - r * 0.6, r * 1.15, r * 1.15, r * 0.9, 10, 5); a.circ(x, cy, r);
    a.cyl(x, cy, Z0 + 5, Z0 + 12, r * 1.6, 10);
    for (const f of [0.18, 0.5, 0.82]) a.cyl(x, cy, Z0 + H * f, Z0 + H * f + r * 0.5, r * 1.25, 10);   // tension bands
  }
  bar(a, [postX[0], cy, zt], [postX[postX.length - 1], cy, zt], tr, 8);                            // top rail
  const zbw = Z0 + H * 0.02 + 8;
  const segs = [];
  for (let i = 0; i < postX.length - 1; i++) {
    const p = postX[i], q = postX[i + 1];
    if (gate && p === gx0 && q === gx1) continue;
    segs.push([p + pr * 0.8, q - pr * 0.8]);
  }
  for (const [p, q] of segs) { mesh(a, p, q, lo + 12, zt - tr, cy, sp, wr); bar(a, [p, cy, zbw], [q, cy, zbw], wr * 2.2, 5); a.line(p, cy, q, cy, 'EQUIP-DETAIL'); }
  if (gate) {
    const gw = (gx1 - gx0 - 2 * pr * 1.35) / 2, gb = lo + 60, gt = zt - 40, gr = tr * 0.9;
    for (let l = 0; l < 2; l++) {
      const x0 = l ? gx0 + pr * 1.35 + gw + 14 : gx0 + pr * 1.35 + 14, x1 = l ? gx1 - pr * 1.35 - 14 : gx0 + pr * 1.35 + gw - 14;
      bar(a, [x0, cy, gb], [x1, cy, gb], gr, 6); bar(a, [x0, cy, gt], [x1, cy, gt], gr, 6); bar(a, [x0, cy, gb], [x0, cy, gt], gr, 6); bar(a, [x1, cy, gb], [x1, cy, gt], gr, 6);
      bar(a, [x0, cy, gb], [x1, cy, gt], gr * 0.7, 5);
      mesh(a, x0 + gr, x1 - gr, gb + gr, gt - gr, cy, sp, wr);
      const hx = l ? x1 : x0, tx = l ? gx1 : gx0;
      for (const f of [0.18, 0.82]) a.box(mn(hx, tx) - (l ? 0 : 0), cy - 12, gb + (gt - gb) * f - 20, mx(hx, tx), cy + 12, gb + (gt - gb) * f + 20);
      a.arc(tx, cy, gw, l ? 180 : 270, l ? 270 : 360);
      a.line(x0, cy, x1, cy, 'EQUIP-DETAIL');
    }
    a.box(cx - 20, cy - 14, Z0, cx + 20, cy + 14, gb + 40);                                      // drop rod and latch
    a.box(cx - 40, cy - 22, gb + (gt - gb) * 0.5 - 30, cx + 40, cy + 22, gb + (gt - gb) * 0.5 + 30);
  }
  a.log(gate ? 'Added end, gate and line posts with caps and bands, a top rail, chain link mesh, tension wire and a double swing gate with hinges, latch and drop rod (plan and 3D).' : 'Added line and end posts with caps and tension bands, a top rail, diagonal chain link mesh and a bottom tension wire (plan and 3D).');
}

/* ------------------------------------------------------------------ bollard */
function bollard(a, name) {
  const { W, H, cx, cy, Z0, Z1 } = a, R = W / 2;
  const rem = /removable/i.test(name), rp = R * 0.78;
  if (rem) {
    a.cyl(cx, cy, Z0, Z0 + H * 0.05, R, 28);                                                   // ground socket collar
    ring(a, cx, cy, Z0 + H * 0.05, R * 0.9, R * 0.06, 20, 5);
    a.cyl(cx, cy, Z0 + H * 0.05, Z0 + H * 0.08, rp * 1.08, 28);
    a.cyl(cx, cy, Z0 + H * 0.08, Z1 - rp * 0.35, rp, 28);
    a.ycyl(cy - rp * 1.35, cy + rp * 1.35, cx, Z0 + H * 0.22, R * 0.14, 8);                    // keyed lock boss
    a.ycyl(cy - rp * 1.12, cy - rp * 1.35, cx, Z0 + H * 0.22, R * 0.07, 8);
    for (const dy of [-1, 1]) a.ell(cx, cy + dy * rp, Z0 + H * 0.55, R * 0.14, R * 0.14, R * 0.14, 8, 5);   // chain eyes
    const eyeZ = Z1 - rp * 0.95;
    for (let i = 0; i < 12; i++) { const t0 = 2 * PI * i / 12, t1 = 2 * PI * (i + 1) / 12, e = rp * 0.55; bar(a, [cx + e * cos(t0), cy, eyeZ + e * sin(t0)], [cx + e * cos(t1), cy, eyeZ + e * sin(t1)], R * 0.07, 5); }
    a.ell(cx, cy, Z1 - rp * 0.35, rp, rp, rp * 0.35, 20, 8);
  } else {
    a.cyl(cx, cy, Z0, Z0 + H * 0.025, R, 28);                                                  // flush base collar
    a.cyl(cx, cy, Z0 + H * 0.025, Z1 - rp * 0.9, rp, 28);
    a.ell(cx, cy, Z1 - rp * 0.9, rp, rp, rp * 0.9, 24, 10);                                    // domed cap
    for (let i = 0; i < 4; i++) { const t = PI / 4 + i * PI / 2; bolt(a, cx + R * 0.9 * cos(t), cy + R * 0.9 * sin(t), Z0 + H * 0.025, R * 0.05); a.circ(cx + R * 0.9 * cos(t), cy + R * 0.9 * sin(t), R * 0.05, 'EQUIP-DETAIL'); }
  }
  for (const f of [0.66, 0.74, 0.82]) a.cyl(cx, cy, Z0 + H * f, Z0 + H * f + H * 0.045, rp * 1.04, 28);   // reflective bands
  a.cyl(cx, cy, Z0 + H * 0.3, Z0 + H * 0.31, rp * 1.03, 28);                                  // weld bead
  a.circ(cx, cy, R); a.circ(cx, cy, rp, 'EQUIP-DETAIL'); if (rem) { a.circ(cx, cy, R * 0.9, 'EQUIP-HIDDEN'); a.line(cx - rp, cy, cx + rp, cy, 'EQUIP-DETAIL'); }
  a.log(rem ? 'Added a ground socket collar, a removable steel post with reflective bands, a keyed lock boss, chain eyes and a lifting eye (plan and 3D).' : 'Added a steel pipe post on a bolted base collar with a domed cap and reflective bands (plan and 3D).');
}

/* ------------------------------------------------------------------ brick walkway */
function walkway(a) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1 } = a;
  const bl = 210, bw = 100, j = 8, zb = Z0 + H * 0.38;
  a.box(X0, YF, Z0, X1, YB, zb);                                                                 // sand bed
  a.box(X0, YF, Z0, X0 + 18, YB, Z1); a.box(X1 - 18, YF, Z0, X1, YB, Z1);                        // edge restraint
  a.rect(X0, YF, X1, YB);
  const ix0 = X0 + 18, ix1 = X1 - 18;
  const brick = (x0, y0, x1, y1) => { if (x1 - x0 > 20 && y1 - y0 > 20) a.box(x0 + 2, y0 + 2, zb, x1 - 2, y1 - 2, Z1); };
  // header course across both ends, stretcher borders down both sides
  let y = YF + 18;
  const bandW = bl + j;
  for (let x = ix0; x < ix1; x += bw + j) { brick(x, YF + 18, mn(x + bw + j, ix1), YF + 18 + bl); brick(x, YB - 18 - bl, mn(x + bw + j, ix1), YB - 18); }
  const fy0 = YF + 18 + bl + j, fy1 = YB - 18 - bl - j;
  const sideBand = bw + j;
  for (let yy = fy0; yy < fy1; yy += bl + j) { brick(ix0, yy, ix0 + sideBand, mn(yy + bl + j, fy1)); brick(ix1 - sideBand, yy, ix1, mn(yy + bl + j, fy1)); }
  // field in running bond
  const fx0 = ix0 + sideBand, fx1 = ix1 - sideBand;
  let row = 0;
  for (y = fy0; y < fy1 - 10; y += bw + j, row++) {
    const y1 = mn(y + bw + j, fy1);
    let x = fx0 - (row % 2 ? (bl + j) / 2 : 0);
    for (; x < fx1; x += bl + j) brick(mx(x, fx0), y, mn(x + bl + j, fx1), y1);
    a.line(fx0, y, fx1, y, 'EQUIP-DETAIL');
    let jx = fx0 + ((row % 2 ? 0.5 : 1) * (bl + j)); for (; jx < fx1 - 10; jx += bl + j) a.line(jx, y, jx, y1, 'EQUIP-DETAIL');
  }
  a.rect(ix0, YF + 18, ix1, YB - 18, 'EQUIP-DETAIL'); a.rect(fx0, fy0, fx1, fy1, 'EQUIP-DETAIL');
  a.log('Added a sand bed with edge restraints, a header course at both ends, stretcher borders and individual running-bond bricks with joints (plan and 3D).');
}

/* ------------------------------------------------------------------ bioswale */
function bioswale(a) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1, cy } = a;
  const bot = Z0 + H * 0.3, hh = Z1;
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.12);                                                      // gravel base layer
  // two sloped berms either side (convex profiles) and the soil bed of the channel
  extX(a, [[YF, Z0], [YF + D * 0.38, Z0], [YF + D * 0.38, bot], [YF + D * 0.2, hh], [YF, hh * 0.9 + Z0 * 0.1]], X0, X1);
  extX(a, [[YB, Z0], [YB - D * 0.38, Z0], [YB - D * 0.38, bot], [YB - D * 0.2, hh], [YB, hh * 0.9 + Z0 * 0.1]], X0, X1);
  a.box(X0, YF + D * 0.38, Z0, X1, YB - D * 0.38, bot - 20);
  // river stone in the channel floor
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) { const x = X0 + 150 + rnd() * (W - 300), y = YF + D * 0.42 + rnd() * D * 0.16, r = 25 + rnd() * 25; a.ell(x, y, bot - 10, r * 1.4, r, r * 0.55, 8, 5); }
  // tufts of grass on the slopes and a few in the bottom
  for (let i = 0; i < 90; i++) {
    const side = i % 2 ? 1 : -1, x = X0 + 60 + rnd() * (W - 120), u = rnd();
    const y = side < 0 ? YF + 100 + u * (D * 0.34) : YB - 100 - u * (D * 0.34);
    const zz = lerp(bot, hh * 0.92, u) - 5, h = 70 + rnd() * 90;
    a.cone(x, y, zz, mn(Z1 + 40, zz + h), 12, 1, 5);
    a.cone(x + 15, y + 8, zz, mn(Z1 + 40, zz + h * 0.8), 9, 1, 5);
  }
  for (let i = 0; i < 18; i++) { const x = X0 + 100 + rnd() * (W - 200), y = YF + D * 0.44 + rnd() * D * 0.12; a.cone(x, y, bot - 18, bot + 60 + rnd() * 50, 10, 1, 5); }
  // overflow inlet at one end: a ring and a short pipe stub through the berm
  const ix = X1 - 600;
  a.cyl(ix, cy, bot - 22, bot + 25, 190, 20); ring(a, ix, cy, bot + 25, 150, 8, 20, 5);
  for (let i = 0; i < 9; i++) { const x = ix - 120 + i * 30; bar(a, [x, cy - Math.sqrt(mx(0, 150 * 150 - (x - ix) ** 2)), bot + 30], [x, cy + Math.sqrt(mx(0, 150 * 150 - (x - ix) ** 2)), bot + 30], 5, 4); }
  bar(a, [ix + 190, cy, bot + 70], [X1 - 20, cy, bot + 70], 60, 10);
  a.rect(X0, YF, X1, YB); a.line(X0, YF + D * 0.2, X1, YF + D * 0.2, 'EQUIP-DETAIL'); a.line(X0, YF + D * 0.38, X1, YF + D * 0.38, 'EQUIP-DETAIL');
  a.line(X0, YB - D * 0.38, X1, YB - D * 0.38, 'EQUIP-DETAIL'); a.line(X0, YB - D * 0.2, X1, YB - D * 0.2, 'EQUIP-DETAIL');
  a.circ(ix, cy, 190); a.circ(ix, cy, 150, 'EQUIP-DETAIL');
  for (let x = X0 + 400; x < X1 - 800; x += 500) a.line(x, cy - 30, x + 160, cy, 'EQUIP-DETAIL');   // flow arrows
  a.log('Added gravel base, two sloped berms, a soil channel bed with river stone, grass plantings and an overflow inlet with a grate and outlet pipe (plan and 3D).');
}

/* ------------------------------------------------------------------ conifer */
function conifer(a) {
  const { W, H, cx, cy, Z0, Z1 } = a, R = W / 2;
  const n = clamp(Math.round(H / mx(1, W) * 3.2) + 5, 7, 12), trunk = H * 0.07;
  a.cone(cx, cy, Z0, Z0 + H * 0.35, R * 0.045, R * 0.02, 10);
  for (let i = 0; i < n; i++) {
    const f = i / n, zb = Z0 + trunk + (H - trunk) * f * 0.88, zt = mn(Z1, zb + (H - trunk) * 0.2 * (1.35 - f * 0.4));
    const rb = R * (0.98 - 0.86 * f) * 0.98, th = zt - zb;
    a.cone(cx, cy, zb + th * 0.05, zt, rb * 0.7, rb * 0.04, 12);                          // inner body of the tier
    const nb = 12;
    for (let k = 0; k < nb; k++) {                                                          // drooping boughs, each with a tip and a side twig
      const t = 2 * PI * (k + (i % 2) * 0.5) / nb, j = 1 + 0.12 * sin(k * 2.3 + i), r0 = rb * 0.12, r1 = rb * 1.02 * j;
      const c0 = [cx + r0 * cos(t), cy + r0 * sin(t), zb + th * 0.42], c1 = [cx + r1 * cos(t), cy + r1 * sin(t), zb - th * 0.1];
      const mid = [cx + (r0 + r1) * 0.55 * cos(t), cy + (r0 + r1) * 0.55 * sin(t), zb + th * 0.2];
      a.tube([c0, mid], [rb * 0.1, rb * 0.09], 4); a.tube([mid, c1], [rb * 0.09, rb * 0.03], 4);
      const t2 = t + 0.22, e = [cx + r1 * 0.78 * cos(t2), cy + r1 * 0.78 * sin(t2), zb - th * 0.02];
      a.tube([mid, e], [rb * 0.05, rb * 0.02], 4);
    }
  }
  a.cone(cx, cy, Z0 + H * 0.9, Z1, R * 0.07, 0.5, 8);
  const rings = 4;
  for (let i = 0; i < rings; i++) a.circ(cx, cy, R * (1 - i * 0.22), i ? 'EQUIP-DETAIL' : 'EQUIP');
  const nl = 14;
  for (let k = 0; k < nl; k++) { const t0 = 360 * k / nl, t1 = 360 * (k + 1) / nl; a.arc(cx + R * 0.96 * cos(PI * (t0 + t1) / 360), cy + R * 0.96 * sin(PI * (t0 + t1) / 360), R * 0.12, t0 + 90, t1 + 270, 'EQUIP-DETAIL'); }
  for (let k = 0; k < 8; k++) { const t = PI * k / 4; a.line(cx, cy, cx + R * 0.78 * cos(t), cy + R * 0.78 * sin(t), 'EQUIP-DETAIL'); }
  a.circ(cx, cy, R * 0.05);
  a.log(`Added a trunk and ${n} overlapping tiers of drooping boughs with branch spokes and a leader tip; plan shows the crown rings, scalloped edge and spokes (plan and 3D).`);
}

/* ------------------------------------------------------------------ construction material hoist */
function hoist(a, name) {
  const { W, D, H, X0, X1, YF, YB, Z0, Z1, cx } = a;
  const mw = 460, my = YB - 1250, mxc = cx;                      // mast half width and centre line
  const lr = 36, br = 18, nP = clamp(Math.round((H - 600) / 2000), 6, 9), pit = (H - 700) / nP, zb = Z0 + 300;
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const P = (sx, sy, k) => [mxc + sx * mw, my + sy * mw, zb + pit * k];
  // mast footing
  a.box(mxc - mw - 250, my - mw - 250, Z0, mxc + mw + 250, my + mw + 250, zb);
  for (const [sx, sy] of C) a.box(mxc + sx * mw - 70, my + sy * mw - 70, zb - 12, mxc + sx * mw + 70, my + sy * mw + 70, zb);
  for (let k = 0; k < nP; k++) {
    for (const [sx, sy] of C) bar(a, P(sx, sy, k), P(sx, sy, k + 1), lr, 5);
    for (let f = 0; f < 4; f++) {
      const c1 = C[f], c2 = C[(f + 1) % 4], dia = (k + f) % 2;
      bar(a, P(c1[0], c1[1], k + 1), P(c2[0], c2[1], k + 1), br, 4);
      if (dia) bar(a, P(c1[0], c1[1], k), P(c2[0], c2[1], k + 1), br, 4); else bar(a, P(c2[0], c2[1], k), P(c1[0], c1[1], k + 1), br, 4);
    }
    a.box(mxc - 55, my - mw - 62, zb + pit * k + 100, mxc + 55, my - mw - 12, zb + pit * k + pit - 100);   // rack on the front face
    for (let t = 0; t < 3; t++) a.box(mxc - 60, my - mw - 68, zb + pit * k + 200 + t * (pit - 400) / 3, mxc + 60, my - mw - 56, zb + pit * k + 240 + t * (pit - 400) / 3);
    // wall tie arm every second panel: runs back to the building face at y = 0
    if (k % 2 === 1) {
      const z = zb + pit * k, yb = my + mw;
      for (const sx of [-1, 1]) { bar(a, [mxc + sx * mw, yb, z], [mxc + sx * mw * 0.9, YB - 15, z], 22, 6); a.box(mxc + sx * mw * 0.9 - 60, YB - 40, z - 70, mxc + sx * mw * 0.9 + 60, YB, z + 70); }
      bar(a, [mxc - mw, YB - 20, z], [mxc + mw, YB - 20, z], 14, 5);
    }
  }
  a.rect(mxc - mw - 250, my - mw - 250, mxc + mw + 250, my + mw + 250, 'EQUIP-DETAIL'); a.rect(mxc - mw, my - mw, mxc + mw, my + mw);
  for (const [sx, sy] of C) a.circ(mxc + sx * mw, my + sy * mw, lr);
  a.line(mxc - mw, my + mw, mxc - mw * 0.9, YB, 'EQUIP-DETAIL'); a.line(mxc + mw, my + mw, mxc + mw * 0.9, YB, 'EQUIP-DETAIL');
  // cage car at the base: mesh sides, roof, door, drive unit on top
  const cw = 1700, cd = 1500, cy0 = my - mw - 80 - cd, cz0 = Z0 + 200, ch = 2200;
  a.box(mxc - cw / 2, cy0, cz0, mxc + cw / 2, cy0 + cd, cz0 + 90);
  for (const [sx, sy] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) bar(a, [mxc + sx * cw / 2, cy0 + sy * cd, cz0 + 90], [mxc + sx * cw / 2, cy0 + sy * cd, cz0 + ch], 24, 6);
  for (const z of [cz0 + 90, cz0 + ch]) { bar(a, [mxc - cw / 2, cy0, z], [mxc + cw / 2, cy0, z], 22, 6); bar(a, [mxc - cw / 2, cy0 + cd, z], [mxc + cw / 2, cy0 + cd, z], 22, 6); bar(a, [mxc - cw / 2, cy0, z], [mxc - cw / 2, cy0 + cd, z], 22, 6); bar(a, [mxc + cw / 2, cy0, z], [mxc + cw / 2, cy0 + cd, z], 22, 6); }
  mesh(a, mxc - cw / 2 + 20, mxc + cw / 2 - 20, cz0 + 120, cz0 + ch - 30, cy0, 140, 3);                       // front mesh (with the gate)
  meshY(a, cy0 + 20, cy0 + cd - 20, cz0 + 120, cz0 + ch - 30, mxc - cw / 2, 150, 3);
  meshY(a, cy0 + 20, cy0 + cd - 20, cz0 + 120, cz0 + ch - 30, mxc + cw / 2, 150, 3);
  a.box(mxc - cw / 2, cy0, cz0 + ch, mxc + cw / 2, cy0 + cd, cz0 + ch + 60);
  a.box(mxc - 380, cy0 + cd - 520, cz0 + ch + 60, mxc + 380, cy0 + cd, cz0 + ch + 560);                      // drive unit
  for (const dx of [-250, 250]) a.ycyl(cy0 + cd, cy0 + cd + 150, mxc + dx, cz0 + ch + 300, 110, 12);
  a.rect(mxc - cw / 2, cy0, mxc + cw / 2, cy0 + cd); a.rect(mxc - 380, cy0 + cd - 520, mxc + 380, cy0 + cd, 'EQUIP-DETAIL');
  // fenced loading enclosure with a double gate on the front side
  const fz = Z0 + 1800, fr = 22, enc = [X0 + 60, YF + 60, X1 - 60, YB - 40];
  const post = (x, y) => { a.cyl(x, y, Z0, fz + 120, 32, 8); a.circ(x, y, 32); };
  const gx0 = cx - 900, gx1 = cx + 900;
  const run = (x0, y0, x1, y1) => {
    const len = Math.hypot(x1 - x0, y1 - y0), nn = Math.max(1, Math.round(len / 1500));
    for (let i = 0; i <= nn; i++) post(lerp(x0, x1, i / nn), lerp(y0, y1, i / nn));
    bar(a, [x0, y0, fz], [x1, y1, fz], fr, 6); bar(a, [x0, y0, Z0 + 100], [x1, y1, Z0 + 100], fr * 0.7, 5);
    for (let i = 0; i < nn * 5; i++) { const t = (i + 0.5) / (nn * 5); bar(a, [lerp(x0, x1, t), lerp(y0, y1, t), Z0 + 100], [lerp(x0, x1, t), lerp(y0, y1, t), fz], 7, 4); }
    a.line(x0, y0, x1, y1, 'EQUIP-DETAIL');
  };
  run(enc[0], enc[1], gx0, enc[1]); run(gx1, enc[1], enc[2], enc[1]); run(enc[0], enc[1], enc[0], enc[3]); run(enc[2], enc[1], enc[2], enc[3]);
  // gate leaves
  for (const [x0, x1] of [[gx0 + 40, cx - 20], [cx + 20, gx1 - 40]]) {
    bar(a, [x0, enc[1], Z0 + 120], [x1, enc[1], Z0 + 120], fr, 6); bar(a, [x0, enc[1], fz - 20], [x1, enc[1], fz - 20], fr, 6);
    bar(a, [x0, enc[1], Z0 + 120], [x0, enc[1], fz - 20], fr, 6); bar(a, [x1, enc[1], Z0 + 120], [x1, enc[1], fz - 20], fr, 6);
    bar(a, [x0, enc[1], Z0 + 120], [x1, enc[1], fz - 20], fr * 0.7, 5);
    mesh(a, x0 + fr, x1 - fr, Z0 + 120 + fr, fz - 20 - fr, enc[1], 150, 3);
  }
  post(gx0, enc[1]); post(gx1, enc[1]);
  a.arc(gx0, enc[1], 880, 0, 90); a.arc(gx1, enc[1], 880, 90, 180);
  a.box(mxc - 700, cy0 - 700, Z0, mxc + 700, cy0, Z0 + 50);                                               // loading pad
  a.log(`Added a ${nP}-panel rack-and-pinion lattice mast with wall ties, a mesh cage car with a drive unit, a loading pad and a fenced enclosure with a double gate (plan and 3D).`);
}

export default [
  [/airfield beacon tower/i, beacon],
  [/airfield control tower/i, controlTower],
  [/airfield guidance sign/i, (a, n) => airSign(a, n, false)],
  [/airfield taxiway direction sign/i, (a, n) => airSign(a, n, true)],
  [/airfield jet blast fence/i, jetFence],
  [/airfield navigation antenna station/i, navStation],
  [/airfield windsock mast/i, windsock],
  [/apron floodlight mast/i, floodMast],
  [/\barea drain\b/i, areaDrain],
  [/catch basin grate/i, catchBasin],
  [/\bcleanout\b/i, cleanout],
  [/bicycle shelter/i, bikeShelter],
  [/bus shelter/i, busShelter],
  [/cantilever patio umbrella/i, umbrella],
  [/cantilever sliding gate/i, slidingGate],
  [/chain link fence/i, chainFence],
  [/\bbollard\b/i, bollard],
  [/brick walkway/i, walkway],
  [/\bbioswale\b/i, bioswale],
  [/\bconifer\b/i, conifer],
  [/construction material hoist/i, hoist],
];
