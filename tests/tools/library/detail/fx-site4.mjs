/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fx-site4.mjs - R9 box fix, slice site4: parking gate arms, signs on posts, parking stalls, patios, pole lights, planters and pots, plaza directory signs,
 * fountains, plaza light poles, retail kiosks, ponds, pylon signs, retaining walls, covered walkways, debris chutes and notice boards.
 * Generic shapes by type, original geometry, sized from the body box (a.W / a.D / a.H); variants come from the name. Millimetres, z up, plan front at -Y.
 */
const PI = Math.PI, cos = Math.cos, sin = Math.sin, mn = Math.min, mx = Math.max, TAU = PI * 2;

// ---------- helpers ----------
const quad = (a, p, q, r, s) => { a.t.push([p, q, r], [p, r, s]); };
/** A rectangle-to-rectangle frustum: bottom (x0,y0,x1,y1 at z0) to top (u0,v0,u1,v1 at z1). */
function hull(a, x0, y0, x1, y1, z0, u0, v0, u1, v1, z1) {
  const A = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], B = [[u0, v0, z1], [u1, v0, z1], [u1, v1, z1], [u0, v1, z1]];
  quad(a, A[0], A[1], B[1], B[0]); quad(a, A[1], A[2], B[2], B[1]); quad(a, A[2], A[3], B[3], B[2]); quad(a, A[3], A[0], B[0], B[3]);
  quad(a, B[0], B[1], B[2], B[3]); quad(a, A[0], A[3], A[2], A[1]);
}
/** A convex outline [[x,z],...] (counter-clockwise seen from the front) extruded from y0 to y1. */
function xz(a, pts, y0, y1) {
  const n = pts.length, P = (p, y) => [p[0], y, p[1]];
  for (let i = 1; i < n - 1; i++) { a.t.push([P(pts[0], y0), P(pts[i], y0), P(pts[i + 1], y0)]); a.t.push([P(pts[0], y1), P(pts[i + 1], y1), P(pts[i], y1)]); }
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; quad(a, P(p, y0), P(p, y1), P(q, y1), P(q, y0)); }
}
/** A wall ring (n trapezoid segments), outer radius ro, inner ri. */
function ring(a, cx, cy, ro, ri, z0, z1, n = 28) {
  for (let i = 0; i < n; i++) {
    const t0 = TAU * i / n, t1 = TAU * (i + 1) / n;
    a.prism([[cx + cos(t0) * ro, cy + sin(t0) * ro], [cx + cos(t1) * ro, cy + sin(t1) * ro], [cx + cos(t1) * ri, cy + sin(t1) * ri], [cx + cos(t0) * ri, cy + sin(t0) * ri]], z0, z1);
  }
}
const disc = (a, cx, cy, z0, z1, r, n = 24) => a.cyl(cx, cy, z0, z1, r, n);
/** Base plate with four anchor bolts. */
function baseplate(a, x, y, s, t, z = a.Z0) {
  a.box(x - s, y - s, z, x + s, y + s, z + t);
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { a.cyl(x + dx * s * 0.72, y + dy * s * 0.72, z + t, z + t + 14, 8, 8); }
}
/** A leafy clump: n ellipsoids around (cx,cy) rising from z to z+h. */
function clump(a, cx, cy, z, rx, ry, h, n = 7, seed = 1) {
  for (let i = 0; i < n; i++) {
    const t = TAU * i / n + seed, k = i % 2 ? 0.55 : 0.8;
    const x = cx + cos(t) * rx * k * (i ? 0.75 : 0), y = cy + sin(t) * ry * k * (i ? 0.75 : 0), hh = h * (i ? 0.6 + 0.25 * ((i * 7 + seed) % 3) / 2 : 1);
    a.ell(x, y, z + hh * 0.5, rx * 0.5, ry * 0.5, hh * 0.5, 9, 6);
  }
}
/** A tuft of grass blades (thin tapered tubes). */
function tuft(a, cx, cy, z, h, n = 7, spread = 60) {
  for (let i = 0; i < n; i++) {
    const t = TAU * i / n, lean = spread * (0.6 + (i % 3) * 0.25);
    a.tube([[cx, cy, z], [cx + cos(t) * lean * 0.4, cy + sin(t) * lean * 0.4, z + h * 0.55], [cx + cos(t) * lean, cy + sin(t) * lean, z + h * (0.8 + (i % 2) * 0.2)]], [4, 3, 0.8], 5);
  }
}
const num = (name, re, d) => { const m = name.match(re); return m ? +m[1] : d; };

// ---------- parking gate arm ----------
function gateArm(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cy } = a;
  const cw = mn(400, D + 40), top = Z0 + 1040, armZ = Z0 + 930, armH = 90, armD = 50;
  const hx = X0 + cw, ax1 = X1 - 60;
  baseplate(a, X0 + cw / 2, cy, D / 2 - 6, 14);
  a.box(X0 + 6, YF + 6, Z0 + 14, X0 + cw - 6, YB - 6, Z0 + 70);
  hull(a, X0 + 10, YF + 10, X0 + cw - 10, YB - 10, Z0 + 70, X0 + 14, YF + 14, X0 + cw - 14, YB - 14, top);
  hull(a, X0 + 4, YF + 4, X0 + cw - 4, YB - 4, top, X0 + 40, YF + 40, X0 + cw - 40, YB - 40, top + 55);
  // access door, lock, vents and status lamps on the front
  a.frame(X0 + 40, Z0 + 140, X0 + cw - 40, Z0 + 700, YF - 4, YF + 4, 14);
  a.box(X0 + 56, YF - 8, Z0 + 156, X0 + cw - 56, YF - 3, Z0 + 684);
  a.ycyl(YF - 20, YF - 8, X0 + cw - 90, Z0 + 420, 12, 10);
  a.box(X0 + cw - 100, YF - 14, Z0 + 395, X0 + cw - 80, YF - 8, Z0 + 405);
  for (let i = 0; i < 5; i++) a.box(X0 + 70, YF - 8, Z0 + 740 + i * 36, X0 + cw - 70, YF - 3, Z0 + 756 + i * 36);
  a.ycyl(YF - 12, YF - 3, X0 + 90, Z0 + 960, 14, 10); a.ycyl(YF - 12, YF - 3, X0 + 160, Z0 + 960, 14, 10);
  // pivot hub, counterweight stub and the arm
  a.ycyl(YF - 6, YB + 0, hx + 18, armZ + armH / 2, 70, 16);
  a.ycyl(YF - 24, YF - 6, hx + 18, armZ + armH / 2, 40, 14);
  a.box(hx, cy - armD / 2 - 10, armZ - 12, hx + 70, cy + armD / 2 + 10, armZ + armH + 12);
  a.box(hx + 70, cy - armD / 2, armZ, ax1, cy + armD / 2, armZ + armH);
  const seg = 250, n = Math.max(2, Math.floor((ax1 - hx - 70) / seg));
  for (let i = 0; i < n; i += 2) {
    const sx0 = hx + 70 + i * seg;
    a.box(sx0, cy - armD / 2 - 6, armZ + 2, mn(sx0 + seg, ax1), cy - armD / 2, armZ + armH - 2);
    a.box(sx0, cy + armD / 2, armZ + 2, mn(sx0 + seg, ax1), cy + armD / 2 + 6, armZ + armH - 2);
    a.box(sx0 + 4, cy - armD / 2, armZ + armH, mn(sx0 + seg - 4, ax1), cy + armD / 2, armZ + armH + 6);
  }
  a.ell(ax1, cy, armZ + armH / 2, 22, armD / 2 + 4, armH / 2 + 4, 10, 6);
  // far-end rest: post with a cradle for the lowered arm
  const rx = X1 - 120;
  baseplate(a, rx, cy, 70, 12);
  a.box(rx - 35, cy - 35, Z0 + 12, rx + 35, cy + 35, armZ - 40);
  a.box(rx - 70, cy - 40, armZ - 40, rx + 70, cy + 40, armZ - 30);
  a.box(rx - 70, cy - 40, armZ - 30, rx - 60, cy + 40, armZ + armH + 10); a.box(rx + 60, cy - 40, armZ - 30, rx + 70, cy + 40, armZ + armH + 10);
  a.box(rx - 60, cy - 30, armZ - 30, rx + 60, cy + 30, armZ - 22);
  // beacon on the cabinet top
  a.cyl(X0 + cw / 2, cy, top + 55, top + 75, 50, 14); a.ell(X0 + cw / 2, cy, top + 75, 44, 44, 52, 12, 8);
  a.outline();
  a.rect(X0, YF, X0 + cw, YB); a.rect(X0 + 40, YF + 40, X0 + cw - 40, YB - 40, 'EQUIP-DETAIL'); a.circ(hx + 18, cy, 70, 'EQUIP-DETAIL');
  a.rect(hx + 70, cy - armD / 2, ax1, cy + armD / 2, 'EQUIP-DETAIL'); a.rect(rx - 70, cy - 40, rx + 70, cy + 40); a.circ(X0 + cw / 2, cy, 50, 'EQUIP-DETAIL');
  a.log('Added the control cabinet with door, lock and status lamps, the pivot hub, the striped boom with its rubber tip, the arm rest post and the beacon (plan and 3D).');
}

// ---------- signs on posts ----------
function postBase(a, x, y, r) {
  baseplate(a, x, y, 62, 10);
  a.cone(x, y, a.Z0 + 10, a.Z0 + 90, r + 22, r + 4, 14);
}
function clampBand(a, x, y, z, r) { a.cyl(x, y, z - 14, z + 14, r + 5, 14); }
function regulationSign(a) {
  const { X0, X1, Z0, Z1, W, D, cx, YF } = a;
  const px = cx, py = YF + D - 40, r = 30;
  postBase(a, px, py, r);
  a.cyl(px, py, Z0 + 90, Z1 - 8, r, 14);
  a.ell(px, py, Z1 - 8, r, r, 20, 12, 6);
  const fy = py - r - 6, pw = W, ph = 450, pz1 = Z1 - 60, pz0 = pz1 - ph;
  for (const z of [pz0 + 90, pz1 - 90]) { clampBand(a, px, py, z, r); a.box(px - 16, fy - 4, z - 10, px + 16, py - r + 4, z + 10); }
  a.box(X0, fy - 3, pz0, X1, fy, pz1);
  a.frame(X0, pz0, X1, pz1, fy - 7, fy - 3, 14);
  // the "P" and its bar text
  const gx = cx - 60, gz = pz1 - 70;
  a.box(gx, fy - 10, gz - 190, gx + 36, fy - 6, gz);
  a.box(gx + 36, fy - 10, gz - 36, gx + 110, fy - 6, gz); a.box(gx + 36, fy - 10, gz - 130, gx + 110, fy - 6, gz - 94);
  a.box(gx + 110, fy - 10, gz - 116, gx + 146, fy - 6, gz - 18); a.box(gx + 110, fy - 10, gz - 130 + 0, gx + 146, fy - 6, gz - 116);
  for (let i = 0; i < 3; i++) a.box(X0 + 40, fy - 9, pz0 + 40 + i * 34, X1 - 40 - (i === 2 ? 70 : 0), fy - 6, pz0 + 58 + i * 34);
  for (const [x, z] of [[X0 + 24, pz0 + 24], [X1 - 24, pz0 + 24], [X0 + 24, pz1 - 24], [X1 - 24, pz1 - 24]]) a.ycyl(fy - 9, fy - 3, x, z, 5, 8);
  // time-limit plate below
  const sz1 = pz0 - 70, sz0 = sz1 - 160;
  for (const z of [sz0 + 40, sz1 - 40]) { clampBand(a, px, py, z, r); a.box(px - 14, fy - 4, z - 8, px + 14, py - r + 4, z + 8); }
  a.box(X0 + 10, fy - 3, sz0, X1 - 10, fy, sz1); a.frame(X0 + 10, sz0, X1 - 10, sz1, fy - 6, fy - 3, 10);
  for (let i = 0; i < 2; i++) a.box(X0 + 40, fy - 8, sz0 + 36 + i * 50, X1 - 40 - i * 60, fy - 5, sz0 + 56 + i * 50);
  a.circ(px, py, r); a.rect(px - 62, py - 62, px + 62, py + 62, 'EQUIP-DETAIL'); a.rect(X0, fy - 7, X1, fy);
  a.log('Added the round post with base flange and cap, the framed regulation plate with its "P" and legend bars, the clamps and the time-limit plate (plan and 3D).');
}
function crossingSign(a) {
  const { X0, X1, Z0, Z1, W, D, cx, YF } = a;
  const px = cx, py = YF + D - 40, r = 35;
  postBase(a, px, py, r);
  a.cyl(px, py, Z0 + 90, Z1 - 8, r, 14);
  a.ell(px, py, Z1 - 8, r, r, 22, 12, 6);
  const fy = py - r - 8, hd = W / 2, zc = Z1 - 60 - hd;
  const dia = (h) => [[cx, zc - h], [cx + h, zc], [cx, zc + h], [cx - h, zc]];
  for (const z of [zc + hd * 0.45, zc - hd * 0.45]) { clampBand(a, px, py, z, r); a.box(px - 18, fy - 2, z - 12, px + 18, py - r + 4, z + 12); }
  xz(a, dia(hd), fy - 4, fy);          // backing and black border
  xz(a, dia(hd - 28), fy - 8, fy - 4); // face
  // pedestrian glyph
  const gy = fy - 12;
  a.ell(cx + 10, gy, zc + 150, 36, 12, 38, 12, 8);
  a.tube([[cx + 8, gy, zc + 105], [cx, gy, zc + 10]], [20, 22], 8);
  a.tube([[cx, gy, zc + 10], [cx + 55, gy, zc - 100]], [15, 13], 8); a.tube([[cx, gy, zc + 10], [cx - 60, gy, zc - 90]], [15, 13], 8);
  a.tube([[cx + 8, gy, zc + 95], [cx + 85, gy, zc + 40]], [12, 11], 8); a.tube([[cx + 8, gy, zc + 95], [cx - 70, gy, zc + 55]], [12, 11], 8);
  a.ell(cx + 56, gy, zc - 104, 26, 12, 8, 8, 4); a.ell(cx - 62, gy, zc - 94, 26, 12, 8, 8, 4);
  a.ell(cx, gy, zc + 10, 20, 12, 14, 8, 6);
  // diagonal arrow plaque below
  const pz1 = zc - hd - 60, pz0 = pz1 - 260;
  for (const z of [pz0 + 50, pz1 - 50]) { clampBand(a, px, py, z, r); a.box(px - 16, fy - 2, z - 8, px + 16, py - r + 4, z + 8); }
  a.box(cx - 200, fy - 4, pz0, cx + 200, fy, pz1); a.frame(cx - 200, pz0, cx + 200, pz1, fy - 8, fy - 4, 12);
  const zm = (pz0 + pz1) / 2; xz(a, [[cx - 140, zm], [cx - 20, zm - 60], [cx - 20, zm + 60]], fy - 10, fy - 8);
  a.box(cx - 20, fy - 10, zm - 24, cx + 140, fy - 8, zm + 24);
  for (const [dx, dz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) a.ycyl(fy - 10, fy - 4, cx + dx * 170, (pz0 + pz1) / 2 + dz * 90, 5, 8);
  a.circ(px, py, r); a.rect(px - 62, py - 62, px + 62, py + 62, 'EQUIP-DETAIL'); a.poly([[cx - hd, fy], [cx + hd, fy], [cx + hd, fy - 8], [cx - hd, fy - 8]]);
  a.log('Added the round post with base flange, the diamond sign with border, the pedestrian symbol, the arrow plaque, the clamps and the cap (plan and 3D).');
}

// ---------- parking stall and patio ----------
function parkingStall(a) {
  const { X0, X1, YF, YB, Z0, W, D, cx } = a;
  const pad = 8, line = 100, ln = 12;
  // asphalt in three slabs along the length with narrow joints
  const jn = 3, jy = 10;
  for (let i = 0; i < jn; i++) {
    const y0 = YF + (D / jn) * i + (i ? jy / 2 : 0), y1 = YF + (D / jn) * (i + 1) - (i < jn - 1 ? jy / 2 : 0);
    a.box(X0, y0, Z0, X1, y1, Z0 + pad);
    // sealed saw-cut lines across the width: two rows of aggregate pavers
    for (let k = 1; k < 4; k++) a.box(X0 + (W / 4) * k - 2, y0, Z0 + pad, X0 + (W / 4) * k + 2, y1, Z0 + pad + 1);
  }
  // painted lines: both sides, rear line
  a.box(X0, YF, Z0 + pad, X0 + line, YB, Z0 + pad + 4); a.box(X1 - line, YF, Z0 + pad, X1, YB, Z0 + pad + 4);
  a.box(X0 + line, YB - line, Z0 + pad, X1 - line, YB, Z0 + pad + 4);
  // stencilled stall number "1"
  a.box(cx - 15, YF + D * 0.28, Z0 + pad, cx + 15, YF + D * 0.28 + 400, Z0 + pad + 3); a.box(cx - 80, YF + D * 0.28 + 340, Z0 + pad, cx - 15, YF + D * 0.28 + 400, Z0 + pad + 3);
  a.box(cx - 70, YF + D * 0.28, Z0 + pad, cx + 70, YF + D * 0.28 + 30, Z0 + pad + 3);
  // wheel stop with two pins, centred 900 from the rear
  const wy = YB - 900 - 100, ww = mn(1800, W - 2 * line - 100);
  hull(a, cx - ww / 2, wy - 100, cx + ww / 2, wy + 100, Z0 + pad, cx - ww / 2 + 70, wy - 60, cx + ww / 2 - 70, wy + 60, Z0 + pad + 90);
  for (const dx of [-ww / 2 + 220, ww / 2 - 220]) { a.cyl(cx + dx, wy, Z0 + pad + 90, Z0 + pad + 98, 14, 10); a.cyl(cx + dx, wy, Z0 + pad + 98, Z0 + pad + 102, 20, 10); }
  a.box(cx - ww / 2 + 100, wy - 50, Z0 + pad + 85, cx + ww / 2 - 100, wy - 40, Z0 + pad + 89);
  // oil-stain free: aggregate chips and a worn tyre-track
  for (let i = 0; i < 18; i++) { const x = X0 + line + 150 + ((i * 337) % Math.max(1, W - 2 * line - 300)), y = YF + 200 + ((i * 911) % Math.max(1, D - 900)); a.ell(x, y, Z0 + pad, 26, 20, 3, 8, 4); }
  // tyre-edge reflectors at the corners
  for (const [x, y] of [[X0 + line + 15, YF + 20], [X1 - line - 15, YF + 20]]) a.cyl(x, y, Z0 + pad, Z0 + pad + 8, 20, 12);
  a.outline(); a.line(X0 + line, YF, X0 + line, YB, 'EQUIP-DETAIL'); a.line(X1 - line, YF, X1 - line, YB, 'EQUIP-DETAIL'); a.line(X0, YB - line, X1, YB - line, 'EQUIP-DETAIL');
  a.rect(cx - ww / 2, wy - 100, cx + ww / 2, wy + 100); for (const dx of [-ww / 2 + 220, ww / 2 - 220]) a.circ(cx + dx, wy, 14, 'EQUIP-DETAIL');
  a.line(cx, YF + D * 0.28, cx, YF + D * 0.28 + 400, 'EQUIP-DETAIL');
  a.log('Added the asphalt in saw-cut slabs, the painted side and rear lines, the stall number, the wheel stop with its pins and the corner reflectors (plan and 3D).');
}
function patio(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D } = a;
  const edge = 90, pv = W > 3600 ? 400 : 350, gap = 6;
  a.box(X0, YF, Z0, X1, YB, Z0 + 8);                                    // bedding
  // soldier-course border
  for (const [x0, y0, x1, y1] of [[X0, YF, X1, YF + edge], [X0, YB - edge, X1, YB], [X0, YF + edge, X0 + edge, YB - edge], [X1 - edge, YF + edge, X1, YB - edge]]) a.box(x0, y0, Z0 + 8, x1, y1, Z0 + 22);
  const ix0 = X0 + edge + gap, ix1 = X1 - edge - gap, iy0 = YF + edge + gap, iy1 = YB - edge - gap;
  const nx = Math.max(2, Math.round((ix1 - ix0) / pv)), ny = Math.max(2, Math.round((iy1 - iy0) / pv));
  const sx = (ix1 - ix0) / nx, sy = (iy1 - iy0) / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const off = j % 2 ? sx / 2 : 0;
    let x0 = ix0 + i * sx + off, x1 = x0 + sx - gap;
    if (x1 > ix1) { if (off && i === nx - 1) { a.box(ix0, iy0 + j * sy, Z0 + 8, ix0 + off - gap, iy0 + (j + 1) * sy - gap, Z0 + 22 + (i + j) % 2); } continue; }
    a.box(x0, iy0 + j * sy, Z0 + 8, x1, iy0 + (j + 1) * sy - gap, Z0 + 22 + ((i * 7 + j * 3) % 3 === 0 ? 2 : 0));
  }
  a.outline(); a.rect(X0 + edge, YF + edge, X1 - edge, YB - edge, 'EQUIP-DETAIL');
  for (let j = 1; j < ny; j++) a.line(X0 + edge, iy0 + j * sy - gap / 2, X1 - edge, iy0 + j * sy - gap / 2, 'EQUIP-DETAIL');
  for (let i = 1; i < nx; i++) a.line(ix0 + i * sx - gap / 2, YF + edge, ix0 + i * sx - gap / 2, YB - edge, 'EQUIP-DETAIL');
  a.log('Added the bedding, the soldier-course border and the running-bond pavers with their joints (plan and 3D).');
}

// ---------- pole lights ----------
function pedPoleLight(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy, H } = a;
  baseplate(a, cx, cy, 130, 18);
  a.cone(cx, cy, Z0 + 18, Z0 + 520, 118, 80, 18);
  for (let i = 0; i < 4; i++) a.cyl(cx, cy, Z0 + 520, Z0 + 540, 90 - i * 0, 18);
  a.cone(cx, cy, Z0 + 540, Z0 + 700, 92, 62, 18);
  a.cone(cx, cy, Z0 + 700, Z1 - 520, 62, 40, 16);   // pole
  a.cyl(cx, cy, Z0 + 700, Z0 + 740, 72, 18);
  a.box(cx - 6, cy - 80, Z0 + 330, cx + 6, cy - 60, Z0 + 460);   // handhole cover
  const z = Z1 - 520;
  a.cone(cx, cy, z, z + 40, 70, 78, 18); a.cyl(cx, cy, z + 40, z + 60, 82, 18);
  // lantern: base ring, glass, cap, finial
  a.cone(cx, cy, z + 60, z + 120, 78, 150, 18);
  for (let i = 0; i < 8; i++) { const t = TAU * i / 8; a.tube([[cx + cos(t) * 140, cy + sin(t) * 140, z + 120], [cx + cos(t) * 170, cy + sin(t) * 170, z + 330]], [8, 8], 6); }
  a.ell(cx, cy, z + 225, 140, 140, 120, 16, 10);
  a.cyl(cx, cy, z + 320, z + 340, 190, 20); a.cone(cx, cy, z + 340, z + 400, 190, 40, 20);
  a.ell(cx, cy, z + 420, 36, 36, 36, 10, 6); a.cyl(cx, cy, z + 400, z + 440, 14, 8);
  a.circ(cx, cy, 130, 'EQUIP'); a.circ(cx, cy, 45, 'EQUIP-DETAIL'); a.rect(cx - 130, cy - 130, cx + 130, cy + 130, 'EQUIP-DETAIL'); a.circ(cx, cy, 200, 'EQUIP-HIDDEN');
  a.log('Added the anchor plate with bolts, the flared base cover with handhole, the tapered pole and the lantern with glass, ribs, cap and finial (plan and 3D).');
}
function plazaLightPole(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy, H } = a;
  const twin = /twin/i.test(name);
  const px = twin ? cx : X0 + 200;
  baseplate(a, px, cy, 120, 16);
  a.cone(px, cy, Z0 + 16, Z0 + 600, 110, 70, 16);
  a.cyl(px, cy, Z0 + 600, Z0 + 630, 80, 16);
  a.box(px - 6, cy - 80, Z0 + 250, px + 6, cy - 55, Z0 + 420);
  const zt = Z1 - 380;
  a.cone(px, cy, Z0 + 630, zt, 66, 34, 16);
  const head = (dir) => {
    const L = twin ? W / 2 - 110 : W - 200 - 100;
    const z0 = zt - 20, arc = [];
    for (let k = 0; k <= 8; k++) { const t = PI / 2 * k / 8; arc.push([px + dir * (cos(t) * 0 + (1 - cos(t)) * 0), z0]); }
    // swept arm: rises, bends over and runs out; short straight pieces and joint balls
    const pts = [[px, z0], [px + dir * 20, z0 + 60], [px + dir * 90, z0 + 140], [px + dir * 200, z0 + 190], [px + dir * (L * 0.6), z0 + 215], [px + dir * L, z0 + 220]];
    for (let k = 0; k < pts.length - 1; k++) a.tube([[pts[k][0], cy, pts[k][1]], [pts[k + 1][0], cy, pts[k + 1][1]]], [34 - k * 3, 34 - (k + 1) * 3], 10);
    for (let k = 1; k < pts.length - 1; k++) a.ell(pts[k][0], cy, pts[k][1], 34 - k * 3, 34 - k * 3, 34 - k * 3, 10, 6);
    // luminaire: housing, lens, visor
    const hx = px + dir * L, hz = z0 + 220;
    const xa = hx - 190, xb = hx + 190;
    hull(a, hx - 190, cy - 110, hx + 190, cy + 110, hz - 70, hx - 140, cy - 80, hx + 140, cy + 80, hz + 30);
    a.box(hx - 150, cy - 90, hz - 90, hx + 150, cy + 90, hz - 70);
    a.box(hx - 130, cy - 70, hz - 100, hx + 130, cy + 70, hz - 90);
    a.cyl(hx - dir * 160, cy, hz + 30, hz + 60, 40, 10);
    a.rect(hx - 190, cy - 110, hx + 190, cy + 110, 'EQUIP-DETAIL');
    a.line(px, cy, hx, cy, 'EQUIP-DETAIL');
  };
  head(1); if (twin) head(-1);
  a.ell(px, cy, zt - 20, 50, 50, 24, 10, 6);
  a.circ(px, cy, 120); a.circ(px, cy, 34, 'EQUIP-DETAIL'); a.rect(px - 120, cy - 120, px + 120, cy + 120, 'EQUIP-DETAIL');
  a.log(`Added the anchor plate, flared base, handhole, tapered pole and the swept ${twin ? 'twin arms' : 'arm'} with luminaire housing, lens and visor (plan and 3D).`);
}

// ---------- planters and pots ----------
function planterWood(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a;
  const feet = 30, t = 22, top = Z1 - 150, bt = Z0 + feet;
  for (const [x, y] of [[X0 + 16, YF + 16], [X1 - 16, YF + 16], [X0 + 16, YB - 16], [X1 - 16, YB - 16]]) a.box(x - 16, y - 16, Z0, x + 16, y + 16, bt + 20);
  a.box(X0 + t, YF + t, bt, X1 - t, YB - t, bt + 20);
  const bh = (top - bt - 60) / 4;
  for (let i = 0; i < 4; i++) {
    const z0 = bt + 14 + i * (bh + 6), z1 = z0 + bh;
    a.box(X0 + 36, YF, z0, X1 - 36, YF + t, z1); a.box(X0 + 36, YB - t, z0, X1 - 36, YB, z1);
    a.box(X0, YF + 36, z0, X0 + t, YB - 36, z1); a.box(X1 - t, YF + 36, z0, X1, YB - 36, z1);
  }
  for (const [x, y] of [[X0, YF], [X1 - 44, YF], [X0, YB - 44], [X1 - 44, YB - 44]]) a.box(x, y, bt, x + 44, y + 44, top + 6);
  // top rim boards
  a.box(X0 - 8, YF - 8, top, X1 + 8, YF + 50, top + 22); a.box(X0 - 8, YB - 50, top, X1 + 8, YB + 8, top + 22);
  a.box(X0 - 8, YF + 50, top, X0 + 50, YB - 50, top + 22); a.box(X1 - 50, YF + 50, top, X1 + 8, YB - 50, top + 22);
  // soil and plants
  a.box(X0 + 50, YF + 50, top - 40, X1 - 50, YB - 50, top + 8);
  const n = Math.max(3, Math.round(W / 280));
  for (let i = 0; i < n; i++) {
    const x = X0 + 90 + (W - 180) * (i + 0.5) / n;
    clump(a, x, cy, top + 6, 120, D * 0.3, Z1 - top - 12 - (i % 2) * 40, 6, i);
    a.ell(x + 40, cy - 40, Z1 - 20 - (i % 2) * 30, 22, 22, 18, 8, 5); a.ell(x - 50, cy + 30, Z1 - 50 - (i % 2) * 20, 20, 20, 16, 8, 5);
  }
  a.outline(); a.rect(X0 + 50, YF + 50, X1 - 50, YB - 50, 'EQUIP-DETAIL');
  for (let i = 0; i < n; i++) a.circ(X0 + 90 + (W - 180) * (i + 0.5) / n, cy, 70, 'EQUIP-DETAIL');
  a.log('Added the corner posts, boarded sides, rim caps, feet, soil and planted clumps with flowers (plan and 3D).');
}
function planterMasonry(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a;
  const raised = /raised/i.test(name), plaza = /plaza/i.test(name);
  const top = Z1 - (plaza ? 170 : 130), cop = 40, wall = mn(150, D * 0.25);
  if (plaza) {
    // precast concrete trough: plinth, tapered shell, banding, chamfered cap
    a.box(X0 + 20, YF + 20, Z0, X1 - 20, YB - 20, Z0 + 60);
    hull(a, X0 + 6, YF + 6, X1 - 6, YB - 6, Z0 + 60, X0, YF, X1, YB, Z0 + 140);
    a.box(X0, YF, Z0 + 140, X1, YB, top - 80);
    hull(a, X0, YF, X1, YB, top - 80, X0 - 14, YF - 14, X1 + 14, YB + 14, top - 40);
    a.box(X0 - 14, YF - 14, top - 40, X1 + 14, YB + 14, top);
    for (let i = 1; i < 3; i++) { const x = X0 + (W * i) / 3; a.box(x - 12, YF - 6, Z0 + 140, x + 12, YF, top - 80); a.box(x - 12, YB, Z0 + 140, x + 12, YB + 6, top - 80); }
  } else {
    const courses = 5, ch = (top - Z0 - cop) / courses;
    for (let i = 0; i < courses; i++) {
      const z0 = Z0 + i * ch, z1 = z0 + ch - 3, o = i % 2 ? 3 : 0;
      a.box(X0 + o, YF + o, z0, X1 - o, YF + wall, z1); a.box(X0 + o, YB - wall, z0, X1 - o, YB, z1);
      a.box(X0 + o, YF + wall, z0, X0 + wall + o, YB - wall, z1); a.box(X1 - wall - o, YF + wall, z0, X1 - o, YB - wall, z1);
      const bl = 240;
      for (let x = X0 + (i % 2 ? bl / 2 : bl); x < X1 - 60; x += bl) { a.box(x - 2, YF - 3, z0 + 3, x + 2, YF, z1 - 3); a.box(x - 2, YB, z0 + 3, x + 2, YB + 3, z1 - 3); }
    }
    a.box(X0, YF, top - cop, X1, YF + wall + 40, top); a.box(X0, YB - wall - 40, top - cop, X1, YB, top);
    a.box(X0, YF + wall + 40, top - cop, X0 + wall + 40, YB - wall - 40, top); a.box(X1 - wall - 40, YF + wall + 40, top - cop, X1, YB - wall - 40, top);
    a.box(X0 + 6, YF + 6, Z0, X1 - 6, YB - 6, Z0 + 20);
  }
  const ix0 = X0 + (plaza ? 100 : wall + 30), ix1 = X1 - (plaza ? 100 : wall + 30), iy0 = YF + (plaza ? 100 : wall + 30), iy1 = YB - (plaza ? 100 : wall + 30);
  a.box(ix0, iy0, top - 60, ix1, iy1, top + 10);
  const n = Math.max(2, Math.round(W / 300));
  for (let i = 0; i < n; i++) {
    const x = ix0 + (ix1 - ix0) * (i + 0.5) / n;
    if (plaza) { tuft(a, x, cy, top + 8, Z1 - top - 8, 9, 90); tuft(a, x + 40, cy + 30, top + 8, (Z1 - top - 8) * 0.8, 6, 70); }
    else { clump(a, x, cy, top + 6, mn(130, (ix1 - ix0) / n * 0.6), mn(130, (iy1 - iy0) * 0.45), Z1 - top - 8 - (i % 2) * 30, 6, i); }
  }
  a.outline(); a.rect(ix0, iy0, ix1, iy1, 'EQUIP-DETAIL'); a.rect(X0 + 14, YF + 14, X1 - 14, YB - 14, 'EQUIP-DETAIL');
  a.log(`Added the ${plaza ? 'precast trough with plinth, banding and chamfered cap' : 'masonry courses with joints and coping'}, soil and planting (plan and 3D).`);
}
function plazaPlanterRound(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx, cy } = a;
  const R = W / 2, top = Z1 - 190;
  a.cone(cx, cy, Z0, Z0 + 50, R - 40, R - 30, 28);
  a.cone(cx, cy, Z0 + 50, Z0 + 130, R - 28, R - 4, 28);
  a.cone(cx, cy, Z0 + 130, top - 90, R - 4, R, 28);
  a.cyl(cx, cy, top - 90, top - 60, R + 12, 28);
  a.cone(cx, cy, top - 60, top - 30, R + 12, R + 12, 28);
  ring(a, cx, cy, R + 12, R - 100, top - 30, top, 28);
  disc(a, cx, cy, top - 30, top + 12, R - 100, 28);
  for (let i = 1; i < 3; i++) { const rr = R + 3; a.cone(cx, cy, Z0 + 150 + i * 120, Z0 + 170 + i * 120, rr + 2, rr + 2, 28); }
  const n = 9;
  for (let i = 0; i < n; i++) { const t = TAU * i / n, rr = i ? R * 0.5 : 0; tuft(a, cx + cos(t) * rr, cy + sin(t) * rr, top + 10, Z1 - top - 12 - (i % 3) * 20, 8, 70); }
  clump(a, cx, cy, top + 8, 90, 90, Z1 - top - 40, 5, 2);
  a.circ(cx, cy, R); a.circ(cx, cy, R - 100, 'EQUIP-DETAIL'); a.circ(cx, cy, R + 12, 'EQUIP-HIDDEN');
  a.log('Added the plinth, tapered shell with banding, rolled coping ring, soil and planted tufts (plan and 3D).');
}
function planterPot(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, cx, cy } = a;
  const R = W / 2, zr = Z1 - 0.12 * H, lip = R, r0 = R * 0.62;
  a.cone(cx, cy, Z0, Z0 + H * 0.05, r0 * 0.9, r0, 24);
  a.cone(cx, cy, Z0 + H * 0.05, zr - H * 0.07, r0, R * 0.93, 24);
  a.cone(cx, cy, zr - H * 0.07, zr - H * 0.03, R * 0.93, lip, 24);
  a.cone(cx, cy, zr - H * 0.03, zr, lip, lip * 0.95, 24);
  a.box(cx - 0.01, cy - 0.01, zr, cx + 0.01, cy + 0.01, zr + 0.01);
  for (let k = 0; k < 24; k++) { const t = TAU * k / 24; a.ell(cx + cos(t) * lip * 0.96, cy + sin(t) * lip * 0.96, zr, lip * 0.045, lip * 0.045, H * 0.012, 6, 4); }
  // groove bands
  a.cone(cx, cy, Z0 + H * 0.36, Z0 + H * 0.39, R * 0.8, R * 0.83, 24); a.cone(cx, cy, Z0 + H * 0.58, Z0 + H * 0.61, R * 0.87, R * 0.9, 24);
  a.ell(cx, cy, zr, R * 0.9, R * 0.9, H * 0.03, 16, 6);   // soil
  // plant mound rising to the top of the body box
  const ph = Z1 - zr - 4;
  clump(a, cx, cy, zr, R * 0.7, R * 0.7, ph, 8, 1);
  a.ell(cx, cy, Z1 - 0.2 * ph, R * 0.38, R * 0.38, ph * 0.22, 10, 6);
  tuft(a, cx, cy, zr, ph * 0.95, 6, R * 0.5);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.93, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.75, 'EQUIP-DETAIL'); a.circ(cx, cy, r0, 'EQUIP-HIDDEN');
  a.log('Added the tapered pot with base ring, rolled lip and grooves, the soil and a planted foliage mound (plan and 3D).');
}

// ---------- plaza directory sign ----------
function directorySign(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const pw = 110, base = 120;
  for (const x of [X0 + pw / 2 + 20, X1 - pw / 2 - 20]) {
    baseplate(a, x, cy, 80, 12);
    a.box(x - pw / 2, cy - D * 0.35, Z0 + 12, x + pw / 2, cy + D * 0.35, Z1 - 80);
    a.cyl(x, cy, Z1 - 80, Z1 - 60, 40, 12);
  }
  const bx0 = X0 + pw + 20, bx1 = X1 - pw - 20;
  // header cabinet
  const hz0 = Z1 - 360, hz1 = Z1 - 60;
  a.box(X0, YF + 20, hz0, X1, YB - 20, hz1);
  hull(a, X0 - 10, YF + 10, X1 + 10, YB - 10, hz1, X0 + 20, YF + 40, X1 - 20, YB - 40, Z1);
  a.box(X0 + 30, YF + 10, hz0 + 40, X1 - 30, YF + 20, hz1 - 40);
  for (let i = 0; i < 3; i++) a.box(X0 + 70, YF + 6, hz0 + 70 + i * 60, X1 - 70 - i * (W * 0.12), YF + 11, hz0 + 100 + i * 60 - (i ? 10 : 0));
  // map panel in a frame, with lit divider and sign legs
  const mz0 = Z0 + 760, mz1 = hz0 - 40;
  a.frame(bx0 - 30, mz0 - 30, bx1 + 30, mz1 + 30, YF + 20, YB - 40, 40);
  a.box(bx0, YF + 40, mz0, bx1, YF + 52, mz1);
  const cols = W > 1300 ? 3 : 2, cwid = (bx1 - bx0 - 40) / cols;
  // map: paths, building blocks and a "you are here" marker
  for (let i = 0; i < cols - 1; i++) {
    const mx0 = bx0 + 20 + i * cwid;
    a.box(mx0 + 10, YF + 34, mz0 + 40, mx0 + cwid - 20, YF + 40, mz1 - 40);
    for (let k = 0; k < 3; k++) for (let m = 0; m < 2; m++) a.box(mx0 + 40 + m * (cwid * 0.4), YF + 28, mz0 + 70 + k * ((mz1 - mz0 - 160) / 3), mx0 + 40 + m * (cwid * 0.4) + cwid * 0.28, YF + 34, mz0 + 70 + k * ((mz1 - mz0 - 160) / 3) + (mz1 - mz0 - 160) / 3 - 30);
  }
  a.ycyl(YF + 20, YF + 40, bx0 + 40 + cwid * 0.38, mz0 + 60, 14, 12);
  const lx0 = bx1 - cwid - 10;
  for (let r = 0; r < 8; r++) a.box(lx0 + 20, YF + 34, mz0 + 40 + r * ((mz1 - mz0 - 80) / 8), lx0 + cwid - 40 - (r % 3) * 30, YF + 40, mz0 + 40 + r * ((mz1 - mz0 - 80) / 8) + (mz1 - mz0 - 80) / 8 - 24);
  a.box(bx0, YF + 20, mz0 - 60, bx1, YF + 40, mz0 - 40);
  // plinth and brochure ledge
  a.box(bx0 - 40, YF + 10, Z0 + 100, bx1 + 40, YB - 30, Z0 + 180); a.box(bx0 + 20, YF + 20, Z0 + 180, bx1 - 20, YB - 40, mz0 - 60);
  a.box(bx0, YF + 20, mz0 - 40, bx1, YF + 90, mz0 - 20);
  // spot lights over the panel
  for (const f of [0.25, 0.75]) { const x = bx0 + (bx1 - bx0) * f; a.tube([[x, cy, hz0], [x, YF + 20, hz0 - 40], [x, YF - 20, hz0 - 60]], [8, 8, 8], 6); a.ell(x, YF - 40, hz0 - 70, 36, 30, 20, 8, 5); }
  a.outline(); for (const x of [X0 + pw / 2 + 20, X1 - pw / 2 - 20]) a.rect(x - pw / 2, cy - D * 0.35, x + pw / 2, cy + D * 0.35, 'EQUIP-DETAIL');
  a.rect(bx0 - 40, YF + 10, bx1 + 40, YB - 30, 'EQUIP-DETAIL');
  a.log('Added the two uprights with base plates, the header cabinet with cap, the framed map and listing panel, the plinth, ledge and spot lights (plan and 3D).');
}

// ---------- fountains ----------
function fountain(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, cx, cy } = a;
  const two = /two tier/i.test(name), R = W / 2 - 20;
  const wallH = 460, wt = 140;
  // basin
  disc(a, cx, cy, Z0, Z0 + 60, R + 14, 36);
  ring(a, cx, cy, R, R - wt, Z0 + 60, Z0 + wallH, 36);
  ring(a, cx, cy, R + 40, R - wt + 10, Z0 + wallH, Z0 + wallH + 50, 36);
  ring(a, cx, cy, R + 14, R, Z0 + 60, Z0 + wallH - 50, 36);
  disc(a, cx, cy, Z0 + 60, Z0 + 330, R - wt, 36);                 // water surface
  const colz0 = Z0 + 330;
  if (!two) {
    a.cone(cx, cy, colz0, colz0 + 300, 230, 150, 24);
    a.cone(cx, cy, colz0 + 300, colz0 + 760, 110, 80, 20);
    const bz = colz0 + 760, br = Math.min(R * 0.55, 520);
    a.cone(cx, cy, bz, bz + 140, 90, br * 0.7, 28);
    a.cone(cx, cy, bz + 140, bz + 240, br * 0.7, br, 28);
    ring(a, cx, cy, br, br - 70, bz + 240, bz + 290, 28);
    disc(a, cx, cy, bz + 240, bz + 270, br - 70, 28);
    a.cone(cx, cy, bz + 240, Z1 - 160, 50, 20, 14); a.ell(cx, cy, Z1 - 150, 36, 36, 28, 12, 6);
    a.tube([[cx, cy, Z1 - 140], [cx, cy, Z1 - 20]], [8, 2], 8);
    for (let i = 0; i < 12; i++) { const t = TAU * i / 12; a.tube([[cx + cos(t) * 30, cy + sin(t) * 30, Z1 - 150], [cx + cos(t) * br * 0.55, cy + sin(t) * br * 0.55, bz + 340], [cx + cos(t) * (br - 40), cy + sin(t) * (br - 40), bz + 280]], [4, 3, 3], 5); }
    // lip spillway jets from bowl to basin
    for (let i = 0; i < 8; i++) { const t = TAU * (i + 0.5) / 8; a.tube([[cx + cos(t) * br, cy + sin(t) * br, bz + 235], [cx + cos(t) * (br + 120), cy + sin(t) * (br + 120), bz + 100], [cx + cos(t) * (br + 200), cy + sin(t) * (br + 200), colz0 + 10]], [10, 8, 6], 6); }
    // spouts on the basin rim
    for (let i = 0; i < 4; i++) { const t = TAU * i / 4 + PI / 4; a.ell(cx + cos(t) * (R - wt * 0.5), cy + sin(t) * (R - wt * 0.5), Z0 + wallH + 70, 40, 40, 40, 10, 6); }
  } else {
    a.cone(cx, cy, colz0, colz0 + 160, 280, 220, 24);
    a.cone(cx, cy, colz0 + 160, colz0 + 560, 160, 110, 22);
    const b1 = colz0 + 560, r1 = R * 0.58;
    a.cone(cx, cy, b1, b1 + 130, 130, r1 * 0.7, 30); a.cone(cx, cy, b1 + 130, b1 + 220, r1 * 0.7, r1, 30);
    ring(a, cx, cy, r1, r1 - 80, b1 + 220, b1 + 270, 30); disc(a, cx, cy, b1 + 220, b1 + 250, r1 - 80, 30);
    a.cone(cx, cy, b1 + 220, b1 + 520, 90, 70, 18);
    const b2 = b1 + 520, r2 = r1 * 0.5;
    a.cone(cx, cy, b2, b2 + 100, 70, r2 * 0.7, 26); a.cone(cx, cy, b2 + 100, b2 + 170, r2 * 0.7, r2, 26);
    ring(a, cx, cy, r2, r2 - 60, b2 + 170, b2 + 210, 26); disc(a, cx, cy, b2 + 170, b2 + 195, r2 - 60, 26);
    a.cone(cx, cy, b2 + 170, Z1 - 140, 40, 14, 12); a.ell(cx, cy, Z1 - 130, 30, 30, 24, 10, 6); a.tube([[cx, cy, Z1 - 120], [cx, cy, Z1 - 10]], [6, 2], 8);
    for (let i = 0; i < 10; i++) { const t = TAU * (i + 0.5) / 10; a.tube([[cx + cos(t) * r2, cy + sin(t) * r2, b2 + 165], [cx + cos(t) * (r2 + 90), cy + sin(t) * (r2 + 90), b2 + 60], [cx + cos(t) * (r1 - 70), cy + sin(t) * (r1 - 70), b1 + 225]], [8, 6, 5], 6); }
    for (let i = 0; i < 12; i++) { const t = TAU * i / 12; a.tube([[cx + cos(t) * r1, cy + sin(t) * r1, b1 + 215], [cx + cos(t) * (r1 + 180), cy + sin(t) * (r1 + 180), b1 + 60], [cx + cos(t) * (r1 + 380), cy + sin(t) * (r1 + 380), colz0 + 10]], [10, 8, 6], 6); }
  }
  a.circ(cx, cy, R + 14); a.circ(cx, cy, R - wt, 'EQUIP-DETAIL'); a.circ(cx, cy, R + 40, 'EQUIP-DETAIL');
  a.circ(cx, cy, two ? R * 0.58 : mn(R * 0.55, 520), 'EQUIP-DETAIL'); a.circ(cx, cy, two ? R * 0.29 : 70, 'EQUIP-DETAIL'); a.circ(cx, cy, 16, 'EQUIP-DETAIL');
  a.log(`Added the paved basin with rolled coping and water, the pedestal${two ? ', two stacked bowls' : ' and bowl'}, spill jets and the centre spout (plan and 3D).`);
}

// ---------- retail kiosk ----------
function kiosk(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const wi = 120, plinth = 150, eave = Z1 - 620, zw0 = Z0 + plinth, zw1 = eave - 60;
  const x0 = X0 + wi, x1 = X1 - wi, y0 = YF + wi, y1 = YB - wi;
  a.box(X0 + 40, YF + 40, Z0, X1 - 40, YB - 40, Z0 + plinth);
  // walls: corner posts, back wall, side walls with a door on the right, front counter opening
  const pw = 100;
  for (const [x, y] of [[x0, y0], [x1 - pw, y0], [x0, y1 - pw], [x1 - pw, y1 - pw]]) a.box(x, y, zw0, x + pw, y + pw, zw1);
  a.box(x0 + pw, y1 - 60, zw0, x1 - pw, y1, zw1);                                   // back
  a.box(x0, y0 + pw, zw0, x0 + 60, y1 - pw, zw1);                                   // left
  const dw = 800, dy = y0 + (y1 - y0 - dw) / 2 + 100;
  a.box(x1 - 60, y0 + pw, zw0, x1, dy, zw1); a.box(x1 - 60, dy + dw, zw0, x1, y1 - pw, zw1); a.box(x1 - 60, dy, zw0 + 2100, x1, dy + dw, zw1);
  a.frame(x1 - 70, zw0, x1 + 8, zw0 + 2100, dy, dy + dw, 50); a.box(x1 - 6, dy + 50, zw0 + 50, x1 - 2, dy + dw - 50, zw0 + 2050);
  a.ycyl(dy + dw - 130, dy + dw - 110, x1 + 14, zw0 + 1000, 18, 8);
  // front: low wall under the counter, window posts, glazing, header, counter shelf
  a.box(x0 + pw, y0, zw0, x1 - pw, y0 + 60, zw0 + 900);
  a.frame(x0 + pw, zw0 + 900, x1 - pw, zw1 - 200, y0 + 20, y0 + 40, 40);
  a.box(x0 + pw + 40, y0 + 28, zw0 + 940, x1 - pw - 40, y0 + 32, zw1 - 240);
  const n = Math.max(1, Math.round((x1 - x0 - 2 * pw) / 900) - 1);
  for (let i = 1; i <= n; i++) { const x = x0 + pw + (x1 - x0 - 2 * pw) * i / (n + 1); a.box(x - 20, y0 + 18, zw0 + 900, x + 20, y0 + 42, zw1 - 200); }
  a.box(x0 + pw, y0 + 4, zw1 - 200, x1 - pw, y0 + 60, zw1);
  a.box(x0 + pw - 40, YF + 20, zw0 + 900, x1 - pw + 40, y0 + 60, zw0 + 940);        // counter shelf
  a.box(x0 + pw, YF + 20, zw0 + 940, x1 - pw, YF + 40, zw0 + 1000);
  // interior: back shelves, a till block, a counter stool
  for (let k = 0; k < 4; k++) a.box(x0 + 120, y1 - 70, zw0 + 700 + k * 400, x1 - 160, y1 - 60 - 220, zw0 + 720 + k * 400);
  a.box(cx - 400, cy + 100, zw0, cx + 400, cy + 400, zw0 + 780);
  a.box(cx - 150, cy + 150, zw0 + 780, cx + 150, cy + 380, zw0 + 830); a.box(cx - 120, cy + 300, zw0 + 830, cx + 120, cy + 380, zw0 + 1050);
  // roof: hip with eaves to the body box, ridge cap, fascia and sign
  a.box(X0, YF, eave - 60, X1, YB, eave);
  hull(a, X0, YF, X1, YB, eave, X0 + W * 0.28, YF + D * 0.28, X1 - W * 0.28, YB - D * 0.28, Z1 - 120);
  a.box(X0 + W * 0.28, YF + D * 0.28, Z1 - 120, X1 - W * 0.28, YB - D * 0.28, Z1 - 80);
  a.cyl(cx, cy, Z1 - 80, Z1 - 20, 40, 12);
  a.box(X0 + 120, YF - 0, eave - 280, X1 - 120, YF + 24, eave - 80);
  for (let i = 0; i < 5; i++) a.box(X0 + 200 + i * 60, YF - 6, eave - 240, X0 + 240 + i * 60, YF, eave - 120);
  // folded awning bars over the counter
  for (let i = 0; i < 7; i++) { const x = x0 + pw + (x1 - x0 - 2 * pw) * (i + 0.5) / 7; a.box(x - 100, YF + 50, zw1 - 180, x + 100, YF + 52 + 40, zw1 - 150); }
  a.outline(); a.rect(x0, y0, x1, y1, 'EQUIP-DETAIL'); a.rect(x0 + pw, YF + 20, x1 - pw, y0 + 60, 'EQUIP-DETAIL');
  a.arc(x1, dy, dw, 270, 360); a.line(x1, dy, x1 + dw * 0.7, dy - dw * 0.7, 'EQUIP-SWING'); a.rect(cx - 400, cy + 100, cx + 400, cy + 400, 'EQUIP-DETAIL');
  a.rect(X0 + W * 0.28, YF + D * 0.28, X1 - W * 0.28, YB - D * 0.28, 'EQUIP-HIDDEN');
  a.log('Added the plinth, posts and walls, the glazed counter opening with shelf, the side door with swing, the shelves and till, the hip roof with fascia and the awning bars (plan and 3D).');
}

// ---------- pond ----------
function pond(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const kidney = /kidney/i.test(name), stone = 90;
  const ax = W / 2 - stone, by = D / 2 - stone, dent = kidney ? 0.5 : 0;
  const P = (t, s = 1, o = 0) => {
    const sn = sin(t), x = ax * cos(t) * (kidney ? 1 + 0.06 * cos(2 * t) : 1), y = by * sn + dent * by * mx(0, -sn) * mx(0, -sn);
    const L = Math.hypot(x, y - 0) || 1;
    return [cx + x * s + (x / L) * o, cy + y * s + (y / L) * o];
  };
  const cyc = cy + (kidney ? 0 : 0);
  const n = 40, wz = Z0 + 24;
  // water as a fan from a point inside; liner rim just outside
  for (let i = 0; i < n; i++) {
    const t0 = TAU * i / n, t1 = TAU * (i + 1) / n, p0 = P(t0, 0.96), p1 = P(t1, 0.96);
    a.t.push([[cx, cyc + (kidney ? by * 0.15 : 0), wz], [p0[0], p0[1], wz], [p1[0], p1[1], wz]]);
    a.t.push([[cx, cyc + (kidney ? by * 0.15 : 0), wz - 20], [p1[0], p1[1], wz - 20], [p0[0], p0[1], wz - 20]]);
    const q0 = P(t0, 1.0), q1 = P(t1, 1.0);
    a.t.push([[p0[0], p0[1], wz], [q0[0], q0[1], wz - 20], [q1[0], q1[1], wz - 20]], [[p0[0], p0[1], wz], [q1[0], q1[1], wz - 20], [p1[0], p1[1], wz]]);
  }
  // edging stones and larger boulders
  const ns = kidney ? 34 : 26;
  for (let i = 0; i < ns; i++) {
    const t = TAU * i / ns, p = P(t, 1, 62), big = i % 5 === 0;
    a.ell(p[0], p[1], Z0 + (big ? 24 : 18), (big ? 95 : 72) * (1 + 0.15 * sin(i * 2.3)), (big ? 80 : 60), big ? 26 : 20, 10, 6);
  }
  // lily pads and flowers, a stone and reed clumps on the water
  const pads = [[-0.25, 0.1, 110], [0.2, -0.15, 90], [0.35, 0.2, 100], [-0.05, -0.28, 80], [-0.4, -0.12, 90]];
  for (const [px, py, r] of pads) { const x = cx + px * ax * 1.4, y = cyc + py * by * 1.2; disc(a, x, y, wz + 1, wz + 5, r, 14); a.ell(x + r * 0.2, y, wz + 14, 16, 16, 12, 8, 5); }
  for (const [px, py] of [[0.62, 0.2], [-0.6, 0.15]]) { const x = cx + px * ax, y = cyc + py * by; a.ell(x, y, wz + 14, 70, 55, 14, 10, 6); tuft(a, x, y, wz + 6, 24, 5, 14); }
  a.poly(Array.from({ length: n }, (_, i) => P(TAU * i / n, 1, 52)));
  a.poly(Array.from({ length: n }, (_, i) => P(TAU * i / n, 0.96)), 'EQUIP-DETAIL');
  for (const [px, py, r] of pads) a.circ(cx + px * ax * 1.4, cyc + py * by * 1.2, r, 'EQUIP-DETAIL');
  a.log(`Added the ${kidney ? 'kidney-shaped ' : ''}liner and water, the ring of edging stones and boulders, lily pads with flowers and the planted islands (plan and 3D).`);
}

// ---------- pylon sign ----------
function pylonSign(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const bh = 1000;
  a.box(X0 + 30, YF + 30, Z0, X1 - 30, YB - 30, Z0 + 160);
  a.box(X0 + 70, YF + 70, Z0 + 160, X1 - 70, YB - 70, Z0 + bh);
  hull(a, X0 + 50, YF + 50, X1 - 50, YB - 50, Z0 + bh, X0 + 90, YF + 90, X1 - 90, YB - 90, Z0 + bh + 60);
  for (const x of [X0 + 110, X1 - 110]) { a.cyl(x, cy, Z0 + bh + 60, Z1 - 1900, 105, 18); baseplate(a, x, cy, 150, 20, Z0 + bh + 60); }
  // sign cabinets, from the top: main, then two tenant panels
  const cab = (z0, z1, wi, label) => {
    const x0 = cx - wi / 2, x1 = cx + wi / 2;
    a.box(x0, YF + 50, z0, x1, YB - 50, z1);
    a.frame(x0 - 20, z0 - 20, x1 + 20, z1 + 20, YF + 40, YB - 40, 40);
    a.box(x0 + 60, YF + 38, z0 + 60, x1 - 60, YF + 50, z1 - 60);
    return [x0, x1];
  };
  const m0 = Z1 - 1700, m1 = Z1 - 200;
  cab(m0, m1, W - 120);
  a.box(cx - W * 0.35, YF + 32, m1 - 560, cx + W * 0.35, YF + 38, m1 - 380);
  for (let i = 0; i < 3; i++) a.box(cx - W * 0.35 + i * 60, YF + 32, m0 + 120 + i * 70, cx + W * 0.2 - i * 60, YF + 38, m0 + 120 + i * 70 + 40);
  a.ell(cx - W * 0.28, YF + 34, m1 - 760, 110, 8, 110, 12, 8);
  const t1 = [m0 - 640, m0 - 120], t2 = [m0 - 1260, m0 - 740];
  for (const [z0, z1] of [t1, t2]) {
    a.box(cx - W * 0.4, YF + 50, z0, cx + W * 0.4, YB - 50, z1); a.frame(cx - W * 0.4 - 15, z0 - 15, cx + W * 0.4 + 15, z1 + 15, YF + 42, YB - 42, 30);
    a.box(cx - W * 0.4 + 40, YF + 40, z0 + 50, cx + W * 0.4 - 40, YF + 50, z1 - 50);
    for (let i = 0; i < 2; i++) a.box(cx - W * 0.4 + 90, YF + 34, z0 + 100 + i * 130, cx + W * 0.4 - 140 - i * 160, YF + 40, z0 + 130 + i * 130);
  }
  a.box(cx - W / 2 + 40, YF + 60, Z1 - 200, cx + W / 2 - 40, YB - 60, Z1 - 150); hull(a, cx - W / 2 + 40, YF + 60, cx + W / 2 - 40, YB - 60, Z1 - 150, cx - W / 2 + 120, YF + 120, cx + W / 2 - 120, YB - 120, Z1);
  // cross braces
  for (const z of [Z0 + bh + 400]) a.box(X0 + 200, cy - 40, z, X1 - 200, cy + 40, z + 80);
  // gooseneck lights over the main cabinet
  for (let i = 0; i < 4; i++) { const x = cx - W * 0.32 + i * W * 0.21; a.tube([[x, cy, m1 + 0], [x, cy - 100, m1 + 80], [x, YF - 20, m1 + 20]], [8, 8, 8], 6); a.ell(x, YF - 40, m1 + 12, 40, 30, 22, 8, 5); }
  a.outline(); a.rect(X0 + 70, YF + 70, X1 - 70, YB - 70, 'EQUIP-DETAIL'); for (const x of [X0 + 110, X1 - 110]) a.circ(x, cy, 105);
  a.rect(cx - W / 2 + 60, YF + 40, cx + W / 2 - 60, YB - 40, 'EQUIP-HIDDEN');
  a.log('Added the footing and masonry base, the two steel columns with plates, the main illuminated cabinet, the two tenant panels, the cap and the gooseneck lights (plan and 3D).');
}

// ---------- retaining walls ----------
function retainingWall(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const t = mn(260, D * 0.55), sy0 = YF + D * 0.08, sy1 = sy0 + t, ft = mn(180, H * 0.2);
  a.box(X0, YF, Z0, X1, YB, Z0 + ft);                           // footing
  const courses = Math.max(3, Math.round((H - ft - 60) / 220)), ch = (H - ft - 60) / courses, bl = 600;
  for (let i = 0; i < courses; i++) {
    const z0 = Z0 + ft + i * ch, z1 = z0 + ch - 3;
    for (let x = X0 - (i % 2 ? bl / 2 : 0); x < X1; x += bl) {
      const bx0 = mx(X0, x + 2), bx1 = mn(X1, x + bl - 2);
      if (bx1 - bx0 > 30) { a.box(bx0, sy0, z0, bx1, sy1, z1); if (bx1 - bx0 > 200) { a.ycyl(sy0 - 5, sy0 + 2, (bx0 + bx1) / 2 - 150, (z0 + z1) / 2, 14, 10); a.ycyl(sy0 - 5, sy0 + 2, (bx0 + bx1) / 2 + 150, (z0 + z1) / 2, 14, 10); } }
    }
  }
  a.box(X0 - 20, sy0 - 20, Z1 - 60, X1 + 20, sy1 + 20, Z1);     // coping
  for (let x = X0 + bl; x < X1 - 100; x += bl * 2) a.box(x - 2, sy0 - 20, Z1 - 60, x + 2, sy1 + 20, Z1);
  // backfill and drainage
  hull(a, X0 + 6, sy1, X1 - 6, YB - 10, Z0 + ft, X0 + 6, sy1, X1 - 6, YB - 10, Z1 - 140);
  a.box(X0 + 6, sy1, Z0 + ft, X1 - 6, mn(sy1 + 220, YB - 10), Z0 + ft + 40 + 260);
  a.tube([[X0 + 40, sy1 + 70, Z0 + ft + 70], [X1 - 40, sy1 + 70, Z0 + ft + 70]], [38, 38], 12);
  for (const x of [X0 + W * 0.2, X0 + W * 0.5, X0 + W * 0.8]) a.ycyl(sy0 - 28, sy0 + 10, x, Z0 + ft + 70, 22, 10);
  // wall-mounted features: expansion joint strips and tie-rod stubs
  for (const x of [X0 + W * 0.33, X0 + W * 0.67]) a.box(x - 8, sy0 - 6, Z0 + ft, x + 8, sy0, Z1 - 60);
  a.outline(); a.rect(X0, sy0, X1, sy1, 'EQUIP-DETAIL'); a.line(X0, sy1, X1, sy1, 'EQUIP-DETAIL');
  for (const x of [X0 + W * 0.33, X0 + W * 0.67]) a.line(x, sy0, x, sy1, 'EQUIP-DETAIL');
  for (let k = 0; k < 8; k++) { const x = X0 + (W * (k + 0.5)) / 8; a.line(x, sy1, x - 120, YB - 20, 'EQUIP-HIDDEN'); }
  a.log('Added the footing, the block courses in running bond with the coping, the joint strips, weep pipes, the drain line and gravel backfill (plan and 3D).');
}
function segmentalWall(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const pad = 120, n = 6, ch = (H - pad) / n, bd = 450, setb = 28, bl = 450;
  a.box(X0, YF, Z0, X1, YF + bd + 120, Z0 + pad);
  for (let i = 0; i < n; i++) {
    const z0 = Z0 + pad + i * ch, z1 = z0 + ch - 2, yf = YF + 60 + i * setb;
    for (let x = X0 - (i % 2 ? bl / 2 : 0); x < X1; x += bl) {
      const bx0 = mx(X0, x + 3), bx1 = mn(X1, x + bl - 3);
      if (bx1 - bx0 > 40) { a.box(bx0, yf, z0, bx1, yf + bd, z1); a.box(bx0 + 40, yf - 6, z0 + 14, bx1 - 40, yf, z1 - 14); }
    }
    if (i === 2 || i === 4) a.box(X0 + 30, yf + bd, z0 - 6, X1 - 30, mn(YB - 20, yf + bd + 1000), z0 - 2);   // geogrid
  }
  const cz = Z1 - 0; for (let x = X0 + 0; x < X1; x += bl) { const bx1 = mn(X1, x + bl - 3); if (bx1 - x > 60) a.box(x + 3 > X1 ? x : x + 3, YF + 60 + (n - 1) * setb - 12, Z1 - 70, bx1, YF + 60 + (n - 1) * setb + bd + 12, Z1); }
  hull(a, X0 + 20, YF + 60 + 450 + 40, X1 - 20, YB - 10, Z0 + pad, X0 + 20, YF + 60 + (n - 1) * setb + bd, X1 - 20, YB - 10, Z1 - 160);
  a.tube([[X0 + 40, YF + bd + 160, Z0 + pad + 70], [X1 - 40, YF + bd + 160, Z0 + pad + 70]], [45, 45], 12);
  a.outline(); a.rect(X0, YF + 60 + (n - 1) * setb, X1, YF + 60 + (n - 1) * setb + bd, 'EQUIP-DETAIL');
  for (let x = X0 + bl; x < X1; x += bl) a.line(x, YF + 60 + (n - 1) * setb, x, YF + 60 + (n - 1) * setb + bd, 'EQUIP-DETAIL');
  a.line(X0, YF + bd + 120, X1, YF + bd + 120, 'EQUIP-HIDDEN'); a.line(X0 + 30, YB - 200, X1 - 30, YB - 200, 'EQUIP-HIDDEN');
  a.log('Added the levelling pad, six stepped segmental block courses with their faces and the setback, the geogrid layers, the cap blocks, the drain pipe and the gravel backfill (plan and 3D).');
}

// ---------- covered walkway ----------
function walkway(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const bays = Math.max(2, Math.round(W / 2500)), bw = W / bays, post = 80, eaveY = 2750;
  a.box(X0, YF, Z0, X1, YB, Z0 + 90);                                   // deck
  for (let i = 0; i < bays * 4; i++) a.box(X0 + (W / (bays * 4)) * i + 3, YF + 40, Z0 + 90, X0 + (W / (bays * 4)) * (i + 1) - 3, YB - 40, Z0 + 96);
  const yl = YF + 60, yr = YB - 60;
  for (let i = 0; i <= bays; i++) {
    const x = X0 + i * bw, xi = i === 0 ? X0 + 50 : i === bays ? X1 - 50 : x;
    for (const y of [yl, yr]) { a.box(xi - post / 2, y - post / 2, Z0 + 96, xi + post / 2, y + post / 2, Z0 + eaveY); a.box(xi - 100, y - 100, Z0 + 90, xi + 100, y + 100, Z0 + 108); }
    // cross beam and rafter
    a.box(xi - 40, yl - 40, Z0 + eaveY - 120, xi + 40, yr + 40, Z0 + eaveY);
    a.tube([[xi, yl, Z0 + eaveY - 100], [xi, cy, Z0 + eaveY - 100 + 0], [xi, yr, Z0 + eaveY - 100]], [18, 18, 18], 6);
  }
  // roof: sloping panel per bay with ribs and gutter
  const rz0 = Z0 + eaveY, rz1 = Z0 + eaveY + (Z1 - Z0 - eaveY) - 10;
  for (let i = 0; i < bays; i++) {
    const x0 = X0 + i * bw + 15, x1 = X0 + (i + 1) * bw - 15;
    hull(a, x0, YF + 10, x1, YB - 10, rz0 + 20, x0, YF + 10, x1, YB - 10, rz0 + 20 + 30);
    // ridge sheet: lean-to rises towards the back
    hull(a, x0, YF + 10, x1, YB - 10, rz0 + 30, x0, YB - 220, x1, YB - 10, rz1);
    for (let k = 0; k < 8; k++) { const x = x0 + (x1 - x0) * (k + 0.5) / 8; a.box(x - 12, YF + 8, rz0 + 20, x + 12, YB - 8, rz0 + 40); }
  }
  // handrails and kick boards, both sides, and the entry rail returns
  for (const [y, s] of [[yl - 50, -1], [yr + 50, 1]]) {
    for (let i = 0; i < bays; i++) {
      const x0 = X0 + i * bw + 70, x1 = X0 + (i + 1) * bw - 70;
      for (const z of [Z0 + 600, Z0 + 1050]) a.box(x0, y - 15, z, x1, y + 15, z + 40);
      a.box(x0, y - 10, Z0 + 96, x1, y + 10, Z0 + 250);
    }
  }
  // diagonal wind bracing in the end bays
  for (const [bx0, bx1] of [[X0, X0 + bw], [X1 - bw, X1]]) for (const y of [yl, yr]) a.tube([[bx0 + 90, y, Z0 + 120], [bx1 - 90, y, Z0 + eaveY - 140]], [14, 14], 8);
  // lights under the roof, hazard marker stripes on posts, signs on the first posts
  for (let i = 0; i < bays; i++) { const x = X0 + (i + 0.5) * bw; a.box(x - 280, cy - 40, Z0 + eaveY - 150, x + 280, cy + 40, Z0 + eaveY - 120); a.box(x - 260, cy - 30, Z0 + eaveY - 160, x + 260, cy + 30, Z0 + eaveY - 150); }
  for (const y of [yl, yr]) for (let i = 0; i <= bays; i++) { const x = i === 0 ? X0 + 50 : i === bays ? X1 - 50 : X0 + i * bw; for (let k = 0; k < 3; k++) a.box(x - 42, y - 42, Z0 + 700 + k * 200, x + 42, y + 42, Z0 + 780 + k * 200); }
  a.box(X0 + 120, yl - 70, Z0 + eaveY - 560, X0 + 120 + 620, yl - 62, Z0 + eaveY - 200);
  a.outline(); a.rect(X0, yl - 50, X1, yr + 50, 'EQUIP-DETAIL');
  for (let i = 0; i <= bays; i++) { const xi = i === 0 ? X0 + 50 : i === bays ? X1 - 50 : X0 + i * bw; for (const y of [yl, yr]) a.rect(xi - 40, y - 40, xi + 40, y + 40); a.line(xi, yl, xi, yr, 'EQUIP-DETAIL'); }
  a.log(`Added ${bays} bays of posts with base plates, cross beams, the sloped roof sheets, deck, handrails with kick boards, bracing, lights and the warning stripes (plan and 3D).`);
}

// ---------- debris chute ----------
function debrisChute(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const cyc = cy + 100;
  const hop = 1100, binH = 1000;
  // collection skip at the foot
  a.box(X0 + 20, YF + 20, Z0 + 150, X1 - 20, YB - 20, Z0 + binH);
  a.box(X0 + 4, YF + 4, Z0 + binH, X1 - 4, YB - 4, Z0 + binH + 40);
  for (const [x, y] of [[X0 + 80, YF + 80], [X1 - 80, YF + 80], [X0 + 80, YB - 80], [X1 - 80, YB - 80]]) a.box(x - 60, y - 60, Z0, x + 60, y + 60, Z0 + 150);
  for (const z of [Z0 + 400, Z0 + 700]) { a.box(X0, YF + 10, z, X0 + 20, YB - 10, z + 40); a.box(X1 - 20, YF + 10, z, X1, YB - 10, z + 40); }
  a.box(X0 + 20, YF + 14, Z0 + 200, X1 - 20, YF + 20, Z0 + 240); a.box(cx - 250, cyc - 200, Z0 + binH + 40, cx + 250, cyc + 200, Z0 + binH + 56);
  // chute segments: tapered cones, alternating, tied by chains
  const top = Z1 - hop - 40, bot = Z0 + binH + 100, seg = 650, n = Math.max(6, Math.round((top - bot) / seg));
  const sh = (top - bot) / n;
  for (let i = 0; i < n; i++) {
    const z1 = top - i * sh, z0 = z1 - sh + 40;
    a.cone(cx, cyc, z0, z1, 190 - 12, 230 - 8 * (i % 2), 18);
    a.cone(cx, cyc, z1 - 30, z1 + 10, 232, 236, 18); a.cone(cx, cyc, z0 - 10, z0 + 20, 195, 200, 18);
    for (const dx of [-215, 215]) { a.ell(cx + dx, cyc, z0 - 14, 14, 14, 24, 8, 5); a.ell(cx + dx * 0.95, cyc, z0 - 34, 10, 10, 20, 8, 5); }
  }
  // top hopper, funnel with rim and handrails
  const hz0 = Z1 - hop, hz1 = Z1;
  hull(a, cx - 90, cyc - 90, cx + 90, cyc + 90, hz0, cx - W / 2 + 30, YF + 30, cx + W / 2 - 30, YB - 30, hz1 - 150);
  a.box(cx - W / 2 + 10, YF + 10, hz1 - 150, cx + W / 2 - 10, YB - 10, hz1 - 110);
  a.frame(cx - W / 2, hz1 - 700, cx + W / 2, hz1 - 150 - 0, YF + 0, YF + 16, 20);
  // wall brackets back to the structure at y = 0, every few segments
  for (let i = 1; i < n; i += 3) {
    const z = top - i * sh + sh * 0.4;
    a.box(cx - 40, cyc + 190, z - 25, cx + 40, YB, z + 25); a.box(cx - 150, YB - 30, z - 120, cx + 150, YB, z + 120);
    a.box(cx - 180, cyc + 160, z - 30, cx + 180, cyc + 220, z + 30);
    for (const dz of [-80, 80]) for (const dx of [-100, 100]) a.ycyl(YB - 36, YB - 30, cx + dx, z + dz, 12, 8);
  }
  a.outline(); a.rect(X0 + 20, YF + 20, X1 - 20, YB - 20, 'EQUIP-DETAIL'); a.circ(cx, cyc, 232); a.circ(cx, cyc, 190, 'EQUIP-DETAIL');
  a.rect(cx - W / 2 + 30, YF + 30, cx + W / 2 - 30, YB - 30, 'EQUIP-HIDDEN'); a.line(cx, cyc + 232, cx, YB, 'EQUIP-DETAIL');
  a.log(`Added the collection skip, ${n} tapered chute sections with chain links, the funnel hopper with its rim and the wall brackets (plan and 3D).`);
}

// ---------- notice board on posts ----------
function noticeBoard(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  const lit = /lights/i.test(name), np = W > 4500 ? 3 : 2, ps = 140;
  const bz0 = Z0 + mx(700, H * 0.3), bz1 = Z1 - mx(300, H * 0.12) - (lit ? 200 : 0);
  const xs = Array.from({ length: np }, (_, i) => X0 + 160 + (W - 320) * i / (np - 1));
  for (const x of xs) {
    baseplate(a, x, cy, 120, 16);
    a.box(x - ps / 2, cy - ps / 2, Z0 + 16, x + ps / 2, cy + ps / 2, bz1 + 180);
    hull(a, x - ps / 2 - 10, cy - ps / 2 - 10, x + ps / 2 + 10, cy + ps / 2 + 10, bz1 + 180, x - ps / 2 + 20, cy - ps / 2 + 20, x + ps / 2 - 20, cy + ps / 2 - 20, bz1 + 230);
  }
  // board: back sheet, frame, header, and a grid of sub boards with notices pinned
  const bx0 = X0 + 40, bx1 = X1 - 40, fy = cy - ps / 2 - 40;
  a.box(bx0, fy, bz0, bx1, fy + 30, bz1);
  a.frame(bx0 - 20, bz0 - 20, bx1 + 20, bz1 + 20, fy - 30, fy + 30, 40);
  const hz1 = bz1 - 20, hz0 = hz1 - mx(220, (bz1 - bz0) * 0.2);
  a.box(bx0 + 20, fy - 14, hz0, bx1 - 20, fy, hz1);
  for (let i = 0; i < 3; i++) a.box(bx0 + 60, fy - 18, hz0 + 40 + i * 50 > hz1 - 50 ? hz0 + 30 : hz0 + 40 + i * 50, bx0 + 60 + (W - 200) * (0.55 - i * 0.12), fy - 14, (hz0 + 40 + i * 50 > hz1 - 50 ? hz0 + 30 : hz0 + 40 + i * 50) + 30);
  const cols = Math.max(3, Math.round((bx1 - bx0) / 700)), rows = (bz1 - bz0) > 1500 ? 2 : 1;
  const gz0 = bz0 + 40, gz1 = hz0 - 40, cw = (bx1 - bx0 - 80) / cols, rh = (gz1 - gz0) / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = bx0 + 40 + c * cw + 10, x1 = x0 + cw - 20, z0 = gz0 + r * rh + 10, z1 = z0 + rh - 20;
    a.box(x0, fy - 10, z0, x1, fy, z1);
    for (let k = 0; k < 3; k++) { const px = x0 + 30 + k * ((x1 - x0 - 60) / 3), pz = z0 + 40 + ((c + k + r) % 2) * 30, pw = (x1 - x0 - 100) / 3; a.box(px, fy - 14, pz, px + pw, fy - 10, pz + (z1 - z0) * 0.55); a.ycyl(fy - 17, fy - 14, px + pw / 2, pz + (z1 - z0) * 0.55 - 14, 5, 6); }
  }
  // sloped cap roof over the board
  const rz = bz1 + 20 + (lit ? 0 : 0);
  hull(a, X0, cy - 220, X1, cy + 80, Z1 - 160 - 0, X0, cy - 140, X1, cy + 80, Z1 - 20);
  a.box(X0, cy - 220, Z1 - 200 - 0, X1, cy - 140, Z1 - 160);
  if (lit) {
    const n = Math.max(3, Math.round(W / 1200));
    for (let i = 0; i < n; i++) {
      const x = X0 + 400 + (W - 800) * i / (n - 1), lz = bz1 + 20;
      a.tube([[x, cy - 140, Z1 - 200], [x, fy - 120, lz + 80], [x, fy - 220, lz + 20]], [9, 9, 9], 6);
      a.ell(x, fy - 250, lz + 10, 55, 70, 30, 10, 6); a.box(x - 40, fy - 300, lz - 10, x + 40, fy - 270, lz + 4);
    }
    a.box(X0 + 200, cy - 60, Z1 - 160, X1 - 200, cy + 20, Z1 - 120);
  }
  for (const x of xs) { a.rect(x - ps / 2, cy - ps / 2, x + ps / 2, cy + ps / 2); a.circ(x, cy, 50, 'EQUIP-DETAIL'); }
  a.rect(bx0, fy - 30, bx1, fy + 30, 'EQUIP-DETAIL'); a.rect(X0, cy - 220, X1, cy + 80, 'EQUIP-HIDDEN');
  a.log(`Added ${np} square posts with plates and caps, the framed board with its header and pinned notices, the sloped cap${lit ? ' and the lamps on swan-necks' : ''} (plan and 3D).`);
}

export default [
  [/parking gate arm/i, gateArm],
  [/parking regulation sign/i, regulationSign],
  [/pedestrian crossing sign/i, crossingSign],
  [/parking stall/i, parkingStall],
  [/\bpatio\b/i, patio],
  [/pedestrian pole light/i, pedPoleLight],
  [/plaza light pole/i, plazaLightPole],
  [/plaza planter, round/i, plazaPlanterRound],
  [/plaza planter, long/i, planterMasonry],
  [/raised planter/i, planterMasonry],
  [/planter box/i, planterWood],
  [/planter pot/i, planterPot],
  [/plaza directory sign/i, directorySign],
  [/plaza fountain/i, fountain],
  [/plaza retail kiosk/i, kiosk],
  [/\bpond\b/i, pond],
  [/pylon sign/i, pylonSign],
  [/segmental retaining wall/i, segmentalWall],
  [/retaining wall/i, retainingWall],
  [/covered pedestrian walkway/i, walkway],
  [/debris chute/i, debrisChute],
  [/notice board on posts/i, noticeBoard],
];
