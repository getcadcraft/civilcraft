/* SPDX-License-Identifier: Apache-2.0 */
/** fx-other.mjs - real 3D and plan for the "other" slice of box-only Library items (2026-12-16): wall devices, cabinets, cameras, site and yard
 *  equipment, signs, tanks, carts, ladders. One builder per type, sized from the body box. Original geometry (tubes, domes, extrusions). */
const PI = Math.PI, TAU = PI * 2, DET = 'EQUIP-DETAIL', HID = 'EQUIP-HIDDEN';
const mn = Math.min, mx = Math.max, cs = Math.cos, sn = Math.sin;

/** A hemisphere-like dome on axis ax (x|y|z): centre (c1,c2) on the other two axes, base at b, radius r, height h, dir +1/-1. */
function domeA(a, ax, c1, c2, b, r, h, dir = 1, seg = 24, n = 8) {
  const pts = [], rad = [];
  for (let k = 0; k <= n; k++) { const t = k / n * PI / 2, o = b + dir * h * sn(t); rad.push(mx(0.6, r * cs(t))); pts.push(ax === 'z' ? [c1, c2, o] : ax === 'y' ? [c1, o, c2] : [o, c1, c2]); }
  a.tube(pts, rad, seg);
}
function loopC(a, pts, r, seg = 8) { const p = pts.map((q) => q.slice()); p.push(p[0].slice()); a.tube(p, p.map(() => r), seg); }
function ringY(a, cx, z, y, R, r, n = 24, seg = 8) { const p = []; for (let i = 0; i < n; i++) { const t = i / n * TAU; p.push([cx + R * cs(t), y, z + R * sn(t)]); } loopC(a, p, r, seg); }
function ringZ(a, cx, cy, z, R, r, n = 24, seg = 8) { const p = []; for (let i = 0; i < n; i++) { const t = i / n * TAU; p.push([cx + R * cs(t), cy + R * sn(t), z]); } loopC(a, p, r, seg); }
function ext(a, poly, w0, w1, m) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([m(...poly[0], w0), m(...poly[i + 1], w0), m(...poly[i], w0)]); a.t.push([m(...poly[0], w1), m(...poly[i], w1), m(...poly[i + 1], w1)]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([m(...p, w0), m(...q, w0), m(...q, w1)], [m(...p, w0), m(...q, w1), m(...p, w1)]); }
}
/** Profile [[y,z],…] (counter-clockwise) extruded along x. */
const extX = (a, poly, x0, x1) => ext(a, poly, x0, x1, (u, v, w) => [w, u, v]);
/** Profile [[x,z],…] (clockwise as seen from the front) extruded along y. */
const extY = (a, poly, y0, y1) => ext(a, poly.map(([x, z]) => [z, x]).reverse(), y0, y1, (u, v, w) => [v, w, u]);
/** Frustum between two rectangles [x0,y0,x1,y1] at z0 and z1. */
function taper(a, r0, z0, r1, z1) {
  const v = (r, z) => [[r[0], r[1], z], [r[2], r[1], z], [r[2], r[3], z], [r[0], r[3], z]];
  const b = v(r0, z0), t = v(r1, z1);
  a.t.push([b[0], b[3], b[2]], [b[0], b[2], b[1]], [t[0], t[1], t[2]], [t[0], t[2], t[3]]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; a.t.push([b[i], b[j], t[j]], [b[i], t[j], t[i]]); }
}
const scr = (a, x, z, y, r = 2.5) => a.ycyl(y, y + 3, x, z, r, 8);

/** Wall cabinet: hollow box, framed door (glass or solid), hinge, handle or lock; contents by option. */
function cabinet(a, o = {}) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a;
  const wl = mx(4, mn(W, H) * 0.022), fr = mx(16, mn(W, H) * 0.085), dd = mn(16, D * 0.14);
  a.box(X0, YB - wl, Z0, X1, YB, Z1); a.box(X0, YF, Z0, X0 + wl, YB, Z1); a.box(X1 - wl, YF, Z0, X1, YB, Z1); a.box(X0, YF, Z1 - wl, X1, YB, Z1); a.box(X0, YF, Z0, X1, YB, Z0 + wl);
  a.frame(X0, Z0, X1, Z1, YF - 5, YF + dd, fr);
  if (o.glass) a.box(X0 + fr, YF + dd * 0.35, Z0 + fr, X1 - fr, YF + dd * 0.65, Z1 - fr); else { a.box(X0 + fr, YF, Z0 + fr, X1 - fr, YF + dd, Z1 - fr); a.frame(X0 + fr * 1.4, Z0 + fr * 1.4, X1 - fr * 1.4, Z1 - fr * 1.4, YF - 3, YF, 4); }
  for (let i = 0; i < 3; i++) a.cyl(X0 + 4, YF + 4, Z0 + H * (0.1 + 0.36 * i), Z0 + H * (0.1 + 0.36 * i) + mx(24, H * 0.06), 4, 8);   // hinge knuckles
  const xh = X1 - fr * 0.5, zc = Z0 + H * 0.5, hh = H * 0.12;
  if (o.lock) { a.ycyl(YF - 8, YF + 2, xh - 6, zc, 11, 18); a.box(xh - 9, YF - 9, zc - 1.5, xh - 3, YF - 8, zc + 1.5); a.box(xh - 2, YF - 6, zc - 13, xh + 12, YF - 2, zc + 13); }
  else { a.cyl(xh, YF - 12, zc - hh, zc + hh, 5, 10); a.ycyl(YF - 12, YF + 2, xh, zc - hh, 4, 8); a.ycyl(YF - 12, YF + 2, xh, zc + hh, 4, 8); }
  const sy = YF + dd * 0.5, ib = Z0 + wl, it = Z1 - wl, iw0 = X0 + wl, iw1 = X1 - wl;
  if (o.ext) {
    const r = mn(W * 0.2, D * 0.34), yc = YB - wl - r - 4, zb = Z0 + fr + 18, th = H * 0.56, zh = zb + th + r * 0.55;
    a.box(cx - r * 1.1, yc - r * 1.1, zb - 14, cx + r * 1.1, yc + r * 1.1, zb);
    a.cyl(cx, yc, zb, zb + th, r, 28); a.ell(cx, yc, zb + th, r, r, r * 0.55, 24, 8);
    a.cyl(cx, yc, zb + th + r * 0.4, zh, r * 0.2, 14); a.box(cx - r * 0.45, yc - r * 0.28, zh, cx + r * 0.45, yc + r * 0.28, zh + r * 0.35);
    a.box(cx - r * 0.2, yc - r * 0.2, zh + r * 0.35, cx + r * 0.95, yc + r * 0.2, zh + r * 0.45); a.box(cx - r * 0.45, yc - r * 0.2, zh + r * 0.45, cx + r * 0.6, yc + r * 0.2, zh + r * 0.55);
    a.tube([[cx - r * 0.45, yc, zh + r * 0.1], [cx - r * 0.85, yc - r * 0.2, zh + r * 0.15], [cx - r * 1.0, yc - r * 0.3, zh - r * 0.3], [cx - r * 1.05, yc - r * 0.35, zh - r * 0.9]], [r * 0.09, r * 0.09, r * 0.09, r * 0.09], 8);
    a.cone(cx - r * 1.05, yc - r * 0.35, zh - r * 1.5, zh - r * 0.9, r * 0.2, r * 0.09, 10);
    a.ycyl(yc - r * 0.6, yc - r * 0.28, cx + r * 0.1, zh + r * 0.15, r * 0.2, 14);
    a.box(iw0, yc - r - 4, zb + th * 0.55, iw1, yc - r - 1, zb + th * 0.55 + 24);
    a.box(X0 + fr * 1.2, YF - 2, Z1 - fr - H * 0.2, X1 - fr * 1.2, YF, Z1 - fr - H * 0.04);
  }
  if (o.aed) {
    const bw = (W - 2 * wl) * 0.72, bz = Z0 + fr + 10, bh = H * 0.5, yc = YB - wl - 4;
    a.box(cx - bw / 2, yc - D * 0.45, bz, cx + bw / 2, yc, bz + bh); a.box(cx - bw * 0.2, yc - D * 0.45, bz + bh, cx + bw * 0.2, yc - D * 0.3, bz + bh + 18);
    a.box(cx - bw * 0.35, yc - D * 0.45 - 3, bz + bh * 0.45, cx + bw * 0.35, yc - D * 0.45, bz + bh * 0.8);
    a.ycyl(yc - D * 0.45 - 6, yc - D * 0.45, cx, bz + bh * 0.25, bw * 0.12, 16); a.ycyl(yc - D * 0.45 - 4, yc - D * 0.45, cx - bw * 0.3, bz + bh * 0.85, 4, 8);
    a.box(cx - bw / 2, yc - D * 0.2, bz + bh + 4, cx + bw / 2, yc, bz + bh + 24);
    const hz = Z1 - fr - H * 0.16, hs = mn(W, H) * 0.07;                                   // heart on the door
    a.ell(cx - hs * 0.5, YF - 1, hz + hs * 0.3, hs * 0.55, 2, hs * 0.55, 14, 6); a.ell(cx + hs * 0.5, YF - 1, hz + hs * 0.3, hs * 0.55, 2, hs * 0.55, 14, 6);
    extY(a, [[cx - hs * 1.0, hz + hs * 0.1], [cx + hs * 1.0, hz + hs * 0.1], [cx, hz - hs * 1.1]], YF - 3, YF);
    a.box(X0 + fr, YF - 2, Z0 + fr + 6, X1 - fr, YF, Z0 + fr + 24);
  }
  if (o.aid) {
    const s = mn(W, H) * 0.32;
    a.box(cx - s * 0.18, YF - 9, zc - s * 0.5, cx + s * 0.18, YF - 4, zc + s * 0.5); a.box(cx - s * 0.5, YF - 9, zc - s * 0.18, cx + s * 0.5, YF - 4, zc + s * 0.18);
    for (const f of [0.28, 0.62]) a.box(iw0, YB - D * 0.6, Z0 + H * f, iw1, YB - wl, Z0 + H * f + 6);
    for (let i = 0; i < 4; i++) a.box(iw0 + 10 + i * (W - 2 * wl) * 0.23, YB - D * 0.5, Z0 + H * 0.28 + 6, iw0 + (i + 1) * (W - 2 * wl) * 0.23 - 4, YB - wl - 4, Z0 + H * 0.28 + 6 + H * 0.12);
    for (let i = 0; i < 3; i++) a.box(iw0 + 14 + i * (W - 2 * wl) * 0.3, YB - D * 0.5, Z0 + H * 0.62 + 6, iw0 + (i + 1) * (W - 2 * wl) * 0.3 - 6, YB - wl - 4, Z0 + H * 0.62 + 6 + H * 0.1);
  }
  if (o.panel) {
    a.box(X0 + fr * 1.2, YF - 2, Z1 - fr - H * 0.2, X0 + fr * 1.2 + W * 0.4, YF, Z1 - fr - H * 0.05);
    for (let i = 0; i < 3; i++) a.ycyl(YF - 4, YF, X1 - fr * 1.4 - i * W * 0.1, Z1 - fr - H * 0.12, 4, 10);
    for (let i = 0; i < 3; i++) a.cyl(cx - W * 0.2 + i * W * 0.2, YB - D * 0.5, Z0 - 0.01 + 0.01, Z0 + wl + 4, 7, 12);
    for (let i = 0; i < 2; i++) a.box(iw0 + 8, YB - wl - 10, Z0 + H * (0.35 + 0.25 * i), iw1 - 8, YB - wl, Z0 + H * (0.35 + 0.25 * i) + 8);
    a.box(iw0 + 14, YB - wl - 22, Z0 + H * 0.2, iw0 + 14 + W * 0.35, YB - wl - 10, Z0 + H * 0.2 + H * 0.15);
  }
  for (const [x, z] of [[X0 + fr * 0.5, Z1 - fr * 0.5], [X1 - fr * 0.5, Z1 - fr * 0.5], [X0 + fr * 0.5, Z0 + fr * 0.5], [X1 - fr * 0.5, Z0 + fr * 0.5]]) scr(a, x, z, YF - 3, 3.5);
  a.rect(X0, YF, X1, YB); a.rect(X0 + wl, YF + dd, X1 - wl, YB - wl, DET); a.line(X0, YF, X0, YF - W, 'EQUIP-SWING'); a.arc(X0, YF, W, 270, 360);
  return a;
}

/** Wall access device: back housing, bezel with ring, LED, optional keys / card slot / wave icon. */
function reader(a, o = {}) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, zt = Z0 + H * (o.keys ? 0.8 : 0.62);
  a.box(X0, YB - D * 0.5, Z0, X1, YB, Z1); a.box(X0 + W * 0.05, YF + 3, Z0 + H * 0.03, X1 - W * 0.05, YB - D * 0.5, Z1 - H * 0.03);
  a.box(X0 + W * 0.02, YB - D * 0.56, Z0 + H * 0.01, X1 - W * 0.02, YB - D * 0.5, Z1 - H * 0.01);
  ringY(a, cx, zt, YF + 2, W * 0.28, 1.6, 28, 6);
  a.ycyl(YF, YF + 4, cx, zt, 3.5, 10);
  a.box(cx - W * 0.22, YF + 1, Z1 - H * 0.1, cx + W * 0.22, YF + 3, Z1 - H * 0.07);                         // LED bar
  if (o.keys) {
    const r0 = Z0 + H * 0.08, r1 = Z0 + H * 0.58, ky = YF + 4;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) a.ycyl(YF, ky, cx + (c - 1) * W * 0.26, r0 + (r + 0.5) * (r1 - r0) / 4, W * 0.095, 14);
    a.box(cx - W * 0.3, YF + 2, Z0 + H * 0.64, cx + W * 0.3, YF + 3, Z0 + H * 0.72);
  }
  if (o.slot) { a.box(cx - W * 0.34, YF + 3, Z0 + H * 0.28, cx + W * 0.34, YB - D * 0.5, Z0 + H * 0.46); a.box(cx - W * 0.3, YF, Z0 + H * 0.33, cx + W * 0.3, YF + 5, Z0 + H * 0.4); }
  if (o.wave) for (let i = 1; i <= 3; i++) { const ox = cx - W * 0.16, oz = Z0 + H * 0.3, ri = W * 0.075 * i; let prev = null; for (let k = 0; k <= 8; k++) { const t = (-55 + 110 * k / 8) * PI / 180, q = [ox + ri * cs(t), YF + 3, oz + ri * sn(t)]; if (prev) a.tube([prev, q], [1.5, 1.5], 6); prev = q; } }
  if (o.wave) a.ycyl(YF + 1, YF + 4, cx - W * 0.16, Z0 + H * 0.3, 3.2, 10);
  if (o.wave || !o.keys) for (let i = 0; i < 6; i++) a.ycyl(YF + 1, YF + 4, cx + (i % 3 - 1) * 7, Z0 + H * 0.12 + (i < 3 ? 0 : 7), 1.6, 6);
  for (const [x, z] of [[X0 + W * 0.1, Z0 + H * 0.06], [X1 - W * 0.1, Z0 + H * 0.06], [X0 + W * 0.1, Z1 - H * 0.06], [X1 - W * 0.1, Z1 - H * 0.06]]) scr(a, x, z, YF);
  a.rect(X0, YF, X1, YB); a.rect(X0 + W * 0.05, YF, X1 - W * 0.05, YB - D * 0.5, DET); a.circ(cx, YF + D * 0.2, W * 0.16, DET);
  return a;
}

function panic(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, zc = Z0 + H * 0.5;
  a.box(X0, YB - D * 0.45, Z0, X1, YB, Z1); a.box(X0 + W * 0.05, YF + 6, Z0 + H * 0.05, X1 - W * 0.05, YB - D * 0.45, Z1 - H * 0.05);
  ringY(a, cx, zc, YF + 8, W * 0.36, 3.2, 28, 8); ringY(a, cx, zc, YF + 8, W * 0.3, 2, 28, 6);
  domeA(a, 'y', cx, zc, YB - D * 0.45, W * 0.27, D * 0.55 - 4, -1, 28, 8);
  a.ycyl(YF + 6, YF + 14, cx, zc, W * 0.34, 28);
  a.box(cx - W * 0.3, YF + 3, Z0 + H * 0.06, cx + W * 0.3, YF + 6, Z0 + H * 0.15);
  for (const [x, z] of [[X0 + W * 0.09, Z0 + H * 0.09], [X1 - W * 0.09, Z0 + H * 0.09], [X0 + W * 0.09, Z1 - H * 0.09], [X1 - W * 0.09, Z1 - H * 0.09]]) a.ycyl(YF + 3, YF + 7, x, z, 2.2, 8);
  a.rect(X0, YF, X1, YB); a.circ(cx, YF + D * 0.35, W * 0.27, DET);
  return a;
}
function motion(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a;
  a.box(X0, YB - D * 0.55, Z0, X1, YB, Z1); a.box(X0 + 4, YB - D * 0.62, Z0 + 4, X1 - 4, YB - D * 0.55, Z1 - 4);
  a.box(X0 + 8, YB - D * 0.7, Z0 + 10, X1 - 8, YB - D * 0.62, Z1 - 10);
  const zl = Z0 + H * 0.62, rl = W * 0.34;
  a.ycyl(YF + D * 0.28, YB - D * 0.7, cx, zl, rl * 1.1, 28);
  domeA(a, 'y', cx, zl, YF + D * 0.28, rl, D * 0.28 - 2, -1, 28, 8);
  for (const f of [0.35, 0.65, 0.9]) ringY(a, cx, zl, YF + D * 0.28 - D * 0.28 * sn(f * PI / 2) * 0.98 + 2, rl * cs(f * PI / 2) * 0.98, 0.9, 24, 5);
  for (let i = 0; i < 6; i++) { const t = i / 6 * TAU; a.tube([[cx, YF + 1, zl], [cx + rl * 0.9 * cs(t), YF + D * 0.2, zl + rl * 0.9 * sn(t)]], [1, 1], 5); }
  a.ycyl(YF + 4, YB - D * 0.7, cx - W * 0.28, Z0 + H * 0.2, 3, 10); a.ycyl(YF + 4, YB - D * 0.7, cx + W * 0.28, Z0 + H * 0.2, 2.2, 10);
  a.box(cx - W * 0.2, YF + 8, Z0 + H * 0.06, cx + W * 0.2, YF + 12, Z0 + H * 0.12);
  a.rect(X0, YF, X1, YB); a.circ(cx, YF + D * 0.3, rl, DET);
  return a;
}
function contact(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, g = 5, hb = (H - g) * 0.58;
  a.box(X0, YB - D, Z1 - hb, X1, YB, Z1); a.box(X0 + 3, YF, Z1 - hb + 3, X1 - 3, YB - D, Z1 - 3);                // sensor housing
  a.box(X0, YB - D, Z0, X1, YB, Z0 + (H - g - hb)); a.box(X0 + 3, YF, Z0 + 3, X1 - 3, YB - D, Z0 + (H - g - hb) - 0.5);  // magnet housing
  for (const z of [Z1 - hb * 0.5, Z0 + (H - g - hb) * 0.5]) a.ycyl(YF - 1, YF + 3, cx, z, 3.4, 12);
  a.ycyl(YF - 1, YF + 3, cx, Z1 - hb * 0.5, 3.4, 12); a.box(cx - W * 0.3, YF - 1, Z1 - hb * 0.82, cx + W * 0.3, YF + 2, Z1 - hb * 0.74);
  a.tube([[cx, YB - 3, Z1 - hb * 0.5], [cx, YB - 3, Z1 - hb * 0.5 + 40], [cx + 12, YB - 3, Z1]], [2, 2, 2], 7);
  for (const z of [Z1 - hb * 0.18, Z0 + (H - g - hb) * 0.2]) { a.cyl(X0 + W * 0.18, YB - D * 0.6, z, z + 0.01, 0.01, 3); scr(a, X0 + W * 0.15, z, YF, 2); scr(a, X1 - W * 0.15, z, YF, 2); }
  ringY(a, cx, Z1 - hb * 0.5, YF - 1, 7, 1, 20, 6); ringY(a, cx, Z0 + (H - g - hb) * 0.5, YF - 1, 7, 1, 20, 6); a.ycyl(YF - 1, YF + 2, cx, Z0 + (H - g - hb) * 0.5, 2.4, 10);
  for (const z of [Z1 - hb * 0.12, Z0 + (H - g - hb) * 0.88]) for (const x of [X0 + 6, X1 - 6]) a.ycyl(YF - 1, YF + 2, x, z, 2.2, 8);
  a.cyl(cx, YB - D * 0.5, Z1 - hb - 0.01 + 0.01, Z1 - hb + 0.02, 0.5, 4);
  a.rect(X0, YF, X1, YB); a.line(X0, YF, X1, YF, DET);
  return a;
}
function smoke(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2;
  a.cyl(cx, cy, Z1 - 8, Z1, R, 36); a.cyl(cx, cy, Z1 - 14, Z1 - 8, R * 0.93, 36);
  domeA(a, 'z', cx, cy, Z1 - 14, R * 0.86, H - 14 - 1, -1, 36, 9);
  for (let i = 0; i < 18; i++) { const t = i / 18 * TAU; a.cyl(cx + R * 0.8 * cs(t), cy + R * 0.8 * sn(t), Z1 - 20, Z1 - 14, 3.4, 8); }
  ringZ(a, cx, cy, Z0 + 4, R * 0.5, 1.4, 24, 6); a.cyl(cx, cy, Z0, Z0 + 5, R * 0.18, 16); a.cyl(cx + R * 0.55, cy, Z0 + 6, Z0 + 11, 3, 8);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.86, DET); a.circ(cx, cy, R * 0.18, DET);
  return a;
}
function sprinkler(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2;
  a.cyl(cx, cy, Z1 - 3, Z1, R * 0.95, 32); a.cyl(cx, cy, Z1 - 6, Z1 - 3, R * 0.6, 32);                                    // escutcheon
  a.cyl(cx, cy, Z1 - 24, Z1 - 6, R * 0.2, 6); a.cyl(cx, cy, Z1 - 30, Z1 - 24, R * 0.26, 6);
  for (const s of [-1, 1]) { a.tube([[cx + s * R * 0.2, cy, Z1 - 30], [cx + s * R * 0.32, cy, Z1 - 42], [cx + s * R * 0.2, cy, Z0 + 20]], [3.4, 3, 2.6], 8); a.ell(cx + s * R * 0.32, cy, Z1 - 42, 3.4, 3.4, 3.4, 8, 5); }
  a.cyl(cx, cy, Z0 + 12, Z0 + 20, R * 0.2, 12); a.cyl(cx, cy, Z0 + 5, Z0 + 12, R * 0.5, 28); a.cyl(cx, cy, Z0, Z0 + 5, R * 0.7, 28);
  a.ell(cx, cy, Z1 - 52, 5, 5, 11, 12, 6); a.tube([[cx, cy, Z1 - 30], [cx, cy, Z1 - 42]], [1.8, 1.8], 6);
  for (let i = 0; i < 8; i++) { const t = i / 8 * TAU; a.cyl(cx + R * 0.62 * cs(t), cy + R * 0.62 * sn(t), Z0, Z0 + 5, 2, 6); }
  a.circ(cx, cy, R * 0.95); a.circ(cx, cy, R * 0.7, DET); a.circ(cx, cy, R * 0.2, DET);
  return a;
}
function bell(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, zc = Z0 + H * 0.5, R = W / 2;
  a.box(cx - R * 0.8, YB - 14, zc - R * 0.8, cx + R * 0.8, YB, zc + R * 0.8); a.cyl(cx, YB - 8, zc - R, zc - R + 0.01, 0.01, 3);
  a.ycyl(YB - 14, YB - 22, cx, zc, R * 0.45, 18); domeA(a, 'y', cx, zc, YB - 22, R * 0.98, D - 22 - 2, -1, 32, 9);
  ringY(a, cx, zc, YB - 22, R * 0.98, 2.4, 32, 8);
  a.ycyl(YF + 10, YF + 2, cx, zc, 4, 10); a.ycyl(YF + 3, YF + 12, cx, zc, 7, 12);
  a.tube([[cx + R * 0.2, YB - 22, zc - R * 0.25], [cx + R * 0.35, YB - 40, zc - R * 0.3], [cx + R * 0.5, YF + 24, zc - R * 0.28]], [2, 2, 2], 6); a.ell(cx + R * 0.5, YF + 22, zc - R * 0.28, 5, 5, 5, 8, 5);
  a.box(cx - R * 0.6, YB - 8, Z0, cx + R * 0.6, YB, Z0 + R * 0.2);
  for (const sx of [-1, 1]) scr(a, cx + sx * R * 0.7, zc + R * 0.7, YB - 17, 3);
  a.rect(X0, YF, X1, YB); a.circ(cx, YB - D * 0.5, R * 0.95, DET);
  return a;
}
function hornStrobe(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a;
  a.box(X0, YB - D * 0.5, Z0, X1, YB, Z1); a.box(X0 + 4, YF + 4, Z0 + 4, X1 - 4, YB - D * 0.5, Z1 - 4);
  const sh = H * 0.46;                                                                                         // strobe lens (upper)
  a.box(X0 + W * 0.12, YF, Z1 - sh - H * 0.05, X1 - W * 0.12, YF + 14, Z1 - H * 0.05); a.box(X0 + W * 0.2, YF + 3, Z1 - sh, X1 - W * 0.2, YF + 18, Z1 - H * 0.1);
  a.ell(cx, YF + 22, Z1 - H * 0.28, W * 0.12, 8, sh * 0.25, 14, 6);
  for (let i = 0; i < 7; i++) a.box(X0 + W * 0.14, YF + 2, Z0 + H * 0.08 + i * H * 0.065, X1 - W * 0.14, YF + 9, Z0 + H * 0.08 + i * H * 0.065 + 3);   // horn slots
  a.box(X0 + W * 0.2, YF - 1, Z0 + H * 0.5 - 6, X1 - W * 0.2, YF + 1, Z0 + H * 0.5 - 1);
  for (const [x, z] of [[X0 + W * 0.07, Z1 - H * 0.07], [X1 - W * 0.07, Z1 - H * 0.07], [X0 + W * 0.07, Z0 + H * 0.07], [X1 - W * 0.07, Z0 + H * 0.07]]) scr(a, x, z, YF + 2);
  for (let i = 0; i < 7; i++) for (const sx of [-1, 1]) a.ycyl(YF + 2, YF + 6, cx + sx * W * 0.3, Z0 + H * 0.1 + i * H * 0.065, 1.6, 6);
  ringY(a, cx, Z1 - H * 0.28, YF + 18, W * 0.16, 1.6, 24, 6); a.ycyl(YF + 12, YF + 20, cx, Z1 - H * 0.28, W * 0.05, 14); a.cyl(cx, YB - D * 0.5, Z0 - 0.01 + 0.01, Z0 + 6, 0.5, 4);
  a.rect(X0, YF, X1, YB); a.rect(X0 + W * 0.12, YF, X1 - W * 0.12, YF + 14, DET);
  return a;
}
function clock(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, R = W / 2, zc = Z0 + H / 2;
  a.ycyl(YB - 12, YB, cx, zc, R * 0.96, 40); a.ycyl(YF + 6, YB - 12, cx, zc, R, 44);
  ringY(a, cx, zc, YF + 4, R * 0.95, 4, 40, 10); a.ycyl(YF + 4, YF + 8, cx, zc, R * 0.9, 40);
  for (let i = 0; i < 12; i++) { const t = i / 12 * TAU, big = i % 3 === 0, rr = R * (big ? 0.76 : 0.8); a.tube([[cx + rr * cs(t), YF + 3, zc + rr * sn(t)], [cx + R * 0.88 * cs(t), YF + 3, zc + R * 0.88 * sn(t)]], [big ? 3.2 : 1.6, big ? 3.2 : 1.6], 6); }
  for (let i = 0; i < 60; i += 1) if (i % 5) { const t = i / 60 * TAU; a.ycyl(YF + 3, YF + 5, cx + R * 0.86 * cs(t), zc + R * 0.86 * sn(t), 0.9, 4); }
  a.tube([[cx, YF + 2, zc], [cx - R * 0.2, YF + 2, zc + R * 0.45]], [3.6, 2.4], 8); a.tube([[cx, YF + 1, zc], [cx + R * 0.62, YF + 1, zc + R * 0.18]], [2.6, 1.6], 8);
  a.tube([[cx, YF, zc], [cx - R * 0.15, YF, zc - R * 0.7]], [1.1, 0.8], 6); a.ycyl(YF - 0.5, YF + 3, cx, zc, 4.2, 14);
  a.rect(X0, YF, X1, YB); a.circ(cx, YB - D * 0.5, R * 0.8, DET);
  return a;
}
function closer(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, zc = Z0 + H / 2, bl = W * 0.5;
  a.box(X0, YB - D * 0.42, Z0, X0 + bl, YB, Z1);                                                       // mounting plate side
  a.box(X0 + 4, YF + D * 0.1, Z0 + 4, X0 + bl - 4, YB - D * 0.42, Z1 - 4);                            // body
  a.xcyl(X0 + 6, X0 + bl - 6, YF + D * 0.1 + (D * 0.48) / 2, zc, H * 0.5, 24);
  a.ell(X0 + 4, YF + D * 0.34, zc, 8, H * 0.5, H * 0.5, 12, 8); a.ell(X0 + bl - 4, YF + D * 0.34, zc, 8, H * 0.5, H * 0.5, 12, 8);
  a.cyl(X0 + bl * 0.3, YF + D * 0.34, zc - H * 0.5 - 2, zc + H * 0.5 + 2, 4.5, 10); a.cyl(X0 + bl * 0.75, YF + D * 0.34, zc - H * 0.5 - 2, zc + H * 0.5 + 2, 3.6, 10);
  for (const x of [X0 + bl * 0.45, X0 + bl * 0.6]) a.ycyl(YF + 2, YF + D * 0.2, x, zc, 4, 10);          // speed valves
  a.cyl(X0 + bl, YF + D * 0.34, zc - 5, zc + 5, 7, 12);                                                // pinion
  a.tube([[X0 + bl, YF + D * 0.34, zc], [X0 + bl + (W - bl) * 0.55, YF + D * 0.2, zc], [X1 - 12, YF + D * 0.12, zc]], [6, 5, 4], 8);   // arm
  a.ell(X0 + bl + (W - bl) * 0.55, YF + D * 0.2, zc, 7, 7, 7, 10, 6);
  a.tube([[X0 + bl + (W - bl) * 0.55, YF + D * 0.2, zc], [X1 - 8, YB - D * 0.4, zc + 6]], [4, 4], 8);
  a.box(X1 - 28, YB - D * 0.42, Z0 + H * 0.15, X1, YB, Z1 - H * 0.15); a.box(X1 - 28, YF + D * 0.05, zc - 7, X1 - 6, YB - D * 0.42, zc + 7);
  for (const x of [X0 + 12, X0 + bl - 12]) a.ycyl(YF + D * 0.1 - 3, YF + D * 0.1, x, Z1 - 10, 3, 8);
  a.rect(X0, YF, X1, YB); a.rect(X0, YF + D * 0.1, X0 + bl, YB - D * 0.42, DET); a.line(X0 + bl, YF + D * 0.34, X1 - 8, YF + D * 0.12, DET);
  return a;
}
function lever(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, zc = Z0 + H / 2, r = 22;
  a.ycyl(YB - 7, YB, X0 + r + 3, zc, r + 4, 28); a.ycyl(YB - 12, YB - 7, X0 + r + 3, zc, r, 28); ringY(a, X0 + r + 3, zc, YB - 12, r, 2, 28, 6);
  a.ycyl(YB - 24, YB - 12, X0 + r + 3, zc, 11, 16); a.ycyl(YF + 8, YB - 24, X0 + r + 3, zc, 8, 16);
  const hp = [[X0 + r + 3, YF + 8, zc], [X0 + r + 18, YF + 6, zc], [X0 + W * 0.55, YF + 6, zc], [X1 - 14, YF + 6, zc]];
  for (let k = 0; k < hp.length - 1; k++) a.tube([hp[k], hp[k + 1]], [8, 7], 12);
  a.ell(X0 + r + 3, YF + 8, zc, 10, 10, 10, 12, 6); a.ell(X1 - 12, YF + 6, zc, 12, 7, 7, 12, 7);
  a.tube([[X0 + r + 3, YB - 9, zc + 10], [X0 + r + 3, YB - 9, zc + 11]], [3, 3], 6);
  for (const dz of [-1, 1]) a.ycyl(YB - 12, YB - 8, X0 + r + 3, zc + dz * (r + 1), 1.8, 6);
  a.rect(X0, YF, X1, YB); a.circ(X0 + r + 3, YB - 4, r + 4, DET); a.line(X0 + r + 3, YF + 6, X1 - 6, YF + 6, DET);
  return a;
}
function doorStop(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2;
  a.cyl(cx, cy, Z0, Z0 + 5, R * 0.8, 28); a.cyl(cx, cy, Z0 + 5, Z0 + 12, R * 0.5, 24); a.cyl(cx, cy, Z0 + 12, Z0 + 20, R * 0.3, 16);
  for (let k = 0; k < 4; k++) a.cyl(cx + R * 0.55 * cs(k * PI / 2 + 0.78), cy + R * 0.55 * sn(k * PI / 2 + 0.78), Z0, Z0 + 7, 2.6, 6);
  const hp = [], n = 54; for (let i = 0; i <= n; i++) { const t = i / n * 3.5 * TAU; hp.push([cx + R * 0.22 * cs(t), cy + R * 0.22 * sn(t), Z0 + 20 + (H * 0.5 - 20) * i / n]); }
  a.tube(hp, hp.map(() => 2.2), 8);
  a.cyl(cx, cy, Z0 + 16, Z0 + H * 0.52, R * 0.12, 10); a.cyl(cx, cy, Z0 + H * 0.5, Z0 + H * 0.56, R * 0.4, 20);
  a.cyl(cx, cy, Z0 + H * 0.56, Z1 - R * 0.3, R * 0.36, 24); a.ell(cx, cy, Z1 - R * 0.3, R * 0.36, R * 0.36, R * 0.3, 24, 8);
  ringZ(a, cx, cy, Z0 + H * 0.7, R * 0.36, 1.2, 24, 5);
  a.circ(cx, cy, R * 0.8); a.circ(cx, cy, R * 0.36, DET);
  return a;
}
function camDome(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2;
  a.cyl(cx, cy, Z1 - 7, Z1, R, 40); a.cyl(cx, cy, Z1 - 16, Z1 - 7, R * 0.94, 40); ringZ(a, cx, cy, Z1 - 16, R * 0.94, 2, 36, 6);
  for (let i = 0; i < 3; i++) { const t = i / 3 * TAU + 0.5; a.cyl(cx + R * 0.82 * cs(t), cy + R * 0.82 * sn(t), Z1 - 9, Z1 - 5, 2.4, 8); }
  domeA(a, 'z', cx, cy, Z1 - 16, R * 0.86, H - 17, -1, 40, 10);
  a.cyl(cx, cy, Z1 - 30, Z1 - 16, R * 0.16, 14); a.ell(cx, cy, Z1 - 36, R * 0.3, R * 0.3, R * 0.2, 20, 8);
  a.tube([[cx, cy, Z1 - 36], [cx, cy - R * 0.3, Z1 - 42]], [R * 0.2, R * 0.16], 14); a.ell(cx, cy - R * 0.32, Z1 - 42, R * 0.15, R * 0.06, R * 0.15, 14, 8);
  a.tube([[cx - R * 0.35, cy, Z1 - 20], [cx - R * 0.35, cy, Z1 - 38]], [3, 3], 8); a.tube([[cx + R * 0.35, cy, Z1 - 20], [cx + R * 0.35, cy, Z1 - 38]], [3, 3], 8);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.86, DET); a.circ(cx, cy, R * 0.3, DET);
  return a;
}
function camPtz(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2, rd = R * 0.9, zd = Z0 + rd, zm = Z0 + rd + (Z1 - 80 - Z0 - rd) * 0.0;
  a.cyl(cx, cy, Z1 - 8, Z1, R * 0.96, 40); a.cyl(cx, cy, Z1 - 30, Z1 - 8, R * 0.7, 36);
  for (let i = 0; i < 4; i++) { const t = i / 4 * TAU + 0.78; a.cyl(cx + R * 0.82 * cs(t), cy + R * 0.82 * sn(t), Z1 - 12, Z1 - 4, 3, 8); }
  a.cyl(cx, cy, Z1 - 90, Z1 - 30, R * 0.92, 40); ringZ(a, cx, cy, Z1 - 50, R * 0.92, 1.8, 40, 6); ringZ(a, cx, cy, Z1 - 90, R * 0.93, 2, 40, 6);
  for (let i = 0; i < 16; i++) { const t = i / 16 * TAU; a.cyl(cx + R * 0.93 * cs(t), cy + R * 0.93 * sn(t), Z1 - 84, Z1 - 60, 1.8, 5); }
  a.cyl(cx, cy, zd, Z1 - 90, rd, 40); domeA(a, 'z', cx, cy, zd, rd, rd, -1, 40, 10);
  a.cyl(cx, cy, zd + 4, Z1 - 90, rd * 0.18, 12);
  a.ell(cx, cy, zd, rd * 0.34, rd * 0.34, rd * 0.3, 20, 10);
  a.tube([[cx, cy, zd], [cx, cy - rd * 0.5, zd]], [rd * 0.22, rd * 0.2], 14); a.ell(cx, cy - rd * 0.52, zd, rd * 0.17, rd * 0.05, rd * 0.17, 14, 8);
  for (const s of [-1, 1]) { a.cyl(cx + s * rd * 0.42, cy, zd - rd * 0.3, Z1 - 91, 3, 8); a.ell(cx + s * rd * 0.4, cy, zd, 7, 7, 7, 8, 5); }
  a.circ(cx, cy, R * 0.96); a.circ(cx, cy, R * 0.9, DET); a.circ(cx, cy, rd * 0.34, DET);
  return a;
}
function camBullet(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2;
  a.box(cx - R * 0.8, YB - 8, Z1 - H * 0.28, cx + R * 0.8, YB, Z1); a.cyl(cx, YB - 14, Z1 - H * 0.24, Z1 - H * 0.04, R * 0.33, 16);
  a.ell(cx, YB - 22, Z1 - H * 0.16, R * 0.34, R * 0.34, R * 0.34, 14, 8);
  const p0 = [cx, YB - 28, Z1 - H * 0.24], p1 = [cx, YF + 20, Z0 + H * 0.2], p2 = [cx, YF + 5, Z0 + H * 0.04];
  a.tube([p0, p1], [R * 0.52, R * 0.52], 24); a.tube([p1, p2], [R * 0.58, R * 0.5], 24); a.ell(...p0, R * 0.52, R * 0.52, R * 0.52, 14, 8);
  a.box(cx - R * 0.6, YB - 44, Z1 - H * 0.3, cx + R * 0.6, YB - 30, Z1 - H * 0.24);                              // sun shield
  a.tube([[cx, YF + 6, Z0 + H * 0.06], [cx, YF + 2, Z0 + H * 0.02]], [R * 0.34, R * 0.28], 16); a.ell(cx, YF + 6, Z0 + H * 0.045, R * 0.2, R * 0.12, R * 0.2, 12, 6);
  for (let i = 0; i < 6; i++) { const t = i / 6 * TAU; a.cyl(cx + R * 0.44 * cs(t), YF + 12 + R * 0.44 * sn(t) * 0.2, Z0 + H * 0.06 - 4, Z0 + H * 0.06, 1.8, 6); }
  a.tube([[cx, YB - 14, Z1 - H * 0.04], [cx, YB - 3, Z1 - H * 0.04], [cx + R * 0.5, YB - 3, Z1 - H * 0.04 + 14]], [2.4, 2.4, 2.4], 6);
  a.rect(X0, YF, X1, YB); a.circ(cx, YB - 10, R * 0.33, DET); a.line(cx, YB - 14, cx, YF + 6, DET);
  return a;
}

/** Coiled-less cable: a hanging loop from (x0,z0) down and across to (x1,z1) at depth y. */
function cable(a, x0, z0, x1, z1, y, r, sag) {
  const p = []; for (let i = 0; i <= 14; i++) { const t = i / 14; p.push([x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t - sag * sn(PI * t)]); }
  for (let k = 0; k < p.length - 1; k++) a.tube([p[k], p[k + 1]], [r, r], 8); for (let k = 1; k < p.length - 1; k++) a.ell(p[k][0], p[k][1], p[k][2], r, r, r, 8, 5);
}
function plug(a, x, y, z0, z1, r) {                       // vertical connector handle with a head and nozzle
  a.tube([[x, y, z1], [x, y, z0 + r * 2.4]], [r, r * 1.15], 14); a.ell(x, y, z0 + r * 2.4, r * 1.15, r * 1.15, r * 1.2, 12, 6);
  a.box(x - r * 1.3, y - r * 1.2, z0 + r * 0.6, x + r * 1.3, y + r * 1.2, z0 + r * 2.4); a.cyl(x, y, z0, z0 + r * 0.6, r * 0.85, 18);
  for (let i = 0; i < 5; i++) a.cyl(x + (i % 3 - 1) * r * 0.5, y + (i > 2 ? 0.45 : -0.2) * r, z0 - 2, z0 + 1, r * 0.16, 6);
  a.box(x - r * 0.7, y - r * 1.35, z0 + r * 3.2, x + r * 0.7, y - r * 1.15, z0 + r * 5);
}
function evWall(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a;
  a.box(X0, YB - 30, Z0, X1, YB, Z1); a.box(X0 + 6, YF + 14, Z0 + 6, X1 - 6, YB - 30, Z1 - 6); a.box(X0 + 14, YF, Z0 + 14, X1 - 14, YF + 14, Z1 - 14);
  ringY(a, cx, Z1 - H * 0.2, YF + 2, W * 0.14, 2.4, 28, 8); a.ycyl(YF, YF + 4, cx, Z1 - H * 0.2, W * 0.1, 24);
  a.box(X0 + W * 0.2, YF - 1, Z1 - H * 0.47, X1 - W * 0.2, YF + 4, Z1 - H * 0.34);                 // display
  a.box(X0 + W * 0.23, YF - 3, Z1 - H * 0.45, X1 - W * 0.23, YF, Z1 - H * 0.36);
  a.box(X0 + W * 0.18, YF + 1, Z1 - H * 0.6, X1 - W * 0.18, YF + 5, Z1 - H * 0.56);                // LED bar
  a.box(X0 + W * 0.1, YF + 14, Z0 + 18, X0 + W * 0.45, YF + 52, Z0 + H * 0.28);                    // holster
  a.box(X0 + W * 0.14, YF + 20, Z0 + H * 0.12, X0 + W * 0.41, YF + 56, Z0 + H * 0.3);
  cable(a, X1 - W * 0.22, Z0 + 10, X0 + W * 0.275, Z0 + H * 0.34, YF + 34, 6.5, H * 0.18);
  plug(a, X0 + W * 0.275, YF + 38, Z0 + H * 0.12, Z0 + H * 0.4, 11);
  a.cyl(X1 - W * 0.22, YF + 30, Z0 - 0.01, Z0 + 18, 12, 14);
  for (const [x, z] of [[X0 + W * 0.05, Z0 + H * 0.05], [X1 - W * 0.05, Z0 + H * 0.05], [X0 + W * 0.05, Z1 - H * 0.05], [X1 - W * 0.05, Z1 - H * 0.05]]) scr(a, x, z, YF + 10, 3);
  a.rect(X0, YF, X1, YB); a.rect(X0 + 14, YF, X1 - 14, YF + 14, DET); a.circ(X1 - W * 0.22, YF + 30, 12, DET);
  return a;
}
function evPed(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2;
  a.box(cx - R, cy - R, Z0, cx + R, cy + R, Z0 + 40); a.box(cx - R * 0.8, cy - R * 0.8, Z0 + 40, cx + R * 0.8, cy + R * 0.8, Z0 + 90);
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) a.ycyl(cy + y * R * 0.82 - 5, cy + y * R * 0.82 + 5, cx + x * R * 0.82, Z0 + 46, 6, 8);
  const oc = (rr) => { const p = []; for (let i = 0; i < 8; i++) p.push([cx + rr * cs(i * PI / 4 + PI / 8), cy + rr * sn(i * PI / 4 + PI / 8)]); return p; };
  a.prism(oc(R * 0.62), Z0 + 90, Z1 - 120); a.prism(oc(R * 0.7), Z1 - 120, Z1 - 70); a.prism(oc(R * 0.56), Z1 - 70, Z1 - 20);
  domeA(a, 'z', cx, cy, Z1 - 20, R * 0.5, 20, 1, 24, 5); ringZ(a, cx, cy, Z1 - 10, R * 0.58, 3, 28, 8);                    // light ring
  const yF = cy - R * 0.62;
  a.box(cx - R * 0.42, yF - 3, Z0 + H * 0.52, cx + R * 0.42, yF + 6, Z0 + H * 0.78); a.box(cx - R * 0.36, yF - 5, Z0 + H * 0.55, cx + R * 0.36, yF - 2, Z0 + H * 0.75);
  a.ycyl(yF - 5, yF + 2, cx, Z0 + H * 0.82, R * 0.12, 18); ringY(a, cx, Z0 + H * 0.82, yF - 4, R * 0.16, 1.8, 20, 6);
  a.box(cx - R * 0.3, yF - 3, Z0 + H * 0.88, cx + R * 0.3, yF + 2, Z0 + H * 0.91);
  a.box(cx - R * 0.28, yF - 38, Z0 + H * 0.18, cx + R * 0.28, yF + 4, Z0 + H * 0.42);                                          // holster
  a.box(cx - R * 0.22, yF - 42, Z0 + H * 0.22, cx + R * 0.22, yF - 30, Z0 + H * 0.38);
  plug(a, cx, yF - 26, Z0 + H * 0.2, Z0 + H * 0.5, 14);
  const cp = [[cx + R * 0.55, yF - 4, Z0 + H * 0.4], [cx + R * 0.58, yF - 40, Z0 + H * 0.34], [cx + R * 0.55, yF - 56, Z0 + H * 0.18], [cx + R * 0.4, yF - 56, Z0 + H * 0.1], [cx + R * 0.1, yF - 40, Z0 + H * 0.3], [cx, yF - 30, Z0 + H * 0.4]];
  for (let k = 0; k < cp.length - 1; k++) a.tube([cp[k], cp[k + 1]], [8, 8], 8); for (let k = 1; k < cp.length - 1; k++) a.ell(...cp[k], 8, 8, 8, 8, 5);
  a.rect(cx - R, cy - R, cx + R, cy + R); a.prism; a.poly(oc(R * 0.62).map(([x, y]) => [x, y]), DET); a.circ(cx, yF - 20, 16, DET);
  return a;
}
function atm(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, lh = H * 0.42;
  a.box(X0, YF, Z0, X1, YB, Z0 + 70); a.box(X0 + 10, YF + 10, Z0 + 70, X1 - 10, YB, Z0 + lh);                               // plinth and safe
  a.box(X0 + 20, YF + 3, Z0 + lh - 8, X1 - 20, YF + 12, Z0 + lh); a.box(X0 + 40, YF, Z0 + lh * 0.2, X0 + 80, YF + 10, Z0 + lh * 0.8);
  a.ycyl(YF, YF + 14, X1 - 90, Z0 + lh * 0.5, 22, 16); a.ycyl(YF - 3, YF, X1 - 90, Z0 + lh * 0.5, 14, 16);
  a.box(X0, YF + D * 0.1, Z0 + lh, X1, YB, Z1 - 60);                                                                         // upper cabinet
  a.box(X0 + 20, YF + D * 0.1 - 4, Z1 - 60, X1 - 20, YB - 40, Z1);                                                          // top hood
  a.box(X0 + 10, YF, Z0 + lh + 40, X1 - 10, YF + D * 0.1 + 6, Z0 + lh + H * 0.2);
  const sz0 = Z1 - H * 0.28, sz1 = Z1 - 110;                                                                                 // screen, privacy hoods
  a.frame(X0 + W * 0.2, sz0 - 20, X1 - W * 0.2 - 100, sz1 + 20, YF, YF + 28, 20); a.box(X0 + W * 0.2 + 20, YF + 14, sz0, X1 - W * 0.2 - 120, YF + 22, sz1);
  a.box(X0 + W * 0.2 - 4, YF - 40, sz1 + 20, X1 - W * 0.2 - 96, YF, sz1 + 40);
  for (let i = 0; i < 4; i++) for (const sx of [X0 + W * 0.2 - 36, X1 - W * 0.2 - 90]) a.box(sx, YF + 6, sz0 + 10 + i * 40, sx + 24, YF + 22, sz0 + 38 + i * 40);   // soft keys
  const ky = Z0 + lh + H * 0.2 + 40, kw = 36, kx0 = X0 + W * 0.16;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) a.box(kx0 + c * (kw + 8), YF + 6, ky + (3 - r) * 36, kx0 + c * (kw + 8) + kw, YF + 20, ky + (3 - r) * 36 + 28);
  for (let i = 0; i < 4; i++) a.box(kx0 + 3 * (kw + 8) + 16, YF + 6, ky + i * 36, kx0 + 3 * (kw + 8) + 16 + 46, YF + 20, ky + i * 36 + 28);
  a.box(X1 - W * 0.2 - 88, YF, ky + 90, X1 - W * 0.2 + 30, YF + 20, ky + 140); a.box(X1 - W * 0.2 - 60, YF - 2, ky + 108, X1 - W * 0.2 + 2, YF + 3, ky + 124); // card reader
  a.box(X1 - W * 0.2 - 88, YF, ky + 10, X1 - W * 0.2 + 30, YF + 20, ky + 64); a.box(X1 - W * 0.2 - 70, YF - 2, ky + 30, X1 - W * 0.2 + 12, YF + 3, ky + 40);   // receipt
  a.box(X0 + 50, YF - 4, Z0 + lh + 22, X1 - 50, YF + 12, Z0 + lh + 30); a.box(X0 + 70, YF - 2, Z0 + lh - 3, X1 - 70, YF + 3, Z0 + lh + 6);                  // cash slot and chute
  a.ell(X0 + W * 0.12, YF + 2, Z0 + H * 0.88, 16, 5, 16, 12, 6); for (let i = 0; i < 6; i++) a.ycyl(YF - 2, YF + 2, X0 + W * 0.1 + (i % 3) * 8, Z0 + H * 0.82 + Math.floor(i / 3) * 8, 1.6, 5);
  a.rect(X0, YF, X1, YB); a.rect(X0 + 10, YF + D * 0.1, X1 - 10, YB, DET); a.line(X0 + 20, YF, X1 - 20, YF);
  return a;
}
function vending(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, pw = W * 0.7;
  a.box(X0, YB - 14, Z0, X1, YB, Z1); a.box(X0, YF, Z0, X0 + 14, YB, Z1); a.box(X1 - 14, YF, Z0, X1, YB, Z1); a.box(X0, YF, Z1 - 14, X1, YB, Z1); a.box(X0, YF, Z0, X1, YB, Z0 + 90);
  a.box(X0 + 14, YF + 20, Z1 - 150, X1 - 14, YB - 14, Z1 - 14);                                                       // lit header
  a.box(X0 + 30, YF, Z1 - 140, X1 - 30, YF + 22, Z1 - 30); a.box(X0 + 60, YF - 2, Z1 - 110, X1 - 60, YF + 2, Z1 - 60);
  a.frame(X0 + 14, Z0 + 330, X0 + pw, Z1 - 150, YF, YF + 28, 24); a.box(X0 + 38, YF + 8, Z0 + 354, X0 + pw - 24, YF + 16, Z1 - 174);    // glass
  const z0 = Z0 + 360, z1 = Z1 - 190, rows = 6, cols = 5, sp = (z1 - z0) / rows, cw = (pw - 100) / cols;
  for (let r = 0; r < rows; r++) {
    const zs = z0 + r * sp; a.box(X0 + 22, YF + 40, zs, X0 + pw - 10, YB - 20, zs + 8);
    for (let c = 0; c < cols; c++) { const x = X0 + 62 + (c + 0.5) * cw; a.ell(x, YF + 130, zs + 8 + sp * 0.35, cw * 0.32, cw * 0.32, sp * 0.33, 12, 7); a.cyl(x, YF + 130, zs + 8 + sp * 0.62, zs + 8 + sp * 0.74, cw * 0.14, 8);
      a.tube([[x, YF + 60, zs + 16], [x, YF + 100, zs + 14]], [2, 2], 5); }
  }
  const px = X0 + pw + 20, pw2 = X1 - 14 - px;                                                                         // control panel
  a.box(px - 10, YF, Z0 + 330, X1 - 14, YF + 22, Z1 - 150); a.box(px, YF - 2, Z1 - 340, X1 - 24, YF + 4, Z1 - 200);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) a.ycyl(YF - 6, YF - 2, px + pw2 * (0.2 + c * 0.3), Z1 - 400 - r * 36, 11, 12);
  a.box(px + pw2 * 0.2, YF - 4, Z1 - 600, X1 - 40, YF, Z1 - 530); a.box(px + pw2 * 0.15, YF - 4, Z1 - 720, px + pw2 * 0.5, YF, Z1 - 650); a.box(px + pw2 * 0.6, YF - 3, Z1 - 720, X1 - 36, YF, Z1 - 650);
  a.box(X0 + 20, YF, Z0 + 90, X0 + pw, YF + 24, Z0 + 330); a.box(X0 + 40, YF - 2, Z0 + 120, X0 + pw - 20, YF + 8, Z0 + 280);                            // dispensing bin and flap
  a.box(X0 + 56, YF - 8, Z0 + 270, X0 + pw - 36, YF - 2, Z0 + 276);
  a.rect(X0, YF, X1, YB); a.rect(X0 + 14, YF + 28, X0 + pw, YB - 14, DET); a.line(X0 + pw, YF, X0 + pw, YB, DET);
  return a;
}
function cooler(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a;
  a.box(X0, YF, Z0 + 40, X1, YB, Z1 - 30); a.box(X0 + 6, YF + 4, Z0, X1 - 6, YB - 4, Z0 + 40);
  for (const [x, y] of [[X0 + 28, YF + 28], [X1 - 28, YF + 28], [X0 + 28, YB - 28], [X1 - 28, YB - 28]]) a.cyl(x, y, Z0 - 0.01, Z0 + 14, 14, 10);
  a.box(X0 + 6, YF + 4, Z1 - 30, X1 - 6, YB - 4, Z1 - 12); a.cyl(cx, cy, Z1 - 12, Z1 - 6, mn(W, D) * 0.45, 32); a.cyl(cx, cy, Z1 - 6, Z1, mn(W, D) * 0.26, 28);
  ringZ(a, cx, cy, Z1 - 4, mn(W, D) * 0.32, 2, 28, 6);
  a.box(X0 + 22, YF - 2, Z0 + H * 0.42, X1 - 22, YF + 8, Z0 + H * 0.45); a.box(X0 + 20, YF - 22, Z0 + H * 0.42, X1 - 20, YF + 2, Z0 + H * 0.428);            // drip tray
  for (let i = 0; i < 9; i++) a.box(X0 + 28 + i * (W - 56) / 9, YF - 21, Z0 + H * 0.428, X0 + 28 + i * (W - 56) / 9 + 8, YF + 1, Z0 + H * 0.432 + 3);
  a.box(X0 + W * 0.2, YF, Z0 + H * 0.52, X1 - W * 0.2, YF + 6, Z0 + H * 0.64);
  for (const [x, c] of [[cx - W * 0.2, 1], [cx + W * 0.2, 2]]) {
    a.tube([[x, YF + 8, Z0 + H * 0.67], [x, YF - 24, Z0 + H * 0.67], [x, YF - 36, Z0 + H * 0.6]], [8, 7, 6], 12); a.ell(x, YF - 24, Z0 + H * 0.67, 8, 8, 8, 10, 6);
    a.ycyl(YF - 4, YF + 2, x, Z0 + H * 0.58, 9, 14); a.box(x - 12, YF - 4, Z0 + H * 0.77, x + 12, YF, Z0 + H * 0.8);
  }
  for (let i = 0; i < 7; i++) a.box(X0 + W * 0.2, YF - 1, Z0 + 80 + i * 8, X1 - W * 0.2, YF + 3, Z0 + 82 + i * 8);
  a.rect(X0, YF, X1, YB); a.circ(cx, cy, mn(W, D) * 0.26, DET); a.rect(X0 + 20, YF - 22, X1 - 20, YF, DET);
  return a;
}
function mailbank(a, o = {}) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, wl = 5;
  a.box(X0, YB - wl, Z0, X1, YB, Z1); a.box(X0, YF, Z0, X0 + wl, YB, Z1); a.box(X1 - wl, YF, Z0, X1, YB, Z1); a.box(X0, YF, Z1 - wl, X1, YB, Z1); a.box(X0, YF, Z0, X1, YB, Z0 + wl);
  const cols = o.cols, rows = o.rows, cw = (W - 2 * wl) / cols, rh = (H - 2 * wl - (o.base || 0) - (o.hood || 0)) / rows;
  if (o.hood) extY(a, [[X0 - 10, Z1 - o.hood], [X1 + 10, Z1 - o.hood], [X1 - 4, Z1], [X0 + 4, Z1]], YF, YB);
  if (o.base) a.box(X0 + wl, YF + 20, Z0, X1 - wl, YB - 20, Z0 + o.base);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = X0 + wl + c * cw + 2, x1 = x0 + cw - 4, z0 = Z0 + (o.base || 0) + wl + r * rh + 2, z1 = z0 + rh - 4, tall = o.tall && r === 0 && c >= cols - o.tall;
    if (tall) { /* parcel locker door: double height */ }
    a.box(x0, YF - 5, z0, x1, YF + 8, z1); a.box(x0 + 3, YF - 7, z0 + 3, x1 - 3, YF - 5, z1 - 3);
    a.box(x0 + (x1 - x0) * 0.2, YF - 8, z1 - rh * 0.3, x1 - (x1 - x0) * 0.2, YF - 7, z1 - rh * 0.3 + 3);                              // mail slot
    a.ycyl(YF - 10, YF - 7, x1 - (x1 - x0) * 0.22, z0 + rh * 0.28, 4.5, 12); a.box(x1 - (x1 - x0) * 0.22 - 1, YF - 11, z0 + rh * 0.28 - 5, x1 - (x1 - x0) * 0.22 + 1, YF - 10, z0 + rh * 0.28 + 5);
    a.box(x0 + 6, YF - 8, z0 + rh * 0.22, x0 + 6 + (x1 - x0) * 0.28, YF - 7, z0 + rh * 0.22 + 7);                                       // number plate
    a.cyl(x0 - 1.5, YF + 3, z0 + 6, z0 + 10, 1.5, 6); a.cyl(x0 - 1.5, YF + 3, z1 - 10, z1 - 6, 1.5, 6);
  }
  a.rect(X0, YF, X1, YB); a.rect(X0 + wl, YF, X1 - wl, YB - wl, DET); for (let c = 1; c < cols; c++) a.line(X0 + wl + c * cw, YF, X0 + wl + c * cw, YB, DET);
  return a;
}
function lockers(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, cols = mx(1, Math.round(W / 305)), cw = W / cols, tiers = 6, base = 90, top = 50, th = (H - base - top) / tiers;
  a.box(X0, YB - 5, Z0 + base, X1, YB, Z1 - top); a.box(X0, YF, Z0 + base, X0 + 5, YB, Z1 - top); a.box(X1 - 5, YF, Z0 + base, X1, YB, Z1 - top); a.box(X0, YF, Z0 + base, X1, YB, Z0 + base + 5);
  extX(a, [[YF, Z1 - top], [YB, Z1 - top], [YB, Z1], [YF + D * 0.45, Z1 - top * 0.3]].slice(0, 4), X0, X1);
  for (const x of [X0 + 14, X1 - 14]) for (const y of [YF + 20, YB - 20]) a.box(x - 12, y - 12, Z0, x + 12, y + 12, Z0 + base);
  a.box(X0, YF + 4, Z0 + base - 4, X1, YF + 10, Z0 + base);
  for (let c = 0; c < cols; c++) for (let t = 0; t < tiers; t++) {
    const x0 = X0 + c * cw + 2, x1 = X0 + (c + 1) * cw - 2, z0 = Z0 + base + t * th + 3, z1 = z0 + th - 6;
    a.box(x0, YF, z0, x1, YF + 10, z1); a.box(x0 + 5, YF - 1.5, z0 + 5, x1 - 5, YF, z1 - 5);
    for (let v = 0; v < 4; v++) { a.box(x0 + 14, YF - 3, z1 - 18 - v * 9, x1 - 14, YF - 1, z1 - 14 - v * 9); }
    for (let v = 0; v < 3; v++) a.box(x0 + 14, YF - 3, z0 + 14 + v * 9, x1 - 14, YF - 1, z0 + 17 + v * 9);
    a.box(x1 - 34, YF - 6, z0 + th * 0.4, x1 - 14, YF - 1, z0 + th * 0.4 + 22); a.ycyl(YF - 9, YF - 6, x1 - 24, z0 + th * 0.4 + 11, 6, 10);
    a.box(x0 + 14, YF - 3, z0 + th * 0.46, x0 + 14 + 30, YF - 1, z0 + th * 0.46 + 14);
    a.cyl(x0 - 1, YF + 3, z0 + 6, z0 + 20, 2, 6); a.cyl(x0 - 1, YF + 3, z1 - 20, z1 - 6, 2, 6);
  }
  a.rect(X0, YF, X1, YB); for (let c = 1; c < cols; c++) a.line(X0 + c * cw, YF, X0 + c * cw, YB, DET); a.rect(X0 + 5, YF + 10, X1 - 5, YB - 5, DET);
  return a;
}
function bikeLocker(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, n = 2, cw = W / n;
  a.box(X0, YF, Z0, X1, YB, Z0 + 70);
  extX(a, [[YF, Z0 + 70], [YB, Z0 + 70], [YB, Z1], [YF + D * 0.08, Z1 - H * 0.08], [YF, Z1 - H * 0.22]], X0, X1);
  a.box(X0 - 0, YF + 10, Z0 + 70, X0 + 8, YB, Z1 - 10); a.box(X1 - 8, YF + 10, Z0 + 70, X1, YB, Z1 - 10);
  for (let i = 0; i < n; i++) {
    const x0 = X0 + i * cw + 10, x1 = X0 + (i + 1) * cw - 10, zt = Z1 - H * 0.2;
    a.frame(x0, Z0 + 90, x1, zt, YF - 10, YF + 12, 28); a.box(x0 + 28, YF + 2, Z0 + 118, x1 - 28, YF + 10, zt - 28);
    for (let v = 0; v < 10; v++) a.box(x0 + 60, YF - 13, Z0 + 150 + v * 14, x1 - 60, YF - 9, Z0 + 154 + v * 14);        // vent louvres
    a.box(x1 - 70, YF - 18, Z0 + H * 0.4, x1 - 40, YF - 9, Z0 + H * 0.4 + 120); a.ycyl(YF - 20, YF - 16, x1 - 55, Z0 + H * 0.4 + 60, 10, 14);
    a.box(x1 - 78, YF - 20, Z0 + H * 0.4 - 36, x1 - 32, YF - 12, Z0 + H * 0.4 - 8);
    for (let h = 0; h < 3; h++) a.cyl(x0 - 3, YF + 4, Z0 + 150 + h * (zt - Z0 - 300) / 2, Z0 + 150 + h * (zt - Z0 - 300) / 2 + 50, 5, 8);
    if (i === 0) a.box(X0 + i * cw + cw - 6, YF, Z0 + 90, X0 + i * cw + cw + 6, YF + 14, Z1 - 20);
  }
  a.box(X0 + 20, YF + 6, Z0 + 40, X1 - 20, YF + 14, Z0 + 70);
  a.rect(X0, YF, X1, YB); a.line(X0 + cw, YF, X0 + cw, YB, DET); for (let i = 0; i < n; i++) { a.line(X0 + i * cw + 10, YF, X0 + i * cw + 10, YF - 400, 'EQUIP-SWING'); a.arc(X0 + i * cw + 10, YF, 400, 270, 360); }
  return a;
}
function toolCab(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, bz = 110, tz = 70, hs = [60, 60, 80, 110, 140, 170, 120];
  a.box(X0, YB - 6, Z0 + bz, X1, YB, Z1 - tz); a.box(X0, YF + 10, Z0 + bz, X0 + 6, YB, Z1 - tz); a.box(X1 - 6, YF + 10, Z0 + bz, X1, YB, Z1 - tz);
  a.box(X0 - 10, YF - 6, Z1 - tz, X1 + 10, YB, Z1 - tz + 28); a.box(X0 + 4, YF, Z1 - tz + 28, X1 - 4, YB - 8, Z1);
  a.box(X0 + 4, YF + 8, Z1 - tz - 2, X1 - 4, YF + 14, Z1 - tz);
  a.box(X0, YF + 10, Z0 + 54, X1, YB, Z0 + bz); for (const [x, y] of [[X0 + 60, YF + 70], [X1 - 60, YF + 70], [X0 + 60, YB - 70], [X1 - 60, YB - 70]]) { a.caster(x, y, 100); }
  const tot = hs.reduce((s, v) => s + v, 0), avail = H - bz - tz - 10; let z = Z0 + bz + 4;
  for (let i = 0; i < hs.length; i++) {
    const h = hs[i] * avail / tot, x0 = X0 + 8, x1 = X1 - 8;
    a.box(x0, YF, z, x1, YF + 20, z + h - 3); a.box(x0 + 6, YF - 3, z + 5, x1 - 6, YF, z + h - 8);
    a.box(x0 + 40, YF - 14, z + h - 36, x1 - 40, YF - 3, z + h - 24); a.ycyl(YF - 14, YF - 3, x0 + 40, z + h - 30, 6, 8); a.ycyl(YF - 14, YF - 3, x1 - 40, z + h - 30, 6, 8);
    z += h;
  }
  a.ycyl(YF - 10, YF + 2, X1 - 40, Z0 + bz + 40, 10, 16); a.box(X1 - 8, YF + 30, Z0 + H * 0.55, X1 + 8, YF + 50, Z0 + H * 0.55 + 100);
  a.tube([[X0 + 4, YF + D * 0.3, Z1 - 140], [X0 - 14, YF + D * 0.3, Z1 - 140], [X0 - 14, YF + D * 0.7, Z1 - 140], [X0 + 4, YF + D * 0.7, Z1 - 140]], [6, 6, 6, 6], 8);
  for (const [x, y] of [[X0 + 60, YF + 70], [X1 - 60, YF + 70], [X0 + 60, YB - 70], [X1 - 60, YB - 70]]) a.circ(x, y, 25, DET);
  a.rect(X0, YF, X1, YB); a.line(X0, YF + 20, X1, YF + 20, DET);
  return a;
}

function janitor(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, bz = 150;
  a.box(X0 + 20, YF + 20, Z0 + bz, X1 - 20, YB - 20, Z0 + bz + 40); a.box(X0 + 20, YF + 20, Z0 + bz + 40, X1 - 20, YF + 30, Z0 + bz + 110); a.box(X0 + 20, YB - 30, Z0 + bz + 40, X1 - 20, YB - 20, Z0 + bz + 110);
  a.box(X0 + 20, YF + 20, Z0 + bz + 40, X0 + 30, YB - 20, Z0 + bz + 110); a.box(X1 - 30, YF + 20, Z0 + bz + 40, X1 - 20, YB - 20, Z0 + bz + 110);
  for (const [x, y] of [[X0 + 70, YF + 70], [X1 - 70, YF + 70], [X0 + 70, YB - 70], [X1 - 70, YB - 70]]) { a.caster(x, y, bz - 10); a.circ(x, y, 40, DET); }
  for (const [x, y] of [[X0 + 40, YF + 40], [X1 - 40, YF + 40], [X0 + 40, YB - 40], [X1 - 40, YB - 40]]) a.tube([[x, y, Z0 + bz], [x, y, Z0 + H * 0.78]], [9, 9], 8);
  const sx0 = X0 + W * 0.42;                                                                                        // right-hand storage
  a.box(sx0, YF + 30, Z0 + H * 0.42, X1 - 30, YB - 30, Z0 + H * 0.42 + 14);
  for (const [x0, x1] of [[sx0 + 10, sx0 + (X1 - sx0) * 0.5 - 6], [sx0 + (X1 - sx0) * 0.5 + 6, X1 - 40]]) { a.box(x0, YF + 40, Z0 + bz + 110, x1, YB - 40, Z0 + H * 0.4); a.box(x0 + 6, YF + 34, Z0 + H * 0.38, x1 - 6, YB - 34, Z0 + H * 0.42); }
  a.box(sx0, YF + 30, Z0 + H * 0.74, X1 - 30, YB - 30, Z0 + H * 0.76); a.box(sx0 + 4, YF + 30, Z0 + H * 0.76, X1 - 34, YF + 36, Z0 + H * 0.84); a.box(sx0 + 4, YB - 36, Z0 + H * 0.76, X1 - 34, YB - 30, Z0 + H * 0.84);
  for (let i = 0; i < 3; i++) { const x = sx0 + 40 + i * 70; a.cyl(x, cy + 40, Z0 + H * 0.42 + 14, Z0 + H * 0.42 + 120, 22, 14); a.cyl(x, cy + 40, Z0 + H * 0.42 + 120, Z0 + H * 0.42 + 134, 12, 10); a.box(x - 4, cy + 14, Z0 + H * 0.42 + 126, x + 4, cy + 40, Z0 + H * 0.42 + 134); }
  a.box(sx0 + 20, cy - 80, Z0 + H * 0.76, X1 - 60, cy - 20, Z0 + H * 0.9);
  const bx = X0 + 30, bw = W * 0.34;                                                                                 // bag holder and bag
  const hz = Z0 + H * 0.78, rp = [[bx, YF + 40], [bx + bw, YF + 40], [bx + bw, YB - 40], [bx, YB - 40]];
  loopC(a, rp.map(([x, y]) => [x, y, hz]), 7, 8); for (const [x, y] of rp) a.ell(x, y, hz, 8, 8, 8, 8, 5);
  loopC(a, rp.map(([x, y]) => [x, y, hz + 70]), 5, 8);
  for (const [x, y] of rp) a.tube([[x, y, hz], [x, y, hz + 70]], [5, 5], 8);
  a.tube([[bx, cy, hz + 70], [bx - 0, cy, hz + 140]], [5, 5], 8);
  a.tube([[bx + bw, YF + 40, Z0 + H * 0.5], [bx + bw, YF + 40, hz]], [5, 5], 8);
  a.ell(bx + bw / 2, cy, hz - 140, bw * 0.46, (YB - YF - 80) * 0.46, 180, 18, 8); a.box(bx + 6, YF + 46, hz - 4, bx + bw - 6, YB - 46, hz);
  a.tube([[X1 - 50, YB - 40, hz + 50], [X1 - 30, YB - 20, Z1 - 90], [X1 - 120, YB - 20, Z1 - 90], [X1 - 130, YB - 40, hz + 50]], [10, 10, 10, 10], 8);   // push handle
  a.cyl(X1 - 80, YB - 22, Z1 - 100, Z1 - 80, 14, 10);
  a.box(bx + 4, YF + 28, Z0 + H * 0.5, bx + bw - 4, YF + 36, Z0 + H * 0.5 + 100);                                       // caution sign
  a.box(bx + 12, YF + 24, Z0 + H * 0.5 + 24, bx + bw - 12, YF + 28, Z0 + H * 0.5 + 76);
  a.rect(X0 + 20, YF + 20, X1 - 20, YB - 20); a.rect(bx, YF + 40, bx + bw, YB - 40, DET); a.line(sx0, YF + 30, sx0, YB - 30, DET);
  return a;
}
function recycling(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, lid = 60;
  taper(a, [X0 + 40, YF + 90, X1 - 40, YB - 20], Z0 + 70, [X0, YF + 30, X1, YB], Z1 - lid);
  extY(a, [[X0 + 40, Z0 + 20], [X1 - 40, Z0 + 20], [X1 - 40, Z0 + 80], [X0 + 40, Z0 + 80]], YF + 90, YF + 140);
  taper(a, [X0 - 8, YF + 22, X1 + 8, YB + 0], Z1 - lid, [X0 - 8, YF + 22, X1 + 8, YB], Z1 - 6);
  a.box(X0 - 8, YF + 22, Z1 - 6, X1 + 8, YB, Z1); a.box(X0 + 20, YF + 30, Z1, X1 - 20, YB - 40, Z1 + 0.01);
  a.box(cx - W * 0.2, YF + 22, Z1 - lid * 0.7, cx + W * 0.2, YF + 38, Z1 - 12);                                         // lid grip
  a.xcyl(X0 - 20, X1 + 20, YB - 40, Z0 + 55, 55, 24); for (const s of [-1, 1]) { a.xcyl(cx + s * (W / 2 + 4), cx + s * (W / 2 + 22), YB - 40, Z0 + 55, 24, 14); a.xcyl(cx + s * (W / 2 - 8), cx + s * (W / 2 + 18), YB - 40, Z0 + 55, 58, 24); }
  a.xcyl(X0 + 10, X1 - 10, YB - 40, Z0 + 55, 10, 12);
  a.box(X0 + 50, YB - 8, Z1 - lid - 130, X1 - 50, YB + 0.01, Z1 - lid - 80);                                            // rear handle
  a.tube([[X0 + 60, YB - 2, Z1 - lid - 40], [X0 + 60, YB - 2, Z1 - lid - 80]], [8, 8], 8); a.tube([[X1 - 60, YB - 2, Z1 - lid - 40], [X1 - 60, YB - 2, Z1 - lid - 80]], [8, 8], 8);
  for (let i = 0; i < 6; i++) { const x = X0 + 60 + i * (W - 120) / 5; a.box(x - 4, YF + 26, Z0 + 160, x + 4, YF + 36, Z1 - lid - 20); }   // front ribs
  const rs = W * 0.16, rz = Z0 + H * 0.5;                                                                              // recycling mark: three arrows
  for (let i = 0; i < 3; i++) { const t = i / 3 * TAU + PI / 2; const px = cx + rs * cs(t), pz = rz + rs * sn(t), t2 = t + 2.1; a.tube([[px, YF + 26, pz], [cx + rs * cs(t2), YF + 26, rz + rs * sn(t2)]], [4, 4], 6); a.ell(px, YF + 26, pz, 6, 5, 6, 8, 5); }
  a.rect(X0, YF + 30, X1, YB); a.rect(X0 - 8, YF + 22, X1 + 8, YB, DET); a.circ(X0 - 20 + 10, YB - 40, 55, HID); a.circ(X1 + 10, YB - 40, 55, HID);
  return a;
}
function dumpster(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, lh = H * 0.1, bt = Z0 + 120;
  extX(a, [[YF + D * 0.08, bt], [YB, bt], [YB, Z1 - lh], [YF, Z1 - lh], [YF, bt + H * 0.22]], X0 + 6, X1 - 6);                   // body profile: sloped front bottom
  a.box(X0, YF, Z1 - lh - 16, X1, YB, Z1 - lh); a.box(X0, YF, bt - 20, X1, YB, bt);
  const nr = Math.round(W / 220); for (let i = 0; i <= nr; i++) { const x = X0 + 6 + i * (W - 12 - 24) / nr; a.box(x, YF - 8, bt + H * 0.24, x + 24, YF + 2, Z1 - lh - 20); a.box(x, YB, bt + 20, x + 24, YB + 0.01, Z1 - lh - 20); }
  for (let i = 0; i <= 3; i++) a.box(X0 - 4, YF + D * (0.1 + i * 0.24), bt + 30, X0 + 6, YF + D * (0.1 + i * 0.24) + 22, Z1 - lh - 20);
  for (const x of [X0, X1 - 6]) a.box(x, YF + 6, bt + 30, x + 6, YB - 6, bt + 70);
  for (const x of [X0 + W * 0.22, X1 - W * 0.22]) { a.box(x - 25, YF, Z0, x + 25, YB, Z0 + 90); }
  for (const x of [X0 + W * 0.25, X1 - W * 0.25]) { a.box(x - 40, YF + 10, bt + H * 0.15, x + 40, YB - 10, bt + H * 0.15 + 70); }    // fork pockets
  const lw = (W - 16) / 2; for (let i = 0; i < 2; i++) { const x0 = X0 + 4 + i * (lw + 8);
    extX(a, [[YF - 10, Z1 - lh], [YB, Z1 - lh], [YB, Z1], [YF, Z1 - lh * 0.4]], x0, x0 + lw); a.box(x0 + 40, YF - 22, Z1 - lh * 0.5, x0 + lw - 40, YF - 10, Z1 - lh * 0.5 + 14);
    a.box(x0 + lw * 0.3, YB - 4, Z1 - lh - 6, x0 + lw * 0.7, YB, Z1 - 6); }
  a.xcyl(X0 + 10, X1 - 10, YB - 14, Z1 - lh - 4, 7, 10); a.cyl(X0 + 40, YB - 14, bt + 6, bt + 30, 7, 8);
  a.rect(X0, YF, X1, YB); a.line(cx, YF, cx, YB, DET); a.rect(X0 + 6, YF, X1 - 6, YB, DET);
  return a;
}
function shower(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2, sx = cx - R * 0.3, bowl = cx + R * 0.52, bz = Z0 + 1070;
  a.cyl(sx, cy, Z0, Z0 + 12, R * 0.55, 28); for (let i = 0; i < 4; i++) a.cyl(sx + R * 0.4 * cs(i * PI / 2 + 0.78), cy + R * 0.4 * sn(i * PI / 2 + 0.78), Z0 + 12, Z0 + 20, 6, 8);
  a.cyl(sx, cy, Z0 + 12, Z1 - 160, R * 0.12, 18); a.cyl(sx, cy, Z0 + 12, Z0 + 40, R * 0.18, 18); ringZ(a, sx, cy, Z0 + 1100, R * 0.12, 3, 18, 6);
  a.tube([[sx, cy, Z1 - 160], [sx, cy, Z1 - 100], [sx + 8, cy, Z1 - 80], [sx + 30, cy, Z1 - 66]], [R * 0.12, R * 0.12, R * 0.12, R * 0.12], 14);
  a.ell(sx, cy, Z1 - 160, R * 0.14, R * 0.14, R * 0.14, 12, 6);
  a.cyl(sx + 30, cy, Z1 - 66, Z1 - 58, R * 0.14, 14); a.cone(sx + 30, cy, Z1 - 58, Z1 - 30, R * 0.18, R * 0.62, 28); a.cyl(sx + 30, cy, Z1 - 32, Z1 - 24, R * 0.62, 32);
  for (let i = 0; i < 14; i++) { const t = i / 14 * TAU, rr = i % 2 ? R * 0.4 : R * 0.22; a.cyl(sx + 30 + rr * cs(t), cy + rr * sn(t), Z1 - 26, Z1 - 22, 2.4, 6); }
  const pz = Z0 + 1900, pr = [[sx, cy - R * 0.12, pz], [sx - R * 0.5, cy - R * 0.55, pz - 60], [sx - R * 0.25, cy - R * 0.62, pz - 250]];                      // pull rod and triangle
  a.tube([[sx, cy - R * 0.1, Z0 + 2200], [sx, cy - R * 0.6, Z0 + 2200]], [3, 3], 6);
  a.tube([[sx, cy - R * 0.6, Z0 + 2200], [sx, cy - R * 0.62, Z0 + 1700]], [2.4, 2.4], 6);
  a.tube([[sx - R * 0.3, cy - R * 0.62, Z0 + 1700], [sx + R * 0.3, cy - R * 0.62, Z0 + 1700], [sx, cy - R * 0.62, Z0 + 1900], [sx - R * 0.3, cy - R * 0.62, Z0 + 1700]], [5, 5, 5, 5], 8);
  a.tube([[sx, cy, bz], [bowl, cy, bz]], [R * 0.08, R * 0.08], 14); a.cyl(sx, cy, bz - R * 0.1, bz + R * 0.1, R * 0.14, 18);            // supply to eyewash
  a.cyl(bowl, cy, bz - 70, bz, R * 0.1, 14); a.cone(bowl, cy, bz - 20, bz + 20, R * 0.5, R * 0.62, 32); a.cone(bowl, cy, bz + 20, bz + 40, R * 0.62, R * 0.68, 32); ringZ(a, bowl, cy, bz + 40, R * 0.68, 3, 32, 8);
  a.cyl(bowl, cy, bz - 20, bz - 12, R * 0.5, 28);
  for (const s of [-1, 1]) { a.tube([[bowl + s * R * 0.2, cy + R * 0.1, bz + 20], [bowl + s * R * 0.2, cy + R * 0.1, bz + R * 0.35]], [R * 0.05, R * 0.04], 10); a.cyl(bowl + s * R * 0.2, cy + R * 0.1, bz + R * 0.35, bz + R * 0.42, R * 0.07, 10); }
  a.box(bowl - R * 0.12, cy - R * 0.62, bz - 40, bowl + R * 0.12, cy - R * 0.2, bz - 25);                                                      // push paddle
  a.box(bowl - 4, cy - R * 0.2, bz - 40, bowl + 4, cy, bz - 20);
  a.circ(sx, cy, R * 0.55); a.circ(sx + 30, cy, R * 0.62, HID); a.circ(bowl, cy, R * 0.68);
  return a;
}
function fdc(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, zc = Z0 + H * 0.6;
  a.box(X0 + W * 0.1, YB - 8, Z0 + H * 0.15, X1 - W * 0.1, YB, Z1); a.ycyl(YB - 40, YB - 8, cx, zc, W * 0.22, 24); a.ycyl(YB - 60, YB - 40, cx, zc, W * 0.18, 24);
  a.cyl(cx, YB - 78, Z0 + H * 0.22, Z0 + H * 0.88, W * 0.17, 24); a.ell(cx, YB - 78, Z0 + H * 0.88, W * 0.17, W * 0.17, W * 0.1, 18, 6);
  a.cyl(cx, YB - 78, Z0 + H * 0.12, Z0 + H * 0.22, W * 0.12, 20);
  const zi = Z0 + H * 0.2;
  for (const s of [-1, 1]) {
    const x0 = cx + s * W * 0.08, x1 = cx + s * W * 0.27, y1 = YF + D * 0.22, z1 = Z0 + H * 0.12;
    a.tube([[x0, YB - 78, Z0 + H * 0.4], [cx + s * W * 0.14, YB - 100, Z0 + H * 0.33], [x1 - s * 4, y1 + 40, z1 + 40]], [W * 0.1, W * 0.1, W * 0.1], 16);
    a.tube([[x1 - s * 4, y1 + 40, z1 + 40], [x1, y1, z1 + 10]], [W * 0.11, W * 0.11], 20); a.cyl(x1, y1, z1 - 6, z1 + 10, W * 0.125, 24);
    a.cyl(x1, y1, z1 - 14, z1 - 6, W * 0.13, 24); a.cone(x1, y1, z1 - 28, z1 - 14, W * 0.09, W * 0.13, 20); for (let i = 0; i < 16; i++) { const t = i / 16 * TAU; a.cyl(x1 + W * 0.13 * cs(t), y1 + W * 0.13 * sn(t), z1 - 14, z1 - 6, 1.6, 4); }
    a.tube([[x1, y1 - W * 0.1, z1 - 4], [x1 + s * 8, y1 - W * 0.16, z1 - 30], [cx + s * W * 0.14, y1 - W * 0.08, z1 + 60]], [1.6, 1.6, 1.6], 5);
  }
  a.box(cx - W * 0.2, YB - 62, Z0 + H * 0.7, cx + W * 0.2, YB - 56, Z0 + H * 0.82); a.box(cx - W * 0.16, YB - 66, Z0 + H * 0.73, cx + W * 0.16, YB - 62, Z0 + H * 0.79);
  for (const [x, z] of [[X0 + W * 0.14, Z0 + H * 0.2], [X1 - W * 0.14, Z0 + H * 0.2], [X0 + W * 0.14, Z1 - 12], [X1 - W * 0.14, Z1 - 12]]) a.ycyl(YB - 12, YB - 6, x, z, 5, 8);
  a.rect(X0 + W * 0.1, YF + D * 0.1, X1 - W * 0.1, YB); a.circ(cx - W * 0.27, YF + D * 0.22, W * 0.13); a.circ(cx + W * 0.27, YF + D * 0.22, W * 0.13); a.circ(cx, YB - 78, W * 0.17, DET);
  return a;
}
function hydrant(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2;
  a.cyl(cx, cy, Z0, Z0 + 18, R * 0.9, 32); for (let i = 0; i < 6; i++) a.cyl(cx + R * 0.74 * cs(i * PI / 3), cy + R * 0.74 * sn(i * PI / 3), Z0 + 18, Z0 + 26, 5, 8);
  a.tube([[cx, cy, Z0 + 18], [cx, cy, Z0 + H * 0.22], [cx, cy, Z0 + H * 0.5], [cx, cy, Z0 + H * 0.66]], [R * 0.66, R * 0.52, R * 0.4, R * 0.4], 28);
  a.cyl(cx, cy, Z0 + H * 0.2, Z0 + H * 0.26, R * 0.62, 28); a.cyl(cx, cy, Z0 + H * 0.46, Z0 + H * 0.5, R * 0.52, 28);
  a.cyl(cx, cy, Z0 + H * 0.66, Z0 + H * 0.7, R * 0.56, 28); domeA(a, 'z', cx, cy, Z0 + H * 0.7, R * 0.5, H * 0.19, 1, 28, 8);
  a.cyl(cx, cy, Z0 + H * 0.87, Z1 - H * 0.07, R * 0.2, 12); a.cyl(cx, cy, Z1 - H * 0.07, Z1, R * 0.24, 5);
  const nz = Z0 + H * 0.55;
  for (const s of [-1, 1]) { const x0 = cx + s * R * 0.38, x1 = cx + s * R * 0.84; a.tube([[x0, cy, nz], [x1, cy, nz]], [R * 0.3, R * 0.3], 20); a.tube([[x1, cy, nz], [x1 + s * 4, cy, nz]], [R * 0.36, R * 0.36], 20); a.xcyl(x1, x1 + s * 14, cy, nz, R * 0.32, 20); a.xcyl(x1 + s * 14, x1 + s * 24, cy, nz, R * 0.34, 5); a.xcyl(x1 + s * 24, x1 + s * 28, cy, nz, R * 0.22, 12);
    ringY(a, x1, nz, cy - R * 0.1, R * 0.05, 1.4, 6, 5); }
  const y1 = cy - R * 0.9; a.ycyl(cy - R * 0.3, y1, cx, nz - R * 0.06, R * 0.42, 24); a.ycyl(y1, y1 - 10, cx, nz - R * 0.06, R * 0.46, 24); a.ycyl(y1 - 10, y1 - 16, cx, nz - R * 0.06, R * 0.3, 12);
  a.tube([[cx - R * 0.2, y1 - 12, nz + R * 0.1], [cx - R * 0.5, y1 - 8, nz + R * 0.4], [cx - R * 0.55, cy - R * 0.6, nz + R * 0.3]], [1.6, 1.6, 1.6], 5);
  a.circ(cx, cy, R * 0.9); a.circ(cx, cy, R * 0.4, DET); a.rect(cx - R * 0.84 - 28, cy - R * 0.3, cx + R * 0.84 + 28, cy + R * 0.3, DET); a.circ(cx, cy - R * 0.6, R * 0.42, DET);
  return a;
}
function standpipe(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = mn(W, D) * 0.28, pc = YB - R - 22;
  a.cyl(cx, pc, Z0, Z1, R, 24);
  for (const z of [Z0 + 80, Z0 + H * 0.5, Z1 - 80]) { a.cyl(cx, pc, z - 14, z + 14, R * 1.5, 24); for (let i = 0; i < 8; i++) a.cyl(cx + R * 1.2 * cs(i * PI / 4), pc + R * 1.2 * sn(i * PI / 4), z - 18, z + 18, 5, 6); }
  for (const z of [Z0 + H * 0.25, Z0 + H * 0.75]) { a.box(cx - R * 1.3, pc + R, z - 20, cx + R * 1.3, YB, z + 20); a.box(cx - R * 1.4, pc - R * 1.35, z - 10, cx + R * 1.4, pc - R * 1.1, z + 10); a.tube([[cx - R * 1.2, pc - R * 1.2, z], [cx - R * 1.2, pc + R, z]], [5, 5], 6); a.tube([[cx + R * 1.2, pc - R * 1.2, z], [cx + R * 1.2, pc + R, z]], [5, 5], 6); }
  const vz = Z0 + 1219 > Z1 ? Z0 + H * 0.5 : Z0 + 1219 - 0;
  a.ycyl(pc - R * 0.5, YF + 24, cx, vz, R * 0.7, 20); a.ycyl(YF + 24, YF + 12, cx, vz, R * 0.95, 20); a.ycyl(YF + 12, YF + 6, cx, vz, R * 0.8, 20);
  for (let i = 0; i < 12; i++) { const t = i / 12 * TAU; a.ycyl(YF + 6, YF + 16, cx + R * 0.85 * cs(t), vz + R * 0.85 * sn(t), 1.6, 5); }
  a.cyl(cx, pc, vz + R, vz + R * 2.4, R * 0.28, 12); a.cyl(cx, pc, vz + R * 2.4, vz + R * 2.7, R * 0.5, 16);
  ringZ(a, cx, pc, vz + R * 2.7, R * 1.1, 4, 28, 8); for (let i = 0; i < 4; i++) { const t = i * PI / 2; a.tube([[cx, pc, vz + R * 2.7], [cx + R * 1.1 * cs(t), pc + R * 1.1 * sn(t), vz + R * 2.7]], [2.5, 2.5], 6); }
  a.circ(cx, pc, R); a.circ(cx, pc, R * 1.5, DET); a.rect(cx - R * 1.3, pc + R, cx + R * 1.3, YB); a.circ(cx, YF + 20, R * 0.8, DET); a.line(cx, pc, cx, YF + 20, DET);
  return a;
}
function flagpole(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2, pr = R * 0.4;
  a.cyl(cx, cy, Z0, Z0 + 20, R, 32); a.cone(cx, cy, Z0 + 20, Z0 + 130, R * 0.62, pr * 1.2, 32);
  for (let i = 0; i < 8; i++) a.cyl(cx + R * 0.82 * cs(i * PI / 4), cy + R * 0.82 * sn(i * PI / 4), Z0 + 20, Z0 + 38, 7, 8);
  const sec = 6; let z = Z0 + 130; for (let i = 0; i < sec; i++) { const z1 = z + (H - 130 - 190) / sec, r0 = pr * (1 - 0.65 * i / sec), r1 = pr * (1 - 0.65 * (i + 1) / sec); a.cone(cx, cy, z, z1, r0, r1, 28); z = z1; }
  const rt = pr * 0.35; a.cyl(cx, cy, z, z + 40, rt * 1.15, 18);
  a.cyl(cx, cy, z, z + 12, rt * 1.5, 24); a.cyl(cx, cy, z + 12, z + 22, rt * 1.2, 24);                                   // truck
  a.ell(cx, cy, z + 58, rt * 2.4, rt * 2.4, rt * 2.4, 24, 12);
  a.cyl(cx, cy, z + 20, z + 50, rt * 1.9, 24); a.xcyl(cx - rt * 2.2, cx + rt * 2.2, cy, z + 36, rt * 1.0, 16);
  a.cyl(cx, cy, Z0 + 1220, Z0 + 1290, pr * 0.96, 24); a.cyl(cx, cy, Z0 + 1180, Z0 + 1190, pr * 1.0, 24);
  a.box(cx - pr * 0.3, cy - pr - 22, Z0 + 1200, cx + pr * 0.3, cy - pr - 4, Z0 + 1268); a.box(cx - pr * 1.0, cy - pr - 6, Z0 + 1226, cx + pr * 1.0, cy - pr - 3, Z0 + 1240);   // cleat
  a.tube([[cx - 5, cy - pr * 0.7, z + 36], [cx - 6, cy - pr - 6, z - 600], [cx - 4, cy - pr - 6, Z0 + 1340], [cx + 2, cy - pr - 14, Z0 + 1260]], [1.5, 1.5, 1.5, 1.5], 5);
  a.tube([[cx + 5, cy - pr * 0.7, z + 36], [cx + 6, cy - pr - 4, z - 600], [cx + 4, cy - pr - 4, Z0 + 1340], [cx + 8, cy - pr - 14, Z0 + 1262]], [1.5, 1.5, 1.5, 1.5], 5);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.62, DET); a.circ(cx, cy, pr, DET);
  return a;
}

function monument(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, pw = W * 0.12, bh = H * 0.1;
  a.box(X0, YF, Z0, X1, YB, Z0 + bh); a.box(X0 + 20, YF + 20, Z0 + bh, X1 - 20, YB - 20, Z0 + bh + 20);
  for (let i = 0; i < 5; i++) { const z = Z0 + bh + 20 + i * (H * 0.74 - bh) / 5; for (const x of [X0 + 40, X1 - 40 - pw]) { a.box(x, YF + 30 + (i % 2) * 4, z, x + pw, YB - 30, z + (H * 0.74 - bh) / 5 - 6); } }
  for (const x of [X0 + 40, X1 - 40 - pw]) { a.box(x - 24, YF + 16, Z1 - H * 0.2, x + pw + 24, YB - 16, Z1 - H * 0.2 + 40); extX(a, [[YF + 16, Z1 - H * 0.2 + 40], [YB - 16, Z1 - H * 0.2 + 40], [YB - 60, Z1 - 20], [YF + 60, Z1 - 20]], x - 14, x + pw + 14); a.box(x - 20, YF + 40, Z1 - 20, x + pw + 20, YB - 40, Z1); }
  const px0 = X0 + 40 + pw, px1 = X1 - 40 - pw, pz0 = Z0 + bh + 60, pz1 = Z1 - H * 0.2 - 40;
  a.box(px0, cy - 40, pz0, px1, cy + 40, pz1); a.frame(px0 - 4, pz0 - 4, px1 + 4, pz1 + 4, YF + 70, YB - 80, 40);
  a.box(px0 + 40, YF + 70, pz0 + 40, px1 - 40, YF + 90, pz1 - 40);
  a.box(px0 + 120, YF + 62, pz1 - 340, px1 - 120, YF + 70, pz1 - 240);
  for (let i = 0; i < 9; i++) a.box(px0 + 130 + i * (px1 - px0 - 260) / 9, YF + 56, pz1 - 330, px0 + 130 + i * (px1 - px0 - 260) / 9 + (px1 - px0 - 260) / 9 * 0.7, YF + 62, pz1 - 250);
  for (let i = 0; i < 3; i++) a.box(px0 + 200, YF + 62, pz1 - 520 - i * 90, px1 - 200 - i * 120, YF + 68, pz1 - 490 - i * 90);
  a.box(px0 - 10, YF + 50, pz1 + 40, px1 + 10, YB - 50, pz1 + 80);
  for (const x of [px0 + 160, cx, px1 - 160]) { a.cyl(x, YF + 40, Z0 + bh + 20, Z0 + bh + 50, 20, 14); a.ell(x, YF + 40, Z0 + bh + 54, 22, 22, 12, 14, 6); }
  for (const x of [px0 + 160, px1 - 160]) a.tube([[x, YF + 40, Z0 + bh + 50], [x, YF + 60, Z0 + bh + 130]], [3, 3], 6);
  a.rect(X0, YF, X1, YB); a.rect(X0 + 40, YF + 30, X0 + 40 + pw, YB - 30, DET); a.rect(X1 - 40 - pw, YF + 30, X1 - 40, YB - 30, DET); a.rect(px0, cy - 40, px1, cy + 40, DET); a.rect(px0, YF + 56, px1, YF + 90, DET);
  return a;
}
function pylon(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, cw = W * 0.2, cabW = W * 0.9;
  a.box(cx - W * 0.5, YF, Z0, cx + W * 0.5, YB, Z0 + 40); for (const s of [-1, 1]) for (const y of [YF + 60, YB - 60]) { a.cyl(cx + s * W * 0.4, y, Z0 + 40, Z0 + 90, 18, 10); a.cyl(cx + s * W * 0.4, y, Z0 - 0.01 + 36, Z0 + 40, 30, 12); }
  a.box(cx - W * 0.42, YF + 40, Z0 + 40, cx + W * 0.42, YB - 40, Z0 + H * 0.12); a.box(cx - W * 0.45, YF + 30, Z0 + H * 0.12, cx + W * 0.45, YB - 30, Z0 + H * 0.12 + 50);
  for (const s of [-1, 1]) a.box(cx + s * W * 0.24 - 55, cy - 50, Z0 + H * 0.12 + 50, cx + s * W * 0.24 + 55, cy + 50, Z0 + H * 0.55);
  a.box(cx - cabW / 2, cy - 130, Z0 + H * 0.55, cx + cabW / 2, cy + 130, Z0 + H * 0.58);
  const c1 = Z0 + H * 0.58, c2 = Z0 + H * 0.75, c3 = Z1 - 150;
  for (const [za, zb, lit] of [[c1, c2, 1], [c2 + 30, Z1 - 160, 1]]) {
    a.frame(cx - cabW / 2, za, cx + cabW / 2, zb, cy - 130, cy + 130, 50);
    a.box(cx - cabW / 2 + 50, cy - 105, za + 50, cx + cabW / 2 - 50, cy - 100, zb - 50); a.box(cx - cabW / 2 + 50, cy + 100, za + 50, cx + cabW / 2 - 50, cy + 105, zb - 50);
    a.box(cx - cabW / 2 + 70, cy - 112, za + 70, cx + cabW / 2 - 70, cy - 105, zb - 70);
    a.box(cx - cabW / 2 + 50, cy - 100, za + 50, cx + cabW / 2 - 50, cy + 100, zb - 50);
  }
  a.box(cx - cabW * 0.28, cy - 128, Z0 + H * 0.62, cx + cabW * 0.28, cy - 118, Z0 + H * 0.68); for (let i = 0; i < 4; i++) a.box(cx - cabW * 0.3 + i * cabW * 0.15, cy - 128, Z0 + H * 0.88, cx - cabW * 0.3 + i * cabW * 0.15 + cabW * 0.11, cy - 118, Z0 + H * 0.93);
  a.box(cx - cabW / 2 - 10, cy - 140, Z1 - 160, cx + cabW / 2 + 10, cy + 140, Z1 - 120); extX(a, [[cy - 140, Z1 - 120], [cy + 140, Z1 - 120], [cy + 100, Z1], [cy - 100, Z1]].map(([y, z]) => [y, z]), cx - cabW / 2 - 10, cx + cabW / 2 + 10);
  for (let i = 0; i < 5; i++) a.box(cx - cabW / 2 + 30 + i * (cabW - 60) / 5, cy - 135, Z0 + H * 0.58 - 4, cx - cabW / 2 + 30 + i * (cabW - 60) / 5 + 14, cy - 125, Z0 + H * 0.58);
  a.rect(X0, YF, X1, YB); a.rect(cx - cabW / 2, cy - 130, cx + cabW / 2, cy + 130, DET); for (const s of [-1, 1]) a.rect(cx + s * W * 0.24 - 55, cy - 50, cx + s * W * 0.24 + 55, cy + 50, DET);
  return a;
}
function propane(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = D / 2, rest = H - 2 * R, ft = rest * 0.4, zc = Z0 + ft + R, L = W - 2 * R * 0.7;
  const hx0 = X0 + R * 0.7, hx1 = X1 - R * 0.7;
  a.xcyl(hx0, hx1, cy, zc, R, 40);
  domeA(a, 'x', cy, zc, hx1, R, R * 0.7, 1, 40, 9); domeA(a, 'x', cy, zc, hx0, R, R * 0.7, -1, 40, 9);
  for (const x of [cx - W * 0.22, cx + W * 0.22]) { a.xcyl(x - 8, x + 8, cy, zc, R * 1.012, 40); }
  for (const x of [cx - W * 0.28, cx + W * 0.28]) { extX(a, [[cy - R * 0.55, Z0 + ft], [cy + R * 0.55, Z0 + ft], [cy + R * 0.42, zc - R * 0.5], [cy - R * 0.42, zc - R * 0.5]], x - 18, x + 18); a.box(x - 30, cy - R * 0.62, Z0, x + 30, cy + R * 0.62, Z0 + 12); a.box(x - 14, cy - R * 0.6, Z0 + 12, x + 14, cy + R * 0.6, Z0 + ft); }
  const zt = zc + R;
  a.cyl(cx, cy, zt - 10, zt + rest * 0.2, R * 0.34, 28); a.cyl(cx, cy, zt + rest * 0.2, zt + rest * 0.24, R * 0.38, 28); domeA(a, 'z', cx, cy, zt + rest * 0.24, R * 0.3, (Z1 - zt - rest * 0.24) * 0.9, 1, 28, 7);   // dome cover
  for (const dx of [-R * 0.18, R * 0.06, R * 0.2]) { a.cyl(cx + dx, cy, zt + rest * 0.02, zt + rest * 0.12, R * 0.05, 10); }
  a.cyl(cx, cy, zt, zt + rest * 0.08, R * 0.12, 16);
  a.ycyl(cy - R * 0.1, cy - R * 0.1 - R * 0.08, cx - R * 0.36, zt + rest * 0.12, R * 0.06, 10); a.ycyl(cy - R * 0.3, cy - R * 0.45, cx + R * 0.1, zt + rest * 0.06, R * 0.09, 14); a.ycyl(cy - R * 0.45, cy - R * 0.5, cx + R * 0.1, zt + rest * 0.06, R * 0.14, 16);
  a.ycyl(YF + 4, YF + 14, cx + W * 0.25, zc + R * 0.1, R * 0.1, 18);                                                      // gauge
  for (const s of [-1, 1]) { a.tube([[cx + s * W * 0.34, cy - R * 0.1, zt - 4], [cx + s * W * 0.34, cy, zt + 30], [cx + s * W * 0.34 + s * 22, cy, zt + 30]], [6, 6, 6], 8); a.ell(cx + s * W * 0.34, cy, zt + 30, 8, 8, 8, 8, 5); }
  a.tube([[X0 + W * 0.12, cy - R * 0.9, zc - R * 0.2], [X0 + W * 0.12 + 40, cy - R * 0.9, zc - R * 0.2]], [3, 3], 6);
  a.ellp(cx, cy, W / 2, R); a.rect(X0 + R * 0.7, YF, X1 - R * 0.7, YB); a.circ(cx, cy, R * 0.34, DET); for (const x of [cx - W * 0.22, cx + W * 0.22]) a.line(x, YF, x, YB, DET);
  return a;
}
function antenna(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2;
  a.cyl(cx, cy, Z0, Z0 + 10, R * 0.4, 20); for (let i = 0; i < 4; i++) a.cyl(cx + R * 0.3 * cs(i * PI / 2 + 0.78), cy + R * 0.3 * sn(i * PI / 2 + 0.78), Z0 + 10, Z0 + 18, 3, 6);
  const secs = [[Z0 + 10, Z0 + H * 0.38, R * 0.17], [Z0 + H * 0.36, Z0 + H * 0.68, R * 0.13], [Z0 + H * 0.66, Z1 - 70, R * 0.09]];
  for (const [z0, z1, r] of secs) { a.cyl(cx, cy, z0, z1, r, 20); a.cyl(cx, cy, z1 - 18, z1 + 6, r * 1.45, 20); }
  a.cyl(cx, cy, Z1 - 70, Z1 - 12, R * 0.05, 12); a.ell(cx, cy, Z1 - 8, R * 0.07, R * 0.07, 8, 10, 6);
  for (const [z, ln] of [[Z0 + H * 0.78, R * 0.9], [Z0 + H * 0.86, R * 0.75], [Z0 + H * 0.93, R * 0.6]]) { a.xcyl(cx - ln, cx + ln, cy, z, 2.2, 8); a.box(cx - 5, cy - 5, z - 7, cx + 5, cy + 5, z + 7); }
  for (const z of [Z0 + H * 0.36, Z0 + H * 0.66]) for (let i = 0; i < 3; i++) { const t = i * TAU / 3 + 0.3; a.tube([[cx + R * 0.13 * cs(t), cy + R * 0.13 * sn(t), z], [cx + R * 0.9 * cs(t), cy + R * 0.9 * sn(t), Z0 + 14]], [0.9, 0.9], 5); a.ell(cx + R * 0.9 * cs(t), cy + R * 0.9 * sn(t), Z0 + 12, 4, 4, 4, 8, 5); }
  a.circ(cx, cy, R * 0.4); a.circ(cx, cy, R * 0.9, DET); for (let i = 0; i < 3; i++) a.line(cx, cy, cx + R * 0.9 * cs(i * TAU / 3 + 0.3), cy + R * 0.9 * sn(i * TAU / 3 + 0.3), DET);
  return a;
}
function bikeRack6(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, r = 7, n = 7, rail = [YF + 30, YB - 30];
  for (const y of rail) { a.xcyl(X0 + 10, X1 - 10, y, Z0 + 12, r, 12); a.box(X0, y - 24, Z0, X0 + 40, y + 24, Z0 + 8); a.box(X1 - 40, y - 24, Z0, X1, y + 24, Z0 + 8); a.cyl(X0 + 20, y, Z0 + 8, Z0 + 16, 7, 8); a.cyl(X1 - 20, y, Z0 + 8, Z0 + 16, 7, 8); }
  const Rb = (rail[1] - rail[0]) / 2; const zl = Z1 - r - Rb;
  for (let i = 0; i < n; i++) {
    const x = X0 + 30 + i * (W - 60) / (n - 1), pts = [[x, rail[0], Z0 + 12], [x, rail[0], zl]];
    for (let k = 1; k <= 10; k++) { const t = PI * k / 10; pts.push([x, cy - Rb * cs(t), zl + Rb * sn(t) * 0.9]); }
    pts.push([x, rail[1], zl]); pts.push([x, rail[1], Z0 + 12]);
    for (let k = 0; k < pts.length - 1; k++) a.tube([pts[k], pts[k + 1]], [r, r], 8); for (let k = 1; k < pts.length - 1; k++) a.ell(...pts[k], r, r, r, 8, 5);
    a.circ(x, rail[0], r); a.circ(x, rail[1], r); a.line(x, rail[0], x, rail[1], DET);
  }
  a.line(X0 + 10, rail[0], X1 - 10, rail[0]); a.line(X0 + 10, rail[1], X1 - 10, rail[1]); a.rect(X0, rail[0] - 24, X0 + 40, rail[0] + 24); a.rect(X1 - 40, rail[0] - 24, X1, rail[0] + 24);
  return a;
}
function carport(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, ps = 120, pz = Z1 - 420, drop = 380;
  const post = [[X0 + 60, YF + 60], [X1 - 60, YF + 60], [X0 + 60, YB - 60], [X1 - 60, YB - 60], [cx, YF + 60], [cx, YB - 60]];
  for (const [x, y] of post) { a.box(x - 140, y - 140, Z0, x + 140, y + 140, Z0 + 14); a.box(x - ps / 2, y - ps / 2, Z0 + 14, x + ps / 2, y + ps / 2, y < cy ? Z1 - 60 : Z1 - 60 - drop * 0.9); for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) a.cyl(x + dx * 100, y + dy * 100, Z0 + 14, Z0 + 26, 9, 8); a.rect(x - ps / 2, y - ps / 2, x + ps / 2, y + ps / 2); a.rect(x - 140, y - 140, x + 140, y + 140, DET); }
  const zbf = Z1 - 60 - 160, zbb = Z1 - 60 - drop * 0.9 - 160;
  a.box(X0, YF + 60 - 50, zbf - 100, X1, YF + 60 + 50, zbf + 100 - 20); a.box(X0, YB - 60 - 50, zbb - 100 + 40, X1, YB - 60 + 50, zbb + 100);
  for (let i = 0; i < 10; i++) { const x = X0 + 60 + i * (W - 120) / 9; extX(a, [[YF + 40, Z1 - 200], [YB - 40, Z1 - 200 - drop * 0.9 + 40], [YB - 40, Z1 - 200 - drop * 0.9 + 140], [YF + 40, Z1 - 100]], x - 40, x + 40); }
  extX(a, [[YF - 120, Z1 - 80], [YB + 0, Z1 - 80 - drop], [YB, Z1 - 80 - drop + 30], [YF - 120, Z1 - 50]].map(([y, z]) => [mx(y, YF), z]), X0, X1);
  const nrib = 44; for (let i = 0; i < nrib; i++) { const x = X0 + 10 + i * (W - 40) / (nrib - 1); extX(a, [[YF, Z1 - 50], [YB, Z1 - 50 - drop], [YB, Z1 - 50 - drop + 20], [YF, Z1 - 30], [YF, Z1 - 30]].slice(0, 4), x, x + 28); }
  a.box(X0, YB - 24, Z1 - 80 - drop - 120, X1, YB, Z1 - 80 - drop + 40); a.xcyl(X0, X1, YF + 20, Z1 - 70, 55, 18);                                 // back flashing, gutter
  for (const x of [X0 + 30, X1 - 30]) a.cyl(x, YF + 20, Z0 + 100, Z1 - 70, 30, 12);
  for (let i = 0; i < 2; i++) { const x0 = X0 + 200 + i * (W - 400) / 2, x1 = x0 + (W - 400) / 2 - 200; a.rect(x0 + 100, YF + 1000, x1 + 100, YB - 600, HID); }
  a.line(cx, YF, cx, YB, DET); a.rect(X0, YF, X1, YB, DET);
  return a;
}
function dish(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2 * 0.98, el = 62 * PI / 180, f = R * 0.7, dep = R * R / (4 * f);
  const base = [cx, cy + R * 0.1, Z0 + H * 0.5], u = [1, 0, 0], v = [0, sn(el), cs(el)], d = [0, -cs(el), sn(el)];
  const P = (x, y, w) => [base[0] + u[0] * x + v[0] * y + d[0] * w, base[1] + u[1] * x + v[1] * y + d[1] * w, base[2] + u[2] * x + v[2] * y + d[2] * w];
  const nr = 8, np = 36, th = 5;
  for (let i = 0; i < nr; i++) for (let k = 0; k < np; k++) {
    const r0 = R * i / nr, r1 = R * (i + 1) / nr, p0 = k / np * TAU, p1 = (k + 1) / np * TAU;
    for (const [off, sgn] of [[0, 1], [th, -1]]) {
      const q = (r, p) => P(r * cs(p), r * sn(p), r * r / (4 * f) - dep + off), A = q(r0, p0), B = q(r1, p0), C = q(r1, p1), Dd = q(r0, p1);
      if (sgn > 0) a.t.push([A, B, C], [A, C, Dd]); else a.t.push([A, C, B], [A, Dd, C]);
    }
  }
  for (let k = 0; k < np; k++) { const p0 = k / np * TAU, p1 = (k + 1) / np * TAU, q = (p, off) => P(R * cs(p), R * sn(p), dep - dep + off + 0), A = P(R * cs(p0), R * sn(p0), 0), B = P(R * cs(p1), R * sn(p1), 0), C = P(R * cs(p1), R * sn(p1), th), Dd = P(R * cs(p0), R * sn(p0), th); a.t.push([A, B, C], [A, C, Dd]); }
  const foc = P(0, 0, f - dep);                                                                                       // feed arm and LNB
  a.tube([P(0, -R * 0.92, 0), P(0, -R * 0.5, f * 0.55 - dep), foc], [4, 3.4, 3.4], 8); a.cyl(...foc.slice(0, 2), foc[2] - 2, foc[2] + 4, 4, 8);
  a.tube([foc, [foc[0], foc[1] + d[1] * 24, foc[2] + d[2] * 24]], [9, 9], 12); a.ell(foc[0], foc[1] + d[1] * 14, foc[2] + d[2] * 14, 10, 10, 10, 10, 6);
  const hub = P(0, 0, -dep - 8);
  a.tube([hub, [cx, cy + R * 0.25, Z0 + 70]], [14, 20], 14); a.box(cx - 90, cy - 80, Z0, cx + 90, cy + 140, Z0 + 14); a.cyl(cx, cy + R * 0.25, Z0 + 14, Z0 + 70, 24, 16);
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) a.cyl(cx + x * 70, cy + 30 + y * 60, Z0 + 14, Z0 + 22, 6, 8);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.05 + 10, DET); a.line(cx, cy, cx, cy - R * 0.6, DET);
  return a;
}

function container(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, cc = 160, rb = 90;
  a.box(X0 + 14, YF + 12, Z0 + 150, X1 - 20, YB - 12, Z1 - 120);                                                         // inner body
  const np = 38, pw = (W - cc - 20) / np;
  for (let i = 0; i < np; i++) { const x = X0 + cc + i * pw; a.box(x + pw * 0.15, YF - 2, Z0 + 150, x + pw * 0.55, YF + 12, Z1 - 120); a.box(x + pw * 0.15, YB - 12, Z0 + 150, x + pw * 0.55, YB + 0.01, Z1 - 120); }
  for (let i = 0; i < 14; i++) { const y = YF + 100 + i * (D - 200) / 14, w = (D - 200) / 28; a.box(X0 - 2, y, Z0 + 150, X0 + 14, y + w, Z1 - 120); }
  for (const z of [Z0 + 80, Z1 - 80]) for (const y of [YF, YB - 80]) a.box(X0, y, z - 70, X1, y + 80, z + 70);                // top and bottom side rails
  for (const x of [X0, X1 - 160]) for (const y of [YF, YB - 160]) a.box(x, y, Z0, x + 160, y + 160, Z1);                      // corner posts
  for (const x of [X0, X1 - 160]) for (const y of [YF, YB - 160]) for (const z of [Z0, Z1 - 110]) { a.box(x - 4, y - 4, z, x + 164, y + 164, z + 110); a.box(x + 40, y - 6 * 0 - 4, z + 30, x + 120, y + 10, z + 80); }
  for (const z of [Z0, Z1 - 110]) { a.box(X0, YF, z, X1, YF + 160, z + 110); a.box(X0, YB - 160, z, X1, YB, z + 110); }
  a.box(X0 + 160, YF + 80, Z1 - 110, X1 - 160, YB - 80, Z1);                                                                    // roof
  for (let i = 0; i < 28; i++) { const x = X0 + 200 + i * (W - 400) / 27; a.box(x, YF + 100, Z1 - 4, x + 90, YB - 100, Z1); }
  a.box(X0 + 160, YF + 160, Z0, X1 - 160, YB - 160, Z0 + 110); for (const x of [X0 + W * 0.28, X0 + W * 0.72]) { a.box(x - 60, YF, Z0 + 20, x + 60, YB, Z0 + 90); }
  const dx = X1 - 20, dz0 = Z0 + 130, dz1 = Z1 - 130, dw = (D - 2 * 160) / 2;                                                  // doors on the +X end
  for (let i = 0; i < 2; i++) { const y0 = i ? cy + 8 : cy - dw - 8; a.box(dx - 20, y0, dz0, dx + 20 - 20 + 0, y0 + dw, dz1); a.box(X1 - 40, y0, dz0, X1 - 14, y0 + dw, dz1); for (let r = 0; r < 6; r++) a.box(X1 - 52, y0 + 20 + r * dw / 6.5, dz0 + 20, X1 - 40, y0 + 20 + r * dw / 6.5 + dw * 0.08, dz1 - 20); }
  for (const y of [cy - dw * 0.9, cy - dw * 0.15, cy + dw * 0.15, cy + dw * 0.9]) { a.cyl(X1 - 28, y, dz0 + 20, dz1 - 20, 10, 10); a.box(X1 - 40, y - 24, dz0 + 150, X1 - 8, y + 24, dz0 + 175); a.box(X1 - 40, y - 24, dz1 - 175, X1 - 8, y + 24, dz1 - 150); a.box(X1 - 30, y - 8, dz0 + H * 0.35, X1 - 4, y + 8, dz0 + H * 0.35 + 200); }
  for (let i = 0; i < 4; i++) a.cyl(X1 - 14, cy + (i - 1.5) * 0 + (i < 2 ? -dw - 20 : dw + 20) + (i % 2 ? 20 : 0), dz0 + 90 + (i % 2) * (dz1 - dz0 - 180), dz0 + 90 + (i % 2) * (dz1 - dz0 - 180) + 1, 0.01, 3);
  for (let i = 0; i < 6; i++) a.xcyl(X1 - 50, X1 - 12, cy + (i < 3 ? -dw : dw) * 0.5 * (1 + i % 3 * 0.01), dz0 + (dz1 - dz0) * (0.2 + 0.3 * (i % 3)), 7, 8);
  a.rect(X0, YF, X1, YB); a.line(X1, cy, X1 - 1, cy, DET); a.rect(X0 + 160, YF + 80, X1 - 160, YB - 80, DET); a.line(X1 - 40, cy - dw, X1 - 40, cy + dw, DET);
  return a;
}
function trailer(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, tl = W * 0.14, bx0 = X0 + tl, bz = Z0 + 420, wr = 280, ax = cx + W * 0.06;
  a.box(bx0, YF + 60, bz - 90, X1, YB - 60, bz - 40);                                                                        // frame
  a.box(bx0, YF + 90, bz - 130, X1, YF + 140, bz - 40); a.box(bx0, YB - 140, bz - 130, X1, YB - 90, bz - 40);
  for (let i = 0; i < 6; i++) a.box(bx0 + 40 + i * (X1 - bx0 - 80) / 5, YF + 90, bz - 120, bx0 + 60 + i * (X1 - bx0 - 80) / 5, YB - 90, bz - 90);
  a.box(bx0, YF + 20, bz - 40, X1, YB - 20, bz - 5);                                                                          // deck
  for (let i = 0; i < 30; i++) a.box(bx0 + 10 + i * (X1 - bx0 - 20) / 30, YF + 22, bz - 5, bx0 + 8 + (i + 1) * (X1 - bx0 - 20) / 30, YB - 22, bz);
  for (const y of [YF + 20, YB - 40]) { for (let b = 0; b < 3; b++) a.box(bx0, y, bz + b * 130, X1, y + 20, bz + b * 130 + 115); }  // side boards
  for (let p = 0; p <= 6; p++) for (const y of [YF + 12, YB - 52]) a.box(bx0 + 8 + p * (X1 - bx0 - 40) / 6, y, bz - 5, bx0 + 8 + p * (X1 - bx0 - 40) / 6 + 32, y + 40, bz + 400);
  a.box(X1 - 20, YF + 20, bz, X1, YB - 20, bz + 390); for (let b = 0; b < 3; b++) a.box(X1 - 22, YF + 24, bz + b * 130, X1 - 2, YB - 24, bz + b * 130 + 115);
  a.box(bx0, YF + 20, bz, bx0 + 20, YB - 20, bz + 390); a.box(bx0 + 20, YF + 20, bz + 360, bx0 + 60, YB - 20, bz + 400);
  a.tube([[bx0 + 40, YF + 80, bz - 100], [X0 + tl * 0.45, cy - 70, bz - 160], [X0 + 90, cy - 10, bz - 150]], [22, 22, 22], 4); a.tube([[bx0 + 40, YB - 80, bz - 100], [X0 + tl * 0.45, cy + 70, bz - 160], [X0 + 90, cy + 10, bz - 150]], [22, 22, 22], 4);
  a.tube([[X0 + 90, cy, bz - 150], [X0 + 20, cy, bz - 150]], [34, 34], 4); a.cyl(X0 + 40, cy, bz - 150 - 5, bz - 150 + 28, 32, 16); a.ell(X0 + 40, cy, bz - 190, 32, 32, 32, 14, 8); a.cyl(X0 + 40, cy, bz - 175, bz - 150, 8, 8);
  a.tube([[X0 + tl * 0.6, cy + 24, bz - 110], [X0 + tl * 0.6, cy + 24, Z0 + 120]], [18, 18], 8); a.box(X0 + tl * 0.6 - 34, cy - 12, Z0 + 100, X0 + tl * 0.6 + 34, cy + 60, Z0 + 124); a.cyl(X0 + tl * 0.6, cy + 24, bz - 125, bz - 90, 30, 8);
  a.tube([[X0 + 80, cy - 60, bz - 150], [X0 + 40, cy - 100, bz - 215], [bx0 + 40, YF + 80, bz - 120]], [3, 3, 3], 5); a.tube([[X0 + 80, cy + 60, bz - 150], [X0 + 40, cy + 100, bz - 215], [bx0 + 40, YB - 80, bz - 120]], [3, 3, 3], 5);
  a.ycyl(YF + 40, YB - 40, ax, Z0 + wr, 30, 16);
  for (const y of [YF + 10, YB - 10]) { const s = y < cy ? 1 : -1; a.ycyl(y - 90 * s * 0 - (s > 0 ? 0 : 200) * 0 + (s > 0 ? 0 : -190), y + (s > 0 ? 190 : 0), ax, Z0 + wr, wr, 32); }
  for (const [y0, y1] of [[YF, YF + 190], [YB - 190, YB]]) { a.ycyl(y0 + 8, y1 - 8, ax, Z0 + wr, wr * 0.55, 20); ringY(a, ax, Z0 + wr, y0 + 2, wr * 0.98, 4, 28, 6); ringY(a, ax, Z0 + wr, y1 - 2, wr * 0.98, 4, 28, 6); a.ycyl(y0 - 0, y0 + 14, ax, Z0 + wr, wr * 0.35, 18); for (let k = 0; k < 5; k++) { const t = k / 5 * TAU; a.ycyl(y0, y0 + 12, ax + wr * 0.2 * cs(t), Z0 + wr + wr * 0.2 * sn(t), 5, 6); } }
  for (const y of [YF + 24, YB - 24]) { a.extYfender = 0; extY(a, [[ax - wr * 1.15, bz - 60], [ax + wr * 1.15, bz - 60], [ax + wr * 1.0, Z0 + wr * 1.8], [ax + wr * 0.4, Z0 + wr * 2.2], [ax - wr * 0.4, Z0 + wr * 2.2], [ax - wr * 1.0, Z0 + wr * 1.8]].filter((p) => p[1] <= bz - 60 + 400), y - 22, y + 22); }
  a.tube([[ax - 160, YF + 100, bz - 130], [ax, YF + 100, bz - 150], [ax + 160, YF + 100, bz - 130]], [10, 10, 10], 6);
  for (const y of [YF + 40, YB - 40]) a.box(X1 - 4, y - 30, bz - 60, X1 + 0.01, y + 30, bz - 30);
  a.rect(X0, YF, X1, YB); a.rect(bx0, YF + 20, X1, YB - 20, DET); a.line(X0 + 20, cy, bx0, cy, DET); a.ycyl;
  for (const y of [YF, YB - 190]) a.rect(ax - wr, y, ax + wr, y + 190, DET);
  return a;
}
function weather(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = W / 2;
  a.cyl(cx, cy, Z0, Z0 + 12, R * 0.62, 28); for (let i = 0; i < 4; i++) a.cyl(cx + R * 0.45 * cs(i * PI / 2 + 0.78), cy + R * 0.45 * sn(i * PI / 2 + 0.78), Z0 + 12, Z0 + 20, 5, 8);
  a.cyl(cx, cy, Z0 + 12, Z1 - 60, 10, 14); a.cyl(cx, cy, Z0 + 12, Z0 + 60, 15, 14); a.cyl(cx, cy, Z0 + H * 0.45, Z0 + H * 0.5, 14, 14);
  const sz = Z0 + H * 0.22;                                                                                                    // radiation shield: stacked plates
  for (let i = 0; i < 8; i++) a.cone(cx + R * 0.35, cy, sz + i * 14, sz + i * 14 + 10, R * 0.34, R * 0.42, 24); a.cyl(cx + R * 0.35, cy, sz - 6, sz + 120, 7, 10); a.tube([[cx, cy, sz + 40], [cx + R * 0.35, cy, sz + 40]], [5, 5], 8);
  a.cone(cx + R * 0.35, cy, sz + 120, sz + 134, R * 0.46, 8, 24);
  a.tube([[cx, cy, Z0 + H * 0.5 - 20], [cx - R * 0.55, cy, Z0 + H * 0.5 - 20]], [4, 4], 8);                               // rain gauge
  a.cyl(cx - R * 0.55, cy, Z0 + H * 0.5 - 70, Z0 + H * 0.5 - 20, R * 0.2, 22); a.cone(cx - R * 0.55, cy, Z0 + H * 0.5 - 20, Z0 + H * 0.5 + 18, R * 0.2, R * 0.26, 22);
  a.box(cx - R * 0.35, cy - 5, Z0 + H * 0.5 + 30, cx + R * 0.35, cy + 5, Z0 + H * 0.5 + 34);
  a.box(cx - R * 0.55, cy - R * 0.4, Z0 + H * 0.62, cx + R * 0.1, cy - R * 0.1, Z0 + H * 0.62 + 8); a.box(cx - R * 0.5, cy - R * 0.35, Z0 + H * 0.62 + 8, cx + R * 0.05, cy - R * 0.15, Z0 + H * 0.62 + 12);   // small solar cell
  a.tube([[cx, cy, Z1 - 60], [cx, cy, Z1 - 40]], [14, 10], 12); a.cyl(cx, cy, Z1 - 40, Z1 - 36, 16, 14);                      // anemometer
  const zc = Z1 - 36; a.cyl(cx, cy, zc, zc + 10, 6, 10); a.ell(cx, cy, zc + 10, 7, 7, 5, 8, 5);
  for (let i = 0; i < 3; i++) { const t = i * TAU / 3, x1 = cx + R * 0.7 * cs(t), y1 = cy + R * 0.7 * sn(t); a.tube([[cx, cy, zc + 6], [x1, y1, zc + 6]], [2, 2], 6); a.ell(x1, y1, zc + 6, R * 0.2, R * 0.2, R * 0.16, 12, 6); a.ell(x1, y1, zc + 12, R * 0.13, R * 0.13, R * 0.12, 8, 5); }
  a.tube([[cx, cy, Z0 + H * 0.5 + 20], [cx, cy + R * 0.2, Z0 + H * 0.5 + 20]], [2, 2], 6);                                  // vane on side arm
  a.tube([[cx, cy, Z0 + H * 0.78], [cx, cy - R * 0.9, Z0 + H * 0.78]], [2.4, 2.4], 6); a.box(cx - 2, cy - R * 0.98, Z0 + H * 0.78 - 18, cx + 2, cy - R * 0.74, Z0 + H * 0.78 + 18); a.cone(cx, cy + R * 0.0, Z0 + H * 0.78 - 1, Z0 + H * 0.78 + 1, 1, 1, 4);
  a.cone(cx, cy + R * 0.7, Z0 + H * 0.78, Z0 + H * 0.78 + 0.1, 0.1, 0.1, 4); a.tube([[cx, cy + R * 0.6, Z0 + H * 0.78], [cx, cy + R * 0.9, Z0 + H * 0.78]], [6, 0.8], 8);
  a.circ(cx, cy, R * 0.62); a.circ(cx + R * 0.35, cy, R * 0.42, DET); a.circ(cx - R * 0.55, cy, R * 0.26, DET); a.circ(cx, cy, R * 0.7, HID);
  return a;
}
function ladderFixed(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, rw = 40, ry = 12, off = YB - 70 - ry;
  for (const x of [X0 + rw, X1 - rw * 2]) a.box(x, off - ry, Z0, x + rw, off + ry + 0, Z1);
  const nr = Math.floor((H - 1100) / 305);
  for (let i = 0; i <= nr; i++) { const z = Z0 + 305 * (i + 0.8); a.xcyl(X0 + rw, X1 - rw, off, z, 10, 10); }
  for (const x of [X0 + rw, X1 - rw * 2]) for (let i = 0; i < 4; i++) { const z = Z0 + 300 + i * (H - 600) / 3; a.box(x, off + ry, z - 25, x + rw, YB, z + 25); a.box(x - 6, YB - 10, z - 45, x + rw + 6, YB, z + 45); a.ycyl(YB - 14, YB - 10, x + rw / 2, z - 28, 4, 6); a.ycyl(YB - 14, YB - 10, x + rw / 2, z + 28, 4, 6); }
  a.box(X0 + 30, off - 8, Z0 - 0.01 + 0.01, X1 - 30, off + 8, Z0 + 20);
  a.box(cx - 15, off - 4, Z0 + 305 * (nr + 1) + 50, cx + 15, off + 4, Z1 - 80); a.box(cx - 40, off - 6, Z1 - 120, cx + 40, off + 6, Z1 - 100);
  for (const x of [X0 + rw, X1 - rw * 2]) { a.tube([[x + rw / 2, off, Z1 - 520], [x + rw / 2, off - 60, Z1 - 380], [x + rw / 2, off - 60, Z1 - 30]], [18, 18, 18], 4); }
  a.xcyl(X0 + rw, X1 - rw, off - 60 - 0, Z1 - 40, 10, 10);
  a.rect(X0, YF + D * 0.2, X1, YB, DET); for (const x of [X0 + rw, X1 - rw * 2]) a.rect(x, off - ry, x + rw, off + ry); a.line(X0 + rw, off, X1 - rw, off);
  return a;
}
function ladderStep(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, ay = YB - 150, rw = 30, nr = 5;
  const front = (x) => [[x, ay, Z1 - 150], [x, YF + 40, Z0 + 10]], rear = (x) => [[x, ay + 20, Z1 - 120], [x, YB - 25, Z0 + 10]];
  for (const x of [X0 + 30, X1 - 30]) {
    a.tube(front(x), [rw / 2, rw / 2], 4); a.tube(rear(x), [rw / 2 - 2, rw / 2 - 2], 4);
    a.box(x - 22, YF + 20, Z0, x + 22, YF + 70, Z0 + 14); a.box(x - 22, YB - 60, Z0, x + 22, YB - 10, Z0 + 14);
    a.ell(x, ay, Z1 - 150, 18, 18, 18, 10, 6);
  }
  for (let i = 0; i < nr; i++) { const t = (i + 0.75) / (nr + 0.6), z = Z0 + 10 + t * (Z1 - 150 - Z0 - 10), y = YF + 40 + (ay - YF - 40) * t; a.box(X0 + 28, y - 45, z - 11, X1 - 28, y + 45, z + 11); a.box(X0 + 40, y - 44, z + 11, X1 - 40, y - 40, z + 14); for (let k = 0; k < 6; k++) a.box(X0 + 50 + k * (W - 100) / 6, y - 46, z + 11, X0 + 56 + k * (W - 100) / 6, y - 40, z + 13); }
  a.box(X0 + 10, ay - 120, Z1 - 150, X1 - 10, ay + 130, Z1 - 125); a.box(X0 + 10, ay + 110, Z1 - 125, X1 - 10, ay + 130, Z1 - 100); a.box(X0 + 20, ay - 110, Z1 - 125, X0 + 30, ay + 110, Z1 - 105); a.box(X1 - 30, ay - 110, Z1 - 125, X1 - 20, ay + 110, Z1 - 105);
  a.box(X0 + 60, ay - 60, Z1 - 125, X1 - 60, ay + 80, Z1 - 115); a.cyl(cx, ay - 90, Z1 - 125, Z1 - 100, 20, 14);
  for (const x of [X0 + 25, X1 - 25]) { a.tube([[x, YF + D * 0.28, Z0 + H * 0.38], [x, YB - D * 0.18, Z0 + H * 0.4]], [5, 5], 8); a.tube([[x, YF + D * 0.28, Z0 + H * 0.38], [x, ay + 40, Z0 + H * 0.2]], [5, 5], 8); a.ell(x, ay + 40, Z0 + H * 0.2, 7, 7, 7, 8, 5); }
  a.tube([[X0 + 30, ay + 20, Z0 + H * 0.4], [X1 - 30, ay + 20, Z0 + H * 0.4]], [6, 6], 8);
  a.rect(X0, YF + 20, X1, YB - 10); for (const x of [X0 + 30, X1 - 30]) a.line(x, YF + 40, x, YB - 25); a.rect(X0 + 10, ay - 120, X1 - 10, ay + 130, DET);
  return a;
}
function sawhorse(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, bt = Z1 - 90;
  a.box(X0, cy - 22, bt, X1, cy + 22, Z1); a.box(X0, cy - 22, bt - 4, X1, cy + 22, bt);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x0 = cx + sx * W * 0.34, y0 = cy + sy * 14;
    a.tube([[x0, y0, bt], [cx + sx * (W * 0.46), cy + sy * D * 0.46, Z0 + 4]], [20, 20], 4); a.box(cx + sx * (W * 0.46) - 22, cy + sy * D * 0.46 - 22, Z0, cx + sx * (W * 0.46) + 22, cy + sy * D * 0.46 + 22, Z0 + 6);
  }
  for (const sx of [-1, 1]) { const x = cx + sx * W * 0.4; a.box(x - 18, cy - D * 0.38, Z0 + H * 0.28, x + 18, cy + D * 0.38, Z0 + H * 0.28 + 20); a.box(x - 20, cy - 20, bt - 40, x + 20, cy + 20, bt); a.box(x - 20, cy - 22, bt - 80, x + 20, cy - 18, bt - 40); a.box(x - 20, cy + 18, bt - 80, x + 20, cy + 22, bt - 40); }
  a.box(cx - W * 0.4, cy - 3, Z0 + H * 0.3, cx + W * 0.4, cy + 3, Z0 + H * 0.3 + 40);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) a.ycyl(cy - 24, cy - 20, cx + s * W * (0.1 + 0.25 * k), bt + 20, 2, 6);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const x0 = cx + sx * W * 0.34, fx = cx + sx * W * 0.46, fy = cy + sy * D * 0.46; for (let k = 1; k < 4; k++) a.ell(x0 + (fx - x0) * k / 4, cy + sy * 14 + (fy - cy - sy * 14) * k / 4, bt + (Z0 + 4 - bt) * k / 4, 22, 22, 22, 10, 6); a.ycyl(cy + sy * 22 - sy * 3, cy + sy * 22 + sy * 3, x0, bt + 40, 4, 8); a.ycyl(cy + sy * 22 - sy * 3, cy + sy * 22 + sy * 3, x0, bt + 70, 4, 8); }
  a.rect(X0, cy - 22, X1, cy + 22); for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.rect(cx + sx * W * 0.46 - 22, cy + sy * D * 0.46 - 22, cx + sx * W * 0.46 + 22, cy + sy * D * 0.46 + 22, DET);
  return a;
}
function scaffold(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, r = 24, dk = Z0 + H * 0.55;
  for (const x of [X0 + 50, X1 - 50]) {
    for (const y of [YF + 40, YB - 40]) { a.tube([[x, y, Z0 + 140], [x, y, Z1 - 20]], [r, r], 14); a.cyl(x, y, Z0 + 100, Z0 + 150, 36, 14); a.cyl(x, y, Z0 + 20, Z0 + 140, 10, 10); a.box(x - 45, y - 45, Z0, x + 45, y + 45, Z0 + 14); a.cyl(x, y, Z0 + 60, Z0 + 90, 28, 8);
      a.cyl(x, y, Z1 - 24, Z1, 16, 10); }
    for (let i = 0; i < 6; i++) a.tube([[x, YF + 40, Z0 + 220 + i * 280], [x, YB - 40, Z0 + 220 + i * 280]], [11, 11], 8);
    a.tube([[x, YF + 40, Z0 + 150], [x, YB - 40, Z1 - 120]], [8, 8], 8);
    for (const z of [Z0 + 150, Z1 - 24]) a.tube([[x, YF + 40, z], [x, YB - 40, z]], [r * 0.7, r * 0.7], 10);
  }
  for (const y of [YF + 40, YB - 40]) {
    a.tube([[X0 + 50, y, Z0 + 180], [X1 - 50, y, Z1 - 200]], [8, 8], 8); a.tube([[X0 + 50, y, Z1 - 200], [X1 - 50, y, Z0 + 180]], [8, 8], 8);
    for (const z of [Z1 - 440, Z1 - 20 - 0]) a.tube([[X0 + 50, y, z], [X1 - 50, y, z]], [11, 11], 8);
    a.box(X0 + 60, y - 12, dk, X1 - 60, y + 12, dk + 14);
  }
  a.box(X0 + 70, YF + 60, dk - 28, X1 - 70, YB - 60, dk); for (let i = 0; i < 20; i++) a.box(X0 + 76 + i * (W - 160) / 20, YF + 62, dk, X0 + 76 + (i + 0.75) * (W - 160) / 20, YB - 62, dk + 8);
  for (const x of [X0 + 50, X1 - 50]) a.box(x - 4, YF + 30, dk, x + 4, YB - 30, dk + 60 + 0);
  for (const x of [X0 + 140, X1 - 140]) { a.tube([[x, YF + 40, dk + 20], [x, YF + 40, Z1 - 260]], [6, 6], 6); a.tube([[x, YB - 40, dk + 20], [x, YB - 40, Z1 - 260]], [6, 6], 6); }
  a.rect(X0, YF, X1, YB); for (const x of [X0 + 50, X1 - 50]) for (const y of [YF + 40, YB - 40]) a.circ(x, y, 24); a.line(X0 + 50, YF + 40, X1 - 50, YF + 40, DET); a.line(X0 + 50, YB - 40, X1 - 50, YB - 40, DET);
  return a;
}

function revolving(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, R = mn(W, D) / 2 - 10, fl = 60, cn = 160, zt = Z1 - cn;
  a.cyl(cx, cy, Z0, Z0 + fl, R + 8, 48); a.cyl(cx, cy, Z1 - cn, Z1, R + 6, 48); a.cyl(cx, cy, Z1 - 30, Z1, R + 14, 48); ringZ(a, cx, cy, Z1 - cn, R, 5, 48, 8);
  a.cyl(cx, cy, Z0 + fl, zt, 40, 20);
  const arcs = [[-50, 50], [130, 230]], step = 6;
  for (const [s0, s1] of arcs) {
    for (let d = s0; d < s1; d += step) { const t0 = d * PI / 180, t1 = (d + step) * PI / 180, q = (r, t) => [cx + r * cs(t), cy + r * sn(t)];
      a.prism([q(R - 6, t0), q(R, t0), q(R, t1), q(R - 6, t1)].reverse(), Z0 + fl + 50, zt - 50); a.prism([q(R - 24, t0), q(R + 4, t0), q(R + 4, t1), q(R - 24, t1)].reverse(), zt - 50, zt); a.prism([q(R - 24, t0), q(R + 4, t0), q(R + 4, t1), q(R - 24, t1)].reverse(), Z0 + fl, Z0 + fl + 50); }
    for (const d of [s0, s1, (s0 + s1) / 2]) { const t = d * PI / 180; a.tube([[cx + (R - 8) * cs(t), cy + (R - 8) * sn(t), Z0 + fl], [cx + (R - 8) * cs(t), cy + (R - 8) * sn(t), zt]], [14, 14], 12); }
  }
  for (let i = 0; i < 4; i++) {
    const t = i * PI / 2, ux = cs(t), uy = sn(t), px = -uy, py = ux, w = R - 60, z0 = Z0 + fl + 40, z1 = zt - 40;
    const P = (r, o, z) => [cx + ux * r + px * o, cy + uy * r + py * o, z];
    for (const [r0, r1, o0, o1, za, zb] of [[40, w, -12, 12, z0, z0 + 40], [40, w, -12, 12, z1 - 40, z1], [w - 40, w, -12, 12, z0, z1], [40, 70, -12, 12, z0, z1]]) {
      const c = [[r0, o0], [r1, o0], [r1, o1], [r0, o1]].map(([r, o]) => [cx + ux * r + px * o, cy + uy * r + py * o]); a.prism(c, za, zb);
    }
    a.prism([[40, -4], [w - 40, -4], [w - 40, 4], [40, 4]].map(([r, o]) => [cx + ux * r + px * o, cy + uy * r + py * o]), z0 + 40, z1 - 40);
    a.tube([P(70, 18, Z0 + H * 0.45), P(w - 40, 18, Z0 + H * 0.45)], [6, 6], 10);                                       // push bar
    a.prism([[w, -8], [w + 12, -8], [w + 12, 8], [w, 8]].map(([r, o]) => [cx + ux * r + px * o, cy + uy * r + py * o]), Z0 + fl, zt);   // brush seal
    a.line(cx + ux * 40, cy + uy * 40, cx + ux * (R - 6), cy + uy * (R - 6), 'EQUIP');
  }
  a.circ(cx, cy, R); a.circ(cx, cy, 40); a.circ(cx, cy, R + 6, DET); a.arc(cx, cy, R, 310, 50, 'EQUIP-DETAIL'); a.arc(cx, cy, R, 130, 230, 'EQUIP-DETAIL');
  return a;
}
function hatch(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, ch = H * 0.75, t = 30;
  a.box(X0, YF, Z0, X1, YB, Z0 + 6);
  for (const [x0, y0, x1, y1] of [[X0 + 80, YF + 80, X1 - 80, YF + 80 + t], [X0 + 80, YB - 80 - t, X1 - 80, YB - 80], [X0 + 80, YF + 80, X0 + 80 + t, YB - 80], [X1 - 80 - t, YF + 80, X1 - 80, YB - 80]]) a.box(x0, y0, Z0 + 6, x1, y1, Z0 + ch);
  a.box(X0 + 70, YF + 70, Z0 + ch - 8, X1 - 70, YF + 70 + t + 10, Z0 + ch); a.box(X0 + 70, YB - 70 - t - 10, Z0 + ch, X1 - 70, YB - 70, Z0 + ch - 8 + 8); a.box(X0 + 70, YF + 70, Z0 + ch - 8, X0 + 70 + t + 10, YB - 70, Z0 + ch); a.box(X1 - 70 - t - 10, YF + 70, Z0 + ch - 8, X1 - 70, YB - 70, Z0 + ch);
  a.box(X0 + 56, YF + 56, Z0 + ch, X1 - 56, YB - 56, Z0 + ch + (H - ch) * 0.5);                                           // lid
  a.box(X0 + 70, YF + 70, Z0 + ch + (H - ch) * 0.5, X1 - 70, YB - 70, Z1);
  a.box(X0 + 50, YF + 50, Z0 + ch + (H - ch) * 0.2, X1 - 50, YF + 56, Z0 + ch + (H - ch) * 0.5); a.box(X0 + 50, YB - 56, Z0 + ch + (H - ch) * 0.2, X1 - 50, YB - 50, Z0 + ch + (H - ch) * 0.5);
  for (const s of [-1, 1]) { a.box(cx + s * W * 0.28 - 30, YB - 62, Z0 + ch, cx + s * W * 0.28 + 30, YB - 40, Z0 + ch + 40); a.ycyl(YB - 62, YB - 40, cx + s * W * 0.28, Z0 + ch + 40, 9, 12); }
  a.tube([[X1 - 76, YF + D * 0.7, Z0 + ch - 10], [X1 - 76, YF + D * 0.5, Z0 + ch + 60]], [7, 6], 8); a.tube([[X1 - 76, YF + D * 0.5, Z0 + ch + 60], [X1 - 76, YF + D * 0.6, Z0 + ch + 40]], [3, 3], 6);   // gas strut
  a.box(cx - 55, YF + 46, Z0 + ch + 10, cx + 55, YF + 56, Z0 + ch + 34); a.ycyl(YF + 40, YF + 46, cx, Z0 + ch + 22, 14, 14); a.box(cx - 8, YF + 38, Z0 + ch + 18, cx + 8, YF + 40, Z0 + ch + 26);
  for (const [x, y] of [[X0 + 20, YF + 20], [X1 - 20, YF + 20], [X0 + 20, YB - 20], [X1 - 20, YB - 20]]) a.cyl(x, y, Z0 + 6, Z0 + 12, 6, 8);
  a.rect(X0, YF, X1, YB, DET); a.rect(X0 + 80, YF + 80, X1 - 80, YB - 80); a.rect(X0 + 56, YF + 56, X1 - 56, YB - 56, HID); a.circ(cx, YF + 80, 14, DET);
  return a;
}
function skylight(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, ch = H * 0.35;
  a.box(X0, YF, Z0, X1, YB, Z0 + 5);
  for (const [x0, y0, x1, y1] of [[X0 + 60, YF + 60, X1 - 60, YF + 60 + 40], [X0 + 60, YB - 100, X1 - 60, YB - 60], [X0 + 60, YF + 60, X0 + 100, YB - 60], [X1 - 100, YF + 60, X1 - 60, YB - 60]]) a.box(x0, y0, Z0 + 5, x1, y1, Z0 + ch);
  a.box(X0 + 50, YF + 50, Z0 + ch - 6, X1 - 50, YB - 50, Z0 + ch + 6); a.frame(X0 + 50, Z0 + ch - 6, X1 - 50, Z0 + ch + 6, YF + 50, YB - 50, 1);
  const ez = Z0 + ch + 6;
  for (const [x0, y0, x1, y1] of [[X0 + 50, YF + 50, X1 - 50, YF + 70], [X0 + 50, YB - 70, X1 - 50, YB - 50], [X0 + 50, YF + 50, X0 + 70, YB - 50], [X1 - 70, YF + 50, X1 - 50, YB - 50]]) a.box(x0, y0, ez, x1, y1, ez + 16);
  const rz = Z1 - ez - 8;
  a.ell(cx, cy, ez + 8, (X1 - X0 - 120) / 2, (YB - YF - 120) / 2, rz, 36, 14);
  for (const f of [0.35, 0.7]) a.ell(cx, cy, ez + 12, (X1 - X0 - 120) / 2 * 0.999, (YB - YF - 120) / 2 * 0.999, rz * f * 0.0 + 1, 36, 3);
  a.box(cx - 3, YF + 56, ez + 8, cx + 3, YB - 56, ez + 8 + rz * 0.62); a.box(X0 + 56, cy - 3, ez + 8, X1 - 56, cy + 3, ez + 8 + rz * 0.62);
  for (const [x, y] of [[X0 + 80, YF + 90], [X1 - 80, YF + 90], [X0 + 80, YB - 90], [X1 - 80, YB - 90]]) a.cyl(x, y, Z0 + ch + 6, Z0 + ch + 12, 5, 8);
  a.rect(X0, YF, X1, YB, DET); a.rect(X0 + 50, YF + 50, X1 - 50, YB - 50); a.line(X0 + 50, YF + 50, X1 - 50, YB - 50, DET); a.line(X0 + 50, YB - 50, X1 - 50, YF + 50, DET);
  return a;
}
function inverter(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, fd = D * 0.22;
  for (let i = 0; i < 22; i++) a.box(X0 + 10 + i * (W - 20) / 22, YB - fd, Z0 + H * 0.08, X0 + 10 + i * (W - 20) / 22 + (W - 20) / 22 * 0.5, YB, Z1 - H * 0.04);
  a.box(X0, YF, Z0 + H * 0.06, X1, YB - fd, Z1 - H * 0.02); a.box(X0 + 8, YF - 0, Z0 + H * 0.06 + 8, X1 - 8, YF + 8, Z1 - H * 0.02 - 8);
  a.box(X0 - 30 + 30, YF + 10, Z1 - H * 0.02, X1, YB - fd - 10, Z1 - H * 0.02 + 0.01);
  a.box(X0 + W * 0.04, YB - fd, Z1 - 30, X1 - W * 0.04, YB, Z1); a.box(X0 + W * 0.04, YB - fd, Z0, X1 - W * 0.04, YB, Z0 + 30);
  a.box(X0 + W * 0.22, YF - 2, Z1 - H * 0.42, X1 - W * 0.22, YF + 8, Z1 - H * 0.2); a.box(X0 + W * 0.25, YF - 4, Z1 - H * 0.4, X1 - W * 0.25, YF - 1, Z1 - H * 0.22);
  for (let i = 0; i < 3; i++) a.ycyl(YF - 4, YF + 2, X0 + W * 0.3 + i * W * 0.2, Z1 - H * 0.52, 5, 10);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 6; k++) a.box(X0 + W * 0.15, YF - 1, Z1 - H * 0.64 - k * 8, X1 - W * 0.15, YF + 2, Z1 - H * 0.64 - k * 8 + 3);
  a.box(X0 + W * 0.08, YF - 20, Z0 + H * 0.06 + 10, X0 + W * 0.28, YF + 8, Z0 + H * 0.06 + H * 0.2); a.ycyl(YF - 26, YF - 20, X0 + W * 0.18, Z0 + H * 0.06 + H * 0.1, W * 0.07, 20); a.box(X0 + W * 0.18 - 3, YF - 28, Z0 + H * 0.06 + H * 0.1 - 18, X0 + W * 0.18 + 3, YF - 26, Z0 + H * 0.06 + H * 0.1 + 18);
  for (let i = 0; i < 4; i++) a.cyl(X0 + W * 0.42 + i * W * 0.13, YF + D * 0.28, Z0 - 0.01 + 0.01 + 0, Z0 + H * 0.06 + 2, W * 0.035, 12);
  for (let i = 0; i < 4; i++) a.cyl(X0 + W * 0.42 + i * W * 0.13, YF + D * 0.28, Z0, Z0 + 6, W * 0.05, 12);
  for (const z of [Z0 + H * 0.2, Z1 - H * 0.2]) for (const x of [X0 + 12, X1 - 12]) a.cyl(x, YB - 3, z - 0.01 + 0.01, z + 0.02, 0.01, 3);
  a.rect(X0, YF, X1, YB); a.rect(X0, YF, X1, YB - fd, DET); a.circ(X0 + W * 0.18, YF - 10, W * 0.07, DET);
  return a;
}
function solar(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, fw = 35, rows = 6, cols = 10;
  a.frame(X0, Z0, X1, Z1, YF, YB, 1);
  a.box(X0, YF, Z0, X1, YF + fw, Z1); a.box(X0, YB - fw, Z0, X1, YB, Z1); a.box(X0, YF + fw, Z0, X0 + fw, YB - fw, Z1); a.box(X1 - fw, YF + fw, Z0, X1, YB - fw, Z1);
  a.box(X0 + fw, YF + fw, Z0 + 12, X1 - fw, YB - fw, Z1 - 14);                                                      // glass/back sheet
  const cwid = (W - 2 * fw - 40) / cols, chei = (D - 2 * fw - 40) / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = X0 + fw + 20 + c * cwid + 2, y0 = YF + fw + 20 + r * chei + 2, x1 = x0 + cwid - 4, y1 = y0 + chei - 4;
    a.box(x0, y0, Z1 - 14, x1, y1, Z1 - 9);
    a.box(x0 + (x1 - x0) * 0.33 - 0.8, y0, Z1 - 9, x0 + (x1 - x0) * 0.33 + 0.8, y1, Z1 - 7.5); a.box(x0 + (x1 - x0) * 0.66 - 0.8, y0, Z1 - 9, x0 + (x1 - x0) * 0.66 + 0.8, y1, Z1 - 7.5);
    a.rect(x0, y0, x1, y1, DET);
  }
  
  for (const x of [X0 + W * 0.3, X1 - W * 0.3]) { a.box(x - 20, cy - 25, Z0 - 0.01 + 0.01 + 0, x + 20, cy + 25, Z0 + 12); }
  for (const x of [X0 + W * 0.26, X1 - W * 0.26]) a.box(x - 30, YF + fw, Z0, x + 30, YB - fw, Z0 + 12);
  a.rect(X0, YF, X1, YB); a.rect(X0 + fw, YF + fw, X1 - fw, YB - fw, DET);
  return a;
}
function screen(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx, cy } = a, cr = 52, fw = 28;
  a.xcyl(X0 + 40, X1 - 40, cy, Z1 - cr, cr, 32); a.box(X0 + 30, cy - cr + 4, Z1 - cr * 2 + 6, X1 - 30, cy + cr - 4, Z1 - cr * 2 + 12);
  for (const s of [-1, 1]) { a.ycyl(cy - cr - 6, cy + cr + 6, s < 0 ? X0 + 20 : X1 - 20, Z1 - cr, 14, 14); a.box(s < 0 ? X0 : X1 - 40, cy - cr, Z1 - cr * 1.5 - 20, s < 0 ? X0 + 40 : X1, cy + cr, Z1); a.xcyl(s < 0 ? X0 + 30 : X1 - 50, s < 0 ? X0 + 50 : X1 - 30, cy, Z1 - cr, cr + 4, 24); }
  a.box(X0 + 40, cy - 8, Z0 + 40, X1 - 40, cy + 8, Z1 - cr * 2);                                                        // fabric
  a.box(X0 + 38, cy - 10, Z0 + 40, X0 + 38 + fw, cy + 10, Z1 - cr * 2); a.box(X1 - 38 - fw, cy - 10, Z0 + 40, X1 - 38, cy + 10, Z1 - cr * 2);
  a.box(X0 + 38, cy - 10, Z1 - cr * 2 - 80, X1 - 38, cy + 10, Z1 - cr * 2); a.box(X0 + 38, cy - 10, Z0 + 40, X1 - 38, cy + 10, Z0 + 40 + fw);
  a.xcyl(X0 + 36, X1 - 36, cy, Z0 + 26, 18, 18); a.ell(X0 + 36, cy, Z0 + 26, 8, 18, 18, 8, 6); a.ell(X1 - 36, cy, Z0 + 26, 8, 18, 18, 8, 6);
  a.tube([[cx, cy + 4, Z0 + 26], [cx, cy + 4, Z0 + 8], [cx, cy + 4, Z0]], [3, 3, 8], 8); a.ell(cx, cy + 4, Z0 + 4, 10, 6, 5, 8, 5);
  for (const s of [-1, 1]) { a.tube([[s < 0 ? X0 + 80 : X1 - 80, cy + 10, Z0 + 40 + fw], [s < 0 ? X0 + 80 : X1 - 80, cy + 10, Z0 + 28]], [2, 2], 5); }
  a.box(X0 + 15, cy - cr - 4, Z1 - 6, X1 - 15, cy + cr + 4, Z1);
  a.rect(X0, cy - cr, X1, cy + cr); a.line(X0 + 38, cy, X1 - 38, cy, DET); a.rect(X0 + 40, cy - 8, X1 - 40, cy + 8, DET);
  return a;
}
function whiteboard(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, D, cx } = a, fw = 24, tw = D;
  a.box(X0 + 6, YB - 6, Z0 + 6, X1 - 6, YB, Z1 - 6);
  a.box(X0, YB - 14, Z0, X1, YB, Z0 + fw); a.box(X0, YB - 14, Z1 - fw, X1, YB, Z1); a.box(X0, YB - 14, Z0 + fw, X0 + fw, YB, Z1 - fw); a.box(X1 - fw, YB - 14, Z0 + fw, X1, YB, Z1 - fw);
  a.box(X0 + 4, YB - 17, Z0 + fw, X1 - 4, YB - 14, Z1 - fw); a.box(X0 + fw - 4, YB - 18, Z0 + fw - 4, X1 - fw + 4, YB - 15, Z1 - fw + 4);
  a.box(X0 + fw, YB - 16, Z0 + fw, X1 - fw, YB - 14, Z1 - fw);
  a.box(X0 + 14, YF, Z0 + 4, X1 - 14, YF + 5, Z0 + 20 + 0); a.box(X0 + 14, YF, Z0 + 4, X1 - 14, YB - 14, Z0 + 14); a.box(X0 + 14, YF, Z0 + 14, X1 - 14, YF + 4, Z0 + 26);
  for (const s of [-1, 1]) a.box(s < 0 ? X0 + 8 : X1 - 14, YF + 2, Z0 + 4, s < 0 ? X0 + 14 : X1 - 8, YB - 14, Z0 + 28);
  const mk = [[0.12, '#'], [0.17], [0.22], [0.27]]; for (let i = 0; i < 4; i++) { const x0 = X0 + W * (0.1 + i * 0.045), x1 = x0 + 120; a.xcyl(x0, x1, YF + 11, Z0 + 14 + 6, 6, 10); a.xcyl(x1 - 24, x1, YF + 11, Z0 + 20, 6.8, 10); a.xcyl(x0 - 14, x0, YF + 11, Z0 + 20, 3, 8); }
  a.box(X1 - W * 0.22, YF + 3, Z0 + 14, X1 - W * 0.22 + 110, YF + 20, Z0 + 14 + 32); a.box(X1 - W * 0.22 + 4, YF + 3, Z0 + 14 + 32, X1 - W * 0.22 + 106, YF + 18, Z0 + 14 + 40);
  for (const [x, z] of [[X0 + fw * 0.5, Z1 - fw * 0.5], [X1 - fw * 0.5, Z1 - fw * 0.5]]) a.ycyl(YB - 14 - 2, YB - 14, x, z, 4, 10);
  for (const x of [X0 + 8, X1 - 8]) a.cyl(x, YB - 8, Z1 - 4, Z1, 0.01, 3);
  for (let i = 0; i < 6; i++) a.xcyl(X0 + W * 0.3 + i * 80, X0 + W * 0.3 + i * 80 + 50, YB - 17.5, Z0 + H * 0.55 + (i % 3) * 30, 0.8, 4);
  a.rect(X0, YB - 14, X1, YB); a.rect(X0 + 14, YF, X1 - 14, YB - 14, DET); a.rect(X0 + fw, YB - 16, X1 - fw, YB - 14, DET);
  return a;
}

/* ---- the table: [name pattern, builder] ---- */
const L = (fn, ...o) => (a, name) => { fn(a, ...o); };
const log = (msg, fn) => (a, name) => { fn(a, name); a.log(msg); };
export default [
  [/\baed cabinet/i, log('Added the cabinet shell, glass door with heart sign, the AED unit, pads and handle (plan and 3D).', (a) => cabinet(a, { glass: true, aed: true }))],
  [/fire extinguisher cabinet/i, log('Added the recessed cabinet, glazed door, the extinguisher with hose, strap and sign (plan and 3D).', (a) => cabinet(a, { glass: true, ext: true }))],
  [/first aid cabinet/i, log('Added the cabinet shell, solid door with cross, shelves and supply boxes (plan and 3D).', (a) => cabinet(a, { aid: true, lock: true }))],
  [/security panel/i, log('Added the enclosure, hinged door with lock, status window, glands and the inside plate (plan and 3D).', (a) => cabinet(a, { panel: true, lock: true }))],
  [/access control reader/i, log('Added the reader housing, bezel ring, LED bar and card-wave mark (plan and 3D).', (a) => reader(a, { wave: true }))],
  [/card reader/i, log('Added the reader housing, swipe slot, bezel ring and LED (plan and 3D).', (a) => reader(a, { slot: true }))],
  [/card access keypad/i, log('Added the housing, bezel, twelve keys and card-wave mark (plan and 3D).', (a) => reader(a, { keys: true, wave: true }))],
  [/keypad/i, log('Added the housing, bezel, display and twelve keys (plan and 3D).', (a) => reader(a, { keys: true }))],
  [/panic button/i, log('Added the plate, guard ring, red mushroom button and label (plan and 3D).', panic)],
  [/motion detector/i, log('Added the housing, Fresnel lens dome with facets, LED and mount (plan and 3D).', motion)],
  [/door contact/i, log('Added the sensor and magnet housings, the gap, LED and wire (plan and 3D).', contact)],
  [/smoke detector/i, log('Added the base, vented dome cover, test button and LED (plan and 3D).', smoke)],
  [/sprinkler head/i, log('Added the escutcheon, threaded body, frame arms, bulb and deflector (plan and 3D).', sprinkler)],
  [/fire alarm bell/i, log('Added the back box, bell dome with rim, striker and mounting (plan and 3D).', bell)],
  [/horn strobe/i, log('Added the housing, strobe lens, horn slots, label and screws (plan and 3D).', hornStrobe)],
  [/clock, wall/i, log('Added the case, bezel, dial with ticks, hands and centre cap (plan and 3D).', clock)],
  [/door closer/i, log('Added the closer body, end caps, speed valves, pinion, arm and bracket (plan and 3D).', closer)],
  [/lever door handle/i, log('Added the rose, neck, lever and spindle (plan and 3D).', lever)],
  [/door stop/i, log('Added the base plate, spring, stem and rubber bumper (plan and 3D).', doorStop)],
  [/dome security camera/i, log('Added the base, dome, camera module and brackets (plan and 3D).', camDome)],
  [/ptz camera/i, log('Added the base, drum, clear dome and pan-tilt camera head (plan and 3D).', camPtz)],
  [/bullet (security )?camera/i, log('Added the wall mount, bullet body, sun shield, lens and cable (plan and 3D).', camBullet)],
  [/ev charger, wall/i, log('Added the housing, display, status bar, holster, cable and connector (plan and 3D).', evWall)],
  [/ev charging station/i, log('Added the plinth, octagonal column, screen, reader, holster, cable and light ring (plan and 3D).', evPed)],
  [/\batm\b/i, log('Added the safe, upper cabinet, screen with soft keys and hood, keypad, card and cash slots (plan and 3D).', atm)],
  [/vending machine/i, log('Added the cabinet, lit header, glass front with shelves and products, panel and dispensing bin (plan and 3D).', vending)],
  [/water cooler/i, log('Added the cabinet, top cap, two taps with buttons, drip tray and vents (plan and 3D).', cooler)],
  [/mailbox bank/i, log('Added the housing and six hinged doors with slots, locks and numbers (plan and 3D).', (a) => mailbank(a, { cols: 2, rows: 3 }))],
  [/cluster mailbox/i, log('Added the hooded housing, sixteen compartment doors and two parcel doors with locks (plan and 3D).', (a) => mailbank(a, { cols: 4, rows: 4, base: 80, hood: 90 }))],
  [/lockers, six-tier/i, log('Added the frame, three columns of six louvred doors with latches, base and sloped top (plan and 3D).', lockers)],
  [/bike locker/i, log('Added the plinth, sloped roof, two framed doors with louvres, latches and hinges (plan and 3D).', bikeLocker)],
  [/rolling tool cabinet/i, log('Added the cabinet, seven drawers with handles, top, side handle and casters (plan and 3D).', toolCab)],
  [/cleaning cart/i, log('Added the tray, frame, bag holder with bag, shelves, bottles, handle and casters (plan and 3D).', janitor)],
  [/recycling cart/i, log('Added the tapered body, hinged lid, rear handle, axle and wheels, ribs and mark (plan and 3D).', recycling)],
  [/dumpster/i, log('Added the ribbed body, fork pockets, skids, rim and hinged lids (plan and 3D).', dumpster)],
  [/emergency shower/i, log('Added the base, stand pipe, shower head, pull rod, eyewash bowl and paddle (plan and 3D).', shower)],
  [/fire department connection/i, log('Added the wall plate, manifold, two angled inlets with swivel couplings and plugs, sign (plan and 3D).', fdc)],
  [/fire hydrant/i, log('Added the base flange, barrel, bonnet, operating nut, two hose nozzles and the pumper nozzle (plan and 3D).', hydrant)],
  [/standpipe/i, log('Added the riser, flanges, wall brackets, hose valve with handwheel and cap (plan and 3D).', standpipe)],
  [/fixed ladder/i, log('Added the rails, rungs, wall standoffs and top extension (plan and 3D).', ladderFixed)],
  [/flagpole/i, log('Added the base collar, tapered pole, truck, ball finial, cleat and halyard (plan and 3D).', flagpole)],
  [/monument sign/i, log('Added the base, masonry pylons with caps, sign panel with lettering and uplights (plan and 3D).', monument)],
  [/pylon sign/i, log('Added the base, columns, two lit cabinets with frames, lettering and cap (plan and 3D).', pylon)],
  [/propane tank/i, log('Added the tank body with domed ends, saddles, welds, dome cover, valves and gauge (plan and 3D).', propane)],
  [/antenna mast/i, log('Added the base plate, three telescoping sections, guy wires, crossbars and whip (plan and 3D).', antenna)],
  [/bike rack, 6/i, log('Added the base rails with flange feet and seven arched hoops (plan and 3D).', bikeRack6)],
  [/carport/i, log('Added the posts with base plates, beams, rafters and the ribbed sloped roof with gutter (plan and 3D).', carport)],
  [/satellite dish/i, log('Added the dish, rim, feed arm with LNB, mast and mounting plate (plan and 3D).', dish)],
  [/shipping container/i, log('Added the corrugated walls and roof, corner castings, rails and the locking-bar doors (plan and 3D).', container)],
  [/utility trailer/i, log('Added the frame, deck, side boards and posts, tongue, coupler, jack, axle, wheels and fenders (plan and 3D).', trailer)],
  [/weather station/i, log('Added the mast, anemometer cups, wind vane, radiation shield, rain gauge and base (plan and 3D).', weather)],
  [/step ladder/i, log('Added the front and rear rails, steps, top platform, spreaders and feet (plan and 3D).', ladderStep)],
  [/sawhorse/i, log('Added the beam, splayed legs, braces and gussets (plan and 3D).', sawhorse)],
  [/scaffold tower/i, log('Added the two end frames, rungs, cross braces, deck, rails and base jacks (plan and 3D).', scaffold)],
  [/revolving door/i, log('Added the drum with curved glass, canopy, floor ring and four wings with push bars (plan and 3D).', revolving)],
  [/roof hatch/i, log('Added the flashing, curb, lid with hinges, gas strut and latch (plan and 3D).', hatch)],
  [/skylight/i, log('Added the flashing, curb, frame and domed glazing (plan and 3D).', skylight)],
  [/solar inverter/i, log('Added the housing, heat-sink fins, display, disconnect switch and conduits (plan and 3D).', inverter)],
  [/solar panel/i, log('Added the aluminum frame, sixty cells with busbars and the back rails (plan and 3D).', solar)],
  [/projection screen/i, log('Added the roller case with end caps, white fabric with black borders, weighted bar and brackets (plan and 3D).', screen)],
  [/whiteboard/i, log('Added the frame, writing surface, marker tray with markers and eraser (plan and 3D).', whiteboard)],
];
