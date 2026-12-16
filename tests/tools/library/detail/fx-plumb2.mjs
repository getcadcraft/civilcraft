/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fx-plumb2.mjs - real 3D bodies and plan symbols for the plumbing items that were published as plain boxes (R9 box fix, slice plumb2).
 * Original generic geometry: surfaces of revolution (lathe), tubes, boxes and hex nuts, sized from the body box. mm, z up, plan front at -Y.
 */
const TAU = Math.PI * 2, cos = Math.cos, sin = Math.sin, PI = Math.PI;
const mn = Math.min, mx = Math.max;

// ---------- helpers ----------
/** Point on a ring about an axis: ax 'z' | 'x' | 'y', centre c, radius r, angle th, offset t along the axis. */
function pt(ax, c, r, th, t) {
  const u = r * cos(th), v = r * sin(th);
  return ax === 'z' ? [c[0] + u, c[1] + v, c[2] + t] : ax === 'x' ? [c[0] + t, c[1] + u, c[2] + v] : [c[0] + v, c[1] + t, c[2] + u];
}
/** Surface of revolution. prof = [[r, t], ...] polyline (r from the axis, t along it); sx, sy stretch the two radial directions. */
function L(a, ax, c, prof, seg = 28, sx = 1, sy = 1) {
  let ar = 0;   // orient so the enclosed (r, t) region is on the inside: reverse a clockwise profile
  for (let i = 0; i < prof.length; i++) { const p = prof[i], q = prof[(i + 1) % prof.length]; ar += p[0] * q[1] - q[0] * p[1]; }
  if (ar < -1e-9) prof = prof.slice().reverse();
  const P = (r, t, k) => {
    const th = (TAU * k) / seg, u = r * cos(th) * sx, v = r * sin(th) * sy;
    return ax === 'z' ? [c[0] + u, c[1] + v, c[2] + t] : ax === 'x' ? [c[0] + t, c[1] + u, c[2] + v] : [c[0] + v, c[1] + t, c[2] + u];
  };
  const ok = (p, q, s) => { const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = s[0] - p[0], vy = s[1] - p[1], vz = s[2] - p[2]; const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx; return cx * cx + cy * cy + cz * cz > 1e-6; };
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, t0] = prof[i], [r1, t1] = prof[i + 1];
    for (let k = 0; k < seg; k++) {
      const A = P(r0, t0, k), B = P(r0, t0, k + 1), C = P(r1, t1, k + 1), D = P(r1, t1, k);
      if (ok(A, B, C)) a.t.push([A, B, C]);
      if (ok(A, C, D)) a.t.push([A, C, D]);
    }
  }
  return a;
}
/** Solid cylinders about each axis. */
const V = (a, x, y, z0, z1, r, seg = 24) => L(a, 'z', [x, y, 0], [[0, z0], [r, z0], [r, z1], [0, z1]], seg);
const HX = (a, x0, x1, y, z, r, seg = 24) => L(a, 'x', [0, y, z], [[0, x0], [r, x0], [r, x1], [0, x1]], seg);
const YC = (a, y0, y1, x, z, r, seg = 24) => L(a, 'y', [x, 0, z], [[0, y0], [r, y0], [r, y1], [0, y1]], seg);
/** Hex nut or bolt head about an axis (a lathe of 6 sides). */
const hexZ = (a, x, y, z0, z1, r) => V(a, x, y, z0, z1, r, 6);
const hexX = (a, x0, x1, y, z, r) => HX(a, x0, x1, y, z, r, 6);
const hexY = (a, y0, y1, x, z, r) => YC(a, y0, y1, x, z, r, 6);
/** A pipe/tube of two or more points built from short pieces with round joints (no twist on bends). */
function pipe(a, pts, r, seg = 12) {
  for (let k = 0; k < pts.length - 1; k++) a.tube([pts[k], pts[k + 1]], [r, r], seg);
  for (let k = 1; k < pts.length - 1; k++) a.ell(pts[k][0], pts[k][1], pts[k][2], r, r, r, 12, 6);
}
/** Flange: a disc with a ring of bolt heads on its outer face (face = +1 or -1 along the axis). */
function flange(a, ax, c, t0, t1, R, pcd, nb, br, face = 1) {
  L(a, ax, c, [[0, t0], [R, t0], [R, t1], [0, t1]], 32);
  const tb = face > 0 ? t1 : t0;
  for (let i = 0; i < nb; i++) {
    const th = (TAU * i) / nb + PI / nb, p = pt(ax, c, pcd, th, 0);
    L(a, ax, p, [[0, tb], [br, tb], [br, tb + face * br * 0.8], [0, tb + face * br * 0.8]], 6);
  }
}
/** Pressure gauge facing -Y: stem back to y0, dial with bezel at the front. */
function gauge(a, x, y, z, r, stemTo = null) {
  if (stemTo !== null) YC(a, stemTo, y, x, z, r * 0.16, 8);
  L(a, 'y', [x, 0, z], [[0, y], [r, y], [r, y - r * 0.42], [r * 0.86, y - r * 0.42], [r * 0.86, y - r * 0.3], [0, y - r * 0.3]], 28);
  L(a, 'y', [x, 0, z], [[r * 0.88, y - r * 0.4], [r * 0.99, y - r * 0.4], [r * 0.99, y - r * 0.52], [r * 0.88, y - r * 0.52]], 28);
  a.box(x - r * 0.04, y - r * 0.5, z, x + r * 0.04, y - r * 0.44, z + r * 0.75);
}
/** A swing/lever handle on a vertical stem (x, y, z), arm length l along +/-x. */
function lever(a, x, y, z, l, th = 8) {
  a.box(x - l, y - th, z, x + l, y + th, z + th * 1.2);
  a.ell(x - l, y, z + th * 0.6, th * 1.2, th * 1.2, th * 1.2, 8, 5);
  a.ell(x + l, y, z + th * 0.6, th * 1.2, th * 1.2, th * 1.2, 8, 5);
}
/** A closed profile for a vertical pressure vessel with domed ends: bottom centre to top centre. */
function tankProf(r, h, dh, n = 8, t0 = 0) {
  const p = [];
  for (let i = 0; i <= n; i++) { const g = (PI / 2) * i / n; p.push([r * sin(g), t0 + dh * (1 - cos(g))]); }
  for (let i = 0; i <= n; i++) { const g = (PI / 2) * i / n; p.push([r * cos(g), t0 + h - dh + dh * sin(g)]); }
  return p;
}
/** Vertical valve-like swelling profile (a bonnet or bell). */
const bell = (r0, r1, h, n = 6, t0 = 0) => { const p = [[0, t0], [r0, t0]]; for (let i = 1; i <= n; i++) { const g = (PI / 2) * i / n; p.push([r0 + (r1 - r0) * (1 - cos(g)) * 0 + (r0 - (r0 - r1) * sin(g)) - r0, t0 + h * (1 - cos(g))]); } p.push([0, t0 + h]); return p; };

/** A faucet on a deck/ledge at (x, y, z) facing -Y: base, body, arched spout, lever or cross handles. */
function faucet(a, x, y, z, o = {}) {
  const s = o.s ?? 1, reach = (o.reach ?? 120) * s, hz = (o.hz ?? 70) * s;
  V(a, x, y, z, z + 10 * s, 26 * s, 20);
  V(a, x, y, z + 10 * s, z + hz, 15 * s, 16);
  const pts = [[x, y, z + hz]];
  for (let k = 1; k <= 8; k++) { const t = (PI * k) / 8; pts.push([x, y - reach / 2 + (reach / 2) * cos(t), z + hz + 30 * s * sin(t)]); }
  pts.push([x, y - reach, z + hz - 14 * s]);
  pipe(a, pts, 10 * s, 10);
  V(a, x, y - reach, z + hz - 34 * s, z + hz - 12 * s, 13 * s, 14);
  if (o.handles !== false) { const hx = o.hx ?? 60 * s; for (const sx of [-1, 1]) { V(a, x + sx * hx, y, z, z + 8 * s, 18 * s, 14); V(a, x + sx * hx, y, z + 8 * s, z + 48 * s, 8 * s, 10); a.box(x + sx * hx - 6 * s, y - 28 * s, z + 40 * s, x + sx * hx + 6 * s, y + 10 * s, z + 50 * s); a.ell(x + sx * hx, y - 28 * s, z + 45 * s, 8 * s, 8 * s, 6 * s, 8, 5); } }
}
/** A ball-valve style stop: body with hex ends and a lever, along x. */
function ballValve(a, x0, x1, y, z, r, open = true) {
  const m = (x0 + x1) / 2;
  a.ell(m, y, z, (x1 - x0) * 0.32, r * 1.05, r * 1.05, 14, 8);
  HX(a, x0, x1, y, z, r * 0.78, 14);
  hexX(a, x0, x0 + (x1 - x0) * 0.2, y, z, r * 1.05); hexX(a, x1 - (x1 - x0) * 0.2, x1, y, z, r * 1.05);
  V(a, m, y, z + r, z + r * 1.7, r * 0.3, 8);
  const ll = mn(r * 1.4, (x1 - x0) * 0.46);
  a.box(m - ll, y - r * 0.22, z + r * 1.7, open ? m + ll : m + r * 0.2, y + r * 0.22, z + r * 1.95);
  if (!open) a.box(m - r * 0.2, y - r * 0.22, z + r * 1.7, m + r * 0.2, y + r * 0.22 + 0, z + r * 1.95);
}

// ---------- fixtures ----------
function vessel(a) {
  const R = a.W / 2 - 4, h = a.H, cx = a.cx, cy = a.cy, z = a.Z0;
  const bp = [[0, 0], [R * 0.36, 0]];
  for (let i = 1; i <= 12; i++) { const g = (PI / 2) * i / 12; bp.push([R * 0.36 + (R - R * 0.36) * sin(g), h * 0.06 + (h * 0.9 - h * 0.06) * (1 - cos(g)) * (1 - 0.0)]); }
  bp.push([R, h * 0.97], [R - 8, h], [R - 22, h]);
  for (let i = 12; i >= 0; i--) { const g = (PI / 2) * i / 12; bp.push([(R - 22) * 0.3 + ((R - 22) * 0.7) * sin(g), h * 0.2 + (h * 0.78 - h * 0.2) * (1 - cos(g))]); }
  bp.push([0, h * 0.2]);
  L(a, 'z', [cx, cy, z], bp, 48);
  V(a, cx, cy, z + h * 0.2, z + h * 0.2 + 3, 26, 20); V(a, cx, cy, z + h * 0.2 + 3, z + h * 0.2 + 6, 20, 16);
  for (let i = 0; i < 4; i++) { const g = (PI * i) / 4; a.box(cx - 22 * cos(g) - 2, cy - 22 * sin(g) - 2, z + h * 0.2 + 6, cx + 22 * cos(g) + 2, cy + 22 * sin(g) + 2, z + h * 0.2 + 9); }
  a.box(cx - 8, cy + R - 20, z + h * 0.82, cx + 8, cy + R - 4, z + h * 0.96);   // overflow slot
  for (let i = 0; i < 12; i++) { const g = (TAU * i) / 12; a.ell(cx + (R - 4) * cos(g), cy + (R - 4) * sin(g), z + h * 0.96, 7, 7, 5, 8, 4); }
  a.circ(cx, cy, R); a.circ(cx, cy, R - 20, 'EQUIP-DETAIL'); a.circ(cx, cy, 26, 'EQUIP-DETAIL'); a.line(cx - 26, cy, cx + 26, cy, 'EQUIP-DETAIL'); a.line(cx, cy - 26, cx, cy + 26, 'EQUIP-DETAIL');
  a.log('Added a vessel bowl with rim bead, drain grid and overflow slot (plan and 3D).');
}

function lavatory(a) {
  const { cx, W, D } = a, Z1 = a.Z1 - 110, h = 190, bz = Z1 - h, ry = D / 2, rx = W / 2, cyb = -ry;
  const R = 100, sx = rx / R, sy = ry / R, zf = a.Z0;
  L(a, 'z', [cx, cyb, bz], [[0, 0], [R * 0.34, 0], [R * 0.62, h * 0.16], [R * 0.88, h * 0.5], [R * 0.98, h * 0.82], [R, h * 0.95], [R - 4, h], [R * 0.93, h], [R * 0.9, h * 0.82], [R * 0.82, h * 0.55], [R * 0.52, h * 0.22], [R * 0.3, h * 0.13], [0, h * 0.13]], 44, sx, sy);
  a.box(cx - W * 0.4, -105, Z1 - 80, cx + W * 0.4, 0, Z1); a.box(cx - W * 0.43, -108, Z1 - 12, cx + W * 0.43, -4, Z1);
  faucet(a, cx, -52, Z1, { reach: 130, hx: 62 });
  V(a, cx, cyb, bz + h * 0.13, bz + h * 0.13 + 4, 28, 20); V(a, cx, cyb, bz - 70, bz + 2, 18, 14);
  const zt = bz - 120;   // P-trap
  pipe(a, [[cx, cyb, bz - 70], [cx, cyb, zt], [cx, cyb + 70, zt], [cx, cyb + 70, zt + 60], [cx, -30, zt + 60]], 16, 12);
  V(a, cx, cyb, bz - 28, bz - 12, 25, 6); YC(a, -26, -6, cx, zt + 60, 28, 20);   // slip nut, wall escutcheon
  for (const sxn of [-1, 1]) {   // supplies and angle stops
    const x = cx + sxn * 62, zs = bz - 50;
    V(a, x, -52, zs, Z1 - 8, 7, 8); pipe(a, [[x, -52, zs], [x, -52, zs - 20], [x, -14, zs - 20]], 7, 8); pipe(a, [[x, -14, zs - 20], [x, -14, zf + 260]], 7, 8);
    a.ell(x, -52, zs - 20, 14, 14, 14, 10, 6); hexY(a, -28, -14, x, zs - 20, 15); V(a, x, -50, zs - 28, zs - 12, 12, 8); YC(a, -48, -34, x, zs - 20, 9, 8);
    a.box(x - 16, -52, zs - 36, x + 16, -44, zs - 26); YC(a, -12, -4, x, zs - 20, 22, 14);
  }
  for (const sxn of [-1, 1]) a.box(cx + sxn * W * 0.32 - 14, -D * 0.74, bz - 32, cx + sxn * W * 0.32 + 14, 0, bz - 8);   // carrier arms
  a.box(cx - W * 0.4, -14, bz - 36, cx + W * 0.4, 0, bz - 4);
  // floor-mounted carrier: two uprights, foot plates, cross beam and a drain stub to the floor
  for (const sg of [-1, 1]) { const x = cx + sg * W * 0.3; a.box(x - 22, -50, zf + 10, x + 22, -6, bz - 4); a.box(x - 40, -190, zf, x + 40, 0, zf + 10); a.box(x - 22, -190 + 36, zf + 10, x + 22, -190 + 50, zf + 150); a.box(x - 22, -6 - 0, zf + 10, x + 22, 0, zf + 160); for (const dy of [-30, -150]) V(a, x, dy, zf + 10, zf + 18, 9, 6); }
  for (const z of [zf + (bz - zf) * 0.45]) a.box(cx - W * 0.3, -50, z, cx + W * 0.3, -6, z + 30);
  pipe(a, [[cx, -30, zt + 60], [cx, -30, zf + 120], [cx, -30, zf + 40]], 22, 12); a.box(cx - 60, -70, zf, cx + 60, 0, zf + 6);
  a.ellp(cx, cyb, rx, ry); a.ellp(cx, cyb, rx - 22, ry - 22, 'EQUIP-DETAIL'); a.circ(cx, cyb, 28, 'EQUIP-DETAIL'); a.rect(cx - W * 0.4, -105, cx + W * 0.4, 0, 'EQUIP-DETAIL'); a.circ(cx, -52, 26, 'EQUIP-DETAIL'); for (const sxn of [-1, 1]) a.circ(cx + sxn * 62, -52, 18, 'EQUIP-DETAIL');
  a.log('Added a wall-hung basin with back ledge, faucet, P-trap, angle stops and carrier arms (plan and 3D).');
}

function urinal(a, name) {
  const { cx, W, D, H, Z0, Z1 } = a, fv = /flush valve/i.test(name);
  const zc = Z0 + H * (fv ? 0.46 : 0.52), Rz = H * (fv ? 0.4 : 0.44), Rx = W / 2;
  const R = 100, sz = Rz / R, sxx = Rx / R;
  const d = D;
  // shell about a horizontal (Y) axis, back at the wall, rim at the front
  L(a, 'y', [cx, 0, zc], [[R * 0.78, -4], [R * 0.9, -d * 0.3], [R * 0.99, -d * 0.62], [R, -d * 0.86], [R, -d * 0.96], [R * 0.95, -d], [R * 0.86, -d * 0.97], [R * 0.9, -d * 0.84], [R * 0.78, -d * 0.62], [R * 0.52, -d * 0.45], [R * 0.2, -d * 0.4], [0, -d * 0.39]], 40, sz, sxx);
    L(a, 'y', [cx, 0, zc], [[0, -4], [R * 0.82, -4], [R * 0.82, 0], [0, 0]], 32, sz, sxx);
  const zt = zc - Rz * 0.82;   // outlet and strainer
  a.ell(cx, -d * 0.52, zt + 6, 56, 44, 12, 14, 6);
  for (let i = -2; i <= 2; i++) a.box(cx + i * 20 - 3, -d * 0.52 - 36, zt + 8, cx + i * 20 + 3, -d * 0.52 + 36, zt + 16);
  pipe(a, [[cx, -d * 0.45, zt - 6], [cx, -d * 0.3, zt - 30], [cx, -34, zt - 30]], 20, 12); YC(a, -34, -4, cx, zt - 30, 34, 16);
  const zs = zc + Rz * 0.92;   // inlet spud
  pipe(a, [[cx, -d * 0.4, zs - 24], [cx, -d * 0.4, zs], [cx, -50, zs]], 14, 12); YC(a, -d * 0.45, -d * 0.4, cx, zs - 24, 22, 14); a.ell(cx, -d * 0.4, zs, 18, 18, 18, 10, 6);
  hexY(a, -50, -34, cx, zs, 20); YC(a, -34, -4, cx, zs, 30, 18);
  for (const sg of [-1, 1]) { YC(a, -60, 0, cx + sg * Rx * 0.62, zc + Rz * 0.5, 7, 8); hexY(a, -66, -58, cx + sg * Rx * 0.62, zc + Rz * 0.5, 12); }
  YC(a, -d - 2, -d * 0.97, cx, zc - Rz * 0.4, 1, 3);
  if (fv) {   // piston flush valve with handle and vacuum breaker
    const xv = cx;
    V(a, xv, -56, zs + 4, Z1 - 70, 20, 16); a.ell(xv, -56, zs + 4, 24, 24, 20, 14, 6);
    pipe(a, [[xv, -50, zs], [xv, -56, zs + 4]], 14, 10);
    L(a, 'z', [xv, -56, 0], [[0, Z1 - 70], [26, Z1 - 70], [30, Z1 - 55], [26, Z1 - 30], [20, Z1 - 12], [0, Z1 - 8]], 20);   // vacuum breaker
    hexZ(a, xv, -56, Z1 - 74, Z1 - 60, 28);
    HX(a, xv, xv + 40, -56, zs + 4 + 60, 11, 10); a.box(xv + 40, -64, zs + 4 + 54, xv + 78, -48, zs + 4 + 66); a.ell(xv + 80, -56, zs + 4 + 60, 11, 11, 11, 8, 5);
  }
  a.ellp(cx, -d / 2, Rx, d / 2); a.ellp(cx, -d * 0.45, Rx * 0.7, d * 0.38, 'EQUIP-DETAIL'); a.rect(cx - Rx * 0.8, -6, cx + Rx * 0.8, 0, 'EQUIP-DETAIL'); a.circ(cx, -50, 20, 'EQUIP-DETAIL');
  a.log('Added a wall-hung urinal shell with strainer, spud, trap arm and hanger bolts' + (fv ? ' plus a flush valve with handle and vacuum breaker' : '') + ' (plan and 3D).');
}

function utilitySink(a) {
  const { cx, W, D, H, Z0, Z1, X0, X1 } = a;
  const bt = Z0 + H * 0.6, t = 20, wl = 30;   // tub top
  a.box(X0, -D, Z0, X0 + wl, 0, bt); a.box(X1 - wl, -D, Z0, X1, 0, bt); a.box(X0 + wl, -D, Z0, X1 - wl, -D + wl, bt); a.box(X0 + wl, -wl - 80, Z0, X1 - wl, 0, bt);
  a.box(X0 + wl, -D + wl, Z0, X1 - wl, -wl - 80, Z0 + t + 40);
  for (const sg of [-1, 1]) a.box(cx + sg * (W * 0.5 - wl - 24), -D + wl, Z0 + t + 40, cx + sg * (W * 0.5 - wl - 24) + sg * 24, -wl - 80, bt - 80);
  a.box(X0 - 8, -D - 8, bt - 20, X1 + 8, -D + wl, bt); a.box(X0 - 8, -D - 8, bt - 20, X0 + wl, 0, bt); a.box(X1 - wl, -D - 8, bt - 20, X1 + 8, 0, bt);
  a.box(X0 + wl, -wl - 80, bt - 20, X1 - wl, 0, bt);
  // back panel with faucet
  for (const sg of [-1, 1]) { const x = cx + sg * (W * 0.5 - 60); a.box(x - 12, -D + 20, Z0 - 0, x + 12, -D + 60, Z0 + 24); pipe(a, [[x, -D + 40, Z0 + 20], [x, -60, Z0 + H * 0.28]], 12, 8); a.box(x - 14, -70, Z0, x + 14, 0, Z0 + H * 0.28); }   // wall hanger brackets
  a.box(X0, -34, bt, X1, 0, bt + 130);
  const xf = cx, yf = -60, zf = bt + 130;
  V(a, xf, yf + 24, bt + 130, bt + 150, 24, 20);
  faucet(a, xf, -40, bt + 130, { reach: 170, hz: 60, hx: 100, s: 1.2 });
  a.box(xf - 14, -D + 4, bt + 130, xf + 14, -D + 14, bt + 130);   // (stay inside)
  for (const sg of [-1, 1]) { V(a, xf + sg * 128, -34, bt + 130 - 4, bt + 130, 22, 14); a.box(xf + sg * 128 - 5, -34, bt, xf + sg * 128 + 5, -4, bt + 120); }
  V(a, cx, -D + wl + 120, Z0 + t + 40, Z0 + t + 44, 44, 20);   // drain
  for (let i = 0; i < 4; i++) { const g = (PI * i) / 4; a.box(cx - 40 * cos(g) - 2, -D + wl + 120 - 40 * sin(g) - 2, Z0 + t + 44, cx + 40 * cos(g) + 2, -D + wl + 120 + 40 * sin(g) + 2, Z0 + t + 48); }
  pipe(a, [[cx, -D + wl + 120, Z0 + t + 40], [cx, -D + wl + 120, Z0 - 0 + 8], [cx, -D + wl + 120, Z0 + 8]], 20, 12);
  a.ellp(cx, -D / 2 + 10, W / 2 - 40, D / 2 - 60, 'EQUIP-DETAIL');
  a.rect(X0, -D, X1, 0); a.rect(X0 + wl, -D + wl, X1 - wl, -wl - 80, 'EQUIP-DETAIL'); a.rect(X0, -34, X1, 0, 'EQUIP-DETAIL'); a.circ(cx, -D + wl + 120, 44, 'EQUIP-DETAIL'); a.circ(cx, -40, 18, 'EQUIP-DETAIL');
  a.log('Added a wall-hung utility tub with rim, sloped basin, back splash and swing spout faucet (plan and 3D).');
}

/** A rounded rectangle outline (counter-clockwise), n points per corner. */
function rrect(x0, y0, x1, y1, rad, n = 6) {
  const p = [];
  for (const [cx, cy, a0] of [[x1 - rad, y1 - rad, 0], [x0 + rad, y1 - rad, 90], [x0 + rad, y0 + rad, 180], [x1 - rad, y0 + rad, 270]]) for (let i = 0; i <= n; i++) { const g = ((a0 + (90 * i) / n) * PI) / 180; p.push([cx + rad * cos(g), cy + rad * sin(g)]); }
  return p;
}
/** The band between two outlines with the same number of points, between z0 and z1. */
function band(a, outer, inner, z0, z1) {
  const n = outer.length;
  for (let i = 0; i < n; i++) { const k = (i + 1) % n; a.prism([outer[i], outer[k], inner[k], inner[i]], z0, z1); }
}

function whirlpool(a) {
  const { X0, X1, W, D, H, Z0, Z1, cx } = a;
  const zr = Z1 - 120, zf = Z0 + 120, sk = Z0 + 36;
  const outer = rrect(X0, -D, X1, 0, 90, 6);
  // apron skirt with raised panels, feet and a toe kick
  a.prism(outer, sk, zr - 10);
  a.box(X0 + 70, -D - 8, sk + 60, cx - 20, -D, zr - 60); a.box(cx + 20, -D - 8, sk + 60, X1 - 70, -D, zr - 60);
  a.frame(X0 + 100, sk + 90, cx - 50, zr - 90, -D - 10, -D - 8, 18); a.frame(cx + 50, sk + 90, X1 - 100, zr - 90, -D - 10, -D - 8, 18);
  for (const x of [X0 + 120, X1 - 120]) for (const y of [-D + 120, -120]) { V(a, x, y, Z0, sk, 34, 12); V(a, x, y, Z0, Z0 + 6, 46, 12); }
  a.box(X0 + 60, -D + 8, Z0 + 6, X1 - 60, -D + 40, sk);
  // rim and deck: a flat band around the opening, wider at the back for the faucet
  const opening = rrect(X0 + 70, -D + 70, X1 - 70, -190, 170, 6);
  band(a, outer, opening, zr - 10, zr);
  a.prism(outer, zr - 14, zr - 10);
  // sloped interior built as stepped bands down to the floor
  let prev = opening; const steps = 6;
  for (let k = 1; k <= steps; k++) {
    const t = k / steps, ins = 22 * k + 6 * k * k * 0.3, z1 = zr - 10 - ((zr - 10 - zf) * (k - 1)) / steps, z0 = zr - 10 - ((zr - 10 - zf) * k) / steps;
    const cur = rrect(X0 + 70 + ins, -D + 70 + ins, X1 - 70 - ins, -190 - ins, mx(60, 170 - ins * 0.6), 6);
    band(a, prev, cur, z0, z1);
    prev = cur;
  }
  a.prism(prev, zf - 10, zf);
  // pillow-shaped back rest at the left end, drain and overflow, jets in the walls
  a.ell(X0 + 170, -D / 2 + 20, zf + 160, 60, 220, 120, 16, 10);
  V(a, X1 - 260, -D / 2 + 60, zf, zf + 6, 34, 24); V(a, X1 - 260, -D / 2 + 60, zf + 6, zf + 10, 24, 20);
  const ins = (z) => 70 + (22 * 6 + 6 * 36 * 0.3) * ((zr - 10 - z) / (zr - 10 - zf));
  const jz = zf + 190;
  for (let q = 0; q < 6; q++) { const x = X0 + W * (0.3 + 0.1 * q), zz = jz + (q % 2) * 40; for (const [ys, sg] of [[-D + ins(zz) + 2, 1], [-190 - ins(zz) - 2 + 130, -1]]) { if (sg < 0) continue; L(a, 'y', [x, 0, zz], [[0, ys], [28, ys], [28, ys + 6], [14, ys + 12], [0, ys + 12]], 16); a.circ(x, -D + 70, 10, 'EQUIP-DETAIL'); } }
  for (let q = 0; q < 6; q++) { const x = X0 + W * (0.3 + 0.1 * q), zz = jz + (q % 2) * 40, ys = -190 - ins(zz) - 2 + 120; L(a, 'y', [x, 0, zz], [[0, ys], [28, ys], [28, ys - 6], [14, ys - 12], [0, ys - 12]], 16); }
  for (const dy of [-0.2, 0.2]) { const xx = X1 - 70 - 20 - ins(jz) + 70; L(a, 'x', [0, -D / 2 + dy * D, jz + 20], [[0, xx], [26, xx], [26, xx - 6], [12, xx - 12], [0, xx - 12]], 16); }
  YC(a, -190 + 0, -170, X1 - 380, zr - 90, 0.01, 3);
  // deck fittings on the back: a swing spout, two handles, an air control ring and push button
  const zd = zr;
  const yb = -95;
  V(a, cx, yb, zd, zd + 10, 28, 20); V(a, cx, yb, zd + 10, zd + 80, 16, 16);
  const sp = [[cx, yb, zd + 80]]; for (let q = 1; q <= 10; q++) { const t = (PI * q) / 10; sp.push([cx, yb - 80 + 80 * cos(t) + 0, zd + 80 + 34 * sin(t)]); } sp.push([cx, yb - 160, zd + 66]);
  pipe(a, sp, 11, 10); V(a, cx, yb - 160, zd + 40, zd + 64, 14, 14);
  for (const sg of [-1, 1]) { const hx = cx + sg * 160; V(a, hx, yb, zd, zd + 6, 24, 16); V(a, hx, yb, zd + 6, zd + 46, 12, 12); a.box(hx - 40, yb - 6, zd + 44, hx + 40, yb + 6, zd + 52); a.ell(hx - 40, yb, zd + 48, 9, 9, 8, 8, 5); a.ell(hx + 40, yb, zd + 48, 9, 9, 8, 8, 5); a.circ(hx, yb, 24, 'EQUIP-DETAIL'); }
  V(a, X1 - 190, yb + 10, zd, zd + 14, 32, 20); V(a, X1 - 190, yb + 10, zd + 14, zd + 22, 22, 18);
  // the pump housing beneath the deck at one end (seen as a motor access panel on the apron)
  a.box(X1 - 330, -D - 14, sk + 70, X1 - 140, -D - 8, sk + 200);
  for (const [x, z] of [[X1 - 320, sk + 80], [X1 - 150, sk + 80], [X1 - 320, sk + 190], [X1 - 150, sk + 190]]) hexY(a, -D - 20, -D - 14, x, z, 6);
  a.poly(outer.map((q) => q), 'EQUIP'); a.poly(opening, 'EQUIP-DETAIL'); a.poly(prev, 'EQUIP-DETAIL');
  a.circ(X1 - 260, -D / 2 + 60, 34, 'EQUIP-DETAIL'); a.ellp(X0 + 170, -D / 2 + 20, 60, 220, 'EQUIP-DETAIL');
  for (let q = 0; q < 6; q++) a.circ(X0 + W * (0.3 + 0.1 * q), -D + 76 + 10, 12, 'EQUIP-DETAIL');
  a.circ(cx, yb, 28, 'EQUIP-DETAIL'); for (const sg of [-1, 1]) a.circ(cx + sg * 160, yb, 24, 'EQUIP-DETAIL'); a.circ(X1 - 190, yb + 10, 32, 'EQUIP-DETAIL');
  a.log('Added a whirlpool tub: rounded apron with panels and feet, deck, stepped sloped bowl, rest pillow, jets, drain and deck faucet (plan and 3D).');
}

function widespread(a) {
  const { cx, cy, Z0, W, H, D } = a, y = cy + D * 0.12;
  const k = H / 203, sp = W * 0.4;
  V(a, cx, y, Z0, Z0 + 5 * k, 30 * k, 28); V(a, cx, y, Z0 + 5 * k, Z0 + 20 * k, 20 * k, 24);
  L(a, 'z', [cx, y, 0], [[0, Z0 + 20 * k], [17 * k, Z0 + 20 * k], [13 * k, Z0 + 70 * k], [11 * k, Z0 + 120 * k], [0, Z0 + 120 * k]], 20);
  const z = Z0 + 120 * k, reach = D * 0.62, pts = [[cx, y, z]];
  for (let q = 1; q <= 12; q++) { const t = (PI * q) / 12; pts.push([cx, y - reach / 2 + (reach / 2) * cos(t), z + 52 * k * sin(t)]); }
  pts.push([cx, y - reach, z - 14 * k]);
  pipe(a, pts, 10 * k, 12); V(a, cx, y - reach, z - 40 * k, z - 10 * k, 13 * k, 16); V(a, cx, y - reach, z - 48 * k, z - 40 * k, 9 * k, 12);
  for (const sg of [-1, 1]) {
    const hx = cx + sg * sp;
    V(a, hx, y, Z0, Z0 + 4 * k, 24 * k, 24); V(a, hx, y, Z0 + 4 * k, Z0 + 16 * k, 16 * k, 20);
    L(a, 'z', [hx, y, 0], [[0, Z0 + 16 * k], [13 * k, Z0 + 16 * k], [10 * k, Z0 + 60 * k], [0, Z0 + 60 * k]], 16);
    for (let q = 0; q < 4; q++) { const g = (TAU * q) / 4 + PI / 4; const e = [hx + 38 * k * cos(g), y + 38 * k * sin(g), Z0 + 74 * k]; a.tube([[hx, y, Z0 + 58 * k], e], [6 * k, 5 * k], 8); a.ell(e[0], e[1], e[2], 6 * k, 6 * k, 6 * k, 8, 5); }
    V(a, hx, y, Z0 + 58 * k, Z0 + 80 * k, 12 * k, 16); V(a, hx, y, Z0 + 80 * k, Z0 + 84 * k, 7 * k, 10);
    a.circ(hx, y, 24 * k, 'EQUIP-DETAIL'); a.circ(hx, y, 16 * k, 'EQUIP-DETAIL'); a.circ(hx, y, 36 * k, 'EQUIP-DETAIL');
    a.line(hx, y, cx, y, 'EQUIP-DETAIL');
  }
  a.circ(cx, y, 30 * k); a.circ(cx, y, 20 * k, 'EQUIP-DETAIL'); a.line(cx, y, cx, y - reach, 'EQUIP-DETAIL'); a.circ(cx, y - reach, 12 * k, 'EQUIP-DETAIL');
  a.log('Added a widespread faucet: spout, two bases and cross handles (plan and 3D).');
}

// ---------- valves, backflow, regulators, meters ----------
function backflow(a, name) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a, big = W > 250 && /preventer$/i.test(name.trim());
  const r = mn(D * 0.26, W * 0.17), zc = Z0 + H * (big ? 0.5 : 0.46), y = cy;
  const vl = W * 0.17;   // shutoff valve length
  HX(a, X0, X1, y, zc, r * 0.8, 22);
  ballValve(a, X0 + W * 0.05, X0 + W * 0.05 + vl, y, zc, r * 0.9, true);
  ballValve(a, X1 - W * 0.05 - vl, X1 - W * 0.05, y, zc, r * 0.9, true);
  flange(a, 'x', [0, y, zc], X0, X0 + 12, r * 1.5, r * 1.15, 4, 5, 1); flange(a, 'x', [0, y, zc], X1 - 12, X1, r * 1.5, r * 1.15, 4, 5, -1);
  const bx0 = X0 + W * 0.3, bx1 = X1 - W * 0.3, bm = (bx0 + bx1) / 2;
  L(a, 'x', [0, y, zc], [[0, bx0], [r * 1.3, bx0], [r * 1.4, bx0 + 10], [r * 1.4, bx1 - 10], [r * 1.3, bx1], [0, bx1]], 28);
  // two check modules: vertical bonnets rising to the top, with bolted covers
  for (const x of [bm - (bx1 - bx0) * 0.25, bm + (bx1 - bx0) * 0.25]) {
    L(a, 'z', [x, y, 0], [[0, zc + r * 1.0], [r * 0.95, zc + r * 1.0], [r * 1.0, zc + r * 1.3], [r * 1.0, Z1 - r * 0.75], [r * 1.15, Z1 - r * 0.75], [r * 1.15, Z1 - r * 0.5], [r * 0.95, Z1 - r * 0.4], [0, Z1 - r * 0.35]], 24);
    hexZ(a, x, y, Z1 - r * 0.35, Z1 - 3, r * 0.34);
    for (let i = 0; i < 6; i++) { const g = (TAU * i) / 6; hexZ(a, x + r * 0.95 * cos(g), y + r * 0.95 * sin(g), Z1 - r * 0.5, Z1 - r * 0.4, r * 0.1); }
  }
  if (big) {   // reduced pressure zone: relief valve body below with a drain port and air gap
    L(a, 'z', [bm, y, 0], [[0, zc - r * 2.05], [r * 0.8, zc - r * 2.05], [r * 1.0, zc - r * 1.6], [r * 1.0, zc - r * 1.1], [r * 1.35, zc - r * 0.9], [0, zc - r * 0.9]], 24);
    V(a, bm, y, zc - r * 2.45, zc - r * 2.05, r * 0.45, 14); hexZ(a, bm, y, zc - r * 2.15, zc - r * 2.0, r * 0.7);
  }
  // test cocks on the front, with a tee handle
  for (let i = 0; i < 3; i++) { const x = bx0 + (bx1 - bx0) * (0.2 + 0.3 * i); YC(a, y - r * 1.75, y - r * 1.3, x, zc, r * 0.16, 8); a.ell(x, y - r * 1.75, zc, r * 0.2, r * 0.1, r * 0.2, 8, 5); a.box(x - r * 0.3, y - r * 1.82, zc - r * 0.06, x + r * 0.3, y - r * 1.72, zc + r * 0.06); }
  // mounting stand
  for (const x of [X0 + W * 0.2, X1 - W * 0.2]) { a.box(x - 15, y - r * 0.7, Z0 + 8, x + 15, y + r * 0.7, zc - r * 0.8); a.box(x - 45, y - r * 1.2, Z0, x + 45, y + r * 1.2, Z0 + 8); for (const dy of [-0.9, 0.9]) V(a, x + 28, y + dy * r, Z0 + 8, Z0 + 14, 5, 6); a.rect(x - 45, y - r * 1.2, x + 45, y + r * 1.2, 'EQUIP-HIDDEN'); }
  a.box(X0 + W * 0.2 - 15, y - 6, zc - r * 0.8, X1 - W * 0.2 + 15, y + 6, zc - r * 0.8 + 18);
  a.rect(X0, y - r * 1.4, X1, y + r * 1.4); a.line(X0, y, X1, y, 'EQUIP-DETAIL'); a.rect(bx0, y - r * 1.4, bx1, y + r * 1.4, 'EQUIP-DETAIL');
  for (const x of [bm - (bx1 - bx0) * 0.25, bm + (bx1 - bx0) * 0.25]) a.circ(x, y, r, 'EQUIP-DETAIL');
  for (const x of [X0 + W * 0.05 + vl / 2, X1 - W * 0.05 - vl / 2]) a.line(x - r * 1.0, y, x + r * 1.0, y, 'EQUIP-DETAIL');
  a.log('Added a backflow assembly: two shutoff valves, check modules with bolted covers, test cocks and stand' + (big ? ', relief zone' : '') + ' (plan and 3D).');
}

function prv(a) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a, y = cy, r = mn(D * 0.26, H * 0.2), zc = Z0 + r * 1.3;
  HX(a, X0, X1, y, zc, r * 0.78, 20);
  a.ell(cx, y, zc, W * 0.22, r * 1.25, r * 1.25, 18, 10);   // body
  hexX(a, X0, X0 + W * 0.16, y, zc, r * 1.12); hexX(a, X1 - W * 0.16, X1, y, zc, r * 1.12);   // union nuts
  for (const [x0, x1] of [[X0 + W * 0.16, X0 + W * 0.22], [X1 - W * 0.22, X1 - W * 0.16]]) L(a, 'x', [0, y, zc], [[0, x0], [r * 0.95, x0], [r * 0.95, x1], [0, x1]], 18);
  // bell bonnet (spring housing) up to the cap
  L(a, 'z', [cx, y, 0], [[0, zc + r * 0.9], [r * 1.5, zc + r * 0.9], [r * 1.6, zc + r * 1.1], [r * 1.45, zc + r * 1.9], [r * 1.0, zc + r * 2.5], [r * 0.7, zc + r * 2.75], [0, zc + r * 2.8]], 28);
  V(a, cx, y, zc + r * 2.8, Z1 - 8, r * 0.33, 14); hexZ(a, cx, y, zc + r * 2.8, zc + r * 2.8 + 12, r * 0.7); hexZ(a, cx, y, Z1 - 20, Z1 - 4, r * 0.5);   // adjusting screw and locknut
  a.box(cx - r * 0.55, y - r * 0.12, Z1 - 4, cx + r * 0.55, y + r * 0.12, Z1);
  // gauge port plug and arrow
  YC(a, y - r * 1.5, y - r * 1.1, cx, zc, r * 0.25, 10); hexY(a, y - r * 1.7, y - r * 1.4, cx, zc, r * 0.4);
  a.box(cx + W * 0.12, y - r * 1.28, zc - r * 0.35, cx + W * 0.24, y - r * 1.2, zc + r * 0.35);
  a.rect(X0, y - r * 1.25, X1, y + r * 1.25); a.circ(cx, y, r * 1.5, 'EQUIP-DETAIL'); a.circ(cx, y, r * 0.6, 'EQUIP-DETAIL'); a.line(X0, y, X1, y, 'EQUIP-DETAIL');
  a.log('Added a pressure reducing valve: body, union nuts, spring bonnet, adjusting screw and gauge port (plan and 3D).');
}

function mixingValve(a) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a, y = cy, r = mn(D * 0.19, H * 0.14);
  const zc = Z0 + r * 2.8, zt = Z1 - 3;
  HX(a, X0, X1, y, zc, r * 0.75, 18);
  for (const [x0, x1, s] of [[X0, X0 + W * 0.2, 1], [X1 - W * 0.2, X1, -1]]) { hexX(a, x0, x1, y, zc, r * 1.15); L(a, 'x', [0, y, zc], [[0, s > 0 ? x1 : x0], [r * 1.0, s > 0 ? x1 : x0], [r * 1.0, s > 0 ? x1 + s * 6 : x0 + s * 6], [0, s > 0 ? x1 + s * 6 : x0 + s * 6]], 16); }
  L(a, 'z', [cx, y, 0], [[0, zc - r * 1.4], [r * 1.0, zc - r * 1.4], [r * 1.3, zc - r * 0.6], [r * 1.5, zc], [r * 1.5, zc + r * 1.0], [r * 1.25, zc + r * 1.5], [0, zc + r * 1.55]], 26);
  V(a, cx, y, zc - r * 2.2, zc - r * 1.4, r * 0.55, 14); hexZ(a, cx, y, zc - r * 2.6, zc - r * 2.2, r * 0.8);   // outlet
  L(a, 'z', [cx, y, 0], [[0, zc + r * 1.55], [r * 1.0, zc + r * 1.55], [r * 1.0, zt - r * 0.9], [r * 0.9, zt - r * 0.9], [r * 0.9, zt - r * 0.35], [r * 0.5, zt], [0, zt]], 24);
  for (let i = 0; i < 12; i++) { const g = (TAU * i) / 12; V(a, cx + r * 1.0 * cos(g), y + r * 1.0 * sin(g), zc + r * 1.55, zt - r * 0.9, r * 0.07, 5); }
  a.box(cx - r * 0.07, y - r * 1.0, zt - r * 0.5, cx + r * 0.07, y, zt + 0.1);
  YC(a, y - r * 1.9, y - r * 1.3, cx, zc + r * 0.3, r * 0.3, 10); a.ell(cx, y - r * 1.9, zc + r * 0.3, r * 0.4, r * 0.15, r * 0.4, 12, 6);   // thermometer
  for (const [x, nm] of [[X0 + W * 0.1, 0], [X1 - W * 0.1, 1]]) { V(a, x, y, zc + r * 1.15, zc + r * 1.9, r * 0.28, 10); lever(a, x, y, zc + r * 1.9, mn(r * 0.9, W * 0.09), r * 0.2); }
  a.rect(X0, y - r * 1.5, X1, y + r * 1.5); a.circ(cx, y, r * 1.5); a.circ(cx, y, r * 0.9, 'EQUIP-DETAIL'); a.line(X0, y, X1, y, 'EQUIP-DETAIL');
  a.log('Added a thermostatic mixing valve: body, hot and cold stop valves, outlet, temperature cap and thermometer (plan and 3D).');
}

function hoseBibb(a) {
  const { cx, W, D, H, Z0, Z1 } = a, r = mn(W, D) * 0.2;
  const zb = Z1 - H * 0.35, yo = -D * 0.7;
  L(a, 'y', [cx, 0, zb], [[0, -2], [W * 0.46, -2], [W * 0.46, 0], [W * 0.4, 0], [0, 0]], 30);
  YC(a, -D * 0.12, 0, cx, zb, W * 0.3, 20);
  YC(a, -D * 0.12, -2, cx, zb, W * 0.42, 24); hexY(a, -D * 0.2, -D * 0.12, cx, zb, W * 0.32);
  YC(a, yo, -D * 0.2, cx, zb, r, 16);
  a.ell(cx, yo, zb, r * 1.1, r * 1.1, r * 1.1, 14, 8);
  V(a, cx, yo, Z0 + 18, zb, r * 0.95, 16);
  L(a, 'z', [cx, yo, 0], [[0, Z0], [r * 0.9, Z0], [r * 1.15, Z0 + 4], [r * 1.15, Z0 + 18], [r * 0.95, Z0 + 18]], 20);
  for (let i = 0; i < 4; i++) L(a, 'z', [cx, yo, 0], [[r * 0.8, Z0 + 3 + i * 4], [r * 1.0, Z0 + 3 + i * 4], [r * 1.0, Z0 + 5 + i * 4], [r * 0.8, Z0 + 5 + i * 4]], 14);
  const ys = -D * 0.38;
  V(a, cx, ys, zb, zb + H * 0.28, r * 0.35, 10); L(a, 'z', [cx, ys, 0], [[0, zb + H * 0.28], [W * 0.14, zb + H * 0.28], [W * 0.15, zb + H * 0.34], [W * 0.14, zb + H * 0.38], [0, zb + H * 0.38]], 20);   // gland and stem
  V(a, cx, ys, zb + H * 0.3, zb + H * 0.36, W * 0.38, 24);   // wheel handle
  V(a, cx, ys, zb + H * 0.36, zb + H * 0.4, W * 0.28, 24);
  for (let i = 0; i < 4; i++) { const g = (TAU * i) / 4; a.tube([[cx, ys, zb + H * 0.33], [cx + W * 0.38 * cos(g), ys + W * 0.38 * sin(g), zb + H * 0.33]], [4, 4], 6); }
  hexZ(a, cx, ys, zb + H * 0.4, Z1 - 1, W * 0.12);
  a.circ(cx, -2, W * 0.46); a.circ(cx, ys, W * 0.38, 'EQUIP-DETAIL'); a.circ(cx, yo, r * 1.15); a.line(cx, 0, cx, yo, 'EQUIP-DETAIL');
  a.log('Added a wall hose bibb: flange, body, wheel handle, vacuum breaker spout (plan and 3D).');
}

function eyewash(a) {
  const { cx, cy, W, D, H, Z0, Z1, X0, X1 } = a;
  const bowlR = W * 0.46, zb = Z0 + 120, y = -D + bowlR + 4;
  // wall plate and standpipe
  a.box(cx - 60, -14, Z0 + 60, cx + 60, 0, Z0 + 440); a.box(cx - 100, -12, Z1 - 330, cx + 100, 0, Z1 - 100);
  pipe(a, [[cx, -20, Z0 + 40], [cx, -20, zb + 70], [cx, y + 0, zb + 120]], 18, 14);
  // bowl
  L(a, 'z', [cx, y, zb - 100], [[0, 0], [bowlR * 0.4, 0], [bowlR * 0.8, 30], [bowlR, 80], [bowlR, 100], [bowlR - 8, 100], [bowlR - 10, 80], [bowlR * 0.77, 40], [bowlR * 0.4, 12], [0, 12]], 36);
  V(a, cx, y, zb - 130, zb - 100, 24, 14);
  pipe(a, [[cx, y, zb - 130], [cx, y, zb - 190], [cx, -24, zb - 190]], 14, 10);
  // two eyewash heads on short arms with dust caps
  for (const sg of [-1, 1]) {
    const hx = cx + sg * 48;
    pipe(a, [[cx, y, zb + 120], [hx, y + 4, zb + 150], [hx, y - 26, zb + 150]], 9, 10);
    L(a, 'z', [hx, y - 26, 0], [[0, zb + 150], [26, zb + 150], [26, zb + 180], [30, zb + 188], [30, zb + 200], [0, zb + 200]], 18);
    V(a, hx, y - 26, zb + 200, zb + 222, 20, 14);
    L(a, 'z', [hx, y - 26, 0], [[0, zb + 222], [22, zb + 222], [18, zb + 240], [0, zb + 244]], 16);
  }
  // paddle (push-flag) valve and its arm
  a.box(cx - 100, -D + 10, zb + 20, cx + 100, -D + 22, zb + 80); a.box(cx - 3, -D + 14, zb + 80, cx + 3, y - 16, zb + 120);
  YC(a, y - 30, y - 6, cx, zb + 100, 12, 10);
  V(a, cx, y + 40, zb + 120, zb + 128, 16, 12);
  // pull-down handle
  pipe(a, [[cx + 110, -40, Z0 + 320], [cx + 110, -40, Z0 + 390], [cx + 150, -40, Z0 + 440]], 6, 8);
  a.ell(cx + 150, -40, Z0 + 440, 12, 12, 12, 8, 5);
  // sign plate
  a.box(cx - W * 0.45, -22, Z1 - 330, cx + W * 0.45, -12, Z1 - 110);
  L(a, 'y', [cx, 0, Z1 - 220], [[0, -22], [60, -22], [60, -28], [0, -28]], 22);
  V(a, cx, -12, Z1 - 100, Z1 - 100, 0.01, 3);
  a.box(cx - 6, -40, Z0 + 30, cx + 6, -12, Z1 - 100);
  a.circ(cx, y, bowlR); a.circ(cx, y, bowlR - 14, 'EQUIP-DETAIL'); a.circ(cx, y, 24, 'EQUIP-DETAIL'); for (const sg of [-1, 1]) a.circ(cx + sg * 48, y - 26, 22, 'EQUIP-DETAIL'); a.rect(cx - 100, -12, cx + 100, 0, 'EQUIP-DETAIL');
  a.log('Added a wall eyewash station: bowl, two covered heads, paddle valve, standpipe, pull handle and sign (plan and 3D).');
}

function riser(a) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a, y = cy, r = mn(D * 0.14, W * 0.06), xr = X0 + W * 0.4;
  // riser pipe with flanged joints
  V(a, xr, y, Z0 + 20, Z1 - 10, r, 24);
  flange(a, 'z', [xr, y, 0], Z0, Z0 + 20, r * 1.9, r * 1.45, 6, 6, 1);
  const zs = [Z0 + H * 0.2, Z0 + H * 0.5, Z1 - H * 0.12];
  for (const z of zs) { L(a, 'z', [xr, y, 0], [[r, z - 10], [r * 1.7, z - 10], [r * 1.7, z + 10], [r, z + 10]], 24); for (let i = 0; i < 6; i++) { const g = (TAU * i) / 6; V(a, xr + r * 1.4 * cos(g), y + r * 1.4 * sin(g), z - 10, z + 10, 4, 6); } }
  // OS and Y gate valve at the lower part: body, yoke, rising stem and handwheel reaching to the left
  const zg = Z0 + H * 0.34;
  L(a, 'z', [xr, y, 0], [[r * 0.9, zg - r * 1.5], [r * 1.65, zg - r * 1.5], [r * 1.9, zg - r * 0.9], [r * 1.9, zg + r * 0.9], [r * 1.65, zg + r * 1.5], [r * 0.9, zg + r * 1.5]], 24);
  L(a, 'x', [0, y, zg], [[0, xr - r * 1.8], [r * 1.0, xr - r * 1.8], [r * 1.0, xr - r * 2.6], [r * 0.7, xr - r * 3.0], [0, xr - r * 3.0]], 20);
  for (const s of [-1, 1]) a.box(xr - r * 3.4, y + s * r * 0.9 - r * 0.15, zg - r * 0.8, xr - r * 1.6, y + s * r * 0.9 + r * 0.15, zg + r * 0.8);
  HX(a, xr - r * 5.4, xr - r * 3.0, y, zg, r * 0.18, 8);
  L(a, 'x', [0, y, zg], [[r * 1.7, xr - r * 5.4], [r * 2.0, xr - r * 5.4], [r * 2.0, xr - r * 5.7], [r * 1.7, xr - r * 5.7]], 24);
  for (let i = 0; i < 4; i++) { const g = (PI * i) / 4; a.tube([pt('x', [0, y, zg], r * 1.9, g, xr - r * 5.55), pt('x', [0, y, zg], r * 1.9, g + PI, xr - r * 5.55)], [r * 0.1, r * 0.1], 6); }
  hexX(a, xr - r * 6.1, xr - r * 5.7, y, zg, r * 0.3);
  // check valve body
  const zc = Z0 + H * 0.58;
  L(a, 'z', [xr, y, 0], [[r * 0.9, zc - r * 1.4], [r * 1.5, zc - r * 1.4], [r * 1.75, zc - r * 0.6], [r * 1.75, zc + r * 0.6], [r * 1.5, zc + r * 1.4], [r * 0.9, zc + r * 1.4]], 24);
  L(a, 'x', [0, y, zc], [[0, xr + r * 1.5], [r * 0.7, xr + r * 1.5], [r * 0.7, xr + r * 2.4], [0, xr + r * 2.4]], 16); hexX(a, xr + r * 2.4, xr + r * 2.9, y, zc, r * 0.8);
  // flow switch (paddle) on a saddle at the side
  const zf = Z0 + H * 0.74;
  a.box(xr - r * 1.4, y - r * 0.6, zf - r * 0.8, xr - r * 0.9, y + r * 0.6, zf + r * 0.8);
  L(a, 'x', [0, y, zf], [[0, xr - r * 2.8], [r * 0.95, xr - r * 2.8], [r * 0.95, xr - r * 0.9], [0, xr - r * 0.9]], 18);
  a.box(xr - r * 3.2, y - r * 0.9, zf - r * 0.9, xr - r * 2.8, y + r * 0.9, zf + r * 0.9);
  // main drain: pipe to the right and down, with a drain valve and sight discharge
  pipe(a, [[xr + r * 0.9, y, Z0 + H * 0.12], [xr + W * 0.3, y, Z0 + H * 0.12], [xr + W * 0.3, y - D * 0.3, Z0 + H * 0.12], [xr + W * 0.3, y - D * 0.3, Z0 + 40]], r * 0.45, 10);
  ballValve(a, xr + W * 0.1, xr + W * 0.22, y, Z0 + H * 0.12, r * 0.55, false);
  L(a, 'z', [xr + W * 0.3, y - D * 0.3, 0], [[0, Z0], [r * 0.7, Z0], [r * 0.9, Z0 + 14], [r * 0.5, Z0 + 40], [0, Z0 + 40]], 14);
  // gauges on a tee, test connection
  pipe(a, [[xr + r * 0.9, y, Z0 + H * 0.46], [xr + W * 0.2, y, Z0 + H * 0.46]], r * 0.3, 8);
  gauge(a, xr + W * 0.2, y - r * 1.4, Z0 + H * 0.46, r * 1.1, y);
  pipe(a, [[xr + r * 0.9, y, Z0 + H * 0.9], [xr + W * 0.14, y, Z0 + H * 0.9]], r * 0.3, 8); gauge(a, xr + W * 0.14, y - r * 1.4, Z0 + H * 0.9, r * 1.1, y);
  // inspector test and alarm line with a drain valve to the right
  pipe(a, [[xr + r * 0.9, y, Z0 + H * 0.66], [xr + W * 0.5, y, Z0 + H * 0.66], [xr + W * 0.5, y - D * 0.35, Z0 + H * 0.66], [xr + W * 0.5, y - D * 0.35, Z0 + H * 0.5]], r * 0.3, 8);
  ballValve(a, xr + W * 0.3, xr + W * 0.42, y, Z0 + H * 0.66, r * 0.4, true);
  L(a, 'z', [xr + W * 0.5, y - D * 0.35, 0], [[0, Z0 + H * 0.5 - 40], [r * 0.5, Z0 + H * 0.5 - 40], [r * 0.5, Z0 + H * 0.5], [0, Z0 + H * 0.5]], 12);
  // wall rail and pipe clamps
  a.box(xr - r * 1.6, -14, Z0 + 20, xr + r * 1.6, 0, Z1 - 20); for (const z of [Z0 + H * 0.15, Z0 + H * 0.45, Z0 + H * 0.8]) { a.box(xr - r * 1.3, y + r * 0.9, z - 12, xr + r * 1.3, -14, z + 12); a.box(xr - r * 1.3, y - 0, z - 12, xr + r * 1.3, y + r * 1.3, z + 12); }
  // tamper switch box and tag
  a.box(xr + r * 1.5, y - r * 0.5, zg + r * 1.1, xr + r * 2.3, y + r * 0.5, zg + r * 1.9);
  a.circ(xr, y, r, 'EQUIP'); a.circ(xr, y, r * 1.9, 'EQUIP-DETAIL'); a.rect(xr - r * 1.9, y - r * 1.9, xr + r * 1.9, y + r * 1.9, 'EQUIP-DETAIL');
  a.circ(xr + W * 0.3, y - D * 0.3, r * 0.5); a.circ(xr + W * 0.5, y - D * 0.35, r * 0.35); a.rect(X0, -D, X1, 0, 'EQUIP-HIDDEN'); a.circ(xr - r * 5.55, y, r * 2, 'EQUIP-DETAIL'); a.line(xr, y, xr - r * 5.4, y, 'EQUIP-DETAIL');
  a.log('Added a sprinkler riser: flanged pipe, OS&Y gate valve with handwheel, check valve, flow switch, gauges and drain (plan and 3D).');
}

function cleanout(a, name) {
  const { cx, cy, W, H, Z0, Z1 } = a, R = W / 2 - 2, four = /4 in/i.test(name);
  L(a, 'z', [cx, cy, Z0], [[0, 0], [R, 0], [R, H * 0.25], [R * 0.93, H * 0.3], [R * 0.9, H * 0.62], [R * 0.85, H * 0.65], [R * 0.8, H * 0.65], [R * 0.78, H * 0.75], [R * 0.7, H * 0.78], [R * 0.69, H * 0.7], [R * 0.58, H * 0.7], [R * 0.45, H * 0.74], [0, H * 0.74]], 48);
  for (let i = 0; i < 6; i++) { const rr = R * (0.2 + 0.1 * i); L(a, 'z', [cx, cy, Z0], [[rr, H * 0.74], [rr + 2.4, H * 0.74], [rr + 1.6, H * 0.79], [rr + 0.8, H * 0.79]], 40); }
  L(a, 'z', [cx, cy, Z0], [[0, H * 0.74], [R * 0.2, H * 0.74], [R * 0.2, H * 0.9], [0, H * 0.9]], 4);   // square raised key
  a.box(cx - R * 0.18, cy - R * 0.18, Z0 + H * 0.74, cx + R * 0.18, cy + R * 0.18, Z1);
  for (let i = 0; i < (four ? 6 : 4); i++) { const g = (TAU * i) / (four ? 6 : 4) + PI / 4; hexZ(a, cx + R * 0.76 * cos(g), cy + R * 0.76 * sin(g), Z0 + H * 0.65, Z0 + H * 0.74, R * 0.075); a.circ(cx + R * 0.76 * cos(g), cy + R * 0.76 * sin(g), R * 0.075, 'EQUIP-DETAIL'); }
  L(a, 'z', [cx, cy, Z0], [[R * 0.4, H * 0.7], [R * 0.4, H * 0.65], [R * 0.3, H * 0.65]], 4);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.78, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.55, 'EQUIP-DETAIL'); a.rect(cx - R * 0.18, cy - R * 0.18, cx + R * 0.18, cy + R * 0.18, 'EQUIP-DETAIL');
  a.log('Added a floor cleanout: rimmed frame, recessed anti-slip cover, raised key and screws (plan and 3D).');
}

function gasMeter(a) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a, y = cy;
  const bw = W * 0.42, bz0 = Z0 + H * 0.02, bz1 = Z1 - H * 0.3;
  // case: two stamped halves
  const rr = D * 0.45;
  for (const [z0, z1] of [[bz0, (bz0 + bz1) / 2 - 4], [(bz0 + bz1) / 2 + 4, bz1]]) {
    L(a, 'z', [cx, y, 0], [[0, z0], [rr * 0.9, z0], [rr, z0 + 8], [rr, z1 - 8], [rr * 0.9, z1], [0, z1]], 36, (W * 0.5 - 4) / rr, 1);
  }
  L(a, 'z', [cx, y, 0], [[rr, (bz0 + bz1) / 2 - 4], [rr * 1.04, (bz0 + bz1) / 2 - 4], [rr * 1.04, (bz0 + bz1) / 2 + 4], [rr, (bz0 + bz1) / 2 + 4]], 36, (W * 0.5 - 4) / rr, 1);
  L(a, 'z', [cx, y, 0], [[0, bz1], [rr * 0.8, bz1], [rr * 0.5, bz1 + H * 0.03], [0, bz1 + H * 0.035]], 28, (W * 0.5 - 4) / rr * 0.9, 0.9);
  // index (dial) housing on the front
  L(a, 'y', [cx, 0, (bz0 + bz1) / 2 + H * 0.06], [[0, y - rr * 0.95], [W * 0.18, y - rr * 0.95], [W * 0.18, y - rr * 1.02], [W * 0.15, y - rr * 1.05], [0, y - rr * 1.05]], 26);
  L(a, 'y', [cx, 0, (bz0 + bz1) / 2 + H * 0.06], [[W * 0.19, y - rr * 0.94], [W * 0.21, y - rr * 0.94], [W * 0.21, y - rr * 1.04], [W * 0.19, y - rr * 1.04]], 26);
  for (let i = 0; i < 4; i++) a.box(cx - W * 0.1 + i * W * 0.05 - 5, y - rr * 1.05, (bz0 + bz1) / 2 + H * 0.06 - 9, cx - W * 0.1 + i * W * 0.05 + 5, y - rr * 1.08, (bz0 + bz1) / 2 + H * 0.06 + 9);
  // inlet and outlet pipes with unions and swivel nuts
  for (const sg of [-1, 1]) {
    const x = cx + sg * W * 0.3;
    V(a, x, y, bz1 + 1, Z1 - 18, 13, 16);
    hexZ(a, x, y, Z1 - 100 + 0 - 18, Z1 - 70, 24); hexZ(a, x, y, Z1 - 70, Z1 - 58, 30); L(a, 'z', [x, y, 0], [[0, Z1 - 20], [18, Z1 - 20], [18, Z1], [0, Z1]], 16);
    L(a, 'z', [x, y, 0], [[10, bz1], [22, bz1], [22, bz1 + 12], [10, bz1 + 12]], 14);
  }
  a.box(cx - W * 0.3, y - 3, Z1 - 55, cx + W * 0.3, y + 3, Z1 - 49);   // bridge pipe stop
  // back bracket and mounting bar
  a.box(cx - W * 0.45, -6, bz0 + 10, cx + W * 0.45, 0, bz1 - 10); a.box(cx - 8, y + rr * 0.9, bz0, cx + 8, 0, bz1);
  a.box(cx - 40, y - 12, Z1 - 30, cx + 40, y + 12, Z1 - 20);
  a.ellp(cx, y, W * 0.5 - 4, rr); a.circ(cx, y - rr, W * 0.18, 'EQUIP-DETAIL'); for (const sg of [-1, 1]) a.circ(cx + sg * W * 0.3, y, 13);
  a.log('Added a diaphragm gas meter: two-part case, index window, inlet and outlet unions and wall bracket (plan and 3D).');
}

function gasRegulator(a) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a, y = cy, r = D * 0.15, zc = Z0 + H * 0.28;
  HX(a, X0, X1, y, zc, r * 0.8, 18);
  hexX(a, X0, X0 + W * 0.17, y, zc, r * 1.25); hexX(a, X1 - W * 0.17, X1, y, zc, r * 1.25);
  a.ell(cx, y, zc, W * 0.18, r * 1.4, r * 1.4, 16, 10);
  L(a, 'z', [cx, y, 0], [[0, zc + r * 1.0], [r * 1.5, zc + r * 1.0], [r * 2.1, zc + r * 1.25], [r * 2.35, zc + r * 1.5], [r * 2.35, zc + r * 1.9], [r * 2.05, zc + r * 2.55], [r * 1.5, zc + r * 3.05], [r * 0.9, zc + r * 3.25], [0, zc + r * 3.3]], 36);
  L(a, 'z', [cx, y, 0], [[r * 2.3, zc + r * 1.6], [r * 2.6, zc + r * 1.6], [r * 2.6, zc + r * 1.82], [r * 2.3, zc + r * 1.82]], 36);
  for (let i = 0; i < 8; i++) { const g = (TAU * i) / 8; hexZ(a, cx + r * 2.45 * cos(g), y + r * 2.45 * sin(g), zc + r * 1.82, zc + r * 2.0, r * 0.14); }
  L(a, 'z', [cx, y, 0], [[0, zc + r * 3.3], [r * 0.7, zc + r * 3.3], [r * 0.7, zc + r * 3.55], [r * 0.5, zc + r * 3.7], [0, zc + r * 3.7]], 20);
  hexZ(a, cx, y, zc + r * 3.7, Z1 - 4, r * 0.38); a.box(cx - r * 0.5, y - r * 0.1, Z1 - 4, cx + r * 0.5, y + r * 0.1, Z1);
  L(a, 'z', [cx - r * 1.4, y, 0], [[0, zc + r * 1.0], [r * 0.45, zc + r * 1.0], [r * 0.45, zc + r * 1.3], [r * 0.3, zc + r * 1.5], [0, zc + r * 1.5]], 14);   // vent
  a.ell(cx - r * 1.4, y, zc + r * 1.5, r * 0.35, r * 0.35, r * 0.2, 10, 5);
  YC(a, y - r * 1.8, y - r * 1.2, cx, zc - r * 0.2, r * 0.25, 10); hexY(a, y - r * 1.95, y - r * 1.8, cx, zc - r * 0.2, r * 0.4);
  a.rect(X0, y - r * 1.4, X1, y + r * 1.4); a.circ(cx, y, r * 2.35, 'EQUIP-DETAIL'); a.circ(cx, y, r * 0.6, 'EQUIP-DETAIL'); a.circ(cx - r * 1.4, y, r * 0.35, 'EQUIP-DETAIL'); a.line(X0, y, X1, y, 'EQUIP-DETAIL');
  a.log('Added a gas pressure regulator: body, bolted diaphragm cover, adjusting cap, vent and union nuts (plan and 3D).');
}

function waterMeter(a) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a, y = cy, r = mn(D * 0.34, H * 0.27), zc = Z0 + r * 1.35;
  HX(a, X0, X1, y, zc, r * 0.7, 18);
  hexX(a, X0, X0 + W * 0.14, y, zc, r * 1.05); hexX(a, X1 - W * 0.14, X1, y, zc, r * 1.05);
  for (const sg of [-1, 1]) { const x = sg > 0 ? X1 - W * 0.14 : X0 + W * 0.14; L(a, 'x', [0, y, zc], [[0, x], [r * 0.95, x], [r * 0.95, x + sg * -W * 0.05], [0, x + sg * -W * 0.05]], 18); }
  L(a, 'x', [0, y, zc], [[0, X0 + W * 0.2], [r * 1.05, X0 + W * 0.2], [r * 1.35, X0 + W * 0.3], [r * 1.45, cx], [r * 1.35, X1 - W * 0.3], [r * 1.05, X1 - W * 0.2], [0, X1 - W * 0.2]], 28);
  L(a, 'z', [cx, y, 0], [[0, zc + r * 1.0], [r * 1.35, zc + r * 1.0], [r * 1.5, zc + r * 1.2], [r * 1.5, zc + r * 1.5], [r * 1.35, zc + r * 1.55], [0, zc + r * 1.55]], 30);
  L(a, 'z', [cx, y, 0], [[r * 1.52, zc + r * 1.2], [r * 1.65, zc + r * 1.2], [r * 1.65, zc + r * 1.35], [r * 1.52, zc + r * 1.35]], 30);
  L(a, 'z', [cx, y, 0], [[0, zc + r * 1.55], [r * 1.2, zc + r * 1.55], [r * 1.0, zc + r * 1.75], [0, zc + r * 1.85]], 30);
  a.box(cx - r * 0.9, y - r * 0.3, zc + r * 1.5, cx + r * 0.9, y + r * 0.3, zc + r * 1.62);   // hinged register lid
  a.box(cx + r * 1.2, y - r * 0.5, zc + r * 1.0, cx + r * 1.6, y + r * 0.5, zc + r * 1.2);
  YC(a, y - r * 1.9, y - r * 1.4, cx - r * 1.4, zc, r * 0.12, 8); a.box(cx - W * 0.28, y - r * 1.5, zc - r * 0.18, cx - W * 0.08, y - r * 1.4, zc + r * 0.18);
  for (let i = 0; i < 6; i++) { const x = X0 + W * 0.22 + (W * 0.56 * i) / 5; L(a, 'x', [0, y, zc], [[r * 1.1, x], [r * 1.3, x], [r * 1.3, x + 2], [r * 1.1, x + 2]], 20); }
  a.rect(X0, y - r * 1.05, X1, y + r * 1.05); a.circ(cx, y, r * 1.5, 'EQUIP-DETAIL'); a.circ(cx, y, r * 1.2, 'EQUIP-DETAIL'); a.line(X0, y, X1, y, 'EQUIP-DETAIL');
  a.log('Added a water meter: bronze body, couplings, register dome with hinged lid and flow arrow (plan and 3D).');
}

function roofVent(a) {
  const { cx, cy, W, H, Z0, Z1 } = a, R = W / 2 - 2, r = W * 0.22;
  L(a, 'z', [cx, cy, Z0], [[0, 0], [R, 0], [R, 5], [R * 0.9, 10], [R * 0.55, H * 0.22], [r * 1.3, H * 0.34], [r * 1.12, H * 0.38], [0, H * 0.38]], 40);
  L(a, 'z', [cx, cy, Z0], [[r * 1.12, H * 0.34], [r * 1.35, H * 0.34], [r * 1.35, H * 0.4], [r * 1.12, H * 0.4]], 28);
  V(a, cx, cy, Z0 + H * 0.38, Z0 + H * 0.66, r, 28);
  for (let i = 0; i < 3; i++) { const g = (TAU * i) / 3 + 0.3; a.tube([[cx + r * 0.85 * cos(g), cy + r * 0.85 * sin(g), Z0 + H * 0.64], [cx + r * 0.9 * cos(g), cy + r * 0.9 * sin(g), Z0 + H * 0.78]], [4, 4], 8); }
  L(a, 'z', [cx, cy, Z0], [[0, Z0 * 0 + H * 0.97], [R * 0.2, H * 0.99 + 0], [R * 0.6, H * 0.91], [R * 0.95, H * 0.78], [R * 0.95, H * 0.76], [R * 0.78, H * 0.78], [R * 0.4, H * 0.84], [0, H * 0.86]], 36);
  for (let i = 0; i < 3; i++) { const g = (TAU * i) / 3 + 0.3; a.tube([[cx + r * 0.9 * cos(g), cy + r * 0.9 * sin(g), Z0 + H * 0.78], [cx + R * 0.7 * cos(g), cy + R * 0.7 * sin(g), Z0 + H * 0.82]], [3.5, 3.5], 8); }
  L(a, 'z', [cx, cy, Z0], [[r * 0.98, H * 0.52], [r * 1.0, H * 0.52], [r * 1.0, H * 0.6], [r * 0.98, H * 0.6]], 28);
  for (let i = 0; i < 6; i++) { const g = (TAU * i) / 6; hexZ(a, cx + R * 0.8 * cos(g), cy + R * 0.8 * sin(g), Z0 + 3, Z0 + 11, 4.5); }
  a.circ(cx, cy, R); a.circ(cx, cy, r, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.95, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.5, 'EQUIP-HIDDEN');
  a.log('Added a roof vent cap: flashing base, pipe, hat on three struts and screen band (plan and 3D).');
}

function stormInlet(a) {
  const { X0, X1, W, D, H, Z0, Z1 } = a, f = 28;
  a.box(X0, -D, Z0, X1, -D + f, Z0 + H * 0.72); a.box(X0, -f, Z0, X1, 0, Z1 - 6); a.box(X0, -D + f, Z0, X0 + f, -f, Z1 - 6); a.box(X1 - f, -D + f, Z0, X1, -f, Z1 - 6);
  a.box(X0 - 6, -D - 6, Z0 + H * 0.72 - 14, X1 + 6, -D + f, Z0 + H * 0.72);
  a.box(X0 + f, -D + f, Z0, X1 - f, -D + f + 12, Z0 + H * 0.4); a.box(X0 + f, -f - 12, Z0, X1 - f, -f, Z0 + H * 0.4);
  const n = Math.max(8, Math.floor((W - 2 * f - 40) / 26));
  const x0 = X0 + f + 8, x1 = X1 - f - 8, step = (x1 - x0) / (n - 1);
  for (let i = 0; i < n; i++) { const x = x0 + i * step; a.box(x - 5, -D + f, Z0 + H * 0.38, x + 5, -f, Z1); a.line(x, -D + f, x, -f, 'EQUIP-DETAIL'); }
  for (const yy of [-D + f + 4, -D / 2, -f - 4]) { a.box(X0 + f, yy - 8, Z0 + H * 0.38, X1 - f, yy + 8, Z0 + H * 0.38 + 24); }
  a.box(X0 + f, -D + f, Z1 - 6, X1 - f, -D + f + 6, Z1); a.box(X0 + f, -f - 6, Z1 - 6, X1 - f, -f, Z1);
  for (const x of [X0 + W * 0.25, X1 - W * 0.25]) { a.box(x - 30, -D - 4, Z0 + H * 0.35, x + 30, -D, Z0 + H * 0.6); a.circ(x, -D - 2, 4, 'EQUIP-DETAIL'); }
  a.box(X0 + f, -D + f, Z1 - 16, X0 + f + 8, -f, Z1); a.box(X1 - f - 8, -D + f, Z1 - 16, X1 - f, -f, Z1);
  for (const x of [X0 + 14, X1 - 14]) for (const y of [-D + 14, -14]) V(a, x, y, Z1 - 6, Z1, 6, 8);
  for (const y of [-D / 2]) for (const x of [X0 + 60, X1 - 60]) { a.box(x - 20, y - 4, Z1 - 2, x + 20, y + 4, Z1); }
  a.rect(X0, -D, X1, 0); a.rect(X0 + f, -D + f, X1 - f, -f, 'EQUIP-DETAIL');
  a.log('Added a storm drain inlet: frame, grate bars with cross ties and lifting slots (plan and 3D).');
}

// ---------- pumps ----------
function endSuction(a, o) {
  const { x0, x1, y, z0, r } = o, ln = x1 - x0, zc = z0 + 16 + r * 2.0;
  a.box(x0 - 4, y - r * 1.45, z0, x1 + 4, y + r * 1.45, z0 + 16);
  for (const x of [x0 + ln * 0.05, x1 - ln * 0.05]) for (const yy of [y - r * 1.2, y + r * 1.2]) hexZ(a, x, yy, z0 + 16, z0 + 24, 6);
  const xv = x0 + ln * 0.24, vw = ln * 0.14;
  L(a, 'x', [0, y, zc], [[0, xv - vw], [r * 1.5, xv - vw], [r * 1.85, xv - vw + 8], [r * 1.95, xv], [r * 1.85, xv + vw - 8], [r * 1.5, xv + vw], [0, xv + vw]], o.seg ?? 30);
  L(a, 'x', [0, y, zc], [[r * 0.5, xv + vw], [r * 1.0, xv + vw], [r * 1.0, xv + vw + 10], [r * 0.5, xv + vw + 10]], 20);
  a.box(xv - vw * 0.6, y - r * 1.0, z0 + 16, xv + vw * 0.6, y + r * 1.0, zc - r * 1.1);
  // suction nozzle with flange
  HX(a, x0 + 8, xv - vw, y, zc, r * 0.62, 20); flange(a, 'x', [0, y, zc], x0, x0 + 8, r * 1.05, r * 0.82, 4, r * 0.1, -1);
  // discharge riser
  const ztop = o.top ?? zc + r * 3.2;
  V(a, xv, y, zc + r * 1.2, ztop - 8, r * 0.52, 20); flange(a, 'z', [xv, y, 0], ztop - 8, ztop, r * 1.0, r * 0.8, 4, r * 0.1, 1);
  L(a, 'z', [xv, y, 0], [[r * 0.5, zc + r * 1.9], [r * 0.85, zc + r * 1.9], [r * 0.85, zc + r * 2.2], [r * 0.5, zc + r * 2.2]], 20);
  // motor: finned cylinder, bearing brackets, terminal box and fan cover
  const xm0 = xv + vw + 10, xm1 = x1 - ln * 0.07;
  L(a, 'x', [0, y, zc], [[0, xm0], [r * 0.85, xm0], [r * 0.95, xm0 + 6], [r * 0.95, xm1], [r * 0.8, xm1 + 6], [r * 0.5, xm1 + (x1 - xm1) * 0.55], [0, x1]], 30);
  const nf = o.fins ?? 10;
  for (let i = 0; i < nf; i++) { const x = xm0 + 14 + ((xm1 - xm0 - 40) * i) / (nf - 1); L(a, 'x', [0, y, zc], [[r * 0.95, x], [r * 1.07, x], [r * 1.07, x + 4], [r * 0.95, x + 4]], 28); }
  a.box(xm0 + (xm1 - xm0) * 0.3, y - r * 0.5, zc + r * 0.9, xm0 + (xm1 - xm0) * 0.7, y + r * 0.5, zc + r * 1.45);
  L(a, 'y', [xm0 + (xm1 - xm0) * 0.5, 0, zc + r * 1.3], [[r * 0.2, y + r * 0.5], [r * 0.2, y + r * 0.9], [0, y + r * 0.9]], 8);
  for (let i = 0; i < 4; i++) { const g = (TAU * i) / 4; a.box(xm0 + 6, y + r * 0.9 * cos(g) - 6, zc + r * 0.9 * sin(g) - 6, xm0 + 30, y + r * 0.9 * cos(g) + 6, zc + r * 0.9 * sin(g) + 6); }
  // motor feet
  for (const x of [xm0 + 30, xm1 - 40]) a.box(x, y - r * 0.9, z0 + 16, x + 22, y + r * 0.9, zc - r * 0.7);
  // eyebolt on top
  L(a, 'z', [xm0 + (xm1 - xm0) * 0.12, y, 0], [[r * 0.15, zc + r * 0.93], [r * 0.15, zc + r * 1.2]], 8);
  a.ell(xm0 + (xm1 - xm0) * 0.12, y, zc + r * 1.2, r * 0.2, r * 0.07, r * 0.2, 10, 6);
  a.rect(x0, y - r * 1.45, x1, y + r * 1.45, 'EQUIP-DETAIL'); a.circ(xv, y, r * 1.95); a.rect(xm0, y - r * 0.95, xm1, y + r * 0.95); a.circ(xv, y, r * 0.52, 'EQUIP-DETAIL'); a.line(x0, y, x1, y, 'EQUIP-DETAIL');
  return { xv, zc, ztop };
}

function boosterPump(a, name) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a;
  if (!/set/i.test(name)) {
    const r = mn(D * 0.27, W * 0.15);
    const g = endSuction(a, { x0: X0 + 6, x1: X1 - 6, y: cy, z0: Z0, r, top: Z1 - 70 });
    // discharge check valve, tee with gauge and a ball valve at the top
    const zk = g.zc + r * 2.0;
    L(a, 'z', [g.xv, cy, 0], [[r * 0.5, zk - r * 0.5], [r * 0.95, zk - r * 0.5], [r * 1.0, zk], [r * 0.95, zk + r * 0.5], [r * 0.5, zk + r * 0.5]], 20);
    pipe(a, [[g.xv, cy, Z1 - 70], [g.xv, cy, Z1 - 40], [g.xv - 90, cy, Z1 - 40]], r * 0.4, 12); gauge(a, g.xv, cy - r * 1.1, Z1 - 70, r * 0.7, cy);
    a.box(g.xv - 5, cy + 0 - 5, Z1 - 40, g.xv + 5, cy + 5, Z1); hexZ(a, g.xv - 90, cy, Z1 - 60, Z1 - 20, r * 0.6);
    a.log('Added a booster pump: end-suction volute, finned motor on a base, flanged nozzles, check valve, gauge (plan and 3D).');
    return;
  }
  // booster set: skid with two pumps and headers
  const r = D * 0.12, sk = Z0 + 56;
  a.box(X0, -D, Z0, X1, 0, Z0 + 28);
  for (const x of [X0 + 40, X1 - 40]) a.box(x - 20, -D, Z0 + 28, x + 20, 0, Z0 + 56);
  a.box(X0, -D, Z0 + 28, X1, -D + 14, Z0 + 56); a.box(X0, -14, Z0 + 28, X1, 0, Z0 + 56);
  const ys = [-D * 0.3, -D * 0.7];
  const pump = [];
  for (const y of ys) pump.push(endSuction(a, { x0: X0 + W * 0.12, x1: X1 - W * 0.24, y, z0: Z0 + 56, r, top: Z0 + H * 0.62, seg: 20, fins: 5 }));
  // suction header along y at the left, and branches
  const hx = X0 + W * 0.06, hr = r * 0.75, zs = pump[0].zc;
  V(a, hx, ys[0] - 0, zs, zs + 1, 1, 3);
  L(a, 'y', [hx, 0, zs], [[0, -D + 70], [hr, -D + 70], [hr, -50], [0, -50]], 22);
  for (const y of ys) HX(a, hx, X0 + W * 0.12, y, zs, r * 0.55, 18);
  flange(a, 'y', [hx, 0, zs], -D + 60, -D + 70, hr * 1.5, hr * 1.2, 6, 5, -1);
  // discharge header across the top
  const zh = Z0 + H * 0.74;
  for (const [i, y] of ys.entries()) { const xv = pump[i].xv; V(a, xv, y, pump[i].ztop, zh, r * 0.5, 18); }
  L(a, 'y', [pump[0].xv, 0, zh], [[0, -D + 60], [r * 0.7, -D + 60], [r * 0.7, -50], [0, -50]], 22);
  for (const [i, y] of ys.entries()) { a.ell(pump[i].xv, y, zh, r * 0.75, r * 0.75, r * 0.75, 14, 8); const zk = pump[i].zc + r * 2.2; L(a, 'z', [pump[i].xv, y, 0], [[r * 0.5, zk - r * 0.5], [r * 0.9, zk - r * 0.5], [r * 0.95, zk], [r * 0.9, zk + r * 0.5], [r * 0.5, zk + r * 0.5]], 18); }
  // outlet to the right with an isolation valve and gauge, and a pressure tank
  pipe(a, [[pump[0].xv, -D / 2, zh], [X1 - W * 0.12, -D / 2, zh]], r * 0.6, 14);
  ballValve(a, X1 - W * 0.28, X1 - W * 0.16, -D / 2, zh, r * 0.7, true);
  gauge(a, pump[0].xv + 120, -D * 0.5 - r * 1.2, zh + 20, r * 0.9, -D * 0.5);
  L(a, 'z', [X1 - W * 0.1, -D * 0.5, 0], tankProf(W * 0.075, H * 0.55, W * 0.07, 6, Z0 + 56), 26);
  // control panel on the right end with display and keys
  a.box(X1 - W * 0.19, -D + 30, Z0 + 56, X1 - 10, -D * 0.78, Z1);
  a.box(X1 - W * 0.18, -D + 22, Z0 + H * 0.5, X1 - 20, -D + 30, Z0 + H * 0.9);
  a.box(X1 - W * 0.16, -D + 18, Z0 + H * 0.74, X1 - W * 0.06, -D + 22, Z0 + H * 0.84);
  for (let i = 0; i < 3; i++) V(a, X1 - W * 0.15 + i * 30, -D + 20, Z0 + H * 0.58, Z0 + H * 0.58 + 0.01, 0.01, 3);
  for (let i = 0; i < 3; i++) YC(a, -D + 12, -D + 22, X1 - W * 0.15 + i * 30, Z0 + H * 0.58, 10, 12);
  a.rect(X0, -D, X1, 0); a.rect(X1 - W * 0.19, -D + 30, X1 - 10, -D * 0.78, 'EQUIP-DETAIL'); a.circ(X1 - W * 0.1, -D * 0.5, W * 0.075, 'EQUIP-DETAIL');
  a.line(hx, -D + 70, hx, -50, 'EQUIP-DETAIL');
  a.log('Added a duplex booster set: skid, two pumps with headers, valves, gauge, pressure tank and control panel (plan and 3D).');
}

function inlinePump(a, name) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a, y = cy;
  const rb = mn(D * 0.36, H * 0.3), zc = Z0 + rb * 1.55;
  const fl = W * 0.12;
  // volute body with ports
  L(a, 'x', [0, y, zc], [[0, X0 + fl], [rb * 0.7, X0 + fl], [rb * 1.15, X0 + fl + W * 0.06], [rb * 1.3, cx], [rb * 1.15, X1 - fl - W * 0.06], [rb * 0.7, X1 - fl], [0, X1 - fl]], 30);
  for (const [x, s] of [[X0, 1], [X1, -1]]) { const t0 = s > 0 ? x : x - fl * 0.35, t1 = s > 0 ? x + fl * 0.35 : x; flange(a, 'x', [0, y, zc], t0, t1, rb * 1.0, rb * 0.78, 4, rb * 0.12, -s); HX(a, s > 0 ? x + fl * 0.35 : X1 - fl, s > 0 ? X0 + fl : x - fl * 0.35, y, zc, rb * 0.55, 18); }
  // motor head on top: bell, fins and capacitor/terminal box
  L(a, 'z', [cx, y, 0], [[0, zc + rb * 0.7], [rb * 0.95, zc + rb * 0.7], [rb * 1.1, zc + rb * 0.9], [rb * 1.1, zc + rb * 1.15], [rb * 0.9, zc + rb * 1.3], [0, zc + rb * 1.3]], 28);
  L(a, 'z', [cx, y, 0], [[0, zc + rb * 1.3], [rb * 0.9, zc + rb * 1.3], [rb * 0.9, Z1 - 4], [rb * 0.8, Z1 - 1], [0, Z1]], 28);
  for (let i = 0; i < 6; i++) { const z = zc + rb * 1.4 + ((Z1 - zc - rb * 1.55) * i) / 5; L(a, 'z', [cx, y, 0], [[rb * 0.9, z], [rb * 1.0, z], [rb * 1.0, z + 3], [rb * 0.9, z + 3]], 28); }
  L(a, 'z', [cx, y, 0], [[rb * 0.5, Z1 - 4], [rb * 0.5, Z1]], 12);
  a.box(cx + rb * 0.7, y - rb * 0.45, zc + rb * 1.4, cx + rb * 1.55, y + rb * 0.45, zc + rb * 2.2);
  // vent plug and nameplate
  hexZ(a, cx, y - rb * 0.0, Z1 - 3, Z1, rb * 0.25);
  a.box(cx - rb * 0.4, y - rb * 0.93, zc + rb * 1.6, cx + rb * 0.4, y - rb * 0.88, zc + rb * 2.0);
  for (let i = 0; i < 4; i++) { const g = (TAU * i) / 4 + PI / 4; V(a, cx + rb * 1.0 * cos(g), y + rb * 1.0 * sin(g), zc + rb * 0.5, zc + rb * 0.75, rb * 0.08, 6); hexZ(a, cx + rb * 1.0 * cos(g), y + rb * 1.0 * sin(g), zc + rb * 0.75, zc + rb * 0.85, rb * 0.13); }
  a.box(cx - rb * 0.05, y - rb * 1.0, zc - rb * 0.05, cx + rb * 0.05, y - rb * 0.9, zc + rb * 0.05);
  a.box(cx - W * 0.05, y + rb * 1.0, zc - rb * 1.7, cx + W * 0.05, y + rb * 1.0 + 10, zc - rb * 0.7);
  a.rect(X0, y - rb * 1.3, X1, y + rb * 1.3); a.circ(cx, y, rb * 1.1, 'EQUIP-DETAIL'); a.circ(cx, y, rb * 0.5, 'EQUIP-DETAIL'); a.line(X0, y, X1, y, 'EQUIP-DETAIL'); a.rect(cx + rb * 0.7, y - rb * 0.45, cx + rb * 1.55, y + rb * 0.45, 'EQUIP-DETAIL');
  a.log('Added an inline circulator: flanged volute, motor head with fins, terminal box and vent (plan and 3D).');
}

function sumpPump(a, name) {
  const { cx, cy, W, D, H, Z0, Z1 } = a, small = W < 330;
  const R = W * 0.47, mr = W * 0.27;
  // strainer base with slots and a foot ring
  L(a, 'z', [cx, cy, Z0], [[0, 0], [R, 0], [R, 10], [R * 0.9, 14], [R * 0.76, H * 0.2], [R * 0.5, H * 0.26], [R * 0.2, H * 0.3], [0, H * 0.3]], 36);
  for (let i = 0; i < 12; i++) { const g = (TAU * i) / 12; a.box(cx + R * 0.82 * cos(g) - 3, cy + R * 0.82 * sin(g) - 3, Z0 + 18, cx + R * 0.82 * cos(g) + 3, cy + R * 0.82 * sin(g) + 3, Z0 + H * 0.12); }
  // column in two parts joined by a collar
  V(a, cx, cy, Z0 + H * 0.3, Z0 + H * 0.6, W * 0.07, 16); L(a, 'z', [cx, cy, 0], [[W * 0.07, Z0 + H * 0.44], [W * 0.1, Z0 + H * 0.44], [W * 0.1, Z0 + H * 0.5], [W * 0.07, Z0 + H * 0.5]], 16);
  // motor housing
  L(a, 'z', [cx, cy, 0], [[0, Z0 + H * 0.58], [mr * 0.9, Z0 + H * 0.58], [mr, Z0 + H * 0.62], [mr, Z0 + H * 0.82], [mr * 0.85, Z0 + H * 0.88], [mr * 0.6, Z0 + H * 0.9], [0, Z0 + H * 0.9]], 32);
  for (let i = 0; i < 5; i++) { const z = Z0 + H * 0.64 + i * H * 0.035; L(a, 'z', [cx, cy, 0], [[mr, z], [mr * 1.07, z], [mr * 1.07, z + 4], [mr, z + 4]], 28); }
  // carrying handle and cord
  pipe(a, [[cx - mr * 0.55, cy, Z0 + H * 0.9], [cx - mr * 0.55, cy, Z0 + H * 0.97], [cx + mr * 0.55, cy, Z0 + H * 0.97], [cx + mr * 0.55, cy, Z0 + H * 0.9]], W * 0.02, 8);
  pipe(a, [[cx + mr * 0.85, cy + mr * 0.4, Z0 + H * 0.7], [cx + mr * 1.15, cy + mr * 0.4, Z0 + H * 0.66], [cx + mr * 1.15, cy + mr * 0.4, Z0 + H * 0.45]], 5, 8);
  // discharge: rises from the volute, elbows out the side with a union
  const dr = W * 0.06, dx = cx + W * 0.28;
  V(a, dx, cy - mr * 0.1, Z0 + H * 0.3, Z0 + H * 0.52, dr, 14);
  pipe(a, [[dx, cy - mr * 0.1, Z0 + H * 0.5], [dx, cy - mr * 0.1, Z0 + H * 0.66], [dx, cy - mr * 0.6 + 0, Z0 + H * 0.66]], dr, 12);
  pipe(a, [[cx + W * 0.1, cy + mr * 0.0, Z0 + H * 0.3], [cx + W * 0.1, cy, Z0 + H * 0.3 - 0], [dx, cy - mr * 0.1, Z0 + H * 0.3 + 0]], dr, 12);
  hexZ(a, dx, cy - mr * 0.1, Z0 + H * 0.44, Z0 + H * 0.5, dr * 1.4);
  // float switch: rod, bracket and ball float
  a.box(cx - W * 0.2, cy + W * 0.05, Z0 + H * 0.56, cx - W * 0.06, cy + W * 0.1, Z0 + H * 0.58);
  pipe(a, [[cx - W * 0.2, cy + W * 0.08, Z0 + H * 0.57], [cx - W * 0.3, cy + W * 0.08, Z0 + H * 0.4]], 3.5, 6);
  a.ell(cx - W * 0.31, cy + W * 0.08, Z0 + H * 0.34, W * 0.06, W * 0.06, W * 0.07, 14, 8);
  // check valve flap on the discharge
  a.box(dx - dr * 1.4, cy - mr * 0.6 - dr * 0.7, Z0 + H * 0.64, dx + dr * 1.4, cy - mr * 0.6 + dr * 0.7, Z0 + H * 0.68);
  a.circ(cx, cy, R); a.circ(cx, cy, mr, 'EQUIP-DETAIL'); a.circ(dx, cy - mr * 0.1, dr, 'EQUIP-DETAIL'); a.circ(cx - W * 0.31, cy + W * 0.08, W * 0.06, 'EQUIP-DETAIL'); a.line(cx, cy, dx, cy - mr * 0.1, 'EQUIP-HIDDEN');
  a.log('Added a pedestal sump pump: strainer base, column, finned motor housing, discharge, check flap and float (plan and 3D).');
}

// ---------- tanks ----------
function expansionTank(a) {
  const { cx, cy, W, H, Z0, Z1 } = a, r = W / 2 - 3, hb = H * 0.12;
  L(a, 'z', [cx, cy, Z0], tankProf(r, H * 0.9, r * 0.5, 10, H * 0.06), 40);
  L(a, 'z', [cx, cy, Z0], [[r * 0.95, H * 0.5], [r * 1.0, H * 0.5], [r * 1.0, H * 0.54], [r * 0.95, H * 0.54]], 40);   // weld band
  L(a, 'z', [cx, cy, Z0], [[r * 0.93, H * 0.47], [r * 1.0, H * 0.47], [r * 1.0, H * 0.5], [r * 0.93, H * 0.5]], 40);
  for (let i = 0; i < 16; i++) { const g = (TAU * i) / 16; hexZ(a, cx + r * 0.995 * cos(g), cy + r * 0.995 * sin(g), Z0 + H * 0.455, Z0 + H * 0.5, r * 0.03); }
  L(a, 'z', [cx, cy, Z0], [[r * 0.5, H * 0.06], [r * 0.5, 0], [r * 0.7, 0], [r * 0.7, 6], [r * 0.52, H * 0.04]], 30);   // stand ring
  V(a, cx, cy, Z0 + H * 0.04, Z0 + H * 0.0 + H * 0.06, r * 0.42, 24);
  // bottom connection: nipple, hex and cap
  const zc = Z0 + H * 0.96;
  V(a, cx, cy, Z0 + H * 0.93, Z0 + H, r * 0.2, 12);
  hexZ(a, cx, cy, Z0 + H * 0.92, Z0 + H * 0.95, r * 0.28);
  L(a, 'z', [cx, cy, 0], [[0, Z0 + H * 0.97], [r * 0.14, Z0 + H * 0.97], [r * 0.14, Z0 + H], [0, Z0 + H]], 8);
  // the tank swings: this is the tank standing on its base with the valve on top is wrong, so make the system port at the base side
  for (let i = 0; i < 3; i++) { const z = Z0 + H * 0.2 + i * 6; L(a, 'z', [cx, cy, 0], [[r * 0.2, z], [r * 0.24, z], [r * 0.24, z + 2], [r * 0.2, z + 2]], 12); }
  a.box(cx - r * 0.15, cy + r * 0.0 - 3, Z0 + H * 0.3, cx + r * 0.15, cy + 3, Z0 + H * 0.3);   // (degenerate guard)
  pipe(a, [[cx, cy, Z0 + H * 0.08], [cx, cy, Z0 + H * 0.02]], r * 0.2, 12);
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.5, 'EQUIP-HIDDEN'); a.circ(cx, cy, r * 0.2, 'EQUIP-DETAIL');
  a.log('Added an expansion tank: domed shell with weld band, stand ring, system nipple and air valve (plan and 3D).');
}

function pressureTank(a) {
  const { cx, cy, W, H, Z0, Z1 } = a, r = W / 2 - 3, foot = 50;
  L(a, 'z', [cx, cy, Z0], [[r * 0.8, 0], [r * 0.8, foot], [r * 0.7, foot + 4], [r * 0.7, 0]], 36);
  L(a, 'z', [cx, cy, Z0], tankProf(r, H - foot - 40, r * 0.5, 10, foot), 44);
  L(a, 'z', [cx, cy, Z0], [[r * 0.98, H * 0.55], [r * 1.0, H * 0.55], [r * 1.0, H * 0.58], [r * 0.98, H * 0.58]], 44);
  // water port on the lower side with a tee, gauge, relief valve and switch
  const zp = Z0 + foot + 80, xp = cx + r * 0.0;
  const yo = cy - r - 20;
  pipe(a, [[cx, cy - r * 0.85, zp], [cx, yo, zp], [cx, yo, zp + 70]], 22, 14);
  hexY(a, cy - r * 0.95, cy - r * 0.7, cx, zp, 34);
  a.ell(cx, yo, zp + 70, 28, 28, 28, 12, 7);
  V(a, cx, yo, zp + 70, zp + 130, 20, 14); hexZ(a, cx, yo, zp + 130, zp + 150, 26);
  gauge(a, cx - 70, yo - 40, zp + 120, 38, null); pipe(a, [[cx - 70, yo, zp + 120], [cx - 20, yo, zp + 120]], 6, 6);
  a.box(cx + 36, yo - 32, zp + 40, cx + 100, yo + 32, zp + 100); YC(a, yo - 40, yo - 32, cx + 68, zp + 70, 8, 8);
  V(a, cx + r * 0.6, cy + 0, Z0 + H - 55, Z0 + H, 5, 6);
  L(a, 'z', [cx, cy, 0], [[0, Z0 + H - 40], [14, Z0 + H - 40], [14, Z0 + H - 22], [18, Z0 + H - 18], [18, Z0 + H - 4], [0, Z0 + H - 0]], 14);   // air valve cap on top
  for (let i = 0; i < 3; i++) { const g = (TAU * i) / 3; a.box(cx + r * 0.88 * cos(g) - 18, cy + r * 0.88 * sin(g) - 18, Z0, cx + r * 0.88 * cos(g) + 18, cy + r * 0.88 * sin(g) + 18, Z0 + foot); }
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.8, 'EQUIP-HIDDEN'); a.circ(cx, yo, 28, 'EQUIP-DETAIL'); a.line(cx, cy - r, cx, yo, 'EQUIP-DETAIL'); a.circ(cx - 70, yo - 40, 38, 'EQUIP-DETAIL');
  a.log('Added a pressure tank: domed shell on a stand with water port, tee, gauge, relief valve and switch (plan and 3D).');
}

// ---------- hot-water storage tank / heater ----------
function waterHeater(a, name) {
  const { cx, cy, W, D, H, Z0, Z1 } = a, store = /storage/i.test(name);
  const r = W / 2 - 4, ztop = Z0 + H * (store ? 0.93 : 0.8), base = H * 0.05;
  // legs
  if (store) for (let i = 0; i < 4; i++) { const g = (TAU * i) / 4 + PI / 4; V(a, cx + r * 0.78 * cos(g), cy + r * 0.78 * sin(g), Z0, Z0 + H * 0.06, r * 0.07, 10); L(a, 'z', [cx + r * 0.78 * cos(g), cy + r * 0.78 * sin(g), 0], [[r * 0.07, Z0], [r * 0.14, Z0], [r * 0.14, Z0 + 5], [r * 0.07, Z0 + 5]], 12); }
  else L(a, 'z', [cx, cy, Z0], [[r * 0.5, 0], [r * 0.96, 0], [r * 0.99, base * 0.5], [r * 0.99, base], [r * 0.5, base]], 40);
  const zb = store ? Z0 + H * 0.06 : Z0 + base;
  L(a, 'z', [cx, cy, 0], tankProf(r, ztop - zb, r * 0.32, 8, zb), 48);
  for (const z of [zb + (ztop - zb) * 0.32, zb + (ztop - zb) * 0.7]) L(a, 'z', [cx, cy, 0], [[r * 0.99, z], [r * 1.005, z], [r * 1.005, z + 3], [r * 0.99, z + 3]], 48);
  // top fittings
  const zt = ztop + r * 0.2;
  for (const [dx, dy] of [[-r * 0.4, -r * 0.15], [r * 0.4, -r * 0.15]]) { V(a, cx + dx, cy + dy, zt - r * 0.2, zt + H * 0.025, r * 0.065, 12); hexZ(a, cx + dx, cy + dy, zt + H * 0.015, zt + H * 0.032, r * 0.095); V(a, cx + dx, cy + dy, zt + H * 0.032, zt + H * 0.05, r * 0.065, 12); }
  const ty = cy + r * 0.5;
  V(a, cx, ty, zt - r * 0.3, zt + H * 0.03, r * 0.055, 10); hexZ(a, cx, ty, zt + H * 0.02, zt + H * 0.04, r * 0.09); a.ell(cx, ty, zt + H * 0.058, r * 0.1, r * 0.1, r * 0.09, 12, 6); a.box(cx - r * 0.14, ty - 3, zt + H * 0.05, cx + r * 0.14, ty + 3, zt + H * 0.058);
  pipe(a, [[cx, ty, zt + H * 0.03], [cx + r * 0.3, ty + r * 0.1, zt + H * 0.01], [cx + r * 0.55, ty + r * 0.1, zt - r * 0.1], [cx + r * 0.55, ty + r * 0.1, Z0 + H * 0.12]], 7, 8);
  // thermostat / controls on the front, element covers or gas valve and burner door
  const fy = cy - r;
  a.box(cx - r * 0.34, fy - 24, Z0 + H * 0.15, cx + r * 0.34, fy + 6, Z0 + H * 0.3);
  L(a, 'y', [cx - r * 0.1, 0, Z0 + H * 0.22], [[r * 0.11, fy - 24], [r * 0.11, fy - 40], [r * 0.06, fy - 44], [0, fy - 44]], 16); a.box(cx + r * 0.08, fy - 32, Z0 + H * 0.19, cx + r * 0.25, fy - 24, Z0 + H * 0.25);
  a.box(cx - r * 0.5, fy - 8, Z0 + H * 0.5, cx + r * 0.5, fy + 6, Z0 + H * 0.66);
  for (const sx of [-1, 1]) for (const sz of [0.52, 0.64]) hexY(a, fy - 14, fy - 4, cx + sx * r * 0.4, Z0 + H * sz, 7);
  if (!store) a.box(cx - r * 0.28, fy - 10, Z0 + H * 0.06, cx + r * 0.28, fy + 4, Z0 + H * 0.13);
  // drain valve
  const dv = Z0 + H * (store ? 0.1 : 0.09);
  YC(a, fy - 34, fy + 8, cx + r * 0.62, dv, 9, 8); hexY(a, fy - 26, fy - 8, cx + r * 0.62, dv, 16); a.box(cx + r * 0.62 - 6, fy - 44, dv - 14, cx + r * 0.62 + 6, fy - 30, dv + 14);
  if (!store) {   // draft hood and flue rising to the top
    L(a, 'z', [cx, cy, 0], [[0, ztop - 6], [r * 0.5, ztop - 6], [r * 0.48, ztop + 4], [r * 0.3, ztop + H * 0.03], [r * 0.2, ztop + H * 0.05], [0, ztop + H * 0.05]], 28);
    V(a, cx, cy + r * 0.0, ztop + H * 0.05, Z1 - 2, r * 0.2, 22); L(a, 'z', [cx, cy, 0], [[r * 0.2, Z1 - 30], [r * 0.24, Z1 - 30], [r * 0.24, Z1 - 24], [r * 0.2, Z1 - 24]], 22);
    for (const z of [ztop + H * 0.12, ztop + H * 0.2]) L(a, 'z', [cx, cy, 0], [[r * 0.2, z], [r * 0.25, z], [r * 0.25, z + 8], [r * 0.2, z + 8]], 22);
  } else {   // hand hole and sensor wells
    for (const dz of [0.4, 0.58]) { HX(a, cx + r * 0.95, cx + r + 1, cy, Z0 + H * dz, r * 0.06, 10); hexX(a, cx + r * 0.95, cx + r + 1, cy, Z0 + H * dz, r * 0.09); }
    L(a, 'x', [0, cy + r * 0.0, Z0 + H * 0.76], [[0, cx + r * 0.99], [r * 0.16, cx + r * 0.99], [r * 0.16, cx + r + 1], [0, cx + r + 1]], 20);
    for (let i = 0; i < 6; i++) { const g = (TAU * i) / 6; hexX(a, cx + r * 0.98, cx + r + 1, cy + r * 0.2 * cos(g), Z0 + H * 0.76 + r * 0.2 * sin(g), 5); }
  }
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.9, 'EQUIP-DETAIL'); for (const dx of [-r * 0.4, r * 0.4]) a.circ(cx + dx, cy - r * 0.15, r * 0.065, 'EQUIP-DETAIL'); a.circ(cx, ty, r * 0.09, 'EQUIP-DETAIL'); a.rect(cx - r * 0.34, fy - 24, cx + r * 0.34, fy + 6, 'EQUIP-DETAIL');
  if (!store) a.circ(cx, cy, r * 0.2, 'EQUIP-DETAIL');
  a.log('Added a storage water heater: jacketed tank, top ports, T and P valve, controls, drain valve' + (store ? ' and legs' : ', draft hood and flue') + ' (plan and 3D).');
}

function tankless(a, name) {
  const { X0, X1, W, D, H, Z0, Z1, cx } = a, gas = /gas/i.test(name);
  const rr = 22;
  const rnd = (x0, y0, x1, y1) => { const p = []; const n = 6; for (const [ccx, ccy, a0] of [[x1 - rr, y1 - rr, 0], [x0 + rr, y1 - rr, 90], [x0 + rr, y0 + rr, 180], [x1 - rr, y0 + rr, 270]]) for (let i = 0; i <= n; i++) { const g = ((a0 + (90 * i) / n) * PI) / 180; p.push([ccx + rr * cos(g), ccy + rr * sin(g)]); } return p; };
  const zb = Z0 + H * 0.12, zt = Z1 - H * 0.07;
  a.prism(rnd(X0 + 4, -D, X1 - 4, -22), zb, zt);   // case
  a.box(X0 + 4, -24, zb + 6, X1 - 4, 0, zt - 6);   // back plate
  a.prism(rnd(X0 + 14, -D - 0, X1 - 14, -D + 8), zb + 6, zt - 6);
  // front cover panel with display and buttons
  a.box(X0 + 30, -D - 6, zb + H * 0.5, X1 - 30, -D + 4, zt - 30);
  a.box(X0 + W * 0.2, -D - 12, zb + H * 0.62, X0 + W * 0.58, -D - 6, zb + H * 0.77);
  for (let i = 0; i < 4; i++) { YC(a, -D - 14, -D - 6, X0 + W * 0.66 + i * W * 0.07, zb + H * 0.7, 9, 12); }
  for (let i = 0; i < 6; i++) a.box(X0 + 40 + i * 4, -D - 4, zb + 24, X0 + 42 + i * 4, -D + 2, zb + H * 0.42);   // louver ribs
  a.box(X0 + 30, -D - 4, zb + 14, X1 - 30, -D + 2, zb + 20);
  // mounting brackets
  a.box(cx - W * 0.35, -10, zb - 14, cx + W * 0.35, 0, zb); a.box(cx - W * 0.35, -10, zt, cx + W * 0.35, 0, zt + 14 > Z1 ? Z1 : zt + 14);
  // top: vent collar (gas, concentric) or conduit and junction box (electric)
  if (gas) {
    V(a, cx - W * 0.1, -D * 0.5, zt, Z1 - 2, 38, 24); V(a, cx - W * 0.1, -D * 0.5, zt, zt + 6, 52, 24);
    L(a, 'z', [cx + W * 0.2, -D * 0.5, 0], [[0, zt], [26, zt], [26, Z1 - 2], [0, Z1 - 2]], 20);
    L(a, 'z', [cx - W * 0.1, -D * 0.5, 0], [[34, Z1 - 30], [42, Z1 - 30], [42, Z1 - 24], [34, Z1 - 24]], 24);
  } else {
    a.box(cx + W * 0.1, -D * 0.7, zt, cx + W * 0.3, -D * 0.3, Z1 - 2);
    pipe(a, [[cx + W * 0.2, -D * 0.5, Z1 - 2], [cx + W * 0.2, -D * 0.5, Z1 - 0]], 14, 10);
  }
  // water and gas connections on the bottom: service valves with handles, pipe stubs, hex nuts
  const conns = gas ? [[-0.34, 'c'], [-0.12, 'h'], [0.16, 'g'], [0.36, 'g2']] : [[-0.25, 'c'], [0.0, 'h'], [0.25, 'x']];
  for (const [fx, k] of conns) {
    if (k === 'x') continue;
    const x = cx + W * fx, y = -D * 0.5, r = k === 'g' || k === 'g2' ? 18 : 14;
    if (k === 'g2') continue;
    V(a, x, y, zb - H * 0.12, zb, r, 16); hexZ(a, x, y, zb - H * 0.05, zb - H * 0.02, r * 1.5);
    V(a, x, y, Z0 + 4, zb - H * 0.12, r * 1.15, 16); a.box(x - r * 1.0, y - r * 2.4, Z0 + H * 0.045, x + r * 1.0, y - r * 1.5, Z0 + H * 0.07);
    a.ell(x, y, Z0 + H * 0.05, r * 1.3, r * 1.3, r * 1.3, 12, 6);
    a.box(x - r * 0.16, y - r * 2.6, Z0 + H * 0.04, x + r * 0.16, y - r * 1.5, Z0 + H * 0.06);
  }
  if (!gas) { const x = cx + W * 0.25, y = -D * 0.5; V(a, x, y, zb - H * 0.1, zb, 20, 18); V(a, x, y, Z0 + 4, zb - H * 0.1, 26, 18); }
  a.rect(X0 + 4, -D, X1 - 4, -22); a.rect(X0 + 4, -24, X1 - 4, 0, 'EQUIP-DETAIL'); a.rect(X0 + 30, -D - 6, X1 - 30, -D + 4, 'EQUIP-DETAIL');
  a.circ(gas ? cx - W * 0.1 : cx + W * 0.2, -D * 0.5, gas ? 38 : 14, 'EQUIP-DETAIL'); if (gas) a.circ(cx + W * 0.2, -D * 0.5, 26, 'EQUIP-DETAIL');
  a.log('Added a wall-hung tankless heater: rounded case, display and keys, brackets, service valves' + (gas ? ' and a vent collar' : ' and a junction box') + ' (plan and 3D).');
}

function filterHousing(a, name) {
  const { X0, X1, W, D, H, Z0, Z1, cx } = a, two = /2 stage/i.test(name);
  const r = W * 0.46;
  const cys = two ? [-D * 0.25, -D * 0.75] : [-D / 2];
  a.box(cx - W * 0.46, -12, Z0 + H * 0.08, cx + W * 0.46, 0, Z1 - 6);
  const zh = Z1 - H * 0.2, zs = Z0 + 4;
  for (const [i, y] of cys.entries()) {
    // sump (canister) with ribs and grip lugs
    L(a, 'z', [cx, y, 0], [[0, zs], [r * 0.7, zs], [r * 0.93, zs + 8], [r * 0.98, zs + 20], [r * 0.98, zh - 14], [r * 1.0, zh - 6], [r * 1.0, zh], [0, zh]], 30);
    for (const z of [zs + 30, zs + (zh - zs) * 0.4, zs + (zh - zs) * 0.7]) L(a, 'z', [cx, y, 0], [[r * 0.97, z], [r * 1.02, z], [r * 1.02, z + 3], [r * 0.97, z + 3]], 30);
    for (let k = 0; k < 6; k++) { const g = (TAU * k) / 6; a.box(cx + r * 0.98 * cos(g) - 3, y + r * 0.98 * sin(g) - 3, zs + 14, cx + r * 1.05 * cos(g) + 3, y + r * 1.05 * sin(g) + 3, zs + 40); }
    // head with ports, pressure relief button and bracket
    L(a, 'z', [cx, y, 0], [[0, zh], [r * 1.05, zh], [r * 1.05, zh + H * 0.1], [r * 0.9, zh + H * 0.14], [0, zh + H * 0.14]], 30);
    const zp = zh + H * 0.07;
    HX(a, X0 + 2, X1 - 2, y, zp, r * 0.26, 14); hexX(a, X0 + 2, X0 + W * 0.14, y, zp, r * 0.4); hexX(a, X1 - W * 0.14, X1 - 2, y, zp, r * 0.4);
    V(a, cx, y, zh + H * 0.14, zh + H * 0.16, r * 0.3, 14); V(a, cx, y, zh + H * 0.16, zh + H * 0.18, r * 0.16, 12);
    a.box(cx - r * 0.5, y + r * 0.95, zh, cx + r * 0.5, y + r * 1.0, zh + H * 0.14);
    a.circ(cx, y, r); a.circ(cx, y, r * 0.3, 'EQUIP-DETAIL');
  }
  if (two) { YC(a, cys[1], cys[0], cx, zh + H * 0.07, r * 0.2, 12); }
  a.rect(cx - W * 0.46, -12, cx + W * 0.46, 0, 'EQUIP-DETAIL');
  a.log('Added a filter housing: sump with ribs and grip lugs, ported head, relief button and wall bracket' + (two ? ' (two canisters)' : '') + ' (plan and 3D).');
}

function softener(a, name) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a, big = W > 560;
  const rr = W * 0.22, bx = X0 + W * 0.28, by = -D * 0.3, bby = -D * 0.66;
  // resin tank with domed ends and a base ring
  const rh = H * 0.82;
  L(a, 'z', [bx, by, 0], tankProf(rr, rh, rr * 0.45, 8, Z0 + 14), 36);
  L(a, 'z', [bx, by, 0], [[rr * 0.7, Z0], [rr * 0.7, Z0 + 14], [rr * 0.45, Z0 + 14], [rr * 0.45, Z0]], 30);
  L(a, 'z', [bx, by, 0], [[rr * 0.98, Z0 + 14 + rh * 0.4], [rr * 1.0, Z0 + 14 + rh * 0.4], [rr * 1.0, Z0 + 14 + rh * 0.4 + 3], [rr * 0.98, Z0 + 14 + rh * 0.4 + 3]], 36);
  // control valve head
  const zv = Z0 + 14 + rh, hz = Z1 - 2;
  V(a, bx, by, zv - 10, zv + H * 0.02, rr * 0.55, 24);
  L(a, 'z', [bx, by, 0], [[0, zv + H * 0.02], [rr * 0.92, zv + H * 0.02], [rr * 1.0, zv + H * 0.05], [rr * 1.0, hz - H * 0.04], [rr * 0.9, hz - H * 0.015], [0, hz]], 32);
  const dy = by - rr * 0.98;
  a.box(bx - rr * 0.55, dy - 6, zv + H * 0.06, bx + rr * 0.55, dy + 10, hz - H * 0.07);
  a.box(bx - rr * 0.4, dy - 12, hz - H * 0.15, bx + rr * 0.4, dy - 4, hz - H * 0.09);
  for (let i = 0; i < 3; i++) YC(a, dy - 13, dy - 4, bx - rr * 0.3 + i * rr * 0.3, zv + H * 0.085, 6, 10);
  // bypass: two pipes with a valve to the right
  const yb = by + rr * 0.3;
  for (const dyy of [-rr * 0.22, rr * 0.22]) { pipe(a, [[bx, by + dyy, zv + H * 0.0], [bx, by + dyy, zv + H * 0.012]], 14, 10); }
  pipe(a, [[bx + rr * 0.9, by - rr * 0.22, zv + H * 0.035], [bx + rr * 1.5, by - rr * 0.22, zv + H * 0.035], [bx + rr * 1.5, by - rr * 0.22, zv + H * 0.06]], 15, 12);
  pipe(a, [[bx + rr * 0.9, by + rr * 0.22, zv + H * 0.035], [bx + rr * 1.7, by + rr * 0.22, zv + H * 0.035]], 15, 12);
  V(a, bx + rr * 1.3, by, zv + H * 0.035, zv + H * 0.095, 7, 8); a.box(bx + rr * 1.3 - 24, by - 6, zv + H * 0.095, bx + rr * 1.3 + 24, by + 6, zv + H * 0.11);
  hexX(a, bx + rr * 1.0, bx + rr * 1.12, by - rr * 0.22, zv + H * 0.035, 24); hexX(a, bx + rr * 1.0, bx + rr * 1.12, by + rr * 0.22, zv + H * 0.035, 24);
  // brine tank
  const tx = X1 - W * 0.27, tr = W * 0.25, th = H * 0.58;
  L(a, 'z', [tx, bby, 0], [[0, Z0], [tr * 0.9, Z0], [tr, Z0 + 8], [tr, Z0 + th - 20], [tr * 0.97, Z0 + th - 6], [tr * 0.97, Z0 + th], [0, Z0 + th]], 36);
  L(a, 'z', [tx, bby, 0], [[0, Z0 + th], [tr * 1.02, Z0 + th], [tr * 1.02, Z0 + th + 24], [tr * 0.95, Z0 + th + 30], [tr * 0.5, Z0 + th + 36], [0, Z0 + th + 36]], 36);
  L(a, 'z', [tx, bby, 0], [[tr * 0.72, Z0 + th + 36], [tr * 0.72, Z0 + th + 44], [tr * 0.64, Z0 + th + 44], [tr * 0.64, Z0 + th + 36]], 30);
  L(a, 'z', [tx + tr * 0.3, bby, 0], [[0, Z0 + th + 36], [tr * 0.18, Z0 + th + 36], [tr * 0.18, Z0 + th + 60], [0, Z0 + th + 62]], 16);   // brine well cap
  for (const z of [Z0 + 40, Z0 + th * 0.5]) L(a, 'z', [tx, bby, 0], [[tr, z], [tr * 1.02, z], [tr * 1.02, z + 4], [tr, z + 4]], 36);
  // overflow fitting and brine line
  YC(a, bby + tr * 0.98, bby + tr * 1.0, tx + tr * 0.5, Z0 + th * 0.86, 16, 10); hexY(a, bby + tr * 0.96, bby + tr * 1.0, tx + tr * 0.5, Z0 + th * 0.86, 22);
  pipe(a, [[tx - tr * 0.5, bby, Z0 + th + 36], [tx - tr * 0.5, bby, Z0 + th + 56], [bx + rr * 0.5, bby - rr * 0.1, Z0 + th + 56], [bx + rr * 0.5, by - rr * 0.1, Z0 + th + 56], [bx + rr * 0.5, by - rr * 0.1, zv + H * 0.0], [bx + rr * 0.5, by - rr * 0.1, zv + H * 0.02]], 5, 8);
  // drain hose
  pipe(a, [[bx - rr * 0.5, by + rr * 0.9, zv + H * 0.02], [bx - rr * 0.9, by + rr * 0.9, zv + H * 0.02], [bx - rr * 0.9, by + rr * 0.95, Z0 + 6]], 7, 8);
  a.circ(bx, by, rr); a.circ(bx, by, rr * 0.5, 'EQUIP-DETAIL'); a.circ(tx, bby, tr); a.circ(tx, bby, tr * 0.72, 'EQUIP-DETAIL'); a.circ(tx + tr * 0.3, bby, tr * 0.18, 'EQUIP-DETAIL'); a.rect(X0, cy - D / 2, X1, cy + D / 2, 'EQUIP-HIDDEN');
  a.line(bx + rr * 0.5, by - rr * 0.1, tx - tr * 0.5, bby, 'EQUIP-DETAIL');
  a.log('Added a softener: resin tank with control head, bypass valve, brine tank with lid and well, and brine line (plan and 3D).');
}

function tankInterceptor(a, name) {
  const { X0, X1, W, D, H, Z0, Z1, cx, cy } = a, trap = /trap/i.test(name);
  const wl = trap ? 18 : 28, tt = Z1 - H * (trap ? 0.1 : 0.08);
  a.box(X0, -D, Z0, X1, 0, tt);
  // ribs and feet
  const nr = trap ? 4 : 7;
  for (let i = 0; i < nr; i++) { const x = X0 + (W * (i + 0.5)) / nr; a.box(x - 8, -D - 8, Z0 + 6, x + 8, -D, tt - 6); a.box(x - 8, 0, Z0 + 6, x + 8, 8 - 8, tt - 6); a.line(x, -D, x, -D - 8, 'EQUIP-DETAIL'); }
  a.box(X0 - 0, -D, Z0, X1, -D + 6, Z0 + 12);
  // front: stiffener bands, a bolted access panel, sample/drain port with a tee handle, nameplate and lifting lugs
  for (const z of [Z0 + H * 0.3, Z0 + H * 0.66]) a.box(X0 - 4, -D - 8, z, X1 + 4, -D, z + 14);
  const pw = W * (trap ? 0.3 : 0.22);
  a.box(cx - pw, -D - 14, Z0 + H * 0.36, cx + pw, -D - 8, Z0 + H * 0.6); a.frame(cx - pw + 12, Z0 + H * 0.36 + 12, cx + pw - 12, Z0 + H * 0.6 - 12, -D - 20, -D - 14, 10);
  for (let i = 0; i <= 4; i++) for (const z of [Z0 + H * 0.38, Z0 + H * 0.58]) { hexY(a, -D - 20, -D - 14, cx - pw + 24 + ((2 * pw - 48) * i) / 4, z, 6); }
  const dz = Z0 + H * 0.12, dxp = X0 + W * 0.14;
  YC(a, -D - 40, -D, dxp, dz, 16, 14); hexY(a, -D - 46, -D - 36, dxp, dz, 22); a.box(dxp - 30, -D - 52, dz - 5, dxp + 30, -D - 44, dz + 5);
  a.box(X1 - W * 0.22, -D - 10, Z0 + H * 0.2, X1 - W * 0.08, -D - 4, Z0 + H * 0.3);
  for (const x of [X0 + 36, X1 - 36]) { a.box(x - 24, -D / 2 - 8, tt, x + 24, -D / 2 + 8, tt + 34); a.box(x - 24, -D / 2 - 8, tt + 34, x + 24, -D / 2 + 8, tt + 40); }
  // lid frame and bolts around it
  const lm = trap ? 40 : 60;
  a.box(X0 + lm - 10, -D + lm - 10, tt, X1 - lm + 10, -lm + 10, tt + 14);
  a.box(X0 + lm, -D + lm, tt + 14, X1 - lm, -lm, Z1 - H * 0.04);
  const nb = trap ? 4 : 7;
  for (let i = 0; i < nb; i++) { const x = X0 + lm + ((W - 2 * lm) * (i + 0.5)) / nb; for (const y of [-D + lm - 4, -lm + 4]) { hexZ(a, x, y, tt + 14, tt + 26, 8); a.circ(x, y, 8, 'EQUIP-DETAIL'); } }
  for (const x of [X0 + lm - 4, X1 - lm + 4]) for (const y of [-D / 2]) { hexZ(a, x, y, tt + 14, tt + 26, 8); }
  // lid handle bars
  a.box(cx - 60, -D / 2 - 5, Z1 - H * 0.04, cx + 60, -D / 2 + 5, Z1 - H * 0.04 + 10);
  // inlet and outlet ports with flanges on opposite ends
  const pr = trap ? 38 : 52, zi = Z0 + H * 0.74;
  for (const [sx, x] of [[-1, X0], [1, X1]]) {
    HX(a, sx < 0 ? x - 0 : x, sx < 0 ? x + 30 : x - 30, -D / 2, zi - (sx > 0 ? 40 : 0), pr, 20);
    L(a, 'x', [0, -D / 2, zi - (sx > 0 ? 40 : 0)], [[pr, sx < 0 ? x : x], [pr * 1.45, sx < 0 ? x : x], [pr * 1.45, sx < 0 ? x + 14 : x - 14], [pr, sx < 0 ? x + 14 : x - 14]], 24);
    for (let i = 0; i < 6; i++) { const g = (TAU * i) / 6; hexX(a, sx < 0 ? x + 14 : x - 22, sx < 0 ? x + 22 : x - 14, -D / 2 + pr * 1.2 * cos(g), zi - (sx > 0 ? 40 : 0) + pr * 1.2 * sin(g), 8); }
  }
  // flow control and vent
  V(a, cx - W * 0.25, -D * 0.5, tt + 14, Z1 - 2, trap ? 22 : 32, 16); hexZ(a, cx - W * 0.25, -D * 0.5, Z1 - 24, Z1 - 4, trap ? 28 : 38);
  if (trap) { L(a, 'z', [cx + W * 0.25, -D * 0.5, 0], [[0, tt + 14], [34, tt + 14], [34, tt + 40], [0, tt + 46]], 20); }
  else { pipe(a, [[X1 - 90, -D + 80, tt + 14], [X1 - 90, -D + 80, Z1 - 18], [X1 - 130, -D + 80, Z1 - 4]], 22, 12); L(a, 'z', [X1 - 140, -D + 80, 0], [[0, Z1 - 12], [32, Z1 - 12], [20, Z1], [0, Z1]], 18); }
  a.rect(X0, -D, X1, 0); a.rect(X0 + lm, -D + lm, X1 - lm, -lm, 'EQUIP-DETAIL'); a.line(cx - W * 0.2, -D, cx - W * 0.2, 0, 'EQUIP-HIDDEN'); a.line(cx + W * 0.1, -D, cx + W * 0.1, 0, 'EQUIP-HIDDEN');
  a.circ(cx - W * 0.25, -D * 0.5, trap ? 22 : 32, 'EQUIP-DETAIL'); a.circ(X0 + 10, -D / 2, pr, 'EQUIP-DETAIL'); a.circ(X1 - 10, -D / 2, pr, 'EQUIP-DETAIL');
  a.log('Added a grease ' + (trap ? 'trap' : 'interceptor') + ': tank with ribs, bolted lid, flanged inlet and outlet, flow control and vent (plan and 3D).');
}

function sewageEjector(a) {
  const { cx, cy, W, D, H, Z0, Z1 } = a, r = W / 2 - 6, th = H * 0.8;
  L(a, 'z', [cx, cy, Z0], [[0, 0], [r * 0.92, 0], [r, 8], [r, th - 30], [r * 1.03, th - 10], [r * 1.05, th - 4], [r * 1.05, th + 24], [r, th + 30], [r * 0.8, th + 34], [0, th + 34]], 44);
  L(a, 'z', [cx, cy, Z0], [[r * 1.0, th * 0.4], [r * 1.02, th * 0.4], [r * 1.02, th * 0.4 + 4], [r * 1.0, th * 0.4 + 4]], 44);
  for (let i = 0; i < 10; i++) { const g = (TAU * i) / 10 + 0.15; hexZ(a, cx + r * 0.94 * cos(g), cy + r * 0.94 * sin(g), Z0 + th + 24, Z0 + th + 36, 9); }
  // inlet hub on the side with a grommet, vent pipe, discharge with check and gate valve, cable gland and junction box
  YC(a, cy - r - 24, cy - r * 0.9, cx + r * 0.3, Z0 + H * 0.5, 56, 22); L(a, 'y', [cx + r * 0.3, 0, Z0 + H * 0.5], [[56, cy - r - 24], [64, cy - r - 24], [64, cy - r - 12], [56, cy - r - 12]], 22);
  pipe(a, [[cx - r * 0.55, cy, Z0 + th + 34], [cx - r * 0.55, cy, Z0 + H * 0.93], [cx - r * 0.1, cy, Z0 + H * 0.93]], 26, 14);
  pipe(a, [[cx - r * 0.1, cy, Z0 + H * 0.93], [cx + r * 0.4, cy, Z0 + H * 0.93]], 26, 14); hexZ(a, cx - r * 0.55, cy, Z0 + th + 34, Z0 + th + 48, 36);
  pipe(a, [[cx + r * 0.55, cy, Z0 + th + 34], [cx + r * 0.55, cy, Z0 + H * 0.88], [cx + r * 0.9, cy, Z0 + H * 0.88], [cx + r * 0.9, cy, Z0 + H * 0.55]], 24, 14);
  L(a, 'z', [cx + r * 0.9, cy, 0], [[24, Z0 + H * 0.64], [38, Z0 + H * 0.64], [40, Z0 + H * 0.67], [38, Z0 + H * 0.7], [24, Z0 + H * 0.7]], 18);
  a.box(cx + r * 0.9 - 8, cy - 42, Z0 + H * 0.7, cx + r * 0.9 + 8, cy + 42, Z0 + H * 0.73);
  ballValve(a, cx + r * 0.72, cx + r * 1.05, cy, Z0 + H * 0.88, 24, false);
  V(a, cx + r * 0.9, cy, Z0 + H * 0.55 - 0, Z0 + H * 0.55 + 2, 1, 3);
  V(a, cx - r * 0.2, cy + r * 0.6, Z0 + th + 34, Z0 + th + 70, 12, 10); a.box(cx - r * 0.2 - 34, cy + r * 0.6 - 30, Z0 + th + 70, cx - r * 0.2 + 34, cy + r * 0.6 + 30, Z0 + th + 130);
  a.circ(cx, cy, r); a.circ(cx, cy, r * 0.8, 'EQUIP-HIDDEN'); a.circ(cx - r * 0.55, cy, 26, 'EQUIP-DETAIL'); a.circ(cx + r * 0.55, cy, 24, 'EQUIP-DETAIL'); a.circ(cx + r * 0.3, cy - r, 56, 'EQUIP-DETAIL'); a.rect(cx - r * 0.2 - 34, cy + r * 0.6 - 30, cx - r * 0.2 + 34, cy + r * 0.6 + 30, 'EQUIP-DETAIL');
  a.log('Added a sewage ejector: bolted basin lid, inlet hub, vent, discharge with check and shutoff valve, junction box (plan and 3D).');
}

// The exact names this file covers (the plumb2 slice): a pattern only ever matches one of them, never another slice's item.
const MINE = new Set([
 "Generic vessel washbasin, 16 in",
 "Generic wall-hung lavatory",
 "Generic wall-hung urinal",
 "Generic wall-hung urinal, flush valve",
 "Generic wall-hung utility sink",
 "Generic whirlpool tub, 60 in",
 "Generic widespread lavatory faucet",
 "Generic backflow preventer",
 "Generic backflow preventer, 3/4 in",
 "Generic backflow prevention assembly, 1 in",
 "Generic booster pump",
 "Generic booster pump set, 3 hp",
 "Generic circulating pump",
 "Generic expansion tank, 5 gal",
 "Generic eyewash station, wall",
 "Generic fire sprinkler riser",
 "Generic floor cleanout",
 "Generic floor cleanout, 4 in",
 "Generic gas meter, residential",
 "Generic gas regulator, residential",
 "Generic grease interceptor, 100 gal",
 "Generic grease trap, 50 lb",
 "Generic hose bibb, wall",
 "Generic hot water recirculation pump",
 "Generic hot water storage tank, 80 gal",
 "Generic mixing valve, thermostatic",
 "Generic pressure reducing valve, 1 in",
 "Generic pressure tank, 20 gal",
 "Generic recirculation pump, inline",
 "Generic roof vent cap, 3 in",
 "Generic sewage ejector",
 "Generic storm drain inlet",
 "Generic sump pump",
 "Generic sump pump, 1/2 hp",
 "Generic tankless water heater",
 "Generic tankless water heater, gas",
 "Generic water filter housing, 10 in",
 "Generic water filter housing, 2 stage",
 "Generic water heater, 40 gal tank",
 "Generic water meter, 1 in",
 "Generic water softener, 30k grain",
 "Generic water softener, 48000 grain"
]);
const only = (re) => ({ test: (n) => MINE.has(n) && re.test(n) });

const TABLE = [
  [/vessel washbasin/i, (a) => vessel(a)],
  [/wall-hung lavatory/i, (a) => lavatory(a)],
  [/wall-hung urinal/i, (a, n) => urinal(a, n)],
  [/wall-hung utility sink/i, (a) => utilitySink(a)],
  [/whirlpool tub/i, (a) => whirlpool(a)],
  [/widespread lavatory faucet/i, (a) => widespread(a)],
  [/backflow/i, (a, n) => backflow(a, n)],
  [/booster pump/i, (a, n) => boosterPump(a, n)],
  [/circulating pump|recirculation pump/i, (a, n) => inlinePump(a, n)],
  [/expansion tank/i, (a) => expansionTank(a)],
  [/pressure tank/i, (a) => pressureTank(a)],
  [/eyewash station/i, (a) => eyewash(a)],
  [/sprinkler riser/i, (a) => riser(a)],
  [/floor cleanout/i, (a, n) => cleanout(a, n)],
  [/gas meter/i, (a) => gasMeter(a)],
  [/gas regulator/i, (a) => gasRegulator(a)],
  [/grease (interceptor|trap)/i, (a, n) => tankInterceptor(a, n)],
  [/hose bibb/i, (a) => hoseBibb(a)],
  [/hot water storage tank/i, (a, n) => waterHeater(a, 'storage ' + n)],
  [/water heater, 40 gal/i, (a, n) => waterHeater(a, n)],
  [/mixing valve/i, (a) => mixingValve(a)],
  [/pressure reducing valve/i, (a) => prv(a)],
  [/roof vent cap/i, (a) => roofVent(a)],
  [/sewage ejector/i, (a) => sewageEjector(a)],
  [/storm drain inlet/i, (a) => stormInlet(a)],
  [/sump pump/i, (a, n) => sumpPump(a, n)],
  [/tankless water heater/i, (a, n) => tankless(a, n)],
  [/water filter housing/i, (a, n) => filterHousing(a, n)],
  [/water meter/i, (a) => waterMeter(a)],
  [/water softener/i, (a, n) => softener(a, n)],
];
export default TABLE.map(([re, fn]) => [only(re), fn]);
