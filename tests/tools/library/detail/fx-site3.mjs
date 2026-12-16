/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fx-site3.mjs - real 3D and plan for the site3 slice of the box fix (2026-12-16): helipads, lawn, light poles, litter bin, loading dock, planter,
 * manhole cover, mine buildings, portals, magazines, floodlight skids, berms, haul-road signs, headframes, stockpiles, dump ramps, weighbridges,
 * monument sign, one-way / parking signs and ornamental iron fence. One builder per type, sized from the body box. Original geometry.
 */
const mn = Math.min, mx = Math.max, PI = Math.PI;
const num = (n, re, d) => { const m = re.exec(n); return m ? parseFloat(m[1]) : d; };

/** Convex polygon [[x,z],..] extruded along y between y0 and y1. */
function xz(a, pts, y0, y1) {
  const n = pts.length;
  for (let i = 1; i < n - 1; i++) {
    a.t.push([[pts[0][0], y0, pts[0][1]], [pts[i][0], y0, pts[i][1]], [pts[i + 1][0], y0, pts[i + 1][1]]]);
    a.t.push([[pts[0][0], y1, pts[0][1]], [pts[i + 1][0], y1, pts[i + 1][1]], [pts[i][0], y1, pts[i][1]]]);
  }
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** Convex polygon [[y,z],..] extruded along x between x0 and x1. */
function yz(a, pts, x0, x1) {
  const n = pts.length;
  for (let i = 1; i < n - 1; i++) {
    a.t.push([[x0, pts[0][0], pts[0][1]], [x0, pts[i + 1][0], pts[i + 1][1]], [x0, pts[i][0], pts[i][1]]]);
    a.t.push([[x1, pts[0][0], pts[0][1]], [x1, pts[i][0], pts[i][1]], [x1, pts[i + 1][0], pts[i + 1][1]]]);
  }
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a.t.push([[x0, p[0], p[1]], [x1, q[0], q[1]], [x1, p[0], p[1]]], [[x0, p[0], p[1]], [x0, q[0], q[1]], [x1, q[0], q[1]]]); }
  return a;
}
/** A flat ring (annulus) between radii r0 and r1, z0..z1, from n quads. */
function ring(a, cx, cy, r0, r1, z0, z1, n = 40) {
  for (let k = 0; k < n; k++) {
    const t0 = (k / n) * PI * 2, t1 = ((k + 1) / n) * PI * 2, c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
    a.prism([[cx + c0 * r1, cy + s0 * r1], [cx + c1 * r1, cy + s1 * r1], [cx + c1 * r0, cy + s1 * r0], [cx + c0 * r0, cy + s0 * r0]], z0, z1);
  }
  return a;
}
/** A regular polygon outline in the x-z plane. */
function ngon(cx, cz, r, n, rot = 0) { return Array.from({ length: n }, (_, i) => { const t = rot + (i / n) * PI * 2; return [cx + Math.cos(t) * r, cz + Math.sin(t) * r]; }); }
const strut = (a, p, q, r, seg = 6) => a.tube([p, q], [r, r], seg);

// ---------------------------------------------------------------- helipad
function helipad(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a;
  const tl = num(name, /(\d+(?:\.\d+)?) m touchdown/i, 15) * 1000;
  const net = mn(W * 0.08, 1600), zd = Z0 + H_(a) * 0.5, tk = 280;
  const dx0 = X0 + net, dx1 = X1 - net, dy0 = YF + net, dy1 = YB - net;
  // deck slab with a raised edge kerb
  a.box(dx0, dy0, zd - tk, dx1, dy1, zd);
  a.box(dx0, dy0, zd, dx1, dy0 + 60, zd + 60); a.box(dx0, dy1 - 60, zd, dx1, dy1, zd + 60); a.box(dx0, dy0 + 60, zd, dx0 + 60, dy1 - 60, zd + 60); a.box(dx1 - 60, dy0 + 60, zd, dx1, dy1 - 60, zd + 60);
  // steel grid under the deck: beams and columns
  const nc = mx(3, Math.round((dx1 - dx0) / 4500) + 1), bz1 = zd - tk, bz0 = bz1 - 380;
  for (let i = 0; i < nc; i++) {
    const x = dx0 + 300 + ((dx1 - dx0 - 600) * i) / (nc - 1), y = dy0 + 300 + ((dy1 - dy0 - 600) * i) / (nc - 1);
    a.box(x - 100, dy0 + 100, bz0, x + 100, dy1 - 100, bz1); a.box(dx0 + 100, y - 100, bz0 + 40, dx1 - 100, y + 100, bz1 - 40);
  }
  for (let i = 0; i < nc; i++) for (let j = 0; j < nc; j++) {
    if (i && j && i < nc - 1 && j < nc - 1 && (i + j) % 2) continue;
    const x = dx0 + 300 + ((dx1 - dx0 - 600) * i) / (nc - 1), y = dy0 + 300 + ((dy1 - dy0 - 600) * j) / (nc - 1);
    a.box(x - 140, y - 140, Z0, x + 140, y + 140, bz0); a.box(x - 220, y - 220, Z0, x + 220, y + 220, Z0 + 30);
    if (i === 0 || j === 0 || i === nc - 1 || j === nc - 1) a.circ(x, y, 140, 'EQUIP-HIDDEN');
  }
  // sloped safety nets all round
  const nz0 = zd - 60, nz1 = zd - 520, nt = 30;
  yz(a, [[dy0, nz0], [YF, nz1], [YF, nz1 + nt], [dy0, nz0 + nt]], X0, X1); yz(a, [[dy1, nz0], [YB, nz1], [YB, nz1 + nt], [dy1, nz0 + nt]], X0, X1);
  xz(a, [[dx0, nz0], [X0, nz1], [X0, nz1 + nt], [dx0, nz0 + nt]], dy0, dy1); xz(a, [[dx1, nz0], [X1, nz1], [X1, nz1 + nt], [dx1, nz0 + nt]], dy0, dy1);
  for (const x of [X0, X1]) a.box(x - 25, YF, nz1, x + 25, YB, nz1 + 70);
  for (const y of [YF, YB]) a.box(X0, y - 25, nz1, X1, y + 25, nz1 + 70);
  for (let k = 0; k <= 6; k++) { const t = k / 6; a.line(X0 + t * net, YF + t * net, X0 + t * net, YB - t * net, 'EQUIP-DETAIL'); }
  a.rect(X0, YF, X1, YB, 'EQUIP-DETAIL'); a.rect(dx0, dy0, dx1, dy1);
  // perimeter lights
  const nl = mx(8, Math.round((dx1 - dx0) / 1800));
  for (let i = 0; i <= nl; i++) {
    const t = i / nl, x = dx0 + (dx1 - dx0) * t, y = dy0 + (dy1 - dy0) * t;
    for (const [px, py] of [[x, dy0 + 150], [x, dy1 - 150], [dx0 + 150, y], [dx1 - 150, y]]) { a.cyl(px, py, zd + 60, zd + 160, 45, 8); a.circ(px, py, 45, 'EQUIP-DETAIL'); }
  }
  // touchdown circle, ring and H
  a.cyl(cx, cy, zd, zd + 8, tl / 2, 48); ring(a, cx, cy, tl / 2 - 360, tl / 2, zd + 8, zd + 20, 56); ring(a, cx, cy, tl * 0.32, tl * 0.32 + 180, zd + 8, zd + 18, 40);
  a.circ(cx, cy, tl / 2); a.circ(cx, cy, tl / 2 - 360); a.circ(cx, cy, tl * 0.32);
  const hH = tl * 0.3, hW = tl * 0.22, bt = hH * 0.17;
  a.box(cx - hW / 2, cy - hH / 2, zd + 8, cx - hW / 2 + bt, cy + hH / 2, zd + 22); a.box(cx + hW / 2 - bt, cy - hH / 2, zd + 8, cx + hW / 2, cy + hH / 2, zd + 22); a.box(cx - hW / 2, cy - bt / 2, zd + 8, cx + hW / 2, cy + bt / 2, zd + 22);
  a.rect(cx - hW / 2, cy - hH / 2, cx - hW / 2 + bt, cy + hH / 2); a.rect(cx + hW / 2 - bt, cy - hH / 2, cx + hW / 2, cy + hH / 2); a.rect(cx - hW / 2, cy - bt / 2, cx + hW / 2, cy + bt / 2);
  // maximum weight marking block
  a.box(cx - 420, dy0 + 500, zd + 8, cx + 420, dy0 + 900, zd + 18);
  // access stair on the front edge
  const sx0 = cx - 700, sx1 = cx + 700, ns = 6;
  for (let k = 0; k < ns; k++) a.box(sx0, YF + 80 + k * ((net - 120) / ns), Z0, sx1, YF + 80 + (k + 1) * ((net - 120) / ns), Z0 + ((k + 1) / ns) * (zd - Z0) * 0.7);
  a.rect(sx0, YF + 80, sx1, YF + net, 'EQUIP-DETAIL'); for (const x of [sx0, sx1 - 40]) a.box(x, YF + 60, Z0, x + 40, YF + net, Z0 + 1000);
  // foam monitor and windsock
  a.cyl(dx1 - 400, dy0 + 400, zd, zd + 700, 90, 12); a.ell(dx1 - 400, dy0 + 400, zd + 760, 140, 140, 90, 12, 6); a.circ(dx1 - 400, dy0 + 400, 140, 'EQUIP-DETAIL');
  const mx_ = dx0 + 500, my = dy1 - 500;
  a.cyl(mx_, my, zd, Z1 - 200, 40, 8); a.tube([[mx_, my, Z1 - 120], [mx_ + 650, my, Z1 - 180]], [110, 55], 10); a.circ(mx_, my, 60);
  a.log('Added the deck on its steel grid, perimeter kerb and lights, sloped safety nets, touchdown ring, H marking, stair and windsock (plan and 3D).');
}
const H_ = (a) => a.H;

// ---------------------------------------------------------------- lawn
function lawn(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const e = mn(H * 0.5, 22);
  a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.5);
  a.box(X0, YF, Z0, X1, YF + 40, Z1 * 0 + Z0 + H * 0.9); a.box(X0, YB - 40, Z0, X1, YB, Z0 + H * 0.9); a.box(X0, YF + 40, Z0, X0 + 40, YB - 40, Z0 + H * 0.9); a.box(X1 - 40, YF + 40, Z0, X1, YB - 40, Z0 + H * 0.9);
  const ns = mx(6, Math.round(W / 750));
  for (let i = 0; i < ns; i++) {
    const x0 = X0 + 40 + ((W - 80) * i) / ns, x1 = X0 + 40 + ((W - 80) * (i + 1)) / ns;
    if (i % 2 === 0) a.box(x0, YF + 40, Z0 + H * 0.5, x1, YB - 40, Z0 + H * 0.5 + e * 0.4);
    a.line(x0, YF + 40, x0, YB - 40, 'EQUIP-DETAIL');
  }
  const nx = mx(10, Math.round(W / 420)), ny = mx(10, Math.round(D / 420));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if ((i * 7 + j * 3) % 3) continue;
    const x = X0 + 120 + ((W - 240) * (i + 0.5)) / nx, y = YF + 120 + ((D - 240) * (j + 0.5)) / ny;
    a.cone(x, y, Z0 + H * 0.5, Z1, 16, 1, 5);
  }
  for (const [fx, fy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const x = X0 + W * fx, y = YF + D * fy; a.cyl(x, y, Z0 + H * 0.5, Z1 - 2, 45, 12); a.circ(x, y, 45, 'EQUIP-DETAIL'); a.circ(x, y, 400, 'EQUIP-HIDDEN'); }
  a.rect(X0, YF, X1, YB); a.rect(X0 + 40, YF + 40, X1 - 40, YB - 40, 'EQUIP-DETAIL');
  a.log('Added the turf bed with mowing stripes, edging, grass tufts and four pop-up sprinkler heads (plan and 3D).');
}

// ---------------------------------------------------------------- light poles
function lightPole(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const park = /parking/i.test(name);
  const arms = !park && W > H * 0.15;
  const bw = mn(W, D);
  const rb = mn(bw * 0.3, mx(H * 0.016, 22));
  const plH = mn(H * 0.09, 700), cov = mn(H * 0.07, 500);
  const lumH = mx(H * (arms || park ? 0.03 : 0.055), 12), zt = Z1 - lumH * 1.6;
  const pw = park ? 225 : bw / 2;
  const pw2 = park ? 225 : mn(pw, mx(rb * 3, 200));
  a.box(cx - pw2, cy - pw2, Z0, cx + pw2, cy + pw2, Z0 + plH); a.rect(cx - pw2, cy - pw2, cx + pw2, cy + pw2);
  a.cone(cx, cy, Z0 + plH, Z0 + plH + cov, rb * 1.7, rb * 1.2, 14);
  a.cyl(cx, cy, Z0 + plH + cov, Z0 + plH + cov + 25, rb * 1.9, 14);
  for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const bx = cx + dx * rb * 1.3, by = cy + dy * rb * 1.3, br = rb * 0.1 + 3; a.cyl(bx, by, Z0 + plH, Z0 + plH + cov * 0.4, br, 8); a.cyl(bx, by, Z0 + plH + cov * 0.12, Z0 + plH + cov * 0.12 + br * 1.6, br * 1.7, 6); a.cyl(bx, by, Z0 + plH + cov * 0.3, Z0 + plH + cov * 0.3 + br * 1.6, br * 1.7, 6); }
  const z0p = Z0 + plH + cov;
  { const nseg = 3; for (let k = 0; k < nseg; k++) { const t0 = k / nseg, t1 = (k + 1) / nseg; a.cone(cx, cy, z0p + (zt - z0p) * t0, z0p + (zt - z0p) * t1, rb * (1 - 0.5 * t0), rb * (1 - 0.5 * t1), park ? 12 : 16); if (k) a.cyl(cx, cy, z0p + (zt - z0p) * t0 - rb * 0.1, z0p + (zt - z0p) * t0 + rb * 0.25, rb * (1 - 0.5 * t0) * 1.08, park ? 12 : 16); } }
  a.box(cx - rb * 0.55, cy - rb * 1.05, z0p + cov * 0.9, cx + rb * 0.55, cy - rb * 0.9, z0p + cov * 0.9 + rb * 2.6);   // handhole door
  a.circ(cx, cy, rb); a.circ(cx, cy, rb * 0.5, 'EQUIP-DETAIL');
  const head = (x, L, wl, rot) => {
    a.box(x - L / 2, cy - wl / 2, zt, x + L / 2, cy + wl / 2, zt + lumH * 0.9);
    a.box(x - L / 2 + 6, cy - wl / 2 + 6, zt - lumH * 0.25, x + L / 2 - 6, cy + wl / 2 - 6, zt);
    a.box(x - L / 2 - 4, cy - wl / 2 - 4, zt + lumH * 0.9, x + L / 2 + 4, cy + wl / 2 + 4, zt + lumH * 1.2);
    a.rect(x - L / 2, cy - wl / 2, x + L / 2, cy + wl / 2, 'EQUIP-DETAIL');
    for (let k = 1; k < 5; k++) a.box(x - L / 2 + (L * k) / 5 - 3, cy - wl / 2 - 2, zt + lumH * 0.2, x - L / 2 + (L * k) / 5 + 3, cy + wl / 2 + 2, zt + lumH * 0.85);
    a.box(x - L / 2 + 8, cy - wl / 2 + 8, zt - lumH * 0.4, x + L / 2 - 8, cy + wl / 2 - 8, zt - lumH * 0.25);
  };
  if (arms) {
    const La = W / 2 - 160, lw = mn(La * 0.5, 420);
    for (const s of [-1, 1]) {
      const pts = [[cx + s * rb * 0.4, cy, zt - lumH * 1.8], [cx + s * La * 0.3, cy, zt - lumH * 0.3], [cx + s * La * 0.65, cy, zt - lumH * 0.2], [cx + s * (La - lw * 0.5), cy, zt - lumH * 0.4]];
      for (let k = 0; k < 3; k++) strut(a, pts[k], pts[k + 1], mx(rb * 0.4, 10), 8);
      for (let k = 1; k < 3; k++) a.ell(pts[k][0], pts[k][1], pts[k][2], mx(rb * 0.4, 10), mx(rb * 0.4, 10), mx(rb * 0.4, 10), 8, 5);
      head(cx + s * (La - lw * 0.1), lw * 1.6, lw * 0.7);
      a.line(cx, cy, cx + s * La, cy, 'EQUIP-DETAIL');
    }
  } else if (park) {
    for (const s of [-1, 1]) { a.box(cx + s * 15 - 15, cy - 25, zt - 90, cx + s * 110 + 15, cy + 25, zt - 40); head(cx + s * 110, 205 * 0.98, 340); }
  } else {
    a.cyl(cx, cy, zt - lumH * 0.2, zt + lumH * 0.2, rb * 0.5, 10);
    a.cone(cx, cy, zt + lumH * 0.2, zt + lumH * 1.4, mn(bw * 0.48, rb * 1.5), rb * 0.3, 14); a.cyl(cx, cy, zt - lumH * 0.35, zt + lumH * 0.2, mn(bw * 0.48, rb * 1.5), 14);
    a.circ(cx, cy, mn(bw * 0.48, rb * 1.5), 'EQUIP-DETAIL');
  }
  a.log('Added the plinth with anchor bolts, base cover, tapered pole with hand-hole and the arm-mounted or top-mounted luminaire (plan and 3D).');
}

// ---------------------------------------------------------------- litter receptacle
function litter(a) {
  const { X0, X1, YF, Z0, Z1, W, H, cx, cy } = a;
  const r = W / 2 - 8, zb = Z0 + 70, zt = Z1 - 140;
  a.circ(cx, cy, W / 2); a.circ(cx, cy, r - 30, 'EQUIP-DETAIL');
  a.cyl(cx, cy, Z0, zb, r * 0.85, 20); for (const g of [0, 1, 2, 3]) { const t = g * PI / 2 + 0.78; a.cyl(cx + Math.cos(t) * r * 0.72, cy + Math.sin(t) * r * 0.72, Z0, zb, 22, 8); }
  a.cyl(cx, cy, zb, zt, r - 14, 28);
  for (const z of [zb + 20, (zb + zt) / 2, zt - 40]) a.cyl(cx, cy, z, z + 28, r + 4, 28);
  for (let k = 0; k < 20; k++) { const t = (k / 20) * PI * 2, x = cx + Math.cos(t) * r, y = cy + Math.sin(t) * r; a.box(x - 11, y - 11, zb + 40, x + 11, y + 11, zt - 10); }
  a.cyl(cx, cy, zt, zt + 40, r + 6, 28);
  a.cone(cx, cy, zt + 40, Z1 - 20, r + 4, r * 0.62, 28);
  a.cyl(cx, cy, Z1 - 20, Z1, r * 0.64, 28);
  a.cyl(cx, cy, Z1 - 6, Z1, r * 0.44, 24);
  a.box(cx - r * 0.34, YF + 4, zt - 190, cx + r * 0.34, YF + 18, zt - 20); a.box(cx - r * 0.32, YF + 10, zt - 30, cx + r * 0.32, YF + 32, zt - 20);
  a.circ(cx, cy, r * 0.5, 'EQUIP-DETAIL'); a.circ(cx, cy, r * 0.44, 'EQUIP-DETAIL');
  a.log('Added the banded steel drum with vertical slats, domed top with opening, push flap and legs (plan and 3D).');
}

// ---------------------------------------------------------------- loading dock
function loadingDock(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a;
  const dd = D * 0.42, yd = YB - dd;
  a.outline(); a.box(X0 + 300, YF, Z0, X1 - 300, yd, Z0 + 60);
  a.box(X0 + 300, yd, Z0, X1 - 300, YB, Z1 - 12);
  a.box(X0 + 300, yd, Z1 - 12, X1 - 300, YB, Z1);
  for (const [xa, xb] of [[X0, X0 + 300], [X1 - 300, X1]]) { yz(a, [[YF + D * 0.1, Z0], [YB, Z0], [YB, Z1], [yd, Z1], [YF + D * 0.1, Z0 + 150]], xa, xb); a.rect(xa, YF + D * 0.1, xb, YB, 'EQUIP-DETAIL'); }
  const lw = 2000, lx0 = cx - lw / 2, lx1 = cx + lw / 2;
  a.box(lx0 - 40, yd + 60, Z1 - 12, lx1 + 40, yd + 100, Z1 + 0.01 - 6); const le = dd - 100; a.box(lx0, yd + 100, Z1 - 4, lx1, yd + le, Z1); a.rect(lx0, yd + 100, lx1, yd + le, 'EQUIP-DETAIL');
  for (let k = 0; k < Math.floor((le - 140) / 95); k++) a.box(lx0 + 40, yd + 140 + k * 95, Z1 - 4, lx1 - 40, yd + 140 + k * 95 + 25, Z1 - 0.5);
  yz(a, [[yd, Z1 - 20], [yd - 380, Z1 - 150], [yd - 380, Z1 - 120], [yd, Z1 - 0.01]], lx0, lx1); a.rect(lx0, yd - 380, lx1, yd, 'EQUIP-DETAIL');
  for (const x of [lx0 - 400, lx1 + 400 - 260]) { a.box(x, yd - 160, Z0 + 520, x + 260, yd, Z0 + 940); a.box(x - 20, yd - 175, Z0 + 500, x + 280, yd - 160, Z0 + 960); a.rect(x, yd - 160, x + 260, yd, 'EQUIP-DETAIL'); }
  for (const x of [cx - 1500, cx + 1500 - 130]) { a.box(x, YF + D * 0.08, Z0 + 60, x + 130, yd - 400, Z0 + 260); a.rect(x, YF + D * 0.08, x + 130, yd - 400, 'EQUIP-DETAIL'); }
  for (const x of [X0 + 600, X1 - 600]) { a.cyl(x, YF + 400, Z0 + 60, Z0 + 1050, 55, 10); a.cyl(x, YF + 400, Z0 + 700, Z0 + 780, 59, 10); a.circ(x, YF + 400, 55); }
  a.box(X0 + 340, YB - 30, Z0 + 20, X0 + 440, YB, Z1 - 40);
  for (let k = 0; k < 20; k++) { const x = X0 + 400 + ((W - 800) * k) / 19; a.box(x - 40, yd - 4, Z1 - 160, x + 40, yd, Z1 - 12); }
  for (const x of [lx0 - 400 + 130, lx1 + 400 - 130]) for (const dz of [Z0 + 600, Z0 + 860]) a.ycyl(yd - 190, yd - 175, x, dz, 22, 8);
  for (const x of [lx0 + 100, lx1 - 100]) a.ycyl(yd + 100, yd + 130, x, Z1 - 20, 40, 8);
  for (let k = 0; k < 7; k++) for (const sgn of [-1, 1]) a.box(cx + sgn * (lw / 2 + 120) - 60, yd + 200 + k * 150, Z1, cx + sgn * (lw / 2 + 120) + 60, yd + 200 + k * 150 + 70, Z1 + 0 + 0.01 * 0 + 4);
  a.log('Added the raised dock with leveler plate and lip, dock bumpers, retaining side walls, wheel guides and guard bollards (plan and 3D).');
}

// ---------------------------------------------------------------- planter
function planter(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cy } = a;
  const t = mn(70, D * 0.12), foot = mn(60, H * 0.1);
  a.outline();
  a.box(X0 + 60, YF + 40, Z0, X0 + 160, YB - 40, Z0 + foot); a.box(X1 - 160, YF + 40, Z0, X1 - 60, YB - 40, Z0 + foot);
  const zb = Z0 + foot, zr = Z1 - H * 0.1, zs = Z1 - H * 0.2;
  a.box(X0, YF, zb, X1, YF + t, zr); a.box(X0, YB - t, zb, X1, YB, zr); a.box(X0, YF + t, zb, X0 + t, YB - t, zr); a.box(X1 - t, YF + t, zb, X1, YB - t, zr);
  a.box(X0, YF + t, zb, X1, YB - t, zb + 40);
  a.box(X0 - 12, YF - 12, zr, X1 + 12, YF + t + 12, Z1 - H * 0.1 + 30); a.box(X0 - 12, YB - t - 12, zr, X1 + 12, YB + 12, zr + 30);
  a.box(X0 - 12, YF + t, zr, X0 + t + 12, YB - t, zr + 30); a.box(X1 - t - 12, YF + t, zr, X1 + 12, YB - t, zr + 30);
  for (let i = 1; i < 6; i++) { const x = X0 + (W * i) / 6; a.box(x - 6, YF - 4, zb + 120, x + 6, YF, zr - 120); }
  a.box(X0 + t, YF + t, zr - 30, X1 - t, YB - t, zs);
  a.ell(a.cx, cy, zs, (W - 2 * t) / 2 - 20, (D - 2 * t) / 2, 55, 22, 5);
  const n = mx(5, Math.round(W / 420));
  for (let i = 0; i < n; i++) {
    const x = X0 + t + 150 + ((W - 2 * t - 300) * i) / (n - 1), zz = zs + 20, hh = Z1 - zz;
    a.ell(x, cy, zz + hh * 0.45, mn(210, (D - 2 * t) * 0.45), (D - 2 * t) * 0.4, hh * 0.45, 12, 6);
    a.ell(x + 120, cy - 60, zz + hh * 0.3, 120, 110, hh * 0.3, 10, 5); a.cyl(x, cy, zz - 20, zz + hh * 0.2, 14, 6);
  }
  a.rect(X0 + t, YF + t, X1 - t, YB - t, 'EQUIP-DETAIL'); for (let i = 0; i < n; i++) a.circ(X0 + t + 150 + ((W - 2 * t - 300) * i) / (n - 1), cy, mn(190, (D - 2 * t) * 0.4), 'EQUIP-DETAIL');
  a.log('Added the walled trough with coping, panel joints, feet, soil mound and a row of shrubs (plan and 3D).');
}

// ---------------------------------------------------------------- manhole cover
function manhole(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const fr = 50, rl = 300;
  a.box(X0, YF, Z0, X1, YF + fr, Z1); a.box(X0, YB - fr, Z0, X1, YB, Z1); a.box(X0, YF + fr, Z0, X0 + fr, YB - fr, Z1); a.box(X1 - fr, YF + fr, Z0, X1, YB - fr, Z1);
  a.box(X0 + fr, YF + fr, Z0, X1 - fr, YB - fr, Z0 + H * 0.3);
  a.cyl(cx, cy, Z0, Z1 - 6, rl + 8, 40);   // seat ring
  ring(a, cx, cy, rl - 6, rl + 14, Z0 + H * 0.3, Z1 - 3, 40);
  a.cyl(cx, cy, Z0 + H * 0.3, Z1 - 3, rl - 8, 40);
  const g = 60, nk = 5;
  for (let i = -nk; i <= nk; i++) for (let j = -nk; j <= nk; j++) {
    const x = cx + i * 48, y = cy + j * 48;
    if (Math.hypot(x - cx, y - cy) > rl - 40) continue;
    a.box(x - 16, y - 16, Z1 - 3, x + 16, y + 16, Z1);
  }
  a.box(cx - rl + 40, cy - 12, Z1 - 3, cx + rl - 40, cy + 12, Z1 - 0.5);
  for (const s of [-1, 1]) a.box(cx + s * 110 - 50, cy + 150, Z1 - 3, cx + s * 110 + 50, cy + 168, Z1 - 0.2);
  for (const s of [-1, 1]) a.box(cx + s * 140 - 45, cy - 62, Z1 - 3, cx + s * 140 + 45, cy - 38, Z1 + 0.01 - 0.3);
  for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { a.cyl(X0 + 25 + (dx > 0 ? W - 50 : 0), YF + 25 + (dy > 0 ? D - 50 : 0), Z1 - 4, Z1, 12, 8); }
  a.circ(cx, cy, rl); a.circ(cx, cy, rl - 14, 'EQUIP-DETAIL'); a.rect(X0, YF, X1, YB); a.rect(X0 + fr, YF + fr, X1 - fr, YB - fr, 'EQUIP-DETAIL');
  for (let i = -nk; i <= nk; i += 2) { a.line(cx + i * 48, cy - rl + 60, cx + i * 48, cy + rl - 60, 'EQUIP-DETAIL'); }
  a.log('Added the square frame, seat ring, round lid with anti-slip studs, ribs, lifting slots and fixing bolts (plan and 3D).');
}

// ---------------------------------------------------------------- mine change building
function changeBuilding(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H } = a;
  const nm = mx(2, Math.round(W / 6000)), mw = W / nm;
  const sk = 260, wz1 = Z1 - 360, yw0 = YF + 1000;
  a.outline();
  for (let k = 0; k <= nm * 4; k++) { const x = X0 + 200 + ((W - 400) * k) / (nm * 4); a.box(x - 60, yw0, Z0 + 60, x + 60, YB, Z0 + sk); }
  a.box(X0, yw0, Z0 + sk * 0.7, X1, yw0 + 120, Z0 + sk); a.box(X0, YB - 120, Z0 + sk * 0.7, X1, YB, Z0 + sk);
  for (let i = 0; i < nm; i++) {
    const m0 = X0 + i * mw, m1 = m0 + mw;
    a.box(m0 + 15, yw0, Z0 + sk, m1 - 15, YB, wz1);
    a.rect(m0 + 15, yw0, m1 - 15, YB, 'EQUIP-DETAIL');
    for (let g = 1; g < 6; g++) { const x = m0 + (mw * g) / 6; a.box(x - 15, yw0 - 15, Z0 + sk + 40, x + 15, yw0, wz1 - 40); }
    const dx = m0 + mw * 0.2, dw = 1000;
    a.frame(dx - 70, Z0 + sk + 0.5 - 0.5 + 60, dx + dw + 70, Z0 + sk + 2200, yw0 - 70, yw0, 70); a.box(dx, yw0 - 50, Z0 + sk + 70, dx + dw, yw0 - 20, Z0 + sk + 2140);
    a.box(dx + dw - 160, yw0 - 90, Z0 + sk + 1000, dx + dw - 110, yw0 - 50, Z0 + sk + 1080);
    a.box(dx - 400, yw0 - 1000, Z0 + sk - 20, dx + dw + 400, yw0 - 70, Z0 + sk + 30);    // landing
    for (let st = 0; st < 3; st++) a.box(dx - 400 - 260 * (st + 1), yw0 - 1000, Z0, dx - 400 - 260 * st, yw0 - 300, Z0 + (sk + 30) * (1 - (st + 1) / 4));
    for (const x of [dx - 380, dx + dw + 380]) { a.cyl(x, yw0 - 980, Z0 + sk + 30, Z0 + sk + 1050, 22, 8); }
    a.box(dx - 400, yw0 - 1000, Z0 + sk + 1000, dx + dw + 400, yw0 - 975, Z0 + sk + 1050);
    a.rect(dx - 400, yw0 - 1000, dx + dw + 400, yw0, 'EQUIP-DETAIL'); a.arc(dx, yw0, dw, 270, 360);
    const wx0 = m0 + mw * 0.52, ww = mw * 0.4;
    a.frame(wx0, Z0 + sk + 1000, wx0 + ww, Z0 + sk + 2000, yw0 - 50, yw0, 60); a.box(wx0 + 60, yw0 - 22, Z0 + sk + 1060, wx0 + ww - 60, yw0 - 10, Z0 + sk + 1940); a.box(wx0 + ww / 2 - 20, yw0 - 40, Z0 + sk + 1060, wx0 + ww / 2 + 20, yw0 - 10, Z0 + sk + 1940);
    a.box(m0 + mw * 0.6, yw0 + 500, wz1 + 360 - 460, m0 + mw * 0.6 + 900, yw0 + 1300, wz1 + 280 + 0.01 + (Z1 - wz1 - 360 + 80));
  }
  yz(a, [[yw0 - 300, wz1], [YB + 0, wz1 + 100], [YB, Z1 - 330], [yw0 - 300, Z1 - 380]], X0 - 0, X1);
  a.box(X0, YB - 40, wz1 + 100, X1, YB, Z1);
  for (let g = 1; g < nm * 3; g++) { const x = X0 + (W * g) / (nm * 3); a.line(x, yw0 - 300, x, YB, 'EQUIP-DETAIL'); }
  a.box(X0 + W * 0.45, YB - 200, Z0 + sk, X0 + W * 0.45 + 140, YB, wz1);
  a.log('Added the skid frame, modular wall cabins with doors, windows, landing and steps, flat roof with AC units and the rear drain (plan and 3D).');
}

// ---------------------------------------------------------------- decline portal
function portal(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const ow = num(name, /(\d+(?:\.\d+)?) m opening/i, 6) * 1000, r = ow / 2, ht = H * 0.0 + mn(ow * 0.62, H - r - 600) ;
  const sp = ht, zc = Z0 + sp;
  const hb = YF + 600, hy = hb + 1000;   // headwall slab (front face at hb)
  const lx = cx - r, rx = cx + r;
  const hw = mx(800, (W / 2 - r) * 0.6);
  // headwall piers, arch ring, spandrel
  a.box(cx - r - hw, hb, Z0, lx, hy, Z1 - 800); a.box(rx, hb, Z0, cx + r + hw, hy, Z1 - 800);
  const n = 20, ri = r, ro = r + 700;
  for (let k = 0; k < n; k++) {
    const t0 = PI * (k / n), t1 = PI * ((k + 1) / n);
    xz(a, [[cx - Math.cos(t0) * ri, zc + Math.sin(t0) * ri], [cx - Math.cos(t1) * ri, zc + Math.sin(t1) * ri], [cx - Math.cos(t1) * ro, zc + Math.sin(t1) * ro], [cx - Math.cos(t0) * ro, zc + Math.sin(t0) * ro]], hb, hy);
  }
  a.box(cx - r - hw, hb, zc, cx + r + hw, hy, zc + 0.01);
  { const nf = 24; for (let k = 0; k < nf; k++) { const xa = cx - ro + (2 * ro * k) / nf, xb = xa + (2 * ro) / nf, xm = (xa + xb) / 2 - cx; const zt2 = zc + Math.sqrt(mx(0, ro * ro - xm * xm)); if (zt2 < Z1 - 800) a.box(xa, hb, zt2 - 40, xb, hy, Z1 - 800); } }
  a.box(cx - r - hw, hb, Z1 - 800, cx + r + hw, hy, Z1 - 600); a.box(cx - r - hw - 80, hb - 80, Z1 - 600, cx + r + hw + 80, hy + 80, Z1);
  // wing walls, splayed
  for (const s of [-1, 1]) {
    const x0 = cx + s * (r + hw), xe = s > 0 ? X1 : X0;
    a.prism([[x0, hy], [x0 + s * 600, hy], [xe, YB], [xe - s * 600, YB]], Z0, Z0 + 2600);
    a.prism([[x0, hy], [x0 + s * 600, hy], [xe, YB], [xe - s * 600, YB]], Z0 + 2600, Z0 + 2760);
    a.line(x0, hy, xe, YB); a.line(x0 + s * 600, hy, xe - s * 600, YB);
  }
  a.box(X0, YB - 100, Z0, X1, YB, Z0 + 1200);
  // tunnel lining behind the portal: rings of steel sets and the dark bore
  a.box(lx, hy, Z0, rx, YB - 2500, Z0 + 150);
  for (let k = 0; k < 6; k++) {
    const y = hy + 200 + k * ((YB - 2500 - hy - 200) / 5);
    for (let m = 0; m < 12; m++) {
      const t0 = PI * (m / 12), t1 = PI * ((m + 1) / 12);
      a.tube([[cx - Math.cos(t0) * (r - 80), y, zc + Math.sin(t0) * (r - 80)], [cx - Math.cos(t1) * (r - 80), y, zc + Math.sin(t1) * (r - 80)]], [28, 28], 6);
    }
    a.tube([[lx + 80, y, Z0 + 150], [lx + 80, y, zc]], [28, 28], 6); a.tube([[rx - 80, y, Z0 + 150], [rx - 80, y, zc]], [28, 28], 6);
  }
  yz(a, [[YB - 2600, Z0 + 150], [YB - 2500, Z0 + 150], [YB - 2500, zc + r * 0.9], [YB - 2600, zc + r * 0.9]], lx + 200, rx - 200);
  // roadway with kerbs and a ditch each side
  a.box(lx - 400, YF, Z0, lx, hb, Z0 + 180); a.box(rx, YF, Z0, rx + 400, hb, Z0 + 180); a.box(lx, YF, Z0, rx, hb, Z0 + 60);
  a.rect(X0, hb, X1, YB, 'EQUIP-DETAIL'); a.rect(cx - r - hw, hb, cx + r + hw, hy); a.arc(cx, hb, r, 0, 180); a.arc(cx, hb, ro, 0, 180, 'EQUIP-DETAIL'); a.line(lx, hb, lx, YB, 'EQUIP-HIDDEN'); a.line(rx, hb, rx, YB, 'EQUIP-HIDDEN');
  // warning light on top
  a.cyl(cx, hb + 300, Z1 - 600, Z1 - 200, 60, 8);
  a.log('Added the concrete headwall with arch ring and piers, splayed wing walls, steel sets lining the bore, the road and the warning lamp (plan and 3D).');
}

// ---------------------------------------------------------------- explosives magazine
function magazine(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const Ls = num(name, /(\d+(?:\.\d+)?) m store/i, 6) * 1000;
  const sx0 = cx - Ls / 2, sx1 = cx + Ls / 2, sy0 = YF + 1600, sy1 = YB - 1100, wz = Z0 + 3000;
  // earth berms at both ends and behind
  for (const s of [-1, 1]) { const xe = s < 0 ? X0 : X1, xs = s < 0 ? sx0 : sx1; xz(a, [[xe, Z0], [xs, Z0], [xs, wz + 400], [xs - s * 600 + (s * 0), wz + 400], [xe + (s < 0 ? 900 : -900), Z0 + 700]], YF + 1000, YB); a.line(xe, YF + 1000, xs, YF + 1000, 'EQUIP-DETAIL'); }
  yz(a, [[YB, Z0], [sy1 - 60, Z0], [sy1 - 60, wz + 400], [YB - 700, Z0 + 700]], X0, X1);
  // store: walls, floor, roof
  a.outline(); a.rect(sx0, sy0, sx1, sy1);
  a.box(sx0 - 150, sy0 - 150, Z0, sx1 + 150, sy1, Z0 + 150);
  a.box(sx0, sy0, Z0 + 150, sx1, sy1, wz);
  a.box(sx0 - 120, sy0 - 220, wz, sx1 + 120, sy1, wz + 130);
  yz(a, [[sy0 - 220, wz + 130], [sy1, wz + 130], [sy1, wz + 330], [sy0 - 220, wz + 250]], sx0 - 120, sx1 + 120);
  for (let k = 1; k < Ls / 800; k++) { const x = sx0 + k * 800; if (x < sx1 - 100) a.box(x - 12, sy0 - 12, Z0 + 250, x + 12, sy0, wz - 100); }
  // double steel door + frame
  const dw = mn(2000, Ls * 0.5);
  a.frame(cx - dw / 2 - 90, Z0 + 150, cx + dw / 2 + 90, Z0 + 150 + 2400, sy0 - 80, sy0, 90);
  for (const s of [-1, 1]) { const x0 = s < 0 ? cx - dw / 2 : cx, x1 = s < 0 ? cx : cx + dw / 2; a.box(x0 + 8, sy0 - 60, Z0 + 150, x1 - 8, sy0 - 30, Z0 + 2500); a.box(x0 + 8, sy0 - 80, Z0 + 150 + 1000, x1 - 8, sy0 - 60, Z0 + 150 + 1060); a.box(x0 + 8, sy0 - 80, Z0 + 150 + 1700, x1 - 8, sy0 - 60, Z0 + 150 + 1760); a.arc(s < 0 ? cx - dw / 2 : cx + dw / 2, sy0, dw / 2, s < 0 ? 270 : 180, s < 0 ? 360 : 270); }
  a.box(cx - 40, sy0 - 120, Z0 + 1200, cx + 40, sy0 - 60, Z0 + 1500);
  for (const z of [Z0 + 3100]) for (const s of [-1, 1]) a.box(cx + s * dw * 0.9 - 280, sy0 - 40, z - 180, cx + s * dw * 0.9 + 280, sy0, z + 100);
  // roof vents and the lightning down-conductor masts
  for (const k of [0.25, 0.75]) { const x = sx0 + Ls * k; a.cyl(x, sy1 - 700, wz + 200, wz + 700, 110, 10); a.cone(x, sy1 - 700, wz + 700, wz + 900, 200, 60, 10); a.circ(x, sy1 - 700, 110, 'EQUIP-DETAIL'); }
  for (const x of [sx0 - 300, sx1 + 300]) { a.cyl(x, sy0 + 500, Z0, Z1 - 80, 45, 8); a.cone(x, sy0 + 500, Z1 - 80, Z1, 45, 6, 8); a.circ(x, sy0 + 500, 45); a.cyl(x, sy0 + 500, Z0, Z0 + 150, 160, 10); }
  // concrete apron in front
  a.box(sx0 - 400, YF, Z0, sx1 + 400, sy0 - 150, Z0 + 100); a.rect(sx0 - 400, YF, sx1 + 400, sy0 - 150, 'EQUIP-DETAIL');
  a.log('Added the block store with sloping roof, double steel door, vents, lightning masts, earth berms on three sides and the front apron (plan and 3D).');
}

// ---------------------------------------------------------------- floodlight skid
function floodSkid(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const nl = num(name, /(\d+) lamps/i, 4), mastH = Z1 - Z0;
  const sk = 320;
  a.outline();
  for (const x of [X0 + 350, X1 - 350]) a.box(x - 100, YF + 200, Z0 + 60, x + 100, YB - 200, Z0 + sk);
  for (const y of [YF + 300, cy, YB - 300]) a.box(X0 + 200, y - 70, Z0 + 100, X1 - 200, y + 70, Z0 + sk);
  a.box(X0 + 100, YF + 100, Z0 + sk, X1 - 100, YB - 100, Z0 + sk + 70);
  // enclosure for the genset and a fuel tank under it
  a.box(X0 + 140, YF + 700, Z0 + sk + 70, X1 - 140, YB - 100, Z0 + sk + 1250);
  for (let k = 0; k < 6; k++) a.box(X0 + 200, YF + 690, Z0 + sk + 400 + k * 90, X1 - 200, YF + 700, Z0 + sk + 440 + k * 90);
  a.box(X0 + 120, YF + 690, Z0 + sk + 70, X0 + 140, YB - 100, Z0 + sk + 1250 + 0.01 - 0.01);
  a.box(X0 + 140, YF + 100, Z0 + sk + 70, X1 - 140, YF + 700, Z0 + sk + 650);
  a.ycyl(YF + 120, YF + 690, cx, Z0 + sk + 380, 200, 18);
  a.box(X0 + 300, YF + 100, Z0 + sk + 650, X1 - 300, YF + 700, Z0 + sk + 700);
  // exhaust and tow eye
  a.cyl(X1 - 300, YB - 300, Z0 + sk + 1250, Z0 + sk + 1700, 55, 8);
  a.tube([[cx, YF + 100, Z0 + 150], [cx, YF - 0, Z0 + 150]], [30, 30], 6);
  a.cyl(cx, YF + 30, Z0 + 90, Z0 + 130, 70, 12);
  // wheels and stabiliser legs
  for (const x of [X0 + 50, X1 - 50]) a.xcyl(x - 70, x + 70, cy, Z0 + 260, 260, 18);
  for (const [x, y] of [[X0 + 60, YF + 160], [X1 - 60, YF + 160], [X0 + 60, YB - 160], [X1 - 60, YB - 160]]) { a.cyl(x, y, Z0, Z0 + sk, 40, 8); a.box(x - 120, y - 120, Z0, x + 120, y + 120, Z0 + 25); a.circ(x, y, 120, 'EQUIP-DETAIL'); }
  // telescoping mast
  const mxx = cx, myy = YB - 450, zb = Z0 + sk + 70 + 1180, zt = Z1 - 1000;
  a.box(mxx - 220, myy - 220, zb - 100, mxx + 220, myy + 220, zb + 200);
  const ns = 5; for (let k = 0; k < ns; k++) { const z0 = zb + 150 + ((zt - zb - 150) * k) / ns, z1 = zb + 150 + ((zt - zb - 150) * (k + 1)) / ns + (k < ns - 1 ? 200 : 0), r = 160 - k * 22; a.cyl(mxx, myy, z0, z1, r, 14); if (k < ns - 1) a.cyl(mxx, myy, z1 - 120, z1 - 70, r + 6, 14); }
  for (const s of [-1, 1]) { strut(a, [mxx + s * 100, myy, Z0 + sk + 70 + 1180], [mxx + s * 100, myy, zb + 1600], 14, 6); }
  a.circ(mxx, myy, 160); a.circ(mxx, myy, 80, 'EQUIP-DETAIL');
  // lamp head frame with the lamps
  const fz = Z1 - 640, hw = W * 0.46, rows = 2, per = Math.ceil(nl / rows);
  a.box(mxx - hw, myy - 30, fz - 20, mxx + hw, myy + 30, fz + 40); a.box(mxx - hw, myy - 30, fz + 560, mxx + hw, myy + 30, fz + 620);
  a.box(mxx - 40, myy - 40, zt, mxx + 40, myy + 40, fz + 620);
  for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) {
    if (r * per + i >= nl) break;
    const lx = mxx - hw + 120 + ((2 * hw - 240) * (i + 0.5)) / per, lz = fz + 40 + r * 300, lw = mn(2 * hw / per - 60, 300);
    a.box(lx - lw / 2, myy - 190, lz, lx + lw / 2, myy - 30, lz + 250); a.box(lx - lw / 2 + 12, myy - 215, lz + 12, lx + lw / 2 - 12, myy - 190, lz + 238); a.box(lx - lw / 2 - 5, myy - 205, lz + 250, lx + lw / 2 + 5, myy - 30, lz + 262);
    a.rect(lx - lw / 2, myy - 215, lx + lw / 2, myy - 30, 'EQUIP-DETAIL');
  }
  a.box(X0 + 250, YF + 710, Z0 + sk + 1260 - 0, X0 + 260, YF + 720, Z0 + sk + 1250);
  a.log('Added the skid frame with wheels and stabiliser legs, the generator housing and tank, telescoping mast and the lamp head with its lamps (plan and 3D).');
}

// ---------------------------------------------------------------- haul-road safety berm
function berm(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const hb = mn(H, num(name, /(\d+(?:\.\d+)?) m high/i, 1.5) * 1000);
  const tw = mx(400, D - 2 * hb * 1.45), ym = (YF + YB) / 2;
  const ys = [YF, ym - tw / 2, ym + tw / 2, YB];
  // layered embankment: compacted fill with a rougher crest
  yz(a, [[ys[0], Z0], [ys[3], Z0], [ys[2], Z0 + hb], [ys[1], Z0 + hb]], X0, X1);
  yz(a, [[ys[0] + 150, Z0 + hb * 0.12], [ys[1] - 100, Z0 + hb * 0.78], [ys[2] + 100, Z0 + hb * 0.78], [ys[3] - 150, Z0 + hb * 0.12]], X0 - 0.0, X1);
  // a trench / drain at the toe and a haul-road edge line
  a.box(X0, YF - 0, Z0, X1, YF + 120, Z0 + 150);
  // rocks on slopes and crest
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const nr = 70;
  for (let k = 0; k < nr; k++) {
    const x = X0 + 150 + rnd() * (W - 300), t = rnd(), onFront = rnd() < 0.5;
    const yy = onFront ? ys[0] + (ys[1] - ys[0]) * t : ys[3] - (ys[3] - ys[2]) * t, zz = Z0 + hb * t;
    const rr = (110 + rnd() * 190) * hb / 1500;
    a.ell(x, yy, zz + rr * 0.1, rr * 1.2, rr, rr * 0.75, 7, 4);
  }
  for (let k = 0; k < 18; k++) { const x = X0 + 150 + rnd() * (W - 300); a.ell(x, ym + (rnd() - 0.5) * tw * 0.8, Z0 + hb, 150 + rnd() * 120, 140 + rnd() * 80, 100, 7, 4); }
  // reflective marker posts every 3 m with a band
  const np = Math.max(2, Math.round(W / 3000));
  for (let i = 0; i <= np; i++) {
    const x = X0 + 150 + ((W - 300) * i) / np;
    if (Z1 - Z0 - hb > 100) { a.cyl(x, ym, Z0 + hb, Z1, 40, 8); a.box(x - 45, ym - 45, Z1 - 350, x + 45, ym + 45, Z1 - 150); }
    else { a.cyl(x, ym, Z0 + hb - 60, Z0 + hb + 200, 40, 8); }
    a.circ(x, ym, 40, 'EQUIP-DETAIL');
  }
  a.rect(X0, YF, X1, YB); a.line(X0, ys[1], X1, ys[1], 'EQUIP-DETAIL'); a.line(X0, ys[2], X1, ys[2], 'EQUIP-DETAIL'); a.line(X0, YF + 120, X1, YF + 120, 'EQUIP-HIDDEN');
  a.log('Added the sloped fill embankment, toe drain, boulders on the slopes and crest and the reflective marker posts (plan and 3D).');
}

// ---------------------------------------------------------------- haul-road signs
function haulSign(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const tri = /give-way/i.test(name), oct = /stop/i.test(name), cir = /speed/i.test(name), multi = /multi/i.test(name);
  const sz = multi ? 900 : num(name, /(\d+(?:\.\d+)?) m\b/i, 1.2) * 1000;
  const zc = tri ? Z1 - sz * 0.52 : multi ? Z1 - 1800 : Z1 - sz * 0.6 - 150;
  const yb = YB - 40, yf = yb - 30;
  // concrete footing, base plate, two RHS posts and the cross rails
  a.box(cx - 400, cy - 250, Z0, cx + 400, cy + 250, Z0 + 250); a.rect(cx - 400, cy - 250, cx + 400, cy + 250, 'EQUIP-HIDDEN');
  const px = [cx - mn(W * 0.22, sz * 0.28), cx + mn(W * 0.22, sz * 0.28)];
  for (const x of px) { a.box(x - 120, yb - 120, Z0 + 250, x + 120, yb + 30, Z0 + 280); a.box(x - 45, yb - 100, Z0 + 280, x + 45, yb - 10, zc + (multi ? 1500 : sz * 0.4)); a.circ(x, yb - 55, 45); a.rect(x - 45, yb - 100, x + 45, yb - 10); a.box(x - 52, yb - 105, zc + (multi ? 1500 : sz * 0.4), x + 52, yb - 5, zc + (multi ? 1500 : sz * 0.4) + 20); }
  const rails = (z) => { a.box(px[0] - 40, yb - 150, z - 30, px[1] + 40, yb - 100, z + 30); };
  const face = (pts, ox, c) => {
    xz(a, pts.map((p) => [p[0] * 1.06 + cx * (1 - 1.06) + (ox || 0), (p[1] - zc) * 1.06 + zc]), yb - 150 - 24, yb - 150 + 0.01 - 0.01 + 4 - 4 + 0);
  };
  // board built up: back plate, rim, face
  const plate = (pts, i) => {
    const sc = [1.07, 1.0, 0.86][i];
    const q = pts.map((p) => [cx + (p[0] - cx) * sc, zc + (p[1] - zc) * sc]);
    xz(a, q, yb - 150 - (i === 0 ? 22 : i === 1 ? 33 : 40), yb - 150 - (i === 0 ? 0 : i === 1 ? 22 : 33));
  };
  const R = sz / 2;
  let shape;
  if (tri) { const h = sz * 0.5 * 0.0 + sz * 0.866; shape = [[cx - sz / 2, zc + h / 2], [cx + sz / 2, zc + h / 2], [cx, zc - h / 2]]; rails(zc + h * 0.1); rails(zc - h * 0.2); }
  else if (oct) { shape = ngon(cx, zc, R / Math.cos(PI / 8), 8, PI / 8); rails(zc + R * 0.5); rails(zc - R * 0.5); }
  else if (cir) { shape = ngon(cx, zc, R, 32); rails(zc + R * 0.5); rails(zc - R * 0.5); }
  else { shape = [[cx - 450, zc + 1250], [cx + 450, zc + 1250], [cx + 450, zc - 1250], [cx - 450, zc - 1250]]; rails(zc + 900); rails(zc - 900); }
  for (let i = 0; i < 3; i++) plate(shape, i);
  { const nsd = shape.length, per = 5; for (let i = 0; i < nsd; i++) { const p = shape[i], q = shape[(i + 1) % nsd]; for (let k = 0; k < per; k++) { const t = (k + 0.5) / per, bx = cx + (p[0] + (q[0] - p[0]) * t - cx) * 0.88, bz = zc + (p[1] + (q[1] - p[1]) * t - zc) * 0.88; a.ycyl(yb - 150 - 50, yb - 150 - 38, bx, bz, 14, 8); } } }
  for (const x of px) { a.ycyl(yb - 150 - 20, yb - 150 - 6, x, zc + (multi ? 900 : sz * 0.25), 16, 8); a.ycyl(yb - 150 - 20, yb - 150 - 6, x, zc - (multi ? 900 : sz * 0.25), 16, 8); }
  const fy = yb - 150 - 40, fy1 = fy - 6;
  // marking details on the face
  if (tri) { const h = sz * 0.866 * 0.5; xz(a, [[cx - sz * 0.2, zc + h * 0.34], [cx + sz * 0.2, zc + h * 0.34], [cx, zc - h * 0.45]], fy1 - 4, fy1 + 4); a.box(cx - sz * 0.02, fy1 - 4, zc - h * 0.0 + 0, cx + sz * 0.02, fy1 + 4, zc + h * 0.0 + 1); }
  if (oct) { for (const [dx, dz, w] of [[-0.3, 0, 0.14], [-0.1, 0, 0.14], [0.1, 0, 0.14], [0.3, 0, 0.14]]) a.box(cx + dx * sz - w * sz * 0.5, fy1 - 4, zc - sz * 0.12, cx + dx * sz + w * sz * 0.5, fy1 + 2, zc + sz * 0.12); }
  if (cir) { xz(a, ngon(cx, zc, R * 0.7, 28), fy1 - 5, fy1 + 1); for (const dx of [-0.2, 0.2]) a.box(cx + dx * sz - sz * 0.05, fy1 - 8, zc - sz * 0.28, cx + dx * sz + sz * 0.05, fy1 - 4, zc + sz * 0.28); a.box(cx - sz * 0.15, fy1 - 8, zc + sz * 0.2, cx + sz * 0.15, fy1 - 4, zc + sz * 0.26); a.box(cx - sz * 0.15, fy1 - 8, zc - sz * 0.02, cx + sz * 0.15, fy1 - 4, zc + sz * 0.04); }
  if (multi) { for (let k = 0; k < 3; k++) { const z = zc + 900 - k * 840; a.box(cx - 380, fy1 - 6, z - 340, cx + 380, fy1 + 2, z + 340); a.box(cx - 330, fy1 - 10, z - 290, cx + 330, fy1 - 6, z + 290); a.box(cx - 160, fy1 - 14, z - 120, cx + 160, fy1 - 10, z + 120); } }
  a.rect(cx - 400, cy - 250, cx + 400, cy + 250, 'EQUIP-HIDDEN');
  a.line(cx - sz / 2, yb - 150, cx + sz / 2, yb - 150);
  a.log('Added the concrete footing, base plates, twin steel posts, cross rails and the layered sign plate with its marking (plan and 3D).');
}

// ---------------------------------------------------------------- headframe
function headframe(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const m = (p, q, r) => strut(a, p, q, r, 6);
  const r1 = mx(90, H * 0.0045), r2 = r1 * 0.55;
  const bx0 = X0 + W * 0.12, bx1 = X1 - W * 0.12, by0 = YF + D * 0.08, by1 = YF + D * 0.58;
  const tf = 0.42, tx0 = cx - (cx - bx0) * tf, tx1 = cx + (bx1 - cx) * tf, ty0 = (by0 + by1) / 2 - (by1 - by0) / 2 * tf, ty1 = (by0 + by1) / 2 + (by1 - by0) / 2 * tf;
  const zTop = Z1 - H * 0.07, zD = Z0 + H * 0.04;
  const P = (t, c) => { const x = c[0] ? (c[0] < 0 ? bx0 + (tx0 - bx0) * t : bx1 + (tx1 - bx1) * t) : cx; const y = c[1] < 0 ? by0 + (ty0 - by0) * t : by1 + (ty1 - by1) * t; return [x, y, zD + (zTop - zD) * t]; };
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  // concrete collar and foundations
  a.box(bx0 - 600, by0 - 600, Z0, bx1 + 600, by1 + 600, zD); a.rect(bx0 - 600, by0 - 600, bx1 + 600, by1 + 600);
  a.box(cx - W * 0.1, (by0 + by1) / 2 - D * 0.08, zD, cx + W * 0.1, (by0 + by1) / 2 + D * 0.08, zD + H * 0.015); a.rect(cx - W * 0.1, (by0 + by1) / 2 - D * 0.08, cx + W * 0.1, (by0 + by1) / 2 + D * 0.08, 'EQUIP-HIDDEN');
  const nb = mx(5, Math.round(H / 3500));
  // four legs
  for (const c of C) { m(P(0, c), P(1, c), r1 * 1.3); a.box(P(0, c)[0] - 500, P(0, c)[1] - 500, zD, P(0, c)[0] + 500, P(0, c)[1] + 500, zD + 120); }
  for (const c of C) a.circ(P(0, c)[0], P(0, c)[1], r1 * 1.3);
  // bracing: rings and diagonals each bay
  for (let k = 0; k <= nb; k++) {
    const t = k / nb;
    for (let i = 0; i < 4; i++) { const p = P(t, C[i]), q = P(t, C[(i + 1) % 4]); m(p, q, r2); }
    if (k < nb) {
      const t2 = (k + 1) / nb;
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if ((k + i) % 2) m(P(t, C[i]), P(t2, C[j]), r2 * 0.8); else m(P(t, C[j]), P(t2, C[i]), r2 * 0.8); }
    }
  }
  a.rect(bx0, by0, bx1, by1, 'EQUIP-DETAIL'); a.rect(tx0, ty0, tx1, ty1, 'EQUIP-DETAIL');
  // sheave deck: platform, handrails, two sheave wheels with spokes and the machinery housing
  const dz = zTop, dx0 = tx0 - 400, dx1 = tx1 + 400, dy0 = ty0 - 400, dy1 = ty1 + 900;
  a.box(dx0, dy0, dz, dx1, dy1, dz + 80);
  for (const [px, py] of [[dx0, dy0], [dx1, dy0], [dx0, dy1], [dx1, dy1]]) a.cyl(px + (px === dx0 ? 40 : -40), py + (py === dy0 ? 40 : -40), dz + 80, dz + 1000, 22, 6);
  a.box(dx0, dy0, dz + 980, dx1, dy0 + 40, dz + 1020); a.box(dx0, dy1 - 40, dz + 980, dx1, dy1, dz + 1020); a.box(dx0, dy0, dz + 980, dx0 + 40, dy1, dz + 1020); a.box(dx1 - 40, dy0, dz + 980, dx1, dy1, dz + 1020);
  const sr = mn((tx1 - tx0) * 0.42, H * 0.04), sy = (ty0 + ty1) / 2, sz = dz + 80 + sr + 600;
  for (const sx of [cx - sr * 1.1, cx + sr * 1.1]) {
    a.xcyl(sx - 120, sx + 120, sy, sz, sr, 28); a.xcyl(sx - 180, sx + 180, sy, sz, sr * 0.12, 14); a.xcyl(sx - 160, sx + 160, sy, sz, sr + 0, 28);
    for (let k = 0; k < 8; k++) { const t = (k / 8) * PI * 2; strut(a, [sx, sy, sz], [sx, sy + Math.cos(t) * sr * 0.95, sz + Math.sin(t) * sr * 0.95], mx(sr * 0.025, 12), 5); }
    for (const sg of [-1, 1]) m([sx + sg * 120, sy - sr * 0.0, sz], [sx + sg * 200, sy, dz + 80], 40);
    a.circ(sx, sy, sr, 'EQUIP-DETAIL');
  }
  a.box(tx0 - 300, ty1 + 100, dz + 80, tx1 + 300, dy1 - 60, dz + 80 + 1700); a.rect(tx0 - 300, ty1 + 100, tx1 + 300, dy1 - 60, 'EQUIP-DETAIL');
  // backstays to the rear anchor
  const ay = YB - 400, ax = [cx - sr * 1.1, cx + sr * 1.1];
  for (const x of ax) { m([x, sy + 200, sz], [x, ay, Z0 + 300], r1 * 0.7); a.box(x - 500, ay - 500, Z0, x + 500, ay + 400, Z0 + 600); a.circ(x, ay, 400, 'EQUIP-DETAIL'); }
  for (let k = 1; k <= 4; k++) { const t = k / 5; m([ax[0], sy + 200 + (ay - sy - 200) * t, sz + (Z0 + 300 - sz) * t], [ax[1], sy + 200 + (ay - sy - 200) * t, sz + (Z0 + 300 - sz) * t], r2 * 0.8); }
  // hoist ropes and the cage hung inside
  const cageZ = zD + H * 0.4;
  for (const [x, lbl] of [[cx - sr * 1.1, 0], [cx + sr * 1.1, 1]]) {
    strut(a, [x, sy - sr, sz], [x, sy - sr, lbl ? zD + H * 0.2 + 600 : cageZ + 1500], 20, 6);
  }
  const cw = mn((tx1 - tx0) * 0.5, 1800), cy1 = sy - sr;
  a.frame(cx - sr * 1.1 - cw / 2, cageZ, cx - sr * 1.1 + cw / 2, cageZ + 1800, cy1 - cw / 2, cy1 + cw / 2, 90);
  a.box(cx - sr * 1.1 - cw / 2, cy1 - cw / 2, cageZ - 60, cx - sr * 1.1 + cw / 2, cy1 + cw / 2, cageZ); a.box(cx - sr * 1.1 - cw / 2 - 40, cy1 - cw / 2 - 40, cageZ + 1800, cx - sr * 1.1 + cw / 2 + 40, cy1 + cw / 2 + 40, cageZ + 1860);
  a.box(cx + sr * 1.1 - cw / 2, cy1 - cw / 2, zD + H * 0.2 - 100, cx + sr * 1.1 + cw / 2, cy1 + cw / 2, zD + H * 0.2 + 900); a.box(cx + sr * 1.1 - cw * 0.5 - 40, cy1 - cw / 2, zD + H * 0.2 + 900, cx + sr * 1.1 + cw * 0.5 + 40, cy1 + cw / 2, zD + H * 0.2 + 1100);
  // access ladder on the rear leg
  const lp = P(0, [1, 1]), lq = P(1, [1, 1]);
  m([lp[0] + 220, lp[1] + 240, lp[2]], [lq[0] + 220, lq[1] + 240, lq[2]], 22); m([lp[0] + 520, lp[1] + 240, lp[2]], [lq[0] + 520, lq[1] + 240, lq[2]], 22);
  a.circ(cx - sr * 1.1, sy, 160, 'EQUIP-DETAIL'); a.circ(cx + sr * 1.1, sy, 160, 'EQUIP-DETAIL'); a.line(ax[0], sy, ax[0], ay, 'EQUIP-DETAIL'); a.line(ax[1], sy, ax[1], ay, 'EQUIP-DETAIL');
  a.log('Added the tapered four-leg braced steel tower, sheave deck with two sheave wheels, hoist ropes with cage and skip, backstays, ladder and the concrete collar (plan and 3D).');
}

// ---------------------------------------------------------------- ore stockpile
function stockpile(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const R = mn(W, D) / 2, nl = 7;
  let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const rAt = (t) => R * (1 - t) ** 0.9 * 0.97 + R * 0.02;
  for (let k = 0; k < nl; k++) { const t0 = k / nl, t1 = (k + 1) / nl; a.cone(cx, cy, Z0 + H * t0, Z0 + H * t1 * 0.995, rAt(t0), rAt(t1) * 1.02, 28); }
  a.ell(cx, cy, Z1 - H * 0.04, R * 0.06, R * 0.06, H * 0.05, 8, 4);
  const lumps = Math.round(mn(90, 40 + R / 350));
  for (let k = 0; k < lumps; k++) {
    const t = Math.pow(rnd(), 0.9) * 0.9, ang = rnd() * PI * 2, rr = rAt(t) * 0.96 + 0, sz = R * (0.02 + rnd() * 0.035);
    a.ell(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr, Z0 + H * t + sz * 0.3, sz * 1.3, sz, sz * 0.8, 7, 4);
  }
  a.cyl(cx, cy, Z0, Z0 + 70, R * 1.0, 36);
  // a haul ramp scraped up the front, and a toe berm
  a.circ(cx, cy, R); for (const f of [0.75, 0.5, 0.25]) a.circ(cx, cy, R * f, 'EQUIP-DETAIL');
  a.log('Added the terraced conical heap with the ore lumps and the flat base pad, contour rings in plan (plan and 3D).');
}

// ---------------------------------------------------------------- run-of-mine dump ramp
function dumpRamp(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const yr = YF + D * 0.5, yd = YF + D * 0.72, wt = 500;
  // earth ramp with side retaining walls and a flat dump deck
  yz(a, [[YF, Z0], [yd, Z0], [yd, Z1], [yr, Z1], [YF, Z0 + 150]], X0 + wt, X1 - wt);
  for (const [xa, xb] of [[X0, X0 + wt], [X1 - wt, X1]]) { yz(a, [[YF, Z0], [yd + 200, Z0], [yd + 200, Z1 + 0], [yr, Z1 + 0], [YF, Z0 + 150]], xa, xb); a.rect(xa, YF, xb, yd + 200, 'EQUIP-DETAIL'); }
  for (const [xa, xb] of [[X0 - 0, X0 + wt], [X1 - wt, X1]]) a.box(xa - 60, yr, Z1, xb + 60, yd + 200, Z1 + 160);
  // compacted surface, haul-lane lines
  for (let k = 1; k < 5; k++) { const y = YF + (yr - YF) * (k / 5); a.box(X0 + wt + 80, y - 30, Z0 + 150 + (Z1 - Z0 - 150) * (k / 5) + 0, X1 - wt - 80, y + 30, Z0 + 150 + (Z1 - Z0 - 150) * (k / 5) + 0.01 + 10); }
  a.line(cx, YF, cx, yr, 'EQUIP-DETAIL');
  // wheel-stop windrow and concrete tipping blocks at the dump edge
  const nb = mx(3, Math.round(W / 1300));
  for (let i = 0; i < nb; i++) { const x = X0 + wt + 160 + ((W - 2 * wt - 320) * (i + 0.5)) / nb; a.box(x - mn(500, (W - 2 * wt) / nb * 0.4), yd - 500, Z1, x + mn(500, (W - 2 * wt) / nb * 0.4), yd, Z1 + 600); }
  a.rect(X0 + wt, yd - 500, X1 - wt, yd, 'EQUIP-DETAIL');
  // the ROM bin / hopper below the tip edge, with grizzly bars on top
  const hz = Z0 + 40;
  a.box(X0, yd + 200, Z0, X1, YB, hz); a.box(X0, YB - 300, Z0, X1, YB, Z1 - 200); a.box(X0, yd + 200, Z0, X0 + wt, YB, Z1 - 600); a.box(X1 - wt, yd + 200, Z0, X1, YB, Z1 - 600);
  yz(a, [[yd + 200, Z1 - 1200], [YB - 300, Z0 + 600], [YB - 300, Z0 + 700], [yd + 200, Z1 - 1100]], X0 + wt, X1 - wt);
  const gz = Z1 - 400, ng = mx(6, Math.round((W - 2 * wt) / 280));
  for (let i = 0; i <= ng; i++) { const x = X0 + wt + ((W - 2 * wt - 80) * i) / ng; a.box(x, yd + 200, gz, x + 80, YB - 300, gz + 240); }
  for (const y of [yd + 400, (yd + YB) / 2, YB - 500]) a.box(X0 + wt, y - 50, gz - 40, X1 - wt, y + 50, gz);
  a.rect(X0 + wt, yd + 200, X1 - wt, YB - 300, 'EQUIP-DETAIL'); for (let i = 1; i < ng; i += 2) a.line(X0 + wt + ((W - 2 * wt) * i) / ng, yd + 200, X0 + wt + ((W - 2 * wt) * i) / ng, YB - 300, 'EQUIP-DETAIL');
  // dust suppression pipe with nozzles
  a.xcyl(X0 + wt, X1 - wt, YB - 400, Z1 + 400, 40, 8); for (const x of [X0 + 2 * wt, cx, X1 - 2 * wt]) a.cyl(x, YB - 400, Z1 + 200, Z1 + 400, 30, 8);
  for (const x of [X0 + wt + 200, X1 - wt - 200]) a.cyl(x, YB - 400, Z1 - 200, Z1 + 400, 40, 8);
  a.outline(); a.log('Added the earth ramp with retaining walls, flat dump deck, wheel-stop blocks, the ROM bin with grizzly bars and a dust-suppression line (plan and 3D).');
}

// ---------------------------------------------------------------- weighbridge
function weighbridge(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const dl = num(name, /(\d+(?:\.\d+)?) m deck/i, 18) * 1000, dw = 3400;
  const dx0 = cx - dl / 2, dx1 = cx + dl / 2, dy0 = cy - dw / 2 - 600, dy1 = dy0 + dw;
  const zd = Z0 + 600;
  // approach slabs and pit
  a.box(X0, dy0 - 800, Z0, dx0, dy1 + 800, zd - 20); a.box(dx1, dy0 - 800, Z0, X1, dy1 + 800, zd - 20);
  yz(a, [[dy0 - 800, Z0], [dy1 + 800, Z0], [dy1 + 800, zd - 20], [dy0 - 800, zd - 20]], X0, dx0);
  a.box(dx0, dy0 - 300, Z0, dx1, dy1 + 300, Z0 + 100);
  // steel deck in modules with kerb rails
  const nm = mx(3, Math.round(dl / 3000)), mw = dl / nm;
  for (let i = 0; i < nm; i++) {
    const x0 = dx0 + i * mw + 20, x1 = dx0 + (i + 1) * mw - 20;
    a.box(x0, dy0, zd - 450, x1, dy1, zd - 20);
    a.box(x0, dy0 - 20, zd - 20, x1, dy1 + 20, zd);
    a.rect(x0, dy0, x1, dy1, 'EQUIP-DETAIL');
    for (let k = 1; k < 8; k++) a.box(x0 + 100, dy0 + (dw * k) / 8 - 10, zd, x1 - 100, dy0 + (dw * k) / 8 + 10, zd + 8);
    for (const y of [dy0 + 450, dy1 - 450]) { a.box(x0 + 200, y - 160, Z0 + 100, x0 + 520, y + 160, zd - 450); a.box(x1 - 520, y - 160, Z0 + 100, x1 - 200, y + 160, zd - 450); }
  }
  // wheel guide rails, tubular, along both sides
  const rz = zd + 380;
  for (const y of [dy0 - 150, dy1 + 150]) {
    a.box(dx0 - 600, y - 80, zd, dx1 + 600, y + 80, zd + 120);
    a.xcyl(dx0 - 600, dx1 + 600, y, rz, 40, 8);
    for (let x = dx0 - 600; x <= dx1 + 600; x += 1500) { a.cyl(x, y, zd + 120, rz, 30, 6); }
  }
  // junction box, cable duct, load-cell box
  a.box(dx1 + 100, dy1 + 350, zd, dx1 + 600, dy1 + 650, zd + 700); a.box(dx1 + 100, dy1 + 300, zd + 700, dx1 + 600, dy1 + 650, zd + 740); a.rect(dx1 + 100, dy1 + 350, dx1 + 600, dy1 + 650, 'EQUIP-DETAIL');
  a.box(dx0, dy1 + 380, zd - 100, dx1 + 100, dy1 + 460, zd - 20);
  // weigh office cabin beside the deck
  const ox0 = dx1 - 3800, ox1 = ox0 + 3000, oy0 = dy1 + 900, oy1 = oy0 + 2400;
  if (oy1 < YB + 50 && ox0 > dx0) {
    a.box(ox0, oy0, zd, ox1, oy1, zd + 2700); a.box(ox0 - 120, oy0 - 120, zd + 2700, ox1 + 120, oy1 + 120, zd + 2820);
    a.frame(ox0 + 300, zd + 900, ox0 + 1800, zd + 2000, oy0 - 60, oy0, 70); a.box(ox0 + 370, oy0 - 30, zd + 970, ox0 + 1730, oy0 - 10, zd + 1930);
    a.box(ox1 - 900, oy0 - 60, zd, ox1 - 200, oy0, zd + 2100); a.box(ox0 - 400, oy0 - 600, zd - 20, ox1 + 400, oy0 - 60, zd + 20);
    a.rect(ox0, oy0, ox1, oy1);
  }
  // boom barrier and traffic light at the entry, display pole at the exit
  const bx = dx0 - 1800, by = dy0 - 450;
  a.box(bx - 150, by - 150, zd, bx + 150, by + 150, zd + 1100); a.xcyl(bx, bx, by, zd + 1000, 1, 3);
  a.tube([[bx, by, zd + 1000], [bx, by + dw + 900, zd + 1000]], [40, 40], 8); for (let k = 0; k < 4; k++) a.box(bx - 42, by + 300 + k * 900, zd + 960, bx + 42, by + 300 + k * 900 + 450, zd + 1040);
  a.cyl(bx - 400, by - 200, zd, Z1 - 150, 55, 10); a.box(bx - 520, by - 280, Z1 - 1250, bx - 280, by - 120, Z1 - 150); for (let k = 0; k < 3; k++) a.cyl(bx - 400, by - 290, Z1 - 1100 + k * 330, Z1 - 1100 + k * 330 + 8, 85, 12);
  const ex = dx1 + 1800, ey = dy1 + 500;
  a.cyl(ex, ey, zd, Z1 - 600, 70, 10); a.box(ex - 800, ey - 120, Z1 - 1500, ex + 800, ey + 120, Z1 - 600); a.box(ex - 760, ey - 140, Z1 - 1450, ex + 760, ey - 120, Z1 - 650);
  a.circ(ex, ey, 70); a.circ(bx - 400, by - 200, 55); a.rect(bx - 150, by - 150, bx + 150, by + 150); a.line(bx, by, bx, by + dw + 900, 'EQUIP-DETAIL');
  a.rect(dx0, dy0, dx1, dy1); a.rect(X0, dy0 - 800, X1, dy1 + 800, 'EQUIP-DETAIL');
  a.log('Added the modular steel deck on load-cell pedestals, approach slabs, guide rails, junction box, weigh office, entry boom with signal and the exit display (plan and 3D).');
}

// ---------------------------------------------------------------- monument sign
function monumentSign(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const bh = H * 0.22, ph = H * 0.14, cap = 70;
  a.outline();
  a.box(X0, YF, Z0, X1, YB, Z0 + bh); a.box(X0 + 40, YF - 0, Z0 + bh * 0.5 - 8, X1 - 40, YF + 0.01, Z0 + bh * 0.5 + 8);
  for (let k = 1; k < 8; k++) { const x = X0 + (W * k) / 8; a.box(x - 6, YF - 5, Z0 + 20, x + 6, YF, Z0 + bh - 20); }
  a.box(X0 + 60, YF + 40, Z0 + bh, X1 - 60, YB - 40, Z0 + bh + 60);
  const pw = W * 0.09, z0 = Z0 + bh + 60, z1 = Z1 - cap - 40;
  for (const [xa, xb] of [[X0 + 60, X0 + 60 + pw], [X1 - 60 - pw, X1 - 60]]) {
    a.box(xa, YF + 60, z0, xb, YB - 60, z1); a.box(xa - 25, YF + 45, z1, xb + 25, YB - 45, z1 + 45); a.box(xa - 10, YF + 50, z0, xb + 10, YB - 50, z0 + 70);
    a.rect(xa, YF + 60, xb, YB - 60, 'EQUIP-DETAIL');
  }
  const sx0 = X0 + 60 + pw, sx1 = X1 - 60 - pw;
  a.box(sx0, YF + 90, z0 + 150, sx1, YB - 90, z1 - 120);
  a.frame(sx0 + 40, z0 + 190, sx1 - 40, z1 - 160, YF + 70, YF + 120, 50);
  a.box(sx0 + 90, YF + 90, z0 + 240, sx1 - 90, YF + 108, z1 - 210);
  // raised lettering bars and a logo disc
  const lz = (z0 + z1) / 2, nlet = 11;
  for (let i = 0; i < nlet; i++) { const x = sx0 + 400 + ((sx1 - sx0 - 800) * i) / (nlet - 1); a.box(x - 60, YF + 60, lz - 160, x + 60, YF + 90, lz + 160); if (i % 3 === 0) a.box(x - 90, YF + 60, lz - 40, x + 90, YF + 90, lz + 40); }
  a.xcyl(sx0 + 150, sx0 + 150, YF + 80, lz, 1, 3); a.ycyl(YF + 60, YF + 92, sx0 + 230, lz + 50, 130, 20);
  // cap stone and ground uplights
  a.box(X0 + 10, YF + 20, Z1 - cap, X1 - 10, YB - 20, Z1); a.box(X0, YF + 10, Z1 - cap, X1, YB - 10, Z1 - cap + 12);
  for (const x of [X0 + 600, cx, X1 - 600]) { a.box(x - 80, YF - 120, Z0, x + 80, YF - 10, Z0 + 90); a.ycyl(YF - 100, YF - 10, x, Z0 + 140, 40, 8); a.rect(x - 80, YF - 120, x + 80, YF - 10, 'EQUIP-DETAIL'); }
  a.rect(sx0, YF + 90, sx1, YB - 90, 'EQUIP-DETAIL');
  a.log('Added the masonry plinth, side pilasters with caps, framed sign panel with raised lettering and logo, cap stone and ground uplights (plan and 3D).');
}

// ---------------------------------------------------------------- one-way sign on post
function oneWay(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const sw = W, sh = 300, zt = Z1 - 120, zb = zt - sh, yf = cy - 22;
  a.cyl(cx, cy, Z0, Z0 + 12, 55, 14);
  a.cyl(cx, cy, Z0 + 12, Z1 - 20, 38, 12); a.cyl(cx, cy, Z1 - 20, Z1, 46, 12); a.circ(cx, cy, 38); a.circ(cx, cy, 55, 'EQUIP-DETAIL');
  a.cyl(cx, cy, Z0 + 10, Z0 + 80, 60, 12);
  // sign plate: black back, white rim and the arrow
  a.box(cx - sw / 2, yf, zb, cx + sw / 2, yf + 14, zt); a.box(cx - sw / 2 + 12, yf - 6, zb + 12, cx + sw / 2 - 12, yf, zt - 12);
  a.box(cx - sw / 2 + 30, yf - 10, zb + 30, cx + sw / 2 - 30, yf - 6, zt - 30);
  const zm = (zb + zt) / 2, as = sh * 0.14;
  a.box(cx - sw * 0.38, yf - 16, zm - as, cx + sw * 0.12, yf - 10, zm + as);
  xz(a, [[cx + sw * 0.12, zm - sh * 0.3], [cx + sw * 0.4, zm], [cx + sw * 0.12, zm + sh * 0.3]], yf - 16, yf - 10);
  for (const dz of [zb + 40, zt - 40]) a.box(cx - sw / 2 + 20, yf - 4, dz - 10, cx + sw / 2 - 20, yf + 4, dz + 10);
  for (const dz of [zb + sh * 0.25, zt - sh * 0.25]) { a.box(cx - 55, cy - 50, dz - 28, cx + 55, cy + 50, dz + 28); a.box(cx - 55, yf, dz - 28, cx + 55, cy - 38, dz + 28); }
  for (const dz of [zb + sh * 0.25, zt - sh * 0.25]) for (const dx of [-30, 30]) a.ycyl(cy - 56, cy - 50, cx + dx, dz, 8, 6);
  for (let k = 0; k < 8; k++) for (const dz of [zb + 22, zt - 22]) a.ycyl(yf - 14, yf - 6, cx - sw / 2 + 60 + (k * (sw - 120)) / 7, dz, 7, 8);
  for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { a.cyl(cx + dx * 40, cy + dy * 40, Z0 + 12, Z0 + 40, 7, 8); a.cyl(cx + dx * 40, cy + dy * 40, Z0 + 28, Z0 + 36, 11, 6); }
  a.ell(cx, cy, Z1 + 0 - 6, 30, 30, 10, 12, 4);
  a.rect(cx - sw / 2, yf, cx + sw / 2, yf + 14); a.line(cx - sw * 0.38, yf - 6, cx + sw * 0.4, yf - 6, 'EQUIP-DETAIL');
  a.log('Added the base flange, round post with cap, black plate with white border and arrow, and the two clamp brackets (plan and 3D).');
}

// ---------------------------------------------------------------- ornamental iron fence
function ironFence(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const pw = mn(D, 50), rails = [Z0 + H * 0.12, Z1 - H * 0.2], rh = 36, bar = 14;
  a.outline();
  for (const x of [X0 + pw / 2, X1 - pw / 2]) {
    a.box(x - pw / 2, cy - pw / 2, Z0 + 20, x + pw / 2, cy + pw / 2, Z1 - 70); a.box(x - pw / 2 - 6, cy - pw / 2 - 4, Z0, x + pw / 2 + 6, cy + pw / 2 + 4, Z0 + 20);
    a.box(x - pw / 2 - 5, cy - pw / 2 - 5, Z1 - 100, x + pw / 2 + 5, cy + pw / 2 + 5, Z1 - 70); a.ell(x, cy, Z1 - 40, 30, 30, 30, 12, 6); a.cone(x, cy, Z1 - 20, Z1, 14, 2, 8);
    a.rect(x - pw / 2, cy - pw / 2, x + pw / 2, cy + pw / 2);
  }
  for (const z of rails) { a.box(X0 + pw, cy - rh / 2 + 5, z - rh / 2, X1 - pw, cy + rh / 2 - 5, z + rh / 2); }
  const n = mx(8, Math.round((W - 2 * pw) / 115)), sp = (W - 2 * pw) / n;
  for (let i = 0; i <= n; i++) {
    const x = X0 + pw + sp * i;
    if (i === 0 || i === n) continue;
    const top = Z1 - 90;
    a.box(x - bar / 2, cy - bar / 2, Z0 + H * 0.04, x + bar / 2, cy + bar / 2, top);
    a.cone(x, cy, top, Z1 - 20, 15, 1, 6); a.ell(x, cy, top - 10, 17, 17, 14, 8, 4);
    a.circ(x, cy, bar / 2, 'EQUIP-DETAIL');
    if (i % 2 === 0) a.ell(x, cy, rails[0] + 0, 24, 12, 24, 10, 5);
  }
  for (let i = 1; i < n; i++) { const x0 = X0 + pw + sp * i; const mxp = rails[0] + (rails[1] - rails[0]) * 0.5; if (i % 4 === 2) { a.box(x0 - 3, cy - 7, mxp - 40, x0 + 3, cy + 7, mxp + 40); a.ell(x0, cy, mxp + 40, 22, 8, 22, 10, 5); a.ell(x0 + sp, cy, mxp - 40, 22, 8, 22, 10, 5); } }
  a.line(X0 + pw, cy, X1 - pw, cy, 'EQUIP-DETAIL');
  a.log('Added the two posts with ball finials, top and bottom rails, spear-tipped pickets and scroll accents (plan and 3D).');
}

// ---------------------------------------------------------------- parking bay sign
function baySign(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const sw = 600, sh = 450, zt = Z1 - 120, zb = zt - sh, yf = cy - 25;
  a.cyl(cx, cy, Z0, Z0 + 10, 52, 14); a.cyl(cx, cy, Z0 + 10, Z0 + 70, 55, 14);
  a.cyl(cx, cy, Z0 + 70, Z1 - 30, 34, 12); a.cyl(cx, cy, Z1 - 30, Z1, 40, 12); a.circ(cx, cy, 34); a.circ(cx, cy, 52, 'EQUIP-DETAIL');
  a.box(cx - sw / 2, yf, zb, cx + sw / 2, yf + 14, zt); a.box(cx - sw / 2 + 10, yf - 5, zb + 10, cx + sw / 2 - 10, yf, zt - 10);
  a.box(cx - sw / 2 + 28, yf - 9, zb + 28, cx + sw / 2 - 28, yf - 5, zt - 28);
  const zm = (zb + zt) / 2, ps = 70;
  a.box(cx - 80, yf - 14, zm - 150, cx - 80 + ps, yf - 9, zm + 160);
  a.box(cx - 80 + ps, yf - 14, zm + 160 - ps, cx + 85, yf - 9, zm + 160); a.box(cx - 80 + ps, yf - 14, zm + 10, cx + 85, yf - 9, zm + 10 + ps); a.box(cx + 85 - ps, yf - 14, zm + 10, cx + 85, yf - 9, zm + 160);
  a.box(cx - 80 + ps, yf - 14, zm + 90, cx + 85 - ps, yf - 9, zm + 100);
  for (const dz of [zb + 90, zt - 90]) { a.box(cx - 50, cy - 40, dz - 25, cx + 50, cy + 40, dz + 25); a.box(cx - 50, yf, dz - 25, cx + 50, cy - 34, dz + 25); }
  a.box(cx - 150, yf - 3, zb - 80, cx + 150, yf + 14, zb - 25); a.box(cx - 120, yf - 6, zb - 70, cx + 120, yf - 3, zb - 35);
  for (let k = 0; k < 6; k++) for (const dz of [zb + 16, zt - 16]) a.ycyl(yf - 9, yf - 3, cx - sw / 2 + 50 + (k * (sw - 100)) / 5, dz, 7, 8);
  for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { a.cyl(cx + dx * 38, cy + dy * 38, Z0 + 10, Z0 + 40, 7, 8); a.cyl(cx + dx * 38, cy + dy * 38, Z0 + 28, Z0 + 36, 11, 6); }
  a.ell(cx, cy, Z1 - 4, 28, 28, 10, 12, 4);
  a.rect(cx - sw / 2, yf, cx + sw / 2, yf + 14); a.rect(cx - 80, yf - 14, cx + 85, yf - 9, 'EQUIP-DETAIL');
  a.log('Added the base flange, round post with cap, framed blue-and-white plate with the P symbol, clamps and a supplementary plate (plan and 3D).');
}

export default [
  [/helipad/i, helipad],
  [/lawn area/i, lawn],
  [/parking area light pole/i, lightPole],
  [/^Generic light pole/i, lightPole],
  [/litter receptacle/i, litter],
  [/loading dock/i, loadingDock],
  [/long planter/i, planter],
  [/manhole cover/i, manhole],
  [/mine change building/i, changeBuilding],
  [/mine decline portal/i, portal],
  [/mine explosives magazine/i, magazine],
  [/mine floodlight skid/i, floodSkid],
  [/mine haul-road safety berm/i, berm],
  [/mine haul-road sign/i, haulSign],
  [/mine headframe/i, headframe],
  [/mine ore stockpile/i, stockpile],
  [/mine run-of-mine dump ramp/i, dumpRamp],
  [/mine weighbridge/i, weighbridge],
  [/monument sign/i, monumentSign],
  [/one-way sign/i, oneWay],
  [/ornamental iron fence/i, ironFence],
  [/parking bay sign/i, baySign],
];
